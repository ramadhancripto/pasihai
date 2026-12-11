-- 079 — Fail closed on community governance mutations (requires 077).
-- Keep the existing RPC signatures, storage, and membership/config triggers.
-- No application data is rewritten by this migration.
BEGIN;

-- Internal only: bind authorization to the caller, a live community and a
-- current membership. A missing membership returns NULL; deny it explicitly.
CREATE OR REPLACE FUNCTION public.community_governance_actor_role(p_space uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT m.role
  FROM public.space_members AS m
  JOIN public.spaces AS s ON s.id = m.space_id
  WHERE s.id = p_space AND s.type = 'community' AND s.deleted_at IS NULL
    AND m.user_id = auth.uid() AND m.status = 'active'
    AND (m.expires_at IS NULL OR m.expires_at > now());
$$;

REVOKE ALL ON FUNCTION public.community_governance_actor_role(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

-- These are RPC-owned writes. Restrictive policies override 077's permissive
-- INSERT policies without changing reads or the service role's RLS bypass.
DROP POLICY IF EXISTS community_versions_insert_rpc_only ON public.community_versions;
CREATE POLICY community_versions_insert_rpc_only ON public.community_versions
  AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (false);
DROP POLICY IF EXISTS community_disputes_insert_rpc_only ON public.community_disputes;
CREATE POLICY community_disputes_insert_rpc_only ON public.community_disputes
  AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (false);
DROP POLICY IF EXISTS community_emergency_insert_rpc_only ON public.community_emergency;
CREATE POLICY community_emergency_insert_rpc_only ON public.community_emergency
  AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (false);

CREATE OR REPLACE FUNCTION public.community_set_config(p_space uuid, p_config jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_cfg jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated');
  END IF;

  v_role := public.community_governance_actor_role(p_space);
  IF v_role IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_member');
  END IF;
  IF v_role NOT IN ('owner', 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'permission_denied');
  END IF;
  IF jsonb_typeof(p_config) IS DISTINCT FROM 'object' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_config');
  END IF;

  UPDATE public.spaces
  SET private_config = private_config || p_config
  WHERE id = p_space AND type = 'community' AND deleted_at IS NULL AND private_config IS NOT NULL
  RETURNING private_config INTO v_cfg;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_community');
  END IF;
  RETURN jsonb_build_object('ok', true, 'config', v_cfg);
END;
$$;

CREATE OR REPLACE FUNCTION public.community_publish_config(p_space uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_cfg jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated');
  END IF;
  IF COALESCE(public.community_governance_actor_role(p_space), '') NOT IN ('owner', 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'permission_denied');
  END IF;

  -- UPDATE locks the community row before version allocation. Save exactly
  -- what the config trigger persisted, and fail atomically on any conflict.
  UPDATE public.spaces
  SET private_config = private_config || jsonb_build_object(
    'published', true, 'publishedAt', now(), 'publishedBy', v_actor)
  WHERE id = p_space AND type = 'community' AND deleted_at IS NULL AND private_config IS NOT NULL
  RETURNING private_config INTO v_cfg;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_community');
  END IF;

  INSERT INTO public.community_versions
    (space_id, version_number, config_snapshot, identity_snapshot, created_by, description)
  SELECT p_space, COALESCE(max(version_number), 0) + 1, v_cfg, v_cfg -> 'identity', v_actor, 'Published config'
  FROM public.community_versions
  WHERE space_id = p_space;

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.community_file_dispute(p_space uuid, p_reason text, p_details text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_dispute_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated');
  END IF;
  IF public.community_governance_actor_role(p_space) IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_member');
  END IF;
  IF p_reason IS NULL OR p_reason NOT IN (
    'harassment', 'spam', 'policy_violation', 'abuse_of_power', 'content_dispute', 'other'
  ) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_reason');
  END IF;

  INSERT INTO public.community_disputes (space_id, reporter_id, target_type, reason, details)
  VALUES (p_space, v_actor, 'moderation', p_reason, p_details)
  RETURNING id INTO v_dispute_id;
  RETURN jsonb_build_object('ok', true, 'disputeId', v_dispute_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.community_resolve_dispute(p_space uuid, p_dispute_id uuid, p_action text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated');
  END IF;
  IF COALESCE(public.community_governance_actor_role(p_space), '') NOT IN ('owner', 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'permission_denied');
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('uphold', 'dismiss') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_action');
  END IF;

  UPDATE public.community_disputes
  SET status = CASE p_action WHEN 'uphold' THEN 'resolved' ELSE 'dismissed' END,
      resolved_by = v_actor, resolved_at = now()
  WHERE id = p_dispute_id AND space_id = p_space;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  RETURN jsonb_build_object('ok', true, 'action', p_action);
END;
$$;

CREATE OR REPLACE FUNCTION public.community_restore_version(p_space uuid, p_version_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_version_number integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated');
  END IF;
  IF COALESCE(public.community_governance_actor_role(p_space), '') NOT IN ('owner', 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'permission_denied');
  END IF;

  UPDATE public.spaces AS s
  SET private_config = v.config_snapshot
  FROM public.community_versions AS v
  WHERE s.id = p_space AND s.type = 'community' AND s.deleted_at IS NULL
    AND v.space_id = s.id AND v.id = p_version_id
  RETURNING v.version_number INTO v_version_number;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  RETURN jsonb_build_object('ok', true, 'restoredVersion', v_version_number);
END;
$$;

CREATE OR REPLACE FUNCTION public.community_transfer_ownership(p_space uuid, p_new_owner uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated');
  END IF;
  IF public.community_governance_actor_role(p_space) IS DISTINCT FROM 'owner' OR NOT EXISTS (
    SELECT 1 FROM public.spaces WHERE id = p_space AND creator_id = v_actor
  ) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'owner_only');
  END IF;
  IF p_new_owner = v_actor THEN
    RETURN jsonb_build_object('ok', false, 'code', 'already_owner');
  END IF;
  IF NOT public.private_channel_member_active(p_space, p_new_owner) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'target_not_member');
  END IF;

  -- Do not bypass existing membership triggers. If a trigger rejects either
  -- role change, the function statement rolls back all three writes.
  UPDATE public.space_members SET role = 'owner' WHERE space_id = p_space AND user_id = p_new_owner;
  UPDATE public.space_members SET role = 'admin' WHERE space_id = p_space AND user_id = v_actor;
  UPDATE public.spaces SET creator_id = p_new_owner WHERE id = p_space;
  RETURN jsonb_build_object('ok', true, 'newOwner', p_new_owner);
END;
$$;

CREATE OR REPLACE FUNCTION public.community_set_emergency(p_space uuid, p_enabled boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated');
  END IF;
  IF COALESCE(public.community_governance_actor_role(p_space), '') NOT IN ('owner', 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'permission_denied');
  END IF;
  IF p_enabled IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_enabled');
  END IF;

  INSERT INTO public.community_emergency AS e (space_id, enabled, enabled_by, enabled_at, disabled_at, reason)
  VALUES (p_space, p_enabled, v_actor, CASE WHEN p_enabled THEN now() END,
          CASE WHEN NOT p_enabled THEN now() END,
          'Emergency mode ' || CASE WHEN p_enabled THEN 'enabled' ELSE 'disabled' END)
  ON CONFLICT (space_id) DO UPDATE SET
    enabled = EXCLUDED.enabled,
    enabled_by = EXCLUDED.enabled_by,
    enabled_at = COALESCE(EXCLUDED.enabled_at, e.enabled_at),
    disabled_at = EXCLUDED.disabled_at,
    reason = EXCLUDED.reason,
    updated_at = now();
  RETURN jsonb_build_object('ok', true, 'enabled', p_enabled);
END;
$$;

COMMIT;
