import React, { createContext, useContext, useEffect, useState } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';
export type DensityMode = 'comfortable' | 'compact';

interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setTheme: (pref: ThemePreference) => void;
  density: DensityMode;
  setDensity: (d: DensityMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function resolveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref === 'system') {
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return pref;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>(() => {
    const saved = localStorage.getItem('stockpro_theme');
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    return 'light'; // Crisp Light mode by default
  });

  const [density, setDensityState] = useState<DensityMode>(() => {
    const saved = localStorage.getItem('stockpro_density');
    return saved === 'compact' ? 'compact' : 'comfortable';
  });

  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() => resolveTheme(preference));

  useEffect(() => {
    const update = () => {
      const r = resolveTheme(preference);
      setResolvedTheme(r);
      document.documentElement.setAttribute('data-theme', r);
    };
    update();
    localStorage.setItem('stockpro_theme', preference);

    if (preference === 'system' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
  }, [preference]);

  useEffect(() => {
    document.documentElement.setAttribute('data-density', density);
    localStorage.setItem('stockpro_density', density);
  }, [density]);

  return (
    <ThemeContext.Provider
      value={{
        preference,
        resolvedTheme,
        setTheme: setPreference,
        density,
        setDensity: setDensityState,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
