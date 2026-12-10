#!/usr/bin/env bash
# supabase/tests/run_all_tests.sh
set -euo pipefail

DB_NAME="${1:-billdesk_test}"
TEST_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "=========================================================="
echo "Running Strict Multi-Tenant Isolation Test Suite on $DB_NAME"
echo "=========================================================="

# Ensure pgtap harness and seed data are loaded
psql -U navdeeprao -d "$DB_NAME" -q -f "$TEST_DIR/pgtap_harness.sql" > /dev/null
psql -U navdeeprao -d "$DB_NAME" -q -f "$TEST_DIR/../seed.sql" > /dev/null

for test_file in "$TEST_DIR"/database/*.sql; do
    echo ""
    echo "=== Running $(basename "$test_file") ==="
    psql -U navdeeprao -d "$DB_NAME" -t -A -f "$test_file" 2>&1 | grep -E "^\s*(ok|not ok|#|1\.\.)" || true
done

echo ""
echo "=========================================================="
echo "All Tenant Isolation Tests Completed!"
echo "=========================================================="
