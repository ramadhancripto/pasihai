// ══════════════════════════════════════════════════════════════
// PASIHAI — Group Governance engine (Modules 1–18 + 19)
//
// Engine MOJA. Haibadilishi jedwali la roles (034): owner > admin >
// moderator > member. Admin Lead si role. Ruhusa mpya zinaishi
// kwenye stage_config.governance na zinapimwa hapa.
//
// Utangulizi (thabiti):
//   1. si mwanachama hai → ROLE_INACTIVE
//   2. kitendo kinacholindwa → Owner pekee (haipewi kamwe)
//   3. zuio dhahiri → RESTRICTED
//   4. muda umeisha → TEMPORARILY_EXPIRED
//   5. inahitaji idhini na hakuna idhini hai → APPROVAL_REQUIRED
//   6. grant ya kitendo (allow) → ALLOWED
//   7. grant ya sehemu (si kitendo kilicholindwa) → ALLOWED
//   8. role ya Owner → ALLOWED
//   9. kitendo cha zamani (8 keys) kupitia groupCan → ALLOWED/DENIED
//  10. DENIED
// ══════════════════════════════════════════════════════════════

import { groupCan } from './groupPermissions.js'

export const GOV_DECISIONS = [
  'ALLOWED',
  'DENIED',
  'APPROVAL_REQUIRED',
  'TEMPORARILY_EXPIRED',
  'ROLE_INACTIVE',
  'RESTRICTED',
  'POLICY_RESTRICTED',
]

/** Hayapeaniki kwa Admin hata kwa section nzima. */
export const PROTECTED_ACTIONS = [
  'group.ownership.transfer',
  'group.ownership.replace',
  'group.adminlead.appoint',
  'group.emergency.grant',
  'group.audit.delete',
  'group.governance.engine',
  'sensitive_content.override_platform',
]

export const GOVERNANCE_SECTIONS = [
  { id: 'ownership', label: 'Ownership', hint: 'Umiliki na mamlaka ya mwisho.', actions: ['group.ownership.view', 'group.ownership.transfer'] },
  { id: 'admins', label: 'Admins', hint: 'Kuteua na kuondoa Admin.', actions: ['group.admins.view', 'group.admins.appoint', 'group.admins.remove', 'group.admins.suspend'] },
  { id: 'moderators', label: 'Moderators', hint: 'Mamlaka ya usimamizi, si Admin.', actions: ['group.moderators.view', 'group.moderators.manage'] },
  { id: 'roles', label: 'Roles & Permissions', hint: 'Katalogi na templates.', actions: ['group.governance.permissions.manage'] },
  { id: 'delegation', label: 'Delegated Controls', hint: 'Sehemu na vitendo kwa Admin.', actions: ['group.governance.delegate'] },
  { id: 'content', label: 'Content Authority', hint: 'Nani anatumia aina gani ya maudhui.', actions: ['group.media.policy.manage', 'group.chat.images.manage', 'group.chat.video.manage', 'group.chat.files.manage', 'group.chat.links.manage'] },
  { id: 'membership', label: 'Membership', hint: 'Maombi, mialiko, kuondoa.', actions: ['group.members.view', 'group.members.invite', 'group.members.approve', 'group.members.remove', 'group.members.restrict'] },
  { id: 'restrictions', label: 'Restrictions', hint: 'Zuio la kiutawala.', actions: ['group.restrictions.manage'] },
  { id: 'approvals', label: 'Approvals', hint: 'Vitendo nyeti vinahitaji idhini.', actions: ['group.approvals.review', 'group.approvals.request'] },
  { id: 'audit', label: 'Audit', hint: 'Kumbukumbu haiwezi kufutwa na Admin.', actions: ['group.audit.view'] },
  { id: 'temporary', label: 'Temporary Access', hint: 'Mamlaka ya muda.', actions: ['group.temporary.manage'] },
  { id: 'policies', label: 'Policies', hint: 'Sera za utawala.', actions: ['group.governance.policies'] },
  { id: 'coordination', label: 'Multi-Admin', hint: 'Admin Lead anaratibu, hana mamlaka zaidi.', actions: ['group.coordination.view', 'group.adminlead.appoint'] },
  { id: 'changes', label: 'Change Protection', hint: 'Toleo na hakiki kabla ya kuhifadhi.', actions: ['group.governance.versions'] },
  { id: 'disputes', label: 'Disputes', hint: 'Kesi za siri za utawala.', actions: ['group.disputes.open', 'group.disputes.review'] },
  { id: 'emergency', label: 'Emergency', hint: 'Ufikiaji wa dharura haumhamishi umiliki.', actions: ['group.emergency.open', 'group.emergency.grant'] },
  { id: 'performance', label: 'Accountability', hint: 'Shughuli, si alama za kubuni.', actions: ['group.performance.view'] },
  { id: 'transparency', label: 'Transparency', hint: 'Wanachama wanaona uongozi, si kumbukumbu ya siri.', actions: ['group.transparency.view'] },
  { id: 'sensitive', label: 'Sensitive Content', hint: 'Uainishaji na ufikiaji, si engine ya pili ya Chat.', actions: ['sensitive_content.manage_policy', 'sensitive_content.review', 'sensitive_content.view_restricted'] },
]

