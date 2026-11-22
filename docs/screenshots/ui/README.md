# PasiHai — Screenshots za UI

Picha hizi zimetengenezwa kutoka **components halisi za bidhaa**
(`src/App.jsx` na pages zake) zikiwa zimepewa data ya fixtures
(`src/data/mock.js`).

- **Si mock-ups.** Ni render halisi ya React.
- **Si data ya mtandao.** Hakuna Supabase, hakuna akaunti iliyotumika.
- Kwa hiyo: **muundo, mpangilio na rangi ni za kweli**; maandishi na
  namba ni data ya mfano.

| # | Faili | Maelezo | Ukubwa |
|---|---|---|---|
| 1 | `01-home.png` | Home — feed, poll, quick create, bottom nav | 112 kB |
| 2 | `02-chat-inbox.png` | Chat — inbox, vichujio, idadi ya hazijasomwa | 145 kB |
| 3 | `03-chat-thread.png` | Chat — thread ya Direct (bubbles, read ticks, composer) | 133 kB |
| 4 | `04-chat-group.png` | Chat — thread ya kikundi | 156 kB |
| 5 | `05-gundua.png` | Gundua — kategoria, karibu nawe, ramani | 107 kB |
| 6 | `06-spaces.png` | Spaces — hubs, channels, nafasi zangu | 129 kB |
| 7 | `07-business.png` | Business — hali halisi ya kipengele | 75 kB |
| 8 | `11-home-desktop.png` | Home — desktop layout | 67 kB |
| 9 | `12-chat-desktop.png` | Chat — desktop, orodha ya mazungumzo | 68 kB |
| 10 | `13-chat-thread-desktop.png` | Chat — thread kwenye desktop | 109 kB |
| 11 | `14-gundua-desktop.png` | Gundua — desktop | 71 kB |
| 12 | `15-spaces-desktop.png` | Spaces — desktop | 82 kB |
| 13 | `16-business-desktop.png` | Business — desktop | 37 kB |
| 14 | `21-home-dark.png` | Home — dark mode (Obsidian Kinetic) | 116 kB |
| 15 | `22-chat-inbox-dark.png` | Chat inbox — dark mode | 163 kB |
| 16 | `23-chat-thread-dark.png` | Chat thread — dark mode | 123 kB |
| 17 | `24-gundua-dark.png` | Gundua — dark mode | 111 kB |
| 18 | `25-spaces-dark.png` | Spaces — dark mode | 129 kB |
| 19 | `31-chat-tablet.png` | Chat — tablet (breakpoint ya kati) | 173 kB |
| 20 | `32-gundua-tablet.png` | Gundua — tablet | 187 kB |

## Rangi na typography

Designer asikimbilie kwenye picha tu. Vyanzo vya ukweli:

| Kitu | Faili |
|---|---|
| Rangi, nafasi, radius, vivuli | `src/styles/tokens.css` |
| Typography na fonts | `src/styles/fonts.css`, `base.css` |
| Mpangilio wa shell (header, nav) | `src/styles/shell.css` |
| Kila ukurasa | `src/styles/{home,chat,gundua,spaces}.css` |

## Jinsi ya kuzalisha upya

```bash
npm run dev:preview            # seva ya preview (port 5180)
node scripts/capture-ui.cjs    # inachukua picha zote
```

Preview inaendesha app halisi na fixtures pekee. `vite.preview.config.js`
ina `envDir: false` na inabanwa kuwa na env tupu za Supabase, kwa hiyo
haiwezi kuzungumza na backend hata kama `.env.local` ipo.
