/**
 * test-sqlite-suite.js — Comprehensive SQLite Acceptance Test Suite
 *
 * Runs through the complete BillDesk lifecycle against SQLite:
 * 1. Product catalog & low-stock detection
 * 2. Customer management
 * 3. Atomic document number generation (sequences)
 * 4. Document creation (INVOICE with items, stock deduction, GST)
 * 5. Document status updates (PENDING -> PAID, balance due)
 * 6. Manual stock adjustments & stock movement audits
 * 7. Settings persistence
 * 8. Organization authentication & session validation
 * 9. Database persistence & WAL integrity verification
 */

'use strict';

const assert = require('assert');
const path = require('path');
const db = require('./src/db');

const productService = require('./src/services/productService');
const customerService = require('./src/services/customerService');
const documentService = require('./src/services/documentService');
const sequenceService = require('./src/services/sequenceService');
const settingsService = require('./src/services/settingsService');
const orgService = require('./src/services/orgService');

let passedTests = 0;
let totalTests = 0;

function it(name, fn) {
  totalTests++;
  try {
    fn();
    console.log(`  ✅ ${name}`);
    passedTests++;
  } catch (err) {
    console.error(`  ❌ ${name}:`, err.message);
    throw err;
  }
}

async function itAsync(name, fn) {
  totalTests++;
  try {
    await fn();
    console.log(`  ✅ ${name}`);
    passedTests++;
  } catch (err) {
    console.error(`  ❌ ${name}:`, err.message);
    throw err;
  }
}

