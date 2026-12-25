export type PageId =
  | 'overview'
  | 'monitoring'
  | 'prediction'
  | 'digital-twin'
  | 'time-machine'
  | 'satellite'
  | 'risk'
  | 'routes'
  | 'alerts'
  | 'historical'
  | 'settings';

export type DataStatus =
  | 'LIVE DATA'
  | 'HISTORICAL DATA'
  | 'STALE DATA'
  | 'DATA UNAVAILABLE'
  | 'PREDICTION UNAVAILABLE';

export interface CityZone {
  name: string;
  latitude: number;
  longitude: number;
  elevation_m: number;
}

export interface CityInfo {
  key: string;
  name: string;
  state_region: string;
  country: string;
  latitude: number;
  longitude: number;
  elevation_m: number;
  bbox: number[];
  zones?: CityZone[];
}

export interface WeatherData {
  city: string;
  latitude: number;
  longitude: number;
  temperature_c: number | null;
  temp_max_c: number | null;
  temp_min_c: number | null;
  humidity_pct: number | null;
  pressure_hpa: number | null;
  wind_speed_kmh: number | null;
  condition_label: string;
  rainfall_1h_mm: number | null;
  rainfall_24h_mm: number | null;
  rainfall_72h_mm: number | null;
  river_level_m: number | null;
  river_discharge_m3s?: number | null;
  nasa_gpm_latest?: {
    granule_id?: string | null;
    time_start?: string;
    status?: string;
    auth_note?: string;
  };
  soil_moisture_pct: number | null;
  hourly_series: Array<{
    time: string;
    temperature_c: number | null;
    humidity_pct: number | null;
    precipitation_mm: number | null;
  }>;
  data_source: string;
  source_url?: string;
  data_status: DataStatus;
  observed_at: string;
  error?: string | null;
}

export interface PredictionData {
  id?: number;
  city: string;
  zone_name: string;
  hazard_type: string;
  risk_score: number | null;
  risk_level: 'LOW' | 'MEDIUM' | 'HIGH' | 'PREDICTION UNAVAILABLE';
  prediction_period: string;
  model_name: string;
  is_ml_classification_disclaimer: string;
  input_features: Record<string, number | null>;
  model_metrics: {
    mae: number;
    rmse: number;
    r2_score: number;
    classification_accuracy: number;
    macro_f1: number;
  };
  top_contributing_factors: Array<{
    feature: string;
    importance: number;
    value: number | null;
  }>;
  data_status: DataStatus;
  predicted_at: string;
}

export interface RiskZone {
  zone_name: string;
  latitude: number;
  longitude: number;
  elevation_m: number;
  risk_score: number;
  risk_level: 'LOW' | 'MEDIUM' | 'HIGH';
  affected_area_km2: number;
  affected_buildings: number;
  affected_roads: number;
  inundation_depth_m: number;
  polygon: number[][];
  factors: Record<string, number>;
}

export interface RiskAssessmentData {
  city: string;
  overall_risk_score: number | null;
  overall_risk_level: 'LOW' | 'MEDIUM' | 'HIGH' | 'DATA UNAVAILABLE';
  total_affected_area_km2: number;
  total_affected_buildings: number;
  total_affected_roads: number;
  distribution: {
    high_pct: number;
    medium_pct: number;
    low_pct: number;
  };
  zones: RiskZone[];
  data_status: DataStatus;
  assessed_at: string;
}

export interface SimulationData {
  city: string;
  rainfall_mm: number;
  duration_hours: number;
  drainage_efficiency: number;
  simulated_water_level_m: number;
  affected_area_km2: number;
  affected_buildings_count: number;
  affected_roads_count: number;
  is_illustrative: boolean;
  simulation_disclaimer: string;
  flood_cells: Array<{
    zone_name: string;
    latitude: number;
    longitude: number;
    elevation_m: number;
    depth_m: number;
    radius_m: number;
  }>;
  affected_buildings: Array<any>;
  affected_roads: Array<any>;
  zone_impacts: Array<{
    zone_name: string;
    latitude: number;
    longitude: number;
    elevation_m: number;
    simulated_depth_m: number;
    severity: string;
  }>;
  generated_at: string;
}

export interface CriticalInfraItem {
  osm_id: string;
  name: string;
  category: string;
  infra_group?: string;
  latitude: number;
  longitude: number;
  address?: string;
  data_source?: string;
  nearest_zone?: string;
  elevation_m?: number | null;
  risk_score?: number | null;
  risk_level?: 'HIGH' | 'MEDIUM' | 'LOW' | 'INSUFFICIENT DATA';
  estimated_depth_m?: number;
}

export interface TerrainIntelligenceData {
  city: string;
  ridge_zone: string;
  ridge_elevation_m: number;
  lowest_basin_zone: string;
  lowest_elevation_m: number;
  relief_m: number;
  mean_slope_deg: number;
  drainage_vectors: Array<{
    from_zone: string;
    to_zone: string;
    from_coords: [number, number];
    to_coords: [number, number];
    elevation_drop_m: number;
    distance_km: number;
    slope_deg: number;
  }>;
  data_source: string;
  data_status: string;
  underground_infrastructure_note: string;
}

