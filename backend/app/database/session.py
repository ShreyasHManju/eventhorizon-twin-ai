"""Database engine, session management, and initialization."""
from typing import Dict, Generator
from sqlalchemy import create_engine, text
from sqlalchemy.orm import declarative_base, sessionmaker, Session

from app.config import get_settings

settings = get_settings()

connect_args = {"check_same_thread": False} if settings.DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(
    settings.DATABASE_URL,
    connect_args=connect_args,
    pool_pre_ping=True,
    future=True,
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
Base = declarative_base()


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped SQLAlchemy session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Create tables if they do not yet exist."""
    from app.models import db_models  # noqa: F401
    Base.metadata.create_all(bind=engine)


def get_db_status() -> Dict[str, str]:
    """Check DB health and report engine mode honestly."""
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        mode = "PostgreSQL + PostGIS" if settings.is_postgres else "SQLite (Local Dev Fallback)"
        return {"status": "Healthy", "engine": mode}
    except Exception as exc:
        return {"status": f"Error: {exc}", "engine": "Unavailable"}
