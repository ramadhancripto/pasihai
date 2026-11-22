# PASIHAI — UI/UX SYSTEM ASSESSMENT & REDESIGN ROADMAP

**Tarehe:** 2026-11-22
**Branch:** `fix/pasihai-phase1-security-integrity`
**Aina:** Tathmini ya kina, **si** utekelezaji. Hakuna msimbo wa UI uliobadilishwa.

---

## 0. Muhtasari wa utendaji (TL;DR)

| Kipimo | Matokeo |
|---|---|
| Skrini zilizopigwa | 40 (routes 5 × viewports 4 × themes 2) |
| Msimbo uliosomwa | CSS 19,938 mistari katika faili 39; JSX 3,725 kwenye components muhimu |
| Hitilafu zilizothibitishwa | **45** (Critical 8, High 23, Medium 14) |
| Horizontal overflow | **0** kwenye seli zote 40 ✓ |
| Console errors | **0** kwenye seli zote 40 ✓ |

**Hitilafu tatu kubwa zinazoathiri zaidi:**

1. **H-01 — Mtumiaji haoni maudhui akiingia.** Chapisho la kwanza linaanza
   kwenye **101% ya skrini** kwenye simu ndogo (320×568), **68%** kwenye simu
   ya kawaida (390×844), **63%** kwenye desktop. Chrome stack = 571px kabla ya
   chapisho lolote.

2. **G-01 — CSS imegawanyika katika tabaka 11 zinazopindana.** Hakuna layer
   moja inayomiliki UI. Kila "visual-vN" inarekebisha ile iliyotangulia. 75
   selectors zimefafanuliwa kwenye faili 3+, `:root` kwenye faili 8.

3. **A-01/C-04 — Maandishi hayasomeki kwenye dark mode** (1.11:1 na 1.47:1),
   na **nembo inavunjika** kwenye dark mode kwa sababu counters zake ni nyeupe
   zilizochomwa kwenye PNG.

**Jambo la kwanza la kufanya:** usianze ku-design skrini. Rekebisha tabaka la
CSS na chrome stack kwanza — vinginevyo kila design itapigana na layers 11.

---

## 1. Usanifu wa UI ulivyo sasa

### 1.1 Shell na urambazaji

```
src/App.jsx                      — shell, hash routing, panel stack
  ├── Header.jsx                 — nembo + vitufe 4 (Taarifa/Akaunti/System/Menyu)
  ├── pages/Home.jsx             — route 'home'
  ├── pages/Chat.jsx             — route 'chat'
  ├── pages/Contacts.jsx         — route 'contacts' (haipo kwenye nav)
  ├── pages/Gundua.jsx           — route 'gundua'
  ├── pages/Spaces.jsx           — route 'spaces'
  ├── pages/CreatorStudio.jsx    — lazy, route 'studio'
  ├── pages/PlaceholderPage.jsx  — route 'business' (placeholder)
  ├── BottomNav.jsx              — destinations 5
  └── Sheet.jsx                  — panel stack (panels 20+)
```

**Urambazaji ni hash-based** (`#/home`), si React Router. Routes zinabaki
mounted (`visitedRoutes`) ili kuhifadhi hali ya local.

| Tab | Route | Hali halisi |
|---|---|---|
| Home | `#/home` | Inafanya kazi — feed, stories, poll, live |
| Chat | `#/chat` | Inafanya kazi — inbox, thread, group |
| Gundua | `#/gundua` | Inafanya kazi — categories, karibu nawe |
| Spaces | `#/spaces` | Inafanya kazi — hubs, jumuiya, channels |
| Business | `#/business` | **Placeholder — hakuna backend** |

Routes za ziada: `#/studio` (Creator Studio), `#/contacts`, `#/relay-lab`,
na `?guide=1` (Style Guide).

### 1.2 Home Feed — usanifu wa vipengele

Muundo ni **mzuri kimuundo** — hii ni sehemu yenye afya zaidi ya codebase:

