import { useMemo } from 'react';
import type { EChartsOption } from 'echarts';
import { EChartBox } from '@/components/EChartBox';
import type { DataSource, Widget } from '@/types/api';
import type { ThemePreset } from '@/types/theme';

interface TopologyGraphWidgetProps {
  widget: Widget;
  theme: ThemePreset;
  sources: DataSource[];
}

export function TopologyGraphWidget({ widget, theme, sources }: TopologyGraphWidgetProps) {
  const option = useMemo<EChartsOption>(() => {
    const activeSources = sources.length > 0 ? sources : [];
    const centerNode = {
      id: 'pulseforge-core',
      name: 'PulseForge Core',
      x: 300,
      y: 160,
      symbolSize: 44,
      value: 'Telemetry Engine',
      itemStyle: {
        color: theme.accentPrimary,
        borderColor: theme.cardBg,
        borderWidth: 3,
        shadowBlur: 16,
        shadowColor: theme.accentPrimary,
      },
      label: {
        show: true,
        position: 'bottom' as const,
        color: theme.textPrimary,
        fontSize: 11,
        fontWeight: 600,
      },
    };

    const radius = 125;
    const sourceNodes = activeSources.map((src, idx) => {
      const angle = (idx / Math.max(activeSources.length, 1)) * Math.PI * 2 - Math.PI / 2;
      const x = 300 + Math.cos(angle) * radius * 1.45;
      const y = 160 + Math.sin(angle) * radius;

      const status = src.last_status || (src.is_active ? 'up' : 'unknown');
      const color =
        status === 'up'
          ? theme.healthy
          : status === 'degraded'
            ? theme.warning
            : status === 'down'
              ? theme.anomaly
              : theme.textSecondary;

      const latencyStr =
        src.last_latency_ms !== null && src.last_latency_ms !== undefined
          ? `${src.last_latency_ms.toFixed(1)} ms`
          : src.source_type;

      return {
        id: src.id,
        name: src.name,
        x,
        y,
        symbolSize: 30,
        value: `${status.toUpperCase()} • ${latencyStr}`,
        itemStyle: {
          color,
          borderColor: theme.cardBg,
          borderWidth: 2,
          shadowBlur: 10,
          shadowColor: color,
        },
        label: {
          show: true,
          position: 'bottom' as const,
          color: theme.textPrimary,
          fontSize: 10,
          formatter: `${src.name}\n{lat|${latencyStr}}`,
          rich: {
            lat: {
              color: theme.textSecondary,
              fontSize: 9,
              fontFamily: 'JetBrains Mono',
            },
          },
        },
      };
    });

    const links = activeSources.map((src) => {
      const isDown = src.last_status === 'down';
      return {
        source: src.id,
        target: 'pulseforge-core',
        lineStyle: {
          color: isDown ? theme.anomaly : theme.accentPrimary,
          width: isDown ? 2 : 1.5,
          curveness: 0.14,
          type: isDown ? ('dashed' as const) : ('solid' as const),
          opacity: 0.75,
        },
      };
    });

    // Optional custom links from config
    if (widget.config.links?.length) {
      for (const l of widget.config.links) {
        links.push({
          source: l.source,
          target: l.target,
          lineStyle: {
            color: theme.accentSecondary,
            width: 1.5,
            curveness: 0.1,
            type: 'solid' as const,
            opacity: 0.6,
          },
        });
      }
    }

    return {
      backgroundColor: 'transparent',
      tooltip: {
        backgroundColor: theme.elevatedBg,
        borderColor: theme.border,
        textStyle: { color: theme.textPrimary, fontSize: 11, fontFamily: 'JetBrains Mono' },
      },
      series: [
        {
          type: 'graph',
          layout: 'none',
          roam: true,
          edgeSymbol: ['none', 'arrow'],
          edgeSymbolSize: [4, 7],
          data: [centerNode, ...sourceNodes],
          links,
          emphasis: {
            focus: 'adjacency',
            lineStyle: { width: 3 },
          },
        },
      ],
    };
  }, [sources, theme, widget.config.links]);

  return <EChartBox option={option} />;
}
