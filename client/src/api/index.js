const API_BASE = '/api';

async function request(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  const token = localStorage.getItem('billdesk_auth_token');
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
  approveOrg: (token) => request(`/auth/approve?token=${encodeURIComponent(token)}`),
  rejectOrg: (token, reason = '') =>
    request(`/auth/reject?token=${encodeURIComponent(token)}${reason ? `&reason=${encodeURIComponent(reason)}` : ''}`),

  // Status & Health
  getStatus: () => request('/status'),

  // Settings
  getSettings: () => request('/settings'),
  updateSettings: (settings) =>
    request('/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  // Dashboard
  getDashboard: () => request('/dashboard'),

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
  getDocuments: (type = '') =>
    request(`/documents${type ? `?type=${encodeURIComponent(type)}` : ''}`),
  getDocument: (id) => request(`/documents/${encodeURIComponent(id)}`),
  createDocument: (doc) =>
    request('/documents', {
      method: 'POST',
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
};
