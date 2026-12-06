# COMMUNITY PLATFORM — DELIVERY REPORT
## Home · Posts · Groups · Membership · Control Center · Core M01/M02

**Tarehe:** 2026-11-24 · **Branch:** `release/pasihai-ui-ux-20261123` (HEAD `e4aacb9` — **hakuna commit**) · **Audit:** `docs/COMMUNITY_PLATFORM_PHASE0_AUDIT.md`

---

## 0. Gate Matrix (NILISHA — zote nyekundu)

| Gate | Matokeo |
|---|---|
| `npm run build` | ✓ 5.5s |
| `npm run smoke` | **748/748** (721 + **CP1–CP25** community service-level) |
| `scripts/verify-community-platform.mjs` (MPYA) | **59/59 · JS_ERRORS=0** |
| `scripts/ui-reel-comments-check.mjs` | 39/39 |
| `scripts/verify-public-channel.mjs` | 81/81 |
| `scripts/verify-hubs.mjs` | 21/21 (imeboreshwa: Mipangilio sasa ni Control Center → sehemu *Uchapishaji*) |
| `scripts/verify-creator-studio.mjs` | 60/60 |
| `scripts/verify-community-creation-stage1.mjs` | 43/43 |
| `scripts/verify-community-creation-stages.mjs` | 75/75 |

**Picha:** `docs/shots/community-platform-20261125/` (01–09 + `contact-sheet.png`) — desktop & mobile.

---

## 1. COMMUNITY HOME (spec §14 — Module 01)

### Implemented
| # | Jamu | Uthibitisho |
|---|---|---|
| 1.1 | **Home dashboard MOJA** kwa Owner/Admin/Member/Visitor (vitendo vinabadilika kwa ruhusa halisi) | `CommunityHome.jsx` + verify `HOME:*` (8 checks) |
| 1.2 | Header actions: Habari · Shiriki · Nakili · Ripoti (mgeni) · Hariri (mmiliki) | verify `HOME: header actions` + `PERMISSIONS:*` |
| 1.3 | Membership row: Mmiliki/Mwanachama/Mgeni + **Jiunge / Omba kujiunga / Mwaliko unahitajika** + Maombi badge + "Ombi lako linaangaliwa" | `joinNow()` (join/request/invite kwa `joinMode`); smoke CP7/CP8; verify `MEMBERSHIP:*` |
| 1.4 | Statistics (namba **halisi** kutoka space — hakuna za kubuni) + Activity summary (4指标) | verify `HOME: statistics/summary` |
| 1.5 | Quick actions: Chapisha · Kikundi kipya · Alika · Simamia (zote zinaangazia panel zilizopo) | verify `HOME: quick actions`; composer panel `POSTS: composer panel` |
| 1.6 | Featured (Stage 7) — empty state ya mmiliki + "Teua kutoka kwenye Simamia" | verify `HOME: featured` |
| 1.7 | Announcements (≤2, Stage 6) · Recent posts (≤3) · Groups preview (≤3) · Events (≤1) · Activity — **kila moja hutumia data halisi** | `CommunityHome.jsx`; smoke CP21–23 |
| 1.8 | **8-feature hiding nav**: OFF → tab **huondolewa** kabisa (Watu/Media/Matukio) | verify `FEATURES:*` (live on→off→on) |
| 1.9 | **M01 Home config**: draft → preview → publish → **versioning/restore** (sehemu 11 za Nyumbani zinazoweza kuzimwa — content haifutwi) | Manage▸Nyumbani; smoke CP13–CP20; verify `M01:*` (6 checks + halisi: stats OFF haionekani) |
| 1.10 | **§12: “Jumuiya Zangu” kwenye Home** (ugunduzi wa umma uko Spaces/Gundua PEKEE) | `Home.jsx MyCommunitiesRow`; verify `HOME §12` |

### Partial / si hapa (mpango wa kutambua — SI kubuni)
- **Presence/online, tarehe za kujiunga, idadi halisi ya nafasi (G12)** — hazipo kwenye mock; hazijajengwa.
- **Uhamisho wa umiliki, ownership approvals, disputes, emergency, audit-store ya kudumu (G10/Phase-2)** — sehemu ya Control Center inaonyesha “historia ya hivi karibuni” (activity) kama audit ya sasa; mifumo kamili = dependency.
- **Koloni za hosted DB kwa `communityConfig`/versions/drafts (G1)** — koloni 4 za `spaces` **ZIMETUMIWA hosted** (042); app bado inatumia session+mock kwa mode ya sasa (REPOSITORY_MODE).

