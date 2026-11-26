import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Database,
  Download,
  FileJson,
  LayoutDashboard,
  Maximize2,
  Palette,
  Pause,
  Play,
  Plus,
  Search,
  Zap,
} from 'lucide-react';
import type { DashboardSummary } from '@/types/api';
import { THEME_PRESETS, type ThemeId } from '@/types/theme';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  dashboards: DashboardSummary[];
  activeDashboardId: string | null;
  onSelectDashboard: (id: string) => void;
  onInjectSpike: () => void;
  onToggleKiosk: () => void;
  isPaused: boolean;
  onTogglePause: () => void;
  themeId: ThemeId;
  onChangeTheme: (themeId: ThemeId) => void;
  onOpenAddWidget: () => void;
  onOpenAlertRules: () => void;
  onOpenSources: () => void;
  onExportAudit: (format: 'pdf' | 'csv' | 'json') => void;
  onExportDashboardJson: () => void;
}

interface CommandItem {
  id: string;
  group: 'Actions' | 'Dashboards' | 'Export' | 'Themes';
  label: string;
  hint?: string;
  icon: typeof Search;
  keywords?: string;
  active?: boolean;
  onSelect: () => void;
}

export function CommandPalette({
  isOpen,
  onClose,
  dashboards,
  activeDashboardId,
  onSelectDashboard,
  onInjectSpike,
  onToggleKiosk,
  isPaused,
  onTogglePause,
  themeId,
  onChangeTheme,
  onOpenAddWidget,
  onOpenAlertRules,
  onOpenSources,
  onExportAudit,
  onExportDashboardJson,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [isOpen]);

  const items = useMemo<CommandItem[]>(() => {
    const actions: CommandItem[] = [
      {
        id: 'action-add-widget',
        group: 'Actions',
        label: 'Add Widget',
        hint: 'Open 3-step visual builder',
        icon: Plus,
        keywords: 'create chart gauge topology',
        onSelect: onOpenAddWidget,
      },
      {
        id: 'action-inject-spike',
        group: 'Actions',
        label: 'Inject Anomaly Spike',
        hint: 'Trigger synthetic 3.5x latency spike',
        icon: Zap,
        keywords: 'demo test anomaly',
        onSelect: onInjectSpike,
      },
      {
        id: 'action-alert-rules',
        group: 'Actions',
        label: 'Open Alert Rules & Incidents',
        hint: 'Manage thresholds & acknowledge alerts',
        icon: Bell,
        keywords: 'alerts rules incidents z-score',
        onSelect: onOpenAlertRules,
      },
      {
        id: 'action-sources',
        group: 'Actions',
        label: 'Manage Data Sources',
        hint: 'HTTP probers & telemetry simulators',
        icon: Database,
        keywords: 'sources http probe simulator',
        onSelect: onOpenSources,
      },
      {
        id: 'action-toggle-pause',
        group: 'Actions',
        label: isPaused ? 'Resume Live Stream' : 'Pause Live Stream',
        hint: isPaused ? 'Reconnect live telemetry updates' : 'Freeze live telemetry ticks',
        icon: isPaused ? Play : Pause,
        keywords: 'stream websocket pause resume',
        onSelect: onTogglePause,
      },
      {
        id: 'action-kiosk',
        group: 'Actions',
        label: 'Toggle Kiosk Mode',
        hint: 'Press F',
        icon: Maximize2,
        keywords: 'fullscreen presentation',
        onSelect: onToggleKiosk,
      },
    ];

    const dashboardItems: CommandItem[] = dashboards.map((d) => ({
      id: `dash-${d.id}`,
      group: 'Dashboards',
      label: d.name,
      hint: d.id === activeDashboardId ? 'Active' : d.description || 'Switch dashboard',
      icon: LayoutDashboard,
      active: d.id === activeDashboardId,
      keywords: `dashboard switch ${d.name}`,
      onSelect: () => onSelectDashboard(d.id),
    }));

    const exportItems: CommandItem[] = [
      {
        id: 'export-pdf',
        group: 'Export',
        label: 'Export Audit Report (PDF)',
        hint: 'Printable executive report',
        icon: Download,
        keywords: 'export pdf report audit',
        onSelect: () => onExportAudit('pdf'),
      },
      {
        id: 'export-csv',
        group: 'Export',
        label: 'Export Telemetry (CSV)',
        hint: 'Raw time-series points',
        icon: Download,
        keywords: 'export csv data',
        onSelect: () => onExportAudit('csv'),
      },
      {
        id: 'export-json',
        group: 'Export',
        label: 'Export Audit (JSON)',
        hint: 'Structured audit payload',
        icon: Download,
        keywords: 'export json audit',
        onSelect: () => onExportAudit('json'),
      },
      {
        id: 'export-layout-json',
        group: 'Export',
        label: 'Export Dashboard Layout JSON',
        hint: 'Portable dashboard & widgets config',
        icon: FileJson,
        keywords: 'backup template layout json',
        onSelect: onExportDashboardJson,
      },
    ];

    const themeItems: CommandItem[] = Object.values(THEME_PRESETS).map((preset) => ({
      id: `theme-${preset.id}`,
      group: 'Themes',
      label: `Theme: ${preset.label}`,
      hint: preset.id === themeId ? 'Active' : 'Apply theme',
      icon: Palette,
      active: preset.id === themeId,
      keywords: `theme color ${preset.label}`,
      onSelect: () => onChangeTheme(preset.id),
    }));

    return [...actions, ...dashboardItems, ...exportItems, ...themeItems];
  }, [
    dashboards,
    activeDashboardId,
    isPaused,
    themeId,
    onOpenAddWidget,
    onInjectSpike,
    onOpenAlertRules,
    onOpenSources,
    onTogglePause,
    onToggleKiosk,
    onSelectDashboard,
    onExportAudit,
    onExportDashboardJson,
    onChangeTheme,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.hint && item.hint.toLowerCase().includes(q)) ||
        (item.keywords && item.keywords.toLowerCase().includes(q)) ||
        item.group.toLowerCase().includes(q),
    );
  }, [items, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0,
        );
      } else if (e.key === 'Enter' && filtered[selectedIndex]) {
        e.preventDefault();
        filtered[selectedIndex].onSelect();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, filtered, selectedIndex, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/65 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-2xl border border-borderSubtle bg-card/95 backdrop-blur-xl shadow-2xl overflow-hidden">
        {/* Search Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-borderSubtle bg-elevated/50">
          <Search className="w-4 h-4 text-accentPrimary shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command, dashboard, or theme..."
            className="flex-1 bg-transparent text-sm text-textPrimary placeholder:text-textSecondary focus:outline-none"
          />
          <kbd className="px-1.5 py-0.5 rounded bg-elevated border border-borderSubtle text-[10px] font-mono text-textSecondary">
            ESC
          </kbd>
        </div>

        {/* Results */}
        <div className="max-h-[55vh] overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-textSecondary">
              No matching commands for &ldquo;{query}&rdquo;
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    item.onSelect();
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                    isSelected
                      ? 'bg-accentPrimary/15 border border-accentPrimary/40 text-textPrimary'
                      : 'border border-transparent hover:bg-elevated/70 text-textPrimary'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-accentPrimary/20 text-accentPrimary'
                          : 'bg-elevated text-textSecondary'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate flex items-center gap-2">
                        <span>{item.label}</span>
                        {item.active && (
                          <span className="px-1.5 py-0.2 rounded-full bg-healthy/15 text-healthy text-[9px] font-mono uppercase">
                            Active
                          </span>
                        )}
                      </div>
                      {item.hint && (
                        <div className="text-[11px] text-textSecondary truncate">{item.hint}</div>
                      )}
                    </div>
                  </div>
                  <span className="text-[10px] font-mono uppercase text-textSecondary shrink-0">
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2 border-t border-borderSubtle bg-elevated/40 flex items-center justify-between text-[10px] font-mono text-textSecondary">
          <span>↑↓ Navigate • ↵ Execute</span>
          <span>PulseForge Command Deck</span>
        </div>
      </div>
    </div>
  );
}
