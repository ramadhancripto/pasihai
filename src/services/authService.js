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
  async signOut() {
    if (!isSupabaseLive || !supabase) {
      return { error: null } // Mock mode - hakuna session ya kufuta
    }

    try {
      const { error } = await supabase.auth.signOut()
      if (error) {
        return { error: formatAuthError(error) }
      }
      return { error: null }
    } catch (err) {
      return { error: formatAuthError(err) }
    }
  },

  /**
   * Toka kwenye vifaa VYOTE ulivyoingia (`scope: 'global'`).
   *
   * Tofauti na signOut() — ambayo inaondoa session ya kifaa hiki pekee —
   * hii inabatilisha refresh token zote za akaunti. Ni chaguo la usalama
   * kwa kifaa kilichopotea au kompyuta ya mtu mwingine.
   *
   * @returns {Promise<{error: string|null}>}
   */
  async signOutAllDevices() {
    if (!isSupabaseLive || !supabase) {
      return { error: null }
    }

    try {
      const { error } = await supabase.auth.signOut({ scope: 'global' })
      if (error) return { error: formatAuthError(error) }
      return { error: null }
    } catch (err) {
      return { error: formatAuthError(err) }
    }
  },

  /**
   * Orodhesha vifaa/session zilizo hai kwa akaunti hii.
   *
   * HUTUMII endpoint ya usimamizi. Supabase inaweka session za sasa kwenye
   * kifaa; kwa hivyo hii inarudisha kile kinachojulikana kwa uhakika:
   * session ya sasa, muda wake, na muda wa kuisha — pamoja na `isCurrent`.
   * Hatuorodheshi vifaa vingine kwa sababu hakuna API ya client inayoruhusu
   * hilo; kubuni orodha ya vifaa ambavyo hatuwezi kuthibitisha ni uongo.
   *
   * @returns {Promise<{sessions: Array, limitation: string|null}>}
   */
  async listSessions() {
    if (!isSupabaseLive || !supabase) {
      return { sessions: [], limitation: null }
    }

    try {
      const { data: { session }, error } = await supabase.auth.getSession()
      if (error || !session) {
        return { sessions: [], limitation: null }
      }

      return {
        sessions: [
          {
            id: session.access_token ? session.access_token.slice(-12) : 'current',
            current: true,
            createdAt: session.expires_at
              ? new Date((session.expires_at - (session.expires_in || 3600)) * 1000).toISOString()
              : null,
            expiresAt: session.expires_at
              ? new Date(session.expires_at * 1000).toISOString()
              : null,
            userAgent: typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '',
          },
        ],
        limitation:
          'Bado hatuwezi kuorodhesha vifaa vingine: Supabase haina endpoint ya client ' +
          'inayorudisha vikao vyote vya akaunti. Unaweza kuvitolea wote kwa ' +
          '"Toka kwenye vifaa vyote".',
      }
    } catch (err) {
      return { sessions: [], limitation: null }
    }
  },

  /**
   * Pata mtumiaji wa sasa (au null ikiwa hakuna session).
   * @returns {Promise<object|null>}
   */
  async getCurrentUser() {
    if (!isSupabaseLive || !supabase) {
      return null // Mock mode
    }

    try {
      const { data: { user }, error } = await supabase.auth.getUser()
      if (error) return null
      return user
    } catch (err) {
      return null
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
      if (error) return null
      return session
    } catch (err) {
      return null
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
