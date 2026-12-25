"""Real OpenStreetMap v0.6 Map API + Overpass + Nominatim + Copernicus/SRTM DEM service."""
import asyncio
from datetime import datetime, timezone
import json
import math
from pathlib import Path
from typing import Any, Dict, List, Tuple
import httpx

from app.config import CACHE_DIR, get_settings
from app.core.cities import get_city_profile

settings = get_settings()
OPEN_METEO_ELEVATION_URL = "https://api.open-meteo.com/v1/elevation"
OSM_V06_MAP_URL = "https://api.openstreetmap.org/api/0.6/map"
NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
_OSM_LOCKS: Dict[str, asyncio.Lock] = {}


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


class OSMService:
    """Retrieves real OSM buildings (footprints), roads, water bodies, hospitals/shelters, and DEM elevations."""

    def __init__(self, timeout_s: float = 18.0) -> None:
        self.timeout_s = timeout_s

    def _cache_path(self, prefix: str, city_key: str) -> Path:
        return CACHE_DIR / f"{prefix}_{city_key.lower().replace(' ', '_')}.json"

    async def get_city_features(self, city_name: str, force_refresh: bool = False) -> Dict[str, Any]:
        city = get_city_profile(city_name)
        lock = _OSM_LOCKS.setdefault(city.key, asyncio.Lock())
        async with lock:
            return await self._get_city_features_locked(city, force_refresh)

    async def _fetch_osm_v06_tile(
        self, client: httpx.AsyncClient, min_lon: float, min_lat: float, max_lon: float, max_lat: float
    ) -> List[Dict[str, Any]]:
        resp = await client.get(
            OSM_V06_MAP_URL,
            params={"bbox": f"{min_lon},{min_lat},{max_lon},{max_lat}"},
            headers={"Accept": "application/json"},
        )
        resp.raise_for_status()
        return resp.json().get("elements", [])

    async def _fetch_nominatim_facilities(self, client: httpx.AsyncClient, city_name: str) -> List[Dict[str, Any]]:
        facilities: List[Dict[str, Any]] = []
        for q, cat in ((f"hospital in {city_name}", "hospital"), (f"shelter OR community hall in {city_name}", "shelter")):
            try:
                resp = await client.get(
                    NOMINATIM_URL,
                    params={"q": q, "format": "json", "limit": 10},
                )
                resp.raise_for_status()
                for item in resp.json():
                    facilities.append(
                        {
                            "osm_id": f"nom_{item.get('osm_id', len(facilities))}",
                            "name": (item.get("display_name") or "").split(",")[0] or f"{cat.title()}",
                            "category": cat,
                            "latitude": round(float(item["lat"]), 6),
                            "longitude": round(float(item["lon"]), 6),
                            "address": item.get("display_name", city_name),
                            "data_source": "OpenStreetMap Nominatim",
                        }
                    )
            except Exception:
                pass
        return facilities

    async def _get_city_features_locked(self, city, force_refresh: bool = False) -> Dict[str, Any]:
        cache_path = self._cache_path("osm_v7", city.key)

        if not force_refresh and cache_path.exists():
            try:
                cached = json.loads(cache_path.read_text(encoding="utf-8"))
                fetched_at = datetime.fromisoformat(cached.get("fetched_at", "1970-01-01T00:00:00+00:00"))
                if (datetime.now(timezone.utc) - fetched_at).total_seconds() < 3600:
                    return cached
            except Exception:
                pass

        try:
            async with httpx.AsyncClient(
                timeout=self.timeout_s,
                headers={"User-Agent": "EventHorizonTwinAI/1.0 (GIS-Disaster-Intelligence)"},
            ) as client:
                # Query real micro-tiles: City Center + Peak-Risk Basins (Koramangala + Bellandur + Hebbal)
                tiles: List[Tuple[float, float, float, float]] = [
                    (city.lon - 0.007, city.lat - 0.006, city.lon + 0.007, city.lat + 0.006),
                ]
                for z in city.zones[:4]:
                    if len(tiles) >= 4:
                        break
                    if all(abs(z.lat - (t[1] + t[3]) / 2) > 0.015 or abs(z.lon - (t[0] + t[2]) / 2) > 0.015 for t in tiles):
                        tiles.append((z.lon - 0.006, z.lat - 0.005, z.lon + 0.006, z.lat + 0.005))

                tile_results = await asyncio.gather(
                    *[self._fetch_osm_v06_tile(client, *bbox) for bbox in tiles],
                    return_exceptions=True,
                )
                nom_facilities = await self._fetch_nominatim_facilities(client, city.name)

            buildings: List[Dict[str, Any]] = []
            roads: List[Dict[str, Any]] = []
            water_bodies: List[Dict[str, Any]] = []
            facilities: List[Dict[str, Any]] = list(nom_facilities)
            critical_infrastructure: List[Dict[str, Any]] = [
                {**fac, "infra_group": "hospital" if fac["category"] in ("hospital", "clinic") else "emergency"}
                for fac in nom_facilities
            ]
            seen_ids = set()

            for elements in tile_results:
                if isinstance(elements, Exception):
                    continue
                tile_roads = 0
                tile_bldgs = 0
                nodes_map: Dict[int, Tuple[float, float]] = {}
                for el in elements:
                    if el.get("type") == "node" and "lat" in el and "lon" in el:
                        nodes_map[el["id"]] = (float(el["lat"]), float(el["lon"]))

                for el in elements:
                    el_id = f"{el.get('type')}_{el.get('id')}"
                    if el_id in seen_ids:
                        continue
                    tags = el.get("tags", {})
                    if not tags:
                        continue

                    if el.get("type") == "node":
                        amenity = tags.get("amenity")
                        if amenity in ("hospital", "clinic", "fire_station", "police", "shelter", "community_centre", "school", "college", "university"):
                            seen_ids.add(el_id)
                            cat = (
                                "shelter"
                                if amenity in ("shelter", "community_centre")
                                else ("school" if amenity in ("school", "college", "university") else amenity)
                            )
                            item = {
                                "osm_id": str(el["id"]),
                                "name": tags.get("name") or f"OSM {cat.title()} #{el['id']}",
                                "category": cat,
                                "latitude": round(float(el["lat"]), 6),
                                "longitude": round(float(el["lon"]), 6),
                                "address": tags.get("addr:full") or tags.get("addr:street") or city.name,
                                "data_source": "OpenStreetMap API v0.6",
                            }
                            if cat != "school":
                                facilities.append(item)
                            if len(critical_infrastructure) < 120:
                                critical_infrastructure.append(
                                    {**item, "infra_group": "hospital" if cat in ("hospital", "clinic") else cat}
                                )
                        continue

                    if el.get("type") == "way":
                        nd_refs = el.get("nodes", [])
                        coords_latlon = [nodes_map[nid] for nid in nd_refs if nid in nodes_map]
                        if len(coords_latlon) < 2:
                            continue
                        coords_lonlat = [[round(lon, 6), round(lat, 6)] for lat, lon in coords_latlon]
                        avg_lat = sum(pt[0] for pt in coords_latlon) / len(coords_latlon)
                        avg_lon = sum(pt[1] for pt in coords_latlon) / len(coords_latlon)

                        amenity = tags.get("amenity")
                        if amenity in ("hospital", "clinic", "shelter", "community_centre", "school", "college", "university"):
                            seen_ids.add(el_id)
                            cat = (
                                "shelter"
                                if amenity in ("shelter", "community_centre")
                                else ("school" if amenity in ("school", "college", "university") else amenity)
                            )
                            item = {
                                "osm_id": str(el["id"]),
                                "name": tags.get("name") or f"OSM {cat.title()} #{el['id']}",
                                "category": cat,
                                "latitude": round(avg_lat, 6),
                                "longitude": round(avg_lon, 6),
                                "address": tags.get("addr:street") or city.name,
                                "data_source": "OpenStreetMap API v0.6",
                            }
                            if cat != "school":
                                facilities.append(item)
                            if len(critical_infrastructure) < 120:
                                critical_infrastructure.append(
                                    {**item, "infra_group": "hospital" if cat in ("hospital", "clinic") else cat}
                                )

                        if tags.get("bridge") in ("yes", "viaduct", "aqueduct") and "highway" in tags and len(critical_infrastructure) < 130:
                            critical_infrastructure.append(
                                {
                                    "osm_id": f"br_{el['id']}",
                                    "name": tags.get("name") or f"OSM Bridge ({tags['highway']}) #{el['id']}",
                                    "category": "bridge",
                                    "infra_group": "bridge",
                                    "latitude": round(avg_lat, 6),
                                    "longitude": round(avg_lon, 6),
                                    "address": tags.get("addr:street") or city.name,
                                    "data_source": "OpenStreetMap API v0.6",
                                }
                            )

                        is_closed_ring = len(coords_latlon) >= 4 and (
                            abs(coords_lonlat[0][0] - coords_lonlat[-1][0]) < 1e-4
                            and abs(coords_lonlat[0][1] - coords_lonlat[-1][1]) < 1e-4
                        )
                        if "highway" in tags and tags["highway"] in (
                            "motorway", "trunk", "primary", "secondary", "tertiary", "residential"
                        ) and tile_roads < 80 and len(roads) < 320:
                            seen_ids.add(el_id)
                            tile_roads += 1
                            length = sum(
                                _haversine_m(coords_latlon[i][0], coords_latlon[i][1], coords_latlon[i + 1][0], coords_latlon[i + 1][1])
                                for i in range(len(coords_latlon) - 1)
                            )
                            roads.append(
                                {
                                    "osm_id": str(el["id"]),
                                    "name": tags.get("name") or f"{tags['highway'].title()} #{el['id']}",
                                    "highway_type": tags["highway"],
                                    "elevation_m": city.elevation_m,
                                    "length_m": round(length, 1),
                                    "coordinates": coords_lonlat,
                                }
                            )
                        elif "building" in tags and is_closed_ring and tile_bldgs < 95 and len(buildings) < 360:
                            seen_ids.add(el_id)
                            tile_bldgs += 1
                            avg_lat = sum(pt[0] for pt in coords_latlon) / len(coords_latlon)
                            avg_lon = sum(pt[1] for pt in coords_latlon) / len(coords_latlon)
                            levels = tags.get("building:levels")
                            height = float(levels) * 3.5 if levels and str(levels).isdigit() else 12.0
                            buildings.append(
                                {
                                    "osm_id": str(el["id"]),
                                    "name": tags.get("name") or f"OSM Building #{el['id']}",
                                    "building_type": tags.get("building", "yes"),
                                    "latitude": round(avg_lat, 6),
                                    "longitude": round(avg_lon, 6),
                                    "footprint": coords_lonlat,
                                    "height_m": height,
                                    "elevation_m": city.elevation_m,
                                }
                            )
                        elif (tags.get("natural") == "water" or tags.get("waterway")) and len(water_bodies) < 50:
                            seen_ids.add(el_id)
                            w_type = tags.get("water") or tags.get("waterway") or "water"
                            is_areal_lake = (
                                is_closed_ring
                                and "waterway" not in tags
                                and w_type not in ("drain", "stream", "river", "canal", "ditch")
                                and (
                                    tags.get("natural") == "water"
                                    or tags.get("water") in ("lake", "pond", "reservoir", "basin", "lagoon")
                                )
                            )
                            water_bodies.append(
                                {
                                    "osm_id": str(el["id"]),
                                    "name": tags.get("name") or f"Water Feature #{el['id']}",
                                    "type": w_type,
                                    "geometry_type": "polygon" if is_areal_lake else "line",
                                    "polygon": coords_lonlat,
                                }
                            )

            if not buildings and not roads and not facilities:
                raise RuntimeError("No OSM geometries parsed from OpenStreetMap v0.6 API")

            result = {
                "city": city.name,
                "buildings": buildings,
                "roads": roads,
                "water_bodies": water_bodies,
                "facilities": facilities,
                "critical_infrastructure": critical_infrastructure,
                "data_source": "OpenStreetMap API v0.6 + Nominatim",
                "source_url": OSM_V06_MAP_URL,
                "data_status": "LIVE DATA",
                "fetched_at": datetime.now(timezone.utc).isoformat(),
            }
            cache_path.write_text(json.dumps(result, indent=2), encoding="utf-8")
            return result

        except Exception as exc:
            if cache_path.exists():
                try:
                    stale = json.loads(cache_path.read_text(encoding="utf-8"))
                    stale["data_status"] = "STALE DATA"
                    stale["error"] = f"OSM API failed ({type(exc).__name__}); using cached OSM snapshot from {stale.get('fetched_at')}."
                    return stale
                except Exception:
                    pass

            return {
                "city": city.name,
                "buildings": [],
                "roads": [],
                "water_bodies": [],
                "facilities": [],
                "data_source": "OpenStreetMap API v0.6 (Unavailable)",
                "source_url": OSM_V06_MAP_URL,
                "data_status": "DATA UNAVAILABLE",
                "fetched_at": datetime.now(timezone.utc).isoformat(),
                "error": str(exc),
            }

    async def get_elevation_grid(self, city_name: str) -> Dict[str, Any]:
        """Retrieve real terrain elevation samples via Open-Meteo Copernicus DEM or Open-Elevation SRTM."""
        city = get_city_profile(city_name)
        cache_path = self._cache_path("dem_v3", city.key)
        if cache_path.exists():
            try:
                return json.loads(cache_path.read_text(encoding="utf-8"))
            except Exception:
                pass

        lats = ",".join(str(z.lat) for z in city.zones)
        lons = ",".join(str(z.lon) for z in city.zones)
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(OPEN_METEO_ELEVATION_URL, params={"latitude": lats, "longitude": lons})
                resp.raise_for_status()
                elevs = resp.json().get("elevation", [])
            if len(elevs) == len(city.zones):
                grid = [
                    {
                        "zone_name": city.zones[i].name,
                        "latitude": city.zones[i].lat,
                        "longitude": city.zones[i].lon,
                        "elevation_m": round(float(elevs[i]), 1),
                    }
                    for i in range(len(city.zones))
                ]
                payload = {
                    "city": city.name,
                    "points": grid,
                    "data_source": "Open-Meteo Elevation API (Copernicus DEM GLO-90)",
                    "source_url": OPEN_METEO_ELEVATION_URL,
                    "data_status": "LIVE DATA",
                    "fetched_at": datetime.now(timezone.utc).isoformat(),
                }
                cache_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
                return payload
        except Exception:
            pass

        locations = [{"latitude": z.lat, "longitude": z.lon} for z in city.zones]
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(settings.OPEN_ELEVATION_URL, json={"locations": locations})
                resp.raise_for_status()
                results = resp.json().get("results", [])
            grid = [
                {
                    "zone_name": city.zones[i].name,
                    "latitude": r["latitude"],
                    "longitude": r["longitude"],
                    "elevation_m": round(float(r["elevation"]), 1),
                }
                for i, r in enumerate(results)
                if i < len(city.zones)
            ]
            payload = {
                "city": city.name,
                "points": grid,
                "data_source": "Open-Elevation (SRTM 30m DEM)",
                "source_url": settings.OPEN_ELEVATION_URL,
                "data_status": "LIVE DATA",
                "fetched_at": datetime.now(timezone.utc).isoformat(),
            }
            cache_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
            return payload
        except Exception as exc:
            return {
                "city": city.name,
                "points": [],
                "data_source": "Copernicus DEM / Open-Elevation SRTM (Unavailable)",
                "source_url": OPEN_METEO_ELEVATION_URL,
                "data_status": "DATA UNAVAILABLE",
                "error": str(exc),
            }
