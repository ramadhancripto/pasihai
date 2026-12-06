// ══════════════════════════════════════════════════════════════
// PASIHAI — E2E YA LIVE STACK YA NDANI (multi-account)
//
// Inaendesha repositories/services HALISI za app (live mode) dhidi ya:
//   Supabase Auth (GoTrue) + PostgREST + PostgreSQL — vyote vya NDANI,
//   kupitia gateway http://127.0.0.1:54321 (sawa na URL ya Supabase).
// Haigusi Supabase ya mtandaoni. Realtime na Storage HAZIMO kwenye stack hii.
//
// Build + run (tazama scripts/live-stack/README.md):
//   npx vite build --ssr scripts/e2e-live-stack.mjs --mode e2e --outDir node_modules/.e2e --logLevel error
//   node node_modules/.e2e/e2e-live-stack.js
// ══════════════════════════════════════════════════════════════
// IndexedDB kama kwenye browser (localDb, outbox, cache) — lazima ipakiwe KABLA ya modules za app.
import 'fake-indexeddb/auto'
import { createClient } from '@supabase/supabase-js'
import { randomUUID as randomUUIDv4 } from 'node:crypto'

globalThis.window = globalThis.window || { location: { origin: 'http://127.0.0.1:5173', search: '', hash: '', href: 'http://127.0.0.1:5173/' }, addEventListener() {}, removeEventListener() {} }

const { supabase, isSupabaseLive } = await import('../src/lib/supabaseClient.js')
const { authService } = await import('../src/services/authService.js')
const { supabaseFriendshipRepository: friends } = await import('../src/data/repositories/supabaseFriendshipRepository.js')
const { supabaseChatRepository: chat } = await import('../src/data/repositories/supabaseChatRepository.js')
const { supabaseContentRepository: content } = await import('../src/data/repositories/supabaseContentRepository.js')
const { supabaseActivityRepository: activity } = await import('../src/data/repositories/supabaseActivityRepository.js')
const { supabaseSpacesRepository: spaces } = await import('../src/data/repositories/supabaseSpacesRepository.js')
const social = await import('../src/services/socialService.js')

