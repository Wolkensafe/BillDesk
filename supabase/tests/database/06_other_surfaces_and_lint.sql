-- supabase/tests/database/06_other_surfaces_and_lint.sql
-- Section 3.3 Test Cases F & 3.4 Automatic Safeguards / Lint Tests
-- Tests 24 to 27 & Lint checks

BEGIN;

SELECT plan(8);

-- 26. Audit logs isolation: Alice can see only Org A audit logs
SELECT set_test_user('00000000-0000-0000-0000-000000000001');

SELECT is(
    (SELECT count(*)::int FROM audit_logs WHERE organization_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
    0,
    'Alice sees 0 audit logs from Org B'
);

SELECT is(
    (SELECT count(*)::int FROM audit_logs WHERE organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
    1,
    'Alice sees exactly 1 audit log from Org A'
);

-- Alice cannot UPDATE or DELETE any audit log
WITH updated_log AS (
    UPDATE audit_logs 
    SET action = 'tampered' 
    WHERE organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
    RETURNING id
)
SELECT is(
    (SELECT count(*)::int FROM updated_log),
    0,
    'Alice UPDATE audit_logs affects 0 rows (append-only table)'
);

WITH deleted_log AS (
    DELETE FROM audit_logs 
    WHERE organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
    RETURNING id
)
SELECT is(
    (SELECT count(*)::int FROM deleted_log),
    0,
    'Alice DELETE audit_logs affects 0 rows (append-only table)'
);

-- 3.4 Schema Lint: All public tables (excluding system allowlist) MUST have organization_id
RESET ROLE;

SELECT is(
    (
        SELECT count(*)::int
        FROM information_schema.tables t
        WHERE t.table_schema = 'public' 
          AND t.table_type = 'BASE TABLE'
          AND t.table_name NOT IN ('organizations', 'role_permissions')
          AND NOT EXISTS (
              SELECT 1 
              FROM information_schema.columns c
              WHERE c.table_schema = 'public' 
                AND c.table_name = t.table_name 
                AND c.column_name = 'organization_id'
          )
    ),
    0,
    'Lint: 100% of business tables possess an organization_id column'
);

-- 3.4 Schema Lint: All public tables MUST have RLS enabled
SELECT is(
    (
        SELECT count(*)::int
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' 
          AND c.relkind = 'r'
          AND NOT c.relrowsecurity
    ),
    0,
    'Lint: 100% of tables have Row Level Security ENABLED'
);

-- 3.4 Schema Lint: All public tables MUST have RLS forced
SELECT is(
    (
        SELECT count(*)::int
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' 
          AND c.relkind = 'r'
          AND NOT c.relforcerowsecurity
    ),
    0,
    'Lint: 100% of tables have Row Level Security FORCED'
);

-- 3.4 Security Definer Functions Lint: All SECURITY DEFINER functions MUST have search_path set to ''
SELECT is(
    (
        SELECT count(*)::int
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.prosecdef = true
          AND NOT ('search_path=""' = ANY (coalesce(p.proconfig, ARRAY[]::text[])))
    ),
    0,
    'Lint: 100% of SECURITY DEFINER functions have SET search_path = '''''
);

SELECT finish();

ROLLBACK;
