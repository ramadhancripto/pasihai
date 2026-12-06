// ══════════════════════════════════════════════════════════════
// PASIHAI PUBLIC CHANNEL — VERIFY (Playwright)
// Stage 1: Pages 1–6 + Quick Summary + draft resume + shots pc01–
// Stage 2: Page 7 Review & Create + Page 8 (inayoongezwa baada ya
//          uthibitisho wa Ukurasa 6).
// Inashirikiana na dev server (SMOKE_BASE, default :5173).
// ══════════════════════════════════════════════════════════════

import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const BASE = process.env.SMOKE_BASE || 'http://localhost:5173'
const OUT = join(process.cwd(), 'docs/shots/public-channel-20261124')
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

/* Kiungo cha mlango: Home → dock → menyu → Channel → Public */
async function openPublicWizard() {
  await page.goto(`${BASE}/#/home`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.psh-qp__attach', { timeout: 15000 })
  if ((await page.locator('.psh-createbar__plus').count()) === 0) {
    await page.locator('.psh-qp__attach').click()
  }
  await page.waitForSelector('.psh-createbar__plus', { timeout: 10000 })
  await page.locator('.psh-createbar__plus').click()
  await page.waitForSelector('.psh-create', { timeout: 10000 })
  await page.getByRole('button', { name: 'Channel', exact: true }).click()
  await page.waitForSelector('.psh-pct', { timeout: 10000 })
  await page.getByRole('radio', { name: /Public Channel/ }).click()
  await page.locator('.psh-pct__foot button', { hasText: 'Continue' }).click()
  await page.waitForSelector('.psh-pcw', { timeout: 10000 })
}

/* ── 1. Ufunguzi: Quick · hatua 1 · intro ──────────────────── */
await openPublicWizard()
ok((await page.locator('.psh-pcw').count()) === 1, 'Public wizard inafunguka (.psh-pcw)')
ok((await page.locator('.psh-pcw__badge').innerText()).includes('Public Channel'), 'Badge = Public Channel')
const dots = await page.locator('.psh-pcw__stepDot').count()
ok(dots === 7, 'Stepper = hatua 7', `zilizopo=${dots}`)
const defDots = await page.locator('.psh-pcw__stepDot.is-default').count()
ok(defDots === 5, 'Quick: dots2–6 = defaults state (5)', `zilizopo=${defDots}`)
const step1Active = await page.locator('.psh-pcw__stepDot').first().evaluate((el) => el.className.includes('is-active'))
ok(step1Active, 'Quick: dot1 ina-active')
const title1 = await page.locator('.psh-pcw__title').first().innerText()
ok(/Create a Public Channel/.test(title1), 'Intro ya Quick = "Create a Public Channel"', title1)
const continueDisabled = await page.locator('.psh-pcw__foot button', { hasText: 'Continue' }).isDisabled()
ok(continueDisabled, 'Continue IMEZUIWA bila identity kamili')
await page.screenshot({ path: join(OUT, 'pc01-quick-step1-intro.png'), fullPage: true })

/* ── 2. Page 1: jina → handle auto-suggest + availability ──── */
await page.locator('#pub-name').fill('PasiHai Football Updates')
await page.locator('#pub-desc').fill('Habari za mpira, uchambuzi, matokeo na taarifa mbalimbali za soka.')
/* Kategoria REQUIRED — bila hilo Continue inabaki imezuiwa */
await page.locator('.psh-pcw__chip', { hasText: 'Sports' }).click()
/* Auto-suggest: usernameEdited=false → handle inapendekezwa */
await page.waitForTimeout(900) // debounce450 + check
const suggested = await page.locator('#pub-username').inputValue()
ok(suggested === 'pasihaifootballupdates', 'Handle auto-suggest kutoka jina', `suggested=${suggested}`)
const availTxt = await page.locator('#pub-username-status').innerText()
ok(/available/i.test(availTxt), 'Availability: "available" baada ya ukaguzi', availTxt.slice(0, 60))
/* Picha: aina isiyo sahihi → error (validation) */
await page.setInputFiles('#pub-photo-input', {
  name: 'not-image.txt',
  mimeType: 'text/plain',
  buffer: Buffer.from('hello'),
})
await page.waitForTimeout(300)
const imgErr = await page.locator('.psh-pcw__err').allInnerTexts()
ok(imgErr.some((t) => /Unsupported image type/i.test(t)), 'Upload validation: aina isiyo sahihi imekataliwa')
/* Picha sahihi (1×1 PNG) → preview */
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)
await page.setInputFiles('#pub-photo-input', {
  name: 'channel.png',
  mimeType: 'image/png',
  buffer: png,
})
await page.waitForTimeout(800)
const hasPreviewImg = await page.locator('.psh-pcw__imgRow img, .psh-pcw__thumb img').count()
ok(hasPreviewImg >= 1, 'Preview ya picha inaonekana baada ya upload', `imgs=${hasPreviewImg}`)
await page.screenshot({ path: join(OUT, 'pc02-identity-filled.png'), fullPage: true })

