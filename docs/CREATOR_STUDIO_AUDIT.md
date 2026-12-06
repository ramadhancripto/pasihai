# Creator Studio Components 1–4 — Audit

Scope: C1 Dashboard Shell & Overview · C2 Content Management & Publishing Center · C3 Audience Management · C4 Analytics & Performance Intelligence (inside the existing Public Channel architecture). Read-only audit performed before editing, per the brief.

## 1. Existing architecture (reuse targets)

| Area | Location | Status |
|---|---|---|
| Channel Owner/Admin workspace shell | `src/components/spaces/ChannelWorkspace.jsx` (308 ln) — header · identity · permission nav · Overview/Posts/Settings sections · loading/denied/missing/error states | Exists, **private-only entry today** (`manageEntry: access.state === 'ok' && access.isPrivateLike` — spacesService:390) |
| Workspace aggregation | `spacesService.getWorkspace` — access (role/perms/nav), summary, statsCards (perm-gated, honest nulls), quickActions (perm-gated), activity (published-only), tasks (`[]` placeholder), recent, engagement | Exists; tasks not wired; no followers/views card |
| Permission model | `spacesRepository.getAccess` (Owner/Admin only; members → denied) + `permsFor(role, teamEntry)` (Owner=all, Admin=record/`ADMIN_DEFAULT`, staff=view) + `WORKSPACE_NAV` (10 entries w/ perms) + `setTeamPermissions` (Owner→Admin, Test D) | Exists — **no new permission system needed** |
| Content manager | `WorkspacePosts.jsx` (292 ln) + `spacesService.getWorkspacePosts` — type/status/sort/q filters, permission-based visibility (draft/pending/review rules), counts, canCreate/canEdit/canDelete/canReview, review + delete with confirm | Exists; missing date filter, pagination, archive/unpublish/duplicate/schedule actions, direct composer entry |
| Composer | `ComposerPanel` in `panels.jsx` (via `onOpenPanel({type:'compose', payload:{kind, spaceId}})`) — kind, poll, media, rights (blocked/approval), identity picker (private-only today), delivery queue | Exists; missing formats gating, draft save, schedule, identity for public channels |
| Publishing identity policy | `contentRepository.getIdentityMode/setIdentityMode` + `WorkspaceSettings` identity chips + composer picker (private) | Exists (stage 5); needs public-channel enablement (C2) |
| Status model | records: `published | pending | rejected` (+ seeded `draft | scheduled` labels); `setPostStatus` accepts only `published/pending/rejected`; `scheduledFor` field already on records | Partial — draft/archived/schedule transitions need additive mock extension |
| Follow system | `gunduaRepository.followChannel/unfollowChannel` → `identityRepository.toggleFollow` (viewer-side `following` map + `following_count` on live profiles) | Exists; **no per-channel follower LIST anywhere** (mock or live: `002_follows` is profiles→profiles only) |
| Block system | `008_blocks` + `chatRepository.blockContact/unblockContact/listBlocked` — **chat/contact-scoped only**; no channel-scoped block | Gap → smallest mock extension + documented backend proposal |
| Stats | `spacesRepository.getStats` — followers, members, published posts, events, reactions, comments, shares + honest note; **no views/impressions/reach** | Exists for real numbers; views/traffic = unavailable |
| Posts data | `contentRepository.listSpacePosts` — full stats per post (reactions/comments/shares), `ageMinutes` (relative), kinds, sources, statuses | Exists; **no absolute dates, no view events, no analytics event pipeline** |
| Share | `ChannelWorkspace.copyLink` → `https://pasihai.app/channel/{id}` (canonical channel URL) + `SharePanel` for posts | Exists |
| Personal Creator Studio | `src/pages/CreatorStudio.jsx` + `studio/sections/*` (home/create/content/media/insights/analytics/audience/settings) | Exists for the **personal feed studio**; channel-scoped studio = ChannelWorkspace (this brief) |
| Export | no CSV/Blob helper found in `src/utils`/`src/services` | **Missing** → export documented as dependency (C3/C4) |
| Event tracking | none (no impression/view events recorded anywhere) | **Missing** → documented dependency + proposal (C4) |

## 2. Gaps → smallest compatible additions (mock layer only; backend = file+plan proposals in the report)

1. **C1**: `manageEntry` for public channels (one shared shell); public publication status + View Public + Share quick actions; real stats cards (followers/reactions/comments/shares/views=honest `—`); real tasks (pending admin invites from `publicConfig.pendingInvites` + pending-review post counts from existing activity); pass `onOpenPanel` through to open the existing composer.
2. **C2**: composer `formats` gating from `publicConfig.formats` (service-layer guard + UI chips; server CHECK documented); draft save (extend `addPost` status allowlist + `draft` record); schedule (`scheduledFor` + `scheduled` status — stored record, **no browser timers**); unpublish/archive/duplicate via extended `setPostStatus`/`duplicatePost`; date filter derived from real `ageMinutes` (`createdAt`); server-side `page/pageSize`; identity picker enabled for public channels.
3. **C3**: `spacesService.getAudience` over existing followers count + **new `channelFollows` store recording real follow actions** (only source available — list starts honest-empty for new channels), `channelBlocks` store (block/unblock with confirm, no auto-re-follow), engagement/insights aggregated from `listSpacePosts`, growth history honestly unavailable (no event history), export → dependency documented (no safe export infra).
4. **C4**: `spacesService.getAnalytics` aggregating `getStats` + `listSpacePosts` (8 sub-sections); date ranges derived from `ageMinutes`; previous-period comparison only where history spans both periods (else honest note); views/reach/impressions/traffic/watch-time → **unavailable states + dependency report** (no event system — brief explicitly says report the dependency instead of inventing data); CSV export → no existing infra → honest unavailable + documented proposal.

## 3. Permission mapping (documented, no new system)

- Workspace entry: `getAccess` = Owner/Admin only → **Members denied** (existing).
- C3 Audience nav perm = `view:members` (closest existing permission; documented mapping).
- C4 Analytics nav perm = `view:analytics` (existing; Admin default excludes it unless granted — Owner always).
- Content actions: `publish:posts` (create/publish/schedule), `manage:posts` (delete/archive/review/unpublish), `view:posts` (read) — existing `permsFor` matrices.

## 4. Explicit non-goals honored

No rebuild of Pages 1–7 · no Private Channel behavior changes · no chat/DM · following never required · one composer/one shell/one service layer · no duplicate dashboards/analytics/follower/block/permission systems · no commit/push/merge/deploy · backend changes = documented proposals only.
