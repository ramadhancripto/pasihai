# PASIHAI COMMUNITY CORE — PHASE 0 READ-ONLY ARCHITECTURE AUDIT
## Modules 01 (Community Home & Experience) · 02 (Community Feed & Publishing)

Date: 2026-11-24 · Branch `release/pasihai-ui-ux-20261123` (HEAD `e4aacb9`, no commit)
**Phase 0 status: READ-ONLY — hakuna msimbo uliobadilishwa katika audit hii.** Hii ndiyo ripoti + mpango wa migration uliohitaji kuwasilishwa kabla ya implementation (Part K §1–2).

---

## 0. Method

Inspection (read-only): community creation · identity/profile models · Home & navigation · Feed & publishing · membership & roles · Group association & Group Home · Community Control · permission resolvers · moderation/sensitive-content · media/storage · notifications · search · analytics/audit · Supabase schema (001–038) · RLS policies (31 files) · Edge Functions/API authz · responsive architecture.

---

## OUTPUT 1 — Existing reusable components

| Area | Location | Reuse assessment |
|---|---|---|
| **Community creation** | `SpaceWizard.jsx` (9-section) → `spacesService.createSpace` → `spacesRepository.createSpace` (type `community\|channel`) | **Reuse as-is.** Draft ya jumuiya (purpose/rules/visibility/joinMode/team) tayari ina kila kitu cha identity. |
| **Authoritative Community identity** | Mock: `compose()`/`spacesMeta`+`session.created` · Live: `spaces` table (014) + `card()` mapper | **ONE identity record exists — si lazima pili.** |
| **Community Home** | `SpacePage.jsx` (349 ln) — `SPACE_TABS` (Muhtasari · Shughuli · Watu · Matukio · Rasilimali · Kuhusu) · `overview` (lead, rulesPreview, nextEvent, featuredResource, latest) · join/request · `SpaceHeader`/`SpaceTabs`/`MembersBlock`/`ResourceRow` (`SpacesBits.jsx`) | **Foundation ya Module 01** — layout + tabs zipo; hazina config/registry/versions. |
| **Feed & publishing** | `feedService.createPost` · `ComposerPanel` (kinds: text/photo/video/reel/poll/announcement/event…, rights A/B/C, utambulisho, draft+ratiba) · mock `spacePosts` (status published/pending/rejected/draft/scheduled) · `getCommunityPosts`+`reviewSpacePost` (Kaguzi) · `WorkspacePosts` manager | **Reuse — composer MOJA, status workflow ipo mock-side.** |
| **Live content foundation** | `posts` (003: kind IN text,image,video,audio,poll,announcement,reel,product,event,liveActivity · visibility public/followers/private · counters + triggers) · `space_posts` join (014) · `comments` (009: `parent_id` replies) · `poll_options`/`poll_votes` (010) · `reactions` (004) · `shares` (011) · `bookmarks` (005) · `hidden_items` (006) · `reports` (015) · `notifications` (013) · idempotency columns+unique indexes (016) | **Hii NDIYO content foundation ya Module 02 — lazima itumike, si kujenga nyingine.** |
| **Membership** | Live: `space_members` (role `owner\|admin\|moderator\|member`, status `pending\|active\|banned\|left`) + RLS join/admin/leave (014) · Mock: `team` + `session.requests` + `joinedState()` | **ONE membership system — status zinakidhi member-experience states (pending/banned≈suspended).** |
| **Permissions** | `spacesService.permsFor` (Owner=all · Admin=record/`ADMIN_DEFAULT` · staff=view) + `session.perms` delegation + `setTeamPermissions` (Owner→Admin) · `contentRepository.getPublishing` (all/approval/admins) + `getPostingRights` · RLS: `spaces/space_members/space_posts` policies + `can_see_post()` + `is_blocked_by()` · Group roles (034) | **Distributed resolvers exist — extend, do not replace (spec §5.9).** |
| **Moderation** | Live `reports` (target_type post/comment/profile/message · status pending→reviewed→resolved/dismissed) · Mock `reportItem/listReported` · `reviewSpacePost` (approve/reject) · `hideItem/listHidden` (006) · workspace nav `view:moderation` | **Reuse + extend — hakuna sensitive-content engine (hakuna cha kurekebisha).** |
| **Media/storage** | `postMedia.js` (bucket `pasihai-post-media`, 50MB, type validation, signed URL TTL 1h) · `statusMedia.js` · `cloudinary.js` (absent `.env` → honest error) · storage RLS (017/018) · Cloudinary cols (024/025) | **Reuse — Module 02 media attachments.** |
| **Notifications** | `notifications` table (013) · `activityRepository.pushNotification` · `notificationService` (list/countUnread — read-side, 37 ln) | **Reuse; kuunganisha events→notifications = kazi ya Phase 5.** |
| **Search** | `gunduaService.search` (entity discovery: watu/vikundi/channels/live) · chat/account search | **Reuse infrastructure pattern; hakuna content-index ya feed bado.** |
| **Idempotency** | 016: `idempotency_key` + unique partial indexes on posts/comments/reactions/bookmarks | **Tayari kwa publishing/voting duplicate prevention (spec §30).** |
| **Reliability** | `outboxManager` · `syncEngine` · `offlineActions` · `contentCache` util | **Reuse kwa retry/duplicate-request protection.** |
| **Design/responsive** | tokens (`#18A982`, Inter, light/white) · `spaces.css` (N11 tokens-only) · `feed-responsive.css` · `visual-v7-mobile.css` | **Reuse — hakuna redesign.** |

