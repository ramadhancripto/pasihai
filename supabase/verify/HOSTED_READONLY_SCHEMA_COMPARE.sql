-- ══════════════════════════════════════════════════════════════
-- PASIHAI — HOSTED SCHEMA SNAPSHOT (STRICTLY READ-ONLY)
--
-- Purpose: describe the hosted schema so it can be compared with the local
-- migration chain (001…064) BEFORE anything is applied anywhere.
--
-- Guarantees:
--   • The whole script runs inside  BEGIN TRANSACTION READ ONLY … ROLLBACK.
--     PostgreSQL refuses every write in such a transaction
--     ("cannot execute … in a read-only transaction"), and ROLLBACK ends it.
--   • Only SELECT statements on system catalogs (pg_catalog,
--     information_schema). No DO blocks, no function calls with side effects,
--     no temporary tables, no SET of persistent settings.
--   • No user data is read: no rows from public.*, auth.* or storage.objects.
--     Table sizes are the planner estimate pg_class.reltuples only.
--   • No secrets: function bodies are returned as md5 hashes, not text.
--     Policy expressions are returned as text (they contain only SQL).
--
-- Output: ONE row, ONE column "snapshot" (JSON). Copy that cell into
--   supabase/verify/hosted-snapshot.json
-- and run:  node supabase/verify/hosted-schema-compare.mjs
-- ══════════════════════════════════════════════════════════════

BEGIN TRANSACTION READ ONLY;

SELECT jsonb_build_object(
  'generated_at', now(),
  'server_version', current_setting('server_version'),

  -- Tables in public: columns (name, type, nullability, default present), RLS flags, row estimate
  'tables', (
    SELECT coalesce(jsonb_object_agg(c.relname, jsonb_build_object(
      'rls', c.relrowsecurity,
      'force_rls', c.relforcerowsecurity,
      'row_estimate', c.reltuples::bigint,
      'columns', (
        SELECT jsonb_agg(jsonb_build_object(
                 'name', a.attname,
                 'type', format_type(a.atttypid, a.atttypmod),
                 'not_null', a.attnotnull,
                 'has_default', a.atthasdef) ORDER BY a.attnum)
        FROM pg_attribute a
        WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped)
    )), '{}'::jsonb)
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
  ),

  -- Constraints (check, unique, foreign key, primary key) in public
  'constraints', (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'table', cl.relname, 'name', co.conname, 'type', co.contype,
      'def', pg_get_constraintdef(co.oid)) ORDER BY cl.relname, co.conname), '[]'::jsonb)
    FROM pg_constraint co
    JOIN pg_class cl ON cl.oid = co.conrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace
    WHERE n.nspname = 'public'
  ),

  -- RLS policies in public and on storage.objects
  'policies', (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'schema', p.schemaname, 'table', p.tablename, 'name', p.policyname,
      'cmd', p.cmd, 'permissive', p.permissive, 'roles', p.roles,
      'using', p.qual, 'check', p.with_check) ORDER BY p.schemaname, p.tablename, p.policyname), '[]'::jsonb)
    FROM pg_policies p
    WHERE p.schemaname IN ('public', 'storage')
  ),

  -- Functions in public: signature, SECURITY DEFINER, config (search_path), body hash, EXECUTE rights
  'functions', (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'signature', p.oid::regprocedure::text,
      'security_definer', p.prosecdef,
      'config', p.proconfig,
      'body_md5', md5(p.prosrc),
      'exec_anon', has_function_privilege('anon', p.oid, 'EXECUTE'),
      'exec_authenticated', has_function_privilege('authenticated', p.oid, 'EXECUTE'),
      'exec_public', EXISTS (
        SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
        WHERE x.grantee = 0 AND x.privilege_type = 'EXECUTE')
    ) ORDER BY p.oid::regprocedure::text), '[]'::jsonb)
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prokind = 'f'
  ),

  -- Table privileges of the API roles
  'table_grants', (
    SELECT coalesce(jsonb_object_agg(c.relname, jsonb_build_object(
      'anon', jsonb_build_object(
        'select', has_table_privilege('anon', c.oid, 'SELECT'),
        'insert', has_table_privilege('anon', c.oid, 'INSERT'),
        'update', has_table_privilege('anon', c.oid, 'UPDATE'),
        'delete', has_table_privilege('anon', c.oid, 'DELETE')),
      'authenticated', jsonb_build_object(
        'select', has_table_privilege('authenticated', c.oid, 'SELECT'),
        'insert', has_table_privilege('authenticated', c.oid, 'INSERT'),
        'update', has_table_privilege('authenticated', c.oid, 'UPDATE'),
        'delete', has_table_privilege('authenticated', c.oid, 'DELETE'))
    )), '{}'::jsonb)
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v')
  ),

  -- Triggers on public tables and on auth.users (signup trigger)
  'triggers', (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'schema', n.nspname, 'table', c.relname, 'name', t.tgname,
      'function', t.tgfoid::regproc::text, 'enabled', t.tgenabled) ORDER BY n.nspname, c.relname, t.tgname), '[]'::jsonb)
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE NOT t.tgisinternal AND (n.nspname = 'public' OR (n.nspname = 'auth' AND c.relname = 'users'))
  ),

  -- Indexes in public (names + definition)
  'indexes', (
    SELECT coalesce(jsonb_agg(jsonb_build_object('table', i.tablename, 'name', i.indexname, 'def', i.indexdef)
           ORDER BY i.tablename, i.indexname), '[]'::jsonb)
    FROM pg_indexes i WHERE i.schemaname = 'public'
  ),

  -- Storage buckets (configuration only: id, public flag, limits). No objects are read.
  'storage_buckets', (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', b.id, 'public', b.public, 'file_size_limit', b.file_size_limit,
      'allowed_mime_types', b.allowed_mime_types) ORDER BY b.id), '[]'::jsonb)
    FROM storage.buckets b
  ),

  -- Realtime publication membership (which tables would broadcast changes)
  'realtime_tables', (
    SELECT coalesce(jsonb_agg(pt.schemaname || '.' || pt.tablename ORDER BY pt.schemaname, pt.tablename), '[]'::jsonb)
    FROM pg_publication_tables pt WHERE pt.pubname = 'supabase_realtime'
  ),

  -- Migration history recorded by the Supabase CLI, if that table exists (versions + names only)
  'cli_migration_versions', (
    SELECT coalesce(jsonb_agg(c.relname), '[]'::jsonb)
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'supabase_migrations' AND c.relname = 'schema_migrations'
  )
) AS snapshot;

ROLLBACK;