---

## 2. COMMUNITY POSTS (spec §24 — Module 02)

### Implemented
- **Composer iliyoPO** (ComposerPanel + App `compose` panel) — hakuna mpya; kuchapisha kwa **haki halisi**: verify `POSTS: kitufe cha kuchapisha`; Hati A/B/C → smoke CP24/CP24b + N19 zilizopo.
- **Stage-5 publishing modes**: `all` (A) · `approval` (B) · `admins` (C) — `setPublishing` + `getPostingRights`; **Owner daima anachapisha** (hata C).
- **Admin Approval queue**: kibandiko “Chapisho N linasubiri kaguzi” (mmiliki/wenyeji) + “Chapisho chako kiko kwenye kaguzi” (mwanachama) + ukaguzi kamili kwenye Manage▸Usalama (Kubali/Kataa → `reviewSpacePost`).
- **Unified feed** (FeedList ile ile) + **filter chips** kwa muundo uliozimwa (format OFF → chip haionekani; Tangazo/Picha/Video/Kura).
- **Pinned (featPinned)**: bar ya “Imebandikwa” juu ya feed (presentation — hakuna engine mpya).
- **Details/reactions/comments/sharing/reporting**: panel zilizopo (`comments`, `share`, `reportItem`); ripoti zinaonekana Manage▸Usalama (verify smoke CP + UI).
- Composer huonyesha kaguzi kwa Hati B; blocked state kwa Hati C (mwanachama).

### Si hapa / dependency
- **Backend/RLS enforcement ya mode/status** — proposal tayari (041 + ripoti); hapa ni mock/session. Frontend visibility ≠ security.
- Scheduled posts/drafts za mwanachama — repo method zipo (`setWorkspacePostStatus`) lakini UI ya orodha ya kusubiri = sehemu ya Phase-2 pamoja na approvals za umiliki.

---

## 3. COMMUNITY GROUPS (spec §22 — Module 03)

### Implemented
- **Directory iliyojengwa kwenye Jumuiya** (community id scoped): `getCommunityGroups` → `relatedGroups` → `gunduaRepository` — **hakuna groups engine mpya**.
- **Filters 4**: Zote · Vilivyoteuliwa · Mapya · Vyangu (halisi pekee) — verify `GROUPS: vichujio 4`.
- **Membership states**: Umejiunga/Fungua Chat · Jiunge · Omba (kibinafsi) — `gunduaService.join('group')` → **Chat conversation ile ile (hatukuigusa)**.
- **Create Group kupitia GroupWizard ILIYOSHA** + **parentContext** preset kutoka Jumuiya (privacy lock ikiwa Jumuiya si umma) — App panel mpya `create-group`; verify `GROUPS: GroupWizard inapokea parentContext`.
- **Featured/promotion** (owner): `setFeaturedGroup` — presentation pekee, si mamlaka ya kikundi.
- Empty state halisi + `canCreate` (mmiliki/wenyeji).

### Si hapa
- “Group information page” maalum — hutumia kiolesura kilichopo (group viewer/Chat); hakujengwa upya.

---

## 4. MEMBERSHIP (spec §20 — Module 04)

### Implemented
- **Hali kwenye Home**: Join · Request (pending “Ombi lako linaangaliwa”) · Invite-only (kitufe “Mwaliko unahitajika”) · Member · Owner — verify `MEMBERSHIP:*`, smoke CP7–CP10.
- **Maombi + Idhini**: `requestJoinIncoming` (mtu mwingine anaweza kuomba hata kwenye nafasi yangu) → Manage▸Uanachama (Kubali/Kataa) → `reviewJoinRequest` (owner-only) — smoke CP8–CP10, CP10b (hakuna ombi = hakuna kibali), verify `CONTROL: Uanachama`.
- **Members directory**: utafutaji + chips (Wote/Wenyeji/Wanachama) + **profile reuse** (`onOpenProfile` uliopo) — verify `MEMBERS:*`.
- **My Communities**: orodha ya Nafasi Zangu (zilizopo) + **row ya Jumuiya Zangu kwenye Home** — verify `HOME §12`.
- **Following ≠ membership (G11)**: uanachama = `spacesRepository.join` (gundua isJoined); kufuatilia = gundua follow — **hazijachanganywa**; ripoti inaonyesha hali tofauti.
- **Last-owner leave guard** (mmiliki wa pekee hawezi kuondoka) — smoke CP11.

