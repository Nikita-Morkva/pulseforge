"""Integration tests for /ws/live/{dashboard_id} WebSocket hub."""

import uuid

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect


def test_websocket_live_handshake_and_what_if(sync_client: TestClient) -> None:
    """Connect to WS, receive health_update, send set_z_threshold and ping."""
    dashboards = sync_client.get("/api/v1/dashboards").json()
    dash_id = dashboards[0]["id"]

    with sync_client.websocket_connect(f"/ws/live/{dash_id}") as ws:
        initial = ws.receive_json()
        assert initial["event"] == "health_update"
        assert 0.0 <= initial["health_index"] <= 100.0

        ws.send_json({"action": "set_z_threshold", "z_threshold": 1.8})
        updated = ws.receive_json()
        assert updated["event"] == "health_update"

        ws.send_json({"action": "ping"})
        pong = ws.receive_json()
        assert pong["event"] == "pong"


def test_websocket_rejects_unknown_dashboard(sync_client: TestClient) -> None:
    """Unknown dashboard_id closes connection with 1008 Policy Violation."""
    with pytest.raises(WebSocketDisconnect) as exc_info:
        with sync_client.websocket_connect(f"/ws/live/{uuid.uuid4()}"):
            pass
    assert exc_info.value.code == 1008
