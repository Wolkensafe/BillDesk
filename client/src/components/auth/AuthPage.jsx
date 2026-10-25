import React, { useState, useRef } from 'react';
import {
  Layers,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  User,
  Mail,
  Phone,
  Lock,
  UploadCloud,
  X,
  Building2,
  ChevronDown,
  ChevronUp,
  Sparkles,
  FileCheck2,
  Clock,
  Terminal,
  Image as ImageIcon,
} from 'lucide-react';
import { api } from '../../api';
import './AuthMonochrome.css';

export default function AuthPage({
  onLoginSuccess,
  onBackToApp,
  onOpenAdminApprovals,
  initialTab = 'login',
}) {
  const [tab, setTab] = useState(initialTab); // 'login' | 'signup'

  // Login form state
  const [loginUserId, setLoginUserId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Signup form state
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [orgName, setOrgName] = useState('');
  const [logo, setLogo] = useState('');
  const [logoFileName, setLogoFileName] = useState('');
  const [logoUploadMode, setLogoUploadMode] = useState('file'); // 'file' | 'url'
  const [logoUrlInput, setLogoUrlInput] = useState('');
  const [isDraggingLogo, setIsDraggingLogo] = useState(false);

  // Optional business fields accordion
  const [showExtraDetails, setShowExtraDetails] = useState(false);
  const [address, setAddress] = useState('');
  const [gstin, setGstin] = useState('');

  const [signupLoading, setSignupLoading] = useState(false);
  const [signupError, setSignupError] = useState('');
  const [signupSuccessData, setSignupSuccessData] = useState(null);

  const fileInputRef = useRef(null);

  // Handle Logo File Upload (reads file to base64 Data URL)
  function handleFileSelected(file) {
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Please upload a valid image file (PNG, JPG, SVG, WebP).');
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      alert('Logo file size must be under 2MB for optimal performance.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      setLogo(e.target.result);
      setLogoFileName(file.name);
    };
    reader.readAsDataURL(file);
  }

  function handleDrop(e) {
    e.preventDefault();
    setIsDraggingLogo(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelected(e.dataTransfer.files[0]);
    }
  }

  function handleRemoveLogo() {
    setLogo('');
    setLogoFileName('');
    setLogoUrlInput('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleApplyLogoUrl() {
    if (!logoUrlInput.trim()) return;
    setLogo(logoUrlInput.trim());
    setLogoFileName('Linked Web Asset');
  }

  // Handle Login
  async function handleLogin(e) {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);

    try {
      const res = await api.login({
        userId: loginUserId,
        password: loginPassword,
      });

      if (res.success && res.data) {
        localStorage.setItem('billdesk_auth_token', res.data.token);
        localStorage.setItem('billdesk_org_id', res.data.org.orgId);
        onLoginSuccess(res.data);
      }
    } catch (err) {
      setLoginError(err.message || 'Login failed. Please verify credentials.');
    } finally {
      setLoginLoading(false);
    }
  }

  // Handle Signup
  async function handleSignup(e) {
    e.preventDefault();
    setSignupError('');
    setSignupLoading(true);

    try {
      const payload = {
        username: username.trim(),
        email: email.trim(),
        phone: phone.trim(),
        logo: logo.trim(),
        orgName: (orgName || username).trim(),
        contactName: username.trim(),
        address: address.trim(),
        gstin: gstin.trim(),
      };

      const res = await api.signup(payload);

      if (res.success) {
        setSignupSuccessData(res);
      }
    } catch (err) {
      setSignupError(err.message || 'Failed to submit registration request.');
    } finally {
      setSignupLoading(false);
    }
  }

  // Quick Approve in Dev Mode
  async function handleQuickApprove(token) {
    try {
      const res = await api.approveOrg(token);
      if (res.success) {
        setTab('login');
        setLoginUserId(username || email || phone);
        setLoginPassword('admin123');
        setSignupSuccessData(null);
        alert(
          `Organization approved!\nUser ID: ${username || email || phone}\nPassword: admin123`
        );
      }
    } catch (err) {
      alert('Approval failed: ' + err.message);
    }
  }

  // Monogram generation helper
  const monogram = (orgName || username || 'Org')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="mono-auth-canvas">
      {/* Top Header */}
      <header className="mono-auth-header">
        <div className="mono-brand-lockup" onClick={() => setTab('login')} style={{ cursor: 'pointer' }}>
          <div className="mono-emblem">
            <Layers size={18} strokeWidth={2.5} />
          </div>
          <span className="mono-brand-name">BillDesk</span>
          <span className="mono-brand-badge">Enterprise Mono</span>
        </div>

        <div className="mono-header-actions">
          {onOpenAdminApprovals && (
            <button
              type="button"
              className="mono-btn-ghost"
              onClick={onOpenAdminApprovals}
              title="Admin Approval Gateway"
            >
              <ShieldCheck size={15} />
              <span>Admin Approvals</span>
            </button>
          )}

          {onBackToApp && (
            <button
              type="button"
              className="mono-btn-ghost"
              onClick={onBackToApp}
              title="Explore Demo Workspace"
            >
              <span>Explore Demo Workspace</span>
              <ArrowRight size={15} />
            </button>
          )}
        </div>
      </header>

      {/* Main Authentication Body */}
      <main className="mono-auth-body">
        {/* Left Pane: Creative Monochrome Showcase */}
        <section className="mono-showcase-pane">
          <div className="mono-status-indicator">
            <span className="mono-status-pip"></span>
            <span>MULTI-TENANT ORG INFRASTRUCTURE • ACTIVE</span>
          </div>

          <div>
            <h1 className="mono-hero-headline">
              Financial Architecture <br />
              <span className="mono-hero-gradient-text">for Modern Orgs.</span>
            </h1>
            <p className="mono-hero-subtext" style={{ marginTop: '16px' }}>
              Precision invoicing, automated inventory ledgers, and dedicated
              Google Sheet data containment designed with distraction-free
              monochromatic purity.
            </p>
          </div>

          <div className="mono-feature-deck">
            <div className="mono-feature-card">
              <div className="mono-feature-icon-box">
                <Building2 size={18} />
              </div>
              <div>
                <div className="mono-feature-title">Isolated Organization Tenants</div>
                <p className="mono-feature-desc">
                  Every registered organization receives its own dedicated database
                  pipeline and audit trail upon approval.
                </p>
              </div>
            </div>

            <div className="mono-feature-card">
              <div className="mono-feature-icon-box">
                <FileCheck2 size={18} />
              </div>
              <div>
                <div className="mono-feature-title">High-Contrast Thermal & Tax Invoices</div>
                <p className="mono-feature-desc">
                  Generate print-ready estimates, delivery memos, and GST/VAT invoices
                  with zero friction.
                </p>
              </div>
            </div>

            <div className="mono-feature-card">
              <div className="mono-feature-icon-box">
                <Sparkles size={18} />
              </div>
              <div>
                <div className="mono-feature-title">Real-Time Inventory Synchronization</div>
                <p className="mono-feature-desc">
                  Automated stock movement logs, low inventory alerts, and instant SKU
                  pricing calculators.
                </p>
              </div>
            </div>
          </div>

          <div className="mono-metric-ticker">
            <div>
              <div className="mono-metric-val">100%</div>
              <div className="mono-metric-label">Monochrome Purity</div>
            </div>
            <div>
              <div className="mono-metric-val">&lt; 180ms</div>
              <div className="mono-metric-label">Execution Latency</div>
            </div>
            <div>
              <div className="mono-metric-val">SHA-256</div>
              <div className="mono-metric-label">Credential Vault</div>
            </div>
          </div>
        </section>

        {/* Right Pane: Monochromatic Form Card */}
        <section className="mono-card-wrapper">
          <div className="mono-card">
            {/* Tab Selector */}
            <div className="mono-tabs-pill">
              <button
                type="button"
                className={`mono-tab-btn ${tab === 'login' ? 'active' : ''}`}
                onClick={() => {
                  setTab('login');
                  setSignupSuccessData(null);
                  setLoginError('');
                }}
              >
                Sign In
              </button>
              <button
                type="button"
                className={`mono-tab-btn ${tab === 'signup' ? 'active' : ''}`}
                onClick={() => {
                  setTab('signup');
                  setSignupSuccessData(null);
                  setSignupError('');
                }}
              >
                Register Organization
              </button>
            </div>

            {/* TAB 1: LOGIN */}
            {tab === 'login' && (
              <div>
                <div className="mono-card-header">
                  <h2 className="mono-card-title">Organization Portal</h2>
                  <p className="mono-card-subtitle">
                    Enter your registered Username, Email, or Phone number
                  </p>
                </div>

                {loginError && (
                  <div className="mono-alert error" style={{ marginBottom: '18px' }}>
                    <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
                    <div>{loginError}</div>
                  </div>
                )}

                <form onSubmit={handleLogin} className="mono-form">
                  <div className="mono-form-group">
                    <label className="mono-label">
                      <span>User ID</span>
                      <span className="mono-label-hint">Username, Email, or Phone</span>
                    </label>
                    <div className="mono-input-wrap">
                      <div className="mono-input-icon">
                        <User size={16} />
                      </div>
                      <input
                        type="text"
                        className="mono-input"
                        placeholder="e.g. acme_admin, admin@acme.com, or 9876543210"
                        value={loginUserId}
                        onChange={(e) => setLoginUserId(e.target.value)}
                        required
                        autoFocus
                      />
                    </div>
                  </div>

                  <div className="mono-form-group">
                    <div className="mono-label-row">
                      <label className="mono-label">Password</label>
                      <span className="mono-label-hint">
                        Default is <code>admin123</code>
                      </span>
                    </div>
                    <div className="mono-input-wrap">
                      <div className="mono-input-icon">
                        <Lock size={16} />
                      </div>
                      <input
                        type={showLoginPassword ? 'text' : 'password'}
                        className="mono-input"
                        placeholder="Enter your password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        required
                      />
                      <button
                        type="button"
                        className="mono-eye-btn"
                        onClick={() => setShowLoginPassword(!showLoginPassword)}
                        title={showLoginPassword ? 'Hide password' : 'Show password'}
                      >
                        {showLoginPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="mono-btn-primary"
                    disabled={loginLoading}
                  >
                    <span>{loginLoading ? 'Authenticating...' : 'Sign In to Workspace'}</span>
                    <ArrowRight size={16} />
                  </button>

                  {/* Dev Fast Testing Fill */}
                  <div className="mono-preset-bar">
                    <span>⚡ Quick Test Admin Credentials</span>
                    <button
                      type="button"
                      className="mono-preset-btn"
                      onClick={() => {
                        setLoginUserId('admin@billdesk.io');
                        setLoginPassword('admin123');
                      }}
                    >
                      Fill Demo
                    </button>
                  </div>
                </form>

                <div
                  style={{
                    marginTop: '24px',
                    paddingTop: '16px',
                    borderTop: '1px solid var(--mono-border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setTab('signup')}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--mono-text-pure)',
                      fontSize: '0.825rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    New organization? Register here →
                  </button>

                  {onBackToApp && (
                    <button
                      type="button"
                      onClick={onBackToApp}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--mono-text-dim)',
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      Explore Demo Workspace →
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: SIGNUP */}
            {tab === 'signup' && (
              <div>
                {signupSuccessData ? (
                  /* Success View */
                  <div style={{ textAlign: 'center', padding: '8px 0' }}>
                    <div
                      style={{
                        width: '56px',
                        height: '56px',
                        borderRadius: '50%',
                        background: 'rgba(255, 255, 255, 0.1)',
                        border: '1px solid #ffffff',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        margin: '0 auto 16px',
                      }}
                    >
                      <Clock size={28} />
                    </div>

                    <h3 className="mono-card-title">Registration Submitted!</h3>
                    <p className="mono-card-subtitle" style={{ marginBottom: '20px' }}>
                      Approval request dispatched to administrator{' '}
                      <strong>wolkensafe@gmail.com</strong>
                    </p>

                    <div className="mono-details-card" style={{ marginBottom: '20px' }}>
                      {logo && (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: '8px 0',
                            borderBottom: '1px solid var(--mono-border-subtle)',
                          }}
                        >
                          <img
                            src={logo}
                            alt="Org Logo"
                            style={{
                              maxHeight: '44px',
                              maxWidth: '120px',
                              objectFit: 'contain',
                              background: '#ffffff',
                              padding: '4px',
                              borderRadius: '6px',
                            }}
                          />
                        </div>
                      )}
                      <div className="mono-details-row">
                        <span className="mono-details-label">Organization:</span>
                        <span className="mono-details-value">{signupSuccessData.orgName}</span>
                      </div>
                      <div className="mono-details-row">
                        <span className="mono-details-label">Username:</span>
                        <span className="mono-details-value">
                          {signupSuccessData.username || username}
                        </span>
                      </div>
                      <div className="mono-details-row">
                        <span className="mono-details-label">Email:</span>
                        <span className="mono-details-value">{email}</span>
                      </div>
                      <div className="mono-details-row">
                        <span className="mono-details-label">Phone:</span>
                        <span className="mono-details-value">{phone}</span>
                      </div>
                      <div className="mono-details-row">
                        <span className="mono-details-label">Status:</span>
                        <span className="mono-details-value">PENDING_APPROVAL</span>
                      </div>
                      <div className="mono-details-row">
                        <span className="mono-details-label">Default Password:</span>
                        <span className="mono-details-value">admin123</span>
                      </div>
                    </div>

                    {/* Dev 1-Click Approve Test Button */}
                    {signupSuccessData._devApprovalToken && (
                      <div
                        style={{
                          background: 'rgba(255, 255, 255, 0.04)',
                          border: '1px dashed rgba(255, 255, 255, 0.25)',
                          borderRadius: '10px',
                          padding: '14px',
                          marginBottom: '16px',
                          textAlign: 'left',
                        }}
                      >
                        <div style={{ fontSize: '0.75rem', color: '#a1a1aa', marginBottom: '8px' }}>
                          ⚡ <strong>Instant Testing:</strong> One-click approval is available:
                        </div>
                        <button
                          type="button"
                          className="mono-btn-primary"
                          onClick={() => handleQuickApprove(signupSuccessData._devApprovalToken)}
                          style={{ margin: 0 }}
                        >
                          <CheckCircle2 size={16} />
                          <span>1-Click Approve & Log In Now</span>
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      className="mono-btn-secondary"
                      onClick={() => {
                        setTab('login');
                        setLoginUserId(username || email || phone);
                        setSignupSuccessData(null);
                      }}
                    >
                      Go to Sign In
                    </button>
                  </div>
                ) : (
                  /* Registration Form */
                  <div>
                    <div className="mono-card-header">
                      <h2 className="mono-card-title">Register Organization</h2>
                      <p className="mono-card-subtitle">
                        Create an enterprise workspace with isolated database sheets
                      </p>
                    </div>

                    <div className="mono-alert info" style={{ marginBottom: '16px' }}>
                      <Terminal size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                      <div>
                        Registration will be sent to <strong>wolkensafe@gmail.com</strong> for
                        provisioning. Default credentials (Password: <code>admin123</code>) are
                        granted upon approval.
                      </div>
                    </div>

                    {signupError && (
                      <div className="mono-alert error" style={{ marginBottom: '16px' }}>
                        <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
                        <div>{signupError}</div>
                      </div>
                    )}

                    <form onSubmit={handleSignup} className="mono-form">
                      {/* USERNAME */}
                      <div className="mono-form-group">
                        <label className="mono-label">
                          <span>Username</span>
                          <span style={{ color: '#ffffff' }}>*</span>
                        </label>
                        <div className="mono-input-wrap">
                          <div className="mono-input-icon">
                            <User size={16} />
                          </div>
                          <input
                            type="text"
                            className="mono-input"
                            placeholder="e.g. apex_traders or alex99"
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                            required
                            autoFocus
                          />
                        </div>
                      </div>

                      {/* EMAIL */}
                      <div className="mono-form-group">
                        <label className="mono-label">
                          <span>Work Email</span>
                          <span style={{ color: '#ffffff' }}>*</span>
                        </label>
                        <div className="mono-input-wrap">
                          <div className="mono-input-icon">
                            <Mail size={16} />
                          </div>
                          <input
                            type="email"
                            className="mono-input"
                            placeholder="e.g. billing@company.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            required
                          />
                        </div>
                      </div>

                      {/* PHONE NUMBER */}
                      <div className="mono-form-group">
                        <label className="mono-label">
                          <span>Phone Number</span>
                          <span style={{ color: '#ffffff' }}>*</span>
                        </label>
                        <div className="mono-input-wrap">
                          <div className="mono-input-icon">
                            <Phone size={16} />
                          </div>
                          <input
                            type="tel"
                            className="mono-input"
                            placeholder="e.g. +1 555-0199 or 9876543210"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            required
                          />
                        </div>
                      </div>

                      {/* ORGANIZATION LOGO (OPTIONAL) */}
                      <div className="mono-form-group">
                        <div className="mono-label-row">
                          <label className="mono-label">
                            <span>Organization Logo</span>
                            <span className="mono-label-hint">(Optional)</span>
                          </label>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <button
                              type="button"
                              onClick={() => setLogoUploadMode('file')}
                              style={{
                                background: 'none',
                                border: 'none',
                                color: logoUploadMode === 'file' ? '#ffffff' : 'var(--mono-text-dim)',
                                fontSize: '0.725rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              Upload File
                            </button>
                            <span style={{ color: 'var(--mono-text-dim)', fontSize: '0.725rem' }}>•</span>
                            <button
                              type="button"
                              onClick={() => setLogoUploadMode('url')}
                              style={{
                                background: 'none',
                                border: 'none',
                                color: logoUploadMode === 'url' ? '#ffffff' : 'var(--mono-text-dim)',
                                fontSize: '0.725rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              Image URL
                            </button>
                          </div>
                        </div>

                        {/* File Upload Mode */}
                        {logoUploadMode === 'file' ? (
                          <div
                            className={`mono-logo-uploader ${isDraggingLogo ? 'dragging' : ''}`}
                            onDragOver={(e) => {
                              e.preventDefault();
                              setIsDraggingLogo(true);
                            }}
                            onDragLeave={() => setIsDraggingLogo(false)}
                            onDrop={handleDrop}
                            onClick={() => {
                              if (!logo && fileInputRef.current) fileInputRef.current.click();
                            }}
                          >
                            <input
                              type="file"
                              ref={fileInputRef}
                              accept="image/*"
                              style={{ display: 'none' }}
                              onChange={(e) => {
                                if (e.target.files && e.target.files[0]) {
                                  handleFileSelected(e.target.files[0]);
                                }
                              }}
                            />

                            {logo ? (
                              <div className="mono-logo-preview-state">
                                <div className="mono-logo-thumb-wrapper">
                                  <img src={logo} alt="Organization Logo" className="mono-logo-thumb" />
                                  <div className="mono-logo-thumb-info">
                                    <span className="mono-logo-thumb-name">
                                      {logoFileName || 'Custom Logo Attached'}
                                    </span>
                                    <span className="mono-logo-thumb-badge">
                                      <CheckCircle2 size={12} /> Ready for documents
                                    </span>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className="mono-logo-remove-btn"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleRemoveLogo();
                                  }}
                                >
                                  <X size={13} />
                                  <span>Remove</span>
                                </button>
                              </div>
                            ) : (
                              <div className="mono-logo-empty-state">
                                <div className="mono-logo-placeholder-avatar">
                                  {monogram}
                                </div>
                                <div className="mono-logo-upload-prompt">
                                  <span className="mono-logo-prompt-main">
                                    Click or drop brand logo here
                                  </span>
                                  <span className="mono-logo-prompt-sub">
                                    PNG, SVG, JPG, WebP up to 2MB (Monogram fallback enabled)
                                  </span>
                                </div>
                                <UploadCloud size={20} color="var(--mono-text-dim)" />
                              </div>
                            )}
                          </div>
                        ) : (
                          /* URL Input Mode */
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <div className="mono-input-wrap" style={{ flex: 1 }}>
                              <div className="mono-input-icon">
                                <ImageIcon size={16} />
                              </div>
                              <input
                                type="url"
                                className="mono-input"
                                placeholder="https://example.com/logo.png"
                                value={logoUrlInput}
                                onChange={(e) => setLogoUrlInput(e.target.value)}
                              />
                            </div>
                            <button
                              type="button"
                              className="mono-btn-secondary"
                              style={{ width: 'auto', padding: '0 16px' }}
                              onClick={handleApplyLogoUrl}
                            >
                              Apply
                            </button>
                          </div>
                        )}
                      </div>

                      {/* OPTIONAL ORGANIZATION / BUSINESS NAME */}
                      <div className="mono-form-group">
                        <div className="mono-label-row">
                          <label className="mono-label">
                            <span>Business / Trade Name</span>
                            <span className="mono-label-hint">(Optional)</span>
                          </label>
                        </div>
                        <div className="mono-input-wrap">
                          <div className="mono-input-icon">
                            <Building2 size={16} />
                          </div>
                          <input
                            type="text"
                            className="mono-input"
                            placeholder={username ? `${username}'s Enterprise` : 'e.g. Apex Global Traders'}
                            value={orgName}
                            onChange={(e) => setOrgName(e.target.value)}
                          />
                        </div>
                      </div>

                      {/* EXPANDABLE EXTRA BUSINESS DETAILS (Address & GSTIN) */}
                      <div>
                        <button
                          type="button"
                          className="mono-accordion-header"
                          style={{ width: '100%' }}
                          onClick={() => setShowExtraDetails(!showExtraDetails)}
                        >
                          <span>Additional Tax & Address Details (Optional)</span>
                          {showExtraDetails ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                        </button>

                        {showExtraDetails && (
                          <div className="mono-accordion-content">
                            <div className="mono-form-group">
                              <label className="mono-label">Registered Address</label>
                              <input
                                type="text"
                                className="mono-input no-icon"
                                placeholder="City, State, Country"
                                value={address}
                                onChange={(e) => setAddress(e.target.value)}
                              />
                            </div>

                            <div className="mono-form-group">
                              <label className="mono-label">GSTIN / Tax Registration ID</label>
                              <input
                                type="text"
                                className="mono-input no-icon"
                                placeholder="e.g. 29AAAAA0000A1Z5"
                                value={gstin}
                                onChange={(e) => setGstin(e.target.value)}
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <button
                        type="submit"
                        className="mono-btn-primary"
                        disabled={signupLoading}
                      >
                        <span>
                          {signupLoading
                            ? 'Submitting Request...'
                            : 'Submit Organization for Approval'}
                        </span>
                        <ArrowRight size={16} />
                      </button>
                    </form>

                    <div
                      style={{
                        marginTop: '20px',
                        paddingTop: '16px',
                        borderTop: '1px solid var(--mono-border-subtle)',
                        textAlign: 'center',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setTab('login')}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'var(--mono-text-pure)',
                          fontSize: '0.825rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Already have an organization? Sign in here →
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
