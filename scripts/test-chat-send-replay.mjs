// Local integration for the live chat repository. The PostgREST transport
// double never contacts Supabase; it tests error classification and replay.
import assert from 'node:assert/strict'
import { createServer } from 'vite'

Object.assign(process.env, {
  VITE_SUPABASE_MODE: 'live',
  VITE_SUPABASE_URL: 'https://chat-test.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_chat_test',
})
if (typeof globalThis.WebSocket === 'undefined') globalThis.WebSocket = class { static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3; close() {} }
const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, ws: false }, appType: 'custom' })
try {
  const { getSupabaseClient } = await vite.ssrLoadModule('/src/lib/supabaseClient.js')
  const { supabaseChatRepository: repo } = await vite.ssrLoadModule('/src/data/repositories/supabaseChatRepository.js')
  const client = getSupabaseClient()
  client.auth.getUser = async () => ({ data: { user: { id: 'sender' } } })
  let membershipError = { message: 'fetch failed' }
  let stored
  client.from = (table) => {
    let input
    const filters = new Map()
    return {
      select() { return this },
      insert(row) { input = row; return this },
      eq(key, value) { filters.set(key, value); return this },
      async maybeSingle() {
        if (table === 'chat_participants') return membershipError ? { error: membershipError } : { data: { user_id: 'sender' } }
        return { data: stored && [...filters].every(([key, value]) => stored[key] === value) ? stored : null }
      },
      async single() {
        assert.equal(table, 'chat_messages')
        assert.ok(input)
        if (stored) return { error: { code: '23505', message: 'duplicate key' } }
        stored = { ...input, id: 'confirmed-id', created_at: '2026-12-08T00:00:00Z' }
        return { error: { message: 'Failed to fetch' } }
      },
    }
  }
  const payload = { text: 'message', replyToId: 'reply', clientId: 'attempt', expectedUserId: 'sender' }
  await assert.rejects(repo.sendMessage('conversation', payload), { code: 'NETWORK_ERROR' })
  assert.equal(stored, undefined, 'A failed membership check must not insert anything.')
  membershipError = null
  await assert.rejects(repo.sendMessage('conversation', payload), { code: 'NETWORK_ERROR' })
  const confirmed = await repo.sendMessage('conversation', payload)
  assert.equal(confirmed.id, stored.id)
  assert.equal(confirmed.deduplicated, true)
  await assert.rejects(repo.sendMessage('conversation', { ...payload, text: 'other text' }), { code: 'VALIDATION_ERROR' })
  await assert.rejects(repo.sendMessage('conversation', { ...payload, replyToId: 'other reply' }), { code: 'VALIDATION_ERROR' })
  await assert.rejects(repo.sendMessage('other conversation', payload), { code: 'VALIDATION_ERROR' })
  console.log('PASS: chat network failures remain retryable; lost-response replay accepts only the same conversation and message.')
} finally {
  await vite.close()
}
