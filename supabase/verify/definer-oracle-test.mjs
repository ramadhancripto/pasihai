// Regression for 072: SECURITY DEFINER lookups cannot be used as oracles about OTHER users.
// Usage: node supabase/verify/definer-oracle-test.mjs <db>   (local Postgres only)
import pg from 'pg'
import { randomUUID } from 'node:crypto'
const db = new pg.Client({ host: '127.0.0.1', port: Number(process.env.PG_PORT || 54329), user: 'postgres', database: process.argv[2] || 'pasihai_verify' })
await db.connect()
let pass = 0, fail = 0
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + String(d).slice(0, 140) : ''}`) }
const user = async (t) => { const id = randomUUID(); await db.query(`INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ($1,$2,$3)`, [id, `${t}-${id.slice(0, 6)}@t.local`, JSON.stringify({ username: `${t}_${id.slice(0, 6)}` })]); return id }
const as = async (uid, sql, p = []) => { await db.query('BEGIN'); try { await db.query('SET LOCAL ROLE authenticated'); await db.query(`SELECT set_config('request.jwt.claim.sub',$1,true)`, [uid]); const r = await db.query(sql, p); await db.query('COMMIT'); return { ok: true, rows: r.rows } } catch (e) { await db.query('ROLLBACK'); return { ok: false, code: e.code, msg: e.message } } }
const X = await user('xena'), A = await user('ali'), B = await user('bibi')
await db.query(`INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2)`, [A, B])
let r = await as(X, `SELECT public.ensure_profile($1)`, [A]); check('ensure_profile(mtu mwingine) inakataliwa (42501)', !r.ok && r.code === '42501', r.msg)
r = await as(X, `SELECT public.ensure_profile($1)`, [randomUUID()]); check('ensure_profile(uuid isiyojulikana) haifichui kama akaunti ipo (42501, si "haipo")', !r.ok && r.code === '42501', r.msg)
r = await as(X, `SELECT (public.ensure_profile($1)).user_id AS u`, [X]); check('ensure_profile(mimi) inafanya kazi', r.ok && r.rows[0].u === X, r.msg)
r = await as(X, `SELECT public.is_blocked_by($1,$2) AS v`, [B, A]); check('is_blocked_by(watu wengine) inakataliwa — hakuna oracle ya "nani amemzuia nani"', !r.ok && r.code === '42501', r.msg)
r = await as(X, `SELECT public.is_blocked_pair($1,$2) AS v`, [A, B]); check('is_blocked_pair(watu wengine) inakataliwa', !r.ok && r.code === '42501', r.msg)
r = await as(B, `SELECT public.is_blocked_by($1,$2) AS v`, [B, A]); check('mhusika (B) anauliza kuhusu yeye mwenyewe → jibu sahihi (true)', r.ok && r.rows[0].v === true, r.msg)
r = await as(A, `SELECT public.is_blocked_pair($1,$2) AS v`, [A, X]); check('mhusika (A) na X → false (hakuna block)', r.ok && r.rows[0].v === false, r.msg)
const sp = (await db.query(`SELECT proconfig FROM pg_proc WHERE oid='public.is_blocked_pair(uuid,uuid)'::regprocedure`)).rows[0].proconfig
check("is_blocked_pair search_path = ''", JSON.stringify(sp) === '["search_path=\\"\\""]', JSON.stringify(sp))
await db.end()
console.log(`\nRESULTS: ${pass}/${pass + fail} passed`)
process.exit(fail ? 1 : 0)
