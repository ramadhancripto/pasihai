#!/usr/bin/env node
// ══════════════════════════════════════════════════════════════
// PASIHAI — LOCAL POSTGRESQL REHEARSAL
//
// Applies the full supabase/migrations/00x chain to a throwaway,
// real PostgreSQL 17 cluster (embedded, no admin rights needed),
// then exercises RLS with two real authenticated users.
//
// This is NOT Supabase. It validates schema, GRANTs, RLS policies
// and two-user data flow at the database layer, so that the same
// migrations can be applied to a staging project with confidence.
// Results must be labelled "local PostgreSQL 17 + shim".
//
// Requirements:
//   PASIHAI_EMBEDDED_PG=/path/to/embedded-postgres/dist/index.js
//   (install: npm install embedded-postgres in a scratch directory)
//
// Run: node scripts/local-pg-rehearsal.mjs
// ══════════════════════════════════════════════════════════════

import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join, dirname } from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
import { randomUUID } from 'crypto'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const MIGRATIONS = join(ROOT, 'supabase', 'migrations')
const STORAGE_SHIM = join(ROOT, 'scripts', 'live-stack', 'shim-storage.sql')

let passed = 0
let failed = 0
const failures = []

function check(label, condition, detail = '') {
  if (condition) {
    passed++
    console.log(`  ✅ ${label}${detail ? ` — ${detail}` : ''}`)
  } else {
    failed++
    failures.push(label)
    console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`)
  }
}

/* ── Embedded PostgreSQL bootstrap ─────────────────────────── */

const modulePath = process.env.PASIHAI_EMBEDDED_PG
if (!modulePath) {
  console.error('PASIHAI_EMBEDDED_PG is not set. Point it at embedded-postgres/dist/index.js')
  process.exit(1)
}
const { default: EmbeddedPostgres } = await import(pathToFileURL(modulePath).href)

const dataDir = mkdtempSync(join(tmpdir(), 'pasihai-pg-'))
const port = 55439
const pgServer = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'postgres',
  password: 'postgres',
  port,
  persistent: false,
  // The host locale on Windows is often WIN1252; the migrations contain
  // UTF-8 Swahili text and box-drawing characters, so force UTF-8.
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
})
let client

try {
  console.log('\n═══ PASIHAI — Local PostgreSQL Rehearsal ═══\n')
  console.log(`  cluster: ${dataDir} on 127.0.0.1:${port}`)

  await pgServer.initialise()
  await pgServer.start()

  client = pgServer.getPgClient('postgres')
  await client.connect()

  /* ── Roles + Supabase-compatible shims ───────────────────── */
  console.log('\n── 0. Cluster bootstrap ──')
  await client.query(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticator') THEN CREATE ROLE authenticator NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN CREATE ROLE supabase_auth_admin NOLOGIN; END IF;
    END $$;
    GRANT anon, authenticated, service_role TO authenticator;
  `)
  await client.query('CREATE DATABASE pasihai_rehearsal')

  await client.end()
  client = pgServer.getPgClient('pasihai_rehearsal')
  await client.connect()

  await client.query(`
    CREATE SCHEMA IF NOT EXISTS auth AUTHORIZATION supabase_auth_admin;
    CREATE SCHEMA IF NOT EXISTS extensions;
    CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
    CREATE TABLE IF NOT EXISTS auth.users (
      id uuid PRIMARY KEY,
      email text UNIQUE,
      raw_user_meta_data jsonb DEFAULT '{}'::jsonb,
      created_at timestamptz DEFAULT now()
    );
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE AS $$
        SELECT COALESCE(
          NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid,
          (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
        )
      $$;
    CREATE OR REPLACE FUNCTION auth.role() RETURNS text
      LANGUAGE sql STABLE AS $$
        SELECT COALESCE(
          NULLIF(current_setting('request.jwt.claim.role', true), ''),
          (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
          'anon'
        )
      $$;
    CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb
      LANGUAGE sql STABLE AS $$
        SELECT COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
      $$;
    GRANT USAGE ON SCHEMA auth, extensions TO anon, authenticated, service_role;
    GRANT EXECUTE ON FUNCTION auth.uid(), auth.role(), auth.jwt() TO anon, authenticated, service_role;

    GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
  `)
  check('0.1: Roles, auth shims and default grants created', true)

  await client.query(readFileSync(STORAGE_SHIM, 'utf8'))
  check('0.2: Storage shim created', true)

  /* ── Apply migrations in order ───────────────────────────── */
  console.log('\n── 1. Migration chain ──')
  const files = readdirSync(MIGRATIONS)
    .filter((f) => /^\d{3}[a-z]?_/.test(f) && f.endsWith('.sql'))
    .sort()

  let applied = 0
  let firstFailure = null
  for (const file of files) {
    const sql = readFileSync(join(MIGRATIONS, file), 'utf8')
    try {
      await client.query('BEGIN')
      await client.query(sql)
      await client.query('COMMIT')
      applied++
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {})
      firstFailure = { file, message: err.message }
      break
    }
  }
  check(
    `1.1: All ${files.length} migrations apply cleanly`,
    applied === files.length,
    firstFailure ? `${firstFailure.file}: ${firstFailure.message}` : `${applied}/${files.length}`,
  )

  if (firstFailure) {
    console.log('\n  Migration chain stopped — skipping behavioural checks.\n')
  } else {
    /* ── Helpers ───────────────────────────────────────────── */
    const uidA = randomUUID()
    const uidB = randomUUID()
    const emailA = `alice+${uidA.slice(0, 8)}@example.test`
    const emailB = `bob+${uidB.slice(0, 8)}@example.test`

    // Run SQL with request.jwt.claims set, as a given role, then commit.
    // The cluster is throwaway, so committing keeps each user's writes (post,
    // like, DM, ...) visible to the next step — the actual two-account flow.
    // If fn threw and left the transaction aborted, COMMIT performs a ROLLBACK.
    async function asRole(role, uid, fn) {
      await client.query('BEGIN')
      try {
        await client.query(`SET LOCAL ROLE ${role}`)
        if (uid) {
          await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
            JSON.stringify({ sub: uid, role }),
          ])
        }
        return await fn()
      } finally {
        await client.query('COMMIT')
      }
    }

    async function expectDenied(sql, params = []) {
      try {
        await client.query(sql, params)
        return false
      } catch (err) {
        return err.code === '42501' || /permission denied/i.test(err.message)
      }
    }

    // Seed two real auth users through the same trigger path migrations define.
    console.log('\n── 2. Two-user seed ──')
    for (const [uid, email, name] of [[uidA, emailA, 'Alice'], [uidB, emailB, 'Bob']]) {
      await client.query(`INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ($1, $2, $3)`, [
        uid,
        email,
        JSON.stringify({ display_name: name, username: name.toLowerCase() }),
      ])
    }
    const profiles = await client.query(
      `SELECT user_id, username, display_name FROM public.profiles WHERE user_id = ANY($1::uuid[]) ORDER BY display_name`,
      [[uidA, uidB]],
    )
    check('2.1: auth.users insert creates both profiles', profiles.rowCount === 2, `${profiles.rowCount}/2`)
    const profileA = profiles.rows.find((r) => r.user_id === uidA)
    const profileB = profiles.rows.find((r) => r.user_id === uidB)
    check(
      '2.2: Profiles carry distinct identities',
      profileA && profileB && profileA.username !== profileB.username,
      `${profileA?.username} / ${profileB?.username}`,
    )

    // If the trigger did not populate profiles, fall back to a direct insert as postgres
    // so the remaining tests still run, and record it.
    if (profiles.rowCount !== 2) {
      await client.query(
        `INSERT INTO public.profiles (user_id, username, display_name)
         VALUES ($1,$2,'Alice'), ($3,$4,'Bob')
         ON CONFLICT (user_id) DO NOTHING`,
        [uidA, `alice_${uidA.slice(0, 6)}`, uidB, `bob_${uidB.slice(0, 6)}`],
      )
    }

    /* ── Content flow ──────────────────────────────────────── */
    console.log('\n── 3. Two-account content flow ──')

    const postId = randomUUID()
    const insertedPost = await asRole('authenticated', uidA, () =>
      client.query(
        `INSERT INTO public.posts (id, author_id, kind, text, visibility)
         VALUES ($1, $2, 'text', 'Habari kutoka Alice', 'public')
         RETURNING id`,
        [postId, uidA],
      ),
    )
    check('3.1: A publishes a public post', insertedPost.rowCount === 1)

    const feedForB = await asRole('authenticated', uidB, () =>
      client.query(`SELECT id, text FROM public.posts WHERE id = $1`, [postId]),
    )
    check(
      '3.2: B discovers A’s public post',
      feedForB.rowCount === 1 && feedForB.rows[0].text === 'Habari kutoka Alice',
      `rows=${feedForB.rowCount}`,
    )

    const privatePostId = randomUUID()
    await asRole('authenticated', uidA, () =>
      client.query(
        `INSERT INTO public.posts (id, author_id, kind, text, visibility)
         VALUES ($1, $2, 'text', 'Siri ya Alice', 'private')`,
        [privatePostId, uidA],
      ),
    )
    const privateForB = await asRole('authenticated', uidB, () =>
      client.query(`SELECT id FROM public.posts WHERE id = $1`, [privatePostId]),
    )
    check('3.3: B cannot see A’s private post', privateForB.rowCount === 0)

    const likeResult = await asRole('authenticated', uidB, () =>
      client.query(
        `INSERT INTO public.reactions (post_id, user_id, emoji) VALUES ($1, $2, 'like') RETURNING user_id`,
        [postId, uidB],
      ),
    )
    check('3.4: B likes A’s post', likeResult.rowCount === 1)

    const likeCountForA = await asRole('authenticated', uidA, () =>
      client.query(`SELECT count(*)::int AS n FROM public.reactions WHERE post_id = $1 AND emoji = 'like'`, [
        postId,
      ]),
    )
    check('3.5: A sees the like', likeCountForA.rows[0].n === 1, `count=${likeCountForA.rows[0].n}`)

    const commentResult = await asRole('authenticated', uidB, () =>
      client.query(
        `INSERT INTO public.comments (post_id, author_id, text) VALUES ($1, $2, 'Nzuri sana') RETURNING id`,
        [postId, uidB],
      ),
    )
    check('3.6: B comments on A’s post', commentResult.rowCount === 1)

    const commentsForA = await asRole('authenticated', uidA, () =>
      client.query(`SELECT text FROM public.comments WHERE post_id = $1`, [postId]),
    )
    check(
      '3.7: A sees B’s comment',
      commentsForA.rowCount === 1 && commentsForA.rows[0].text === 'Nzuri sana',
    )

    const bookmarkResult = await asRole('authenticated', uidB, () =>
      client.query(
        `INSERT INTO public.bookmarks (user_id, ref_type, ref_id) VALUES ($1, 'post', $2) RETURNING id`,
        [uidB, postId],
      ),
    )
    check('3.8: B saves A’s post', bookmarkResult.rowCount === 1)

    const savedForB = await asRole('authenticated', uidB, () =>
      client.query(`SELECT ref_id FROM public.bookmarks WHERE user_id = $1`, [uidB]),
    )
    check('3.9: B sees own saved post', savedForB.rowCount === 1)

    const savedForA = await asRole('authenticated', uidA, () =>
      client.query(`SELECT ref_id FROM public.bookmarks WHERE user_id = $1`, [uidB]),
    )
    check('3.10: A cannot read B’s bookmarks', savedForA.rowCount === 0)

    /* ── Direct messages ───────────────────────────────────── */
    console.log('\n── 4. Direct messages ──')
    let conversationId = null
    const rpc = await asRole('authenticated', uidA, async () => {
      try {
        // The function RETURNS TABLE (conversation_id, title, created), so it
        // must be expanded with SELECT * — selecting it as a scalar yields the
        // whole composite record as text, not the conversation UUID.
        return await client.query(`SELECT * FROM public.create_direct_conversation($1)`, [uidB])
      } catch (err) {
        return { error: err }
      }
    })
    if (rpc.error) {
      check('4.1: create_direct_conversation RPC exists', false, rpc.error.message)
    } else {
      conversationId = rpc.rows?.[0]?.conversation_id
      check('4.1: A opens a direct conversation with B', Boolean(conversationId), String(conversationId))
    }

    if (conversationId) {
      const msg = await asRole('authenticated', uidA, () =>
        client.query(
          `INSERT INTO public.chat_messages (conversation_id, sender_id, text)
           VALUES ($1, $2, 'Habari Bob') RETURNING id`,
          [conversationId, uidA],
        ),
      )
      check('4.2: A sends B a direct message', msg.rowCount === 1)

      const inboxB = await asRole('authenticated', uidB, () =>
        client.query(`SELECT text FROM public.chat_messages WHERE conversation_id = $1`, [conversationId]),
      )
      check('4.3: B reads the message', inboxB.rowCount === 1 && inboxB.rows[0].text === 'Habari Bob')

      const strangerId = randomUUID()
      await client.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ($1, $2, '{}'::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [strangerId, `eve+${strangerId.slice(0, 8)}@example.test`],
      )
      const strangerRead = await asRole('authenticated', strangerId, () =>
        client.query(`SELECT id FROM public.chat_messages WHERE conversation_id = $1`, [conversationId]),
      )
      check('4.4: A third account cannot read the DM', strangerRead.rowCount === 0)
    }

    /* ── Anonymous surface (42501 / 064 intent) ────────────── */
    console.log('\n── 5. Anonymous access after migration 064 ──')
    // 064 leaves the posts table GRANT in place for anon, but 003's
    // posts_select_visible policy is TO authenticated — anon therefore gets
    // no error and zero rows. Asserting rows here would be asserting the
    // wrong contract; the real check is "grant present, RLS returns nothing".
    let anonPosts = null
    let anonPostsError = null
    try {
      anonPosts = await asRole('anon', null, () =>
        client.query(`SELECT id FROM public.posts LIMIT 1`),
      )
    } catch (err) {
      anonPostsError = err
    }
    check(
      '5.1: anon has a posts grant but RLS returns 0 rows (policy is authenticated-only)',
      !anonPostsError && anonPosts.rowCount === 0,
      anonPostsError?.message,
    )

    const anonFollowsDenied = await asRole('anon', null, () =>
      expectDenied(`SELECT follower_id FROM public.follows LIMIT 1`),
    )
    check('5.2: anon has no SELECT on follows (relation tables closed)', anonFollowsDenied)

    const anonReactionsDenied = await asRole('anon', null, () =>
      expectDenied(`SELECT user_id FROM public.reactions LIMIT 1`),
    )
    check('5.3: anon has no SELECT on reactions', anonReactionsDenied)

    /* ── Hosted-drift objects used by repositories ─────────── */
    console.log('\n── 6. Objects the repositories call ──')
    const required = [
      ['message_reactions', 'table'],
      ['space_invites', 'table'],
      ['chat_group_settings', 'table'],
      ['profile_phones', 'table'],
    ]
    for (const [name, kind] of required) {
      const reg = await client.query(`SELECT to_regclass($1) AS oid`, [`public.${name}`])
      check(`6.x: public.${name} exists`, reg.rows[0].oid !== null, kind)
    }

    const rpcs = [
      // Every RPC the live repositories / services call (src/**). If one of
      // these is missing from the migration chain, the corresponding feature
      // fails at runtime with PGRST202, so this is the schema contract.
      'notify_user',
      'ensure_profile',
      'create_direct_conversation',
      'chat_my_read_states',
      'chat_read_receipts',
      'chat_group_can',
      'chat_group_add_member',
      'chat_group_set_member',
      'chat_group_join',
      'chat_group_leave',
      'chat_group_transfer_ownership',
      'chat_group_public_listings',
      'lookup_contact_phone',
      'lookup_contact_phones',
      'set_my_phone',
      'clear_my_phone',
      'phone_hmac',
      'contact_friend_state',
      'contact_message_gate',
      'private_channel_list_posts',
      'private_channel_can_interact_post',
      'private_channel_list_comments',
      'private_channel_can_publish',
      'private_channel_create_post',
      'private_channel_can_manage_post',
      'private_channel_edit_post',
      'private_channel_set_pin',
      'private_channel_can_schedule',
      'private_channel_unlink_post',
      'private_channel_list_media',
      'private_channel_get_media_request',
      'private_channel_get_publishing',
      'private_channel_request_media_distribution',
      'private_channel_set_global_media',
      'private_channel_set_publishing',
      'private_channel_create_invite',
      'private_channel_accept_invite',
      'private_channel_block_member',
      'private_channel_unblock_member',
      'private_channel_read_post',
      'private_channel_get_access',
      'private_channel_get_identity_mode',
      'private_channel_list_audit',
      'private_channel_list_blocks',
      'private_channel_list_followers',
      'private_channel_list_featured_posts',
      'private_channel_log_audit',
      'private_channel_set_engagement',
      'private_channel_set_featured_post',
      'private_channel_set_identity_mode',
      'private_channel_set_team_permissions',
      'community_clear_draft',
      'community_file_dispute',
      'community_get_config',
      'community_get_draft',
      'community_get_learning',
      'community_list_versions',
      'community_list_disputes',
      'community_publish_config',
      'community_resolve_dispute',
      'community_restore_version',
      'community_save_draft',
      'community_set_config',
      'community_set_emergency',
      'community_transfer_ownership',
      'relay_message',
      'register_relay_provider',
      'get_mutual_friends',
      'get_interaction_score',
      'get_relationship_strength',
    ]
    for (const rpcName of rpcs) {
      const found = await client.query(
        `SELECT count(*)::int AS n FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname = $1`,
        [rpcName],
      )
      check(`6.x: RPC ${rpcName} exists`, found.rows[0].n > 0)
    }

    // Authenticated grants on the two tables the hosted project denies.
    for (const table of ['chat_group_settings', 'profile_phones']) {
      const acl = await client.query(
        `SELECT has_table_privilege('authenticated', $1, 'SELECT') AS sel,
                has_table_privilege('authenticated', $1, 'INSERT') AS ins`,
        [`public.${table}`],
      )
      check(
        `6.x: authenticated SELECT/INSERT on ${table}`,
        acl.rows[0].sel && acl.rows[0].ins,
        `SELECT=${acl.rows[0].sel} INSERT=${acl.rows[0].ins}`,
      )
    }

    /* ── Migration 080 RPC behaviour ───────────────────────── */
    console.log('\n── 7. Live RPC contracts added by 080 ──')
    // State at this point: B liked and commented on A's public post, so the
    // pair has 2 interactions. No follows exist yet.
    const isoScore = await asRole('authenticated', uidA, () =>
      client.query(`SELECT public.get_interaction_score($1, $2) AS s`, [uidA, uidB]),
    )
    check(
      '7.1: get_interaction_score counts reactions + comments (2/50 = 0.04)',
      Math.abs(Number(isoScore.rows[0].s) - 0.04) < 1e-9,
      `got ${isoScore.rows[0].s}`,
    )

    const isoScoreStranger = await asRole('authenticated', uidA, () => {
      const other = randomUUID()
      return client.query(`SELECT public.get_interaction_score($1, $2) AS s`, [uidA, other])
    })
    check(
      '7.2: get_interaction_score refuses non-parties (returns 0)',
      Number(isoScoreStranger.rows[0].s) === 0,
      `got ${isoScoreStranger.rows[0].s}`,
    )

    const strengthNoFollow = await asRole('authenticated', uidA, () =>
      client.query(`SELECT public.get_relationship_strength($1, $2) AS s`, [uidA, uidB]),
    )
    check(
      '7.3: get_relationship_strength without follows = half the interaction score',
      Math.abs(Number(strengthNoFollow.rows[0].s) - 0.02) < 1e-9,
      `got ${strengthNoFollow.rows[0].s}`,
    )

    // Mutual accepted follows, written directly as postgres (RLS bypassed).
    await client.query(
      `INSERT INTO public.follows (follower_id, followee_id, status)
       VALUES ($1, $2, 'accepted'), ($2, $1, 'accepted')
       ON CONFLICT (follower_id, followee_id) DO UPDATE SET status = 'accepted'`,
      [uidA, uidB],
    )

    const mutual = await asRole('authenticated', uidA, () =>
      client.query(`SELECT * FROM public.get_mutual_friends($1)`, [uidA]),
    )
    check(
      '7.4: get_mutual_friends returns the mutual follow with "userId"',
      mutual.rowCount === 1 && mutual.rows[0].userId === uidB,
      `rows=${mutual.rowCount} userId=${mutual.rows[0]?.userId}`,
    )

    const strengthMutual = await asRole('authenticated', uidA, () =>
      client.query(`SELECT public.get_relationship_strength($1, $2) AS s`, [uidA, uidB]),
    )
    check(
      '7.5: get_relationship_strength with mutual follows = 0.5 + half interaction',
      Math.abs(Number(strengthMutual.rows[0].s) - 0.52) < 1e-9,
      `got ${strengthMutual.rows[0].s}`,
    )

    const identityMode = await asRole('authenticated', uidA, () =>
      client.query(`SELECT public.private_channel_get_identity_mode($1) AS m`, [randomUUID()]),
    )
    check(
      '7.6: private_channel_get_identity_mode defaults to personal for unknown space',
      identityMode.rows[0].m === 'personal',
      `got ${identityMode.rows[0].m}`,
    )

    const cleared = await asRole('authenticated', uidA, () =>
      client.query(`SELECT public.community_clear_draft($1) AS r`, [randomUUID()]),
    )
    check(
      '7.7: community_clear_draft returns {ok, cleared} for the caller',
      cleared.rows[0].r?.ok === true && cleared.rows[0].r?.cleared === false,
      JSON.stringify(cleared.rows[0].r),
    )

    const anonExecuteDenied = await asRole('anon', null, () =>
      expectDenied(`SELECT public.get_mutual_friends($1)`, [uidA]),
    )
    check('7.8: anon cannot execute the 080 RPCs', anonExecuteDenied)
  }
} catch (err) {
  console.error('\nFATAL:', err)
  failed++
} finally {
  if (client) await client.end().catch(() => {})
  await pgServer.stop().catch(() => {})
  try {
    rmSync(dataDir, { recursive: true, force: true })
  } catch {}
}

console.log(`\n═══ RESULTS: ${passed}/${passed + failed} passed, ${failed} failed ═══`)
if (failures.length) console.log(`Failed: ${failures.join(' | ')}`)
process.exit(failed ? 1 : 0)
