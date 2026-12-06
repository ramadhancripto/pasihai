import { spacesService } from '../src/services/spacesService.js'
import { spacesRepository } from '../src/data/repositories/index.js'
import { mockContentRepository as repo } from '../src/data/repositories/contentRepository.js'
import { feedService } from '../src/services/feedService.js'
import { mockActivityRepository as activityRepository } from '../src/data/repositories/activityRepository.js'
import { setSessionActor } from '../src/data/privateChannelRuntime.js'

const secret = 'siri-ya-phase-c-mock'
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
  name: 'Phase C Channel',
  username: 'phasecchannel',
  purpose: 'Interactions',
  isPrivateChannel: true,
  privateConfig: {
    publishAuthority: 'all_members',
    commentPerms: 'all',
    reactionPerms: 'all',
    sharePerms: 'all',
    mentionPerms: 'all',
    commentsEnabled: true,
    memberReporting: true,
    memberBlocking: true,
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
const post = await repo.addPost({ spaceId: space.id, kind: 'text', text: secret })
const comment = await repo.addComment(post.id, 'maoni ya mwanachama')
const reply = await repo.addComment(post.id, 'jibu', { parentId: comment.id })
const reaction = await repo.toggleLike(post.id)
const share = await repo.repost(post.id)
const report = await repo.reportItem(post.id, 'spam')
const unresolved = await call(() => repo.addComment(post.id, 'taja @hajulikani'))
const owner = bag.members.find((member) => member.userId === 'me')
owner.username = 'owner'
const mentioned = await repo.addComment(post.id, 'taja @owner', { mentionedUserIds: ['me'] })
const forgedMention = await call(() => repo.addComment(post.id, 'taja', { mentionedUserIds: ['visitor-1'] }))
const notices = await activityRepository.listNotifications()
ok(comment.id && reply.parentId === comment.id, 'Member comment and reply are stored')
ok(reaction.liked === true, 'Member reaction is stored')
ok(share.reposted === true && share.granted === false && share.copied === false, 'Member share does not copy the post or grant access')
ok(report.reported === true, 'Member report is stored')
ok(unresolved.code === 'mention_unresolved', 'An @name without a member identity is denied', unresolved.code)
ok(mentioned.id && mentioned.mentionedUserIds.includes('me') && !JSON.stringify(notices).includes(secret) && !JSON.stringify(notices).includes('taja @owner'), 'A real member mention is stored and the notice has no private text')
ok(forgedMention.code === 'mention_denied', 'A mention of a non-member is denied', forgedMention.code)

const home = await feedService.getFeed()
ok(!JSON.stringify(home.items || []).includes(secret), 'Home feed does not contain the private post')

for (const [label, id] of [['owner', 'me'], ['admin', 'admin-1'], ['moderator', 'mod-1']]) {
  setSessionActor(id)
  const row = await call(() => repo.addComment(post.id, `${label} comment`))
  ok(row.id && !row.thrown, `${label} can comment`, row.code)
}

for (const [label, id] of [['pending', 'pending-1'], ['expired', 'expired-1'], ['banned', 'banned-1'], ['left', 'left-1'], ['visitor', 'visitor-1']]) {
  setSessionActor(id)
  const denied = await call(() => repo.addComment(post.id, `${label} secret ${secret}`))
  const listed = await repo.listComments(post.id)
  ok(denied.thrown && !JSON.stringify(denied).includes(secret) && listed.length === 0, `${label} cannot comment or read comments`, denied.code)
}

setSessionActor(null)
const signed = await call(() => repo.addComment(post.id, secret))
ok(signed.thrown && !JSON.stringify(signed).includes(secret), 'Signed-out comment fails closed')

setSessionActor('member-1')
const selfBlock = spacesRepository.blockChannelUser(space.id, { id: 'member-1', name: 'Member' })
const blockOwner = spacesRepository.blockChannelUser(space.id, { id: 'me', name: 'Owner' })
const blockPeer = spacesRepository.blockChannelUser(space.id, { id: 'member-2', name: 'Peer' })
ok(selfBlock.reason === 'self_block' && blockOwner.reason === 'owner_protected' && blockPeer.reason === 'not_in_channel', 'Member cannot self-block, block the owner, or block someone outside the channel', `${selfBlock.reason}/${blockOwner.reason}/${blockPeer.reason}`)
setSessionActor('me')
const blocked = spacesRepository.blockChannelUser(space.id, { id: 'member-1', name: 'Member' })
setSessionActor('member-1')
const afterBlock = await call(() => repo.addComment(post.id, 'after block'))
const blockedReport = await repo.reportItem(post.id, 'spam')
ok(blocked.changed === true && afterBlock.code === 'blocked' && blockedReport.reported === true, 'Blocked member cannot comment but can still report', afterBlock.code)

setSessionActor('visitor-1')
const forwarded = await call(() => feedService.preparePrivateShare({ id: post.id, spaceId: space.id, visibility: 'private', text: secret }))
ok(forwarded.thrown && !JSON.stringify(forwarded).includes(secret), 'Visitor cannot forward the private post')

console.log(`\n${pass}/${pass + fail}`)
if (fail) process.exit(1)