```
pages/Home.jsx
├── StatusRow.jsx        (160 mistari)  — stories
├── homesearch           (inline)       — search bar
├── HomeTabs.jsx         (141)          — tabs 5 + filter dropdown
├── CreateArea.jsx       (511)          — quick composer
├── .psh-strip           (inline)       — kitufe kimoja cha 28px
└── FeedList.jsx         (380)
    └── FeedItem.jsx     (256)          — shell moja kwa aina ZOTE
        ├── Identity (ui.jsx)           — avatar + jina + pill + muda
        ├── bodies.jsx    (473)         — registry ya kind -> body
        │   ├── TextBody
        │   ├── MediaBody    → MediaGallery.jsx (134) — duo/trio/quad/carousel
        │   ├── VideoBody
        │   ├── AudioBody
        │   ├── PollBody
        │   ├── AnnouncementBody
        │   ├── LiveActivityBody
        │   └── ReelBody
        └── FeedActions.jsx (109)
```

**Hii ni architecture nzuri.** `FeedItem` ni shell moja; `bodies.jsx` ni
registry ya aina 8; `MediaFrame` (ui.jsx) inashughulikia aspect-ratio kutoka
data halisi (`media.width/height`, `media.ratio`). Hii **inapaswa kuhifadhiwa**,
si kuandikwa upya.

### 1.3 Vipengele vingine

| Module | Faili | Mistari | Hali |
|---|---|---|---|
| Chat | `pages/Chat.jsx` + `chat.css` + `chat-studio.css` | 690 + 2,177 | Inafanya kazi |
| Gundua | `pages/Gundua.jsx` + `gundua.css` | 586 + 1,652 | Inafanya kazi |
| Spaces | `pages/Spaces.jsx` + `spaces.css` + `groups.css` | 316 + 1,916 | Inafanya kazi |
| Business | `PlaceholderPage.jsx` | 143 | Placeholder |
| Profile/Settings | `panels.jsx` (ProfilePanel) | 1,581 (faili yote) | Inafanya kazi |
| Primitives | `ui.jsx` | 507 | Avatar, Identity, Chip, Button, MediaFrame, Skeleton, Segmented |
| Icons | `icons.jsx` | 714 | Iliyoandikwa kwa mkono |

### 1.4 CSS architecture — **tatizo kubwa**

```
39 faili · 19,938 mistari · 3,065 selectors · 2,810 rules kwenye skrini moja

Msingi (16,460 mistari):
  fonts → tokens → base → components → shell → home → panels →
  feed → placeholder → system → chat → gundua → spaces → guide →
  brand → login → quick-post → mentions → feed-modes → post-studio →
  video-reels → status-studio → chat-studio → groups

Tabaka za patch (3,478 mistari, 17%):
  visual-v2 (214) → v3 (180) → v4 (493) → v5 (440) → v5-spaces (218)
  → v6-paper (153) → v7-mobile (261) → v8-cleanup (204) → v9-topbar (182)
  → v10-chat-nav (149) → feed-responsive (984)
```

**Kwa nini hii ni tatizo:**

- `.psh-msg--me .psh-msg__bubble` imefafanuliwa kwenye **faili 6**
- `:root` imefafanuliwa kwenye **faili 8**
- **Tokens 67** zimefafanuliwa upya nje ya `tokens.css`
- `--header-h` ni **56/60px** kwenye tokens, **68/72px** kwenye uhalisia
- **350** rangi za hex nje ya `tokens.css`
- **28** thamani za border-radius, **22** ukubwa wa icon

**Nembo ya "visual-v8-cleanup.css"** inaonyesha tatizo lilijulikana: ilikuwa
jaribio la kusafisha, lakini v9 na v10 zikaongezwa baadaye.

### 1.5 Light/dark theme

```css
:root { /* light */ }
@media (prefers-color-scheme: dark) { :root { ... } }   /* tokens.css:139 */
:root[data-theme="dark"] { ... }                        /* tokens.css:214 */
```

Njia mbili zipo, lakini `useTheme.js` inaweka `data-theme="light"` kila
mara, hivyo `prefers-color-scheme` **haiwezi kufanya kazi kamwe** (A-04).

Dark palette ("Obsidian Kinetic") inabadilisha kijani kuwa `#00d68f` (angavu
sana) lakini rangi za maandishi zinabaki `#dfe2eb` — chanzo cha A-01.

### 1.6 Responsive breakpoints

```css
/* tokens.css */
--col: 640px;                      /* upana wa content */
--header-h: 56px → 60px (≥1024)   /* imepitwa na 68/72px */
--nav-h: 60px
```

Breakpoints zilizotumika: **360, 420, 640, 768, 900, 1024, 1200** — saba,
bila nyaraka. Kipimo:

| Viewport | Content | % ya skrini | Nav |
|---|---|---|---|
| 320×568 | 320px | 100% | chini |
| 390×844 | 390px | 100% | chini |
| 820×1180 | 740px | 90% | chini |
| 1440×900 | **1,080px** | 75% | **pill ya katikati** |

Kwenye desktop, card ni 1,032px upana lakini maandishi ni 616px — kwa hiyo
**416px ya nafasi tupu ndani ya kadi** na 55% ya skrini nje yake.

---

## 2. Uchunguzi wa macho — matokeo

Screenshots 40: `docs/audit/shots/` (route-viewport-theme.png)
Hali za mwingiliano: `docs/audit/states/` (9)
Data: `docs/audit/report.json`

### 2.1 Yaliyo safi

- **Horizontal overflow: 0** kwenye seli zote 40 — hakuna scroll ya upande
- **Console errors: 0** kwenye seli zote 40
- Splash, toast, sheet zina `prefers-reduced-motion`
- Focus ring ni wazi: `outline: solid 2px rgb(24,169,130)`
- Chat thread ina hierarchy nzuri ya bubbles na ticks
- Poll ina upigaji kura unaoonekana (bars + asilimia)

### 2.2 Chrome stack — tatizo la kwanza

| Kipengele | Urefu |
|---|---|
| Header | 73px |
| Stories | 109px |
| Search | 37px |
| Tabs | 53px |
| **Composer** | **237px** |
| Strip | 32px |
| **JUMLA** | **571px** |

| Viewport | Chapisho la kwanza | % ya skrini |
|---|---|---|
| 320×568 | y=571 | **101%** ✗ |
| 390×844 | y=571 | **68%** ✗ |
| 820×1180 | y=571 | 48% ⚠ |
| 1440×900 | y=567 | **63%** ✗ |

Composer pekee ni 28% ya skrini ya simu. Ndani yake hakuna maudhui —
ni typing bar + dock ya Media/Reel/Live.

### 2.3 Madonda ya macho yaliyothibitishwa

**Home**
- Nembo inavunjika kwenye dark mode (counters nyeupe) — `H-08`
- Tabs zinaficha 164px ("Channels"/"Live" zimekatwa) — `H-03`
- Strip: kitufe kimoja cha 28×28 bila label — `H-09`
- Poll: "(Inaongoza)" inagongana na asilimia — `H-06`
- Poll: "Sina maoni" inafichwa na nav — `N-01`
- Reels 4 mfululizo = skrini 3.6 za blok nyeusi — `H-05`
- Picha placeholder inachukua 60% ya skrini bila maudhui — `H-07`

**Chat**
- Chip za filter zinavuka 414px ndani ya 358px — `C-01`
- Relay pill (46px) juu-kushoto bila label — `C-02`
- Banner ya relay inapishana na ujumbe wa kwanza (24px) — `C-03`
- Send button disabled inaonekana hai — `C-05`
- Thread: dots 3 kwenye kila upande (artefact ya background pattern)

**Gundua**
- Kategoria zinaonekana **mara mbili**: grid 4 + "Kategoria" 10 — `D-01`
- "Mchanganyiko" imekatwa "Mchanganyiko..." kwenye kadi ndogo — `D-02`
- 90 elements zinazogusika — nyingi zinarudia

**Spaces**
- Search: matokeo 0 → **kadi tupu** + nafasi tupu 900px — `S-01`
- Kadi za "Nafasi Zangu": 552px na 452px, hazipatani — `S-02`
- "Fungua" ni 15×44px — `S-03`
- "Karibu Nawe" chip imekatwa — `S-04`

**Business**
- 60% ya skrini ni nafasi tupu — `B-01`

### 2.4 Hali za mwingiliano (states)

| Hali | Muda wa kufungua |
|---|---|
| Create panel | 1,665ms |
| Create sheet | 1,631ms |
| More menu | 1,535ms |
| Comments | 1,865ms |
| Profile | 2,146ms |
| Notifications | 2,008ms |
| Chat thread | 1,887ms |

**Panels zote zinafungua >1.5s** — hakuna skeleton ya papo hapo. Kiwango cha
hisia ya haraka ni 200ms.

Create sheet ina **orphan tile** ("Kura" peke yake kwenye mstari wa tatu) na
kadi zenye urefu usio sawa.

---

## 3. Home Feed — tathmini ya kina kwa aina ya chapisho

### 3.1 Muundo wa pamoja (shell)

