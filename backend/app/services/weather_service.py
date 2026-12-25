"""Strict real-time & historical weather, rainfall, GloFAS river discharge, and NASA GPM IMERG service."""
import asyncio
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
from typing import Any, Dict, List, Optional
import httpx

from app.config import CACHE_DIR, get_settings
from app.core.cities import get_city_profile

settings = get_settings()

OPEN_METEO_FLOOD_URL = "https://flood-api.open-meteo.com/v1/flood"

WMO_WEATHER_CODES = {
    0: "Clear Sky",
    1: "Mainly Clear",
    2: "Partly Cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing Rime Fog",
    51: "Light Drizzle",
    53: "Moderate Drizzle",
    55: "Dense Drizzle",
    61: "Light Rain",
    63: "Moderate Rain",
    65: "Heavy Rain",
    71: "Light Snow",
    80: "Rain Showers",
    81: "Moderate Showers",
    82: "Violent Rain Showers",
    95: "Thunderstorm",
    96: "Thunderstorm with Hail",
    99: "Severe Thunderstorm",
}


async def _get_with_retry(
    client: httpx.AsyncClient, url: str, params: Optional[Dict[str, Any]] = None, retries: int = 2
) -> httpx.Response:
    last_exc: Optional[Exception] = None
    for attempt in range(retries + 1):
        try:
            resp = await client.get(url, params=params)
            resp.raise_for_status()
            return resp
        except Exception as exc:
            last_exc = exc
            if attempt < retries:
                await asyncio.sleep(0.4 * (attempt + 1))
    raise last_exc  # type: ignore[misc]