const rows = []
const check = (area, name, ok, detail = '') => {
  rows.push({ area, name, ok: !!ok, detail: String(detail ?? '').slice(0, 200) })
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${area}] ${name}${detail ? '  — ' + String(detail).slice(0, 160) : ''}`)
}
const attempt = async (fn) => { try { return { ok: true, v: await fn() } } catch (e) { return { ok: false, e } } }

if (!isSupabaseLive) { console.log('FAIL  live mode haijawashwa (angalia .env.e2e.local)'); process.exit(1) }

const run = Date.now().toString(36)
const pw = 'Test-Pass-12345'
const acct = (n) => ({ email: `${n}.${run}@e2e.local`, username: `${n}_${run}`.slice(0, 30), displayName: n })
const A = acct('amina'), B = acct('baraka'), C = acct('chausiku')
const ids = {}
const login = async (u) => {
  await authService.signOut().catch(() => {})
  const r = await authService.signIn(u.email, pw)
  if (r.error) throw new Error(`signIn ${u.email}: ${r.error}`)
  const { data } = await supabase.auth.getUser()
  return data.user.id
}

/* ── 1. Usajili, kuingia, profile ─────────────────────────── */
for (const u of [A, B, C]) {
  const r = await authService.signUp(u.email, pw, { username: u.username, displayName: u.displayName })
  check('auth', `signUp ${u.displayName}`, !r.error, typeof r.error === 'string' ? r.error : JSON.stringify(r.error) || 'ok')
}
for (const [k, u] of [['A', A], ['B', B], ['C', C]]) {
  const r = await attempt(() => login(u)); ids[k] = r.v
  check('auth', `signIn ${u.displayName} + session`, r.ok && !!r.v, r.e?.message)
  if (!r.ok) { console.log(`\nE2E LIVE STACK: imesimama — akaunti haziwezi kuingia, safari nyingine zote ZIMEZUIWA.`); process.exit(1) }
  const p = await supabase.from('profiles').select('user_id, username').eq('user_id', r.v).maybeSingle()
  check('auth', `profile ya ${u.displayName} iliundwa na trigger (handle_new_user)`, !!r.v && p.data?.user_id === r.v, p.error?.message || JSON.stringify(p.data))
}
const wrong = await authService.signIn(A.email, 'wrong-password')
check('auth', 'nenosiri baya linakataliwa', !!wrong.error, wrong.error)

/* ── 2. Urafiki: ombi → pending → kukubali ────────────────── */
await login(A)
const req = await attempt(() => friends.addFriend(ids.B))
check('friends', 'A anamtumia B ombi la urafiki', req.ok, req.e?.message || JSON.stringify(req.v))
const forged = await supabase.from('friendships').insert({ requester_id: ids.A, addressee_id: ids.C, status: 'accepted' })
check('security', 'A HAWEZI kuandika urafiki "accepted" na C bila ridhaa', !!forged.error, forged.error?.message || 'iliruhusiwa!')
await login(B)
const inbox = await attempt(() => friends.getFriendRequests())
const fromA = (Array.isArray(inbox.v) ? inbox.v : (inbox.v?.incoming || [])).find((x) => [x.from, x.id, x.userId, x.requester_id].includes(ids.A))
check('friends', 'B anaona ombi la A (pending)', inbox.ok && !!fromA, inbox.e?.message || JSON.stringify(inbox.v)?.slice(0, 120))
const acc = await attempt(() => friends.respondFriend(ids.A, 'accept'))
check('friends', 'B anakubali', acc.ok, acc.e?.message)
const fb = await attempt(() => friends.getFriends())
const listOf = (v) => (Array.isArray(v) ? v : v?.myFriends || [])
check('friends', 'B: A yuko kwenye Marafiki', listOf(fb.v).some((f) => [f.id, f.userId, f.user_id].includes(ids.A)), JSON.stringify(fb.v)?.slice(0, 120))
await login(A)
const fa = await attempt(() => friends.getFriends())
check('friends', 'A: B yuko kwenye Marafiki (pande zote mbili)', listOf(fa.v).some((f) => [f.id, f.userId, f.user_id].includes(ids.B)), JSON.stringify(fa.v)?.slice(0, 120))

/* ── 3. Ujumbe kati ya akaunti mbili ──────────────────────── */
const dm = await attempt(() => chat.startDirect(ids.B))
const convId = dm.v?.conversationId
check('chat', 'A anaanzisha DM na B', !!convId, dm.e?.message || JSON.stringify(dm.v))
const sent = await attempt(() => chat.sendMessage(convId, { text: `Habari Baraka ${run}` }))
check('chat', 'A anatuma ujumbe (unahifadhiwa)', sent.ok && !!sent.v, sent.e?.message)
const { waitForSupabaseRepos } = await import('../src/data/repositories/index.js')
await waitForSupabaseRepos()
const { chatService } = await import('../src/services/chatService.js')
const viaSvc = await attempt(() => chatService.sendMessage(convId, { text: `Kupitia service ${run}` }))
check('chat', 'chatService.sendMessage (njia ya UI) inafanikiwa bila TypeError kwenye live', viaSvc.ok && !viaSvc.v?.error, viaSvc.e?.message || JSON.stringify(viaSvc.v)?.slice(0, 120))
const again = await attempt(() => chat.startDirect(ids.B))
check('chat', 'DM ya pili na B inarudisha mazungumzo yale yale (hakuna nakala)', again.v?.conversationId === convId, JSON.stringify(again.v))
await login(B)
const msgs = await attempt(() => chat.listMessages(convId))
check('chat', 'B anapokea ujumbe wa A baada ya kuingia (kutoka DB)', (msgs.v || []).some?.((m) => String(m.text || m.body || '').includes(run)), msgs.e?.message || `n=${msgs.v?.length}`)
const firstMsg = (msgs.v || []).find((m) => String(m.text || m.body || '').includes(run))
const react = firstMsg ? await attempt(() => chat.reactToMessage(convId, firstMsg.id, 'heart')) : { ok: false, e: new Error('hakuna ujumbe') }
check('chat', 'B anaweka hisia (heart) kwenye ujumbe — inahifadhiwa kwenye DB', react.ok && react.v?.counts?.heart === 1, react.e?.message || JSON.stringify(react.v))
const convs = await attempt(() => chat.listConversations())
check('chat', 'B: mazungumzo yanaonekana kwenye orodha', (convs.v || []).some((c) => c.id === convId), `n=${convs.v?.length}`)
const unreadBefore = (convs.v || []).find((c) => c.id === convId)?.unread
await attempt(() => chat.getConversation(convId))
const unreadAfter = ((await attempt(() => chat.listConversations())).v || []).find((c) => c.id === convId)?.unread
check('chat', 'B akifungua mazungumzo, unread inashuka hadi 0 (last_read_at imehifadhiwa kwenye DB)', unreadBefore > 0 && unreadAfter === 0, `before=${unreadBefore} after=${unreadAfter}`)
/* Risiti za kusoma (070): server ndiyo inaamua */
{
  const { supabaseGunduaRepository: g } = await import('../src/data/repositories/supabaseGunduaRepository.js')
  const raw = await supabase.from('chat_participants').select('last_read_at').eq('conversation_id', convId)
  check('security', 'last_read_at haisomeki moja kwa moja (risiti ni faragha, zinapitia server)', !!raw.error, raw.error?.message || `rows=${raw.data?.length}`)
  await login(A)
  const mineState = async () => ((await attempt(() => chat.getConversation(convId))).v?.messages || []).filter((m) => m.from === 'me').map((m) => m.state)
  const s1 = await mineState()
  check('chat', 'A anaona ✓✓ "read" kwenye ujumbe wake baada ya B kusoma (risiti zikiwa ON pande zote)', s1.length > 0 && s1.every((x) => x === 'read'), JSON.stringify(s1))
  await login(B)
  const off = await g.setReadReceipts(false)
  await login(A)
  const s2 = await mineState()
  const rr = await chat.readReceipts(convId)
  check('chat', 'B akizima risiti → server hairudishi last_read_at na A haoni "read"', off.ok && rr.every((r) => r.lastReadAt === null) && s2.every((x) => x !== 'read'), JSON.stringify({ off, rr, s2 }))
  await login(B)
  await g.setReadReceipts(true)
  const bSees = await chat.readReceipts(convId)
  await login(A)
  await g.setReadReceipts(false)
  await login(B)
  const bSees2 = await chat.readReceipts(convId)
  check('chat', 'usawa: A akizima, B naye haoni risiti ya A', bSees2.every((r) => r.lastReadAt === null), JSON.stringify({ before: bSees, after: bSees2 }))
  await login(A)
  await g.setReadReceipts(true)
  await login(C)
  const cr = await chat.readReceipts(convId)
  check('security', 'C (si mshiriki) hapati risiti za mazungumzo ya A↔B', cr.length === 0, JSON.stringify(cr))
  await login(B)
}
await login(A)
const seen = firstMsg ? await attempt(() => chat.listMessageReactions(firstMsg.id)) : {}
check('chat', 'A anaona hisia ya B baada ya kuingia upya (data halisi, si state ya ndani)', seen.v?.counts?.heart === 1 && seen.v?.mine === null, seen.e?.message || JSON.stringify(seen.v))
const outsider = await login(C).then(() => attempt(() => chat.listMessages(convId)))
check('security', 'C (si mshiriki) HAONI ujumbe wa DM ya A↔B', !(outsider.v || []).length, `n=${outsider.v?.length}`)
const intrude = await supabase.from('chat_messages').insert({ conversation_id: convId, sender_id: ids.C, text: 'naingilia' })
check('security', 'C HAWEZI kutuma kwenye DM ya wengine', !!intrude.error, intrude.error?.message || 'iliruhusiwa!')

/* ── 4. Block ─────────────────────────────────────────────── */
await login(B)
const blk = await supabase.from('blocks').insert({ blocker_id: ids.B, blocked_id: ids.C })
check('block', 'B anamzuia C', !blk.error, blk.error?.message)
await login(C)
const newDm = await attempt(() => chat.startDirect(ids.B))
let leaked = false
if (newDm.v?.conversationId) {
  const s = await supabase.from('chat_messages').insert({ conversation_id: newDm.v.conversationId, sender_id: ids.C, text: 'bypass' })
  leaked = !s.error
}
check('security', 'C (amezuiwa) HAWEZI kumfikia B kwa kuunda mazungumzo mapya', !newDm.v?.conversationId || !leaked, newDm.e?.message || JSON.stringify(newDm.v))
const cfr = await supabase.from('friendships').insert({ requester_id: ids.C, addressee_id: ids.B, status: 'pending' })
check('security', 'C (amezuiwa) HAWEZI kumwomba B urafiki', !!cfr.error, cfr.error?.message || 'iliruhusiwa!')

/* ── 5. Notifications ─────────────────────────────────────── */
const forge = await supabase.from('notifications').insert({ user_id: ids.A, type: 'system', actor_id: null, title: 'Akaunti yako imefungwa — bonyeza hapa' })
check('security', 'C HAWEZI kughushi notification kwenye inbox ya A', !!forge.error, forge.error?.message || 'iliruhusiwa! (spoofing)')
await login(A)
const fr2 = await attempt(() => social.sendFriendRequest(ids.C))
await login(C)
const nC = await attempt(() => activity.listNotifications())
check('notifications', 'tukio halali (ombi la urafiki) linaunda notification kwa mlengwa', (nC.v || []).some((n) => n.type === 'friend_request'), fr2.e?.message || nC.e?.message || JSON.stringify((nC.v || []).map((n) => n.type)))
const unread = await attempt(() => activity.countUnread())
check('notifications', 'unread count inasomeka (> 0)', unread.ok && unread.v > 0, unread.e?.message || unread.v)
const mark = await attempt(() => activity.markAllRead())
const unread2 = await attempt(() => activity.countUnread())
check('notifications', 'mark all read → unread = 0 (kwenye DB)', mark.ok && unread2.v === 0, mark.e?.message || unread2.v)

/* ── 6. Posts: kuonekana na kuingiliana ───────────────────── */
await login(A)
const pub = await attempt(() => content.addPost({ kind: 'text', text: `Post ya wazi ${run}`, visibility: 'public' }, { skipOffline: true }))
const priv = await attempt(() => content.addPost({ kind: 'text', text: `Post ya siri ${run}`, visibility: 'private' }, { skipOffline: true }))
check('posts', 'A anachapisha post (wazi + siri)', pub.ok && priv.ok, pub.e?.message || priv.e?.message)
const privRow = await supabase.from('posts').select('id').ilike('text', `Post ya siri ${run}`).maybeSingle()
await login(C)
const feedC = await attempt(() => content.listFeed())
const seesPub = (feedC.v || []).some((p) => String(p.text || p.body || '').includes(`Post ya wazi ${run}`))
const seesPriv = (feedC.v || []).some((p) => String(p.text || p.body || '').includes(`Post ya siri ${run}`))
check('posts', 'C anaona post ya wazi ya A kwenye feed', seesPub, feedC.e?.message || `n=${feedC.v?.length} texts=${JSON.stringify((feedC.v || []).map((p) => p.text).slice(0, 4))} keys=${Object.keys(feedC.v?.[0] || {}).slice(0, 12)}`)
check('security', 'C HAONI post ya siri ya A', !seesPriv)
if (privRow.data?.id) {
  const cm = await supabase.from('comments').insert({ post_id: privRow.data.id, author_id: ids.C, text: 'naona siri?' })
  const rx = await supabase.from('reactions').insert({ post_id: privRow.data.id, user_id: ids.C, emoji: 'like' })
  check('security', 'C HAWEZI kutoa maoni/kupenda post ya siri asiyoiona', !!cm.error && !!rx.error, `${cm.error?.message || 'comment iliruhusiwa!'} | ${rx.error?.message || 'reaction iliruhusiwa!'}`)
}

/* ── 7. Community: kuunda, kudumu baada ya kuingia tena ───── */
await login(A)
const cname = `Jumuiya ${run}`
const sp = await attempt(() => spaces.createSpace({ type: 'community', name: cname, purpose: 'E2E', visibility: 'public' }))
check('spaces', 'A anaunda Community', sp.ok && !!sp.v, sp.e?.message || JSON.stringify(sp.v)?.slice(0, 120))
await login(A)
const persisted = await supabase.from('spaces').select('id, name, creator_id').eq('name', cname).maybeSingle()
check('spaces', 'Community ipo baada ya kutoka na kuingia tena (DB)', persisted.data?.creator_id === ids.A, persisted.error?.message)
const owner = persisted.data ? await supabase.from('space_members').select('role').eq('space_id', persisted.data.id).eq('user_id', ids.A).maybeSingle() : {}
check('spaces', 'muundaji ni owner wa Community', owner.data?.role === 'owner', JSON.stringify(owner.data))
if (persisted.data) {
  await login(B)
  const j = await attempt(() => spaces.join('community', persisted.data.id))
  check('spaces', 'B anajiunga na Community ya wazi', j.ok, j.e?.message)
  const hijack = await supabase.from('spaces').update({ name: 'Imetekwa' }).eq('id', persisted.data.id).select('id')
  check('security', 'B (member) HAWEZI kubadili jina la Community', !!hijack.error || !(hijack.data || []).length, hijack.error?.message || `rows=${hijack.data?.length}`)
  await login(C)
  const { gunduaService: gs } = await import('../src/services/gunduaService.js')
  const gj = await attempt(() => gs.join('community', persisted.data.id))
  const cMember = await supabase.from('space_members').select('role, status').eq('space_id', persisted.data.id).eq('user_id', ids.C).maybeSingle()
  check('spaces', '"Jiunge" kupitia gunduaService (njia ya UI ya Gundua) → C ni member kwenye DB', gj.ok && cMember.data?.status === 'active', gj.e?.message || JSON.stringify(cMember.data))
}

/* ── 7f. Ujumbe: hakuna nakala (071) + foleni ya offline na kutuma tena ── */
{
  await login(A)
  const k = randomUUIDv4()
  const r1 = await attempt(() => chat.sendMessage(convId, { text: `Dup ${run}`, clientId: k }))
  const r2 = await attempt(() => chat.sendMessage(convId, { text: `Dup ${run}`, clientId: k }))
  const dupRows = await supabase.from('chat_messages').select('id').eq('conversation_id', convId).eq('client_id', k)
  check('chat', 'kutuma tena kwa client_id ile ile → safu MOJA kwenye DB, safu iliyopo inarudishwa', r1.ok && r2.ok && r2.v?.deduplicated === true && r2.v?.id === r1.v?.id && dupRows.data?.length === 1, r2.e?.message || JSON.stringify({ d: r2.v?.deduplicated, rows: dupRows.data?.length }))
  const { syncEngine } = await import('../src/utils/syncEngine.js')
  const setOnline = (v) => Object.defineProperty(globalThis.navigator, 'onLine', { value: v, configurable: true })
  setOnline(false)
  const offText = `Offline ${run}`
  const q = await attempt(() => chatService.sendMessage(convId, { text: offText }))
  const notYet = await supabase.from('chat_messages').select('id').eq('conversation_id', convId).eq('text', offText)
  check('chat', 'offline: ujumbe unaingia kwenye foleni ("waiting"), haudaiwi kutumwa, haupo DB bado', q.ok && q.v?.message?.queued === true && q.v?.message?.state === 'waiting' && (notYet.data || []).length === 0, q.e?.message || JSON.stringify(q.v?.message))
  setOnline(true)
  await syncEngine.processQueue()
  await syncEngine.processQueue()
  const sent = await supabase.from('chat_messages').select('id, client_id').eq('conversation_id', convId).eq('text', offText)
  check('chat', 'mtandao ukirudi: outbox inatuma ujumbe — safu MOJA tu hata ikirudiwa (client_id ni key ya outbox)', (sent.data || []).length === 1 && sent.data[0].client_id === q.v?.message?.clientId, JSON.stringify(sent.data))
}

/* ── 7b. Live updates: watu wawili kwa wakati mmoja ─────────── */
// Akaunti B kwenye "app" (client ya app) inasikiliza; A anatumia client YAKE (kifaa kingine).
// Hakuna Realtime server kwenye stack ya ndani → hii inathibitisha njia ya polling ya akiba.
{
  await login(B)
  const { notificationService } = await import('../src/services/notificationService.js')
  const { getLiveUpdates } = await import('../src/lib/liveUpdates.js')
  const waitFor = (pred, ms) => new Promise((res) => { const t0 = Date.now(); const iv = setInterval(() => { if (pred() || Date.now() - t0 > ms) { clearInterval(iv); res(Date.now() - t0) } }, 100) })
  let chatEvents = 0, noteEvents = 0
  const offChat = chatService.subscribeAll(() => { chatEvents++ })
  const offNote = notificationService.subscribe(() => { noteEvents++ })
  await new Promise((r) => setTimeout(r, 1500)) // baseline
  const devA = createClient(process.env.E2E_URL || 'http://127.0.0.1:54321', supabase.supabaseKey, { auth: { persistSession: false } })
  await devA.auth.signInWithPassword({ email: A.email, password: pw })
  const live = await devA.from('chat_messages').insert({ conversation_id: convId, sender_id: ids.A, text: `Live ${run}` })
  const tChat = await waitFor(() => chatEvents > 0, 12000)
  const lu = await getLiveUpdates()
  check('live', `B anapata ujumbe mpya wa A bila refresh (ndani ya ${Math.round(tChat / 100) / 10}s)`, !live.error && chatEvents > 0, live.error?.message || `events=${chatEvents} realtime=${lu.status('chat')}`)
  check('live', 'njia iliyotumika imeandikwa kwa ukweli: polling (hakuna Realtime server hapa)', lu.status('chat') !== 'SUBSCRIBED' && lu.isPolling('chat'), `status=${lu.status('chat')}`)
  await devA.from('follows').insert({ follower_id: ids.A, followee_id: ids.B })
  const nf = await devA.rpc('notify_user', { p_target_user: ids.B, p_type: 'follow', p_title: null, p_body: null, p_post_id: null })
  const tNote = await waitFor(() => noteEvents > 0, 25000)
  check('live', `B anaarifiwa notification mpya bila refresh (ndani ya ${Math.round(tNote / 100) / 10}s)`, !nf.error && noteEvents > 0, nf.error?.message || `events=${noteEvents}`)
  offChat(); offNote()
  check('live', 'kujiondoa kunasimamisha polling', !lu.isPolling('chat') && !lu.isPolling('notifications'))
  await devA.auth.signOut()
}

/* ── 7c. Viambatisho vya chat (Storage API HALISI, bucket ya PRIVATE) ── */
{
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array.from({ length: 64 }, (_, i) => i)])
  const sameBytes = async (url) => { if (!url) return false; const r = await fetch(url); if (!r.ok) return false; const b = new Uint8Array(await r.arrayBuffer()); return b.length === png.length && b.every((x, i) => x === png[i]) }
  await login(A)
  const att = await attempt(() => chatService.sendAttachment(convId, new File([png], 'picha.png', { type: 'image/png' })))
  const path = att.v?.mediaPath || ''
  check('media', 'A anatuma picha kwenye DM — imepakiwa na ujumbe umehifadhiwa', att.ok && new RegExp(`^${convId}/[0-9a-f-]{36}\\.png$`).test(path), att.e?.message || path)
  check('media', 'A anapakua kupitia signed URL — bytes ni zile zile', await sameBytes(att.v?.mediaUrl))
  const bad = await attempt(() => chatService.sendAttachment(convId, new File(['<script>'], 'x.html', { type: 'text/html' })))
  const objs = await supabase.storage.from('pasihai-chat-media').list(convId)
  check('media', 'faili lisilokubalika (text/html) linakataliwa KABLA ya upload', !bad.ok && (objs.data || []).length === 1, bad.e?.message || `objects=${objs.data?.length}`)
  const otherConv = await supabase.from('chat_messages').insert({ conversation_id: convId, sender_id: ids.A, media_url: `${randomUUIDv4()}/${randomUUIDv4()}.png`, media_type: 'image' })
  check('security', 'ujumbe hauwezi kuelekeza kwenye faili la mazungumzo mengine (CHECK)', !!otherConv.error, otherConv.error?.message || 'iliruhusiwa!')
  await login(B)
  const bMsgs = await attempt(() => chat.listMessages(convId))
  const bAtt = (bMsgs.v || []).find((m) => m.mediaPath === path)
  check('media', 'B (mshiriki) anaona kiambatisho na anakipakua (bytes sawa)', !!bAtt && await sameBytes(bAtt.mediaUrl), bMsgs.e?.message || `found=${!!bAtt}`)
  await login(C)
  const cSign = await supabase.storage.from('pasihai-chat-media').createSignedUrl(path, 60)
  const cDl = await supabase.storage.from('pasihai-chat-media').download(path)
  check('security', 'C (si mshiriki) HAWEZI kupata signed URL wala kupakua kiambatisho', !!cSign.error && !!cDl.error, `${cSign.error?.message || 'sign iliruhusiwa!'} | ${cDl.error?.message || 'download iliruhusiwa!'}`)
  const cUp = await supabase.storage.from('pasihai-chat-media').upload(`${convId}/${randomUUIDv4()}.png`, new Blob([png], { type: 'image/png' }), { contentType: 'image/png' })
  check('security', 'C HAWEZI kupakia faili kwenye folder ya mazungumzo ya A↔B', !!cUp.error, cUp.error?.message || 'iliruhusiwa!')
  // Server inatekeleza vikomo HATA client ikirukwa (upload ya moja kwa moja kwa Storage API)
  await login(A)
  const bucket = supabase.storage.from('pasihai-chat-media')
  const html = await bucket.upload(`${convId}/${randomUUIDv4()}.html`, new Blob(['<script>alert(1)</script>'], { type: 'text/html' }), { contentType: 'text/html' })
  check('security', 'Storage (bila client): aina isiyoruhusiwa (text/html) inakataliwa na bucket', !!html.error, html.error?.message || 'iliruhusiwa!')
  const big = await bucket.upload(`${convId}/${randomUUIDv4()}.png`, new Blob([new Uint8Array(52428800 + 1)], { type: 'image/png' }), { contentType: 'image/png' })
  check('security', 'Storage (bila client): faili > 50 MB inakataliwa na bucket', !!big.error, big.error?.message || 'iliruhusiwa!')
  const exists = async () => ((await supabase.storage.from('pasihai-chat-media').list(convId)).data || []).some((o) => path.endsWith(o.name))
  await login(B)
  await supabase.storage.from('pasihai-chat-media').remove([path])
  await login(A)
  check('security', 'B (mshiriki asiye mpakiaji) HAWEZI kufuta kiambatisho cha A', await exists())
  const del = await supabase.storage.from('pasihai-chat-media').remove([path])
  check('media', 'A (mpakiaji) anafuta kiambatisho chake — kimeondoka kwenye Storage', !del.error && !(await exists()), del.error?.message)
  // Umiliki wa media ya Cloudinary (073): post haiwezi kuelekeza folder ya mtu mwingine
  const cdn = (uid) => `https://res.cloudinary.com/noropw5y/image/upload/v1700000000/pasihai/post/${uid}/x${run}.png`
  const steal = await supabase.from('posts').insert({ author_id: ids.A, kind: 'image', text: `steal ${run}`, media_url: cdn(ids.B), visibility: 'public' })
  const own = await supabase.from('posts').insert({ author_id: ids.A, kind: 'image', text: `own ${run}`, media_url: cdn(ids.A), visibility: 'public' })
  check('security', 'post yenye media iliyo kwenye folder ya mtumiaji MWINGINE inakataliwa (073); ya kwake inakubaliwa', !!steal.error && /media_not_owned/.test(steal.error.message) && !own.error, `${steal.error?.message || 'steal iliruhusiwa!'} | own=${own.error?.message || 'ok'}`)
}

