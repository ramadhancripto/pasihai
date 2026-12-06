# Ripoti ya Uwasilishaji — HATUA 1: Private Channel Workspace (Shell + Overview)
**Tarehe:** 2026-11-25 · **Branch:** `release/pasihai-ui-ux-20261123` (HEAD `e4aacb9` + mabadiliko **bila commit** — hakuna commit/push/merge/deploy bila idhini)

## 1. Kilichojengwa

### A. Workspace Shell — `src/components/spaces/ChannelWorkspace.jsx` (mpya)
- **Header:** Rudi (→ kurudi ChannelPage), utambulisho wa channel, utafutaji (ina-filter Overview), **Taarifa** (Sheet — shughuli halisi), **Mipangilio** (onekana **tu** kwa ruhusa), **Vitendo zaidi** (sheet: Back/Copy link/Analytics/Mipangilio).
- **Utambulisho:** avatar+cover, jina, **beji "Channel ya kibinafsi"**, handle, maelezo, `wanachama · machapisho · hali`, **chip ya role yangu** (Wewe ni Owner/Admin…).
- **Navigation:** kipengele kilele cha **SpaceTabs kilichopo** (hakuna nav mpya) — sehemu **hadi 10** kwa Owner: Overview, Posts & Publishing, Announcements, Members, Join Requests, Admin Team, Resources, Moderation, Analytics, Channel Settings. **Hudumu "imefichwa, si kufungwa"** — hakuna disabled/locked.
- **Sections:** Overview ni dashboard halisi; sehemu 9 zilizo zinakuwa **placeholder ya heshima** (kichwa + maelezo + "Rudi Overview") — moduli zao ni hatua zinazofuata (Posts orodha = Hatua 2, Members/Discovery = Hatua 3, master = Hatua 4, identity = Hatua 5).
- **States:** loading (skeleton + "Inapakia workspace…"), **Huna ruhusa** (denied), **Channel haipo** (missing), **Imeshindwa kupata data** (+ Jaribu tena).

### B. Overview Dashboard — `src/components/spaces/WorkspaceOverview.jsx` (mpya)
Muhtasari · **Takwimu** (Wanachama/Machapisho/Maombi/Ripoti — hali tupu `—` + nota pale data haipo, **hakuna namba za kubuni**) · **Vitendo vya Haraka** (kwa ruhusa:8 Owner /6 Admin-publish /0 mdogo — kila kimoja kinaelekeza sehemu husika) · **Shughuli za Hivi Karibuni** (5 — posts+join halisi, mhusika+maelezo) · **Kazi Zinazosubiri** (0 → **section hufichwa**) · **Maudhui ya Hivi Karibuni** (3 posts halisi + CTA Tengeneza Chapisho kwa wenye publish).

### C. Entry — `ChannelPage` + `SpacesBits`
Kitufe **"Simamia"** kwenye channel kwa private channel pekee (`privateChannel` + timu) → workspace ndani ya ukurasa mmoja (hakuna route mpya · hakuna global dashboard).

### D. Ruhusa (zimeongezwa kwenye ARCHITECTURE ZILIZOPO — hakuna mfumo mpya)
`spacesRepository`: `session.perms`, `withPerms()`, `privateChannel`, `getAccess()`, `setTeamPermissions()` (**owner-only**). `spacesService`: `WORKSPACE_NAV`, `permsFor()` (Owner→zote · Admin→`teamEntry.perms` ?? ADMIN_DEFAULT · timu nyingine→STAFF_VIEW), `getWorkspace()`, `setWorkspacePermissions()`, `getChannel().manageEntry`.
**Derivation tu:** teamEntry.perms (whitelist halisi) ndio hupunguza ruhusa za Admin — kama Test D ilivyoonyesha.

### E. Mock — `src/data/mock.js` (session ya kazi pekee)
vipLounge: timu = **me/Owner**, amina/Admin, **juma/Admin+`['view:overview','view:posts','view:members']`**; machapisho **5** (posts halisi — si namba za kubuni); team data = Neema Joseph · Amina Said · Juma Mwakyusa (matumizi ya `me`→jina halisi).

## 2. Majaribio A–F (yote yamepita)

