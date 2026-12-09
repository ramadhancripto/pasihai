const fs = require('node:fs')
const path = require('node:path')

// Replicate the exact test logic
const R = 'src/data/repositories'
const walkFn = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walkFn(path.join(d, e.name)) : /\.(jsx?|mjs)$/.test(e.name) ? [path.join(d, e.name)] : [])
const methodsOf = (file) => new Set([...fs.readFileSync(file, 'utf8').matchAll(/^\s+(?:async\s+)?([a-zA-Z_]\w*)\s*\([^)]*\)\s*\{/gm)].map((m) => m[1]))
const idx = fs.readFileSync(R + '/index.js', 'utf8')

function setOf(name) {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const regex = new RegExp('const ' + escapedName + ' = new Set\\(\\[([\\s\\S]*?)\\]\\)')
  const matchResult = idx.match(regex)
  if (!matchResult || !matchResult[1]) return new Set()
  const content = matchResult[1]
  const methods = new Set()
  const methodRegex = /'(\w+)'/g
  let matchResult2
  while ((matchResult2 = methodRegex.exec(content)) !== null) {
    methods.add(matchResult2[1])
  }
  return methods
}

const live = {
  contentRepository: methodsOf(R + '/supabaseContentRepository.js'),
  identityRepository: methodsOf(R + '/supabaseIdentityRepository.js'),
  chatRepository: methodsOf(R + '/supabaseChatRepository.js'),
  activityRepository: methodsOf(R + '/supabaseActivityRepository.js'),
  spacesRepository: methodsOf(R + '/supabaseSpacesRepository.js'),
  systemRepository: methodsOf(R + '/supabaseSystemRepository.js'),
  contactsRepository: methodsOf(R + '/supabaseContactsRepository.js'),
  gunduaRepository: new Set([...setOf('LIVE_GUNDUA_FRIENDSHIP_METHODS'), ...setOf('LIVE_GUNDUA_DISCOVERY_METHODS')]),
}

const walk2 = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk2(path.join(d, e.name)) : /\.(jsx?|mjs)$/.test(e.name) ? [path.join(d, e.name)] : [])

const calls = new Map()
for (const f of walk2('src')) {
  if (f.startsWith(R)) continue
  const content = fs.readFileSync(f, 'utf8')
  for (const m of content.matchAll(/\b(\w+Repository)\.(\w+)\s*\(/g)) {
    const repo = m[1]
    const method = m[2]
    if (!live[repo]) continue
    const k = repo + '.' + method
    if (!calls.has(k)) calls.set(k, new Set())
    calls.get(k).add(f)
  }
}

console.log('Total called methods:', calls.size)

const missing = [...calls.keys()].filter((k) => {
  const [r, m] = k.split('.')
  return !live[r].has(m)
}).sort()

console.log('\nMethods called but NOT in live implementations:', missing.length)
for (const k of missing) {
  console.log('  MISSING  ' + k + '  ← ' + [...calls.get(k)].join(', '))
}

console.log('\n=== SUMMARY ===')
console.log('Total called:', calls.size)
console.log('Missing:', missing.length)
console.log('Coverage:', calls.size - missing.length)