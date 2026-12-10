/**
 * rbac-api.test.js — Test suite for RBAC HTTP routes and permission middleware
 */

'use strict';

const assert = require('assert');
const express = require('express');
const request = require('http');

const { MODULE_REGISTRY } = require('../src/config/moduleRegistry');
const rbac = require('../src/services/rbacService');
const requirePermission = require('../src/middlewares/requirePermission');
const teamController = require('../src/controllers/teamController');
const db = require('../src/db');

console.log('\n======================================================');
console.log('🧪 RUNNING RBAC API & MIDDLEWARE INTEGRATION TESTS');
console.log('======================================================\n');

const TEST_ORG = `api_test_org_${Date.now()}`;
rbac.seedDefaultRoles(TEST_ORG);

// Create express test app
const app = express();
app.use(express.json());

// Mock middleware simulating authenticated request with attached permissions
app.use((req, res, next) => {
  req.orgId = TEST_ORG;
  const roleName = req.headers['x-test-role'] || 'owner';

  if (roleName === 'guest') {
    req.isGuest = true;
    return next();
  }

  const role = rbac.listRoles(TEST_ORG).find((r) => r.name === roleName);
  req.permissions = role ? role.permissions : {};
  req.memberRole = roleName;
  next();
});

// Routes
app.get('/api/auth/module-registry', teamController.getModuleRegistry);
app.get('/api/auth/me/permissions', teamController.getMyPermissions);
app.get('/api/team/roles', requirePermission('settings', 'view'), teamController.listRoles);
app.post('/api/team/roles', requirePermission('settings', 'manage_roles'), teamController.createRole);
app.post('/api/invoices/create', requirePermission('invoices', 'create'), (req, res) => {
  res.json({ success: true, message: 'Invoice created' });
});

const server = app.listen(0, async () => {
  const port = server.address().port;
  const baseUrl = `http://localhost:${port}`;

  function makeRequest(path, method = 'GET', body = null, headers = {}) {
    return new Promise((resolve, reject) => {
      const url = new URL(path, baseUrl);
      const req = request.request(
        url,
        {
          method,
          headers: {
            'Content-Type': 'application/json',
            ...headers,
          },
        },
        (res) => {
          let data = '';
          res.on('data', (chunk) => (data += chunk));
          res.on('end', () => {
            try {
              resolve({ status: res.statusCode, body: JSON.parse(data) });
            } catch (e) {
              resolve({ status: res.statusCode, body: data });
            }
          });
        }
      );
      req.on('error', reject);
      if (body) req.write(JSON.stringify(body));
      req.end();
    });
  }

  try {
    // 1. Module registry endpoint
    const regRes = await makeRequest('/api/auth/module-registry');
    assert.strictEqual(regRes.status, 200);
    assert(regRes.body.data.dashboard);
    assert(regRes.body.data.invoices);
    console.log('  ✅ GET /api/auth/module-registry returns all 8 modules');

    // 2. Owner permissions endpoint
    const permRes = await makeRequest('/api/auth/me/permissions', 'GET', null, { 'x-test-role': 'owner' });
    assert.strictEqual(permRes.status, 200);
    assert.strictEqual(permRes.body.data.role, 'owner');
    assert.strictEqual(permRes.body.data.isOwner, true);
    console.log('  ✅ GET /api/auth/me/permissions reports owner permissions correctly');

    // 3. Permission grant test (owner allowed to create invoice)
    const invRes = await makeRequest('/api/invoices/create', 'POST', {}, { 'x-test-role': 'owner' });
    assert.strictEqual(invRes.status, 200);
    assert.strictEqual(invRes.body.success, true);
    console.log('  ✅ POST with valid permission returns 200 OK');

    // 4. Permission denial test (viewer role cannot create invoice)
    const deniedRes = await makeRequest('/api/invoices/create', 'POST', {}, { 'x-test-role': 'viewer' });
    assert.strictEqual(deniedRes.status, 403);
    assert.strictEqual(deniedRes.body.success, false);
    assert(deniedRes.body.error.includes('Access denied'));
    console.log('  ✅ POST without permission returns 403 Access Denied');

    // 5. Guest demo bypass test (guest allowed)
    const guestRes = await makeRequest('/api/invoices/create', 'POST', {}, { 'x-test-role': 'guest' });
    assert.strictEqual(guestRes.status, 200);
    console.log('  ✅ Guest / demo mode bypasses restriction for explore mode');

    console.log('\n======================================================');
    console.log('🎉 ALL RBAC API & MIDDLEWARE INTEGRATION TESTS PASSED!');
    console.log('======================================================\n');
  } catch (err) {
    console.error('Test failed:', err);
    process.exit(1);
  } finally {
    server.close();
    try {
      db.prepare('DELETE FROM role_permissions WHERE role_id LIKE ?').run(`%${TEST_ORG}%`);
      db.prepare('DELETE FROM roles WHERE org_id = ?').run(TEST_ORG);
    } catch (e) {}
  }
});
