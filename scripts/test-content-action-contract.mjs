import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path) => readFileSync(join(root, path), 'utf8')
const mockContent = read('src/data/repositories/contentRepository.js')
const liveContent = read('src/data/repositories/supabaseContentRepository.js')
const panels = read('src/components/feed/FeedPanels.jsx')

assert.match(mockContent, /async toggleSaved\(item, options = \{\}\)[\s\S]*?const desired = typeof options === 'boolean' \? options : options\?\.desired[\s\S]*?nextSaved === exists/)
assert.match(panels, /feedService\.toggleSaved\(item, \{ desired \}\)/)
assert.doesNotMatch(panels, /feedService\.toggleSaved\(item\)/, 'offline-capable panel actions must always provide a desired state')

const like = liveContent.slice(liveContent.indexOf('  async toggleLike('), liveContent.indexOf('  async toggleSaved('))
const saved = liveContent.slice(liveContent.indexOf('  async toggleSaved('), liveContent.indexOf('  async isSaved('))
assert.match(like, /\.delete\(\)[\s\S]*?\.select\('user_id'\)[\s\S]*?\.maybeSingle\(\)[\s\S]*?toggleLike\.confirmDelete/)
assert.match(saved, /\.delete\(\)[\s\S]*?\.select\('id'\)[\s\S]*?\.maybeSingle\(\)[\s\S]*?toggleSaved\.confirmDelete/)
assert.match(like, /if \(remaining\) throw new RLSError/)
assert.match(saved, /if \(remaining\) throw new RLSError/)

console.log('Desired-state save and confirmed-delete contract passed (7 source checks; no Supabase request).')
