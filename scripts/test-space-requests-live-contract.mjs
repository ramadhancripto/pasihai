import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const service = readFileSync(join(root, 'src/services/spacesService.js'), 'utf8')
const repository = readFileSync(join(root, 'src/data/repositories/supabaseSpacesRepository.js'), 'utf8')
const home = readFileSync(join(root, 'src/components/spaces/CommunityHome.jsx'), 'utf8')
const manage = readFileSync(join(root, 'src/components/spaces/CommunityManage.jsx'), 'utf8')

const listStart = service.indexOf('  async listJoinRequests(spaceId) {')
const listEnd = service.indexOf('\n  async reviewJoinRequest', listStart)
const listMethod = service.slice(listStart, listEnd)
assert.match(listMethod, /await spacesRepository\.listJoinRequests\(spaceId\)/, 'service resolves the repository promise')
assert.match(listMethod, /Array\.isArray\(items\)/, 'service returns a concrete array, not a pending Promise')

const repoListStart = repository.indexOf('  async listJoinRequests(spaceId) {')
const repoListEnd = repository.indexOf('\n  async logAudit', repoListStart)
const repoList = repository.slice(repoListStart, repoListEnd)
assert.match(repoList, /\.eq\('status', 'pending'\)/, 'requests are limited to pending memberships')
assert.match(repoList, /throw handleError\(err, 'listJoinRequests'\)/, 'read failures propagate instead of appearing as no requests')
const reviewStart = repository.indexOf('  async reviewJoinRequest(spaceId, userId, approve = true) {')
const reviewEnd = repository.indexOf('\n  async revokePrivateInvite', reviewStart)
const review = repository.slice(reviewStart, reviewEnd)
assert.match(review, /\.select\('user_id'\)[\s\S]*?\.maybeSingle\(\)[\s\S]*?changed: Boolean\(data\)/, 'review confirms a row was actually changed')
assert.match(repository, /async listMyRequests\(\)[\s\S]*?auth\.getUser\(\)[\s\S]*?\.eq\('status', 'pending'\)[\s\S]*?spaces\.visibility/, 'own pending requests are read from authenticated rows')
assert.match(repository, /throw parseSupabaseError\(error, 'listMyRequests'\)/, 'own-request read errors propagate')

assert.match(home, /useAsyncResult\([\s\S]*?spacesService\.listJoinRequests/, 'community home tracks request loading/errors')
assert.match(home, /Array\.isArray\(requests\?\.items\)/, 'pending-request rendering cannot call filter on a Promise')
assert.match(home, /requestsResult\.error[\s\S]*?role="alert"[\s\S]*?requestsResult\.reload/, 'request load errors have a retryable visible state')
assert.match(manage, /catch \(error\)[\s\S]*?Kitendo hakikufanikiwa/, 'review action failures are surfaced')

console.log('Live community request contract passed (10 source checks; no Supabase request).')
