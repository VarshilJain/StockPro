import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Play, Plus, RotateCcw, Save, Search, Trash2, Edit2, ExternalLink } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { cleanSymbol, exportRowsToCSV, fmtDate, fmtNumber, fmtPrice, fmtQty } from '../lib/format';
import { useToast } from '../contexts/ToastContext';
import { SymbolCombobox } from '../components/SymbolCombobox';

const SIGNAL_GROUPS = [
  {
    label: 'Relative Strength',
    options: [{ value: 'RCS_30D', label: 'RCS 30D (Outperforming NIFTY 500)' }],
  },
  {
    label: 'Candlestick Patterns',
    options: [
      { value: 'Hammer', label: 'Hammer' },
      { value: 'Shooting_Star', label: 'Shooting Star' },
      { value: 'Doji', label: 'Doji' },
      { value: 'Engulfing', label: 'Engulfing' },
      { value: 'Dark_Cloud_Cover', label: 'Dark Cloud Cover' },
      { value: 'Morning_Star', label: 'Morning Star' },
      { value: 'Evening_Star', label: 'Evening Star' },
      { value: 'Piercing_Line', label: 'Piercing Line' },
    ],
  },
  {
    label: 'Moving Averages',
    options: [
      { value: 'signal1', label: 'Close > SMA9' },
      { value: 'signal2', label: 'Close < SMA9' },
      { value: 'signal3', label: 'SMA9 > SMA18' },
      { value: 'signal4', label: 'Close: SMA200/SMA50' },
      { value: 'signal5', label: 'Golden Cross (EMA50/200)' },
    ],
  },
  {
    label: 'Market & Momentum',
    options: [
      { value: 'top_decile', label: 'Top Decile RS' },
      { value: 'new_52w_high', label: 'New 52W High' },
      { value: 'near_52w_high', label: 'Near 52W High (3%)' },
      { value: 'new_52w_low', label: 'New 52W Low' },
      { value: 'NR', label: 'Narrow Range (NR)' },
      { value: 'High_Relative_Volume_30', label: 'High Relative Volume (30D)' },
      { value: 'hit_2y_high_14d', label: '2 Year High (14D)' },
      { value: 'hit_5y_high_14d', label: '5 Year High (14D)' },
      { value: 'hit_10y_high_14d', label: '10 Year High (14D)' },
      { value: 'rsi_lt_30', label: 'RSI < 30' },
      { value: 'rsi_gt_70', label: 'RSI > 70' },
      { value: 'oversold', label: 'Oversold (RSI < 25)' },
      { value: 'overbought', label: 'Overbought (RSI > 80)' },
      { value: 'adx_trigger', label: 'ADX Crossover Trigger' },
      { value: 'adx_bullish', label: 'ADX Expanding Bullish' },
      { value: 'delivery_momentum_signal', label: 'Delivery Momentum' },
      { value: 'rsi_divergence', label: 'RSI Divergence' },
      { value: 'convergence_3', label: 'Convergence 3' },
      { value: 'convergence_4', label: 'Convergence 4' },
      { value: 'convergence_5', label: 'Convergence 5' },
    ],
  },
];

function defaultDateRange(daysBack = 30) {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - daysBack);
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}

const HISTORY_PRIORITY_COLS = [
  'Symbol',
  'Timestamp',
  'Open',
  'High',
  'Low',
  'Close',
  'Volume',
  'RSI14',
  'SMA4',
  'SMA9',
  'SMA18',
  'SMA50',
  'SMA200',
  'rs_rank',
  'RCS_30D',
  'stage',
  'stage_bucket',
];

const HISTORY_PRICE_COLS = new Set([
  'Open',
  'High',
  'Low',
  'Close',
  'SMA4',
  'SMA9',
  'SMA18',
  'SMA50',
  'SMA200',
  '52w_high',
  '52w_low',
  'all_time_high',
  'base_high',
  'base_low',
  'pivot_price',
  'last_breakout_level',
  'myb_level',
]);

const HISTORY_QTY_COLS = new Set(['Volume', 'delivery_quantity', 'Recent_DV', 'Baseline_DV']);

const HISTORY_DATE_COLS = new Set([
  'Timestamp',
  'first_listed_date',
  'base_start_date',
  'myb_bo_date',
]);

