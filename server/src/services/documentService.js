const { v4: uuidv4 } = require('uuid');
const sheetService = require('./sheetService');
const sequenceService = require('./sequenceService');
const productService = require('./productService');
const customerService = require('./customerService');
const settingsService = require('./settingsService');
const batchService = require('./batchService');

function formatDocument(row) {
  const total = parseFloat(row.total) || 0;
  const status = String(row.status || 'PENDING').toUpperCase().trim();
  const taxPct = parseFloat(row.tax_pct) || 0;
  const discountPct = parseFloat(row.discount_pct) || 0;

  const cgst = typeof row.cgst === 'number' ? row.cgst : parseFloat(row.cgst) || 0;
  const sgst = typeof row.sgst === 'number' ? row.sgst : parseFloat(row.sgst) || 0;
  const igst = typeof row.igst === 'number' ? row.igst : parseFloat(row.igst) || 0;

  let balanceDue = row.balance_due !== undefined && row.balance_due !== ''
    ? (typeof row.balance_due === 'number' ? row.balance_due : parseFloat(row.balance_due) || 0)
    : (status === 'PAID' ? 0 : total);

  return {
    _rowIndex: row._rowIndex,
    doc_id: String(row.doc_id || '').trim(),
    doc_no: String(row.doc_no || '').trim(),
    doc_type: String(row.doc_type || 'INVOICE').toUpperCase().trim(),
    customer_name: String(row.customer_name || '').trim(),
    doc_date: String(row.doc_date || '').trim(),
    tax_pct: taxPct,
    discount_pct: discountPct,
    status: status,
    total: total,
    // New fields
    customer_id: String(row.customer_id || '').trim(),
    customer_gstin: String(row.customer_gstin || '').trim(),
    billing_address: String(row.billing_address || '').trim(),
    shipping_address: String(row.shipping_address || '').trim(),
    place_of_supply: String(row.place_of_supply || '').trim(),
    terms: String(row.terms || '').trim(),
    due_date: String(row.due_date || '').trim(),
    tax_type: String(row.tax_type || (igst > 0 ? 'INTER_STATE' : 'INTRA_STATE')).trim(),
    cgst: cgst,
    sgst: sgst,
    igst: igst,
    balance_due: balanceDue,
  };
}

function formatDocumentItem(row) {
  const qty = parseFloat(row.qty) || 0;
  const unitPrice = parseFloat(row.unit_price) || 0;
  const lineTotal = parseFloat(row.line_total) || 0;
  const gross = Math.round(qty * unitPrice * 100) / 100;
  const derivedDiscountAmount = Math.max(0, Math.round((gross - lineTotal) * 100) / 100);
  const discountAmount =
    row.discount_amount !== undefined && row.discount_amount !== null
      ? parseFloat(row.discount_amount) || 0
      : derivedDiscountAmount;
  const discountPct =
    row.discount_pct !== undefined && row.discount_pct !== null
      ? parseFloat(row.discount_pct) || 0
      : gross > 0 && derivedDiscountAmount > 0
      ? Math.round((derivedDiscountAmount / gross) * 100 * 100) / 100
      : 0;

  return {
    _rowIndex: row._rowIndex,
    id: String(row.id || '').trim(),
    doc_id: String(row.doc_id || '').trim(),
    product_id: String(row.product_id || '').trim(),
    product_name: String(row.product_name || '').trim(),
    qty,
    unit_price: unitPrice,
    line_total: lineTotal,
    // New fields
    description: String(row.description || '').trim(),
    hsn_code: String(row.hsn_code || '').trim(),
    gst_rate: typeof row.gst_rate === 'number' ? row.gst_rate : parseFloat(row.gst_rate) || 0,
    discount_pct: discountPct,
    discount_amount: discountAmount,
  };
}

