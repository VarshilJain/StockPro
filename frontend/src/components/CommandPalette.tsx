import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, ArrowRight, LineChart, Layers } from 'lucide-react';
import { useSymbols } from '../hooks/useSymbols';
import { cleanSymbol } from '../lib/format';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelectStock: (symbol: string) => void;
}

const ROUTE_COMMANDS = [
  { label: 'Dashboard', path: '/', category: 'Navigation' },
  { label: 'Watchlist', path: '/watchlist', category: 'Navigation' },
  { label: 'Price Alerts', path: '/alerts', category: 'Navigation' },
  { label: 'Stock Chart Terminal', path: '/chart', category: 'Research' },
  { label: 'Stock History', path: '/history', category: 'Research' },
  { label: 'Fundamental Analysis', path: '/fundamentals', category: 'Research' },
  { label: 'Sector Heatmap', path: '/heatmap/sector', category: 'Research' },
  { label: 'Industry Heatmap', path: '/heatmap/industry', category: 'Research' },
  { label: 'Market Breadth (EMAs)', path: '/market-breadth', category: 'Research' },
  { label: 'Bulk & Block Deals', path: '/deals', category: 'Research' },
  { label: 'FII & DII Flows', path: '/fii-dii', category: 'Research' },
  { label: 'Technical Signal Scanner', path: '/scanner', category: 'Scanners' },
  { label: 'Custom Scan Builder', path: '/scan-builder', category: 'Scanners' },
  { label: 'VCP (Volatility Contraction)', path: '/screens/vcp', category: 'Pattern Screens' },
  { label: 'Cup with Handle (C&H)', path: '/screens/cup-and-handle', category: 'Pattern Screens' },
  { label: 'All-Time Peak Breakout (APB)', path: '/screens/blue-sky', category: 'Pattern Screens' },
  { label: 'Multi-Year Breakout (MYB)', path: '/screens/multi-year-breakout', category: 'Pattern Screens' },
  { label: 'Aged All-Time High (ATH)', path: '/screens/aged-ath', category: 'Pattern Screens' },
  { label: 'High Relative Volume (5x)', path: '/screens/high-relative-volume', category: 'Pattern Screens' },
  { label: 'High Delivery Volume (75%-99%)', path: '/screens/high-delivery-volume', category: 'Pattern Screens' },
  { label: 'RSI Divergence', path: '/screens/rsi-divergence', category: 'Pattern Screens' },
  { label: 'EMA Convergence (3/4/5)', path: '/screens/ema-convergence', category: 'Pattern Screens' },
  { label: 'Golden Crossover (50/200)', path: '/screens/golden-crossover', category: 'Pattern Screens' },
  { label: 'Stage 2 Uptrend', path: '/screens/stage-2', category: 'Pattern Screens' },
  { label: 'Trend Resumption', path: '/screens/trend-resumption', category: 'Pattern Screens' },
];

export function CommandPalette({ open, onClose, onSelectStock }: CommandPaletteProps) {
  const { data: symbols = [] } = useSymbols();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matchedRoutes = ROUTE_COMMANDS.filter(
      (r) => !q || r.label.toLowerCase().includes(q) || r.category.toLowerCase().includes(q)
    ).slice(0, q ? 6 : 8);

    const matchedSymbols = (q
      ? symbols.filter((s) => s.toLowerCase().includes(q) || cleanSymbol(s).toLowerCase().includes(q))
      : ['RELIANCE.NS', 'TCS.NS', 'HDFCBANK.NS', 'INFY.NS', 'ICICIBANK.NS', '^NSEI']
    )
      .slice(0, 10)
      .map((sym) => ({
        type: 'stock' as const,
        label: cleanSymbol(sym),
        sublabel: sym,
        symbol: sym,
      }));

    return [
      ...matchedSymbols,
      ...matchedRoutes.map((r) => ({
        type: 'route' as const,
        label: r.label,
        sublabel: r.category,
        path: r.path,
      })),
    ];
  }, [query, symbols]);

  if (!open) return null;

  const activate = (item: (typeof items)[number]) => {
    onClose();
    if (item.type === 'stock') {
      onSelectStock(item.symbol);
    } else {
      navigate(item.path);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/55 backdrop-blur-[3px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-lg rounded-lg border shadow-2xl overflow-hidden"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-[var(--border-hairline)]">
          <Search className="w-4 h-4 text-[var(--brand-primary)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => Math.min(i + 1, items.length - 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => Math.max(i - 1, 0));
              } else if (e.key === 'Enter' && items[activeIdx]) {
                e.preventDefault();
                activate(items[activeIdx]);
              } else if (e.key === 'Escape') {
                onClose();
              }
            }}
            placeholder="Jump to ticker, screen, or tool..."
            className="flex-1 bg-transparent border-0 outline-none text-sm text-[var(--text-primary)] placeholder:text-[var(--text-faint)]"
          />
          <kbd className="text-[11px] font-mono-num px-1.5 py-0.5 rounded border border-[var(--border-hairline)] text-[var(--text-muted)] bg-[var(--bg-subtle)]">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-1.5">
          {items.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--text-muted)]">No matching tickers or screens</div>
          ) : (
            items.map((it, idx) => {
              const active = idx === activeIdx;
              return (
                <button
                  key={it.type === 'stock' ? `s-${it.symbol}` : `r-${it.path}`}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => activate(it)}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-md text-left border-0 cursor-pointer transition-colors"
                  style={{
                    background: active ? 'var(--brand-primary)' : 'transparent',
                    color: active ? '#ffffff' : 'var(--text-primary)',
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {it.type === 'stock' ? (
                      <LineChart className="w-3.5 h-3.5 shrink-0 opacity-80" />
                    ) : (
                      <Layers className="w-3.5 h-3.5 shrink-0 opacity-80" />
                    )}
                    <span className={`text-[13px] font-medium truncate ${it.type === 'stock' ? 'font-mono-num font-semibold' : ''}`}>
                      {it.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className="text-[11px]"
                      style={{ color: active ? 'rgba(255,255,255,0.8)' : 'var(--text-muted)' }}
                    >
                      {it.sublabel}
                    </span>
                    <ArrowRight className="w-3 h-3 opacity-70" />
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
