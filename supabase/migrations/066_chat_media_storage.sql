-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 066: chat attachments in a PRIVATE storage bucket
-- PORT 2026-11-28: imetokana na 046_chat_media_storage.sql ya branch
-- fix/pasihai-phase1-security-integrity (c397fc4), limehamishiwa namba 066.
-- Local tu (HAIJAENDESHWA kwenye Supabase ya mtandaoni).
--
-- PORT-PATCH (kasoro iliyopatikana wakati wa kuhamisha):
--   046 ya asili inahifadhi PATH ya storage kwenye chat_messages.media_url,
--   lakini 012 ina CHECK (media_url ~ '^https?://'). Kila ujumbe wa
--   kiambatisho ungekataliwa na DB. Hapa CHECK inabadilishwa ikubali:
--     • URL ya https (safu za zamani / relay), AU
--     • path ya bucket hii: '<conversation_id>/<uuid>.<ext>' ambapo folder
--       LAZIMA iwe conversation_id ya safu hiyo hiyo — mtumiaji hawezi
--       kuelekeza ujumbe kwenye faili la mazungumzo mengine.
--
-- Bucket ni PRIVATE; kusoma ni kupitia signed URL za muda mfupi, kwa
-- washiriki hai pekee (chat_group_is_active), sawa na RLS ya chat_messages.
-- Rollback: angalia sehemu ya mwisho ya faili.
-- ══════════════════════════════════════════════════════════════

BEGIN;

ALTER TABLE public.chat_messages DROP CONSTRAINT IF EXISTS chat_messages_media_url_check;
ALTER TABLE public.chat_messages ADD CONSTRAINT chat_messages_media_url_check CHECK (
  media_url IS NULL
  OR media_url ~ '^https?://'
  OR (
    media_url ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.[a-z0-9]{2,5}$'
    AND split_part(media_url, '/', 1) = conversation_id::text
  )
);


INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'pasihai-chat-media',
  'pasihai-chat-media',
  FALSE,
  52428800,  -- 50 MB, matching post media
  ARRAY[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'video/mp4', 'video/webm', 'video/quicktime',
    'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/webm',
    'application/pdf'
  ]::TEXT[]
)
ON CONFLICT (id) DO UPDATE
  SET file_size_limit   = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Helper: folder ya kwanza ya path → conversation_id, BILA kurusha kosa.
-- Cast ya moja kwa moja `(...)::uuid` ndani ya policy inaweza kutekelezwa
-- hata kwa safu za BUCKET NYINGINE (Postgres haiahidi mpangilio wa AND),
-- na folder isiyo uuid ingevunja kusoma kwa buckets zote. (Ukaguzi 2026-11-28)
CREATE OR REPLACE FUNCTION public.chat_media_can_access(p_bucket text, p_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v_folder text := split_part(p_name, '/', 1);
BEGIN
  IF p_bucket IS DISTINCT FROM 'pasihai-chat-media' THEN RETURN false; END IF;
  IF v_folder !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN false; END IF;
  RETURN public.chat_group_is_active(v_folder::uuid, auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.chat_media_can_access(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chat_media_can_access(text, text) TO authenticated;

-- ── INSERT: an active participant, into their own conversation folder ──
DROP POLICY IF EXISTS chat_media_insert_participant ON storage.objects;
CREATE POLICY chat_media_insert_participant
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    public.chat_media_can_access(bucket_id, name)
  );

-- ── SELECT: an active participant of that conversation ────────────────
DROP POLICY IF EXISTS chat_media_select_participant ON storage.objects;
CREATE POLICY chat_media_select_participant
  ON storage.objects FOR SELECT TO authenticated
  USING (
    public.chat_media_can_access(bucket_id, name)
  );

-- ── DELETE: the uploader only, while still an active participant ──────
-- (Ukaguzi 2026-11-28: toleo la awali liliruhusu mshiriki yeyote kufuta
-- viambatisho vya wengine. Storage API inaweka owner_id = auth.uid().)
DROP POLICY IF EXISTS chat_media_delete_own ON storage.objects;
CREATE POLICY chat_media_delete_own
  ON storage.objects FOR DELETE TO authenticated
  USING (
    public.chat_media_can_access(bucket_id, name)
    AND owner_id = (auth.uid())::text
  );

COMMIT;

-- Rollback (haipendekezwi; kufuta bucket kunafuta viambatisho vyote):
--   DROP POLICY IF EXISTS chat_media_insert_participant ON storage.objects;
--   DROP POLICY IF EXISTS chat_media_select_participant ON storage.objects;
--   DROP POLICY IF EXISTS chat_media_delete_own ON storage.objects;
--   DROP FUNCTION IF EXISTS public.chat_media_can_access(text, text);
--   ALTER TABLE public.chat_messages DROP CONSTRAINT chat_messages_media_url_check;
--   ALTER TABLE public.chat_messages ADD CONSTRAINT chat_messages_media_url_check
--     CHECK (media_url IS NULL OR media_url ~ '^https?://');
