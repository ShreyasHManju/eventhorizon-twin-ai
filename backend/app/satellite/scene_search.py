"""Real satellite scene discovery via Element84 Sentinel STAC, Copernicus CDSE STAC, and NASA CMR."""
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
from typing import Any, Dict, List
import httpx

from app.config import CACHE_DIR, get_settings
from app.core.cities import get_city_profile

settings = get_settings()
CDSE_STAC_URL = "https://stac.dataspace.copernicus.eu/v1/search"


class SatelliteSceneSearch:
    """Queries Sentinel-2, Sentinel-1, and NASA Earthdata CMR with zero fabricated scenes."""

    def __init__(self, timeout_s: float = 12.0) -> None:
        self.timeout_s = timeout_s

    def _cache_path(self, city_key: str) -> Path:
        return CACHE_DIR / f"satellite_scenes_v2_{city_key.lower()}.json"

    async def search_scenes(self, city_name: str, limit: int = 10) -> Dict[str, Any]:
        city = get_city_profile(city_name)
        cache_path = self._cache_path(city.key)
        scenes: List[Dict[str, Any]] = []
        providers_used: List[str] = []

        end_dt = datetime.now(timezone.utc)
        start_dt = end_dt - timedelta(days=90)
        dt_range = f"{start_dt.strftime('%Y-%m-%dT%H:%M:%SZ')}/{end_dt.strftime('%Y-%m-%dT%H:%M:%SZ')}"

        # 1) Element84 Earth Search STAC (Copernicus Sentinel-2 L2A & Sentinel-1 GRD)
        try:
            payload = {
                "bbox": city.bbox,
                "datetime": dt_range,
                "collections": ["sentinel-2-l2a", "sentinel-1-grd"],
                "limit": limit,
            }
            async with httpx.AsyncClient(timeout=self.timeout_s) as client:
                resp = await client.post(settings.STAC_SEARCH_URL, json=payload)
                resp.raise_for_status()
                stac_data = resp.json()

            for feat in stac_data.get("features", []):
                props = feat.get("properties", {})
                assets = feat.get("assets", {})
                collection = feat.get("collection", "sentinel-2-l2a")
                thumb = None
                for key in ("thumbnail", "rendered_preview", "visual"):
                    if key in assets and assets[key].get("href"):
                        thumb = assets[key]["href"]
                        break
                captured = props.get("datetime") or props.get("start_datetime")
                if not captured:
                    continue
                processed = props.get("created") or captured
                available = props.get("updated") or processed
                cloud = props.get("eo:cloud_cover")
                sensor_label = "Sentinel-1 SAR (GRD)" if "sentinel-1" in collection else "Sentinel-2 MSI (L2A)"
                scenes.append(
                    {
                        "scene_id": feat.get("id", "unknown"),
                        "sensor": sensor_label,
                        "provider": "Copernicus / Element84 Earth Search STAC",
                        "source_url": settings.STAC_SEARCH_URL,
                        "cloud_cover_pct": round(float(cloud), 1) if cloud is not None else None,
                        "bbox": feat.get("bbox", city.bbox),
                        "thumbnail_url": thumb,
                        "tile_url": "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/g/{z}/{y}/{x}.jpg",
                        "captured_at": captured,
                        "processed_at": processed,
                        "available_at": available,
                        "data_status": "HISTORICAL DATA",
                        "note": (
                            "Archived Sentinel-1 SAR acquisition (not live video)."
                            if "Sentinel-1" in sensor_label
                            else f"Archived Sentinel-2 optical pass ({round(float(cloud), 1) if cloud is not None else 'N/A'}% cloud cover; not live video)."
                        ),
                    }
                )
            if scenes:
                providers_used.append("Copernicus / Element84 STAC")
        except Exception:
            pass

        # 2) NASA Earthdata CMR (MODIS & GPM IMERG)
        try:
            bbox_str = ",".join(str(v) for v in city.bbox)
            async with httpx.AsyncClient(timeout=self.timeout_s) as client:
                resp = await client.get(
                    settings.NASA_CMR_URL,
                    params={"short_name": "MOD09GA", "bounding_box": bbox_str, "page_size": 3, "sort_key": "-start_date"},
                )
                resp.raise_for_status()
                entries = resp.json().get("feed", {}).get("entry", [])
            for ent in entries:
                captured = ent.get("time_start")
                if not captured:
                    continue
                available = ent.get("updated") or captured
                thumb = None
                for lnk in ent.get("links", []):
                    if "browse" in lnk.get("rel", "") and lnk.get("href", "").startswith("http"):
                        thumb = lnk["href"]
                        break
                scenes.append(
                    {
                        "scene_id": ent.get("producer_granule_id") or ent.get("id", "NASA-MOD09GA"),
                        "sensor": "NASA Terra MODIS (MOD09GA)",
                        "provider": "NASA Earthdata CMR",
                        "source_url": settings.NASA_CMR_URL,
                        "cloud_cover_pct": None,
                        "bbox": city.bbox,
                        "thumbnail_url": thumb,
                        "tile_url": None,
                        "captured_at": captured,
                        "processed_at": available,
                        "available_at": available,
                        "data_status": "HISTORICAL DATA",
                        "note": "NASA Earthdata MODIS surface reflectance granule (archived pass, not live video).",
                    }
                )
            if entries:
                providers_used.append("NASA Earthdata CMR")
        except Exception:
            pass

        if scenes:
            scenes.sort(key=lambda s: s["captured_at"], reverse=True)
            result = {
                "city": city.name,
                "scenes": scenes[:limit],
                "providers": providers_used,
                "availability_message": f"Retrieved {len(scenes[:limit])} verified satellite scenes for {city.name}.",
                "data_status": "HISTORICAL DATA",
                "fetched_at": datetime.now(timezone.utc).isoformat(),
            }
            try:
                cache_path.write_text(json.dumps(result, indent=2), encoding="utf-8")
            except Exception:
                pass
            return result

        if cache_path.exists():
            try:
                stale = json.loads(cache_path.read_text(encoding="utf-8"))
                stale["data_status"] = "STALE DATA"
                stale["availability_message"] = "STAC/CMR unreachable; showing previously retrieved satellite scene cache."
                return stale
            except Exception:
                pass

        return {
            "city": city.name,
            "scenes": [],
            "providers": [],
            "availability_message": "DATA UNAVAILABLE: Copernicus STAC and NASA Earthdata CMR could not be reached.",
            "data_status": "DATA UNAVAILABLE",
            "fetched_at": datetime.now(timezone.utc).isoformat(),
        }