async function getAllDocuments(filterType = null, { includeItems = false } = {}) {
  const rows = await sheetService.readTab('documents');
  let docs = rows.map(formatDocument);

  if (filterType) {
    const typeUpper = String(filterType).toUpperCase().trim();
    docs = docs.filter((d) => d.doc_type === typeUpper);
  }

  // Reverse sort by date or doc_no
  docs.sort((a, b) => {
    const dateA = a.doc_date ? new Date(a.doc_date).getTime() : 0;
    const dateB = b.doc_date ? new Date(b.doc_date).getTime() : 0;
    if (dateB !== dateA) return dateB - dateA;
    return (b._rowIndex || 0) - (a._rowIndex || 0);
  });

  if (includeItems) {
    const allItems = (await sheetService.readTab('document_items')).map(formatDocumentItem);
    const itemsByDoc = new Map();
    for (const item of allItems) {
      if (!itemsByDoc.has(item.doc_id)) itemsByDoc.set(item.doc_id, []);
      itemsByDoc.get(item.doc_id).push(item);
    }
    docs = docs.map((doc) => ({
      ...doc,
      items: itemsByDoc.get(doc.doc_id) || [],
    }));
  }

  return docs;
}

async function getDocumentById(docId) {
  const docs = await getAllDocuments();
  const doc = docs.find((d) => d.doc_id === String(docId).trim());
  if (!doc) return null;

  // Fetch items for this doc
  const allItems = await sheetService.readTab('document_items');
  const items = allItems
    .filter((item) => String(item.doc_id).trim() === doc.doc_id)
    .map(formatDocumentItem);

  // Calculate subtotal, discount amount, tax amount (supports per-item and legacy doc-level discounts)
  const hasItemDiscounts = items.some((i) => (i.discount_pct || 0) > 0 || (i.discount_amount || 0) > 0);
  const subtotal = hasItemDiscounts
    ? items.reduce((sum, item) => sum + item.qty * item.unit_price, 0)
    : items.reduce((sum, item) => sum + item.line_total, 0);
  const discountAmount = hasItemDiscounts
    ? items.reduce((sum, item) => sum + (item.discount_amount || 0), 0)
    : subtotal * (doc.discount_pct / 100);
  const total = doc.total || Math.max(0, subtotal - discountAmount);
  
  // Stored tax amount or calculated from stored tax components
  const storedTax = (doc.cgst || 0) + (doc.sgst || 0) + (doc.igst || 0);
  const taxAmount = storedTax > 0 ? storedTax : Math.round(total * (doc.tax_pct / 100) * 100) / 100;
  const taxableAmount = Math.max(0, Math.round((total - taxAmount) * 100) / 100);

  return {
    ...doc,
    subtotal: Math.round(subtotal * 100) / 100,
    discount_amount: Math.round(discountAmount * 100) / 100,
    taxable_amount: taxableAmount,
    tax_amount: Math.round(taxAmount * 100) / 100,
    items,
  };
}

/**
 * Creates a new document (INVOICE, ESTIMATE, MEMO)
 */
