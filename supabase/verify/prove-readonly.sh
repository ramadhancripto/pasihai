#!/bin/bash
# Proof that HOSTED_READONLY_SCHEMA_COMPARE.sql performs no writes. LOCAL ONLY (127.0.0.1).
# 1) static scan of every statement outside comments; 2) runtime: WAL position, transaction id
#    and a full schema fingerprint before/after on a local DB built from the same migrations.
set -u; cd "$(dirname "$0")/../.."
F=supabase/verify/HOSTED_READONLY_SCHEMA_COMPARE.sql; DB=${1:-pasihai_verify}; P="psql -h 127.0.0.1 -p 54329 -U postgres -d $DB -XAt"
echo "== 1. static scan ($F, sha256 $(sha256sum $F | cut -c1-16))"
CODE=$(sed -e 's/--.*$//' $F)                     # strip comments
echo "top-level statements:"; echo "$CODE" | tr '\n' ' ' | tr ';' '\n' | sed 's/^ *//' | grep -v '^$' | awk '{print "  - " toupper($1) " " toupper($2) " " toupper($3)}'
BAD=$(echo "$CODE" | grep -inwE 'insert|update|delete|merge|alter|drop|create|truncate|grant|revoke|comment|copy|vacuum|analyze|cluster|reindex|refresh|lock|call|do|execute|prepare|listen|notify|security|set_config|nextval|setval|pg_terminate_backend|pg_cancel_backend|lo_[a-z]+|dblink|pg_read_file|pg_ls_dir' | grep -viE "privilege_type|has_table_privilege\('(anon|authenticated)', c.oid, '(insert|update|delete)'\)|'(insert|update|delete)', has_table_privilege|security_definer|has_function_privilege\('(anon|authenticated)', p.oid, 'EXECUTE'\)|'EXECUTE'\)")
if [ -n "$BAD" ]; then echo "UNEXPECTED KEYWORDS:"; echo "$BAD"; else echo "no write/DDL/privilege/side-effect keyword outside the privilege-CHECK expressions listed below:"; echo "$CODE" | grep -noE "has_(table|function)_privilege\('[a-z]+', [a-z.]+, '[A-Z]+'\)|privilege_type = 'EXECUTE'" | sort -u | sed 's/^/  (read-only check) line /'; fi
echo "== 2. runtime on local $DB"
fp() { $P -c "select md5(string_agg(x, '|' order by x)) from (select 'c:'||c.oid::regclass||':'||c.relkind::text||c.relrowsecurity::text from pg_class c union all select 'p:'||p.oid::regprocedure||md5(p.prosrc)||coalesce(p.proacl::text,'') from pg_proc p union all select 'pol:'||schemaname||tablename||policyname||coalesce(qual,'')||coalesce(with_check,'') from pg_policies union all select 'acl:'||c.oid::regclass||coalesce(c.relacl::text,'') from pg_class c) s(x)"; }
B_FP=$(fp); B_LSN=$($P -c "select pg_current_wal_insert_lsn()"); B_XID=$($P -c "select txid_current_snapshot()")
OUT=$($P -v ON_ERROR_STOP=1 -c "\i $F" 2>&1); RC=$?
ASSIGNED=$($P -c "begin transaction read only; $(sed -n '/SELECT jsonb_build_object/,/AS snapshot;/p' $F) select coalesce(txid_current_if_assigned()::text,'none'); rollback;" | tail -2 | head -1)
A_FP=$(fp); A_LSN=$($P -c "select pg_current_wal_insert_lsn()")
echo "script exit code: $RC; output: $(echo "$OUT" | grep -c snapshot >/dev/null; echo "$OUT" | head -c 120)…"
echo "transaction id assigned inside the script's transaction: $ASSIGNED   (none = no write was ever attempted)"
echo "schema fingerprint before: $B_FP"; echo "schema fingerprint after:  $A_FP   $([ "$B_FP" = "$A_FP" ] && echo IDENTICAL || echo CHANGED)"
echo "WAL insert position before: $B_LSN  after: $A_LSN   (WAL is cluster-wide: only meaningful when nothing else runs)"
echo "== 3. the read-only transaction refuses writes (demonstration on local)"
$P -c "begin transaction read only; create table public.__ro_probe(x int);" 2>&1 | grep -o "cannot execute .* in a read-only transaction"
$P -c "begin transaction read only; update public.profiles set display_name = display_name where false;" 2>&1 | grep -o "cannot execute .* in a read-only transaction"
