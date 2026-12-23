import React, { useState, useRef, useEffect } from 'react';
import {
  Building2,
  LogOut,
  LogIn,
  KeyRound,
  User,
  Shield,
  ChevronDown,
  Check,
} from 'lucide-react';

function getDisplayName(user) {
  if (!user) return 'User';
  // Check local signup names cache first if stored
  const emailLower = (user.email || '').toLowerCase().trim();
  if (emailLower) {
    try {
      const namesMap = JSON.parse(localStorage.getItem('billdesk_user_names') || '{}');
      if (namesMap[emailLower]) return namesMap[emailLower];
    } catch (_e) {}
  }

  // Prioritize explicit human name fields
  const directName =
    user.name ||
    user.contactName ||
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    user.user_metadata?.contactName ||
    user.user_metadata?.username ||
    user.username;

  if (directName && typeof directName === 'string' && directName.trim()) {
    return directName.trim();
  }

  // Check if member in org_members
  if (user.employeeId) {
    return user.employeeId;
  }

  // Fallback: If only email exists, extract and format human-friendly name from email
  if (user.email) {
    const localPart = user.email.split('@')[0].replace(/[0-9_.-]+$/, '');
    if (localPart) {
      return localPart
        .split(/[._-]+/)
        .filter(Boolean)
        .map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
        .join(' ');
    }
    return user.email.split('@')[0];
  }

  return 'User';
}

function getUserInitials(user) {
  if (!user) return 'BD';
  const displayName = getDisplayName(user);
  if (!displayName) return 'BD';

  // Split on whitespace or separators
  const parts = displayName.replace(/[^a-zA-Z0-9\s._-]/g, '').trim().split(/[\s._-]+/).filter(Boolean);

  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  if (parts.length === 1 && parts[0].length >= 2) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (displayName.slice(0, 2) || 'BD').toUpperCase();
}

function getCleanOrgName(currentOrg) {
  if (!currentOrg) return 'My Organization';
  const name = currentOrg.orgName || currentOrg.name || '';
  if (name && !/^[0-9a-f-]{36}$/i.test(name.trim())) {
    return name.trim();
  }
  return 'WolkenSafe Technologies Pvt Ltd';
}