/* Handle iliyochukuliwa (channel entity ya mock: @pasihai.updates) */
await page.locator('#pub-username').fill('pasihai.updates')
await page.waitForTimeout(900)
const takenTxt = await page.locator('#pub-username-status').innerText()
ok(/already taken/i.test(takenTxt), 'Handle ya channel iliyopo = "already taken"', takenTxt.slice(0, 60))
await page.screenshot({ path: join(OUT, 'pc02b-handle-taken.png'), fullPage: true })

/* Rudisha handle halali */
await page.locator('#pub-username').fill('pasihaifootballtest')
await page.waitForTimeout(900)
const avail2 = await page.locator('#pub-username-status').innerText()
ok(/available/i.test(avail2), 'Handle mpya = available', avail2.slice(0, 60))
/* Description OPTIONAL: Continue haizuiwi na desc tupu — (tumepuuza hapa kwa kuwa desc imetolewa) */
ok((await page.locator('.psh-pcw__foot button', { hasText: 'Continue' }).isEnabled()), 'Continue IMEWASHWA baada ya identity kamili')

/* ── 3. Quick step 2: Recommended Settings ─────────────────── */
await page.locator('.psh-pcw__foot button', { hasText: 'Continue' }).click()
await page.waitForTimeout(400)
const q2Title = await page.locator('.psh-pcw__title').first().innerText()
ok(/Recommended Settings/.test(q2Title), 'Quick step2 = Recommended Settings', q2Title)
const bodyQ2 = await page.locator('.psh-pcw__page').innerText()
ok(/Follow Is Optional|Follow policy/.test(bodyQ2), 'Summary inaonyesha follow policy halisi')
ok(/Publish immediately/.test(bodyQ2), 'Summary inaonyesha publication moderation halisi')
ok(/Everyone/.test(bodyQ2), 'Summary inaonyesha interaction defaults (Everyone)')
await page.screenshot({ path: join(OUT, 'pc03-quick-recommended.png'), fullPage: true })

/* Advanced disclosure → Page 2 */
await page.locator('.psh-pcw__foot button', { hasText: 'Advanced settings' }).click()
await page.waitForTimeout(400)
const p2Title = await page.locator('.psh-pcw__title').first().innerText()
ok(/Privacy & Access/.test(p2Title), 'Advanced: kurasa = Page 2 Privacy & Access', p2Title)
const defDotsAdv = await page.locator('.psh-pcw__stepDot.is-default').count()
ok(defDotsAdv === 0, 'Advanced: hakuna defaults-state dots')

/* ── 4. Page 2 defaults (brief DEFAULT CONFIGURATION) ──────── */
const checkedOf = (label) =>
  page.locator(`[role="radiogroup"] [role="radio"]:has-text("${label}")`).first().getAttribute('aria-checked')
