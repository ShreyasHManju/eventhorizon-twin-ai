# Data Flow & Status Provenance

Every telemetry payload in EventHorizon Twin AI carries explicit provenance (`data_source` and `data_status`):

- **LIVE DATA**: Returned when Open-Meteo Forecast API, Overpass OSM API, or Open-Elevation responds in real time.
- **HISTORICAL DATA**: Returned for Open-Meteo Archive reanalysis series, cached API snapshots when live endpoints are temporarily unreachable, and archived Copernicus Sentinel / NASA CMR satellite acquisitions (satellite scenes are never presented as live video).
- **DEMO DATA**: Returned with explicit fallback labels and UI indicators when external networks are offline or optional credentials are absent.

## Backend → Frontend Synchronization
1. `GET /api/dashboard/overview` returns unified weather, ML prediction, risk assessment, 3D Digital Twin snapshot, satellite preview, A* route preview, and alerts.
2. Adjusting the **Flood Simulation** slider on the 3D map triggers a debounced backend recalculation (`rainfall_override_mm`) so EventHorizon risk zones, Twin AI flood cells, and exposed building/road counts stay synchronized.
3. Background `auto_refresh_loop` broadcasts `telemetry_update` frames over `ws://127.0.0.1:8000/ws/updates`.
