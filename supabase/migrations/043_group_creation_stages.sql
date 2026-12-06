-- ══════════════════════════════════════════════════════════════
-- 043 — UNIVERSAL GROUP CREATION (Stage 3–8): discoverability ·
--        stage_config · chat enums · chat_group_can · history ·
--        media gate · edit policy
--
-- Chanzo: PASIHAI UNIVERSAL GROUP CREATION specs (Stages 3, 6).
-- additive + CREATE OR REPLACE pekee — hakuna data inayofutwa.
-- Inaendelea kwenye DB iliyo na 033/034/035 (local PG17 + hosted).
--
-- Safu mpya (chat_group_settings):
--   · discoverability — 'discoverable' | 'hidden' (default hidden = safe)
--   · stage_config    — JSONB: {membership, roles, chat, safety,
--                       notifications} (Stage 4–8 config)
-- Enums mpya (existing CHECKs zinapanuliwa):
--   · who_can_reply  + 'admins_moderators'  (Stage 6 §4B)
--   · who_can_react  + 'none'               (Stage 6 §7)
--
-- Utekelezaji wa server (spec §10: backend enforcement):
--   · chat_group_can: chatEnabled · mediaPolicy('text') ·
--     who_reply admins_moderators · who_react none
--   · messages_select_participant: historyPolicy 'since_join'
--     (created_at >= joined_at ya server — si timestamp ya client)
--   · messages_insert_participant: mediaPolicy 'images_voice'
--     (image|audio pekee; video/file zinazuiwa)
--   · chat_group_guard_message_update: editPolicy author|admins|none
-- ══════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Safu mpya ─────────────────────────────────────────────
ALTER TABLE public.chat_group_settings
  ADD COLUMN IF NOT EXISTS discoverability text NOT NULL DEFAULT 'hidden'
    CHECK (discoverability IN ('discoverable', 'hidden')),
  ADD COLUMN IF NOT EXISTS stage_config jsonb;

COMMENT ON COLUMN public.chat_group_settings.discoverability IS
  'Stage 3: Discoverable | Hidden (safe default Hidden). Independent ya privacy.';
COMMENT ON COLUMN public.chat_group_settings.stage_config IS
  'Universal Group Creation Stage 4–8: {membership, roles, chat, safety, notifications}.';

-- ── 2. Enum extensions (CHECK constraints) ───────────────────
ALTER TABLE public.chat_group_settings
  DROP CONSTRAINT IF EXISTS chat_group_settings_who_can_reply_check;
ALTER TABLE public.chat_group_settings
  ADD CONSTRAINT chat_group_settings_who_can_reply_check
  CHECK (who_can_reply IN ('all', 'admins', 'admins_moderators'));

ALTER TABLE public.chat_group_settings
  DROP CONSTRAINT IF EXISTS chat_group_settings_who_can_react_check;
ALTER TABLE public.chat_group_settings
  ADD CONSTRAINT chat_group_settings_who_can_react_check
  CHECK (who_can_react IN ('all', 'admins', 'none'));

-- ── 3. chat_group_can: Stage 6 gates (mirror ya groupPermissions.js) ──
CREATE OR REPLACE FUNCTION public.chat_group_can(
  p_conversation_id uuid, p_user_id uuid, p_action text
) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_kind text;
  v_group_type text;
  v_role text;
  v_status text;
  v_grants jsonb;
  v_who_add text;
  v_who_reply text;
  v_who_react text;
  v_ann text;
  v_chat_enabled boolean;
  v_media_policy text;
