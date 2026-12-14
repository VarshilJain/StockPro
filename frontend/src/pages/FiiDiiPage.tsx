import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownUp, Download, RefreshCw } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { exportRowsToCSV, fmtDateShort, fmtNumber } from '../lib/format';

interface CashEntry {
  category: string;
  date: string;
  buy_cr: number;
  sell_cr: number;
  net_cr: number;
}

interface CashSnapshot {
  date: string | null;
  date_iso: string | null;
  fii: CashEntry | null;
  dii: CashEntry | null;
  combined_net: number;
}

interface NsdlDailyRow {
  date: string;
  display_date: string;
  equity_buy_cr: number;
  equity_sell_cr: number;
  equity_net_cr: number;
  equity_net_usd_m: number;
  debt_net_cr: number;
  hybrid_mf_net_cr: number;
  total_buy_cr: number;
  total_sell_cr: number;
  total_net_cr: number;
  total_net_usd_m: number;
}

interface NsdlBreakdownRow {
  category: string;
  route: string;
  buy_cr: number;
  sell_cr: number;
  net_cr: number;
  net_usd_m: number;
}

interface NsdlDerivativeRow {
  display_date: string;
  product: string;
  buy_contracts: number;
  buy_cr: number;
  sell_contracts: number;
  sell_cr: number;
  net_cr: number;
  oi_contracts: number;
  oi_cr: number;
}

interface ParticipantRow {
  participant: string;
  fut_idx_long: number;
  fut_idx_short: number;
  fut_idx_net: number;
  fut_idx_long_pct: number;
  fut_stk_long: number;
  fut_stk_short: number;
  fut_stk_net: number;
  opt_idx_call_net: number;
  opt_idx_put_net: number;
  total_long: number;
  total_short: number;
}

type PeriodKey = 'latest' | '7d' | '30d';

const PERIOD_OPTIONS: { id: PeriodKey; label: string; shortLabel: string }[] = [
  { id: 'latest', label: 'Latest Date', shortLabel: 'Latest' },
  { id: '7d', label: 'Last 7 Days', shortLabel: '7D' },
  { id: '30d', label: 'Last 30 Days', shortLabel: '30D' },
];

interface FiiDiiPayload {
  period: PeriodKey;
  period_label: string;
  as_on_date: string;
  range_label?: string;
  fetched_at: string;
  stale?: boolean;
  warning?: string | null;
  nse_cash: {
    all_exchanges: CashSnapshot;
    nse_only: CashSnapshot | null;
  } | null;
  provisional_history: {
    date: string;
    display_date: string;
    fii_buy_cr: number;
    fii_sell_cr: number;
    fii_net_cr: number;
    dii_buy_cr: number;
    dii_sell_cr: number;
    dii_net_cr: number;
    combined_net_cr: number;
  }[];
  nsdl: {
    as_on_date: string | null;
    range_label?: string;
    period_summary: {
      days: number;
      inflow_days: number;
      outflow_days: number;
      equity_buy_cr: number;
      equity_sell_cr: number;
      equity_net_cr: number;
      equity_net_usd_m: number;
      debt_net_cr: number;
      total_net_cr: number;
      total_net_usd_m: number;
    };
    daily_series: NsdlDailyRow[];
    latest_breakdown: NsdlBreakdownRow[];
    derivatives: NsdlDerivativeRow[];
  } | null;
  participant_oi: {
    date: string;
    display_date: string;
    fii_summary: ParticipantRow | null;
    participants: ParticipantRow[];
  } | null;
}

function fmtCrore(val: number | null | undefined, signed = false): string {
  if (val === null || val === undefined || isNaN(Number(val))) return '—';
  const num = Number(val);
  const absStr = Math.abs(num).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const prefix = signed ? (num > 0 ? '+' : num < 0 ? '−' : '') : num < 0 ? '−' : '';
  return `${prefix}₹${absStr} Cr`;
}

function fmtSignedInt(val: number | null | undefined): string {
  if (val === null || val === undefined || isNaN(Number(val))) return '—';
  const num = Math.round(Number(val));
  const prefix = num > 0 ? '+' : num < 0 ? '−' : '';
  return `${prefix}${Math.abs(num).toLocaleString('en-IN')}`;
}

