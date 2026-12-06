// ══════════════════════════════════════════════════════════════
// PASIHAI — PRIVATE CHANNEL · OPTIONS ZA PAGES 2–6
//
//   Chanzo KIMOA cha: orodha za chaguo · defaults · validators ·
//   effective-value helpers · quick-setup overrides.
//   Pages zote zinatahmini kutoka hapa — hakuna duplicate lists.
//
// KANUNI:
//   · Hakuna data iliyobuniwa: hii ni configuration ya UI pekee.
//   · Backend limits zinathibitishwa (k.m. temporary membership
//     haionyeshwi kama chaguo kinachotumika — hazijaandaliwa).
//   · "More restrictive wins": effective helpers zinatumia page
//     zilizotangulia (P2→P3→P4→P5→P6).
// ══════════════════════════════════════════════════════════════

/* ── Page2 · Privacy & Access ─────────────────────────────── */
export const PC_PRIVACY_MODES = [
  {
    id: 'hidden',
    label: 'Hidden Private Channel',
    hint: 'Does not appear in public search, directories or recommendations. Access via authorized invitation or private link only.',
  },
  {
    id: 'discoverable',
    label: 'Discoverable Private Channel',
    hint: 'May appear in the private channel directory. Identity only — posts, comments, media and member lists stay hidden from non-members.',
  },
]

export const PC_ACCESS_POLICIES = [
  {
    id: 'request',
    label: 'Request to Join — Approval Required',
    hint: 'Prospective members submit a request; only the owner/admins approve. Pending users get no member permissions.',
  },
  {
    id: 'invitation',
    label: 'Invitation Only',
    hint: 'Membership is granted through validated invitations only — expired, revoked or invalid invitations are rejected.',
  },
  {
    id: 'link',
    label: 'Private Invitation Link',
    hint: 'A valid invitation link starts the membership process. Every token is validated server-side — opening a link never grants membership automatically.',
  },
]

export const PC_INVITE_PERMISSIONS = [
  { id: 'owner_admins', label: 'Owner and admins only', hint: 'Recommended.' },
  { id: 'all_members', label: 'All approved members', hint: 'Any active member may invite.' },
  { id: 'disabled', label: 'Invitations disabled', hint: 'No one can invite or create links.' },
]

export const PC_LINK_EXPIRY = [
  { id: 'never', label: 'Never expires' },
  { id: '24h', label: '24 hours' },
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
]

/* ── Page3 · Membership Configuration ─────────────────────── */
export const PC_APPROVAL_AUTHORITY = [
  { id: 'owner', label: 'Owner only', hint: 'Admins and moderators cannot approve unless separately authorized.' },
  { id: 'owner_admins', label: 'Owner and selected admins', hint: 'Admins need the membership-management permission.' },
  { id: 'owner_admins_mods', label: 'Owner, admins and moderators', hint: 'Moderators receive only explicitly granted permissions.' },
]

export const PC_MEMBER_INVITE_PERMS = [
  { id: 'owner_only', label: 'Owner only' },
  { id: 'owner_admins', label: 'Owner and authorized admins' },
  { id: 'all_members', label: 'All approved members' },
]

export const PC_MEMBER_DIR_VISIBILITY = [
  { id: 'all', label: 'All approved members', hint: 'Every active member can view the channel member directory.' },
  { id: 'owner_admins', label: 'Owner and authorized admins only', hint: 'Ordinary members cannot browse the directory.' },
  { id: 'hidden', label: 'Hidden', hint: 'No member directory is displayed.' },
]

export const PC_MEMBER_PROFILE_VISIBILITY = [
  { id: 'all', label: 'All approved members can view member profiles' },
  { id: 'owner_admins', label: 'Owner and authorized admins only' },
  { id: 'basic', label: 'Basic identity only (display name and profile image)' },
]

