# AUDITI YA MIMBINI — Kuondoa Hubs · Communities kuwa Social Space kuu
**Tarehe:** 2026-11-25 · **Branch:** `release/pasihai-ui-ux-20261123` (bila commit) · **Hali:** READ-ONLY audit (kabla ya utekelezaji)

## 1. Ramani ya Hub kwenye codebase
### 1.1 Backend / DB (supabase/)
| Faili | Hub dependency | Aina |
|---|---|---|
| `supabase/migrations/014_spaces.sql` | `type CHECK IN ('hub','community','channel')` + entity enum `'hub'` | constraint ya data |
| `supabase/migrations/001_profiles.sql` | entity_type enum linajumuisha `'hub'` | enum |
| `supabase/migrations/PASIHAI_FULL_MIGRATION.sql` | orodha sawa (rollup) | enum/constraint |
| `supabase/seed/*` | hakuna rekodi za hub zilizopimwa kwenye seed ya profiles/posts (hakuna hub content ya wazi) | — |

**Hakuna hub-specific TABLE, storage bucket, RPC au RLS policy iliyopatikana** — hub ni **aina (type) ndani ya tabula zilizoshirikiwa** (`spaces`, `profiles.entity_type`). Kwa hiyo: **HAKUNA table ya kuondoa** (data safety ✓). Migrasi = `UPDATE type 'hub'→'community'` kwenye records zilizopo + kurekebisha CHECK/enum (hakuna DROP).

### 1.2 Frontend — kila mahali hub inapoishi
| Kanda | Faili/mahali | Kina |
|---|---|---|
| **Aina za space** | `spacesRepository.js:74,170-173,216,422,576` · `supabaseSpacesRepository.js:23,119,388` | `SPACE_TYPES=['hub','community','channel']`, default create = `'hub'`, `by('hub')` listings, `typeOf` default `'hub'` |
| **Landing ya Spaces** | `Spaces.jsx:4-7,54-61,121,196-226,400` | kadi ya familia **Hubs** (id `hubs`), view `'hubs'`, kichwa "Discover Hubs, Communities and Channels" |
| **Creation** | `SpaceWizard.jsx:69` (KIND_OPTIONS hub), `panels.jsx:720` (CREATE_SPACE_ITEMS), `SpacePanels.jsx:25` (`type \|\| 'hub'`) | uundaji wa hub |
| **Discovery (Gundua)** | `gunduaRepository.js:316,329,376,406,426,487,499` · `gunduaService.js:284` · `Gundua.jsx:111,247` · `GunduaPanels.jsx:145,279-281,339` | mode `hubs`, sehemu "Public Hubs"/"Hubs za Kugundua", chips, search key, kadi, hover panel |
| **Vocab/identity** | `identityRepository.js` (roles/types/actions: Hub) · `ui.jsx:50` · `StyleGuide.jsx:155` | aina za entity, avatar branch, orodha ya majaribio |
| **Feed/Chat** | `FeedItem.jsx:63` (`isHub`) · `Chat.jsx:584` (parentContext hub icon) · mock `parentContext:{type:'hub'}` (n69) · notifications `type:'hub'` (n3) | metadata/visuali |
| **Spaces service** | `spacesService.js:447` (filter `{id:'hub'}`), `:526` (`mine.hubs`) | vichujio/orodha |
| **Icons** | `IconHub` kwenye `icons.jsx` | iconi — inabaki kwa matumizi ya jumla (CreativeHub/brand) — SI bidhaa ya Hubs |
| **Tests** | `smoke.jsx`: 247 (jina la check), 625-638 (identity types/roles), 771-783 (vocab actions), 1156 (chat parentContext), 1469 (SpaceCard variant), **1497-1510 (Gundua chips 11 → 10, highlights 8 → 7)**, 1645 (getEntity hub) | asserts za bidhaa |
| **SQL tests/verify** | `supabase/tests`, `verify` — zinatumia enum/aina sawa (zitarekebishwa kwenye mpango) | — |

