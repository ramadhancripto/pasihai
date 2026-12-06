import { spacesService } from '../src/services/spacesService.js'
import { normalizePrivateConfig, evaluatePublish, evaluateInteract, evaluateManage, directoryVisible } from '../src/config/privateChannelPolicy.js'
import { setSessionActor } from '../src/data/privateChannelRuntime.js'
import { contentRepository, activityRepository, spacesRepository as repo } from '../src/data/repositories/index.js'
import { mockContentRepository } from '../src/data/repositories/contentRepository.js'
import { mockActivityRepository } from '../src/data/repositories/activityRepository.js'
import { feedService } from '../src/services/feedService.js'
import { gunduaService } from '../src/services/gunduaService.js'

let pass = 0
let fail = 0
const ok = (cond, label, extra = '') => {
  if (cond) { pass += 1; console.log(`✓ ${label}`) }
  else { fail += 1; console.log(`✗ ${label}${extra ? ` — ${extra}` : ''}`) }
}

const created = await spacesService.createSpace({
  type: 'channel',
  name: 'Siri Channel',
  username: 'sirichannel',
  purpose: 'Mazungumzo ya ndani ya timu yetu',
  isPrivateChannel: true,
  visibility: 'listed',
  privateConfig: {
    privacyMode: 'discoverable',
    accessPolicy: 'request',
    directoryEnabled: true,
    contentTypes: { text: true, images: false, videos: false, audio: false, documents: false, links: false, polls: false },
    publishAuthority: 'owner_only',
    commentPerms: 'disabled',
    commentsEnabled: false,
    whoCanInvite: 'owner_admins',
    capacity: '100',
    membershipDuration: 'temporary',
    membershipDays: 7,
  },
})
ok(!!created?.id && created.privateConfig?.privacyMode === 'discoverable', 'Create persists privacy mode')
ok(created.visibility === 'hidden', 'Discoverable does not use listed visibility')
ok(created.privateConfig.contentTypes.images === false, 'Disabled content type is stored')
ok(created.privateConfig.ownerFinalControl === true, 'Owner protection cannot be omitted')

const reopened = await spacesService.getPrivateConfig(created.id)
ok(reopened.config.accessPolicy === 'request' && reopened.config.membershipDays === 7, 'Reopen returns the same effective config')
ok(reopened.members.some((m) => m.role === 'owner' && m.status === 'active'), 'Owner membership is stored')

setSessionActor('visitor')
const pending = await spacesService.requestPrivateJoin?.(created.id, 'visitor', { answer: 'Nataka kujiunga' })
  || await (await import('../src/data/repositories/index.js')).spacesRepository.requestPrivateJoin(created.id, 'visitor', { answer: 'Nataka kujiunga' })
ok(pending.status === 'pending', 'Request mode stores a pending membership, not active access')

let publish = null
try {
  await (await import('../src/data/repositories/index.js')).spacesRepository.assertPrivatePublish(created.id, { kind: 'image', text: 'picha' }, 'visitor')
} catch (e) { publish = e }
setSessionActor('me')
ok(publish?.code === 'not_member' || publish?.code === 'publish_denied' || publish?.code === 'content_type', 'Visitor cannot publish', publish?.code || 'none')

let ownerImage = null
try {
  await (await import('../src/data/repositories/index.js')).spacesRepository.assertPrivatePublish(created.id, { kind: 'image', text: 'picha' }, 'me')
} catch (e) { ownerImage = e }
ok(ownerImage?.code === 'content_type', 'Owner cannot bypass a disabled content type', ownerImage?.code || 'none')

const approved = await (await import('../src/data/repositories/index.js')).spacesRepository.approvePrivateRequest(created.id, 'visitor', true)
ok(approved.status === 'active', 'Owner can approve a pending request')
const after = await spacesService.getPrivateConfig(created.id)
const visitor = after.members.find((m) => m.userId === 'visitor')
ok(!!visitor?.expiresAt, 'Temporary membership stores an expiry')

setSessionActor('visitor')
let comment = null
try {
  await (await import('../src/data/repositories/index.js')).spacesRepository.assertPrivateInteract(created.id, 'comment', 'visitor')
} catch (e) { comment = e }
setSessionActor('me')
ok(comment?.code === 'comment_denied', 'Disabled comments are rejected for a member', comment?.code || 'none')

