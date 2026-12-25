"""Disaster Time Machine — AI What-If Future Simulator (1h, 3h, 6h, 12h horizons)."""
from datetime import datetime, timedelta, timezone
import math
from typing import Any, Dict, List, Optional

from app.core.cities import get_city_profile
from app.decision_engine.risk_assessment import assess_city_risk
from app.eventhorizon.predict import EventHorizonPredictor
from app.twin_ai.flood_simulation import run_flood_simulation

TIMELINE_HORIZONS = [1, 3, 6, 12]

TIME_MACHINE_SCENARIOS: Dict[str, Dict[str, Any]] = {
    "observed_baseline": {
        "id": "observed_baseline",
        "label": "Observed Weather Continuation",
        "rainfall_intensity_mm_hr": 2.5,
        "drainage_efficiency": 0.65,
        "description": "Projects current light precipitation without storm intensification.",
    },
    "moderate_monsoon": {
        "id": "moderate_monsoon",
        "label": "Moderate Monsoon Surge",
        "rainfall_intensity_mm_hr": 12.0,
        "drainage_efficiency": 0.55,
        "description": "Steady monsoon rainfall across urban lake corridors.",
    },
    "heavy_cloudburst": {
        "id": "heavy_cloudburst",
        "label": "Heavy Cloudburst Event",
        "rainfall_intensity_mm_hr": 24.0,
        "drainage_efficiency": 0.45,
        "description": "Intense convective storm stressing low-lying storm drains.",
    },
    "extreme_deluge": {
        "id": "extreme_deluge",
        "label": "Extreme Urban Flood Scenario",
        "rainfall_intensity_mm_hr": 38.0,
        "drainage_efficiency": 0.35,
        "description": "Severe multi-hour deluge with saturated soil & constrained runoff.",
    },
    "drainage_overload": {
        "id": "drainage_overload",
        "label": "Drainage Bottleneck Stress",
        "rainfall_intensity_mm_hr": 20.0,
        "drainage_efficiency": 0.25,
        "description": "Moderate-heavy rainfall combined with clogged storm-water drains.",
    },
}

IMPORTANT_LOCATIONS: Dict[str, List[Dict[str, Any]]] = {
    "Bengaluru": [
        {"name": "St. John's Medical College Hospital", "category": "Hospital", "latitude": 12.9296, "longitude": 77.6205, "elevation_m": 887.0},
        {"name": "Silk Board Junction", "category": "Critical Transit", "latitude": 12.9177, "longitude": 77.6238, "elevation_m": 882.0},
        {"name": "Kempegowda Bus Station (Majestic)", "category": "Transit Hub", "latitude": 12.9767, "longitude": 77.5713, "elevation_m": 924.0},
        {"name": "EcoSpace / Bellandur IT Corridor", "category": "Infrastructure", "latitude": 12.9260, "longitude": 77.6762, "elevation_m": 874.0},
        {"name": "Manipal Hospital (HAL Airport Rd)", "category": "Hospital", "latitude": 12.9583, "longitude": 77.6489, "elevation_m": 896.0},
        {"name": "KR Puram Railway & Metro Hub", "category": "Transit Hub", "latitude": 13.0012, "longitude": 77.6962, "elevation_m": 884.0},
        {"name": "Hebbal Flyover & Waterworks", "category": "Critical Transit", "latitude": 13.0358, "longitude": 77.5970, "elevation_m": 895.0},
        {"name": "Victoria Hospital (City Market)", "category": "Hospital", "latitude": 12.9634, "longitude": 77.5740, "elevation_m": 918.0},
    ],
    "Mumbai": [
        {"name": "KEM Hospital (Parel)", "category": "Hospital", "latitude": 19.0022, "longitude": 72.8421, "elevation_m": 6.0},
        {"name": "Chhatrapati Shivaji Terminus", "category": "Transit Hub", "latitude": 18.9398, "longitude": 72.8355, "elevation_m": 10.0},
        {"name": "Kurla BKC Road Corridor", "category": "Critical Transit", "latitude": 19.0655, "longitude": 72.8689, "elevation_m": 5.0},
    ],
    "Chennai": [
        {"name": "Velachery MRTS Station", "category": "Transit Hub", "latitude": 12.9792, "longitude": 80.2209, "elevation_m": 4.2},
        {"name": "Rajiv Gandhi Govt Hospital", "category": "Hospital", "latitude": 13.0816, "longitude": 80.2775, "elevation_m": 7.0},
    ],
    "Kochi": [
        {"name": "Ernakulam Junction Railway", "category": "Transit Hub", "latitude": 9.9690, "longitude": 76.2905, "elevation_m": 3.8},
        {"name": "Aluva Metro & Periyar Bridge", "category": "Critical Transit", "latitude": 10.1076, "longitude": 76.3516, "elevation_m": 6.2},
    ],
}


