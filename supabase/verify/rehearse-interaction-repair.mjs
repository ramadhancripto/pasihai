// Run only against a fresh, disposable PostgreSQL server on IPv4 loopback.
// Creates schema and synthetic verification data only; never drops a database.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const [database, portText] = process.argv.slice(2)
if (!/^pasihai_stage_[a-z0-9_]{1,35}$/.test(database || '') || !/^\d{2,5}$/.test(portText || '')) {
  throw new Error('Usage: node supabase/verify/rehearse-interaction-repair.mjs pasihai_stage_<unique> <loopback-port>')
}
const client = new pg.Client({ host: '127.0.0.1', port: Number(portText), database, user: 'postgres', ssl: false,
  connectionTimeoutMillis: 5000 })
const readSql = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const steps = ['081_hosted_chat_DEPLOYMENT_PROPOSED.sql', '082_hosted_interactions_DEPLOYMENT_PROPOSED.sql',
  '083_hosted_realtime_DEPLOYMENT_PROPOSED.sql']
const baseline = readdirSync(fileURLToPath(new URL('../migrations/', import.meta.url)))
  .filter((name) => /^\d{3}[a-z]?_.+\.sql$/.test(name) && Number(name.slice(0, 3)) <= 42).sort()
const scalar = async (sql, values) => Object.values((await client.query(sql, values)).rows[0])[0]
async function asUser(user, work) {
  await client.query('BEGIN')
  try {
    await client.query('SET LOCAL ROLE authenticated')
    await client.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, role: 'authenticated' })])
    return await work()
  } finally {
    await client.query('ROLLBACK')
  }
}

await client.connect()
try {
  const safe = await scalar(`SELECT current_database() = $1 AND inet_server_addr() = '127.0.0.1'::inet
    AND NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname IN ('auth','storage','supabase_migrations'))
    AND NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r','p','v','m','f'))`, [database])
  assert.equal(safe, true, 'Refusing anything except an empty loopback database.')
  await client.query('CREATE SCHEMA IF NOT EXISTS extensions; CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions')
  await client.query(readSql('./supabase-shim.sql'))
  await client.query('CREATE PUBLICATION supabase_realtime')
  for (const file of baseline) {
    try { await client.query(readSql(`../migrations/${file}`)) }
    catch (error) { throw new Error(`Baseline ${file}: ${error.message}`, { cause: error }) }
  }
  for (const file of steps) {
    try { await client.query(readSql(`../fixes/${file}`)); console.log(`APPLIED (local only): ${file}`) }
    catch (error) { throw new Error(`Repair ${file}: ${error.message}`, { cause: error }) }
  }
  assert.equal(await scalar(`SELECT NOT has_column_privilege('authenticated','public.chat_participants','last_read_at','SELECT')
    AND NOT has_function_privilege('anon','public.create_direct_conversation(uuid)','EXECUTE')
    AND NOT has_function_privilege('anon','public.private_channel_can_interact_post(uuid,text)','EXECUTE')
    AND NOT has_function_privilege('anon','public.private_channel_list_comments(uuid)','EXECUTE')
    AND count(*) = 2 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public'
      AND tablename IN ('chat_messages','notifications')`), true)
  // Seed only new synthetic identities in this newly created rehearsal schema.
  const a = randomUUID(), b = randomUUID(), outsider = randomUUID()
  for (const [id, name] of [[a, 'rehearsala'], [b, 'rehearsalb'], [outsider, 'rehearsalc']]) {
    await client.query('INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,$2,$3)',
      [id, `${name}@example.invalid`, JSON.stringify({ username: name, display_name: name })])
  }
  const hidden = await scalar("INSERT INTO public.posts(author_id, kind, text, visibility) VALUES ($1,'text','private fixture','private') RETURNING id", [a])
  const published = await scalar("INSERT INTO public.posts(author_id, kind, text, visibility) VALUES ($1,'text','public fixture','public') RETURNING id", [a])
  await asUser(b, async () => {
    assert.equal(await scalar('SELECT count(*)::int FROM public.posts WHERE id=$1', [hidden]), 0)
    assert.equal(await scalar('SELECT count(*)::int FROM public.posts WHERE id=$1', [published]), 1)
    assert.equal((await scalar("SELECT public.private_channel_can_interact_post($1,'comment')", [published])).code, 'not_private')
    await client.query("INSERT INTO public.comments(post_id,author_id,text,idempotency_key) VALUES ($1,$2,'synthetic comment',$3)", [published,b,randomUUID()])
    await client.query("INSERT INTO public.reactions(post_id,user_id,emoji) VALUES ($1,$2,'like')", [published,b])
    await client.query('DELETE FROM public.reactions WHERE post_id=$1 AND user_id=$2', [published,b])
    await client.query('SAVEPOINT denied_private_comment')
    await assert.rejects(client.query("INSERT INTO public.comments(post_id,author_id,text) VALUES ($1,$2,'not allowed')", [hidden,b]), { code: '42501' })
    await client.query('ROLLBACK TO SAVEPOINT denied_private_comment')
  })
  await asUser(a, async () => {
    const conversation = await scalar('SELECT conversation_id FROM public.create_direct_conversation($1)', [b])
    const id = randomUUID()
    await client.query("INSERT INTO public.chat_messages(conversation_id,sender_id,text,client_id) VALUES ($1,$2,'first message',$3)", [conversation,a,id])
    await client.query('SAVEPOINT duplicate_message')
    await assert.rejects(client.query("INSERT INTO public.chat_messages(conversation_id,sender_id,text,client_id) VALUES ($1,$2,'duplicate',$3)", [conversation,a,id]), { code: '23505' })
    await client.query('ROLLBACK TO SAVEPOINT duplicate_message')
    await client.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: outsider, role: 'authenticated' })])
    assert.equal(await scalar('SELECT count(*)::int FROM public.chat_messages WHERE conversation_id=$1', [conversation]), 0)
    assert.equal(await scalar('SELECT count(*)::int FROM public.chat_read_receipts($1)', [conversation]), 0)
    await client.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: b, role: 'authenticated' })])
    assert.equal(await scalar('SELECT conversation_id FROM public.create_direct_conversation($1)', [a]), conversation)
    assert.equal(await scalar('SELECT count(*)::int FROM public.chat_messages WHERE conversation_id=$1 AND client_id=$2', [conversation,id]), 1)
    await client.query("INSERT INTO public.chat_messages(conversation_id,sender_id,text,client_id) VALUES ($1,$2,'reply',$3)", [conversation,b,randomUUID()])
    await client.query('INSERT INTO public.follows(follower_id,followee_id) VALUES ($1,$2)', [b,a])
    await client.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: a, role: 'authenticated' })])
    assert.equal(await scalar('SELECT count(*)::int FROM public.chat_messages WHERE conversation_id=$1', [conversation]), 2)
    const notice = await scalar("SELECT id FROM public.notifications WHERE actor_id=$1 AND user_id=$2 AND type='follow'", [b,a])
    assert.ok(notice)
    await client.query('UPDATE public.notifications SET read_at=now() WHERE id=$1', [notice])
    assert.equal(await scalar('SELECT read_at IS NOT NULL FROM public.notifications WHERE id=$1', [notice]), true)
  })
  console.log('PASS: isolated PostgreSQL+shim staging assertions (not hosted Supabase or a Realtime delivery test).')
} finally {
  await client.end()
}