export function StockHistoryPage({ onSelectStock }: { onSelectStock: (s: string) => void }) {
  const def = defaultDateRange(45);
  const [symbol, setSymbol] = useState('');
  const [startDate, setStartDate] = useState(def.start);
  const [endDate, setEndDate] = useState(def.end);
  const [signal, setSignal] = useState('');
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const { showToast } = useToast();

  const columns = useMemo(() => {
    if (!rows.length) return HISTORY_PRIORITY_COLS.slice(0, 8);
    const allKeys = new Set<string>();
    for (const r of rows) {
      Object.keys(r).forEach((k) => allKeys.add(k));
    }
    const ordered: string[] = [];
    for (const k of HISTORY_PRIORITY_COLS) {
      if (allKeys.has(k)) {
        ordered.push(k);
        allKeys.delete(k);
      }
    }
    const allOrdered = [...ordered, ...Array.from(allKeys)];
    return allOrdered.filter((col) =>
      rows.some((r) => r[col] !== null && r[col] !== undefined && r[col] !== '')
    );
  }, [rows]);

  const formatCell = (col: string, val: any) => {
    if (val === null || val === undefined || val === '') return '—';
    if (HISTORY_DATE_COLS.has(col)) return fmtDate(val);
    if (HISTORY_PRICE_COLS.has(col)) return fmtPrice(Number(val));
    if (HISTORY_QTY_COLS.has(col)) return fmtQty(Number(val));
    if (typeof val === 'number') {
      return Number.isInteger(val) ? String(val) : Number(val).toFixed(2);
    }
    return String(val);
  };

  const run = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!symbol.trim() && !signal) {
      showToast('Select a symbol or signal filter first', 'info');
      return;
    }
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        ...(symbol.trim() ? { symbol: symbol.trim().toUpperCase() } : {}),
        start_date: startDate,
        end_date: endDate,
        ...(signal ? { signal } : {}),
      });
      const data = await apiFetch<any[]>(`/api/data?${qs.toString()}`);
      setRows(Array.isArray(data) ? data : []);
    } catch (err: any) {
      showToast(err?.detail || 'Failed to load stock history', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={run} className="sp-card p-4 flex flex-wrap items-end gap-3">
        <div className="w-56">
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Symbol</label>
          <SymbolCombobox value={symbol} onChange={setSymbol} />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Start Date</label>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="sp-input" />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">End Date</label>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="sp-input" />
        </div>
        <div className="min-w-[200px]">
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Signal Filter</label>
          <select value={signal} onChange={(e) => setSignal(e.target.value)} className="sp-select w-full">
            <option value="">All rows</option>
            {SIGNAL_GROUPS.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div className="flex gap-2 ml-auto">
          <button type="submit" disabled={loading} className="sp-btn sp-btn-primary">
            <Search className="w-3.5 h-3.5" />
            {loading ? 'Loading...' : 'Query'}
          </button>
          <button
            type="button"
            disabled={!rows.length}
            onClick={() =>
              exportRowsToCSV(
                `${cleanSymbol(symbol)}_history.csv`,
                columns,
                rows.map((r) => columns.map((c) => r[c]))
              )
            }
            className="sp-btn sp-btn-secondary"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
        </div>
      </form>

      <div className="sp-card overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between text-xs">
          <span className="font-semibold text-[var(--text-primary)]">Historical OHLCV &amp; Indicators</span>
          <span className="font-mono-num text-[var(--text-muted)]">
            {rows.length} rows · {columns.length} columns
          </span>
        </div>
        <div className="overflow-auto max-h-[65vh]">
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 z-20 bg-[var(--bg-subtle)] text-[var(--text-muted)] uppercase tracking-wider text-[11px]">
              <tr className="border-b border-[var(--border-hairline)]">
                {columns.map((col, idx) => (
                  <th
                    key={col}
                    className={`px-3 py-2.5 whitespace-nowrap ${
                      idx === 0
                        ? 'text-left sticky left-0 z-30 bg-[var(--bg-subtle)]'
                        : col === 'Timestamp' || typeof rows[0]?.[col] === 'string'
                          ? 'text-left'
                          : 'text-right'
                    }`}
                  >
                    {col === 'Timestamp' ? 'Date' : col.replace(/_/g, ' ')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="text-center py-10 text-[var(--text-muted)]">
                    {loading ? 'Querying database...' : 'No records found for this criteria.'}
                  </td>
                </tr>
              ) : (
                rows.map((r, i) => (
                  <tr
                    key={`${r.Symbol || ''}-${r.Timestamp || ''}-${i}`}
                    className="border-b border-[var(--border-hairline)] hover:bg-[var(--bg-hover)]"
                  >
                    {columns.map((col) => {
                      const val = r[col];
                      if (col === 'Symbol') {
                        return (
                          <td key={col} className="px-3 py-2 whitespace-nowrap sticky left-0 z-10 bg-[var(--bg-surface)]">
                            <button
                              type="button"
                              onClick={() => onSelectStock(val)}
                              className="font-mono-num font-semibold text-[var(--brand-primary)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                            >
                              {cleanSymbol(String(val || ''))}
                            </button>
                          </td>
                        );
                      }
                      const isNumeric = typeof val === 'number';
                      const alignRight =
                        col !== 'Timestamp' &&
                        (isNumeric || HISTORY_PRICE_COLS.has(col) || HISTORY_QTY_COLS.has(col));
                      return (
                        <td
                          key={col}
                          className={`px-3 py-2 whitespace-nowrap font-mono-num ${
                            alignRight ? 'text-right' : 'text-left'
                          } ${col === 'Close' ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}`}
                        >
                          {formatCell(col, val)}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function SignalScannerPage({ onSelectStock }: { onSelectStock: (s: string) => void }) {
  const [searchParams] = useSearchParams();
  const def = defaultDateRange(7);
  const [startDate, setStartDate] = useState(def.start);
  const [endDate, setEndDate] = useState(def.end);
  const [signalName, setSignalName] = useState(() => searchParams.get('signal') || 'new_52w_high');
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const { showToast } = useToast();

  const runScan = async (sig = signalName) => {
    if (!sig) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        signal: sig,
        start_date: startDate,
        end_date: endDate,
      });
      const data = await apiFetch<any[]>(`/api/signal-scanner?${qs.toString()}`);
      setRows(Array.isArray(data) ? data : []);
    } catch (err: any) {
      showToast(err?.detail || 'Scanner failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const qSig = searchParams.get('signal');
    if (qSig) {
      setSignalName(qSig);
      runScan(qSig);
    } else {
      runScan(signalName);
    }
  }, [searchParams]);

  const hasClose = rows.some((r) => r.Close != null);
  const hasVolume = rows.some((r) => r.Volume != null);
  const hasRs = rows.some((r) => r.rs_rank != null);
  const hasRsi = rows.some((r) => r.RSI14 != null);
  const colSpanCount = 2 + (hasClose ? 1 : 0) + (hasVolume ? 1 : 0) + (hasRs ? 1 : 0) + (hasRsi ? 1 : 0);

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runScan();
        }}
        className="sp-card p-4 flex flex-wrap items-end gap-3"
      >
        <div className="min-w-[240px] flex-1">
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Technical Signal</label>
          <select
            value={signalName}
            onChange={(e) => setSignalName(e.target.value)}
            className="sp-select w-full"
            required
          >
            {SIGNAL_GROUPS.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Start Date</label>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="sp-input" />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">End Date</label>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="sp-input" />
        </div>
        <div className="flex gap-2 ml-auto">
          <button type="submit" disabled={loading} className="sp-btn sp-btn-primary">
            <Search className="w-3.5 h-3.5" />
            {loading ? 'Scanning...' : 'Run Scan'}
          </button>
          <button
            type="button"
            disabled={!rows.length}
            onClick={() =>
              exportRowsToCSV(
                `${signalName}_scan.csv`,
                ['Symbol', 'Date', 'Close', 'Volume', 'RS Rating', 'RSI14'],
                rows.map((r) => [r.Symbol, r.Timestamp, r.Close, r.Volume, r.rs_rank, r.RSI14])
              )
            }
            className="sp-btn sp-btn-secondary"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
        </div>
      </form>

      <div className="sp-card overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between text-xs">
          <span className="font-semibold text-[var(--text-primary)]">
            Matched Equities ({signalName})
          </span>
          <span className="font-mono-num text-[var(--text-muted)]">{rows.length} matches</span>
        </div>
        <div className="overflow-x-auto max-h-[65vh]">
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 bg-[var(--bg-subtle)] text-[var(--text-muted)] uppercase tracking-wider text-[11px]">
              <tr className="border-b border-[var(--border-hairline)]">
                <th className="text-left px-3 py-2.5">Symbol</th>
                <th className="text-left px-3 py-2.5">Date</th>
                {hasClose && <th className="text-right px-3 py-2.5">Close</th>}
                {hasVolume && <th className="text-right px-3 py-2.5">Volume</th>}
                {hasRs && <th className="text-right px-3 py-2.5">RS Rank</th>}
                {hasRsi && <th className="text-right px-3 py-2.5">RSI 14</th>}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={colSpanCount} className="text-center py-10 text-[var(--text-muted)]">
                    {loading ? 'Scanning market universe...' : 'No stocks matched this signal in the selected date window.'}
                  </td>
                </tr>
              ) : (
                rows.map((r, i) => (
                  <tr
                    key={`${r.Symbol}-${r.Timestamp}-${i}`}
                    onClick={() => onSelectStock(r.Symbol)}
                    className="border-b border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] cursor-pointer"
                  >
                    <td className="px-3 py-2 font-mono-num font-semibold text-[var(--brand-primary)]">
                      {cleanSymbol(r.Symbol)}
                    </td>
                    <td className="px-3 py-2 font-mono-num text-[var(--text-secondary)]">{fmtDate(r.Timestamp)}</td>
                    {hasClose && <td className="px-3 py-2 text-right font-mono-num font-semibold">{fmtPrice(r.Close)}</td>}
                    {hasVolume && <td className="px-3 py-2 text-right font-mono-num">{fmtQty(r.Volume)}</td>}
                    {hasRs && <td className="px-3 py-2 text-right font-mono-num">{r.rs_rank ?? '—'}</td>}
                    {hasRsi && (
                      <td className="px-3 py-2 text-right font-mono-num">
                        {r.RSI14 != null ? Number(r.RSI14).toFixed(1) : '—'}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function FundamentalsPage() {
  const [ticker, setTicker] = useState('');
  const [statement, setStatement] = useState('income_statement');
  const [usdMode, setUsdMode] = useState(false);
  const [data, setData] = useState<any>(null);
  const [usdRate, setUsdRate] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const { showToast } = useToast();

  const fetchStatement = async () => {
    if (!ticker.trim()) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ ticker: ticker.trim().toUpperCase(), statement });
      const res = await apiFetch<any>(`/api/fundamentals?${qs.toString()}`);
      setData(res);
      if (usdMode && !usdRate) {
        const rateRes = await apiFetch<any>('/api/usd-rate');
        const rate = rateRes?.inr_per_usd ?? rateRes?.rate;
        if (rate) setUsdRate(Number(rate));
      }
    } catch (err: any) {
      showToast(err?.detail || 'Failed to fetch fundamentals', 'error');
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  const toggleCurrency = async () => {
    const next = !usdMode;
    setUsdMode(next);
    if (next && !usdRate) {
      try {
        const rateRes = await apiFetch<any>('/api/usd-rate');
        const rate = rateRes?.inr_per_usd ?? rateRes?.rate;
        if (rate) setUsdRate(Number(rate));
      } catch {
        setUsdRate(84);
      }
    }
  };

  const formatStmtVal = (val: any) => {
    if (val === null || val === undefined || val === '') return '—';
    if (typeof val !== 'number') return String(val);
    if (usdMode && usdRate) {
      const usdVal = val / usdRate;
      if (Math.abs(usdVal) >= 1e9) return `$${(usdVal / 1e9).toFixed(2)}B`;
      if (Math.abs(usdVal) >= 1e6) return `$${(usdVal / 1e6).toFixed(2)}M`;
      return `$${usdVal.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
    }
    if (Math.abs(val) >= 1e7) return `₹${(val / 1e7).toLocaleString('en-IN', { maximumFractionDigits: 2 })} Cr`;
    return fmtNumber(val, 2);
  };

  return (
    <div className="space-y-4">
      <div className="sp-card p-4 flex flex-wrap items-end gap-3">
        <div className="w-60">
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Ticker Symbol</label>
          <SymbolCombobox value={ticker} onChange={setTicker} />
        </div>
        <div className="w-60">
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Statement / Data</label>
          <select value={statement} onChange={(e) => setStatement(e.target.value)} className="sp-select w-full">
            <optgroup label="Annual Statements">
              <option value="income_statement">Income Statement</option>
              <option value="balance_sheet">Balance Sheet</option>
              <option value="cash_flow">Cash Flow</option>
            </optgroup>
            <optgroup label="Quarterly Statements">
              <option value="quarterly_income">Quarterly Income</option>
              <option value="quarterly_balance_sheet">Quarterly Balance Sheet</option>
              <option value="quarterly_cash_flow">Quarterly Cash Flow</option>
            </optgroup>
            <optgroup label="Company & News">
              <option value="stock_info">Company Overview</option>
              <option value="news">Latest News</option>
            </optgroup>
          </select>
        </div>
        <div className="flex gap-2 ml-auto">
          <button type="button" onClick={fetchStatement} disabled={loading || !ticker.trim()} className="sp-btn sp-btn-primary">
            <Search className="w-3.5 h-3.5" />
            {loading ? 'Fetching...' : 'Load'}
          </button>
          <button type="button" onClick={toggleCurrency} className="sp-btn sp-btn-secondary">
            {usdMode ? 'Show in ₹ INR' : 'Show in $ USD'}
          </button>
        </div>
      </div>

      {!data && !loading && (
        <div className="sp-card p-10 text-center text-xs text-[var(--text-muted)]">
          Select an NSE ticker above and click Load to view financial statements, company overview, or latest news.
        </div>
      )}

      {data?.note && (
        <div
          className="px-3.5 py-2.5 rounded-md border text-xs"
          style={{ background: 'var(--warn-bg)', color: 'var(--warn-color)', borderColor: 'rgba(217,119,6,0.25)' }}
        >
          {data.note}
        </div>
      )}

      {data?.articles ? (
        <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3">
          {data.articles.map((art: any, idx: number) => (
            <a
              key={idx}
              href={art.link}
              target="_blank"
              rel="noopener noreferrer"
              className="sp-card p-4 no-underline hover:border-[var(--border-strong)] transition-colors block"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-[13px] font-semibold text-[var(--text-primary)] m-0 leading-snug">
                  {art.title}
                </h3>
                <ExternalLink className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
              </div>
              {art.summary && (
                <p className="text-xs text-[var(--text-muted)] mt-1.5 mb-2 line-clamp-2">{art.summary}</p>
              )}
              <span className="text-[11px] font-medium text-[var(--brand-primary)]">{art.provider || 'News'}</span>
            </a>
          ))}
        </div>
      ) : data?.rows ? (
        <div className="sp-card overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--text-primary)]">
              {cleanSymbol(data.ticker || ticker)} — {statement.replace(/_/g, ' ')}
            </span>
            <button
              type="button"
              onClick={() =>
                exportRowsToCSV(
                  `${cleanSymbol(ticker)}_${statement}.csv`,
                  ['Line Item', ...(data.columns || [])],
                  data.rows.map((r: any) => [r.label, ...(r.values || [])])
                )
              }
              className="sp-btn sp-btn-secondary h-7 text-xs"
            >
              <Download className="w-3 h-3" />
              CSV
            </button>
          </div>
          <div className="overflow-x-auto max-h-[65vh]">
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 bg-[var(--bg-subtle)] text-[var(--text-muted)] text-[11px]">
                <tr className="border-b border-[var(--border-hairline)]">
                  <th className="text-left px-3 py-2.5 sticky left-0 bg-[var(--bg-subtle)]">Metric</th>
                  {(data.columns || []).map((col: string) => (
                    <th key={col} className="text-right px-3 py-2.5 font-mono-num whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r: any, idx: number) => (
                  <tr key={idx} className="border-b border-[var(--border-hairline)] hover:bg-[var(--bg-hover)]">
                    <td className="px-3 py-2 font-medium text-[var(--text-primary)] sticky left-0 bg-[var(--bg-surface)]">
                      {r.label}
                    </td>
                    {(r.values || []).map((v: any, j: number) => (
                      <td key={j} className="px-3 py-2 text-right font-mono-num whitespace-nowrap">
                        {formatStmtVal(v)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}

interface ConditionRow {
  id: number;
  field: string;
  operator: string;
  value: string | number;
  logic: 'AND' | 'OR';
}

const SB_NUMERIC = new Set(['RCS_30D', 'rsi_divergence_score', 'NR']);
const SB_STRING = new Set(['rsi_divergence_type', 'rsi_divergence_direction']);

export function ScanBuilderPage({ onSelectStock }: { onSelectStock: (s: string) => void }) {
  const qc = useQueryClient();
  const { showToast } = useToast();
  const def = defaultDateRange(30);
  const [startDate, setStartDate] = useState(def.start);
  const [endDate, setEndDate] = useState(def.end);
  const [logic, setLogic] = useState<'AND' | 'OR'>('AND');
  const [rows, setRows] = useState<ConditionRow[]>([
    { id: 1, field: 'new_52w_high', operator: '==', value: 1, logic: 'AND' },
  ]);
  const [results, setResults] = useState<any[] | null>(null);
  const [running, setRunning] = useState(false);
  const [scanName, setScanName] = useState('');
  const [editId, setEditId] = useState<number | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);

  const { data: savedScans = [] } = useQuery<any[]>({
    queryKey: ['saved-scans'],
    queryFn: () => apiFetch<any[]>('/api/scans'),
  });

  const addRow = () => {
    setRows((prev) => [
      ...prev,
      { id: Date.now(), field: 'High_Relative_Volume_30', operator: '==', value: 1, logic },
    ]);
  };

  const buildPayload = () => ({
    logic,
    start_date: startDate,
    end_date: endDate,
    conditions: rows
      .filter((r) => r.field)
      .map((r) => {
        const c: any = { field: r.field, operator: r.operator, logic: r.logic };
        if (SB_NUMERIC.has(r.field)) c.value = Number(r.value) || 0;
        else if (SB_STRING.has(r.field)) c.value = String(r.value);
        return c;
      }),
  });

  const runAdhoc = async () => {
    setRunning(true);
    try {
      const res = await apiFetch<any>('/api/scans/run', {
        method: 'POST',
        body: JSON.stringify(buildPayload()),
      });
      setResults(res?.results || []);
    } catch (err: any) {
      showToast(err?.detail || 'Scan failed', 'error');
    } finally {
      setRunning(false);
    }
  };

  const runSaved = async (id: number) => {
    setRunning(true);
    try {
      const res = await apiFetch<any>(`/api/scans/${id}/run`, { method: 'POST' });
      setResults(res?.results || []);
    } catch (err: any) {
      showToast(err?.detail || 'Failed to run saved scan', 'error');
    } finally {
      setRunning(false);
    }
  };

  const saveScan = useMutation({
    mutationFn: async () => {
      const body = { name: scanName.trim(), ...buildPayload() };
      if (editId) {
        return apiFetch(`/api/scans/${editId}`, { method: 'PUT', body: JSON.stringify(body) });
      }
      return apiFetch('/api/scans', { method: 'POST', body: JSON.stringify(body) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['saved-scans'] });
      setSaveOpen(false);
      setEditId(null);
      setScanName('');
      showToast('Scan saved', 'success');
    },
    onError: (err: any) => showToast(err?.detail || 'Could not save scan', 'error'),
  });

  const deleteScan = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/scans/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['saved-scans'] });
      showToast('Saved scan deleted', 'info');
    },
  });

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] 2xl:grid-cols-[1fr_360px] gap-4 items-start">
      <div className="space-y-4 min-w-0">
        <div className="sp-card p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)] m-0">Custom Screener Builder</h2>
              <p className="text-xs text-[var(--text-muted)] m-0 mt-0.5">
                Combine signals and thresholds across NSE symbols
              </p>
            </div>
            <div className="inline-flex p-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
              {(['AND', 'OR'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setLogic(l)}
                  className="px-2.5 py-1 rounded text-xs font-semibold border-0 cursor-pointer"
                  style={{
                    background: logic === l ? 'var(--bg-surface)' : 'transparent',
                    color: logic === l ? 'var(--brand-primary)' : 'var(--text-muted)',
                  }}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Start Date</label>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="sp-input w-full" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">End Date</label>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="sp-input w-full" />
            </div>
          </div>

          <div className="space-y-2">
            {rows.map((r, idx) => {
              const isNum = SB_NUMERIC.has(r.field);
              const isStr = SB_STRING.has(r.field);
              return (
                <div key={r.id} className="flex flex-wrap items-center gap-2">
                  {idx === 0 ? (
                    <span className="w-16 text-center text-[11px] font-mono-num font-semibold text-[var(--text-muted)]">
                      WHERE
                    </span>
                  ) : (
                    <select
                      value={r.logic}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((x) => (x.id === r.id ? { ...x, logic: e.target.value as 'AND' | 'OR' } : x))
                        )
                      }
                      className="sp-select w-16 font-semibold text-xs"
                    >
                      <option value="AND">AND</option>
                      <option value="OR">OR</option>
                    </select>
                  )}

                  <select
                    value={r.field}
                    onChange={(e) => {
                      const f = e.target.value;
                      setRows((prev) =>
                        prev.map((x) =>
                          x.id === r.id
                            ? {
                              ...x,
                              field: f,
                              operator: SB_NUMERIC.has(f) ? '>' : '==',
                              value: SB_NUMERIC.has(f) ? 0 : 1,
                            }
                            : x
                        )
                      );
                    }}
                    className="sp-select flex-1 min-w-[200px]"
                  >
                    {SIGNAL_GROUPS.map((g) => (
                      <optgroup key={g.label} label={g.label}>
                        {g.options.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>

                  <select
                    value={r.operator}
                    disabled={!isNum}
                    onChange={(e) =>
                      setRows((prev) => prev.map((x) => (x.id === r.id ? { ...x, operator: e.target.value } : x)))
                    }
                    className="sp-select w-20 font-mono-num"
                  >
                    {r.field === 'NR' ? (
                      <option value=">">&gt;</option>
                    ) : (
                      <>
                        <option value="==">==</option>
                        <option value=">">&gt;</option>
                        <option value="<">&lt;</option>
                        <option value=">=">&gt;=</option>
                        <option value="<=">&lt;=</option>
                      </>
                    )}
                  </select>

                  {(isNum || isStr) && (
                    <input
                      type={isNum ? 'number' : 'text'}
                      step="0.1"
                      value={r.value}
                      onChange={(e) =>
                        setRows((prev) => prev.map((x) => (x.id === r.id ? { ...x, value: e.target.value } : x)))
                      }
                      className="sp-input w-24 font-mono-num"
                    />
                  )}

                  <button
                    type="button"
                    disabled={rows.length <= 1}
                    onClick={() => setRows((prev) => prev.filter((x) => x.id !== r.id))}
                    className="sp-btn sp-btn-ghost px-2 text-[var(--text-muted)]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-hairline)]">
            <button type="button" onClick={addRow} className="sp-btn sp-btn-secondary">
              <Plus className="w-3.5 h-3.5" />
              Add Condition
            </button>
            <button type="button" onClick={runAdhoc} disabled={running} className="sp-btn sp-btn-primary ml-auto">
              <Play className="w-3.5 h-3.5" />
              {running ? 'Running...' : 'Run Scan'}
            </button>
            <button type="button" onClick={() => setSaveOpen(true)} className="sp-btn sp-btn-secondary">
              <Save className="w-3.5 h-3.5" />
              Save
            </button>
            <button
              type="button"
              onClick={() => {
                setRows([{ id: Date.now(), field: 'new_52w_high', operator: '==', value: 1, logic: 'AND' }]);
                setResults(null);
              }}
              className="sp-btn sp-btn-ghost"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {results && (() => {
          const hasClose = results.some((r) => (r.Close ?? r.close) != null);
          const hasVolume = results.some((r) => (r.Volume ?? r.volume) != null);
          const hasRsi = results.some((r) => r.RSI14 != null);
          const colSpan = 2 + (hasClose ? 1 : 0) + (hasVolume ? 1 : 0) + (hasRsi ? 1 : 0);

          return (
          <div className="sp-card overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--text-primary)]">Scan Results</span>
              <span className="font-mono-num text-[var(--text-muted)]">{results.length} matches</span>
            </div>
            <div className="overflow-x-auto max-h-[55vh]">
              <table className="w-full border-collapse text-xs">
                <thead className="sticky top-0 bg-[var(--bg-subtle)] text-[var(--text-muted)] uppercase text-[11px]">
                  <tr className="border-b border-[var(--border-hairline)]">
                    <th className="text-left px-3 py-2">Symbol</th>
                    <th className="text-left px-3 py-2">Date</th>
                    {hasClose && <th className="text-right px-3 py-2">Close</th>}
                    {hasVolume && <th className="text-right px-3 py-2">Volume</th>}
                    {hasRsi && <th className="text-right px-3 py-2">RSI 14</th>}
                  </tr>
                </thead>
                <tbody>
                  {results.length === 0 ? (
                    <tr>
                      <td colSpan={colSpan} className="text-center py-8 text-[var(--text-muted)]">
                        No matches found.
                      </td>
                    </tr>
                  ) : (
                    results.map((r, i) => (
                      <tr
                        key={i}
                        onClick={() => onSelectStock(r.Symbol || r.symbol)}
                        className="border-b border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] cursor-pointer"
                      >
                        <td className="px-3 py-2 font-mono-num font-semibold text-[var(--brand-primary)]">
                          {cleanSymbol(r.Symbol || r.symbol)}
                        </td>
                        <td className="px-3 py-2 font-mono-num">{fmtDate(r.Timestamp || r.date)}</td>
                        {hasClose && <td className="px-3 py-2 text-right font-mono-num">{fmtPrice(r.Close ?? r.close)}</td>}
                        {hasVolume && <td className="px-3 py-2 text-right font-mono-num">{fmtQty(r.Volume ?? r.volume)}</td>}
                        {hasRsi && (
                          <td className="px-3 py-2 text-right font-mono-num">
                            {r.RSI14 != null ? Number(r.RSI14).toFixed(1) : '—'}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          );
        })()}
      </div>

      {/* Saved Scans */}
      <div className="sp-card p-4 space-y-3">
        <div className="text-sm font-semibold text-[var(--text-primary)]">Saved Scans</div>
        {savedScans.length === 0 ? (
          <div className="text-xs text-[var(--text-muted)] py-4 text-center">No saved scans yet.</div>
        ) : (
          <div className="space-y-2">
            {savedScans.map((s) => (
              <div
                key={s.id}
                className="p-2.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)] truncate">{s.name}</span>
                  <span className="text-[10.5px] font-mono-num text-[var(--text-muted)]">
                    {(s.conditions?.conditions || []).length} rules
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => runSaved(s.id)}
                    className="sp-btn sp-btn-primary h-7 text-[11px] flex-1"
                  >
                    <Play className="w-3 h-3" />
                    Run
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const conds = s.conditions?.conditions || [];
                      setEditId(s.id);
                      setScanName(s.name);
                      if (s.conditions?.logic) setLogic(s.conditions.logic);
                      if (s.conditions?.start_date) setStartDate(s.conditions.start_date);
                      if (s.conditions?.end_date) setEndDate(s.conditions.end_date);
                      if (conds.length) {
                        setRows(
                          conds.map((c: any, idx: number) => ({
                            id: Date.now() + idx,
                            field: c.field,
                            operator: c.operator || '==',
                            value: c.value ?? 1,
                            logic: c.logic || 'AND',
                          }))
                        );
                      }
                    }}
                    className="sp-btn sp-btn-secondary h-7 px-2"
                    title="Load into builder"
                  >
                    <Edit2 className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteScan.mutate(s.id)}
                    className="sp-btn sp-btn-danger h-7 px-2"
                    title="Delete scan"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {saveOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
          onClick={() => setSaveOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-lg border p-5 shadow-xl space-y-3"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-sm font-semibold">Save Custom Scan</div>
            <input
              type="text"
              autoFocus
              value={scanName}
              onChange={(e) => setScanName(e.target.value)}
              placeholder="e.g. 52W High + Volume Spike"
              className="sp-input w-full"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSaveOpen(false)} className="sp-btn sp-btn-secondary">
                Cancel
              </button>
              <button
                type="button"
                disabled={!scanName.trim() || saveScan.isPending}
                onClick={() => saveScan.mutate()}
                className="sp-btn sp-btn-primary"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