### Dependency (G12)
- Online presence · join dates · exact capacity counts — **hayapo kwenye mock**; capacity mode halisi inaonyeshwa kwenye config (unlimited/limited) bila hesabu halisi.

---

## 5. CONTROL CENTER (spec §20/§14 — Manage)

**Tab “Mipangilio”** (label iliyorejeshwa kwa regression) → `CommunityManage.jsx` — **sehemu 10** (verify `CONTROL: sehemu 10` + kila sehemu inaonekana):

| # | Sehemu | Utekelezaji |
|---|---|---|
| 1 | Dashboard | Takwimu + hali (maombi, yanayosubiri, ufikivu, Hati) |
| 2 | **Nyumbani (M01)** | draft → preview → publish → versions (Toleo 1..N) → **Rudisha** |
| 3 | Uanachama | Maombi (Kubali/Kataa) + sera ya kujiunga + kikomo |
| 4 | Timu & Ruhusa | Orodha + **role select Admin↔Member (delegation, owner-only)** + ruhusa za Admin (publish/manage) |
| 5 | Utambulisho | Jina/tagline/kategoria → `updateCommunityIdentity` (owner-only, verify + smoke CP5/CP6) |
| 6 | Uchapishaji | **CommunitySettings zilizopo** (Hati A/B/C + Media ya umma + Kaguzi) |
| 7 | Vipengele | 8 feature toggles + 5 formats (Stage 5) + Teua/Ondoa featured posts |
| 8 | Faragha | Ufikivu · kujiunga · ugunduzi · media (display — mabadiliko ya ufikivu = hatua za usalama) |
| 9 | Usalama | Ripoti (listReported ∩ activity) · pending posts (Kubali/Kataa) · maneno yaliyozuiwa · kinga (display) |
| 10 | Uwazi | Kanuni · maelezo ya uanachama · timu · **historia ya hivi karibuni (audit ya sasa)** |

**Si hapa kwa uwazi (Phase-2 dependency — SI kubuni):** ownership transfer workflow · ownership approvals · disputes resolution · emergency controls · audit-store ya kudumu · RLS policy editor.

---

## 6. CORE M01 / M02

- **M01 Home config draft/preview/publish/versioning** — umejengwa (sehemu 2 hapo juu; smoke CP13–20; verify M01). Hifadhi = `session.communityDrafts/Versions` (mock/session).
- **M02 Unified content model/composer/feed** — **hakuna engine mpya**: ComposerPanel · FeedList · contentRepository · feedService zilizotumika; community inaongeza **sehemu/config/policy PEKEE** (seam zilizorekebishwa).

---

## 7. Security (frontend ≠ backend)

| Kipengele | Hali |
|---|---|
| Ruhusa (owner/admin/member/guest) | Zimepimwa service-level (smoke CP + verify SVC) — **session/mock** |
| `041_space_posts_rls_hardening.sql` | **IMETUMIWA hosted** (2026-11-26, idhini ya mmiliki) — F1+F2 policies zimethibitishwa live |
| `communityConfig`/drafts/versions columns | **Hakuna schema hosted** (G1) — proposal inasubiri |
| Invite guard · last-owner · owner-only writes · identity guard | Backend-hypothetical sasa; real enforcement = mradi wa backend unaofuata |

---

## 8. Files zilizobadilishwa (kuu)

