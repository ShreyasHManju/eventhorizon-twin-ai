-- EventHorizon Twin AI - PostgreSQL + PostGIS Spatial Schema
-- Run this against a PostgreSQL 15+ database with PostGIS 3+ enabled.

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(64) UNIQUE NOT NULL,
    full_name VARCHAR(128) NOT NULL,
    role VARCHAR(32) NOT NULL DEFAULT 'operator',
    email VARCHAR(128) UNIQUE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS locations (
    id SERIAL PRIMARY KEY,
    name VARCHAR(128) NOT NULL,
    state_region VARCHAR(128) NOT NULL,
    country VARCHAR(64) NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    geom GEOMETRY(Point, 4326),
    elevation_m DOUBLE PRECISION,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_locations_geom ON locations USING GIST (geom);

CREATE TABLE IF NOT EXISTS weather_records (
    id SERIAL PRIMARY KEY,
    location_id INTEGER REFERENCES locations(id) ON DELETE CASCADE,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    temperature_c DOUBLE PRECISION NOT NULL,
    temp_max_c DOUBLE PRECISION,
    temp_min_c DOUBLE PRECISION,
    humidity_pct DOUBLE PRECISION NOT NULL,
    pressure_hpa DOUBLE PRECISION,
    wind_speed_kmh DOUBLE PRECISION,
    condition_label VARCHAR(64),
    data_source VARCHAR(128) NOT NULL,
    data_status VARCHAR(32) NOT NULL,
    observed_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rainfall_records (
    id SERIAL PRIMARY KEY,
    location_id INTEGER REFERENCES locations(id) ON DELETE CASCADE,
    rainfall_1h_mm DOUBLE PRECISION NOT NULL DEFAULT 0,
    rainfall_24h_mm DOUBLE PRECISION NOT NULL DEFAULT 0,
    rainfall_72h_mm DOUBLE PRECISION NOT NULL DEFAULT 0,
    river_level_m DOUBLE PRECISION,
    soil_moisture_pct DOUBLE PRECISION,
    data_source VARCHAR(128) NOT NULL,
    data_status VARCHAR(32) NOT NULL,
    observed_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS satellite_images (
    id SERIAL PRIMARY KEY,
    scene_id VARCHAR(128) UNIQUE NOT NULL,
    location_id INTEGER REFERENCES locations(id) ON DELETE CASCADE,
    sensor VARCHAR(64) NOT NULL,
    provider VARCHAR(128) NOT NULL,
    cloud_cover_pct DOUBLE PRECISION,
    bbox_json TEXT NOT NULL,
    footprint GEOMETRY(Polygon, 4326),
    thumbnail_url TEXT,
    captured_at TIMESTAMPTZ NOT NULL,
    processed_at TIMESTAMPTZ,
    available_at TIMESTAMPTZ,
    data_status VARCHAR(32) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_satellite_footprint ON satellite_images USING GIST (footprint);

CREATE TABLE IF NOT EXISTS disaster_predictions (
    id SERIAL PRIMARY KEY,
    location_id INTEGER REFERENCES locations(id) ON DELETE CASCADE,
    hazard_type VARCHAR(32) NOT NULL DEFAULT 'flood',
    risk_score DOUBLE PRECISION NOT NULL,
    risk_level VARCHAR(16) NOT NULL,
    prediction_period VARCHAR(32) NOT NULL,
    model_name VARCHAR(64) NOT NULL,
    input_features_json TEXT NOT NULL,
    metrics_json TEXT,
    explanation TEXT,
    data_status VARCHAR(32) NOT NULL,
    predicted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS risk_assessments (
    id SERIAL PRIMARY KEY,
    location_id INTEGER REFERENCES locations(id) ON DELETE CASCADE,
    prediction_id INTEGER REFERENCES disaster_predictions(id) ON DELETE SET NULL,
    zone_name VARCHAR(128) NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    geom GEOMETRY(Polygon, 4326),
    risk_score DOUBLE PRECISION NOT NULL,
    risk_level VARCHAR(16) NOT NULL,
    affected_area_km2 DOUBLE PRECISION NOT NULL DEFAULT 0,
    affected_buildings INTEGER NOT NULL DEFAULT 0,
    affected_roads INTEGER NOT NULL DEFAULT 0,
    factors_json TEXT NOT NULL,
    assessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_risk_geom ON risk_assessments USING GIST (geom);

CREATE TABLE IF NOT EXISTS buildings (
    id SERIAL PRIMARY KEY,
    osm_id VARCHAR(64) NOT NULL,
    location_id INTEGER REFERENCES locations(id) ON DELETE CASCADE,
    name VARCHAR(128),
    building_type VARCHAR(64),
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    footprint GEOMETRY(Polygon, 4326),
    height_m DOUBLE PRECISION NOT NULL DEFAULT 10.0,
    elevation_m DOUBLE PRECISION NOT NULL DEFAULT 900.0,
    risk_level VARCHAR(16) NOT NULL DEFAULT 'LOW',
    data_source VARCHAR(64) NOT NULL DEFAULT 'OpenStreetMap'
);

CREATE TABLE IF NOT EXISTS roads (
    id SERIAL PRIMARY KEY,
    osm_id VARCHAR(64) NOT NULL,
    location_id INTEGER REFERENCES locations(id) ON DELETE CASCADE,
    name VARCHAR(128),
    highway_type VARCHAR(64),
    geometry_json TEXT NOT NULL,
    geom GEOMETRY(LineString, 4326),
    length_m DOUBLE PRECISION NOT NULL DEFAULT 0,
    elevation_m DOUBLE PRECISION NOT NULL DEFAULT 900.0,
    hazard_score DOUBLE PRECISION NOT NULL DEFAULT 0,
    is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
    data_source VARCHAR(64) NOT NULL DEFAULT 'OpenStreetMap'
);

CREATE TABLE IF NOT EXISTS simulation_scenarios (
    id SERIAL PRIMARY KEY,
    location_id INTEGER REFERENCES locations(id) ON DELETE CASCADE,
    name VARCHAR(128) NOT NULL,
    rainfall_mm DOUBLE PRECISION NOT NULL,
    duration_hours DOUBLE PRECISION NOT NULL DEFAULT 6.0,
    drainage_efficiency DOUBLE PRECISION NOT NULL DEFAULT 0.6,
    simulated_water_level_m DOUBLE PRECISION NOT NULL,
    affected_area_km2 DOUBLE PRECISION NOT NULL,
    affected_buildings INTEGER NOT NULL,
    affected_roads INTEGER NOT NULL,
    is_illustrative BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS emergency_routes (
    id SERIAL PRIMARY KEY,
    location_id INTEGER REFERENCES locations(id) ON DELETE CASCADE,
    start_name VARCHAR(128) NOT NULL,
    end_name VARCHAR(128) NOT NULL,
    start_lat DOUBLE PRECISION NOT NULL,
    start_lon DOUBLE PRECISION NOT NULL,
    end_lat DOUBLE PRECISION NOT NULL,
    end_lon DOUBLE PRECISION NOT NULL,
    distance_km DOUBLE PRECISION NOT NULL,
    estimated_minutes DOUBLE PRECISION NOT NULL,
    route_geojson TEXT NOT NULL,
    avoided_hazards INTEGER NOT NULL DEFAULT 0,
    algorithm VARCHAR(32) NOT NULL DEFAULT 'A*',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS alerts (
    id SERIAL PRIMARY KEY,
    location_id INTEGER REFERENCES locations(id) ON DELETE CASCADE,
    zone_name VARCHAR(128) NOT NULL,
    severity VARCHAR(16) NOT NULL,
    title VARCHAR(160) NOT NULL,
    message TEXT NOT NULL,
    source_module VARCHAR(64) NOT NULL,
    is_acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
