# PasiHai — Mwongozo wa Mfumo wa UI

**Kwa:** UI / Product Designer
**Tarehe:** 2026-11-22
**Aina:** Waraka wa mfumo uliopo sasa — si pendekezo la muundo mpya

> **Kusoma kwanza:** kila kitu hapa ni **kilichopo tayari** kwenye msimbo.
> Tunataka uboreshe kile kilichopo, si kuanza upya. Kila ukurasa una
> picha zake kwenye `docs/screenshots/ui/`.

---

## 1. PasiHai ni nini (kwa mtazamo wa muundo)

PasiHai ni **jukwaa la mawasiliano lenye mzizi wa kijamii**, linalolenga
Tanzania na Afrika Mashariki. Si clone ya Instagram wala WhatsApp — ni
mchanganyiko maalum:

| Kanuni | Maana kwa muundo |
|---|---|
| **Kiswahili kwanza** | Lebo, vitufe, makosa — zote kwa Kiswahili. Hii si tafsiri ya app ya Kiingereza. |
| **Mawasiliano kabla ya maudhui** | Chat ni rafiki wa kwanza wa mtumiaji, si tab ya pili. |
| **Data nafuu** | Watumiaji wengi wako kwenye bundles. Picha zisizozidi 100 kB ni kigezo. |
| **Inafanya kazi bila mtandao** | Kuna hali za "sync", relay ya karibu, na foleni ya offline. UI lazima ionyeshe hali hizi kwa uaminifu. |
| **Uaminifu wa hali** | App haisemi "imefanya kazi" ikiwa haikufanya. UI haipaswi kuficha uzembe wa mtandao. |

**Mtandao ni sehemu ya design, si hitilafu.** Hali ya "Sync" / "Local Mesh
inatumika (bila data)" inaonekana kwenye skrini — designer anapaswa
kuifanya ionekane ya kupendeza, si ya kutisha.

---

## 2. Mfumo wa rangi — vyanzo halisi

Nyumbani kwa rangi ni **`src/styles/tokens.css`**. Usibuni rangi mpya;
tumia hizi.

### Rangi za msingi (light)

| Token | Thamani | Matumizi |
|---|---|---|
| `--c-green` | `#18a982` | Rangi ya bidhaa, vitufe vikuu, hali ya "hai" |
| `--c-green-600` | `#149174` | Hover / shinikizo |
| `--c-green-700` | `#0f7a61` | Maandishi kwenye mandhari mepesi |
| `--c-green-soft` | `#eaf8f3` | Mandhari ya chip / pill |
| `--c-blue` | `#3b82f6` | Taarifa, viungo, hali ya kikundi |
| `--c-gold` | `#d4a72c` | Tahadhari, "bado", alama za hub |
| `--c-error` | `#dc2626` | Makosa, uharibifu |

### Maandishi

| Token | Thamani | Matumizi |
|---|---|---|
| `--t-1` | `#17201d` | Maandishi makuu |
| `--t-2` | `#66736e` | Maandishi ya pili (timestamp, maelezo) |
| `--t-3` | `#8b9793` | Maandishi hafifu (placeholder) |

### Nyuso (surfaces)

`--bg` `#ffffff` · `--bg-subtle` `#f7faf9` · `--bg-hover` `#f1f6f4` ·
`--bg-sunken` `#eef3f1` · `--line` `#e7eeea` · `--line-2` `#d9e3de`

### Rangi za avatar

Kuna **paleti 6 zilizochaguliwa**, sio rangi za nasibu:

| Jina | Background | Foreground |
|---|---|---|
| green | `#eaf8f3` | `#0f7a61` |
| blue | `#edf4fe` | `#1d4ed8` |
| gold | `#fbf3e0` | `#8a6d18` |
| teal | `#e6f5f7` | `#0d6a76` |
| plum | `#f3eefb` | `#6b48b8` |
| clay | `#fbefe9` | `#a2532c` |
| slate | `#eef1f4` | `#4b5661` |

Avatar haitumii picha kila wakati — herufi mbili za jina (k.m. "AS" kwa
Amina Said) ndizo mfumo wa msingi. Hii ni kwa sababu ya data nafuu.

---

## 3. Dark mode — "Obsidian Kinetic"

**Ipo na inafanya kazi.** Rangi:

