const API_BASE = '/api';

async function request(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  let token = localStorage.getItem('billdesk_auth_token');
  const orgId = localStorage.getItem('billdesk_org_id');

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(orgId ? { 'X-Org-ID': orgId } : {}),
    ...options.headers,
  };

  const config = {
    headers,
    ...options,
  };

  try {
    const response = await fetch(url, config);
    const data = await response.json();

    if (response.status === 401 && (data.error?.includes('expired') || data.error?.includes('Invalid or expired authentication token'))) {
      // Clear stale token so subsequent requests do not get repeatedly rejected
      localStorage.removeItem('billdesk_auth_token');
      // Dispatch custom event so app can react or prompt user to re-authenticate
      window.dispatchEvent(new CustomEvent('billdesk:auth-expired', { detail: { error: data.error } }));
    }

    if (!response.ok || data.success === false) {
      throw new Error(data.error || `Request failed with status ${response.status}`);
    }

    return data;
  } catch (error) {
    console.error(`API Error [${endpoint}]:`, error);
    throw error;
  }
}

export const api = {
  // Authentication & Organizations
  sendOtp: (email) =>
    request('/auth/send-otp', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  verifyOtp: (email, otp, challengeToken = null) =>
    request('/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ email, otp, ...(challengeToken ? { challengeToken } : {}) }),
    }),
  sendResetOtp: (email) =>
    request('/auth/forgot-password/send-otp', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  verifyResetOtp: (email, otp, challengeToken = null) =>
    request('/auth/forgot-password/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ email, otp, ...(challengeToken ? { challengeToken } : {}) }),
    }),
  resetPassword: (data) =>
    request('/auth/forgot-password/reset', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  signup: (data) =>
    request('/auth/signup', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  login: (data) =>
    request('/auth/login', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  changePassword: (data) =>
    request('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getMe: () => request('/auth/me'),
  getOrganizations: () => request('/auth/organizations'),

  // Status & Health
  getStatus: () => request('/status'),

  // Settings
  getSettings: () => request('/settings'),
  updateSettings: (settings) =>
    request('/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  // Dashboard & Analytics
  getDashboard: () => request('/dashboard'),
  getAnalytics: () => request('/analytics'),

  // Products
  getProducts: (q = '') =>
    request(`/products${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  getProduct: (id) => request(`/products/${encodeURIComponent(id)}`),
  createProduct: (product) =>
    request('/products', {
      method: 'POST',
      body: JSON.stringify(product),
    }),
  updateProduct: (id, updates) =>
    request(`/products/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    }),
  bulkUpsertProducts: (payload) =>
    request('/products/bulk', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteProduct: (id) =>
    request(`/products/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  getStockMovements: (productId = '') =>
    request(`/stock-movements${productId ? `?productId=${encodeURIComponent(productId)}` : ''}`),

  // Customers
  getCustomers: (search = '') =>
    request(`/customers${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  createCustomer: (customer) =>
    request('/customers', {
      method: 'POST',
      body: JSON.stringify(customer),
    }),

  // Documents
  getDocuments: (type = '', { includeItems = false } = {}) => {
    const params = new URLSearchParams();
    if (type) params.set('type', type);
    if (includeItems) params.set('includeItems', 'true');
    const qs = params.toString();
    return request(`/documents${qs ? `?${qs}` : ''}`);
  },
  getDocument: (id) => request(`/documents/${encodeURIComponent(id)}`),
  createDocument: (doc) =>
    request('/documents', {
      method: 'POST',
      body: JSON.stringify(doc),
    }),
  updateDocument: (id, doc) =>
    request(`/documents/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(doc),
    }),
  updateDocumentStatus: (id, status) =>
    request(`/documents/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  convertEstimate: (id) =>
    request(`/documents/${encodeURIComponent(id)}/convert`, {
      method: 'POST',
    }),

  // RBAC & Multi-Organization
  getMyPermissions: () => request('/auth/me/permissions'),
  getMyOrganizations: () => request('/auth/my-organizations'),
  getModuleRegistry: () => request('/auth/module-registry'),

  // Roles & Permissions
  getRoles: () => request('/team/roles'),
  getRole: (id) => request(`/team/roles/${encodeURIComponent(id)}`),
  createRole: (role) =>
    request('/team/roles', {
      method: 'POST',
      body: JSON.stringify(role),
    }),
  updateRole: (id, updates) =>
    request(`/team/roles/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    }),
  deleteRole: (id) =>
    request(`/team/roles/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Team Members
  getTeamMembers: () => request('/team/members'),
  getTeamMember: (id) => request(`/team/members/${encodeURIComponent(id)}`),
  addTeamMember: (member) =>
    request('/team/members', {
      method: 'POST',
      body: JSON.stringify(member),
    }),
  updateTeamMember: (id, updates) =>
    request(`/team/members/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    }),
  removeTeamMember: (id) =>
    request(`/team/members/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Batch Costing, Multi-MRP & Profit Add-On
  getBatchStatus: () => request('/batches/status'),
  getSuppliers: () => request('/batches/suppliers'),
  createSupplier: (supplier) =>
    request('/batches/suppliers', {
      method: 'POST',
      body: JSON.stringify(supplier),
    }),
  getBatches: (productId = '', includeEmpty = false) => {
    const params = new URLSearchParams();
    if (productId) params.set('productId', productId);
    if (includeEmpty) params.set('includeEmpty', 'true');
    const qs = params.toString();
    return request(`/batches${qs ? `?${qs}` : ''}`);
  },
  createPurchaseBatch: (payload) =>
    request('/batches/purchase', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  createOpeningBatch: (payload) =>
    request('/batches/opening', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getOpeningSummary: () => request('/batches/opening-summary'),
  importOpeningBatches: (payload) =>
    request('/batches/opening/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getBatchPriceChanges: (productId = '') =>
    request(`/batches/price-changes${productId ? `?productId=${encodeURIComponent(productId)}` : ''}`),
  getBatchAllocations: (docId) =>
    request(`/batches/allocations/${encodeURIComponent(docId)}`),
  recordSalesReturn: (payload) =>
    request('/batches/returns', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  recordBatchLoss: (payload) =>
    request('/batches/losses', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  reconcileBatches: (payload = { mode: 'CHECK' }) =>
    request('/batches/reconcile', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getBatchReports: () => request('/batches/reports'),
  updateBatchAlertConfig: (cfg) =>
    request('/batches/alerts/config', {
      method: 'PUT',
      body: JSON.stringify(cfg),
    }),
};
