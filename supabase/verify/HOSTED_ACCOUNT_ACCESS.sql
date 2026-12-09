-- Run in the hosted SQL Editor. Catalogs only: no user rows, secrets, or DDL.
BEGIN TRANSACTION READ ONLY;

WITH wanted(name) AS (
  VALUES ('profiles'), ('posts'), ('spaces'), ('follows'), ('space_members')
), api_role(name) AS (VALUES ('anon'), ('authenticated'))
SELECT w.name AS table_name, r.name AS api_role,
       c.oid IS NOT NULL AS table_exists,
       has_schema_privilege(r.name::name, 'public', 'USAGE') AS schema_usage,
       c.relrowsecurity AS rls_enabled,
       c.relforcerowsecurity AS rls_forced,
       has_table_privilege(r.name::name, c.oid, 'SELECT') AS table_select,
       has_table_privilege(r.name::name, c.oid, 'INSERT') AS table_insert,
       has_table_privilege(r.name::name, c.oid, 'UPDATE') AS table_update,
       (SELECT array_agg(a.attname ORDER BY a.attnum)
        FROM pg_attribute a
        WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
          AND has_column_privilege(r.name::name, c.oid, a.attnum, 'SELECT')) AS readable_columns
FROM wanted w CROSS JOIN api_role r
LEFT JOIN pg_class c ON c.oid = to_regclass(format('public.%I', w.name))
ORDER BY w.name, r.name;

SELECT tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename IN ('profiles', 'posts', 'spaces', 'follows', 'space_members')
ORDER BY tablename, policyname;

SELECT p.oid::regprocedure::text AS policy_helper,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname IN ('can_see_post', 'is_space_member', 'is_blocked_by')
ORDER BY 1;

ROLLBACK;