export interface DigitalTwinData {
  city: CityInfo;
  terrain: {
    points: Array<{ zone_name: string; latitude: number; longitude: number; elevation_m: number }>;
    data_source: string;
    data_status: string;
  };
  terrain_intelligence?: TerrainIntelligenceData;
  buildings: Array<{
    osm_id: string;
    name: string;
    building_type: string;
    latitude: number;
    longitude: number;
    footprint?: number[][];
    height_m: number;
    elevation_m: number;
  }>;
  roads: Array<{
    osm_id: string;
    name: string;
    highway_type: string;
    elevation_m: number;
    length_m: number;
    coordinates: number[][];
  }>;
  water_bodies: Array<{
    osm_id: string;
    name: string;
    type: string;
    geometry_type?: 'polygon' | 'line';
    polygon: number[][];
  }>;
  facilities?: Array<{
    osm_id: string;
    name: string;
    category: string;
    latitude: number;
    longitude: number;
    address?: string;
  }>;
  critical_infrastructure?: CriticalInfraItem[];
  risk_zones: RiskZone[];
  simulation: SimulationData;
  osm_data_source: string;
  osm_data_status: string;
}

export interface SatelliteScene {
  scene_id: string;
  sensor: string;
  provider: string;
  cloud_cover_pct: number | null;
  bbox: number[];
  thumbnail_url: string | null;
  tile_url: string | null;
  captured_at: string;
  processed_at: string | null;
  available_at: string | null;
  data_status: DataStatus;
  note: string;
}

export interface RouteCandidate {
  label?: string;
  coordinates: number[][];
  road_names: string[];
  distance_km: number;
  estimated_minutes: number;
  max_hazard_encountered?: number;
  hazard_exposure?: number | null;
  hazard_level?: string;
  crossed_high_zones?: string[];
  engine?: string;
}

export interface RoutePlanData {
  city: string;
  start_name: string;
  end_name: string;
  start_coords?: [number, number];
  end_coords?: [number, number];
  mode?: string;
  primary_route: RouteCandidate | null;
  fastest_route?: RouteCandidate | null;
  shortest_route?: RouteCandidate | null;
  safest_route?: RouteCandidate | null;
  alternative_route: RouteCandidate | null;
  avoided_hazards: number;
  blocked_segments: Array<{
    road_name: string;
    hazard_score: number;
    coordinates: number[][];
  }>;
  selected_facility?: {
    name: string;
    category: string;
    latitude: number;
    longitude: number;
    address?: string;
  } | null;
  reroute_recommended?: boolean;
  route_status?: string;
  hazard_data_status?: string;
  algorithm: string;
  disclaimer: string;
  data_source: string;
  calculated_at: string;
}

export interface DataSourceItem {
  name: string;
  category: string;
  url: string;
  auth_required: boolean;
  auth_note?: string;
  refresh_interval_s: number;
  status: string;
  last_success_at: string | null;
  last_error: string | null;
}

export interface AlertItem {
  id: number;
  city: string;
  zone_name: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  title: string;
  message: string;
  source_module: string;
  is_acknowledged: boolean;
  created_at: string;
}

export interface RuntimeSettings {
  city: string;
  refresh_interval_seconds: number;
  auto_refresh_enabled: boolean;
  active_layers: string[];
  data_mode_preference: 'auto' | 'live' | 'historical' | 'demo';
}

export interface OverviewPayload {
  city: CityInfo;
  weather: WeatherData;
  prediction: PredictionData;
  prediction_history: Array<{
    id: number;
    risk_score: number;
    risk_level: string;
    hazard_type: string;
    model_name: string;
    predicted_at: string;
  }>;
  risk_assessment: RiskAssessmentData;
  digital_twin: DigitalTwinData;
  satellite: {
    city: string;
    scenes: SatelliteScene[];
    providers: string[];
    availability_message: string;
    data_status: DataStatus;
  };
  route_preview: RoutePlanData;
  alerts: AlertItem[];
  data_sources?: DataSourceItem[];
  settings: RuntimeSettings;
  last_updated: string;
}

export interface ImportantLocation {
  name: string;
  category: string;
  latitude: number;
  longitude: number;
  elevation_m: number;
  nearest_zone: string;
  zone_risk_score: number;
  estimated_depth_m: number;
  exposure_status: 'EXPOSED' | 'WATCH' | 'NORMAL';
}

export interface TimeMachineStage {
  horizon_hours: number;
  label: string;
  target_timestamp: string;
  cumulative_rainfall_mm: number;
  projected_24h_rainfall_mm: number;
  overall_risk_score: number;
  overall_risk_level: 'LOW' | 'MEDIUM' | 'HIGH';
  uncertainty_plus_minus: number;
  risk_score_range: [number, number];
  risk_assessment: RiskAssessmentData;
  simulation: SimulationData;
  important_locations: ImportantLocation[];
  exposed_important_locations_count: number;
}

export interface TimeMachineResult {
  city: {
    name: string;
    state_region: string;
    latitude: number;
    longitude: number;
    elevation_m: number;
  };
  scenario_id: string;
  scenario_label: string;
  scenario_description: string;
  rainfall_intensity_mm_hr: number;
  drainage_efficiency: number;
  observed_baseline: {
    temperature_c: number;
    humidity_pct: number;
    observed_rainfall_24h_mm: number;
    observed_at: string;
    data_source: string;
    data_status: DataStatus;
  };
  stages: TimeMachineStage[];
  model_name: string;
  prediction_disclaimer: string;
  generated_at: string;
}

export interface TimeMachineComparison {
  city: string;
  scenario_a: TimeMachineResult;
  scenario_b: TimeMachineResult;
  horizon_comparison: Array<{
    horizon_hours: number;
    label: string;
    risk_score_a: number;
    risk_score_b: number;
    risk_score_delta: number;
    affected_area_a_km2: number;
    affected_area_b_km2: number;
    buildings_a: number;
    buildings_b: number;
    roads_a: number;
    roads_b: number;
  }>;
  generated_at: string;
}
