// ══════════════════════════════════════════════════════════════
// PASIHAI — Screenshot capture kwa ui designer
//
// Hutumia preview harness (port 5180). Kila picha ni component halisi
// ya bidhaa iliyolishwa fixtures; hakuna mock-up.
//
// Kila picha inapata ukurasa mpya kabisa (browser context safi). Sababu:
// Chat inahifadhi thread iliyofunguliwa kwenye state, kwa hiyo kurudi
// kwenye #chat kwenye ukurasa ule ule hakuonyeshi orodha tena.
//
// Matokeo: docs/screenshots/ui/
// ══════════════════════════════════════════════════════════════
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const BASE = 'http://127.0.0.1:5180/preview/'
const OUT = path.join(__dirname, '..', 'docs', 'screenshots', 'ui')

const MOBILE = { width: 390, height: 844 }
const DESKTOP = { width: 1440, height: 900 }

const shots = []
let browser

async function newPage(viewport, scale, colorScheme = 'light') {
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: scale,
    reducedMotion: 'reduce',
    colorScheme,
  })
  return ctx.newPage()
}

async function capture(name, note, { viewport, scale = 2, hash, settle = 3200, action, scheme = 'light', theme }) {
  const page = await newPage(viewport, scale, scheme)
  // Dark mode haifuati mfumo: useTheme() inadai 'light' kwa default na
  // huweka data-theme="light" kwenye <html>, kwa hiyo prefers-color-scheme
  // haitoshi. Tunaiga chaguo la mtumiaji (kitufe cha mandhari) kwa kuandika
  // localStorage KABLA app haijaanza, kisha kuweka data-theme.
  if (theme) {
    await page.addInitScript((t) => {
      try { localStorage.setItem('pasihai-theme', t) } catch { /* private mode */ }
    }, theme)
  }
  await page.goto(BASE + hash, { waitUntil: 'domcontentloaded' })
  // Splash ni 1500 ms; reduced-motion inaipunguza. Subiri kwa hakika.
  await page.waitForTimeout(settle)
  if (action) await action(page)

  const file = path.join(OUT, `${name}.png`)
  await page.screenshot({ path: file, animations: 'disabled' })
  const kb = (fs.statSync(file).size / 1024).toFixed(0)
  shots.push({ name, note, kb })
  console.log(`  ✔ ${name}.png  (${kb} kB)`)
  await page.context().close()
}

