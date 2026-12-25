# Integrated End-to-End Workflow

1. **Real Environmental Data Ingestion**: `WeatherService` polls Open-Meteo (or labels cached/demo fallback explicitly if offline) while `OSMService` loads Bengaluru geographical features.
2. **Data Processing & Feature Engineering**: `preprocessing.py` and `feature_engineering.py` clean inputs and compute antecedent rainfall, runoff potential, and drainage deficits.
3. **EventHorizon AI Prediction**: `EventHorizonPredictor` loads the persisted XGBoost booster (`saved_models/eventhorizon_xgb_bundle.joblib`) and scores micro-zones (`0–100`, `LOW`/`MEDIUM`/`HIGH`).
4. **Explainable Risk Assessment**: `risk_assessment.py` merges ML scores with terrain elevation, drainage capacity, and OSM building/road density.
5. **Twin AI 3D Digital Twin**: `city_model.py` and `flood_simulation.py` generate 3D flood cells and identify potentially impacted buildings and roads.
6. **Satellite Imagery & Change Detection**: `scene_search.py` retrieves Copernicus STAC & NASA CMR scene metadata with exact capture dates; `change_detection.py` separates permanent water from estimated new inundation.
7. **Automatic Map & Dashboard Updates**: FastAPI WebSocket (`/ws/updates`) and configurable interval polling push synchronized state to CesiumJS, Three.js, and Recharts widgets.
8. **A* Emergency Route Planning**: `route_planner.py` + `astar.py` compute hazard-avoiding primary and alternative routes across OSM road corridors.
9. **Centralized Dashboard & Alerts**: `alert_manager.py` persists and surfaces high-risk notifications across the 10-page command center.
