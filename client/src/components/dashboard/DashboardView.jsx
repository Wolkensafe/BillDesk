import React from 'react';
import {
  IndianRupee,
  Clock,
  FileSpreadsheet,
  FileText,
  Boxes,
  AlertTriangle,
  Plus,
  ArrowRight,
  Eye,
  CheckCircle2,
  Database,
  Layers,
  ArrowUpRight,
} from 'lucide-react';
import { formatCurrency } from '../../utils/formatters';

export default function DashboardView({
  dashboardData,
  systemStatus,
  onOpenCreate,
  onViewDoc,
  setActiveTab,
}) {
  // Extract exact requested properties from API
  const totalInvoiced = dashboardData?.totalInvoiced ?? 0;
  const outstanding = dashboardData?.outstanding ?? 0;
  const numberOfEstimates = dashboardData?.numberOfEstimates ?? 0;
  const numberOfMemos = dashboardData?.numberOfMemos ?? 0;
  const stockValue = dashboardData?.stockValue ?? 0;
  const lowStockCount = dashboardData?.lowStockCount ?? 0;
  const recentDocuments = dashboardData?.recentDocuments || [];
  const lowStockAlertList = dashboardData?.lowStockAlertList || [];

  const isGoogleSheets = systemStatus?.isGoogleSheetsConnected;

  function getDocTypeBadge(type) {
    const t = String(type || '').toUpperCase();
    if (t === 'INVOICE') return <span className="badge badge-info">Invoice</span>;
    if (t === 'ESTIMATE') return <span className="badge badge-pending">Estimate</span>;
    if (t === 'MEMO') return <span className="badge badge-converted">Memo</span>;
    return <span className="badge">{type}</span>;
  }

  return (
    <div>
      {/* Banner if Google Sheets not yet connected */}
      {!isGoogleSheets && (
        <div className="banner banner-warning">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Database size={20} />
            <div>
              <strong>Demo & Test Mode Active:</strong> Running with pre-seeded data in memory.
              To connect your live Google Sheet, add <code>service-account.json</code> and set <code>SHEET_ID</code> in <code>server/.env</code>.
            </div>
          </div>
        </div>
      )}

      {/* Top Welcome Header & Quick Action Buttons */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.75rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.65rem', fontWeight: 800 }}>Business Dashboard</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '2px' }}>
            Real-time financial overview, stock valuation, and documents synced from Google Sheets.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button className="btn btn-primary" onClick={() => onOpenCreate('INVOICE')}>
            <Plus size={16} /> New Invoice
          </button>
          <button className="btn btn-secondary" onClick={() => onOpenCreate('ESTIMATE')}>
            <Plus size={16} /> New Estimate
          </button>
          <button className="btn btn-secondary" onClick={() => onOpenCreate('MEMO')}>
            <Plus size={16} /> New Memo
          </button>
        </div>
      </div>

      {/* 6 Key Stat Cards Grid: 3 columns x 2 rows for clear readable spacing */}
      <div className="stats-grid">
        {/* 1. Total Invoiced */}
        <div className="stat-card">
          <div className="stat-icon indigo">
            <IndianRupee size={22} />
          </div>
          <div className="stat-content">
            <span className="stat-label">Total Invoiced</span>
            <span className="stat-value">{formatCurrency(totalInvoiced)}</span>
            <span className="stat-subtext">Lifetime billed amount</span>
          </div>
        </div>

        {/* 2. Outstanding (unpaid) */}
        <div className="stat-card">
          <div className={`stat-icon ${outstanding > 0 ? 'amber' : 'green'}`}>
            <Clock size={22} />
          </div>
          <div className="stat-content">
            <span className="stat-label">Outstanding (Unpaid)</span>
            <span className="stat-value" style={{ color: outstanding > 0 ? 'var(--color-warning)' : 'inherit' }}>
              {formatCurrency(outstanding)}
            </span>
            <span className="stat-subtext">Pending payment</span>
          </div>
        </div>

        {/* 3. Stock Value */}
        <div className="stat-card">
          <div className="stat-icon green">
            <Boxes size={22} />
          </div>
          <div className="stat-content">
            <span className="stat-label">Stock Value</span>
            <span className="stat-value">{formatCurrency(stockValue)}</span>
            <span className="stat-subtext">Total inventory worth</span>
          </div>
        </div>

        {/* 4. Number of Estimates */}
        <div className="stat-card">
          <div className="stat-icon amber">
            <FileSpreadsheet size={22} />
          </div>
          <div className="stat-content">
            <span className="stat-label">Number of Estimates</span>
            <span className="stat-value">{numberOfEstimates}</span>
            <span className="stat-subtext">Quotations issued</span>
          </div>
        </div>

        {/* 5. Number of Memos */}
        <div className="stat-card">
          <div className="stat-icon indigo" style={{ background: '#f5f3ff', color: '#7c3aed' }}>
            <FileText size={22} />
          </div>
          <div className="stat-content">
            <span className="stat-label">Number of Memos</span>
            <span className="stat-value">{numberOfMemos}</span>
            <span className="stat-subtext">Delivery notes</span>
          </div>
        </div>

        {/* 6. Low Stock Count */}
        <div className="stat-card">
          <div className={`stat-icon ${lowStockCount > 0 ? 'rose' : 'green'}`}>
            <AlertTriangle size={22} />
          </div>
          <div className="stat-content">
            <span className="stat-label">Low Stock Count</span>
            <span className="stat-value" style={{ color: lowStockCount > 0 ? 'var(--color-danger)' : 'inherit' }}>
              {lowStockCount}
            </span>
            <span className="stat-subtext">Items requiring restock</span>
          </div>
        </div>
      </div>

      {/* Main 2-Column Dashboard Body */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.7fr 1fr', gap: '1.5rem', alignItems: 'start' }}>
        {/* Section 7: Recent 6 Documents */}
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Recent Documents (Last 6)</h2>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Latest Invoices, Estimates, and Memos</p>
            </div>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => setActiveTab('invoices')}
            >
              View Invoices <ArrowRight size={14} />
            </button>
          </div>

          <div className="table-container" style={{ border: 'none' }}>
            <table>
              <thead>
                <tr>
                  <th style={{ whiteSpace: 'nowrap' }}>Doc No</th>
                  <th style={{ whiteSpace: 'nowrap' }}>Type</th>
                  <th>Customer</th>
                  <th style={{ whiteSpace: 'nowrap' }}>Date</th>
                  <th style={{ whiteSpace: 'nowrap' }}>Status</th>
                  <th style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>Total</th>
                  <th style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {recentDocuments.length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                      No documents created yet.
                    </td>
                  </tr>
                ) : (
                  recentDocuments.map((doc) => (
                    <tr key={doc.doc_id || doc.doc_no}>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <span style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--color-primary)' }}>
                          {doc.doc_no}
                        </span>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>{getDocTypeBadge(doc.doc_type)}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{doc.customer_name}</div>
                      </td>
                      <td style={{ color: 'var(--text-secondary)', fontSize: '0.825rem', whiteSpace: 'nowrap' }}>
                        {doc.doc_date || 'N/A'}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <span className={`badge badge-${String(doc.status).toLowerCase()}`}>
                          {doc.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 800, whiteSpace: 'nowrap' }}>
                        {formatCurrency(doc.total)}
                      </td>
                      <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                        <button
                          className="btn btn-icon btn-secondary btn-sm"
                          onClick={() => onViewDoc(doc.doc_id)}
                          title="View / Print Document"
                        >
                          <Eye size={14} />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Section 8: Low Stock Alert List */}
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertTriangle size={18} color="var(--color-danger)" /> Low Stock Alert List
              </h2>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Products at or below minimum threshold</p>
            </div>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => setActiveTab('inventory')}
            >
              Manage <ArrowRight size={14} />
            </button>
          </div>

          {lowStockAlertList.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--color-success)' }}>
              <CheckCircle2 size={36} style={{ margin: '0 auto 0.5rem auto' }} />
              <div style={{ fontWeight: 700 }}>All stock levels healthy!</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                No products are currently at or below minimum stock threshold.
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {lowStockAlertList.map((p) => (
                <div
                  key={p.product_id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.85rem 1rem',
                    background: '#fff1f2',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid #fecdd3',
                    borderLeft: '4px solid var(--color-danger)',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{p.name}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                      ID: <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{p.product_id}</span> • Min: {p.min_stock} {p.unit}
                    </div>
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--color-danger)' }}>
                      {p.stock_qty} <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>{p.unit}</span>
                    </div>
                    <span className="badge badge-low" style={{ fontSize: '0.65rem', marginTop: '2px' }}>
                      Restock Alert
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
