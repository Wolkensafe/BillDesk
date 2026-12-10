import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Trash2, AlertCircle } from 'lucide-react';
import Modal from '../common/Modal';
import Autocomplete from '../common/Autocomplete';
import { api } from '../../api';
import { formatCurrency } from '../../utils/formatters';
import { INDIAN_STATES } from '../../utils/indianStates';

function getTodayString() {
  return new Date().toISOString().split('T')[0];
}

export default function DocumentCreateModal({
  isOpen,
  onClose,
  initialType = 'INVOICE',
  onSuccess,
}) {
  const [docType, setDocType] = useState(initialType);
  const [customerName, setCustomerName] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [customerGstin, setCustomerGstin] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [sameAsBilling, setSameAsBilling] = useState(true);
  const defaultOrgState = (() => {
    try {
      const savedState = localStorage.getItem('billdesk_org_state');
      if (savedState) return savedState;
      const orgRaw = localStorage.getItem('billdesk_org');
      if (orgRaw) {
        const parsed = JSON.parse(orgRaw);
        if (parsed?.orgState) return parsed.orgState;
      }
    } catch (_e) {}
    return 'Delhi';
  })();

  const [placeOfSupply, setPlaceOfSupply] = useState(defaultOrgState);

  const [docDate, setDocDate] = useState(getTodayString);
  const [termsOption, setTermsOption] = useState('Due on Receipt');
  const [customTerms, setCustomTerms] = useState('');
  const [dueDate, setDueDate] = useState('');

  const [discountPct, setDiscountPct] = useState(0);

  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Line items
  const [items, setItems] = useState([
    {
      product_id: '',
      product_name: '',
      description: '',
      hsn_code: '',
      unit: 'unit',
      qty: 1,
      unit_price: 0,
      gst_rate: 18,
      stock_qty: 0,
      line_total: 0,
    },
  ]);

  const fetchInitialData = useCallback(async () => {
    try {
      const [prodRes, custRes, setRes] = await Promise.all([
        api.getProducts(),
        api.getCustomers(),
        api.getSettings(),
      ]);
      setProducts(prodRes.data || []);
      setCustomers(custRes.data || []);
      const sets = setRes.data || {};
      setSettings(sets);
      setPlaceOfSupply((prev) => prev || sets.org_state || defaultOrgState);
      if (sets.terms) {
        setCustomTerms(sets.terms);
      }
    } catch (err) {
      console.error('Failed to load initial data:', err);
    }
  }, [defaultOrgState]);

  useEffect(() => {
    if (isOpen) {
      setDocType(initialType);
      setCustomerName('');
      setCustomerId('');
      setCustomerGstin('');
      setBillingAddress('');
      setShippingAddress('');
      setSameAsBilling(true);
      setPlaceOfSupply(settings?.org_state || defaultOrgState);
      setTermsOption('Due on Receipt');
      setCustomTerms('');
      setDiscountPct(0);
      setDocDate(getTodayString());
      setItems([
        {
          product_id: '',
          product_name: '',
          description: '',
          hsn_code: '',
          unit: 'unit',
          qty: 1,
          unit_price: 0,
          gst_rate: 18,
          stock_qty: 0,
          line_total: 0,
        },
      ]);
      fetchInitialData();
      setError(null);
    }
  }, [isOpen, initialType, fetchInitialData, settings?.org_state]);

  // Recalculate Due Date whenever docDate or termsOption changes
  useEffect(() => {
    if (!docDate) return;
    const baseDate = new Date(docDate);
    if (isNaN(baseDate.getTime())) return;

    let daysToAdd = 0;
    if (termsOption === 'Net 15') daysToAdd = 15;
    else if (termsOption === 'Net 30') daysToAdd = 30;
    else if (termsOption === 'Due on Receipt') daysToAdd = 0;

    if (termsOption !== 'Custom') {
      const calcDate = new Date(baseDate);
      calcDate.setDate(calcDate.getDate() + daysToAdd);
      setDueDate(calcDate.toISOString().split('T')[0]);
    }
  }, [docDate, termsOption]);

  // Keep shipping address synced when sameAsBilling is checked
  useEffect(() => {
    if (sameAsBilling) {
      setShippingAddress(billingAddress);
    }
  }, [sameAsBilling, billingAddress]);

  function handleCustomerSelect(cust) {
    setCustomerName(cust.name);
    setCustomerId(cust.customer_id || '');
    setCustomerGstin(cust.gstin || '');
    setBillingAddress(cust.billing_address || cust.address || '');
    if (sameAsBilling) {
      setShippingAddress(cust.billing_address || cust.address || '');
    } else {
      setShippingAddress(cust.shipping_address || cust.billing_address || cust.address || '');
    }
    if (cust.state) {
      setPlaceOfSupply(cust.state);
    }
  }

  function handleProductSelect(index, selectedProduct) {
    const updated = [...items];
    const qty = updated[index].qty || 1;
    const price = selectedProduct.price !== undefined ? parseFloat(selectedProduct.price) : 0;
    const gst = selectedProduct.gst_rate !== undefined ? parseFloat(selectedProduct.gst_rate) : 18;

    updated[index] = {
      product_id: selectedProduct.product_id,
      product_name: selectedProduct.name,
      description: selectedProduct.description || selectedProduct.name,
      hsn_code: selectedProduct.hsn_code || '',
      unit: selectedProduct.unit || 'unit',
      qty: qty,
      unit_price: price,
      gst_rate: gst,
      stock_qty: selectedProduct.stock_qty,
      line_total: Math.round(qty * price * 100) / 100,
    };
    setItems(updated);
  }

  function handleItemChange(index, field, value) {
    const updated = [...items];
    const item = { ...updated[index], [field]: value };

    if (field === 'product_name') {
      item.product_name = value;
      const q = String(value || '').trim().toLowerCase();
      const matched = products.find(p => p.name.toLowerCase() === q || p.product_id.toLowerCase() === q);
      if (matched) {
        item.product_id = matched.product_id;
        item.description = matched.description || matched.name;
        item.hsn_code = matched.hsn_code || '';
        item.unit = matched.unit || 'unit';
        item.unit_price = parseFloat(matched.price) || 0;
        item.gst_rate = matched.gst_rate !== undefined ? parseFloat(matched.gst_rate) : 18;
        item.stock_qty = matched.stock_qty;
        item.line_total = Math.round((parseFloat(item.qty) || 1) * item.unit_price * 100) / 100;
      }
    }

    if (field === 'qty' || field === 'unit_price') {
      const qty = parseFloat(field === 'qty' ? value : item.qty) || 0;
      const price = parseFloat(field === 'unit_price' ? value : item.unit_price) || 0;
      item.line_total = Math.round(qty * price * 100) / 100;
    }

    updated[index] = item;
    setItems(updated);
  }

  function addItemRow() {
    setItems([
      ...items,
      {
        product_id: '',
        product_name: '',
        description: '',
        hsn_code: '',
        unit: 'unit',
        qty: 1,
        unit_price: 0,
        gst_rate: 18,
        stock_qty: 0,
        line_total: 0,
      },
    ]);
  }

  function removeItemRow(index) {
    if (items.length <= 1) return;
    setItems(items.filter((_, i) => i !== index));
  }

  // --- GST and Financial Calculations ---
  const orgState = (settings?.org_state || 'Delhi').trim().toLowerCase();
  const supplyState = (placeOfSupply || 'Delhi').trim().toLowerCase();
  const isInterState = orgState !== supplyState;
  const effectiveTaxType = isInterState ? 'INTER_STATE' : 'INTRA_STATE';

  const subtotal = items.reduce((sum, item) => sum + (parseFloat(item.line_total) || 0), 0);
  const numDiscountPct = parseFloat(discountPct) || 0;
  const discountAmount = Math.round(subtotal * (numDiscountPct / 100) * 100) / 100;
  const grandTotal = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100);
  const discountFactor = Math.max(0, 1 - numDiscountPct / 100);

  // Reverse GST calculation: Selling price includes GST.
  // Tax = Selling Price * (GST / 100)
  // Base Price = Selling Price - Tax
  let totalCalculatedTax = 0;
  items.forEach((item) => {
    const itemTotal = parseFloat(item.line_total) || 0;
    const itemRate = parseFloat(item.gst_rate) || 0;
    const itemTax = itemTotal * discountFactor * (itemRate / 100);
    totalCalculatedTax += itemTax;
  });

  const roundedTaxAmount = Math.round(totalCalculatedTax * 100) / 100;
  const basePriceSubtotal = Math.max(0, Math.round((grandTotal - roundedTaxAmount) * 100) / 100);

  const cgstAmount = isInterState ? 0 : Math.round((roundedTaxAmount / 2) * 100) / 100;
  const sgstAmount = isInterState ? 0 : Math.round((roundedTaxAmount - cgstAmount) * 100) / 100;
  const igstAmount = isInterState ? roundedTaxAmount : 0;

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);

    if (!customerName.trim()) {
      setError('Please provide a Customer Name.');
      return;
    }

    const validItems = items.filter((i) => i.product_name && i.qty > 0);
    if (validItems.length === 0) {
      setError('Please add at least one product line item from inventory with quantity > 0.');
      return;
    }

    const effectiveTerms = termsOption === 'Custom' ? customTerms : termsOption;

    setLoading(true);
    try {
      const res = await api.createDocument({
        doc_type: docType,
        customer_name: customerName.trim(),
        customer_id: customerId.trim(),
        customer_gstin: customerGstin.trim(),
        billing_address: billingAddress.trim(),
        shipping_address: sameAsBilling ? billingAddress.trim() : shippingAddress.trim(),
        place_of_supply: placeOfSupply.trim(),
        terms: effectiveTerms.trim(),
        due_date: dueDate.trim(),
        tax_type: effectiveTaxType,
        doc_date: docDate,
        tax_pct: 0, // Individual items carry gst_rate
        discount_pct: numDiscountPct,
        status: docType === 'INVOICE' ? 'PENDING' : docType === 'ESTIMATE' ? 'PENDING' : 'ACTIVE',
        items: validItems.map((i) => ({
          product_id: i.product_id,
          product_name: i.product_name,
          description: i.description,
          hsn_code: i.hsn_code,
          unit: i.unit,
          qty: parseFloat(i.qty),
          unit_price: parseFloat(i.unit_price),
          gst_rate: parseFloat(i.gst_rate) || 0,
        })),
      });

      if (onSuccess) onSuccess(res.data);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to create document.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Create New ${docType === 'INVOICE' ? 'Invoice' : docType === 'ESTIMATE' ? 'Estimate' : 'Memo'}`}
      size="extra-large"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSubmit} disabled={loading}>
            {loading ? 'Processing...' : `Save & Issue ${docType}`}
          </button>
        </>
      }
    >
      <form onSubmit={handleSubmit}>
        {error && (
          <div className="banner banner-warning" style={{ marginBottom: '1rem' }}>
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {/* Doc Type Selector */}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '1.25rem' }}>
          {['INVOICE', 'ESTIMATE', 'MEMO'].map((type) => (
            <button
              key={type}
              type="button"
              className={`btn ${docType === type ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setDocType(type)}
              style={{ flex: 1, padding: '0.5rem' }}
            >
              {type}
            </button>
          ))}
        </div>

        {/* SECTION 1: CUSTOMER (BILLER) DETAILS */}
        <div className="card" style={{ padding: '1rem', marginBottom: '1.25rem', background: '#f8fafc' }}>
          <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--color-primary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.75rem' }}>
            1. Customer Details (Pick Saved or Enter New)
          </div>

          <div className="form-grid-3">
            <div className="form-group">
              <label className="form-label">Customer Name *</label>
              <Autocomplete
                items={customers}
                value={customerName}
                onChange={(val) => {
                  setCustomerName(val);
                  setCustomerId(''); // Custom typed customer
                }}
                onSelect={handleCustomerSelect}
                placeholder="Search or type customer name..."
                displayKey="name"
                secondaryKey="phone"
                filterKeys={['name', 'phone', 'email', 'gstin']}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Place of Supply (State) *</label>
              <select
                name="place_of_supply"
                className="form-input"
                required
                value={placeOfSupply}
                onChange={(e) => setPlaceOfSupply(e.target.value)}
                style={{ cursor: 'pointer' }}
              >
                {INDIAN_STATES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              <div style={{ fontSize: '0.72rem', color: isInterState ? '#b45309' : '#047857', marginTop: '3px', fontWeight: 600 }}>
                {isInterState ? '• Inter-State (IGST Applies)' : '• Intra-State (CGST + SGST Applies)'}
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Customer GSTIN</label>
              <input
                type="text"
                name="customer_gstin"
                className="form-input"
                placeholder="e.g. 07AAAAA0000A1Z5"
                value={customerGstin}
                onChange={(e) => setCustomerGstin(e.target.value)}
              />
            </div>
          </div>

          <div className="form-grid-2">
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Billing Address</label>
              <input
                type="text"
                name="billing_address"
                className="form-input"
                placeholder="Street, City, PIN, State"
                value={billingAddress}
                onChange={(e) => setBillingAddress(e.target.value)}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                <label className="form-label" style={{ margin: 0 }}>Shipping Address</label>
                <label style={{ fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', userSelect: 'none', color: '#475569' }}>
                  <input
                    type="checkbox"
                    checked={sameAsBilling}
                    onChange={(e) => setSameAsBilling(e.target.checked)}
                  />
                  <span>Same as billing</span>
                </label>
              </div>
              <input
                type="text"
                name="shipping_address"
                className="form-input"
                disabled={sameAsBilling}
                placeholder={sameAsBilling ? 'Same as billing address' : 'Enter shipping destination'}
                value={sameAsBilling ? billingAddress : shippingAddress}
                onChange={(e) => setShippingAddress(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* SECTION 2: DOCUMENT DATES & TERMS */}
        <div className="form-grid-3" style={{ marginBottom: '1.25rem' }}>
          <div className="form-group">
            <label className="form-label">Invoice Date</label>
            <input
              type="date"
              className="form-input"
              value={docDate}
              onChange={(e) => setDocDate(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Terms</label>
            <select
              className="form-select"
              value={termsOption}
              onChange={(e) => setTermsOption(e.target.value)}
            >
              <option value="Due on Receipt">Due on Receipt</option>
              <option value="Net 15">Net 15 (+15 days)</option>
              <option value="Net 30">Net 30 (+30 days)</option>
              <option value="Custom">Custom</option>
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Due Date</label>
            <input
              type="date"
              className="form-input"
              value={dueDate}
              onChange={(e) => {
                setDueDate(e.target.value);
                setTermsOption('Custom');
              }}
            />
          </div>
        </div>

        {termsOption === 'Custom' && (
          <div className="form-group" style={{ marginBottom: '1.25rem' }}>
            <label className="form-label">Custom Payment Terms / Notes</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Payment due within 45 days of receipt"
              value={customTerms}
              onChange={(e) => setCustomTerms(e.target.value)}
            />
          </div>
        )}

        {/* SECTION 3: LINE ITEMS FROM INVENTORY */}
        <div style={{ marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
            <div>
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--color-primary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                2. Items From Inventory
              </span>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginLeft: '8px' }}>
                (Product Name, Description & HSN are read-only from inventory)
              </span>
            </div>
          </div>

          <div className="table-container" style={{ border: '1px solid var(--border-light)' }}>
            <table className="invoice-items-table">
              <colgroup>
                <col style={{ width: isInterState ? '25%' : '21%' }} />
                <col style={{ width: '9%' }} />
                <col style={{ width: '7%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '7%' }} />
                <col style={{ width: '12%' }} />
                {isInterState ? (
                  <col style={{ width: '13%' }} />
                ) : (
                  <>
                    <col style={{ width: '10%' }} />
                    <col style={{ width: '10%' }} />
                  </>
                )}
                <col style={{ width: '13%' }} />
                <col style={{ width: '4%' }} />
              </colgroup>
              <thead>
                <tr>
                  <th>Item & Description</th>
                  <th style={{ textAlign: 'center' }}>HSN</th>
                  <th style={{ textAlign: 'center' }}>Qty</th>
                  <th style={{ textAlign: 'right' }}>Price (₹)</th>
                  <th style={{ textAlign: 'center' }}>GST</th>
                  <th style={{ textAlign: 'right' }}>Base (₹)</th>
                  {isInterState ? (
                    <th style={{ textAlign: 'right' }}>IGST (₹)</th>
                  ) : (
                    <>
                      <th style={{ textAlign: 'right' }}>CGST (₹)</th>
                      <th style={{ textAlign: 'right' }}>SGST (₹)</th>
                    </>
                  )}
                  <th style={{ textAlign: 'right' }}>Total (₹)</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, idx) => {
                  const lineTotal = parseFloat(item.line_total) || 0;
                  const itemGst = parseFloat(item.gst_rate) || 0;
                  const itemTax = lineTotal * (itemGst / 100);
                  const itemBase = Math.round((lineTotal - itemTax) * 100) / 100;
                  const halfRate = (itemGst / 2).toFixed(itemGst % 2 === 0 ? 0 : 1);
                  const itemCgst = isInterState ? 0 : Math.round((itemTax / 2) * 100) / 100;
                  const itemSgst = isInterState ? 0 : Math.round((itemTax - itemCgst) * 100) / 100;
                  const itemIgst = isInterState ? Math.round(itemTax * 100) / 100 : 0;

                  return (
                    <tr key={idx}>
                      <td>
                        <Autocomplete
                          items={products}
                          value={item.product_name}
                          onChange={(val) => handleItemChange(idx, 'product_name', val)}
                          onSelect={(prod) => handleProductSelect(idx, prod)}
                          placeholder="Pick product from inventory..."
                          displayKey="name"
                          secondaryKey="product_id"
                        />
                        {item.description && (
                          <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '4px', fontStyle: 'italic', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {item.description}
                          </div>
                        )}
                        {docType === 'INVOICE' && item.product_id && (
                          <div style={{ fontSize: '0.7rem', marginTop: '3px', color: item.qty > item.stock_qty ? 'var(--color-danger)' : 'var(--text-muted)' }}>
                            Stock: <strong>{item.stock_qty}</strong> {item.unit || 'units'}
                            {item.qty > item.stock_qty && ' (Exceeds available stock)'}
                          </div>
                        )}
                      </td>
                      <td>
                        <input
                          type="text"
                          className="invoice-item-field hsn-field"
                          placeholder="—"
                          readOnly
                          value={item.hsn_code}
                          title={item.hsn_code ? `HSN Code: ${item.hsn_code}` : 'No HSN code'}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min="1"
                          step="any"
                          required
                          className="invoice-item-field qty-field no-spinner"
                          value={item.qty}
                          onChange={(e) => handleItemChange(idx, 'qty', e.target.value)}
                          placeholder="1"
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          required
                          className="invoice-item-field rate-field no-spinner"
                          value={item.unit_price}
                          onChange={(e) => handleItemChange(idx, 'unit_price', e.target.value)}
                          placeholder="0.00"
                        />
                      </td>
                      <td>
                        <div className="invoice-item-field gst-field" title={`Tax: ${formatCurrency(itemTax)}`}>
                          {item.gst_rate !== undefined ? `${item.gst_rate}%` : '18%'}
                        </div>
                      </td>
                      <td>
                        <div className="invoice-item-calc">
                          <span className="calc-val">{formatCurrency(itemBase)}</span>
                        </div>
                      </td>
                      {isInterState ? (
                        <td>
                          <div className="invoice-item-calc">
                            <span className="calc-val">{formatCurrency(itemIgst)}</span>
                            <span className="calc-sub">{itemGst}%</span>
                          </div>
                        </td>
                      ) : (
                        <>
                          <td>
                            <div className="invoice-item-calc">
                              <span className="calc-val">{formatCurrency(itemCgst)}</span>
                              <span className="calc-sub">{halfRate}%</span>
                            </div>
                          </td>
                          <td>
                            <div className="invoice-item-calc">
                              <span className="calc-val">{formatCurrency(itemSgst)}</span>
                              <span className="calc-sub">{halfRate}%</span>
                            </div>
                          </td>
                        </>
                      )}
                      <td>
                        <div className="invoice-item-amount">
                          {formatCurrency(item.line_total || 0)}
                        </div>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <button
                          type="button"
                          className="invoice-item-del-btn"
                          onClick={() => removeItemRow(idx)}
                          disabled={items.length <= 1}
                          title={items.length <= 1 ? 'Minimum 1 item required' : 'Remove item'}
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={addItemRow}
            style={{ marginTop: '0.75rem' }}
          >
            <Plus size={15} /> Add Another Item
          </button>
        </div>

        {/* SECTION 4: GST SUMMARY & TOTALS */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem', background: '#f8fafc', padding: '1.25rem', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-light)' }}>
          <div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Discount (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                className="form-input"
                value={discountPct}
                onChange={(e) => setDiscountPct(e.target.value)}
              />
            </div>
            <div style={{ marginTop: '0.85rem', fontSize: '0.8rem', color: '#64748b' }}>
              <strong>Tax Mode:</strong> {isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)'}
              <div style={{ marginTop: '2px' }}>
                State: <em>{placeOfSupply}</em> (Origin: <em>{settings?.org_state || 'Delhi'}</em>)
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '0.45rem', borderLeft: '1px solid var(--border-light)', paddingLeft: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Total Base Price (Taxable):</span>
              <span style={{ fontWeight: 600 }}>{formatCurrency(basePriceSubtotal)}</span>
            </div>

            {numDiscountPct > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem', color: 'var(--color-success)' }}>
                <span>Discount ({numDiscountPct}%):</span>
                <span>-{formatCurrency(discountAmount)}</span>
              </div>
            )}

            {roundedTaxAmount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Total Taxes:</span>
                <span style={{ fontWeight: 600, color: '#334155' }}>+{formatCurrency(roundedTaxAmount)}</span>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.25rem', fontWeight: 800, marginTop: '0.4rem', borderTop: '2px solid var(--border-light)', paddingTop: '0.4rem', color: 'var(--color-primary)' }}>
              <span>Total Amount:</span>
              <span>{formatCurrency(grandTotal)}</span>
            </div>
          </div>
        </div>
      </form>
    </Modal>
  );
}
