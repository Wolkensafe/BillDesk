/**
 * rbac.test.js — Test suite for RBAC and Module Registry
 */

'use strict';

const assert = require('assert');
const { MODULE_REGISTRY, DEFAULT_ROLES, isValidAction } = require('../src/config/moduleRegistry');
const rbac = require('../src/services/rbacService');
const db = require('../src/db');

console.log('\n======================================================');
console.log('🧪 RUNNING RBAC & MODULE REGISTRY TESTS');
console.log('======================================================\n');

const TEST_ORG = `test_org_${Date.now()}`;

(async () => {
try {
  // 1. Verify module registry structure
  const expectedModules = ['dashboard', 'invoices', 'estimates', 'memos', 'inventory', 'analytics', 'settings'];
  for (const m of expectedModules) {
    assert(MODULE_REGISTRY[m], `Missing module in registry: ${m}`);
    assert(MODULE_REGISTRY[m].actions.includes('view'), `Module ${m} must include 'view' action`);
  }
  console.log(`  ✅ Module registry defines all ${expectedModules.length} required modules with valid actions`);

  // 2. Test seeding default roles
  const seeded = rbac.seedDefaultRoles(TEST_ORG);
  assert(seeded.length >= 5, 'Should seed at least 5 default roles');
  console.log('  ✅ Default roles (owner, admin, manager, accountant, viewer) seeded successfully');

  // 3. Test owner role has full permissions
  const roles = rbac.listRoles(TEST_ORG);
  const owner = roles.find((r) => r.name === 'owner');
  assert(owner, 'Owner role must exist');
  assert(owner.permissions.dashboard.includes('view_financials'));
  assert(owner.permissions.invoices.includes('delete'));
  assert(owner.permissions.settings.includes('manage_roles'));
  console.log('  ✅ Owner role has full permissions across all modules');

  // 4. Test "any action other than 'view' requires 'view' on that module" rule
  // When setting custom role permissions without 'view', 'view' should be automatically enforced
  const customRole = rbac.createRole(TEST_ORG, {
    name: 'custom_clerk',
    description: 'Custom clerk',
    permissions: {
      invoices: ['create'], // does not explicitly specify 'view'
    },
  });
  assert(customRole.permissions.invoices.includes('view'), "Setting 'create' must automatically ensure 'view' permission");
  assert(customRole.permissions.invoices.includes('create'));
  console.log("  ✅ Rule enforced: any action other than 'view' requires 'view' on that module");

  // 5. Test team member creation with unique Employee ID
  const testEmpId = `EMP_${Date.now()}`;
  const member = rbac.addMember(TEST_ORG, {
    name: 'John Doe',
    employeeId: testEmpId,
    email: `john_${Date.now()}@example.com`,
    roleId: customRole.roleId,
    password: 'securePassword123',
  });
  assert.strictEqual(member.name, 'John Doe');
  assert.strictEqual(member.employeeId, testEmpId);
  assert.strictEqual(member.roleName, 'custom_clerk');

  // Verify unique Employee ID rule: duplicate in same org is rejected
  assert.throws(() => {
    rbac.addMember(TEST_ORG, {
      name: 'Duplicate Imposter',
      employeeId: testEmpId,
      roleId: customRole.roleId,
    });
  }, new RegExp(`Employee ID "${testEmpId}" already exists in this organization`));
  console.log('  ✅ Admin creates unique Employee ID and duplicate IDs within org are rejected');

  const memberPerms = rbac.getMemberPermissions(TEST_ORG, member.memberId);
  assert(memberPerms.invoices.includes('view'));
  assert(memberPerms.invoices.includes('create'));
  assert(!memberPerms.invoices.includes('delete'));
  console.log('  ✅ Team member inherits role permissions accurately');

  // 6. Test team member login via Employee ID
  const loginByEmpId = rbac.loginMember(testEmpId, 'securePassword123');
  assert(loginByEmpId, 'Team member should authenticate using Employee ID');
  assert.strictEqual(loginByEmpId.member.employeeId, testEmpId);
  assert.strictEqual(loginByEmpId.member.memberId, member.memberId);

  // Also verify login via email still works if provided
  const loginByEmail = rbac.loginMember(member.email, 'securePassword123');
  assert(loginByEmail, 'Team member should also be able to authenticate by email');
  assert.strictEqual(loginByEmail.member.email, member.email);
  console.log('  ✅ Team member authentication succeeds via Employee ID');

  // 7. Test deleting a team member & manager delete permission
  const deletedRes = rbac.removeMember(member.memberId);
  assert.strictEqual(deletedRes.success, true);
  assert.strictEqual(rbac.getMember(member.memberId), null, 'Deleted team member should no longer exist');
  console.log('  ✅ Admin can delete a team member successfully');

  // Verify Manager role now includes delete action
  const managerRole = roles.find((r) => r.name === 'manager');
  assert.ok(managerRole.permissions.invoices.includes('delete'), 'Manager role includes invoice delete');
  assert.ok(managerRole.permissions.inventory.includes('delete'), 'Manager role includes inventory delete');
  console.log('  ✅ Manager role permits delete actions on invoices and inventory');

  // Verify admin team member can be deleted when org owner exists
  db.prepare(`
    INSERT OR REPLACE INTO organizations (org_id, org_name, email, status, created_at)
    VALUES (?, 'Test Delete Org', 'testowner@example.com', 'APPROVED', ?)
  `).run(TEST_ORG, new Date().toISOString());

  const adminRole = roles.find((r) => r.name === 'admin');
  const adminMember = rbac.addMember(TEST_ORG, {
    name: 'Sub Admin',
    employeeId: `ADM_${Date.now()}`,
    email: `subadmin_${Date.now()}@example.com`,
    roleId: adminRole.roleId,
    password: 'password123',
  });
  const deleteAdminRes = rbac.removeMember(adminMember.memberId);
  assert.strictEqual(deleteAdminRes.success, true);
  assert.strictEqual(rbac.getMember(adminMember.memberId), null);
  console.log('  ✅ Admin team member can be removed when organization owner exists');

  // 8. Test team member password change & subsequent login
  const newEmpId = `EMP_PWD_${Date.now()}`;
  const pwdMember = rbac.addMember(TEST_ORG, {
    name: 'Password Tester',
    employeeId: newEmpId,
    roleId: customRole.roleId,
    password: 'member123',
  });
  assert.strictEqual(pwdMember.mustChangePassword, true);

  const orgService = require('../src/services/orgService');
  const changeRes = await orgService.changePassword({
    userId: newEmpId,
    currentPassword: 'member123',
    newPassword: 'BrandNewSecurePassword123!',
    confirmPassword: 'BrandNewSecurePassword123!',
  });
  assert.strictEqual(changeRes.success, true);
  assert.strictEqual(changeRes.mustChangePassword, false);

  // Verify updated status in DB
  const updatedPwdMember = rbac.getMember(pwdMember.memberId);
  assert.strictEqual(updatedPwdMember.mustChangePassword, false);

  // Verify team member can login with the new password
  const loginNewPwd = rbac.loginMember(newEmpId, 'BrandNewSecurePassword123!');
  assert(loginNewPwd, 'Team member should successfully authenticate with newly updated password');
  console.log('  ✅ Team member password change & subsequent login verified');

  // 9. Test team member session token persistence & viewer role view-only permissions
  const viewerRole = roles.find((r) => r.name === 'viewer');
  const viewerEmpId = `VIEWER_${Date.now()}`;
  const viewerMember = rbac.addMember(TEST_ORG, {
    name: 'Viewer Tester',
    employeeId: viewerEmpId,
    roleId: viewerRole.roleId,
    password: 'member123',
  });

  const viewerLogin = await orgService.login({ userId: viewerEmpId, password: 'member123' });
  assert.ok(viewerLogin.token, 'Session token returned on login');

  // Verify session token is persisted in org_members
  const memberInDb = db.prepare('SELECT session_token FROM org_members WHERE member_id = ?').get(viewerMember.memberId);
  assert.strictEqual(memberInDb.session_token, viewerLogin.token, 'Session token persisted in org_members');

  // Verify token authentication via supabaseAuth middleware
  const supabaseAuth = require('../src/middlewares/supabaseAuth');
  const mockReq = {
    path: '/api/auth/me/permissions',
    headers: {
      authorization: `Bearer ${viewerLogin.token}`,
      'x-org-id': TEST_ORG,
    },
  };
  const mockRes = {
    status: (code) => ({ json: (d) => { throw new Error(`Unexpected error status: ${code}`); } }),
    json: () => {},
  };

  let middlewarePassed = false;
  await supabaseAuth(mockReq, mockRes, () => {
    middlewarePassed = true;
  });

  assert.strictEqual(middlewarePassed, true);
  assert.strictEqual(mockReq.memberRole, 'viewer');
  assert.ok(mockReq.permissions.dashboard.includes('view'), 'Viewer can view dashboard');
  assert.ok(mockReq.permissions.invoices.includes('view'), 'Viewer can view invoices');
  assert.ok(mockReq.permissions.inventory.includes('view'), 'Viewer can view inventory');
  assert.strictEqual(mockReq.permissions.invoices.includes('create'), false, 'Viewer cannot create invoices');
  assert.strictEqual(mockReq.permissions.inventory.includes('edit'), false, 'Viewer cannot edit inventory');
  assert.strictEqual(mockReq.permissions.inventory.includes('delete'), false, 'Viewer cannot delete inventory');
  console.log('  ✅ Viewer role session token authenticated with view-only permissions (no create/edit/delete)');

  console.log('\n======================================================');
  console.log('🎉 ALL RBAC & MODULE REGISTRY TESTS PASSED!');
  console.log('======================================================\n');
} finally {
  // Cleanup test org
  try {
    db.prepare('DELETE FROM org_members WHERE org_id = ?').run(TEST_ORG);
    db.prepare('DELETE FROM role_permissions WHERE role_id LIKE ?').run(`%${TEST_ORG}%`);
    db.prepare('DELETE FROM roles WHERE org_id = ?').run(TEST_ORG);
    db.prepare('DELETE FROM organizations WHERE org_id = ?').run(TEST_ORG);
  } catch (e) {}
}
})().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
