// Regression for 072 + 081: SECURITY DEFINER lookups cannot be used as oracles about OTHER users.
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

// ── 081: is_space_member haiwezi kutumika kuorodhesha wanachama wa space za watu wengine
const asRole = async (role, sql, p = []) => { await db.query('BEGIN'); try { await db.query(`SET LOCAL ROLE ${role}`); const r = await db.query(sql, p); await db.query('COMMIT'); return { ok: true, rows: r.rows } } catch (e) { await db.query('ROLLBACK'); return { ok: false, code: e.code, msg: e.message } } }
const S = randomUUID()
await db.query(`INSERT INTO public.spaces (id, creator_id, name, slug, type) VALUES ($1,$2,'Oracle test',$3,'community')`, [S, A, `oracle-${S.slice(0, 8)}`])
await db.query(`INSERT INTO public.space_members (space_id, user_id, role, status) VALUES ($1,$2,'member','active') ON CONFLICT DO NOTHING`, [S, A])
r = await as(X, `SELECT public.is_space_member($1,$2) AS v`, [S, A]); check('is_space_member(space, mtu mwingine) kwa authenticated → 42501', !r.ok && r.code === '42501', r.msg)
r = await as(X, `SELECT public.is_space_member($1) AS v`, [S]); check('is_space_member(space) kwa asiye mwanachama → false', r.ok && r.rows[0].v === false, r.msg)
r = await as(A, `SELECT public.is_space_member($1) AS v`, [S]); check('is_space_member(space) kwa mwanachama → true', r.ok && r.rows[0].v === true, r.msg)
r = await as(A, `SELECT public.is_space_member($1,$2) AS v`, [S, A]); check('is_space_member(space, mimi) → true', r.ok && r.rows[0].v === true, r.msg)
r = await asRole('anon', `SELECT public.is_space_member($1,$2) AS v`, [S, A]); check('anon is_space_member(space, mtu) → 42501 (GUC role inaonekana ndani ya DEFINER)', !r.ok && r.code === '42501', r.msg)
r = await asRole('anon', `SELECT public.is_space_member($1) AS v`, [S]); check('anon is_space_member(space) → false (Public Preview RLS bado inafanya kazi)', r.ok && r.rows[0].v === false, r.msg)
r = await asRole('service_role', `SELECT public.is_space_member($1,$2) AS v`, [S, A]); check('service_role is_space_member(space, mtu) → true (backend inaruhusiwa)', r.ok && r.rows[0].v === true, r.msg)
r = await as(A, `SELECT count(*)::int AS n FROM public.spaces WHERE id = $1`, [S]); check('RLS ya spaces bado inamwona mwanachama (policy path haijavunjika)', r.ok && r.rows[0].n === 1, r.msg)
const ism = (await db.query(`SELECT proconfig, prosecdef, has_function_privilege('anon', oid, 'EXECUTE') AS anon_x FROM pg_proc WHERE oid='public.is_space_member(uuid,uuid)'::regprocedure`)).rows[0]
check("is_space_member: SECURITY DEFINER + search_path = '' + anon EXECUTE (064) imehifadhiwa", ism.prosecdef && JSON.stringify(ism.proconfig) === '["search_path=\\"\\""]' && ism.anon_x, JSON.stringify(ism))
const trg = (await db.query(`SELECT p.oid::regprocedure::text AS f FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.prorettype='pg_catalog.trigger'::regtype
    AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))`)).rows
check('hakuna trigger function ya public yenye EXECUTE kwa anon/authenticated', trg.length === 0, trg.map((t) => t.f).join(', '))
await db.end()
console.log(`\nRESULTS: ${pass}/${pass + fail} passed`)
process.exit(fail ? 1 : 0)
