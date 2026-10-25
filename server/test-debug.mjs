import puppeteer from 'puppeteer-core';
import path from 'path';

const ARTIFACT_DIR = '/Users/navdeeprao/.gemini/antigravity-ide/brain/9d8fa43f-591f-4730-b332-06187cd903d3';
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE_URL = 'http://localhost:3002';

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run() {
  console.log('🚀 Running Debug / Test Script...');

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1280,950'],
    defaultViewport: { width: 1280, height: 950 },
  });

  const page = await browser.newPage();

  page.on('console', msg => console.log('BROWSER LOG:', msg.text()));

  try {
    await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
    await sleep(1000);

    // Open New Invoice
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('.top-navbar-actions button'));
      const newBtn = btns.find(b => b.textContent.includes('New Invoice'));
      if (newBtn) newBtn.click();
    });
    await sleep(1500);

    // Focus on Customer Name and type
    const custInp = await page.$('input[placeholder*="Search or type customer name"]');
    await custInp.click();
    await page.keyboard.type('Delhi Auto Components Ltd', { delay: 20 });

    // Focus on Place of Supply
    const stateInp = await page.$('input[placeholder*="Delhi, Maharashtra"]');
    if (stateInp) {
      await stateInp.click({ clickCount: 3 });
      await page.keyboard.type('Delhi', { delay: 20 });
    }

    // Focus on product input
    const prodInp = await page.$('input[placeholder*="Pick product"]');
    if (!prodInp) {
      throw new Error('Could not find input with placeholder Pick product');
    }
    await prodInp.click();
    await page.keyboard.type('Steel', { delay: 30 });
    await sleep(1000);

    // Wait for autocomplete item and click it
    await page.waitForSelector('.autocomplete-item', { timeout: 3000 });
    const items = await page.$$('.autocomplete-item');
    console.log(`Found ${items.length} autocomplete items.`);
    if (items.length > 0) {
      await items[0].click();
      console.log('Clicked first autocomplete item.');
    }
    await sleep(1000);

    // Set qty and price
    const numInputs = await page.$$('.table-container tbody tr input[type="number"]');
    if (numInputs.length >= 2) {
      await numInputs[0].click({ clickCount: 3 });
      await page.keyboard.type('5', { delay: 20 });
      await numInputs[1].click({ clickCount: 3 });
      await page.keyboard.type('150', { delay: 20 });
    }
    await sleep(1000);

    // Screenshot before submit
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'debug_modal_before_submit.png') });

    // Click submit
    const submitBtn = await page.$('.modal-footer .btn-primary');
    if (!submitBtn) {
      throw new Error('Could not find .modal-footer .btn-primary');
    }
    console.log('Clicking .modal-footer .btn-primary...');
    await submitBtn.click();

    await sleep(3000);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'debug_modal_after_submit.png') });

  } catch (err) {
    console.error('Error:', err);
  } finally {
    await browser.close();
  }
}

run();
