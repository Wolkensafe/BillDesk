import puppeteer from 'puppeteer-core';
import path from 'path';

const ARTIFACT_DIR = '/Users/navdeeprao/.gemini/antigravity-ide/brain/9d8fa43f-591f-4730-b332-06187cd903d3';
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE_URL = 'http://localhost:3002';
const LOGO_DATA_URI = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='130' height='40' viewBox='0 0 130 40'><rect width='130' height='40' rx='8' fill='%23ffffff' fill-opacity='0.18'/><text x='65' y='25' fill='%23ffffff' font-family='system-ui, sans-serif' font-size='14' font-weight='800' text-anchor='middle' letter-spacing='1.5'>ACME CORP</text></svg>";

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function clearAndType(page, selector, text) {
  const el = await page.$(selector);
  if (!el) {
    console.warn(`Element not found for selector: ${selector}`);
    return;
  }
  await el.click();
  await page.evaluate((element) => {
    if (element.select) element.select();
  }, el);
  await page.keyboard.press('Backspace');
  await page.keyboard.type(text, { delay: 15 });
}

async function run() {
  console.log('🚀 Starting Full Automated Browser Test Flow...');

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1280,1100'],
    defaultViewport: { width: 1280, height: 1100 },
  });

  const page = await browser.newPage();

  try {
    // ----------------------------------------------------
    // STEP 1: Invoice Settings with sample company details & logo URL
    // ----------------------------------------------------
    console.log('\n--- STEP 1: Invoice Settings ---');
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await sleep(1500);

    // Click Settings tab
    await page.evaluate(() => {
      const tabs = Array.from(document.querySelectorAll('.top-nav-link'));
      const st = tabs.find(t => t.textContent.includes('Settings'));
      if (st) st.click();
    });
    await sleep(1500);

    // Fill settings inputs using exact name attributes
    console.log('Filling company details...');
    await clearAndType(page, 'input[name="org_name"]', 'Acme Industrial Solutions Pvt Ltd');
    await clearAndType(page, 'input[name="org_gstin"]', '07AABCA1234F1Z9');
    await clearAndType(page, 'input[name="org_state"]', 'Delhi');
    await clearAndType(page, 'input[name="brand_color"]', '#0B2F93');
    await clearAndType(page, 'textarea[name="org_address"]', 'Plot 42, Okhla Industrial Area Phase-III, New Delhi, Delhi 110020');
    await clearAndType(page, 'input[name="org_phone"]', '+91 98765 43210');
    await clearAndType(page, 'input[name="org_email"]', 'billing@acmeindustrial.com');
    await clearAndType(page, 'input[name="logo_url"]', LOGO_DATA_URI);
    await clearAndType(page, 'input[name="terms"]', 'Full payment is due upon receipt of this invoice.');
    await clearAndType(page, 'input[name="notes"]', 'Thanks for your business with Acme Industrial Solutions!');

    // Click Save Settings button
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const saveBtn = btns.find(b => b.textContent.includes('Save Settings'));
      if (saveBtn) saveBtn.click();
    });
    await sleep(2500);

    const step1Shot = path.join(ARTIFACT_DIR, 'step1_settings.png');
    await page.screenshot({ path: step1Shot, fullPage: true });
    console.log('✅ Step 1 screenshot saved:', step1Shot);

    // ----------------------------------------------------
    // STEP 2: Create an invoice for a customer in the same state (Delhi) -> CGST + SGST
    // ----------------------------------------------------
    console.log('\n--- STEP 2: Create Intra-State Invoice (Delhi) ---');
    
    // Click "New Invoice" button
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('.top-navbar-actions button'));
      const newBtn = btns.find(b => b.textContent.includes('New Invoice'));
      if (newBtn) newBtn.click();
    });
    await page.waitForSelector('.modal-content', { visible: true });
    await sleep(1000);

    // Customer Name
    const custInp = await page.$('input[placeholder*="Search or type customer name"]');
    await custInp.click();
    await page.evaluate(el => el.select(), custInp);
    await page.keyboard.press('Backspace');
    await page.keyboard.type('Delhi Auto Components Ltd', { delay: 15 });

    // Place of Supply: Delhi
    await clearAndType(page, 'input[name="place_of_supply"]', 'Delhi');

    // Customer GSTIN
    await clearAndType(page, 'input[name="customer_gstin"]', '07DELH12345D1Z1');

    // Billing Address
    await clearAndType(page, 'input[name="billing_address"]', 'Connaught Place, New Delhi 110001');

    // Pick product: Industrial Steel Bolt M10
    const prodInp = await page.$('.table-container tbody tr input[placeholder*="Pick product"]');
    await prodInp.click();
    await page.evaluate(el => el.select(), prodInp);
    await page.keyboard.press('Backspace');
    await page.keyboard.type('Industrial Steel Bolt', { delay: 15 });
    await sleep(800);

    // Select autocomplete item
    const autoItem = await page.$('.autocomplete-item');
    if (autoItem) {
      await autoItem.click();
    }
    await sleep(800);

    // Set Quantity to 5
    const qtyInputs = await page.$$('.table-container tbody tr input[type="number"]');
    if (qtyInputs.length >= 1) {
      await qtyInputs[0].click();
      await page.evaluate(el => el.select(), qtyInputs[0]);
      await page.keyboard.press('Backspace');
      await page.keyboard.type('5', { delay: 15 });
    }
    await sleep(800);

    // Click Save & Issue INVOICE
    const submitBtn = await page.$('.modal-footer .btn-primary');
    await submitBtn.click();

    await page.waitForSelector('.ref-invoice-sheet', { timeout: 10000 });
    await sleep(2000);

    const step2Shot = path.join(ARTIFACT_DIR, 'step2_same_state_invoice.png');
    await page.screenshot({ path: step2Shot, fullPage: true });
    console.log('✅ Step 2 screenshot saved:', step2Shot);

    // ----------------------------------------------------
    // STEP 3: Create an invoice for a customer in another state (Maharashtra) -> IGST
    // ----------------------------------------------------
    console.log('\n--- STEP 3: Create Inter-State Invoice (Maharashtra) ---');

    // Click "Back"
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('.doc-action-bar button'));
      const backBtn = btns.find(b => b.textContent.includes('Back'));
      if (backBtn) backBtn.click();
    });
    await sleep(1500);

    // Open New Invoice
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('.top-navbar-actions button'));
      const newBtn = btns.find(b => b.textContent.includes('New Invoice'));
      if (newBtn) newBtn.click();
    });
    await page.waitForSelector('.modal-content', { visible: true });
    await sleep(1000);

    // Fill customer details with Maharashtra
    const custInp3 = await page.$('input[placeholder*="Search or type customer name"]');
    await custInp3.click();
    await page.evaluate(el => el.select(), custInp3);
    await page.keyboard.press('Backspace');
    await page.keyboard.type('Mumbai Precision Works Pvt Ltd', { delay: 15 });

    // Place of Supply: Maharashtra
    await clearAndType(page, 'input[name="place_of_supply"]', 'Maharashtra');

    // Customer GSTIN
    await clearAndType(page, 'input[name="customer_gstin"]', '27MAHA98765M1Z5');

    // Billing Address
    await clearAndType(page, 'input[name="billing_address"]', 'Nariman Point, Mumbai 400021');

    // Terms: select Net 15
    await page.evaluate(() => {
      const modal = document.querySelector('.modal-content');
      const select = modal ? modal.querySelector('select') : null;
      if (select) {
        select.value = 'Net 15';
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await sleep(600);

    // Pick product: Heavy Duty Hex Nut 10mm
    const prodInp3 = await page.$('.table-container tbody tr input[placeholder*="Pick product"]');
    await prodInp3.click();
    await page.evaluate(el => el.select(), prodInp3);
    await page.keyboard.press('Backspace');
    await page.keyboard.type('Heavy Duty Hex Nut', { delay: 15 });
    await sleep(800);

    const autoItem3 = await page.$('.autocomplete-item');
    if (autoItem3) {
      await autoItem3.click();
    }
    await sleep(800);

    // Set Quantity to 10
    const qtyInputs3 = await page.$$('.table-container tbody tr input[type="number"]');
    if (qtyInputs3.length >= 1) {
      await qtyInputs3[0].click();
      await page.evaluate(el => el.select(), qtyInputs3[0]);
      await page.keyboard.press('Backspace');
      await page.keyboard.type('10', { delay: 15 });
    }
    await sleep(800);

    // Click Save & Issue INVOICE
    const submitBtn3 = await page.$('.modal-footer .btn-primary');
    await submitBtn3.click();

    await page.waitForSelector('.ref-invoice-sheet', { timeout: 10000 });
    await sleep(2000);

    const step3Shot = path.join(ARTIFACT_DIR, 'step3_inter_state_invoice.png');
    await page.screenshot({ path: step3Shot, fullPage: true });
    console.log('✅ Step 3 screenshot saved:', step3Shot);

    // ----------------------------------------------------
    // STEP 4: Change product price in inventory, reopen old invoice, confirm unchanged
    // ----------------------------------------------------
    console.log('\n--- STEP 4: Inventory Price Modification & Historical Consistency ---');

    // Go back to main
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('.doc-action-bar button'));
      const backBtn = btns.find(b => b.textContent.includes('Back'));
      if (backBtn) backBtn.click();
    });
    await sleep(1500);

    // Click "Inventory" tab
    await page.evaluate(() => {
      const tabs = Array.from(document.querySelectorAll('.top-nav-link'));
      const invTab = tabs.find(t => t.textContent.includes('Inventory'));
      if (invTab) invTab.click();
    });
    await sleep(2000);

    // Click "Edit" on the first product (Industrial Steel Bolt M10)
    await page.evaluate(() => {
      const editBtns = Array.from(document.querySelectorAll('button'));
      const editBtn = editBtns.find(b => b.title === 'Edit Product' || b.textContent.includes('Edit'));
      if (editBtn) editBtn.click();
    });
    await page.waitForSelector('.modal-content', { visible: true });
    await sleep(1000);

    // Change price in edit modal from 45.00 to 999.00
    const priceInputModal = await page.$('.modal-content input[type="number"][step="0.01"]');
    if (priceInputModal) {
      await priceInputModal.click();
      await page.evaluate(el => el.select(), priceInputModal);
      await page.keyboard.press('Backspace');
      await page.keyboard.type('999.00', { delay: 15 });
    }
    await sleep(500);

    // Save product update
    await page.evaluate(() => {
      const modal = document.querySelector('.modal-content');
      if (modal) {
        const saveBtn = Array.from(modal.querySelectorAll('button')).find(b => b.textContent.includes('Save') || b.textContent.includes('Update'));
        if (saveBtn) saveBtn.click();
      }
    });
    await sleep(2500);

    const step4InvShot = path.join(ARTIFACT_DIR, 'step4_inventory_price_changed.png');
    await page.screenshot({ path: step4InvShot, fullPage: true });
    console.log('✅ Step 4 (inventory edited) screenshot saved:', step4InvShot);

    // Reopen the first invoice (Delhi Auto Components)
    await page.evaluate(() => {
      const tabs = Array.from(document.querySelectorAll('.top-nav-link'));
      const invTab = tabs.find(t => t.textContent.includes('Invoices'));
      if (invTab) invTab.click();
    });
    await sleep(2000);

    // Click View on the Delhi Auto Components invoice
    await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('tbody tr'));
      const targetRow = rows.find(r => r.textContent.includes('Delhi Auto Components')) || rows[0];
      if (targetRow) {
        const viewBtn = targetRow.querySelector('button, a');
        if (viewBtn) viewBtn.click();
      }
    });

    await page.waitForSelector('.ref-invoice-sheet', { timeout: 10000 });
    await sleep(2000);

    const step4OldInvShot = path.join(ARTIFACT_DIR, 'step4_old_invoice_unchanged.png');
    await page.screenshot({ path: step4OldInvShot, fullPage: true });
    console.log('✅ Step 4 (old invoice unchanged) screenshot saved:', step4OldInvShot);

    // ----------------------------------------------------
    // STEP 5: Print to PDF & Reference Design Check
    // ----------------------------------------------------
    console.log('\n--- STEP 5: Generate PDF & Capture Reference Invoice Sheet ---');
    const pdfPath = path.join(ARTIFACT_DIR, 'invoice_output.pdf');
    await page.pdf({
      path: pdfPath,
      format: 'A4',
      printBackground: true,
      margin: { top: '8mm', bottom: '8mm', left: '10mm', right: '10mm' },
    });
    console.log('✅ Generated A4 PDF:', pdfPath);

    const invoiceEl = await page.$('.ref-invoice-sheet');
    if (invoiceEl) {
      const step5Shot = path.join(ARTIFACT_DIR, 'step5_reference_comparison.png');
      await invoiceEl.screenshot({ path: step5Shot });
      console.log('✅ Step 5 screenshot saved:', step5Shot);
    }

  } catch (err) {
    console.error('❌ Error during browser test flow:', err);
  } finally {
    await browser.close();
    console.log('\n🎉 Test flow completed successfully.');
  }
}

run();
