// ══════════════════════════════════════════════════════════════
// PASIHAI CREATOR STUDIO C1–C4 — VERIFY (Playwright + service)
// C1 Shell/Overview · C2 Content · C3 Audience · C4 Analytics
// Inashirikiana na dev server (SMOKE_BASE, default :5173).
// ══════════════════════════════════════════════════════════════

import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const BASE = process.env.SMOKE_BASE || 'http://localhost:5173'
const OUT = join(process.cwd(), 'docs/shots/creator-studio-20261124')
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

await page.goto(`${BASE}/#/home`, { waitUntil: 'networkidle' })
await page.waitForSelector('#main', { timeout: 15000 })

/** Endesha kodi ndani ya ukurasa (vite inahudumia modules) */
const run = (src, arg) => page.evaluate(
  async ({ src: code, arg: a }) => {
    // eslint-disable-next-line no-new-func
    const fn = new Function('arg', `return (async () => { ${code} })()`)
    return fn(a)
  },
  { src, arg },
)

/* ══════════ A. C1 — Shell, entry, permissions ══════════ */
const CH = await run(`
  const { spacesService } = await import('/src/services/spacesService.js')
  const created = await spacesService.createSpace({
    type: 'channel',
    name: 'Studio Test Channel',
    username: 'studio.test.channel',
    purpose: 'Chapisho za majaribio ya Creator Studio.',
    visibility: 'public',
    isPublicChannel: true,
    publicConfig: {
      formats: { text: true, images: true, videos: true, articles: true, links: true, documents: true, polls: true },
      pendingInvites: [{ userId: 'u-ash', name: 'Asha Ally', preset: 'content', status: 'pending', at: 'sasa' }],
      publisherPolicy: 'owner_only',
      blockingEnabled: true,
      blockingScope: 'channel',
    },
  })
  return created.id
`)
ok(typeof CH === 'string' && CH.startsWith('my-channel-'), 'Channel ya umma imeundwa kwa service', CH)

const c1 = await run(`
  const { spacesService } = await import('/src/services/spacesService.js')
  const id = arg
  const ch = await spacesService.getChannel(id)
  const ws = await spacesService.getWorkspace(id)
  const member = await spacesService.getWorkspace(id, 'hassan')
  const memberPosts = await spacesService.getWorkspacePosts(id, 'hassan')
  return {
    manageEntry: ch.manageEntry,
    wsState: ws.state,
    role: ws.access?.role,
    nav: (ws.access?.nav || []).map((n) => n.id),
    publicationStatus: ws.summary?.publicationStatus,
    formats: ws.summary?.formats,
    qa: (ws.quickActions || []).map((a) => a.id),
    statKeys: (ws.statsCards || []).map((c) => c.key),
    requestsCard: (ws.statsCards || []).find((c) => c.key === 'requests') || null,
    tasks: ws.tasks || [],
    memberState: member.state,
    memberPostsState: memberPosts.state,
    canViewAnalytics: (ws.access?.perms || []).includes('view:analytics'),
  }
`, CH)
ok(c1.manageEntry === true, 'C1: public channel + Owner = Manage entry (shell moja)', String(c1.manageEntry))
ok(c1.wsState === 'ok' && c1.role === 'Owner', 'C1: Owner ana workspace', `${c1.wsState}/${c1.role}`)
ok(c1.nav.includes('audience') && c1.nav.includes('analytics') && c1.nav.includes('settings'), 'C1: nav ina Audience + Analytics + Settings', c1.nav.join(','))
ok(String(c1.publicationStatus || '').startsWith('Imechapishwa'), 'C1: hali ya uchapishaji kutoka rekodi (si hardcode)', c1.publicationStatus)
ok(Array.isArray(c1.formats) && c1.formats.includes('text') && c1.formats.includes('poll') && c1.formats.includes('photo') && c1.formats.includes('video'), 'C1/C2: formats zimefsiriwa kuwa aina za composer', (c1.formats || []).join(','))
ok(['viewPublic', 'share', 'schedule'].every((k) => c1.qa.includes(k)) && c1.qa.includes('createPost'), 'C1: quick actions = Ona Umma · Shiriki · Panga · Tengeneza', c1.qa.join(','))
ok(c1.statKeys.includes('followers') && c1.statKeys.includes('views'), 'C1: kadi za followers + views (views = — hali tupu)', c1.statKeys.join(','))
ok(c1.requestsCard && c1.requestsCard.value === null, 'C1: maombi/ripoti = hali tupu, SI sifuri')
ok(c1.tasks.length === 1 && c1.tasks[0].id === 'invites', 'C1: kazi zinazosubiri = maombi halisi ya uongozi', JSON.stringify(c1.tasks.map((t) => t.id)))
ok(c1.memberState === 'denied' && c1.memberPostsState === 'denied', 'C1: mwanachama HANA workspace listing (denied)', `${c1.memberState}/${c1.memberPostsState}`)
ok(c1.canViewAnalytics, 'C1: Owner ana view:analytics')

