#!/usr/bin/env node
// Read-only, authenticated smoke test for two already-existing Supabase accounts.
// No signup, inserts, updates, deletes, Storage uploads, or key/session logging.
import { createClient } from '@supabase/supabase-js'

const names = [
  'PASIHAI_LIVE_TEST_URL',
  'PASIHAI_LIVE_TEST_PUBLISHABLE_KEY',
  'PASIHAI_TEST_ACCOUNT_A_EMAIL',
  'PASIHAI_TEST_ACCOUNT_A_PASSWORD',
  'PASIHAI_TEST_ACCOUNT_B_EMAIL',
  'PASIHAI_TEST_ACCOUNT_B_PASSWORD',
]
const missing = names.filter((name) => !process.env[name])
if (missing.length) {
  console.log(`BLOCKED: set test variables in a secure local environment (${missing.join(', ')}).`)
  process.exit(2)
}
if (typeof WebSocket === 'undefined') {
  console.log('BLOCKED: this Node runtime has no WebSocket global; on Node 20 run with --experimental-websocket.')
  process.exit(2)
}

const url = process.env.PASIHAI_LIVE_TEST_URL.trim()
const key = process.env.PASIHAI_LIVE_TEST_PUBLISHABLE_KEY.trim()
let parsedUrl
try { parsedUrl = new URL(url) } catch {
  console.log('FAIL: PASIHAI_LIVE_TEST_URL is not a valid URL.')
  process.exit(1)
}
if (parsedUrl.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(parsedUrl.hostname)) {
  console.log('FAIL: live test URL must use HTTPS (HTTP is allowed only for loopback).')
  process.exit(1)
}
if (!key.startsWith('sb_publishable_')) {
  console.log('FAIL: test key must use the sb_publishable_ prefix.')
  process.exit(1)
}

let failures = 0
const pass = (label) => console.log(`PASS: ${label}`)
const fail = (label, code = 'unavailable') => { failures++; console.log(`FAIL: ${label} (code=${String(code).replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 48) || 'unavailable'})`) }

async function verifyAccount(label, email, password) {
  // A separate non-persistent client per identity prevents accidental session reuse.
  const client = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  })
  const { data, error } = await client.auth.signInWithPassword({ email, password })
  if (error || !data?.user?.id || !data?.session?.access_token) {
    fail(`${label} authenticated sign-in`, error?.code)
    return null
  }
  pass(`${label} authenticated sign-in`)

  const { data: verified, error: verifyError } = await client.auth.getUser(data.session.access_token)
  if (verifyError || verified?.user?.id !== data.user.id) {
    fail(`${label} access-token verification`, verifyError?.code)
    return null
  }
  pass(`${label} access-token verification`)

  // Direct user-JWT reads exercise PostgREST and the account's actual RLS path.
  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('user_id')
    .eq('user_id', data.user.id)
    .maybeSingle()
  if (profileError || profile?.user_id !== data.user.id) {
    fail(`${label} own-profile read under RLS`, profileError?.code)
    return null
  }
  pass(`${label} own-profile read under RLS`)

  const { error: notificationError } = await client
    .from('notifications')
    .select('id')
    .eq('user_id', data.user.id)
    .limit(1)
  if (notificationError) {
    fail(`${label} own-notification query under RLS`, notificationError.code)
    return null
  }
  pass(`${label} own-notification query under RLS`)

  const { data: ownPosts, error: postsError } = await client
    .from('posts')
    .select('id')
    .eq('author_id', data.user.id)
    .limit(10)
  if (postsError) fail(`${label} own-post query under RLS`, postsError.code)
  else pass(`${label} own-post query under RLS (${(ownPosts || []).length} visible)`)

  const { data: memberships, error: membershipError } = await client
    .from('chat_participants')
    .select('conversation_id, role, status, permissions')
    .eq('user_id', data.user.id)
    .limit(50)
  if (membershipError) {
    fail(`${label} own conversation/group permission rows under RLS`, membershipError.code)
    return null
  }
  const conversationIds = [...new Set((memberships || []).map((row) => row.conversation_id).filter(Boolean))]
  pass(`${label} own conversation/group permission rows under RLS (${conversationIds.length} memberships)`)

  let groupConversationIds = []
  let messageConversationIds = []
  if (conversationIds.length) {
    const { data: conversations, error: conversationsError } = await client
      .from('chat_conversations')
      .select('id, type')
      .in('id', conversationIds)
      .limit(50)
    if (conversationsError) fail(`${label} authorized conversation/group listing under RLS`, conversationsError.code)
    else {
      groupConversationIds = (conversations || []).filter((row) => row.type === 'group').map((row) => row.id)
      pass(`${label} authorized conversation/group listing under RLS (${(conversations || []).length} visible; ${groupConversationIds.length} group)`)
    }
    const { data: messages, error: messagesError } = await client
      .from('chat_messages')
      .select('id, conversation_id')
      .in('conversation_id', conversationIds)
      .limit(25)
    if (messagesError) fail(`${label} member-message query under RLS`, messagesError.code)
    else {
      messageConversationIds = [...new Set((messages || []).map((row) => row.conversation_id))]
      pass(`${label} member-message query under RLS (${(messages || []).length} visible; content not retrieved)`)
    }
  } else {
    pass(`${label} has no existing chat memberships to inspect (read-only check)`)
  }

  return { userId: data.user.id, client, conversationIds, groupConversationIds, messageConversationIds }
}

