-- supabase/tests/database/03_multi_org.sql
-- Section 3.3 Test Cases C: Multi-Organization User
-- Tests 14 to 15

BEGIN;

SELECT plan(6);

-- Dave is Admin in Org A, but Employee in Org B.
-- User ID: 00000000-0000-0000-0000-000000000004

SELECT set_test_user('00000000-0000-0000-0000-000000000004');

-- 14. Dave with active org query = Org A sees only Org A rows
SELECT is(
    (SELECT count(*)::int FROM invoices WHERE organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    1,
    'Dave sees 1 invoice in Org A'
);

-- Dave with active org query = Org B sees only Org B rows
SELECT is(
    (SELECT count(*)::int FROM invoices WHERE organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
    1,
    'Dave sees 1 invoice in Org B'
);

-- Dave queries invoices without org filter - RLS returns only rows from orgs where he is an active member
SELECT is(
    (SELECT count(*)::int FROM invoices),
    2,
    'Dave sees total 2 invoices (1 from Org A, 1 from Org B)'
);

-- 15. Dave's permissions differ per organization:
-- In Org A, Dave is Admin -> has permission for settings manage_organization
SELECT is(
    (SELECT has_permission('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'settings', 'manage_organization')),
    true,
    'Dave in Org A has Admin rights (settings manage_organization = true)'
);

-- In Org B, Dave is Employee -> denied permission for settings manage_organization
SELECT is(
    (SELECT has_permission('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'settings', 'manage_organization')),
    false,
    'Dave in Org B has Employee rights only (settings manage_organization = false)'
);

-- Dave attempts to update settings in Org B (fails RLS check)
WITH updated_b AS (
    UPDATE settings 
    SET value = 'Hacked Company' 
    WHERE organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
    RETURNING key
)
SELECT is(
    (SELECT count(*)::int FROM updated_b),
    0,
    'Dave UPDATE settings in Org B affects 0 rows due to employee role'
);

SELECT finish();

ROLLBACK;
