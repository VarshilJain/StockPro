import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { createChart, IChartApi, ISeriesApi, LineStyle } from 'lightweight-charts';
import {
  Camera,
  Maximize2,
  Minimize2,
  RotateCcw,
  Bell,
  Heart,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { cleanSymbol, fmtDate, fmtPct, fmtPrice, fmtQty } from '../lib/format';
import {
  aggregateMonthlyBars,
  aggregateWeeklyBars,
  calcEMA,
  calcMACD,
  calcWildersRSI,
  normalizeOhlcv,
  OhlcvBar,
} from '../lib/indicators';
import { useTheme } from '../contexts/ThemeContext';
import { isSymbolSaved, useToggleWatchlist, useWatchlistSymbols } from '../hooks/useWatchlist';
import { SymbolCombobox } from '../components/SymbolCombobox';
import { QuickAlertModal } from '../components/QuickAlertModal';

const EMA_PALETTE: Record<string, { span: number; color: string; label: string }> = {
  e4: { span: 4, color: '#06b6d4', label: 'EMA 4' },
  e5: { span: 5, color: '#0ea5e9', label: 'EMA 5' },
  e9: { span: 9, color: '#eab308', label: 'EMA 9' },
  e18: { span: 18, color: '#f97316', label: 'EMA 18' },
  e21: { span: 21, color: '#2563eb', label: 'EMA 21' },
  e50: { span: 50, color: '#a855f7', label: 'EMA 50' },
  e200: { span: 200, color: '#ec4899', label: 'EMA 200' },
};

const RIBBON_KEYS: Record<string, string[]> = {
  none: [],
  c3: ['e4', 'e9', 'e18'],
  c4: ['e5', 'e9', 'e21', 'e50'],
  c5: ['e4', 'e9', 'e18', 'e50', 'e200'],
  all: ['e4', 'e9', 'e18', 'e50', 'e200'],
  e50: ['e50'],
  e200: ['e200'],
};

export function ChartTerminalPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialSym = searchParams.get('symbol') || '';
  const [symbol, setSymbol] = useState(initialSym);
  const [tf, setTf] = useState<'D' | 'W' | 'M'>('D');
  const [chartType, setChartType] = useState<'candlestick' | 'area' | 'line' | 'bar'>('candlestick');
  const [scaleMode, setScaleMode] = useState<0 | 1 | 2>(0);
  const [emaRibbon, setEmaRibbon] = useState<string>('c3');
  const [subPanel, setSubPanel] = useState<'none' | 'rsi' | 'macd'>('none');
  const [signalMarker, setSignalMarker] = useState<string>('none');
  const [fullscreen, setFullscreen] = useState(false);
  const [alertOpen, setAlertOpen] = useState(false);
  const [hoverBar, setHoverBar] = useState<OhlcvBar | null>(null);

  const { resolvedTheme } = useTheme();
  const { data: watchlistSet } = useWatchlistSymbols();
  const toggleWatchlist = useToggleWatchlist();

  const wrapRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const volRef = useRef<HTMLDivElement>(null);
  const subRef = useRef<HTMLDivElement>(null);
  const mainApiRef = useRef<IChartApi | null>(null);
  const volApiRef = useRef<IChartApi | null>(null);
  const subApiRef = useRef<IChartApi | null>(null);

  useEffect(() => {
    const qSym = searchParams.get('symbol');
    if (qSym && qSym !== symbol) setSymbol(qSym);
  }, [searchParams]);

  const handleSymbolChange = (s: string) => {
    setSymbol(s);
    setSearchParams({ symbol: s });
  };

  const { data: ohlcvRaw = [], isLoading: ohlcvLoading } = useQuery<any[]>({
    queryKey: ['ohlcv', symbol, 900],
    queryFn: () => apiFetch<any[]>(`/api/ohlcv/${encodeURIComponent(symbol)}?days=900`),
    enabled: !!symbol,
  });

  const { data: inds } = useQuery<any>({
    queryKey: ['indicators', symbol],
    queryFn: () => apiFetch<any>(`/api/indicators/${encodeURIComponent(symbol)}`),
    enabled: !!symbol,
  });

  const { data: confluence } = useQuery<any>({
    queryKey: ['confluence', symbol],
    queryFn: () => apiFetch<any>(`/api/confluence/${encodeURIComponent(symbol)}`),
    enabled: !!symbol,
  });

  const bars = useMemo(() => {
    const norm = normalizeOhlcv(ohlcvRaw);
    if (tf === 'W') return aggregateWeeklyBars(norm);
    if (tf === 'M') return aggregateMonthlyBars(norm);
    return norm;
  }, [ohlcvRaw, tf]);

  const latestEmas = useMemo(() => {
    const res: Record<string, number | null> = {};
    if (!bars.length) return res;
    Object.entries(EMA_PALETTE).forEach(([k, cfg]) => {
      const series = calcEMA(bars, cfg.span);
      res[k] = series.length ? series[series.length - 1].value : null;
    });
    return res;
  }, [bars]);

  useEffect(() => {
    if (!mainRef.current || !volRef.current || !bars.length) return;

    let disposed = false;
    const isDark = resolvedTheme === 'dark';
    const textColor = isDark ? '#8b96a8' : '#64748b';
    const gridColor = isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.06)';
    const w = mainRef.current.clientWidth || 720;
    const mainH = fullscreen ? Math.max(360, window.innerHeight - (subPanel === 'none' ? 230 : 350)) : 430;

    const mainChart = createChart(mainRef.current, {
      width: w,
      height: mainH,
      layout: { background: { color: 'transparent' }, textColor, fontSize: 11, attributionLogo: false },
      grid: { vertLines: { color: gridColor }, horzLines: { color: gridColor } },
      rightPriceScale: { borderVisible: false, mode: scaleMode },
      timeScale: { borderVisible: false, timeVisible: false },
      crosshair: { mode: 0 },
    });
    mainApiRef.current = mainChart;

    let priceSeries: ISeriesApi<any>;
    if (chartType === 'candlestick') {
      priceSeries = mainChart.addCandlestickSeries({
        upColor: '#16a34a',
        downColor: '#dc2626',
        borderVisible: false,
        wickUpColor: '#16a34a',
        wickDownColor: '#dc2626',
      });
      priceSeries.setData(bars.map((b) => ({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close })));
    } else if (chartType === 'bar') {
      priceSeries = mainChart.addBarSeries({
        upColor: '#16a34a',
        downColor: '#dc2626',
      });
      priceSeries.setData(bars.map((b) => ({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close })));
    } else if (chartType === 'area') {
      priceSeries = mainChart.addAreaSeries({
        lineColor: '#2563eb',
        topColor: 'rgba(37, 99, 235, 0.22)',
        bottomColor: 'rgba(37, 99, 235, 0.0)',
        lineWidth: 2,
      });
      priceSeries.setData(bars.map((b) => ({ time: b.time, value: b.close })));
    } else {
      priceSeries = mainChart.addLineSeries({ color: '#2563eb', lineWidth: 2 });
      priceSeries.setData(bars.map((b) => ({ time: b.time, value: b.close })));
    }

    // EMA overlays
    const activeEmas = RIBBON_KEYS[emaRibbon] || [];
    for (const key of activeEmas) {
      const cfg = EMA_PALETTE[key];
      if (!cfg) continue;
      const line = mainChart.addLineSeries({
        color: cfg.color,
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      line.setData(calcEMA(bars, cfg.span));
    }

    // Signal markers
    if (signalMarker !== 'none') {
      const bearishSet = new Set(['Shooting_Star', 'Dark_Cloud_Cover', 'Evening_Star', 'signal2', 'new_52w_low', 'overbought', 'rsi_gt_70']);
      const markers: any[] = [];
      let prevSig: Record<string, any> = {};
      for (const b of bars) {
        if (!b.signals) continue;
        if (signalMarker === 'all') {
          const triggered = Object.keys(b.signals).filter((k) => b.signals?.[k]);
          if (triggered.length) {
            const first = triggered[0];
            const isBear = bearishSet.has(first);
            markers.push({
              time: b.time,
              position: isBear ? 'aboveBar' : 'belowBar',
              color: isBear ? '#dc2626' : '#16a34a',
              shape: isBear ? 'arrowDown' : 'arrowUp',
            });
          }
        } else if (b.signals[signalMarker] && !prevSig[signalMarker]) {
          const isBear = bearishSet.has(signalMarker);
          markers.push({
            time: b.time,
            position: isBear ? 'aboveBar' : 'belowBar',
            color: isBear ? '#dc2626' : '#16a34a',
            shape: isBear ? 'arrowDown' : 'arrowUp',
          });
        }
        prevSig = b.signals;
      }
      priceSeries.setMarkers(markers);
    }

    // Volume Pane
    const volChart = createChart(volRef.current, {
      width: w,
      height: 95,
      layout: { background: { color: 'transparent' }, textColor, fontSize: 10, attributionLogo: false },
      grid: { vertLines: { visible: false }, horzLines: { color: gridColor } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, visible: subPanel === 'none' },
    });
    volApiRef.current = volChart;
    const volSeries = volChart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volSeries.setData(
      bars.map((b) => ({
        time: b.time,
        value: b.volume,
        color: b.close >= b.open ? 'rgba(22, 163, 74, 0.45)' : 'rgba(220, 38, 38, 0.45)',
      }))
    );

    // Sub-Panel (RSI or MACD)
    let subChart: IChartApi | null = null;
    if (subPanel !== 'none' && subRef.current) {
      subChart = createChart(subRef.current, {
        width: w,
        height: 115,
        layout: { background: { color: 'transparent' }, textColor, fontSize: 10, attributionLogo: false },
        grid: { vertLines: { visible: false }, horzLines: { color: gridColor } },
        rightPriceScale: { borderVisible: false },
        timeScale: { borderVisible: false, visible: true },
      });
      subApiRef.current = subChart;
      const closes = bars.map((b) => b.close);

      if (subPanel === 'rsi') {
        const rsiVals = calcWildersRSI(closes, 14);
        const rsiSeries = subChart.addLineSeries({ color: '#2563eb', lineWidth: 2, priceLineVisible: false });
        rsiSeries.setData(
          bars
            .map((b, i) => {
              const v = tf === 'D' && b.rsi != null ? b.rsi : rsiVals[i];
              return v != null ? { time: b.time, value: v } : null;
            })
            .filter(Boolean) as any
        );
        rsiSeries.createPriceLine({ price: 70, color: 'rgba(220,38,38,0.4)', lineWidth: 1, lineStyle: LineStyle.Dashed });
        rsiSeries.createPriceLine({ price: 30, color: 'rgba(22,163,74,0.4)', lineWidth: 1, lineStyle: LineStyle.Dashed });
      } else if (subPanel === 'macd') {
        const macdVals = calcMACD(closes);
        const hist = subChart.addHistogramSeries({ priceLineVisible: false });
        hist.setData(
          bars
            .map((b, i) =>
              macdVals[i]
                ? {
                    time: b.time,
                    value: macdVals[i]!.hist,
                    color: macdVals[i]!.hist >= 0 ? 'rgba(22,163,74,0.45)' : 'rgba(220,38,38,0.45)',
                  }
                : null
            )
            .filter(Boolean) as any
        );
        const mLine = subChart.addLineSeries({ color: '#2563eb', lineWidth: 2, priceLineVisible: false });
        mLine.setData(
          bars.map((b, i) => (macdVals[i] ? { time: b.time, value: macdVals[i]!.macd } : null)).filter(Boolean) as any
        );
        const sLine = subChart.addLineSeries({ color: '#f97316', lineWidth: 2, priceLineVisible: false });
        sLine.setData(
          bars.map((b, i) => (macdVals[i] ? { time: b.time, value: macdVals[i]!.signal } : null)).filter(Boolean) as any
        );
      }
    }

    // Sync time scales
    const charts = [mainChart, volChart, ...(subChart ? [subChart] : [])];
    let syncing = false;
    charts.forEach((src) => {
      src.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        if (disposed || syncing || !range) return;
        syncing = true;
        try {
          charts.forEach((dst) => {
            if (dst !== src) dst.timeScale().setVisibleLogicalRange(range);
          });
        } finally {
          syncing = false;
        }
      });
    });

    // Set sensible initial zoom
    const visibleTarget = tf === 'M' ? 48 : tf === 'W' ? 80 : 180;
    const total = bars.length;
    if (total > visibleTarget) {
      mainChart.timeScale().setVisibleLogicalRange({ from: total - visibleTarget, to: total + 4 });
    } else {
      mainChart.timeScale().fitContent();
    }

    mainChart.subscribeCrosshairMove((param) => {
      if (disposed) return;
      if (!param.time) {
        setHoverBar(null);
        return;
      }
      const tStr = typeof param.time === 'string' ? param.time : '';
      const found = bars.find((b) => b.time === tStr) || null;
      setHoverBar(found);
    });

    const ro = new ResizeObserver((entries) => {
      if (disposed) return;
      for (const e of entries) {
        if (e.contentRect.width > 0) {
          const nw = Math.floor(e.contentRect.width);
          mainChart.applyOptions({ width: nw });
          volChart.applyOptions({ width: nw });
          subChart?.applyOptions({ width: nw });
        }
      }
    });
    ro.observe(mainRef.current);

    return () => {
      disposed = true;
      ro.disconnect();
      mainApiRef.current = null;
      volApiRef.current = null;
      subApiRef.current = null;
      try { mainChart.remove(); } catch {}
      try { volChart.remove(); } catch {}
      try { subChart?.remove(); } catch {}
    };
  }, [bars, chartType, scaleMode, emaRibbon, subPanel, signalMarker, resolvedTheme, fullscreen, tf]);

  const activeBar = hoverBar || bars[bars.length - 1] || null;
  const isSaved = isSymbolSaved(watchlistSet, symbol);

  const takeSnapshot = () => {
    if (!mainApiRef.current) return;
    const canvas = mainApiRef.current.takeScreenshot();
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${cleanSymbol(symbol)}_${tf}.png`;
    a.click();
  };

  const resetZoom = () => {
    mainApiRef.current?.timeScale().fitContent();
    volApiRef.current?.timeScale().fitContent();
    subApiRef.current?.timeScale().fitContent();
  };

  const rsiVal = inds?.rsi14 ?? null;
  const rcsVal = inds?.rcs_30d ?? null;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="sp-card p-3 flex flex-wrap items-center gap-2.5">
        <SymbolCombobox value={symbol} onChange={handleSymbolChange} className="w-56" />

        <div className="inline-flex p-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
          {(['D', 'W', 'M'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTf(t)}
              className="px-2.5 py-1 rounded text-xs font-semibold cursor-pointer border-0"
              style={{
                background: tf === t ? 'var(--bg-surface)' : 'transparent',
                color: tf === t ? 'var(--brand-primary)' : 'var(--text-muted)',
              }}
            >
              {t === 'D' ? 'Daily' : t === 'W' ? 'Weekly' : 'Monthly'}
            </button>
          ))}
        </div>

        <select value={chartType} onChange={(e) => setChartType(e.target.value as any)} className="sp-select">
          <option value="candlestick">Candles</option>
          <option value="area">Area</option>
          <option value="line">Line</option>
          <option value="bar">OHLC Bars</option>
        </select>

        <select value={scaleMode} onChange={(e) => setScaleMode(Number(e.target.value) as any)} className="sp-select">
          <option value={0}>Linear</option>
          <option value={1}>Log</option>
          <option value={2}>% Scale</option>
        </select>

        <select value={emaRibbon} onChange={(e) => setEmaRibbon(e.target.value)} className="sp-select">
          <option value="none">No EMAs</option>
          <option value="c3">C3 (4, 9, 18)</option>
          <option value="c4">C4 (5, 9, 21, 50)</option>
          <option value="c5">C5 (4, 9, 18, 50, 200)</option>
          <option value="e50">EMA 50</option>
          <option value="e200">EMA 200</option>
        </select>

        <select value={subPanel} onChange={(e) => setSubPanel(e.target.value as any)} className="sp-select">
          <option value="none">No Sub-Pane</option>
          <option value="rsi">RSI (14)</option>
          <option value="macd">MACD (12, 26, 9)</option>
        </select>

        <select value={signalMarker} onChange={(e) => setSignalMarker(e.target.value)} className="sp-select">
          <option value="none">Markers: Off</option>
          <option value="all">All Signals</option>
          <option value="Hammer">Hammer</option>
          <option value="Engulfing">Engulfing</option>
          <option value="signal5">Golden Cross</option>
          <option value="new_52w_high">52W High</option>
          <option value="High_Relative_Volume_30">Volume Spike</option>
          <option value="convergence_3">Convergence 3</option>
        </select>

        <div className="flex items-center gap-1.5 ml-auto">
          <button type="button" onClick={resetZoom} className="sp-btn sp-btn-secondary px-2.5" title="Fit chart">
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={takeSnapshot} className="sp-btn sp-btn-secondary px-2.5" title="Download PNG">
            <Camera className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            className="sp-btn sp-btn-secondary px-2.5"
            title="Toggle Fullscreen"
          >
            {fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Main Split: Chart Left, Spec Rail Right */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] 2xl:grid-cols-[1fr_350px] gap-4 items-start">
        <div
          ref={wrapRef}
          className={`sp-card p-3 min-w-0 ${fullscreen ? 'fixed inset-3 z-50 flex flex-col' : ''}`}
          style={{ background: 'var(--bg-surface)' }}
        >
          {/* Crosshair Readout Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-[var(--border-hairline)] text-xs font-mono-num">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="font-bold text-[var(--text-primary)]">{cleanSymbol(symbol)}</span>
              {activeBar ? (
                <>
                  <span className="text-[var(--text-muted)]">{fmtDate(activeBar.time)}</span>
                  <span>O <strong>{activeBar.open.toFixed(2)}</strong></span>
                  <span>H <strong>{activeBar.high.toFixed(2)}</strong></span>
                  <span>L <strong>{activeBar.low.toFixed(2)}</strong></span>
                  <span>C <strong>{activeBar.close.toFixed(2)}</strong></span>
                  <span className="text-[var(--text-muted)]">V {fmtQty(activeBar.volume)}</span>
                </>
              ) : (
                <span className="text-[var(--text-muted)]">Select a symbol</span>
              )}
            </div>
            {fullscreen && (
              <button type="button" onClick={() => setFullscreen(false)} className="sp-btn sp-btn-secondary h-7 text-xs">
                Exit Fullscreen
              </button>
            )}
          </div>

          {!symbol ? (
            <div className="h-[520px] flex items-center justify-center text-xs text-[var(--text-muted)]">
              Select an NSE symbol above to load the chart.
            </div>
          ) : ohlcvLoading ? (
            <div className="h-[520px] flex items-center justify-center text-xs text-[var(--text-muted)]">
              Loading market series...
            </div>
          ) : bars.length === 0 ? (
            <div className="h-[520px] flex items-center justify-center text-xs text-[var(--text-muted)]">
              No OHLCV data found for {symbol}
            </div>
          ) : (
            <div className="space-y-1 flex-1">
              <div ref={mainRef} className="w-full" />
              <div ref={volRef} className="w-full border-t border-[var(--border-hairline)] pt-1" />
              {subPanel !== 'none' && (
                <div ref={subRef} className="w-full border-t border-[var(--border-hairline)] pt-1" />
              )}
            </div>
          )}
        </div>

        {/* Right Technical & Confluence Rail */}
        <div className="space-y-3">
          {/* Quick Actions */}
          <div className="sp-card p-3 flex items-center gap-2">
            <button
              type="button"
              disabled={!symbol}
              onClick={() => toggleWatchlist.mutate({ symbol, isSaved })}
              className="sp-btn sp-btn-secondary flex-1 text-xs"
            >
              <Heart
                className="w-3.5 h-3.5"
                style={{
                  color: isSaved ? 'var(--neg-color)' : 'var(--text-muted)',
                  fill: isSaved ? 'var(--neg-color)' : 'none',
                }}
              />
              {isSaved ? 'In Watchlist' : 'Watchlist'}
            </button>
            <button type="button" disabled={!symbol} onClick={() => setAlertOpen(true)} className="sp-btn sp-btn-secondary flex-1 text-xs">
              <Bell className="w-3.5 h-3.5 text-[var(--warn-color)]" />
              Set Alert
            </button>
          </div>

          {/* Technical Spec Sheet */}
          <div className="sp-card p-3.5 space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Technical Snapshot
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Last Close</span>
                <span className="font-mono-num font-bold text-[var(--text-primary)]">
                  {fmtPrice(inds?.close)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">RCS vs NIFTY 500 (30D)</span>
                <span
                  className="font-mono-num font-semibold"
                  style={{
                    color:
                      rcsVal == null
                        ? 'var(--text-muted)'
                        : rcsVal >= 0
                          ? 'var(--pos-color)'
                          : 'var(--neg-color)',
                  }}
                >
                  {rcsVal != null ? fmtPct(rcsVal) : '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">MACD / Signal</span>
                <span className="font-mono-num">
                  {inds?.macd != null ? inds.macd.toFixed(2) : '—'} /{' '}
                  {inds?.macd_signal != null ? inds.macd_signal.toFixed(2) : '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Volume Spike (30D)</span>
                <span
                  className="font-mono-num font-semibold"
                  style={{ color: inds?.vol_spike ? 'var(--pos-color)' : 'var(--text-muted)' }}
                >
                  {inds?.vol_spike ? 'Confirmed' : 'Normal'}
                </span>
              </div>
            </div>

            {/* Clean horizontal RSI bar */}
            <div className="pt-2 border-t border-[var(--border-hairline)]">
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-[var(--text-muted)]">RSI (14)</span>
                <span className="font-mono-num font-semibold">
                  {rsiVal != null ? rsiVal.toFixed(1) : '—'}{' '}
                  <span className="text-[11px] text-[var(--text-muted)] font-normal">
                    {rsiVal == null ? '' : rsiVal >= 70 ? '(Overbought)' : rsiVal <= 30 ? '(Oversold)' : '(Neutral)'}
                  </span>
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] relative overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.max(0, Math.min(100, rsiVal ?? 0))}%`,
                    background:
                      rsiVal == null
                        ? 'var(--text-faint)'
                        : rsiVal >= 70
                          ? 'var(--neg-color)'
                          : rsiVal <= 30
                            ? 'var(--pos-color)'
                            : 'var(--brand-primary)',
                  }}
                />
              </div>
            </div>

            {/* EMAs table */}
            <div className="pt-2 border-t border-[var(--border-hairline)] space-y-1.5 text-xs">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                Moving Averages
              </div>
              {Object.entries(EMA_PALETTE).map(([k, cfg]) => (
                <div key={k} className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
                    <span className="w-2 h-2 rounded-full" style={{ background: cfg.color }} />
                    {cfg.label}
                  </span>
                  <span className="font-mono-num font-medium">
                    {latestEmas[k] != null ? fmtPrice(latestEmas[k]) : '—'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Confluence Card */}
          <div className="sp-card p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Signal Confluence
              </span>
              {confluence?.score != null && (
                <span className="text-xs font-mono-num font-bold px-2 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
                  {confluence.score}/100
                </span>
              )}
            </div>
            {confluence ? (
              <>
                <div className="text-xs font-semibold text-[var(--text-primary)]">{confluence.label}</div>
                <div className="text-[11.5px] text-[var(--text-muted)]">{confluence.summary}</div>
                <div className="flex flex-wrap gap-1">
                  {(confluence.active_bullish || []).map((b: string) => (
                    <span
                      key={b}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px]"
                      style={{ background: 'var(--pos-bg)', color: 'var(--pos-color)' }}
                    >
                      <CheckCircle2 className="w-2.5 h-2.5" />
                      {b}
                    </span>
                  ))}
                  {(confluence.active_bearish || []).map((b: string) => (
                    <span
                      key={b}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px]"
                      style={{ background: 'var(--neg-bg)', color: 'var(--neg-color)' }}
                    >
                      <AlertTriangle className="w-2.5 h-2.5" />
                      {b}
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <div className="text-xs text-[var(--text-muted)]">
                {symbol ? 'Loading confluence...' : 'Select a symbol to inspect confluence.'}
              </div>
            )}
          </div>
        </div>
      </div>

      <QuickAlertModal
        open={alertOpen}
        initialSymbol={symbol}
        initialPrice={inds?.close ?? null}
        pivotPrice={confluence?.key_metrics?.base_high ?? null}
        onClose={() => setAlertOpen(false)}
      />
    </div>
  );
}
