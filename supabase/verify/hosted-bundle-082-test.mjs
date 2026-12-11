// Behavior test ya bundle supabase/fixes/082_hosted_interactions_DEPLOYMENT_PROPOSED.sql
// juu ya baseline inayoiga hosted (migrations ≤044). Inathibitisha:
//   • regression ya owner-posting kwenye Private Channel imerekebishwa
//     (owner anaunda channel, anakuwa owner, anabadilisha config, anachapisha);
//   • mwanachama/mgeni/anon hawawezi kupita njia hizo;
//   • notifications haziwezi kuingizwa moja kwa moja na client (notify_user tu);
//   • RLS helper is_space_member bado inaitwa na anon/authenticated bila kosa
//     la "permission denied for function" (ACL block haijavunja RLS);
//   • is_space_member si oracle ya uanachama wa watu wengine.
//
// Usage (local Postgres pekee — HII SI hosted Supabase):
//   node scripts/with-rehearsal-db.mjs --up-to 044 \
//     --extra supabase/fixes/082_hosted_interactions_DEPLOYMENT_PROPOSED.sql \
//     -- node supabase/verify/hosted-bundle-082-test.mjs '{db}'
import pg from 'pg'
import { randomUUID } from 'crypto'

const db = new pg.Client({
  host: '127.0.0.1',
  port: Number(process.env.PG_PORT || 54329),
  user: 'postgres',
  password: process.env.PGPASSWORD || 'postgres',
  database: process.argv[2] || 'pasihai_verify',
})
await db.connect()

