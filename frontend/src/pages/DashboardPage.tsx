import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, ArrowRight, Search, X, TrendingUp, TrendingDown } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { fmtDate, fmtNumber, fmtPct } from '../lib/format';
import { useToast } from '../contexts/ToastContext';

interface DashboardPageProps {
  onSelectStock: (symbol: string) => void;
}

export function DashboardPage({ onSelectStock }: DashboardPageProps) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { showToast } = useToast();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');

  const { data: strip } = useQuery<any>({
    queryKey: ['market-strip'],
    queryFn: () => apiFetch('/api/market-strip'),
    staleTime: 1000 * 60 * 3,
  });

  const { data: widgets = [], isLoading: widgetsLoading } = useQuery<any[]>({
    queryKey: ['dashboard-widgets'],
    queryFn: () => apiFetch('/api/dashboard/widgets'),
  });

  const { data: allSignals = [] } = useQuery<any[]>({
    queryKey: ['signal-registry'],
    queryFn: () => apiFetch('/api/signals'),
    enabled: pickerOpen,
    staleTime: 1000 * 60 * 15,
  });

  const summaryQueries = useQueries({
    queries: widgets.map((w) => ({
      queryKey: ['widget-summary', w.id],
      queryFn: () => apiFetch<any>(`/api/dashboard/widgets/${w.id}/summary`),
      staleTime: 1000 * 60 * 3,
    })),
  });

  const addWidget = useMutation({
    mutationFn: (signalId: number) =>
      apiFetch('/api/dashboard/widgets', {
        method: 'POST',
        body: JSON.stringify({ signal_id: signalId }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dashboard-widgets'] });
      setPickerOpen(false);
      showToast('Signal widget added', 'success');
    },
    onError: (err: any) => showToast(err?.detail || 'Could not add widget', 'error'),
  });

  const removeWidget = useMutation({
    mutationFn: (widgetId: number) =>
      apiFetch(`/api/dashboard/widgets/${widgetId}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dashboard-widgets'] });
      showToast('Widget removed', 'info');
    },
    onError: (err: any) => showToast(err?.detail || 'Could not remove widget', 'error'),
  });

  const activeSignalIds = useMemo(() => new Set(widgets.map((w) => w.signal_id)), [widgets]);
  const filteredSignals = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return allSignals.filter(
      (s) =>
        !q ||
        s.display_name?.toLowerCase().includes(q) ||
        s.category?.toLowerCase().includes(q) ||
        s.description?.toLowerCase().includes(q)
    );
  }, [allSignals, pickerQuery]);

  return (
    <div className="space-y-6">
      {/* Market Pulse Strip */}
      <section className="sp-card px-4 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-6">
          <IndexStat label="NIFTY 50" item={strip?.nifty_50} />
          <div className="hidden sm:block h-6 w-px bg-[var(--border-hairline)]" />
          <IndexStat label="NIFTY 500" item={strip?.nifty_500} />
        </div>

        {strip?.breadth && (
          <div className="flex-1 min-w-[240px] max-w-xl">
            <div className="flex items-center justify-between text-[11px] font-mono-num mb-1">
              <span style={{ color: 'var(--pos-color)' }}>
                Adv {strip.breadth.advancing} ({strip.breadth.advancing_pct}%)
              </span>
              <span className="text-[var(--text-muted)]">
                Unch {strip.breadth.unchanged}
              </span>
              <span style={{ color: 'var(--neg-color)' }}>
                Dec {strip.breadth.declining} ({strip.breadth.declining_pct}%)
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full overflow-hidden flex bg-[var(--bg-subtle)]">
              <div style={{ width: `${strip.breadth.advancing_pct}%`, background: 'var(--pos-color)' }} />
              <div style={{ width: `${strip.breadth.unchanged_pct}%`, background: 'var(--text-faint)' }} />
              <div style={{ width: `${strip.breadth.declining_pct}%`, background: 'var(--neg-color)' }} />
            </div>
          </div>
        )}

        <div className="flex items-center gap-4 text-xs">
          <div>
            <span className="text-[var(--text-muted)] mr-1.5">Turnover</span>
            <span className="font-mono-num font-semibold text-[var(--text-primary)]">
              {strip?.turnover_formatted || '—'}
            </span>
          </div>
          {strip?.as_of_date && (
            <span className="px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[11px] font-mono-num text-[var(--text-muted)]">
              {fmtDate(strip.as_of_date)}
            </span>
          )}
        </div>
      </section>

      {/* Custom Signal Widgets */}
      <section>
        <div className="flex items-center justify-between gap-3 mb-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)] m-0">My Signal Watch</h2>
            <p className="text-xs text-[var(--text-muted)] m-0 mt-0.5">
              Pinned technical signals ({widgets.length}/8 slots)
            </p>
          </div>
          <button
            type="button"
            disabled={widgets.length >= 8}
            onClick={() => {
              setPickerQuery('');
              setPickerOpen(true);
            }}
            className="sp-btn sp-btn-primary h-8 text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Signal Widget
          </button>
        </div>

        {widgetsLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="sp-card p-4 h-28 animate-pulse bg-[var(--bg-subtle)]" />
            ))}
          </div>
        ) : widgets.length === 0 ? (
          <div className="sp-card p-8 text-center">
            <div className="text-sm font-medium text-[var(--text-primary)] mb-1">No pinned signal widgets</div>
            <div className="text-xs text-[var(--text-muted)] mb-4">
              Pin up to 8 technical signals to monitor daily triggers at a glance.
            </div>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="sp-btn sp-btn-primary h-8 text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              Add First Widget
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {widgets.map((w, idx) => {
              const summary = summaryQueries[idx]?.data;
              return (
                <div
                  key={w.id}
                  onClick={() => navigate(`/scanner?signal=${encodeURIComponent(w.scanner_signal)}`)}
                  className="sp-card p-3.5 cursor-pointer hover:border-[var(--border-strong)] transition-colors flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                        {w.display_name}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                        {w.description || w.category}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeWidget.mutate(w.id);
                      }}
                      className="p-1 rounded hover:bg-[var(--neg-bg)] text-[var(--text-faint)] hover:text-[var(--neg-color)] bg-transparent border-0 cursor-pointer"
                      title="Remove widget"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-baseline gap-2">
                    {!summary ? (
                      <span className="text-xs text-[var(--text-muted)]">Loading...</span>
                    ) : !summary.data_available ? (
                      <span className="text-xs text-[var(--text-muted)]">Pending update</span>
                    ) : (
                      <>
                        <span className="text-2xl font-bold font-mono-num text-[var(--text-primary)]">
                          {summary.count}
                        </span>
                        <span className="text-xs text-[var(--text-muted)]">matched</span>
                      </>
                    )}
                  </div>

                  <div className="pt-2 border-t border-[var(--border-hairline)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                    <span className="font-mono-num">
                      {summary?.last_updated ? fmtDate(summary.last_updated) : '—'}
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-[var(--brand-primary)]">
                      Scan <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Signal Picker Modal */}
      {pickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
          onClick={() => setPickerOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-lg border shadow-xl flex flex-col max-h-[80vh]"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-hairline)]">
              <div className="text-sm font-semibold text-[var(--text-primary)]">Add Signal Widget</div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] bg-transparent border-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 border-b border-[var(--border-hairline)]">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 absolute left-2.5 pointer-events-none text-[var(--text-muted)]" />
                <input
                  type="text"
                  autoFocus
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder="Filter signals by name or category..."
                  className="sp-input w-full pl-9"
                  style={{ paddingLeft: '32px' }}
                />
              </div>
            </div>
            <div className="overflow-y-auto p-2 space-y-1">
              {filteredSignals.map((sig) => {
                const added = activeSignalIds.has(sig.signal_id);
                return (
                  <button
                    key={sig.signal_id}
                    type="button"
                    disabled={added || addWidget.isPending}
                    onClick={() => addWidget.mutate(sig.signal_id)}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-md border text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed hover:bg-[var(--bg-hover)]"
                    style={{
                      background: 'var(--bg-surface)',
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    <div className="min-w-0 pr-3">
                      <div className="text-[13px] font-medium text-[var(--text-primary)]">
                        {sig.display_name}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {sig.category} · {sig.description}
                      </div>
                    </div>
                    <span className="text-[11px] font-medium text-[var(--brand-primary)] shrink-0">
                      {added ? 'Pinned' : '+ Add'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function IndexStat({ label, item }: { label: string; item?: { close: number | null; change_pct: number } }) {
  const chg = item?.change_pct ?? 0;
  const isPos = chg >= 0;
  return (
    <div className="flex items-center gap-2.5">
      <span className="text-xs font-semibold text-[var(--text-secondary)]">{label}</span>
      <span className="text-sm font-bold font-mono-num text-[var(--text-primary)]">
        {item?.close != null ? fmtNumber(item.close, 2) : '—'}
      </span>
      {item?.close != null && (
        <span
          className="inline-flex items-center gap-0.5 text-[11px] font-mono-num font-semibold px-1.5 py-0.5 rounded"
          style={{
            color: isPos ? 'var(--pos-color)' : 'var(--neg-color)',
            background: isPos ? 'var(--pos-bg)' : 'var(--neg-bg)',
          }}
        >
          {isPos ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
          {fmtPct(chg)}
        </span>
      )}
    </div>
  );
}
