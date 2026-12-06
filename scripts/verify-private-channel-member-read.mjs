import { spacesService } from '../src/services/spacesService.js'
import { spacesRepository } from '../src/data/repositories/index.js'
import { mockContentRepository as repo } from '../src/data/repositories/contentRepository.js'
import { feedService } from '../src/services/feedService.js'
import { gunduaService } from '../src/services/gunduaService.js'
import { mockActivityRepository as activityRepository } from '../src/data/repositories/activityRepository.js'
import { setSessionActor } from '../src/data/privateChannelRuntime.js'

const secret = 'siri-ya-channel-read-mock'
let pass = 0
let fail = 0
const ok = (cond, label, extra = '') => {
  if (cond) { pass += 1; console.log(`✓ ${label}`) }
  else { fail += 1; console.log(`✗ ${label}${extra ? ` — ${extra}` : ''}`) }
}
const call = async (fn) => {
  try { return await fn() } catch (e) { return { thrown: true, code: e.code || 'error', message: e.message || '' } }
}

setSessionActor('me')
const space = await spacesService.createSpace({
  type: 'channel',
  name: 'Read Channel',
  username: 'readchannelx',
  purpose: 'Read',
  isPrivateChannel: true,
  privateConfig: {
    publishAuthority: 'all_members',
    contentTypes: { text: true },
    adminIds: ['admin-1'],
    modIds: ['mod-1'],
  },
})
const seeded = await spacesRepository.getPrivateConfig(space.id)
for (const id of ['admin-1', 'mod-1']) {
  const row = seeded.members.find((m) => m.userId === id)
  if (row) { row.status = 'active'; row.expiresAt = null }
}
setSessionActor('member-1')
await spacesRepository.requestPrivateJoin(space.id, 'member-1', { answer: 'naomba' })
setSessionActor('me')
await spacesRepository.approvePrivateRequest(space.id, 'member-1', true)
const bag = await spacesRepository.getPrivateConfig(space.id)
bag.members.push(
  { userId: 'pending-1', role: 'member', status: 'pending', expiresAt: null },
  { userId: 'banned-1', role: 'member', status: 'banned', expiresAt: null },
  { userId: 'left-1', role: 'member', status: 'left', expiresAt: null },
  { userId: 'expired-1', role: 'member', status: 'active', expiresAt: '2020-01-01T00:00:00.000Z' },
)

setSessionActor('member-1')
const created = await repo.addPost({ spaceId: space.id, kind: 'text', text: secret })
ok(created.visibility === 'private' && created.authorId === 'member-1', 'Fixture post is private and keeps its author')

const allowed = [
  ['owner', 'me'],
  ['admin', 'admin-1'],
  ['moderator', 'mod-1'],
  ['member', 'member-1'],
]
for (const [label, id] of allowed) {
  setSessionActor(id)
  const listed = await repo.listSpacePosts(space.id, id)
  const one = await spacesRepository.readPrivatePost(space.id, created.id, id)
  const feed = await feedService.getSpaceFeed({ spaceId: space.id })
  ok(listed.some((item) => item.id === created.id && item.text === secret && item.authorId === 'member-1' && item.spaceId === space.id && item.visibility === 'private'), `${label} channel feed returns the private post`, JSON.stringify(listed.map((item) => item.id)))
  ok(one.state === 'ok' && one.post?.text === secret && one.post?.authorId === 'member-1' && one.post?.spaceId === space.id && one.post?.access === 'restricted', `${label} read returns text, author, and channel`, one.state)
  ok(feed.items.some((item) => item.text === secret), `${label} space feed service returns the text`)
}

const denied = [
  ['pending', 'pending-1'],
  ['expired', 'expired-1'],
  ['banned', 'banned-1'],
  ['left', 'left-1'],
  ['visitor', 'visitor-1'],
]
for (const [label, id] of denied) {
  setSessionActor(id)
  const listed = await repo.listSpacePosts(space.id, id)
  const one = await spacesRepository.readPrivatePost(space.id, created.id, id)
  const blob = JSON.stringify({ listed, one })
  ok(listed.length === 0 && one.state === 'unavailable' && !blob.includes(secret), `${label} read is unavailable and has no text`, blob.slice(0, 180))
}

setSessionActor(null)
const signedList = await call(() => repo.listSpacePosts(space.id))
const signedOne = await call(() => spacesRepository.readPrivatePost(space.id, created.id, null))
const signedBlob = JSON.stringify({ signedList, signedOne })
ok((Array.isArray(signedList) ? signedList.length === 0 : signedList.thrown) && signedOne.thrown && !signedBlob.includes(secret), 'Signed-out read fails closed and has no text', signedBlob.slice(0, 180))

setSessionActor('visitor-1')
const home = await feedService.getFeed()
const found = await gunduaService.search(secret)
const notice = activityRepository.pushNotification({ id: 'notice-read-1', spaceId: space.id, text: secret, title: secret, unread: true })
const notices = await activityRepository.listNotifications()
const searchItems = (found.sections || []).flatMap((section) => section.items || [])
const leakBlob = JSON.stringify({ items: home.items, searchItems, notice, notices })
ok(!leakBlob.includes(secret), 'Home feed, search results, and notification preview do not contain the private text', leakBlob.slice(0, 180))

console.log(`\n${pass}/${pass + fail}`)
if (fail) process.exit(1)
