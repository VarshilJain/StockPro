import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { createChart, IChartApi, LineStyle } from 'lightweight-charts';
import { Download, Heart, LayoutGrid, Table as TableIcon, ArrowUpRight, ChevronDown } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { cleanSymbol, fmtDate, fmtPct, fmtPrice, fmtQty } from '../lib/format';
import {
  aggregateMonthlyBars,
  aggregateWeeklyBars,
  calcEMA,
  calcSMA,
  normalizeOhlcv,
  OhlcvBar,
} from '../lib/indicators';
import { useTheme } from '../contexts/ThemeContext';
import { isSymbolSaved, useToggleWatchlist, useWatchlistSymbols } from '../hooks/useWatchlist';

const SCREEN_META: Record<string, { title: string; subtitle: string }> = {
  vcp: { title: 'Volatility Contraction Pattern (VCP)', subtitle: 'Tightening base contractions near 52W highs with dry-up volume' },
  'cup-and-handle': { title: 'Cup with Handle (C&H)', subtitle: 'Rounded accumulation cup with shallow handle consolidation' },
  'blue-sky': { title: 'All-Time Peak Breakout (APB)', subtitle: 'Breaking into blue-sky all-time high territory' },
  'multi-year-breakout': { title: 'Multi-Year Breakout (MYB)', subtitle: 'Clearing multi-year resistance ceilings' },
  'aged-ath': { title: 'Aged All-Time High', subtitle: 'Testing or clearing an ATH established well in the past' },
  'high-relative-volume': { title: 'High Relative Volume (5x)', subtitle: 'Unusual institutional volume surges vs 30-day average' },
  'high-delivery-volume': { title: 'High Delivery Volume (75%–99%)', subtitle: 'Elevated NSE cash delivery accumulation' },
  'rsi-divergence': { title: 'RSI Divergence', subtitle: 'Bullish/bearish momentum divergences between price and RSI(14)' },
  'ema-convergence': { title: 'EMA Convergence', subtitle: 'Tight multi-EMA ribbon alignment' },
  'golden-crossover': { title: 'Golden Crossover (50 / 200)', subtitle: '50 EMA crossing above 200 EMA' },
  'stage-2': { title: 'Stage 2 Uptrend', subtitle: 'Weinstein Stage 2 advancing leaders above 50 & 200 SMA' },
  'trend-resumption': { title: 'Trend Resumption', subtitle: 'Pullback bounce resuming primary Stage 2 trend' },
};

const BUCKET_META = [
  { key: 'forming', label: 'Forming', desc: 'Consolidating near pivot' },
  { key: 'fresh_breakout', label: 'Fresh Breakouts', desc: 'Cleared pivot in last 5 sessions' },
  { key: 'climbing', label: 'Climbing', desc: 'Sustained post-breakout trend' },
];

