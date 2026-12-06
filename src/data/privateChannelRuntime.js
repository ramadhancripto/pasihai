// Hali ya Private Channel juu ya rekodi ya space (mock).
// Uanachama unabaki kwenye orodha ile ile — si jedwali la pili la watu.

import {
  authorizePrivateAction,
  bindActor,
  canApprove,
  canInvite,
  classifyMembership,
  evaluateBlock,
  evaluateInteract,
  evaluateJoin,
  evaluateManage,
  evaluatePostVisibility,
  evaluatePublish,
  explicitPermission,
  filterText,
  inviteExpiry,
  memberIsActive,
  membershipExpiry,
  normalizePrivateConfig,
  normalizeRole,
} from '../config/privateChannelPolicy.js'

function deny(code, message) {
  const e = new Error(message || code)
  e.code = code
  return e
}

export async function hashToken(token) {
  const data = new TextEncoder().encode(String(token))
  const buf = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const channels = new Map()
const privateTexts = new Set()
let sessionActorId = 'me'

export function rememberPrivateText(text) {
  const value = String(text || '')
  if (value.length >= 8) privateTexts.add(value)
}

export function getSessionActor() {
  return sessionActorId
}

export function setSessionActor(userId) {
  sessionActorId = userId || null
  return sessionActorId
}

export function requireSessionActor(claimedUserId) {
  const bound = bindActor(sessionActorId, claimedUserId)
  if (!bound.ok) throw deny(bound.code, bound.code === 'unauthenticated' ? 'Ingia kwanza.' : 'Kitambulisho si cha kikao hiki.')
  return bound.userId
}

export function registerChannel(space) {
  if (space?.id) channels.set(space.id, space)
  return space
}

export function channelOf(id) {
  return channels.get(id) || null
}

export function channelForPost(postId) {
  if (!postId) return null
  for (const space of channels.values()) {
    const known = [...(space.privatePosts || []), ...(space._rememberedPosts || [])]
    if (known.some((p) => p.id === postId)) return space
  }
  return null
}

export function rememberPost(space, post) {
  if (!space || !post?.id) return
  space._rememberedPosts = space._rememberedPosts || []
  if (!space._rememberedPosts.some((p) => p.id === post.id)) {
    space._rememberedPosts.push({
      id: post.id,
      authorId: post.authorId || post.userId || getSessionActor() || null,
      kind: post.kind || 'text',
      status: post.status || 'published',
      text: '',
    })
  }
  rememberPrivateText(post.text)
  rememberPrivateText(post.title)
}

export function isRestrictedPost(item) {
  if (!item?.spaceId) return false
  const space = channelOf(item.spaceId)
  return !!(space?.isPrivateChannel && space.privateConfig)
}

export function redactNotice(notice) {
  if (!notice || typeof notice !== 'object') return notice
  const spaceId = notice.spaceId || notice.channelId || channelForPost(notice.postId)?.id
  const blob = `${notice.title || ''} ${notice.text || ''} ${notice.body || ''} ${notice.mediaUrl || ''}`
  const mentionsPrivate = [...privateTexts].some((secret) => blob.includes(secret))
  if ((!spaceId || !isRestrictedPost({ spaceId })) && !mentionsPrivate) return notice
  return {
    id: notice.id,
    at: notice.at,
    unread: notice.unread,
    restricted: true,
    title: 'Taarifa ya channel binafsi',
    text: 'Una taarifa. Maudhui hayajaonyeshwa hapa.',
  }
}

export function ensurePrivateState(space, ownerId = 'me') {
  space.privateConfig = normalizePrivateConfig(space.privateConfig)
  if (!Array.isArray(space.privateMembers) || space.privateMembers.length === 0) {
    space.privateMembers = [{ userId: ownerId, role: 'owner', status: 'active', expiresAt: null, joinedAt: new Date().toISOString() }]
  }
  space.privateInvites = Array.isArray(space.privateInvites) ? space.privateInvites : []
  space.privateRequests = Array.isArray(space.privateRequests) ? space.privateRequests : []
  space.privatePosts = Array.isArray(space.privatePosts) ? space.privatePosts : []
  return registerChannel(space)
}

export function actorRole(space, userId, now = new Date()) {
  const row = (space.privateMembers || []).find((m) => m.userId === userId)
  if (!row) return { role: null, member: null, active: false, actorClass: 'visitor' }
  const classified = classifyMembership({ ...row, spaceId: space.id }, now)
  return {
    role: classified.role,
    member: classified.member || { ...row, spaceId: space.id },
    active: classified.active,
    actorClass: classified.actorClass,
  }
}

export function requestJoin(space, userId, { answer = '', tokenHash = null } = {}, now = new Date()) {
  ensurePrivateState(space)
  userId = requireSessionActor(userId)
  const invite = tokenHash
    ? space.privateInvites.find((i) => i.tokenHash === tokenHash && !i.revokedAt && (!i.expiresAt || Date.parse(i.expiresAt) > now.getTime()) && (i.uses || 0) < (i.maxUses || 1))
    : null
  if (tokenHash && !invite) throw deny('invite_invalid', 'Mwaliko si halali, umeisha, au umefutwa.')
  if (invite?.boundUserId && invite.boundUserId !== userId) throw deny('invite_bound', 'Mwaliko huu si wako.')
  const decision = evaluateJoin({
    config: space.privateConfig,
    members: space.privateMembers,
    userId,
    hasValidInvite: !!invite,
    now,
  })
  if (!decision.ok) throw deny(decision.code, decision.code)
  if (decision.status === 'pending') {
    if (space.privateConfig.appQuestionsEnabled && !String(answer || '').trim()) {
      throw deny('question_required', 'Jibu swali la kujiunga.')
    }
    space.privateRequests.push({
      id: `pjr-${Date.now().toString(36)}`,
      userId,
      answer: String(answer || '').slice(0, 400),
      status: 'pending',
      at: now.toISOString(),
    })
    const existing = space.privateMembers.find((m) => m.userId === userId)
    if (existing) existing.status = 'pending'
    else space.privateMembers.push({ userId, role: 'member', status: 'pending', expiresAt: null, joinedAt: null })
    return { status: 'pending' }
  }
  if (invite) invite.uses = (invite.uses || 0) + 1
  const existing = space.privateMembers.find((m) => m.userId === userId)
  const row = { userId, role: 'member', status: 'active', expiresAt: decision.expiresAt, joinedAt: now.toISOString() }
  if (existing) Object.assign(existing, row)
  else space.privateMembers.push(row)
  return { status: 'active', welcome: space.privateConfig.welcomeEnabled ? space.privateConfig.welcomeText : '' }
}

export function decideRequest(space, actorId, targetId, approve, now = new Date()) {
  ensurePrivateState(space)
  actorId = requireSessionActor(actorId)
  const actor = actorRole(space, actorId, now)
  if (!canApprove(space.privateConfig, actor.role)) throw deny('approve_denied', 'Huna ruhusa ya kuidhinisha.')
  const req = space.privateRequests.find((r) => r.userId === targetId && r.status === 'pending')
  const member = space.privateMembers.find((m) => m.userId === targetId)
  if (!req || !member || member.role === 'owner') throw deny('not_found', 'Ombi halipo.')
  if (!approve) {
    req.status = 'rejected'
    member.status = 'left'
    return { status: 'rejected' }
  }
  const others = space.privateMembers.filter((m) => m.userId !== targetId)
  const gate = evaluateJoin({
    config: space.privateConfig,
    members: others,
    userId: 'capacity-probe',
    hasValidInvite: false,
    now,
  })
  if (gate.code === 'capacity_full') throw deny('capacity_full', 'Kikomo kimefikiwa.')
  req.status = 'approved'
  member.status = 'active'
  member.expiresAt = membershipExpiry(space.privateConfig, now)
  member.joinedAt = now.toISOString()
  return { status: 'active' }
}

export async function createInvite(space, actorId, { boundUserId = null, link = false } = {}, now = new Date()) {
  ensurePrivateState(space)
  actorId = requireSessionActor(actorId)
  const actor = actorRole(space, actorId, now)
  if (!canInvite(space.privateConfig, actor.role)) throw deny('invite_denied', 'Huna ruhusa ya kualika.')
  if (link && !space.privateConfig.inviteLinksEnabled) throw deny('links_disabled', 'Viungo vya mwaliko vimezimwa.')
  const token = newToken()
  const row = {
    id: `pinv-${Date.now().toString(36)}`,
    tokenHash: await hashToken(token),
    createdBy: actorId,
    boundUserId: link ? null : boundUserId,
    expiresAt: inviteExpiry(space.privateConfig, now),
    revokedAt: null,
    uses: 0,
    maxUses: 1,
    at: now.toISOString(),
  }
  space.privateInvites.push(row)
  return { id: row.id, token, expiresAt: row.expiresAt }
}

export function revokeInvite(space, actorId, inviteId, now = new Date()) {
  ensurePrivateState(space)
  actorId = requireSessionActor(actorId)
  const actor = actorRole(space, actorId, now)
  if (!canInvite(space.privateConfig, actor.role) && actor.role !== 'owner') throw deny('invite_denied', 'Huna ruhusa.')
  const row = space.privateInvites.find((i) => i.id === inviteId)
  if (!row) throw deny('not_found', 'Mwaliko haupo.')
  row.revokedAt = now.toISOString()
  return { revoked: true }
}

export function assertPublish(space, userId, payload = {}, now = new Date()) {
  ensurePrivateState(space)
  userId = requireSessionActor(userId)
  const actor = actorRole(space, userId, now)
  const decision = evaluatePublish({
    config: space.privateConfig,
    role: actor.role,
    kind: payload.kind || 'text',
    scheduled: !!payload.scheduledFor,
    member: actor.member,
    now,
  })
  if (!decision.ok) throw deny(decision.code, 'Huna ruhusa ya kuchapisha aina hii.')
  const text = `${payload.text || ''} ${payload.title || ''}`
  const safety = filterText(space.privateConfig, text)
  if (!safety.ok) throw deny(safety.code, 'Maudhui yamezuiwa na sera ya usalama.')
  return decision
}

export function findRemembered(space, postId) {
  if (!space || !postId) return null
  return [...(space._rememberedPosts || []), ...(space.privatePosts || [])].find((p) => p.id === postId) || null
}

export function editPrivatePost(space, userId, postId, patch = {}, now = new Date()) {
  ensurePrivateState(space)
  userId = requireSessionActor(userId)
  if (patch.userId && patch.userId !== userId) throw deny('actor_mismatch', 'Mwandishi hauchaguliwi na mteja.')
  if (patch.spaceId && patch.spaceId !== space.id) throw deny('cross_channel', 'Chapisho hakihamishwi kwenye channel nyingine.')
  const post = findRemembered(space, postId)
  assertManage(space, userId, 'edit', { isAuthor: post?.authorId === userId }, now)
  if (patch.kind && patch.kind !== post?.kind) {
    assertPublish(space, userId, { kind: patch.kind, text: patch.text || '' }, now)
  }
  return { actorId: userId, post }
}

export function pinPrivatePost(space, userId, postId, pinned = true, now = new Date()) {
  ensurePrivateState(space)
  userId = requireSessionActor(userId)
  const post = findRemembered(space, postId)
  assertManage(space, userId, pinned ? 'pin' : 'unpin', { isAuthor: post?.authorId === userId }, now)
  return { actorId: userId, post }
}

export function assertPostVisibility(space, userId, visibility, now = new Date()) {
  ensurePrivateState(space)
  userId = requireSessionActor(userId)
  if (!actorRole(space, userId, now).active) throw deny('not_member', 'Huna uanachama hai.')
  const decision = evaluatePostVisibility(space.privateConfig, visibility)
  if (!decision.ok) throw deny(decision.code, 'Chapisho la channel binafsi haliwezi kuwa wazi.')
  return decision
}

export function assertAssociate(space, userId, targetSpaceId, now = new Date()) {
  ensurePrivateState(space)
  userId = requireSessionActor(userId)
  if (!actorRole(space, userId, now).active) throw deny('not_member', 'Huna uanachama hai.')
  if (targetSpaceId && targetSpaceId !== space.id) throw deny('cross_channel', 'Chapisho hakihamishwi kwenye channel nyingine.')
  return { ok: true, spaceId: space.id }
}

export function assertMediaChange(space, userId, postId, { kind = 'image', removing = false } = {}, now = new Date()) {
  ensurePrivateState(space)
  userId = requireSessionActor(userId)
  const post = findRemembered(space, postId)
  if (removing) {
    assertManage(space, userId, 'edit', { isAuthor: post?.authorId === userId }, now)
  } else {
    assertPublish(space, userId, { kind }, now)
  }
  return { actorId: userId, post }
}

export function assertManage(space, userId, action, { isAuthor = false } = {}, now = new Date()) {
  ensurePrivateState(space)
  userId = requireSessionActor(userId)
  const actor = actorRole(space, userId, now)
  const decision = evaluateManage({
    config: space.privateConfig,
    role: actor.role,
    action,
    isAuthor,
    member: actor.member,
    now,
  })
  if (!decision.ok) throw deny(decision.code, 'Kitendo hiki hakiruhusiwi na sera ya channel.')
  return decision
}

export function canRead(space, userId, now = new Date()) {
  if (!space?.privateConfig) return true
  userId = requireSessionActor(userId)
  const actor = actorRole(space, userId, now)
  return actor.active
}

export function isInteractionBlocked(space, userId) {
  if (!space?.privateConfig || !userId) return false
  const rows = (space.channelBlocks || []).filter((row) => row.blockedId === userId)
  const legacy = (space.blockedIds || []).includes(userId)
  if (!rows.length && !legacy) return false
  const actor = actorRole(space, userId)
  if (actor.role === 'owner') return false
  if (actor.role === 'admin') {
    return rows.some((row) => actorRole(space, row.blockerId).role === 'owner') || (!rows.length && legacy)
  }
  return true
}

export function pairBlocked(space, leftId, rightId) {
  if (!leftId || !rightId) return false
  if ((space?.channelBlocks || []).some((row) => (
    (row.blockerId === leftId && row.blockedId === rightId)
    || (row.blockerId === rightId && row.blockedId === leftId)
  ))) return true
  const ids = space?.blockedIds || []
  return ids.includes(leftId) || ids.includes(rightId)
}

export function decideBlock(space, actorId, targetId, now = new Date()) {
  ensurePrivateState(space)
  if (!actorId) return { ok: false, code: 'unauthenticated' }
  const actor = actorRole(space, actorId, now)
  const target = (space.privateMembers || []).find((member) => member.userId === targetId)
  return evaluateBlock({
    config: space.privateConfig,
    actorRole: actor.active ? actor.role : null,
    targetRole: target?.role || null,
    sameChannel: !!target,
    self: !!targetId && targetId === actorId,
  })
}

export function decideUnblock(space, actorId, targetId, now = new Date()) {
  ensurePrivateState(space)
  if (!actorId) return { ok: false, code: 'unauthenticated' }
  const actor = actorRole(space, actorId, now)
  if (!actor.active) return { ok: false, code: 'not_member' }
  const rows = (space.channelBlocks || []).filter((row) => row.blockedId === targetId)
  const legacy = (space.blockedIds || []).includes(targetId)
  if (!rows.length && !legacy) return { ok: false, code: 'not_found' }
  const target = (space.privateMembers || []).find((member) => member.userId === targetId)
  const allowed = evaluateBlock({
    config: space.privateConfig,
    actorRole: actor.role,
    targetRole: target?.role || null,
    sameChannel: !!target,
    self: targetId === actorId,
  })
  if (!allowed.ok) return allowed
  if (rows.some((row) => row.blockerId === actorId) || legacy && !rows.length && actor.role === 'owner') {
    return { ok: true, scope: rows.some((row) => row.blockerId === actorId) ? 'own' : 'all' }
  }
  if (actor.role === 'owner') return { ok: true, scope: 'all' }
  const rankOf = { owner: 4, admin: 3, moderator: 2, member: 1 }
  if (rows.some((row) => rankOf[actor.role] > (rankOf[(space.privateMembers || []).find((member) => member.userId === row.blockerId)?.role] || 1))) {
    return { ok: true, scope: 'lower' }
  }
  return { ok: false, code: 'block_denied' }
}

export function assertPrivateMentions(space, actorId, text, mentionedUserIds, now = new Date()) {
  if (!space?.privateConfig) return []
  const handles = [...String(text || '').matchAll(/@([A-Za-z0-9_]+)/g)].map((match) => match[1].toLowerCase())
  let ids = Array.isArray(mentionedUserIds) ? mentionedUserIds.filter(Boolean) : []
  if (!ids.length && handles.length) {
    ids = handles.map((handle) => {
      const member = (space.privateMembers || []).find((row) => {
        const name = String(row.username || row.handle || '').replace(/^@/, '').toLowerCase()
        return name === handle || row.userId === handle
      })
      if (!member) throw deny('mention_unresolved', 'Mtajiwa si mwanachama anayejulikana wa channel hii.')
      return member.userId
    })
  }
  if (handles.length && !ids.length) throw deny('mention_unresolved', 'Mtajiwa si mwanachama anayejulikana wa channel hii.')
  if (!ids.length) return []
  assertInteract(space, actorId, 'mention', now)
  if (isInteractionBlocked(space, actorId)) throw deny('blocked', 'Umezuiwa kwenye channel hii.')
  for (const id of ids) {
    const member = (space.privateMembers || []).find((row) => row.userId === id)
    if (!member || !memberIsActive(member, now)) throw deny('mention_denied', 'Mtajiwa hana ufikivu wa maudhui haya.')
    if (id !== actorId && pairBlocked(space, actorId, id)) throw deny('blocked', 'Huwezi kumtaja mtu aliyezuiwa.')
  }
  return [...new Set(ids)]
}

export function assertInteract(space, userId, action, now = new Date()) {
  ensurePrivateState(space)
  userId = requireSessionActor(userId)
  const actor = actorRole(space, userId, now)
  const decision = evaluateInteract({
    config: space.privateConfig,
    role: actor.role,
    action,
    member: actor.member,
    now,
  })
  if (!decision.ok) throw deny(decision.code, 'Kitendo hiki hakiruhusiwi kwenye channel hii.')
  return decision
}

export function updateConfig(space, actorId, patch, now = new Date()) {
  ensurePrivateState(space)
  actorId = requireSessionActor(actorId)
  const actor = actorRole(space, actorId, now)
  if (actor.role !== 'owner' && !explicitPermission(space.privateConfig, actor.role, 'rules')) {
    throw deny('rules_denied', 'Ni Owner pekee anayebadilisha sera hii.')
  }
  space.privateConfig = normalizePrivateConfig({ ...space.privateConfig, ...patch, ownerFinalControl: true })
  return space.privateConfig
}

export function readChannel(space, userId, now = new Date()) {
  if (!space?.privateConfig) return { state: 'unavailable' }
  userId = requireSessionActor(userId)
  const actor = actorRole(space, userId, now)
  if (!actor.active) return { state: 'unavailable' }
  return { state: 'ok', id: space.id, role: actor.role, name: space.name }
}

export function removeMember(space, actorId, targetId, now = new Date()) {
  ensurePrivateState(space)
  actorId = requireSessionActor(actorId)
  const decision = authorizePrivateAction({
    sessionUserId: getSessionActor(),
    claimedUserId: actorId,
    membership: actorRole(space, actorId, now).member,
    spaceId: space.id,
    config: space.privateConfig,
    action: 'remove_member',
    now,
  })
  if (!decision.ok) throw deny(decision.code, 'Huwezi kumuondoa mwanachama huyu.')
  const target = (space.privateMembers || []).find((m) => m.userId === targetId)
  if (!target) throw deny('not_found', 'Mwanachama hayupo kwenye channel hii.')
  if (target.role === 'owner' || target.userId === actorId) throw deny('owner_protected', 'Owner haondolewi kwa njia hii.')
  target.status = 'left'
  return { status: 'left', userId: targetId }
}

export function changeRole(space, actorId, targetId, nextRole, now = new Date()) {
  ensurePrivateState(space)
  actorId = requireSessionActor(actorId)
  const decision = authorizePrivateAction({
    sessionUserId: getSessionActor(),
    claimedUserId: actorId,
    membership: actorRole(space, actorId, now).member,
    spaceId: space.id,
    config: space.privateConfig,
    action: 'change_role',
    now,
  })
  if (!decision.ok) throw deny(decision.code, 'Huwezi kubadilisha cheo.')
  const role = normalizeRole(nextRole)
  if (!role || role === 'owner') throw deny('role_denied', 'Cheo hicho halipewi.')
  const target = (space.privateMembers || []).find((m) => m.userId === targetId)
  if (!target || target.role === 'owner') throw deny('owner_protected', 'Owner hubadilishwi hapa.')
  target.role = role
  return { role, userId: targetId }
}

export function publicDirectoryCard(space) {
  ensurePrivateState(space)
  if (space.privateConfig.privacyMode !== 'discoverable' || !space.privateConfig.directoryEnabled) return null
  return {
    id: space.id,
    name: space.name,
    handle: space.handle,
    purpose: space.purpose || space.bio || '',
    visibility: 'private',
    posts: null,
    members: null,
  }
}
