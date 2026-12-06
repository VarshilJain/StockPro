import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, ChevronDown } from 'lucide-react';
import { useSymbols } from '../hooks/useSymbols';
import { cleanSymbol } from '../lib/format';

interface SymbolComboboxProps {
  value: string;
  onChange: (sym: string) => void;
  placeholder?: string;
  className?: string;
}

export function SymbolCombobox({
  value,
  onChange,
  placeholder = 'Search ticker (e.g. RELIANCE.NS)',
  className = '',
}: SymbolComboboxProps) {
  const { data: symbols = [], isLoading } = useSymbols();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(value);
  const [isFiltering, setIsFiltering] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(value);
    setIsFiltering(false);
  }, [value]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
        setIsFiltering(false);
        setQuery(value);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [value]);

  const filtered = useMemo(() => {
    const q = isFiltering ? query.trim().toUpperCase() : '';
    const list = q
      ? symbols.filter((s) => s.toUpperCase().includes(q) || cleanSymbol(s).toUpperCase().includes(q))
      : symbols;
    return list.slice(0, 60);
  }, [symbols, query, isFiltering]);

  const selectSymbol = (sym: string) => {
    setQuery(sym);
    setIsFiltering(false);
    setOpen(false);
    onChange(sym);
  };

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <Search className="w-3.5 h-3.5 absolute left-2.5 pointer-events-none text-[var(--text-muted)]" />
        <input
          type="text"
          className="sp-input w-full pl-9 pr-8 uppercase font-mono-num text-[12.5px]"
          style={{ paddingLeft: '32px', paddingRight: '28px' }}
          value={query}
          placeholder={placeholder}
          onFocus={() => {
            setOpen(true);
            setIsFiltering(false);
            setHighlightIdx(0);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsFiltering(true);
            setOpen(true);
            setHighlightIdx(0);
          }}
          onKeyDown={(e) => {
            if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
              setOpen(true);
              return;
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setHighlightIdx((i) => Math.min(i + 1, filtered.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setHighlightIdx((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (filtered[highlightIdx]) {
                selectSymbol(filtered[highlightIdx]);
              } else if (query.trim()) {
                const raw = query.trim().toUpperCase();
                const norm = raw.startsWith('^') || raw.includes('.') ? raw : `${raw}.NS`;
                selectSymbol(norm);
              }
            } else if (e.key === 'Escape') {
              setOpen(false);
              setIsFiltering(false);
            }
          }}
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => {
            setIsFiltering(false);
            setOpen((o) => !o);
          }}
          className="absolute right-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-transparent border-0 cursor-pointer p-0.5"
          aria-label="Toggle symbol list"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      </div>

      {open && (
        <div
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 max-h-64 overflow-y-auto rounded-md border shadow-lg py-1"
          style={{
            background: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          {isLoading && symbols.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-[var(--text-muted)]">Loading NSE symbols...</div>
          ) : filtered.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-[var(--text-muted)]">No matching NSE tickers</div>
          ) : (
            <>
              <div className="px-3 py-1 text-[10.5px] font-mono-num text-[var(--text-faint)] border-b border-[var(--border-hairline)]">
                {isFiltering ? `${filtered.length} matches` : `${symbols.length.toLocaleString()} NSE symbols · type to filter`}
              </div>
              {filtered.map((sym, idx) => {
                const active = idx === highlightIdx;
                return (
                  <button
                    key={sym}
                    type="button"
                    onMouseEnter={() => setHighlightIdx(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectSymbol(sym);
                    }}
                    className="w-full text-left px-3 py-1.5 flex items-center justify-between text-[12.5px] cursor-pointer border-0"
                    style={{
                      background: active ? 'var(--bg-active)' : 'transparent',
                      color: active ? 'var(--brand-primary)' : 'var(--text-primary)',
                    }}
                  >
                    <span className="font-mono-num font-semibold">{cleanSymbol(sym)}</span>
                    <span className="text-[11px] font-mono-num text-[var(--text-faint)]">{sym}</span>
                  </button>
                );
              })}
            </>
          )}
        </div>
      )}
    </div>
  );
}
