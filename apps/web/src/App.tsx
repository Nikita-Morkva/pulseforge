import { useCallback, useEffect, useRef, useState } from 'react';
import { Minimize2 } from 'lucide-react';
import { TopBar } from '@/components/TopBar';
import { WhatIfBar } from '@/components/WhatIfBar';
import { DashboardGrid } from '@/components/DashboardGrid';
import { AddWidgetModal } from '@/components/AddWidgetModal';
import { NewDashboardModal } from '@/components/NewDashboardModal';
import { SourcesDrawer } from '@/components/SourcesDrawer';
import { api } from '@/lib/api';
import { LiveDashboardSocket, type WsStatus } from '@/lib/ws';
import type {
  AlertEvent,
  DashboardDetail,
  DashboardSummary,
  DataSource,
  HealthUpdateEvent,
  MetricTickEvent,
  TimeRange,
  Widget,
  WsServerEvent,
} from '@/types/api';
import { resolveTheme, type ThemeId } from '@/types/theme';

export function App() {
  const [dashboards, setDashboards] = useState<DashboardSummary[]>([]);
  const [activeDashboard, setActiveDashboard] = useState<DashboardDetail | null>(null);
  const [sources, setSources] = useState<DataSource[]>([]);
  const [alerts, setAlerts] = useState<AlertEvent[]>([]);

  const [themeId, setThemeId] = useState<ThemeId>('mission-control-dark');
  const [zThreshold, setZThreshold] = useState<number>(2.5);
  const [timeRange, setTimeRange] = useState<TimeRange>('15m');
  const [isKiosk, setIsKiosk] = useState(false);

  const [health, setHealth] = useState<HealthUpdateEvent | null>(null);
  const [latestTick, setLatestTick] = useState<MetricTickEvent | null>(null);
  const [wsStatus, setWsStatus] = useState<WsStatus>('disconnected');
  const [activeAnomaliesCount, setActiveAnomaliesCount] = useState<number>(0);

  const [addWidgetOpen, setAddWidgetOpen] = useState(false);
  const [newDashboardOpen, setNewDashboardOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [injectingSpike, setInjectingSpike] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const socketRef = useRef<LiveDashboardSocket | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  }, []);

  // Apply CSS theme attribute on <html>
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', themeId);
  }, [themeId]);

  // Keyboard shortcuts for Kiosk Mode (F / Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (e.key === 'f' || e.key === 'F') {
        setIsKiosk((prev) => !prev);
      } else if (e.key === 'Escape') {
        setIsKiosk(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const loadSourcesAndAlerts = useCallback(async () => {
    try {
      const [srcList, alertList] = await Promise.all([
        api.listSources(),
        api.listAlertEvents(50),
      ]);
      setSources(srcList);
      setAlerts(alertList);
    } catch {
      // ignore if backend not yet ready
    }
  }, []);

  const loadDashboardDetail = useCallback(async (id: string) => {
    const detail = await api.getDashboard(id);
    setActiveDashboard(detail);
    setThemeId(resolveTheme(detail.theme).id);
  }, []);

  // Initial bootstrap
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [dashList] = await Promise.all([api.listDashboards(), loadSourcesAndAlerts()]);
        if (!mounted) return;
        setDashboards(dashList);
        const preferred = dashList.find((d) => d.is_default) || dashList[0];
        if (preferred) {
          await loadDashboardDetail(preferred.id);
        }
      } catch {
        // backend offline or empty
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [loadDashboardDetail, loadSourcesAndAlerts]);

  // WebSocket lifecycle per active dashboard
  useEffect(() => {
    if (!activeDashboard?.id) return;

    const client = new LiveDashboardSocket({
      dashboardId: activeDashboard.id,
      onStatusChange: setWsStatus,
      onEvent: (event: WsServerEvent) => {
        if (event.event === 'health_update') {
          setHealth(event);
        } else if (event.event === 'metric_tick') {
          setLatestTick(event);
          if (Math.abs(event.z_score ?? 0) > zThreshold || event.is_anomaly) {
            setActiveAnomaliesCount((c) => c + 1);
          }
        } else if (event.event === 'alert_triggered') {
          setAlerts((prev) => {
            if (prev.some((a) => a.id === event.alert.id)) return prev;
            return [event.alert, ...prev].slice(0, 50);
          });
        }
      },
    });

    socketRef.current = client;
    client.connect();

    return () => {
      client.disconnect();
      socketRef.current = null;
    };
  }, [activeDashboard?.id]);

  const handleZThresholdChange = (val: number) => {
    setZThreshold(val);
    socketRef.current?.sendZThreshold(val);
  };

  const handleChangeTheme = async (nextTheme: ThemeId) => {
    setThemeId(nextTheme);
    if (activeDashboard) {
      try {
        await api.updateDashboard(activeDashboard.id, { theme: nextTheme });
      } catch {
        // local theme still updates immediately
      }
    }
  };

  const handleInjectSpike = async () => {
    const primarySource = sources[0];
    if (!primarySource) {
      showToast('Register a data source first to inject a spike.');
      return;
    }
    setInjectingSpike(true);
    try {
      const res = await api.injectSpike({
        source_id: primarySource.id,
        metric_name: 'http_latency_ms',
        magnitude_multiplier: 3.5,
        duration_points: 3,
      });
      showToast(`Spike injected! Peak: ${res.peak_value.toFixed(1)} ms`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to inject spike');
    } finally {
      setInjectingSpike(false);
    }
  };

  const handleDeleteWidget = async (widgetId: string) => {
    await api.deleteWidget(widgetId);
    setActiveDashboard((prev) =>
      prev ? { ...prev, widgets: prev.widgets.filter((w) => w.id !== widgetId) } : prev,
    );
  };

  const handleWidgetCreated = (widget: Widget) => {
    setActiveDashboard((prev) =>
      prev ? { ...prev, widgets: [...prev.widgets, widget] } : prev,
    );
    showToast(`Added "${widget.title}" to dashboard`);
  };

  const handleDashboardCreated = (created: DashboardDetail) => {
    setDashboards((prev) => [...prev, created]);
    setActiveDashboard(created);
    setThemeId(resolveTheme(created.theme).id);
    showToast(`Dashboard "${created.name}" created`);
  };

  const handleAcknowledgeAlert = async (alertId: string) => {
    try {
      const updated = await api.acknowledgeAlert(alertId);
      setAlerts((prev) => prev.map((a) => (a.id === alertId ? { ...a, ...updated, acknowledged: true } : a)));
    } catch {
      // ignore
    }
  };

  const theme = resolveTheme(themeId);

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-textPrimary mission-grid-bg">
      {!isKiosk && (
        <>
          <TopBar
            dashboards={dashboards}
            activeDashboardId={activeDashboard?.id || null}
            onSelectDashboard={(id) => loadDashboardDetail(id)}
            onOpenNewDashboard={() => setNewDashboardOpen(true)}
            onOpenAddWidget={() => setAddWidgetOpen(true)}
            onOpenSources={() => setSourcesOpen(true)}
            onInjectSpike={handleInjectSpike}
            injectingSpike={injectingSpike}
            themeId={themeId}
            onChangeTheme={handleChangeTheme}
            onToggleKiosk={() => setIsKiosk(true)}
            health={health}
            wsStatus={wsStatus}
            timeRange={timeRange}
          />
          <WhatIfBar
            zThreshold={zThreshold}
            onChangeZThreshold={handleZThresholdChange}
            activeAnomaliesCount={activeAnomaliesCount}
            timeRange={timeRange}
            onChangeTimeRange={setTimeRange}
            health={health}
          />
        </>
      )}

      <main className="flex-1 min-h-0">
        {loading ? (
          <div className="h-[70vh] flex items-center justify-center text-xs font-mono text-textSecondary animate-pulse">
            Initializing PulseForge Mission Control...
          </div>
        ) : activeDashboard ? (
          <DashboardGrid
            dashboardId={activeDashboard.id}
            widgets={activeDashboard.widgets}
            sources={sources}
            alerts={alerts}
            theme={theme}
            zThreshold={zThreshold}
            timeRange={timeRange}
            health={health}
            latestTick={latestTick}
            isKiosk={isKiosk}
            onDeleteWidget={handleDeleteWidget}
            onAcknowledgeAlert={handleAcknowledgeAlert}
          />
        ) : (
          <div className="h-[70vh] flex flex-col items-center justify-center gap-3 text-center px-4">
            <p className="text-sm font-semibold text-textPrimary">No dashboards found</p>
            <button
              type="button"
              onClick={() => setNewDashboardOpen(true)}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-accentPrimary text-slate-950"
            >
              Create First Dashboard
            </button>
          </div>
        )}
      </main>

      {/* Kiosk Floating Exit Pill */}
      {isKiosk && (
        <button
          type="button"
          onClick={() => setIsKiosk(false)}
          className="fixed bottom-4 right-4 z-50 inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-card/85 hover:bg-card border border-borderSubtle text-xs font-mono text-textPrimary shadow-xl backdrop-blur-md opacity-40 hover:opacity-100 transition-opacity"
        >
          <span className="w-2 h-2 rounded-full bg-healthy animate-pulse" />
          <span>Exit Kiosk • LIVE</span>
          <Minimize2 className="w-3.5 h-3.5 text-textSecondary" />
        </button>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-4 left-4 z-50 px-3.5 py-2 rounded-lg bg-elevated border border-accentPrimary/40 text-xs font-mono text-textPrimary shadow-xl">
          {toast}
        </div>
      )}

      {/* Modals & Drawers */}
      {activeDashboard && (
        <AddWidgetModal
          isOpen={addWidgetOpen}
          onClose={() => setAddWidgetOpen(false)}
          dashboardId={activeDashboard.id}
          sources={sources}
          theme={theme}
          timeRange={timeRange}
          onCreated={handleWidgetCreated}
        />
      )}

      <NewDashboardModal
        isOpen={newDashboardOpen}
        onClose={() => setNewDashboardOpen(false)}
        sources={sources}
        onCreated={handleDashboardCreated}
      />

      <SourcesDrawer
        isOpen={sourcesOpen}
        onClose={() => setSourcesOpen(false)}
        sources={sources}
        onRefresh={loadSourcesAndAlerts}
      />
    </div>
  );
}

export default App;
