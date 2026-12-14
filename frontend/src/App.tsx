import React, { useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AppShell } from './components/AppShell';
import { StockDrawer } from './components/StockDrawer';
import { LoginPage, RegisterPage, ResetPasswordPage } from './pages/AuthPages';
import { DashboardPage } from './pages/DashboardPage';
import { ChartTerminalPage } from './pages/ChartTerminalPage';
import {
  FundamentalsPage,
  ScanBuilderPage,
  SignalScannerPage,
  StockHistoryPage,
} from './pages/ScannerPages';
import { PatternScreensPage } from './pages/PatternScreensPage';
import { SectorHeatmapPage } from './pages/SectorHeatmapPage';
import { MarketBreadthPage } from './pages/MarketBreadthPage';
import { BulkBlockDealsPage } from './pages/BulkBlockDealsPage';
import { FiiDiiPage } from './pages/FiiDiiPage';
import { AlertsPage, WatchlistPage } from './pages/WatchlistAlertsPages';
import { AdminPage } from './pages/AdminPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedWorkspace() {
  const { user, loading } = useAuth();
  const [drawerSymbol, setDrawerSymbol] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] text-xs text-[var(--text-muted)]">
        Loading StockPro...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return (
    <>
      <AppShell onSelectStock={setDrawerSymbol}>
        <Routes>
          <Route path="/" element={<DashboardPage onSelectStock={setDrawerSymbol} />} />
          <Route path="/dashboard" element={<DashboardPage onSelectStock={setDrawerSymbol} />} />
          <Route path="/watchlist" element={<WatchlistPage onSelectStock={setDrawerSymbol} />} />
          <Route path="/alerts" element={<AlertsPage onSelectStock={setDrawerSymbol} />} />
          <Route path="/chart" element={<ChartTerminalPage />} />
          <Route path="/history" element={<StockHistoryPage onSelectStock={setDrawerSymbol} />} />
          <Route path="/scanner" element={<SignalScannerPage onSelectStock={setDrawerSymbol} />} />
          <Route path="/fundamentals" element={<FundamentalsPage />} />
          <Route path="/scan-builder" element={<ScanBuilderPage onSelectStock={setDrawerSymbol} />} />
          <Route
            path="/heatmap/sector"
            element={<SectorHeatmapPage defaultMode="sector" onSelectStock={setDrawerSymbol} />}
          />
          <Route
            path="/heatmap/industry"
            element={<SectorHeatmapPage defaultMode="industry" onSelectStock={setDrawerSymbol} />}
          />
          <Route path="/market-breadth" element={<MarketBreadthPage />} />
          <Route path="/deals" element={<BulkBlockDealsPage onSelectStock={setDrawerSymbol} />} />
          <Route path="/fii-dii" element={<FiiDiiPage />} />
          <Route
            path="/screens/:screenName"
            element={<PatternScreensPage onSelectStock={setDrawerSymbol} />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
      <StockDrawer symbol={drawerSymbol} onClose={() => setDrawerSymbol(null)} />
    </>
  );
}

function ProtectedAdmin() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] text-xs text-[var(--text-muted)]">
        Loading Admin Console...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <AdminPage />;
}

class WorkspaceErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected rendering error' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="sp-card p-6 max-w-lg mx-auto my-10 text-center space-y-3">
          <div className="text-sm font-semibold text-[var(--text-primary)]">Something went wrong rendering this view</div>
          <div className="text-xs font-mono-num text-[var(--text-muted)]">{this.state.message}</div>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="sp-btn sp-btn-primary text-xs"
          >
            Reload View
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter>
              <WorkspaceErrorBoundary>
                <Routes>
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />
                  <Route path="/reset-password" element={<ResetPasswordPage />} />
                  <Route path="/admin/*" element={<ProtectedAdmin />} />
                  <Route path="/*" element={<ProtectedWorkspace />} />
                </Routes>
              </WorkspaceErrorBoundary>
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
