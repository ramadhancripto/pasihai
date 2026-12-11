-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 077: Community Governance
--
-- Adds RPCs for community configuration, drafts, disputes, versions, emergency, transfer, learning.
-- Dependency: 014 (spaces), 042 (community_platform_config), 043 (group_creation_stages), 063 (space_ownership_and_governance)
-- Tables: spaces, space_members, chat_conversations, chat_participants
-- ══════════════════════════════════════════════════════════════

BEGIN;

-- ── Community drafts table ──
CREATE TABLE IF NOT EXISTS public.community_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  draft_type text NOT NULL CHECK (draft_type IN ('config', 'identity', 'rules', 'description')),
  draft_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (space_id, user_id, draft_type)
);

CREATE INDEX IF NOT EXISTS idx_community_drafts_space ON public.community_drafts(space_id);
CREATE INDEX IF NOT EXISTS idx_community_drafts_user ON public.community_drafts(user_id);

ALTER TABLE public.community_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_drafts FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "community_drafts_select_own" ON public.community_drafts;
CREATE POLICY "community_drafts_select_own" ON public.community_drafts
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "community_drafts_insert_own" ON public.community_drafts;
CREATE POLICY "community_drafts_insert_own" ON public.community_drafts
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "community_drafts_update_own" ON public.community_drafts;
CREATE POLICY "community_drafts_update_own" ON public.community_drafts
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "community_drafts_delete_own" ON public.community_drafts;
CREATE POLICY "community_drafts_delete_own" ON public.community_drafts
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- ── Community versions table ──
CREATE TABLE IF NOT EXISTS public.community_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  version_number int NOT NULL,
  config_snapshot jsonb NOT NULL,
  identity_snapshot jsonb,
  created_by uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  description text
);

CREATE INDEX IF NOT EXISTS idx_community_versions_space ON public.community_versions(space_id, version_number DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uniq_community_versions_space_version ON public.community_versions(space_id, version_number);

ALTER TABLE public.community_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_versions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "community_versions_select_member" ON public.community_versions;
CREATE POLICY "community_versions_select_member" ON public.community_versions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.space_members sm
      WHERE sm.space_id = community_versions.space_id AND sm.user_id = auth.uid() AND sm.status = 'active'
    )
  );

-- Only owner/admin can create versions
DROP POLICY IF EXISTS "community_versions_insert_admin" ON public.community_versions;
CREATE POLICY "community_versions_insert_admin" ON public.community_versions
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.space_members sm
      WHERE sm.space_id = community_versions.space_id AND sm.user_id = auth.uid() AND sm.role IN ('owner', 'admin') AND sm.status = 'active'
    )
  );

-- ── Community disputes table ──
CREATE TABLE IF NOT EXISTS public.community_disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('member', 'content', 'config', 'moderation')),
  target_id uuid,
  reason text NOT NULL CHECK (reason IN ('harassment', 'spam', 'policy_violation', 'abuse_of_power', 'content_dispute', 'other')),
  details text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'investigating', 'resolved', 'dismissed')),
  resolved_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  resolved_at timestamptz,
  resolution_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_community_disputes_space ON public.community_disputes(space_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_disputes_reporter ON public.community_disputes(reporter_id);

ALTER TABLE public.community_disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_disputes FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "community_disputes_select_own" ON public.community_disputes;
CREATE POLICY "community_disputes_select_own" ON public.community_disputes
  FOR SELECT TO authenticated
  USING (reporter_id = auth.uid());

DROP POLICY IF EXISTS "community_disputes_select_admin" ON public.community_disputes;
CREATE POLICY "community_disputes_select_admin" ON public.community_disputes
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.space_members sm
      WHERE sm.space_id = community_disputes.space_id AND sm.user_id = auth.uid() AND sm.role IN ('owner', 'admin') AND sm.status = 'active'
    )
  );

DROP POLICY IF EXISTS "community_disputes_insert_own" ON public.community_disputes;
CREATE POLICY "community_disputes_insert_own" ON public.community_disputes
  FOR INSERT TO authenticated
  WITH CHECK (reporter_id = auth.uid());

