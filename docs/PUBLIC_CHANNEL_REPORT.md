# PASIHAI PUBLIC CHANNEL — RIPOTI YA UTEKELEZAJI

**Tarehe:** 2026-11-24 · **Tawi:** `release/pasihai-ui-ux-20261123` (hakuna commit/push/merge/deploy)
**Hali:** Kurasa 1–7 + Quick Setup/Polish **ZIMEKAMILIKA** · Gates zote ZIMEPITA

## 1. Kilichojengwa (inspection kwanza → uliopo ulirejeshwa, hakuna kubaki)

| # | Kipengele | Utekelezaji |
|---|---|---|
| P1 | **Identity** | Jina (3–60) · @handle (3–24 · availability sequence-guarded450ms · auto-suggest hadi mmiliki ahakikishe) · description **OPTIONAL** (counter300) · kategoria8 za brief **REQUIRED** (metadata tu) · picha (type/size validate + preview + replace/remove) · live preview |
| P2 | **Access & Discovery** | Everyone(default)/Members · **Follow Is Optional (default)** · discovery4 ON default · guest View Only(default)/Interact · preview HAIWEZI kudai following required |
| P3 | **Owner & Admin Team** | Creator=Owner (locked) · identity Channel(default)/Personal/Hidden (hidden≠anonymous — seva hubaki mmiliki) · Add Admins **Later(default)**/Now → lookup halisi + preset Content/Moderation/Full → **pending-until-accept** (hakuna role active) + notification record |
| P4 | **Publishing** | Owner Only(default)/Owner+Authorized · formats7 (**Polls OFF default**) · scheduling ON default · Mixed(default)/Sections (**presentation only**) · disabled formats backend-enforced · content haipotei |
| P5 | **Engagement** | Reactions/Comments/Sharing 3-state (Everyone default) · replies ON + Threaded(default)/Flat · bookmarks ON(private) · views Public(default)/OwnerAdmin/Hidden · **dependency: comments OFF → replies INACTIVE (thamani haifutwi)** · hakuna chat |
| P6 | **Safety** | Moderator=Owner+Authorized Admins(default) · filtering/spam/reporting/blocking **ON default** · blocking **channel-only (locked)** · publish-now-moderate-after(default) · comments auto+reports+moderators(default) · hakuna safety system mpya |
| P7 | **Review & Create** | Sehemu6 + **Edit** (draft moja) · thamani **HALISI** kutoka draft (si preview) · confirmation **1** → Create disabled · ukaguzi wa mwisho wa handle · **create MOJA** (createdId+busy guard) · error salama + draft haipotei · post-create → Page8 |
| P8 | **Created** | Record halisi (`publicChannelCreated`) · "Open channel & members" → Spaces · "No sample content" (ukweli) |
| Q | **Quick Setup/Polish** | Quick primary (1→defaults→review) + **Advanced disclosure** · stepper **7 daima** (quick: dot1 active, dots2–6 defaults-state zinapofungua advanced) · draft save/resume (storage) · skip≠OFF (defaults = mapendekezo, si OFF) · hakuna overwrite ya selection · UI light/Inter/#18A982 (psh-pcw CSS iliyopo) |

**Mlango:** CreatePanel → Channel → `SelectChannelType` (Public → wizard · Private → private wizard) · Spaces FAB → Channel → **`onChannelType`** → `create-channel-type` (njia ya jadi ya SpaceWizard channel **IMEONDOLEWA**).

## 2. Kilichorejeshwa (hakuna mifumo mipya)

`PcUi` (PcSection/Options/Toggle/Status) · `private-channel.css` global · `storage` util · `accountService` (validate/normalize/check) · `spacesService.uploadChannelImage/createSpace` · `space_members.status='pending'` (invitations) · `activityRepository.pushNotification` (additive) · `identityRepository.findUserByUsername/searchUsers` · engagement/moderation/report infra · `getCreateModel` types **hakubadilishwa** (N9/N19).

**Additive (seva):** `spacesRepository.isHandleTaken` + duplicate-handle rejection + `isPublicChannel/publicConfig` block + session-restore · `supabaseSpacesRepository.isHandleTaken` + `avatar_url` + visibility `hidden→private` (DB haikubali 'hidden') · `accountService.checkChannelHandleAvailable` (users **na** channel handles) · `Spaces.jsx` panel keys `create-channel-type`/`create-private-channel`.

