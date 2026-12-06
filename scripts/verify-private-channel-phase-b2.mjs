import { spacesService } from '../src/services/spacesService.js'
import { feedService } from '../src/services/feedService.js'
import { spacesRepository } from '../src/data/repositories/index.js'
import { mockContentRepository as repo } from '../src/data/repositories/contentRepository.js'
import { channelOf, setSessionActor } from '../src/data/privateChannelRuntime.js'

const policy = {
  accessPolicy: 'request',
  publishAuthority: 'all_members',
  contentTypes: { text: true, images: false, videos: false, audio: false, documents: false, links: false, polls: false },
  pinPolicy: 'owner_admins',
  deletePolicy: 'owner_only',
  editPolicy: 'author',
  scheduledPublishing: false,
  approvalPolicy: 'none',
  adminIds: ['admin-1'],
  modIds: ['mod-1'],
  permissions: { approve: 'owner_only', rules: 'owner_only', remove: 'owner_only' },
}

let pass = 0
let fail = 0
const ok = (cond, label, extra = '') => {
  if (cond) { pass += 1; console.log(`✓ ${label}`) }
  else { fail += 1; console.log(`✗ ${label}${extra ? ` — ${extra}` : ''}`) }
}
const call = async (fn) => {
  try { return await fn() } catch (e) { return { thrown: true, code: e.code || 'error' } }
}
const reason = (r) => r?.reason || r?.code || (r?.thrown ? r.code : (r?.changed || r?.deleted || r?.id ? 'allowed' : 'see'))

setSessionActor('me')
const space = await spacesService.createSpace({
  type: 'channel', name: 'B2 Channel', username: 'b2channelphase', purpose: 'B2',
  isPrivateChannel: true, privateConfig: policy,
})
const other = await spacesService.createSpace({
  type: 'channel', name: 'B2 Other', username: 'b2otherphase', purpose: 'Other',
  isPrivateChannel: true,
  privateConfig: { ...policy, publishAuthority: 'owner_only' },
})
const seeded = await spacesRepository.getPrivateConfig(space.id)
for (const id of ['admin-1', 'mod-1']) {
  const row = seeded.members.find((m) => m.userId === id)
  if (row) { row.status = 'active'; row.joinedAt = new Date().toISOString(); row.expiresAt = null }
}
setSessionActor('member-1')
await spacesRepository.requestPrivateJoin(space.id, 'member-1', { answer: 'naomba' })
setSessionActor('me')
await spacesRepository.approvePrivateRequest(space.id, 'member-1', true)
setSessionActor('pending-1')
await spacesRepository.requestPrivateJoin(space.id, 'pending-1', { answer: 'bado' })
setSessionActor('me')
const bag = await spacesRepository.getPrivateConfig(space.id)
bag.members.push({ userId: 'expired-1', role: 'member', status: 'active', expiresAt: '2020-01-01T00:00:00.000Z' })
const saved = seeded.config
ok(saved.publishAuthority === 'all_members' && saved.pinPolicy === 'owner_admins' && saved.editPolicy === 'author' && saved.deletePolicy === 'owner_only' && saved.scheduledPublishing === false && saved.publishPolicy == null, 'Read-back saved policy uses publishAuthority', JSON.stringify({ publishAuthority: saved.publishAuthority, publishPolicy: saved.publishPolicy, pinPolicy: saved.pinPolicy, editPolicy: saved.editPolicy, deletePolicy: saved.deletePolicy }))
const otherSpace = channelOf(other.id)
const otherAdmin = otherSpace.privateMembers.find((m) => m.userId === 'admin-1')
if (otherAdmin) {
  otherAdmin.status = 'active'
  otherAdmin.role = 'admin'
  otherAdmin.expiresAt = null
} else {
  otherSpace.privateMembers.push({ userId: 'admin-1', role: 'admin', status: 'active', expiresAt: null, spaceId: other.id })
}

