import React, { useState, useEffect } from 'react';
import { ShieldCheck, Check, X, Mail, Phone, Clock, RefreshCw } from 'lucide-react';
import { api } from '../../api';

export default function AdminApprovalsModal({ isOpen, onClose, onActionCompleted }) {
  const [organizations, setOrganizations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState(null);

  useEffect(() => {
    if (isOpen) {
      loadOrganizations();
    }
  }, [isOpen]);

  async function loadOrganizations() {
    setLoading(true);
    try {
      const res = await api.getOrganizations();
      if (res.success) {
        setOrganizations(res.data);
      }
    } catch (err) {
      console.error('Failed to load organizations:', err);
    } finally {
      setLoading(false);
    }
  }

  async function handleApprove(org) {
    if (!org.approvalToken) {
      alert('Approval token missing for this organization.');
      return;
    }
    setActionLoadingId(org.orgId);
    try {
      const res = await api.approveOrg(org.approvalToken);
      if (res.success) {
        await loadOrganizations();
        if (onActionCompleted) onActionCompleted();
      }
    } catch (err) {
      alert('Approval failed: ' + err.message);
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleReject(org) {
    if (!confirm(`Are you sure you want to reject registration for ${org.orgName}?`)) return;
    setActionLoadingId(org.orgId);
    try {
      const res = await api.rejectOrg(org.approvalToken, 'Rejected by administrator');
      if (res.success) {
        await loadOrganizations();
        if (onActionCompleted) onActionCompleted();
      }
    } catch (err) {
      alert('Rejection failed: ' + err.message);
    } finally {
      setActionLoadingId(null);
    }
  }

  if (!isOpen) return null;

  return (
    <div className="modal-overlay" style={{ zIndex: 1060 }}>
      <div className="modal-container" style={{ maxWidth: '720px' }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                backgroundColor: 'rgba(59, 130, 246, 0.1)',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ShieldCheck size={20} />
            </div>
            <div>
              <h2 className="modal-title" style={{ fontSize: '1.2rem', margin: 0 }}>
                Admin Approvals Portal
              </h2>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0 }}>
                Notification target: <strong>contact@wolkensafe.com</strong>
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button className="btn btn-icon btn-secondary" onClick={loadOrganizations} title="Refresh List">
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            </button>
            <button className="btn btn-icon btn-secondary" onClick={onClose}>
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ maxHeight: '65vh', overflowY: 'auto', padding: '16px 24px' }}>
          {organizations.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-muted)' }}>
              <Clock size={36} style={{ margin: '0 auto 12px', opacity: 0.5 }} />
              <p style={{ margin: 0, fontWeight: 500 }}>No organization registrations yet.</p>
              <span style={{ fontSize: '0.8rem' }}>When a new organization registers, it will appear here.</span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {organizations.map((org) => {
                const isPending = org.status === 'PENDING_APPROVAL';
                const isApproved = org.status === 'APPROVED';

                return (
                  <div
                    key={org.orgId}
                    style={{
                      border: '1px solid var(--border-light)',
                      borderRadius: '10px',
                      padding: '16px',
                      backgroundColor: isPending ? '#fffdf7' : 'var(--bg-surface)',
                      boxShadow: 'var(--shadow-sm)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--text-main)' }}>
                            {org.orgName}
                          </span>
                          <span
                            style={{
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: '999px',
                              backgroundColor: isApproved
                                ? '#dcfce7'
                                : isPending
                                ? '#fef3c7'
                                : '#fee2e2',
                              color: isApproved
                                ? '#15803d'
                                : isPending
                                ? '#b45309'
                                : '#b91c1c',
                            }}
                          >
                            {org.status}
                          </span>
                        </div>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>ID: {org.orgId}</span>
                      </div>

                      {/* Action buttons if Pending */}
                      {isPending && (
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={actionLoadingId === org.orgId}
                            onClick={() => handleReject(org)}
                            style={{
                              padding: '6px 12px',
                              fontSize: '0.8rem',
                              color: '#b91c1c',
                              borderColor: '#fca5a5',
                            }}
                          >
                            <X size={14} /> Reject
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={actionLoadingId === org.orgId}
                            onClick={() => handleApprove(org)}
                            style={{
                              padding: '6px 14px',
                              fontSize: '0.8rem',
                              backgroundColor: '#10b981',
                              borderColor: '#10b981',
                            }}
                          >
                            <Check size={14} /> {actionLoadingId === org.orgId ? 'Approving...' : 'Approve'}
                          </button>
                        </div>
                      )}

                      {isApproved && (
                        <div style={{ fontSize: '0.8rem', color: '#15803d', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <Check size={16} /> Ready (admin123)
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '8px', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Mail size={14} color="var(--text-muted)" />
                        <span>{org.email}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Phone size={14} color="var(--text-muted)" />
                        <span>{org.phone}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Clock size={14} color="var(--text-muted)" />
                        <span>{new Date(org.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
