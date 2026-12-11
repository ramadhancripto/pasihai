-- REVIEW ONLY: hosted private-channel interaction and follow notification repair.
-- Sources: the checked-in 045–054, 057 and 069 revisions, ordered atomically.
-- Target only after staging execution and explicit hosted deployment approval.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

DO $preflight$
BEGIN
  IF to_regclass('public.space_invites') IS NOT NULL
    OR to_regclass('public.space_blocks') IS NOT NULL
    OR EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
               WHERE n.nspname = 'public' AND left(p.proname, 16) = 'private_channel_')
    OR to_regprocedure('extensions.digest(text,text)') IS NULL
    OR to_regprocedure('extensions.gen_random_bytes(integer)') IS NULL
  THEN
    RAISE EXCEPTION 'Private-channel baseline differs from inspected hosted snapshot. Reconcile before proceeding.';
  END IF;
END;
$preflight$;


-- SOURCE: 045_private_channel.sql
-- ══════════════════════════════════════════════════════════════
-- 045 — Private Channel persistence + enforcement
--
-- Kwa nini safu mpya: hosted ina public_config (038) na
-- community_config (042). Kuzitumia kwa Private Channel
-- kunachanganya Module 02 na Jumuiya. private_config ni
-- chanzo cha channel binafsi pekee.
--
-- Uanachama unabaki space_members. Mialiko si uanachama:
-- space_invites huhifadhi hash ya token, si token yenyewe.
--
-- HAIJAWEKWA hosted. Idhini tofauti inahitajika.
-- ══════════════════════════════════════════════════════════════


ALTER TABLE public.spaces
  ADD COLUMN IF NOT EXISTS private_config jsonb;

ALTER TABLE public.space_members
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;

COMMENT ON COLUMN public.spaces.private_config IS
  'Private Channel wizard config. Owner-only write. Not a second membership store.';

CREATE TABLE IF NOT EXISTS public.space_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  created_by uuid NOT NULL,
  bound_user_id uuid,
  expires_at timestamptz,
  revoked_at timestamptz,
  uses int NOT NULL DEFAULT 0,
  max_uses int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS space_invites_hash ON public.space_invites(space_id, token_hash);

ALTER TABLE public.space_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.space_invites FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.space_invites FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.space_invites TO authenticated;

DROP POLICY IF EXISTS space_invites_owner_read ON public.space_invites;
CREATE POLICY space_invites_owner_read ON public.space_invites
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.space_members m
      WHERE m.space_id = space_invites.space_id
        AND m.user_id = auth.uid()
        AND m.role = 'owner'
        AND m.status = 'active'
    )
  );

-- Hakuna INSERT ya moja kwa moja: token hutolewa na RPC.

CREATE OR REPLACE FUNCTION public.private_channel_member_active(p_space uuid, p_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.space_members m
    WHERE m.space_id = p_space
      AND m.user_id = p_user
      AND m.status = 'active'
      AND (m.expires_at IS NULL OR m.expires_at > now())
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
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.space_members m
    WHERE m.space_id = NEW.id
      AND m.user_id = auth.uid()
      AND m.role = 'owner'
      AND m.status = 'active'
  ) AND NEW.creator_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'private_channel_owner_only' USING ERRCODE = '42501';
  END IF;
  NEW.private_config = jsonb_set(COALESCE(NEW.private_config, '{}'::jsonb), '{ownerFinalControl}', 'true'::jsonb, true);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS spaces_private_config_guard ON public.spaces;
CREATE TRIGGER spaces_private_config_guard
  BEFORE UPDATE OF private_config ON public.spaces
  FOR EACH ROW
  EXECUTE FUNCTION public.private_channel_guard_config();

CREATE OR REPLACE FUNCTION public.private_channel_guard_post()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cfg jsonb;
  role text;
  kind text;
  allowed boolean;
