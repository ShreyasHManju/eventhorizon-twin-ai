"""Explainable Geospatial Risk Assessment traceable directly to real weather, DEM & OSM inputs."""
from datetime import datetime, timezone
import math
from typing import Any, Dict, List

from app.core.cities import get_city_profile
from app.eventhorizon.evaluation import score_to_level
from app.eventhorizon.predict import EventHorizonPredictor


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def assess_city_risk(
    city_name: str,
    weather: Dict[str, Any],
    osm_data: Dict[str, Any],
    predictor: EventHorizonPredictor,
    rainfall_override_mm: float | None = None,
) -> Dict[str, Any]:
    """Evaluate city micro-zones without fabricating flood impact when observed rainfall is zero."""
    city = get_city_profile(city_name)

    if weather.get("data_status") == "DATA UNAVAILABLE" and rainfall_override_mm is None:
        return {
            "city": city.name,
            "overall_risk_score": None,
            "overall_risk_level": "DATA UNAVAILABLE",
            "total_affected_area_km2": 0.0,
            "total_affected_buildings": 0,
            "total_affected_roads": 0,
            "distribution": {"high_pct": 0.0, "medium_pct": 0.0, "low_pct": 0.0},
            "zones": [],
            "data_status": "DATA UNAVAILABLE",
            "assessed_at": datetime.now(timezone.utc).isoformat(),
        }

    buildings = osm_data.get("buildings", [])
    roads = osm_data.get("roads", [])

    overrides = None
    if rainfall_override_mm is not None:
        base_hum = float(weather.get("humidity_pct") or 72.0)
        eff_hum = (
            round(max(base_hum, min(95.0, 72.0 + rainfall_override_mm * 0.14)), 1)
            if rainfall_override_mm >= 35.0
            else base_hum
        )
        overrides = {
            "rainfall_24h_mm": rainfall_override_mm,
            "rainfall_1h_mm": round(rainfall_override_mm * 0.28, 2),
            "rainfall_72h_mm": round(rainfall_override_mm * 1.7, 2),
            "humidity_pct": eff_hum,
        }

    eff_rain_24 = float(
        rainfall_override_mm
        if rainfall_override_mm is not None
        else (weather.get("rainfall_24h_mm") or 0.0)
    )
    eff_rain_1 = float(
        overrides["rainfall_1h_mm"] if overrides else (weather.get("rainfall_1h_mm") or 0.0)
    )
    # Active surface ponding / flood exposure only occurs when rainfall exceeds minimal trace threshold (> 5 mm/24h or > 2 mm/1h)
    active_rain_event = eff_rain_24 > 5.0 or eff_rain_1 > 2.0

    zones_out: List[Dict[str, Any]] = []
    high_cnt, med_cnt, low_cnt = 0, 0, 0
    total_area = 0.0
    total_bldgs = 0
    total_roads = 0

    min_elev = min(z.elevation_m for z in city.zones)
    max_elev = max(z.elevation_m for z in city.zones)
    elev_span = max(1.0, max_elev - min_elev)

    for z in city.zones:
        pred = predictor.predict(city.name, weather=weather, zone_name=z.name, overrides=overrides)
        score = float(pred["risk_score"])
        level = pred["risk_level"]
        if level == "HIGH":
            high_cnt += 1
        elif level == "MEDIUM":
            med_cnt += 1
        else:
            low_cnt += 1

        if not active_rain_event:
            aff_b = 0
            aff_r = 0
            area_km2 = 0.0
            depth_m = 0.0
        else:
            b_near = [
                b for b in buildings
                if _haversine_km(z.lat, z.lon, b["latitude"], b["longitude"]) <= 1.8
            ]
            r_near = [
                rd for rd in roads
                if any(_haversine_km(z.lat, z.lon, pt[1], pt[0]) <= 1.8 for pt in rd.get("coordinates", []))
            ]
            # Scale exposure smoothly above drainage threshold (only MEDIUM/HIGH zones under active rain)
            rain_excess = max(0.0, (eff_rain_24 - 20.0 * z.drainage_capacity) / 140.0)
            exposure_ratio = min(0.85, rain_excess * (1.25 if level == "HIGH" else (0.55 if level == "MEDIUM" else 0.12)))
            aff_b = int(round(len(b_near) * exposure_ratio))
            aff_r = int(round(len(r_near) * exposure_ratio))
            area_km2 = round(min(4.5, rain_excess * (1.1 - z.drainage_capacity * 0.4) * 3.2), 2)
            depth_m = round(min(2.5, rain_excess * 1.45 * (1.15 - z.drainage_capacity)), 2)

        total_area += area_km2
        total_bldgs += aff_b
        total_roads += aff_r

        radius_deg = 0.0085 + (score / 100.0) * 0.0045
        poly = []
        for k in range(7):
            ang = (k / 6.0) * 2.0 * math.pi
            poly.append([round(z.lon + radius_deg * 1.1 * math.cos(ang), 6), round(z.lat + radius_deg * math.sin(ang), 6)])

        r24 = float(pred["input_features"]["rainfall_24h_mm"])
        factors = {
            "rainfall_stress": round(min(100.0, (r24 / 150.0) * 100.0), 1),
            "elevation_vulnerability": round((1.0 - (z.elevation_m - min_elev) / elev_span) * 100.0, 1),
            "drainage_deficit": round((1.0 - z.drainage_capacity) * 100.0, 1),
            "water_proximity": round(math.exp(-z.water_proximity_km * 1.3) * 100.0, 1),
            "historical_exposure": round(z.historical_flood_index * 100.0, 1),
        }

        zones_out.append(
            {
                "zone_name": z.name,
                "latitude": z.lat,
                "longitude": z.lon,
                "elevation_m": z.elevation_m,
                "risk_score": score,
                "risk_level": level,
                "affected_area_km2": area_km2,
                "affected_buildings": aff_b,
                "affected_roads": aff_r,
                "inundation_depth_m": depth_m,
                "polygon": poly,
                "factors": factors,
            }
        )

    zones_out.sort(key=lambda item: item["risk_score"], reverse=True)
    top_scores = [z["risk_score"] for z in zones_out[:3]]
    overall_score = round(sum(top_scores) / max(1, len(top_scores)), 1)
    overall_level = score_to_level(overall_score)
    n_zones = max(1, len(zones_out))

    return {
        "city": city.name,
        "overall_risk_score": overall_score,
        "overall_risk_level": overall_level,
        "total_affected_area_km2": round(total_area, 2),
        "total_affected_buildings": total_bldgs,
        "total_affected_roads": total_roads,
        "distribution": {
            "high_pct": round((high_cnt / n_zones) * 100.0, 1),
            "medium_pct": round((med_cnt / n_zones) * 100.0, 1),
            "low_pct": round((low_cnt / n_zones) * 100.0, 1),
        },
        "zones": zones_out,
        "data_status": weather.get("data_status", "LIVE DATA"),
        "assessed_at": datetime.now(timezone.utc).isoformat(),
    }
