"""Live telemetry WebSocket endpoint (/ws/live/{dashboard_id})."""

import uuid

from fastapi import APIRouter, WebSocket, WebSocketDisconnect, status

from app.database import async_session_factory
from app.models.dashboard import Dashboard
from app.services.collector import compute_system_health
from app.services.ws_manager import ws_manager

router = APIRouter(tags=["websocket"])


@router.websocket("/ws/live/{dashboard_id}")
async def websocket_live(websocket: WebSocket, dashboard_id: str) -> None:
    """Stream live metric_tick, alert_triggered, and health_update frames."""
    try:
        dash_uuid = uuid.UUID(dashboard_id)
    except ValueError:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    async with async_session_factory() as session:
        dashboard = await session.get(Dashboard, dash_uuid)
        if dashboard is None:
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            return

        await ws_manager.connect(dash_uuid, websocket)
        health_snapshot = await compute_system_health(
            session, z_threshold=ws_manager.get_z_threshold(dash_uuid)
        )
        await ws_manager.send_personal(websocket, health_snapshot)

    try:
        while True:
            data = await websocket.receive_json()
            action = data.get("action") or data.get("type")
            if action == "set_z_threshold" and "z_threshold" in data:
                new_thresh = ws_manager.set_z_threshold(dash_uuid, float(data["z_threshold"]))
                async with async_session_factory() as session:
                    health_snapshot = await compute_system_health(session, z_threshold=new_thresh)
                await ws_manager.send_personal(websocket, health_snapshot)
            elif action == "ping":
                await ws_manager.send_personal(
                    websocket, {"event": "pong", "timestamp": ws_manager.utc_iso()}
                )
    except WebSocketDisconnect:
        ws_manager.disconnect(dash_uuid, websocket)
    except Exception:
        ws_manager.disconnect(dash_uuid, websocket)
