// Exercises the real repository/outbox/local DB modules with an in-process
// Supabase transport double. This is not a hosted Supabase test.
import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import { createServer } from 'vite'

Object.assign(process.env, {
  VITE_SUPABASE_MODE: 'live',
  VITE_SUPABASE_URL: 'https://outbox-test.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_outbox_test',
})
let online = false
if (!globalThis.navigator) Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true, value: {} })
Object.defineProperty(globalThis.navigator, 'onLine', { configurable: true, get: () => online })
if (typeof globalThis.WebSocket === 'undefined') globalThis.WebSocket = class { static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3; close() {} }
const vite = await createServer({
  configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, ws: false }, appType: 'custom',
})
const { getSupabaseClient } = await vite.ssrLoadModule('/src/lib/supabaseClient.js')
const { supabaseContentRepository } = await vite.ssrLoadModule('/src/data/repositories/supabaseContentRepository.js')
const { localDb, outbox } = await vite.ssrLoadModule('/src/utils/localDatabase.js')
const { outboxManager, STATUS } = await vite.ssrLoadModule('/src/utils/outboxManager.js')
const { syncEngine } = await vite.ssrLoadModule('/src/utils/syncEngine.js')

const client = getSupabaseClient()
assert.ok(client, 'live config should initialize an SDK client')
let active = 'account-a'
client.auth.getSession = async () => ({ data: { session: { user: { id: active } } } })
client.auth.getUser = async () => ({ data: { user: { id: active } } })
const serverPosts = new Map()
let writes = 0
let loseResponse = true
client.from = (table) => {
  assert.equal(table, 'posts')
  let insert, key, author
  const builder = {
    insert(row) { insert = row; return this },
    select() { return this },
    eq(column, value) {
      if (column === 'idempotency_key') key = value
      if (column === 'author_id') author = value
      return this
    },
    async single() {
      if (!insert) {
        const row = serverPosts.get(key)
        return { data: row?.author_id === author ? row : null }
      }
      writes++
      if (serverPosts.has(insert.idempotency_key)) return { error: { code: '23505', message: 'duplicate' } }
      const row = { ...insert, id: 'server-post', created_at: new Date().toISOString() }
      serverPosts.set(insert.idempotency_key, row)
      if (loseResponse) return { error: { message: 'Failed to fetch' } }
      return { data: row }
    },
  }
  return builder
}

try {
  const { supabaseIdentityRepository } = await vite.ssrLoadModule('/src/data/repositories/supabaseIdentityRepository.js')
  const { supabaseSpacesRepository } = await vite.ssrLoadModule('/src/data/repositories/supabaseSpacesRepository.js')
  const from = client.from
  client.from = () => assert.fail('signed-in repository must not issue anonymous REST requests')
  client.auth.getSession = async () => ({ data: { session: null } })
  client.auth.getUser = async () => ({ data: { user: null } })
  await assert.rejects(supabaseContentRepository.listFeed(), { code: 'AUTH_ERROR' })
  await assert.rejects(supabaseIdentityRepository.getUser('account-a'), { code: 'AUTH_ERROR' })
  await assert.rejects(supabaseSpacesRepository.listSpaces(), { code: 'AUTH_ERROR' })
  client.from = from
  client.auth.getSession = async () => ({ data: { session: { user: { id: active } } } })
  client.auth.getUser = async () => ({ data: { user: { id: active } } })
  console.log('PASS: signed-out feed, profile and Spaces do not call REST')

  await assert.rejects(supabaseContentRepository.addPost({ text: 'scheduled', status: 'scheduled' }))
  await assert.rejects(supabaseContentRepository.addPost({ text: 'channel', spaceId: 'test' }))
  const local = await supabaseContentRepository.addPost({ kind: 'text', text: 'offline post', visibility: 'private' })
  assert.equal(local.queued, true)
  assert.equal(writes, 0)
  localDb.close()
  await localDb.open()
  const [action] = await outboxManager.getQueue({ ownerId: 'account-a' })
  assert.equal(action.payload.draft.text, 'offline post')
  assert.equal(action.payload.draft.visibility, 'private')
  assert.equal(action.status, STATUS.PENDING)

  online = true
  syncEngine.start()
  syncEngine.stop()
  // start() is asynchronous; let its first pass finish before changing identity.
  while ((await syncEngine.getStatus()).isProcessing) await new Promise((r) => setImmediate(r))
  const failed = await outboxManager.getAction(action.id)
  assert.equal(failed.status, STATUS.FAILED)
  assert.equal(failed.serverAcknowledged, false)
  assert.equal(serverPosts.size, 1, 'test server committed before losing response')

  active = 'account-b'
  assert.equal((await syncEngine.processQueue()).processed, 0)
  await assert.rejects(syncEngine.retryAction(action.id))
  assert.equal(writes, 1, 'no replay under the wrong account')

  active = 'account-a'
  loseResponse = false
  // Backdate the transient failure to exercise the automatic retry path.
  await outbox.put({ ...failed, updatedAt: '2020-01-01T00:00:00.000Z' })
  assert.deepEqual(await syncEngine.processQueue(), { processed: 1, succeeded: 1, failed: 0 })
  assert.equal(serverPosts.size, 1, 'replay must not create a second server row')
  assert.equal(await outboxManager.getAction(action.id), null)

  const unsupported = await outboxManager.enqueue({ type: 'unsupported', payload: {} })
  assert.equal((await syncEngine.processQueue()).failed, 1)
  const terminal = await outboxManager.getAction(unsupported.id)
  assert.equal(terminal.retryable, false)
  assert.equal(outboxManager.shouldRetry(terminal), false)
  console.log('PASS: offline post survives IndexedDB reopen; owner-scoped retry, lost reply deduplication, server acknowledgement, permanent failure retention')
} finally {
  syncEngine.stop()
  await localDb.destroy()
  await vite.close()
}
