// Regression for 068 (audit M-3/M-4): a function created AFTER the migration chain must not be
// executable by anon/PUBLIC, but must stay executable by authenticated. Local Postgres only.
// Usage: node supabase/verify/default-privileges-test.mjs <dbName>
import pg from 'pg'
const db = new pg.Client({ host: '127.0.0.1', port: Number(process.env.PG_PORT || 54329), user: 'postgres', database: process.argv[2] || 'pasihai_verify' })
await db.connect()
let pass = 0, fail = 0
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`) }
await db.query('BEGIN')
await db.query(`CREATE FUNCTION public.__probe_future_rpc() RETURNS int LANGUAGE sql SECURITY DEFINER SET search_path = '' AS 'select 1'`)
const r = (await db.query(`select has_function_privilege('anon','public.__probe_future_rpc()','EXECUTE') a, has_function_privilege('authenticated','public.__probe_future_rpc()','EXECUTE') u,
  exists (select 1 from aclexplode(coalesce((select proacl from pg_proc where oid='public.__probe_future_rpc()'::regprocedure), acldefault('f', 10))) x where x.grantee = 0) pub`)).rows[0]
check('new SECURITY DEFINER function: anon cannot EXECUTE', r.a === false)
check('new function: PUBLIC has no EXECUTE', r.pub === false)
check('new function: authenticated can EXECUTE', r.u === true)
await db.query('ROLLBACK')
for (const fn of ['contact_friend_state(uuid)', 'contact_message_gate(uuid)']) {
  const x = (await db.query(`select has_function_privilege('anon','public.${fn}','EXECUTE') a, has_function_privilege('authenticated','public.${fn}','EXECUTE') u`)).rows[0]
  check(`${fn}: anon no, authenticated yes`, x.a === false && x.u === true)
}
await db.end()
console.log(`\nRESULTS: ${pass}/${pass + fail} passed`)
process.exit(fail ? 1 : 0)