async function createDocument(data) {
  const {
    doc_type = 'INVOICE',
    customer_name = 'Walk-in Customer',
    doc_date = new Date().toISOString().split('T')[0],
    tax_pct = 0,
    discount_pct = 0,
    status = 'PENDING',
    customer_id = '',
    customer_gstin = '',
    billing_address = '',
    shipping_address = '',
    place_of_supply = '',
    terms = '',
    due_date = '',
    tax_type = '',
    items = [],
  } = data;

  const normalizedType = String(doc_type).toUpperCase().trim();
  if (!['INVOICE', 'ESTIMATE', 'MEMO'].includes(normalizedType)) {
    throw new Error(`Invalid doc_type '${doc_type}'. Must be INVOICE, ESTIMATE, or MEMO.`);
  }

  if (!items || items.length === 0) {
    throw new Error('Document must have at least one line item.');
  }

  const isStockDoc = normalizedType === 'INVOICE' || normalizedType === 'MEMO';
  const batchEnabled = isStockDoc
    ? await batchService.getBatchStatus().then((s) => s.enabled).catch(() => false)
    : false;

  const docIdemKey = data.idempotency_key ? `doc:${String(data.idempotency_key).trim()}` : null;
  if (batchEnabled && docIdemKey) {
    const cachedDoc = await batchService.getIdempotentResult(docIdemKey);
    if (cachedDoc) return cachedDoc;
  }

  // 1. Fetch company settings for org_state comparison
  let settings = {};
  try {
    settings = await settingsService.getSettings();
  } catch (err) {
    console.warn('Failed to load settings in createDocument:', err.message);
  }

  const effectiveOrgState = (settings.org_state || 'Delhi').trim();
  const effectivePlaceOfSupply = (place_of_supply || effectiveOrgState).trim();

  // 2. Ensure customer is saved to customers tab
  let finalCustomerId = customer_id ? String(customer_id).trim() : '';
  if (customer_name && customer_name.trim() !== 'Walk-in Customer') {
    try {
      const allCust = await customerService.getAllCustomers();
      let matchedCust = finalCustomerId ? allCust.find(c => c.customer_id.toLowerCase() === finalCustomerId.toLowerCase()) : null;
      if (!matchedCust) {
        matchedCust = allCust.find(c => c.name.toLowerCase() === customer_name.trim().toLowerCase());
      }

      if (!matchedCust) {
        // Auto-create new customer in customers tab
        const created = await customerService.createCustomer({
          name: customer_name.trim(),
          gstin: customer_gstin.trim(),
          billing_address: billing_address.trim(),
          shipping_address: shipping_address.trim() || billing_address.trim(),
          address: billing_address.trim(),
          state: effectivePlaceOfSupply,
        });
        finalCustomerId = created.customer_id;
      } else {
        finalCustomerId = matchedCust.customer_id;
      }
    } catch (custErr) {
      console.warn('Could not auto-save customer:', custErr.message);
    }
  }

  // 3. Calculate line items and validate (product-wise discounting with legacy doc-level fallback)
  let subtotal = 0;
  let totalDiscountAmount = 0;
  let totalNetTotal = 0;
  let totalCalculatedTax = 0;
  let hasItemLevelDiscount = false;
  const preparedItems = [];
  const docId = uuidv4();
  const numDiscountPct = Math.min(100, Math.max(0, parseFloat(discount_pct) || 0));

  for (const item of items) {
    // Ignore empty trailing rows
    if (!item || (!item.product_id && !String(item.product_name || '').trim())) {
      continue;
    }
    const qty = parseFloat(item.qty) || 0;
    const unitPrice = parseFloat(item.unit_price) || 0;
    if (qty <= 0) {
      throw new Error(`Quantity for product '${item.product_name || item.product_id}' must be greater than zero.`);
    }

    const hasExplicitItemDiscount =
      item.discount_pct !== undefined && item.discount_pct !== null && item.discount_pct !== '';
    if (hasExplicitItemDiscount) hasItemLevelDiscount = true;

    const itemDiscountPct = hasExplicitItemDiscount
      ? Math.min(100, Math.max(0, parseFloat(item.discount_pct) || 0))
      : numDiscountPct;

    // Gross selling price for the line, minus product-wise discount
    const grossLineTotal = Math.round(qty * unitPrice * 100) / 100;
    const itemDiscountAmount = Math.round(grossLineTotal * (itemDiscountPct / 100) * 100) / 100;
    const netLineTotal = Math.max(0, Math.round((grossLineTotal - itemDiscountAmount) * 100) / 100);

    subtotal += grossLineTotal;
    totalDiscountAmount += itemDiscountAmount;
    totalNetTotal += netLineTotal;

    const itemGstRate = typeof item.gst_rate === 'number' ? item.gst_rate : (parseFloat(item.gst_rate) || 0);
    // When batch costing add-on is ON for INVOICE/MEMO: MRP includes GST -> taxable = discounted / (1 + rate), gst = discounted - taxable.
    // When flag is OFF: preserve exact legacy reverse-GST formula untouched.
    const itemTax = batchEnabled
      ? Math.round((netLineTotal - netLineTotal / (1 + itemGstRate / 100)) * 100) / 100
      : netLineTotal * (itemGstRate / 100);
    totalCalculatedTax += itemTax;

    preparedItems.push({
      id: uuidv4(),
      doc_id: docId,
      product_id: item.product_id ? String(item.product_id).trim() : '',
      product_name: item.product_name ? String(item.product_name).trim() : '',
      qty,
      unit_price: unitPrice,
      line_total: netLineTotal,
      description: item.description ? String(item.description).trim() : '',
      hsn_code: item.hsn_code ? String(item.hsn_code).trim() : '',
      gst_rate: itemGstRate,
      discount_pct: itemDiscountPct,
      discount_amount: itemDiscountAmount,
      ...(item.batch_id ? { batch_id: String(item.batch_id).trim() } : {}),
    });
  }

  // 4. Calculate final totals & GST breakdown
  const discountAmount = Math.round(totalDiscountAmount * 100) / 100;
  const total = Math.round(totalNetTotal * 100) / 100; // Customer pays the net discounted selling price
  const roundedTaxAmount = Math.round(totalCalculatedTax * 100) / 100;
  const taxableAmount = Math.max(0, Math.round((total - roundedTaxAmount) * 100) / 100); // Base price = Selling price - GST tax

  // Determine GST Tax Type: compare settings.org_state with place_of_supply
  const isInterState = effectiveOrgState.toLowerCase() !== effectivePlaceOfSupply.toLowerCase();
  const calculatedTaxType = isInterState ? 'INTER_STATE' : 'INTRA_STATE';

  let cgst = 0;
  let sgst = 0;
  let igst = 0;

  if (roundedTaxAmount > 0) {
    if (calculatedTaxType === 'INTER_STATE') {
      igst = roundedTaxAmount;
      cgst = 0;
      sgst = 0;
    } else {
      cgst = Math.round((roundedTaxAmount / 2) * 100) / 100;
      sgst = Math.round((roundedTaxAmount - cgst) * 100) / 100;
      igst = 0;
    }
  }

  const normalizedStatus = status.toUpperCase().trim();
  const balanceDue = normalizedStatus === 'PAID' ? 0 : total;

  // 1b. If INVOICE or MEMO (Cash Memo), ensure stock availability
  if (isStockDoc && !batchEnabled) {
    await validateInventoryAvailability(preparedItems);
  }

  // 2. Generate sequential document number (INV-0001, EST-0001, MEMO-0001)
  const docNo = await sequenceService.getNextDocNumber(normalizedType);

  // 3. If INVOICE or MEMO (Cash Memo), deduct stock (batch-aware when flag is ON, else legacy)
  if (isStockDoc) {
    if (batchEnabled) {
      await batchService.allocateSaleBatchesForDocument({
        doc_id: docId,
        doc_no: docNo,
        doc_type: normalizedType,
        items: preparedItems,
        idempotency_key: data.idempotency_key || null,
      });
    } else {
      const label = normalizedType === 'MEMO' ? 'Cash Memo' : 'Invoice';
      for (const item of preparedItems) {
        if (item.product_id) {
          try {
            await productService.adjustStock(
              item.product_id,
              -item.qty,
              `${label} ${docNo}`,
              docId
            );
          } catch (err) {
            console.warn(`Stock deduction warning for product ${item.product_id}:`, err.message);
          }
        }
      }
    }
  }

  // 4. Save document record
  const documentRow = {
    doc_id: docId,
    doc_no: docNo,
    doc_type: normalizedType,
    customer_name: customer_name.trim(),
    doc_date: doc_date,
    tax_pct: parseFloat(tax_pct) || (taxableAmount > 0 ? Math.round((roundedTaxAmount / taxableAmount) * 100 * 10) / 10 : 0),
    discount_pct: hasItemLevelDiscount ? 0 : numDiscountPct,
    status: normalizedStatus,
    total: total,
    // New columns
    customer_id: finalCustomerId,
    customer_gstin: customer_gstin ? String(customer_gstin).trim() : '',
    billing_address: billing_address ? String(billing_address).trim() : '',
    shipping_address: shipping_address ? String(shipping_address).trim() : '',
    place_of_supply: effectivePlaceOfSupply,
    terms: terms ? String(terms).trim() : '',
    due_date: due_date ? String(due_date).trim() : '',
    tax_type: calculatedTaxType,
    cgst: cgst,
    sgst: sgst,
    igst: igst,
    balance_due: balanceDue,
  };

  try {
    await sheetService.appendRow('documents', documentRow);
    // 5. Save all document items (fallback gracefully if Supabase schema lacks discount/batch columns yet)
    await saveDocumentItems(preparedItems);
  } catch (saveErr) {
    // Compensating rollback so bill save and batch allocation both succeed or both fail
    if (isStockDoc && batchEnabled) {
      try {
        await batchService.restoreBatchesForDoc({
          doc_id: docId,
          restore_type: 'CANCEL_RESTORE',
          notes: `Rollback after failed document save (${docNo})`,
        });
      } catch (rbErr) {
        console.error('Failed compensating batch rollback:', rbErr.message);
      }
    }
    throw saveErr;
  }

  const finalDocResponse = {
    ...documentRow,
    subtotal: Math.round(subtotal * 100) / 100,
    discount_amount: Math.round(discountAmount * 100) / 100,
    tax_amount: roundedTaxAmount,
    items: preparedItems,
  };

  if (batchEnabled && docIdemKey) {
    await batchService.saveIdempotentResult(docIdemKey, 'DOC_CREATE', finalDocResponse);
  }

  return finalDocResponse;
}

