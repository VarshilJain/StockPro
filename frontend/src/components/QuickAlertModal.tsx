import React, { useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { fmtPrice, cleanSymbol } from '../lib/format';
import { useToast } from '../contexts/ToastContext';
import { SymbolCombobox } from './SymbolCombobox';

interface QuickAlertModalProps {
  open: boolean;
  initialSymbol?: string;
  initialPrice?: number | null;
  pivotPrice?: number | null;
  onClose: () => void;
}

export function QuickAlertModal({
  open,
  initialSymbol = '',
  initialPrice = null,
  pivotPrice = null,
  onClose,
}: QuickAlertModalProps) {
  const [symbol, setSymbol] = useState(initialSymbol);
  const [condition, setCondition] = useState<'above' | 'below' | 'crosses_above' | 'crosses_below'>('above');
  const [targetPrice, setTargetPrice] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { showToast } = useToast();
  const qc = useQueryClient();

  useEffect(() => {
    if (open) {
      setSymbol(initialSymbol);
      setTargetPrice(initialPrice ? initialPrice.toFixed(2) : '');
      setNote('');
      setCondition('above');
    }
  }, [open, initialSymbol, initialPrice]);

  if (!open) return null;

  const pctDiff =
    initialPrice && targetPrice && Number(targetPrice) > 0
      ? ((Number(targetPrice) - initialPrice) / initialPrice) * 100
      : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!symbol.trim() || !targetPrice) return;
    setSubmitting(true);
    try {
      await apiFetch('/api/alerts', {
        method: 'POST',
        body: JSON.stringify({
          symbol: symbol.trim().toUpperCase(),
          condition,
          target_price: parseFloat(targetPrice),
          note: note.trim(),
        }),
      });
      qc.invalidateQueries({ queryKey: ['alerts'] });
      showToast(`Price alert set for ${cleanSymbol(symbol)} at ${fmtPrice(Number(targetPrice))}`, 'success');
      onClose();
    } catch (err: any) {
      showToast(err?.detail || 'Failed to create alert', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-md rounded-lg border shadow-xl p-5"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-[var(--border-hairline)]">
          <div className="flex items-center gap-2 font-semibold text-sm text-[var(--text-primary)]">
            <Bell className="w-4 h-4 text-[var(--warn-color)]" />
            <span>Set Price Alert</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] bg-transparent border-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Symbol</label>
            <SymbolCombobox value={symbol} onChange={setSymbol} />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Condition</label>
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value as any)}
              className="sp-select w-full"
            >
              <option value="above">Price Rises Above (&ge;)</option>
              <option value="below">Price Drops Below (&le;)</option>
              <option value="crosses_above">Crosses Above Level</option>
              <option value="crosses_below">Crosses Below Level</option>
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-[var(--text-secondary)]">Target Price (₹)</label>
              {initialPrice && (
                <span className="text-[11px] font-mono-num text-[var(--text-muted)]">
                  Last: {fmtPrice(initialPrice)}
                  {pctDiff !== null && (
                    <span
                      className="ml-1.5 font-semibold"
                      style={{ color: pctDiff >= 0 ? 'var(--pos-color)' : 'var(--neg-color)' }}
                    >
                      ({pctDiff >= 0 ? '+' : ''}{pctDiff.toFixed(2)}%)
                    </span>
                  )}
                </span>
              )}
            </div>
            <input
              type="number"
              step="0.05"
              required
              value={targetPrice}
              onChange={(e) => setTargetPrice(e.target.value)}
              placeholder="e.g. 2950.00"
              className="sp-input w-full font-mono-num"
            />
            {initialPrice && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {pivotPrice && pivotPrice > 0 && (
                  <button
                    type="button"
                    onClick={() => setTargetPrice(pivotPrice.toFixed(2))}
                    className="px-2 py-0.5 text-[11px] font-medium rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[var(--brand-primary)] cursor-pointer"
                  >
                    Pivot ({fmtPrice(pivotPrice)})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setTargetPrice((initialPrice * 1.05).toFixed(2))}
                  className="px-2 py-0.5 text-[11px] font-medium rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
                >
                  +5%
                </button>
                <button
                  type="button"
                  onClick={() => setTargetPrice((initialPrice * 0.95).toFixed(2))}
                  className="px-2 py-0.5 text-[11px] font-medium rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
                >
                  −5%
                </button>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Note (optional)</label>
            <input
              type="text"
              maxLength={150}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. VCP breakout trigger"
              className="sp-input w-full"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="sp-btn sp-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="sp-btn sp-btn-primary">
              <Bell className="w-3.5 h-3.5" />
              {submitting ? 'Saving...' : 'Create Alert'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
