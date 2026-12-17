#!/usr/bin/env node
// ══════════════════════════════════════════════════════════════
// PASIHAI — Safe Supabase Preflight & Deployment Helper
//
// Modes:
//   --mode=plan        (default) Offline: prints ordered migrations,
//                      Edge Functions, and missing local tooling/env.
//   --mode=preflight   Read-only SQL against DATABASE_URL using
//                      supabase/verify/reconcile-preflight.sql.
//   --mode=staging     Requires --confirm-staging (and supabase CLI or
//                      explicit staging DATABASE_URL).
//   --mode=production  BLOCKED unless ALL of:
//                        --confirm-production
//                        --confirm-staging-passed
//                        PASIHAI_PROD_SQL_AUTHORIZED=YES
//
// Safety: never prints secret values or requests service_role keys.
// ══════════════════════════════════════════════════════════════
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = new Set(process.argv.slice(2))
const modeArg = [...args].find((a) => a.startsWith('--mode='))
const mode = modeArg ? modeArg.slice('--mode='.length) : 'plan'

function hasCmd(cmd) {
  const r = spawnSync('which', [cmd], { encoding: 'utf8' })
  return r.status === 0 && Boolean(r.stdout.trim())
}

const migDir = path.join(root, 'supabase', 'migrations')
const migrations = fs.readdirSync(migDir).filter((f) => /^\d+/.test(f) && f.endsWith('.sql')).sort()
const fnDir = path.join(root, 'supabase', 'functions')
const edgeFns = fs.existsSync(fnDir)
  ? fs.readdirSync(fnDir).filter((d) => !d.startsWith('_') && fs.statSync(path.join(fnDir, d)).isDirectory()).sort()
  : []
const preflightFile = path.join(root, 'supabase', 'verify', 'reconcile-preflight.sql')

if (mode === 'plan') {
  console.log('=== PasiHai Supabase Deployment Plan (offline, no changes made) ===')
  console.log(`Migrations (${migrations.length}): ${migrations[0]} .. ${migrations[migrations.length - 1]}`)
  console.log(`Edge Functions (${edgeFns.length}): ${edgeFns.join(', ') || 'none'}`)
  console.log(`Preflight SQL: ${path.relative(root, preflightFile)}`)
  console.log('Tooling:')
  console.log(`  psql:     ${hasCmd('psql') ? 'installed' : 'MISSING'}`)
  console.log(`  supabase: ${hasCmd('supabase') ? 'installed' : 'MISSING'}`)
  console.log(`  docker:   ${hasCmd('docker') ? 'installed' : 'MISSING'}`)
  console.log('Required public frontend env (for VITE_SUPABASE_MODE=live):')
  console.log(`  VITE_SUPABASE_URL:             ${process.env.VITE_SUPABASE_URL ? 'SET' : 'MISSING'}`)
  console.log(`  VITE_SUPABASE_PUBLISHABLE_KEY: ${process.env.VITE_SUPABASE_PUBLISHABLE_KEY ? 'SET' : 'MISSING'}`)
  console.log(`  VITE_SUPABASE_MODE:            ${process.env.VITE_SUPABASE_MODE || '(unset)'}`)
  console.log('\nNext safe step: run --mode=preflight against a read-only DATABASE_URL.')
  process.exit(0)
}

if (mode === 'preflight') {
  const dbUrl = process.env.DATABASE_URL
  if (!dbUrl) {
    console.error('BLOCKED: DATABASE_URL is not set. Provide a read-only Postgres connection string.')
    process.exit(2)
  }
  if (!hasCmd('psql')) {
    console.error('BLOCKED: psql CLI is not installed.')
    process.exit(2)
  }
  const r = spawnSync('psql', [dbUrl, '-v', 'ON_ERROR_STOP=1', '-f', preflightFile], { stdio: 'inherit' })
  process.exit(r.status ?? 1)
}

if (mode === 'staging') {
  if (!args.has('--confirm-staging')) {
    console.error('REFUSED: Pass --confirm-staging to push migrations to a STAGING project.')
    process.exit(2)
  }
  if (!hasCmd('supabase')) {
    console.error('BLOCKED: supabase CLI is not installed in this environment.')
    process.exit(2)
  }
  console.log('Running supabase db push --dry-run first…')
  const dry = spawnSync('supabase', ['db', 'push', '--dry-run'], { cwd: root, stdio: 'inherit' })
  if (dry.status !== 0) process.exit(dry.status ?? 1)
  if (args.has('--dry-run')) process.exit(0)
  const push = spawnSync('supabase', ['db', 'push'], { cwd: root, stdio: 'inherit' })
  process.exit(push.status ?? 1)
}

if (mode === 'production') {
  const ok =
    args.has('--confirm-production')
    && args.has('--confirm-staging-passed')
    && process.env.PASIHAI_PROD_SQL_AUTHORIZED === 'YES'
  if (!ok) {
    console.error(
      'REFUSED: Production SQL deployment requires explicit owner authorization:\n'
      + '  PASIHAI_PROD_SQL_AUTHORIZED=YES node scripts/deploy-supabase-safe.mjs '
      + '--mode=production --confirm-staging-passed --confirm-production\n'
      + 'Review docs/HOSTED_MIGRATION_RECONCILIATION_RUNBOOK.md first.',
    )
    process.exit(2)
  }
  if (!hasCmd('supabase')) {
    console.error('BLOCKED: supabase CLI is not installed in this environment.')
    process.exit(2)
  }
  const push = spawnSync('supabase', ['db', 'push'], { cwd: root, stdio: 'inherit' })
  process.exit(push.status ?? 1)
}

console.error(`Unknown --mode=${mode}. Use plan | preflight | staging | production.`)
process.exit(2)
