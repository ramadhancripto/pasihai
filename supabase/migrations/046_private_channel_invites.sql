-- 046 — Private Channel invite RPCs
-- Inaendelea na 045. Haijawekwa hosted.
-- Token ghafi hairudishwi kwenye jedwali. RPC inarudisha token mara moja tu.

BEGIN;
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
  token := encode(gen_random_bytes(24), 'hex');
  hash := encode(digest(token, 'sha256'), 'hex');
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

COMMIT;
