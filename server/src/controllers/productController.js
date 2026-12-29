const productService = require('../services/productService');

async function getProducts(req, res, next) {
  try {
    // Supports ?q= search by ID or name (and backwards-compatible ?search=)
    const query = req.query.q !== undefined ? req.query.q : req.query.search;
    const products = query
      ? await productService.searchProducts(query)
      : await productService.getAllProducts();
    res.json({ success: true, count: products.length, data: products });
  } catch (err) {
    next(err);
  }
}

async function getProduct(req, res, next) {
  try {
    const product = await productService.getProductById(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, error: 'Product not found' });
    }
    res.json({ success: true, data: product });
  } catch (err) {
    next(err);
  }
}

async function createProduct(req, res, next) {
  try {
    const product = await productService.createProduct(req.body);
    res.status(201).json({ success: true, data: product });
  } catch (err) {
    next(err);
  }
}

async function updateProduct(req, res, next) {
  try {
    const product = await productService.updateProduct(req.params.id, req.body);
    res.json({ success: true, data: product });
  } catch (err) {
    next(err);
  }
}

async function bulkUpsertProducts(req, res, next) {
  try {
    const isGuest = Boolean(req.isGuest);
    const invPerms = Array.isArray(req.permissions?.inventory) ? req.permissions.inventory : [];
    const allowCreate = isGuest || invPerms.includes('create');
    const allowEdit = isGuest || invPerms.includes('edit');

    if (!allowCreate && !allowEdit) {
      return res.status(403).json({
        success: false,
        error: 'Access denied: you do not have "create" or "edit" permission on "inventory".',
      });
    }

    const { rows, stockMode } = req.body || {};
    const result = await productService.bulkUpsertProducts({
      rows,
      stockMode,
      allowCreate,
      allowEdit,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function deleteProduct(req, res, next) {
  try {
    const result = await productService.deleteProduct(req.params.id);
    res.json({ success: true, message: `Product '${req.params.id}' deleted successfully`, data: result });
  } catch (err) {
    next(err);
  }
}

async function getStockMovements(req, res, next) {
  try {
    const { productId } = req.query;
    const movements = await productService.getStockMovements(productId);
    res.json({ success: true, count: movements.length, data: movements });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getProducts,
  getProduct,
  createProduct,
  updateProduct,
  bulkUpsertProducts,
  deleteProduct,
  getStockMovements,
};
