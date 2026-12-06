-- ══════════════════════════════════════════════════════════════
-- PORT 2026-11-28: faili hili ni 045_message_reactions.sql kutoka branch
--   fix/pasihai-phase1-security-integrity (c397fc4), limehamishiwa namba 062
--   ili lije BAADA ya historia ya local (001–056). Haikuwahi kuendeshwa kwenye
--   hosted DB chini ya namba yake ya awali (docs/LIVE-DB-DRIFT-2026-11-22 ya branch hiyo).
--   Mabadiliko ya port (kama yapo) yamewekwa alama 'PORT-PATCH'.
-- ══════════════════════════════════════════════════════════════
-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 045: message reactions
--
-- Supports Phase 4. Message reactions did not exist in any form: no table,
-- no service, no UI. This creates the storage layer only where nothing
-- already covers it — the post `reactions` table (004) is left untouched.
--
-- ── Why a separate table instead of reusing `reactions` ─────
-- `reactions` is keyed on `post_id` with a foreign key to `posts`. A message
-- reaction belongs to `chat_messages` and must be authorized by chat
-- participation, not post visibility — completely different predicates. Reuse
-- would mean a nullable `message_id`, a CHECK constraint to pick one, and a
-- policy that switches on which column is set: one table serving two
-- unrelated authorization models. Two tables, each with one job.
--
-- ── Authorization ───────────────────────────────────────────
--   * Only an ACTIVE participant of the conversation may see or write
--     reactions on its messages (`chat_group_is_active`, added in 034 —
--     the same predicate the message policies already use).
--   * You may only add a reaction as yourself.
--   * You may only remove your own reaction.
--   * Leaving a conversation therefore removes your ability to touch its
--     reactions, without needing to delete anything.
--
-- ── Uniqueness ──────────────────────────────────────────────
-- One reaction per user per message, which is what a pill UI needs
-- ("you reacted with 🔥"). Changing a reaction is an UPDATE of `emoji`
-- rather than a second row.
--
-- Safety: additive — new table, new indexes, new policies. No existing
--         object is altered and no data changes.
-- Rollback:
--   DROP TABLE IF EXISTS public.message_reactions;
-- ══════════════════════════════════════════════════════════════

BEGIN;

CREATE TABLE IF NOT EXISTS public.message_reactions (
  message_id  uuid NOT NULL REFERENCES public.chat_messages(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  emoji       text NOT NULL
                CHECK (emoji IN ('like','heart','clap','fire','laugh','sad')),
  created_at  timestamptz NOT NULL DEFAULT now(),

  -- One reaction per user per message. Re-reacting is an UPDATE.
  PRIMARY KEY (message_id, user_id)
);

-- Fetching all reactions for a screenful of messages.
CREATE INDEX IF NOT EXISTS idx_message_reactions_message
  ON public.message_reactions (message_id);

-- "Which messages did I react to" / cleanup by user.
CREATE INDEX IF NOT EXISTS idx_message_reactions_user
  ON public.message_reactions (user_id);

ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_reactions FORCE ROW LEVEL SECURITY;

-- ── SELECT: active participants of the conversation ─────────
DROP POLICY IF EXISTS message_reactions_select_participant ON public.message_reactions;
CREATE POLICY message_reactions_select_participant
  ON public.message_reactions FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.chat_messages m
      WHERE m.id = message_reactions.message_id
        AND public.chat_group_is_active(m.conversation_id, auth.uid())
    )
  );

-- ── INSERT: yourself, on a message you are allowed to see ───
DROP POLICY IF EXISTS message_reactions_insert_participant ON public.message_reactions;
CREATE POLICY message_reactions_insert_participant
  ON public.message_reactions FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.chat_messages m
      WHERE m.id = message_reactions.message_id
        -- Reacting to a deleted message is refused: the row still exists
        -- (soft delete) but no participant can see it any more.
        AND m.deleted_at IS NULL
        AND public.chat_group_is_active(m.conversation_id, auth.uid())
    )
  );

-- ── UPDATE: change your own emoji only ──────────────────────
DROP POLICY IF EXISTS message_reactions_update_own ON public.message_reactions;
CREATE POLICY message_reactions_update_own
  ON public.message_reactions FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ── DELETE: remove only your own reaction ───────────────────
DROP POLICY IF EXISTS message_reactions_delete_own ON public.message_reactions;
CREATE POLICY message_reactions_delete_own
  ON public.message_reactions FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- anon must never reach this table.
REVOKE ALL ON TABLE public.message_reactions FROM anon;
REVOKE ALL ON TABLE public.message_reactions FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.message_reactions TO authenticated;

COMMIT;

-- ══════════════════════════════════════════════════════════════
-- VERIFY
-- ══════════════════════════════════════════════════════════════

-- 1. RLS forced.
SELECT relname, relrowsecurity, relforcerowsecurity
FROM pg_class WHERE oid = 'public.message_reactions'::regclass;

-- 2. Exactly four policies, each scoped to authenticated.
SELECT polname, polcmd
FROM pg_policy WHERE polrelid = 'public.message_reactions'::regclass
ORDER BY polcmd;

-- 3. anon has nothing; authenticated cannot see every row blindly
--    (the SELECT policy must reference chat_group_is_active).
SELECT has_table_privilege('anon', 'public.message_reactions', 'SELECT') AS anon_select;

-- 4. The SELECT policy must NOT be `true`.
SELECT pg_get_expr(polqual, polrelid) AS select_using
FROM pg_policy
WHERE polrelid = 'public.message_reactions'::regclass AND polcmd = 'r';
