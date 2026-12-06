import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const BASE = process.env.SMOKE_BASE || 'http://localhost:5173'
const OUT = join(process.cwd(), 'docs/shots/private-workspace-20261125')
mkdirSync(OUT, { recursive: true })

let pass = 0
let fail = 0
const ok = (cond, label, extra = '') => {
  if (cond) {
    pass += 1
    console.log(`✓ ${label}${extra ? ` — ${extra}` : ''}`)
  } else {
    fail += 1
    console.log(`✗ ${label}${extra ? ` — ${extra}` : ''}`)
  }
}

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => {
  if (m.type() === 'error' && !/favicon|Download the React DevTools/i.test(m.text())) errors.push(m.text())
})

/* ── 1. Spaces landing: hakuna Hubs · kadi 2 ─────────────── */
await page.goto(`${BASE}/#/spaces`, { waitUntil: 'networkidle' })
await page.waitForSelector('.psh-spaces__cat', { timeout: 15000 })
const catCount = await page.locator('.psh-spaces__cat').count()
ok(catCount === 2, 'Spaces: kadi za aina = 2 (Jumuiya · Channels)', `zilizopo=${catCount}`)
const bodyText = await page.locator('body').innerText()
ok(!/\bHubs\b/.test(bodyText), 'Spaces: hakuna neno "Hubs" kwenye ukurasa')
ok(/Jumuiya|Communities/.test(bodyText), 'Spaces: Jumuiya/Communities ipo')
await page.screenshot({ path: join(OUT, 'ws27-spaces-landing.png'), fullPage: true })

/* ── 2. Jumuiya ya mmiliki → Mipangilio (Hati A/B/C · media · kaguzi) ── */
const ownerCard = page.locator('.psh-spc__main', { hasText: 'Sports Hub' }).first()
if ((await ownerCard.count()) === 0) {
  // fallback: funua kadi yoyote ya jumuiya kwenye Nafasi Zangu
  await page.locator('.psh-spc__main').first().click()
} else {
  await ownerCard.click()
}
await page.waitForSelector('.psh-spth', { timeout: 10000 })
const hasMip = await page.locator('.psh-spth__tab', { hasText: 'Mipangilio' }).count()
ok(hasMip === 1, 'Jumuiya ya mmiliki: tab "Mipangilio" inaonekana', `tab=${hasMip}`)
await page.locator('.psh-spth__tab', { hasText: 'Mipangilio' }).click()
/* Control Center: CommunitySettings sasa iko chini ya sehemu "Uchapishaji" */
await page.waitForSelector('[data-community-manage]', { timeout: 10000 })
await page.locator('[data-community-manage] [role="tab"]', { hasText: 'Uchapishaji' }).click()
await page.waitForSelector('[aria-label="Uchapishaji: A · Wote"]', { timeout: 10000 })
ok((await page.locator('[aria-label^="Uchapishaji:"]').count()) === 3, 'Mipangilio: Hati 3 (A/B/C) zipo')
ok((await page.locator('[aria-label^="Media ya umma:"]').count()) === 1, 'Mipangilio: switch ya Media ya umma ipo')
ok((await page.locator('text=Kaguzi ya Machapisho').count()) >= 1, 'Mipangilio: kadi ya kaguzi ipo')
await page.screenshot({ path: join(OUT, 'ws28-mipangilio-publishing.png'), fullPage: true })

/* weka Hati B — kubonyeza radio */
await page.locator('[aria-label="Uchapishaji: B · Kukaguliwa"]').click()
await page.waitForTimeout(400)
const bChecked = await page.locator('[aria-label="Uchapishaji: B · Kukaguliwa"]').getAttribute('aria-checked')
ok(bChecked === 'true', 'Mipangilio: Hati B (Kukaguliwa) inahifadhiwa', `aria-checked=${bChecked}`)
const toastTxt = await page.locator('.psh-toast, [role="status"]').allInnerTexts().catch(() => [])
ok(
  toastTxt.some((t) => /Uchapishaji/.test(t)),
  'Mipangilio: toast ya uchapishaji inaonekana',
  toastTxt.join(' | ').slice(0, 80),
)
await page.screenshot({ path: join(OUT, 'ws29-publishing-mode-b.png'), fullPage: true })

