import React, { useState, useEffect, useId } from 'react';
import { KeyRound, AlertCircle, X, Eye, EyeOff } from 'lucide-react';
import { api } from '../../api';

export default function ChangePasswordModal({ isOpen, user, onSuccess, onClose }) {
  const isMember = Boolean(user?.memberId || user?.employeeId || (user?.role && user?.role !== 'owner'));
  const defaultTempPwd = isMember ? 'member123' : 'admin123';

  const [currentPassword, setCurrentPassword] = useState(defaultTempPwd);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const titleId = useId();
  const currentId = useId();
  const newId = useId();
  const confirmId = useId();

  useEffect(() => {
    if (isOpen) {
      setCurrentPassword(defaultTempPwd);
      setNewPassword('');
      setConfirmPassword('');
      setShowPasswords(false);
      setError('');
    }
  }, [isOpen, defaultTempPwd]);

  useEffect(() => {
    if (!isOpen) return;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && onClose) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!newPassword || newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }

    if (newPassword === 'admin123' || newPassword === 'member123') {
      setError('Please choose a different password than the default.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const targetUserId =
        user?.memberId ||
        user?.employeeId ||
        user?.email ||
        user?.userId ||
        user?.phone ||
        user?.username ||
        user?.name ||
        user?.id ||
        localStorage.getItem('billdesk_org_id') ||
        '';

      const res = await api.changePassword({
        userId: targetUserId,
        currentPassword,
        newPassword,
        confirmPassword,
      });

      if (res.success) {
        onSuccess();
      }
    } catch (err) {
      setError(err.message || 'Failed to update password');
    } finally {
      setLoading(false);
    }
  }

  const inputType = showPasswords ? 'text' : 'password';

  return (
    <div
      className="modal-overlay"
      style={{ zIndex: 1050 }}
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) {
          onClose();
        }
      }}
    >
      <div
        className="modal-content"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={{ maxWidth: '420px' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header" style={{ padding: '1.1rem 1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '8px',
                backgroundColor: 'rgba(79, 70, 229, 0.1)',
                color: 'var(--color-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <KeyRound size={18} aria-hidden="true" />
            </div>
            <h2 id={titleId} className="modal-title" style={{ fontSize: '1.1rem', margin: 0 }}>
              Change Password
            </h2>
          </div>

          {onClose && (
            <button
              type="button"
              className="btn btn-icon btn-secondary"
              onClick={onClose}
              aria-label="Close modal"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <div className="modal-body" style={{ padding: '1.25rem' }}>
          {error && (
            <div
              role="alert"
              aria-live="polite"
              style={{
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#b91c1c',
                borderRadius: '8px',
                padding: '10px 12px',
                fontSize: '0.825rem',
                marginBottom: '16px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <AlertCircle size={16} style={{ flexShrink: 0 }} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label htmlFor={currentId} className="form-label" style={{ fontWeight: 600 }}>
                Current password
              </label>
              <input
                id={currentId}
                name="currentPassword"
                type={inputType}
                autoComplete="current-password"
                className="form-input"
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  if (error) setError('');
                }}
                required
              />
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label htmlFor={newId} className="form-label" style={{ fontWeight: 600 }}>
                  New password
                </label>
                <button
                  type="button"
                  onClick={() => setShowPasswords((v) => !v)}
                  aria-pressed={showPasswords}
                  aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: '2px 4px',
                    cursor: 'pointer',
                    color: 'var(--text-muted)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '0.75rem',
                    fontWeight: 500,
                  }}
                >
                  {showPasswords ? <EyeOff size={14} /> : <Eye size={14} />}
                  <span>{showPasswords ? 'Hide' : 'Show'}</span>
                </button>
              </div>
              <input
                id={newId}
                name="newPassword"
                type={inputType}
                autoComplete="new-password"
                className="form-input"
                placeholder="At least 6 characters"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (error) setError('');
                }}
                required
                minLength={6}
                autoFocus
              />
            </div>

            <div>
              <label htmlFor={confirmId} className="form-label" style={{ fontWeight: 600 }}>
                Confirm password
              </label>
              <input
                id={confirmId}
                name="confirmPassword"
                type={inputType}
                autoComplete="new-password"
                className="form-input"
                placeholder="Re-enter new password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError('');
                }}
                required
                minLength={6}
              />
            </div>

            <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
              {onClose && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={onClose}
                  style={{ flex: 1, justifyContent: 'center' }}
                >
                  Skip
                </button>
              )}
              <button
                type="submit"
                className="btn btn-primary"
                disabled={loading}
                style={{ flex: 2, justifyContent: 'center' }}
              >
                {loading ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
