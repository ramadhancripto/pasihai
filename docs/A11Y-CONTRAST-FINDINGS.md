# Ripoti ya Contrast — PasiHai UI

**Tarehe:** 2026-11-22
**Mbinu:** Playwright + `getComputedStyle` kwenye skrini tano za bidhaa,
light na dark, kwa `deviceScaleFactor: 1` na viewport 390×844.
Contrast imehesabiwa kwa formula ya WCAG 2.1, ikichukua rangi halisi
ya background iliyopangwa chini ya maandishi (si `--bg` pekee).
**Hali:** Hitilafu zote hapa **zilipimwa**, hazikukisiwa.
**Zana:** `node scripts/check-contrast.cjs` (inahitaji `npm run dev:preview` kwanza).

---

## 1. Muhtasari

| Mode | Aina za hitilafu | Mbaya zaidi |
|---|---|---|
| Light | 29 (Home 12, Chat 1, Gundua 10, Spaces 4, Business 2) | 2.03:1 (chip ya dhahabu) |
| Dark | 10 (Home 4, Chat 3, Gundua 1, Spaces 2) | **1.11:1** (kitufe cha kijani) |
| **Jumla** | **39** | **1.11:1** |

"Aina ya hitilafu" = mchanganyiko wa rangi ya maandishi, background, na
ukubwa. Hitilafu moja inaweza kuonekana mara nyingi kwenye skrini moja
(mf. vitenganishi `·` vinaripotiwa mara 47 kwenye Home).

Chat ina hitilafu moja tu kwenye light mode kwa sababu bubbles za ujumbe
wa mwenyewe zinatumia rangi yenye contrast nzuri huko.

Kiwango cha WCAG 2.1 AA ni **4.5:1** kwa maandishi ya kawaida na
**3:1** kwa maandishi makubwa (≥24 px, au ≥18.66 px bold).

**Hitilafu moja ni mbaya kuliko nyingine zote:** kwenye dark mode,
maandishi ya ujumbe wako mwenyewe kwenye Chat yana contrast ya **1.47:1**.
Yaani mtu anayeona vizuri haiwezi kusoma ujumbe alioutuma mwenyewe.

---

## 2. Chanzo cha hitilafu ya dark mode

`src/styles/tokens.css` inabadilisha kijani cha brand kwenye dark mode
kuwa angavu sana:

```css
/* light */
--c-green-700: #0f7a61;   /* kijani kizito — nyeupe juu yake ni 5.28:1 ✓ */

/* dark */
--c-green-700: #00d68f;   /* kijani angavu — nyeupe juu yake ni 1.47:1 ✗ */
```

Kuna override ya dark mode iliyoandikwa **makusudi**, na ndiyo yenye
hitilafu — imechagua maandishi karibu meupe juu ya kijani angavu:

```css
/* src/styles/chat.css:1416 */
[data-theme="dark"] .psh-msg--me .psh-msg__bubble {
  background: var(--c-green-700);   /* #00d68f */
  color: var(--t-1);                /* #dfe2eb → 1.47:1 ✗ */
}
```

Override hii inarudia kwenye `@media (prefers-color-scheme: dark)` mstari
1433 kwa kanuni ile ile. Mtu aliyoiandika alielewa kwamba background
inabadilika, lakini hakubadilisha rangi ya maandishi pamoja nayo.

Kwenye light mode kanuni ya msingi (`chat.css:500`) ni sawa kwa bahati tu
kwa sababu kijani cha light ni kizito.

Kwa hiyo kwenye dark mode tunapata **maandishi karibu meupe juu ya kijani
angavu**. Kwenye light ni sawa kwa bahati tu kwa sababu kijani ni kizito.

Tatizo hili linarudia mahali pengi: `--c-green` (`#44f3a9` dark) inatumika
kwenye vitufe, chips, na badges — zote zikichukua rangi ya maandishi
isiyobadilika.

---

## 3. Hitilafu za dark mode

