import React, { useState, useEffect } from 'react';
import {
  Printer,
  ArrowLeft,
  ArrowRightCircle,
  CheckCircle,
  AlertCircle,
} from 'lucide-react';
import { api } from '../../api';
import { formatCurrency, numberToWordsINR } from '../../utils/formatters';

export default function DocumentViewPage({
  documentId,
  onBack,
  onDocUpdated,
}) {
  const [doc, setDoc] = useState(null);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (documentId) {
      loadDocumentAndSettings();
    }
  }, [documentId]);

  async function loadDocumentAndSettings() {
    setLoading(true);
    setError(null);
    try {
      const [docRes, setRes] = await Promise.all([
        api.getDocument(documentId),
        api.getSettings(),
      ]);
      setDoc(docRes.data);
      setSettings(setRes.data || {});
    } catch (err) {
      setError(err.message || 'Failed to load document');
    } finally {
      setLoading(false);
    }
  }

  async function handleConvertEstimate() {
    if (!doc || doc.doc_type !== 'ESTIMATE') return;
    if (
      !window.confirm(
        `Convert Estimate ${doc.doc_no} into an official Invoice? This will deduct inventory stock.`
      )
    ) {
      return;
    }

    setActionLoading(true);
    try {
      const res = await api.convertEstimate(doc.doc_id);
      alert(res.data?.message || 'Estimate converted to Invoice successfully!');
      if (onDocUpdated) onDocUpdated();
      onBack();
    } catch (err) {
      alert(`Conversion failed: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleToggleStatus() {
    if (!doc) return;
    const newStatus = doc.status === 'PAID' ? 'PENDING' : 'PAID';
    setActionLoading(true);
    try {
      await api.updateDocumentStatus(doc.doc_id, newStatus);
      await loadDocumentAndSettings();
      if (onDocUpdated) onDocUpdated();
    } catch (err) {
      alert(`Failed to update status: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  }

  function handlePrint() {
    window.print();
  }

  if (loading) {
    return (
      <div style={{ padding: '4rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
        <div style={{ fontSize: '1.1rem', fontWeight: 600 }}>Loading invoice details...</div>
      </div>
    );
  }

  if (error || !doc) {
    return (
      <div style={{ padding: '2rem 1rem' }}>
        <button className="btn btn-secondary" onClick={onBack} style={{ marginBottom: '1rem' }}>
          <ArrowLeft size={16} /> Back to Documents
        </button>
        <div className="banner banner-warning">
          <AlertCircle size={18} />
          <span>{error || 'Document could not be found.'}</span>
        </div>
      </div>
    );
  }

  const isInvoice = doc.doc_type === 'INVOICE';
  const isEstimate = doc.doc_type === 'ESTIMATE';

  // Organization settings & fallback placeholders
  const brandColor = settings?.brand_color?.trim() || '#0B2F93';
  const orgName = settings?.org_name?.trim() || 'Your Company Name';
  const orgAddress = settings?.org_address?.trim() || 'Street, City, State, PIN, Country';
  const orgGstin = settings?.org_gstin?.trim() || 'Your GSTIN';
  const orgState = settings?.org_state?.trim() || 'Delhi';
  const orgPhone = settings?.org_phone?.trim();
  const orgEmail = settings?.org_email?.trim();
  const logoUrl =
    settings?.logo_url && (settings.logo_url.startsWith('http') || settings.logo_url.startsWith('data:'))
      ? settings.logo_url
      : null;

  // Document details & fallbacks
  const customerName = doc.customer_name?.trim() || 'Walk-in Customer';
  const billingAddress = doc.billing_address?.trim() || doc.address?.trim() || 'Your address here';
  const shippingAddress = doc.shipping_address?.trim() || billingAddress;
  const customerGstin = doc.customer_gstin?.trim();
  const placeOfSupply = doc.place_of_supply?.trim() || orgState;
  const termsText = doc.terms?.trim() || settings?.terms?.trim() || 'Full payment is due upon receipt of this invoice.';
  const notesText = settings?.notes?.trim() || 'Thanks for your business.';

  // Tax calculation & state comparison
  const isInterState =
    doc.tax_type === 'INTER_STATE' ||
    (orgState && placeOfSupply && orgState.toLowerCase() !== placeOfSupply.toLowerCase());

  const subtotal = doc.subtotal !== undefined ? doc.subtotal : (doc.total || 0);
  const discountAmount = doc.discount_amount || (subtotal * ((doc.discount_pct || 0) / 100));
  const cgstAmount = doc.cgst !== undefined ? doc.cgst : (isInterState ? 0 : (doc.tax_amount || 0) / 2);
  const sgstAmount = doc.sgst !== undefined ? doc.sgst : (isInterState ? 0 : (doc.tax_amount || 0) / 2);
  const igstAmount = doc.igst !== undefined ? doc.igst : (isInterState ? (doc.tax_amount || 0) : 0);

  const balanceDue =
    doc.balance_due !== undefined
      ? doc.balance_due
      : doc.status === 'PAID'
      ? 0
      : doc.total;

  const amountInWords = numberToWordsINR(doc.total);

  return (
    <div className="document-view-container">
      {/* Non-Printable Header & Actions Bar */}
      <div className="no-print doc-action-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" onClick={onBack}>
            <ArrowLeft size={16} /> Back
          </button>
          <div>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
              Viewing {doc.doc_type}
            </span>
            <div style={{ fontSize: '1.25rem', fontWeight: 800 }}>{doc.doc_no}</div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          {isEstimate && doc.status !== 'CONVERTED' && (
            <button
              type="button"
              className="btn btn-success"
              onClick={handleConvertEstimate}
              disabled={actionLoading}
            >
              <ArrowRightCircle size={16} /> Convert to Invoice (Deducts Stock)
            </button>
          )}

          {isInvoice && (
            <button
              type="button"
              className={`btn ${doc.status === 'PAID' ? 'btn-secondary' : 'btn-success'}`}
              onClick={handleToggleStatus}
              disabled={actionLoading}
            >
              <CheckCircle size={16} />
              {doc.status === 'PAID' ? 'Mark as Pending' : 'Mark as Paid'}
            </button>
          )}

          <button
            type="button"
            className="btn btn-primary"
            onClick={handlePrint}
            style={{ backgroundColor: brandColor }}
            id="print-invoice-btn"
          >
            <Printer size={16} /> Download PDF / Print
          </button>
        </div>
      </div>

      {/* Clean Printable Invoice Document — Matching Reference Design */}
      <div className="printable-sheet-wrapper">
        <div className="ref-invoice-sheet" id="printable-invoice">
          
          {/* 1. TOP BAND in brand color with white text */}
          <div className="ref-top-band" style={{ backgroundColor: brandColor }}>
            <div className="ref-top-band-left">
              <h1 className="ref-word-invoice">
                {doc.doc_type === 'INVOICE' ? 'INVOICE' : doc.doc_type}
              </h1>
            </div>

            <div className="ref-top-band-right">
              {logoUrl && (
                <div className="ref-logo-container">
                  <img src={logoUrl} alt={orgName} className="ref-logo-img" />
                </div>
              )}
              <div className="ref-org-name">{orgName}</div>
              <div className="ref-org-address">{orgAddress}</div>
              {(orgPhone || orgEmail) && (
                <div className="ref-org-contact">
                  {orgPhone && <span>Ph: {orgPhone}</span>}
                  {orgPhone && orgEmail && <span> • </span>}
                  {orgEmail && <span>{orgEmail}</span>}
                </div>
              )}
              <div className="ref-org-gstin">GSTIN: {orgGstin}</div>
            </div>
          </div>

          {/* 2. LIGHT-TINTED STRIP with right-aligned BALANCE DUE */}
          <div className="ref-balance-strip">
            <div className="ref-balance-content">
              <span className="ref-balance-label">BALANCE DUE</span>
              <span className="ref-balance-value">{formatCurrency(balanceDue)}</span>
            </div>
          </div>

          {/* 3 & 4. BILL TO / SHIP TO & INVOICE META BLOCK */}
          <div className="ref-details-grid">
            {/* Left: Bill To & Ship To */}
            <div className="ref-parties-col">
              <div className="ref-address-block">
                <div className="ref-section-label">Bill To:</div>
                <div className="ref-customer-title">{customerName}</div>
                <div className="ref-address-text">{billingAddress}</div>
                {customerGstin && (
                  <div className="ref-gstin-text">
                    GSTIN: <span>{customerGstin}</span>
                  </div>
                )}
              </div>

              {shippingAddress && (
                <div className="ref-address-block" style={{ marginTop: '0.85rem' }}>
                  <div className="ref-section-label">Ship To:</div>
                  <div className="ref-address-text">{shippingAddress}</div>
                </div>
              )}
            </div>

            {/* Right: Invoice Meta Block */}
            <div className="ref-meta-col">
              <table className="ref-meta-table">
                <tbody>
                  <tr>
                    <td className="ref-meta-key">Invoice#</td>
                    <td className="ref-meta-val bold">{doc.doc_no}</td>
                  </tr>
                  <tr>
                    <td className="ref-meta-key">Invoice Date</td>
                    <td className="ref-meta-val">{doc.doc_date || 'N/A'}</td>
                  </tr>
                  <tr>
                    <td className="ref-meta-key">Terms</td>
                    <td className="ref-meta-val">{doc.terms || 'Due on Receipt'}</td>
                  </tr>
                  <tr>
                    <td className="ref-meta-key">Due Date</td>
                    <td className="ref-meta-val">{doc.due_date || doc.doc_date || 'N/A'}</td>
                  </tr>
                  <tr>
                    <td className="ref-meta-key">Place of Supply</td>
                    <td className="ref-meta-val">{placeOfSupply}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* 5. ITEMS TABLE: # | Item & Description | HSN | Amount */}
          <div className="ref-table-wrapper">
            <table className="ref-items-table">
              <thead>
                <tr>
                  <th style={{ width: '6%', textAlign: 'center' }}>#</th>
                  <th style={{ width: '56%' }}>Item & Description</th>
                  <th style={{ width: '16%', textAlign: 'center' }}>HSN</th>
                  <th style={{ width: '22%', textAlign: 'right' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {doc.items && doc.items.length > 0 ? (
                  doc.items.map((item, idx) => (
                    <tr key={item.id || idx}>
                      <td style={{ textAlign: 'center', color: '#64748b' }}>{idx + 1}</td>
                      <td>
                        <div className="ref-item-name">{item.product_name}</div>
                        {item.description && (
                          <div className="ref-item-desc">{item.description}</div>
                        )}
                      </td>
                      <td style={{ textAlign: 'center', fontFamily: 'monospace', fontSize: '0.82rem', color: '#475569' }}>
                        {item.hsn_code || '—'}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="ref-item-amount">{formatCurrency(item.line_total)}</div>
                        <div className="ref-item-breakdown">
                          {item.qty} {item.unit || 'unit'} × {formatCurrency(item.unit_price)}
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="4" style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8' }}>
                      No items recorded.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* 6. LIGHT-TINTED FOOTER SECTION: Notes on left, Totals & Balance Due on right */}
          <div className="ref-footer-section">
            <div className="ref-footer-left">
              <div className="ref-notes-title">Notes</div>
              <div className="ref-notes-text">{notesText}</div>
              {amountInWords && (
                <div className="ref-words-container">
                  <div className="ref-words-label">Amount in Words:</div>
                  <div className="ref-words-text">{amountInWords}</div>
                </div>
              )}
            </div>

            <div className="ref-footer-right">
              <div className="ref-summary-row">
                <span>Sub Total</span>
                <span>{formatCurrency(subtotal)}</span>
              </div>

              {discountAmount > 0 && (
                <div className="ref-summary-row discount">
                  <span>Discount ({doc.discount_pct}%)</span>
                  <span>-{formatCurrency(discountAmount)}</span>
                </div>
              )}

              {/* Tax rows: show CGST + SGST if same state, or IGST if different state */}
              {isInterState ? (
                igstAmount > 0 && (
                  <div className="ref-summary-row">
                    <span>IGST</span>
                    <span>{formatCurrency(igstAmount)}</span>
                  </div>
                )
              ) : (
                <>
                  {cgstAmount > 0 && (
                    <div className="ref-summary-row">
                      <span>CGST</span>
                      <span>{formatCurrency(cgstAmount)}</span>
                    </div>
                  )}
                  {sgstAmount > 0 && (
                    <div className="ref-summary-row">
                      <span>SGST</span>
                      <span>{formatCurrency(sgstAmount)}</span>
                    </div>
                  )}
                </>
              )}

              <div className="ref-summary-total">
                <span>Total</span>
                <span>{formatCurrency(doc.total)}</span>
              </div>

              <div className="ref-summary-balance-highlight" style={{ borderLeftColor: brandColor }}>
                <span>Balance Due</span>
                <span className="balance-val">{formatCurrency(balanceDue)}</span>
              </div>
            </div>
          </div>

          {/* 7. TERMS & CONDITIONS text at the bottom */}
          <div className="ref-terms-section">
            <div className="ref-terms-title">Terms & Conditions</div>
            <div className="ref-terms-text">{termsText}</div>
          </div>

          {/* Subtle computer-generated print credit */}
          <div className="ref-print-bottom-credit">
            {orgName} • Computer-generated Invoice
          </div>
        </div>
      </div>
    </div>
  );
}