export const ACTION_CATALOGUE = Object.fromEntries(
  GOVERNANCE_SECTIONS.flatMap((s) =>
    s.actions.map((id) => [
      id,
      {
        id,
        section: s.id,
        label: id.split('.').slice(-2).join(' · '),
        protected: PROTECTED_ACTIONS.includes(id),
        risk: PROTECTED_ACTIONS.includes(id) ? 'protected' : s.id === 'sensitive' ? 'high' : 'normal',
        temporary: !PROTECTED_ACTIONS.includes(id),
      },
    ]),
  ),
)

/** Sehemu → vitendo vinavyoweza kupewa (si vilivyolindwa). */
export function sectionActions(sectionId) {
  const sec = GOVERNANCE_SECTIONS.find((s) => s.id === sectionId)
  if (!sec) return []
  return sec.actions.filter((id) => !PROTECTED_ACTIONS.includes(id))
}

export const ADMIN_TEMPLATES = {
  recommended: {
    label: 'Recommended Admin',
    sections: ['membership', 'moderators'],
    actions: [],
  },
  limited: {
    label: 'Limited Admin',
    sections: [],
    actions: ['group.members.view', 'group.members.invite'],
  },
  chat: {
    label: 'Chat Admin',
    sections: [],
    actions: ['group.chat.images.manage', 'group.chat.links.manage', 'group.media.policy.manage'],
  },
  membership: {
    label: 'Membership Admin',
    sections: ['membership'],
    actions: [],
  },
  moderation: {
    label: 'Moderation Admin',
    sections: ['moderators'],
    actions: ['sensitive_content.review'],
  },
  custom: { label: 'Custom', sections: [], actions: [] },
}

const LEGACY = {
  'group.members.invite': 'add_member',
  'group.members.manage': 'manage_members',
  'group.members.remove': 'manage_members',
  'group.members.restrict': 'restrict_members',
  'group.members.approve': 'manage_members',
  'group.info.update': 'edit_info',
  'group.privacy.manage': 'edit_settings',
  'group.chat.settings.manage': 'edit_settings',
  'group.media.policy.manage': 'edit_settings',
  'group.moderation.manage': 'moderate_messages',
  'group.admins.appoint': 'manage_roles',
  'group.admins.remove': 'manage_roles',
  'group.moderators.manage': 'manage_roles',
}

export function defaultGovernance() {
  return {
    version: 1,
    adminLead: null,
    grants: {},
    policies: {
      ownershipProtected: true,
      separationOfDuties: true,
      memberTransparency: 'leadership',
      requireScanForMedia: false,
    },
    approvals: [],
    audit: [],
    versions: [],
    disputes: [],
    emergency: { active: null, history: [] },
    content: {},
    sensitive: {
      blockProhibited: true,
      requestsEnabled: false,
    },
  }
}

