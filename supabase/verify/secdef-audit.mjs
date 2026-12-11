// Inventory of every SECURITY DEFINER function (any schema owned by the migrations: public, storage helpers)
// from pg_catalog of a LOCAL database built from the migration chain. Read-only. Usage:
//   node supabase/verify/secdef-audit.mjs [db] > docs/PASIHAI_SECURITY_DEFINER_AUDIT.md
import pg from 'pg'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
const db = new pg.Client({ host: '127.0.0.1', port: Number(process.env.PG_PORT || 54329), user: 'postgres', database: process.argv[2] || 'pasihai_verify' })
await db.connect()
await db.query('BEGIN TRANSACTION READ ONLY')
const rows = (await db.query(`
  SELECT n.nspname AS schema, p.proname AS name, p.oid::regprocedure::text AS sig,
         p.prorettype = 'trigger'::regtype AS trigger_only, p.prosrc AS body, p.proconfig AS config,
         pg_get_userbyid(p.proowner) AS owner, p.provolatile AS volatility,
         has_function_privilege('anon', p.oid, 'EXECUTE') AS x_anon,
         has_function_privilege('authenticated', p.oid, 'EXECUTE') AS x_auth,
         has_function_privilege('service_role', p.oid, 'EXECUTE') AS x_service,
         EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE') AS x_public,
         (SELECT string_agg(DISTINCT c.relname, ', ') FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid WHERE t.tgfoid = p.oid AND NOT t.tgisinternal) AS on_tables
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE p.prosecdef AND n.nspname IN ('public') ORDER BY 2, 3`)).rows
await db.query('ROLLBACK'); await db.end()
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : /\.(jsx?|mjs)$/.test(e.name) ? [path.join(d, e.name)] : [])
const src = walk('src').map((f) => fs.readFileSync(f, 'utf8')).join('\n')
const AUTH = /auth\.uid\(\)|auth\.role\(\)|auth\.jwt\(\)|request\.jwt\.claim|current_profile_id|private_channel_can_[a-z_]+\(|chat_group_is_active|chat_group_can|space_member_can_manage|is_space_member|private_channel_[a-z_]*visible/i
const VALID = /RAISE\s+EXCEPTION|IS NULL THEN|char_length|length\(|NOT IN \(|<> ALL|= ANY|CASE\s+p_|IF NOT /i
const WRITES = /\b(INSERT\s+INTO|UPDATE\s+public\.|UPDATE\s+[a-z_]+\s+SET|DELETE\s+FROM)/i
const out = []
const say = (s = '') => out.push(s)
say('# PasiHai — SECURITY DEFINER function audit (generated)')
say(`Generated from \`pg_catalog\` of a local database built from the full migration chain (${new Date().toISOString().slice(0, 10)}), inside a READ ONLY transaction. Regenerate: \`node supabase/verify/secdef-audit.mjs\`.`)
say('')
say('**Columns.** *API* = callable through PostgREST `/rpc` (non-trigger and EXECUTE for anon/authenticated). *Auth check* = body references `auth.uid()`/role or a membership predicate. *Validation* = explicit RAISE / NULL / length / whitelist checks. *search_path* = pinned to `\'\'` (safe) or other. *Risk* is a mechanical first pass; every non-LOW row was then reviewed by hand (§2).')
say('')
say('| # | Function | Trigger-only (tables) | anon | auth | service | PUBLIC | API | App calls | Auth check | Validation | Writes | search_path | Risk |')
say('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |')
let i = 0
const flagged = []
for (const r of rows) {
  const sp = (r.config || []).find((c) => c.startsWith('search_path=')) || 'NOT SET'
  const api = !r.trigger_only && (r.x_anon || r.x_auth)
  const calls = new RegExp(`rpc\\(\\s*['"\`]${r.name}['"\`]`).test(src)
  const auth = AUTH.test(r.body), valid = VALID.test(r.body), writes = WRITES.test(r.body)
  let risk = 'LOW'
  if (sp === 'NOT SET') risk = 'HIGH'
  else if (api && writes && !auth) risk = 'HIGH'
  else if (api && r.x_anon && writes) risk = 'HIGH'
  else if (api && !auth) risk = 'MEDIUM'
  else if (api && r.x_anon) risk = 'MEDIUM'
  if (risk !== 'LOW') flagged.push({ ...r, risk, api, auth, writes })
  const y = (b) => (b ? 'yes' : '—')
  say(`| ${++i} | \`${r.sig}\` | ${r.trigger_only ? `yes (${r.on_tables || 'not attached'})` : '—'} | ${y(r.x_anon)} | ${y(r.x_auth)} | ${y(r.x_service)} | ${y(r.x_public)} | ${y(api)} | ${y(calls)} | ${y(auth)} | ${y(valid)} | ${y(writes)} | ${sp === "search_path=\"\"" ? "''" : sp.replace('search_path=', '')} | ${risk} |`)
}
say('')
say(`**Totals:** ${rows.length} SECURITY DEFINER functions · trigger-only ${rows.filter((r) => r.trigger_only).length} · API-callable ${rows.filter((r) => !r.trigger_only && (r.x_anon || r.x_auth)).length} · anon-callable (non-trigger) ${rows.filter((r) => !r.trigger_only && r.x_anon).length} · search_path not pinned ${rows.filter((r) => !(r.config || []).some((c) => c.startsWith('search_path='))).length} · flagged for review ${flagged.length}`)
fs.writeFileSync(path.join(os.tmpdir(), 'secdef-flagged.json'), JSON.stringify(flagged.map((f) => ({ sig: f.sig, risk: f.risk, anon: f.x_anon, api: f.api, auth: f.auth, writes: f.writes, body: f.body })), null, 1))
console.log(out.join('\n'))