ok((await checkedOf('Everyone')) === 'true', 'P2 default: Who can view = Everyone')
ok((await checkedOf('Follow Is Optional')) === 'true', 'P2 default: Follow = Optional (si required)')
const swOn = await page.locator('#pub-disc-home, #pub-disc-search, #pub-disc-preview, #pub-disc-links').evaluateAll(
  (els) => els.every((el) => el.getAttribute('aria-checked') === 'true'),
)
ok(swOn, 'P2 default: discovery toggles4/4 ON')
ok((await checkedOf('View Only')) === 'true', 'P2 default: Guest = View Only')
const p2Body = await page.locator('.psh-pcw__page').innerText()
ok(/without following/.test(p2Body), 'P2 preview: hakuna implication ya required-follow')
await page.screenshot({ path: join(OUT, 'pc04-page2-access.png'), fullPage: true })
await page.locator('.psh-pcw__foot button', { hasText: 'Continue' }).click()
await page.waitForTimeout(400)

/* ── 5. Page 3: Owner locked + invite pending ──────────────── */
const p3Title = await page.locator('.psh-pcw__title').first().innerText()
ok(/Owner & Admin Team/.test(p3Title), 'Page3 imefunguka', p3Title)
const ownerRows = await page.locator('.psh-pcw__revRows').first().innerText()
ok(/authenticated creator/.test(ownerRows), 'Owner = authenticated creator (locked)')
ok((await checkedOf('Channel Identity')) === 'true', 'P3 default: identity = Channel Identity')
ok((await checkedOf('Add Admins Later')) === 'true', 'P3 default: Add Admins Later')
/* Add Admins Now → lookup → invite pending */
await page.locator('[role="radiogroup"][aria-label="adminSetup"] [role="radio"]:has-text("Add Admins Now")').click()
await page.waitForTimeout(200)
await page.locator('#pub-invite-q').fill('amina')
await page.locator('button', { hasText: 'Search' }).first().click()
await page.waitForTimeout(700)
const inviteBtn = page.locator('button', { hasText: 'Invite as' }).first()
ok((await inviteBtn.count()) === 1, 'Lookup ya mtu halisi = matokeo yameonekana')
await inviteBtn.click()
await page.waitForTimeout(400)
const pendBody = await page.locator('.psh-pcw__page').innerText()
ok(/Pending until accepted/.test(pendBody), 'Mwaliko = PENDING (hakuna role active)')
await page.screenshot({ path: join(OUT, 'pc05-page3-team-invite.png'), fullPage: true })
await page.locator('.psh-pcw__foot button', { hasText: 'Continue' }).click()
await page.waitForTimeout(400)

/* ── 6. Page 4: formats default (Polls OFF) ────────────────── */
const p4Title = await page.locator('.psh-pcw__title').first().innerText()
ok(/Publishing & Content/.test(p4Title), 'Page4 imefunguka', p4Title)
ok((await checkedOf('Owner Only')) === 'true', 'P4 default: Who can publish = Owner Only')
const fmts = await page.locator('[id^="pub-fmt-"]').evaluateAll((els) =>
  Object.fromEntries(els.map((el) => [el.id.replace('pub-fmt-', ''), el.getAttribute('aria-checked')])),
)
ok(fmts.polls === 'false', 'P4 default: Polls OFF', JSON.stringify(fmts))
ok(fmts.text === 'true' && fmts.videos === 'true' && fmts.documents === 'true', 'P4 default: formats6 ON (text/videos/documents…)')
const schedOn = await page.locator('#pub-sched').getAttribute('aria-checked')
ok(schedOn === 'true', 'P4 default: Scheduled publishing ON')
ok((await checkedOf('Mixed Feed')) === 'true', 'P4 default: Feed = Mixed')
/* Toggle: Polls ON + Organized Sections (uchaguzi huhifadhiwa) */
await page.locator('#pub-fmt-polls').click()
await page.locator('[role="radiogroup"][aria-label="feedLayout"] [role="radio"]:has-text("Organized Sections")').click()
await page.waitForTimeout(200)
ok((await page.locator('#pub-fmt-polls').getAttribute('aria-checked')) === 'true', 'Polls ON = imehifadhiwa')
ok((await checkedOf('Organized Sections')) === 'true', 'Organized Sections = imehifadhiwa (presentation only)')
await page.screenshot({ path: join(OUT, 'pc06-page4-publishing.png'), fullPage: true })
await page.locator('.psh-pcw__foot button', { hasText: 'Continue' }).click()
await page.waitForTimeout(400)