/**
 * Updates document status (e.g. mark PAID, CANCELLED)
 */
async function updateDocumentStatus(docId, newStatus) {
  const docs = await getAllDocuments();
  const existing = docs.find((d) => d.doc_id === String(docId).trim());
  if (!existing) {
    throw new Error(`Document with ID '${docId}' not found.`);
  }

  const statusUpper = String(newStatus).toUpperCase().trim();
  const balanceDue = (statusUpper === 'PAID' || statusUpper === 'CANCELLED') ? 0 : existing.total;

  // If cancelling an invoice or cash memo that was not already cancelled, restore inventory stock
  if ((existing.doc_type === 'INVOICE' || existing.doc_type === 'MEMO') && statusUpper === 'CANCELLED' && existing.status !== 'CANCELLED') {
    const batchEnabled = await batchService.getBatchStatus().then((s) => s.enabled).catch(() => false);
    let restoredViaBatches = false;
    if (batchEnabled) {
      const restored = await batchService.restoreBatchesForDoc({
        doc_id: existing.doc_id,
        restore_type: 'CANCEL_RESTORE',
        notes: `Cancelled ${existing.doc_type === 'MEMO' ? 'Cash Memo' : 'Invoice'} ${existing.doc_no}`,
      });
      if (Array.isArray(restored) && restored.length > 0) {
        restoredViaBatches = true;
      }
    }

    if (!restoredViaBatches) {
      const label = existing.doc_type === 'MEMO' ? 'Cash Memo' : 'Invoice';
      const allItems = await sheetService.readTab('document_items');
      const items = allItems.filter((item) => String(item.doc_id).trim() === existing.doc_id);

      for (const item of items) {
        if (item.product_id) {
          try {
            const qty = parseFloat(item.qty) || 0;
            if (qty > 0) {
              await productService.adjustStock(
                item.product_id,
                qty, // positive qty restores the deducted stock
                `Cancelled ${label} ${existing.doc_no}`,
                existing.doc_id
              );
            }
          } catch (err) {
            console.warn(`Stock restock warning for product ${item.product_id}:`, err.message);
          }
        }
      }
    }
  }

  const updatedDoc = {
    ...existing,
    status: statusUpper,
    balance_due: balanceDue,
  };

  await sheetService.updateRow('documents', existing._rowIndex, updatedDoc);
  return updatedDoc;
}

