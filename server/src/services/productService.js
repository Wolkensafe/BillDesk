const { v4: uuidv4 } = require('uuid');
const sheets = require('./sheets');
const sheetService = require('./sheetService');

function formatProduct(row) {
  const stockQty = typeof row.stock_qty === 'number' ? row.stock_qty : parseFloat(row.stock_qty) || 0;
  const minStock = typeof row.min_stock === 'number' ? row.min_stock : parseFloat(row.min_stock) || 0;
  const price = typeof row.price === 'number' ? row.price : parseFloat(row.price) || 0;

  return {
    _rowIndex: row._rowIndex,
    product_id: String(row.product_id || '').trim(),
    name: String(row.name || '').trim(),
    unit: String(row.unit || 'pcs').trim(),
    price: price,
    stock_qty: stockQty,
    min_stock: minStock,
    description: String(row.description || '').trim(),
    hsn_code: String(row.hsn_code || '').trim(),
    gst_rate: typeof row.gst_rate === 'number' ? row.gst_rate : parseFloat(row.gst_rate) || 0,
    is_low_stock: stockQty <= minStock,
    status: stockQty <= minStock ? 'Low' : 'OK',
  };
}

async function getAllProducts() {
  if (sheetService.isConfigured()) {
    const rows = await sheets.getRows('products');
    return rows.map(formatProduct);
  }
  const rows = await sheetService.readTab('products');
  return rows.map(formatProduct);
}

async function getProductById(productId) {
  const products = await getAllProducts();
  return products.find(
    (p) => p.product_id.toLowerCase() === String(productId).toLowerCase().trim()
  ) || null;
}

async function searchProducts(query) {
  const products = await getAllProducts();
  if (!query || !query.trim()) return products;

  const q = query.toLowerCase().trim();
  return products.filter(
    (p) =>
      p.product_id.toLowerCase().includes(q) ||
      p.name.toLowerCase().includes(q)
  );
}

async function createProduct(data) {
  const products = await getAllProducts();
  const productId = data.product_id?.trim() || `PRD-${String(products.length + 1).padStart(4, '0')}`;

  // Check duplicate
  const exists = products.find((p) => p.product_id.toLowerCase() === productId.toLowerCase());
  if (exists) {
    throw new Error(`Product with ID '${productId}' already exists.`);
  }

  const newProduct = {
    product_id: productId,
    name: data.name?.trim() || '',
    unit: data.unit?.trim() || 'pcs',
    price: parseFloat(data.price) || 0,
    stock_qty: parseFloat(data.stock_qty) || 0,
    min_stock: parseFloat(data.min_stock) || 0,
    description: data.description?.trim() || '',
    hsn_code: data.hsn_code?.trim() || '',
    gst_rate: parseFloat(data.gst_rate) || 0,
  };

  if (sheetService.isConfigured()) {
    await sheets.appendRow('products', newProduct);
    if (newProduct.stock_qty > 0) {
      await sheets.appendRow('stock_movements', {
        id: uuidv4(),
        product_id: newProduct.product_id,
        doc_id: 'INITIAL',
        qty_change: newProduct.stock_qty,
        reason: 'Initial stock entry',
        created_at: new Date().toISOString(),
      });
    }
  } else {
    await sheetService.appendRow('products', newProduct);
    if (newProduct.stock_qty > 0) {
      await sheetService.appendRow('stock_movements', {
        id: uuidv4(),
        product_id: newProduct.product_id,
        doc_id: 'INITIAL',
        qty_change: newProduct.stock_qty,
        reason: 'Initial stock entry',
        created_at: new Date().toISOString(),
      });
    }
  }

  return formatProduct(newProduct);
}