export function PatternScreensPage({ onSelectStock }: { onSelectStock: (s: string) => void }) {
  const { screenName = 'vcp' } = useParams<{ screenName: string }>();
  const navigate = useNavigate();
  const [bucket, setBucket] = useState<string>('fresh_breakout');
  const [mcap, setMcap] = useState<string>('all');
  const [tf, setTf] = useState<'D' | 'W' | 'M'>('D');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [convType, setConvType] = useState<'convergence_3' | 'convergence_4' | 'convergence_5'>('convergence_3');
  const [divFilter, setDivFilter] = useState<'all' | 'regular' | 'hidden'>('all');
  const [trFilter, setTrFilter] = useState<'all' | 'criteria1' | 'criteria2'>('all');
  const [visibleLimit, setVisibleLimit] = useState(20);
  const { data: watchlistSet } = useWatchlistSymbols();
  const toggleWatchlist = useToggleWatchlist();

  useEffect(() => {
    setVisibleLimit(20);
  }, [screenName, bucket, mcap]);

  const queryParams = new URLSearchParams();
  if (screenName === 'ema-convergence') queryParams.set('type', convType);
  if (mcap !== 'all') queryParams.set('min_market_cap', mcap);

  const { data, isLoading } = useQuery<any>({
    queryKey: ['screen-stages', screenName, convType, mcap],
    queryFn: () => apiFetch(`/api/screens/${encodeURIComponent(screenName)}/stages?${queryParams.toString()}`),
    staleTime: 1000 * 60 * 3,
  });

  const stages = data?.stages || {};
  const availableBuckets = useMemo(() => {
    const keys = Object.keys(stages);
    const ordered = ['forming', 'fresh_breakout', 'climbing'].filter((k) => keys.includes(k));
    const extras = keys.filter((k) => !['forming', 'fresh_breakout', 'climbing', 'played_out'].includes(k));
    return [...ordered, ...extras];
  }, [stages]);

  useEffect(() => {
    if (!availableBuckets.length) return;
    if (!stages[bucket] || (stages[bucket]?.symbols?.length === 0 && availableBuckets.some((k) => stages[k]?.symbols?.length > 0))) {
      const nonEmpty = availableBuckets.find((k) => stages[k]?.symbols?.length > 0);
      setBucket(nonEmpty || availableBuckets[0]);
    }
  }, [screenName, stages]);

  const rawItems: any[] = stages[bucket]?.symbols || [];
  const filteredItems = useMemo(() => {
    let items = rawItems;
    if (screenName === 'rsi-divergence' && divFilter !== 'all') {
      items = items.filter((it) => String(it.rsi_divergence_type || '').toLowerCase().includes(divFilter));
    }
    if (screenName === 'trend-resumption' && trFilter !== 'all') {
      const want = trFilter === 'criteria1' ? 'Criteria 1' : 'Criteria 2';
      items = items.filter((it) => it.criteria === want);
    }
    return items;
  }, [rawItems, screenName, divFilter, trFilter]);

  const cardItems = filteredItems.slice(0, visibleLimit);

  // Batch fetch OHLCV only when in Cards view
  const batchSymbols = useMemo(() => cardItems.map((i) => i.symbol).filter(Boolean), [cardItems]);
  const { data: batchOhlcv } = useQuery<any>({
    queryKey: ['ohlcv-batch', screenName, bucket, visibleLimit, batchSymbols.join(',')],
    queryFn: () =>
      apiFetch('/api/ohlcv/batch', {
        method: 'POST',
        body: JSON.stringify({ symbols: batchSymbols, days: 365 }),
      }),
    enabled: viewMode === 'cards' && batchSymbols.length > 0 && screenName !== 'rsi-divergence',
    staleTime: 1000 * 60 * 5,
  });

  const meta = SCREEN_META[screenName] || { title: screenName, subtitle: 'Pattern screen matches' };
  const exportUrl = `/api/export/screen/${encodeURIComponent(screenName)}${mcap !== 'all' ? `?min_market_cap=${mcap}` : ''}`;

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="sp-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[var(--text-primary)] m-0">{meta.title}</h2>
          <p className="text-xs text-[var(--text-muted)] m-0 mt-0.5">
            {meta.subtitle}
            {data?.as_of_date ? ` · As of ${fmtDate(data.as_of_date)}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select value={mcap} onChange={(e) => setMcap(e.target.value)} className="sp-select text-xs">
            <option value="all">All Market Caps</option>
            <option value="500">&gt; ₹500 Cr</option>
            <option value="5000">&gt; ₹5,000 Cr</option>
            <option value="20000">&gt; ₹20,000 Cr</option>
          </select>

          {screenName === 'ema-convergence' && (
            <select value={convType} onChange={(e) => setConvType(e.target.value as any)} className="sp-select text-xs">
              <option value="convergence_3">Convergence 3</option>
              <option value="convergence_4">Convergence 4</option>
              <option value="convergence_5">Convergence 5</option>
            </select>
          )}

          {screenName === 'rsi-divergence' && (
            <select value={divFilter} onChange={(e) => setDivFilter(e.target.value as any)} className="sp-select text-xs">
              <option value="all">All Divergences</option>
              <option value="regular">Regular Only</option>
              <option value="hidden">Hidden Only</option>
            </select>
          )}

          {screenName === 'trend-resumption' && (
            <select value={trFilter} onChange={(e) => setTrFilter(e.target.value as any)} className="sp-select text-xs">
              <option value="all">All Setups</option>
              <option value="criteria1">Criteria 1 (EMA 50)</option>
              <option value="criteria2">Criteria 2 (EMA 21)</option>
            </select>
          )}

          <div className="inline-flex p-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            {(['D', 'W', 'M'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTf(t)}
                className="px-2 py-1 rounded text-xs font-semibold border-0 cursor-pointer"
                style={{
                  background: tf === t ? 'var(--bg-surface)' : 'transparent',
                  color: tf === t ? 'var(--brand-primary)' : 'var(--text-muted)',
                }}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="inline-flex p-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium border-0 cursor-pointer"
              style={{
                background: viewMode === 'table' ? 'var(--bg-surface)' : 'transparent',
                color: viewMode === 'table' ? 'var(--brand-primary)' : 'var(--text-muted)',
              }}
            >
              <TableIcon className="w-3.5 h-3.5" />
              Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium border-0 cursor-pointer"
              style={{
                background: viewMode === 'cards' ? 'var(--bg-surface)' : 'transparent',
                color: viewMode === 'cards' ? 'var(--brand-primary)' : 'var(--text-muted)',
              }}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Charts
            </button>
          </div>

          <a href={exportUrl} className="sp-btn sp-btn-secondary h-[34px] text-xs no-underline">
            <Download className="w-3.5 h-3.5" />
            CSV
          </a>
        </div>
      </div>

      {/* Stage Buckets */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {(availableBuckets.length ? availableBuckets : BUCKET_META.map((b) => b.key)).map((bKey) => {
          const info = BUCKET_META.find((b) => b.key === bKey) || {
            key: bKey,
            label: bKey.replace(/_/g, ' '),
            desc: 'Active setups',
          };
          const cnt = stages[bKey]?.count ?? stages[bKey]?.symbols?.length ?? 0;
          const active = bucket === bKey;
          return (
            <button
              key={bKey}
              type="button"
              onClick={() => {
                setBucket(bKey);
                setVisibleLimit(20);
              }}
              className="sp-card p-3.5 text-left cursor-pointer transition-colors"
              style={{
                borderColor: active ? 'var(--brand-primary)' : 'var(--border-hairline)',
                background: active ? 'var(--bg-active)' : 'var(--bg-surface)',
              }}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  {info.label}
                </span>
                <span className="text-lg font-bold font-mono-num text-[var(--text-primary)]">{cnt}</span>
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-1">{info.desc}</div>
            </button>
          );
        })}
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="sp-card p-10 text-center text-xs text-[var(--text-muted)]">
          Loading {meta.title}...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="sp-card p-10 text-center text-xs text-[var(--text-muted)]">
          No symbols currently in the {bucket.replace(/_/g, ' ')} stage for this filter.
        </div>
      ) : viewMode === 'table' ? (() => {
        const hasCmp = filteredItems.some((it) => it.close != null);
        const hasDayChg = filteredItems.some((it) => it.close && it.open);
        const hasRs = filteredItems.some((it) => it.rs_rank != null);
        const hasPivot = filteredItems.some((it) => (it.pivot_price ?? it.base_high ?? it.myb_level ?? it.ath) != null);
        const hasDist = filteredItems.some((it) => {
          const p = it.pivot_price ?? it.base_high ?? it.myb_level ?? it.ath ?? null;
          return (it.pct_from_pivot ?? (it.close && p ? ((it.close - p) / p) * 100 : null)) != null;
        });
        const hasMcap = filteredItems.some((it) => it.market_cap_cr != null);

        return (
        <div className="sp-card overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--text-primary)] capitalize">
              {bucket.replace(/_/g, ' ')} Setups
            </span>
            <span className="font-mono-num text-[var(--text-muted)]">{filteredItems.length} stocks</span>
          </div>
          <div className="overflow-x-auto max-h-[68vh]">
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 bg-[var(--bg-subtle)] text-[var(--text-muted)] uppercase text-[11px]">
                <tr className="border-b border-[var(--border-hairline)]">
                  <th className="text-left px-3 py-2.5">Symbol</th>
                  {hasCmp && <th className="text-right px-3 py-2.5">CMP</th>}
                  {hasDayChg && <th className="text-right px-3 py-2.5">Day %</th>}
                  {hasRs && <th className="text-right px-3 py-2.5">RS Rank</th>}
                  {hasPivot && <th className="text-right px-3 py-2.5">Pivot / Level</th>}
                  {hasDist && <th className="text-right px-3 py-2.5">From Pivot</th>}
                  {hasMcap && <th className="text-right px-3 py-2.5">MCap (Cr)</th>}
                  <th className="text-right px-3 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((item, idx) => {
                  const sym = item.symbol;
                  const chg = item.close && item.open ? ((item.close - item.open) / item.open) * 100 : null;
                  const pivot = item.pivot_price ?? item.base_high ?? item.myb_level ?? item.ath ?? null;
                  const dist =
                    item.pct_from_pivot ??
                    (item.close && pivot ? ((item.close - pivot) / pivot) * 100 : null);
                  const isSaved = isSymbolSaved(watchlistSet, sym);

                  return (
                    <tr
                      key={`${sym}-${idx}`}
                      onClick={() => onSelectStock(sym)}
                      className="border-b border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] cursor-pointer"
                    >
                      <td className="px-3 py-2 font-mono-num font-semibold text-[var(--brand-primary)]">
                        {cleanSymbol(sym)}
                      </td>
                      {hasCmp && <td className="px-3 py-2 text-right font-mono-num font-semibold">{fmtPrice(item.close)}</td>}
                      {hasDayChg && (
                        <td
                          className="px-3 py-2 text-right font-mono-num font-semibold"
                          style={{ color: chg == null ? 'var(--text-muted)' : chg >= 0 ? 'var(--pos-color)' : 'var(--neg-color)' }}
                        >
                          {chg != null ? fmtPct(chg) : '—'}
                        </td>
                      )}
                      {hasRs && <td className="px-3 py-2 text-right font-mono-num">{item.rs_rank ?? '—'}</td>}
                      {hasPivot && <td className="px-3 py-2 text-right font-mono-num">{pivot ? fmtPrice(pivot) : '—'}</td>}
                      {hasDist && <td className="px-3 py-2 text-right font-mono-num">{dist != null ? fmtPct(dist, 1) : '—'}</td>}
                      {hasMcap && (
                        <td className="px-3 py-2 text-right font-mono-num text-[var(--text-secondary)]">
                          {item.market_cap_cr ? Number(item.market_cap_cr).toLocaleString('en-IN', { maximumFractionDigits: 0 }) : '—'}
                        </td>
                      )}
                      <td className="px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => toggleWatchlist.mutate({ symbol: sym, isSaved })}
                            className="p-1 rounded hover:bg-[var(--bg-subtle)] bg-transparent border-0 cursor-pointer"
                            title="Toggle Watchlist"
                          >
                            <Heart
                              className="w-3.5 h-3.5"
                              style={{
                                color: isSaved ? 'var(--neg-color)' : 'var(--text-muted)',
                                fill: isSaved ? 'var(--neg-color)' : 'none',
                              }}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate(`/chart?symbol=${encodeURIComponent(sym)}`)}
                            className="p-1 rounded hover:bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--brand-primary)] bg-transparent border-0 cursor-pointer"
                            title="Open Full Chart"
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" />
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
      })() : (
        <>
          <div className="grid grid-cols-1 gap-4">
            {cardItems.map((item) => (
              <PatternMiniCard
                key={item.symbol}
                item={item}
                screenName={screenName}
                tf={tf}
                preloadedOhlcv={batchOhlcv?.data?.[item.symbol]}
                isSaved={isSymbolSaved(watchlistSet, item.symbol)}
                onToggleWatchlist={() =>
                  toggleWatchlist.mutate({
                    symbol: item.symbol,
                    isSaved: isSymbolSaved(watchlistSet, item.symbol),
                  })
                }
                onInspect={() => onSelectStock(item.symbol)}
                onFullChart={() => navigate(`/chart?symbol=${encodeURIComponent(item.symbol)}`)}
              />
            ))}
          </div>

          {filteredItems.length > visibleLimit && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleLimit((v) => v + 20)}
                className="sp-btn sp-btn-secondary"
              >
                <ChevronDown className="w-4 h-4" />
                Show More ({cardItems.length} / {filteredItems.length})
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function PatternMiniCard({
  item,
  screenName,
  tf,
  preloadedOhlcv,
  isSaved,
  onToggleWatchlist,
  onInspect,
  onFullChart,
}: {
  item: any;
  screenName: string;
  tf: 'D' | 'W' | 'M';
  preloadedOhlcv?: any[];
  isSaved: boolean;
  onToggleWatchlist: () => void;
  onInspect: () => void;
  onFullChart: () => void;
}) {
  const chartWrapRef = useRef<HTMLDivElement>(null);
  const { resolvedTheme } = useTheme();
  const sym = item.symbol;

  const { data: fetchedOhlcv } = useQuery<any>({
    queryKey: ['pattern-card-ohlcv', sym, screenName],
    queryFn: async () => {
      if (screenName === 'rsi-divergence') {
        return apiFetch<any>(`/api/screens/rsi-divergence-points/${encodeURIComponent(sym)}`);
      }
      return apiFetch<any[]>(`/api/ohlcv/${encodeURIComponent(sym)}?days=365`);
    },
    enabled: !preloadedOhlcv,
    staleTime: 1000 * 60 * 5,
  });

  useEffect(() => {
    if (!chartWrapRef.current) return;
    const rawArr = preloadedOhlcv || (screenName === 'rsi-divergence' ? fetchedOhlcv?.ohlcv : fetchedOhlcv);
    if (!Array.isArray(rawArr) || !rawArr.length) return;

    const norm = normalizeOhlcv(rawArr);
    const bars: OhlcvBar[] =
      tf === 'W' ? aggregateWeeklyBars(norm) : tf === 'M' ? aggregateMonthlyBars(norm) : norm.slice(-220);
    if (!bars.length) return;

    const isDark = resolvedTheme === 'dark';
    const chart: IChartApi = createChart(chartWrapRef.current, {
      width: chartWrapRef.current.clientWidth || 720,
      height: 300,
      layout: {
        background: { color: 'transparent' },
        textColor: isDark ? '#8b96a8' : '#64748b',
        fontSize: 10.5,
        attributionLogo: false,
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { color: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.06)' },
      },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, fixLeftEdge: true, fixRightEdge: true },
      handleScroll: false,
      handleScale: false,
    });

    const candle = chart.addCandlestickSeries({
      upColor: '#16a34a',
      downColor: '#dc2626',
      borderVisible: false,
      wickUpColor: '#16a34a',
      wickDownColor: '#dc2626',
    });
    candle.setData(bars.map((b) => ({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close })));

    const pivot = item.pivot_price ?? item.base_high ?? item.myb_level ?? item.ath;
    if (pivot && Number(pivot) > 0) {
      candle.createPriceLine({
        price: Number(pivot),
        color: '#2563eb',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: `Pivot ₹${Number(pivot).toFixed(2)}`,
      });
    }

    if (screenName === 'vcp') {
      chart.addLineSeries({ color: '#06b6d4', lineWidth: 1, priceLineVisible: false, lastValueVisible: false }).setData(calcEMA(bars, 21));
      chart.addLineSeries({ color: '#f97316', lineWidth: 1, priceLineVisible: false, lastValueVisible: false }).setData(calcSMA(bars, 50));
    } else if (screenName === 'golden-crossover') {
      chart.addLineSeries({ color: '#f97316', lineWidth: 2, priceLineVisible: false, lastValueVisible: false }).setData(calcEMA(bars, 50));
      chart.addLineSeries({ color: '#a855f7', lineWidth: 2, priceLineVisible: false, lastValueVisible: false }).setData(calcEMA(bars, 200));
    } else if (screenName === 'stage-2' || screenName === 'cup-and-handle') {
      chart.addLineSeries({ color: '#f97316', lineWidth: 2, priceLineVisible: false, lastValueVisible: false }).setData(calcSMA(bars, 50));
      chart.addLineSeries({ color: '#a855f7', lineWidth: 2, priceLineVisible: false, lastValueVisible: false }).setData(calcSMA(bars, 200));
    } else if (screenName === 'trend-resumption') {
      chart.addLineSeries({ color: '#06b6d4', lineWidth: 1, priceLineVisible: false, lastValueVisible: false }).setData(calcEMA(bars, 21));
      chart.addLineSeries({ color: '#f97316', lineWidth: 2, priceLineVisible: false, lastValueVisible: false }).setData(calcEMA(bars, 50));
    }

    chart.timeScale().fitContent();
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) {
        if (e.contentRect.width > 0) chart.applyOptions({ width: Math.floor(e.contentRect.width) });
      }
    });
    ro.observe(chartWrapRef.current);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [preloadedOhlcv, fetchedOhlcv, tf, screenName, resolvedTheme, item]);

  const chg = item.close && item.open ? ((item.close - item.open) / item.open) * 100 : null;

  return (
    <div className="sp-card p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onInspect}
            className="text-sm font-bold font-mono-num text-[var(--brand-primary)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
          >
            {cleanSymbol(sym)}
          </button>
          <span className="text-xs font-mono-num font-semibold text-[var(--text-primary)]">{fmtPrice(item.close)}</span>
          {chg !== null && (
            <span
              className="text-[11px] font-mono-num font-semibold"
              style={{ color: chg >= 0 ? 'var(--pos-color)' : 'var(--neg-color)' }}
            >
              {fmtPct(chg)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleWatchlist}
            className="p-1 rounded hover:bg-[var(--bg-hover)] bg-transparent border-0 cursor-pointer"
          >
            <Heart
              className="w-3.5 h-3.5"
              style={{
                color: isSaved ? 'var(--neg-color)' : 'var(--text-muted)',
                fill: isSaved ? 'var(--neg-color)' : 'none',
              }}
            />
          </button>
          <button
            type="button"
            onClick={onFullChart}
            className="sp-btn sp-btn-secondary h-7 px-2 text-[11px]"
          >
            Chart <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div ref={chartWrapRef} className="w-full h-[300px]" />

      {(item.rs_rank != null || (item.pivot_price ?? item.base_high) != null || item.market_cap_cr != null) && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)] text-[11.5px]">
          {item.rs_rank != null && (
            <div>
              <span className="text-[var(--text-muted)]">RS </span>
              <strong className="font-mono-num">{item.rs_rank}</strong>
            </div>
          )}
          {(item.pivot_price ?? item.base_high) != null && (
            <div>
              <span className="text-[var(--text-muted)]">Pivot </span>
              <strong className="font-mono-num">{fmtPrice(item.pivot_price ?? item.base_high)}</strong>
            </div>
          )}
          {item.market_cap_cr != null && (
            <div>
              <span className="text-[var(--text-muted)]">MCap </span>
              <strong className="font-mono-num">{Math.round(item.market_cap_cr)} Cr</strong>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
