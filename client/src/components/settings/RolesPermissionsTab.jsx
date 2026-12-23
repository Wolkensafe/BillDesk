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

export default function RolesPermissionsTab() {
  const totalModules = Object.keys(MODULE_REGISTRY).length;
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

  function handleToggleModuleAll(moduleKey, allActionKeys) {
    if (selectedRole?.name === 'owner') return;
    setRolePermissions((prev) => {
      const current = prev[moduleKey] || [];
      const isAllSelected = allActionKeys.every((k) => current.includes(k));
      return {
        ...prev,
        [moduleKey]: isAllSelected ? [] : [...allActionKeys],
      };
    });
  }

  function applyPreset(preset) {
    if (selectedRole?.name === 'owner') return;
    if (preset === 'full') {
      const next = {};
      for (const [modKey, modDef] of Object.entries(MODULE_REGISTRY)) {
        next[modKey] = modDef.actions.map((a) => a.key);
      }
      setRolePermissions(next);
    } else if (preset === 'readonly') {
      const next = {};
      for (const modKey of Object.keys(MODULE_REGISTRY)) {
        next[modKey] = ['view'];
      }
      setRolePermissions(next);
    } else if (preset === 'clear') {
      setRolePermissions({});
    }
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
                        {r.name === 'owner' ? `All ${totalModules}` : `${modCount} / ${totalModules}`}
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

          {/* Optimized Permission Matrix */}
          <div style={{ border: '1px solid var(--border-light)', borderRadius: 'var(--radius-md)', overflow: 'hidden' }}>
            <div
              style={{
                padding: '0.65rem 1rem',
                background: '#f8fafc',
                borderBottom: '1px solid var(--border-light)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '8px',
              }}
            >
              <span style={{ fontWeight: 700, fontSize: '0.85rem' }}>
                Module Permissions ({Object.keys(rolePermissions).filter((k) => (rolePermissions[k] || []).length > 0).length} / {totalModules} modules)
              </span>
              {!isReadOnly && (
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => applyPreset('full')}
                    style={{ fontSize: '0.75rem', padding: '3px 8px' }}
                  >
                    Full Access
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => applyPreset('readonly')}
                    style={{ fontSize: '0.75rem', padding: '3px 8px' }}
                  >
                    Read-Only All
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => applyPreset('clear')}
                    style={{ fontSize: '0.75rem', padding: '3px 8px' }}
                  >
                    Clear All
                  </button>
                </div>
              )}
            </div>
            <div style={{ overflowY: 'auto', maxHeight: '420px', padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {Object.entries(MODULE_REGISTRY).map(([modKey, modDef]) => {
                const activeActions = rolePermissions[modKey] || [];
                const allActionKeys = modDef.actions.map((a) => a.key);
                const isAllSelected = selectedRole?.name === 'owner' || allActionKeys.every((k) => activeActions.includes(k));
                const hasView = activeActions.includes('view') || selectedRole?.name === 'owner';

                return (
                  <div
                    key={modKey}
                    style={{
                      border: `1px solid ${hasView ? '#cbd5e1' : '#e2e8f0'}`,
                      borderRadius: '8px',
                      padding: '0.65rem 0.85rem',
                      background: hasView ? '#ffffff' : '#fafafa',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontWeight: 700, fontSize: '0.88rem', color: hasView ? 'var(--text-main)' : 'var(--text-muted)' }}>
                          {modDef.label}
                        </span>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          ({selectedRole?.name === 'owner' ? allActionKeys.length : activeActions.length}/{allActionKeys.length})
                        </span>
                      </div>
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() => handleToggleModuleAll(modKey, allActionKeys)}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--color-primary)',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            padding: '2px 4px',
                          }}
                        >
                          {isAllSelected ? 'Clear' : 'Select All'}
                        </button>
                      )}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 8px' }}>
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
                              fontSize: '0.8rem',
                              cursor: isReadOnly ? 'default' : 'pointer',
                              padding: '4px 10px',
                              borderRadius: '999px',
                              backgroundColor: isChecked ? '#eff6ff' : '#f8fafc',
                              border: `1px solid ${isChecked ? '#93c5fd' : '#e2e8f0'}`,
                              transition: 'all 0.12s ease',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={isReadOnly}
                              onChange={() => handleToggleAction(modKey, act.key)}
                              style={{ cursor: isReadOnly ? 'default' : 'pointer' }}
                            />
                            <span style={{ fontWeight: isViewAction ? 600 : 500, color: isChecked ? '#1e40af' : 'var(--text-secondary)' }}>
                              {act.label}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
