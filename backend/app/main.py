"""FastAPI application entry point with independent background data collector & WebSocket sync."""
import asyncio
from contextlib import asynccontextmanager
from typing import Set
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router as api_router
from app.config import get_settings
from app.database.session import SessionLocal, init_db
from app.services.orchestrator import orchestrator

settings = get_settings()
connected_clients: Set[WebSocket] = set()


async def broadcast_update(payload: dict) -> None:
    stale = []
    for ws in list(connected_clients):
        try:
            await ws.send_json(payload)
        except Exception:
            stale.append(ws)
    for ws in stale:
        connected_clients.discard(ws)


async def background_data_collector_loop() -> None:
    """Collects verified telemetry on schedule independently of whether a browser is open."""
    # Perform initial warm collection immediately after startup
    await asyncio.sleep(1.5)
    while True:
        db = SessionLocal()
        try:
            if orchestrator.runtime_settings.get("auto_refresh_enabled", True):
                overview = await orchestrator.get_unified_overview(db=db, force_refresh=True)
                if connected_clients:
                    await broadcast_update({"event": "telemetry_update", "data": overview})
        except Exception:
            pass
        finally:
            db.close()

        interval = max(15, int(orchestrator.runtime_settings.get("refresh_interval_seconds", 120)))
        await asyncio.sleep(interval)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    orchestrator.predictor.ensure_loaded()
    task = asyncio.create_task(background_data_collector_loop())
    try:
        yield
    finally:
        task.cancel()


app = FastAPI(
    title=settings.APP_NAME,
    description=settings.APP_TAGLINE,
    version="1.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list + ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)


@app.websocket("/ws/updates")
async def websocket_updates(websocket: WebSocket):
    await websocket.accept()
    connected_clients.add(websocket)
    try:
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"event": "pong"})
    except WebSocketDisconnect:
        connected_clients.discard(websocket)
    except Exception:
        connected_clients.discard(websocket)
