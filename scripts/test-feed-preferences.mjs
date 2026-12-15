import assert from 'node:assert/strict'
import { applyFeedPreferences } from '../src/utils/feedPreferences.js'

const rows = [
  { id: 'later', ageMinutes: 5, source: 'post', kind: 'text', entity: { type: 'person', relationship: 'friend', category: 'education' }, filters: ['education'] },
  { id: 'newest-business', ageMinutes: 1, source: 'post', kind: 'text', entity: { type: 'business', relationship: 'following' }, filters: ['food'] },
  { id: 'reel', ageMinutes: 0, source: 'reel', kind: 'reel', entity: { type: 'channel' }, filters: ['music'] },
  { id: 'live', ageMinutes: 0, source: 'liveSession', kind: 'liveActivity', entity: { type: 'person' }, filters: ['music'] },
]
const baseline = (items) => [...items].sort((a, b) => a.ageMinutes - b.ageMinutes || a.id.localeCompare(b.id))

assert.deepEqual(applyFeedPreferences(rows, { feedShow: { 'reels-in-feed': false, 'channels-in-feed': false, 'business-in-feed': false, 'live-in-feed': false } }, 'mchanganyiko', baseline).map((x) => x.id), ['later'])
assert.deepEqual(applyFeedPreferences(rows, { feedSort: 'latest' }, 'mchanganyiko', baseline).map((x) => x.id), ['live', 'reel', 'newest-business', 'later'])
assert.deepEqual(applyFeedPreferences(rows, { feedSort: 'friends-first' }, 'mchanganyiko', baseline).map((x) => x.id), ['later', 'live', 'reel', 'newest-business'])
assert.deepEqual(applyFeedPreferences(rows, { contentInterests: ['education'] }, 'mchanganyiko', baseline).map((x) => x.id)[0], 'later')
assert.deepEqual(applyFeedPreferences(rows, { 'unused': true }, 'live', baseline).map((x) => x.id), ['live', 'reel', 'newest-business', 'later'])
console.log('Feed preference application passed (5 deterministic checks; no backend request).')
