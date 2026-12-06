import { spacesService } from '../src/services/spacesService.js'
import { spacesRepository as repo } from '../src/data/repositories/index.js'
import { mockContentRepository } from '../src/data/repositories/contentRepository.js'
import { setSessionActor } from '../src/data/privateChannelRuntime.js'
import { authorizePrivateAction, bindActor } from '../src/config/privateChannelPolicy.js'

let pass = 0
let fail = 0
const ok = (cond, label, extra = '') => {
  if (cond) { pass += 1; console.log(`✓ ${label}`) }
  else { fail += 1; console.log(`✗ ${label}${extra ? ` — ${extra}` : ''}`) }
}

const as = async (id, fn) => {
  setSessionActor(id)
  try { return await fn() } finally { setSessionActor('me') }
}

const space = await spacesService.createSpace({
  type: 'channel',
  name: 'Phase A Channel',
  username: 'phaseachannel',
  purpose: 'Uanachama halisi',
  isPrivateChannel: true,
  privateConfig: {
    accessPolicy: 'request',
    privacyMode: 'hidden',
    publishAuthority: 'all_members',
    commentPerms: 'all',
    commentsEnabled: true,
    reactionPerms: 'all',
    sharePerms: 'all',
    mentionPerms: 'all',
    memberReporting: true,
    memberBlocking: true,
    contentTypes: { text: true, images: false, videos: false, audio: false, documents: false, links: false, polls: false },
    pinPolicy: 'owner_only',
    deletePolicy: 'owner_only',
    editPolicy: 'author',
    adminIds: ['admin-1'],
    modIds: ['mod-1'],
    permissions: { remove: 'owner_only', rules: 'owner_only', approve: 'owner_only' },
  },
})
const seeded = await repo.getPrivateConfig(space.id)
for (const id of ['admin-1', 'mod-1']) {
  const row = seeded.members.find((m) => m.userId === id)
  row.status = 'active'
  row.joinedAt = new Date().toISOString()
}
await as('member-1', () => repo.requestPrivateJoin(space.id, 'member-1', { answer: 'naomba' }))
const approved = await repo.approvePrivateRequest(space.id, 'member-1', true)
ok(approved.status === 'active', 'Owner approval activates the pending request')
await as('pending-1', () => repo.requestPrivateJoin(space.id, 'pending-1', { answer: 'bado' }))
const bag = await repo.getPrivateConfig(space.id)
const banned = { userId: 'banned-1', role: 'member', status: 'banned', expiresAt: null }
const left = { userId: 'left-1', role: 'member', status: 'left', expiresAt: null }
const expired = { userId: 'expired-1', role: 'member', status: 'active', expiresAt: '2020-01-01T00:00:00.000Z' }
bag.members.push(banned, left, expired)

const post = await mockContentRepository.addPost({ spaceId: space.id, kind: 'text', text: 'Ujumbe wa siri' })

const actors = [
  ['owner', 'me', true],
  ['admin', 'admin-1', true],
  ['moderator', 'mod-1', true],
  ['member', 'member-1', true],
  ['pending', 'pending-1', false],
  ['banned', 'banned-1', false],
  ['left', 'left-1', false],
  ['expired', 'expired-1', false],
  ['visitor', 'visitor-1', false],
]

for (const [label, id, allowed] of actors) {
  const read = await as(id, () => repo.readPrivateChannel(space.id, id))
  ok(allowed ? read.state === 'ok' : read.state === 'unavailable', `${label} read channel`, read.state)
  const postRead = await as(id, () => repo.readPrivatePost(space.id, post.id, id))
  ok(allowed ? postRead.state === 'ok' : postRead.state === 'unavailable', `${label} read post`, postRead.state)
  let published = null
  try { await as(id, () => repo.assertPrivatePublish(space.id, { kind: 'text', text: 'x' }, id)) } catch (e) { published = e }
  ok(allowed ? !published : !!published, `${label} publish`, published?.code || 'allowed')
  let commented = null
  try { await as(id, () => repo.assertPrivateInteract(space.id, 'comment', id)) } catch (e) { commented = e }
  ok(allowed ? !commented : !!commented, `${label} comment`, commented?.code || 'allowed')
  let reacted = null
  try { await as(id, () => repo.assertPrivateInteract(space.id, 'reaction', id)) } catch (e) { reacted = e }
  ok(allowed ? !reacted : !!reacted, `${label} react`, reacted?.code || 'allowed')
  let shared = null
  try { await as(id, () => repo.assertPrivateInteract(space.id, 'share', id)) } catch (e) { shared = e }
  ok(allowed ? !shared : !!shared, `${label} share`, shared?.code || 'allowed')
}

