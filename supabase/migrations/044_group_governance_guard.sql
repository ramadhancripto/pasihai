-- ══════════════════════════════════════════════════════════════
-- 044 — Group Governance guard (Modules 1–18)
--
-- Hakuna jedwali jipya. Utawala unaishi kwenye stage_config.governance
-- (043). Trigger:
--   · si Owner hawezi kubadilisha governance JSON
--   · strictDelegation (vikundi vipya): badiliko la role bila mgao
--     wa governance linakataliwa
-- Haihamishi umiliki kiotomatiki. Haijengi engine ya pili.
-- ══════════════════════════════════════════════════════════════

BEGIN;

CREATE OR REPLACE FUNCTION public.chat_group_guard_governance_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.stage_config IS NOT DISTINCT FROM OLD.stage_config THEN
    RETURN NEW;
  END IF;
  IF (NEW.stage_config -> 'governance') IS NOT DISTINCT FROM (OLD.stage_config -> 'governance') THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.chat_participants p
     WHERE p.conversation_id = NEW.conversation_id
       AND p.user_id = auth.uid()
       AND p.role = 'owner'
       AND p.status = 'active'
  ) THEN
    RAISE EXCEPTION 'chat_group_governance_owner_only' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS chat_group_settings_governance_write ON public.chat_group_settings;
CREATE TRIGGER chat_group_settings_governance_write
  BEFORE UPDATE OF stage_config ON public.chat_group_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.chat_group_guard_governance_write();

CREATE OR REPLACE FUNCTION public.chat_group_guard_strict_role()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
DECLARE
  v_strict boolean;
  v_actor uuid;
  v_grant jsonb;
BEGIN
  IF auth.uid() IS NULL OR NEW.role IS NOT DISTINCT FROM OLD.role THEN
    RETURN NEW;
  END IF;
  v_actor := auth.uid();
  IF EXISTS (
    SELECT 1 FROM public.chat_participants p
     WHERE p.conversation_id = NEW.conversation_id
       AND p.user_id = v_actor
       AND p.role = 'owner'
       AND p.status = 'active'
  ) THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE((s.stage_config #>> '{governance,policies,strictDelegation}')::boolean, false)
    INTO v_strict
    FROM public.chat_group_settings s
   WHERE s.conversation_id = NEW.conversation_id;
  IF NOT COALESCE(v_strict, false) THEN
    RETURN NEW;
  END IF;

  v_grant := (
    SELECT s.stage_config #> ARRAY['governance', 'grants', v_actor::text]
      FROM public.chat_group_settings s
     WHERE s.conversation_id = NEW.conversation_id
  );
  IF v_grant IS NULL
     OR COALESCE(v_grant ->> 'status', 'active') <> 'active'
     OR (
       COALESCE(v_grant ->> 'expiresAt', '') <> ''
       AND (v_grant ->> 'expiresAt')::timestamptz <= now()
     ) THEN
    RAISE EXCEPTION 'chat_group_governance_denied' USING ERRCODE = '42501';
  END IF;
  IF NEW.role = 'admin'
     AND NOT (
       COALESCE(v_grant -> 'sections', '[]'::jsonb) ? 'admins'
       OR (v_grant -> 'actions' ->> 'group.admins.appoint') = 'allow'
     ) THEN
    RAISE EXCEPTION 'chat_group_governance_denied' USING ERRCODE = '42501';
  END IF;
  IF NEW.role = 'moderator'
     AND NOT (
       COALESCE(v_grant -> 'sections', '[]'::jsonb) ? 'moderators'
       OR (v_grant -> 'actions' ->> 'group.moderators.manage') = 'allow'
     ) THEN
    RAISE EXCEPTION 'chat_group_governance_denied' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS chat_participants_strict_role ON public.chat_participants;
CREATE TRIGGER chat_participants_strict_role
  BEFORE UPDATE OF role ON public.chat_participants
  FOR EACH ROW
  EXECUTE FUNCTION public.chat_group_guard_strict_role();

COMMIT;
