# PASIHAI — Community Platform: Phase 0 Read-Only Architecture Audit

**Tarehe:** 2026-11-25 · **Scope:** Home Dashboard · Posts · Groups · Membership · Control System · Core M01/M02 · **Hakuna mabadiliko ya code katika phase hii** (inspection pekee)

---

## 1. Architecture map (halisi sasa)

| Layer | Component | State |
|---|---|---|
| Routing | `App.jsx` modal stack + 5-tab BottomNav; Spaces ndio shell ya Community (hakuna route mpya) | IMEPOKELEWA |
| Space shell | `SpacePage.jsx` — Header → Tabs → panes: `muhtasari·shughuli·watu·matukio·rasilimali·kuhusu` (+`mipangilio` kwa mmiliki) | NYUMBO |
| Tabs source | `spacesService.SPACE_TABS` (static) | lazima iwe dynamic (feature-based) |
| Identity/header | `SpacesBits.SpaceHeader` (cover·avatar·name·handle·visibility·join/leave·manage) · `SpaceTabs` · `StatGrid` · `MembersBlock` · `EventRow` · `GroupLinkRow` · `SpaceEmpty` · `MiniRow` | REUSE |
| Posts feed | `FeedList` (`spaceId` mode = ndani ya space) + `FeedItem`/`FeedSocialBar`/`FeedActions` (like·comment·share·report·save) + App panels `compose`·`comments`·`share`·`postmenu` | REUSE |
| Publishing | `contentRepository.publishing[spaceId]` (all/approval/admins) · `spacesService.getPublishing/setPublishing` · `getCommunityPosts` (status published/pending/rejected + `pendingCount` + `canReview`) · `setPostStatus` review decisions · `WorkspacePosts.doReview` | POA |
| Composer | App panel `compose` (`kind`, `spaceId`) — `feedService.createPost` + `validatePostMediaFile` | REUSE |
| Comments/reactions/saved/polls/reports | `contentRepository` (listComments·addComment·toggleLike·toggleSaved·votePoll·reportItem·listReported) | REUSE |
| Membership | `gunduaRepository.join` · `spacesRepository.join/requestJoin/leave` (`session.requests` = outgoing) · `joinLabel` 3-state (Jiunge/Omba/Mwaliko) · `membership {joined,requested,owned,relation}` | POA — **hakuna approval UI ya maombi (incoming)** |
| Roles/perms | `team[]` (Owner/Admin/Editor/Moderator) · `permsFor(role, teamEntry)` · `setTeamPermissions` (Owner-only, **channel pekee**) · `_postingAccess` (community hutumia team) | POA — `getAccess` = channel pekee |
| Groups | `GroupWizard` (hatua 3: info+**Parent Community** · cover · members) → `parentContext {type,spaceId,label,visibility}` · `spacesGroupLinks[spaceId]→groupIds` · `gunduaService.join('group')` → Chat conversation · `GroupLinkRow` | POA — **hakuna Groups tab; hakuna directory kwa spaceId; hakuna featured groups** |
| Events | content `sourceKind==='event'` + `spacesRepository.getEvents` + `EventRow`/`attendEvent` | REUSE |
| Media | activity media kinds + `MediaGallery` + media requests (`getMediaRequest`) — **hakuna Media Library tab** | POA |
| Settings | `CommunitySettings` (kadi 2: Uchapishaji + Media ya Umma) | POA — Control Center inahitaji sehemu nyingi |
| Feature config | Stage 6 `communityConfig` **huhifadhiwi** kwenye `createSpace` (draft pekee) — hakuna reader | **GAP** |
| Reports | `reportItem/listReported` + moderation `setPostStatus` — hakuna workspace ya kuona reports kwa community | POA |
| Notifications | `notificationService` (existing) | REUSE |
| RLS/backend | 041 space_posts RLS (local-only) · hosted schema = spaces/posts zilizopo pekee | ripoti ya schema gaps |
| Tests | smoke 721 · QA 39 · verify-public 81 · hubs 21 · creator 60 · stage1 43 · stages 75 | GREEN |

## 2. Reuse inventory (lazyua — usijenge upya)