;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  browser = await chromium.launch()

  /* ══ MOBILE 390×844 ═══════════════════════════════════════ */
  console.log('\nMOBILE  390×844 @2x')

  await capture('01-home', 'Home — feed, poll, quick create, bottom nav', {
    viewport: MOBILE, hash: '#home', settle: 4200,
  })

  await capture('02-chat-inbox', 'Chat — inbox, vichujio, idadi ya hazijasomwa', {
    viewport: MOBILE, hash: '#chat',
  })

  await capture('03-chat-thread', 'Chat — thread ya Direct (bubbles, read ticks, composer)', {
    viewport: MOBILE, hash: '#chat',
    action: async (p) => {
      await p.locator('.psh-chat__row').first().click()
      await p.waitForTimeout(2200)
    },
  })

  await capture('04-chat-group', 'Chat — thread ya kikundi', {
    viewport: MOBILE, hash: '#chat',
    action: async (p) => {
      const rows = p.locator('.psh-chat__row')
      const n = await rows.count()
      // Kikundi ni cha tatu kwenye fixtures (baada ya 2 direct)
      await rows.nth(Math.min(2, n - 1)).click()
      await p.waitForTimeout(2200)
    },
  })

  await capture('05-gundua', 'Gundua — kategoria, karibu nawe, ramani', {
    viewport: MOBILE, hash: '#gundua', settle: 3400,
  })

  await capture('06-spaces', 'Spaces — hubs, channels, nafasi zangu', {
    viewport: MOBILE, hash: '#spaces', settle: 3400,
  })

  await capture('07-business', 'Business — hali halisi ya kipengele', {
    viewport: MOBILE, hash: '#business', settle: 2600,
  })

  /* ══ DESKTOP 1440×900 ═════════════════════════════════════ */
  console.log('\nDESKTOP  1440×900')

  await capture('11-home-desktop', 'Home — desktop layout', {
    viewport: DESKTOP, scale: 1, hash: '#home', settle: 4500,
  })

  await capture('12-chat-desktop', 'Chat — desktop, orodha ya mazungumzo', {
    viewport: DESKTOP, scale: 1, hash: '#chat',
  })

  await capture('13-chat-thread-desktop', 'Chat — thread kwenye desktop', {
    viewport: DESKTOP, scale: 1, hash: '#chat',
    action: async (p) => {
      await p.locator('.psh-chat__row').first().click()
      await p.waitForTimeout(2200)
    },
  })

  await capture('14-gundua-desktop', 'Gundua — desktop', {
    viewport: DESKTOP, scale: 1, hash: '#gundua', settle: 3400,
  })

  await capture('15-spaces-desktop', 'Spaces — desktop', {
    viewport: DESKTOP, scale: 1, hash: '#spaces', settle: 3400,
  })

  await capture('16-business-desktop', 'Business — desktop', {
    viewport: DESKTOP, scale: 1, hash: '#business', settle: 2600,
  })

  /* ══ DARK MODE ("Obsidian Kinetic") ═══════════════════════ */
  console.log('\nDARK MODE  390×844 @2x')

  await capture('21-home-dark', 'Home — dark mode (Obsidian Kinetic)', {
    viewport: MOBILE, hash: '#home', settle: 4200, scheme: 'dark', theme: 'dark',
  })

  await capture('22-chat-inbox-dark', 'Chat inbox — dark mode', {
    viewport: MOBILE, hash: '#chat', scheme: 'dark', theme: 'dark',
  })

  await capture('23-chat-thread-dark', 'Chat thread — dark mode', {
    viewport: MOBILE, hash: '#chat', scheme: 'dark', theme: 'dark',
    action: async (p) => {
      await p.locator('.psh-chat__row').first().click()
      await p.waitForTimeout(2200)
    },
  })

  await capture('24-gundua-dark', 'Gundua — dark mode', {
    viewport: MOBILE, hash: '#gundua', settle: 3400, scheme: 'dark', theme: 'dark',
  })

  await capture('25-spaces-dark', 'Spaces — dark mode', {
    viewport: MOBILE, hash: '#spaces', settle: 3400, scheme: 'dark', theme: 'dark',
  })

  /* ══ TABLET — responsive breakpoint ═══════════════════════ */
  console.log('\nTABLET  820×1180 @2x')

  await capture('31-chat-tablet', 'Chat — tablet (breakpoint ya kati)', {
    viewport: { width: 820, height: 1180 }, scale: 2, hash: '#chat',
  })

  await capture('32-gundua-tablet', 'Gundua — tablet', {
    viewport: { width: 820, height: 1180 }, scale: 2, hash: '#gundua', settle: 3400,
  })

  await browser.close()

  /* ── Index ya picha ─────────────────────────────────────── */
  const rows = shots
    .map((s, i) => `| ${i + 1} | \`${s.name}.png\` | ${s.note} | ${s.kb} kB |`)
    .join('\n')

  fs.writeFileSync(
    path.join(OUT, 'README.md'),
    `# PasiHai — Screenshots za UI

Picha hizi zimetengenezwa kutoka **components halisi za bidhaa**
(\`src/App.jsx\` na pages zake) zikiwa zimepewa data ya fixtures
(\`src/data/mock.js\`).

- **Si mock-ups.** Ni render halisi ya React.
- **Si data ya mtandao.** Hakuna Supabase, hakuna akaunti iliyotumika.
- Kwa hiyo: **muundo, mpangilio na rangi ni za kweli**; maandishi na
  namba ni data ya mfano.

| # | Faili | Maelezo | Ukubwa |
|---|---|---|---|
${rows}

## Rangi na typography

Designer asikimbilie kwenye picha tu. Vyanzo vya ukweli:

| Kitu | Faili |
|---|---|
| Rangi, nafasi, radius, vivuli | \`src/styles/tokens.css\` |
| Typography na fonts | \`src/styles/fonts.css\`, \`base.css\` |
| Mpangilio wa shell (header, nav) | \`src/styles/shell.css\` |
| Kila ukurasa | \`src/styles/{home,chat,gundua,spaces}.css\` |

## Jinsi ya kuzalisha upya

\`\`\`bash
npm run dev:preview            # seva ya preview (port 5180)
node scripts/capture-ui.cjs    # inachukua picha zote
\`\`\`

Preview inaendesha app halisi na fixtures pekee. \`vite.preview.config.js\`
ina \`envDir: false\` na inabanwa kuwa na env tupu za Supabase, kwa hiyo
haiwezi kuzungumza na backend hata kama \`.env.local\` ipo.
`,
  )

  console.log(`\nJumla: ${shots.length} picha -> docs/screenshots/ui/`)
})()
