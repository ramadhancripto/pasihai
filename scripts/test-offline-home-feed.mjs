// Verifies the real Home snapshot/IndexedDB path with a controlled live loader.
// No hosted database calls; this is not a two-account Supabase test.
import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import { createServer } from 'vite'

Object.assign(process.env, {
  VITE_SUPABASE_MODE: 'live',
  VITE_SUPABASE_URL: 'https://feed-test.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_feed_test',
})
let online = true
if (!globalThis.navigator) Object.defineProperty(globalThis, 'navigator', { configurable: true, writable: true, value: {} })
Object.defineProperty(globalThis.navigator, 'onLine', { configurable: true, get: () => online })
if (typeof globalThis.WebSocket === 'undefined') globalThis.WebSocket = class { static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3; close() {} }
const vite = await createServer({
  configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, ws: false }, appType: 'custom',
})
try {
  const { getSupabaseClient } = await vite.ssrLoadModule('/src/lib/supabaseClient.js')
  const { localDb } = await vite.ssrLoadModule('/src/utils/localDatabase.js')
  const { NetworkError, RLSError } = await vite.ssrLoadModule('/src/utils/errors.js')
  const { feedService } = await vite.ssrLoadModule('/src/services/feedService.js')
  let owner = 'account-a'
  getSupabaseClient().auth.getSession = async () => ({ data: { session: owner ? { user: { id: owner } } : null } })
  let loads = 0
  feedService.loadHomeItems = async () => {
    loads++
    return {
      joined: [{ id: 'post-1', userId: 'author', text: 'Cached post', entity: { id: 'author', type: 'person' },
        kind: 'text', source: 'post', visibility: 'public', filters: ['posts'] }],
      followed: new Set(),
    }
  }

  const first = await feedService.getFeed()
  assert.equal(first.offline, false)
  assert.equal(first.items[0].text, 'Cached post')
  localDb.close()
  online = false
  const reopened = await feedService.getFeed({ filter: 'posts' })
  assert.equal(reopened.offline, true)
  assert.equal(reopened.items[0].id, 'post-1')
  assert.equal(loads, 1, 'offline reopen must not use the network loader')

  owner = 'account-b'
  await assert.rejects(feedService.getFeed(), NetworkError)
  owner = null
  await assert.rejects(feedService.getFeed(), { code: 'AUTH_ERROR' })
  owner = 'account-a'
  online = true
  feedService.loadHomeItems = async () => { throw new RLSError('Denied') }
  await assert.rejects(feedService.getFeed(), RLSError)
  feedService.loadHomeItems = async () => { throw new NetworkError('Lost connection') }
  assert.equal((await feedService.getFeed()).offline, true)
  feedService.loadHomeItems = async () => ({ joined: [], followed: new Set() })
  assert.deepEqual((await feedService.getFeed()).items, [])
  online = false
  assert.deepEqual((await feedService.getFeed()).items, [], 'successful empty refresh must replace the old snapshot')
  await localDb.destroy()
  console.log('PASS: offline Home restores an IndexedDB snapshot across reopen, isolates accounts, surfaces permission denial, and replaces stale snapshots on reconnect.')
} finally {
  await vite.close()
}