---

## OUTPUT 2 — Existing partially implemented capabilities

1. **Community Home**: fixed tabs + computed overview — **hakuna** section registry, ordering, owner config, draft/preview/publish, version history, member-variant experiences (visitor/pending/new/suspended) — relation label tu (`membership.relation`).
2. **Featured content**: `featuredResource = resources.items[0]` (automatic, si selectable) — hakuna featured ordering/start/expiry/revalidation.
3. **Posting approval**: modes A/B/C (`publishing[spaceId]`) + Kaguzi review (mock) — **hakuna** per-content-type/per-topic/per-role policy; **live `posts` HANA status column** → approval workflow ni mock-side tu.
4. **Permissions**: `setTeamPermissions` delegation ipo kwa channel workspace; Community (`canManage = owned`) inatumia umiliki tu — **hakuna action-level delegation** ya Home (`community.home.*`).
5. **Moderation**: reports + approve/reject — **hakuna** outcomes (ALLOW/RESTRICTED/QUARANTINED/…), escalation, appeal, quarantine/restore workflow, audit history; workspace Moderation section = placeholder.
6. **Notifications**: table + in-memory push — **hakuna** event wiring (comment/mention/approval → notification) wala preference/mute handling.
7. **Search**: entity discovery tu — **hakuna** feed-content search, suggestions, snippets, au authz-scoped indexing.
8. **Polls**: options+votes+counts — **hakuna** start/end, eligibility, anonymity, results-visibility, vote-modification policy columns.
9. **Comments**: replies (parent_id) — **hakuna** pin/lock/sort/nesting-depth enforcement, edit/retention policy fields.
10. **Group association**: `relatedGroups` ids + `GroupWizard.parentContext` `{type:'community', spaceId, label, visibility}` (chat-only groups) — **hali sahihi ya uungaji** (hakuna urithi wa group membership — spec §43.7–9 tayari inafuata).
11. **Analytics**: `getStats`-style derived counters (posts/reactions/comments/shares) — **hakuna** audit log table, feed insights, moderation workload metrics.
12. **Home config persistence**: hakuna hata moja ya `community_home_*` structures (mock wala live).

---

## OUTPUT 3 — Missing capabilities (Module 01 & 02)

**Module 01 (yote mapya):** Section Registry · Home layout templates · owner customization engine (enable/reorder/titles/display modes/limits) · featured-content manager (select/validate/order/start-expiry/remove) · member-experience variants (visitor/pending/new/owner/admin/moderator/suspended) · draft→validate→preview→publish→version→restore workflow + optimistic concurrency · `community.home.*` permission integration · capability detection kwa optional modules (Events/Projects/Resources) · access-aware navigation config.

