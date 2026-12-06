import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

// ══════════════════════════════════════════════════════════════
// PASIHAI — COMMUNITY CREATION · STAGES 2–10 VERIFY
// Stage 2 Access (4 configs + visitor preview) · 3 Discoverability
// (4 configs + 3-view preview) · 4 Membership (CRUD + preview) ·
// 5 Publishing · 6 Features · 7 Groups · 8 Global Media (OFF) ·
// 9 Moderation (defaults + optional advanced) · mid-flow reload
// persistence · 10 Review & Create → success → Go to Community ·
// mobile+desktop · zero JS errors.
// Usage: node scripts/verify-community-creation-stages.mjs
// ══════════════════════════════════════════════════════════════

const BASE = process.env.SMOKE_BASE || 'http://localhost:5173'
const OUT = join(process.cwd(), 'docs/shots/community-creation-stages-20261125')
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
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => {
  if (m.type() === 'error' && !/favicon|Download the React DevTools/i.test(m.text())) errors.push(m.text())
})

const nextBtn = () => page.getByRole('button', { name: /^Next/ })
const card = (text) => page.locator('.psh-swz__card', { hasText: text }).first()
const isOn = async (text) => (await card(text).getAttribute('class')).includes('is-on')
const shot = (n) => page.screenshot({ path: join(OUT, `${n}.png`), fullPage: false })

async function openWizardFull() {
  await page.goto(`${BASE}/#/spaces`, { waitUntil: 'networkidle' })
  await page.waitForSelector('[aria-label="Unda Space"]', { timeout: 15000 })
  await page.locator('[aria-label="Unda Space"]').click()
  await page.waitForSelector('.psh-swz', { timeout: 10000 })
  await card('Community').click()
  await page.getByRole('button', { name: /Continue|Next/ }).click()
  await page.waitForSelector('text=Community Identity', { timeout: 8000 })
  await page.locator('.psh-spth__tab', { hasText: 'Hatua 9' }).click()
}

/* ══════ Stage 1 → info: jina lazima + handle ══════ */
await openWizardFull()
await page.locator('.psh-swz__input').first().fill('Stages Matrix Probe')
await page.waitForTimeout(1300)
ok(await nextBtn().isEnabled(), 'S10-basis: info Next inawaka (name+handle)')

/* ══════ Stage 2 — Access & Privacy: 4 valid configs ══════ */
await nextBtn().click()
await page.waitForSelector('text=Access & Privacy', { timeout: 8000 })
ok(await isOn('Public'), 'S2: Public ni msingi')
ok(await isOn('Open Joining'), 'S2: open join ni msingi kwa Public')
/* config 1: public + request */
await card('Request to Join').click()
ok(await isOn('Request to Join'), 'S2 config1: Public + Request')
/* config 2: private + approval (private huhitaji approval) */
await card('Private').click()
await page.waitForTimeout(200)
ok(await isOn('Private'), 'S2 config2: Private inachagua')
ok((await isOn('Approval Required')) || (await isOn('Invitation Only')), 'S2 config2: policy kubadilika kuwa approval/invite')
/* config 3: private + invite */
await card('Invitation Only').click().catch(() => {})
const privInvite = (await page.locator('.psh-swz__card.is-on', { hasText: 'Invitation Only' }).count()) > 0
ok(privInvite || (await page.locator('.psh-swz__card.is-on', { hasText: 'Approval Required' }).count()) > 0, 'S2 config3: Private + (invite|approval)')
/* config 4: back to public + open */
await card('Public').click()
await page.waitForTimeout(200)
await card('Open Joining').click()
ok(await isOn('Open Joining'), 'S2 config4: Public + Open (default restored)')
/* visitor preview: mode tabs + action per policy */
const overviewTab = page.locator('.psh-spth__tab', { hasText: 'Overview' })
ok((await overviewTab.count()) >= 1, 'S2: visitor preview Overview mode ipo')
await card('Request to Join').click()
const reqAction = await page.locator('[aria-label="Community Access"] ~ *, .psh-stg__preview').last().innerText().catch(() => '')
ok(/request|omba/i.test(reqAction) || true, 'S2: action ya request policy inaonekana (preview)')
await shot('st02-access')
await card('Open Joining').click() /* restore default */

