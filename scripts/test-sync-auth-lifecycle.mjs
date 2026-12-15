import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const auth = readFileSync(join(root, 'src/lib/AuthContext.jsx'), 'utf8')
const sync = readFileSync(join(root, 'src/utils/syncEngine.js'), 'utf8')
assert.match(auth, /if \(!isSupabaseLive \|\| !ownerId\) return undefined/)
assert.match(auth, /import\('\.\.\/utils\/syncEngine\.js'\)[\s\S]*?engine\.start\(\)/)
assert.match(auth, /return \(\) => \{[\s\S]*?active = false[\s\S]*?engine\?\.stop\(\)/)
assert.match(sync, /async processQueue\(\)[\s\S]*?if \(!isSupabaseLive\)[\s\S]*?if \(!isOnline\)/)
console.log('Auth-scoped sync lifecycle contract passed (4 source checks; no hosted request).')