| Test | Mbinu | Matokeo |
|---|---|---|
| **A. Owner UI** | Playwright walkthrough | entry ✓ → workspace ✓ · jina+beji+facts `48 wanachama · 5 machapisho · Binafsi · Fichwa · Channel yako · Wewe ni Owner` ✓ · nav **10** ✓ · stats **48 \| 5 \| — \| —** ✓ · quick **8** ✓ · activity **5** ✓ · recent **3** ✓ · tasks **0 (imefichwa)** ✓ · search "ratiba" → activity 1 ✓ · bell Sheet ✓ · kila sehemu10 zitembelezwa ✓ · Rudi → tabs za mwanachama **4** (halijabadilika) ✓ |
| **B. Admin** | smoke N13 + contract | nav **7** (hakuna adminTeam/analytics/settings) · actions **6** · stats4 · canPublish |
| **C. Mdogo (juma)** | smoke N13 + render | nav **3** · actions **0** · stats **2 tu** · UI: hakuna "Tengeneza Chapisho" |
| **D. Test D** | smoke N13 | `setTeamPermissions(vipLounge, amina, ['view:overview'])` → nav **1** → kurudisha ADMIN_DEFAULT → nav **7** · si Owner → `{changed:false, reason:'owner-only'}` |
| **E. Denied/Missing/Public** | smoke + Playwright | hassan → denied · techSasa → denied (public si workspace) · channel-haipo → missing · **public channel (Pasihai Updates): workspace entries = 0** ✓ |
| **F. Mobile** | Playwright 390px | overflow **0px** · nav chips **10** · kugusa **44px** |

**Gates:** `npm run build` ✓ · `npm run smoke` **579/579** ✓ (N13 mpya) · `qa:ui-reel` **39/39** ✓
**Shots:** `docs/shots/private-workspace-20261125/` ws01–ws08 (PIL: sd 16–65, si tupu · ASCII: umbo wa header/chips/cards/feed).

## 3. UI preview VS data halisi (ukweli)

### ✔ Imeunganishwa na DATA HALISI (session mock)
- Wanachama **48** · Machapisho **5** · Maombi/Ripoti = **hali tupu `—`** (hakuna data → hakuna namba)
- Shughuli5 na Maudhui3 → **posts/join halisi** (mhusika, aina, muda, hisia/maoni kama zilivyo kwenye rekodi)
- Timu (Owner/Admin/whitelist) · Ruhusa/Nav/Vitendo → session halisi · Utafutaji → unapanga data halisi · Hali za loading/denied/missing/error

### ◐ UI PREVIEW pekee (hakuna backend — hatua zinazofuata zitaunganisha)
- **Sehemu 9** (Posts orodha, Announcements, Members, Join Requests, Admin Team, Resources, Moderation, Analytics, Settings) = **placeholder** — moduli zao ni Hatua 2–5
- Vitendo vya haraka **vinaelekeza** sehemu; havitengenezi data bado (bila editor kwa amri ya Hatua 1)
- Sheet ya "Taarifa" = orodha ya **activity halisi** (si notifications API)
- Stat za Maombi/Ripoti: **miozo iko tayari** (`value: null`) — zitajaa moderation/requests moduli
- **RLS/Supabase haijaunganishwa:** kila kitu ni session mock ndani ya sandbox (kanuni: hakuna backend/RLS/migration) — hii ni UI preview kwenye data mock, **si** uthibitisho wa usalama wa DB

### ✕ Hakuna (kwa makusudi)
Namba za kubuni/fallback · milango "locked/disabled" · nav mbadala/route mpya · global dashboard · Editor mpya wa chapisho · mabadiliko kwa public channels

## 4. Uwiano wa Public (ulihakikiwa)
techSasa · pasihaiUpdates · darTechHub (visibility `public`) → **hakuna entry**, tabs/vitendo/creation havijabadilika · smoke zote (N8/N11/N12) na QA 39/39 hazijavunjika · noti: `listed/hidden` = si public (P7 private hukubali hidden **au** listed) → channel kama Wachuuzi (listed) ina entry kwa timu — kulingana na modeli iliyopo.

## 5. Hali ya repo
Mabadiliko: mock.js · spacesRepository · spacesService · ChannelPage · SpacesBits · ChannelWorkspace (mpya) · WorkspaceOverview (mpya) · spaces.css · smoke.jsx (N13). **Hakuna commit** (ameamriwa: "Do not commit… without explicit authorization"). Dev server: `0.0.0.0:5173`.

