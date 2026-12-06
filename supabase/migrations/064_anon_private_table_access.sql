-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 064: anon haisomi tables za mahusiano/mawasiliano
-- Tarehe: 2026-11-28 · Local tu (HAIJAENDESHWA kwenye Supabase ya mtandaoni)
--
-- Tatizo (S-08, lilithibitishwa na E2E ya live stack): role `anon` (mtu
-- ambaye hajaingia, akitumia publishable key iliyo kwenye app) ilikuwa na
-- SELECT kwenye tables za faragha. RLS ilizuia sehemu kubwa, lakini baadhi
-- ya policies zilikuwa `USING (true)` (k.m. follows, reactions) — hivyo grafu
-- ya kijamii na nani-alipenda-nini vilisomeka bila kuingia.
--
-- Uamuzi: app inahitaji kuingia (AuthGate). Tables za MAHUSIANO na
-- MAWASILIANO zinafungwa kabisa kwa anon. Tables za maudhui ya umma
-- (profiles, posts, spaces, space_posts, comments, poll_options,
-- live_sessions) zinabaki chini ya RLS kwa ajili ya "Public Preview"
-- iliyopangwa na bidhaa — hazibadilishwi hapa.
--
-- space_members/space_invites HAZIFUNGWI: policies za spaces/space_posts
-- zinazisoma moja kwa moja, na kuzifunga kunavunja Public Preview ya anon
-- (ilithibitishwa na space-posts-security-test).
--
-- Idempotent. Haibadilishi data. Rollback: GRANT SELECT ... TO anon kwa
-- table husika (haipendekezwi).
-- ══════════════════════════════════════════════════════════════

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'blocks', 'bookmarks', 'follows', 'friendships', 'hidden_items',
    'notifications', 'poll_votes', 'reactions', 'reports', 'shares',
    'statuses', 'chat_conversations', 'chat_group_settings', 'chat_messages',
    'chat_participants', 'message_reactions'
  ] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    END IF;
  END LOOP;
END $$;

-- Predicates zinazoitwa na policies za SELECT za tables za Public Preview
-- (spaces, space_posts, posts, comments) lazima ziweze kutekelezwa na anon,
-- vinginevyo kusoma kwa anon kunarudisha "permission denied" badala ya safu
-- zinazoruhusiwa. 058/060 ziliondoa EXECUTE ya anon kwenye functions zote.
-- Hizi ni predicates za kusoma tu: zinarudisha boolean kulingana na
-- auth.uid() (NULL kwa anon) — haziandiki chochote.
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p
           WHERE p.pronamespace = 'public'::regnamespace
             AND p.proname IN ('can_see_post', 'is_space_member',
                               'private_channel_comment_visible', 'private_channel_comment_row_visible')
  LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon', f);
  END LOOP;
END $$;