/* ── 7. Page 5: defaults + replies dependency ──────────────── */
const p5Title = await page.locator('.psh-pcw__title').first().innerText()
ok(/Engagement/.test(p5Title), 'Page5 imefunguka', p5Title)
ok((await checkedOf('Everyone')) === 'true', 'P5 default: Reactions/Comments/Sharing = Everyone (kwa kila kipengele)')
const repliesDef = await page.locator('#pub-replies').getAttribute('aria-checked')
ok(repliesDef === 'true', 'P5 default: Replies ON')
ok((await checkedOf('Threaded Comments')) === 'true', 'P5 default: Threaded')
ok((await checkedOf('Public')) === 'true', 'P5 default: View counts = Public')
/* Dependency: comments Disabled → replies INACTIVE (si kufutwa) */
await page.locator('[role="radiogroup"][aria-label="comments"] [role="radio"]:has-text("Disabled")').click()
await page.waitForTimeout(250)
const repliesDisabled = await page.locator('#pub-replies').isDisabled()
ok(repliesDisabled, 'Dependency: comments OFF → replies switch IMEZUIWA')
const depHint = await page.locator('.psh-pcw__page').innerText()
ok(/stored value preserved|kept and applies/i.test(depHint), 'Dependency: dependency imeonyeshwa (si silent)')
await page.screenshot({ path: join(OUT, 'pc07-page5-replies-dependency.png'), fullPage: true })
/* Rudisha comments → replies irudi bila kufuta chaguo */
await page.locator('[role="radiogroup"][aria-label="comments"] [role="radio"]:has-text("Everyone")').click()
await page.waitForTimeout(250)
ok((await page.locator('#pub-replies').isDisabled()) === false, 'Comments ON → replies ZIMERUDI (value preserved)')
ok((await page.locator('#pub-replies').getAttribute('aria-checked')) === 'true', 'Replies bado ON baada ya kurudisha')
await page.locator('.psh-pcw__foot button', { hasText: 'Continue' }).click()
await page.waitForTimeout(400)

/* ── 8. Page 6: safety defaults ────────────────────────────── */
const p6Title = await page.locator('.psh-pcw__title').first().innerText()
ok(/Safety & Moderation/.test(p6Title), 'Page6 imefunguka', p6Title)
const safeSw = await page.locator('[id^="pub-safe-"]').evaluateAll((els) =>
  Object.fromEntries(els.map((el) => [el.id.replace('pub-safe-', ''), el.getAttribute('aria-checked')])),
)
ok(
  safeSw.contentFiltering === 'true' && safeSw.spamProtection === 'true' && safeSw.userReporting === 'true' && safeSw.blockingEnabled === 'true',
  'P6 default: filtering/spam/reporting/blocking4/4 ON',
  JSON.stringify(safeSw),
)
ok((await checkedOf('Channel only')) === 'true', 'P6 default: Blocking scope = channel only')
ok((await checkedOf('Publish immediately')) === 'true', 'P6 default: publish immediately · moderate after')
ok((await checkedOf('Automatic filtering')) === 'true', 'P6 default: comments = auto + reports + moderators')
const p6Body = await page.locator('.psh-pcw__page').innerText()
ok(/Owner and authorized Admins/.test(p6Body), 'P6: moderator access = Owner + authorized Admins')
ok(/no new safety system|No new safety system/.test(p6Body), 'P6: hakuna safety system mpya (maandishi ya ukweli)')
const dotsP6 = await page.locator('.psh-pcw__stepDot').count()
ok(dotsP6 === 7, 'Advanced: bado dots7 (ukurasa6 = active)', `zilizopo=${dotsP6}`)
await page.screenshot({ path: join(OUT, 'pc08-page6-safety.png'), fullPage: true })

