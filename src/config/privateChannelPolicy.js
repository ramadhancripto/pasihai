// Private Channel — sera moja. Wizard huhifadhi; hii inatekeleza.
// Admin/Moderator hawapati ruhusa kwa cheo pekee. Owner ndiye mwisho.
// Hakuna engine ya pili ya uanachama: maamuzi yanatumika juu ya space_members.

import { evaluateSensitiveContent } from './groupGovernance.js'

const ACCESS = ['request', 'invitation', 'link']
const PRIVACY = ['hidden', 'discoverable']
const WHO = ['owner_admins', 'all_members', 'disabled']
const EXPIRY = ['never', '24h', '7d', '30d']
const APPROVAL = ['owner', 'owner_admins', 'owner_admins_mods']
const DIR = ['all', 'owner_admins', 'hidden']
const PROFILE = ['all', 'owner_admins', 'basic']
const CAP = ['none', '100', '500', '1000', 'custom']
const TEAM = ['owner_only', 'owner_admins', 'owner_admins_mods']
const PUBLISH = ['owner_only', 'owner_admins', 'owner_admins_mods', 'all_members']
const POST_APPROVAL = ['none', 'members', 'all']
const PIN = ['owner_only', 'owner_admins']
const EDIT = ['author', 'owner_admins', 'author_owner_admins']
const DEL = ['owner_only', 'owner_admins', 'author_owner_admins']
const INTERACT = ['all', 'mods', 'owner_admins', 'disabled']
const PERM_SCOPE = ['owner_only', 'owner_admins']
const TYPES = ['text', 'images', 'videos', 'audio', 'documents', 'links', 'polls']
const ADMIN_PERMS = ['publish', 'manage', 'rules', 'approve', 'remove', 'invite', 'analytics']

function pick(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback
}

export function normalizePrivateConfig(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const contentTypes = {}
  for (const id of TYPES) contentTypes[id] = src.contentTypes?.[id] !== false && (src.contentTypes ? src.contentTypes[id] === true : id !== 'polls')
  if (!TYPES.some((id) => contentTypes[id])) contentTypes.text = true
  const permissions = {}
  for (const id of ADMIN_PERMS) {
    permissions[id] = pick(src.permissions?.[id], PERM_SCOPE, id === 'approve' || id === 'remove' ? 'owner_only' : 'owner_admins')
  }
  const days = Number(src.membershipDays)
  return {
    privacyMode: pick(src.privacyMode, PRIVACY, 'hidden'),
    accessPolicy: pick(src.accessPolicy, ACCESS, 'request'),
    whoCanInvite: pick(src.whoCanInvite, WHO, 'owner_admins'),
    directoryEnabled: src.directoryEnabled === true,
    inviteLinksEnabled: src.inviteLinksEnabled === true && src.whoCanInvite !== 'disabled',
    inviteLinkExpiry: pick(src.inviteLinkExpiry, EXPIRY, 'never'),
    approvalAuthority: pick(src.approvalAuthority, APPROVAL, 'owner'),
    appQuestionsEnabled: src.appQuestionsEnabled === true,
    appQuestion: String(src.appQuestion || '').slice(0, 300),
    capacity: pick(src.capacity, CAP, 'none'),
    capacityCustom: Math.max(1, Math.min(100000, Number(src.capacityCustom) || 250)),
    memberInvitePerms: pick(src.memberInvitePerms, ['owner_only', 'owner_admins', 'all_members'], 'owner_admins'),
    memberDirVisibility: pick(src.memberDirVisibility, DIR, 'all'),
    memberProfileVisibility: pick(src.memberProfileVisibility, PROFILE, 'all'),
    welcomeEnabled: src.welcomeEnabled !== false,
    welcomeText: String(src.welcomeText || '').slice(0, 500),
    membershipDuration: src.membershipDuration === 'temporary' ? 'temporary' : 'ongoing',
    membershipDays: Number.isFinite(days) ? Math.max(1, Math.min(365, days)) : 30,
    teamStructure: pick(src.teamStructure, TEAM, 'owner_admins'),
    adminTeamEnabled: src.adminTeamEnabled !== false,
    adminIds: Array.isArray(src.adminIds) ? src.adminIds.map(String).slice(0, 50) : [],
    modTeamEnabled: src.modTeamEnabled === true,
    modIds: Array.isArray(src.modIds) ? src.modIds.map(String).slice(0, 50) : [],
    permissions,
    ownerFinalControl: true,
    publishAuthority: pick(src.publishAuthority, PUBLISH, 'owner_only'),
    approvalPolicy: pick(src.approvalPolicy, POST_APPROVAL, 'none'),
    contentTypes,
    scheduledPublishing: src.scheduledPublishing !== false,
    pinPolicy: pick(src.pinPolicy, PIN, 'owner_admins'),
    editPolicy: pick(src.editPolicy, EDIT, 'author'),
    deletePolicy: pick(src.deletePolicy, DEL, 'owner_admins'),
    commentsEnabled: src.commentsEnabled !== false,
    commentPerms: pick(src.commentPerms, INTERACT, 'all'),
    reactionPerms: pick(src.reactionPerms, INTERACT, 'all'),
    sharePerms: pick(src.sharePerms, INTERACT, 'all'),
    moderationAuthority: pick(src.moderationAuthority, APPROVAL, 'owner_admins_mods'),
    contentFiltering: src.contentFiltering !== false,
    memberReporting: src.memberReporting !== false,
    memberBlocking: src.memberBlocking !== false,
    mentionPerms: pick(src.mentionPerms, INTERACT, 'all'),
  }
}