**Module 02 (mapya au/extensions):**
- Content types: **Discussion** (topic/lock), **Question** (+accepted answer), **Milestone**, **Project Update**, **Resource Post** (reference) — haipo kwenye `posts.kind` CHECK.
- Content lifecycle columns: `status` (draft/processing/pending_review/pending_approval/published/restricted/locked/archived/rejected/removed), `moderation_status`, `scheduled_at`, `expires_at`, `audience_policy`, `pinned` — **posts table HAZINA**.
- **Revision history** (table), **topics/tags** (tables + content mapping), **community audience** (membership-aware access resolver — `can_see_post` SI community-aware).
- Feed views (Latest/Relevant/Announcements/Following/Saved/My Activity) — saved/bookmarks + main feed zipo; Relevant/Announcements-view, cursor pagination, pinned ordering = hapana.
- Feed search, feed analytics (permission-gated), notifications events, sensitive-content classification, moderation outcome workflows, appeal, audit records.
- **Server-side authorization layer**: hakuna Edge Functions, hakuna server actions — authz ya sasa = **RLS tu** (client repositories). Atomic publish/restore → **PostgREST RPC** (migration function) ndio njia pekee bila functions/.
- Rate limiting, cache invalidation after permission change (contentCache exists bila authz invalidation).

---

## OUTPUT 4 — Existing database structures (inventory)

**Live schema (001–038, 38 faili — 021 haipo):**
`profiles` · `follows` (profiles→profiles) · `posts` (+`can_see_post()`, counters triggers, idempotency_key) · `reactions` · `bookmarks` · `hidden_items` · `friendships` · `blocks` (+`is_blocked_by()`) · `comments` (parent_id) · `poll_options` · `poll_votes` · `shares` · `chat` (conversations/messages/participants + RLS repairs 023/026–031) · `notifications` · **`spaces` (community|channel) · `space_members` (role/status) · `space_posts` (JOIN: space_id+post_id)** · `live_sessions` · `statuses` (stories + scheduled_at) · `reports` · idempotency keys · storage buckets+RLS (`pasihai-post-media`, status media) · `group_settings/roles` (033/034 — chat groups) · contacts/phone identity · cloudinary cols.

**RLS (31 policy files):** `spaces_select_visible/insert_auth/update_admin/delete_owner` · `space_members_select_visible/insert_join/update_admin/delete_leave` · `space_posts_select_visible/insert_member/delete_author_or_admin` · `posts_select_visible/insert_own/update_own` (+`can_see_post`) · comments/polls/reactions/shares RLS · chat participants · statuses · live_sessions · storage policies. **Hakuna Edge Functions** (`supabase/functions` haipo) · hakuna server actions.

**Mock layer (session):** `spacesMeta` + `session.created` · `spacePosts` (status workflow) · `contentRepository` (publishing modes, identityModes, report/hide, saved/likes/comments) · `session.perms` delegation · `spacesMembers`/`requests`/`joined` · `relatedGroups` + `spacesGroupLinks`.

---

## OUTPUT 5 — Potential schema conflicts

1. **`community_feed_content` (proposal) INAGONGANA na `posts` + `space_posts`** → LAZIMA tutumie hiyo; `space_posts` = join pekee. *Resolver: additive columns kwenye `posts` + RLS extension — si table mpya.*
2. **`posts.kind` CHECK haifungi Discussion/Question/Milestone/Resource/Project** → CHECK update inahitajika (additive migration, faili+mpango tu).
3. **`posts` haina status/moderation/scheduled/expires/audience/pinned columns** → conflict na lifecycle §22 na approval §26 (live). `scheduled_at` ipo kwenye `statuses` (stories) tu — jina linaweza kugongana kiakili; tutatumia `published_at/scheduled_at` kwenye posts kwa jina wazi.
4. **`community_feed_comments` = `comments`** (tayari parent_id) — proposals table ni duplicate; missing: status/pin/lock columns tu.
5. **`community_feed_polls*` ≈ `poll_options`/`poll_votes`** — duplicate; missing policy columns (starts/ends/eligibility/anonymity/results) tu.
6. **`community_feed_reactions` = `reactions`** — duplicate; reuse.
7. **`space_members.status` (pending/active/banned/left)** tayari = member-experience states — **usiunde membership mpya**.
8. **`can_see_post()` si community-aware** — join RLS `space_posts_select_visible` hairekebishi `can_see_post` (existence ya post_id kwa public space inaweza kuonyesha join row hata kwa post ya private) — **gap la usalama la kurekebisha** (si kujenga mfumo mpya).
9. **`space_posts_insert_member` HAIHAKIKISHI umiliki wa post** — member yeyote active anaweza kuunganisha post id yeyote (aliyoandika mtu mwingine) kwenye jamii — **RLS gap** (WITH CHECK haiongezi `author_id = auth.uid()`). Ripoti hii; suluhisho = additive policy update.
10. **037/038 bado hazijatekelezwa** (type CHECK bado ina `'hub'`; hakuna `publication_state`) — dependency ya public channel, si ya Community Core lakini inapaswa kutajwa kwenye mpango.
11. Mock `spacePosts` vs live `posts+space_posts` = **miundo miwili ya data** — hatari kubwa ya "two feed engines"; resolver = **service layer moja** (content service) inayofanya mapumziko kwa mbili kama Creator Studio ilivyofanya.

