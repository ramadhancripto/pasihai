-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 067: private accounts + follow approval
-- PORT 2026-11-28: inaunganisha 047_private_accounts_follow_requests.sql na
-- 048_can_see_post_accepted_follow.sql za branch
-- fix/pasihai-phase1-security-integrity (c397fc4), zimehamishiwa namba 067.
-- Local tu (HAIJAENDESHWA kwenye Supabase ya mtandaoni). Inategemea 055.
--
-- Kilichohamishwa: profiles.is_private, follows.status ('pending'|'accepted'),
-- follows SELECT si ya dunia nzima tena, followee anakubali/anakataa,
-- can_see_post inahitaji follow ILIYOKUBALIWA na inaheshimu akaunti binafsi.
--
-- PORT-PATCHES (mapengo yaliyopatikana wakati wa kuhamisha):
--   P1  047 iliacha INSERT ya follows bila ukaguzi: mtu yeyote angeweza
--       kuingiza status='accepted' kwa akaunti binafsi na kupita idhini.
--       Sasa trigger ya SERVER ndiyo inaamua status (private → 'pending',
--       vinginevyo 'accepted'); thamani ya client inapuuzwa.
--   P2  follower_id/followee_id haziwezi kubadilishwa; 'accepted' hairudi 'pending'.
--   P3  Block (055) inazuia follow mpya katika pande zote mbili.
--   P4  followers_count/following_count zinahesabu follows ZILIZOKUBALIWA tu
--       (047 ingehesabu maombi yanayosubiri kama wafuasi).
--   P5  Table ya follow_requests ya 047 HAIJAHAMISHWA: client ya fix branch
--       haiitumii (inatumia follows.status), na mifumo miwili ya maombi
--       ingepingana. follows.status ndiyo chanzo pekee.
--
-- Data: follows zilizopo zinakuwa 'accepted' (DEFAULT). Hakuna safu inayofutwa.
-- Uamuzi wa bidhaa uliobaki: akaunti ikirudi kuwa ya wazi, maombi yanayosubiri
-- yanabaki 'pending' (hayakubaliwi kiotomatiki) hadi bidhaa iamue vinginevyo.
-- ══════════════════════════════════════════════════════════════

BEGIN;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_private boolean NOT NULL DEFAULT false;
ALTER TABLE public.follows  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'accepted';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'follows_status_check') THEN
    ALTER TABLE public.follows ADD CONSTRAINT follows_status_check CHECK (status IN ('pending', 'accepted'));
  END IF;
END $$;

-- ── Policies ───────────────────────────────────────────────────
DROP POLICY IF EXISTS "follows_select_all" ON public.follows;
DROP POLICY IF EXISTS follows_select_own_graph ON public.follows;
CREATE POLICY follows_select_own_graph ON public.follows FOR SELECT TO authenticated
  USING (status = 'accepted' OR follower_id = auth.uid() OR followee_id = auth.uid());

DROP POLICY IF EXISTS follows_update_followee_accepts ON public.follows;
CREATE POLICY follows_update_followee_accepts ON public.follows FOR UPDATE TO authenticated
  USING (followee_id = auth.uid())
  WITH CHECK (followee_id = auth.uid() AND status = 'accepted');

-- followee anakataa ombi (pending). follows_delete_own (follower anaondoa) inabaki.
DROP POLICY IF EXISTS follows_delete_pending_request ON public.follows;
CREATE POLICY follows_delete_pending_request ON public.follows FOR DELETE TO authenticated
  USING (followee_id = auth.uid() AND status = 'pending');

CREATE INDEX IF NOT EXISTS idx_follows_pending ON public.follows (followee_id, created_at DESC) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_follows_accepted ON public.follows (follower_id, followee_id) WHERE status = 'accepted';

-- ── P1–P3: server inaamua status; ids hazibadiliki; block inazuia ──
CREATE OR REPLACE FUNCTION public.follows_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v_private boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF public.is_blocked_pair(NEW.follower_id, NEW.followee_id) THEN
      RAISE EXCEPTION 'follow_blocked' USING ERRCODE = '42501';
    END IF;
    SELECT p.is_private INTO v_private FROM public.profiles p WHERE p.user_id = NEW.followee_id;
    NEW.status := CASE WHEN coalesce(v_private, false) THEN 'pending' ELSE 'accepted' END;
    RETURN NEW;
  END IF;
  -- UPDATE
  IF NEW.follower_id IS DISTINCT FROM OLD.follower_id OR NEW.followee_id IS DISTINCT FROM OLD.followee_id THEN
    RAISE EXCEPTION 'follows_ids_immutable' USING ERRCODE = '42501';
  END IF;
  IF OLD.status = 'accepted' AND NEW.status <> 'accepted' THEN
    RAISE EXCEPTION 'follows_status_downgrade' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.follows_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_follows_guard ON public.follows;
CREATE TRIGGER trg_follows_guard BEFORE INSERT OR UPDATE ON public.follows
  FOR EACH ROW EXECUTE FUNCTION public.follows_guard();

-- ── P4: hesabu za wafuasi zinahesabu 'accepted' tu ─────────────
CREATE OR REPLACE FUNCTION public.update_follow_counts()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.status = 'accepted')
     OR (TG_OP = 'UPDATE' AND OLD.status <> 'accepted' AND NEW.status = 'accepted') THEN
    UPDATE public.profiles SET followers_count = followers_count + 1 WHERE user_id = NEW.followee_id;
    UPDATE public.profiles SET following_count = following_count + 1 WHERE user_id = NEW.follower_id;
  ELSIF TG_OP = 'DELETE' AND OLD.status = 'accepted' THEN
    UPDATE public.profiles SET followers_count = GREATEST(0, followers_count - 1) WHERE user_id = OLD.followee_id;
    UPDATE public.profiles SET following_count = GREATEST(0, following_count - 1) WHERE user_id = OLD.follower_id;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.update_follow_counts() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_follow_counts ON public.follows;
CREATE TRIGGER trg_follow_counts AFTER INSERT OR UPDATE OR DELETE ON public.follows
  FOR EACH ROW EXECUTE FUNCTION public.update_follow_counts();

-- ── 048: can_see_post — follow iliyokubaliwa + akaunti binafsi ──
CREATE OR REPLACE FUNCTION public.can_see_post(post_row public.posts)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := auth.uid();
  v_author_private boolean;
  v_close boolean;
BEGIN
  IF post_row.author_id = v_user THEN RETURN TRUE; END IF;
  IF post_row.deleted_at IS NOT NULL THEN RETURN FALSE; END IF;
  IF post_row.visibility = 'private' THEN RETURN FALSE; END IF;
  SELECT p.is_private INTO v_author_private FROM public.profiles p WHERE p.user_id = post_row.author_id;
  v_close := v_user IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.follows f
            WHERE f.follower_id = v_user AND f.followee_id = post_row.author_id AND f.status = 'accepted')
    OR EXISTS (SELECT 1 FROM public.friendships fr
               WHERE fr.status = 'accepted'
                 AND ((fr.requester_id = post_row.author_id AND fr.addressee_id = v_user)
                   OR (fr.addressee_id = post_row.author_id AND fr.requester_id = v_user))));
  IF post_row.visibility = 'public' THEN
    RETURN NOT coalesce(v_author_private, false) OR v_close;
  END IF;
  IF post_row.visibility = 'followers' THEN RETURN v_close; END IF;
  RETURN FALSE; -- fail-closed
END $$;
REVOKE ALL ON FUNCTION public.can_see_post(public.posts) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_see_post(public.posts) TO authenticated, anon;

COMMIT;