let forged = null
try { await repo.assertPrivatePublish(space.id, { kind: 'text', text: 'x' }, 'admin-1') } catch (e) { forged = e }
ok(forged?.code === 'actor_mismatch', 'Forged user id is rejected', forged?.code || 'none')

let unauth = null
setSessionActor(null)
try { await repo.readPrivateChannel(space.id) } catch (e) { unauth = e }
setSessionActor('me')
ok(unauth?.code === 'unauthenticated', 'Unauthenticated access is rejected', unauth?.code || 'none')

const other = await spacesService.createSpace({
  type: 'channel', name: 'Other A', username: 'otheraphase', purpose: 'Nyingine',
  isPrivateChannel: true,
  privateConfig: { accessPolicy: 'request', publishAuthority: 'all_members' },
})
const cross = await as('member-1', () => repo.readPrivateChannel(other.id, 'member-1'))
ok(cross.state === 'unavailable', 'Membership on one channel does not open another')

let forgedRole = authorizePrivateAction({
  sessionUserId: 'member-1',
  membership: { userId: 'member-1', spaceId: space.id, role: 'member', status: 'active' },
  spaceId: space.id,
  config: space.privateConfig,
  action: 'publish',
  claimedRole: 'owner',
})
ok(forgedRole.code === 'forged_role', 'Forged role is rejected', forgedRole.code)

let settings = null
try { await as('admin-1', () => spacesService.updatePrivateConfig(space.id, { commentPerms: 'disabled' })) } catch (e) { settings = e }
ok(settings?.code === 'rules_denied', 'Admin cannot change settings without an explicit grant', settings?.code || 'none')
const saved = await spacesService.updatePrivateConfig(space.id, { ownerFinalControl: false, commentPerms: 'all' })
ok(saved.ownerFinalControl === true, 'Owner final control cannot be switched off')

let removed = null
try { await as('member-1', () => repo.removePrivateMember(space.id, 'mod-1', 'member-1')) } catch (e) { removed = e }
ok(removed?.code === 'remove_denied', 'Member cannot remove another member', removed?.code || 'none')
let ownerRemove = null
try { await repo.removePrivateMember(space.id, 'me') } catch (e) { ownerRemove = e }
ok(ownerRemove?.code === 'owner_protected', 'Owner cannot be removed', ownerRemove?.code || 'none')
const gone = await repo.removePrivateMember(space.id, 'mod-1')
ok(gone.status === 'left', 'Owner can remove a member')
const after = await as('mod-1', () => repo.readPrivateChannel(space.id, 'mod-1'))
ok(after.state === 'unavailable', 'Removed member loses access')

let roleForge = null
try { await as('admin-1', () => repo.changePrivateRole(space.id, 'member-1', 'admin', 'admin-1')) } catch (e) { roleForge = e }
ok(roleForge?.code === 'role_denied', 'Admin cannot change roles', roleForge?.code || 'none')
const promoted = await repo.changePrivateRole(space.id, 'member-1', 'admin')
ok(promoted.role === 'admin', 'Owner can change a non-owner role')
let secondOwner = null
try { await repo.changePrivateRole(space.id, 'member-1', 'owner') } catch (e) { secondOwner = e }
ok(secondOwner?.code === 'role_denied', 'A second owner cannot be granted', secondOwner?.code || 'none')

