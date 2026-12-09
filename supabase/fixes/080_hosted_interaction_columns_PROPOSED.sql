-- REVIEW ONLY. Do not deploy until approved and the hosted RPC/history check
-- is complete. Sources: 054 (nullable comment column) and 071 (message key).
-- No data backfill, DML, grants, RLS changes, or RPC replacements.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

ALTER TABLE public.comments
  ADD COLUMN IF NOT EXISTS mentioned_user_ids uuid[];
ALTER TABLE public.chat_messages
  ADD COLUMN IF NOT EXISTS client_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS chat_messages_sender_client_id_uniq
  ON public.chat_messages (sender_id, client_id)
  WHERE client_id IS NOT NULL;

-- IF NOT EXISTS only checks names. Fail atomically if a conflicting object
-- already occupies one of these names rather than trusting it silently.
DO $verify$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = 'public.comments'::regclass AND attname = 'mentioned_user_ids'
      AND NOT attisdropped AND atttypid = 'uuid[]'::regtype AND NOT attnotnull
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = 'public.chat_messages'::regclass AND attname = 'client_id'
      AND NOT attisdropped AND atttypid = 'uuid'::regtype AND NOT attnotnull
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_index i
    WHERE i.indexrelid = to_regclass('public.chat_messages_sender_client_id_uniq')
      AND i.indrelid = 'public.chat_messages'::regclass
      AND i.indisunique AND i.indisvalid AND i.indisready AND i.indnatts = 2
      AND pg_get_indexdef(i.indexrelid, 1, true) = 'sender_id'
      AND pg_get_indexdef(i.indexrelid, 2, true) = 'client_id'
      AND pg_get_expr(i.indpred, i.indrelid) = '(client_id IS NOT NULL)'
  ) THEN
    RAISE EXCEPTION 'Existing column or index conflicts with the proposed interaction schema; no changes committed.';
  END IF;
END;
$verify$;

-- Delivered only upon commit, so PostgREST reloads the committed schema.
NOTIFY pgrst, 'reload schema';
COMMIT;
