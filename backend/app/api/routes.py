"""FastAPI REST API routes for EventHorizon Twin AI."""
from datetime import datetime, timezone
import json
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.alerts.alert_manager import ensure_location_row, list_alerts
from app.core.cities import CITIES, get_city_profile
from app.database.session import get_db, get_db_status
from app.decision_engine.risk_assessment import assess_city_risk
from app.decision_engine.route_planner import geocode_address
from app.models.db_models import Alert, DisasterPrediction
from app.satellite.flood_extent import extract_flood_extent_polygons
from app.schemas.api_schemas import (
    ChangeDetectionRequest,
    PredictionRequest,
    RouteRequest,
    SettingsUpdate,
    SimulationRequest,
    TimeMachineCompareRequest,
    TimeMachineRequest,
)
from app.services.orchestrator import orchestrator
from app.services.source_registry import source_registry
from app.twin_ai.city_model import build_digital_twin_snapshot
from app.twin_ai.terrain import fetch_terrain_cross_section
from app.twin_ai.time_machine import (
    TIME_MACHINE_SCENARIOS,
    compare_time_machine_scenarios,
    simulate_time_machine,
)

router = APIRouter(prefix="/api", tags=["EventHorizon Twin AI"])


@router.get("/health")
async def health_check():
    db_info = get_db_status()
    metrics = orchestrator.predictor.get_model_metrics()
    return {
        "status": "All Systems Operational",
        "database": db_info,
        "ml_model": {
            "primary_model": metrics["primary_model"],
            "test_metrics": metrics["xgboost_test_metrics"],
        },
        "active_city": orchestrator.runtime_settings["city"],
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/cities")
async def list_cities(q: Optional[str] = Query(default=None)):
    results = []
    for c in CITIES.values():
        if q and q.strip().lower() not in f"{c.name} {c.state_region} {c.country}".lower():
            continue
        results.append(
            {
                "key": c.key,
                "name": c.name,
                "state_region": c.state_region,
                "country": c.country,
                "latitude": c.lat,
                "longitude": c.lon,
                "elevation_m": c.elevation_m,
                "bbox": c.bbox,
                "zones": [
                    {"name": z.name, "latitude": z.lat, "longitude": z.lon, "elevation_m": z.elevation_m}
                    for z in c.zones
                ],
            }
        )
    return {"cities": results}


@router.get("/dashboard/overview")
async def dashboard_overview(
    city: Optional[str] = Query(default=None),
    refresh: bool = Query(default=False),
    rainfall_override_mm: Optional[float] = Query(default=None),
    db: Session = Depends(get_db),
):
    return await orchestrator.get_unified_overview(
        db=db,
        city_name=city,
        force_refresh=refresh,
        rainfall_override_mm=rainfall_override_mm,
    )


@router.get("/weather/current")
async def weather_current(city: str = Query(default="Bengaluru"), refresh: bool = Query(default=False)):
    return await orchestrator.weather_svc.get_current_weather(city, force_refresh=refresh)


@router.get("/weather/historical")
async def weather_historical(city: str = Query(default="Bengaluru"), days: int = Query(default=30, ge=7, le=90)):
    return await orchestrator.weather_svc.get_historical_weather(city, days=days)


@router.post("/predict")
async def predict_disaster(payload: PredictionRequest, db: Session = Depends(get_db)):
    return await orchestrator.run_custom_prediction(db=db, req=payload.model_dump())


@router.get("/predict/history")
async def prediction_history(city: str = Query(default="Bengaluru"), db: Session = Depends(get_db)):
    city_profile = get_city_profile(city)
    loc = ensure_location_row(db, city_profile)
    rows = (
        db.query(DisasterPrediction)
        .filter(DisasterPrediction.location_id == loc.id)
        .order_by(DisasterPrediction.predicted_at.desc())
        .limit(25)
        .all()
    )
    return {
        "city": city_profile.name,
        "model_evaluation": orchestrator.predictor.get_model_metrics(),
        "history": [
            {
                "id": r.id,
                "hazard_type": r.hazard_type,
                "risk_score": r.risk_score,
                "risk_level": r.risk_level,
                "prediction_period": r.prediction_period,
                "model_name": r.model_name,
                "input_features": json.loads(r.input_features_json),
                "data_status": r.data_status,
                "predicted_at": r.predicted_at.isoformat() if r.predicted_at else "",
            }
            for r in rows
        ],
    }


@router.get("/twin/snapshot")
async def twin_snapshot(
    city: str = Query(default="Bengaluru"),
    rainfall_override_mm: Optional[float] = Query(default=None),
):
    weather = await orchestrator.weather_svc.get_current_weather(city)
    osm_data = await orchestrator.osm_svc.get_city_features(city)
    dem_data = await orchestrator.osm_svc.get_elevation_grid(city)
    risk_data = assess_city_risk(
        city,
        weather=weather,
        osm_data=osm_data,
        predictor=orchestrator.predictor,
        rainfall_override_mm=rainfall_override_mm,
    )
    return build_digital_twin_snapshot(
        city,
        weather=weather,
        osm_data=osm_data,
        dem_data=dem_data,
        risk_data=risk_data,
        rainfall_override_mm=rainfall_override_mm,
    )


@router.post("/twin/simulate")
async def simulate_flood(payload: SimulationRequest, db: Session = Depends(get_db)):
    return await orchestrator.run_custom_simulation(db=db, req=payload.model_dump())


@router.get("/twin/terrain-profile")
async def terrain_cross_section(
    city: str = Query(default="Bengaluru"),
    start_lat: Optional[float] = Query(default=None),
    start_lon: Optional[float] = Query(default=None),
    end_lat: Optional[float] = Query(default=None),
    end_lon: Optional[float] = Query(default=None),
):
    return await fetch_terrain_cross_section(
        city_name=city,
        start_lat=start_lat,
        start_lon=start_lon,
        end_lat=end_lat,
        end_lon=end_lon,
    )


@router.get("/satellite/scenes")
async def satellite_scenes(city: str = Query(default="Bengaluru"), limit: int = Query(default=8, ge=2, le=20)):
    return await orchestrator.sat_svc.search_scenes(city, limit=limit)


@router.post("/satellite/change-detection")
async def satellite_change_detection(payload: ChangeDetectionRequest):
    try:
        res = await orchestrator.run_change_detection(
            payload.city, payload.before_scene_id, payload.after_scene_id, payload.threshold
        )
        res["flood_extent_overlays"] = extract_flood_extent_polygons(res)
        return res
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/risk/assessment")
async def risk_assessment(
    city: str = Query(default="Bengaluru"),
    rainfall_override_mm: Optional[float] = Query(default=None),
):
    weather = await orchestrator.weather_svc.get_current_weather(city)
    osm_data = await orchestrator.osm_svc.get_city_features(city)
    return assess_city_risk(
        city,
        weather=weather,
        osm_data=osm_data,
        predictor=orchestrator.predictor,
        rainfall_override_mm=rainfall_override_mm,
    )


@router.post("/routes/plan")
async def route_plan(payload: RouteRequest, db: Session = Depends(get_db)):
    return await orchestrator.plan_route(db=db, req=payload.model_dump())


@router.get("/geocode")
async def geocode(q: str = Query(..., min_length=2), city: str = Query(default="Bengaluru")):
    res = await geocode_address(q, city_name=city)
    source_registry.mark_result("osm_nominatim", res.get("data_status", "DATA UNAVAILABLE"), res.get("error"))
    return res


@router.get("/emergency/facilities")
async def emergency_facilities(city: str = Query(default="Bengaluru")):
    osm_data = await orchestrator.osm_svc.get_city_features(city)
    return {
        "city": city,
        "facilities": osm_data.get("facilities", []),
        "data_source": osm_data.get("data_source"),
        "data_status": osm_data.get("data_status"),
        "fetched_at": osm_data.get("fetched_at"),
    }


@router.get("/sources/status")
async def data_sources_status():
    return {
        "sources": source_registry.list_sources(),
        "last_successful_collection_at": orchestrator.last_successful_collection_at,
    }


@router.get("/alerts")
async def get_alerts(city: str = Query(default="Bengaluru"), db: Session = Depends(get_db)):
    city_profile = get_city_profile(city)
    loc = ensure_location_row(db, city_profile)
    return {"city": city_profile.name, "alerts": list_alerts(db, city_profile.name, loc.id)}


@router.post("/alerts/{alert_id}/ack")
async def acknowledge_alert(alert_id: int, db: Session = Depends(get_db)):
    alert = db.query(Alert).filter(Alert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")
    alert.is_acknowledged = True
    db.commit()
    return {"status": "acknowledged", "alert_id": alert_id}


@router.get("/settings")
async def get_runtime_settings():
    return orchestrator.runtime_settings


@router.put("/settings")
async def update_runtime_settings(payload: SettingsUpdate):
    orchestrator.runtime_settings = payload.model_dump()
    return {"status": "updated", "settings": orchestrator.runtime_settings}


@router.get("/time-machine/scenarios")
async def time_machine_scenarios():
    return {"scenarios": list(TIME_MACHINE_SCENARIOS.values())}


@router.post("/time-machine/simulate")
async def time_machine_simulate(payload: TimeMachineRequest):
    weather = await orchestrator.weather_svc.get_current_weather(payload.city)
    osm_data = await orchestrator.osm_svc.get_city_features(payload.city)
    return simulate_time_machine(
        city_name=payload.city,
        weather=weather,
        osm_data=osm_data,
        predictor=orchestrator.predictor,
        scenario_id=payload.scenario_id,
        rainfall_intensity_mm_hr=payload.rainfall_intensity_mm_hr,
        drainage_efficiency=payload.drainage_efficiency,
    )


@router.post("/time-machine/compare")
async def time_machine_compare(payload: TimeMachineCompareRequest):
    weather = await orchestrator.weather_svc.get_current_weather(payload.city)
    osm_data = await orchestrator.osm_svc.get_city_features(payload.city)
    return compare_time_machine_scenarios(
        city_name=payload.city,
        weather=weather,
        osm_data=osm_data,
        predictor=orchestrator.predictor,
        scenario_a_id=payload.scenario_a_id,
        scenario_b_id=payload.scenario_b_id,
        intensity_a=payload.intensity_a,
        intensity_b=payload.intensity_b,
        drainage_a=payload.drainage_a,
        drainage_b=payload.drainage_b,
    )