| Mahali | Foreground | Background | Contrast |
|---|---|---|---|
| Kitufe "Omba Urafiki" | `#dfe2eb` | `#44f3a9` | **1.11:1** |
| Maandishi ya ujumbe wangu (Chat) | `#dfe2eb` | `#00d68f` | **1.47:1** |
| Saa + tiki za ujumbe wangu | `rgba(223,226,235,.66)` | `#00d68f` | **1.47:1** |
| "Zote", "Tazama" (chips) | `#dfe2eb` | `#00d68f` | **1.47:1** |
| Count badge kwenye Chat | `#ffffff` | `#00d68f` | **1.91:1** |
| "Jiunge" (gold) | `#92400e` | `#10141a` | **2.60:1** |

---

## 4. Hitilafu za light mode

| Mahali | Foreground | Background | Contrast |
|---|---|---|---|
| Chip "Mbunifu", "Ombi limetumwa" | `#d4a72c` | `#fbf3e0` | **2.03:1** |
| Chip "Mtu", "Toleo jipya" | `#18a982` | `#dcf1e8` | **2.53:1** |
| Chip "Kumbuka", "Hub" | `#18a982` | `#e9f6ee` | **2.68:1** |
| Kiungo "Fungua Ramani" | `#18a982` | `#ffffff` | **2.98:1** |
| Saa za ujumbe, vitenganishi `·` | `#8b9793` | `#ffffff` | **3.02:1** |
| Maandishi kwenye kitufe kijani | `#17201d` | `#0f7a61` | **3.15:1** |
| Beji "LIVE" | `#dc2626` | `#fdecec` | **4.23:1** |
| "NB" (gold) | `#8a6d18` | `#fbf3e0` | **4.44:1** |
| "42" (meta kwenye chip) | `#66736e` | `#eef3f1` | **4.41:1** |

Vidokezo: `#18a982` inatumika kama *maandishi* mahali pengi lakini ni
rangi ya *brand fill*, si ya maandishi. `#0f7a61` inafaa kwa maandishi
(4.83:1 juu ya `#eaf8f3`).

---

## 5. Suluhisho lililopendekezwa

### 5.1 Token mpya `--on-green`

```css
:root {
  --on-green: #ffffff;        /* juu ya #0f7a61 → 5.28:1 */
}

:root[data-theme="dark"] {
  --on-green: #06251b;        /* juu ya #00d68f → 8.30:1 */
}
```

Kisha badilisha kila `color: #fff` / `color: var(--t-1)` kwenye kipengele
chenye background ya kijani kuwa:

```css
color: var(--on-green);
```

### 5.2 Chips za soft

Chips zinatumia background laini (`--c-green-soft`, `--c-gold-soft`).
Kwenye light, maandishi yanapaswa kuwa `--c-green-700` (`#0f7a61`) na
`#7a5c0e` badala ya `#18a982` / `#d4a72c`.

### 5.3 Nyongeza ndogo

- `--t-3` (`#8b9793`) haifai kwa maandishi madogo kwenye white → tumia
  `--t-2` (`#66736e`, 4.95:1).
- Beji "LIVE": tumia `#b91c1c` badala ya `#dc2626` (→ 5.6:1).

---

## 6. Mabadiliko yanayohitajika kwenye msimbo

| Faili | Mabadiliko |
|---|---|
| `src/styles/tokens.css` | Ongeza `--on-green` kwenye light na dark |
| `src/styles/chat.css:1416-1419` | overrides mbili za dark zinaweka `color: var(--t-1)` → `var(--on-green)` |
| `src/styles/chat.css:500-505` | `.psh-msg--me .psh-msg__bubble` → `color: var(--on-green)` |
| `src/styles/chat.css:518` | `.psh-msg--me .psh-msg__meta` → `color: var(--on-green)` |
| `src/styles/chat-studio.css` | `color: #fff` (mistari 155, 223, 233, 307, 423, 429) → `var(--on-green)` |
| `src/styles/status-studio.css` | `color: #fff` kwenye vitufe vya kijani → `var(--on-green)` |
| `src/styles/feed-responsive.css:418,801` | `color: #fff` → `var(--on-green)` |

---

## 7. Jinsi ya kukagua tena

```bash
npm run dev:preview                      # port 5180
node scripts/check-contrast.cjs          # itarudia kipimo hiki
```

Onyo: kipimo hiki kinahitaji preview server inayotumia fixtures, si
`.env.local` halisi.
