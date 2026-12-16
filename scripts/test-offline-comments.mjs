// Local integration of the real Comments repository, IndexedDB, and outbox.
// In-process transport double only; does not write to hosted Supabase.
import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import { createServer } from 'vite'

Object.assign(process.env, {
  VITE_SUPABASE_MODE: 'live',
  VITE_SUPABASE_URL: 'https://comments-test.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_comments_test',
})
let online = true
if (!globalThis.navigator) Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true, value: {} })
Object.defineProperty(globalThis.navigator, 'onLine', { configurable: true, get: () => online })
if (typeof globalThis.WebSocket === 'undefined') globalThis.WebSocket = class { static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3; close() {} }
const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, ws: false }, appType: 'custom' })
try {
  const { getSupabaseClient } = await vite.ssrLoadModule('/src/lib/supabaseClient.js')
  const { localDb, metadata, outbox } = await vite.ssrLoadModule('/src/utils/localDatabase.js')
  const { outboxManager, STATUS } = await vite.ssrLoadModule('/src/utils/outboxManager.js')
  const { syncEngine } = await vite.ssrLoadModule('/src/utils/syncEngine.js')
  const { supabaseContentRepository: repo } = await vite.ssrLoadModule('/src/data/repositories/supabaseContentRepository.js')
  const client = getSupabaseClient()
  let active = 'account-a'
  client.auth.getSession = async () => ({ data: { session: { user: { id: active } } } })
  client.rpc = async (rpc) => {
    assert.ok(online, 'Offline comment operation made an RPC call.')
    assert.match(rpc, /^private_channel_/)
    return { data: { code: 'not_private' } }
  }
  const rows = new Map()
  let loseReply = true
  client.from = (table) => {
    assert.ok(online)
    assert.equal(table, 'comments')
    const filters = new Map()
    let insert
    const results = () => [...rows.values()].filter((row) => [...filters].every(([key, value]) => row[key] === value))
    return {
      select() { return this },
      eq(key, value) { filters.set(key, value); return this },
      is() { return this },
      order() { return this },
      insert(row) { insert = row; return this },
      async single() {
        const key = insert.idempotency_key
        if (rows.has(key)) return { error: { code: '23505', message: 'duplicate' } }
        const row = { ...insert, id: 'server-comment', created_at: new Date().toISOString() }
        rows.set(key, row)
        if (loseReply) return { error: { message: 'Failed to fetch' } }
        return { data: row }
      },
      async maybeSingle() { return { data: results()[0] || null } },
      then(resolve, reject) { return Promise.resolve({ data: results() }).then(resolve, reject) },
    }
  }

  const postId = 'test-public-post'
  await metadata.put({ key: 'home-feed:account-a', value: { joined: [{ id: postId, source: 'post', visibility: 'public' }] } })
  assert.deepEqual(await repo.listComments(postId), [])
  online = false
  const pending = await repo.addComment(postId, 'Queued reply')
  assert.ok(pending.queued && pending.mine)
  assert.equal(rows.size, 0)
  await assert.rejects(repo.addComment(postId, 'Not an offline channel comment', { spaceId: 'channel' }), { code: 'NETWORK_ERROR' })
  await assert.rejects(repo.addComment('unseen-post', 'This post is not in a server snapshot'), { code: 'NETWORK_ERROR' })
  localDb.close()
  assert.equal((await repo.listComments(postId))[0]?.id, pending.id)
  active = 'account-b'
  await assert.rejects(repo.listComments(postId), { code: 'NETWORK_ERROR' })
  active = 'account-a'

  online = true
  syncEngine.start()
  syncEngine.stop()
  while ((await syncEngine.getStatus()).isProcessing) await new Promise((resolve) => setImmediate(resolve))
  assert.equal(rows.size, 1, 'Transport committed the first attempt before losing the reply.')
  const failed = await outboxManager.getAction(pending.clientKey)
  assert.equal(failed.status, STATUS.FAILED)
  assert.deepEqual((await repo.listComments(postId)).map((row) => row.id), ['server-comment'])
  loseReply = false
  await outbox.put({ ...failed, updatedAt: '2020-01-01T00:00:00.000Z' })
  assert.equal((await syncEngine.processQueue()).succeeded, 1)
  assert.equal(await outboxManager.getAction(pending.clientKey), null)
  assert.equal(rows.size, 1)
  await localDb.destroy()
  console.log('PASS: offline comment survives reopen, stays account-scoped, and retries a lost server reply without duplicates.')
} finally {
  await vite.close()
}