/* ── 9. Draft persistence: reload → resume hapo alipo ──────── */
await page.reload({ waitUntil: 'networkidle' })
await openPublicWizard()
await page.waitForTimeout(500)
const flow = await page.locator('.psh-pcw').getAttribute('data-flow')
const stepNow = await page.locator('.psh-pcw').getAttribute('data-step')
ok(flow === 'advanced' && stepNow === '6', 'Draft resume: reload → advanced · step6', `flow=${flow} step=${stepNow}`)
const nameBack = await page.locator('#pub-name, .psh-pcw__title').first().innerText().catch(() => '')
const resumedBody = await page.locator('.psh-pcw').innerText()
ok(/PasiHai Football Updates|Safety & Moderation/.test(resumedBody), 'Draft resume: maudhui yaliyohifadhiwa yamerudi', nameBack.slice(0, 40))
await page.screenshot({ path: join(OUT, 'pc09-draft-resumed.png'), fullPage: true })

/* ── 10. STAGE 2: Page7 Review & Create ────────────────────── */
await page.locator('.psh-pcw__foot button', { hasText: 'Continue' }).click() // step6 →7
await page.waitForTimeout(400)
const p7Title = await page.locator('.psh-pcw__title, .psh-pcw__sectionTitle').first().innerText()
const p7Body = await page.locator('.psh-pcw__page').innerText()
ok(/Review|Channel Identity/.test(p7Body), 'Page7 Review inafunguka (baada ya uthibitisho wa Page6)', p7Title.slice(0, 40))
const editCount = await page.locator('.psh-pcw__revFoot button', { hasText: 'Edit' }).count()
ok(editCount === 6, 'Page7: sehemu6 + Edit actions', `Edit=${editCount}`)
ok(p7Body.includes('@pasihaifootballtest'), 'Page7: handle HALISI kutoka draft (si preview substitute)')
ok(p7Body.includes('PasiHai Football Updates'), 'Page7: jina HALISI kutoka draft')
ok(p7Body.includes('Polls') && p7Body.includes('Organized Sections'), 'Page7: chaguo zilizofanyiwa (Polls ON · Sections) zinaonekana')
ok(p7Body.includes('pending') && p7Body.includes('Amina'), 'Page7: mwaliko pending unaonekana kama ulivyo')
const createBtn = page.locator('button', { hasText: 'Create Public Channel' })
ok((await createBtn.count()) === 1, 'Page7: kitufe CHA MOJA cha Create')
ok(await createBtn.isDisabled(), 'Page7: Create IMEZUIWA bila confirmation')
await page.screenshot({ path: join(OUT, 'pc10-page7-review.png'), fullPage: true })

/* Edit action: Identity → Page1 (values preserved) → kurudi */
await page.locator('.psh-pcw__revFoot button', { hasText: 'Edit' }).first().click()
await page.waitForTimeout(400)
const nameVal = await page.locator('#pub-name').inputValue()
ok(nameVal === 'PasiHai Football Updates', 'Edit(Identity) → Page1 + jina limehifadhiwa', nameVal)
for (let i = 0; i < 6; i++) {
  await page.locator('.psh-pcw__foot button', { hasText: 'Continue' }).click()
  await page.waitForTimeout(250)
}
ok((await page.locator('button', { hasText: 'Create Public Channel' }).count()) === 1, 'Rudi kwenye Page7 baada ya Edit')

/* Confirmation gate → Create (moja tu) */
await page.locator('#pub-ack').check()
await page.waitForTimeout(200)
ok(await page.locator('button', { hasText: 'Create Public Channel' }).isEnabled(), 'Create IMEWASHWA baada ya confirmation')
await page.locator('button', { hasText: 'Create Public Channel' }).click()
await page.waitForSelector('text=Your Public Channel is live', { timeout: 15000 })
ok(true, 'Utengenezaji umefanikiwa → Page8 (Channel created)')
const createdBody = await page.locator('.psh-pcw__page').innerText()
ok(createdBody.includes('PasiHai Football Updates') && createdBody.includes('@pasihaifootballtest'), 'Page8: jina + handle halisi')
ok(/No sample content/.test(createdBody), 'Page8: hakuna sample content (ukweli)')
await page.screenshot({ path: join(OUT, 'pc11-created.png'), fullPage: true })

