// Local Postgres + shim, after run-migrations.mjs. Never use a hosted DB.
// Usage: node supabase/verify/community-governance-test.mjs [dbName]
// All fixtures and actions are rolled back, even if an assertion fails.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import pg from 'pg'

const host = process.env.PG_HOST || '127.0.0.1'
if (!['127.0.0.1', 'localhost'].includes(host)) throw new Error(`Refusing non-local host ${host}`)
const db = new pg.Client({
  host, port: Number(process.env.PG_PORT || 54329), user: 'postgres',
  database: process.argv[2] || 'pasihai_verify', connectionTimeoutMillis: 5000,
})

async function user() {
  const id = randomUUID()
  const username = `gov_${id.slice(0, 8)}`
  await db.query('INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ($1, $2, $3)',
    [id, `${username}@test.local`, { username }])
  return id
}

async function space(creator, type = 'community', deleted = false) {
  const id = randomUUID()
  await db.query(`INSERT INTO public.spaces (id, creator_id, name, slug, type, deleted_at, private_config)
    VALUES ($1, $2, 'Governance test', $3, $4, CASE WHEN $5 THEN now() END, '{"seed": true}')`,
    [id, creator, `governance-${id.slice(0, 8)}`, type, deleted])
  return id
}

async function member(spaceId, userId, memberRole, status = 'active', expires = false) {
  await db.query(`INSERT INTO public.space_members (space_id, user_id, role, status, expires_at)
    VALUES ($1, $2, $3, $4, CASE WHEN $5 THEN now() - interval '1 day' END)`,
    [spaceId, userId, memberRole, status, expires])
}

async function asActor(actor, text, values) {
  await db.query('SAVEPOINT actor_query')
  try {
    await db.query('SET LOCAL ROLE authenticated')
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [actor])
    const result = await db.query(text, values)
    await db.query("SELECT set_config('request.jwt.claim.sub', '', true)")
    await db.query('RESET ROLE')
    return result
  } catch (error) {
    await db.query('ROLLBACK TO SAVEPOINT actor_query')
    throw error
  } finally {
    await db.query('RELEASE SAVEPOINT actor_query')
  }
}

async function rpc(actor, name, ...args) {
  const params = args.map((_, i) => `$${i + 1}`)
  const { rows } = await asActor(actor, `SELECT public.community_${name}(${params.join(', ')}) AS result`, args)
  return rows[0].result
}

function outcome(result, expected, label) {
  if (expected === true) assert.equal(result.ok, true, label)
  else assert.deepEqual(result, { ok: false, code: expected }, label)
}

