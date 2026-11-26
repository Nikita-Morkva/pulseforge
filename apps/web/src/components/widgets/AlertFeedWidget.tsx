import { Check, AlertTriangle, AlertOctagon, Info } from 'lucide-react';
import type { AlertEvent, Widget } from '@/types/api';

interface AlertFeedWidgetProps {
  widget: Widget;
  alerts: AlertEvent[];
  onAcknowledge: (alertId: string) => void;
}

export function AlertFeedWidget({ widget, alerts, onAcknowledge }: AlertFeedWidgetProps) {
  const showAck = widget.config.show_acknowledged ?? true;
  const limit = widget.config.limit ?? 30;

  const visibleAlerts = alerts
    .filter((a) => (showAck ? true : !a.acknowledged))
    .slice(0, limit);

  if (visibleAlerts.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-xs text-textSecondary gap-1.5">
        <span className="w-2.5 h-2.5 rounded-full bg-healthy/70" />
        <span>No active incidents. All systems nominal.</span>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto space-y-1.5 pr-1">
      {visibleAlerts.map((alert) => {
        const ts = alert.triggered_at || alert.timestamp || alert.created_at;
        const timeStr = ts
          ? new Date(ts).toLocaleTimeString([], {
              hour12: false,
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })
          : '--:--:--';

        const isCritical = alert.severity === 'critical';
        const isWarning = alert.severity === 'warning';

        const badgeClass = isCritical
          ? 'bg-anomaly/15 text-anomaly border-anomaly/40'
          : isWarning
            ? 'bg-warning/15 text-warning border-warning/40'
            : 'bg-accentPrimary/15 text-accentPrimary border-accentPrimary/40';

        const Icon = isCritical ? AlertOctagon : isWarning ? AlertTriangle : Info;

        return (
          <div
            key={alert.id}
            className={`flex items-start justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs transition-opacity ${
              alert.acknowledged
                ? 'border-borderSubtle/50 bg-elevated/20 opacity-60'
                : 'border-borderSubtle bg-elevated/60'
            }`}
          >
            <div className="flex items-start gap-2 min-w-0">
              <span
                className={`mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono uppercase shrink-0 ${badgeClass}`}
              >
                <Icon className="w-3 h-3" />
                {alert.severity}
              </span>
              <div className="min-w-0">
                <p className="text-textPrimary leading-snug break-words">{alert.message}</p>
                <div className="flex items-center gap-2 mt-0.5 text-[10px] font-mono text-textSecondary">
                  <span>{timeStr}</span>
                  {alert.observed_value !== null && alert.observed_value !== undefined && (
                    <span>val={alert.observed_value.toFixed(2)}</span>
                  )}
                </div>
              </div>
            </div>

            {!alert.acknowledged ? (
              <button
                type="button"
                onClick={() => onAcknowledge(alert.id)}
                className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-medium bg-elevated hover:bg-healthy/20 text-textSecondary hover:text-healthy border border-borderSubtle transition-colors"
                title="Acknowledge alert"
              >
                <Check className="w-3 h-3" />
                Ack
              </button>
            ) : (
              <span className="shrink-0 text-[10px] font-mono text-healthy/80 px-1.5 py-0.5">
                ACK
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
