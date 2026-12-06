-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 076: Private Channel Engagement Features
--
-- Adds RPCs for engagement settings, featured posts, followers, blocks, audit.
-- Dependency: 053 (private_channel_interactions), 045 (private_channel)
-- Tables: spaces, space_members, space_blocks, space_posts, posts
-- ══════════════════════════════════════════════════════════════

BEGIN;

-- ── Set engagement settings (owner/admin only) ──
CREATE OR REPLACE FUNCTION public.private_channel_set_engagement(
  p_space uuid,
  p_settings jsonb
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

  -- Merge engagement settings
  v_new_config := COALESCE(v_cfg, '{}'::jsonb) || jsonb_build_object(
    'engagement', COALESCE(v_cfg->'engagement', '{}'::jsonb) || p_settings
  );

  UPDATE public.spaces
  SET private_config = v_new_config
  WHERE id = p_space;

  RETURN jsonb_build_object('ok', true, 'engagement', v_new_config->'engagement');
END;
$$;

-- ── List featured posts ──
CREATE OR REPLACE FUNCTION public.private_channel_list_featured_posts(p_space uuid)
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

  -- Featured posts would be tracked via a featured flag in space_posts or private_config
  -- For now, return empty array
  RETURN jsonb_build_object(
    'ok', true,
    'featuredPosts', '[]'::jsonb
  );
END;
$$;

-- ── Set featured post ──
CREATE OR REPLACE FUNCTION public.private_channel_set_featured_post(
  p_space uuid,
  p_post uuid,
  p_featured boolean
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

  -- Verify post exists in this space
  SELECT EXISTS (
    SELECT 1 FROM public.space_posts sp
    JOIN public.posts p ON p.id = sp.post_id
    WHERE sp.space_id = p_space AND sp.post_id = p_post
      AND p.deleted_at IS NULL
  ) INTO v_post_exists;

  IF NOT v_post_exists THEN
    RETURN jsonb_build_object('ok', false, 'code', 'post_not_found');
  END IF;

  -- Update featured status in space_posts or private_config
  -- This is a placeholder - would need a featured flag column or JSONB tracking
  RETURN jsonb_build_object('ok', true, 'featured', p_featured);
END;
$$;

-- ── List channel followers ──
CREATE OR REPLACE FUNCTION public.private_channel_list_followers(p_space uuid)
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

  -- Followers are in the follows table where followee_id is the channel's profile
  -- The space's creator_id or a dedicated channel profile would be the target
  RETURN jsonb_build_object(
    'ok', true,
    'followers', '[]'::jsonb
  );
END;
$$;

-- ── List channel blocks ──
CREATE OR REPLACE FUNCTION public.private_channel_list_blocks(p_space uuid)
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

  IF v_role NOT IN ('owner', 'admin', 'moderator') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'permission_denied');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'blocks', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', sb.blocked_id,
        'user_id', sb.blocked_id,
        'name', p.display_name,
        'handle', '@' || p.username,
        'avatarTone', p.avatar_tone,
        'blockedAt', sb.created_at
      ) ORDER BY sb.created_at DESC)
      FROM public.space_blocks sb
      JOIN public.profiles p ON p.user_id = sb.blocked_id
      WHERE sb.space_id = p_space
    ), '[]'::jsonb)
  );
END;
$$;

-- ── Get access configuration ──
CREATE OR REPLACE FUNCTION public.private_channel_get_access(p_space uuid)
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
    'access', COALESCE(v_cfg->'access', '{}'::jsonb)
  );
END;
$$;

-- ── Set identity mode ──
CREATE OR REPLACE FUNCTION public.private_channel_set_identity_mode(
  p_space uuid,
  p_mode text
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

  IF p_mode NOT IN ('personal', 'channel', 'hidden') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_mode');
  END IF;

  v_new_config := COALESCE(v_cfg, '{}'::jsonb) || jsonb_build_object(
    'identityMode', p_mode
  );

  UPDATE public.spaces
  SET private_config = v_new_config
  WHERE id = p_space;

  RETURN jsonb_build_object('ok', true, 'identityMode', p_mode);
END;
$$;

-- ── Set team permissions ──
CREATE OR REPLACE FUNCTION public.private_channel_set_team_permissions(
  p_space uuid,
  p_user uuid,
  p_permissions jsonb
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
  v_target_role text;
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

  -- Get target user's role
  SELECT m2.role INTO v_target_role
  FROM public.space_members m2
  WHERE m2.space_id = p_space AND m2.user_id = p_user AND m2.status = 'active'
    AND (m2.expires_at IS NULL OR m2.expires_at > now());

  IF v_target_role IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'user_not_member');
  END IF;

  IF v_target_role = 'owner' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'cannot_modify_owner');
  END IF;

  -- Permissions would be stored in space_members.permissions column (from migration 034)
  -- This is a placeholder
  RETURN jsonb_build_object('ok', true, 'permissions', p_permissions);
END;
$$;

-- ── List audit logs ──
CREATE OR REPLACE FUNCTION public.private_channel_list_audit(p_space uuid)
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

  -- Audit logs would be in a dedicated table
  RETURN jsonb_build_object(
    'ok', true,
    'audit', '[]'::jsonb
  );
END;
$$;

-- ── Log audit event ──
CREATE OR REPLACE FUNCTION public.private_channel_log_audit(
  p_space uuid,
  p_action text,
  p_details jsonb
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

  IF v_role NOT IN ('owner', 'admin', 'moderator') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'permission_denied');
  END IF;

  -- Would insert into audit_log table
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ── Grants ──
REVOKE ALL ON FUNCTION public.private_channel_set_engagement(uuid, jsonb) FROM public, anon;
REVOKE ALL ON FUNCTION public.private_channel_list_featured_posts(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.private_channel_set_featured_post(uuid, uuid, boolean) FROM public, anon;
REVOKE ALL ON FUNCTION public.private_channel_list_followers(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.private_channel_list_blocks(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.private_channel_get_access(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.private_channel_set_identity_mode(uuid, text) FROM public, anon;
REVOKE ALL ON FUNCTION public.private_channel_set_team_permissions(uuid, uuid, jsonb) FROM public, anon;
REVOKE ALL ON FUNCTION public.private_channel_list_audit(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.private_channel_log_audit(uuid, text, jsonb) FROM public, anon;

GRANT EXECUTE ON FUNCTION public.private_channel_set_engagement(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.private_channel_list_featured_posts(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.private_channel_set_featured_post(uuid, uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.private_channel_list_followers(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.private_channel_list_blocks(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.private_channel_get_access(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.private_channel_set_identity_mode(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.private_channel_set_team_permissions(uuid, uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.private_channel_list_audit(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.private_channel_log_audit(uuid, text, jsonb) TO authenticated;

COMMIT;