export function normalizeGovernance(raw) {
  const base = defaultGovernance()
  if (!raw || typeof raw !== 'object') return base
  return {
    ...base,
    ...raw,
    policies: { ...base.policies, ...(raw.policies || {}), ownershipProtected: true, blockOverride: false },
    grants: raw.grants && typeof raw.grants === 'object' ? raw.grants : {},
    approvals: Array.isArray(raw.approvals) ? raw.approvals : [],
    audit: Array.isArray(raw.audit) ? raw.audit.slice(-80) : [],
    versions: Array.isArray(raw.versions) ? raw.versions.slice(-20) : [],
    disputes: Array.isArray(raw.disputes) ? raw.disputes : [],
    emergency: { active: raw.emergency?.active || null, history: raw.emergency?.history || [] },
    content: raw.content && typeof raw.content === 'object' ? raw.content : {},
    sensitive: { ...base.sensitive, ...(raw.sensitive || {}), blockProhibited: true },
  }
}

function grantOf(gov, userId) {
  return gov?.grants?.[userId] || null
}

function grantExpired(grant, now) {
  if (!grant?.expiresAt) return false
  const t = Date.parse(grant.expiresAt)
  return Number.isFinite(t) && t <= now.getTime()
}

export function heldActions(gov, userId) {
  const grant = grantOf(gov, userId)
  if (!grant || grant.status === 'suspended') return []
  if (grantExpired(grant, new Date())) return []
  const fromSections = (grant.sections || []).flatMap(sectionActions)
  const fromActions = Object.entries(grant.actions || {})
    .filter(([, state]) => state === 'allow' || state === 'approval')
    .map(([id]) => id)
  return [...new Set([...fromSections, ...fromActions])].filter((id) => !PROTECTED_ACTIONS.includes(id))
}

/**
 * @returns {{ decision: string, reason: string }}
 */
export function evaluateGroupPermission({
  role = null,
  status = 'active',
  userId = null,
  settings = null,
  permissions = null,
  action,
  now = new Date(),
  hasApproval = false,
} = {}) {
  if (!action) return { decision: 'DENIED', reason: 'missing_action' }
  if (status !== 'active' || !role) return { decision: 'ROLE_INACTIVE', reason: 'inactive' }

  const gov = normalizeGovernance(settings?.stageConfig?.governance)
  const protectedAction = PROTECTED_ACTIONS.includes(action)
  const grant = userId ? grantOf(gov, userId) : null

  // Protected and explicit deny beat Owner and any section bundle.
  if (protectedAction && role !== 'owner') return { decision: 'DENIED', reason: 'owner_protected' }
  if (grant?.actions?.[action] === 'deny') return { decision: 'RESTRICTED', reason: 'explicit_deny' }
  if (grant?.status === 'suspended' && role !== 'owner') return { decision: 'RESTRICTED', reason: 'suspended' }
  if (grant && grantExpired(grant, now) && role !== 'owner') return { decision: 'TEMPORARILY_EXPIRED', reason: 'expired' }
  if (role === 'owner') return { decision: 'ALLOWED', reason: 'owner' }

  const explicit = grant?.actions?.[action]
  if (explicit === 'approval' && !hasApproval) return { decision: 'APPROVAL_REQUIRED', reason: 'approval' }
  if (explicit === 'allow') return { decision: 'ALLOWED', reason: 'action_grant' }

  const covered = (grant?.sections || []).some((sid) => sectionActions(sid).includes(action))
  if (covered && explicit !== 'deny') {
    if (explicit === 'approval' && !hasApproval) return { decision: 'APPROVAL_REQUIRED', reason: 'approval' }
    return { decision: 'ALLOWED', reason: 'section_grant' }
  }

  if (action === 'group.transparency.view') return { decision: 'ALLOWED', reason: 'member_transparency' }
  if (action === 'group.approvals.request' && (role === 'admin' || role === 'moderator')) {
    return { decision: 'ALLOWED', reason: 'may_request' }
  }
  if (action === 'group.disputes.open' && role === 'admin' && heldActions(gov, userId).includes('group.disputes.open')) {
    return { decision: 'ALLOWED', reason: 'action_grant' }
  }

  const legacy = LEGACY[action]
  if (legacy) {
    const ok = groupCan({
      role,
      status,
      kind: 'group',
      settings,
      permissions,
      action: legacy,
    })
    /* manage_roles ya null-permissions haiteui Admin pekee yake.
       Appointment inahitaji grant dhahiri au Owner (tayari amerudi). */
    if (action === 'group.admins.appoint' || action === 'group.admins.remove') {
      const listed = Array.isArray(permissions) && permissions.includes('manage_roles')
      return listed
        ? { decision: 'ALLOWED', reason: 'legacy_explicit' }
        : { decision: 'DENIED', reason: 'not_delegated' }
    }
    return ok ? { decision: 'ALLOWED', reason: 'legacy' } : { decision: 'DENIED', reason: 'legacy_deny' }
  }

  if (role === 'admin' && action === 'group.audit.view') return { decision: 'DENIED', reason: 'owner_or_grant' }
  return { decision: 'DENIED', reason: 'deny_by_default' }
}

