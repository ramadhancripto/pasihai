-- 047 — Private Channel authoritative membership
-- Local only. Do not apply to hosted.
--
-- Why this exists:
-- space_members INSERT allows auth.uid() = user_id with any role, so a
-- user can assign themselves owner, admin, or moderator.
-- UPDATE lets an admin change any role, including their own.
-- is_space_member ignores expires_at, so an expired member still counts.
-- Invitation acceptance is the only trusted writer of an active private
-- membership. A pending invite row is not a membership.
--
-- No new membership table. space_members stays the source.
-- suspended is not added. banned remains the supported denial status.

BEGIN;

CREATE OR REPLACE FUNCTION public.is_space_member(p_space_id uuid, p_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.space_members
    WHERE space_id = p_space_id
      AND user_id = p_user_id
      AND status = 'active'
      AND (expires_at IS NULL OR expires_at > now())
  );
$$;

CREATE OR REPLACE FUNCTION public.private_channel_guard_config()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.private_config IS NOT DISTINCT FROM OLD.private_config THEN
    RETURN NEW;
  END IF;
  IF auth.uid() IS NULL THEN
    IF current_user = 'postgres' THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'private_channel_unauthenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.space_members m
    WHERE m.space_id = NEW.id
      AND m.user_id = auth.uid()
      AND m.role = 'owner'
      AND m.status = 'active'
      AND (m.expires_at IS NULL OR m.expires_at > now())
  ) THEN
    RAISE EXCEPTION 'private_channel_owner_only' USING ERRCODE = '42501';
  END IF;
  NEW.private_config = jsonb_set(COALESCE(NEW.private_config, '{}'::jsonb), '{ownerFinalControl}', 'true'::jsonb, true);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.private_channel_guard_member()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cfg jsonb;
  trusted text;
  acting text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.space_id IS DISTINCT FROM OLD.space_id THEN
    RAISE EXCEPTION 'private_channel_cross_channel' USING ERRCODE = '42501';
  END IF;

  trusted := current_setting('private_channel.trusted_write', true);
  acting := current_setting('role', true);

  -- Fixture seed only: no JWT and the session was not switched to a login role.
  IF auth.uid() IS NULL AND coalesce(acting, '') NOT IN ('authenticated', 'anon', 'service_role') THEN
    RETURN NEW;
  END IF;

  -- Invite RPC only. A client-set GUC is not enough: the outer query must be that function.
  IF trusted = 'invite_accept' AND current_query() ILIKE '%private_channel_accept_invite%' THEN
    IF NEW.user_id IS DISTINCT FROM auth.uid() OR NEW.role <> 'member' OR NEW.status <> 'active' THEN
      RAISE EXCEPTION 'private_channel_invite_invalid' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'private_channel_unauthenticated' USING ERRCODE = '42501';
  END IF;

  SELECT private_config INTO cfg FROM public.spaces WHERE id = NEW.space_id;

  IF TG_OP = 'INSERT' AND NEW.user_id = auth.uid() THEN
    IF NEW.role <> 'member' THEN
      RAISE EXCEPTION 'private_channel_self_role' USING ERRCODE = '42501';
    END IF;
    IF cfg IS NOT NULL AND NEW.status <> 'pending' THEN
      RAISE EXCEPTION 'private_channel_self_activate' USING ERRCODE = '42501';
    END IF;
    IF cfg IS NOT NULL AND COALESCE(cfg ->> 'accessPolicy', 'request') IN ('invitation', 'link') THEN
      RAISE EXCEPTION 'private_channel_invite_required' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' AND NEW.user_id IS DISTINCT FROM auth.uid() THEN
    IF cfg IS NULL THEN
      RETURN NEW;
    END IF;
    IF NOT public.is_space_member(NEW.space_id, auth.uid()) THEN
      RAISE EXCEPTION 'private_channel_member_denied' USING ERRCODE = '42501';
    END IF;
    IF NEW.role = 'owner' THEN
      RAISE EXCEPTION 'private_channel_owner_grant' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.space_members m
      WHERE m.space_id = NEW.space_id
        AND m.user_id = auth.uid()
        AND m.role = 'owner'
        AND m.status = 'active'
        AND (m.expires_at IS NULL OR m.expires_at > now())
    ) THEN
      RAISE EXCEPTION 'private_channel_role_denied' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.user_id = auth.uid() THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'private_channel_self_role' USING ERRCODE = '42501';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'left' THEN
      RAISE EXCEPTION 'private_channel_self_status' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF cfg IS NULL THEN
      RETURN NEW;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.space_members m
      WHERE m.space_id = NEW.space_id
        AND m.user_id = auth.uid()
        AND m.role = 'owner'
        AND m.status = 'active'
        AND (m.expires_at IS NULL OR m.expires_at > now())
    ) THEN
      RAISE EXCEPTION 'private_channel_role_denied' USING ERRCODE = '42501';
    END IF;
    IF OLD.role = 'owner' OR NEW.role = 'owner' THEN
      RAISE EXCEPTION 'private_channel_owner_protected' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'private_channel_uncertain' USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS space_members_private_guard ON public.space_members;
