"""Model evaluation utilities computing authentic regression and classification metrics."""
from typing import Any, Dict, List
import numpy as np


def score_to_level(score: float) -> str:
    if score >= 65.0:
        return "HIGH"
    if score >= 35.0:
        return "MEDIUM"
    return "LOW"


def evaluate_predictions(y_true_score: np.ndarray, y_pred_score: np.ndarray) -> Dict[str, Any]:
    """Compute honest test-set metrics for both continuous risk score and derived 3-class risk level."""
    y_true = np.asarray(y_true_score, dtype=np.float64)
    clipped_pred = np.clip(np.asarray(y_pred_score, dtype=np.float64), 0.0, 100.0)

    err = y_true - clipped_pred
    mae = float(np.mean(np.abs(err)))
    rmse = float(np.sqrt(np.mean(err ** 2)))
    ss_res = float(np.sum(err ** 2))
    ss_tot = float(np.sum((y_true - np.mean(y_true)) ** 2))
    r2 = 1.0 - (ss_res / ss_tot) if ss_tot > 0 else 0.0

    true_cls: List[str] = [score_to_level(float(v)) for v in y_true]
    pred_cls: List[str] = [score_to_level(float(v)) for v in clipped_pred]
    acc = float(sum(1 for t, p in zip(true_cls, pred_cls) if t == p) / max(1, len(true_cls)))

    f1_scores: List[float] = []
    for label in ("LOW", "MEDIUM", "HIGH"):
        tp = sum(1 for t, p in zip(true_cls, pred_cls) if t == label and p == label)
        fp = sum(1 for t, p in zip(true_cls, pred_cls) if t != label and p == label)
        fn = sum(1 for t, p in zip(true_cls, pred_cls) if t == label and p != label)
        denom = 2 * tp + fp + fn
        f1_scores.append((2.0 * tp / denom) if denom > 0 else 0.0)
    f1 = float(sum(f1_scores) / len(f1_scores))

    return {
        "mae": round(mae, 3),
        "rmse": round(rmse, 3),
        "r2_score": round(r2, 4),
        "classification_accuracy": round(acc, 4),
        "macro_f1": round(f1, 4),
    }
