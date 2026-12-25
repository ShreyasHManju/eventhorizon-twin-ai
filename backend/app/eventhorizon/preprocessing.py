"""Data cleaning and preprocessing for EventHorizon ML pipeline."""
import pandas as pd

NUMERIC_INPUT_COLS = [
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
]


def clean_environmental_dataframe(df: pd.DataFrame) -> pd.DataFrame:
    """Impute missing numeric values and enforce physically valid ranges."""
    cleaned = df.copy()
    for col in NUMERIC_INPUT_COLS:
        if col not in cleaned.columns:
            cleaned[col] = 0.0
        cleaned[col] = pd.to_numeric(cleaned[col], errors="coerce")
        cleaned[col] = cleaned[col].fillna(cleaned[col].median() if cleaned[col].notna().any() else 0.0)

    cleaned["rainfall_1h_mm"] = cleaned["rainfall_1h_mm"].clip(0.0, 500.0)
    cleaned["rainfall_24h_mm"] = cleaned["rainfall_24h_mm"].clip(0.0, 1200.0)
    cleaned["rainfall_72h_mm"] = cleaned["rainfall_72h_mm"].clip(0.0, 2000.0)
    cleaned["humidity_pct"] = cleaned["humidity_pct"].clip(0.0, 100.0)
    cleaned["slope_deg"] = cleaned["slope_deg"].clip(0.1, 89.0)
    cleaned["drainage_capacity"] = cleaned["drainage_capacity"].clip(0.05, 1.0)
    cleaned["water_proximity_km"] = cleaned["water_proximity_km"].clip(0.01, 50.0)
    cleaned["historical_flood_index"] = cleaned["historical_flood_index"].clip(0.0, 1.0)
    return cleaned
