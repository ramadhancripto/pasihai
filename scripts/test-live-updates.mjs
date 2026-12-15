// Local contract tests. The client below is synthetic; this does not verify hosted Realtime or RLS.
import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { createLiveUpdates } from '../src/lib/liveUpdates.js'

const timestamp = '2026-11-28T10:00:00Z'
const message = (id, conversation_id, extra) => ({ id, conversation_id, created_at: timestamp, deleted_at: null, ...extra })
const note = (id, extra) => ({ id, user_id: 'u1', created_at: timestamp, read_at: null, ...extra })

function setup({ realtime = 'SUBSCRIBED', chat = [], notes = [], uid = 'u1', deferAuth } = {}) {
  const state = { rows: { chat_messages: chat, notifications: notes }, queries: [], channels: [], removed: 0, visible: true }
  function query(table) {
    const options = { table, filters: [], order: [] }
    const api = {
      select: (columns) => { options.columns = columns; return api },
      eq: (column, value) => { options.filters.push([column, value]); return api },
      order: (column, { ascending }) => { options.order.push([column, ascending]); return api },
      limit: (count) => { options.limit = count; return api },
      async then(resolve) {
        state.queries.push(options)
        if (state.pause) await state.pause
        if (state.error) return resolve({ error: state.error })
        const data = state.rows[table]
          .filter((row) => options.filters.every(([col, val]) => row[col] === val))
          .sort((a, b) => {
            for (const [col, asc] of options.order) {
              const cmp = String(a[col]).localeCompare(String(b[col]))
              if (cmp) return asc ? cmp : -cmp
            }
            return 0
          })
          .slice(0, options.limit)
          .map((row) => Object.fromEntries(options.columns.split(', ').map((key) => [key, row[key]])))
        resolve({ data })
      },
    }
    return api
  }
  const client = {
    auth: { getUser: deferAuth ?? (async () => ({ data: { user: uid ? { id: uid } : null } })) },
    from: query,
    channel: () => {
      const ch = {
        handlers: [],
        on: (_event, filter, fn) => { ch.handlers.push({ filter, fn }); return ch },
        subscribe: (status) => { ch.status = status; status(realtime); return ch },
      }
      state.channels.push(ch)
      return ch
    },
    removeChannel: (ch) => { state.removed++; ch.status?.('CLOSED') },
  }
  const timers = new Map()
  let lastId = -1
  const logged = []
  const lu = createLiveUpdates({
    getClient: () => client,
    setIntervalFn: (fn, ms) => { const id = ++lastId; timers.set(id, { fn, ms }); return id },
    clearIntervalFn: (id) => timers.delete(id),
    isVisible: () => state.visible,
    log: (reason) => logged.push(reason),
  })
  return { state, lu, timers, logged, run: async () => { for (const { fn } of [...timers.values()]) await fn() } }
}

// Silent joined channels, deterministic timestamp ties, dedup across transports, and cadence changes.
{
  const { state, lu, timers, run } = setup({ chat: [message('a', 'old')] })
  const got = [], second = []
  const off = lu.subscribeChat((id) => got.push(id))
  const off2 = lu.subscribeChat((id) => second.push(id))
  await setImmediate()
  assert.equal(state.channels.length, 1)
  assert.deepEqual([...timers.values()].map((t) => t.ms), [45000])
  assert.equal(lu.status('chat'), 'SUBSCRIBED')
  assert.equal(lu.isPolling('chat'), true)
  assert.deepEqual(got.splice(0), [null], 'first snapshot closes the initial UI-read gap')
  const ch = state.channels[0]
  assert.deepEqual(ch.handlers.map(({ filter }) => [filter.table, filter.event]), [['chat_messages', 'INSERT'], ['chat_messages', 'UPDATE']])
  const insert = ch.handlers[0].fn
  const b = message('b', 'socket')
  insert({ new: b })
  insert({ new: b })
  state.rows.chat_messages.push(b, message('c', 'silent'), message('d', 'silent'))
  await run()
  assert.deepEqual(got, ['socket', 'silent'], 'same timestamp is tracked by ID, and socket/poll overlap is deduped')
  insert({ new: message('c', 'silent') })
  await run()
  assert.deepEqual(got, ['socket', 'silent'], 'late socket delivery or unchanged poll does not invalidate twice')
  assert.deepEqual(second, [null, ...got])
  ch.status('CHANNEL_ERROR')
  assert.deepEqual([...timers.values()].map((t) => t.ms), [4000])
  state.rows.chat_messages[0].deleted_at = timestamp
  ch.status('SUBSCRIBED')
  await setImmediate()
  assert.equal(got.at(-1), 'old', 'rejoin reconciles immediately and detects a soft delete')
  assert.deepEqual([...timers.values()].map((t) => t.ms), [45000])
  off2(); off()
  assert.equal(state.removed, 1)
  assert.equal(timers.size, 0, 'CLOSED during removal must not restart polling')
  insert({ new: message('e', 'stale') })
  assert.notEqual(got.at(-1), 'stale')
}

