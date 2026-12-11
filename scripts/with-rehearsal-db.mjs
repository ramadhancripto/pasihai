#!/usr/bin/env node
// ══════════════════════════════════════════════════════════════
// PASIHAI — run existing verify scripts against a throw-away local DB
//
// Inaanzisha cluster ya PostgreSQL 17 (embedded) kupitia
// scripts/lib/rehearsal-cluster.mjs, inatumia migrations zote (+ --extra),
// kisha inaendesha amri moja au zaidi zilizopo (k.m. supabase/verify/*.mjs)
// zikiwa na PG_PORT / PGUSER / PGPASSWORD / PGDATABASE zimewekwa.
// Hivyo scripts za verify zilizopo zinatumika tena — hakuna audit ya pili.
//
// Usage:
//   PASIHAI_EMBEDDED_PG=.../embedded-postgres/dist/index.js \
//   node scripts/with-rehearsal-db.mjs [--up-to 044] [--extra f.sql ...] [--sql q.sql ...] \
//        [-- <cmd> <args...> [--and <cmd> <args...>] ...]
//
//   Ndani ya args za amri, "{db}" inabadilishwa kuwa jina la DB.
//   --sql   : endesha query (read-only) na uchapishe matokeo kama JSON.
//
// Matokeo yaitwe "local PostgreSQL 17 + shim" — HII SI Supabase.
// ══════════════════════════════════════════════════════════════

import { readFileSync } from 'fs'
import { resolve } from 'path'
import { spawnSync } from 'child_process'
import { startRehearsalCluster, ROOT } from './lib/rehearsal-cluster.mjs'

const argv = process.argv.slice(2)
const extraFiles = []
const sqlFiles = []
const commands = []
let upTo = null
let i = 0
for (; i < argv.length; i++) {
  if (argv[i] === '--extra') extraFiles.push(resolve(argv[++i]))
  else if (argv[i] === '--up-to') upTo = argv[++i]
  else if (argv[i] === '--sql') sqlFiles.push(resolve(argv[++i]))
  else if (argv[i] === '--') { i++; break }
}
let current = []
for (; i < argv.length; i++) {
  if (argv[i] === '--and') { if (current.length) commands.push(current); current = [] }
  else current.push(argv[i])
}
if (current.length) commands.push(current)

const port = Number(process.env.REHEARSAL_PORT || 55443)
const dbName = 'pasihai_verify'
const cluster = await startRehearsalCluster({ port, dbName, upTo, extraFiles, log: console.log })
let exitCode = 0
try {
  console.log(`[rehearsal] migrations applied: ${cluster.applied}/${cluster.files.length} (local PostgreSQL 17 + shim)`)
  if (cluster.firstFailure) {
    console.error('[rehearsal] FIRST FAILURE:', cluster.firstFailure)
    exitCode = 1
  } else {
    for (const f of sqlFiles) {
      await cluster.client.query('BEGIN TRANSACTION READ ONLY')
      try {
        const res = await cluster.client.query(readFileSync(f, 'utf8'))
        const sets = Array.isArray(res) ? res : [res]
        for (const s of sets) if (s.rows?.length) console.log(JSON.stringify(s.rows, null, 1))
      } finally {
        await cluster.client.query('ROLLBACK')
      }
    }
    const env = {
      ...process.env,
      PG_PORT: String(port),
      PGPORT: String(port),
      PGHOST: '127.0.0.1',
      PGUSER: 'postgres',
      PGPASSWORD: 'postgres',
      PGDATABASE: dbName,
    }
    for (const cmd of commands) {
      const [bin, ...rest] = cmd.map((a) => a.replaceAll('{db}', dbName))
      console.log(`\n[rehearsal] $ ${bin} ${rest.join(' ')}`)
      const r = spawnSync(bin === 'node' ? process.execPath : bin, rest, { cwd: ROOT, env, stdio: 'inherit' })
      if (r.status !== 0) {
        console.error(`[rehearsal] command exited ${r.status}`)
        exitCode = 1
      }
    }
  }
} catch (err) {
  console.error('[rehearsal] FATAL:', err)
  exitCode = 1
} finally {
  await cluster.stop()
}
process.exit(exitCode)
