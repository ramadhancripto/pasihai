// Static proof that HOSTED_READONLY_SCHEMA_COMPARE.sql contains no mutating SQL.
// Strips comments and quoted literals, splits into statements, and reports the
// first keyword of each statement plus any forbidden token anywhere.
import { readFileSync } from 'node:fs'
const file = process.argv[2] || 'supabase/verify/HOSTED_READONLY_SCHEMA_COMPARE.sql'
let sql = readFileSync(file, 'utf8')
sql = sql.replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ')
sql = sql.replace(/\$([a-z_]*)\$[\s\S]*?\$\1\$/gi, ' <dollar-quoted> ')
sql = sql.replace(/'(?:[^']|'')*'/g, " '' ")
const FORBIDDEN = ['insert','update','delete','merge','upsert','alter','drop','create','truncate','grant','revoke','comment','copy','do','call','execute','perform','vacuum','analyze','cluster','reindex','refresh','lock','listen','notify','prepare','security','set','reset','discard','import','load','savepoint','commit','nextval','setval','pg_terminate_backend','pg_cancel_backend','pg_reload_conf','lo_import','lo_export','dblink','pg_read_file','into']
const tokens = sql.toLowerCase().match(/[a-z_][a-z0-9_]*/g) || []
const hits = FORBIDDEN.filter((w) => tokens.includes(w))
const stmts = sql.split(';').map((s) => s.trim()).filter(Boolean)
const heads = stmts.map((s) => s.split(/\s+/).slice(0, 4).join(' ').toUpperCase())
console.log(`statements: ${stmts.length}`)
heads.forEach((h, i) => console.log(`  ${i + 1}. ${h}`))
const allowedHeads = (h) => /^BEGIN TRANSACTION READ ONLY$/.test(h) || /^SELECT /.test(h) || /^ROLLBACK/.test(h)
const badHeads = heads.filter((h) => !allowedHeads(h))
console.log(`forbidden tokens found: ${hits.length ? hits.join(', ') : 'none'}`)
console.log(`statement types other than BEGIN READ ONLY / SELECT / ROLLBACK: ${badHeads.length ? badHeads.join(' | ') : 'none'}`)
const ok = !hits.length && !badHeads.length && heads[0] === 'BEGIN TRANSACTION READ ONLY' && /^ROLLBACK/.test(heads.at(-1))
console.log(ok ? 'STATIC PROOF: PASS (read-only)' : 'STATIC PROOF: FAIL')
process.exit(ok ? 0 : 1)
