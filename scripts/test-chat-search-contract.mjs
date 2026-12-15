import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path) => readFileSync(join(root, path), 'utf8')
const repository = read('src/data/repositories/supabaseChatRepository.js')
const panels = read('src/components/chat/ChatPanels.jsx')
const start = repository.indexOf('  async search(query = \'\') {')
const end = repository.indexOf('\n  /* ── READ: risiti za kusoma', start)
assert.notEqual(start, -1)
assert.notEqual(end, -1)
const search = repository.slice(start, end)
assert.match(search, /sanitizeOrFilterTerm\(query\)/)
assert.match(search, /requireUser\('search'\)/)
assert.match(search, /from\('chat_participants'\)[\s\S]*?eq\('user_id', user\.id\)/)
assert.match(search, /from\('chat_conversations'\)[\s\S]*?in\('id', conversationIds\)/)
assert.match(search, /from\('chat_messages'\)[\s\S]*?in\('conversation_id', conversationIds\)[\s\S]*?ilike\('text'/)
assert.match(search, /if \(messageResult\.error\) throw parseSupabaseError/)
assert.match(search, /catch \(error\)[\s\S]*?throw parseSupabaseError\(error, 'search'\)/)
assert.match(panels, /const \[loading, setLoading\] = useState\(false\)[\s\S]*?const \[error, setError\] = useState\(null\)/)
assert.match(panels, /query && error \? <p className="psh-note" role="alert"/)
console.log('Chat search live-path contract passed (9 source checks; no Supabase request).')