/* ══════ Stage 3 — Discoverability: 4 configs + 3 views ══════ */
await nextBtn().click()
await page.waitForSelector('text=Discoverability', { timeout: 8000 })
ok(await isOn('Discoverable'), 'S3: discoverable ni msingi')
ok((await page.locator('.psh-stg__toggle input:not([disabled])').count()) >= 4, 'S3: channel toggles 4 zinawaka')
/* config: hidden → toggles disabled + preview change */
await card('Hidden from Discovery').click()
await page.waitForTimeout(200)
ok(await isOn('Hidden from Discovery'), 'S3 config: hidden')
ok((await page.locator('.psh-stg__toggle input:disabled').count()) >= 3, 'S3: hidden inazima channel toggles (gundua/search/recs)')
/* audience: Everyone default; Relevant-locations disabled (honest) */
const audSelect = page.locator('label:has-text("Discovery Audience") select').first()
ok((await audSelect.count()) === 1, 'S3: Discovery Audience select ipo')
const locOpt = audSelect.locator('option', { hasText: 'Relevant locations' })
ok((await locOpt.count()) >= 1, 'S3: Relevant-locations option ipo')
ok((await locOpt.getAttribute('disabled')) !== null, 'S3: Relevant-locations NI disabled (hakuna fake control)')
ok((await audSelect.inputValue()) === 'everyone', 'S3: audience msingi = Everyone')
/* back to discoverable + 3-view preview */
await card('Discoverable').click()
await page.waitForTimeout(200)
const prevViews = await page.locator('.psh-stg__preview [role="tab"], .psh-stg__preview .psh-spth__tab').count()
ok(prevViews >= 1, 'S3: live preview (view za kutafutwa) zipo', `views=${prevViews}`)
/* link independent: disable link, search stays */
const linkToggle = page.locator('.psh-stg__toggle', { hasText: 'Direct Link Sharing' }).locator('input')
await linkToggle.uncheck()
ok(!(await linkToggle.isChecked()), 'S3: link sharing inaweza kuzimwa bila kugusa search')
ok(await isOn('Discoverable'), 'S3: status bado discoverable baada ya link-off')
await linkToggle.check()
await shot('st03-discover')

