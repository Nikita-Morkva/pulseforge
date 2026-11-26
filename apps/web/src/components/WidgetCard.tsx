import { Copy, GripVertical, Maximize2, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Widget } from '@/types/api';

interface WidgetCardProps {
  widget: Widget;
  isKiosk: boolean;
  statusColor?: 'healthy' | 'warning' | 'anomaly';
  subtitle?: string;
  onInspect?: (widget: Widget) => void;
  onDuplicate?: (widget: Widget) => void;
  onDelete: (widgetId: string) => void;
  children: ReactNode;
}

export function WidgetCard({
  widget,
  isKiosk,
  statusColor = 'healthy',
  subtitle,
  onInspect,
  onDuplicate,
  onDelete,
  children,
}: WidgetCardProps) {
  const dotClass =
    statusColor === 'anomaly'
      ? 'bg-anomaly shadow-[0_0_8px_var(--anomaly-color)]'
      : statusColor === 'warning'
        ? 'bg-warning shadow-[0_0_8px_var(--warning-color)]'
        : 'bg-healthy shadow-[0_0_8px_var(--healthy-color)]';

  return (
    <div className="glass-card flex flex-col h-full w-full rounded-xl border border-borderSubtle overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-borderSubtle/80 bg-elevated/45 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {!isKiosk && (
            <span
              className="widget-drag-handle cursor-grab active:cursor-grabbing text-textSecondary hover:text-textPrimary transition-colors"
              title="Drag widget"
            >
              <GripVertical className="w-4 h-4" />
            </span>
          )}
          <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
          <h3 className="text-xs font-semibold tracking-wide text-textPrimary truncate">
            {widget.title}
          </h3>
          {widget.config.unit && (
            <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-elevated text-textSecondary border border-borderSubtle shrink-0">
              {widget.config.unit}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {subtitle && (
            <span className="text-[11px] font-mono text-textSecondary hidden sm:inline mr-1">
              {subtitle}
            </span>
          )}
          {!isKiosk && onInspect && (
            <button
              type="button"
              onClick={() => onInspect(widget)}
              className="p-1 rounded hover:bg-accentPrimary/15 text-textSecondary hover:text-accentPrimary transition-colors"
              title="Inspect / Expand widget"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}
          {!isKiosk && onDuplicate && (
            <button
              type="button"
              onClick={() => onDuplicate(widget)}
              className="p-1 rounded hover:bg-accentSecondary/15 text-textSecondary hover:text-accentSecondary transition-colors"
              title="Duplicate widget"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          )}
          {!isKiosk && (
            <button
              type="button"
              onClick={() => onDelete(widget.id)}
              className="p-1 rounded hover:bg-anomaly/15 text-textSecondary hover:text-anomaly transition-colors"
              title="Remove widget"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 p-2.5 overflow-hidden">{children}</div>
    </div>
  );
}
