"""Flood extent geospatial helper combining satellite change results with DEM zone profiles."""
from typing import Any, Dict, List


def extract_flood_extent_polygons(change_result: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Convert changed zones from satellite change detection into GeoJSON-ready polygon overlays."""
    overlays: List[Dict[str, Any]] = []
    for item in change_result.get("changed_zones", []):
        if item.get("new_water_km2", 0.0) <= 0.0:
            continue
        lat, lon = item["latitude"], item["longitude"]
        delta = min(0.015, 0.004 + item["new_water_km2"] * 0.004)
        overlays.append(
            {
                "zone_name": item["zone_name"],
                "new_water_km2": item["new_water_km2"],
                "polygon": [
                    [lon - delta, lat - delta],
                    [lon + delta, lat - delta],
                    [lon + delta, lat + delta],
                    [lon - delta, lat + delta],
                    [lon - delta, lat - delta],
                ],
            }
        )
    return overlays
