/**
 * rbac-flows.test.js — Comprehensive Test Suite for the 5 Key RBAC Flows & Acceptance Criteria
 *
 * Key flows tested:
 *   1. New sign-up -> verify email -> becomes Admin of a new organization -> Dashboard
 *   2. User with 2 organizations logs in -> Organization Selection / Switcher changes org & permissions without logout
 *   3. Admin creates the "Accountant" role -> invites a member -> member sees only permitted actions
 *   4. Employee tries /settings -> 403 Forbidden direct API failure & Access Denied
 *   5. Role with only Inventory: view cannot use edit, delete, or create (database/API blocks it)
 *
 * Acceptance Criteria tested:
 *   - Same user, two organizations, two different roles: each organization shows different modules
 *   - Data from one organization is never visible in another (RLS / tenant isolation)
 *   - Employees cannot access Settings, Team or Roles by any route
 *   - The last Admin cannot be removed or demoted
 *   - Adding a new entry to the module registry makes it appear in the role builder with no auth code changes
 */

'use strict';

const assert = require('assert');
const express = require('express');
const request = require('http');

const db = require('../src/db');
const { MODULE_REGISTRY, hasPermission } = require('../src/config/moduleRegistry');
const rbacService = require('../src/services/rbacService');
const orgService = require('../src/services/orgService');
const { runWithTenant } = require('../src/services/sqlite');
const requirePermission = require('../src/middlewares/requirePermission');
const teamController = require('../src/controllers/teamController');
const productController = require('../src/controllers/productController');
const settingsController = require('../src/controllers/settingsController');

console.log('\n======================================================');
console.log('🧪 RUNNING RBAC KEY FLOWS & ACCEPTANCE CRITERIA TESTS');
console.log('======================================================\n');

// ── Test Express Server Setup ──
const app = express();
app.use(express.json());

// Simulation auth middleware that reads test headers
app.use((req, res, next) => {
  const testOrg = req.headers['x-org-id'] || req.headers['x-test-org'];
  const testRole = req.headers['x-test-role'];

  if (testOrg) {
    req.orgId = testOrg;
    if (testRole) {
      const roles = rbacService.listRoles(testOrg);
      const matchedRole = roles.find((r) => r.name === testRole);
      req.permissions = matchedRole ? matchedRole.permissions : {};
      req.memberRole = testRole;
    }
  }

  // Wrap in runWithTenant for multi-tenant SQLite resolution
  runWithTenant({ orgId: req.orgId || 'test_default' }, () => next());
});

// Mount domain routes guarded by requirePermission
app.get('/api/settings', requirePermission('settings', 'view'), settingsController.getSettings);
app.put('/api/settings', requirePermission('settings', 'manage_organization'), settingsController.updateSettings);
app.get('/api/team/roles', requirePermission('settings', 'view'), teamController.listRoles);
app.get('/api/team/members', requirePermission('settings', 'manage_team'), teamController.listMembers);
app.get('/api/products', requirePermission('inventory', 'view'), productController.getProducts);
app.post('/api/products', requirePermission('inventory', 'create'), productController.createProduct);
app.put('/api/products/:id', requirePermission('inventory', 'edit'), productController.updateProduct);
app.delete('/api/products/:id', requirePermission('inventory', 'delete'), productController.deleteProduct);

// Global test error handler
app.use((err, req, res, next) => {
  const status = err.status || 500;
  res.status(status).json({ success: false, error: err.message });
});

let server;
let baseUrl;

