import { useState, useRef, useEffect } from 'react';
import {
  Activity,
  ChevronDown,
  Database,
  Download,
  Maximize2,
  Palette,
  Plus,
  Sparkles,
  Zap,
} from 'lucide-react';
import type { DashboardSummary, HealthUpdateEvent, TimeRange } from '@/types/api';
import { THEME_PRESETS, type ThemeId } from '@/types/theme';
import type { WsStatus } from '@/lib/ws';
import { api } from '@/lib/api';

interface TopBarProps {
  dashboards: DashboardSummary[];
  activeDashboardId: string | null;
  onSelectDashboard: (id: string) => void;
  onOpenNewDashboard: () => void;
  onOpenAddWidget: () => void;
  onOpenSources: () => void;
  onInjectSpike: () => void;
  injectingSpike: boolean;
  themeId: ThemeId;
  onChangeTheme: (themeId: ThemeId) => void;
  onToggleKiosk: () => void;
  health: HealthUpdateEvent | null;
  wsStatus: WsStatus;
  timeRange: TimeRange;
}

export function TopBar({
  dashboards,
  activeDashboardId,
  onSelectDashboard,
  onOpenNewDashboard,
  onOpenAddWidget,
  onOpenSources,
  onInjectSpike,
  injectingSpike,
  themeId,
  onChangeTheme,
  onToggleKiosk,
  health,
  wsStatus,
  timeRange,
}: TopBarProps) {
  const [exportOpen, setExportOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const exportRef = useRef<HTMLDivElement | null>(null);
  const themeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
      if (themeRef.current && !themeRef.current.contains(e.target as Node)) {
        setThemeOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const healthVal = health?.health_index ?? 98.4;
  const healthStatus = health?.status ?? 'healthy';
  const healthPillClass =
    healthStatus === 'healthy'
      ? 'bg-healthy/15 text-healthy border-healthy/40'
      : healthStatus === 'degraded'
        ? 'bg-warning/15 text-warning border-warning/40'
        : 'bg-anomaly/15 text-anomaly border-anomaly/40';

  const wsBadge =
    wsStatus === 'live'
      ? { label: 'LIVE', dot: 'bg-healthy animate-pulse', text: 'text-healthy' }
      : wsStatus === 'reconnecting' || wsStatus === 'connecting'
        ? { label: 'SYNC', dot: 'bg-warning animate-ping', text: 'text-warning' }
        : { label: 'OFFLINE', dot: 'bg-anomaly', text: 'text-anomaly' };

  const handleExport = (fmt: 'pdf' | 'csv' | 'json') => {
    if (!activeDashboardId) return;
    setExportOpen(false);
    const url = api.getExportUrl(activeDashboardId, fmt, timeRange);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <header className="h-14 px-4 border-b border-borderSubtle bg-card/95 backdrop-blur-md flex items-center justify-between gap-3 sticky top-0 z-30">
      {/* Left: Brand + Dashboard Selector + Health Pill */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-accentPrimary/15 border border-accentPrimary/40 flex items-center justify-center text-accentPrimary">
            <Activity className="w-4 h-4" />
          </div>
          <span className="font-bold tracking-tight text-sm sm:text-base text-textPrimary">
            Pulse<span className="text-accentPrimary">Forge</span>
          </span>
        </div>

        <div className="h-5 w-px bg-borderSubtle hidden sm:block" />

        {/* Dashboard Selector */}
        <div className="flex items-center gap-1.5 min-w-0">
          <select
            value={activeDashboardId || ''}
            onChange={(e) => onSelectDashboard(e.target.value)}
            className="bg-elevated border border-borderSubtle text-textPrimary text-xs font-medium rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-accentPrimary max-w-[180px] sm:max-w-[230px] truncate"
            aria-label="Select Dashboard"
          >
            {dashboards.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onOpenNewDashboard}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-elevated hover:bg-borderSubtle text-textPrimary border border-borderSubtle transition-colors shrink-0"
            title="Create Dashboard or Use Template"
          >
            <Sparkles className="w-3.5 h-3.5 text-accentPrimary" />
            <span className="hidden md:inline">New</span>
          </button>
        </div>

        {/* Health Index & LIVE Indicator */}
        <div className="hidden lg:flex items-center gap-2 ml-1">
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-mono font-semibold ${healthPillClass}`}
          >
            <span>H = {healthVal.toFixed(1)}</span>
            <span className="opacity-75 uppercase text-[10px]">{healthStatus}</span>
          </div>

          <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-elevated border border-borderSubtle text-[10px] font-mono font-semibold">
            <span className={`w-2 h-2 rounded-full ${wsBadge.dot}`} />
            <span className={wsBadge.text}>{wsBadge.label}</span>
          </div>
        </div>
      </div>

      {/* Right: Action Cluster */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenSources}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-elevated hover:bg-borderSubtle text-textPrimary border border-borderSubtle transition-colors"
          title="Manage Data Sources & HTTP Probers"
        >
          <Database className="w-3.5 h-3.5 text-accentSecondary" />
          <span className="hidden sm:inline">Sources</span>
        </button>

        <button
          type="button"
          onClick={onOpenAddWidget}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-accentPrimary text-slate-950 hover:opacity-90 transition-opacity shadow-sm"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Widget</span>
        </button>

        <button
          type="button"
          onClick={onInjectSpike}
          disabled={injectingSpike}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-anomaly/15 hover:bg-anomaly/25 text-anomaly border border-anomaly/40 transition-colors disabled:opacity-50"
          title="Inject synthetic anomaly spike for live demo"
        >
          <Zap className={`w-3.5 h-3.5 ${injectingSpike ? 'animate-spin' : ''}`} />
          <span className="hidden md:inline">Inject Spike</span>
        </button>

        {/* Export Audit Dropdown */}
        <div className="relative" ref={exportRef}>
          <button
            type="button"
            onClick={() => setExportOpen((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-elevated hover:bg-borderSubtle text-textPrimary border border-borderSubtle transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-textSecondary" />
            <span className="hidden xl:inline">Export Audit</span>
            <ChevronDown className="w-3 h-3 text-textSecondary" />
          </button>

          {exportOpen && (
            <div className="absolute right-0 mt-1.5 w-36 rounded-lg border border-borderSubtle bg-card shadow-xl py-1 z-50">
              {(['pdf', 'csv', 'json'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => handleExport(fmt)}
                  className="w-full text-left px-3 py-1.5 text-xs font-mono uppercase text-textPrimary hover:bg-elevated flex items-center justify-between"
                >
                  <span>{fmt}</span>
                  <span className="text-[10px] text-textSecondary">Audit</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Theme Switcher */}
        <div className="relative" ref={themeRef}>
          <button
            type="button"
            onClick={() => setThemeOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-elevated hover:bg-borderSubtle text-textPrimary border border-borderSubtle transition-colors"
            title="Switch Theme Preset"
          >
            <Palette className="w-3.5 h-3.5 text-accentPrimary" />
            <span className="hidden xl:inline">{THEME_PRESETS[themeId].label}</span>
          </button>

          {themeOpen && (
            <div className="absolute right-0 mt-1.5 w-44 rounded-lg border border-borderSubtle bg-card shadow-xl py-1 z-50">
              {Object.values(THEME_PRESETS).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onChangeTheme(preset.id);
                    setThemeOpen(false);
                  }}
                  className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between hover:bg-elevated ${
                    preset.id === themeId ? 'text-accentPrimary font-semibold' : 'text-textPrimary'
                  }`}
                >
                  <span>{preset.label}</span>
                  <span
                    className="w-3 h-3 rounded-full border border-white/20"
                    style={{ backgroundColor: preset.accentPrimary }}
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Kiosk Toggle */}
        <button
          type="button"
          onClick={onToggleKiosk}
          className="p-1.5 rounded-lg bg-elevated hover:bg-borderSubtle text-textSecondary hover:text-textPrimary border border-borderSubtle transition-colors"
          title="Kiosk / Presentation Mode (Press F)"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
