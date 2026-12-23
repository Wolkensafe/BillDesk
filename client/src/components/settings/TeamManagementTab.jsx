import React, { useState, useEffect } from 'react';
import {
  Users,
  UserPlus,
  Trash2,
  Edit2,
  CheckCircle2,
  AlertCircle,
  Shield,
  KeyRound,
  Mail,
  Phone,
} from 'lucide-react';
import Modal from '../common/Modal';
import { api } from '../../api';
import { MODULE_REGISTRY } from '../../config/moduleRegistry';

export default function TeamManagementTab({ onManageRoles }) {
  const [members, setMembers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Add / Edit Member Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('add'); // 'add' | 'edit'
  const [editingMemberId, setEditingMemberId] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    employeeId: '',
    email: '',
    phone: '',
    roleId: '',
    password: '',
    status: 'ACTIVE',
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    setErrorMsg('');
    try {
      const [membersRes, rolesRes] = await Promise.all([
        api.getTeamMembers(),
        api.getRoles(),
      ]);
      setMembers(membersRes.data || []);
      setRoles(rolesRes.data || []);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load team data.');
    } finally {
      setLoading(false);
    }
  }

  function handleOpenAdd() {
    setModalMode('add');
    setEditingMemberId(null);
    setFormData({
      name: '',
      employeeId: '',
      email: '',
      phone: '',
      roleId: roles.find((r) => r.name !== 'owner')?.roleId || '',
      password: '',
      status: 'ACTIVE',
    });
    setFormError('');
    setIsModalOpen(true);
  }

  function handleOpenEdit(member) {
    setModalMode('edit');
    setEditingMemberId(member.memberId);
    setFormData({
      name: member.name,
      employeeId: member.employeeId || '',
      email: member.email || '',
      phone: member.phone || '',
      roleId: member.roleId,
      password: '',
      status: member.status || 'ACTIVE',
    });
    setFormError('');
    setIsModalOpen(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);

    try {
      if (modalMode === 'add') {
        await api.addTeamMember({
          name: formData.name,
          employeeId: formData.employeeId,
          email: formData.email,
          phone: formData.phone,
          roleId: formData.roleId,
          password: formData.password || 'member123',
        });
        setSuccessMsg(`Team member "${formData.name}" (ID: ${formData.employeeId}) added successfully!`);
      } else {
        await api.updateTeamMember(editingMemberId, {
          name: formData.name,
          employeeId: formData.employeeId,
          email: formData.email,
          phone: formData.phone,
          roleId: formData.roleId,
          status: formData.status,
          ...(formData.password ? { password: formData.password } : {}),
        });
        setSuccessMsg(`Member updated successfully!`);
      }

      setIsModalOpen(false);
      await loadData();
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err) {
      setFormError(err.message || 'Action failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRemove(member) {
    const identifier = member.employeeId ? `Employee ID: ${member.employeeId}` : (member.email || 'this member');
    if (!window.confirm(`Are you sure you want to delete team member "${member.name}" (${identifier})? This action cannot be undone.`)) {
      return;
    }

    try {
      await api.removeTeamMember(member.memberId);
      setSuccessMsg(`Team member "${member.name}" was deleted successfully.`);
      await loadData();
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to delete member.');
    }
  }

  // Filter out the owner role from assignment options (only 1 owner per org)
  const assignableRoles = roles.filter((r) => r.name !== 'owner');

  return (
    <div>
      {/* Action Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Users size={20} color="var(--color-primary)" /> Team Members
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '2px' }}>
            Invite colleagues, assign role-based permissions, and manage access to your organization.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={handleOpenAdd}
        >
          <UserPlus size={16} /> Add Team Member
        </button>
      </div>

      {successMsg && (
        <div className="banner" style={{ background: '#ecfdf5', borderColor: '#a7f3d0', color: '#065f46', marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle2 size={18} />
            <span>{successMsg}</span>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="banner banner-warning" style={{ marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertCircle size={18} />
            <span>{errorMsg}</span>
          </div>
        </div>
      )}

      {/* Members Table */}
      <div className="table-container card" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <th>Member Name</th>
              <th>Employee ID</th>
              <th>Assigned Role</th>
              <th>Email Address</th>
              <th>Phone</th>
              <th>Status</th>
              <th>Joined Date</th>
              <th style={{ textAlign: 'center' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="8" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  Loading team members...
                </td>
              </tr>
            ) : members.length === 0 ? (
              <tr>
                <td colSpan="8" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  No team members added yet. Click "Add Team Member" to invite your first colleague!
                </td>
              </tr>
            ) : (
              members.map((m) => (
                <tr key={m.memberId}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{m.name}</div>
                  </td>
                  <td>
                    <span
                      style={{
                        fontFamily: 'monospace',
                        fontWeight: 700,
                        fontSize: '0.825rem',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        backgroundColor: '#f1f5f9',
                        color: '#0f172a',
                        border: '1px solid #cbd5e1',
                        display: 'inline-block',
                      }}
                    >
                      {m.employeeId || '—'}
                    </span>
                  </td>
                  <td>
                    <span className="badge badge-info" style={{ textTransform: 'capitalize' }}>
                      <Shield size={11} style={{ marginRight: '4px' }} />
                      {m.roleName || 'Member'}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{m.email || '—'}</div>
                  </td>
                  <td>
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{m.phone || '—'}</div>
                  </td>
                  <td>
                    <span className={m.status === 'ACTIVE' ? 'badge badge-paid' : 'badge badge-cancelled'}>
                      {m.status}
                    </span>
                  </td>
                  <td style={{ fontSize: '0.85rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {m.createdAt ? m.createdAt.split('T')[0] : '—'}
                  </td>
                  <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'inline-flex', gap: '8px' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleOpenEdit(m)}
                        title="Edit Member"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                      >
                        <Edit2 size={13} />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleRemove(m)}
                        title="Delete Member"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          color: '#dc2626',
                          borderColor: '#fca5a5',
                          backgroundColor: '#fef2f2',
                        }}
                      >
                        <Trash2 size={13} />
                        <span>Delete</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Member Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={modalMode === 'add' ? 'Add New Team Member' : 'Edit Team Member'}
        footer={
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
            {modalMode === 'edit' ? (
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  const memberToRemove = members.find((m) => m.memberId === editingMemberId);
                  if (memberToRemove) {
                    setIsModalOpen(false);
                    await handleRemove(memberToRemove);
                  }
                }}
                disabled={submitting}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  color: '#dc2626',
                  borderColor: '#fca5a5',
                  backgroundColor: '#fef2f2',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <Trash2 size={14} />
                <span>Delete Member</span>
              </button>
            ) : (
              <div />
            )}
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setIsModalOpen(false)}
                disabled={submitting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSubmit}
                disabled={submitting}
              >
                {submitting ? 'Saving...' : modalMode === 'add' ? 'Add Member' : 'Save Changes'}
              </button>
            </div>
          </div>
        }
      >
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {formError && (
            <div className="banner banner-warning" style={{ margin: 0, padding: '0.65rem 1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertCircle size={16} />
                <span>{formError}</span>
              </div>
            </div>
          )}

          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Full Name *</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. John Doe"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Employee ID * (Unique)</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. EMP001"
                required
                value={formData.employeeId}
                onChange={(e) => setFormData({ ...formData, employeeId: e.target.value })}
              />
              <span style={{ fontSize: '0.725rem', color: 'var(--text-muted)', marginTop: '3px', display: 'block' }}>
                Unique organization identifier used for team member login.
              </span>
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem' }}>
              <label className="form-label" style={{ marginBottom: 0 }}>Assign Role & Permissions *</label>
              {onManageRoles && (
                <button
                  type="button"
                  onClick={() => {
                    setIsModalOpen(false);
                    onManageRoles();
                  }}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--color-primary)',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  Customize Roles →
                </button>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '8px' }}>
              {assignableRoles.map((r) => {
                const isSelected = formData.roleId === r.roleId;
                const enabledMods = Object.keys(r.permissions || {}).filter(
                  (k) => Array.isArray(r.permissions[k]) && r.permissions[k].length > 0
                ).length;
                return (
                  <button
                    key={r.roleId}
                    type="button"
                    onClick={() => setFormData({ ...formData, roleId: r.roleId })}
                    style={{
                      textAlign: 'left',
                      padding: '0.6rem 0.75rem',
                      borderRadius: '8px',
                      border: `1.5px solid ${isSelected ? 'var(--color-primary)' : '#e2e8f0'}`,
                      background: isSelected ? '#eff6ff' : '#ffffff',
                      cursor: 'pointer',
                      transition: 'all 0.12s ease',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.85rem', textTransform: 'capitalize', color: isSelected ? '#1e40af' : 'var(--text-main)' }}>
                        {r.name}
                      </span>
                      <span style={{ fontSize: '0.7rem', color: isSelected ? '#1d4ed8' : 'var(--text-muted)', fontWeight: 600 }}>
                        {enabledMods} modules
                      </span>
                    </div>
                    {r.description && (
                      <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', marginTop: '3px', lineHeight: 1.3 }}>
                        {r.description}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Live Selected Role Permissions Preview */}
            {(() => {
              const selectedRoleObj = assignableRoles.find((r) => r.roleId === formData.roleId);
              if (!selectedRoleObj) return null;
              const perms = selectedRoleObj.permissions || {};
              const entries = Object.entries(MODULE_REGISTRY).filter(
                ([modKey]) => Array.isArray(perms[modKey]) && perms[modKey].length > 0
              );
              return (
                <div style={{ marginTop: '0.6rem', padding: '0.6rem 0.75rem', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '0.73rem', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                    Granted Permissions ({selectedRoleObj.name})
                  </div>
                  {entries.length === 0 ? (
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>No module permissions enabled for this role.</div>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {entries.map(([modKey, modDef]) => (
                        <span
                          key={modKey}
                          style={{
                            fontSize: '0.73rem',
                            padding: '2px 8px',
                            borderRadius: '999px',
                            background: '#ffffff',
                            border: '1px solid #cbd5e1',
                            color: '#334155',
                          }}
                        >
                          <strong>{modDef.label}:</strong> {perms[modKey].length}/{modDef.actions.length}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {modalMode === 'edit' && (
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Status</label>
              <select
                className="form-select"
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value })}
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="DISABLED">DISABLED</option>
              </select>
            </div>
          )}

          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Email Address (Optional)</label>
              <input
                type="email"
                className="form-input"
                placeholder="colleague@company.com"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Phone Number (Optional)</label>
              <input
                type="text"
                className="form-input"
                placeholder="+91 98765 43210"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
              />
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">
              {modalMode === 'add' ? 'Initial Password' : 'Change Password (leave empty to keep current)'}
            </label>
            <input
              type="password"
              className="form-input"
              placeholder={modalMode === 'add' ? 'Default: member123' : 'Enter new password'}
              value={formData.password}
              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
            />
            {modalMode === 'add' && (
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                If left blank, defaults to <code>member123</code>. The member will be prompted to change it upon first login.
              </span>
            )}
          </div>
        </form>
      </Modal>
    </div>
  );
}
