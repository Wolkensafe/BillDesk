import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
} from 'lucide-react';
import { createClient } from '../../utils/supabase/client';
import { api } from '../../api';
import { INDIAN_STATES } from '../../utils/indianStates';
import './AuthModernBlue.css';

const supabase = createClient();

export default function AuthPage({
  onLoginSuccess,
  initialTab = 'login',
}) {
  const [tab, setTab] = useState(initialTab); // 'login' | 'signup'

  // Login form state
  const [loginUserId, setLoginUserId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Signup form state
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [orgName, setOrgName] = useState('');
  const [orgState, setOrgState] = useState('Delhi');
  const [signupPassword, setSignupPassword] = useState('');
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [signupLoading, setSignupLoading] = useState(false);
  const [signupError, setSignupError] = useState('');
  const [signupSuccessData, setSignupSuccessData] = useState(null);

  // Handle Login (Supports Admin Email/Phone & Team Member Employee ID)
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
          const { data: sessionData, error: loginErrorSupabase } = await supabase.auth.signInWithPassword({
            ...(isEmail ? { email: cleanUserId } : { phone: cleanUserId }),
            password: loginPassword,
          });

          if (!loginErrorSupabase && sessionData?.session) {
            const user = sessionData.session.user;
            const org = {
              orgId: user?.user_metadata?.orgId || user?.id || 'default',
              orgName: user?.user_metadata?.orgName || user?.email?.split('@')[0] || 'Default Organization',
            };

            localStorage.setItem('billdesk_auth_token', sessionData.session.access_token);
            localStorage.setItem('billdesk_org_id', org.orgId);
            localStorage.setItem('billdesk_user', JSON.stringify(user));
            localStorage.setItem('billdesk_org', JSON.stringify(org));

            onLoginSuccess({
              token: sessionData.session.access_token,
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

  // Handle Signup — creates account and immediately logs in (no approval step)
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
      const cleanOrgState = orgState.trim() || 'Delhi';

      // Generate a persistent unique organization ID for new organization signup
      const orgPrefix = cleanOrgName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'ORG';
      const randomPart = Math.random().toString(36).substring(2, 8).toUpperCase();
      const generatedOrgId = `ORG-${orgPrefix}-${randomPart}`;

      // Step 1: Create account in Supabase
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

      if (signUpError) {
        throw new Error(signUpError.message);
      }

      // Step 2: If Supabase returned a session directly, use it
      if (signUpData?.session) {
        const user = signUpData.session.user;
        const org = {
          orgId: user?.user_metadata?.orgId || generatedOrgId || user?.id || 'default',
          orgName: cleanOrgName || user?.email?.split('@')[0] || 'My Organization',
          orgState: cleanOrgState,
        };
        localStorage.setItem('billdesk_auth_token', signUpData.session.access_token);
        localStorage.setItem('billdesk_org_id', org.orgId);
        localStorage.setItem('billdesk_org_state', cleanOrgState);
        localStorage.setItem('billdesk_user', JSON.stringify(user));
        localStorage.setItem('billdesk_org', JSON.stringify(org));

        // Save org_state to settings
        try {
          await api.updateSetting('org_state', cleanOrgState);
        } catch (_e) {}

        onLoginSuccess({ token: signUpData.session.access_token, user, org, mustChangePassword: false });
        return;
      }

      // Step 3: Supabase email confirmation is on — sign in immediately with the credentials
      const { data: sessionData, error: signInError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: pwd,
      });

      if (signInError) {
        // Account created but can't auto-login (e.g. email confirmation enabled in Supabase dashboard)
        // Show a friendly message telling them to check email and log in
        localStorage.setItem('billdesk_org_state', cleanOrgState);
        setSignupSuccessData({ orgName: cleanOrgName, orgId: generatedOrgId, email: cleanEmail, username: cleanUsername });
        return;
      }

      const user = sessionData?.session?.user || sessionData?.user;
      const org = {
        orgId: user?.user_metadata?.orgId || generatedOrgId || user?.id || 'default',
        orgName: cleanOrgName || user?.email?.split('@')[0] || 'My Organization',
        orgState: cleanOrgState,
      };

      localStorage.setItem('billdesk_auth_token', sessionData.session.access_token);
      localStorage.setItem('billdesk_org_id', org.orgId);
      localStorage.setItem('billdesk_org_state', cleanOrgState);
      localStorage.setItem('billdesk_user', JSON.stringify(user));
      localStorage.setItem('billdesk_org', JSON.stringify(org));

      // Save org_state to settings
      try {
        await api.updateSetting('org_state', cleanOrgState);
      } catch (_e) {}

      onLoginSuccess({ token: sessionData.session.access_token, user, org, mustChangePassword: false });
    } catch (err) {
      setSignupError(err.message || 'Failed to create account. Please try again.');
    } finally {
      setSignupLoading(false);
    }
  }

  function handleForgotPassword(e) {
    e.preventDefault();
    alert('To reset your password, please contact support at contact@wolkensafe.com.');
  }

  return (
    <div className="wb-auth-wrapper">
      <div className="wb-auth-card">
        {/* ==========================================================================
            LEFT HERO PANE: Vibrant Royal Blue WolkenSafe & BillDesk Branding
            ========================================================================== */}
        <div className="wb-hero-pane">
          {/* Top Brand Identity */}
          <div className="wb-brand-lockup">
            <div className="wb-brand-icon-box">
              {/* Speed Lines Invoice Icon Matching Screenshot */}
              <svg width="34" height="34" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M4 13H11" stroke="white" strokeWidth="2.5" strokeLinecap="round" />
                <path d="M2 18H13" stroke="white" strokeWidth="2.5" strokeLinecap="round" />
                <path d="M5 23H10" stroke="white" strokeWidth="2.5" strokeLinecap="round" />
                <rect x="14" y="6" width="17" height="24" rx="3.5" stroke="white" strokeWidth="2.5" fill="none" />
                <line x1="18.5" y1="12" x2="26.5" y2="12" stroke="white" strokeWidth="2" strokeLinecap="round" />
                <line x1="18.5" y1="17" x2="26.5" y2="17" stroke="white" strokeWidth="2" strokeLinecap="round" />
                <line x1="18.5" y1="22" x2="23" y2="22" stroke="white" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </div>
            <div className="wb-brand-text-group">
              <span className="wb-brand-title">BillDesk</span>
              <span className="wb-brand-badge">WolkenSafe Suite</span>
            </div>
          </div>

          {/* Center Main Headline */}
          <div className="wb-hero-content">
            <h1 className="wb-hero-headline">
              Send and<br />
              receive invoice<br />
              is now super easy.
            </h1>
            <p className="wb-hero-subtext">
              Precision billing, real-time multi-tenant inventory, and effortless financial management powered by WolkenSafe.
            </p>
          </div>

          {/* Bottom Glassmorphism Testimonial Card */}
          <div className="wb-hero-footer">
            <div className="wb-glass-card">
              <p className="wb-glass-quote">
                "BillDesk by WolkenSafe automated our billing and stock ledgers in minutes. High-speed, intuitive, and reliable."
              </p>
              <div className="wb-author-row">
                <img
                  src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=120&q=80"
                  alt="Sam Jane"
                  className="wb-avatar"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                    const fallback = e.currentTarget.nextElementSibling;
                    if (fallback) fallback.style.display = 'flex';
                  }}
                />
                <div className="wb-avatar-fallback" style={{ display: 'none' }}>SJ</div>
                <div className="wb-author-info">
                  <span className="wb-author-name">Sam Jane</span>
                  <span className="wb-author-role">Entrepreneur • WolkenSafe Verified</span>
                </div>
              </div>
            </div>

            {/* Slider Dots */}
            <div className="wb-slider-dots">
              <span className="wb-dot-bar"></span>
              <span className="wb-dot-circle"></span>
              <span className="wb-dot-circle"></span>
            </div>
          </div>
        </div>

        {/* ==========================================================================
            RIGHT FORM PANE: Clean Floating Notched Input Form
            ========================================================================== */}
        <div className="wb-form-pane">
          {tab === 'login' ? (
            /* LOGIN VIEW */
            <div>
              <div className="wb-form-header">
                <h2 className="wb-form-title">Login</h2>
                <p className="wb-form-subtitle">Login to BillDesk</p>
              </div>

              {loginError && (
                <div className="wb-alert-box error">
                  <AlertCircle size={18} style={{ flexShrink: 0 }} />
                  <span>{loginError}</span>
                </div>
              )}

              <form onSubmit={handleLogin}>
                {/* Member Name / User ID / Employee ID */}
                <div className="wb-notch-field">
                  <label className="wb-notch-label">Employee ID or Email</label>
                  <input
                    type="text"
                    className="wb-notch-input"
                    placeholder="e.g. EMP001 or email"
                    value={loginUserId}
                    onChange={(e) => setLoginUserId(e.target.value)}
                    required
                    autoFocus
                  />
                </div>

                {/* Password */}
                <div className="wb-notch-field">
                  <label className="wb-notch-label">Password</label>
                  <input
                    type={showLoginPassword ? 'text' : 'password'}
                    className="wb-notch-input"
                    placeholder="Enter your password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="wb-eye-btn"
                    onClick={() => setShowLoginPassword(!showLoginPassword)}
                    title={showLoginPassword ? 'Hide password' : 'Show password'}
                  >
                    {showLoginPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>

                {/* Remember me & Forgot Password */}
                <div className="wb-actions-row">
                  <label className="wb-remember-label">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="wb-checkbox"
                    />
                    <span>Remember me</span>
                  </label>

                  <a href="#forgot" onClick={handleForgotPassword} className="wb-forgot-link">
                    Forgot Password?
                  </a>
                </div>

                {/* Login Button */}
                <button
                  type="submit"
                  className="wb-submit-btn"
                  disabled={loginLoading}
                >
                  {loginLoading ? 'Logging In...' : 'Login'}
                </button>
              </form>

              {/* Bottom Switch to Sign Up */}
              <div className="wb-footer-switch">
                <span>Don't have an account?</span>
                <button
                  type="button"
                  className="wb-switch-link"
                  onClick={() => {
                    setTab('signup');
                    setLoginError('');
                    setSignupError('');
                    setSignupSuccessData(null);
                  }}
                >
                  Create Account
                </button>
              </div>
            </div>
          ) : (
            /* SIGN UP VIEW */
            <div>
              {signupSuccessData ? (
                <div style={{ textAlign: 'center', padding: '1.5rem 0' }}>
                  <div
                    style={{
                      width: '56px',
                      height: '56px',
                      borderRadius: '50%',
                      background: '#ecfdf5',
                      border: '2px solid #10b981',
                      color: '#10b981',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      margin: '0 auto 18px',
                    }}
                  >
                    <CheckCircle2 size={30} />
                  </div>
                  <h3 className="wb-form-title" style={{ fontSize: '1.75rem', marginBottom: '8px' }}>
                    Account Created!
                  </h3>
                  <p className="wb-form-subtitle" style={{ marginBottom: '8px' }}>
                    Welcome, <strong>{signupSuccessData.username || signupSuccessData.orgName}</strong>!
                  </p>
                  {signupSuccessData.orgId && (
                    <div
                      style={{
                        margin: '10px auto 16px',
                        padding: '6px 14px',
                        background: '#f1f5f9',
                        borderRadius: '6px',
                        display: 'inline-block',
                        fontSize: '0.825rem',
                        color: '#334155',
                        fontWeight: 600,
                        letterSpacing: '0.04em',
                      }}
                    >
                      Organization ID: <span style={{ color: '#4f46e5', fontWeight: 800 }}>{signupSuccessData.orgId}</span>
                    </div>
                  )}
                  <p className="wb-form-subtitle" style={{ marginBottom: '28px', fontSize: '0.85rem' }}>
                    Check <strong>{signupSuccessData.email}</strong> for a confirmation link, then come back and log in.
                  </p>
                  <button
                    type="button"
                    className="wb-submit-btn"
                    onClick={() => {
                      setTab('login');
                      setLoginUserId(signupSuccessData.email || signupSuccessData.username);
                      setSignupSuccessData(null);
                    }}
                  >
                    Go to Login
                  </button>
                </div>
              ) : (
                <div>
                  <div className="wb-form-header">
                    <h2 className="wb-form-title">Create Account</h2>
                    <p className="wb-form-subtitle">Register for BillDesk by WolkenSafe</p>
                  </div>

                  {signupError && (
                    <div className="wb-alert-box error">
                      <AlertCircle size={18} style={{ flexShrink: 0 }} />
                      <span>{signupError}</span>
                    </div>
                  )}

                  <form onSubmit={handleSignup}>
                    {/* Full Name */}
                    <div className="wb-notch-field">
                      <label className="wb-notch-label">Member Name</label>
                      <input
                        type="text"
                        className="wb-notch-input"
                        placeholder="John Doe"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        required
                        autoFocus
                      />
                    </div>

                    {/* Email */}
                    <div className="wb-notch-field">
                      <label className="wb-notch-label">Work Email</label>
                      <input
                        type="email"
                        className="wb-notch-input"
                        placeholder="name@company.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                      />
                    </div>

                    {/* Phone Number */}
                    <div className="wb-notch-field">
                      <label className="wb-notch-label">Phone Number</label>
                      <input
                        type="tel"
                        className="wb-notch-input"
                        placeholder="+1 555-0199 or 9876543210"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        required
                      />
                    </div>

                    {/* Organization Name */}
                    <div className="wb-notch-field">
                      <label className="wb-notch-label">Organization Name</label>
                      <input
                        type="text"
                        className="wb-notch-input"
                        placeholder="Acme Enterprises"
                        value={orgName}
                        onChange={(e) => setOrgName(e.target.value)}
                        required
                      />
                    </div>

                    {/* State of Registration */}
                    <div className="wb-notch-field">
                      <label className="wb-notch-label">State of Registration</label>
                      <select
                        className="wb-notch-input"
                        value={orgState}
                        onChange={(e) => setOrgState(e.target.value)}
                        required
                        style={{ cursor: 'pointer' }}
                      >
                        {INDIAN_STATES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Password */}
                    <div className="wb-notch-field">
                      <label className="wb-notch-label">Password</label>
                      <input
                        type={showSignupPassword ? 'text' : 'password'}
                        className="wb-notch-input"
                        placeholder="Create a secure password"
                        value={signupPassword}
                        onChange={(e) => setSignupPassword(e.target.value)}
                        required
                      />
                      <button
                        type="button"
                        className="wb-eye-btn"
                        onClick={() => setShowSignupPassword(!showSignupPassword)}
                        title={showSignupPassword ? 'Hide password' : 'Show password'}
                      >
                        {showSignupPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>

                    {/* Submit Button */}
                    <button
                      type="submit"
                      className="wb-submit-btn"
                      disabled={signupLoading}
                      style={{ marginTop: '0.5rem' }}
                    >
                      {signupLoading ? 'Creating Account...' : 'Create Account'}
                    </button>
                  </form>

                  {/* Bottom Switch to Login */}
                  <div className="wb-footer-switch">
                    <span>Already have an account?</span>
                    <button
                      type="button"
                      className="wb-switch-link"
                      onClick={() => {
                        setTab('login');
                        setLoginError('');
                        setSignupError('');
                      }}
                    >
                      Login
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