export const PC_CAPACITY_OPTIONS = [
  { id: 'none', label: 'No limit' },
  { id: '100', label: 'Maximum 100 members' },
  { id: '500', label: 'Maximum 500 members' },
  { id: '1000', label: 'Maximum 1,000 members' },
  { id: 'custom', label: 'Custom limit' },
]

export const PC_DEFAULT_APP_QUESTION =
  'Introduce yourself briefly and explain why you want to join this community.'

export const PC_DEFAULT_WELCOME_SW =
  'Karibu kwenye jumuiya yetu ya PasiHai! Tunafurahi kuwa nawe. Tafadhali heshimu wanachama wengine na fuata kanuni za channel yetu.'

/* ── Page4 · Owner & Admin Team ───────────────────────────── */
export const PC_TEAM_STRUCTURES = [
  { id: 'owner_only', label: 'Owner Only', hint: 'The owner is the only management authority.' },
  { id: 'owner_admins', label: 'Owner + Admins', hint: 'Admins help manage the channel under the owner.' },
  { id: 'owner_admins_mods', label: 'Owner + Admins + Moderators', hint: 'Moderators handle limited moderation tasks only.' },
]

/* Admin permissions — kila moja huchekwa PEKEE (hakuna kubadilisha nyingine) */
export const PC_ADMIN_PERMISSIONS = [
  { id: 'publish', label: 'Publish posts', def: 'owner_admins' },
  { id: 'manage', label: 'Manage members', def: 'owner_admins' },
  { id: 'rules', label: 'Change channel rules', def: 'owner_admins' },
  { id: 'approve', label: 'Approve join requests', def: 'owner_only' },
  { id: 'remove', label: 'Remove members', def: 'owner_only' },
  { id: 'invite', label: 'Invite members', def: 'owner_admins' },
  { id: 'analytics', label: 'View channel analytics', def: 'owner_admins' },
]

export const PC_ADMIN_PERM_CHOICES = [
  { id: 'owner_only', label: 'Owner only' },
  { id: 'owner_admins', label: 'Owner + Admins' },
]

/* ── Page5 · Publishing ───────────────────────────────────── */
export const PC_PUBLISH_AUTHORITY = [
  { id: 'owner_only', label: 'Owner only' },
  { id: 'owner_admins', label: 'Owner and Admins', hint: 'Default.' },
  { id: 'owner_admins_mods', label: 'Owner, Admins and Moderators' },
  { id: 'all_members', label: 'All approved members' },
]

export const PC_APPROVAL_POLICY = [
  { id: 'none', label: 'No approval', hint: 'Authorized posts become visible immediately. Default.' },
  { id: 'members', label: 'Member posts require approval', hint: 'Ordinary member posts enter the pending queue; owner/admin posts follow the publishing policy.' },
  { id: 'all', label: 'All posts require approval', hint: 'Every new post stays invisible to ordinary members until approved.' },
]

export const PC_CONTENT_TYPES = [
  { id: 'text', label: 'Text posts', def: true },
  { id: 'images', label: 'Images', def: true },
  { id: 'videos', label: 'Videos', def: true },
  { id: 'audio', label: 'Audio / Voice', def: true },
  { id: 'documents', label: 'Documents', def: true },
  { id: 'links', label: 'External links', def: true },
  { id: 'polls', label: 'Polls', def: false },
]

export const PC_PIN_POLICY = [
  { id: 'owner_only', label: 'Owner only' },
  { id: 'owner_admins', label: 'Owner and Admins', hint: 'Default.' },
]

export const PC_EDIT_POLICY = [
  { id: 'author', label: 'Author only', hint: 'Default.' },
  { id: 'owner_admins', label: 'Owner and Admins' },
  { id: 'author_owner_admins', label: 'Author, Owner and Admins' },
]

export const PC_DELETE_POLICY = [
  { id: 'owner_only', label: 'Owner only' },
  { id: 'owner_admins', label: 'Owner and Admins', hint: 'Default.' },
  { id: 'author_owner_admins', label: 'Author, Owner and Admins' },
]

