// Source contract: private-channel media/publishing live paths must not
// fabricate success or hide read failures.
//
// Migrations 074/075 expose RPCs whose request/feature writes are
// placeholders (they return ids/ok without storing durable state), and the
// earlier repository wrappers caught every error and returned empty/default
// values. Both patterns make the UI believe a failed or unpersisted action
// succeeded. This test locks the fail-closed behaviour in source only — it
// performs no Supabase request.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const repository = readFileSync(join(root, 'src/data/repositories/supabaseContentRepository.js'), 'utf8')
const service = readFileSync(join(root, 'src/services/spacesService.js'), 'utf8')
const settings = readFileSync(join(root, 'src/components/spaces/CommunitySettings.jsx'), 'utf8')

const slice = (source, startMarker, endMarker) => {
  const start = source.indexOf(startMarker)
  assert.ok(start >= 0, `missing method: ${startMarker}`)
  const end = source.indexOf(endMarker, start + startMarker.length)
  assert.ok(end > start, `missing end marker after: ${startMarker}`)
  return source.slice(start, end)
}

/* ── Placeholder writes stay blocked ─────────────────────────── */
const requestDistribution = slice(repository, '  async requestMediaDistribution() {', '\n  async setGlobalMedia(')
assert.match(requestDistribution, /throw liveUnavailable\(\s*'requestMediaDistribution'/, 'media request throws instead of reporting placeholder success')
assert.doesNotMatch(requestDistribution, /private_channel_request_media_distribution/, 'placeholder RPC is not called')

const setGlobalMedia = slice(repository, '  async setGlobalMedia() {', '\n  async setPublishing(')
assert.match(setGlobalMedia, /throw liveUnavailable\(\s*'setGlobalMedia'/, 'feature/pin throws instead of reporting placeholder success')
assert.doesNotMatch(setGlobalMedia, /private_channel_set_global_media/, 'placeholder RPC is not called')

/* ── Reads propagate failures instead of returning defaults ──── */
const getGlobalMedia = slice(repository, '  async getGlobalMedia(spaceId) {', '\n  async getMediaRequest(')
assert.match(getGlobalMedia, /if \(error\) throw handleError\(error, 'getGlobalMedia'\)/, 'list-media RPC errors propagate')
assert.match(getGlobalMedia, /if \(!data\?\.ok\) throw rpcFailure\('getGlobalMedia'/, 'denied list-media responses throw')
assert.doesNotMatch(getGlobalMedia, /return \{ items: \[\], total: 0 \}/, 'no silent empty media list')

const getMediaRequest = slice(repository, '  async getMediaRequest(spaceId, requestId) {', '\n  async getPublishing(')
assert.match(getMediaRequest, /if \(error\) throw handleError\(error, 'getMediaRequest'\)/, 'media-request read errors propagate')
assert.match(getMediaRequest, /if \(!data\?\.ok\) throw rpcFailure\('getMediaRequest'/, 'not_implemented/denied responses throw')
assert.doesNotMatch(getMediaRequest, /return null/, 'no silent null on failure')

const getPublishing = slice(repository, '  async getPublishing(spaceId) {', '\n  /* Repost kwenye live')
assert.match(getPublishing, /if \(error\) throw handleError\(error, 'getPublishing'\)/, 'publishing read errors propagate')
assert.match(getPublishing, /if \(!data\?\.ok\) throw rpcFailure\('getPublishing'/, 'denied publishing responses throw')
assert.match(getPublishing, /config/, 'publishing config is returned')

const setPublishing = slice(repository, '  async setPublishing(spaceId, config) {', '\n}')
assert.match(setPublishing, /if \(error\) throw handleError\(error, 'setPublishing'\)/, 'publishing write errors propagate')
assert.match(setPublishing, /if \(!data\?\.ok\) throw rpcFailure\('setPublishing'/, 'rejected publishing writes throw')

/* ── Service and UI surface the blocked action ───────────────── */
const serviceRequest = slice(service, '  async requestMediaDistribution(spaceId) {', '\n  async getIdentity(')
assert.match(serviceRequest, /code: 'LIVE_NOT_IMPLEMENTED'/, 'service reports the request as unavailable, not as done')

const caught = [...settings.matchAll(/catch \(error\) \{[\s\S]{0,200}?onToast\?\./g)]
assert.ok(caught.length >= 3, 'publishing, media approval and request handlers report failures to the user')

console.log('Private-channel media contract passed (17 source checks; no Supabase request).')