await db.connect()
try {
  await db.query('BEGIN')
  const acl = await db.query(`SELECT count(*)::int AS exposed FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND (p.proname = 'community_governance_actor_role' OR p.proname IN (
        'community_set_config', 'community_publish_config', 'community_file_dispute',
        'community_resolve_dispute', 'community_restore_version',
        'community_transfer_ownership', 'community_set_emergency'))
      AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR
        (p.proname = 'community_governance_actor_role' AND has_function_privilege('authenticated', p.oid, 'EXECUTE')))`)
  assert.equal(acl.rows[0].exposed, 0, 'anonymous RPC and authenticated helper execution must be denied')

  const owner = await user()
  const admin = await user()
  const ordinary = await user()
  const expired = await user()
  const pending = await user()
  const outsider = await user()
  const community = await space(owner)
  const channel = await space(owner, 'channel')
  const deleted = await space(owner, 'community', true)
  await member(community, owner, 'owner')
  await member(community, admin, 'admin')
  await member(community, ordinary, 'member')
  await member(community, expired, 'admin', 'active', true)
  await member(community, pending, 'admin', 'pending')
  await member(channel, owner, 'owner')
  await member(deleted, owner, 'owner')

  outcome(await rpc(owner, 'set_config', community, { title: 'before publish' }), true, 'owner config')
  outcome(await rpc(owner, 'set_config', community, '[]'), 'invalid_config', 'config must be an object')
  outcome(await rpc(owner, 'publish_config', community), true, 'owner publishes version 1')
  outcome(await rpc(owner, 'set_config', community, { title: 'after publish' }), true, 'owner changes config')
  outcome(await rpc(owner, 'publish_config', community), true, 'owner publishes version 2')
  const { rows: versions } = await db.query(`SELECT id, version_number, config_snapshot FROM public.community_versions
    WHERE space_id = $1 ORDER BY version_number`, [community])
  assert.deepEqual(versions.map(v => v.version_number), [1, 2])
  assert.equal(versions[0].config_snapshot.title, 'before publish')
  assert.equal(versions[1].config_snapshot.title, 'after publish')
  outcome(await rpc(owner, 'restore_version', community, versions[0].id), true, 'owner restores version 1')
  const restored = await db.query('SELECT private_config FROM public.spaces WHERE id = $1', [community])
  assert.deepEqual(restored.rows[0].private_config, versions[0].config_snapshot)

  const dispute = await rpc(ordinary, 'file_dispute', community, 'other', 'fixture')
  outcome(dispute, true, 'active member can file a dispute')
  outcome(await rpc(ordinary, 'file_dispute', community, null, null), 'invalid_reason', 'dispute reason required')
  outcome(await rpc(admin, 'resolve_dispute', community, dispute.disputeId, 'uphold'), true, 'admin resolves dispute')
  outcome(await rpc(admin, 'set_emergency', community, true), true, 'admin enables emergency')
  outcome(await rpc(owner, 'set_emergency', community, false), true, 'owner disables emergency')

  for (const [label, actor, spaceId] of [
    ['nonmember', outsider, community], ['expired member', expired, community],
    ['pending member', pending, community], ['channel', owner, channel], ['deleted community', owner, deleted],
  ]) {
    outcome(await rpc(actor, 'set_config', spaceId, {}), 'not_member', `${label}: config`)
    outcome(await rpc(actor, 'publish_config', spaceId), 'permission_denied', `${label}: publish`)
    outcome(await rpc(actor, 'file_dispute', spaceId, 'other', null), 'not_member', `${label}: dispute`)
    outcome(await rpc(actor, 'resolve_dispute', spaceId, dispute.disputeId, 'dismiss'), 'permission_denied', `${label}: resolution`)
    outcome(await rpc(actor, 'restore_version', spaceId, versions[0].id), 'permission_denied', `${label}: restore`)
    outcome(await rpc(actor, 'set_emergency', spaceId, true), 'permission_denied', `${label}: emergency`)
    outcome(await rpc(actor, 'transfer_ownership', spaceId, ordinary), 'owner_only', `${label}: ownership`)
  }
  outcome(await rpc(ordinary, 'set_config', community, {}), 'permission_denied', 'members cannot edit config')
  outcome(await rpc(ordinary, 'set_emergency', community, true), 'permission_denied', 'members cannot set emergency mode')
  outcome(await rpc(admin, 'transfer_ownership', community, ordinary), 'owner_only', 'admins cannot transfer ownership')
  outcome(await rpc(owner, 'transfer_ownership', community, owner), 'already_owner', 'self-transfer is rejected')
  outcome(await rpc(owner, 'transfer_ownership', community, expired), 'target_not_member', 'transfer target must be active')

  const denied = { code: '42501' }
  await assert.rejects(asActor(owner, `INSERT INTO public.community_versions
    (space_id, created_by, version_number, config_snapshot) VALUES ($1, $2, 3, '{}')`, [community, owner]), denied)
  await assert.rejects(asActor(ordinary, `INSERT INTO public.community_disputes
    (space_id, reporter_id, target_type, reason) VALUES ($1, $2, 'moderation', 'other')`, [community, ordinary]), denied)
  await assert.rejects(asActor(owner, 'INSERT INTO public.community_emergency (space_id) VALUES ($1)', [community]), denied)

  const state = await db.query(`SELECT e.enabled, d.status, s.creator_id
    FROM public.spaces s JOIN public.community_emergency e ON s.id = e.space_id
    JOIN public.community_disputes d ON s.id = d.space_id WHERE s.id = $1 AND d.id = $2`,
    [community, dispute.disputeId])
  assert.deepEqual(state.rows, [{ enabled: false, status: 'resolved', creator_id: owner }])
  console.log('Community governance authorization: PASS')
} finally {
  try { await db.query('ROLLBACK') } finally { await db.end() }
}