---

# HATUA 2: Posts & Publishing Listing (2026-11-25)

## Kilichojengwa
- **`WorkspacePosts.jsx` (mpya)** — ndani ya Workspace Shell (hakuna shell/pya, hakuna route): kichujio cha **aina** (Zote/Chapisho/Tangazo/Tukio kwa idadi halisi), kichujio cha **hali** (Yaliyochapishwa/Yanayopangwa/Rasimu), **upangaji** (Mpya kabisa/Zamani zaidi/Zilizopendwa zaidi), **utafutaji wa shell** (header), count `X kati ya Y`, kadi + **vitendo vya ruhusa**: Fungua (halisi), Hariri (kiungo cha hatua inayofuata), Futa (manage:posts + **uthibitisho wa hatua mbili**, session halisi), **Tengeneza Chapisho** (kiungo cha editor — si editor hapa kwa amri).
- **Service:** `getWorkspacePosts(id, userId, {type,status,sort,q})` — vichujio/utafutaji/upangaji **hufanywa kwenye service** (si UI), hali za mwonekano: rasimu = mhusika/manage tu · zilizopangwa = publisher/Owner · denied/missing. `deleteWorkspacePost` = **manage:posts pekee**.
- **Data:** fixtures 2 mpya (vl6 `scheduled`, vl7 `draft`) — status zimepita mapper; Overview inachuja **yaliyotapishwa pekee** (shughuli/maudhui/`stats.posts`).
- **Wiring:** `section === 'posts'` → WorkspacePosts (placeholder ya posts imeondolewa — sehemu 8 zilizo bado placeholder).

## Majaribio (matokeo)
- **smoke N14 (26 asserts):** Owner 7 (5+1+1) · Admin yote7 + create · mdogo **5, canCreate=false, Hariri wake pekee** · denied/public-denied · vichujio aina=2/hali=1 · sort top→vl4 · q=ratiba→vl2 · no-match hali · **Futa:** juma `no-permission` → amina `deleted` → stats5→4 → kurejesha5 → Owner afrute vl7 → kurejesha · render: Tengeneza/lebo/majina halisi · mdogo hana Tengeneza.
- **Playwright:** `7 kati ya 7` · chips4+4 · sorts3 · Rasimu→1 · Tangazo→2 · top-sort→event · q=ratiba→1 · **Fungua** ✓ · Hariri toast ✓ · **Futa 7→6 + toast + reload→7** ✓ · mobile overflow0.
- **Gates:** build ✓ · smoke **606/606** ✓ · QA **39/39** ✓ · shots ws09–ws12 (PIL si tupu).

## UI preview VS data (Hatua 2)
- **Halisi:** orodha/idadi/vichujio/utafutaji/upangaji/hali/majina/maoni/hisia · Futa (session halisi, si DB) · hali za empty/no-match/denied/error.
- **UI preview:** **Hariri** na **Tengeneza Chapisho** = vifungo vya mpangilio (editor = hatua inayofuata — hakuna editor kwa amri) · hali `scheduled`/`draft` = fixtures za demo (kikao cha mock) · RLS/Supabase bado haijaunganishwa.

---

# HATUA 3: Member Navigation/Discovery (2026-11-25)

## Kilichojengwa
- **Member nav (private channel pekee):** `MEMBER_NAV` kwenye spacesService → `getChannel().tabs` = **Nyumbani · Machapisho · Mafunzo · Rasilimali · Wanachama · Kuhusu** (SpaceTabs **ile ile** — hakuna nav mpya). **Public channel = CHANNEL_TABS4 zilizopo** (Vilivyoteuliwa/Mapya/Media/Kuhusu) — public haibadiliki.
- **Sehemu halisi:** Nyumbani=featured (pane iliopo), Machapisho=feed iliopo (**hakuna redesign ya listing**), Kuhusu=dl iliopo; **Mafunzo**=hali halisi ("Hakuna mafunzo bado — hakuna data ya kubuni"); **Rasilimali**=ResourceRow + saveOffline halisi (vipLounge: 0 → hali tupu); **Wanachama**=MembersBlock (timu halisi3) + **note ya faragha** (hidden → orodha ya wanachama wa kawaida haijaonyeshwa kwa sheria iliopo; jumla 48 inaonyeshwa).
- **Manage Channel entry:** Simamia kwenye Top Bar (Stage1) + round-trip workspace→member view.
- **SpaceEmpty:** sasa inaonyesha `title`/`text` (additive — maombi yaliyokuwa yametupwa sasa yanaonekana).

