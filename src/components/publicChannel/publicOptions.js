// ══════════════════════════════════════════════════════════════
// PASIHAI — PUBLIC CHANNEL · OPTIONS ZA PAGES 2–6
//
//   Chanzo KIMOA cha: orodha za chaguo · defaults (brief §DEFAULT
//   CONFIGURATION) · validators · effective-value helpers.
//   Kurasa zote zinatahmini kutoka hapa — hakuna duplicate lists.
//
// KANUNI:
//   · Hakuna data iliyobuniwa hapa ni UI pekee (configuration).
//   · Category SI channel architecture — metadata tu.
//   · Skip = thamani halali iliyopendekezwa (si OFF) — hakuna
//     overwrite ya uchaguzi uliokuwepo unaporejea.
//   · Dependencies (k.m. replies ← comments) = "effective" helpers
//     — thamani zilizohifadhiwi hazifutwi.
// ══════════════════════════════════════════════════════════════

/* ── Page2 · Privacy & Access ─────────────────────────────── */
export const PUB_VIEWER_ACCESS = [
  {
    id: 'everyone',
    label: 'Everyone',
    hint: 'Anyone can open and view the channel. Viewing never requires following.',
    recommended: true,
  },
  {
    id: 'members',
    label: 'PasiHai Members',
    hint: 'Only signed-in PasiHai accounts can view. Following stays a separate action.',
  },
]

export const PUB_FOLLOW_POLICY = [
  {
    id: 'optional',
    label: 'Follow Is Optional',
    hint: 'Anyone who can view may open publications without following. Recommended.',
    recommended: true,
  },
  {
    id: 'updates',
    label: 'Follow to Receive Updates',
    hint: 'Viewing stays open — following is only required to receive updates/notifications.',
  },
]

export const PUB_GUEST_ACCESS = [
  {
    id: 'view',
    label: 'View Only',
    hint: 'Visitors without an account can view; interactions prompt sign-in. Recommended.',
    recommended: true,
  },
  {
    id: 'interact',
    label: 'View and Interact',
    hint: 'Only platform-supported guest interactions, with rate limits and abuse protection.',
  },
]

/* ── Page3 · Owner & Admin Team ───────────────────────────── */
export const PUB_OWNER_IDENTITY = [
  {
    id: 'channel',
    label: 'Channel Identity',
    hint: 'Publications show the channel name (e.g. PasiHai Football Updates). Default.',
    recommended: true,
  },
  {
    id: 'personal',
    label: 'Personal Identity',
    hint: 'Show your display name with the Owner role (e.g. Amani — Owner).',
  },
  {
    id: 'hidden',
    label: 'Hidden Identity',
    hint: 'Hide your personal identity on member-facing publications. Ownership stays on the backend.',
  },
]

export const PUB_ADMIN_SETUP = [
  {
    id: 'later',
    label: 'Add Admins Later',
    hint: 'Recommended — finish creation now; manage admins from the channel workspace.',
    recommended: true,
  },
  {
    id: 'now',
    label: 'Add Admins Now',
    hint: 'Look up existing PasiHai users and send invitations that stay pending until accepted.',
  },
]

export const PUB_ADMIN_PRESETS = [
  {
    id: 'content',
    label: 'Content Admin',
    hint: 'Manage permitted publications; publish only when granted publishing permission.',
  },
  {
    id: 'moderation',
    label: 'Moderation Admin',
    hint: 'Handle comments and reports within assigned permissions.',
  },
  {
    id: 'full',
    label: 'Full Admin',
    hint: 'Full delegated administration — never Owner-only actions or ownership transfer.',
  },
]

/* ── Page4 · Publishing & Content ─────────────────────────── */
export const PUB_PUBLISHER_POLICY = [
  {
    id: 'owner_only',
    label: 'Owner Only',
    hint: 'Only the Owner publishes. Admins need an explicit grant later. Recommended.',
    recommended: true,
  },
  {
    id: 'owner_admins',
    label: 'Owner and Authorized Admins',
    hint: 'Admins publish only with granted permission — future admins are not auto-granted.',
  },
]

export const PUB_FORMATS = [
  { id: 'text', label: 'Text & Updates', hint: 'Short updates, news, announcements.', def: true },
  { id: 'images', label: 'Images & Photo Galleries', hint: 'Single images and galleries with captions.', def: true },
  { id: 'videos', label: 'Videos', hint: 'Short and long-form video publications.', def: true },
  { id: 'articles', label: 'Articles & Long-form Posts', hint: 'Analysis and structured long-form content.', def: true },
  { id: 'links', label: 'External Links', hint: 'Safe URL references with previews where supported.', def: true },
  { id: 'documents', label: 'Documents & Files', hint: 'PDF and other permitted files.', def: true },
  { id: 'polls', label: 'Polls & Surveys', hint: 'Owner-published polls with voting rules.', def: false },
]