---

## OUTPUT 6 — Duplicate functionality risks (SITA ZA KUZUIWA)

| Risk | Kilichopo | Uamuzi |
|---|---|---|
| Feed engine ya pili | `feedService` + `spacePosts` + live `posts` | **ONE content service** — extend `feedService`/`contentRepository`, convert mock↔live adapters; si feed mpya. |
| Permission resolver mpya | `permsFor` + `session.perms` + publishing modes + RLS fns + group roles | **Extend catalogue** — weka `community.*` identifiers kama aliases/keys juu ya `permsFor`/`space_members.role`; **hakuna resolver mpya**. |
| Membership mpya | `space_members` + mock team/requests | Reuse; hakuna `community_members` table. |
| Moderation engine mpya | `reports` + review + hide + workspace moderation | Extend reports workflow + outcomes; **hakuna sensitive-engine mpya** (hakuna kilichopo — kuanzisha kwa hatua, si "second engine"). |
| Notification/search/media systems mpya | notifications table+service · gundua search · postMedia/storage | **Wire tu** — hakuna SDK mpya. |
| Group engine / Group membership inheritance | chat-only groups + `parentContext` | **WEKA hivyo** — Community→Group = reference tu (spec §43.7–9). Hakuna Group membership kutoka Community. |
| Home config records mpya kwa kila Community | hakuna | `community_home_*` = config MOJA kwa community (si identity/membership records). |

---

## OUTPUT 7 — Required additive migrations (FILE + PLAN — HAIJATEKELEZWA)

> Kwa kanuni isiyo ya kuapply bila idhini: faili zote hapa ni **mpango tu** (kama 037/038). Hakuna SQL iliyofungua DB.

**`039_community_home.sql` (mpango):**
- `community_home_configurations(id, community_id UNIQUE, configuration_version, layout_template, configuration_json, status draft|published, created_by, published_by, published_at, created_at, updated_at, UNIQUE(community_id, configuration_version))`
- `community_home_sections(id, community_id, section_key, module_key, enabled, position, configuration_json, visibility_policy, UNIQUE(community_id, section_key))`
- `community_home_featured_items(id, community_id, content_type, content_id, position, starts_at, expires_at, created_by, UNIQUE(community_id, content_type, content_id))`
- `community_home_versions(id, community_id, version_number, snapshot JSONB, created_by, created_at, restored_from_version)`
- RLS: SELECT kwa members (visibility rules), INSERT/UPDATE/DELETE kwa owner + admin mwenye delegation (RPC `publish_community_home()` ndio atomic update + version insert — **PostgREST RPC**, hakuna Edge Function).
- Indexes: `(community_id, status)`, `(community_id, position)`.

**`040_community_feed_extensions.sql` (mpango):**
- `ALTER TABLE posts ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft','processing','pending_review','pending_approval','published','restricted','locked','archived','rejected','removed')), moderation_status TEXT DEFAULT 'allow', scheduled_at, expires_at, audience_policy TEXT DEFAULT 'members', pinned BOOLEAN DEFAULT false, published_at;`
- `ALTER TABLE posts ALTER COLUMN kind TYPE TEXT` + **kind CHECK update** (ongeza `discussion`,`question`,`milestone`,`resource`,`projectUpdate`) — au CHECK mpya idempotent.
- `CREATE TABLE topics(id, community_id, name, description, status, featured, created_by, …UNIQUE(community_id,name))` + `content_topics(post_id, topic_id)`.
- `ALTER TABLE comments ADD COLUMN status, pinned BOOLEAN, edited_at;`
- Poll policy columns: `poll_options`/`posts` + `starts_at, ends_at, voting_policy, results_policy, anonymous BOOLEAN`.
- `can_see_space_post()` mpya: join visibility + `can_see_post` + community membership/audience — **suluhisho la conflict #8**; policy update ya `space_posts_select_visible` na `space_posts_insert_member` (author check — conflict #9).
- Indexes: `posts(status, published_at DESC)` partial kwa space_posts join; topics.
- Rollback notes kila block; **hakuna DROP**.