setSessionActor('member-1')
const created = await call(() => repo.addPost({ spaceId: space.id, kind: 'text', text: 'b2 post' }))
ok(created.authorId === 'member-1' && created.visibility === 'private', 'Create: active member allowed', reason(created))
ok((await call(() => repo.addPost({ spaceId: space.id, kind: 'text', text: 'x', userId: 'admin-1' }))).code === 'actor_mismatch', 'Create: forged author denied')
const viaService = await call(() => feedService.createPost({ spaceId: space.id, kind: 'text', text: 'service private post' }))
ok(viaService.authorId === 'member-1' && viaService.visibility === 'private' && viaService.id, 'Create: feedService private path stores a private post', reason(viaService))
for (const missing of [undefined, null, '', 'custom-role']) {
  const channel = channelOf(space.id)
  const previous = channel.privateConfig.publishAuthority
  channel.privateConfig.publishAuthority = missing
  setSessionActor('admin-1')
  const denied = await call(() => feedService.createPost({ spaceId: space.id, kind: 'text', text: 'missing policy' }))
  ok(denied.code === 'publish_denied' && denied.id == null, `Create: feedService publishAuthority ${String(missing)} fails closed`, reason(denied))
  channel.privateConfig.publishAuthority = previous
  setSessionActor('member-1')
}
ok((await call(() => repo.addPost({ spaceId: space.id, kind: 'image', text: 'pic' }))).code === 'content_type', 'Create: disabled image denied for member')
setSessionActor('me')
ok((await call(() => repo.addPost({ spaceId: space.id, kind: 'image', text: 'pic' }))).code === 'content_type', 'Create: disabled image denied for owner')
setSessionActor('admin-1')
ok((await call(() => repo.addPost({ spaceId: space.id, kind: 'text', text: 'admin post' }))).authorId === 'admin-1', 'Create: authorized admin allowed')
const ownerOnly = await call(() => repo.addPost({ spaceId: other.id, kind: 'text', text: 'owner-only' }))
ok(ownerOnly.code === 'publish_denied' && ownerOnly.id == null, 'Create: admin denied when publishAuthority is owner_only', reason(ownerOnly))
setSessionActor('mod-1')
ok((await call(() => repo.addPost({ spaceId: space.id, kind: 'text', text: 'mod post' }))).authorId === 'mod-1', 'Create: moderator allowed by all_members')
setSessionActor('member-1')
const mediaCreate = await call(() => repo.addPost({ spaceId: space.id, kind: 'text', text: 'media-bypass', mediaUrl: 'https://example.com/a.jpg' }))
ok(mediaCreate.id == null, 'Create: media URL does not create a private post', reason(mediaCreate))
for (const [label, id] of [['pending', 'pending-1'], ['expired', 'expired-1'], ['visitor', 'visitor-1']]) {
  setSessionActor(id)
  ok((await call(() => repo.addPost({ spaceId: space.id, kind: 'text', text: 'no' }))).code === 'not_member', `Create: ${label} denied`)
}
setSessionActor(null)
ok((await call(() => repo.addPost({ spaceId: space.id, kind: 'text', text: 'no' }))).code === 'unauthenticated', 'Create: signed-out denied')
setSessionActor('member-1')
ok((await call(() => repo.addPost({ spaceId: other.id, kind: 'text', text: 'cross' }))).code === 'not_member', 'Create: cross-channel denied')

const postId = created.id
setSessionActor('member-1')
const edited = await call(() => repo.editPost(space.id, postId, { text: 'own edit' }))
ok(edited.changed === true && edited.authorId === 'member-1', 'Edit own: author allowed and author unchanged', edited.authorId)
ok((await call(() => repo.editPost(space.id, postId, { userId: 'admin-1', text: 'forge' }))).reason === 'actor_mismatch', 'Edit own: forged actor denied')
ok((await call(() => repo.editPost(space.id, postId, { authorId: 'admin-1', text: 'forge-author' }))).reason === 'actor_mismatch', 'Edit own: forged authorId denied')
ok((await call(() => spacesService.editWorkspacePost(space.id, postId, { text: 'service edit' }))).changed === true, 'Edit own: service path allowed')
setSessionActor('admin-1')
ok((await call(() => repo.editPost(space.id, postId, { text: 'admin' }))).reason === 'edit_denied', 'Edit other: admin denied by editPolicy author')
setSessionActor('me')
ok((await call(() => repo.editPost(space.id, postId, { text: 'owner' }))).reason === 'edit_denied', 'Edit other: owner denied by editPolicy author')
setSessionActor('mod-1')
ok((await call(() => repo.editPost(space.id, postId, { text: 'mod' }))).reason === 'edit_denied', 'Edit other: moderator denied by editPolicy author')
ok((await call(() => repo.setPostPin(space.id, postId, true))).reason === 'pin_denied', 'Pin: moderator denied; pin is not publish')
for (const [label, id] of [['pending', 'pending-1'], ['expired', 'expired-1'], ['visitor', 'visitor-1']]) {
  setSessionActor(id)
  ok((await call(() => repo.editPost(space.id, postId, { text: 'x' }))).reason === 'not_member', `Edit other: ${label} denied`)
}
setSessionActor(null)
ok((await call(() => repo.editPost(space.id, postId, { text: 'x' }))).reason === 'unauthenticated', 'Edit other: signed-out denied')
setSessionActor('member-1')
ok((await call(() => repo.editPost(space.id, postId, { spaceId: other.id }))).reason === 'cross_channel', 'Edit: cross-channel patch denied')