**Mpya:** `CommunityHome.jsx` · `CommunityGroupsTab.jsx` · `CommunityManage.jsx` · `scripts/verify-community-platform.mjs`
**Zilizorekebishwa:** `SpacePage.jsx` (dynamic nav + nyumbani + vikundi/media + pinned + haki) · `spacesService.js` (config/featured/identity/requests/draft-version/setTeamRole/setTeamPermissions) · `spacesRepository.js` (incoming/review/config/featured/identity/draft-versions/setTeamRole + guards) · `App.jsx` (panel `create-group` + **deep-link #/spaces/{id}**) · `GroupWizard.jsx` (`initialParent`) · `Home.jsx` (Jumuiya Zangu) · `spaces.css` · `smoke.jsx` (CP1–25) · `verify-hubs.mjs` (selector ya sehemu mpya)

---

## 9. Hali ya kupokea

- **Sehemu ZOTE 6 zimekamilika kwa kiwango cha mock/session** na zimepimwa kwa gates hapo juu.
- **Si hapa kwa uwazi** (hazijajengwa kwa makusudi): presence/join-dates (G12) · hosted schema (G1) · ownership transfer/approvals/disputes/emergency/audit-store (G10) · backend/RLS enforcement (041 bado lokal).
- **Hakuna commit/push/merge/deploy** — kila kitu kwenye working tree (HEAD `e4aacb9`).

---

# SEHEMU YA ZIADA — MAJENDELEO YA ZAIDI (Control System + sehemu zilizokuwa zimeahirishwa)

> Ombi la mmiliki: *"kagua tena ujenge sehem ambazo hazijajengwa kwa ukubwa unaotakiwa
> kutoka kwenye maelekezo hayo naomba fanya hivyo"* — majibu yote ya G10/G12/G1 yaliyokuwa
> yameripotiwa tu sasa YAMEJENGWA kikamilifu.

## 1. Control System — moduli 10/10 (sehemu 20 za Usimamizi)

| # | Moduli | Uhalisi (backend) | UI (Mipangilio ▸ …) | Imepimwa |
|---|--------|-------------------|----------------------|---------|
| 1 | Permission resolution | `getPermissionMatrix` + `permsFor` (Owner=ALL / Admin=team+defaults / **Moderator=maudhui pekee** / Member / Guest) | **Ruhusa** — matrix ya nafasi 5 | smoke CP34 · verify RUHUSA ✓ |
| 2 | Ownership lifecycle | `transferOwnership` (mmiliki pekee, lengo = mwanachama/mlinzi) — wewe→Admin, mpya→Owner, `session.transferred` | **Uhamisho** — fomu + uthibitisho kwa jina | smoke CP37a–i · verify UHAMISHO ✓ |
| 3 | Admin/Moderator lifecycle | `setTeamRole` Admin\|Moderator\|Member (owner-immutable; role isiyo halali inakataliwa) | Timu ▸ "Moderator" kwenye orodha | smoke CP35–36 ✓ |
| 4 | Delegation & policy | Hati za jukwaa (teamEntry.perms) + `MOD_DEFAULT`/`ADMIN_DEFAULT`; sera ya kujiunga open/request/invite (backend override) | **Sera** — join policy + capability toggles | smoke CP34b · verify SERA ✓ |
| 5 | Approvals | `getApprovals` (maombi+chapisho pending) + `reviewSpacePost` (Moderator anaweza) | **Ridhaa** — hub (maombi halisi) | smoke CP33 ✓ · verify RIDHAA ✓ |
| 6 | Audit | `logAudit/listAudit` — kumbukumbu: unda/config/toleo/timu/ruhusa/utambulisho/teua/ombi/umiliki/dharura/mgogoro/kanuni/uchapishaji/ukaguzi | **Kumbukumbu** — orodha halisi | smoke CP26–27,37h,39b ✓ · verify ✓ |
| 7 | Disputes | `fileDispute/listDisputes/resolveDispute` (mmiliki pekee; status open→resolved/dismissed) | **Migogoro** (mmiliki) + panel ya **Mgogoro** kwa mwanachama kwenye Home | smoke CP32a–f ✓ · verify MIGOGORO + MGOGORO ✓ |
| 8 | Emergency | `setEmergency` — lockdown (inazuia JOIN yote) + postingPaused (inazuia mwanachama/Moderator kuona `canPublish:false, reason:'emergency'`) | **Dharura** — vidhibiti + **banner ya dharura kwenye Nyumbani** | smoke CP29–31 ✓ · verify DHARURA + banner ✓ |
| 9 | Recovery | JSON export (Blob) + `clearCommunityDraft` + `resetHomeDraft` (msingi wa Hati) | **Kuokoa** — pakua / futa taswira / rudisha-msingi | verify KUOKOA ✓ |
| 10 | Transparency | `getTransparencyReport` (idadi ya vyombo+vidhibiti+sekta, uchanganuzi wa umiliki) + kumbukumbu | **Uwazi** + **Takwimu** | verify ✓ |

Pia: **Sera/Kanuni** (kanuni za jumuiya `setSpaceRules`, mmiliki pekee) · **approvals** zinazosubiri ·
**Jamii**: sehemu 10 → **20** (Dashboard, Nyumbani, Uanachama, Timu & Nafasi, Ruhusa, Uhamisho,
Sera, Kanuni, Ridhaa, Utambulisho, Uchapishaji, Vipengele, Faragha, Usalama, Kumbukumbu, Migogoro,
Dharura, Kuokoa, Uwazi, Takwimu) + **mlango wa watumiaji** (Owner/Admin pekee; baada ya uhamisho
wewe bado unaingia kama Admin).

## 2. G12 — Presence, join-dates, capacity

- `getPeople` → `online` (kutoka mock user) + `joinedAt` (kutoka session team) — **halisi**, si namba za kubuni.
- Members ▸ timu/wanachama: **nukta ya kijani "Mtandaoni"** + **"tangu 11/25/2026"** (GB date).
- **Kikomo cha uanachama**: config `membership.capacity {mode:'limited', value}` → `Wanachama 1,850/500`
  kwenye Nyumbani; backend `join()` kinazuia ukiwa umefika kikomo (`reason:'capacity-full'`).
- Sera ya kujiunga (join policy) inatumika na `join()` — open/request/invite **kikamilifu backend**.

## 3. G1 — Schema proposal (042)

- `supabase/migrations/042_community_platform_config.sql` — **ANDIKA + THIBITISHA kwenye PG17 ya ndani**
  (nafasi 4: `community_config jsonb`, `join_mode`, `tagline`, `category` + GIN index).
- **IMETUMIWA hosted Supabase** (2026-11-26, idhini ya mmiliki) — project lbcpacijbiukqcpkfktp, history `20261126062614`.
- Wakati wowote inapotumika: `spacesService/communityRepository` tayari wanatumia session+mock —
  hatua ya pili = kuunganisha warehouse ya DB (design tayari: JSONB config = DEFAULT_COMMUNITY_CONFIG).

## 4. Group information page

- Kitufe **"Kuhusu"** kwenye kila kadi ya kikundi → panel `group-info` inayotumia **GroupInfoBody
  ILE ILE ya Chat** (hakuna group engine mpya): wanachama halisi, kitufe cha kuondoka, taarifa.
- Imepimwa: verify **KIKUNDI: panel ya Taarifa imefunguka** ✓.

## 5. Majukwaa ya moja kwa moja (member scheduled/approvals UI)

- **Ridhaa** (Mipangilio): maombi yanayosubiri + maombi ya chapisho — idhini/kataa kutoka hapa.
- **Mwanachama** anaposhindwa kuendelea: `getPostingRights` hurudisha `needsApproval:true`
  (mtu wa jukwaa) → ujumbe + kitufe cha Ombi Ridhaa (tayari uliopo kwenye Composer).
- `setPublishing` → 'approval' inatumika na Hati B/C (verify: member `needsApproval:true`).

## 6. Gates za mwisho (hii hatua)

| Gateway | Matokeo |
|---------|---------|
| `npm run build` | ✓ |
| `npm run smoke` | **785/785** (CP1–CP25 + CP26–CP40 Control System) |
| `verify-community-platform.mjs` | **95/95 · JS_ERRORS=0** (desktop+mobile) |
| QA (ui-reel-comments-check) | 39/39 |
| Public experience | 81/81 |
| Hubs removal | 21/21 |
| Creator studio | 60/60 |
| Stage 1 | 43/43 |
| Stages 2–10 | 75/75 |
| Picha | `docs/shots/community-platform-20261125/` (10 + contact-sheet — emergency banner mpya) |

## 7. Hali ya "Implemented / Tested / Partial / Not implemented" (sasisho)

- **Implemented + Tested**: moduli zote 10 za Control System · G12 (presence/joinedAt/capacity) ·
  G1 (proposal + local PG17 validation) · group information · approvals/scheduled flow ·
  staff gate + lifecycle baada ya uhamisho · audit/disputes/emergency/recovery UI+backend.
- **Implemented (pia)**: sehemu 20 · Mgogoro kwa mwanachama · banner ya dharura · Kanuni · Sera.
- **Applied (hosted, 2026-11-26)**: 037, 038, 041, 042 — zote 4 kwenye migration history ya project lbcpacijbiukqcpkfktp; guard/RLS/olicies zimepimwa live ✓.
- **Not implemented (bado)**: RLS policy mpya za 042 (JSONB) — hatua ya pili baada ya idhini;
  media/video posts (sehemu ya hatua 9 ya asili, si sehemu ya ombi hili).