/* ── Page6 · Engagement & Safety ──────────────────────────── */
export const PC_MEMBER_PERMS = [
  { id: 'all', label: 'All approved members', hint: 'Default.' },
  { id: 'mods', label: 'Owner, Admins and Moderators' },
  { id: 'owner_admins', label: 'Owner and Admins only' },
  { id: 'disabled', label: 'Disable', hint: 'New actions are rejected server-side.' },
]

export const PC_MODERATION_AUTHORITY = [
  { id: 'owner', label: 'Owner only' },
  { id: 'owner_admins', label: 'Owner and Admins' },
  { id: 'owner_admins_mods', label: 'Owner, Admins and Moderators', hint: 'Default — moderation actions only, no Admin privileges.' },
]

/* ── Defaults (Page-briefs) ───────────────────────────────── */
export function pcDefaults() {
  const permissions = {}
  for (const p of PC_ADMIN_PERMISSIONS) permissions[p.id] = p.def
  const contentTypes = {}
  for (const c of PC_CONTENT_TYPES) contentTypes[c.id] = c.def
  return {
    // Page2
    privacyMode: 'hidden',
    accessPolicy: 'request',
    whoCanInvite: 'owner_admins',
    directoryEnabled: false,
    inviteLinksEnabled: false,
    inviteLinkExpiry: 'never',
    // Page3
    approvalAuthority: 'owner',
    appQuestionsEnabled: false,
    appQuestion: PC_DEFAULT_APP_QUESTION,
    capacity: 'none',
    capacityCustom: 250,
    memberInvitePerms: 'owner_admins',
    memberDirVisibility: 'all',
    memberProfileVisibility: 'all',
    welcomeEnabled: true,
    welcomeText: PC_DEFAULT_WELCOME_SW,
    membershipDuration: 'ongoing', // temporary: backend haitekelezi expiry — si chaguo
    // Page4
    teamStructure: 'owner_admins',
    adminTeamEnabled: true,
    adminIds: [],
    modTeamEnabled: false,
    modIds: [],
    permissions,
    ownerFinalControl: true, // lazima — hauzuiiwi
    // Page5
    publishAuthority: 'owner_only',
    approvalPolicy: 'none',
    contentTypes,
    scheduledPublishing: true,
    pinPolicy: 'owner_admins',
    editPolicy: 'author',
    deletePolicy: 'owner_admins',
    commentsEnabled: true,
    // Page6
    commentPerms: 'all',
    reactionPerms: 'all',
    sharePerms: 'all',
    moderationAuthority: 'owner_admins_mods',
    contentFiltering: true,
    memberReporting: true,
    memberBlocking: true,
    mentionPerms: 'all',
  }
}

/* Quick Setup overrides — mara MOJA kwa mwanzo wa quick flow.
   (Si default za Page-briefs; ni "recommended defaults" za QuickSetup.) */
export function applyQuickDefaults(draft) {
  const contentTypes = { ...draft.contentTypes }
  contentTypes.text = true
  contentTypes.images = true
  contentTypes.videos = false
  contentTypes.audio = false
  contentTypes.documents = false
  contentTypes.links = false
  contentTypes.polls = false
  return {
    ...draft,
    quickDefaultsApplied: true,
    privacyMode: 'hidden',
    accessPolicy: 'request',
    approvalAuthority: 'owner',
    directoryEnabled: false,
    inviteLinksEnabled: false,
    teamStructure: 'owner_only',
    adminTeamEnabled: false,
    modTeamEnabled: false,
    adminIds: [],
    modIds: [],
    publishAuthority: 'owner_only',
    approvalPolicy: 'none',
    contentTypes,
    appQuestionsEnabled: false,
    capacity: 'none',
    membershipDuration: 'ongoing',
    memberReporting: true,
    memberBlocking: true,
  }
}