-- ── Community learning/resources table ──
CREATE TABLE IF NOT EXISTS public.community_learning (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) <= 200),
  description text,
  content_type text NOT NULL CHECK (content_type IN ('article', 'video', 'link', 'document', 'guide')),
  content_url text CHECK (content_url IS NULL OR content_url ~ '^https?://'),
  content_data jsonb,
  author_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  is_published boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_community_learning_space ON public.community_learning(space_id, is_published, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_learning_author ON public.community_learning(author_id);

ALTER TABLE public.community_learning ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_learning FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "community_learning_select_published" ON public.community_learning;
CREATE POLICY "community_learning_select_published" ON public.community_learning
  FOR SELECT TO authenticated
  USING (
    is_published = true
    AND EXISTS (
      SELECT 1 FROM public.space_members sm
      WHERE sm.space_id = community_learning.space_id AND sm.user_id = auth.uid() AND sm.status = 'active'
    )
  );

DROP POLICY IF EXISTS "community_learning_select_author" ON public.community_learning;
CREATE POLICY "community_learning_select_author" ON public.community_learning
  FOR SELECT TO authenticated
  USING (author_id = auth.uid());

DROP POLICY IF EXISTS "community_learning_insert_author" ON public.community_learning;
CREATE POLICY "community_learning_insert_author" ON public.community_learning
  FOR INSERT TO authenticated
  WITH CHECK (author_id = auth.uid());

DROP POLICY IF EXISTS "community_learning_update_author" ON public.community_learning;
CREATE POLICY "community_learning_update_author" ON public.community_learning
  FOR UPDATE TO authenticated
  USING (author_id = auth.uid())
  WITH CHECK (author_id = auth.uid());

-- ── Emergency mode table ──
CREATE TABLE IF NOT EXISTS public.community_emergency (
  space_id uuid PRIMARY KEY REFERENCES public.spaces(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  enabled_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  enabled_at timestamptz,
  disabled_at timestamptz,
  reason text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.community_emergency ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_emergency FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "community_emergency_select_member" ON public.community_emergency;
CREATE POLICY "community_emergency_select_member" ON public.community_emergency
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.space_members sm
      WHERE sm.space_id = community_emergency.space_id AND sm.user_id = auth.uid() AND sm.status = 'active'
    )
  );

DROP POLICY IF EXISTS "community_emergency_update_admin" ON public.community_emergency;
CREATE POLICY "community_emergency_update_admin" ON public.community_emergency
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.space_members sm
      WHERE sm.space_id = community_emergency.space_id AND sm.user_id = auth.uid() AND sm.role IN ('owner', 'admin') AND sm.status = 'active'
    )
  );

-- ── Updated at triggers ──
DROP TRIGGER IF EXISTS trg_community_drafts_updated_at ON public.community_drafts;
CREATE TRIGGER trg_community_drafts_updated_at
  BEFORE UPDATE ON public.community_drafts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_community_disputes_updated_at ON public.community_disputes;
CREATE TRIGGER trg_community_disputes_updated_at
  BEFORE UPDATE ON public.community_disputes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_community_learning_updated_at ON public.community_learning;
CREATE TRIGGER trg_community_learning_updated_at
  BEFORE UPDATE ON public.community_learning
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ── Get community config ──
CREATE OR REPLACE FUNCTION public.community_get_config(p_space uuid)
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
  WHERE id = p_space AND deleted_at IS NULL AND type = 'community';

  IF NOT FOUND OR v_cfg IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_community');
  END IF;

  IF NOT public.private_channel_member_active(p_space, v_actor) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_member');
  END IF;

  RETURN jsonb_build_object('ok', true, 'config', COALESCE(v_cfg, '{}'::jsonb));
END;
$$;

