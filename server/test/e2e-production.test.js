/**
 * e2e-production.test.js — Production readiness, security hygiene, and end-to-end API test suite.
 */

'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const http = require('http');
const express = require('express');

const apiRoutes = require('../src/routes/api');
const orgService = require('../src/services/orgService');

console.log('\n======================================================');
console.log('🧪 RUNNING PRODUCTION SECURITY & E2E TEST SUITE');
console.log('======================================================\n');

const REPO_ROOT = path.resolve(__dirname, '../..');

function makeRequest(baseUrl, reqPath, method = 'GET', body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(reqPath, baseUrl);
    const payload = body ? JSON.stringify(body) : null;
    const reqHeaders = {
      ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
      ...headers,
    };

    const req = http.request(
      url,
      { method, headers: reqHeaders },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          let json = null;
          try {
            json = data ? JSON.parse(data) : null;
          } catch (_e) {
            // Non-JSON response (e.g. HTML approval page)
          }
          resolve({ status: res.statusCode, body: json, raw: data });
        });
      }
    );

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runTests() {
  // ------------------------------------------------------------------
  // 1. Security & Public Repo Hygiene Checks
  // ------------------------------------------------------------------
  const gitignore = fs.readFileSync(path.join(REPO_ROOT, '.gitignore'), 'utf8');
  const requiredIgnores = ['.env', '.env.*', '*.env.local', 'service-account.json', 'data/', 'server/data/', '*.db', '*.pem', '*.key'];
  for (const pattern of requiredIgnores) {
    assert(
      gitignore.split(/\r?\n/).some((line) => line.trim() === pattern),
      `.gitignore must include "${pattern}"`
    );
  }
  console.log('  ✅ .gitignore covers env files, keys, private data, and SQLite DBs');

  const trackedFiles = execSync('git ls-files', { cwd: REPO_ROOT, encoding: 'utf8' })
    .split(/\r?\n/)
    .filter(Boolean);
  const forbiddenTracked = trackedFiles.filter((f) =>
    /(^|\/)\.env($|\.)|service-account\.json$|credentials\.json$|\.db$|\.pem$|\.key$/i.test(f) &&
    !f.endsWith('.env.example')
  );
  assert.deepStrictEqual(forbiddenTracked, [], `Sensitive files tracked in git: ${forbiddenTracked.join(', ')}`);
  console.log('  ✅ Zero secrets, key files, or SQLite DBs are tracked in git');

  // Mount full API router on an ephemeral port
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use('/api', apiRoutes);
  app.use((err, _req, res, _next) => {
    res.status(err.statusCode || 400).json({ success: false, error: err.message });
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const baseUrl = `http://localhost:${server.address().port}`;

  try {
    // ------------------------------------------------------------------
    // 2. Public Status Endpoint Hygiene
    // ------------------------------------------------------------------
    const statusRes = await makeRequest(baseUrl, '/api/status');
    assert.strictEqual(statusRes.status, 200);
    assert.strictEqual(statusRes.body.success, true);
    const statusText = JSON.stringify(statusRes.body);
    assert(!/SUPABASE_SECRET_KEY|SMTP_PASS|PRIVATE KEY/i.test(statusText), 'Status endpoint must not leak secret names/values');
    console.log('  ✅ GET /api/status returns 200 without leaking secrets');

    // ------------------------------------------------------------------
    // 3. Invalid Token Rejected (401)
    // ------------------------------------------------------------------
    const invalidTokenRes = await makeRequest(baseUrl, '/api/products', 'GET', null, {
      Authorization: 'Bearer invalid_token_12345',
    });
    assert.strictEqual(invalidTokenRes.status, 401, `Expected 401 for invalid token, got ${invalidTokenRes.status}`);
    console.log('  ✅ Invalid bearer tokens are rejected with 401');

    // ------------------------------------------------------------------
    // 4. Email OTP Verification -> Immediate Signup -> Login -> Password Change
    // ------------------------------------------------------------------
    const ts = Date.now();
    const orgEmail = `e2e_owner_${ts}@example.com`;
    const orgPhone = `+91 9${String(ts).slice(-9)}`;
    const initialPwd = `InitPass#${ts}`;

    // Legacy approval endpoint must be removed
    const legacyApprove = await makeRequest(baseUrl, '/api/auth/approve?token=test');
    assert.strictEqual(legacyApprove.status, 404, 'Legacy /api/auth/approve must be removed (404)');

    // Signup without OTP verification must fail
    const unverifiedSignup = await makeRequest(baseUrl, '/api/auth/signup', 'POST', {
      orgName: `E2E Corp ${ts}`,
      contactName: `E2E Owner ${ts}`,
      email: orgEmail,
      phone: orgPhone,
      password: initialPwd,
      orgState: 'Delhi',
    });
    assert(unverifiedSignup.status >= 400, 'Signup without email OTP verification must be rejected');

    // Send OTP
    const sendOtpRes = await makeRequest(baseUrl, '/api/auth/send-otp', 'POST', { email: orgEmail });
    assert.strictEqual(sendOtpRes.status, 200, `Send OTP failed: ${JSON.stringify(sendOtpRes.body)}`);
    assert(sendOtpRes.body._devOtp, 'Dev mode must return _devOtp for testing');

    // Wrong OTP must fail
    const wrongOtpRes = await makeRequest(baseUrl, '/api/auth/verify-otp', 'POST', {
      email: orgEmail,
      otp: '000000',
    });
    if (sendOtpRes.body._devOtp !== '000000') {
      assert(wrongOtpRes.status >= 400, 'Wrong OTP must be rejected');
    }

    // Verify valid OTP
    const verifyOtpRes = await makeRequest(baseUrl, '/api/auth/verify-otp', 'POST', {
      email: orgEmail,
      otp: sendOtpRes.body._devOtp,
    });
    assert.strictEqual(verifyOtpRes.status, 200, `Verify OTP failed: ${JSON.stringify(verifyOtpRes.body)}`);
    assert(verifyOtpRes.body.verificationToken, 'Verify OTP must return verificationToken');

    // Complete Signup (active immediately, no approval step)
    const signupRes = await makeRequest(baseUrl, '/api/auth/signup', 'POST', {
      orgName: `E2E Corp ${ts}`,
      contactName: `E2E Owner ${ts}`,
      email: orgEmail,
      phone: orgPhone,
      password: initialPwd,
      verificationToken: verifyOtpRes.body.verificationToken,
      orgState: 'Delhi',
    });
    assert.strictEqual(signupRes.status, 201, `Signup failed: ${JSON.stringify(signupRes.body)}`);
    assert.strictEqual(signupRes.body.success, true);
    assert.strictEqual(signupRes.body.status, 'APPROVED');
    assert(signupRes.body.data?.token, 'Signup must immediately return active session token');
    const createdOrg = signupRes.body.data.org;

    const loginRes = await makeRequest(baseUrl, '/api/auth/login', 'POST', {
      userId: orgEmail,
      password: initialPwd,
    });
    assert.strictEqual(loginRes.status, 200);
    assert.strictEqual(loginRes.body.success, true);
    assert(loginRes.body.data?.token, 'Login must return token');
    const authHeaders = {
      Authorization: `Bearer ${loginRes.body.data.token}`,
      'X-Org-ID': createdOrg.orgId,
    };

    const newPwd = `SecurePass#${ts}`;
    const unauthPwdRes = await makeRequest(baseUrl, '/api/auth/change-password', 'POST', {
      userId: createdOrg.orgId,
      currentPassword: initialPwd,
      newPassword: newPwd,
      confirmPassword: newPwd,
    });
    assert.strictEqual(unauthPwdRes.status, 401, 'Unauthenticated change-password must return 401');

    const unauthOrgsRes = await makeRequest(baseUrl, '/api/auth/organizations');
    assert.strictEqual(unauthOrgsRes.status, 401, 'Unauthenticated /auth/organizations must return 401');

    const nonAdminOrgsRes = await makeRequest(baseUrl, '/api/auth/organizations', 'GET', null, authHeaders);
    assert.strictEqual(nonAdminOrgsRes.status, 403, 'Non-admin /auth/organizations must return 403');

    const meRes = await makeRequest(baseUrl, '/api/auth/me', 'GET', null, authHeaders);
    assert.strictEqual(meRes.status, 200);
    assert.strictEqual(meRes.body.data.passwordHash, undefined, '/auth/me must not expose passwordHash');
    assert.strictEqual(meRes.body.data.approvalToken, undefined, '/auth/me must not expose approvalToken');
    assert.strictEqual(meRes.body.data.currentSessionToken, undefined, '/auth/me must not expose currentSessionToken');

    const changePwdRes = await makeRequest(
      baseUrl,
      '/api/auth/change-password',
      'POST',
      {
        userId: createdOrg.orgId,
        currentPassword: initialPwd,
        newPassword: newPwd,
        confirmPassword: newPwd,
      },
      authHeaders
    );
    assert.strictEqual(changePwdRes.status, 200);
    assert.strictEqual(changePwdRes.body.success, true);

    const oldPwdLogin = await makeRequest(baseUrl, '/api/auth/login', 'POST', {
      userId: orgEmail,
      password: initialPwd,
    });
    assert(oldPwdLogin.status >= 400, 'Old password must be rejected after change');

    const newPwdLogin = await makeRequest(baseUrl, '/api/auth/login', 'POST', {
      userId: orgEmail,
      password: newPwd,
    });
    assert.strictEqual(newPwdLogin.status, 200);

    // Forgot Password flow (unknown email rejected 404, valid email OTP -> reset -> re-login)
    const unknownResetRes = await makeRequest(baseUrl, '/api/auth/forgot-password/send-otp', 'POST', {
      email: `nonexistent_${ts}@example.com`,
    });
    assert.strictEqual(unknownResetRes.status, 404, 'Unknown email reset must return 404');

    const sendResetOtpRes = await makeRequest(baseUrl, '/api/auth/forgot-password/send-otp', 'POST', {
      email: orgEmail,
    });
    assert.strictEqual(sendResetOtpRes.status, 200);
    assert(sendResetOtpRes.body._devOtp && sendResetOtpRes.body.challengeToken);

    const verifyResetOtpRes = await makeRequest(baseUrl, '/api/auth/forgot-password/verify-otp', 'POST', {
      email: orgEmail,
      otp: sendResetOtpRes.body._devOtp,
      challengeToken: sendResetOtpRes.body.challengeToken,
    });
    assert.strictEqual(verifyResetOtpRes.status, 200);
    assert(verifyResetOtpRes.body.resetToken);

    const resetPwd = `ResetPass#${ts}`;
    const resetRes = await makeRequest(baseUrl, '/api/auth/forgot-password/reset', 'POST', {
      email: orgEmail,
      newPassword: resetPwd,
      confirmPassword: resetPwd,
      resetToken: verifyResetOtpRes.body.resetToken,
    });
    assert.strictEqual(resetRes.status, 200);

    const resetLoginRes = await makeRequest(baseUrl, '/api/auth/login', 'POST', {
      userId: orgEmail,
      password: resetPwd,
    });
    assert.strictEqual(resetLoginRes.status, 200);
    const ownerHeaders = {
      Authorization: `Bearer ${resetLoginRes.body.data.token}`,
      'X-Org-ID': createdOrg.orgId,
    };
    console.log('  ✅ Email OTP -> Immediate Signup -> Login -> Change Password -> Forgot Password -> Re-login passed');

    // ------------------------------------------------------------------
    // 5. Settings Default Hygiene & Update
    // ------------------------------------------------------------------
    const initialSettings = await makeRequest(baseUrl, '/api/settings', 'GET', null, ownerHeaders);
    assert.strictEqual(initialSettings.status, 200);
    assert.strictEqual(initialSettings.body.data.org_name, '');
    assert.strictEqual(initialSettings.body.data.org_gstin, '');
    assert.strictEqual(initialSettings.body.data.org_address, '');

    const updateSettings = await makeRequest(
      baseUrl,
      '/api/settings',
      'PUT',
      {
        org_name: `E2E Corp ${ts}`,
        org_state: 'Delhi',
        org_phone: '+91 9876543210',
        org_email: orgEmail,
      },
      ownerHeaders
    );
    assert.strictEqual(updateSettings.status, 200);
    assert.strictEqual(updateSettings.body.data.org_phone, '+91 9876543210');
    console.log('  ✅ Settings defaults are clean (empty) and updates persist');

    // ------------------------------------------------------------------
    // 6. Inventory Product Creation
    // ------------------------------------------------------------------
    const prodRes = await makeRequest(
      baseUrl,
      '/api/products',
      'POST',
      {
        product_id: `PRD-${ts}`,
        name: 'Enterprise Router',
        hsn_code: '8517',
        unit: 'pcs',
        price: 1000,
        gst_rate: 18,
        stock_qty: 10,
        min_stock: 3,
      },
      ownerHeaders
    );
    assert.strictEqual(prodRes.status, 201, `Product create failed: ${JSON.stringify(prodRes.body)}`);
    const product = prodRes.body.data;
    assert.strictEqual(product.stock_qty, 10);

    // Adding an existing product_id must increment its stock instead of creating a duplicate
    const rstInit = await makeRequest(
      baseUrl,
      '/api/products',
      'POST',
      {
        product_id: `RST-${ts}`,
        name: 'Restock Test Item',
        unit: 'pcs',
        price: 50,
        gst_rate: 18,
        discount_pct: 12,
        stock_qty: 5,
        min_stock: 1,
      },
      ownerHeaders
    );
    assert.strictEqual(rstInit.status, 201);
    assert.strictEqual(rstInit.body.data.discount_pct, 12, 'Product must store default discount_pct');
    const restockRes = await makeRequest(
      baseUrl,
      '/api/products',
      'POST',
      {
        product_id: `rst-${ts}`,
        name: 'Restock Test Item Duplicate',
        price: 999,
        stock_qty: 4,
      },
      ownerHeaders
    );
    assert.strictEqual(restockRes.status, 201, `Product restock-on-duplicate failed: ${JSON.stringify(restockRes.body)}`);
    assert.strictEqual(restockRes.body.data.product_id, `RST-${ts}`, 'Must match existing product_id');
    assert.strictEqual(restockRes.body.data.stock_qty, 9, 'Must add stock_qty to existing product');
    assert.strictEqual(restockRes.body.data.name, 'Restock Test Item', 'Must preserve existing product details');

    // Auto-generated product_id when left blank
    const autoProdRes = await makeRequest(
      baseUrl,
      '/api/products',
      'POST',
      {
        name: 'Auto ID Item',
        unit: 'pcs',
        price: 250,
        gst_rate: 18,
        stock_qty: 5,
      },
      ownerHeaders
    );
    assert.strictEqual(autoProdRes.status, 201, `Auto product create failed: ${JSON.stringify(autoProdRes.body)}`);
    assert(/^PRD-\d{4,}$/.test(autoProdRes.body.data.product_id), 'Blank product_id must auto-generate PRD-XXXX');
    console.log('  ✅ Product created (explicit & auto-generated ID) and persisted in tenant SQLite DB');

    // ------------------------------------------------------------------
    // 7. Intra-State & Inter-State GST Invoices + Stock Deduction
    // ------------------------------------------------------------------
    const intraInvRes = await makeRequest(
      baseUrl,
      '/api/documents',
      'POST',
      {
        doc_type: 'INVOICE',
        customer_name: 'Delhi Client',
        place_of_supply: 'Delhi',
        items: [{ product_id: product.product_id, product_name: product.name, unit_price: 1000, gst_rate: 18, qty: 2 }],
      },
      ownerHeaders
    );
    assert.strictEqual(intraInvRes.status, 201, `Intra invoice failed: ${JSON.stringify(intraInvRes.body)}`);
    const intraInv = intraInvRes.body.data;
    assert(intraInv.cgst > 0 && intraInv.sgst > 0 && intraInv.igst === 0, 'Intra-state invoice must split GST into CGST + SGST');

    const interInvRes = await makeRequest(
      baseUrl,
      '/api/documents',
      'POST',
      {
        doc_type: 'INVOICE',
        customer_name: 'Mumbai Client',
        place_of_supply: 'Maharashtra',
        items: [{ product_id: product.product_id, product_name: product.name, unit_price: 1000, gst_rate: 18, qty: 3 }],
      },
      ownerHeaders
    );
    assert.strictEqual(interInvRes.status, 201);
    const interInv = interInvRes.body.data;
    assert(interInv.igst > 0 && interInv.cgst === 0 && interInv.sgst === 0, 'Inter-state invoice must apply IGST');

    const markPaidRes = await makeRequest(
      baseUrl,
      `/api/documents/${intraInv.doc_id}/status`,
      'PATCH',
      { status: 'PAID' },
      ownerHeaders
    );
    assert.strictEqual(markPaidRes.status, 200);
    assert.strictEqual(markPaidRes.body.data.status, 'PAID');

    // Product-wise discounting (10% on item 1, 25% on item 2)
    const discInvRes = await makeRequest(
      baseUrl,
      '/api/documents',
      'POST',
      {
        doc_type: 'INVOICE',
        customer_name: 'Discount Client',
        place_of_supply: 'Delhi',
        discount_pct: 0,
        items: [
          { product_id: product.product_id, product_name: product.name, unit_price: 1000, gst_rate: 18, qty: 1, discount_pct: 10 },
          { product_id: autoProdRes.body.data.product_id, product_name: 'Auto ID Item', unit_price: 400, gst_rate: 18, qty: 1, discount_pct: 25 },
        ],
      },
      ownerHeaders
    );
    assert.strictEqual(discInvRes.status, 201, `Product-wise discount invoice failed: ${JSON.stringify(discInvRes.body)}`);
    assert.strictEqual(discInvRes.body.data.subtotal, 1400);
    // 1000 @ 18% GST -> base 847.46 -> 10% disc on base = 84.75 -> changed base 762.71 + 18% tax 137.29 = 900.00
    // 400 @ 18% GST -> base 338.98 -> 25% disc on base = 84.75 -> changed base 254.23 + 18% tax 45.76 = 299.99
    assert.strictEqual(discInvRes.body.data.discount_amount, 169.5);
    assert.strictEqual(discInvRes.body.data.total, 1199.99);
    const fetchedDiscInv = await makeRequest(baseUrl, `/api/documents/${discInvRes.body.data.doc_id}`, 'GET', null, ownerHeaders);
    assert.strictEqual(fetchedDiscInv.status, 200);
    assert.strictEqual(fetchedDiscInv.body.data.discount_amount, 169.5);
    assert.strictEqual(fetchedDiscInv.body.data.items[0].discount_pct, 10);
    assert.strictEqual(fetchedDiscInv.body.data.items[0].discount_amount, 84.75);
    assert.strictEqual(fetchedDiscInv.body.data.items[1].discount_pct, 25);
    assert.strictEqual(fetchedDiscInv.body.data.items[1].discount_amount, 84.75);

    // Edit invoice via PUT /api/documents/:id
    const editedInvRes = await makeRequest(
      baseUrl,
      `/api/documents/${discInvRes.body.data.doc_id}`,
      'PUT',
      {
        customer_name: 'Discount Client Updated',
        place_of_supply: 'Delhi',
        items: [
          { product_id: product.product_id, product_name: product.name, hsn_code: '8517', unit_price: 1000, gst_rate: 18, qty: 2, discount_pct: 10 },
        ],
      },
      ownerHeaders
    );
    assert.strictEqual(editedInvRes.status, 200, `Edit invoice failed: ${JSON.stringify(editedInvRes.body)}`);
    assert.strictEqual(editedInvRes.body.data.customer_name, 'Discount Client Updated');
    assert.strictEqual(editedInvRes.body.data.subtotal, 2000);
    assert.strictEqual(editedInvRes.body.data.discount_amount, 169.49);
    assert.strictEqual(editedInvRes.body.data.total, 1800.01);

    // Bulk export endpoint check: GET /api/documents?type=INVOICE&includeItems=true
    const bulkRes = await makeRequest(baseUrl, '/api/documents?type=INVOICE&includeItems=true', 'GET', null, ownerHeaders);
    assert.strictEqual(bulkRes.status, 200);
    assert(Array.isArray(bulkRes.body.data) && bulkRes.body.data.length >= 1);
    const bulkEdited = bulkRes.body.data.find((d) => d.doc_id === discInvRes.body.data.doc_id);
    assert(bulkEdited && Array.isArray(bulkEdited.items) && bulkEdited.items.length === 1, 'includeItems=true must return line items');
    assert.strictEqual(bulkEdited.items[0].product_id, product.product_id);
    assert.strictEqual(bulkEdited.items[0].hsn_code, '8517');
    console.log('  ✅ Intra-state (CGST+SGST), Inter-state (IGST), product-wise discounts, edit invoice, bulk export items, and status update passed');

    // ------------------------------------------------------------------
    // 8. Estimate -> Convert to Invoice -> Low Stock Trigger
    // ------------------------------------------------------------------
    const estRes = await makeRequest(
      baseUrl,
      '/api/documents',
      'POST',
      {
        doc_type: 'ESTIMATE',
        customer_name: 'Estimate Client',
        place_of_supply: 'Delhi',
        items: [{ product_id: product.product_id, product_name: product.name, unit_price: 1000, gst_rate: 18, qty: 3 }],
      },
      ownerHeaders
    );
    assert.strictEqual(estRes.status, 201);
    const convertRes = await makeRequest(
      baseUrl,
      `/api/documents/${estRes.body.data.doc_id}/convert`,
      'POST',
      {},
      ownerHeaders
    );
    assert.strictEqual(convertRes.status, 200, `Convert failed: ${JSON.stringify(convertRes.body)}`);

    const dashRes = await makeRequest(baseUrl, '/api/dashboard', 'GET', null, ownerHeaders);
    assert.strictEqual(dashRes.status, 200);
    assert(dashRes.body.data.totalInvoiced > 0, 'Dashboard totalInvoiced must reflect invoices');
    const invoicedBeforeMemo = dashRes.body.data.totalInvoiced;
    assert(dashRes.body.data.lowStockCount >= 1, 'Dashboard lowStockCount must flag product at 2 <= 3');
    assert(
      dashRes.body.data.lowStockAlertList.some((p) => p.product_id === product.product_id),
      'lowStockAlertList must include Enterprise Router'
    );

    // Cash Memo (MEMO) deducts inventory stock but does NOT count in totalInvoiced
    const prodBeforeMemo = await makeRequest(baseUrl, `/api/products/${autoProdRes.body.data.product_id}`, 'GET', null, ownerHeaders);
    const stockBeforeMemo = prodBeforeMemo.body.data.stock_qty;
    const memoRes = await makeRequest(
      baseUrl,
      '/api/documents',
      'POST',
      {
        doc_type: 'MEMO',
        customer_name: 'Walk-in Customer',
        items: [{ product_id: autoProdRes.body.data.product_id, product_name: 'Auto ID Item', unit_price: 250, gst_rate: 18, qty: 2 }],
      },
      ownerHeaders
    );
    assert.strictEqual(memoRes.status, 201, `Cash Memo create failed: ${JSON.stringify(memoRes.body)}`);
    assert.strictEqual(memoRes.body.data.doc_type, 'MEMO');
    const prodAfterMemo = await makeRequest(baseUrl, `/api/products/${autoProdRes.body.data.product_id}`, 'GET', null, ownerHeaders);
    assert.strictEqual(prodAfterMemo.body.data.stock_qty, stockBeforeMemo - 2, 'Cash Memo must deduct inventory stock');
    const dashAfterMemo = await makeRequest(baseUrl, '/api/dashboard', 'GET', null, ownerHeaders);
    assert.strictEqual(dashAfterMemo.body.data.totalInvoiced, invoicedBeforeMemo, 'Cash Memo must not count toward totalInvoiced');
    assert(dashAfterMemo.body.data.numberOfMemos >= 1, 'Dashboard must count Cash Memos separately');

    // Unavailable / non-inventory product rejected for BOTH Invoice and Cash Memo
    const missingProdInv = await makeRequest(
      baseUrl,
      '/api/documents',
      'POST',
      {
        doc_type: 'INVOICE',
        customer_name: 'Bad Inv',
        items: [{ product_id: '', product_name: 'Ghost Product', unit_price: 100, gst_rate: 18, qty: 1 }],
      },
      ownerHeaders
    );
    assert.strictEqual(missingProdInv.status, 400, 'Invoice with non-inventory product must be rejected');

    const missingProdMemo = await makeRequest(
      baseUrl,
      '/api/documents',
      'POST',
      {
        doc_type: 'MEMO',
        customer_name: 'Walk-in Customer',
        items: [{ product_id: 'NON-EXISTENT-ID', product_name: 'Ghost Product', unit_price: 100, gst_rate: 18, qty: 1 }],
      },
      ownerHeaders
    );
    assert.strictEqual(missingProdMemo.status, 400, 'Cash Memo with non-inventory product must be rejected');

    // Analytics endpoint verification
    const analyticsRes = await makeRequest(baseUrl, '/api/analytics', 'GET', null, ownerHeaders);
    assert.strictEqual(analyticsRes.status, 200, `Analytics failed: ${JSON.stringify(analyticsRes.body)}`);
    const aData = analyticsRes.body.data;
    assert(aData.totalSales > 0, 'Analytics totalSales must be > 0');
    assert(Array.isArray(aData.topPerformers) && aData.topPerformers.length > 0, 'Analytics must include topPerformers');
    assert(Array.isArray(aData.leastPerformers) && aData.leastPerformers.length > 0, 'Analytics must include leastPerformers');
    assert.strictEqual(aData.trends.week.length, 7, 'Weekly trend must have 7 days');
    assert.strictEqual(aData.trends.month.length, 30, 'Monthly trend must have 30 days');
    assert.strictEqual(aData.trends.year.length, 12, 'Yearly trend must have 12 months');
    console.log('  ✅ Estimate conversion, Cash Memo stock deduction (excluded from totalInvoiced), unavailable-product guard, analytics, and dashboard low-stock alert passed');

    // ------------------------------------------------------------------
    // 9. RBAC Enforcement (Viewer cannot create products)
    // ------------------------------------------------------------------
    const rolesRes = await makeRequest(baseUrl, '/api/team/roles', 'GET', null, ownerHeaders);
    const viewerRole = rolesRes.body.data.find((r) => r.name === 'viewer');
    assert(viewerRole, 'Viewer role must exist');

    const memberRes = await makeRequest(
      baseUrl,
      '/api/team/members',
      'POST',
      {
        name: 'Viewer User',
        employeeId: `EMP-${ts}`,
        email: `viewer_${ts}@example.com`,
        roleId: viewerRole.roleId,
        password: `ViewerPass#${ts}`,
      },
      ownerHeaders
    );
    assert.strictEqual(memberRes.status, 201, `Add member failed: ${JSON.stringify(memberRes.body)}`);

    const viewerLogin = await makeRequest(baseUrl, '/api/auth/login', 'POST', {
      userId: `EMP-${ts}`,
      password: `ViewerPass#${ts}`,
    });
    assert.strictEqual(viewerLogin.status, 200);

    const viewerCreateProd = await makeRequest(
      baseUrl,
      '/api/products',
      'POST',
      { name: 'Blocked', price: 100, stock_qty: 1 },
      {
        Authorization: `Bearer ${viewerLogin.body.data.token}`,
        'X-Org-ID': createdOrg.orgId,
      }
    );
    assert.strictEqual(viewerCreateProd.status, 403, 'Viewer must be blocked (403) from creating products');
    console.log('  ✅ RBAC enforcement verified (viewer blocked with 403 on write)');

    // ------------------------------------------------------------------
    // 10. Unauthenticated X-Org-ID Spoofing Blocked
    // ------------------------------------------------------------------
    const spoofedRes = await makeRequest(baseUrl, '/api/products', 'GET', null, {
      'X-Org-ID': createdOrg.orgId,
    });
    assert.strictEqual(spoofedRes.status, 200);
    const spoofedProducts = spoofedRes.body.data || [];
    assert(
      !spoofedProducts.some((p) => p.product_id === product.product_id),
      'Unauthenticated request with X-Org-ID must not see tenant products'
    );
    console.log('  ✅ Unauthenticated X-Org-ID spoofing cannot access tenant data');

    // Unused authHeaders check
    assert(authHeaders.Authorization);

    console.log('\n======================================================');
    console.log('🎉 ALL PRODUCTION SECURITY & E2E TESTS PASSED!');
    console.log('======================================================\n');
  } finally {
    server.close();
  }
}

runTests().catch((err) => {
  console.error('\n❌ E2E Test Suite Failed:', err);
  process.exit(1);
});
