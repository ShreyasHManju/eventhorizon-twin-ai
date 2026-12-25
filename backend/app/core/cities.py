"""Supported city profiles and Bengaluru micro-zone geographical registry."""
from dataclasses import dataclass
from typing import Dict, List


@dataclass(frozen=True)
class ZoneProfile:
    name: str
    lat: float
    lon: float
    elevation_m: float
    slope_deg: float
    historical_flood_index: float
    drainage_capacity: float
    water_proximity_km: float


@dataclass(frozen=True)
class CityProfile:
    key: str
    name: str
    state_region: str
    country: str
    lat: float
    lon: float
    elevation_m: float
    bbox: List[float]  # [min_lon, min_lat, max_lon, max_lat]
    zones: List[ZoneProfile]


CITIES: Dict[str, CityProfile] = {
    "Bengaluru": CityProfile(
        key="Bengaluru",
        name="Bengaluru",
        state_region="Karnataka",
        country="India",
        lat=12.9716,
        lon=77.5946,
        elevation_m=920.0,
        bbox=[77.45, 12.82, 77.78, 13.14],
        zones=[
            ZoneProfile("Koramangala", 12.9352, 77.6245, 886.0, 1.4, 0.88, 0.42, 0.25),
            ZoneProfile("Bellandur", 12.9260, 77.6762, 874.0, 1.1, 0.92, 0.35, 0.12),
            ZoneProfile("Silk Board / Madiwala", 12.9177, 77.6238, 882.0, 1.3, 0.85, 0.40, 0.20),
            ZoneProfile("Varthur", 12.9388, 77.7465, 872.0, 1.0, 0.89, 0.38, 0.14),
            ZoneProfile("KR Puram", 13.0012, 77.6962, 884.0, 1.7, 0.74, 0.46, 0.22),
            ZoneProfile("Marathahalli", 12.9591, 77.6974, 880.0, 1.5, 0.79, 0.44, 0.26),
            ZoneProfile("HSR Layout", 12.9121, 77.6446, 885.0, 1.6, 0.76, 0.47, 0.28),
            ZoneProfile("Bommanahalli", 12.9030, 77.6285, 887.0, 1.7, 0.72, 0.48, 0.34),
            ZoneProfile("Mahadevapura", 12.9912, 77.6870, 886.0, 1.8, 0.71, 0.49, 0.30),
            ZoneProfile("Whitefield", 12.9698, 77.7500, 890.0, 1.9, 0.68, 0.50, 0.40),
            ZoneProfile("Hebbal", 13.0358, 77.5970, 895.0, 2.1, 0.64, 0.58, 0.30),
            ZoneProfile("Peenya / Dasarahalli", 13.0329, 77.5273, 902.0, 2.0, 0.62, 0.52, 0.45),
            ZoneProfile("Ulsoor / Halasuru", 12.9817, 77.6285, 897.0, 2.1, 0.58, 0.56, 0.18),
            ZoneProfile("Indiranagar", 12.9784, 77.6408, 906.0, 2.3, 0.52, 0.62, 0.85),
            ZoneProfile("Yelahanka", 13.1007, 77.5963, 912.0, 2.8, 0.46, 0.66, 0.55),
            ZoneProfile("Banashankari", 12.9255, 77.5468, 908.0, 2.4, 0.45, 0.64, 0.75),
            ZoneProfile("Kengeri / RR Nagar", 12.9096, 77.4842, 892.0, 2.2, 0.54, 0.59, 0.32),
            ZoneProfile("Electronic City", 12.8399, 77.6770, 908.0, 2.5, 0.44, 0.65, 0.95),
            ZoneProfile("Rajajinagar / Malleshwaram", 12.9982, 77.5530, 922.0, 2.9, 0.34, 0.73, 0.88),
            ZoneProfile("Majestic / CBD", 12.9767, 77.5713, 924.0, 3.2, 0.35, 0.72, 1.20),
            ZoneProfile("Jayanagar", 12.9308, 77.5838, 916.0, 2.6, 0.32, 0.75, 1.10),
        ],
    ),
    "Mumbai": CityProfile(
        key="Mumbai",
        name="Mumbai",
        state_region="Maharashtra",
        country="India",
        lat=19.0760,
        lon=72.8777,
        elevation_m=14.0,
        bbox=[72.77, 18.89, 72.99, 19.27],
        zones=[
            ZoneProfile("Hindmata / Dadar", 19.0096, 72.8432, 4.0, 0.6, 0.94, 0.32, 0.40),
            ZoneProfile("Sion", 19.0434, 72.8634, 5.5, 0.8, 0.86, 0.38, 0.30),
            ZoneProfile("Kurla / Mithi Basin", 19.0726, 72.8794, 4.8, 0.7, 0.91, 0.34, 0.15),
            ZoneProfile("Andheri Subway", 19.1197, 72.8464, 7.2, 1.2, 0.79, 0.45, 0.60),
            ZoneProfile("Colaba", 18.9067, 72.8147, 9.5, 1.8, 0.48, 0.68, 0.25),
            ZoneProfile("Powai", 19.1176, 72.9060, 28.0, 3.8, 0.36, 0.74, 0.35),
        ],
    ),
    "Chennai": CityProfile(
        key="Chennai",
        name="Chennai",
        state_region="Tamil Nadu",
        country="India",
        lat=13.0827,
        lon=80.2707,
        elevation_m=6.7,
        bbox=[80.16, 12.92, 80.32, 13.20],
        zones=[
            ZoneProfile("Velachery", 12.9815, 80.2180, 4.2, 0.5, 0.91, 0.36, 0.18),
            ZoneProfile("Pallikaranai", 12.9369, 80.2072, 3.4, 0.4, 0.95, 0.30, 0.10),
            ZoneProfile("T. Nagar", 13.0418, 80.2341, 8.1, 1.1, 0.70, 0.52, 0.90),
            ZoneProfile("Adyar", 13.0012, 80.2565, 5.8, 0.9, 0.78, 0.48, 0.16),
            ZoneProfile("Anna Nagar", 13.0850, 80.2101, 11.0, 1.6, 0.42, 0.70, 1.40),
        ],
    ),
    "Kochi": CityProfile(
        key="Kochi",
        name="Kochi",
        state_region="Kerala",
        country="India",
        lat=9.9312,
        lon=76.2673,
        elevation_m=4.5,
        bbox=[76.20, 9.86, 76.38, 10.06],
        zones=[
            ZoneProfile("Edappally", 10.0236, 76.3116, 5.0, 0.9, 0.84, 0.44, 0.25),
            ZoneProfile("Aluva / Periyar", 10.1076, 76.3516, 6.2, 1.1, 0.89, 0.40, 0.12),
            ZoneProfile("Ernakulam South", 9.9690, 76.2905, 3.8, 0.6, 0.77, 0.48, 0.20),
            ZoneProfile("Fort Kochi", 9.9658, 76.2421, 3.2, 0.7, 0.62, 0.56, 0.15),
        ],
    ),
}


def get_city_profile(city_name: str) -> CityProfile:
    for key, profile in CITIES.items():
        if key.lower() == city_name.strip().lower():
            return profile
    return CITIES["Bengaluru"]
