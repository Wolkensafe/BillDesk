-- supabase/tests/database/02_write_isolation.sql
-- Section 3.3 Test Cases B: Write Isolation
-- Tests 8 to 13

BEGIN;

SELECT plan(8);

-- Set active user to Alice (Org A Admin)
SELECT set_test_user('00000000-0000-0000-0000-000000000001');

-- 8. Alice INSERTs a row with Org B's organization_id: rejected by RLS WITH CHECK
SELECT throws_ok(
    $$INSERT INTO customers (id, organization_id, name, email) 
      VALUES (gen_random_uuid(), 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Evil Customer', 'evil@test.com')$$,
    NULL,
    'Alice INSERT row with Org B organization_id is rejected by RLS WITH CHECK'
);

-- 9. Alice UPDATEs an Org B row: 0 rows affected (RLS filters out Org B row)
WITH updated AS (
    UPDATE customers 
    SET name = 'Hacked Name' 
    WHERE id = 'b3333333-0000-0000-0000-000000000001'
    RETURNING id
)
SELECT is(
    (SELECT count(*)::int FROM updated),
    0,
    'Alice UPDATE on Org B customer affects 0 rows'
);

-- 10. Alice DELETEs an Org B row: 0 rows affected, row still exists
WITH deleted AS (
    DELETE FROM customers 
    WHERE id = 'b3333333-0000-0000-0000-000000000001'
    RETURNING id
)
SELECT is(
    (SELECT count(*)::int FROM deleted),
    0,
    'Alice DELETE on Org B customer affects 0 rows'
);

-- Verify as superuser that Org B customer row still exists unharmed
RESET ROLE;
SELECT is(
    (SELECT count(*)::int FROM customers WHERE id = 'b3333333-0000-0000-0000-000000000001'),
    1,
    'Org B customer row remains completely untouched in the database'
);

-- Switch back to Alice
SELECT set_test_user('00000000-0000-0000-0000-000000000001');

-- 11. Alice tries to change organization_id of her own row to Org B: rejected by immutability trigger
SELECT throws_ok(
    $$UPDATE customers 
      SET organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' 
      WHERE id = 'a3333333-0000-0000-0000-000000000001'$$,
    NULL,
    'Alice modifying organization_id is blocked by immutability trigger'
);

-- 12. Alice inserts an invoice in Org A referencing an Org B customer ID: rejected by composite FK
SELECT throws_ok(
    $$INSERT INTO invoices (id, organization_id, customer_id, doc_no, doc_type, customer_name, doc_date, total, balance_due, status)
      VALUES (gen_random_uuid(), 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b3333333-0000-0000-0000-000000000001', 'INV-9999', 'INVOICE', 'Beta Customer Y', '2026-01-01', 100, 100, 'unpaid')$$,
    NULL,
    'Alice attaching Org B customer to Org A invoice is rejected by composite FK'
);

-- Alice inserts an invoice_item referencing an Org B product: rejected by composite FK
SELECT throws_ok(
    $$INSERT INTO invoice_items (id, organization_id, invoice_id, product_id, product_name, qty, unit_price, line_total)
      VALUES (gen_random_uuid(), 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a5555555-0000-0000-0000-000000000001', 'b4444444-0000-0000-0000-000000000001', 'Beta Gadget', 1, 750, 750)$$,
    NULL,
    'Alice attaching Org B product to Org A invoice_item is rejected by composite FK'
);

-- 13. Alice inserts a stock movement for an Org B product: rejected by composite FK
SELECT throws_ok(
    $$INSERT INTO stock_movements (id, organization_id, product_id, qty_change, reason)
      VALUES (gen_random_uuid(), 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'b4444444-0000-0000-0000-000000000001', 10, 'Fraudulent adjustment')$$,
    NULL,
    'Alice creating stock movement for Org B product is rejected by composite FK'
);

SELECT finish();

ROLLBACK;
