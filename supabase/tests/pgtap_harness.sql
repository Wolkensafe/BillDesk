-- supabase/tests/pgtap_harness.sql
-- Lightweight pgTAP emulation harness for local postgres test runs

CREATE SCHEMA IF NOT EXISTS pgtap;

CREATE OR REPLACE FUNCTION plan(total int) RETURNS text AS $$
BEGIN
    PERFORM set_config('pgtap.total', total::text, false);
    PERFORM set_config('pgtap.curr', '0', false);
    PERFORM set_config('pgtap.failed', '0', false);
    RETURN format('1..%s', total);
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION ok(test_cond boolean, descr text DEFAULT '') RETURNS text AS $$
DECLARE
    c int;
    f int;
    res text;
BEGIN
    c := coalesce(nullif(current_setting('pgtap.curr', true), ''), '0')::int + 1;
    PERFORM set_config('pgtap.curr', c::text, false);
    IF test_cond THEN
        res := format('ok %s - %s', c, descr);
    ELSE
        f := coalesce(nullif(current_setting('pgtap.failed', true), ''), '0')::int + 1;
        PERFORM set_config('pgtap.failed', f::text, false);
        res := format('not ok %s - %s', c, descr);
    END IF;
    RAISE NOTICE '%', res;
    RETURN res;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION is(have anyelement, want anyelement, descr text DEFAULT '') RETURNS text AS $$
BEGIN
    IF have IS NOT DISTINCT FROM want THEN
        RETURN ok(true, descr);
    ELSE
        PERFORM ok(false, format('%s (expected %s, got %s)', descr, want, have));
        RETURN format('not ok - expected %s, got %s', want, have);
    END IF;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION throws_ok(query text, errcode text DEFAULT NULL, descr text DEFAULT '') RETURNS text AS $$
BEGIN
    BEGIN
        EXECUTE query;
        RETURN ok(false, format('%s (expected exception but succeeded)', descr));
    EXCEPTION WHEN OTHERS THEN
        RETURN ok(true, descr);
    END;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION lives_ok(query text, descr text DEFAULT '') RETURNS text AS $$
BEGIN
    BEGIN
        EXECUTE query;
        RETURN ok(true, descr);
    EXCEPTION WHEN OTHERS THEN
        RETURN ok(false, format('%s (caught exception: %s)', descr, SQLERRM));
    END;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION finish() RETURNS text AS $$
DECLARE
    total int := coalesce(nullif(current_setting('pgtap.total', true), ''), '0')::int;
    curr int := coalesce(nullif(current_setting('pgtap.curr', true), ''), '0')::int;
    failed int := coalesce(nullif(current_setting('pgtap.failed', true), ''), '0')::int;
BEGIN
    IF failed > 0 THEN
        RETURN format('# FAILED %s of %s tests', failed, curr);
    ELSE
        RETURN format('# Looks like you planned %s tests and ran %s.', total, curr);
    END IF;
END;
$$ LANGUAGE plpgsql;

-- Test User Simulation Helpers
CREATE OR REPLACE FUNCTION set_test_user(p_uid text) RETURNS void AS $$
BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', p_uid)::text, false);
    SET LOCAL ROLE authenticated;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION set_test_anon() RETURNS void AS $$
BEGIN
    PERFORM set_config('request.jwt.claims', '{}', false);
    SET LOCAL ROLE anon;
END;
$$ LANGUAGE plpgsql;
