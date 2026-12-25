"""Tracks real-time health, endpoints, auth requirements, and timestamps for all external sources."""
from datetime import datetime, timezone
from typing import Any, Dict, List


class DataSourceRegistry:
    """Central source-provenance registry exposed to the dashboard Data-Source Info Panel."""

    def __init__(self) -> None:
        self.sources: Dict[str, Dict[str, Any]] = {
            "open_meteo_weather": {
                "name": "Open-Meteo Forecast API",
                "category": "Weather & Precipitation",
                "url": "https://api.open-meteo.com/v1/forecast",
                "auth_required": False,
                "refresh_interval_s": 120,
                "status": "INITIALIZING",
                "last_success_at": None,
                "last_error": None,
            },
            "open_meteo_glofas": {
                "name": "Open-Meteo GloFAS Flood API",
                "category": "River Discharge (m³/s)",
                "url": "https://flood-api.open-meteo.com/v1/flood",
                "auth_required": False,
                "refresh_interval_s": 600,
                "status": "INITIALIZING",
                "last_success_at": None,
                "last_error": None,
            },
            "open_meteo_elevation": {
                "name": "Open-Meteo Copernicus DEM (GLO-90)",
                "category": "Terrain & Elevation",
                "url": "https://api.open-meteo.com/v1/elevation",
                "auth_required": False,
                "refresh_interval_s": 3600,
                "status": "INITIALIZING",
                "last_success_at": None,
                "last_error": None,
            },
            "nasa_cmr_gpm": {
                "name": "NASA Earthdata CMR (GPM IMERG & MODIS)",
                "category": "Rainfall & Satellite Granules",
                "url": "https://cmr.earthdata.nasa.gov/search/granules.json",
                "auth_required": False,
                "auth_note": "Metadata public; raw HDF5 download requires NASA_EARTHDATA_TOKEN.",
                "refresh_interval_s": 1800,
                "status": "INITIALIZING",
                "last_success_at": None,
                "last_error": None,
            },
            "element84_stac": {
                "name": "Copernicus / Element84 Earth Search STAC",
                "category": "Sentinel-1 SAR & Sentinel-2 Optical",
                "url": "https://earth-search.aws.element84.com/v1/search",
                "auth_required": False,
                "refresh_interval_s": 1800,
                "status": "INITIALIZING",
                "last_success_at": None,
                "last_error": None,
            },
            "osm_overpass": {
                "name": "OpenStreetMap API v0.6 + Nominatim",
                "category": "Buildings, Roads, Lakes, Hospitals & Shelters",
                "url": "https://api.openstreetmap.org/api/0.6/map",
                "auth_required": False,
                "refresh_interval_s": 3600,
                "status": "INITIALIZING",
                "last_success_at": None,
                "last_error": None,
            },
            "osrm_routing": {
                "name": "OSRM Public Driving Router",
                "category": "Real Road Network Routing",
                "url": "https://router.project-osrm.org/route/v1/driving",
                "auth_required": False,
                "refresh_interval_s": 300,
                "status": "READY",
                "last_success_at": None,
                "last_error": None,
            },
            "osm_nominatim": {
                "name": "OpenStreetMap Nominatim",
                "category": "Address Geocoding",
                "url": "https://nominatim.openstreetmap.org/search",
                "auth_required": False,
                "refresh_interval_s": 300,
                "status": "READY",
                "last_success_at": None,
                "last_error": None,
            },
            "local_river_gauges": {
                "name": "Official Urban Lake/River Gauge Telemetry",
                "category": "Water Level Height (m)",
                "url": "N/A (No public Bengaluru municipal gauge API)",
                "auth_required": True,
                "refresh_interval_s": 0,
                "status": "CREDENTIALS / API UNAVAILABLE",
                "last_success_at": None,
                "last_error": "Official municipal sensor height telemetry is not publicly exposed; GloFAS m³/s discharge is used instead.",
            },
        }

    def mark_result(self, key: str, data_status: str, error: str | None = None) -> None:
        if key not in self.sources:
            return
        now = datetime.now(timezone.utc).isoformat()
        if data_status in ("LIVE DATA", "HISTORICAL DATA", "LIVE METADATA"):
            self.sources[key]["status"] = data_status
            self.sources[key]["last_success_at"] = now
            self.sources[key]["last_error"] = None
        else:
            self.sources[key]["status"] = data_status
            self.sources[key]["last_error"] = error

    def list_sources(self) -> List[Dict[str, Any]]:
        return list(self.sources.values())


source_registry = DataSourceRegistry()
