// Regression: kila function inayoitwa moja kwa moja na RLS policy lazima iwe na
// EXECUTE kwa kila role ambayo policy inaihusu (na ambayo ina haki ya jedwali kwa
// amri hiyo). Vinginevyo PostgreSQL inakataa query NZIMA ("permission denied for
// function ...") hata kama policy nyingine ingeruhusu — hili ndilo kosa ambalo ACL
// block ya fixes/082 ingesababisha kwa is_space_member.
//
// Utegemezi unasomwa kutoka pg_depend (policy → pg_proc), si kwa regex.
// Kikomo: kiwango kimoja tu (function ya INVOKER inayoita nyingine haifuatiliwi;
// SECURITY DEFINER inaendesha kama mmiliki, hivyo haihitaji kufuatiliwa).
//
// Usage: node supabase/verify/policy-helper-grants-test.mjs <db>   (local Postgres only)
import pg from 'pg'

const db = new pg.Client({
  host: '127.0.0.1',
  port: Number(process.env.PG_PORT || 54329),
  user: 'postgres',
  password: process.env.PGPASSWORD || 'postgres',
  database: process.argv[2] || 'pasihai_verify',
})
await db.connect()

const { rows } = await db.query(`
  WITH pol AS (
    SELECT p.oid, p.polname, c.oid AS relid, c.relname, p.polcmd,
           CASE WHEN p.polroles = '{0}'::oid[] THEN ARRAY['anon','authenticated']
                ELSE ARRAY(SELECT r.rolname::text FROM pg_roles r WHERE r.oid = ANY(p.polroles)
                           AND r.rolname IN ('anon','authenticated')) END AS roles
    FROM pg_policy p
    JOIN pg_class c ON c.oid = p.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('public', 'storage')
  ),
  dep AS (
    SELECT DISTINCT pol.*, d.refobjid AS fn
    FROM pol
    JOIN pg_depend d ON d.classid = 'pg_policy'::regclass AND d.objid = pol.oid
                     AND d.refclassid = 'pg_proc'::regclass
  )
  SELECT dep.relname, dep.polname, dep.polcmd, r.role,
         dep.fn::regprocedure::text AS fn,
         has_function_privilege(r.role, dep.fn, 'EXECUTE') AS can_exec
  FROM dep
  CROSS JOIN LATERAL unnest(dep.roles) AS r(role)
  WHERE (
    (dep.polcmd IN ('r','*') AND has_table_privilege(r.role, dep.relid, 'SELECT')) OR
    (dep.polcmd IN ('a','*') AND has_table_privilege(r.role, dep.relid, 'INSERT')) OR
    (dep.polcmd IN ('w','*') AND has_table_privilege(r.role, dep.relid, 'UPDATE')) OR
    (dep.polcmd IN ('d','*') AND has_table_privilege(r.role, dep.relid, 'DELETE'))
  )
  ORDER BY 1, 2, 4, 5
`)

const broken = rows.filter((r) => !r.can_exec)
const checked = new Set(rows.map((r) => `${r.relname}.${r.polname}/${r.role}/${r.fn}`)).size
console.log(`policy→function edges checked: ${checked}`)
for (const b of broken) {
  console.log(`FAIL  ${b.role} cannot EXECUTE ${b.fn} — used by policy "${b.polname}" on ${b.relname} (cmd ${b.polcmd})`)
}
await db.end()
console.log(`\nRESULTS: ${broken.length === 0 ? '1/1' : '0/1'} passed  (${broken.length} broken policy helper grant(s))`)
process.exit(broken.length ? 1 : 0)
