// ══════════════════════════════════════════════════════════════
// PASIHAI — Regression: Phase 2 account & security
//
// Source-contract checks for the account surface added in Phase 2.
// Runs offline: no network, no credentials, no database.
//
//   1. Session management (list, sign out everywhere)
//   2. Data export (real reads, honest failures, no phone numbers)
//   3. Account deletion (confirmation gate, password proof, no fake success)
//   4. Migration 043 security shape
// ══════════════════════════════════════════════════════════════

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(ROOT, p), 'utf8')
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

let passed = 0
let failed = 0
const check = (name, ok, extra = '') => {
  if (ok) { passed++; console.log(`  PASS ${name}`) }
  else { failed++; console.log(`  FAIL ${name}${extra ? ` — ${extra}` : ''}`) }
}

const auth = read('src/services/authService.js')
const exportSvc = read('src/services/dataExportService.js')
const deleteSvc = read('src/services/accountDeletionService.js')
const mig043 = read('supabase/migrations/043_account_deletion_requests.sql')

console.log('\n═══ 1. Session management ═══\n')

check('1.1 signOutAllDevices exists', /signOutAllDevices\s*\(/.test(code(auth)))
check('1.2 it uses Supabase global scope', /scope:\s*'global'/.test(auth))
check('1.3 listSessions exists', /listSessions\s*\(/.test(code(auth)))
check('1.4 listSessions does not invent other devices',
  !/otherDevices|devices:\s*\[/.test(code(auth)))
check('1.5 listSessions states the limitation honestly',
  /limitation:/.test(auth) && /haina endpoint|hawezi kuorodhesha/i.test(auth))

console.log('\n═══ 2. Data export ═══\n')

check('2.1 exportMyData exists', /export async function exportMyData/.test(exportSvc))
check('2.2 requires a signed-in user', /getUser\(\)/.test(exportSvc))
check('2.3 reads only the caller\'s own rows',
  /\.eq\(section\.column,\s*user\.id\)/.test(exportSvc))
check('2.4 failed sections are reported, not swallowed as empty',
  /errors\.push\(\{ section: section\.key, reason: error \}\)/.test(exportSvc))
check('2.5 phone numbers are explicitly excluded',
  /phone/i.test(exportSvc) && /deliberately NOT exported|hazijumuishwi/i.test(exportSvc))
check('2.6 no phone table appears in the export sections',
  !/table:\s*'profile_phones'/.test(exportSvc))
check('2.7 downloadExport degrades safely without DOM',
  /typeof document === 'undefined'/.test(exportSvc) && /return false/.test(exportSvc))
check('2.8 no fake/synthetic rows are generated',
  !/mockRows|fakeData|sampleRows/.test(exportSvc))

console.log('\n═══ 3. Account deletion ═══\n')

check('3.1 requires the exact confirmation word', /confirmation !== 'FUTA'/.test(deleteSvc))
check('3.2 requires a password', /password\.length < 1/.test(deleteSvc))
check('3.3 verifies the password before acting',
  /signInWithPassword/.test(deleteSvc))
check('3.4 never deletes auth.users from the client',
  !/auth\.admin\.deleteUser/.test(deleteSvc) && !/\.from\('users'\)\.delete/.test(deleteSvc))
check('3.5 records an intent instead of destroying data',
  /account_deletion_requests/.test(deleteSvc))
check('3.6 a failed insert reports the account still exists',
  /HAIJAFUTWA/.test(deleteSvc))
check('3.7 blocks deletion while the user owns groups',
  /chat_conversations/.test(deleteSvc) && /creator|created_by/.test(deleteSvc))
check('3.8 never claims the account was deleted',
  !/imefutwa kwa mafanikio|account deleted successfully/i.test(deleteSvc))
check('3.9 signs out after submitting', /signOut\(\)/.test(deleteSvc))
check('3.10 returns an explicit state machine',
  /state:\s*'submitted'/.test(deleteSvc) && /state:\s*'blocked'/.test(deleteSvc))

console.log('\n═══ 4. Migration 043 security shape ═══\n')

check('4.1 table is created', /CREATE TABLE IF NOT EXISTS public\.account_deletion_requests/.test(mig043))
check('4.2 RLS enabled and forced',
  /ENABLE ROW LEVEL SECURITY/.test(mig043) && /FORCE ROW LEVEL SECURITY/.test(mig043))
check('4.3 INSERT policy scoped to own user_id', /user_id = auth\.uid\(\)/.test(mig043))
check('4.4 INSERT pinned to pending state', /AND status = 'pending'/.test(mig043))
check('4.5 no UPDATE policy is created',
  !/FOR UPDATE TO authenticated/.test(mig043) && !/FOR UPDATE\b/.test(code(mig043)))
check('4.6 no DELETE policy is created', !/FOR DELETE/.test(code(mig043)))
check('4.7 anon privileges revoked', /REVOKE ALL ON TABLE public\.account_deletion_requests FROM anon/.test(mig043))
check('4.8 authenticated granted only SELECT and INSERT',
  /GRANT SELECT, INSERT ON TABLE/.test(mig043))
check('4.9 status domain constrained',
  /CHECK \(status IN \('pending', 'processing', 'completed', 'cancelled', 'rejected'\)\)/.test(mig043))
check('4.10 one open request per user via partial index',
  /CREATE UNIQUE INDEX[\s\S]{0,200}WHERE status IN \('pending', 'processing'\)/.test(mig043))
check('4.11 rollback documented', /Rollback: DROP TABLE IF EXISTS public\.account_deletion_requests/.test(mig043))

console.log(`\n═══ RESULTS: ${passed} passed, ${failed} failed ═══\n`)
process.exit(failed === 0 ? 0 : 1)
