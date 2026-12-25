"""Comprehensive pytest suite for EventHorizon Twin AI backend."""
from fastapi.testclient import TestClient
import pytest

from app.database.session import init_db
from app.decision_engine.astar import RoadEdge, astar_find_path
from app.eventhorizon.train import train_and_save_models
from app.main import app
from app.satellite.change_detection import detect_water_change


@pytest.fixture(scope="module")
def client():
    init_db()
    with TestClient(app) as test_client:
        yield test_client


def test_ml_training_and_metrics():
    metadata = train_and_save_models()
    assert metadata["train_samples"] == 1200
    assert metadata["test_samples"] == 300
    xgb_m = metadata["xgboost_test_metrics"]
    assert xgb_m["r2_score"] > 0.85
    assert xgb_m["classification_accuracy"] > 0.80


def test_astar_avoids_blocked_hazard_segment():
    nodes = {
        "A": (12.930, 77.620),
        "B": (12.935, 77.625),  # Direct middle node (blocked)
        "C": (12.940, 77.615),  # Safe detour node
        "D": (12.940, 77.630),
    }
    adj = {
        "A": [
            RoadEdge("B", 0.8, 0.95, "Flooded Road", is_blocked=True),
            RoadEdge("C", 1.2, 0.1, "Safe Bypass West", is_blocked=False),
        ],
        "B": [RoadEdge("D", 0.8, 0.95, "Flooded Road", is_blocked=True)],
        "C": [RoadEdge("D", 1.5, 0.1, "Safe Bypass North", is_blocked=False)],
        "D": [],
    }
    res = astar_find_path(nodes, adj, "A", "D", avoid_blocked=True)
    assert res is not None
    assert "Safe Bypass West" in res["road_names"]
    assert "Flooded Road" not in res["road_names"]


@pytest.mark.asyncio
async def test_satellite_change_detection_unavailable_without_imagery():
    before = {"scene_id": "TEST-BEFORE", "captured_at": "2025-01-01T00:00:00Z", "thumbnail_url": None}
    after = {"scene_id": "TEST-AFTER", "captured_at": "2025-01-10T00:00:00Z", "thumbnail_url": None}
    res = await detect_water_change("Bengaluru", before, after, threshold=0.18)
    assert res["data_status"] == "DATA UNAVAILABLE"
    assert res["water_gain_km2"] is None


def test_zero_rainfall_and_unavailable_data_integrity():
    from app.eventhorizon.predict import EventHorizonPredictor
    from app.twin_ai.flood_simulation import run_flood_simulation

    pred = EventHorizonPredictor()
    unavail = pred.predict("Bengaluru", weather={"data_status": "DATA UNAVAILABLE"})
    assert unavail["data_status"] == "PREDICTION UNAVAILABLE"
    assert unavail["risk_score"] is None

    zero_sim = run_flood_simulation("Bengaluru", osm_data={"buildings": [], "roads": []}, rainfall_mm=0.0)
    assert zero_sim["affected_area_km2"] == 0.0
    assert zero_sim["affected_buildings_count"] == 0
    assert zero_sim["affected_roads_count"] == 0


def test_health_and_cities_endpoints(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "All Systems Operational"
    assert body["database"]["status"] == "Healthy"

    rc = client.get("/api/cities?q=Bengaluru")
    assert rc.status_code == 200
    assert len(rc.json()["cities"]) == 1
    assert rc.json()["cities"][0]["name"] == "Bengaluru"


def test_overview_prediction_simulation_risk_route_integration(client):
    # 1. Unified Overview
    ov = client.get("/api/dashboard/overview?city=Bengaluru")
    assert ov.status_code == 200
    ov_data = ov.json()
    assert ov_data["city"]["name"] == "Bengaluru"
    assert ov_data["weather"]["data_status"] in ("LIVE DATA", "STALE DATA", "DATA UNAVAILABLE")
    assert ov_data["digital_twin"]["simulation"]["is_illustrative"] is True
    assert len(ov_data["data_sources"]) >= 7

    # 2. Custom AI Prediction
    pred = client.post(
        "/api/predict",
        json={
            "city": "Bengaluru",
            "zone_name": "Koramangala",
            "hazard_type": "flood",
            "rainfall_1h_mm": 45.0,
            "rainfall_24h_mm": 140.0,
            "rainfall_72h_mm": 230.0,
            "humidity_pct": 92.0,
        },
    )
    assert pred.status_code == 200
    assert pred.json()["risk_level"] == "HIGH"

    # 3. Invalid Input Rejection
    bad = client.post("/api/predict", json={"city": "Bengaluru", "rainfall_1h_mm": -10.0})
    assert bad.status_code == 422

    # 4. Twin AI Flood Simulation
    sim = client.post(
        "/api/twin/simulate",
        json={"city": "Bengaluru", "rainfall_mm": 150.0, "duration_hours": 8.0, "drainage_efficiency": 0.4},
    )
    assert sim.status_code == 200
    assert sim.json()["affected_area_km2"] > 0
    assert len(sim.json()["flood_cells"]) > 0

    # 5. Risk Assessment
    risk = client.get("/api/risk/assessment?city=Bengaluru&rainfall_override_mm=120")
    assert risk.status_code == 200
    assert len(risk.json()["zones"]) >= 8

    # 6. A* + OSRM Emergency Route Planning & Data Sources
    rt = client.post(
        "/api/routes/plan",
        json={"city": "Bengaluru", "start_name": "Koramangala", "end_name": "Majestic", "mode": "safest"},
    )
    assert rt.status_code == 200
    rt_body = rt.json()
    if rt_body.get("primary_route"):
        assert rt_body["primary_route"]["distance_km"] > 0
        assert len(rt_body["primary_route"]["coordinates"]) >= 2

    src = client.get("/api/sources/status")
    assert src.status_code == 200
    assert len(src.json()["sources"]) >= 7

    # 7. Alerts & Settings
    al = client.get("/api/alerts?city=Bengaluru")
    assert al.status_code == 200
    alerts = al.json()["alerts"]
    assert len(alerts) >= 1
    ack = client.post(f"/api/alerts/{alerts[0]['id']}/ack")
    assert ack.status_code == 200


def test_disaster_time_machine_simulate_and_compare(client):
    sc_res = client.get("/api/time-machine/scenarios")
    assert sc_res.status_code == 200
    assert len(sc_res.json()["scenarios"]) >= 4

    sim_res = client.post(
        "/api/time-machine/simulate",
        json={"city": "Bengaluru", "scenario_id": "heavy_cloudburst", "rainfall_intensity_mm_hr": 24.0, "drainage_efficiency": 0.45},
    )
    assert sim_res.status_code == 200
    body = sim_res.json()
    assert [s["horizon_hours"] for s in body["stages"]] == [1, 3, 6, 12]
    assert body["stages"][3]["cumulative_rainfall_mm"] > body["stages"][0]["cumulative_rainfall_mm"]
    assert body["stages"][3]["uncertainty_plus_minus"] > body["stages"][0]["uncertainty_plus_minus"]
    assert len(body["stages"][0]["important_locations"]) >= 5

    cmp_res = client.post(
        "/api/time-machine/compare",
        json={"city": "Bengaluru", "scenario_a_id": "moderate_monsoon", "scenario_b_id": "extreme_deluge"},
    )
    assert cmp_res.status_code == 200
    cmp_body = cmp_res.json()
    assert len(cmp_body["horizon_comparison"]) == 4
    assert cmp_body["horizon_comparison"][3]["risk_score_b"] >= cmp_body["horizon_comparison"][3]["risk_score_a"]