export function FiiDiiPage() {
  const [period, setPeriod] = useState<PeriodKey>('latest');
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [chartMetric, setChartMetric] = useState<'equity' | 'total'>('equity');

  const { data, isLoading, isFetching, error } = useQuery<FiiDiiPayload>({
    queryKey: ['fii-dii', period, refreshNonce],
    queryFn: () =>
      apiFetch<FiiDiiPayload>(
        `/api/fii-dii?period=${period}&refresh=${refreshNonce > 0 ? 'true' : 'false'}`
      ),
    staleTime: 1000 * 60 * 5,
  });

  const allExch = data?.nse_cash?.all_exchanges;
  const nseOnly = data?.nse_cash?.nse_only;
  const fii = allExch?.fii;
  const dii = allExch?.dii;
  const fiiOi = data?.participant_oi?.fii_summary;
  const nsdl = data?.nsdl;
  const dailySeries = nsdl?.daily_series || [];
  const pSummary = nsdl?.period_summary;
  const periodMeta = PERIOD_OPTIONS.find((p) => p.id === period)!;

  const maxAbsBar = useMemo(() => {
    if (!dailySeries.length) return 1;
    const vals = dailySeries.map((d) =>
      Math.abs(chartMetric === 'equity' ? d.equity_net_cr : d.total_net_cr)
    );
    return Math.max(1, ...vals);
  }, [dailySeries, chartMetric]);

  const handleExport = () => {
    const rows: (string | number)[][] = [];
    if (dailySeries.length > 0) {
      for (const d of dailySeries) {
        rows.push([
          'NSDL_FPI',
          d.date,
          d.equity_buy_cr,
          d.equity_sell_cr,
          d.equity_net_cr,
          d.debt_net_cr,
          d.total_net_cr,
          d.total_net_usd_m,
        ]);
      }
      exportRowsToCSV(
        `fii_dii_flows_${period}_${data?.as_on_date || 'latest'}.csv`,
        [
          'Source',
          'Date',
          'Equity Buy (Cr)',
          'Equity Sell (Cr)',
          'Equity Net (Cr)',
          'Debt Net (Cr)',
          'Total FPI Net (Cr)',
          'Total Net (USD M)',
        ],
        rows
      );
      return;
    }

    const hist = data?.provisional_history || [];
    exportRowsToCSV(
      `nse_fii_dii_provisional.csv`,
      ['Date', 'FII Buy (Cr)', 'FII Sell (Cr)', 'FII Net (Cr)', 'DII Buy (Cr)', 'DII Sell (Cr)', 'DII Net (Cr)', 'Combined Net (Cr)'],
      hist.map((h) => [
        h.date,
        h.fii_buy_cr,
        h.fii_sell_cr,
        h.fii_net_cr,
        h.dii_buy_cr,
        h.dii_sell_cr,
        h.dii_net_cr,
        h.combined_net_cr,
      ])
    );
  };

  return (
    <div className="space-y-4">
      {/* Header Strip */}
      <div className="sp-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="w-8 h-8 rounded-md flex items-center justify-center shrink-0"
            style={{ background: 'var(--brand-tint)', color: 'var(--brand-primary)' }}
          >
            <ArrowDownUp className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-[var(--text-primary)] m-0">
                FII &amp; DII Institutional Flows
              </h2>
              {data && (
                <span className="text-[11px] font-mono-num px-2 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-secondary)]">
                  {period === 'latest'
                    ? `Latest Session: ${data.as_on_date}`
                    : `${data.range_label || data.as_on_date} · ${pSummary?.days ?? 0} trading days`}
                </span>
              )}
              {data?.stale && (
                <span
                  className="text-[11px] px-2 py-0.5 rounded font-medium"
                  style={{ background: 'var(--warn-bg)', color: 'var(--warn-color)' }}
                >
                  Cached Snapshot
                </span>
              )}
            </div>
            <div className="text-xs text-[var(--text-muted)] mt-0.5">
              NSE provisional cash inflows/outflows, NSDL confirmed FPI trends ({periodMeta.label}), and F&amp;O open interest
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Period Switcher */}
          <div className="inline-flex p-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className="px-2.5 py-1 rounded text-xs font-medium border-0 cursor-pointer transition-colors"
                style={{
                  background: period === opt.id ? 'var(--bg-surface)' : 'transparent',
                  color: period === opt.id ? 'var(--brand-primary)' : 'var(--text-muted)',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setRefreshNonce((n) => n + 1)}
            disabled={isFetching}
            className="sp-btn sp-btn-secondary text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            <span>{isFetching ? 'Refreshing…' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={!data}
            className="sp-btn sp-btn-secondary text-xs"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {data?.warning && (
        <div
          className="sp-card px-3.5 py-2.5 text-xs"
          style={{
            background: 'var(--warn-bg)',
            borderColor: 'rgba(217, 119, 6, 0.3)',
            color: 'var(--warn-color)',
          }}
        >
          {data.warning}
        </div>
      )}

      {isLoading ? (
        <div className="sp-card p-8 text-center text-xs text-[var(--text-muted)]">
          Loading NSE &amp; NSDL institutional flow data ({periodMeta.label})…
        </div>
      ) : error ? (
        <div className="sp-card p-8 text-center space-y-2">
          <div className="text-sm font-semibold text-[var(--neg-color)]">
            Could not load FII &amp; DII flows
          </div>
          <div className="text-xs text-[var(--text-muted)]">
            {(error as Error).message || 'NSE/NSDL endpoints did not respond.'}
          </div>
          <button
            type="button"
            onClick={() => setRefreshNonce((n) => n + 1)}
            className="sp-btn sp-btn-primary text-xs mt-2"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {/* Top KPI Cards */}
          {period === 'latest' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* FII Net */}
              <div className="sp-card p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    FII / FPI Cash Net
                  </span>
                  {fii && (
                    <span
                      className="text-[10px] font-bold px-1.5 py-0.5 rounded"
                      style={{
                        background: fii.net_cr >= 0 ? 'var(--pos-bg)' : 'var(--neg-bg)',
                        color: fii.net_cr >= 0 ? 'var(--pos-color)' : 'var(--neg-color)',
                      }}
                    >
                      {fii.net_cr >= 0 ? 'INFLOW' : 'OUTFLOW'}
                    </span>
                  )}
                </div>
                <div
                  className="text-xl font-bold font-mono-num mt-1"
                  style={{
                    color: fii
                      ? fii.net_cr >= 0
                        ? 'var(--pos-color)'
                        : 'var(--neg-color)'
                      : 'var(--text-primary)',
                  }}
                >
                  {fii ? fmtCrore(fii.net_cr, true) : '—'}
                </div>
                <div className="text-[11px] font-mono-num text-[var(--text-muted)] mt-1">
                  {fii
                    ? `Buy ${fmtCrore(fii.buy_cr)} · Sell ${fmtCrore(fii.sell_cr)}`
                    : 'Unavailable'}
                </div>
                {nseOnly?.fii && (
                  <div className="text-[11px] font-mono-num text-[var(--text-faint)] mt-0.5">
                    NSE-only: {fmtCrore(nseOnly.fii.net_cr, true)}
                  </div>
                )}
              </div>

              {/* DII Net */}
              <div className="sp-card p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    DII Cash Net
                  </span>
                  {dii && (
                    <span
                      className="text-[10px] font-bold px-1.5 py-0.5 rounded"
                      style={{
                        background: dii.net_cr >= 0 ? 'var(--pos-bg)' : 'var(--neg-bg)',
                        color: dii.net_cr >= 0 ? 'var(--pos-color)' : 'var(--neg-color)',
                      }}
                    >
                      {dii.net_cr >= 0 ? 'INFLOW' : 'OUTFLOW'}
                    </span>
                  )}
                </div>
                <div
                  className="text-xl font-bold font-mono-num mt-1"
                  style={{
                    color: dii
                      ? dii.net_cr >= 0
                        ? 'var(--pos-color)'
                        : 'var(--neg-color)'
                      : 'var(--text-primary)',
                  }}
                >
                  {dii ? fmtCrore(dii.net_cr, true) : '—'}
                </div>
                <div className="text-[11px] font-mono-num text-[var(--text-muted)] mt-1">
                  {dii
                    ? `Buy ${fmtCrore(dii.buy_cr)} · Sell ${fmtCrore(dii.sell_cr)}`
                    : 'Unavailable'}
                </div>
                {nseOnly?.dii && (
                  <div className="text-[11px] font-mono-num text-[var(--text-faint)] mt-0.5">
                    NSE-only: {fmtCrore(nseOnly.dii.net_cr, true)}
                  </div>
                )}
              </div>

              {/* Combined Net */}
              <div className="sp-card p-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Combined Institutional Net
                </div>
                <div
                  className="text-xl font-bold font-mono-num mt-1"
                  style={{
                    color: allExch
                      ? allExch.combined_net >= 0
                        ? 'var(--pos-color)'
                        : 'var(--neg-color)'
                      : 'var(--text-primary)',
                  }}
                >
                  {allExch ? fmtCrore(allExch.combined_net, true) : '—'}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-1">
                  FII + DII net cash flow (NSE + BSE + MSEI)
                </div>
                {nseOnly && (
                  <div className="text-[11px] font-mono-num text-[var(--text-faint)] mt-0.5">
                    NSE-only combined: {fmtCrore(nseOnly.combined_net, true)}
                  </div>
                )}
              </div>

              {/* FII Index Futures Positioning */}
              <div className="sp-card p-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  FII Index Futures Long %
                </div>
                <div className="text-xl font-bold font-mono-num text-[var(--text-primary)] mt-1">
                  {fiiOi ? `${fiiOi.fut_idx_long_pct.toFixed(1)}% Long` : '—'}
                </div>
                {fiiOi && (
                  <>
                    <div className="w-full h-1.5 rounded-full overflow-hidden bg-[var(--neg-bg)] mt-2">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, Math.max(0, fiiOi.fut_idx_long_pct))}%`,
                          background:
                            fiiOi.fut_idx_long_pct >= 50
                              ? 'var(--pos-color)'
                              : 'var(--neg-color)',
                        }}
                      />
                    </div>
                    <div className="text-[11px] font-mono-num text-[var(--text-muted)] mt-1.5">
                      Net: {fmtSignedInt(fiiOi.fut_idx_net)} ({fiiOi.fut_idx_long.toLocaleString('en-IN')} L /{' '}
                      {fiiOi.fut_idx_short.toLocaleString('en-IN')} S)
                    </div>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Period FPI Equity Net */}
              <div className="sp-card p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    FPI Equity Net ({periodMeta.shortLabel})
                  </span>
                  {pSummary && (
                    <span
                      className="text-[10px] font-bold px-1.5 py-0.5 rounded"
                      style={{
                        background: pSummary.equity_net_cr >= 0 ? 'var(--pos-bg)' : 'var(--neg-bg)',
                        color: pSummary.equity_net_cr >= 0 ? 'var(--pos-color)' : 'var(--neg-color)',
                      }}
                    >
                      {pSummary.equity_net_cr >= 0 ? 'INFLOW' : 'OUTFLOW'}
                    </span>
                  )}
                </div>
                <div
                  className="text-xl font-bold font-mono-num mt-1"
                  style={{
                    color: pSummary
                      ? pSummary.equity_net_cr >= 0
                        ? 'var(--pos-color)'
                        : 'var(--neg-color)'
                      : 'var(--text-primary)',
                  }}
                >
                  {pSummary ? fmtCrore(pSummary.equity_net_cr, true) : '—'}
                </div>
                <div className="text-[11px] font-mono-num text-[var(--text-muted)] mt-1">
                  {pSummary
                    ? `${pSummary.inflow_days} inflow / ${pSummary.outflow_days} outflow days (${pSummary.equity_net_usd_m >= 0 ? '+' : '−'}$${Math.abs(pSummary.equity_net_usd_m).toFixed(1)}M)`
                    : '—'}
                </div>
              </div>

              {/* Period Total FPI Net */}
              <div className="sp-card p-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  FPI Total Net ({periodMeta.shortLabel})
                </div>
                <div
                  className="text-xl font-bold font-mono-num mt-1"
                  style={{
                    color: pSummary
                      ? pSummary.total_net_cr >= 0
                        ? 'var(--pos-color)'
                        : 'var(--neg-color)'
                      : 'var(--text-primary)',
                  }}
                >
                  {pSummary ? fmtCrore(pSummary.total_net_cr, true) : '—'}
                </div>
                <div className="text-[11px] font-mono-num text-[var(--text-muted)] mt-1">
                  {pSummary
                    ? `Debt ${fmtCrore(pSummary.debt_net_cr, true)} · ${pSummary.days} sessions`
                    : '—'}
                </div>
              </div>

              {/* Latest NSE FII vs DII Cash */}
              <div className="sp-card p-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Latest NSE Cash ({allExch?.date || '—'})
                </div>
                <div className="mt-1 space-y-0.5 text-xs font-mono-num">
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--text-muted)]">FII / FPI:</span>
                    <strong
                      style={{
                        color: fii
                          ? fii.net_cr >= 0
                            ? 'var(--pos-color)'
                            : 'var(--neg-color)'
                          : 'var(--text-primary)',
                      }}
                    >
                      {fii ? fmtCrore(fii.net_cr, true) : '—'}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--text-muted)]">DII:</span>
                    <strong
                      style={{
                        color: dii
                          ? dii.net_cr >= 0
                            ? 'var(--pos-color)'
                            : 'var(--neg-color)'
                          : 'var(--text-primary)',
                      }}
                    >
                      {dii ? fmtCrore(dii.net_cr, true) : '—'}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between pt-0.5 border-t border-[var(--border-hairline)]">
                    <span className="text-[var(--text-muted)]">Combined:</span>
                    <strong>{allExch ? fmtCrore(allExch.combined_net, true) : '—'}</strong>
                  </div>
                </div>
              </div>

              {/* FII Index Futures Positioning */}
              <div className="sp-card p-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  FII Index Futures Long %
                </div>
                <div className="text-xl font-bold font-mono-num text-[var(--text-primary)] mt-1">
                  {fiiOi ? `${fiiOi.fut_idx_long_pct.toFixed(1)}% Long` : '—'}
                </div>
                {fiiOi && (
                  <>
                    <div className="w-full h-1.5 rounded-full overflow-hidden bg-[var(--neg-bg)] mt-2">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, Math.max(0, fiiOi.fut_idx_long_pct))}%`,
                          background:
                            fiiOi.fut_idx_long_pct >= 50
                              ? 'var(--pos-color)'
                              : 'var(--neg-color)',
                        }}
                      />
                    </div>
                    <div className="text-[11px] font-mono-num text-[var(--text-muted)] mt-1.5">
                      Net: {fmtSignedInt(fiiOi.fut_idx_net)} ({fiiOi.fut_idx_long.toLocaleString('en-IN')} L /{' '}
                      {fiiOi.fut_idx_short.toLocaleString('en-IN')} S)
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* NSDL Confirmed FPI Flows */}
          {nsdl && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              {/* Left: Daily Bars & Daily Table */}
              <div className="xl:col-span-7 sp-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)] m-0">
                      NSDL Confirmed FPI Daily Flows ({periodMeta.label})
                    </h3>
                    {pSummary && (
                      <div className="text-[11.5px] font-mono-num text-[var(--text-muted)] mt-0.5 flex flex-wrap gap-3">
                        <span>
                          Equity:{' '}
                          <strong
                            style={{
                              color:
                                pSummary.equity_net_cr >= 0
                                  ? 'var(--pos-color)'
                                  : 'var(--neg-color)',
                            }}
                          >
                            {fmtCrore(pSummary.equity_net_cr, true)}
                          </strong>
                        </span>
                        <span>
                          Debt:{' '}
                          <strong
                            style={{
                              color:
                                pSummary.debt_net_cr >= 0
                                  ? 'var(--pos-color)'
                                  : 'var(--neg-color)',
                            }}
                          >
                            {fmtCrore(pSummary.debt_net_cr, true)}
                          </strong>
                        </span>
                        <span>
                          Total:{' '}
                          <strong
                            style={{
                              color:
                                pSummary.total_net_cr >= 0
                                  ? 'var(--pos-color)'
                                  : 'var(--neg-color)',
                            }}
                          >
                            {fmtCrore(pSummary.total_net_cr, true)} ({fmtSignedInt(pSummary.total_net_usd_m)}M $)
                          </strong>
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="inline-flex p-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
                    {(
                      [
                        { id: 'equity', label: 'Equity' },
                        { id: 'total', label: 'Total FPI' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setChartMetric(m.id)}
                        className="px-2.5 py-1 rounded text-xs font-medium border-0 cursor-pointer"
                        style={{
                          background: chartMetric === m.id ? 'var(--bg-surface)' : 'transparent',
                          color: chartMetric === m.id ? 'var(--brand-primary)' : 'var(--text-muted)',
                        }}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Diverging Bar Chart */}
                {dailySeries.length > 0 && (
                  <div className="border border-[var(--border-hairline)] rounded-md p-3 bg-[var(--bg-subtle)] max-h-[340px] overflow-y-auto">
                    <div className="space-y-1.5">
                      {[...dailySeries].reverse().map((d) => {
                        const val = chartMetric === 'equity' ? d.equity_net_cr : d.total_net_cr;
                        const pct = Math.min(100, Math.round((Math.abs(val) / maxAbsBar) * 100));
                        const pos = val >= 0;
                        return (
                          <div key={d.date} className="grid grid-cols-[64px_1fr_115px] items-center gap-2 text-xs">
                            <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                              {fmtDateShort(d.date)}
                            </span>
                            <div className="h-4 bg-[var(--bg-surface)] rounded overflow-hidden flex items-center border border-[var(--border-hairline)]">
                              <div
                                className="h-full transition-all"
                                style={{
                                  width: `${Math.max(2, pct)}%`,
                                  background: pos ? 'var(--pos-color)' : 'var(--neg-color)',
                                  opacity: 0.85,
                                }}
                              />
                            </div>
                            <span
                              className="font-mono-num text-[11.5px] font-semibold text-right"
                              style={{ color: pos ? 'var(--pos-color)' : 'var(--neg-color)' }}
                            >
                              {fmtCrore(val, true)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Daily Table */}
                <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 bg-[var(--bg-surface)]">
                      <tr className="border-b border-[var(--border-hairline)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                        <th className="py-2 pr-3 font-semibold">Date</th>
                        <th className="py-2 px-2 font-semibold text-right">Equity Buy</th>
                        <th className="py-2 px-2 font-semibold text-right">Equity Sell</th>
                        <th className="py-2 px-2 font-semibold text-right">Equity Net</th>
                        <th className="py-2 px-2 font-semibold text-right">Debt Net</th>
                        <th className="py-2 pl-2 font-semibold text-right">Total Net</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)]">
                      {[...dailySeries].reverse().map((d) => (
                        <tr key={d.date} className="hover:bg-[var(--bg-hover)]">
                          <td className="py-2 pr-3 font-mono-num whitespace-nowrap">{d.display_date}</td>
                          <td className="py-2 px-2 text-right font-mono-num">{fmtNumber(d.equity_buy_cr)}</td>
                          <td className="py-2 px-2 text-right font-mono-num">{fmtNumber(d.equity_sell_cr)}</td>
                          <td
                            className="py-2 px-2 text-right font-mono-num font-semibold"
                            style={{ color: d.equity_net_cr >= 0 ? 'var(--pos-color)' : 'var(--neg-color)' }}
                          >
                            {fmtCrore(d.equity_net_cr, true)}
                          </td>
                          <td
                            className="py-2 px-2 text-right font-mono-num"
                            style={{ color: d.debt_net_cr >= 0 ? 'var(--pos-color)' : 'var(--neg-color)' }}
                          >
                            {fmtCrore(d.debt_net_cr, true)}
                          </td>
                          <td
                            className="py-2 pl-2 text-right font-mono-num font-semibold"
                            style={{ color: d.total_net_cr >= 0 ? 'var(--pos-color)' : 'var(--neg-color)' }}
                          >
                            {fmtCrore(d.total_net_cr, true)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Right: Asset Class Breakdown */}
              <div className="xl:col-span-5 sp-card p-4 space-y-3">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)] m-0">
                    NSDL FPI Breakdown by Asset Class ({periodMeta.shortLabel})
                  </h3>
                  <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                    Confirmed custodian settlement report ({nsdl.range_label || nsdl.as_on_date || 'Latest'})
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-hairline)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                        <th className="py-2 pr-2 font-semibold">Category</th>
                        <th className="py-2 px-2 font-semibold text-right">Buy (Cr)</th>
                        <th className="py-2 px-2 font-semibold text-right">Sell (Cr)</th>
                        <th className="py-2 px-2 font-semibold text-right">Net (Cr)</th>
                        <th className="py-2 pl-2 font-semibold text-right">Net ($M)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)]">
                      {(nsdl.latest_breakdown || []).map((row, idx) => {
                        const isTotal = row.route === 'Total';
                        return (
                          <tr
                            key={`${row.category}-${row.route}-${idx}`}
                            className={isTotal ? 'bg-[var(--bg-subtle)] font-semibold' : 'hover:bg-[var(--bg-hover)]'}
                          >
                            <td className="py-2 pr-2">{row.category}</td>
                            <td className="py-2 px-2 text-right font-mono-num">{fmtNumber(row.buy_cr)}</td>
                            <td className="py-2 px-2 text-right font-mono-num">{fmtNumber(row.sell_cr)}</td>
                            <td
                              className="py-2 px-2 text-right font-mono-num font-semibold"
                              style={{ color: row.net_cr >= 0 ? 'var(--pos-color)' : 'var(--neg-color)' }}
                            >
                              {fmtCrore(row.net_cr, true)}
                            </td>
                            <td
                              className="py-2 pl-2 text-right font-mono-num"
                              style={{ color: row.net_usd_m >= 0 ? 'var(--pos-color)' : 'var(--neg-color)' }}
                            >
                              {row.net_usd_m >= 0 ? '+' : '−'}${Math.abs(row.net_usd_m).toFixed(2)}M
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Participant F&O OI + NSDL Derivatives Trades */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* Participant-wise F&O Open Interest */}
            {data?.participant_oi && (
              <div className="xl:col-span-6 sp-card p-4 space-y-3">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)] m-0">
                    NSE Participant-wise F&amp;O Open Interest
                  </h3>
                  <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                    Contracts held as on {data.participant_oi.display_date}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-hairline)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                        <th className="py-2 pr-2 font-semibold">Participant</th>
                        <th className="py-2 px-2 font-semibold text-right">Idx Fut Long</th>
                        <th className="py-2 px-2 font-semibold text-right">Idx Fut Short</th>
                        <th className="py-2 px-2 font-semibold text-right">Idx Fut Net</th>
                        <th className="py-2 px-2 font-semibold text-right">Long %</th>
                        <th className="py-2 pl-2 font-semibold text-right">Stk Fut Net</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)]">
                      {data.participant_oi.participants.map((p) => (
                        <tr
                          key={p.participant}
                          className={
                            p.participant === 'FII' || p.participant === 'DII'
                              ? 'font-medium hover:bg-[var(--bg-hover)]'
                              : 'hover:bg-[var(--bg-hover)]'
                          }
                        >
                          <td className="py-2 pr-2 font-bold text-[var(--text-primary)]">
                            {p.participant}
                          </td>
                          <td className="py-2 px-2 text-right font-mono-num">
                            {p.fut_idx_long.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2 px-2 text-right font-mono-num">
                            {p.fut_idx_short.toLocaleString('en-IN')}
                          </td>
                          <td
                            className="py-2 px-2 text-right font-mono-num font-semibold"
                            style={{
                              color: p.fut_idx_net >= 0 ? 'var(--pos-color)' : 'var(--neg-color)',
                            }}
                          >
                            {fmtSignedInt(p.fut_idx_net)}
                          </td>
                          <td className="py-2 px-2 text-right font-mono-num">
                            {p.fut_idx_long_pct.toFixed(1)}%
                          </td>
                          <td
                            className="py-2 pl-2 text-right font-mono-num"
                            style={{
                              color: p.fut_stk_net >= 0 ? 'var(--pos-color)' : 'var(--neg-color)',
                            }}
                          >
                            {fmtSignedInt(p.fut_stk_net)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* NSDL FPI Derivatives Turnover */}
            {nsdl && nsdl.derivatives.length > 0 && (
              <div className="xl:col-span-6 sp-card p-4 space-y-3">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)] m-0">
                    FPI Derivatives Trades (NSDL · {periodMeta.shortLabel})
                  </h3>
                  <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                    Summed Buy, Sell &amp; Net turnover in ₹ Crores; Open Interest as of {nsdl.derivatives[0]?.display_date}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-hairline)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                        <th className="py-2 pr-2 font-semibold">Product</th>
                        <th className="py-2 px-2 font-semibold text-right">Buy (Cr)</th>
                        <th className="py-2 px-2 font-semibold text-right">Sell (Cr)</th>
                        <th className="py-2 px-2 font-semibold text-right">Net (Cr)</th>
                        <th className="py-2 pl-2 font-semibold text-right">Latest OI (Cr)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)]">
                      {nsdl.derivatives.map((d) => (
                        <tr key={d.product} className="hover:bg-[var(--bg-hover)]">
                          <td className="py-2 pr-2 font-medium">{d.product}</td>
                          <td className="py-2 px-2 text-right font-mono-num">{fmtNumber(d.buy_cr)}</td>
                          <td className="py-2 px-2 text-right font-mono-num">{fmtNumber(d.sell_cr)}</td>
                          <td
                            className="py-2 px-2 text-right font-mono-num font-semibold"
                            style={{ color: d.net_cr >= 0 ? 'var(--pos-color)' : 'var(--neg-color)' }}
                          >
                            {fmtCrore(d.net_cr, true)}
                          </td>
                          <td className="py-2 pl-2 text-right font-mono-num text-[var(--text-muted)]">
                            {fmtNumber(d.oi_cr)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Saved NSE Provisional Multi-Day History */}
          {data?.provisional_history && data.provisional_history.length > 0 && (
            <div className="sp-card p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)] m-0">
                  NSE Provisional FII vs DII Log
                </h3>
                <span className="text-[11px] text-[var(--text-muted)]">
                  Auto-accumulates each trading session viewed ({data.provisional_history.length}{' '}
                  {data.provisional_history.length === 1 ? 'session' : 'sessions'} saved)
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-hairline)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      <th className="py-2 pr-3 font-semibold">Date</th>
                      <th className="py-2 px-2 font-semibold text-right">FII Buy</th>
                      <th className="py-2 px-2 font-semibold text-right">FII Sell</th>
                      <th className="py-2 px-2 font-semibold text-right">FII Net</th>
                      <th className="py-2 px-2 font-semibold text-right">DII Buy</th>
                      <th className="py-2 px-2 font-semibold text-right">DII Sell</th>
                      <th className="py-2 px-2 font-semibold text-right">DII Net</th>
                      <th className="py-2 pl-2 font-semibold text-right">Combined Net</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)]">
                    {data.provisional_history.map((h) => (
                      <tr key={h.date} className="hover:bg-[var(--bg-hover)]">
                        <td className="py-2 pr-3 font-mono-num whitespace-nowrap">{h.display_date}</td>
                        <td className="py-2 px-2 text-right font-mono-num">{fmtNumber(h.fii_buy_cr)}</td>
                        <td className="py-2 px-2 text-right font-mono-num">{fmtNumber(h.fii_sell_cr)}</td>
                        <td
                          className="py-2 px-2 text-right font-mono-num font-semibold"
                          style={{ color: h.fii_net_cr >= 0 ? 'var(--pos-color)' : 'var(--neg-color)' }}
                        >
                          {fmtCrore(h.fii_net_cr, true)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono-num">{fmtNumber(h.dii_buy_cr)}</td>
                        <td className="py-2 px-2 text-right font-mono-num">{fmtNumber(h.dii_sell_cr)}</td>
                        <td
                          className="py-2 px-2 text-right font-mono-num font-semibold"
                          style={{ color: h.dii_net_cr >= 0 ? 'var(--pos-color)' : 'var(--neg-color)' }}
                        >
                          {fmtCrore(h.dii_net_cr, true)}
                        </td>
                        <td
                          className="py-2 pl-2 text-right font-mono-num font-semibold"
                          style={{
                            color: h.combined_net_cr >= 0 ? 'var(--pos-color)' : 'var(--neg-color)',
                          }}
                        >
                          {fmtCrore(h.combined_net_cr, true)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