setSessionActor('admin-1')
ok((await call(() => spacesService.deleteWorkspacePost(space.id, postId))).reason === 'delete_denied', 'Delete: unauthorized admin denied')
setSessionActor('member-1')
ok((await call(() => repo.removeSpacePost(space.id, postId))).code === 'delete_denied', 'Delete: author denied by owner_only')
for (const [label, id] of [['pending', 'pending-1'], ['expired', 'expired-1'], ['visitor', 'visitor-1']]) {
  setSessionActor(id)
  ok((await call(() => spacesService.deleteWorkspacePost(space.id, postId))).reason === 'not_member', `Delete: ${label} denied`)
}
setSessionActor(null)
ok((await call(() => spacesService.deleteWorkspacePost(space.id, postId))).reason === 'unauthenticated', 'Delete: signed-out denied')

setSessionActor('admin-1')
ok((await call(() => repo.setPostPin(space.id, postId, true))).pinned === true, 'Pin: authorized admin allowed')
ok((await call(() => repo.editPost(space.id, postId, { text: 'pin-is-not-edit' }))).reason === 'edit_denied', 'Pin does not grant edit')
ok((await call(() => spacesService.pinWorkspacePost(space.id, postId, false))).pinned === false, 'Unpin: admin service path allowed')
setSessionActor('me')
ok((await call(() => repo.setPostPin(space.id, postId, false))).pinned === false, 'Unpin: owner allowed')
setSessionActor('member-1')
ok((await call(() => repo.setPostPin(space.id, postId, true))).reason === 'pin_denied', 'Pin: member denied')
ok((await call(() => repo.setPostPin(space.id, postId, false))).reason === 'pin_denied', 'Unpin: member denied')
for (const [label, id] of [['pending', 'pending-1'], ['expired', 'expired-1'], ['visitor', 'visitor-1']]) {
  setSessionActor(id)
  ok((await call(() => repo.setPostPin(space.id, postId, true))).reason === 'not_member', `Pin: ${label} denied`)
}
setSessionActor(null)
ok((await call(() => repo.setPostPin(space.id, postId, true))).reason === 'unauthenticated', 'Pin: signed-out denied')
setSessionActor('member-1')
ok((await call(() => repo.setPostPin(other.id, postId, true))).reason === 'not_member', 'Pin: cross-channel denied')

setSessionActor('me')
ok((await call(() => repo.setPostVisibility(space.id, postId, 'public'))).reason === 'visibility_denied', 'Visibility: owner cannot make public')
setSessionActor('admin-1')
ok((await call(() => repo.setPostVisibility(space.id, postId, 'public'))).reason === 'visibility_denied', 'Visibility: admin cannot make public')
setSessionActor('member-1')
ok((await call(() => repo.setPostVisibility(space.id, postId, 'public'))).reason === 'visibility_denied', 'Visibility: member cannot make public')
for (const [label, id] of [['pending', 'pending-1'], ['expired', 'expired-1']]) {
  setSessionActor(id)
  ok((await call(() => repo.setPostVisibility(space.id, postId, 'public'))).reason === 'not_member', `Visibility: ${label} denied`)
}

setSessionActor('member-1')
ok((await call(() => repo.editPost(space.id, postId, { kind: 'image' }))).reason === 'content_type', 'Content type: disabled image edit denied')
setSessionActor('me')
ok((await call(() => repo.editPost(space.id, postId, { kind: 'video' }))).reason === 'edit_denied', 'Content type: owner cannot edit another post to change type')

