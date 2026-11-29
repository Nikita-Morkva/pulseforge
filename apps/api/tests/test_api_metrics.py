"""Integration tests for Sources, Metrics Query, Spike Injection, Ingest, Observability, and Reports."""

import uuid

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models.source import DataSource
from app.services.collector import probe_source_once


async def test_sources_and_metrics_query_and_spike(client: AsyncClient) -> None:
    """Verify seeded sources, metric query math summary, and spike injection."""
    sources = (await client.get("/api/v1/sources")).json()
    assert len(sources) == 4

    api_source = next(s for s in sources if s["name"] == "API Gateway Simulator")
    source_id = api_source["id"]

    query_resp = await client.post(
        "/api/v1/metrics/query",
        json={
            "source_id": source_id,
            "metric_name": "http_latency_ms",
            "time_range": "1h",
            "math_transform": {"type": "ema_zscore", "ema_period": 10, "z_threshold": 2.5},
        },
    )
    assert query_resp.status_code == 200
    data = query_resp.json()
    assert len(data["points"]) >= 40
    assert len(data["forecast"]) == 6
    assert data["forecast"][0]["lower"] <= data["forecast"][0]["value"] <= data["forecast"][0]["upper"]
    assert data["summary"]["p95"] >= data["summary"]["p50"]
    assert data["summary"]["sla_percent"] == 100.0

    spike_resp = await client.post(
        "/api/v1/metrics/inject-spike",
        json={
            "source_id": source_id,
            "metric_name": "http_latency_ms",
            "magnitude_multiplier": 4.0,
            "duration_points": 3,
        },
    )
    assert spike_resp.status_code == 201
    spike_data = spike_resp.json()
    assert spike_data["injected_points"] == 3
    assert spike_data["triggered_alerts"] >= 1

    events_resp = await client.get("/api/v1/alerts/events?acknowledged=false")
    assert events_resp.status_code == 200
    events = events_resp.json()
    assert len(events) >= 1

    ack_resp = await client.post(f"/api/v1/alerts/events/{events[0]['id']}/acknowledge")
    assert ack_resp.status_code == 200
    assert ack_resp.json()["acknowledged"] is True


async def test_report_exports_json_csv_pdf(client: AsyncClient) -> None:
    """Verify /api/v1/reports/export generates valid JSON, CSV, and PDF payloads."""
    dash_id = (await client.get("/api/v1/dashboards")).json()[0]["id"]

    json_resp = await client.get(f"/api/v1/reports/export?dashboard_id={dash_id}&format=json")
    assert json_resp.status_code == 200
    assert json_resp.headers["content-type"].startswith("application/json")
    assert "health" in json_resp.json()

    csv_resp = await client.get(f"/api/v1/reports/export?dashboard_id={dash_id}&format=csv")
    assert csv_resp.status_code == 200
    assert csv_resp.headers["content-type"].startswith("text/csv")
    assert "PulseForge Audit Report" in csv_resp.text

    pdf_resp = await client.get(f"/api/v1/reports/export?dashboard_id={dash_id}&format=pdf")
    assert pdf_resp.status_code == 200
    assert pdf_resp.headers["content-type"].startswith("application/pdf")
    assert pdf_resp.content.startswith(b"%PDF")


async def test_external_ingest_endpoint(client: AsyncClient) -> None:
    """Verify POST /api/v1/ingest persists points, evaluates alerts, and handles missing sources."""
    sources = (await client.get("/api/v1/sources")).json()
    api_source = next(s for s in sources if s["name"] == "API Gateway Simulator")
    source_id = api_source["id"]

    ingest_resp = await client.post(
        "/api/v1/ingest",
        json={
            "source_id": source_id,
            "metric_name": "http_latency_ms",
            "value": 450.5,
            "is_up": True,
        },
    )
    assert ingest_resp.status_code == 201
    body = ingest_resp.json()
    assert body["source_id"] == source_id
    assert body["metric_name"] == "http_latency_ms"
    assert body["value"] == 450.5
    assert body["is_up"] is True
    assert body["triggered_alerts"] >= 1

    query_resp = await client.post(
        "/api/v1/metrics/query",
        json={
            "source_id": source_id,
            "metric_name": "http_latency_ms",
            "time_range": "5m",
        },
    )
    assert query_resp.status_code == 200
    assert query_resp.json()["points"][-1]["value"] == 450.5

    missing_resp = await client.post(
        "/api/v1/ingest",
        json={
            "source_id": str(uuid.uuid4()),
            "metric_name": "http_latency_ms",
            "value": 42.0,
        },
    )
    assert missing_resp.status_code == 404


async def test_observability_headers_and_prometheus_metrics(client: AsyncClient) -> None:
    """Verify X-Request-ID, X-Process-Time-Ms headers and GET /metrics exposition."""
    resp = await client.get("/health")
    assert resp.status_code == 200
    assert "x-request-id" in resp.headers
    uuid.UUID(resp.headers["x-request-id"])
    assert "x-process-time-ms" in resp.headers
    assert float(resp.headers["x-process-time-ms"]) >= 0.0

    custom_id = "req-trace-12345"
    echo_resp = await client.get("/health", headers={"X-Request-ID": custom_id})
    assert echo_resp.headers["x-request-id"] == custom_id

    metrics_resp = await client.get("/metrics")
    assert metrics_resp.status_code == 200
    assert metrics_resp.headers["content-type"].startswith("text/plain")
    text = metrics_resp.text
    for metric_name in (
        "pulseforge_sources_total",
        "pulseforge_metric_points_total",
        "pulseforge_alert_events_total",
        "pulseforge_ws_connections_active",
    ):
        assert metric_name in text


async def test_local_host_telemetry_collection(
    client: AsyncClient,
    test_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """Verify seeded local_host source and psutil collection via probe_source_once."""
    sources = (await client.get("/api/v1/sources")).json()
    host_src = next(s for s in sources if s["name"] == "PulseForge Runtime Host")
    assert host_src["source_type"] == "local_host"
    assert host_src["scrape_interval_sec"] == 3

    async with test_session_factory() as session:
        src = await session.scalar(select(DataSource).where(DataSource.name == "PulseForge Runtime Host"))
        assert src is not None
        created = await probe_source_once(session, src)
        await session.commit()

    metric_names = {pt.metric_name for pt in created}
    assert metric_names == {"cpu_percent", "memory_percent", "disk_percent"}
    for pt in created:
        assert 0.0 <= pt.value <= 100.0