export function capacityLimit(config) {
  const c = normalizePrivateConfig(config)
  if (c.capacity === 'none') return null
  if (c.capacity === 'custom') return c.capacityCustom
  return Number(c.capacity)
}

export function membershipExpiry(config, from = new Date()) {
  const c = normalizePrivateConfig(config)
  if (c.membershipDuration !== 'temporary') return null
  return new Date(from.getTime() + c.membershipDays * 86400000).toISOString()
}

export function inviteExpiry(config, from = new Date()) {
  const c = normalizePrivateConfig(config)
  const ms = { '24h': 86400000, '7d': 7 * 86400000, '30d': 30 * 86400000 }[c.inviteLinkExpiry]
  if (!ms) return null
  return new Date(from.getTime() + ms).toISOString()
}

export function memberIsActive(member, now = new Date()) {
  if (!member || member.status !== 'active') return false
  if (!member.expiresAt) return true
  const t = Date.parse(member.expiresAt)
  return Number.isFinite(t) && t > now.getTime()
}

function rank(role) {
  return { owner: 4, admin: 3, moderator: 2, member: 1 }[role] || 0
}

export function normalizeRole(role) {
  const value = String(role || '').trim().toLowerCase()
  if (value === 'mod') return 'moderator'
  return ['owner', 'admin', 'moderator', 'member'].includes(value) ? value : null
}

/** space_members row → actor class. Unknown or missing data is not active. */
export function classifyMembership(row, now = new Date()) {
  if (!row) return { actorClass: 'visitor', role: null, active: false, member: null }
  const status = row.status || null
  const role = normalizeRole(row.role)
  const expiresAt = row.expiresAt || row.expires_at || null
  const member = {
    userId: row.userId || row.user_id || null,
    spaceId: row.spaceId || row.space_id || null,
    role,
    status,
    expiresAt,
  }
  if (status === 'banned') return { actorClass: 'banned', role: null, active: false, member }
  if (status === 'suspended') return { actorClass: 'suspended', role: null, active: false, member, supported: false }
  if (status === 'left') return { actorClass: 'left', role: null, active: false, member }
  if (status === 'pending') return { actorClass: 'pending', role: null, active: false, member }
  if (status === 'expired') return { actorClass: 'expired', role: null, active: false, member }
  if (status === 'active') {
    if (!role) return { actorClass: 'uncertain', role: null, active: false, member }
    if (expiresAt) {
      const t = Date.parse(expiresAt)
      if (!Number.isFinite(t) || t <= now.getTime()) {
        return { actorClass: 'expired', role: null, active: false, member: { ...member, status: 'expired' } }
      }
    }
    return { actorClass: role, role, active: true, member }
  }
  return { actorClass: 'uncertain', role: null, active: false, member }
}

/**
 * Session identity is the only actor. A claimed id must match it.
 * Live UI may pass 'me' only as an alias of an authenticated uuid.
 * In the mock session, 'me' is a real user id, not an alias for someone else.
 */
