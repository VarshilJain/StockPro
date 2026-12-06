import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, ArrowUpDown } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { cleanSymbol, fmtPct, fmtPrice, fmtQty, fmtTurnover } from '../lib/format';

const TIMEFRAMES = ['1D', '1W', '1M', '3M', '6M', '1Y', '3Y', '5Y'] as const;

const BUCKET_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'gt5', label: '> +5%' },
  { key: '2to5', label: '+2% to +5%' },
  { key: '0to2', label: '0% to +2%' },
  { key: '0', label: '0%' },
  { key: '0to-2', label: '0% to −2%' },
  { key: '-2to-5', label: '−2% to −5%' },
  { key: 'lt-5', label: '< −5%' },
];

export function SectorHeatmapPage({
  defaultMode = 'sector',
  onSelectStock,
}: {
  defaultMode?: 'sector' | 'industry';
  onSelectStock: (sym: string) => void;
}) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'sector' | 'industry'>(defaultMode);

  useEffect(() => {
    setMode(defaultMode);
    setSelectedGroup('All');
  }, [defaultMode]);
  const [tf, setTf] = useState<string>('1D');
  const [selectedGroup, setSelectedGroup] = useState<string>('All');
  const [groupSearch, setGroupSearch] = useState('');
  const [stockSearch, setStockSearch] = useState('');
  const [sortBy, setSortBy] = useState<'desc' | 'asc' | 'turnover' | 'alpha'>('desc');
  const [bucketFilter, setBucketFilter] = useState('all');
  const [groupSortDesc, setGroupSortDesc] = useState(true);

  const endpoint = mode === 'industry' ? '/api/industry-heatmap' : '/api/sector-heatmap';
  const { data, isLoading } = useQuery<any>({
    queryKey: ['heatmap', mode, tf],
    queryFn: () => apiFetch(`${endpoint}?mode=${mode}&timeframe=${tf}`),
    staleTime: 1000 * 60 * 3,
  });

  const groups: any[] = data?.sectors || [];
  const summary = data?.summary || {};

  const filteredGroups = useMemo(() => {
    const q = groupSearch.trim().toLowerCase();
    const list = groups.filter((g) => !q || String(g.sector || g.name).toLowerCase().includes(q));
    return [...list].sort((a, b) =>
      groupSortDesc ? (b.change_pct || 0) - (a.change_pct || 0) : (a.change_pct || 0) - (b.change_pct || 0)
    );
  }, [groups, groupSearch, groupSortDesc]);

  const allStocks = useMemo(() => {
    const map = new Map<string, any>();
    for (const g of groups) {
      for (const s of g.stocks || []) {
        if (!map.has(s.full_symbol)) map.set(s.full_symbol, s);
      }
    }
    return Array.from(map.values());
  }, [groups]);

  const activeGroupObj = useMemo(() => {
    if (selectedGroup === 'All') return null;
    return groups.find((g) => g.sector === selectedGroup || g.name === selectedGroup) || null;
  }, [groups, selectedGroup]);

  const activeStocks = activeGroupObj ? activeGroupObj.stocks || [] : allStocks;

  const displayedStocks = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    let list = activeStocks.filter((s: any) => {
      if (q && !s.symbol.toLowerCase().includes(q) && !(s.name || '').toLowerCase().includes(q)) return false;
      const c = Number(s.change_pct || 0);
      switch (bucketFilter) {
        case 'gt5': return c > 5;
        case '2to5': return c > 2 && c <= 5;
        case '0to2': return c > 0 && c <= 2;
        case '0': return c === 0;
        case '0to-2': return c < 0 && c >= -2;
        case '-2to-5': return c < -2 && c >= -5;
        case 'lt-5': return c < -5;
        default: return true;
      }
    });
    list = [...list].sort((a, b) => {
      if (sortBy === 'asc') return (a.change_pct || 0) - (b.change_pct || 0);
      if (sortBy === 'turnover') return (b.turnover || 0) - (a.turnover || 0);
      if (sortBy === 'alpha') return a.symbol.localeCompare(b.symbol);
      return (b.change_pct || 0) - (a.change_pct || 0);
    });
    return list;
  }, [activeStocks, stockSearch, bucketFilter, sortBy]);

  const gainers = useMemo(
    () => [...activeStocks].sort((a, b) => (b.change_pct || 0) - (a.change_pct || 0)).slice(0, 5),
    [activeStocks]
  );
  const losers = useMemo(
    () => [...activeStocks].sort((a, b) => (a.change_pct || 0) - (b.change_pct || 0)).slice(0, 5),
    [activeStocks]
  );

  return (
    <div className="space-y-4">
      {/* Compact Header & Breadth Summary Strip */}
      <div className="sp-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-5 text-xs">
          <div>
            <span className="text-[var(--text-muted)]">Stocks </span>
            <strong className="font-mono-num text-sm">{summary.total_stocks ?? '—'}</strong>
            <span className="text-[var(--text-faint)] ml-1">({summary.total_groups ?? 0} {mode === 'industry' ? 'industries' : 'sectors'})</span>
          </div>
          <div>
            <span className="text-[var(--text-muted)]">Adv </span>
            <strong className="font-mono-num" style={{ color: 'var(--pos-color)' }}>
              {summary.advancing ?? 0} ({summary.advancing_pct ?? 0}%)
            </strong>
          </div>
          <div>
            <span className="text-[var(--text-muted)]">Dec </span>
            <strong className="font-mono-num" style={{ color: 'var(--neg-color)' }}>
              {summary.declining ?? 0} ({summary.declining_pct ?? 0}%)
            </strong>
          </div>
          <div>
            <span className="text-[var(--text-muted)]">Turnover </span>
            <strong className="font-mono-num">{fmtTurnover(summary.total_turnover)}</strong>
          </div>
          {summary.as_of_date && (
            <span className="font-mono-num text-[11px] px-2 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-muted)]">
              {summary.as_of_date}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            {(['sector', 'industry'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  setSelectedGroup('All');
                  navigate(m === 'industry' ? '/heatmap/industry' : '/heatmap/sector');
                }}
                className="px-2.5 py-1 rounded text-xs font-semibold border-0 cursor-pointer capitalize"
                style={{
                  background: mode === m ? 'var(--bg-surface)' : 'transparent',
                  color: mode === m ? 'var(--brand-primary)' : 'var(--text-muted)',
                }}
              >
                By {m}
              </button>
            ))}
          </div>

          <div className="inline-flex p-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            {TIMEFRAMES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTf(t)}
                className="px-2 py-1 rounded text-[11px] font-mono-num font-semibold border-0 cursor-pointer"
                style={{
                  background: tf === t ? 'var(--bg-surface)' : 'transparent',
                  color: tf === t ? 'var(--brand-primary)' : 'var(--text-muted)',
                }}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Split */}
      <div className="grid grid-cols-1 xl:grid-cols-[320px_1fr] 2xl:grid-cols-[340px_1fr] gap-4 items-start">
        {/* Left: Sector / Industry List */}
        <div className="sp-card overflow-hidden">
          <div className="p-3 border-b border-[var(--border-hairline)] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {mode === 'industry' ? 'Industries' : 'Sectors'}
              </span>
              <button
                type="button"
                onClick={() => setGroupSortDesc((d) => !d)}
                className="sp-btn sp-btn-ghost h-6 px-1.5 text-[11px]"
              >
                <ArrowUpDown className="w-3 h-3" />
                {groupSortDesc ? 'High → Low' : 'Low → High'}
              </button>
            </div>
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 absolute left-2.5 pointer-events-none text-[var(--text-muted)]" />
              <input
                type="text"
                value={groupSearch}
                onChange={(e) => setGroupSearch(e.target.value)}
                placeholder={`Filter ${mode}s...`}
                className="sp-input w-full pl-9 h-8 text-xs"
                style={{ paddingLeft: '32px' }}
              />
            </div>
          </div>

          <div className="max-h-[620px] overflow-y-auto divide-y divide-[var(--border-hairline)]">
            <button
              type="button"
              onClick={() => setSelectedGroup('All')}
              className="w-full px-3 py-2 flex items-center justify-between text-xs border-0 cursor-pointer text-left"
              style={{
                background: selectedGroup === 'All' ? 'var(--bg-active)' : 'transparent',
                color: selectedGroup === 'All' ? 'var(--brand-primary)' : 'var(--text-primary)',
              }}
            >
              <span className="font-semibold">All {mode === 'industry' ? 'Industries' : 'Sectors'}</span>
              <span className="font-mono-num text-[var(--text-muted)]">{summary.total_stocks ?? allStocks.length}</span>
            </button>

            {filteredGroups.map((g) => {
              const name = g.sector || g.name;
              const active = selectedGroup === name;
              const chg = Number(g.change_pct || 0);
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => setSelectedGroup(name)}
                  className="w-full px-3 py-2 flex items-center justify-between gap-2 text-xs border-0 cursor-pointer text-left hover:bg-[var(--bg-hover)]"
                  style={{
                    background: active ? 'var(--bg-active)' : 'transparent',
                  }}
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--text-primary)] truncate">{name}</div>
                    <div className="text-[10.5px] font-mono-num text-[var(--text-faint)]">
                      {g.stocks?.length ?? 0} stocks
                    </div>
                  </div>
                  <span
                    className="font-mono-num font-semibold shrink-0"
                    style={{ color: chg >= 0 ? 'var(--pos-color)' : 'var(--neg-color)' }}
                  >
                    {fmtPct(chg)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Tile Grid & Top Movers */}
        <div className="space-y-4 min-w-0">
          <div className="sp-card p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-[var(--text-primary)]">
                  {selectedGroup === 'All' ? `All ${mode === 'industry' ? 'Industries' : 'Sectors'}` : selectedGroup}
                </span>
                <span className="text-xs font-mono-num px-2 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-muted)]">
                  {displayedStocks.length} shown
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex items-center w-48">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 pointer-events-none text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={stockSearch}
                    onChange={(e) => setStockSearch(e.target.value)}
                    placeholder="Filter stocks..."
                    className="sp-input w-full pl-9 h-8 text-xs"
                    style={{ paddingLeft: '32px' }}
                  />
                </div>
                <select value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} className="sp-select h-8 text-xs">
                  <option value="desc">% Change (High → Low)</option>
                  <option value="asc">% Change (Low → High)</option>
                  <option value="turnover">Turnover</option>
                  <option value="alpha">Alphabetical</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {BUCKET_FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setBucketFilter(f.key)}
                  className="px-2 py-1 rounded text-[11px] font-mono-num font-medium border cursor-pointer"
                  style={{
                    background: bucketFilter === f.key ? 'var(--brand-primary)' : 'var(--bg-subtle)',
                    borderColor: bucketFilter === f.key ? 'var(--brand-primary)' : 'var(--border-hairline)',
                    color: bucketFilter === f.key ? '#ffffff' : 'var(--text-secondary)',
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {isLoading ? (
              <div className="py-12 text-center text-xs text-[var(--text-muted)]">Loading heatmap...</div>
            ) : displayedStocks.length === 0 ? (
              <div className="py-12 text-center text-xs text-[var(--text-muted)]">No stocks match current filter.</div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8 gap-1.5 max-h-[440px] overflow-y-auto pr-1">
                {displayedStocks.slice(0, 360).map((st: any) => {
                  const chg = Number(st.change_pct || 0);
                  const bg = tileColor(chg);
                  return (
                    <button
                      key={st.full_symbol}
                      type="button"
                      onClick={() => onSelectStock(st.full_symbol)}
                      title={`${st.name || st.symbol} | ${fmtPrice(st.cmp)} | ${fmtPct(chg)} | Vol ${fmtQty(st.volume)}`}
                      className="p-2 rounded border border-black/10 text-left cursor-pointer hover:brightness-110 transition-all text-white"
                      style={{ backgroundColor: bg }}
                    >
                      <div className="text-[11.5px] font-bold font-mono-num truncate">{cleanSymbol(st.symbol)}</div>
                      <div className="flex items-center justify-between text-[10.5px] font-mono-num opacity-95 mt-0.5">
                        <span>{fmtPct(chg)}</span>
                        <span>{st.cmp != null ? `₹${Math.round(st.cmp)}` : ''}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Gainers & Losers */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <LeaderList title="Top Gainers" items={gainers} positive onSelect={onSelectStock} />
            <LeaderList title="Top Losers" items={losers} positive={false} onSelect={onSelectStock} />
          </div>
        </div>
      </div>
    </div>
  );
}

function tileColor(chg: number): string {
  if (chg >= 5) return '#15803d';
  if (chg >= 2) return '#16a34a';
  if (chg > 0) return '#22c55e';
  if (chg === 0) return '#64748b';
  if (chg > -2) return '#ef4444';
  if (chg > -5) return '#dc2626';
  return '#b91c1c';
}

function LeaderList({
  title,
  items,
  positive,
  onSelect,
}: {
  title: string;
  items: any[];
  positive: boolean;
  onSelect: (s: string) => void;
}) {
  return (
    <div className="sp-card p-3.5">
      <div
        className="text-xs font-semibold uppercase tracking-wider mb-2"
        style={{ color: positive ? 'var(--pos-color)' : 'var(--neg-color)' }}
      >
        {title}
      </div>
      <div className="divide-y divide-[var(--border-hairline)]">
        {items.map((st) => (
          <button
            key={st.full_symbol}
            type="button"
            onClick={() => onSelect(st.full_symbol)}
            className="w-full py-1.5 flex items-center justify-between text-xs bg-transparent border-0 cursor-pointer hover:bg-[var(--bg-hover)] px-1 rounded"
          >
            <span className="font-mono-num font-semibold text-[var(--text-primary)]">{cleanSymbol(st.symbol)}</span>
            <div className="flex items-center gap-3 font-mono-num">
              <span className="text-[var(--text-muted)]">{fmtPrice(st.cmp)}</span>
              <span
                className="font-semibold w-16 text-right"
                style={{ color: positive ? 'var(--pos-color)' : 'var(--neg-color)' }}
              >
                {fmtPct(st.change_pct)}
              </span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