1. **Home:** `SpaceHeader`+`StatGrid`+`MiniRow`+`GroupLinkRow`+`EventRow`+`FeedList` preview rows · `spacesService.getSpace/getStats/getEvents`.
2. **Posts:** `FeedList`+`FeedItem` (interactions zote) · `getCommunityPosts`+`setPostStatus` (approval workflow) · `getPublishing` (mode) · `compose` panel · `reportItem`.
3. **Groups:** `GroupWizard` (parentContext tayari) · `gunduaService.join` → Chat · `spacesGroupLinks` · `GroupLinkRow`.
4. **Members:** `MembersBlock` · `identityRepository` profiles · `onOpenProfile`.
5. **Membership:** `join/requestJoin/leave` · `listMyRequests` · Spaces `mine` section · Gundua discovery.
6. **Manage:** `CommunitySettings` (publishing/media) · `setTeamPermissions` (ongeza community support) · `getCommunityPosts` review · `listReported` · team roles.

## 3. Missing capabilities (gap report — si kutengeneza duplicate)

| # | Gap | Uamuzi |
|---|---|---|
| G1 | `communityConfig` haifiki `createSpace` (Stage 2–9 config inapotea) | **Fix:** persist additive kwenye mock + joinPolicy→joinMode (invite). Hosted: hakuna kolamu → **schema proposal, si migration bila idhini** |
| G2 | Feature reader/defaults (Stage 6) | **Fix:** `getCommunityConfig` + safe defaults (zote ON kama Stage 7) |
| G3 | Join-request **approval** UI (incoming) | **Fix:** repo `listJoinRequests/reviewJoinRequest` + Manage ▸ Membership |
| G4 | Groups tab/directory kwa spaceId + featured groups | **Fix:** tab mpya + `featureGroup` (session/space field additive) |
| G5 | Media Library tab | **Fix:** tab kwa media ya space posts (featMedia-gated) |
| G6 | Dynamic feature-based nav | **Fix:** SPACE_TABS → function ya SpacePage kwa community |
| G7 | Community `getAccess` (channel pekee) | **Fix:** ongeza community branch (Owner/Admin kutoka team) — additive, haibadilishi channel |
| G8 | `setTeamPermissions` channel pekee | **Fix:** ruhusu community (Owner-only, utafutaji uleule) |
| G9 | Reports workspace (moderation) | **Fix:** Manage ▸ Moderation (listReported + decisions) |
| G10 | Ownership transfer/recovery · approval engine · audit store · disputes · emergency (Control System M01/M05/M15–19) | **NOT IMPLEMENTED** — backend workflow inahitaji; ripoti kama Phase-2 dependency (hakuna fabrication) |
| G11 | Home feed "Community Updates" global | **Sehemu ya listFeed tayari ina space posts** — privacy gate = `isVisible` (mock frontend) — **documented**: hosted RLS ndio enforcement (041) |
| G12 | Presence/online members · location discovery · join dates | **Haijaungwi mkono na architecture** — huonyeshwi (hakuna fake data) |

## 4. Security notes (kabla ya implementation)

- Frontend visibility si enforcement — kila kitu kipya hutumia service/repository functions zenye role checks kama `setPublishing/setGlobalMedia/setTeamPermissions` (owner-only patterns).
- Private space: `shughuli` pane tayari ina gate (`membership.joined || visibility==='public'`) — Home previews lazima zifuathe MIMI ZILE (hakuna private activity kwenye visitor preview).
- `listFeed`/`getSpaceFeed` = mock frontend filters — hosted RLS = ndio ukaguzi (041 report).
- Hakuna kolamu mpya, hakuna migration, hakuna RLS change katika task hii.

## 5. Implementation sequence (kwa idhini ya mtumiaji — "fanya kamili")

1. **Foundation:** G1+G2 (config persist+reader) · G7+G8 (access/perms kwa community).
2. **Module 01 Home:** `CommunityHome.jsx` + dynamic nav (G6) + header actions + quick actions + featured/announcements/posts/groups/events/activity previews.
3. **Module Posts:** composer gating (publishing mode+formats) · format filters · pending-review strip · details (existing panels).
4. **Module Groups:** `CommunityGroupsTab` (G4) + `create-group` App panel (GroupWizard + initialParent).
5. **Module Members/Membership:** directory search/chips · G3 approval UI · my-communities (existing) document.
6. **Module Manage/Control:** `CommunityManage` sehemu: Dashboard · Membership(G3) · Team&Roles(G8) · Publishing(existing) · Features(G2 set) · Privacy · Moderation(G9) · Transparency · Audit(existing history). **Ownership transfer/approvals/disputes/emergency = Phase 2 (G10).**
7. **Tests:** `verify-community-platform.mjs` (sehemu 5 + roles + features + regressions) + full gates + screenshots + delivery report.

**Baseline:** build ✓ · smoke 721 · QA 39 · public 81 · hubs 21 · creator 60 · stage1 43 · stages 75 (kabla ya task hii).
