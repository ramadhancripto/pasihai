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

BEGIN;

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

COMMIT;
