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

const allMethods = []
for (const [repo, file] of Object.entries(supabaseFiles)) {
  const methods = methodsOf(file)
  for (const m of methods) {
    allMethods.push({
      repo: 'supabase_' + repo,
      name: m.name,
      line: m.line,
      file: 'supabase_' + repo + '.js',
      source: 'supabase'
    })
  }
}

for (const [repo, file] of Object.entries(mockFiles)) {
  const methods = methodsOf(file)
  for (const m of methods) {
    allMethods.push({
      repo: 'mock_' + repo,
      name: m.name,
      line: m.line,
      file: 'mock_' + repo + '.js',
      source: 'mock'
    })
  }
}

console.log('Total methods found:', allMethods.length)

// Group by name
const byName = {}
for (const m of allMethods) {
  if (!byName[m.name]) byName[m.name] = []
  byName[m.name].push(m)
}

console.log('Total unique method names:', Object.keys(byName).length)

// Count by source
const supabaseOnly = []
const mockOnly = []
const both = []
for (const [name, entries] of Object.entries(byName)) {
  const hasSupabase = entries.some(e => e.source === 'supabase')
  const hasMock = entries.some(e => e.source === 'mock')
  if (hasSupabase && hasMock) {
    both.push(name)
  } else if (hasSupabase) {
    supabaseOnly.push(name)
  } else if (hasMock) {
    mockOnly.push(name)
  }
}

console.log('Shared (both):', both.length)
console.log('Supabase only:', supabaseOnly.length)
console.log('Mock only:', mockOnly.length)
console.log('Total unique:', both.length + supabaseOnly.length + mockOnly.length)

// List supabase-only
console.log('\n=== Supabase-only ===')
for (const name of supabaseOnly) console.log('  - ' + name)

// List mock-only
console.log('\n=== Mock-only ===')
for (const name of mockOnly) console.log('  - ' + name)

// Total exported supabase functions
let totalSupabase = 0
for (const name of both) totalSupabase++
for (const name of supabaseOnly) totalSupabase++
console.log('\nTotal exported supabase functions:', totalSupabase)

// Total exported mock functions
let totalMock = 0
for (const name of both) totalMock++
for (const name of mockOnly) totalMock++
console.log('Total exported mock functions:', totalMock)