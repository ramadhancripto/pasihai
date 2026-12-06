// ══════════════════════════════════════════════════════════════
// PASIHAI — UNIVERSAL GROUP CREATION: config ya hatua 1–10
//
// Chanzo KIMOJA cha thamani za hatua mpya (Stage 1–10 spec).
// Hakuna engine mpya: thamani hizi zinaingia kwenye draft ILEILE ya
// GroupWizard → chatService.createGroup → groupSettingsShape (model
// mmoja) → chat_group_settings (stage_config JSONB + safu zilizopo).
//
// MAPPING ya schema halisi (spec §9: "map to actual existing schema"):
//   groupPrivacy       → privacy ('public'|'private')      [033 CHECK]
//   groupJoiningRule   → joinMethod: open→'direct',
//                        approval→'request', invite_only→'invite' [033]
//   groupDiscoverability → discoverability column           [043]
//   Stage 5–8 config   → stage_config JSONB                 [043]
//   whoCanSend         → who_can_reply: all→'all',
//                        admins_moderators→'admins_moderators' (mpya [043]),
//                        owner_admins→'admins'
//   reactions          → who_can_react: + 'none' (mpya [043])
// ══════════════════════════════════════════════════════════════

/* ── Stage labels (progress + review) ────────────────────────── */
export const GROUP_CREATION_STAGES = [
  { id: 'identity', n: 1, title: 'Group Identity', label: 'Utambulisho' },
  { id: 'purpose', n: 2, title: 'Purpose & Category', label: 'Madhumuni' },
  { id: 'privacy', n: 3, title: 'Privacy & Access', label: 'Faragha' },
  { id: 'membership', n: 4, title: 'Membership Settings', label: 'Uanachama' },
  { id: 'roles', n: 5, title: 'Group Roles & Permissions', label: 'Roles' },
  { id: 'chat', n: 6, title: 'Group Chat Settings', label: 'Chat' },
  { id: 'safety', n: 7, title: 'Safety & Moderation', label: 'Usalama' },
  { id: 'notifications', n: 8, title: 'Notifications & Preferences', label: 'Arifa' },
  { id: 'review', n: 9, title: 'Review & Create', label: 'Kagua' },
  { id: 'success', n: 10, title: 'Success', label: 'Imekamilika' },
]

/* ── Stage 3: Discoverability ────────────────────────────────── */
export const GROUP_DISCOVERABILITY = ['discoverable', 'hidden']
export const GROUP_DISCOVERABILITY_LABELS = {
  discoverable: 'Discoverable',
  hidden: 'Hidden',
}
export const GROUP_DISCOVERABILITY_DESC = {
  discoverable:
    'Eligible people can find the Group through PasiHai discovery and search.',
  hidden:
    'The Group does not appear in public discovery or ordinary search. Access follows its invitation or joining rules.',
}
/* Safe default (spec §8): Hidden hadi mtumiajie aonyeshe vinginevyo. */
export const GROUP_DISCOVERABILITY_DEFAULT = 'hidden'

/* ── Stage 3: Joining rules → join_method halisi (033) ───────── */
export const GROUP_JOIN_RULES = ['open', 'approval', 'invite_only']
export const GROUP_JOIN_RULE_LABELS = {
  open: 'Anyone Can Join',
  approval: 'Request to Join',
  invite_only: 'Invitation Only',
}
export const GROUP_JOIN_RULE_DESC = {
  open: 'People can join without waiting for approval, subject to privacy restrictions.',
  approval: 'People submit a request that an authorized Group administrator reviews.',
  invite_only: 'People can join through an authorized invitation.',
}
/* Thamani halisi kwenye chat_group_settings.join_method (033 CHECK). */
export const JOIN_RULE_TO_METHOD = {
  open: 'direct',
  approval: 'request',
  invite_only: 'invite',
}
export const METHOD_TO_JOIN_RULE = {
  direct: 'open',
  request: 'approval',
  invite: 'invite_only',
  invite_link: 'invite_only',
}
export const GROUP_JOINING_RULE_DEFAULT = 'approval' // documenteo secure default

