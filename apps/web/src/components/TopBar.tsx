import { useState, useRef, useEffect } from 'react';
import {
  Activity,
  Bell,
  ChevronDown,
  Database,
  Download,
  FileJson,
  Maximize2,
  Palette,
  Pause,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import type { DashboardSummary, HealthUpdateEvent, TimeRange } from '@/types/api';
import { THEME_PRESETS, type ThemeId } from '@/types/theme';
import type { WsStatus } from '@/lib/ws';
import { api } from '@/lib/api';

interface TopBarProps {
  dashboards: DashboardSummary[];
  activeDashboardId: string | null;
  activeDashboardIsDefault?: boolean;
  onSelectDashboard: (id: string) => void;
  onOpenNewDashboard: () => void;
  onDeleteDashboard?: (id: string) => void;
  onOpenAddWidget: () => void;
  onOpenSources: () => void;
  onOpenAlertRules: () => void;
  unackAlertsCount: number;
  onOpenCommandPalette: () => void;
  onInjectSpike: () => void;
  injectingSpike: boolean;
  isPaused: boolean;
  onTogglePause: () => void;
  themeId: ThemeId;
  onChangeTheme: (themeId: ThemeId) => void;
  onToggleKiosk: () => void;
  onExportDashboardJson: () => void;
  onImportDashboardJson: (file: File) => void;
  health: HealthUpdateEvent | null;
  wsStatus: WsStatus;
  timeRange: TimeRange;
}

export function TopBar({
  dashboards,
  activeDashboardId,
  activeDashboardIsDefault,
  onSelectDashboard,
  onOpenNewDashboard,
  onDeleteDashboard,
  onOpenAddWidget,
  onOpenSources,
  onOpenAlertRules,
  unackAlertsCount,
  onOpenCommandPalette,
  onInjectSpike,
  injectingSpike,
  isPaused,
  onTogglePause,
  themeId,
  onChangeTheme,
  onToggleKiosk,
  onExportDashboardJson,
  onImportDashboardJson,
  health,
  wsStatus,
  timeRange,
}: TopBarProps) {
  const [exportOpen, setExportOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const exportRef = useRef<HTMLDivElement | null>(null);
  const themeRef = useRef<HTMLDivElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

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

  const wsBadge = isPaused
    ? { label: 'PAUSED', dot: 'bg-warning', text: 'text-warning' }
    : wsStatus === 'live'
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
    <header className="h-14 px-3 sm:px-4 border-b border-borderSubtle bg-card/90 backdrop-blur-xl flex items-center justify-between gap-2 sticky top-0 z-30">
      {/* Left: Brand + Dashboard Selector + Health Pill */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-accentPrimary/15 border border-accentPrimary/40 flex items-center justify-center text-accentPrimary shadow-[0_0_12px_color-mix(in_srgb,var(--accent-primary)_25%,transparent)]">
            <Activity className="w-4 h-4" />
          </div>
          <span className="font-bold tracking-tight text-sm sm:text-base text-textPrimary hidden sm:inline">
            Pulse<span className="text-accentPrimary">Forge</span>
          </span>
        </div>

        <div className="h-5 w-px bg-borderSubtle hidden sm:block" />

        {/* Dashboard Selector + New + Delete */}
        <div className="flex items-center gap-1.5 min-w-0">
          <select
            value={activeDashboardId || ''}
            onChange={(e) => onSelectDashboard(e.target.value)}
            className="bg-elevated border border-borderSubtle text-textPrimary text-xs font-medium rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-accentPrimary max-w-[150px] sm:max-w-[200px] truncate"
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
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-elevated hover:bg-borderSubtle text-textPrimary border border-borderSubtle transition-colors shrink-0"
            title="Create Dashboard or Use Template"
          >
            <Sparkles className="w-3.5 h-3.5 text-accentPrimary" />
            <span className="hidden xl:inline">New</span>
          </button>
          {activeDashboardId && !activeDashboardIsDefault && onDeleteDashboard && (
            <button
              type="button"
              onClick={() => onDeleteDashboard(activeDashboardId)}
              className="p-1.5 rounded-lg bg-elevated hover:bg-anomaly/15 text-textSecondary hover:text-anomaly border border-borderSubtle transition-colors shrink-0"
              title="Delete current dashboard"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Health Index & LIVE/PAUSED + Pause Toggle */}
        <div className="hidden lg:flex items-center gap-1.5 ml-1">
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-mono font-semibold ${healthPillClass}`}
          >
            <span>H = {healthVal.toFixed(1)}</span>
            <span className="opacity-75 uppercase text-[10px]">{healthStatus}</span>
          </div>

          <button
            type="button"
            onClick={onTogglePause}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-elevated hover:bg-borderSubtle border border-borderSubtle text-[10px] font-mono font-semibold transition-colors"
            title={isPaused ? 'Resume live telemetry stream' : 'Pause live telemetry stream'}
          >
            <span className={`w-2 h-2 rounded-full ${wsBadge.dot}`} />
            <span className={wsBadge.text}>{wsBadge.label}</span>
            {isPaused ? (
              <Play className="w-2.5 h-2.5 text-healthy ml-0.5" />
            ) : (
              <Pause className="w-2.5 h-2.5 text-textSecondary ml-0.5" />
            )}
          </button>
        </div>
      </div>

      {/* Right: Action Cluster */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Command Palette Trigger */}
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-elevated hover:bg-borderSubtle text-textSecondary hover:text-textPrimary border border-borderSubtle transition-colors"
          title="Open Command Palette (Ctrl+K / ⌘K)"
        >
          <Search className="w-3.5 h-3.5 text-accentPrimary" />
          <span className="hidden 2xl:inline">Command</span>
          <kbd className="hidden sm:inline px-1.5 py-0.2 rounded bg-card border border-borderSubtle text-[10px] font-mono text-textSecondary">
            ⌘K
          </kbd>
        </button>

        {/* Alert Rules & Incidents Button */}
        <button
          type="button"
          onClick={onOpenAlertRules}
          className="relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-elevated hover:bg-borderSubtle text-textPrimary border border-borderSubtle transition-colors"
          title="Alert Rules & Live Incidents"
        >
          <Bell className={`w-3.5 h-3.5 ${unackAlertsCount > 0 ? 'text-anomaly' : 'text-accentSecondary'}`} />
          <span className="hidden xl:inline">Alerts</span>
          {unackAlertsCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-anomaly text-white text-[10px] font-mono font-bold leading-tight">
              {unackAlertsCount > 99 ? '99+' : unackAlertsCount}
            </span>
          )}
        </button>

        {/* Sources */}
        <button
          type="button"
          onClick={onOpenSources}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-elevated hover:bg-borderSubtle text-textPrimary border border-borderSubtle transition-colors"
          title="Manage Data Sources & HTTP Probers"
        >
          <Database className="w-3.5 h-3.5 text-accentSecondary" />
          <span className="hidden xl:inline">Sources</span>
        </button>

        {/* Add Widget */}
        <button
          type="button"
          onClick={onOpenAddWidget}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-accentPrimary text-slate-950 hover:opacity-90 transition-opacity shadow-sm"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Add Widget</span>
        </button>

        {/* Inject Spike */}
        <button
          type="button"
          onClick={onInjectSpike}
          disabled={injectingSpike}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-anomaly/15 hover:bg-anomaly/25 text-anomaly border border-anomaly/40 transition-colors disabled:opacity-50"
          title="Inject synthetic anomaly spike for live demo"
        >
          <Zap className={`w-3.5 h-3.5 ${injectingSpike ? 'animate-spin' : ''}`} />
          <span className="hidden lg:inline">Inject Spike</span>
        </button>

        {/* Export / Import Dropdown */}
        <div className="relative" ref={exportRef}>
          <button
            type="button"
            onClick={() => setExportOpen((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-elevated hover:bg-borderSubtle text-textPrimary border border-borderSubtle transition-colors"
            title="Export Audit & Import/Export Dashboard JSON"
          >
            <Download className="w-3.5 h-3.5 text-textSecondary" />
            <span className="hidden xl:inline">Export</span>
            <ChevronDown className="w-3 h-3 text-textSecondary" />
          </button>

          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onImportDashboardJson(file);
                e.target.value = '';
              }
            }}
          />

          {exportOpen && (
            <div className="absolute right-0 mt-1.5 w-48 rounded-xl border border-borderSubtle bg-card/95 backdrop-blur-xl shadow-2xl py-1.5 z-50">
              <div className="px-3 py-1 text-[10px] font-mono uppercase text-textSecondary">
                Audit Reports
              </div>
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
              <div className="my-1 border-t border-borderSubtle" />
              <div className="px-3 py-1 text-[10px] font-mono uppercase text-textSecondary">
                Dashboard Config
              </div>
              <button
                type="button"
                onClick={() => {
                  setExportOpen(false);
                  onExportDashboardJson();
                }}
                className="w-full text-left px-3 py-1.5 text-xs text-textPrimary hover:bg-elevated flex items-center gap-2"
              >
                <FileJson className="w-3.5 h-3.5 text-accentPrimary" />
                <span>Export Layout JSON</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setExportOpen(false);
                  importInputRef.current?.click();
                }}
                className="w-full text-left px-3 py-1.5 text-xs text-textPrimary hover:bg-elevated flex items-center gap-2"
              >
                <Upload className="w-3.5 h-3.5 text-accentSecondary" />
                <span>Import Layout JSON</span>
              </button>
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
            <span className="hidden 2xl:inline">{THEME_PRESETS[themeId].label}</span>
          </button>

          {themeOpen && (
            <div className="absolute right-0 mt-1.5 w-44 rounded-xl border border-borderSubtle bg-card/95 backdrop-blur-xl shadow-2xl py-1 z-50">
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
