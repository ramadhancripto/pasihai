-- Hosted likes/comments and direct chat diagnostics. Read-only; no user rows.
-- If an RPC is absent, inspect migration history and prerequisites before
-- applying the existing migration. Do not grant EXECUTE to anon or PUBLIC.
BEGIN TRANSACTION READ ONLY;

WITH expected(signature, migration) AS (
  VALUES
    ('public.private_channel_can_interact_post(uuid,text)', '053 (with 054 remediation)'),
    ('public.private_channel_list_comments(uuid)', '053 (with 054 remediation)'),
    ('public.create_direct_conversation(uuid)', '059'),
    ('public.chat_my_read_states()', '070'),
    ('public.chat_read_receipts(uuid)', '070')
)
SELECT e.signature, e.migration, p.oid IS NOT NULL AS installed,
       p.proargnames AS parameter_names, p.prosecdef AS security_definer,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute
FROM expected e LEFT JOIN pg_proc p ON p.oid = to_regprocedure(e.signature)
ORDER BY e.signature;

WITH expected(table_name, column_name, migration) AS (
  VALUES ('chat_participants', 'role', '033/034'),
         ('chat_participants', 'status', '033/034'),
         ('chat_messages', 'client_id', '071'),
         ('comments', 'idempotency_key', '016'),
         ('comments', 'mentioned_user_ids', '053'),
         ('comments', 'parent_id', '009')
)
SELECT e.table_name, e.column_name, e.migration, c.column_name IS NOT NULL AS installed
FROM expected e LEFT JOIN information_schema.columns c
  ON c.table_schema = 'public' AND c.table_name = e.table_name AND c.column_name = e.column_name
ORDER BY e.table_name, e.column_name;

ROLLBACK;
