import React, { useState, useEffect } from 'react';
import {
  Printer,
  ArrowLeft,
  ArrowRightCircle,
  CheckCircle,
  AlertCircle,
  XCircle,
  Edit2,
} from 'lucide-react';
import { api } from '../../api';
import { formatCurrency, numberToWordsINR } from '../../utils/formatters';

export default function DocumentViewPage({
  documentId,
  onBack,
  onEditDoc,
  onDocUpdated,
  refreshTrigger = 0,
  canDo = () => true,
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
  }, [documentId, refreshTrigger]);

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

  async function handleCancelInvoice() {
    if (!doc) return;
    const confirmed = window.confirm(
      `Are you sure you want to cancel Invoice ${doc.doc_no}?\n\nThis will mark the invoice as CANCELLED and restore the deducted items back to inventory stock. The invoice number will remain locked and not be reused.`
    );
    if (!confirmed) return;

    setActionLoading(true);
    try {
      await api.updateDocumentStatus(doc.doc_id, 'CANCELLED');
      await loadDocumentAndSettings();
      if (onDocUpdated) onDocUpdated();
    } catch (err) {
      alert(`Failed to cancel invoice: ${err.message}`);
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
      // Restore page title after printing dialogue closes
      setTimeout(() => {
        document.title = originalTitle;
      }, 1000);
    }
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
  const isMemo = doc.doc_type === 'MEMO';
  const memoBillNumber = String(doc.doc_no || '').replace(/^MEMO-/i, '');
  const displayDocNo = isMemo ? `Cash Memo ${memoBillNumber}` : doc.doc_no;
  const validItems = (doc.items || []).filter(
    (i) => i && (i.product_id || String(i.product_name || '').trim()) && (parseFloat(i.qty) || 0) > 0
  );

  // Organization settings & fallback placeholders
  // Priority: 1. settings from DB (if customized), 2. current logged-in org from localStorage, 3. settings defaults
  const savedOrg = (() => {
    try {
      const raw = localStorage.getItem('billdesk_org');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();

  const brandColor = settings?.brand_color?.trim() || '#0B2F93';
  const orgName =
    (settings?.org_name && settings.org_name.trim() !== 'Your Company Name' && settings.org_name.trim()) ||
    savedOrg?.orgName?.trim() ||
    settings?.org_name?.trim() ||
    'BillDesk';

  const orgAddress =
    (settings?.org_address && settings.org_address.trim() !== 'Street, City, State, PIN, Country' && settings.org_address.trim()) ||
    savedOrg?.address?.trim() ||
    settings?.org_address?.trim() ||
    '';

  const orgGstin =
    (settings?.org_gstin && settings.org_gstin.trim().toLowerCase() !== 'your gstin' && settings.org_gstin.trim()) ||
    savedOrg?.gstin?.trim() ||
    settings?.org_gstin?.trim() ||
    '';

  const orgState = settings?.org_state?.trim() || 'Delhi';
  const orgPhone = settings?.org_phone?.trim() || savedOrg?.phone?.trim() || '';
  const orgEmail = settings?.org_email?.trim() || savedOrg?.email?.trim() || '';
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
  const totalTax = isInterState ? igstAmount : (cgstAmount + sgstAmount);
  const baseSubtotal = doc.taxable_amount !== undefined 
    ? doc.taxable_amount 
    : Math.max(0, Math.round(((doc.total || subtotal) - totalTax) * 100) / 100);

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
              Viewing {isMemo ? 'CASH MEMO' : doc.doc_type}
            </span>
            <div style={{ fontSize: '1.25rem', fontWeight: 800 }}>{displayDocNo}</div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          {isEstimate && doc.status !== 'CONVERTED' && canDo('estimates', 'convert_to_invoice') && (
            <button
              type="button"
              className="btn btn-success"
              onClick={handleConvertEstimate}
              disabled={actionLoading}
            >
              <ArrowRightCircle size={16} /> Convert to Invoice (Deducts Stock)
            </button>
          )}

          {(isInvoice || isMemo) && doc.status !== 'CANCELLED' && canDo(isMemo ? 'memos' : 'invoices', 'edit') && onEditDoc && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onEditDoc(doc)}
              disabled={actionLoading}
              title={`Edit ${isMemo ? 'cash memo' : 'invoice'}`}
            >
              <Edit2 size={16} /> Edit {isMemo ? 'Cash Memo' : 'Invoice'}
            </button>
          )}

          {isInvoice && doc.status !== 'CANCELLED' && canDo('invoices', 'mark_paid') && (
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

          {(isInvoice || isMemo) && doc.status !== 'CANCELLED' && canDo(isMemo ? 'memos' : 'invoices', 'edit') && (
            <button
              type="button"
              className="btn btn-danger"
              onClick={handleCancelInvoice}
              disabled={actionLoading}
              title={`Cancel ${isMemo ? 'cash memo' : 'invoice'} and restore stock`}
            >
              <XCircle size={16} /> Cancel {isMemo ? 'Cash Memo' : 'Invoice'}
            </button>
          )}

          {doc.status === 'CANCELLED' && (
            <span className="badge badge-cancelled" style={{ fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <XCircle size={16} /> CANCELLED
            </span>
          )}

          <button
            type="button"
            className="btn btn-primary"
            onClick={handlePrint}
            style={{ backgroundColor: brandColor }}
            id="print-invoice-btn"
          >
            <Printer size={16} /> {isMemo ? 'Print Receipt / PDF' : 'Download PDF / Print'}
          </button>
        </div>
      </div>

      {isMemo ? (
        <div className="thermal-receipt-sheet">
          <div className="thermal-receipt-header">
            <div className="thermal-shop-name">{orgName}</div>
            <div className="thermal-doc-label">CASH MEMO</div>
          </div>

          <div className="thermal-meta">
            <div><strong>{displayDocNo}</strong></div>
            <div><span>Date:</span> <strong>{doc.doc_date}</strong></div>
          </div>

          <div className="thermal-divider" />

          <table className="thermal-items-table">
            <colgroup>
              <col style={{ width: '30%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '20%' }} />
              <col style={{ width: '18%' }} />
              <col style={{ width: '20%' }} />
            </colgroup>
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>Item</th>
                <th style={{ textAlign: 'center' }}>Qty</th>
                <th style={{ textAlign: 'right' }}>Base</th>
                <th style={{ textAlign: 'right' }}>Tax</th>
                <th style={{ textAlign: 'right' }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {validItems.length > 0 ? (
                validItems.map((item, idx) => {
                  const lineTotal =
                    item.line_total !== undefined && item.line_total !== null
                      ? Number(item.line_total)
                      : (item.qty * item.unit_price) || 0;
                  const itemGst = item.gst_rate !== undefined ? item.gst_rate : (doc.tax_pct || 0);
                  const itemTax = Math.round(lineTotal * (itemGst / 100) * 100) / 100;
                  const itemBase = Math.round((lineTotal - itemTax) * 100) / 100;
                  return (
                    <tr key={item.id || idx}>
                      <td style={{ fontWeight: 600, wordBreak: 'break-word' }}>{item.product_name}</td>
                      <td style={{ textAlign: 'center' }}>{item.qty}</td>
                      <td style={{ textAlign: 'right' }}>{formatCurrency(itemBase)}</td>
                      <td style={{ textAlign: 'right' }}>{formatCurrency(itemTax)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatCurrency(lineTotal)}</td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan="5" style={{ textAlign: 'center', padding: '12px 0' }}>No items</td>
                </tr>
              )}
            </tbody>
          </table>

          <div className="thermal-divider" />

          <div className="thermal-totals">
            <div className="thermal-total-row">
              <span>Base Price</span>
              <span>{formatCurrency(baseSubtotal)}</span>
            </div>
            <div className="thermal-total-row">
              <span>Total Tax</span>
              <span>{formatCurrency(totalTax)}</span>
            </div>
            <div className="thermal-divider" />
            <div className="thermal-total-row thermal-grand-total">
              <span>Total</span>
              <span>{formatCurrency(doc.total)}</span>
            </div>
          </div>
        </div>
      ) : (
      /* Clean Printable Invoice Document — Matching Reference Design */
      <div className="printable-sheet-wrapper">
        <div className="ref-invoice-sheet" id="printable-invoice">
          {doc.status === 'CANCELLED' && (
            <div className="invoice-cancelled-watermark" aria-hidden="true">
              CANCELLED
            </div>
          )}
          
          {/* 1. TOP BAND in brand color with white text */}
          <div className="ref-top-band" style={{ backgroundColor: brandColor }}>
            <div className="ref-top-band-left">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <h1 className="ref-word-invoice">
                  {doc.doc_type === 'INVOICE' ? 'INVOICE' : doc.doc_type}
                </h1>
                {doc.status === 'CANCELLED' && (
                  <span style={{ color: '#fca5a5', fontSize: '0.875rem', fontWeight: 800, letterSpacing: '0.08em' }}>
                    (CANCELLED)
                  </span>
                )}
              </div>
            </div>

            <div className="ref-top-band-right">
              {logoUrl && (
                <div className="ref-logo-container">
                  <img src={logoUrl} alt={orgName} className="ref-logo-img" />
                </div>
              )}
              <div className="ref-org-name">{orgName}</div>
              {orgAddress && <div className="ref-org-address">{orgAddress}</div>}
              {(orgPhone || orgEmail) && (
                <div className="ref-org-contact">
                  {orgPhone && <span>Ph: {orgPhone}</span>}
                  {orgPhone && orgEmail && <span> • </span>}
                  {orgEmail && <span>{orgEmail}</span>}
                </div>
              )}
              {orgGstin && <div className="ref-org-gstin">GSTIN: {orgGstin}</div>}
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

            {/* Right: Invoice Meta Block (clean definition list layout to guarantee alignment) */}
            <div className="ref-meta-col">
              <div className="ref-meta-list">
                <div className="ref-meta-row">
                  <span className="ref-meta-label">Invoice#</span>
                  <span className="ref-meta-value bold">{doc.doc_no || 'N/A'}</span>
                </div>
                <div className="ref-meta-row">
                  <span className="ref-meta-label">Invoice Date</span>
                  <span className="ref-meta-value">{doc.doc_date || 'N/A'}</span>
                </div>
                <div className="ref-meta-row">
                  <span className="ref-meta-label">Terms</span>
                  <span className="ref-meta-value">{doc.terms || 'Due on Receipt'}</span>
                </div>
                <div className="ref-meta-row">
                  <span className="ref-meta-label">Due Date</span>
                  <span className="ref-meta-value">{doc.due_date || doc.doc_date || 'N/A'}</span>
                </div>
                <div className="ref-meta-row">
                  <span className="ref-meta-label">Place of Supply</span>
                  <span className="ref-meta-value">{placeOfSupply || 'N/A'}</span>
                </div>
              </div>
            </div>
          </div>

          {/* 5. ITEMS TABLE: # | Item & Description | HSN | Qty | Rate | GST | Base Price | CGST | SGST | Amount */}
          <div className="ref-table-wrapper">
            <table className="ref-items-table">
              <thead>
                <tr>
                  <th style={{ width: '4%', textAlign: 'center' }}>#</th>
                  <th style={{ width: isInterState ? '26%' : '22%' }}>Item & Description</th>
                  <th style={{ width: '8%', textAlign: 'center' }}>HSN</th>
                  <th style={{ width: '6%', textAlign: 'center' }}>Qty</th>
                  <th style={{ width: '10%', textAlign: 'right' }}>Price</th>
                  <th style={{ width: '7%', textAlign: 'center' }}>Disc</th>
                  <th style={{ width: '6%', textAlign: 'center' }}>GST</th>
                  <th style={{ width: '11%', textAlign: 'right' }}>Base Price</th>
                  {isInterState ? (
                    <th style={{ width: '13%', textAlign: 'right' }}>IGST</th>
                  ) : (
                    <>
                      <th style={{ width: '11%', textAlign: 'right' }}>CGST</th>
                      <th style={{ width: '11%', textAlign: 'right' }}>SGST</th>
                    </>
                  )}
                  <th style={{ width: '15%', textAlign: 'right' }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {doc.items && doc.items.filter((i) => i && (i.product_id || String(i.product_name || '').trim()) && (parseFloat(i.qty) || 0) > 0).length > 0 ? (
                  doc.items
                    .filter((i) => i && (i.product_id || String(i.product_name || '').trim()) && (parseFloat(i.qty) || 0) > 0)
                    .map((item, idx) => {
                    const lineTotal =
                      item.line_total !== undefined && item.line_total !== null
                        ? Number(item.line_total)
                        : (item.qty * item.unit_price) || 0;
                    const itemGst = item.gst_rate !== undefined ? item.gst_rate : (doc.tax_pct || 18);
                    const itemTax = lineTotal * (itemGst / 100);
                    const itemBase = Math.round((lineTotal - itemTax) * 100) / 100;
                    const halfRate = (itemGst / 2).toFixed(itemGst % 2 === 0 ? 0 : 1);
                    const itemCgst = isInterState ? 0 : Math.round((itemTax / 2) * 100) / 100;
                    const itemSgst = isInterState ? 0 : Math.round((itemTax - itemCgst) * 100) / 100;
                    const itemIgst = isInterState ? Math.round(itemTax * 100) / 100 : 0;

                    return (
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
                        <td style={{ textAlign: 'center', fontSize: '0.88rem', color: '#334155' }}>
                          {item.qty} {item.unit || ''}
                        </td>
                        <td style={{ textAlign: 'right', fontSize: '0.88rem', color: '#334155' }}>
                          {formatCurrency(item.unit_price)}
                        </td>
                        <td style={{ textAlign: 'center', fontSize: '0.85rem', fontWeight: item.discount_pct > 0 ? 600 : 400, color: item.discount_pct > 0 ? '#15803d' : '#94a3b8' }}>
                          {item.discount_pct > 0 ? `${item.discount_pct}%` : '—'}
                        </td>
                        <td style={{ textAlign: 'center', fontSize: '0.85rem', fontWeight: 600, color: '#475569' }}>
                          {itemGst}%
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ fontWeight: 600, color: '#334155', fontSize: '0.88rem' }}>{formatCurrency(itemBase)}</div>
                        </td>
                        {isInterState ? (
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ fontWeight: 600, color: '#334155', fontSize: '0.88rem' }}>{formatCurrency(itemIgst)}</div>
                            <div style={{ fontSize: '0.7rem', color: '#64748b' }}>{itemGst}%</div>
                          </td>
                        ) : (
                          <>
                            <td style={{ textAlign: 'right' }}>
                              <div style={{ fontWeight: 600, color: '#334155', fontSize: '0.88rem' }}>{formatCurrency(itemCgst)}</div>
                              <div style={{ fontSize: '0.7rem', color: '#64748b' }}>{halfRate}%</div>
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <div style={{ fontWeight: 600, color: '#334155', fontSize: '0.88rem' }}>{formatCurrency(itemSgst)}</div>
                              <div style={{ fontSize: '0.7rem', color: '#64748b' }}>{halfRate}%</div>
                            </td>
                          </>
                        )}
                        <td style={{ textAlign: 'right' }}>
                          <div className="ref-item-amount">{formatCurrency(lineTotal)}</div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={isInterState ? 9 : 10} style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8' }}>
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
                <span>Total Base Price</span>
                <span>{formatCurrency(baseSubtotal)}</span>
              </div>

              {discountAmount > 0 && (
                <div className="ref-summary-row discount">
                  <span>{doc.discount_pct > 0 ? `Discount (${doc.discount_pct}%)` : 'Total Discount'}</span>
                  <span>-{formatCurrency(discountAmount)}</span>
                </div>
              )}

              {totalTax > 0 && (
                <div className="ref-summary-row">
                  <span style={{ fontWeight: 600 }}>Total Taxes</span>
                  <span style={{ fontWeight: 600 }}>+{formatCurrency(totalTax)}</span>
                </div>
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
      )}
    </div>
  );
}
