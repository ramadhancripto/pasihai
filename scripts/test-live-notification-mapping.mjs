// Local regression for the live notification repository/service using an
// in-process PostgREST double. No hosted requests or account mutations.
import assert from 'node:assert/strict'
import { createServer } from 'vite'

Object.assign(process.env, {
  VITE_SUPABASE_MODE: 'live',
  VITE_SUPABASE_URL: 'https://notification-test.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_notification_test',
})
if (typeof globalThis.WebSocket === 'undefined') globalThis.WebSocket = class { static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3; close() {} }
const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, ws: false }, appType: 'custom' })
try {
  const { getSupabaseClient } = await vite.ssrLoadModule('/src/lib/supabaseClient.js')
  const { waitForSupabaseRepos } = await vite.ssrLoadModule('/src/data/repositories/index.js')
  await waitForSupabaseRepos()
  const { notificationService } = await vite.ssrLoadModule('/src/services/notificationService.js')
  const client = getSupabaseClient()
  client.auth.getSession = async () => ({ data: { session: { user: { id: 'me' } } } })
  const calls = []
  let denied = false
  client.from = (table) => {
    assert.equal(table, 'notifications', 'the embedded actor must not require a second query')
    const request = { filters: [] }
    calls.push(request)
    return {
      select(columns, options) { Object.assign(request, { columns, options }); return this },
      eq(...args) { request.filters.push(args); return this },
      is(...args) { request.filters.push(args); return this },
      order() { return this },
      limit(n) { request.limit = n; return this },
      then(resolve, reject) {
        const result = denied ? { error: { code: '42501', message: 'permission denied' } }
          : request.options?.head ? { count: 67 }
          : { data: [{ id: 'notice-id', type: 'follow', actor_id: 'actor-id', title: 'Started following',
              body: 'Follow notification', read_at: null, created_at: '2026-01-01T12:00:00Z',
              actor_profile: { user_id: 'actor-id', username: 'actor', display_name: 'Actor', entity_type: 'person' } }] }
        return Promise.resolve(result).then(resolve, reject)
      },
    }
  }

  const [notice] = await notificationService.list({ scope: 'mpya' })
  assert.equal(notice.text, 'Started following · Follow notification')
  assert.ok(notice.time)
  assert.equal(notice.user.id, 'actor-id')
  assert.deepEqual(calls[0].filters, [['user_id', 'me'], ['read_at', null]])
  assert.equal(calls[0].limit, 50)
  assert.equal(await notificationService.countUnread(), 67)
  assert.equal(calls[1].limit, undefined, 'unread count must not be capped by the list page')
  denied = true
  await assert.rejects(notificationService.countUnread(), { code: 'RLS_ERROR' })
  console.log('PASS: live notification mapping, server-side unread filtering, uncapped count, and visible permission errors.')
} finally {
  await vite.close()
}
