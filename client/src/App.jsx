import React, { useState, useEffect } from 'react';
import Navbar from './components/common/Navbar';
import Sidebar from './components/common/Sidebar';
import DashboardView from './components/dashboard/DashboardView';
import DocumentListView from './components/documents/DocumentListView';
import InventoryView from './components/inventory/InventoryView';
import SettingsView from './components/settings/SettingsView';
import DocumentCreateModal from './components/documents/DocumentCreateModal';
import DocumentViewPage from './components/documents/DocumentViewPage';
import AuthModal from './components/auth/AuthModal';
import AuthPage from './components/auth/AuthPage';
import OrgSelectionScreen from './components/auth/OrgSelectionScreen';
import AccessDeniedView from './components/common/AccessDeniedView';
import ChangePasswordModal from './components/auth/ChangePasswordModal';
import AdminApprovalsModal from './components/auth/AdminApprovalsModal';
import { api } from './api';
import { createClient } from './utils/supabase/client';
import { usePermissions } from './hooks/usePermissions';

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [systemStatus, setSystemStatus] = useState(null);
  const [dashboardData, setDashboardData] = useState(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Authentication State
  const [currentUser, setCurrentUser] = useState(() => {
    const saved = localStorage.getItem('billdesk_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [currentOrg, setCurrentOrg] = useState(() => {
    const saved = localStorage.getItem('billdesk_org');
    return saved ? JSON.parse(saved) : null;
  });
  const [permissions, setPermissions] = useState(() => {
    const saved = localStorage.getItem('billdesk_permissions');
    return saved ? JSON.parse(saved) : null;
  });
  const [userOrganizations, setUserOrganizations] = useState(() => {
    const saved = localStorage.getItem('billdesk_user_orgs');
    return saved ? JSON.parse(saved) : [];
  });
  const [mustChangePassword, setMustChangePassword] = useState(() => {
    return localStorage.getItem('billdesk_must_change_pwd') === 'true';
  });

  // Dedicated Auth Page state
  const [isAuthPageOpen, setIsAuthPageOpen] = useState(false);
  const [authPageInitialTab, setAuthPageInitialTab] = useState('login');
  // Organization Selection Screen state (when user belongs to >1 org)
  const [showOrgSelectScreen, setShowOrgSelectScreen] = useState(false);
  // Guest mode toggle (only true if user explicitly clicks "Explore Demo Workspace")
  const [isGuestMode, setIsGuestMode] = useState(false);

  // Mobile sidebar drawer state
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Modals state
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isAdminApprovalsOpen, setIsAdminApprovalsOpen] = useState(false);
  const [urlApprovalMessage, setUrlApprovalMessage] = useState(null);

  // Document View Page state
  const [viewingDocId, setViewingDocId] = useState(null);

  // Document Create Modal state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState(null);
  const [createModalType, setCreateModalType] = useState('INVOICE');

  // RBAC Permission Helper
  const { canDo, canView } = usePermissions(permissions, currentUser, isGuestMode);

  async function loadPermissionsAndOrgs() {
    if (!currentUser && !isGuestMode) return;
    try {
      const [permRes, orgsRes] = await Promise.allSettled([
        api.getMyPermissions(),
        api.getMyOrganizations(),
      ]);
      if (permRes.status === 'fulfilled' && permRes.value?.data?.permissions) {
        setPermissions(permRes.value.data.permissions);
        localStorage.setItem('billdesk_permissions', JSON.stringify(permRes.value.data.permissions));
      }
      if (orgsRes.status === 'fulfilled' && orgsRes.value?.data) {
        setUserOrganizations(orgsRes.value.data);
        localStorage.setItem('billdesk_user_orgs', JSON.stringify(orgsRes.value.data));
      }
    } catch (_e) {
      // ignore network glitches
    }
  }

  async function handleSwitchOrg(targetOrg) {
    setCurrentOrg(targetOrg);
    localStorage.setItem('billdesk_org', JSON.stringify(targetOrg));
    localStorage.setItem('billdesk_org_id', targetOrg.orgId);

    // Update currentUser's role for this organization if present
    if (currentUser && targetOrg.role) {
      const updatedUser = { ...currentUser, role: targetOrg.role };
      setCurrentUser(updatedUser);
      localStorage.setItem('billdesk_user', JSON.stringify(updatedUser));
    }

    // Refresh permissions for the newly active organization
    try {
      const permRes = await api.getMyPermissions();
      if (permRes?.data?.permissions) {
        setPermissions(permRes.data.permissions);
        localStorage.setItem('billdesk_permissions', JSON.stringify(permRes.data.permissions));
      }
    } catch (_e) {
      // ignore
    }

    handleTriggerRefresh();
  }

  async function checkUrlApprovalToken() {
    const params = new URLSearchParams(window.location.search);
    const approveToken = params.get('approve_token');
    if (approveToken) {
      try {
        const res = await api.approveOrg(approveToken);
        if (res.success) {
          setUrlApprovalMessage({
            type: 'success',
            text: `🎉 Organization "${res.org?.orgName}" approved! Login with default password: admin123`,
          });
          // Remove param from URL cleanly
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      } catch (err) {
        setUrlApprovalMessage({
          type: 'error',
          text: `Approval failed: ${err.message}`,
        });
      }
    }
  }

  async function loadAppStatus() {
    try {
      const res = await api.getStatus();
      setSystemStatus(res.data);
    } catch (err) {
      console.error('Status check error:', err);
    }
  }

  async function loadDashboard() {
    try {
      const res = await api.getDashboard();
      setDashboardData(res.data);
    } catch (err) {
      console.error('Dashboard load error:', err);
    }
  }

  useEffect(() => {
    loadAppStatus();
    loadDashboard();
    checkUrlApprovalToken();
    loadPermissionsAndOrgs();

    // Supabase auth state listener & auto-refresher
    const supabase = createClient();
    const { data: authListener } = supabase?.auth?.onAuthStateChange((event, session) => {
      // Do not overwrite an active local team member or org session
      const existingToken = localStorage.getItem('billdesk_auth_token');
      const existingUserStr = localStorage.getItem('billdesk_user');
      let existingUser = null;
      try { existingUser = existingUserStr ? JSON.parse(existingUserStr) : null; } catch (_e) {}
      const isTeamMemberSession = Boolean(existingUser?.memberId || (existingToken && !existingToken.includes('.')));

      if (isTeamMemberSession) {
        return; // Preserve team member session
      }

      if (session?.access_token) {
        localStorage.setItem('billdesk_auth_token', session.access_token);
        if (session.user) {
          localStorage.setItem('billdesk_user', JSON.stringify(session.user));
          setCurrentUser(session.user);
        }
      } else if (event === 'SIGNED_OUT') {
        localStorage.removeItem('billdesk_auth_token');
        localStorage.removeItem('billdesk_user');
        localStorage.removeItem('billdesk_permissions');
        localStorage.removeItem('billdesk_user_orgs');
        setCurrentUser(null);
        setPermissions(null);
        setUserOrganizations([]);
      }
    }) || { data: { subscription: null } };

    // Listen for auth-expired event from API requests
    const handleAuthExpired = () => {
      setIsAuthPageOpen(true);
      setAuthPageInitialTab('login');
    };
    window.addEventListener('billdesk:auth-expired', handleAuthExpired);

    // Listen for forced global logout event
    const handleGlobalLogout = () => {
      handleLogout();
    };
    window.addEventListener('billdesk:force-logout', handleGlobalLogout);

    return () => {
      authListener?.subscription?.unsubscribe();
      window.removeEventListener('billdesk:auth-expired', handleAuthExpired);
      window.removeEventListener('billdesk:force-logout', handleGlobalLogout);
    };
  }, [refreshTrigger]);

  function handleTriggerRefresh() {
    setRefreshTrigger((prev) => prev + 1);
  }

  function handleOpenCreate(type = 'INVOICE') {
    setEditingDoc(null);
    setCreateModalType(type);
    setIsCreateModalOpen(true);
  }

  async function handleOpenEditDoc(docOrId) {
    if (!docOrId) return;
    if (typeof docOrId === 'object' && docOrId.doc_id && Array.isArray(docOrId.items)) {
      setEditingDoc(docOrId);
      setCreateModalType(docOrId.doc_type || 'INVOICE');
      setIsCreateModalOpen(true);
      return;
    }
    const id = typeof docOrId === 'object' ? docOrId.doc_id : docOrId;
    try {
      const res = await api.getDocument(id);
      if (res?.data) {
        setEditingDoc(res.data);
        setCreateModalType(res.data.doc_type || 'INVOICE');
        setIsCreateModalOpen(true);
      }
    } catch (err) {
      console.error('Failed to load document for editing:', err);
    }
  }

  function handleViewDoc(docId) {
    setViewingDocId(docId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleBackFromDoc() {
    setViewingDocId(null);
  }

  function handleTabChange(tabId) {
    setActiveTab(tabId);
    setViewingDocId(null);
  }

  function handleOpenAuth(initial = 'login') {
    setAuthPageInitialTab(initial);
    setIsGuestMode(false);
    setIsAuthPageOpen(true);
  }

  function handleLoginSuccess(data) {
    setCurrentUser(data.user);
    setCurrentOrg(data.org);
    setMustChangePassword(Boolean(data.mustChangePassword));

    localStorage.setItem('billdesk_user', JSON.stringify(data.user));
    localStorage.setItem('billdesk_org', JSON.stringify(data.org));
    localStorage.setItem('billdesk_org_id', data.org?.orgId || 'default');
    localStorage.setItem('billdesk_must_change_pwd', data.mustChangePassword ? 'true' : 'false');

    if (data.permissions) {
      setPermissions(data.permissions);
      localStorage.setItem('billdesk_permissions', JSON.stringify(data.permissions));
    }
    if (data.userOrganizations) {
      setUserOrganizations(data.userOrganizations);
      localStorage.setItem('billdesk_user_orgs', JSON.stringify(data.userOrganizations));
      if (data.userOrganizations.length > 1) {
        setShowOrgSelectScreen(true);
      }
    }

    setIsAuthModalOpen(false);
    setIsAuthPageOpen(false);
    setIsGuestMode(false);
    handleTriggerRefresh();
  }

  function handlePasswordChangeSuccess() {
    setMustChangePassword(false);
    localStorage.setItem('billdesk_must_change_pwd', 'false');
    alert('Password updated successfully! Welcome to your BillDesk workspace.');
  }

  function handleDismissPasswordChange() {
    setMustChangePassword(false);
    localStorage.setItem('billdesk_must_change_pwd', 'false');
    setActiveTab('dashboard');
  }

  function handleLogout() {
    try {
      const supabase = createClient();
      supabase?.auth?.signOut();
    } catch (_e) {}

    localStorage.removeItem('billdesk_auth_token');
    localStorage.removeItem('billdesk_org_id');
    localStorage.removeItem('billdesk_user');
    localStorage.removeItem('billdesk_org');
    localStorage.removeItem('billdesk_must_change_pwd');
    localStorage.removeItem('billdesk_permissions');
    localStorage.removeItem('billdesk_user_orgs');

    setCurrentUser(null);
    setCurrentOrg(null);
    setPermissions(null);
    setUserOrganizations([]);
    setMustChangePassword(false);
    setIsGuestMode(false);
    setIsAuthPageOpen(true);
    setAuthPageInitialTab('login');
    handleTriggerRefresh();
  }

  // DEFAULT LANDING PAGE: Render Login / Sign Up Page if unauthenticated (unless guest mode chosen)
  const isAuthLanding = (!currentUser && !isGuestMode) || isAuthPageOpen;

  if (isAuthLanding) {
    return (
      <>
        {/* URL Approval Notification Banner */}
        {urlApprovalMessage && (
          <div
            style={{
              backgroundColor: urlApprovalMessage.type === 'success' ? '#064e3b' : '#7f1d1d',
              borderBottom: `1px solid ${urlApprovalMessage.type === 'success' ? '#059669' : '#dc2626'}`,
              color: '#ffffff',
              padding: '12px 20px',
              fontSize: '0.9rem',
              fontWeight: 600,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              position: 'sticky',
              top: 0,
              zIndex: 200,
            }}
          >
            <span>{urlApprovalMessage.text}</span>
            <button
              onClick={() => setUrlApprovalMessage(null)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#fff', fontWeight: 'bold' }}
            >
              ✕
            </button>
          </div>
        )}
        <AuthPage
          initialTab={authPageInitialTab}
          onLoginSuccess={handleLoginSuccess}
          onBackToApp={() => {
            setIsAuthPageOpen(false);
            setIsGuestMode(true);
          }}
          onOpenAdminApprovals={() => setIsAdminApprovalsOpen(true)}
        />
        <AdminApprovalsModal
          isOpen={isAdminApprovalsOpen}
          onClose={() => setIsAdminApprovalsOpen(false)}
          onActionCompleted={handleTriggerRefresh}
        />
      </>
    );
  }

  // Flow 2: Multi-Organization Selection Screen
  if (currentUser && showOrgSelectScreen && userOrganizations.length > 1) {
    return (
      <OrgSelectionScreen
        organizations={userOrganizations}
        currentUser={currentUser}
        onSelectOrg={(selected) => {
          handleSwitchOrg(selected);
          setShowOrgSelectScreen(false);
          setActiveTab('dashboard');
        }}
        onLogout={handleLogout}
        onCancel={currentOrg ? () => setShowOrgSelectScreen(false) : null}
      />
    );
  }

  return (
    <div className="app-layout">
      {/* URL Approval Notification Banner */}
      {urlApprovalMessage && (
        <div
          style={{
            backgroundColor: urlApprovalMessage.type === 'success' ? '#ecfdf5' : '#fef2f2',
            borderBottom: `1px solid ${urlApprovalMessage.type === 'success' ? '#a7f3d0' : '#fecaca'}`,
            color: urlApprovalMessage.type === 'success' ? '#065f46' : '#991b1b',
            padding: '10px 20px',
            fontSize: '0.9rem',
            fontWeight: 600,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            position: 'sticky',
            top: 0,
            zIndex: 100,
          }}
        >
          <span>{urlApprovalMessage.text}</span>
          <button
            onClick={() => setUrlApprovalMessage(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', fontWeight: 'bold' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Top Ribbon Header: Only BillDesk branding on left, Org name & User Profile on right */}
      <Navbar
        onBrandClick={() => handleTabChange('dashboard')}
        currentUser={currentUser}
        currentOrg={currentOrg}
        userOrganizations={userOrganizations}
        onSwitchOrg={handleSwitchOrg}
        onOpenOrgSelection={() => setShowOrgSelectScreen(true)}
        onOpenAuth={(tab) => handleOpenAuth(tab || 'login')}
        onLogout={handleLogout}
        onOpenChangePassword={() => setMustChangePassword(true)}
        onToggleMobileSidebar={() => setMobileSidebarOpen((prev) => !prev)}
      />

      {/* Main Body Layout: Left Vertical Pane Sidebar + Right Main Content Area */}
      <div className="app-body-layout">
        <Sidebar
          activeTab={activeTab}
          setActiveTab={handleTabChange}
          onOpenNewDoc={handleOpenCreate}
          systemStatus={systemStatus}
          onRefresh={handleTriggerRefresh}
          onOpenAdminApprovals={() => setIsAdminApprovalsOpen(true)}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          canDo={canDo}
          canView={canView}
        />

        <main className="app-main-content">
          {/* If viewing a specific document, render the dedicated View Page */}
          {viewingDocId ? (
            <DocumentViewPage
              documentId={viewingDocId}
              onBack={handleBackFromDoc}
              onEditDoc={handleOpenEditDoc}
              onDocUpdated={handleTriggerRefresh}
              refreshTrigger={refreshTrigger}
              canDo={canDo}
            />
          ) : !canView(activeTab) ? (
            <AccessDeniedView
              moduleName={activeTab}
              onBackToDashboard={() => {
                const firstAllowed = ['dashboard', 'invoices', 'inventory', 'estimates', 'memos', 'settings'].find((t) => canView(t));
                handleTabChange(firstAllowed || 'dashboard');
              }}
            />
          ) : (
            <>
              {activeTab === 'dashboard' && canView('dashboard') && (
                <DashboardView
                  dashboardData={dashboardData}
                  systemStatus={systemStatus}
                  onOpenCreate={handleOpenCreate}
                  onViewDoc={handleViewDoc}
                  setActiveTab={handleTabChange}
                  canDo={canDo}
                />
              )}

              {activeTab === 'invoices' && canView('invoices') && (
                <DocumentListView
                  docType="INVOICE"
                  onOpenCreate={handleOpenCreate}
                  onViewDoc={handleViewDoc}
                  onEditDoc={handleOpenEditDoc}
                  refreshTrigger={refreshTrigger}
                  canDo={canDo}
                />
              )}

              {activeTab === 'estimates' && canView('estimates') && (
                <DocumentListView
                  docType="ESTIMATE"
                  onOpenCreate={handleOpenCreate}
                  onViewDoc={handleViewDoc}
                  refreshTrigger={refreshTrigger}
                  canDo={canDo}
                />
              )}

              {activeTab === 'memos' && canView('memos') && (
                <DocumentListView
                  docType="MEMO"
                  onOpenCreate={handleOpenCreate}
                  onViewDoc={handleViewDoc}
                  onEditDoc={handleOpenEditDoc}
                  refreshTrigger={refreshTrigger}
                  canDo={canDo}
                />
              )}

              {activeTab === 'inventory' && canView('inventory') && (
                <InventoryView refreshTrigger={refreshTrigger} canDo={canDo} />
              )}

              {activeTab === 'settings' && canView('settings') && (
                <SettingsView onSettingsSaved={handleTriggerRefresh} canDo={canDo} />
              )}
            </>
          )}
        </main>
      </div>

      {/* Create / Edit Document Modal */}
      <DocumentCreateModal
        isOpen={isCreateModalOpen}
        onClose={() => {
          setIsCreateModalOpen(false);
          setEditingDoc(null);
        }}
        initialType={createModalType}
        editingDoc={editingDoc}
        onSuccess={(savedDoc) => {
          setEditingDoc(null);
          handleTriggerRefresh();
          handleViewDoc(savedDoc.doc_id);
        }}
      />

      {/* Organization Sign In / Register Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onLoginSuccess={handleLoginSuccess}
        onOpenAdminApprovals={() => {
          setIsAuthModalOpen(false);
          setIsAdminApprovalsOpen(true);
        }}
      />

      {/* Mandatory First-Time Password Change Modal */}
      <ChangePasswordModal
        isOpen={mustChangePassword && Boolean(currentUser)}
        user={currentUser || {}}
        onSuccess={handlePasswordChangeSuccess}
        onClose={handleDismissPasswordChange}
      />

      {/* Admin Organization Approvals Portal */}
      <AdminApprovalsModal
        isOpen={isAdminApprovalsOpen}
        onClose={() => setIsAdminApprovalsOpen(false)}
        onActionCompleted={handleTriggerRefresh}
      />
    </div>
  );
}
