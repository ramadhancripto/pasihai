// ══════════════════════════════════════════════════════════════
// PASIHAI — compare a hosted schema snapshot with the local migration chain
//
// Usage:
//   node supabase/verify/hosted-schema-compare.mjs [hosted-snapshot.json] [localDb]
//     hosted-snapshot.json : the JSON cell produced by HOSTED_READONLY_SCHEMA_COMPARE.sql
//                            on the hosted project (default supabase/verify/hosted-snapshot.json)
//     localDb              : local database with migrations 001…064 (default pasihai_verify)
//
// Connects ONLY to the local Postgres (127.0.0.1). It never contacts the hosted project.
// Output: a Markdown report on stdout (missing / extra / different objects, and for each
// missing object the local migration that creates it).
// ══════════════════════════════════════════════════════════════
import pg from 'pg'
import { readFileSync, readdirSync } from 'node:fs'

const hostedPath = process.argv[2] || 'supabase/verify/hosted-snapshot.json'
const localDb = process.argv[3] || 'pasihai_verify'
const HOST = process.env.PG_HOST || '127.0.0.1'
if (!['127.0.0.1', 'localhost'].includes(HOST)) throw new Error(`Refusing non-local host ${HOST}`)

const parseSnapshot = (text) => {
  const t = text.trim()
  const start = t.indexOf('{')
  return JSON.parse(t.slice(start, t.lastIndexOf('}') + 1))
}
const hosted = parseSnapshot(readFileSync(hostedPath, 'utf8'))

const sqlText = readFileSync('supabase/verify/HOSTED_READONLY_SCHEMA_COMPARE.sql', 'utf8')
const select = sqlText.slice(sqlText.indexOf('SELECT jsonb_build_object'), sqlText.lastIndexOf('AS snapshot;') + 'AS snapshot'.length)
const db = new pg.Client({ host: HOST, port: Number(process.env.PG_PORT || 54329), user: 'postgres', database: localDb })
await db.connect()
await db.query('BEGIN TRANSACTION READ ONLY')
const local = (await db.query(select)).rows[0].snapshot
await db.query('ROLLBACK')
await db.end()

// Which local migration creates an object? (last file that mentions its creation)
const migDir = 'supabase/migrations'
const files = readdirSync(migDir).filter((f) => /^\d{3}[a-z]?_.*\.sql$/.test(f)).sort()
const sources = files.map((f) => [f, readFileSync(`${migDir}/${f}`, 'utf8').toLowerCase()])
const origin = (kind, name) => {
  const n = name.toLowerCase().replace(/^public\./, '')
  const pats = {
    table: [`create table if not exists public.${n}`, `create table public.${n}`, `create table if not exists ${n}`, `create table ${n}`],
    function: [`function public.${n}(`, `function ${n}(`],
    policy: [`create policy "${n}"`, `create policy ${n} `],
    trigger: [`create trigger ${n}`],
    column: [`add column if not exists ${n}`, `add column ${n}`, `${n} `],
  }[kind] || [n]
  const hit = sources.filter(([, s]) => pats.some((p) => s.includes(p))).map(([f]) => f)
  // Latest file wins: that is the definition the local chain ends with.
  return hit.length ? hit[hit.length - 1] + (hit.length > 1 ? ` (+${hit.length - 1} earlier)` : '') : '?'
}

