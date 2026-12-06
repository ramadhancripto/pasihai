-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 055: block & friendship integrity
-- Tarehe: 2026-11-28 · Local tu (HAIJAENDESHWA kwenye Supabase ya mtandaoni)
--
-- Mapengo mawili yaliyothibitishwa kwa majaribio (local Postgres + shim) kwenye
-- mstari wa local (001–054) NA hata baada ya kuongeza migrations za branch
-- fix/pasihai-phase1-security-integrity (039–049):
--
--   G-01  friendships: INSERT haikuzuia status. Mtumiaji A angeweza kuandika
--         (A, B, 'accepted') moja kwa moja — "urafiki" bila ridhaa ya B, na
--         hivyo kuona posts/statuses za marafiki pekee za B.
--   G-02  blocks: aliyezuiwa angeweza kuunda DM mpya, kumwongeza aliyemzuia
--         kama mshiriki, na kutuma ujumbe (RLS ya messages inaangalia
--         uanachama pekee; app gate pekee ndiyo ilikuwa inazuia).
--
-- Mbinu (ndogo, inaoana na client iliyopo):
--   * friendships INSERT: status = 'pending' tu, na si kati ya waliozuiana.
--   * friendships UPDATE: trigger ya mabadiliko halali pekee:
--       pending → accepted | declined  (addressee)
--       pending → declined             (requester — kughairi; client hufanya hivi)
--     ids haziwezi kubadilishwa. Client ya sasa (supabaseFriendshipRepository,
--     socialService) inatumia njia hizi hizo tu.
--   * chat_participants INSERT: huwezi kumwongeza mtu ambaye mmezuiana.
--   * chat_messages INSERT: ujumbe wa DM kati ya waliozuiana unakataliwa.
--   * blocks INSERT: urafiki na follows za pande zote mbili zinaondolewa.
--
-- Usalama: idempotent; hakuna table/column inayofutwa; data iliyopo haiguswi
-- (urafiki wa zamani haubadilishwi). Rollback: tazama mwisho wa faili.
-- Inategemea: 007 (friendships), 008 (blocks), 012 (chat), 002 (follows).
-- ══════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.is_blocked_pair(a uuid, b uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT a IS NOT NULL AND b IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.blocks
    WHERE (blocker_id = a AND blocked_id = b) OR (blocker_id = b AND blocked_id = a)
  );
$$;
REVOKE EXECUTE ON FUNCTION public.is_blocked_pair(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_blocked_pair(uuid, uuid) TO authenticated, service_role;

-- ── G-01: friendships ───────────────────────────────────────────
DROP POLICY IF EXISTS "friendships_insert_own" ON public.friendships;
CREATE POLICY "friendships_insert_own" ON public.friendships
  FOR INSERT TO authenticated
  WITH CHECK (requester_id = auth.uid()
              AND requester_id <> addressee_id
              AND status = 'pending'
              AND NOT public.is_blocked_pair(requester_id, addressee_id));

CREATE OR REPLACE FUNCTION public.friendships_guard_transition()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  -- Kazi za server (service_role / migrations, bila JWT) hazizuiwi.
  IF v_uid IS NULL THEN RETURN NEW; END IF;
  IF NEW.requester_id IS DISTINCT FROM OLD.requester_id
     OR NEW.addressee_id IS DISTINCT FROM OLD.addressee_id THEN
    RAISE EXCEPTION 'friendship_keys_immutable' USING ERRCODE = '42501';
  END IF;
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  IF OLD.status = 'pending' AND v_uid = OLD.addressee_id AND NEW.status IN ('accepted', 'declined') THEN
    IF NEW.status = 'accepted' AND public.is_blocked_pair(OLD.requester_id, OLD.addressee_id) THEN
      RAISE EXCEPTION 'friendship_blocked' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status = 'pending' AND v_uid = OLD.requester_id AND NEW.status = 'declined' THEN
    RETURN NEW;  -- requester anaghairi ombi lake
  END IF;
  RAISE EXCEPTION 'friendship_transition_forbidden' USING ERRCODE = '42501';
END $$;
REVOKE EXECUTE ON FUNCTION public.friendships_guard_transition() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_friendships_guard_transition ON public.friendships;
CREATE TRIGGER trg_friendships_guard_transition
  BEFORE UPDATE ON public.friendships
  FOR EACH ROW EXECUTE FUNCTION public.friendships_guard_transition();

-- ── G-02: blocks katika chat ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.chat_participants_guard_blocks()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL OR NEW.user_id = auth.uid() THEN RETURN NEW; END IF;
  IF public.is_blocked_pair(auth.uid(), NEW.user_id) THEN
    RAISE EXCEPTION 'chat_blocked' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.chat_participants_guard_blocks() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_chat_participants_guard_blocks ON public.chat_participants;
CREATE TRIGGER trg_chat_participants_guard_blocks
  BEFORE INSERT ON public.chat_participants
  FOR EACH ROW EXECUTE FUNCTION public.chat_participants_guard_blocks();

CREATE OR REPLACE FUNCTION public.chat_messages_guard_blocks()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.chat_conversations c
    JOIN public.chat_participants p ON p.conversation_id = c.id AND p.user_id <> NEW.sender_id
    WHERE c.id = NEW.conversation_id
      AND c.type = 'direct'
      AND public.is_blocked_pair(NEW.sender_id, p.user_id)
  ) THEN
    RAISE EXCEPTION 'chat_blocked' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.chat_messages_guard_blocks() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_chat_messages_guard_blocks ON public.chat_messages;
CREATE TRIGGER trg_chat_messages_guard_blocks
  BEFORE INSERT ON public.chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.chat_messages_guard_blocks();

-- ── Block mpya inaondoa urafiki na follows za pande zote ────────
CREATE OR REPLACE FUNCTION public.blocks_cleanup_relationships()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  DELETE FROM public.friendships
   WHERE (requester_id = NEW.blocker_id AND addressee_id = NEW.blocked_id)
      OR (requester_id = NEW.blocked_id AND addressee_id = NEW.blocker_id);
  DELETE FROM public.follows
   WHERE (follower_id = NEW.blocker_id AND followee_id = NEW.blocked_id)
      OR (follower_id = NEW.blocked_id AND followee_id = NEW.blocker_id);
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.blocks_cleanup_relationships() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_blocks_cleanup_relationships ON public.blocks;
CREATE TRIGGER trg_blocks_cleanup_relationships
  AFTER INSERT ON public.blocks
  FOR EACH ROW EXECUTE FUNCTION public.blocks_cleanup_relationships();

-- ── ROLLBACK (kwa mkono, ikihitajika) ───────────────────────────
-- DROP TRIGGER IF EXISTS trg_blocks_cleanup_relationships ON public.blocks;
-- DROP TRIGGER IF EXISTS trg_chat_messages_guard_blocks ON public.chat_messages;
-- DROP TRIGGER IF EXISTS trg_chat_participants_guard_blocks ON public.chat_participants;
-- DROP TRIGGER IF EXISTS trg_friendships_guard_transition ON public.friendships;
-- DROP POLICY IF EXISTS "friendships_insert_own" ON public.friendships;
-- CREATE POLICY "friendships_insert_own" ON public.friendships FOR INSERT
--   WITH CHECK (requester_id = auth.uid() AND requester_id <> addressee_id);
