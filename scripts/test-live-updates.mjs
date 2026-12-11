// Unit tests for src/lib/liveUpdates.js with a fake Supabase client and fake timers.
import { createLiveUpdates } from '../src/lib/liveUpdates.js'
let pass = 0, fail = 0
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`) }
const tick = () => new Promise((r) => setTimeout(r, 5))

function fakeClient({ realtime = 'SUBSCRIBED', rows = [] } = {}) {
  const state = { rows, notes: [], handlers: [], removed: 0, statusCb: null }
  const query = (table) => {
    const f = { gt: null, eq: null }
    const api = {
      select: () => api, order: () => api, limit: () => api,
      gt: (_c, v) => { f.gt = v; return api }, eq: (_c, v) => { f.eq = v; return api },
      then: (res, rej) => {
        const src = table === 'chat_messages' ? state.rows : state.notes
        const data = src.filter((r) => !f.gt || r.created_at > f.gt).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
        return Promise.resolve({ data, error: null }).then(res, rej)
      },
    }
    return api
  }
  return {
    state,
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: query,
    channel: () => { const ch = { on: (_t, filter, h) => { state.handlers.push({ filter, h }); return ch }, subscribe: (cb) => { state.statusCb = cb; setTimeout(() => cb(realtime), 0); return ch } }; return ch },
    removeChannel: () => { state.removed++ },
  }
}
function fakeTimers() {
  const t = { fns: new Map(), id: 0 }
  return { t, setIntervalFn: (fn) => { t.id++; t.fns.set(t.id, fn); return t.id }, clearIntervalFn: (id) => t.fns.delete(id), run: async () => { for (const fn of [...t.fns.values()]) await fn(); await tick() } }
}

// 1. Realtime SUBSCRIBED → no polling; payload delivers the conversation id
{
  const c = fakeClient({ realtime: 'SUBSCRIBED' }), tm = fakeTimers(), got = []
  const lu = createLiveUpdates({ getClient: () => c, ...tm })
  const off = lu.subscribeChat((id) => got.push(id)); await tick(); await tick()
  check('Realtime SUBSCRIBED → polling stopped', lu.status('chat') === 'SUBSCRIBED' && !lu.isPolling('chat'))
  c.state.handlers.find((h) => h.filter.table === 'chat_messages' && h.filter.event === 'INSERT').h({ new: { conversation_id: 'conv-9' } })
  check('Realtime INSERT payload → listener gets conversation id', got[0] === 'conv-9', JSON.stringify(got))
  check('subscribes only to the two hosted chat_messages bindings', c.state.handlers.length === 2 && c.state.handlers.every((h) => h.filter.table === 'chat_messages'))
  off()
  check('last listener gone → channel removed, timers cleared', c.state.removed === 1 && tm.t.fns.size === 0)
}
// 2. No Realtime server → polling fallback finds new messages only
{
  const c = fakeClient({ realtime: 'CHANNEL_ERROR', rows: [{ conversation_id: 'old', created_at: '2026-11-28T10:00:00Z' }] }), tm = fakeTimers(), got = []
  const lu = createLiveUpdates({ getClient: () => c, ...tm })
  lu.subscribeChat((id) => got.push(id)); await tick(); await tick()
  check('CHANNEL_ERROR → polling fallback active', lu.isPolling('chat'))
  await tm.run()
  check('existing messages at start are NOT reported as new', got.length === 0, JSON.stringify(got))
  c.state.rows.push({ conversation_id: 'conv-1', created_at: '2026-11-28T10:00:05Z' }, { conversation_id: 'conv-1', created_at: '2026-11-28T10:00:06Z' }, { conversation_id: 'conv-2', created_at: '2026-11-28T10:00:07Z' })
  await tm.run()
  check('new messages → one event per conversation', got.length === 2 && got.includes('conv-1') && got.includes('conv-2'), JSON.stringify(got))
  await tm.run()
  check('nothing new → no event', got.length === 2)
  c.state.statusCb('SUBSCRIBED'); await tick()
  check('Realtime recovers → polling stops', !lu.isPolling('chat'))
  c.state.statusCb('TIMED_OUT'); await tick()
  check('Realtime drops again → polling resumes', lu.isPolling('chat'))
  lu.stopAll()
}
// 3. Empty start (user has no messages yet) → first message is still delivered
{
  const c = fakeClient({ realtime: 'CHANNEL_ERROR', rows: [] }), tm = fakeTimers(), got = []
  const lu = createLiveUpdates({ getClient: () => c, ...tm })
  lu.subscribeChat((id) => got.push(id)); await tick(); await tick()
  c.state.rows.push({ conversation_id: 'first', created_at: '2026-11-28T11:00:00Z' }); await tm.run()
  check('no messages at start → first new message delivered', got[0] === 'first', JSON.stringify(got))
  lu.stopAll()
}
// 4. Notifications fallback, including empty start; hidden tab does not poll
{
  const c = fakeClient({ realtime: 'CHANNEL_ERROR' }), tm = fakeTimers(); let n = 0, visible = true
  const lu = createLiveUpdates({ getClient: () => c, ...tm, isVisible: () => visible })
  lu.subscribeNotifications(() => n++); await tick(); await tick()
  await tm.run()
  check('no notification yet → no event', n === 0)
  c.state.notes.push({ id: 'n1', created_at: '2026-11-28T12:00:00Z' }); await tm.run()
  check('first notification → event', n === 1)
  visible = false; c.state.notes.push({ id: 'n2', created_at: '2026-11-28T12:00:05Z' }); await tm.run()
  check('hidden tab → no polling request', n === 1)
  visible = true; await tm.run()
  check('visible again → pending change delivered', n === 2)
  check('notification channel filters on own user_id', c.state.handlers[0]?.filter?.filter === 'user_id=eq.u1')
  lu.stopAll()
}
// 5. Signed out → nothing starts
{
  const c = fakeClient(); c.auth.getUser = async () => ({ data: { user: null } }); const tm = fakeTimers()
  const lu = createLiveUpdates({ getClient: () => c, ...tm })
  lu.subscribeChat(() => {}); await tick(); await tick()
  check('signed out → no channel, no polling', c.state.handlers.length === 0 && !lu.isPolling('chat'))
}
// Regression (audit 2026-11-28): unsubscribing while start() is still awaiting must not leave a timer.
{
  const c = fakeClient({ realtime: 'CHANNEL_ERROR' }); let release
  c.auth.getUser = () => new Promise((r) => { release = () => r({ data: { user: { id: 'u1' } } }) })
  const tm = fakeTimers()
  const lu = createLiveUpdates({ getClient: () => c, ...tm })
  const off = lu.subscribeChat(() => {}); off(); release(); await tick(); await tick()
  check('unsubscribe during start → no orphan polling timer', tm.t.fns.size === 0, `timers=${tm.t.fns.size}`)
}
// Regression: removeChannel() fires CLOSED on a real server; that must not restart polling.
{
  const c = fakeClient({ realtime: 'SUBSCRIBED' }), tm = fakeTimers()
  c.removeChannel = () => { c.state.removed++; c.state.statusCb?.('CLOSED') }
  const lu = createLiveUpdates({ getClient: () => c, ...tm })
  const off = lu.subscribeChat(() => {}); await tick(); await tick(); off(); await tick()
  check('CLOSED after removeChannel → polling stays off', tm.t.fns.size === 0 && c.state.removed === 1, `timers=${tm.t.fns.size}`)
}
console.log(`\nLIVE UPDATES: ${pass}/${pass + fail} passed`)
process.exit(fail ? 1 : 0)
