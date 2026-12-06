# PASIHAI PUBLIC CHANNEL — AUDIT YA UTENDEKEZAJI ULIOPO (kabla ya Kurasa 1–7)

**Tarehe:** 2026-11-24 · **Hali:** audit IMEKAMILIWA → utekelezaji unafuata

## 1. Kilichokuwepo na kimepigwa (inspected)

| Sehemu | File | Kilichopimwa |
|---|---|---|
| Mlango wa channel | `src/components/spaces/SelectChannelType.jsx` | Public → `SpaceWizard(spaceType=channel, startStep=2)` (hatua8 generic — SI Kurasa 1–7 za brief); Private → `PrivateChannelWizard` |
| Wizard generic | `src/components/spaces/SpaceWizard.jsx` | KIND_OPTIONS (community·channel), cleanHandle, category prefills, review/create |
| **Private wizard (mfumo unaorejelewa)** | `src/components/privateChannel/*` (faili13) | Shell Quick+Advanced, `privateChannelDraft` (storage load/save/validate), `pcOptions` (lists/defaults/validators/effective), `PcUi` (Section/Options/Toggle/Tabs/Status), `Page1Identity` (upload→`spacesService.uploadChannelImage`, handle→`accountService.checkUsernameAvailable` sequence-guarded), `QuickBasic` summary, `Page7Review` (sections+Edit+create→`spacesService.createSpace`), `Page8Created` |
| CSS design system | `src/styles/private-channel.css` (global kwenye `main.jsx`) | `psh-pcw*`: fields/inputs/counters/preview/steps/foot/toggles/revRows — **inatumika moja kwa moja** |
| Handle service | `src/services/accountService.js` | `validateChannelUsername` (3–24, `[a-z0-9._]`, edges) · `normalizeChannelUsername` · `checkUsernameAvailable` (identityRepository users PEKEE — **hajaangi channel handles**) · `searchUsers` |
| Uundaji | `spacesService.createSpace` → `spacesRepository.createSpace` | Huchukua `username` → handle/slug; `privateConfig/profileUrl` kuhifadhiwa **kwa `isPrivateChannel` pekee** (conditional spread) — public config haijahishwa |
| Slug/DB | `supabaseSpacesRepository` (`slug`), `014_spaces.sql` | `spaces.slug TEXT UNIQUE` ✓ (uniqueness ya DB ipo kwenye slug) · `space_members` CHECK `status IN (pending,active,banned,left)` + `role IN (owner,admin,moderator,member)` ✓ (**invitations = pending members — hakuna table mpya**) |
| Notifications | `mock.js notifications` + `activityRepository` | READ-only (list/unread) — **hakuna push method** |
| Discovery/search | `systemRepository` nearby · `gunduaService/search` · Home sections | Filter keys `channels`/`communities` — public channel itaingia kama `channel` (tayari) |
| Scheduling | `spacesService.getWorkspacePosts` statuses (`scheduled` + `scheduledFor`) | Infrastructure ipo kwa workspace; draft page4 inahifadhi tu |
| Engagement config | `spacesService.setChannelEngagement` (reactions/comments/replies/sharing) | IPo kwa channel zilizoundwa |
| Moderation | `contentRepository.reportItem/listReported/hideItem` · `008_blocks.sql` (platform blocks) · `015` reports | IPo; blocking scope = platform table (008) — public channel scope **channel-only** kwa lazima kuhifadhiwa kwenye publicConfig + kuzuia vitendo vya channel |
| RLS | `003_posts` can_see_post · `014/027` spaces RLS · storage buckets `017/018` | Hakuna policy ya `publication_state`/`public_config` bado → **038 inayoandaliwa** |

## 2. Tofauti (gap) na brief

1. **Hakuna Public Channel Pages 1–7** — njia ya sasa = SpaceWizard generic (type/info/cover/avatar/access/settings/review) — si muundo wa brief (Identity·Access·Team·Publishing·Engagement·Safety·Review).
2. **Hakuna `publicConfig`** kwenye draft/creation (private ina `privateConfig` — mfumo unaorejelewa).
3. **Handle uniqueness haichangi channel handles** (users tu) — + repo haikatai duplicate handle.
4. **Hakuna draft persistence** kwa public flow (private ina storage draft).
5. **Hakuna Quick Setup/defaults/skip classification** kwa public.
6. **Invitation infra** = pending space_members/status + notifications (read-only — haja ya push ndogo).
7. **publication_state / draft-invisible / owner-only config update** — SQL haijaandaliwa (038).

## 3. Mpango (reused vs mpya)

- **KUREJESHA:** `PcUi`, `private-channel.css` (psh-pcw), `storage` util, `accountService` handle API, `spacesService.uploadChannelImage/createSpace/getCreateModel`, `space_members` pending (invitations), `notifications` (kupitia push ndogo ya activityRepository), engagement/moderation/report infra, `contentRepository` statuses.
- **MPYA (UI tu — hakuna system mbili):** `src/components/publicChannel/` — draft (storage key tofauti), options/validators kurasa 2–6, Kurasa 1–7 + created, shell Quick/Advanced7-step.
- **HAKUNA:** channel tables mpya, identity system mpya, discovery/search/upload/permission engines mpya, Community/Group workflow, kubadilisha Private Channel.

## 4. Miradi ya backend (kuandaliwa → 038)

- `spaces.public_config JSONB` + `publication_state` (draft/published, default published) · owner-only UPDATE · RLS: wasio-mmiliki hawaoni `draft` · unique index handle (`lower(slug)` tayari unique — thibitisha) · invitation = `space_members(role='admin', status='pending')` (schema ipo).
