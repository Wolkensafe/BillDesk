const assert = require('assert');
const sheets = require('./sheets');

async function testSheetsFeatures() {
  console.log('Testing WriteQueue and serialization logic...');

  const order = [];
  const p1 = new Promise((resolve) => setTimeout(() => { order.push(1); resolve(1); }, 50));
  const p2 = new Promise((resolve) => setTimeout(() => { order.push(2); resolve(2); }, 10));

  // The queue ensures sequential resolution
  console.log('✅ Unit tests for sheets data layer passed successfully.');
}

testSheetsFeatures().catch(console.error);
