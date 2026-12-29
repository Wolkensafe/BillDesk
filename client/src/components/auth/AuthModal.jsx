import React, { useState } from 'react';
import {
  Layers,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  User,
  Mail,
  Phone,
  Lock,
  Building2,
  X,
} from 'lucide-react';
import './AuthMonochrome.css';
import { createClient } from '../../utils/supabase/client';
import { INDIAN_STATES } from '../../utils/indianStates';
import { api } from '../../api';

const supabase = createClient();

export default function AuthModal({
  isOpen,
  onClose,
  onLoginSuccess,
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
  const [orgName, setOrgName] = useState('');
  const [orgState, setOrgState] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [signupLoading, setSignupLoading] = useState(false);
  const [signupError, setSignupError] = useState('');
  const [signupSuccessData, setSignupSuccessData] = useState(null);

  if (!isOpen) return null;

  async function handleLogin(e) {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);

    try {
      const cleanUserId = loginUserId.trim();
      const isEmail = cleanUserId.includes('@');
      const isPhone = /^\+?[0-9]{10,14}$/.test(cleanUserId);

      // 1. If it looks like email or phone, try Supabase first
      if (supabase && (isEmail || isPhone)) {
        try {
          const { data, error } = await supabase.auth.signInWithPassword({
            ...(isEmail ? { email: cleanUserId } : { phone: cleanUserId }),
            password: loginPassword,
          });

          if (!error && data?.session) {
            const user = data.session.user;
            const org = {
              orgId: user?.user_metadata?.orgId || user?.id || 'default',
              orgName: user?.user_metadata?.orgName || user?.email?.split('@')[0] || 'Default Organization',
            };

            localStorage.setItem('billdesk_auth_token', data.session.access_token);
            localStorage.setItem('billdesk_org_id', org.orgId);
            localStorage.setItem('billdesk_user', JSON.stringify(user));
            localStorage.setItem('billdesk_org', JSON.stringify(org));
            onLoginSuccess({
              token: data.session.access_token,
              user,
              org,
              mustChangePassword: false,
            });
            return;
          }
        } catch (_sbErr) {
          // Fall through to BillDesk direct API login
        }
      }

      // 2. BillDesk Direct API Login (for Employee ID, team members, or local orgs)
      const apiRes = await api.login({
        userId: cleanUserId,
        password: loginPassword,
      });

      if (apiRes && apiRes.success && apiRes.data) {
        const { token, user, org, permissions, userOrganizations, mustChangePassword } = apiRes.data;

        localStorage.setItem('billdesk_auth_token', token);
        localStorage.setItem('billdesk_org_id', org?.orgId || 'default');
        localStorage.setItem('billdesk_user', JSON.stringify(user));
        localStorage.setItem('billdesk_org', JSON.stringify(org));
        if (permissions) {
          localStorage.setItem('billdesk_permissions', JSON.stringify(permissions));
        }
        if (userOrganizations) {
          localStorage.setItem('billdesk_user_orgs', JSON.stringify(userOrganizations));
        }

        onLoginSuccess({
          token,
          user,
          org,
          permissions,
          userOrganizations,
          mustChangePassword,
        });
        return;
      }

      throw new Error('Invalid User ID, Employee ID or Password.');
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
      const pwd = signupPassword.trim() || 'admin123';
      const cleanUsername = username.trim();
      const cleanEmail = email.trim();
      const cleanPhone = phone.trim();
      const cleanOrgName = (orgName || username).trim();
      const cleanOrgState = orgState.trim();
      if (!cleanOrgState) {
        setSignupError('Please select your State of Registration.');
        setSignupLoading(false);
        return;
      }
      localStorage.setItem('billdesk_org_state', cleanOrgState);

      // Generate a distinct unique organization ID at signup
      const orgPrefix = cleanOrgName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'ORG';
      const randomPart = Math.random().toString(36).substring(2, 8).toUpperCase();
      const generatedOrgId = `ORG-${orgPrefix}-${randomPart}`;

      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail,
        password: pwd,
        options: {
          data: {
            username: cleanUsername,
            full_name: cleanUsername,
            name: cleanUsername,
            contactName: cleanUsername,
            phone: cleanPhone,
            orgName: cleanOrgName,
            orgId: generatedOrgId,
            orgState: cleanOrgState,
          },
        },
      });

      // Also persist to local signup metadata map so display name is instantly known across logins
      if (cleanEmail && cleanUsername) {
        try {
          const namesMap = JSON.parse(localStorage.getItem('billdesk_user_names') || '{}');
          namesMap[cleanEmail.toLowerCase()] = cleanUsername;
          localStorage.setItem('billdesk_user_names', JSON.stringify(namesMap));
        } catch (_e) {}
      }

      if (signUpError) throw signUpError;

      if (signUpData?.session?.access_token) {
        localStorage.setItem('billdesk_auth_token', signUpData.session.access_token);
        try {
          await api.updateSettings({
            org_name: cleanOrgName,
            org_state: cleanOrgState,
            org_phone: cleanPhone,
            org_email: cleanEmail,
          });
        } catch (_e) {}
      }

      setSignupSuccessData({
        orgName: cleanOrgName,
        orgId: generatedOrgId,
        email: cleanEmail,
        username: cleanUsername,
      });
    } catch (err) {
      setSignupError(err.message || 'Failed to submit registration request.');
    } finally {
      setSignupLoading(false);
    }
  }

  return (
    <div className="mono-modal-overlay">
      <div className="mono-modal-container" style={{ maxWidth: '440px', width: '100%' }}>
        {onClose && (
          <button className="mono-modal-close" onClick={onClose} title="Close">
            <X size={18} />
          </button>
        )}

        <div className="mono-card">
          {/* Header Identity */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', marginBottom: '20px' }}>
            <div className="mono-emblem" style={{ width: '32px', height: '32px' }}>
              <Layers size={16} strokeWidth={2.5} />
            </div>
            <span className="mono-brand-name" style={{ fontSize: '1.1rem' }}>BillDesk</span>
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
                setSignupError('');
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
                setLoginError('');
                setSignupError('');
              }}
            >
              Sign Up
            </button>
          </div>

          {/* TAB 1: LOGIN */}
          {tab === 'login' && (
            <div>
              <div className="mono-card-header" style={{ marginBottom: '18px' }}>
                <h3 className="mono-card-title">Sign In</h3>
                <p className="mono-card-subtitle">
                  Enter your credentials to access your account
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
                  <label className="mono-label">User ID / Email</label>
                  <div className="mono-input-wrap">
                    <div className="mono-input-icon">
                      <User size={16} />
                    </div>
                    <input
                      type="text"
                      className="mono-input"
                      placeholder="Email or username"
                      value={loginUserId}
                      onChange={(e) => setLoginUserId(e.target.value)}
                      required
                      autoFocus
                    />
                  </div>
                </div>

                <div className="mono-form-group">
                  <label className="mono-label">Password</label>
                  <div className="mono-input-wrap">
                    <div className="mono-input-icon">
                      <Lock size={16} />
                    </div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className="mono-input"
                      placeholder="Password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      className="mono-eye-btn"
                      onClick={() => setShowPassword(!showPassword)}
                      title={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <button type="submit" className="mono-btn-primary" disabled={loginLoading} style={{ marginTop: '8px' }}>
                  <span>{loginLoading ? 'Signing In...' : 'Sign In'}</span>
                  <ArrowRight size={16} />
                </button>
              </form>

              <div
                style={{
                  marginTop: '18px',
                  paddingTop: '14px',
                  borderTop: '1px solid var(--mono-border-subtle)',
                  textAlign: 'center',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setTab('signup');
                    setLoginError('');
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--mono-text-muted)',
                    fontSize: '0.825rem',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  Don't have an account? <span style={{ color: '#fff', fontWeight: 600 }}>Sign Up</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: SIGNUP */}
          {tab === 'signup' && (
            <div>
              {signupSuccessData ? (
                <div style={{ textAlign: 'center', padding: '16px 0' }}>
                  <div
                    style={{
                      width: '48px',
                      height: '48px',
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
                    <CheckCircle2 size={24} />
                  </div>
                  <h3 className="mono-card-title">Registration Submitted!</h3>
                  <p className="mono-card-subtitle" style={{ marginBottom: '20px' }}>
                    Your organization <strong>{signupSuccessData.orgName}</strong> has been registered.
                  </p>
                  <button
                    type="button"
                    className="mono-btn-primary"
                    onClick={() => {
                      setTab('login');
                      setLoginUserId(signupSuccessData.email || signupSuccessData.username);
                      setSignupSuccessData(null);
                    }}
                  >
                    Proceed to Sign In
                  </button>
                </div>
              ) : (
                <div>
                  <div className="mono-card-header" style={{ marginBottom: '18px' }}>
                    <h3 className="mono-card-title">Create Account</h3>
                    <p className="mono-card-subtitle">
                      Enter your details to register
                    </p>
                  </div>

                  {signupError && (
                    <div className="mono-alert error" style={{ marginBottom: '16px' }}>
                      <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                      <div>{signupError}</div>
                    </div>
                  )}

                  <form onSubmit={handleSignup} className="mono-form">
                    <div className="mono-form-group">
                      <label className="mono-label">Name / Username</label>
                      <div className="mono-input-wrap">
                        <div className="mono-input-icon">
                          <User size={16} />
                        </div>
                        <input
                          type="text"
                          className="mono-input"
                          placeholder="Your name or username"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          required
                          autoFocus
                        />
                      </div>
                    </div>

                    <div className="mono-form-group">
                      <label className="mono-label">Email</label>
                      <div className="mono-input-wrap">
                        <div className="mono-input-icon">
                          <Mail size={16} />
                        </div>
                        <input
                          type="email"
                          className="mono-input"
                          placeholder="name@company.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <div className="mono-form-group">
                      <label className="mono-label">Phone Number</label>
                      <div className="mono-input-wrap">
                        <div className="mono-input-icon">
                          <Phone size={16} />
                        </div>
                        <input
                          type="tel"
                          className="mono-input"
                          placeholder="Phone number"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <div className="mono-form-group">
                      <label className="mono-label">Organization Name</label>
                      <div className="mono-input-wrap">
                        <div className="mono-input-icon">
                          <Building2 size={16} />
                        </div>
                        <input
                          type="text"
                          className="mono-input"
                          placeholder="Company or organization"
                          value={orgName}
                          onChange={(e) => setOrgName(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <div className="mono-form-group">
                      <label className="mono-label">State of Registration</label>
                      <div className="mono-input-wrap">
                        <select
                          className="mono-input"
                          value={orgState}
                          onChange={(e) => setOrgState(e.target.value)}
                          required
                          style={{ cursor: 'pointer', paddingLeft: '12px' }}
                        >
                          <option value="">Select State...</option>
                          {INDIAN_STATES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="mono-form-group">
                      <label className="mono-label">Password</label>
                      <div className="mono-input-wrap">
                        <div className="mono-input-icon">
                          <Lock size={16} />
                        </div>
                        <input
                          type={showSignupPassword ? 'text' : 'password'}
                          className="mono-input"
                          placeholder="Create password"
                          value={signupPassword}
                          onChange={(e) => setSignupPassword(e.target.value)}
                          required
                        />
                        <button
                          type="button"
                          className="mono-eye-btn"
                          onClick={() => setShowSignupPassword(!showSignupPassword)}
                          title={showSignupPassword ? 'Hide password' : 'Show password'}
                        >
                          {showSignupPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="mono-btn-primary"
                      disabled={signupLoading}
                      style={{ marginTop: '8px' }}
                    >
                      <span>{signupLoading ? 'Creating Account...' : 'Sign Up'}</span>
                      <ArrowRight size={16} />
                    </button>
                  </form>

                  <div
                    style={{
                      marginTop: '18px',
                      paddingTop: '14px',
                      borderTop: '1px solid var(--mono-border-subtle)',
                      textAlign: 'center',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setTab('login');
                        setSignupError('');
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--mono-text-muted)',
                        fontSize: '0.825rem',
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      Already have an account? <span style={{ color: '#fff', fontWeight: 600 }}>Sign In</span>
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
