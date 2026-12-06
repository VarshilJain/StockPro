import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  TrendingUp,
  Check,
  Circle,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  Layers,
  Activity,
  SlidersHorizontal,
  CandlestickChart,
  Bell,
  Heart,
  Radar,
  History,
  Sun,
  Moon,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';

declare global {
  interface Window {
    google?: any;
  }
}

function AuthFrame({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <div
      className="min-h-screen flex flex-col justify-between bg-[var(--bg-canvas)] text-[var(--text-primary)]"
      style={{
        backgroundImage:
          resolvedTheme === 'dark'
            ? 'radial-gradient(900px 420px at 22% 28%, rgba(59,130,246,0.08), transparent 65%)'
            : 'radial-gradient(900px 420px at 22% 28%, rgba(37,99,235,0.06), transparent 65%)',
      }}
    >
      {/* Top Bar */}
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-8 pt-5">
        <div className="sp-card px-4 py-2.5 flex items-center justify-between">
          <Link to="/login" className="inline-flex items-center gap-2.5 no-underline text-[var(--text-primary)]">
            <div
              className="w-8 h-8 rounded-md flex items-center justify-center text-white"
              style={{ background: 'var(--brand-primary)' }}
            >
              <TrendingUp className="w-4 h-4" strokeWidth={2.2} />
            </div>
            <div>
              <div className="font-bold text-sm tracking-tight leading-none">StockPro</div>
              <div className="text-[11px] text-[var(--text-muted)] mt-0.5">NSE Equity Terminal</div>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-md text-[11px] font-mono-num font-semibold bg-[var(--bg-active)] text-[var(--brand-primary)]">
              v2.0
            </span>
            <button
              type="button"
              onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
              className="sp-btn sp-btn-secondary h-8 px-2.5 text-xs"
              title="Toggle theme"
            >
              {resolvedTheme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Split */}
      <main className="w-full max-w-6xl mx-auto px-5 sm:px-8 py-8 flex-1 grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] items-center gap-10 xl:gap-14">
        {/* Left Project Overview */}
        <section className="hidden lg:flex flex-col space-y-6">
          <div className="inline-flex items-center gap-2 w-fit px-3 py-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs text-[var(--text-secondary)] shadow-xs">
            <span className="w-2 h-2 rounded-full bg-[var(--pos-color)]" />
            <span>NSE · India Equity Research</span>
          </div>

          <div className="space-y-3 max-w-xl">
            <h2 className="text-3xl xl:text-[34px] font-bold tracking-tight text-[var(--text-primary)] leading-[1.15] m-0">
              Screen, chart &amp; track{' '}
              <span className="text-[var(--brand-primary)]">NSE equities.</span>
            </h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed m-0">
              Pattern screens, sector heatmaps, market breadth, fundamentals, and alerts in one workspace.
            </p>
          </div>

          {/* 4 Feature Tiles */}
          <div className="grid grid-cols-4 gap-3 max-w-lg">
            {[
              { icon: Layers, label: 'Pattern Screens' },
              { icon: Activity, label: 'Market Breadth' },
              { icon: SlidersHorizontal, label: 'Scan Builder' },
              { icon: CandlestickChart, label: 'Chart Terminal' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="sp-card p-3 flex flex-col items-center text-center gap-2">
                  <div className="w-8 h-8 rounded-md flex items-center justify-center bg-[var(--bg-active)] text-[var(--brand-primary)]">
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="text-[11.5px] font-semibold text-[var(--text-primary)] leading-tight">
                    {item.label}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Clean Candlestick & Trend Vector */}
          <div className="max-w-lg space-y-2.5 pt-1">
            <svg viewBox="0 0 460 96" className="w-full h-24 overflow-visible" aria-hidden="true">
              <defs>
                <linearGradient id="spHeroGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#16a34a" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="#16a34a" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path
                d="M8 78 C 70 72, 130 64, 195 58 C 260 52, 320 42, 385 26 C 415 18, 436 12, 452 8 L 452 94 L 8 94 Z"
                fill="url(#spHeroGrad)"
              />
              <path
                d="M8 78 C 70 72, 130 64, 195 58 C 260 52, 320 42, 385 26 C 415 18, 436 12, 452 8"
                fill="none"
                stroke="#2563eb"
                strokeWidth="2"
              />
              <path
                d="M8 84 C 85 78, 165 71, 245 63 C 325 54, 390 42, 452 28"
                fill="none"
                stroke="#64748b"
                strokeWidth="1.3"
                opacity="0.55"
              />
              {[
                { x: 18, y: 66, h: 12, up: true },
                { x: 38, y: 62, h: 14, up: true },
                { x: 58, y: 65, h: 10, up: false },
                { x: 78, y: 58, h: 15, up: true },
                { x: 98, y: 61, h: 9, up: false },
                { x: 118, y: 56, h: 13, up: true },
                { x: 138, y: 59, h: 10, up: false },
                { x: 158, y: 52, h: 14, up: true },
                { x: 178, y: 49, h: 13, up: true },
                { x: 198, y: 52, h: 9, up: false },
                { x: 218, y: 46, h: 14, up: true },
                { x: 238, y: 48, h: 10, up: false },
                { x: 258, y: 43, h: 13, up: true },
                { x: 278, y: 40, h: 14, up: true },
                { x: 298, y: 43, h: 9, up: false },
                { x: 318, y: 35, h: 15, up: true },
                { x: 338, y: 31, h: 14, up: true },
                { x: 358, y: 34, h: 9, up: false },
                { x: 378, y: 24, h: 16, up: true },
                { x: 398, y: 19, h: 14, up: true },
                { x: 418, y: 15, h: 14, up: true },
                { x: 438, y: 9, h: 16, up: true },
              ].map((c, idx) => (
                <g key={idx}>
                  <line x1={c.x + 2.5} y1={c.y - 4} x2={c.x + 2.5} y2={c.y + c.h + 4} stroke={c.up ? '#16a34a' : '#dc2626'} strokeWidth="1.2" />
                  <rect x={c.x} y={c.y} width="5" height={c.h} rx="1" fill={c.up ? '#16a34a' : '#dc2626'} />
                </g>
              ))}
            </svg>

            <div className="sp-card px-3.5 py-2 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 font-mono-num">
                <span className="font-semibold text-[var(--text-primary)]">NSE TERMINAL</span>
                <span className="inline-flex items-center gap-1.5 text-[var(--pos-color)] font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--pos-color)]" />
                  EOD Synced
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px]">
                <span className="px-2 py-0.5 rounded bg-[var(--bg-active)] text-[var(--brand-primary)] font-medium">
                  Heatmaps
                </span>
                <span className="px-2 py-0.5 rounded bg-[var(--pos-bg)] text-[var(--pos-color)] font-medium">
                  Fundamentals
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Right Auth Card */}
        <div className="w-full max-w-[410px] mx-auto lg:ml-auto lg:mr-0 sp-card p-6 sm:p-7 shadow-md">
          <div className="w-9 h-9 rounded-lg flex items-center justify-center text-white mb-4" style={{ background: 'var(--brand-primary)' }}>
            <TrendingUp className="w-4 h-4" strokeWidth={2.2} />
          </div>
          <div className="mb-5">
            <h1 className="text-lg font-bold tracking-tight text-[var(--text-primary)] m-0">{title}</h1>
            <p className="text-xs text-[var(--text-muted)] mt-1 mb-0">{subtitle}</p>
          </div>
          {children}
        </div>
      </main>

      {/* Bottom Strip */}
      <footer className="w-full max-w-6xl mx-auto px-5 sm:px-8 pb-5 pt-2 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
        <div className="flex flex-wrap items-center gap-5">
          <span className="inline-flex items-center gap-1.5"><Heart className="w-3.5 h-3.5" /> Watchlist</span>
          <span className="inline-flex items-center gap-1.5"><Bell className="w-3.5 h-3.5" /> Price Alerts</span>
          <span className="inline-flex items-center gap-1.5"><Radar className="w-3.5 h-3.5" /> Signal Scanner</span>
          <span className="inline-flex items-center gap-1.5"><History className="w-3.5 h-3.5" /> Stock History</span>
        </div>
        <span className="text-[var(--text-faint)]">© 2026 StockPro Analytics</span>
      </footer>
    </div>
  );
}

