// ══════════════════════════════════════════════════════════════
// PASIHAI — AUTH SERVICE
//
// Huduma za authentication kwa kutumia Supabase Auth.
// Inashughulikia: signup, login, logout, session management.
//
// MUHIMU:
// - Inatumia anon key PEKEE (RLS ndio ulinzi)
// - Hairuhusu fake login au mock user
// - Inarudisha errors halisi kutoka Supabase
// ══════════════════════════════════════════════════════════════

import { supabase, isSupabaseLive } from '../lib/supabaseClient.js'

/* ── Error handling helper ────────────────────────────────── */
function formatAuthError(error) {
  if (!error) return 'Hitilafu isiyojulikana'
  
  // Supabase error messages (English → Swahili mapping)
  const errorMap = {
    'Invalid login credentials': 'Barua pepe au nenosiri si sahihi',
    'Email not confirmed': 'Tafadhali thibitisha barua pepe yako kwanza',
    'User already registered': 'Barua pepe hii imesajiliwa tayari',
    'Password should be at least 6 characters': 'Nenosiri lazima liwe na herufi 6 au zaidi',
    'Invalid email format': 'Muundo wa barua pepe si sahihi',
    'Too many requests': 'Majaribio mengi sana. Tafadhali jaribu tena baadaye',
  }
  
  return errorMap[error.message] || error.message || 'Hitilafu isiyojulikana'
}

/* ── Auth Service ─────────────────────────────────────────── */

/* ── Usafishaji wa data binafsi ya kifaa wakati wa logout ───── */
export async function wipeLocalPrivateData(pendingBefore = 0) {
  let discarded = 0
  // Simamisha usikilizaji wa live wa akaunti iliyotoka (channels + polling).
  try {
    const { getLiveUpdates } = await import('../lib/liveUpdates.js')
    ;(await getLiveUpdates()).stopAll()
  } catch { /* hakuna live updates (mock / SSR) */ }
  try {
    const { outboxManager } = await import('../utils/outboxManager.js')
    discarded = (await outboxManager.count())?.pending || 0
  } catch { discarded = pendingBefore }
  try {
    const { localDb } = await import('../utils/localDatabase.js')
    await localDb.destroy()
  } catch { /* IndexedDB haipatikani */ }
  try {
    const { storage } = await import('../utils/storage.js')
    storage?.clearAll?.()
  } catch { /* localStorage haipatikani */ }
  try {
    if (typeof caches !== 'undefined') {
      for (const key of await caches.keys()) if (/api|data|pasihai-data/i.test(key)) await caches.delete(key)
    }
  } catch { /* Cache API haipatikani */ }
  return discarded
}

