// ══════════════════════════════════════════════════════════════
// PASIHAI — Live updates (chat + notifications) for live mode
//
// Two layers, so the UI stays truthful whichever is available:
//   1. Supabase Realtime `postgres_changes` (RLS-filtered by the server).
//   2. Polling fallback. Runs whenever the Realtime channel is not in the
//      SUBSCRIBED state (no Realtime server, socket dropped, offline→online).
//      A cheap query asks "anything newer than what I last saw?".
//
// One shared source per topic; many listeners. Each listener gets the
// conversation id (chat) or nothing (notifications) and refetches itself.
// No data is invented here — callbacks only say "something changed".
//
// Everything is injectable (client, timers, visibility) for tests.
// ══════════════════════════════════════════════════════════════

const DEFAULTS = { chatPollMs: 4000, notificationPollMs: 15000 }

export function createLiveUpdates({
  getClient,
  setIntervalFn = (fn, ms) => setInterval(fn, ms),
  clearIntervalFn = (id) => clearInterval(id),
  isVisible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden',
  chatPollMs = DEFAULTS.chatPollMs,
  notificationPollMs = DEFAULTS.notificationPollMs,
  log = () => {},
} = {}) {
  const topics = new Map()

  async function currentUserId(client) {
    try {
      const { data } = await client.auth.getUser()
      return data?.user?.id || null
    } catch {
      return null
    }
  }

  function makeTopic(name, { channelSpec, poll, pollMs }) {
    const t = { name, listeners: new Set(), channel: null, timer: null, status: 'idle', cursor: null, uid: null, starting: null, active: false }

    const emit = (arg) => { for (const fn of [...t.listeners]) { try { fn(arg) } catch (e) { log('listener error', e) } } }

    // Ukaguzi 2026-11-28: bila `active`, start() iliyokuwa bado inasubiri, au
    // callback ya 'CLOSED' inayotokea removeChannel() ikiitwa, ingewasha polling
    // upya kwenye topic iliyokwisha simamishwa — timer isiyozimika kamwe.
    const startPolling = () => {
      if (t.timer || !t.active) return
      t.timer = setIntervalFn(async () => {
        if (!isVisible()) return
        const client = getClient()
        if (!client || !t.uid) return
        try {
          const { changes, cursor } = await poll(client, t.uid, t.cursor, false)
          t.cursor = cursor ?? t.cursor
          changes.forEach(emit)
        } catch (e) {
          log(`${name} poll failed`, e)
        }
      }, pollMs)
    }
    const stopPolling = () => { if (t.timer) { clearIntervalFn(t.timer); t.timer = null } }

    t.start = async () => {
      t.active = true
      const client = getClient()
      if (!client) return
      t.uid = await currentUserId(client)
      if (!t.uid || !t.active) return
      // Baseline cursor: only changes AFTER we started count.
      try { t.cursor = (await poll(client, t.uid, null, true)).cursor } catch { t.cursor = null }
      if (!t.active) return
      startPolling() // until Realtime confirms SUBSCRIBED
      if (typeof client.channel !== 'function') return
      try {
        const spec = channelSpec(t.uid)
        let ch = client.channel(`pasihai-${name}-${t.uid}`)
        for (const s of spec) ch = ch.on('postgres_changes', s.filter, (payload) => emit(s.map(payload)))
        t.channel = ch.subscribe((status) => {
          if (!t.active) return
          t.status = status
          if (status === 'SUBSCRIBED') stopPolling()
          else startPolling() // CHANNEL_ERROR / TIMED_OUT / CLOSED → fall back
        })
      } catch (e) {
        log(`${name} realtime unavailable`, e)
        t.status = 'UNAVAILABLE'
      }
    }

    t.stop = () => {
      t.active = false
      stopPolling()
      const client = getClient()
      if (t.channel && client && typeof client.removeChannel === 'function') {
        try { client.removeChannel(t.channel) } catch {}
      }
      t.channel = null
      t.status = 'idle'
      t.starting = null
    }

    return t
  }

  function subscribe(name, spec, listener) {
    let t = topics.get(name)
    if (!t) { t = makeTopic(name, spec); topics.set(name, t) }
    t.listeners.add(listener)
    if (!t.starting) t.starting = t.start()
    return () => {
      t.listeners.delete(listener)
      if (!t.listeners.size) { t.stop(); topics.delete(name) }
    }
  }

  const chatSpec = {
    pollMs: chatPollMs,
    channelSpec: () => [
      { filter: { event: 'INSERT', schema: 'public', table: 'chat_messages' }, map: (p) => p?.new?.conversation_id || null },
      { filter: { event: 'UPDATE', schema: 'public', table: 'chat_messages' }, map: (p) => p?.new?.conversation_id || null },
      // message_reactions is not present on the hosted schema yet (migration 062 absent).
      // Keep it out of this channel so a missing binding cannot block chat message Realtime.
    ],
    // RLS limits chat_messages to conversations the user takes part in.
    async poll(client, uid, cursor, baseline) {
      let q = client.from('chat_messages').select('conversation_id, created_at').order('created_at', { ascending: false }).limit(50)
      if (cursor) q = q.gt('created_at', cursor)
      const { data, error } = await q
      if (error) throw error
      const rows = data || []
      const next = rows.length ? rows[0].created_at : cursor
      if (baseline) return { changes: [], cursor: next }
      const convs = [...new Set(rows.filter((r) => r.conversation_id).map((r) => r.conversation_id))]
      return { changes: convs, cursor: next }
    },
  }

  const notificationSpec = {
    pollMs: notificationPollMs,
    channelSpec: (uid) => [
      { filter: { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` }, map: () => undefined },
    ],
    async poll(client, uid, cursor, baseline) {
      let q = client.from('notifications').select('id, created_at').eq('user_id', uid).order('created_at', { ascending: false }).limit(1)
      const { data, error } = await q
      if (error) throw error
      const latest = data?.[0]?.created_at || null
      const changed = !baseline && latest !== null && latest !== cursor
      return { changes: changed ? [undefined] : [], cursor: latest ?? cursor }
    },
  }

  return {
    subscribeChat: (listener) => subscribe('chat', chatSpec, listener),
    subscribeNotifications: (listener) => subscribe('notifications', notificationSpec, listener),
    /** For diagnostics/tests: 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'UNAVAILABLE' | 'idle' */
    status: (name) => topics.get(name)?.status || 'idle',
    isPolling: (name) => !!topics.get(name)?.timer,
    stopAll: () => { for (const t of topics.values()) t.stop(); topics.clear() },
  }
}

let shared = null
/** App-wide instance bound to the real Supabase client (live mode only). */
export async function getLiveUpdates() {
  if (shared) return shared
  const mod = await import('./supabaseClient.js')
  shared = createLiveUpdates({ getClient: () => mod.getSupabaseClient() })
  return shared
}
