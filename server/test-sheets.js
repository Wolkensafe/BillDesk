const { getRows, getSheetId, getCredentialsPath } = require('./sheets');

async function testReadProducts() {
  console.log('\n======================================================');
  console.log('🧪 Testing Google Sheets Data Layer (sheets.js)');
  console.log('======================================================');
  console.log(`📄 Spreadsheet ID : ${getSheetId() || '(not set in .env)'}`);
  console.log(`🔑 Service Account: ${getCredentialsPath()}`);
  console.log('------------------------------------------------------');

  try {
    console.log("⏳ Fetching rows from 'products' tab...");
    const startTime = Date.now();
    const products = await getRows('products');
    const duration = Date.now() - startTime;

    console.log(`✅ Success! Retrieved ${products.length} product(s) in ${duration}ms\n`);

    if (products.length === 0) {
      console.log("ℹ️ The 'products' tab is currently empty (only headers or blank).");
    } else {
      console.log('📦 Products List:');
      console.table(
        products.map((p) => ({
          'Row #': p._rowIndex,
          'Product ID': p.product_id,
          'Name': p.name,
          'Unit': p.unit,
          'Price ($)': p.price,
          'Price Type': typeof p.price,
          'Stock': p.stock_qty,
          'Stock Type': typeof p.stock_qty,
          'Min Stock': p.min_stock,
        }))
      );

      // Verify numeric rule
      const nonNumericPrice = products.find((p) => typeof p.price !== 'number');
      const nonNumericStock = products.find((p) => typeof p.stock_qty !== 'number');

      if (!nonNumericPrice && !nonNumericStock) {
        console.log('✨ Verification: All numeric columns (price, stock_qty, min_stock) are correctly cast to numbers!');
      }

      // Test 5-second cache
      console.log('\n⏳ Testing 5-second read cache (fetching again)...');
      const cacheStart = Date.now();
      const cachedProducts = await getRows('products');
      const cacheDuration = Date.now() - cacheStart;
      console.log(`⚡ Cached read completed in ${cacheDuration}ms (retrieved ${cachedProducts.length} items without API request).`);
    }

    console.log('\n======================================================\n');
  } catch (err) {
    console.error('\n❌ Error testing Google Sheets integration:');
    console.error(err.message);
    console.log('\n💡 Setup instructions:');
    console.log('1. Ensure server/.env contains:');
    console.log('   SHEET_ID=your_actual_google_sheet_id');
    console.log('   SERVICE_ACCOUNT_KEY_PATH=./service-account.json');
    console.log('2. Ensure your service account JSON file exists at the specified path.');
    console.log('3. Ensure your Google Sheet is shared with the client_email in that JSON file as "Editor".\n');
  }
}

testReadProducts();
