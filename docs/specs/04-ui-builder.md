# 04 — UI Builder & Visualization System (`PulseForge`)

> **Status**: Approved Baseline  
> **Scope**: Mission-Control dark-first UI layout, theme presets, Kiosk mode, `react-grid-layout` canvas, 6 ECharts/operational widget types, 3-step Zero-Query Visual Pipeline modal, What-If Z-score slider, Inject Spike action, and 1-click Audit Report export.

---

## 1. Purpose & Scope

This specification defines the frontend architecture and interactive user workflows for `apps/web/`. The UI is built with **React + TypeScript + Tailwind CSS + shadcn/ui + `react-grid-layout` + Apache ECharts (`echarts`) + `lucide-react`**.

---

## 2. Mission-Control Layout & Theme Presets

### 2.1 Shell Layout
- **TopBar (`h-14`)**:
  - Brand mark (`PulseForge`) + active Dashboard selector dropdown (+ "New Dashboard" button).
  - Live **System Health Index $H$** pill badge (color-coded `healthy` emerald, `degraded` amber, `critical` rose) + WebSocket connection indicator (`LIVE` pulsing dot).
  - Action cluster:
    - **+ Add Widget** (opens 3-step Visual Pipeline Modal)
    - **Inject Spike** (triggers `POST /api/v1/metrics/inject-spike` for live anomaly demo)
    - **Export Audit** dropdown (`PDF`, `CSV`, `JSON` via `GET /api/v1/reports/export`)
    - **Theme Preset** switcher
    - **Kiosk Mode** toggle (`Maximize2` icon)
- **WhatIfBar (`h-11`, collapsible)**:
  - Interactive **Z-Score Threshold ($\sigma$) Slider** in `[1.5, 3.5]` (step `0.1`, default `2.5`).
  - Displays live anomaly sensitivity readout (e.g., `σ = 2.5 | Active Anomalies: 2`).
  - Time-range quick selector (`5m`, `15m`, `1h`, `6h`).
- **Main Grid Canvas**:
  - 12-column responsive `react-grid-layout` (`rowHeight={70}`, `margin={[12, 12]}`).
  - Drag-and-drop by widget header handle; bottom-right resize handle.
  - Debounced (`400ms`) `onLayoutChange` persists coordinates via `PATCH /api/v1/widgets/batch-layout`.

### 2.2 Theme Presets
Three built-in CSS variable presets stored in `dashboards.theme`:

| Preset ID | Canvas BG | Card BG | Border | Accent Primary | Anomaly / Critical |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `mission-control-dark` *(default)* | `#0B0F19` | `#111827` | `#1E293B` | `#38BDF8` (Sky) | `#F43F5E` (Rose) |
| `cyber-amber` | `#09090B` | `#18181B` | `#27272A` | `#F59E0B` (Amber) | `#EF4444` (Red) |
| `arctic-light` | `#F8FAFC` | `#FFFFFF` | `#E2E8F0` | `#0284C7` (Blue) | `#DC2626` (Red) |

### 2.3 Kiosk / Presentation Mode
- Activated via TopBar toggle or `F` / `Esc` shortcut.
- Hides Sidebar, TopBar controls, WhatIfBar, and widget edit/delete buttons; locks `react-grid-layout` (`isDraggable={false}`, `isResizable={false}`).
- Displays a minimal floating exit pill (`Exit Kiosk • LIVE`) in the bottom-right corner on hover.

---

## 3. Six Widget Types

Every widget renders inside a `WidgetCard` shell (title, live status dot, unit badge, edit/remove menu) and subscribes to the dashboard's WebSocket stream.

