# EventHorizon Twin AI — System Architecture

## Unified Single-Platform Design
EventHorizon Twin AI operates as **one unified application** combining predictive Machine Learning (`EventHorizon`) with geographical 3D visualization and impact simulation (`Twin AI`), orchestrated through a single FastAPI backend and React/TypeScript command center.

## Component Layers

1. **Data Collection & GIS Layer (`backend/app/services/`, `backend/app/satellite/`)**
   - **Open-Meteo Forecast & Archive APIs**: Live weather, hourly precipitation, soil moisture, and 14–60 day historical reanalysis series.
   - **OpenStreetMap Overpass API**: Real building footprints/centroids, road corridors, and lake polygons (with curated Bengaluru fallback when offline).
   - **Open-Elevation SRTM**: Terrain elevation sampling across micro-basins.
   - **Copernicus / Element84 Earth Search STAC & NASA Earthdata CMR**: Public Sentinel-1 SAR, Sentinel-2 L2A, and NASA MODIS granule search with separated acquisition, processing, and availability timestamps.

2. **EventHorizon ML Prediction Engine (`backend/app/eventhorizon/`)**
   - Loads historical urban hydrological reference data (`datasets/bengaluru_historical_flood_reference.csv`).
   - Performs data cleaning, physical range validation, and domain feature engineering (`antecedent_rain_index`, `runoff_potential`, `drainage_deficit`, `topographic_wetness_proxy`).
   - Trains an **XGBoost Gradient Boosted Trees** model (plus a benchmark baseline) with held-out 80/20 evaluation and persists artifacts via `joblib`.
   - Extensible hazard architecture supporting `flood` (ML-trained) alongside `landslide` and `forest_fire` scoring modules.

3. **Decision Engine (`backend/app/decision_engine/`)**
   - **Risk Assessment**: Combines EventHorizon predictions with zone elevation, drainage capacity, water proximity, and OSM asset exposure to generate explainable risk scores (`0–100`) and `LOW`/`MEDIUM`/`HIGH` tiers.
   - **A\* Emergency Route Planner**: Constructs a weighted geospatial road graph over OSM road geometries, penalizes/blocks segments passing through hazardous zones, and computes primary and alternative emergency routes.

4. **Twin AI 3D Simulation (`backend/app/twin_ai/`)**
   - Computes elevation-guided illustrative floodwater spread cells, affected buildings, and affected road segments synchronized with live telemetry or user-controlled simulation parameters.

5. **Database Layer (`backend/app/database/`, `backend/app/models/`)**
   - Full **PostgreSQL + PostGIS** spatial DDL provided in `backend/app/database/postgis_schema.sql`.
   - SQLAlchemy ORM models supporting seamless PostgreSQL+PostGIS deployment via `DATABASE_URL`, with zero-config **SQLite** local development fallback.

6. **Command Center UI (`frontend/src/`)**
   - **CesiumJS** 3D geographical globe/map (starting on Bengaluru, Karnataka, India) with 3D buildings, roads, lakes, risk polygons, flood simulation volumes, and emergency routes.
   - **Three.js / React Three Fiber** interactive 3D mesh & rainfall particle simulation.
   - **Leaflet** 2D hazard & A* route overlay map.
   - **Recharts** real-time and historical telemetry charts.
   - **WebSockets (`/ws/updates`)** + configurable auto-refresh polling.
