import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutGrid,
  Heart,
  Bell,
  CandlestickChart,
  History,
  Radar,
  BookOpen,
  SlidersHorizontal,
  Grid2x2,
  Activity,
  ChevronDown,
  ChevronRight,
  Search,
  Sun,
  Moon,
  Monitor,
  KeyRound,
  LogOut,
  Shield,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  TrendingUp,
  Layers,
  AlertTriangle,
  ArrowLeftRight,
  ArrowDownUp,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useWatchlistSymbols } from '../hooks/useWatchlist';
import { apiFetch } from '../lib/api';
import { useQuery } from '@tanstack/react-query';
import { CommandPalette } from './CommandPalette';
import { ChangePasswordModal } from './ChangePasswordModal';

interface AppShellProps {
  children: React.ReactNode;
  onSelectStock: (symbol: string) => void;
}

const PATTERN_SCREENS = [
  { slug: 'vcp', label: 'VCP · Compression' },
  { slug: 'cup-and-handle', label: 'Cup & Handle' },
  { slug: 'blue-sky', label: 'All-Time Peak · APB' },
  { slug: 'multi-year-breakout', label: 'Multi-Year Breakout' },
  { slug: 'aged-ath', label: 'Aged ATH' },
  { slug: 'high-relative-volume', label: 'Relative Volume 5x' },
  { slug: 'high-delivery-volume', label: 'Delivery Volume 75%+' },
  { slug: 'rsi-divergence', label: 'RSI Divergence' },
  { slug: 'ema-convergence', label: 'EMA Convergence' },
  { slug: 'golden-crossover', label: 'Golden Cross 50/200' },
  { slug: 'stage-2', label: 'Stage 2 Uptrend' },
  { slug: 'trend-resumption', label: 'Trend Resumption' },
];

const PAGE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/watchlist': 'Watchlist',
  '/alerts': 'Price Alerts',
  '/chart': 'Stock Chart Terminal',
  '/history': 'Stock History',
  '/scanner': 'Signal Scanner',
  '/fundamentals': 'Fundamentals',
  '/scan-builder': 'Custom Scan Builder',
  '/heatmap/sector': 'Sector Heatmap',
  '/heatmap/industry': 'Industry Heatmap',
  '/market-breadth': 'Market Breadth',
  '/deals': 'Bulk & Block Deals',
  '/fii-dii': 'FII & DII Flows',
};

