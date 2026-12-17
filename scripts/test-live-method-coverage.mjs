// Static check: every repository method the app calls must have a LIVE implementation.
// In live mode the repository proxies (src/data/repositories/index.js) turn a missing
// method into a "not connected" error at runtime — this finds them before users do.
import fs from 'node:fs'
import path from 'node:path'
const R = 'src/data/repositories'
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : /\.(jsx?|mjs)$/.test(e.name) ? [path.join(d, e.name)] : [])
const methodsOf = (file) => new Set([...fs.readFileSync(file, 'utf8').matchAll(/^\s+(?:async\s+)?([a-zA-Z_]\w*)\s*\([^)]*\)\s*\{/gm)].map((m) => m[1]))
const idx = fs.readFileSync(`${R}/index.js`, 'utf8')
const setOf = (name) => new Set([...(idx.match(new RegExp(`const ${name} = new Set\\(\\[([\\s\\S]*?)\\]\\)`))?.[1] || '').matchAll(/'(\w+)'/g)].map((m) => m[1]))
const live = {
  contentRepository: methodsOf(`${R}/supabaseContentRepository.js`),
  identityRepository: methodsOf(`${R}/supabaseIdentityRepository.js`),
  chatRepository: methodsOf(`${R}/supabaseChatRepository.js`),
  activityRepository: methodsOf(`${R}/supabaseActivityRepository.js`),
  spacesRepository: methodsOf(`${R}/supabaseSpacesRepository.js`),
  systemRepository: methodsOf(`${R}/supabaseSystemRepository.js`),
  contactsRepository: methodsOf(`${R}/supabaseContactsRepository.js`),
  businessRepository: methodsOf(`${R}/supabaseBusinessRepository.js`),
  gunduaRepository: new Set([...setOf('LIVE_GUNDUA_FRIENDSHIP_METHODS'), ...setOf('LIVE_GUNDUA_DISCOVERY_METHODS')]),
}
const calls = new Map()
for (const f of walk('src')) {
  const relative = f.split(path.sep).join('/')
  if (relative.startsWith(`${R}/`)) continue
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/\b(\w+Repository)\.(\w+)\s*\(/g)) {
    if (!live[m[1]]) continue
    const k = `${m[1]}.${m[2]}`; if (!calls.has(k)) calls.set(k, new Set()); calls.get(k).add(f)
  }
}
const missing = [...calls.keys()].filter((k) => { const [r, m] = k.split('.'); return !live[r].has(m) }).sort()
console.log(`repository methods called by the app: ${calls.size}`)
console.log(`without a live implementation: ${missing.length}`)
for (const k of missing) console.log(`  MISSING  ${k}  ← ${[...calls.get(k)].join(', ')}`)
const ALLOW = (process.env.LIVE_COVERAGE_ALLOW || '').split(',').filter(Boolean)
const unexpected = missing.filter((k) => !ALLOW.includes(k))
process.exit(unexpected.length ? 1 : 0)
