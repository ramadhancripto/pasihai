// Logout inafuta data binafsi ya kifaa (IndexedDB + localStorage) — S-10.
import 'fake-indexeddb/auto'
const mem = new Map()
globalThis.window = { localStorage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), key: (i) => [...mem.keys()][i] ?? null, get length() { return mem.size } }, addEventListener() {}, removeEventListener() {}, location: { origin: 'http://x' } }
globalThis.localStorage = globalThis.window.localStorage
let pass = 0, fail = 0
const ok = (c, l, d = '') => { c ? pass++ : fail++; console.log(`${c ? '✓' : '✗'} ${l}${d ? ' — ' + d : ''}`) }
const { localDb, posts } = await import('../src/utils/localDatabase.js')
const { storage } = await import('../src/utils/storage.js')
await localDb.open()
await posts.put({ id: 'p1', text: 'post ya siri ya mtumiaji A' })
storage.set('feedPrefs', { a: 1 })
ok((await posts.getAll()).length === 1, 'kabla ya logout: cache ina post ya mtumiaji A')
const src = (await import('node:fs')).readFileSync(new URL('../src/services/authService.js', import.meta.url), 'utf8')
ok(/wipeLocalPrivateData/.test(src) && /localDb\.destroy\(\)/.test(src), 'authService.signOut inaita wipeLocalPrivateData → localDb.destroy')
const { wipeLocalPrivateData } = await import('../src/services/authService.js')
await wipeLocalPrivateData(0)
await localDb.open()
ok((await posts.getAll()).length === 0, 'baada ya logout: cache ya IndexedDB haina data ya mtumiaji A')
ok(storage.get('feedPrefs') == null, 'baada ya logout: localStorage ya PasiHai imesafishwa')
console.log(`\nLogout wipe: ${pass}/${pass + fail} zimepita`)
process.exit(fail ? 1 : 0)
