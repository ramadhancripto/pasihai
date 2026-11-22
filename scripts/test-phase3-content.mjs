// ══════════════════════════════════════════════════════════════
// PASIHAI — Regression: Phase 3 content writes
//
// Covers post edit/delete, repost, comment replies/edit/delete and the
// authorization shape they rely on. Runs offline.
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

const repo = read('src/data/repositories/supabaseContentRepository.js')
const repoCode = code(repo)
const feed = read('src/services/feedService.js')
const mig044 = read('supabase/migrations/044_comment_soft_delete_policy.sql')

// Pull a single method body out of the repository source.
function methodBody(name) {
  const start = repoCode.indexOf(`async ${name}(`)
  if (start === -1) return ''

  // Walk the parameter list to its closing paren first. Signatures like
  // `repost(postId, options = {})` contain a `{}` default, so naive
  // brace-matching from the first `{` would stop inside the parameters.
  let paren = 0
  let i = repoCode.indexOf('(', start)
  for (; i < repoCode.length; i++) {
    if (repoCode[i] === '(') paren++
    else if (repoCode[i] === ')') { paren--; if (paren === 0) break }
  }

  // Then match the method body braces.
  let depth = 0
  const from = repoCode.indexOf('{', i)
  for (i = from; i < repoCode.length; i++) {
    if (repoCode[i] === '{') depth++
    else if (repoCode[i] === '}') { depth--; if (depth === 0) break }
  }
  return repoCode.slice(from, i + 1)
}

console.log('\n═══ 1. Post writes ═══\n')

const updatePost = methodBody('updatePost')
const deletePost = methodBody('deletePost')
const repost = methodBody('repost')

check('1.1 updatePost exists', updatePost.length > 100)
check('1.2 updatePost scopes to the caller',
  /\.eq\('author_id', user\.id\)/.test(updatePost))
check('1.3 updatePost refuses an empty post',
  /haliwezi kuwa tupu/.test(updatePost))
check('1.4 updatePost refuses a no-op edit',
  /Hakuna mabadiliko/.test(updatePost))
check('1.5 updatePost returns what the database returned',
  /\.select\('id, text, visibility, updated_at'\)/.test(updatePost))
check('1.6 updatePost throws when no row matched',
  /maybeSingle\(\)/.test(updatePost) && /if \(!data\) throw/.test(updatePost))

check('1.7 deletePost exists', deletePost.length > 100)
check('1.8 deletePost is a soft delete, not a hard delete',
  /deleted_at/.test(deletePost) && !/\.delete\(\)/.test(deletePost))
check('1.9 deletePost scopes to the caller',
  /\.eq\('author_id', user\.id\)/.test(deletePost))
check('1.10 deletePost reports media cleanup honestly',
  /mediaCleanupPending/.test(deletePost))
check('1.11 deletePost will not re-delete an already deleted post',
  /\.is\('deleted_at', null\)/.test(deletePost))

check('1.12 repost exists', repost.length > 100)
check('1.13 repost verifies the original is visible before copying',
  /from\('posts'\)/.test(repost) && /hakuonekani kwako/.test(repost))
check('1.14 repost references the original explicitly',
  /repost_of: original\.id/.test(repost))
check('1.15 repost does not claim a native repost column',
  !/reposted_from:/.test(repost))

console.log('\n═══ 2. Comment writes ═══\n')

const updateComment = methodBody('updateComment')
const deleteComment = methodBody('deleteComment')
const addComment = methodBody('addComment')

check('2.1 updateComment exists', updateComment.length > 100)
check('2.2 updateComment scopes to the caller',
  /\.eq\('author_id', user\.id\)/.test(updateComment))
check('2.3 updateComment refuses empty text', /hayawezi kuwa tupu/.test(updateComment))
check('2.4 updateComment enforces the schema limit',
  /2000/.test(updateComment) && /marefu mno/.test(updateComment))
check('2.5 updateComment throws when no row matched',
  /if \(!data\) throw/.test(updateComment))

check('2.6 deleteComment exists', deleteComment.length > 100)
check('2.7 deleteComment is a soft delete',
  /deleted_at/.test(deleteComment) && !/\.delete\(\)/.test(deleteComment))
check('2.8 deleteComment scopes to the caller',
  /\.eq\('author_id', user\.id\)/.test(deleteComment))

check('2.9 addComment now WRITES parent_id', /insertData\.parent_id/.test(addComment))
check('2.10 addComment validates the parent exists',
  /from\('comments'\)/.test(addComment) && /hayapo au yamefutwa/.test(addComment))
check('2.11 addComment rejects a parent on another post',
  /parent\.post_id !== itemId/.test(addComment))
check('2.12 addComment returns parentId', /parentId: comment\.parent_id/.test(addComment))
check('2.13 reply validation happens before the insert',
  addComment.indexOf('insertData.parent_id') < addComment.indexOf(".insert(insertData)"))

console.log('\n═══ 3. Service wiring ═══\n')

for (const name of ['updatePost', 'deletePost', 'repost', 'updateComment', 'deleteComment']) {
  check(`3.x feedService exposes ${name}`,
    new RegExp(`async ${name}\\(`).test(feed) &&
    new RegExp(`contentRepository\\.${name}\\(`).test(feed))
}
check('3.1 feedService.addComment accepts options',
  /async addComment\(itemId, text, options = \{\}\)/.test(feed))
check('3.2 feedService forwards options',
  /contentRepository\.addComment\(itemId, text, options\)/.test(feed))

console.log('\n═══ 4. Migration 044 ═══\n')

check('4.1 author carve-out added to comments SELECT policy',
  /author_id = auth\.uid\(\)/.test(mig044))
check('4.2 deleted_at still gates the can_see_post branch',
  /OR \([\s\S]{0,120}deleted_at IS NULL/.test(mig044))
check('4.3 policy is replaced, not duplicated',
  /DROP POLICY IF EXISTS "comments_select_visible"/.test(mig044))
check('4.4 rollback documented', /Rollback:/.test(mig044))
check('4.5 root cause recorded', /ExecWithCheckOptions/.test(mig044))

console.log(`\n═══ RESULTS: ${passed} passed, ${failed} failed ═══\n`)
process.exit(failed === 0 ? 0 : 1)
