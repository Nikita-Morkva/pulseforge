# 00 — System Architecture (`PulseForge`)

> **Status**: Approved Baseline  
> **Scope**: Overall system architecture, container topology, real-time data flow, and repository layout for `apps/api/` and `apps/web/`.

---

## 1. Purpose & Scope

PulseForge is a real-time **Monitoring Dashboard Builder** («Конструктор дашбордів моніторингу») designed with a Docker-first, decoupled client-server architecture. It enables operators to:
- Collect telemetry from simulated system generators and live HTTP/HTTPS endpoint probers.
- Apply real-time mathematical transformations (EMA, Z-Score anomaly detection, percentiles, SLA, and weighted System Health Index $H$).
- Build, persist, and present customizable drag-and-drop monitoring dashboards with WebSocket live streaming.

---

## 2. Docker-First Deployment Architecture

The system is orchestrated via `docker-compose.yml` with three primary services:

| Service | Image / Runtime | Port | Role |
| :--- | :--- | :--- | :--- |
| `db` | `postgres:16-alpine` | `5432` | Primary relational & time-series metric store (`JSONB` + indexed `metric_points`) |
| `api` | `python:3.13-slim` + FastAPI + Uvicorn | `8000` | REST API (`/api/v1/*`), WebSocket Hub (`/ws/live/*`), Collectors, Math Engine, Report Exporter |
| `web` | `node:20-alpine` (build) / Nginx or Vite dev | `5173` (dev) / `80` (prod) | React 18 + TypeScript + Tailwind CSS + ECharts + `react-grid-layout` SPA |

### Zero-Config Local Fallback
For local development or environments without Docker/PostgreSQL, `apps/api` automatically falls back to SQLite via `aiosqlite` (`sqlite+aiosqlite:///./pulseforge.db`) when `DATABASE_URL` is not set to a PostgreSQL DSN.

### `docker-compose.yml` Contract
- `db` exposes a `pg_isready` healthcheck; `api` depends on `db` (`condition: service_healthy`).
- `api` mounts `./apps/api:/app` in dev mode and loads `DATABASE_URL=postgresql+asyncpg://pulseforge:pulseforge@db:5432/pulseforge`.
- `web` sets `VITE_API_BASE_URL=http://localhost:8000` and `VITE_WS_BASE_URL=ws://localhost:8000`.

---

## 3. Component Diagram

```mermaid
flowchart LR
    subgraph External["External & Simulated Targets"]
        HTTP["HTTP/HTTPS Endpoints"]
        SIM["Synthetic Telemetry Generators"]
    end

    subgraph DockerCompose["Docker Compose Network"]
        subgraph API["apps/api (Python 3.13 + FastAPI)"]
            COL["Collector & Prober Service"]
            MATH["NumPy Math Engine"]
            REST["REST API (/api/v1)"]
            WSHUB["WebSocket Broadcast Hub"]
            REP["Audit Report Exporter (PDF/CSV/JSON)"]
        end

        subgraph DB["db (PostgreSQL 16-alpine / SQLite fallback)"]
            PG[("Relational + Metric Store")]
        end

        subgraph WEB["apps/web (Node 20 + React + Vite)"]
            GRID["react-grid-layout Canvas"]
            CHARTS["Apache ECharts Widgets"]
            PIPE["3-Step Visual Pipeline Modal"]
            WSCLIENT["WebSocket Live Client"]
        end
    end

    HTTP -->|httpx async probe| COL
    SIM -->|tick stream| COL
    COL -->|raw metric_points| PG
    COL -->|evaluate window| MATH
    MATH -->|EMA, Z-Score, H| WSHUB
    MATH -->|threshold breach| PG
    REST <-->|SQLAlchemy 2.0 async| PG
    REST --> REP
    WSHUB -->|ws://.../ws/live/dashboard_id| WSCLIENT
    WSCLIENT --> GRID
    GRID --> CHARTS
    PIPE -->|REST query & save| REST
```

---

## 4. Real-Time Data Flow Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    participant Probe as Collector / HTTP Prober
    participant Math as NumPy Math Engine
    participant DB as PostgreSQL / SQLite
    participant Hub as WebSocket Hub
    participant UI as React + ECharts Client

    UI->>Hub: Connect WS /ws/live/{dashboard_id}
    Hub-->>UI: Initial health_update & connection ack

    loop Every scrape_interval (e.g. 2s - 5s)
        Probe->>DB: Insert raw MetricPoint (source_id, metric_name, value, ts)
        Probe->>Math: Pass recent window W + new point x_t
        Math->>Math: Compute EMA_t, Z-Score z_t, P50/P95/P99, SLA, Health Index H
        alt |z_t| > z_threshold or AlertRule breached
            Math->>DB: Insert AlertEvent (severity, message, triggered_at)
            Math-->>Hub: Emit alert_triggered event
        end
        Math-->>Hub: Emit metric_tick + health_update
        Hub-->>UI: Push JSON frame over WebSocket
        UI->>UI: Update ECharts series, KPI gauge, & Alert Feed
    end

    Note over UI,Hub: Interactive "What-If" Z-Score Slider
    UI->>Hub: Send { "action": "set_z_threshold", "z_threshold": 2.0 }
    Hub->>Math: Recalculate anomaly flags on active window
    Hub-->>UI: Push updated anomaly_flags & recalculated points
