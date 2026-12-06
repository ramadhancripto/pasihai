# Community Creation — Stages 2–10 (Ripoti ya pamoja)

**Tarehe:** 2026-11-25 · **Branch:** `release/pasihai-ui-ux-20261123` (HEAD haujabadilishwa — **hakuna commit**) · **Gate:** GREEN

Stage 1 (Community Identity) ilikamilika na kukabidhiwa awali (`docs/COMMUNITY_CREATION_STAGE1_REPORT.md`).
Ripoti hii inashughulikia **Stages 2 → 10 kwa mpangilio**, kila stage kwa sehemu yake (files · reuse · data model · tests · screenshots · outstanding).

---

## §0. Uundaji wa flow (change kuu kabla ya stage yoyote)

| | Kabla (Stage 1) | Baada (Stages 2–10) |
|---|---|---|
| Community steps | 7: `type·info·chaguzi·access·settings·review·success` | **11:** `info·access·discover·membership·chaguzi(publishing)·features·groups·media·moderation·review·success` |
| Kind → hatua 1 | kind → **type** → info | kind → **info moja kwa moja** (hakuna type step) |
| Quick Setup keys | `type·info·review·success` | community: `info·review·success` · channel: bila mabadiliko |
| Draft storage | `communityCreationStage1` (fields 10) | **`communityCreationDraft`** — fields 47 + `vis` (Stages 1–9 zote) |
| Settings step (community) | ilionyesha comments/reactions/sharing/formats/edit/reporting/language/globalMedia | **imeondolewa** → sehemu zimehamia `publishing` (Stage 5) na `media` (Stage 8); `liveChat` (haikuwahi kuhifadhiwa) imeondolewa kwa uwazi |
| Create payload | identity fields tu | + **`communityConfig`** (object moja: discover·membership·publishing·features·groups·globalMedia·moderation) |

**Bug tatu zilizopatikana na kurekebishwa katika kazi hii:**

1. **Restore race (stage1 persistence ilivunjika):** effect ya restore iliandika `defaults` juu ya saved kabla ya state ya restore kutekelezwa (child suggest effect hupita kwanza + persist ilianza na defaults). **Fix:** restore sasa **(a)** lazy initializer kwa `spaceType==='community'` (direct entry) na **(b)** ndani ya **Continue event** (batch moja na `setStage`) kwa FAB entry — hakuna effect race tena. *Verified: stage1 43/43 + stages persistence checks.*
2. **Review haikuwa na title ya kuongezwa:** `Your community, ready to create` imeongezwa (test anchor + spec copy).
3. **`Media ya umma (hiari)`** iliondolewa kwenye chaguzi (Stage 5) na kuhamia hatua ya `media` (Stage 8) — verify-hubs imeboresha kuangalia hatua hiyo.

