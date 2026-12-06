-- ══════════════════════════════════════════════════════════════
-- PASIHAI — 038 PUBLIC CHANNEL (publication_state · public_config)
--
-- IMETUMIWA HOSTED: ndiyo — project lbcpacijbiukqcpkfktp, migration
-- history `20261126062545 public_channel_20261125` (2026-11-26, idhini
-- ya mmiliki). Guard imepimwa: BLOCKED kwa wasio-mmiliki ✓.
--
-- Project iliyopimwa (read-only, 2026-11-24): lbcpacijbiukqcpkfktp
-- "Pasihai" · Postgres 17 · ACTIVE_HEALTHY
--
-- HALI ILIYOPIMWA LIVE (information_schema / pg_constraint / pg_policies):
--   · spaces = safu14 (id·slug·name·type·description·creator_id·
--     visibility·avatar_url·cover_url·members_count·posts_count·
--     created_at·updated_at·deleted_at)
--   · spaces_slug_key  UNIQUE (slug)      ← uniqueness ya @handle
--     (slug = handle iliyosafishwa: [^a-z0-9]+ → '-')
--   · spaces_slug_check: ^[a-z0-9-]+$ (3–50)
--   · spaces_type_check: IN ('hub','community','channel')
--     ← 037 Hubs IMETUMIWA kabla ya 038 (type check = community/channel)
--   · spaces_visibility_check: IN ('public','listed','private')
--     ('hidden' HAPO — app 'hidden' → DB 'private')
--   · RLS IMEWASHWA: spaces_select_visible (public/listed OR member) ·
--     spaces_update_admin (creator OR member) · spaces_insert_auth ·
--     spaces_delete_owner
--   · HAKUNA publication_state · HAKUNA public_config
--
-- MPANGO (ukurasa huu ndio plan):
--   1. Safu mpya: publication_state (draft|published, default published)
--      + public_config JSONB.
--   2. RLS: ongeza condition ya draft kwenye spaces_select_visible —
--      wasio-mmiliki HAWAONI draft; mmiliki anaona yake.
--   3. Owner-only config: trigger BEFORE UPDATE — mmiliki pekee anaweza
--      kubadilisha publication_state / public_config (RLS ya UPDATE ni
--      row-level pekee — column-level inahitaji trigger kwenye PG17).
--   4. Handle uniqueness: HAKUNA kitu kufanya — spaces_slug_key ipo.
--      (App: checkChannelHandleAvailable = users + channel handles;
--       supabaseSpacesRepository.isHandleTaken = slug ilike; unique
--       index ya DB ndiyo ulinzi wa mwisho wa duplicate handle.)
--   5. Invitations: HAKUNA table mpya — space_members.status
--      ('pending') tayari ipo (014). PublicChannel Page7 huhifadhi
--      pendingInvites kwenye publicConfig; mwaliko wa sevu utaandika
--      space_members(role='admin', status='pending') — pending hadi
--      apokee (hakuna role active kutoka draft).
--
-- ROLLBACK:
--   DROP TRIGGER IF EXISTS spaces_public_config_guard ON public.spaces;
--   DROP FUNCTION IF EXISTS public.spaces_public_config_guard();
--   DROP POLICY IF EXISTS spaces_select_visible ON public.spaces;
--   -- rudisha policy ya zamani (или DELETE COLUMN):
--   ALTER TABLE public.spaces
--     DROP COLUMN IF EXISTS public_config,
--     DROP COLUMN IF EXISTS publication_state;
--   -- (publication_state DEFAULT 'published' → kila kitu kilichopo
--   --  kinaonekana kama kilivyokuwa kabla ya 038.)
-- ══════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Safu mpya ─────────────────────────────────────────────
ALTER TABLE public.spaces
  ADD COLUMN IF NOT EXISTS publication_state TEXT NOT NULL DEFAULT 'published'
    CHECK (publication_state IN ('draft', 'published')),
  ADD COLUMN IF NOT EXISTS public_config JSONB;

COMMENT ON COLUMN public.spaces.publication_state IS
  'Public Channel: draft = haionekani kwa wasio mmiliki (Page7 kabla ya create).';
COMMENT ON COLUMN public.spaces.public_config IS
  'Public Channel config (Pages2–6): viewerAccess·followPolicy·discovery·guest·team·publishing·engagement·safety.';

-- ── 2. RLS: draft haionekani kwa umma ────────────────────────
DROP POLICY IF EXISTS spaces_select_visible ON public.spaces;

CREATE POLICY spaces_select_visible ON public.spaces
  FOR SELECT
  USING (
    deleted_at IS NULL
    AND (visibility IN ('public', 'listed') OR is_space_member(id))
    AND (publication_state = 'published' OR auth.uid() = creator_id)
  );

-- ── 3. Owner-only publication_state / public_config ──────────
CREATE OR REPLACE FUNCTION public.spaces_public_config_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.publication_state IS DISTINCT FROM OLD.publication_state
     OR NEW.public_config IS DISTINCT FROM OLD.public_config THEN
    IF auth.uid() IS DISTINCT FROM OLD.creator_id THEN
      RAISE EXCEPTION 'only the owner can change publication_state/public_config'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS spaces_public_config_guard ON public.spaces;
CREATE TRIGGER spaces_public_config_guard
  BEFORE UPDATE ON public.spaces
  FOR EACH ROW
  EXECUTE FUNCTION public.spaces_public_config_guard();

COMMIT;

-- ── BAADA YA KUTEKELEZA (plan) ───────────────────────────────
-- 1. Thibitisha: SELECT conname FROM pg_constraint WHERE conrelid='public.spaces'::regclass;
--    → publication_state CHECK + spaces_slug_key badoipo.
-- 2. Thibitisha RLS: SELECT policyname FROM pg_policies WHERE tablename='spaces';
--    → spaces_select_visible mpya + policies3 zingine bado zipo.
-- 3. Jaribu kwa mtu wasio-mmiliki: SELECT kutoka kwa draft row → haipaswi
--    kurudi; mmiliki → inarudi.
