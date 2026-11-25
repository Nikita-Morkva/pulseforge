import { useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { DASHBOARD_TEMPLATES, type DashboardTemplate } from '@/lib/templates';
import { api } from '@/lib/api';
import type { DashboardDetail, DataSource } from '@/types/api';

interface NewDashboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  sources: DataSource[];
  onCreated: (dashboard: DashboardDetail) => void;
}

export function NewDashboardModal({
  isOpen,
  onClose,
  sources,
  onCreated,
}: NewDashboardModalProps) {
  const [selectedTemplate, setSelectedTemplate] = useState<DashboardTemplate>(DASHBOARD_TEMPLATES[0]);
  const [name, setName] = useState('Production Ops');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  if (!isOpen) return null;

  const handleCreate = async () => {
    setCreating(true);
    try {
      const created = await api.createDashboard({
        name: name.trim() || selectedTemplate.name,
        description: description.trim() || selectedTemplate.description,
        theme: selectedTemplate.theme,
        is_default: false,
      });

      const primarySourceId = sources[0]?.id;
      const createdWidgets = [];

      for (const tplWidget of selectedTemplate.widgets) {
        const w = await api.createWidget({
          dashboard_id: created.id,
          title: tplWidget.title,
          widget_type: tplWidget.widget_type,
          layout: tplWidget.layout,
          config: {
            ...tplWidget.config,
            source_id: primarySourceId,
          },
        });
        createdWidgets.push(w);
      }

      onCreated({
        ...created,
        widgets: createdWidgets,
      });
      onClose();
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl rounded-2xl border border-borderSubtle bg-card shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-borderSubtle bg-elevated/50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-accentPrimary" />
            <h2 className="text-sm font-bold text-textPrimary">Create Dashboard from Template</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-borderSubtle text-textSecondary hover:text-textPrimary"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {DASHBOARD_TEMPLATES.map((tpl) => {
              const active = tpl.id === selectedTemplate.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setSelectedTemplate(tpl);
                    setName(tpl.name);
                  }}
                  className={`text-left p-3 rounded-xl border transition-all ${
                    active
                      ? 'border-accentPrimary bg-accentPrimary/10'
                      : 'border-borderSubtle bg-elevated/40 hover:border-textSecondary/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-textPrimary">{tpl.name}</span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-card border border-borderSubtle text-accentPrimary">
                      {tpl.badge}
                    </span>
                  </div>
                  <p className="text-[11px] text-textSecondary mt-1 leading-snug">
                    {tpl.description}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="space-y-2.5">
            <div>
              <label className="block text-xs font-medium text-textSecondary mb-1">
                Dashboard Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-elevated border border-borderSubtle rounded-lg px-3 py-2 text-xs text-textPrimary"
                placeholder="e.g. Core API Mission Control"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-textSecondary mb-1">
                Description (optional)
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full bg-elevated border border-borderSubtle rounded-lg px-3 py-2 text-xs text-textPrimary"
                placeholder={selectedTemplate.description}
              />
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-borderSubtle bg-elevated/40 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-elevated text-textPrimary border border-borderSubtle"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={creating}
            onClick={handleCreate}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-accentPrimary text-slate-950 hover:opacity-90 disabled:opacity-50"
          >
            {creating ? 'Provisioning...' : 'Create Dashboard'}
          </button>
        </div>
      </div>
    </div>
  );
}
