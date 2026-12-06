// ══════════════════════════════════════════════════════════════
// Mapendeleo binafsi ya arifa za kikundi (Stage 8).
// HAYAHIFADHIWI kwenye chat_group_settings — Owner hawezi kuyaona.
// Hakuna jedwali jipya: kikao (memory + sessionStorage).
// Init mara moja tu; kubadilisha default ya kikundi hakubadilishi
// aliyekuwa na prefs tayari.
// ══════════════════════════════════════════════════════════════

import { personalPrefsFromGroupDefault } from '../config/groupNotificationPolicy.js'

const KEY = 'pasihai_group_notif_prefs'
const mem = {}

function readStore() {
  if (typeof sessionStorage === 'undefined') return { ...mem }
  try {
    const raw = sessionStorage.getItem(KEY)
    return raw ? { ...mem, ...JSON.parse(raw) } : { ...mem }
  } catch {
    return { ...mem }
  }
}

function writeStore(all) {
  Object.keys(mem).forEach((k) => delete mem[k])
  Object.assign(mem, all)
  if (typeof sessionStorage === 'undefined') return
  try {
    sessionStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    /* kikao kimejaa — memory bado inatosha kwa kikao hiki */
  }
}

const idOf = (convId, userId) => `${convId}:${userId}`

export function readMemberNotifPrefs(convId, userId) {
  if (!convId || !userId) return null
  return readStore()[idOf(convId, userId)] || null
}

export function writeMemberNotifPrefs(convId, userId, prefs) {
  const all = readStore()
  all[idOf(convId, userId)] = prefs
  writeStore(all)
  return prefs
}

/** Mara moja tu. Ikiwa tayari initialized, rudisha iliyopo (usibadilishe). */
export function initMemberNotifPrefs(convId, userId, groupNotif) {
  const existing = readMemberNotifPrefs(convId, userId)
  if (existing?.initialized) return { prefs: existing, created: false }
  const prefs = personalPrefsFromGroupDefault(groupNotif || {})
  writeMemberNotifPrefs(convId, userId, prefs)
  return { prefs, created: true }
}
