import { useMemo, useRef, useState } from 'react';
import { Responsive, WidthProvider, type Layout } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';
import { WidgetCard } from '@/components/WidgetCard';
import { WidgetInspectorModal } from '@/components/WidgetInspectorModal';
import { TimeseriesWidget } from '@/components/widgets/TimeseriesWidget';
import { KpiGaugeWidget } from '@/components/widgets/KpiGaugeWidget';
import { BarDistributionWidget } from '@/components/widgets/BarDistributionWidget';
import { TopologyGraphWidget } from '@/components/widgets/TopologyGraphWidget';
import { AlertFeedWidget } from '@/components/widgets/AlertFeedWidget';
import { SlaSummaryWidget } from '@/components/widgets/SlaSummaryWidget';
import { api } from '@/lib/api';
import type {
  AlertEvent,
  DataSource,
  HealthUpdateEvent,
  MetricTickEvent,
  TimeRange,
  Widget,
} from '@/types/api';
import type { ThemePreset } from '@/types/theme';

const ResponsiveGridLayout = WidthProvider(Responsive);

interface DashboardGridProps {
  dashboardId: string;
  widgets: Widget[];
  sources: DataSource[];
  alerts: AlertEvent[];
  theme: ThemePreset;
  zThreshold: number;
  timeRange: TimeRange;
  health: HealthUpdateEvent | null;
  latestTick: MetricTickEvent | null;
  isKiosk: boolean;
  onDuplicateWidget?: (widget: Widget) => void;
  onDeleteWidget: (widgetId: string) => void;
  onAcknowledgeAlert: (alertId: string) => void;
  onLayoutPersisted?: (items: Array<{ id: string; x: number; y: number; w: number; h: number }>) => void;
}

export function DashboardGrid({
  dashboardId,
  widgets,
  sources,
  alerts,
  theme,
  zThreshold,
  timeRange,
  health,
  latestTick,
  isKiosk,
  onDuplicateWidget,
  onDeleteWidget,
  onAcknowledgeAlert,
  onLayoutPersisted,
}: DashboardGridProps) {
  const [inspectedWidget, setInspectedWidget] = useState<Widget | null>(null);
  const debounceRef = useRef<number | null>(null);
  const lastSignatureRef = useRef<string>('');

  const layouts = useMemo(() => {
    const lg: Layout[] = widgets.map((w) => ({
      i: w.id,
      x: w.layout.x,
      y: w.layout.y,
      w: w.layout.w,
      h: w.layout.h,
      minW: w.layout.minW ?? 2,
      minH: w.layout.minH ?? 2,
    }));
    return { lg, md: lg, sm: lg };
  }, [widgets]);

  const handleLayoutChange = (currentLayout: Layout[]) => {
    if (isKiosk || widgets.length === 0) return;

    const items = currentLayout.map((l) => ({
      id: l.i,
      x: l.x,
      y: l.y,
      w: l.w,
      h: l.h,
    }));

    const signature = JSON.stringify(items);
    if (signature === lastSignatureRef.current) return;

    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
    }

    debounceRef.current = window.setTimeout(() => {
      lastSignatureRef.current = signature;
      api
        .batchUpdateLayout(dashboardId, items)
        .then(() => onLayoutPersisted?.(items))
        .catch(() => {
          // ignore transient network errors
        });
    }, 400);
  };

  const fallbackSourceId = sources[0]?.id;

  const renderWidgetBody = (widget: Widget) => {
    switch (widget.widget_type) {
      case 'timeseries':
        return (
          <TimeseriesWidget
            widget={widget}
            theme={theme}
            zThreshold={zThreshold}
            timeRange={timeRange}
            latestTick={latestTick}
            fallbackSourceId={fallbackSourceId}
          />
        );
      case 'kpi_gauge':
        return (
          <KpiGaugeWidget
            widget={widget}
            theme={theme}
            timeRange={timeRange}
            health={health}
            latestTick={latestTick}
            fallbackSourceId={fallbackSourceId}
          />
        );
      case 'bar_distribution':
        return (
          <BarDistributionWidget
            widget={widget}
            theme={theme}
            timeRange={timeRange}
            latestTick={latestTick}
            fallbackSourceId={fallbackSourceId}
          />
        );
      case 'topology_graph':
        return <TopologyGraphWidget widget={widget} theme={theme} sources={sources} />;
      case 'alert_feed':
        return (
          <AlertFeedWidget
            widget={widget}
            alerts={alerts}
            onAcknowledge={onAcknowledgeAlert}
          />
        );
      case 'sla_summary':
        return <SlaSummaryWidget widget={widget} sources={sources} />;
      default:
        return (
          <div className="h-full flex items-center justify-center text-xs text-textSecondary">
            Unsupported widget type: {widget.widget_type}
          </div>
        );
    }
  };

  if (widgets.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 px-4 text-center">
        <div className="w-12 h-12 rounded-2xl bg-accentPrimary/10 border border-accentPrimary/30 flex items-center justify-center text-accentPrimary mb-3">
          <span className="text-xl font-bold">+</span>
        </div>
        <h3 className="text-sm font-semibold text-textPrimary">Empty Mission-Control Canvas</h3>
        <p className="text-xs text-textSecondary max-w-sm mt-1">
          Click <strong>Add Widget</strong> in the top bar to build your first telemetry chart with
          the 3-step Zero-Query Visual Pipeline.
        </p>
      </div>
    );
  }

  return (
    <div className="p-3 sm:p-4">
      <ResponsiveGridLayout
        className="layout"
        layouts={layouts}
        breakpoints={{ lg: 1200, md: 996, sm: 768, xs: 480, xxs: 0 }}
        cols={{ lg: 12, md: 12, sm: 6, xs: 4, xxs: 2 }}
        rowHeight={70}
        margin={[12, 12]}
        isDraggable={!isKiosk}
        isResizable={!isKiosk}
        draggableHandle=".widget-drag-handle"
        onLayoutChange={handleLayoutChange}
      >
        {widgets.map((widget) => {
          const isAnomWidget =
            widget.widget_type === 'alert_feed' && alerts.some((a) => !a.acknowledged && a.severity === 'critical');

          return (
            <div key={widget.id}>
              <WidgetCard
                widget={widget}
                isKiosk={isKiosk}
                statusColor={isAnomWidget ? 'anomaly' : 'healthy'}
                subtitle={widget.config.metric_name}
                onInspect={setInspectedWidget}
                onDuplicate={onDuplicateWidget}
                onDelete={onDeleteWidget}
              >
                {renderWidgetBody(widget)}
              </WidgetCard>
            </div>
          );
        })}
      </ResponsiveGridLayout>

      <WidgetInspectorModal
        widget={inspectedWidget}
        onClose={() => setInspectedWidget(null)}
        sources={sources}
        zThreshold={zThreshold}
        timeRange={timeRange}
        latestTick={latestTick}
        renderBody={renderWidgetBody}
      />
    </div>
  );
}
