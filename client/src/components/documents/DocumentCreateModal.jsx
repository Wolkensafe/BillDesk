import React, { useState, useEffect, useCallback, useRef, useId, useMemo } from 'react';
import { Trash2, AlertCircle } from 'lucide-react';
import Modal from '../common/Modal';
import Autocomplete from '../common/Autocomplete';
import { api } from '../../api';
import { formatCurrency, computeLineWithBaseDiscount } from '../../utils/formatters';
import { INDIAN_STATES } from '../../utils/indianStates';

function getTodayString() {
  return new Date().toISOString().split('T')[0];
}

export default function DocumentCreateModal({
  isOpen,
  onClose,
  initialType = 'INVOICE',
  editingDoc = null,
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
    return '';
  })();

  const defaultShopName = (() => {
    try {
      const orgRaw = localStorage.getItem('billdesk_org');
      if (orgRaw) {
        const parsed = JSON.parse(orgRaw);
        if (parsed?.orgName) return parsed.orgName;
      }
    } catch (_e) {}
    return '';
  })();

  const [placeOfSupply, setPlaceOfSupply] = useState(defaultOrgState);

  const [docDate, setDocDate] = useState(getTodayString);
  const [termsOption, setTermsOption] = useState('Due on Receipt');
  const [customTerms, setCustomTerms] = useState('');
  const [dueDate, setDueDate] = useState('');

  const [bulkDiscountPct, setBulkDiscountPct] = useState('');
  const [productSearch, setProductSearch] = useState('');

  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [settings, setSettings] = useState(null);
  const [batchEnabled, setBatchEnabled] = useState(false);
  const [activeBatches, setActiveBatches] = useState([]);

  // O(1) product lookup index by Product ID for large catalogs (1,000+ products)
  const productByIdMap = useMemo(() => {
    const byId = new Map();
    for (let i = 0; i < products.length; i += 1) {
      const p = products[i];
      if (p.product_id) byId.set(String(p.product_id).trim().toLowerCase(), p);
    }
    return byId;
  }, [products]);
  const shopName = settings?.org_name || defaultShopName || 'My Shop';
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const formId = useId();
  const formTopRef = useRef(null);
  const docIdemKeyRef = useRef(`doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  function showError(message) {
    setError(message);
    setTimeout(() => {
      formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 0);
  }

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
      discount_pct: 0,
      discount_amount: 0,
      stock_qty: 0,
      line_total: 0,
      selected: false,
    },
  ]);

  const fetchInitialData = useCallback(async () => {
    try {
      const [prodRes, custRes, setRes, batchStatusRes] = await Promise.all([
        api.getProducts(),
        api.getCustomers(),
        api.getSettings(),
        api.getBatchStatus().catch(() => ({ data: { enabled: false } })),
      ]);
      setProducts(prodRes.data || []);
      setCustomers(custRes.data || []);
      const sets = setRes.data || {};
      setSettings(sets);
      const isBatchOn = Boolean(batchStatusRes?.data?.enabled);
      setBatchEnabled(isBatchOn);
      if (isBatchOn) {
        api.getBatches().then((bRes) => setActiveBatches(bRes.data || [])).catch(() => setActiveBatches([]));
      } else {
        setActiveBatches([]);
      }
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
      docIdemKeyRef.current = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      fetchInitialData();
      setError(null);
      setBulkDiscountPct('');

      if (editingDoc) {
        setDocType(editingDoc.doc_type || initialType);
        setCustomerName(editingDoc.customer_name || '');
        setCustomerId(editingDoc.customer_id || '');
        setCustomerGstin(editingDoc.customer_gstin || '');
        const billAddr = editingDoc.billing_address || '';
        const shipAddr = editingDoc.shipping_address || billAddr;
        setBillingAddress(billAddr);
        setShippingAddress(shipAddr);
        setSameAsBilling(billAddr === shipAddr);
        setPlaceOfSupply(editingDoc.place_of_supply || settings?.org_state || defaultOrgState);
        const existingTerms = editingDoc.terms || '';
        if (['Due on Receipt', 'Net 15', 'Net 30'].includes(existingTerms)) {
          setTermsOption(existingTerms);
          setCustomTerms('');
        } else if (existingTerms) {
          setTermsOption('Custom');
          setCustomTerms(existingTerms);
        } else {
          setTermsOption('Due on Receipt');
          setCustomTerms('');
        }
        setDueDate(editingDoc.due_date || '');
        setDocDate(editingDoc.doc_date || getTodayString());
        const mappedItems = (editingDoc.items || [])
          .filter((i) => i && (i.product_id || String(i.product_name || '').trim()))
          .map((i) => {
            const qty = parseFloat(i.qty) || 1;
            const unitPrice = parseFloat(i.unit_price) || 0;
            const discPct = parseFloat(i.discount_pct) || 0;
            const gross = Math.round(qty * unitPrice * 100) / 100;
            const discAmt = i.discount_amount !== undefined ? parseFloat(i.discount_amount) || 0 : Math.round(gross * (discPct / 100) * 100) / 100;
            const lineTotal = i.line_total !== undefined ? parseFloat(i.line_total) || 0 : Math.max(0, Math.round((gross - discAmt) * 100) / 100);
            return {
              product_id: i.product_id || '',
              product_name: i.product_name || '',
              description: i.description || '',
              hsn_code: i.hsn_code || '',
              unit: i.unit || 'unit',
              qty,
              unit_price: unitPrice,
              gst_rate: i.gst_rate !== undefined ? parseFloat(i.gst_rate) : 18,
              discount_pct: discPct,
              discount_amount: discAmt,
              stock_qty: 0,
              line_total: lineTotal,
              selected: false,
            };
          });
        setItems(mappedItems);
      } else {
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
        setDocDate(getTodayString());
        setItems([]);
      }
      setProductSearch('');
    }
  }, [isOpen, initialType, editingDoc, fetchInitialData, settings?.org_state]);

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

  function isRowPopulated(item) {
    return Boolean(item && (item.product_id || String(item.product_name || '').trim()));
  }

  function computeItemAmounts(qty, unitPrice, discPct, gstRate = 18) {
    const { discount_amount, line_total } = computeLineWithBaseDiscount(qty, unitPrice, discPct, gstRate);
    return { discount_amount, line_total };
  }

  function addProductToInvoice(selectedProduct) {
    if (!selectedProduct) return;
    const isRestricted = docType === 'INVOICE' || docType === 'MEMO';
    if (isRestricted && (parseFloat(selectedProduct.stock_qty) || 0) <= 0) {
      showError(`"${selectedProduct.name}" is out of stock.`);
      return;
    }

    setError(null);
    setItems((prevItems) => {
      const existingIndex = prevItems.findIndex(
        (row) => row.product_id && row.product_id === selectedProduct.product_id
      );

      if (existingIndex !== -1) {
        const next = [...prevItems];
        const existing = next[existingIndex];
        const newQty = (parseFloat(existing.qty) || 0) + 1;
        const price = parseFloat(existing.unit_price) || 0;
        const discPct = parseFloat(existing.discount_pct) || 0;
        const gst = parseFloat(existing.gst_rate) || 0;
        const { discount_amount, line_total } = computeItemAmounts(newQty, price, discPct, gst);
        next[existingIndex] = {
          ...existing,
          qty: newQty,
          stock_qty: selectedProduct.stock_qty !== undefined ? selectedProduct.stock_qty : existing.stock_qty,
          discount_amount,
          line_total,
        };
        return next;
      }

      const qty = 1;
      const price = selectedProduct.price !== undefined ? parseFloat(selectedProduct.price) : 0;
      const gst = selectedProduct.gst_rate !== undefined ? parseFloat(selectedProduct.gst_rate) : 18;
      const discPct =
        selectedProduct.discount_pct !== undefined
          ? Math.min(100, Math.max(0, parseFloat(selectedProduct.discount_pct) || 0))
          : 0;
      const { discount_amount, line_total } = computeItemAmounts(qty, price, discPct, gst);

      return [
        ...prevItems,
        {
          product_id: selectedProduct.product_id,
          product_name: selectedProduct.name,
          description: selectedProduct.description || selectedProduct.name,
          hsn_code: selectedProduct.hsn_code || '',
          unit: selectedProduct.unit || 'unit',
          qty,
          unit_price: price,
          gst_rate: gst,
          discount_pct: discPct,
          discount_amount,
          stock_qty: selectedProduct.stock_qty,
          line_total,
          selected: false,
        },
      ];
    });
    setProductSearch('');
  }

  function handleProductSearchChange(val) {
    setProductSearch(val);
    const q = String(val || '').trim().toLowerCase();
    if (!q) return;

    const exactById = productByIdMap.get(q);
    if (exactById) {
      const hasLongerIdPrefix = products.some((p) => {
        const pid = String(p.product_id || '').toLowerCase();
        return pid.length > q.length && pid.startsWith(q);
      });
      if (!hasLongerIdPrefix) {
        addProductToInvoice(exactById);
      }
    }
  }

  function handleItemChange(index, field, value) {
    const updated = [...items];
    const item = { ...updated[index], [field]: value };

    if (field === 'qty' || field === 'unit_price' || field === 'discount_pct' || field === 'gst_rate') {
      const qty = field === 'qty' ? value : item.qty;
      const price = field === 'unit_price' ? value : item.unit_price;
      const discPct = field === 'discount_pct' ? value : item.discount_pct;
      const gst = field === 'gst_rate' ? value : (item.gst_rate ?? 18);
      const amounts = computeItemAmounts(qty, price, discPct, gst);
      item.discount_amount = amounts.discount_amount;
      item.line_total = amounts.line_total;
    }

    updated[index] = item;
    setItems(updated);
  }

  function toggleSelectAll(checked) {
    setItems(items.map((item) => (isRowPopulated(item) ? { ...item, selected: checked } : { ...item, selected: false })));
  }

  function toggleSelectItem(index, checked) {
    setItems(items.map((item, idx) => (idx === index && isRowPopulated(item) ? { ...item, selected: checked } : item)));
  }

  function applyBulkDiscount() {
    const pct = Math.min(100, Math.max(0, parseFloat(bulkDiscountPct) || 0));
    setItems(
      items.map((item) => {
        if (!item.selected || !isRowPopulated(item)) return item;
        const { discount_amount, line_total } = computeItemAmounts(item.qty, item.unit_price, pct, item.gst_rate ?? 18);
        return {
          ...item,
          discount_pct: pct,
          discount_amount,
          line_total,
        };
      })
    );
  }

  function removeItemRow(index) {
    setItems(items.filter((_, i) => i !== index));
  }

  // --- GST and Financial Calculations ---
  const resolvedOrgState = (settings?.org_state || defaultOrgState || '').trim();
  const orgState = resolvedOrgState.toLowerCase();
  const supplyState = (placeOfSupply || resolvedOrgState || '').trim().toLowerCase();
  const isInterState = Boolean(orgState && supplyState && orgState !== supplyState);
  const effectiveTaxType = isInterState ? 'INTER_STATE' : 'INTRA_STATE';

  const populatedItems = items.filter(isRowPopulated);
  const allSelected = populatedItems.length > 0 && populatedItems.every((i) => i.selected);
  const selectedCount = populatedItems.filter((i) => i.selected).length;

  const discountAmount = Math.round(
    items.reduce((sum, item) => sum + (parseFloat(item.discount_amount) || 0), 0) * 100
  ) / 100;
  const grandTotal = Math.max(
    0,
    Math.round(items.reduce((sum, item) => sum + (parseFloat(item.line_total) || 0), 0) * 100) / 100
  );

  // 1. Base = (Selling Price * 100) / (100 + Tax Slab), 2. Discount on Base, 3. Tax Slab on Changed Base
  let totalCalculatedTax = 0;
  let totalBaseSubtotal = 0;
  items.forEach((item) => {
    const { base, tax } = computeLineWithBaseDiscount(
      item.qty,
      item.unit_price,
      item.discount_pct,
      item.gst_rate,
      isInterState
    );
    totalBaseSubtotal += base;
    totalCalculatedTax += tax;
  });

  const roundedTaxAmount = Math.round(totalCalculatedTax * 100) / 100;
  const basePriceSubtotal = Math.round(totalBaseSubtotal * 100) / 100;

  async function handleSubmit(e) {
    if (e && e.preventDefault) e.preventDefault();
    setError(null);

    if (docType !== 'MEMO' && !customerName.trim()) {
      showError('Please provide a Customer Name.');
      return;
    }

    if (!placeOfSupply.trim()) {
      showError('Please select a Place of Supply.');
      return;
    }

    const validItems = items.filter((i) => isRowPopulated(i) && (parseFloat(i.qty) || 0) > 0);
    if (validItems.length === 0) {
      showError('Please add at least one product line item from inventory with quantity > 0.');
      return;
    }

    if (docType === 'INVOICE' || docType === 'MEMO') {
      const requestedByProduct = new Map();
      for (const i of validItems) {
        if (!i.product_id || !products.some((p) => p.product_id === i.product_id)) {
          showError(`Product "${i.product_name}" is not available in inventory. Please select an existing product.`);
          return;
        }
        requestedByProduct.set(
          i.product_id,
          (requestedByProduct.get(i.product_id) || 0) + (parseFloat(i.qty) || 0)
        );
      }

      const existingQtyByProduct = new Map();
      if (editingDoc?.items) {
        for (const oldItem of editingDoc.items) {
          if (oldItem.product_id) {
            existingQtyByProduct.set(
              oldItem.product_id,
              (existingQtyByProduct.get(oldItem.product_id) || 0) + (parseFloat(oldItem.qty) || 0)
            );
          }
        }
      }

      for (const [productId, requestedQty] of requestedByProduct.entries()) {
        const product = products.find((p) => p.product_id === productId);
        const availableQty = (parseFloat(product?.stock_qty) || 0) + (existingQtyByProduct.get(productId) || 0);
        if (requestedQty > availableQty) {
          showError(`Insufficient stock for "${product.name}". Available: ${availableQty}, requested: ${requestedQty}.`);
          return;
        }
      }
    }

    for (const item of validItems) {
      const disc = parseFloat(item.discount_pct) || 0;
      if (disc < 0 || disc > 100) {
        showError(`Discount for "${item.product_name || 'item'}" must be between 0% and 100%.`);
        return;
      }
      if (batchEnabled && (docType === 'INVOICE' || docType === 'MEMO')) {
        const lineQty = parseFloat(item.qty) || 0;
        const lineNet = parseFloat(item.line_total) || 0;
        const effUnitPrice = lineQty > 0 ? lineNet / lineQty : (parseFloat(item.unit_price) || 0) * (1 - disc / 100);
        if (item.batch_id) {
          const selBatch = activeBatches.find((b) => b.id === item.batch_id);
          if (!selBatch) {
            showError(`Selected batch for "${item.product_name}" is no longer available.`);
            return;
          }
          const manualTotalForBatch = validItems
            .filter((vi) => vi.batch_id === item.batch_id)
            .reduce((s, vi) => s + (parseFloat(vi.qty) || 0), 0);
          if (manualTotalForBatch > (parseFloat(selBatch.remaining_qty) || 0)) {
            showError(
              `Manual batch "${selBatch.batch_no}" only has ${selBatch.remaining_qty} remaining for "${item.product_name}" (requested ${manualTotalForBatch}).`
            );
            return;
          }
          if (effUnitPrice > (parseFloat(selBatch.mrp) || 0) + 0.0001) {
            showError(
              `Net selling price ₹${effUnitPrice.toFixed(2)} exceeds batch "${selBatch.batch_no}" MRP ₹${parseFloat(selBatch.mrp).toFixed(2)} for "${item.product_name}".`
            );
            return;
          }
        } else {
          const prodBatches = activeBatches.filter((b) => b.product_id === item.product_id);
          if (prodBatches.length > 0) {
            const maxMrp = Math.max(...prodBatches.map((b) => parseFloat(b.mrp) || 0));
            if (effUnitPrice > maxMrp + 0.0001) {
              showError(
                `Net selling price ₹${effUnitPrice.toFixed(2)} exceeds available batch MRP ₹${maxMrp.toFixed(2)} for "${item.product_name}".`
              );
              return;
            }
          }
        }
      }
    }

    const effectiveTerms = termsOption === 'Custom' ? customTerms : termsOption;

    setLoading(true);
    try {
      const payload = {
        doc_type: docType,
        customer_name: customerName.trim() || 'Walk-in Customer',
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
        discount_pct: 0, // Product-wise discounts are carried per item
        status: editingDoc ? editingDoc.status : (docType === 'INVOICE' ? 'PENDING' : docType === 'ESTIMATE' ? 'PENDING' : 'ACTIVE'),
        items: validItems.map((i) => ({
          product_id: i.product_id,
          product_name: i.product_name,
          description: i.description,
          hsn_code: i.hsn_code,
          unit: i.unit,
          qty: parseFloat(i.qty) || 0,
          unit_price: parseFloat(i.unit_price) || 0,
          gst_rate: parseFloat(i.gst_rate) || 0,
          discount_pct: Math.min(100, Math.max(0, parseFloat(i.discount_pct) || 0)),
          ...(batchEnabled && i.batch_id ? { batch_id: i.batch_id } : {}),
        })),
        ...(batchEnabled && !editingDoc ? { idempotency_key: docIdemKeyRef.current } : {}),
      };

      const res = editingDoc?.doc_id
        ? await api.updateDocument(editingDoc.doc_id, payload)
        : await api.createDocument(payload);

      docIdemKeyRef.current = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      if (onSuccess) onSuccess(res.data);
      onClose();
    } catch (err) {
      showError(err.message || (editingDoc ? 'Failed to update document.' : 'Failed to create document.'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        editingDoc
          ? `Edit ${docType === 'INVOICE' ? 'Invoice' : docType === 'ESTIMATE' ? 'Estimate' : 'Cash Memo'} (${editingDoc.doc_no})`
          : `Create New ${docType === 'INVOICE' ? 'Invoice' : docType === 'ESTIMATE' ? 'Estimate' : 'Cash Memo'}`
      }
      size="extra-large"
      footer={
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: '1rem' }}>
          <div style={{ fontSize: '0.825rem', color: 'var(--color-danger)', fontWeight: 600, minHeight: '1em' }}>
            {error && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <AlertCircle size={15} /> {error}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexShrink: 0 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
              Cancel
            </button>
            <button type="submit" form={formId} className="btn btn-primary" disabled={loading}>
              {loading ? 'Processing...' : editingDoc ? 'Save Changes' : `Save & Issue ${docType === 'MEMO' ? 'CASH MEMO' : docType}`}
            </button>
          </div>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate>
        <div ref={formTopRef} />
        {error && (
          <div className="banner banner-warning" style={{ marginBottom: '1rem' }}>
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {/* Doc Type Selector */}
        {!editingDoc && (
          <div style={{ display: 'flex', gap: '8px', marginBottom: '1.25rem' }}>
            {['INVOICE', 'ESTIMATE', 'MEMO'].map((type) => (
              <button
                key={type}
                type="button"
                className={`btn ${docType === type ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setDocType(type)}
                style={{ flex: 1, padding: '0.5rem' }}
              >
                {type === 'MEMO' ? 'CASH MEMO' : type}
              </button>
            ))}
          </div>
        )}

        {docType === 'MEMO' ? (
          <div className="card" style={{ padding: '1rem', marginBottom: '1.25rem', background: '#f8fafc' }}>
            <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--color-primary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.75rem' }}>
              1. Cash Memo Details
            </div>
            <div className="form-grid-2">
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Shop Name</label>
                <input
                  type="text"
                  className="form-input"
                  value={shopName}
                  readOnly
                  style={{ background: '#ffffff', fontWeight: 600 }}
                />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Date</label>
                <input
                  type="date"
                  className="form-input"
                  value={docDate}
                  onChange={(e) => setDocDate(e.target.value)}
                />
              </div>
            </div>
          </div>
        ) : (
        <>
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
                <option value="">Select State...</option>
                {INDIAN_STATES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              <div style={{ fontSize: '0.72rem', color: !resolvedOrgState || !placeOfSupply ? 'var(--text-muted)' : isInterState ? '#b45309' : '#047857', marginTop: '3px', fontWeight: 600 }}>
                {!resolvedOrgState
                  ? '• Set State of Registration in Settings'
                  : !placeOfSupply
                  ? '• Select Place of Supply'
                  : isInterState
                  ? '• Inter-State (IGST Applies)'
                  : '• Intra-State (CGST + SGST Applies)'}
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
        </>
        )}

        {/* SECTION 3: LINE ITEMS FROM INVENTORY */}
        <div style={{ marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--color-primary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                2. Items From Inventory
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#f8fafc', padding: '6px 10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-light)' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', margin: 0 }}>
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={(e) => toggleSelectAll(e.target.checked)}
                />
                Select All
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.01"
                placeholder="Disc %"
                aria-label="Bulk discount percentage"
                className="form-input no-spinner"
                style={{ width: '82px', padding: '4px 8px', fontSize: '0.8rem', height: '30px' }}
                value={bulkDiscountPct}
                onChange={(e) => setBulkDiscountPct(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={applyBulkDiscount}
                disabled={selectedCount === 0}
                title={selectedCount === 0 ? 'Select products to apply discount' : `Apply discount to ${selectedCount} selected product(s)`}
              >
                Apply ({selectedCount})
              </button>
            </div>
          </div>

          {/* Dedicated Product Search Bar (auto-adds on complete Product ID or dropdown selection) */}
          <div style={{ width: '150px', maxWidth: '100%', marginBottom: '0.75rem' }}>
            <Autocomplete
              items={products}
              value={productSearch}
              onChange={handleProductSearchChange}
              onSelect={addProductToInvoice}
              placeholder="Product ID..."
              displayKey="name"
              secondaryKey="product_id"
              filterKeys={['product_id']}
              exactMatchKey="product_id"
              isOptionDisabled={
                docType === 'INVOICE' || docType === 'MEMO'
                  ? (prod) => (parseFloat(prod.stock_qty) || 0) <= 0
                  : undefined
              }
              disabledLabel="Out of Stock"
            />
          </div>

          {/* Simple Listicle View (no borders, no backfills) */}
          <div>
            {items.length === 0 ? (
              <div style={{ padding: '1rem 0', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                No products added yet. Enter a complete Product ID or select a product above.
              </div>
            ) : (
              <div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: isInterState
                      ? '24px minmax(160px, 2fr) 72px 58px 78px 62px 52px 78px 78px 88px 28px'
                      : '24px minmax(150px, 2fr) 68px 56px 76px 60px 50px 74px 68px 68px 84px 28px',
                    gap: '8px',
                    alignItems: 'center',
                    padding: '4px 0 8px',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    color: '#64748b',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                  }}
                >
                  <div style={{ textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      aria-label="Select all items"
                      checked={allSelected}
                      onChange={(e) => toggleSelectAll(e.target.checked)}
                    />
                  </div>
                  <div>Item</div>
                  <div style={{ textAlign: 'center' }}>HSN</div>
                  <div style={{ textAlign: 'center' }}>Qty</div>
                  <div style={{ textAlign: 'right' }}>Price (₹)</div>
                  <div style={{ textAlign: 'center' }}>Disc %</div>
                  <div style={{ textAlign: 'center' }}>GST</div>
                  <div style={{ textAlign: 'right' }}>Base</div>
                  {isInterState ? (
                    <div style={{ textAlign: 'right' }}>IGST</div>
                  ) : (
                    <>
                      <div style={{ textAlign: 'right' }}>CGST</div>
                      <div style={{ textAlign: 'right' }}>SGST</div>
                    </>
                  )}
                  <div style={{ textAlign: 'right' }}>Total</div>
                  <div />
                </div>

                {items.map((item, idx) => {
                  const lineTotal = parseFloat(item.line_total) || 0;
                  const itemGst = parseFloat(item.gst_rate) || 0;
                  const {
                    base: itemBase,
                    tax: itemTax,
                    cgst: itemCgst,
                    sgst: itemSgst,
                    igst: itemIgst,
                  } = computeLineWithBaseDiscount(
                    item.qty,
                    item.unit_price,
                    item.discount_pct,
                    itemGst,
                    isInterState
                  );
                  const halfRate = (itemGst / 2).toFixed(itemGst % 2 === 0 ? 0 : 1);

                  const minimalInputStyle = {
                    width: '100%',
                    border: 'none',
                    background: 'transparent',
                    padding: '4px 2px',
                    fontSize: '0.875rem',
                    fontWeight: 500,
                    color: 'var(--text-main)',
                    outline: 'none',
                  };

                  return (
                    <div
                      key={item.product_id || idx}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: isInterState
                          ? '24px minmax(160px, 2fr) 72px 58px 78px 62px 52px 78px 78px 88px 28px'
                          : '24px minmax(150px, 2fr) 68px 56px 76px 60px 50px 74px 68px 68px 84px 28px',
                        gap: '8px',
                        alignItems: 'center',
                        padding: '8px 0',
                      }}
                    >
                      <div style={{ textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          aria-label={`Select item ${idx + 1}`}
                          checked={Boolean(item.selected)}
                          disabled={!isRowPopulated(item)}
                          onChange={(e) => toggleSelectItem(idx, e.target.checked)}
                        />
                      </div>

                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.875rem', color: 'var(--text-main)' }}>
                          {item.product_name}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontFamily: 'monospace', marginTop: '1px' }}>
                          {item.product_id}
                          {item.description &&
                            item.description.trim().toLowerCase() !== String(item.product_name || '').trim().toLowerCase() && (
                              <span style={{ fontFamily: 'inherit', fontStyle: 'italic', marginLeft: '6px' }}>
                                • {item.description}
                              </span>
                            )}
                        </div>
                        {(docType === 'INVOICE' || docType === 'MEMO') && item.product_id && (
                          <div style={{ fontSize: '0.7rem', marginTop: '2px', color: item.qty > item.stock_qty ? 'var(--color-danger)' : 'var(--text-muted)' }}>
                            Stock: <strong>{item.stock_qty}</strong> {item.unit || 'units'}
                            {item.qty > item.stock_qty && ' (Exceeds available stock)'}
                          </div>
                        )}
                        {batchEnabled && (docType === 'INVOICE' || docType === 'MEMO') && item.product_id && (() => {
                          const prodBatches = activeBatches.filter((b) => b.product_id === item.product_id);
                          if (prodBatches.length === 0) return null;
                          const hasExpiry = prodBatches.some((b) => Boolean(b.expiry_date));
                          const selBatch = item.batch_id ? prodBatches.find((b) => b.id === item.batch_id) : null;
                          const qtyNum = parseFloat(item.qty) || 0;
                          const effPrice = qtyNum > 0 ? lineTotal / qtyNum : (parseFloat(item.unit_price) || 0) * (1 - (parseFloat(item.discount_pct) || 0) / 100);
                          const batchQtyWarn = selBatch && qtyNum > (parseFloat(selBatch.remaining_qty) || 0);
                          const mrpCeiling = selBatch
                            ? parseFloat(selBatch.mrp) || 0
                            : Math.max(...prodBatches.map((b) => parseFloat(b.mrp) || 0));
                          const batchMrpWarn = effPrice > mrpCeiling + 0.0001;
                          return (
                            <div style={{ marginTop: '4px' }}>
                              <select
                                aria-label={`Batch for ${item.product_name}`}
                                value={item.batch_id || ''}
                                onChange={(e) => handleItemChange(idx, 'batch_id', e.target.value)}
                                style={{
                                  fontSize: '0.72rem',
                                  padding: '2px 4px',
                                  border: `1px solid ${batchQtyWarn || batchMrpWarn ? 'var(--color-danger)' : '#cbd5e1'}`,
                                  borderRadius: '4px',
                                  background: '#ffffff',
                                  maxWidth: '100%',
                                }}
                              >
                                <option value="">{hasExpiry ? 'Auto (FEFO)' : 'Auto (FIFO)'}</option>
                                {prodBatches.map((b) => (
                                  <option key={b.id} value={b.id}>
                                    {b.batch_no} · MRP ₹{b.mrp} · Rem {b.remaining_qty}{b.expiry_date ? ` · Exp ${b.expiry_date}` : ''}
                                  </option>
                                ))}
                              </select>
                              {batchQtyWarn && (
                                <div style={{ fontSize: '0.68rem', color: 'var(--color-danger)', marginTop: '2px' }}>
                                  Exceeds manual batch remaining ({selBatch.remaining_qty})
                                </div>
                              )}
                              {batchMrpWarn && (
                                <div style={{ fontSize: '0.68rem', color: 'var(--color-danger)', marginTop: '2px' }}>
                                  Selling price exceeds MRP ₹{mrpCeiling.toFixed(2)}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>

                      <div style={{ textAlign: 'center', fontFamily: 'monospace', fontSize: '0.82rem', color: '#475569' }}>
                        {item.hsn_code || '—'}
                      </div>

                      <div>
                        <input
                          type="number"
                          min="1"
                          step={docType === 'MEMO' ? '1' : 'any'}
                          required={isRowPopulated(item)}
                          className="no-spinner"
                          style={{ ...minimalInputStyle, textAlign: 'center' }}
                          value={item.qty}
                          onChange={(e) => handleItemChange(idx, 'qty', e.target.value)}
                          placeholder="1"
                          aria-label={`Quantity for ${item.product_name}`}
                        />
                      </div>

                      <div>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          required={isRowPopulated(item)}
                          className="no-spinner"
                          style={{ ...minimalInputStyle, textAlign: 'right' }}
                          value={item.unit_price}
                          onChange={(e) => handleItemChange(idx, 'unit_price', e.target.value)}
                          placeholder="0.00"
                          aria-label={`Price for ${item.product_name}`}
                        />
                      </div>

                      <div>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          className="no-spinner"
                          style={{ ...minimalInputStyle, textAlign: 'center' }}
                          value={item.discount_pct}
                          onChange={(e) => handleItemChange(idx, 'discount_pct', e.target.value)}
                          placeholder="0"
                          aria-label={`Discount percentage for item ${idx + 1}`}
                        />
                      </div>

                      <div style={{ textAlign: 'center', fontSize: '0.82rem', color: '#475569', fontWeight: 600 }} title={`Tax: ${formatCurrency(itemTax)}`}>
                        {item.gst_rate !== undefined ? `${item.gst_rate}%` : '18%'}
                      </div>

                      <div style={{ textAlign: 'right', fontSize: '0.85rem', fontWeight: 600, color: '#1e293b' }}>
                        {formatCurrency(itemBase)}
                      </div>

                      {isInterState ? (
                        <div style={{ textAlign: 'right', fontSize: '0.82rem', color: '#1e293b' }}>
                          <div style={{ fontWeight: 600 }}>{formatCurrency(itemIgst)}</div>
                          <div style={{ fontSize: '0.68rem', color: '#64748b' }}>{itemGst}%</div>
                        </div>
                      ) : (
                        <>
                          <div style={{ textAlign: 'right', fontSize: '0.82rem', color: '#1e293b' }}>
                            <div style={{ fontWeight: 600 }}>{formatCurrency(itemCgst)}</div>
                            <div style={{ fontSize: '0.68rem', color: '#64748b' }}>{halfRate}%</div>
                          </div>
                          <div style={{ textAlign: 'right', fontSize: '0.82rem', color: '#1e293b' }}>
                            <div style={{ fontWeight: 600 }}>{formatCurrency(itemSgst)}</div>
                            <div style={{ fontSize: '0.68rem', color: '#64748b' }}>{halfRate}%</div>
                          </div>
                        </>
                      )}

                      <div style={{ textAlign: 'right', fontWeight: 700, fontSize: '0.875rem', color: '#0f172a', whiteSpace: 'nowrap' }}>
                        <div>{formatCurrency(item.line_total || 0)}</div>
                        {(parseFloat(item.discount_amount) || 0) > 0 && (
                          <div style={{ fontSize: '0.68rem', color: 'var(--color-success)', fontWeight: 600, lineHeight: 1.1 }}>
                            -{formatCurrency(item.discount_amount)} ({parseFloat(item.discount_pct) || 0}%)
                          </div>
                        )}
                      </div>

                      <div style={{ textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => removeItemRow(idx)}
                          title="Remove item"
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: '#94a3b8',
                            cursor: 'pointer',
                            padding: '4px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* SECTION 4: GST SUMMARY & TOTALS */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem', background: '#f8fafc', padding: '1.25rem', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-light)' }}>
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
              <strong>Tax Mode:</strong> {isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)'}
              <div style={{ marginTop: '2px' }}>
                State: <em>{placeOfSupply}</em> (Origin: <em>{resolvedOrgState}</em>)
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '0.45rem', borderLeft: '1px solid var(--border-light)', paddingLeft: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Total Base Price (Taxable):</span>
              <span style={{ fontWeight: 600 }}>{formatCurrency(basePriceSubtotal)}</span>
            </div>

            {discountAmount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem', color: 'var(--color-success)' }}>
                <span>Total Discount:</span>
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