/* ══════════ B. C2 — Content manager ══════════ */
const c2 = await run(`
  const { spacesService } = await import('/src/services/spacesService.js')
  const { feedService } = await import('/src/services/feedService.js')
  const id = arg
  const rights = await spacesService.getPostingRights(id)

  const draft = await feedService.createPost({ kind: 'text', text: 'Rasimu ya studio — jaribio.', spaceId: id, status: 'draft' })
  const draftList = await spacesService.getWorkspacePosts(id, null, { status: 'draft' })

  const pub = await feedService.createPost({ kind: 'text', text: 'Chapisho la kipindi cha majaribio.', spaceId: id })
  const sched = await spacesService.scheduleWorkspacePost(id, pub.id, '2026-12-01T09:00')
  const schedList = await spacesService.getWorkspacePosts(id, null, { status: 'scheduled' })

  const pub2 = await feedService.createPost({ kind: 'text', text: 'Chapisho cha kuhifadhi.', spaceId: id })
  const unpub = await spacesService.setWorkspacePostStatus(id, pub2.id, 'draft')
  const arch = await spacesService.setWorkspacePostStatus(id, pub2.id, 'archived')
  const archList = await spacesService.getWorkspacePosts(id, null, { status: 'archived' })

  const dup = await spacesService.duplicateWorkspacePost(id, pub.id)
  const denied = await spacesService.setWorkspacePostStatus(id, pub.id, 'draft', 'hassan')
  const schedDenied = await spacesService.scheduleWorkspacePost(id, pub.id, '2026-12-02T09:00', 'hassan')

  const fromDate = await spacesService.getWorkspacePosts(id, null, { from: '2020-01-01' })
  const futureDate = await spacesService.getWorkspacePosts(id, null, { from: '2999-01-01' })
  const paged = await spacesService.getWorkspacePosts(id, null, { page: 1, pageSize: 1 })
  const statuses = (await spacesService.getWorkspacePosts(id)).statuses.map((s) => s.id)

  return {
    formats: rights.formats, canPublish: rights.canPublish,
    draftOk: (draftList.items || []).some((i) => i.text.includes('Rasimu ya studio')),
    schedChanged: sched.changed, schedFor: sched.scheduledFor,
    schedOk: (schedList.items || []).some((i) => i.id === pub.id && i.scheduledFor),
    unpubOk: unpub.changed, archOk: arch.changed,
    archOkList: (archList.items || []).some((i) => i.id === pub2.id),
    dupOk: dup.changed, deniedReason: denied.reason, schedDeniedReason: schedDenied.reason,
    fromOk: fromDate.items.length > 0, futureZero: futureDate.items.length === 0 && futureDate.matched === 0,
    pageOk: paged.items.length === 1 && paged.pages >= 2,
    statuses,
    total: (await spacesService.getWorkspacePosts(id)).total,
  }
`, CH)
ok(Array.isArray(c2.formats) && c2.formats.includes('poll') && c2.canPublish, 'C2: haki za uchapishaji + aina zilizoruhusiwa', (c2.formats || []).join(','))
ok(c2.draftOk, 'C2: Rasimu imehifadhiwa na inaonekana kwenye view ya Drafts')
ok(c2.schedChanged && c2.schedOk && c2.schedFor === '2026-12-01T09:00', 'C2: Ratiba = rekodi scheduledFor (hakuna timer)', c2.schedFor)
ok(c2.unpubOk && c2.archOk && c2.archOkList, 'C2: Rudisha Rasimu + Hifadhi (archive) vinafanya kazi')
ok(c2.dupOk, 'C2: Nakili → rasimu mpya')
ok(c2.deniedReason === 'denied' && c2.schedDeniedReason === 'denied', 'C2: mwanachama = denied kwa vitendo vyote', `${c2.deniedReason}/${c2.schedDeniedReason}`)
ok(c2.fromOk && c2.futureZero, 'C2: kichujio cha tarehe (kutoka ageMinutes halisi)')
ok(c2.pageOk, 'C2: ukurasa-mlango wa server (pageSize=1 → pages≥2)')
ok(c2.statuses.includes('archived') && c2.statuses.includes('draft') && c2.statuses.includes('scheduled') && c2.statuses.includes('published'), 'C2: view za hali zote (All/Published/Drafts/Scheduled/Archived)', c2.statuses.join(','))
ok(c2.total >= 4, 'C2: jumla ya machapisho = rekodi halisi', String(c2.total))

