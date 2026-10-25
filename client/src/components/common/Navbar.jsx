import React, { useState } from 'react';
import {
  Layers,
  Building2,
  LogOut,
  LogIn,
  KeyRound,
  User,
  ChevronDown,
  Menu,
} from 'lucide-react';

export default function Navbar({
  onBrandClick,
  currentUser,
  currentOrg,
  onOpenAuth,
  onLogout,
  onOpenChangePassword,
  onToggleMobileSidebar,
}) {
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);

  return (
    <header className="top-navbar-container no-print">
      <div className="top-navbar-inner">
        {/* LEFT: ONLY Branding to BillDesk */}
        <div className="top-navbar-brand-group">
          {/* Mobile hamburger toggle to open vertical sidebar on smaller screens */}
          {onToggleMobileSidebar && (
            <button
              type="button"
              className="btn btn-icon btn-secondary mobile-sidebar-toggle"
              onClick={onToggleMobileSidebar}
              aria-label="Toggle navigation menu"
            >
              <Menu size={18} />
            </button>
          )}

          <div
            className="brand-logo-badge"
            onClick={onBrandClick}
            style={{ cursor: onBrandClick ? 'pointer' : 'default' }}
            title="BillDesk Home"
          >
            <Layers size={20} />
          </div>

          <div
            className="brand-title-box"
            onClick={onBrandClick}
            style={{ cursor: onBrandClick ? 'pointer' : 'default' }}
          >
            <span className="top-brand-name">BillDesk</span>
            <span className="top-brand-subtitle">Enterprise Invoicing</span>
          </div>
        </div>

        {/* RIGHT: OPPOSITE TO BILLDESK BRANDING — Login Organization Name & User Profile */}
        <div className="top-navbar-right-group">
          {/* 1. Login Organization Name */}
          {currentOrg ? (
            <div
              className="top-org-badge"
              title={`Organization ID: ${currentOrg.orgId}`}
            >
              {currentOrg.logo ? (
                <img
                  src={currentOrg.logo}
                  alt={currentOrg.orgName}
                  className="top-org-logo"
                />
              ) : (
                <div className="top-org-icon-fallback">
                  <Building2 size={14} />
                </div>
              )}
              <div className="top-org-info">
                <span className="top-org-label">ORGANIZATION</span>
                <span className="top-org-name">{currentOrg.orgName}</span>
              </div>
            </div>
          ) : (
            <div className="top-guest-badge">
              <span className="top-guest-dot" />
              <span>Demo Workspace</span>
            </div>
          )}

          {/* 2. User Profile (or Sign In / Register) */}
          {currentUser ? (
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="top-user-profile-btn"
                onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                aria-expanded={userDropdownOpen}
              >
                <div className="top-user-avatar">
                  {currentUser.logo || currentOrg?.logo ? (
                    <img
                      src={currentUser.logo || currentOrg?.logo}
                      alt="Avatar"
                      className="top-user-avatar-img"
                    />
                  ) : (
                    <User size={15} />
                  )}
                </div>
                <div className="top-user-text">
                  <span className="top-user-name">
                    {currentUser.contactName || currentUser.username || currentUser.userId || 'Account'}
                  </span>
                  <span className="top-user-role">
                    {currentUser.role || 'Admin'}
                  </span>
                </div>
                <ChevronDown size={14} color="#94a3b8" />
              </button>

              {/* Profile Dropdown Menu */}
              {userDropdownOpen && (
                <div className="top-user-dropdown-menu">
                  <div className="dropdown-profile-header">
                    <div style={{ fontWeight: 700, fontSize: '0.875rem', color: 'var(--text-main)' }}>
                      {currentUser.contactName || currentUser.username || currentOrg?.orgName}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                      {currentUser.userId}
                    </div>
                    {currentOrg && (
                      <div className="dropdown-org-tag">
                        <Building2 size={12} />
                        <span>{currentOrg.orgName}</span>
                      </div>
                    )}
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
