-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 046: chat attachment storage
--
-- Supports Phase 4 (attachment validation).
--
-- ── The gap ─────────────────────────────────────────────────
-- `chat_messages` has had `media_url` and `media_type` columns since
-- migration 012, with a CHECK that media_url is a URL. `chatService`
-- exposes attachMedia(). But in live mode attachMedia() was:
--
--     async attachMedia(convId) { return { convId } }
--
-- It returns a success-shaped object and uploads nothing. There was also no
-- storage bucket for chat media anywhere in the migrations, so there was
-- nowhere for an attachment to live even if it had been uploaded.
--
-- ── Design ──────────────────────────────────────────────────
-- Private bucket, one folder per conversation, signed URLs on read — the
-- same pattern already proven by `pasihai-post-media` (018). A public bucket
-- would make every attachment readable by anyone who ever saw a URL,
-- including people who were later removed from the conversation.
--
-- Folder layout:  <conversation_id>/<uuid>.<ext>
--
-- Authorization is therefore expressed through the conversation id in the
-- path, checked with `chat_group_is_active` — the same predicate the message
-- and reaction policies use, so storage can never disagree with the table.
--
-- Safety: additive — a new bucket and new policies on storage.objects.
--         No existing object is altered; no data changes.
-- Rollback:
--   DROP POLICY IF EXISTS chat_media_insert_participant ON storage.objects;
--   DROP POLICY IF EXISTS chat_media_select_participant ON storage.objects;
--   DROP POLICY IF EXISTS chat_media_delete_own          ON storage.objects;
--   DELETE FROM storage.buckets WHERE id = 'pasihai-chat-media';
--   (Deleting the bucket discards every attachment stored in it.)
-- ══════════════════════════════════════════════════════════════

BEGIN;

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

-- ── INSERT: an active participant, into their own conversation folder ──
DROP POLICY IF EXISTS chat_media_insert_participant ON storage.objects;
CREATE POLICY chat_media_insert_participant
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'pasihai-chat-media'
    AND public.chat_group_is_active(
      ((storage.foldername(name))[1])::uuid,
      auth.uid()
    )
  );

-- ── SELECT: an active participant of that conversation ────────────────
DROP POLICY IF EXISTS chat_media_select_participant ON storage.objects;
CREATE POLICY chat_media_select_participant
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'pasihai-chat-media'
    AND public.chat_group_is_active(
      ((storage.foldername(name))[1])::uuid,
      auth.uid()
    )
  );

-- ── DELETE: an active participant may remove an attachment ────────────
-- Deliberately NOT restricted to the uploader: `storage.objects` does not
-- record who uploaded reliably for the client's purposes, and a participant
-- removing their own conversation's media is within their existing powers
-- (they can already soft-delete the message). The blast radius is one
-- conversation the caller is already in.
DROP POLICY IF EXISTS chat_media_delete_own ON storage.objects;
CREATE POLICY chat_media_delete_own
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'pasihai-chat-media'
    AND public.chat_group_is_active(
      ((storage.foldername(name))[1])::uuid,
      auth.uid()
    )
  );

COMMIT;

-- ══════════════════════════════════════════════════════════════
-- VERIFY
-- ══════════════════════════════════════════════════════════════

-- 1. Bucket exists, is PRIVATE, and has a MIME allowlist.
SELECT id, public, file_size_limit, array_length(allowed_mime_types, 1) AS mime_count
FROM storage.buckets WHERE id = 'pasihai-chat-media';

-- 2. Three policies, none of them unscoped for this bucket.
SELECT policyname, cmd
FROM pg_policies
WHERE schemaname = 'storage' AND tablename = 'objects'
  AND policyname LIKE 'chat_media%'
ORDER BY cmd;

-- 3. The bucket must NOT be public — a public bucket makes the SELECT
--    policy meaningless because the CDN path bypasses RLS.
SELECT CASE WHEN public THEN 'FAIL: bucket is public'
            ELSE 'OK: bucket is private' END AS bucket_privacy
FROM storage.buckets WHERE id = 'pasihai-chat-media';
