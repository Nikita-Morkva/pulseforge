# 02 — REST API & WebSocket Contracts (`PulseForge`)

> **Status**: Approved Baseline  
> **Scope**: All `/api/v1/*` REST endpoints, request/response JSON payloads, error envelopes, and `/ws/live/{dashboard_id}` WebSocket event contracts.

---

## 1. Purpose & Scope

This specification defines the exact HTTP/REST and WebSocket interfaces between `apps/web` and `apps/api`. All REST endpoints are prefixed with `/api/v1` and validated via **Pydantic v2**.

### Standard Error Envelope
All `4xx` / `5xx` responses return:
```json
{
  "detail": "Dashboard not found",
  "code": "DASHBOARD_NOT_FOUND",
  "timestamp": "2026-11-25T15:20:00Z"
}
```

---

## 2. REST API Endpoints

### 2.1 Dashboards (`/api/v1/dashboards`)

| Method | Path | Description | Status |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/dashboards` | List all dashboards with widget counts | `200` |
| `POST` | `/api/v1/dashboards` | Create a new dashboard | `201` |
| `GET` | `/api/v1/dashboards/{id}` | Get dashboard with full `widgets[]` array | `200` |
| `PATCH` | `/api/v1/dashboards/{id}` | Update `name`, `description`, `theme`, `is_default` | `200` |
| `DELETE` | `/api/v1/dashboards/{id}` | Delete dashboard (cascades widgets) | `204` |

**`POST /api/v1/dashboards` Request:**
```json
{
  "name": "Production Mission Control",
  "description": "Core API latency, host saturation, and SLA telemetry",
  "theme": "mission-control-dark",
  "is_default": true
}
```

**`GET /api/v1/dashboards/{id}` Response (`200`):**
```json
{
  "id": "11111111-1111-1111-1111-111111111111",
  "name": "Production Mission Control",
  "description": "Core API latency, host saturation, and SLA telemetry",
  "theme": "mission-control-dark",
  "is_default": true,
  "created_at": "2026-11-25T15:00:00Z",
  "updated_at": "2026-11-25T15:10:00Z",
  "widgets": [
    {
      "id": "22222222-2222-2222-2222-222222222222",
      "dashboard_id": "11111111-1111-1111-1111-111111111111",
      "title": "API Gateway Latency (EMA + Z-Score)",
      "widget_type": "timeseries",
      "layout": { "x": 0, "y": 0, "w": 6, "h": 4, "minW": 3, "minH": 3 },
      "config": {
        "source_id": "550e8400-e29b-41d4-a716-446655440000",
        "metric_name": "http_latency_ms",
        "time_range": "15m",
        "math_transform": { "type": "ema_zscore", "ema_period": 10, "z_threshold": 2.5 },
        "unit": "ms"
      }
    }
  ]
}
```

---

### 2.2 Widgets (`/api/v1/widgets`)

| Method | Path | Description | Status |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/widgets` | Add widget to a dashboard | `201` |
| `PATCH` | `/api/v1/widgets/{id}` | Update widget title, type, layout, or config | `200` |
| `PATCH` | `/api/v1/widgets/batch-layout` | Persist `react-grid-layout` drag/resize positions in one call | `200` |
| `DELETE` | `/api/v1/widgets/{id}` | Remove widget from dashboard | `204` |

**`PATCH /api/v1/widgets/batch-layout` Request:**
```json
{
  "dashboard_id": "11111111-1111-1111-1111-111111111111",
  "items": [
    { "id": "22222222-2222-2222-2222-222222222222", "x": 0, "y": 0, "w": 8, "h": 4 },
    { "id": "33333333-3333-3333-3333-333333333333", "x": 8, "y": 0, "w": 4, "h": 4 }
  ]
}
```

---

### 2.3 Data Sources (`/api/v1/sources`)

| Method | Path | Description | Status |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/sources` | List all configured data sources + latest status | `200` |
| `POST` | `/api/v1/sources` | Register new simulated or HTTP probe source | `201` |
| `PATCH` | `/api/v1/sources/{id}` | Update `scrape_interval_sec`, `is_active`, `endpoint_url` | `200` |
| `DELETE` | `/api/v1/sources/{id}` | Delete source and its metrics | `204` |
| `POST` | `/api/v1/sources/{id}/probe` | Trigger an immediate ad-hoc HTTP probe / tick | `200` |

**`POST /api/v1/sources` Request (Live HTTP Prober):**
```json
{
  "name": "Auth Service Health",
  "source_type": "http_probe",
  "endpoint_url": "https://httpbin.org/status/200",
  "scrape_interval_sec": 5,
  "is_active": true,
  "metadata": { "region": "eu-central-1", "tier": "critical" }
}
```

---

### 2.4 Metrics Query & Synthetic Spike Injection (`/api/v1/metrics`)

| Method | Path | Description | Status |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/metrics/query` | Query time-series window + compute EMA, Z-Score, Percentiles, SLA | `200` |
| `POST` | `/api/v1/metrics/inject-spike` | Inject synthetic anomaly spike into a source for live demo / testing | `201` |

**`POST /api/v1/metrics/query` Request:**
```json
{
  "source_id": "550e8400-e29b-41d4-a716-446655440000",
  "metric_name": "http_latency_ms",
  "time_range": "15m",
  "math_transform": {
    "type": "ema_zscore",
    "ema_period": 10,
    "z_threshold": 2.5
  }
}
```

