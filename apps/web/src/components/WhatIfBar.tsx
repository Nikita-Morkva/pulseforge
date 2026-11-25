import { SlidersHorizontal } from 'lucide-react';
import type { HealthUpdateEvent, TimeRange } from '@/types/api';

interface WhatIfBarProps {
  zThreshold: number;
  onChangeZThreshold: (value: number) => void;
  activeAnomaliesCount: number;
  timeRange: TimeRange;
  onChangeTimeRange: (range: TimeRange) => void;
  health: HealthUpdateEvent | null;
}

const TIME_RANGES: TimeRange[] = ['5m', '15m', '1h', '6h'];

export function WhatIfBar({
  zThreshold,
  onChangeZThreshold,
  activeAnomaliesCount,
  timeRange,
  onChangeTimeRange,
  health,
}: WhatIfBarProps) {
  return (
    <div className="min-h-[44px] px-4 py-1.5 border-b border-borderSubtle bg-card/70 backdrop-blur-sm flex flex-wrap items-center justify-between gap-3">
      {/* Left: What-If Z-Score Slider */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-accentPrimary">
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>What-If Z-Score</span>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="text-[11px] font-mono text-textSecondary">1.5σ</span>
          <input
            type="range"
            min={1.5}
            max={3.5}
            step={0.1}
            value={zThreshold}
            onChange={(e) => onChangeZThreshold(parseFloat(e.target.value))}
            className="w-32 sm:w-44 accent-[var(--accent-primary)] cursor-pointer"
            aria-label="What-If Z-Score Threshold"
          />
          <span className="text-[11px] font-mono text-textSecondary">3.5σ</span>
        </div>

        <div className="flex items-center gap-2 px-2.5 py-0.5 rounded-md bg-elevated border border-borderSubtle text-xs font-mono">
          <span className="text-textPrimary font-semibold">σ = {zThreshold.toFixed(1)}</span>
          <span className="text-borderSubtle">|</span>
          <span className={activeAnomaliesCount > 0 ? 'text-anomaly font-semibold' : 'text-healthy'}>
            Active Anomalies: {activeAnomaliesCount}
          </span>
        </div>
      </div>

      {/* Right: Health breakdown + Time-range selector */}
      <div className="flex items-center gap-3">
        {health?.components && (
          <div className="hidden xl:flex items-center gap-2 text-[11px] font-mono text-textSecondary">
            <span>Avail {health.components.availability.toFixed(0)}%</span>
            <span>•</span>
            <span>Lat {health.components.latency.toFixed(0)}</span>
            <span>•</span>
            <span>Anom {health.components.anomaly_rate.toFixed(0)}</span>
            <span>•</span>
            <span>Sat {health.components.saturation.toFixed(0)}</span>
          </div>
        )}

        <div className="inline-flex items-center rounded-lg bg-elevated border border-borderSubtle p-0.5">
          {TIME_RANGES.map((range) => (
            <button
              key={range}
              type="button"
              onClick={() => onChangeTimeRange(range)}
              className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-medium transition-colors ${
                timeRange === range
                  ? 'bg-accentPrimary text-slate-950 font-semibold'
                  : 'text-textSecondary hover:text-textPrimary'
              }`}
            >
              {range}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
