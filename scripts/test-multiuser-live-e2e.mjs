#!/usr/bin/env node
// =============================================================================
// PasiHai — Two-Account Live Multi-User Verification Harness (Staging / Opt-In)
//
// Uses ONLY the public Supabase URL, public publishable/anon key (strictly
// rejects sb_secret_ and service_role JWTs), and two independent pre-existing
// authenticated test accounts. NEVER logs secrets, tokens, passwords, or URLs.
//
// SAFETY:
//   - Exits 2 (BLOCKED) when required env vars are missing.
//   - Requires PASIHAI_ALLOW_LIVE_MUTATIONS=1 to execute write/cleanup checks
//     (posts, comments, likes, follows, direct chat, Realtime, Business RPCs).
//   - Cleans up every row it creates in a best-effort finally block (reverse FK).
//   - Never run against production without explicit owner authorization.
// =============================================================================
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'

const url = (process.env.PASIHAI_LIVE_TEST_URL || process.env.VITE_SUPABASE_URL || '').trim()
const key = (process.env.PASIHAI_LIVE_TEST_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim()
const emailA = (process.env.PASIHAI_TEST_ACCOUNT_A_EMAIL || '').trim()
const passA = process.env.PASIHAI_TEST_ACCOUNT_A_PASSWORD || ''
const emailB = (process.env.PASIHAI_TEST_ACCOUNT_B_EMAIL || '').trim()
const passB = process.env.PASIHAI_TEST_ACCOUNT_B_PASSWORD || ''

const missing = []
if (!url) missing.push('VITE_SUPABASE_URL|PASIHAI_LIVE_TEST_URL')
if (!key) missing.push('VITE_SUPABASE_PUBLISHABLE_KEY|PASIHAI_LIVE_TEST_PUBLISHABLE_KEY')
if (!emailA) missing.push('PASIHAI_TEST_ACCOUNT_A_EMAIL')
if (!passA) missing.push('PASIHAI_TEST_ACCOUNT_A_PASSWORD')
if (!emailB) missing.push('PASIHAI_TEST_ACCOUNT_B_EMAIL')
if (!passB) missing.push('PASIHAI_TEST_ACCOUNT_B_PASSWORD')

if (missing.length) {
  console.log(`BLOCKED: missing live test environment variables (${missing.join(', ')}).`)
  process.exit(2)
}
if (process.env.PASIHAI_ALLOW_LIVE_MUTATIONS !== '1') {
  console.log('BLOCKED: set PASIHAI_ALLOW_LIVE_MUTATIONS=1 (staging or explicitly authorized target) to run mutating two-account E2E checks.')
  process.exit(2)
}
if (typeof WebSocket === 'undefined') {
  console.log('BLOCKED: Node WebSocket global unavailable; run on Node 22+ or with --experimental-websocket.')
  process.exit(2)
}

let parsed
try { parsed = new URL(url) } catch {
  console.log('FAIL: Supabase URL is malformed.')
  process.exit(1)
}
if (parsed.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(parsed.hostname)) {
  console.log('FAIL: Supabase URL must use https:// (http:// permitted only for loopback).')
  process.exit(1)
}
if (key.startsWith('sb_secret_')) {
  console.log('FAIL: refusing sb_secret_ key — only publishable/anon keys are permitted.')
  process.exit(1)
}
if (key.split('.').length === 3) {
  try {
    const payload = JSON.parse(Buffer.from(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'))
    if (payload.role && payload.role !== 'anon') {
      console.log('FAIL: refusing privileged JWT (only anon/publishable keys are permitted).')
      process.exit(1)
    }
  } catch {
    // Non-JSON payload handled by Supabase auth rejection
  }
}

let passed = 0
let failed = 0
const safeCode = (c) => String(c || 'unknown').replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 48) || 'unknown'
const pass = (label) => { passed++; console.log(`PASS: ${label}`) }
const fail = (label, code) => { failed++; console.log(`FAIL: ${label} (code=${safeCode(code)})`) }
const newClient = () => createClient(url, key, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
})

const tag = `e2e-${randomUUID().slice(0, 8)}`
const cleanup = []

async function signIn(label, email, password) {
  const client = newClient()
  const { data, error } = await client.auth.signInWithPassword({ email, password })
  if (error || !data?.user?.id || !data?.session?.access_token) {
    fail(`${label} sign-in`, error?.code)
    return null
  }
  const { data: verified, error: vErr } = await client.auth.getUser(data.session.access_token)
  if (vErr || verified?.user?.id !== data.user.id) {
    fail(`${label} JWT verification`, vErr?.code)
    return null
  }
  pass(`${label} sign-in & JWT verification`)
  return { client, userId: data.user.id }
}

let a = null
let b = null
let rtChannel = null

try {
  // 1. Auth & distinct identities
  a = await signIn('Account A', emailA, passA)
  b = await signIn('Account B', emailB, passB)
  if (!a || !b) process.exit(1)
  if (a.userId === b.userId) {
    fail('Accounts A and B are distinct users', 'same_identity')
    process.exit(1)
  }
  pass('Accounts A and B are distinct users')

  // 2. Posts, comments, reactions, follow, cross-account visibility & private post RLS
  const { data: pubPost, error: pubErr } = await a.client
    .from('posts')
    .insert({ author_id: a.userId, kind: 'text', text: `PasiHai live E2E public ${tag}`, visibility: 'public' })
    .select('id')
    .single()
  if (pubErr || !pubPost?.id) {
    fail('Account A creates public post', pubErr?.code)
  } else {
    cleanup.push(async () => { await a.client.from('posts').delete().eq('id', pubPost.id) })
    pass('Account A creates public post')

    const { data: bSeen, error: bSeenErr } = await b.client.from('posts').select('id').eq('id', pubPost.id).maybeSingle()
    if (bSeenErr || bSeen?.id !== pubPost.id) fail('Account B reads Account A public post', bSeenErr?.code || 'missing')
    else pass('Account B reads Account A public post')

    const { data: cmt, error: cmtErr } = await b.client
      .from('comments')
      .insert({ post_id: pubPost.id, author_id: b.userId, text: `Comment ${tag}` })
      .select('id')
      .single()
    if (cmtErr || !cmt?.id) fail('Account B comments on Account A post', cmtErr?.code)
    else {
      cleanup.push(async () => { await b.client.from('comments').delete().eq('id', cmt.id) })
      pass('Account B comments on Account A post')
    }

    const { error: reactErr } = await b.client.from('reactions').insert({ post_id: pubPost.id, user_id: b.userId, emoji: 'like' })
    if (reactErr) fail('Account B reacts to Account A post', reactErr.code)
    else {
      cleanup.push(async () => { await b.client.from('reactions').delete().eq('post_id', pubPost.id).eq('user_id', b.userId) })
      pass('Account B reacts to Account A post')
    }

    // Account B must not update/delete Account A's post
    const { data: hijack } = await b.client.from('posts').update({ text: 'tampered' }).eq('id', pubPost.id).select('id')
    if ((hijack || []).length > 0) fail('RLS blocks Account B editing Account A post', 'rls_bypass')
    else pass('RLS blocks Account B editing Account A post')
  }

  // Private post RLS isolation
  const { data: privPost, error: privErr } = await a.client
    .from('posts')
    .insert({ author_id: a.userId, kind: 'text', text: `PasiHai live E2E private ${tag}`, visibility: 'private' })
    .select('id')
    .single()
  if (privErr || !privPost?.id) {
    fail('Account A creates private post', privErr?.code)
  } else {
    cleanup.push(async () => { await a.client.from('posts').delete().eq('id', privPost.id) })
    const { data: leaked } = await b.client.from('posts').select('id').eq('id', privPost.id).maybeSingle()
    if (leaked?.id) fail('RLS hides Account A private post from Account B', 'rls_bypass')
    else pass('RLS hides Account A private post from Account B')
  }

  // Follow lifecycle (skip delete if already following)
  const { data: existingFollow } = await b.client
    .from('follows')
    .select('follower_id')
    .eq('follower_id', b.userId)
    .eq('followee_id', a.userId)
    .maybeSingle()
  if (!existingFollow) {
    const { error: folErr } = await b.client.from('follows').insert({ follower_id: b.userId, followee_id: a.userId })
    if (folErr) fail('Account B follows Account A', folErr.code)
    else {
      cleanup.push(async () => { await b.client.from('follows').delete().eq('follower_id', b.userId).eq('followee_id', a.userId) })
      pass('Account B follows Account A')
    }
  } else {
    pass('Account B already follows Account A (preserved)')
  }

  // 3. Direct chat + Realtime delivery + fresh-login persistence
  const { data: convRows, error: convErr } = await a.client.rpc('create_direct_conversation', { p_other_user: b.userId })
  const convRow = Array.isArray(convRows) ? convRows[0] : convRows
  const conversationId = convRow?.conversation_id || (typeof convRows === 'string' ? convRows : null)
  if (convErr || !conversationId) {
    fail('create_direct_conversation RPC', convErr?.code || 'no_id')
  } else {
    pass('create_direct_conversation RPC')

    let rtReceived = false
    let rtResolve
    const rtPromise = new Promise((res) => { rtResolve = res })
    rtChannel = b.client
      .channel(`rt-${tag}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `conversation_id=eq.${conversationId}` }, (payload) => {
        if (payload?.new?.text === `Ping ${tag}`) {
          rtReceived = true
          rtResolve(true)
        }
      })
      .subscribe()

    await new Promise((r) => setTimeout(r, 1200))

    const { data: msg, error: msgErr } = await a.client
      .from('chat_messages')
      .insert({ conversation_id: conversationId, sender_id: a.userId, text: `Ping ${tag}` })
      .select('id')
      .single()
    if (msgErr || !msg?.id) {
      fail('Account A sends direct chat message', msgErr?.code)
    } else {
      cleanup.push(async () => { await a.client.from('chat_messages').delete().eq('id', msg.id) })
      pass('Account A sends direct chat message')

      await Promise.race([rtPromise, new Promise((r) => setTimeout(() => r(false), 5000))])
      if (rtReceived) pass('Realtime delivers chat message to Account B')
      else fail('Realtime delivers chat message to Account B', 'timeout_or_publication_missing')

      // Fresh client login persistence check (no cached session)
      const freshB = await signIn('Account B (fresh re-login)', emailB, passB)
      if (freshB) {
        const { data: persisted, error: pErr } = await freshB.client
          .from('chat_messages')
          .select('id, text')
          .eq('id', msg.id)
          .maybeSingle()
        if (pErr || persisted?.text !== `Ping ${tag}`) fail('Chat message persists after fresh login', pErr?.code || 'missing')
        else pass('Chat message persists after fresh login')
        await freshB.client.auth.signOut().catch(() => {})
      }
    }
  }

  // 4. Business module (082): storefront, product, atomic stock RPC, order RPC, RLS isolation
  const slug = `psh-${tag}`
  const { data: biz, error: bizErr } = await a.client
    .from('businesses')
    .insert({ owner_id: a.userId, name: `Duka ${tag}`, slug, category: 'Rejareja', currency: 'TZS', status: 'active' })
    .select('id, verified')
    .single()
  if (bizErr || !biz?.id) {
    fail('Account A creates Business storefront (082)', bizErr?.code)
  } else {
    cleanup.push(async () => { await a.client.from('businesses').delete().eq('id', biz.id) })
    pass('Account A creates Business storefront (082)')
    if (biz.verified === true) fail('New Business storefront defaults to verified=false', 'verified_spoofed')
    else pass('New Business storefront defaults to verified=false')

    const { data: prod, error: prodErr } = await a.client
      .from('business_products')
      .insert({ business_id: biz.id, title: `Bidhaa ${tag}`, price_tzs: 15000, stock_qty: 5, kind: 'product', is_active: true })
      .select('id, stock_qty')
      .single()
    if (prodErr || !prod?.id) {
      fail('Account A creates Business product', prodErr?.code)
    } else {
      pass('Account A creates Business product')

      // Atomic stock adjustment (+2 -> 7)
      const { error: adjErr } = await a.client.rpc('adjust_business_stock', { p_product_id: prod.id, p_delta: 2, p_reason: 'e2e' })
      if (adjErr) fail('adjust_business_stock RPC (+2)', adjErr.code)
      else pass('adjust_business_stock RPC (+2)')

      // Account B cannot directly insert into business_orders (RPC-only)
      const { error: directOrderErr } = await b.client
        .from('business_orders')
        .insert({ business_id: biz.id, buyer_id: b.userId, order_number: `FAKE-${tag}`, customer_name: 'Spoof', total_tzs: 1, currency: 'TZS', status: 'paid' })
      if (!directOrderErr) fail('RLS blocks direct INSERT into business_orders', 'rls_bypass')
      else pass('RLS blocks direct INSERT into business_orders')

      // Account B places order via atomic server-priced RPC (qty 3 -> total 45000, stock 7 -> 4)
      const { data: orderRes, error: ordErr } = await b.client.rpc('place_business_order', {
        p_business_id: biz.id,
        p_items: [{ product_id: prod.id, quantity: 3 }],
        p_customer_name: 'Mnunuzi E2E',
      })
      const orderId = orderRes?.id || orderRes?.order_id
      const orderTotal = Number(orderRes?.total_tzs ?? orderRes?.totalTzs ?? 0)
      if (ordErr || !orderId) {
        fail('Account B places order via place_business_order RPC', ordErr?.code || 'no_order_id')
      } else {
        if (orderTotal === 45000) pass('place_business_order computes server-side total (45000 TZS)')
        else fail('place_business_order computes server-side total (45000 TZS)', `got_${orderTotal}`)

        const { data: prodAfter } = await a.client.from('business_products').select('stock_qty').eq('id', prod.id).single()
        if (prodAfter?.stock_qty === 4) pass('place_business_order atomically decrements stock (7 -> 4)')
        else fail('place_business_order atomically decrements stock (7 -> 4)', `got_${prodAfter?.stock_qty}`)

        // Buyer cancels order via RPC -> stock restores (4 -> 7)
        const { error: cancelErr } = await b.client.rpc('update_business_order_status', { p_order_id: orderId, p_status: 'cancelled' })
        if (cancelErr) fail('Buyer cancels pending order via update_business_order_status RPC', cancelErr.code)
        else {
          pass('Buyer cancels pending order via update_business_order_status RPC')
          const { data: prodRestored } = await a.client.from('business_products').select('stock_qty').eq('id', prod.id).single()
          if (prodRestored?.stock_qty === 7) pass('Cancelled order restores stock (4 -> 7)')
          else fail('Cancelled order restores stock (4 -> 7)', `got_${prodRestored?.stock_qty}`)
        }
      }

      // Cross-account private Business CRM isolation (business_customers)
      const { data: custRows, error: custErr } = await b.client.from('business_customers').select('id').eq('business_id', biz.id).limit(1)
      if (custErr) fail('Non-owner business_customers RLS query', custErr.code)
      else if ((custRows || []).length > 0) fail('RLS hides seller business_customers from non-owner', 'rls_bypass')
      else pass('RLS hides seller business_customers from non-owner')

      // Account B cannot modify Account A's product
      const { data: prodHijack } = await b.client.from('business_products').update({ price_tzs: 1 }).eq('id', prod.id).select('id')
      if ((prodHijack || []).length > 0) fail('RLS blocks non-owner updating business_products', 'rls_bypass')
      else pass('RLS blocks non-owner updating business_products')
    }
  }
} catch (err) {
  fail('unexpected runtime error', err?.code || err?.name)
} finally {
  if (rtChannel && b?.client) {
    await b.client.removeChannel(rtChannel).catch(() => {})
  }
  for (const fn of cleanup.reverse()) {
    await fn().catch(() => {})
  }
  if (a?.client) await a.client.auth.signOut().catch(() => {})
  if (b?.client) await b.client.auth.signOut().catch(() => {})
}

console.log(`SUMMARY: ${failed ? 'FAIL' : 'PASS'} (${passed} passed, ${failed} failed)`)
process.exitCode = failed ? 1 : 0