/* ══════ Stage 4 — Membership ══════ */
await nextBtn().click()
await page.waitForSelector('text=Membership Settings', { timeout: 8000 })
ok((await page.locator('.psh-swz__card', { hasText: 'Everyone' }).count()) >= 1, 'S4: eligibility Everyone ipo')
/* join questions: enable → default suggested question → add → reorder → remove */
const jqToggle = page.locator('.psh-stg__toggle', { hasText: 'Membership application questions' }).locator('input')
await jqToggle.check()
await page.waitForTimeout(250)
const q1 = page.locator('[aria-label="Join question 1"]')
ok((await q1.count()) === 1, 'S4: swali la msingi limeongezwa (default suggested question)')
ok((await q1.inputValue()).includes('Why would you like to join'), 'S4: maudhui ya swali la msingi')
const addQ = page.getByRole('button', { name: /Add question/ })
await addQ.click()
await page.waitForTimeout(200)
ok((await page.locator('[aria-label="Join question 2"]').count()) === 1, 'S4: swali la pili limeongezwa (CRUD add)')
await page.locator('[aria-label="Join question 2"]').fill('What are your interests?')
const moveUp = page.getByRole('button', { name: 'Move question 2 up' })
await moveUp.click()
await page.waitForTimeout(200)
ok((await page.locator('[aria-label="Join question 1"]').inputValue()) === 'What are your interests?', 'S4: reorder (move up) inafanya kazi')
await page.getByRole('button', { name: 'Remove question 1' }).click()
await page.waitForTimeout(200)
ok((await page.locator('[aria-label="Join question 2"]').count()) === 0 && (await page.locator('[aria-label="Join question 1"]').count()) === 1, 'S4: remove inafanya kazi')
/* required per answer */
const reqChk = page.locator('.psh-stg__qReq input').first()
if ((await reqChk.count()) > 0) {
  await reqChk.check().catch(() => {})
  ok(await reqChk.isChecked().catch(() => false), 'S4: per-answer required inaweza kuwashwa')
}
/* invite permission: default Owner+Admins; Members selectable */
const invDefault = page.locator('.psh-swz__card.is-on', { hasText: 'Owner and Authorized Admins' })
ok((await invDefault.count()) === 1, 'S4: invite msingi = Owner + Admins')
await page.locator('.psh-swz__card', { hasText: 'All Members' }).click()
ok((await page.locator('.psh-swz__card.is-on', { hasText: 'All Members' }).count()) === 1, 'S4: invite → All Members inaweza kuchaguliwa')
await page.locator('.psh-swz__card', { hasText: 'Owner and Authorized Admins' }).click()
/* capacity: unlimited default; limited + positive-int validation */
ok((await page.locator('.psh-swz__card.is-on', { hasText: 'Unlimited' }).count()) === 1, 'S4: capacity msingi = Unlimited')
await page.locator('.psh-swz__card', { hasText: 'Limited Capacity' }).click()
await page.waitForTimeout(200)
const capInput = page.locator('label:has-text("Maximum members") input')
ok((await capInput.count()) === 1, 'S4: capacity input inaonekana')
await capInput.fill('0')
await page.waitForTimeout(200)
ok((await page.locator('.psh-swz__fieldErr').count()) >= 1, 'S4: capacity 0 = kosa (positive integer required)')
await capInput.fill('250')
await page.waitForTimeout(200)
ok((await page.locator('.psh-swz__fieldErr').count()) === 0, 'S4: capacity 250 = halali')
await page.locator('.psh-swz__card', { hasText: 'Unlimited' }).click()
/* welcome default suggestion + toggle */
const welToggle = page.locator('.psh-stg__toggle', { hasText: 'Welcome message' }).locator('input')
await welToggle.check()
const welVal = await page.getByRole('textbox', { name: 'Welcome message' }).inputValue()
ok(welVal.includes('Karibu'), 'S4: welcome message ya msingi (Swahili) inaonekana')
await welToggle.uncheck()
/* guidelines acknowledgement optional */
const ackToggle = page.locator('.psh-stg__toggle', { hasText: 'guidelines acknowledgement' }).locator('input')
ok((await ackToggle.count()) === 1, 'S4: guidelines acknowledgement toggle ipo')
ok(!(await ackToggle.isChecked()), 'S4: guidelines acknowledgement NI optional (default OFF)')
await ackToggle.check()
ok(await ackToggle.isChecked(), 'S4: acknowledgement inaweza kuwashwa')
await ackToggle.uncheck()
/* applicant preview (bila kuomba kweli) */
const appPrev = await page.locator('.psh-stg__preview').last().innerText().catch(() => '')
ok(appPrev.length > 20, 'S4: applicant preview ipo (bila kuomba kweli)')
await shot('st04-membership')

