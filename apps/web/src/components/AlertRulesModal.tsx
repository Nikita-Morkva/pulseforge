import { useEffect, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  Check,
  Info,
  Plus,
  Power,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import type {
  AlertConditionType,
  AlertEvent,
  AlertRule,
  AlertSeverity,
  DataSource,
} from '@/types/api';

interface AlertRulesModalProps {
  isOpen: boolean;
  onClose: () => void;
  sources: DataSource[];
  alerts: AlertEvent[];
  onAcknowledgeAlert: (alertId: string) => Promise<void> | void;
}

const METRIC_PRESETS = [
  'http_latency_ms',
  'cpu_usage_pct',
  'memory_usage_pct',
  'error_rate_pct',
];

const CONDITION_LABELS: Record<AlertConditionType, string> = {
  gt: '>',
  lt: '<',
  z_score_gt: 'Z-Score >',
  downtime: 'Downtime',
};

export function AlertRulesModal({
  isOpen,
  onClose,
  sources,
  alerts,
  onAcknowledgeAlert,
}: AlertRulesModalProps) {
  const [tab, setTab] = useState<'rules' | 'incidents'>('rules');
  const [rules, setRules] = useState<AlertRule[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [onlyUnack, setOnlyUnack] = useState(false);

  // Create form state
  const [name, setName] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [metricName, setMetricName] = useState('http_latency_ms');
  const [conditionType, setConditionType] = useState<AlertConditionType>('gt');
  const [thresholdValue, setThresholdValue] = useState('250');
  const [severity, setSeverity] = useState<AlertSeverity>('warning');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (!sourceId && sources.length > 0) {
      setSourceId(sources[0].id);
    }
    setLoading(true);
    setError(null);
    api
      .listAlertRules()
      .then((list) => setRules(list))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load alert rules'))
      .finally(() => setLoading(false));
  }, [isOpen, sources]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const unackCount = alerts.filter((a) => !a.acknowledged).length;
  const visibleAlerts = onlyUnack ? alerts.filter((a) => !a.acknowledged) : alerts;

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceId || !name.trim() || !metricName.trim()) return;
    const parsedThreshold = parseFloat(thresholdValue);
    if (Number.isNaN(parsedThreshold)) {
      setError('Threshold must be a valid number');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const created = await api.createAlertRule({
        source_id: sourceId,
        name: name.trim(),
        metric_name: metricName.trim(),
        condition_type: conditionType,
        threshold_value: parsedThreshold,
        severity,
        is_enabled: true,
      });
      setRules((prev) => [...prev, created]);
      setName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create rule');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleRule = async (rule: AlertRule) => {
    try {
      const updated = await api.updateAlertRule(rule.id, { is_enabled: !rule.is_enabled });
      setRules((prev) => prev.map((r) => (r.id === rule.id ? updated : r)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update rule');
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    try {
      await api.deleteAlertRule(ruleId);
      setRules((prev) => prev.filter((r) => r.id !== ruleId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete rule');
    }
  };

  const getSourceName = (id: string) => sources.find((s) => s.id === id)?.name || id.slice(0, 8);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[86vh] flex flex-col rounded-2xl border border-borderSubtle bg-card/95 backdrop-blur-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-borderSubtle bg-elevated/50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-accentPrimary/15 border border-accentPrimary/40 flex items-center justify-center text-accentPrimary">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-textPrimary">Alert Rules & Incident Console</h2>
              <p className="text-[11px] text-textSecondary">
                Configure threshold / Z-score triggers and acknowledge live incidents
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-textSecondary hover:text-textPrimary hover:bg-elevated transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 border-b border-borderSubtle flex items-center gap-2 bg-elevated/25">
          <button
            type="button"
            onClick={() => setTab('rules')}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors ${
              tab === 'rules'
                ? 'border-accentPrimary text-accentPrimary'
                : 'border-transparent text-textSecondary hover:text-textPrimary'
            }`}
          >
            Alert Rules ({rules.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('incidents')}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 ${
              tab === 'incidents'
                ? 'border-accentPrimary text-accentPrimary'
                : 'border-transparent text-textSecondary hover:text-textPrimary'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Live Incidents</span>
            {unackCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-anomaly/20 text-anomaly border border-anomaly/40 text-[10px] font-mono">
                {unackCount}
              </span>
            )}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div className="px-3 py-2 rounded-lg bg-anomaly/15 border border-anomaly/40 text-xs text-anomaly font-mono">
              {error}
            </div>
          )}

          {tab === 'rules' ? (
            <>
              {/* Create Rule Form */}
              <form
                onSubmit={handleCreateRule}
                className="rounded-xl border border-borderSubtle bg-elevated/40 p-4 space-y-3"
              >
                <div className="text-xs font-semibold text-textPrimary flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-accentPrimary" />
                  <span>Create New Alert Rule</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-textSecondary mb-1">
                      Rule Name
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. High Latency Spike"
                      className="w-full rounded-lg bg-card border border-borderSubtle px-2.5 py-1.5 text-xs text-textPrimary focus:outline-none focus:border-accentPrimary"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-textSecondary mb-1">
                      Data Source
                    </label>
                    <select
                      value={sourceId}
                      onChange={(e) => setSourceId(e.target.value)}
                      className="w-full rounded-lg bg-card border border-borderSubtle px-2.5 py-1.5 text-xs text-textPrimary focus:outline-none focus:border-accentPrimary"
                    >
                      {sources.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-textSecondary mb-1">
                      Metric Name
                    </label>
                    <input
                      type="text"
                      required
                      value={metricName}
                      onChange={(e) => setMetricName(e.target.value)}
                      list="alert-metric-presets"
                      className="w-full rounded-lg bg-card border border-borderSubtle px-2.5 py-1.5 text-xs font-mono text-textPrimary focus:outline-none focus:border-accentPrimary"
                    />
                    <datalist id="alert-metric-presets">
                      {METRIC_PRESETS.map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-textSecondary mb-1">
                      Condition
                    </label>
                    <select
                      value={conditionType}
                      onChange={(e) => setConditionType(e.target.value as AlertConditionType)}
                      className="w-full rounded-lg bg-card border border-borderSubtle px-2.5 py-1.5 text-xs text-textPrimary focus:outline-none focus:border-accentPrimary"
                    >
                      <option value="gt">&gt; (Greater than)</option>
                      <option value="lt">&lt; (Less than)</option>
                      <option value="z_score_gt">Z-Score &gt; (Anomaly σ)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-textSecondary mb-1">
                      Threshold {conditionType === 'z_score_gt' ? '(σ)' : ''}
                    </label>
                    <input
                      type="number"
                      step="any"
                      required
                      value={thresholdValue}
                      onChange={(e) => setThresholdValue(e.target.value)}
                      className="w-full rounded-lg bg-card border border-borderSubtle px-2.5 py-1.5 text-xs font-mono text-textPrimary focus:outline-none focus:border-accentPrimary"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-textSecondary mb-1">
                      Severity
                    </label>
                    <div className="flex items-center gap-2">
                      <select
                        value={severity}
                        onChange={(e) => setSeverity(e.target.value as AlertSeverity)}
                        className="flex-1 rounded-lg bg-card border border-borderSubtle px-2.5 py-1.5 text-xs text-textPrimary focus:outline-none focus:border-accentPrimary"
                      >
                        <option value="info">Info</option>
                        <option value="warning">Warning</option>
                        <option value="critical">Critical</option>
                      </select>
                      <button
                        type="submit"
                        disabled={submitting || sources.length === 0}
                        className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-accentPrimary text-slate-950 hover:opacity-90 disabled:opacity-50 transition-opacity shrink-0"
                      >
                        {submitting ? 'Saving...' : 'Create Rule'}
                      </button>
                    </div>
                  </div>
                </div>
              </form>

              {/* Existing Rules List */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-textSecondary uppercase tracking-wider">
                  Configured Rules
                </div>
                {loading ? (
                  <div className="py-8 text-center text-xs font-mono text-textSecondary animate-pulse">
                    Loading alert rules...
                  </div>
                ) : rules.length === 0 ? (
                  <div className="py-8 text-center text-xs text-textSecondary rounded-xl border border-dashed border-borderSubtle">
                    No alert rules configured yet. Create one above to monitor thresholds.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {rules.map((rule) => {
                      const sevClass =
                        rule.severity === 'critical'
                          ? 'bg-anomaly/15 text-anomaly border-anomaly/40'
                          : rule.severity === 'warning'
                            ? 'bg-warning/15 text-warning border-warning/40'
                            : 'bg-accentPrimary/15 text-accentPrimary border-accentPrimary/40';

                      return (
                        <div
                          key={rule.id}
                          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-opacity ${
                            rule.is_enabled
                              ? 'border-borderSubtle bg-elevated/40'
                              : 'border-borderSubtle/50 bg-elevated/15 opacity-60'
                          }`}
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-semibold text-textPrimary">
                                {rule.name}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded border text-[10px] font-mono uppercase ${sevClass}`}
                              >
                                {rule.severity}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-card border border-borderSubtle text-[11px] font-mono text-accentPrimary">
                                {rule.metric_name} {CONDITION_LABELS[rule.condition_type]}{' '}
                                {rule.threshold_value}
                                {rule.condition_type === 'z_score_gt' ? 'σ' : ''}
                              </span>
                            </div>
                            <div className="text-[11px] text-textSecondary font-mono">
                              Source: {getSourceName(rule.source_id)}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleToggleRule(rule)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-mono border transition-colors ${
                                rule.is_enabled
                                  ? 'bg-healthy/15 text-healthy border-healthy/40 hover:bg-healthy/25'
                                  : 'bg-card text-textSecondary border-borderSubtle hover:text-textPrimary'
                              }`}
                              title={rule.is_enabled ? 'Disable rule' : 'Enable rule'}
                            >
                              <Power className="w-3 h-3" />
                              {rule.is_enabled ? 'ON' : 'OFF'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteRule(rule.id)}
                              className="p-1.5 rounded-lg text-textSecondary hover:text-anomaly hover:bg-anomaly/15 border border-transparent hover:border-anomaly/30 transition-colors"
                              title="Delete rule"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Live Incidents Tab */
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-textSecondary">
                  Showing {visibleAlerts.length} incident{visibleAlerts.length === 1 ? '' : 's'}
                </span>
                <label className="inline-flex items-center gap-2 text-xs text-textSecondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyUnack}
                    onChange={(e) => setOnlyUnack(e.target.checked)}
                    className="rounded border-borderSubtle accent-[var(--accent-primary)]"
                  />
                  <span>Unacknowledged only</span>
                </label>
              </div>

              {visibleAlerts.length === 0 ? (
                <div className="py-12 text-center text-xs text-textSecondary rounded-xl border border-dashed border-borderSubtle">
                  No incidents matching filter. All systems nominal.
                </div>
              ) : (
                <div className="space-y-2">
                  {visibleAlerts.map((alert) => {
                    const ts = alert.triggered_at || alert.timestamp || alert.created_at;
                    const timeStr = ts ? new Date(ts).toLocaleString() : '--';
                    const isCritical = alert.severity === 'critical';
                    const isWarning = alert.severity === 'warning';
                    const Icon = isCritical ? AlertOctagon : isWarning ? AlertTriangle : Info;
                    const sevClass = isCritical
                      ? 'bg-anomaly/15 text-anomaly border-anomaly/40'
                      : isWarning
                        ? 'bg-warning/15 text-warning border-warning/40'
                        : 'bg-accentPrimary/15 text-accentPrimary border-accentPrimary/40';

                    return (
                      <div
                        key={alert.id}
                        className={`flex items-start justify-between gap-3 rounded-xl border px-3.5 py-3 transition-opacity ${
                          alert.acknowledged
                            ? 'border-borderSubtle/50 bg-elevated/20 opacity-65'
                            : 'border-borderSubtle bg-elevated/50'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className={`mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono uppercase shrink-0 ${sevClass}`}
                          >
                            <Icon className="w-3 h-3" />
                            {alert.severity}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-textPrimary break-words">
                              {alert.message}
                            </p>
                            <div className="flex items-center gap-3 mt-1 text-[11px] font-mono text-textSecondary">
                              <span>{timeStr}</span>
                              {alert.observed_value !== null && alert.observed_value !== undefined && (
                                <span>observed={alert.observed_value.toFixed(2)}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        {!alert.acknowledged ? (
                          <button
                            type="button"
                            onClick={() => onAcknowledgeAlert(alert.id)}
                            className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-card hover:bg-healthy/20 text-textPrimary hover:text-healthy border border-borderSubtle transition-colors"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Acknowledge
                          </button>
                        ) : (
                          <span className="shrink-0 px-2 py-1 rounded bg-healthy/10 text-healthy text-[10px] font-mono uppercase">
                            Acknowledged
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