/**
 * Convert an existing Estimate to an Invoice.
 */
async function convertEstimateToInvoice(estimateDocId) {
  const estimate = await getDocumentById(estimateDocId);
  if (!estimate) {
    throw new Error(`Estimate '${estimateDocId}' not found.`);
  }

  if (estimate.doc_type !== 'ESTIMATE') {
    throw new Error(`Document '${estimate.doc_no}' is not an Estimate.`);
  }

  // Create new Invoice transferring all fields
  const invoice = await createDocument({
    doc_type: 'INVOICE',
    customer_name: estimate.customer_name,
    customer_id: estimate.customer_id,
    customer_gstin: estimate.customer_gstin,
    billing_address: estimate.billing_address,
    shipping_address: estimate.shipping_address,
    place_of_supply: estimate.place_of_supply,
    terms: estimate.terms,
    due_date: estimate.due_date,
    tax_type: estimate.tax_type,
    doc_date: new Date().toISOString().split('T')[0],
    tax_pct: estimate.tax_pct,
    discount_pct: estimate.discount_pct,
    status: 'PENDING',
    items: estimate.items.map((item) => ({
      product_id: item.product_id,
      product_name: item.product_name,
      qty: item.qty,
      unit_price: item.unit_price,
      description: item.description,
      hsn_code: item.hsn_code,
      gst_rate: item.gst_rate,
      discount_pct: item.discount_pct || 0,
    })),
  });

  // Mark estimate as CONVERTED
  await updateDocumentStatus(estimateDocId, 'CONVERTED');

  return {
    message: `Estimate ${estimate.doc_no} successfully converted to Invoice ${invoice.doc_no}.`,
    originalEstimateId: estimateDocId,
    invoice,
  };
}

