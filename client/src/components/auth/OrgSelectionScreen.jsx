import React from 'react';
import { Building2, ArrowRight, ShieldCheck, LogOut } from 'lucide-react';

export default function OrgSelectionScreen({
  organizations = [],
  currentUser,
  onSelectOrg,
  onLogout,
  onCancel,
}) {
  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: '#0f172a',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem 1rem',
      }}
    >
      <div
        style={{
          maxWidth: '560px',
          width: '100%',
          backgroundColor: '#ffffff',
          borderRadius: '16px',
          boxShadow: '0 20px 40px rgba(0,0,0,0.3)',
          overflow: 'hidden',
        }}
      >
        {/* Header Ribbon */}
        <div
          style={{
            backgroundColor: '#0B2F93',
            padding: '24px 28px',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '10px',
                backgroundColor: 'rgba(255,255,255,0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Building2 size={24} color="#ffffff" />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700 }}>BillDesk Workspaces</h1>
              <div style={{ fontSize: '0.8rem', color: '#93c5fd', marginTop: '2px' }}>
                Signed in as {currentUser?.email || currentUser?.username || 'User'}
              </div>
            </div>
          </div>

          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              style={{
                background: 'rgba(255,255,255,0.1)',
                border: 'none',
                color: '#ffffff',
                padding: '6px 12px',
                borderRadius: '8px',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '0.8rem',
                fontWeight: 600,
              }}
              title="Sign out of your account"
            >
              <LogOut size={14} /> Sign Out
            </button>
          )}
        </div>

        {/* Content Body */}
        <div style={{ padding: '28px' }}>
          <div style={{ marginBottom: '20px' }}>
            <h2 style={{ fontSize: '1.15rem', fontWeight: 700, margin: '0 0 6px 0', color: '#0f172a' }}>
              Select an Organization
            </h2>
            <p style={{ fontSize: '0.875rem', color: '#64748b', margin: 0 }}>
              Choose the organization workspace you want to access. You can also switch between them at any time from the top header.
            </p>
          </div>

          {/* Org List */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '24px' }}>
            {organizations.map((org) => {
              const roleDisplay = (org.role || (org.isOwner ? 'owner' : 'member')).toUpperCase();
              const isOwner = org.isOwner || org.role === 'owner';
              const initial = (org.orgName || 'O').charAt(0).toUpperCase();

              return (
                <div
                  key={org.orgId}
                  onClick={() => onSelectOrg(org)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '16px 18px',
                    borderRadius: '12px',
                    border: '1.5px solid #e2e8f0',
                    backgroundColor: '#ffffff',
                    cursor: 'pointer',
                    transition: 'all 0.18s ease-in-out',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = '#0B2F93';
                    e.currentTarget.style.backgroundColor = '#f8fafc';
                    e.currentTarget.style.transform = 'translateY(-1px)';
                    e.currentTarget.style.boxShadow = '0 6px 16px rgba(11, 47, 147, 0.08)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = '#e2e8f0';
                    e.currentTarget.style.backgroundColor = '#ffffff';
                    e.currentTarget.style.transform = 'none';
                    e.currentTarget.style.boxShadow = 'none';
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                    {org.logo ? (
                      <img
                        src={org.logo}
                        alt={org.orgName}
                        style={{
                          width: '44px',
                          height: '44px',
                          borderRadius: '8px',
                          objectFit: 'contain',
                          border: '1px solid #e2e8f0',
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: '44px',
                          height: '44px',
                          borderRadius: '8px',
                          backgroundColor: '#eff6ff',
                          color: '#0B2F93',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 700,
                          fontSize: '1.15rem',
                          border: '1px solid #bfdbfe',
                        }}
                      >
                        {initial}
                      </div>
                    )}

                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.975rem', color: '#1e293b' }}>
                        {org.orgName}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            letterSpacing: '0.04em',
                            padding: '2px 8px',
                            borderRadius: '10px',
                            backgroundColor: isOwner ? '#ecfdf5' : '#eff6ff',
                            color: isOwner ? '#065f46' : '#1e40af',
                            border: `1px solid ${isOwner ? '#a7f3d0' : '#bfdbfe'}`,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <ShieldCheck size={11} /> {roleDisplay}
                        </span>
                        <span style={{ fontSize: '0.75rem', color: '#94a3b8', fontFamily: 'monospace' }}>
                          ID: {org.orgId}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      color: '#0B2F93',
                      fontWeight: 600,
                      fontSize: '0.85rem',
                    }}
                  >
                    <span>Launch</span>
                    <ArrowRight size={16} />
                  </div>
                </div>
              );
            })}
          </div>

          {onCancel && (
            <div style={{ textAlign: 'center' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onCancel}
                style={{ width: '100%', padding: '0.65rem' }}
              >
                Back to Current Workspace
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
