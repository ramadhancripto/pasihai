# Ukaguzi: Channel Creation → mwisho wa kazi

Tarehe: 2026-11-24. Njia: kusoma msimbo wa sasa, si kurudia ripoti za zamani.
Hakuna commit, push, merge, deploy, wala migration mpya katika ukaguzi huu.
Majaribio ya Playwright ya channel/studio **hayakurudiwa** katika zamu hii. Nambari za smoke za ripoti za zamani (653, 720, 721) si hali ya sasa.

Msingi wa uamuzi: skrini ipo ≠ kipengele kimekamilika. JSON iliyohifadhiwa ≠ utekelezaji. Safu ya hosted ipo ≠ programu inaandika safu hiyo.

## Muhtasari

| Eneo | Skrini | Inatekelezwa baada ya kuunda | Live (Supabase) |
|---|---|---|---|
| Private Channel wizard | Kurasa 1–8 + Quick | **Hapana** — `privateConfig` inaandikwa, haisomwi | Insert ya spaces pekee. Config haingii DB |
| Public Channel wizard | Kurasa 1–8 + Quick | **Sehemu** — aina za composer tu | `public_config` haandikwi na app, ingawa safu 038 ipo hosted |
| Workspace / Creator Studio | Sehemu 5 za 11 | Mock/session | Njia mpya = `LIVE_NOT_IMPLEMENTED` ikiwa method haipo live |
| Community creation + control | Zippo kwenye mock | Session/mock | `community_config` haandikwi na `createSpace` ya live |
| Group creation | Hatua 10 | Sehemu (chat/send) | 043 **haijawekwa hosted** |
| Group governance + Module 19 | Workspace ipo | Mock + maneno | 044 **haijawekwa**. Hakuna skana |

## 1. Private Channel — uundaji

Faili: `src/components/privateChannel/` (Page1–8, Quick, `pcOptions`, draft).

Inayofanya kazi kwenye mock:

- Jina, handle, maelezo, kategoria, picha (preview). Ukaguzi wa handle unatumia `checkUsernameAvailable` — **watumiaji tu**, si handles za channel. Public inatumia `checkChannelHandleAvailable`. Hii ni pengo halisi.
- Kuunda kunapita `spacesService.createSpace`. Mock huhifadhi `isPrivateChannel` na `privateConfig`.
- Faragha mbaya inapunguzwa kuwa `visibility`: hidden → haionyeshwi hadi mwaliko; listed → ombi. Hii ni sheria ya `spacesRepository.join`, si ya `privateConfig`.

Haijasomwa popote baada ya kuandikwa (`privateConfig` inaonekana tu kwenye Page7 na store):

- Nani anaalika, muda wa kiungo, maswali ya maombi, kikomo, muda wa uanachama
- Orodha ya wanachama, kuonekana kwa wasifu, ujumbe wa karibu
- Timu ya admin/moderator na ruhusa zao (`adminIds` / `modIds` haziandikwi kama `space_members`)
- Mamlaka ya kuchapisha, aina za maudhui, ratiba, pin, kuhariri, kufuta
- Maoni, hisia, kushiriki, kutaja, uchujaji, kuripoti, kuzuia

`contentTypes`, `publishAuthority`, na `commentPerms` hazisomwi nje ya wizard.

Live `supabaseSpacesRepository.createSpace` inaandika: jina, slug, aina, maelezo, muundaji, visibility (`hidden` → `private`), avatar, cover, na owner. **Haandiki** `privateConfig`, `join_mode`, wala `public_config`.

## 2. Public Channel — uundaji

Faili: `src/components/publicChannel/` (Page1–8, Quick).

Inayofanya kazi kwenye mock:

- Handle inakaguliwa dhidi ya watumiaji na channel.
- `publicConfig` huhifadhiwa kwenye mock.
- Aina za maudhui (`formats`) zinafikia composer: kitufe kinazimwa ikiwa aina haipo. Hii ni UI + `getPostingRights`. `feedService.createPost` **haikagui** `formats`. Maoni ya msimbo yanasema hakuna uthibitisho wa server.
- Maombi ya admin (`pendingInvites`) yanaonekana kama kazi kwenye Overview. **Hayaandikwi** kwenye `space_members` pending.

