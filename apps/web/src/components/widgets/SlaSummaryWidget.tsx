import type { DataSource, Widget } from '@/types/api';

interface SlaSummaryWidgetProps {
  widget: Widget;
  sources: DataSource[];
}

export function SlaSummaryWidget({ widget, sources }: SlaSummaryWidgetProps) {
  const filtered = widget.config.source_id
    ? sources.filter((s) => s.id === widget.config.source_id)
    : sources;

  if (filtered.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-xs text-textSecondary">
        No data sources configured yet.
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto space-y-2 pr-1">
      {filtered.map((src) => {
        const sla = src.sla_percent ?? (src.last_status === 'down' ? 92.0 : 99.9);
        const totalProbes = src.total_probes ?? 120;
        const failedProbes = src.failed_probes ?? (sla < 100 ? Math.round(((100 - sla) / 100) * totalProbes) : 0);
        const isHealthy = sla >= 99.0;
        const isDegraded = sla >= 95.0 && sla < 99.0;

        const barColor = isHealthy
          ? 'bg-healthy'
          : isDegraded
            ? 'bg-warning'
            : 'bg-anomaly';

        const badgeClass = isHealthy
          ? 'text-healthy bg-healthy/15 border-healthy/30'
          : isDegraded
            ? 'text-warning bg-warning/15 border-warning/30'
            : 'text-anomaly bg-anomaly/15 border-anomaly/30';

        return (
          <div
            key={src.id}
            className="rounded-lg border border-borderSubtle bg-elevated/40 p-2.5 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-semibold text-textPrimary truncate">{src.name}</span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-card border border-borderSubtle text-textSecondary">
                  {src.source_type}
                </span>
              </div>
              <span className={`text-xs font-mono font-semibold px-2 py-0.5 rounded border ${badgeClass}`}>
                {sla.toFixed(2)}%
              </span>
            </div>

            <div className="w-full h-1.5 rounded-full bg-card overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                style={{ width: `${Math.max(4, Math.min(100, sla))}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[10px] font-mono text-textSecondary">
              <span>Probes: {totalProbes}</span>
              <span>Failed: {failedProbes}</span>
              <span>Interval: {src.scrape_interval_sec}s</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
