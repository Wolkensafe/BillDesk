-- supabase/tests/database/05_per_org_uniqueness.sql
-- Section 3.3 Test Cases E: Per-Organization Uniqueness
-- Tests 22 to 23

BEGIN;

SELECT plan(6);

-- 22. Both organizations can have INV-0001 and PRD-0001 without conflict
SELECT is(
    (SELECT count(*)::int FROM invoices WHERE doc_no = 'INV-0001'),
    2,
    'Both Org A and Org B possess an invoice with doc_no INV-0001 simultaneously'
);

SELECT is(
    (SELECT count(*)::int FROM products WHERE product_code = 'PRD-0001'),
    2,
    'Both Org A and Org B possess a product with code PRD-0001 simultaneously'
);

-- Duplicate doc_no within the SAME organization is rejected
SELECT throws_ok(
    $$INSERT INTO invoices (id, organization_id, customer_id, doc_no, doc_type, customer_name, doc_date, total, balance_due, status)
      VALUES (gen_random_uuid(), 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a3333333-0000-0000-0000-000000000001', 'INV-0001', 'INVOICE', 'Alpha Customer X', '2026-01-01', 100, 100, 'unpaid')$$,
    NULL,
    'Duplicate invoice doc_no within Org A is rejected by unique constraint'
);

-- Duplicate product_code within the SAME organization is rejected
SELECT throws_ok(
    $$INSERT INTO products (id, organization_id, name, product_code, price, stock_qty)
      VALUES (gen_random_uuid(), 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Another Widget', 'PRD-0001', 200, 10)$$,
    NULL,
    'Duplicate product_code within Org A is rejected by unique constraint'
);

-- 23. Counters in Org A do not affect Org B numbering
-- Alice is in Org A
SELECT set_test_user('00000000-0000-0000-0000-000000000001');

SELECT is(
    (SELECT get_next_doc_number('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'INVOICE')),
    'INV-0002',
    'Next document number in Org A is INV-0002'
);

-- Carol is in Org B
SELECT set_test_user('00000000-0000-0000-0000-000000000003');

SELECT is(
    (SELECT get_next_doc_number('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'INVOICE')),
    'INV-0002',
    'Next document number in Org B remains INV-0002 independently'
);

SELECT finish();

ROLLBACK;
