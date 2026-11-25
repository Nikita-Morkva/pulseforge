import type { WidgetConfig, WidgetLayout, WidgetType } from '@/types/api';

export interface DashboardTemplateWidget {
  title: string;
  widget_type: WidgetType;
  layout: WidgetLayout;
  config: Omit<WidgetConfig, 'source_id'>;
}

export interface DashboardTemplate {
  id: 'server-infra' | 'web-api' | 'iot-sensors' | 'blank';
  name: string;
  description: string;
  badge: string;
  theme: string;
  widgets: DashboardTemplateWidget[];
}

export const DASHBOARD_TEMPLATES: DashboardTemplate[] = [
  {
    id: 'server-infra',
    name: 'Server Infrastructure',
    description: 'Host CPU/memory saturation, latency percentiles, service topology & SLA.',
    badge: 'INFRA',
    theme: 'mission-control-dark',
    widgets: [
      {
        title: 'CPU Saturation (EMA + Z-Score)',
        widget_type: 'timeseries',
        layout: { x: 0, y: 0, w: 6, h: 4, minW: 3, minH: 3 },
        config: {
          metric_name: 'cpu_usage_pct',
          time_range: '15m',
          math_transform: { type: 'ema_zscore', ema_period: 10, z_threshold: 2.5 },
          unit: '%',
        },
      },
      {
        title: 'Cluster Health Index',
        widget_type: 'kpi_gauge',
        layout: { x: 6, y: 0, w: 3, h: 4, minW: 2, minH: 3 },
        config: {
          metric_name: 'health_index',
          thresholds: { warning: 80, critical: 60 },
          unit: 'pts',
        },
      },
      {
        title: 'SLA & Error Budget',
        widget_type: 'sla_summary',
        layout: { x: 9, y: 0, w: 3, h: 4, minW: 3, minH: 3 },
        config: { time_range: '1h' },
      },
      {
        title: 'Node Dependency Topology',
        widget_type: 'topology_graph',
        layout: { x: 0, y: 4, w: 6, h: 4, minW: 4, minH: 3 },
        config: {},
      },
      {
        title: 'Live Incident Feed',
        widget_type: 'alert_feed',
        layout: { x: 6, y: 4, w: 6, h: 4, minW: 3, minH: 3 },
        config: { limit: 25, show_acknowledged: true },
      },
    ],
  },
  {
    id: 'web-api',
    name: 'Web App & API',
    description: 'HTTP endpoint latency, P50/P95/P99 buckets, anomaly spikes & live alerts.',
    badge: 'API / HTTP',
    theme: 'cyber-emerald',
    widgets: [
      {
        title: 'API Gateway Latency (EMA + Z-Score)',
        widget_type: 'timeseries',
        layout: { x: 0, y: 0, w: 7, h: 4, minW: 3, minH: 3 },
        config: {
          metric_name: 'http_latency_ms',
          time_range: '15m',
          math_transform: { type: 'ema_zscore', ema_period: 10, z_threshold: 2.5 },
          unit: 'ms',
        },
      },
      {
        title: 'Latency Percentiles (P50 / P95 / P99)',
        widget_type: 'bar_distribution',
        layout: { x: 7, y: 0, w: 5, h: 4, minW: 3, minH: 3 },
        config: {
          metric_name: 'http_latency_ms',
          time_range: '15m',
          unit: 'ms',
        },
      },
      {
        title: 'System Health Gauge',
        widget_type: 'kpi_gauge',
        layout: { x: 0, y: 4, w: 3, h: 4, minW: 2, minH: 3 },
        config: {
          metric_name: 'health_index',
          thresholds: { warning: 85, critical: 65 },
          unit: 'pts',
        },
      },
      {
        title: 'Endpoint SLA Summary',
        widget_type: 'sla_summary',
        layout: { x: 3, y: 4, w: 4, h: 4, minW: 3, minH: 3 },
        config: { time_range: '1h' },
      },
      {
        title: 'Anomaly & Alert Stream',
        widget_type: 'alert_feed',
        layout: { x: 7, y: 4, w: 5, h: 4, minW: 3, minH: 3 },
        config: { limit: 25, show_acknowledged: true },
      },
    ],
  },
  {
    id: 'iot-sensors',
    name: 'IoT Sensors',
    description: 'Edge telemetry streams, Z-score drift detection & sensor mesh health.',
    badge: 'IOT / EDGE',
    theme: 'cyber-amber',
    widgets: [
      {
        title: 'Sensor Telemetry Stream',
        widget_type: 'timeseries',
        layout: { x: 0, y: 0, w: 8, h: 4, minW: 3, minH: 3 },
        config: {
          metric_name: 'temperature_c',
          time_range: '15m',
          math_transform: { type: 'ema_zscore', ema_period: 12, z_threshold: 2.2 },
          unit: '°C',
        },
      },
      {
        title: 'Mesh Health Index',
        widget_type: 'kpi_gauge',
        layout: { x: 8, y: 0, w: 4, h: 4, minW: 2, minH: 3 },
        config: {
          metric_name: 'health_index',
          thresholds: { warning: 80, critical: 60 },
          unit: 'pts',
        },
      },
      {
        title: 'Edge Sensor Mesh Topology',
        widget_type: 'topology_graph',
        layout: { x: 0, y: 4, w: 6, h: 4, minW: 4, minH: 3 },
        config: {},
      },
      {
        title: 'Threshold & Drift Alerts',
        widget_type: 'alert_feed',
        layout: { x: 6, y: 4, w: 6, h: 4, minW: 3, minH: 3 },
        config: { limit: 25, show_acknowledged: true },
      },
    ],
  },
  {
    id: 'blank',
    name: 'Blank Canvas',
    description: 'Start from scratch and compose widgets with the 3-step Visual Pipeline.',
    badge: 'CUSTOM',
    theme: 'mission-control-dark',
    widgets: [],
  },
];

export const AVAILABLE_METRICS = [
  { name: 'http_latency_ms', label: 'HTTP Latency', unit: 'ms' },
  { name: 'cpu_usage_pct', label: 'CPU Usage', unit: '%' },
  { name: 'memory_usage_pct', label: 'Memory Usage', unit: '%' },
  { name: 'error_rate_pct', label: 'Error Rate', unit: '%' },
  { name: 'requests_per_sec', label: 'Requests / sec', unit: 'req/s' },
  { name: 'temperature_c', label: 'Sensor Temperature', unit: '°C' },
];
