import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Database,
  FileText,
  LayoutDashboard,
  LogOut,
  Plus,
  RefreshCw,
  Settings,
  Shield,
  Sliders,
  Trash2,
  Users,
  Check,
  X,
  ArrowLeft,
  Sun,
  Moon,
  AlertTriangle,
  Download,
  KeyRound,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { exportRowsToCSV, fmtDate } from '../lib/format';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';

const ADMIN_TABS = [
  { path: '/admin', label: 'Overview', icon: LayoutDashboard },
  { path: '/admin/users', label: 'Users', icon: Users },
  { path: '/admin/market-data', label: 'Market Data', icon: Database },
  { path: '/admin/scanners', label: 'Scanners', icon: Sliders },
  { path: '/admin/monitoring', label: 'Monitoring', icon: Activity },
  { path: '/admin/security', label: 'Audit Logs', icon: FileText },
  { path: '/admin/settings', label: 'Settings', icon: Settings },
];

export function AdminPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const tabPath = location.pathname === '/admin/' ? '/admin' : location.pathname;

  if (user && user.role !== 'admin') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] p-6">
        <div className="sp-card p-6 max-w-sm text-center space-y-3">
          <div className="text-sm font-bold text-[var(--neg-color)]">Administrator Access Required</div>
          <p className="text-xs text-[var(--text-muted)]">Your account does not have admin permissions.</p>
          <button type="button" onClick={() => navigate('/')} className="sp-btn sp-btn-primary">
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <aside
        className="w-60 sticky top-0 h-screen shrink-0 border-r flex flex-col z-40"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
      >
        <div className="h-[52px] px-4 border-b border-[var(--border-hairline)] flex items-center gap-2.5">
          <div
            className="w-7 h-7 rounded-md flex items-center justify-center text-white"
            style={{ background: 'var(--brand-primary)' }}
          >
            <Shield className="w-4 h-4" />
          </div>
          <div className="leading-tight">
            <div className="text-[13px] font-bold">StockPro Ops</div>
            <div className="text-[10.5px] text-[var(--text-muted)]">Admin Console</div>
          </div>
        </div>

        <nav className="flex-1 p-2.5 space-y-0.5 overflow-y-auto">
          {ADMIN_TABS.map((t) => {
            const Icon = t.icon;
            return (
              <NavLink
                key={t.path}
                to={t.path}
                end={t.path === '/admin'}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13px] font-medium no-underline transition-colors ${
                    isActive
                      ? 'bg-[var(--bg-active)] text-[var(--brand-primary)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{t.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--border-hairline)] space-y-2">
          <div className="text-xs px-1">
            <div className="font-semibold truncate">{user?.name || 'Admin'}</div>
            <div className="text-[11px] text-[var(--text-muted)] truncate">{user?.email}</div>
          </div>
          <button type="button" onClick={logout} className="sp-btn sp-btn-danger w-full h-8 text-xs">
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header
          className="h-[52px] sticky top-0 z-30 px-6 lg:px-7 border-b flex items-center justify-between"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <div className="text-sm font-semibold">
            {ADMIN_TABS.find((t) => t.path === tabPath)?.label || 'Operations Overview'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="sp-btn sp-btn-secondary h-8 text-xs"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              User App
            </button>
            <button
              type="button"
              onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
              className="w-8 h-8 rounded-md border flex items-center justify-center bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] cursor-pointer"
            >
              {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full px-6 lg:px-7 py-5">
          {tabPath === '/admin' && <AdminOverview />}
          {tabPath === '/admin/users' && <AdminUsers />}
          {tabPath === '/admin/market-data' && <AdminMarketData />}
          {tabPath === '/admin/scanners' && <AdminScanners />}
          {tabPath === '/admin/monitoring' && <AdminMonitoring />}
          {tabPath === '/admin/security' && <AdminAuditLogs />}
          {tabPath === '/admin/settings' && <AdminSettings />}
        </main>
      </div>
    </div>
  );
}

function AdminOverview() {
  const navigate = useNavigate();
  const { data, isLoading } = useQuery<any>({
    queryKey: ['admin-overview'],
    queryFn: () => apiFetch('/api/admin/overview'),
  });

  if (isLoading) return <div className="text-xs text-[var(--text-muted)]">Loading overview...</div>;

  const pending = data?.users?.pending_approvals ?? 0;
  const maint = Boolean(data?.system_health?.maintenance_mode);

  return (
    <div className="space-y-5">
      {(pending > 0 || maint) && (
        <div className="flex flex-wrap gap-3">
          {pending > 0 && (
            <div
              className="flex-1 min-w-[260px] px-3.5 py-2.5 rounded-md border text-xs flex items-center justify-between gap-2"
              style={{ background: 'var(--warn-bg)', color: 'var(--warn-color)', borderColor: 'rgba(217,119,6,0.25)' }}
            >
              <span className="inline-flex items-center gap-2 font-medium">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                {pending} pending user approval{pending === 1 ? '' : 's'} awaiting review.
              </span>
              <button type="button" onClick={() => navigate('/admin/users')} className="sp-btn sp-btn-secondary h-7 text-[11px]">
                Review Users
              </button>
            </div>
          )}
          {maint && (
            <div
              className="px-3.5 py-2.5 rounded-md border text-xs flex items-center gap-2 font-medium"
              style={{ background: 'var(--neg-bg)', color: 'var(--neg-color)', borderColor: 'rgba(220,38,38,0.25)' }}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              Maintenance Mode is ACTIVE
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi title="Total Users" value={data?.users?.total ?? 0} sub={`${data?.users?.active ?? 0} active · ${pending} pending`} />
        <Kpi title="Symbols Tracked" value={data?.market_data?.total_symbols ?? 0} sub={`Latest: ${data?.market_data?.latest_date || 'N/A'}`} />
        <Kpi title="Active Signals" value={data?.signals_and_patterns?.active_signals ?? 0} sub={`${data?.signals_and_patterns?.saved_scans ?? 0} saved scans`} />
        <Kpi title="DB Health" value={data?.system_health?.db_status || 'OK'} sub={`${data?.system_health?.db_ping_ms ?? 0} ms ping · ${Number(data?.market_data?.ohlc_rows || 0).toLocaleString()} OHLC rows`} />
      </div>

      <div className="sp-card overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] text-xs font-semibold">
          Recent Admin Activity
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] text-[11px] uppercase">
              <tr className="border-b border-[var(--border-hairline)]">
                <th className="text-left px-3 py-2">Timestamp</th>
                <th className="text-left px-3 py-2">Admin</th>
                <th className="text-left px-3 py-2">Action</th>
                <th className="text-left px-3 py-2">Target</th>
              </tr>
            </thead>
            <tbody>
              {(data?.recent_activity || []).map((log: any) => (
                <tr key={log.id} className="border-b border-[var(--border-hairline)]">
                  <td className="px-3 py-2 font-mono-num text-[var(--text-muted)]">{log.created_at}</td>
                  <td className="px-3 py-2">{log.admin_email}</td>
                  <td className="px-3 py-2 font-mono-num font-semibold">{log.action}</td>
                  <td className="px-3 py-2 font-mono-num text-[var(--text-secondary)]">
                    {log.target_type}:{log.target_id}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function AdminUsers() {
  const qc = useQueryClient();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [approvalFilter, setApprovalFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'user', validity_days: 365 });

  const qs = new URLSearchParams({
    page: String(page),
    limit: '15',
    ...(search ? { search } : {}),
    ...(approvalFilter ? { approval: approvalFilter } : {}),
    ...(roleFilter ? { role: roleFilter } : {}),
    ...(statusFilter ? { status: statusFilter } : {}),
  });

  const { data, isLoading } = useQuery<any>({
    queryKey: ['admin-users', search, approvalFilter, roleFilter, statusFilter, page],
    queryFn: () => apiFetch(`/api/admin/users?${qs.toString()}`),
  });

  const act = useMutation({
    mutationFn: ({ url, method = 'POST', body }: { url: string; method?: string; body?: any }) =>
      apiFetch(url, { method, body: body ? JSON.stringify(body) : undefined }),
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      showToast(res?.message || 'Action completed', 'success');
    },
    onError: (err: any) => showToast(err?.detail || 'Action failed', 'error'),
  });

  const createUser = useMutation({
    mutationFn: () => apiFetch('/api/admin/users', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      setCreateOpen(false);
      setForm({ name: '', email: '', password: '', role: 'user', validity_days: 365 });
      showToast('User created', 'success');
    },
    onError: (err: any) => showToast(err?.detail || 'Failed to create user', 'error'),
  });

  return (
    <div className="space-y-4">
      <div className="sp-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search email or name..."
            className="sp-input w-60"
          />
          <select
            value={approvalFilter}
            onChange={(e) => {
              setApprovalFilter(e.target.value);
              setPage(1);
            }}
            className="sp-select"
          >
            <option value="">All Approval States</option>
            <option value="pending">Pending ({data?.pending_count ?? 0})</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            className="sp-select"
          >
            <option value="">All Roles</option>
            <option value="user">User</option>
            <option value="admin">Admin</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="sp-select"
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="blocked">Blocked</option>
            <option value="expired">Expired</option>
          </select>
        </div>

        <button type="button" onClick={() => setCreateOpen(true)} className="sp-btn sp-btn-primary">
          <Plus className="w-3.5 h-3.5" />
          New User
        </button>
      </div>

      <div className="sp-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] text-[11px] uppercase">
              <tr className="border-b border-[var(--border-hairline)]">
                <th className="text-left px-3 py-2.5">User</th>
                <th className="text-left px-3 py-2.5">Role</th>
                <th className="text-left px-3 py-2.5">Approval</th>
                <th className="text-left px-3 py-2.5">Status</th>
                <th className="text-left px-3 py-2.5">Last Login</th>
                <th className="text-right px-3 py-2.5">Validity</th>
                <th className="text-right px-3 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={7} className="text-center py-8 text-[var(--text-muted)]">Loading users...</td></tr>
              ) : (data?.users || []).map((u: any) => (
                <tr key={u.id} className="border-b border-[var(--border-hairline)]">
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-[var(--text-primary)]">{u.name}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{u.email}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <select
                      value={u.role}
                      onChange={(e) =>
                        act.mutate({
                          url: `/api/admin/users/${u.id}/role`,
                          method: 'PATCH',
                          body: { role: e.target.value },
                        })
                      }
                      className="sp-select h-7 text-[11px] font-mono-num uppercase"
                    >
                      <option value="user">user</option>
                      <option value="admin">admin</option>
                    </select>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="px-2 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px] capitalize">
                      {u.approval_status}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className="px-2 py-0.5 rounded text-[11px] font-semibold"
                      style={{
                        background: u.is_active ? 'var(--pos-bg)' : 'var(--neg-bg)',
                        color: u.is_active ? 'var(--pos-color)' : 'var(--neg-color)',
                      }}
                    >
                      {u.is_active ? 'Active' : 'Blocked'}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-[11px] font-mono-num text-[var(--text-muted)]">
                    <div>{u.last_login_at ? fmtDate(u.last_login_at) : 'Never'}</div>
                    {u.last_login_ip && <div className="text-[10px] text-[var(--text-faint)]">{u.last_login_ip}</div>}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono-num">
                    {u.days_remaining != null ? `${u.days_remaining}d` : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      {u.approval_status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() => act.mutate({ url: `/api/admin/users/${u.id}/approve`, body: { validity_days: 365 } })}
                            className="sp-btn sp-btn-primary h-7 px-2 text-[11px]"
                            title="Approve 365d"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => act.mutate({ url: `/api/admin/users/${u.id}/reject` })}
                            className="sp-btn sp-btn-danger h-7 px-2 text-[11px]"
                            title="Reject"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => act.mutate({ url: `/api/admin/users/${u.id}/renew`, body: { days: 30 } })}
                        className="sp-btn sp-btn-secondary h-7 px-2 text-[11px]"
                        title="Extend validity by 30 days"
                      >
                        +30d
                      </button>
                      <button
                        type="button"
                        onClick={() => act.mutate({ url: `/api/admin/users/${u.id}/renew`, body: { days: 365 } })}
                        className="sp-btn sp-btn-secondary h-7 px-2 text-[11px]"
                        title="Extend validity by 365 days"
                      >
                        +365d
                      </button>
                      <button
                        type="button"
                        onClick={() => act.mutate({ url: `/api/admin/users/${u.id}/revoke-sessions` })}
                        className="sp-btn sp-btn-secondary h-7 px-2 text-[11px]"
                        title="Revoke active sessions (force sign-out)"
                      >
                        <KeyRound className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          act.mutate({
                            url: `/api/admin/users/${u.id}/status`,
                            method: 'PATCH',
                            body: { is_active: !u.is_active },
                          })
                        }
                        className="sp-btn sp-btn-secondary h-7 px-2 text-[11px]"
                      >
                        {u.is_active ? 'Block' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => act.mutate({ url: `/api/admin/users/${u.id}`, method: 'DELETE' })}
                        className="sp-btn sp-btn-danger h-7 px-2"
                        title="Delete user"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {(data?.total_pages ?? 1) > 1 && (
          <div className="px-3 py-2 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs font-mono-num">
            <span className="text-[var(--text-muted)]">{data?.total_count ?? 0} total users</span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="sp-btn sp-btn-secondary h-7 px-2">Prev</button>
              <span>Page {page} / {data?.total_pages ?? 1}</span>
              <button type="button" disabled={page >= (data?.total_pages ?? 1)} onClick={() => setPage((p) => p + 1)} className="sp-btn sp-btn-secondary h-7 px-2">Next</button>
            </div>
          </div>
        )}
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={() => setCreateOpen(false)}>
          <div
            className="w-full max-w-md rounded-lg border p-5 shadow-xl space-y-3"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-sm font-semibold">Create User</div>
            <input
              type="text"
              placeholder="Name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="sp-input w-full"
            />
            <input
              type="email"
              placeholder="Email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="sp-input w-full"
            />
            <input
              type="password"
              placeholder="Password (min 12 chars)"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="sp-input w-full"
            />
            <div className="grid grid-cols-2 gap-2">
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="sp-select">
                <option value="user">User</option>
                <option value="admin">Admin</option>
              </select>
              <input
                type="number"
                value={form.validity_days}
                onChange={(e) => setForm({ ...form, validity_days: Number(e.target.value) })}
                className="sp-input font-mono-num"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="sp-btn sp-btn-secondary">Cancel</button>
              <button type="button" onClick={() => createUser.mutate()} className="sp-btn sp-btn-primary">Create</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AdminMarketData() {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const { data: status, refetch: refetchStatus } = useQuery<any>({
    queryKey: ['admin-mkt-status'],
    queryFn: () => apiFetch('/api/admin/market-data/status'),
  });
  const { data: symbolsData } = useQuery<any>({
    queryKey: ['admin-mkt-symbols', search, page],
    queryFn: () => apiFetch(`/api/admin/market-data/symbols?page=${page}&limit=20${search ? `&search=${encodeURIComponent(search)}` : ''}`),
  });

  const refreshData = useMutation({
    mutationFn: () => apiFetch('/api/admin/market-data/refresh', { method: 'POST' }),
    onSuccess: (res: any) => {
      refetchStatus();
      showToast(res?.message || 'Market data verification logged', 'success');
    },
    onError: (err: any) => showToast(err?.detail || 'Refresh failed', 'error'),
  });

  const recalcBreadth = useMutation({
    mutationFn: () => apiFetch('/api/breadth/recalculate?universe=all', { method: 'POST' }),
    onSuccess: (res: any) => showToast(res?.message || 'Breadth recalculation queued', 'success'),
    onError: (err: any) => showToast(err?.detail || 'Recalculation failed', 'error'),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono-num">
          <span className="text-[var(--text-muted)] mr-1">Recent dates:</span>
          {(status?.recent_trading_dates || []).map((d: string) => (
            <span key={d} className="px-2 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
              {d}
            </span>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => recalcBreadth.mutate()} disabled={recalcBreadth.isPending} className="sp-btn sp-btn-secondary h-8 text-xs">
            <Zap className="w-3.5 h-3.5" />
            Recalculate Breadth
          </button>
          <button type="button" onClick={() => refreshData.mutate()} disabled={refreshData.isPending} className="sp-btn sp-btn-primary h-8 text-xs">
            <RefreshCw className={`w-3.5 h-3.5 ${refreshData.isPending ? 'animate-spin' : ''}`} />
            Verify Sync
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi title="OHLC Tickers" value={status?.ohlc_data?.symbols ?? 0} sub={`Latest: ${status?.ohlc_data?.latest_date || '—'}`} />
        <Kpi title="OHLC Rows" value={Number(status?.ohlc_data?.total_rows || 0).toLocaleString()} sub={`Delivery: ${status?.ohlc_data?.delivery_coverage_pct ?? 0}%`} />
        <Kpi title="Signal Symbols" value={status?.historical_signals?.symbols ?? 0} sub={`Latest: ${status?.historical_signals?.latest_date || '—'}`} />
        <Kpi title="Stale Symbols" value={status?.stale_symbols_count ?? 0} sub={status?.sync_status || '—'} />
      </div>

      {(status?.stale_samples || []).length > 0 && (
        <div className="sp-card overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] text-xs font-semibold flex items-center justify-between">
            <span>Stale Ticker Samples (Behind Latest Date)</span>
            <span className="font-mono-num text-[var(--text-muted)]">{status.stale_samples.length} shown</span>
          </div>
          <div className="overflow-x-auto max-h-56">
            <table className="w-full border-collapse text-xs">
              <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] text-[11px] uppercase">
                <tr className="border-b border-[var(--border-hairline)]">
                  <th className="text-left px-3 py-2">Ticker</th>
                  <th className="text-left px-3 py-2">Last Seen</th>
                  <th className="text-right px-3 py-2">Rows</th>
                </tr>
              </thead>
              <tbody>
                {status.stale_samples.map((st: any) => (
                  <tr key={st.ticker} className="border-b border-[var(--border-hairline)]">
                    <td className="px-3 py-1.5 font-mono-num font-semibold">{st.ticker}</td>
                    <td className="px-3 py-1.5 font-mono-num text-[var(--warn-color)]">{fmtDate(st.last_seen)}</td>
                    <td className="px-3 py-1.5 text-right font-mono-num">{st.rows}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="sp-card overflow-hidden">
        <div className="p-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Filter ticker..."
            className="sp-input w-56"
          />
          <div className="flex items-center gap-2 text-xs font-mono-num">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="sp-btn sp-btn-secondary h-7 px-2">Prev</button>
            <span>Page {page} / {symbolsData?.total_pages ?? 1}</span>
            <button type="button" disabled={page >= (symbolsData?.total_pages ?? 1)} onClick={() => setPage((p) => p + 1)} className="sp-btn sp-btn-secondary h-7 px-2">Next</button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] text-[11px] uppercase">
              <tr className="border-b border-[var(--border-hairline)]">
                <th className="text-left px-3 py-2">Ticker</th>
                <th className="text-left px-3 py-2">First Date</th>
                <th className="text-left px-3 py-2">Last Date</th>
                <th className="text-right px-3 py-2">Rows</th>
                <th className="text-right px-3 py-2">Delivery Rows</th>
              </tr>
            </thead>
            <tbody>
              {(symbolsData?.symbols || []).map((s: any) => (
                <tr key={s.ticker} className="border-b border-[var(--border-hairline)]">
                  <td className="px-3 py-2 font-mono-num font-semibold">{s.ticker}</td>
                  <td className="px-3 py-2 font-mono-num">{fmtDate(s.first_date)}</td>
                  <td className="px-3 py-2 font-mono-num">{fmtDate(s.last_date)}</td>
                  <td className="px-3 py-2 text-right font-mono-num">{s.rows_count}</td>
                  <td className="px-3 py-2 text-right font-mono-num">{s.delivery_rows}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function AdminScanners() {
  const qc = useQueryClient();
  const { showToast } = useToast();
  const { data: scanners = [] } = useQuery<any[]>({
    queryKey: ['admin-scanners'],
    queryFn: () => apiFetch('/api/admin/scanners'),
  });
  const toggle = useMutation({
    mutationFn: ({ id, is_enabled }: { id: string; is_enabled: boolean }) =>
      apiFetch(`/api/admin/scanners/${encodeURIComponent(id)}/toggle`, {
        method: 'PATCH',
        body: JSON.stringify({ is_enabled }),
      }),
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ['admin-scanners'] });
      showToast(res?.message || 'Scanner updated', 'success');
    },
  });

  return (
    <div className="sp-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] text-[11px] uppercase">
            <tr className="border-b border-[var(--border-hairline)]">
              <th className="text-left px-3 py-2.5">Scanner</th>
              <th className="text-left px-3 py-2.5">Category</th>
              <th className="text-right px-3 py-2.5">Win %</th>
              <th className="text-right px-3 py-2.5">Avg Ret</th>
              <th className="text-right px-3 py-2.5">PF</th>
              <th className="text-right px-3 py-2.5">Max DD</th>
              <th className="text-right px-3 py-2.5">5D / 20D</th>
              <th className="text-left px-3 py-2.5">Status</th>
              <th className="text-right px-3 py-2.5">Action</th>
            </tr>
          </thead>
          <tbody>
            {scanners.map((sc) => (
              <tr key={sc.id} className="border-b border-[var(--border-hairline)]">
                <td className="px-3 py-2.5">
                  <div className="font-semibold">{sc.name}</div>
                  <div className="text-[11px] text-[var(--text-muted)]">{sc.description}</div>
                </td>
                <td className="px-3 py-2.5 text-[var(--text-secondary)]">{sc.category}</td>
                <td className="px-3 py-2.5 text-right font-mono-num">{Number(sc.win_rate || 0).toFixed(1)}%</td>
                <td className="px-3 py-2.5 text-right font-mono-num">{Number(sc.avg_return || 0).toFixed(2)}%</td>
                <td className="px-3 py-2.5 text-right font-mono-num">{Number(sc.profit_factor || 0).toFixed(2)}</td>
                <td className="px-3 py-2.5 text-right font-mono-num text-[var(--neg-color)]">{Number(sc.max_drawdown || 0).toFixed(1)}%</td>
                <td className="px-3 py-2.5 text-right font-mono-num">
                  {Number(sc.return_5d || 0).toFixed(1)}% / {Number(sc.return_20d || 0).toFixed(1)}%
                </td>
                <td className="px-3 py-2.5">
                  <span
                    className="px-2 py-0.5 rounded text-[11px] font-semibold"
                    style={{
                      background: sc.is_enabled ? 'var(--pos-bg)' : 'var(--neg-bg)',
                      color: sc.is_enabled ? 'var(--pos-color)' : 'var(--neg-color)',
                    }}
                  >
                    {sc.is_enabled ? 'Enabled' : 'Disabled'}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => toggle.mutate({ id: sc.id, is_enabled: !sc.is_enabled })}
                    className="sp-btn sp-btn-secondary h-7 text-xs"
                  >
                    {sc.is_enabled ? 'Disable' : 'Enable'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AdminMonitoring() {
  const qc = useQueryClient();
  const { showToast } = useToast();
  const { data, refetch } = useQuery<any>({
    queryKey: ['admin-monitoring'],
    queryFn: () => apiFetch('/api/admin/monitoring/health'),
  });
  const flushCache = useMutation({
    mutationFn: () => apiFetch('/api/admin/monitoring/cache/flush', { method: 'POST' }),
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ['admin-monitoring'] });
      showToast(res?.message || 'Cache flushed', 'success');
    },
  });

  const apiTel = data?.api_telemetry || {};
  const cacheStats = data?.cache || {};

  return (
    <div className="space-y-4">
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => refetch()} className="sp-btn sp-btn-secondary text-xs">
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
        <button type="button" onClick={() => flushCache.mutate()} className="sp-btn sp-btn-danger text-xs">
          Flush Server Cache
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi title="Python Runtime" value={data?.server?.python_version || '—'} sub={`OS: ${data?.server?.os || '—'} · Process ${data?.server?.process_ram_mb ?? 0} MB`} />
        <Kpi title="System RAM" value={`${data?.server?.system_ram_gb ?? 0} GB`} sub={`${data?.server?.system_ram_percent ?? 0}% used`} />
        <Kpi title="API Latency (Avg / P95)" value={`${apiTel.avg_latency_ms ?? 0} / ${apiTel.p95_latency_ms ?? 0} ms`} sub={`${apiTel.total_requests ?? 0} reqs · ${apiTel.errors_4xx ?? 0} 4xx · ${apiTel.errors_5xx ?? 0} 5xx`} />
        <Kpi title="Cache Hit Rate" value={`${cacheStats.hit_rate_pct ?? 0}%`} sub={`${cacheStats.keys ?? 0} keys · ${cacheStats.hits ?? 0} hits / ${cacheStats.misses ?? 0} misses`} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="sp-card overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] text-xs font-semibold">
            Database Table Footprint
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] text-[11px] uppercase">
                <tr className="border-b border-[var(--border-hairline)]">
                  <th className="text-left px-3 py-2">Table</th>
                  <th className="text-right px-3 py-2">Rows</th>
                  <th className="text-right px-3 py-2">Size (MB)</th>
                </tr>
              </thead>
              <tbody>
                {(data?.database?.tables || []).map((t: any) => {
                  const tableName = t.name ?? t.table_name ?? '—';
                  const tableRows = t.rows ?? t.table_rows ?? 0;
                  return (
                    <tr key={tableName} className="border-b border-[var(--border-hairline)]">
                      <td className="px-3 py-2 font-mono-num font-semibold">{tableName}</td>
                      <td className="px-3 py-2 text-right font-mono-num">{Number(tableRows).toLocaleString()}</td>
                      <td className="px-3 py-2 text-right font-mono-num">{t.size_mb} MB</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="sp-card overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] text-xs font-semibold">
            Recent Security Events
          </div>
          <div className="overflow-x-auto max-h-72">
            <table className="w-full border-collapse text-xs">
              <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] text-[11px] uppercase">
                <tr className="border-b border-[var(--border-hairline)]">
                  <th className="text-left px-3 py-2">Event</th>
                  <th className="text-left px-3 py-2">Severity</th>
                  <th className="text-left px-3 py-2">Email / IP</th>
                  <th className="text-left px-3 py-2">Time</th>
                </tr>
              </thead>
              <tbody>
                {(data?.recent_security_events || []).length === 0 ? (
                  <tr><td colSpan={4} className="text-center py-6 text-[var(--text-muted)]">No security events recorded.</td></tr>
                ) : (data?.recent_security_events || []).map((ev: any) => (
                  <tr key={ev.id} className="border-b border-[var(--border-hairline)]">
                    <td className="px-3 py-2 font-mono-num font-semibold">{ev.event_type}</td>
                    <td className="px-3 py-2 capitalize">{ev.severity}</td>
                    <td className="px-3 py-2 text-[11px]">{ev.email || '—'} {ev.ip_address ? `(${ev.ip_address})` : ''}</td>
                    <td className="px-3 py-2 font-mono-num text-[var(--text-muted)]">{ev.created_at}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="sp-card overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] text-xs font-semibold">
          Background Jobs History
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] text-[11px] uppercase">
              <tr className="border-b border-[var(--border-hairline)]">
                <th className="text-left px-3 py-2">Job</th>
                <th className="text-left px-3 py-2">Status</th>
                <th className="text-right px-3 py-2">Records</th>
                <th className="text-right px-3 py-2">Duration</th>
                <th className="text-left px-3 py-2">Started</th>
              </tr>
            </thead>
            <tbody>
              {(data?.background_jobs || []).length === 0 ? (
                <tr><td colSpan={5} className="text-center py-6 text-[var(--text-muted)]">No background jobs logged yet.</td></tr>
              ) : (data?.background_jobs || []).map((j: any) => (
                <tr key={j.id} className="border-b border-[var(--border-hairline)]">
                  <td className="px-3 py-2 font-semibold">{j.name}</td>
                  <td className="px-3 py-2 font-mono-num uppercase text-[11px]">{j.status}</td>
                  <td className="px-3 py-2 text-right font-mono-num">{Number(j.records_processed || 0).toLocaleString()}</td>
                  <td className="px-3 py-2 text-right font-mono-num">{j.duration_sec != null ? `${j.duration_sec}s` : '—'}</td>
                  <td className="px-3 py-2 font-mono-num text-[var(--text-muted)]">{j.started_at || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function AdminAuditLogs() {
  const [actionFilter, setActionFilter] = useState('');
  const [page, setPage] = useState(1);
  const { data } = useQuery<any>({
    queryKey: ['admin-audit', actionFilter, page],
    queryFn: () =>
      apiFetch(`/api/admin/security/audit-logs?page=${page}&limit=25${actionFilter ? `&action=${encodeURIComponent(actionFilter)}` : ''}`),
  });

  const logs = data?.logs || [];

  return (
    <div className="space-y-3">
      <div className="sp-card p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <select
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            className="sp-select text-xs"
          >
            <option value="">All Actions</option>
            <option value="USER_APPROVE">USER_APPROVE</option>
            <option value="USER_REJECT">USER_REJECT</option>
            <option value="USER_ROLE_CHANGE">USER_ROLE_CHANGE</option>
            <option value="USER_ACTIVATE">USER_ACTIVATE</option>
            <option value="USER_DEACTIVATE">USER_DEACTIVATE</option>
            <option value="SESSIONS_REVOKE">SESSIONS_REVOKE</option>
            <option value="SCANNER_TOGGLE">SCANNER_TOGGLE</option>
            <option value="SETTING_UPDATE">SETTING_UPDATE</option>
            <option value="CACHE_FLUSH_ALL">CACHE_FLUSH_ALL</option>
          </select>
        </div>
        <button
          type="button"
          disabled={!logs.length}
          onClick={() =>
            exportRowsToCSV(
              'admin_audit_logs.csv',
              ['Time', 'Admin', 'Action', 'Target', 'IP'],
              logs.map((l: any) => [l.created_at, l.admin_email, l.action, `${l.target_type}:${l.target_id}`, l.ip_address || ''])
            )
          }
          className="sp-btn sp-btn-secondary h-8 text-xs"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV
        </button>
      </div>

      <div className="sp-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] text-[11px] uppercase">
              <tr className="border-b border-[var(--border-hairline)]">
                <th className="text-left px-3 py-2.5">Time</th>
                <th className="text-left px-3 py-2.5">Admin</th>
                <th className="text-left px-3 py-2.5">Action</th>
                <th className="text-left px-3 py-2.5">Target</th>
                <th className="text-left px-3 py-2.5">IP</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l: any) => (
                <tr key={l.id} className="border-b border-[var(--border-hairline)]">
                  <td className="px-3 py-2 font-mono-num text-[var(--text-muted)]">{l.created_at}</td>
                  <td className="px-3 py-2">{l.admin_email}</td>
                  <td className="px-3 py-2 font-mono-num font-semibold">{l.action}</td>
                  <td className="px-3 py-2 font-mono-num">{l.target_type}:{l.target_id}</td>
                  <td className="px-3 py-2 font-mono-num text-[var(--text-muted)]">{l.ip_address || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {(data?.total_pages ?? 1) > 1 && (
          <div className="px-3 py-2 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs font-mono-num">
            <span className="text-[var(--text-muted)]">{data?.total_count ?? 0} total entries</span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="sp-btn sp-btn-secondary h-7 px-2">Prev</button>
              <span>Page {page} / {data?.total_pages ?? 1}</span>
              <button type="button" disabled={page >= (data?.total_pages ?? 1)} onClick={() => setPage((p) => p + 1)} className="sp-btn sp-btn-secondary h-7 px-2">Next</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function AdminSettings() {
  const qc = useQueryClient();
  const { showToast } = useToast();
  const { data: grouped = {} } = useQuery<Record<string, any[]>>({
    queryKey: ['admin-settings'],
    queryFn: () => apiFetch('/api/admin/settings'),
  });
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: ({ key, value }: { key: string; value: string }) =>
      apiFetch('/api/admin/settings', { method: 'PATCH', body: JSON.stringify({ key, value }) }),
    onSuccess: (res: any) => {
      qc.invalidateQueries({ queryKey: ['admin-settings'] });
      showToast(res?.message || 'Setting updated', 'success');
    },
  });

  return (
    <div className="space-y-4">
      {Object.entries(grouped).map(([category, items]) => (
        <div key={category} className="sp-card p-4 space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">{category}</div>
          <div className="divide-y divide-[var(--border-hairline)]">
            {items.map((s) => {
              const val = drafts[s.key] ?? s.value;
              return (
                <div key={s.key} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-mono-num font-semibold">{s.key}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{s.description}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={val}
                      onChange={(e) => setDrafts({ ...drafts, [s.key]: e.target.value })}
                      className="sp-input w-48 font-mono-num text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => save.mutate({ key: s.key, value: val })}
                      className="sp-btn sp-btn-primary h-8 text-xs"
                    >
                      Save
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function Kpi({ title, value, sub }: { title: string; value: string | number; sub: string }) {
  return (
    <div className="sp-card p-3.5">
      <div className="text-xs text-[var(--text-muted)]">{title}</div>
      <div className="text-xl font-bold font-mono-num text-[var(--text-primary)] mt-1">{value}</div>
      <div className="text-[11px] text-[var(--text-faint)] mt-0.5">{sub}</div>
    </div>
  );
}
