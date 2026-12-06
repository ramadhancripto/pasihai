-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 069: follow-request notifications (server-generated)
-- Tarehe: 2026-11-28 · Local tu (HAIJAENDESHWA kwenye Supabase ya mtandaoni)
-- Inategemea: 013 (notifications), 057 (notify_user), 067 (follows.status)
--
-- 1. Aina mpya: 'follow_request' (ombi kwa akaunti binafsi) na 'follow_accept'
--    (ombi limekubaliwa). Zinaundwa na TRIGGER ya server tu — client haiwezi
--    kuzighushi (notify_user haizikubali; INSERT ya moja kwa moja ilifungwa na 057).
-- 2. Trigger ya follows:
--      INSERT status='accepted' → 'follow'         kwa followee
--      INSERT status='pending'  → 'follow_request' kwa followee
--      UPDATE pending→accepted  → 'follow_accept'  kwa follower
--    Kukataa = safu ya pending inafutwa (follows_delete_pending_request, 067);
--    hakuna notification kwa mwombaji (faragha ya mwenye akaunti).
-- 3. notify_user('follow') inakubaliwa tu kwa follow ILIYOKUBALIWA (057 haikuona
--    status, hivyo ombi linalosubiri lingeweza kutoa "ameanza kukufuata").
--
-- Idempotent. Haibadilishi data iliyopo.
-- ══════════════════════════════════════════════════════════════

BEGIN;

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type = ANY (ARRAY[
  'like', 'comment', 'reply', 'follow', 'friend_request', 'friend_accept', 'mention', 'share', 'system',
  'follow_request', 'follow_accept'
]));

CREATE OR REPLACE FUNCTION public.follows_notify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_name text;
  v_target uuid;
  v_actor uuid;
  v_type text;
  v_phrase text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_actor := NEW.follower_id; v_target := NEW.followee_id;
    IF NEW.status = 'pending' THEN v_type := 'follow_request'; v_phrase := ' ameomba kukufuata';
    ELSE v_type := 'follow'; v_phrase := ' ameanza kukufuata'; END IF;
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'pending' AND NEW.status = 'accepted' THEN
    v_actor := NEW.followee_id; v_target := NEW.follower_id;
    v_type := 'follow_accept'; v_phrase := ' amekubali ombi lako la kufuata';
  ELSE
    RETURN NULL;
  END IF;
  IF v_actor = v_target THEN RETURN NULL; END IF;
  SELECT coalesce(nullif(btrim(p.display_name), ''), p.username, 'Mtumiaji') INTO v_name
    FROM public.profiles p WHERE p.user_id = v_actor;
  INSERT INTO public.notifications (user_id, type, actor_id, title)
  VALUES (v_target, v_type, v_actor, left(coalesce(v_name, 'Mtumiaji') || v_phrase, 200));
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.follows_notify() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_follows_notify ON public.follows;
CREATE TRIGGER trg_follows_notify AFTER INSERT OR UPDATE OF status ON public.follows
  FOR EACH ROW EXECUTE FUNCTION public.follows_notify();

-- 3. notify_user: 'follow' inahitaji follow iliyokubaliwa.
DO $$
DECLARE
  v_def text := pg_get_functiondef('public.notify_user(uuid, text, text, text, uuid)'::regprocedure);
  v_old text := 'fo.follower_id = v_actor AND fo.followee_id = p_target_user)';
  v_new text := 'fo.follower_id = v_actor AND fo.followee_id = p_target_user AND fo.status = ''accepted'')';
BEGIN
  IF position(v_new IN v_def) > 0 THEN
    RETURN; -- tayari imesasishwa
  END IF;
  IF position(v_old IN v_def) = 0 THEN
    RAISE EXCEPTION '069: notify_user haina tawi la follow linalotarajiwa — kagua kwa mkono';
  END IF;
  EXECUTE replace(v_def, v_old, v_new);
END $$;

COMMIT;
