const { v4: uuidv4 } = require('uuid');
const sheetService = require('./sheetService');
const sequenceService = require('./sequenceService');
const productService = require('./productService');
const customerService = require('./customerService');
const settingsService = require('./settingsService');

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
  return {
    _rowIndex: row._rowIndex,
    id: String(row.id || '').trim(),
    doc_id: String(row.doc_id || '').trim(),
    product_id: String(row.product_id || '').trim(),
    product_name: String(row.product_name || '').trim(),
    qty: parseFloat(row.qty) || 0,
    unit_price: parseFloat(row.unit_price) || 0,
    line_total: parseFloat(row.line_total) || 0,
    // New fields
    description: String(row.description || '').trim(),
    hsn_code: String(row.hsn_code || '').trim(),
    gst_rate: typeof row.gst_rate === 'number' ? row.gst_rate : parseFloat(row.gst_rate) || 0,
  };
}

async function getAllDocuments(filterType = null) {
  const rows = await sheetService.readTab('documents');
  let docs = rows.map(formatDocument);

  if (filterType) {
    const typeUpper = String(filterType).toUpperCase().trim();
    docs = docs.filter((d) => d.doc_type === typeUpper);
  }

  // Reverse sort by date or doc_no
  return docs.sort((a, b) => {
    const dateA = a.doc_date ? new Date(a.doc_date).getTime() : 0;
    const dateB = b.doc_date ? new Date(b.doc_date).getTime() : 0;
    if (dateB !== dateA) return dateB - dateA;
    return (b._rowIndex || 0) - (a._rowIndex || 0);
  });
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

  // Calculate subtotal, discount amount, tax amount
  const subtotal = items.reduce((sum, item) => sum + item.line_total, 0);
  const discountAmount = subtotal * (doc.discount_pct / 100);
  const total = subtotal - discountAmount;
  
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

  // 3. Calculate line items and validate
  let subtotal = 0;
  let totalCalculatedTax = 0;
  const preparedItems = [];
  const docId = uuidv4();
  const numDiscountPct = parseFloat(discount_pct) || 0;
  const discountFactor = Math.max(0, 1 - numDiscountPct / 100);

  for (const item of items) {
    const qty = parseFloat(item.qty) || 0;
    const unitPrice = parseFloat(item.unit_price) || 0;
    if (qty <= 0) {
      throw new Error(`Quantity for product '${item.product_name || item.product_id}' must be greater than zero.`);
    }

    // Selling price for the line (inclusive of GST)
    const lineTotal = Math.round(qty * unitPrice * 100) / 100;
    subtotal += lineTotal;

    const itemGstRate = typeof item.gst_rate === 'number' ? item.gst_rate : (parseFloat(item.gst_rate) || 0);
    // Reverse GST calculation: tax is extracted from the selling price
    // itemTax = lineTotal * discountFactor * (itemGstRate / 100)
    const effectiveLineTotal = lineTotal * discountFactor;
    const itemTax = effectiveLineTotal * (itemGstRate / 100);
    totalCalculatedTax += itemTax;

    preparedItems.push({
      id: uuidv4(),
      doc_id: docId,
      product_id: item.product_id ? String(item.product_id).trim() : '',
      product_name: item.product_name ? String(item.product_name).trim() : '',
      qty,
      unit_price: unitPrice,
      line_total: lineTotal,
      description: item.description ? String(item.description).trim() : '',
      hsn_code: item.hsn_code ? String(item.hsn_code).trim() : '',
      gst_rate: itemGstRate,
    });
  }

  // 4. Calculate final totals & GST breakdown
  const discountAmount = Math.round(subtotal * (numDiscountPct / 100) * 100) / 100;
  const total = Math.round((subtotal - discountAmount) * 100) / 100; // Customer pays the selling price
  const roundedTaxAmount = Math.round(totalCalculatedTax * 100) / 100;
  const taxableAmount = Math.round((total - roundedTaxAmount) * 100) / 100; // Base price = Selling price - GST tax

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

  // 2. Generate sequential document number (INV-0001, EST-0001, MEMO-0001)
  const docNo = await sequenceService.getNextDocNumber(normalizedType);

  // 3. If INVOICE, deduct stock and record stock movements
  if (normalizedType === 'INVOICE') {
    for (const item of preparedItems) {
      if (item.product_id) {
        try {
          await productService.adjustStock(
            item.product_id,
            -item.qty,
            `Invoice ${docNo}`,
            docId
          );
        } catch (err) {
          console.warn(`Stock deduction warning for product ${item.product_id}:`, err.message);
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
    discount_pct: numDiscountPct,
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

  await sheetService.appendRow('documents', documentRow);

  // 5. Save all document items
  await sheetService.appendRows('document_items', preparedItems);

  return {
    ...documentRow,
    subtotal: Math.round(subtotal * 100) / 100,
    discount_amount: Math.round(discountAmount * 100) / 100,
    tax_amount: roundedTaxAmount,
    items: preparedItems,
  };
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

  // If cancelling an invoice that was not already cancelled, restore inventory stock
  if (existing.doc_type === 'INVOICE' && statusUpper === 'CANCELLED' && existing.status !== 'CANCELLED') {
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
              `Cancelled Invoice ${existing.doc_no}`,
              existing.doc_id
            );
          }
        } catch (err) {
          console.warn(`Stock restock warning for product ${item.product_id}:`, err.message);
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

module.exports = {
  getAllDocuments,
  getDocumentById,
  createDocument,
  updateDocumentStatus,
  convertEstimateToInvoice,
};
