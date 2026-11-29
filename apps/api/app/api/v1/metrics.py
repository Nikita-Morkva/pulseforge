"""Metrics query and synthetic spike injection endpoints (/api/v1/metrics)."""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.errors import AppError
from app.database import get_db
from app.models.source import DataSource, MetricPoint
from app.schemas.metrics import (
    ForecastPoint,
    InjectSpikeRequest,
    InjectSpikeResponse,
    MetricIngestRequest,
    MetricIngestResponse,
    MetricQueryPoint,
    MetricQueryRequest,
    MetricQueryResponse,
    MetricQuerySummary,
)
from app.services.collector import compute_system_health, record_metric_and_evaluate
from app.services.math_engine import (
    compute_ema,
    compute_forecast,
    compute_percentiles,
    compute_sla,
    compute_z_scores,
)
from app.services.ws_manager import ws_manager

router = APIRouter(prefix="/metrics", tags=["metrics"])
ingest_router = APIRouter(tags=["metrics"])

TIME_RANGE_MAP = {
    "5m": timedelta(minutes=5),
    "15m": timedelta(minutes=15),
    "1h": timedelta(hours=1),
    "6h": timedelta(hours=6),
    "24h": timedelta(hours=24),
}


@router.post("/query", response_model=MetricQueryResponse)
async def query_metrics(
    payload: MetricQueryRequest,
    db: AsyncSession = Depends(get_db),
) -> MetricQueryResponse:
    """Query time-series telemetry and evaluate EMA, Z-score, percentiles, and SLA."""
    source = await db.get(DataSource, payload.source_id)
    if source is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "Data source not found", "SOURCE_NOT_FOUND")

    cutoff = datetime.now(timezone.utc) - TIME_RANGE_MAP[payload.time_range]
    stmt = (
        select(MetricPoint)
        .where(
            MetricPoint.source_id == payload.source_id,
            MetricPoint.metric_name == payload.metric_name,
            MetricPoint.timestamp >= cutoff,
        )
        .order_by(MetricPoint.timestamp.asc(), MetricPoint.id.asc())
    )
    rows = list((await db.scalars(stmt)).all())
    values = [r.value for r in rows]

    ema_vals = compute_ema(values, period=payload.math_transform.ema_period)
    z_vals, anomaly_flags, _ = compute_z_scores(
        values,
        window=payload.math_transform.z_window,
        threshold=payload.math_transform.z_threshold,
    )
    pcts = compute_percentiles(values)
    sla = compute_sla([(r.is_up, r.status_code) for r in rows])

    points = [
        MetricQueryPoint(
            timestamp=row.timestamp,
            value=round(row.value, 4),
            ema=round(ema_vals[idx], 4),
            z_score=round(z_vals[idx], 4),
            is_anomaly=anomaly_flags[idx],
            is_up=row.is_up,
        )
        for idx, row in enumerate(rows)
    ]

    summary = MetricQuerySummary(
        latest_value=points[-1].value if points else 0.0,
        latest_ema=points[-1].ema if points else 0.0,
        latest_z_score=points[-1].z_score if points else 0.0,
        p50=pcts["p50"],
        p95=pcts["p95"],
        p99=pcts["p99"],
        sla_percent=sla,
        anomaly_count=sum(1 for flag in anomaly_flags if flag),
    )
    forecast_raw = compute_forecast(
        values,
        [row.timestamp for row in rows],
        steps=payload.forecast_steps,
    )

    return MetricQueryResponse(
        source_id=payload.source_id,
        metric_name=payload.metric_name,
        summary=summary,
        points=points,
        forecast=[ForecastPoint(**fp) for fp in forecast_raw],
    )


@router.post("/inject-spike", response_model=InjectSpikeResponse, status_code=status.HTTP_201_CREATED)
async def inject_spike(
    payload: InjectSpikeRequest,
    db: AsyncSession = Depends(get_db),
) -> InjectSpikeResponse:
    """Inject synthetic anomaly spike points, evaluate alerts, and broadcast live."""
    source = await db.get(DataSource, payload.source_id)
    if source is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "Data source not found", "SOURCE_NOT_FOUND")

    recent_stmt = (
        select(MetricPoint.value)
        .where(
            MetricPoint.source_id == payload.source_id,
            MetricPoint.metric_name == payload.metric_name,
        )
        .order_by(desc(MetricPoint.timestamp), desc(MetricPoint.id))
        .limit(20)
    )
    recent_vals = list((await db.scalars(recent_stmt)).all())
    baseline = sum(recent_vals) / len(recent_vals) if recent_vals else 100.0

    peak_value = 0.0
    total_alerts = 0
    now = datetime.now(timezone.utc)

    for idx in range(payload.duration_points):
        factor = payload.magnitude_multiplier * (1.0 + 0.05 * idx)
        spike_val = round(baseline * factor, 2)
        peak_value = max(peak_value, spike_val)
        _, events = await record_metric_and_evaluate(
            session=db,
            source=source,
            metric_name=payload.metric_name,
            value=spike_val,
            is_up=True,
            status_code=200 if source.source_type != "simulated_host" else None,
            timestamp=now + timedelta(milliseconds=idx * 100),
            broadcast=True,
        )
        total_alerts += len(events)

    await db.commit()

    for dash_id in ws_manager.active_dashboard_ids():
        health_payload = await compute_system_health(
            db, z_threshold=ws_manager.get_z_threshold(dash_id)
        )
        await ws_manager.broadcast_dashboard(dash_id, health_payload)

    return InjectSpikeResponse(
        injected_points=payload.duration_points,
        peak_value=peak_value,
        triggered_alerts=total_alerts,
        message="Synthetic spike injected and broadcast to live subscribers",
    )


@ingest_router.post("/ingest", response_model=MetricIngestResponse, status_code=status.HTTP_201_CREATED)
async def ingest_metric(
    payload: MetricIngestRequest,
    db: AsyncSession = Depends(get_db),
) -> MetricIngestResponse:
    """Ingest an external push metric point, evaluate alerts, and broadcast live."""
    source = await db.get(DataSource, payload.source_id)
    if source is None:
        raise AppError(status.HTTP_404_NOT_FOUND, "Data source not found", "SOURCE_NOT_FOUND")

    point, events = await record_metric_and_evaluate(
        session=db,
        source=source,
        metric_name=payload.metric_name,
        value=payload.value,
        is_up=payload.is_up,
        status_code=200 if payload.is_up else 500,
        broadcast=True,
    )
    await db.commit()

    for dash_id in ws_manager.active_dashboard_ids():
        health_payload = await compute_system_health(
            db, z_threshold=ws_manager.get_z_threshold(dash_id)
        )
        await ws_manager.broadcast_dashboard(dash_id, health_payload)

    return MetricIngestResponse(
        point_id=point.id,
        source_id=source.id,
        metric_name=point.metric_name,
        value=point.value,
        is_up=point.is_up,
        timestamp=point.timestamp,
        triggered_alerts=len(events),
    )
