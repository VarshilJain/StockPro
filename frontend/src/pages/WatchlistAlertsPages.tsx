import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Download, Heart, Plus, RefreshCw, Trash2, ArrowUpRight } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { cleanSymbol, fmtDate, fmtPct, fmtPrice, fmtQty } from '../lib/format';
import { useToggleWatchlist, useWatchlistItems } from '../hooks/useWatchlist';
import { useToast } from '../contexts/ToastContext';
import { SymbolCombobox } from '../components/SymbolCombobox';

export function WatchlistPage({ onSelectStock }: { onSelectStock: (s: string) => void }) {
  const { data: items = [], isLoading, refetch } = useWatchlistItems();
  const toggleWatchlist = useToggleWatchlist();
  const [newSym, setNewSym] = useState('');
  const navigate = useNavigate();

  const addStock = () => {
    if (!newSym.trim()) return;
    toggleWatchlist.mutate({ symbol: newSym.trim().toUpperCase(), isSaved: false });
    setNewSym('');
  };

  return (
    <div className="space-y-4">
      <div className="sp-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 min-w-[260px] max-w-md">
          <SymbolCombobox value={newSym} onChange={setNewSym} placeholder="Add NSE symbol to watchlist..." className="flex-1" />
          <button type="button" onClick={addStock} className="sp-btn sp-btn-primary">
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-mono-num text-[var(--text-muted)] mr-2">{items.length} saved</span>
          <a href="/api/export/watchlist" className="sp-btn sp-btn-secondary no-underline text-xs">
            <Download className="w-3.5 h-3.5" />
            CSV
          </a>
          <button type="button" onClick={() => refetch()} className="sp-btn sp-btn-secondary text-xs">
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="sp-card p-10 text-center text-xs text-[var(--text-muted)]">Loading watchlist...</div>
      ) : items.length === 0 ? (
        <div className="sp-card p-12 text-center">
          <div className="text-sm font-semibold text-[var(--text-primary)] mb-1">Watchlist is empty</div>
          <div className="text-xs text-[var(--text-muted)]">
            Search any stock above or click the heart icon in Pattern Screens or Charts.
          </div>
        </div>
      ) : (() => {
        const getChg = (it: any) =>
          it.change_pct ?? (it.close != null && it.open ? ((it.close - it.open) / it.open) * 100 : null);
        const hasClose = items.some((it) => it.close != null);
        const hasChg = items.some((it) => getChg(it) != null);
        const hasRs = items.some((it) => it.rs_rank != null);
        const hasVol = items.some((it) => it.volume != null);
        const hasMcap = items.some((it) => it.market_cap_cr != null);
        const hasAdded = items.some((it) => Boolean(it.added_at));

        return (
        <div className="sp-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] uppercase text-[11px]">
                <tr className="border-b border-[var(--border-hairline)]">
                  <th className="text-left px-3 py-2.5">Symbol</th>
                  {hasClose && <th className="text-right px-3 py-2.5">Close</th>}
                  {hasChg && <th className="text-right px-3 py-2.5">Day %</th>}
                  {hasRs && <th className="text-right px-3 py-2.5">RS Rank</th>}
                  {hasVol && <th className="text-right px-3 py-2.5">Volume</th>}
                  {hasMcap && <th className="text-right px-3 py-2.5">MCap (Cr)</th>}
                  {hasAdded && <th className="text-left px-3 py-2.5">Added</th>}
                  <th className="text-right px-3 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it) => {
                  const chg = getChg(it);
                  return (
                  <tr
                    key={it.symbol}
                    onClick={() => onSelectStock(it.symbol)}
                    className="border-b border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] cursor-pointer"
                  >
                    <td className="px-3 py-2.5 font-mono-num font-semibold text-[var(--brand-primary)]">
                      {cleanSymbol(it.symbol)}
                    </td>
                    {hasClose && <td className="px-3 py-2.5 text-right font-mono-num font-semibold">{fmtPrice(it.close)}</td>}
                    {hasChg && (
                      <td
                        className="px-3 py-2.5 text-right font-mono-num font-semibold"
                        style={{
                          color:
                            chg == null
                              ? 'var(--text-muted)'
                              : chg >= 0
                                ? 'var(--pos-color)'
                                : 'var(--neg-color)',
                        }}
                      >
                        {chg != null ? fmtPct(chg) : '—'}
                      </td>
                    )}
                    {hasRs && <td className="px-3 py-2.5 text-right font-mono-num">{it.rs_rank ?? '—'}</td>}
                    {hasVol && <td className="px-3 py-2.5 text-right font-mono-num">{fmtQty(it.volume)}</td>}
                    {hasMcap && (
                      <td className="px-3 py-2.5 text-right font-mono-num">
                        {it.market_cap_cr ? Number(it.market_cap_cr).toLocaleString('en-IN', { maximumFractionDigits: 0 }) : '—'}
                      </td>
                    )}
                    {hasAdded && (
                      <td className="px-3 py-2.5 font-mono-num text-[var(--text-muted)]">
                        {it.added_at ? fmtDate(it.added_at) : '—'}
                      </td>
                    )}
                    <td className="px-3 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => navigate(`/chart?symbol=${encodeURIComponent(it.symbol)}`)}
                          className="p-1 rounded hover:bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--brand-primary)] bg-transparent border-0 cursor-pointer"
                          title="Open Terminal Chart"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleWatchlist.mutate({ symbol: it.symbol, isSaved: true })}
                          className="p-1 rounded hover:bg-[var(--neg-bg)] text-[var(--neg-color)] bg-transparent border-0 cursor-pointer"
                          title="Remove from watchlist"
                        >
                          <Heart className="w-3.5 h-3.5 fill-current" />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        );
      })()}
    </div>
  );
}