/* ── 7d. Akaunti binafsi (067) + matokeo ya kweli ya kufuata ── */
{
  const { supabaseGunduaRepository: gundua } = await import('../src/data/repositories/supabaseGunduaRepository.js')
  const { supabaseIdentityRepository: identity } = await import('../src/data/repositories/supabaseIdentityRepository.js')
  const pubText = `Post ya wazi ${run}`
  const cSees = async () => (((await attempt(() => content.listFeed())).v) || []).some((p) => String(p.text || '').includes(pubText))
  const followersOfA = async () => (await supabase.from('profiles').select('followers_count').eq('user_id', ids.A).maybeSingle()).data?.followers_count
  await login(A)
  const mk = await gundua.setAccountPrivate(true)
  check('private', 'A anaifanya akaunti yake kuwa binafsi (imehifadhiwa)', mk.ok && mk.isPrivate === true, JSON.stringify(mk))
  const before = await followersOfA()
  await login(C)
  check('private', 'C HAONI post ya "wazi" ya akaunti binafsi kabla ya idhini', !(await cSees()))
  const forged = await supabase.from('follows').insert({ follower_id: ids.C, followee_id: ids.A, status: 'accepted' })
  const stored = await supabase.from('follows').select('status').eq('follower_id', ids.C).eq('followee_id', ids.A).maybeSingle()
  check('security', 'C HAWEZI kujikubalia follow ya akaunti binafsi (server inaweka pending)', !forged.error ? stored.data?.status === 'pending' : true, forged.error?.message || stored.data?.status)
  const again = await identity.toggleFollow(ids.A, true)
  check('private', 'kufuata akaunti binafsi → state "requested", si "following" (njia ya UI)', again.state === 'requested' && again.following === false, JSON.stringify(again))
  check('private', 'C bado HAONI post wakati ombi linasubiri', !(await cSees()))
  await login(A)
  const reqs = await gundua.listFollowRequests()
  check('private', 'A anaona ombi la C kwenye maombi ya kufuata', reqs.some((r) => r.id === ids.C), JSON.stringify(reqs).slice(0, 120))
  check('private', 'wafuasi wa A hawajaongezeka kwa ombi linalosubiri', (await followersOfA()) === before, `${before} → ${await followersOfA()}`)
  const nA = await attempt(() => activity.listNotifications())
  check('private', 'A anapata notification "follow_request" (imeundwa na server)', (nA.v || []).some((n) => n.type === 'follow_request'), JSON.stringify((nA.v || []).map((n) => n.type)))
  await login(B)
  const peek = await supabase.from('follows').select('status').eq('follower_id', ids.C).eq('followee_id', ids.A)
  const steal = await supabase.from('follows').update({ status: 'accepted' }).eq('follower_id', ids.C).eq('followee_id', ids.A).select('status')
  check('security', 'B (mtu wa tatu) HAONI wala HAKUBALI ombi la C kwa A', !(peek.data || []).length && (!!steal.error || !(steal.data || []).length), `peek=${peek.data?.length} steal=${steal.error?.message || steal.data?.length}`)
  const bReq = await identity.toggleFollow(ids.A, true)
  await login(C)
  const selfAccept = await supabase.from('follows').update({ status: 'accepted' }).eq('follower_id', ids.C).eq('followee_id', ids.A).select('status')
  check('security', 'C HAWEZI kujikubalia ombi lake (UPDATE inakataliwa)', !!selfAccept.error || !(selfAccept.data || []).length, selfAccept.error?.message || JSON.stringify(selfAccept.data))
  await login(A)
  const rej = await gundua.respondFollowRequest(ids.B, false)
  const bRow = await supabase.from('follows').select('status').eq('follower_id', ids.B).eq('followee_id', ids.A).maybeSingle()
  check('private', 'A anakataa ombi la B → ombi linaondolewa, B hafuati, wafuasi hawabadiliki', bReq.state === 'requested' && rej.ok === true && !bRow.data && (await followersOfA()) === before, JSON.stringify({ bReq: bReq.state, rej, row: bRow.data }))
  const acc = await gundua.respondFollowRequest(ids.C, true)
  check('private', 'A anakubali ombi (DB imethibitisha)', acc.ok === true, JSON.stringify(acc))
  check('private', 'wafuasi wa A +1 baada ya kukubali', (await followersOfA()) === before + 1, `${before} → ${await followersOfA()}`)
  await login(C)
  check('private', 'C sasa anaona post ya A baada ya idhini', await cSees())
  const nC2 = await attempt(() => activity.listNotifications())
  check('private', 'C anapata notification "follow_accept" baada ya kukubaliwa', (nC2.v || []).some((n) => n.type === 'follow_accept'), JSON.stringify((nC2.v || []).map((n) => n.type)))
  await login(A)
  await gundua.setAccountPrivate(false)
  // Njia ya APP (service → repository proxy), si repository moja kwa moja
  const { gunduaService } = await import('../src/services/gunduaService.js')
  await login(B)
  const viaApp = await attempt(() => gunduaService.toggleFollow(ids.A, true))
  check('private', 'gunduaService.toggleFollow (njia ya UI ya Gundua) inafanya kazi kwenye live', viaApp.ok && viaApp.v?.state === 'following', viaApp.e?.message || JSON.stringify(viaApp.v))
  await attempt(() => gunduaService.toggleFollow(ids.A, false))
}

