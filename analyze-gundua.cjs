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

const discovery = setOf('LIVE_GUNDUA_DISCOVERY_METHODS')
const friendship = setOf('LIVE_GUNDUA_FRIENDSHIP_METHODS')
const allGundua = new Set([...discovery, ...friendship])

console.log('LIVE_GUNDUA_DISCOVERY_METHODS:', discovery.size)
console.log('LIVE_GUNDUA_FRIENDSHIP_METHODS:', friendship.size)
console.log('Total in index.js:', allGundua.size)

// Now get all Gundua methods called by app
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : /\.(jsx?|mjs)$/.test(e.name) ? [path.join(d, e.name)] : [])
const calls = new Map()
for (const f of walk('src')) {
  if (f.startsWith('src/data/repositories')) continue
  const content = fs.readFileSync(f, 'utf8')
  for (const m of content.matchAll(/\b(\w+Repository)\.(\w+)\s*\(/g)) {
    const repo = m[1]
    const method = m[2]
    const k = repo + '.' + method
    if (!calls.has(k)) calls.set(k, new Set())
    calls.get(k).add(f)
  }
}

const gunduaCalls = []
for (const [k, v] of calls) {
  if (k.startsWith('gunduaRepository.')) {
    gunduaCalls.push({ method: k.split('.')[1], files: [...v] })
  }
}

console.log('\nGundua methods called by app:', gunduaCalls.length)
for (const c of gunduaCalls) {
  const inSet = allGundua.has(c.method)
  console.log('  ' + c.method + (inSet ? ' ✅ IN SET' : ' ❌ NOT IN SET') + ' - called from ' + c.files.length + ' files')
}

const notInSet = gunduaCalls.filter(c => !allGundua.has(c.method))
console.log('\nNOT IN LIVE SETS:', notInSet.length)
for (const c of notInSet) {
  console.log('  ' + c.method + ' - ' + c.files.join(', '))
}