import { useEffect, useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import { EChartBox } from '@/components/EChartBox';
import { api } from '@/lib/api';
import type { MetricTickEvent, TimeRange, Widget } from '@/types/api';
import type { ThemePreset } from '@/types/theme';

interface BarDistributionWidgetProps {
  widget: Widget;
  theme: ThemePreset;
  timeRange: TimeRange;
  latestTick: MetricTickEvent | null;
  fallbackSourceId?: string;
}

export function BarDistributionWidget({
  widget,
  theme,
  timeRange,
  latestTick,
  fallbackSourceId,
}: BarDistributionWidgetProps) {
  const sourceId = widget.config.source_id || fallbackSourceId;
  const metricName = widget.config.metric_name || 'http_latency_ms';
  const [percentiles, setPercentiles] = useState<{ p50: number; p95: number; p99: number }>({
    p50: 0,
    p95: 0,
    p99: 0,
  });

  useEffect(() => {
    if (!sourceId) return;
    api
      .queryMetrics({ source_id: sourceId, metric_name: metricName, time_range: timeRange })
      .then((res) => {
        setPercentiles({
          p50: Number((res.summary.p50 ?? 0).toFixed(1)),
          p95: Number((res.summary.p95 ?? 0).toFixed(1)),
          p99: Number((res.summary.p99 ?? 0).toFixed(1)),
        });
      })
      .catch(() => {});
  }, [sourceId, metricName, timeRange]);

  useEffect(() => {
    if (
      latestTick &&
      latestTick.percentiles &&
      sourceId === latestTick.source_id &&
      latestTick.metric_name === metricName
    ) {
      setPercentiles({
        p50: Number(latestTick.percentiles.p50.toFixed(1)),
        p95: Number(latestTick.percentiles.p95.toFixed(1)),
        p99: Number(latestTick.percentiles.p99.toFixed(1)),
      });
    }
  }, [latestTick, sourceId, metricName]);

  const option = useMemo<EChartsOption>(
    () => ({
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: theme.elevatedBg,
        borderColor: theme.border,
        textStyle: { color: theme.textPrimary, fontSize: 11, fontFamily: 'JetBrains Mono' },
      },
      grid: { top: 22, right: 16, bottom: 26, left: 42 },
      xAxis: {
        type: 'category',
        data: ['P50 (Median)', 'P95', 'P99 (Tail)'],
        axisLine: { lineStyle: { color: theme.border } },
        axisLabel: { color: theme.textSecondary, fontSize: 11, fontFamily: 'JetBrains Mono' },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: theme.border, type: 'dashed', opacity: 0.6 } },
        axisLabel: { color: theme.textSecondary, fontSize: 10, fontFamily: 'JetBrains Mono' },
      },
      series: [
        {
          name: metricName,
          type: 'bar',
          barWidth: '46%',
          data: [
            { value: percentiles.p50, itemStyle: { color: theme.healthy, borderRadius: [6, 6, 0, 0] } },
            { value: percentiles.p95, itemStyle: { color: theme.accentPrimary, borderRadius: [6, 6, 0, 0] } },
            { value: percentiles.p99, itemStyle: { color: theme.anomaly, borderRadius: [6, 6, 0, 0] } },
          ],
          label: {
            show: true,
            position: 'top',
            color: theme.textPrimary,
            fontFamily: 'JetBrains Mono',
            fontSize: 11,
            formatter: `{c}${widget.config.unit ? ` ${widget.config.unit}` : ''}`,
          },
        },
      ],
    }),
    [percentiles, theme, metricName, widget.config.unit],
  );

  return <EChartBox option={option} />;
}
