"""Twin AI 3D flood-risk simulation returning zero inundation when observed rainfall is zero."""
from datetime import datetime, timezone
import math
from typing import Any, Dict, List

from app.core.cities import get_city_profile


def run_flood_simulation(
    city_name: str,
    osm_data: Dict[str, Any],
    rainfall_mm: float = 0.0,
    duration_hours: float = 6.0,
    drainage_efficiency: float = 0.5,
    water_level_offset_m: float = 0.0,
) -> Dict[str, Any]:
    """Generate an elevation-guided illustrative flood spread; returns 0 impact when rainfall <= 5mm and offset == 0."""
    city = get_city_profile(city_name)
    buildings = osm_data.get("buildings", [])
    roads = osm_data.get("roads", [])

    # When observed rainfall is negligible (<= 5mm) and no manual offset, there is ZERO flood spread
    if rainfall_mm <= 5.0 and water_level_offset_m <= 0.0:
        return {
            "city": city.name,
            "rainfall_mm": rainfall_mm,
            "duration_hours": duration_hours,
            "drainage_efficiency": drainage_efficiency,
            "simulated_water_level_m": 0.0,
            "affected_area_km2": 0.0,
            "affected_buildings_count": 0,
            "affected_roads_count": 0,
            "is_illustrative": True,
            "simulation_disclaimer": (
                "Current observed rainfall is below runoff threshold (<= 5 mm): 0 simulated flood cells, "
                "0 exposed buildings, and 0 exposed roads. Use the simulation slider or Disaster Time Machine "
                "to model hypothetical heavy rainfall scenarios."
            ),
            "flood_cells": [],
            "affected_buildings": [],
            "affected_roads": [],
            "zone_impacts": [
                {
                    "zone_name": z.name,
                    "latitude": z.lat,
                    "longitude": z.lon,
                    "elevation_m": z.elevation_m,
                    "simulated_depth_m": 0.0,
                    "severity": "LOW",
                }
                for z in city.zones
            ],
            "generated_at": datetime.now(timezone.utc).isoformat(),
        }

    runoff_factor = max(0.0, 1.0 - drainage_efficiency * 0.65)
    duration_factor = min(2.2, 0.5 + duration_hours / 12.0)
    simulated_water_level_m = round(
        max(0.0, (max(0.0, rainfall_mm - 5.0) / 100.0) * 1.35 * runoff_factor * duration_factor + water_level_offset_m),
        2,
    )

    min_elev = min(z.elevation_m for z in city.zones)
    inundation_head_m = simulated_water_level_m * 11.5

    flood_cells: List[Dict[str, Any]] = []
    zone_impacts: List[Dict[str, Any]] = []
    affected_buildings: List[Dict[str, Any]] = []
    affected_roads: List[Dict[str, Any]] = []

    for z in city.zones:
        rel_elev = z.elevation_m - min_elev
        local_depth = max(0.0, (inundation_head_m - rel_elev * 0.55) * 0.14 * (1.2 - z.drainage_capacity * 0.4))
        local_depth = round(min(4.2, local_depth), 2)
        if local_depth > 0.08:
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    dist_decay = 1.0 - 0.25 * (abs(dy) + abs(dx))
                    cell_depth = round(local_depth * dist_decay, 2)
                    if cell_depth <= 0.05:
                        continue
                    flood_cells.append(
                        {
                            "zone_name": z.name,
                            "latitude": round(z.lat + dy * 0.0042, 6),
                            "longitude": round(z.lon + dx * 0.0046, 6),
                            "elevation_m": z.elevation_m,
                            "depth_m": cell_depth,
                            "radius_m": round(280 + cell_depth * 140, 1),
                        }
                    )
        zone_impacts.append(
            {
                "zone_name": z.name,
                "latitude": z.lat,
                "longitude": z.lon,
                "elevation_m": z.elevation_m,
                "simulated_depth_m": local_depth,
                "severity": "HIGH" if local_depth >= 0.85 else ("MEDIUM" if local_depth >= 0.30 else "LOW"),
            }
        )

    for b in buildings:
        b_lat, b_lon = b["latitude"], b["longitude"]
        best_depth = 0.0
        for zi in zone_impacts:
            d_deg = math.hypot(b_lat - zi["latitude"], b_lon - zi["longitude"])
            if d_deg < 0.018:
                falloff = max(0.0, 1.0 - d_deg / 0.018)
                best_depth = max(best_depth, zi["simulated_depth_m"] * falloff)
        if best_depth >= 0.22:
            affected_buildings.append(
                {
                    **b,
                    "estimated_water_depth_m": round(best_depth, 2),
                    "impact_level": "HIGH" if best_depth >= 0.75 else "MEDIUM",
                }
            )

    for rd in roads:
        coords = rd.get("coordinates", [])
        max_rd_depth = 0.0
        for pt in coords:
            lon, lat = pt[0], pt[1]
            for zi in zone_impacts:
                d_deg = math.hypot(lat - zi["latitude"], lon - zi["longitude"])
                if d_deg < 0.016:
                    max_rd_depth = max(max_rd_depth, zi["simulated_depth_m"] * max(0.0, 1.0 - d_deg / 0.016))
        if max_rd_depth >= 0.25:
            affected_roads.append(
                {
                    "osm_id": rd["osm_id"],
                    "name": rd["name"],
                    "highway_type": rd["highway_type"],
                    "coordinates": coords,
                    "estimated_water_depth_m": round(max_rd_depth, 2),
                    "status": "HAZARDOUS / WATERLOGGED" if max_rd_depth >= 0.65 else "POTENTIAL PONDING",
                }
            )

    affected_area_km2 = round(sum(max(0.0, zi["simulated_depth_m"]) * 2.35 for zi in zone_impacts), 2)

    return {
        "city": city.name,
        "rainfall_mm": rainfall_mm,
        "duration_hours": duration_hours,
        "drainage_efficiency": drainage_efficiency,
        "simulated_water_level_m": simulated_water_level_m,
        "affected_area_km2": affected_area_km2,
        "affected_buildings_count": len(affected_buildings),
        "affected_roads_count": len(affected_roads),
        "is_illustrative": True,
        "simulation_disclaimer": (
            "Illustrative elevation-guided flood-risk simulation using terrain elevation, drainage capacity, and scenario rainfall; "
            "not a physically calibrated 2D hydrodynamic model and not observed flooding."
        ),
        "flood_cells": flood_cells,
        "affected_buildings": affected_buildings[:80],
        "affected_roads": affected_roads[:40],
        "zone_impacts": sorted(zone_impacts, key=lambda x: x["simulated_depth_m"], reverse=True),
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }
