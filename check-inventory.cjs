const fs = require('node:fs')
const path = require('node:path')

function methodsOf(file) {
  const content = fs.readFileSync(file, 'utf8')
  const lines = content.split('\n')
  const methods = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const match = line.match(/^\s+(?:async\s+)?([a-zA-Z_][a-zA-Z0-9_]*)\s*\([^)]*\)\s*\{/)
    if (match) {
      methods.push({ name: match[1], line: i + 1 })
    }
  }
  return methods
}

const supabaseFiles = {
  contentRepository: 'src/data/repositories/supabaseContentRepository.js',
  identityRepository: 'src/data/repositories/supabaseIdentityRepository.js',
  chatRepository: 'src/data/repositories/supabaseChatRepository.js',
  activityRepository: 'src/data/repositories/supabaseActivityRepository.js',
  spacesRepository: 'src/data/repositories/supabaseSpacesRepository.js',
  systemRepository: 'src/data/repositories/supabaseSystemRepository.js',
  contactsRepository: 'src/data/repositories/supabaseContactsRepository.js',
  gunduaRepository: 'src/data/repositories/supabaseGunduaRepository.js',
}

const mockFiles = {
  contentRepository: 'src/data/repositories/contentRepository.js',
  identityRepository: 'src/data/repositories/identityRepository.js',
  chatRepository: 'src/data/repositories/chatRepository.js',
  activityRepository: 'src/data/repositories/activityRepository.js',
  spacesRepository: 'src/data/repositories/spacesRepository.js',
  systemRepository: 'src/data/repositories/systemRepository.js',
  contactsRepository: 'src/data/repositories/contactsRepository.js',
  gunduaRepository: 'src/data/repositories/gunduaRepository.js',
}

const supabaseMethods = {}
const mockMethods = {}
for (const [name, file] of Object.entries(supabaseFiles)) {
  supabaseMethods[name] = new Set(methodsOf(file).map(m => m.name))
}
for (const [name, file] of Object.entries(mockFiles)) {
  const methods = methodsOf(file)
  mockMethods[name] = new Set(methods.map(m => m.name))
}

console.log('=== SUPABASE IMPLEMENTATIONS ===')
let totalSupabase = 0
for (const [name, methods] of Object.entries(supabaseMethods)) {
  console.log(name + ': ' + methods.size)
  totalSupabase += methods.size
}

console.log('\n=== MOCK IMPLEMENTATIONS ===')
let totalMock = 0
for (const [name, methods] of Object.entries(mockMethods)) {
  console.log(name + ': ' + methods.size)
  totalMock += methods.size
}

console.log('\n=== UNION ===')
const allMethods = new Set()
for (const [name, methods] of Object.entries(supabaseMethods)) {
  for (const m of methods) allMethods.add(m)
}
for (const [name, methods] of Object.entries(mockMethods)) {
  for (const m of methods) allMethods.add(m)
}
console.log('Unique logical operations (union): ' + allMethods.size)

// Intersection
const intersection = new Set()
for (const m of allMethods) {
  let inSupabase = false, inMock = false
  for (const [name, methods] of Object.entries(supabaseMethods)) {
    if (methods.has(m)) { inSupabase = true; break }
  }
  for (const [name, methods] of Object.entries(mockMethods)) {
    if (methods.has(m)) { inMock = true; break }
  }
  if (inSupabase && inMock) intersection.add(m)
}
console.log('Methods in both implementations:', intersection.size)

const supabaseOnly = new Set()
for (const m of allMethods) {
  let inSupabase = false, inMock = false
  for (const [name, methods] of Object.entries(supabaseMethods)) {
    if (methods.has(m)) { inSupabase = true; break }
  }
  for (const [name, methods] of Object.entries(mockMethods)) {
    if (methods.has(m)) inMock = true;
  }
  if (inSupabase && !inMock) supabaseOnly.add(m)
}
console.log('Supabase only:', supabaseOnly.size)
for (const m of supabaseOnly) console.log('  - ' + m)

const mockOnly = new Set()
for (const m of allMethods) {
  let inSupabase = false, inMock = false
  for (const [name, methods] of Object.entries(supabaseMethods)) {
    if (methods.has(m)) { inSupabase = true; break }
  }
  for (const [name, methods] of Object.entries(mockMethods)) {
    if (methods.has(m)) inMock = true;
  }
  if (!inSupabase && inMock) mockOnly.add(m)
}
console.log('Mock only:', mockOnly.size)
for (const m of mockOnly) console.log('  - ' + m)

console.log('\n=== VERIFICATION ===')
console.log('shared + supabase_only + mock_only = ' + intersection.size + ' + ' + supabaseOnly.size + ' + ' + mockOnly.size + ' = ' + (intersection.size + supabaseOnly.size + mockOnly.size))
console.log('Total unique:', allMethods.size)
console.log('Match:', intersection.size + supabaseOnly.size + mockOnly.size === allMethods.size ? 'YES' : 'NO')

console.log('\n=== TOTALS ===')
console.log('Supabase total:', [...supabaseMethods.values()].reduce((sum, m) => sum + m.size, 0))
console.log('Mock total:', [...mockMethods.values()].reduce((sum, m) => sum + m.size, 0))