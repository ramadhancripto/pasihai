// ══════════════════════════════════════════════════════════════
// PASIHAI — Regression: Phase 4 message reactions
//
// The mission requires reactions to stay OPEN until genuinely implemented
// and tested. This suite exists to make that claim checkable: it asserts
// the live repository no longer throws NOT_IMPLEMENTED and that the
// migration's authorization shape holds.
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

const repo = read('src/data/repositories/supabaseChatRepository.js')
const repoCode = code(repo)
const mig = read('supabase/migrations/045_message_reactions.sql')
const chatSvc = read('src/services/chatService.js')

function methodBody(name) {
  // Match both `async foo(` and plain `foo(` — subscribeTyping is synchronous.
  let start = repoCode.indexOf(`async ${name}(`)
  if (start === -1) start = repoCode.indexOf(`\n  ${name}(`)
  if (start === -1) return ''
  let paren = 0
  let i = repoCode.indexOf('(', start)
  for (; i < repoCode.length; i++) {
    if (repoCode[i] === '(') paren++
    else if (repoCode[i] === ')') { paren--; if (paren === 0) break }
  }
  let depth = 0
  const from = repoCode.indexOf('{', i)
  for (i = from; i < repoCode.length; i++) {
    if (repoCode[i] === '{') depth++
    else if (repoCode[i] === '}') { depth--; if (depth === 0) break }
  }
  return repoCode.slice(from, i + 1)
}

console.log('\n═══ 1. The stub is gone ═══\n')

const react = methodBody('reactToMessage')
check('1.1 reactToMessage no longer throws NOT_IMPLEMENTED',
  !/NOT_IMPLEMENTED/.test(react), 'still a stub')
check('1.2 it accepts (conversationId, messageId, reaction)',
  /async reactToMessage\(conversationId, messageId, reaction = 'heart'\)/.test(repoCode))
check('1.3 it writes to message_reactions', /from\('message_reactions'\)/.test(react))

console.log('\n═══ 2. Behaviour of the implementation ═══\n')

check('2.1 validates the emoji against the schema domain',
  /ALLOWED = \['like', 'heart', 'clap', 'fire', 'laugh', 'sad'\]/.test(react))
check('2.2 refuses a message from another conversation',
  /message\.conversation_id !== conversationId/.test(react))
check('2.3 same emoji again toggles the reaction off',
  /existing\.emoji === reaction/.test(react) && /\.delete\(\)/.test(react))
check('2.4 a different emoji replaces the existing one',
  /\.update\(\{ emoji: reaction \}\)/.test(react))
check('2.5 a new reaction is an insert', /\.insert\(\{ message_id: messageId/.test(react))
check('2.6 returns counts derived from real rows',
  /counts\[row\.emoji\] = \(counts\[row\.emoji\] \|\| 0\) \+ 1/.test(repo))
check('2.7 returns the caller\'s own choice separately',
  /if \(row\.user_id === user\.id\) mine = row\.emoji/.test(repo))
// Test the CODE, not the prose: the docblock above this method literally
// contains the word "optimistically" while describing that we do NOT do it.
check('2.8 no optimistic/fabricated counts',
  !/optimistic|tempCount|fakeCount/.test(repoCode))

console.log('\n═══ 3. No N+1 for a thread ═══\n')

const thread = methodBody('listThreadReactions')
check('3.1 listThreadReactions exists', thread.length > 100)
check('3.2 it uses one IN query, not one query per message',
  /\.in\('message_id', ids\)/.test(thread))
check('3.3 it short-circuits on an empty thread',
  /ids\.length === 0/.test(thread))
check('3.4 it groups by message id',
  /byMessage\[row\.message_id\]/.test(thread))

console.log('\n═══ 3b. Read receipts ═══\n')

const markRead = methodBody('markThreadRead')
const readState = methodBody('listReadState')
check('3b.1 markThreadRead exists', markRead.length > 100)
check('3b.2 it advances only the caller\'s row',
  /\.eq\('conversation_id', conversationId\)/.test(markRead) &&
  /\.eq\('user_id', user\.id\)/.test(markRead))
check('3b.3 it reports failure for a non-participant',
  /Wewe si mshiriki/.test(markRead))
check('3b.4 it selects the row back, so success is evidence not assumption',
  /\.select\('conversation_id, last_read_at'\)/.test(markRead))
check('3b.5 it does not touch anyone else\'s marker',
  !/\.update\(\{[^}]*\}\)[\s\S]{0,200}\.neq\('user_id'/.test(markRead))
check('3b.6 listReadState exists', readState.length > 80)
check('3b.7 listReadState excludes the caller',
  /p\.user_id !== user\.id/.test(readState))
check('3b.8 listReadState returns the other side\'s real marker',
  /lastReadAt: p\.last_read_at/.test(readState))

console.log('\n═══ 3c. Typing indicators ═══\n')

const subTyping = methodBody('subscribeTyping')
const sendTyping = methodBody('sendTyping')
check('3c.1 subscribeTyping exists', subTyping.length > 100)
check('3c.2 typing uses a broadcast channel, not a table',
  /broadcast/.test(subTyping) && !/from\('/.test(subTyping))
check('3c.3 the sender does not receive its own typing events',
  /self: false/.test(subTyping))
check('3c.4 subscribeTyping removes the channel on unsubscribe',
  /removeChannel/.test(subTyping))
check('3c.5 sendTyping exists', sendTyping.length > 80)
check('3c.6 sendTyping carries a REAL userId', /const userId = authData\?\.user\?\.id/.test(sendTyping))
check('3c.7 sendTyping reports false instead of pretending when no channel',
  /if \(!channel\) return false/.test(sendTyping))
check('3c.8 typing state is never persisted',
  !/chat_messages|chat_participants/.test(subTyping) && !/insert|upsert/.test(sendTyping))

console.log('\n═══ 4. Migration 045 shape ═══\n')

check('4.1 table created', /CREATE TABLE IF NOT EXISTS public\.message_reactions/.test(mig))
check('4.2 RLS enabled and forced',
  /ENABLE ROW LEVEL SECURITY/.test(mig) && /FORCE ROW LEVEL SECURITY/.test(mig))
check('4.3 one reaction per user per message (composite PK)',
  /PRIMARY KEY \(message_id, user_id\)/.test(mig))
check('4.4 emoji domain constrained to the same six as posts',
  /CHECK \(emoji IN \('like','heart','clap','fire','laugh','sad'\)\)/.test(mig))
check('4.5 SELECT requires active chat participation',
  /message_reactions_select_participant[\s\S]{0,400}chat_group_is_active/.test(mig))
check('4.6 SELECT is not USING (true)',
  !/POLICY message_reactions_select_participant[\s\S]{0,200}USING \(true\)/.test(mig))
check('4.7 INSERT pinned to auth.uid()',
  /user_id = auth\.uid\(\)/.test(mig))
check('4.8 INSERT refuses a soft-deleted message',
  /AND m\.deleted_at IS NULL/.test(mig))
check('4.9 UPDATE limited to own rows', /message_reactions_update_own[\s\S]{0,160}USING \(user_id = auth\.uid\(\)\)/.test(mig))
check('4.10 DELETE limited to own rows', /message_reactions_delete_own[\s\S]{0,160}USING \(user_id = auth\.uid\(\)\)/.test(mig))
// Must match the post table exactly: `public.reactions`, not
// `public.message_reactions` (which the rollback line legitimately names).
check('4.11 the existing post reactions table is untouched',
  !/ALTER TABLE public\.reactions\b|DROP TABLE (IF EXISTS )?public\.reactions\b/.test(mig))
check('4.12 anon revoked', /REVOKE ALL ON TABLE public\.message_reactions FROM anon/.test(mig))
check('4.13 rollback documented', /Rollback:/.test(mig))

console.log('\n═══ 5. Service surface ═══\n')

check('5.1 chatService.reactToMessage forwards to the repository',
  /reactToMessage\(convId, msgId, reaction = 'heart'\)/.test(chatSvc) &&
  /chatRepository\.reactToMessage/.test(chatSvc))
for (const m of ['markThreadRead', 'listReadState', 'subscribeTyping', 'sendTyping']) {
  check(`5.x chatService exposes ${m}`, new RegExp(`\\b${m}\\(`).test(chatSvc))
}
check('5.2 every new chat capability degrades safely when absent',
  (chatSvc.match(/typeof chatRepository\.\w+ !== 'function'/g) || []).length >= 4)

console.log(`\n═══ RESULTS: ${passed} passed, ${failed} failed ═══\n`)
process.exit(failed === 0 ? 0 : 1)
