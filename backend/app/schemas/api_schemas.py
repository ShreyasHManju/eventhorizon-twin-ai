"""Pydantic request and response schemas for EventHorizon Twin AI."""
from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class CitySummary(BaseModel):
    key: str
    name: str
    state_region: str
    country: str
    latitude: float
    longitude: float
    elevation_m: float
    bbox: List[float]
    zone_count: int


class WeatherObservation(BaseModel):
    city: str
    latitude: float
    longitude: float
    temperature_c: float
    temp_max_c: float
    temp_min_c: float
    humidity_pct: float
    pressure_hpa: float
    wind_speed_kmh: float
    condition_label: str
    rainfall_1h_mm: float
    rainfall_24h_mm: float
    rainfall_72h_mm: float
    river_level_m: Optional[float] = None
    soil_moisture_pct: Optional[float] = None
    hourly_series: List[Dict[str, Any]] = Field(default_factory=list)
    data_source: str
    data_status: str  # LIVE DATA | HISTORICAL DATA | DEMO DATA
    observed_at: str


class PredictionRequest(BaseModel):
    city: str = "Bengaluru"
    zone_name: Optional[str] = None
    hazard_type: str = Field(default="flood", pattern="^(flood|landslide|forest_fire)$")
    rainfall_1h_mm: Optional[float] = Field(default=None, ge=0.0, le=500.0)
    rainfall_24h_mm: Optional[float] = Field(default=None, ge=0.0, le=1200.0)
    rainfall_72h_mm: Optional[float] = Field(default=None, ge=0.0, le=2000.0)
    temperature_c: Optional[float] = Field(default=None, ge=-30.0, le=60.0)
    humidity_pct: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    river_level_m: Optional[float] = Field(default=None, ge=0.0, le=30.0)
    elevation_m: Optional[float] = Field(default=None, ge=-50.0, le=6000.0)
    slope_deg: Optional[float] = Field(default=None, ge=0.0, le=90.0)
    prediction_period: str = Field(default="Next 24h")


class PredictionResult(BaseModel):
    id: Optional[int] = None
    city: str
    zone_name: str
    hazard_type: str
    risk_score: float
    risk_level: str
    prediction_period: str
    model_name: str
    is_ml_classification_disclaimer: str
    input_features: Dict[str, Any]
    model_metrics: Dict[str, Any]
    top_contributing_factors: List[Dict[str, Any]]
    data_status: str
    predicted_at: str


class ZoneRiskItem(BaseModel):
    zone_name: str
    latitude: float
    longitude: float
    elevation_m: float
    risk_score: float
    risk_level: str
    affected_area_km2: float
    affected_buildings: int
    affected_roads: int
    inundation_depth_m: float
    polygon: List[List[float]]
    factors: Dict[str, float]


class RiskAssessmentResponse(BaseModel):
    city: str
    overall_risk_score: float
    overall_risk_level: str
    total_affected_area_km2: float
    total_affected_buildings: int
    total_affected_roads: int
    distribution: Dict[str, float]
    zones: List[ZoneRiskItem]
    data_status: str
    assessed_at: str


class SimulationRequest(BaseModel):
    city: str = "Bengaluru"
    rainfall_mm: float = Field(default=85.0, ge=0.0, le=500.0)
    duration_hours: float = Field(default=6.0, ge=0.5, le=72.0)
    drainage_efficiency: float = Field(default=0.5, ge=0.1, le=1.0)
    water_level_offset_m: float = Field(default=0.0, ge=-1.0, le=10.0)


class SimulationResponse(BaseModel):
    city: str
    rainfall_mm: float
    duration_hours: float
    drainage_efficiency: float
    simulated_water_level_m: float
    affected_area_km2: float
    affected_buildings_count: int
    affected_roads_count: int
    is_illustrative: bool
    simulation_disclaimer: str
    flood_cells: List[Dict[str, Any]]
    affected_buildings: List[Dict[str, Any]]
    affected_roads: List[Dict[str, Any]]
    zone_impacts: List[Dict[str, Any]]
    generated_at: str


class SatelliteScene(BaseModel):
    scene_id: str
    sensor: str
    provider: str
    cloud_cover_pct: Optional[float] = None
    bbox: List[float]
    thumbnail_url: Optional[str] = None
    tile_url: Optional[str] = None
    captured_at: str
    processed_at: Optional[str] = None
    available_at: Optional[str] = None
    data_status: str
    note: str


class ChangeDetectionRequest(BaseModel):
    city: str = "Bengaluru"
    before_scene_id: str
    after_scene_id: str
    threshold: float = Field(default=0.18, ge=0.05, le=0.6)


class ChangeDetectionResponse(BaseModel):
    city: str
    before_scene_id: str
    after_scene_id: str
    before_captured_at: str
    after_captured_at: str
    water_gain_km2: float
    permanent_water_km2: float
    estimated_flood_extent_km2: float
    changed_zones: List[Dict[str, Any]]
    method: str
    disclaimer: str
    data_status: str


class RouteRequest(BaseModel):
    city: str = "Bengaluru"
    start_name: Optional[str] = None
    end_name: Optional[str] = None
    start_lat: Optional[float] = None
    start_lon: Optional[float] = None
    end_lat: Optional[float] = None
    end_lon: Optional[float] = None
    mode: str = Field(default="find_route", pattern="^(find_route|safest|nearest_hospital|safe_shelter)$")
    avoid_hazard_threshold: float = Field(default=0.65, ge=0.1, le=1.0)
    verified_closures: List[str] = Field(default_factory=list)


class RouteResponse(BaseModel):
    city: str
    start_name: str
    end_name: str
    primary_route: Dict[str, Any]
    alternative_route: Optional[Dict[str, Any]] = None
    avoided_hazards: int
    blocked_segments: List[Dict[str, Any]]
    algorithm: str
    disclaimer: str
    data_source: str
    calculated_at: str


class AlertItem(BaseModel):
    id: int
    city: str
    zone_name: str
    severity: str
    title: str
    message: str
    source_module: str
    is_acknowledged: bool
    created_at: str


class SettingsUpdate(BaseModel):
    city: str = "Bengaluru"
    refresh_interval_seconds: int = Field(default=60, ge=10, le=3600)
    auto_refresh_enabled: bool = True
    active_layers: List[str] = Field(default_factory=lambda: ["risk_zones", "buildings", "roads", "rainfall", "satellite"])
    data_mode_preference: str = Field(default="auto", pattern="^(auto|live|historical|demo)$")


class TimeMachineRequest(BaseModel):
    city: str = "Bengaluru"
    scenario_id: str = "heavy_cloudburst"
    rainfall_intensity_mm_hr: Optional[float] = Field(default=None, ge=0.0, le=120.0)
    drainage_efficiency: Optional[float] = Field(default=None, ge=0.1, le=1.0)


class TimeMachineCompareRequest(BaseModel):
    city: str = "Bengaluru"
    scenario_a_id: str = "moderate_monsoon"
    scenario_b_id: str = "extreme_deluge"
    intensity_a: Optional[float] = Field(default=None, ge=0.0, le=120.0)
    intensity_b: Optional[float] = Field(default=None, ge=0.0, le=120.0)
    drainage_a: Optional[float] = Field(default=None, ge=0.1, le=1.0)
    drainage_b: Optional[float] = Field(default=None, ge=0.1, le=1.0)
