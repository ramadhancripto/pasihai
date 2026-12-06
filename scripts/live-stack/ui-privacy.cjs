// UI journey (real browser, live local stack): Profile → Settings → Privacy and
// Profile → Connections → Follow Requests. Every outcome is checked IN POSTGRES,
// not in the UI's own state. Requires: live stack (:54321), `vite --mode e2e` on :5173,
// keys.env (ANON_KEY). Usage: node scripts/live-stack/ui-privacy.cjs
const { chromium } = require('playwright')
const pg = require('pg')
const fs = require('fs')
const path = require('path')
const ANON = fs.readFileSync(path.join(__dirname, 'keys.env'), 'utf8').match(/ANON_KEY=(\S+)/)[1]
const API = 'http://127.0.0.1:54321'
const pw = 'Test-Pass-12345'
const res = []
const ok = (c, l, d = '') => { res.push(!!c); console.log(`${c ? 'PASS' : 'FAIL'}  [ui-privacy] ${l}${d ? ' — ' + d : ''}`) }
const signup = async (email, name) => {
  const r = await fetch(`${API}/auth/v1/signup`, { method: 'POST', headers: { apikey: ANON, 'content-type': 'application/json' }, body: JSON.stringify({ email, password: pw, data: { display_name: name, username: email.split('@')[0].replace(/\W/g, '_').slice(0, 28) } }) })
  const j = await r.json(); if (!j.access_token) throw new Error('signup failed: ' + JSON.stringify(j)); return j
}
;(async () => {
  const db = new pg.Client({ host: '127.0.0.1', port: 54329, user: 'postgres', database: 'pasihai_live' }); await db.connect()
  const q = async (sql, p) => (await db.query(sql, p)).rows
  const run = Date.now().toString(36)
  const owner = await signup(`uiowner.${run}@e2e.local`, 'Owner UI'), fan = await signup(`uifan.${run}@e2e.local`, 'Fan UI')
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage()
  const errs = []; p.on('pageerror', (e) => errs.push(e.message))
  await p.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(2000)
  await p.fill('input[type="email"]', `uiowner.${run}@e2e.local`); await p.locator('input[type="password"]').first().fill(pw)
  await p.locator('button[type="submit"]').click(); await p.waitForTimeout(3500)
  ok(await p.locator('input[type="email"]').count() === 0, 'owner anaingia kupitia UI')
  const openProfile = async () => { await p.getByRole('button', { name: 'Akaunti' }).first().click(); await p.waitForTimeout(1800) }
  await openProfile()
  const priv = p.getByRole('switch', { name: 'Akaunti binafsi' })
  ok(await priv.count() === 1 && !(await priv.isChecked()), 'Profile → Faragha: switch ya akaunti binafsi ipo na inaonyesha hali ya DB (off)')
  await priv.click(); await p.waitForTimeout(1500)
  const dbPriv = (await q('select is_private from profiles where user_id=$1', [owner.user.id]))[0]?.is_private
  ok(dbPriv === true && await priv.isChecked(), 'kubonyeza kunahifadhi is_private=true kwenye DB na switch inaonyesha hali ya DB', `db=${dbPriv}`)
  // fan requests to follow (separate account, own session, through the API)
  const fr = await fetch(`${API}/rest/v1/follows`, { method: 'POST', headers: { apikey: ANON, authorization: `Bearer ${fan.access_token}`, 'content-type': 'application/json', prefer: 'return=representation' }, body: JSON.stringify({ follower_id: fan.user.id, followee_id: owner.user.id, status: 'accepted' }) })
  const frRow = await fr.json()
  ok(fr.ok && frRow[0]?.status === 'pending', 'fan anatuma ombi (hata akidai "accepted", server inaweka pending)', JSON.stringify(frRow).slice(0, 80))
  await p.reload({ waitUntil: 'domcontentloaded' }); await p.waitForTimeout(2500); await openProfile()
  const list = p.locator('[data-testid="follow-request"]')
  ok(await list.count() === 1 && (await list.first().innerText()).includes('Fan UI'), 'Profile → Connections → Maombi ya kufuata: ombi la fan linaonekana', `n=${await list.count()}`)
  const before = (await q('select followers_count from profiles where user_id=$1', [owner.user.id]))[0].followers_count
  await list.first().getByRole('button', { name: 'Kubali' }).click(); await p.waitForTimeout(1800)
  const row = (await q('select status from follows where follower_id=$1 and followee_id=$2', [fan.user.id, owner.user.id]))[0]
  const after = (await q('select followers_count from profiles where user_id=$1', [owner.user.id]))[0].followers_count
  ok(row?.status === 'accepted' && after === before + 1 && await list.count() === 0, 'Kubali → DB status=accepted, wafuasi +1, orodha inasomwa upya (tupu)', `status=${row?.status} count ${before}→${after}`)
  const notes = await q("select type from notifications where (user_id=$1 and type='follow_request') or (user_id=$2 and type='follow_accept')", [owner.user.id, fan.user.id])
  ok(notes.length === 2, 'notifications za server: follow_request (owner) + follow_accept (fan)', JSON.stringify(notes))
  // reject path: a second fan
  const fan2 = await signup(`uifan2.${run}@e2e.local`, 'Fan Wawili')
  await fetch(`${API}/rest/v1/follows`, { method: 'POST', headers: { apikey: ANON, authorization: `Bearer ${fan2.access_token}`, 'content-type': 'application/json' }, body: JSON.stringify({ follower_id: fan2.user.id, followee_id: owner.user.id }) })
  await p.reload({ waitUntil: 'domcontentloaded' }); await p.waitForTimeout(2500); await openProfile()
  await p.locator('[data-testid="follow-request"]').first().getByRole('button', { name: 'Kataa' }).click(); await p.waitForTimeout(1800)
  const gone = await q('select 1 from follows where follower_id=$1 and followee_id=$2', [fan2.user.id, owner.user.id])
  const after2 = (await q('select followers_count from profiles where user_id=$1', [owner.user.id]))[0].followers_count
  ok(gone.length === 0 && after2 === after, 'Kataa → ombi limeondolewa kwenye DB, wafuasi hawabadiliki', `rows=${gone.length} count=${after2}`)
  const rr = p.getByRole('switch', { name: 'Risiti za kusoma' })
  ok(await rr.isChecked(), 'switch ya risiti za kusoma inaonyesha DB (on)')
  await rr.click(); await p.waitForTimeout(1500)
  const dbRR = (await q('select read_receipts from profiles where user_id=$1', [owner.user.id]))[0]?.read_receipts
  ok(dbRR === false && !(await rr.isChecked()), 'kuzima risiti kunahifadhi read_receipts=false kwenye DB', `db=${dbRR}`)
  await p.screenshot({ path: '/tmp/ui-privacy.png', fullPage: true })
  ok(errs.length === 0, 'hakuna page errors', errs.slice(0, 2).join(' | '))
  console.log(`\nUI PRIVACY: ${res.filter(Boolean).length}/${res.length} zimepita`)
  await b.close(); await db.end(); process.exit(res.every(Boolean) ? 0 : 1)
})().catch((e) => { console.error(e); process.exit(1) })
