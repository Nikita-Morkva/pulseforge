# 01 — Database Schema (`PulseForge`)

> **Status**: Approved Baseline  
> **Scope**: Relational data model, Entity-Relationship diagram, exact column types, JSONB payloads, and indexes for PostgreSQL 16 (with SQLite/aiosqlite compatibility).

---

## 1. Purpose & Scope

This specification defines the persistent storage schema for PulseForge using **SQLAlchemy 2.0 (async)**. Primary production target is **PostgreSQL 16** (`UUID`, `JSONB`, `TIMESTAMPTZ`), with portable SQLAlchemy column types (`Uuid`, `JSON`, `DateTime(timezone=True)`) so local **SQLite (`aiosqlite`)** runs require zero schema changes.

---

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
    DASHBOARDS ||--o{ WIDGETS : contains
    DATA_SOURCES ||--o{ METRIC_POINTS : emits
    DATA_SOURCES ||--o{ ALERT_RULES : monitored_by
    ALERT_RULES ||--o{ ALERT_EVENTS : triggers

    DASHBOARDS {
        uuid id PK
        varchar name
        text description
        varchar theme
        boolean is_default
        timestamptz created_at
        timestamptz updated_at
    }

    WIDGETS {
        uuid id PK
        uuid dashboard_id FK
        varchar title
        varchar widget_type
        jsonb layout
        jsonb config
        timestamptz created_at
        timestamptz updated_at
    }

    DATA_SOURCES {
        uuid id PK
        varchar name
        varchar source_type
        varchar endpoint_url
        integer scrape_interval_sec
        boolean is_active
        jsonb metadata
        timestamptz created_at
    }

    METRIC_POINTS {
        bigint id PK
        uuid source_id FK
        varchar metric_name
        double value
        boolean is_up
        integer status_code
        timestamptz timestamp
    }

    ALERT_RULES {
        uuid id PK
        uuid source_id FK
        varchar name
        varchar metric_name
        varchar condition_type
        double threshold_value
        varchar severity
        boolean is_enabled
        timestamptz created_at
    }

    ALERT_EVENTS {
        uuid id PK
        uuid rule_id FK
        varchar severity
        text message
        double observed_value
        boolean acknowledged
        timestamptz triggered_at
        timestamptz resolved_at
    }
```

---

## 3. Table Specifications

### 3.1 `dashboards`
Stores dashboard metadata and active theme preset.

| Column | PostgreSQL Type | SQLAlchemy Type | Constraints / Default |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `Uuid(as_uuid=True)` | `PRIMARY KEY`, default `uuid4` |
| `name` | `VARCHAR(120)` | `String(120)` | `NOT NULL` |
| `description` | `TEXT` | `Text` | `NULLABLE` |
| `theme` | `VARCHAR(32)` | `String(32)` | `NOT NULL`, default `'mission-control-dark'` |
| `is_default` | `BOOLEAN` | `Boolean` | `NOT NULL`, default `false` |
| `created_at` | `TIMESTAMPTZ` | `DateTime(timezone=True)` | `NOT NULL`, default `now()` |
| `updated_at` | `TIMESTAMPTZ` | `DateTime(timezone=True)` | `NOT NULL`, default `now()`, onupdate `now()` |

### 3.2 `widgets`
Stores individual dashboard widgets, their `react-grid-layout` coordinates (`layout`), and Visual Pipeline configuration (`config`).

| Column | PostgreSQL Type | SQLAlchemy Type | Constraints / Default |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `Uuid(as_uuid=True)` | `PRIMARY KEY`, default `uuid4` |
| `dashboard_id` | `UUID` | `Uuid(as_uuid=True)` | `FOREIGN KEY (dashboards.id) ON DELETE CASCADE`, `NOT NULL` |
| `title` | `VARCHAR(120)` | `String(120)` | `NOT NULL` |
| `widget_type` | `VARCHAR(32)` | `String(32)` | `NOT NULL` (`timeseries`, `kpi_gauge`, `bar_distribution`, `topology_graph`, `alert_feed`, `sla_summary`) |
| `layout` | `JSONB` | `JSON().with_variant(JSONB, "postgresql")` | `NOT NULL` |
| `config` | `JSONB` | `JSON().with_variant(JSONB, "postgresql")` | `NOT NULL` |
| `created_at` | `TIMESTAMPTZ` | `DateTime(timezone=True)` | `NOT NULL`, default `now()` |
| `updated_at` | `TIMESTAMPTZ` | `DateTime(timezone=True)` | `NOT NULL`, default `now()`, onupdate `now()` |

**`widgets.layout` JSONB Schema (`react-grid-layout`):**
```json
{
  "x": 0,
  "y": 0,
  "w": 6,
  "h": 4,
  "minW": 2,
  "minH": 2
}
```

**`widgets.config` JSONB Schema (Visual Pipeline Output):**
```json
{
  "source_id": "550e8400-e29b-41d4-a716-446655440000",
  "metric_name": "http_latency_ms",
  "time_range": "15m",
  "math_transform": {
    "type": "ema_zscore",
    "ema_period": 10,
    "z_threshold": 2.5,
    "show_percentiles": true
  },
  "unit": "ms",
  "thresholds": {
    "warning": 200,
    "critical": 500
  }
}
```

### 3.3 `data_sources`
Stores monitored targets (simulated telemetry streams or live HTTP/HTTPS endpoints).

| Column | PostgreSQL Type | SQLAlchemy Type | Constraints / Default |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `Uuid(as_uuid=True)` | `PRIMARY KEY`, default `uuid4` |
| `name` | `VARCHAR(120)` | `String(120)` | `NOT NULL`, `UNIQUE` |
| `source_type` | `VARCHAR(32)` | `String(32)` | `NOT NULL` (`http_probe`, `simulated_host`, `simulated_service`) |
| `endpoint_url` | `VARCHAR(512)` | `String(512)` | `NULLABLE` (required when `source_type == 'http_probe'`) |
| `scrape_interval_sec` | `INTEGER` | `Integer` | `NOT NULL`, default `5`, check `>= 1` |
| `is_active` | `BOOLEAN` | `Boolean` | `NOT NULL`, default `true` |
| `metadata` | `JSONB` | `JSON().with_variant(JSONB, "postgresql")` | `NOT NULL`, default `{}` |
| `created_at` | `TIMESTAMPTZ` | `DateTime(timezone=True)` | `NOT NULL`, default `now()` |

### 3.4 `metric_points`
High-volume time-series telemetry table. Uses auto-incrementing integer primary key for fast sequential inserts.

| Column | PostgreSQL Type | SQLAlchemy Type | Constraints / Default |
| :--- | :--- | :--- | :--- |
| `id` | `BIGINT` (or `INTEGER` on SQLite) | `BigInteger().with_variant(Integer, "sqlite")` | `PRIMARY KEY`, `AUTOINCREMENT` |
| `source_id` | `UUID` | `Uuid(as_uuid=True)` | `FOREIGN KEY (data_sources.id) ON DELETE CASCADE`, `NOT NULL` |
| `metric_name` | `VARCHAR(64)` | `String(64)` | `NOT NULL` (e.g., `cpu_percent`, `memory_percent`, `http_latency_ms`, `rps`, `error_rate`) |
| `value` | `DOUBLE PRECISION` | `Float` | `NOT NULL` |
| `is_up` | `BOOLEAN` | `Boolean` | `NOT NULL`, default `true` |
| `status_code` | `INTEGER` | `Integer` | `NULLABLE` (HTTP status code for `http_probe`) |
| `timestamp` | `TIMESTAMPTZ` | `DateTime(timezone=True)` | `NOT NULL`, default `now()` |

### 3.5 `alert_rules`
Defines automated threshold and Z-score anomaly rules attached to a data source.

| Column | PostgreSQL Type | SQLAlchemy Type | Constraints / Default |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `Uuid(as_uuid=True)` | `PRIMARY KEY`, default `uuid4` |
| `source_id` | `UUID` | `Uuid(as_uuid=True)` | `FOREIGN KEY (data_sources.id) ON DELETE CASCADE`, `NOT NULL` |
| `name` | `VARCHAR(120)` | `String(120)` | `NOT NULL` |
| `metric_name` | `VARCHAR(64)` | `String(64)` | `NOT NULL` |
| `condition_type` | `VARCHAR(32)` | `String(32)` | `NOT NULL` (`gt`, `lt`, `z_score_gt`, `downtime`) |
| `threshold_value` | `DOUBLE PRECISION` | `Float` | `NOT NULL` |
| `severity` | `VARCHAR(16)` | `String(16)` | `NOT NULL` (`info`, `warning`, `critical`) |
| `is_enabled` | `BOOLEAN` | `Boolean` | `NOT NULL`, default `true` |
| `created_at` | `TIMESTAMPTZ` | `DateTime(timezone=True)` | `NOT NULL`, default `now()` |

### 3.6 `alert_events`
Immutable log of triggered alerts with operator acknowledgement state.

| Column | PostgreSQL Type | SQLAlchemy Type | Constraints / Default |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `Uuid(as_uuid=True)` | `PRIMARY KEY`, default `uuid4` |
| `rule_id` | `UUID` | `Uuid(as_uuid=True)` | `FOREIGN KEY (alert_rules.id) ON DELETE CASCADE`, `NOT NULL` |
| `severity` | `VARCHAR(16)` | `String(16)` | `NOT NULL` |
| `message` | `TEXT` | `Text` | `NOT NULL` |
| `observed_value` | `DOUBLE PRECISION` | `Float` | `NOT NULL` |
| `acknowledged` | `BOOLEAN` | `Boolean` | `NOT NULL`, default `false` |
| `triggered_at` | `TIMESTAMPTZ` | `DateTime(timezone=True)` | `NOT NULL`, default `now()` |
| `resolved_at` | `TIMESTAMPTZ` | `DateTime(timezone=True)` | `NULLABLE` |

---

## 4. Indexes & Performance Constraints

| Index Name | Table | Columns | Purpose |
| :--- | :--- | :--- | :--- |
| `ix_widgets_dashboard_id` | `widgets` | `(dashboard_id)` | Fast dashboard load |
| `ix_metric_points_query` | `metric_points` | `(source_id, metric_name, timestamp DESC)` | Sub-10ms rolling window & time-range queries |
| `ix_metric_points_ts` | `metric_points` | `(timestamp DESC)` | Retention cleanup & global timeline |
| `ix_alert_events_triggered` | `alert_events` | `(triggered_at DESC, acknowledged)` | Live alert feed sorting & unacknowledged badge count |

---

## 5. Acceptance Criteria

1. All 6 tables are created cleanly via SQLAlchemy `Base.metadata.create_all` on both PostgreSQL 16 and SQLite (`aiosqlite`).
2. Deleting a `Dashboard` cascades to its `widgets`; deleting a `DataSource` cascades to `metric_points`, `alert_rules`, and `alert_events`.
3. `widgets.layout` and `widgets.config` round-trip arbitrary nested JSON without loss on both PostgreSQL (`JSONB`) and SQLite (`JSON`).
4. Composite index `ix_metric_points_query` is present in schema DDL.
