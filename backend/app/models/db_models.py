"""SQLAlchemy ORM models matching the 12 core EventHorizon Twin AI tables."""
from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from app.database.session import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(64), unique=True, nullable=False)
    full_name = Column(String(128), nullable=False)
    role = Column(String(32), default="Command Operator", nullable=False)
    email = Column(String(128), unique=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class Location(Base):
    __tablename__ = "locations"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(128), unique=True, nullable=False)
    state_region = Column(String(128), nullable=False)
    country = Column(String(64), nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    elevation_m = Column(Float, nullable=True)
    is_default = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class WeatherRecord(Base):
    __tablename__ = "weather_records"
    id = Column(Integer, primary_key=True, index=True)
    location_id = Column(Integer, ForeignKey("locations.id", ondelete="CASCADE"), index=True)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    temperature_c = Column(Float, nullable=False)
    temp_max_c = Column(Float, nullable=True)
    temp_min_c = Column(Float, nullable=True)
    humidity_pct = Column(Float, nullable=False)
    pressure_hpa = Column(Float, nullable=True)
    wind_speed_kmh = Column(Float, nullable=True)
    condition_label = Column(String(64), nullable=True)
    data_source = Column(String(128), nullable=False)
    data_status = Column(String(32), nullable=False)
    observed_at = Column(DateTime(timezone=True), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class RainfallRecord(Base):
    __tablename__ = "rainfall_records"
    id = Column(Integer, primary_key=True, index=True)
    location_id = Column(Integer, ForeignKey("locations.id", ondelete="CASCADE"), index=True)
    rainfall_1h_mm = Column(Float, default=0.0, nullable=False)
    rainfall_24h_mm = Column(Float, default=0.0, nullable=False)
    rainfall_72h_mm = Column(Float, default=0.0, nullable=False)
    river_level_m = Column(Float, nullable=True)
    soil_moisture_pct = Column(Float, nullable=True)
    data_source = Column(String(128), nullable=False)
    data_status = Column(String(32), nullable=False)
    observed_at = Column(DateTime(timezone=True), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class SatelliteImage(Base):
    __tablename__ = "satellite_images"
    id = Column(Integer, primary_key=True, index=True)
    scene_id = Column(String(128), unique=True, nullable=False)
    location_id = Column(Integer, ForeignKey("locations.id", ondelete="CASCADE"), index=True)
    sensor = Column(String(64), nullable=False)
    provider = Column(String(128), nullable=False)
    cloud_cover_pct = Column(Float, nullable=True)
    bbox_json = Column(Text, nullable=False)
    thumbnail_url = Column(Text, nullable=True)
    captured_at = Column(DateTime(timezone=True), nullable=False)
    processed_at = Column(DateTime(timezone=True), nullable=True)
    available_at = Column(DateTime(timezone=True), nullable=True)
    data_status = Column(String(32), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class DisasterPrediction(Base):
    __tablename__ = "disaster_predictions"
    id = Column(Integer, primary_key=True, index=True)
    location_id = Column(Integer, ForeignKey("locations.id", ondelete="CASCADE"), index=True)
    hazard_type = Column(String(32), default="flood", nullable=False)
    risk_score = Column(Float, nullable=False)
    risk_level = Column(String(16), nullable=False)
    prediction_period = Column(String(32), nullable=False)
    model_name = Column(String(64), nullable=False)
    input_features_json = Column(Text, nullable=False)
    metrics_json = Column(Text, nullable=True)
    explanation = Column(Text, nullable=True)
    data_status = Column(String(32), nullable=False)
    predicted_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class RiskAssessment(Base):
    __tablename__ = "risk_assessments"
    id = Column(Integer, primary_key=True, index=True)
    location_id = Column(Integer, ForeignKey("locations.id", ondelete="CASCADE"), index=True)
    prediction_id = Column(Integer, ForeignKey("disaster_predictions.id", ondelete="SET NULL"), nullable=True)
    zone_name = Column(String(128), nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    risk_score = Column(Float, nullable=False)
    risk_level = Column(String(16), nullable=False)
    affected_area_km2 = Column(Float, default=0.0, nullable=False)
    affected_buildings = Column(Integer, default=0, nullable=False)
    affected_roads = Column(Integer, default=0, nullable=False)
    factors_json = Column(Text, nullable=False)
    assessed_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class Building(Base):
    __tablename__ = "buildings"
    id = Column(Integer, primary_key=True, index=True)
    osm_id = Column(String(64), index=True, nullable=False)
    location_id = Column(Integer, ForeignKey("locations.id", ondelete="CASCADE"), index=True)
    name = Column(String(128), nullable=True)
    building_type = Column(String(64), nullable=True)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    height_m = Column(Float, default=10.0, nullable=False)
    elevation_m = Column(Float, default=900.0, nullable=False)
    risk_level = Column(String(16), default="LOW", nullable=False)
    data_source = Column(String(64), default="OpenStreetMap", nullable=False)


class Road(Base):
    __tablename__ = "roads"
    id = Column(Integer, primary_key=True, index=True)
    osm_id = Column(String(64), index=True, nullable=False)
    location_id = Column(Integer, ForeignKey("locations.id", ondelete="CASCADE"), index=True)
    name = Column(String(128), nullable=True)
    highway_type = Column(String(64), nullable=True)
    geometry_json = Column(Text, nullable=False)
    length_m = Column(Float, default=0.0, nullable=False)
    elevation_m = Column(Float, default=900.0, nullable=False)
    hazard_score = Column(Float, default=0.0, nullable=False)
    is_blocked = Column(Boolean, default=False, nullable=False)
    data_source = Column(String(64), default="OpenStreetMap", nullable=False)


class SimulationScenario(Base):
    __tablename__ = "simulation_scenarios"
    id = Column(Integer, primary_key=True, index=True)
    location_id = Column(Integer, ForeignKey("locations.id", ondelete="CASCADE"), index=True)
    name = Column(String(128), nullable=False)
    rainfall_mm = Column(Float, nullable=False)
    duration_hours = Column(Float, default=6.0, nullable=False)
    drainage_efficiency = Column(Float, default=0.6, nullable=False)
    simulated_water_level_m = Column(Float, nullable=False)
    affected_area_km2 = Column(Float, nullable=False)
    affected_buildings = Column(Integer, nullable=False)
    affected_roads = Column(Integer, nullable=False)
    is_illustrative = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class EmergencyRoute(Base):
    __tablename__ = "emergency_routes"
    id = Column(Integer, primary_key=True, index=True)
    location_id = Column(Integer, ForeignKey("locations.id", ondelete="CASCADE"), index=True)
    start_name = Column(String(128), nullable=False)
    end_name = Column(String(128), nullable=False)
    start_lat = Column(Float, nullable=False)
    start_lon = Column(Float, nullable=False)
    end_lat = Column(Float, nullable=False)
    end_lon = Column(Float, nullable=False)
    distance_km = Column(Float, nullable=False)
    estimated_minutes = Column(Float, nullable=False)
    route_geojson = Column(Text, nullable=False)
    avoided_hazards = Column(Integer, default=0, nullable=False)
    algorithm = Column(String(32), default="A*", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class Alert(Base):
    __tablename__ = "alerts"
    id = Column(Integer, primary_key=True, index=True)
    location_id = Column(Integer, ForeignKey("locations.id", ondelete="CASCADE"), index=True)
    zone_name = Column(String(128), nullable=False)
    severity = Column(String(16), nullable=False)
    title = Column(String(160), nullable=False)
    message = Column(Text, nullable=False)
    source_module = Column(String(64), nullable=False)
    is_acknowledged = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