/* ── Stage 5: Roles + Admin permission template ──────────────── */
/* Kiunja cha majukwaa: 7-row spec UI → action keys za 034 (groupPermissions).
   Kila row = action key MOJA inayotambulika na chat_group_can(). */
export const ADMIN_PERMISSION_ROWS = [
  { key: 'manage_members', label: 'Manage members', hint: 'Approve, remove and restrict Group members.', defaultOn: true },
  { key: 'add_member', label: 'Invite members', hint: 'Add or invite new people to the Group.', defaultOn: true },
  { key: 'edit_info', label: 'Manage Group content', hint: 'Edit Group name, description and shared info.', defaultOn: true },
  { key: 'moderate_messages', label: 'Moderate discussions', hint: 'Hide or remove reported content.', defaultOn: true },
  { key: 'edit_settings', label: 'Manage Group settings', hint: 'Change privacy, membership and core settings.', defaultOn: false },
  { key: 'manage_roles', label: 'Manage roles and permissions', hint: 'Assign Admin/Moderator roles and grants.', defaultOn: false },
  { key: 'restrict_members', label: 'Manage Group Chat', hint: 'Control chat participation and restrictions.', defaultOn: true },
]
export const ADMIN_PERMISSION_DEFAULTS = Object.fromEntries(
  ADMIN_PERMISSION_ROWS.map((r) => [r.key, r.defaultOn]),
)
/* Moderator defaults (spec §6): moderation pekee — si members/invites/settings/roles. */
export const MODERATOR_PERMISSION_DEFAULTS = {
  moderate_messages: true,
  restrict_members: true,
  manage_members: false,
  add_member: false,
  edit_info: false,
  edit_settings: false,
  manage_roles: false,
}
export const ROLE_CONFIG_MODES = ['recommended', 'customize', 'skip']
export const ROLE_CONFIG_MODE_LABELS = {
  recommended: 'Recommended Permissions',
  customize: 'Customize Permissions',
  skip: 'Skip Advanced Configuration',
}
export function adminPermissionList(template = ADMIN_PERMISSION_DEFAULTS) {
  return ADMIN_PERMISSION_ROWS.filter((r) => template[r.key]).map((r) => r.key)
}
export function moderatorPermissionList(template = MODERATOR_PERMISSION_DEFAULTS) {
  return Object.entries(template)
    .filter(([, on]) => on)
    .map(([k]) => k)
}

/* ── Stage 6: Chat settings ──────────────────────────────────── */
export const CHAT_SEND_OPTIONS = ['all', 'admins_moderators', 'owner_admins']
export const CHAT_SEND_LABELS = {
  all: 'All Active Members',
  admins_moderators: 'Admins and Moderators Only',
  owner_admins: 'Owner and Authorized Admins Only',
}
export const CHAT_SEND_TO_REPLY = {
  all: 'all',
  admins_moderators: 'admins_moderators',
  owner_admins: 'admins',
}
export const CHAT_MEDIA_OPTIONS = ['all', 'images_voice', 'text']
export const CHAT_MEDIA_LABELS = {
  all: 'Supported media and files',
  images_voice: 'Images and voice messages only',
  text: 'Text messages only',
}
export const CHAT_EDIT_OPTIONS = ['author', 'admins', 'none']
export const CHAT_EDIT_LABELS = {
  author: 'Message Author Only',
  admins: 'Author and Authorized Admins',
  none: 'Editing Disabled',
}
export const CHAT_HISTORY_OPTIONS = ['all', 'since_join']
export const CHAT_HISTORY_LABELS = {
  all: 'Allow Previous Chat History',
  since_join: 'Messages From When They Join',
}
export const CHAT_NOTIF_OPTIONS = ['all', 'mentions', 'muted']
export const CHAT_NOTIF_LABELS = {
  all: 'All New Messages',
  mentions: 'Mentions and Important Activity',
  muted: 'Muted by Default',
}
export const CHAT_CONFIG_MODES = ['recommended', 'customize', 'skip']
export const CHAT_CONFIG_MODE_LABELS = {
  recommended: 'Recommended Settings',
  customize: 'Customize Chat Settings',
  skip: 'Skip Optional Settings',
}
/* Defaults (spec §11) */
export const CHAT_DEFAULTS = {
  chatEnabled: true,
  whoCanSend: 'all',
  mediaPolicy: 'all',
  repliesEnabled: true,
  reactions: 'all',
  editPolicy: 'author',
  historyPolicy: 'all', // spec: preserve existing safe policy (member-based)
  notifDefault: 'all',
  mode: 'recommended',
}

