import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

// ══════════════════════════════════════════════════════════════
// PASIHAI — COMMUNITY CREATION · STAGE 1 VERIFY
// Tests: required identity · skip optional · upload/preview ·
// live preview · taken/invalid handle · min lengths · draft
// persistence · mobile+desktop · storage validation.
// Usage: node scripts/verify-community-creation-stage1.mjs
// ══════════════════════════════════════════════════════════════

const BASE = process.env.SMOKE_BASE || 'http://localhost:5173'
const OUT = join(process.cwd(), 'docs/shots/community-creation-stage1-20261124')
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

const PNG_1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)
const PNG_2 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEUlEQVR42mP8z8Dwn4EIwHiqEAAl8AMKd9amkgAAAABJRU5ErkJggg==',
  'base64',
)
const HUGE = Buffer.alloc(5 * 1024 * 1024 + 1, 1)

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => {
  if (m.type() === 'error' && !/favicon|Download the React DevTools/i.test(m.text())) errors.push(m.text())
})

const nextBtn = () => page.getByRole('button', { name: /^Next/ })
const handleStatus = () => page.locator('.psh-swz__handleStatus')
const preview = () => page.locator('[aria-label="Community identity preview"]')

async function openWizardInfo() {
  await page.goto(`${BASE}/#/spaces`, { waitUntil: 'networkidle' })
  await page.waitForSelector('[aria-label="Unda Space"]', { timeout: 15000 })
  await page.locator('[aria-label="Unda Space"]').click()
  await page.waitForSelector('.psh-swz', { timeout: 10000 })
  await page.locator('.psh-swz__card', { hasText: 'Community' }).first().click()
  await page.getByRole('button', { name: /Continue|Next/ }).click()
  /* Community Creation: kind → hatua 1 (identity) MOJA KWA MOJA —
     hakuna type step tena (Stage 2–10 flow). */
  await page.waitForSelector('text=Community Identity', { timeout: 8000 })
}

async function waitHandle(text, timeout = 8000) {
  await page.waitForFunction(
    (t) => (document.querySelector('.psh-swz__handleStatus')?.textContent || '').includes(t),
    text,
    { timeout },
  )
}

/* ── 1–2. Fomu ya lazima + optional zinaweza kuruka ─────────── */
await openWizardInfo()
ok((await page.locator('text=Community Name').count()) >= 1, 'Jina la lazima: label "Community Name" ipo')
ok((await page.locator('text=Community Handle').count()) >= 1, 'Handle ya lazima: label "Community Handle" ipo')
ok((await preview().count()) === 1, 'Live identity preview ipo kwenye hatua ya identity')
ok((await page.locator('.psh-swz__input').first().getAttribute('placeholder')) !== null, 'Name input ni input ya kwanza (.psh-swz__input)')
await waitHandle('This handle is available.')
ok(true, 'Handle ya msingi inapatikana (availability ya backend imepitika)')
ok((await nextBtn().isEnabled()), 'Next inawaka bila logo/cover/description (optional zimepurwa)')
/* kategoria hiari: thamani ni tupu bila kuzuia */
const catVal = await page.locator('label:has-text("Community Category") select').inputValue()
ok(catVal === '', 'Kategoria ni hiari (inaweza kuwa tupu)', `value="${catVal}"`)
/* ondoa maelezo ya msingi → bado Next */
await page.locator('textarea.psh-swz__area').fill('')
ok((await nextBtn().isEnabled()), 'Maelezo yameondolewa → Next bado inawaka (hiari)')
ok((await page.locator('.psh-swz__idPrevDesc--empty').count()) === 1, 'Preview inaonyesha hali tupu ya maelezo (default honest)')
await page.screenshot({ path: join(OUT, 'sc01-identity-basic.png'), fullPage: true })

/* ── 3. Dots za full mode = 11 (Community Creation Stage 1–10) ─ */
await page.locator('.psh-spth__tab', { hasText: 'Hatua 9' }).click()
await page.waitForTimeout(300)
const dots = await page.locator('.psh-swz__dot').count()
ok(dots === 11, 'Full mode: dots = 11 (hatua 10 + success)', `dots=${dots}`)
await page.locator('.psh-spth__tab', { hasText: 'Quick Setup' }).click()
await page.waitForTimeout(200)

