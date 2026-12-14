import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { exportRowsToCSV, fmtDateShort, fmtPrice, fmtQty, fmtTurnover } from '../lib/format';

interface DealRow {
  deal_type: 'BULK' | 'BLOCK';
  date: string;
  display_date: string;
  symbol: string;
  full_symbol: string;
  security_name: string;
  client_name: string;
  side: 'BUY' | 'SELL' | string;
  quantity: number;
  price: number;
  value: number;
  remarks: string;
  in_universe: boolean;
}

interface DealsPayload {
  period: 'latest' | '7d' | '30d';
  period_label: string;
  as_on_date: string;
  as_on_iso: string;
  range_label?: string;
  trading_days?: number;
  fetched_at: string;
  source: string;
  stale?: boolean;
  warning?: string | null;
  summary: {
    total_count: number;
    bulk_count: number;
    block_count: number;
    unique_symbols: number;
    total_value: number;
    bulk_buy_value: number;
    bulk_sell_value: number;
    block_buy_value: number;
    block_sell_value: number;
  };
  deals: DealRow[];
}

type PeriodKey = 'latest' | '7d' | '30d';
type SortKey = 'date' | 'value' | 'quantity' | 'price' | 'symbol';

const PERIOD_OPTIONS: { id: PeriodKey; label: string }[] = [
  { id: 'latest', label: 'Latest Date' },
  { id: '7d', label: 'Last 7 Days' },
  { id: '30d', label: 'Last 30 Days' },
];

const PAGE_SIZE = 100;