async function validateInventoryAvailability(preparedItems, existingItems = []) {
  const existingQtyByProduct = new Map();
  for (const oldItem of existingItems || []) {
    if (oldItem.product_id) {
      existingQtyByProduct.set(
        oldItem.product_id,
        (existingQtyByProduct.get(oldItem.product_id) || 0) + (parseFloat(oldItem.qty) || 0)
      );
    }
  }

  const requestedQtyByProduct = new Map();
  for (const item of preparedItems) {
    if (!item.product_id) {
      const err = new Error(
        `Product '${item.product_name || 'Unknown'}' is not available in inventory. Please select a product from inventory.`
      );
      err.statusCode = 400;
      throw err;
    }
    requestedQtyByProduct.set(
      item.product_id,
      (requestedQtyByProduct.get(item.product_id) || 0) + (parseFloat(item.qty) || 0)
    );
  }

  for (const [productId, requestedQty] of requestedQtyByProduct.entries()) {
    const product = await productService.getProductById(productId);
    if (!product) {
      const err = new Error(`Product '${productId}' is not available in inventory.`);
      err.statusCode = 400;
      throw err;
    }
    const availableQty = (parseFloat(product.stock_qty) || 0) + (existingQtyByProduct.get(productId) || 0);
    if (requestedQty > availableQty) {
      const err = new Error(
        `Insufficient stock for '${product.name}'. Available: ${availableQty}, requested: ${requestedQty}.`
      );
      err.statusCode = 400;
      throw err;
    }
  }
}

async function saveDocumentItems(preparedItems) {
  try {
    await sheetService.appendRows('document_items', preparedItems);
  } catch (err) {
    if (/Could not find the '(discount_|batch_id)/i.test(String(err.message || ''))) {
      const legacyItems = preparedItems.map(({ discount_pct: _dp, discount_amount: _da, batch_id: _bid, ...rest }) => rest);
      await sheetService.appendRows('document_items', legacyItems);
    } else {
      throw err;
    }
  }
}

