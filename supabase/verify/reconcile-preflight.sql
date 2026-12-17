-- =============================================================================
-- PasiHai — Hosted Migration & Realtime Reconciliation Preflight (READ-ONLY)
-- Safe to run against staging or production before approving any migration.
-- Contains ONLY SELECT queries. Does NOT mutate schema, data, roles, or grants.
-- =============================================================================

-- 1. Recorded Supabase CLI migration history (if schema_migrations exists)
SELECT
  version,
  name
FROM supabase_migrations.schema_migrations
ORDER BY version;

-- 2. Expected repository migration prefixes missing from schema_migrations
--    Note: 021, 039, 040 are intentional repository numbering gaps (no file).
WITH expected(prefix, file_name) AS (
  VALUES
    ('001', '001_profiles.sql'),
    ('007b', '007b_*.sql'),
    ('008b', '008b_*.sql'),
    ('018', '018_post_media_storage_rls.sql'),
    ('031', '031_chat_rls_security_repair.sql'),
    ('038', '038_public_channel.sql'),
    ('041', '041_space_posts_rls_hardening.sql'),
    ('042', '042_community_platform_config.sql'),
    ('043', '043_group_creation_stages.sql'),
    ('044', '044_group_governance_guard.sql'),
    ('045', '045_private_channel.sql'),
    ('051', '051_private_channel_publish_atomicity.sql'),
    ('054', '054_private_channel_interaction_remediation.sql'),
    ('057', '057_phase1_authorization_repairs.sql'),
    ('059', '059_atomic_direct_conversation.sql'),
    ('060', '060_revoke_anon_from_all_rpcs.sql'),
    ('062', '062_message_reactions.sql'),
    ('064', '064_anon_private_table_access.sql'),
    ('065', '065_realtime_publication.sql'),
    ('066', '066_chat_media_storage.sql'),
    ('067', '067_private_accounts.sql'),
    ('068', '068_default_function_privileges.sql'),
    ('069', '069_follow_request_notifications.sql'),
    ('070', '070_read_receipts_privacy.sql'),
    ('071', '071_chat_message_idempotency.sql'),
    ('073', '073_media_owner_guard.sql'),
    ('078', '078_relay_quota_system.sql'),
    ('079', '079_community_governance_authorization.sql'),
    ('080', '080_live_rpc_contract_completion.sql'),
    ('081', '081_definer_grant_hygiene.sql')
)
SELECT
  e.prefix,
  e.file_name,
  EXISTS (
    SELECT 1
    FROM supabase_migrations.schema_migrations m
    WHERE m.version = e.prefix OR m.name LIKE e.prefix || '_%'
  ) AS recorded
FROM expected e
ORDER BY e.prefix;

-- 3. Public tables and RLS enforcement status (expect rls_enabled = true on all app tables)
SELECT
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p')
ORDER BY c.relname;

-- 4. Realtime publication membership (065 adds chat_messages, message_reactions, notifications)
SELECT
  pubname,
  schemaname,
  tablename
FROM pg_publication_tables
WHERE pubname = 'supabase_realtime'
ORDER BY schemaname, tablename;

-- 5. Key columns required by live client & reconciliation fixes
SELECT
  table_name,
  column_name,
  data_type,
  is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
    (table_name = 'profiles' AND column_name IN ('avatar_url', 'last_seen', 'location', 'relay_enabled', 'relay_quota_mb', 'relay_used_mb'))
    OR (table_name = 'comments' AND column_name IN ('mentioned_user_ids', 'deleted_at'))
    OR (table_name = 'chat_messages' AND column_name IN ('client_id', 'deleted_at', 'media_url', 'media_type'))
    OR (table_name = 'spaces' AND column_name IN ('type', 'public_config', 'community_config', 'private_config'))
    OR (table_name = 'notifications' AND column_name IN ('user_id', 'actor_id', 'read_at', 'post_id'))
  )
ORDER BY table_name, column_name;

-- 6. Critical RPC presence & SECURITY DEFINER / anon execute audit
SELECT
  p.proname AS rpc_name,
  pg_get_function_identity_arguments(p.oid) AS args,
  p.prosecdef AS is_security_definer,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'ensure_profile',
    'get_mutual_friends',
    'notify_user',
    'vote_on_poll',
    'get_or_create_direct_conversation',
    'chat_group_is_active',
    'private_channel_can_publish',
    'private_channel_create_post',
    'check_relay_quota'
  )
ORDER BY p.proname, args;

-- 7. Required private storage buckets
SELECT
  id,
  name,
  public AS is_public,
  file_size_limit,
  allowed_mime_types
FROM storage.buckets
WHERE id IN ('pasihai-post-media', 'pasihai-status-media', 'pasihai-chat-media')
ORDER BY id;
