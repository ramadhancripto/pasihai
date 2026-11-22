// ══════════════════════════════════════════════════════════════
// PASIHAI — AUTH CONTEXT
//
// React Context kwa authentication state.
// Inatoa: user, session, loading, login, signup, logout.
//
// Matumizi:
//   import { useAuth } from './lib/AuthContext.jsx'
//   const { user, loading, signIn } = useAuth()
// ══════════════════════════════════════════════════════════════

import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { authService } from '../services/authService.js'
import { isSupabaseLive } from './supabaseClient.js'
import { localDb } from '../utils/localDatabase.js'

/* ── Create Context ───────────────────────────────────────── */
/*
 * Export ya context yenyewe inatumika kwa preview harness pekee
 * (preview/main.jsx), inayorusha components halisi na auth stub ili mtu
 * asiye na akaunti aone skrini. Bidhaa inaendelea kutumia AuthProvider;
 * gating ya AuthGate haijabadilishwa.
 *
 * Haiongezi njia yoyote mpya ya kupita auth: mtu anaweza kuweka provider
 * yake mwenyewe tu ikiwa ana access ya msimbo (build/extension), ambayo
 * tayari ni ufikiaji kamili.
 */
export const AuthContext = createContext({
  user: null,
  session: null,
  loading: true,
  isAuthenticated: false,
  signIn: async () => {},
  signUp: async () => {},
  signOut: async () => {},
  resetPassword: async () => {},
})

/* ── Auth Provider ────────────────────────────────────────── */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [authEvent, setAuthEvent] = useState(null) // 'PASSWORD_RECOVERY' | 'SIGNED_IN' | ...

  // Initialize: check for existing session
  useEffect(() => {
    let mounted = true

    async function initAuth() {
      try {
        // Get current session
        const currentSession = await authService.getSession()
        if (!mounted) return

        if (currentSession) {
          setSession(currentSession)
          setUser(currentSession.user)
        }
      } catch (err) {
        console.error('[AuthContext] Init error:', err)
      } finally {
        if (mounted) setLoading(false)
      }
    }

    initAuth()

    // Listen for auth state changes
    const unsubscribe = authService.onAuthStateChange((event, newSession) => {
      if (!mounted) return

      console.log('[AuthContext] Auth event:', event)
      setAuthEvent(event)
      setSession(newSession)
      setUser(newSession?.user || null)
    })

    return () => {
      mounted = false
      unsubscribe()
    }
  }, [])

  // Keep the offline database scoped to the current identity.
  //
  // Runs for EVERY identity transition, including ones we did not initiate
  // (token expiry, sign-out in another tab, password recovery). On transition
  // to signed-out we also wipe the departed user's cache so it cannot leak.
  useEffect(() => {
    let cancelled = false
    const nextUserId = user?.id || null

    async function syncScope() {
      try {
        if (!nextUserId) {
          await localDb.clearCurrentUserData()
          if (!cancelled) await localDb.setUser(null)
          return
        }
        if (!cancelled) await localDb.setUser(nextUserId)
      } catch (err) {
        console.warn('[AuthContext] Local DB scope sync failed:', err?.message)
      }
    }

    syncScope()
    return () => { cancelled = true }
  }, [user?.id])

  // Sign in
  const signIn = useCallback(async (email, password) => {
    const result = await authService.signIn(email, password)
    if (result.error) {
      return { success: false, error: result.error }
    }
    return { success: true, user: result.user }
  }, [])

  // Sign up
  const signUp = useCallback(async (email, password, metadata) => {
    const result = await authService.signUp(email, password, metadata)
    if (result.error) {
      return { success: false, error: result.error }
    }
    return { 
      success: true, 
      user: result.user,
      needsEmailConfirmation: result.needsEmailConfirmation 
    }
  }, [])

  // Sign out
  //
  // SECURITY (audit P1-C2): wipe the departing user's offline database before
  // the session is dropped. Otherwise the next account on a shared device
  // inherits this user's cached posts, messages and unsent outbox items.
  const signOut = useCallback(async () => {
    const result = await authService.signOut()
    if (result.error) {
      return { success: false, error: result.error }
    }
    try {
      await localDb.clearCurrentUserData()
      await localDb.setUser(null)
    } catch (err) {
      console.warn('[AuthContext] Local cache cleanup failed:', err?.message)
    }
    // Clear local state
    setUser(null)
    setSession(null)
    return { success: true }
  }, [])

  // Reset password
  const resetPassword = useCallback(async (email) => {
    const result = await authService.resetPassword(email)
    if (result.error) {
      return { success: false, error: result.error }
    }
    return { success: true }
  }, [])

  // Update password (after recovery)
  const updatePassword = useCallback(async (newPassword) => {
    const result = await authService.updatePassword(newPassword)
    if (result.error) {
      return { success: false, error: result.error }
    }
    return { success: true }
  }, [])

  const value = {
    user,
    session,
    loading,
    isAuthenticated: !!user,
    authEvent,
    signIn,
    signUp,
    signOut,
    resetPassword,
    updatePassword,
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

/* ── useAuth Hook ─────────────────────────────────────────── */
export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return context
}