| Token | Thamani |
|---|---|
| `--c-green` | `#44f3a9` (kijani cha neon, sio kijani cha light) |
| `--bg` | `#10141a` |
| `--bg-subtle` | `#181c22` |
| `--bg-elevated` | `#262a31` |
| `--bg-sunken` | `#0a0e14` |
| `--c-blue` | `#98cbff` |
| `--c-error` | `#ffb4ab` |

**Muhimu kwa designer — kuna tatizo moja la sasa:**

`useTheme()` inaanza na `'light'` **bila kujali mipangilio ya kifaa**, na
inaweka `data-theme="light"` kwenye `<html>`. Matokeo: mtumiaji mwenye
simu iliyowekwa dark **haioni dark** hadi abonyeze kitufe cha mandhari.

Hii ni uamuzi ulioandikwa kwenye msimbo ("Mandhari ya kwanza ni MWANGA"),
lakini kama designer unaona ni kosa — sema, tunaweza kuibadilisha kuwa
`'system'` kwa default. **Picha za dark mode kwenye folda zilizochukuliwa
kwa kuweka chaguo la mtumiaji kwa mkono.**

---

## 4. Typography

| Kitu | Thamani |
|---|---|
| Font ya UI | **Inter** (self-hosted, latin + latin-ext) |
| Font ya vichwa | **Inter Tight** |
| Ukubwa | 11, 12, 13, 14, 15, 16, 18, 20, 22, 26, 32 px |
| Urefu wa mstari | 1.2 (tight), 1.35 (snug), 1.5 (normal), 1.65 (relaxed) |

Font zote zinatumwa na app (`/fonts/*.woff2`) — **hakuna Google Fonts**,
kwa sababu ya data na faragha. Ukihitaji font nyingine, lazima iwe
self-hosted.

---

## 5. Nafasi, pembe, vivuli

| Kundi | Thamani |
|---|---|
| Nafasi | 4, 8, 12, 16, 20, 24, 32, 40 px (`--s-1` … `--s-10`) |
| Pembe | 6, 8, 12, 16, 20, 999 px (`--r-xs` … `--r-full`) |
| Vivuli | `--sh-1` hafifu · `--sh-2` kadi · `--sh-3` overlay |
| Kadi | `--card-r: 12px`, `--card-pad: 12px`, `--card-gap: 8px` |

Vivuli ni **vya hila kwa makusudi** (`rgba(23,32,29,0.05)`). PasiHai
inatumia mipaka (`--line`) zaidi ya vivuli.

---

## 6. Mpangilio wa shell

```
┌──────────────────────────────┐
│ Header  (56px / 60px desktop)│  ← nembo, taarifa, wasifu, hamisha, ⋮
├──────────────────────────────┤
│                              │
│  Route content               │  ← Home / Chat / Gundua / Spaces / Business
│  (max-width: 640px)          │
│                              │
├──────────────────────────────┤
│ BottomNav (60px)             │  ← 5 routes, mobile
└──────────────────────────────┘
```

- **Mobile:** bottom nav yenye routes 5.
- **Desktop (≥1024px):** nav inaondoka chini na kuwa **centered pill** juu
  ya content (angalia `13-chat-thread-desktop.png`).
- **Chat pekee** ina header yake fupi — mazungumzo ni skrini nzima.

---

## 7. Routes tano — na hali yake halisi

Hii ni sehemu muhimu kwa designer: **usibuni kitu ambacho hakipo.**

| Route | Lebo | Lengo | Hali halisi |
|---|---|---|---|
| `home` | Home | Kutazama | **Inafanya kazi** — feed, poll, status, quick create, reels |
| `chat` | Chat | Mawasiliano | **Inafanya kazi** — inbox, direct, groups, media, replies |
| `gundua` | Gundua | Kugundua | **Inafanya kazi** — kategoria, ramani, watu, biashara, channels |
| `spaces` | Spaces | Kushiriki | **Inafanya kazi** — hubs, channels, jumuiya, nafasi zangu |
| `business` | Business | Kuendesha | **PLACEHOLDER** — hakuna backend. Ni orodha ya vipengele vilivyopangwa |

