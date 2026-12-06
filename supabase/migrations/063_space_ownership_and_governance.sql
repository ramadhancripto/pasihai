-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 063: space ownership & governance
-- Tarehe: 2026-11-28 · Local tu (HAIJAENDESHWA kwenye Supabase ya mtandaoni)
--
-- Mapengo yaliyothibitishwa na E2E ya live stack (GoTrue + PostgREST + PG):
--   G-20  createSpace haikumfanya muundaji kuwa owner: insert ya
--         (creator, 'owner') ilikataliwa na private_channel_guard_member
--         ('private_channel_self_role') na kosa likamezwa na client.
--         Matokeo: Community/Channel bila owner — hakuna anayeweza kuisimamia.
--   G-21  spaces_update_admin iliruhusu MWANACHAMA YEYOTE kubadili jina,
--         maelezo na visibility ya space (USING ... OR is_space_member(id)).
--
-- Suluhisho:
--   * guard ya member: ruhusa nyembamba — muundaji anaweza kujiweka owner
--     mara moja tu, wakati space haina mwanachama yeyote bado.
--   * spaces UPDATE: owner/admin pekee (space_member_can_manage), au muundaji
--     wa space isiyo na owner bado (njia ya urithi kwa data ya zamani).
--   * backfill: spaces za zamani zisizo na owner zinapata owner = creator_id.
-- Idempotent. Hakuna data inayofutwa.
-- Inategemea: 014 (spaces), 047 (private_channel_guard_member, expires_at),
--             space_member_can_manage (local line).
-- ══════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.private_channel_guard_member()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  -- mwanachama mwingine yeyote). Bila hili createSpace haikupata owner kamwe.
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
$function$;

DROP POLICY IF EXISTS "spaces_update_admin" ON public.spaces;
CREATE POLICY "spaces_update_admin" ON public.spaces
  FOR UPDATE
  USING (public.space_member_can_manage(id)
         OR (auth.uid() = creator_id AND NOT EXISTS (
               SELECT 1 FROM public.space_members m WHERE m.space_id = spaces.id AND m.role = 'owner')))
  WITH CHECK (public.space_member_can_manage(id)
         OR (auth.uid() = creator_id AND NOT EXISTS (
               SELECT 1 FROM public.space_members m WHERE m.space_id = spaces.id AND m.role = 'owner')));

-- Backfill: owner kwa spaces za zamani zisizo na owner (kazi ya server, bila JWT).
INSERT INTO public.space_members (space_id, user_id, role, status)
SELECT s.id, s.creator_id, 'owner', 'active'
FROM public.spaces s
WHERE s.creator_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.space_members m WHERE m.space_id = s.id AND m.role = 'owner')
ON CONFLICT (space_id, user_id) DO UPDATE SET role = 'owner', status = 'active';