function calculateDocumentLines(items, docDiscountPct, docId, { inclusiveVatDivisor = false } = {}) {
  let subtotal = 0;
  let totalDiscountAmount = 0;
  let totalNetTotal = 0;
  let totalCalculatedTax = 0;
  let hasItemLevelDiscount = false;
  const preparedItems = [];
  const numDiscountPct = Math.min(100, Math.max(0, parseFloat(docDiscountPct) || 0));

  for (const item of items) {
    // Ignore empty trailing rows
    if (!item || (!item.product_id && !String(item.product_name || '').trim())) {
      continue;
    }
    const qty = parseFloat(item.qty) || 0;
    const unitPrice = parseFloat(item.unit_price) || 0;
    if (qty <= 0) {
      throw new Error(`Quantity for product '${item.product_name || item.product_id}' must be greater than zero.`);
    }

    const hasExplicitItemDiscount =
      item.discount_pct !== undefined && item.discount_pct !== null && item.discount_pct !== '';
    if (hasExplicitItemDiscount) hasItemLevelDiscount = true;

    const itemDiscountPct = hasExplicitItemDiscount
      ? Math.min(100, Math.max(0, parseFloat(item.discount_pct) || 0))
      : numDiscountPct;

    const grossLineTotal = Math.round(qty * unitPrice * 100) / 100;
    const itemDiscountAmount = Math.round(grossLineTotal * (itemDiscountPct / 100) * 100) / 100;
    const netLineTotal = Math.max(0, Math.round((grossLineTotal - itemDiscountAmount) * 100) / 100);

    subtotal += grossLineTotal;
    totalDiscountAmount += itemDiscountAmount;
    totalNetTotal += netLineTotal;

    const itemGstRate = typeof item.gst_rate === 'number' ? item.gst_rate : (parseFloat(item.gst_rate) || 0);
    const itemTax = inclusiveVatDivisor
      ? Math.round((netLineTotal - netLineTotal / (1 + itemGstRate / 100)) * 100) / 100
      : netLineTotal * (itemGstRate / 100);
    totalCalculatedTax += itemTax;

    preparedItems.push({
      id: uuidv4(),
      doc_id: docId,
      product_id: item.product_id ? String(item.product_id).trim() : '',
      product_name: item.product_name ? String(item.product_name).trim() : '',
      qty,
      unit_price: unitPrice,
      line_total: netLineTotal,
      description: item.description ? String(item.description).trim() : '',
      hsn_code: item.hsn_code ? String(item.hsn_code).trim() : '',
      gst_rate: itemGstRate,
      discount_pct: itemDiscountPct,
      discount_amount: itemDiscountAmount,
      ...(item.batch_id ? { batch_id: String(item.batch_id).trim() } : {}),
    });
  }

  return {
    preparedItems,
    subtotal: Math.round(subtotal * 100) / 100,
    discountAmount: Math.round(totalDiscountAmount * 100) / 100,
    total: Math.round(totalNetTotal * 100) / 100,
    roundedTaxAmount: Math.round(totalCalculatedTax * 100) / 100,
    docDiscountPct: hasItemLevelDiscount ? 0 : numDiscountPct,
  };
}

/**
 * Updates an existing document (e.g. editing an issued invoice) and reconciles stock.
 */