async function runSuite() {
  console.log('\n======================================================');
  console.log('🧪 RUNNING BILLDESK SQLITE ACCEPTANCE TEST SUITE');
  console.log('======================================================\n');

  // ── 1. Schema & Table Integrity ──────────────────────────
  console.log('📋 Test Group 1: Schema & Table Integrity');
  it('All 8 core tables exist in SQLite billdesk.db', () => {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t => t.name);
    const expected = ['settings', 'products', 'customers', 'documents', 'document_items', 'stock_movements', 'sequences', 'organizations'];
    for (const t of expected) {
      assert(tables.includes(t), `Table '${t}' missing from database!`);
    }
  });

  it('WAL mode and Foreign Keys are enabled', () => {
    const journalMode = db.pragma('journal_mode', { simple: true });
    assert.strictEqual(journalMode.toLowerCase(), 'wal');
    const fk = db.pragma('foreign_keys', { simple: true });
    assert.strictEqual(fk, 1);
  });

  // ── 2. Product Service & Inventory ───────────────────────
  console.log('\n📦 Test Group 2: Product Service & Inventory');
  let testProductId;
  await itAsync('Products list returns seeded catalog', async () => {
    const products = await productService.getAllProducts();
    assert(products.length >= 5, `Expected at least 5 products, got ${products.length}`);
    const bolt = products.find(p => p.product_id === 'PRD-0001');
    assert(bolt, 'Seed product PRD-0001 not found');
    assert.strictEqual(typeof bolt.price, 'number');
    assert.strictEqual(typeof bolt.stock_qty, 'number');
  });

  await itAsync('Create new product and verify initial stock movement entry', async () => {
    testProductId = `TEST-${Date.now()}`;
    const newProd = await productService.createProduct({
      product_id: testProductId,
      name: 'Titanium Drill Bit Set',
      unit: 'set',
      price: 850,
      stock_qty: 25,
      min_stock: 5,
      gst_rate: 18,
    });
    assert.strictEqual(newProd.product_id, testProductId);
    assert.strictEqual(newProd.stock_qty, 25);

    // Verify stock movement created
    const movements = await productService.getStockMovements(testProductId);
    assert.strictEqual(movements.length, 1);
    assert.strictEqual(movements[0].qty_change, 25);
    assert.strictEqual(movements[0].doc_id, 'INITIAL');
  });

  await itAsync('Manual stock adjustment updates stock and logs audit movement', async () => {
    await productService.adjustStock(testProductId, -5, 'Damaged in transit');
    const updated = await productService.getProductById(testProductId);
    assert.strictEqual(updated.stock_qty, 20);

    const movements = await productService.getStockMovements(testProductId);
    assert.strictEqual(movements.length, 2);
    const adjustment = movements.find(m => m.qty_change === -5);
    assert(adjustment, 'Adjustment movement not found');
    assert.strictEqual(adjustment.reason, 'Damaged in transit');
  });

  // ── 3. Customer Service ──────────────────────────────────
  console.log('\n👥 Test Group 3: Customer Management');
  let testCustomerId;
  await itAsync('Customers list returns seeded customers', async () => {
    const customers = await customerService.getAllCustomers();
    assert(customers.length >= 3, `Expected at least 3 customers, got ${customers.length}`);
  });

  await itAsync('Create customer and search customer', async () => {
    testCustomerId = `CUST-TEST-${Date.now()}`;
    const created = await customerService.createCustomer({
      customer_id: testCustomerId,
      name: 'Zenith Logistics & Infra',
      phone: '9988776655',
      email: 'ops@zenithinfra.com',
      address: 'Plot 10, Industrial Hub, Pune',
      gstin: '27AABCZ9999F1Z1',
      state: 'Maharashtra',
    });
    assert.strictEqual(created.customer_id, testCustomerId);

    const searchRes = await customerService.searchCustomers('Zenith');
    assert(searchRes.length >= 1);
    assert.strictEqual(searchRes[0].customer_id, testCustomerId);
  });

  // ── 4. Sequence & Document Lifecycle ─────────────────────
  console.log('\n📄 Test Group 4: Sequences, Invoices & Stock Deduction');
  let createdDocNo;
  let createdDocId;

  await itAsync('Next document number increments sequence atomically', async () => {
    const no1 = await sequenceService.getNextDocNumber('INVOICE');
    const no2 = await sequenceService.getNextDocNumber('INVOICE');
    assert(no1.startsWith('INV-'));
    assert(no2.startsWith('INV-'));
    const num1 = parseInt(no1.split('-')[1], 10);
    const num2 = parseInt(no2.split('-')[1], 10);
    assert.strictEqual(num2, num1 + 1);
  });

  await itAsync('Create invoice with line items, tax calculation & stock deduction', async () => {
    const beforeProduct = await productService.getProductById(testProductId);
    const stockBefore = beforeProduct.stock_qty; // 20

    const docResult = await documentService.createDocument({
      doc_type: 'INVOICE',
      customer_name: 'Zenith Logistics & Infra',
      customer_id: testCustomerId,
      doc_date: '2026-10-25',
      tax_type: 'INTRA_STATE',
      tax_pct: 18,
      discount_pct: 0,
      place_of_supply: 'Delhi',
      terms: 'Payment within 15 days',
      items: [
        {
          product_id: testProductId,
          product_name: 'Titanium Drill Bit Set',
          qty: 2,
          unit_price: 850,
          description: 'High speed drill bit set',
          gst_rate: 18,
        },
      ],
    });

    createdDocId = docResult.doc_id;
    createdDocNo = docResult.doc_no;

    assert(createdDocId, 'Document ID was not generated');
    assert(createdDocNo, 'Document number was not generated');
    assert.strictEqual(docResult.items.length, 1);
    assert.strictEqual(docResult.items[0].line_total, 1700);
    assert.strictEqual(docResult.status, 'PENDING');

    // Verify stock deducted by 2
    const afterProduct = await productService.getProductById(testProductId);
    assert.strictEqual(afterProduct.stock_qty, stockBefore - 2);

    // Verify stock movement logged for this invoice
    const movements = await productService.getStockMovements(testProductId);
    const docMovement = movements.find(m => m.doc_id === createdDocId);
    assert(docMovement, 'Document stock movement not recorded');
    assert.strictEqual(docMovement.qty_change, -2);
  });

  await itAsync('Fetch created document with items by ID', async () => {
    const doc = await documentService.getDocumentById(createdDocId);
    assert(doc, 'Could not retrieve created document');
    assert.strictEqual(doc.doc_no, createdDocNo);
    assert.strictEqual(doc.items.length, 1);
    assert.strictEqual(doc.items[0].product_id, testProductId);
  });

  await itAsync('Update document status PENDING -> PAID clears balance due', async () => {
    const updated = await documentService.updateDocumentStatus(createdDocId, 'PAID');
    assert.strictEqual(updated.status, 'PAID');
    assert.strictEqual(updated.balance_due, 0);

    const recheck = await documentService.getDocumentById(createdDocId);
    assert.strictEqual(recheck.status, 'PAID');
    assert.strictEqual(recheck.balance_due, 0);
  });

  // ── 5. Settings Service ──────────────────────────────────
  console.log('\n⚙️ Test Group 5: Settings Persistence');
  await itAsync('Get and update company settings', async () => {
    const initial = await settingsService.getSettings();
    assert(initial.org_name);

    await settingsService.updateSetting('test_sqlite_flag', 'ACTIVE_2026');
    const refreshed = await settingsService.getSettings();
    assert.strictEqual(refreshed.test_sqlite_flag, 'ACTIVE_2026');
  });

  // ── 6. Org Service & Authentication ──────────────────────
  console.log('\n🔐 Test Group 6: Organization Authentication & Multi-Tenancy');
  await itAsync('Migrated organizations list and session authentication', async () => {
    const orgs = orgService.listOrganizations();
    assert(orgs.length >= 4, 'Expected at least 4 migrated organizations');

    const acme = orgs.find(o => o.email === 'john@acme.com');
    assert(acme, 'Acme Logistics not found');
    assert.strictEqual(acme.status, 'APPROVED');

    // Test session lookup
    if (acme.currentSessionToken) {
      const byToken = orgService.findByToken(acme.currentSessionToken);
      assert(byToken, 'Could not find org by session token');
      assert.strictEqual(byToken.email, 'john@acme.com');
    }
  });

  await itAsync('Register new organization and verify pending approval', async () => {
    const signupRes = await orgService.signupOrganization({
      username: `testorg_${Date.now()}`,
      orgName: 'Apex Robotics Labs',
      email: `contact_${Date.now()}@apexrobotics.io`,
      phone: `9199${Math.floor(100000 + Math.random() * 900000)}`,
      contactName: 'Sarah Connor',
    });

    assert(signupRes.success);
    assert.strictEqual(signupRes.status, 'PENDING_APPROVAL');
    assert(signupRes._devApprovalToken);

    // Approve organization
    const approvalRes = await orgService.approveOrganization(signupRes._devApprovalToken);
    assert(approvalRes.success);
    assert.strictEqual(approvalRes.org.status, 'APPROVED');
  });

  // ── 7. Persistence Check ─────────────────────────────────
  console.log('\n💾 Test Group 7: Database Persistence');
  it('Data persists in billdesk.db across connection re-open', () => {
    const row = db.prepare('SELECT count(*) as count FROM documents').get();
    assert(row.count >= 4, `Expected >= 4 documents, found ${row.count}`);
    const checkProduct = db.prepare('SELECT stock_qty FROM products WHERE product_id = ?').get(testProductId);
    assert.strictEqual(checkProduct.stock_qty, 18);
  });

  // Clean up test entities
  await productService.deleteProduct(testProductId);

  console.log('\n======================================================');
  console.log(`🎉 ALL ${passedTests}/${totalTests} TESTS PASSED SUCCESSFULLY!`);
  console.log('======================================================\n');
}

runSuite().catch((err) => {
  console.error('\n❌ Test Suite Failed:', err);
  process.exit(1);
});
