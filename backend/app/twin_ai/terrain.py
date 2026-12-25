"""3D Terrain Intelligence: Copernicus DEM elevation, slope analysis, drainage vectors, and cross-sections."""
from datetime import datetime, timezone
import math
from typing import Any, Dict, List, Optional
import httpx

from app.core.cities import get_city_profile

OPEN_METEO_ELEVATION_URL = "https://api.open-meteo.com/v1/elevation"


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def compute_terrain_intelligence(city_name: str, dem_data: Dict[str, Any]) -> Dict[str, Any]:
    """Compute real slope statistics and downslope drainage flow vectors across city micro-zones."""
    city = get_city_profile(city_name)
    dem_map = {p["zone_name"]: float(p["elevation_m"]) for p in dem_data.get("points", [])}

    zones_elev = []
    for z in city.zones:
        elev = dem_map.get(z.name, z.elevation_m)
        zones_elev.append(
            {
                "zone_name": z.name,
                "latitude": z.lat,
                "longitude": z.lon,
                "elevation_m": round(elev, 1),
                "slope_deg": z.slope_deg,
            }
        )

    ridge_zone = max(zones_elev, key=lambda x: x["elevation_m"])
    basin_zone = min(zones_elev, key=lambda x: x["elevation_m"])

    # Compute steepest neighboring downslope drainage vector per zone
    drainage_vectors: List[Dict[str, Any]] = []
    for src in zones_elev:
        best_target = None
        best_slope_rad = 0.0
        for dst in zones_elev:
            if dst["zone_name"] == src["zone_name"]:
                continue
            dist_km = _haversine_km(src["latitude"], src["longitude"], dst["latitude"], dst["longitude"])
            drop_m = src["elevation_m"] - dst["elevation_m"]
            if dist_km <= 10.5 and drop_m >= 5.0:
                slope_rad = drop_m / max(100.0, dist_km * 1000.0)
                if slope_rad > best_slope_rad:
                    best_slope_rad = slope_rad
                    best_target = (dst, dist_km, drop_m, slope_rad)
        if best_target:
            dst, dist_km, drop_m, slope_rad = best_target
            drainage_vectors.append(
                {
                    "from_zone": src["zone_name"],
                    "to_zone": dst["zone_name"],
                    "from_coords": [src["longitude"], src["latitude"]],
                    "to_coords": [dst["longitude"], dst["latitude"]],
                    "elevation_drop_m": round(drop_m, 1),
                    "distance_km": round(dist_km, 2),
                    "slope_deg": round(math.degrees(math.atan(slope_rad)), 2),
                }
            )

    drainage_vectors.sort(key=lambda v: v["elevation_drop_m"], reverse=True)
    avg_slope = round(sum(z["slope_deg"] for z in zones_elev) / max(1, len(zones_elev)), 2)

    return {
        "city": city.name,
        "ridge_zone": ridge_zone["zone_name"],
        "ridge_elevation_m": ridge_zone["elevation_m"],
        "lowest_basin_zone": basin_zone["zone_name"],
        "lowest_elevation_m": basin_zone["elevation_m"],
        "relief_m": round(ridge_zone["elevation_m"] - basin_zone["elevation_m"], 1),
        "mean_slope_deg": avg_slope,
        "drainage_vectors": drainage_vectors[:14],
        "data_source": dem_data.get("data_source", "Copernicus DEM GLO-90"),
        "data_status": dem_data.get("data_status", "LIVE DATA"),
        "underground_infrastructure_note": (
            "Surface/open stormwater drains (`waterway=drain/stream`) are mapped from OpenStreetMap v0.6; "
            "proprietary municipal underground storm/sewer CAD networks are DATA UNAVAILABLE without utility GIS access."
        ),
    }


async def fetch_terrain_cross_section(
    city_name: str,
    start_lat: Optional[float] = None,
    start_lon: Optional[float] = None,
    end_lat: Optional[float] = None,
    end_lon: Optional[float] = None,
    samples: int = 16,
) -> Dict[str, Any]:
    """Sample real Copernicus DEM GLO-90 elevations along a 3D cross-section transect."""
    city = get_city_profile(city_name)
    # Default Bengaluru transect: Majestic Ridge -> Koramangala -> Bellandur/Varthur Lowland
    if start_lat is None or start_lon is None or end_lat is None or end_lon is None:
        if city.key == "Bengaluru":
            start_lat, start_lon = 12.9767, 77.5713
            end_lat, end_lon = 12.9260, 77.6762
        else:
            start_lat, start_lon = city.lat + 0.03, city.lon - 0.03
            end_lat, end_lon = city.lat - 0.03, city.lon + 0.03

    n = max(6, min(24, samples))
    pts = []
    total_km = _haversine_km(start_lat, start_lon, end_lat, end_lon)
    for i in range(n):
        t = i / (n - 1)
        pts.append(
            (
                round(start_lat + t * (end_lat - start_lat), 6),
                round(start_lon + t * (end_lon - start_lon), 6),
                round(t * total_km, 2),
            )
        )

    try:
        lats = ",".join(str(p[0]) for p in pts)
        lons = ",".join(str(p[1]) for p in pts)
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(OPEN_METEO_ELEVATION_URL, params={"latitude": lats, "longitude": lons})
            resp.raise_for_status()
            elevs = resp.json().get("elevation", [])
        if len(elevs) != len(pts):
            raise ValueError("Elevation sample count mismatch")

        profile = []
        for i, (lat, lon, dist_km) in enumerate(pts):
            elev = round(float(elevs[i]), 1)
            slope_deg = 0.0
            if i > 0:
                d_m = max(10.0, (dist_km - pts[i - 1][2]) * 1000.0)
                slope_deg = round(math.degrees(math.atan(abs(elev - float(elevs[i - 1])) / d_m)), 2)
            profile.append(
                {
                    "distance_km": dist_km,
                    "latitude": lat,
                    "longitude": lon,
                    "elevation_m": elev,
                    "slope_deg": slope_deg,
                }
            )
        return {
            "city": city.name,
            "start_coords": [start_lat, start_lon],
            "end_coords": [end_lat, end_lon],
            "total_distance_km": round(total_km, 2),
            "profile": profile,
            "data_source": "Open-Meteo Elevation API (Copernicus DEM GLO-90)",
            "data_status": "LIVE DATA",
            "fetched_at": datetime.now(timezone.utc).isoformat(),
        }
    except Exception as exc:
        return {
            "city": city.name,
            "start_coords": [start_lat, start_lon],
            "end_coords": [end_lat, end_lon],
            "total_distance_km": round(total_km, 2),
            "profile": [],
            "data_source": "Copernicus DEM GLO-90 (Unavailable)",
            "data_status": "DATA UNAVAILABLE",
            "error": str(exc),
            "fetched_at": datetime.now(timezone.utc).isoformat(),
        }