export const PUB_FEED_LAYOUT = [
  {
    id: 'mixed',
    label: 'Mixed Feed',
    hint: 'All supported formats in one unified channel feed. Recommended.',
    recommended: true,
  },
  {
    id: 'sections',
    label: 'Organized Sections',
    hint: 'Same publications grouped by type (Updates · Photos · Videos · Articles · Resources).',
  },
]

/* ── Page5 · Engagement ───────────────────────────────────── */
export const PUB_INTERACTION = [
  { id: 'everyone', label: 'Everyone', hint: 'All eligible PasiHai users — following not required.', recommended: true },
  { id: 'followers', label: 'Followers Only', hint: 'Only current followers; verified server-side.' },
  { id: 'disabled', label: 'Disabled', hint: 'Controls hidden; new actions rejected backend-side. History preserved.' },
]

export const PUB_COMMENT_DISPLAY = [
  { id: 'threaded', label: 'Threaded Comments', hint: 'Replies beneath their parent comment. Default.', recommended: true },
  { id: 'flat', label: 'Flat Comments', hint: 'Single list — parent relationships kept, no chat interface.' },
]

export const PUB_VIEW_COUNTS = [
  { id: 'public', label: 'Public', hint: 'View counts shown to permitted viewers. Default.', recommended: true },
  { id: 'owners', label: 'Owner & Admin Only', hint: 'Statistics only for Owner and authorized Admins.' },
  { id: 'hidden', label: 'Hide View Counts', hint: 'Counts not exposed on member-facing surfaces or public APIs.' },
]

/* ── Page6 · Safety & Moderation ──────────────────────────── */
export const PUB_MODERATION_ACCESS = [
  {
    id: 'owner_admins',
    label: 'Owner and authorized Admins',
    hint: 'Owner retains ultimate authority; Admins moderate only within granted permissions. Default.',
    recommended: true,
  },
]

export const PUB_BLOCKING_SCOPE = [
  {
    id: 'channel',
    label: 'Channel only',
    hint: 'Blocked users cannot interact with this channel. Platform-wide blocking stays a separate PasiHai setting.',
    recommended: true,
  },
]

export const PUB_PUBLICATION_MODERATION = [
  {
    id: 'immediate',
    label: 'Publish immediately, allow moderation afterward',
    hint: 'Authorized publishers post without pre-approval; filtering, reports and moderator actions still apply. Default.',
    recommended: true,
  },
  {
    id: 'approval',
    label: 'Review before publishing',
    hint: 'Publications wait for moderator approval (advanced option).',
  },
]

export const PUB_COMMENTS_MODERATION = [
  {
    id: 'auto',
    label: 'Automatic filtering + reports + moderator actions',
    hint: 'Filtering on comments/replies, user reports, moderator actions. Keeps Page 5 access (Everyone). Default.',
    recommended: true,
  },
  {
    id: 'reports',
    label: 'Reports + moderator actions only',
    hint: 'No automatic filtering — moderation reacts to reports.',
  },
]

/* ── Defaults (brief §DEFAULT CONFIGURATION) ──────────────── */
export function pubDefaults() {
  const formats = {}
  for (const f of PUB_FORMATS) formats[f.id] = f.def
  return {
    // Page2
    viewerAccess: 'everyone',
    followPolicy: 'optional',
    discoverHome: true,
    discoverSearch: true,
    channelPreview: true,
    externalLinks: true,
    guestAccess: 'view',
    // Page3
    ownerIdentity: 'channel',
    adminSetup: 'later',
    adminPreset: 'content',
    pendingInvites: [], // [{identifier, userId, preset, status:'pending', at}]
    // Page4
    publisherPolicy: 'owner_only',
    formats,
    scheduledPublishing: true,
    feedLayout: 'mixed',
    // Page5
    reactions: 'everyone',
    comments: 'everyone',
    repliesEnabled: true,
    commentDisplay: 'threaded',
    sharing: 'everyone',
    bookmarksEnabled: true,
    viewCounts: 'public',
    // Page6
    contentFiltering: true,
    spamProtection: true,
    userReporting: true,
    blockingEnabled: true,
    blockingScope: 'channel',
    publicationModeration: 'immediate',
    commentsModeration: 'auto',
  }
}

/* ── Effective helpers (dependency-aware) ─────────────────── */
/* Replies zinategemea Comments — thamani zilizohifadhiwi hazifutwi */
export function effectiveReplies(draft) {
  if (draft.comments === 'disabled') return false
  return draft.repliesEnabled !== false
}

export function effectiveGuest(draft) {
  return draft.guestAccess === 'interact' ? 'interact' : 'view'
}

export function enabledFormats(draft) {
  return PUB_FORMATS.filter((f) => draft.formats?.[f.id]).map((f) => f.id)
}

/* ── Validators (Continue gating + Page7) ─────────────────── */
function bad(reason) {
  return { ok: false, reason }
}

