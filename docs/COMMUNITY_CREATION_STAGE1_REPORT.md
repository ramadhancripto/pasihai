# PASIHAI — Community Creation · Stage 1 Completion Report
# (Community Identity)

**Tarehe:** 2026-11-24 · **Scope:** Stage 1 PEKEE (hakuna Stage 2–10 bila idhini)
**Verify:** `scripts/verify-community-creation-stage1.mjs` → **43/43 ✓**
**Shots:** `docs/shots/community-creation-stage1-20261124/sc01–sc07` (PIL: nonwhite 0.28–0.30 · ink 0.04–0.05 · green ≈0.01–0.04 — healthy light UI)

**Milango (gates):** build ✓ · smoke **721/721** · QA **39/39** · verify-public **81/81** · verify-hubs **21/21** · verify-creator **60/60** · **Stage 1 verify 43/43** · DB `spaces_slug_key` uniqueness ✓ (hakuna gate iliyokosea).

---

## 1. Faili zilizoundwa / kubadilishwa

| Faili | Hali | Muhimu |
|---|---|---|
| `src/components/spaces/CommunityIdentityStep.jsx` | **MPYA** | Fomu ya Stage 1: cover · logo · name · handle · category · description · Advanced · live preview |
| `src/components/spaces/SpaceWizard.jsx` | imebadilishwa | `stepKeys` kwa aina (Jumuiya =7 hatua — cover+avatar zimeunganishwa identity); `infoOk` community = name+handle-available; draft restore/persist; payload ya community; copy ya head/foot; review inaonyesha picha |
| `src/data/repositories/spacesRepository.js` | imebadilishwa | Mock `createSpace`: additive spread ya `profileUrl/coverUrl/tagline/showCategory` (community pekee) |
| `src/data/repositories/supabaseSpacesRepository.js` | imebadilishwa | `cover_url` kwenye insert (nguzo **iliyopo** `spaces.cover_url` — hakuna schema mpya) |
| `src/styles/spaces.css` | imeongezwa | Kundi la Stage 1 (tokens pekee N11 — hakuna rangi moja wala athari za glasi) |
| `scripts/verify-community-creation-stage1.mjs` | **MPYA** | Majaribio 43 (hapa chini) |
| `docs/COMMUNITY_CREATION_STAGE1_REPORT.md` | **MPYA** | Ripoti hii |

Hakuna migration iliyobadilishwa · hakuna commit/push/deploy · Private/Public Channel architecture haijaguswa · Hubs hazijarudishwa.

## 2. Mfumo ulioreused (hakuna duplicate)

