# Private Channel Module 01 — completion report

Date: 2026-11-26. HEAD remains `e4aacb9`. No commit, no push, no hosted migration, no deploy.

Decision: **SUBMITTED FOR REVIEW — authenticated client remains BLOCKED / NOT VERIFIED.** This is not reviewer acceptance. The earlier completion submission is withdrawn.

Module 01 covers creation config, persisted private settings, membership and roles, publishing and management, member read, and the six interaction capabilities. Member read from `052` is part of this module. The three closed B2 publishing issues stay closed. Module 02 was not started.

## What is implemented

Existing tables and services are reused. There is no second comments, reactions, notifications, moderation, membership, or permissions engine.

- Creation, settings, membership, roles, and publishing remain on `045`–`051` plus the mock runtime. Saved field is `publishAuthority`. `043`–`053` were not re-applied.
- Member read remains on `052`: `private_channel_list_posts` and `private_channel_read_post`. `can_see_post` was not opened. Pending, expired, banned, left, visitor, and signed-out callers do not receive private text.
- Phase C baseline is `053_private_channel_interactions.sql`, already applied. Remediation is additive `054_private_channel_interaction_remediation.sql`, applied and COMMITTED on local `pasihai_fresh` only. The file was edited after the first apply and applied again so the database matches the file. Do not re-apply it.
- `054` adds `comments.mentioned_user_ids`, replaces the interaction guard, and recreates INSERT/UPDATE/DELETE triggers on comments, reactions, and shares. Reports have INSERT/UPDATE triggers only. There is no reports DELETE trigger and no notifications DELETE trigger.
- Member blocking writes only through `private_channel_block_member` / `private_channel_unblock_member` into `space_blocks`. It does not write `public.blocks`. Self-block, owner block, out-of-channel block, member-to-staff block, and blocking while `memberBlocking` is off are denied. Equal-rank members may block each other. Staff still need a lower target rank and `moderationAuthority`.
- A blocked pair cannot comment, react, share, or mention. Report stays allowed. That is the contract the Phase C SQL probe asserts.
- Mentions require a resolved same-channel active member. An `@handle` with no id is `mention_unresolved`. A non-member id is `mention_denied`. A blocked pair is `blocked`.
- A private share stores no message and no public copy. Platform must be `pasihai`. A new public post that names a private post in `media_meta.repost_of` is rejected. Visibility stays `private`.
- A private report stores no details text. A notification whose post, title, or body matches private channel content is rewritten to `Taarifa ya channel binafsi` / `Una taarifa. Maudhui hayajaonyeshwa hapa.` A non-member recipient is `unavailable`.
- RESTRICTIVE SELECT policies hide private comments, reactions, shares, reports, and notifications from non-members. `reactions_private_hidden` now calls membership-only `private_channel_comment_row_visible`. The old author-without-membership body was replaced.
- Comment text, parent, and post cannot be moved by UPDATE (`comment_update_denied`). Forged author, user, or reporter ids are `actor_mismatch`. Reaction emoji UPDATE is denied by the same guard; the stored emoji stayed `like`.
- `space_blocks` has RLS enabled and forced, and `public` / `anon` / `authenticated` have no grants. A direct INSERT as `authenticated` returned `permission denied for table space_blocks`. There is no SELECT/INSERT/UPDATE/DELETE policy on that table. That denies the role; it was not proven by a successful authorized write outside the RPC.
- Mock and live repository paths use the same decisions. Live private `listComments`, `addComment`, `toggleLike`, and `reportItem` throw. They do not return `[]`, `false`, or a private offline outbox. Live private block/unblock call the RPCs. A live block on a non-private space throws `LIVE_NOT_IMPLEMENTED`.
- UI: private comment-list failure sets `listError` and renders an alert. Private share does not copy a public post link.

## What is not closed

