# EventHorizon Twin AI

**An Integrated AI-Based Framework for Real-Time Disaster Monitoring, Future Prediction and 3D Digital Twin Simulation.**

> *Predict the Future. Simulate the Impact. Protect Lives.*

## Overview

EventHorizon Twin AI unifies two tightly coupled engines inside a single web application:
1. **EventHorizon (AI Disaster Prediction)**: Collects weather, rainfall, elevation, drainage, and historical disaster data to score flood risk (`0–100`, `LOW` / `MEDIUM` / `HIGH`) using a trained **XGBoost** pipeline, with extensible support for landslides and forest fires.
2. **Twin AI (3D Geographical Digital Twin)**: Renders real geographical coordinates (defaulting to **Bengaluru, Karnataka, India**) using **CesiumJS**, **Three.js / React Three Fiber**, **OpenStreetMap** buildings/roads/lakes, **SRTM DEM** elevations, and **Copernicus Sentinel / NASA Earthdata** satellite scene overlays.

## Key Features
- **11 Integrated Command Center Pages**: Overview, Live Monitoring, AI Prediction, 3D Digital Twin, **Disaster Time Machine (AI What-If Future Simulator)**, Satellite Imagery, Risk Assessment, Route Planning, Alerts, Historical Data, and Settings.
- **Real Geographical 3D Map (CesiumJS + Cesium ion + Three.js)**: Reads `VITE_CESIUM_ION_TOKEN` from `frontend/.env.local` for Cesium World Terrain & Cesium OSM 3D Buildings with automatic fallback map, camera zoom/rotation/tilt/terrain/imagery controls, animated risk zones, and flood simulation slider.
- **Disaster Time Machine (`+1h`, `+3h`, `+6h`, `+12h`)**: Multi-horizon AI what-if simulator synchronized with the 3D Bengaluru Digital Twin, featuring Play/Pause/Reset/Compare Scenario controls, uncertainty bands, critical landmarks exposure, and side-by-side scenario comparison.
- **Live, Historical & Demo Provenance**: Clearly distinguishes `LIVE DATA` (Open-Meteo / Overpass / Open-Elevation), `HISTORICAL DATA` (Open-Meteo Archive & Sentinel STAC/NASA CMR passes), and `DEMO DATA` (offline fallback).
- **Satellite Change Detection**: Multi-temporal water-index comparison separating permanent lakes from newly detected water extent.
- **A\* Emergency Route Planning**: Hazard-weighted A\* pathfinding over OSM road corridors avoiding blocked segments, with primary and alternative routes.
- **Real-Time Synchronization**: FastAPI WebSockets (`/ws/updates`) and configurable auto-refresh intervals.

## Quick Start (Windows)

### 1. Start Backend (FastAPI + XGBoost + SQLite/PostGIS)
```powershell
cd "eventhorizon-twin-ai\backend"
.\.venv\Scripts\python.exe -m app.eventhorizon.train
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 2. Start Frontend (React + Vite + CesiumJS + Three.js)
```powershell
cd "eventhorizon-twin-ai\frontend"
npm run dev
```
Open `http://127.0.0.1:5173`.

### 3. Run Tests
```powershell
cd "eventhorizon-twin-ai\backend"
.\.venv\Scripts\python.exe -m pytest -v
```

### 4. Stop Both Servers (Windows)
```powershell
Get-NetTCPConnection -LocalPort 8000,5173 -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

## Documentation
- [Architecture](docs/architecture.md)
- [Integrated Workflow](docs/workflow.md)
- [Data Flow & Provenance](docs/data-flow.md)
- [Setup & PostgreSQL/PostGIS Guide](docs/setup.md)
- [Scientific & Technical Limitations](docs/limitations.md)