/* ── Effective helpers (restrictive wins) ─────────────────── */
export function effectiveCommentPerms(draft) {
  if (!draft.commentsEnabled) return 'disabled'
  return draft.commentPerms
}

export function effectiveDirectory(draft) {
  return draft.privacyMode === 'discoverable' && draft.directoryEnabled
}

export function effectiveWhoCanInvite(draft) {
  if (draft.whoCanInvite === 'disabled') return 'disabled'
  return draft.whoCanInvite
}

export function adminsActive(draft) {
  return draft.teamStructure !== 'owner_only' && draft.adminTeamEnabled
}

export function modsActive(draft) {
  return draft.teamStructure === 'owner_admins_mods' && draft.modTeamEnabled
}

/* ── Validators (Continue gating + Page7) ─────────────────── */
function bad(reason) {
  return { ok: false, reason }
}

export function validatePage2(d) {
  if (!PC_PRIVACY_MODES.some((o) => o.id === d.privacyMode)) return bad('privacyMode')
  if (!PC_ACCESS_POLICIES.some((o) => o.id === d.accessPolicy)) return bad('accessPolicy')
  if (!PC_INVITE_PERMISSIONS.some((o) => o.id === d.whoCanInvite)) return bad('whoCanInvite')
  if (d.directoryEnabled && d.privacyMode !== 'discoverable') return bad('directoryHidden')
  if (d.inviteLinksEnabled && !PC_LINK_EXPIRY.some((o) => o.id === d.inviteLinkExpiry)) {
    return bad('inviteLinkExpiry')
  }
  return { ok: true }
}

export function validatePage3(d) {
  if (!PC_APPROVAL_AUTHORITY.some((o) => o.id === d.approvalAuthority)) return bad('approvalAuthority')
  if (d.appQuestionsEnabled) {
    const q = String(d.appQuestion || '').trim()
    if (q.length < 10 || q.length > 300) return bad('appQuestion')
  }
  if (!PC_CAPACITY_OPTIONS.some((o) => o.id === d.capacity)) return bad('capacity')
  if (d.capacity === 'custom') {
    const n = Number(d.capacityCustom)
    if (!Number.isInteger(n) || n < 1 || n > 100000) return bad('capacityCustom')
  }
  if (!PC_MEMBER_INVITE_PERMS.some((o) => o.id === d.memberInvitePerms)) return bad('memberInvitePerms')
  if (!PC_MEMBER_DIR_VISIBILITY.some((o) => o.id === d.memberDirVisibility)) return bad('memberDirVisibility')
  if (!PC_MEMBER_PROFILE_VISIBILITY.some((o) => o.id === d.memberProfileVisibility)) {
    return bad('memberProfileVisibility')
  }
  if (d.membershipDuration !== 'ongoing') return bad('membershipDuration') // temporary haijaandaliwa
  if (d.welcomeEnabled) {
    const w = String(d.welcomeText || '').trim()
    if (w.length < 10 || w.length > 500) return bad('welcomeText')
  }
  return { ok: true }
}

export function validatePage4(d) {
  if (!PC_TEAM_STRUCTURES.some((o) => o.id === d.teamStructure)) return bad('teamStructure')
  if (adminsActive(d) && (!Array.isArray(d.adminIds) || d.adminIds.length === 0)) return bad('adminsRequired')
  if (modsActive(d) && (!Array.isArray(d.modIds) || d.modIds.length === 0)) return bad('modsRequired')
  if (d.teamStructure === 'owner_only') return { ok: true } // permissions haziwezi kuwa active
  if (!adminsActive(d)) return { ok: true } // admins disabled → hakuna permission inayohitajika
  for (const p of PC_ADMIN_PERMISSIONS) {
    const v = d.permissions?.[p.id]
    if (v !== 'owner_only' && v !== 'owner_admins') return bad(`perm:${p.id}`)
  }
  if (d.ownerFinalControl !== true) return bad('ownerFinalControl')
  return { ok: true }
}

