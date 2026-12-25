"""Satellite-based water-extent change detection using genuine downloaded scene imagery."""
from typing import Any, Dict, List
import numpy as np

from app.core.cities import get_city_profile
from app.satellite.imagery_loader import load_scene_array


def _compute_water_mask(rgb: np.ndarray, threshold: float) -> np.ndarray:
    """Normalized RGB water-likeness mask separating dark/blue water pixels from land/clouds."""
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    blue_excess = (b - r) + 0.35 * (g - r)
    brightness = (r + g + b) / 3.0
    # Exclude bright cloud pixels (brightness > 0.78)
    non_cloud = brightness < 0.78
    water_score = np.clip(blue_excess + (0.24 - brightness) * 0.6, -1.0, 1.0)
    return non_cloud & (water_score > threshold)


async def detect_water_change(
    city_name: str,
    before_scene: Dict[str, Any],
    after_scene: Dict[str, Any],
    threshold: float = 0.18,
) -> Dict[str, Any]:
    """Compare two real satellite scene thumbnails; report DATA UNAVAILABLE if imagery cannot be fetched."""
    city = get_city_profile(city_name)
    before_arr, mode_b = await load_scene_array(before_scene.get("thumbnail_url"), size=(128, 128))
    after_arr, mode_a = await load_scene_array(after_scene.get("thumbnail_url"), size=(128, 128))

    if before_arr is None or after_arr is None:
        return {
            "city": city.name,
            "before_scene_id": before_scene["scene_id"],
            "after_scene_id": after_scene["scene_id"],
            "before_captured_at": before_scene["captured_at"],
            "after_captured_at": after_scene["captured_at"],
            "water_gain_km2": None,
            "permanent_water_km2": None,
            "estimated_flood_extent_km2": None,
            "changed_zones": [],
            "method": f"Change detection skipped (Before: {mode_b}, After: {mode_a})",
            "disclaimer": (
                "Both selected scenes must have downloadable public optical/browse imagery (e.g., Sentinel-2 L2A thumbnail) "
                "or authenticated Copernicus CDSE credentials for SAR GeoTIFF processing."
            ),
            "data_status": "DATA UNAVAILABLE",
        }

    before_water = _compute_water_mask(before_arr, threshold)
    after_water = _compute_water_mask(after_arr, threshold)

    permanent_mask = before_water & after_water
    new_water_mask = after_water & (~before_water)

    min_lon, min_lat, max_lon, max_lat = city.bbox
    bbox_width_km = max(1.0, (max_lon - min_lon) * 111.0 * 0.96)
    bbox_height_km = max(1.0, (max_lat - min_lat) * 111.0)
    h, w = new_water_mask.shape
    pixel_area_km2 = (bbox_width_km * bbox_height_km) / float(h * w)

    permanent_km2 = round(float(np.sum(permanent_mask)) * pixel_area_km2, 2)
    water_gain_km2 = round(float(np.sum(new_water_mask)) * pixel_area_km2, 2)

    changed_zones: List[Dict[str, Any]] = []
    for z in city.zones:
        ny = int(np.clip((max_lat - z.lat) / max(1e-6, max_lat - min_lat) * (h - 1), 0, h - 1))
        nx = int(np.clip((z.lon - min_lon) / max(1e-6, max_lon - min_lon) * (w - 1), 0, w - 1))
        patch_new = new_water_mask[max(0, ny - 4) : min(h, ny + 5), max(0, nx - 4) : min(w, nx + 5)]
        patch_perm = permanent_mask[max(0, ny - 4) : min(h, ny + 5), max(0, nx - 4) : min(w, nx + 5)]
        new_px = int(np.sum(patch_new))
        perm_px = int(np.sum(patch_perm))
        if new_px > 0 or perm_px > 0:
            changed_zones.append(
                {
                    "zone_name": z.name,
                    "latitude": z.lat,
                    "longitude": z.lon,
                    "new_water_km2": round(new_px * pixel_area_km2, 3),
                    "permanent_water_km2": round(perm_px * pixel_area_km2, 3),
                    "change_confidence_note": "Algorithmic preview-band water index estimate; requires multispectral verification.",
                }
            )

    return {
        "city": city.name,
        "before_scene_id": before_scene["scene_id"],
        "after_scene_id": after_scene["scene_id"],
        "before_captured_at": before_scene["captured_at"],
        "after_captured_at": after_scene["captured_at"],
        "water_gain_km2": water_gain_km2,
        "permanent_water_km2": permanent_km2,
        "estimated_flood_extent_km2": water_gain_km2,
        "changed_zones": sorted(changed_zones, key=lambda c: c["new_water_km2"], reverse=True),
        "method": "Multi-temporal Cloud-Filtered Water-Index & Permanent-Water Mask Differencing (Real Scene Imagery)",
        "disclaimer": (
            "Detected water-extent changes are algorithmic estimates from scene previews, not ground-verified flood claims. "
            "Cloud shadows, urban shadows, and sensor differences can affect classification."
        ),
        "data_status": "HISTORICAL DATA",
    }
