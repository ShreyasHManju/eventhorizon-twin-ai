"""Feature engineering for hydrological and topographic risk prediction."""
import numpy as np
import pandas as pd

ENGINEERED_FEATURES = [
    "rainfall_1h_mm",
    "rainfall_24h_mm",
    "rainfall_72h_mm",
    "temperature_c",
    "humidity_pct",
    "elevation_m",
    "slope_deg",
    "drainage_capacity",
    "water_proximity_km",
    "historical_flood_index",
    "antecedent_rain_index",
    "runoff_potential",
    "drainage_deficit",
    "topographic_wetness_proxy",
]


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    """Compute hydrological & terrain interaction features from cleaned environmental inputs."""
    out = df.copy()
    out["antecedent_rain_index"] = 0.55 * out["rainfall_24h_mm"] + 0.30 * out["rainfall_72h_mm"] + 1.2 * out["rainfall_1h_mm"]
    out["runoff_potential"] = out["rainfall_24h_mm"] * (1.0 - out["drainage_capacity"])
    out["drainage_deficit"] = np.maximum(0.0, out["rainfall_1h_mm"] - 25.0 * out["drainage_capacity"])
    out["topographic_wetness_proxy"] = np.log1p(1.0 / (out["slope_deg"] + 0.2)) * (1.0 / (out["water_proximity_km"] + 0.15))
    return out[ENGINEERED_FEATURES]
