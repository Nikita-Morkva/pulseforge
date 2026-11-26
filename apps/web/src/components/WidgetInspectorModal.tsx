import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Activity, X } from 'lucide-react';
import { api } from '@/lib/api';
import type {
  DataSource,
  MetricPoint,
  MetricTickEvent,
  MetricsQuerySummary,
  TimeRange,
  Widget,
} from '@/types/api';

interface WidgetInspectorModalProps {
  widget: Widget | null;
  onClose: () => void;
  sources: DataSource[];
  zThreshold: number;
  timeRange: TimeRange;
  latestTick: MetricTickEvent | null;
  renderBody: (widget: Widget) => ReactNode;
}

export function WidgetInspectorModal({
  widget,
  onClose,
  sources,
  zThreshold,
  timeRange,
  latestTick,
  renderBody,
}: WidgetInspectorModalProps) {
  const [points, setPoints] = useState<MetricPoint[]>([]);
  const [summary, setSummary] = useState<MetricsQuerySummary | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);

  const sourceId = widget?.config.source_id || sources[0]?.id;
  const metricName = widget?.config.metric_name;
  const supportsMetricStats =
    Boolean(widget && sourceId && metricName) &&
    (widget?.widget_type === 'timeseries' ||
      widget?.widget_type === 'kpi_gauge' ||
      widget?.widget_type === 'bar_distribution');

  useEffect(() => {
    if (!widget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [widget, onClose]);

  useEffect(() => {
    if (!widget || !supportsMetricStats || !sourceId || !metricName) {
      setPoints([]);
      setSummary(null);
      return;
    }

    let cancelled = false;
    setLoadingStats(true);
    api
      .queryMetrics({
        source_id: sourceId,
        metric_name: metricName,
        time_range: timeRange,
        math_transform: {
          type: 'ema_zscore',
          ema_period: widget.config.math_transform?.ema_period ?? 10,
          z_threshold: zThreshold,
        },
      })
      .then((res) => {
        if (!cancelled) {
          setPoints(res.points || []);
          setSummary(res.summary || null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPoints([]);
          setSummary(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingStats(false);
      });

    return () => {
      cancelled = true;
    };
  }, [widget, supportsMetricStats, sourceId, metricName, timeRange, zThreshold]);

  // Append live ticks into inspector stats
  useEffect(() => {
    if (!widget || !supportsMetricStats || !latestTick || !sourceId || !metricName) return;
    if (latestTick.source_id !== sourceId || latestTick.metric_name !== metricName) return;

    setPoints((prev) => {
      if (prev.length > 0 && prev[prev.length - 1].timestamp === latestTick.timestamp) {
        return prev;
      }
      const next: MetricPoint = {
        timestamp: latestTick.timestamp,
        value: latestTick.value,
        ema: latestTick.ema,
        z_score: latestTick.z_score,
        is_anomaly: latestTick.is_anomaly,
        is_up: true,
      };
      return [...prev, next].slice(-180);
    });
  }, [widget, supportsMetricStats, latestTick, sourceId, metricName]);

  const stats = useMemo(() => {
    if (points.length === 0) return null;
    const values = points.map((p) => p.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const mean = values.reduce((acc, v) => acc + v, 0) / values.length;
    const sorted = [...values].sort((a, b) => a - b);
    const p95Idx = Math.min(sorted.length - 1, Math.floor(0.95 * (sorted.length - 1)));
    const p95 = summary?.p95 ?? sorted[p95Idx];
    const anomalies = points.filter((p) =>
      p.z_score !== null && p.z_score !== undefined
        ? Math.abs(p.z_score) > zThreshold
        : p.is_anomaly,
    ).length;

    return { min, max, mean, p95, anomalies };
  }, [points, summary, zThreshold]);

  if (!widget) return null;

  const sourceName = sources.find((s) => s.id === sourceId)?.name;
  const unit = widget.config.unit ? ` ${widget.config.unit}` : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl h-[82vh] flex flex-col rounded-2xl border border-borderSubtle bg-card/95 backdrop-blur-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-borderSubtle bg-elevated/50 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-accentPrimary/15 border border-accentPrimary/40 flex items-center justify-center text-accentPrimary shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-textPrimary truncate">{widget.title}</h2>
                <span className="px-2 py-0.5 rounded bg-elevated border border-borderSubtle text-[10px] font-mono uppercase text-accentPrimary">
                  {widget.widget_type}
                </span>
              </div>
              <p className="text-[11px] font-mono text-textSecondary truncate">
                {sourceName ? `${sourceName} • ` : ''}
                {metricName || 'Live Telemetry View'} • Window: {timeRange}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-textSecondary hover:text-textPrimary hover:bg-elevated transition-colors"
            title="Close Inspector (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Telemetry Stats Strip */}
        {supportsMetricStats && (
          <div className="px-5 py-3 border-b border-borderSubtle bg-elevated/25 grid grid-cols-2 sm:grid-cols-5 gap-2.5 shrink-0">
            {[
              { label: 'Min', value: stats ? `${stats.min.toFixed(2)}${unit}` : '--' },
              { label: 'Max', value: stats ? `${stats.max.toFixed(2)}${unit}` : '--' },
              { label: 'Mean', value: stats ? `${stats.mean.toFixed(2)}${unit}` : '--' },
              { label: 'P95', value: stats ? `${stats.p95.toFixed(2)}${unit}` : '--' },
              {
                label: `Anomalies (>${zThreshold.toFixed(1)}σ)`,
                value: stats ? String(stats.anomalies) : '--',
                highlight: stats && stats.anomalies > 0,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-borderSubtle bg-card/80 px-3 py-2"
              >
                <div className="text-[10px] font-mono uppercase text-textSecondary">
                  {item.label}
                </div>
                <div
                  className={`text-sm font-mono font-bold mt-0.5 ${
                    item.highlight
                      ? 'text-anomaly'
                      : loadingStats
                        ? 'text-textSecondary animate-pulse'
                        : 'text-textPrimary'
                  }`}
                >
                  {item.value}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Zoomed Widget Body */}
        <div className="flex-1 min-h-0 p-5 overflow-hidden">{renderBody(widget)}</div>
      </div>
    </div>
  );
}