## 3. Gates ZILIZOTEKELEZWA (matokeo halisi)

| Gate | Matokeo |
|---|---|
| `vite build` | **PASS** |
| `npm run smoke` (N20 + zote) | **720/720** (671 zamani +49 N20) |
| `node scripts/ui-reel-comments-check.mjs` | **39/39** |
| `node scripts/verify-public-channel.mjs` (Playwright) | **81/81** |
| `node scripts/verify-hubs.mjs` (regression) | **21/21** |

**N20 (smoke):** defaults22 · validators P1–P6 · description optional · dependency replies · draft roundtrip+scrub+clear · handle uniqueness (users/channel/priv/duplicate rejection) · `publicConfig` stored · pending-until-accept · notification push · render Pages1–7+Quick+Wizard · architecture guards (hakuna mock import · PcUi rejeleo).

**Playwright (81):** quick/advanced stepper · handle auto-suggest + available/taken (channel entity `@pasihai.updates`) · upload validation (type reject ✓ · preview ✓) · defaults P2–P6 (zote kwa data) · invite pending · Polls OFF→ON + Sections · replies dependency roundtrip · draft resume baada ya reload · Page76 sections+Edit roundtrip · Create gate → **create MOJA** → Page8 → record → **navigation → Spaces** → reopen → created screen (idempotent) · entry FAB → SelectChannelType · **hakuna console errors**.

**Shots (15):** `docs/shots/public-channel-20261124/pc01–pc14` (fullPage; PIL/ASCII imekaguliwa — wizard rendered, hakuna blank).

## 4. Supabase (inspect READ-ONLY · hakuna kitu kilitekelezwa)

Project `lbcpacijbiukqcpkfktp` (Pasihai · PG17 · ACTIVE_HEALTHY) — safu14 za `spaces` · **`spaces_slug_key UNIQUE`** (handle uniqueness = slug) · slug CHECK `^[a-z0-9-]+$` · RLS **IMEWASHWA** (4 policies) · type CHECK bado ina **'hub'** (037 haijatekelezwa live — si kazi ya 038) · **HAKUNA** `publication_state`/`public_config`.

**`supabase/migrations/038_public_channel.sql` = FILE + PLAN PEKEE — HAIJATEKELEZWA.** Yaliyo ndani: safu2 mpya · `spaces_select_visible` + draft-invisibility · trigger owner-only config · rollback notes · invitations = `space_members` pending (schema ipo). **RLS mpya HAIKO live** — inasubiri idhini.

## 5. Ukweli wa hali halisi (honest notes)

- **Cloudinary credentials hazipo sandbox** (hakuna `.env`) → hatua ya mwisho ya picha hutoa `ValidationError` halisi + retry (local preview inabaki) — **sawia na Private Channel flow**; Page1/7 zinaonyesha error kwa uwazi. Upload kamili inahitaji `VITE_CLOUDINARY_CLOUD_NAME` + `UPLOAD_PRESET`.
- **Mock = fidelity kamili** (draft, publicConfig, created record, session restore). **Live mode:** hadi 038 itakapotumika, `public_config`/`publication_state` haingii DB (safu hazipo); slug/handle uniqueness tayari inafanya kazi live kupitia `spaces_slug_key`.
- **Handle ↔ slug:** app inaruhusu `. _` — supabase repo inasafisha `[^a-z0-9]+ → '-'` (k.m. `@pasihai.updates` → slug `pasihai-updates`); unique index ndiyo ulinzi wa mwisho; `isHandleTaken` live inalinganisha slug.
- **Invitations:** draft `pendingInvites` (UI + publicConfig) — uandikishaji halisi wa `space_members(role='admin', status='pending')` ni hatua ya post-create live (schema tayari ipo; hakuna table mpya).
- Hakuna Private Channel iliyobadilishwa (verify-hubs 21/21 + smoke zilizopita) · hakuna chat/DM · following haijawahi required · hakuna commit/push/merge/deploy.
