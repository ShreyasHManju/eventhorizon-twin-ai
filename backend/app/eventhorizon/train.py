"""Training script for EventHorizon native XGBoost + benchmark flood risk models."""
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any, Dict
import joblib
import numpy as np
import xgboost as xgb

from app.config import SAVED_MODELS_DIR
from app.eventhorizon.data_loader import load_training_dataframe
from app.eventhorizon.evaluation import evaluate_predictions
from app.eventhorizon.feature_engineering import ENGINEERED_FEATURES, build_features
from app.eventhorizon.preprocessing import clean_environmental_dataframe

MODEL_ARTIFACT_PATH = SAVED_MODELS_DIR / "eventhorizon_xgb_bundle.joblib"
METRICS_ARTIFACT_PATH = SAVED_MODELS_DIR / "eventhorizon_metrics.json"


def _deterministic_split(X, y, test_size: float = 0.2, seed: int = 42):
    rng = np.random.default_rng(seed)
    idx = np.arange(len(X))
    rng.shuffle(idx)
    n_test = int(round(len(X) * test_size))
    test_idx = idx[:n_test]
    train_idx = idx[n_test:]
    return X.iloc[train_idx], X.iloc[test_idx], y[train_idx], y[test_idx]


def _fit_ridge_numpy(X_train: np.ndarray, y_train: np.ndarray, l2: float = 1.0) -> Dict[str, Any]:
    """Pure-NumPy L2 Ridge Regression benchmark."""
    mean = X_train.mean(axis=0)
    std = np.where(X_train.std(axis=0) < 1e-6, 1.0, X_train.std(axis=0))
    Xn = (X_train - mean) / std
    Xb = np.hstack([np.ones((Xn.shape[0], 1)), Xn])
    reg = np.eye(Xb.shape[1]) * l2
    reg[0, 0] = 0.0
    weights = np.linalg.solve(Xb.T @ Xb + reg, Xb.T @ y_train)
    return {"mean": mean, "std": std, "weights": weights}


def _predict_ridge_numpy(model: Dict[str, Any], X_test: np.ndarray) -> np.ndarray:
    Xn = (X_test - model["mean"]) / model["std"]
    Xb = np.hstack([np.ones((Xn.shape[0], 1)), Xn])
    return Xb @ model["weights"]


def train_and_save_models(artifact_path: Path | None = None) -> Dict[str, Any]:
    """Train native XGBoost Booster (primary) + benchmark model, evaluate on 20% test split, and persist."""
    df_raw = load_training_dataframe()
    df_clean = clean_environmental_dataframe(df_raw)
    X = build_features(df_clean)
    y = df_clean["risk_score"].values

    X_train, X_test, y_train, y_test = _deterministic_split(X, y, test_size=0.2, seed=42)

    dtrain = xgb.DMatrix(X_train, label=y_train, feature_names=ENGINEERED_FEATURES)
    dtest = xgb.DMatrix(X_test, label=y_test, feature_names=ENGINEERED_FEATURES)
    params = {
        "objective": "reg:squarederror",
        "max_depth": 5,
        "eta": 0.06,
        "subsample": 0.85,
        "colsample_bytree": 0.85,
        "seed": 42,
        "nthread": 2,
    }
    booster = xgb.train(params, dtrain, num_boost_round=180)
    xgb_preds = booster.predict(dtest)
    xgb_metrics = evaluate_predictions(y_test, xgb_preds)

    # Benchmark against RandomForest when permitted by OS, else NumPy Ridge Regression
    try:
        from sklearn.ensemble import RandomForestRegressor

        rf_model = RandomForestRegressor(n_estimators=120, max_depth=10, random_state=42, n_jobs=2)
        rf_model.fit(X_train, y_train)
        bench_preds = rf_model.predict(X_test)
        bench_name = "Scikit-learn RandomForestRegressor"
        bench_obj = rf_model
    except Exception:
        bench_obj = _fit_ridge_numpy(X_train.to_numpy(dtype=np.float64), y_train)
        bench_preds = _predict_ridge_numpy(bench_obj, X_test.to_numpy(dtype=np.float64))
        bench_name = "NumPy L2 Ridge Regression Baseline"

    bench_metrics = evaluate_predictions(y_test, bench_preds)

    raw_gains = booster.get_score(importance_type="gain")
    total_gain = sum(raw_gains.values()) or 1.0
    importances = {
        feat: round(float(raw_gains.get(feat, 0.0) / total_gain), 4)
        for feat in ENGINEERED_FEATURES
    }

    metadata = {
        "primary_model": "XGBoost Gradient Boosted Trees (XGBoost 3.x)",
        "benchmark_model": bench_name,
        "train_samples": int(len(X_train)),
        "test_samples": int(len(X_test)),
        "xgboost_test_metrics": xgb_metrics,
        "benchmark_test_metrics": bench_metrics,
        "feature_importances": dict(sorted(importances.items(), key=lambda kv: kv[1], reverse=True)),
        "dataset_note": "Trained on curated Bengaluru hydrological reference benchmark (1,500 samples).",
        "trained_at": datetime.now(timezone.utc).isoformat(),
    }

    target_model = artifact_path or MODEL_ARTIFACT_PATH
    target_model.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump({"xgb_booster": booster, "benchmark": bench_obj, "metadata": metadata}, target_model)
    METRICS_ARTIFACT_PATH.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    return metadata


if __name__ == "__main__":
    summary = train_and_save_models()
    print(json.dumps(summary, indent=2))
