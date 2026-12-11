-- REVIEW-ONLY DRAFT. DO NOT RUN against hosted production without explicit authorization.
-- Current hosted schema has public.chat_messages and public.notifications, but
-- supabase_realtime has no published tables. message_reactions is absent; do not add it here.
BEGIN;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    RAISE EXCEPTION 'Required publication supabase_realtime is missing; stop for operator review.';
  END IF;
  IF to_regclass('public.chat_messages') IS NULL OR to_regclass('public.notifications') IS NULL THEN
    RAISE EXCEPTION 'Expected Realtime table is missing; stop for operator review.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chat_messages'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications';
  END IF;
END $$;
COMMIT;

-- Read-only verification after an authorized rollout:
SELECT pubname, schemaname, tablename
FROM pg_publication_tables
WHERE pubname = 'supabase_realtime'
ORDER BY schemaname, tablename;