Hayajasomwa nje ya wizard (utafutaji tupu):

- `discoverHome`, `discoverSearch`, `channelPreview`, `externalLinks`
- `guestAccess`, `followPolicy`, `viewerAccess` (isipokuwa kubadilisha visibility kuwa `public` au `listed` wakati wa kuunda)
- `blockingScope`, `publicationModeration`, `commentsModeration`, `viewCounts`, `feedLayout`
- Kitambulisho cha owner (Channel / Personal / Hidden) hakifichi mwandishi kwenye seva

Gundua inaonyesha `visibility === 'public'` tu. Kuzima “Home” au “Search” kwenye wizard **hakuondoi** channel kwenye orodha — bendera hizo hazisomwi.

Hosted 038 (2026-11-26, kwenye kichwa cha migration) imeongeza `publication_state` na `public_config`. Programu **haiandiki** safu hizo. `grep public_config` kwenye `src` = 0.

## 3. Components na controls baada ya kuunda

### Workspace (`ChannelWorkspace.jsx`)

| Sehemu | Hali |
|---|---|
| Overview | Imeunganishwa. Takwimu kutoka rekodi. Matazamaji = `—` (hakuna matukio) |
| Posts & Publishing | Orodha, vichujio, kufuta kwenye session. Hariri = taarifa, si kihariri. Ratiba = rekodi, hakuna worker |
| Audience | Orodha ya wafuatiliaji wa session, zuio la session. Historia ya ukuaji haipo. Export haipo |
| Analytics | Jumla za hisia/maoni. Views, reach, impressions, traffic, watch-time = haipatikani, si sifuri bandia |
| Settings | Usirikiano + utambulisho wa kuchapisha tu. Sera za wizard hazihaririwi hapa |
| Announcements, Members, Join Requests, Admin Team, Resources, Moderation | **Placeholder** (`psh-ws__soon`). Nav inaonekana kwa ruhusa, ukurasa haupo |

Shell inafunguka kwa private na public ikiwa mtu ni Owner/Admin. Mwanachama anakataliwa kwenye service ya mock. Hii si RLS.

### Ukurasa wa mwanachama (`ChannelPage`)

- Private: Nyumbani, Machapisho, Mafunzo, Rasilimali, Wanachama, Kuhusu.
- Public: tab 4 za zamani.
- Mafunzo = rekodi zilizopo za warsha, au hali tupu. Si moduli mpya ya kozi.
- Rasilimali = `saveOffline` iliyopo. Inaweza kuwa 0.

### Creator Studio C1–C4

Imejengwa juu ya workspace ile ile. C5–C9 **hazikuwa** kwenye kazi hiyo, na hazipo.

Kinachokosekana hata ndani ya C1–C4:

- Kihariri cha chapisho
- Worker ya ratiba
- Upload ya media (Cloudinary haina `.env`)
- Export CSV/PDF
- Matukio ya watazamaji
- Njia ya live kwa `channelFollows` / `channelBlocks` / `publicConfig`

`src/pages/CreatorStudio.jsx` (studio ya kibinafsi) haikuguswa. Si workspace ya channel.

## 4. Jumuiya (baada ya channel)

Uundaji wa hatua 1–10 na mfumo wa udhibiti (sehemu 20) vipo kwenye **session/mock**. Majaribio ya awali yalipita kwenye hali hiyo (community platform 96/96 katika zamu iliyopita).

Haijakamilika:

- `supabaseSpacesRepository.createSpace` haandiki `community_config` wala `join_mode`, ingawa 042 ipo hosted.
- Hakuna sera mpya za RLS zinazosoma JSONB ya 042.
- Uwepo mtandaoni na tarehe za kujiunga vinatoka mock/session, si presence ya kweli.
- Machapisho ya video/media ya Jumuiya hayakuwa sehemu ya ombi hilo.
- Faragha ya kikundi **haijafungwa** na Jumuiya mama (uamuzi wa baadaye kwenye GroupWizard). Ripoti ya zamani iliyosema “privacy lock” si hali ya msimbo wa sasa.

## 5. Vikundi