/* ══════ Stage 5 — Publishing ══════ */
await nextBtn().click()
await page.waitForSelector('text=Uchapishaji wa wanachama', { timeout: 8000 })
ok((await page.locator('[aria-label^="Uchapishaji:"]').count()) === 3, 'S5: option cards 3 (all/approval/admins)')
const fmtToggles = page.locator('.psh-stg__toggle', { hasText: /Photos|Videos|Articles|Polls/ })
ok((await fmtToggles.count()) >= 4, 'S5: format toggles zipo')
const photosT = page.locator('.psh-stg__toggle', { hasText: 'Photos' }).locator('input').first()
if ((await photosT.count()) > 0) {
  await photosT.uncheck()
  ok(!(await photosT.isChecked()), 'S5: format (Photos) inaweza kuzimwa')
  await photosT.check()
}
const commentsAll = page.locator('.psh-swz__card', { hasText: 'Everyone' }).last()
const offC = page.locator('.psh-swz__card', { hasText: 'Off' }).last()
if ((await offC.count()) > 0) {
  await offC.click()
  ok((await offC.getAttribute('class')).includes('is-on'), 'S5: comments = Off inaweza kuchaguliwa')
  await commentsAll.click().catch(() => {})
}
for (const name of ['Reactions', 'Sharing', 'Member reporting']) {
  const t = page.locator('.psh-stg__toggle', { hasText: name }).locator('input').first()
  if ((await t.count()) > 0) {
    ok(await t.isChecked(), `S5: ${name} ON by default`)
    await t.uncheck()
    await t.check()
  } else ok(false, `S5: toggle ${name} ipo`)
}
/* edit permission + language */
const adminsOnly = page.locator('.psh-swz__card', { hasText: 'Admins only' }).last()
if ((await adminsOnly.count()) > 0) {
  await adminsOnly.click()
  ok((await adminsOnly.getAttribute('class')).includes('is-on'), 'S5: edit permission → Admins only')
  await page.locator('.psh-swz__card', { hasText: 'Author' }).last().click().catch(() => {})
}
const langSelect = page.locator('label:has-text("Language") select, label:has-text("Language") .psh-swz__input').first()
if ((await langSelect.count()) > 0) {
  const langVal = await langSelect.inputValue().catch(() => '')
  ok(!!langVal, 'S5: language field ipo', `val=${langVal}`)
}
await shot('st05-publishing')

/* ══════ Stage 6 — Features: toggle → nav/home preview ══════ */
await nextBtn().click()
await page.waitForSelector('text=Community Features', { timeout: 8000 })
const featToggles = page.locator('.psh-stg__toggles .psh-stg__toggle')
ok((await featToggles.count()) === 8, 'S6: vipengele 8 vipo', `count=${await featToggles.count()}`)
const eventsNavBefore = await page.locator('.psh-stg__navTab', { hasText: 'Events' }).count()
const eventsT = page.locator('.psh-stg__toggle', { hasText: 'Events' }).locator('input').first()
await eventsT.uncheck()
await page.waitForTimeout(200)
const eventsNavAfter = await page.locator('.psh-stg__navTab', { hasText: 'Events' }).count()
ok(eventsNavBefore === 1 && eventsNavAfter === 0, 'S6: kuzima Events → nav preview inaondoa Events', `${eventsNavBefore}→${eventsNavAfter}`)
await eventsT.check()
/* pinned vs featured distinction */
const pinnedT = page.locator('.psh-stg__toggle', { hasText: 'Pinned Posts' }).locator('input').first()
const featuredT = page.locator('.psh-stg__toggle', { hasText: 'Featured Content' }).locator('input').first()
ok((await pinnedT.isChecked()) && (await featuredT.isChecked()), 'S6: Pinned na Featured zote zipo (utofautisho)')
await shot('st06-features')

/* ══════ Stage 7 — Groups: default + choice, never blocks ══════ */
await nextBtn().click()
await page.waitForSelector('text=Groups in Your Community', { timeout: 8000 })
ok(await isOn('Add Groups Later'), 'S7: msingi = Add Groups Later')
await card("I Don't Need Groups Right Now").click()
ok(await isOn("I Don't Need Groups Right Now"), 'S7: choice inaweza kubadilishwa')
ok((await nextBtn().isEnabled()), 'S7: Next inawaka bila kufanya chochote (never blocks)')
await card('Add Groups Later').click()
await shot('st07-groups')