/* ══════════ C. C3 — Audience ══════════ */
const c3 = await run(`
  const { spacesService } = await import('/src/services/spacesService.js')
  const { gunduaRepository } = await import('/src/data/repositories/index.js')
  const id = arg
  const before = await spacesService.getAudience(id)
  await gunduaRepository.followChannel(id)
  const after = await spacesService.getAudience(id, null, { sort: 'name', page: 1, pageSize: 8 })
  const firstName = (after.followers.items[0]?.name || '').slice(0, 3).toLowerCase()
  const afterSearch = firstName ? await spacesService.getAudience(id, null, { q: firstName }) : after
  const noMatch = await spacesService.getAudience(id, null, { q: 'hakunayeyote' })
  const block = await spacesService.blockChannelUser(id, { id: 'hassan', name: 'Hassan Ally', handle: '@hassan' })
  const blockedList = await spacesService.listChannelBlocks(id)
  const unblock = await spacesService.unblockChannelUser(id, 'hassan')
  const blockDenied = await spacesService.blockChannelUser(id, { id: 'x', name: 'X' }, 'hassan')
  const memberAud = await spacesService.getAudience(id, 'hassan')
  return {
    beforeState: before.state, beforeTotal: before.followers.total,
    growthAvailable: before.growth.historyAvailable, growthNote: before.growth.note,
    exportAvailable: before.exportAvailable, exportNote: before.exportNote,
    viewsNull: before.stats.views === null,
    afterTotal: after.followers.total, afterName: after.followers.items[0]?.name || '',
    afterSearchTotal: afterSearch.followers.total,
    noMatch: noMatch.followers.total === 0 && noMatch.followers.filtered,
    blockOk: block.changed, blockedTotal: blockedList.total, unblockOk: unblock.changed,
    blockDenied: blockDenied.reason === 'denied',
    memberState: memberAud.state,
    engagementNote: before.engagement.note || '',
    insightsIsArray: Array.isArray(before.insights),
  }
`, CH)
ok(c3.beforeState === 'ok' && c3.beforeTotal === 0, 'C3: audience = ok; wafuatiliaji kabla = 0 (hakuna kubuni)', `${c3.beforeState}/${c3.beforeTotal}`)
ok(c3.growthAvailable === false && String(c3.growthNote).length > 10, 'C3: ukuaji = hakuna historia (hali ya kweli, SI namba za kubuni)')
ok(c3.exportAvailable === false && String(c3.exportNote).length > 10, 'C3: export = dependency imeripotiwa (hakuna mfumo salama)')
ok(c3.viewsNull, 'C3: matazamaji = null (hakuna event system)')
ok(c3.afterTotal === 1 && c3.afterName && c3.afterSearchTotal === 1, 'C3: kufuata halisi kinaonekana kwenye orodha (utafutaji server-side)', `${c3.afterTotal}/${c3.afterName}`)
ok(c3.noMatch, 'C3: utafutaji usio na matokeo = hali ya heshima')
ok(c3.blockOk && c3.blockedTotal === 1 && c3.unblockOk, 'C3: zuia/ondoa zuia = rekodi halisi (hakuna auto-follow)', `${c3.blockedTotal}`)
ok(c3.blockDenied, 'C3: mwanachama hawezi kuzuia (denied)')
ok(c3.memberState === 'denied', 'C3: mwanachama = denied kwenye Audience')
ok(/jumla/i.test(c3.engagementNote) && c3.insightsIsArray, 'C3: engagement = jumla (si unique) + insights ni array')