export function bindActor(sessionUserId, claimedUserId) {
  if (!sessionUserId) return { ok: false, code: 'unauthenticated' }
  if (claimedUserId == null || claimedUserId === '' || claimedUserId === sessionUserId) {
    return { ok: true, userId: sessionUserId }
  }
  if (claimedUserId === 'me') {
    if (sessionUserId === 'me') return { ok: true, userId: 'me' }
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(sessionUserId))) {
      return { ok: true, userId: sessionUserId }
    }
    return { ok: false, code: 'actor_mismatch' }
  }
  return { ok: false, code: 'actor_mismatch' }
}

function authorityFrom({ role, member, now }) {
  if (!member && !role) return { ok: true, role: null, active: false, actorClass: 'visitor', member: null }
  if (!member && role) return { ok: false, code: 'forged_role' }
  const classified = classifyMembership(member, now)
  if (classified.actorClass === 'uncertain') return { ok: false, code: 'uncertain' }
  if (role && normalizeRole(role) !== classified.role) return { ok: false, code: 'forged_role' }
  return { ok: true, ...classified }
}

export function roleAllows(config, role, scope) {
  if (scope === 'disabled') return false
  if (role === 'owner') return true
  if (scope === 'owner_only' || scope === 'owner') return false
  if (scope === 'owner_admins') return role === 'admin'
  if (scope === 'owner_admins_mods' || scope === 'mods') return role === 'admin' || role === 'moderator'
  if (scope === 'all_members' || scope === 'all') return rank(role) >= 1
  return false
}

export function explicitPermission(config, role, perm) {
  const c = normalizePrivateConfig(config)
  if (role === 'owner') return true
  if (c.teamStructure === 'owner_only') return false
  if (role === 'moderator') return false
  if (role !== 'admin') return false
  if (!c.adminTeamEnabled) return false
  return c.permissions[perm] === 'owner_admins'
}

export function canInvite(config, role) {
  const c = normalizePrivateConfig(config)
  if (c.whoCanInvite === 'disabled') return false
  if (explicitPermission(config, role, 'invite')) return true
  if (c.whoCanInvite === 'all_members' && rank(role) >= 1) return true
  return false
}

export function canApprove(config, role) {
  const c = normalizePrivateConfig(config)
  if (explicitPermission(config, role, 'approve')) return true
  return roleAllows(c, role, c.approvalAuthority === 'owner' ? 'owner_only' : c.approvalAuthority)
}

export function evaluateJoin({ config, members = [], userId, hasValidInvite = false, now = new Date() } = {}) {
  const c = normalizePrivateConfig(config)
  const mine = members.find((m) => m.userId === userId)
  if (mine?.status === 'banned') return { ok: false, code: 'banned' }
  if (memberIsActive(mine, now)) return { ok: false, code: 'already_member' }
  if (mine?.status === 'pending') return { ok: false, code: 'already_pending' }
  const active = members.filter((m) => memberIsActive(m, now)).length
  const limit = capacityLimit(c)
  if (limit != null && active >= limit) return { ok: false, code: 'capacity_full' }
  if (c.accessPolicy === 'invitation' && !hasValidInvite) return { ok: false, code: 'invite_required' }
  if (c.accessPolicy === 'link' && !hasValidInvite) return { ok: false, code: 'link_required' }
  if (c.accessPolicy === 'invitation' && hasValidInvite) {
    return { ok: true, status: 'active', expiresAt: membershipExpiry(c, now) }
  }
  return { ok: true, status: 'pending', expiresAt: null, needsApproval: true }
}

export function evaluatePublish({ config, role, kind = 'text', scheduled = false, now = new Date(), member = null } = {}) {
  const c = normalizePrivateConfig(config)
  const authz = authorityFrom({ role, member, now })
  if (!authz.ok) return authz
  if (!authz.active) return { ok: false, code: 'not_member' }
  role = authz.role
  if (!roleAllows(c, role, c.publishAuthority)) return { ok: false, code: 'publish_denied' }
  const mapped = kind === 'photo' || kind === 'image' ? 'images'
    : kind === 'reel' || kind === 'video' ? 'videos'
    : kind === 'file' || kind === 'document' ? 'documents'
    : kind === 'poll' ? 'polls'
    : kind === 'link' ? 'links'
    : kind === 'audio' ? 'audio'
    : 'text'
  if (!c.contentTypes[mapped]) return { ok: false, code: 'content_type' }
  if (scheduled && !c.scheduledPublishing) return { ok: false, code: 'schedule_disabled' }
  const needsApproval = c.approvalPolicy === 'all' || (c.approvalPolicy === 'members' && role === 'member')
  return { ok: true, needsApproval, kind: mapped }
}

