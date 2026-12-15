// Source contract: community governance live calls must interpret the same
// values as the service/UI contract (which the mock repository follows).
//
// Found mismatches:
//   - UI passes 'approved' | 'rejected'; live treated the string as a boolean,
//     so 'rejected' (truthy) approved the member.
//   - UI passes 'resolved' | 'dismissed'; the RPC expects 'uphold' | 'dismiss'.
//   - Service calls logAudit(spaceId, action, detail); live expected an object,
//     so every audit row recorded action 'update' with empty details.
//   - UI passes an emergency patch object; live used Boolean(object) = true,
//     so emergency could never be disabled.
//   - Service expects getLearning() to return an array; live returns { items }.
//
// Source checks only — no Supabase request.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const repository = readFileSync(join(root, 'src/data/repositories/supabaseSpacesRepository.js'), 'utf8')
const service = readFileSync(join(root, 'src/services/spacesService.js'), 'utf8')
const manage = readFileSync(join(root, 'src/components/spaces/CommunityManage.jsx'), 'utf8')

const slice = (source, startMarker, endMarker) => {
  const start = source.indexOf(startMarker)
  assert.ok(start >= 0, `missing method: ${startMarker}`)
  const end = source.indexOf(endMarker, start + startMarker.length)
  assert.ok(end > start, `missing end marker after: ${startMarker}`)
  return source.slice(start, end)
}

/* The UI really does pass these decision strings — keep the premise honest. */
assert.match(manage, /reviewReq\(r\.userId, 'approved'\)/, 'UI approves with the string decision')
assert.match(manage, /reviewReq\(r\.userId, 'rejected'\)/, 'UI rejects with the string decision')

const review = slice(repository, '  async reviewJoinRequest(spaceId, userId, approve = true) {', '\n  async revokePrivateInvite(')
assert.match(review, /const approved = approve === true \|\| approve === 'approved' \|\| approve === 'approve'/, 'decision strings are resolved explicitly')
assert.match(review, /status: approved \? 'active' : 'left'/, 'membership status uses the resolved decision')
assert.match(review, /approved,/, 'the result reports the resolved decision')

const dispute = slice(repository, '  async resolveDispute(spaceId, disputeId, status) {', '\n  async restoreCommunityVersion(')
assert.match(dispute, /status === 'resolved' \|\| status === 'uphold'/, 'resolved maps to the RPC action')
assert.match(dispute, /status === 'dismissed' \|\| status === 'dismiss'/, 'dismissed maps to the RPC action')
assert.match(dispute, /reason: 'invalid-status'/, 'unknown statuses are rejected')
assert.match(dispute, /changed: true, status: action === 'uphold' \? 'resolved' : 'dismissed'/, 'the mock-contract shape is returned')

const audit = slice(repository, '  async logAudit(spaceId, actionOrPayload, detail = \'\') {', '\n  async publishCommunityConfig(')
assert.match(audit, /typeof actionOrPayload === 'string'/, 'the service string form is accepted')
assert.match(audit, /details: detail \? \{ detail: String\(detail\) \} : \{\}/, 'detail text is preserved in the payload')
assert.match(audit, /payload\.action \|\| 'update'/, 'the supplied action reaches the RPC')

const emergencyService = slice(service, '  async setEmergency(spaceId, patch) {', '\n  async getEmergency(')
assert.match(emergencyService, /this\.setCommunityConfig\(spaceId, \{ emergency: res\.emergency \}\)/, 'the emergency snapshot is written to the config the UI reads')
assert.match(emergencyService, /haikuthibitishwa/, 'an unconfirmed config write is reported instead of assumed')

const emergency = slice(repository, '  async setEmergency(spaceId, patch) {', '\n  async setEngagement(')
assert.doesNotMatch(emergency, /p_enabled: Boolean\(enabled\)/, 'the object patch is no longer coerced to true')
assert.match(emergency, /typeof settings\.enabled === 'boolean'/, 'an explicit boolean is honored')
assert.match(emergency, /Boolean\(settings\.lockdown === true \|\| settings\.postingPaused === true\)/, 'flags derive the server boolean')
assert.match(emergency, /reason: 'announcement-unsupported'/, 'the unpersisted announcement fails instead of pretending')
assert.match(emergency, /emergency: \{ lockdown: enabled, postingPaused: enabled, at: Date\.now\(\) \}/, 'the UI contract shape is returned')

const learning = slice(service, '  async getChannelLearning(spaceId = null) {', '\n  /* Hatua 5:')
assert.match(learning, /spacesRepository\.getLearning\(spaceId\)/, 'the channel scope reaches the repository')
assert.match(learning, /Array\.isArray\(rows\?\.items\) \? rows\.items : \[\]/, 'live { items } is normalized before .map')

