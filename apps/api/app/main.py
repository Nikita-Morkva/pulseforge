"""FastAPI application entrypoint, lifespan management, and error handlers."""

from collections.abc import AsyncGenerator, Awaitable, Callable
from contextlib import asynccontextmanager
from datetime import datetime, timezone
import time
import uuid

from fastapi import Depends, FastAPI, HTTPException, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, PlainTextResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.errors import AppError
from app.api.v1.router import api_v1_router
from app.api.ws import router as ws_router
from app.config import settings
from app.database import Base, async_session_factory, engine, get_db
from app.models.alert import AlertEvent
from app.models.source import DataSource, MetricPoint
from app.services.collector import collector
from app.services.seed import seed_demo_data
from app.services.ws_manager import ws_manager


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    """Initialize DB tables, seed demo data, and manage background collector."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with async_session_factory() as session:
        await seed_demo_data(session)

    if settings.ENABLE_COLLECTOR:
        collector.start()

    try:
        yield
    finally:
        await collector.stop()
        await engine.dispose()


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def observability_middleware(
    request: Request,
    call_next: Callable[[Request], Awaitable[Response]],
) -> Response:
    """Attach X-Request-ID and X-Process-Time-Ms headers to every HTTP response."""
    request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    start = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = (time.perf_counter() - start) * 1000.0
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Process-Time-Ms"] = f"{elapsed_ms:.2f}"
    return response


@app.exception_handler(AppError)
async def app_error_handler(_request: Request, exc: AppError) -> JSONResponse:
    """Return standard PulseForge ErrorEnvelope for AppError."""
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "detail": str(exc.detail),
            "code": exc.code,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    )


@app.exception_handler(HTTPException)
async def http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
    """Return standard PulseForge ErrorEnvelope for generic HTTPException."""
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "detail": str(exc.detail),
            "code": f"HTTP_{exc.status_code}",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    )


@app.get("/health", tags=["health"])
async def health_check() -> dict[str, str]:
    """Liveness healthcheck endpoint."""
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "version": settings.APP_VERSION,
    }


@app.get("/metrics", tags=["observability"], response_class=PlainTextResponse)
async def prometheus_metrics(db: AsyncSession = Depends(get_db)) -> PlainTextResponse:
    """Expose Prometheus/OpenMetrics plain-text telemetry counters."""
    sources_total = await db.scalar(select(func.count(DataSource.id))) or 0
    points_total = await db.scalar(select(func.count(MetricPoint.id))) or 0
    alerts_total = await db.scalar(select(func.count(AlertEvent.id))) or 0
    ws_active = ws_manager.active_connections_count()

    lines = [
        "# HELP pulseforge_sources_total Total number of registered data sources.",
        "# TYPE pulseforge_sources_total gauge",
        f"pulseforge_sources_total {sources_total}",
        "# HELP pulseforge_metric_points_total Total number of stored metric points.",
        "# TYPE pulseforge_metric_points_total counter",
        f"pulseforge_metric_points_total {points_total}",
        "# HELP pulseforge_alert_events_total Total number of recorded alert events.",
        "# TYPE pulseforge_alert_events_total counter",
        f"pulseforge_alert_events_total {alerts_total}",
        "# HELP pulseforge_ws_connections_active Current number of active WebSocket connections.",
        "# TYPE pulseforge_ws_connections_active gauge",
        f"pulseforge_ws_connections_active {ws_active}",
        "",
    ]
    return PlainTextResponse(
        content="\n".join(lines),
        media_type="text/plain; version=0.0.4; charset=utf-8",
    )


app.include_router(api_v1_router)
app.include_router(ws_router)
