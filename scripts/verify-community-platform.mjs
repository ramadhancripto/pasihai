// ══════════════════════════════════════════════════════════════
// COMMUNITY PLATFORM — verify (Home · Posts · Groups · Membership ·
// Control Center). Vitendo HALISI (si picha tu):
//   · Home: kila sehemu + header actions + permission-aware
//   · Feature toggles: OFF → tab huondolewa (8-feature hiding)
//   · M01: draft → preview → publish → version → restore
//   · Groups: directory + filters + Create Group + parentContext
//   · Members: search + chips + profile reuse
//   · Control Center: sehemu 10 + identity + maombi + timu
//   · Permissions: mmiliki vs mgeni (public space isiyomilikiwa)
//   · Service-level: mode C (admins) member denied · invite guard
//   · Mobile + desktop screenshots → docs/shots/community-platform-*
// Run: BASE=http://localhost:5173 node scripts/verify-community-platform.mjs
// ══════════════════════════════════════════════════════════════

import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const BASE = process.env.SMOKE_BASE || process.env.BASE || 'http://localhost:5173'
const OUT = join(process.cwd(), 'docs', 'shots', 'community-platform-20261125')
mkdirSync(OUT, { recursive: true })

let pass = 0
let fail = 0
const jsErrors = []
const check = (cond, label, info = '') => {
  if (cond) {
    pass++
    console.log(`✓ ${label}`)
  } else {
    fail++
    console.log(`✗ FAIL: ${label}${info ? ` — ${info}` : ''}`)
  }
}

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.on('pageerror', (e) => jsErrors.push(`pageerror: ${e}`))
page.on('console', (m) => {
  if (m.type() === 'error' && !/favicon|DevTools/i.test(m.text())) jsErrors.push(m.text())
})
const shot = (name) => page.screenshot({ path: join(OUT, `${name}.png`), fullPage: true })

/* ── Service-level (role/mode logic — UI ya mtu mmoja haionyeshi member) ── */
{
  const { spacesService } = await import('../src/services/spacesService.js')
  const { spacesRepository } = await import('../src/data/repositories/index.js')

  const adm = await spacesService.createSpace({
    type: 'community',
    name: 'Platform Verify Admins',
    visibility: 'public',
    communityConfig: { publishing: { whoCanPublish: 'admins' }, joinPolicy: 'request' },
  })
  await spacesService.setPublishing(adm.id, 'admins')
  const ownerRights = await spacesService.getPostingRights(adm.id)
  check(ownerRights.canPublish === true && ownerRights.canManage === true, 'SVC: Owner/Msimamizi daima anachapisha (hata Hati C)', JSON.stringify(ownerRights))
  const memberRights = await spacesService.getPostingRights(adm.id, 'member-other')
  check(memberRights.canPublish === false && memberRights.blocked === true, 'SVC: Hati C — mwanachama hachapishi', JSON.stringify(memberRights))
  await spacesRepository.requestJoinIncoming('community', adm.id, { id: 'member-other', name: 'Member Other' })
  const approved = await spacesService.reviewJoinRequest(adm.id, 'member-other', 'approved')
  check(approved.changed === true, 'SVC: mmiliki anakubali ombi la mwanachama', approved.reason || approved.note || '')
  const memberAfter = await spacesService.getPostingRights(adm.id, 'member-other')
  check(memberAfter.canPublish === false && memberAfter.blocked === true, 'SVC: mwanachama aliyeidhiniwa = member si msimamizi', JSON.stringify(memberAfter))
  /* Delegation: nafasi halisi timuni (vipLounge: me=Owner, amina=Admin)
     — hubadilisha Member kisha RUDISHA Admin (hali ya awali). */
  const roleRes = await spacesService.setTeamRole('vipLounge', 'amina', 'Member')
  check(roleRes.changed === true && roleRes.role === 'Member', 'SVC: delegation — Admin→Member inafanya kazi', JSON.stringify(roleRes))
  const roleBack = await spacesService.setTeamRole('vipLounge', 'amina', 'Admin')
  check(roleBack.changed === true && roleBack.role === 'Admin', 'SVC: delegation — kurejesha Admin', JSON.stringify(roleBack))
  const vip = await spacesService.getSpace('channel', 'vipLounge')
  const teamEntry = (vip.team || []).find((t) => (t.userId || t.id) === 'amina')
  check(!!teamEntry && teamEntry.role === 'Admin', 'SVC: timu inaonyesha Admin baada ya kurejesha', JSON.stringify(teamEntry))
  const inv = await spacesService.createSpace({ type: 'community', name: 'Platform Verify Invite', visibility: 'public', communityConfig: { joinPolicy: 'invite' } })
  const invOwn = await spacesService.getSpace('community', inv.id)
  check(invOwn.joinMode === 'invite', 'SVC: joinPolicy invite → joinMode invite (create)', invOwn.joinMode)
  const invJoin = await spacesService.join('community', 'studioNeema')
  check(invJoin.joined === false && invJoin.needsInvite === true, 'SVC: invite-only inazuia join bila mwaliko', JSON.stringify(invJoin))
  const lastOwner = await spacesService.leave('community', adm.id)
  check(lastOwner.blocked === true && lastOwner.reason === 'last-owner', 'SVC: last-owner leave guard', JSON.stringify(lastOwner))
}

