// ══════════════════════════════════════════════════════════════
// PASIHAI — Shared embedded-PostgreSQL rehearsal cluster
//
// Inaanzisha cluster ya PostgreSQL 17 ya muda (embedded), inaunda roles
// za Supabase (anon, authenticated, service_role ...), shims za auth.*
// na storage, kisha inatumia migrations zote za supabase/migrations kwa
// mpangilio. Inatumiwa na scripts/with-rehearsal-db.mjs (na verify scripts
// zilizopo) ili kusiwe na bootstrap mbili zinazoshindana.
//
// Hii SI Supabase. Matokeo yaitwe "local PostgreSQL 17 + shim".
// ══════════════════════════════════════════════════════════════

import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join, dirname } from 'path'
import { fileURLToPath, pathToFileURL } from 'url'

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const MIGRATIONS = join(ROOT, 'supabase', 'migrations')
const STORAGE_SHIM = join(ROOT, 'scripts', 'live-stack', 'shim-storage.sql')

const BOOTSTRAP_ROLES = `
  DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticator') THEN CREATE ROLE authenticator NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN CREATE ROLE supabase_auth_admin NOLOGIN; END IF;
  END $$;
  GRANT anon, authenticated, service_role TO authenticator;
`

const BOOTSTRAP_SCHEMAS = `
  CREATE SCHEMA IF NOT EXISTS auth AUTHORIZATION supabase_auth_admin;
  CREATE SCHEMA IF NOT EXISTS extensions;
  CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
  CREATE TABLE IF NOT EXISTS auth.users (
    id uuid PRIMARY KEY,
    email text UNIQUE,
    raw_user_meta_data jsonb DEFAULT '{}'::jsonb,
    created_at timestamptz DEFAULT now(),
    -- Safu hizi zipo kwenye auth.users ya Supabase (GoTrue); set_my_phone (032) inazitumia.
    phone text UNIQUE,
    phone_confirmed_at timestamptz,
    email_confirmed_at timestamptz
  );
  CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
    LANGUAGE sql STABLE AS $$
      SELECT COALESCE(
        NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid,
        (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
      )
    $$;
  CREATE OR REPLACE FUNCTION auth.role() RETURNS text
    LANGUAGE sql STABLE AS $$
      SELECT COALESCE(
        NULLIF(current_setting('request.jwt.claim.role', true), ''),
        (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
        'anon'
      )
    $$;
  CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb
    LANGUAGE sql STABLE AS $$
      SELECT COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
    $$;
  GRANT USAGE ON SCHEMA auth, extensions TO anon, authenticated, service_role;
  GRANT EXECUTE ON FUNCTION auth.uid(), auth.role(), auth.jwt() TO anon, authenticated, service_role;

  GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
`

export function migrationFiles() {
  return readdirSync(MIGRATIONS)
    .filter((f) => /^\d{3}[a-z]?_/.test(f) && f.endsWith('.sql'))
    .sort()
}

/**
 * Anzisha cluster, unda DB, weka shims na (kwa hiari) tumia migrations.
 * @returns {Promise<{client, pgServer, dataDir, files, applied, firstFailure, stop}>}
 */
export async function startRehearsalCluster({
  port = 55439,
  dbName = 'pasihai_rehearsal',
  applyMigrations = true,
  // upTo: '044' → tumia migrations hadi (na pamoja na) 044 tu. Hutumika kuiga
  // hali ya hosted (≈031–044) kabla ya kujaribu bundle ya fixes/082.
  upTo = null,
  extraFiles = [],
  log = () => {},
} = {}) {
  const modulePath = process.env.PASIHAI_EMBEDDED_PG
  if (!modulePath) {
    throw new Error('PASIHAI_EMBEDDED_PG is not set. Point it at embedded-postgres/dist/index.js')
  }
  const { default: EmbeddedPostgres } = await import(pathToFileURL(modulePath).href)

  const dataDir = mkdtempSync(join(tmpdir(), 'pasihai-pg-'))
  const pgServer = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'postgres',
    password: 'postgres',
    port,
    persistent: false,
    // Locale ya Windows mara nyingi ni WIN1252; migrations zina UTF-8.
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
  })

  let client
  const stop = async () => {
    if (client) await client.end().catch(() => {})
    await pgServer.stop().catch(() => {})
    try {
      rmSync(dataDir, { recursive: true, force: true })
    } catch {}
  }

  log(`  cluster: ${dataDir} on 127.0.0.1:${port}`)
  await pgServer.initialise()
  await pgServer.start()

  client = pgServer.getPgClient('postgres')
  await client.connect()
  await client.query(BOOTSTRAP_ROLES)
  await client.query(`CREATE DATABASE ${dbName}`)
  await client.end()

  client = pgServer.getPgClient(dbName)
  await client.connect()
  await client.query(BOOTSTRAP_SCHEMAS)
  await client.query(readFileSync(STORAGE_SHIM, 'utf8'))

  const files = applyMigrations
    ? migrationFiles().filter((f) => !upTo || f.slice(0, 3) <= String(upTo).padStart(3, '0'))
    : []
  const toApply = [...files.map((f) => join(MIGRATIONS, f)), ...extraFiles]
  let applied = 0
  let firstFailure = null
  for (const path of toApply) {
    const sql = readFileSync(path, 'utf8')
    try {
      await client.query('BEGIN')
      await client.query(sql)
      await client.query('COMMIT')
      applied++
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {})
      firstFailure = { file: path.split(/[\\/]/).pop(), message: err.message }
      break
    }
  }

  return { client, pgServer, dataDir, files: toApply, applied, firstFailure, stop }
}