/* rudisha A (usafi wa session kwa headful tathmini) */
await page.locator('[aria-label="Uchapishaji: A · Wote"]').click()
await page.waitForTimeout(300)

/* ── 3. Uundaji: Quick Setup + Hatua 9 ───────────────────── */
await page.goto(`${BASE}/#/spaces`, { waitUntil: 'networkidle' })
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('[aria-label="Unda Space"]', { timeout: 10000 })
await page.locator('[aria-label="Unda Space"]').click()
await page.waitForSelector('.psh-swz', { timeout: 10000 })
/* aina ya kwanza (kind stage) → Jumuiya → wizard */
if ((await page.locator('.psh-spth__tab', { hasText: 'Quick Setup' }).count()) === 0) {
  await page.locator('.psh-swz__card', { hasText: 'Community' }).first().click()
  await page.waitForTimeout(200)
  await page.getByRole('button', { name: /Continue|Next/ }).click()
  await page.waitForSelector('.psh-spth__tab', { hasText: 'Quick Setup' }, { timeout: 8000 })
}
const quickTab = page.locator('.psh-spth__tab', { hasText: 'Quick Setup' })
const fullTab = page.locator('.psh-spth__tab', { hasText: 'Hatua 9' })
ok((await quickTab.count()) === 1 && (await fullTab.count()) === 1, 'Uundaji: vifungo Quick Setup + Hatua 9 vipo')
ok((await quickTab.getAttribute('aria-pressed')) === 'true', 'Uundaji: Quick Setup ni msingi (aria-pressed=true)')
await page.screenshot({ path: join(OUT, 'ws30-create-quick.png'), fullPage: true })
await fullTab.click()
await page.waitForTimeout(300)
const dots = await page.locator('.psh-swz__dot').count()
ok(dots >= 7, 'Uundaji (kina): dots za hatua zinaonyeshwa', `dots=${dots}`)
/* Community Creation: kind → info MOJA KWA MOJA (hakuna type step).
   Endelea hadi chaguzi = hatua ya uchapishaji (info → access →
   discover → membership → chaguzi). */
const nextBtn = page.getByRole('button', { name: /Next|Continue/ })
await page.waitForSelector('text=Community Identity', { timeout: 8000 })
if (await nextBtn.isDisabled()) {
  /* jaza jina kwa mikono ikiwa draft imejaa kiasi */
  const nameInput = page.locator('.psh-swz__input').first()
  await nameInput.fill('Tech Innovators')
  await page.waitForTimeout(300)
}
for (let i = 0; i < 6 && (await page.locator('text=Uchapishaji wa wanachama').count()) === 0; i++) {
  if (await nextBtn.isDisabled()) {
    await page.locator('.psh-swz__input').first().fill('Tech Innovators')
    await page.waitForTimeout(300)
  }
  await nextBtn.click()
  await page.waitForTimeout(350)
}
await page.waitForSelector('text=Uchapishaji wa wanachama', { timeout: 8000 })
ok((await page.locator('[aria-label^="Uchapishaji:"]').count()) === 3, 'Hatua ya chaguzi: Hati A/B/C zipo kwenye wizard')
/* Global Media ni hatua yake sana (Stage 8) — chaguzi → features → groups → media */
for (let i = 0; i < 3; i++) {
  await nextBtn.click()
  await page.waitForTimeout(300)
}
await page.waitForSelector('text=Global Media Integration', { timeout: 8000 })
ok((await page.locator('text=Media ya umma (hiari)').count()) >= 1, 'Hatua ya media (Stage 8): media ya umma ipo')
await page.screenshot({ path: join(OUT, 'ws31-create-options.png'), fullPage: true })
await page.keyboard.press('Escape')
await page.goto(`${BASE}/#/home`, { waitUntil: 'networkidle' })

