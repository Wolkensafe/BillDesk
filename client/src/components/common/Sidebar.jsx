import React from 'react';
import {
  LayoutDashboard,
  BarChart3,
  Receipt,
  FileSpreadsheet,
  FileText,
  Boxes,
  Plus,
  Settings,
  Layers,
  X,
} from 'lucide-react';

export default function Sidebar({
  activeTab,
  setActiveTab,
  onOpenNewDoc,
  mobileOpen = false,
  onCloseMobile,
  canDo = () => true,
  canView = () => true,
}) {

  const allNavItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'invoices', label: 'Invoices', icon: Receipt },
    { id: 'estimates', label: 'Estimates', icon: FileSpreadsheet },
    { id: 'memos', label: 'Cash Memos', icon: FileText },
    { id: 'inventory', label: 'Inventory', icon: Boxes },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  // Filter navigation items by permission (must have 'view' permission on module)
  const navItems = allNavItems.filter((item) => canView(item.id === 'analytics' ? 'dashboard' : item.id));

  function handleItemClick(tabId) {
    setActiveTab(tabId);
    if (onCloseMobile) onCloseMobile();
  }

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {mobileOpen && (
        <div
          className="sidebar-mobile-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside className={`app-sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
        {/* Mobile Close Button (shown only when opened as mobile drawer) */}
        <div className="sidebar-mobile-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div className="brand-logo-badge" style={{ width: '28px', height: '28px' }}>
              <Layers size={16} />
            </div>
            <span style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--text-main)' }}>
              BillDesk
            </span>
          </div>
          <button
            type="button"
            className="btn btn-icon btn-secondary"
            onClick={onCloseMobile}
            style={{ width: '32px', height: '32px' }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Primary Action: New Invoice (Requires invoices.create permission) */}
        {canDo('invoices', 'create') && (
          <div className="sidebar-primary-action">
            <button
              type="button"
              className="btn btn-primary sidebar-action-btn"
              onClick={() => {
                if (onCloseMobile) onCloseMobile();
                onOpenNewDoc('INVOICE');
              }}
            >
              <Plus size={18} strokeWidth={2.5} />
              <span>New Invoice</span>
            </button>
          </div>
        )}

        {/* Vertical Navigation Items */}
        <div className="sidebar-nav-section">
          <div className="sidebar-nav-title">MAIN NAVIGATION</div>
          <nav className="sidebar-nav-list">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`sidebar-nav-item ${isActive ? 'active' : ''}`}
                  onClick={() => handleItemClick(item.id)}
                >
                  <Icon size={18} className="sidebar-nav-icon" />
                  <span className="sidebar-nav-label">{item.label}</span>
                  {isActive && <span className="sidebar-nav-indicator" />}
                </button>
              );
            })}
          </nav>
        </div>
      </aside>
    </>
  );
}
