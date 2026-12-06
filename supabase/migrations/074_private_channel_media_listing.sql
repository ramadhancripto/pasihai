-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 074: Private Channel Media Listing
--
-- Adds RPCs for listing and managing media in private channels.
-- Dependency: 053 (private_channel_interactions), 045 (private_channel)
-- Tables: spaces, space_posts, posts, space_members, space_blocks
-- ══════════════════════════════════════════════════════════════

BEGIN;

-- ── Helper: check if user is active member of a private channel ──
-- Reuses private_channel_member_active from 045

-- ── List media in a private channel ──
CREATE OR REPLACE FUNCTION public.private_channel_list_media(p_space uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_cfg jsonb;
  v_role text;
  v_result jsonb;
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

  IF v_role IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_member');
  END IF;

  -- Check if media listing is enabled
  IF v_cfg->>'mediaListingEnabled' = 'false' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'media_listing_off');
  END IF;

  -- Get media posts linked to this space
  v_result := jsonb_build_object(
    'ok', true,
    'media', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id,
        'kind', p.kind,
        'text', p.text,
        'media_url', p.media_url,
        'media_path', p.media_path,
        'media_meta', p.media_meta,
        'author_id', p.author_id,
        'created_at', p.created_at,
        'stats', jsonb_build_object(
          'reactions', p.reactions_count,
          'comments', p.comments_count,
          'shares', p.shares_count
        )
      ) ORDER BY p.created_at DESC)
      FROM public.space_posts sp
      JOIN public.posts p ON p.id = sp.post_id
      WHERE sp.space_id = p_space
        AND p.deleted_at IS NULL
        AND p.kind IN ('image', 'video', 'reel', 'audio')
    ), '[]'::jsonb)
  );

  RETURN v_result;
END;
$$;

-- ── Get a specific media request ──
CREATE OR REPLACE FUNCTION public.private_channel_get_media_request(p_space uuid, p_request_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_cfg jsonb;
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

  -- Media requests would be tracked in a separate table if implemented
  -- For now, return not implemented
  RETURN jsonb_build_object('ok', false, 'code', 'not_implemented');
END;
$$;

-- ── Request media distribution (owner/admin only) ──
CREATE OR REPLACE FUNCTION public.private_channel_request_media_distribution(
  p_space uuid,
  p_media_type text,
  p_caption text,
  p_kind text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_cfg jsonb;
  v_role text;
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

  -- Media distribution requests would be queued for delivery
  -- This is a placeholder for future implementation
  RETURN jsonb_build_object('ok', true, 'requestId', gen_random_uuid());
END;
$$;

-- ── Set global media (feature/unfeature/pin) ──
CREATE OR REPLACE FUNCTION public.private_channel_set_global_media(
  p_space uuid,
  p_media_id uuid,
  p_action text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_cfg jsonb;
  v_role text;
  v_post_exists boolean;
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

  -- Verify media post exists and belongs to this space
  SELECT EXISTS (
    SELECT 1 FROM public.space_posts sp
    JOIN public.posts p ON p.id = sp.post_id
    WHERE sp.space_id = p_space AND sp.post_id = p_media_id
      AND p.deleted_at IS NULL
      AND p.kind IN ('image', 'video', 'reel', 'audio')
  ) INTO v_post_exists;

  IF NOT v_post_exists THEN
    RETURN jsonb_build_object('ok', false, 'code', 'media_not_found');
  END IF;

  -- Actions: 'feature', 'unfeature', 'pin', 'unpin'
  -- Would update space_posts or a new featured_media table
  -- Placeholder for future implementation
  RETURN jsonb_build_object('ok', true, 'action', p_action);
END;
$$;

-- ── Grants ──
REVOKE ALL ON FUNCTION public.private_channel_list_media(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.private_channel_get_media_request(uuid, uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.private_channel_request_media_distribution(uuid, text, text, text) FROM public, anon;
REVOKE ALL ON FUNCTION public.private_channel_set_global_media(uuid, uuid, text) FROM public, anon;

GRANT EXECUTE ON FUNCTION public.private_channel_list_media(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.private_channel_get_media_request(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.private_channel_request_media_distribution(uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.private_channel_set_global_media(uuid, uuid, text) TO authenticated;

COMMIT;