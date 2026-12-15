import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const content = readFileSync(join(root, 'src/data/repositories/supabaseContentRepository.js'), 'utf8')
const gundua = readFileSync(join(root, 'src/pages/Gundua.jsx'), 'utf8')
const entity = readFileSync(join(root, 'src/components/gundua/GunduaPanels.jsx'), 'utf8')
const livePanel = readFileSync(join(root, 'src/components/feed/FeedPanels.jsx'), 'utf8')

const method = (name, next) => {
  const start = content.indexOf(`  async ${name}`)
  const end = content.indexOf(`\n  /* ──`, start)
  assert.notEqual(start, -1, `${name} exists`)
  const chunk = content.slice(start, end === -1 ? undefined : end)
  if (next) assert.ok(chunk.includes(next), `${name} has expected boundary`)
  return chunk
}
assert.match(method('joinLive()'), /liveUnavailable\([\s\S]*?joinLive/)
assert.match(method('listJoinedLive()'), /liveUnavailable\([\s\S]*?listJoinedLive/)
assert.match(method('startLive()'), /liveUnavailable\([\s\S]*?startLive/)
assert.match(method('endLive(id)'), /requireCurrentSession\('endLive'\)[\s\S]*?\.eq\('host_id', user\.id\)[\s\S]*?select\('id'\)[\s\S]*?if \(!data\) throw/)
assert.match(gundua, /joinLive: async \(item\)[\s\S]*?if \(!result\?\.joined\) throw[\s\S]*?catch \(error\)/)
assert.match(gundua, /listJoinedLive\(\)[\s\S]*?Array\.isArray\(ids\)[\s\S]*?setJoinedLiveState\(error\?\.code === 'LIVE_NOT_IMPLEMENTED' \? 'unavailable' : 'error'\)/)
assert.match(entity, /joinedLiveState === 'unavailable'[\s\S]*?role="status"[\s\S]*?server haina ufuatiliaji/)
assert.match(livePanel, /catch \(error\)[\s\S]*?Kitendo cha Live hakikufanikiwa/)
const history = method('listMyLive()')
assert.match(history, /state: row\.state,/)
assert.doesNotMatch(history, /state: row\.state === 'ended' \? 'replay'/)

console.log('Live-session honesty contract passed (10 source checks; no Supabase request).')
