-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 073: media ownership on the server (signed Cloudinary layout)
-- Tarehe: 2026-11-28 · Local tu (HAIJAENDESHWA kwenye Supabase ya mtandaoni)
--
-- Tatizo: CHECK ya posts (posts_media_url_own_cloudinary) inathibitisha cloud tu, si
-- MWENYE faili. Mtumiaji angeweza kuchapisha post/status inayoelekeza kwenye media
-- iliyopakiwa na mtu mwingine.
--
-- Signed uploads (Edge Function cloudinary-sign) zinaweka media kwenye
--   pasihai/<purpose>/<user_id>/...   (purpose: post | status | channel | avatar)
-- Trigger hii: URL ikiwa kwenye mpangilio huo, <user_id> LAZIMA iwe mwandishi wa safu.
--
-- KIKOMO (kwa makusudi): URL za mpangilio wa zamani (unsigned, pasihai/<faili>) bado
-- zinakubaliwa ili kuchapisha kusivunjike kabla mmiliki hajahamia signed mode. Baada ya
-- kuhamia na kufuta unsigned preset, migration ya kufuata inapaswa kukataa mpangilio wa
-- zamani kwa safu MPYA (haijaandaliwa hapa — inahitaji uamuzi wa tarehe ya kuhama).
-- Idempotent. Haibadilishi data iliyopo (inakagua INSERT/UPDATE mpya tu).
-- ══════════════════════════════════════════════════════════════

BEGIN;

CREATE OR REPLACE FUNCTION public.media_owner_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_owner uuid;
  v_url text;
  v_folder_user text;
BEGIN
  -- IF tofauti (si CASE): PL/pgSQL inatafsiri kila tawi dhidi ya safu, na posts haina user_id.
  IF TG_TABLE_NAME = 'posts' THEN v_owner := NEW.author_id; ELSE v_owner := NEW.user_id; END IF;
  v_url := NEW.media_url;
  IF v_url IS NULL OR (TG_OP = 'UPDATE' AND v_url IS NOT DISTINCT FROM OLD.media_url) THEN
    RETURN NEW;
  END IF;
  v_folder_user := substring(v_url FROM '/upload/(?:[^/]+/)*?pasihai/(?:post|status|channel|avatar)/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/');
  IF v_folder_user IS NOT NULL AND v_folder_user::uuid IS DISTINCT FROM v_owner THEN
    RAISE EXCEPTION 'media_not_owned' USING ERRCODE = '42501',
      DETAIL = 'Media iko kwenye folder ya mtumiaji mwingine.';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.media_owner_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_posts_media_owner ON public.posts;
CREATE TRIGGER trg_posts_media_owner BEFORE INSERT OR UPDATE OF media_url ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.media_owner_guard();

DO $$ BEGIN
  IF to_regclass('public.statuses') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_statuses_media_owner ON public.statuses;
    CREATE TRIGGER trg_statuses_media_owner BEFORE INSERT OR UPDATE OF media_url ON public.statuses
      FOR EACH ROW EXECUTE FUNCTION public.media_owner_guard();
  END IF;
END $$;

COMMIT;