Hatua 1–10 za uundaji zipo. Hatua 2 na 4 zilikuwa fupi kwa sababu spec haikupastewa — zimewekwa alama **partial** kwenye `docs/GROUP_CREATION_STAGES_REPORT.md`.

Sehemu:

- Sera ya chat inakataa baadhi ya maandishi kwenye mock. Vitufe vyote vya kuambatisha havifichwi.
- Arifa: `shouldDeliver` haiko kwenye njia ya kutuma.
- 043 imewekwa **local** (`pasihai_fresh`) tu. Hosted bado haijaidhinishwa. Kuunganisha app ya Supabase si idhini.

## 6. Utawala wa kikundi na maudhui nyeti

Engine moja ipo (`groupGovernance.js` + huduma + skrini). Majaribio 36/36 ni mock/service, si hosted.

Haijakamilika:

- 044 haijawekwa popote live.
- Idhini inatekeleza `group.members.remove` pekee.
- Toleo ni orodha, si rollback inayorudisha hali.
- Module 19 ni maneno (`password:`, maneno machache ya kudhuru, kiungo kimoja cha wizi). Si skana ya picha, video, sauti, wala AI.
- Gallery, downloads, na preview za arifa hazina URL fupi wala kuficha media iliyozuiliwa.
- Bendera ya Owner haizimi sheria za maneno. Hilo ni kweli. Haimaanishi ulinzi kamili.

## 7. Nje ya uwezo wa sandbox hii (usiitake kama kazi iliyokamilika)

| Jambo | Kwa nini |
|---|---|
| Upload kamili ya picha | Hakuna `VITE_CLOUDINARY_*`. Kosa la wazi ni sahihi. Kubuni mafanikio si |
| Hesabu za watazamaji, reach, watch-time | Hakuna jedwali la matukio. Nambari bandia zimekataliwa |
| Skana ya picha/video/sauti/malware | Hakuna modeli wala bomba la media. Maneno si classifier |
| Ulinzi wa picha za skrini | Haiwezekani kuudai. Havijajengwa |
| Kuweka 043/044 hosted | Haijaidhinishwa. App ya Supabase kuwa ON si idhini |
| Ratiba inayochapisha yenyewe | Hakuna worker. Timer ya kivinjari itadanganya |
| Orodha ya wafuatiliaji live | `002_follows` ni wasifu→wasifu, si channel |
| Zuio la channel live | Jedwali 008 ni la jukwaa. `scope` ya channel haipo kwenye njia ya live |

## 8. Kinachoweza kukamilishwa, na hakijafanywa

Hiki si “nje ya uwezo”. Ni kazi iliyobaki:

1. Kusoma `privateConfig` / `publicConfig` kwenye join, orodha, maoni, na kuchapisha — si kuhifadhi tu.
2. Live `createSpace` iandike safu zilizopo (038 `public_config`, 042 `community_config`) badala ya kuzitupa.
3. Mialiko iwe `space_members` pending, si orodha ya JSON.
4. Kurasa 6 za workspace zilizo placeholder.
5. `createPost` ikatae aina ambayo composer inaizuia.
6. Handle ya private ikague channel handles pia.
7. Migration 044 + trigger ya maneno kwenye ujumbe — baada ya idhini ya hosted.

## 9. Usisoma ripoti za zamani kama hali ya sasa

- `PUBLIC_CHANNEL_REPORT.md` inasema Kurasa 1–7 “zimekamilika” na 038 haijatekelezwa. Skrini zimekamilika. Utekelezaji haujakamilika. 038 sasa ipo hosted, lakini app haiandiki safu.
- `PRIVATE_CHANNEL_WORKSPACE_STAGE1.md` inasema sehemu 9 ni placeholder. Baadaye Audience, Analytics, na Settings ziliunganishwa. Sita bado ni placeholder.
- `CREATOR_STUDIO_REPORT.md` inasema C1–C4 zimepimwa kwenye mock. Hilo bado kweli kwa mock. Si live.
- `COMMUNITY_PLATFORM_DELIVERY_REPORT.md` inasema 042 imewekwa hosted. Kweli kwa safu. Programu bado session/mock.
- `GROUP_GOVERNANCE_REPORT.md` ndiyo iliyo karibu zaidi na msimbo wa sasa.

Hakuna commit. HEAD bado `e4aacb9`.
