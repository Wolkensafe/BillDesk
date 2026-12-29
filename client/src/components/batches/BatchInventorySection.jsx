import React, { useState, useEffect, useMemo, useRef } from 'react';
import * as XLSX from 'xlsx';
import {
  Plus,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  PackagePlus,
  Layers,
  Search,
  Upload,
  Download,
} from 'lucide-react';
import Modal from '../common/Modal';
import { api } from '../../api';
import { formatCurrency, GST_SLABS } from '../../utils/formatters';

function createIdemKey(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function BatchInventorySection({
  products = [],
  canViewFinancials = true,
  canCreate = true,
  canEdit = true,
  onStockUpdated,
}) {
  const [subView, setSubView] = useState('list'); // 'list' | 'opening'
  const [batches, setBatches] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [openingSummary, setOpeningSummary] = useState([]);
  const [reconciliation, setReconciliation] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Filters for Batch List
  const [searchText, setSearchText] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('');
  const [expiryFilter, setExpiryFilter] = useState('ALL'); // 'ALL' | 'EXPIRED' | 'EXPIRING_SOON' | 'NO_EXPIRY'
  const [showExhausted, setShowExhausted] = useState(false);

  // Modal states: 'purchase' | 'opening' | 'supplier' | 'loss' | 'import' | null
  const [activeModal, setActiveModal] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  // Persistent idempotency keys per user action (reused on retry, rotated on open/success)
  const [purchaseForm, setPurchaseForm] = useState({
    product_id: '',
    supplier_id: '',
    batch_no: '',
    purchase_ref: '',
    purchase_date: new Date().toISOString().split('T')[0],
    received_qty: '',
    unit_cost: '',
    mrp: '',
    gst_rate: '18',
    expiry_date: '',
    notes: '',
    idempotency_key: createIdemKey('pur'),
  });

  const [openingForm, setOpeningForm] = useState({
    product_id: '',
    batch_no: 'OPENING',
    purchase_date: new Date().toISOString().split('T')[0],
    qty: '',
    unit_cost: '',
    mrp: '',
    gst_rate: '18',
    expiry_date: '',
    notes: 'Opening stock batch',
    idempotency_key: createIdemKey('opn'),
  });

  const [supplierForm, setSupplierForm] = useState({ name: '', phone: '', gstin: '', address: '' });
  const [lossForm, setLossForm] = useState({
    batch_id: '',
    batch_label: '',
    remaining_qty: '0',
    loss_type: 'DAMAGE',
    qty: '',
    notes: '',
    idempotency_key: createIdemKey('loss'),
  });

  // Excel Opening Import state
  const fileInputRef = useRef(null);
  const [importRows, setImportRows] = useState([]);
  const [importIdemKey, setImportIdemKey] = useState(createIdemKey('imp'));

  async function loadAll() {
    setLoading(true);
    setErrorMsg('');
    try {
      const [bRes, sRes, oRes, rRes] = await Promise.all([
        api.getBatches('', true),
        api.getSuppliers(),
        api.getOpeningSummary(),
        api.reconcileBatches({ mode: 'CHECK' }),
      ]);
      setBatches(bRes.data || []);
      setSuppliers(sRes.data || []);
      setOpeningSummary(oRes.data || []);
      setReconciliation(rRes.data || []);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load batch data.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  const filteredBatches = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return batches.filter((b) => {
      if (!showExhausted && parseFloat(b.remaining_qty) <= 0) return false;
      if (supplierFilter && String(b.supplier_id || '') !== supplierFilter) return false;
      if (expiryFilter === 'EXPIRED' && !b.is_expired) return false;
      if (expiryFilter === 'EXPIRING_SOON' && (b.days_to_expiry === null || b.days_to_expiry < 0 || b.days_to_expiry > 30)) {
        return false;
      }
      if (expiryFilter === 'NO_EXPIRY' && b.expiry_date) return false;
      if (q) {
        const hay = `${b.product_id} ${b.batch_no} ${b.supplier_name || ''} ${b.purchase_ref || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [batches, searchText, supplierFilter, expiryFilter, showExhausted]);

  async function handleCreateSupplier(e) {
    e.preventDefault();
    setSubmitting(true);
    setModalError('');
    try {
      await api.createSupplier(supplierForm);
      setSupplierForm({ name: '', phone: '', gstin: '', address: '' });
      setActiveModal(null);
      setSuccessMsg('Supplier added.');
      await loadAll();
    } catch (err) {
      setModalError(err.message || 'Failed to add supplier.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreatePurchase(e) {
    e.preventDefault();
    setModalError('');
    const qty = parseFloat(purchaseForm.received_qty);
    const cost = parseFloat(purchaseForm.unit_cost);
    const mrp = parseFloat(purchaseForm.mrp);
    if (!Number.isFinite(qty) || qty <= 0) {
      setModalError('Received quantity must be greater than zero.');
      return;
    }
    if (!Number.isFinite(cost) || cost < 0 || !Number.isFinite(mrp) || mrp < 0) {
      setModalError('Cost and MRP must be zero or positive.');
      return;
    }

    setSubmitting(true);
    try {
      await api.createPurchaseBatch(purchaseForm);
      setActiveModal(null);
      setSuccessMsg('Purchase batch recorded and stock updated.');
      setPurchaseForm((prev) => ({
        ...prev,
        batch_no: '',
        purchase_ref: '',
        received_qty: '',
        unit_cost: '',
        mrp: '',
        expiry_date: '',
        notes: '',
        idempotency_key: createIdemKey('pur'),
      }));
      await loadAll();
      if (onStockUpdated) onStockUpdated();
    } catch (err) {
      setModalError(err.message || 'Failed to create purchase batch.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateOpening(e) {
    e.preventDefault();
    setModalError('');
    const qty = parseFloat(openingForm.qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      setModalError('Opening quantity must be greater than zero.');
      return;
    }
    setSubmitting(true);
    try {
      await api.createOpeningBatch(openingForm);
      setActiveModal(null);
      setSuccessMsg('Opening batch created (system stock total unchanged).');
      setOpeningForm((prev) => ({
        ...prev,
        qty: '',
        unit_cost: '',
        mrp: '',
        expiry_date: '',
        idempotency_key: createIdemKey('opn'),
      }));
      await loadAll();
    } catch (err) {
      setModalError(err.message || 'Failed to create opening batch.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecordLoss(e) {
    e.preventDefault();
    setModalError('');
    const qty = parseFloat(lossForm.qty);
    const maxRem = parseFloat(lossForm.remaining_qty);
    if (!Number.isFinite(qty) || qty <= 0 || qty > maxRem) {
      setModalError(`Loss quantity must be between 0 and ${maxRem}.`);
      return;
    }
    if (!window.confirm(`Confirm recording ${lossForm.loss_type} loss of ${qty} unit(s) from ${lossForm.batch_label}? This will deduct batch and product stock.`)) {
      return;
    }
    setSubmitting(true);
    try {
      await api.recordBatchLoss(lossForm);
      setActiveModal(null);
      setSuccessMsg(`${lossForm.loss_type} loss recorded cleanly.`);
      await loadAll();
      if (onStockUpdated) onStockUpdated();
    } catch (err) {
      setModalError(err.message || 'Failed to record loss.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAutoReconcile() {
    if (!window.confirm('Auto-reconcile over-batched stock using FIFO/FEFO without inventing profit?')) return;
    setErrorMsg('');
    try {
      await api.reconcileBatches({ mode: 'AUTO' });
      setSuccessMsg('Off-flag batch reductions reconciled cleanly.');
      await loadAll();
    } catch (err) {
      setErrorMsg(err.message || 'Reconciliation failed.');
    }
  }

  function handleDownloadOpeningTemplate() {
    const sampleRows = openingSummary
      .filter((s) => parseFloat(s.unbatched_qty) > 0)
      .map((s) => ({
        product_id: s.product_id,
        batch_no: 'OPENING-1',
        purchase_date: new Date().toISOString().split('T')[0],
        qty: parseFloat(s.unbatched_qty),
        unit_cost: '',
        mrp: '',
        gst_rate: parseFloat(s.gst_rate) || 18,
        expiry_date: '',
        notes: 'Opening stock',
      }));
    const ws = XLSX.utils.json_to_sheet(
      sampleRows.length > 0
        ? sampleRows
        : [{ product_id: 'PRD-0001', batch_no: 'OPENING-1', purchase_date: '2026-12-28', qty: 10, unit_cost: 80, mrp: 120, gst_rate: 18, expiry_date: '', notes: '' }]
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'OpeningBatches');
    XLSX.writeFile(wb, 'BillDesk_Opening_Batches_Template.xlsx');
  }

  function handleExcelFileSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setModalError('');
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target.result, { type: 'array' });
        const firstSheet = wb.Sheets[wb.SheetNames[0]];
        const parsed = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });
        if (!parsed || parsed.length === 0) {
          setModalError('Excel sheet contains no rows.');
          return;
        }
        setImportRows(parsed);
        setImportIdemKey(createIdemKey('imp'));
        setActiveModal('import');
      } catch (err) {
        setModalError(err.message || 'Failed to parse Excel file.');
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsArrayBuffer(file);
  }

  async function handleConfirmImport() {
    setModalError('');
    setSubmitting(true);
    try {
      const res = await api.importOpeningBatches({ rows: importRows, idempotency_key: importIdemKey });
      setActiveModal(null);
      setImportRows([]);
      setSuccessMsg(`Imported ${res?.data?.imported_count || 0} opening batch(es) successfully.`);
      await loadAll();
    } catch (err) {
      setModalError(err.message || 'Import validation failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Header & Actions */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Layers size={18} color="var(--color-primary)" />
          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              type="button"
              className={`btn btn-sm ${subView === 'list' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setSubView('list')}
            >
              Batch List ({batches.length})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${subView === 'opening' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setSubView('opening')}
            >
              Opening Stock ({openingSummary.filter((s) => parseFloat(s.unbatched_qty) > 0).length} pending)
            </button>
          </div>
        </div>

        {canCreate && (
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setModalError(''); setActiveModal('supplier'); }}>
              <Plus size={14} /> Supplier
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setModalError('');
                const firstUnbatched = openingSummary.find((s) => parseFloat(s.unbatched_qty) > 0) || openingSummary[0];
                setOpeningForm((p) => ({
                  ...p,
                  product_id: firstUnbatched?.product_id || products[0]?.product_id || '',
                  gst_rate: firstUnbatched?.gst_rate || '18',
                  idempotency_key: createIdemKey('opn'),
                }));
                setActiveModal('opening');
              }}
            >
              <PackagePlus size={14} /> Opening Batch
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setModalError('');
                setPurchaseForm((p) => ({ ...p, product_id: products[0]?.product_id || '', idempotency_key: createIdemKey('pur') }));
                setActiveModal('purchase');
              }}
            >
              <Plus size={14} /> Purchase Batch
            </button>
          </div>
        )}
      </div>

      {successMsg && (
        <div className="banner" style={{ background: '#ecfdf5', borderColor: '#a7f3d0', color: '#065f46' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle2 size={16} /> <span>{successMsg}</span>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="banner banner-warning" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><AlertCircle size={16} /> {errorMsg}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadAll}><RefreshCw size={13} /> Retry</button>
        </div>
      )}

      {reconciliation.length > 0 && (
        <div className="banner" style={{ background: '#fffbeb', borderColor: '#fde68a', color: '#92400e', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <span style={{ fontSize: '0.85rem' }}>
            <strong>Stock Variance Detected:</strong> {reconciliation.length} product(s) have stock vs. batch variance.
          </span>
          {canEdit && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleAutoReconcile}>
              <RefreshCw size={13} /> Auto-Reconcile Sales
            </button>
          )}
        </div>
      )}

      {/* SUBVIEW 1: BATCH LIST WITH FILTERS & SEARCH */}
      {subView === 'list' && (
        <>
          <div className="card" style={{ padding: '0.9rem 1.15rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: '1 1 220px' }}>
              <Search size={15} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="form-input"
                style={{ paddingLeft: '32px' }}
                placeholder="Search product ID, batch no, ref, supplier..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </div>
            <select className="form-select" style={{ width: '170px' }} value={supplierFilter} onChange={(e) => setSupplierFilter(e.target.value)}>
              <option value="">All Suppliers</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <select className="form-select" style={{ width: '165px' }} value={expiryFilter} onChange={(e) => setExpiryFilter(e.target.value)}>
              <option value="ALL">All Expiry</option>
              <option value="EXPIRING_SOON">Expiring ≤ 30d</option>
              <option value="EXPIRED">Expired</option>
              <option value="NO_EXPIRY">No Expiry</option>
            </select>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={showExhausted} onChange={(e) => setShowExhausted(e.target.checked)} />
              Show Empty
            </label>
          </div>

          <div className="table-container card enterprise-card-flush">
            <table className="enterprise-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Batch No</th>
                  <th>Supplier</th>
                  <th>Date</th>
                  <th>Expiry</th>
                  <th style={{ textAlign: 'right' }}>Age (d)</th>
                  {canViewFinancials && <th style={{ textAlign: 'right' }}>Cost</th>}
                  <th style={{ textAlign: 'right' }}>MRP</th>
                  <th style={{ textAlign: 'right' }}>Rem / Recv</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={canViewFinancials ? 10 : 9} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>Loading batches...</td></tr>
                ) : filteredBatches.length === 0 ? (
                  <tr><td colSpan={canViewFinancials ? 10 : 9} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>No batches match the current filters.</td></tr>
                ) : (
                  filteredBatches.map((b) => (
                    <tr key={b.id}>
                      <td><strong>{b.product_id}</strong></td>
                      <td>
                        <span style={{ fontFamily: 'monospace', fontSize: '0.82rem' }}>{b.batch_no}</span>
                        {b.is_opening && <span className="badge badge-info" style={{ marginLeft: '6px', fontSize: '0.68rem' }}>Opening</span>}
                      </td>
                      <td>{b.supplier_name || '—'}</td>
                      <td>{b.purchase_date}</td>
                      <td style={{ color: b.is_expired ? 'var(--color-danger)' : undefined }}>{b.expiry_date || '—'}</td>
                      <td style={{ textAlign: 'right' }}>{b.age_days ?? 0}</td>
                      {canViewFinancials && (
                        <td style={{ textAlign: 'right' }}>{b.unit_cost !== null ? formatCurrency(b.unit_cost) : '—'}</td>
                      )}
                      <td style={{ textAlign: 'right' }}>{formatCurrency(b.mrp)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 600 }}>{b.remaining_qty} / {b.received_qty}</td>
                      <td style={{ textAlign: 'right' }}>
                        {canEdit && parseFloat(b.remaining_qty) > 0 && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setModalError('');
                              setLossForm({
                                batch_id: b.id,
                                batch_label: `${b.product_id} (${b.batch_no})`,
                                remaining_qty: b.remaining_qty,
                                loss_type: 'DAMAGE',
                                qty: '',
                                notes: '',
                                idempotency_key: createIdemKey('loss'),
                              });
                              setActiveModal('loss');
                            }}
                          >
                            Damage / Expiry
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* SUBVIEW 2: OPENING STOCK SUMMARY & EXCEL IMPORT */}
      {subView === 'opening' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div className="card" style={{ padding: '0.95rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              Opening batches attach cost &amp; MRP to unbatched stock without altering system totals.
            </div>
            {canCreate && (
              <div style={{ display: 'flex', gap: '8px' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownloadOpeningTemplate}>
                  <Download size={14} /> Template (.xlsx)
                </button>
                <input ref={fileInputRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={handleExcelFileSelect} />
                <button type="button" className="btn btn-primary btn-sm" onClick={() => fileInputRef.current?.click()}>
                  <Upload size={14} /> Import Excel
                </button>
              </div>
            )}
          </div>

          <div className="table-container card enterprise-card-flush">
            <table className="enterprise-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th style={{ textAlign: 'right' }}>System Qty</th>
                  <th style={{ textAlign: 'right' }}>Batched Qty</th>
                  <th style={{ textAlign: 'right' }}>Unbatched Qty</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {openingSummary.length === 0 ? (
                  <tr><td colSpan="5" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>No inventory products found.</td></tr>
                ) : (
                  openingSummary.map((row) => {
                    const hasUnbatched = parseFloat(row.unbatched_qty) > 0;
                    return (
                      <tr key={row.product_id}>
                        <td><strong>{row.name}</strong> <span style={{ fontFamily: 'monospace', fontSize: '0.78rem', color: 'var(--text-muted)' }}>({row.product_id})</span></td>
                        <td style={{ textAlign: 'right' }}>{row.system_qty} {row.unit}</td>
                        <td style={{ textAlign: 'right' }}>{row.batched_qty}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: hasUnbatched ? 'var(--color-danger)' : 'var(--color-success)' }}>
                          {row.unbatched_qty}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {canCreate && hasUnbatched && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setModalError('');
                                setOpeningForm((p) => ({
                                  ...p,
                                  product_id: row.product_id,
                                  qty: row.unbatched_qty,
                                  gst_rate: row.gst_rate || '18',
                                  idempotency_key: createIdemKey('opn'),
                                }));
                                setActiveModal('opening');
                              }}
                            >
                              + Add Opening
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Purchase Batch Modal */}
      <Modal isOpen={activeModal === 'purchase'} onClose={() => setActiveModal(null)} title="Record Purchase Batch">
        <form onSubmit={handleCreatePurchase} className="enterprise-form-stack">
          {modalError && <div className="banner banner-warning" style={{ margin: 0, padding: '0.5rem 0.75rem' }}>{modalError}</div>}
          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Product *</label>
              <select className="form-select" required value={purchaseForm.product_id} onChange={(e) => setPurchaseForm({ ...purchaseForm, product_id: e.target.value })}>
                <option value="">Select product...</option>
                {products.map((p) => (
                  <option key={p.product_id} value={p.product_id}>{p.name} ({p.product_id})</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Supplier</label>
              <select className="form-select" value={purchaseForm.supplier_id} onChange={(e) => setPurchaseForm({ ...purchaseForm, supplier_id: e.target.value })}>
                <option value="">None / Direct</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="form-grid-3">
            <div className="form-group">
              <label className="form-label">Batch No</label>
              <input type="text" className="form-input" placeholder="Auto if blank" value={purchaseForm.batch_no} onChange={(e) => setPurchaseForm({ ...purchaseForm, batch_no: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Purchase Reference</label>
              <input type="text" className="form-input" placeholder="Bill / PO No" value={purchaseForm.purchase_ref} onChange={(e) => setPurchaseForm({ ...purchaseForm, purchase_ref: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Purchase Date *</label>
              <input type="date" className="form-input" required value={purchaseForm.purchase_date} onChange={(e) => setPurchaseForm({ ...purchaseForm, purchase_date: e.target.value })} />
            </div>
          </div>
          <div className="form-grid-3">
            <div className="form-group">
              <label className="form-label">Received Qty *</label>
              <input type="number" step="0.001" min="0.001" className="form-input" required value={purchaseForm.received_qty} onChange={(e) => setPurchaseForm({ ...purchaseForm, received_qty: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Unit Cost (Excl. GST) *</label>
              <input type="number" step="0.0001" min="0" className="form-input" required value={purchaseForm.unit_cost} onChange={(e) => setPurchaseForm({ ...purchaseForm, unit_cost: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">MRP (Incl. GST) *</label>
              <input type="number" step="0.01" min="0" className="form-input" required value={purchaseForm.mrp} onChange={(e) => setPurchaseForm({ ...purchaseForm, mrp: e.target.value })} />
            </div>
          </div>
          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">GST Rate (%)</label>
              <select
                className="form-select"
                value={String(purchaseForm.gst_rate)}
                onChange={(e) => setPurchaseForm({ ...purchaseForm, gst_rate: e.target.value })}
              >
                {GST_SLABS.map((slab) => (
                  <option key={slab.value} value={slab.value}>
                    {slab.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Expiry Date (Optional)</label>
              <input type="date" className="form-input" value={purchaseForm.expiry_date} onChange={(e) => setPurchaseForm({ ...purchaseForm, expiry_date: e.target.value })} />
            </div>
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Notes</label>
            <input type="text" className="form-input" placeholder="Optional remarks" value={purchaseForm.notes} onChange={(e) => setPurchaseForm({ ...purchaseForm, notes: e.target.value })} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setActiveModal(null)} disabled={submitting}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Saving...' : 'Save Purchase Batch'}</button>
          </div>
        </form>
      </Modal>

      {/* Opening Batch Modal */}
      <Modal isOpen={activeModal === 'opening'} onClose={() => setActiveModal(null)} title="Add Opening Batch (Existing Stock)">
        <form onSubmit={handleCreateOpening} className="enterprise-form-stack">
          {modalError && <div className="banner banner-warning" style={{ margin: 0, padding: '0.5rem 0.75rem' }}>{modalError}</div>}
          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Product *</label>
              <select className="form-select" required value={openingForm.product_id} onChange={(e) => setOpeningForm({ ...openingForm, product_id: e.target.value })}>
                <option value="">Select product...</option>
                {openingSummary.map((p) => (
                  <option key={p.product_id} value={p.product_id}>{p.name} (Unbatched: {p.unbatched_qty})</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Batch No</label>
              <input type="text" className="form-input" value={openingForm.batch_no} onChange={(e) => setOpeningForm({ ...openingForm, batch_no: e.target.value })} />
            </div>
          </div>
          <div className="form-grid-3">
            <div className="form-group">
              <label className="form-label">Opening Qty *</label>
              <input type="number" step="0.001" min="0.001" className="form-input" required value={openingForm.qty} onChange={(e) => setOpeningForm({ ...openingForm, qty: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Unit Cost (Excl. GST) *</label>
              <input type="number" step="0.0001" min="0" className="form-input" required value={openingForm.unit_cost} onChange={(e) => setOpeningForm({ ...openingForm, unit_cost: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">MRP (Incl. GST) *</label>
              <input type="number" step="0.01" min="0" className="form-input" required value={openingForm.mrp} onChange={(e) => setOpeningForm({ ...openingForm, mrp: e.target.value })} />
            </div>
          </div>
          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">GST Rate (%)</label>
              <select
                className="form-select"
                value={String(openingForm.gst_rate)}
                onChange={(e) => setOpeningForm({ ...openingForm, gst_rate: e.target.value })}
              >
                {GST_SLABS.map((slab) => (
                  <option key={slab.value} value={slab.value}>
                    {slab.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Expiry Date (Optional)</label>
              <input type="date" className="form-input" value={openingForm.expiry_date} onChange={(e) => setOpeningForm({ ...openingForm, expiry_date: e.target.value })} />
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setActiveModal(null)} disabled={submitting}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Saving...' : 'Create Opening Batch'}</button>
          </div>
        </form>
      </Modal>

      {/* Validated Excel Import Preview Modal */}
      <Modal isOpen={activeModal === 'import'} onClose={() => setActiveModal(null)} title={`Import Opening Batches (${importRows.length} rows)`}>
        <div className="enterprise-form-stack">
          {modalError && <div className="banner banner-warning" style={{ margin: 0, padding: '0.6rem 0.85rem', whiteSpace: 'pre-line', fontSize: '0.8rem' }}>{modalError}</div>}
          <div style={{ maxHeight: '280px', overflowY: 'auto' }}>
            <table className="enterprise-table">
              <thead>
                <tr><th>Product</th><th>Batch</th><th style={{ textAlign: 'right' }}>Qty</th><th style={{ textAlign: 'right' }}>Cost</th><th style={{ textAlign: 'right' }}>MRP</th></tr>
              </thead>
              <tbody>
                {importRows.map((r, i) => (
                  <tr key={i}>
                    <td>{r.product_id}</td>
                    <td>{r.batch_no || `OPEN-${i + 2}`}</td>
                    <td style={{ textAlign: 'right' }}>{r.qty}</td>
                    <td style={{ textAlign: 'right' }}>{r.unit_cost}</td>
                    <td style={{ textAlign: 'right' }}>{r.mrp}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setActiveModal(null)} disabled={submitting}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={handleConfirmImport} disabled={submitting}>{submitting ? 'Importing...' : 'Validate & Import'}</button>
          </div>
        </div>
      </Modal>

      {/* Supplier Modal */}
      <Modal isOpen={activeModal === 'supplier'} onClose={() => setActiveModal(null)} title="Add Supplier">
        <form onSubmit={handleCreateSupplier} className="enterprise-form-stack">
          {modalError && <div className="banner banner-warning" style={{ margin: 0, padding: '0.5rem 0.75rem' }}>{modalError}</div>}
          <div className="form-group">
            <label className="form-label">Supplier Name *</label>
            <input type="text" className="form-input" required value={supplierForm.name} onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })} />
          </div>
          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Phone</label>
              <input type="text" className="form-input" value={supplierForm.phone} onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">GSTIN</label>
              <input type="text" className="form-input" value={supplierForm.gstin} onChange={(e) => setSupplierForm({ ...supplierForm, gstin: e.target.value })} />
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setActiveModal(null)} disabled={submitting}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Saving...' : 'Save Supplier'}</button>
          </div>
        </form>
      </Modal>

      {/* Damage / Expiry Loss Modal */}
      <Modal isOpen={activeModal === 'loss'} onClose={() => setActiveModal(null)} title={`Record Loss — ${lossForm.batch_label}`}>
        <form onSubmit={handleRecordLoss} className="enterprise-form-stack">
          {modalError && <div className="banner banner-warning" style={{ margin: 0, padding: '0.5rem 0.75rem' }}>{modalError}</div>}
          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Loss Type *</label>
              <select className="form-select" value={lossForm.loss_type} onChange={(e) => setLossForm({ ...lossForm, loss_type: e.target.value })}>
                <option value="DAMAGE">DAMAGE</option>
                <option value="EXPIRY">EXPIRY</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Quantity * (Max: {lossForm.remaining_qty})</label>
              <input type="number" step="0.001" min="0.001" max={lossForm.remaining_qty} className="form-input" required value={lossForm.qty} onChange={(e) => setLossForm({ ...lossForm, qty: e.target.value })} />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Notes</label>
            <input type="text" className="form-input" placeholder="Reason..." value={lossForm.notes} onChange={(e) => setLossForm({ ...lossForm, notes: e.target.value })} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setActiveModal(null)} disabled={submitting}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Saving...' : 'Record Loss'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
