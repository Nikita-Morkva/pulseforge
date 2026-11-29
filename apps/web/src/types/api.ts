export type WidgetType =
  | 'timeseries'
  | 'kpi_gauge'
  | 'bar_distribution'
  | 'topology_graph'
  | 'alert_feed'
  | 'sla_summary';

export type TimeRange = '5m' | '15m' | '1h' | '6h';

export interface WidgetLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  minW?: number;
  minH?: number;
}

export interface MathTransformConfig {
  type: 'raw' | 'ema' | 'ema_zscore';
  ema_period?: number;
  z_threshold?: number;
}

export interface WidgetConfig {
  source_id?: string;
  metric_name?: string;
  time_range?: TimeRange;
  math_transform?: MathTransformConfig;
  unit?: string;
  thresholds?: {
    warning: number;
    critical: number;
  };
  limit?: number;
  show_acknowledged?: boolean;
  nodes?: Array<{ id: string; name: string; status?: string; latency?: number }>;
  links?: Array<{ source: string; target: string }>;
}

export interface Widget {
  id: string;
  dashboard_id: string;
  title: string;
  widget_type: WidgetType;
  layout: WidgetLayout;
  config: WidgetConfig;
}

export interface DashboardSummary {
  id: string;
  name: string;
  description: string | null;
  theme: string;
  is_default: boolean;
  widget_count?: number;
  created_at: string;
  updated_at: string;
}

export interface DashboardDetail extends DashboardSummary {
  widgets: Widget[];
}

export interface DataSource {
  id: string;
  name: string;
  source_type: 'simulator' | 'http_probe' | 'local_host' | 'simulated_service' | 'simulated_host';
  endpoint_url: string | null;
  scrape_interval_sec: number;
  is_active: boolean;
  metadata?: Record<string, unknown>;
  last_status?: 'up' | 'down' | 'degraded' | 'unknown';
  last_latency_ms?: number | null;
  last_probed_at?: string | null;
  sla_percent?: number | null;
  total_probes?: number;
  failed_probes?: number;
}

export interface MetricPoint {
  timestamp: string;
  value: number;
  ema: number | null;
  z_score: number | null;
  is_anomaly: boolean;
  is_up: boolean;
}

export interface MetricsQuerySummary {
  latest_value: number | null;
  latest_ema: number | null;
  latest_z_score: number | null;
  p50: number | null;
  p95: number | null;
  p99: number | null;
  sla_percent: number | null;
  anomaly_count: number;
}

export interface ForecastPoint {
  timestamp: string;
  value: number;
  lower: number;
  upper: number;
}

export interface MetricsQueryResponse {
  source_id: string;
  metric_name: string;
  summary: MetricsQuerySummary;
  points: MetricPoint[];
  forecast?: ForecastPoint[];
}

export type AlertConditionType = 'gt' | 'lt' | 'z_score_gt' | 'downtime';
export type AlertSeverity = 'info' | 'warning' | 'critical';

export interface AlertRule {
  id: string;
  source_id: string;
  name: string;
  metric_name: string;
  condition_type: AlertConditionType;
  threshold_value: number;
  severity: AlertSeverity;
  is_enabled: boolean;
  created_at: string;
}

export interface AlertEvent {
  id: string;
  rule_id: string | null;
  source_id?: string;
  severity: AlertSeverity;
  message: string;
  observed_value: number | null;
  acknowledged: boolean;
  triggered_at?: string;
  resolved_at?: string | null;
  created_at?: string;
  timestamp?: string;
}

export interface HealthComponents {
  availability: number;
  latency: number;
  anomaly_rate: number;
  saturation: number;
}

export interface HealthUpdateEvent {
  event: 'health_update';
  timestamp: string;
  health_index: number;
  status: 'healthy' | 'degraded' | 'critical';
  components: HealthComponents;
}

export interface MetricTickEvent {
  event: 'metric_tick';
  timestamp: string;
  source_id: string;
  metric_name: string;
  value: number;
  ema: number | null;
  z_score: number | null;
  is_anomaly: boolean;
  z_threshold: number;
  percentiles?: { p50: number; p95: number; p99: number };
  sla_percent?: number;
}

export interface AlertTriggeredEvent {
  event: 'alert_triggered';
  timestamp: string;
  alert: AlertEvent;
}

export type WsServerEvent =
  | HealthUpdateEvent
  | MetricTickEvent
  | AlertTriggeredEvent
  | { event: 'pong'; timestamp?: string };

export interface InjectSpikeResponse {
  injected_points: number;
  peak_value: number;
  triggered_alerts: number;
  message: string;
}