let direct = null
try { await mockContentRepository.addPost({ spaceId: space.id, kind: 'text', text: 'siri', userId: 'admin-1' }) } catch (e) { direct = e }
ok(direct?.code === 'actor_mismatch', 'Direct repository call cannot choose another author', direct?.code || 'none')

ok(bindActor(null, 'me').code === 'unauthenticated', 'me is not an authenticated identity')
ok(bindActor('visitor-1', 'me').code === 'actor_mismatch', 'me is not an alias for another mock user')

setSessionActor('member-1')
const own = await mockContentRepository.addPost({ spaceId: space.id, kind: 'text', text: 'chapisho la mwanachama' })
ok(own.authorId === 'member-1' && own.visibility === 'private', 'Member create records the session author and private visibility')
const forgedEdit = await mockContentRepository.editPost(space.id, own.id, { userId: 'admin-1', text: 'bandia' })
ok(forgedEdit.changed === false && forgedEdit.reason === 'actor_mismatch', 'Edit cannot forge the author', forgedEdit.reason || 'none')
const editedOwn = await mockContentRepository.editPost(space.id, own.id, { text: 'kisahihi' })
ok(editedOwn.changed === true && editedOwn.authorId === 'member-1', 'Author can edit their own text')
const typeChange = await mockContentRepository.editPost(space.id, own.id, { kind: 'image' })
ok(typeChange.changed === false, 'Disabled content type is rejected on edit', typeChange.reason || 'none')
const pin = await mockContentRepository.setPostPin(space.id, own.id, true)
ok(pin.changed === false && pin.reason === 'pin_denied', 'Member cannot pin when pin policy is owner', pin.reason || 'none')
setSessionActor('me')
const ownerPin = await mockContentRepository.setPostPin(space.id, own.id, true)
ok(ownerPin.changed === true && ownerPin.pinned === true, 'Owner can pin')
const unpin = await mockContentRepository.setPostPin(space.id, own.id, false)
ok(unpin.changed === true && unpin.pinned === false, 'Unpin uses the same pin policy')
setSessionActor('member-1')
const vis = await mockContentRepository.setPostVisibility(space.id, own.id, 'public')
ok(vis.changed === false && vis.reason === 'visibility_denied', 'Visibility cannot become public', vis.reason || 'none')
const moved = await mockContentRepository.associatePost(space.id, own.id, 'community-1')
ok(moved.changed === false && moved.reason === 'cross_channel', 'Post cannot move to another channel', moved.reason || 'none')
let delOther = null
try { delOther = await as('admin-1', () => mockContentRepository.removeSpacePost(space.id, own.id)) } catch (e) { delOther = e }
ok(delOther?.removed !== true && (delOther?.code === 'delete_denied' || delOther?.reason === 'delete_denied'), 'Admin cannot delete a member post when delete policy is owner', delOther?.code || delOther?.reason || 'none')
setSessionActor('visitor-1')
const visitorStatus = mockContentRepository.setPostStatus(space.id, own.id, 'published')
ok(visitorStatus.changed === false, 'Visitor status change is denied', visitorStatus.reason || 'none')
setSessionActor('me')
await repo.updatePrivateConfig(space.id, { scheduledPublishing: false })
setSessionActor('member-1')
const scheduled = mockContentRepository.setPostSchedule(space.id, own.id, '2026-12-02T10:00')
ok(scheduled.changed === false && scheduled.worker === false, 'Disabled schedule stays unsupported', scheduled.reason || 'none')
const publishedLater = mockContentRepository.publishScheduledPost(space.id, own.id)
ok(publishedLater.automatic === false && publishedLater.worker === false, 'No worker publishes a scheduled post', publishedLater.reason || 'none')
let media = null
try { media = await mockContentRepository.attachPostMedia(space.id, own.id, { kind: 'image' }) } catch (e) { media = e }
ok(['type_disabled', 'content_type', 'media_unavailable'].includes(media?.code) || ['type_disabled', 'content_type'].includes(media?.reason), 'Media attach does not bypass type or storage checks', media?.code || media?.reason || 'none')
setSessionActor('me')

console.log(`\n${pass}/${pass + fail}`)
if (fail) process.exit(1)