export const authService = {
  /**
   * Sajili mtumiaji mpya kwa email na password.
   * @param {string} email - Barua pepe ya mtumiaji
   * @param {string} password - Nenosiri (angalau herufi 6)
   * @param {object} metadata - Taarifa za ziada (display_name, username)
   * @returns {Promise<{user: object|null, error: string|null}>}
   */
  async signUp(email, password, metadata = {}) {
    if (!isSupabaseLive || !supabase) {
      return { 
        user: null, 
        error: 'Supabase haijasanidiwa. Tafadhali weka credentials kwenye .env.local' 
      }
    }

    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          data: {
            display_name: metadata.displayName || email.split('@')[0],
            username: metadata.username || email.split('@')[0],
            ...metadata,
          },
          emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
        },
      })

      if (error) {
        return { user: null, error: formatAuthError(error) }
      }

      // Check if email confirmation is required
      if (data.user && !data.session) {
        return {
          user: data.user,
          error: null,
          needsEmailConfirmation: true,
        }
      }

      return { user: data.user, error: null, needsEmailConfirmation: false }
    } catch (err) {
      return { user: null, error: formatAuthError(err) }
    }
  },

  /**
   * Ingia kwa email na password.
   * @param {string} email - Barua pepe
   * @param {string} password - Nenosiri
   * @returns {Promise<{user: object|null, error: string|null}>}
   */
  async signIn(email, password) {
    if (!isSupabaseLive || !supabase) {
      return { 
        user: null, 
        error: 'Supabase haijasanidiwa. Tafadhali weka credentials kwenye .env.local' 
      }
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      })

      if (error) {
        return { user: null, error: formatAuthError(error) }
      }

      return { user: data.user, error: null }
    } catch (err) {
      return { user: null, error: formatAuthError(err) }
    }
  },

  /**
   * Toka (logout) na kufuta session.
   * @returns {Promise<{error: string|null}>}
   */
  async signOut({ allowDiscardPending = false } = {}) {
    if (!isSupabaseLive || !supabase) {
      return { error: null } // Mock mode - hakuna session ya kufuta
    }

    // 1. Jaribu kutuma vitendo vinavyosubiri (outbox) KABLA session haijaondoka —
    //    baada ya hapo haviwezi tena kuthibitishwa kwa jina la mtumiaji huyu.
    let pendingBefore = 0
    try {
      const { outboxManager } = await import('../utils/outboxManager.js')
      const countUnsent = async () => {
        const counts = await outboxManager.count()
        return (counts?.pending || 0) + (counts?.sending || 0) + (counts?.failed || 0)
      }
      pendingBefore = await countUnsent()
      if (pendingBefore > 0 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        const { syncEngine } = await import('../utils/syncEngine.js')
        let timeout
        try {
          await Promise.race([syncEngine.processQueue(), new Promise((resolve) => { timeout = setTimeout(resolve, 8000) })])
        } finally {
          clearTimeout(timeout)
          pendingBefore = await countUnsent()
        }
      }
    } catch { /* outbox haipatikani (SSR/test) — endelea na logout */ }

    if (pendingBefore > 0 && !allowDiscardPending) {
      return { error: `Vitendo ${pendingBefore} bado havijatumwa. Ukitoka sasa, vitafutwa kwenye kifaa hiki.`, requiresDiscardConfirmation: true }
    }

    try {
      const { error } = await supabase.auth.signOut()
      // Supabase may retain the local session after a network error. Do not
      // destroy unsent work or claim logout succeeded in that case.
      if (error) return { error: formatAuthError(error) }
    } catch (err) {
      return { error: formatAuthError(err) }
    }

    const discardedPending = await wipeLocalPrivateData(pendingBefore)
    return { error: null, discardedPending }
  },

  /**
   * Pata mtumiaji wa sasa (au null ikiwa hakuna session).
   * @returns {Promise<object|null>}
   */
  async getCurrentUser() {
    if (!isSupabaseLive) return null
    if (!supabase) throw new Error('Supabase client haijaandaliwa.')

    try {
      const { data: { user }, error } = await supabase.auth.getUser()
      if (error) throw error
      return user
    } catch (error) {
      throw new Error(formatAuthError(error))
    }
  },

  /**
   * Pata session ya sasa (au null).
   * @returns {Promise<object|null>}
   */
  async getSession() {
    if (!isSupabaseLive || !supabase) {
      return null // Mock mode
    }

    try {
      const { data: { session }, error } = await supabase.auth.getSession()
      if (error) {
        const failure = new Error(formatAuthError(error))
        failure.code = error.code || 'AUTH_SESSION_READ_FAILED'
        throw failure
      }
      return session
    } catch (error) {
      if (error instanceof Error) throw error
      throw new Error(formatAuthError(error))
    }
  },

  /**
   * Sikiliza mabadiliko ya Auth state.
   * @param {function} callback - (event, session) => void
   * @returns {function} unsubscribe function
   */
  onAuthStateChange(callback) {
    if (!isSupabaseLive || !supabase) {
      return () => {} // Mock mode - hakuna mabadiliko
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        callback(event, session)
      }
    )

    return () => subscription.unsubscribe()
  },

  /**
   * Sasisha nenosiri (baada ya kurejesha kupitia email).
   * @param {string} newPassword - Nenosiri jipya
   * @returns {Promise<{error: string|null}>}
   */
  async updatePassword(newPassword) {
    if (!isSupabaseLive || !supabase) {
      return {
        error: 'Supabase haijasanidiwa. Tafadhali weka credentials kwenye .env.local'
      }
    }

    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      })
      if (error) {
        return { error: formatAuthError(error) }
      }
      return { error: null }
    } catch (err) {
      return { error: formatAuthError(err) }
    }
  },

  /**
   * Tuma email ya kurejesha password.
   * @param {string} email - Barua pepe
   * @returns {Promise<{error: string|null}>}
   */
  async resetPassword(email) {
    if (!isSupabaseLive || !supabase) {
      return { 
        error: 'Supabase haijasanidiwa. Tafadhali weka credentials kwenye .env.local' 
      }
    }

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        { redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined }
      )
      if (error) {
        return { error: formatAuthError(error) }
      }
      return { error: null }
    } catch (err) {
      return { error: formatAuthError(err) }
    }
  },
}
