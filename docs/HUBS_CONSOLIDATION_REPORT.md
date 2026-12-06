# PASIHAI — Ripoti ya Ushirikiano wa Hubs → Jumuiya (Social Space kuu)

**Tarehe:** 2026-11-24 · **Hali:** KAMILI (hatua A–F) · **SQL:** imeandaliwa, **haijatekelezwa**
**Milango (gates):** build ✓ · smoke **671/671** · QA **39/39** · Playwright verify-hubs **21/21** · PIL ws27–ws33 ✓

---

## 1. Muhtasari wa maamuzi

- **Hubs imeondolewa kama bidhaa** (nav · landing · discovery · uundaji · usimamizi · routes · components · services · vocabulary). Hakuna njia za kifo wala `type:'hub'` kwenye data layer.
- **Jumuiya (Communities) = Social Space kuu pekee** — aina mbili tu za nafasi: `['community','channel']` (Channels zinabaki — HAZIJAMERGEWA).
- **Vikundi = Chat pekee** (hakuna feed/publication/membership ya pili); vinaweza kuchukua **parent Community** kwa urithi wa ufikivu; jumuiya si umma → kikundi **lazima kiwe siri** (kadi ya Public inafungwa).
- **Hakuna mifumo mipya ya usalama**: RLS iliyopo inabaki; maamuzi yote ya kiolesura hupimwa tena kwenye service/repository (`_postingAccess`, `membership.owned`, `getAccess`).

## 2. Kiliondolewa (Removed)

| Kundi | Kilichondolewa |
|---|---|
| Data (mock) | Records11 za `type:'hub'` → `community` (id · members · links zimehifadhiwa); `parentContext.type:'hub'`; sababu za gundua; copy za bidhaa ("Hub tangu…", "Hub ya familia", relationship `'Hub'`, subtitle `'Hub'`) |
| Repos/Service | `SPACE_TYPES` hub · `getHubs()` · `byKind('hub')` · `counts.hubs` · search `hubs` · `joined.hub` · `getCreateModel` aina3 →2 · tab `'Hubs & Jumuiya'` → `'Jumuiya'` · mine hint · nearby key `hubs` → `communities` · filterSchema mode `hubs` |
| UI | Spaces: kadi3 → **2** (Jumuiya · Channels) · `familyLabel` fallback · SpaceCard variant · SpaceWizard/SpaceWizard KIND hub · SpacePanels TYPE_ICON · ui badge · App create title · Chat parentContext · StyleGuide type list · FeedItem `isHub` |
| Gundua | chips11 → **10** (bila Hubs) · dashboard sehemu8 → **7** · `getHubs` · kategoria `hubs` · Public Hubs section · search/counts/sections · icon-map `hub` keys · safu "usimamizi wa Community, Hub…" |
| Copy (kurasa zote) | "Hubs & Jumuiya" tab · "Hubs M na Jumuiya" · "Hubs za Kugundua" · "Public Hubs" · PlaceholderPage/comm · comments za bidhaa |

**Hakuna:** nav mpya · route mpya · duplicate publication/membership/media/chat systems · bucket/RLS drop.

## 3. Kilichorekebishwa kwa Jumuiya (kina cha Social Space kuu)

- **Uundaji = sehemu 9 + Quick Setup** (`getCreateModel.steps`: type · name · about · category · place · access · people · options · look). SpaceWizard: toggle **Quick Setup (msingi)** vs **Hatua 9 (kina)** — Quick = aina+maelezo+ufikivu → Review; kina = sehemu9 zote + chaguzi (Hati A/B/C · media ya umma) + review summary. Panel ya Home/Spaces (SpacePanels) pia imejengwa kwa mfumo uleule.
- **Uchapishaji wa wanachama — Hati A/B/C** (Owner): `contentRepository.publishing[spaceId]` + `spacesService.getPublishing/setPublishing/getPostingRights/reviewSpacePost`. Composer (`ComposerPanel`) inapima haki: blocked (C) → kitufe kinazuiwa + onyo; B → onyo "kitalinganiwa na wenyeji" + `status:'pending'` + toast maalum. **Hakuna kuonekana kwenye mkondo wa umma kabla ya kubali** (feedService.listFeed huchuja pending/rejected). Kaguzi: **CommunitySettings → "Kaguzi ya Machapisho"** (Kubali/Kataa) + WorkspacePosts (`canReview`, status `Inasubiri kaguzi/Imekataliwa`).
- **Media ya umma (Global Media)** — switch ya mmiliki (`getGlobalMedia/setGlobalMedia`, msingi **IMEZWA**); nafasi si umma → **Ombi la kusambaza** (`requestMediaDistribution` — pending state, hakuna auto-distribution; nafasi ya umma = `already-public`).
- **Usimamizi wa Jumuiya**: tab mpya **Mipangilio** (SpacePage, `canManage && type==='community'`) → CommunitySettings (Hati A/B/C · Media ya umma · Usalama/RLS note). Channel workspace shell inabaki kama ilivyo.
- **Wanachama/Hatu**: nafasi zilizoundwa zina `team:[{userId:'me',role:'Owner'}]`; `_postingAccess` (community) = Owner/Member/Guest kwa `team`/`membership` — **si** `getAccess` ya channel pekee (ilikuwa inarudisha `denied` kwa jamii — imebetiwa).
- **Vikundi + parent**: GroupWizard → uchaguo "Parent Community (optional)" (nafasi zilizoorodheshwa/umma); `parentContext:{type,label,spaceId,visibility}` → `chatService.createGroup` (mfumo mmoja wa Chat uliopo); **urithi**: parent si `public` → `privacy` lazima `private` + kadi ya Public `disabled` + onyo la urithi. ChatPanels tayari inaonyesha `Kikundi · label`.
- **Kategoria prefilled** (bug ya `first.id` kwenye strings → `categoryOk` ilikuwa daima false) — imerekebishwa.

