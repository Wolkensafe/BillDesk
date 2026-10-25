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
import ChangePasswordModal from './components/auth/ChangePasswordModal';
import AdminApprovalsModal from './components/auth/AdminApprovalsModal';
import { api } from './api';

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
  const [mustChangePassword, setMustChangePassword] = useState(() => {
    return localStorage.getItem('billdesk_must_change_pwd') === 'true';
  });

  // Dedicated Auth Page state
  const [isAuthPageOpen, setIsAuthPageOpen] = useState(false);
  const [authPageInitialTab, setAuthPageInitialTab] = useState('login');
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
  const [createModalType, setCreateModalType] = useState('INVOICE');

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
  }, [refreshTrigger]);

  function handleTriggerRefresh() {
    setRefreshTrigger((prev) => prev + 1);
  }

  function handleOpenCreate(type = 'INVOICE') {
    setCreateModalType(type);
    setIsCreateModalOpen(true);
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
    localStorage.setItem('billdesk_must_change_pwd', data.mustChangePassword ? 'true' : 'false');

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

  function handleLogout() {
    localStorage.removeItem('billdesk_auth_token');
    localStorage.removeItem('billdesk_org_id');
    localStorage.removeItem('billdesk_user');
    localStorage.removeItem('billdesk_org');
    localStorage.removeItem('billdesk_must_change_pwd');

    setCurrentUser(null);
    setCurrentOrg(null);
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
        />

        <main className="app-main-content">
          {/* If viewing a specific document, render the dedicated View Page */}
          {viewingDocId ? (
            <DocumentViewPage
              documentId={viewingDocId}
              onBack={handleBackFromDoc}
              onDocUpdated={handleTriggerRefresh}
            />
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView
                  dashboardData={dashboardData}
                  systemStatus={systemStatus}
                  onOpenCreate={handleOpenCreate}
                  onViewDoc={handleViewDoc}
                  setActiveTab={handleTabChange}
                />
              )}

              {activeTab === 'invoices' && (
                <DocumentListView
                  docType="INVOICE"
                  onOpenCreate={handleOpenCreate}
                  onViewDoc={handleViewDoc}
                  refreshTrigger={refreshTrigger}
                />
              )}

              {activeTab === 'estimates' && (
                <DocumentListView
                  docType="ESTIMATE"
                  onOpenCreate={handleOpenCreate}
                  onViewDoc={handleViewDoc}
                  refreshTrigger={refreshTrigger}
                />
              )}

              {activeTab === 'memos' && (
                <DocumentListView
                  docType="MEMO"
                  onOpenCreate={handleOpenCreate}
                  onViewDoc={handleViewDoc}
                  refreshTrigger={refreshTrigger}
                />
              )}

              {activeTab === 'inventory' && (
                <InventoryView refreshTrigger={refreshTrigger} />
              )}

              {activeTab === 'settings' && (
                <SettingsView onSettingsSaved={handleTriggerRefresh} />
              )}
            </>
          )}
        </main>
      </div>

      {/* Create Document Modal */}
      <DocumentCreateModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        initialType={createModalType}
        onSuccess={(newDoc) => {
          handleTriggerRefresh();
          handleViewDoc(newDoc.doc_id);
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