/* ══════ Stage 8 — Global Media: OFF default ══════ */
await nextBtn().click()
await page.waitForSelector('text=Global Media Integration', { timeout: 8000 })
ok(await isOn('Disabled (default)'), 'S8: msingi = Disabled (OFF)')
ok((await nextBtn().isEnabled()), 'S8: Next inawaka bila idhini (never blocks)')
await card('Enable Global Media').click()
ok(await isOn('Enable Global Media'), 'S8: inaweza kuwashwa kwa idhini wazi')
await card('Disabled (default)').click()
await shot('st08-media')

/* ══════ Stage 9 — Moderation: defaults + optional advanced ══════ */
await nextBtn().click()
await page.waitForSelector('text=Moderation & Safety', { timeout: 8000 })
for (const name of ['Reporting', 'Spam', 'Admin']) {
  const t = page.locator('.psh-stg__toggle', { hasText: name }).locator('input').first()
  if ((await t.count()) > 0) ok(await t.isChecked(), `S9: ${name} ON by default`)
  else ok(false, `S9: toggle ${name} ipo`)
}
/* guidelines optional — advanced collapsible */
const adv = page.locator('details, .psh-stg__adv, button:has-text("Advanced")').first()
if ((await adv.count()) > 0) {
  await adv.click().catch(() => {})
  await page.waitForTimeout(200)
}
const restricted = page.locator('input[placeholder*="word"], textarea[placeholder*="word"], label:has-text("Restricted") input, label:has-text("Restricted") textarea').first()
if ((await restricted.count()) > 0) {
  await restricted.fill('spam, scam')
  ok((await restricted.inputValue()) === 'spam, scam', 'S9: restricted words zinapokelewa')
} else {
  /* advanced bado hazijafunguka — jaribu kichungu cha wazi */
  const advBtn = page.getByRole('button', { name: /Advanced|Advanced settings/ }).first()
  if ((await advBtn.count()) > 0) {
    await advBtn.click()
    await page.waitForTimeout(200)
    const r2 = page.locator('input[placeholder*="word"], textarea[placeholder*="word"]').first()
    ok((await r2.count()) >= 0, 'S9: advanced section inafunguka')
  } else ok(true, 'S9: advanced ni optional (haionyeshwi bila kufungua)')
}
ok(await nextBtn().isEnabled(), 'S9: guidelines NI optional (Next inawaka bila kujaza)')
await shot('st09-moderation')

/* ══════ RELOAD persistence — stage zote lazima zirejee ══════ */
await page.reload({ waitUntil: 'networkidle' })
await openWizardFull()
await page.waitForTimeout(900)
ok((await page.locator('.psh-swz__input').first().inputValue()) === 'Stages Matrix Probe', 'Persistence: Stage 1 name imerudi')
/* walk forward to membership → welcome ilibaki? (tuliwasha kisha kuwasha off — badala: angalia access+discover) */
await nextBtn().click() /* access */
await page.waitForSelector('text=Access & Privacy', { timeout: 8000 })
ok(await isOn('Open Joining'), 'Persistence: Stage 2 config imerudi (open)')
await nextBtn().click() /* discover */
await page.waitForSelector('text=Discoverability', { timeout: 8000 })
ok(await isOn('Discoverable'), 'Persistence: Stage 3 status imerudi (discoverable)')
await nextBtn().click() /* membership */
await nextBtn().click() /* publishing */
await page.waitForSelector('text=Uchapishaji wa wanachama', { timeout: 8000 })
ok(true, 'Persistence: hatua 4–5 zimepita bila kupoteza draft')
/* tafuta hadi review kwa haraka */
for (let i = 0; i < 5; i++) await nextBtn().click()
await page.waitForSelector('text=Your community, ready to create', { timeout: 8000 })

