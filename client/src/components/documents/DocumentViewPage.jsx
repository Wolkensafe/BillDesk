import React, { useState, useEffect } from 'react';
import {
  Printer,
  ArrowLeft,
  ArrowRightCircle,
  CheckCircle,
  AlertCircle,
  XCircle,
  Edit2,
  RotateCcw,
} from 'lucide-react';
import Modal from '../common/Modal';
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
  const [batchEnabled, setBatchEnabled] = useState(false);
  const [isReturnOpen, setIsReturnOpen] = useState(false);
  const [returnQtys, setReturnQtys] = useState({});
  const [returnIdemKey, setReturnIdemKey] = useState('');
  const [returnError, setReturnError] = useState(null);

  useEffect(() => {
    if (documentId) {
      loadDocumentAndSettings();
    }
  }, [documentId, refreshTrigger]);

  async function loadDocumentAndSettings() {
    setLoading(true);
    setError(null);
    try {
      const [docRes, setRes, batchStatusRes] = await Promise.all([
        api.getDocument(documentId),
        api.getSettings(),
        api.getBatchStatus().catch(() => ({ data: { enabled: false } })),
      ]);
      setDoc(docRes.data);
      setSettings(setRes.data || {});
      setBatchEnabled(Boolean(batchStatusRes?.data?.enabled));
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

  async function handleSubmitSalesReturn(e) {
    e.preventDefault();
    const itemsToReturn = Object.entries(returnQtys)
      .filter(([, q]) => parseFloat(q) > 0)
      .map(([product_id, qty]) => ({ product_id, qty: parseFloat(qty) }));
    if (itemsToReturn.length === 0) {
      setReturnError('Enter return quantity for at least one product.');
      return;
    }
    for (const rItem of itemsToReturn) {
      const docItem = (doc.items || []).find((i) => i.product_id === rItem.product_id);
      const maxQty = parseFloat(docItem?.qty) || 0;
      if (rItem.qty > maxQty) {
        setReturnError(`Return qty (${rItem.qty}) exceeds sold qty (${maxQty}) for ${docItem?.product_name || rItem.product_id}.`);
        return;
      }
    }
    const summaryText = itemsToReturn
      .map((r) => {
        const name = (doc.items || []).find((i) => i.product_id === r.product_id)?.product_name || r.product_id;
        return `${name}: ${r.qty}`;
      })
      .join(', ');
    if (!window.confirm(`Confirm sales return for ${doc.doc_no}?\n\nItems: ${summaryText}\nThis will restore stock and original batch quantities.`)) {
      return;
    }
    setActionLoading(true);
    setReturnError(null);
    try {
      await api.recordSalesReturn({
        doc_id: doc.doc_id,
        items: itemsToReturn,
        idempotency_key: returnIdemKey || `ret-${doc.doc_id}-${Date.now()}`,
      });
      setIsReturnOpen(false);
      await loadDocumentAndSettings();
      if (onDocUpdated) onDocUpdated();
    } catch (err) {
      setReturnError(err.message || 'Failed to record sales return.');
    } finally {
      setActionLoading(false);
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

  const orgState =
    settings?.org_state?.trim() ||
    savedOrg?.orgState?.trim() ||
    localStorage.getItem('billdesk_org_state') ||
    'Delhi';
  const orgPhone = settings?.org_phone?.trim() || savedOrg?.phone?.trim() || '';
  const orgEmail = settings?.org_email?.trim() || savedOrg?.email?.trim() || '';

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

          {batchEnabled && (isInvoice || isMemo) && doc.status !== 'CANCELLED' && canDo(isMemo ? 'memos' : 'invoices', 'edit') && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                const init = {};
                for (const item of doc.items || []) {
                  if (item.product_id) init[item.product_id] = '';
                }
                setReturnQtys(init);
                setReturnError(null);
                setReturnIdemKey(`ret-${doc.doc_id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
                setIsReturnOpen(true);
              }}
              disabled={actionLoading}
            >
              <RotateCcw size={16} /> Sales Return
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
              <col style={{ width: '40%' }} />
              <col style={{ width: '14%' }} />
              <col style={{ width: '22%' }} />
              <col style={{ width: '24%' }} />
            </colgroup>
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>Item</th>
                <th style={{ textAlign: 'center' }}>Qty</th>
                <th style={{ textAlign: 'right' }}>Rate</th>
                <th style={{ textAlign: 'right' }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {validItems.length > 0 ? (
                validItems.map((item, idx) => {
                  const qty = Number(item.qty) || 0;
                  const lineTotal =
                    item.line_total !== undefined && item.line_total !== null
                      ? Number(item.line_total)
                      : (qty * (Number(item.unit_price) || 0)) || 0;
                  const unitRate =
                    item.unit_price !== undefined && item.unit_price !== null
                      ? Number(item.unit_price)
                      : (qty > 0 ? lineTotal / qty : lineTotal);
                  return (
                    <tr key={item.id || idx}>
                      <td style={{ fontWeight: 600, wordBreak: 'break-word' }}>{item.product_name}</td>
                      <td style={{ textAlign: 'center' }}>{item.qty}</td>
                      <td style={{ textAlign: 'right' }}>{formatCurrency(unitRate)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatCurrency(lineTotal)}</td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan="4" style={{ textAlign: 'center', padding: '12px 0' }}>No items</td>
                </tr>
              )}
            </tbody>
          </table>

          <div className="thermal-divider" />

          {(() => {
            const itemDiscountSum = validItems.reduce((sum, i) => sum + (Number(i.discount_amount) || 0), 0);
            const memoDiscount = Math.round(((Number(doc.discount_amount) || 0) > 0 ? Number(doc.discount_amount) : itemDiscountSum) * 100) / 100;
            const grossTotal = Math.round(
              validItems.reduce((sum, i) => {
                const qty = Number(i.qty) || 0;
                const rate = i.unit_price !== undefined && i.unit_price !== null ? Number(i.unit_price) : 0;
                if (rate > 0) return sum + qty * rate;
                return sum + (Number(i.line_total) || 0) + (Number(i.discount_amount) || 0);
              }, 0) * 100
            ) / 100;
            const totalBeforeDiscount = grossTotal > 0 ? grossTotal : Math.round(((Number(doc.total) || 0) + memoDiscount) * 100) / 100;
            return (
              <div className="thermal-totals">
                <div className="thermal-total-row">
                  <span>Total Price</span>
                  <span>{formatCurrency(totalBeforeDiscount)}</span>
                </div>
                <div className="thermal-total-row">
                  <span>Total Saving</span>
                  <span>{memoDiscount > 0 ? `-${formatCurrency(memoDiscount)}` : formatCurrency(0)}</span>
                </div>
                <div className="thermal-divider" />
                <div className="thermal-total-row thermal-grand-total">
                  <span>Total</span>
                  <span>{formatCurrency(doc.total)}</span>
                </div>
              </div>
            );
          })()}
        </div>
      ) : (
        /* Tally-Style GST Tax Invoice / Estimate Layout */
        (() => {
          const validItems = (doc.items || []).filter(
            (i) => i && (i.product_id || String(i.product_name || '').trim()) && (parseFloat(i.qty) || 0) > 0
          );
          const totalQty = validItems.reduce((sum, i) => sum + (parseFloat(i.qty) || 0), 0);
          const primaryUnit = validItems[0]?.unit || 'pcs';

          // Group items by HSN/SAC + GST Rate for the HSN/SAC Tax Summary table
          const hsnMap = new Map();
          for (const item of validItems) {
            const lineTotal =
              item.line_total !== undefined && item.line_total !== null
                ? Number(item.line_total)
                : (item.qty * item.unit_price) || 0;
            const gstRate = item.gst_rate !== undefined ? parseFloat(item.gst_rate) || 0 : (doc.tax_pct || 0);
            const itemTax = Math.round(lineTotal * (gstRate / 100) * 100) / 100;
            const itemBase = Math.round((lineTotal - itemTax) * 100) / 100;
            const hsnKey = `${item.hsn_code || '—'}::${gstRate}`;
            const prev = hsnMap.get(hsnKey) || {
              hsn: item.hsn_code || '—',
              gstRate,
              taxable: 0,
              cgst: 0,
              sgst: 0,
              igst: 0,
              totalTax: 0,
            };
            const itemCgst = isInterState ? 0 : Math.round((itemTax / 2) * 100) / 100;
            const itemSgst = isInterState ? 0 : Math.round((itemTax - itemCgst) * 100) / 100;
            const itemIgst = isInterState ? itemTax : 0;
            prev.taxable = Math.round((prev.taxable + itemBase) * 100) / 100;
            prev.cgst = Math.round((prev.cgst + itemCgst) * 100) / 100;
            prev.sgst = Math.round((prev.sgst + itemSgst) * 100) / 100;
            prev.igst = Math.round((prev.igst + itemIgst) * 100) / 100;
            prev.totalTax = Math.round((prev.totalTax + itemTax) * 100) / 100;
            hsnMap.set(hsnKey, prev);
          }
          const hsnRows = Array.from(hsnMap.values());
          const taxInWords = numberToWordsINR(totalTax);
          const docTitle = doc.doc_type === 'ESTIMATE' ? 'Estimate' : 'Tax Invoice';

          return (
            <div className="printable-sheet-wrapper">
              <div className="tally-invoice-sheet" id="printable-invoice">
                {doc.status === 'CANCELLED' && (
                  <div className="invoice-cancelled-watermark" aria-hidden="true">
                    CANCELLED
                  </div>
                )}

                {/* Top Title Bar */}
                <div className="tally-title-row">
                  <div className="tally-title-spacer" />
                  <h1 className="tally-main-title">
                    {docTitle}
                    {doc.status === 'CANCELLED' && (
                      <span style={{ color: '#dc2626', fontSize: '0.8rem', marginLeft: '8px' }}>
                        (CANCELLED)
                      </span>
                    )}
                  </h1>
                  <div className="tally-copy-label">
                    {doc.doc_type === 'INVOICE' ? '(ORIGINAL FOR RECIPIENT)' : ''}
                  </div>
                </div>

                {/* Outer Bordered Box */}
                <div className="tally-outer-box">
                  {/* 1. Parties & Invoice Meta 2-Col Grid */}
                  <div className="tally-header-grid">
                    {/* Left: Seller + Buyer */}
                    <div className="tally-parties-col">
                      <div className="tally-seller-block">
                        <div className="tally-party-name">{orgName}</div>
                        {orgAddress && <div className="tally-line">{orgAddress}</div>}
                        {orgGstin && <div className="tally-line">GSTIN/UIN : {orgGstin}</div>}
                        <div className="tally-line">State Name : {orgState}</div>
                        {orgPhone && <div className="tally-line">Contact : {orgPhone}</div>}
                        {orgEmail && <div className="tally-line">E-Mail : {orgEmail}</div>}
                      </div>

                      <div className="tally-buyer-block">
                        <div className="tally-muted-label">Buyer (Bill to)</div>
                        <div className="tally-party-name">{customerName}</div>
                        {billingAddress && <div className="tally-line">{billingAddress}</div>}
                        {shippingAddress && shippingAddress !== billingAddress && (
                          <div className="tally-line" style={{ marginTop: '3px' }}>
                            Ship to : {shippingAddress}
                          </div>
                        )}
                        <div className="tally-line">
                          GSTIN/UIN &nbsp;&nbsp;: {customerGstin || 'Unregistered'}
                        </div>
                        <div className="tally-line">State Name : {placeOfSupply}</div>
                      </div>
                    </div>

                    {/* Right: Invoice Metadata Grid */}
                    <div className="tally-meta-col">
                      <div className="tally-meta-grid">
                        <div className="tally-meta-cell">
                          <div className="tally-muted-label">
                            {doc.doc_type === 'ESTIMATE' ? 'Estimate No.' : 'Invoice No.'}
                          </div>
                          <div className="tally-meta-val">{doc.doc_no || 'N/A'}</div>
                        </div>
                        <div className="tally-meta-cell">
                          <div className="tally-muted-label">Dated</div>
                          <div className="tally-meta-val">{doc.doc_date || 'N/A'}</div>
                        </div>

                        <div className="tally-meta-cell tally-meta-span-2" style={{ borderBottom: 'none', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                          <div className="tally-muted-label" style={{ fontWeight: 700, color: '#0f172a', marginBottom: '4px' }}>
                            Company&apos;s Bank Details
                          </div>
                          <div className="tally-line">
                            A/c Holder&apos;s Name : <strong>{settings?.bank_account_holder?.trim() || orgName}</strong>
                          </div>
                          <div className="tally-line">
                            Bank Name : <strong>{settings?.bank_name?.trim() || '—'}</strong>
                          </div>
                          <div className="tally-line">
                            A/c No. : <strong>{settings?.bank_account_no?.trim() || '—'}</strong>
                          </div>
                          <div className="tally-line">
                            Branch &amp; IFS Code :{' '}
                            <strong>
                              {[settings?.bank_branch?.trim(), settings?.bank_ifsc?.trim()].filter(Boolean).join(' & ') || '—'}
                            </strong>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 2. Line Items Table */}
                  <table className="tally-items-table">
                    <thead>
                      <tr>
                        <th style={{ width: '5%', textAlign: 'center' }}>Sl<br />No.</th>
                        <th style={{ width: '37%', textAlign: 'left' }}>Description of Goods</th>
                        <th style={{ width: '10%', textAlign: 'center' }}>HSN/SAC</th>
                        <th style={{ width: '10%', textAlign: 'center' }}>Quantity</th>
                        <th style={{ width: '12%', textAlign: 'right' }}>Rate<br /><span style={{ fontWeight: 400, fontSize: '0.68rem' }}>(Incl. of Tax)</span></th>
                        <th style={{ width: '10%', textAlign: 'right' }}>Rate</th>
                        <th style={{ width: '5%', textAlign: 'center' }}>per</th>
                        <th style={{ width: '11%', textAlign: 'right' }}>Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {validItems.length > 0 ? (
                        validItems.map((item, idx) => {
                          const qty = parseFloat(item.qty) || 1;
                          const lineTotal =
                            item.line_total !== undefined && item.line_total !== null
                              ? Number(item.line_total)
                              : (qty * item.unit_price) || 0;
                          const itemGst = item.gst_rate !== undefined ? parseFloat(item.gst_rate) || 0 : (doc.tax_pct || 0);
                          const itemTax = Math.round(lineTotal * (itemGst / 100) * 100) / 100;
                          const itemBase = Math.round((lineTotal - itemTax) * 100) / 100;
                          const rateExclTax = qty > 0 ? itemBase / qty : 0;
                          const rateInclTax = qty > 0 ? lineTotal / qty : 0;

                          return (
                            <tr key={item.id || idx} className="tally-item-row">
                              <td style={{ textAlign: 'center' }}>{idx + 1}</td>
                              <td>
                                <div className="tally-item-title">{item.product_name}</div>
                                {item.description &&
                                  item.description.trim().toLowerCase() !== String(item.product_name || '').trim().toLowerCase() && (
                                    <div className="tally-item-sub">{item.description}</div>
                                  )}
                                {item.discount_pct > 0 && (
                                  <div className="tally-item-sub">
                                    Discount: {item.discount_pct}% (-{formatCurrency(item.discount_amount || 0)})
                                  </div>
                                )}
                              </td>
                              <td style={{ textAlign: 'center' }}>{item.hsn_code || '—'}</td>
                              <td style={{ textAlign: 'center', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                {qty} {item.unit || 'pcs'}
                              </td>
                              <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                {rateInclTax.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                              <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                {rateExclTax.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                              <td style={{ textAlign: 'center' }}>{item.unit || 'pcs'}</td>
                              <td style={{ textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                {itemBase.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={8} style={{ textAlign: 'center', padding: '1.5rem', color: '#64748b' }}>
                            No items recorded.
                          </td>
                        </tr>
                      )}

                      {/* Tax Summary Rows Inside Table Body (Tally style) */}
                      {isInterState ? (
                        <tr className="tally-tax-line-row">
                          <td />
                          <td style={{ textAlign: 'right', fontWeight: 700, fontStyle: 'italic' }}>IGST</td>
                          <td />
                          <td />
                          <td />
                          <td />
                          <td />
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>
                            {igstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                        </tr>
                      ) : (
                        <>
                          <tr className="tally-tax-line-row">
                            <td />
                            <td style={{ textAlign: 'right', fontWeight: 700, fontStyle: 'italic' }}>CGST</td>
                            <td />
                            <td />
                            <td />
                            <td />
                            <td />
                            <td style={{ textAlign: 'right', fontWeight: 700 }}>
                              {cgstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                          </tr>
                          <tr className="tally-tax-line-row">
                            <td />
                            <td style={{ textAlign: 'right', fontWeight: 700, fontStyle: 'italic' }}>SGST</td>
                            <td />
                            <td />
                            <td />
                            <td />
                            <td />
                            <td style={{ textAlign: 'right', fontWeight: 700 }}>
                              {sgstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                          </tr>
                        </>
                      )}

                      {discountAmount > 0 && (
                        <tr className="tally-tax-line-row">
                          <td />
                          <td style={{ textAlign: 'right', fontStyle: 'italic', color: '#475569' }}>
                            Total Discount Applied
                          </td>
                          <td />
                          <td />
                          <td />
                          <td />
                          <td />
                          <td style={{ textAlign: 'right', color: '#15803d' }}>
                            (-){discountAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                        </tr>
                      )}

                      {/* Total Row */}
                      <tr className="tally-total-row">
                        <td />
                        <td style={{ textAlign: 'right' }}>Total</td>
                        <td />
                        <td style={{ textAlign: 'center', fontWeight: 700 }}>
                          {totalQty} {primaryUnit}
                        </td>
                        <td />
                        <td />
                        <td />
                        <td style={{ textAlign: 'right', fontWeight: 800, whiteSpace: 'nowrap' }}>
                          {formatCurrency(doc.total)}
                        </td>
                      </tr>
                    </tbody>
                  </table>

                  {/* 3. Amount Chargeable (in words) */}
                  <div className="tally-words-band">
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: '#475569' }}>
                      <span>Amount Chargeable (in words)</span>
                      <span style={{ fontStyle: 'italic' }}>E. &amp; O.E</span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: '0.86rem', marginTop: '2px' }}>
                      INR {amountInWords}
                    </div>
                  </div>

                  {/* 4. HSN/SAC Tax Summary Table */}
                  <table className="tally-hsn-table">
                    <thead>
                      <tr>
                        <th rowSpan={2} style={{ textAlign: 'left', width: isInterState ? '28%' : '22%' }}>HSN/SAC</th>
                        <th rowSpan={2} style={{ textAlign: 'right', width: '16%' }}>Taxable<br />Value</th>
                        {isInterState ? (
                          <th colSpan={2} style={{ textAlign: 'center' }}>Integrated Tax</th>
                        ) : (
                          <>
                            <th colSpan={2} style={{ textAlign: 'center' }}>Central Tax</th>
                            <th colSpan={2} style={{ textAlign: 'center' }}>State Tax</th>
                          </>
                        )}
                        <th rowSpan={2} style={{ textAlign: 'right', width: '16%' }}>Total<br />Tax Amount</th>
                      </tr>
                      <tr>
                        {isInterState ? (
                          <>
                            <th style={{ textAlign: 'right' }}>Rate</th>
                            <th style={{ textAlign: 'right' }}>Amount</th>
                          </>
                        ) : (
                          <>
                            <th style={{ textAlign: 'right' }}>Rate</th>
                            <th style={{ textAlign: 'right' }}>Amount</th>
                            <th style={{ textAlign: 'right' }}>Rate</th>
                            <th style={{ textAlign: 'right' }}>Amount</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {hsnRows.map((row, idx) => {
                        const halfRate = (row.gstRate / 2).toFixed(row.gstRate % 2 === 0 ? 0 : 1);
                        return (
                          <tr key={idx}>
                            <td>{row.hsn}</td>
                            <td style={{ textAlign: 'right' }}>
                              {row.taxable.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            {isInterState ? (
                              <>
                                <td style={{ textAlign: 'right' }}>{row.gstRate}%</td>
                                <td style={{ textAlign: 'right' }}>
                                  {row.igst.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </td>
                              </>
                            ) : (
                              <>
                                <td style={{ textAlign: 'right' }}>{halfRate}%</td>
                                <td style={{ textAlign: 'right' }}>
                                  {row.cgst.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </td>
                                <td style={{ textAlign: 'right' }}>{halfRate}%</td>
                                <td style={{ textAlign: 'right' }}>
                                  {row.sgst.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </td>
                              </>
                            )}
                            <td style={{ textAlign: 'right' }}>
                              {row.totalTax.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                          </tr>
                        );
                      })}
                      <tr className="tally-hsn-total">
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>Total</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>
                          {baseSubtotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        {isInterState ? (
                          <>
                            <td />
                            <td style={{ textAlign: 'right', fontWeight: 700 }}>
                              {igstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                          </>
                        ) : (
                          <>
                            <td />
                            <td style={{ textAlign: 'right', fontWeight: 700 }}>
                              {cgstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td />
                            <td style={{ textAlign: 'right', fontWeight: 700 }}>
                              {sgstAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                          </>
                        )}
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>
                          {totalTax.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    </tbody>
                  </table>

                  {/* 5. Tax Amount (in words) */}
                  <div className="tally-tax-words-band">
                    <span>Tax Amount (in words) : </span>
                    <strong>INR {taxInWords}</strong>
                  </div>

                  {/* 6. Declaration & Authorised Signatory */}
                  <div className="tally-footer-grid">
                    <div className="tally-declaration-col">
                      <div style={{ textDecoration: 'underline', fontWeight: 600, marginBottom: '4px' }}>
                        Declaration
                      </div>
                      <div>{termsText}</div>
                      {notesText && <div style={{ marginTop: '4px', color: '#475569' }}>{notesText}</div>}
                    </div>
                    <div className="tally-signature-col">
                      <div style={{ fontWeight: 700, fontSize: '0.78rem' }}>for {orgName}</div>
                      <div style={{ fontSize: '0.76rem', color: '#334155', marginTop: '2.5rem' }}>
                        Authorised Signatory
                      </div>
                    </div>
                  </div>
                </div>

                <div className="tally-bottom-caption">
                  This is a Computer Generated {doc.doc_type === 'ESTIMATE' ? 'Estimate' : 'Invoice'}
                </div>
              </div>
            </div>
          );
        })()
      )}

      {batchEnabled && (
        <Modal isOpen={isReturnOpen} onClose={() => !actionLoading && setIsReturnOpen(false)} title={`Sales Return — ${doc.doc_no}`}>
          <form onSubmit={handleSubmitSalesReturn} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {returnError && (
              <div className="banner banner-warning" style={{ margin: 0 }}>
                <AlertCircle size={16} /> <span>{returnError}</span>
              </div>
            )}
            {(doc.items || []).filter((i) => i.product_id).map((item, idx) => (
              <div key={item.id || idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
                <div style={{ fontSize: '0.875rem' }}>
                  <strong>{item.product_name}</strong> <span style={{ color: 'var(--text-muted)' }}>(Sold: {item.qty})</span>
                </div>
                <input
                  type="number"
                  min="0"
                  max={item.qty}
                  step="0.001"
                  placeholder="0"
                  className="form-input"
                  style={{ width: '100px' }}
                  disabled={actionLoading}
                  value={returnQtys[item.product_id] ?? ''}
                  onChange={(e) => setReturnQtys({ ...returnQtys, [item.product_id]: e.target.value })}
                />
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '0.5rem' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setIsReturnOpen(false)} disabled={actionLoading}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={actionLoading}>
                {actionLoading ? 'Processing...' : 'Confirm Return'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
