"""Background async telemetry collector, HTTP prober, and alert evaluator."""

import asyncio
import logging
import math
import random
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
import psutil
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import async_session_factory
from app.models.alert import AlertEvent, AlertRule
from app.models.source import DataSource, MetricPoint
from app.services.math_engine import (
    compute_ema,
    compute_health_index,
    compute_percentiles,
    compute_sla,
    compute_z_scores,
)
from app.services.ws_manager import ws_manager

logger = logging.getLogger(__name__)


def _simulate_metrics(source_type: str, step: float) -> list[tuple[str, float]]:
    """Generate realistic telemetry readings for simulated sources."""
    wave = math.sin(step * 0.25)
    if source_type == "simulated_service":
        return [
            ("http_latency_ms", round(max(30.0, 118.0 + 24.0 * wave + random.gauss(0, 10.0)), 2)),
            ("rps", round(max(40.0, 420.0 + 40.0 * math.cos(step * 0.2) + random.gauss(0, 14.0)), 2)),
            ("error_rate", round(max(0.0, 0.3 + 0.2 * abs(wave) + random.uniform(0, 0.2)), 3)),
        ]
    return [
        ("cpu_percent", round(min(99.0, max(5.0, 44.0 + 14.0 * wave + random.gauss(0, 4.5))), 2)),
        ("memory_percent", round(min(99.0, max(15.0, 62.0 + 4.0 * math.cos(step * 0.1) + random.gauss(0, 1.5))), 2)),
    ]


async def _evaluate_rules(
    session: AsyncSession,
    source_id: uuid.UUID,
    metric_name: str,
    value: float,
    z_score: float,
    is_up: bool,
    z_threshold: float,
) -> list[AlertEvent]:
    """Evaluate enabled alert rules for a newly recorded metric point."""
    stmt = select(AlertRule).where(
        AlertRule.source_id == source_id,
        AlertRule.metric_name == metric_name,
        AlertRule.is_enabled.is_(True),
    )
    rules = list((await session.scalars(stmt)).all())
    triggered: list[AlertEvent] = []

    for rule in rules:
        breached = False
        msg = ""
        if rule.condition_type == "gt" and value > rule.threshold_value:
            breached = True
            msg = f"{rule.name}: {metric_name}={value:.2f} > {rule.threshold_value:.2f}"
        elif rule.condition_type == "lt" and value < rule.threshold_value:
            breached = True
            msg = f"{rule.name}: {metric_name}={value:.2f} < {rule.threshold_value:.2f}"
        elif rule.condition_type == "z_score_gt":
            eff_thresh = min(rule.threshold_value, z_threshold) if z_threshold else rule.threshold_value
            if abs(z_score) > eff_thresh:
                breached = True
                msg = f"Z-Score anomaly detected on {metric_name} (z={z_score:.2f} > {eff_thresh:.2f})"
        elif rule.condition_type == "downtime" and not is_up:
            breached = True
            msg = f"Endpoint downtime detected on {metric_name}"

        if breached:
            event = AlertEvent(
                rule_id=rule.id,
                severity=rule.severity,
                message=msg,
                observed_value=value,
                acknowledged=False,
            )
            session.add(event)
            triggered.append(event)

    if triggered:
        await session.flush()
    return triggered


async def record_metric_and_evaluate(
    session: AsyncSession,
    source: DataSource,
    metric_name: str,
    value: float,
    is_up: bool = True,
    status_code: int | None = None,
    timestamp: datetime | None = None,
    broadcast: bool = True,
) -> tuple[MetricPoint, list[AlertEvent]]:
    """Persist a metric point, run math engine + alert rules, and broadcast WS events."""
    ts = timestamp or datetime.now(timezone.utc)
    point = MetricPoint(
        source_id=source.id,
        metric_name=metric_name,
        value=float(value),
        is_up=is_up,
        status_code=status_code,
        timestamp=ts,
    )
    session.add(point)
    await session.flush()

    recent_stmt = (
        select(MetricPoint)
        .where(MetricPoint.source_id == source.id, MetricPoint.metric_name == metric_name)
        .order_by(desc(MetricPoint.timestamp), desc(MetricPoint.id))
        .limit(60)
    )
    recent_points = list(reversed((await session.scalars(recent_stmt)).all()))
    values = [p.value for p in recent_points]
    z_threshold = ws_manager.get_z_threshold()

    ema_series = compute_ema(values, period=10)
    z_scores, anomalies, _ = compute_z_scores(values, window=30, threshold=z_threshold)
    percentiles = compute_percentiles(values)
    sla_percent = compute_sla([(p.is_up, p.status_code) for p in recent_points])

    latest_ema = ema_series[-1] if ema_series else float(value)
    latest_z = z_scores[-1] if z_scores else 0.0
    is_anomaly = anomalies[-1] if anomalies else False

    triggered_events = await _evaluate_rules(
        session=session,
        source_id=source.id,
        metric_name=metric_name,
        value=float(value),
        z_score=latest_z,
        is_up=is_up,
        z_threshold=z_threshold,
    )

    if broadcast and ws_manager.active_dashboard_ids():
        await ws_manager.broadcast_all({
            "event": "metric_tick",
            "timestamp": ts.isoformat(),
            "source_id": str(source.id),
            "metric_name": metric_name,
            "value": round(float(value), 4),
            "ema": round(latest_ema, 4),
            "z_score": round(latest_z, 4),
            "is_anomaly": is_anomaly,
            "z_threshold": z_threshold,
            "percentiles": percentiles,
            "sla_percent": sla_percent,
        })
        for event in triggered_events:
            await ws_manager.broadcast_all({
                "event": "alert_triggered",
                "timestamp": ts.isoformat(),
                "alert": {
                    "id": str(event.id),
                    "rule_id": str(event.rule_id),
                    "source_id": str(source.id),
                    "severity": event.severity,
                    "message": event.message,
                    "observed_value": event.observed_value,
                    "acknowledged": event.acknowledged,
                },
            })

    return point, triggered_events


