const { v4: uuidv4 } = require('uuid');
const { createClient } = require('@supabase/supabase-js');
const { SUPABASE_URL, SUPABASE_SECRET_KEY } = require('../config/supabaseConfig');
const { getCurrentOrgId } = require('./sqlite');

let supabase = null;
function getClient() {
  if (!supabase && SUPABASE_URL && SUPABASE_SECRET_KEY) {
    supabase = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
  }
  if (!supabase) {
    throw new Error('Supabase client is not configured. Please ensure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY are set in .env.local');
  }
  return supabase;
}

function handleSupabaseError(error, context = '') {
  if (!error) return;
  if (error.code === 'PGRST205') {
    throw new Error(`Table does not exist in Supabase yet. Please execute supabase/migrations/001_create_all_tables.sql in your Supabase SQL Editor.`);
  }
  if (error.code === '42703' || (error.message && error.message.includes('org_id'))) {
    throw new Error(`Column 'org_id' is missing in Supabase. Please execute supabase/migrations/003_add_org_id_filtering.sql in your Supabase SQL Editor.`);
  }
  throw new Error(error.message || `Supabase error during ${context}`);
}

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
    price: price,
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
  const orgId = getCurrentOrgId();
  const { data, error } = await getClient().from('products').select('*').eq('org_id', orgId);
  if (error) handleSupabaseError(error, 'fetching products');
  return (data || []).map(formatProduct);
}

async function getProductById(productId) {
  const orgId = getCurrentOrgId();
  const { data, error } = await getClient()
    .from('products')
    .select('*')
    .eq('product_id', productId)
    .eq('org_id', orgId)
    .single();
  if (error) {
    if (error.code === 'PGRST116') return null; // not found
    handleSupabaseError(error, `fetching product ${productId}`);
  }
  return formatProduct(data);
}

async function searchProducts(query) {
  if (!query || !query.trim()) return getAllProducts();
  const orgId = getCurrentOrgId();
  const q = query.toLowerCase().trim();
  const { data, error } = await getClient()
    .from('products')
    .select('*')
    .eq('org_id', orgId)
    .or(`product_id.ilike.%${q}%,name.ilike.%${q}%`);
  if (error) handleSupabaseError(error, 'searching products');
  return (data || []).map(formatProduct);
}

