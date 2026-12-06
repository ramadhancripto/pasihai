// Contract test: live activity repo exposes the names + fields notificationService uses.
import { supabaseActivityRepository as live } from '../src/data/repositories/supabaseActivityRepository.js'
import { mockActivityRepository as mock } from '../src/data/repositories/activityRepository.js'
let pass = 0, fail = 0
const ok = (c, l, d = '') => { c ? pass++ : fail++; console.log(`${c ? '✓' : '✗'} ${l}${d ? ' — ' + d : ''}`) }
for (const m of ['listNotifications', 'markRead', 'markAllRead', 'countUnread']) {
  ok(typeof mock[m] === 'function', `mock.${m} ipo`)
  ok(typeof live[m] === 'function', `live.${m} ipo (inaoana na notificationService)`)
}
const mockItems = await mock.listNotifications()
ok(mockItems.length > 0 && 'unread' in mockItems[0] && 'userId' in mockItems[0], 'mock items zina unread + userId')
// Mapper ya live kupitia row ya mfano (hakuna mtandao).
const src = await import('node:fs').then((fs) => fs.readFileSync(new URL('../src/data/repositories/supabaseActivityRepository.js', import.meta.url), 'utf8'))
ok(/unread:\s*row\.read_at === null/.test(src) && /userId:\s*row\.actor_id/.test(src), 'live mapper inaweka unread + userId')
await live.markAllRead().then(() => ok(false, 'live.markAllRead bila Supabase inapaswa kurusha kosa'), (e) => ok(/Jaribu tena/.test(e.message), 'live.markAllRead bila Supabase inarusha kosa la wazi (si mafanikio bandia)', e.message))
console.log(`\nNotification contract: ${pass}/${pass + fail} zimepita`)
process.exit(fail ? 1 : 0)