**Mock-layer additive (code, si SQL):** `session.homeConfigs/homeVersions` · topics store · lifecycle statuses kwenye `spacePosts` (tayari partially) — kama mpango wa C1–C4 ulivyofanya.

---

## OUTPUT 8 — Integration dependencies

1. **Permission catalogue mapping** (proposal — hakuna kubadilisha kilichopo):

| Conceptual (spec) | Exists today | Kitendo |
|---|---|---|
| `community.home.view` | `getSpace` public/member read | alias ya sasa |
| `community.home.customize/manage_*/preview/publish/restore` | `canManage(owned)` + `session.perms` delegation | **extend `permsFor` + `setTeamPermissions` keys** (`home:*`) |
| `community.feed.view` | `space_posts`/feed read | alias |
| `community.feed.create_post/poll/discussion/…` | `getPostingRights` + publishing modes | **extend** — per-kind map juu ya modes zilizopo |
| `community.feed.edit_own/others, delete_own, moderate, approve, reject, pin, lock` | `manage:posts`, `reviewSpacePost`, `deleteWorkspacePost` | **extend catalogue** |
| `community.feed.manage_topics/manage_visibility/view_analytics` | hakuna | new keys kwenye `permsFor` (Owner default; Admin delegated) |

2. **Authz model**: RLS pekee (hakuna functions/edge) → **kila kitu kipya kinapaswa kuwa RPC ya DB + RLS** (atomic publish/restore/vote uniqueness transactions).
3. **Media**: Cloudinary absent (`.env` hakuna) → live signed-URL path haijajaribiwa; mock = honest error (imepokelewa kama status quo).
4. **Search content index**: hakuna → dependency kwa §23 ( Phase 4/6; document, si fabricate).
5. **Event tracking/analytics**: hakuna (ripoti ya C4) → feed analytics = derived counters tu hadi dependency itatimizwa.
6. **Notifications wiring**: `pushNotification` + table — Phase 5 (preferences/mute = `notifications` schema iponyesheni? — pia document).
7. **Product decisions (Part G) HAIJATHIBITISHWA** — §37 default ordering, §38 approval default, §39 member creation policy, §40 topics: **weka configurable**, SI assume.
8. **Pending by standing rule**: 037, 038 (file+plan) + commit/push/deploy authorization.

---

## OUTPUT 9 — Implementation sequence (Phase 1–7 kwa Moduli1–2 + verify gates)

| Phase | Kazi | Gate (kwa kanuni ya per-stage verify) |
|---|---|---|
| **Phase 1 — Shared foundations** | `community.*`/`feed.*` catalogue mappings juu ya `permsFor`+`getPostingRights` · **content service moja** (mock↔live adapter: `spacePosts`↔`posts+space_posts`) · content type registry (kinds) · lifecycle/status validation · config validator (schema ya `configuration_json`) | build + smoke (existing721+) + QA39 + verify-public81 + verify-hubs21 (regression BILA kupungua) |
| **Phase 2 — Module 01** | Universal Home foundation (SpacePage + capability detection) · Header/identity (existing identity tu) · nav config (SPACE_TABS + optional destinations, access-aware) · **Section Registry** (welcome/announcements/feed-preview/featured-groups/events/resources/stats/quick-links) · owner customization (enable/reorder/titles/modes/limits — session+RPC) · featured manager (validate belongs+visibility+expiry) · member experiences (visitor/pending/new/member/owner/admin/moderator/suspended kutoka `space_members.status`+relation) · draft/preview/publish/version/restore (RPC atomic + optimistic version) · mobile/desktop | verify-community-home.mjs (mpya) + shots + PIL + regression gates |
| **Phase 3 — Module 02 core** | Lifecycle columns (mock +040 file) · General post/announcement/discussion + composer extension (type selector, progressive disclosure, Swahili/English unicode, no HTML render) · drafts · media integration (postMedia) · basic feed retrieval (Latest + cursor) | verify-community-feed.mjs + gates |
| **Phase 4 — Interaction** | Comments/replies (depth cap, inherit parent access) · reactions (duplicate prevention +016) · polls (eligibility server-side, unique vote txn) · topics · saved · feed search (gundua pattern + authz recheck) | tests: duplicate prevention, cross-community isolation, nesting |
| **Phase 5 — Safety & governance** | Moderation workflows (reports → outcomes ALLOW…REMOVED + escalation/appeal/audit) · sensitive-content (classification hook; keyword-only HAITOSHI) · approval policies (configurable per type/role/topic/risk) · audience enforcement (`can_see_space_post` RPC) · notifications events + privacy · audit records | security tests: RLS negative tests (member vs admin vs outsider), notification privacy |
| **Phase 6 — Optimization & QA** | cursor pagination · indexes (040) · media perf · accessibility · analytics (derived) · caching + invalidation on permission change · rate limiting (RPC counters/outbox) · regression + security + mobile/desktop | full gate suite + new verify scripts |
| **Phase 7 — Final verification** | Ripoti za Moduli01/02 · test results · migration report (039/040 kwa idhini) · RLS verification · security findings · screenshots · limitations · acceptance checklist (§41–43) | **Definition of Done (Part J) checklist** |

