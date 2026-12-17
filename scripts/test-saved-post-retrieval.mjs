// Local regression using the real live repository with a PostgREST double.
// Does not authenticate against or write to hosted Supabase.
import assert from 'node:assert/strict'
import { createServer } from 'vite'

Object.assign(process.env, {
  VITE_SUPABASE_MODE: 'live',
  VITE_SUPABASE_URL: 'https://bookmarks-test.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_bookmark_test',
})
if (typeof globalThis.WebSocket === 'undefined') globalThis.WebSocket = class { static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3; close() {} }
const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, ws: false }, appType: 'custom' })
try {
  const { getSupabaseClient } = await vite.ssrLoadModule('/src/lib/supabaseClient.js')
  const { supabaseContentRepository } = await vite.ssrLoadModule('/src/data/repositories/supabaseContentRepository.js')
  const client = getSupabaseClient()
  client.auth.getSession = async () => ({ data: { session: { user: { id: 'reader' } } } })
  const stamp = '2026-01-01T00:00:00Z'
  const requests = []
  let deny = false
  client.from = (table) => {
    const request = { table, filters: [] }
    requests.push(request)
    return {
      select() { return this },
      eq(key, value) { request.filters.push([key, value]); return this },
      in(key, value) { request.filters.push([key, value]); return this },
      is(key, value) { request.filters.push([key, value]); return this },
      order() { return this },
      then(resolve, reject) {
        const result = deny ? { error: { code: '42501', message: 'permission denied' } }
          : table === 'bookmarks' ? { data: [{ ref_id: 'hidden', created_at: stamp }, { ref_id: 'visible', created_at: stamp }] }
          : { data: [{ id: 'visible', author_id: 'author-id', kind: 'text', text: 'Real saved text', created_at: stamp,
              author: { user_id: 'author-id', display_name: 'Author' } }] }
        return Promise.resolve(result).then(resolve, reject)
      },
    }
  }
  const ids = await supabaseContentRepository.listSaved({ details: false })
  assert.equal(requests.length, 1)
  assert.deepEqual(ids.map((row) => row.id), ['hidden', 'visible'])
  assert.deepEqual(requests[0].filters, [['user_id', 'reader'], ['ref_type', 'post']])
  const saved = await supabaseContentRepository.listSaved()
  assert.deepEqual(saved.map(({ id, text, author }) => [id, text, author?.id, author?.name]), [
    ['visible', 'Real saved text', 'author-id', 'Author'],
  ])
  assert.deepEqual(requests.at(-1).filters, [['id', ['hidden', 'visible']], ['deleted_at', null]])
  deny = true
  await assert.rejects(supabaseContentRepository.listSaved(), { code: 'RLS_ERROR' })
  console.log('PASS: saved posts return real mapped text and author, omit inaccessible posts, and surface permission errors.')
} finally {
  await vite.close()
}
