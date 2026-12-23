import React, { useState, useEffect } from 'react';
import {
  Users,
  UserPlus,
  Trash2,
  Edit2,
  CheckCircle2,
  AlertCircle,
  Shield,
} from 'lucide-react';
import Modal from '../common/Modal';
import { api } from '../../api';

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

  function getNextEmployeeId(membersList) {
    let maxNum = 0;
    const existingSet = new Set();
    for (const m of membersList || []) {
      const eid = String(m.employeeId || '').trim();
      if (!eid) continue;
      existingSet.add(eid.toLowerCase());
      const match = eid.match(/^EMP(\d+)$/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxNum) maxNum = num;
      }
    }
    let nextNum = Math.max(maxNum + 1, (membersList || []).length + 1);
    let candidate = `EMP${String(nextNum).padStart(3, '0')}`;
    while (existingSet.has(candidate.toLowerCase())) {
      nextNum += 1;
      candidate = `EMP${String(nextNum).padStart(3, '0')}`;
    }
    return candidate;
  }

  function handleOpenAdd() {
    setModalMode('add');
    setEditingMemberId(null);
    setFormData({
      name: '',
      employeeId: getNextEmployeeId(members),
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
        const res = await api.addTeamMember({
          name: formData.name,
          employeeId: formData.employeeId,
          email: formData.email,
          phone: formData.phone,
          roleId: formData.roleId,
          password: formData.password || 'member123',
        });
        const assignedEmpId = res?.data?.employeeId || formData.employeeId;
        setSuccessMsg(`Team member "${formData.name}" (Employee ID: ${assignedEmpId}) added successfully!`);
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
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', gap: '1rem' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
          <Users size={19} color="var(--color-primary)" /> Team Members
        </h2>

        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={handleOpenAdd}
        >
          <UserPlus size={15} /> Add Member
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
              <label className="form-label">Employee ID</label>
              <input
                type="text"
                className="form-input"
                placeholder="Auto (e.g. EMP001)"
                value={formData.employeeId}
                onChange={(e) => setFormData({ ...formData, employeeId: e.target.value })}
              />
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
              <label className="form-label" style={{ marginBottom: 0 }}>Role *</label>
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
                    fontSize: '0.76rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  Edit Roles →
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {assignableRoles.map((r) => {
                const isSelected = formData.roleId === r.roleId;
                return (
                  <button
                    key={r.roleId}
                    type="button"
                    onClick={() => setFormData({ ...formData, roleId: r.roleId })}
                    style={{
                      padding: '6px 12px',
                      borderRadius: '999px',
                      border: `1px solid ${isSelected ? 'var(--color-primary)' : '#e2e8f0'}`,
                      background: isSelected ? '#eff6ff' : 'transparent',
                      color: isSelected ? '#1e40af' : 'var(--text-main)',
                      fontWeight: isSelected ? 700 : 500,
                      fontSize: '0.82rem',
                      textTransform: 'capitalize',
                      cursor: 'pointer',
                      transition: 'all 0.1s ease',
                    }}
                  >
                    {r.name}
                  </button>
                );
              })}
            </div>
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
              {modalMode === 'add' ? 'Password' : 'New Password'}
            </label>
            <input
              type="password"
              className="form-input"
              placeholder={modalMode === 'add' ? 'Default: member123' : 'Leave blank to keep current'}
              value={formData.password}
              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
