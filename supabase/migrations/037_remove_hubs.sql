-- ══════════════════════════════════════════════════════════════
-- PASIHAI — Migration 037: KUONDOKA NA HUBS (Jumuiya = Social Space kuu)
--
-- IMETUMIWA HOSTED: ndiyo — project lbcpacijbiukqcpkfktp, migration
-- history `20261126062516 remove_hubs_20261125` (2026-11-26, idhini
-- ya mmiliki). Backup backups.spaces_type_hub_20261125 imehifadhiwa
-- (hub data live = 0 kabla ya kubadilisha).
--
-- DHIBI:
--   · Hakuna DROP ya table/bucket/RLS — hub lilikuwa THAMANI tu ya
--     CHECK kwenye `spaces.type` na `profiles.entity_type`.
--   · Data: nafasi za zamani (id · slug · name · members · posts)
--     ZINABAKI — type tu hub → community (hakuna kupoteza kumbukumbu).
--   · Jina/kama "Dar Tech Hub" ni DATA ya mtumiaji — haibadilishwi.
--
-- MAPITIO (rollback):
--   · Backup tables chini zinaruhusu kurudisha `type='hub'` kwa
--     kuchagua tena CHECK ya zamani (ona hatua 4).
-- ══════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. BACKUP (kabla ya kubadilisha kitu chochote) ──────────
CREATE SCHEMA IF NOT EXISTS backups;

CREATE TABLE IF NOT EXISTS backups.spaces_type_hub_20261125 AS
  SELECT * FROM public.spaces WHERE type = 'hub';

CREATE TABLE IF NOT EXISTS backups.profiles_entity_hub_20261125 AS
  SELECT * FROM public.profiles WHERE entity_type = 'hub';

-- Thibitisha backup kabla ya endelea (endesha query hizi na uangalie
-- hesabu zinazolingana na zilizotangulia):
--   SELECT count(*) FROM backups.spaces_type_hub_20261125;
--   SELECT count(*) FROM public.spaces WHERE type = 'hub';

-- ── 2. DATA MIGRATION: hub → community ──────────────────────
-- Nafasi ZOTE (jina · slug · members · posts · RLS) zinabaki;
-- type pekee inabadilika. Hakuna kuharibu members/posts.
UPDATE public.spaces
  SET type = 'community', updated_at = now()
  WHERE type = 'hub';

UPDATE public.profiles
  SET entity_type = 'community'
  WHERE entity_type = 'hub';

-- ── 3. RELAX CHECKs (hakuna kuvunja dependency nyingine) ─────
-- 3a. spaces.type — auto-generated constraint name kwa PG:
ALTER TABLE public.spaces DROP CONSTRAINT IF EXISTS spaces_type_check;
ALTER TABLE public.spaces
  ADD CONSTRAINT spaces_type_check
  CHECK (type IN ('community', 'channel'));

-- 3b. profiles.entity_type
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_entity_type_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_entity_type_check
  CHECK (entity_type IN ('person', 'channel', 'community', 'business', 'creator'));

-- ── 4. ROLBACK ya haraka (ikiwa hitaji) ──────────────────────
-- UPDATE public.spaces SET type='hub' WHERE id IN
--   (SELECT id FROM backups.spaces_type_hub_20261125);
-- ALTER TABLE public.spaces DROP CONSTRAINT IF EXISTS spaces_type_check;
-- ALTER TABLE public.spaces ADD CONSTRAINT spaces_type_check
--   CHECK (type IN ('hub','community','channel'));
-- (profiles.entity_type: mfano uleule kwa backups.profiles_entity_hub_20261125)

-- ── 5. UTHIBITISHO (baada ya migration — endesha wewe) ──────
-- SELECT count(*) FROM public.spaces WHERE type = 'hub';        → 0
-- SELECT count(*) FROM backups.spaces_type_hub_20261125;         → >0
-- SELECT count(*) FROM public.spaces WHERE type = 'community';   → iliongezeka

COMMIT;

-- ── MADA ZINAZOANIA (hakuna badiliko hapa — kumbuka tu) ─────
-- · RLS ya spaces/space_members haitegemei `type='hub'` — hakuna
--   policy mpya inayohitajika (policies zilizoipo zinatumia id/visibility).
-- · Bucket za media (post_media/status_media) hazina ukurasa wa hub —
--   hakuna bucket mpya wala drop.
-- · Programu (repo/service/UI) imeondoa 'hub' kabisa; thamani mpya
--   haiandikwi tena na code (smoke671/671 inathibitisha).
