// ══════════════════════════════════════════════════════════════
// PASIHAI — ACCOUNT DELETION SERVICE (Phase 2, P2-7)
//
// ⚠ HATARI: kufuta akaunti ni kitendo kisichorudishika.
//
// MUUNDO WA USALAMA (kwa makusudi, hatua nyingi):
//
//   1. `requestDeletion()` HAIFUTI kitu. Inakagua mazingira na kurudisha
//      ripoti ya kile kitakachotokea — hakuna madhara.
//   2. `deleteAccount()` inahitaji UTHIBITISHO WA NENOSIRI. Mtumiaji
//      hawezi kufuta akaunti kwa bahati mbaya au kwa session iliyoibiwa
//      bila nenosiri.
//   3. Nenosiri linathibitishwa kwa `signInWithPassword` — njia pekee
//      iliyopo kwenye client. Hii inaunda session mpya; tunaitumia kisha
//      tunaendelea.
//   4. Baada ya uthibitisho, tunaandika ombi kwenye `account_deletion_requests`
//      na kutoka (sign-out). HATUTAFUTI `auth.users` kutoka browser:
//      client haina ruhusa ya hilo, na kuipa ruhusa hiyo kungekuwa
//      kuvunja usalama wa jukwaa zima.
//   5. Kufuta kwa kweli kunafanywa na backend yenye service role (edge
//      function au dashboard). Hadi hapo, ombi linasalia `pending` —
//      na hilo linaonekana wazi kwa mtumiaji, HATUFAKE "imefutwa".
//
// Kwa hivyo: UI inaweza kusema "Ombi la kufuta limewasilishwa", KAMWE
// "Akaunti imefutwa" — isipokuwa service role imethibitisha.
// ══════════════════════════════════════════════════════════════

import { supabase, isSupabaseLive } from '../lib/supabaseClient.js'

/**
 * Vitu vinavyohusishwa na akaunti, kwa maelezo ya awali tu.
 * Hii si orodha ya kufuta — CASCADE kwenye `auth.users` inashughulikia.
 */
const OWNED_CONTENT = [
  { table: 'posts', column: 'author_id', label: 'Machapisho' },
  { table: 'comments', column: 'author_id', label: 'Maoni' },
  { table: 'reactions', column: 'user_id', label: 'Hisia' },
  { table: 'statuses', column: 'user_id', label: 'Status' },
  { table: 'chat_messages', column: 'sender_id', label: 'Ujumbe' },
  { table: 'notifications', column: 'user_id', label: 'Taarifa' },
]

/**
 * Kagua kile kitakachotokea. HAIFUTI KITU.
 *
 * @returns {Promise<{
 *   ok: boolean, error: string|null,
 *   blockers: string[],
 *   impact: Array<{label: string, count: number|null}>,
 *   canProceed: boolean
 * }>}
 */
export async function requestDeletion() {
  if (!isSupabaseLive || !supabase) {
    return {
      ok: false,
      error: 'Supabase haijaunganishwa.',
      blockers: [],
      impact: [],
      canProceed: false,
    }
  }

  const { data: authData, error: authError } = await supabase.auth.getUser()
  if (authError || !authData?.user) {
    return {
      ok: false,
      error: 'Hakuna mtumiaji aliyeingia.',
      blockers: [],
      impact: [],
      canProceed: false,
    }
  }

  const user = authData.user
  const blockers = []
  const impact = []

  // Kama mtumiaji ni mmiliki pekee wa kikundi, kufuta kwake kutavunja kikundi.
  try {
    const { data: owned, error } = await supabase
      .from('chat_conversations')
      .select('id, title, type')
      .eq('created_by', user.id)
      .eq('type', 'group')
    if (!error && owned && owned.length > 0) {
      blockers.push(
        `Wewe ni mmiliki wa vikundi ${owned.length}. Hamisha umiliki au uvifute kwanza ` +
        `(${owned.map((c) => c.title || c.id.slice(0, 8)).join(', ')}).`,
      )
    }
  } catch {
    // Kukosa kuhesabu si kizuizi; tunaendelea na tahadhari.
  }

  const counts = await Promise.all(
    OWNED_CONTENT.map(async (item) => {
      try {
        const { count, error } = await supabase
          .from(item.table)
          .select('*', { count: 'exact', head: true })
          .eq(item.column, user.id)
        return { label: item.label, count: error ? null : (count ?? 0) }
      } catch {
        return { label: item.label, count: null }
      }
    }),
  )
  impact.push(...counts)

  return {
    ok: true,
    error: null,
    blockers,
    impact,
    canProceed: blockers.length === 0,
  }
}

/**
 * Futa akaunti. Inahitaji nenosiri kama uthibitisho.
 *
 * @param {string} password - nenosiri la sasa
 * @param {string} confirmation - lazima iwe 'FUTA' (kwa herufi kubwa)
 * @returns {Promise<{
 *   ok: boolean, error: string|null,
 *   requestId: string|null,
 *   state: 'none'|'submitted'|'blocked'
 * }>}
 */
export async function deleteAccount(password, confirmation) {
  if (!isSupabaseLive || !supabase) {
    return { ok: false, error: 'Supabase haijaunganishwa.', requestId: null, state: 'none' }
  }

  if (confirmation !== 'FUTA') {
    return {
      ok: false,
      error: 'Andika FUTA kwa herufi kubwa ili kuthibitisha.',
      requestId: null,
      state: 'none',
    }
  }
  if (!password || password.length < 1) {
    return { ok: false, error: 'Nenosiri linahitajika.', requestId: null, state: 'none' }
  }

  const { data: authData, error: authError } = await supabase.auth.getUser()
  if (authError || !authData?.user) {
    return { ok: false, error: 'Hakuna mtumiaji aliyeingia.', requestId: null, state: 'none' }
  }
  const user = authData.user

  // Kizuizi cha mmiliki wa kikundi — kama kipo, tusifute kitu.
  const precheck = await requestDeletion()
  if (precheck.ok && !precheck.canProceed) {
    return {
      ok: false,
      error: precheck.blockers.join(' '),
      requestId: null,
      state: 'blocked',
    }
  }

  // Uthibitisho wa nenosiri. Hii inaunda session mpya kwa mafanikio.
  const { error: verifyError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password,
  })
  if (verifyError) {
    return { ok: false, error: 'Nenosiri si sahihi.', requestId: null, state: 'none' }
  }

  // Andika ombi. Kama jedwali halipo bado (migration 043 haijatumika),
  // tunarudisha kosa la wazi — HATUFAKE mafanikio.
  try {
    const { data: row, error: insertError } = await supabase
      .from('account_deletion_requests')
      .insert({ user_id: user.id, requested_at: new Date().toISOString(), status: 'pending' })
      .select('id')
      .single()

    if (insertError) throw insertError

    // Toka ili session isibaki hai wakati ombi linasubiri.
    await supabase.auth.signOut()

    return { ok: true, error: null, requestId: row?.id || null, state: 'submitted' }
  } catch (err) {
    return {
      ok: false,
      error:
        'Ombi la kufuta halikuweza kuhifadhiwa: ' +
        String(err?.message || err) +
        '. Akaunti YAKO HAIJAFUTWA.',
      requestId: null,
      state: 'none',
    }
  }
}

export const accountDeletionService = {
  requestDeletion,
  deleteAccount,
  CONFIRMATION_WORD: 'FUTA',
}
