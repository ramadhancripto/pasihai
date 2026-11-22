// ══════════════════════════════════════════════════════════════
// PASIHAI — Phase 5 BEHAVIOUR test: private accounts & follow approvals
//
// Real PostgreSQL + shim, real roles, real auth.uid(). Proves the privacy
// chain in migrations 047/048 by attempting the attacks it is meant to stop.
//
// Usage: PG_PORT=5434 node supabase/verify/phase5-behaviour.mjs <repoPath>
// ══════════════════════════════════════════════════════════════

import pg from 'pg'
import fs from 'fs'
import path from 'path'

const repo = process.argv[2] || '.'
const PORT = Number(process.env.PG_PORT || 5434)
const HOST = process.env.PG_HOST || '127.0.0.1'
const DB = 'pasihai_phase5_behaviour'

if (!['127.0.0.1', 'localhost'].includes(HOST)) {
  throw new Error(`Refusing to run against non-local host "${HOST}"`)
}

let pass = 0
let fail = 0
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`  PASS ${name}`) }
  else { fail++; console.log(`  FAIL ${name}${extra ? ` — ${extra}` : ''}`) }
}

const admin = new pg.Client({ host: HOST, port: PORT, user: 'postgres', database: 'postgres' })
await admin.connect()
await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`)
await admin.query(`CREATE DATABASE ${DB}`)
await admin.end()

const db = new pg.Client({ host: HOST, port: PORT, user: 'postgres', database: DB })
await db.connect()
await db.query(fs.readFileSync(new URL('./supabase-shim.sql', import.meta.url), 'utf8'))

const dir = path.join(repo, 'supabase/migrations')
for (const f of fs.readdirSync(dir).filter((f) => /^\d{3}[a-z]?_.*\.sql$/.test(f) && !f.startsWith('PASIHAI')).sort()) {
  await db.query(fs.readFileSync(path.join(dir, f), 'utf8'))
}
console.log('schema: 001-050 applied\n')

/* ── Seed ───────────────────────────────────────────────────── */
const PRIVATE_USER = 'aaaaaaaa-1111-4111-8111-111111111111'
const STRANGER = 'bbbbbbbb-2222-4222-8222-222222222222'
const THIRD = 'cccccccc-3333-4333-8333-333333333333'

for (const [id, name] of [[PRIVATE_USER, 'privy'], [STRANGER, 'stranger'], [THIRD, 'third']]) {
  await db.query(
    `INSERT INTO auth.users (id, email, raw_user_meta_data)
     VALUES ($1, $2, $3::jsonb)`,
    [id, `${name}@example.test`, JSON.stringify({ username: name, display_name: name })],
  )
}
// Make the first account private AFTER the profile was created by the trigger.
await db.query(`UPDATE public.profiles SET is_private = true WHERE user_id = $1`, [PRIVATE_USER])

await db.query(
  `INSERT INTO public.posts (id, author_id, kind, text, visibility) VALUES
   ('c0000000-0000-4000-8000-000000000001', $1, 'text', 'public one',  'public'),
   ('c0000000-0000-4000-8000-000000000002', $1, 'text', 'followers one', 'followers')`,
  [PRIVATE_USER],
)

async function as(uid, fn) {
  await db.query(`SET ROLE authenticated`)
  await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [uid || ''])
  try { return await fn() } finally {
    await db.query(`RESET ROLE`)
    await db.query(`SELECT set_config('request.jwt.claim.sub', '', false)`)
  }
}
async function expectDenied(fn) {
  try { await fn(); return null } catch (e) { return e.code || 'error' }
}
const count = async (uid, sql, params = []) =>
  (await as(uid, () => db.query(sql, params))).rows[0].count

/* ══════ 1. A private account's posts are actually private ══════ */
console.log('═══ 1. Private account ═══')

ok('1.1 a stranger sees NO posts from a private account',
  (await count(STRANGER, `SELECT count(*) FROM public.posts WHERE author_id = $1`, [PRIVATE_USER])) === '0')
ok('1.2 the owner sees their own posts',
  (await count(PRIVATE_USER, `SELECT count(*) FROM public.posts WHERE author_id = $1`, [PRIVATE_USER])) === '2')
ok('1.3 is_private defaults to false for a normal account',
  (await db.query(`SELECT is_private FROM public.profiles WHERE user_id = $1`, [STRANGER])).rows[0].is_private === false)

/* ══════ 2. A follow request grants nothing until approved ══════ */
console.log('\n═══ 2. Pending request does not grant access ═══')

const sent = await as(STRANGER, () => db.query(
  `INSERT INTO public.follows (follower_id, followee_id, status) VALUES ($1, $2, 'pending')`,
  [STRANGER, PRIVATE_USER],
))
ok('2.1 a stranger may send a follow request', sent.rowCount === 1)
ok('2.2 THE HOLE: a pending follow still shows 0 posts',
  (await count(STRANGER, `SELECT count(*) FROM public.posts WHERE author_id = $1`, [PRIVATE_USER])) === '0',
  'pending follow granted visibility — privacy is decorative')
ok('2.3 pending request is one per (requester, target)',
  (await as(STRANGER, () => expectDenied(() => db.query(
    `INSERT INTO public.follows (follower_id, followee_id, status) VALUES ($1, $2, 'pending')`,
    [STRANGER, PRIVATE_USER],
  )))) !== null)

/* ══════ 3. The requester cannot approve themselves ══════ */
console.log('\n═══ 3. Only the followee can approve ═══')

const selfAccept = await as(STRANGER, () => db.query(
  `UPDATE public.follows SET status = 'accepted' WHERE follower_id = $1`, [STRANGER],
))
ok('3.1 a requester CANNOT self-accept (0 rows updated)', selfAccept.rowCount === 0,
  `updated ${selfAccept.rowCount} rows`)
ok('3.2 still no access after the self-accept attempt',
  (await count(STRANGER, `SELECT count(*) FROM public.posts WHERE author_id = $1`, [PRIVATE_USER])) === '0')

const realAccept = await as(PRIVATE_USER, () => db.query(
  `UPDATE public.follows SET status = 'accepted' WHERE followee_id = $1`, [PRIVATE_USER],
))
ok('3.3 the followee CAN accept (1 row updated)', realAccept.rowCount === 1)
ok('3.4 after approval the follower sees both posts',
  (await count(STRANGER, `SELECT count(*) FROM public.posts WHERE author_id = $1`, [PRIVATE_USER])) === '2')

/* ══════ 3b. Declining a request ══════ */
console.log('\n═══ 3b. Declining ═══')

// Fresh pending request from THIRD to STRANGER.
await as(THIRD, () => db.query(
  `INSERT INTO public.follows (follower_id, followee_id, status) VALUES ($1, $2, 'pending')`,
  [THIRD, STRANGER],
))
const declineByTarget = await as(STRANGER, () => db.query(
  `DELETE FROM public.follows WHERE follower_id = $1 AND followee_id = $2 AND status = 'pending'`,
  [THIRD, STRANGER],
))
ok('3b.1 the TARGET can decline a pending request (deletes the row)',
  declineByTarget.rowCount === 1, `deleted ${declineByTarget.rowCount}`)

// An ACCEPTED follow must never be removable by the followee.
await db.query(
  `INSERT INTO public.follows (follower_id, followee_id, status) VALUES ($1, $2, 'accepted')`,
  [THIRD, STRANGER],
)
const targetDropsFollower = await as(STRANGER, () => db.query(
  `DELETE FROM public.follows WHERE follower_id = $1 AND followee_id = $2`, [THIRD, STRANGER],
))
ok('3b.2 the TARGET cannot silently drop an ACCEPTED follower',
  targetDropsFollower.rowCount === 0, `deleted ${targetDropsFollower.rowCount}`)

const unfollow = await as(THIRD, () => db.query(
  `DELETE FROM public.follows WHERE follower_id = $1`, [THIRD],
))
ok('3b.3 the FOLLOWER can still unfollow', unfollow.rowCount === 1)

/* ══════ 4. The social graph is no longer enumerable ══════ */
console.log('\n═══ 4. Social graph ═══')

await as(THIRD, () => db.query(
  `INSERT INTO public.follows (follower_id, followee_id, status) VALUES ($1, $2, 'pending')`,
  [THIRD, STRANGER],
))
ok('4.1 a third party cannot see someone else\'s PENDING request',
  (await count(PRIVATE_USER, `SELECT count(*) FROM public.follows WHERE status = 'pending'`)) === '0')
ok('4.2 the requester sees their own pending request',
  (await count(THIRD, `SELECT count(*) FROM public.follows WHERE status = 'pending'`)) === '1')
ok('4.3 the target sees the request addressed to them',
  (await count(STRANGER, `SELECT count(*) FROM public.follows WHERE status = 'pending'`)) === '1')
ok('4.4 ACCEPTED follows remain visible (counts still work)',
  Number(await count(THIRD, `SELECT count(*) FROM public.follows WHERE status = 'accepted'`)) >= 1)

/* ══════ 5. Request inbox ══════ */
console.log('\n═══ 5. follow_requests inbox ═══')

await as(THIRD, () => db.query(
  `INSERT INTO public.follow_requests (requester_id, target_id) VALUES ($1, $2)`,
  [THIRD, PRIVATE_USER],
))
ok('5.1 a requester cannot mark their own request accepted',
  (await as(THIRD, () => expectDenied(() => db.query(
    `UPDATE public.follow_requests SET status = 'accepted' WHERE requester_id = $1`, [THIRD],
  )))) !== null)
ok('5.2 the target can accept',
  (await as(PRIVATE_USER, () => db.query(
    `UPDATE public.follow_requests SET status = 'accepted', resolved_at = now() WHERE target_id = $1`,
    [PRIVATE_USER],
  ))).rowCount === 1)
ok('5.3 a third party cannot read the inbox',
  (await count(STRANGER, `SELECT count(*) FROM public.follow_requests`)) === '0')
ok('5.4 a requester cannot file a request on someone else\'s behalf',
  (await as(THIRD, () => expectDenied(() => db.query(
    `INSERT INTO public.follow_requests (requester_id, target_id) VALUES ($1, $2)`,
    [STRANGER, PRIVATE_USER],
  )))) !== null)

/* ══════ 6. The visibility function is hardened ══════ */
console.log('\n═══ 6. can_see_post hardening ═══')

const fn = (await db.query(
  `SELECT prosecdef, proconfig, prosrc FROM pg_proc WHERE proname = 'can_see_post'`,
)).rows[0]
ok('6.1 can_see_post is SECURITY DEFINER', fn.prosecdef === true)
ok('6.2 can_see_post pins an empty search_path',
  Array.isArray(fn.proconfig) && fn.proconfig.includes('search_path=""'))
ok('6.3 can_see_post requires an ACCEPTED follow',
  /status\s*=\s*'accepted'/.test(fn.prosrc))
ok('6.4 can_see_post honours is_private', /is_private/.test(fn.prosrc))
ok('6.5 anon cannot execute can_see_post',
  (await db.query(
    `SELECT has_function_privilege('anon', 'public.can_see_post(public.posts)', 'EXECUTE') AS x`,
  )).rows[0].x === false)

console.log(`\n═══ RESULTS: ${pass} passed, ${fail} failed ═══\n`)
await db.end()
process.exit(fail === 0 ? 0 : 1)
