// ══════════════════════════════════════════════════════════════
// PASIHAI — Live updates (chat + notifications) for live mode
//
// Two layers, so the UI stays truthful whichever is available:
//   1. Supabase Realtime `postgres_changes` (RLS-filtered by the server).
//   2. Reconciliation with a bounded database read. A joined channel is not
//      proof of database event delivery, so poll more slowly while subscribed.
//      A stable snapshot detects same-timestamp inserts and visible state changes.
//
// One shared source per topic; many listeners. Each listener gets the
// conversation id (chat) or nothing (notifications) and refetches itself.
// No data is invented here — callbacks only say "something changed".
//
// Everything is injectable (client, timers, visibility) for tests.
// ══════════════════════════════════════════════════════════════

const DEFAULTS = { chatPollMs: 4000, notificationPollMs: 15000, reconcileMs: 45000 }
const WINDOW = 50

function rowState(row, stateColumn) {
  return row[stateColumn] ?? null
}

function sameRow(a, b, stateColumn) {
  return !!a && a.conversation_id === b.conversation_id && rowState(a, stateColumn) === rowState(b, stateColumn)
}

export function createLiveUpdates({
  getClient,
  setIntervalFn = (fn, ms) => setInterval(fn, ms),
  clearIntervalFn = (id) => clearInterval(id),
  isVisible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden',
  chatPollMs = DEFAULTS.chatPollMs,
  notificationPollMs = DEFAULTS.notificationPollMs,
  reconcileMs = DEFAULTS.reconcileMs,
  log = () => {},
} = {}) {
  const topics = new Map()

  async function currentUserId(client) {
    const { data, error } = await client.auth.getUser()
    if (error && error.name !== 'AuthSessionMissingError') throw error
    return data?.user?.id || null
  }

  function makeTopic(name, { channelSpec, read, pollMs, stateColumn, toArg, fullRefresh }) {
    const t = { listeners: new Set(), timer: null, status: 'idle', active: false }
    let client, uid, channel, connecting, inFlight, intervalMs, previous
    const published = new Map()

    function emit(arg) {
      for (const fn of [...t.listeners]) {
        if (!t.active) break
        try { fn(arg) } catch (e) { log(`${name} listener error`, e) }
      }
    }

    // A socket event and the next database snapshot can describe the same
    // row state. Keep only a bounded history; payloads never become UI data.
    function markChanged(row) {
      if (sameRow(published.get(row.id), row, stateColumn)) return false
      published.delete(row.id)
      published.set(row.id, { conversation_id: row.conversation_id, [stateColumn]: rowState(row, stateColumn) })
      if (published.size > WINDOW * 4) published.delete(published.keys().next().value)
      return true
    }

    async function reconcile() {
      if (!t.active || !uid || inFlight || !isVisible()) return
      inFlight = true
      try {
        const rows = await read(client, uid)
        if (!t.active) return
        const next = new Map(rows.map((row) => [row.id, row]))
        const before = previous
        previous = next
        if (!before) {
          for (const row of rows) if (!published.has(row.id)) markChanged(row)
          // The screen may have read before this initial snapshot. Refetch once
          // to cover the gap between that read and starting the subscription.
          emit(fullRefresh)
          return
        }
        const changes = new Set()
        for (const row of rows) {
          if (!sameRow(before.get(row.id), row, stateColumn) && markChanged(row)) changes.add(toArg(row))
        }
        for (const [id, row] of before) {
          if (!next.has(id)) {
            published.delete(id)
            changes.add(toArg(row))
          }
        }
        // A full window of unseen rows can hide other conversations behind
        // the limit. Ask every consumer to re-read instead of guessing which.
        if (rows.length === WINDOW && rows.every((row) => !before.has(row.id))) emit(fullRefresh)
        else changes.forEach(emit)
      } catch (e) {
        if (t.active) log(`${name} poll failed`, e)
      } finally {
        inFlight = false
      }
    }

    function clearCadence() {
      if (t.timer !== null) clearIntervalFn(t.timer)
      t.timer = null
    }

    function setCadence(ms) {
      if (!t.active || (t.timer !== null && intervalMs === ms)) return
      clearCadence()
      intervalMs = ms
      t.timer = setIntervalFn(() => !isVisible() ? undefined : uid ? reconcile() : connect(), ms)
    }

    async function connect() {
      if (!t.active || connecting || uid) return
      connecting = true
      try {
        uid = await currentUserId(client)
      } catch (e) {
        if (t.active) {
          log(`${name} auth unavailable`, e)
          setCadence(pollMs)
        }
        return
      } finally {
        connecting = false
      }
      if (!t.active) return
      if (!uid) { clearCadence(); return }
      setCadence(pollMs)
      void reconcile()
      if (typeof client.channel !== 'function') return
      try {
        channel = client.channel(`pasihai-${name}-${uid}`)
        for (const filter of channelSpec(uid)) {
          channel.on('postgres_changes', filter, ({ new: row } = {}) => {
            if (!t.active || !row?.id) return
            // Chat UPDATE may affect fields not in the minimal read projection.
            const changed = markChanged(row)
            if (changed || (name === 'chat' && filter.event === 'UPDATE' && !row.deleted_at)) emit(toArg(row))
          })
        }
        channel.subscribe((status) => {
          if (!t.active) return
          const previousStatus = t.status
          t.status = status
          setCadence(status === 'SUBSCRIBED' ? reconcileMs : pollMs)
          if (status === 'SUBSCRIBED' && previousStatus !== 'idle' && previousStatus !== 'SUBSCRIBED') void reconcile()
        })
      } catch (e) {
        log(`${name} realtime unavailable`, e)
        t.status = 'UNAVAILABLE'
        setCadence(pollMs)
      }
    }

    t.start = () => {
      t.active = true
      client = getClient()
      if (client) void connect()
    }

    t.stop = () => {
      t.active = false
      t.listeners.clear()
      clearCadence()
      if (channel && typeof client?.removeChannel === 'function') {
        try { void Promise.resolve(client.removeChannel(channel)).catch(() => {}) } catch {}
      }
      channel = null
      t.status = 'idle'
    }

    return t
  }

  function subscribe(name, spec, listener) {
    let t = topics.get(name)
    if (!t) { t = makeTopic(name, spec); topics.set(name, t) }
    t.listeners.add(listener)
    if (!t.active) t.start()
    return () => {
      if (topics.get(name) !== t || !t.listeners.delete(listener)) return
      if (!t.listeners.size) { topics.delete(name); t.stop() }
    }
  }

  async function readWindow(query) {
    const { data, error } = await query.order('created_at', { ascending: false }).order('id', { ascending: false }).limit(WINDOW)
    if (error) throw error
    return data || []
  }
  const bindings = (table, filter) => ['INSERT', 'UPDATE'].map((event) => ({ event, schema: 'public', table, ...(filter ? { filter } : {}) }))

  const chatSpec = {
    pollMs: chatPollMs,
    stateColumn: 'deleted_at',
    toArg: (row) => row.conversation_id || null,
    fullRefresh: null,
    // Keep message_reactions out until hosted publication membership is verified.
    channelSpec: () => bindings('chat_messages'),
    // RLS limits chat_messages to conversations the user takes part in.
    read: (client) => readWindow(client.from('chat_messages').select('id, conversation_id, created_at, deleted_at')),
  }

  const notificationSpec = {
    pollMs: notificationPollMs,
    stateColumn: 'read_at',
    toArg: () => undefined,
    channelSpec: (uid) => bindings('notifications', `user_id=eq.${uid}`),
    read: (client, uid) => readWindow(client.from('notifications').select('id, created_at, read_at').eq('user_id', uid)),
  }

  return {
    subscribeChat: (listener) => subscribe('chat', chatSpec, listener),
    subscribeNotifications: (listener) => subscribe('notifications', notificationSpec, listener),
    /** For diagnostics/tests: 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'UNAVAILABLE' | 'idle' */
    status: (name) => topics.get(name)?.status || 'idle',
    isPolling: (name) => topics.get(name)?.timer != null,
    stopAll: () => { const active = [...topics.values()]; topics.clear(); for (const t of active) t.stop() },
  }
}

let shared = null
/** App-wide instance bound to the real Supabase client (live mode only). */
export async function getLiveUpdates() {
  if (shared) return shared
  const mod = await import('./supabaseClient.js')
  shared ??= createLiveUpdates({
    getClient: () => mod.getSupabaseClient(),
    // Do not log Realtime payloads, authentication data, or raw request errors.
    log: (message) => console.warn(`[PasiHai live updates] ${message}`),
  })
  return shared
}