### 1.3 Data (mock — chanzo cha pekee cha session hii)
- **11 rekodi `type:'hub'`**: spaces/identity (darTechHub, sportsHub, familiaYetuHub, … lines 176-650), notification `n3`, chat `parentContext` (Dar Tech Hub), gundua private registry `familiaYetuHub`.
- **Shared data**: kila hub record lina members/posts/events/resources **zilizoshirikiwa na modeli ya community** — hakuna schema ya kipekee.
- **`spacesGroupLinks`**: darTechHub → programuWazi (hub→group links — hubikwa kwenye community baada ya migrasi).

**HUFAA KUHAMISHA (migration, SI destroy):** hub yoyote ya mtumiaji → **community** (id, jina, members, posts, links, visibility yote yanaabaki). Hakuna hub record ya "mwisho" inayoweza kuachwa (bidhaa hutoa).

## 2. Shared services (zinazobaki — HAZIBADILIKI)
`feedService`/`contentRepository` (publication), `chatService`/`chatRepository` (Groups = chat), `identityRepository` (members/watu), `systemService` (delivery/media), `gunduaService` (discovery — bila hubs), membership/follow (hubs zilizokuwa zinatumia `join` ile ile), RLS/session pattern.

## 3. Mpango wa migrasi (DATA SAFETY)
1. **Mock:** `type:'hub'` → `'community'` kwenye mock.js (11) + `parentContext.type` + notification type + gundua registry. **Hakuna kufuta record** — content/members preserve.
2. **SQL (hakutekelezwa bila idhini + DB connection):** andaa `supabase/migrations/0XX_remove_hubs.sql`:
   - `UPDATE spaces SET type='community' WHERE type='hub';` (backup: `CREATE TABLE spaces_backup_… AS SELECT * FROM spaces WHERE type='hub';`)
   - `UPDATE profiles SET entity_type='community' WHERE entity_type='hub';` (backup sawa)
   - kurekebisha CHECK/enum (add constraint mbadala — **hakuna DROP ya table/enum kwa data ya mtumiaji**).
   - Hali: **SQL imeandaliwa kama faili + backup plan — HAIJATEKELEZWA** (hakuna DB connection kwenye sandbox + kanuni: hakuna destructive migration bila idhini).
3. **Verification:** smoke/QA + Playwright (hapa chini) — hakuna hub reference hai kwenye product.

## 4. Uamuzi wa usalama/RLS
- Hubs **hazikuwa na RLS policy maalum** — policies zilizoshirikiwa (`spaces`, `profiles`) zinabaki **bila kubadilika**. Kuondoa aina ya hub **hakuiingii auth**. `entity_type` enum update = metadata tu.
- Visibility/permission mpya za Community (publishing modes) **zinapita session/mock kama ilivyo** — RLS ya live haijaunganishwa (kanuni: hakuna backend change bila idhini); ripoti ya ukweli: enforcement ni frontend+service katika mock session.

## 5. Ripoti ya breaking changes zilizozuiwa
- Kadi/section ya Hubs kuondolewa → **Smoke1497-1510 zinahitaji kurekebisha** (chips 11→10, highlights 8→7) — zitabadilishwa kama sehemu ya utekelezaji (si kuvunja bila kujua).
- `typeOf` default hub→community: community zote zilizopo hazizuii (community default = sawa na product intent).
- Gundua `mode:'hubs'` kuondolewa → `getMode('hubs')` → null (si route; sehemu tu) — hakuna deep link ya hubs iliyopatikana.

## 6. Bajeti ya utekelezaji (hatua)
A. Audit (hii) → B. Migrasi ya data (mock + SQL prepare) → C. Kuondoa Hub kwenye Spaces/creation/vocab → D. Gundua bila hubs → E. Communities primary: publishing modes (all/approval/admins) + moderation + global media + Groups-parent + wizard 9-step/Quick → F. Gates (build/smoke/QA + Playwright + screenshots) → G. Ripoti ya kukamilika.
