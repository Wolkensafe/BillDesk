import React, { useState, useEffect, useRef } from 'react';
import {
  Save,
  Building,
  FileText,
  CheckCircle2,
  AlertCircle,
  Upload,
  Trash2,
  Users,
  ShieldCheck,
  Lock,
  Landmark,
} from 'lucide-react';
import { api } from '../../api';
import TeamManagementTab from './TeamManagementTab';
import RolesPermissionsTab from './RolesPermissionsTab';
import { INDIAN_STATES } from '../../utils/indianStates';

export default function SettingsView({ onSettingsSaved, onLogoPreviewChange, canDo = () => true }) {
  const [activeSubTab, setActiveSubTab] = useState('org'); // 'org' | 'team' | 'roles'
  const [settings, setSettings] = useState({
    org_name: '',
    org_address: '',
    org_gstin: '',
    org_state: '',
    org_phone: '',
    org_email: '',
    bank_account_holder: '',
    bank_name: '',
    bank_account_no: '',
    bank_ifsc: '',
    bank_branch: '',
    logo_url: '(link to your logo image)',
    terms: 'Full payment is due upon receipt of this invoice.',
    notes: 'Thanks for your business.',
    brand_color: '#0B2F93',
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const fileInputRef = useRef(null);

  function handleLogoFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select a valid image file (PNG, JPG, SVG, WebP).');
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg('Image size exceeds 2MB limit. Please choose a smaller logo.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const base64Data = event.target?.result;
      if (base64Data) {
        handleChange('logo_url', base64Data);
        if (onLogoPreviewChange) onLogoPreviewChange(base64Data);
        setErrorMsg('');
      }
    };
    reader.readAsDataURL(file);
  }

  function handleRemoveLogo() {
    handleChange('logo_url', '');
    if (onLogoPreviewChange) onLogoPreviewChange('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  async function loadSettings() {
    setLoading(true);
    let savedOrg = null;
    try {
      const rawOrg = localStorage.getItem('billdesk_org');
      if (rawOrg) savedOrg = JSON.parse(rawOrg);
    } catch (_e) {}
    const savedOrgState = localStorage.getItem('billdesk_org_state') || '';

    try {
      const res = await api.getSettings();
      const sanitized = { ...(res.data || {}) };
      if (sanitized.org_name === 'Your Company Name') sanitized.org_name = '';
      if (sanitized.org_address === 'Street, City, State, PIN, Country') sanitized.org_address = '';
      if (sanitized.org_gstin === 'your GSTIN') sanitized.org_gstin = '';
      if (sanitized.logo_url === '(link to your logo image)') sanitized.logo_url = '';

      if (!sanitized.org_name && savedOrg?.orgName) sanitized.org_name = savedOrg.orgName;
      if (!sanitized.org_phone && savedOrg?.phone) sanitized.org_phone = savedOrg.phone;
      if (!sanitized.org_email && savedOrg?.email) sanitized.org_email = savedOrg.email;
      if (!sanitized.org_gstin && savedOrg?.gstin) sanitized.org_gstin = savedOrg.gstin;
      if (!sanitized.org_address && savedOrg?.address) sanitized.org_address = savedOrg.address;
      if (!sanitized.org_state && (savedOrg?.orgState || savedOrgState)) {
        sanitized.org_state = savedOrg?.orgState || savedOrgState;
      }
      if (!sanitized.logo_url && savedOrg?.logo) sanitized.logo_url = savedOrg.logo;

      setSettings((prev) => ({ ...prev, ...sanitized }));
    } catch (err) {
      console.error('Failed to load settings:', err);
      if (savedOrg) {
        setSettings((prev) => ({
          ...prev,
          org_name: prev.org_name || savedOrg.orgName || '',
          org_phone: prev.org_phone || savedOrg.phone || '',
          org_email: prev.org_email || savedOrg.email || '',
          org_gstin: prev.org_gstin || savedOrg.gstin || '',
          org_address: prev.org_address || savedOrg.address || '',
          org_state: savedOrg.orgState || savedOrgState || prev.org_state,
          logo_url: prev.logo_url && prev.logo_url !== '(link to your logo image)' ? prev.logo_url : (savedOrg.logo || ''),
        }));
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSettings();
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setSuccessMsg('');
    setErrorMsg('');

    try {
      const res = await api.updateSettings(settings);
      setSuccessMsg('Settings saved successfully!');
      if (onSettingsSaved) onSettingsSaved(res.data);
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  }

  function handleChange(field, value) {
    setSettings((prev) => ({ ...prev, [field]: value }));
  }

  const canManageOrg = canDo('settings', 'manage_organization');
  const canManageTeam = canDo('settings', 'manage_team');
  const canManageRoles = canDo('settings', 'manage_roles');

  if (loading) {
    return (
      <div style={{ padding: '4rem', textAlign: 'center', color: 'var(--text-muted)' }}>
        Loading company settings...
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '900px', margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.65rem', fontWeight: 800 }}>Settings & Access Control</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '2px' }}>
            Manage organization identity, invoicing parameters, team members, and role permissions.
          </p>
        </div>

        {activeSubTab === 'org' && canManageOrg && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSubmit}
            disabled={saving}
          >
            <Save size={16} /> {saving ? 'Saving...' : 'Save Settings'}
          </button>
        )}
      </div>

      {/* Settings Sub-Navigation Tabs */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn btn-sm ${activeSubTab === 'org' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveSubTab('org')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <Building size={14} /> Organization Identity
        </button>

        {canManageTeam && (
          <button
            type="button"
            className={`btn btn-sm ${activeSubTab === 'team' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setActiveSubTab('team')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Users size={14} /> Team Members
          </button>
        )}

        {canManageRoles && (
          <button
            type="button"
            className={`btn btn-sm ${activeSubTab === 'roles' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setActiveSubTab('roles')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <ShieldCheck size={14} /> Roles & Permissions
          </button>
        )}
      </div>

      {/* Tab Content: Team Members */}
      {activeSubTab === 'team' && canManageTeam && (
        <TeamManagementTab brandColor={settings.brand_color} />
      )}

      {/* Tab Content: Roles & Permissions */}
      {activeSubTab === 'roles' && canManageRoles && (
        <RolesPermissionsTab brandColor={settings.brand_color} />
      )}

      {/* Tab Content: Organization Identity & Defaults */}
      {activeSubTab === 'org' && (
        <>
          {!canManageOrg && (
            <div className="banner" style={{ background: '#f8fafc', borderColor: '#e2e8f0', color: '#64748b', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Lock size={16} />
                <span>You have read-only access to organization settings. Contact an owner or admin to modify.</span>
              </div>
            </div>
          )}

          {successMsg && (
            <div className="banner" style={{ background: '#ecfdf5', borderColor: '#a7f3d0', color: '#065f46', marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CheckCircle2 size={18} />
                <span>{successMsg}</span>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="banner banner-warning" style={{ marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertCircle size={18} />
                <span>{errorMsg}</span>
              </div>
            </div>
          )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        {/* Card 1: Organization & Identity */}
        <div className="card">
          <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '1.25rem' }}>
            <Building size={18} color="var(--color-primary)" /> Organization Identity
          </h2>

          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Company / Organization Name (org_name) *</label>
              <input
                type="text"
                name="org_name"
                className="form-input"
                placeholder="Your Company Name"
                required
                value={settings.org_name}
                onChange={(e) => handleChange('org_name', e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label">GSTIN (org_gstin)</label>
              <input
                type="text"
                name="org_gstin"
                className="form-input"
                placeholder="your GSTIN"
                value={settings.org_gstin}
                onChange={(e) => handleChange('org_gstin', e.target.value)}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">State of Registration (org_state)</label>
            <select
              name="org_state"
              className="form-input"
              value={settings.org_state || ''}
              onChange={(e) => handleChange('org_state', e.target.value)}
              style={{ cursor: 'pointer' }}
            >
              <option value="">Select State...</option>
              {INDIAN_STATES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Complete Office / Plant Address (org_address)</label>
            <textarea
              rows="2"
              name="org_address"
              className="form-textarea"
              placeholder="Street, City, State, PIN, Country"
              value={settings.org_address}
              onChange={(e) => handleChange('org_address', e.target.value)}
            />
          </div>

          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Official Phone Number (org_phone)</label>
              <input
                type="text"
                name="org_phone"
                className="form-input"
                placeholder="+91 9876543210"
                value={settings.org_phone}
                onChange={(e) => handleChange('org_phone', e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Billing Email (org_email)</label>
              <input
                type="email"
                name="org_email"
                className="form-input"
                placeholder="billing@yourcompany.com"
                value={settings.org_email}
                onChange={(e) => handleChange('org_email', e.target.value)}
              />
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Company Logo</span>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 'normal' }}>
                PNG, JPG, SVG, WebP up to 2MB
              </span>
            </label>

            {/* Hidden file input */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handleLogoFileChange}
            />

            {settings.logo_url && (settings.logo_url.startsWith('data:') || settings.logo_url.startsWith('http')) ? (
              /* Logo Preview with Change/Remove Actions */
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '1rem',
                  padding: '0.85rem 1.15rem',
                  border: '1.5px solid var(--border-light)',
                  borderRadius: 'var(--radius-md)',
                  background: '#f8fafc',
                  flexWrap: 'wrap',
                }}
              >
                <div
                  style={{
                    width: '80px',
                    height: '50px',
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '6px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '4px',
                  }}
                >
                  <img
                    src={settings.logo_url}
                    alt="Company Logo Preview"
                    style={{ maxHeight: '100%', maxWidth: '100%', objectFit: 'contain' }}
                  />
                </div>

                <div style={{ flex: 1, minWidth: '160px' }}>
                  <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#0f172a' }}>
                    Active Logo Image
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '2px' }}>
                    This logo appears at the top band of all your invoices and PDFs.
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => fileInputRef.current?.click()}
                    style={{ fontSize: '0.8rem', padding: '0.45rem 0.85rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <Upload size={14} /> Change Logo
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={handleRemoveLogo}
                    style={{
                      fontSize: '0.8rem',
                      padding: '0.45rem 0.85rem',
                      color: '#ffffff',
                      background: '#ef4444',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                    title="Remove logo"
                  >
                    <Trash2 size={14} /> Remove
                  </button>
                </div>
              </div>
            ) : (
              /* Drag & Drop / Click to Upload Box */
              <div
                onClick={() => fileInputRef.current?.click()}
                style={{
                  border: '2px dashed var(--border-light)',
                  borderRadius: 'var(--radius-md)',
                  padding: '1.5rem',
                  textAlign: 'center',
                  background: '#fafbfc',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = 'var(--color-primary)';
                  e.currentTarget.style.background = '#f0f4ff';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'var(--border-light)';
                  e.currentTarget.style.background = '#fafbfc';
                }}
              >
                <div
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '50%',
                    background: '#e0e7ff',
                    color: 'var(--color-primary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 8px',
                  }}
                >
                  <Upload size={20} />
                </div>
                <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0f172a' }}>
                  Click to upload company logo
                </div>
                <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '3px' }}>
                  Recommended: Transparent PNG or SVG (max 2MB)
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Card 2: Company Bank Details */}
        <div className="card">
          <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '1.25rem' }}>
            <Landmark size={18} color="var(--color-primary)" /> Company Bank Details
          </h2>

          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Account Holder Name</label>
              <input
                type="text"
                name="bank_account_holder"
                className="form-input"
                placeholder="e.g. Wolkensafe Technologies Pvt Ltd"
                value={settings.bank_account_holder || ''}
                onChange={(e) => handleChange('bank_account_holder', e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Bank Name</label>
              <input
                type="text"
                name="bank_name"
                className="form-input"
                placeholder="e.g. ICICI Bank"
                value={settings.bank_name || ''}
                onChange={(e) => handleChange('bank_name', e.target.value)}
              />
            </div>
          </div>

          <div className="form-grid-3">
            <div className="form-group">
              <label className="form-label">Account Number</label>
              <input
                type="text"
                name="bank_account_no"
                className="form-input"
                placeholder="e.g. 159005002826"
                value={settings.bank_account_no || ''}
                onChange={(e) => handleChange('bank_account_no', e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label">IFSC Code</label>
              <input
                type="text"
                name="bank_ifsc"
                className="form-input"
                placeholder="e.g. ICIC0001590"
                value={settings.bank_ifsc || ''}
                onChange={(e) => handleChange('bank_ifsc', e.target.value.toUpperCase())}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Branch</label>
              <input
                type="text"
                name="bank_branch"
                className="form-input"
                placeholder="e.g. Narnaul"
                value={settings.bank_branch || ''}
                onChange={(e) => handleChange('bank_branch', e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Card 3: Invoicing Terms & Notes */}
        <div className="card">
          <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '1.25rem' }}>
            <FileText size={18} color="var(--color-primary)" /> Default Invoicing Terms & Notes
          </h2>

          <div className="form-group">
            <label className="form-label">Standard Payment Terms (terms)</label>
            <input
              type="text"
              name="terms"
              className="form-input"
              value={settings.terms}
              onChange={(e) => handleChange('terms', e.target.value)}
            />
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Invoice Footer Notes (notes)</label>
            <input
              type="text"
              name="notes"
              className="form-input"
              disabled={!canManageOrg}
              value={settings.notes}
              onChange={(e) => handleChange('notes', e.target.value)}
            />
          </div>
        </div>

        {/* Card 4: Optional Add-Ons (Off by default) */}
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: '0.75rem' }}>Add-On Features</h2>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', cursor: canManageOrg ? 'pointer' : 'default' }}>
            <input
              type="checkbox"
              disabled={!canManageOrg}
              checked={String(settings.batch_costing_enabled || 'false').toLowerCase() === 'true'}
              onChange={(e) => handleChange('batch_costing_enabled', e.target.checked ? 'true' : 'false')}
              style={{ marginTop: '3px' }}
            />
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                Batch Costing, Multi-MRP, Price Tracking &amp; Gross Profit Reporting
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                Off by default. Enables supplier purchase batches, FIFO/FEFO/manual batch billing, MRP ceiling enforcement, return restoration, and profit analytics.
              </div>
            </div>
          </label>
        </div>

        {canManageOrg && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving}
              style={{ backgroundColor: settings.brand_color || '#0B2F93', padding: '0.75rem 2rem' }}
            >
              <Save size={16} /> {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        )}
      </form>
    </>
  )}
</div>
);
}
