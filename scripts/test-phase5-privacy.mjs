// ══════════════════════════════════════════════════════════════
// PASIHAI — Regression: Phase 5 private accounts
//
// Source contracts for the private-account chain. The behaviour itself is
// proven against a real database by supabase/verify/phase5-behaviour.mjs;
// this suite guards the code shape so the two cannot silently diverge.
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

const mig047 = read('supabase/migrations/047_private_accounts_follow_requests.sql')
const mig048 = read('supabase/migrations/048_can_see_post_accepted_follow.sql')
const identity = read('src/data/repositories/supabaseIdentityRepository.js')
const identityCode = code(identity)
const gundua = read('src/data/repositories/supabaseGunduaRepository.js')
const gunduaCode = code(gundua)

function methodBody(src, name) {
  let start = src.indexOf(`async ${name}(`)
  if (start === -1) start = src.indexOf(`\n  ${name}(`)
  if (start === -1) return ''
  let paren = 0
  let i = src.indexOf('(', start)
  for (; i < src.length; i++) {
    if (src[i] === '(') paren++
    else if (src[i] === ')') { paren--; if (paren === 0) break }
  }
  let depth = 0
  const from = src.indexOf('{', i)
  for (i = from; i < src.length; i++) {
    if (src[i] === '{') depth++
    else if (src[i] === '}') { depth--; if (depth === 0) break }
  }
  return src.slice(from, i + 1)
}

console.log('\n═══ 1. Migration 047 ═══\n')

check('1.1 is_private column added with a safe default',
  /ADD COLUMN IF NOT EXISTS is_private boolean NOT NULL DEFAULT false/.test(mig047))
check('1.2 follows.status added defaulting to accepted',
  /ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'accepted'/.test(mig047))
check('1.3 status domain constrained',
  /CHECK \(status IN \('pending', 'accepted'\)\)/.test(mig047))
check('1.4 the world-readable SELECT policy is dropped',
  /DROP POLICY IF EXISTS "follows_select_all"/.test(mig047))
check('1.5 pending requests visible only to the two parties',
  /follows_select_own_graph[\s\S]{0,400}follower_id = auth\.uid\(\)[\s\S]{0,120}followee_id = auth\.uid\(\)/.test(mig047))
check('1.6 ONLY the followee may approve',
  /follows_update_followee_accepts[\s\S]{0,200}USING \(followee_id = auth\.uid\(\)\)/.test(mig047))
// Must test the CODE: the migration's own comment explains why the old
// party-wide policy (`follows_update_own_requests`) was wrong, so a raw
// substring search fails on the documentation.
check('1.7 a requester cannot accept their own request',
  !/CREATE POLICY follows_update_own_requests/.test(code(mig047)),
  'the party-wide policy is still present')
check('1.8 the followee may decline a PENDING row only',
  /follows_delete_pending_request[\s\S]{0,200}AND status = 'pending'/.test(mig047))
check('1.9 existing rows need no backfill (default is accepted)',
  !/UPDATE public\.follows\s+SET status/.test(mig047))
check('1.10 rollback documented for every object', /Rollback:/.test(mig047))
check('1.11 follow_requests table is RLS forced',
  /follow_requests[\s\S]{0,200}FORCE ROW LEVEL SECURITY/.test(mig047))
check('1.12 follow_requests is anon-proof',
  /REVOKE ALL ON TABLE public\.follow_requests FROM anon/.test(mig047))

console.log('\n═══ 2. Migration 048 — visibility ═══\n')

check('2.1 can_see_post is replaced', /CREATE OR REPLACE FUNCTION public\.can_see_post/.test(mig048))
check('2.2 it requires status = accepted',
  /f\.status = 'accepted'/.test(mig048))
check('2.3 it consults is_private', /is_private/.test(mig048))
check('2.4 the author still sees their own posts first',
  /IF post_row\.author_id = v_user THEN RETURN TRUE/.test(mig048))
check('2.5 soft-deleted posts stay hidden from others',
  /IF post_row\.deleted_at IS NOT NULL THEN RETURN FALSE/.test(mig048))
check('2.6 it fails closed', /RETURN FALSE;\s*END;\s*\$\$/.test(mig048))
check('2.7 it pins an empty search_path', /SET search_path TO ''/.test(mig048))
check('2.8 anon execute is revoked', /REVOKE ALL ON FUNCTION public\.can_see_post\(public\.posts\) FROM anon/.test(mig048))
check('2.9 rollback points back at 007b', /Rollback: re-run 007b/.test(mig048))

console.log('\n═══ 3. Client respects the three states ═══\n')

const follow = methodBody(gunduaCode, 'followChannel')
check('3.1 a private target produces a pending row',
  /status: isPrivate \? 'pending' : 'accepted'/.test(follow))
check('3.2 the result distinguishes requested from following',
  /state: 'requested'/.test(follow) && /state: 'following'/.test(follow))
check('3.3 it never reports following:true for a pending request',
  /state: 'requested' \}\s*$|following: false, state: 'requested'/.test(follow))
check('3.4 an unreadable profile is treated as private (fail closed)',
  /is_private !== false/.test(follow))
check('3.5 it does not duplicate an existing follow/request',
  /existing\?\.status === 'accepted'/.test(follow) && /existing\?\.status === 'pending'/.test(follow))

check('3.6 relationship is "following" only for accepted',
  /followData\?\.status === 'accepted'\) relationship = 'following'/.test(identityCode))
check('3.7 pending maps to "requested", not "following"',
  /followData\?\.status === 'pending'\) relationship = 'requested'/.test(identityCode))
check('3.8 listUsers counts only accepted follows',
  /filter\(\(f\) => f\.status === 'accepted'\)/.test(identityCode))
check('3.9 the mapper exposes isPrivate',
  /isPrivate: row\.is_private === true/.test(identityCode))

const respond = methodBody(gunduaCode, 'respondFollowRequest')
check('3.10 respondFollowRequest accepts only pending rows',
  /\.eq\('status', 'pending'\)/.test(respond))
check('3.11 decline deletes the pending row',
  /\.delete\(\)/.test(respond))
check('3.12 success is reported from the returned row, not assumed',
  /ok: Boolean\(data\)/.test(respond))
check('3.13 it scopes to the followee (the caller)',
  /\.eq\('followee_id', user\.id\)/.test(respond))
check('3.14 listFollowRequests filters to pending',
  /\.eq\('status', 'pending'\)/.test(gunduaCode))

console.log(`\n═══ RESULTS: ${passed} passed, ${failed} failed ═══\n`)
process.exit(failed === 0 ? 0 : 1)