async function updateProduct(productId, data) {
  const products = await getAllProducts();
  const existing = products.find(
    (p) => p.product_id.toLowerCase() === String(productId).toLowerCase().trim()
  );

  if (!existing) {
    throw new Error(`Product '${productId}' not found.`);
  }

  const updated = {
    product_id: existing.product_id,
    name: data.name !== undefined ? data.name.trim() : existing.name,
    unit: data.unit !== undefined ? data.unit.trim() : existing.unit,
    price: data.price !== undefined ? parseFloat(data.price) : existing.price,
    stock_qty: data.stock_qty !== undefined ? parseFloat(data.stock_qty) : existing.stock_qty,
    min_stock: data.min_stock !== undefined ? parseFloat(data.min_stock) : existing.min_stock,
    description: data.description !== undefined && data.description !== '' ? data.description.trim() : (existing.description || ''),
    hsn_code: data.hsn_code !== undefined && data.hsn_code !== '' ? data.hsn_code.trim() : (existing.hsn_code || ''),
    gst_rate: data.gst_rate !== undefined && data.gst_rate !== '' ? parseFloat(data.gst_rate) : (existing.gst_rate || 0),
  };

  if (sheetService.isConfigured()) {
    await sheets.updateRow('products', 'product_id', existing.product_id, updated);
  } else {
    await sheetService.updateRow('products', existing._rowIndex, updated);
  }

  // If stock was adjusted manually
  const diff = updated.stock_qty - existing.stock_qty;
  if (diff !== 0) {
    const movement = {
      id: uuidv4(),
      product_id: existing.product_id,
      doc_id: 'MANUAL',
      qty_change: diff,
      reason: data.reason || (diff > 0 ? `Quick stock increase (+${diff})` : `Quick stock deduction (${diff})`),
      created_at: new Date().toISOString(),
    };

    if (sheetService.isConfigured()) {
      await sheets.appendRow('stock_movements', movement);
    } else {
      await sheetService.appendRow('stock_movements', movement);
    }
  }

  return formatProduct({ ...updated, _rowIndex: existing._rowIndex });
}

async function deleteProduct(productId) {
  const products = await getAllProducts();
  const existing = products.find(
    (p) => p.product_id.toLowerCase() === String(productId).toLowerCase().trim()
  );

  if (!existing) {
    throw new Error(`Product '${productId}' not found.`);
  }

  if (sheetService.isConfigured()) {
    await sheets.deleteRow('products', 'product_id', existing.product_id);
  } else {
    // Delete in memoryStore
    const memory = sheetService.readTab; // triggers memoryStore
    const rows = await sheetService.readTab('products');
    const filtered = rows.filter(
      (r) => String(r.product_id).toLowerCase() !== String(productId).toLowerCase().trim()
    );
    // replace rows
    require('./mockData').INITIAL_DATA.products = filtered;
  }

  return { success: true, deletedProductId: productId };
}

async function adjustStock(productId, qtyChange, reason, docId = '') {
  const products = await getAllProducts();
  const product = products.find(
    (p) => p.product_id.toLowerCase() === String(productId).toLowerCase().trim()
  );

  if (!product) {
    throw new Error(`Product '${productId}' not found for stock adjustment.`);
  }

  const newStock = product.stock_qty + qtyChange;
  const updated = {
    product_id: product.product_id,
    name: product.name,
    unit: product.unit,
    price: product.price,
    stock_qty: newStock,
    min_stock: product.min_stock,
    description: product.description || '',
    hsn_code: product.hsn_code || '',
    gst_rate: product.gst_rate !== undefined ? product.gst_rate : 18,
  };

  if (sheetService.isConfigured()) {
    await sheets.updateRow('products', 'product_id', product.product_id, updated);
    await sheets.appendRow('stock_movements', {
      id: uuidv4(),
      product_id: product.product_id,
      doc_id: docId || '',
      qty_change: qtyChange,
      reason: reason || 'Stock adjustment',
      created_at: new Date().toISOString(),
    });
  } else {
    await sheetService.updateRow('products', product._rowIndex, updated);
    await sheetService.appendRow('stock_movements', {
      id: uuidv4(),
      product_id: product.product_id,
      doc_id: docId || '',
      qty_change: qtyChange,
      reason: reason || 'Stock adjustment',
      created_at: new Date().toISOString(),
    });
  }

  return { product: formatProduct(updated) };
}

async function getStockMovements(productId = null) {
  let rows;
  if (sheetService.isConfigured()) {
    rows = await sheets.getRows('stock_movements');
  } else {
    rows = await sheetService.readTab('stock_movements');
  }

  const formatted = rows.map((r) => ({
    id: r.id,
    product_id: r.product_id,
    doc_id: r.doc_id,
    qty_change: parseFloat(r.qty_change) || 0,
    reason: r.reason,
    created_at: r.created_at,
  }));

  if (productId) {
    return formatted.filter(
      (m) => String(m.product_id).toLowerCase() === String(productId).toLowerCase().trim()
    );
  }

  return formatted.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

module.exports = {
  getAllProducts,
  getProductById,
  searchProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  adjustStock,
  getStockMovements,
};
