import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const service = readFileSync(join(root, 'src/services/spacesService.js'), 'utf8')
const settings = readFileSync(join(root, 'src/components/spaces/CommunitySettings.jsx'), 'utf8')
const manage = readFileSync(join(root, 'src/components/spaces/CommunityManage.jsx'), 'utf8')
const start = service.indexOf('  async reviewSpacePost(')
const end = service.indexOf('\n  /* ── C2:', start)
assert.notEqual(start, -1)
assert.notEqual(end, -1)
const review = service.slice(start, end)
assert.match(review, /if \(!res\?\.changed\) return/)
assert.match(review, /let auditLogged = false[\s\S]*?auditLogged = audit\?\.ok !== false && audit\?\.logged !== false/)
assert.match(review, /return \{ changed: true,[\s\S]*?auditLogged \}/)
assert.match(settings, /res\.auditLogged === false[\s\S]*?kumbukumbu ya ukaguzi haikuhifadhiwa/i)
assert.match(manage, /res\.auditLogged === false[\s\S]*?kumbukumbu ya ukaguzi haikuhifadhiwa/i)
console.log('Moderation partial-success contract passed (5 checks; no backend request).')
