"""Integration tests for Sources, Metrics Query, Spike Injection, Alerts, and Reports."""

from httpx import AsyncClient


async def test_sources_and_metrics_query_and_spike(client: AsyncClient) -> None:
    """Verify seeded sources, metric query math summary, and spike injection."""
    sources = (await client.get("/api/v1/sources")).json()
    assert len(sources) == 3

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