**Cross-module integration tests (§43) zimepangwa kama sehemu ya Phase 2/5 gates** (announcement→home, restricted post stays restricted, home config cannot grant feed perms, group independence ×3, same community context, notification/search privacy, cache invalidation).

---

## Security assessment (read-only findings)

1. **`space_posts_insert_member` haiongezi author check** → member aweza kuunganisha post ya mtu mwingine kwenye jamii (conflict #9). → policy update kwenye 040 (mpango).
2. **`space_posts_select_visible` haiongezi `can_see_post`** → existence leak ya post_id kwa public/listed spaces (conflict #8). → `can_see_space_post()` RPC + policy update (mpango).
3. **`can_see_post` si community-aware** → hakuna community-audience access resolver bado (§19) — lazima iongezwe kabla ya audience policies.
4. **Hakuna server-side authz nje ya RLS** (hakuna functions) → kila operation mpya lazima iwe RPC/RLS; UI visibility = SI security boundary (tayari imedhihirika: nav perm vs destination enforcement — moduli lazima zilinde kila destination).
5. **Notifications**: hakuna preview-privacy enforcement bado (§31) — Phase 5.
6. **Rate limiting/abuse**: hakuna (§33) — Phase 6.
7. **Existing working functionality inalindwa**: hakuna DROP; 037/038 ni file+plan; RLS zilizopo HAZIBADILISHWI bila idhini; regression gates (721/39/81/21) zinabaki gate kila phase.

## Implementation risk report

| Risk | Kiasi | Kupunguza |
|---|---|---|
| Mock vs live data duality (miundo miwili ya feed) | HIGH | Content service adapter (Phase 1) — hatari ya "two engines" ndiyo kubwa; kipengele cha kwanza cha Phase 1. |
| `posts.kind` CHECK + lifecycle columns (live migration) | MEDIUM | Additive idempotent migration; file+plan; hakuna apply bila idhini. |
| Product decisions (Part G) bila uthibitisho | MEDIUM | Configurable defaults; SI hardcode; bofya Product Owner kabla ya production. |
| Home config concurrency | MEDIUM | Optimistic `configuration_version` + RPC atomic publish. |
| Search/analytics/event dependencies (hazipo) | MEDIUM | Documented dependencies; si data iliyobuniwa (kama C4). |
| Scope width (Moduli2 kwa phases7) | HIGH | Phase gates + regression suite kila hatua; additive tu. |
| Edge functions absence | LOW | PostgREST RPC pattern (imepigwa mfano na `can_see_post`/triggers). |

---

## Gate status kabla ya Phase 1 (baseline lazima ibaki GREEN kila phase)

build ✓ · smoke **721/721** · QA **39/39** · verify-public **81/81** · verify-hubs **21/21** · verify-creator-studio **60/60**.

## Approval gate

Kwa Part K §1–2: **audit + migration plan yamewasilishwa; implementation haijaanza.** Inasubiri idhini yako ya kuanza **Phase 1 (Shared Foundations)** — na, kama ilivyo kanuni, SQL (039/040) itabaki faili+mpango hadi uthibitisho wa kuexecute utakapotolewa.
