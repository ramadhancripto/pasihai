-- ══════════════════════════════════════════════════════════════
-- 042 — COMMUNITY PLATFORM COLUMNS (G1: communityConfig hosted)
--
-- IMETUMIWA: local PG17 (pasihai_fresh) + HOSTED — project
-- lbcpacijbiukqcpkfktp, migration history
-- `20261126062614 community_platform_config_20261125` (2026-11-26).
--
-- Community Platform (Stages 2–9 + Control System) inahitaji:
--   · community_config — config ya Jumuiya (features/publishing/
--     membership/moderation/home sections/emergency) — sasa hivi
--     iko kwenye session+mock tu (G1).
--   · join_mode — open|request|invite (joinPolicy → joinMode).
--   · tagline / category — utambulisho wa Stage 1.
-- Hakuna kitu kinachofutwa; columns ni ADDITIVE (safe alter).
-- ══════════════════════════════════════════════════════════════

begin;

alter table public.spaces
  add column if not exists community_config jsonb,
  add column if not exists join_mode text
    check (join_mode is null or join_mode in ('open', 'request', 'invite')),
  add column if not exists tagline text,
  add column if not exists category text;

comment on column public.spaces.community_config is
  'Community Platform: usanidi wa Jumuiya (Stages 2–9 + Control System). JSONB — features, publishing, membership, moderation, home.sections, emergency.';
comment on column public.spaces.join_mode is
  'Sera ya kujiunga: open | request | invite (Stage 2 joinPolicy).';
comment on column public.spaces.tagline is
  'Tagline fupi ya Jumuiya (Stage 1 identity).';
comment on column public.spaces.category is
  'Kategoria ya Jumuiya (Stage 1/3 identity + discovery).';

-- Index ya quick feature checks (jsonb path queries)
create index if not exists spaces_community_config_gin
  on public.spaces using gin (community_config jsonb_path_ops);

commit;
