// ══════════════════════════════════════════════════════════════
// PASIHAI — Group notification policy (Stage 8)
//
// Safu MBILI, engine MOJA (activityRepository / prefs zilizopo):
//   · Group defaults (stage_config.notifications) — Owner/Admin
//   · Personal prefs — mwanachama pekee; haziandikwi kwenye settings
//     za kikundi, hivyo Owner hawezi kuziona wala kuzibadilisha.
//
// Hakuna scheduler mpya. Quiet hours hukaguliwa wakati wa uamuzi
// wa kutuma (time zone ya mwanachama, si saa ya kifaa kama chanzo).
// ══════════════════════════════════════════════════════════════

export function personalPrefsFromGroupDefault(groupNotif = {}) {
  const mode = groupNotif.newMemberDefault || 'all'
  const base = {
    initialized: true,
    level: 'all',
    messages: 'all',
    mentions: groupNotif.mentions !== false,
    announcements: groupNotif.announcements !== false,
    membership: groupNotif.membershipActivity !== false,
    safety: true, // platform safety haizimwi na mute ya kawaida
    delivery: groupNotif.delivery || 'member_prefs',
    quietHours: { enabled: false, start: '22:00', end: '07:00', timeZone: 'Africa/Dar_es_Salaam' },
  }
  if (mode === 'muted') {
    return { ...base, level: 'muted', messages: 'off', membership: false }
  }
  if (mode === 'important') {
    return { ...base, level: 'important', messages: 'mentions' }
  }
  return base
}

function categoryOn(group = {}, category) {
  if (category === 'messages') return (group.newMessages || 'all') !== 'off'
  if (category === 'mentions') return group.mentions !== false
  if (category === 'announcements') return group.announcements !== false
  if (category === 'membership') return group.membershipActivity !== false
  if (category === 'safety') return group.moderationSafety !== false
  return true
}

/** Dakika za saa katika time zone — si `Date#getHours()` ya kifaa. */
export function minutesInTimeZone(now, timeZone) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timeZone || 'Africa/Dar_es_Salaam',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const hh = Number(parts.find((p) => p.type === 'hour')?.value || 0)
  const mm = Number(parts.find((p) => p.type === 'minute')?.value || 0)
  return hh * 60 + mm
}

export function inQuietHours(qh, now = new Date()) {
  if (!qh?.enabled || !qh.start || !qh.end) return false
  const [sh, sm] = String(qh.start).split(':').map(Number)
  const [eh, em] = String(qh.end).split(':').map(Number)
  if (!Number.isFinite(sh) || !Number.isFinite(eh)) return false
  const start = sh * 60 + (sm || 0)
  const end = eh * 60 + (em || 0)
  if (start === end) return false
  const cur = minutesInTimeZone(now, qh.timeZone)
  if (start < end) return cur >= start && cur < end
  return cur >= start || cur < end
}

/**
 * Uamuzi wa kutuma arifa ya kawaida.
 * mandatory=true → usalama/akaunti ya jukwaa (haizimwi na Group wala mute).
 */
export function shouldDeliver({
  group = {},
  personal = null,
  category = 'messages',
  mandatory = false,
  eventId = '',
  seen = null,
  now = new Date(),
} = {}) {
  if (eventId && seen && typeof seen.has === 'function' && seen.has(eventId)) {
    return { deliver: false, reason: 'duplicate' }
  }
  if (mandatory) return { deliver: true, reason: 'mandatory' }
  if (!categoryOn(group, category)) return { deliver: false, reason: 'group_category_off' }
  if (personal?.level === 'muted' && category !== 'safety') {
    return { deliver: false, reason: 'personal_muted' }
  }
  if (personal && personal[category] === false && category !== 'safety') {
    return { deliver: false, reason: 'personal_category_off' }
  }
  if (personal?.level === 'important' && category === 'messages') {
    return { deliver: false, reason: 'personal_important' }
  }
  if (category !== 'safety' && inQuietHours(personal?.quietHours, now)) {
    return { deliver: false, reason: 'quiet_hours' }
  }
  return { deliver: true, reason: 'ok' }
}
