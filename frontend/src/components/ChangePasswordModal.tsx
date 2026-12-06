import React, { useState } from 'react';
import { KeyRound, Check, Circle, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useToast } from '../contexts/ToastContext';

interface ChangePasswordModalProps {
  open: boolean;
  onClose: () => void;
}

export function ChangePasswordModal({ open, onClose }: ChangePasswordModalProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { showToast } = useToast();

  if (!open) return null;

  const hasLen = newPassword.length >= 12;
  const hasLetter = /[a-zA-Z]/.test(newPassword);
  const hasDigit = /\d/.test(newPassword);
  const matches = newPassword.length > 0 && newPassword === confirmPassword;
  const allValid = hasLen && hasLetter && hasDigit && matches && currentPassword.length > 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!allValid) {
      setError('Please meet all password requirements.');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      showToast('Password updated successfully', 'success');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onClose();
    } catch (err: any) {
      setError(err?.detail || 'Failed to update password.');
    } finally {
      setSubmitting(false);
    }
  };

  const rules = [
    { ok: hasLen, label: 'At least 12 characters' },
    { ok: hasLetter, label: 'Contains at least one letter' },
    { ok: hasDigit, label: 'Contains at least one number' },
    { ok: matches, label: 'Passwords match' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-md rounded-lg border shadow-xl p-5"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-[var(--border-hairline)]">
          <div className="flex items-center gap-2 font-semibold text-sm text-[var(--text-primary)]">
            <KeyRound className="w-4 h-4 text-[var(--brand-primary)]" />
            <span>Change Password</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] bg-transparent border-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div
            className="mb-3 px-3 py-2 rounded-md text-xs font-medium border"
            style={{ background: 'var(--neg-bg)', color: 'var(--neg-color)', borderColor: 'rgba(220,38,38,0.25)' }}
          >
            {error}
          </div>
        )}

        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Current password</label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="sp-input w-full"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">New password</label>
            <input
              type="password"
              required
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="sp-input w-full"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Confirm new password</label>
            <input
              type="password"
              required
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="sp-input w-full"
            />
          </div>

          <ul className="space-y-1.5 py-1 list-none m-0 p-0">
            {rules.map((r) => (
              <li
                key={r.label}
                className="flex items-center gap-2 text-xs"
                style={{ color: r.ok ? 'var(--pos-color)' : 'var(--text-muted)' }}
              >
                {r.ok ? <Check className="w-3.5 h-3.5" /> : <Circle className="w-2.5 h-2.5 opacity-60" />}
                <span>{r.label}</span>
              </li>
            ))}
          </ul>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="sp-btn sp-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={!allValid || submitting} className="sp-btn sp-btn-primary">
              {submitting ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
