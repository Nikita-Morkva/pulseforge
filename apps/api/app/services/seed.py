"""Database initialization and idempotent demo seed data."""

import math
import random
import uuid
from datetime import datetime, timedelta, timezone

import psutil
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.alert import AlertRule
from app.models.dashboard import Dashboard, Widget
from app.models.source import DataSource, MetricPoint


async def seed_demo_data(session: AsyncSession) -> None:
    """Seed the default Mission Control dashboard, sources, history, and alert rules."""
    existing_count = await session.scalar(select(func.count(Dashboard.id)))
    if existing_count and existing_count > 0:
        return

    now = datetime.now(timezone.utc)
    rng = random.Random(42)

    # 1. Three data sources: 2 simulators + 1 HTTP prober
    api_source = DataSource(
        id=uuid.uuid4(),
        name="API Gateway Simulator",
        source_type="simulated_service",
        endpoint_url=None,
        scrape_interval_sec=3,
        is_active=True,
        metadata_={"region": "eu-central-1", "tier": "critical", "metrics": ["http_latency_ms", "rps", "error_rate"]},
    )
    host_source = DataSource(
        id=uuid.uuid4(),
        name="Core Compute Node-01",
        source_type="simulated_host",
        endpoint_url=None,
        scrape_interval_sec=3,
        is_active=True,
        metadata_={"region": "eu-central-1", "tier": "compute", "metrics": ["cpu_percent", "memory_percent"]},
    )
    http_source = DataSource(
        id=uuid.uuid4(),
        name="External HTTP Health Probe",
        source_type="http_probe",
        endpoint_url="https://httpbin.org/status/200",
        scrape_interval_sec=10,
        is_active=True,
        metadata_={"region": "global-edge", "tier": "external"},
    )
    local_host_source = DataSource(
        id=uuid.uuid4(),
        name="PulseForge Runtime Host",
        source_type="local_host",
        endpoint_url=None,
        scrape_interval_sec=3,
        is_active=True,
        metadata_={"region": "local", "tier": "runtime", "metrics": ["cpu_percent", "memory_percent", "disk_percent"]},
    )
    session.add_all([api_source, host_source, http_source, local_host_source])
    await session.flush()

    # 2. Initial metric history (40 points per series over the last ~13 minutes)
    points: list[MetricPoint] = []
    for idx in range(40):
        ts = now - timedelta(seconds=(39 - idx) * 20)
        wave = math.sin(idx * 0.35)

        latency = round(max(35.0, 118.0 + 22.0 * wave + rng.gauss(0, 9.0)), 2)
        rps = round(max(50.0, 420.0 + 45.0 * math.cos(idx * 0.25) + rng.gauss(0, 15.0)), 2)
        err_rate = round(max(0.0, 0.35 + 0.15 * abs(wave) + rng.uniform(0, 0.2)), 3)
        cpu = round(min(98.0, max(5.0, 42.0 + 12.0 * wave + rng.gauss(0, 4.0))), 2)
        mem = round(min(98.0, max(15.0, 61.0 + 4.0 * math.sin(idx * 0.15) + rng.gauss(0, 1.5))), 2)
        probe_lat = round(max(40.0, 145.0 + 18.0 * wave + rng.gauss(0, 12.0)), 2)

        points.extend([
            MetricPoint(source_id=api_source.id, metric_name="http_latency_ms", value=latency, is_up=True, status_code=200, timestamp=ts),
            MetricPoint(source_id=api_source.id, metric_name="rps", value=rps, is_up=True, status_code=200, timestamp=ts),
            MetricPoint(source_id=api_source.id, metric_name="error_rate", value=err_rate, is_up=True, status_code=200, timestamp=ts),
            MetricPoint(source_id=host_source.id, metric_name="cpu_percent", value=cpu, is_up=True, status_code=None, timestamp=ts),
            MetricPoint(source_id=host_source.id, metric_name="memory_percent", value=mem, is_up=True, status_code=None, timestamp=ts),
            MetricPoint(source_id=http_source.id, metric_name="http_latency_ms", value=probe_lat, is_up=True, status_code=200, timestamp=ts),
        ])

    # Initial points for PulseForge Runtime Host
    host_cpu = round(float(psutil.cpu_percent(interval=None)), 2)
    host_mem = round(float(psutil.virtual_memory().percent), 2)
    host_disk = round(float(psutil.disk_usage("/").percent), 2)
    for offset_sec in (6, 3):
        host_ts = now - timedelta(seconds=offset_sec)
        points.extend([
            MetricPoint(source_id=local_host_source.id, metric_name="cpu_percent", value=host_cpu, is_up=True, status_code=None, timestamp=host_ts),
            MetricPoint(source_id=local_host_source.id, metric_name="memory_percent", value=host_mem, is_up=True, status_code=None, timestamp=host_ts),
            MetricPoint(source_id=local_host_source.id, metric_name="disk_percent", value=host_disk, is_up=True, status_code=None, timestamp=host_ts),
        ])
    session.add_all(points)

    # 3. Two alert rules
    rules = [
        AlertRule(
            id=uuid.uuid4(),
            source_id=api_source.id,
            name="High API Latency (> 300ms)",
            metric_name="http_latency_ms",
            condition_type="gt",
            threshold_value=300.0,
            severity="warning",
            is_enabled=True,
        ),
        AlertRule(
            id=uuid.uuid4(),
            source_id=api_source.id,
            name="Latency Z-Score Anomaly (> 2.5σ)",
            metric_name="http_latency_ms",
            condition_type="z_score_gt",
            threshold_value=2.5,
            severity="critical",
            is_enabled=True,
        ),
    ]
    session.add_all(rules)

    # 4. Default Mission Control dashboard with 6 widgets (all 6 widget types)
    dashboard = Dashboard(
        id=uuid.uuid4(),
        name="Mission Control",
        description="Core API latency, host saturation, topology, and SLA telemetry",
        theme="mission-control-dark",
        is_default=True,
    )
    session.add(dashboard)
    await session.flush()

    widgets = [
        Widget(
            dashboard_id=dashboard.id,
            title="API Gateway Latency (EMA + Z-Score)",
            widget_type="timeseries",
            layout={"x": 0, "y": 0, "w": 8, "h": 4, "minW": 4, "minH": 3},
            config={
                "source_id": str(api_source.id),
                "metric_name": "http_latency_ms",
                "time_range": "15m",
                "math_transform": {"type": "ema_zscore", "ema_period": 10, "z_threshold": 2.5, "show_percentiles": True},
                "unit": "ms",
                "thresholds": {"warning": 200, "critical": 500},
            },
        ),
        Widget(
            dashboard_id=dashboard.id,
            title="Core Host CPU Saturation",
            widget_type="kpi_gauge",
            layout={"x": 8, "y": 0, "w": 4, "h": 4, "minW": 3, "minH": 3},
            config={
                "source_id": str(host_source.id),
                "metric_name": "cpu_percent",
                "time_range": "15m",
                "math_transform": {"type": "ema", "ema_period": 10, "z_threshold": 2.5},
                "unit": "%",
                "thresholds": {"warning": 75, "critical": 90},
            },
        ),
        Widget(
            dashboard_id=dashboard.id,
            title="Latency Percentile Distribution",
            widget_type="bar_distribution",
            layout={"x": 0, "y": 4, "w": 4, "h": 4, "minW": 3, "minH": 3},
            config={
                "source_id": str(api_source.id),
                "metric_name": "http_latency_ms",
                "time_range": "15m",
                "math_transform": {"type": "raw", "ema_period": 10, "z_threshold": 2.5, "show_percentiles": True},
                "unit": "ms",
            },
        ),
        Widget(
            dashboard_id=dashboard.id,
            title="Service Mesh & Probes Topology",
            widget_type="topology_graph",
            layout={"x": 4, "y": 4, "w": 4, "h": 4, "minW": 3, "minH": 3},
            config={
                "source_id": str(http_source.id),
                "metric_name": "http_latency_ms",
                "time_range": "15m",
                "unit": "ms",
            },
        ),
        Widget(
            dashboard_id=dashboard.id,
            title="Live Anomaly & Alert Stream",
            widget_type="alert_feed",
            layout={"x": 8, "y": 4, "w": 4, "h": 4, "minW": 3, "minH": 3},
            config={
                "source_id": str(api_source.id),
                "metric_name": "http_latency_ms",
                "time_range": "15m",
            },
        ),
        Widget(
            dashboard_id=dashboard.id,
            title="SLA & Uptime Compliance",
            widget_type="sla_summary",
            layout={"x": 0, "y": 8, "w": 12, "h": 3, "minW": 4, "minH": 2},
            config={
                "source_id": str(api_source.id),
                "metric_name": "http_latency_ms",
                "time_range": "15m",
                "unit": "%",
            },
        ),
    ]
    session.add_all(widgets)
    await session.commit()
