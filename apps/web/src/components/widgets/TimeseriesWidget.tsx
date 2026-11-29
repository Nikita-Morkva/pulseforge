import { useEffect, useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import { EChartBox } from '@/components/EChartBox';
import { api } from '@/lib/api';
import type { ForecastPoint, MetricPoint, MetricTickEvent, TimeRange, Widget } from '@/types/api';
import type { ThemePreset } from '@/types/theme';

interface TimeseriesWidgetProps {
  widget: Widget;
  theme: ThemePreset;
  zThreshold: number;
  timeRange: TimeRange;
  latestTick: MetricTickEvent | null;
  fallbackSourceId?: string;
}

export function TimeseriesWidget({
  widget,
  theme,
  zThreshold,
  timeRange,
  latestTick,
  fallbackSourceId,
}: TimeseriesWidgetProps) {
  const [points, setPoints] = useState<MetricPoint[]>([]);
  const [forecast, setForecast] = useState<ForecastPoint[]>([]);
  const [showForecast, setShowForecast] = useState(true);
  const [loading, setLoading] = useState(true);

  const sourceId = widget.config.source_id || fallbackSourceId;
  const metricName = widget.config.metric_name || 'http_latency_ms';
  const emaPeriod = widget.config.math_transform?.ema_period ?? 10;

  useEffect(() => {
    if (!sourceId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api
      .queryMetrics({
        source_id: sourceId,
        metric_name: metricName,
        time_range: timeRange,
        math_transform: {
          type: 'ema_zscore',
          ema_period: emaPeriod,
          z_threshold: zThreshold,
        },
      })
      .then((res) => {
        if (!cancelled) {
          setPoints(res.points || []);
          setForecast(res.forecast || []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPoints([]);
          setForecast([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [sourceId, metricName, timeRange, emaPeriod]);

  // Append live WebSocket ticks for matching source + metric
  useEffect(() => {
    if (!latestTick || !sourceId) return;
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
      const updated = [...prev, next];
      return updated.length > 180 ? updated.slice(updated.length - 180) : updated;
    });
  }, [latestTick, sourceId, metricName]);

  const option = useMemo<EChartsOption>(() => {
    const activeForecast = showForecast ? forecast : [];
    const formatTs = (ts: string) => {
      const d = new Date(ts);
      return Number.isNaN(d.getTime())
        ? ts
        : d.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    };

    const labels = [
      ...points.map((p) => formatTs(p.timestamp)),
      ...activeForecast.map((f) => `+${formatTs(f.timestamp)}`),
    ];

    const padNulls = activeForecast.map(() => null);
    const rawSeries = [...points.map((p) => Number(p.value.toFixed(2))), ...padNulls];
    const emaSeries = [...points.map((p) => (p.ema !== null ? Number(p.ema.toFixed(2)) : null)), ...padNulls];

    // Re-evaluate Z-Score threshold live from What-If slider
    const anomalySeries = [
      ...points.map((p) => {
        const isAnom =
          p.z_score !== null && p.z_score !== undefined
            ? Math.abs(p.z_score) > zThreshold
            : p.is_anomaly;
        return isAnom ? Number(p.value.toFixed(2)) : null;
      }),
      ...padNulls,
    ];

    const lastVal = points.length > 0 ? Number(points[points.length - 1].value.toFixed(2)) : null;
    const prefixNulls = points.length > 1 ? points.slice(0, -1).map(() => null) : [];
    const forecastSeries =
      activeForecast.length > 0 && points.length > 0
        ? [...prefixNulls, lastVal, ...activeForecast.map((f) => Number(f.value.toFixed(2)))]
        : [];
    const upperSeries =
      activeForecast.length > 0 && points.length > 0
        ? [...prefixNulls, lastVal, ...activeForecast.map((f) => Number(f.upper.toFixed(2)))]
        : [];
    const lowerSeries =
      activeForecast.length > 0 && points.length > 0
        ? [...prefixNulls, lastVal, ...activeForecast.map((f) => Number(f.lower.toFixed(2)))]
        : [];

    return {
      animationDuration: 300,
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        backgroundColor: theme.elevatedBg,
        borderColor: theme.border,
        textStyle: { color: theme.textPrimary, fontSize: 11, fontFamily: 'JetBrains Mono' },
      },
      legend: {
        top: 0,
        right: 4,
        textStyle: { color: theme.textSecondary, fontSize: 10 },
        itemWidth: 12,
        itemHeight: 8,
      },
      grid: { top: 28, right: 12, bottom: 22, left: 42 },
      xAxis: {
        type: 'category',
        data: labels,
        boundaryGap: false,
        axisLine: { lineStyle: { color: theme.border } },
        axisLabel: { color: theme.textSecondary, fontSize: 10, fontFamily: 'JetBrains Mono' },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: theme.border, type: 'dashed', opacity: 0.6 } },
        axisLabel: { color: theme.textSecondary, fontSize: 10, fontFamily: 'JetBrains Mono' },
      },
      series: [
        {
          name: metricName,
          type: 'line',
          data: rawSeries,
          smooth: 0.25,
          showSymbol: false,
          lineStyle: { color: theme.accentPrimary, width: 2 },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: `${theme.accentPrimary}44` },
                { offset: 1, color: `${theme.accentPrimary}05` },
              ],
            },
          },
        },
        {
          name: `EMA(${emaPeriod})`,
          type: 'line',
          data: emaSeries,
          smooth: 0.3,
          showSymbol: false,
          lineStyle: { color: theme.accentSecondary, width: 1.75, type: 'dashed' },
        },
        {
          name: `Anomaly (|z|>${zThreshold.toFixed(1)})`,
          type: 'scatter',
          data: anomalySeries,
          symbolSize: 9,
          itemStyle: {
            color: theme.anomaly,
            borderColor: theme.cardBg,
            borderWidth: 1.5,
            shadowBlur: 10,
            shadowColor: theme.anomaly,
          },
          z: 10,
        },
        ...(forecastSeries.length > 0
          ? [
              {
                name: 'Forecast (OLS)',
                type: 'line' as const,
                data: forecastSeries,
                showSymbol: false,
                lineStyle: { color: theme.healthy, width: 2, type: 'dashed' as const },
              },
              {
                name: '95% CI Upper',
                type: 'line' as const,
                data: upperSeries,
                showSymbol: false,
                lineStyle: { color: theme.healthy, width: 1, type: 'dotted' as const, opacity: 0.45 },
              },
              {
                name: '95% CI Lower',
                type: 'line' as const,
                data: lowerSeries,
                showSymbol: false,
                lineStyle: { color: theme.healthy, width: 1, type: 'dotted' as const, opacity: 0.45 },
              },
            ]
          : []),
      ],
    };
  }, [points, forecast, showForecast, theme, zThreshold, metricName, emaPeriod]);

  if (!sourceId) {
    return (
      <div className="h-full flex items-center justify-center text-xs text-textSecondary">
        No data source bound to this widget.
      </div>
    );
  }

  if (loading && points.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-xs font-mono text-textSecondary animate-pulse">
        Loading telemetry stream...
      </div>
    );
  }

  return (
    <div className="relative h-full w-full">
      {forecast.length > 0 && (
        <button
          type="button"
          onClick={() => setShowForecast((v) => !v)}
          className={`absolute top-0 left-1 z-20 px-2 py-0.5 rounded-md text-[10px] font-mono border transition-colors ${
            showForecast
              ? 'bg-healthy/15 text-healthy border-healthy/40'
              : 'bg-elevated/80 text-textSecondary border-borderSubtle hover:text-textPrimary'
          }`}
          title="Toggle OLS Linear Trend Forecast + 95% CI"
        >
          {showForecast ? 'Forecast ON' : 'Forecast OFF'}
        </button>
      )}
      <EChartBox option={option} />
    </div>
  );
}