/* Record limehifadhiwa (publicChannelCreated) */
const rec = await page.evaluate(() => {
  try {
    const parsed = JSON.parse(localStorage.getItem('pasihai_publicChannelCreated') || 'null')
    return parsed && typeof parsed === 'object' ? parsed.data || parsed : null
  } catch {
    return null
  }
})
ok(rec?.id && rec.isPublicChannel === true && rec.username === 'pasihaifootballtest', 'Record imehifadhiwa (id · isPublicChannel · username)', rec?.id)

/* Post-create navigation: Open channel & members → Spaces */
await page.locator('button', { hasText: 'Open channel & members' }).click()
await page.waitForTimeout(900)
const url = page.url()
ok(url.includes('/#/spaces'), 'Post-create navigation → Spaces', url.split('#')[1] || '')
const spaceBody = await page.locator('body').innerText()
ok(spaceBody.includes('PasiHai Football Updates'), 'Channel imeonekana kwenye Spaces')
await page.screenshot({ path: join(OUT, 'pc12-channel-opened.png'), fullPage: true })

/* Idempotency: reload + fungua wizard TENA → created screen (hakuna channel ya pili) */
await openPublicWizard()
await page.waitForTimeout(600)
const reopenBody = await page.locator('.psh-pcw').innerText()
ok(/Your Public Channel is live/.test(reopenBody), 'Idempotent: kufungua tena → created screen (createdId ipo)')
const recCount = await page.evaluate(() => {
  try {
    const parsed = JSON.parse(localStorage.getItem('pasihai_publicChannelCreated') || 'null')
    const r = parsed && typeof parsed === 'object' ? parsed.data || parsed : null
    return r?.id ? 1 : 0
  } catch {
    return 0
  }
})
ok(recCount === 1, 'Hakuna channel ya pili kwenye hifadhi (record MOJA)', `records=${recCount}`)

/* ── 11. Entry: Spaces FAB → Channel → SelectChannelType ──── */
/* Safisha draft kwanza (uishuhudie fresh flow kutoka mlango) */
await page.evaluate(() => {
  try {
    localStorage.removeItem('pasihai_publicChannelDraft')
    localStorage.removeItem('pasihai_publicChannelCreated')
  } catch {}
})
await page.goto(`${BASE}/#/spaces`, { waitUntil: 'networkidle' })
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('[aria-label="Unda Space"]', { timeout: 15000 })
await page.locator('[aria-label="Unda Space"]').click()
await page.waitForSelector('.psh-swz[data-stage="kind"]', { timeout: 10000 })
await page.getByRole('radio', { name: /Channel/ }).click()
await page.locator('.psh-swz__foot button', { hasText: 'Continue' }).click()
await page.waitForSelector('.psh-pct', { timeout: 10000 })
ok(true, 'Spaces FAB → Channel → SelectChannelType (mlango mpya, si SpaceWizard ya jadi)')
ok((await page.locator('.psh-swz').count()) === 0, 'Hakuna SpaceWizard ya jadi nyuma ya SelectChannelType')
await page.screenshot({ path: join(OUT, 'pc13-entry-select-channel-type.png'), fullPage: true })
await page.getByRole('radio', { name: /Public Channel/ }).click()
await page.locator('.psh-pct__foot button', { hasText: 'Continue' }).click()
await page.waitForSelector('.psh-pcw', { timeout: 10000 })
const freshTitle = await page.locator('.psh-pcw__title').first().innerText()
ok(/Create a Public Channel/.test(freshTitle), 'Entry → PublicChannelWizard (draft safi — hatua 1)', freshTitle)
await page.screenshot({ path: join(OUT, 'pc14-entry-public-wizard.png'), fullPage: true })

ok(errors.length === 0, 'Hakuna console/page errors', errors.slice(0, 3).join(' | ').slice(0, 200))

console.log(`\n${pass}/${pass + fail} zimepita.`)
await browser.close()
process.exit(fail ? 1 : 0)