```

---

## 5. Repository Folder Structure

### Backend (`apps/api/`)
```text
apps/api/
├── Dockerfile
├── pyproject.toml
├── app/
│   ├── __init__.py
│   ├── main.py                  # FastAPI lifespan, CORS, router registration
│   ├── config.py                # Pydantic Settings (DATABASE_URL, intervals, CORS)
│   ├── database.py              # AsyncEngine, async_sessionmaker, Base
│   ├── models/                  # SQLAlchemy 2.0 ORM models
│   │   ├── __init__.py
│   │   ├── dashboard.py         # Dashboard, Widget
│   │   ├── source.py            # DataSource, MetricPoint
│   │   └── alert.py             # AlertRule, AlertEvent
│   ├── schemas/                 # Pydantic v2 request/response schemas
│   │   ├── dashboard.py
│   │   ├── source.py
│   │   ├── metrics.py
│   │   └── alert.py
│   ├── api/
│   │   ├── v1/
│   │   │   ├── router.py        # Aggregates /api/v1/* routers
│   │   │   ├── dashboards.py
│   │   │   ├── widgets.py
│   │   │   ├── sources.py
│   │   │   ├── metrics.py       # /query, /inject-spike
│   │   │   ├── alerts.py
│   │   │   └── reports.py       # /export (PDF, CSV, JSON)
│   │   └── ws.py                # /ws/live/{dashboard_id}
│   └── services/
│       ├── math_engine.py       # EMA, Z-Score, Percentiles, SLA, Health Index H
│       ├── collector.py         # Background async simulator + httpx HTTP prober
│       ├── ws_manager.py        # Connection manager & per-dashboard broadcasts
│       ├── report_service.py    # PDF/CSV/JSON audit report generator
│       └── seed.py              # Default Mission-Control dashboard & demo sources
└── tests/
    ├── conftest.py
    ├── test_math_engine.py
    ├── test_api_dashboards.py
    ├── test_api_metrics.py
    └── test_ws_live.py
```

### Frontend (`apps/web/`)
```text
apps/web/
├── Dockerfile
├── package.json
├── tsconfig.json
├── vite.config.ts
├── tailwind.config.ts
├── index.html
└── src/
    ├── main.tsx
    ├── App.tsx
    ├── types/
    │   └── api.ts               # Shared TypeScript interfaces matching Pydantic schemas
    ├── lib/
    │   ├── apiClient.ts         # Typed fetch wrapper for /api/v1
    │   ├── wsClient.ts          # Reconnecting WebSocket hook/client
    │   └── themes.ts            # Mission-Control Dark, Cyber Amber, Arctic Light
    ├── components/
    │   ├── layout/
    │   │   ├── TopBar.tsx       # Dashboard selector, Health badge, Kiosk, Export, Inject Spike
    │   │   ├── Sidebar.tsx      # Navigation & data sources quick status
    │   │   └── WhatIfBar.tsx    # Interactive Z-score sigma slider [1.5, 3.5]
    │   ├── grid/
    │   │   ├── DashboardGrid.tsx # react-grid-layout 12-col wrapper
    │   │   └── WidgetCard.tsx    # Card chrome, header, edit/delete actions
    │   ├── widgets/
    │   │   ├── TimeSeriesWidget.tsx
    │   │   ├── KpiGaugeWidget.tsx
    │   │   ├── BarDistributionWidget.tsx
    │   │   ├── TopologyGraphWidget.tsx
    │   │   ├── AlertFeedWidget.tsx
    │   │   └── SlaSummaryWidget.tsx
    │   └── pipeline/
    │       └── VisualPipelineModal.tsx # 3-step Source -> Metric -> Math Transform wizard
    └── pages/
        ├── DashboardPage.tsx
        └── SourcesPage.tsx
```

---

## 6. Acceptance Criteria

1. `docker compose up --build` starts `db`, `api`, and `web` cleanly with `db` passing healthcheck before `api` boots.
2. Running `apps/api` locally without PostgreSQL automatically initializes `pulseforge.db` via `aiosqlite` and seeds a default Mission-Control dashboard.
3. All module boundaries match the folder structure above; `apps/api` exposes OpenAPI docs at `/docs` and healthcheck at `/health`.
4. WebSocket `/ws/live/{dashboard_id}` streams live ticks from the background collector without blocking REST endpoints.
