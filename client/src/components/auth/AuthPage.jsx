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
  const [loginSuccessMsg, setLoginSuccessMsg] = useState('');

  // Forgot password state
  const [resetEmail, setResetEmail] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [resetOtpSent, setResetOtpSent] = useState(false);
  const [resetOtpLoading, setResetOtpLoading] = useState(false);
  const [resetChallengeToken, setResetChallengeToken] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetEmailVerified, setResetEmailVerified] = useState(false);
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetInfo, setResetInfo] = useState('');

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
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpInfo, setOtpInfo] = useState('');
  const [challengeToken, setChallengeToken] = useState('');
  const [verificationToken, setVerificationToken] = useState('');
  const [emailVerified, setEmailVerified] = useState(false);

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

  async function handleSendOtp() {
    setSignupError('');
    setOtpInfo('');
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setSignupError('Please enter a valid work email address.');
      return;
    }

    setOtpLoading(true);
    try {
      const res = await api.sendOtp(cleanEmail);
      setOtpSent(true);
      setEmailVerified(false);
      setChallengeToken(res.challengeToken || '');
      setVerificationToken('');
      if (res._devOtp) {
        setOtpInfo(`OTP sent (Dev preview: ${res._devOtp})`);
      } else {
        setOtpInfo(`Verification code sent to ${cleanEmail}.`);
      }
    } catch (err) {
      setSignupError(err.message || 'Failed to send verification OTP.');
    } finally {
      setOtpLoading(false);
    }
  }

  async function handleVerifyOtp() {
    setSignupError('');
    setOtpInfo('');
    const cleanEmail = email.trim().toLowerCase();
    const cleanOtp = otpCode.replace(/\D/g, '').trim();
    if (cleanOtp.length !== 6) {
      setSignupError('Please enter the 6-digit OTP sent to your email.');
      return;
    }

    setOtpLoading(true);
    try {
      const res = await api.verifyOtp(cleanEmail, cleanOtp, challengeToken);
      setVerificationToken(res.verificationToken);
      setEmailVerified(true);
      setOtpInfo('Email verified! Complete your details below to create your account.');
    } catch (err) {
      setSignupError(err.message || 'Invalid or expired OTP.');
    } finally {
      setOtpLoading(false);
    }
  }

  function handleResetEmailVerification() {
    setEmailVerified(false);
    setChallengeToken('');
    setVerificationToken('');
    setOtpSent(false);
    setOtpCode('');
    setOtpInfo('');
    setSignupError('');
  }

  // Handle Signup — requires verified email OTP token; creates account & logs in immediately
  async function handleSignup(e) {
    e.preventDefault();
    setSignupError('');
    if (!emailVerified || !verificationToken) {
      setSignupError('Please verify your email address with OTP first.');
      return;
    }
    const pwd = signupPassword.trim();
    if (pwd.length < 6) {
      setSignupError('Password must be at least 6 characters.');
      return;
    }

    setSignupLoading(true);
    try {
      const cleanUsername = username.trim();
      const cleanEmail = email.trim().toLowerCase();
      const cleanPhone = phone.trim();
      const cleanOrgName = (orgName || username).trim();
      const cleanOrgState = orgState.trim();
      if (!cleanOrgState) {
        setSignupError('Please select your State of Registration.');
        setSignupLoading(false);
        return;
      }

      if (cleanEmail && cleanUsername) {
        try {
          const namesMap = JSON.parse(localStorage.getItem('billdesk_user_names') || '{}');
          namesMap[cleanEmail] = cleanUsername;
          localStorage.setItem('billdesk_user_names', JSON.stringify(namesMap));
        } catch (_e) { }
      }

      const apiRes = await api.signup({
        username: cleanUsername,
        contactName: cleanUsername,
        email: cleanEmail,
        phone: cleanPhone,
        orgName: cleanOrgName,
        orgState: cleanOrgState,
        password: pwd,
        verificationToken,
      });

      const session = apiRes?.data;
      if (session?.token) {
        localStorage.setItem('billdesk_auth_token', session.token);
        localStorage.setItem('billdesk_org_id', session.org?.orgId || apiRes.orgId || 'default');
        localStorage.setItem('billdesk_org_state', cleanOrgState);
        localStorage.setItem('billdesk_user', JSON.stringify(session.user));
        localStorage.setItem('billdesk_org', JSON.stringify(session.org));
        if (session.permissions) {
          localStorage.setItem('billdesk_permissions', JSON.stringify(session.permissions));
        }
        if (session.userOrganizations) {
          localStorage.setItem('billdesk_user_orgs', JSON.stringify(session.userOrganizations));
        }

        try {
          await api.updateSettings({
            org_name: cleanOrgName,
            org_state: cleanOrgState,
            org_phone: cleanPhone,
            org_email: cleanEmail,
          });
        } catch (_e) { }

        onLoginSuccess({
          token: session.token,
          user: session.user,
          org: session.org,
          permissions: session.permissions,
          userOrganizations: session.userOrganizations,
          mustChangePassword: false,
        });
        return;
      }

      throw new Error(apiRes?.error || 'Failed to create account.');
    } catch (err) {
      setSignupError(err.message || 'Failed to create account. Please try again.');
    } finally {
      setSignupLoading(false);
    }
  }

  function handleResetForgotState(prefillEmail = '') {
    setResetEmail(prefillEmail);
    setResetOtp('');
    setResetOtpSent(false);
    setResetChallengeToken('');
    setResetToken('');
    setResetEmailVerified(false);
    setResetNewPassword('');
    setResetConfirmPassword('');
    setResetError('');
    setResetInfo('');
  }

  function handleForgotPassword(e) {
    e.preventDefault();
    const candidate = loginUserId.includes('@') ? loginUserId.trim() : '';
    handleResetForgotState(candidate);
    setLoginError('');
    setLoginSuccessMsg('');
    setTab('forgot');
  }

  async function handleSendResetOtp() {
    setResetError('');
    setResetInfo('');
    const cleanEmail = resetEmail.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setResetError('Please enter your registered email address.');
      return;
    }

    setResetOtpLoading(true);
    try {
      const res = await api.sendResetOtp(cleanEmail);
      setResetOtpSent(true);
      setResetEmailVerified(false);
      setResetChallengeToken(res.challengeToken || '');
      setResetToken('');
      if (res._devOtp) {
        setResetInfo(`OTP sent (Dev preview: ${res._devOtp})`);
      } else {
        setResetInfo(`Password reset code sent to ${cleanEmail}.`);
      }
    } catch (err) {
      setResetError(err.message || 'Failed to send password reset OTP.');
    } finally {
      setResetOtpLoading(false);
    }
  }

  async function handleVerifyResetOtp() {
    setResetError('');
    setResetInfo('');
    const cleanEmail = resetEmail.trim().toLowerCase();
    const cleanOtp = resetOtp.replace(/\D/g, '').trim();
    if (cleanOtp.length !== 6) {
      setResetError('Please enter the 6-digit OTP sent to your email.');
      return;
    }

    setResetOtpLoading(true);
    try {
      const res = await api.verifyResetOtp(cleanEmail, cleanOtp, resetChallengeToken);
      setResetToken(res.resetToken);
      setResetEmailVerified(true);
      setResetInfo('OTP verified! Enter your new password below.');
    } catch (err) {
      setResetError(err.message || 'Invalid or expired OTP.');
    } finally {
      setResetOtpLoading(false);
    }
  }

  async function handleResetPasswordSubmit(e) {
    e.preventDefault();
    setResetError('');
    if (!resetEmailVerified || !resetToken) {
      setResetError('Please verify your email with OTP first.');
      return;
    }
    if (resetNewPassword.length < 6) {
      setResetError('New password must be at least 6 characters.');
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      setResetError('New password and confirm password do not match.');
      return;
    }

    setResetLoading(true);
    try {
      const cleanEmail = resetEmail.trim().toLowerCase();
      await api.resetPassword({
        email: cleanEmail,
        newPassword: resetNewPassword,
        confirmPassword: resetConfirmPassword,
        resetToken,
      });
      setLoginUserId(cleanEmail);
      setLoginPassword('');
      setLoginError('');
      setLoginSuccessMsg('Password reset successfully! Log in with your new password.');
      handleResetForgotState('');
      setTab('login');
    } catch (err) {
      setResetError(err.message || 'Failed to reset password.');
    } finally {
      setResetLoading(false);
    }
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
              <span className="wb-brand-badge">A WolkenSafe Product</span>
            </div>
          </div>

          {/* Center Main Headline */}
          <div className="wb-hero-content">
            <h1 className="wb-hero-headline">
              Send and<br />
              receive invoice<br />
              is now super easy.
            </h1>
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

              {loginSuccessMsg && !loginError && (
                <div
                  className="wb-alert-box"
                  style={{
                    background: '#ecfdf5',
                    border: '1px solid #a7f3d0',
                    color: '#065f46',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    fontSize: '0.825rem',
                    marginBottom: '1rem',
                  }}
                >
                  <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
                  <span>{loginSuccessMsg}</span>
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
                    setLoginUserId('');
                    setLoginPassword('');
                    setLoginError('');
                    setSignupError('');
                    handleResetEmailVerification();
                  }}
                >
                  Create Account
                </button>
              </div>
            </div>
          ) : tab === 'forgot' ? (
            /* FORGOT PASSWORD VIEW */
            <div>
              <div className="wb-form-header">
                <h2 className="wb-form-title">Reset Password</h2>
                <p className="wb-form-subtitle">
                  {resetEmailVerified
                    ? 'Set a new password for your account'
                    : 'Enter your registered email to receive a 6-digit OTP'}
                </p>
              </div>

              {resetError && (
                <div className="wb-alert-box error">
                  <AlertCircle size={18} style={{ flexShrink: 0 }} />
                  <span>{resetError}</span>
                </div>
              )}

              {resetInfo && !resetError && (
                <div
                  className="wb-alert-box"
                  style={{
                    background: '#ecfdf5',
                    border: '1px solid #a7f3d0',
                    color: '#065f46',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    fontSize: '0.825rem',
                    marginBottom: '1rem',
                  }}
                >
                  <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
                  <span>{resetInfo}</span>
                </div>
              )}

              <form onSubmit={handleResetPasswordSubmit}>
                <div className="wb-notch-field" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <label className="wb-notch-label">Registered Email</label>
                  <input
                    type="email"
                    className="wb-notch-input"
                    placeholder="name@company.com"
                    value={resetEmail}
                    onChange={(e) => {
                      setResetEmail(e.target.value);
                      if (resetOtpSent || resetEmailVerified) {
                        setResetOtpSent(false);
                        setResetEmailVerified(false);
                        setResetChallengeToken('');
                        setResetToken('');
                        setResetOtp('');
                        setResetInfo('');
                      }
                    }}
                    disabled={resetEmailVerified}
                    required
                    autoFocus
                  />
                  {!resetEmailVerified ? (
                    <button
                      type="button"
                      className="wb-submit-btn"
                      onClick={handleSendResetOtp}
                      disabled={resetOtpLoading || !resetEmail.trim()}
                      style={{ width: 'auto', whiteSpace: 'nowrap', padding: '0 14px', height: '44px', fontSize: '0.825rem' }}
                    >
                      {resetOtpLoading ? 'Sending...' : resetOtpSent ? 'Resend OTP' : 'Send OTP'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleResetForgotState('')}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#2563eb',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        padding: '0 6px',
                      }}
                    >
                      Change
                    </button>
                  )}
                </div>

                {resetOtpSent && !resetEmailVerified && (
                  <div className="wb-notch-field" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <label className="wb-notch-label">6-Digit OTP</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      className="wb-notch-input"
                      placeholder="Enter 6-digit code"
                      value={resetOtp}
                      onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      style={{ letterSpacing: '0.2em', fontWeight: 700 }}
                      autoFocus
                    />
                    <button
                      type="button"
                      className="wb-submit-btn"
                      onClick={handleVerifyResetOtp}
                      disabled={resetOtpLoading || resetOtp.length !== 6}
                      style={{ width: 'auto', whiteSpace: 'nowrap', padding: '0 16px', height: '44px', fontSize: '0.825rem' }}
                    >
                      {resetOtpLoading ? 'Verifying...' : 'Verify OTP'}
                    </button>
                  </div>
                )}

                {resetEmailVerified && (
                  <>
                    <div className="wb-notch-field">
                      <label className="wb-notch-label">New Password</label>
                      <input
                        type={showResetPassword ? 'text' : 'password'}
                        className="wb-notch-input"
                        placeholder="Minimum 6 characters"
                        value={resetNewPassword}
                        onChange={(e) => setResetNewPassword(e.target.value)}
                        required
                      />
                      <button
                        type="button"
                        className="wb-eye-btn"
                        onClick={() => setShowResetPassword(!showResetPassword)}
                        title={showResetPassword ? 'Hide password' : 'Show password'}
                      >
                        {showResetPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>

                    <div className="wb-notch-field">
                      <label className="wb-notch-label">Confirm Password</label>
                      <input
                        type={showResetPassword ? 'text' : 'password'}
                        className="wb-notch-input"
                        placeholder="Re-enter new password"
                        value={resetConfirmPassword}
                        onChange={(e) => setResetConfirmPassword(e.target.value)}
                        required
                      />
                    </div>

                    <button
                      type="submit"
                      className="wb-submit-btn"
                      disabled={resetLoading}
                      style={{ marginTop: '0.5rem' }}
                    >
                      {resetLoading ? 'Resetting Password...' : 'Reset Password'}
                    </button>
                  </>
                )}
              </form>

              <div className="wb-footer-switch">
                <span>Remembered your password?</span>
                <button
                  type="button"
                  className="wb-switch-link"
                  onClick={() => {
                    setTab('login');
                    setLoginError('');
                    handleResetForgotState('');
                  }}
                >
                  Back to Login
                </button>
              </div>
            </div>
          ) : (
            /* SIGN UP VIEW */
            <div>
              <div className="wb-form-header">
                <h2 className="wb-form-title">Create Account</h2>
                <p className="wb-form-subtitle">
                  {emailVerified
                    ? 'Email verified — complete your account details'
                    : 'Verify your work email with a one-time password'}
                </p>
              </div>

              {signupError && (
                <div className="wb-alert-box error">
                  <AlertCircle size={18} style={{ flexShrink: 0 }} />
                  <span>{signupError}</span>
                </div>
              )}

              {otpInfo && !signupError && (
                <div
                  className="wb-alert-box"
                  style={{
                    background: '#ecfdf5',
                    border: '1px solid #a7f3d0',
                    color: '#065f46',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    fontSize: '0.825rem',
                    marginBottom: '1rem',
                  }}
                >
                  <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
                  <span>{otpInfo}</span>
                </div>
              )}

              <form onSubmit={handleSignup}>
                {/* Step 1: Work Email + OTP Verification */}
                <div className="wb-notch-field" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <label className="wb-notch-label">Work Email</label>
                  <input
                    type="email"
                    className="wb-notch-input"
                    placeholder="name@company.com"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (otpSent || emailVerified) {
                        setOtpSent(false);
                        setEmailVerified(false);
                        setVerificationToken('');
                        setOtpCode('');
                        setOtpInfo('');
                      }
                    }}
                    disabled={emailVerified}
                    required
                    autoFocus
                  />
                  {!emailVerified ? (
                    <button
                      type="button"
                      className="wb-submit-btn"
                      onClick={handleSendOtp}
                      disabled={otpLoading || !email.trim()}
                      style={{ width: 'auto', whiteSpace: 'nowrap', padding: '0 14px', height: '44px', fontSize: '0.825rem' }}
                    >
                      {otpLoading ? 'Sending...' : otpSent ? 'Resend OTP' : 'Send OTP'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleResetEmailVerification}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#2563eb',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        padding: '0 6px',
                      }}
                    >
                      Change
                    </button>
                  )}
                </div>

                {otpSent && !emailVerified && (
                  <div className="wb-notch-field" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <label className="wb-notch-label">6-Digit OTP</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      className="wb-notch-input"
                      placeholder="Enter 6-digit code"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      style={{ letterSpacing: '0.2em', fontWeight: 700 }}
                      autoFocus
                    />
                    <button
                      type="button"
                      className="wb-submit-btn"
                      onClick={handleVerifyOtp}
                      disabled={otpLoading || otpCode.length !== 6}
                      style={{ width: 'auto', whiteSpace: 'nowrap', padding: '0 16px', height: '44px', fontSize: '0.825rem' }}
                    >
                      {otpLoading ? 'Verifying...' : 'Verify OTP'}
                    </button>
                  </div>
                )}

                {/* Step 2: Account Details (unlocked once email is verified) */}
                {emailVerified && (
                  <>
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
                      />
                    </div>

                    {/* Phone Number */}
                    <div className="wb-notch-field">
                      <label className="wb-notch-label">Phone Number</label>
                      <input
                        type="tel"
                        className="wb-notch-input"
                        placeholder="+91 9876543210"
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
                        <option value="">Select State...</option>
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
                        placeholder="Minimum 6 characters"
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
                  </>
                )}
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
      </div>
    </div>
  );
}
