-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 083: Live RPC & table contract completions
--
-- 1. vote_on_poll(p_post_id, p_option_id) — atomic poll vote
--    replacement (SECURITY INVOKER, SET search_path TO '').
--    Promoted from reviewed supabase/fixes/poll_vote_atomic_PROPOSED.sql
--    (which stays in supabase/fixes as a ROLLBACK review artifact).
-- 2. private_channel_create_poll(p_space, p_question, p_options) —
--    atomic private-channel poll creation (posts + poll_options +
--    space_posts) with fail-closed private_channel_can_publish().
-- 3. media_distribution_requests table + persistent RPC bodies for
--    private_channel_request_media_distribution() (returns persisted=true)
--    and private_channel_get_media_request().
-- 4. Guarded supabase_realtime publication coverage check.
--
-- Note: Do NOT apply directly to production without staging rehearsal
--       and explicit owner authorization.
-- ══════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Atomic poll vote replacement (SECURITY INVOKER) ────────
CREATE OR REPLACE FUNCTION public.vote_on_poll(p_post_id uuid, p_option_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'poll_vote_unauthenticated' USING ERRCODE = '42501';
  END IF;
  IF p_post_id IS NULL OR p_option_id IS NULL THEN
    RAISE EXCEPTION 'poll_vote_invalid_input' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.poll_options po
    WHERE po.id = p_option_id AND po.post_id = p_post_id
  ) THEN
    RAISE EXCEPTION 'poll_option_not_found' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.poll_votes
   WHERE user_id = v_actor AND post_id = p_post_id;

  INSERT INTO public.poll_votes (user_id, post_id, option_id)
  VALUES (v_actor, p_post_id, p_option_id);

  RETURN jsonb_build_object(
    'user_id', v_actor,
    'post_id', p_post_id,
    'option_id', p_option_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.vote_on_poll(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vote_on_poll(uuid, uuid) TO authenticated;

-- ── 2. Atomic private-channel poll creation ───────────────────
CREATE OR REPLACE FUNCTION public.private_channel_create_poll(
  p_space    uuid,
  p_question text,
  p_options  text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_actor    uuid := auth.uid();
  v_decision jsonb;
  v_question text := trim(coalesce(p_question, ''));
  v_post_id  uuid;
  v_opt      text;
  v_idx      integer := 0;
  v_out_opts jsonb := '[]'::jsonb;
  v_opt_id   uuid;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated');
  END IF;
  IF p_space IS NULL OR char_length(v_question) < 1 OR char_length(v_question) > 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_question');
  END IF;
  IF p_options IS NULL OR array_length(p_options, 1) IS NULL
     OR array_length(p_options, 1) < 2 OR array_length(p_options, 1) > 10 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_options');
  END IF;

  v_decision := public.private_channel_can_publish(p_space, 'poll', 'private');
  IF coalesce((v_decision->>'ok')::boolean, false) IS NOT TRUE THEN
    RETURN v_decision;
  END IF;
  IF coalesce((v_decision->>'needsApproval')::boolean, false) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'approval_required');
  END IF;

  INSERT INTO public.posts (author_id, kind, text, poll_question, visibility, media_meta)
  VALUES (v_actor, 'poll', v_question, v_question, 'private', '{}'::jsonb)
  RETURNING id INTO v_post_id;

  FOREACH v_opt IN ARRAY p_options LOOP
    v_opt := trim(coalesce(v_opt, ''));
    IF char_length(v_opt) < 1 OR char_length(v_opt) > 200 THEN
      RAISE EXCEPTION 'poll_option_invalid' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.poll_options (post_id, label, position)
    VALUES (v_post_id, v_opt, v_idx)
    RETURNING id INTO v_opt_id;

    v_out_opts := v_out_opts || jsonb_build_object(
      'id', v_opt_id,
      'label', v_opt,
      'position', v_idx,
      'votes', 0
    );
    v_idx := v_idx + 1;
  END LOOP;

  INSERT INTO public.space_posts (space_id, post_id, pinned)
  VALUES (p_space, v_post_id, false);

  RETURN jsonb_build_object(
    'ok', true,
    'postId', v_post_id,
    'visibility', 'private',
    'pollQuestion', v_question,
    'pollOptions', v_out_opts
  );
END;
$$;

REVOKE ALL ON FUNCTION public.private_channel_create_poll(uuid, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.private_channel_create_poll(uuid, text, text[]) TO authenticated;

-- ── 3. Durable media_distribution_requests (replaces 074/075 TODO)
CREATE TABLE IF NOT EXISTS public.media_distribution_requests (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id     UUID NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  requested_by UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  media_type   TEXT NOT NULL DEFAULT 'post' CHECK (char_length(media_type) <= 40),
  caption      TEXT NOT NULL DEFAULT '' CHECK (char_length(caption) <= 500),
  kind         TEXT NOT NULL DEFAULT 'global' CHECK (char_length(kind) <= 40),
  status       TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  reviewed_by  UUID REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  reviewed_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_media_dist_req_space
  ON public.media_distribution_requests(space_id, created_at DESC);

ALTER TABLE public.media_distribution_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_distribution_requests FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "media_dist_req_select_member" ON public.media_distribution_requests;
CREATE POLICY "media_dist_req_select_member"
  ON public.media_distribution_requests FOR SELECT
  TO authenticated
  USING (
    requested_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.space_members m
      WHERE m.space_id = media_distribution_requests.space_id
        AND m.user_id = auth.uid()
        AND m.status = 'active'
        AND m.role IN ('owner', 'admin')
    )
  );

REVOKE ALL ON public.media_distribution_requests FROM PUBLIC, anon;
GRANT SELECT ON public.media_distribution_requests TO authenticated;

CREATE OR REPLACE FUNCTION public.private_channel_request_media_distribution(
  p_space      uuid,
  p_media_type text,
  p_caption    text,
  p_kind       text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_actor      uuid := auth.uid();
  v_cfg        jsonb;
  v_role       text;
  v_request_id uuid;
  v_created_at timestamptz;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated');
  END IF;

  SELECT private_config INTO v_cfg
  FROM public.spaces
  WHERE id = p_space AND deleted_at IS NULL;

  IF NOT FOUND OR v_cfg IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_private');
  END IF;

  IF NOT public.private_channel_member_active(p_space, v_actor) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_member');
  END IF;

  SELECT m.role INTO v_role
  FROM public.space_members m
  WHERE m.space_id = p_space AND m.user_id = v_actor AND m.status = 'active'
    AND (m.expires_at IS NULL OR m.expires_at > now());

  IF v_role NOT IN ('owner', 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'permission_denied');
  END IF;

  INSERT INTO public.media_distribution_requests (space_id, requested_by, media_type, caption, kind, status)
  VALUES (
    p_space,
    v_actor,
    left(coalesce(nullif(trim(p_media_type), ''), 'post'), 40),
    left(coalesce(p_caption, ''), 500),
    left(coalesce(nullif(trim(p_kind), ''), 'global'), 40),
    'pending'
  )
  RETURNING id, created_at INTO v_request_id, v_created_at;

  RETURN jsonb_build_object(
    'ok', true,
    'persisted', true,
    'requestId', v_request_id,
    'status', 'pending',
    'mediaType', left(coalesce(nullif(trim(p_media_type), ''), 'post'), 40),
    'caption', left(coalesce(p_caption, ''), 500),
    'kind', left(coalesce(nullif(trim(p_kind), ''), 'global'), 40),
    'requestedAt', v_created_at,
    'requestedBy', v_actor
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.private_channel_get_media_request(
  p_space      uuid,
  p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_role  text;
  v_row   public.media_distribution_requests%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated');
  END IF;

  SELECT m.role INTO v_role
  FROM public.space_members m
  WHERE m.space_id = p_space AND m.user_id = v_actor AND m.status = 'active'
    AND (m.expires_at IS NULL OR m.expires_at > now());

  IF v_role NOT IN ('owner', 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'permission_denied');
  END IF;

  SELECT * INTO v_row
  FROM public.media_distribution_requests
  WHERE id = p_request_id AND space_id = p_space;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'request', jsonb_build_object(
      'id', v_row.id,
      'spaceId', v_row.space_id,
      'requestedBy', v_row.requested_by,
      'mediaType', v_row.media_type,
      'caption', v_row.caption,
      'kind', v_row.kind,
      'status', v_row.status,
      'createdAt', v_row.created_at,
      'reviewedAt', v_row.reviewed_at
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.private_channel_request_media_distribution(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.private_channel_request_media_distribution(uuid, text, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.private_channel_get_media_request(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.private_channel_get_media_request(uuid, uuid) TO authenticated;

-- ── 4. Guarded Realtime publication coverage ──────────────────
DO $$
DECLARE t text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    RAISE NOTICE '083: publication supabase_realtime haipo — imerukwa.';
    RETURN;
  END IF;
  FOREACH t IN ARRAY ARRAY['chat_messages', 'message_reactions', 'notifications', 'business_orders', 'business_products'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;

COMMIT;