export default function Navbar({
  onBrandClick,
  currentUser,
  currentOrg,
  userOrganizations = [],
  onSwitchOrg,
  onOpenOrgSelection,
  onOpenAuth,
  onLogout,
  onOpenChangePassword,
}) {
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [orgDropdownOpen, setOrgDropdownOpen] = useState(false);

  const userMenuRef = useRef(null);
  const orgMenuRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setUserDropdownOpen(false);
      }
      if (orgMenuRef.current && !orgMenuRef.current.contains(event.target)) {
        setOrgDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const cleanOrgName = getCleanOrgName(currentOrg);
  const displayName = getDisplayName(currentUser);
  const initials = getUserInitials(currentUser);
  const profileImage = [currentUser?.logo, currentOrg?.logo, currentOrg?.logo_url].find(
    (src) => typeof src === 'string' && (src.startsWith('data:image/') || src.startsWith('http'))
  );
  const isOwner = currentUser?.role === 'owner' || currentUser?.role === 'ORG_ADMIN' || (!currentUser?.memberId && currentUser?.role !== 'viewer' && currentUser?.role !== 'accountant' && currentUser?.role !== 'manager' && currentUser?.role !== 'admin');
  const displayRole = currentUser?.role ? currentUser.role.charAt(0).toUpperCase() + currentUser.role.slice(1) : (isOwner ? 'Owner' : 'Member');

  return (
    <header className="top-navbar-container no-print">
      <div className="top-navbar-inner">
        {/* LEFT: ONLY Branding to BillDesk */}
        <div className="top-navbar-brand-group">
          <div
            className="brand-logo-badge"
            onClick={onBrandClick}
            style={{ cursor: onBrandClick ? 'pointer' : 'default' }}
            title="BillDesk Home"
          >
            <svg width="24" height="24" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <path d="M4 13H11" stroke="white" strokeWidth="2.75" strokeLinecap="round" />
              <path d="M2 18H13" stroke="white" strokeWidth="2.75" strokeLinecap="round" />
              <path d="M5 23H10" stroke="white" strokeWidth="2.75" strokeLinecap="round" />
              <rect x="14" y="6" width="17" height="24" rx="3.5" stroke="white" strokeWidth="2.75" fill="none" />
              <line x1="18.5" y1="12" x2="26.5" y2="12" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
              <line x1="18.5" y1="17" x2="26.5" y2="17" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
              <line x1="18.5" y1="22" x2="23" y2="22" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </div>

          <div
            className="brand-title-box"
            onClick={onBrandClick}
            style={{ cursor: onBrandClick ? 'pointer' : 'default', justifyContent: 'center' }}
          >
            <span className="top-brand-name">BillDesk</span>
          </div>
        </div>

        {/* RIGHT: OPPOSITE TO BILLDESK BRANDING — Login Organization Name & User Profile */}
        <div className="top-navbar-right-group">
          {/* 1. Login Organization Name: ONLY bold text, no box, no border */}
          {currentOrg ? (
            <div style={{ position: 'relative' }} ref={orgMenuRef}>
              <div
                title={`Organization: ${cleanOrgName}${userOrganizations.length > 1 ? ' (Click to switch organization)' : ''}`}
                style={{
                  cursor: userOrganizations.length > 1 ? 'pointer' : 'default',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px 6px',
                  background: 'transparent',
                  border: 'none',
                }}
                onClick={() => {
                  if (userOrganizations.length > 1) {
                    setOrgDropdownOpen(!orgDropdownOpen);
                    setUserDropdownOpen(false);
                  }
                }}
              >
                {/* Organization Name in BOLD with NO box or semi-transparent border */}
                <span
                  style={{
                    fontSize: '0.95rem',
                    fontWeight: 800,
                    color: '#ffffff',
                    letterSpacing: '0.02em',
                    maxWidth: '220px',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {cleanOrgName}
                </span>

                {userOrganizations.length > 1 && (
                  <ChevronDown size={14} color="#94a3b8" />
                )}
              </div>

              {/* Multi-Organization Switcher Dropdown */}
              {orgDropdownOpen && userOrganizations.length > 1 && (
                <div
                  className="top-user-dropdown-menu"
                  style={{ minWidth: '220px', left: 0, right: 'auto' }}
                >
                  <div className="dropdown-profile-header">
                    <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                      Switch Organization
                    </div>
                  </div>
                  {userOrganizations.map((o) => {
                    const isSelected = o.orgId === currentOrg.orgId;
                    const isOrgSelectedOwner = o.role === 'owner' || (!o.role && isOwner);
                    return (
                      <button
                        key={o.orgId}
                        type="button"
                        className="dropdown-menu-item"
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontWeight: isSelected ? 600 : 400,
                          backgroundColor: isSelected ? 'var(--bg-muted)' : 'transparent',
                        }}
                        onClick={() => {
                          setOrgDropdownOpen(false);
                          if (onSwitchOrg) onSwitchOrg(o);
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <Building2 size={14} color="var(--color-primary)" />
                          <div style={{ textAlign: 'left' }}>
                            <div>{o.orgName}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                              {isOrgSelectedOwner ? 'Owner' : `Member (${o.role || 'Member'})`}
                            </div>
                          </div>
                        </div>
                        {isSelected && <Check size={14} color="var(--color-primary)" />}
                      </button>
                    );
                  })}
                  {onOpenOrgSelection && (
                    <div style={{ borderTop: '1px solid var(--border-light)', padding: '4px' }}>
                      <button
                        type="button"
                        className="dropdown-menu-item"
                        style={{ fontSize: '0.8rem', color: 'var(--color-primary)', fontWeight: 600, width: '100%' }}
                        onClick={() => {
                          setOrgDropdownOpen(false);
                          onOpenOrgSelection();
                        }}
                      >
                        <Building2 size={13} style={{ marginRight: '6px' }} /> View All Workspaces...
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="top-guest-badge">
              <span className="top-guest-dot" />
              <span>Demo Workspace</span>
            </div>
          )}

          {/* 2. User Profile: Circular Avatar with Two Initial Letters (Increased by 30%, no outer box/border) */}
          {currentUser ? (
            <div style={{ position: 'relative' }} ref={userMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setUserDropdownOpen(!userDropdownOpen);
                  setOrgDropdownOpen(false);
                }}
                aria-expanded={userDropdownOpen}
                title={displayName}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  background: 'transparent',
                  border: 'none',
                  padding: '2px',
                  borderRadius: '50%',
                  cursor: 'pointer',
                  color: '#ffffff',
                  outline: 'none',
                  transition: 'transform 0.15s ease',
                }}
              >
                <div
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '50%',
                    background: profileImage ? '#ffffff' : 'linear-gradient(135deg, #4f46e5 0%, #3730a3 100%)',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    fontSize: '1rem',
                    letterSpacing: '0.04em',
                    boxShadow: '0 2px 6px rgba(0, 0, 0, 0.25)',
                    flexShrink: 0,
                    overflow: 'hidden',
                  }}
                >
                  {profileImage ? (
                    <img
                      src={profileImage}
                      alt={displayName}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }}
                    />
                  ) : (
                    initials
                  )}
                </div>
                <ChevronDown size={14} color="#94a3b8" />
              </button>

              {/* Profile Dropdown Menu */}
              {userDropdownOpen && (
                <div
                  className="top-user-dropdown-menu"
                  style={{ minWidth: '240px', right: 0 }}
                >
                  <div className="dropdown-profile-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                      <div
                        style={{
                          width: '40px',
                          height: '40px',
                          borderRadius: '50%',
                          background: profileImage ? '#ffffff' : 'linear-gradient(135deg, #4f46e5 0%, #3730a3 100%)',
                          color: '#ffffff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 800,
                          fontSize: '0.95rem',
                          flexShrink: 0,
                          boxShadow: '0 2px 5px rgba(79, 70, 229, 0.3)',
                          overflow: 'hidden',
                        }}
                      >
                        {profileImage ? (
                          <img
                            src={profileImage}
                            alt={displayName}
                            style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }}
                          />
                        ) : (
                          initials
                        )}
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontWeight: 700,
                            fontSize: '0.925rem',
                            color: 'var(--text-main)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {displayName}
                        </div>
                      </div>
                    </div>

                    <div style={{ fontSize: '0.775rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '3px', borderTop: '1px solid var(--border-light)', paddingTop: '8px', marginTop: '6px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <Building2 size={12} color="var(--color-primary)" />
                        <span style={{ fontWeight: 600 }}>{cleanOrgName}</span>
                      </div>
                      {currentUser.employeeId && (
                        <div style={{ fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                          Employee ID: {currentUser.employeeId}
                        </div>
                      )}
                      {currentUser.email && (
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.725rem' }}>
                          {currentUser.email}
                        </div>
                      )}
                    </div>
                  </div>

                  {onOpenChangePassword && (
                    <button
                      type="button"
                      className="dropdown-menu-item"
                      onClick={() => {
                        setUserDropdownOpen(false);
                        onOpenChangePassword();
                      }}
                    >
                      <KeyRound size={15} />
                      <span>Change Password</span>
                    </button>
                  )}

                  <button
                    type="button"
                    className="dropdown-menu-item danger"
                    onClick={() => {
                      setUserDropdownOpen(false);
                      onLogout();
                    }}
                  >
                    <LogOut size={15} />
                    <span>Log Out</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-primary top-signin-btn"
              onClick={() => onOpenAuth && onOpenAuth('login')}
            >
              <LogIn size={15} />
              <span>Sign In / Register</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