async function generateProductId(orgId) {
  const { data } = await getClient()
    .from('products')
    .select('product_id')
    .eq('org_id', orgId);
  let maxNum = 0;
  for (const row of data || []) {
    const m = /^PRD-?(\d+)$/i.exec(String(row.product_id || '').trim());
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `PRD-${String(maxNum + 1).padStart(4, '0')}`;
}

async function createProduct(data) {
  const orgId = getCurrentOrgId();
  const rawProductId = data.product_id?.trim() || '';

  if (rawProductId) {
    const escapedId = rawProductId.replace(/[\\%_]/g, '\\$&');
    const { data: existing, error: fetchErr } = await getClient()
      .from('products')
      .select('*')
      .eq('org_id', orgId)
      .ilike('product_id', escapedId)
      .maybeSingle();
    if (fetchErr) handleSupabaseError(fetchErr, `checking existing product ${rawProductId}`);

    if (existing) {
      const addedQty = parseFloat(data.stock_qty) || 0;
      const newStockQty = (parseFloat(existing.stock_qty) || 0) + addedQty;
      const { data: updatedRows, error: updateErr } = await getClient()
        .from('products')
        .update({ stock_qty: newStockQty })
        .eq('product_id', existing.product_id)
        .eq('org_id', orgId)
        .select();
      if (updateErr) handleSupabaseError(updateErr, `updating stock for ${existing.product_id}`);

      if (addedQty !== 0) {
        await getClient().from('stock_movements').insert([
          {
            id: uuidv4(),
            org_id: orgId,
            product_id: existing.product_id,
            doc_id: 'RESTOCK',
            qty_change: addedQty,
            reason: `Stock added via Add Product (+${addedQty})`,
            created_at: new Date().toISOString(),
          },
        ]);
      }

      const updatedProduct =
        updatedRows && updatedRows[0] ? updatedRows[0] : { ...existing, stock_qty: newStockQty };
      return formatProduct(updatedProduct);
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

  const productId = rawProductId || (await generateProductId(orgId));
  const discountPct = clampDiscountPct(data.discount_pct);
  const newProduct = {
    org_id: orgId,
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
  let { data: inserted, error } = await getClient().from('products').insert([newProduct]).select();
  if (error && String(error.message || '').includes("Could not find the 'discount_pct'")) {
    const { discount_pct: _omit, ...fallbackProduct } = newProduct;
    ({ data: inserted, error } = await getClient().from('products').insert([fallbackProduct]).select());
  }
  if (error) handleSupabaseError(error, 'creating product');
  const insertedProduct = inserted && inserted[0] ? { discount_pct: discountPct, ...inserted[0] } : newProduct;
  if (insertedProduct.stock_qty > 0) {
    await getClient().from('stock_movements').insert([
      {
        id: uuidv4(),
        org_id: orgId,
        product_id: insertedProduct.product_id,
        doc_id: 'INITIAL',
        qty_change: insertedProduct.stock_qty,
        reason: 'Initial stock entry',
        created_at: new Date().toISOString(),
      },
    ]);
  }
  return formatProduct(insertedProduct);
}

async function updateProduct(productId, data) {
  const orgId = getCurrentOrgId();
  const { data: existingArr, error: fetchErr } = await getClient()
    .from('products')
    .select('*')
    .eq('product_id', productId)
    .eq('org_id', orgId)
    .single();
  if (fetchErr) {
    if (fetchErr.code === 'PGRST116') throw new Error(`Product '${productId}' not found.`);
    handleSupabaseError(fetchErr, `fetching product ${productId}`);
  }
  const existing = existingArr;
  const nextPrice = data.price !== undefined ? parseFloat(data.price) : existing.price;
  const nextStockQty = data.stock_qty !== undefined ? parseFloat(data.stock_qty) : existing.stock_qty;
  const nextMinStock = data.min_stock !== undefined ? parseFloat(data.min_stock) : existing.min_stock;
  if (nextPrice < 0 || nextStockQty < 0 || nextMinStock < 0) {
    const err = new Error('Price, Stock Quantity, and Min Stock Threshold cannot be negative.');
    err.statusCode = 400;
    throw err;
  }

  const updated = {
    org_id: orgId,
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

  let { error: updateErr } = await getClient()
    .from('products')
    .update(updated)
    .eq('product_id', existing.product_id)
    .eq('org_id', orgId);
  if (updateErr && String(updateErr.message || '').includes("Could not find the 'discount_pct'")) {
    const { discount_pct: _omit, ...fallbackUpdated } = updated;
    ({ error: updateErr } = await getClient()
      .from('products')
      .update(fallbackUpdated)
      .eq('product_id', existing.product_id)
      .eq('org_id', orgId));
  }
  if (updateErr) handleSupabaseError(updateErr, 'updating product');

  const diff = updated.stock_qty - existing.stock_qty;
  if (diff !== 0) {
    const movement = {
      id: uuidv4(),
      org_id: orgId,
      product_id: existing.product_id,
      doc_id: 'MANUAL',
      qty_change: diff,
      reason: data.reason || (diff > 0 ? `Quick stock increase (+${diff})` : `Quick stock deduction (${diff})`),
      created_at: new Date().toISOString(),
    };
    await getClient().from('stock_movements').insert([movement]);
  }

  return formatProduct(updated);
}

async function deleteProduct(productId) {
  const orgId = getCurrentOrgId();
  const { error } = await getClient().from('products').delete().eq('product_id', productId).eq('org_id', orgId);
  if (error) handleSupabaseError(error, 'deleting product');
  return { success: true, deletedProductId: productId };
}

async function adjustStock(productId, qtyChange, reason, docId = '') {
  const orgId = getCurrentOrgId();
  const { data: product, error: fetchErr } = await getClient()
    .from('products')
    .select('*')
    .eq('product_id', productId)
    .eq('org_id', orgId)
    .single();
  if (fetchErr) handleSupabaseError(fetchErr, 'fetching product for stock adjustment');
  const newStock = product.stock_qty + qtyChange;
  const updated = {
    ...product,
    stock_qty: newStock,
  };
  const { error: updateErr } = await getClient()
    .from('products')
    .update({ stock_qty: newStock })
    .eq('product_id', productId)
    .eq('org_id', orgId);
  if (updateErr) handleSupabaseError(updateErr, 'updating stock');
  await getClient().from('stock_movements').insert([
    {
      id: uuidv4(),
      org_id: orgId,
      product_id: productId,
      doc_id: docId || '',
      qty_change: qtyChange,
      reason: reason || 'Stock adjustment',
      created_at: new Date().toISOString(),
    },
  ]);
  return { product: formatProduct(updated) };
}

async function getStockMovements(productId = null) {
  const orgId = getCurrentOrgId();
  const { data, error } = await getClient().from('stock_movements').select('*').eq('org_id', orgId);
  if (error) handleSupabaseError(error, 'fetching stock movements');
  const formatted = (data || []).map((r) => ({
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
