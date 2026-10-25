const sheetService = require('./sheetService');
const sheets = require('./sheets');

function formatCustomer(row) {
  const address = String(row.address || '').trim();
  const billing = String(row.billing_address || address).trim();
  const shipping = String(row.shipping_address || billing || address).trim();

  return {
    _rowIndex: row._rowIndex,
    customer_id: String(row.customer_id || '').trim(),
    name: String(row.name || '').trim(),
    phone: String(row.phone || '').trim(),
    email: String(row.email || '').trim(),
    address: address,
    gstin: String(row.gstin || '').trim(),
    billing_address: billing,
    shipping_address: shipping,
    state: String(row.state || '').trim(),
  };
}

async function getAllCustomers() {
  let rows;
  if (sheetService.isConfigured()) {
    rows = await sheets.getRows('customers');
  } else {
    rows = await sheetService.readTab('customers');
  }
  return rows.map(formatCustomer);
}

async function getCustomerById(customerId) {
  const customers = await getAllCustomers();
  return (
    customers.find(
      (c) => c.customer_id.toLowerCase() === String(customerId).toLowerCase().trim()
    ) || null
  );
}

async function searchCustomers(query) {
  const customers = await getAllCustomers();
  if (!query || !query.trim()) return customers;

  const q = query.toLowerCase().trim();
  return customers.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      c.gstin.toLowerCase().includes(q)
  );
}

async function createCustomer(data) {
  const customers = await getAllCustomers();
  const customerId =
    data.customer_id?.trim() || `CUST-${String(customers.length + 1).padStart(4, '0')}`;

  const existing = customers.find(
    (c) => c.customer_id.toLowerCase() === customerId.toLowerCase()
  );
  if (existing) {
    return existing;
  }

  const address = data.address?.trim() || '';
  const newCustomer = {
    customer_id: customerId,
    name: data.name?.trim() || '',
    phone: data.phone?.trim() || '',
    email: data.email?.trim() || '',
    address: address,
    gstin: data.gstin?.trim() || '',
    billing_address: data.billing_address?.trim() || address,
    shipping_address: data.shipping_address?.trim() || data.billing_address?.trim() || address,
    state: data.state?.trim() || '',
  };

  if (sheetService.isConfigured()) {
    await sheets.appendRow('customers', newCustomer);
  } else {
    await sheetService.appendRow('customers', newCustomer);
  }

  return formatCustomer(newCustomer);
}

async function updateCustomer(customerId, data) {
  const customers = await getAllCustomers();
  const existing = customers.find(
    (c) => c.customer_id.toLowerCase() === String(customerId).toLowerCase().trim()
  );

  if (!existing) {
    throw new Error(`Customer '${customerId}' not found.`);
  }

  const updated = {
    customer_id: existing.customer_id,
    name: data.name !== undefined ? data.name.trim() : existing.name,
    phone: data.phone !== undefined ? data.phone.trim() : existing.phone,
    email: data.email !== undefined ? data.email.trim() : existing.email,
    address: data.address !== undefined ? data.address.trim() : existing.address,
    gstin: data.gstin !== undefined ? data.gstin.trim() : existing.gstin,
    billing_address: data.billing_address !== undefined ? data.billing_address.trim() : existing.billing_address,
    shipping_address: data.shipping_address !== undefined ? data.shipping_address.trim() : existing.shipping_address,
    state: data.state !== undefined ? data.state.trim() : existing.state,
  };

  if (sheetService.isConfigured()) {
    await sheets.updateRow('customers', 'customer_id', existing.customer_id, updated);
  } else {
    await sheetService.updateRow('customers', existing._rowIndex, updated);
  }

  return formatCustomer({ ...updated, _rowIndex: existing._rowIndex });
}

module.exports = {
  getAllCustomers,
  getCustomerById,
  searchCustomers,
  createCustomer,
  updateCustomer,
};