/* ══════════ D. C4 — Analytics ══════════ */
const c4 = await run(`
  const { spacesService } = await import('/src/services/spacesService.js')
  const id = arg
  const a = await spacesService.getAnalytics(id, null, { range: '30' })
  const a7 = await spacesService.getAnalytics(id, null, { range: '7' })
  const memberA = await spacesService.getAnalytics(id, 'hassan')
  return {
    state: a.state, ranges: a.ranges.map((r) => r.id),
    currentPosts: a.current?.published, currentAll: a.current?.posts,
    byKind: (a.byKind || []).length, daily: (a.daily || []).length,
    unavailableViews: a.unavailable?.views === true && a.unavailable?.trafficSources === true,
    unavailableNote: a.unavailable?.note || '',
    exportAvailable: a.exportAvailable,
    prevAvailable: a.previousAvailable, prevNote: a.previousNote || '',
    videoPosts: a.video?.posts, videoViewsNull: a.video?.views === null,
    memberState: memberA.state,
    range7: a7.state === 'ok' && a7.range === '7',
  }
`, CH)
ok(c4.state === 'ok' && c4.ranges.length === 4, 'C4: analytics = ok + kipindi 4', (c4.ranges || []).join(','))
ok(c4.currentAll >= 1 && c4.byKind >= 1 && c4.daily >= 1, 'C4: takwimu halisi (posts/byKind/daily kutoka rekodi)', `${c4.currentAll}/${c4.byKind}/${c4.daily}`)
ok(c4.unavailableViews && String(c4.unavailableNote).length > 10, 'C4: views/traffic = hali ZA KWELI + dependency (hakuna kubuni)')
ok(c4.exportAvailable === false, 'C4: CSV/PDF export = dependency (hakuna mfumo)')
ok(c4.prevAvailable === false && String(c4.prevNote).length > 10, 'C4: kipindi kilichotangulia = honest unavailable bila historia')
ok(typeof c4.videoPosts === 'number' && c4.videoViewsNull, 'C4: video idadi = namba halisi; matazamaji = — (hakuna event)', String(c4.videoPosts))
ok(c4.memberState === 'denied', 'C4: mwanachama = denied kwenye Analytics')
ok(c4.range7, 'C4: kubadilisha kipindi (siku 7) kinafanya kazi')

/* ══════════ E. UI journey (shots cs01–cs05) ══════════ */
await page.goto(`${BASE}/#/spaces`, { waitUntil: 'networkidle' })
await page.waitForSelector('.psh-spc', { timeout: 15000 })
await page.locator(`.psh-spc[data-id="${CH}"] .psh-spc__main`).first().click()
await page.waitForSelector('.psh-sp--channel', { timeout: 10000 })
ok((await page.locator('[data-ws-entry]').count()) === 1, 'UI: kitufe cha Simamia (workspace) kwenye channel yangu ya umma')

await page.locator('[data-ws-entry]').click()
await page.waitForSelector('.psh-ws', { timeout: 10000 })
ok(/creator studio/i.test((await page.locator('.psh-ws__studioTag').textContent()) || ''), 'UI: badge ya Creator Studio')
const pubTxt = await page.locator('.psh-ws__pub').innerText()
ok(/Imechapishwa/.test(pubTxt), 'UI: hali ya uchapishaji inaonyeshwa', pubTxt)
ok((await page.locator('.psh-wso__action', { hasText: 'Ona Channel Umma' }).count()) === 1, 'UI: kitufe cha Ona Channel Umma')
ok((await page.locator('.psh-wso__action', { hasText: 'Shiriki Kiungo' }).count()) === 1, 'UI: kitufe cha Shiriki Kiungo')
ok((await page.locator('.psh-wso__stat', { hasText: 'Wafuatiliaji' }).count()) >= 1, 'UI: kadi ya Wafuatiliaji (Overview)')
ok((await page.locator('.psh-wso__tasks li', { hasText: 'Maombi ya uongozi' }).count()) === 1, 'UI: Kazi Zinazosubiri = maombi halisi')
await page.screenshot({ path: join(OUT, 'cs01-shell-overview.png'), fullPage: true })

// C3 UI
await page.getByRole('tab', { name: 'Audience', exact: true }).click()
await page.waitForSelector('.psh-wso--audience', { timeout: 10000 })
ok((await page.locator('.psh-wso--audience .psh-wso__stat', { hasText: 'Matazamaji' }).count()) >= 1, 'UI: Audience = matazamaji — (hali tupu)')
await page.getByRole('button', { name: 'Wafuatiliaji', exact: true }).click()
ok((await page.locator('.psh-wso__followerList li').count()) >= 1, 'UI: orodha ya wafuatiliaji ina rekodi halisi (niliyofuata)')
await page.screenshot({ path: join(OUT, 'cs02-audience.png'), fullPage: true })