// A burst filling the whole window invalidates every chat consumer.
{
  const { state, lu, run } = setup({ chat: [message('old', 'already-seen')] })
  const got = []
  lu.subscribeChat((id) => got.push(id))
  await setImmediate(); got.length = 0
  state.rows.chat_messages.push(...Array.from({ length: 70 }, (_, i) => message(`new-${i}`, `c-${i}`, { created_at: '2026-11-29T10:00:00Z' })))
  await run(); await run()
  assert.deepEqual(got, [null], 'one broad refresh covers conversations outside the bounded result')
  assert.deepEqual(state.queries.at(-1).order, [['created_at', false], ['id', false]])
  assert.equal(state.queries.at(-1).limit, 50)
  lu.stopAll()
}

// Notifications: scoped RLS-backed read query, no hidden work, persisted read/deleted state, and failure recovery.
{
  const { state, lu, timers, logged, run } = setup({ realtime: 'TIMED_OUT' })
  let refreshes = 0
  lu.subscribeNotifications(() => refreshes++)
  await setImmediate()
  assert.deepEqual([...timers.values()].map((t) => t.ms), [15000])
  assert.equal(refreshes, 1)
  assert.deepEqual(state.queries[0].filters, [['user_id', 'u1']])
  const handlers = state.channels[0].handlers
  assert.deepEqual(handlers.map(({ filter }) => [filter.event, filter.filter]), [['INSERT', 'user_id=eq.u1'], ['UPDATE', 'user_id=eq.u1']])
  state.visible = false
  state.rows.notifications.push(note('one'), note('other', { user_id: 'u2' }))
  await run()
  assert.equal(state.queries.length, 1, 'no polling request while hidden')
  state.visible = true
  state.error = new Error('temporary failure')
  await run()
  assert.equal(refreshes, 1)
  assert.deepEqual(logged, ['notifications poll failed'])
  state.error = null
  await run()
  assert.equal(refreshes, 2, 'a failed read does not advance the snapshot')
  state.rows.notifications[0].read_at = timestamp
  handlers[1].fn({ new: state.rows.notifications[0] })
  await run()
  assert.equal(refreshes, 3, 'one refresh for confirmed read-state change, even with both transports')
  state.rows.notifications.shift()
  await run()
  assert.equal(refreshes, 4, 'deletion inside the snapshot is detected; other-user row is not emitted')
  lu.stopAll()
}

// No overlapping queries and no pending result or stale cleanup touching a replacement topic.
{
  const { state, lu, timers, run } = setup()
  let release, old = 0, current = 0
  const off = lu.subscribeChat(() => old++)
  await setImmediate()
  state.pause = new Promise((r) => { release = r })
  const pending = run()
  await setImmediate()
  await run()
  assert.equal(state.queries.length, 2)
  lu.stopAll()
  lu.subscribeChat(() => current++)
  await setImmediate()
  off()
  assert.equal(timers.size, 1, 'old unsubscribe cannot delete a replacement topic')
  release()
  await pending; await setImmediate()
  assert.deepEqual([old, current], [1, 1], 'old in-flight result is ignored after stop')
  lu.stopAll()
}

{
  const { state, lu, timers } = setup({ uid: null })
  lu.subscribeChat(() => assert.fail('signed-out callback'))
  await setImmediate()
  assert.deepEqual([timers.size, state.channels.length, state.queries.length], [0, 0, 0])
}

{
  let resolveAuth
  const { state, lu, timers } = setup({ deferAuth: () => new Promise((r) => { resolveAuth = r }) })
  const off = lu.subscribeChat(() => assert.fail('unsubscribed callback'))
  off()
  resolveAuth({ data: { user: { id: 'u1' } } })
  await setImmediate()
  assert.deepEqual([timers.size, state.channels.length, state.queries.length], [0, 0, 0])
}

{
  let calls = 0
  const { state, lu, timers, logged, run } = setup({ deferAuth: async () => ++calls === 1
    ? { error: new Error('offline'), data: { user: null } }
    : { data: { user: { id: 'u1' } } } })
  lu.subscribeChat(() => {})
  await setImmediate()
  assert.deepEqual([calls, state.channels.length, state.queries.length, timers.size], [1, 0, 0, 1])
  assert.deepEqual(logged, ['chat auth unavailable'])
  await run(); await setImmediate()
  assert.deepEqual([calls, state.channels.length, state.queries.length], [2, 1, 1], 'transient auth failure can recover without remounting')
  lu.stopAll()
}

{
  const { lu, timers } = setup({ deferAuth: async () => ({ error: { name: 'AuthSessionMissingError' }, data: { user: null } }) })
  lu.subscribeChat(() => assert.fail('missing session callback'))
  await setImmediate()
  assert.equal(timers.size, 0, 'do not keep retrying when no session exists')
}

console.log('PASS — live updates: cadence, silent joins, timestamp ties, dedup, burst, recipient filters, read/delete changes, recovery, and teardown')