export function validatePage5(d) {
  if (!PC_PUBLISH_AUTHORITY.some((o) => o.id === d.publishAuthority)) return bad('publishAuthority')
  if (!PC_APPROVAL_POLICY.some((o) => o.id === d.approvalPolicy)) return bad('approvalPolicy')
  if (!PC_PIN_POLICY.some((o) => o.id === d.pinPolicy)) return bad('pinPolicy')
  if (!PC_EDIT_POLICY.some((o) => o.id === d.editPolicy)) return bad('editPolicy')
  if (!PC_DELETE_POLICY.some((o) => o.id === d.deletePolicy)) return bad('deletePolicy')
  const anyType = PC_CONTENT_TYPES.some((c) => d.contentTypes?.[c.id])
  if (!anyType) return bad('contentTypes')
  return { ok: true }
}

export function validatePage6(d) {
  if (!PC_MEMBER_PERMS.some((o) => o.id === d.reactionPerms)) return bad('reactionPerms')
  if (!PC_MEMBER_PERMS.some((o) => o.id === d.sharePerms)) return bad('sharePerms')
  if (!PC_MEMBER_PERMS.some((o) => o.id === d.commentPerms)) return bad('commentPerms')
  if (!PC_MODERATION_AUTHORITY.some((o) => o.id === d.moderationAuthority)) return bad('moderationAuthority')
  if (!PC_MEMBER_PERMS.some((o) => o.id === d.mentionPerms)) return bad('mentionPerms')
  if (d.welcomeEnabled) {
    const w = String(d.welcomeText || '').trim()
    if (w.length < 10 || w.length > 500) return bad('welcomeText')
  }
  return { ok: true }
}

/* Page7: kurasa zote → { sectionId: { status, message? } } */
export function validateFullDraft(draft, page1Result) {
  const sections = {}
  const p1 = page1Result ?? { ok: false, errors: {} }
  sections.identity = p1.ok
    ? { status: 'ready' }
    : {
        status: 'incomplete',
        message: Object.values(p1.errors)[0] || 'Complete the required identity fields.',
      }

  const p2 = validatePage2(draft)
  sections.privacy = p2.ok
    ? { status: 'ready' }
    : { status: 'incomplete', message: `Privacy setting invalid: ${p2.reason}.` }

  const p3 = validatePage3(draft)
  sections.membership = p3.ok
    ? { status: 'ready' }
    : { status: 'incomplete', message: `Membership setting invalid: ${p3.reason}.` }

  const p4 = validatePage4(draft)
  if (!p4.ok) {
    sections.team =
      p4.reason === 'adminsRequired'
        ? { status: 'incomplete', message: 'Add at least one admin or disable the admin team.' }
        : p4.reason === 'modsRequired'
          ? { status: 'incomplete', message: 'Add at least one moderator or disable the moderator team.' }
          : { status: 'incomplete', message: `Team setting invalid: ${p4.reason}.` }
  } else {
    sections.team = { status: 'ready' }
  }

  const p5 = validatePage5(draft)
  sections.publishing = p5.ok
    ? { status: 'ready' }
    : {
        status: p5.reason === 'contentTypes' ? 'conflict' : 'incomplete',
        message:
          p5.reason === 'contentTypes'
            ? 'Enable at least one content type so members can publish.'
            : `Publishing setting invalid: ${p5.reason}.`,
      }

  const p6 = validatePage6(draft)
  if (!p6.ok) {
    sections.engagement = { status: 'incomplete', message: `Engagement setting invalid: ${p6.reason}.` }
  } else if (!draft.commentsEnabled && draft.commentPerms !== 'disabled') {
    sections.engagement = {
      status: 'conflict',
      message:
        'Comments are disabled on Page 5 — your Page 6 comment permission has no effect until comments are re-enabled.',
    }
  } else {
    sections.engagement = { status: 'ready' }
  }

  return sections
}
