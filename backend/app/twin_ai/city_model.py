"""Twin AI city model assembler uniting terrain, OSM assets, critical infrastructure, risk zones, and simulation."""
import math
from typing import Any, Dict, List

from app.core.cities import get_city_profile
from app.twin_ai.flood_simulation import run_flood_simulation
from app.twin_ai.terrain import compute_terrain_intelligence


def _enrich_critical_infra(
    osm_data: Dict[str, Any],
    simulation: Dict[str, Any],
    risk_zones: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    raw = osm_data.get("critical_infrastructure") or osm_data.get("facilities") or []
    zone_impacts = simulation.get("zone_impacts", [])
    enriched: List[Dict[str, Any]] = []
    for item in raw[:90]:
        lat = float(item["latitude"])
        lon = float(item["longitude"])
        nearest_zone = None
        best_d = 999.0
        for rz in risk_zones:
            d = math.hypot(lat - rz["latitude"], lon - rz["longitude"])
            if d < best_d:
                best_d = d
                nearest_zone = rz
        est_depth = 0.0
        for zi in zone_impacts:
            d = math.hypot(lat - zi["latitude"], lon - zi["longitude"])
            if d < 0.02:
                est_depth = max(est_depth, zi["simulated_depth_m"] * max(0.0, 1.0 - d / 0.02))
        risk_score = nearest_zone["risk_score"] if nearest_zone and best_d <= 0.035 else None
        risk_level = (
            "HIGH"
            if est_depth >= 0.55 or (risk_score is not None and risk_score >= 65)
            else (
                "MEDIUM"
                if est_depth >= 0.2 or (risk_score is not None and risk_score >= 35)
                else ("LOW" if risk_score is not None else "INSUFFICIENT DATA")
            )
        )
        enriched.append(
            {
                **item,
                "nearest_zone": nearest_zone["zone_name"] if nearest_zone else "Outer Basin",
                "elevation_m": nearest_zone["elevation_m"] if nearest_zone else None,
                "risk_score": risk_score,
                "risk_level": risk_level,
                "estimated_depth_m": round(est_depth, 2),
            }
        )
    return enriched


def build_digital_twin_snapshot(
    city_name: str,
    weather: Dict[str, Any],
    osm_data: Dict[str, Any],
    dem_data: Dict[str, Any],
    risk_data: Dict[str, Any],
    rainfall_override_mm: float | None = None,
) -> Dict[str, Any]:
    """Assemble the unified 3D Digital Twin payload for CesiumJS and Three.js layers."""
    city = get_city_profile(city_name)
    rain_mm = rainfall_override_mm if rainfall_override_mm is not None else max(
        float(weather.get("rainfall_24h_mm", 0.0)),
        float(weather.get("rainfall_1h_mm", 0.0)) * 3.0,
    )
    simulation = run_flood_simulation(
        city_name=city.name,
        osm_data=osm_data,
        rainfall_mm=rain_mm,
        duration_hours=6.0,
        drainage_efficiency=0.5,
    )
    risk_zones = risk_data.get("zones", [])
    terrain_intel = compute_terrain_intelligence(city.name, dem_data)
    critical_infra = _enrich_critical_infra(osm_data, simulation, risk_zones)

    return {
        "city": {
            "key": city.key,
            "name": city.name,
            "state_region": city.state_region,
            "country": city.country,
            "latitude": city.lat,
            "longitude": city.lon,
            "elevation_m": city.elevation_m,
            "bbox": city.bbox,
        },
        "terrain": dem_data,
        "terrain_intelligence": terrain_intel,
        "buildings": osm_data.get("buildings", []),
        "roads": osm_data.get("roads", []),
        "water_bodies": osm_data.get("water_bodies", []),
        "facilities": osm_data.get("facilities", []),
        "critical_infrastructure": critical_infra,
        "risk_zones": risk_zones,
        "simulation": simulation,
        "osm_data_source": osm_data.get("data_source"),
        "osm_data_status": osm_data.get("data_status"),
    }
