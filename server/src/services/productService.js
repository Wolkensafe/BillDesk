const { v4: uuidv4 } = require('uuid');
const sheetService = require('./sheetService');

function clampDiscountPct(val) {
  const n = typeof val === 'number' ? val : parseFloat(val);
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, Math.round(n * 100) / 100));
}

function formatProduct(row) {
  const stockQty = typeof row.stock_qty === 'number' ? row.stock_qty : parseFloat(row.stock_qty) || 0;
  const minStock = typeof row.min_stock === 'number' ? row.min_stock : parseFloat(row.min_stock) || 0;
  const price = typeof row.price === 'number' ? row.price : parseFloat(row.price) || 0;

  return {
    _rowIndex: row._rowIndex,
    product_id: String(row.product_id || '').trim(),
    name: String(row.name || '').trim(),
    unit: String(row.unit || 'pcs').trim(),
    price,
    stock_qty: stockQty,
    min_stock: minStock,
    description: String(row.description || '').trim(),
    hsn_code: String(row.hsn_code || '').trim(),
    gst_rate: typeof row.gst_rate === 'number' ? row.gst_rate : parseFloat(row.gst_rate) || 0,
    discount_pct: clampDiscountPct(row.discount_pct),
    is_low_stock: stockQty <= minStock,
    status: stockQty <= minStock ? 'Low' : 'OK',
  };
}

async function getAllProducts() {
  const rows = await sheetService.readTab('products');
  return (rows || []).map(formatProduct);
}

async function getProductById(productId) {
  const target = String(productId || '').toLowerCase().trim();
  if (!target) return null;
  const all = await getAllProducts();
  return all.find((p) => p.product_id.toLowerCase() === target) || null;
}

async function searchProducts(query) {
  const all = await getAllProducts();
  if (!query || !query.trim()) return all;
  const q = query.toLowerCase().trim();
  return all.filter(
    (p) =>
      p.product_id.toLowerCase().includes(q) ||
      p.name.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      p.hsn_code.toLowerCase().includes(q)
  );
}

