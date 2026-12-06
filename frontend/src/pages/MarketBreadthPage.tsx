import React, { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { createChart, LineStyle } from 'lightweight-charts';
import { RefreshCw } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { fmtDate } from '../lib/format';
import { useTheme } from '../contexts/ThemeContext';

export function MarketBreadthPage() {
  const [universe, setUniverse] = useState<'all' | 'nifty500' | 'nifty50'>('all');
  const [months, setMonths] = useState<6 | 12 | 24>(12);
  const [viewMode, setViewMode] = useState<'paired' | 'single'>('paired');
  const [singleEma, setSingleEma] = useState<number>(50);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const { data, isFetching } = useQuery<any>({
    queryKey: ['market-breadth', universe, months, refreshNonce],
    queryFn: () =>
      apiFetch(`/api/breadth/ema?universe=${universe}&months=${months}&refresh=${refreshNonce > 0 ? 'true' : 'false'}`),
    staleTime: 1000 * 60 * 5,
  });

  const cards: any[] = data?.summary_cards || [];
  const pairs: any[] = data?.pairs || [];
  const seriesMap: Record<string, { time: string; value: number | null }[]> = data?.series || {};

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="sp-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)] m-0">% of Stocks Above Key EMAs</h2>
          <div className="text-xs text-[var(--text-muted)] mt-0.5 font-mono-num">
            {data?.metadata
              ? `${data.metadata.as_of_time} · ${data.metadata.total_universe_stocks} active tickers`
              : 'Loading market breadth...'}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            {[
              { id: 'all', label: 'All NSE' },
              { id: 'nifty500', label: 'Nifty 500' },
              { id: 'nifty50', label: 'Nifty 50' },
            ].map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => setUniverse(u.id as any)}
                className="px-2.5 py-1 rounded text-xs font-medium border-0 cursor-pointer"
                style={{
                  background: universe === u.id ? 'var(--bg-surface)' : 'transparent',
                  color: universe === u.id ? 'var(--brand-primary)' : 'var(--text-muted)',
                }}
              >
                {u.label}
              </button>
            ))}
          </div>

          <div className="inline-flex p-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            {[6, 12, 24].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMonths(m as any)}
                className="px-2.5 py-1 rounded text-xs font-mono-num font-medium border-0 cursor-pointer"
                style={{
                  background: months === m ? 'var(--bg-surface)' : 'transparent',
                  color: months === m ? 'var(--brand-primary)' : 'var(--text-muted)',
                }}
              >
                {m === 6 ? '6M' : m === 12 ? '1Y' : '2Y'}
              </button>
            ))}
          </div>

          <div className="inline-flex p-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            {(['paired', 'single'] as const).map((vm) => (
              <button
                key={vm}
                type="button"
                onClick={() => setViewMode(vm)}
                className="px-2.5 py-1 rounded text-xs font-medium border-0 cursor-pointer capitalize"
                style={{
                  background: viewMode === vm ? 'var(--bg-surface)' : 'transparent',
                  color: viewMode === vm ? 'var(--brand-primary)' : 'var(--text-muted)',
                }}
              >
                {vm}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={isFetching}
            onClick={() => setRefreshNonce((n) => n + 1)}
            className="sp-btn sp-btn-secondary h-8 text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {cards.map((c) => {
          const badgeColor =
            c.current_pct >= 75
              ? 'var(--neg-color)'
              : c.current_pct <= 25
                ? 'var(--pos-color)'
                : 'var(--brand-primary)';
          return (
            <div key={c.period} className="sp-card p-3 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--text-secondary)]">{c.period_label}</span>
                <span className="text-[10.5px] font-semibold" style={{ color: badgeColor }}>
                  {c.state}
                </span>
              </div>
              <div className="text-xl font-bold font-mono-num text-[var(--text-primary)]">
                {c.current_pct.toFixed(1)}%
              </div>
              <div
                className="text-[11px] font-mono-num"
                style={{ color: c.change_pct >= 0 ? 'var(--pos-color)' : 'var(--neg-color)' }}
              >
                {c.change_pct >= 0 ? '+' : ''}
                {c.change_pct.toFixed(2)}% vs prev
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts */}
      {viewMode === 'paired' ? (
        <div className="space-y-4">
          {pairs.map((p) => (
            <BreadthChartCard
              key={p.id}
              title={p.title}
              subtitle={p.subtitle}
              lines={[
                { label: p.label_a, color: p.color_a, data: seriesMap[`ema_${p.period_a}`] || [] },
                { label: p.label_b, color: p.color_b, data: seriesMap[`ema_${p.period_b}`] || [] },
              ]}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {[10, 20, 50, 100, 150, 200].map((ema) => (
              <button
                key={ema}
                type="button"
                onClick={() => setSingleEma(ema)}
                className="px-3 py-1 rounded text-xs font-mono-num font-semibold border cursor-pointer"
                style={{
                  background: singleEma === ema ? 'var(--brand-primary)' : 'var(--bg-surface)',
                  borderColor: singleEma === ema ? 'var(--brand-primary)' : 'var(--border-hairline)',
                  color: singleEma === ema ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                {ema} EMA
              </button>
            ))}
          </div>
          <BreadthChartCard
            title={`% Stocks Above ${singleEma} EMA`}
            subtitle={`Universe: ${universe.toUpperCase()}`}
            lines={[{ label: `${singleEma} EMA`, color: '#2563eb', data: seriesMap[`ema_${singleEma}`] || [] }]}
          />
        </div>
      )}

      {/* Recent Threshold Crossings */}
      {Array.isArray(data?.recent_signals) && data.recent_signals.length > 0 && (
        <div className="sp-card overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] text-xs font-semibold">
            Recent Breadth Extremes (90D)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] text-[11px] uppercase">
                <tr className="border-b border-[var(--border-hairline)]">
                  <th className="text-left px-3 py-2">Date</th>
                  <th className="text-left px-3 py-2">EMA</th>
                  <th className="text-left px-3 py-2">Event</th>
                  <th className="text-right px-3 py-2">Reading</th>
                </tr>
              </thead>
              <tbody>
                {data.recent_signals.slice(0, 12).map((s: any, idx: number) => (
                  <tr key={idx} className="border-b border-[var(--border-hairline)]">
                    <td className="px-3 py-2 font-mono-num">{fmtDate(s.date)}</td>
                    <td className="px-3 py-2 font-mono-num font-semibold">{s.period_label}</td>
                    <td
                      className="px-3 py-2 font-medium"
                      style={{ color: s.type === 'bullish' ? 'var(--pos-color)' : 'var(--neg-color)' }}
                    >
                      {s.event}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-num">{s.value}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function BreadthChartCard({
  title,
  subtitle,
  lines,
}: {
  title: string;
  subtitle: string;
  lines: { label: string; color: string; data: { time: string; value: number | null }[] }[];
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    if (!wrapRef.current) return;
    const isDark = resolvedTheme === 'dark';
    const chart = createChart(wrapRef.current, {
      width: wrapRef.current.clientWidth || 720,
      height: 260,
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

    lines.forEach((ln, idx) => {
      const s = chart.addLineSeries({
        color: ln.color,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
        title: ln.label,
      });
      s.setData(ln.data.filter((d) => d.value !== null) as any);
      if (idx === 0) {
        s.createPriceLine({ price: 75, color: 'rgba(220,38,38,0.45)', lineWidth: 1, lineStyle: LineStyle.Dashed, title: 'OB 75' });
        s.createPriceLine({ price: 50, color: 'rgba(100,116,139,0.4)', lineWidth: 1, lineStyle: LineStyle.Dotted, title: '50' });
        s.createPriceLine({ price: 25, color: 'rgba(22,163,74,0.45)', lineWidth: 1, lineStyle: LineStyle.Dashed, title: 'OS 25' });
      }
    });

    chart.timeScale().fitContent();
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) {
        if (e.contentRect.width > 0) chart.applyOptions({ width: Math.floor(e.contentRect.width) });
      }
    });
    ro.observe(wrapRef.current);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [lines, resolvedTheme]);

  return (
    <div className="sp-card p-4 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-semibold text-[var(--text-primary)]">{title}</div>
          <div className="text-xs text-[var(--text-muted)]">{subtitle}</div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          {lines.map((l) => (
            <span key={l.label} className="inline-flex items-center gap-1.5 font-mono-num">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ background: l.color }} />
              {l.label}
            </span>
          ))}
        </div>
      </div>
      <div ref={wrapRef} className="w-full h-[260px]" />
    </div>
  );
}
