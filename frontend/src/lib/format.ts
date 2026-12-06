const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function parseDate(d: string | number | Date | null | undefined): Date | null {
  if (!d) return null;
  if (d instanceof Date) return isNaN(d.getTime()) ? null : d;
  if (typeof d === 'number') {
    const dt = new Date(d < 1e11 ? d * 1000 : d);
    return isNaN(dt.getTime()) ? null : dt;
  }
  const s = String(d).trim();
  const parts = s.split(/[-T :]/);
  if (parts.length >= 3 && parts[0].length === 4) {
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);
    if (!isNaN(y) && !isNaN(m) && !isNaN(day)) {
      return new Date(y, m, day);
    }
  }
  const parsed = new Date(s);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export function fmtDate(d: string | number | Date | null | undefined): string {
  const dt = parseDate(d);
  if (!dt) return typeof d === 'string' && d.length > 0 ? d : '—';
  return `${String(dt.getDate()).padStart(2, '0')} ${MONTHS[dt.getMonth()]} ${dt.getFullYear()}`;
}

export function fmtDateShort(d: string | number | Date | null | undefined): string {
  const dt = parseDate(d);
  if (!dt) return typeof d === 'string' && d.length > 0 ? d : '—';
  return `${String(dt.getDate()).padStart(2, '0')} ${MONTHS[dt.getMonth()]}`;
}

export function fmtPrice(n: number | null | undefined): string {
  if (n === null || n === undefined || isNaN(Number(n))) return '—';
  return '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtNumber(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || isNaN(Number(n))) return '—';
  return Number(n).toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function fmtPct(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || isNaN(Number(n))) return '—';
  const num = Number(n);
  const sign = num > 0 ? '+' : num < 0 ? '−' : '';
  return `${sign}${Math.abs(num).toFixed(digits)}%`;
}

export function fmtQty(n: number | null | undefined): string {
  if (n === null || n === undefined || isNaN(Number(n))) return '—';
  const num = Number(n);
  if (Math.abs(num) >= 1e7) return `${(num / 1e7).toFixed(2)} Cr`;
  if (Math.abs(num) >= 1e5) return `${(num / 1e5).toFixed(2)} L`;
  if (Math.abs(num) >= 1e3) return `${(num / 1e3).toFixed(1)}K`;
  return num.toLocaleString('en-IN');
}

export function fmtTurnover(val: number | null | undefined): string {
  if (val === null || val === undefined || isNaN(Number(val))) return '—';
  const cr = Number(val) / 1e7;
  if (cr >= 1e5) return `₹${(cr / 1e5).toFixed(2)} L Cr`;
  if (cr >= 1000) return `₹${cr.toLocaleString('en-IN', { maximumFractionDigits: 0 })} Cr`;
  if (cr >= 1) return `₹${cr.toFixed(1)} Cr`;
  return `₹${Number(val).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

export function cleanSymbol(sym: string): string {
  const map: Record<string, string> = {
    '^NSEI': 'NIFTY 50',
    '^CRSLDX': 'NIFTY 500',
    '^NSEBANK': 'NIFTY BANK',
    '^CNXIT': 'NIFTY IT',
  };
  if (map[sym]) return map[sym];
  return sym.replace(/\.NS$/i, '');
}

export function exportRowsToCSV(filename: string, headers: string[], rows: (string | number | boolean | null | undefined)[][]) {
  const escape = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