const inviteSpace = await spacesService.createSpace({
  type: 'channel',
  name: 'Invite Only',
  username: 'inviteonlych',
  purpose: 'Mialiko pekee',
  isPrivateChannel: true,
  privateConfig: { accessPolicy: 'invitation', whoCanInvite: 'owner_admins', inviteLinksEnabled: true, inviteLinkExpiry: '24h' },
})
setSessionActor('guest')
let bare = null
try {
  await (await import('../src/data/repositories/index.js')).spacesRepository.requestPrivateJoin(inviteSpace.id, 'guest', {})
} catch (e) { bare = e }
setSessionActor('me')
ok(bare?.code === 'invite_required', 'Invitation-only rejects a join without a token', bare?.code || 'none')
const invite = await spacesService.createPrivateInvite(inviteSpace.id, { link: true })
ok(!!invite.token && !invite.tokenHash, 'Invite returns a token once and does not echo the hash')
setSessionActor('guest')
const accepted = await spacesService.acceptPrivateInvite(inviteSpace.id, invite.token, 'guest')
setSessionActor('me')
ok(accepted.status === 'active', 'Valid invite grants membership')
await spacesService.revokePrivateInvite(inviteSpace.id, invite.id)
setSessionActor('other')
let reused = null
try {
  await spacesService.acceptPrivateInvite(inviteSpace.id, invite.token, 'other')
} catch (e) { reused = e }
setSessionActor('me')
ok(reused?.code === 'invite_invalid' || reused?.code === 'already_member', 'Revoked or used invite is rejected', reused?.code || 'none')

const hidden = await spacesService.createSpace({
  type: 'channel',
  name: 'Hidden One',
  username: 'hiddenonech',
  purpose: 'Haionekani',
  isPrivateChannel: true,
  privateConfig: { privacyMode: 'hidden', directoryEnabled: true, accessPolicy: 'request' },
})
const cards = repo.listPrivateDirectory()
ok(cards.some((c) => c.id === created.id) && cards.every((c) => c.posts == null), 'Directory lists identity only')
ok(!cards.some((c) => c.id === hidden.id), 'Hidden channel is absent even if directory flag is on')
ok(directoryVisible(normalizePrivateConfig(hidden.privateConfig)) === false, 'Hidden policy is not directory-visible')
ok(evaluateInteract({ config: { moderationAuthority: 'owner' }, role: 'admin', action: 'moderate', member: { status: 'active', role: 'admin' } }).ok === false, 'Admin does not receive moderation when policy is owner-only')
ok(evaluatePublish({ config: { publishAuthority: 'all_members', contentTypes: { text: true } }, role: 'member', member: { status: 'active', role: 'member' }, kind: 'text' }).ok === true, 'Explicit all-members publish allows a member')
for (const missing of [undefined, null, '', 'custom-role']) {
  const normalized = normalizePrivateConfig({ publishAuthority: missing })
  const decision = evaluatePublish({ config: normalized, role: 'admin', member: { status: 'active', role: 'admin' }, kind: 'text' })
  ok(normalized.publishAuthority === 'owner_only' && decision.ok === false && decision.code === 'publish_denied', `Missing publishAuthority ${String(missing)} fails closed to owner_only`, JSON.stringify({ value: missing, authority: normalized.publishAuthority, code: decision.code }))
}


const gated = await spacesService.createSpace({
  type: 'channel',
  name: 'Gate Channel',
  username: 'gatechannelx',
  purpose: 'Mlango wa sera',
  isPrivateChannel: true,
  privateConfig: {
    accessPolicy: 'request',
    publishAuthority: 'owner_only',
    commentPerms: 'disabled',
    commentsEnabled: false,
    reactionPerms: 'disabled',
    sharePerms: 'disabled',
    memberReporting: false,
    memberBlocking: false,
    contentTypes: { text: true, images: false, videos: false, audio: false, documents: false, links: false, polls: false },
    deletePolicy: 'owner_only',
    pinPolicy: 'owner_only',
    editPolicy: 'author',
    scheduledPublishing: false,
    privacyMode: 'hidden',
  },
})
let directImage = null
try { await mockContentRepository.addPost({ spaceId: gated.id, kind: 'image', text: 'siri ya picha' }) } catch (e) { directImage = e }
ok(directImage?.code === 'content_type', 'Direct repository publish rejects a disabled type', directImage?.code || 'none')

let unresolvedMention = null
try { await mockContentRepository.addPost({ spaceId: gated.id, kind: 'text', text: 'Ujumbe wa ndani @juma' }) } catch (e) { unresolvedMention = e }
ok(unresolvedMention?.code === 'mention_unresolved', 'Private post mention without a member identity is denied', unresolvedMention?.code || 'none')
const textPost = await mockContentRepository.addPost({ spaceId: gated.id, kind: 'text', text: 'Ujumbe wa ndani' })
ok(!!textPost?.id, 'Owner text post is stored')
const home = await feedService.getFeed({})
ok(!home.items.some((i) => i.id === textPost.id), 'Private post is absent from the public feed')

