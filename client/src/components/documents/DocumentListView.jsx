import React, { useState, useEffect } from 'react';
import { Plus, Search, Eye, ArrowRightCircle, Download, Edit2, CheckCircle } from 'lucide-react';
import { api } from '../../api';
import { formatCurrency } from '../../utils/formatters';
import BulkExportModal from './BulkExportModal';

export default function DocumentListView({
  docType = 'INVOICE',
  onOpenCreate,
  onViewDoc,
  onEditDoc,
  onDocUpdated,
  refreshTrigger,
  canDo = () => true,
}) {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState('ALL');

  const modKey = docType === 'INVOICE' ? 'invoices' : docType === 'ESTIMATE' ? 'estimates' : 'memos';

  useEffect(() => {
    loadDocuments();
  }, [docType, refreshTrigger]);

  async function loadDocuments() {
    setLoading(true);
    try {
      const res = await api.getDocuments(docType);
      setDocuments(res.data || []);
    } catch (err) {
      console.error('Failed to load documents:', err);
    } finally {
      setLoading(false);
    }
  }

  async function handleConvert(docId) {
    if (!window.confirm('Convert this estimate to an official invoice? This will deduct inventory stock.')) {
      return;
    }
    try {
      const res = await api.convertEstimate(docId);
      alert(res.data?.message || 'Converted successfully!');
      loadDocuments();
      if (onDocUpdated) onDocUpdated();
    } catch (err) {
      alert(`Conversion error: ${err.message}`);
    }
  }

  async function handleTogglePaid(item) {
    if (!item || item.status === 'CANCELLED') return;
    const nextStatus = String(item.status || '').toUpperCase() === 'PAID' ? 'PENDING' : 'PAID';
    try {
      await api.updateDocumentStatus(item.doc_id, nextStatus);
      setDocuments((prev) =>
        prev.map((d) =>
          d.doc_id === item.doc_id
            ? { ...d, status: nextStatus, balance_due: nextStatus === 'PAID' ? 0 : d.total }
            : d
        )
      );
      if (onDocUpdated) onDocUpdated();
    } catch (err) {
      alert(`Failed to update status: ${err.message}`);
    }
  }

  // Filter documents
  const filtered = documents.filter((d) => {
    const matchesSearch =
      (d.doc_no && d.doc_no.toLowerCase().includes(search.toLowerCase())) ||
      (d.customer_name && d.customer_name.toLowerCase().includes(search.toLowerCase()));

    const matchesStatus =
      statusFilter === 'ALL' || d.status.toUpperCase() === statusFilter.toUpperCase();

    return matchesSearch && matchesStatus;
  });

  const title =
    docType === 'INVOICE'
      ? 'Invoices'
      : docType === 'ESTIMATE'
      ? 'Estimates / Quotations'
      : 'Cash Memos';

  const statuses =
    docType === 'INVOICE'
      ? ['ALL', 'PAID', 'PENDING', 'CANCELLED']
      : docType === 'ESTIMATE'
      ? ['ALL', 'PENDING', 'CONVERTED', 'ACCEPTED']
      : ['ALL', 'ACTIVE', 'SETTLED'];

  return (
    <div>
      {/* Page Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 800 }}>{title}</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginTop: '2px' }}>
            {docType === 'INVOICE'
              ? 'Issue bills, deduct stock, and track payment receipts.'
              : docType === 'ESTIMATE'
              ? 'Send quotes to clients with 1-click conversion to stock-deducting invoices.'
              : 'Issue small thermal cash memo bills linked with inventory (not counted as tax invoices).'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setIsExportOpen(true)}
            title={`Export all ${title.toLowerCase()} to Excel or PDF`}
          >
            <Download size={16} /> Export All
          </button>

          {canDo(modKey, 'create') && (
            <button
              className="btn btn-primary"
              onClick={() => onOpenCreate(docType)}
            >
              <Plus size={16} /> New {docType === 'INVOICE' ? 'Invoice' : docType === 'ESTIMATE' ? 'Estimate' : 'Cash Memo'}
            </button>
          )}
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="card" style={{ padding: '1rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          {/* Status Pills */}
          <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '4px' }}>
            {statuses.map((st) => (
              <button
                key={st}
                className={`btn btn-sm ${statusFilter === st ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setStatusFilter(st)}
              >
                {st}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div style={{ position: 'relative', width: '280px', maxWidth: '100%' }}>
            <Search
              size={16}
              style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
            />
            <input
              type="text"
              className="form-input"
              style={{ paddingLeft: '32px' }}
              placeholder={`Search ${docType.toLowerCase()}s...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="table-container">
        <table>
          <thead>
            <tr>
              <th style={{ whiteSpace: 'nowrap' }}>Document No</th>
              <th>Customer</th>
              <th style={{ whiteSpace: 'nowrap' }}>Date</th>
              <th style={{ whiteSpace: 'nowrap' }}>Status</th>
              <th style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>Total</th>
              <th style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="6" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  Loading {title.toLowerCase()}...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan="6" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  No {docType.toLowerCase()}s found. Click "New {docType}" to create one!
                </td>
              </tr>
            ) : (
              filtered.map((item) => (
                <tr key={item.doc_id}>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <span style={{ fontWeight: 700, color: 'var(--color-primary)', fontFamily: 'monospace', fontSize: '0.925rem' }}>
                      {item.doc_no}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{item.customer_name}</div>
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                      {item.doc_date || 'N/A'}
                    </span>
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <span className={`badge badge-${item.status.toLowerCase()}`}>
                      {item.status}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 800, whiteSpace: 'nowrap' }}>
                    {formatCurrency(item.total)}
                  </td>
                  <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'inline-flex', gap: '6px' }}>
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => onViewDoc(item.doc_id)}
                        title="View / Print"
                      >
                        <Eye size={14} /> View
                      </button>

                      {(docType === 'INVOICE' || docType === 'MEMO') && item.status !== 'CANCELLED' && canDo(modKey, 'edit') && onEditDoc && (
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => onEditDoc(item.doc_id)}
                          title={`Edit ${docType === 'MEMO' ? 'Cash Memo' : 'Invoice'}`}
                        >
                          <Edit2 size={14} /> Edit
                        </button>
                      )}

                      {docType === 'INVOICE' && item.status !== 'CANCELLED' && canDo('invoices', 'mark_paid') && (
                        <button
                          type="button"
                          className={`btn btn-sm ${String(item.status || '').toUpperCase() === 'PAID' ? 'btn-success' : 'btn-secondary'}`}
                          onClick={() => handleTogglePaid(item)}
                          title={String(item.status || '').toUpperCase() === 'PAID' ? 'Paid (click to mark as Pending)' : 'Mark as Paid'}
                          aria-label={String(item.status || '').toUpperCase() === 'PAID' ? 'Paid' : 'Mark as Paid'}
                        >
                          <CheckCircle size={14} />
                        </button>
                      )}

                      {docType === 'ESTIMATE' && item.status !== 'CONVERTED' && canDo('estimates', 'convert_to_invoice') && (
                        <button
                          className="btn btn-success btn-sm"
                          onClick={() => handleConvert(item.doc_id)}
                          title="Convert to Invoice"
                        >
                          <ArrowRightCircle size={14} /> Convert
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <BulkExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        docType={docType}
      />
    </div>
  );
}