| Mahitaji ya Stage 1 | Kilichoreused |
|---|---|
| Handle uniqueness (backend) | `accountService.checkChannelHandleAvailable` → `identityRepository.findUserByUsername` + `spacesRepository.isHandleTaken` (session · gundua entities · **spaces.slug live**) — nilikuwa tayari kwenye Public Channel |
| Handle validation/normalize | `accountService.validateChannelUsername` (kanuni KIMOA) + `normalizeCommunityHandle` ya jumuiya (safisha tu kuwa `[a-z0-9_]`) |
| Handle auto-suggest | `suggestHandle` (`publicChannelDraft.js`) |
| Availability UX (checking/available/taken/error/invalid + debounce450ms + sequence-guard anti-race) | Umbo lile lile la `PublicPage1` |
| Image upload | `spacesService.uploadChannelImage` → `uploadMediaToCloudinary` + `GROUP_IMAGE_TYPES` · `GROUP_DP_MAX_BYTES` (5MB) — umbo la `PublicPage1`/`GroupWizard` |
| Draft persistence | `utils/storage.js` (`pasihai_` namespace, envelope `{v,data,t}`) — umbo la `publicChannelDraft` load/save/clear |
| UI/muundo | SpaceWizard iliopo (`.psh-swz__*`), Button, icons, tone fallback (green/blue/teal/gold), design system ya PASIHAI (Inter · #18A982 · light · mobile-first) |
| Backend create | `spacesService.createSpace` iliopo (hakuna create mpya; **Stage 1 haijafanya create** — mock double-check ya handle ipo kwenye `createSpace`) |

## 3. Urambazaji wa data (conceptual → schema iliopo)

| Field ya kimawazo | Mahali halisi | Hali |
|---|---|---|
| `name` | `spaces.name` (CHECK 1–100) | ✓ inatumika |
| `handle` | `spaces.slug` (**UNIQUE** `spaces_slug_key`) | ✓ inatumika (mock: `handle`; hosted: `slug`) |
| `description` | `spaces.description` (≤1000; UI ≤500 kwa spec) | ✓ inatumika |
| `logo_url` | `spaces.avatar_url` | ✓ inatumika (insert ya hosted ipo) |
| `cover_url` | `spaces.cover_url` | ✓ sasa ipo kwenye insert ya hosted (iliongezwa) |
| `category` | — | ⚠️ **hakuna nguzo** — inahifadhiwa kwenye **draft + mock** tu; inasubiri schema proposal iliyoidhinishwa (file+plan kama 039/040) |
| `tagline`, `show_category` | — | ⚠️ kama juu — draft + mock tu |

Hakuna jedwali jipya · hakuna nguzo mpya · hakuna migration.

## 4. Validation na handle availability (matokeo)

| Kesi | Matokeo |
|---|---|
| Jina: lazima · min3 · trim · counter /100 · inline error | ✓ (Next inafungwa; error "at least 3 characters") |
| Handle: lazima · `@` · lowercase · `[a-z0-9_]` · 3–24 · normalize input | ✓ (`@Stage 1_Demo!` → `stage1_demo`) |
| Availability states: idle → **checking** → **available** / **taken** / **invalid** / **error** | ✓ zote (error = UKWELI — si "available" wakati wa mtandao) |
| Backend check (si frontend pekee) | ✓ `checkChannelHandleAvailable` (watu + spaces); taken: seed `@neema_creates` → **"That handle is already taken."** + Next disabled |
| Anti-race | ✓ debounce450ms + sequence guard (mtiririko wa karibuni pekee hupokea) |
| Handle haihifadhiwa kabla ya kuunda | ✓ hakuna reservation — unique index ndiyo hukagua mwishoni (Stage 10) |
| DB-level uniqueness | ✓ `spaces_slug_key`: jaribio la pili la slug ile ile → `duplicate key value violates unique constraint` (local PG harness) |
| Kategoria hiari | ✓ (thamani tupu haizuii Next) · orodha ya Stage 1: General · Technology · Education · Business · Entertainment · Sports · Health & Lifestyle · Arts & Culture · Other |
| Description hiari · counter /500 live | ✓ |

## 5. Storage implementation

- Upload kupitia `spacesService.uploadChannelImage` **iliyopo** (Cloudinary util + kanuni za app: JPEG/PNG/WebP/GIF · 5MB).
- **Preview ya papo hapo** (blob URL) baada ya kuchagua · Replace · Remove (revoke ya objectURL) · default icon/cover tone pale hakuna picha.
- Hitilafu za aina/ukubwa zinaonyeshwa **kabla** ya upload (hakuna upload bandia).
- Backend failure ni **wazi**: dev bila `.env` → "Cloudinary haijasanidiwa…" (preview ya ndani inabaki — hakuna upotevu wa data). Hii ni hali iliyotarajiwa na documentation iliyopo.
- Kumbuka: picha hazibadiliki kuwa URL ya kudumu hadi Cloudinary isanidiwe; draft inahifadhi URL za kipekee (remote) tu — blob hupotea kwenye reload (documented).

## 6. Majaribio (verification requirements 1–10 → 43/43)

| # | Mahitaji | Test (verify script) | Matokeo |
|---|---|---|---|
| 1 | Identity ya lazima zote | labels + handle available + Next inawaka | ✓ |
| 2 | Ruka logo/cover/description | kategoria tupu + maelezo yaliyoondolewa → Next bado; preview default honest | ✓ |
| 3 | Upload + preview logo na cover | setInputFiles → preview papo hapo · Replace · Remove → icon ya msingi | ✓ |
| 4 | Live preview hujibu | jina · handle · logo · cover · kategoria · maelezo · tagline · show_category | ✓ |
| 5 | Handle isiyopatikana | `neema_creates` → taken + Next disabled | ✓ |
| 6 | Handle batili | `ab` invalid · normalize · `stage1_demo` checking→available | ✓ |
| 7 | Min lengths | jina2 → error + Next disabled; handle <3 invalid | ✓ |
| 8 | Nenda/kurudi bila kupoteza draft | reload + reopen → jina/handle/kategoria/maelezo yamerudi + availability hupimwa upya | ✓ |
| 9 | Mobile + desktop | 390px: scrollWidth=390 (hakuna overflow) + preview juu; 1280: grid2-column (preview upande wa kulia) | ✓ |
| 10 | Backend validation + storage security | taken (backend chain) + DB `spaces_slug_key` + aina/ukubwa zimekataliwa | ✓ |

Pia: full-mode **dots = 7** (community) · hakuna JS/console errors · regression gates zote GREEN.

## 7. Security & permissions (Stage 1)

- Handle uniqueness: repository check **+** unique index ya DB (double layer) · hakuna reservation.
- Upload: aina/ukubwa vinalingana na kanuni zilizopo; hali halisi ya hifadhi (Cloudinary/Storage policies) haibadilishwi — Stage 1 haifungi mfumo wowote.
- Draft ni ya kifaa kimoja (localStorage) — hakuna data ya mtu mwingine; inaondolewa baada ya kuunda (Stage 10).
- Hakuna mlango mpya wa API · hakuna RLS iliyoguswa · hakuna backend applied (hosted haijaguswa hata kidogo).

## 8. Outstanding issues (hazizuii Stage 1; zinahitaji uamuzi/later stages)

1. **Mgongano wa slug charset (IMPORTANT):** DB CHECK ya `spaces.slug` = `^[a-z0-9-]+$` (herufi ndogo · namba · **kistari**) — **hakuna underscore**, na `supabaseSpacesRepository.createSpace` inageuza `_` → `-`. Spec ya Stage 1 inaruhusu **underscore**: matokeo — kwenye hosted, anwani iliyohifadhiwa ingekuwa tofauti na handle iliyochaguliwa (`@foo_bar` → slug `foo-bar`). Mock (dev) inaonyesha `_` kama ilivyo. **Pendekezo (SI-TEKELEZWI bila idhini):** migration ya additive kupanua CHECK hadi `^[a-z0-9_-]+$` na kuweka slug = handle kamili — kama039/040 (file+plan) **baada ya idhini**.
2. **`category` · `tagline` `show_category` hakuna nguzo kwenye schema** — Stage 1 zinahifadhiwa kwenye draft/mock tu; persist ya hosted inahitaji schema proposal iliyoidhinishwa (badala ya kuongeza nguzo bila idhini).
3. **Cloudinary haijaandaliwa (hakuna `.env`)** — upload ya mwisho haiwezi kuthibitishwa live (limitation ya kudumu ya mazingira ya dev); preview + validation + error state zimethibitishwa.
4. **Njia ya hosted `createSpace` haijuiwa live** (hakuna supabase URL) — mock ndiyo inayo test-iwa; `cover_url`/`avatar_url` wiring imeongezwa kwa msingi wa schema iliopo (read-only inspection).
5. **Jina la msingi la community limebadilishwa** `Tech Innovators` → `Habari Bora`: seed ya mock ina jumuiya `@techinnovators` — handle ya msingi ingekuwa TAKEN na kuzuiya mtiririko wa kweli (channel imebaki `Tech Innovators` kama zamani).
6. **Preview ya ndani (blob) haizuii reload** — kwa sababu hakuna URL ya kudumu bila Cloudinary (hali #3).
7. Stage 1 **hakuna create execution** (ni Stage 10) — `create()` iliopo imeunganishwa na field mpya (username kwa jumuiya + profileUrl/coverUrl/tagline/showCategory) lakini **haijapimwa end-to-end** (out of scope + backend live hailipatikani).

## 9. Scope compliance

- ✅ Stage 1 PEKEE · ✅ hakuna Stages 2–10 (access · discoverability · membership · publishing · features · groups · global media · moderation · review/create) · ✅ hakuna Private/Public Channel changes · ✅ hakuna Hubs · ✅ hakuna data deletion · ✅ **hakuna commit/push/merge/deploy**.
- **Kumbuka:** ripoti ya **Phase 0.5** (`docs/COMMUNITY_CORE_PHASE0.5_SECURITY_REPORT.md`) bado inasubiri **idhini wazi ya Phase 1 (M01 Home)** — haijapewa; kazi hii ni maelekezo mapya ya Community Creation.

**STAGE 1 COMPLETE — nasimama hapa. Stage 2 (Access & Privacy) haitaanza bila idhini yako wazi.**
