import React, { useState, useEffect } from 'react';
import {
  Save,
  Building,
  FileText,
  CheckCircle2,
  AlertCircle,
  Database,
} from 'lucide-react';
import { api } from '../../api';

export default function SettingsView({ onSettingsSaved }) {
  const [settings, setSettings] = useState({
    org_name: 'Your Company Name',
    org_address: 'Street, City, State, PIN, Country',
    org_gstin: 'your GSTIN',
    org_state: 'Delhi',
    org_phone: '',
    org_email: '',
    logo_url: '(link to your logo image)',
    terms: 'Full payment is due upon receipt of this invoice.',
    notes: 'Thanks for your business.',
    brand_color: '#0B2F93',
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  async function loadSettings() {
    setLoading(true);
    try {
      const res = await api.getSettings();
      if (res.data) {
        setSettings((prev) => ({ ...prev, ...res.data }));
      }
    } catch (err) {
      console.error('Failed to load settings:', err);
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
      setSuccessMsg('Settings saved successfully to Google Sheets!');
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

  if (loading) {
    return (
      <div style={{ padding: '4rem', textAlign: 'center', color: 'var(--text-muted)' }}>
        Loading company settings from Google Sheets...
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '900px', margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.65rem', fontWeight: 800 }}>Company & Invoicing Settings</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '2px' }}>
            Stored in the <code>settings</code> tab. These details appear on all invoices, estimates, and delivery memos.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={handleSubmit}
          disabled={saving}
          style={{ backgroundColor: settings.brand_color || '#0B2F93' }}
        >
          <Save size={16} /> {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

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

          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">State of Registration (org_state)</label>
              <input
                type="text"
                name="org_state"
                className="form-input"
                placeholder="e.g. Delhi, Maharashtra"
                value={settings.org_state}
                onChange={(e) => handleChange('org_state', e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Brand Color (brand_color)</label>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <input
                  type="color"
                  value={settings.brand_color || '#0B2F93'}
                  onChange={(e) => handleChange('brand_color', e.target.value)}
                  style={{ width: '42px', height: '38px', padding: '2px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-light)', cursor: 'pointer' }}
                />
                <input
                  type="text"
                  name="brand_color"
                  className="form-input"
                  style={{ fontFamily: 'monospace' }}
                  value={settings.brand_color}
                  onChange={(e) => handleChange('brand_color', e.target.value)}
                />
              </div>
            </div>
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
                placeholder="+91 98765 43210"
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
            <label className="form-label">Logo Image URL (logo_url)</label>
            <input
              type="text"
              name="logo_url"
              className="form-input"
              placeholder="https://yourwebsite.com/logo.png"
              value={settings.logo_url}
              onChange={(e) => handleChange('logo_url', e.target.value)}
            />
            {settings.logo_url && settings.logo_url.startsWith('http') && (
              <div style={{ marginTop: '0.75rem', padding: '0.5rem', background: '#f8fafc', borderRadius: 'var(--radius-sm)', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Preview:</span>
                <img src={settings.logo_url} alt="Logo" style={{ maxHeight: '35px', maxWidth: '120px', objectFit: 'contain' }} />
              </div>
            )}
          </div>
        </div>

        {/* Card 2: Invoicing Terms & Notes */}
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
              value={settings.notes}
              onChange={(e) => handleChange('notes', e.target.value)}
            />
          </div>
        </div>

        {/* Card 3: Google Sheets Schema Reference */}
        <div className="card" style={{ background: '#f8fafc' }}>
          <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1rem', marginBottom: '0.75rem' }}>
            <Database size={16} color="var(--color-secondary)" /> Google Sheets Tab & Column Reference
          </h2>
          <div style={{ fontSize: '0.825rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            <div>• <strong>settings</strong>: <code>key</code>, <code>value</code></div>
            <div>• <strong>products</strong>: <code>product_id</code>, <code>name</code>, <code>unit</code>, <code>price</code>, <code>stock_qty</code>, <code>min_stock</code>, <strong><code>description</code></strong>, <strong><code>hsn_code</code></strong>, <strong><code>gst_rate</code></strong></div>
            <div>• <strong>customers</strong>: <code>customer_id</code>, <code>name</code>, <code>phone</code>, <code>email</code>, <code>address</code>, <strong><code>gstin</code></strong>, <strong><code>billing_address</code></strong>, <strong><code>shipping_address</code></strong>, <strong><code>state</code></strong></div>
            <div>• <strong>documents</strong>: <code>doc_id</code>, <code>doc_no</code>, <code>doc_type</code>, <code>customer_name</code>, <code>doc_date</code>, <code>tax_pct</code>, <code>discount_pct</code>, <code>status</code>, <code>total</code>, <strong><code>customer_id</code></strong>, <strong><code>customer_gstin</code></strong>, <strong><code>billing_address</code></strong>, <strong><code>shipping_address</code></strong>, <strong><code>place_of_supply</code></strong>, <strong><code>terms</code></strong>, <strong><code>due_date</code></strong>, <strong><code>tax_type</code></strong>, <strong><code>cgst</code></strong>, <strong><code>sgst</code></strong>, <strong><code>igst</code></strong>, <strong><code>balance_due</code></strong></div>
            <div>• <strong>document_items</strong>: <code>id</code>, <code>doc_id</code>, <code>product_id</code>, <code>product_name</code>, <code>qty</code>, <code>unit_price</code>, <code>line_total</code>, <strong><code>description</code></strong>, <strong><code>hsn_code</code></strong>, <strong><code>gst_rate</code></strong></div>
            <div>• <strong>stock_movements</strong>: <code>id</code>, <code>product_id</code>, <code>doc_id</code>, <code>qty_change</code>, <code>reason</code>, <code>created_at</code></div>
            <div>• <strong>sequences</strong>: <code>doc_type</code>, <code>next_no</code></div>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={saving}
            style={{ backgroundColor: settings.brand_color || '#0B2F93', padding: '0.75rem 2rem' }}
          >
            <Save size={16} /> {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
