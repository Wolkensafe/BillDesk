import React, { useState, useEffect } from 'react';
import { Plus, AlertCircle, CheckCircle2, RefreshCw, PackagePlus, Layers } from 'lucide-react';
import Modal from '../common/Modal';
import { api } from '../../api';
import { formatCurrency } from '../../utils/formatters';

function createIdemKey(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function BatchInventorySection({ products = [], onStockUpdated }) {
  const [batches, setBatches] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [reconciliation, setReconciliation] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Modal states: 'purchase' | 'opening' | 'supplier' | 'loss' | null
  const [activeModal, setActiveModal] = useState(null);
  const [submitting, setSubmitting] = useState(false);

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
    loss_type: 'DAMAGE',
    qty: '',
    notes: '',
    idempotency_key: createIdemKey('loss'),
  });

  async function loadAll() {
    setLoading(true);
    try {
      const [bRes, sRes, rRes] = await Promise.all([
        api.getBatches('', true),
        api.getSuppliers(),
        api.reconcileBatches({ mode: 'CHECK' }),
      ]);
      setBatches(bRes.data || []);
      setSuppliers(sRes.data || []);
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

  async function handleCreateSupplier(e) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');
    try {
      await api.createSupplier(supplierForm);
      setSupplierForm({ name: '', phone: '', gstin: '', address: '' });
      setActiveModal(null);
      setSuccessMsg('Supplier added.');
      await loadAll();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to add supplier.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreatePurchase(e) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');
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
      setErrorMsg(err.message || 'Failed to create purchase batch.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateOpening(e) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');
    try {
      await api.createOpeningBatch(openingForm);
      setActiveModal(null);
      setSuccessMsg('Opening batch created (current stock total unchanged).');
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
      setErrorMsg(err.message || 'Failed to create opening batch.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecordLoss(e) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');
    try {
      await api.recordBatchLoss(lossForm);
      setActiveModal(null);
      setSuccessMsg(`${lossForm.loss_type} loss recorded cleanly.`);
      await loadAll();
      if (onStockUpdated) onStockUpdated();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to record loss.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAutoReconcile() {
    setErrorMsg('');
    try {
      await api.reconcileBatches({ mode: 'AUTO' });
      setSuccessMsg('Off-flag batch reductions reconciled cleanly.');
      await loadAll();
    } catch (err) {
      setErrorMsg(err.message || 'Reconciliation failed.');
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Layers size={18} color="var(--color-primary)" />
          <span style={{ fontWeight: 700, fontSize: '1rem' }}>Batch Inventory & Purchases</span>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setActiveModal('supplier')}
          >
            <Plus size={14} /> Supplier
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setOpeningForm((p) => ({ ...p, product_id: products[0]?.product_id || '', idempotency_key: createIdemKey('opn') }));
              setActiveModal('opening');
            }}
          >
            <PackagePlus size={14} /> Opening Batch
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setPurchaseForm((p) => ({ ...p, product_id: products[0]?.product_id || '', idempotency_key: createIdemKey('pur') }));
              setActiveModal('purchase');
            }}
          >
            <Plus size={14} /> Purchase Batch
          </button>
        </div>
      </div>

      {successMsg && (
        <div className="banner" style={{ background: '#ecfdf5', borderColor: '#a7f3d0', color: '#065f46' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle2 size={16} /> <span>{successMsg}</span>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="banner banner-warning">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertCircle size={16} /> <span>{errorMsg}</span>
          </div>
        </div>
      )}

      {reconciliation.length > 0 && (
        <div className="banner" style={{ background: '#fffbeb', borderColor: '#fde68a', color: '#92400e', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <span style={{ fontSize: '0.85rem' }}>
            <strong>Stock Variance Detected:</strong> {reconciliation.length} product(s) have stock vs. batch variance (unbatched opening stock or off-flag changes).
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleAutoReconcile}>
            <RefreshCw size={13} /> Auto-Reconcile Sales
          </button>
        </div>
      )}

      <div className="table-container card" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Batch No</th>
              <th>Supplier</th>
              <th>Purchase Date</th>
              <th>Expiry</th>
              <th style={{ textAlign: 'right' }}>Cost (Excl. GST)</th>
              <th style={{ textAlign: 'right' }}>MRP</th>
              <th style={{ textAlign: 'right' }}>Remaining / Recv</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="9" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>Loading batches...</td></tr>
            ) : batches.length === 0 ? (
              <tr><td colSpan="9" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>No batches recorded yet.</td></tr>
            ) : (
              batches.map((b) => (
                <tr key={b.id}>
                  <td><strong>{b.product_id}</strong></td>
                  <td>
                    <span style={{ fontFamily: 'monospace', fontSize: '0.82rem' }}>{b.batch_no}</span>
                    {b.is_opening && <span className="badge badge-info" style={{ marginLeft: '6px', fontSize: '0.68rem' }}>Opening</span>}
                  </td>
                  <td>{b.supplier_name || '—'}</td>
                  <td>{b.purchase_date}</td>
                  <td>{b.expiry_date || '—'}</td>
                  <td style={{ textAlign: 'right' }}>{formatCurrency(b.unit_cost)}</td>
                  <td style={{ textAlign: 'right' }}>{formatCurrency(b.mrp)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600 }}>
                    {b.remaining_qty} / {b.received_qty}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {parseFloat(b.remaining_qty) > 0 && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setLossForm({ batch_id: b.id, loss_type: 'DAMAGE', qty: '', notes: '', idempotency_key: createIdemKey('loss') });
                          setActiveModal('loss');
                        }}
                      >
                        Loss
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Purchase Batch Modal */}
      <Modal isOpen={activeModal === 'purchase'} onClose={() => setActiveModal(null)} title="Record Purchase Batch">
        <form onSubmit={handleCreatePurchase} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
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
              <label className="form-label">Purchase Date *</label>
              <input type="date" className="form-input" required value={purchaseForm.purchase_date} onChange={(e) => setPurchaseForm({ ...purchaseForm, purchase_date: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Batch No</label>
              <input type="text" className="form-input" placeholder="Auto if blank" value={purchaseForm.batch_no} onChange={(e) => setPurchaseForm({ ...purchaseForm, batch_no: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label">Expiry (Optional)</label>
              <input type="date" className="form-input" value={purchaseForm.expiry_date} onChange={(e) => setPurchaseForm({ ...purchaseForm, expiry_date: e.target.value })} />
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
              <label className="form-label">MRP *</label>
              <input type="number" step="0.01" min="0" className="form-input" required value={purchaseForm.mrp} onChange={(e) => setPurchaseForm({ ...purchaseForm, mrp: e.target.value })} />
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setActiveModal(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Saving...' : 'Save Purchase Batch'}</button>
          </div>
        </form>
      </Modal>

      {/* Opening Batch Modal */}
      <Modal isOpen={activeModal === 'opening'} onClose={() => setActiveModal(null)} title="Add Opening Batch (Existing Stock)">
        <form onSubmit={handleCreateOpening} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Product *</label>
              <select className="form-select" required value={openingForm.product_id} onChange={(e) => setOpeningForm({ ...openingForm, product_id: e.target.value })}>
                <option value="">Select product...</option>
                {products.map((p) => (
                  <option key={p.product_id} value={p.product_id}>{p.name} (Stock: {p.stock_qty})</option>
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
              <label className="form-label">MRP *</label>
              <input type="number" step="0.01" min="0" className="form-input" required value={openingForm.mrp} onChange={(e) => setOpeningForm({ ...openingForm, mrp: e.target.value })} />
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setActiveModal(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Saving...' : 'Create Opening Batch'}</button>
          </div>
        </form>
      </Modal>

      {/* Supplier Modal */}
      <Modal isOpen={activeModal === 'supplier'} onClose={() => setActiveModal(null)} title="Add Supplier">
        <form onSubmit={handleCreateSupplier} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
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
            <button type="button" className="btn btn-secondary" onClick={() => setActiveModal(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Saving...' : 'Save Supplier'}</button>
          </div>
        </form>
      </Modal>

      {/* Damage / Expiry Loss Modal */}
      <Modal isOpen={activeModal === 'loss'} onClose={() => setActiveModal(null)} title="Record Damage / Expiry Loss">
        <form onSubmit={handleRecordLoss} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Loss Type *</label>
              <select className="form-select" value={lossForm.loss_type} onChange={(e) => setLossForm({ ...lossForm, loss_type: e.target.value })}>
                <option value="DAMAGE">DAMAGE</option>
                <option value="EXPIRY">EXPIRY</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Quantity *</label>
              <input type="number" step="0.001" min="0.001" className="form-input" required value={lossForm.qty} onChange={(e) => setLossForm({ ...lossForm, qty: e.target.value })} />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Notes</label>
            <input type="text" className="form-input" placeholder="Reason..." value={lossForm.notes} onChange={(e) => setLossForm({ ...lossForm, notes: e.target.value })} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setActiveModal(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Saving...' : 'Record Loss'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
