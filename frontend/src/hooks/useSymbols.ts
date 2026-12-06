import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';

export interface SymbolItem {
  symbol: string;
  name?: string;
  sector?: string;
}

export function useSymbols() {
  return useQuery<string[]>({
    queryKey: ['symbols'],
    queryFn: async () => {
      try {
        const data = await apiFetch<any>('/api/symbols');
        if (Array.isArray(data) && data.length) return data;
        if (data && Array.isArray(data.symbols) && data.symbols.length) return data.symbols;
      } catch {
        // Fallback to public symbols endpoint if needed
      }
      const fallback = await apiFetch<any>('/api/all-symbols', { skipAuthRedirect: true });
      if (Array.isArray(fallback)) return fallback;
      if (fallback && Array.isArray(fallback.symbols)) return fallback.symbols;
      return [];
    },
    staleTime: 1000 * 60 * 30,
  });
}
