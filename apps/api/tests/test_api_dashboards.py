"""Integration tests for Dashboards and Widgets REST endpoints."""

import uuid

from httpx import AsyncClient


async def test_health_and_seeded_dashboard(client: AsyncClient) -> None:
    """Verify /health and seeded Mission Control dashboard with all 6 widget types."""
    health_resp = await client.get("/health")
    assert health_resp.status_code == 200
    assert health_resp.json()["status"] == "ok"

    list_resp = await client.get("/api/v1/dashboards")
    assert list_resp.status_code == 200
    dashboards = list_resp.json()
    assert len(dashboards) == 1
    assert dashboards[0]["name"] == "Mission Control"
    assert dashboards[0]["widget_count"] == 6

    dash_id = dashboards[0]["id"]
    detail_resp = await client.get(f"/api/v1/dashboards/{dash_id}")
    assert detail_resp.status_code == 200
    widget_types = {w["widget_type"] for w in detail_resp.json()["widgets"]}
    assert widget_types == {
        "timeseries",
        "kpi_gauge",
        "bar_distribution",
        "topology_graph",
        "alert_feed",
        "sla_summary",
    }


async def test_dashboard_crud_and_404_envelope(client: AsyncClient) -> None:
    """Create, update, delete dashboard and verify standard ErrorEnvelope on 404."""
    create_resp = await client.post(
        "/api/v1/dashboards",
        json={
            "name": "Edge Cluster",
            "description": "Edge POP telemetry",
            "theme": "cyber-amber",
            "is_default": False,
        },
    )
    assert create_resp.status_code == 201
    dash_id = create_resp.json()["id"]

    patch_resp = await client.patch(
        f"/api/v1/dashboards/{dash_id}",
        json={"name": "Edge Cluster v2"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["name"] == "Edge Cluster v2"

    del_resp = await client.delete(f"/api/v1/dashboards/{dash_id}")
    assert del_resp.status_code == 204

    missing_resp = await client.get(f"/api/v1/dashboards/{dash_id}")
    assert missing_resp.status_code == 404
    body = missing_resp.json()
    assert body["code"] == "DASHBOARD_NOT_FOUND"
    assert "timestamp" in body


async def test_widget_crud_and_batch_layout(client: AsyncClient) -> None:
    """Create widget, atomically update batch-layout, and delete widget."""
    dashboards = (await client.get("/api/v1/dashboards")).json()
    dash_id = dashboards[0]["id"]
    widgets = (await client.get(f"/api/v1/dashboards/{dash_id}")).json()["widgets"]

    new_widget = await client.post(
        "/api/v1/widgets",
        json={
            "dashboard_id": dash_id,
            "title": "Custom RPS",
            "widget_type": "timeseries",
            "layout": {"x": 0, "y": 11, "w": 6, "h": 3},
            "config": {"metric_name": "rps"},
        },
    )
    assert new_widget.status_code == 201
    w_id = new_widget.json()["id"]

    batch_resp = await client.patch(
        "/api/v1/widgets/batch-layout",
        json={
            "dashboard_id": dash_id,
            "items": [
                {"id": widgets[0]["id"], "x": 0, "y": 0, "w": 6, "h": 5},
                {"id": w_id, "x": 6, "y": 0, "w": 6, "h": 5},
            ],
        },
    )
    assert batch_resp.status_code == 200
    updated_map = {w["id"]: w["layout"] for w in batch_resp.json()}
    assert updated_map[w_id]["x"] == 6
    assert updated_map[w_id]["h"] == 5

    del_resp = await client.delete(f"/api/v1/widgets/{w_id}")
    assert del_resp.status_code == 204

    missing_resp = await client.delete(f"/api/v1/widgets/{uuid.uuid4()}")
    assert missing_resp.status_code == 404
