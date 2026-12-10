-- supabase/seed.sql
-- Deterministic test seed fixture for BillDesk multi-tenant testing
-- Organizations:
-- Org A: aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa
-- Org B: bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb

-- Users:
-- alice: 00000000-0000-0000-0000-000000000001 (Admin / Owner Org A)
-- bob:   00000000-0000-0000-0000-000000000002 (Employee Org A: Standard Staff)
-- carol: 00000000-0000-0000-0000-000000000003 (Admin / Owner Org B)
-- dave:  00000000-0000-0000-0000-000000000004 (Admin Org A, Employee Org B)
-- erin:  00000000-0000-0000-0000-000000000005 (Custom Role in Org A: Inventory View Only)
-- frank: 00000000-0000-0000-0000-000000000006 (Deactivated member of Org A)
-- grace: 00000000-0000-0000-0000-000000000007 (No memberships)

BEGIN;

-- 1. Insert Organizations
INSERT INTO organizations (id, org_name, email, status) VALUES
('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Organization Alpha', 'alpha@org.test', 'APPROVED'),
('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Organization Beta', 'beta@org.test', 'APPROVED')
ON CONFLICT (id) DO NOTHING;

-- 2. Insert Roles
-- System Admin / Owner roles
INSERT INTO roles (id, organization_id, name, is_system) VALUES
('a0000001-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'owner', true),
('a0000001-0000-0000-0000-000000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'employee', true),
('a0000001-0000-0000-0000-000000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'inventory_viewer', false),
('b0000001-0000-0000-0000-000000000001', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'owner', true),
('b0000001-0000-0000-0000-000000000002', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'employee', true)
ON CONFLICT (id) DO NOTHING;

-- Permissions for Org A Employee (Standard permissions: can view/create invoices, but cannot delete invoices, cannot view/edit settings)
INSERT INTO role_permissions (role_id, module_key, action_key) VALUES
('a0000001-0000-0000-0000-000000000002', 'invoices', 'view'),
('a0000001-0000-0000-0000-000000000002', 'invoices', 'create'),
('a0000001-0000-0000-0000-000000000002', 'inventory', 'view'),
('a0000001-0000-0000-0000-000000000002', 'customers', 'view'),
('a0000001-0000-0000-0000-000000000002', 'customers', 'create')
ON CONFLICT DO NOTHING;

-- Permissions for Org A Inventory Viewer (Erin: only inventory view)
INSERT INTO role_permissions (role_id, module_key, action_key) VALUES
('a0000001-0000-0000-0000-000000000003', 'inventory', 'view')
ON CONFLICT DO NOTHING;

-- Permissions for Org B Employee
INSERT INTO role_permissions (role_id, module_key, action_key) VALUES
('b0000001-0000-0000-0000-000000000002', 'invoices', 'view'),
('b0000001-0000-0000-0000-000000000002', 'inventory', 'view')
ON CONFLICT DO NOTHING;

-- 3. Insert Org Members
INSERT INTO org_members (id, organization_id, user_id, role_id, name, email, status) VALUES
('a1111111-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '00000000-0000-0000-0000-000000000001', 'a0000001-0000-0000-0000-000000000001', 'Alice Admin', 'alice@alpha.test', 'active'),
('a1111111-0000-0000-0000-000000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '00000000-0000-0000-0000-000000000002', 'a0000001-0000-0000-0000-000000000002', 'Bob Employee', 'bob@alpha.test', 'active'),
('b1111111-0000-0000-0000-000000000003', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '00000000-0000-0000-0000-000000000003', 'b0000001-0000-0000-0000-000000000001', 'Carol Admin', 'carol@beta.test', 'active'),
('a1111111-0000-0000-0000-000000000004', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '00000000-0000-0000-0000-000000000004', 'a0000001-0000-0000-0000-000000000001', 'Dave Multi', 'dave@corp.test', 'active'),
('b1111111-0000-0000-0000-000000000004', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '00000000-0000-0000-0000-000000000004', 'b0000001-0000-0000-0000-000000000002', 'Dave Multi', 'dave@corp.test', 'active'),
('a1111111-0000-0000-0000-000000000005', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '00000000-0000-0000-0000-000000000005', 'a0000001-0000-0000-0000-000000000003', 'Erin Viewer', 'erin@alpha.test', 'active'),
('a1111111-0000-0000-0000-000000000006', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '00000000-0000-0000-0000-000000000006', 'a0000001-0000-0000-0000-000000000002', 'Frank Deactivated', 'frank@alpha.test', 'deactivated')
ON CONFLICT (id) DO NOTHING;

-- 4. Insert Settings
INSERT INTO settings (organization_id, key, value) VALUES
('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'company_name', 'Alpha Corp'),
('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'company_name', 'Beta LLC')
ON CONFLICT (organization_id, key) DO UPDATE SET value = EXCLUDED.value;

-- 5. Insert Customers
INSERT INTO customers (id, organization_id, name, email, phone) VALUES
('a3333333-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Alpha Customer X', 'cx_alpha@test.com', '9876543210'),
('b3333333-0000-0000-0000-000000000001', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Beta Customer Y', 'cy_beta@test.com', '9876543211')
ON CONFLICT (id) DO NOTHING;

-- 6. Insert Products
INSERT INTO products (id, organization_id, name, product_code, price, stock_qty) VALUES
('a4444444-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Alpha Widget', 'PRD-0001', 500.00, 100),
('b4444444-0000-0000-0000-000000000001', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Beta Gadget', 'PRD-0001', 750.00, 50)
ON CONFLICT (id) DO NOTHING;

-- 7. Insert Invoices (Notice duplicate INV-0001 doc_no across orgs!)
INSERT INTO invoices (id, organization_id, customer_id, doc_no, doc_type, customer_name, doc_date, total, balance_due, status) VALUES
('a5555555-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a3333333-0000-0000-0000-000000000001', 'INV-0001', 'INVOICE', 'Alpha Customer X', '2026-01-01', 500.00, 0, 'paid'),
('b5555555-0000-0000-0000-000000000001', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b3333333-0000-0000-0000-000000000001', 'INV-0001', 'INVOICE', 'Beta Customer Y', '2026-01-01', 750.00, 750.00, 'unpaid')
ON CONFLICT (id) DO NOTHING;

-- 8. Insert Invoice Items
INSERT INTO invoice_items (id, organization_id, invoice_id, product_id, product_name, qty, unit_price, line_total) VALUES
('a6666666-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a5555555-0000-0000-0000-000000000001', 'a4444444-0000-0000-0000-000000000001', 'Alpha Widget', 1, 500.00, 500.00),
('b6666666-0000-0000-0000-000000000001', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b5555555-0000-0000-0000-000000000001', 'b4444444-0000-0000-0000-000000000001', 'Beta Gadget', 1, 750.00, 750.00)
ON CONFLICT (id) DO NOTHING;

-- 9. Insert Stock Movements
INSERT INTO stock_movements (id, organization_id, product_id, qty_change, reason) VALUES
('a7777777-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a4444444-0000-0000-0000-000000000001', 100, 'Initial Stock'),
('b7777777-0000-0000-0000-000000000001', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b4444444-0000-0000-0000-000000000001', 50, 'Initial Stock')
ON CONFLICT (id) DO NOTHING;

-- 10. Insert Estimates
INSERT INTO estimates (id, organization_id, customer_id, doc_no, customer_name, doc_date, total, status) VALUES
('a8888888-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a3333333-0000-0000-0000-000000000001', 'EST-0001', 'Alpha Customer X', '2026-01-01', 500.00, 'accepted'),
('b8888888-0000-0000-0000-000000000001', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b3333333-0000-0000-0000-000000000001', 'EST-0001', 'Beta Customer Y', '2026-01-01', 750.00, 'sent')
ON CONFLICT (id) DO NOTHING;

-- 11. Insert Memos
INSERT INTO memos (id, organization_id, doc_no, title, doc_date) VALUES
('a9999999-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'MEM-0001', 'Alpha Operations Memo', '2026-01-01'),
('b9999999-0000-0000-0000-000000000001', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'MEM-0001', 'Beta Operations Memo', '2026-01-01')
ON CONFLICT (id) DO NOTHING;

-- 12. Insert Sequences
INSERT INTO sequences (organization_id, doc_type, next_no) VALUES
('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'invoice', 2),
('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'invoice', 2)
ON CONFLICT (organization_id, doc_type) DO NOTHING;

-- 13. Insert Approvals
INSERT INTO approvals (id, organization_id, title, requested_by, status) VALUES
('aaaa2222-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Alpha Discount Approval', 'Bob Employee', 'PENDING'),
('bbbb2222-0000-0000-0000-000000000001', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Beta Refund Approval', 'Dave Multi', 'PENDING')
ON CONFLICT (id) DO NOTHING;

-- 14. Insert Audit Logs
INSERT INTO audit_logs (id, organization_id, action, actor_id, details) VALUES
('aaaa3333-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'create_invoice', '00000000-0000-0000-0000-000000000001', '{"doc_no":"INV-0001"}'::jsonb),
('bbbb3333-0000-0000-0000-000000000001', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'create_invoice', '00000000-0000-0000-0000-000000000003', '{"doc_no":"INV-0001"}'::jsonb)
ON CONFLICT (id) DO NOTHING;

COMMIT;