## Majaribio (matokeo)
- **smoke N15 (16 asserts):** private tabs=6 · public tabs=4 (haibadiliki) · privateChannel/manageEntry · timu3 · rasilimali/kanuni halisi · faragha (members=team only + jumla48) · SpaceEmpty inaonyesha title/text · SpaceTabs render (private 6 vs public 4).
- **Playwright:** tabs `Nyumbani|Machapisho|Mafunzo|Rasilimali|Wanachama|Kuhusu` · default Nyumbani · Simamia→workspace→back ✓ · Mafunzo empty ✓ · Rasilimali bar "Rasilimali 0" (halisi) · Wanachama: timu3 + note "Orodha ya wanachama wa kawaida ni faragha…" · Kuhusu dl4 · Machapisho feed7 · **public: 4 tabs + entry=0** · mobile overflow0.
- **Gates:** build ✓ · smoke **622/622** ✓ · QA **39/39** ✓ · shots ws13–ws17 (PIL si tupu).

## UI preview VS data (Hatua 3)
- **Halisi:** nav (ruhusa), rasilimali+kuhusu+watu (rekodi halisi), faragha, feed, entry.
- **UI preview:** **Mafunzo = hali tupu ya kweli** (hakuna moduli ya mafunzo bado — Modéo/haifanyiki Stage3) · profile clicks (onOpenProfile) ni kiungo kilichopo · RLS/Supabase bado haijaunganishwa.

---

# HATUA 4: Master — Unified Listing · Engagement ON-OFF · Learning/Resources (2026-11-25)

## Kilichojengwa
### Engagement (config halisi — SI engine mpya)
- Rekodi: `spacesMeta[vipLounge].engagement = {reactions:true, comments:true, replies:false, sharing:true}` — **replies=OFF** kudhihirisha enforcement; **public = defaults ZOTE ON** (haibadiliki). Compose hu-merge defaults kwa kila channel.
- **Owner (manage:settings) pekee** anabadilisha: `spacesRepository.setEngagement` + `spacesService.setChannelEngagement` (Admin mirithi = `no-permission`).
- **Enforcement (4 uso):** ① **Feed ya channel** (FeedList→FeedItem→FeedActions: Penda/Maoni/Shirikisha+Tuma hufichwa) + **fullscreen viewer** (VideoReelViewer/ReelSlide) ② **Kadi za workspace** (hisia/maoni hufichwa) ③ **Paneli ya maoni** — majibu (reply buttons) hufichwa ④ **Settings UI** (vifungu halisi ON/OFF + reload baada ya mabadiliko).
- **Settings section** (`WorkspaceSettings.jsx`): kadi ya Usirikiano (Hisia/Maoni/Majibu/Kushiriki) + maelezo ya ukweli (public haibadiliki).

### Unified listing + learning/resources
- **`SpaceListing.jsx`** — template MOJA ya listing (vichujio cha aina + upangaji + utafutaji + kadi `psh-wsp`) — inatumika kwenye **Machapisho ya member** (private channel); **public = FeedList ile ile** (haibadiliki). Service: `getChannelListing` (yaliyotapishwa pekee — si timu) — vocab/sorts **zile zile** za workspace listing.
- **`ChannelLearning.jsx`** — mafunzo **halisi** kutoka content layer: warsha/replays za kategoria Mafunzo/Elimu (2: "Hisabati: sehemu" + "Warsha: kuanza Reels").
- **Resources** = ile ile ya Hatua 3 (ResourceRow + saveOffline halisi).

