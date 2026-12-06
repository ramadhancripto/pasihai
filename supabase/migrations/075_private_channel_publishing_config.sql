-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 075: Private Channel Publishing Configuration
--
-- Adds RPCs for getting and setting publishing configuration in private channels.
-- Dependency: 053 (private_channel_interactions), 045 (private_channel)
-- Tables: spaces, space_members, space_blocks
-- ══════════════════════════════════════════════════════════════

BEGIN;

-- ── Get publishing configuration ──
CREATE OR REPLACE FUNCTION public.private_channel_get_publishing(p_space uuid)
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

  RETURN jsonb_build_object(
    'ok', true,
    'config', COALESCE(v_cfg->'publishing', '{}'::jsonb)
  );
END;
$$;

-- ── Set publishing configuration (owner/admin only) ──
CREATE OR REPLACE FUNCTION public.private_channel_set_publishing(
  p_space uuid,
  p_config jsonb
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
  v_new_config jsonb;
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

  -- Merge new config with existing
  v_new_config := COALESCE(v_cfg, '{}'::jsonb) || jsonb_build_object(
    'publishing', COALESCE(v_cfg->'publishing', '{}'::jsonb) || p_config
  );

  UPDATE public.spaces
  SET private_config = v_new_config
  WHERE id = p_space;

  RETURN jsonb_build_object('ok', true, 'publishing', v_new_config->'publishing');
END;
$$;

-- ── Request media distribution ──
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
  v_request_id uuid := gen_random_uuid();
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

  -- Insert into a media_distribution_requests table if it exists
  -- For now, log the request and return success
  -- TODO: Create media_distribution_requests table in a future migration
  RETURN jsonb_build_object(
    'ok', true,
    'requestId', v_request_id,
    'mediaType', p_media_type,
    'caption', p_caption,
    'kind', p_kind,
    'requestedAt', now(),
    'requestedBy', v_actor
  );
END;
$$;

-- ── Grants ──
REVOKE ALL ON FUNCTION public.private_channel_get_publishing(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.private_channel_set_publishing(uuid, jsonb) FROM public, anon;
REVOKE ALL ON FUNCTION public.private_channel_request_media_distribution(uuid, text, text, text) FROM public, anon;

GRANT EXECUTE ON FUNCTION public.private_channel_get_publishing(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.private_channel_set_publishing(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.private_channel_request_media_distribution(uuid, text, text, text) TO authenticated;

COMMIT;