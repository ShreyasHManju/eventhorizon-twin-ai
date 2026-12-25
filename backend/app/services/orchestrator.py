"""Central orchestrator connecting EventHorizon ML, Twin AI, Satellite, Risk, Routing, and Source Registry."""
import asyncio
from datetime import datetime, timezone
import json
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.alerts.alert_manager import ensure_location_row, list_alerts, sync_risk_alerts
from app.core.cities import get_city_profile
from app.decision_engine.risk_assessment import assess_city_risk
from app.decision_engine.route_planner import plan_emergency_route
from app.eventhorizon.predict import EventHorizonPredictor
from app.models.db_models import (
    DisasterPrediction,
    EmergencyRoute,
    RainfallRecord,
    RiskAssessment,
    SatelliteImage,
    SimulationScenario,
    WeatherRecord,
)
from app.satellite.change_detection import detect_water_change
from app.satellite.scene_search import SatelliteSceneSearch
from app.services.osm_service import OSMService
from app.services.source_registry import source_registry
from app.services.weather_service import WeatherService
from app.twin_ai.city_model import build_digital_twin_snapshot
from app.twin_ai.flood_simulation import run_flood_simulation


class PlatformOrchestrator:
    """Singleton coordinator managing shared services, runtime settings, and DB persistence."""

    def __init__(self) -> None:
        self.weather_svc = WeatherService()
        self.osm_svc = OSMService()
        self.sat_svc = SatelliteSceneSearch()
        self.predictor = EventHorizonPredictor()
        self.runtime_settings: Dict[str, Any] = {
            "city": "Bengaluru",
            "refresh_interval_seconds": 120,
            "auto_refresh_enabled": True,
            "active_layers": ["cesium_buildings", "risk_zones", "buildings", "roads", "flood_spread", "routes"],
            "data_mode_preference": "auto",
        }
        self.last_successful_collection_at: Optional[str] = None

    def _update_source_registry(
        self, weather: Dict[str, Any], osm_data: Dict[str, Any], dem_data: Dict[str, Any], sat_data: Dict[str, Any]
    ) -> None:
        source_registry.mark_result("open_meteo_weather", weather.get("data_status", "DATA UNAVAILABLE"), weather.get("error"))
        glofas_val = weather.get("river_discharge_m3s")
        source_registry.mark_result(
            "open_meteo_glofas",
            "LIVE DATA" if glofas_val is not None else "DATA UNAVAILABLE",
            None if glofas_val is not None else "GloFAS discharge unavailable",
        )
        gpm_info = weather.get("nasa_gpm_latest") or {}
        source_registry.mark_result("nasa_cmr_gpm", gpm_info.get("status", "DATA UNAVAILABLE"))
        source_registry.mark_result("open_meteo_elevation", dem_data.get("data_status", "DATA UNAVAILABLE"), dem_data.get("error"))
        source_registry.mark_result("osm_overpass", osm_data.get("data_status", "DATA UNAVAILABLE"), osm_data.get("error"))
        source_registry.mark_result("element84_stac", sat_data.get("data_status", "DATA UNAVAILABLE"))

    async def get_unified_overview(
        self,
        db: Session,
        city_name: Optional[str] = None,
        force_refresh: bool = False,
        rainfall_override_mm: Optional[float] = None,
    ) -> Dict[str, Any]:
        target_city = city_name or self.runtime_settings["city"]
        city = get_city_profile(target_city)
        loc = ensure_location_row(db, city)

        weather, osm_data, dem_data, sat_data = await asyncio.gather(
            self.weather_svc.get_current_weather(city.name, force_refresh=force_refresh),
            self.osm_svc.get_city_features(city.name),
            self.osm_svc.get_elevation_grid(city.name),
            self.sat_svc.search_scenes(city.name, limit=8),
        )
        self._update_source_registry(weather, osm_data, dem_data, sat_data)

        risk_data = assess_city_risk(
            city.name,
            weather=weather,
            osm_data=osm_data,
            predictor=self.predictor,
            rainfall_override_mm=rainfall_override_mm,
        )
        top_zone_name = risk_data["zones"][0]["zone_name"] if risk_data["zones"] else city.zones[0].name
        prediction = self.predictor.predict(
            city.name,
            weather=weather,
            zone_name=top_zone_name,
            overrides={"rainfall_24h_mm": rainfall_override_mm} if rainfall_override_mm is not None else None,
        )
        twin = build_digital_twin_snapshot(
            city.name,
            weather=weather,
            osm_data=osm_data,
            dem_data=dem_data,
            risk_data=risk_data,
            rainfall_override_mm=rainfall_override_mm,
        )
        route_preview = await plan_emergency_route(city.name, osm_data=osm_data, risk_data=risk_data)
        source_registry.mark_result(
            "osrm_routing",
            "LIVE DATA" if "LIVE DATA" in route_preview.get("route_status", "") else "DATA UNAVAILABLE",
        )

        self._persist_telemetry(db, loc.id, weather, prediction, risk_data, sat_data.get("scenes", []))
        sync_risk_alerts(db, loc.id, city.name, risk_data)
        alerts = list_alerts(db, city.name, loc.id, limit=15)

        pred_history = (
            db.query(DisasterPrediction)
            .filter(DisasterPrediction.location_id == loc.id)
            .order_by(DisasterPrediction.predicted_at.desc())
            .limit(12)
            .all()
        )
        history_series = [
            {
                "id": p.id,
                "risk_score": p.risk_score,
                "risk_level": p.risk_level,
                "hazard_type": p.hazard_type,
                "model_name": p.model_name,
                "predicted_at": p.predicted_at.isoformat() if p.predicted_at else "",
            }
            for p in reversed(pred_history)
        ]

        if weather.get("data_status") == "LIVE DATA":
            self.last_successful_collection_at = weather.get("observed_at")

        return {
            "city": twin["city"],
            "weather": weather,
            "prediction": prediction,
            "prediction_history": history_series,
            "risk_assessment": risk_data,
            "digital_twin": twin,
            "satellite": sat_data,
            "route_preview": route_preview,
            "alerts": alerts,
            "data_sources": source_registry.list_sources(),
            "settings": self.runtime_settings,
            "last_updated": self.last_successful_collection_at or datetime.now(timezone.utc).isoformat(),
        }

    def _persist_telemetry(
        self,
        db: Session,
        location_id: int,
        weather: Dict[str, Any],
        prediction: Dict[str, Any],
        risk_data: Dict[str, Any],
        scenes: List[Dict[str, Any]],
    ) -> None:
        obs_dt = datetime.now(timezone.utc)
        if weather.get("data_status") != "DATA UNAVAILABLE" and weather.get("temperature_c") is not None:
            db.add(
                WeatherRecord(
                    location_id=location_id,
                    latitude=weather["latitude"],
                    longitude=weather["longitude"],
                    temperature_c=weather["temperature_c"],
                    temp_max_c=weather.get("temp_max_c"),
                    temp_min_c=weather.get("temp_min_c"),
                    humidity_pct=weather.get("humidity_pct") or 0.0,
                    pressure_hpa=weather.get("pressure_hpa"),
                    wind_speed_kmh=weather.get("wind_speed_kmh"),
                    condition_label=weather["condition_label"],
                    data_source=weather["data_source"],
                    data_status=weather["data_status"],
                    observed_at=obs_dt,
                )
            )
            db.add(
                RainfallRecord(
                    location_id=location_id,
                    rainfall_1h_mm=weather.get("rainfall_1h_mm") or 0.0,
                    rainfall_24h_mm=weather.get("rainfall_24h_mm") or 0.0,
                    rainfall_72h_mm=weather.get("rainfall_72h_mm") or 0.0,
                    river_level_m=weather.get("river_level_m"),
                    soil_moisture_pct=weather.get("soil_moisture_pct"),
                    data_source=weather["data_source"],
                    data_status=weather["data_status"],
                    observed_at=obs_dt,
                )
            )

        if prediction.get("risk_score") is not None:
            pred_row = DisasterPrediction(
                location_id=location_id,
                hazard_type=prediction["hazard_type"],
                risk_score=prediction["risk_score"],
                risk_level=prediction["risk_level"],
                prediction_period=prediction["prediction_period"],
                model_name=prediction["model_name"],
                input_features_json=json.dumps(prediction["input_features"]),
                metrics_json=json.dumps(prediction["model_metrics"]),
                explanation=prediction["is_ml_classification_disclaimer"],
                data_status=prediction["data_status"],
                predicted_at=obs_dt,
            )
            db.add(pred_row)
            db.flush()

            if risk_data.get("zones"):
                top = risk_data["zones"][0]
                db.add(
                    RiskAssessment(
                        location_id=location_id,
                        prediction_id=pred_row.id,
                        zone_name=top["zone_name"],
                        latitude=top["latitude"],
                        longitude=top["longitude"],
                        risk_score=top["risk_score"],
                        risk_level=top["risk_level"],
                        affected_area_km2=risk_data["total_affected_area_km2"],
                        affected_buildings=risk_data["total_affected_buildings"],
                        affected_roads=risk_data["total_affected_roads"],
                        factors_json=json.dumps(top["factors"]),
                        assessed_at=obs_dt,
                    )
                )

        for sc in scenes[:4]:
            if not db.query(SatelliteImage).filter(SatelliteImage.scene_id == sc["scene_id"]).first():
                try:
                    cap_dt = datetime.fromisoformat(sc["captured_at"].replace("Z", "+00:00"))
                except Exception:
                    cap_dt = obs_dt
                db.add(
                    SatelliteImage(
                        scene_id=sc["scene_id"],
                        location_id=location_id,
                        sensor=sc["sensor"],
                        provider=sc["provider"],
                        cloud_cover_pct=sc.get("cloud_cover_pct"),
                        bbox_json=json.dumps(sc["bbox"]),
                        thumbnail_url=sc.get("thumbnail_url"),
                        captured_at=cap_dt,
                        processed_at=cap_dt,
                        available_at=cap_dt,
                        data_status=sc["data_status"],
                    )
                )
        db.commit()

    async def run_custom_prediction(self, db: Session, req: Dict[str, Any]) -> Dict[str, Any]:
        city = get_city_profile(req.get("city", "Bengaluru"))
        loc = ensure_location_row(db, city)
        weather = await self.weather_svc.get_current_weather(city.name)
        pred = self.predictor.predict(
            city.name,
            weather=weather,
            zone_name=req.get("zone_name"),
            hazard_type=req.get("hazard_type", "flood"),
            overrides=req,
            prediction_period=req.get("prediction_period", "Next 24h"),
        )
        if pred.get("risk_score") is not None:
            row = DisasterPrediction(
                location_id=loc.id,
                hazard_type=pred["hazard_type"],
                risk_score=pred["risk_score"],
                risk_level=pred["risk_level"],
                prediction_period=pred["prediction_period"],
                model_name=pred["model_name"],
                input_features_json=json.dumps(pred["input_features"]),
                metrics_json=json.dumps(pred["model_metrics"]),
                explanation=pred["is_ml_classification_disclaimer"],
                data_status=pred["data_status"],
            )
            db.add(row)
            db.commit()
            db.refresh(row)
            pred["id"] = row.id
        return pred

    async def run_custom_simulation(self, db: Session, req: Dict[str, Any]) -> Dict[str, Any]:
        city = get_city_profile(req.get("city", "Bengaluru"))
        loc = ensure_location_row(db, city)
        osm_data = await self.osm_svc.get_city_features(city.name)
        sim = run_flood_simulation(
            city_name=city.name,
            osm_data=osm_data,
            rainfall_mm=req.get("rainfall_mm", 0.0),
            duration_hours=req.get("duration_hours", 6.0),
            drainage_efficiency=req.get("drainage_efficiency", 0.5),
            water_level_offset_m=req.get("water_level_offset_m", 0.0),
        )
        db.add(
            SimulationScenario(
                location_id=loc.id,
                name=f"{city.name} {sim['rainfall_mm']}mm Scenario",
                rainfall_mm=sim["rainfall_mm"],
                duration_hours=sim["duration_hours"],
                drainage_efficiency=sim["drainage_efficiency"],
                simulated_water_level_m=sim["simulated_water_level_m"],
                affected_area_km2=sim["affected_area_km2"],
                affected_buildings=sim["affected_buildings_count"],
                affected_roads=sim["affected_roads_count"],
                is_illustrative=True,
            )
        )
        db.commit()
        return sim

    async def run_change_detection(self, city_name: str, before_id: str, after_id: str, threshold: float) -> Dict[str, Any]:
        sat_data = await self.sat_svc.search_scenes(city_name, limit=12)
        scenes = {s["scene_id"]: s for s in sat_data.get("scenes", [])}
        before_sc = scenes.get(before_id) or (sat_data["scenes"][-1] if sat_data.get("scenes") else None)
        after_sc = scenes.get(after_id) or (sat_data["scenes"][0] if sat_data.get("scenes") else None)
        if not before_sc or not after_sc:
            raise ValueError("No satellite scenes available for change detection.")
        return await detect_water_change(city_name, before_sc, after_sc, threshold=threshold)

    async def plan_route(self, db: Session, req: Dict[str, Any]) -> Dict[str, Any]:
        city = get_city_profile(req.get("city", "Bengaluru"))
        loc = ensure_location_row(db, city)
        weather = await self.weather_svc.get_current_weather(city.name)
        osm_data = await self.osm_svc.get_city_features(city.name)
        risk_data = assess_city_risk(city.name, weather=weather, osm_data=osm_data, predictor=self.predictor)
        route = await plan_emergency_route(
            city.name,
            osm_data=osm_data,
            risk_data=risk_data,
            start_name=req.get("start_name"),
            end_name=req.get("end_name"),
            start_lat=req.get("start_lat"),
            start_lon=req.get("start_lon"),
            end_lat=req.get("end_lat"),
            end_lon=req.get("end_lon"),
            mode=req.get("mode", "find_route"),
            avoid_hazard_threshold=req.get("avoid_hazard_threshold", 0.65),
            verified_closures=req.get("verified_closures"),
        )
        source_registry.mark_result(
            "osrm_routing",
            "LIVE DATA" if "LIVE DATA" in route.get("route_status", "") else "DATA UNAVAILABLE",
        )
        p = route.get("primary_route")
        if p:
            coords = p.get("coordinates", [[city.lon, city.lat], [city.lon, city.lat]])
            db.add(
                EmergencyRoute(
                    location_id=loc.id,
                    start_name=route["start_name"],
                    end_name=route["end_name"],
                    start_lat=coords[0][1],
                    start_lon=coords[0][0],
                    end_lat=coords[-1][1],
                    end_lon=coords[-1][0],
                    distance_km=p["distance_km"],
                    estimated_minutes=p["estimated_minutes"],
                    route_geojson=json.dumps(p["coordinates"]),
                    avoided_hazards=route["avoided_hazards"],
                    algorithm=route["algorithm"],
                )
            )
            db.commit()
        return route


orchestrator = PlatformOrchestrator()