export function validatePage2(d) {
  if (!PUB_VIEWER_ACCESS.some((o) => o.id === d.viewerAccess)) return bad('viewerAccess')
  if (!PUB_FOLLOW_POLICY.some((o) => o.id === d.followPolicy)) return bad('followPolicy')
  if (!PUB_GUEST_ACCESS.some((o) => o.id === d.guestAccess)) return bad('guestAccess')
  return { ok: true }
}

export function validatePage3(d) {
  if (!PUB_OWNER_IDENTITY.some((o) => o.id === d.ownerIdentity)) return bad('ownerIdentity')
  if (!PUB_ADMIN_SETUP.some((o) => o.id === d.adminSetup)) return bad('adminSetup')
  if (!PUB_ADMIN_PRESETS.some((o) => o.id === d.adminPreset)) return bad('adminPreset')
  if (!Array.isArray(d.pendingInvites)) return bad('pendingInvites')
  /* Kila mwaliko: identifier + status pending (hakuna active grant) */
  for (const inv of d.pendingInvites) {
    if (!inv?.identifier || inv.status !== 'pending') return bad('inviteShape')
  }
  return { ok: true }
}

export function validatePage4(d) {
  if (!PUB_PUBLISHER_POLICY.some((o) => o.id === d.publisherPolicy)) return bad('publisherPolicy')
  if (!d.formats || typeof d.formats !== 'object') return bad('formats')
  for (const f of PUB_FORMATS) {
    if (typeof d.formats[f.id] !== 'boolean') return bad(`format:${f.id}`)
  }
  /* Hakuna channel bila uchapishaji hata mmoja */
  if (!PUB_FORMATS.some((f) => d.formats[f.id])) return bad('noFormats')
  if (typeof d.scheduledPublishing !== 'boolean') return bad('scheduledPublishing')
  if (!PUB_FEED_LAYOUT.some((o) => o.id === d.feedLayout)) return bad('feedLayout')
  return { ok: true }
}

export function validatePage5(d) {
  for (const key of ['reactions', 'comments', 'sharing']) {
    if (!PUB_INTERACTION.some((o) => o.id === d[key])) return bad(key)
  }
  if (!PUB_COMMENT_DISPLAY.some((o) => o.id === d.commentDisplay)) return bad('commentDisplay')
  if (!PUB_VIEW_COUNTS.some((o) => o.id === d.viewCounts)) return bad('viewCounts')
  if (typeof d.bookmarksEnabled !== 'boolean') return bad('bookmarksEnabled')
  /* Dependency: comments disabled → replies INACTIVE (si kufutwa) */
  if (d.comments === 'disabled' && d.repliesEnabled === true && d.forceRepliesCheck) {
    return bad('repliesDep')
  }
  return { ok: true }
}

export function validatePage6(d) {
  if (!PUB_MODERATION_ACCESS.some((o) => o.id === d.moderationAccess || o.id === 'owner_admins')) {
    /* moderationAccess: default ipo — haionyeshwi kama chaguo */
  }
  for (const key of ['contentFiltering', 'spamProtection', 'userReporting', 'blockingEnabled']) {
    if (typeof d[key] !== 'boolean') return bad(key)
  }
  if (d.blockingEnabled && d.blockingScope !== 'channel') return bad('blockingScope')
  if (!PUB_PUBLICATION_MODERATION.some((o) => o.id === d.publicationModeration)) {
    return bad('publicationModeration')
  }
  if (!PUB_COMMENTS_MODERATION.some((o) => o.id === d.commentsModeration)) {
    return bad('commentsModeration')
  }
  return { ok: true }
}

/* Validator ya ukurasa wote (Page7 gating) */
export function validateFullDraft(draft, page1) {
  return {
    identity: page1.ok
      ? { status: 'ready' }
      : {
          status: 'incomplete',
          message: Object.values(page1.errors)[0] || 'Complete the required identity fields.',
        },
    access: validatePage2(draft).ok
      ? { status: 'ready' }
      : { status: 'incomplete', message: 'Review privacy & access settings.' },
    team: validatePage3(draft).ok
      ? { status: 'ready' }
      : { status: 'incomplete', message: 'Review owner & admin setup.' },
    publishing: validatePage4(draft).ok
      ? { status: 'ready' }
      : {
          status: draft.formats && !PUB_FORMATS.some((f) => draft.formats[f.id]) ? 'conflict' : 'incomplete',
          message:
            draft.formats && !PUB_FORMATS.some((f) => draft.formats[f.id])
              ? 'Enable at least one content format.'
              : 'Review publishing settings.',
        },
    engagement: validatePage5(draft).ok
      ? { status: 'ready' }
      : { status: 'incomplete', message: 'Review engagement settings.' },
    safety: validatePage6(draft).ok
      ? { status: 'ready' }
      : { status: 'incomplete', message: 'Review safety settings.' },
  }
}