Vizuri: `FeedItem` ni shell moja yenye sehemu 4 (head · label · body ·
actions). Hakuna HTML inayorudiwa kwa kila aina. **Hii ihifadhiwe.**

Udhaifu wa shell:
- `psh-feeditem__head` na body hazina spacing scale ya pamoja
- Lebo (`Chip`) inaonekana juu ya body kwa aina zote — hata pale isipo na maana
- Hakuna `data-*` inayoelekeza CSS ipi inashinda (cd. layers 11)

### 3.2 Kila aina

| # | Aina | Urefu (390px) | Nafasi | Hali | Tatizo |
|---|---|---|---|---|---|
| A | Text-only | 233px | 28% | ✓ nzuri | Hakuna |
| B | Single image | 510px | 60% | ⚠ | Placeholder 291×388 tupu; hakuna max-height |
| C | Video | 427px | 51% | ⚠ | Placeholder 218×388 (16:9 ndani ya 4:3) |
| D | Multi-image gallery | — | — | ✗ | **Msimbo upo, data haipo** (H-04) |
| E | Poll | 378px | 45% | ⚠ | Lebo zinagongana; footer inafichwa |
| F | Reels | **758–784px** | **90–93%** | ✗ | Blok nyeusi; 4 mfululizo |
| G | Live | 377px | 45% | ✓ | — |
| H | Long description | 233px+ | — | ⚠ | Truncate ni 280 chars, "Zaidi" ni 11px |
| I | Links & hashtags | — | — | ⚠ | **Hakuna linkification**; # hashtags ni maandishi tupu |

**Jambo muhimu kuhusu D (galleries):** `MediaGallery` ina msimbo kamili wa
duo/trio/quad/carousel, lakini `item.mediaItems` **haitolewi popote** kwenye
codebase nzima. Schema (`003_posts.sql:22`) ina `media_url TEXT` — URL moja.
Hakuna jedwali la `post_media`. **Msimbo huo haujawahi kutekelezwa.**

**Jambo muhimu kuhusu I (links):** hakuna `<a>` inayozalishwa kutoka
maandishi. URL na #tags zinabaki maandishi. Hakuna hashtag parser kwenye
`bodies.jsx` (kuna `parseContent` kwa structured posts pekee).

### 3.3 Jibu la swali muhimu

> *Je, vipengele vya chapisho vinaweza kuboreshwa kwa vipengele vya pamoja
> na styles, badala ya kuandikwa upya?*

**NDIYO — kwa 90%.** Architecture ni nzuri. Kinachohitajika:

1. **Spacing system** inayotumika (si tokens zisizotumika)
2. **Media policy** — max-height 55vh, placeholder ndogo, aspect ya kweli
3. **Reel policy** — feed iwe preview, si full-screen
4. **Typography scale** — hatua 7 badala ya 17
5. **Kufuta** layers za visual-vN (G-01)

Hakuna haja ya kuandika upya `FeedItem`/`bodies.jsx`/`MediaFrame`. Hii ni
habari njema kwa muda wa utekelezaji.

---

## 4. Tathmini ya modules nyingine

### 4.1 Chat

**Vizuri:** Thread layout ni nzuri — bubbles, ticks, reactions, reply
preview, Space card ndani ya ujumbe. Group chat inaonyesha roles.

**Mbovu:** Filter chips zinakatwa; relay pill bila label; banner inapishana
na ujumbe; send disabled inaonekana hai; contrast 1.47:1 dark.

**Inapoteza nafasi:** Header (46px pill + search 124px) kabla ya orodha.

**Ibaki:** Thread bubbles, composer, reactions, ticks.

**Shiriki:** `Identity`, `Avatar`, `Chip`, `MediaFrame`, `Sheet`.

### 4.2 Gundua

**Vizuri:** Idea ya kategoria na "Karibu Nawe" ni nzuri.

**Mbovu:** **Marudio** — grid 4 na "Kategoria" 10 zina kategoria zile zile.
90 elements zinazogusika. Hakuna hierarchy.

**Inapoteza nafasi:** Nusu ya skrini ni marudio.

**Ibaki:** Category card design, "Karibu Nawe" map placeholder.

**Shiriki:** Category card inaweza kuwa `Card` primitive ya pamoja na Spaces.

### 4.3 Spaces

**Vizuri:** Channel/Hub/Jumuiya distinction ni wazi kwa rangi na badges.

**Mbovu:** Search haina empty state; kadi hazipatani; touch targets ndogo.