/* ── Stage 7: Safety & moderation ────────────────────────────── */
export const SAFETY_AUTHORITIES = ['all_roles', 'admins', 'owner']
export const SAFETY_AUTHORITY_LABELS = {
  all_roles: 'Owner, Authorized Admins and Moderators',
  admins: 'Owner and Authorized Admins Only',
  owner: 'Owner Only',
}
export const SAFETY_ACTIONS = [
  { key: 'hide', label: 'Hide reported content', defaultOn: true },
  { key: 'remove', label: 'Remove inappropriate content', defaultOn: true },
  { key: 'warn', label: 'Warn members', defaultOn: true },
  { key: 'restrict', label: 'Temporarily restrict participation', defaultOn: true },
  { key: 'suspend', label: 'Suspend Group membership', defaultOn: true },
  { key: 'remove_member', label: 'Remove Group members', defaultOn: true },
]
export const NEW_MEMBER_RESTRICTIONS = ['none', 'temporary']
export const NEW_MEMBER_RESTRICTION_LABELS = {
  none: 'No Additional Restrictions',
  temporary: 'Temporary New-Member Restrictions',
}
export const RULES_MODES = ['recommended', 'custom', 'later']
export const RULES_MODE_LABELS = {
  recommended: 'Recommended PasiHai Rules',
  custom: 'Custom Group Rules',
  later: 'Set Rules Later',
}
export const REVIEW_MODES = ['manual', 'assisted']
export const REVIEW_MODE_LABELS = {
  manual: 'Manual Review',
  assisted: 'Assisted Moderation',
}
export const SAFETY_DEFAULTS = {
  allowReports: true,
  allowMemberBlock: true,
  spamProtection: true,
  moderationAuthority: 'all_roles',
  actions: Object.fromEntries(SAFETY_ACTIONS.map((a) => [a.key, a.defaultOn])),
  newMemberRestrictions: 'none',
  rulesMode: 'recommended',
  customRules: '',
  reviewMode: 'manual',
  mode: 'recommended',
}

/* ── Stage 8: Notifications ──────────────────────────────────── */
export const NOTIF_NEW_MESSAGE_OPTIONS = ['all', 'mentions', 'off']
export const NOTIF_NEW_MESSAGE_LABELS = {
  all: 'All new messages',
  mentions: 'Mentions and replies only',
  off: 'Off by default',
}
export const NOTIF_NEW_MEMBER_OPTIONS = ['all', 'important', 'muted']
export const NOTIF_NEW_MEMBER_LABELS = {
  all: 'All Group Notifications',
  important: 'Important Notifications Only',
  muted: 'Muted by Default',
}
export const NOTIF_DELIVERY_OPTIONS = ['member_prefs', 'in_app']
export const NOTIF_DELIVERY_LABELS = {
  member_prefs: "Use Each Member's Existing Delivery Preferences",
  in_app: 'In-App Notifications as Default',
}
export const NOTIF_CONFIG_MODES = ['recommended', 'customize', 'skip']
export const NOTIF_CONFIG_MODE_LABELS = {
  recommended: 'Recommended Defaults',
  customize: 'Customize Notifications',
  skip: 'Skip Optional Settings',
}
export const NOTIF_DEFAULTS = {
  newMessages: 'all',
  mentions: true,
  announcements: true,
  membershipActivity: true,
  moderationSafety: true,
  newMemberDefault: 'all',
  delivery: 'member_prefs',
  quietHoursRecommend: true,
  mode: 'recommended',
}

/* ── Stage 4: Membership ─────────────────────────────────────── */
export const APPROVAL_AUTHORITIES = ['owner', 'owner_admins', 'members']
export const APPROVAL_AUTHORITY_LABELS = {
  owner: 'Owner Only',
  owner_admins: 'Owner and Admins',
  members: 'Any Active Member',
}
export const MEMBERSHIP_DEFAULTS = {
  approvalAuthority: 'owner_admins',
  joinQuestionsEnabled: false,
  joinQuestions: [],
  welcomeMessage: '',
}

/* ── Stage 1–2: identity defaults ────────────────────────────── */
export const IDENTITY_DEFAULTS = {
  name: '',
  description: '',
  purpose: '',
  goals: '',
}

/* ── Stage_config object (JSONB [043]) — muundo mmoja ────────── */
export function defaultStageConfig() {
  return {
    membership: { ...MEMBERSHIP_DEFAULTS },
    roles: {
      mode: 'recommended',
      admin: adminPermissionList(),
      moderator: moderatorPermissionList(),
    },
    chat: { ...CHAT_DEFAULTS },
    safety: { ...SAFETY_DEFAULTS, actions: { ...SAFETY_DEFAULTS.actions } },
    notifications: { ...NOTIF_DEFAULTS },
  }
}

/** Template ya Stage 5 kwa role — null = tumia groupRoleDefaults. */
export function roleTemplateGrants(stageConfig, role) {
  const roles = stageConfig?.roles
  if (!roles) return null
  if (role === 'admin' && Array.isArray(roles.admin)) return [...roles.admin]
  if (role === 'moderator' && Array.isArray(roles.moderator)) return [...roles.moderator]
  return null
}

/* ── Access Summary (Stage 3 §12 — tabia halisi, si enums) ───── */
export function accessSummary({ privacy, discoverability, joinRule }) {
  const p = privacy === 'private' ? 'Private' : 'Public'
  const d = discoverability === 'discoverable' ? 'Discoverable' : 'Hidden'
  const j = GROUP_JOIN_RULE_LABELS[joinRule] || GROUP_JOIN_RULE_LABELS.approval
  const lines = []
  if (privacy === 'private') {
    lines.push(
      discoverability === 'discoverable'
        ? 'Private Group: only approved members can see content. People may find the listing, but no private content is shown.'
        : 'Private Group: only approved members can find and access it.',
    )
  } else {
    lines.push(
      discoverability === 'discoverable'
        ? 'Public Group: visible in discovery; content follows visibility rules.'
        : 'Public Group: not listed in discovery — people need a direct way in.',
    )
  }
  if (joinRule === 'open') lines.push('Anyone eligible can join immediately.')
  else if (joinRule === 'approval') lines.push('Joins require admin approval first.')
  else lines.push('Only invited people can join.')
  if (privacy === 'private' && discoverability === 'discoverable') {
    lines.push(
      'Listing only: discovery may show the Group name and Private label. Private content, member lists and Chat are not included.',
    )
  }
  return { privacy: p, discoverability: d, joining: j, lines }
}

/* ── Cross-stage compatibility (Stage 9 §5B) ─────────────────── */
/* Kila muunganiko wa faragha ni salama kwa model hii; hapa tunakagua
   thamani zisizotambulika + masharti maalum (hakuna kubadilisha
   chaguo kimyakimya). */
export function validateCrossStage(draft = {}) {
  const errors = {}
  if (!['public', 'private'].includes(draft.privacy)) errors.privacy = 'Chagua Public au Private.'
  if (!GROUP_DISCOVERABILITY.includes(draft.discoverability)) {
    errors.discoverability = 'Chagua Discoverable au Hidden.'
  }
  if (!GROUP_JOIN_RULES.includes(draft.joinRule)) errors.joinRule = 'Chagua njia ya kujiunga.'
  const sc = draft.stageConfig || {}
  if (sc.roles?.mode === 'customize' && (!Array.isArray(sc.roles.admin) || sc.roles.admin.length === 0)) {
    errors.roles = 'Chagua angalau ruhusa moja ya Admin au tumia Recommended.'
  }
  if (sc.safety?.rulesMode === 'custom' && !String(draft.rules || '').trim()) {
    errors.customRules = 'Andika angalau kanuni moja, au chagua nyingine.'
  }
  if (sc.membership?.joinQuestionsEnabled) {
    const qs = (sc.membership.joinQuestions || []).map((q) => String(q).trim()).filter(Boolean)
    if (qs.length === 0) errors.joinQuestions = 'Ongeza swali moja au zima maswali ya kujiunga.'
  }
  return errors
}