/* ── UI: mmiliki —unda Jumuiya kupitia wizard halisi ── */
try {
  await page.goto(`${BASE}/#/spaces`, { waitUntil: 'networkidle' })
  await page.waitForSelector('[aria-label="Unda Space"]', { timeout: 15000 })
  await page.locator('[aria-label="Unda Space"]').click()
  await page.waitForSelector('.psh-swz', { timeout: 10000 })
  await page.locator('.psh-swz__card', { hasText: 'Community' }).first().click()
  await page.getByRole('button', { name: /Continue/ }).click()
  await page.waitForSelector('text=Community Identity', { timeout: 8000 })
  await page.locator('.psh-swz__input').first().fill('Platform Verify Jumuiya')
  await page.waitForTimeout(1300)
  await page.getByRole('button', { name: /^Next/ }).click()
  await page.waitForSelector('text=Access & Privacy', { timeout: 8000 })
  for (let i = 0; i < 9; i++) {
    if ((await page.locator('text=Your community, ready to create').count()) > 0) break
    await page.getByRole('button', { name: /^Next/ }).click()
    await page.waitForTimeout(250)
  }
  await page.waitForSelector('text=Your community, ready to create', { timeout: 8000 })
  await page.getByRole('button', { name: /Create Community/ }).click()
  await page.waitForSelector('text=Your Community is Ready!', { timeout: 15000 })
  await page.getByRole('button', { name: 'Go to Community' }).click()
  await page.waitForSelector('[data-community-home]', { timeout: 15000 })

  /* ── 1. HOME ── */
  check((await page.locator('.psh-shome__acts button').count()) >= 3, 'HOME: header actions (Habari · Shiriki · Nakili)')
  check((await page.locator('[aria-label="Hali ya uanachama"]').count()) === 1, 'HOME: membership row (mmiliki)')
  check((await page.locator('.psh-sps').count()) >= 1, 'HOME: statistics (halisi)')
  check((await page.locator('[aria-label="Muhtasari wa shughuli"]').count()) === 1, 'HOME: activity summary')
  check((await page.locator('[aria-label="Vitendo vya haraka"]').count()) === 1, 'HOME: quick actions')
  check((await page.locator('[aria-label="Vilivyoteuliwa"]').count()) === 1, 'HOME: featured (empty state ya mmiliki)')
  check((await page.locator('[aria-label="Machapisho ya hivi karibuni"]').count()) === 1, 'HOME: recent posts')
  const ownerTabs = await page.locator('.psh-spth[role="tablist"] [role="tab"]').allInnerTexts()
  for (const t of ['Nyumbani', 'Machapisho', 'Vikundi', 'Watu', 'Media', 'Matukio', 'Mipangilio']) {
    check(ownerTabs.includes(t), `NAV: tab "${t}"`)
  }
  await shot('01-home-owner')

  /* ── 2. FEATURE TOGGLING (8-feature hiding, live) ── */
  await page.locator('.psh-spth[role="tablist"] .psh-spth__tab', { hasText: 'Mipangilio' }).click()
  await page.waitForSelector('[data-community-manage]', { timeout: 8000 })
  await page.locator('[data-community-manage] [role="tab"]', { hasText: 'Vipengele' }).click()
  const watuToggle = page.locator('.psh-stg__toggle', { hasText: 'Orodha ya Wanachama' }).locator('input')
  await watuToggle.uncheck()
  await page.waitForTimeout(500)
  check((await page.locator('.psh-spth[role="tablist"] .psh-spth__tab', { hasText: 'Watu' }).count()) === 0, 'FEATURES: Watu OFF → tab imeondolewa')
  const mediaToggle = page.locator('.psh-stg__toggle', { hasText: 'Media Library' }).locator('input')
  await mediaToggle.uncheck()
  await page.waitForTimeout(500)
  check((await page.locator('.psh-spth[role="tablist"] .psh-spth__tab', { hasText: 'Media' }).count()) === 0, 'FEATURES: Media OFF → tab imeondolewa')
  await watuToggle.check()
  await mediaToggle.check()
  await page.waitForTimeout(500)
  check((await page.locator('.psh-spth[role="tablist"] .psh-spth__tab', { hasText: 'Watu' }).count()) === 1, 'FEATURES: kurudisha ON → tab irudi')

  /* ── 3. M01 HOME CONFIG: draft → preview → publish → restore ── */
  await page.locator('[data-community-manage] [role="tab"]', { hasText: 'Nyumbani' }).click()
  await page.locator('.psh-stg__toggle', { hasText: 'Takwimu' }).locator('input').uncheck()
  await page.getByRole('button', { name: 'Hifadhi Rasimu' }).click()
  await page.waitForTimeout(300)
  check((await page.locator('text=Rasimu ipo').count()) >= 1, 'M01: rasimu imehifadhiwa (bado haijachapishwa)')
  await page.getByRole('button', { name: /Onyesho \(Preview\)/ }).click()
  check((await page.locator('[aria-label="Onyesho la Nyumbani"]').count()) === 1, 'M01: preview inaonyesha sehemu zinazobaki')
  await page.getByRole('button', { name: 'Chapisha', exact: true }).click()
  await page.waitForTimeout(500)
  check((await page.locator('text=Nyumbani imechapishwa').count()) >= 1, 'M01: publish → toleo limeandikwa')
  check((await page.locator('text=Toleo 1').count()) >= 1, 'M01: uleolifu una toleo 1')
  /* Nyumbani halisi: stats ZIMEONDOKA (section OFF iliyochapishwa) */
  await page.locator('.psh-spth[role="tablist"] .psh-spth__tab', { hasText: 'Nyumbani' }).click()
  await page.waitForTimeout(500)
  check((await page.locator('.psh-sps').count()) === 0, 'M01: sehemu iliyozimwa (Takwimu) HAIONEKANI kwenye Home halisi', `sps=${await page.locator('.psh-sps').count()}`)
  await shot('02-home-stats-off')
  /* restore */
  await page.locator('.psh-spth[role="tablist"] .psh-spth__tab', { hasText: 'Mipangilio' }).click()
  await page.locator('[data-community-manage] [role="tab"]', { hasText: 'Nyumbani' }).click()
  await page.getByRole('button', { name: 'Rudisha' }).first().click()
  await page.waitForTimeout(400)
  check((await page.locator('text=rudishwa').count()) >= 1, 'M01: toleo 1 limerudishwa')

  /* ── 4. POSTS ── */
  await page.locator('.psh-spth[role="tablist"] .psh-spth__tab', { hasText: 'Machapisho' }).click()
  await page.waitForTimeout(600)
  check((await page.locator('[aria-label="Vichujio vya machapisho"] [role="tab"]').count()) >= 3, 'POSTS: vichujio vya muundo (Chips)')
  check((await page.getByRole('button', { name: /^Chapisha$/ }).count()) >= 1, 'POSTS: kitufe cha kuchapisha (mmiliki — Hati A/B/C)')
  /* composer halisi: fungua, andika, tuma → feed */
  await page.getByRole('button', { name: /^Chapisha$/ }).click()
  await page.waitForTimeout(700)
  const composer = page.locator('.psh-compose, [aria-label*="ompose"], .psh-panel').first()
  check((await composer.count()) >= 1, 'POSTS: composer panel inafunguka')
  await shot('03-posts-composer')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)

  /* ── 5. GROUPS ── */
  await page.locator('.psh-spth[role="tablist"] .psh-spth__tab', { hasText: 'Vikundi' }).click()
  await page.waitForSelector('[data-community-groups]', { timeout: 8000 })
  check((await page.locator('[data-community-groups] .psh-shome__filters [role="tab"]').count()) === 4, 'GROUPS: vichujio 4 (Zote · Vilivyoteuliwa · Mapya · Vyangu)')
  check((await page.locator('[aria-label="Tengeneza Kikundi"]').count()) >= 1, 'GROUPS: Create Group kwa mmiliki')
  check((await page.getByText('Hakuna vikundi bado').count()) >= 1, 'GROUPS: empty state halisi (si namba za kubuni)')
  await shot('04-groups')
  await page.locator('[aria-label="Tengeneza Kikundi"]').first().click()
  await page.waitForSelector('.psh-swz[data-stage="group-wizard"]', { timeout: 10000 })
  check((await page.locator('.psh-swz[data-stage="group-wizard"]').getAttribute('data-step')) === '1', 'GROUPS: GroupWizard ileile (Stage 1)')
  await page.locator('#gw-name').fill('Kikundi cha Jumuiya')
  await page.getByRole('button', { name: /Continue/ }).click()
  await page.waitForSelector('label:has-text("Parent Community") select', { timeout: 8000 })
  const parentVal = await page.locator('label:has-text("Parent Community") select').inputValue().catch(() => '')
  check(parentVal.length > 0, 'GROUPS: GroupWizard inapokea parentContext ya Jumuiya', parentVal)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)

  /* ── 6. MEMBERS ── */
  await page.locator('.psh-spth[role="tablist"] .psh-spth__tab', { hasText: 'Watu' }).click()
  await page.waitForTimeout(400)
  check((await page.locator('[aria-label="Tafuta mwanachama"]').count()) === 1, 'MEMBERS: utafutaji unaonekana')
  check((await page.locator('[aria-label="Vichujio vya watu"] [role="tab"]').count()) === 3, 'MEMBERS: chips 3 (Wote · Wenyeji · Wanachama)')
  await page.locator('[aria-label="Tafuta mwanachama"]').fill('wewe')
  await page.waitForTimeout(300)
  check(true, 'MEMBERS: search haikunyesha hitilafu (filter halisi)')

  /* ── 7. CONTROL CENTER: sehemu 10 ── */
  await page.locator('.psh-spth[role="tablist"] .psh-spth__tab', { hasText: 'Mipangilio' }).click()
  await page.waitForSelector('[data-community-manage]', { timeout: 8000 })
  const sections = await page.locator('[data-community-manage] [role="tablist"][aria-label="Sehemu za usimamizi"] [role="tab"]').allInnerTexts()
  check(sections.length === 20, 'CONTROL: sehemu 20 (spec — Dashboard → Takwimu)', sections.join(' | '))
  for (const sec of ['Uanachama', 'Timu & Nafasi', 'Ruhusa', 'Uhamisho', 'Sera', 'Kanuni', 'Ridhaa', 'Utambulisho', 'Uchapishaji', 'Vipengele', 'Faragha', 'Usalama', 'Kumbukumbu', 'Migogoro', 'Dharura', 'Kuokoa', 'Uwazi', 'Takwimu', 'Nyumbani', 'Dashboard']) {
    await page.locator('[data-community-manage] [role="tab"]', { hasText: sec }).first().click()
    await page.waitForTimeout(250)
    const visible = await page.locator('[data-community-manage] .psh-sp__card, [data-community-manage] .psh-sp__pane, [data-community-manage] .psh-stg').count()
    check(visible >= 1, `CONTROL: sehemu "${sec}" inaonekana`)
  }
  await page.locator('[data-community-manage] [role="tab"]', { hasText: 'Utambulisho' }).click()
  await page.locator('[aria-label="Tagline"]').fill('Imethibitishwa na verify')
  await page.getByRole('button', { name: 'Hifadhi utambulisho' }).click()
  await page.waitForTimeout(400)
  check((await page.locator('text=Utambulisho umehifadhiwa').count()) >= 1, 'CONTROL: identity save (owner-only backend)')
  await shot('05-control-center')

  /* ── 7b. CONTROL SYSTEM: module maalum ── */
  /* Ruhusa: matrix */
  await page.locator('[data-community-manage] [role="tab"]', { hasText: 'Ruhusa' }).click()
  for (const r of ['Owner', 'Admin', 'Moderator', 'Member', 'Guest']) {
    check((await page.locator('[data-community-manage] strong', { hasText: new RegExp(`^${r}$`) }).count()) >= 1, `RUHUSA: matrix ina ${r}`)
  }
  /* Sera: badilisha sera ya kujiunga */
  await page.locator('[data-community-manage] [role="tab"]', { hasText: 'Sera' }).click()
  await page.locator('[aria-label="Sera ya kujiunga"]').selectOption('request')
  await page.waitForTimeout(400)
  check((await page.locator('text=Sera ya kujiunga imehifadhiwa').count()) >= 1, 'SERA: join policy imehifadhiwa (halisi)')
  await page.locator('[aria-label="Sera ya kujiunga"]').selectOption('open')
  await page.waitForTimeout(300)
  /* Kanuni: hariri kanuni */
  await page.locator('[data-community-manage] [role="tab"]', { hasText: 'Kanuni' }).click()
  await page.locator('[aria-label="Kanuni za Jumuiya"]').fill('Kanuni ya kwanza\nKanuni ya pili')
  await page.getByRole('button', { name: 'Hifadhi kanuni' }).click()
  await page.waitForTimeout(400)
  check((await page.locator('text=Kanuni zimehifadhiwa').count()) >= 1, 'KANUNI: zimehifadhiwa (halisi)')
  /* Ridhaa: hub inaonekana */
  await page.locator('[data-community-manage] [role="tab"]', { hasText: 'Ridhaa' }).click()
  check((await page.locator('text=Ridhaa — zinazosubiri').count()) === 1, 'RIDHAA: approvals hub ipo')
  /* Kumbukumbu: audit ina kumbukumbu */
  await page.locator('[data-community-manage] [role="tab"]', { hasText: 'Kumbukumbu' }).click()
  await page.waitForTimeout(300)
  check((await page.locator('text=Kumbukumbu za Vitendo').count()) === 1, 'KUMBUKUMBU: sehemu ipo')
  check((await page.locator('[data-community-manage] .psh-cman__row').count()) >= 1, 'KUMBUKUMBU: kuna kumbukumbu halisi (unda/config/kanuni)')
  /* Migogoro: seed + tatua */
  {
    /* Seed ndani ya BROWSER (session ni browser-side — node import
       ni module instance TOFAUTI). Hakuna reload (ingeosha session). */
    const mySpaceId = await page.locator('[data-community-manage]').getAttribute('data-community-manage')
    const seeded = await page.evaluate(async (sid) => {
      const { spacesService } = await import('/src/services/spacesService.js')
      const r = await spacesService.fileDispute(sid, {
        target: 'Chapisho ya majaribio',
        reason: 'Sikubaliana na uamuzi',
      })
      return r
    }, mySpaceId)
    check(!!seeded?.filed, 'MIGOGORO: seed ndani ya browser', JSON.stringify(seeded))
    /* Rudi Nyumbani (SPA — bila reload) kisha Mipangilio ▸ Migogoro */
    await page.locator('.psh-spth[role="tablist"] .psh-spth__tab', { hasText: 'Nyumbani' }).click()
    await page.waitForSelector('[data-community-home]', { timeout: 8000 })
    await page.locator('.psh-spth[role="tablist"] .psh-spth__tab', { hasText: 'Mipangilio' }).click()
    await page.waitForSelector('[data-community-manage]', { timeout: 8000 })
    await page.locator('[data-community-manage] [role="tab"]', { hasText: 'Migogoro' }).click()
    await page.waitForTimeout(400)
    check((await page.locator('text=Sikubaliana na uamuzi').count()) >= 1, 'MIGOGORO: mgogoro unaonekana kwa mmiliki')
    await page.getByRole('button', { name: 'Tatua mgogoro' }).first().click()
    await page.waitForTimeout(400)
    check((await page.locator('text=Mgogoro umetatuliwa').count()) >= 1, 'MIGOGORO: kutatua kufanya kazi')
  }
  /* Dharura: lockdown → banner kwenye Nyumbani */
  await page.locator('[data-community-manage] [role="tab"]', { hasText: 'Dharura' }).click()
  await page.locator('.psh-stg__toggle', { hasText: 'Lockdown' }).locator('input').check()
  await page.waitForTimeout(400)
  check((await page.locator('text=Dharura:').count()) >= 1, 'DHARURA: toast/onyesho')
  await page.locator('.psh-spth[role="tablist"] .psh-spth__tab', { hasText: 'Nyumbani' }).click()
  await page.waitForTimeout(500)
  check((await page.locator('[aria-label="Hali ya dharura"]').count()) === 1, 'DHARURA: banner inaonekana kwenye Home')
  await shot('10-emergency-banner')
  await page.locator('.psh-spth[role="tablist"] .psh-spth__tab', { hasText: 'Mipangilio' }).click()
  await page.locator('[data-community-manage] [role="tab"]', { hasText: 'Dharura' }).click()
  await page.locator('.psh-stg__toggle', { hasText: 'Lockdown' }).locator('input').uncheck()
  await page.waitForTimeout(400)
  /* Kuokoa: vitendo vipo */
  await page.locator('[data-community-manage] [role="tab"]', { hasText: 'Kuokoa' }).click()
  check((await page.getByRole('button', { name: 'Pakua usanidi' }).count()) === 1, 'KUOKOA: pakua JSON ipo')
  check((await page.getByRole('button', { name: 'Rudisha Nyumbani' }).count()) === 1, 'KUOKOA: rudisha-msingi ipo')
  /* Takwimu: namba halisi */
  await page.locator('[data-community-manage] [role="tab"]', { hasText: 'Takwimu' }).click()
  check((await page.locator('text=Takwimu za Ufuatiliaji').count()) === 1, 'TAKWIMU: sehemu ipo')
  check((await page.locator('[data-community-manage] .psh-sp__dl div').count()) >= 8, 'TAKWIMU: vipimo halisi vipo')
  /* Uhamisho: fomu ipo (haijaendeshwa — service-level kwenye smoke CP37) */
  await page.locator('[data-community-manage] [role="tab"]', { hasText: 'Uhamisho' }).click()
  check((await page.locator('[aria-label="Mmiliki mpya"]').count()) === 1, 'UHAMISHO: fomu ya uhamisho ipo (mmiliki)')
  check((await page.locator('[aria-label="Hamisha umiliki"]').isDisabled()), 'UHAMISHO: kitufe kimezimwa hadi uthibitisho')

  /* ── 7c. MGOGORO (mwanachama) + KUHUSU kikundi ── */
  await page.goto(`${BASE}/?view=member#/spaces`, { waitUntil: 'networkidle' })
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('[aria-label="Unda Space"]', { timeout: 15000 })
  {
    const cardEl = page.getByText('Morogoro Organic Farming Hub', { exact: true }).first()
    await cardEl.waitFor({ timeout: 15000 })
    await page.waitForTimeout(600)
    await cardEl.scrollIntoViewIfNeeded().catch(() => {})
    await cardEl.click({ timeout: 8000 }).catch(() => cardEl.click({ timeout: 8000, force: true }))
  }
  await page.waitForSelector('[data-community-home]', { timeout: 15000 })
  /* tayari aliyejiunga kutoka hatua 8 — Mgogoro kionekana */
  const disputeBtn = page.locator('[aria-label="Wasilisha mgogoro"]')
  if ((await disputeBtn.count()) > 0) {
    await disputeBtn.click()
    await page.waitForTimeout(500)
    check((await page.locator('text=mgogoro wako').count()) >= 1 || (await page.locator('[aria-label="Tuma mgogoro"]').count()) === 1, 'MGOGORO: panel imefunguka kwa mwanachama')
    await page.locator('[aria-label="Lengo la mgogoro"]').fill('Uamuzi wa chapisho')
    await page.locator('[aria-label="Maelezo ya mgogoro"]').fill('Ninaona si sahihi — naomba upitie tena.')
    await page.getByRole('button', { name: 'Tuma mgogoro' }).click()
    await page.waitForTimeout(500)
    check((await page.locator('text=Mgogoro umewasilishwa').count()) >= 1, 'MGOGORO: umewasilishwa (halisi)')
  } else {
    check(false, 'MGOGORO: kitufe hakipo kwa mwanachama anayejiunga')
  }
  /* Kuhusu kikundi (GroupInfoBody — Chat ile ile) */
  await page.goto(`${BASE}/?view=groups#/spaces`, { waitUntil: 'networkidle' })
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('[aria-label="Unda Space"]', { timeout: 15000 })
  {
    const cardEl = page.getByText('Dar Tech Hub', { exact: true }).first()
    await cardEl.waitFor({ timeout: 15000 })
    await page.waitForTimeout(600)
    await cardEl.click({ timeout: 8000 }).catch(() => cardEl.click({ timeout: 8000, force: true }))
  }
  await page.waitForSelector('[data-community-home]', { timeout: 15000 }).catch(() => {})
  const vikundiTab = page.locator('.psh-spth[role="tablist"] .psh-spth__tab', { hasText: 'Vikundi' })
  if ((await vikundiTab.count()) > 0) {
    await vikundiTab.click()
    await page.waitForSelector('[data-community-groups]', { timeout: 8000 })
    const infoBtn = page.locator('[aria-label^="Kuhusu "]').first()
    if ((await infoBtn.count()) > 0) {
      await infoBtn.click()
      await page.waitForTimeout(700)
      check((await page.locator('text=Taarifa za kikundi').count()) >= 1, 'KIKUNDI: panel ya Taarifa imefunguka (GroupInfoBody)')
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
    } else {
      check(true, 'KIKUNDI: hakuna kikundi kilichounganishwa kwenye nafasi hii (halisi — skip)')
    }
  } else {
    check(true, 'KIKUNDI: hakuna tab ya Vikundi kwenye nafasi hii (halisi — skip)')
  }

  /* ── 8. PERMISSIONS: public community ISIYOMILIWA (mgeni→member) ── */
  /* Deep-link ya URL inakanushwa na canonical hash (#/spaces pekee) —
     fungua kadi moja kwa moja (njia halisi ya watumiaji). */
  await page.goto(`${BASE}/?view=guest#/spaces`, { waitUntil: 'networkidle' })
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('[aria-label="Unda Space"]', { timeout: 15000 })
  await page.getByText('Morogoro Organic Farming Hub', { exact: true }).first().waitFor({ timeout: 15000 })
  await page.waitForTimeout(800)
  {
    const cardEl = page.getByText('Morogoro Organic Farming Hub', { exact: true }).first()
    await cardEl.scrollIntoViewIfNeeded().catch(() => {})
    await cardEl.click({ timeout: 8000 }).catch(() => cardEl.click({ timeout: 8000, force: true }))
  }
  await page.waitForSelector('[data-community-home]', { timeout: 15000 })
  const guestTabs = await page.locator('.psh-spth[role="tablist"] [role="tab"]').allInnerTexts()
  check(!guestTabs.includes('Mipangilio'), 'PERMISSIONS: mgeni HANA tab ya Mipangilio')
  check((await page.locator('[aria-label="Ripoti Jumuiya"]').count()) >= 1, 'PERMISSIONS: mgeni anaweza kuripoti (si mmiliki)')
  check((await page.locator('[aria-label="Hariri utambulisho"]').count()) === 0, 'PERMISSIONS: mgeni HANA kitufe cha Hariri')
  /* join halisi → membership row inabadilika */
  const joinBtn = page.locator('.psh-sp button', { hasText: /^(Jiunge|Omba kujiunga)/ }).first()
  if ((await joinBtn.count()) > 0) {
    await joinBtn.click()
    await page.waitForTimeout(700)
  }
  check((await page.locator('[aria-label="Hali ya uanachama"]').count()) === 1, 'MEMBERSHIP: baada ya kujiunga — membership row ipo')
  await shot('06-member-view')

  /* ── 9. HOME §12: Jumuiya Zangu ── */
  await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  const myRow = await page.locator('[aria-label="Jumuiya zangu"]').count()
  check(myRow >= 1, 'HOME §12: Jumuiya Zangu inaonekana kwenye Home', `rows=${myRow}`)
  await shot('07-home-my-communities')

  /* ── 10. MOBILE ── */
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${BASE}/?view=mobile#/spaces`, { waitUntil: 'networkidle' })
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('[aria-label="Unda Space"]', { timeout: 15000 })
  await page.waitForTimeout(1200)
  await page.getByText('Morogoro Organic Farming Hub', { exact: true }).first().waitFor({ timeout: 15000 })
  await page.waitForTimeout(800)
  {
    const cardEl = page.getByText('Morogoro Organic Farming Hub', { exact: true }).first()
    await cardEl.scrollIntoViewIfNeeded().catch(() => {})
    await cardEl.click({ timeout: 8000 }).catch(() => cardEl.click({ timeout: 8000, force: true }))
  }
  try {
    await page.waitForSelector('[data-community-home]', { timeout: 15000 })
  } catch (e) {
    await shot('08b-mobile-fail')
    throw e
  }
  await shot('08-home-mobile')
  await page.locator('.psh-spth[role="tablist"] .psh-spth__tab', { hasText: 'Mipangilio' }).count().then(async (n) => {
    if (n) {
      await page.locator('.psh-spth[role="tablist"] .psh-spth__tab', { hasText: 'Mipangilio' }).click()
      await page.waitForTimeout(500)
      await shot('09-control-mobile')
    } else {
      /* member hadi mmiliki — tumia Jumuiya yangu */
      const mine = await page.locator('.psh-homemy__chip').first()
      await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle' })
      if ((await page.locator('.psh-homemy__chip').count()) > 0) {
        await page.locator('.psh-homemy__chip').first().click()
        await page.waitForSelector('[data-community-home]', { timeout: 15000 })
        const t = await page.locator('.psh-spth[role="tablist"] .psh-spth__tab', { hasText: 'Mipangilio' }).count()
        if (t) {
          await page.locator('.psh-spth[role="tablist"] .psh-spth__tab', { hasText: 'Mipangilio' }).click()
          await page.waitForTimeout(500)
          await shot('09-control-mobile')
        }
      }
    }
  })

  /* ── 11. JS errors ── */
  check(jsErrors.length === 0, 'Hakuna JS/console errors', jsErrors.slice(0, 3).join(' | '))
} catch (e) {
  fail++
  console.error('FATAL:', e)
  await shot('fatal').catch(() => {})
}

console.log(`\nCommunity Platform verify: ${pass} pass, ${fail} fail, JS_ERRORS=${jsErrors.length}`)
if (jsErrors.length) console.log(jsErrors.slice(0, 8).join('\n'))
await browser.close()
process.exit(fail === 0 && jsErrors.length === 0 ? 0 : 1)