def _evaluate_important_locations(city_name: str, zone_impacts: List[Dict[str, Any]], risk_zones: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    landmarks = IMPORTANT_LOCATIONS.get(city_name, IMPORTANT_LOCATIONS["Bengaluru"])
    results: List[Dict[str, Any]] = []
    for lm in landmarks:
        nearest_risk = None
        best_dist = 999.0
        for rz in risk_zones:
            d = math.hypot(lm["latitude"] - rz["latitude"], lm["longitude"] - rz["longitude"])
            if d < best_dist:
                best_dist = d
                nearest_risk = rz
        depth_est = 0.0
        for zi in zone_impacts:
            d = math.hypot(lm["latitude"] - zi["latitude"], lm["longitude"] - zi["longitude"])
            if d < 0.025:
                depth_est = max(depth_est, zi["simulated_depth_m"] * max(0.0, 1.0 - d / 0.025))
        score = nearest_risk["risk_score"] if nearest_risk else 20.0
        status = "EXPOSED" if depth_est >= 0.35 or score >= 65.0 else ("WATCH" if depth_est >= 0.15 or score >= 35.0 else "NORMAL")
        results.append(
            {
                **lm,
                "nearest_zone": nearest_risk["zone_name"] if nearest_risk else city_name,
                "zone_risk_score": score,
                "estimated_depth_m": round(depth_est, 2),
                "exposure_status": status,
            }
        )
    return results


def simulate_time_machine(
    city_name: str,
    weather: Dict[str, Any],
    osm_data: Dict[str, Any],
    predictor: EventHorizonPredictor,
    scenario_id: str = "heavy_cloudburst",
    rainfall_intensity_mm_hr: Optional[float] = None,
    drainage_efficiency: Optional[float] = None,
) -> Dict[str, Any]:
    """Run synchronized EventHorizon ML + Twin AI simulation across +1h, +3h, +6h, +12h."""
    city = get_city_profile(city_name)
    preset = TIME_MACHINE_SCENARIOS.get(scenario_id, TIME_MACHINE_SCENARIOS["heavy_cloudburst"])
    intensity = float(rainfall_intensity_mm_hr if rainfall_intensity_mm_hr is not None else preset["rainfall_intensity_mm_hr"])
    drainage = float(drainage_efficiency if drainage_efficiency is not None else preset["drainage_efficiency"])

    metrics = predictor.get_model_metrics()
    base_mae = float(metrics.get("xgboost_test_metrics", {}).get("mae", 2.88))
    now_utc = datetime.now(timezone.utc)
    obs_rain_24 = float(weather.get("rainfall_24h_mm", 0.0))

    stages: List[Dict[str, Any]] = []
    for horizon_hr in TIMELINE_HORIZONS:
        cumulative_event_rain = round(intensity * horizon_hr, 1)
        projected_24h_rain = round(min(1000.0, obs_rain_24 + cumulative_event_rain), 1)
        # Apply drainage efficiency stress to effective runoff response
        drainage_stress_multiplier = 1.0 + max(0.0, 0.55 - drainage) * 0.45
        effective_rain_input = round(min(1000.0, projected_24h_rain * drainage_stress_multiplier), 1)

        risk_data = assess_city_risk(
            city.name,
            weather=weather,
            osm_data=osm_data,
            predictor=predictor,
            rainfall_override_mm=effective_rain_input,
        )
        sim_data = run_flood_simulation(
            city_name=city.name,
            osm_data=osm_data,
            rainfall_mm=cumulative_event_rain,
            duration_hours=float(horizon_hr),
            drainage_efficiency=drainage,
        )
        # Uncertainty grows monotonically with forecast horizon based on real test MAE
        uncertainty_pts = round(min(22.0, base_mae * (1.2 + 0.95 * math.sqrt(horizon_hr))), 1)
        overall_score = risk_data["overall_risk_score"]
        lower_bound = round(max(0.0, overall_score - uncertainty_pts), 1)
        upper_bound = round(min(100.0, overall_score + uncertainty_pts), 1)

        landmarks = _evaluate_important_locations(
            city.name, sim_data["zone_impacts"], risk_data["zones"]
        )
        exposed_landmarks = sum(1 for lm in landmarks if lm["exposure_status"] == "EXPOSED")

        stages.append(
            {
                "horizon_hours": horizon_hr,
                "label": f"+{horizon_hr}h",
                "target_timestamp": (now_utc + timedelta(hours=horizon_hr)).isoformat(),
                "cumulative_rainfall_mm": cumulative_event_rain,
                "projected_24h_rainfall_mm": projected_24h_rain,
                "overall_risk_score": overall_score,
                "overall_risk_level": risk_data["overall_risk_level"],
                "uncertainty_plus_minus": uncertainty_pts,
                "risk_score_range": [lower_bound, upper_bound],
                "risk_assessment": risk_data,
                "simulation": sim_data,
                "important_locations": landmarks,
                "exposed_important_locations_count": exposed_landmarks,
            }
        )

    return {
        "city": {
            "name": city.name,
            "state_region": city.state_region,
            "latitude": city.lat,
            "longitude": city.lon,
            "elevation_m": city.elevation_m,
        },
        "scenario_id": preset["id"],
        "scenario_label": preset["label"],
        "scenario_description": preset["description"],
        "rainfall_intensity_mm_hr": intensity,
        "drainage_efficiency": drainage,
        "observed_baseline": {
            "temperature_c": weather.get("temperature_c"),
            "humidity_pct": weather.get("humidity_pct"),
            "observed_rainfall_24h_mm": obs_rain_24,
            "observed_at": weather.get("observed_at"),
            "data_source": weather.get("data_source"),
            "data_status": weather.get("data_status"),
        },
        "stages": stages,
        "model_name": metrics.get("primary_model", "XGBoost Gradient Boosted Trees"),
        "prediction_disclaimer": (
            "WHAT-IF AI SIMULATION: Future timeline stages (+1h to +12h) combine observed baseline telemetry with "
            "user-selected hypothetical rainfall scenarios, EventHorizon XGBoost classification, and illustrative "
            "elevation-guided flood spread. Uncertainty intervals reflect horizon growth from held-out test MAE; "
            "this is not a physically calibrated hydrodynamic forecast."
        ),
        "generated_at": now_utc.isoformat(),
    }


def compare_time_machine_scenarios(
    city_name: str,
    weather: Dict[str, Any],
    osm_data: Dict[str, Any],
    predictor: EventHorizonPredictor,
    scenario_a_id: str,
    scenario_b_id: str,
    intensity_a: Optional[float] = None,
    intensity_b: Optional[float] = None,
    drainage_a: Optional[float] = None,
    drainage_b: Optional[float] = None,
) -> Dict[str, Any]:
    """Run two scenarios in parallel and compute per-horizon comparison deltas."""
    sim_a = simulate_time_machine(
        city_name, weather, osm_data, predictor,
        scenario_id=scenario_a_id,
        rainfall_intensity_mm_hr=intensity_a,
        drainage_efficiency=drainage_a,
    )
    sim_b = simulate_time_machine(
        city_name, weather, osm_data, predictor,
        scenario_id=scenario_b_id,
        rainfall_intensity_mm_hr=intensity_b,
        drainage_efficiency=drainage_b,
    )
    deltas = []
    for sa, sb in zip(sim_a["stages"], sim_b["stages"]):
        deltas.append(
            {
                "horizon_hours": sa["horizon_hours"],
                "label": sa["label"],
                "risk_score_a": sa["overall_risk_score"],
                "risk_score_b": sb["overall_risk_score"],
                "risk_score_delta": round(sb["overall_risk_score"] - sa["overall_risk_score"], 1),
                "affected_area_a_km2": sa["simulation"]["affected_area_km2"],
                "affected_area_b_km2": sb["simulation"]["affected_area_km2"],
                "buildings_a": sa["simulation"]["affected_buildings_count"],
                "buildings_b": sb["simulation"]["affected_buildings_count"],
                "roads_a": sa["simulation"]["affected_roads_count"],
                "roads_b": sb["simulation"]["affected_roads_count"],
            }
        )
    return {
        "city": city_name,
        "scenario_a": sim_a,
        "scenario_b": sim_b,
        "horizon_comparison": deltas,
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }
