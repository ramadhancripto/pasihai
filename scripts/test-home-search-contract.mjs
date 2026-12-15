import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const home = read('../src/pages/Home.jsx')
const app = read('../src/App.jsx')
const gundua = read('../src/pages/Gundua.jsx')
const service = read('../src/services/gunduaService.js')
const liveRepository = read('../src/data/repositories/supabaseGunduaRepository.js')

assert.match(home, /<form className="psh-homesearch" role="search" onSubmit=\{submitSearch\}>/)
assert.match(home, /value=\{searchValue\}[\s\S]*?onChange=\{\(event\) => setSearchValue\(event\.target\.value\)\}/)
assert.match(home, /const query = searchValue\.trim\(\)[\s\S]*?if \(query\) onSearch\?\.\(query\)/)
assert.match(home, /type="submit"[\s\S]*?disabled=\{!onSearch \|\| !searchValue\.trim\(\)\}/)

assert.match(app, /setGunduaSearchRequest\(\(current\) => \(\{ id: current\.id \+ 1, query \}\)\)[\s\S]*?navigateTo\('gundua'\)/)
assert.match(app, /<Gundua[\s\S]*?searchRequest=\{gunduaSearchRequest\}/)
assert.match(gundua, /searchRequest = null/)
assert.match(gundua, /const \[query, setQuery\] = useState\(initialQuery\)[\s\S]*?const \[q, setQ\] = useState\(initialQuery\)/)
assert.match(gundua, /if \(!searchRequest\?\.id\) return[\s\S]*?setQuery\(term\)[\s\S]*?setQ\(term\)/)
assert.match(gundua, /gunduaService\.getPage\(\{ mode, filters, query \}\)/)
assert.match(service, /if \(query\) \{[\s\S]*?searchView = await gunduaService\.search\(query, active\)/)
assert.match(service, /async search\(query, filters = EMPTY\)[\s\S]*?gunduaRepository\.search\(query, filters\)/)
assert.match(liveRepository, /async search\(query = '', filters = \{\}\)[\s\S]*?sanitizeOrFilterTerm\(query\)/)

console.log('Home search routing contract passed (13 source checks; no hosted request).')
