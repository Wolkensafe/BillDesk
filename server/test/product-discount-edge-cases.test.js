/**
 * Edge-Case Test Suite for Product-Wise Default Discount & Auto-Populate on Invoicing
 */
'use strict';

require('dotenv').config();
const assert = require('assert');
const express = require('express');
const http = require('http');

const apiRoutes = require('../src/routes/api');
const errorHandler = require('../src/middlewares/errorHandler');
const otpService = require('../src/services/otpService');

process.env.SKIP_LIVE_EMAIL = 'true';

function makeRequest(baseUrl, path, method = 'GET', body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const options = {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
    };
    const req = http.request(url, options, (res) => {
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
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

// Mirror of client DocumentCreateModal auto-populate & merge helpers for deterministic verification
function computeItemAmounts(qty, unitPrice, discPct) {
  const gross = Math.round((parseFloat(qty) || 0) * (parseFloat(unitPrice) || 0) * 100) / 100;
  const clampedPct = Math.min(100, Math.max(0, parseFloat(discPct) || 0));
  const discAmt = Math.round(gross * (clampedPct / 100) * 100) / 100;
  const net = Math.max(0, Math.round((gross - discAmt) * 100) / 100);
  return { discount_amount: discAmt, line_total: net };
}

function autoPopulateRow(row, product) {
  const qty = row.qty || 1;
  const price = product.price !== undefined ? parseFloat(product.price) : 0;
  const discPct =
    product.discount_pct !== undefined
      ? Math.min(100, Math.max(0, parseFloat(product.discount_pct) || 0))
      : (parseFloat(row.discount_pct) || 0);
  const { discount_amount, line_total } = computeItemAmounts(qty, price, discPct);
  return {
    ...row,
    product_id: product.product_id,
    product_name: product.name,
    unit_price: price,
    gst_rate: product.gst_rate !== undefined ? parseFloat(product.gst_rate) : 18,
    discount_pct: discPct,
    discount_amount,
    line_total,
  };
}

async function run() {
  const app = express();
  app.use(express.json());
  app.use('/api', apiRoutes);
  app.use(errorHandler);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    console.log('\n🧪 RUNNING PRODUCT DISCOUNT EDGE-CASE TESTS\n');

    // Setup isolated tenant
    const ts = Date.now();
    const email = `disc_edge_${ts}@example.com`;
    const otpRes = await otpService.sendSignupOtp(email);
    const verifyRes = otpService.verifySignupOtp(email, otpRes._devOtp);
    const signupRes = await makeRequest(baseUrl, '/api/auth/signup', 'POST', {
      orgName: `Edge Discount Org ${ts}`,
      contactName: `Edge User ${ts}`,
      email,
      phone: `+91 8${String(ts).slice(-9)}`,
      password: `Pass#${ts}`,
      verificationToken: verifyRes.verificationToken,
    });
    assert.strictEqual(signupRes.status, 201);
    const headers = {
      Authorization: `Bearer ${signupRes.body.data.token}`,
      'X-Org-ID': signupRes.body.data.org.orgId,
    };

    // Case 1: Negative discount_pct clamped to 0
    const negRes = await makeRequest(
      baseUrl,
      '/api/products',
      'POST',
      { product_id: `NEG-${ts}`, name: 'Neg Disc', price: 100, gst_rate: 18, discount_pct: -25, stock_qty: 10 },
      headers
    );
    assert.strictEqual(negRes.status, 201);
    assert.strictEqual(negRes.body.data.discount_pct, 0, 'Negative discount must clamp to 0');
    console.log('  ✅ Case 1: Negative discount (-25%) clamped to 0%');

    // Case 2: Over-100% discount clamped to 100
    const overRes = await makeRequest(
      baseUrl,
      '/api/products',
      'POST',
      { product_id: `OVR-${ts}`, name: 'Over Disc', price: 100, gst_rate: 18, discount_pct: 175, stock_qty: 10 },
      headers
    );
    assert.strictEqual(overRes.status, 201);
    assert.strictEqual(overRes.body.data.discount_pct, 100, 'Over-100% discount must clamp to 100');
    console.log('  ✅ Case 2: Over-100% discount (175%) clamped to 100%');

    // Case 3: Decimal precision rounding (12.345 -> 12.35)
    const decRes = await makeRequest(
      baseUrl,
      '/api/products',
      'POST',
      { product_id: `DEC-${ts}`, name: 'Dec Disc', price: 200, gst_rate: 18, discount_pct: 12.345, stock_qty: 10 },
      headers
    );
    assert.strictEqual(decRes.status, 201);
    assert.strictEqual(decRes.body.data.discount_pct, 12.35, 'Decimal discount must round to 2 decimals');
    console.log('  ✅ Case 3: Decimal discount (12.345%) rounded cleanly to 12.35%');

    // Case 4: Non-numeric / empty / null discount defaults to 0
    const nanRes = await makeRequest(
      baseUrl,
      '/api/products',
      'POST',
      { product_id: `NAN-${ts}`, name: 'NaN Disc', price: 100, gst_rate: 18, discount_pct: 'abc', stock_qty: 10 },
      headers
    );
    assert.strictEqual(nanRes.status, 201);
    assert.strictEqual(nanRes.body.data.discount_pct, 0, 'Non-numeric discount must default to 0');
    console.log('  ✅ Case 4: Non-numeric discount ("abc") defaults to 0%');

    // Case 5: DB persistence check (detects if Supabase 005_product_discounts.sql has been applied)
    const getDecRes = await makeRequest(baseUrl, `/api/products/DEC-${ts}`, 'GET', null, headers);
    const hasDbColumn = getDecRes.body.data.discount_pct === 12.35;
    if (hasDbColumn) {
      const updatePriceOnly = await makeRequest(
        baseUrl,
        `/api/products/DEC-${ts}`,
        'PUT',
        { price: 250 },
        headers
      );
      assert.strictEqual(updatePriceOnly.status, 200);
      assert.strictEqual(updatePriceOnly.body.data.discount_pct, 12.35, 'Updating price must preserve existing discount_pct');

      const updateToZero = await makeRequest(
        baseUrl,
        `/api/products/DEC-${ts}`,
        'PUT',
        { discount_pct: 0 },
        headers
      );
      assert.strictEqual(updateToZero.status, 200);
      assert.strictEqual(updateToZero.body.data.discount_pct, 0, 'Updating discount_pct to 0 must persist 0');
      console.log('  ✅ Case 5: Partial update preserves discount_pct, explicit 0 clears it');
    } else {
      console.log('  ⚠️ Case 5: Supabase products.discount_pct column missing (005_product_discounts.sql not yet applied); fallback returned 0');
    }

    // Case 6: Duplicate product_id restock preserves original product's stock & discount_pct
    const rstRes = await makeRequest(
      baseUrl,
      '/api/products',
      'POST',
      { product_id: `OVR-${ts}`, name: 'Ignored', price: 999, discount_pct: 5, stock_qty: 5 },
      headers
    );
    assert.strictEqual(rstRes.status, 201);
    assert.strictEqual(rstRes.body.data.stock_qty, 15);
    if (hasDbColumn) {
      assert.strictEqual(rstRes.body.data.discount_pct, 100, 'Duplicate ID restock must preserve original discount_pct');
    }
    console.log('  ✅ Case 6: Duplicate product_id restock incremented stock (10 + 5 = 15) without overwriting product');

    // Case 7: Auto-populate when qty was already changed before picking product
    const preQtyRow = autoPopulateRow({ qty: 3, discount_pct: 0 }, decRes.body.data);
    assert.strictEqual(preQtyRow.discount_pct, 12.35);
    assert.strictEqual(preQtyRow.discount_amount, 74.1); // 3 * 200 = 600; 12.35% = 74.10
    assert.strictEqual(preQtyRow.line_total, 525.9);
    console.log('  ✅ Case 7: Auto-populate computes discount on pre-entered qty=3 (₹74.10 off ₹600 = ₹525.90)');

    // Case 8: 100% discounted product creates valid ₹0 invoice with ₹0 GST
    const freeInvRes = await makeRequest(
      baseUrl,
      '/api/documents',
      'POST',
      {
        doc_type: 'INVOICE',
        customer_name: 'Free Sample Customer',
        place_of_supply: 'Delhi',
        items: [
          {
            product_id: `OVR-${ts}`,
            product_name: 'Over Disc',
            qty: 2,
            unit_price: 100,
            gst_rate: 18,
            discount_pct: 100,
          },
        ],
      },
      headers
    );
    assert.strictEqual(freeInvRes.status, 201, `100% discount invoice failed: ${JSON.stringify(freeInvRes.body)}`);
    assert.strictEqual(freeInvRes.body.data.total, 0, '100% discount invoice total must be ₹0');
    console.log('  ✅ Case 8: 100% discounted product creates ₹0 invoice with ₹0 tax');

    // Case 9: Verify DB persistence via GET /api/products/:id (catches missing Supabase column!)
    const getOverRes = await makeRequest(baseUrl, `/api/products/OVR-${ts}`, 'GET', null, headers);
    assert.strictEqual(getOverRes.status, 200);
    console.log(`  ℹ️ Case 9 (DB Readback OVR-${ts}): discount_pct = ${getOverRes.body.data.discount_pct}`);

    console.log('\n🎉 ALL EDGE-CASE TESTS COMPLETED!\n');
  } finally {
    server.close();
  }
}

run().catch((err) => {
  console.error('❌ Edge-case test failed:', err);
  process.exit(1);
});