/* ── 4. GroupWizard: hatua 10 · parent hubaki · faragha huru ── */
await page.goto(`${BASE}/#/chat`, { waitUntil: 'networkidle' })
await page.waitForSelector('.psh-chat__fab', { timeout: 12000 })
await page.locator('.psh-chat__filters button', { hasText: 'Vikundi' }).first().click().catch(() => {})
await page.waitForTimeout(300)
await page.locator('[aria-label="Kikundi Kipya"]:visible').first().click()
await page.waitForSelector('.psh-swz[data-stage="group-wizard"]', { timeout: 10000 })
ok(await page.locator('.psh-swz[data-stage="group-wizard"]').getAttribute('data-step') === '1', 'GroupWizard: Stage 1 of 10')
ok((await page.locator('text=Group Name').count()) >= 1, 'GroupWizard: Group Name ipo')
const cont = page.getByRole('button', { name: /Continue/ })
ok(await cont.isDisabled(), 'GroupWizard: jina tupu linazuia Continue')
await page.locator('#gw-name').fill('Kikundi cha Majaribio')
await page.waitForTimeout(200)
ok(!(await cont.isDisabled()), 'GroupWizard: jina halali linafungua Continue')
await cont.click()
await page.waitForSelector('text=Parent Community (optional)', { timeout: 8000 })
ok(await page.locator('.psh-swz[data-stage="group-wizard"]').getAttribute('data-step') === '2', 'GroupWizard: Stage 2 baada ya Continue')
const parentSelect = page.locator('label:has-text("Parent Community") select').first()
const opts = await parentSelect.locator('option').allInnerTexts()
const listedOpt = opts.find((o) => /listed|private/.test(o))
ok(!!listedOpt, 'GroupWizard: jumuiya za parent zinapatikana', opts.slice(0, 4).join(' | '))
if (listedOpt) {
  const value = await parentSelect.locator(`option:text-is("${listedOpt}")`).getAttribute('value')
  await parentSelect.selectOption(value)
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: /Next/ }).click()
  await page.waitForSelector('[data-testid="access-summary"]', { timeout: 8000 })
  ok(await page.locator('.psh-swz[data-stage="group-wizard"]').getAttribute('data-step') === '3', 'GroupWizard: Stage 3 Privacy')
  const publicBtn = page.locator('.psh-swz__visRow', { hasText: 'Public Group' })
  ok((await publicBtn.isDisabled()) === false, 'GroupWizard: parent SI umma → Public HAIJAfungwa (faragha huru)')
  const hint = await page.locator('.psh-swz__hint').allInnerTexts()
  ok(hint.some((t) => /HAIITHIRIWI|huru/i.test(t)), 'GroupWizard: onyo la uhuru wa faragha', hint.join(' | ').slice(0, 120))
  ok((await page.locator('[data-testid="access-summary"]').innerText()).includes('Hidden'), 'GroupWizard: Access Summary inaonyesha Hidden (default salama)')
  await page.getByRole('button', { name: /Back/ }).click()
  await page.waitForTimeout(200)
  await page.getByRole('button', { name: /Back/ }).click()
  await page.waitForTimeout(200)
  ok((await page.locator('#gw-name').inputValue()) === 'Kikundi cha Majaribio', 'GroupWizard: jina linabaki baada ya Back')
  await page.screenshot({ path: join(OUT, 'ws32-group-parent-inherit.png'), fullPage: true })
}

/* ── 5. Gundua: hakuna Hubs · chips 10 ───────────────────── */
await page.goto(`${BASE}/#/gundua`, { waitUntil: 'networkidle' })
await page.waitForSelector('.psh-gu-chips', { timeout: 12000 })
const chips = await page.locator('.psh-gu-chip').count()
ok(chips === 10, 'Gundua: chips 10 (Hubs imeondolewa)', `zilizopo=${chips}`)
const gText = await page.locator('body').innerText()
ok(!/\bHubs\b/.test(gText), 'Gundua: hakuna neno "Hubs" wala "Hubs za Kugundua"')
ok(!/Public Hubs/.test(gText), 'Gundua: hakuna "Public Hubs"')
await page.screenshot({ path: join(OUT, 'ws33-gundua-no-hubs.png'), fullPage: true })

ok(errors.length === 0, 'Hakuna JS/console errors', errors.slice(0, 3).join(' | '))
console.log(`\n${pass}/${pass + fail} zimepita`)
await browser.close()
if (fail) process.exit(1)