export function evaluateInteract({ config, role, action, member = null, now = new Date() } = {}) {
  const c = normalizePrivateConfig(config)
  const authz = authorityFrom({ role, member, now })
  if (!authz.ok) return authz
  if (!authz.active) return { ok: false, code: 'not_member' }
  role = authz.role
  const map = {
    comment: c.commentsEnabled ? c.commentPerms : 'disabled',
    reaction: c.reactionPerms,
    share: c.sharePerms,
    mention: c.mentionPerms,
  }
  if (action === 'report') return c.memberReporting ? { ok: true } : { ok: false, code: 'reporting_off' }
  if (action === 'block') return blockActorAllowed(c, role)
  if (action === 'moderate') {
    return roleAllows(c, role, c.moderationAuthority) ? { ok: true } : { ok: false, code: 'moderate_denied' }
  }
  const scope = map[action]
  if (!scope) return { ok: false, code: 'unknown_action' }
  if (!roleAllows(c, role, scope)) return { ok: false, code: `${action}_denied` }
  return { ok: true }
}

function moderationScope(config) {
  const value = normalizePrivateConfig(config).moderationAuthority
  if (value === 'owner_admins') return 'owner_admins'
  if (value === 'owner_admins_mods') return 'owner_admins_mods'
  return 'owner_only'
}

/** Actor-side block permission. Target checks are in evaluateBlock. */
export function blockActorAllowed(config, role) {
  const c = normalizePrivateConfig(config)
  if (!role) return { ok: false, code: 'not_member' }
  if (role === 'member') {
    return c.memberBlocking ? { ok: true } : { ok: false, code: 'blocking_off' }
  }
  return roleAllows(c, role, moderationScope(c)) ? { ok: true } : { ok: false, code: 'block_denied' }
}

/**
 * Channel block. memberBlocking governs members. moderationAuthority governs staff.
 * Nobody can block themselves or the Owner. A member cannot block staff.
 */
export function evaluateBlock({ config, actorRole = null, targetRole = null, sameChannel = false, self = false } = {}) {
  if (!actorRole) return { ok: false, code: 'not_member' }
  if (self) return { ok: false, code: 'self_block' }
  if (!sameChannel || !targetRole) return { ok: false, code: 'not_in_channel' }
  if (targetRole === 'owner') return { ok: false, code: 'owner_protected' }
  if (rank(targetRole) > rank(actorRole)) return { ok: false, code: 'rank_denied' }
  if (actorRole === 'member') {
    const allowed = blockActorAllowed(config, actorRole)
    if (!allowed.ok) return allowed
    if (targetRole !== 'member') return { ok: false, code: 'rank_denied' }
    return { ok: true }
  }
  if (rank(targetRole) >= rank(actorRole)) return { ok: false, code: 'rank_denied' }
  return blockActorAllowed(config, actorRole)
}

export function filterText(config, text) {
  const c = normalizePrivateConfig(config)
  if (!c.contentFiltering) return { ok: true, decision: 'ALLOW' }
  const safety = evaluateSensitiveContent({ text: text || '', kind: 'text' })
  if (safety.decision === 'BLOCKED' || safety.decision === 'QUARANTINED') {
    return { ok: false, code: 'content_blocked', decision: safety.decision }
  }
  return { ok: true, decision: safety.decision }
}

export function directoryVisible(config) {
  const c = normalizePrivateConfig(config)
  return c.privacyMode === 'discoverable' && c.directoryEnabled === true
}

export function kindFromPost(kind) {
  return kind || 'text'
}

export function contentTypeOf(kind) {
  if (kind === 'photo' || kind === 'image') return 'images'
  if (kind === 'reel' || kind === 'video') return 'videos'
  if (kind === 'file' || kind === 'document') return 'documents'
  if (kind === 'poll') return 'polls'
  if (kind === 'link') return 'links'
  if (kind === 'audio') return 'audio'
  return 'text'
}

/** Private Channel posts are never public or followers-only. Owner cannot override this. */
export function evaluatePostVisibility(config, visibility) {
  const c = normalizePrivateConfig(config)
  if (!c) return { ok: false, code: 'uncertain' }
  if (visibility && visibility !== 'private') return { ok: false, code: 'visibility_denied' }
  return { ok: true, visibility: 'private' }
}