export function AppShell({ children, onSelectStock }: AppShellProps) {
  const { user, logout } = useAuth();
  const { preference, resolvedTheme, setTheme, density, setDensity } = useTheme();
  const { data: watchlistSet } = useWatchlistSymbols();
  const location = useLocation();
  const navigate = useNavigate();

  const [railCollapsed, setRailCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [screensOpen, setScreensOpen] = useState(() => location.pathname.startsWith('/screens/'));
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [changePwOpen, setChangePwOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const { data: alertsList = [] } = useQuery<any[]>({
    queryKey: ['alerts'],
    queryFn: () => apiFetch<any[]>('/api/alerts'),
    staleTime: 1000 * 60,
  });

  const activeAlertsCount = Array.isArray(alertsList)
    ? alertsList.filter((a) => !a.is_triggered).length
    : 0;

  useEffect(() => {
    setMobileOpen(false);
    if (location.pathname.startsWith('/screens/')) {
      setScreensOpen(true);
    }
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const currentTitle = useMemoTitle(location.pathname);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-[13px] font-medium transition-colors no-underline ${
      isActive
        ? 'bg-[var(--bg-active)] text-[var(--brand-primary)] font-semibold'
        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
    }`;

  const sidebarWidth = railCollapsed ? '60px' : '232px';

  const initials = (user?.name || user?.email || 'U')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 bottom-0 lg:h-screen lg:shrink-0 z-50 lg:z-30 flex flex-col border-r transition-all duration-150 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
        style={{
          width: mobileOpen ? '248px' : sidebarWidth,
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        {/* Brand Row */}
        <div className="h-[52px] px-3 flex items-center justify-between border-b border-[var(--border-hairline)] shrink-0">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 bg-transparent border-0 p-0 cursor-pointer text-left min-w-0"
          >
            <div
              className="w-7 h-7 rounded-md flex items-center justify-center text-white shrink-0"
              style={{ background: 'var(--brand-primary)' }}
            >
              <TrendingUp className="w-4 h-4" strokeWidth={2.2} />
            </div>
            {(!railCollapsed || mobileOpen) && (
              <div className="leading-tight truncate">
                <span className="font-bold text-[14px] tracking-tight text-[var(--text-primary)]">StockPro</span>
              </div>
            )}
          </button>

          {mobileOpen ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="lg:hidden p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] bg-transparent border-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setRailCollapsed((c) => !c)}
              className="hidden lg:inline-flex p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] bg-transparent border-0 cursor-pointer"
              title={railCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {railCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          )}
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-2 py-2.5 space-y-4">
          {/* Workspace */}
          <div>
            {(!railCollapsed || mobileOpen) && (
              <div className="px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-faint)]">
                Workspace
              </div>
            )}
            <div className="space-y-0.5">
              <NavLink to="/" end className={navLinkClass} title="Dashboard">
                <LayoutGrid className="w-4 h-4 shrink-0" />
                {(!railCollapsed || mobileOpen) && <span>Dashboard</span>}
              </NavLink>
              <NavLink to="/watchlist" className={navLinkClass} title="Watchlist">
                <Heart className="w-4 h-4 shrink-0" />
                {(!railCollapsed || mobileOpen) && (
                  <>
                    <span className="flex-1">Watchlist</span>
                    {watchlistSet && watchlistSet.size > 0 && (
                      <span className="text-[11px] font-mono-num px-1.5 py-0.2 rounded bg-[var(--bg-subtle)] text-[var(--text-muted)] border border-[var(--border-hairline)]">
                        {watchlistSet.size}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
              <NavLink to="/alerts" className={navLinkClass} title="Price Alerts">
                <Bell className="w-4 h-4 shrink-0" />
                {(!railCollapsed || mobileOpen) && (
                  <>
                    <span className="flex-1">Price Alerts</span>
                    {activeAlertsCount > 0 && (
                      <span className="text-[11px] font-mono-num px-1.5 py-0.2 rounded bg-[var(--bg-subtle)] text-[var(--text-muted)] border border-[var(--border-hairline)]">
                        {activeAlertsCount}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            </div>
          </div>

          {/* Research & Markets */}
          <div>
            {(!railCollapsed || mobileOpen) && (
              <div className="px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-faint)]">
                Markets & Research
              </div>
            )}
            <div className="space-y-0.5">
              <NavLink to="/chart" className={navLinkClass} title="Stock Chart Terminal">
                <CandlestickChart className="w-4 h-4 shrink-0" />
                {(!railCollapsed || mobileOpen) && <span>Chart Terminal</span>}
              </NavLink>
              <NavLink to="/heatmap/sector" className={navLinkClass} title="Sector Heatmap">
                <Grid2x2 className="w-4 h-4 shrink-0" />
                {(!railCollapsed || mobileOpen) && <span>Sector Heatmap</span>}
              </NavLink>
              <NavLink to="/heatmap/industry" className={navLinkClass} title="Industry Heatmap">
                <Grid2x2 className="w-4 h-4 shrink-0" />
                {(!railCollapsed || mobileOpen) && <span>Industry Heatmap</span>}
              </NavLink>
              <NavLink to="/market-breadth" className={navLinkClass} title="Market Breadth">
                <Activity className="w-4 h-4 shrink-0" />
                {(!railCollapsed || mobileOpen) && <span>Market Breadth</span>}
              </NavLink>
              <NavLink to="/deals" className={navLinkClass} title="Bulk & Block Deals">
                <ArrowLeftRight className="w-4 h-4 shrink-0" />
                {(!railCollapsed || mobileOpen) && <span>Bulk &amp; Block Deals</span>}
              </NavLink>
              <NavLink to="/fii-dii" className={navLinkClass} title="FII & DII Flows">
                <ArrowDownUp className="w-4 h-4 shrink-0" />
                {(!railCollapsed || mobileOpen) && <span>FII &amp; DII Flows</span>}
              </NavLink>
              <NavLink to="/fundamentals" className={navLinkClass} title="Fundamentals">
                <BookOpen className="w-4 h-4 shrink-0" />
                {(!railCollapsed || mobileOpen) && <span>Fundamentals</span>}
              </NavLink>
              <NavLink to="/history" className={navLinkClass} title="Stock History">
                <History className="w-4 h-4 shrink-0" />
                {(!railCollapsed || mobileOpen) && <span>Stock History</span>}
              </NavLink>
            </div>
          </div>

          {/* Scanners */}
          <div>
            {(!railCollapsed || mobileOpen) && (
              <div className="px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-faint)]">
                Scanners
              </div>
            )}
            <div className="space-y-0.5">
              <NavLink to="/scanner" className={navLinkClass} title="Signal Scanner">
                <Radar className="w-4 h-4 shrink-0" />
                {(!railCollapsed || mobileOpen) && <span>Signal Scanner</span>}
              </NavLink>
              <NavLink to="/scan-builder" className={navLinkClass} title="Custom Scan Builder">
                <SlidersHorizontal className="w-4 h-4 shrink-0" />
                {(!railCollapsed || mobileOpen) && <span>Scan Builder</span>}
              </NavLink>

              {(!railCollapsed || mobileOpen) ? (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setScreensOpen((o) => !o)}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[12.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] bg-transparent border-0 cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Layers className="w-4 h-4 shrink-0" />
                      <span>Pattern Screens</span>
                    </span>
                    {screensOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  </button>
                  {screensOpen && (
                    <div className="mt-0.5 pl-4 space-y-0.5 border-l border-[var(--border-hairline)] ml-4">
                      {PATTERN_SCREENS.map((s) => (
                        <NavLink
                          key={s.slug}
                          to={`/screens/${s.slug}`}
                          className={({ isActive }) =>
                            `block px-2.5 py-1 rounded text-[12px] no-underline transition-colors truncate ${
                              isActive
                                ? 'bg-[var(--bg-active)] text-[var(--brand-primary)] font-semibold'
                                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                            }`
                          }
                        >
                          {s.label}
                        </NavLink>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <NavLink to="/screens/vcp" className={navLinkClass} title="Pattern Screens">
                  <Layers className="w-4 h-4 shrink-0" />
                </NavLink>
              )}
            </div>
          </div>
        </nav>

        {(!railCollapsed || mobileOpen) && (
          <div className="px-3 py-2.5 border-t border-[var(--border-hairline)] text-[11px] text-[var(--text-faint)]">
            StockPro · NSE Analytics
          </div>
        )}
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header
          className="h-[52px] sticky top-0 z-30 px-4 sm:px-6 lg:px-7 border-b flex items-center justify-between gap-3"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] bg-transparent border-0 cursor-pointer"
                aria-label="Open menu"
              >
                <Menu className="w-4 h-4" />
              </button>
              <h1 className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)] truncate m-0">
                {currentTitle}
              </h1>

              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="hidden sm:inline-flex items-center gap-2 h-8 px-2.5 ml-2 rounded-md border text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer transition-colors"
                style={{ background: 'var(--bg-subtle)', borderColor: 'var(--border-hairline)' }}
              >
                <Search className="w-3.5 h-3.5" />
                <span>Search ticker or screen...</span>
                <kbd className="text-[10px] font-mono-num px-1.5 py-0.2 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                  Ctrl+K
                </kbd>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="sm:hidden p-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
                aria-label="Search"
              >
                <Search className="w-4 h-4" />
              </button>

              {user?.role === 'admin' && (
                <NavLink
                  to="/admin"
                  className="sp-btn sp-btn-secondary h-8 text-xs no-underline"
                >
                  <Shield className="w-3.5 h-3.5 text-[var(--brand-primary)]" />
                  <span className="hidden md:inline">Admin</span>
                </NavLink>
              )}

              <button
                type="button"
                onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
                className="w-8 h-8 rounded-md border flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                title={`Switch to ${resolvedTheme === 'dark' ? 'Light' : 'Dark'} theme`}
                aria-label="Toggle theme"
              >
                {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setUserMenuOpen((o) => !o)}
                  className="h-8 pl-1.5 pr-2.5 rounded-md border flex items-center gap-2 text-xs font-medium cursor-pointer hover:bg-[var(--bg-hover)]"
                  style={{
                    background: 'var(--bg-surface)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <span
                    className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white"
                    style={{ background: 'var(--brand-primary)' }}
                  >
                    {initials || 'U'}
                  </span>
                  <span className="hidden sm:inline max-w-[110px] truncate">{user?.name || 'Account'}</span>
                  <ChevronDown className="w-3 h-3 text-[var(--text-muted)]" />
                </button>

                {userMenuOpen && (
                  <div
                    className="absolute right-0 top-[calc(100%+6px)] w-60 rounded-lg border shadow-xl p-1.5 z-50"
                    style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                  >
                    <div className="px-2.5 py-2 border-b border-[var(--border-hairline)] mb-1">
                      <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                        {user?.name || 'Trader'}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">{user?.email}</div>
                      {user?.days_remaining != null && (
                        <div className="text-[11px] font-mono-num text-[var(--text-muted)] mt-1">
                          Validity: <strong className="text-[var(--text-primary)]">{user.days_remaining}d</strong> left
                        </div>
                      )}
                    </div>

                    <div className="px-2 py-1.5">
                      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-faint)] mb-1">
                        Theme
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {(['light', 'dark', 'system'] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setTheme(t)}
                            className="flex items-center justify-center gap-1 py-1 rounded text-[11px] font-medium border cursor-pointer capitalize"
                            style={{
                              background: preference === t ? 'var(--bg-active)' : 'var(--bg-subtle)',
                              borderColor: preference === t ? 'var(--brand-primary)' : 'var(--border-hairline)',
                              color: preference === t ? 'var(--brand-primary)' : 'var(--text-secondary)',
                            }}
                          >
                            {t === 'light' && <Sun className="w-3 h-3" />}
                            {t === 'dark' && <Moon className="w-3 h-3" />}
                            {t === 'system' && <Monitor className="w-3 h-3" />}
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="px-2 py-1.5 border-b border-[var(--border-hairline)] mb-1">
                      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-faint)] mb-1">
                        Table Density
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {(['comfortable', 'compact'] as const).map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setDensity(d)}
                            className="py-1 rounded text-[11px] font-medium border cursor-pointer capitalize"
                            style={{
                              background: density === d ? 'var(--bg-active)' : 'var(--bg-subtle)',
                              borderColor: density === d ? 'var(--brand-primary)' : 'var(--border-hairline)',
                              color: density === d ? 'var(--brand-primary)' : 'var(--text-secondary)',
                            }}
                          >
                            {d}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setChangePwOpen(true);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] bg-transparent border-0 cursor-pointer text-left"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      Change password
                    </button>

                    <button
                      type="button"
                      onClick={logout}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-xs text-[var(--neg-color)] hover:bg-[var(--neg-bg)] bg-transparent border-0 cursor-pointer text-left"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign out
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          {user?.days_remaining != null && user.days_remaining <= 30 && (
            <div
              className="px-4 sm:px-6 lg:px-7 py-2 border-b text-xs flex items-center gap-2"
              style={{ background: 'var(--warn-bg)', color: 'var(--warn-color)', borderColor: 'var(--border-hairline)' }}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                Your platform access expires in <strong>{user.days_remaining}</strong> day
                {user.days_remaining === 1 ? '' : 's'}. Contact an administrator to renew.
              </span>
            </div>
          )}

          {/* Page Content */}
          <main className="flex-1 w-full px-4 sm:px-6 lg:px-7 py-5">{children}</main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} onSelectStock={onSelectStock} />
      <ChangePasswordModal open={changePwOpen} onClose={() => setChangePwOpen(false)} />
    </div>
  );
}

function useMemoTitle(pathname: string): string {
  if (PAGE_TITLES[pathname]) return PAGE_TITLES[pathname];
  if (pathname.startsWith('/screens/')) {
    const slug = pathname.replace('/screens/', '');
    const found = PATTERN_SCREENS.find((p) => p.slug === slug);
    return found ? found.label : 'Pattern Screen';
  }
  return 'StockPro';
}
