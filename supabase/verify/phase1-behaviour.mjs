// ══════════════════════════════════════════════════════════════
// PASIHAI — Phase 1 BEHAVIOUR test (real PostgreSQL + shim)
//
// Proves the 039/040/041 fixes by actually attempting the attacks the
// audit described, as real Postgres roles with a real auth.uid(), against
// a real schema. "Local Postgres 17 + supabase-shim" — NOT Supabase, and
// never a hosted project.
//
// Usage: PG_PORT=5433 node supabase/verify/phase1-behaviour.mjs <repoPath>
// ══════════════════════════════════════════════════════════════

import pg from 'pg'
import fs from 'fs'
import path from 'path'

const repo = process.argv[2] || '.'
const PORT = Number(process.env.PG_PORT || 5433)
const HOST = process.env.PG_HOST || '127.0.0.1'
const DB = 'pasihai_behaviour'

if (!['127.0.0.1', 'localhost'].includes(HOST)) {
  throw new Error(`Refusing to run against non-local host "${HOST}"`)
}

let pass = 0
let fail = 0
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`  PASS ${name}`) }
  else { fail++; console.log(`  FAIL ${name}${extra ? ` — ${extra}` : ''}`) }
}

/* ── Fresh database ─────────────────────────────────────────── */
const admin = new pg.Client({ host: HOST, port: PORT, user: 'postgres', database: 'postgres' })
await admin.connect()
await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`)
await admin.query(`CREATE DATABASE ${DB}`)
await admin.end()

const db = new pg.Client({ host: HOST, port: PORT, user: 'postgres', database: DB })
await db.connect()
await db.query(fs.readFileSync(new URL('./supabase-shim.sql', import.meta.url), 'utf8'))

const dir = path.join(repo, 'supabase/migrations')
for (const f of fs.readdirSync(dir).filter((f) => /^0\d[0-9b]*_.*\.sql$/.test(f)).sort()) {
  await db.query(fs.readFileSync(path.join(dir, f), 'utf8'))
}
console.log(`schema: 001-042 applied\n`)

/* ── Seed users ─────────────────────────────────────────────── */
const A = '11111111-1111-4111-8111-111111111111' // attacker / initiator
const B = '22222222-2222-4222-8222-222222222222' // victim / target
const C = '33333333-3333-4333-8333-333333333333' // unrelated third party

for (const [id, name] of [[A, 'alpha'], [B, 'bravo'], [C, 'charlie']]) {
  await db.query(
    `INSERT INTO auth.users (id, email, raw_user_meta_data)
     VALUES ($1, $2, $3::jsonb)`,
    [id, `${name}@example.test`, JSON.stringify({ username: name, display_name: name })],
  )
}

// Impersonate a user the way PostgREST does: set the JWT claim + switch role.
async function as(uid, fn) {
  await db.query(`SET ROLE authenticated`)
  await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [uid || ''])
  try {
    return await fn()
  } finally {
    await db.query(`RESET ROLE`)
    await db.query(`SELECT set_config('request.jwt.claim.sub', '', false)`)
  }
}
async function asAnon(fn) {
  await db.query(`SET ROLE anon`)
  await db.query(`SELECT set_config('request.jwt.claim.sub', '', false)`)
  try { return await fn() } finally { await db.query(`RESET ROLE`) }
}
// Expect a statement to be REJECTED. Returns the SQLSTATE (or null if it succeeded).
async function expectDenied(fn) {
  try { await fn(); return null } catch (e) { return e.code || 'error' }
}
const one = async (q, p) => (await db.query(q, p)).rows[0]

/* ══════ 1. P1-C1 — notifications ══════ */
console.log('═══ 1. P1-C1 — arbitrary inbox writes are blocked ═══')

// 1.1 The old attack: authenticated user inserts straight into B's inbox.
const directInsert = await as(A, () => expectDenied(() => db.query(
  `INSERT INTO public.notifications (user_id, type, actor_id, title)
   VALUES ($1, 'like', $2, 'spoofed')`, [B, A],
)))
ok('1.1 direct INSERT into another user inbox is DENIED', directInsert !== null,
  directInsert === null ? 'INSERT SUCCEEDED — table is still writable' : '')

// 1.2 The supported path still works.
const rpcOk = await as(A, () => one(
  `SELECT public.notify_user($1, 'follow', 'Alpha amekufuata', NULL, NULL) AS id`, [B],
))
ok('1.2 notify_user() creates a notification for a legitimate caller', !!rpcOk?.id)

// 1.3 Actor is derived from the session, not from the caller.
const stored = await one(
  `SELECT actor_id FROM public.notifications WHERE id = $1`, [rpcOk.id],
)
ok('1.3 stored actor_id is the CALLER, not a forged value', stored.actor_id === A,
  `got ${stored.actor_id}`)

// 1.4 Self-notification refused.
const selfNote = await as(A, () => expectDenied(() => db.query(
  `SELECT public.notify_user($1, 'like', 'self', NULL, NULL)`, [A],
)))
ok('1.4 notify_user() refuses self-notification', selfNote !== null)

// 1.5 Invalid type refused.
const badType = await as(A, () => expectDenied(() => db.query(
  `SELECT public.notify_user($1, 'not_a_real_type', 'x', NULL, NULL)`, [B],
)))
ok('1.5 notify_user() refuses a type outside the whitelist', badType !== null)

// 1.6 anon cannot call it at all.
const anonNote = await asAnon(() => expectDenied(() => db.query(
  `SELECT public.notify_user($1, 'like', 'x', NULL, NULL)`, [B],
)))
ok('1.6 anon cannot execute notify_user()', anonNote !== null)

/* ══════ 2. P1-C3 / P1-H1 — post visibility ══════ */
console.log('\n═══ 2. P1-C3 + P1-H1 — no interaction with invisible posts ═══')

// B posts a private post.
const privPost = await as(B, () => one(
  `INSERT INTO public.posts (author_id, kind, text, visibility)
   VALUES ($1, 'text', 'siri yangu', 'private') RETURNING id`, [B],
))
ok('2.1 author can create a private post', !!privPost?.id)

// 2.2 A cannot see it.
const seen = await as(A, () => db.query(
  `SELECT id FROM public.posts WHERE id = $1`, [privPost.id],
))
ok('2.2 non-author cannot SELECT a private post', seen.rowCount === 0)

// 2.3 A cannot comment on it (the P1-C3 attack).
const commentAttack = await as(A, () => expectDenied(() => db.query(
  `INSERT INTO public.comments (post_id, author_id, text)
   VALUES ($1, $2, 'nimevamia')`, [privPost.id, A],
)))
ok('2.3 non-author CANNOT comment on a private post', commentAttack !== null,
  commentAttack === null ? 'COMMENT SUCCEEDED — policy still missing can_see_post' : '')

// 2.4 A cannot react to it (the P1-H1 attack).
const reactionAttack = await as(A, () => expectDenied(() => db.query(
  `INSERT INTO public.reactions (post_id, user_id, emoji)
   VALUES ($1, $2, 'like')`, [privPost.id, A],
)))
ok('2.4 non-author CANNOT react to a private post', reactionAttack !== null,
  reactionAttack === null ? 'REACTION SUCCEEDED — policy still missing can_see_post' : '')

// 2.5 The author can still comment and react on their own post.
const ownComment = await as(B, () => one(
  `INSERT INTO public.comments (post_id, author_id, text)
   VALUES ($1, $2, 'yangu') RETURNING id`, [privPost.id, B],
))
ok('2.5 author CAN comment on their own private post', !!ownComment?.id)

const ownReaction = await as(B, () => one(
  `INSERT INTO public.reactions (post_id, user_id, emoji)
   VALUES ($1, $2, 'like') RETURNING post_id`, [privPost.id, B],
))
ok('2.6 author CAN react to their own private post', !!ownReaction?.post_id)

// 2.7 Reactions SELECT is scoped: A must not see B's reaction on the private post.
const leak = await as(A, () => db.query(
  `SELECT post_id FROM public.reactions WHERE post_id = $1`, [privPost.id],
))
ok('2.7 reactions on a private post are NOT visible to a stranger', leak.rowCount === 0,
  leak.rowCount ? `LEAKED ${leak.rowCount} reaction row(s)` : '')

// 2.8 A followers-only post: a non-follower is still refused.
const folPost = await as(B, () => one(
  `INSERT INTO public.posts (author_id, kind, text, visibility)
   VALUES ($1, 'text', 'kwa wafuasi tu', 'followers') RETURNING id`, [B],
))
const folComment = await as(A, () => expectDenied(() => db.query(
  `INSERT INTO public.comments (post_id, author_id, text) VALUES ($1, $2, 'x')`,
  [folPost.id, A],
)))
ok('2.8 non-follower CANNOT comment on a followers-only post', folComment !== null)

// 2.9 …but a genuine follower can.
await as(C, () => db.query(`INSERT INTO public.follows (follower_id, followee_id) VALUES ($1,$2)`, [C, B]))
const folCommentOk = await as(C, () => one(
  `INSERT INTO public.comments (post_id, author_id, text) VALUES ($1, $2, 'nimefuatilia') RETURNING id`,
  [folPost.id, C],
))
ok('2.9 a real follower CAN comment on a followers-only post', !!folCommentOk?.id)

/* ══════ 3. P1-H4 — atomic direct conversations ══════ */
console.log('\n═══ 3. P1-H4 — DM creation is atomic, idempotent, block-aware ═══')

const dm1 = await as(A, () => one(
  `SELECT * FROM public.create_direct_conversation($1)`, [B],
))
ok('3.1 creates a conversation', !!dm1?.conversation_id)
ok('3.2 first call reports created = true', dm1?.created === true, `got ${dm1?.created}`)
ok('3.3 title is the peer display name', dm1?.title === 'bravo', `got ${dm1?.title}`)

const parts = await db.query(
  `SELECT user_id FROM public.chat_participants WHERE conversation_id = $1 ORDER BY user_id`,
  [dm1.conversation_id],
)
ok('3.4 exactly two participants, both present',
  parts.rowCount === 2 && parts.rows[0].user_id === A && parts.rows[1].user_id === B,
  `${parts.rowCount} participant(s)`)

const dm2 = await as(A, () => one(
  `SELECT * FROM public.create_direct_conversation($1)`, [B],
))
ok('3.5 second call REUSES the conversation (no duplicate)',
  dm2?.conversation_id === dm1.conversation_id, `${dm1.conversation_id} vs ${dm2?.conversation_id}`)
ok('3.6 second call reports created = false', dm2?.created === false, `got ${dm2?.created}`)

const dm3 = await as(B, () => one(
  `SELECT * FROM public.create_direct_conversation($1)`, [A],
))
ok('3.7 reverse direction (B -> A) reuses the SAME conversation',
  dm3?.conversation_id === dm1.conversation_id)

const convCount = await one(
  `SELECT count(*)::int AS n FROM public.chat_conversations WHERE type = 'direct'`,
)
ok('3.8 exactly ONE direct conversation exists for the pair', convCount.n === 1, `got ${convCount.n}`)

// 3.9 Self-DM refused.
const selfDm = await as(A, () => expectDenied(() => db.query(
  `SELECT * FROM public.create_direct_conversation($1)`, [A],
)))
ok('3.9 self-DM is refused', selfDm !== null)

// 3.10 Blocked pair refused, in BOTH directions.
await as(B, () => db.query(`INSERT INTO public.blocks (blocker_id, blocked_id) VALUES ($1,$2)`, [B, C]))
const blockedDm = await as(C, () => expectDenied(() => db.query(
  `SELECT * FROM public.create_direct_conversation($1)`, [B],
)))
ok('3.10 a blocked user CANNOT open a DM with the blocker', blockedDm !== null)

const blockedDm2 = await as(B, () => expectDenied(() => db.query(
  `SELECT * FROM public.create_direct_conversation($1)`, [C],
)))
ok('3.11 the blocker CANNOT open a DM with the blocked user either', blockedDm2 !== null)

// 3.12 anon cannot call the RPC.
const anonDm = await asAnon(() => expectDenied(() => db.query(
  `SELECT * FROM public.create_direct_conversation($1)`, [B],
)))
ok('3.12 anon cannot execute create_direct_conversation()', anonDm !== null)

/* ══════ 4. Concurrency — the real duplicate-DM race ══════ */
console.log('\n═══ 4. Concurrency — simultaneous taps cannot duplicate a DM ═══')

const D = '44444444-4444-4444-8444-444444444444'
await db.query(`INSERT INTO auth.users (id, email, raw_user_meta_data)
                VALUES ($1, 'delta@example.test', '{"username":"delta"}'::jsonb)`, [D])

const mkClient = async (uid) => {
  const c = new pg.Client({ host: HOST, port: PORT, user: 'postgres', database: DB })
  await c.connect()
  await c.query(`SET ROLE authenticated`)
  await c.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [uid])
  return c
}
const c1 = await mkClient(A)
const c2 = await mkClient(D)
const results = await Promise.allSettled([
  c1.query(`SELECT * FROM public.create_direct_conversation($1)`, [B]),
  c2.query(`SELECT * FROM public.create_direct_conversation($1)`, [B]),
])
await c1.end(); await c2.end()
ok('4.1 both concurrent DM creations succeeded',
  results.every((r) => r.status === 'fulfilled'),
  results.map((r) => r.status).join(','))

const pairConv = await db.query(
  `SELECT c.id FROM public.chat_conversations c
   WHERE c.type = 'direct'
     AND EXISTS (SELECT 1 FROM public.chat_participants p WHERE p.conversation_id = c.id AND p.user_id = $1)
     AND EXISTS (SELECT 1 FROM public.chat_participants p WHERE p.conversation_id = c.id AND p.user_id = $2)`,
  [D, B],
)
ok('4.2 concurrent taps produced exactly ONE conversation, not two',
  pairConv.rowCount === 1, `got ${pairConv.rowCount}`)

// 4.3 No orphan conversations anywhere.
const orphans = await one(
  `SELECT count(*)::int AS n FROM public.chat_conversations c
   WHERE NOT EXISTS (SELECT 1 FROM public.chat_participants p WHERE p.conversation_id = c.id)`,
)
ok('4.3 no orphan conversations exist', orphans.n === 0, `got ${orphans.n}`)

/* ══════ 5. Hardening invariants ══════ */
console.log('\n═══ 5. SECURITY DEFINER invariants ═══')

const unset = await db.query(
  `SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.prosecdef AND p.prokind = 'f'
     AND coalesce(array_to_string(p.proconfig, ','), '') NOT LIKE 'search_path=%'`,
)
ok('5.1 every definer function has an explicit search_path', unset.rowCount === 0,
  unset.rows.map((r) => r.proname).join(', '))

const notEmpty = await db.query(
  `SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.prosecdef AND p.prokind = 'f'
     AND coalesce(array_to_string(p.proconfig, ','), '')
         NOT IN ('search_path=""', 'search_path=public, pg_temp')
   ORDER BY 1`,
)
ok('5.2 search_path is either empty or the explicit public+pg_temp pair', notEmpty.rowCount === 0,
  `unexpected: ${notEmpty.rows.map((r) => r.proname).join(', ')}`)

// Callable (non-trigger) definer functions must not be reachable by anon.
const anonCallable = await db.query(
  `SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.prosecdef AND p.prokind = 'f'
     AND p.prorettype <> 'trigger'::regtype
     AND has_function_privilege('anon', p.oid, 'EXECUTE')
   ORDER BY 1`,
)
ok('5.3 no callable definer function is executable by anon',
  anonCallable.rowCount === 0,
  anonCallable.rows.map((r) => r.proname).join(', '))

// Trigger functions cannot be invoked directly, even if granted.
const trigErr = await asAnon(() => expectDenied(() => db.query(`SELECT public.update_follow_counts()`)))
ok('5.4 trigger functions cannot be called directly by anyone', trigErr !== null, trigErr || '')

console.log(`\n═══ RESULTS: ${pass} passed, ${fail} failed ═══\n`)
await db.end()
process.exit(fail === 0 ? 0 : 1)
