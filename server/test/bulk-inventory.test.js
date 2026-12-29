/**
 * Tests for Bulk Inventory Update (atomic SQLite batch upserts, validation, stock modes, and RBAC).
 */

'use strict';

const assert = require('assert');
const express = require('express');
const http = require('http');

const { createTempOrgDb } = require('./helpers/tempDb');
const sqlite = require('../src/services/sqlite');
const productService = require('../src/services/productService');
const productController = require('../src/controllers/productController');
const errorHandler = require('../src/middlewares/errorHandler');

function requestJson(baseUrl, path, method = 'POST', body = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const req = http.request(
      url,
      {
        method,
        headers: { 'Content-Type': 'application/json' },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          let parsed = data;
          try {
            parsed = JSON.parse(data);
          } catch (_e) {}
          resolve({ status: res.statusCode, body: parsed });
        });
      }
    );
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function runTests() {
  console.log('\n🧪 RUNNING BULK INVENTORY TESTS\n');

  const { db, cleanup } = createTempOrgDb('bulk_inv_test');

  try {
    await sqlite.withDb(db, async () => {
      // 1. Bulk create with mixed header aliases and auto-generated PRD IDs
      const createRes = await productService.bulkUpsertProducts({
        rows: [
          {
            'Product Name': 'Hex Bolt M12',
            Unit: 'pcs',
            'Price per Unit': '15.50',
            'Stock Quantity': '100',
            'Min Stock': '20',
            'HSN / SAC Code': '7318',
            'GST Rate (%)': '18%',
            'Discount (%)': '5',
          },
          {
            product_id: 'SKU-CUSTOM-1',
            name: 'Steel Washer',
            unit: 'box',
            price: 250,
            stock_qty: 12,
            min_stock: 5,
            gst_rate: 5,
          },
          {
            name: 'Auto Second Item',
            price: 40,
            stock_qty: 0,
            gst_rate: 0,
          },
        ],
        stockMode: 'replace',
      });

      assert.strictEqual(createRes.created_count, 3, 'Should create 3 products');
      assert.strictEqual(createRes.updated_count, 0, 'Should update 0 products');
      assert.strictEqual(createRes.stock_movements_count, 2, 'Only positive initial stock rows log movements');

      const allAfterCreate = await productService.getAllProducts();
      assert.strictEqual(allAfterCreate.length, 3);
      assert.strictEqual(allAfterCreate[0].product_id, 'PRD-0001');
      assert.strictEqual(allAfterCreate[1].product_id, 'SKU-CUSTOM-1');
      assert.strictEqual(allAfterCreate[2].product_id, 'PRD-0002');
      assert.strictEqual(allAfterCreate[0].price, 15.5);
      assert.strictEqual(allAfterCreate[0].discount_pct, 5);
      console.log('  ✅ Bulk create with aliases, sequential PRD IDs, and initial movements');

      // 2. Bulk update in replace mode (preserves blank cells & logs stock delta)
      const replaceRes = await productService.bulkUpsertProducts({
        rows: [
          {
            product_id: 'PRD-0001',
            price: '18.25',
            stock_qty: '85', // 100 -> 85 (-15)
          },
          {
            product_id: 'SKU-CUSTOM-1',
            name: 'Steel Washer Heavy',
            // stock_qty left blank -> keeps 12
          },
        ],
        stockMode: 'replace',
      });

      assert.strictEqual(replaceRes.created_count, 0);
      assert.strictEqual(replaceRes.updated_count, 2);
      assert.strictEqual(replaceRes.stock_movements_count, 1);

      const prd1 = await productService.getProductById('PRD-0001');
      assert.strictEqual(prd1.price, 18.25);
      assert.strictEqual(prd1.stock_qty, 85);
      assert.strictEqual(prd1.name, 'Hex Bolt M12', 'Blank name preserves existing');

      const custom1 = await productService.getProductById('SKU-CUSTOM-1');
      assert.strictEqual(custom1.name, 'Steel Washer Heavy');
      assert.strictEqual(custom1.stock_qty, 12, 'Blank stock_qty preserves existing stock');
      console.log('  ✅ Bulk update (replace mode) preserves omitted fields & logs stock delta');

      // 3. Bulk update in add mode
      const addRes = await productService.bulkUpsertProducts({
        rows: [
          {
            product_id: 'PRD-0001',
            stock_qty: '15', // 85 + 15 = 100
          },
        ],
        stockMode: 'add',
      });
      assert.strictEqual(addRes.updated_count, 1);
      const prd1AfterAdd = await productService.getProductById('PRD-0001');
      assert.strictEqual(prd1AfterAdd.stock_qty, 100);
      console.log('  ✅ Bulk update (add mode) increments existing stock accurately');

      // 4. Atomic rollback on validation error (valid row + bad GST row -> zero changes persisted)
      await assert.rejects(
        () =>
          productService.bulkUpsertProducts({
            rows: [
              { product_id: 'PRD-0001', price: '999' },
              { name: 'Invalid Slab Item', price: '50', gst_rate: '12' },
            ],
          }),
        /GST Rate \(12%\) must be 0, 5, 18, or 40/
      );
      const prd1Unchanged = await productService.getProductById('PRD-0001');
      assert.strictEqual(prd1Unchanged.price, 18.25, 'Failed validation must not mutate valid earlier rows');
      console.log('  ✅ Validation errors reject entire batch atomically without partial writes');

      // 5. Duplicate product_id inside same file is rejected
      await assert.rejects(
        () =>
          productService.bulkUpsertProducts({
            rows: [
              { product_id: 'DUP-1', name: 'A', price: 10 },
              { product_id: 'dup-1', name: 'B', price: 20 },
            ],
          }),
        /Duplicate product_id/
      );
      console.log('  ✅ Duplicate product_id within upload is rejected');

      // 6. Controller RBAC checks (viewer denied 403, edit-only denied on create, allowed on update)
      let activePermissions = { inventory: ['view'] };
      const app = express();
      app.use(express.json());
      app.post(
        '/api/products/bulk',
        (req, _res, next) => {
          sqlite.runWithTenant({ db, isGuest: false, permissions: activePermissions }, () => {
            req.isGuest = false;
            req.permissions = activePermissions;
            next();
          });
        },
        productController.bulkUpsertProducts
      );
      app.use(errorHandler);

      const server = http.createServer(app);
      await new Promise((resolve) => server.listen(0, resolve));
      const baseUrl = `http://127.0.0.1:${server.address().port}`;

      try {
        const viewerRes = await requestJson(baseUrl, '/api/products/bulk', 'POST', {
          rows: [{ product_id: 'PRD-0001', price: 20 }],
        });
        assert.strictEqual(viewerRes.status, 403);

        activePermissions = { inventory: ['view', 'edit'] };
        const editOnlyCreateRes = await requestJson(baseUrl, '/api/products/bulk', 'POST', {
          rows: [{ name: 'Unauthorized New Item', price: 50 }],
        });
        assert.strictEqual(editOnlyCreateRes.status, 403);
        assert.match(editOnlyCreateRes.body.error, /Missing "create" permission/);

        const editOnlyUpdateRes = await requestJson(baseUrl, '/api/products/bulk', 'POST', {
          rows: [{ product_id: 'PRD-0001', price: 22.5 }],
        });
        assert.strictEqual(editOnlyUpdateRes.status, 200);
        assert.strictEqual(editOnlyUpdateRes.body.data.updated_count, 1);
        const updatedViaHttp = await productService.getProductById('PRD-0001');
        assert.strictEqual(updatedViaHttp.price, 22.5);
        console.log('  ✅ Controller enforces inventory create/edit RBAC permissions cleanly');
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
    });

    console.log('\n🎉 ALL BULK INVENTORY TESTS PASSED!\n');
  } finally {
    cleanup();
  }
}

runTests().catch((err) => {
  console.error('\n❌ TEST RUN FAILED:\n', err);
  process.exit(1);
});