// C4 UI
await page.getByRole('tab', { name: 'Analytics', exact: true }).click()
await page.waitForSelector('.psh-wso--analytics', { timeout: 10000 })
ok((await page.locator('.psh-wso--analytics .psh-wsp__sort').count()) === 4, 'UI: kipindi 4 (Siku 7/30/90/Zote)')
{
  const anTxt = await page.locator('.psh-wso--analytics').innerText()
  ok(/Dependency zilizoripotiwa/.test(anTxt) && /hakuna event system/i.test(anTxt), 'UI: dependency + hali za unavailable zinaonyeshwa (views/traffic)')
}
await page.screenshot({ path: join(OUT, 'cs03-analytics.png'), fullPage: true })

// C2 UI — posts manager + composer
await page.getByRole('tab', { name: /Posts & Publishing/ }).click()
await page.waitForSelector('.psh-wsp', { timeout: 10000 })
ok((await page.locator('.psh-wsp__dateIn').count()) === 2, 'UI: vichujio vya tarehe (Kutoka/Hadi)')
const statusTxt = await page.locator('.psh-wsp__chips').nth(1).innerText()
ok(/Imehifadhiwa/.test(statusTxt) && /Rasimu/.test(statusTxt), 'UI: view za hali zote zinapatikana', statusTxt.replace(/\n/g, ' ').slice(0, 80))
await page.screenshot({ path: join(OUT, 'cs04-posts.png'), fullPage: true })

await page.locator('.psh-wsp__head button', { hasText: 'Tengeneza Chapisho' }).first().click()
await page.waitForSelector('.psh-compose', { timeout: 10000 })
ok((await page.locator('.psh-compose__formats').count()) === 1, 'UI: chips za aina zilizoruhusiwa kwenye composer')
ok((await page.locator('button', { hasText: 'Hifadhi Rasimu' }).count()) === 1, 'UI: kitufe cha Hifadhi Rasimu')
ok((await page.locator('.psh-compose__sched').count()) === 1, 'UI: sehemu ya Ratiba (rekodi — hakuna timer)')
ok((await page.locator('[aria-label="Chapisha kama"]').count()) === 1, 'UI: utambulisho (Binafsi/Chaneli/Siri) kwenye channel ya umma — C2')
await page.screenshot({ path: join(OUT, 'cs05-composer.png'), fullPage: true })
const closeBtn = page.locator('button[aria-label*="Funga"], button[aria-label*="close"], .psh-panelstack__close').first()
if (await closeBtn.count()) await closeBtn.click()
else await page.keyboard.press('Escape')

/* ══════════ F. Mobile (390px): hakuna horizontal overflow ══════════ */
await page.setViewportSize({ width: 390, height: 844 })
/* Toka workspace → ChannelPage → orodha (state-based; bila reload —
   reload = session mpya na channel ya kikao ingeisha). */
if (await page.locator('.psh-ws__back').count()) {
  await page.locator('.psh-ws__back').click()
}
await page.waitForSelector('.psh-sph__back', { timeout: 10000 })
await page.locator('.psh-sph__back').click()
await page.waitForSelector('.psh-spc', { timeout: 15000 })
await page.locator(`.psh-spc[data-id="${CH}"] .psh-spc__main`).first().click()
await page.waitForSelector('.psh-sp--channel', { timeout: 10000 })
await page.locator('[data-ws-entry]').click()
await page.waitForSelector('.psh-ws', { timeout: 10000 })
const overflow = await page.evaluate(() => ({
  scrollW: document.documentElement.scrollWidth,
  innerW: window.innerWidth,
}))
ok(overflow.scrollW <= overflow.innerW + 1, 'Mobile: hakuna horizontal overflow kwenye shell', `${overflow.scrollW}/${overflow.innerW}`)
ok((await page.locator('.psh-spth__tab', { hasText: 'Audience' }).count()) >= 1, 'Mobile: nav ina Audience (tabs zinazotelezea)')
await page.screenshot({ path: join(OUT, 'cs06-mobile-shell.png'), fullPage: true })
await page.setViewportSize({ width: 1280, height: 900 })

ok(errors.length === 0, 'Hakuna console/page errors', errors.slice(0, 3).join(' | ').slice(0, 220))

console.log(`\n${pass}/${pass + fail} zimepita.`)
await browser.close()
process.exit(fail ? 1 : 0)