export function LoginPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { refreshUser } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotMsg, setForgotMsg] = useState('');
  const [googleClientId, setGoogleClientId] = useState('');
  const googleBtnRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (searchParams.get('reason') === 'session_terminated') {
      setInfo('Your session ended because this account was signed in on another device.');
    }
    apiFetch<{ google_client_id?: string }>('/api/auth/config', { skipAuthRedirect: true })
      .then((cfg) => {
        if (cfg?.google_client_id) setGoogleClientId(cfg.google_client_id);
      })
      .catch(() => {});
  }, [searchParams]);

  useEffect(() => {
    if (!googleClientId || !googleBtnRef.current || !window.google?.accounts?.id) return;
    window.google.accounts.id.initialize({
      client_id: googleClientId,
      callback: async (resp: any) => {
        setError('');
        try {
          const data = await apiFetch<any>('/api/auth/google', {
            method: 'POST',
            body: JSON.stringify({ credential: resp.credential }),
            skipAuthRedirect: true,
          });
          await refreshUser();
          navigate(data?.user?.role === 'admin' ? '/admin' : '/', { replace: true });
        } catch (err: any) {
          setError(err?.detail || 'Google sign-in failed.');
        }
      },
    });
    window.google.accounts.id.renderButton(googleBtnRef.current, {
      theme: 'outline',
      size: 'large',
      width: 344,
    });
  }, [googleClientId, navigate, refreshUser]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const res = await apiFetch<any>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
        skipAuthRedirect: true,
      });
      const me = await refreshUser();
      const role = me?.role || res?.user?.role;
      navigate(role === 'admin' ? '/admin' : '/', { replace: true });
    } catch (err: any) {
      setError(err?.detail || 'Incorrect email or password.');
    } finally {
      setLoading(false);
    }
  };

  const sendForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotMsg('');
    try {
      const r = await apiFetch<{ message?: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: forgotEmail.trim() }),
        skipAuthRedirect: true,
      });
      setForgotMsg(r?.message || 'If that email exists, a reset link has been sent.');
    } catch (err: any) {
      setForgotMsg(err?.detail || 'Unable to process request.');
    }
  };

  return (
    <AuthFrame title="Sign in to StockPro" subtitle="Access NSE pattern screens, heatmaps, and terminal charts">
      {info && (
        <div
          className="mb-3 px-3 py-2 rounded-md text-xs border flex items-start gap-2"
          style={{ background: 'var(--warn-bg)', color: 'var(--warn-color)', borderColor: 'rgba(217,119,6,0.25)' }}
        >
          <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>{info}</span>
        </div>
      )}
      {error && (
        <div
          className="mb-3 px-3 py-2 rounded-md text-xs border flex items-start gap-2"
          style={{ background: 'var(--neg-bg)', color: 'var(--neg-color)', borderColor: 'rgba(220,38,38,0.25)' }}
        >
          <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!forgotOpen ? (
        <form onSubmit={submit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Email</label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@domain.com"
              className="sp-input w-full"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-[var(--text-secondary)]">Password</label>
              <button
                type="button"
                onClick={() => {
                  setForgotOpen(true);
                  setForgotEmail(email);
                  setForgotMsg('');
                }}
                className="text-[11px] font-medium text-[var(--brand-primary)] hover:underline bg-transparent border-0 p-0 cursor-pointer"
              >
                Forgot password?
              </button>
            </div>
            <div className="relative flex items-center">
              <input
                type={showPwd ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="sp-input w-full pr-9"
              />
              <button
                type="button"
                onClick={() => setShowPwd((v) => !v)}
                className="absolute right-2.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-transparent border-0 p-0.5 cursor-pointer"
                aria-label="Toggle password visibility"
              >
                {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button type="submit" disabled={loading} className="sp-btn sp-btn-primary w-full h-9">
            {loading ? 'Signing in...' : 'Sign in'}
          </button>

          {googleClientId && (
            <div className="pt-2">
              <div className="relative flex items-center justify-center my-3">
                <div className="border-t border-[var(--border-hairline)] w-full" />
                <span className="px-2 text-[11px] text-[var(--text-faint)] bg-[var(--bg-surface)] absolute">or</span>
              </div>
              <div ref={googleBtnRef} className="flex justify-center" />
            </div>
          )}

          <div className="pt-2 text-center text-xs text-[var(--text-muted)]">
            Need an account?{' '}
            <Link to="/register" className="text-[var(--brand-primary)] font-medium no-underline hover:underline">
              Request access
            </Link>
          </div>
        </form>
      ) : (
        <form onSubmit={sendForgot} className="space-y-3.5">
          <div className="text-xs text-[var(--text-secondary)]">
            Enter your account email to receive a password reset link.
          </div>
          <input
            type="email"
            required
            value={forgotEmail}
            onChange={(e) => setForgotEmail(e.target.value)}
            placeholder="you@domain.com"
            className="sp-input w-full"
          />
          {forgotMsg && (
            <div className="text-xs px-3 py-2 rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)]">
              {forgotMsg}
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setForgotOpen(false)}
              className="sp-btn sp-btn-secondary"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
            <button type="submit" className="sp-btn sp-btn-primary">
              Send Reset Link
            </button>
          </div>
        </form>
      )}
    </AuthFrame>
  );
}

export function RegisterPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const hasLen = password.length >= 12;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const matches = password.length > 0 && password === confirm;
  const valid = hasLen && hasLetter && hasDigit && matches;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!valid) {
      setError('Please meet all password requirements.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ message?: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), email: email.trim(), password }),
        skipAuthRedirect: true,
      });
      setSuccess(
        res?.message ||
          'Registration submitted. Your account is pending administrator approval.'
      );
    } catch (err: any) {
      setError(err?.detail || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthFrame
      title="Request StockPro access"
      subtitle="Accounts are reviewed by an administrator (365-day validity once approved)"
    >
      {success ? (
        <div className="space-y-4">
          <div
            className="p-3 rounded-md border text-xs flex items-start gap-2"
            style={{ background: 'var(--pos-bg)', color: 'var(--pos-color)', borderColor: 'rgba(22,163,74,0.25)' }}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{success}</span>
          </div>
          <Link to="/login" className="sp-btn sp-btn-primary w-full no-underline">
            Return to Sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          {error && (
            <div
              className="px-3 py-2 rounded-md text-xs border"
              style={{ background: 'var(--neg-bg)', color: 'var(--neg-color)', borderColor: 'rgba(220,38,38,0.25)' }}
            >
              {error}
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Full name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              className="sp-input w-full"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@domain.com"
              className="sp-input w-full"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 12 chars, letters + numbers"
              className="sp-input w-full"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Confirm password</label>
            <input
              type="password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="sp-input w-full"
            />
          </div>
          <ul className="space-y-1 py-1 list-none m-0 p-0 text-[11.5px]">
            {[
              { ok: hasLen, l: 'At least 12 characters' },
              { ok: hasLetter, l: 'At least one letter' },
              { ok: hasDigit, l: 'At least one number' },
              { ok: matches, l: 'Passwords match' },
            ].map((r) => (
              <li
                key={r.l}
                className="flex items-center gap-1.5"
                style={{ color: r.ok ? 'var(--pos-color)' : 'var(--text-muted)' }}
              >
                {r.ok ? <Check className="w-3 h-3" /> : <Circle className="w-2.5 h-2.5 opacity-60" />}
                {r.l}
              </li>
            ))}
          </ul>
          <button type="submit" disabled={loading || !valid} className="sp-btn sp-btn-primary w-full h-9">
            {loading ? 'Submitting...' : 'Submit Access Request'}
          </button>
          <div className="pt-2 text-center text-xs text-[var(--text-muted)]">
            Already have an account?{' '}
            <Link to="/login" className="text-[var(--brand-primary)] font-medium no-underline hover:underline">
              Sign in
            </Link>
          </div>
        </form>
      )}
    </AuthFrame>
  );
}

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  const valid =
    newPassword.length >= 12 &&
    /[a-zA-Z]/.test(newPassword) &&
    /\d/.test(newPassword) &&
    newPassword === confirm;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!token) {
      setError('Invalid or missing reset token.');
      return;
    }
    setLoading(true);
    try {
      await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, new_password: newPassword }),
        skipAuthRedirect: true,
      });
      setDone(true);
    } catch (err: any) {
      setError(err?.detail || 'Reset link invalid or expired.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthFrame title="Set new password" subtitle="Choose a strong password (minimum 12 characters)">
      {done ? (
        <div className="space-y-4">
          <div
            className="p-3 rounded-md border text-xs"
            style={{ background: 'var(--pos-bg)', color: 'var(--pos-color)', borderColor: 'rgba(22,163,74,0.25)' }}
          >
            Password updated successfully. You can now sign in.
          </div>
          <Link to="/login" className="sp-btn sp-btn-primary w-full no-underline">
            Go to Sign in
          </Link>
        </div>
      ) : !token ? (
        <div className="space-y-4">
          <div
            className="p-3 rounded-md border text-xs"
            style={{ background: 'var(--neg-bg)', color: 'var(--neg-color)', borderColor: 'rgba(220,38,38,0.25)' }}
          >
            Invalid or missing reset token. Request a new reset link from the login page.
          </div>
          <Link to="/login" className="sp-btn sp-btn-primary w-full no-underline">
            Back to Sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          {error && (
            <div
              className="px-3 py-2 rounded-md text-xs border"
              style={{ background: 'var(--neg-bg)', color: 'var(--neg-color)', borderColor: 'rgba(220,38,38,0.25)' }}
            >
              {error}
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">New password</label>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="sp-input w-full"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Confirm password</label>
            <input
              type="password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="sp-input w-full"
            />
          </div>
          <button type="submit" disabled={loading || !valid} className="sp-btn sp-btn-primary w-full h-9">
            {loading ? 'Updating...' : 'Reset Password'}
          </button>
        </form>
      )}
    </AuthFrame>
  );
}