- `054` still calls `public.is_blocked_by` inside `private_channel_assert_mentions` and `private_channel_guard_interaction` for the post author. Channel block writes do not use `public.blocks`. The extra global-block read is not the channel-block contract and is recorded as a remaining gap, not as a closed capability.
- Reports DELETE and notifications DELETE have no private-channel trigger. Do not treat those operations as authorized or denied by this module.
- Direct `space_blocks` writes are denied to `authenticated` by grants plus forced RLS with zero policies. That was asserted. An authorized direct write was not proven, because none should exist outside the RPC.

## Evidence executed after the remediation

Local database only: `127.0.0.1:54329`, database `pasihai_fresh`. SQL probes ended in `ROLLBACK`. Counts below are from this remediation run, not from the withdrawn submission.

| Command | Result |
|---|---|
| `054_private_channel_interaction_remediation.sql` applied so the database matches the file | exit 0, COMMIT |
| `scripts/verify-private-channel-phase-c.sql` | exit 0, 59 evidence rows, ROLLBACK |
| `node scripts/verify-private-channel-phase-c.mjs` | 20/20, exit 0 |
| `scripts/verify-private-channel-member-read.sql` | exit 0, 20 rows, ROLLBACK |
| `node scripts/verify-private-channel-member-read.mjs` | 20/20, exit 0 |
| `node scripts/verify-private-channel-phase-b2.mjs` | 77/77, exit 0 |
| `node scripts/verify-private-channel.mjs` | 44/44, exit 0 |
| `node scripts/verify-private-channel-phase-a.mjs` | 85/85, exit 0 |
| `node scripts/verify-group-creation.mjs` | 34/34, exit 0 |
| `node scripts/verify-group-governance.mjs` | 36/36, exit 0 |
| `SMOKE_BASE=http://127.0.0.1:5173 node scripts/verify-creator-studio.mjs` | 60/60, exit 0. C3 non-manager `hassan` remains `denied` on a non-private space |
| `SMOKE_BASE=http://127.0.0.1:5173 node scripts/verify-public-channel.mjs` | 81/81, exit 0 |
| `npm run build` | exit 0 |
| `npm run smoke` | 785/785, exit 0 |

Roles covered in the SQL probe: Owner, Admin, Moderator, active Member, pending, expired, banned, left, visitor, and signed-out. Public comment on a non-private post still inserted (`public_comment` = 1). A visitor SELECT returned 0 private comments and 0 private reactions.

## Limitations — do not treat these as passed

- Authenticated JS client: **BLOCKED / NOT VERIFIED**. Missing dependency: no `.env`, no `supabase/config.toml`, no GoTrue, no PostgREST, no `supabase` binary, and no Docker socket. `SET ROLE authenticated` plus `request.jwt.claim.sub` is not that session. Live `supabase-js` calls are wired and were not executed against a real client. This was not retried.
- No scheduling worker was added. `worker` remains false.
- No private media upload was added. Media attach remains denied.
- No SQL approval queue was added. Approval stays in the existing membership request path.
- Hosted Supabase was not queried and was not migrated.

## Files

- `supabase/migrations/054_private_channel_interaction_remediation.sql` — applied locally. Not hosted. Do not re-apply.
- `supabase/migrations/053_private_channel_interactions.sql` — prior applied baseline. Not re-applied.
- `scripts/verify-private-channel-phase-c.sql` and `.mjs` — extended evidence, executed.
- Policy and runtime: `src/config/privateChannelPolicy.js`, `src/data/privateChannelRuntime.js`.
- Repositories and service: `contentRepository.js`, `spacesRepository.js`, `supabaseContentRepository.js`, `supabaseSpacesRepository.js`, `spacesService.js`.
- UI: `src/components/feed/FeedPanels.jsx`.
- Remediation report: `docs/PRIVATE_CHANNEL_PHASE_C_REMEDIATION_REPORT.md`.
- Operation matrix: `docs/PRIVATE_CHANNEL_MODULE01_OPERATION_MATRIX.md`.
