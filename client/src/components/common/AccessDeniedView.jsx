import React from 'react';
import { ShieldAlert, ArrowLeft, Lock } from 'lucide-react';

export default function AccessDeniedView({
  moduleName = 'this section',
  onBackToDashboard,
}) {
  const formattedName = moduleName.charAt(0).toUpperCase() + moduleName.slice(1);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '60vh',
        padding: '2rem 1rem',
        textAlign: 'center',
      }}
    >
      <div
        style={{
          maxWidth: '480px',
          width: '100%',
          backgroundColor: '#ffffff',
          border: '1px solid var(--border-light)',
          borderRadius: 'var(--radius-lg)',
          boxShadow: 'var(--shadow-sm)',
          padding: '2.5rem 2rem',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
        }}
      >
        <div
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '50%',
            backgroundColor: '#fee2e2',
            color: '#dc2626',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '1.25rem',
            border: '1px solid #fecaca',
          }}
        >
          <ShieldAlert size={34} />
        </div>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            backgroundColor: '#f1f5f9',
            color: '#475569',
            padding: '4px 10px',
            borderRadius: '12px',
            fontSize: '0.75rem',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            marginBottom: '0.75rem',
          }}
        >
          <Lock size={12} /> Restricted Module
        </div>

        <h2
          style={{
            fontSize: '1.4rem',
            fontWeight: 700,
            color: 'var(--text-main)',
            margin: '0 0 0.5rem 0',
          }}
        >
          No Access to {formattedName}
        </h2>

        <p
          style={{
            fontSize: '0.9rem',
            color: 'var(--text-secondary)',
            lineHeight: 1.5,
            margin: '0 0 1.75rem 0',
          }}
        >
          Your user role does not have permission to view or manage the{' '}
          <strong>{formattedName}</strong> module. If you require access, please contact your organization administrator.
        </p>

        {onBackToDashboard && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={onBackToDashboard}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '0.65rem 1.25rem',
              fontWeight: 600,
            }}
          >
            <ArrowLeft size={16} /> Go to Accessible Workspace
          </button>
        )}
      </div>
    </div>
  );
}
