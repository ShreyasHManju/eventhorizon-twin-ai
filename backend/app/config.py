"""Configuration settings for EventHorizon Twin AI backend."""
from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent
DATASETS_DIR = BASE_DIR / "datasets"
SAVED_MODELS_DIR = BASE_DIR / "saved_models"
CACHE_DIR = BASE_DIR / "cache"


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env."""

    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "EventHorizon Twin AI"
    APP_TAGLINE: str = "Predict the Future. Simulate the Impact. Protect Lives."
    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    HOST: str = "127.0.0.1"
    PORT: int = 8000

    # Database (PostgreSQL+PostGIS in production, SQLite fallback in local dev)
    DATABASE_URL: str = f"sqlite:///{(BASE_DIR / 'eventhorizon_local.db').as_posix()}"

    # CORS
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173"

    # Real-time refresh settings
    DEFAULT_REFRESH_INTERVAL_SECONDS: int = 60
    DEFAULT_CITY: str = "Bengaluru"

    # External APIs (Free public defaults; optional keys for Copernicus/NASA)
    OPEN_METEO_URL: str = "https://api.open-meteo.com/v1/forecast"
    OPEN_METEO_ARCHIVE_URL: str = "https://archive-api.open-meteo.com/v1/archive"
    OPEN_ELEVATION_URL: str = "https://api.open-elevation.com/api/v1/lookup"
    OVERPASS_URL: str = "https://overpass-api.de/api/interpreter"
    STAC_SEARCH_URL: str = "https://earth-search.aws.element84.com/v1/search"
    NASA_CMR_URL: str = "https://cmr.earthdata.nasa.gov/search/granules.json"

    COPERNICUS_CLIENT_ID: str = ""
    COPERNICUS_CLIENT_SECRET: str = ""
    COPERNICUS_USERNAME: str = ""
    COPERNICUS_PASSWORD: str = ""
    NASA_EARTHDATA_TOKEN: str = ""

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def is_postgres(self) -> bool:
        return self.DATABASE_URL.startswith("postgresql")


@lru_cache
def get_settings() -> Settings:
    DATASETS_DIR.mkdir(parents=True, exist_ok=True)
    SAVED_MODELS_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    return Settings()
