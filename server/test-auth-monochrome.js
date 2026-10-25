const assert = require('assert');
const orgService = require('./src/services/orgService');

async function runTests() {
  console.log('🧪 Starting Monochromatic Auth & Registration Integration Tests...\n');

  const testSuffix = Date.now();
  const testUser = {
    username: `org_leader_${testSuffix}`,
    email: `leader_${testSuffix}@monochrome-corp.com`,
    phone: `+1 555 9${String(testSuffix).slice(-6)}`,
    logo: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    orgName: `Monochrome Corp ${testSuffix}`,
    address: '404 Obsidian Way, Neo City',
    gstin: '07AAAAA0000A1Z5',
  };

  // 1. Test Organization Registration
  console.log('1️⃣ Testing Organization Registration with username, email, phone, logo...');
  const signupRes = await orgService.signupOrganization(testUser);
  assert.strictEqual(signupRes.success, true, 'Signup should succeed');
  assert.strictEqual(signupRes.username, testUser.username, 'Username should match');
  assert.strictEqual(signupRes.logo, testUser.logo, 'Logo should be stored');
  assert.strictEqual(signupRes.status, 'PENDING_APPROVAL', 'Initial status should be PENDING_APPROVAL');
  assert(signupRes._devApprovalToken, 'Approval token should exist');
  console.log('   ✅ Signup succeeded. Org ID:', signupRes.orgId);

  // 2. Test Duplicate Check (Username, Email, Phone)
  console.log('\n2️⃣ Testing Duplicate Username Prevention...');
  try {
    await orgService.signupOrganization({
      username: testUser.username,
      email: `other_${testSuffix}@test.com`,
      phone: `9999999999`,
    });
    assert.fail('Should have rejected duplicate username');
  } catch (err) {
    assert(err.message.includes('already pending') || err.message.includes('already registered'), 'Proper duplicate error');
    console.log('   ✅ Duplicate registration blocked correctly:', err.message);
  }

  // 3. Test Approval
  console.log('\n3️⃣ Testing Organization Approval...');
  const approveRes = await orgService.approveOrganization(signupRes._devApprovalToken);
  assert.strictEqual(approveRes.success, true, 'Approval should succeed');
  assert.strictEqual(approveRes.org.status, 'APPROVED', 'Status should now be APPROVED');
  console.log('   ✅ Organization approved successfully.');

  // 4. Test Login via Username
  console.log('\n4️⃣ Testing Login via Username...');
  const loginByUsername = await orgService.login({
    userId: testUser.username,
    password: 'admin123',
  });
  assert(loginByUsername.token, 'Session token should be generated');
  assert.strictEqual(loginByUsername.user.username, testUser.username, 'User payload should include username');
  assert.strictEqual(loginByUsername.user.logo, testUser.logo, 'User payload should include logo');
  console.log('   ✅ Login via username successful. User ID:', loginByUsername.user.userId);

  // 5. Test Login via Email
  console.log('\n5️⃣ Testing Login via Email...');
  const loginByEmail = await orgService.login({
    userId: testUser.email,
    password: 'admin123',
  });
  assert(loginByEmail.token, 'Session token should be generated');
  console.log('   ✅ Login via email successful.');

  // 6. Test Login via Phone
  console.log('\n6️⃣ Testing Login via Phone...');
  const loginByPhone = await orgService.login({
    userId: testUser.phone,
    password: 'admin123',
  });
  assert(loginByPhone.token, 'Session token should be generated');
  console.log('   ✅ Login via phone successful.');

  console.log('\n🎉 ALL TESTS PASSED SUCCESSFULLY! 🚀');
}

runTests().catch((err) => {
  console.error('\n❌ Test failed:', err);
  process.exit(1);
});
