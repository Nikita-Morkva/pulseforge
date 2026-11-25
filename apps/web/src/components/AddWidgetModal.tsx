import { useEffect, useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import {
  Activity,
  BarChart3,
  BellRing,
  CheckCircle2,
  Gauge,
  Network,
  ShieldCheck,
  X,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import { EChartBox } from '@/components/EChartBox';
import { api } from '@/lib/api';
import { AVAILABLE_METRICS } from '@/lib/templates';
import type {
  DataSource,
  MetricPoint,
  TimeRange,
  Widget,
  WidgetType,
} from '@/types/api';
import type { ThemePreset } from '@/types/theme';

interface AddWidgetModalProps {
  isOpen: boolean;
  onClose: () => void;
  dashboardId: string;
  sources: DataSource[];
  theme: ThemePreset;
  timeRange: TimeRange;
  onCreated: (widget: Widget) => void;
}

const WIDGET_TYPES: Array<{
  type: WidgetType;
  label: string;
  desc: string;
  icon: typeof Activity;
  defaultSize: { w: number; h: number; minW: number; minH: number };
}> = [
  {
    type: 'timeseries',
    label: 'Time Series + EMA',
    desc: 'Line/area telemetry with dashed EMA & anomaly markers',
    icon: Activity,
    defaultSize: { w: 6, h: 4, minW: 3, minH: 3 },
  },
  {
    type: 'kpi_gauge',
    label: 'KPI Radial Gauge',
    desc: '270° radial gauge for Health Index or scalar metric',
    icon: Gauge,
    defaultSize: { w: 3, h: 4, minW: 2, minH: 3 },
  },
  {
    type: 'bar_distribution',
    label: 'P50/P95/P99 Bars',
    desc: 'Latency & distribution percentile comparison',
    icon: BarChart3,
    defaultSize: { w: 5, h: 4, minW: 3, minH: 3 },
  },
  {
    type: 'topology_graph',
    label: 'Service Topology',
    desc: 'Live node-link dependency graph colored by status',
    icon: Network,
    defaultSize: { w: 6, h: 4, minW: 4, minH: 3 },
  },
  {
    type: 'alert_feed',
    label: 'Alert Feed',
    desc: 'Real-time incident stream with 1-click Acknowledge',
    icon: BellRing,
    defaultSize: { w: 5, h: 4, minW: 3, minH: 3 },
  },
  {
    type: 'sla_summary',
    label: 'SLA Summary',
    desc: 'Uptime %, probe counts & error budget bars',
    icon: ShieldCheck,
    defaultSize: { w: 4, h: 4, minW: 3, minH: 3 },
  },
];

export function AddWidgetModal({
  isOpen,
  onClose,
  dashboardId,
  sources,
  theme,
  timeRange,
  onCreated,
}: AddWidgetModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [sourceId, setSourceId] = useState<string>('');
  const [metricName, setMetricName] = useState<string>('http_latency_ms');
  const [widgetType, setWidgetType] = useState<WidgetType>('timeseries');
  const [title, setTitle] = useState<string>('API Latency (EMA + Z-Score)');
  const [unit, setUnit] = useState<string>('ms');

  const [enableEma, setEnableEma] = useState(true);
  const [emaPeriod, setEmaPeriod] = useState(10);
  const [enableZScore, setEnableZScore] = useState(true);
  const [zThreshold, setZThreshold] = useState(2.5);

  const [previewPoints, setPreviewPoints] = useState<MetricPoint[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setStep(1);
      if (sources.length > 0 && !sourceId) {
        setSourceId(sources[0].id);
      }
    }
  }, [isOpen, sources, sourceId]);

  useEffect(() => {
    if (!isOpen || step !== 3 || !sourceId) return;
    setPreviewLoading(true);
    api
      .queryMetrics({
        source_id: sourceId,
        metric_name: metricName === 'health_index' ? 'http_latency_ms' : metricName,
        time_range: timeRange,
        math_transform: {
          type: enableZScore ? 'ema_zscore' : enableEma ? 'ema' : 'raw',
          ema_period: emaPeriod,
          z_threshold: zThreshold,
        },
      })
      .then((res) => setPreviewPoints(res.points || []))
      .catch(() => setPreviewPoints([]))
      .finally(() => setPreviewLoading(false));
  }, [isOpen, step, sourceId, metricName, timeRange, enableEma, emaPeriod, enableZScore, zThreshold]);

  const previewOption = useMemo<EChartsOption>(() => {
    const labels = previewPoints.map((p) =>
      new Date(p.timestamp).toLocaleTimeString([], {
        hour12: false,
        minute: '2-digit',
        second: '2-digit',
      }),
    );
    const raw = previewPoints.map((p) => Number(p.value.toFixed(2)));
    const ema = previewPoints.map((p) => (p.ema !== null ? Number(p.ema.toFixed(2)) : null));
    const anom = previewPoints.map((p) =>
      enableZScore && p.z_score !== null && Math.abs(p.z_score) > zThreshold
        ? Number(p.value.toFixed(2))
        : null,
    );

    return {
      backgroundColor: 'transparent',
      grid: { top: 20, right: 12, bottom: 24, left: 40 },
      tooltip: { trigger: 'axis' },
      xAxis: {
        type: 'category',
        data: labels,
        axisLabel: { color: theme.textSecondary, fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: theme.border, type: 'dashed', opacity: 0.5 } },
        axisLabel: { color: theme.textSecondary, fontSize: 10 },
      },
      series: [
        {
          name: metricName,
          type: 'line',
          data: raw,
          smooth: 0.25,
          showSymbol: false,
          lineStyle: { color: theme.accentPrimary, width: 2 },
        },
        ...(enableEma
          ? [
              {
                name: `EMA(${emaPeriod})`,
                type: 'line' as const,
                data: ema,
                smooth: 0.3,
                showSymbol: false,
                lineStyle: { color: theme.accentSecondary, width: 1.5, type: 'dashed' as const },
              },
            ]
          : []),
        ...(enableZScore
          ? [
              {
                name: 'Anomalies',
                type: 'scatter' as const,
                data: anom,
                symbolSize: 8,
                itemStyle: { color: theme.anomaly },
              },
            ]
          : []),
      ],
    };
  }, [previewPoints, theme, metricName, enableEma, emaPeriod, enableZScore, zThreshold]);

  if (!isOpen) return null;

  const handleSave = async () => {
    setSaving(true);
    try {
      const meta = WIDGET_TYPES.find((w) => w.type === widgetType) || WIDGET_TYPES[0];
      const created = await api.createWidget({
        dashboard_id: dashboardId,
        title: title.trim() || `${metricName} (${meta.label})`,
        widget_type: widgetType,
        layout: {
          x: 0,
          y: 0,
          ...meta.defaultSize,
        },
        config: {
          source_id: sourceId || undefined,
          metric_name: metricName,
          time_range: timeRange,
          unit,
          math_transform: {
            type: enableZScore ? 'ema_zscore' : enableEma ? 'ema' : 'raw',
            ema_period: emaPeriod,
            z_threshold: zThreshold,
          },
        },
      });
      onCreated(created);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl rounded-2xl border border-borderSubtle bg-card shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-borderSubtle bg-elevated/50 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-textPrimary">
              3-Step Zero-Query Visual Pipeline
            </h2>
            <p className="text-xs text-textSecondary">
              Build and preview telemetry widgets without writing SQL or PromQL
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-borderSubtle text-textSecondary hover:text-textPrimary"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Stepper */}
        <div className="px-5 py-2.5 border-b border-borderSubtle bg-canvas/50 flex items-center gap-4 text-xs font-medium">
          {[
            { num: 1, label: '1. Select Source' },
            { num: 2, label: '2. Metric & Type' },
            { num: 3, label: '3. Math Transform & Preview' },
          ].map((s) => (
            <button
              key={s.num}
              type="button"
              onClick={() => setStep(s.num as 1 | 2 | 3)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-colors ${
                step === s.num
                  ? 'bg-accentPrimary/15 text-accentPrimary border border-accentPrimary/30'
                  : step > s.num
                    ? 'text-healthy'
                    : 'text-textSecondary'
              }`}
            >
              {step > s.num && <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>{s.label}</span>
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto flex-1">
          {step === 1 && (
            <div className="space-y-3">
              <p className="text-xs text-textSecondary">
                Choose a live telemetry source or HTTP endpoint prober:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {sources.map((src) => {
                  const selected = src.id === sourceId;
                  return (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => setSourceId(src.id)}
                      className={`text-left p-3.5 rounded-xl border transition-all ${
                        selected
                          ? 'border-accentPrimary bg-accentPrimary/10 shadow-sm'
                          : 'border-borderSubtle bg-elevated/40 hover:border-textSecondary/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-xs text-textPrimary">{src.name}</span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-card border border-borderSubtle text-accentPrimary uppercase">
                          {src.source_type}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-textSecondary mt-1 truncate">
                        {src.endpoint_url || `Simulator • ${src.scrape_interval_sec}s interval`}
                      </p>
                    </button>
                  );
                })}
              </div>
              {sources.length === 0 && (
                <div className="text-xs text-warning p-3 rounded-lg border border-warning/30 bg-warning/10">
                  No data sources available yet. Open "Sources" in the top bar to add one.
                </div>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-1">
                  <label className="block text-xs font-medium text-textSecondary mb-1">
                    Metric Stream
                  </label>
                  <select
                    value={metricName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMetricName(val);
                      const found = AVAILABLE_METRICS.find((m) => m.name === val);
                      if (found) {
                        setUnit(found.unit);
                        setTitle(`${found.label} Monitor`);
                      }
                    }}
                    className="w-full bg-elevated border border-borderSubtle rounded-lg px-2.5 py-2 text-xs text-textPrimary"
                  >
                    {AVAILABLE_METRICS.map((m) => (
                      <option key={m.name} value={m.name}>
                        {m.label} ({m.name})
                      </option>
                    ))}
                    <option value="health_index">System Health Index (H)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-textSecondary mb-1">
                    Widget Title
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full bg-elevated border border-borderSubtle rounded-lg px-2.5 py-2 text-xs text-textPrimary"
                    placeholder="Widget title..."
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-textSecondary mb-1">
                    Display Unit
                  </label>
                  <input
                    type="text"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full bg-elevated border border-borderSubtle rounded-lg px-2.5 py-2 text-xs font-mono text-textPrimary"
                    placeholder="ms, %, pts"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-textSecondary mb-2">
                  Visualization Type
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {WIDGET_TYPES.map((w) => {
                    const Icon = w.icon;
                    const active = widgetType === w.type;
                    return (
                      <button
                        key={w.type}
                        type="button"
                        onClick={() => setWidgetType(w.type)}
                        className={`text-left p-3 rounded-xl border transition-all ${
                          active
                            ? 'border-accentPrimary bg-accentPrimary/10'
                            : 'border-borderSubtle bg-elevated/40 hover:border-textSecondary/40'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-xs font-semibold text-textPrimary">
                          <Icon className={`w-4 h-4 ${active ? 'text-accentPrimary' : 'text-textSecondary'}`} />
                          <span>{w.label}</span>
                        </div>
                        <p className="text-[11px] text-textSecondary mt-1 leading-snug">{w.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
              {/* Left: Math Controls */}
              <div className="lg:col-span-2 space-y-4">
                <div className="p-3.5 rounded-xl border border-borderSubtle bg-elevated/40 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-textPrimary">EMA Smoothing</span>
                    <input
                      type="checkbox"
                      checked={enableEma}
                      onChange={(e) => setEnableEma(e.target.checked)}
                      className="accent-[var(--accent-primary)]"
                    />
                  </div>
                  {enableEma && (
                    <div>
                      <div className="flex justify-between text-[11px] font-mono text-textSecondary mb-1">
                        <span>Window Period (N)</span>
                        <span className="text-textPrimary">{emaPeriod}</span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={50}
                        step={1}
                        value={emaPeriod}
                        onChange={(e) => setEmaPeriod(Number(e.target.value))}
                        className="w-full accent-[var(--accent-primary)]"
                      />
                    </div>
                  )}
                </div>

                <div className="p-3.5 rounded-xl border border-borderSubtle bg-elevated/40 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-textPrimary">
                      Z-Score Anomaly Detection
                    </span>
                    <input
                      type="checkbox"
                      checked={enableZScore}
                      onChange={(e) => setEnableZScore(e.target.checked)}
                      className="accent-[var(--anomaly-color)]"
                    />
                  </div>
                  {enableZScore && (
                    <div>
                      <div className="flex justify-between text-[11px] font-mono text-textSecondary mb-1">
                        <span>Threshold (σ)</span>
                        <span className="text-anomaly">{zThreshold.toFixed(1)}σ</span>
                      </div>
                      <input
                        type="range"
                        min={1.5}
                        max={3.5}
                        step={0.1}
                        value={zThreshold}
                        onChange={(e) => setZThreshold(Number(e.target.value))}
                        className="w-full accent-[var(--anomaly-color)]"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Live ECharts Preview */}
              <div className="lg:col-span-3 rounded-xl border border-borderSubtle bg-canvas/80 p-3 flex flex-col min-h-[240px]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-textSecondary">
                    Live Pipeline Preview
                  </span>
                  <span className="text-[11px] font-mono text-accentPrimary">
                    {previewPoints.length} pts
                  </span>
                </div>
                <div className="flex-1 min-h-[190px]">
                  {previewLoading ? (
                    <div className="h-full flex items-center justify-center text-xs font-mono text-textSecondary animate-pulse">
                      Evaluating math pipeline...
                    </div>
                  ) : (
                    <EChartBox option={previewOption} />
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-borderSubtle bg-elevated/40 flex items-center justify-between">
          <button
            type="button"
            onClick={() => (step > 1 ? setStep((s) => (s - 1) as 1 | 2 | 3) : onClose())}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-elevated hover:bg-borderSubtle text-textPrimary border border-borderSubtle"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{step === 1 ? 'Cancel' : 'Back'}</span>
          </button>

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s + 1) as 1 | 2 | 3)}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-accentPrimary text-slate-950 hover:opacity-90"
            >
              <span>Next Step</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-healthy text-slate-950 hover:opacity-90 disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{saving ? 'Adding...' : 'Add to Dashboard'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