async def compute_system_health(session: AsyncSession, z_threshold: float = 2.5) -> dict[str, Any]:
    """Compute composite System Health Index H snapshot from recent telemetry."""
    cutoff = datetime.now(timezone.utc) - timedelta(minutes=15)
    lat_points = list(
        (
            await session.scalars(
                select(MetricPoint)
                .where(MetricPoint.metric_name == "http_latency_ms", MetricPoint.timestamp >= cutoff)
                .order_by(MetricPoint.timestamp.asc())
            )
        ).all()
    )
    cpu_point = await session.scalar(
        select(MetricPoint)
        .where(MetricPoint.metric_name == "cpu_percent")
        .order_by(desc(MetricPoint.timestamp))
        .limit(1)
    )

    lat_values = [p.value for p in lat_points]
    sla = compute_sla([(p.is_up, p.status_code) for p in lat_points])
    pcts = compute_percentiles(lat_values)
    _, anomalies, _ = compute_z_scores(lat_values, window=30, threshold=z_threshold)
    anomaly_count = sum(1 for flag in anomalies if flag)
    cpu_util = cpu_point.value if cpu_point else 0.0

    health = compute_health_index(
        sla=sla,
        p95_ms=pcts["p95"],
        anomaly_count=anomaly_count,
        total_points=len(lat_values),
        resource_utilization=cpu_util,
    )
    return {
        "event": "health_update",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        **health,
    }


async def probe_source_once(session: AsyncSession, source: DataSource) -> list[MetricPoint]:
    """Execute one scrape/probe cycle for a DataSource."""
    created: list[MetricPoint] = []
    if source.source_type == "http_probe" and source.endpoint_url:
        start = time.perf_counter()
        is_up = False
        status_code: int | None = None
        try:
            async with httpx.AsyncClient(timeout=5.0, follow_redirects=True) as client:
                resp = await client.get(source.endpoint_url)
                status_code = resp.status_code
                is_up = 200 <= resp.status_code < 400
        except Exception:
            is_up = False
            status_code = None
        elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
        pt, _ = await record_metric_and_evaluate(
            session=session,
            source=source,
            metric_name="http_latency_ms",
            value=elapsed_ms,
            is_up=is_up,
            status_code=status_code,
        )
        created.append(pt)
    elif source.source_type == "local_host":
        readings = [
            ("cpu_percent", round(float(psutil.cpu_percent(interval=None)), 2)),
            ("memory_percent", round(float(psutil.virtual_memory().percent), 2)),
            ("disk_percent", round(float(psutil.disk_usage("/").percent), 2)),
        ]
        for metric_name, val in readings:
            pt, _ = await record_metric_and_evaluate(
                session=session,
                source=source,
                metric_name=metric_name,
                value=val,
                is_up=True,
                status_code=None,
            )
            created.append(pt)
    else:
        step = time.time() / 3.0
        for metric_name, val in _simulate_metrics(source.source_type, step):
            pt, _ = await record_metric_and_evaluate(
                session=session,
                source=source,
                metric_name=metric_name,
                value=val,
                is_up=True,
                status_code=200 if source.source_type == "simulated_service" else None,
            )
            created.append(pt)
    return created


class BackgroundCollector:
    """Async background loop polling active data sources on their configured intervals."""

    def __init__(self) -> None:
        self._task: asyncio.Task[None] | None = None
        self._stop_event = asyncio.Event()
        self._last_run: dict[uuid.UUID, float] = {}

    def start(self) -> None:
        """Start the background collector task if not already running."""
        if self._task is None or self._task.done():
            self._stop_event.clear()
            self._task = asyncio.create_task(self._run_loop())

    async def stop(self) -> None:
        """Gracefully cancel and await the background collector task."""
        self._stop_event.set()
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None

    async def _run_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                await self._tick()
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("Collector tick error: %s", exc)
            await asyncio.sleep(settings.COLLECTOR_TICK_SEC)

    async def _tick(self) -> None:
        now_mono = time.monotonic()
        async with async_session_factory() as session:
            sources = list(
                (await session.scalars(select(DataSource).where(DataSource.is_active.is_(True)))).all()
            )
            ran_any = False
            for src in sources:
                last = self._last_run.get(src.id, 0.0)
                if now_mono - last >= src.scrape_interval_sec:
                    self._last_run[src.id] = now_mono
                    await probe_source_once(session, src)
                    ran_any = True

            if ran_any:
                await session.commit()
                if ws_manager.active_dashboard_ids():
                    for dash_id in ws_manager.active_dashboard_ids():
                        health_payload = await compute_system_health(
                            session, z_threshold=ws_manager.get_z_threshold(dash_id)
                        )
                        await ws_manager.broadcast_dashboard(dash_id, health_payload)


collector = BackgroundCollector()