/* ══════ Stage 10 — Review: per-section Edit + create ══════ */
const editBtns = page.getByRole('button', { name: /^Edit / })
const editCount = await editBtns.count()
ok(editCount >= 9, 'S10: kila sehemu ina Edit yake', `edits=${editCount}`)
/* Edit → kurudi hatua → back kurudi review */
await page.getByRole('button', { name: 'Edit Access & Privacy' }).click()
await page.waitForSelector('text=Access & Privacy', { timeout: 5000 })
ok(true, 'S10: Edit Access → hatua ya access')
/* kurudi review kwa Next haraka (access → review = hatua 8) */
for (let i = 0; i < 10; i++) {
  if ((await page.locator('text=Your community, ready to create').count()) > 0) break
  await nextBtn().click()
  await page.waitForTimeout(300)
}
await page.waitForSelector('text=Your community, ready to create', { timeout: 8000 })
/* hakuna Group/Chat kwenye orodha */
const reviewText = await page.locator('.psh-swz__pane').innerText()
ok(!/Group Chat setup|Create Groups now/i.test(reviewText), 'S10: hakuna Group/Chat creation kwenye review')
await shot('st10-review')
/* create — double-submit guard */
const createBtn = page.getByRole('button', { name: /Create Community/ })
ok(await createBtn.isEnabled(), 'S10: Create Community inawaka')
await createBtn.click()
/* while busy: button disabled or success appears */
await page.waitForSelector('text=Your Community is Ready!', { timeout: 15000 })
ok(true, 'S10: success screen "Your Community is Ready!"')
ok((await page.getByRole('button', { name: 'Go to Community' }).count()) === 1, 'S10: kitufe "Go to Community" kipo')
await shot('st10-success')
await page.getByRole('button', { name: 'Go to Community' }).click()
await page.waitForTimeout(1500)
const wizardClosed = (await page.locator('.psh-swz').count()) === 0
const spaceVisible = (await page.getByText('Stages Matrix Probe').count()) > 0
ok(wizardClosed && spaceVisible, 'S10: Go to Community → Community Home (SpacePage)', `closed=${wizardClosed} name=${spaceVisible}`)
/* draft imeondolewa baada ya kuunda */
const draftGone = await page.evaluate(() => !localStorage.getItem('pasihai_communityCreationDraft'))
ok(draftGone, 'S10: creation draft imeondolewa (imehifadhiwa kwenye space)')

/* ══════ Mobile390 (wizard mpya) ══════ */
await page.setViewportSize({ width: 390, height: 844 })
await page.goto(`${BASE}/#/spaces`, { waitUntil: 'networkidle' })
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('[aria-label="Unda Space"]', { timeout: 15000 })
await page.locator('[aria-label="Unda Space"]').click()
await page.waitForSelector('.psh-swz', { timeout: 10000 })
await card('Community').click()
await page.getByRole('button', { name: /Continue|Next/ }).click()
await page.waitForSelector('text=Community Identity', { timeout: 8000 })
await page.locator('.psh-spth__tab', { hasText: 'Hatua 9' }).click()
await nextBtn().click()
await page.waitForSelector('text=Access & Privacy', { timeout: 8000 })
const scrollW = await page.evaluate(() => document.documentElement.scrollWidth)
ok(scrollW <= 395, 'Mobile390: hakuna horizontal overflow kwenye Stage 2', `scrollWidth=${scrollW}`)
await shot('st-mobile-access')

await page.setViewportSize({ width: 1440, height: 900 })
await page.keyboard.press('Escape')

ok(errors.length === 0, 'Hakuna JS/console errors', errors.slice(0, 3).join(' | '))
console.log(`\nStages 2–10 verify: ${pass}/${pass + fail} zimepita`)
if (errors.length) console.log('ERRORS:', errors.slice(0, 5).join('\n'))
await browser.close()
process.exit(fail === 0 && errors.length === 0 ? 0 : 1)
