import React, { useState, useEffect } from 'react';
import { Printer, ArrowRightCircle, CheckCircle, FileText, Download } from 'lucide-react';
import Modal from '../common/Modal';
import { api } from '../../api';
import { formatCurrency } from '../../utils/formatters';

export default function DocumentPreviewModal({
  isOpen,
  onClose,
  documentId,
  onDocUpdated,
}) {
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (isOpen && documentId) {
      loadDocument();
    } else {
      setDoc(null);
    }
  }, [isOpen, documentId]);

  async function loadDocument() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getDocument(documentId);
      setDoc(res.data);
    } catch (err) {
      setError(err.message || 'Failed to load document');
    } finally {
      setLoading(false);
    }
  }

  async function handleConvertEstimate() {
    if (!doc || doc.doc_type !== 'ESTIMATE') return;
    if (!window.confirm(`Convert Estimate ${doc.doc_no} into an official Invoice? This will deduct inventory stock.`)) {
      return;
    }

    setActionLoading(true);
    try {
      const res = await api.convertEstimate(doc.doc_id);
      alert(res.data?.message || 'Estimate converted to Invoice successfully!');
      if (onDocUpdated) onDocUpdated();
      onClose();
    } catch (err) {
      alert(`Conversion failed: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleStatusChange(newStatus) {
    if (!doc) return;
    setActionLoading(true);
    try {
      await api.updateDocumentStatus(doc.doc_id, newStatus);
      await loadDocument();
      if (onDocUpdated) onDocUpdated();
    } catch (err) {
      alert(`Failed to update status: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  }

  function handlePrint() {
    const originalTitle = document.title;
    try {
      const biller = (doc?.customer_name || 'Customer')
        .replace(/[^a-zA-Z0-9_\-\s]/g, '')
        .trim()
        .replace(/\s+/g, '_');
      const today = new Date().toISOString().split('T')[0];
      const customFilename = `${biller}_${today}`;
      document.title = customFilename;
      window.print();
    } finally {
      setTimeout(() => {
        document.title = originalTitle;
      }, 1000);
    }
  }

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={doc ? `${doc.doc_type} Preview: ${doc.doc_no}` : 'Document Preview'}
      size="large"
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }} className="no-print">
          <div>
            {doc && doc.doc_type === 'ESTIMATE' && doc.status !== 'CONVERTED' && (
              <button
                type="button"
                className="btn btn-success"
                onClick={handleConvertEstimate}
                disabled={actionLoading}
              >
                <ArrowRightCircle size={16} /> Convert to Invoice (Deducts Stock)
              </button>
            )}

            {doc && doc.doc_type === 'INVOICE' && doc.status !== 'CANCELLED' && (
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <button
                  type="button"
                  className={`btn ${doc.status === 'PAID' ? 'btn-secondary' : 'btn-success'}`}
                  onClick={() => handleStatusChange(doc.status === 'PAID' ? 'PENDING' : 'PAID')}
                  disabled={actionLoading}
                >
                  <CheckCircle size={16} /> {doc.status === 'PAID' ? 'Mark as Pending' : 'Mark as Paid'}
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    const confirmed = window.confirm(
                      `Are you sure you want to cancel Invoice ${doc.doc_no}?\n\nThis will mark the invoice as CANCELLED and restore the deducted items back to inventory stock. The invoice number will remain locked.`
                    );
                    if (confirmed) handleStatusChange('CANCELLED');
                  }}
                  disabled={actionLoading}
                >
                  Cancel Invoice
                </button>
              </div>
            )}
            {doc && doc.doc_type === 'INVOICE' && doc.status === 'CANCELLED' && (
              <span className="badge badge-cancelled" style={{ fontSize: '0.9rem' }}>
                CANCELLED
              </span>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button type="button" className="btn btn-secondary" onClick={handlePrint}>
              <Printer size={16} /> Print / Save PDF
            </button>
            <button type="button" className="btn btn-primary" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      }
    >
      {loading && <div style={{ padding: '2rem', textAlign: 'center' }}>Loading document details...</div>}
      {error && <div className="banner banner-warning">{error}</div>}

      {doc && (
        <div className="invoice-printable" style={{ padding: '1rem', position: 'relative', overflow: 'hidden' }}>
          {doc.status === 'CANCELLED' && (
            <div className="invoice-cancelled-watermark" aria-hidden="true">
              CANCELLED
            </div>
          )}
          {/* Top Brand & Metadata Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid var(--border-light)', paddingBottom: '1.5rem', marginBottom: '1.5rem' }}>
            <div>
              <div style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--color-primary)', letterSpacing: '-0.03em' }}>
                BillDesk
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                Business Management & Inventory ERP
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                Powered by WolkenSafe
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '1.25rem', fontWeight: 800 }}>{doc.doc_type}</div>
              <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--color-primary)' }}>
                {doc.doc_no}
              </div>
              <div style={{ marginTop: '0.5rem' }}>
                <span className={`badge badge-${doc.status.toLowerCase()}`}>
                  {doc.status}
                </span>
              </div>
            </div>
          </div>

          {/* Bill-to and Dates info */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem', marginBottom: '2rem' }}>
            <div>
              <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700, letterSpacing: '0.04em' }}>
                Billed To
              </div>
              <div style={{ fontSize: '1.1rem', fontWeight: 700, marginTop: '4px' }}>
                {doc.customer_name}
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700, letterSpacing: '0.04em' }}>
                Date Issued
              </div>
              <div style={{ fontSize: '1rem', fontWeight: 600, marginTop: '4px' }}>
                {doc.doc_date || 'N/A'}
              </div>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="table-container" style={{ marginBottom: '1.5rem', border: '1px solid var(--border-light)' }}>
            <table>
              <thead>
                <tr>
                  <th style={{ width: '10%' }}>Product ID</th>
                  <th style={{ width: '19%' }}>Description</th>
                  <th style={{ width: '6%', textAlign: 'center' }}>Qty</th>
                  <th style={{ width: '10%', textAlign: 'right' }}>Price</th>
                  <th style={{ width: '7%', textAlign: 'center' }}>Disc</th>
                  <th style={{ width: '6%', textAlign: 'center' }}>GST</th>
                  <th style={{ width: '10%', textAlign: 'right' }}>Base Price</th>
                  {doc.tax_type === 'INTER_STATE' || doc.igst > 0 ? (
                    <th style={{ width: '14%', textAlign: 'right' }}>IGST</th>
                  ) : (
                    <>
                      <th style={{ width: '11%', textAlign: 'right' }}>CGST</th>
                      <th style={{ width: '11%', textAlign: 'right' }}>SGST</th>
                    </>
                  )}
                  <th style={{ width: '13%', textAlign: 'right' }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {doc.items && doc.items.filter((i) => i && (i.product_id || String(i.product_name || '').trim()) && (parseFloat(i.qty) || 0) > 0).length > 0 ? (
                  doc.items
                    .filter((i) => i && (i.product_id || String(i.product_name || '').trim()) && (parseFloat(i.qty) || 0) > 0)
                    .map((item, idx) => {
                    const lineTotal = item.line_total || (item.qty * item.unit_price) || 0;
                    const itemGst = item.gst_rate !== undefined ? item.gst_rate : (doc.tax_pct || 18);
                    const itemTax = lineTotal * (itemGst / 100);
                    const itemBase = Math.round((lineTotal - itemTax) * 100) / 100;
                    const halfRate = (itemGst / 2).toFixed(itemGst % 2 === 0 ? 0 : 1);
                    const isInterState = doc.tax_type === 'INTER_STATE' || doc.igst > 0;
                    const itemCgst = isInterState ? 0 : Math.round((itemTax / 2) * 100) / 100;
                    const itemSgst = isInterState ? 0 : Math.round((itemTax - itemCgst) * 100) / 100;
                    const itemIgst = isInterState ? Math.round(itemTax * 100) / 100 : 0;

                    return (
                      <tr key={idx}>
                        <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{item.product_id || '—'}</td>
                        <td style={{ fontWeight: 600 }}>{item.product_name}</td>
                        <td style={{ textAlign: 'center' }}>{item.qty}</td>
                        <td style={{ textAlign: 'right' }}>{formatCurrency(item.unit_price)}</td>
                        <td style={{ textAlign: 'center', color: item.discount_pct > 0 ? 'var(--color-success)' : 'var(--text-muted)', fontWeight: item.discount_pct > 0 ? 600 : 400 }}>
                          {item.discount_pct > 0 ? `${item.discount_pct}%` : '—'}
                        </td>
                        <td style={{ textAlign: 'center' }}>{itemGst}%</td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatCurrency(itemBase)}</td>
                        {isInterState ? (
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ fontWeight: 600 }}>{formatCurrency(itemIgst)}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{itemGst}%</div>
                          </td>
                        ) : (
                          <>
                            <td style={{ textAlign: 'right' }}>
                              <div style={{ fontWeight: 600 }}>{formatCurrency(itemCgst)}</div>
                              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{halfRate}%</div>
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <div style={{ fontWeight: 600 }}>{formatCurrency(itemSgst)}</div>
                              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{halfRate}%</div>
                            </td>
                          </>
                        )}
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatCurrency(lineTotal)}</td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={doc.tax_type === 'INTER_STATE' || doc.igst > 0 ? 8 : 9} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>
                      No items recorded.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Totals Section */}
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <div style={{ width: '320px', display: 'flex', flexDirection: 'column', gap: '0.5rem', background: '#f8fafc', padding: '1.25rem', borderRadius: 'var(--radius-lg)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Total Base Price:</span>
                <span style={{ fontWeight: 600 }}>{formatCurrency(doc.taxable_amount || ((doc.total || doc.subtotal || 0) - (doc.tax_amount || 0)))}</span>
              </div>
              {(doc.discount_amount > 0 || doc.discount_pct > 0) && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', color: 'var(--color-success)' }}>
                  <span>{doc.discount_pct > 0 ? `Discount (${doc.discount_pct}%):` : 'Total Discount:'}</span>
                  <span>-{formatCurrency(doc.discount_amount || 0)}</span>
                </div>
              )}
              {((doc.tax_amount > 0) || (doc.cgst > 0) || (doc.igst > 0)) && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
                  <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Total Taxes:</span>
                  <span style={{ fontWeight: 600, color: '#334155' }}>+{formatCurrency(doc.tax_amount || ((doc.cgst || 0) + (doc.sgst || 0) + (doc.igst || 0)))}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.35rem', fontWeight: 800, marginTop: '0.5rem', borderTop: '2px solid var(--border-light)', paddingTop: '0.5rem', color: 'var(--color-primary)' }}>
                <span>Total Amount:</span>
                <span>{formatCurrency(doc.total)}</span>
              </div>
            </div>
          </div>

          {/* Footer note */}
          <div style={{ marginTop: '2.5rem', paddingTop: '1rem', borderTop: '1px solid var(--border-light)', fontSize: '0.75rem', color: 'var(--text-muted)', textAlign: 'center' }}>
            Thank you for your business. For any questions regarding this {doc.doc_type.toLowerCase()}, please contact us.
          </div>
        </div>
      )}
    </Modal>
  );
}
