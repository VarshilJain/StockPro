import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { useToast } from '../contexts/ToastContext';

export interface WatchlistItem {
  symbol: string;
  company_name?: string;
  close?: number | null;
  open?: number | null;
  change_pct?: number | null;
  volume?: number | null;
  rs_rank?: number | null;
  market_cap_cr?: number | null;
  added_at?: string;
}

export function isSymbolSaved(set: Set<string> | undefined, symbol: string | null | undefined): boolean {
  if (!set || !symbol) return false;
  const up = symbol.trim().toUpperCase();
  if (set.has(up)) return true;
  const bare = up.endsWith('.NS') ? up.slice(0, -3) : up;
  return set.has(bare) || set.has(`${bare}.NS`);
}

export function useWatchlistSymbols() {
  return useQuery<Set<string>>({
    queryKey: ['watchlist', 'symbols'],
    queryFn: async () => {
      const data = await apiFetch<{ symbols?: string[] } | string[]>('/api/watchlist/symbols');
      const list = Array.isArray(data) ? data : data?.symbols || [];
      return new Set(list.map((s) => s.trim().toUpperCase()));
    },
    staleTime: 1000 * 60,
  });
}

export function useWatchlistItems() {
  return useQuery<WatchlistItem[]>({
    queryKey: ['watchlist', 'items'],
    queryFn: async () => {
      const data = await apiFetch<WatchlistItem[] | { results?: WatchlistItem[] }>('/api/watchlist');
      return Array.isArray(data) ? data : data?.results || [];
    },
    staleTime: 1000 * 30,
  });
}

export function useToggleWatchlist() {
  const qc = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: async ({ symbol, isSaved }: { symbol: string; isSaved: boolean }) => {
      const norm = symbol.trim().toUpperCase();
      if (isSaved) {
        await apiFetch(`/api/watchlist/${encodeURIComponent(norm)}`, { method: 'DELETE' });
        return { symbol: norm, saved: false };
      } else {
        await apiFetch('/api/watchlist', {
          method: 'POST',
          body: JSON.stringify({ symbol: norm }),
        });
        return { symbol: norm, saved: true };
      }
    },
    onSuccess: ({ symbol, saved }) => {
      qc.invalidateQueries({ queryKey: ['watchlist'] });
      showToast(
        saved ? `${symbol.replace(/\.NS$/i, '')} added to watchlist` : `${symbol.replace(/\.NS$/i, '')} removed from watchlist`,
        'success'
      );
    },
    onError: (err: any) => {
      showToast(err?.detail || 'Watchlist update failed', 'error');
    },
  });
}