async function generateProductId() {
  const all = await getAllProducts();
  let maxNum = 0;
  for (const row of all) {
    const m = /^PRD-?(\d+)$/i.exec(String(row.product_id || '').trim());
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `PRD-${String(maxNum + 1).padStart(4, '0')}`;
}

async function createProduct(data) {
  const rawProductId = data.product_id?.trim() || '';

  if (rawProductId) {
    const existing = await getProductById(rawProductId);
    if (existing) {
      const addedQty = parseFloat(data.stock_qty) || 0;
      const newStockQty = (parseFloat(existing.stock_qty) || 0) + addedQty;
      const updated = await sheetService.updateRow('products', 'product_id', existing.product_id, {
        ...existing,
        stock_qty: newStockQty,
      });

      if (addedQty !== 0) {
        await sheetService.appendRow('stock_movements', {
          id: uuidv4(),
          product_id: existing.product_id,
          doc_id: 'RESTOCK',
          qty_change: addedQty,
          reason: `Stock added via Add Product (+${addedQty})`,
          created_at: new Date().toISOString(),
        });
      }

      return formatProduct(updated || { ...existing, stock_qty: newStockQty });
    }
  }

  const price = parseFloat(data.price) || 0;
  const stockQty = parseFloat(data.stock_qty) || 0;
  const minStock = parseFloat(data.min_stock) || 0;
  if (price < 0 || stockQty < 0 || minStock < 0) {
    const err = new Error('Price, Stock Quantity, and Min Stock Threshold cannot be negative.');
    err.statusCode = 400;
    throw err;
  }

  const productId = rawProductId || (await generateProductId());
  const discountPct = clampDiscountPct(data.discount_pct);
  const newProduct = {
    product_id: productId,
    name: data.name?.trim() || '',
    unit: data.unit?.trim() || 'pcs',
    price,
    stock_qty: stockQty,
    min_stock: minStock,
    description: data.description?.trim() || '',
    hsn_code: data.hsn_code?.trim() || '',
    gst_rate: parseFloat(data.gst_rate) || 0,
    discount_pct: discountPct,
  };

  const inserted = await sheetService.appendRow('products', newProduct);
  const insertedProduct = inserted ? { discount_pct: discountPct, ...inserted } : newProduct;

  if ((parseFloat(insertedProduct.stock_qty) || 0) > 0) {
    await sheetService.appendRow('stock_movements', {
      id: uuidv4(),
      product_id: insertedProduct.product_id,
      doc_id: 'INITIAL',
      qty_change: insertedProduct.stock_qty,
      reason: 'Initial stock entry',
      created_at: new Date().toISOString(),
    });
  }

  return formatProduct(insertedProduct);
}

async function updateProduct(productId, data) {
  const existing = await getProductById(productId);
  if (!existing) {
    throw new Error(`Product '${productId}' not found.`);
  }

  const nextPrice = data.price !== undefined ? parseFloat(data.price) : existing.price;
  const nextStockQty = data.stock_qty !== undefined ? parseFloat(data.stock_qty) : existing.stock_qty;
  const nextMinStock = data.min_stock !== undefined ? parseFloat(data.min_stock) : existing.min_stock;
  if (nextPrice < 0 || nextStockQty < 0 || nextMinStock < 0) {
    const err = new Error('Price, Stock Quantity, and Min Stock Threshold cannot be negative.');
    err.statusCode = 400;
    throw err;
  }

  const updated = {
    product_id: existing.product_id,
    name: data.name !== undefined ? data.name.trim() : existing.name,
    unit: data.unit !== undefined ? data.unit.trim() : existing.unit,
    price: nextPrice,
    stock_qty: nextStockQty,
    min_stock: nextMinStock,
    description: data.description !== undefined && data.description !== '' ? data.description.trim() : (existing.description || ''),
    hsn_code: data.hsn_code !== undefined && data.hsn_code !== '' ? data.hsn_code.trim() : (existing.hsn_code || ''),
    gst_rate: data.gst_rate !== undefined && data.gst_rate !== '' ? parseFloat(data.gst_rate) : (existing.gst_rate || 0),
    discount_pct:
      data.discount_pct !== undefined && data.discount_pct !== ''
        ? clampDiscountPct(data.discount_pct)
        : clampDiscountPct(existing.discount_pct),
  };

  await sheetService.updateRow('products', 'product_id', existing.product_id, updated);

  const diff = updated.stock_qty - existing.stock_qty;
  if (diff !== 0) {
    await sheetService.appendRow('stock_movements', {
      id: uuidv4(),
      product_id: existing.product_id,
      doc_id: 'MANUAL',
      qty_change: diff,
      reason: data.reason || (diff > 0 ? `Quick stock increase (+${diff})` : `Quick stock deduction (${diff})`),
      created_at: new Date().toISOString(),
    });
  }

  return formatProduct(updated);
}

async function deleteProduct(productId) {
  await sheetService.deleteRow('products', 'product_id', productId);
  return { success: true, deletedProductId: productId };
}

async function adjustStock(productId, qtyChange, reason, docId = '') {
  const product = await getProductById(productId);
  if (!product) {
    throw new Error(`Product '${productId}' not found.`);
  }
  const newStock = product.stock_qty + qtyChange;
  const updated = {
    ...product,
    stock_qty: newStock,
  };
  await sheetService.updateRow('products', 'product_id', product.product_id, { stock_qty: newStock });
  await sheetService.appendRow('stock_movements', {
    id: uuidv4(),
    product_id: product.product_id,
    doc_id: docId || '',
    qty_change: qtyChange,
    reason: reason || 'Stock adjustment',
    created_at: new Date().toISOString(),
  });
  return { product: formatProduct(updated) };
}

async function getStockMovements(productId = null) {
  const rows = await sheetService.readTab('stock_movements');
  const formatted = (rows || []).map((r) => ({
    id: r.id,
    product_id: r.product_id,
    doc_id: r.doc_id,
    qty_change: parseFloat(r.qty_change) || 0,
    reason: r.reason,
    created_at: r.created_at,
  }));
  if (productId) {
    return formatted
      .filter((m) => String(m.product_id).toLowerCase() === String(productId).toLowerCase().trim())
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }
  return formatted.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

const ALLOWED_GST_SLABS = new Set([0, 5, 18, 40]);

const BULK_FIELD_ALIASES = {
  productid: 'product_id',
  id: 'product_id',
  sku: 'product_id',
  name: 'name',
  productname: 'name',
  itemname: 'name',
  unit: 'unit',
  unitofmeasure: 'unit',
  uom: 'unit',
  price: 'price',
  priceperunit: 'price',
  unitprice: 'price',
  rate: 'price',
  sellingprice: 'price',
  mrp: 'price',
  stockqty: 'stock_qty',
  stockquantity: 'stock_qty',
  stock: 'stock_qty',
  qty: 'stock_qty',
  quantity: 'stock_qty',
  minstock: 'min_stock',
  minstockthreshold: 'min_stock',
  reorderlevel: 'min_stock',
  hsncode: 'hsn_code',
  hsn: 'hsn_code',
  hsnsac: 'hsn_code',
  hsnsaccode: 'hsn_code',
  sac: 'hsn_code',
  gstrate: 'gst_rate',
  gst: 'gst_rate',
  taxrate: 'gst_rate',
  taxslab: 'gst_rate',
  gstpct: 'gst_rate',
  discountpct: 'discount_pct',
  discount: 'discount_pct',
  disc: 'discount_pct',
  description: 'description',
  specifications: 'description',
  desc: 'description',
  notes: 'description',
};

function normalizeBulkHeaderKey(key) {
  return String(key || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function normalizeBulkRow(rawRow) {
  const mapped = {};
  if (!rawRow || typeof rawRow !== 'object') return mapped;
  for (const [k, v] of Object.entries(rawRow)) {
    const field = BULK_FIELD_ALIASES[normalizeBulkHeaderKey(k)];
    if (field && mapped[field] === undefined) {
      mapped[field] = v === null || v === undefined ? '' : String(v).trim();
    }
  }
  return mapped;
}

function parseBulkNumber(raw, { fieldLabel, allowBlank, defaultVal, min = 0, max = Infinity, stripPercent = false }) {
  const str = raw === null || raw === undefined ? '' : String(raw).trim();
  if (str === '') {
    if (allowBlank) return defaultVal;
    throw new Error(`${fieldLabel} is required.`);
  }
  const normalized = stripPercent ? str.replace(/%$/g, '').trim() : str;
  const num = Number(normalized);
  if (!Number.isFinite(num)) {
    throw new Error(`${fieldLabel} '${str}' must be a valid number.`);
  }
  if (num < min) {
    throw new Error(`${fieldLabel} cannot be less than ${min}.`);
  }
  if (num > max) {
    throw new Error(`${fieldLabel} cannot exceed ${max}.`);
  }
  return num;
}

function getNextPrdCounter(existingProducts) {
  let maxNum = 0;
  for (const row of existingProducts) {
    const m = /^PRD-?(\d+)$/i.exec(String(row.product_id || '').trim());
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return maxNum;
}

/**
 * Validates and applies a bulk inventory upload atomically (creating new products and updating existing ones).
 */
async function bulkUpsertProducts({
  rows = [],
  stockMode = 'replace',
  allowCreate = true,
  allowEdit = true,
} = {}) {
  if (!Array.isArray(rows) || rows.length === 0) {
    const err = new Error('Upload must contain at least one product row.');
    err.statusCode = 400;
    throw err;
  }
  if (rows.length > 2000) {
    const err = new Error('Bulk upload is limited to 2000 rows per request.');
    err.statusCode = 400;
    throw err;
  }
  const normalizedMode = stockMode === 'add' ? 'add' : 'replace';

  const existingAll = await getAllProducts();
  const existingById = new Map();
  for (const prod of existingAll) {
    existingById.set(prod.product_id.toLowerCase(), prod);
  }
  let nextPrdNum = getNextPrdCounter(existingAll);

  const seenIds = new Map();
  const permissionErrors = [];
  const errors = [];
  const productRowsToUpsert = [];
  const movementRowsToInsert = [];
  const nowIso = new Date().toISOString();
  let createdCount = 0;
  let updatedCount = 0;

  rows.forEach((raw, idx) => {
    const rowNum = idx + 2;
    const r = normalizeBulkRow(raw);
    const hasAnyValue = Object.values(r).some((v) => v !== '');
    if (!hasAnyValue) return;

    const rawId = r.product_id || '';
    const idKey = rawId.toLowerCase();

    if (idKey) {
      if (seenIds.has(idKey)) {
        errors.push(`Row ${rowNum}: Duplicate product_id '${rawId}' (already seen on Row ${seenIds.get(idKey)}).`);
        return;
      }
      seenIds.set(idKey, rowNum);
    }

    const existing = idKey ? existingById.get(idKey) : null;

    if (existing && !allowEdit) {
      permissionErrors.push(`Row ${rowNum} (${existing.product_id}): Missing "edit" permission on inventory.`);
      return;
    }
    if (!existing && !allowCreate) {
      permissionErrors.push(`Row ${rowNum}${rawId ? ` (${rawId})` : ''}: Missing "create" permission on inventory.`);
      return;
    }

    try {
      if (existing) {
        const nextPrice = parseBulkNumber(r.price, {
          fieldLabel: 'Price',
          allowBlank: true,
          defaultVal: existing.price,
          min: 0,
        });
        const stockDeltaOrTarget = parseBulkNumber(r.stock_qty, {
          fieldLabel: 'Stock Quantity',
          allowBlank: true,
          defaultVal: null,
          min: normalizedMode === 'add' ? -Infinity : 0,
        });
        const nextStockQty =
          stockDeltaOrTarget === null
            ? existing.stock_qty
            : normalizedMode === 'add'
              ? existing.stock_qty + stockDeltaOrTarget
              : stockDeltaOrTarget;
        if (nextStockQty < 0) {
          throw new Error(`Resulting Stock Quantity (${nextStockQty}) cannot be negative.`);
        }

        const nextMinStock = parseBulkNumber(r.min_stock, {
          fieldLabel: 'Min Stock',
          allowBlank: true,
          defaultVal: existing.min_stock,
          min: 0,
        });
        const nextGstRate = parseBulkNumber(r.gst_rate, {
          fieldLabel: 'GST Rate (%)',
          allowBlank: true,
          defaultVal: existing.gst_rate,
          min: 0,
          max: 100,
          stripPercent: true,
        });
        if (r.gst_rate !== '' && nextGstRate !== existing.gst_rate && !ALLOWED_GST_SLABS.has(nextGstRate)) {
          throw new Error(`GST Rate (${nextGstRate}%) must be 0, 5, 18, or 40.`);
        }
        const nextDiscountPct = clampDiscountPct(
          parseBulkNumber(r.discount_pct, {
            fieldLabel: 'Discount (%)',
            allowBlank: true,
            defaultVal: existing.discount_pct,
            min: 0,
            max: 100,
            stripPercent: true,
          })
        );

        const nextProduct = {
          product_id: existing.product_id,
          name: r.name ? r.name : existing.name,
          unit: r.unit ? r.unit : existing.unit,
          price: Math.round(nextPrice * 100) / 100,
          stock_qty: nextStockQty,
          min_stock: nextMinStock,
          hsn_code: r.hsn_code ? r.hsn_code : existing.hsn_code || '',
          gst_rate: nextGstRate,
          discount_pct: nextDiscountPct,
          description: r.description ? r.description : existing.description || '',
        };
        productRowsToUpsert.push(nextProduct);
        updatedCount += 1;

        const diff = nextStockQty - existing.stock_qty;
        if (diff !== 0) {
          movementRowsToInsert.push({
            id: uuidv4(),
            product_id: existing.product_id,
            doc_id: 'BULK_UPLOAD',
            qty_change: diff,
            reason: diff > 0 ? `Bulk Excel stock increase (+${diff})` : `Bulk Excel stock deduction (${diff})`,
            created_at: nowIso,
          });
        }
      } else {
        const name = r.name || '';
        if (!name) {
          throw new Error('Product Name is required for new products.');
        }
        const nextPrice = parseBulkNumber(r.price, {
          fieldLabel: 'Price',
          allowBlank: false,
          min: 0,
        });
        const nextStockQty = parseBulkNumber(r.stock_qty, {
          fieldLabel: 'Stock Quantity',
          allowBlank: true,
          defaultVal: 0,
          min: 0,
        });
        const nextMinStock = parseBulkNumber(r.min_stock, {
          fieldLabel: 'Min Stock',
          allowBlank: true,
          defaultVal: 0,
          min: 0,
        });
        const nextGstRate = parseBulkNumber(r.gst_rate, {
          fieldLabel: 'GST Rate (%)',
          allowBlank: true,
          defaultVal: 18,
          min: 0,
          max: 100,
          stripPercent: true,
        });
        if (!ALLOWED_GST_SLABS.has(nextGstRate)) {
          throw new Error(`GST Rate (${nextGstRate}%) must be 0, 5, 18, or 40.`);
        }
        const nextDiscountPct = clampDiscountPct(
          parseBulkNumber(r.discount_pct, {
            fieldLabel: 'Discount (%)',
            allowBlank: true,
            defaultVal: 0,
            min: 0,
            max: 100,
            stripPercent: true,
          })
        );

        let assignedId = rawId;
        if (!assignedId) {
          do {
            nextPrdNum += 1;
            assignedId = `PRD-${String(nextPrdNum).padStart(4, '0')}`;
          } while (existingById.has(assignedId.toLowerCase()) || seenIds.has(assignedId.toLowerCase()));
          seenIds.set(assignedId.toLowerCase(), rowNum);
        }

        const newProduct = {
          product_id: assignedId,
          name,
          unit: r.unit || 'pcs',
          price: Math.round(nextPrice * 100) / 100,
          stock_qty: nextStockQty,
          min_stock: nextMinStock,
          hsn_code: r.hsn_code || '',
          gst_rate: nextGstRate,
          discount_pct: nextDiscountPct,
          description: r.description || '',
        };
        productRowsToUpsert.push(newProduct);
        createdCount += 1;

        if (nextStockQty > 0) {
          movementRowsToInsert.push({
            id: uuidv4(),
            product_id: assignedId,
            doc_id: 'BULK_UPLOAD',
            qty_change: nextStockQty,
            reason: 'Initial stock via Bulk Excel Upload',
            created_at: nowIso,
          });
        }
      }
    } catch (rowErr) {
      errors.push(`Row ${rowNum}${rawId ? ` (${rawId})` : ''}: ${rowErr.message}`);
    }
  });

  if (permissionErrors.length > 0) {
    const preview = permissionErrors.slice(0, 10).join('\n');
    const err = new Error(`Access denied:\n${preview}`);
    err.statusCode = 403;
    throw err;
  }

  if (errors.length > 0) {
    const preview = errors.slice(0, 15).join('\n');
    const suffix = errors.length > 15 ? `\n...and ${errors.length - 15} more error(s).` : '';
    const err = new Error(`Bulk upload validation failed:\n${preview}${suffix}`);
    err.statusCode = 400;
    throw err;
  }

  if (productRowsToUpsert.length === 0) {
    const err = new Error('No non-empty product rows found in upload.');
    err.statusCode = 400;
    throw err;
  }

  await sheetService.appendRowsBatch([
    { tab: 'products', rows: productRowsToUpsert },
    { tab: 'stock_movements', rows: movementRowsToInsert },
  ]);

  return {
    total_processed: productRowsToUpsert.length,
    created_count: createdCount,
    updated_count: updatedCount,
    stock_movements_count: movementRowsToInsert.length,
    products: productRowsToUpsert.map(formatProduct),
  };
}

module.exports = {
  getAllProducts,
  getProductById,
  searchProducts,
  createProduct,
  updateProduct,
  bulkUpsertProducts,
  deleteProduct,
  adjustStock,
  getStockMovements,
};
