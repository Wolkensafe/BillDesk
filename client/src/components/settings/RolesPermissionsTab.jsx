import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Plus,
  Trash2,
  Edit2,
  CheckCircle2,
  AlertCircle,
  Eye,
} from 'lucide-react';
import Modal from '../common/Modal';
import { api } from '../../api';
import { MODULE_REGISTRY } from '../../config/moduleRegistry';

const SHORT_ACTION_LABELS = {
  view: 'View',
  view_financials: 'Financials',
  create: 'Create',
  edit: 'Edit',
  delete: 'Delete',
  mark_paid: 'Mark Paid',
  cancel: 'Cancel',
  export: 'Export',
  convert_to_invoice: 'Convert',
  view_movement_logs: 'Logs',
  manage_organization: 'Organization',
  manage_team: 'Team',
  manage_roles: 'Roles',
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
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', gap: '1rem' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
          <ShieldCheck size={19} color="var(--color-primary)" /> Roles & Permissions
        </h2>

        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={handleOpenCreate}
        >
          <Plus size={15} /> New Role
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

      {/* Roles List */}
      <div className="table-container card" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <th>Role</th>
              <th>Type</th>
              <th>Modules</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="4" style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                  Loading...
                </td>
              </tr>
            ) : (
              roles.map((r) => {
                const modCount = Object.keys(r.permissions || {}).filter(
                  (k) => Array.isArray(r.permissions[k]) && r.permissions[k].length > 0
                ).length;

                return (
                  <tr key={r.roleId}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span style={{ fontWeight: 600, textTransform: 'capitalize' }}>{r.name}</span>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        {r.isSystem ? 'Built-in' : 'Custom'}
                      </span>
                    </td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: '0.85rem', fontWeight: 600 }}>
                      {r.name === 'owner' ? `All ${totalModules}` : `${modCount} / ${totalModules}`}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleOpenEdit(r, r.name === 'owner' ? 'view' : 'edit')}
                        >
                          {r.name === 'owner' ? <Eye size={13} /> : <Edit2 size={13} />}
                          <span style={{ marginLeft: '4px' }}>
                            {r.name === 'owner' ? 'View' : 'Edit'}
                          </span>
                        </button>

                        {!r.isSystem && (
                          <button
                            type="button"
                            className="btn btn-icon btn-secondary btn-sm"
                            onClick={() => handleDeleteRole(r)}
                            title="Delete Role"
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
            ? 'New Role'
            : modalMode === 'edit'
            ? `Edit Role — ${selectedRole?.name}`
            : `Role — ${selectedRole?.name}`
        }
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', width: '100%' }}>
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
                {submitting ? 'Saving...' : 'Save'}
              </button>
            )}
          </div>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {modalError && (
            <div className="banner banner-warning" style={{ margin: 0, padding: '0.6rem 0.9rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertCircle size={16} />
                <span>{modalError}</span>
              </div>
            </div>
          )}

          {/* Role Name & Description */}
          <div className="form-grid-2">
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Role Name *</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. billing_staff"
                required
                disabled={isReadOnly || selectedRole?.isSystem}
                value={roleName}
                onChange={(e) => setRoleName(e.target.value)}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Description</label>
              <input
                type="text"
                className="form-input"
                placeholder="Optional"
                disabled={isReadOnly}
                value={roleDescription}
                onChange={(e) => setRoleDescription(e.target.value)}
              />
            </div>
          </div>

          {/* Minimal Permission Matrix */}
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '0.5rem',
              }}
            >
              <span style={{ fontWeight: 700, fontSize: '0.82rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Permissions
              </span>
              {!isReadOnly && (
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => applyPreset('full')}
                    style={{ border: 'none', background: 'transparent', color: 'var(--color-primary)', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                  >
                    Full
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('readonly')}
                    style={{ border: 'none', background: 'transparent', color: 'var(--color-primary)', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                  >
                    Read-only
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('clear')}
                    style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>

            <div style={{ maxHeight: '380px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '2px' }}>
              {Object.entries(MODULE_REGISTRY).map(([modKey, modDef]) => {
                const activeActions = rolePermissions[modKey] || [];
                const allActionKeys = modDef.actions.map((a) => a.key);
                const isAllSelected = selectedRole?.name === 'owner' || allActionKeys.every((k) => activeActions.includes(k));
                const hasView = activeActions.includes('view') || selectedRole?.name === 'owner';

                return (
                  <div
                    key={modKey}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '120px 1fr 48px',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '8px 4px',
                      borderBottom: '1px solid #f1f5f9',
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: '0.85rem', color: hasView ? 'var(--text-main)' : 'var(--text-muted)' }}>
                      {modDef.label}
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {modDef.actions.map((act) => {
                        const isChecked = selectedRole?.name === 'owner' || activeActions.includes(act.key);
                        return (
                          <button
                            key={act.key}
                            type="button"
                            disabled={isReadOnly}
                            onClick={() => handleToggleAction(modKey, act.key)}
                            style={{
                              padding: '4px 10px',
                              fontSize: '0.78rem',
                              fontWeight: isChecked ? 600 : 500,
                              borderRadius: '999px',
                              border: `1px solid ${isChecked ? 'var(--color-primary)' : '#e2e8f0'}`,
                              background: isChecked ? '#eff6ff' : 'transparent',
                              color: isChecked ? '#1e40af' : 'var(--text-secondary)',
                              cursor: isReadOnly ? 'default' : 'pointer',
                              transition: 'all 0.1s ease',
                            }}
                          >
                            {SHORT_ACTION_LABELS[act.key] || act.key}
                          </button>
                        );
                      })}
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() => handleToggleModuleAll(modKey, allActionKeys)}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: isAllSelected ? 'var(--text-muted)' : 'var(--color-primary)',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            padding: 0,
                          }}
                        >
                          {isAllSelected ? 'None' : 'All'}
                        </button>
                      )}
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
