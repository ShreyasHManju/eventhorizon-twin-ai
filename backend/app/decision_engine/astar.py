"""Hazard-aware A* shortest-path algorithm over weighted geospatial road graphs."""
import heapq
import math
from typing import Dict, List, Optional, Set, Tuple


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


class RoadEdge:
    __slots__ = ("to_node", "distance_km", "hazard_score", "road_name", "is_blocked")

    def __init__(
        self,
        to_node: str,
        distance_km: float,
        hazard_score: float,
        road_name: str,
        is_blocked: bool = False,
    ) -> None:
        self.to_node = to_node
        self.distance_km = distance_km
        self.hazard_score = hazard_score
        self.road_name = road_name
        self.is_blocked = is_blocked


def astar_find_path(
    nodes: Dict[str, Tuple[float, float]],
    adj: Dict[str, List[RoadEdge]],
    start_id: str,
    goal_id: str,
    avoid_blocked: bool = True,
    penalized_edges: Optional[Set[Tuple[str, str]]] = None,
) -> Optional[Dict]:
    """Run A* search minimizing distance + hazard penalty while avoiding blocked segments."""
    if start_id not in nodes or goal_id not in nodes:
        return None

    goal_lat, goal_lon = nodes[goal_id]
    open_heap: List[Tuple[float, str]] = [(0.0, start_id)]
    came_from: Dict[str, Tuple[str, RoadEdge]] = {}
    g_score: Dict[str, float] = {start_id: 0.0}
    closed: Set[str] = set()
    pen_set = penalized_edges or set()

    while open_heap:
        _, current = heapq.heappop(open_heap)
        if current == goal_id:
            # Reconstruct path
            coords: List[List[float]] = []
            road_names: List[str] = []
            total_dist_km = 0.0
            max_hazard = 0.0
            edge_pairs: List[Tuple[str, str]] = []

            cur = goal_id
            path_nodes = [cur]
            while cur in came_from:
                prev, edge = came_from[cur]
                total_dist_km += edge.distance_km
                max_hazard = max(max_hazard, edge.hazard_score)
                if edge.road_name and (not road_names or road_names[-1] != edge.road_name):
                    road_names.append(edge.road_name)
                edge_pairs.append((prev, cur))
                path_nodes.append(prev)
                cur = prev

            path_nodes.reverse()
            road_names.reverse()
            for nid in path_nodes:
                lat, lon = nodes[nid]
                coords.append([lon, lat])

            # Assume average urban emergency speed of 28 km/h adjusted slightly for residual hazard
            avg_speed_kmh = max(14.0, 30.0 - max_hazard * 10.0)
            est_minutes = round((total_dist_km / avg_speed_kmh) * 60.0, 1)
            return {
                "path_nodes": path_nodes,
                "edge_pairs": edge_pairs,
                "coordinates": coords,
                "road_names": road_names,
                "distance_km": round(total_dist_km, 2),
                "estimated_minutes": est_minutes,
                "max_hazard_encountered": round(max_hazard, 2),
            }

        if current in closed:
            continue
        closed.add(current)

        for edge in adj.get(current, []):
            if avoid_blocked and edge.is_blocked:
                continue
            # Cost multiplies physical length by hazard penalty (up to 4.5x for hazardous roads)
            hazard_multiplier = 1.0 + (edge.hazard_score ** 1.6) * 3.5
            extra_alt_penalty = 2.5 if (current, edge.to_node) in pen_set or (edge.to_node, current) in pen_set else 1.0
            tentative_g = g_score[current] + edge.distance_km * hazard_multiplier * extra_alt_penalty

            if tentative_g < g_score.get(edge.to_node, float("inf")):
                came_from[edge.to_node] = (current, edge)
                g_score[edge.to_node] = tentative_g
                n_lat, n_lon = nodes[edge.to_node]
                h_est = haversine_km(n_lat, n_lon, goal_lat, goal_lon)
                heapq.heappush(open_heap, (tentative_g + h_est, edge.to_node))

    return None
