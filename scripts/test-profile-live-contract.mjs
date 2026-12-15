import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const identity = readFileSync(join(root, 'src/data/repositories/supabaseIdentityRepository.js'), 'utf8')
const panels = readFileSync(join(root, 'src/components/panels.jsx'), 'utf8')
const proposal = readFileSync(join(root, 'supabase/fixes/profile_location_PROPOSED_20261211.sql'), 'utf8')
const update = identity.slice(identity.indexOf('  async updateProfile('), identity.indexOf('\n  /* ── WRITE: Toggle follow'))
const currentUser = identity.slice(identity.indexOf('  async getCurrentUser()'), identity.indexOf('\n  /* ── READ: Single user'))

assert.doesNotMatch(currentUser, /_tableMissing/, 'missing profile schema is not represented by a synthetic profile')
assert.doesNotMatch(currentUser, /\.upsert\(/, 'profile recovery does not bypass the server-side ensure_profile RPC')
assert.match(currentUser, /ensure_profile[\s\S]*?throw parseSupabaseError\(error, 'getCurrentUser'\)/, 'missing-row recovery is server-owned and errors remain visible')
assert.match(update, /requireCurrentSession\('updateProfile'\)/, 'live profile writes require the current authenticated user')
assert.match(update, /patch\.displayName \?\? patch\.name/, 'UI display-name field is mapped to the repository field')
assert.match(update, /safePatch\.display_name = value/, 'display name maps to profiles.display_name')
assert.doesNotMatch(update, /safePatch\.location/, 'location is not written until the proposed column is actually deployed')
assert.match(update, /parseSupabaseError\(error, 'updateProfile'\)[\s\S]*?throw parsed/, 'write errors propagate instead of becoming success-shaped null')
const uploadAvatar = identity.slice(identity.indexOf('  async uploadAvatar('), identity.indexOf('  async uploadCover('))
const uploadCover = identity.slice(identity.indexOf('  async uploadCover('), identity.indexOf('  async deleteAvatar('))
const deleteAvatar = identity.slice(identity.indexOf('  async deleteAvatar('), identity.indexOf('  async deleteCover('))
const deleteCover = identity.slice(identity.indexOf('  async deleteCover('))
assert.match(uploadAvatar, /requireCurrentSession\('uploadAvatar'\)[\s\S]*?throw parseSupabaseError\(error, 'uploadAvatar'\)/, 'avatar upload requires auth and propagates failures')
assert.match(uploadCover, /requireCurrentSession\('uploadCover'\)[\s\S]*?\.select\('user_id'\)[\s\S]*?if \(!profile\)[\s\S]*?throw parseSupabaseError\(error, 'uploadCover'\)/, 'cover upload confirms the profile update and propagates failures')
assert.match(deleteAvatar, /requireCurrentSession\('deleteAvatar'\)[\s\S]*?if \(listError\) throw listError[\s\S]*?throw parseSupabaseError\(error, 'deleteAvatar'\)/, 'avatar deletion checks storage/profile results')
assert.match(deleteCover, /requireCurrentSession\('deleteCover'\)[\s\S]*?\.select\('user_id'\)[\s\S]*?if \(error\) throw error[\s\S]*?throw parseSupabaseError\(error, 'deleteCover'\)/, 'cover deletion confirms the row update and propagates failures')
assert.match(panels, /const patch = isSupabaseLive[\s\S]*?displayName: draft\.name\.trim\(\)/, 'live UI sends the expected field name')
assert.match(panels, /catch \(error\)[\s\S]*?Wasifu haukuhifadhiwa/, 'UI surfaces failed saves without closing as successful')
assert.match(panels, /disabled=\{isSupabaseLive\}[\s\S]*?profile-location-unavailable/, 'location is not offered as a live write before the schema is available')
assert.match(proposal, /REVIEW-ONLY[\s\S]*NOT applied[\s\S]*ALTER TABLE public\.profiles[\s\S]*ADD COLUMN IF NOT EXISTS location text/, 'location schema work remains a review-only additive proposal')

console.log('Live profile contract passed (16 source checks; no Supabase request).')