export function BulkBlockDealsPage({
  onSelectStock,
}: {
  onSelectStock: (symbol: string) => void;
}) {
  const navigate = useNavigate();
  const [period, setPeriod] = useState<PeriodKey>('latest');
  const [dealTypeFilter, setDealTypeFilter] = useState<'ALL' | 'BULK' | 'BLOCK'>('ALL');
  const [sideFilter, setSideFilter] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('value');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const { data, isLoading, isFetching, error } = useQuery<DealsPayload>({
    queryKey: ['deals', period, refreshNonce],
    queryFn: () =>
      apiFetch<DealsPayload>(
        `/api/deals?period=${period}&refresh=${refreshNonce > 0 ? 'true' : 'false'}`
      ),
    staleTime: 1000 * 60 * 5,
  });

  const handlePeriodChange = (next: PeriodKey) => {
    setPeriod(next);
    setPage(1);
    setSortKey(next === 'latest' ? 'value' : 'date');
    setSortAsc(false);
  };

  useEffect(() => {
    setPage(1);
  }, [dealTypeFilter, sideFilter, search, sortKey, sortAsc]);

  const deals = data?.deals || [];
  const summary = data?.summary;

  const filteredDeals = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = deals.filter((d) => {
      if (dealTypeFilter !== 'ALL' && d.deal_type !== dealTypeFilter) return false;
      if (sideFilter !== 'ALL' && d.side !== sideFilter) return false;
      if (q) {
        const hay = `${d.symbol} ${d.security_name} ${d.client_name} ${d.display_date}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'symbol') {
        cmp = a.symbol.localeCompare(b.symbol);
      } else if (sortKey === 'date') {
        cmp = (a.date || '').localeCompare(b.date || '');
        if (cmp === 0) cmp = (a.value || 0) - (b.value || 0);
      } else {
        cmp = (a[sortKey] || 0) - (b[sortKey] || 0);
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [deals, dealTypeFilter, sideFilter, search, sortKey, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filteredDeals.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedDeals = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredDeals.slice(start, start + PAGE_SIZE);
  }, [filteredDeals, safePage]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(key === 'symbol');
    }
  };

  const handleExport = () => {
    const headers = [
      'Type',
      'Date',
      'Symbol',
      'Security Name',
      'Client Name',
      'Buy/Sell',
      'Quantity',
      'Avg Price',
      'Deal Value (INR)',
      'Remarks',
    ];
    const rows = filteredDeals.map((d) => [
      d.deal_type,
      d.display_date || d.date,
      d.symbol,
      d.security_name,
      d.client_name,
      d.side,
      d.quantity,
      d.price,
      d.value,
      d.remarks,
    ]);
    const tag = period === 'latest' ? data?.as_on_iso || 'latest' : period;
    exportRowsToCSV(`nse_bulk_block_deals_${tag}.csv`, headers, rows);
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
            <ArrowLeftRight className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-[var(--text-primary)] m-0">
                NSE Bulk &amp; Block Deals
              </h2>
              {data && (
                <span className="text-[11px] font-mono-num px-2 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-secondary)]">
                  {period === 'latest'
                    ? `Latest Date: ${data.as_on_date}`
                    : `${data.range_label || data.as_on_date} · ${data.trading_days ?? 0} trading days`}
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
              Official NSE institutional &amp; large-volume transactions ({PERIOD_OPTIONS.find((p) => p.id === period)?.label})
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
                onClick={() => handlePeriodChange(opt.id)}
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
            title="Fetch latest deals from NSE"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            <span>{isFetching ? 'Refreshing…' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={filteredDeals.length === 0}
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

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="sp-card p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Total Deals
          </div>
          <div className="text-xl font-bold font-mono-num text-[var(--text-primary)] mt-1">
            {summary ? summary.total_count.toLocaleString('en-IN') : '—'}
          </div>
          <div className="text-[11.5px] text-[var(--text-muted)] mt-1 font-mono-num">
            {summary
              ? `${summary.bulk_count} Bulk · ${summary.block_count} Block · ${summary.unique_symbols} stocks`
              : 'Loading…'}
          </div>
        </div>

        <div className="sp-card p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Combined Turnover
          </div>
          <div className="text-xl font-bold font-mono-num text-[var(--text-primary)] mt-1">
            {summary ? fmtTurnover(summary.total_value) : '—'}
          </div>
          <div className="text-[11.5px] text-[var(--text-muted)] mt-1">
            Bulk + Block deal value
          </div>
        </div>

        <div className="sp-card p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Bulk Deals Value
          </div>
          <div className="text-xl font-bold font-mono-num text-[var(--text-primary)] mt-1">
            {summary ? fmtTurnover(summary.bulk_buy_value + summary.bulk_sell_value) : '—'}
          </div>
          <div className="text-[11.5px] font-mono-num mt-1 flex flex-wrap items-center gap-2">
            <span style={{ color: 'var(--pos-color)' }}>
              Buy {summary ? fmtTurnover(summary.bulk_buy_value) : '—'}
            </span>
            <span className="text-[var(--text-faint)]">·</span>
            <span style={{ color: 'var(--neg-color)' }}>
              Sell {summary ? fmtTurnover(summary.bulk_sell_value) : '—'}
            </span>
          </div>
        </div>

        <div className="sp-card p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Block Deals Value
          </div>
          <div className="text-xl font-bold font-mono-num text-[var(--text-primary)] mt-1">
            {summary ? fmtTurnover(summary.block_buy_value + summary.block_sell_value) : '—'}
          </div>
          <div className="text-[11.5px] font-mono-num mt-1 flex flex-wrap items-center gap-2">
            <span style={{ color: 'var(--pos-color)' }}>
              Buy {summary ? fmtTurnover(summary.block_buy_value) : '—'}
            </span>
            <span className="text-[var(--text-faint)]">·</span>
            <span style={{ color: 'var(--neg-color)' }}>
              Sell {summary ? fmtTurnover(summary.block_sell_value) : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="sp-card p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Deal Type Filter */}
          <div className="inline-flex p-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            {(
              [
                { id: 'ALL', label: `All (${summary?.total_count ?? deals.length})` },
                { id: 'BULK', label: `Bulk (${summary?.bulk_count ?? 0})` },
                { id: 'BLOCK', label: `Block (${summary?.block_count ?? 0})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDealTypeFilter(tab.id)}
                className="px-2.5 py-1 rounded text-xs font-medium border-0 cursor-pointer transition-colors"
                style={{
                  background: dealTypeFilter === tab.id ? 'var(--bg-surface)' : 'transparent',
                  color: dealTypeFilter === tab.id ? 'var(--brand-primary)' : 'var(--text-muted)',
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Buy / Sell Filter */}
          <div className="inline-flex p-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            {(['ALL', 'BUY', 'SELL'] as const).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => setSideFilter(side)}
                className="px-2.5 py-1 rounded text-xs font-medium border-0 cursor-pointer transition-colors"
                style={{
                  background: sideFilter === side ? 'var(--bg-surface)' : 'transparent',
                  color:
                    sideFilter === side
                      ? side === 'BUY'
                        ? 'var(--pos-color)'
                        : side === 'SELL'
                          ? 'var(--neg-color)'
                          : 'var(--brand-primary)'
                      : 'var(--text-muted)',
                }}
              >
                {side === 'ALL' ? 'All Sides' : side}
              </button>
            ))}
          </div>
        </div>

        {/* Search + Count */}
        <div className="flex items-center gap-2.5 flex-1 sm:flex-initial sm:min-w-[280px]">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search symbol, company, or client…"
              className="sp-input w-full pl-8 text-xs"
            />
          </div>
          <span className="text-xs font-mono-num text-[var(--text-muted)] whitespace-nowrap">
            {filteredDeals.length.toLocaleString('en-IN')} shown
          </span>
        </div>
      </div>

      {/* Deals Table */}
      <div className="sp-card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-xs text-[var(--text-muted)]">
            Fetching NSE Bulk &amp; Block deals ({PERIOD_OPTIONS.find((p) => p.id === period)?.label})…
          </div>
        ) : error ? (
          <div className="p-8 text-center space-y-2">
            <div className="text-sm font-semibold text-[var(--neg-color)]">
              Could not load Bulk &amp; Block deals
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              {(error as Error).message || 'NSE endpoint did not respond.'}
            </div>
            <button
              type="button"
              onClick={() => setRefreshNonce((n) => n + 1)}
              className="sp-btn sp-btn-primary text-xs mt-2"
            >
              Retry
            </button>
          </div>
        ) : filteredDeals.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--text-muted)]">
            No deals match the current filters.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="py-2.5 px-3 font-semibold">
                      <button
                        type="button"
                        onClick={() => toggleSort('date')}
                        className="inline-flex items-center gap-1 bg-transparent border-0 p-0 text-inherit font-semibold cursor-pointer uppercase"
                      >
                        <span>Date</span>
                        <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-semibold">Type</th>
                    <th className="py-2.5 px-3 font-semibold">
                      <button
                        type="button"
                        onClick={() => toggleSort('symbol')}
                        className="inline-flex items-center gap-1 bg-transparent border-0 p-0 text-inherit font-semibold cursor-pointer uppercase"
                      >
                        <span>Symbol</span>
                        <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-semibold">Client / Institution</th>
                    <th className="py-2.5 px-3 font-semibold">Side</th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('quantity')}
                        className="inline-flex items-center gap-1 bg-transparent border-0 p-0 text-inherit font-semibold cursor-pointer uppercase ml-auto"
                      >
                        <span>Quantity</span>
                        <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('price')}
                        className="inline-flex items-center gap-1 bg-transparent border-0 p-0 text-inherit font-semibold cursor-pointer uppercase ml-auto"
                      >
                        <span>Avg Price</span>
                        <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('value')}
                        className="inline-flex items-center gap-1 bg-transparent border-0 p-0 text-inherit font-semibold cursor-pointer uppercase ml-auto"
                      >
                        <span>Deal Value</span>
                        <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-semibold">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {pagedDeals.map((row, idx) => {
                    const isBuy = row.side === 'BUY';
                    const isBlock = row.deal_type === 'BLOCK';
                    return (
                      <tr
                        key={`${row.date}-${row.deal_type}-${row.symbol}-${row.client_name}-${row.side}-${idx}`}
                        className="hover:bg-[var(--bg-hover)] transition-colors"
                      >
                        <td className="py-2.5 px-3 font-mono-num whitespace-nowrap text-[var(--text-secondary)]">
                          {fmtDateShort(row.date || row.display_date)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className="inline-block px-2 py-0.5 rounded text-[10.5px] font-bold tracking-wide"
                            style={{
                              background: isBlock ? 'var(--brand-tint)' : 'var(--bg-subtle)',
                              color: isBlock ? 'var(--brand-primary)' : 'var(--text-secondary)',
                              border: '1px solid var(--border-hairline)',
                            }}
                          >
                            {row.deal_type}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onSelectStock(row.full_symbol)}
                              className="font-bold text-[var(--text-primary)] hover:text-[var(--brand-primary)] bg-transparent border-0 p-0 cursor-pointer text-left"
                              title={row.in_universe ? 'Inspect stock details' : 'Open stock drawer'}
                            >
                              {row.symbol}
                            </button>
                            {row.in_universe && (
                              <button
                                type="button"
                                onClick={() => navigate(`/chart?symbol=${encodeURIComponent(row.full_symbol)}`)}
                                className="p-0.5 rounded hover:bg-[var(--bg-subtle)] text-[var(--text-faint)] hover:text-[var(--brand-primary)] bg-transparent border-0 cursor-pointer"
                                title="Open in Chart Terminal"
                              >
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] truncate max-w-[210px]">
                            {row.security_name || '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-[var(--text-primary)] max-w-[260px]">
                          <div className="truncate font-medium" title={row.client_name}>
                            {row.client_name || '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className="inline-block px-2 py-0.5 rounded text-[10.5px] font-bold"
                            style={{
                              background: isBuy ? 'var(--pos-bg)' : 'var(--neg-bg)',
                              color: isBuy ? 'var(--pos-color)' : 'var(--neg-color)',
                            }}
                          >
                            {row.side}
                          </span>
                        </td>
                        <td
                          className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap"
                          title={row.quantity.toLocaleString('en-IN')}
                        >
                          {fmtQty(row.quantity)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap">
                          {fmtPrice(row.price)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-semibold whitespace-nowrap text-[var(--text-primary)]">
                          {fmtTurnover(row.value)}
                        </td>
                        <td className="py-2.5 px-3 text-[var(--text-muted)] whitespace-nowrap">
                          {row.remarks || '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="px-3.5 py-2.5 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span className="font-mono-num">
                  Page {safePage} of {totalPages} · Showing {(safePage - 1) * PAGE_SIZE + 1}–
                  {Math.min(safePage * PAGE_SIZE, filteredDeals.length)} of{' '}
                  {filteredDeals.length.toLocaleString('en-IN')}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="sp-btn sp-btn-secondary h-7 px-2 text-xs"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="sp-btn sp-btn-secondary h-7 px-2 text-xs"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