BEGIN
  IF auth.uid() IS NOT NULL AND p_user_id IS DISTINCT FROM auth.uid() THEN
    RETURN false;
  END IF;

  SELECT c.type INTO v_kind FROM public.chat_conversations c WHERE c.id = p_conversation_id;
  IF v_kind IS NULL THEN RETURN false; END IF;

  SELECT cp.role, cp.status, cp.permissions INTO v_role, v_status, v_grants
  FROM public.chat_participants cp
  WHERE cp.conversation_id = p_conversation_id AND cp.user_id = p_user_id;

  IF v_status IS DISTINCT FROM 'active' THEN RETURN false; END IF;

  IF v_kind = 'direct' THEN
    RETURN p_action IN ('read_messages', 'send_message', 'send_media', 'react_to_message');
  END IF;

  SELECT COALESCE(s.group_type, 'normal'),
         COALESCE(s.who_can_add, 'owner_admins'),
         COALESCE(s.who_can_reply, 'all'),
         COALESCE(s.who_can_react, 'all'),
         COALESCE(s.announcement_senders, 'owner_admins'),
         COALESCE((s.stage_config #>> '{chat,chatEnabled}')::boolean, true),
         COALESCE(s.stage_config #>> '{chat,mediaPolicy}', 'all')
    INTO v_group_type, v_who_add, v_who_reply, v_who_react, v_ann,
         v_chat_enabled, v_media_policy
  FROM public.chat_group_settings s
  WHERE s.conversation_id = p_conversation_id;

  IF v_role = 'owner' THEN RETURN true; END IF;
  IF NOT public.chat_group_role_max(v_role, p_action) THEN RETURN false; END IF;

  IF v_grants IS NOT NULL AND p_action IN (
       'add_member','edit_info','edit_settings','manage_photo',
       'moderate_messages','restrict_members','manage_members','manage_roles') THEN
    IF NOT (v_grants ? p_action) THEN RETURN false; END IF;
  END IF;

  IF p_action IN ('send_message', 'send_media') THEN
    IF NOT COALESCE(v_chat_enabled, true) THEN RETURN false; END IF;
    IF p_action = 'send_media' AND v_media_policy = 'text' THEN RETURN false; END IF;
    IF v_group_type = 'announcement' THEN
      RETURN CASE v_ann
        WHEN 'owner_admins' THEN v_role = 'admin'
        ELSE false
      END;
    END IF;
    IF v_who_reply = 'admins' THEN RETURN v_role = 'admin'; END IF;
    IF v_who_reply = 'admins_moderators' THEN
      RETURN v_role IN ('admin', 'moderator');
    END IF;
    RETURN true;
  END IF;

  IF p_action = 'react_to_message' THEN
    IF NOT COALESCE(v_chat_enabled, true) THEN RETURN false; END IF;
    IF v_who_react = 'none' THEN RETURN false; END IF;
    IF v_who_react = 'admins' THEN RETURN v_role = 'admin'; END IF;
    RETURN true;
  END IF;

  IF p_action = 'add_member' THEN
    RETURN CASE v_who_add
      WHEN 'owner_admins' THEN v_role = 'admin'
      WHEN 'members' THEN true
      ELSE false
    END;
  END IF;

  RETURN true;
END;
$$;

-- ── 4. Chat history kwa wanachama wapya (Stage 6 §9) ─────────
-- historyPolicy 'since_join': ujumbe UNAOTANGULIA joined_at ya
-- server hauonekani (isipokuwa moderator/anayeona kwa ruhusa).
-- Wanachama wa sasa (joined_at ya zamani) wanaendelea kuona historia.
DROP POLICY IF EXISTS messages_select_participant ON public.chat_messages;
CREATE POLICY messages_select_participant
  ON public.chat_messages FOR SELECT TO authenticated
  USING (
    (deleted_at IS NULL
     OR auth.uid() = sender_id
     OR public.chat_group_can(conversation_id, auth.uid(), 'moderate_messages'))
    AND public.chat_group_is_active(conversation_id, auth.uid())
    AND (
      COALESCE(
        (SELECT s.stage_config #>> '{chat,historyPolicy}'
           FROM public.chat_group_settings s
          WHERE s.conversation_id = chat_messages.conversation_id),
        'all'
      ) <> 'since_join'
      OR created_at >= (
        SELECT cp.joined_at FROM public.chat_participants cp
         WHERE cp.conversation_id = chat_messages.conversation_id
           AND cp.user_id = auth.uid()
      )
      OR public.chat_group_can(conversation_id, auth.uid(), 'moderate_messages')
    )
  );

-- ── 5. Media policy 'images_voice' kwenye INSERT (Stage 6 §5) ──
DROP POLICY IF EXISTS messages_insert_participant ON public.chat_messages;
CREATE POLICY messages_insert_participant
  ON public.chat_messages FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = sender_id
    AND (
      CASE WHEN media_url IS NULL AND media_type IS NULL
        THEN public.chat_group_can(conversation_id, auth.uid(), 'send_message')
        ELSE public.chat_group_can(conversation_id, auth.uid(), 'send_media')
             AND (
               COALESCE(
                 (SELECT s.stage_config #>> '{chat,mediaPolicy}'
                    FROM public.chat_group_settings s
                   WHERE s.conversation_id = chat_messages.conversation_id),
                 'all'
               ) <> 'images_voice'
               OR media_type IN ('image', 'audio')
             )
      END
    )
    AND public.chat_group_slow_mode_ok(conversation_id, auth.uid())
  );

-- ── 6. Message edit policy (Stage 6 §8) ──────────────────────
-- author (msingi): mwandishi pekee · admins: + moderate_messages ·
-- none: hakuna hariri mpya (deleted_at/one-way bado kama 035).
CREATE OR REPLACE FUNCTION public.chat_group_guard_message_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
DECLARE
  v_edit text;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;

  /* (a) Utambulisho wa ujumbe: haubadiliki kwa mtu yeyote. */
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
     OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'chat_group_message_update_forbidden' USING ERRCODE = '42501';
  END IF;

  /* (b) Ufutaji ni wa upande mmoja. */
  IF OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
    RAISE EXCEPTION 'chat_group_message_undelete_forbidden' USING ERRCODE = '42501';
  END IF;

  /* (c) Edit policy (Stage 6): content change = text/media/reply. */
  IF NEW.text IS DISTINCT FROM OLD.text
     OR NEW.media_url IS DISTINCT FROM OLD.media_url
     OR NEW.media_type IS DISTINCT FROM OLD.media_type
     OR NEW.reply_to_id IS DISTINCT FROM OLD.reply_to_id THEN
    SELECT COALESCE(s.stage_config #>> '{chat,editPolicy}', 'author')
      INTO v_edit
      FROM public.chat_group_settings s
     WHERE s.conversation_id = OLD.conversation_id;
    v_edit := COALESCE(v_edit, 'author');

    IF auth.uid() = OLD.sender_id THEN
      IF v_edit = 'none' THEN
        RAISE EXCEPTION 'chat_group_message_edit_disabled' USING ERRCODE = '42501';
      END IF;
      RETURN NEW; -- author + editPolicy sio 'none'
    END IF;

    /* Wasio-mwandishi: 'admins' pekee + moderate_messages (035 + Stage 6). */
    IF v_edit <> 'admins'
       OR NOT public.chat_group_can(OLD.conversation_id, auth.uid(), 'moderate_messages') THEN
      RAISE EXCEPTION 'chat_group_message_update_forbidden' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  /* (d) Mwandishi: futa kama zamani. Wasio-mwandishi: soft-delete pekee. */
  IF auth.uid() = OLD.sender_id THEN RETURN NEW; END IF;

  IF NEW.deleted_at IS NULL OR OLD.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'chat_group_message_update_forbidden' USING ERRCODE = '42501';
  END IF;
  IF NOT public.chat_group_can(OLD.conversation_id, auth.uid(), 'moderate_messages') THEN
    RAISE EXCEPTION 'chat_group_no_permission_moderate' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- ── 7. Public discovery listings (Stage 3) ───────────────────
-- Hidden haionekani. Private+Discoverable = jina + lebo pekee
-- (hakuna purpose, hakuna idadi ya wanachama, hakuna stage_config).
-- group_settings_select inabaki members-only — hii ndiyo njia salama.
CREATE OR REPLACE FUNCTION public.chat_group_public_listings(p_query text DEFAULT '')
RETURNS TABLE (
  conversation_id uuid,
  title text,
  privacy text,
  discoverability text,
  purpose text,
  member_count integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT
    c.id,
    c.title,
    s.privacy,
    s.discoverability,
    CASE WHEN s.privacy = 'public' THEN s.purpose ELSE NULL END,
    CASE
      WHEN s.privacy = 'public' THEN (
        SELECT count(*)::integer
          FROM public.chat_participants p
         WHERE p.conversation_id = c.id AND p.status = 'active'
      )
      ELSE NULL
    END
  FROM public.chat_conversations c
  JOIN public.chat_group_settings s ON s.conversation_id = c.id
  WHERE c.type = 'group'
    AND s.discoverability = 'discoverable'
    AND (
      p_query IS NULL
      OR btrim(p_query) = ''
      OR c.title ILIKE '%' || replace(replace(btrim(p_query), '%', ''), '_', '') || '%'
    );
$$;

REVOKE ALL ON FUNCTION public.chat_group_public_listings(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.chat_group_public_listings(text) TO authenticated;

COMMIT;
