const fs = require('node:fs')
const path = require('node:path')

// Read index.js to get the LIVE_GUNDUA sets
const idx = fs.readFileSync('src/data/repositories/index.js', 'utf8')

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

// Get all LIVE_*_METHODS from index.js
const liveSets = {}
const setNames = [
  'LIVE_GUNDUA_DISCOVERY_METHODS',
  'LIVE_GUNDUA_FRIENDSHIP_METHODS'
]
for (const name of setNames) {
  liveSets[name] = setOf(name)
  console.log(name + ':', liveSets[name].size)
}

// The test script builds a 'live' object with methods from supabase*Repository files
const files = {
  contentRepository: 'src/data/repositories/supabaseContentRepository.js',
  identityRepository: 'src/data/repositories/supabaseIdentityRepository.js',
  chatRepository: 'src/data/repositories/supabaseChatRepository.js',
  activityRepository: 'src/data/repositories/supabaseActivityRepository.js',
  spacesRepository: 'src/data/repositories/supabaseSpacesRepository.js',
  systemRepository: 'src/data/repositories/supabaseSystemRepository.js',
  contactsRepository: 'src/data/repositories/supabaseContactsRepository.js',
  gunduaRepository: new Set([...setOf('LIVE_GUNDUA_DISCOVERY_METHODS'), ...setOf('LIVE_GUNDUA_FRIENDSHIP_METHODS')]),
}

function methodsOf(file) {
  const content = fs.readFileSync(file, 'utf8')
  const matches = content.match(/^\s+(?:async\s+)?([a-zA-Z_]\w*)\s*\([^)]*\)\s*\{/gm)
  return new Set(matches ? matches.map(m => m.match(/([a-zA-Z_]\w*)\s*\(/)[1]) : [])
}

// Build the 'live' object like the test script
const live = {}
for (const [name, file] of Object.entries(files)) {
  if (name === 'gunduaRepository') {
    live[name] = files.gunduaRepository
  } else {
    live[name] = methodsOf(file)
  }
  console.log(name + ': ' + live[name].size + ' methods in supabase file')
}

// Now find all calls from src (like the test script)
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : /\.(jsx?|mjs)$/.test(e.name) ? [path.join(d, e.name)] : [])

const calls = new Map()
for (const f of walk('src')) {
  if (f.startsWith('src/data/repositories')) continue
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

console.log('\n=== CALLS FOUND ===')
console.log('Total unique methods called by app:', calls.size)

const missing = [...calls.keys()].filter((k) => {
  const [r, m] = k.split('.')
  return !live[r].has(m)
}).sort()

console.log('\nMethods called but NOT in live implementations:', missing.length)
for (const k of missing) {
  console.log('  MISSING  ' + k + '  ← ' + [...calls.get(k)].join(', '))
}

// Also check: methods in live but not called
console.log('\n=== METHODS IN LIVE BUT NOT CALLED ===')
for (const [repo, methods] of Object.entries(live)) {
  if (repo === 'gunduaRepository') continue // handled via index.js sets
  let notCalled = 0
  for (const m of methods) {
    const k = repo + '.' + m
    if (!calls.has(k)) notCalled++
  }
  if (notCalled > 0) {
    console.log(repo + ': ' + notCalled + ' methods not called by app')
  }
}

// Now also check the test's logic more carefully
// The test builds 'live' from supabase*Repository files
// But the app calls methods on the PROXY objects (contentRepository, etc. from index.js)
// The proxy forwards to supabase*Repository
// So the test is checking: methods in supabase*Repository vs calls to *Repository

// Let's verify: for each repo, which methods are in supabase file but NOT in proxy?
// The proxy methods are defined by the LIVE_*_METHODS sets (for Gundua) or createRepositoryProxy

// For non-Gundua repos, the proxy uses createRepositoryProxy which delegates ALL methods to supabase
// So all methods in supabase*Repository should be available

// The test's 'live' object includes ALL methods from supabase*Repository files
// But it only counts calls to *Repository from app code

// The discrepancy: test says 242 calls, my static analysis says 261
// Difference of 19

// Let's check: are there calls to supabaseContentRepository, supabaseIdentityRepository, etc. directly?
// The test only checks calls to *Repository (contentRepository, identityRepository, etc.)

// But wait - the test's regex: /\b(\w+Repository)\.(\w+)\s*\(/g
// This matches 'contentRepository.method()' but NOT 'supabaseContentRepository.method()'
// App code should call contentRepository, identityRepository, etc. (the proxies)

// My static analysis also used the same pattern
// But my count was 261 vs test's 242

// Let me check what the test actually counts
// The test builds 'live' from supabase*Repository files
// Then counts calls from app to *Repository

// My static analysis:
// - Found 261 unique methods called by app
// - Used same pattern: /\b(\w+Repository)\.(\w+)\s*\(/g

// The difference might be:
// 1. Test filters out repos not in 'live' object
// 2. Test only counts methods that exist in live[repo]

// Let me re-run with exact test logic

const R = 'src/data/repositories'
const walk2 = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk2(path.join(d, e.name)) : /\.(jsx?|mjs)$/.test(e.name) ? [path.join(d, e.name)] : [])

const calls2 = new Map()
for (const f of walk2('src')) {
  if (f.startsWith('src/data/repositories')) continue
  const content = fs.readFileSync(f, 'utf8')
  for (const m of content.matchAll(/\b(\w+Repository)\.(\w+)\s*\(/g)) {
    const repo = m[1]
    const method = m[2]
    if (!live[repo]) continue
    const k = repo + '.' + method
    if (!calls2.has(k)) calls2.set(k, new Set())
    calls2.get(k).add(f)
  }
}

console.log('\n=== WITH LIVE FILTER ===')
console.log('Calls (with live filter):', calls2.size)

const missing2 = [...calls2.keys()].filter((k) => {
  const [r, m] = k.split('.')
  return !live[r].has(m)
}).sort()

console.log('Missing (with live filter):', missing2.length)
for (const k of missing2) {
  console.log('  MISSING  ' + k + '  ← ' + [...calls2.get(k)].join(', '))
}

// The test says 242 called, 0 missing
// But my calls2.size is different?

console.log('\n=== COMPARISON ===')
console.log('Test output: 242 called, 0 missing')
console.log('My calls2.size:', calls2.size)
console.log('My missing2:', missing2.length)

// Let me check what the test's 'calls.size' actually is
// The test's 'calls' Map has keys like 'contentRepository.addPost'
// The test's 'missing' are keys where live[repo] doesn't have the method

// Maybe the test runs in a different context (ESM vs CJS)?
// Or the test's 'walk' function is different?

// Let me just run the actual test script and see
console.log('\n=== RUNNING ACTUAL TEST ===')
"