class WeatherService:
    """Retrieves verified weather, GloFAS river discharge, and NASA GPM metadata with zero fabricated fallbacks."""

    def __init__(self, timeout_s: float = 10.0) -> None:
        self.timeout_s = timeout_s

    def _cache_path(self, kind: str, city_key: str) -> Path:
        safe = city_key.lower().replace(" ", "_")
        return CACHE_DIR / f"weather_{kind}_{safe}.json"

    def _read_cache(self, path: Path, max_age_seconds: Optional[int]) -> Optional[Dict[str, Any]]:
        if not path.exists():
            return None
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
            cached_at = datetime.fromisoformat(payload.get("_cached_at", "1970-01-01T00:00:00+00:00"))
            age = (datetime.now(timezone.utc) - cached_at).total_seconds()
            if max_age_seconds is None or age <= max_age_seconds:
                return payload
        except Exception:
            return None
        return None

    def _write_cache(self, path: Path, data: Dict[str, Any]) -> None:
        try:
            to_save = dict(data)
            to_save["_cached_at"] = datetime.now(timezone.utc).isoformat()
            path.write_text(json.dumps(to_save, indent=2), encoding="utf-8")
        except Exception:
            pass

    async def _fetch_glofas_discharge(self, client: httpx.AsyncClient, lat: float, lon: float) -> Dict[str, Any]:
        """Fetch real GloFAS hydrological river discharge (m3/s) from Open-Meteo Flood API."""
        try:
            resp = await _get_with_retry(
                client,
                OPEN_METEO_FLOOD_URL,
                params={"latitude": lat, "longitude": lon, "daily": "river_discharge", "past_days": 2, "forecast_days": 2},
                retries=1,
            )
            raw = resp.json()
            daily = raw.get("daily", {})
            times = daily.get("time", [])
            vals = daily.get("river_discharge", [])
            today_str = datetime.now(timezone.utc).date().isoformat()
            discharge = None
            for i, t in enumerate(times):
                if t == today_str and i < len(vals) and vals[i] is not None:
                    discharge = round(float(vals[i]), 3)
                    break
            if discharge is None and vals:
                non_null = [float(v) for v in vals if v is not None]
                discharge = round(non_null[-1], 3) if non_null else None
            return {
                "river_discharge_m3s": discharge,
                "source_url": OPEN_METEO_FLOOD_URL,
                "status": "LIVE DATA" if discharge is not None else "DATA UNAVAILABLE",
            }
        except Exception as exc:
            return {"river_discharge_m3s": None, "source_url": OPEN_METEO_FLOOD_URL, "status": f"DATA UNAVAILABLE ({type(exc).__name__})"}

    async def _fetch_nasa_gpm_latest(self, client: httpx.AsyncClient, bbox: List[float]) -> Dict[str, Any]:
        """Query NASA CMR for latest GPM IMERG Half-Hourly precipitation granule metadata."""
        try:
            resp = await _get_with_retry(
                client,
                settings.NASA_CMR_URL,
                params={
                    "short_name": "GPM_3IMERGHHL",
                    "bounding_box": ",".join(str(v) for v in bbox),
                    "page_size": 1,
                    "sort_key": "-start_date",
                },
                retries=1,
            )
            entries = resp.json().get("feed", {}).get("entry", [])
            if entries:
                ent = entries[0]
                return {
                    "granule_id": ent.get("producer_granule_id") or ent.get("id"),
                    "time_start": ent.get("time_start"),
                    "time_end": ent.get("time_end"),
                    "updated": ent.get("updated"),
                    "auth_note": "Metadata public via NASA CMR; HDF5 pixel download requires NASA_EARTHDATA_TOKEN.",
                    "status": "LIVE METADATA",
                }
            return {"status": "DATA UNAVAILABLE", "granule_id": None}
        except Exception as exc:
            return {"status": f"DATA UNAVAILABLE ({type(exc).__name__})", "granule_id": None}

    async def get_current_weather(self, city_name: str, force_refresh: bool = False) -> Dict[str, Any]:
        """Fetch live weather, rainfall, GloFAS river discharge, and NASA GPM granule metadata."""
        city = get_city_profile(city_name)
        cache_path = self._cache_path("live", city.key)

        if not force_refresh:
            cached = self._read_cache(cache_path, max_age_seconds=90)
            if cached:
                cached.pop("_cached_at", None)
                return cached

        params = {
            "latitude": city.lat,
            "longitude": city.lon,
            "current": "temperature_2m,relative_humidity_2m,precipitation,rain,weather_code,surface_pressure,wind_speed_10m",
            "hourly": "temperature_2m,relative_humidity_2m,precipitation,rain,soil_moisture_0_to_1cm",
            "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum",
            "past_days": 3,
            "forecast_days": 2,
            "timezone": "auto",
        }

        try:
            async with httpx.AsyncClient(timeout=self.timeout_s) as client:
                resp = await _get_with_retry(client, settings.OPEN_METEO_URL, params=params, retries=2)
                raw = resp.json()

                glofas, gpm = await asyncio.gather(
                    self._fetch_glofas_discharge(client, city.lat, city.lon),
                    self._fetch_nasa_gpm_latest(client, city.bbox),
                )

            current = raw.get("current", {})
            hourly = raw.get("hourly", {})
            daily = raw.get("daily", {})

            times = hourly.get("time", [])
            precips = hourly.get("precipitation", [])
            temps = hourly.get("temperature_2m", [])
            hums = hourly.get("relative_humidity_2m", [])
            soils = hourly.get("soil_moisture_0_to_1cm", [])

            if not current or current.get("temperature_2m") is None:
                raise ValueError("Open-Meteo returned incomplete current telemetry")

            now_iso = current.get("time", "")
            idx = len(times) - 1
            if now_iso and times:
                prefix = now_iso[:13]
                for i, t in enumerate(times):
                    if t.startswith(prefix):
                        idx = i
                        break

            past_24 = [float(p) for p in precips[max(0, idx - 23) : idx + 1] if p is not None]
            past_72 = [float(p) for p in precips[max(0, idx - 71) : idx + 1] if p is not None]
            rain_1h = float(current.get("precipitation") if current.get("precipitation") is not None else (past_24[-1] if past_24 else 0.0))
            rain_24h = round(sum(past_24), 2)
            rain_72h = round(sum(past_72), 2)

            soil_pct = None
            if soils and idx < len(soils) and soils[idx] is not None:
                soil_pct = round(float(soils[idx]) * 100.0, 1)

            series_start = max(0, idx - 18)
            series_end = min(len(times), idx + 12)
            hourly_series = [
                {
                    "time": times[i],
                    "temperature_c": float(temps[i]) if i < len(temps) and temps[i] is not None else None,
                    "humidity_pct": float(hums[i]) if i < len(hums) and hums[i] is not None else None,
                    "precipitation_mm": float(precips[i]) if i < len(precips) and precips[i] is not None else None,
                }
                for i in range(series_start, series_end)
            ]

            temp_max = float(daily["temperature_2m_max"][0]) if daily.get("temperature_2m_max") else float(current["temperature_2m"])
            temp_min = float(daily["temperature_2m_min"][0]) if daily.get("temperature_2m_min") else float(current["temperature_2m"])
            wmo_code = int(current.get("weather_code", 0))

            result = {
                "city": city.name,
                "latitude": city.lat,
                "longitude": city.lon,
                "temperature_c": round(float(current["temperature_2m"]), 1),
                "temp_max_c": round(temp_max, 1),
                "temp_min_c": round(temp_min, 1),
                "humidity_pct": round(float(current.get("relative_humidity_2m", 0.0)), 1),
                "pressure_hpa": round(float(current.get("surface_pressure", 0.0)), 1),
                "wind_speed_kmh": round(float(current.get("wind_speed_10m", 0.0)), 1),
                "condition_label": WMO_WEATHER_CODES.get(wmo_code, f"WMO {wmo_code}"),
                "rainfall_1h_mm": round(rain_1h, 2),
                "rainfall_24h_mm": rain_24h,
                "rainfall_72h_mm": rain_72h,
                "river_level_m": None,  # No public gauge sensor height API for Bengaluru; GloFAS provides discharge m3/s below
                "river_discharge_m3s": glofas["river_discharge_m3s"],
                "nasa_gpm_latest": gpm,
                "soil_moisture_pct": soil_pct,
                "hourly_series": hourly_series,
                "data_source": "Open-Meteo Forecast API + Open-Meteo GloFAS + NASA CMR GPM",
                "source_url": settings.OPEN_METEO_URL,
                "data_status": "LIVE DATA",
                "observed_at": datetime.now(timezone.utc).isoformat(),
                "error": None,
            }
            self._write_cache(cache_path, result)
            return result

        except Exception as exc:
            # Strict integrity: return STALE DATA if previously fetched real snapshot exists, else DATA UNAVAILABLE (never fabricate!)
            stale = self._read_cache(cache_path, max_age_seconds=None)
            if stale:
                stale.pop("_cached_at", None)
                stale["data_status"] = "STALE DATA"
                stale["error"] = f"Live Open-Meteo fetch failed ({type(exc).__name__}); showing last verified observation from {stale.get('observed_at')}."
                return stale

            return {
                "city": city.name,
                "latitude": city.lat,
                "longitude": city.lon,
                "temperature_c": None,
                "temp_max_c": None,
                "temp_min_c": None,
                "humidity_pct": None,
                "pressure_hpa": None,
                "wind_speed_kmh": None,
                "condition_label": "DATA UNAVAILABLE",
                "rainfall_1h_mm": None,
                "rainfall_24h_mm": None,
                "rainfall_72h_mm": None,
                "river_level_m": None,
                "river_discharge_m3s": None,
                "nasa_gpm_latest": {"status": "DATA UNAVAILABLE"},
                "soil_moisture_pct": None,
                "hourly_series": [],
                "data_source": "Open-Meteo Forecast API (Unreachable)",
                "source_url": settings.OPEN_METEO_URL,
                "data_status": "DATA UNAVAILABLE",
                "observed_at": datetime.now(timezone.utc).isoformat(),
                "error": f"External weather API unavailable: {exc}",
            }

    async def get_historical_weather(self, city_name: str, days: int = 30) -> Dict[str, Any]:
        """Fetch historical daily weather & precipitation from Open-Meteo Archive API (no fake fallback)."""
        city = get_city_profile(city_name)
        cache_path = self._cache_path(f"hist_{days}d", city.key)
        cached = self._read_cache(cache_path, max_age_seconds=3600)
        if cached:
            cached.pop("_cached_at", None)
            return cached

        end_date = (datetime.now(timezone.utc) - timedelta(days=2)).date()
        start_date = end_date - timedelta(days=days)
        params = {
            "latitude": city.lat,
            "longitude": city.lon,
            "start_date": start_date.isoformat(),
            "end_date": end_date.isoformat(),
            "daily": "temperature_2m_mean,precipitation_sum,rain_sum,wind_speed_10m_max",
            "timezone": "auto",
        }
        try:
            async with httpx.AsyncClient(timeout=self.timeout_s) as client:
                resp = await _get_with_retry(client, settings.OPEN_METEO_ARCHIVE_URL, params=params, retries=1)
                raw = resp.json()

            daily = raw.get("daily", {})
            dates = daily.get("time", [])
            temps = daily.get("temperature_2m_mean", [])
            precip = daily.get("precipitation_sum", [])
            wind = daily.get("wind_speed_10m_max", [])

            records: List[Dict[str, Any]] = [
                {
                    "date": d,
                    "temperature_c": float(temps[i]) if i < len(temps) and temps[i] is not None else None,
                    "rainfall_mm": float(precip[i]) if i < len(precip) and precip[i] is not None else None,
                    "wind_max_kmh": float(wind[i]) if i < len(wind) and wind[i] is not None else None,
                }
                for i, d in enumerate(dates)
            ]
            result = {
                "city": city.name,
                "start_date": start_date.isoformat(),
                "end_date": end_date.isoformat(),
                "records": records,
                "data_source": "Open-Meteo Historical Reanalysis Archive",
                "source_url": settings.OPEN_METEO_ARCHIVE_URL,
                "data_status": "HISTORICAL DATA",
                "observed_at": datetime.now(timezone.utc).isoformat(),
            }
            self._write_cache(cache_path, result)
            return result
        except Exception as exc:
            stale = self._read_cache(cache_path, max_age_seconds=None)
            if stale:
                stale.pop("_cached_at", None)
                stale["data_status"] = "STALE DATA"
                return stale
            return {
                "city": city.name,
                "start_date": start_date.isoformat(),
                "end_date": end_date.isoformat(),
                "records": [],
                "data_source": "Open-Meteo Historical Archive (Unreachable)",
                "source_url": settings.OPEN_METEO_ARCHIVE_URL,
                "data_status": "DATA UNAVAILABLE",
                "error": str(exc),
            }
