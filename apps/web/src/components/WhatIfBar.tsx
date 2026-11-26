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

function getBarColor(score: number): string {
  if (score >= 80) return 'bg-healthy';
  if (score >= 55) return 'bg-warning';
  return 'bg-anomaly';
}

function getTextColor(score: number): string {
  if (score >= 80) return 'text-healthy';
  if (score >= 55) return 'text-warning';
  return 'text-anomaly';
}

export function WhatIfBar({
  zThreshold,
  onChangeZThreshold,
  activeAnomaliesCount,
  timeRange,
  onChangeTimeRange,
  health,
}: WhatIfBarProps) {
  const riskZone =
    zThreshold < 2.0
      ? { label: 'Sensitive', cls: 'bg-warning/15 text-warning border-warning/40' }
      : zThreshold <= 2.8
        ? { label: 'Balanced', cls: 'bg-healthy/15 text-healthy border-healthy/40' }
        : { label: 'Strict', cls: 'bg-accentSecondary/15 text-accentSecondary border-accentSecondary/40' };

  const telemetryPills = health?.components
    ? [
        {
          label: 'Avail',
          value: Math.max(0, Math.min(100, health.components.availability)),
          suffix: '%',
        },
        {
          label: 'Lat',
          value: Math.max(0, Math.min(100, health.components.latency)),
          suffix: '',
        },
        {
          label: 'Stability',
          value: Math.max(0, Math.min(100, health.components.anomaly_rate)),
          suffix: '',
        },
        {
          label: 'Sat',
          value: Math.max(0, Math.min(100, health.components.saturation)),
          suffix: '',
        },
      ]
    : null;

  return (
    <div className="min-h-[46px] px-4 py-1.5 border-b border-borderSubtle bg-card/75 backdrop-blur-md flex flex-wrap items-center justify-between gap-3">
      {/* Left: What-If Z-Score Slider + Risk Zone Badge */}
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
            className="mission-slider w-32 sm:w-44 cursor-pointer"
            aria-label="What-If Z-Score Threshold"
          />
          <span className="text-[11px] font-mono text-textSecondary">3.5σ</span>
        </div>

        <span
          className={`px-2 py-0.5 rounded-full border text-[10px] font-mono font-semibold uppercase tracking-wide ${riskZone.cls}`}
        >
          {riskZone.label}
        </span>

        <div className="flex items-center gap-2 px-2.5 py-0.5 rounded-md bg-elevated border border-borderSubtle text-xs font-mono">
          <span className="text-textPrimary font-semibold">σ = {zThreshold.toFixed(1)}</span>
          <span className="text-borderSubtle">|</span>
          <span className={activeAnomaliesCount > 0 ? 'text-anomaly font-semibold' : 'text-healthy'}>
            Active Anomalies: {activeAnomaliesCount}
          </span>
        </div>
      </div>

      {/* Right: 4 Color-Coded Micro-Progress Telemetry Pills + Time-range selector */}
      <div className="flex items-center gap-3">
        {telemetryPills && (
          <div className="hidden xl:flex items-center gap-2">
            {telemetryPills.map((pill) => (
              <div
                key={pill.label}
                className="flex flex-col gap-1 px-2.5 py-1 rounded-lg bg-elevated/80 border border-borderSubtle min-w-[72px]"
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono leading-none">
                  <span className="text-textSecondary">{pill.label}</span>
                  <span className={`font-semibold ${getTextColor(pill.value)}`}>
                    {pill.value.toFixed(0)}
                    {pill.suffix}
                  </span>
                </div>
                <div className="h-1 w-full rounded-full bg-card overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${getBarColor(pill.value)}`}
                    style={{ width: `${pill.value}%` }}
                  />
                </div>
              </div>
            ))}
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
