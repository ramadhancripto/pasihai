// ══════════════════════════════════════════════════════════════
// PASIHAI — Regression: Phase 1 security repairs
//
// Covers the fixes introduced by migrations 039–041 and the matching
// frontend changes. Runs entirely on fake-indexeddb + a source-contract
// check, so it needs no network and no database.
//
//   1. P1-C2  Offline database is scoped per user and wiped on sign-out.
//   2. P1-C1  No production code inserts into `notifications` directly.
//   3. P1-H4  startDirect goes through the atomic RPC, never raw inserts.
//   4. P1-H5  Chat actions do not report fake success.
//   5. 039–041 harden what they claim to harden.
// ══════════════════════════════════════════════════════════════

import { indexedDB as fakeIndexedDB, IDBKeyRange as fakeIDBKeyRange } from 'fake-indexeddb'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

globalThis.indexedDB = fakeIndexedDB
globalThis.IDBKeyRange = fakeIDBKeyRange

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(join(ROOT, p), 'utf8')

let passed = 0
let failed = 0
const check = (name, ok, extra = '') => {
  if (ok) { passed += 1; console.log(`  PASS ${name}`) }
  else { failed += 1; console.log(`  FAIL ${name}${extra ? ` — ${extra}` : ''}`) }
}

const { localDb, posts } = await import('../src/utils/localDatabase.js')

console.log('\n═══ 1. P1-C2 — offline data is scoped per user ═══\n')

check('1.1 default scope is device, not a user', localDb.getScope() === null,
  `got ${localDb.getScope()}`)

await localDb.setUser('user-a')
check('1.2 after setUser the scope is user-a', localDb.getScope() === 'user-a')
check('1.3 database name is namespaced by user', localDb.getInfo().name === 'pasihai:user-a',
  localDb.getInfo().name)

await posts.put({ id: 'p-a', text: 'Siri ya A', authorId: 'user-a' })
check('1.4 user A can read own cached post', (await posts.get('p-a'))?.text === 'Siri ya A')

// Switch to user B — must NOT see A's data.
await localDb.setUser('user-b')
check('1.5 switching user changes the database name',
  localDb.getInfo().name === 'pasihai:user-b', localDb.getInfo().name)
check('1.6 user B CANNOT read user A cached post', (await posts.get('p-a')) === null)

await posts.put({ id: 'p-b', text: 'Siri ya B', authorId: 'user-b' })
check('1.7 user B can read own cached post', (await posts.get('p-b'))?.text === 'Siri ya B')

// Back to A — A's own data must still be there (isolation, not destruction).
await localDb.setUser('user-a')
check('1.8 returning to user A still sees A data', (await posts.get('p-a'))?.text === 'Siri ya A')
check('1.9 user A cannot see user B data', (await posts.get('p-b')) === null)

// Sign-out wipes the departing user's cache.
await localDb.clearCurrentUserData()
await localDb.setUser(null)
check('1.10 scope resets to device on sign-out', localDb.getScope() === null)
check('1.11 device scope name', localDb.getInfo().name === 'pasihai:device')

await localDb.setUser('user-a')
check('1.12 wiped user A cache is gone after sign-out', (await posts.get('p-a')) === null)
check('1.13 user A post was not leaked into device scope', (await posts.get('p-b')) === null)

await localDb.close()

console.log('\n═══ 2. P1-C1 — notifications are written only via the RPC ═══\n')

const socialSrc = read('src/services/socialService.js')
const activitySrc = read('src/data/repositories/supabaseActivityRepository.js')
const mig039 = read('supabase/migrations/039_phase1_authorization_repairs.sql')

check('2.1 socialService uses the notify_user RPC',
  socialSrc.includes("supabase.rpc('notify_user'"))
check('2.2 socialService no longer inserts into notifications',
  !socialSrc.includes(".from('notifications')\n      .insert") &&
  !/from\('notifications'\)\s*\n?\s*\.insert/.test(socialSrc))
check('2.3 activityRepository uses the notify_user RPC',
  activitySrc.includes("supabase.rpc('notify_user'"))
check('2.4 activityRepository no longer inserts into notifications',
  !/from\('notifications'\)\s*\n?\s*\.insert/.test(activitySrc))
check('2.5 RPC call does not transmit actor_id (server derives it)',
  !/p_actor/.test(socialSrc) && !/p_actor/.test(activitySrc))
// Strip comments first: the explanatory comment deliberately names the wrong
// historical value, so a raw substring check would trip on documentation.
const socialCode = socialSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
check('2.6 friend_accept uses the value the CHECK constraint allows',
  socialCode.includes("'friend_accept'") && !socialCode.includes("'friend_accepted'"))
check('2.7 039 drops the permissive INSERT policy',
  /DROP POLICY IF EXISTS "notifications_insert_auth"/.test(mig039))
check('2.8 039 revokes INSERT from authenticated', /REVOKE INSERT ON TABLE public\.notifications FROM authenticated/.test(mig039))
check('2.9 039 notify_user is SECURITY DEFINER with empty search_path',
  /SECURITY DEFINER\s*\nSET search_path = ''/.test(mig039))
check('2.10 039 notify_user is not executable by anon',
  /REVOKE ALL ON FUNCTION public\.notify_user\([^)]*\) FROM anon/.test(mig039))

console.log('\n═══ 3. P1-H4 — atomic DM creation ═══\n')

const chatRepo = read('src/data/repositories/supabaseChatRepository.js')
const mig041 = read('supabase/migrations/041_atomic_direct_conversation.sql')

check('3.1 startDirect calls the create_direct_conversation RPC',
  chatRepo.includes("supabase.rpc('create_direct_conversation'"))
// Only the startDirect body matters: group creation legitimately inserts a
// chat_conversations row and is out of scope for this finding.
const startDirectBlock = chatRepo.slice(
  chatRepo.indexOf('async startDirect(otherUserId)'),
  chatRepo.indexOf('async deleteMessage(messageId)'),
)
check('3.2 startDirect no longer inserts conversations directly',
  startDirectBlock.length > 0 && !/\.from\('chat_conversations'\)/.test(startDirectBlock))
check('3.3 startDirect no longer inserts participants directly',
  !/\.from\('chat_participants'\)\s*\n\s*\.insert/.test(chatRepo))
check('3.4 RPC is SECURITY DEFINER with empty search_path',
  /SECURITY DEFINER\s*\nSET search_path = ''/.test(mig041))
check('3.5 RPC takes an advisory lock on the ordered pair',
  /pg_advisory_xact_lock/.test(mig041) && /v_lock_a/.test(mig041) && /v_lock_b/.test(mig041))
check('3.6 RPC enforces blocks in both directions',
  /b\.blocker_id = v_me AND b\.blocked_id = p_other_user/.test(mig041) &&
  /b\.blocker_id = p_other_user AND b\.blocked_id = v_me/.test(mig041))
check('3.7 RPC reuses an existing exact-pair conversation',
  /NOT EXISTS \(\s*\n?\s*SELECT 1 FROM public\.chat_participants cp3/.test(mig041))
check('3.8 RPC is not executable by anon',
  /REVOKE ALL ON FUNCTION public\.create_direct_conversation\(uuid\) FROM anon/.test(mig041))
check('3.9 startDirect returns a truthful error instead of null-only failure',
  /error: friendly/.test(chatRepo))

console.log('\n═══ 4. P1-H5 — no fabricated success in chat ═══\n')

const chatPage = read('src/pages/Chat.jsx')
const reactBlock = chatPage.slice(chatPage.indexOf('const react = async'), chatPage.indexOf('const attach = async'))

check('4.1 react() wraps the call in try/catch', /try\s*\{/.test(reactBlock) && /catch/.test(reactBlock))
check('4.2 react() reports unavailability instead of silent success',
  /hazipatikani/.test(reactBlock))
check('4.3 resolveMedia() does not toast before knowing the outcome',
  !/const resolveMedia = async \(msgId, choice\) => \{\s*\n\s*await chatService\.resolveMedia[\s\S]{0,200}?onToast\?\.\(\s*\n?\s*choice === 'data-now'/.test(chatPage))
check('4.4 resolveMedia() reports failure on throw', /Uamuzi wa media haukuhifadhiwa/.test(chatPage))

console.log('\n═══ 5. P1-H2/H3 — SECURITY DEFINER hardening ═══\n')

const mig040 = read('supabase/migrations/040_security_definer_hardening.sql')

const hardened = [
  'can_see_post', 'is_blocked_by', 'is_space_member',
  'is_conversation_participant', 'is_conversation_creator', 'is_chat_group_owner',
  'ensure_profile', 'handle_new_user', 'update_follow_counts', 'update_friends_count',
  'update_reaction_count', 'update_comment_count', 'update_poll_votes_count',
  'update_share_count',
]
for (const fn of hardened) {
  const idx = mig040.indexOf(`FUNCTION public.${fn}(`)
  const seg = idx === -1 ? '' : mig040.slice(idx, idx + 900)
  check(`5.x ${fn} redefined with empty search_path`,
    idx !== -1 && /SET search_path = ''/.test(seg))
}

check('5.20 every public helper function is revoked from anon',
  ['can_see_post', 'is_blocked_by', 'is_space_member', 'is_conversation_participant',
   'is_conversation_creator', 'is_chat_group_owner', 'ensure_profile']
    .every(fn => new RegExp(`REVOKE ALL ON FUNCTION public\\.${fn}\\([^)]*\\) FROM anon`).test(mig040)))

check('5.21 no unqualified table reference remains in a hardened body',
  !/\bFROM (profiles|posts|blocks|follows|friendships|space_members|chat_participants|chat_conversations|comments|reactions|poll_options)\b(?!\s*\.)/.test(
    mig040.replace(/--.*$/gm, '')))

check('5.22 040 provides verification queries for the config invariant',
  /search_path=""|prosecdef/.test(mig040))

// 042 closes the gap the live verification run exposed: on a schema with
// Supabase's default privileges, REVOKE ... FROM PUBLIC alone does not deny
// anon, because pg_default_acl grants EXECUTE directly to anon as well.
const mig042 = read('supabase/migrations/042_revoke_anon_from_all_rpcs.sql')
check('5.23 042 revokes PUBLIC as well as anon on definer functions',
  /REVOKE ALL ON FUNCTION public\.%I\(%s\) FROM PUBLIC/.test(mig042) &&
  /REVOKE ALL ON FUNCTION public\.%I\(%s\) FROM anon/.test(mig042))
check('5.24 042 keeps the service-only RPCs out of reach of clients',
  /credit_mb/.test(mig042) && /cleanup_expired_relay_queue/.test(mig042))
check('5.25 042 asserts authenticated is not over-revoked',
  /authenticated_CANNOT_execute/.test(mig042))

console.log(`\n═══ RESULTS: ${passed} passed, ${failed} failed ═══\n`)
process.exit(failed === 0 ? 0 : 1)
