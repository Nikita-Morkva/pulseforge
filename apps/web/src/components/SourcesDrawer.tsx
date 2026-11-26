import { useState } from 'react';
import { Check, Cpu, Globe, Play, Plus, Server, Terminal, Trash2, X } from 'lucide-react';
import { api } from '@/lib/api';
import type { DataSource } from '@/types/api';

interface SourcesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  sources: DataSource[];
  onRefresh: () => void;
}

export function SourcesDrawer({ isOpen, onClose, sources, onRefresh }: SourcesDrawerProps) {
  const [name, setName] = useState('');
  const [sourceType, setSourceType] = useState<'http_probe' | 'simulator' | 'local_host'>('http_probe');
  const [endpointUrl, setEndpointUrl] = useState('https://httpbin.org/status/200');
  const [intervalSec, setIntervalSec] = useState(5);
  const [submitting, setSubmitting] = useState(false);
  const [probingId, setProbingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!isOpen) return null;

  const copyIngestCurl = async (sourceId: string) => {
    const cmd = `curl -X POST http://localhost:8000/api/v1/ingest -H "Content-Type: application/json" -d '{"source_id":"${sourceId}","metric_name":"custom_latency_ms","value":185.5}'`;
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedId(sourceId);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      await api.createSource({
        name: name.trim(),
        source_type: sourceType,
        endpoint_url: sourceType === 'http_probe' ? endpointUrl.trim() : null,
        scrape_interval_sec: intervalSec,
        is_active: true,
      });
      setName('');
      onRefresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleProbe = async (id: string) => {
    setProbingId(id);
    try {
      await api.probeSource(id);
      onRefresh();
    } finally {
      setProbingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    await api.deleteSource(id);
    onRefresh();
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-md bg-card border-l border-borderSubtle h-full flex flex-col shadow-2xl">
        <div className="px-5 py-4 border-b border-borderSubtle bg-elevated/50 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-textPrimary">Telemetry Data Sources</h2>
            <p className="text-xs text-textSecondary">
              Configure live HTTP/HTTPS probers & synthetic simulators
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-borderSubtle text-textSecondary hover:text-textPrimary"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Add Source Form */}
          <form
            onSubmit={handleAdd}
            className="p-4 rounded-xl border border-borderSubtle bg-elevated/40 space-y-3"
          >
            <h3 className="text-xs font-semibold text-textPrimary uppercase tracking-wider">
              Register New Source
            </h3>

            <div>
              <label className="block text-[11px] text-textSecondary mb-1">Source Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Auth Service Health"
                className="w-full bg-card border border-borderSubtle rounded-lg px-2.5 py-1.5 text-xs text-textPrimary"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-textSecondary mb-1">Type</label>
                <select
                  value={sourceType}
                  onChange={(e) => setSourceType(e.target.value as 'http_probe' | 'simulator' | 'local_host')}
                  className="w-full bg-card border border-borderSubtle rounded-lg px-2.5 py-1.5 text-xs text-textPrimary"
                >
                  <option value="http_probe">HTTP Probe</option>
                  <option value="local_host">Live Host OS (psutil)</option>
                  <option value="simulator">Simulator</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-textSecondary mb-1">Interval (sec)</label>
                <input
                  type="number"
                  min={2}
                  max={300}
                  value={intervalSec}
                  onChange={(e) => setIntervalSec(Number(e.target.value))}
                  className="w-full bg-card border border-borderSubtle rounded-lg px-2.5 py-1.5 text-xs font-mono text-textPrimary"
                />
              </div>
            </div>

            {sourceType === 'http_probe' && (
              <div>
                <label className="block text-[11px] text-textSecondary mb-1">Endpoint URL</label>
                <input
                  type="url"
                  required
                  value={endpointUrl}
                  onChange={(e) => setEndpointUrl(e.target.value)}
                  placeholder="https://httpbin.org/status/200"
                  className="w-full bg-card border border-borderSubtle rounded-lg px-2.5 py-1.5 text-xs font-mono text-textPrimary"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-accentPrimary text-slate-950 hover:opacity-90 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{submitting ? 'Adding...' : 'Register Source'}</span>
            </button>
          </form>

          {/* Existing Sources */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-textSecondary uppercase tracking-wider">
              Active Sources ({sources.length})
            </h3>
            {sources.map((src) => {
              const Icon =
                src.source_type === 'http_probe'
                  ? Globe
                  : src.source_type === 'local_host'
                    ? Cpu
                    : Server;
              return (
                <div
                  key={src.id}
                  className="p-3 rounded-xl border border-borderSubtle bg-elevated/30 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Icon className="w-3.5 h-3.5 text-accentPrimary shrink-0" />
                      <span className="text-xs font-semibold text-textPrimary truncate">
                        {src.name}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-card border border-borderSubtle text-textSecondary">
                        {src.scrape_interval_sec}s
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-textSecondary mt-1 truncate">
                      {src.endpoint_url ||
                        (src.source_type === 'local_host'
                          ? 'Live OS CPU / RAM / Disk (psutil)'
                          : 'Built-in telemetry simulator')}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => copyIngestCurl(src.id)}
                      className="p-1.5 rounded-lg bg-card hover:bg-accentPrimary/15 text-textSecondary hover:text-accentPrimary border border-borderSubtle"
                      title="Copy Push API cURL (/api/v1/ingest)"
                    >
                      {copiedId === src.id ? (
                        <Check className="w-3.5 h-3.5 text-healthy" />
                      ) : (
                        <Terminal className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleProbe(src.id)}
                      disabled={probingId === src.id}
                      className="p-1.5 rounded-lg bg-card hover:bg-accentPrimary/15 text-textSecondary hover:text-accentPrimary border border-borderSubtle"
                      title="Trigger immediate probe"
                    >
                      <Play className={`w-3.5 h-3.5 ${probingId === src.id ? 'animate-pulse' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(src.id)}
                      className="p-1.5 rounded-lg bg-card hover:bg-anomaly/15 text-textSecondary hover:text-anomaly border border-borderSubtle"
                      title="Delete source"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