Pia zipo (zisizo kwenye nav):
- **Creator Studio** (`#studio`) — studio ya maudhui, inafanya kazi
- **Style Guide** (`?guide=1`) — ukurasa wa ndani wa mfumo
- **Local Relay Lab** (`#relay-lab`) — zana ya majaribio ya offline

---

## 8. Kila ukurasa — maelezo ya muundo

### 8.1 Home — `01-home.png`

**Vipengele vinavyoonekana:** nembo ya PasiHai, bar ya juu yenye
taarifa/wasifu/hamisha/⋮, kadi ya kuunda (＋, →), utafutaji, viwilo
("Kwa ajili yako", "Reels", "Friends"), kadi ya "Nini kinaendelea?",
feed ya machapisho, poll yenye asilimia, bottom nav.

**Mambo ya kuzingatia:**
- Poll inaonyesha **asilimia + "Inaongoza"** — sio rangi pekee.
- Kila chapisho lina aina ya mtumiaji ("Mtu", "Rafiki") kama chip.
- Hali ya "imefichwa" inaonekana kwa ikoni ya jicho.

### 8.2 Chat — `02-chat-inbox.png`, `03-chat-thread.png`, `04-chat-group.png`

**Inbox:** kichwa "Chat" + chip ya "Sync", utafutaji, vichujio
(Zote 6 / Direct 3 / Vikundi 3 / Haijasomwa 2), orodha ya mazungumzo
yenye: avatar, jina, alama ya kikundi, ujumbe wa mwisho, muda,
idadi ya hazijasomwa.

**Thread ya Direct:** kichwa chenye avatar + jina, ujumbe wenye
viputo, **ticks za kusomwa** (✓ moja = imefika, ✓✓ = imesomwa),
composer yenye kiambatisho + media + "Andika ujumbe" + tuma.

**Thread ya kikundi:** kama Direct, lakini pia ina:
- **Majibu (replies)** yenye nukuu ya ujumbe asilia
- **Reactions** chini ya ujumbe (❤ 12 👍 19)
- **Kadi za Space** zilizopachikwa ("IMECHAPISHWA KUTOKA SPACES")
- **Kiambatisho cha faili** (PDF yenye ukubwa na aina)
- **Hali ya ujumbe** ("Wewe → Kikundi "Wakulima Dar"")

**Muhimu:** kuna alama `29/36` — hii ni **idadi ya waliouona** kwenye
kikundi. Designer anapaswa kuifanya iwe wazi zaidi.

### 8.3 Gundua — `05-gundua.png`

**Vipengele:** utafutaji + kichujio, kadi 4 kubwa (Mchanganyiko 42,
Friends 12, Channels 5, Live 6), "Kategoria" yenye gridi ya 2×5
(Biashara, Watu, Vikundi, Public Hubs, Communities, Channels, Friends,
Ongeza Rafiki, Live, Mchanganyiko), "Karibu nawe" yenye ramani.

**Ramani** ni mchoro wa kimkakati (gridi + dots), si Google Maps.

### 8.4 Spaces — `06-spaces.png`

**Vipengele:** kichwa + kitufe cha kuunda (＋), utafutaji, toggle
(Hubs & Jumuiya / Channels), vichujio (Zote 6 / Nafasi Zangu 4 /
Karibu Nami / Nipya Kwangu), **kadi za nafasi** zenye: banner ya aina
(HABARI / HUB / JUMUIYA), rangi ya aina (dhahabu = hub), jina,
"Channel yako" chip, idadi ya wafuatiliaji, @handle, na kitufe cha
hatua (Fungua → / ＋).

### 8.5 Business — `07-business.png`

**Hii ni placeholder halisi.** Inaonyesha kwa uwazi:
"Business bado haijakamilika" + orodha ya vipengele vilivyopangwa
(Bidhaa na huduma, Wateja, Oda na maombi, Matangazo, Ufuatiliaji wa
kazi, Channel ya biashara).

**Kwa designer:** hii ni fursa. Unaweza kupendekeza muundo wa Business
bila kuogopa kuvunja kitu — hakuna kinachofanya kazi bado. Lakini
**usiseme imekamilika** kwenye design; tunaweka hali ya "Bado".

---

## 9. Vipengele vya mfumo (component vocabulary)

Tumia hizi, usibuni mpya:

| Component | Faili | Matumizi |
|---|---|---|
| `Chip` / pill | `src/components/ui.jsx` | Vichujio, aina ya mtumiaji |
| `Avatar` | `src/components/ui.jsx` (`size` default 40, `shape`, `badge`) | Herufi + rangi ya paleti |
| `Button` | `src/components/ui.jsx` | primary / secondary / ghost |
| `Sheet` | `src/components/Sheet.jsx` | Panel inayopanda chini |
| `BottomNav` | `src/components/BottomNav.jsx` | Routes 5 |
| `Header` | `src/components/Header.jsx` | Bar ya juu |
| Chat bubbles | `src/components/chat/Thread.jsx` | Viputo, ticks, replies |
| Feed cards | `src/components/feed/FeedItem.jsx` | Machapisho |
| Space cards | `src/components/spaces/SpacePanels.jsx` | Kadi za nafasi |

---

## 10. Hali ambazo UI lazima ionyeshe

Hizi si "edge cases" — ni sehemu ya bidhaa:

| Hali | UI inasema nini |
|---|---|
| Bila mtandao | "Local Mesh inatumika (bila data)" |
| Inasubiri sync | Chip ya "Sync" + dots |
| Ujumbe haujatumwa | Tick moja au alama ya saa |
| Ujumbe umesomwa | ✓✓ |
| Haijasomwa | Idadi kwenye duara |
| Kosa | Ujumbe wazi kwa Kiswahili, sio "Error" |
| Kipengele hakipo | "bado haijakamilika" + orodha ya kilichopangwa |

**Kanuni:** UI haipaswi kuonyesha mafanikio ya uongo. Kama kitu
hakikufanyika, sema.

---

## 11. Accessibility — matokeo ya kipimo halisi

Kipimo kilifanyika kwa Playwright kwenye skrini zote tano, light na dark,
kwa `getComputedStyle` na formula ya WCAG 2.1 (contrast ya maandishi
dhidi ya background halisi iliyopangwa chini yake).

**Matokeo: aina 39 za hitilafu** (light 29, dark 10). Ripoti kamili iko
`docs/A11Y-CONTRAST-FINDINGS.md`; unaweza kurudia kipimo kwa
`node scripts/check-contrast.cjs`.

### 11.1 Yaliyo sawa

`aria-live` kwenye hali za kupakia, `role="status"`, `role="alert"`,
`prefers-reduced-motion` kwenye splash, `aria-label` kwenye vitufe vya
icon tu, focus ring inayoonekana.

### 11.2 Hitilafu zilizothibitishwa (light mode)

| Mahali | Rangi | Background | Contrast | Inahitajika |
|---|---|---|---|---|
| Chip "Mbunifu", "Ombi limetumwa" | `#d4a72c` | `#fbf3e0` | **2.03:1** | 4.5:1 |
| Chip "Mtu", "Toleo jipya" | `#18a982` | `#dcf1e8` | **2.53:1** | 4.5:1 |
| Chip "Kumbuka", "Hub" | `#18a982` | `#e9f6ee` | **2.68:1** | 4.5:1 |
| Maandishi kwenye kitufe kijani | `#17201d` | `#0f7a61` | **3.15:1** | 4.5:1 |
| Nukta vitenganishi `·` | `#8b9793` | `#ffffff` | **3.02:1** | 4.5:1 |
| Saa za ujumbe (chat) | `#8b9793` | `#ffffff` | **3.02:1** | 4.5:1 |
| "Fungua Ramani" | `#18a982` | `#ffffff` | **2.98:1** | 4.5:1 |
| Beji "LIVE" | `#dc2626` | `#fdecec` | **4.23:1** | 4.5:1 |

### 11.3 Hitilafu zilizothibitishwa (dark mode) — **mbaya zaidi**

Kwenye dark mode kijani cha brand kinakuwa angavu sana
(`--c-green-700: #00d68f`) lakini rangi ya maandishi (`--t-1: #dfe2eb`)
haibadiliki. Matokeo:

| Mahali | Rangi | Background | Contrast | Inahitajika |
|---|---|---|---|---|
| **Maandishi ya ujumbe wako mwenyewe** | `#dfe2eb` | `#00d68f` | **1.47:1** | 4.5:1 |
| Saa + tiki za ujumbe wako | `rgba(223,226,235,.66)` | `#00d68f` | **1.47:1** | 4.5:1 |
| Kitufe "Zote", "Tazama", chips | `#dfe2eb` | `#00d68f` | **1.47:1** | 4.5:1 |
| Kitufe "Omba Urafiki" | `#dfe2eb` | `#44f3a9` | **1.11:1** | 4.5:1 |
| Count badge kwenye Chat | `#ffffff` | `#00d68f` | **1.91:1** | 4.5:1 |
| "Jiunge" (gold) | `#92400e` | `#10141a` | **2.6:1** | 4.5:1 |

**Hii si suala la urembo — ujumbe wako mwenyewe hausomeki kabisa
kwenye dark mode.** Mtu mwenye kuona vizuri anahitaji kusogeza karibu.

### 11.4 Suluhisho lililopendekezwa

Badala ya kubadilisha kila mahali, ongeza token moja na uitumie:

```css
:root {
  --on-green: #ffffff;          /* light: nyeupe juu ya #0f7a61 → 5.28:1 */
}
:root[data-theme="dark"] {
  --on-green: #06251b;          /* dark: kijani kirefu juu ya #00d68f → 8.3:1 */
}
```

Kisha badilisha `color: #fff` / `color: var(--t-1)` kwenye vipengele
vyenye background ya kijani kuwa `color: var(--on-green)`.
Kwa chips za soft (green-soft, gold-soft), tumia `--c-green-700` /
`#7a5c0e` badala ya rangi angavu.

### 11.5 Mambo ambayo hayajapimwa

- Ukubwa wa font kwa watumiaji wa 200% zoom
- Mtazamo kamili wa keyboard (focus trap kwenye modals)
- Alt text ya picha zote

---

## 12. Nambari za kuzingatia

| Kipimo | Thamani ya sasa |
|---|---|
| Upana wa content | 640 px (mobile-first) |
| Header | 56 px (mobile) / 60 px (desktop) |
| Bottom nav | 60 px |
| Avatar | prop `size`, default **40 px**. Thamani zinazotumika kwenye msimbo: **26, 40, 42, 44, 48, 78** |
| Picha za screenshot | 390×844 @2x (mobile), 1440×900 (desktop) |
| Bundle ya app | 1,093 kB (303 kB gzip) — **picha kubwa zinaumiza** |

---

## 13. Jinsi ya kufanya kazi na msimbo huu

```bash
npm install
npm run dev:preview     # app halisi + data ya mfano, port 5180
```

Ukurasa wa mfumo: `http://localhost:5180/preview/?guide=1`

```bash
node scripts/capture-ui.cjs   # picha zote upya
```

**Kumbuka:** `npm run dev` (port 5173) inahitaji akaunti halisi ya
Supabase. Kwa design, tumia `dev:preview` pekee.

---

## 14. Maswali ya kuuliza kabla ya kubuni

1. Kipengele hiki **kiko** au ni **kimepangwa**? (Angalia §7.)
2. Je, kinahitaji hali ya offline?
3. Je, kinahitaji kuonekana kwenye dark mode?
4. Je, data inaweza kuwa 0? UI inasema nini basi?
5. Je, mtumiaji anaweza kuwa hana ruhusa? UI inasema nini?

---

## 15. Yaliyo wazi kwa majadiliano

Haya ni maeneo ambapo uamuzi wa design **haujafanyika** — unaweza
kuyapendekeza:

- **Business** — muundo wote (hakuna kitu bado)
- **Moderation queue** — haipo kabisa
- **Reporting / blocking UI** — backend ipo, UI haipo
- **Follow requests inbox** — backend ipo (migration 047), UI haipo
- **Settings: sessions, data export, account deletion** — services zipo, skrini hazipo
- **Message reactions picker** — database ipo (migration 045), UI haipo
- **Post edit / delete controls** — service ipo, UI haipo
- **Comment replies** — backend ipo, UI haipo
- **Typing indicator** — broadcast ipo, UI haipo
- **Dark mode kama default** — uamuzi wa bidhaa

Vitu hivi vina **msingi imara** — ni kazi ya UI pekee iliyobaki.

---

*Waraka huu unaambatana na `docs/screenshots/ui/` (picha 20) na
`docs/MASTER-REGISTER.md` (hali ya kiufundi).*