/* ── 7e. Signed Cloudinary upload kupitia njia ya APP (Edge Function halisi) ── */
// Cloudinary halisi haipatikani hapa: fetch ya "Cloudinary" ni bandia inayonasa fomu tu.
// Kinachojaribiwa: app → supabase.functions.invoke → Edge Function → saini, na fomu inayotumwa.
{
  const edgeUp = await fetch('http://127.0.0.1:8000/', { method: 'OPTIONS' }).then(() => true, () => false)
  if (!edgeUp) console.log('SKIP  [media] signed Cloudinary: Edge Function haiendi (scripts/live-stack/edge.sh) — haihesabiwi')
  else {
    const { uploadMediaToCloudinary, readCloudinaryConfig } = await import('../src/utils/cloudinary.js')
    const { stringToSign } = await import('../supabase/functions/_shared/cloudinarySign.js')
    const { createHash } = await import('node:crypto')
    const cfg = readCloudinaryConfig({ VITE_CLOUDINARY_CLOUD_NAME: 'local-test', VITE_CLOUDINARY_SIGNING: 'edge' })
    let sent = null
    const fakeCloudinary = async (url, init) => { sent = { url, form: init.body }; return new Response(JSON.stringify({ secure_url: `https://res.cloudinary.com/local-test/image/upload/v1/${init.body.get('folder')}/x.png`, public_id: `${init.body.get('folder')}/x`, resource_type: 'image', bytes: 72, width: 1, height: 1, format: 'png' }), { status: 200 }) }
    await login(A)
    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])], 'p.png', { type: 'image/png' })
    const up = await attempt(() => uploadMediaToCloudinary(png, { mediaType: 'image', config: cfg, fetchImpl: fakeCloudinary, purpose: 'post' }))
    const f = sent?.form
    const sigOk = f && f.get('signature') === createHash('sha1').update(stringToSign({ timestamp: f.get('timestamp'), folder: f.get('folder'), allowed_formats: f.get('allowed_formats') }) + 'local-test-secret').digest('hex')
    check('media', 'signed upload (njia ya app): saini kutoka Edge Function, folder ni ya mtumiaji, hakuna preset', up.ok && f?.get('folder') === `pasihai/post/${ids.A}` && !f.has('upload_preset') && sigOk, up.e?.message || JSON.stringify(f ? Object.fromEntries(f) : null)?.slice(0, 160))
    await authService.signOut()
    sent = null
    const anonUp = await attempt(() => uploadMediaToCloudinary(png, { mediaType: 'image', config: cfg, fetchImpl: fakeCloudinary, purpose: 'post' }))
    check('security', 'bila kuingia: hakuna saini na HAKUNA upload inayotumwa', !anonUp.ok && sent === null, anonUp.e?.message || 'upload ilitumwa!')
  }
}