/* ── 4. Upload + preview (logo · cover) + replace/remove ────── */
await page.locator('[aria-label="Choose community cover image"]').setInputFiles({
  name: 'cover.png',
  mimeType: 'image/png',
  buffer: PNG_1,
})
await page.waitForSelector('[aria-label="Community cover preview"]', { timeout: 8000 })
ok(true, 'Cover preview inaonekana mara baada ya kuchagua (papo hapo)')
await page.waitForSelector('.psh-swz__upError', { timeout: 8000 })
const upErr1 = await page.locator('.psh-swz__upError').allInnerTexts()
ok(
  upErr1.some((t) => /Cloudinary/.test(t)),
  'Upload ya nyuma ni ya wazi (Cloudinary haijaandaliwa bila .env) — hakuna kimya kimya',
  upErr1.join(' | ').slice(0, 90),
)
ok((await page.locator('[aria-label="Community cover preview"]').getAttribute('src'))?.startsWith('blob:'), 'Preview ya cover inatumia URL ya ndani')

await page.locator('[aria-label="Choose community logo image"]').setInputFiles({
  name: 'logo.png',
  mimeType: 'image/png',
  buffer: PNG_1,
})
await page.waitForSelector('[aria-label="Community logo preview"]', { timeout: 8000 })
ok(true, 'Logo preview inaonekana (default icon imebadilishwa)')

/* replace */
await page.locator('[aria-label="Choose community cover image"]').setInputFiles({
  name: 'cover2.png',
  mimeType: 'image/png',
  buffer: PNG_2,
})
await page.waitForTimeout(400)
ok((await page.locator('[aria-label="Community cover preview"]').count()) === 1, 'Cover inaweza kubadilishwa (Replace)')

/* aina batili */
await page.locator('[aria-label="Choose community cover image"]').setInputFiles({
  name: 'notes.txt',
  mimeType: 'text/plain',
  buffer: Buffer.from('not an image'),
})
await page.waitForTimeout(300)
const errAfterType = await page.locator('.psh-swz__upError').allInnerTexts()
ok(
  errAfterType.some((t) => /Unsupported image type/.test(t)),
  'Aina batili imekataliwa (storage validation)',
)
ok((await page.locator('[aria-label="Community cover preview"]').count()) === 1, 'Hitilafu ya aina haiondoi data iliyoingia')

/* ukubwa batili (zaidi ya 5MB) */
await page.locator('[aria-label="Choose community logo image"]').setInputFiles({
  name: 'huge.png',
  mimeType: 'image/png',
  buffer: HUGE,
})
await page.waitForTimeout(400)
const errAfterSize = await page.locator('.psh-swz__upError').allInnerTexts()
ok(errAfterSize.some((t) => /too large/.test(t)), 'Faili kuliko 5MB limekataliwa (storage limit)')

/* remove */
await page.locator('.psh-swz__idBlock').first().locator('button:has-text("Remove")').click()
await page.waitForTimeout(300)
ok((await page.locator('[aria-label="Community cover preview"]').count()) === 0, 'Cover inaweza kuondolewa (Remove) → icon ya msingi inarudi')
await page.screenshot({ path: join(OUT, 'sc02-uploads.png'), fullPage: true })

/* ── 5. Live preview hujibu mabadiliko yote ─────────────────── */
await page.locator('.psh-swz__input').first().fill('Kilimanjaro Climbers')
await waitHandle('This handle is available.')
ok(
  (await page.locator('.psh-swz__idPrevName').innerText()) === 'Kilimanjaro Climbers',
  'Preview jina hujibu papo hapo',
)
await page.locator('label:has-text("Community Category") select').selectOption('Technology')
ok((await page.locator('.psh-swz__idPrevChip').innerText()) === 'Technology', 'Preview kategoria (chip) hujibu')
await page.locator('textarea.psh-swz__area').fill('Climbers of Kilimanjaro and friends.')
await page.waitForTimeout(200)
ok(
  (await page.locator('.psh-swz__idPrevDesc').innerText()) === 'Climbers of Kilimanjaro and friends.',
  'Preview maelezo hujibu',
)

/* Advanced: tagline + show_category */
await page.locator('button:has-text("Advanced Settings")').click()
await page.waitForTimeout(200)
ok((await page.locator('button:has-text("Advanced Settings")').getAttribute('aria-expanded')) === 'true', 'Advanced Settings inafunguka (collapsible, si lazima)')
await page.locator('label:has-text("Short tagline") input').fill('Up the roof of Africa')
await page.waitForTimeout(200)
ok((await page.locator('.psh-swz__idPrevTag').innerText()) === 'Up the roof of Africa', 'Preview tagline hujibu')
await page.locator('.psh-swz__check input').uncheck()
ok((await page.locator('.psh-swz__idPrevChip').count()) === 0, 'Kuonyesha/kuficha kategoria kwenye preview hujibu (show_category)')
await page.locator('.psh-swz__check input').check()
await page.screenshot({ path: join(OUT, 'sc03-live-preview.png'), fullPage: true })

