import React, { useState, useRef } from 'react';
import {
  Building2,
  Mail,
  Phone,
  Lock,
  User,
  CheckCircle2,
  AlertCircle,
  Layers,
  ArrowRight,
  ShieldCheck,
  Clock,
  X,
  Eye,
  EyeOff,
  UploadCloud,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { api } from '../../api';
import './AuthMonochrome.css';

export default function AuthModal({
  isOpen,
  onClose,
  onLoginSuccess,
  onOpenAdminApprovals,
  _onSwitchToFullPage,
}) {
  const [tab, setTab] = useState('login'); // 'login' | 'signup'

  // Login form state
  const [loginUserId, setLoginUserId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Signup form state
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [logo, setLogo] = useState('');
  const [logoFileName, setLogoFileName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [address, setAddress] = useState('');
  const [gstin, setGstin] = useState('');
  const [showExtra, setShowExtra] = useState(false);

  const [signupLoading, setSignupLoading] = useState(false);
  const [signupError, setSignupError] = useState('');
  const [signupSuccessData, setSignupSuccessData] = useState(null);

  const fileInputRef = useRef(null);

  if (!isOpen) return null;

  function handleFileSelected(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      alert('Please upload a valid image file (PNG, JPG, SVG, WebP).');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      setLogo(e.target.result);
      setLogoFileName(file.name);
    };
    reader.readAsDataURL(file);
  }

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

  async function handleQuickApprove(token) {
    try {
      const res = await api.approveOrg(token);
      if (res.success) {
        setTab('login');
        setLoginUserId(username || email || phone);
        setLoginPassword('admin123');
        setSignupSuccessData(null);
        alert(`Organization approved!\nUser ID: ${username || email || phone}\nPassword: admin123`);
      }
    } catch (err) {
      alert('Approval failed: ' + err.message);
    }
  }

  const monogram = (orgName || username || 'Org').slice(0, 2).toUpperCase();

  return (
    <div className="mono-modal-overlay">
      <div className="mono-modal-container">
        {onClose && (
          <button className="mono-modal-close" onClick={onClose} title="Close">
            <X size={18} />
          </button>
        )}

        <div className="mono-card">
          {/* Header Identity */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '20px' }}>
            <div className="mono-emblem" style={{ width: '30px', height: '30px' }}>
              <Layers size={16} strokeWidth={2.5} />
            </div>
            <div>
              <span className="mono-brand-name" style={{ fontSize: '1.05rem' }}>BillDesk</span>
              <span className="mono-brand-badge" style={{ marginLeft: '8px' }}>Mono Suite</span>
            </div>
          </div>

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
                <h3 className="mono-card-title">Organization Sign In</h3>
                <p className="mono-card-subtitle">
                  Authenticate using your Username, Email, or Phone number
                </p>
              </div>

              {loginError && (
                <div className="mono-alert error" style={{ marginBottom: '16px' }}>
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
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
                    <span className="mono-label-hint">Default is <code>admin123</code></span>
                  </div>
                  <div className="mono-input-wrap">
                    <div className="mono-input-icon">
                      <Lock size={16} />
                    </div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className="mono-input"
                      placeholder="Enter your password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      className="mono-eye-btn"
                      onClick={() => setShowPassword(!showPassword)}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <button type="submit" className="mono-btn-primary" disabled={loginLoading}>
                  <span>{loginLoading ? 'Authenticating...' : 'Sign In to Dashboard'}</span>
                  <ArrowRight size={16} />
                </button>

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
                  marginTop: '20px',
                  paddingTop: '14px',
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
                  New Organization? Register →
                </button>

                {onOpenAdminApprovals && (
                  <button
                    type="button"
                    onClick={onOpenAdminApprovals}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--mono-text-dim)',
                      fontSize: '0.775rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    <ShieldCheck size={14} /> Admin Approvals
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: SIGNUP */}
          {tab === 'signup' && (
            <div>
              {signupSuccessData ? (
                <div style={{ textAlign: 'center', padding: '10px 0' }}>
                  <div
                    style={{
                      width: '50px',
                      height: '50px',
                      borderRadius: '50%',
                      background: 'rgba(255, 255, 255, 0.1)',
                      border: '1px solid #ffffff',
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      margin: '0 auto 14px',
                    }}
                  >
                    <Clock size={24} />
                  </div>

                  <h3 className="mono-card-title">Registration Submitted!</h3>
                  <p className="mono-card-subtitle" style={{ marginBottom: '16px' }}>
                    Approval request sent to administrator <strong>wolkensafe@gmail.com</strong>
                  </p>

                  <div className="mono-details-card" style={{ marginBottom: '16px' }}>
                    {logo && (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: '6px 0',
                          borderBottom: '1px solid var(--mono-border-subtle)',
                        }}
                      >
                        <img
                          src={logo}
                          alt="Org Logo"
                          style={{
                            maxHeight: '40px',
                            maxWidth: '100px',
                            objectFit: 'contain',
                            background: '#ffffff',
                            padding: '3px',
                            borderRadius: '4px',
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
                      <span className="mono-details-value">{username}</span>
                    </div>
                    <div className="mono-details-row">
                      <span className="mono-details-label">User ID:</span>
                      <span className="mono-details-value">{phone || email}</span>
                    </div>
                    <div className="mono-details-row">
                      <span className="mono-details-label">Default Password:</span>
                      <span className="mono-details-value">admin123</span>
                    </div>
                  </div>

                  {signupSuccessData._devApprovalToken && (
                    <button
                      type="button"
                      className="mono-btn-primary"
                      onClick={() => handleQuickApprove(signupSuccessData._devApprovalToken)}
                      style={{ marginBottom: '10px' }}
                    >
                      <CheckCircle2 size={16} />
                      <span>1-Click Approve "{signupSuccessData.orgName}"</span>
                    </button>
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
                <div>
                  <div className="mono-card-header">
                    <h3 className="mono-card-title">Register Organization</h3>
                    <p className="mono-card-subtitle">
                      Approvals will be dispatched to <strong>wolkensafe@gmail.com</strong>
                    </p>
                  </div>

                  {signupError && (
                    <div className="mono-alert error" style={{ marginBottom: '14px' }}>
                      <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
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
                          placeholder="e.g. apex_traders"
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
                          placeholder="e.g. alex@apexglobal.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    {/* PHONE */}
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
                          placeholder="e.g. 9876543210"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    {/* LOGO (OPTIONAL) */}
                    <div className="mono-form-group">
                      <div className="mono-label-row">
                        <label className="mono-label">
                          <span>Organization Logo</span>
                          <span className="mono-label-hint">(Optional)</span>
                        </label>
                      </div>

                      <div
                        className="mono-logo-uploader"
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
                                  <CheckCircle2 size={12} /> Ready
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              className="mono-logo-remove-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                setLogo('');
                                setLogoFileName('');
                              }}
                            >
                              <X size={13} />
                              <span>Remove</span>
                            </button>
                          </div>
                        ) : (
                          <div className="mono-logo-empty-state">
                            <div className="mono-logo-placeholder-avatar" style={{ width: '40px', height: '40px', fontSize: '0.95rem' }}>
                              {monogram}
                            </div>
                            <div className="mono-logo-upload-prompt">
                              <span className="mono-logo-prompt-main">Upload organization logo</span>
                              <span className="mono-logo-prompt-sub">Click to browse image file</span>
                            </div>
                            <UploadCloud size={18} color="var(--mono-text-dim)" />
                          </div>
                        )}
                      </div>
                    </div>

                    {/* BUSINESS NAME */}
                    <div className="mono-form-group">
                      <label className="mono-label">
                        <span>Business / Trade Name</span>
                        <span className="mono-label-hint">(Optional)</span>
                      </label>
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

                    {/* EXPANDABLE EXTRA (Address & GSTIN) */}
                    <div>
                      <button
                        type="button"
                        className="mono-accordion-header"
                        style={{ width: '100%' }}
                        onClick={() => setShowExtra(!showExtra)}
                      >
                        <span>Tax & Address Details (Optional)</span>
                        {showExtra ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>

                      {showExtra && (
                        <div className="mono-accordion-content">
                          <div className="mono-form-group">
                            <label className="mono-label">Address</label>
                            <input
                              type="text"
                              className="mono-input no-icon"
                              placeholder="City, State"
                              value={address}
                              onChange={(e) => setAddress(e.target.value)}
                            />
                          </div>
                          <div className="mono-form-group">
                            <label className="mono-label">GSTIN</label>
                            <input
                              type="text"
                              className="mono-input no-icon"
                              placeholder="Tax / GST Number"
                              value={gstin}
                              onChange={(e) => setGstin(e.target.value)}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <button type="submit" className="mono-btn-primary" disabled={signupLoading}>
                      <span>{signupLoading ? 'Submitting...' : 'Submit for Admin Approval'}</span>
                      <ArrowRight size={16} />
                    </button>
                  </form>

                  <div
                    style={{
                      marginTop: '16px',
                      paddingTop: '12px',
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
                      Already registered? Sign in →
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
