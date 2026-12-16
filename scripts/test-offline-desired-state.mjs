import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import { createServer } from 'vite'

Object.assign(process.env, {
  VITE_SUPABASE_MODE: 'live',
  VITE_SUPABASE_URL: 'https://offline-desired-state.test.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_offline_desired_state_test',
})
let online = false
let currentUserId = 'account-a'
if (!globalThis.navigator) Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true, value: {} })
Object.defineProperty(globalThis.navigator, 'onLine', { configurable: true, get: () => online })
if (typeof globalThis.WebSocket === 'undefined') globalThis.WebSocket = class { static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3; close() {} }

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, ws: false },
  appType: 'custom',
})
let localDb

try {
  const { getSupabaseClient } = await vite.ssrLoadModule('/src/lib/supabaseClient.js')
  const client = getSupabaseClient()
  client.auth.getSession = async () => ({ data: { session: { user: { id: currentUserId } } }, error: null })
  client.auth.getUser = async () => ({ data: { user: { id: currentUserId } }, error: null })

  let tableCalls = 0
  client.from = () => { tableCalls++; throw new Error('Offline enqueue must not call PostgREST.') }
  client.rpc = () => { tableCalls++; throw new Error('Offline enqueue must not call RPC.') }

  const { offlineActions } = await vite.ssrLoadModule('/src/utils/offlineActions.js')
  const { outboxManager, STATUS } = await vite.ssrLoadModule('/src/utils/outboxManager.js')
  localDb = (await vite.ssrLoadModule('/src/utils/localDatabase.js')).localDb
  const { supabaseContentRepository } = await vite.ssrLoadModule('/src/data/repositories/supabaseContentRepository.js')
  const { supabaseIdentityRepository } = await vite.ssrLoadModule('/src/data/repositories/supabaseIdentityRepository.js')

  const [like, saved, follow, profile] = await Promise.all([
    supabaseContentRepository.toggleLike('post-a', { desired: true }),
    supabaseContentRepository.toggleSaved({ id: 'post-b', text: 'cached item' }, { desired: true }),
    supabaseIdentityRepository.toggleFollow('user-b', true),
    supabaseIdentityRepository.updateProfile({ displayName: 'Amani Offline', bio: 'Queued profile patch' }),
  ])
  assert.equal(like.queued, true)
  assert.equal(saved.queued, true)
  assert.equal(follow.queued, true)
  assert.equal(profile.queued, true)
  assert.equal(tableCalls, 0, 'offline actions must not issue REST/RPC reads before queuing')

  let queued = await outboxManager.getQueue({ ownerId: 'account-a' })
  assert.deepEqual(new Set(queued.map((entry) => entry.type)), new Set(['setLike', 'setSaved', 'toggleFollow', 'updateProfile']))
  assert.ok(queued.every((entry) => entry.status === STATUS.PENDING && entry.ownerId === 'account-a'))
  assert.equal(queued.find((entry) => entry.type === 'setLike').payload.liked, true)
  assert.equal(queued.find((entry) => entry.type === 'setSaved').payload.saved, true)
  assert.equal(queued.find((entry) => entry.type === 'toggleFollow').payload.on, true)

  localDb.close()
  await localDb.open()
  queued = await outboxManager.getQueue({ ownerId: 'account-a' })
  assert.equal(queued.length, 4, 'desired-state actions survive IndexedDB close/reopen')

  const state = { reactions: new Map(), bookmarks: new Map(), follows: new Map(), profiles: new Map() }
  const filterKey = (table, filters) => table === 'reactions'
    ? `${filters.user_id}:${filters.post_id}`
    : table === 'bookmarks'
      ? `${filters.user_id}:${filters.ref_type}:${filters.ref_id}`
      : table === 'follows'
        ? `${filters.follower_id}:${filters.followee_id}`
        : filters.user_id

  client.rpc = async (name) => {
    if (name === 'private_channel_can_interact_post') return { data: { code: 'not_private' }, error: null }
    throw new Error(`Unexpected RPC ${name}`)
  }
  client.from = (table) => {
    let operation = 'select'
    let payload = null
    let filters = {}
    const builder = {
      select() { return this },
      eq(column, value) { filters[column] = value; return this },
      insert(row) { operation = 'insert'; payload = row; return this },
      delete() { operation = 'delete'; return this },
      update(row) { operation = 'update'; payload = row; return this },
      async maybeSingle() { return execute(true) },
      async single() { return execute(false) },
      then(resolve, reject) { return execute(true).then(resolve, reject) },
    }
    async function execute() {
      const key = filterKey(table, filters)
      const bucket = state[table]
      if (!bucket) throw new Error(`Unexpected table ${table}`)
      if (operation === 'select') return { data: bucket.get(key) || null, error: null }
      if (operation === 'insert') {
        const insertKey = filterKey(table, { ...filters, ...payload })
        if (bucket.has(insertKey)) return { data: null, error: { code: '23505', message: 'duplicate' } }
        const row = table === 'bookmarks' ? { id: `bookmark-${bucket.size + 1}`, ...payload }
          : table === 'follows' ? { status: 'accepted', ...payload }
            : { ...payload }
        bucket.set(insertKey, row)
        return { data: row, error: null }
      }
      if (operation === 'delete') {
        bucket.delete(key)
        return { data: null, error: null }
      }
      if (operation === 'update') {
        const row = { user_id: filters.user_id, username: 'amani', created_at: new Date().toISOString(), ...payload }
        bucket.set(key, row)
        return { data: row, error: null }
      }
      throw new Error(`Unexpected operation ${operation}`)
    }
    return builder
  }

  online = true
  const { syncEngine } = await vite.ssrLoadModule('/src/utils/syncEngine.js')
  currentUserId = 'account-b'
  const otherAccount = await syncEngine.processQueue()
  assert.equal(otherAccount.processed, 0, 'another account must not replay account A actions')
  assert.equal((await outboxManager.getQueue({ ownerId: 'account-a' })).length, 4)

  currentUserId = 'account-a'
  const replay = await syncEngine.processQueue()
  if (replay.failed) console.log((await outboxManager.getQueue({ ownerId: 'account-a' })).map((entry) => ({ type: entry.type, error: entry.lastError })))
  assert.equal(replay.processed, 4)
  assert.equal(replay.succeeded, 4)
  assert.equal(replay.failed, 0)
  assert.equal((await outboxManager.getQueue({ ownerId: 'account-a' })).length, 0)
  assert.ok(state.reactions.has('account-a:post-a'))
  assert.ok(state.bookmarks.has('account-a:post:post-b'))
  assert.ok(state.follows.has('account-a:user-b'))
  assert.equal(state.profiles.get('account-a').display_name, 'Amani Offline')
  console.log('Offline desired-state outbox passed: no offline requests, account isolation, IndexedDB reopen, and four successful replay handlers against an in-process double.')
} finally {
  localDb?.close?.()
  await vite.close()
}
