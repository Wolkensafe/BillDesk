import React, { useState, useEffect } from 'react';
import {
  Plus,
  Search,
  AlertTriangle,
  CheckCircle2,
  Edit2,
  Trash2,
  History,
  X,
} from 'lucide-react';
import Modal from '../common/Modal';
import BatchInventorySection from '../batches/BatchInventorySection';
import { api } from '../../api';
import { formatCurrency } from '../../utils/formatters';

export default function InventoryView({ refreshTrigger, canDo = () => true }) {
  const [products, setProducts] = useState([]);
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('products'); // 'products' or 'movements' or 'batches'
  const [batchEnabled, setBatchEnabled] = useState(false);

  // Form Modal state (Add or Edit)
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formMode, setFormMode] = useState('add'); // 'add' or 'edit'
  const [editingId, setEditingId] = useState(null);
  const [matchedExisting, setMatchedExisting] = useState(null);
  const [formData, setFormData] = useState({
    product_id: '',
    name: '',
    unit: 'pcs',
    price: '',
    stock_qty: '',
    min_stock: '10',
    description: '',
    hsn_code: '',
    gst_rate: '18',
    discount_pct: '0',
  });
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    loadProducts(searchQuery);
    loadMovements();
    api.getBatchStatus().then((r) => setBatchEnabled(Boolean(r?.data?.enabled))).catch(() => setBatchEnabled(false));
  }, [refreshTrigger]);

  // Debounced search on typing
  useEffect(() => {
    const timer = setTimeout(() => {
      loadProducts(searchQuery);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  async function loadProducts(q = '') {
    setLoading(true);
    try {
      const res = await api.getProducts(q);
      setProducts(res.data || []);
    } catch (err) {
      console.error('Failed to load products:', err);
    } finally {
      setLoading(false);
    }
  }

  async function loadMovements() {
    try {
      const res = await api.getStockMovements();
      setMovements(res.data || []);
    } catch (err) {
      console.error('Failed to load stock movements:', err);
    }
  }

  function handleOpenAdd() {
    setFormMode('add');
    setEditingId(null);
    setMatchedExisting(null);
    setFormData({
      product_id: '',
      name: '',
      unit: 'pcs',
      price: '',
      stock_qty: '',
      min_stock: '10',
      description: '',
      hsn_code: '',
      gst_rate: '18',
      discount_pct: '0',
    });
    setFormError(null);
    setIsFormOpen(true);
  }

  function handleOpenEdit(product) {
    setFormMode('edit');
    setEditingId(product.product_id);
    setMatchedExisting(null);
    setFormData({
      product_id: product.product_id,
      name: product.name,
      unit: product.unit || 'pcs',
      price: product.price,
      stock_qty: product.stock_qty,
      min_stock: product.min_stock,
      description: product.description || '',
      hsn_code: product.hsn_code || '',
      gst_rate: product.gst_rate !== undefined ? product.gst_rate : '18',
      discount_pct: product.discount_pct !== undefined ? product.discount_pct : '0',
    });
    setFormError(null);
    setIsFormOpen(true);
  }

  function applyMatchedProduct(found, typedId) {
    setMatchedExisting(found);
    setFormData((prev) => ({
      ...prev,
      product_id: typedId !== undefined ? typedId : prev.product_id,
      name: found.name || '',
      unit: found.unit || 'pcs',
      price: found.price !== undefined ? found.price : '',
      min_stock: found.min_stock !== undefined ? found.min_stock : '10',
      description: found.description || '',
      hsn_code: found.hsn_code || '',
      gst_rate: found.gst_rate !== undefined ? String(found.gst_rate) : '18',
      discount_pct: found.discount_pct !== undefined ? String(found.discount_pct) : '0',
    }));
  }

  function handleProductIdChange(value) {
    if (formMode !== 'add') return;
    const trimmed = value.trim().toLowerCase();
    const found = trimmed
      ? products.find((p) => p.product_id.toLowerCase() === trimmed)
      : null;

    if (found) {
      applyMatchedProduct(found, value);
    } else if (matchedExisting) {
      setMatchedExisting(null);
      setFormData({
        product_id: value,
        name: '',
        unit: 'pcs',
        price: '',
        stock_qty: '',
        min_stock: '10',
        description: '',
        hsn_code: '',
        gst_rate: '18',
        discount_pct: '0',
      });
    } else {
      setFormData((prev) => ({ ...prev, product_id: value }));
    }
  }

  async function handleProductIdBlur() {
    if (formMode !== 'add' || matchedExisting) return;
    const trimmed = formData.product_id.trim();
    if (!trimmed) return;
    try {
      const res = await api.getProduct(trimmed);
      if (res && res.success && res.data) {
        applyMatchedProduct(res.data, trimmed);
      }
    } catch (_err) {
      // Not found — user is creating a new product
    }
  }

  async function handleSaveProduct(e) {
    e.preventDefault();
    setFormError(null);

    if (!formData.name.trim()) {
      setFormError('Product Name is required.');
      return;
    }

    const parsedPrice = parseFloat(formData.price) || 0;
    const parsedStock = parseFloat(formData.stock_qty) || 0;
    const parsedMinStock = parseFloat(formData.min_stock) || 0;
    const parsedDiscount = parseFloat(formData.discount_pct) || 0;

    if (parsedPrice < 0 || parsedStock < 0 || parsedMinStock < 0) {
      setFormError('Price, Stock Quantity, and Min Stock Threshold cannot be negative.');
      return;
    }
    if (parsedDiscount < 0 || parsedDiscount > 100) {
      setFormError('Discount (%) must be between 0 and 100.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: formData.name.trim(),
        unit: formData.unit.trim(),
        price: parsedPrice,
        stock_qty: parsedStock,
        min_stock: parsedMinStock,
        description: formData.description.trim(),
        hsn_code: formData.hsn_code.trim(),
        gst_rate: parseFloat(formData.gst_rate) || 0,
        discount_pct: Math.round(parsedDiscount * 100) / 100,
      };

      if (formMode === 'add') {
        if (formData.product_id.trim()) {
          payload.product_id = formData.product_id.trim();
        }
        await api.createProduct(payload);
      } else {
        await api.updateProduct(editingId, payload);
      }

      setIsFormOpen(false);
      loadProducts(searchQuery);
      loadMovements();
    } catch (err) {
      setFormError(err.message || 'Error saving product.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteProduct(product) {
    if (!window.confirm(`Are you sure you want to delete product '${product.name}' (${product.product_id})?`)) {
      return;
    }

    try {
      await api.deleteProduct(product.product_id);
      loadProducts(searchQuery);
      loadMovements();
    } catch (err) {
      alert(`Delete failed: ${err.message}`);
    }
  }

  return (
    <div>
      {/* Top Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.65rem', fontWeight: 800 }}>Inventory Module</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginTop: '2px' }}>
            Live stock tracking, low-stock threshold alerts, quick stock updates, and complete movement logs.
          </p>
        </div>

        {canDo('inventory', 'create') && (
          <button className="btn btn-primary" onClick={handleOpenAdd}>
            <Plus size={16} /> Add Product
          </button>
        )}
      </div>

      {/* Tabs & Search Filter Card */}
      <div className="card" style={{ padding: '1rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          {/* Sub-tabs */}
          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              className={`btn btn-sm ${activeTab === 'products' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setActiveTab('products')}
            >
              All Products ({products.length})
            </button>
            {canDo('inventory', 'view_movement_logs') && (
              <button
                className={`btn btn-sm ${activeTab === 'movements' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setActiveTab('movements')}
              >
                <History size={14} /> Movement Logs ({movements.length})
              </button>
            )}
            {batchEnabled && (
              <button
                className={`btn btn-sm ${activeTab === 'batches' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setActiveTab('batches')}
              >
                Batches &amp; Purchases
              </button>
            )}
          </div>

          {/* Search Box */}
          {activeTab === 'products' && (
            <div style={{ position: 'relative', width: '320px', maxWidth: '100%' }}>
              <Search
                size={16}
                style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
              />
              <input
                type="text"
                className="form-input"
                style={{ paddingLeft: '34px', paddingRight: '28px' }}
                placeholder="Search products by ID or Name (?q=)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', border: 'none', background: 'transparent', cursor: 'pointer' }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Products Table */}
      {activeTab === 'products' && (
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th style={{ width: '12%', whiteSpace: 'nowrap' }}>ID</th>
                <th style={{ width: '28%' }}>Name</th>
                <th style={{ width: '8%', whiteSpace: 'nowrap' }}>Unit</th>
                <th style={{ width: '14%', textAlign: 'right', whiteSpace: 'nowrap' }}>Price</th>
                <th style={{ width: '10%', textAlign: 'center', whiteSpace: 'nowrap' }}>Stock</th>
                <th style={{ width: '10%', textAlign: 'center', whiteSpace: 'nowrap' }}>Status</th>
                <th style={{ width: '18%', textAlign: 'center', whiteSpace: 'nowrap' }}>Quick Stock & Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && products.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', padding: '3.5rem', color: 'var(--text-muted)' }}>
                    Loading products...
                  </td>
                </tr>
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', padding: '3.5rem', color: 'var(--text-muted)' }}>
                    {searchQuery ? `No products match '${searchQuery}'` : 'No products found. Click "Add Product" to add your first item.'}
                  </td>
                </tr>
              ) : (
                products.map((p) => {
                  const isLow = p.stock_qty <= p.min_stock;

                  return (
                    <tr key={p.product_id} className={isLow ? 'row-low-stock' : ''}>
                      {/* ID */}
                      <td>
                        <span style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--color-primary)', fontSize: '0.875rem' }}>
                          {p.product_id}
                        </span>
                      </td>

                      {/* Name */}
                      <td>
                        <div style={{ fontWeight: 600 }}>{p.name}</div>
                        {isLow && (
                          <div style={{ fontSize: '0.72rem', color: 'var(--color-danger)', fontWeight: 600, marginTop: '2px' }}>
                            ⚠️ At/below minimum stock ({p.min_stock} {p.unit})
                          </div>
                        )}
                      </td>

                      {/* Unit */}
                      <td>
                        <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>{p.unit}</span>
                      </td>

                      {/* Price */}
                      <td style={{ textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        {formatCurrency(p.price)}
                      </td>

                      {/* Stock */}
                      <td style={{ textAlign: 'center' }}>
                        <span style={{ fontWeight: 800, fontSize: '1rem', color: isLow ? 'var(--color-danger)' : 'inherit' }}>
                          {p.stock_qty}
                        </span>
                      </td>

                      {/* Status (Low/OK) */}
                      <td style={{ textAlign: 'center' }}>
                        {isLow ? (
                          <span
                            title="Low Stock"
                            aria-label="Low Stock"
                            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-danger)' }}
                          >
                            <AlertTriangle size={16} />
                          </span>
                        ) : (
                          <span
                            title="OK"
                            aria-label="OK"
                            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-success)' }}
                          >
                            <CheckCircle2 size={16} />
                          </span>
                        )}
                      </td>

                      {/* Edit/Delete */}
                      <td style={{ textAlign: 'center' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          {/* Edit button */}
                          {canDo('inventory', 'edit') && (
                            <button
                              type="button"
                              className="btn btn-icon btn-secondary btn-sm"
                              onClick={() => handleOpenEdit(p)}
                              title="Edit Product"
                            >
                              <Edit2 size={13} />
                            </button>
                          )}

                          {/* Delete button */}
                          {canDo('inventory', 'delete') && (
                            <button
                              type="button"
                              className="btn btn-icon btn-secondary btn-sm"
                              onClick={() => handleDeleteProduct(p)}
                              title="Delete Product"
                              style={{ color: 'var(--color-danger)' }}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Movement Logs Table */}
      {activeTab === 'movements' && (
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Product ID</th>
                <th>Reference / Doc ID</th>
                <th style={{ textAlign: 'center' }}>Qty Change</th>
                <th>Reason</th>
              </tr>
            </thead>
            <tbody>
              {movements.length === 0 ? (
                <tr>
                  <td colSpan="5" style={{ textAlign: 'center', padding: '3.5rem', color: 'var(--text-muted)' }}>
                    No stock movements recorded yet.
                  </td>
                </tr>
              ) : (
                movements.map((m) => (
                  <tr key={m.id}>
                    <td style={{ fontSize: '0.825rem', color: 'var(--text-secondary)' }}>
                      {m.created_at ? new Date(m.created_at).toLocaleString() : 'N/A'}
                    </td>
                    <td>
                      <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{m.product_id}</span>
                    </td>
                    <td>
                      <span style={{ fontFamily: 'monospace', color: 'var(--color-primary)', fontWeight: 600 }}>
                        {m.doc_id || 'MANUAL'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <span
                        className="badge"
                        style={{
                          backgroundColor: m.qty_change < 0 ? 'var(--color-danger-light)' : 'var(--color-success-light)',
                          color: m.qty_change < 0 ? 'var(--color-danger)' : 'var(--color-success)',
                          fontWeight: 800,
                        }}
                      >
                        {m.qty_change > 0 ? `+${m.qty_change}` : m.qty_change}
                      </span>
                    </td>
                    <td>{m.reason || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {batchEnabled && activeTab === 'batches' && (
        <BatchInventorySection
          products={products}
          canViewFinancials={canDo('dashboard', 'view_financials')}
          canCreate={canDo('inventory', 'create')}
          canEdit={canDo('inventory', 'edit')}
          onStockUpdated={() => {
            loadProducts(searchQuery);
            loadMovements();
          }}
        />
      )}

      {/* Add / Edit Product Modal */}
      <Modal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={formMode === 'add' ? 'Add New Product' : `Edit Product: ${editingId}`}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setIsFormOpen(false)}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleSaveProduct}
              disabled={submitting}
            >
              {submitting ? 'Saving...' : formMode === 'add' ? (matchedExisting ? 'Add Stock' : 'Create Product') : 'Save Changes'}
            </button>
          </>
        }
      >
        <form onSubmit={handleSaveProduct}>
          {formError && (
            <div className="banner banner-warning" style={{ marginBottom: '1rem' }}>
              <AlertTriangle size={18} />
              <span>{formError}</span>
            </div>
          )}

          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Product ID</label>
              <input
                type="text"
                className="form-input"
                placeholder={formMode === 'add' ? 'Leave blank to auto-generate' : ''}
                value={formData.product_id}
                onChange={(e) => handleProductIdChange(e.target.value)}
                onBlur={handleProductIdBlur}
                disabled={formMode === 'edit'}
              />
              {formMode === 'add' && matchedExisting && (
                <div style={{ fontSize: '0.75rem', color: 'var(--color-primary)', marginTop: '4px' }}>
                  Existing product found ({matchedExisting.product_id}) — Current stock: <strong>{matchedExisting.stock_qty} {matchedExisting.unit}</strong>
                </div>
              )}
            </div>

            <div className="form-group">
              <label className="form-label">Unit of Measure *</label>
              <select
                className="form-select"
                value={formData.unit}
                onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                disabled={formMode === 'add' && Boolean(matchedExisting)}
              >
                <option value="pcs">Pieces (pcs)</option>
                <option value="box">Box (box)</option>
                <option value="pkt">Packet (pkt)</option>
                <option value="kg">Kilograms (kg)</option>
                <option value="mtr">Meters (mtr)</option>
                <option value="set">Set (set)</option>
              </select>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Product Name *</label>
            <input
              type="text"
              className="form-input"
              required
              placeholder="e.g. Stainless Steel Hex Bolt M12"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              disabled={formMode === 'add' && Boolean(matchedExisting)}
            />
          </div>

          <div className="form-grid-3">
            <div className="form-group">
              <label className="form-label">HSN / SAC Code</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. 7318"
                value={formData.hsn_code}
                onChange={(e) => setFormData({ ...formData, hsn_code: e.target.value })}
                disabled={formMode === 'add' && Boolean(matchedExisting)}
              />
            </div>

            <div className="form-group">
              <label className="form-label">GST Rate (%)</label>
              <select
                className="form-select"
                value={formData.gst_rate}
                onChange={(e) => setFormData({ ...formData, gst_rate: e.target.value })}
                disabled={formMode === 'add' && Boolean(matchedExisting)}
              >
                <option value="0">0% (Exempt)</option>
                <option value="5">5%</option>
                <option value="12">12%</option>
                <option value="18">18% (Standard)</option>
                <option value="28">28%</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Discount (%)</label>
              <input
                type="number"
                step="any"
                min="0"
                max="100"
                className="form-input"
                placeholder="0"
                value={formData.discount_pct}
                onChange={(e) => setFormData({ ...formData, discount_pct: e.target.value })}
                disabled={formMode === 'add' && Boolean(matchedExisting)}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Description / Specifications</label>
            <textarea
              rows="2"
              className="form-textarea"
              placeholder="Detailed technical description or specifications..."
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              disabled={formMode === 'add' && Boolean(matchedExisting)}
            />
          </div>

          <div className="form-grid-3">
            <div className="form-group">
              <label className="form-label">Price per Unit (₹) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                className="form-input"
                placeholder="0.00"
                value={formData.price}
                onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                disabled={formMode === 'add' && Boolean(matchedExisting)}
              />
            </div>

            <div className="form-group">
              <label className="form-label">{formMode === 'add' && matchedExisting ? 'Add Stock Quantity *' : 'Stock Quantity *'}</label>
              <input
                type="number"
                step="any"
                min="0"
                required
                className="form-input"
                placeholder="0"
                value={formData.stock_qty}
                onChange={(e) => setFormData({ ...formData, stock_qty: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Min Stock Threshold</label>
              <input
                type="number"
                step="any"
                min="0"
                className="form-input"
                placeholder="10"
                value={formData.min_stock}
                onChange={(e) => setFormData({ ...formData, min_stock: e.target.value })}
                disabled={formMode === 'add' && Boolean(matchedExisting)}
              />
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