/* ── 6. Handle isiyopatikana (backend uniqueness) ───────────── */
await page.locator('.psh-swz__input--handle').fill('neema_creates')
await waitHandle('That handle is already taken.')
ok(true, 'Handle iliyochukuliwa inakataliwa (backend check — seed @neema_creates)')
ok((await nextBtn().isDisabled()), 'Next IMEFUNGWA kwa handle isiyopatikana')

/* ── 7. Handle batili + urefu wa chini ──────────────────────── */
await page.locator('.psh-swz__input--handle').fill('ab')
await waitHandle('Use only lowercase letters')
ok(true, 'Handle chini ya herufi 3 = invalid (inline error)')
ok((await nextBtn().isDisabled()), 'Next IMEFUNGWA kwa handle batili')

/* normalization: herufi kubwa/nafasi/harufu zisizoruhusiwa huondolewa */
await page.locator('.psh-swz__input--handle').fill('@Stage 1_Demo!')
const normalized = await page.locator('.psh-swz__input--handle').inputValue()
ok(normalized === 'stage1_demo', 'Handle inasanitishwa (lowercase · herufi/namba/underscore pekee)', `value="${normalized}"`)

await page.locator('.psh-swz__input--handle').fill('stage1_demo')
await waitHandle('This handle is available.')
ok(true, 'Handle huru inapatikana (checking → available)')

/* jina chini ya herufi 3 */
const nameInput = page.locator('.psh-swz__input').first()
await nameInput.fill('ab')
await nameInput.blur()
await page.waitForTimeout(200)
ok((await page.locator('.psh-swz__fieldErr').count()) >= 1, 'Jina chini ya herufi3 = inline error')
ok((await nextBtn().isDisabled()), 'Next IMEFUNGWA kwa jina batili')
await nameInput.fill('Kilimanjaro Climbers')
await page.waitForTimeout(200)
ok((await nextBtn().isEnabled()), 'Kurekebisha jina → Next inarudi (name min3 + handle available)')
await page.screenshot({ path: join(OUT, 'sc04-validation.png'), fullPage: true })

/* ── 8. Draft haipotei kukimbia/kurudi ──────────────────────── */
await page.locator('label:has-text("Community Category") select').selectOption('Sports')
await page.locator('textarea.psh-swz__area').fill('Draft must survive navigation.')
await page.waitForTimeout(400) // persist effect
/* reload (sheet husafishwa; draft iko localStorage → hubaki) kisha rudisha wizard */
await page.reload({ waitUntil: 'networkidle' })
await openWizardInfo()
await page.waitForTimeout(900) // restore + availability re-check
ok((await page.locator('.psh-swz__input').first().inputValue()) === 'Kilimanjaro Climbers', 'Draft: jina limehifadhiwa na kurudi')
{ const hv = await page.locator('.psh-swz__input--handle').inputValue(); ok(hv === 'stage1_demo', 'Draft: handle imehifadhiwa na kurudi', `value="${hv}"`) }
ok((await page.locator('label:has-text("Community Category") select').inputValue()) === 'Sports', 'Draft: kategoria imehifadhiwa')
ok(
  (await page.locator('textarea.psh-swz__area').inputValue()) === 'Draft must survive navigation.',
  'Draft: maelezo yamehifadhiwa',
)
await waitHandle('This handle is available.')
ok((await nextBtn().isEnabled()), 'Baada ya kurudi: availability hupimwa upya na Next inawaka')
await page.screenshot({ path: join(OUT, 'sc05-draft-persist.png'), fullPage: true })

/* ── 9. Mobile + desktop responsiveness ─────────────────────── */
await page.setViewportSize({ width: 390, height: 844 })
await page.waitForTimeout(400)
const scrollW = await page.evaluate(() => document.documentElement.scrollWidth)
ok(scrollW <= 395, 'Mobile390: hakuna horizontal overflow', `scrollWidth=${scrollW}`)
ok((await preview().isVisible()), 'Mobile390: preview inaonekana (juu ya fomu)')
await page.screenshot({ path: join(OUT, 'sc06-mobile.png'), fullPage: true })

await page.setViewportSize({ width: 1280, height: 900 })
await page.waitForTimeout(400)
const prevBox = await preview().boundingBox()
const formBox = await page.locator('.psh-swz__idForm').boundingBox()
ok(!!prevBox && !!formBox && prevBox.x > formBox.x, 'Desktop1280: preview upande wa kulia (grid2-column)', `prev.x=${prevBox?.x} form.x=${formBox?.x}`)
await page.screenshot({ path: join(OUT, 'sc07-desktop.png'), fullPage: true })

/* ── 10. Hakuna JS errors ───────────────────────────────────── */
ok(errors.length === 0, 'Hakuna JS/console errors', errors.slice(0, 3).join(' | '))

await browser.close()
console.log(`\nStage 1 verify: ${pass}/${pass + fail} zimepita`)
process.exit(fail === 0 ? 0 : 1)
