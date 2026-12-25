"""Real-Time AI Emergency Route Intelligence combining OSRM, OpenStreetMap, Nominatim, and Hazard A*."""
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Set, Tuple
import httpx

from app.core.cities import get_city_profile
from app.decision_engine.astar import RoadEdge, astar_find_path, haversine_km

OSRM_ROUTE_URL = "https://router.project-osrm.org/route/v1/driving"
NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"


def _snap_key(lat: float, lon: float) -> str:
    return f"{round(lat, 3)}_{round(lon, 3)}"


def _evaluate_route_hazard(coords: List[List[float]], zones: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Score a polyline's hazard exposure against EventHorizon risk zones."""
    if not zones:
        return {"hazard_exposure": None, "hazard_level": "DATA UNAVAILABLE", "crossed_high_zones": []}

    max_exposure = 0.0
    sum_exposure = 0.0
    crossed_high: List[str] = []
    # Sample up to 80 vertices evenly for fast evaluation
    step = max(1, len(coords) // 80)
    sampled = coords[::step]
    for pt in sampled:
        lon, lat = pt[0], pt[1]
        local = 0.0
        for z in zones:
            d = haversine_km(lat, lon, z["latitude"], z["longitude"])
            if d < 1.8:
                influence = max(0.0, 1.0 - d / 1.8)
                val = float(z["risk_score"]) * influence
                if val > local:
                    local = val
                if z["risk_level"] == "HIGH" and d < 1.2 and z["zone_name"] not in crossed_high:
                    crossed_high.append(z["zone_name"])
        max_exposure = max(max_exposure, local)
        sum_exposure += local

    avg_exp = sum_exposure / max(1, len(sampled))
    combined = round(0.65 * max_exposure + 0.35 * avg_exp, 1)
    level = "HIGH" if combined >= 65.0 else ("MEDIUM" if combined >= 35.0 else "LOW")
    return {
        "hazard_exposure": combined,
        "hazard_level": level,
        "crossed_high_zones": crossed_high,
    }


async def geocode_address(query: str, city_name: str = "Bengaluru") -> Dict[str, Any]:
    """Convert manual address into verified coordinates using OpenStreetMap Nominatim."""
    city = get_city_profile(city_name)
    full_q = query if city.name.lower() in query.lower() else f"{query}, {city.name}, {city.country}"
    try:
        async with httpx.AsyncClient(
            timeout=8.0,
            headers={"User-Agent": "EventHorizonTwinAI/1.0 (Emergency-Route-Intelligence)"},
        ) as client:
            resp = await client.get(
                NOMINATIM_URL,
                params={"q": full_q, "format": "json", "limit": 5},
            )
            resp.raise_for_status()
            items = resp.json()
        return {
            "query": query,
            "results": [
                {
                    "display_name": it.get("display_name"),
                    "latitude": float(it["lat"]),
                    "longitude": float(it["lon"]),
                    "type": it.get("type"),
                }
                for it in items
            ],
            "data_source": "OpenStreetMap Nominatim Geocoder",
            "source_url": NOMINATIM_URL,
            "data_status": "LIVE DATA",
        }
    except Exception as exc:
        return {
            "query": query,
            "results": [],
            "data_source": "OpenStreetMap Nominatim Geocoder (Unreachable)",
            "source_url": NOMINATIM_URL,
            "data_status": "DATA UNAVAILABLE",
            "error": str(exc),
        }


async def _fetch_osrm_routes(s_lat: float, s_lon: float, e_lat: float, e_lon: float) -> Tuple[List[Dict[str, Any]], str]:
    """Query OSRM for genuine OpenStreetMap driving routes & alternatives."""
    url = f"{OSRM_ROUTE_URL}/{s_lon},{s_lat};{e_lon},{e_lat}"
    try:
        async with httpx.AsyncClient(
            timeout=10.0,
            headers={"User-Agent": "EventHorizonTwinAI/1.0"},
        ) as client:
            resp = await client.get(
                url,
                params={"overview": "full", "geometries": "geojson", "alternatives": "true", "steps": "true"},
            )
            resp.raise_for_status()
            data = resp.json()
        if data.get("code") != "Ok":
            return [], f"OSRM returned {data.get('code')}"

        out: List[Dict[str, Any]] = []
        for idx, rt in enumerate(data.get("routes", [])):
            coords = rt.get("geometry", {}).get("coordinates", [])
            road_names: List[str] = []
            for leg in rt.get("legs", []):
                for st in leg.get("steps", []):
                    nm = st.get("name")
                    if nm and (not road_names or road_names[-1] != nm):
                        road_names.append(nm)
            out.append(
                {
                    "label": "OSRM Primary Driving Route" if idx == 0 else f"OSRM Alternative #{idx}",
                    "coordinates": coords,
                    "road_names": road_names[:18] or ["OpenStreetMap Road Network"],
                    "distance_km": round(float(rt["distance"]) / 1000.0, 2),
                    "estimated_minutes": round(float(rt["duration"]) / 60.0, 1),
                    "engine": "OSRM (OpenStreetMap Driving Graph)",
                }
            )
        return out, "LIVE DATA"
    except Exception as exc:
        return [], f"DATA UNAVAILABLE ({type(exc).__name__})"


def _run_astar_over_osm(
    osm_data: Dict[str, Any],
    zones: List[Dict[str, Any]],
    s_lat: float,
    s_lon: float,
    e_lat: float,
    e_lon: float,
    avoid_hazard_threshold: float,
) -> Tuple[Optional[Dict[str, Any]], List[Dict[str, Any]]]:
    """Run hazard-weighted A* over real OSM Overpass road segments."""
    roads = osm_data.get("roads", [])
    if not roads:
        return None, []

    nodes: Dict[str, Tuple[float, float]] = {}
    adj: Dict[str, List[RoadEdge]] = {}
    blocked_segments: List[Dict[str, Any]] = []

    def _seg_hazard(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
        if not zones:
            return 0.0
        mid_lat = (lat1 + lat2) / 2.0
        mid_lon = (lon1 + lon2) / 2.0
        max_h = 0.0
        for z in zones:
            d = haversine_km(mid_lat, mid_lon, z["latitude"], z["longitude"])
            if d < 2.0:
                influence = max(0.0, 1.0 - d / 2.0)
                max_h = max(max_h, (float(z["risk_score"]) / 100.0) * influence)
        return round(min(1.0, max_h), 2)

    def _add_edge(u: str, v: str, dist: float, haz: float, name: str, blocked: bool):
        adj.setdefault(u, []).append(RoadEdge(v, dist, haz, name, blocked))
        adj.setdefault(v, []).append(RoadEdge(u, dist, haz, name, blocked))

    for rd in roads:
        coords = rd.get("coordinates", [])
        if len(coords) < 2:
            continue
        rname = rd.get("name", "OSM Road")
        for i in range(len(coords) - 1):
            lon1, lat1 = coords[i][0], coords[i][1]
            lon2, lat2 = coords[i + 1][0], coords[i + 1][1]
            u, v = _snap_key(lat1, lon1), _snap_key(lat2, lon2)
            if u == v:
                continue
            nodes[u], nodes[v] = (lat1, lon1), (lat2, lon2)
            dist = max(0.04, haversine_km(lat1, lon1, lat2, lon2))
            haz = _seg_hazard(lat1, lon1, lat2, lon2)
            is_blocked = haz >= avoid_hazard_threshold
            _add_edge(u, v, dist, haz, rname, is_blocked)
            if is_blocked:
                blocked_segments.append(
                    {"road_name": rname, "hazard_score": haz, "coordinates": [[lon1, lat1], [lon2, lat2]]}
                )

    node_ids = list(nodes.keys())
    for i in range(len(node_ids)):
        u = node_ids[i]
        lat1, lon1 = nodes[u]
        for j in range(i + 1, min(len(node_ids), i + 25)):
            v = node_ids[j]
            lat2, lon2 = nodes[v]
            d = haversine_km(lat1, lon1, lat2, lon2)
            if d < 0.45:
                haz = _seg_hazard(lat1, lon1, lat2, lon2)
                _add_edge(u, v, d, haz, "OSM Junction Link", haz >= avoid_hazard_threshold)

    start_id, goal_id = "START_NODE", "GOAL_NODE"
    nodes[start_id] = (s_lat, s_lon)
    nodes[goal_id] = (e_lat, e_lon)
    for anchor_id, a_lat, a_lon in ((start_id, s_lat, s_lon), (goal_id, e_lat, e_lon)):
        nearest = sorted(
            [(haversine_km(a_lat, a_lon, lat, lon), nid) for nid, (lat, lon) in nodes.items() if nid not in (start_id, goal_id)],
            key=lambda x: x[0],
        )[:3]
        for d, nid in nearest:
            n_lat, n_lon = nodes[nid]
            haz = _seg_hazard(a_lat, a_lon, n_lat, n_lon)
            _add_edge(anchor_id, nid, max(0.05, d), haz * 0.5, "Access Road", False)

    path = astar_find_path(nodes, adj, start_id, goal_id, avoid_blocked=True)
    if path:
        path.pop("path_nodes", None)
        path.pop("edge_pairs", None)
        path["engine"] = "Hazard-Weighted A* (OSM Road Graph)"
        path["label"] = "A* Lowest-Hazard Detour"
    return path, blocked_segments


async def plan_emergency_route(
    city_name: str,
    osm_data: Dict[str, Any],
    risk_data: Dict[str, Any],
    start_name: Optional[str] = None,
    end_name: Optional[str] = None,
    start_lat: Optional[float] = None,
    start_lon: Optional[float] = None,
    end_lat: Optional[float] = None,
    end_lon: Optional[float] = None,
    mode: str = "find_route",
    avoid_hazard_threshold: float = 0.65,
    verified_closures: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """Compute real OSRM driving routes + Hazard-Weighted A* emergency routes."""
    city = get_city_profile(city_name)
    zones = risk_data.get("zones", [])
    facilities = osm_data.get("facilities", [])

    default_start = city.zones[0]
    default_end = city.zones[min(6, len(city.zones) - 1)]

    def _resolve_zone(name: Optional[str], fallback):
        if name:
            for z in city.zones:
                if name.lower() in z.name.lower():
                    return z.name, z.lat, z.lon
            for f in facilities:
                if name.lower() in f["name"].lower():
                    return f["name"], f["latitude"], f["longitude"]
        return fallback.name, fallback.lat, fallback.lon

    s_label, s_lat, s_lon = _resolve_zone(start_name, default_start)
    if start_lat is not None and start_lon is not None:
        s_lat, s_lon = float(start_lat), float(start_lon)
        s_label = start_name or f"Custom ({s_lat:.4f}, {s_lon:.4f})"

    # Handle Nearest Hospital / Safe Shelter resolution from real OSM facilities
    e_label, e_lat, e_lon = _resolve_zone(end_name, default_end)
    selected_facility: Optional[Dict[str, Any]] = None
    if mode in ("nearest_hospital", "safe_shelter") and facilities:
        target_cats = ("hospital", "clinic") if mode == "nearest_hospital" else ("shelter", "community_centre")
        matching = [f for f in facilities if f["category"] in target_cats]
        if not matching and mode == "safe_shelter":
            matching = [f for f in facilities if f["category"] in ("hospital", "fire_station", "police")]
        if matching:
            matching.sort(key=lambda f: haversine_km(s_lat, s_lon, f["latitude"], f["longitude"]))
            selected_facility = matching[0]
            e_label = selected_facility["name"]
            e_lat = selected_facility["latitude"]
            e_lon = selected_facility["longitude"]
    elif end_lat is not None and end_lon is not None:
        e_lat, e_lon = float(end_lat), float(end_lon)
        e_label = end_name or f"Custom ({e_lat:.4f}, {e_lon:.4f})"

    osrm_routes, osrm_status = await _fetch_osrm_routes(s_lat, s_lon, e_lat, e_lon)
    astar_route, blocked_segments = _run_astar_over_osm(
        osm_data, zones, s_lat, s_lon, e_lat, e_lon, avoid_hazard_threshold
    )

    candidates: List[Dict[str, Any]] = []
    for rt in osrm_routes:
        haz_info = _evaluate_route_hazard(rt["coordinates"], zones)
        candidates.append({**rt, **haz_info})

    if astar_route:
        haz_info = _evaluate_route_hazard(astar_route["coordinates"], zones)
        candidates.append({**astar_route, **haz_info})

    if not candidates:
        return {
            "city": city.name,
            "start_name": s_label,
            "end_name": e_label,
            "start_coords": [s_lat, s_lon],
            "end_coords": [e_lat, e_lon],
            "primary_route": None,
            "fastest_route": None,
            "shortest_route": None,
            "safest_route": None,
            "alternative_route": None,
            "avoided_hazards": 0,
            "blocked_segments": [],
            "selected_facility": selected_facility,
            "reroute_recommended": False,
            "route_status": "DATA UNAVAILABLE",
            "hazard_data_status": risk_data.get("data_status", "DATA UNAVAILABLE"),
            "algorithm": "OSRM + Hazard-Weighted A*",
            "disclaimer": (
                f"Route calculation unavailable: OSRM ({osrm_status}) and local OSM road graph returned no connected paths."
            ),
            "data_source": "OSRM / OpenStreetMap (Unavailable)",
            "calculated_at": datetime.now(timezone.utc).isoformat(),
        }

    # Derive Fastest, Shortest, and Safest (Lowest Hazard Exposure)
    osrm_only = [c for c in candidates if "OSRM" in c["engine"]]
    fastest = min(osrm_only or candidates, key=lambda c: c["estimated_minutes"])
    shortest = min(osrm_only or candidates, key=lambda c: c["distance_km"])
    safest = min(
        candidates,
        key=lambda c: ((c["hazard_exposure"] if c["hazard_exposure"] is not None else 0.0), c["distance_km"]),
    )

    primary = safest if mode == "safest" else fastest
    alt_candidates = [c for c in candidates if c is not primary]
    alternative = alt_candidates[0] if alt_candidates else None

    primary_haz = primary.get("hazard_exposure")
    reroute_recommended = bool(primary_haz is not None and primary_haz >= 65.0)

    return {
        "city": city.name,
        "start_name": s_label,
        "end_name": e_label,
        "start_coords": [s_lat, s_lon],
        "end_coords": [e_lat, e_lon],
        "mode": mode,
        "primary_route": primary,
        "fastest_route": fastest,
        "shortest_route": shortest,
        "safest_route": safest,
        "alternative_route": alternative,
        "avoided_hazards": len(blocked_segments),
        "blocked_segments": blocked_segments[:25],
        "verified_closures": verified_closures or [],
        "selected_facility": selected_facility,
        "reroute_recommended": reroute_recommended,
        "route_status": (
            "HIGH-RISK REROUTE ADVISED" if reroute_recommended else f"ACTIVE ({osrm_status})"
        ),
        "hazard_data_status": risk_data.get("data_status", "DATA UNAVAILABLE"),
        "algorithm": "OSRM Real Road Routing + Hazard-Weighted A*",
        "disclaimer": (
            "Planning recommendation computed from OpenStreetMap/OSRM road network and EventHorizon hazard estimates. "
            "No live traffic feed is integrated, and this is NOT an official evacuation instruction or guarantee of safety."
        ),
        "data_source": f"OSRM ({osrm_status}) + {osm_data.get('data_source', 'OpenStreetMap')}",
        "calculated_at": datetime.now(timezone.utc).isoformat(),
    }
