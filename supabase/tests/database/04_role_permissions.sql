-- supabase/tests/database/04_role_permissions.sql
-- Section 3.3 Test Cases D: Role and Permission Enforcement
-- Tests 16 to 21

BEGIN;

SELECT plan(10);

-- 16. Bob (Employee of Org A): cannot read settings, cannot delete invoices
SELECT set_test_user('00000000-0000-0000-0000-000000000002');

SELECT is(
    (SELECT count(*)::int FROM settings WHERE organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    0,
    'Bob (Employee) cannot view settings (0 rows returned)'
);

WITH bob_deleted_inv AS (
    DELETE FROM invoices 
    WHERE id = 'a5555555-0000-0000-0000-000000000001'
    RETURNING id
)
SELECT is(
    (SELECT count(*)::int FROM bob_deleted_inv),
    0,
    'Bob (Employee) cannot delete invoices (0 rows affected)'
);

-- 17. Erin (Inventory Viewer only): can select products, but cannot insert products
SELECT set_test_user('00000000-0000-0000-0000-000000000005');

SELECT is(
    (SELECT count(*)::int FROM products WHERE organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    1,
    'Erin (Inventory view only) can view products in Org A'
);

SELECT throws_ok(
    $$INSERT INTO products (id, organization_id, name, product_code, price, stock_qty)
      VALUES (gen_random_uuid(), 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'New Gadget', 'PRD-9999', 100, 10)$$,
    NULL,
    'Erin inserting new product is rejected by RLS'
);

SELECT is(
    (SELECT count(*)::int FROM invoices WHERE organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    0,
    'Erin cannot view invoices (0 rows returned)'
);

-- 18. Role changes take effect immediately: grant Erin invoices view permission
RESET ROLE;
INSERT INTO role_permissions (role_id, module_key, action_key) VALUES
('a0000001-0000-0000-0000-000000000003', 'invoices', 'view');

-- Re-test as Erin
SELECT set_test_user('00000000-0000-0000-0000-000000000005');
SELECT is(
    (SELECT count(*)::int FROM invoices WHERE organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    1,
    'Erin immediately gains access to view invoices after permission insert'
);

-- 19. Frank (deactivated) gets zero rows everywhere in Org A
SELECT set_test_user('00000000-0000-0000-0000-000000000006');

SELECT is(
    (SELECT count(*)::int FROM invoices WHERE organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    0,
    'Frank (deactivated) sees 0 invoices in Org A'
);

SELECT is(
    (SELECT count(*)::int FROM products WHERE organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    0,
    'Frank (deactivated) sees 0 products in Org A'
);

-- 20. Admin of Org A (Alice) cannot manage memberships of Org B
SELECT set_test_user('00000000-0000-0000-0000-000000000001');

SELECT is(
    (SELECT count(*)::int FROM org_members WHERE organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
    0,
    'Alice cannot view or manage org_members of Org B'
);

-- 21. Last Admin protection trigger: Alice cannot demote/delete the last admin of Org A
-- Note: Org A has Alice and Dave as owner. If we update Dave to employee, Alice is now the sole admin.
RESET ROLE;
UPDATE org_members 
SET role_id = 'a0000001-0000-0000-0000-000000000002' 
WHERE user_id = '00000000-0000-0000-0000-000000000004' AND organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

-- Now try to delete Alice (the last admin of Org A)
SELECT throws_ok(
    $$DELETE FROM org_members WHERE user_id = '00000000-0000-0000-0000-000000000001' AND organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'$$,
    NULL,
    'Deleting the last admin of an organization is blocked by trigger'
);

SELECT finish();

ROLLBACK;