export function evaluateManage({ config, role, action, isAuthor = false, member = null, now = new Date() } = {}) {
  const c = normalizePrivateConfig(config)
  const authz = authorityFrom({ role, member, now })
  if (!authz.ok) return authz
  if (!authz.active) return { ok: false, code: 'not_member' }
  role = authz.role
  if (action === 'pin' || action === 'unpin') {
    return roleAllows(c, role, c.pinPolicy) ? { ok: true } : { ok: false, code: 'pin_denied' }
  }
  if (action === 'edit') {
    if (c.editPolicy === 'author') return isAuthor ? { ok: true } : { ok: false, code: 'edit_denied' }
    if (c.editPolicy === 'author_owner_admins') {
      return isAuthor || roleAllows(c, role, 'owner_admins') ? { ok: true } : { ok: false, code: 'edit_denied' }
    }
    return roleAllows(c, role, 'owner_admins') ? { ok: true } : { ok: false, code: 'edit_denied' }
  }
  if (action === 'delete' || action === 'remove') {
    if (c.deletePolicy === 'author_owner_admins' && isAuthor) return { ok: true }
    const scope = c.deletePolicy === 'owner_only' ? 'owner_only' : 'owner_admins'
    return roleAllows(c, role, scope) ? { ok: true } : { ok: false, code: 'delete_denied' }
  }
  return { ok: false, code: 'unknown_action' }
}

/** Ratiba huhifadhiwa. Hakuna worker, kwa hiyo haichapishwi yenyewe. */
export function scheduleSupport(config) {
  const c = normalizePrivateConfig(config)
  if (!c.scheduledPublishing) return { ok: false, code: 'schedule_disabled', worker: false }
  return { ok: true, worker: false, note: 'Hakuna worker. Chapisho lililoratibiwa halichapishwi kiotomatiki.' }
}

export function authorizePrivateAction({
  sessionUserId,
  claimedUserId,
  membership = null,
  spaceId = null,
  config = null,
  action,
  claimedRole = null,
  kind = 'text',
  scheduled = false,
  isAuthor = false,
  now = new Date(),
} = {}) {
  const bound = bindActor(sessionUserId, claimedUserId)
  if (!bound.ok) return bound
  if (membership?.spaceId && spaceId && membership.spaceId !== spaceId) {
    return { ok: false, code: 'cross_channel' }
  }
  const classified = classifyMembership(membership, now)
  if (claimedRole && normalizeRole(claimedRole) !== classified.role) {
    return { ok: false, code: 'forged_role' }
  }
  if (classified.actorClass === 'uncertain') return { ok: false, code: 'uncertain' }
  const member = classified.member
  const role = classified.role
  if (action === 'read') {
    return classified.active ? { ok: true, role, actorClass: classified.actorClass } : { ok: false, code: 'unavailable' }
  }
  if (action === 'publish') {
    return evaluatePublish({ config, role, member, kind, scheduled, now })
  }
  if (['comment', 'reaction', 'share', 'mention', 'report', 'block', 'moderate'].includes(action)) {
    return evaluateInteract({ config, role, action, member, now })
  }
  if (['pin', 'unpin', 'edit', 'delete', 'remove'].includes(action)) {
    return evaluateManage({ config, role, action: action === 'remove' ? 'delete' : action, isAuthor, member, now })
  }
  if (action === 'settings') {
    if (!classified.active) return { ok: false, code: 'not_member' }
    if (role === 'owner' || explicitPermission(config, role, 'rules')) return { ok: true, role }
    return { ok: false, code: 'rules_denied' }
  }
  if (action === 'approve') {
    if (!classified.active || !canApprove(config, role)) return { ok: false, code: 'approve_denied' }
    return { ok: true, role }
  }
  if (action === 'invite') {
    if (!classified.active || !canInvite(config, role)) return { ok: false, code: 'invite_denied' }
    return { ok: true, role }
  }
  if (action === 'remove_member' || action === 'change_role') {
    if (!classified.active || role !== 'owner') {
      if (action === 'remove_member' && classified.active && explicitPermission(config, role, 'remove')) {
        return { ok: true, role }
      }
      return { ok: false, code: action === 'change_role' ? 'role_denied' : 'remove_denied' }
    }
    return { ok: true, role }
  }
  return { ok: false, code: 'unknown_action' }
}
