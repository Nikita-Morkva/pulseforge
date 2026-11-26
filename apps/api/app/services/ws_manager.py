"""WebSocket connection manager and per-dashboard broadcast hub."""

import uuid
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

from fastapi import WebSocket

from app.config import settings


class ConnectionManager:
    """Manages active WebSocket clients grouped by dashboard_id."""

    def __init__(self) -> None:
        self._connections: dict[uuid.UUID, set[WebSocket]] = defaultdict(set)
        self._z_thresholds: dict[uuid.UUID, float] = {}

    def get_z_threshold(self, dashboard_id: uuid.UUID | None = None) -> float:
        """Return active What-If Z-score threshold for a dashboard or global default."""
        if dashboard_id is not None and dashboard_id in self._z_thresholds:
            return self._z_thresholds[dashboard_id]
        if self._z_thresholds:
            return next(iter(self._z_thresholds.values()))
        return settings.DEFAULT_Z_THRESHOLD

    def set_z_threshold(self, dashboard_id: uuid.UUID, threshold: float) -> float:
        """Clamp and store the interactive Z-score threshold in [1.5, 3.5]."""
        clamped = round(max(1.5, min(3.5, float(threshold))), 2)
        self._z_thresholds[dashboard_id] = clamped
        return clamped

    async def connect(self, dashboard_id: uuid.UUID, websocket: WebSocket) -> None:
        """Accept and register a WebSocket connection for a dashboard."""
        await websocket.accept()
        self._connections[dashboard_id].add(websocket)
        self._z_thresholds.setdefault(dashboard_id, settings.DEFAULT_Z_THRESHOLD)

    def disconnect(self, dashboard_id: uuid.UUID, websocket: WebSocket) -> None:
        """Remove a WebSocket connection from a dashboard group."""
        clients = self._connections.get(dashboard_id)
        if clients is not None:
            clients.discard(websocket)
            if not clients:
                self._connections.pop(dashboard_id, None)

    async def send_personal(self, websocket: WebSocket, payload: dict[str, Any]) -> None:
        """Send a JSON payload to a single WebSocket client."""
        await websocket.send_json(payload)

    async def broadcast_dashboard(self, dashboard_id: uuid.UUID, payload: dict[str, Any]) -> None:
        """Broadcast a JSON payload to all clients subscribed to a dashboard."""
        clients = list(self._connections.get(dashboard_id, ()))
        stale: list[WebSocket] = []
        for ws in clients:
            try:
                await ws.send_json(payload)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.disconnect(dashboard_id, ws)

    async def broadcast_all(self, payload: dict[str, Any]) -> None:
        """Broadcast a JSON payload to every connected dashboard client."""
        for dashboard_id in list(self._connections.keys()):
            await self.broadcast_dashboard(dashboard_id, payload)

    def active_dashboard_ids(self) -> list[uuid.UUID]:
        """Return dashboard IDs that currently have connected clients."""
        return list(self._connections.keys())

    def active_connections_count(self) -> int:
        """Return total number of active WebSocket connections across all dashboards."""
        return sum(len(clients) for clients in self._connections.values())

    @staticmethod
    def utc_iso() -> str:
        """Return current UTC ISO-8601 timestamp string."""
        return datetime.now(timezone.utc).isoformat()


ws_manager = ConnectionManager()