const out = []
const say = (s = '') => out.push(s)
const fnName = (sig) => sig.replace(/^public\./, '').replace(/\(.*/, '')

say(`# Hosted vs local schema comparison`)
say(`Hosted snapshot: ${hosted.generated_at} · PostgreSQL ${hosted.server_version}`)
say(`Local database: ${localDb} · PostgreSQL ${local.server_version}`)
say()

// Tables + columns
const hT = hosted.tables || {}, lT = local.tables || {}
const missingT = Object.keys(lT).filter((t) => !hT[t]).sort()
const extraT = Object.keys(hT).filter((t) => !lT[t]).sort()
say(`## Tables`)
say(`- Missing on hosted (${missingT.length}): ${missingT.map((t) => `\`${t}\` ← ${origin('table', t)}`).join(', ') || 'none'}`)
say(`- Only on hosted (${extraT.length}): ${extraT.map((t) => `\`${t}\``).join(', ') || 'none'}`)
const colDiffs = []
for (const t of Object.keys(lT).filter((x) => hT[x])) {
  const hc = new Map((hT[t].columns || []).map((c) => [c.name, c])), lc = new Map((lT[t].columns || []).map((c) => [c.name, c]))
  for (const [n, c] of lc) {
    if (!hc.has(n)) colDiffs.push(`\`${t}.${n}\` missing on hosted`)
    else if (hc.get(n).type !== c.type || hc.get(n).not_null !== c.not_null) colDiffs.push(`\`${t}.${n}\` hosted ${hc.get(n).type}${hc.get(n).not_null ? ' not null' : ''} vs local ${c.type}${c.not_null ? ' not null' : ''}`)
  }
  for (const n of hc.keys()) if (!lc.has(n)) colDiffs.push(`\`${t}.${n}\` only on hosted`)
  if (hT[t].rls !== lT[t].rls) colDiffs.push(`\`${t}\` RLS hosted=${hT[t].rls} local=${lT[t].rls}`)
  if (hT[t].force_rls !== lT[t].force_rls) colDiffs.push(`\`${t}\` FORCE RLS hosted=${hT[t].force_rls} local=${lT[t].force_rls}`)
}
say(`- Column / RLS differences on shared tables (${colDiffs.length}):`)
colDiffs.forEach((d) => say(`  - ${d}`))
say()

// Policies
const key = (p) => `${p.schema}.${p.table}.${p.name}`
const norm = (s) => (s || '').replace(/\s+/g, ' ').trim()
const hP = new Map((hosted.policies || []).map((p) => [key(p), p])), lP = new Map((local.policies || []).map((p) => [key(p), p]))
say(`## Policies`)
const pm = [...lP.keys()].filter((k) => !hP.has(k)).sort()
const pe = [...hP.keys()].filter((k) => !lP.has(k)).sort()
const pd = [...lP.keys()].filter((k) => hP.has(k) && (norm(hP.get(k).using) !== norm(lP.get(k).using) || norm(hP.get(k).check) !== norm(lP.get(k).check) || hP.get(k).cmd !== lP.get(k).cmd || String(hP.get(k).roles) !== String(lP.get(k).roles))).sort()
say(`- Missing on hosted (${pm.length}):`); pm.forEach((k) => say(`  - \`${k}\` ← ${origin('policy', lP.get(k).name)}`))
say(`- Only on hosted (${pe.length}):`); pe.forEach((k) => say(`  - \`${k}\` USING ${norm(hP.get(k).using) || '—'} CHECK ${norm(hP.get(k).check) || '—'}`))
say(`- Same name, different rule (${pd.length}):`)
pd.forEach((k) => { const h = hP.get(k), l = lP.get(k); say(`  - \`${k}\` (local rule from ${origin('policy', l.name)})`); say(`    - hosted: ${h.cmd} ${h.roles} USING ${norm(h.using) || '—'} CHECK ${norm(h.check) || '—'}`); say(`    - local:  ${l.cmd} ${l.roles} USING ${norm(l.using) || '—'} CHECK ${norm(l.check) || '—'}`) })
say()