CREATE TRIGGER space_members_private_guard
  BEFORE INSERT OR UPDATE ON public.space_members
  FOR EACH ROW
  EXECUTE FUNCTION public.private_channel_guard_member();

CREATE OR REPLACE FUNCTION public.private_channel_accept_invite(p_space uuid, p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  hash text;
  inv public.space_invites%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR p_token IS NULL OR length(p_token) < 16 THEN
    RAISE EXCEPTION 'private_channel_invite_invalid' USING ERRCODE = '42501';
  END IF;
  hash := encode(digest(p_token, 'sha256'), 'hex');
  SELECT * INTO inv FROM public.space_invites
   WHERE space_id = p_space AND token_hash = hash
   FOR UPDATE;
  IF NOT FOUND OR inv.revoked_at IS NOT NULL OR (inv.expires_at IS NOT NULL AND inv.expires_at <= now()) OR inv.uses >= inv.max_uses THEN
    RAISE EXCEPTION 'private_channel_invite_invalid' USING ERRCODE = '42501';
  END IF;
  IF inv.bound_user_id IS NOT NULL AND inv.bound_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'private_channel_invite_bound' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('private_channel.trusted_write', 'invite_accept', true);
  INSERT INTO public.space_members (space_id, user_id, role, status)
  VALUES (p_space, auth.uid(), 'member', 'active')
  ON CONFLICT (space_id, user_id) DO UPDATE
    SET status = 'active', role = 'member'
    WHERE public.space_members.role <> 'owner';
  PERFORM set_config('private_channel.trusted_write', '', true);
  UPDATE public.space_invites SET uses = uses + 1 WHERE id = inv.id;
  RETURN jsonb_build_object('status', 'active');
END;
$$;

REVOKE ALL ON FUNCTION public.private_channel_guard_member() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.private_channel_guard_config() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.private_channel_accept_invite(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.private_channel_accept_invite(uuid, text) TO authenticated;

-- Policies must not query space_members directly (that recurses under FORCE RLS).
CREATE OR REPLACE FUNCTION public.space_member_can_manage(p_space uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.space_members
    WHERE space_id = p_space
      AND user_id = auth.uid()
      AND role IN ('owner', 'admin')
      AND status = 'active'
      AND (expires_at IS NULL OR expires_at > now())
  );
$$;

REVOKE ALL ON FUNCTION public.space_member_can_manage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.space_member_can_manage(uuid) TO authenticated;

DROP POLICY IF EXISTS "space_members_insert_join" ON public.space_members;
CREATE POLICY "space_members_insert_join"
  ON public.space_members FOR INSERT
  WITH CHECK (
    (auth.uid() IS NOT NULL AND auth.uid() = user_id)
    OR public.space_member_can_manage(space_id)
  );

DROP POLICY IF EXISTS "space_members_update_admin" ON public.space_members;
CREATE POLICY "space_members_update_admin"
  ON public.space_members FOR UPDATE
  USING (public.space_member_can_manage(space_id))
  WITH CHECK (public.space_member_can_manage(space_id));

COMMIT;