async function updateDocument(docId, data) {
  const existing = await getDocumentById(docId);
  if (!existing) {
    const err = new Error(`Document '${docId}' not found.`);
    err.statusCode = 404;
    throw err;
  }
  if (existing.status === 'CANCELLED') {
    const err = new Error('Cancelled documents cannot be edited.');
    err.statusCode = 400;
    throw err;
  }

  const {
    customer_name = existing.customer_name,
    customer_id = existing.customer_id,
    customer_gstin = existing.customer_gstin,
    billing_address = existing.billing_address,
    shipping_address = existing.shipping_address,
    place_of_supply = existing.place_of_supply,
    terms = existing.terms,
    due_date = existing.due_date,
    doc_date = existing.doc_date,
    tax_pct = existing.tax_pct,
    discount_pct = existing.discount_pct,
    items = existing.items,
  } = data;

  const settings = await settingsService.getSettings().catch(() => ({}));
  const effectiveOrgState = (settings.org_state || 'Delhi').trim();
  const effectivePlaceOfSupply = (place_of_supply || effectiveOrgState).trim();

  const batchEnabledOnEdit =
    (existing.doc_type === 'INVOICE' || existing.doc_type === 'MEMO')
      ? await batchService.getBatchStatus().then((s) => s.enabled).catch(() => false)
      : false;

  const {
    preparedItems,
    subtotal,
    discountAmount,
    total,
    roundedTaxAmount,
    docDiscountPct,
  } = calculateDocumentLines(items, discount_pct, existing.doc_id, { inclusiveVatDivisor: batchEnabledOnEdit });

  if (preparedItems.length === 0) {
    throw new Error('Document must contain at least one item.');
  }

  // Ensure every product exists in inventory and has sufficient stock (accounting for old qty)
  if ((existing.doc_type === 'INVOICE' || existing.doc_type === 'MEMO') && !batchEnabledOnEdit) {
    await validateInventoryAvailability(preparedItems, existing.items || []);
  }

  const taxableAmount = Math.max(0, Math.round((total - roundedTaxAmount) * 100) / 100);
  const isInterState = effectiveOrgState.toLowerCase() !== effectivePlaceOfSupply.toLowerCase();
  const calculatedTaxType = isInterState ? 'INTER_STATE' : 'INTRA_STATE';

  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  if (roundedTaxAmount > 0) {
    if (calculatedTaxType === 'INTER_STATE') {
      igst = roundedTaxAmount;
    } else {
      cgst = Math.round((roundedTaxAmount / 2) * 100) / 100;
      sgst = Math.round((roundedTaxAmount - cgst) * 100) / 100;
    }
  }

  // Reconcile stock delta for invoices and cash memos: restore old qty, deduct new qty
  if (existing.doc_type === 'INVOICE' || existing.doc_type === 'MEMO') {
    let handledViaBatches = false;
    if (batchEnabledOnEdit) {
      const restored = await batchService.restoreBatchesForDoc({
        doc_id: existing.doc_id,
        restore_type: 'CANCEL_RESTORE',
        notes: `${existing.doc_type === 'MEMO' ? 'Cash Memo' : 'Invoice'} ${existing.doc_no} edited`,
      });
      if (Array.isArray(restored) && restored.length > 0) {
        await batchService.allocateSaleBatchesForDocument({
          doc_id: existing.doc_id,
          doc_no: existing.doc_no,
          doc_type: existing.doc_type,
          items: preparedItems,
        });
        handledViaBatches = true;
      }
    }

    if (!handledViaBatches) {
      const label = existing.doc_type === 'MEMO' ? 'Cash Memo' : 'Invoice';
      const qtyDeltas = new Map();
      for (const oldItem of existing.items || []) {
        if (oldItem.product_id) {
          qtyDeltas.set(oldItem.product_id, (qtyDeltas.get(oldItem.product_id) || 0) + (parseFloat(oldItem.qty) || 0));
        }
      }
      for (const newItem of preparedItems) {
        if (newItem.product_id) {
          qtyDeltas.set(newItem.product_id, (qtyDeltas.get(newItem.product_id) || 0) - (parseFloat(newItem.qty) || 0));
        }
      }
      for (const [productId, delta] of qtyDeltas.entries()) {
        if (delta !== 0) {
          try {
            await productService.adjustStock(
              productId,
              delta,
              `${label} ${existing.doc_no} edited`,
              existing.doc_id
            );
          } catch (err) {
            console.warn(`Stock adjustment warning for product ${productId}:`, err.message);
          }
        }
      }
    }
  }

  const balanceDue = existing.status === 'PAID' ? 0 : total;

  const updatedRow = {
    doc_id: existing.doc_id,
    doc_no: existing.doc_no,
    doc_type: existing.doc_type,
    customer_name: String(customer_name).trim(),
    doc_date,
    tax_pct: parseFloat(tax_pct) || (taxableAmount > 0 ? Math.round((roundedTaxAmount / taxableAmount) * 100 * 10) / 10 : 0),
    discount_pct: docDiscountPct,
    status: existing.status,
    total,
    customer_id: customer_id ? String(customer_id).trim() : '',
    customer_gstin: customer_gstin ? String(customer_gstin).trim() : '',
    billing_address: billing_address ? String(billing_address).trim() : '',
    shipping_address: shipping_address ? String(shipping_address).trim() : '',
    place_of_supply: effectivePlaceOfSupply,
    terms: terms ? String(terms).trim() : '',
    due_date: due_date ? String(due_date).trim() : '',
    tax_type: calculatedTaxType,
    cgst,
    sgst,
    igst,
    balance_due: balanceDue,
  };

  await sheetService.updateRow('documents', 'doc_id', existing.doc_id, updatedRow);

  // Replace document items
  for (const oldItem of existing.items || []) {
    if (oldItem.id) {
      await sheetService.deleteRow('document_items', 'id', oldItem.id);
    }
  }
  await saveDocumentItems(preparedItems);

  return {
    ...updatedRow,
    subtotal,
    discount_amount: discountAmount,
    taxable_amount: taxableAmount,
    tax_amount: roundedTaxAmount,
    items: preparedItems,
  };
}

module.exports = {
  getAllDocuments,
  getDocumentById,
  createDocument,
  updateDocument,
  updateDocumentStatus,
  convertEstimateToInvoice,
};
