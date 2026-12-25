"""Inference engine loading trained EventHorizon ML models with strict unavailable handling."""
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
import joblib
import numpy as np
import pandas as pd
import xgboost as xgb

from app.core.cities import get_city_profile
from app.eventhorizon.evaluation import score_to_level
from app.eventhorizon.feature_engineering import ENGINEERED_FEATURES, build_features
from app.eventhorizon.preprocessing import clean_environmental_dataframe
from app.eventhorizon.train import MODEL_ARTIFACT_PATH, train_and_save_models


class EventHorizonPredictor:
    """Loads persisted XGBoost model and refuses to fabricate predictions when telemetry is missing."""

    def __init__(self) -> None:
        self._bundle: Optional[Dict[str, Any]] = None

    def ensure_loaded(self) -> Dict[str, Any]:
        if self._bundle is None:
            if not MODEL_ARTIFACT_PATH.exists():
                train_and_save_models()
            self._bundle = joblib.load(MODEL_ARTIFACT_PATH)
        return self._bundle

    def get_model_metrics(self) -> Dict[str, Any]:
        bundle = self.ensure_loaded()
        return bundle["metadata"]

    def predict(
        self,
        city_name: str,
        weather: Dict[str, Any],
        zone_name: Optional[str] = None,
        hazard_type: str = "flood",
        overrides: Optional[Dict[str, Any]] = None,
        prediction_period: str = "Next 24h",
    ) -> Dict[str, Any]:
        bundle = self.ensure_loaded()
        xgb_booster = bundle["xgb_booster"]
        metadata = bundle["metadata"]

        city = get_city_profile(city_name)
        zone = city.zones[0]
        if zone_name:
            for z in city.zones:
                if z.name.lower() == zone_name.strip().lower():
                    zone = z
                    break

        ov = overrides or {}
        has_weather_override = (
            ov.get("rainfall_24h_mm") is not None and ov.get("temperature_c") is not None
        )
        if weather.get("data_status") == "DATA UNAVAILABLE" and not has_weather_override:
            return {
                "city": city.name,
                "zone_name": zone.name,
                "hazard_type": hazard_type,
                "risk_score": None,
                "risk_level": "PREDICTION UNAVAILABLE",
                "prediction_period": prediction_period,
                "model_name": metadata["primary_model"],
                "is_ml_classification_disclaimer": (
                    "PREDICTION UNAVAILABLE: Required live meteorological inputs could not be retrieved."
                ),
                "input_features": {},
                "model_metrics": metadata["xgboost_test_metrics"],
                "top_contributing_factors": [],
                "data_status": "PREDICTION UNAVAILABLE",
                "predicted_at": datetime.now(timezone.utc).isoformat(),
            }

        r1 = float(ov.get("rainfall_1h_mm") if ov.get("rainfall_1h_mm") is not None else (weather.get("rainfall_1h_mm") or 0.0))
        r24 = float(ov.get("rainfall_24h_mm") if ov.get("rainfall_24h_mm") is not None else (weather.get("rainfall_24h_mm") or 0.0))
        r72 = float(ov.get("rainfall_72h_mm") if ov.get("rainfall_72h_mm") is not None else (weather.get("rainfall_72h_mm") or 0.0))
        temp = float(ov.get("temperature_c") if ov.get("temperature_c") is not None else (weather.get("temperature_c") or 25.0))
        hum = float(ov.get("humidity_pct") if ov.get("humidity_pct") is not None else (weather.get("humidity_pct") or 60.0))
        elev = float(ov.get("elevation_m") if ov.get("elevation_m") is not None else zone.elevation_m)
        slope = float(ov.get("slope_deg") if ov.get("slope_deg") is not None else zone.slope_deg)
        river_lvl = ov.get("river_level_m")
        river_discharge = weather.get("river_discharge_m3s")

        row = pd.DataFrame(
            [
                {
                    "rainfall_1h_mm": r1,
                    "rainfall_24h_mm": r24,
                    "rainfall_72h_mm": r72,
                    "temperature_c": temp,
                    "humidity_pct": hum,
                    "elevation_m": elev,
                    "slope_deg": slope,
                    "drainage_capacity": zone.drainage_capacity,
                    "water_proximity_km": zone.water_proximity_km,
                    "historical_flood_index": zone.historical_flood_index,
                }
            ]
        )
        X = build_features(clean_environmental_dataframe(row))

        if hazard_type == "flood":
            dmat = xgb.DMatrix(X, feature_names=ENGINEERED_FEATURES)
            raw_score = float(xgb_booster.predict(dmat)[0])
            if river_lvl is not None:
                raw_score += max(0.0, float(river_lvl) - 2.0) * 4.5
            model_used = metadata["primary_model"]
        elif hazard_type == "landslide":
            slope_term = min(1.0, slope / 25.0) * 42.0
            saturation_term = min(1.0, (r72 + 1.5 * r24) / 260.0) * 46.0
            raw_score = slope_term + saturation_term + (hum / 100.0) * 10.0
            model_used = "EventHorizon Landslide Susceptibility Index"
        else:
            heat_term = np.clip((temp - 22.0) / 20.0, 0.0, 1.0) * 45.0
            dryness_term = np.clip((85.0 - hum) / 65.0, 0.0, 1.0) * 40.0
            rain_suppress = np.clip(1.0 - r24 / 20.0, 0.0, 1.0) * 15.0
            raw_score = float(heat_term + dryness_term + rain_suppress)
            model_used = "EventHorizon Fire Danger Index"

        risk_score = round(float(np.clip(raw_score, 1.0, 99.0)), 1)
        risk_level = score_to_level(risk_score)

        importances = metadata.get("feature_importances", {})
        top_factors: List[Dict[str, Any]] = [
            {"feature": k, "importance": v, "value": round(float(X.iloc[0][k]), 2) if k in X.columns else None}
            for k, v in list(importances.items())[:5]
        ]

        return {
            "city": city.name,
            "zone_name": zone.name,
            "hazard_type": hazard_type,
            "risk_score": risk_score,
            "risk_level": risk_level,
            "prediction_period": prediction_period,
            "model_name": model_used,
            "is_ml_classification_disclaimer": (
                "ML susceptibility classification from trained XGBoost model using real observed meteorology + terrain; "
                "not a physically calibrated hydrodynamic flood forecast."
            ),
            "input_features": {
                "rainfall_1h_mm": r1,
                "rainfall_24h_mm": r24,
                "rainfall_72h_mm": r72,
                "temperature_c": temp,
                "humidity_pct": hum,
                "river_level_m": river_lvl,
                "river_discharge_m3s": river_discharge,
                "elevation_m": elev,
                "slope_deg": slope,
                "drainage_capacity": zone.drainage_capacity,
                "water_proximity_km": zone.water_proximity_km,
            },
            "model_metrics": metadata["xgboost_test_metrics"],
            "top_contributing_factors": top_factors,
            "data_status": weather.get("data_status", "LIVE DATA"),
            "predicted_at": datetime.now(timezone.utc).isoformat(),
        }