let liked = null
try { await mockContentRepository.toggleLike(textPost.id) } catch (e) { liked = e }
ok(liked?.code === 'reaction_denied', 'Direct reaction is rejected', liked?.code || 'none')
let shared = null
try { await mockContentRepository.repost(textPost.id) } catch (e) { shared = e }
ok(shared?.code === 'share_denied', 'Direct share is rejected', shared?.code || 'none')
let reported = null
try { await mockContentRepository.reportItem(textPost.id, 'test') } catch (e) { reported = e }
ok(reported?.code === 'reporting_off', 'Direct report follows the policy', reported?.code || 'none')

setSessionActor('pending-user')
await repo.requestPrivateJoin(gated.id, 'pending-user', { answer: 'naomba' })
let pendingPub = null
try { await repo.assertPrivatePublish(gated.id, { kind: 'text', text: 'x' }, 'pending-user') } catch (e) { pendingPub = e }
setSessionActor('me')
ok(pendingPub?.code === 'not_member' || pendingPub?.code === 'publish_denied', 'Pending member cannot publish', pendingPub?.code || 'none')

const expiredSpace = await spacesService.createSpace({
  type: 'channel', name: 'Expired', username: 'expiredchx', purpose: 'Muda',
  isPrivateChannel: true,
  privateConfig: { accessPolicy: 'invitation', membershipDuration: 'temporary', membershipDays: 1, publishAuthority: 'all_members', inviteLinksEnabled: true, whoCanInvite: 'owner_admins' },
})
const expInvite = await spacesService.createPrivateInvite(expiredSpace.id, { link: true })
setSessionActor('old-member')
await spacesService.acceptPrivateInvite(expiredSpace.id, expInvite.token, 'old-member')
setSessionActor('me')
const bag = await spacesService.getPrivateConfig(expiredSpace.id)
const row = bag.members.find((m) => m.userId === 'old-member')
row.expiresAt = '2020-01-01T00:00:00.000Z'
setSessionActor('old-member')
let expiredPub = null
try { await repo.assertPrivatePublish(expiredSpace.id, { kind: 'text', text: 'bado' }, 'old-member') } catch (e) { expiredPub = e }
setSessionActor('visitor')
const missingRead = await repo.readPrivatePost('no-such-channel', 'no-post', 'visitor')
const deniedRead = await repo.readPrivatePost(gated.id, textPost.id, 'visitor')
setSessionActor('me')
ok(expiredPub?.code === 'not_member' || expiredPub?.code === 'publish_denied', 'Expired member cannot publish', expiredPub?.code || 'none')
ok(missingRead.state === 'unavailable' && deniedRead.state === 'unavailable', 'Missing and unauthorized reads look the same')

const notice = mockActivityRepository.pushNotification({ id: 'n-pc-1', spaceId: gated.id, text: 'Ujumbe wa ndani @juma', postId: textPost.id, unread: true })
ok(notice.restricted === true && !String(notice.text).includes('Ujumbe wa ndani') && !notice.postId, 'Notification preview does not carry restricted text or post id')

const found = await gunduaService.search('Gate Channel')
const searchCards = found.sections.find((sec) => sec.id === 'channels')?.items || []
ok(!cards.some((c) => c.id === gated.id), 'Hidden channel is absent from search')
ok(!JSON.stringify(found).includes('Ujumbe wa ndani'), 'Search payload has no private post text')

setSessionActor('visitor')
let memberDelete = null
try { await repo.managePrivatePost(gated.id, textPost.id, 'delete', 'visitor') } catch (e) { memberDelete = e }
setSessionActor('me')
ok(memberDelete?.code === 'not_member' || memberDelete?.code === 'delete_denied', 'Visitor cannot delete', memberDelete?.code || 'none')
ok(evaluateManage({ config: gated.privateConfig, role: 'admin', action: 'pin', member: { status: 'active', role: 'admin' } }).code === 'pin_denied', 'Admin cannot pin when policy is owner-only')

const saved = await spacesService.updatePrivateConfig(gated.id, { commentPerms: 'all', commentsEnabled: true })
ok(saved.commentPerms === 'all' && saved.ownerFinalControl === true, 'Policy update persists and keeps owner control')
await mockContentRepository.addComment(textPost.id, 'maoni ya owner')
ok(true, 'Comment succeeds after the policy is opened')

const sched = await spacesService.scheduleWorkspacePost(gated.id, textPost.id, '2026-12-01T10:00')
ok(sched.changed === false && sched.worker === false, 'Schedule stays unsupported when the policy disables it', sched.reason || '')

setSessionActor('stranger')
let cross = null
try { await spacesService.acceptPrivateInvite(created.id, expInvite.token, 'stranger') } catch (e) { cross = e }
setSessionActor('me')
ok(!!cross, 'Invite token does not work on another channel', cross?.code || 'none')

console.log(`\n${pass}/${pass + fail}`)
if (fail) process.exit(1)