/* ── 7g. Vikundi + Private Channel kupitia repositories za app ── */
{
  await login(A)
  const g = await attempt(() => chat.createGroup({ name: `Kikundi ${run}`, members: [ids.B] }))
  const gid = g.v?.id || g.v?.conversation?.id || g.v?.conversationId
  check('groups', 'A anaunda kikundi na B (owner + member kwenye DB)', g.ok && !!gid, g.e?.message || JSON.stringify(g.v)?.slice(0, 120))
  if (gid) {
    await login(B)
    const mem = await attempt(() => chat.getGroupMembers(gid))
    const gm = await attempt(() => chat.sendMessage(gid, { text: `Habari kikundi ${run}` }))
    check('groups', 'B ni member na anatuma ujumbe kwenye kikundi', (mem.v || []).some((m) => m.isMe) && gm.ok, mem.e?.message || gm.e?.message)
    const addC = await attempt(() => chat.groupAddMember(gid, ids.C))
    const cRow = await supabase.from('chat_participants').select('user_id').eq('conversation_id', gid).eq('user_id', ids.C)
    check('security', 'B (member wa kawaida) HAWEZI kumwongeza C kwenye kikundi', !addC.ok || addC.v?.ok === false || !(cRow.data || []).length, addC.e?.message || JSON.stringify(addC.v))
    await login(C)
    const peekG = await attempt(() => chat.listMessages(gid))
    check('security', 'C (si member) HAONI ujumbe wa kikundi', !(peekG.v || []).length, `n=${peekG.v?.length}`)
    await login(A)
    const addC2 = await attempt(() => chat.groupAddMember(gid, ids.C))
    await login(C)
    const seeG = await attempt(() => chat.listMessages(gid))
    check('groups', 'A (owner) anamwongeza C → C sasa anaona ujumbe wa kikundi (kutoka DB)', addC2.ok && (seeG.v || []).some((m) => String(m.text).includes(run)), addC2.e?.message || `n=${seeG.v?.length}`)
  }
  await login(A)
  const pc = await attempt(() => spaces.createSpace({ type: 'channel', name: `Siri ${run}`, purpose: 'E2E', isPrivateChannel: true, privateConfig: {} }))
  const pcRow = await supabase.from('spaces').select('id, visibility').eq('name', `Siri ${run}`).maybeSingle()
  check('channels', 'A anaunda Private Channel (visibility=private kwenye DB)', pc.ok && pcRow.data?.visibility === 'private', pc.e?.message || JSON.stringify(pcRow.data))
  if (pcRow.data) {
    const pid = pcRow.data.id
    await login(C)
    const cRead = await attempt(() => spaces.readPrivateChannel(pid, ids.C))
    check('security', 'C (si member) HASOMI Private Channel', cRead.v?.state !== 'ok', JSON.stringify(cRead.v) || cRead.e?.message)
    await login(A)
    const inv = await attempt(() => spaces.createPrivateInvite(pid, ids.A))
    const token = inv.v?.token || inv.v?.invite_token || (typeof inv.v === 'string' ? inv.v : null)
    check('channels', 'A (owner) anaunda mwaliko wa Private Channel', inv.ok && !!token, inv.e?.message || JSON.stringify(inv.v)?.slice(0, 120))
    await login(B)
    const acc = token ? await attempt(() => spaces.acceptPrivateInvite(pid, token, ids.B)) : { ok: false }
    const bRead = await attempt(() => spaces.readPrivateChannel(pid, ids.B))
    const bMem = await supabase.from('space_members').select('status').eq('space_id', pid).eq('user_id', ids.B).maybeSingle()
    check('channels', 'B anakubali mwaliko → member hai kwenye DB na anasoma channel', acc.ok && bMem.data?.status === 'active' && bRead.v?.state === 'ok', acc.e?.message || JSON.stringify({ m: bMem.data, r: bRead.v }))
  }
}