let pass = 0
let fail = 0
const check = (n, ok, d = '') => {
  ok ? pass++ : fail++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + String(d).slice(0, 160) : ''}`)
}

const user = async (t) => {
  const id = randomUUID()
  await db.query(`INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ($1,$2,$3)`, [
    id,
    `${t}-${id.slice(0, 6)}@t.local`,
    JSON.stringify({ username: `${t}_${id.slice(0, 6)}` }),
  ])
  return id
}

const run = async (role, uid, sql, p = []) => {
  await db.query('BEGIN')
  try {
    await db.query(`SET LOCAL ROLE ${role}`)
    if (uid) await db.query(`SELECT set_config('request.jwt.claim.sub',$1,true)`, [uid])
    const r = await db.query(sql, p)
    await db.query('COMMIT')
    return { ok: true, rows: r.rows, count: r.rowCount }
  } catch (e) {
    await db.query('ROLLBACK')
    return { ok: false, code: e.code, msg: e.message }
  }
}
const as = (uid, sql, p) => run('authenticated', uid, sql, p)
const anon = (sql, p) => run('anon', null, sql, p)

const O = await user('owner')
const M = await user('member')
const X = await user('outsider')
const ch = randomUUID()
const slug = `pc-${ch.slice(0, 8)}`

// 1. Owner anaunda Private Channel (kama createSpace ya client: INSERT bila RETURNING).
let r = await as(O, `INSERT INTO public.spaces (id, creator_id, name, slug, type, visibility, private_config)
                     VALUES ($1,$2,'PC',$3,'channel','private',$4::jsonb)`,
  [ch, O, slug, JSON.stringify({ publishAuthority: 'owner_admins' })])
check('owner creates private channel (spaces insert)', r.ok, r.msg)

// 2. Bootstrap ya 063: muundaji anajiweka owner mara moja.
r = await as(O, `INSERT INTO public.space_members (space_id, user_id, role, status) VALUES ($1,$2,'owner','active')`, [ch, O])
check('creator bootstraps owner membership', r.ok, r.msg)

// 3. Mgeni hawezi kujifanya owner wa channel asiyoiunda.
r = await as(X, `INSERT INTO public.space_members (space_id, user_id, role, status) VALUES ($1,$2,'owner','active')`, [ch, X])
check('outsider cannot self-insert as owner', !r.ok, r.code)
r = await as(X, `INSERT INTO public.space_members (space_id, user_id, role, status) VALUES ($1,$2,'member','active')`, [ch, X])
check('outsider cannot self-activate into private channel', !r.ok, r.code)

// 4. Bootstrap haiwezi kurudiwa: muundaji akiwa tayari owner, hakuna "owner wa pili" kupitia njia hiyo.
r = await as(O, `INSERT INTO public.space_members (space_id, user_id, role, status) VALUES ($1,$2,'owner','active')`, [ch, X])
check('owner cannot grant owner role to another user', !r.ok, r.code)

// 5. Owner anabadilisha private_config (supabaseSpacesRepository.updatePrivateConfig).
r = await as(O, `UPDATE public.spaces SET private_config = private_config || '{"accessPolicy":"invitation"}'::jsonb
                 WHERE id = $1 RETURNING private_config`, [ch])
check('owner updates private_config', r.ok && r.count === 1, r.msg || `rows=${r.count}`)
check('ownerFinalControl forced true', r.ok && r.rows[0]?.private_config?.ownerFinalControl === true,
  JSON.stringify(r.rows?.[0]?.private_config))

// 6. REGRESSION: owner anachapisha kwenye channel yake mwenyewe.
r = await as(O, `SELECT public.private_channel_create_post($1,'text','habari') AS res`, [ch])
const res = r.rows?.[0]?.res
check('owner can post to own private channel (082 regression)', r.ok && res?.ok === true, r.msg || JSON.stringify(res))
if (res?.ok) {
  const v = await as(O, `SELECT count(*)::int AS n FROM public.space_posts WHERE space_id = $1`, [ch])
  check('owner sees own channel post', v.ok && v.rows[0].n === 1, v.msg || JSON.stringify(v.rows))
  const xv = await as(X, `SELECT count(*)::int AS n FROM public.posts WHERE id = $1`, [res.postId])
  check('outsider cannot read private channel post', xv.ok && xv.rows[0].n === 0, xv.msg || JSON.stringify(xv.rows))
  const av = await anon(`SELECT count(*)::int AS n FROM public.posts WHERE id = $1`, [res.postId])
  check('anon cannot read private channel post', av.ok && av.rows[0].n === 0, av.msg || JSON.stringify(av.rows))
}

// 7. Mwanachama wa kawaida (seed kama postgres — fixture bypass).
await db.query(`INSERT INTO public.space_members (space_id, user_id, role, status) VALUES ($1,$2,'member','active')`, [ch, M])
r = await as(M, `UPDATE public.spaces SET private_config = '{}'::jsonb WHERE id = $1`, [ch])
check('member cannot change private_config', !r.ok || r.count === 0, r.code || `rows=${r.count}`)
r = await as(M, `SELECT public.private_channel_create_post($1,'text','jaribu') AS res`, [ch])
check('member cannot publish under owner_admins', r.ok ? r.rows[0].res?.ok === false : true,
  r.msg || JSON.stringify(r.rows?.[0]?.res))
r = await as(M, `INSERT INTO public.space_members (space_id, user_id, role, status) VALUES ($1,$2,'member','active')`, [ch, X])
check('member cannot add others to private channel', !r.ok, r.code)
r = await as(X, `SELECT public.private_channel_create_post($1,'text','jaribu') AS res`, [ch])
check('outsider cannot publish', r.ok ? r.rows[0].res?.ok === false : true, r.msg || JSON.stringify(r.rows?.[0]?.res))

// 8. anon hana EXECUTE kwa RPC ya kuchapisha.
r = await anon(`SELECT public.private_channel_create_post($1,'text','x')`, [ch])
check('anon cannot execute private_channel_create_post', !r.ok && r.code === '42501', r.code)

// 9. Notifications: INSERT ya moja kwa moja imefungwa.
r = await as(O, `INSERT INTO public.notifications (user_id, type, title) VALUES ($1,'system','spoof')`, [M])
check('authenticated cannot insert notifications directly', !r.ok && r.code === '42501', r.code)
r = await anon(`INSERT INTO public.notifications (user_id, type, title) VALUES ($1,'system','spoof')`, [M])
check('anon cannot insert notifications directly', !r.ok && r.code === '42501', r.code)
r = await as(M, `SELECT count(*)::int AS n FROM public.notifications WHERE user_id = $1`, [M])
check('user can still read own notifications', r.ok, r.msg)

// 10. RLS helpers bado zinaitwa bila "permission denied for function".
for (const t of ['spaces', 'space_members', 'space_posts', 'posts', 'notifications']) {
  const a = await anon(`SELECT count(*) FROM public.${t}`)
  check(`anon SELECT ${t} does not error`, a.ok || a.code !== '42883' && !/permission denied for function/.test(a.msg || ''),
    a.msg)
  const u = await as(X, `SELECT count(*) FROM public.${t}`)
  check(`authenticated SELECT ${t} does not error`, u.ok, u.msg)
}

// 11. is_space_member si oracle.
r = await as(X, `SELECT public.is_space_member($1,$2) AS v`, [ch, O])
check('outsider cannot probe another user membership', !r.ok && r.code === '42501', r.code || JSON.stringify(r.rows))
r = await as(O, `SELECT public.is_space_member($1) AS v`, [ch])
check('self membership check still works', r.ok && r.rows[0].v === true, r.msg || JSON.stringify(r.rows))
r = await anon(`SELECT public.is_space_member($1,$2) AS v`, [ch, O])
check('anon cannot probe membership', !r.ok || r.rows[0].v === false, r.code || JSON.stringify(r.rows))

await db.end()
console.log(`\nRESULTS: ${pass}/${pass + fail} passed  (local PostgreSQL 17 + shim, ≤044 + fixes/082)`)
process.exit(fail ? 1 : 0)