// Functions
const hF = new Map((hosted.functions || []).map((f) => [f.signature, f])), lF = new Map((local.functions || []).map((f) => [f.signature, f]))
say(`## Functions`)
const fm = [...lF.keys()].filter((k) => !hF.has(k)).sort()
const fe = [...hF.keys()].filter((k) => !lF.has(k)).sort()
const fd = [...lF.keys()].filter((k) => hF.has(k) && hF.get(k).body_md5 !== lF.get(k).body_md5).sort()
const fsec = [...lF.keys()].filter((k) => hF.has(k) && (hF.get(k).security_definer !== lF.get(k).security_definer || String(hF.get(k).config) !== String(lF.get(k).config)))
const fanon = [...hF.values()].filter((f) => f.security_definer && f.exec_anon).map((f) => f.signature).sort()
say(`- Missing on hosted (${fm.length}):`); fm.forEach((k) => say(`  - \`${k}\` ← ${origin('function', fnName(k))}`))
say(`- Only on hosted (${fe.length}): ${fe.map((k) => `\`${k}\``).join(', ') || 'none'}`)
say(`- Same signature, different body (${fd.length}): ${fd.map((k) => `\`${k}\` (local latest: ${origin('function', fnName(k))})`).join(', ') || 'none'}`)
say(`- SECURITY DEFINER / search_path differs (${fsec.length}): ${fsec.map((k) => `\`${k}\` hosted ${hF.get(k).config || 'no config'} vs local ${lF.get(k).config || 'no config'}`).join('; ') || 'none'}`)
say(`- **SECURITY DEFINER functions executable by anon on hosted (${fanon.length})**: ${fanon.map((k) => `\`${k}\``).join(', ') || 'none'}`)
say()

// Table grants for anon
const anonRead = Object.entries(hosted.table_grants || {}).filter(([, g]) => g.anon?.select).map(([t]) => t).sort()
const anonWrite = Object.entries(hosted.table_grants || {}).filter(([, g]) => g.anon?.insert || g.anon?.update || g.anon?.delete).map(([t]) => t).sort()
const localAnonRead = new Set(Object.entries(local.table_grants || {}).filter(([, g]) => g.anon?.select).map(([t]) => t))
say(`## Grants to anon on hosted`)
say(`- SELECT (${anonRead.length}); not allowed locally after 064: ${anonRead.filter((t) => !localAnonRead.has(t)).map((t) => `\`${t}\``).join(', ') || 'none'}`)
say(`- INSERT/UPDATE/DELETE (${anonWrite.length}): ${anonWrite.map((t) => `\`${t}\``).join(', ') || 'none'} (RLS still applies; this lists table-level privileges only)`)
say()

// Triggers
const tk = (t) => `${t.schema}.${t.table}.${t.name}`
const hTr = new Set((hosted.triggers || []).map(tk)), lTr = (local.triggers || [])
say(`## Triggers`)
const trm = lTr.filter((t) => !hTr.has(tk(t)))
say(`- Missing on hosted (${trm.length}): ${trm.map((t) => `\`${tk(t)}\` ← ${origin('trigger', t.name)}`).join(', ') || 'none'}`)
say()

// Storage + realtime
say(`## Storage buckets and realtime`)
say(`- Hosted buckets: ${(hosted.storage_buckets || []).map((b) => `\`${b.id}\`${b.public ? ' (public)' : ''}`).join(', ') || 'none'}`)
say(`- Hosted tables in supabase_realtime publication: ${(hosted.realtime_tables || []).join(', ') || 'none'}`)
say(`- Supabase CLI migration history table present on hosted: ${(hosted.cli_migration_versions || []).length ? 'yes' : 'no'}`)
say()

// Verdict per local migration 055–064: are its prerequisites present on hosted?
say(`## Prerequisites of 055–073 on hosted`)
const prereq = {
  '057': ['function:private_channel_comment_visible(uuid)'],
  '058': ['column:space_members.expires_at'],
  '063': ['function:space_member_can_manage(uuid)', 'function:private_channel_guard_member()', 'column:spaces.private_config'],
  '064': ['function:private_channel_comment_visible(uuid)', 'function:private_channel_comment_row_visible(uuid)'],
  '066': ['function:chat_group_is_active(uuid,uuid)'],
  '067': ['function:is_blocked_pair(uuid,uuid)'],
  '069': ['function:notify_user(uuid,text,text,text,uuid)', 'column:follows.status'],
  '070': ['function:chat_group_is_active(uuid,uuid)', 'column:chat_participants.last_read_at'],
  '072': ['function:ensure_profile(uuid)', 'function:is_blocked_pair(uuid,uuid)'],
}
const hasFn = (sig) => [...hF.keys()].some((k) => k.replace(/^public\./, '') === sig)
const hasCol = (tc) => { const [t, c] = tc.split('.'); return !!hT[t]?.columns?.some((x) => x.name === c) }
for (const [m, reqs] of Object.entries(prereq)) {
  const missing = reqs.filter((r) => { const [k, v] = r.split(/:(.*)/s); return k === 'function' ? !hasFn(v) : !hasCol(v) })
  const verdict = !missing.length ? 'prerequisites present'
    : ['069', '072'].includes(m) ? `**blocked** — needs 057/067 (or 055) first (${missing.map((x) => `\`${x}\``).join(', ')})`
    : m === '067' ? `**blocked** — needs 055 first (${missing.map((x) => `\`${x}\``).join(', ')})`
    : m === '064' ? `applies, but skips the missing predicates ${missing.map((x) => `\`${x}\``).join(', ')} (created by 045–054)`
    : `**blocked** — hosted lacks ${missing.map((x) => `\`${x}\``).join(', ')} (created by 045–054)`
  say(`- ${m}: ${verdict}`)
}
console.log(out.join('\n'))
