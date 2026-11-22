// ══════════════════════════════════════════════════════════════
// PASIHAI — DATA EXPORT SERVICE (Phase 2, P2-6)
//
// Inatoa nakala ya data YA MTUMIAJI MWENYEWE kama JSON inayoweza kupakuliwa.
//
// KANUNI ZA UAMINIFU:
//   * Kila kitu kinachorudishwa kinasomwa kutoka Supabase kwa session ya
//     mtumiaji; hakuna kitu kinachobuniwa.
//   * RLS inafanya kazi hapa kama kawaida — export haiwezi kuona data
//     ambayo mtumiaji hawezi kuiona kwenye UI. Hii ni kwa makusudi:
//     kuvunja RLS kwa export kungeifanya kuwa njia ya kuvinjari.
//   * Kama sehemu fulani imeshindwa kupakiwa, inaonekana wazi kwenye
//     `errors` — HATUIFICHI kama "hakuna data".
//   * Namba za simu hazijumuishwi kamwe; profile_phones ni ya faragha.
//
// MUHIMU: export ni ya data ya akaunti, si ya vifaa. Cache ya IndexedDB
// haijumuishwi kwa sababu ni nakala ya server, si chanzo.
// ══════════════════════════════════════════════════════════════

import { supabase, isSupabaseLive } from '../lib/supabaseClient.js'

const EXPORT_VERSION = 1

/**
 * Sehemu za export: jina → { table, column, select }
 * `column` ni safu inayomilikiwa na mtumiaji.
 */
const SECTIONS = [
  { key: 'profile', table: 'profiles', column: 'user_id', select: '*' },
  { key: 'posts', table: 'posts', column: 'author_id', select: '*' },
  { key: 'comments', table: 'comments', column: 'author_id', select: '*' },
  { key: 'reactions', table: 'reactions', column: 'user_id', select: '*' },
  { key: 'bookmarks', table: 'bookmarks', column: 'user_id', select: '*' },
  { key: 'hiddenItems', table: 'hidden_items', column: 'user_id', select: '*' },
  { key: 'statuses', table: 'statuses', column: 'user_id', select: '*' },
  { key: 'followsGiven', table: 'follows', column: 'follower_id', select: '*' },
  { key: 'followsReceived', table: 'follows', column: 'followee_id', select: '*' },
  { key: 'friendshipsSent', table: 'friendships', column: 'requester_id', select: '*' },
  { key: 'friendshipsReceived', table: 'friendships', column: 'addressee_id', select: '*' },
  { key: 'blocks', table: 'blocks', column: 'blocker_id', select: '*' },
  { key: 'notifications', table: 'notifications', column: 'user_id', select: '*' },
  { key: 'messagesSent', table: 'chat_messages', column: 'sender_id', select: '*' },
  { key: 'spaceMemberships', table: 'space_members', column: 'user_id', select: '*' },
  { key: 'pollVotes', table: 'poll_votes', column: 'user_id', select: '*' },
  { key: 'reportsFiled', table: 'reports', column: 'reporter_id', select: '*' },
]

/**
 * Pakua data yote ya mtumiaji aliyeingia.
 *
 * @returns {Promise<{
 *   ok: boolean,
 *   error: string|null,
 *   data: object|null,
 *   errors: Array<{section: string, reason: string}>
 * }>}
 */
export async function exportMyData() {
  if (!isSupabaseLive || !supabase) {
    return {
      ok: false,
      error: 'Supabase haijaunganishwa — hakuna data ya kupakua.',
      data: null,
      errors: [],
    }
  }

  const { data: authData, error: authError } = await supabase.auth.getUser()
  if (authError || !authData?.user) {
    return { ok: false, error: 'Hakuna mtumiaji aliyeingia.', data: null, errors: [] }
  }

  const user = authData.user
  const payload = {
    exportVersion: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    account: {
      id: user.id,
      email: user.email || null,
      createdAt: user.created_at || null,
      lastSignInAt: user.last_sign_in_at || null,
      emailConfirmedAt: user.email_confirmed_at || null,
    },
    // NB: phone numbers are deliberately NOT exported (see file header).
    data: {},
    counts: {},
  }

  const errors = []

  const results = await Promise.all(
    SECTIONS.map(async (section) => {
      try {
        const { data, error } = await supabase
          .from(section.table)
          .select(section.select)
          .eq(section.column, user.id)
        if (error) throw error
        return { section, rows: data || [], error: null }
      } catch (err) {
        return { section, rows: null, error: String(err?.message || err) }
      }
    }),
  )

  for (const { section, rows, error } of results) {
    if (error) {
      // Never present a failed read as "you have no data".
      errors.push({ section: section.key, reason: error })
      continue
    }
    payload.data[section.key] = rows
    payload.counts[section.key] = rows.length
  }

  return { ok: true, error: null, data: payload, errors }
}

/**
 * Tengeneza jina la faili la export.
 * @param {string} userId
 */
export function exportFileName(userId = 'akaunti') {
  const stamp = new Date().toISOString().slice(0, 10)
  return `pasihai-data-${String(userId).slice(0, 8)}-${stamp}.json`
}

/**
 * Pakua export kama faili kwenye kifaa.
 * Hurudisha `false` kama mazingira hayana uwezo wa kupakua (SSR/majaribio).
 *
 * @param {object} payload
 * @param {string} fileName
 * @returns {boolean}
 */
export function downloadExport(payload, fileName) {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return false
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName || 'pasihai-data.json'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  // Revoke on the next tick so Safari has time to start the download.
  setTimeout(() => URL.revokeObjectURL(url), 0)
  return true
}

export const dataExportService = {
  exportMyData,
  exportFileName,
  downloadExport,
  EXPORT_VERSION,
  SECTIONS: SECTIONS.map((s) => s.key),
}