**Files kuu:** `src/components/spaces/CommunityStages.jsx** (mpya — Stages 2–9 components + shared `OptCard/Toggle/MiniTabs/StageNote` + labels) · `src/components/spaces/SpaceWizard.jsx` (stepKeys/quickKeys/defaults/persist/render/create payload/review/success + race fix) · `src/styles/spaces.css` (blocki `psh-stg__*`).

---

## §2. Stage 2 — Access & Privacy

- **UI:** Public/Private (visibility) + Membership Access: **Open Joining / Request to Join** (public) · **Approval Required / Invitation Only** (private) — `setAccess` hulazima configurations 4 tu halali (private→approval default). Preview: `What visitors can see` (orodha ya hali mbili) + action kwa kila policy + StageNote ya backend enforcement.
- **Draft:** `joinPolicy` ('open' def) + `vis` (persisted).
- **Reuse:** visibility model ya mock (`public`/`listed`) — **hakuna mabadiliko ya create-mapping** (private→'listed' ni sahihi tayari); requestJoin/request infra ipo (session-level).
- **Tests (Stages verify):** config 1–4 ✓ · Public default ✓ · policy switch ✓ · visitor preview ✓ · persistence ✓.
- **Outstanding (report-only):** **join-request approval/rejection UI haipo** (`requestJoin` = `membership_state` pekee; CommunitySettings approval = posts). Pendekezo: schema + UI ya maombi (omba idhini kabla ya kutengeneza).

## §3. Stage 3 — Discoverability

- **UI:** Discovery Status (Discoverable/Hidden) · 4 channel toggles (Gundua/Search/Recommendations/Direct Link) · Discovery Audience select (**Everyone** + `Relevant locations — not available yet` **disabled** — hakuna fake control) · live preview (views=3).
- **Behavior:** Hidden → gundua/search/recs **zimezimwa** (disabled) lakini Direct Link **hubaki independent**; status bado discoverable baada ya link-off ✓.
- **Draft:** `discoverStatus·discGundua·discSearch·discRecs·discLink·discAudience` (defaults zote ON/everyone).
- **Tests:** hidden config ✓ · toggles disabled ✓ · audience select + disabled option ✓ · 3-view preview ✓ · link independence ✓ · persistence ✓.

## §4. Stage 4 — Membership

- **UI:** Eligibility (Everyone/Complete profile/Additional — limited) · **Join questions CRUD** (toggle → swali la msingi `Why would you like to join this Community?` + Add/Remove/Move up-down + per-answer required) · Invite permission (Owner Only / **Owner+Admins def** / All Members) · Capacity (**Unlimited def** / Limited + `Maximum members` positive-int validation: `0` → error ✓) · Welcome toggle (default Swahili `Karibu kwenye Community yetu!…`) · Guidelines acknowledgement (**optional, default OFF**) · applicant preview (bila kuomba kweli).
- **Draft:** `memRequirement·joinQEnabled·joinQuestions[]·invitePerm·limitEnabled·limitValue·welcomeEnabled·welcomeText·guidelinesAck`.
- **Tests:** default question ✓ · add/edit/reorder/remove ✓ · required ✓ · invite switch ✓ · capacity 0→error/250→OK ✓ · welcome default ✓ · ack optional ✓ · preview ✓.

## §5. Stage 5 — Publishing (chaguzi zilizorekebishwa)

- **A/B/C cards** (Everyone/Approval/Admins — `aria-label="Uchapishaji:"` 3) **zimebaki** + **CommunityPublishingExtra** (mpya): formats 5 toggles (text/photos/videos/articles/polls) · comments (Everyone/Off/Admins) · Reactions/Sharing/Member reporting (**ON defaults**) · edit permission (Author+Admins def / Admins only) · language (English default).
- **Media ya umma (hiari) imeondolewa hapa** → Stage 8.
- **Draft:** `formats{}·commentsPerm·reactionsOn·sharingOn·reportingOn·editPerm·lang` (+ `publishMode` iliyokuwepo).
- **Tests:** 3 cards ✓ · format toggle ✓ · 3 toggles ON+toggle ✓ · edit Admins-only ✓ · language ✓.

## §6. Stage 6 — Community Features

- **8 toggles:** Events · Media Library · Member Directory · Pinned Posts · Announcements · Polls · Community Search · Featured Content (**zote ON**).
- **Preview:** nav tabs + Home sections hujibadilisha papo hapo — test: kuzima Events → nav inaondoa Events (`1→0` ✓). **Pinned ≠ Featured** (mistari tofauti, post records zileule — hakuna duplicate).
- **Draft:** `featEvents…featFeatured`.

## §7. Stage 7 — Optional Group Setup

- **Chaguo 2:** **Add Groups Later (msingi)** · I Don't Need Groups Right Now. **Hakuna group inayoengenezwa ndani ya wizard** (hakuna placeholder). Next haijawahi kuzuiwa.
- **Draft:** `groupsChoice` ('later'). Test: default ✓ · choice switch ✓ · Next enabled ✓.

## §8. Stage 8 — Global Media Integration (hatua yake)

- **OFF kwa msingi** (`Disabled (default)` selected) · Enable = **idhini ya kipengele, si consent ya blanketi** (kila usambazaji ni action ya wazi ya Owner/Admin kwenye post ya umma) · orodha ya kanuni 4 (attribution · moderation · privacy · badilisha wakati wowote) · **haiwahi kuzuia kuunda**.
- **Draft:** `globalMedia` (ilikuwepo — sasa ina hatua yake). Test: default OFF ✓ · Next enabled ✓ · enable/disable ✓.

## §9. Stage 9 — Moderation & Community Safety

- **Defaults ON:** Member Reporting · Spam Protection (rate limits zilizopo) · Admin Moderation (permissions zilizopo). **Guidelines optional** (textarea — Next inawaka bila kujaza ✓). **Advanced:** Restricted words (imepokelewa `spam, scam` ✓) · new-member posting (gaps — hazina schema).
- **Draft:** `modReporting·modSpam·modAdmin·guidelinesText·restrictedWords·newMemberPosts`.
- **Outstanding (report-only):** hakuna jedwali/mistari ya hosted kwa restricted words/new-member posting — mpango wa schema unahitajika kabla ya kuweka.

## §10. Stage 10 — Review & Create

- **Review:** title `Your community, ready to create` + **sehemu 9 kila moja na `Edit` yake** (Edit Access → hatua ya access ✓ → Next kurudi review) · **hakuna Group/Chat kwenye orodha**.
- **Create:** `Create Community` → `communityConfig` + identity kwa `spacesService.createSpace` (mock spread — repository inahifadhi `communityConfig` kama object) · **draft huondolewa** baada ya mafanikio (test ✓) · double-submit inazuiliwa na `busy`.
- **Success:** **`Your Community is Ready!`** + **`Go to Community`** → Community Home (SpacePage — `wizardClosed=true`, name visible ✓) · `Created at` + Explore.
- **Validation:** handle recheck (Stage 1 — availability ya backend) inaendelea kabla ya Next/Create.

---

## §11. Tests (zote ziliendeshwa — hazikusubiri)

| Gate | Matokeo |
|---|---|
| `npm run build` | ✓ (5.8–6.0s) |
| `npm run smoke` | **721/721** |
| `ui-reel-comments-check` (QA) | **39/39** |
| `verify-public-channel` | **81/81** |
| `verify-hubs` (**imesasishwa**: hakuna type-card; Next loop → `Uchapishaji wa wanachama`; media = hatua ya `media`) | **21/21** |
| `verify-creator-studio` | **60/60** |
| `verify-community-creation-stage1` (**imesasishwa**: openWizardInfo bila type-step; **dots 7→11**) | **43/43** |
| **`verify-community-creation-stages` (MPYA — Stages 2–10)** | **75/75** |

**Stages verify inajumuisha:** Stage 2 configs 4 + preview · Stage 3 configs + audience disabled + 3 views + link independence · Stage 4 CRUD/required/capacity-error/welcome/ack · Stage 5 formats/comments/toggles/edit/lang · Stage 6 toggle→nav · Stage 7 default+choice · Stage 8 OFF default · Stage 9 defaults+restricted words+optional guidelines · **mid-flow reload persistence (Stages 1–3 + 4–5)** · Stage 10 Edit+create+success+Go to Community+draft cleanup · **Mobile390** (scrollWidth=390) · **zero JS errors**.

**Screenshots:** `docs/shots/community-creation-stages-20261125/` — `st02-access` … `st09-moderation`, `st10-review`, `st10-success`, `st-mobile-access` (PIL: nonwhite 0.11–0.35, ink 0.00–0.06 — UI ya mwanga; success 0.06).

---

## §12. Outstanding issues (hazijafichwa)

1. **Schema gaps (hosted) — report-only, hakuna kolamu mpya zilizoundwa:** `joinPolicy/vis` (visibility ipo), `discover*`, `mem*`/`joinQuestions`, `feat*`, `groupsChoice`, `mod*` — yote kwenye `communityConfig` object (mock) mpango wa kolamu za hosted uko kwenye ripoti ya Phase 1 isipoyoidhinishwa. Join-request approval UI + schema pia inasubiri.
2. **Slug `_` conflict:** `validateChannelUsername` huruhusu `_` lakini slug sanitizer (`[^a-z0-9]+→-`) na DB CHECK `^[a-z0-9-]+$` — handle zenye `_` huwa tofauti (Stage 1 report).
3. **Cloudinary haijaandaliwa** (hakuna `.env`) — upload huheshimu hali ya wazi (honest error).
4. **Group Chat / Groups:** hakuna kitu kilichoengenezwa (spec) — kuongeza Groups ni hatua ya nje ya wizard (existing Group workflow).
5. **Quick Setup** (community): `info → review → success` kwa safe defaults — hatua 2–9 zinaonekana kwenye **Hatua 9 (kina)** tu (kama ilivyo kwa channel). Ripoti hii inathibitisha both modes (quick = stage1 43/43; kina = stages 75/75).
6. **Hakuna commit/push/merge/deploy** — kama ilivyoagizwa.

## §13. Uzingatiaji wa scope (ulivyotimizwa)

✅ Hakuna jedwali/servisi/engines mpya · hakuna Private/Public Channel architecture changes · hakuna Hubs · Group Chat haijauguliwa · Community Posts ≠ Group messages · hakuna data deletion (draft huondolewa kwa makusudi baada ya kuunda — ni draft ya wizard, si data ya mtumiaji) · Stage 8 OFF default + hakuna auto-distribution · Quick Setup = Name+Handle tu (safe defaults) · schema gaps = ripoti, si kolamu.