/* ── 8. Anon (bila kuingia) ───────────────────────────────── */
await login(C)
// Halali: C anapenda post ya WAZI ya A — ili jaribio la anon lisiwe tupu (lazima kuwe na safu za kusoma).
const pubRow = await supabase.from('posts').select('id').ilike('text', `Post ya wazi ${run}`).maybeSingle()
const okLike = pubRow.data ? await supabase.from('reactions').insert({ post_id: pubRow.data.id, user_id: (await supabase.auth.getUser()).data.user?.id, emoji: 'like' }) : { error: { message: 'hakuna post ya wazi: ' + (pubRow.error?.message || 'data=null') } }
const seenLike = pubRow.data ? await supabase.from('reactions').select('post_id').eq('post_id', pubRow.data.id) : {}
check('posts', 'mtumiaji aliyeingia anapenda post ya wazi na anaiona (reaction ipo kwenye DB)', !okLike.error && (seenLike.data || []).length >= 1, okLike.error?.message || `rows=${seenLike.data?.length}`)
const ldb = await import('../src/utils/localDatabase.js')
await ldb.messages.put({ id: `priv-${run}`, conversationId: 'x', text: 'siri ya kifaa' })
const dbsBefore = (await ldb.messages.get(`priv-${run}`)) ? ['messages:priv'] : []
const signedOut = await authService.signOut()
const dbsAfter = (await ldb.messages.get(`priv-${run}`).catch(() => null)) ? ['messages:priv'] : []
const { data: { session: leftSession } } = await supabase.auth.getSession()
check('security', 'logout: session imeondoka na databases za kifaa (cache/outbox) zimefutwa', !leftSession && dbsBefore.length > 0 && dbsAfter.length === 0, JSON.stringify({ dbsBefore, dbsAfter, signedOut }))
const anon = createClient(process.env.E2E_URL || 'http://127.0.0.1:54321', process.env.E2E_ANON || supabase.supabaseKey, { auth: { persistSession: false } })
const anonP = await anon.from('profiles').select('user_id').limit(5)
const anonRx = await anon.from('reactions').select('post_id').limit(5)
const anonFo = await anon.from('follows').select('follower_id').limit(5)
check('security', 'anon (bila kuingia) HASOMI reactions wala follows — permission denied, si orodha tupu', !!anonRx.error && !!anonFo.error, `${anonRx.error?.message || `reactions=${anonRx.data?.length}`} | ${anonFo.error?.message || `follows=${anonFo.data?.length}`}`)
check('security', 'anon (bila kuingia) HASOMI profiles wala reactions', (!!anonP.error || !anonP.data?.length) && (!!anonRx.error || !anonRx.data?.length), `${anonP.error?.message || `profiles=${anonP.data?.length}`} | ${anonRx.error?.message || `reactions=${anonRx.data?.length}`}`)

const failed = rows.filter((r) => !r.ok)
console.log(`\nE2E LIVE STACK: ${rows.length - failed.length}/${rows.length} zimepita`)
const byArea = {}
for (const r of rows) { byArea[r.area] = byArea[r.area] || [0, 0]; byArea[r.area][r.ok ? 0 : 1]++ }
console.log('Kwa eneo:', JSON.stringify(byArea))
process.exit(failed.length ? 1 : 0)
