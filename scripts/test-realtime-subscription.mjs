// REAL Supabase Realtime test (instant push), separate accounts, RLS-filtered.
// Exit 0 = verified · 1 = failed · 2 = BLOCKED (no Realtime server reachable — NOT a pass).
// This test never falls back to polling: polling is tested elsewhere (test-live-updates, E2E §7b).
// Usage: SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY=… node scripts/test-realtime-subscription.mjs
import { createClient } from '@supabase/supabase-js'
import net from 'node:net'
import { randomUUID } from 'node:crypto'
const URL_ = process.env.SUPABASE_URL || 'http://127.0.0.1:54321'
const ANON = process.env.SUPABASE_ANON_KEY
const RT_HOST = process.env.REALTIME_TCP_HOST || '127.0.0.1', RT_PORT = Number(process.env.REALTIME_TCP_PORT || 4000)
if (!ANON) { console.log('BLOCKED  SUPABASE_ANON_KEY not set'); process.exit(2) }
const reachable = await new Promise((res) => { const s = net.connect(RT_PORT, RT_HOST, () => { s.destroy(); res(true) }); s.on('error', () => res(false)); setTimeout(() => { s.destroy(); res(false) }, 2000) })
if (!reachable && /127\.0\.0\.1|localhost/.test(URL_)) {
  console.log(`BLOCKED  no Realtime server on ${RT_HOST}:${RT_PORT} — instant push NOT verified (see docs/PASIHAI_REALTIME_INFRASTRUCTURE.md)`)
  process.exit(2)
}
let pass = 0, fail = 0
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  [realtime] ${n}${d ? '  — ' + d : ''}`) }
const mk = async (tag) => {
  const c = createClient(URL_, ANON, { auth: { persistSession: false } })
  const email = `rt.${tag}.${randomUUID().slice(0, 8)}@e2e.local`
  const { data, error } = await c.auth.signUp({ email, password: 'Test-Pass-12345', options: { data: { username: `rt_${tag}_${randomUUID().slice(0, 6)}` } } })
  if (error) throw error
  c.realtime.setAuth(data.session.access_token)
  return { c, id: data.user.id }
}
const A = await mk('a'), B = await mk('b'), C = await mk('c')
const dm = await A.c.rpc('create_direct_conversation', { p_other_user: B.id })
const conv = dm.data?.conversation_id || dm.data?.id || dm.data
check('A↔B DM created', !!conv && !dm.error, dm.error?.message)
const listen = (who, name) => new Promise((resolve) => {
  const got = []
  const ch = who.c.channel(`${name}-${randomUUID()}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `conversation_id=eq.${conv}` }, (p) => got.push({ at: Date.now(), row: p.new }))
    .subscribe((status) => { if (status === 'SUBSCRIBED') resolve({ ch, got, status }); if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) resolve({ ch, got, status }) })
  setTimeout(() => resolve({ ch, got, status: 'NO_ANSWER' }), 10000)
})
const waitFor = (pred, ms) => new Promise((r) => { const t0 = Date.now(); const iv = setInterval(() => { if (pred() || Date.now() - t0 > ms) { clearInterval(iv); r(Date.now() - t0) } }, 50) })
const b = await listen(B, 'b'), cc = await listen(C, 'c')
check('B subscribes (status SUBSCRIBED from the real server)', b.status === 'SUBSCRIBED', b.status)
const t0 = Date.now()
const ins = await A.c.from('chat_messages').insert({ conversation_id: conv, sender_id: A.id, text: 'realtime 1' })
await waitFor(() => b.got.length > 0, 5000)
check('B receives A\'s message by PUSH (no polling) within 3 s', !ins.error && b.got.length === 1 && b.got[0].at - t0 < 3000, ins.error?.message || `latency=${b.got[0] ? b.got[0].at - t0 : '—'}ms`)
await waitFor(() => false, 1500)
check('C (not a participant) receives NOTHING — RLS applied to the stream', cc.got.length === 0, `events=${cc.got.length}`)
// Connection recovery: drop the socket, reconnect, resubscribe, receive again
B.c.realtime.disconnect(); await waitFor(() => false, 500); B.c.realtime.connect()
const b2 = await listen(B, 'b2')
const t1 = Date.now()
await A.c.from('chat_messages').insert({ conversation_id: conv, sender_id: A.id, text: 'realtime 2' })
await waitFor(() => b2.got.length > 0, 5000)
check('after disconnect + reconnect, B resubscribes and receives the next message', b2.status === 'SUBSCRIBED' && b2.got.length === 1, `status=${b2.status} latency=${b2.got[0] ? b2.got[0].at - t1 : '—'}ms`)
for (const x of [A, B, C]) x.c.realtime.disconnect()
console.log(`\nREALTIME: ${pass}/${pass + fail} passed`)
process.exit(fail ? 1 : 0)