try {
  const a = await verifyAccount('account A', process.env.PASIHAI_TEST_ACCOUNT_A_EMAIL, process.env.PASIHAI_TEST_ACCOUNT_A_PASSWORD)
  const b = await verifyAccount('account B', process.env.PASIHAI_TEST_ACCOUNT_B_EMAIL, process.env.PASIHAI_TEST_ACCOUNT_B_PASSWORD)
  if (a && b) {
    if (a.userId !== b.userId) {
      pass('accounts resolve to distinct user identities')
      for (const [owner, other] of [[a, b], [b, a]]) {
        const { data: rows, error } = await owner.client
          .from('notifications')
          .select('id')
          .eq('user_id', other.userId)
          .limit(1)
        if (error) fail('cannot read the other account’s notifications', error.code)
        else if ((rows || []).length) fail('other account’s notifications are hidden by RLS', 'cross_account_row_visible')
        else pass('other account’s notifications are hidden by RLS')

        const ownOnlyWithMessage = owner.messageConversationIds.find((id) => !other.conversationIds.includes(id))
        if (!ownOnlyWithMessage) {
          console.log('SKIP: no existing nonshared conversation with a message for cross-account chat RLS check')
          continue
        }
        const { data: messages, error: messageError } = await other.client
          .from('chat_messages')
          .select('id')
          .eq('conversation_id', ownOnlyWithMessage)
          .limit(1)
        if (messageError) fail('nonmember chat-message query under RLS', messageError.code)
        else if ((messages || []).length) fail('nonmember cannot read a private conversation message', 'cross_account_message_visible')
        else pass('nonmember cannot read a private conversation message')
      }

      const privatePostId = process.env.PASIHAI_LIVE_PRIVATE_POST_ID
      if (privatePostId) {
        const { data: ownPost, error: ownPostError } = await a.client
          .from('posts').select('id').eq('id', privatePostId).eq('author_id', a.userId).maybeSingle()
        const { data: otherPost, error: otherPostError } = await b.client
          .from('posts').select('id').eq('id', privatePostId).maybeSingle()
        if (ownPostError) fail('account A reads designated own private-post fixture', ownPostError.code)
        else if (!ownPost?.id) fail('designated private-post fixture belongs to account A', 'fixture_not_owned')
        else pass('account A reads designated own private-post fixture')
        if (otherPostError) fail('account B private-post denial query', otherPostError.code)
        else if (otherPost?.id) fail('account B is denied the private-post fixture by RLS', 'private_post_visible')
        else pass('account B cannot read account A private-post fixture')
      } else console.log('SKIP: set PASIHAI_LIVE_PRIVATE_POST_ID to an existing authorized account-A private post to check cross-account post privacy')
    } else fail('accounts resolve to distinct user identities', 'same_identity')
  }
} catch (error) {
  // Never print raw provider errors, URLs, credentials, access tokens, or user IDs.
  fail('unexpected request/runtime failure', error?.code || error?.name)
}

console.log(`SUMMARY: ${failures ? 'FAIL' : 'PASS'} (${failures} failed checks)`)
process.exitCode = failures ? 1 : 0
