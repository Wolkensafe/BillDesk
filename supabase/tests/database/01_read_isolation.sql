-- supabase/tests/database/01_read_isolation.sql
-- Section 3.3 Test Cases A: Read Isolation
-- Tests 1 to 7

BEGIN;

SELECT plan(15);

-- 1. Test Alice (Org A Admin) sees only Org A rows
SELECT set_test_user('00000000-0000-0000-0000-000000000001');

SELECT is(
    (SELECT count(*)::int FROM customers WHERE organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
    0,
    'Alice sees 0 customers from Org B'
);

SELECT is(
    (SELECT count(*)::int FROM products WHERE organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
    0,
    'Alice sees 0 products from Org B'
);

SELECT is(
    (SELECT count(*)::int FROM invoices WHERE organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
    0,
    'Alice sees 0 invoices from Org B'
);

SELECT is(
    (SELECT count(*)::int FROM invoice_items WHERE organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
    0,
    'Alice sees 0 invoice items from Org B'
);

SELECT is(
    (SELECT count(*)::int FROM estimates WHERE organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
    0,
    'Alice sees 0 estimates from Org B'
);

SELECT is(
    (SELECT count(*)::int FROM memos WHERE organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
    0,
    'Alice sees 0 memos from Org B'
);

-- 2. Test Carol (Org B Admin) sees only Org B rows
SELECT set_test_user('00000000-0000-0000-0000-000000000003');

SELECT is(
    (SELECT count(*)::int FROM customers WHERE organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    0,
    'Carol sees 0 customers from Org A'
);

SELECT is(
    (SELECT count(*)::int FROM invoices WHERE organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    0,
    'Carol sees 0 invoices from Org A'
);

-- 3. Grace (no membership) sees zero rows on every table
SELECT set_test_user('00000000-0000-0000-0000-000000000007');

SELECT is(
    (SELECT count(*)::int FROM customers),
    0,
    'Grace (no org) sees 0 customers across all orgs'
);

SELECT is(
    (SELECT count(*)::int FROM invoices),
    0,
    'Grace (no org) sees 0 invoices across all orgs'
);

-- 4. Anon role has permission denied or zero rows on every table
SELECT set_test_anon();

SELECT throws_ok(
    'SELECT count(*) FROM customers',
    NULL,
    'Anon is denied permission on customers table'
);

-- 5. Alice queries by an Org B row''s exact ID: returns zero rows
SELECT set_test_user('00000000-0000-0000-0000-000000000001');

SELECT is(
    (SELECT count(*)::int FROM invoices WHERE id = 'b5555555-0000-0000-0000-000000000001'),
    0,
    'Alice querying Org B invoice by exact ID returns 0 rows'
);

-- 6. count(*), sum(total) and aggregates for Alice include only Org A
SELECT is(
    (SELECT sum(total)::numeric FROM invoices),
    500.00::numeric,
    'Alice sum(total) invoices aggregates ONLY Org A (500.00, not 1250.00)'
);

SELECT is(
    (SELECT count(*)::int FROM invoices),
    1,
    'Alice count(*) invoices counts ONLY Org A (1 row)'
);

-- 7. Views and RPCs return only caller''s organization
SELECT is(
    (SELECT total_invoices::int FROM v_dashboard_summary WHERE organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    1,
    'Alice v_dashboard_summary sees Org A total_invoices = 1'
);

SELECT finish();

ROLLBACK;
