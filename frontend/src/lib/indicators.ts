export interface OhlcvBar {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  rsi?: number | null;
  sma50?: number | null;
  sma200?: number | null;
  signals?: Record<string, boolean | number | string | null>;
}

export function normalizeOhlcv(raw: any[]): OhlcvBar[] {
  if (!Array.isArray(raw)) return [];
  const byTime = new Map<string, OhlcvBar>();
  for (const d of raw) {
    if (!d || (!d.time && !d.date) || d.close === null || d.close === undefined) continue;
    const close = Number(d.close);
    if (!Number.isFinite(close)) continue;
    const time = String(d.time || d.date).split('T')[0].split(' ')[0];
    if (!time) continue;
    const openRaw = Number(d.open ?? close);
    const highRaw = Number(d.high ?? close);
    const lowRaw = Number(d.low ?? close);
    const volRaw = Number(d.volume ?? 0);
    byTime.set(time, {
      time,
      open: Number.isFinite(openRaw) ? openRaw : close,
      high: Number.isFinite(highRaw) ? highRaw : close,
      low: Number.isFinite(lowRaw) ? lowRaw : close,
      close,
      volume: Number.isFinite(volRaw) ? volRaw : 0,
      rsi: d.rsi !== undefined && d.rsi !== null && Number.isFinite(Number(d.rsi)) ? Number(d.rsi) : null,
      sma50: d.sma50 !== undefined && d.sma50 !== null && Number.isFinite(Number(d.sma50)) ? Number(d.sma50) : null,
      sma200: d.sma200 !== undefined && d.sma200 !== null && Number.isFinite(Number(d.sma200)) ? Number(d.sma200) : null,
      signals: d.signals || undefined,
    });
  }
  return Array.from(byTime.values()).sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
}

export function aggregateWeeklyBars(bars: OhlcvBar[]): OhlcvBar[] {
  if (!bars.length) return [];
  const weeks = new Map<string, OhlcvBar>();
  for (const b of bars) {
    const dt = new Date(b.time + 'T00:00:00');
    const day = dt.getDay();
    const diffToMon = (day + 6) % 7;
    const mon = new Date(dt);
    mon.setDate(dt.getDate() - diffToMon);
    const key = mon.toISOString().slice(0, 10);
    const prev = weeks.get(key);
    if (!prev) {
      weeks.set(key, { ...b, time: b.time });
    } else {
      prev.time = b.time;
      prev.high = Math.max(prev.high, b.high);
      prev.low = Math.min(prev.low, b.low);
      prev.close = b.close;
      prev.volume += b.volume;
    }
  }
  return Array.from(weeks.values());
}

export function aggregateMonthlyBars(bars: OhlcvBar[]): OhlcvBar[] {
  if (!bars.length) return [];
  const months = new Map<string, OhlcvBar>();
  for (const b of bars) {
    const key = b.time.slice(0, 7);
    const prev = months.get(key);
    if (!prev) {
      months.set(key, { ...b, time: b.time });
    } else {
      prev.time = b.time;
      prev.high = Math.max(prev.high, b.high);
      prev.low = Math.min(prev.low, b.low);
      prev.close = b.close;
      prev.volume += b.volume;
    }
  }
  return Array.from(months.values());
}

export function calcEMA(bars: OhlcvBar[], span: number): { time: string; value: number }[] {
  if (!bars.length) return [];
  const k = 2 / (span + 1);
  let ema: number | null = null;
  return bars.map((b) => {
    ema = ema === null ? b.close : b.close * k + ema * (1 - k);
    return { time: b.time, value: ema };
  });
}

export function calcSMA(bars: OhlcvBar[], period: number): { time: string; value: number }[] {
  const out: { time: string; value: number }[] = [];
  let sum = 0;
  for (let i = 0; i < bars.length; i++) {
    sum += bars[i].close;
    if (i >= period) sum -= bars[i - period].close;
    if (i >= period - 1) out.push({ time: bars[i].time, value: sum / period });
  }
  return out;
}

export function calcWildersRSI(closes: number[], period = 14): (number | null)[] {
  const rsi: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length <= period) return rsi;
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum -= diff;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  rsi[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const g = diff > 0 ? diff : 0;
    const l = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
    rsi[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return rsi;
}

export function calcMACD(closes: number[]): ({ macd: number; signal: number; hist: number } | null)[] {
  if (closes.length < 26) return closes.map(() => null);
  const emaArr = (arr: number[], span: number) => {
    const k = 2 / (span + 1);
    let prev: number | null = null;
    return arr.map((v) => {
      prev = prev === null ? v : v * k + prev * (1 - k);
      return prev;
    });
  };
  const e12 = emaArr(closes, 12);
  const e26 = emaArr(closes, 26);
  const mLine = e12.map((v, i) => v - e26[i]);
  const sLine = emaArr(mLine, 9);
  return mLine.map((m, i) => ({
    macd: m,
    signal: sLine[i],
    hist: m - sLine[i],
  }));
}