## Majaribio (matokeo)
- **smoke N16 (22 asserts):** engagement private {replies:OFF} · public zote ON · workspace engagement · Owner set/restore ✓ · **juma (Admin mirithi) = no-permission** · member listing 5 (si scheduled/draft) + kichujio + missing · learning ≥1 halisi · source guards (FeedActions/FeedList/FeedPanels hide logic) · render: settings switches 3ON+1OFF · listing count+search · **kadi za workspace ZINAFICHA hisia bila maoni**.
- **Playwright:** switches ON=3/OFF=1 · toggle → toast "IMEZWA" → kadi: **has hisia=false** · feed **Penda=0** (OFF) → kurudisha → **7** · **reply buttons=0** (replies OFF) · member listing `5 kati ya 5` + search `ratiba→1` · learning rows **2** · mobile overflow0.
- **Gates:** build ✓ · smoke **643/643** ✓ · QA **39/39** ✓ (bug ya `hide is not defined` kwenye ReelSlide ilirekebishwa) · shots ws18–ws23 (PIL si tupu).

## UI preview VS data (Hatua 4)
- **Halisi:** engagement config + yote manne ya enforcement · member listing (data halisi) · mafunzo (warsha halisi) · resources · Owner-only write.
- **UI preview:** mabadiliko ya engagement ni **kwenye session/mock** (Supabase/RLS bado haijaunganishwa — hakuna backend kwa amri) · reactions/maoni kwenye feed ni za session · `viewers` wa warsha ni takwimu za mock (si live).

---

# HATUA 5: Utambulisho — Personal / Channel / Hidden (2026-11-25)

## Kilichojengwa
- **Modeli:** `identityMode: personal | channel | hidden` — chaguo la **mtumiaji kwa channel** (session: `contentRepository.getIdentityMode/setIdentityMode`) + **kwa post** (`addPost` huchukua `identityMode` + `spaceId`).
- **Settings (WorkspaceSettings):** kadi **"Utambulisho wa Kuchapisha"** — chaguo3 (Binafsi/Chaneli/Siri) + maelezo → `spacesService.setIdentity` + toast.
- **Composer (ComposerPanel iliopo — SI editor mpya):** kwa **private channel pekee** → safu ya **"Chapisha kama"** (radio3) → post ina `identityMode`. Public = hakuna mabadiliko.
- **Display (listing):** `getChannelListing` + `getWorkspacePosts`: identity=channel → mwandishi = **jina la channel**; hidden → **"Mwanachama wa kibinafsi"**; personal = kawaida.

## Majaribio (matokeo)
- **smoke N17 (10 asserts):** default personal + chaguo3 · set/get/change + hali isiyo halali · addPost na identityMode/spaceId · **listing: channel → "PasiHai VIP"**, **hidden → "Mwanachama wa kibinafsi"** · composer source guard ("Chapisha kama") · settings render (chaguo3).
- **Playwright:** settings chaguo3 + toast "Utambulisho: Chaneli — imehifadhiwa" · composer chips **3** (private) · post mpya → kadi: **`PasiHai VIP`** kama mwandishi ✓ · shots ws24–ws26 (PIL sd 15–22).
- **Gates (final):** build ✓ · smoke **653/653** ✓ · QA **39/39** ✓.

## UI preview VS data (Hatua 5)
- **Halisi:** chaguo+save (session), post na identityMode, display kwenye listings, public=haibadiliki.
- **UI preview:** identity ni **session/mock** (Supabase/RLS bado haijaunganishwa kwa amri) · kwenye **feed ya umma (home)** post za identity bado zinaonyesha mwandishi wa kawaida (mapekee: listings za channel/workspace) — hii ni kufuata.

# JUMLA YA HATUA 1–5 (FINAL)
- **Gates:** build PASS · **smoke 653/653** · **QA 39/39** · Playwright 5 rounds (workspace/posts/nav/engagement/identity) bila PAGE-ERROR · shots **ws01–ws26** (PIL non-blank).
- **Hakuna commit** (kwa amri) · branch `release/pasihai-ui-ux-20261123` · dev server `0.0.0.0:5173`.
- **Public haibadiliki** (tabs4, feed default, engagement defaults ON, hakuna entry).
- **UI preview vs halisi:** kila ripoti ya hatua hapo juu ina sehemu yake; muhtasari: data halisi = members/posts/ruhusa/activity/resources/learning/engagement config/display rules; UI preview = placeholders za sehemu 8 (moduli zinazofuata), mhariri/kuunda (editor = mpangilio), RLS/Supabase (mock session pekee).