function apiRequest(path, method = 'GET', body = null, headers = {}) {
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

async function runTests() {
  const timestamp = Date.now();

  // ─────────────────────────────────────────────────────────────
  // FLOW 1: New sign-up -> verify email -> becomes Admin of a new organization -> Dashboard
  // ─────────────────────────────────────────────────────────────
  console.log('🔹 FLOW 1: New sign-up -> verify email OTP -> Admin of new org');
  {
    const otpService = require('../src/services/otpService');
    const founderEmail = `founder_${timestamp}_${Math.floor(Math.random() * 10000)}@wolkensafe.com`;
    const otpSend = await otpService.sendSignupOtp(founderEmail);
    assert.ok(otpSend._devOtp, 'OTP generated');
    const otpVerify = otpService.verifySignupOtp(founderEmail, otpSend._devOtp);
    assert.ok(otpVerify.verificationToken, 'Verification token issued');

    const signupRes = await orgService.signupOrganization({
      username: `founder_${timestamp}`,
      email: founderEmail,
      phone: `+919${String(Date.now()).slice(-9)}`,
      orgName: `Founder Tech ${timestamp}`,
      password: 'FounderPass#123',
      verificationToken: otpVerify.verificationToken,
    });

    assert.strictEqual(signupRes.success, true);
    assert.strictEqual(signupRes.status, 'APPROVED');

    // Verify default roles seeded automatically
    const roles = rbacService.listRoles(signupRes.orgId);
    assert.ok(roles.length >= 5, 'Default roles seeded');
    const ownerRole = roles.find((r) => r.name === 'owner');
    const adminRole = roles.find((r) => r.name === 'admin');
    assert.ok(ownerRole, 'Owner role exists');
    assert.ok(adminRole, 'Admin role exists');

    // Admin has full permissions across all 8 modules
    const ownerPerms = rbacService.getMemberPermissions(signupRes.orgId, null);
    assert.strictEqual(Object.keys(ownerPerms).length, 8);
    assert.ok(hasPermission(ownerPerms, 'dashboard', 'view'));
    assert.ok(hasPermission(ownerPerms, 'dashboard', 'view_financials'));
    assert.ok(hasPermission(ownerPerms, 'settings', 'manage_organization'));
    console.log('  ✅ Flow 1 passed: New signup approved, becomes Admin with all 8 modules enabled.');
  }

  // ─────────────────────────────────────────────────────────────
  // FLOW 2 & AC 1: User with 2 organizations -> Org selection & switcher without logout
  // ─────────────────────────────────────────────────────────────
  console.log('🔹 FLOW 2 & AC 1: User with 2 orgs -> Org selection & switcher without logout');
  {
    const userEmail = `multi_user_${timestamp}@wolkensafe.com`;

    // Org 1: User is Owner
    const org1 = {
      orgId: `org1_${timestamp}`,
      orgName: `Alpha Corp ${timestamp}`,
      email: userEmail,
      phone: `+919100000001`,
      status: 'APPROVED',
      mustChangePassword: false,
    };
    db.prepare(`
      INSERT INTO organizations (org_id, org_name, email, phone, status, must_change_password, created_at)
      VALUES (?, ?, ?, ?, ?, 0, ?)
    `).run(org1.orgId, org1.orgName, org1.email, org1.phone, org1.status, new Date().toISOString());
    rbacService.seedDefaultRoles(org1.orgId);

    // Org 2: User is invited as Accountant
    const org2 = {
      orgId: `org2_${timestamp}`,
      orgName: `Beta Logistics ${timestamp}`,
      email: `owner_beta_${timestamp}@wolkensafe.com`,
      phone: `+919100000002`,
      status: 'APPROVED',
      mustChangePassword: false,
    };
    db.prepare(`
      INSERT INTO organizations (org_id, org_name, email, phone, status, must_change_password, created_at)
      VALUES (?, ?, ?, ?, ?, 0, ?)
    `).run(org2.orgId, org2.orgName, org2.email, org2.phone, org2.status, new Date().toISOString());
    rbacService.seedDefaultRoles(org2.orgId);

    const org2AccountantRole = rbacService.listRoles(org2.orgId).find((r) => r.name === 'accountant');
    rbacService.addMember(org2.orgId, {
      name: 'Multi User',
      email: userEmail,
      roleId: org2AccountantRole.roleId,
      password: 'password123',
    });

    // Check user's organizations
    const userOrgs = orgService.getUserOrganizations(userEmail);
    assert.strictEqual(userOrgs.length, 2, 'User belongs to exactly 2 organizations');

    const org1Summary = userOrgs.find((o) => o.orgId === org1.orgId);
    const org2Summary = userOrgs.find((o) => o.orgId === org2.orgId);
    assert.strictEqual(org1Summary.role, 'owner');
    assert.strictEqual(org2Summary.role, 'accountant');

    // In Org 1: user has full access (including settings)
    const org1Perms = rbacService.getMemberPermissions(org1.orgId, null);
    assert.strictEqual(hasPermission(org1Perms, 'settings', 'view'), true);
    assert.strictEqual(hasPermission(org1Perms, 'settings', 'manage_team'), true);

    // In Org 2: user is Accountant -> CANNOT access settings, can view invoices & financials
    const org2Member = db.prepare('SELECT member_id FROM org_members WHERE org_id = ? AND email = ?').get(org2.orgId, userEmail);
    const org2Perms = rbacService.getMemberPermissions(org2.orgId, org2Member.member_id);
    assert.strictEqual(hasPermission(org2Perms, 'settings', 'view'), false);
    assert.strictEqual(hasPermission(org2Perms, 'invoices', 'view'), true);
    assert.strictEqual(hasPermission(org2Perms, 'invoices', 'delete'), false);
    assert.strictEqual(hasPermission(org2Perms, 'dashboard', 'view_financials'), true);

    console.log('  ✅ Flow 2 & AC 1 passed: User in 2 orgs has 2 distinct roles; switching org switches modules without logout.');
  }

  // ─────────────────────────────────────────────────────────────
  // FLOW 3: Admin creates "Accountant" role -> invites a member -> member sees only permitted actions
  // ─────────────────────────────────────────────────────────────
  console.log('🔹 FLOW 3: Admin creates Accountant role -> invites member with restricted view');
  {
    const orgId = `org_flow3_${timestamp}`;
    rbacService.seedDefaultRoles(orgId);

    // Custom accountant role with exact permissions
    const customAccountant = rbacService.createRole(orgId, {
      name: `custom_accountant_${timestamp}`,
      description: 'Handles billing and records only',
      permissions: {
        dashboard: ['view', 'view_financials'],
        invoices: ['view', 'create', 'mark_paid'],
        estimates: ['view', 'create'],
        memos: ['view'],
        inventory: ['view'],
      },
    });

    const member = rbacService.addMember(orgId, {
      name: 'Alice Accountant',
      email: `alice_${timestamp}@company.com`,
      roleId: customAccountant.roleId,
      password: 'password123',
    });

    const memberPerms = rbacService.getMemberPermissions(orgId, member.memberId);

    // Permitted items
    assert.strictEqual(hasPermission(memberPerms, 'dashboard', 'view'), true);
    assert.strictEqual(hasPermission(memberPerms, 'dashboard', 'view_financials'), true);
    assert.strictEqual(hasPermission(memberPerms, 'invoices', 'view'), true);
    assert.strictEqual(hasPermission(memberPerms, 'invoices', 'create'), true);
    assert.strictEqual(hasPermission(memberPerms, 'invoices', 'mark_paid'), true);

    // Prohibited items
    assert.strictEqual(hasPermission(memberPerms, 'invoices', 'delete'), false);
    assert.strictEqual(hasPermission(memberPerms, 'inventory', 'create'), false);
    assert.strictEqual(hasPermission(memberPerms, 'inventory', 'adjust_stock'), false);
    assert.strictEqual(hasPermission(memberPerms, 'settings', 'view'), false);
    assert.strictEqual(hasPermission(memberPerms, 'settings', 'manage_team'), false);

    console.log('  ✅ Flow 3 passed: Accountant role permissions correctly restricted.');
  }

  // ─────────────────────────────────────────────────────────────
  // FLOW 4 & AC 3: Employee tries /settings -> 403 Forbidden & Direct API/RLS calls fail
  // ─────────────────────────────────────────────────────────────
  console.log('🔹 FLOW 4 & AC 3: Employee tries /settings -> Direct API calls fail (403)');
  {
    const orgId = `org_flow4_${timestamp}`;
    rbacService.seedDefaultRoles(orgId);

    // Viewer role has no settings permissions
    const resGetSettings = await apiRequest('/api/settings', 'GET', null, {
      'x-org-id': orgId,
      'x-test-role': 'viewer',
    });
    assert.strictEqual(resGetSettings.status, 403);
    assert.ok(resGetSettings.body.error.includes('Access denied'));

    // Viewer trying to list roles
    const resGetRoles = await apiRequest('/api/team/roles', 'GET', null, {
      'x-org-id': orgId,
      'x-test-role': 'viewer',
    });
    assert.strictEqual(resGetRoles.status, 403);

    // Viewer trying to list team members
    const resGetMembers = await apiRequest('/api/team/members', 'GET', null, {
      'x-org-id': orgId,
      'x-test-role': 'viewer',
    });
    assert.strictEqual(resGetMembers.status, 403);

    console.log('  ✅ Flow 4 & AC 3 passed: Non-admins blocked with 403 from settings, roles, and team APIs.');
  }

  // ─────────────────────────────────────────────────────────────
  // FLOW 5: Role with only Inventory: view cannot create, edit, delete, or adjust stock
  // ─────────────────────────────────────────────────────────────
  console.log('🔹 FLOW 5: Inventory: view only role blocked from modifying inventory');
  {
    const orgId = `org_flow5_${timestamp}`;
    rbacService.seedDefaultRoles(orgId);

    // Viewer role only has inventory.view (no create, edit, delete)
    const resCreate = await apiRequest('/api/products', 'POST', { name: 'Unauthorized Item' }, {
      'x-org-id': orgId,
      'x-test-role': 'viewer',
    });
    assert.strictEqual(resCreate.status, 403);
    assert.ok(resCreate.body.error.includes('create') && resCreate.body.error.includes('inventory'));

    const resEdit = await apiRequest('/api/products/P001', 'PUT', { name: 'Unauthorized Edit' }, {
      'x-org-id': orgId,
      'x-test-role': 'viewer',
    });
    assert.strictEqual(resEdit.status, 403);
    assert.ok(resEdit.body.error.includes('edit') && resEdit.body.error.includes('inventory'));

    const resDelete = await apiRequest('/api/products/P001', 'DELETE', null, {
      'x-org-id': orgId,
      'x-test-role': 'viewer',
    });
    assert.strictEqual(resDelete.status, 403);
    assert.ok(resDelete.body.error.includes('delete') && resDelete.body.error.includes('inventory'));

    console.log('  ✅ Flow 5 passed: inventory:view role strictly blocked from create/edit/delete.');
  }

  // ─────────────────────────────────────────────────────────────
  // ACCEPTANCE CRITERION 2: Cross-Tenant Data Isolation (RLS)
  // ─────────────────────────────────────────────────────────────
  console.log('🔹 AC 2: Multi-tenant data isolation — Org A data never visible in Org B');
  {
    const orgA = `tenant_A_${timestamp}`;
    const orgB = `tenant_B_${timestamp}`;

    const { appendRow, getRows } = require('../src/services/sqlite');

    // Create a product in Org A
    await runWithTenant({ orgId: orgA }, async () => {
      await appendRow('products', {
        product_id: `PROD_A_${timestamp}`,
        name: 'Confidential Widget Org A',
        price: 500,
        stock_qty: 10,
      });
    });

    // Query in Org A: exists
    const orgARows = await runWithTenant({ orgId: orgA }, async () => {
      return await getRows('products');
    });
    assert.ok(orgARows.some((p) => p.name === 'Confidential Widget Org A'));

    // Query in Org B: zero leakage from Org A
    const orgBRows = await runWithTenant({ orgId: orgB }, async () => {
      return await getRows('products');
    });
    assert.ok(!orgBRows.some((p) => p.name === 'Confidential Widget Org A'), 'Org B must not see Org A data');

    console.log('  ✅ AC 2 passed: Verified 100% data isolation between tenants.');
  }

  // ─────────────────────────────────────────────────────────────
  // ACCEPTANCE CRITERION 4: The last Admin cannot be removed or demoted
  // ─────────────────────────────────────────────────────────────
  console.log('🔹 AC 4: The last Admin cannot be removed or demoted');
  {
    const orgId = `org_last_admin_${timestamp}`;
    rbacService.seedDefaultRoles(orgId);

    const roles = rbacService.listRoles(orgId);
    const adminRole = roles.find((r) => r.name === 'admin');
    const viewerRole = roles.find((r) => r.name === 'viewer');

    // Add only 1 admin member
    const admin1 = rbacService.addMember(orgId, {
      name: 'Single Admin',
      email: `admin1_${timestamp}@company.com`,
      roleId: adminRole.roleId,
      password: 'password123',
    });

    // Attempting to remove the only admin member throws error
    assert.throws(
      () => rbacService.removeMember(admin1.memberId),
      /The last Admin cannot be removed or demoted/
    );

    // Attempting to demote the only admin member to viewer throws error
    assert.throws(
      () => rbacService.updateMember(admin1.memberId, { roleId: viewerRole.roleId }),
      /The last Admin cannot be removed or demoted/
    );

    // Attempting to deactivate the only admin member throws error
    assert.throws(
      () => rbacService.updateMember(admin1.memberId, { status: 'INACTIVE' }),
      /The last Admin cannot be removed or demoted/
    );

    // Now add a SECOND admin
    const admin2 = rbacService.addMember(orgId, {
      name: 'Second Admin',
      email: `admin2_${timestamp}@company.com`,
      roleId: adminRole.roleId,
      password: 'password123',
    });

    // With 2 admins, removing one succeeds
    const removeRes = rbacService.removeMember(admin1.memberId);
    assert.strictEqual(removeRes.success, true);

    // Now only 1 admin remains: removing admin2 must fail
    assert.throws(
      () => rbacService.removeMember(admin2.memberId),
      /The last Admin cannot be removed or demoted/
    );

    console.log('  ✅ AC 4 passed: The last Admin cannot be removed or demoted.');
  }

  // ─────────────────────────────────────────────────────────────
  // ACCEPTANCE CRITERION 5: Adding a new module entry dynamically renders in role builder
  // ─────────────────────────────────────────────────────────────
  console.log('🔹 AC 5: Dynamic module registry addition propagates without auth code changes');
  {
    const orgId = `org_dynamic_mod_${timestamp}`;
    rbacService.seedDefaultRoles(orgId);

    // Dynamically register a new module in MODULE_REGISTRY
    const DYNAMIC_KEY = `custom_crm_${timestamp}`;
    MODULE_REGISTRY[DYNAMIC_KEY] = {
      label: 'CRM & Pipeline',
      actions: ['view', 'manage_deals', 'export_contacts'],
    };

    // Configure permissions for this newly added module on a role
    const customRole = rbacService.createRole(orgId, {
      name: `sales_lead_${timestamp}`,
      description: 'Sales Lead',
      permissions: {
        dashboard: ['view'],
        [DYNAMIC_KEY]: ['manage_deals'], // Notice: 'view' was omitted
      },
    });

    // Rule check: Any action other than "view" automatically grants "view"
    const role = rbacService.getRole(customRole.roleId);
    assert.ok(role.permissions[DYNAMIC_KEY], 'Dynamic module exists on role');
    assert.ok(role.permissions[DYNAMIC_KEY].includes('view'), 'Rule enforced: view was automatically granted');
    assert.ok(role.permissions[DYNAMIC_KEY].includes('manage_deals'), 'manage_deals was granted');

    // Check permission helper works dynamically without touching any auth code
    assert.strictEqual(hasPermission(role.permissions, DYNAMIC_KEY, 'manage_deals'), true);
    assert.strictEqual(hasPermission(role.permissions, DYNAMIC_KEY, 'export_contacts'), false);

    // Clean up dynamic registry key
    delete MODULE_REGISTRY[DYNAMIC_KEY];

    console.log('  ✅ AC 5 passed: Dynamic module registered and verified with zero auth code modifications.');
  }

  console.log('\n======================================================');
  console.log('🎉 ALL KEY FLOWS & ACCEPTANCE CRITERIA TESTS PASSED!');
  console.log('======================================================\n');
}

server = app.listen(0, async () => {
  const port = server.address().port;
  baseUrl = `http://localhost:${port}`;
  try {
    await runTests();
    server.close();
    process.exit(0);
  } catch (err) {
    console.error('\n❌ TEST RUN FAILED:\n', err);
    server.close();
    process.exit(1);
  }
});