| `widget_type` | Visualization | ECharts / Component | Key `config` Fields |
| :--- | :--- | :--- | :--- |
| `timeseries` | Raw metric line/area + dashed EMA overlay + red scatter markers on `is_anomaly === true` | Apache ECharts (`line` + `scatter`) | `source_id`, `metric_name`, `math_transform.ema_period`, `math_transform.z_threshold` |
| `kpi_gauge` | Radial 270° gauge showing Health Index $H \in [0, 100]$ or latest scalar metric | Apache ECharts (`gauge`) | `source_id`, `metric_name`, `thresholds.warning`, `thresholds.critical`, `unit` |
| `bar_distribution` | Vertical bar chart comparing `P50`, `P95`, `P99` or per-source latency buckets | Apache ECharts (`bar`) | `source_id`, `metric_name`, `time_range` |
| `topology_graph` | Node-link service dependency graph; nodes colored by live health/SLA, edges animated on traffic | Apache ECharts (`graph`) | `nodes[]`, `links[]` (or auto-derived from active `data_sources`) |
| `alert_feed` | Real-time scrollable list of `alert_events` with severity badge, timestamp, and 1-click **Acknowledge** button | React + Tailwind list | `limit`, `show_acknowledged` |
| `sla_summary` | Uptime % KPI, total probes, failed probes, and error-budget remaining bar per `data_source` | React + Tailwind table/cards | `source_id` (optional; all sources if omitted), `time_range` |

---

## 4. 3-Step Zero-Query Visual Pipeline Modal

Allows non-technical operators to build and attach any widget without writing SQL or PromQL.

```mermaid
flowchart LR
    S1["Step 1: Select Source\n(e.g. Auth Service, Core API)"] --> S2["Step 2: Select Metric & Widget Type\n(e.g. http_latency_ms -> timeseries)"]
    S2 --> S3["Step 3: Math Transform & Live Preview\n(EMA period, Z-score sigma, ECharts preview)"]
    S3 --> SAVE["Save Widget -> POST /api/v1/widgets"]
```

- **Step 1 — Source**: Select from active `data_sources` (shows `source_type` badge and live status).
- **Step 2 — Metric & Visualization**: Pick available `metric_name` for that source + choose one of the 6 `widget_type` cards + enter `title`.
- **Step 3 — Math Transform & Live Preview**:
  - Toggle `EMA Smoothing` (`ema_period`: `5`–`50`) and `Z-Score Anomaly Detection` (`z_threshold`: `1.5`–`3.5`).
  - Right-hand pane renders a **live ECharts preview** fetched immediately via `POST /api/v1/metrics/query` so the user sees the exact transformed curve before clicking **Add to Dashboard**.

---

## 5. Interactive Controls

### 5.1 "What-If" Z-Score Slider
- Moving the slider in `WhatIfBar` updates local state immediately for zero-latency visual feedback and sends `{ "action": "set_z_threshold", "z_threshold": value }` over `/ws/live/{dashboard_id}`.
- All `timeseries` widgets on the canvas immediately re-evaluate `|z_score| > z_threshold` and highlight/unhighlight anomaly scatter points.

### 5.2 "Inject Spike" Demo Button
- Clicking **Inject Spike** in the TopBar opens a quick popover or immediately calls `POST /api/v1/metrics/inject-spike` targeting the primary active source (`magnitude_multiplier: 3.5`, `duration_points: 3`).
- Within 500ms, the user sees the spike appear on `timeseries`, `kpi_gauge` dip, and a new `critical` item appear in `alert_feed`.

### 5.3 1-Click Audit Report Export
- Clicking **Export Audit** offers `PDF`, `CSV`, and `JSON`.
- Triggers browser download from `GET /api/v1/reports/export?dashboard_id={id}&format={fmt}&time_range={range}` containing dashboard summary, Health Index $H$, P50/P95/P99, SLA %, and recent `alert_events`.

---

## 6. Acceptance Criteria

1. All 6 widget types render cleanly without console errors and resize smoothly inside `react-grid-layout`.
2. Dragging or resizing a widget persists its new `(x, y, w, h)` across full page reloads.
3. Completing the 3-step Visual Pipeline Modal shows a live ECharts preview in Step 3 and appends the new widget to the grid on save.
4. Moving the What-If Z-score slider dynamically changes the highlighted anomaly markers on `timeseries` widgets.
5. Clicking **Inject Spike** visibly updates charts and triggers an alert in `alert_feed` via WebSocket.
6. **Kiosk Mode** hides all editing chrome and locks grid drag/resize; **Export Audit** downloads valid `PDF`, `CSV`, and `JSON` files.
