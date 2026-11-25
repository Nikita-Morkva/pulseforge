import { useEffect, useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import { EChartBox } from '@/components/EChartBox';
import { api } from '@/lib/api';
import type { HealthUpdateEvent, MetricTickEvent, TimeRange, Widget } from '@/types/api';
import type { ThemePreset } from '@/types/theme';

interface KpiGaugeWidgetProps {
  widget: Widget;
  theme: ThemePreset;
  timeRange: TimeRange;
  health: HealthUpdateEvent | null;
  latestTick: MetricTickEvent | null;
  fallbackSourceId?: string;
}

export function KpiGaugeWidget({
  widget,
  theme,
  timeRange,
  health,
  latestTick,
  fallbackSourceId,
}: KpiGaugeWidgetProps) {
  const metricName = widget.config.metric_name || 'health_index';
  const isHealthGauge = metricName === 'health_index';
  const sourceId = widget.config.source_id || fallbackSourceId;
  const [scalarValue, setScalarValue] = useState<number>(isHealthGauge ? 95 : 0);

  useEffect(() => {
    if (isHealthGauge) {
      if (health) setScalarValue(health.health_index);
      return;
    }
    if (!sourceId) return;

    api
      .queryMetrics({ source_id: sourceId, metric_name: metricName, time_range: timeRange })
      .then((res) => {
        if (res.summary.latest_value !== null) {
          setScalarValue(res.summary.latest_value);
        }
      })
      .catch(() => {});
  }, [isHealthGauge, health, sourceId, metricName, timeRange]);

  useEffect(() => {
    if (!isHealthGauge && latestTick && sourceId === latestTick.source_id && latestTick.metric_name === metricName) {
      setScalarValue(latestTick.value);
    }
  }, [isHealthGauge, latestTick, sourceId, metricName]);

  const maxVal = metricName.includes('latency') ? 500 : 100;
  const unit = widget.config.unit || (isHealthGauge ? 'pts' : '%');

  const option = useMemo<EChartsOption>(() => {
    const val = Number(scalarValue.toFixed(1));
    const color = isHealthGauge
      ? val >= 80
        ? theme.healthy
        : val >= 60
          ? theme.warning
          : theme.anomaly
      : val <= (widget.config.thresholds?.warning ?? maxVal * 0.7)
        ? theme.healthy
        : val <= (widget.config.thresholds?.critical ?? maxVal * 0.9)
          ? theme.warning
          : theme.anomaly;

    return {
      backgroundColor: 'transparent',
      series: [
        {
          type: 'gauge',
          startAngle: 225,
          endAngle: -45,
          min: 0,
          max: maxVal,
          radius: '92%',
          center: ['50%', '56%'],
          progress: {
            show: true,
            width: 12,
            roundCap: true,
            itemStyle: { color },
          },
          pointer: { show: false },
          axisLine: {
            roundCap: true,
            lineStyle: {
              width: 12,
              color: [[1, theme.border]],
            },
          },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: { show: false },
          title: {
            show: true,
            offsetCenter: [0, '32%'],
            fontSize: 11,
            color: theme.textSecondary,
          },
          detail: {
            valueAnimation: true,
            offsetCenter: [0, '-4%'],
            fontSize: 26,
            fontWeight: 700,
            fontFamily: 'JetBrains Mono',
            color: theme.textPrimary,
            formatter: `{value} ${unit}`,
          },
          data: [
            {
              value: val,
              name: isHealthGauge ? (health?.status?.toUpperCase() || 'HEALTH INDEX') : metricName,
            },
          ],
        },
      ],
    };
  }, [scalarValue, theme, isHealthGauge, maxVal, unit, health, metricName, widget.config.thresholds]);

  return <EChartBox option={option} />;
}