-- ── Set community config (owner/admin only) ──
CREATE OR REPLACE FUNCTION public.community_set_config(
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
  WHERE id = p_space AND deleted_at IS NULL AND type = 'community';

  IF NOT FOUND OR v_cfg IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_community');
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

  v_new_config := COALESCE(v_cfg, '{}'::jsonb) || p_config;

  UPDATE public.spaces
  SET private_config = v_new_config
  WHERE id = p_space;

  RETURN jsonb_build_object('ok', true, 'config', v_new_config);
END;
$$;

-- ── Save community draft ──
CREATE OR REPLACE FUNCTION public.community_save_draft(
  p_space uuid,
  p_draft jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_draft_type text;
  v_draft_data jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated');
  END IF;

  IF NOT public.private_channel_member_active(p_space, v_actor) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_member');
  END IF;

  v_draft_type := COALESCE(p_draft->>'draftType', 'config');
  v_draft_data := p_draft;

  INSERT INTO public.community_drafts (space_id, user_id, draft_type, draft_data)
  VALUES (p_space, v_actor, v_draft_type, v_draft_data)
  ON CONFLICT (space_id, user_id, draft_type) DO UPDATE SET
    draft_data = EXCLUDED.draft_data,
    updated_at = now();

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ── Get community draft ──
CREATE OR REPLACE FUNCTION public.community_get_draft(p_space uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_drafts jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated');
  END IF;

  IF NOT public.private_channel_member_active(p_space, v_actor) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_member');
  END IF;

  SELECT jsonb_agg(jsonb_build_object(
    'id', id,
    'draftType', draft_type,
    'draftData', draft_data,
    'updatedAt', updated_at
  )) INTO v_drafts
  FROM public.community_drafts
  WHERE space_id = p_space AND user_id = v_actor;

  RETURN jsonb_build_object('ok', true, 'drafts', COALESCE(v_drafts, '[]'::jsonb));
END;
$$;

-- ── Publish community config ──
CREATE OR REPLACE FUNCTION public.community_publish_config(p_space uuid)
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
  WHERE id = p_space AND deleted_at IS NULL AND type = 'community';

  IF NOT FOUND OR v_cfg IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_community');
  END IF;

  SELECT m.role INTO v_role
  FROM public.space_members m
  WHERE m.space_id = p_space AND m.user_id = v_actor AND m.status = 'active'
    AND (m.expires_at IS NULL OR m.expires_at > now());

  IF v_role NOT IN ('owner', 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'permission_denied');
  END IF;

  -- Mark config as published
  v_cfg := v_cfg || jsonb_build_object('published', true, 'publishedAt', now(), 'publishedBy', v_actor);

  UPDATE public.spaces
  SET private_config = v_cfg
  WHERE id = p_space;

  -- Create a version snapshot
  INSERT INTO public.community_versions (space_id, version_number, config_snapshot, identity_snapshot, created_by, description)
  SELECT p_space,
    COALESCE((SELECT max(version_number) FROM public.community_versions WHERE space_id = p_space), 0) + 1,
    v_cfg,
    (SELECT private_config FROM public.spaces WHERE id = p_space) -> 'identity',
    v_actor,
    'Published config'
  ON CONFLICT DO NOTHING;

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ── File dispute ──
CREATE OR REPLACE FUNCTION public.community_file_dispute(
  p_space uuid,
  p_reason text,
  p_details text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_dispute_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated');
  END IF;

  IF NOT public.private_channel_member_active(p_space, v_actor) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_member');
  END IF;

  INSERT INTO public.community_disputes (space_id, reporter_id, target_type, reason, details)
  VALUES (p_space, v_actor, 'moderation', p_reason, p_details)
  RETURNING id INTO v_dispute_id;

  RETURN jsonb_build_object('ok', true, 'disputeId', v_dispute_id);
END;
$$;

-- ── List disputes ──
CREATE OR REPLACE FUNCTION public.community_list_disputes(p_space uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_role text;
  v_disputes jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated');
  END IF;

  IF NOT public.private_channel_member_active(p_space, v_actor) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_member');
  END IF;

  SELECT m.role INTO v_role
  FROM public.space_members m
  WHERE m.space_id = p_space AND m.user_id = v_actor AND m.status = 'active'
    AND (m.expires_at IS NULL OR m.expires_at > now());

  -- Admins see all, users see their own
  IF v_role IN ('owner', 'admin') THEN
    SELECT jsonb_agg(jsonb_build_object(
      'id', id,
      'reporterId', reporter_id,
      'targetType', target_type,
      'targetId', target_id,
      'reason', reason,
      'details', details,
      'status', status,
      'createdAt', created_at
    ) ORDER BY created_at DESC) INTO v_disputes
    FROM public.community_disputes
    WHERE space_id = p_space;
  ELSE
    SELECT jsonb_agg(jsonb_build_object(
      'id', id,
      'targetType', target_type,
      'targetId', target_id,
      'reason', reason,
      'details', details,
      'status', status,
      'createdAt', created_at
    ) ORDER BY created_at DESC) INTO v_disputes
    FROM public.community_disputes
    WHERE space_id = p_space AND reporter_id = v_actor;
  END IF;

  RETURN jsonb_build_object('ok', true, 'disputes', COALESCE(v_disputes, '[]'::jsonb));
END;
$$;

-- ── Resolve dispute ──
CREATE OR REPLACE FUNCTION public.community_resolve_dispute(
  p_space uuid,
  p_dispute_id uuid,
  p_action text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_role text;
  v_dispute public.community_disputes%ROWTYPE;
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

  SELECT * INTO v_dispute
  FROM public.community_disputes
  WHERE id = p_dispute_id AND space_id = p_space;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;

  IF p_action = 'uphold' THEN
    UPDATE public.community_disputes
    SET status = 'resolved', resolved_by = v_actor, resolved_at = now()
    WHERE id = p_dispute_id;
  ELSIF p_action = 'dismiss' THEN
    UPDATE public.community_disputes
    SET status = 'dismissed', resolved_by = v_actor, resolved_at = now()
    WHERE id = p_dispute_id;
  ELSE
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_action');
  END IF;

  RETURN jsonb_build_object('ok', true, 'action', p_action);
END;
$$;

-- ── List community versions ──
CREATE OR REPLACE FUNCTION public.community_list_versions(p_space uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_versions jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated');
  END IF;

  IF NOT public.private_channel_member_active(p_space, v_actor) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_member');
  END IF;

  SELECT jsonb_agg(jsonb_build_object(
    'id', id,
    'versionNumber', version_number,
    'createdBy', created_by,
    'createdAt', created_at,
    'description', description
  ) ORDER BY version_number DESC) INTO v_versions
  FROM public.community_versions
  WHERE space_id = p_space;

  RETURN jsonb_build_object('ok', true, 'versions', COALESCE(v_versions, '[]'::jsonb));
END;
$$;

-- ── Restore community version ──
CREATE OR REPLACE FUNCTION public.community_restore_version(
  p_space uuid,
  p_version_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_role text;
  v_version public.community_versions%ROWTYPE;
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

  SELECT * INTO v_version
  FROM public.community_versions
  WHERE id = p_version_id AND space_id = p_space;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;

  -- Restore config from snapshot
  UPDATE public.spaces
  SET private_config = v_version.config_snapshot
  WHERE id = p_space;

  RETURN jsonb_build_object('ok', true, 'restoredVersion', v_version.version_number);
END;
$$;

-- ── Transfer community ownership ──
CREATE OR REPLACE FUNCTION public.community_transfer_ownership(
  p_space uuid,
  p_new_owner uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_role text;
  v_target_exists boolean;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated');
  END IF;

  SELECT m.role INTO v_role
  FROM public.space_members m
  WHERE m.space_id = p_space AND m.user_id = v_actor AND m.status = 'active'
    AND (m.expires_at IS NULL OR m.expires_at > now());

  IF v_role <> 'owner' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'owner_only');
  END IF;

  -- Check target is an active member
  SELECT EXISTS (
    SELECT 1 FROM public.space_members
    WHERE space_id = p_space AND user_id = p_new_owner AND status = 'active'
      AND (expires_at IS NULL OR expires_at > now())
  ) INTO v_target_exists;

  IF NOT v_target_exists THEN
    RETURN jsonb_build_object('ok', false, 'code', 'target_not_member');
  END IF;

  -- Transfer ownership
  UPDATE public.space_members
  SET role = 'owner'
  WHERE space_id = p_space AND user_id = p_new_owner;

  UPDATE public.space_members
  SET role = 'admin'
  WHERE space_id = p_space AND user_id = v_actor;

  UPDATE public.spaces
  SET creator_id = p_new_owner
  WHERE id = p_space;

  RETURN jsonb_build_object('ok', true, 'newOwner', p_new_owner);
END;
$$;

-- ── Set emergency mode ──
CREATE OR REPLACE FUNCTION public.community_set_emergency(
  p_space uuid,
  p_enabled boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_role text;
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

  INSERT INTO public.community_emergency (space_id, enabled, enabled_by, enabled_at, disabled_at, reason)
  VALUES (p_space, p_enabled, v_actor, now(), NULL, 'Emergency mode ' || CASE WHEN p_enabled THEN 'enabled' ELSE 'disabled' END)
  ON CONFLICT (space_id) DO UPDATE SET
    enabled = EXCLUDED.enabled,
    enabled_by = EXCLUDED.enabled_by,
    enabled_at = CASE WHEN EXCLUDED.enabled THEN EXCLUDED.enabled_at ELSE community_emergency.enabled_at END,
    disabled_at = CASE WHEN NOT EXCLUDED.enabled THEN EXCLUDED.enabled_at ELSE community_emergency.disabled_at END,
    updated_at = now();

  RETURN jsonb_build_object('ok', true, 'enabled', p_enabled);
END;
$$;

-- ── Get learning resources ──
CREATE OR REPLACE FUNCTION public.community_get_learning(p_space uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_learning jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated');
  END IF;

  IF NOT public.private_channel_member_active(p_space, v_actor) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_member');
  END IF;

  SELECT jsonb_agg(jsonb_build_object(
    'id', id,
    'title', title,
    'description', description,
    'contentType', content_type,
    'contentUrl', content_url,
    'authorId', author_id,
    'isPublished', is_published,
    'publishedAt', published_at,
    'createdAt', created_at
  ) ORDER BY created_at DESC) INTO v_learning
  FROM public.community_learning
  WHERE space_id = p_space
    AND (is_published = true OR author_id = v_actor);

  RETURN jsonb_build_object('ok', true, 'learning', COALESCE(v_learning, '[]'::jsonb));
END;
$$;

-- ── Grants ──
REVOKE ALL ON FUNCTION public.community_get_config(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.community_set_config(uuid, jsonb) FROM public, anon;
REVOKE ALL ON FUNCTION public.community_save_draft(uuid, jsonb) FROM public, anon;
REVOKE ALL ON FUNCTION public.community_get_draft(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.community_publish_config(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.community_file_dispute(uuid, text, text) FROM public, anon;
REVOKE ALL ON FUNCTION public.community_list_disputes(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.community_resolve_dispute(uuid, uuid, text) FROM public, anon;
REVOKE ALL ON FUNCTION public.community_list_versions(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.community_restore_version(uuid, uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.community_transfer_ownership(uuid, uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.community_set_emergency(uuid, boolean) FROM public, anon;
REVOKE ALL ON FUNCTION public.community_get_learning(uuid) FROM public, anon;

GRANT EXECUTE ON FUNCTION public.community_get_config(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.community_set_config(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.community_save_draft(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.community_get_draft(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.community_publish_config(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.community_file_dispute(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.community_list_disputes(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.community_resolve_dispute(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.community_list_versions(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.community_restore_version(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.community_transfer_ownership(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.community_set_emergency(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.community_get_learning(uuid) TO authenticated;

COMMIT;