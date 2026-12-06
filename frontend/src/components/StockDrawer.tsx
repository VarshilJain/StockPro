import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createChart, IChartApi, LineStyle } from 'lightweight-charts';
import { useQuery } from '@tanstack/react-query';
import { X, Heart, Bell, ArrowUpRight, Activity, CheckCircle2, AlertTriangle } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { cleanSymbol, fmtDate, fmtPct, fmtPrice } from '../lib/format';
import { normalizeOhlcv } from '../lib/indicators';
import { useTheme } from '../contexts/ThemeContext';
import { isSymbolSaved, useToggleWatchlist, useWatchlistSymbols } from '../hooks/useWatchlist';
import { QuickAlertModal } from './QuickAlertModal';

interface StockDrawerProps {
  symbol: string | null;
  onClose: () => void;
}

export function StockDrawer({ symbol, onClose }: StockDrawerProps) {
  const navigate = useNavigate();
  const { resolvedTheme } = useTheme();
  const { data: watchlistSet } = useWatchlistSymbols();
  const toggleWatchlist = useToggleWatchlist();
  const [alertOpen, setAlertOpen] = useState(false);

  const chartWrapRef = useRef<HTMLDivElement>(null);
  const chartApiRef = useRef<IChartApi | null>(null);

  const { data: meta } = useQuery({
    queryKey: ['stock-meta', symbol],
    queryFn: () => apiFetch<any>(`/api/stock-metadata/${encodeURIComponent(symbol!)}`),
    enabled: !!symbol,
  });

  const { data: confluence, isLoading: confLoading } = useQuery({
    queryKey: ['confluence', symbol],
    queryFn: () => apiFetch<any>(`/api/confluence/${encodeURIComponent(symbol!)}`),
    enabled: !!symbol,
  });

  const { data: ohlcvRaw, isLoading: ohlcvLoading } = useQuery({
    queryKey: ['ohlcv', symbol, 180],
    queryFn: () => apiFetch<any[]>(`/api/ohlcv/${encodeURIComponent(symbol!)}?days=180`),
    enabled: !!symbol,
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && symbol && !alertOpen) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [symbol, alertOpen, onClose]);

  useEffect(() => {
    if (!symbol || !chartWrapRef.current) return;
    const bars = normalizeOhlcv(ohlcvRaw || []);
    if (!bars.length) return;

    let disposed = false;
    const isDark = resolvedTheme === 'dark';
    const chart = createChart(chartWrapRef.current, {
      width: chartWrapRef.current.clientWidth || 480,
      height: 220,
      layout: {
        background: { color: 'transparent' },
        textColor: isDark ? '#8b96a8' : '#64748b',
        fontSize: 11,
        attributionLogo: false,
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { color: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.06)' },
      },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, fixLeftEdge: true, fixRightEdge: true },
    });
    chartApiRef.current = chart;

    const candle = chart.addCandlestickSeries({
      upColor: '#16a34a',
      downColor: '#dc2626',
      borderVisible: false,
      wickUpColor: '#16a34a',
      wickDownColor: '#dc2626',
    });
    candle.setData(bars.map((b) => ({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close })));

    const pivot = confluence?.key_metrics?.base_high;
    if (pivot && pivot > 0) {
      candle.createPriceLine({
        price: pivot,
        color: '#2563eb',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: `Pivot ₹${pivot.toFixed(2)}`,
      });
    }

    chart.timeScale().fitContent();

    const ro = new ResizeObserver((entries) => {
      if (disposed) return;
      for (const e of entries) {
        if (e.contentRect.width > 0) {
          chart.applyOptions({ width: Math.floor(e.contentRect.width) });
        }
      }
    });
    ro.observe(chartWrapRef.current);

    return () => {
      disposed = true;
      ro.disconnect();
      chartApiRef.current = null;
      try { chart.remove(); } catch {}
    };
  }, [symbol, ohlcvRaw, confluence?.key_metrics?.base_high, resolvedTheme]);

  if (!symbol) return null;

  const bars = normalizeOhlcv(ohlcvRaw || []);
  const latest = bars[bars.length - 1];
  const prev = bars[bars.length - 2];
  const cmp = confluence?.key_metrics?.close ?? latest?.close ?? null;
  const chgPct = latest && prev && prev.close ? ((latest.close - prev.close) / prev.close) * 100 : null;
  const km = confluence?.key_metrics || {};
  const isSaved = isSymbolSaved(watchlistSet, symbol);

  const distHigh = cmp && km.high_52w ? ((cmp - km.high_52w) / km.high_52w) * 100 : null;
  const distLow = cmp && km.low_52w ? ((cmp - km.low_52w) / km.low_52w) * 100 : null;

  const score = confluence?.score;
  const scoreColor =
    score >= 65 ? 'var(--pos-color)' : score >= 45 ? 'var(--warn-color)' : 'var(--neg-color)';

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px]" onClick={onClose} />
      <aside
        className="fixed top-0 right-0 bottom-0 z-50 w-full max-w-[540px] flex flex-col border-l shadow-2xl"
        style={{ background: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)' }}
        role="dialog"
        aria-modal="true"
      >
        <header
          className="px-5 py-3.5 border-b flex items-start justify-between gap-3"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-base font-bold font-mono-num tracking-tight text-[var(--text-primary)]">
                {cleanSymbol(symbol)}
              </span>
              {cmp !== null && (
                <span className="text-sm font-semibold font-mono-num text-[var(--text-primary)]">
                  {fmtPrice(cmp)}
                </span>
              )}
              {chgPct !== null && (
                <span
                  className="text-xs font-mono-num font-semibold px-1.5 py-0.5 rounded"
                  style={{
                    color: chgPct >= 0 ? 'var(--pos-color)' : 'var(--neg-color)',
                    background: chgPct >= 0 ? 'var(--pos-bg)' : 'var(--neg-bg)',
                  }}
                >
                  {fmtPct(chgPct)}
                </span>
              )}
            </div>
            <div className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
              {meta?.company_name || symbol}
              {meta?.sector ? ` · ${meta.sector}` : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-muted)] bg-transparent border-0 cursor-pointer"
            aria-label="Close drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="sp-card p-3">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2">
              <span>6M Daily Price</span>
              {km.base_high > 0 && (
                <span className="font-mono-num text-[var(--brand-primary)]">
                  Pivot {fmtPrice(km.base_high)}
                </span>
              )}
            </div>
            <div className="h-[220px] w-full relative">
              {ohlcvLoading ? (
                <div className="h-full flex items-center justify-center text-xs text-[var(--text-muted)]">
                  Loading chart...
                </div>
              ) : bars.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-[var(--text-muted)]">
                  No price data available
                </div>
              ) : (
                <div ref={chartWrapRef} className="w-full h-full" />
              )}
            </div>
          </div>

          <div className="sp-card p-3.5">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <Activity className="w-3.5 h-3.5 text-[var(--brand-primary)]" />
                <span>Signal Confluence</span>
              </div>
              {score !== undefined && (
                <span
                  className="text-xs font-mono-num font-bold px-2 py-0.5 rounded border"
                  style={{
                    color: scoreColor,
                    borderColor: 'var(--border-hairline)',
                    background: 'var(--bg-subtle)',
                  }}
                >
                  {score}/100
                </span>
              )}
            </div>

            {confLoading ? (
              <div className="text-xs text-[var(--text-muted)] py-2">Evaluating signals...</div>
            ) : confluence ? (
              <>
                <div className="text-[13px] font-semibold text-[var(--text-primary)]">{confluence.label}</div>
                <div className="text-xs text-[var(--text-muted)] mt-0.5 mb-3">
                  {confluence.summary} {confluence.as_of ? `(${fmtDate(confluence.as_of)})` : ''}
                </div>

                {Array.isArray(confluence.active_bullish) && confluence.active_bullish.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {confluence.active_bullish.map((b: string) => (
                      <span
                        key={b}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium"
                        style={{ background: 'var(--pos-bg)', color: 'var(--pos-color)' }}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {b}
                      </span>
                    ))}
                  </div>
                )}

                {Array.isArray(confluence.active_bearish) && confluence.active_bearish.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {confluence.active_bearish.map((b: string) => (
                      <span
                        key={b}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium"
                        style={{ background: 'var(--neg-bg)', color: 'var(--neg-color)' }}
                      >
                        <AlertTriangle className="w-3 h-3" />
                        {b}
                      </span>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="text-xs text-[var(--text-muted)]">No confluence snapshot available.</div>
            )}
          </div>

          <div className="sp-card p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2.5">
              Key Metrics
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
              {km.rs_rank != null && (
                <div className="flex justify-between border-b border-[var(--border-hairline)] pb-1.5">
                  <span className="text-[var(--text-muted)]">RS Rating</span>
                  <span className="font-mono-num font-semibold">{km.rs_rank}</span>
                </div>
              )}
              {km.stage != null && km.stage !== 0 && (
                <div className="flex justify-between border-b border-[var(--border-hairline)] pb-1.5">
                  <span className="text-[var(--text-muted)]">Stage</span>
                  <span className="font-mono-num font-semibold">Stage {km.stage}</span>
                </div>
              )}
              {km.rsi14 != null && (
                <div className="flex justify-between border-b border-[var(--border-hairline)] pb-1.5">
                  <span className="text-[var(--text-muted)]">RSI (14)</span>
                  <span className="font-mono-num font-semibold">{km.rsi14.toFixed(1)}</span>
                </div>
              )}
              {km.delivery_pct != null && (
                <div className="flex justify-between border-b border-[var(--border-hairline)] pb-1.5">
                  <span className="text-[var(--text-muted)]">Delivery %</span>
                  <span className="font-mono-num font-semibold">{(km.delivery_pct * 100).toFixed(1)}%</span>
                </div>
              )}
              {distHigh !== null && (
                <div className="flex justify-between border-b border-[var(--border-hairline)] pb-1.5">
                  <span className="text-[var(--text-muted)]">vs 52W High</span>
                  <span className="font-mono-num font-semibold">{fmtPct(distHigh, 1)}</span>
                </div>
              )}
              {distLow !== null && (
                <div className="flex justify-between border-b border-[var(--border-hairline)] pb-1.5">
                  <span className="text-[var(--text-muted)]">vs 52W Low</span>
                  <span className="font-mono-num font-semibold">{fmtPct(distLow, 1)}</span>
                </div>
              )}
              {km.market_cap_cr != null && km.market_cap_cr > 0 && (
                <div className="flex justify-between col-span-2 pt-0.5">
                  <span className="text-[var(--text-muted)]">Market Cap</span>
                  <span className="font-mono-num font-semibold">
                    ₹{Number(km.market_cap_cr).toLocaleString('en-IN', { maximumFractionDigits: 0 })} Cr
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        <footer
          className="px-4 py-3 border-t flex items-center gap-2"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <button
            type="button"
            onClick={() => toggleWatchlist.mutate({ symbol, isSaved })}
            className="sp-btn sp-btn-secondary"
          >
            <Heart
              className="w-3.5 h-3.5"
              style={{
                color: isSaved ? 'var(--neg-color)' : 'var(--text-muted)',
                fill: isSaved ? 'var(--neg-color)' : 'none',
              }}
            />
            {isSaved ? 'Saved' : 'Watchlist'}
          </button>

          <button type="button" onClick={() => setAlertOpen(true)} className="sp-btn sp-btn-secondary">
            <Bell className="w-3.5 h-3.5 text-[var(--warn-color)]" />
            Alert
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              navigate(`/chart?symbol=${encodeURIComponent(symbol)}`);
            }}
            className="sp-btn sp-btn-primary ml-auto"
          >
            Full Chart
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </footer>
      </aside>

      <QuickAlertModal
        open={alertOpen}
        initialSymbol={symbol}
        initialPrice={cmp}
        pivotPrice={km.base_high || null}
        onClose={() => setAlertOpen(false)}
      />
    </>
  );
}