const liveLearning = slice(repository, '  async getLearning(spaceId) {', '\n  async listAudit(')
assert.match(liveLearning, /if \(!spaceId\) throw new ValidationError/, 'a missing channel id fails explicitly')
assert.match(liveLearning, /p_space: spaceId/, 'the space id is sent to the RPC')
assert.match(liveLearning, /Array\.isArray\(data\.learning\)/, 'the RPC { learning } payload is extracted')
assert.match(liveLearning, /if \(!data\?\.ok\)/, 'denied learning reads throw')
assert.match(liveLearning, /state: row\.isPublished \? 'replay' : 'upcoming'/, 'DB rows are mapped to the UI contract')

/* ── Live list RPCs return { ok, <key>: [...] } wrappers ─────── */
const lists = [
  ['listAudit', 'audit'],
  ['listChannelBlocks', 'blocks'],
  ['listChannelFollowers', 'followers'],
  ['listCommunityVersions', 'versions'],
  ['listDisputes', 'disputes'],
  ['listFeaturedPosts', 'featuredPosts'],
]
for (const [method, key] of lists) {
  const body = slice(repository, `  async ${method}(spaceId) {`, '\n  async ')
  assert.match(body, new RegExp(`rpcList\\(data, '${key}', '${method}'`), `${method} extracts the ${key} array`)
}

/* ── Write RPCs return { ok, ... }; service/UI expect { changed } ── */
const featuredPost = slice(repository, '  async setFeaturedPost() {', '\n  async setIdentityMode(')
assert.match(featuredPost, /code: 'LIVE_NOT_IMPLEMENTED'/, 'the placeholder feature toggle fails closed')

const rules = slice(repository, '  async setSpaceRules(spaceId, rules) {', '\n  async setTeamPermissions(')
assert.match(rules, /\.\.\.\(row\.private_config \|\| \{\}\), rules/, 'rules are merged into private_config')
assert.doesNotMatch(rules, /update\(\{ private_config: \{ rules/, 'private_config is not replaced by { rules }')
assert.match(rules, /changed: true, rules/, 'the UI contract shape is returned')

const teamPerms = slice(repository, '  async setTeamPermissions(spaceId, userId, perms) {', '\n  async setTeamRole(')
assert.match(teamPerms, /changed: true, permissions/, 'team permissions report changed')

const teamRole = slice(repository, '  async setTeamRole(spaceId, userId, role) {', '\n  async transferOwnership(')
assert.match(teamRole, /\.select\('user_id'\)/, 'role change confirms a row was updated')
assert.match(teamRole, /changed: Boolean\(data\)/, 'role change reports the real outcome')

const transfer = slice(repository, '  async transferOwnership(spaceId, newOwnerId) {', '\n  async updateCommunityIdentity(')
assert.match(transfer, /'owner-only'/, 'the RPC owner_only code maps to the UI reason')
assert.match(transfer, /changed: true, newOwner/, 'a transfer reports changed')

const identity = slice(repository, '  async updateCommunityIdentity(spaceId, patch = {}) {', '\n}')
assert.match(identity, /patch\.description \|\| patch\.purpose \|\| patch\.tagline/, 'UI identity fields map to description')
assert.match(identity, /changed: true/, 'identity saves report changed')

const draft = slice(repository, '  async saveCommunityDraft(spaceId, draft) {', '\n  async setCommunityConfig(')
assert.match(draft, /saved: true/, 'draft saves report saved')

const publish = slice(repository, '  async publishCommunityConfig(spaceId) {', '\n  async resolveDispute(')
assert.match(publish, /changed: true, version/, 'publishing reports changed + version')

const restore = slice(repository, '  async restoreCommunityVersion(spaceId, versionId) {', '\n  async reviewJoinRequest(')
assert.match(restore, /changed: true, version/, 'restoring reports changed + version')

const engagement = slice(repository, '  async setEngagement(spaceId, payload = {}) {', '\n  async setFeaturedGroup(')
assert.match(engagement, /changed: true, engagement/, 'engagement toggles report changed')

const clearDraft = slice(repository, '  async clearCommunityDraft(spaceId) {', '\n  async deleteSpacePost(')
assert.match(clearDraft, /cleared: true/, 'draft removal reports cleared')

const fileDispute = slice(repository, '  async fileDispute(spaceId, payload = {}) {', '\n  async getAccess(')
assert.match(fileDispute, /filed: true, id: data\.disputeId/, 'dispute filing reports filed + id')

assert.match(audit, /logged: false/, 'the placeholder audit write reports that nothing was persisted')

const page = readFileSync(join(root, 'src/components/spaces/ChannelPage.jsx'), 'utf8')
const component = readFileSync(join(root, 'src/components/spaces/ChannelLearning.jsx'), 'utf8')
assert.match(page, /<ChannelLearning spaceId=\{id\} \/>/, 'the channel id is passed to the learning section')
assert.match(component, /useAsyncResult\(\(\) => spacesService\.getChannelLearning\(spaceId\)/, 'the component loads by channel scope')
assert.match(component, /onClick=\{result\.reload\}/, 'a failed learning read offers retry')

console.log('Space governance contract passed (53 source checks; no Supabase request).')
