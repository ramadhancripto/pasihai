-- Hosted public/private interaction diagnostics. Catalogs and migration ledger only.
-- Keep the export private: it contains SQL definitions, not application rows.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '30s';
SET LOCAL lock_timeout = '3s';
SET LOCAL search_path = pg_catalog;

WITH base_snapshot AS (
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
) AS snapshot
), focus(signature, migration) AS (
  VALUES
    ('public.private_channel_can_interact_post(uuid,text)', '053'),
    ('public.private_channel_list_comments(uuid)', '053'),
    ('public.private_channel_space_for_post(uuid)', '053'),
    ('public.private_channel_role_allows_interact(text,text)', '053'),
    ('public.private_channel_can_interact(uuid,text)', '054'),
    ('public.private_channel_member_active(uuid,uuid)', '045/047'),
    ('public.private_channel_guard_interaction()', '054'),
    ('public.private_channel_assert_mentions(uuid,uuid[],text)', '054'),
    ('public.private_channel_mention_notice()', '054'),
    ('public.private_channel_guard_notification()', '054'),
    ('public.private_channel_comment_row_visible(uuid)', '054'),
    ('public.private_channel_reaction_visible(uuid)', '053/054'),
    ('public.private_channel_notification_visible(uuid,text,text)', '054'),
    ('public.is_blocked_by(uuid,uuid)', '055/058'),
    ('public.create_direct_conversation(uuid)', '059'),
    ('public.chat_group_is_active(uuid,uuid)', '034'),
    ('public.chat_my_read_states()', '070'),
    ('public.chat_read_receipts(uuid)', '070')
), rpc AS (
  SELECT f.signature, f.migration, p.oid IS NOT NULL AS installed,
    pg_get_userbyid(p.proowner) AS owner, p.prosecdef AS security_definer,
    p.proconfig AS settings, pg_get_function_arguments(p.oid) AS arguments,
    pg_get_function_result(p.oid) AS result_type,
    has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
    has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
    CASE WHEN p.oid IS NOT NULL THEN EXISTS (
      SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE'
    ) END AS public_execute,
    pg_get_functiondef(p.oid) AS definition
  FROM focus f LEFT JOIN pg_proc p ON p.oid = to_regprocedure(f.signature)
), related_triggers AS (
  SELECT c.relname AS table_name, t.tgname AS trigger_name, t.tgenabled AS enabled,
    pg_get_triggerdef(t.oid) AS definition, t.tgfoid::regprocedure::text AS handler,
    md5(p.prosrc) AS handler_body_hash
  FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_proc p ON p.oid = t.tgfoid
  WHERE NOT t.tgisinternal AND n.nspname = 'public' AND c.relname IN
    ('posts','comments','reactions','shares','reports','follows','notifications','space_posts','space_members',
     'chat_conversations','chat_participants','chat_messages')
), column_acl AS (
  SELECT c.relname AS table_name, a.attname AS column_name, format_type(a.atttypid,a.atttypmod) AS type,
    has_column_privilege('authenticated',c.oid,a.attnum,'SELECT') AS authenticated_select,
    has_column_privilege('authenticated',c.oid,a.attnum,'INSERT') AS authenticated_insert,
    has_column_privilege('authenticated',c.oid,a.attnum,'UPDATE') AS authenticated_update,
    has_column_privilege('anon',c.oid,a.attnum,'SELECT') AS anon_select
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_attribute a ON a.attrelid = c.oid
  WHERE n.nspname = 'public' AND a.attnum > 0 AND NOT a.attisdropped AND c.relname IN
    ('posts','comments','reactions','shares','reports','follows','bookmarks','notifications','profiles','spaces',
     'space_blocks','space_posts','space_members','chat_conversations','chat_participants','chat_messages')
)
SELECT base_snapshot.snapshot || jsonb_build_object(
  'collected_at', now(),
  'read_only', current_setting('transaction_read_only'),
  'migration_ledger_exists', to_regclass('supabase_migrations.schema_migrations') IS NOT NULL,
  -- Resolve the optional relation only when it exists; the fixed query reads
  -- versions only, never migration statements. No temp tables or functions.
  'migration_ledger_versions', CASE
    WHEN to_regclass('supabase_migrations.schema_migrations') IS NULL THEN NULL
    ELSE to_jsonb(xpath('/table/row/version/text()', query_to_xml(
      'SELECT version FROM supabase_migrations.schema_migrations ORDER BY version',
      false, false, ''
    ))::text[])
  END,
  'rpc', (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.signature) FROM rpc r),
  'column_privileges', (SELECT jsonb_agg(to_jsonb(a) ORDER BY a.table_name,a.column_name) FROM column_acl a),
  'interaction_triggers', (SELECT jsonb_agg(to_jsonb(t) ORDER BY t.table_name,t.trigger_name) FROM related_triggers t)
) AS snapshot
FROM base_snapshot;

ROLLBACK;