**Inapoteza nafasi:** Kadi za horizontal zenye upana usio sawa.

**Ibaki:** Badge system, "Channel yako" indicator.

**Shiriki:** Search bar, filter chips, empty state (baada ya G-07).

### 4.4 Business

**Vizuri:** Ni **mwaminifu** — inasema wazi "bado haijakamilika".

**Mbovu:** Inaonekana kama ukurasa uliosahaulika — 60% nafasi tupu.

**Inahitaji:** Design ya "coming soon" yenye thamani (orodha ya vipengele,
"Nijulishe" CTA) au kuondolewa kwenye nav hadi iko tayari.

### 4.5 Profile & Settings

**Vizuri:** Stats row (Marafiki/Ninafuatialia/Wanaonifuata) ni safi.

**Mbovu:** "Friends & Connections" inaonyesha "Data ya majaribio (mock)" kwa
mtumiaji halisi — hii inapaswa kuwa dev-only. Kadi 4 zina urefu usio sawa.

### 4.6 Vipengele vinavyoshirikiwa (shared)

Vinavyotumika vizuri: `Avatar`, `Identity`, `Chip`, `Button`, `MediaFrame`.

Vinahitaji kuwa vya pamoja:
- **Search bar** — Home, Chat, Spaces, Gundua zina implementations 4
- **Filter chips** — Chat, Spaces, Gundua zina 3
- **Empty state** — implementations 9 (G-07)
- **Header/title** — kila module ina yake (D-03, N-02)
- **Card** — Spaces/ Gundua zina kadi zinazofanana kwa muundo

---

## 5. Mapitio ya design system

### 5.1 Rangi