export function visibleSections({ role, userId, settings, permissions }) {
  if (role === 'owner') return GOVERNANCE_SECTIONS.map((s) => s.id)
  return GOVERNANCE_SECTIONS.filter((s) =>
    s.actions.some(
      (action) =>
        evaluateGroupPermission({ role, userId, settings, permissions, action }).decision === 'ALLOWED',
    ),
  ).map((s) => s.id)
}

/** Maudhui: sera iliyowekwa na Owner. Ikiwa haijawekwa, ruhusa ya zamani inabaki. */
export function evaluateContentPost({ role, settings, kind = 'text' }) {
  const policy = normalizeGovernance(settings?.stageConfig?.governance).content?.[kind]
  if (!policy) return { decision: 'ALLOWED', reason: 'no_content_policy' }
  const state = policy[role] || policy.member || 'allow'
  if (state === 'deny') return { decision: 'DENIED', reason: 'content_policy' }
  if (state === 'approval') return { decision: 'APPROVAL_REQUIRED', reason: 'content_policy' }
  return { decision: 'ALLOWED', reason: 'content_policy' }
}

/**
 * Uamuzi wa usalama (Module 19). Sio classifier ya AI.
 * Vitendo vilivyokataliwa na jukwaa havipitishwi na sera ya Owner.
 * Haionyeshwi maelekezo ya kujenga madhara.
 */
export function evaluateSensitiveContent({ text = '', kind = 'text', policy = {} } = {}) {
  const body = String(text || '')
  void policy.blockProhibited

  // Platform prohibitions ignore blockProhibited=false from a group policy.
  if (/BEGIN (RSA |OPENSSH )?PRIVATE KEY|password\s*[:=]\s*\S{6,}/i.test(body)) {
    return { decision: 'QUARANTINED', level: 4, category: 'privacy', reason: 'credential_pattern' }
  }
  if (/\b(kill yourself|commit suicide|kujiua sasa)\b/i.test(body)) {
    return { decision: 'BLOCKED', level: 0, category: 'self_harm', reason: 'platform_safety', support: true }
  }
  if (/verify your password at|bit\.ly\/free-?money/i.test(body)) {
    return { decision: 'BLOCKED', level: 0, category: 'spam', reason: 'platform_safety' }
  }
  if (/\b(najisikia vibaya sana|I want to die)\b/i.test(body)) {
    return { decision: 'ALLOW_WITH_WARNING', level: 2, category: 'distress', reason: 'supportive_warning', support: true }
  }
  if (kind !== 'text' && policy.requireScanForMedia && !policy.scanned) {
    return { decision: 'REVIEW_REQUIRED', level: 3, category: 'unscanned_media', reason: 'no_scanner' }
  }
  return { decision: 'ALLOW', level: 1, category: 'general', reason: 'clear' }
}

export function summarizeGrants(grant) {
  if (!grant) return { sections: [], actions: [], expired: false, suspended: false }
  return {
    sections: grant.sections || [],
    actions: Object.entries(grant.actions || {}).filter(([, v]) => v === 'allow').map(([k]) => k),
    approval: Object.entries(grant.actions || {}).filter(([, v]) => v === 'approval').map(([k]) => k),
    denied: Object.entries(grant.actions || {}).filter(([, v]) => v === 'deny').map(([k]) => k),
    expiresAt: grant.expiresAt || null,
    expired: grantExpired(grant, new Date()),
    suspended: grant.status === 'suspended',
  }
}