## 4. Data migration (mock) na SQL

- **Mock (imefanyika):**11 records hub → community (id/handle/members/links preserving); `spacesMine.communities = ['darTechHub','tzCreators']` + owned list (sportsHub n.k. sasa communities); `gunduaPrivateEntities` reason "Jumuiya ya kibinafsi".
- **SQL (kuandaliwa — HAIJATEKELEZWA):** `supabase/migrations/037_remove_hubs.sql`
  1. Backup: `backups.spaces_type_hub_20261125`, `backups.profiles_entity_hub_20261125`
  2. `UPDATE spaces.type/profiles.entity_type: hub → community` (data inabaki)
  3. Relax CHECK: `spaces_type_check` → `('community','channel')`; `profiles_entity_type_check` → bila `'hub'`
  4. Rollback notes + verification queries
  Pia: CHECK lists za fresh-install zimehaririwa kwenye `001_profiles.sql`, `014_spaces.sql`, `PASIHAI_FULL_MIGRATION.sql` (4 mahali pekee — hakuna PG enum, hakuna DROP).
  **Hakuna bucket/RLS iliyoharibiwa** — hakuna hub-specific policies/buckets (audit ilithibitisha).

## 5. RLS / Usalama (honest)

- **Hakuna DB moja kwa moja kwenye sandbox** — `037` ni faili la mpango; HAIJATEKELEZWA. Supabase app iko connected kwenye Arena lakini hatua ya kuendesha SQL inahitaji idhini ya wazi (na backup ya DB).
- RLS ya `spaces`/`space_members` **haitegemei** `type='hub'` → hakuna policy mpya inayohitajika; kiolesura hupima haki kupitia `_postingAccess`/`getSpace` kabla ya maamuzi (hakuna "trust UI").
- Mfumo wa chenji: moja kwa moja session (mock) — kwa Supabase, `publishing`/`globalMedia` zitahitaji safu/jedwali (mpango: `spaces.member_publishing TEXT CHECK(...)` + `spaces.global_media BOOLEAN` — ongeza kwenye 038 ikiwa DB itaunganishwa).

## 6. Routes / shared services

- **Hakuna route mpya**: Spaces (5 nav routes) inabaki; Jumuiya = sehemu ndani ya Spaces (`open` state) kama ilivyokuwa.
- **Shared services zilizorekebishwa, hazipya:** `spacesService` (publishing/media/access/`listSpaces` delegation), `contentRepository` (publishing/globalMedia/setPostStatus/session), `feedService` (feed filter), `chatService.createGroup` (parentContext ilikuwepo), `gunduaService`/`gunduaRepository` (sections/search/counts).
- **Hakuna duplications:** publication = contentRepository/feedService; membership = spacesRepository/identity; chat = chatRepository pekee; gundua = discovery pekee.

## 7. Tests & Milango

| Gate | Matokeo |
|---|---|
| `npm run build` | ✓ |
| `npm run smoke` | **671/671** (N19 mpya: Hati3 · rights · pending→feed exclusion → review → denied · global media default/owner/request/already-public · parentContext · sehemu9) |
| `node scripts/ui-reel-comments-check.mjs` | **39/39** |
| `node scripts/verify-hubs.mjs` | **21/21** (landing kadi2+Hubs=0 · Mipangilio tab+Hati+media+kaguzi+mode B toast · Quick Setup default + dots9 + chaguzi step · GroupWizard parent+urithi lock · Gundua chips10+Hubs0 · hakuna console errors) |
| PIL (PIL/ASCII tu) | ws27–ws33 non-blank (heights 900–4673, variance ipo) |

**Regression zilizorejea:** Channels/Friends/Chat/Business/Live (smoke N-blocks + QA); mobile/desktop viewport kwenye verify (1280×900).

## 8. Picha (docs/shots/private-workspace-20261125/)

`ws27-spaces-landing` · `ws28-mipangilio-publishing` · `ws29-publishing-mode-b` · `ws30-create-quick` · `ws31-create-options` · `ws32-group-parent-inherit` · `ws33-gundua-no-hubs`

## 9. Vikomo (Limitations)

1. **SQL haijatekelezwa** — 037 inasubiri idhini + backup; hali halisi ya DB RLS haijathibitishwa live.
2. **Supabase implementations** (`supabase*Repository.js`) hazijapata `publishing`/`globalMedia` columns — mock/session pekee; hazitaonekana kupitia Supabase model hadi 038 itakapotekelezwa.
3. **Hati kwa mwanachama halisi** (si mmiliki) hazijaririwa kwenye Playwright (mwonyeshaji = mmiliki; logic ya member imethibitishwa kwenye smoke kwa `getPostingRights` + denied review).
4. `SpacePanels.CreateSpacePanel` inabaki kwenye faili (guard ya smoke inaitaja) — surface inayotumika kwa undaji ni SpaceWizard; panel ni nyongeza ya hiari ya sheet.
5. Gundua media section inatumia feed iliyopo — `globalMedia` **haijapewa** automatic feed ya umma (kwa makusudi: hakuna auto-distribution).
6. Cover/avatar za Jumuiya ni rangi za PASIHAI (hakuna upload mpya hapa).