**`POST /api/v1/metrics/query` Response (`200`):**
```json
{
  "source_id": "550e8400-e29b-41d4-a716-446655440000",
  "metric_name": "http_latency_ms",
  "summary": {
    "latest_value": 142.8,
    "latest_ema": 129.4,
    "latest_z_score": 1.18,
    "p50": 118.2,
    "p95": 198.5,
    "p99": 312.0,
    "sla_percent": 99.42,
    "anomaly_count": 2
  },
  "points": [
    {
      "timestamp": "2026-11-25T15:18:00Z",
      "value": 120.4,
      "ema": 121.0,
      "z_score": 0.12,
      "is_anomaly": false,
      "is_up": true
    },
    {
      "timestamp": "2026-11-25T15:18:05Z",
      "value": 415.9,
      "ema": 174.6,
      "z_score": 3.41,
      "is_anomaly": true,
      "is_up": true
    }
  ]
}
```

**`POST /api/v1/metrics/inject-spike` Request:**
```json
{
  "source_id": "550e8400-e29b-41d4-a716-446655440000",
  "metric_name": "http_latency_ms",
  "magnitude_multiplier": 3.5,
  "duration_points": 3
}
```

**`POST /api/v1/metrics/inject-spike` Response (`201`):**
```json
{
  "injected_points": 3,
  "peak_value": 489.2,
  "triggered_alerts": 1,
  "message": "Synthetic spike injected and broadcast to live subscribers"
}
```

---

### 2.5 Alerts (`/api/v1/alerts`)

| Method | Path | Description | Status |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/alerts/rules` | List all alert rules | `200` |
| `POST` | `/api/v1/alerts/rules` | Create new alert rule | `201` |
| `PATCH` | `/api/v1/alerts/rules/{id}` | Toggle `is_enabled` or update threshold | `200` |
| `DELETE` | `/api/v1/alerts/rules/{id}` | Delete alert rule | `204` |
| `GET` | `/api/v1/alerts/events` | List recent alert events (`?limit=50&acknowledged=false`) | `200` |
| `POST` | `/api/v1/alerts/events/{id}/acknowledge` | Mark an alert event as acknowledged | `200` |

---

### 2.6 Audit Report Export (`/api/v1/reports/export`)

| Method | Path | Description | Status |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/reports/export` | Export audit report (`?dashboard_id=...&format=pdf\|csv\|json&time_range=1h`) | `200` |

**Response Content-Types:**
- `format=json`: `application/json` with `Content-Disposition: attachment; filename="pulseforge-audit-{ts}.json"`
- `format=csv`: `text/csv` with `Content-Disposition: attachment; filename="pulseforge-audit-{ts}.csv"`
- `format=pdf`: `application/pdf` with `Content-Disposition: attachment; filename="pulseforge-audit-{ts}.pdf"`

---

## 3. WebSocket Contract (`/ws/live/{dashboard_id}`)

### 3.1 Connection Lifecycle
1. Client connects to `ws://{host}/ws/live/{dashboard_id}`.
2. Server validates `dashboard_id` exists (closes with `1008` Policy Violation if not found).
3. Server immediately sends a `health_update` snapshot.
4. Client may send control frames (e.g., updating the What-If Z-score threshold).
5. Client/Server exchange JSON heartbeat `ping` / `pong` every 30s if idle.

### 3.2 Client-to-Server Messages
**Update "What-If" Z-Score Threshold:**
```json
{
  "action": "set_z_threshold",
  "z_threshold": 2.0
}
```

### 3.3 Server-to-Client Event Payloads

**1. `metric_tick` (Live telemetry + math evaluation):**
```json
{
  "event": "metric_tick",
  "timestamp": "2026-11-25T15:21:05Z",
  "source_id": "550e8400-e29b-41d4-a716-446655440000",
  "metric_name": "http_latency_ms",
  "value": 415.9,
  "ema": 174.6,
  "z_score": 3.41,
  "is_anomaly": true,
  "z_threshold": 2.5,
  "percentiles": { "p50": 118.2, "p95": 198.5, "p99": 312.0 },
  "sla_percent": 99.42
}
```

**2. `alert_triggered` (Rule or Z-score breach):**
```json
{
  "event": "alert_triggered",
  "timestamp": "2026-11-25T15:21:05Z",
  "alert": {
    "id": "99999999-9999-9999-9999-999999999999",
    "rule_id": "88888888-8888-8888-8888-888888888888",
    "source_id": "550e8400-e29b-41d4-a716-446655440000",
    "severity": "critical",
    "message": "Z-Score anomaly detected on http_latency_ms (z=3.41 > 2.50)",
    "observed_value": 415.9,
    "acknowledged": false
  }
}
```

**3. `health_update` (Weighted System Health Index $H$):**
```json
{
  "event": "health_update",
  "timestamp": "2026-11-25T15:21:05Z",
  "health_index": 84.6,
  "status": "healthy",
  "components": {
    "availability": 99.4,
    "latency": 82.0,
    "anomaly_rate": 75.0,
    "saturation": 78.5
  }
}
```

---

## 4. Acceptance Criteria

1. All REST endpoints validate inputs with Pydantic v2 and return `422` on malformed payloads or `404` with the standard error envelope on missing UUIDs.
2. `PATCH /api/v1/widgets/batch-layout` atomically updates all widget coordinates in a single database transaction.
3. `POST /api/v1/metrics/inject-spike` persists synthetic points, triggers anomaly evaluation, and broadcasts `metric_tick` + `alert_triggered` to connected WebSocket clients within 500ms.
4. `GET /api/v1/reports/export` returns valid downloadable `pdf`, `csv`, and `json` files with non-empty content.