export function AlertsPage({ onSelectStock }: { onSelectStock: (s: string) => void }) {
  const qc = useQueryClient();
  const { showToast } = useToast();
  const [filter, setFilter] = useState<'all' | 'active' | 'triggered'>('all');
  const [symbol, setSymbol] = useState('');
  const [condition, setCondition] = useState('above');
  const [targetPrice, setTargetPrice] = useState('');
  const [note, setNote] = useState('');

  const { data: alerts = [], isLoading, refetch } = useQuery<any[]>({
    queryKey: ['alerts'],
    queryFn: () => apiFetch('/api/alerts'),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/alerts', {
        method: 'POST',
        body: JSON.stringify({
          symbol: symbol.trim().toUpperCase(),
          condition,
          target_price: parseFloat(targetPrice),
          note: note.trim(),
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['alerts'] });
      setSymbol('');
      setTargetPrice('');
      setNote('');
      showToast('Price alert created', 'success');
    },
    onError: (err: any) => showToast(err?.detail || 'Failed to create alert', 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/alerts/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['alerts'] });
      showToast('Alert removed', 'info');
    },
  });

  const activeCount = alerts.filter((a) => !a.is_triggered).length;
  const triggeredCount = alerts.filter((a) => a.is_triggered).length;

  const displayed = useMemo(() => {
    if (filter === 'active') return alerts.filter((a) => !a.is_triggered);
    if (filter === 'triggered') return alerts.filter((a) => a.is_triggered);
    return alerts;
  }, [alerts, filter]);

  return (
    <div className="space-y-4">
      {/* KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sp-card p-3.5">
          <div className="text-xs text-[var(--text-muted)]">Active Alerts</div>
          <div className="text-xl font-bold font-mono-num mt-1" style={{ color: 'var(--pos-color)' }}>
            {activeCount}
          </div>
        </div>
        <div className="sp-card p-3.5">
          <div className="text-xs text-[var(--text-muted)]">Triggered Alerts</div>
          <div className="text-xl font-bold font-mono-num mt-1" style={{ color: 'var(--warn-color)' }}>
            {triggeredCount}
          </div>
        </div>
        <div className="sp-card p-3.5">
          <div className="text-xs text-[var(--text-muted)]">Account Capacity</div>
          <div className="text-xl font-bold font-mono-num mt-1 text-[var(--text-primary)]">
            {activeCount} / 25
          </div>
        </div>
      </div>

      {/* Create Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (symbol.trim() && targetPrice) createMutation.mutate();
        }}
        className="sp-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.3fr_1.1fr_0.9fr_1.2fr_auto] gap-3 items-end"
      >
        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Symbol</label>
          <SymbolCombobox value={symbol} onChange={setSymbol} />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Condition</label>
          <select value={condition} onChange={(e) => setCondition(e.target.value)} className="sp-select w-full">
            <option value="above">Price Rises Above (&ge;)</option>
            <option value="below">Price Drops Below (&le;)</option>
            <option value="crosses_above">Crosses Above Level</option>
            <option value="crosses_below">Crosses Below Level</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Target (₹)</label>
          <input
            type="number"
            step="0.05"
            required
            value={targetPrice}
            onChange={(e) => setTargetPrice(e.target.value)}
            placeholder="2950.00"
            className="sp-input w-full font-mono-num"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Note</label>
          <input
            type="text"
            maxLength={150}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Setup / stop loss"
            className="sp-input w-full"
          />
        </div>
        <button type="submit" disabled={createMutation.isPending} className="sp-btn sp-btn-primary">
          <Bell className="w-3.5 h-3.5" />
          Create
        </button>
      </form>

      {/* Alerts Table */}
      <div className="sp-card overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex p-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            {(['all', 'active', 'triggered'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className="px-2.5 py-1 rounded text-xs font-medium border-0 cursor-pointer capitalize"
                style={{
                  background: filter === f ? 'var(--bg-surface)' : 'transparent',
                  color: filter === f ? 'var(--brand-primary)' : 'var(--text-muted)',
                }}
              >
                {f}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => refetch()} className="sp-btn sp-btn-secondary h-7 text-xs">
            <RefreshCw className="w-3 h-3" />
            Refresh
          </button>
        </div>

        {(() => {
          const hasCurrent = displayed.some((a) => a.current_price != null);
          const hasDiff = displayed.some((a) => a.diff_pct != null);
          const hasNote = displayed.some((a) => Boolean(a.note?.trim()));
          const colSpan = 5 + (hasCurrent ? 1 : 0) + (hasDiff ? 1 : 0) + (hasNote ? 1 : 0);

          return (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] uppercase text-[11px]">
              <tr className="border-b border-[var(--border-hairline)]">
                <th className="text-left px-3 py-2.5">Stock</th>
                <th className="text-left px-3 py-2.5">Condition</th>
                <th className="text-right px-3 py-2.5">Target</th>
                {hasCurrent && <th className="text-right px-3 py-2.5">Current</th>}
                {hasDiff && <th className="text-right px-3 py-2.5">Distance</th>}
                {hasNote && <th className="text-left px-3 py-2.5">Note</th>}
                <th className="text-left px-3 py-2.5">Status</th>
                <th className="text-right px-3 py-2.5">Action</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={colSpan} className="text-center py-8 text-[var(--text-muted)]">Loading alerts...</td>
                </tr>
              ) : displayed.length === 0 ? (
                <tr>
                  <td colSpan={colSpan} className="text-center py-8 text-[var(--text-muted)]">No alerts found.</td>
                </tr>
              ) : (
                displayed.map((a) => (
                  <tr key={a.id} className="border-b border-[var(--border-hairline)] hover:bg-[var(--bg-hover)]">
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => onSelectStock(a.symbol)}
                        className="font-mono-num font-semibold text-[var(--brand-primary)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                      >
                        {cleanSymbol(a.symbol)}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 text-[var(--text-secondary)] capitalize">
                      {String(a.condition || '').replace(/_/g, ' ')}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num font-semibold">{fmtPrice(a.target_price)}</td>
                    {hasCurrent && <td className="px-3 py-2.5 text-right font-mono-num">{fmtPrice(a.current_price)}</td>}
                    {hasDiff && (
                      <td className="px-3 py-2.5 text-right font-mono-num">
                        {a.diff_pct != null ? fmtPct(a.diff_pct) : '—'}
                      </td>
                    )}
                    {hasNote && <td className="px-3 py-2.5 text-[var(--text-muted)] max-w-[180px] truncate">{a.note || ''}</td>}
                    <td className="px-3 py-2.5">
                      <span
                        className="px-2 py-0.5 rounded text-[11px] font-semibold"
                        style={{
                          background: a.is_triggered ? 'var(--warn-bg)' : 'var(--pos-bg)',
                          color: a.is_triggered ? 'var(--warn-color)' : 'var(--pos-color)',
                        }}
                      >
                        {a.is_triggered ? 'Triggered' : 'Active'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => deleteMutation.mutate(a.id)}
                        className="p-1 rounded hover:bg-[var(--neg-bg)] text-[var(--text-muted)] hover:text-[var(--neg-color)] bg-transparent border-0 cursor-pointer"
                        title="Delete alert"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
          );
        })()}
      </div>
    </div>
  );
}