| Kipimo | Thamani |
|---|---|
| Tokens zilizofafanuliwa | 40+ kwenye tokens.css |
| Rangi za hex nje ya tokens | **350** |
| Majina ya kijani ya brand | **4** (#18a982, #0f7a61, #0f7a5c, #00a86b) |
| Hitilafu za contrast (light) | 29 |
| Hitilafu za contrast (dark) | 10 |

**Tatizo:** Palette ni nzuri kimsingi (kijani/blue/gold/error) lakini haitumiki
kwa nidhamu. Rangi mbili (#0f7a5c, #00a86b) **hazipo kwenye tokens** kabisa.

### 5.2 Typography

| Kipimo | Thamani |
|---|---|
| Fonts | Inter (400/500/600), Inter Tight (500/600) — self-hosted |
| Hatua za tokens | 11 (11–32px) |
| **Ukubwa unaotumika skrini moja** | **17** (11, 12, 13, 13.5, 14, 14.4, 15, 16, 17) |
| Ukubwa usio kwenye scale | 13.5, 14.4 |
| Chars/line | mobile 40 ✓ · tablet 73 ✓ · desktop 73 ✓ |

**Tatizo:** Scale ipo lakini haitumiwi. `13.5` na `14.4` ni matokeo ya `em`
math. Hierarchy ni dhaifu: jina la mwandishi na maandishi ya chapisho ni
karibu ukubwa sawa.

### 5.3 Spacing

Tokens: `--s-1: 4px` … `--s-10: 40px` (hatua 8).
Inatumika: gaps 1,2,3,4,5,6,7,8,9,10,12px (**11 thamani**).

### 5.4 Border radius

Tokens: 6, 8, 12, 16, 20, 999.
Inatumika: **28 thamani** (6,7,8,9,10,11,12,14,16,18,20,22,999...).

### 5.5 Shadows

Tokens 3 (`--sh-1/2/3`) + 2 glow. Hii ni **safi** — shadows ni laini na
hazitumiki kupita kiasi. ✓

### 5.6 Icon system

| Kipimo | Thamani |
|---|---|
| Chanzo | `icons.jsx` — 714 mistari iliyoandikwa kwa mkono |
| Maktaba | hakuna |
| Ukubwa unaotumika | **22** (11–40px) |
| Stroke width | 5 (2.0, 2.1, 2.2, 2.4, 2.6) |

### 5.7 Vipengele

| Kipengele | Hali |
|---|---|
| Buttons | ✓ `Button` primitive na variants 6 (primary/soft/ghost/quiet/done/danger), sizes 3 |
| Inputs | ⚠ Haina primitive — kila module ina yake; urefu 23px (Home) na 32px (Spaces) |
| Cards | ⚠ Hakuna `Card` primitive — kila module ina yake |
| Badges | ✓ `Chip` + `EntityPill` + `EntityBadge` zinafanya kazi |
| Navigation | ⚠ Nav inafunika content; header haipo kwenye routes zote |
| Empty states | ✗ Implementations 9, na Spaces haina kabisa |
| Loading states | ✓ `Skeleton` ipo; ⚠ panels hazitumii |
| Error states | ⚠ `role="alert"` ipo; hakuna pattern ya pamoja |
| Theme contrast | ✗ 39 aina za hitilafu |

### 5.8 Light/dark

Dark mode ni **"Obsidian Kinetic"** — nzuri kwa dhana, lakini:
- Kijani kinakuwa `#00d68f` bila kubadilisha maandishi → 1.11–1.91:1
- Nembo ina counters nyeupe zilizochomwa
- Offline banner ni njano/beige kwenye dark
- `prefers-color-scheme` haiwezi kufanya kazi (useTheme inaweka light)

---

## 6. Kipaumbele na mpango wa utekelezaji

### 6.1 Register kamili

**`docs/audit/IMPROVEMENT-REGISTER.csv`** — hitilafu 45 zenye:
ID, module, screen, source file, problem, recommendation, user impact,
priority, dependencies, complexity, evidence.

### 6.2 Muhtasari kwa kikundi

| Kikundi | Critical | High | Medium | Jumla |
|---|---|---|---|---|
| 1. Design system (G) | 2 | 5 | 2 | 9 |
| 2. Home Feed (H) | 2 | 4 | 4 | 10 |
| 3. Chat (C) | 1 | 2 | 2 | 5 |
| 4. Gundua (D) | 0 | 2 | 1 | 3 |
| 5. Spaces (S) | 1 | 2 | 1 | 4 |
| 6. Business (B) | 0 | 0 | 1 | 1 |
| 7. Navigation (N) | 0 | 2 | 1 | 3 |
| 8. Accessibility (A) | 1 | 3 | 1 | 5 |
| 9. Responsive (R) | 1 | 1 | 1 | 3 |
| 10. Performance (P) | 0 | 2 | 0 | 2 |
| **JUMLA** | **8** | **23** | **14** | **45** |

### 6.3 Awamu za utekelezaji

#### Awamu 0 — Msingi (wiki 2–3) · *bila ku-design skrini mpya*
| ID | Kazi | Complex |
|---|---|---|
| G-01 | Unganisha layers 11 → 3 (tokens → primitives → modules) | XL |
| G-02 | Ruhusu rangi ndani ya tokens pekee; stylelint | M |
| G-03 | Token moja = chanzo kimoja; futa `:root` zilizo nje | S |
| G-04 | Type scale ya hatua 7 | M |
| G-05 | Radius/spacing scale iliyotekelezwa | M |
| A-04 | `useTheme` default → `'system'` | XS |

**Lengo la Awamu 0:** CSS ifike ≤8,000 mistari; rangi 0 nje ya tokens;
ukubwa wa font ≤8 kwenye skrini yoyote.

#### Awamu 1 — Ufikivu na chrome (wiki 1–2)
| ID | Kazi | Complex |
|---|---|---|
| A-01 | `--on-green` token; dark contrast | M |
| A-02 | Chips za light zenye rangi sahihi | M |
| A-03 | Touch targets 44×44 | M |
| N-01 | padding-bottom ya nav | S |
| H-08 | Nembo ya SVG yenye currentColor | S |
| H-09 | Ondoa strip ya 32px | XS |

#### Awamu 2 — Home Feed (wiki 2–3) · *athari kubwa zaidi*
| ID | Kazi | Complex |
|---|---|---|
| H-02 | Composer ikunjwe hadi 48–56px | M |
| H-01 | Chapisho la kwanza < 35% ya skrini | M |
| H-03 | Tabs 4 zinazotoshea | S |
| H-05 | Reel iwe preview 4:5 (max 60% screen) | L |
| H-07 | Media max-height + placeholder ndogo | S |
| H-06 | Poll layout | S |

**Lengo la Awamu 2:** chapisho la kwanza linaonekana kwenye 320×568.

#### Awamu 3 — Modules (wiki 3–4)
| ID | Kazi |
|---|---|
| G-07 | `<EmptyState>` moja; Spaces search |
| S-01 | Spaces empty state + kadi tupu |
| D-01 | Gundua: kategoria mara moja |
| C-01/C-03 | Chat filters + banner overlap |
| S-02/S-03 | Spaces cards + touch targets |
| B-01 | Business "coming soon" |

#### Awamu 4 — Desktop na tablet (wiki 4–5)
| ID | Kazi |
|---|---|
| R-01 | Sidebar + panel ya kulia ≥1200px |
| R-02 | Tablet grid ya columns 2 |
| N-02 | Header moja ya shell |

#### Awamu 5 — Performance na polish (wiki 5–6)
| ID | Kazi |
|---|---|
| P-01 | Code-split zaidi |
| P-02 | Panel skeletons |
| H-04 | Uamuzi wa multi-image (backend) |

### 6.4 Vipimo vya mafanikio

| Kipimo | Sasa | Lengo |
|---|---|---|
| Chapisho la kwanza (320×568) | 101% | **< 35%** |
| Ukubwa wa font kwenye skrini | 17 | **≤ 8** |
| Border-radius values | 28 | **≤ 5** |
| Rangi za hex nje ya tokens | 350 | **0** |
| Faili za CSS | 39 | **≤ 12** |
| Aina za contrast errors | 39 | **0** |
| Panel open time | 1.5–2.1s | **< 400ms** |
| Touch targets < 44px | 13 (Home) | **0** |
| Empty states tofauti | 9 | **1** |

### 6.5 Mambo ya kuamua kabla ya kuanza

1. **Multi-image (H-04):** Je, tunaongeza `post_media` table, au tunafuta
   `MediaGallery` hadi backend ipo? Designer asibuni kwa galleries mpaka
   uamuzi ufanyike.
2. **Desktop (R-01):** Je, desktop ni kipaumbele? Kama watumiaji wengi ni
   mobile, R-01 inaweza kuchelewa.
3. **Business (B-01):** Je, tunaiweka kwenye nav au tunaiondoa hadi iko tayari?
4. **Dark mode default (A-04):** `'light'` (uamuzi wa awali) au `'system'`?
5. **Icon library (G-06):** Tuendelee na iliyoandikwa kwa mkono, au tubadilishe
   lucide (kazi ya siku 2–3 lakini faida ya muda mrefu)?

---

## 7. Payload ya files

```
docs/audit/
├── UI-UX-ASSESSMENT.md              ← hati hii
├── IMPROVEMENT-REGISTER.csv         ← hitilafu 33 (machine-readable)
├── report.json                      ← vipimo vya seli 40
├── shots/                           ← screenshots 40 (+ 5 full-page mobile)
│   ├── home-m-light.png ... business-d-dark.png
├── states/                          ← hali 9 za mwingiliano
│   ├── 01-create-panel.png ... 09-focus-visible.png
│   └── timing.json                  ← muda wa kufungua panels
└── evidence/                        ← data ghafi ya kila dai
    ├── css-layers.txt
    ├── tokens-drift.txt
    ├── type-scale.txt
    ├── icon-audit.txt
    ├── empty-states.txt
    ├── nav-overlap.txt
    ├── feed-measure.txt
    ├── media-gallery.txt
    ├── logo-dark.txt
    ├── logo-dark-crop.png
    ├── chat-overlap.txt
    ├── inline-styles.txt
    └── strip.txt
```

**Scripts za kurudia kipimo:**
```bash
npm run dev:preview                  # port 5180
node scripts/audit-ui.cjs            # screenshots 40 + report.json
node scripts/audit-ui-states.cjs     # hali 9 + timing
node scripts/check-contrast.cjs      # contrast (ipo tayari)
```

---

## 8. Kumbuka kuhusu reference screenshot

Ombi lako lilitaja *"PasiHai Africa Discovery Feed screenshot"* kama
reference ya mwelekeo. **Picha hiyo haikuambatana na ujumbe** — workspace
haikuwa na faili mpya ya picha.

Tathmini hii imejengwa juu ya:
- msimbo halisi (CSS 19,938 mistari, JSX iliyosomwa)
- screenshots 40 za app halisi
- vipimo vya browser (si makadirio)

**Ikiwa utaipakia picha hiyo,** naweza:
1. Kulinganisha muundo wa post (header, media, actions) na wa sasa
2. Kubaini tofauti za design language (rangi, spacing, radius, typography)
3. Kuongeza sehemu ya "gap analysis" kwenye hati hii

Hadi hapo, mapendekezo yote hapa yanatokana na app yenyewe, si kwa
kulinganisha na reference.