setSessionActor('member-1')
const scheduled = await call(() => repo.setPostSchedule(space.id, postId, '2026-12-03T10:00'))
ok(scheduled.changed === false && scheduled.worker === false && scheduled.reason === 'schedule_disabled', 'Schedule: disabled policy denied and worker false', scheduled.reason)
ok((await call(() => repo.publishScheduledPost(space.id, postId))).automatic === false && (await call(() => repo.publishScheduledPost(space.id, postId))).changed !== true, 'Schedule: no automatic publish')
const serviceSchedule = await call(() => spacesService.scheduleWorkspacePost(space.id, postId, '2026-12-03T10:00'))
ok(serviceSchedule.changed === false && serviceSchedule.worker === false && serviceSchedule.automatic === false, 'Schedule: service path does not record a private schedule', serviceSchedule.reason)
setSessionActor('me')
await spacesRepository.updatePrivateConfig(space.id, { scheduledPublishing: true })
setSessionActor('member-1')
const scheduleOn = await call(() => repo.setPostSchedule(space.id, postId, '2026-12-03T10:00'))
ok(scheduleOn.changed === false && scheduleOn.reason === 'schedule_unsupported' && scheduleOn.worker === false && scheduleOn.automatic === false, 'Schedule: enabled policy still has no worker', scheduleOn.reason)
setSessionActor('me')
await spacesRepository.updatePrivateConfig(space.id, { scheduledPublishing: false })
setSessionActor('pending-1')
ok((await call(() => repo.setPostSchedule(space.id, postId, '2026-12-03T10:00'))).reason === 'not_member', 'Schedule: pending denied')
setSessionActor('expired-1')
ok((await call(() => repo.setPostSchedule(space.id, postId, '2026-12-03T10:00'))).worker === false, 'Schedule: expired worker false')

setSessionActor('member-1')
ok((await call(() => repo.attachPostMedia(space.id, postId, { kind: 'image' }))).reason === 'content_type', 'Media: disabled type denied before upload')
setSessionActor('me')
await spacesRepository.updatePrivateConfig(space.id, { contentTypes: { ...policy.contentTypes, images: true } })
setSessionActor('member-1')
const media = await call(() => repo.attachPostMedia(space.id, postId, { kind: 'image' }))
ok(media.code === 'media_unavailable' || media.reason === 'content_type', 'Media: allowed type still has no upload', media.code || media.reason)
setSessionActor('me')
await spacesRepository.updatePrivateConfig(space.id, { contentTypes: policy.contentTypes })
setSessionActor('visitor-1')
ok((await call(() => repo.attachPostMedia(space.id, postId, { kind: 'image' }))).reason === 'not_member', 'Media: visitor denied')

setSessionActor('member-1')
ok((await call(() => repo.associatePost(space.id, postId, other.id))).reason === 'cross_channel', 'Association: member cross-channel denied')
setSessionActor('me')
ok((await call(() => repo.associatePost(space.id, postId, other.id))).reason === 'cross_channel', 'Association: owner cross-channel denied')
ok((await call(() => spacesService.associateWorkspacePost(space.id, postId, other.id))).reason === 'cross_channel', 'Association: service cross-channel denied')
setSessionActor('pending-1')
ok((await call(() => repo.associatePost(space.id, postId, other.id))).reason === 'not_member', 'Move: pending denied')
setSessionActor('expired-1')
ok((await call(() => repo.associatePost(space.id, postId, other.id))).reason === 'not_member', 'Move: expired denied')

setSessionActor('me')
await spacesRepository.updatePrivateConfig(space.id, { editPolicy: 'author_owner_admins' })
setSessionActor('admin-1')
const adminEdit = await call(() => repo.editPost(space.id, postId, { text: 'admin kept author' }))
ok(adminEdit.changed === true && adminEdit.authorId === 'member-1', 'Edit other when policy allows: author id is not rewritten', adminEdit.authorId)
setSessionActor('me')
await spacesRepository.updatePrivateConfig(space.id, { editPolicy: 'author' })

setSessionActor('me')
ok((await call(() => spacesService.deleteWorkspacePost(space.id, postId))).deleted === true, 'Delete: owner allowed by owner_only')
const listed = await repo.listSpacePosts(space.id, 'me')
ok(!listed.some((p) => p.id === postId), 'Delete: removed post is not listed')
const afterDelete = await call(() => repo.setPostVisibility(space.id, postId, 'public'))
ok(afterDelete.changed !== true, 'Delete: removed post cannot become public', reason(afterDelete))
const missing = await call(() => spacesService.reviewSpacePost(space.id, 'missing-post', 'published'))
ok(missing.changed !== true, 'Fail closed: missing post is not treated as authorized', missing.reason)
setSessionActor('me')
const removed = await spacesRepository.removePrivateMember(space.id, 'member-1')
ok(removed.status === 'left', 'Revoke membership')
setSessionActor('member-1')
ok((await call(() => repo.addPost({ spaceId: space.id, kind: 'text', text: 'after' }))).code === 'not_member', 'Revoked member cannot publish')

console.log(`\n${pass}/${pass + fail}`)
if (fail) process.exit(1)
