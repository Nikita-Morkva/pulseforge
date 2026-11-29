import type {
  AlertConditionType,
  AlertEvent,
  AlertRule,
  AlertSeverity,
  DashboardDetail,
  DashboardSummary,
  DataSource,
  InjectSpikeResponse,
  MathTransformConfig,
  MetricsQueryResponse,
  TimeRange,
  Widget,
  WidgetConfig,
  WidgetLayout,
  WidgetType,
} from '@/types/api';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || '';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    ...init,
  });

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const errBody = await res.json();
      if (errBody?.detail) detail = String(errBody.detail);
    } catch {
      // ignore non-JSON error bodies
    }
    throw new Error(detail);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return res.json() as Promise<T>;
}

export const api = {
  // Dashboards
  listDashboards: () => request<DashboardSummary[]>('/api/v1/dashboards'),

  getDashboard: (id: string) => request<DashboardDetail>(`/api/v1/dashboards/${id}`),

  createDashboard: (payload: {
    name: string;
    description?: string;
    theme?: string;
    is_default?: boolean;
  }) =>
    request<DashboardDetail>('/api/v1/dashboards', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateDashboard: (
    id: string,
    payload: Partial<{ name: string; description: string; theme: string; is_default: boolean }>,
  ) =>
    request<DashboardDetail>(`/api/v1/dashboards/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteDashboard: (id: string) =>
    request<void>(`/api/v1/dashboards/${id}`, { method: 'DELETE' }),

  // Widgets
  createWidget: (payload: {
    dashboard_id: string;
    title: string;
    widget_type: WidgetType;
    layout: WidgetLayout;
    config: WidgetConfig;
  }) =>
    request<Widget>('/api/v1/widgets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateWidget: (
    id: string,
    payload: Partial<{
      title: string;
      widget_type: WidgetType;
      layout: WidgetLayout;
      config: WidgetConfig;
    }>,
  ) =>
    request<Widget>(`/api/v1/widgets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  batchUpdateLayout: (
    dashboardId: string,
    items: Array<{ id: string; x: number; y: number; w: number; h: number }>,
  ) =>
    request<{ updated: number }>('/api/v1/widgets/batch-layout', {
      method: 'PATCH',
      body: JSON.stringify({ dashboard_id: dashboardId, items }),
    }),

  deleteWidget: (id: string) =>
    request<void>(`/api/v1/widgets/${id}`, { method: 'DELETE' }),

  // Data Sources
  listSources: () => request<DataSource[]>('/api/v1/sources'),

  createSource: (payload: {
    name: string;
    source_type: DataSource['source_type'];
    endpoint_url?: string | null;
    scrape_interval_sec: number;
    is_active?: boolean;
    metadata?: Record<string, unknown>;
  }) =>
    request<DataSource>('/api/v1/sources', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateSource: (
    id: string,
    payload: Partial<{
      name: string;
      endpoint_url: string | null;
      scrape_interval_sec: number;
      is_active: boolean;
    }>,
  ) =>
    request<DataSource>(`/api/v1/sources/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteSource: (id: string) =>
    request<void>(`/api/v1/sources/${id}`, { method: 'DELETE' }),

  probeSource: (id: string) =>
    request<Record<string, unknown>>(`/api/v1/sources/${id}/probe`, {
      method: 'POST',
    }),

  // Metrics & Spike
  queryMetrics: (payload: {
    source_id: string;
    metric_name: string;
    time_range: TimeRange;
    math_transform?: MathTransformConfig;
    forecast_steps?: number;
  }) =>
    request<MetricsQueryResponse>('/api/v1/metrics/query', {
      method: 'POST',
      body: JSON.stringify({ forecast_steps: 6, ...payload }),
    }),

  injectSpike: (payload: {
    source_id: string;
    metric_name?: string;
    magnitude_multiplier?: number;
    duration_points?: number;
  }) =>
    request<InjectSpikeResponse>('/api/v1/metrics/inject-spike', {
      method: 'POST',
      body: JSON.stringify({
        metric_name: 'http_latency_ms',
        magnitude_multiplier: 3.5,
        duration_points: 3,
        ...payload,
      }),
    }),

  // Alerts & Rules
  listAlertRules: () => request<AlertRule[]>('/api/v1/alerts/rules'),

  createAlertRule: (payload: {
    source_id: string;
    name: string;
    metric_name: string;
    condition_type: AlertConditionType;
    threshold_value: number;
    severity?: AlertSeverity;
    is_enabled?: boolean;
  }) =>
    request<AlertRule>('/api/v1/alerts/rules', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAlertRule: (
    id: string,
    payload: Partial<{
      name: string;
      threshold_value: number;
      severity: AlertSeverity;
      is_enabled: boolean;
    }>,
  ) =>
    request<AlertRule>(`/api/v1/alerts/rules/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteAlertRule: (id: string) =>
    request<void>(`/api/v1/alerts/rules/${id}`, { method: 'DELETE' }),

  listAlertEvents: (limit = 50, acknowledged?: boolean) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (acknowledged !== undefined) {
      params.set('acknowledged', String(acknowledged));
    }
    return request<AlertEvent[]>(`/api/v1/alerts/events?${params.toString()}`);
  },

  acknowledgeAlert: (id: string) =>
    request<AlertEvent>(`/api/v1/alerts/events/${id}/acknowledge`, {
      method: 'POST',
    }),

  acknowledgeAlertEvent: (id: string) =>
    request<AlertEvent>(`/api/v1/alerts/events/${id}/acknowledge`, {
      method: 'POST',
    }),

  // Audit Export URL
  getExportUrl: (dashboardId: string, format: 'pdf' | 'csv' | 'json', timeRange: TimeRange) => {
    const params = new URLSearchParams({
      dashboard_id: dashboardId,
      format,
      time_range: timeRange,
    });
    return `${API_BASE}/api/v1/reports/export?${params.toString()}`;
  },
};
