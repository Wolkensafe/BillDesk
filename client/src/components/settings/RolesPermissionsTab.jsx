import React, { useState, useEffect } from 'react';
import {
  Shield,
  ShieldCheck,
  Plus,
  Trash2,
  Edit2,
  CheckCircle2,
  AlertCircle,
  Lock,
  Eye,
  Info,
} from 'lucide-react';
import Modal from '../common/Modal';
import { api } from '../../api';
import { MODULE_REGISTRY } from '../../config/moduleRegistry';

const SHORT_ROLE_DESCRIPTIONS = {
  owner: 'Full organization access',
  admin: 'All except org settings',
  manager: 'Documents & inventory',
  accountant: 'Documents & dashboard',
  viewer: 'Read-only access',
};

export default function RolesPermissionsTab({ brandColor = '#0B2F93' }) {
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Permission Matrix Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('create'); // 'create' | 'edit' | 'view'
  const [selectedRole, setSelectedRole] = useState(null);
  const [roleName, setRoleName] = useState('');
  const [roleDescription, setRoleDescription] = useState('');
  const [rolePermissions, setRolePermissions] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  useEffect(() => {
    loadRoles();
  }, []);

  async function loadRoles() {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await api.getRoles();
      setRoles(res.data || []);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load roles.');
    } finally {
      setLoading(false);
    }
  }

  function handleOpenCreate() {
    setModalMode('create');
    setSelectedRole(null);
    setRoleName('');
    setRoleDescription('');
    // Start with basic view permissions for dashboard
    setRolePermissions({
      dashboard: ['view'],
    });
    setModalError('');
    setIsModalOpen(true);
  }

  function handleOpenEdit(role, mode = 'edit') {
    setModalMode(mode);
    setSelectedRole(role);
    setRoleName(role.name);
    setRoleDescription(role.description || '');
    setRolePermissions(role.permissions || {});
    setModalError('');
    setIsModalOpen(true);
  }

  /**
   * Toggle a permission action for a module.
   * Enforces Rule: Any action other than "view" requires "view" on that module.
   */
  function handleToggleAction(moduleKey, actionKey) {
    if (selectedRole?.name === 'owner') return; // owner cannot be modified

    setRolePermissions((prev) => {
      const currentActions = new Set(prev[moduleKey] || []);

      if (actionKey === 'view') {
        if (currentActions.has('view')) {
          // Unchecking "view" -> remove ALL actions for this module (since all actions require view)
          return {
            ...prev,
            [moduleKey]: [],
          };
        } else {
          // Checking "view"
          currentActions.add('view');
          return {
            ...prev,
            [moduleKey]: Array.from(currentActions),
          };
        }
      } else {
        // Checking or unchecking a non-view action
        if (currentActions.has(actionKey)) {
          currentActions.delete(actionKey);
        } else {
          currentActions.add(actionKey);
          // RULE: any action other than "view" requires "view" on that module
          currentActions.add('view');
        }
        return {
          ...prev,
          [moduleKey]: Array.from(currentActions),
        };
      }
    });
  }

  async function handleSaveRole(e) {
    e.preventDefault();
    setModalError('');
    setSubmitting(true);

    try {
      if (modalMode === 'create') {
        if (!roleName.trim()) {
          throw new Error('Role name is required.');
        }
        await api.createRole({
          name: roleName.trim(),
          description: roleDescription.trim(),
          permissions: rolePermissions,
        });
        setSuccessMsg(`Role "${roleName}" created successfully!`);
      } else if (modalMode === 'edit') {
        await api.updateRole(selectedRole.roleId, {
          name: selectedRole.isSystem ? selectedRole.name : roleName.trim(),
          description: roleDescription.trim(),
          permissions: rolePermissions,
        });
        setSuccessMsg(`Role "${selectedRole.name}" updated successfully!`);
      }

      setIsModalOpen(false);
      await loadRoles();
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err) {
      setModalError(err.message || 'Failed to save role.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteRole(role) {
    if (!window.confirm(`Are you sure you want to delete custom role "${role.name}"?`)) {
      return;
    }

    try {
      await api.deleteRole(role.roleId);
      setSuccessMsg(`Role "${role.name}" deleted.`);
      await loadRoles();
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to delete role.');
    }
  }

  const isReadOnly = modalMode === 'view' || selectedRole?.name === 'owner';

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldCheck size={20} color="var(--color-primary)" /> Roles & Permissions
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '2px' }}>
            Manage role access across modules.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={handleOpenCreate}
          style={{ backgroundColor: brandColor }}
        >
          <Plus size={16} /> New Role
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

      {/* Roles List Card */}
      <div className="table-container card" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <th style={{ whiteSpace: 'nowrap' }}>Role</th>
              <th>Description</th>
              <th style={{ whiteSpace: 'nowrap' }}>Type</th>
              <th style={{ whiteSpace: 'nowrap' }}>Modules</th>
              <th style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="5" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  Loading roles...
                </td>
              </tr>
            ) : (
              roles.map((r) => {
                const modCount = Object.keys(r.permissions || {}).filter(
                  (k) => Array.isArray(r.permissions[k]) && r.permissions[k].length > 0
                ).length;

                const shortDesc =
                  SHORT_ROLE_DESCRIPTIONS[String(r.name || '').toLowerCase()] || r.description || '—';

                return (
                  <tr key={r.roleId}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontWeight: 700, textTransform: 'capitalize' }}>{r.name}</span>
                        {r.name === 'owner' && (
                          <span className="badge badge-paid" style={{ fontSize: '0.7rem', whiteSpace: 'nowrap' }}>
                            Full Access
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', textAlign: 'justify' }}>
                        {shortDesc}
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {r.isSystem ? (
                        <span className="badge badge-pending" style={{ fontSize: '0.7rem', whiteSpace: 'nowrap' }}>
                          <Lock size={10} style={{ marginRight: '3px' }} /> Built-in
                        </span>
                      ) : (
                        <span className="badge badge-info" style={{ fontSize: '0.7rem', whiteSpace: 'nowrap' }}>
                          Custom
                        </span>
                      )}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                        {r.name === 'owner' ? 'All 8' : `${modCount} / 8`}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleOpenEdit(r, r.name === 'owner' ? 'view' : 'edit')}
                          title={r.name === 'owner' ? 'View Permissions' : 'Configure Permissions'}
                        >
                          {r.name === 'owner' ? <Eye size={13} /> : <Edit2 size={13} />}
                          <span style={{ marginLeft: '4px' }}>
                            {r.name === 'owner' ? 'View' : 'Configure'}
                          </span>
                        </button>

                        {!r.isSystem && (
                          <button
                            type="button"
                            className="btn btn-icon btn-secondary btn-sm"
                            onClick={() => handleDeleteRole(r)}
                            title="Delete Custom Role"
                            style={{ color: 'var(--color-danger)' }}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Permission Matrix Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        size="large"
        title={
          modalMode === 'create'
            ? 'Create Custom Role'
            : modalMode === 'edit'
            ? `Configure Role: ${selectedRole?.name?.toUpperCase()}`
            : `Role Permissions: ${selectedRole?.name?.toUpperCase()}`
        }
        footer={
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
            <div style={{ fontSize: '0.785rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '5px' }}>
              <Info size={14} /> Rule: any action other than "view" automatically grants "view" on that module.
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setIsModalOpen(false)}
                disabled={submitting}
              >
                {isReadOnly ? 'Close' : 'Cancel'}
              </button>
              {!isReadOnly && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSaveRole}
                  disabled={submitting}
                  style={{ backgroundColor: brandColor }}
                >
                  {submitting ? 'Saving...' : 'Save Role Permissions'}
                </button>
              )}
            </div>
          </div>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {modalError && (
            <div className="banner banner-warning" style={{ margin: 0, padding: '0.65rem 1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertCircle size={16} />
                <span>{modalError}</span>
              </div>
            </div>
          )}

          {/* Role Details */}
          <div className="form-grid-2">
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Role Name *</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. billing_specialist"
                required
                disabled={isReadOnly || selectedRole?.isSystem}
                value={roleName}
                onChange={(e) => setRoleName(e.target.value)}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Role Description</label>
              <input
                type="text"
                className="form-input"
                placeholder="Brief summary of responsibilities"
                disabled={isReadOnly}
                value={roleDescription}
                onChange={(e) => setRoleDescription(e.target.value)}
              />
            </div>
          </div>

          {/* Permission Matrix Table */}
          <div style={{ border: '1px solid var(--border-light)', borderRadius: 'var(--radius-md)', overflow: 'hidden' }}>
            <div style={{ padding: '0.75rem 1rem', background: '#f8fafc', borderBottom: '1px solid var(--border-light)', fontWeight: 700, fontSize: '0.85rem' }}>
              Single Source of Truth Module Permissions
            </div>
            <div style={{ overflowX: 'auto', maxHeight: '420px' }}>
              <table style={{ margin: 0 }}>
                <thead>
                  <tr>
                    <th style={{ width: '160px', whiteSpace: 'nowrap' }}>Module</th>
                    <th>Available Actions & Permissions</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(MODULE_REGISTRY).map(([modKey, modDef]) => {
                    const activeActions = rolePermissions[modKey] || [];
                    const hasView = activeActions.includes('view') || selectedRole?.name === 'owner';

                    return (
                      <tr key={modKey} style={{ background: hasView ? '#ffffff' : '#fafafa' }}>
                        <td style={{ verticalAlign: 'top', paddingTop: '12px' }}>
                          <div style={{ fontWeight: 700, color: hasView ? 'var(--text-main)' : 'var(--text-muted)' }}>
                            {modDef.label}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                            {modKey}
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 16px', padding: '4px 0' }}>
                            {modDef.actions.map((act) => {
                              const isChecked = selectedRole?.name === 'owner' || activeActions.includes(act.key);
                              const isViewAction = act.key === 'view';

                              return (
                                <label
                                  key={act.key}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                    fontSize: '0.825rem',
                                    cursor: isReadOnly ? 'default' : 'pointer',
                                    padding: '4px 8px',
                                    borderRadius: '6px',
                                    backgroundColor: isChecked ? '#eff6ff' : 'transparent',
                                    border: `1px solid ${isChecked ? '#bfdbfe' : 'transparent'}`,
                                    transition: 'all 0.15s ease',
                                  }}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    disabled={isReadOnly}
                                    onChange={() => handleToggleAction(modKey, act.key)}
                                    style={{ cursor: isReadOnly ? 'default' : 'pointer' }}
                                  />
                                  <span style={{ fontWeight: isViewAction ? 600 : 400, color: isChecked ? '#1e40af' : 'var(--text-secondary)' }}>
                                    {act.key}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