BEGIN
  SELECT s.private_config INTO cfg FROM public.spaces s WHERE s.id = NEW.space_id;
  IF cfg IS NULL THEN
    RETURN NEW;
  END IF;
  IF NOT public.private_channel_member_active(NEW.space_id, auth.uid()) THEN
    RAISE EXCEPTION 'private_channel_not_member' USING ERRCODE = '42501';
  END IF;
  SELECT m.role INTO role
    FROM public.space_members m
   WHERE m.space_id = NEW.space_id AND m.user_id = auth.uid();
  kind := COALESCE(cfg #>> '{contentTypes,text}', 'true');
  allowed := role = 'owner'
    OR (role = 'admin' AND COALESCE(cfg ->> 'publishAuthority', 'owner_admins') IN ('owner_admins', 'owner_admins_mods', 'all_members'))
    OR (role = 'moderator' AND COALESCE(cfg ->> 'publishAuthority', '') IN ('owner_admins_mods', 'all_members'))
    OR (role = 'member' AND COALESCE(cfg ->> 'publishAuthority', '') = 'all_members');
  IF NOT allowed THEN
    RAISE EXCEPTION 'private_channel_publish_denied' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS space_posts_private_guard ON public.space_posts;
CREATE TRIGGER space_posts_private_guard
  BEFORE INSERT ON public.space_posts
  FOR EACH ROW
  EXECUTE FUNCTION public.private_channel_guard_post();

-- SOURCE: 046_private_channel_invites.sql
-- 046 — Private Channel invite RPCs
-- Inaendelea na 045. Haijawekwa hosted.
-- Token ghafi hairudishwi kwenye jedwali. RPC inarudisha token mara moja tu.


CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION public.private_channel_create_invite(p_space uuid, p_bound uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cfg jsonb;
  token text;
  hash text;
  exp timestamptz;
  row_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'private_channel_unauthenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.space_members m
    WHERE m.space_id = p_space AND m.user_id = auth.uid() AND m.role = 'owner' AND m.status = 'active'
  ) THEN
    RAISE EXCEPTION 'private_channel_invite_denied' USING ERRCODE = '42501';
  END IF;
  SELECT private_config INTO cfg FROM public.spaces WHERE id = p_space;
  IF COALESCE(cfg ->> 'whoCanInvite', 'owner_admins') = 'disabled' THEN
    RAISE EXCEPTION 'private_channel_invite_denied' USING ERRCODE = '42501';
  END IF;
  token := encode(extensions.gen_random_bytes(24), 'hex');
  hash := encode(extensions.digest(token, 'sha256'), 'hex');
  exp := CASE COALESCE(cfg ->> 'inviteLinkExpiry', 'never')
    WHEN '24h' THEN now() + interval '24 hours'
    WHEN '7d' THEN now() + interval '7 days'
    WHEN '30d' THEN now() + interval '30 days'
    ELSE NULL
  END;
  INSERT INTO public.space_invites (space_id, token_hash, created_by, bound_user_id, expires_at)
  VALUES (p_space, hash, auth.uid(), p_bound, exp)
  RETURNING id INTO row_id;
  RETURN jsonb_build_object('id', row_id, 'token', token, 'expiresAt', exp);
END;
$$;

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
  hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  SELECT * INTO inv FROM public.space_invites
   WHERE space_id = p_space AND token_hash = hash
   FOR UPDATE;
  IF NOT FOUND OR inv.revoked_at IS NOT NULL OR (inv.expires_at IS NOT NULL AND inv.expires_at <= now()) OR inv.uses >= inv.max_uses THEN
    RAISE EXCEPTION 'private_channel_invite_invalid' USING ERRCODE = '42501';
  END IF;
  IF inv.bound_user_id IS NOT NULL AND inv.bound_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'private_channel_invite_bound' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.space_members (space_id, user_id, role, status)
  VALUES (p_space, auth.uid(), 'member', 'active')
  ON CONFLICT (space_id, user_id) DO UPDATE SET status = 'active';
  UPDATE public.space_invites SET uses = uses + 1 WHERE id = inv.id;
  RETURN jsonb_build_object('status', 'active');
END;
$$;

CREATE OR REPLACE FUNCTION public.private_channel_revoke_invite(p_space uuid, p_invite uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.space_members m
    WHERE m.space_id = p_space AND m.user_id = auth.uid() AND m.role = 'owner' AND m.status = 'active'
  ) THEN
    RAISE EXCEPTION 'private_channel_invite_denied' USING ERRCODE = '42501';
  END IF;
  UPDATE public.space_invites SET revoked_at = now()
   WHERE id = p_invite AND space_id = p_space AND revoked_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'private_channel_not_found' USING ERRCODE = 'P0002';
  END IF;
  RETURN jsonb_build_object('revoked', true);
END;
$$;

REVOKE ALL ON FUNCTION public.private_channel_create_invite(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.private_channel_accept_invite(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.private_channel_revoke_invite(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.private_channel_member_active(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.private_channel_guard_config() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.private_channel_guard_post() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.private_channel_create_invite(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.private_channel_accept_invite(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.private_channel_revoke_invite(uuid, uuid) TO authenticated;

-- SOURCE: 047_private_channel_membership.sql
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


-- 081 (oracle guard): hoja ya pili lazima iwe auth.uid() kwa anon/authenticated,
-- isipokuwa ndani ya trigger. Vinginevyo RPC hii ingeorodhesha wanachama wa
-- space za siri kwa kubahatisha uuid. search_path '' (058).
CREATE OR REPLACE FUNCTION public.is_space_member(p_space_id uuid, p_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_me uuid := auth.uid();
  v_role text := coalesce(nullif(current_setting('role', true), ''), 'none');
BEGIN
  IF pg_trigger_depth() = 0
     AND p_user_id IS DISTINCT FROM v_me
     AND (v_me IS NOT NULL OR v_role IN ('anon', 'authenticated')) THEN
    RAISE EXCEPTION 'space_member_lookup_forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_space_id IS NULL OR p_user_id IS NULL THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.space_members sm
    WHERE sm.space_id = p_space_id
      AND sm.user_id = p_user_id
      AND sm.status = 'active'
      AND (sm.expires_at IS NULL OR sm.expires_at > now())
  );
END $$;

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

  -- 063: muundaji anakuwa owner wa space aliyoiunda (mara moja tu, kabla ya
  -- mwanachama mwingine yeyote). Bila hili createSpace haipati owner, na owner
  -- hawezi kuchapisha/kusimamia Private Channel yake (regression ya 047).
  IF TG_OP = 'INSERT' AND NEW.user_id = auth.uid() AND NEW.role = 'owner' AND NEW.status = 'active'
     AND EXISTS (SELECT 1 FROM public.spaces s WHERE s.id = NEW.space_id AND s.creator_id = auth.uid())
     AND NOT EXISTS (SELECT 1 FROM public.space_members m WHERE m.space_id = NEW.space_id) THEN
    RETURN NEW;
  END IF;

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
  hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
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

-- SOURCE: 063_space_ownership_and_governance.sql (policy only)
-- G-21: spaces UPDATE ilikuwa wazi kwa mwanachama yeyote. Sasa owner/admin pekee,
-- au muundaji wa space isiyo na owner bado (njia ya urithi kwa data ya zamani).
-- Backfill ya owner ya 063 HAIMO hapa: ni mabadiliko ya data, inahitaji idhini tofauti.
DROP POLICY IF EXISTS "spaces_update_admin" ON public.spaces;
CREATE POLICY "spaces_update_admin" ON public.spaces
  FOR UPDATE
  USING (public.space_member_can_manage(id)
         OR (auth.uid() = creator_id AND NOT EXISTS (
               SELECT 1 FROM public.space_members m WHERE m.space_id = spaces.id AND m.role = 'owner')))
  WITH CHECK (public.space_member_can_manage(id)
         OR (auth.uid() = creator_id AND NOT EXISTS (
               SELECT 1 FROM public.space_members m WHERE m.space_id = spaces.id AND m.role = 'owner')));

-- SOURCE: 048_private_channel_publish.sql
-- Private Channel publishing enforcement. Local only until hosted apply is authorized.
-- Pins live on space_posts. There is no second post table and no schedule worker.

alter table public.space_posts
  add column if not exists pinned boolean not null default false;

create or replace function public.private_channel_can_publish(
  p_space uuid,
  p_kind text default 'text',
  p_visibility text default 'private'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  cfg jsonb;
  st text;
  role text;
  actor uuid := auth.uid();
  kind text := case
    when p_kind in ('photo', 'image') then 'images'
    when p_kind in ('reel', 'video') then 'videos'
    when p_kind in ('file', 'document') then 'documents'
    when p_kind = 'poll' then 'polls'
    when p_kind = 'link' then 'links'
    when p_kind = 'audio' then 'audio'
    else 'text'
  end;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if p_visibility is not null and p_visibility <> 'private' then
    return jsonb_build_object('ok', false, 'code', 'visibility_denied');
  end if;
  select private_config into cfg from public.spaces where id = p_space;
  if cfg is null then
    return jsonb_build_object('ok', false, 'code', 'not_private');
  end if;
  if not public.private_channel_member_active(p_space, actor) then
    return jsonb_build_object('ok', false, 'code', 'not_member');
  end if;
  select m.status, m.role into st, role
  from public.space_members m
  where m.space_id = p_space and m.user_id = actor;
  if st is distinct from 'active' then
    return jsonb_build_object('ok', false, 'code', 'not_active');
  end if;
  if coalesce((cfg #>> array['contentTypes', kind])::boolean, false) is not true then
    return jsonb_build_object('ok', false, 'code', 'type_disabled', 'kind', kind);
  end if;
  if role = 'owner' or role = coalesce(cfg->>'publishAuthority', 'owner')
     or (coalesce(cfg->>'publishAuthority', 'owner') = 'admin' and role in ('owner', 'admin'))
     or (coalesce(cfg->>'publishAuthority', 'owner') = 'moderator' and role in ('owner', 'admin', 'moderator'))
     or coalesce(cfg->>'publishAuthority', 'owner') = 'member' then
    if coalesce((cfg->>'requireApproval')::boolean, false) and role = 'member' then
      return jsonb_build_object('ok', true, 'needsApproval', true);
    end if;
    return jsonb_build_object('ok', true, 'needsApproval', false);
  end if;
  return jsonb_build_object('ok', false, 'code', 'publish_denied');
end;
$$;

create or replace function public.private_channel_can_manage_post(
  p_space uuid,
  p_post uuid,
  p_action text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  cfg jsonb;
  role text;
  author uuid;
  actor uuid := auth.uid();
  scope text;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if p_action not in ('edit', 'delete', 'pin', 'unpin') then
    return jsonb_build_object('ok', false, 'code', 'unsupported');
  end if;
  select private_config into cfg from public.spaces where id = p_space;
  if cfg is null then
    return jsonb_build_object('ok', false, 'code', 'not_private');
  end if;
  if not public.private_channel_member_active(p_space, actor) then
    return jsonb_build_object('ok', false, 'code', 'not_member');
  end if;
  select m.role into role from public.space_members m
  where m.space_id = p_space and m.user_id = actor and m.status = 'active';
  select p.author_id into author from public.posts p where p.id = p_post;
  if p_action in ('pin', 'unpin') then
    scope := coalesce(cfg->>'pinPolicy', 'owner');
  elsif author = actor and coalesce((cfg->>'allowAuthorEdit')::boolean, true) and p_action = 'edit' then
    return jsonb_build_object('ok', true, 'author', true);
  elsif author = actor and coalesce((cfg->>'allowAuthorDelete')::boolean, false) and p_action = 'delete' then
    return jsonb_build_object('ok', true, 'author', true);
  else
    scope := case p_action
      when 'edit' then coalesce(cfg->>'editPolicy', 'owner')
      else coalesce(cfg->>'deletePolicy', 'owner')
    end;
  end if;
  if role = 'owner' or role = scope
     or (scope = 'admin' and role in ('owner', 'admin'))
     or (scope = 'moderator' and role in ('owner', 'admin', 'moderator'))
     or scope = 'member' then
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'code', p_action || '_denied');
end;
$$;

revoke all on function public.private_channel_can_publish(uuid, text, text) from public, anon;
revoke all on function public.private_channel_can_manage_post(uuid, uuid, text) from public, anon;
grant execute on function public.private_channel_can_publish(uuid, text, text) to authenticated;
grant execute on function public.private_channel_can_manage_post(uuid, uuid, text) to authenticated;

create or replace function public.private_channel_guard_post()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  cfg jsonb;
  role text;
  actor uuid := auth.uid();
  post_kind text;
  post_vis text;
  kind text;
begin
  select private_config into cfg from public.spaces where id = new.space_id;
  if cfg is null then
    return new;
  end if;
  if actor is null or not public.private_channel_member_active(new.space_id, actor) then
    raise exception 'private channel membership required' using errcode = '42501';
  end if;
  select p.kind, p.visibility, p.author_id into post_kind, post_vis, role
  from public.posts p where p.id = new.post_id;
  if role is distinct from actor then
    raise exception 'private channel author mismatch' using errcode = '42501';
  end if;
  if post_vis is distinct from 'private' then
    raise exception 'private channel visibility denied' using errcode = '42501';
  end if;
  kind := case
    when post_kind in ('photo', 'image') then 'images'
    when post_kind in ('reel', 'video') then 'videos'
    when post_kind in ('file', 'document') then 'documents'
    when post_kind = 'poll' then 'polls'
    when post_kind = 'link' then 'links'
    when post_kind = 'audio' then 'audio'
    else 'text'
  end;
  if coalesce((cfg #>> array['contentTypes', kind])::boolean, false) is not true then
    raise exception 'private channel content type denied' using errcode = '42501';
  end if;
  select m.role into role from public.space_members m
  where m.space_id = new.space_id and m.user_id = actor and m.status = 'active';
  if not (
    role = 'owner'
    or role = coalesce(cfg->>'publishAuthority', 'owner')
    or (coalesce(cfg->>'publishAuthority', 'owner') = 'admin' and role in ('owner', 'admin'))
    or (coalesce(cfg->>'publishAuthority', 'owner') = 'moderator' and role in ('owner', 'admin', 'moderator'))
    or coalesce(cfg->>'publishAuthority', 'owner') = 'member'
  ) then
    raise exception 'private channel publish denied' using errcode = '42501';
  end if;
  new.pinned := false;
  return new;
end;
$$;

drop policy if exists space_posts_update_pin on public.space_posts;
create policy space_posts_update_pin on public.space_posts
  for update to authenticated
  using (
    (select public.private_channel_can_manage_post(space_id, post_id, case when pinned then 'unpin' else 'pin' end))->>'ok' = 'true'
  )
  with check (
    (select public.private_channel_can_manage_post(space_id, post_id, case when pinned then 'pin' else 'unpin' end))->>'ok' = 'true'
  );

drop policy if exists space_posts_delete_private on public.space_posts;
create policy space_posts_delete_private on public.space_posts
  as restrictive
  for delete to authenticated
  using (
    not exists (select 1 from public.spaces s where s.id = space_posts.space_id and s.private_config is not null)
    or (select public.private_channel_can_manage_post(space_id, post_id, 'delete'))->>'ok' = 'true'
  );

drop policy if exists posts_private_visibility on public.posts;
create policy posts_private_visibility on public.posts
  for update to authenticated
  using (
    author_id = (select auth.uid())
    and not exists (
      select 1 from public.space_posts sp
      join public.spaces s on s.id = sp.space_id
      where sp.post_id = posts.id and s.private_config is not null
    )
  )
  with check (
    author_id = (select auth.uid())
    and (
      not exists (
        select 1 from public.space_posts sp
        join public.spaces s on s.id = sp.space_id
        where sp.post_id = posts.id and s.private_config is not null
      )
      or visibility = 'private'
    )
  );

-- SOURCE: 049_private_channel_publish_remediation.sql
-- Private Channel Phase B2. Local remediation of migration 048.
-- Saved field is publishAuthority. There is no second policy engine and no schedule worker.
-- Unknown scopes fail closed to the most restrictive valid value.

create or replace function public.private_channel_role_allows(p_role text, p_scope text)
returns boolean
language sql
immutable
as $$
  select case
    when p_scope = 'disabled' then false
    when p_role = 'owner' then true
    when p_scope in ('owner_only', 'owner') then false
    when p_scope = 'owner_admins' then p_role = 'admin'
    when p_scope in ('owner_admins_mods', 'mods') then p_role in ('admin', 'moderator')
    when p_scope in ('all_members', 'all') then p_role in ('owner', 'admin', 'moderator', 'member')
    else false
  end;
$$;

create or replace function public.private_channel_content_key(p_kind text)
returns text
language sql
immutable
as $$
  select case
    when p_kind in ('photo', 'image') then 'images'
    when p_kind in ('reel', 'video') then 'videos'
    when p_kind in ('file', 'document') then 'documents'
    when p_kind = 'poll' then 'polls'
    when p_kind = 'link' then 'links'
    when p_kind = 'audio' then 'audio'
    else 'text'
  end;
$$;

create or replace function public.private_channel_scope(p_value text, p_allowed text[], p_restrictive text)
returns text
language sql
immutable
as $$
  select case when p_value = any(p_allowed) then p_value else p_restrictive end;
$$;

create or replace function public.private_channel_can_publish(
  p_space uuid,
  p_kind text default 'text',
  p_visibility text default 'private'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  cfg jsonb;
  role text;
  actor uuid := auth.uid();
  kind text := public.private_channel_content_key(p_kind);
  scope text;
  type_on boolean;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if p_visibility is not null and p_visibility <> 'private' then
    return jsonb_build_object('ok', false, 'code', 'visibility_denied');
  end if;
  select private_config into cfg from public.spaces where id = p_space;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if cfg is null then
    return jsonb_build_object('ok', false, 'code', 'not_private');
  end if;
  if not public.private_channel_member_active(p_space, actor) then
    return jsonb_build_object('ok', false, 'code', 'not_member');
  end if;
  select m.role into role
  from public.space_members m
  where m.space_id = p_space and m.user_id = actor and m.status = 'active'
    and (m.expires_at is null or m.expires_at > now());
  if role is null then
    return jsonb_build_object('ok', false, 'code', 'not_member');
  end if;
  if cfg ? 'contentTypes' then
    type_on := coalesce((cfg #>> array['contentTypes', kind])::boolean, false);
  else
    type_on := kind <> 'polls';
  end if;
  if type_on is not true then
    return jsonb_build_object('ok', false, 'code', 'type_disabled', 'kind', kind);
  end if;
  scope := public.private_channel_scope(
    cfg->>'publishAuthority',
    array['owner_only', 'owner_admins', 'owner_admins_mods', 'all_members'],
    'owner_only'
  );
  if not public.private_channel_role_allows(role, scope) then
    return jsonb_build_object('ok', false, 'code', 'publish_denied');
  end if;
  return jsonb_build_object(
    'ok', true,
    'needsApproval', (cfg->>'approvalPolicy' = 'all' or (cfg->>'approvalPolicy' = 'members' and role = 'member')),
    'worker', false
  );
end;
$$;

create or replace function public.private_channel_can_manage_post(
  p_space uuid,
  p_post uuid,
  p_action text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  cfg jsonb;
  role text;
  author uuid;
  actor uuid := auth.uid();
  edit_policy text;
  delete_policy text;
  pin_policy text;
  linked boolean;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if p_action not in ('edit', 'delete', 'pin', 'unpin') then
    return jsonb_build_object('ok', false, 'code', 'unsupported');
  end if;
  select private_config into cfg from public.spaces where id = p_space;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if cfg is null then
    return jsonb_build_object('ok', false, 'code', 'not_private');
  end if;
  if not public.private_channel_member_active(p_space, actor) then
    return jsonb_build_object('ok', false, 'code', 'not_member');
  end if;
  select m.role into role
  from public.space_members m
  where m.space_id = p_space and m.user_id = actor and m.status = 'active'
    and (m.expires_at is null or m.expires_at > now());
  if role is null then
    return jsonb_build_object('ok', false, 'code', 'not_member');
  end if;
  select p.author_id into author from public.posts p where p.id = p_post;
  if author is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  select exists (
    select 1 from public.space_posts sp
    where sp.space_id = p_space and sp.post_id = p_post
  ) into linked;
  if not linked then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if p_action in ('pin', 'unpin') then
    if not linked then
      return jsonb_build_object('ok', false, 'code', 'not_found');
    end if;
    pin_policy := public.private_channel_scope(cfg->>'pinPolicy', array['owner_only', 'owner_admins'], 'owner_only');
    if public.private_channel_role_allows(role, pin_policy) then
      return jsonb_build_object('ok', true, 'action', p_action);
    end if;
    return jsonb_build_object('ok', false, 'code', 'pin_denied');
  end if;
  edit_policy := public.private_channel_scope(cfg->>'editPolicy', array['author', 'owner_admins', 'author_owner_admins'], 'author');
  delete_policy := public.private_channel_scope(cfg->>'deletePolicy', array['owner_only', 'owner_admins', 'author_owner_admins'], 'owner_only');
  if p_action = 'edit' then
    if edit_policy = 'author' then
      if author = actor then
        return jsonb_build_object('ok', true, 'author', true);
      end if;
      return jsonb_build_object('ok', false, 'code', 'edit_denied');
    elsif edit_policy = 'author_owner_admins' and (author = actor or public.private_channel_role_allows(role, 'owner_admins')) then
      return jsonb_build_object('ok', true);
    elsif edit_policy = 'owner_admins' and public.private_channel_role_allows(role, 'owner_admins') then
      return jsonb_build_object('ok', true);
    end if;
    return jsonb_build_object('ok', false, 'code', 'edit_denied');
  end if;
  if delete_policy = 'author_owner_admins' and author = actor then
    return jsonb_build_object('ok', true, 'author', true);
  end if;
  if public.private_channel_role_allows(role, case when delete_policy = 'owner_only' then 'owner_only' else 'owner_admins' end) then
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'code', 'delete_denied');
end;
$$;

create or replace function public.private_channel_guard_post()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  cfg jsonb;
  actor uuid := auth.uid();
  post_author uuid;
  post_kind text;
  post_vis text;
  gate jsonb;
begin
  select private_config into cfg from public.spaces where id = new.space_id;
  if not found or cfg is null then
    return new;
  end if;
  if actor is null then
    raise exception 'private channel unauthenticated' using errcode = '42501';
  end if;
  select p.author_id, p.kind, p.visibility
    into post_author, post_kind, post_vis
  from public.posts p
  where p.id = new.post_id;
  if post_author is null then
    raise exception 'private channel post missing' using errcode = '42501';
  end if;
  if post_author is distinct from actor then
    raise exception 'private channel author mismatch' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.space_posts sp
    where sp.post_id = new.post_id and sp.space_id is distinct from new.space_id
  ) then
    raise exception 'private channel cross association' using errcode = '42501';
  end if;
  gate := public.private_channel_can_publish(new.space_id, post_kind, post_vis);
  if coalesce((gate->>'ok')::boolean, false) is not true then
    raise exception 'private channel publish denied: %', coalesce(gate->>'code', 'denied') using errcode = '42501';
  end if;
  if coalesce((gate->>'needsApproval')::boolean, false) then
    raise exception 'private channel approval required' using errcode = '42501';
  end if;
  new.pinned := false;
  return new;
end;
$$;

create or replace function public.private_channel_guard_post_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  space_id uuid;
  gate jsonb;
begin
  select sp.space_id into space_id
  from public.space_posts sp
  join public.spaces s on s.id = sp.space_id
  where sp.post_id = old.id and s.private_config is not null
  limit 1;
  if space_id is null then
    return new;
  end if;
  if new.author_id is distinct from old.author_id then
    raise exception 'private channel author immutable' using errcode = '42501';
  end if;
  if new.visibility is distinct from 'private' then
    raise exception 'private channel visibility denied' using errcode = '42501';
  end if;
  if new.kind is distinct from old.kind then
    gate := public.private_channel_can_publish(space_id, new.kind, 'private');
    if coalesce((gate->>'ok')::boolean, false) is not true then
      raise exception 'private channel content type denied: %', coalesce(gate->>'code', 'denied') using errcode = '42501';
    end if;
  end if;
  gate := public.private_channel_can_manage_post(space_id, old.id, 'edit');
  if coalesce((gate->>'ok')::boolean, false) is not true then
    raise exception 'private channel edit denied: %', coalesce(gate->>'code', 'denied') using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.private_channel_guard_space_post_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  gate jsonb;
begin
  if new.space_id is distinct from old.space_id or new.post_id is distinct from old.post_id then
    raise exception 'private channel association immutable' using errcode = '42501';
  end if;
  if new.pinned is not distinct from old.pinned then
    return new;
  end if;
  if not exists (select 1 from public.spaces s where s.id = new.space_id and s.private_config is not null) then
    return new;
  end if;
  gate := public.private_channel_can_manage_post(new.space_id, new.post_id, case when new.pinned then 'pin' else 'unpin' end);
  if coalesce((gate->>'ok')::boolean, false) is not true then
    raise exception 'private channel pin denied: %', coalesce(gate->>'code', 'denied') using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists space_posts_private_update_guard on public.space_posts;
create trigger space_posts_private_update_guard
  before update on public.space_posts
  for each row execute function public.private_channel_guard_space_post_update();

drop trigger if exists posts_private_channel_update_guard on public.posts;
create trigger posts_private_channel_update_guard
  before update on public.posts
  for each row execute function public.private_channel_guard_post_update();

create or replace function public.private_channel_create_post(
  p_space uuid,
  p_kind text,
  p_text text default null,
  p_media_url text default null,
  p_media_path text default null,
  p_media_meta jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  gate jsonb;
  stored_kind text;
  new_id uuid;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  stored_kind := case
    when p_kind = 'photo' then 'image'
    when p_kind in ('text', 'image', 'video', 'audio', 'poll', 'announcement', 'reel', 'product', 'event', 'liveActivity') then p_kind
    else null
  end;
  if stored_kind is null then
    return jsonb_build_object('ok', false, 'code', 'unsupported_kind');
  end if;
  gate := public.private_channel_can_publish(p_space, stored_kind, 'private');
  if coalesce((gate->>'ok')::boolean, false) is not true then
    return gate;
  end if;
  if coalesce((gate->>'needsApproval')::boolean, false) then
    return jsonb_build_object('ok', false, 'code', 'approval_required', 'worker', false);
  end if;
  insert into public.posts (author_id, kind, text, media_url, media_path, media_meta, visibility)
  values (actor, stored_kind, p_text, p_media_url, p_media_path, coalesce(p_media_meta, '{}'::jsonb), 'private')
  returning id into new_id;
  insert into public.space_posts (space_id, post_id, pinned)
  values (p_space, new_id, false);
  return jsonb_build_object('ok', true, 'id', new_id, 'authorId', actor, 'visibility', 'private', 'worker', false);
exception
  when others then
    return jsonb_build_object('ok', false, 'code', 'publish_denied');
end;
$$;

create or replace function public.private_channel_edit_post(
  p_space uuid,
  p_post uuid,
  p_text text default null,
  p_kind text default null,
  p_clear_media boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  gate jsonb;
  author uuid;
  stored_kind text;
begin
  gate := public.private_channel_can_manage_post(p_space, p_post, 'edit');
  if coalesce((gate->>'ok')::boolean, false) is not true then
    return gate;
  end if;
  select author_id into author from public.posts where id = p_post;
  if p_kind is not null then
    stored_kind := case
      when p_kind = 'photo' then 'image'
      when p_kind in ('text', 'image', 'video', 'audio', 'poll', 'announcement', 'reel', 'product', 'event', 'liveActivity') then p_kind
      else null
    end;
    if stored_kind is null then
      return jsonb_build_object('ok', false, 'code', 'unsupported_kind');
    end if;
    gate := public.private_channel_can_publish(p_space, stored_kind, 'private');
    if coalesce((gate->>'ok')::boolean, false) is not true then
      return gate;
    end if;
  end if;
  update public.posts
  set text = coalesce(p_text, text),
      kind = coalesce(stored_kind, kind),
      visibility = 'private',
      media_url = case when p_clear_media then null else media_url end,
      media_path = case when p_clear_media then null else media_path end
  where id = p_post
    and author_id = author;
  return jsonb_build_object('ok', true, 'id', p_post, 'authorId', author, 'visibility', 'private');
exception
  when others then
    return jsonb_build_object('ok', false, 'code', 'edit_denied');
end;
$$;

create or replace function public.private_channel_can_schedule(p_space uuid, p_kind text default 'text')
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  cfg jsonb;
  gate jsonb;
begin
  select private_config into cfg from public.spaces where id = p_space;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found', 'worker', false, 'automatic', false);
  end if;
  if cfg is null then
    return jsonb_build_object('ok', false, 'code', 'not_private', 'worker', false, 'automatic', false);
  end if;
  if cfg->>'scheduledPublishing' = 'false' then
    return jsonb_build_object('ok', false, 'code', 'schedule_disabled', 'worker', false, 'automatic', false);
  end if;
  gate := public.private_channel_can_publish(p_space, p_kind, 'private');
  if coalesce((gate->>'ok')::boolean, false) is not true then
    return jsonb_build_object('ok', false, 'code', coalesce(gate->>'code', 'denied'), 'worker', false, 'automatic', false);
  end if;
  return jsonb_build_object('ok', false, 'code', 'schedule_unsupported', 'worker', false, 'automatic', false);
end;
$$;


create or replace function public.private_channel_set_pin(p_space uuid, p_post uuid, p_pinned boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  gate jsonb;
begin
  gate := public.private_channel_can_manage_post(p_space, p_post, case when p_pinned then 'pin' else 'unpin' end);
  if coalesce((gate->>'ok')::boolean, false) is not true then
    return gate;
  end if;
  update public.space_posts set pinned = p_pinned where space_id = p_space and post_id = p_post;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  return jsonb_build_object('ok', true, 'pinned', p_pinned);
end;
$$;

create or replace function public.private_channel_unlink_post(p_space uuid, p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  gate jsonb;
begin
  gate := public.private_channel_can_manage_post(p_space, p_post, 'delete');
  if coalesce((gate->>'ok')::boolean, false) is not true then
    return gate;
  end if;
  delete from public.space_posts where space_id = p_space and post_id = p_post;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  return jsonb_build_object('ok', true, 'removed', true);
end;
$$;

revoke all on function public.private_channel_role_allows(text, text) from public, anon, authenticated;
revoke all on function public.private_channel_content_key(text) from public, anon, authenticated;
revoke all on function public.private_channel_scope(text, text[], text) from public, anon, authenticated;
revoke all on function public.private_channel_can_publish(uuid, text, text) from public, anon;
revoke all on function public.private_channel_can_manage_post(uuid, uuid, text) from public, anon;
revoke all on function public.private_channel_set_pin(uuid, uuid, boolean) from public, anon;
revoke all on function public.private_channel_unlink_post(uuid, uuid) from public, anon;
revoke all on function public.private_channel_can_schedule(uuid, text) from public, anon;
revoke all on function public.private_channel_create_post(uuid, text, text, text, text, jsonb) from public, anon;
revoke all on function public.private_channel_edit_post(uuid, uuid, text, text, boolean) from public, anon;
grant execute on function public.private_channel_can_publish(uuid, text, text) to authenticated;
grant execute on function public.private_channel_can_manage_post(uuid, uuid, text) to authenticated;
grant execute on function public.private_channel_set_pin(uuid, uuid, boolean) to authenticated;
grant execute on function public.private_channel_unlink_post(uuid, uuid) to authenticated;
grant execute on function public.private_channel_can_schedule(uuid, text) to authenticated;
grant execute on function public.private_channel_create_post(uuid, text, text, text, text, jsonb) to authenticated;
grant execute on function public.private_channel_edit_post(uuid, uuid, text, text, boolean) to authenticated;

drop policy if exists posts_private_visibility on public.posts;
drop policy if exists posts_private_channel_update on public.posts;
create policy posts_private_channel_update on public.posts
  as restrictive
  for update to authenticated
  using (
    not exists (
      select 1 from public.space_posts sp
      join public.spaces s on s.id = sp.space_id
      where sp.post_id = posts.id and s.private_config is not null
    )
    or (select public.private_channel_can_manage_post(sp.space_id, posts.id, 'edit')->>'ok'
        from public.space_posts sp
        join public.spaces s on s.id = sp.space_id
        where sp.post_id = posts.id and s.private_config is not null
        limit 1) = 'true'
  )
  with check (
    not exists (
      select 1 from public.space_posts sp
      join public.spaces s on s.id = sp.space_id
      where sp.post_id = posts.id and s.private_config is not null
    )
    or visibility = 'private'
  );

drop policy if exists space_posts_delete_by_policy on public.space_posts;
create policy space_posts_delete_by_policy on public.space_posts
  for delete to authenticated
  using ((select public.private_channel_can_manage_post(space_id, post_id, 'delete'))->>'ok' = 'true');

-- SOURCE: 050_private_channel_publish_closure.sql
-- Private Channel Phase B2 completion. Local only.
-- 049 removed the channel link on delete and left the posts row.
-- That row could then be updated to public, because the visibility guard
-- applies only while the private link exists.
-- 049 also stored media_url on a text post when images were disabled.
-- This migration does not add a schedule worker or a media upload path.

create or replace function public.private_channel_create_post(
  p_space uuid,
  p_kind text,
  p_text text default null,
  p_media_url text default null,
  p_media_path text default null,
  p_media_meta jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  gate jsonb;
  stored_kind text;
  new_id uuid;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  stored_kind := case
    when p_kind = 'photo' then 'image'
    when p_kind in ('text', 'image', 'video', 'audio', 'poll', 'announcement', 'reel', 'product', 'event', 'liveActivity') then p_kind
    else null
  end;
  if stored_kind is null then
    return jsonb_build_object('ok', false, 'code', 'unsupported_kind');
  end if;
  if p_media_url is not null or p_media_path is not null
     or (p_media_meta is not null and p_media_meta <> '{}'::jsonb) then
    return jsonb_build_object('ok', false, 'code', 'media_unavailable', 'worker', false);
  end if;
  gate := public.private_channel_can_publish(p_space, stored_kind, 'private');
  if coalesce((gate->>'ok')::boolean, false) is not true then
    return gate;
  end if;
  if coalesce((gate->>'needsApproval')::boolean, false) then
    return jsonb_build_object('ok', false, 'code', 'approval_required', 'worker', false);
  end if;
  insert into public.posts (author_id, kind, text, media_url, media_path, media_meta, visibility)
  values (actor, stored_kind, p_text, null, null, '{}'::jsonb, 'private')
  returning id into new_id;
  insert into public.space_posts (space_id, post_id, pinned)
  values (p_space, new_id, false);
  return jsonb_build_object('ok', true, 'id', new_id, 'authorId', actor, 'visibility', 'private', 'worker', false);
exception
  when others then
    return jsonb_build_object('ok', false, 'code', 'publish_denied');
end;
$$;

create or replace function public.private_channel_guard_post()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  cfg jsonb;
  actor uuid := auth.uid();
  post_author uuid;
  post_kind text;
  post_vis text;
  post_media text;
  post_path text;
  gate jsonb;
begin
  select private_config into cfg from public.spaces where id = new.space_id;
  if not found or cfg is null then
    return new;
  end if;
  if actor is null then
    raise exception 'private channel unauthenticated' using errcode = '42501';
  end if;
  select p.author_id, p.kind, p.visibility, p.media_url, p.media_path
    into post_author, post_kind, post_vis, post_media, post_path
  from public.posts p
  where p.id = new.post_id;
  if post_author is null then
    raise exception 'private channel post missing' using errcode = '42501';
  end if;
  if post_author is distinct from actor then
    raise exception 'private channel author mismatch' using errcode = '42501';
  end if;
  if post_media is not null or post_path is not null then
    raise exception 'private channel media unavailable' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.space_posts sp
    where sp.post_id = new.post_id and sp.space_id is distinct from new.space_id
  ) then
    raise exception 'private channel cross association' using errcode = '42501';
  end if;
  gate := public.private_channel_can_publish(new.space_id, post_kind, post_vis);
  if coalesce((gate->>'ok')::boolean, false) is not true then
    raise exception 'private channel publish denied: %', coalesce(gate->>'code', 'denied') using errcode = '42501';
  end if;
  if coalesce((gate->>'needsApproval')::boolean, false) then
    raise exception 'private channel approval required' using errcode = '42501';
  end if;
  new.pinned := false;
  return new;
end;
$$;

create or replace function public.private_channel_guard_post_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  space_id uuid;
  gate jsonb;
begin
  select sp.space_id into space_id
  from public.space_posts sp
  join public.spaces s on s.id = sp.space_id
  where sp.post_id = old.id and s.private_config is not null
  limit 1;
  if space_id is null then
    return new;
  end if;
  if new.author_id is distinct from old.author_id then
    raise exception 'private channel author immutable' using errcode = '42501';
  end if;
  if new.visibility is distinct from 'private' then
    raise exception 'private channel visibility denied' using errcode = '42501';
  end if;
  if new.media_url is not null or new.media_path is not null then
    raise exception 'private channel media unavailable' using errcode = '42501';
  end if;
  if new.kind is distinct from old.kind then
    gate := public.private_channel_can_publish(space_id, new.kind, 'private');
    if coalesce((gate->>'ok')::boolean, false) is not true then
      raise exception 'private channel content type denied: %', coalesce(gate->>'code', 'denied') using errcode = '42501';
    end if;
  end if;
  gate := public.private_channel_can_manage_post(space_id, old.id, 'edit');
  if coalesce((gate->>'ok')::boolean, false) is not true then
    raise exception 'private channel edit denied: %', coalesce(gate->>'code', 'denied') using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.private_channel_guard_post_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  space_id uuid;
  gate jsonb;
begin
  select sp.space_id into space_id
  from public.space_posts sp
  join public.spaces s on s.id = sp.space_id
  where sp.post_id = old.id and s.private_config is not null
  limit 1;
  if space_id is null then
    return old;
  end if;
  gate := public.private_channel_can_manage_post(space_id, old.id, 'delete');
  if coalesce((gate->>'ok')::boolean, false) is not true then
    raise exception 'private channel delete denied: %', coalesce(gate->>'code', 'denied') using errcode = '42501';
  end if;
  perform set_config('pasihai.private_post_delete', old.id::text, true);
  return old;
end;
$$;

create or replace function public.private_channel_guard_space_post_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.spaces s
    where s.id = old.space_id and s.private_config is not null
  ) then
    return old;
  end if;
  if current_setting('pasihai.private_post_delete', true) = old.post_id::text then
    return old;
  end if;
  raise exception 'private channel association immutable' using errcode = '42501';
end;
$$;

create or replace function public.private_channel_unlink_post(p_space uuid, p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  gate jsonb;
  removed_id uuid;
begin
  gate := public.private_channel_can_manage_post(p_space, p_post, 'delete');
  if coalesce((gate->>'ok')::boolean, false) is not true then
    return gate;
  end if;
  delete from public.posts where id = p_post returning id into removed_id;
  if removed_id is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  return jsonb_build_object('ok', true, 'removed', true);
exception
  when others then
    return jsonb_build_object('ok', false, 'code', 'delete_denied');
end;
$$;

drop trigger if exists posts_private_channel_delete_guard on public.posts;
create trigger posts_private_channel_delete_guard
  before delete on public.posts
  for each row execute function public.private_channel_guard_post_delete();

drop trigger if exists space_posts_private_delete_guard on public.space_posts;
create trigger space_posts_private_delete_guard
  before delete on public.space_posts
  for each row execute function public.private_channel_guard_space_post_delete();

revoke all on function public.private_channel_guard_post_delete() from public, anon, authenticated;
revoke all on function public.private_channel_guard_space_post_delete() from public, anon, authenticated;
revoke all on function public.private_channel_unlink_post(uuid, uuid) from public, anon;
grant execute on function public.private_channel_unlink_post(uuid, uuid) to authenticated;

-- SOURCE: 051_private_channel_publish_atomicity.sql
-- Private Channel Module 01 — final Phase B2 closure.
--
-- 050 left three gaps the review did not accept:
--   1. A missing publishAuthority meant owner_admins in JavaScript and
--      owner_only in SQL. Missing, null, empty, and unknown now fail closed
--      to owner_only in both.
--   2. The supported client inserted public.posts, then linked space_posts in
--      a later PostgREST call. A failed link could not roll the post back.
--      private_channel_create_post now inserts the private row and its single
--      space link in one transaction. A direct public.posts insert cannot be
--      linked to a private channel afterwards.
--   3. space_posts allows one post in more than one space. Unlink used to
--      delete the posts row, which would remove another space's content.
--      It now removes only this channel's link. The post row is removed only
--      when no other space still references it. deletePolicy is unchanged.
--
-- Direct database writes by the table owner remain possible. Authenticated
-- and anonymous clients are limited to the functions below.


-- ---------------------------------------------------------------------------
-- 1. One fail-closed publishAuthority: owner_only.
-- ---------------------------------------------------------------------------

create or replace function public.private_channel_scope(p_cfg jsonb, p_key text, p_fallback text default 'owner_only')
returns text
language sql
stable
as $fn$
  select case
    when coalesce(p_cfg->>p_key, '') in ('owner_only', 'owner_admins', 'admins', 'all_members')
      then p_cfg->>p_key
    else 'owner_only'
  end;
$fn$;

create or replace function public.private_channel_publish_scope(p_cfg jsonb)
returns text
language sql
stable
as $fn$
  select case
    when coalesce(p_cfg->>'publishAuthority', '') in ('owner_only', 'owner_admins', 'admins', 'all_members')
      then p_cfg->>'publishAuthority'
    else 'owner_only'
  end;
$fn$;

-- ---------------------------------------------------------------------------
-- 2. Private publishing is one transaction: private row + one space link.
-- ---------------------------------------------------------------------------

create or replace function public.private_channel_create_post(
  p_space uuid,
  p_kind text,
  p_text text default null,
  p_media_url text default null,
  p_media_path text default null,
  p_media_meta jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  actor uuid;
  decision jsonb;
  new_id uuid;
  stored_kind text;
begin
  -- Hosted has auth.uid(), not current_profile_id(). Use the Supabase
  -- identity accessor rather than a single legacy JWT setting.
  actor := auth.uid();
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  if p_media_url is not null or p_media_path is not null
     or coalesce(p_media_meta, '{}'::jsonb) <> '{}'::jsonb then
    return jsonb_build_object('ok', false, 'code', 'media_unavailable');
  end if;

  decision := public.private_channel_can_publish(p_space, p_kind, 'private');
  if coalesce((decision->>'ok')::boolean, false) is not true then
    return decision;
  end if;
  -- No pending-post table exists. Fail before either insert rather than
  -- leave a private row that the approval trigger would reject afterwards.
  if coalesce((decision->>'needsApproval')::boolean, false) then
    return jsonb_build_object('ok', false, 'code', 'approval_required');
  end if;

  if p_kind in ('video', 'audio', 'file', 'document', 'link') then
    return jsonb_build_object('ok', false, 'code', 'unsupported_kind');
  end if;

  stored_kind := case
    when p_kind = 'photo' then 'image'
    when p_kind = 'article' then 'text'
    else p_kind
  end;

  if stored_kind not in ('text', 'image', 'poll', 'event') then
    return jsonb_build_object('ok', false, 'code', 'unsupported_kind');
  end if;

  insert into public.posts (author_id, kind, text, media_url, media_path, media_meta, visibility)
  values (actor, stored_kind, p_text, null, null, '{}'::jsonb, 'private')
  returning id into new_id;

  insert into public.space_posts (space_id, post_id, pinned)
  values (p_space, new_id, false);

  return jsonb_build_object('ok', true, 'postId', new_id, 'visibility', 'private');
end;
$fn$;

revoke all on function public.private_channel_create_post(uuid, text, text, text, text, jsonb) from public;
grant execute on function public.private_channel_create_post(uuid, text, text, text, text, jsonb) to authenticated;

-- A public or followers row must not be attached to a private channel, even
-- when the insert and the link are attempted in one statement.
create or replace function public.space_posts_private_link_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  is_private boolean;
  post_visibility text;
  actor uuid;
begin
  -- Hosted has auth.uid(), not current_profile_id(). Use the Supabase
  -- identity accessor rather than a single legacy JWT setting.
  actor := auth.uid();
  select (type = 'private_channel' or private_config is not null)
    into is_private
  from public.spaces
  where id = new.space_id;

  if coalesce(is_private, false) then
    if actor is null and current_user not in ('postgres', 'supabase_admin') then
      raise exception 'unauthenticated' using errcode = '42501';
    end if;
    select visibility into post_visibility
    from public.posts
    where id = new.post_id;
    if post_visibility is distinct from 'private' then
      raise exception 'visibility_denied' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$fn$;

drop trigger if exists space_posts_private_link_guard on public.space_posts;
create trigger space_posts_private_link_guard
  before insert on public.space_posts
  for each row execute function public.space_posts_private_link_guard();

-- ---------------------------------------------------------------------------
-- 3. Unlink removes this association only.
-- ---------------------------------------------------------------------------

create or replace function public.posts_private_channel_delete_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  actor uuid;
  linked uuid;
  decision jsonb;
begin
  -- Hosted has auth.uid(), not current_profile_id(). Use the Supabase
  -- identity accessor rather than a single legacy JWT setting.
  actor := auth.uid();
  if actor is null and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'unauthenticated' using errcode = '42501';
  end if;

  for linked in
    select space_id from public.space_posts where post_id = old.id
  loop
    decision := public.private_channel_can_manage_post(linked, old.id, 'delete');
    if decision->>'code' = 'unauthenticated' then
      raise exception 'unauthenticated' using errcode = '42501';
    end if;
    if coalesce((decision->>'ok')::boolean, false) is not true
       and decision->>'code' is distinct from 'not_private' then
      raise exception 'delete_denied' using errcode = '42501';
    end if;
  end loop;
  return old;
end;
$fn$;

create or replace function public.private_channel_unlink_post(p_space uuid, p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  decision jsonb;
  removed_link boolean := false;
  removed_post boolean := false;
begin
  decision := public.private_channel_can_manage_post(p_space, p_post, 'delete');
  if coalesce((decision->>'ok')::boolean, false) is not true then
    return decision;
  end if;

  perform set_config('pasihai.private_link_delete', p_space::text || ':' || p_post::text, true);
  delete from public.space_posts
  where space_id = p_space and post_id = p_post
  returning true into removed_link;
  perform set_config('pasihai.private_link_delete', '', true);

  if not coalesce(removed_link, false) then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  -- Another space may still reference this row. Remove the row only when
  -- this was its last association.
  if not exists (select 1 from public.space_posts where post_id = p_post) then
    delete from public.posts where id = p_post;
    removed_post := true;
  end if;

  return jsonb_build_object(
    'ok', true,
    'unlinked', true,
    'postRemoved', removed_post
  );
end;
$fn$;

revoke all on function public.private_channel_unlink_post(uuid, uuid) from public;
grant execute on function public.private_channel_unlink_post(uuid, uuid) to authenticated;

-- 050 allowed a space_posts delete only while the posts row was being
-- deleted. That forced every unlink to remove the shared post. An authorized
-- unlink may now remove this link by itself. Every other delete is still
-- rejected.
create or replace function public.private_channel_guard_space_post_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  decision jsonb;
begin
  if not exists (
    select 1 from public.spaces s
    where s.id = old.space_id and s.private_config is not null
  ) then
    return old;
  end if;
  if current_setting('pasihai.private_post_delete', true) = old.post_id::text then
    return old;
  end if;
  if current_setting('pasihai.private_link_delete', true) = old.space_id::text || ':' || old.post_id::text then
    return old;
  end if;
  decision := public.private_channel_can_manage_post(old.space_id, old.post_id, 'delete');
  if coalesce((decision->>'ok')::boolean, false) then
    return old;
  end if;
  raise exception 'private channel association immutable' using errcode = '42501';
end;
$fn$;

-- SOURCE: 052_private_channel_member_read.sql
-- Private Channel member read.
--
-- Phase A defined readPrivatePost. It did not open posts SELECT.
-- can_see_post still returns false for visibility = private except to the
-- author. That is intentional. Home feed, search, and notification joins
-- use that function. Changing it would put private channel text into those
-- queries.
--
-- Active members read through the existing channel feed. These functions
-- check space_members with private_channel_member_active. They return only
-- posts linked to the requested channel. Pending, expired, left, banned,
-- visitor, and signed-out callers get no text. A missing post and a denied
-- post look the same.


create or replace function public.private_channel_list_posts(p_space uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  actor uuid := auth.uid();
  cfg jsonb;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated', 'posts', '[]'::jsonb);
  end if;

  select private_config into cfg
  from public.spaces
  where id = p_space and deleted_at is null;

  if not found or cfg is null then
    return jsonb_build_object('ok', false, 'code', 'not_private');
  end if;

  if not public.private_channel_member_active(p_space, actor) then
    return jsonb_build_object('ok', false, 'code', 'unavailable', 'posts', '[]'::jsonb);
  end if;

  return jsonb_build_object(
    'ok', true,
    'posts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'author_id', p.author_id,
        'kind', p.kind,
        'text', p.text,
        'visibility', p.visibility,
        'space_id', sp.space_id,
        'created_at', p.created_at
      ) order by p.created_at desc)
      from public.space_posts sp
      join public.posts p on p.id = sp.post_id
      where sp.space_id = p_space
        and p.deleted_at is null
        and p.visibility = 'private'
    ), '[]'::jsonb)
  );
end;
$fn$;

create or replace function public.private_channel_read_post(p_space uuid, p_post uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  actor uuid := auth.uid();
  cfg jsonb;
  row jsonb;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;

  select private_config into cfg
  from public.spaces
  where id = p_space and deleted_at is null;

  if not found or cfg is null then
    return jsonb_build_object('ok', false, 'code', 'unavailable');
  end if;

  if not public.private_channel_member_active(p_space, actor) then
    return jsonb_build_object('ok', false, 'code', 'unavailable');
  end if;

  select jsonb_build_object(
    'id', p.id,
    'author_id', p.author_id,
    'kind', p.kind,
    'text', p.text,
    'visibility', p.visibility,
    'space_id', sp.space_id
  )
  into row
  from public.space_posts sp
  join public.posts p on p.id = sp.post_id
  where sp.space_id = p_space
    and sp.post_id = p_post
    and p.deleted_at is null
    and p.visibility = 'private';

  if row is null then
    return jsonb_build_object('ok', false, 'code', 'unavailable');
  end if;

  return jsonb_build_object('ok', true, 'post', row);
end;
$fn$;

revoke all on function public.private_channel_list_posts(uuid) from public, anon;
revoke all on function public.private_channel_read_post(uuid, uuid) from public, anon;
grant execute on function public.private_channel_list_posts(uuid) to authenticated;
grant execute on function public.private_channel_read_post(uuid, uuid) to authenticated;

-- SOURCE: 053_private_channel_interactions.sql
-- Private Channel interactions on the existing comments, reactions, shares,
-- reports, notifications, and blocks paths. No second engine.
--
-- A post that is not linked to a private channel is unchanged. Public
-- comments, reactions, shares, and reports keep their current policies.
-- can_see_post is not opened. A share or forward does not change visibility
-- and does not copy private text into a new public post.


create table if not exists public.space_blocks (
  space_id uuid not null references public.spaces(id) on delete cascade,
  blocker_id uuid not null references public.profiles(user_id) on delete cascade,
  blocked_id uuid not null references public.profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (space_id, blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

alter table public.space_blocks enable row level security;
alter table public.space_blocks force row level security;
revoke all on public.space_blocks from public, anon, authenticated;

create or replace function public.private_channel_space_for_post(p_post uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $fn$
  select sp.space_id
  from public.space_posts sp
  join public.spaces s on s.id = sp.space_id
  where sp.post_id = p_post
    and s.private_config is not null
    and s.deleted_at is null
  limit 1;
$fn$;

create or replace function public.private_channel_role_allows_interact(p_role text, p_scope text)
returns boolean
language sql
immutable
as $fn$
  select case
    when p_scope = 'disabled' then false
    when p_scope not in ('all', 'mods', 'owner_admins', 'owner_admins_mods', 'all_members') then false
    when p_role = 'owner' then true
    when p_scope in ('all', 'all_members') then p_role in ('admin', 'moderator', 'member')
    when p_scope = 'owner_admins' then p_role = 'admin'
    when p_scope in ('mods', 'owner_admins_mods') then p_role in ('admin', 'moderator')
    else false
  end;
$fn$;

create or replace function public.private_channel_can_interact(p_space uuid, p_action text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  actor uuid := auth.uid();
  cfg jsonb;
  role text;
  scope text;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  select private_config into cfg from public.spaces where id = p_space and deleted_at is null;
  if not found or cfg is null then
    return jsonb_build_object('ok', false, 'code', 'not_private');
  end if;
  if not public.private_channel_member_active(p_space, actor) then
    return jsonb_build_object('ok', false, 'code', 'not_member');
  end if;
  select m.role into role
  from public.space_members m
  where m.space_id = p_space and m.user_id = actor and m.status = 'active'
    and (m.expires_at is null or m.expires_at > now());
  if role is null then
    return jsonb_build_object('ok', false, 'code', 'not_member');
  end if;
  if exists (
    select 1 from public.space_blocks b
    where b.space_id = p_space and b.blocked_id = actor
  ) and p_action is distinct from 'report' then
    return jsonb_build_object('ok', false, 'code', 'blocked');
  end if;

  if p_action = 'report' then
    if cfg->>'memberReporting' = 'false' then
      return jsonb_build_object('ok', false, 'code', 'reporting_off');
    end if;
    return jsonb_build_object('ok', true);
  end if;
  if p_action = 'block' then
    if cfg->>'memberBlocking' = 'false' then
      return jsonb_build_object('ok', false, 'code', 'blocking_off');
    end if;
    return jsonb_build_object('ok', true);
  end if;

  scope := case p_action
    when 'comment' then case when cfg->>'commentsEnabled' = 'false' then 'disabled' else coalesce(cfg->>'commentPerms', 'all') end
    when 'reaction' then coalesce(cfg->>'reactionPerms', 'all')
    when 'share' then coalesce(cfg->>'sharePerms', 'all')
    when 'mention' then coalesce(cfg->>'mentionPerms', 'all')
    else null
  end;
  if scope is null then
    return jsonb_build_object('ok', false, 'code', 'unknown_action');
  end if;
  if not public.private_channel_role_allows_interact(role, scope) then
    return jsonb_build_object('ok', false, 'code', p_action || '_denied');
  end if;
  return jsonb_build_object('ok', true);
end;
$fn$;

create or replace function public.private_channel_can_interact_post(p_post uuid, p_action text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  space_id uuid := public.private_channel_space_for_post(p_post);
begin
  if space_id is null then
    return jsonb_build_object('ok', true, 'code', 'not_private');
  end if;
  return public.private_channel_can_interact(space_id, p_action);
end;
$fn$;

create or replace function public.private_channel_guard_interaction()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  post uuid;
  action text;
  decision jsonb;
  author uuid;
  actor uuid := auth.uid();
begin
  if tg_table_name = 'comments' then
    post := new.post_id;
    action := 'comment';
  elsif tg_table_name = 'reactions' then
    post := new.post_id;
    action := 'reaction';
  elsif tg_table_name = 'shares' then
    post := new.post_id;
    action := 'share';
  elsif tg_table_name = 'reports' then
    if new.target_type is distinct from 'post' then
      return new;
    end if;
    post := new.target_id;
    action := 'report';
  else
    return new;
  end if;

  if public.private_channel_space_for_post(post) is null then
    return new;
  end if;

  decision := public.private_channel_can_interact_post(post, action);
  if coalesce((decision->>'ok')::boolean, false) is not true then
    raise exception '%', coalesce(decision->>'code', 'denied') using errcode = '42501';
  end if;

  if tg_table_name = 'comments' then
    if coalesce(new.text, '') ~ '@[[:alnum:]_]' then
      decision := public.private_channel_can_interact_post(post, 'mention');
      if coalesce((decision->>'ok')::boolean, false) is not true then
        raise exception 'mention_denied' using errcode = '42501';
      end if;
    end if;
    if new.parent_id is not null and not exists (
      select 1 from public.comments parent
      where parent.id = new.parent_id and parent.post_id = new.post_id and parent.deleted_at is null
    ) then
      raise exception 'reply_denied' using errcode = '42501';
    end if;
  end if;

  select p.author_id into author from public.posts p where p.id = post;
  if author is not null and actor is not null and (
    public.is_blocked_by(actor, author) or public.is_blocked_by(author, actor)
  ) and action is distinct from 'report' then
    raise exception 'blocked' using errcode = '42501';
  end if;

  if tg_table_name = 'shares' then
    new.message := null;
  elsif tg_table_name = 'reports' then
    new.details := null;
  end if;
  return new;
end;
$fn$;

drop trigger if exists comments_private_interact on public.comments;
create trigger comments_private_interact
  before insert on public.comments
  for each row execute function public.private_channel_guard_interaction();

drop trigger if exists reactions_private_interact on public.reactions;
create trigger reactions_private_interact
  before insert on public.reactions
  for each row execute function public.private_channel_guard_interaction();

drop trigger if exists shares_private_interact on public.shares;
create trigger shares_private_interact
  before insert on public.shares
  for each row execute function public.private_channel_guard_interaction();

drop trigger if exists reports_private_interact on public.reports;
create trigger reports_private_interact
  before insert on public.reports
  for each row execute function public.private_channel_guard_interaction();

create or replace function public.private_channel_guard_repost()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  source_id uuid;
begin
  begin
    source_id := nullif(new.media_meta->>'repost_of', '')::uuid;
  exception when others then
    source_id := null;
  end;
  if source_id is not null and public.private_channel_space_for_post(source_id) is not null then
    raise exception 'share_denied' using errcode = '42501';
  end if;
  return new;
end;
$fn$;

drop trigger if exists posts_private_repost_guard on public.posts;
create trigger posts_private_repost_guard
  before insert or update of media_meta, visibility on public.posts
  for each row execute function public.private_channel_guard_repost();

create or replace function public.private_channel_guard_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  space_id uuid;
  secret text;
begin
  space_id := public.private_channel_space_for_post(new.post_id);
  if space_id is null and new.body is not null then
    select p.text, public.private_channel_space_for_post(p.id)
      into secret, space_id
    from public.posts p
    where p.visibility = 'private'
      and p.deleted_at is null
      and p.text is not null
      and (new.body = p.text or new.title = p.text)
    limit 1;
  end if;
  if space_id is null then
    return new;
  end if;
  if new.user_id is null or not public.private_channel_member_active(space_id, new.user_id) then
    raise exception 'unavailable' using errcode = '42501';
  end if;
  new.title := 'Taarifa ya channel binafsi';
  new.body := 'Una taarifa. Maudhui hayajaonyeshwa hapa.';
  return new;
end;
$fn$;

drop trigger if exists notifications_private_redact on public.notifications;
create trigger notifications_private_redact
  before insert on public.notifications
  for each row execute function public.private_channel_guard_notification();

create or replace function public.private_channel_list_comments(p_post uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  space_id uuid := public.private_channel_space_for_post(p_post);
  actor uuid := auth.uid();
begin
  if space_id is null then
    return jsonb_build_object('ok', false, 'code', 'not_private');
  end if;
  if actor is null or not public.private_channel_member_active(space_id, actor) then
    return jsonb_build_object('ok', false, 'code', 'unavailable', 'comments', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'ok', true,
    'comments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'post_id', c.post_id,
        'parent_id', c.parent_id,
        'author_id', c.author_id,
        'text', c.text,
        'created_at', c.created_at
      ) order by c.created_at)
      from public.comments c
      where c.post_id = p_post and c.deleted_at is null
    ), '[]'::jsonb)
  );
end;
$fn$;

create or replace function public.private_channel_block_member(p_space uuid, p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  actor uuid := auth.uid();
  decision jsonb;
begin
  decision := public.private_channel_can_interact(p_space, 'block');
  if coalesce((decision->>'ok')::boolean, false) is not true then
    return decision;
  end if;
  if p_user is null or p_user = actor then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  insert into public.space_blocks (space_id, blocker_id, blocked_id)
  values (p_space, actor, p_user)
  on conflict do nothing;
  return jsonb_build_object('ok', true, 'blocked', true);
end;
$fn$;

create or replace function public.private_channel_comment_visible(p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select public.private_channel_member_active(public.private_channel_space_for_post(p_post), auth.uid());
$fn$;

create or replace function public.private_channel_reaction_visible(p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select public.private_channel_space_for_post(p_post) is null
    or auth.uid() = (select p.author_id from public.posts p where p.id = p_post)
    or public.private_channel_comment_visible(p_post);
$fn$;

drop policy if exists comments_select_private_member on public.comments;
create policy comments_select_private_member on public.comments
  for select
  using (
    deleted_at is null
    and public.private_channel_comment_visible(post_id)
  );

drop policy if exists reactions_private_hidden on public.reactions;
create policy reactions_private_hidden on public.reactions
  as restrictive
  for select
  using (public.private_channel_reaction_visible(post_id));

revoke all on function public.private_channel_space_for_post(uuid) from public, anon;
revoke all on function public.private_channel_can_interact(uuid, text) from public, anon;
revoke all on function public.private_channel_can_interact_post(uuid, text) from public, anon;
revoke all on function public.private_channel_list_comments(uuid) from public, anon;
revoke all on function public.private_channel_block_member(uuid, uuid) from public, anon;
grant execute on function public.private_channel_can_interact(uuid, text) to authenticated;
grant execute on function public.private_channel_can_interact_post(uuid, text) to authenticated;
grant execute on function public.private_channel_list_comments(uuid) to authenticated;
grant execute on function public.private_channel_block_member(uuid, uuid) to authenticated;
grant execute on function public.private_channel_comment_visible(uuid) to authenticated;
grant execute on function public.private_channel_reaction_visible(uuid) to authenticated;

-- A comment, reaction, or share updates only the counter. That is not an edit
-- of the private post, so editPolicy must not block it.
create or replace function public.private_channel_guard_post_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  space_id uuid;
  gate jsonb;
  content_same boolean;
begin
  select sp.space_id into space_id
  from public.space_posts sp
  join public.spaces s on s.id = sp.space_id
  where sp.post_id = old.id and s.private_config is not null
  limit 1;
  if space_id is null then
    return new;
  end if;
  if new.author_id is distinct from old.author_id then
    raise exception 'private channel author immutable' using errcode = '42501';
  end if;
  if new.visibility is distinct from 'private' then
    raise exception 'private channel visibility denied' using errcode = '42501';
  end if;
  if new.media_url is not null or new.media_path is not null then
    raise exception 'private channel media unavailable' using errcode = '42501';
  end if;
  content_same := new.text is not distinct from old.text
    and new.kind is not distinct from old.kind
    and new.media_meta is not distinct from old.media_meta;
  if content_same then
    return new;
  end if;
  if new.kind is distinct from old.kind then
    gate := public.private_channel_can_publish(space_id, new.kind, 'private');
    if coalesce((gate->>'ok')::boolean, false) is not true then
      raise exception 'private channel content type denied: %', coalesce(gate->>'code', 'denied') using errcode = '42501';
    end if;
  end if;
  gate := public.private_channel_can_manage_post(space_id, old.id, 'edit');
  if coalesce((gate->>'ok')::boolean, false) is not true then
    raise exception 'private channel edit denied: %', coalesce(gate->>'code', 'denied') using errcode = '42501';
  end if;
  return new;
end;
$fn$;

-- SOURCE: 054_private_channel_interaction_remediation.sql
-- Module 01 remediation. Additive. Does not open can_see_post.
-- Public channel and community rows are unchanged: a post with no private
-- channel link passes through the existing policies.


alter table public.comments
  add column if not exists mentioned_user_ids uuid[];

create or replace function public.private_channel_role_rank(p_role text)
returns integer
language sql
immutable
as $fn$
  select case p_role
    when 'owner' then 4
    when 'admin' then 3
    when 'moderator' then 2
    when 'member' then 1
    else 0
  end;
$fn$;

create or replace function public.private_channel_staff_can_block(p_role text, p_cfg jsonb)
returns boolean
language sql
immutable
as $fn$
  select case coalesce(p_cfg->>'moderationAuthority', 'owner_admins_mods')
    when 'owner_admins' then p_role in ('owner', 'admin')
    when 'owner_admins_mods' then p_role in ('owner', 'admin', 'moderator')
    else p_role = 'owner'
  end;
$fn$;

create or replace function public.private_channel_can_interact(p_space uuid, p_action text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  actor uuid := auth.uid();
  cfg jsonb;
  role text;
  scope text;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  select private_config into cfg from public.spaces where id = p_space and deleted_at is null;
  if not found or cfg is null then
    return jsonb_build_object('ok', false, 'code', 'not_private');
  end if;
  if not public.private_channel_member_active(p_space, actor) then
    return jsonb_build_object('ok', false, 'code', 'not_member');
  end if;
  select m.role into role
  from public.space_members m
  where m.space_id = p_space and m.user_id = actor and m.status = 'active'
    and (m.expires_at is null or m.expires_at > now());
  if role is null then
    return jsonb_build_object('ok', false, 'code', 'not_member');
  end if;
  if exists (
    select 1 from public.space_blocks b
    where b.space_id = p_space and b.blocked_id = actor
  ) and p_action is distinct from 'report' then
    if role = 'owner' then
      null;
    elsif role = 'admin' and exists (
      select 1
      from public.space_blocks b
      join public.space_members blocker on blocker.space_id = b.space_id and blocker.user_id = b.blocker_id
      where b.space_id = p_space and b.blocked_id = actor and blocker.role = 'owner'
    ) then
      return jsonb_build_object('ok', false, 'code', 'blocked');
    elsif role not in ('owner', 'admin') then
      return jsonb_build_object('ok', false, 'code', 'blocked');
    end if;
  end if;

  if p_action = 'report' then
    if cfg->>'memberReporting' = 'false' then
      return jsonb_build_object('ok', false, 'code', 'reporting_off');
    end if;
    return jsonb_build_object('ok', true);
  end if;
  if p_action = 'block' then
    if role = 'member' and cfg->>'memberBlocking' = 'false' then
      return jsonb_build_object('ok', false, 'code', 'blocking_off');
    end if;
    if role = 'member' then
      return jsonb_build_object('ok', true);
    end if;
    if not public.private_channel_staff_can_block(role, cfg) then
      return jsonb_build_object('ok', false, 'code', 'block_denied');
    end if;
    return jsonb_build_object('ok', true);
  end if;

  scope := case p_action
    when 'comment' then case when cfg->>'commentsEnabled' = 'false' then 'disabled' else coalesce(cfg->>'commentPerms', 'all') end
    when 'reaction' then coalesce(cfg->>'reactionPerms', 'all')
    when 'share' then coalesce(cfg->>'sharePerms', 'all')
    when 'mention' then coalesce(cfg->>'mentionPerms', 'all')
    else null
  end;
  if scope is null then
    return jsonb_build_object('ok', false, 'code', 'unknown_action');
  end if;
  if not public.private_channel_role_allows_interact(role, scope) then
    return jsonb_build_object('ok', false, 'code', p_action || '_denied');
  end if;
  return jsonb_build_object('ok', true);
end;
$fn$;

create or replace function public.private_channel_can_block(p_space uuid, p_target uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  actor uuid := auth.uid();
  cfg jsonb;
  actor_role text;
  target_role text;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  select private_config into cfg from public.spaces where id = p_space and deleted_at is null;
  if not found or cfg is null then
    return jsonb_build_object('ok', false, 'code', 'not_private');
  end if;
  if not public.private_channel_member_active(p_space, actor) then
    return jsonb_build_object('ok', false, 'code', 'not_member');
  end if;
  select m.role into actor_role
  from public.space_members m
  where m.space_id = p_space and m.user_id = actor and m.status = 'active'
    and (m.expires_at is null or m.expires_at > now());
  if p_target is null or p_target = actor then
    return jsonb_build_object('ok', false, 'code', 'self_block');
  end if;
  select m.role into target_role
  from public.space_members m
  where m.space_id = p_space and m.user_id = p_target;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_in_channel');
  end if;
  if target_role = 'owner' then
    return jsonb_build_object('ok', false, 'code', 'owner_protected');
  end if;
  if public.private_channel_role_rank(target_role) > public.private_channel_role_rank(actor_role) then
    return jsonb_build_object('ok', false, 'code', 'rank_denied');
  end if;
  if actor_role = 'member' then
    if cfg->>'memberBlocking' = 'false' then
      return jsonb_build_object('ok', false, 'code', 'blocking_off');
    end if;
    if target_role is distinct from 'member' then
      return jsonb_build_object('ok', false, 'code', 'rank_denied');
    end if;
    return jsonb_build_object('ok', true);
  end if;
  if public.private_channel_role_rank(target_role) >= public.private_channel_role_rank(actor_role) then
    return jsonb_build_object('ok', false, 'code', 'rank_denied');
  end if;
  if not public.private_channel_staff_can_block(actor_role, cfg) then
    return jsonb_build_object('ok', false, 'code', 'block_denied');
  end if;
  return jsonb_build_object('ok', true);
end;
$fn$;

create or replace function public.private_channel_block_member(p_space uuid, p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  actor uuid := auth.uid();
  decision jsonb;
begin
  decision := public.private_channel_can_block(p_space, p_user);
  if coalesce((decision->>'ok')::boolean, false) is not true then
    return decision;
  end if;
  insert into public.space_blocks (space_id, blocker_id, blocked_id)
  values (p_space, actor, p_user)
  on conflict do nothing;
  return jsonb_build_object('ok', true, 'blocked', true);
end;
$fn$;

create or replace function public.private_channel_unblock_member(p_space uuid, p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  actor uuid := auth.uid();
  actor_role text;
  decision jsonb;
  removed integer := 0;
begin
  if actor is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated');
  end if;
  if not exists (select 1 from public.space_blocks b where b.space_id = p_space and b.blocked_id = p_user) then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  select m.role into actor_role
  from public.space_members m
  where m.space_id = p_space and m.user_id = actor and m.status = 'active'
    and (m.expires_at is null or m.expires_at > now());
  decision := public.private_channel_can_block(p_space, p_user);
  if coalesce((decision->>'ok')::boolean, false) is not true then
    return decision;
  end if;
  if actor_role = 'owner' then
    delete from public.space_blocks where space_id = p_space and blocked_id = p_user;
    get diagnostics removed = row_count;
  else
    delete from public.space_blocks
    where space_id = p_space and blocked_id = p_user and blocker_id = actor;
    get diagnostics removed = row_count;
    if removed = 0 and public.private_channel_role_rank(actor_role) > 1 then
      delete from public.space_blocks b
      using public.space_members blocker
      where b.space_id = p_space and b.blocked_id = p_user
        and blocker.space_id = b.space_id and blocker.user_id = b.blocker_id
        and public.private_channel_role_rank(actor_role) > public.private_channel_role_rank(blocker.role);
      get diagnostics removed = row_count;
    end if;
  end if;
  if removed = 0 then
    return jsonb_build_object('ok', false, 'code', 'block_denied');
  end if;
  return jsonb_build_object('ok', true, 'blocked', exists (
    select 1 from public.space_blocks b where b.space_id = p_space and b.blocked_id = p_user
  ));
end;
$fn$;

create or replace function public.private_channel_assert_mentions(
  p_post uuid,
  p_ids uuid[],
  p_text text
) returns void
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_space uuid := public.private_channel_space_for_post(p_post);
  actor uuid := auth.uid();
  uid uuid;
  decision jsonb;
begin
  if v_space is null then
    return;
  end if;
  if coalesce(array_length(p_ids, 1), 0) = 0 then
    if coalesce(p_text, '') ~ '@[[:alnum:]_]' then
      raise exception 'mention_unresolved' using errcode = '42501';
    end if;
    return;
  end if;
  decision := public.private_channel_can_interact(v_space, 'mention');
  if coalesce((decision->>'ok')::boolean, false) is not true then
    raise exception '%', coalesce(decision->>'code', 'mention_denied') using errcode = '42501';
  end if;
  foreach uid in array p_ids loop
    if uid is null or not exists (
      select 1 from public.profiles pr where pr.user_id = uid and pr.deleted_at is null
    ) then
      raise exception 'mention_unresolved' using errcode = '42501';
    end if;
    if not public.private_channel_member_active(v_space, uid) then
      raise exception 'mention_denied' using errcode = '42501';
    end if;
    if uid is distinct from actor and (
      exists (
        select 1 from public.space_blocks b
        where b.space_id = v_space
          and (b.blocked_id = uid or (b.blocker_id = uid and b.blocked_id = actor))
      )
      or public.is_blocked_by(uid, actor)
      or public.is_blocked_by(actor, uid)
    ) then
      raise exception 'blocked' using errcode = '42501';
    end if;
  end loop;
end;
$fn$;

create or replace function public.private_channel_guard_interaction()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  post uuid;
  action text;
  decision jsonb;
  author uuid;
  actor uuid := auth.uid();
  actor_role text;
  row_post uuid;
begin
  if tg_op = 'DELETE' then
    if tg_table_name = 'comments' then
      row_post := old.post_id;
      action := 'comment';
    elsif tg_table_name = 'reactions' then
      row_post := old.post_id;
      action := 'reaction';
    elsif tg_table_name = 'shares' then
      row_post := old.post_id;
      action := 'share';
    elsif tg_table_name = 'reports' then
      return old;
    else
      return old;
    end if;
    if public.private_channel_space_for_post(row_post) is null then
      return old;
    end if;
    if actor is null then
      raise exception 'unauthenticated' using errcode = '42501';
    end if;
    if tg_table_name = 'comments' then
      if actor is distinct from old.author_id then
        raise exception 'comment_delete_denied' using errcode = '42501';
      end if;
    elsif tg_table_name = 'reactions' then
      if actor is distinct from old.user_id then
        raise exception 'reaction_delete_denied' using errcode = '42501';
      end if;
    elsif tg_table_name = 'shares' then
      if actor is distinct from old.user_id then
        raise exception 'share_delete_denied' using errcode = '42501';
      end if;
    end if;
    decision := public.private_channel_can_interact_post(row_post, action);
    if coalesce((decision->>'ok')::boolean, false) is not true then
      raise exception '%', coalesce(decision->>'code', 'denied') using errcode = '42501';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' and tg_table_name = 'reactions' then
    if public.private_channel_space_for_post(old.post_id) is not null
       or public.private_channel_space_for_post(new.post_id) is not null then
      raise exception 'reaction_update_unsupported' using errcode = '42501';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and tg_table_name = 'shares' then
    if public.private_channel_space_for_post(old.post_id) is not null
       or public.private_channel_space_for_post(new.post_id) is not null then
      raise exception 'share_update_unsupported' using errcode = '42501';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and tg_table_name = 'reports' then
    post := case when new.target_type = 'comment' then (
      select c.post_id from public.comments c where c.id = new.target_id
    ) else new.target_id end;
    if new.target_type in ('post', 'comment') and public.private_channel_space_for_post(post) is not null then
      raise exception 'report_update_unsupported' using errcode = '42501';
    end if;
    return new;
  end if;

  if tg_table_name = 'comments' then
    post := new.post_id;
    action := 'comment';
    if tg_op = 'UPDATE' then
      if new.post_id is distinct from old.post_id or new.author_id is distinct from old.author_id
         or new.parent_id is distinct from old.parent_id then
        raise exception 'comment_update_denied' using errcode = '42501';
      end if;
    end if;
  elsif tg_table_name = 'reactions' then
    post := new.post_id;
    action := 'reaction';
  elsif tg_table_name = 'shares' then
    post := new.post_id;
    action := 'share';
  elsif tg_table_name = 'reports' then
    if new.target_type = 'post' then
      post := new.target_id;
    elsif new.target_type = 'comment' then
      select c.post_id into post from public.comments c where c.id = new.target_id;
      if post is null then
        raise exception 'report_denied' using errcode = '42501';
      end if;
    else
      return new;
    end if;
    action := 'report';
  else
    return new;
  end if;

  if public.private_channel_space_for_post(post) is null then
    return new;
  end if;
  if actor is null then
    raise exception 'unauthenticated' using errcode = '42501';
  end if;
  if tg_table_name = 'comments' then
    if new.author_id is distinct from actor then
      raise exception 'actor_mismatch' using errcode = '42501';
    end if;
  elsif tg_table_name = 'reactions' then
    if new.user_id is distinct from actor then
      raise exception 'actor_mismatch' using errcode = '42501';
    end if;
  elsif tg_table_name = 'shares' then
    if new.user_id is distinct from actor then
      raise exception 'actor_mismatch' using errcode = '42501';
    end if;
  elsif tg_table_name = 'reports' then
    if new.reporter_id is distinct from actor then
      raise exception 'actor_mismatch' using errcode = '42501';
    end if;
  end if;

  decision := public.private_channel_can_interact_post(post, action);
  if coalesce((decision->>'ok')::boolean, false) is not true then
    raise exception '%', coalesce(decision->>'code', 'denied') using errcode = '42501';
  end if;

  if tg_table_name = 'comments' then
    perform public.private_channel_assert_mentions(new.post_id, new.mentioned_user_ids, new.text);
    if new.parent_id is not null and not exists (
      select 1 from public.comments parent
      where parent.id = new.parent_id and parent.post_id = new.post_id and parent.deleted_at is null
    ) then
      raise exception 'reply_denied' using errcode = '42501';
    end if;
  end if;

  select p.author_id into author from public.posts p where p.id = post;
  select m.role into actor_role
  from public.space_members m
  join public.space_posts sp on sp.space_id = m.space_id
  where sp.post_id = post and m.user_id = actor and m.status = 'active'
    and (m.expires_at is null or m.expires_at > now())
  limit 1;
  if author is not null and actor_role not in ('owner', 'admin') and action is distinct from 'report' and (
    public.is_blocked_by(actor, author) or public.is_blocked_by(author, actor)
  ) then
    raise exception 'blocked' using errcode = '42501';
  end if;

  if tg_table_name = 'shares' then
    if new.platform is distinct from 'pasihai' then
      raise exception 'share_denied' using errcode = '42501';
    end if;
    new.message := null;
  elsif tg_table_name = 'reports' then
    new.details := null;
  end if;
  return new;
end;
$fn$;

drop trigger if exists comments_private_interact on public.comments;
create trigger comments_private_interact
  before insert or update or delete on public.comments
  for each row execute function public.private_channel_guard_interaction();

drop trigger if exists reactions_private_interact on public.reactions;
create trigger reactions_private_interact
  before insert or update or delete on public.reactions
  for each row execute function public.private_channel_guard_interaction();

drop trigger if exists shares_private_interact on public.shares;
create trigger shares_private_interact
  before insert or update or delete on public.shares
  for each row execute function public.private_channel_guard_interaction();

drop trigger if exists reports_private_interact on public.reports;
create trigger reports_private_interact
  before insert or update on public.reports
  for each row execute function public.private_channel_guard_interaction();

create or replace function public.private_channel_mention_notice()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  uid uuid;
begin
  if public.private_channel_space_for_post(new.post_id) is null then
    return null;
  end if;
  if coalesce(array_length(new.mentioned_user_ids, 1), 0) = 0 then
    return null;
  end if;
  foreach uid in array new.mentioned_user_ids loop
    if uid is distinct from new.author_id then
      insert into public.notifications (user_id, type, actor_id, post_id, title, body)
      values (
        uid,
        'mention',
        new.author_id,
        new.post_id,
        'Taarifa ya channel binafsi',
        'Una taarifa. Maudhui hayajaonyeshwa hapa.'
      );
    end if;
  end loop;
  return null;
end;
$fn$;

drop trigger if exists comments_private_mention_notice on public.comments;
create trigger comments_private_mention_notice
  after insert on public.comments
  for each row execute function public.private_channel_mention_notice();

create or replace function public.private_channel_notice_space(p_post uuid, p_title text, p_body text)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_space uuid;
  blob text := coalesce(p_title, '') || ' ' || coalesce(p_body, '');
begin
  v_space := public.private_channel_space_for_post(p_post);
  if v_space is not null then
    return v_space;
  end if;
  if char_length(blob) < 8 then
    return null;
  end if;
  select sp.space_id into v_space
  from public.posts p
  join public.space_posts sp on sp.post_id = p.id
  join public.spaces s on s.id = sp.space_id
  where s.private_config is not null
    and s.deleted_at is null
    and p.deleted_at is null
    and (
      (p.media_url is not null and char_length(p.media_url) >= 12 and position(p.media_url in blob) > 0)
      or (p.media_path is not null and char_length(p.media_path) >= 8 and position(p.media_path in blob) > 0)
      or (p.text is not null and char_length(p.text) >= 8 and position(p.text in blob) > 0)
    )
  limit 1;
  if v_space is not null then
    return v_space;
  end if;
  select sp.space_id into v_space
  from public.comments c
  join public.space_posts sp on sp.post_id = c.post_id
  join public.spaces s on s.id = sp.space_id
  where s.private_config is not null
    and s.deleted_at is null
    and c.deleted_at is null
    and c.text is not null
    and char_length(c.text) >= 8
    and position(c.text in blob) > 0
  limit 1;
  return v_space;
end;
$fn$;

create or replace function public.private_channel_guard_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_space uuid;
begin
  if tg_op = 'UPDATE'
     and new.title is not distinct from old.title
     and new.body is not distinct from old.body
     and new.post_id is not distinct from old.post_id
     and new.user_id is not distinct from old.user_id then
    v_space := public.private_channel_notice_space(new.post_id, new.title, new.body);
    if v_space is not null and not public.private_channel_member_active(v_space, new.user_id) then
      raise exception 'unavailable' using errcode = '42501';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'unavailable' using errcode = '42501';
  end if;
  v_space := public.private_channel_notice_space(new.post_id, new.title, new.body);
  if v_space is null then
    return new;
  end if;
  if new.user_id is null or not public.private_channel_member_active(v_space, new.user_id) then
    raise exception 'unavailable' using errcode = '42501';
  end if;
  if new.actor_id is not null and exists (
    select 1 from public.space_blocks b
    where b.space_id = v_space
      and (b.blocked_id = new.user_id or (b.blocker_id = new.user_id and b.blocked_id = new.actor_id))
  ) then
    raise exception 'blocked' using errcode = '42501';
  end if;
  new.title := 'Taarifa ya channel binafsi';
  new.body := 'Una taarifa. Maudhui hayajaonyeshwa hapa.';
  return new;
end;
$fn$;

drop trigger if exists notifications_private_redact on public.notifications;
create trigger notifications_private_redact
  before insert or update on public.notifications
  for each row execute function public.private_channel_guard_notification();

create or replace function public.private_channel_comment_row_visible(p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select public.private_channel_space_for_post(p_post) is null
    or public.private_channel_member_active(public.private_channel_space_for_post(p_post), auth.uid());
$fn$;

create or replace function public.private_channel_reaction_visible(p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select public.private_channel_comment_row_visible(p_post);
$fn$;

create or replace function public.private_channel_report_visible(p_type text, p_target uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  post uuid;
  space_id uuid;
begin
  if p_type = 'comment' then
    select c.post_id into post from public.comments c where c.id = p_target;
  elsif p_type = 'post' then
    post := p_target;
  else
    return true;
  end if;
  space_id := public.private_channel_space_for_post(post);
  if space_id is null then
    return true;
  end if;
  return public.private_channel_member_active(space_id, auth.uid());
end;
$fn$;

create or replace function public.private_channel_notification_visible(p_post uuid, p_title text, p_body text)
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select private_channel_notice_space(p_post, p_title, p_body) is null
    or public.private_channel_member_active(private_channel_notice_space(p_post, p_title, p_body), auth.uid());
$fn$;

drop policy if exists comments_private_select_guard on public.comments;
create policy comments_private_select_guard on public.comments
  as restrictive
  for select
  using (public.private_channel_comment_row_visible(post_id));

drop policy if exists shares_private_hidden on public.shares;
create policy shares_private_hidden on public.shares
  as restrictive
  for select
  using (public.private_channel_comment_row_visible(post_id));

drop policy if exists reports_private_hidden on public.reports;
create policy reports_private_hidden on public.reports
  as restrictive
  for select
  using (public.private_channel_report_visible(target_type, target_id));

drop policy if exists notifications_private_hidden on public.notifications;
create policy notifications_private_hidden on public.notifications
  as restrictive
  for select
  using (public.private_channel_notification_visible(post_id, title, body));

revoke all on function public.private_channel_can_block(uuid, uuid) from public, anon;
revoke all on function public.private_channel_unblock_member(uuid, uuid) from public, anon;
revoke all on function public.private_channel_assert_mentions(uuid, uuid[], text) from public, anon;
revoke all on function public.private_channel_notice_space(uuid, text, text) from public, anon;
grant execute on function public.private_channel_can_block(uuid, uuid) to authenticated;
grant execute on function public.private_channel_block_member(uuid, uuid) to authenticated;
grant execute on function public.private_channel_unblock_member(uuid, uuid) to authenticated;
grant execute on function public.private_channel_comment_row_visible(uuid) to authenticated;
grant execute on function public.private_channel_reaction_visible(uuid) to authenticated;
grant execute on function public.private_channel_report_visible(text, uuid) to authenticated;
grant execute on function public.private_channel_notification_visible(uuid, text, text) to authenticated;

-- SOURCE: 057_phase1_authorization_repairs.sql
-- ══════════════════════════════════════════════════════════════
-- 1. notify_user — the ONLY way to create a notification
-- ══════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.notify_user(
  p_target_user uuid,
  p_type        text,
  p_title       text,
  p_body        text DEFAULT NULL,
  p_post_id     uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_id    uuid;
  v_recent int;
BEGIN
  -- 1. Must be authenticated. No anonymous notifications.
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'notify_user_unauthenticated' USING ERRCODE = '42501';
  END IF;

  -- 2. Target is required and must be a real, active profile.
  IF p_target_user IS NULL THEN
    RAISE EXCEPTION 'notify_user_target_required' USING ERRCODE = '22004';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = p_target_user AND p.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'notify_user_target_not_found' USING ERRCODE = '42501';
  END IF;

  -- 3. Self-notification is not a supported product flow. Refuse it so a
  --    caller cannot use the RPC to inflate its own unread counter.
  IF p_target_user = v_actor THEN
    RAISE EXCEPTION 'notify_user_self_not_allowed' USING ERRCODE = '42501';
  END IF;

  -- 4. Respect blocks in BOTH directions:
  --    actor blocked target  -> actor should not be able to reach them
  --    target blocked actor  -> target must not hear from them
  IF EXISTS (
    SELECT 1 FROM public.blocks b
    WHERE (b.blocker_id = v_actor      AND b.blocked_id = p_target_user)
       OR (b.blocker_id = p_target_user AND b.blocked_id = v_actor)
  ) THEN
    RAISE EXCEPTION 'notify_user_blocked' USING ERRCODE = '42501';
  END IF;

  -- 5. Validate the type against the table CHECK constraint's domain.
  -- PORT-PATCH: 'system' si ya watumiaji (ingeruhusu ujumbe wa "mfumo" bandia).
  IF p_type IS NULL OR p_type NOT IN (
       'like','comment','reply','follow','friend_request',
       'friend_accept','mention','share'
     ) THEN
    RAISE EXCEPTION 'notify_user_invalid_type' USING ERRCODE = '22023';
  END IF;

  -- PORT-PATCH: notification inaruhusiwa tu pale TUKIO halisi lipo kwenye DB.
  -- Bila hili, mtumiaji angeweza kutuma "ombi la urafiki" lisilokuwepo lenye
  -- maandishi yoyote (phishing) kwa mtu yeyote.
  IF NOT (CASE p_type
    WHEN 'friend_request' THEN EXISTS (SELECT 1 FROM public.friendships f
        WHERE f.requester_id = v_actor AND f.addressee_id = p_target_user AND f.status = 'pending')
    WHEN 'friend_accept' THEN EXISTS (SELECT 1 FROM public.friendships f
        WHERE f.status = 'accepted' AND ((f.requester_id = v_actor AND f.addressee_id = p_target_user)
                                      OR (f.requester_id = p_target_user AND f.addressee_id = v_actor)))
    WHEN 'follow' THEN EXISTS (SELECT 1 FROM public.follows fo
        WHERE fo.follower_id = v_actor AND fo.followee_id = p_target_user)
    WHEN 'like' THEN EXISTS (SELECT 1 FROM public.reactions r JOIN public.posts po ON po.id = r.post_id
        WHERE r.user_id = v_actor AND r.post_id = p_post_id AND po.author_id = p_target_user)
    WHEN 'comment' THEN EXISTS (SELECT 1 FROM public.comments c JOIN public.posts po ON po.id = c.post_id
        WHERE c.author_id = v_actor AND c.post_id = p_post_id AND po.author_id = p_target_user)
    WHEN 'reply' THEN EXISTS (SELECT 1 FROM public.comments c JOIN public.comments pc ON pc.id = c.parent_id
        WHERE c.author_id = v_actor AND c.post_id = p_post_id AND pc.author_id = p_target_user)
    WHEN 'share' THEN EXISTS (SELECT 1 FROM public.shares sh JOIN public.posts po ON po.id = sh.post_id
        WHERE sh.user_id = v_actor AND sh.post_id = p_post_id AND po.author_id = p_target_user)
    WHEN 'mention' THEN EXISTS (SELECT 1 FROM public.posts po
        WHERE po.id = p_post_id AND po.author_id = v_actor)
    ELSE false END) THEN
    RAISE EXCEPTION 'notify_user_no_matching_event' USING ERRCODE = '42501';
  END IF;

  -- PORT-PATCH: kichwa kinaundwa na server (jina la mtendaji + aina ya tukio);
  -- p_title ya client inapuuzwa ili maandishi ya kudanganya yasiweze kuingizwa.
  p_title := COALESCE((SELECT NULLIF(btrim(pr.display_name), '') FROM public.profiles pr WHERE pr.user_id = v_actor), 'Mtumiaji')
    || CASE p_type
         WHEN 'friend_request' THEN ' amekuomba urafiki'
         WHEN 'friend_accept'  THEN ' amekubali urafiki wenu'
         WHEN 'follow'         THEN ' ameanza kukufuata'
         WHEN 'like'           THEN ' amependa chapisho lako'
         WHEN 'comment'        THEN ' ametoa maoni kwenye chapisho lako'
         WHEN 'reply'          THEN ' amejibu maoni yako'
         WHEN 'share'          THEN ' ameshiriki chapisho lako'
         WHEN 'mention'        THEN ' amekutaja kwenye chapisho'
       END;
  p_body := CASE WHEN p_type IN ('comment', 'reply', 'mention') THEN left(p_body, 140) ELSE NULL END;

  -- 6. Validate lengths (defensive; the CHECK constraint is the backstop).
  IF p_title IS NULL OR char_length(btrim(p_title)) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'notify_user_invalid_title' USING ERRCODE = '22023';
  END IF;
  IF p_body IS NOT NULL AND char_length(p_body) > 500 THEN
    RAISE EXCEPTION 'notify_user_invalid_body' USING ERRCODE = '22023';
  END IF;

  -- 7. Per-actor rate limit. The table is no longer directly writable, so
  --    this is the only throttle needed. 40/hour is far above any organic
  --    social flow and low enough to stop inbox flooding.
  SELECT count(*) INTO v_recent
  FROM public.notifications n
  WHERE n.actor_id = v_actor
    AND n.created_at > now() - interval '1 hour';

  IF v_recent >= 40 THEN
    RAISE EXCEPTION 'notify_user_rate_limited' USING ERRCODE = '42501';
  END IF;

  -- 8. Insert. actor_id is ALWAYS the caller — it is never a parameter.
  INSERT INTO public.notifications (user_id, type, actor_id, post_id, title, body)
  VALUES (
    p_target_user,
    p_type,
    v_actor,
    p_post_id,
    left(btrim(p_title), 200),
    CASE WHEN p_body IS NULL THEN NULL ELSE left(p_body, 500) END
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- Default EXECUTE on a function is granted to PUBLIC. Remove it, then grant
-- only to authenticated. anon must never be able to call this.
REVOKE ALL ON FUNCTION public.notify_user(uuid, text, text, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.notify_user(uuid, text, text, text, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.notify_user(uuid, text, text, text, uuid) TO authenticated;

-- ══════════════════════════════════════════════════════════════
-- 2. notifications — remove the direct INSERT path (P1-C1)
-- ══════════════════════════════════════════════════════════════

-- The old policy allowed any authenticated user to insert a row for ANY
-- user_id as long as actor_id was themselves. Drop it entirely; the RPC is
-- now the single write path.
DROP POLICY IF EXISTS "notifications_insert_auth" ON public.notifications;

-- Belt and braces: even if a future migration reintroduces a table-level
-- INSERT policy, make sure the table itself is not writable by API roles.
-- (FORCE RLS is already on from 013; this just removes table-level grants.)
REVOKE INSERT ON TABLE public.notifications FROM anon;
REVOKE INSERT ON TABLE public.notifications FROM authenticated;

-- ══════════════════════════════════════════════════════════════
-- 3. comments — require post visibility on INSERT (P1-C3)
-- ══════════════════════════════════════════════════════════════

DROP POLICY IF EXISTS "comments_insert_auth" ON public.comments;

CREATE POLICY "comments_insert_auth"
  ON public.comments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = author_id
    -- Must be able to SEE the post to comment on it. Same predicate as the
    -- SELECT policy, so read and write can never disagree.
    AND (
      public.can_see_post(
        (SELECT p FROM public.posts p WHERE p.id = comments.post_id)
      )
      -- PORT-PATCH: posts za Private Channel zinaonekana kwa wanachama kupitia
      -- private_channel_comment_visible (local 053/054), si can_see_post.
      -- Guard triggers za private channel bado zinaamua ruhusa ya kitendo.
      OR public.private_channel_comment_visible(comments.post_id)
    )
  );

-- ══════════════════════════════════════════════════════════════
-- 4. reactions — require post visibility on INSERT, scope SELECT (P1-H1)
-- ══════════════════════════════════════════════════════════════

DROP POLICY IF EXISTS "reactions_insert_own" ON public.reactions;

CREATE POLICY "reactions_insert_own"
  ON public.reactions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND (
      public.can_see_post(
        (SELECT p FROM public.posts p WHERE p.id = reactions.post_id)
      )
      OR public.private_channel_comment_visible(reactions.post_id)  -- PORT-PATCH: mwanachama hai wa private channel ya post
    )
  );

-- `USING (true)` leaked the reactor list of private posts. Scope it to the
-- same visibility rule used everywhere else.
DROP POLICY IF EXISTS "reactions_select_all" ON public.reactions;

CREATE POLICY "reactions_select_all"
  ON public.reactions
  FOR SELECT
  TO authenticated
  USING (
    public.can_see_post(
      (SELECT p FROM public.posts p WHERE p.id = reactions.post_id)
    )
    OR public.private_channel_comment_visible(reactions.post_id)  -- PORT-PATCH: mwanachama hai wa private channel ya post
  );

-- SOURCE: 069_follow_request_notifications.sql
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type = ANY (ARRAY[
  'like', 'comment', 'reply', 'follow', 'friend_request', 'friend_accept', 'mention', 'share', 'system',
  'follow_request', 'follow_accept'
]));

CREATE OR REPLACE FUNCTION public.follows_notify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_name text;
  v_target uuid;
  v_actor uuid;
  v_type text;
  v_phrase text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_actor := NEW.follower_id; v_target := NEW.followee_id;
    IF NEW.status = 'pending' THEN v_type := 'follow_request'; v_phrase := ' ameomba kukufuata';
    ELSE v_type := 'follow'; v_phrase := ' ameanza kukufuata'; END IF;
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'pending' AND NEW.status = 'accepted' THEN
    v_actor := NEW.followee_id; v_target := NEW.follower_id;
    v_type := 'follow_accept'; v_phrase := ' amekubali ombi lako la kufuata';
  ELSE
    RETURN NULL;
  END IF;
  IF v_actor = v_target THEN RETURN NULL; END IF;
  SELECT coalesce(nullif(btrim(p.display_name), ''), p.username, 'Mtumiaji') INTO v_name
    FROM public.profiles p WHERE p.user_id = v_actor;
  INSERT INTO public.notifications (user_id, type, actor_id, title)
  VALUES (v_target, v_type, v_actor, left(coalesce(v_name, 'Mtumiaji') || v_phrase, 200));
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.follows_notify() FROM PUBLIC, anon, authenticated;

-- PORT-PATCH: hosted (≈031–044) HAINA follows.status (inaongezwa na 067 ambayo
-- haimo kwenye bundle hii). Trigger ya `UPDATE OF status` na patch ya notify_user
-- zingevunja bundle nzima (au kuvunja follow notifications wakati wa runtime).
-- Zinatumika tu safu ikiwepo; vinginevyo zinaruka hadi 067 itumike.
DO $follow069$
DECLARE
  v_def text;
  v_old text := 'fo.follower_id = v_actor AND fo.followee_id = p_target_user)';
  v_new text := 'fo.follower_id = v_actor AND fo.followee_id = p_target_user AND fo.status = ''accepted'')';
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'follows' AND column_name = 'status'
  ) THEN
    RAISE NOTICE '069: public.follows.status haipo — trg_follows_notify na notify_user follow-status patch zimerukwa (tumia 067 kwanza)';
    RETURN;
  END IF;

  EXECUTE 'DROP TRIGGER IF EXISTS trg_follows_notify ON public.follows';
  EXECUTE 'CREATE TRIGGER trg_follows_notify AFTER INSERT OR UPDATE OF status ON public.follows
             FOR EACH ROW EXECUTE FUNCTION public.follows_notify()';

  -- 3. notify_user: 'follow' inahitaji follow iliyokubaliwa.
  v_def := pg_get_functiondef('public.notify_user(uuid, text, text, text, uuid)'::regprocedure);
  IF position(v_new IN v_def) > 0 THEN
    RETURN; -- tayari imesasishwa
  END IF;
  IF position(v_old IN v_def) = 0 THEN
    RAISE EXCEPTION '069: notify_user haina tawi la follow linalotarajiwa — kagua kwa mkono';
  END IF;
  EXECUTE replace(v_def, v_old, v_new);
END $follow069$;

-- Restore the intended authenticated-only surface, including policy helpers.
-- New default grants must not make any of these functions callable by anon.
DO $acl$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid, p.oid::regprocedure AS signature FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname IN (
      'follows_notify',
      'notify_user',
      'posts_private_channel_delete_guard',
      'private_channel_accept_invite',
      'private_channel_assert_mentions',
      'private_channel_block_member',
      'private_channel_can_block',
      'private_channel_can_interact',
      'private_channel_can_interact_post',
      'private_channel_can_manage_post',
      'private_channel_can_publish',
      'private_channel_can_schedule',
      'private_channel_comment_row_visible',
      'private_channel_comment_visible',
      'private_channel_content_key',
      'private_channel_create_invite',
      'private_channel_create_post',
      'private_channel_edit_post',
      'private_channel_guard_config',
      'private_channel_guard_interaction',
      'private_channel_guard_member',
      'private_channel_guard_notification',
      'private_channel_guard_post',
      'private_channel_guard_post_delete',
      'private_channel_guard_post_update',
      'private_channel_guard_repost',
      'private_channel_guard_space_post_delete',
      'private_channel_guard_space_post_update',
      'private_channel_list_comments',
      'private_channel_list_posts',
      'private_channel_member_active',
      'private_channel_mention_notice',
      'private_channel_notice_space',
      'private_channel_notification_visible',
      'private_channel_publish_scope',
      'private_channel_reaction_visible',
      'private_channel_read_post',
      'private_channel_report_visible',
      'private_channel_revoke_invite',
      'private_channel_role_allows',
      'private_channel_role_allows_interact',
      'private_channel_role_rank',
      'private_channel_scope',
      'private_channel_set_pin',
      'private_channel_space_for_post',
      'private_channel_staff_can_block',
      'private_channel_unblock_member',
      'private_channel_unlink_post',
      'space_member_can_manage',
      'space_posts_private_link_guard'
    )
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', f.signature);
    IF NOT EXISTS (SELECT 1 FROM unnest(ARRAY[
        'public.notify_user(uuid, text, text, text, uuid)',
        'public.private_channel_accept_invite(uuid, text)',
        'public.private_channel_block_member(uuid, uuid)',
        'public.private_channel_can_block(uuid, uuid)',
        'public.private_channel_can_interact(uuid, text)',
        'public.private_channel_can_interact_post(uuid, text)',
        'public.private_channel_can_manage_post(uuid, uuid, text)',
        'public.private_channel_can_publish(uuid, text, text)',
        'public.private_channel_can_schedule(uuid, text)',
        'public.private_channel_comment_row_visible(uuid)',
        'public.private_channel_comment_visible(uuid)',
        'public.private_channel_create_invite(uuid, uuid)',
        'public.private_channel_create_post(uuid, text, text, text, text, jsonb)',
        'public.private_channel_edit_post(uuid, uuid, text, text, boolean)',
        'public.private_channel_list_comments(uuid)',
        'public.private_channel_list_posts(uuid)',
        'public.private_channel_notification_visible(uuid, text, text)',
        'public.private_channel_reaction_visible(uuid)',
        'public.private_channel_read_post(uuid, uuid)',
        'public.private_channel_report_visible(text, uuid)',
        'public.private_channel_revoke_invite(uuid, uuid)',
        'public.private_channel_set_pin(uuid, uuid, boolean)',
        'public.private_channel_unblock_member(uuid, uuid)',
        'public.private_channel_unlink_post(uuid, uuid)',
        'public.space_member_can_manage(uuid)'
      ]) sig WHERE to_regprocedure(sig) = f.oid) THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', f.signature);
    END IF;
    IF has_function_privilege('anon', f.oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'Unexpected inherited EXECUTE permission for %', f.signature;
    END IF;
  END LOOP;
END;
$acl$;

-- is_space_member inaitwa na RLS policies kwa haki za mwitaji (anon kwa Public
-- Preview, authenticated kwa wanachama). Kuiondolea EXECUTE kungevunja kila
-- SELECT inayopita policy hizo. Oracle imefungwa na guard ya 081 hapo juu
-- (anon → false / 42501 kwa mtu mwingine), hivyo grant inabaki (058 + 064 + 081).
REVOKE ALL ON FUNCTION public.is_space_member(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_space_member(uuid, uuid) TO anon, authenticated, service_role;

-- Trigger functions: EXECUTE haikaguliwi trigger inapowaka; hakuna mtumiaji wa API anayeihitaji (081).
DO $hyg$
DECLARE f record;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS signature
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prorettype = 'pg_catalog.trigger'::regtype
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.signature);
  END LOOP;
END
$hyg$;

NOTIFY pgrst, 'reload schema';
COMMIT;
