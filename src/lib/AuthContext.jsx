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

import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react'
import { authService } from '../services/authService.js'
import { isSupabaseLive } from './supabaseClient.js'

/* ── Create Context ───────────────────────────────────────── */
const AuthContext = createContext({
  user: null,
  session: null,
  loading: true,
  isAuthenticated: false,
  sessionError: null,
  retrySession: () => {},
  signIn: async () => {},
  signUp: async () => {},
  signOut: async () => {},
  resetPassword: async () => {},
})

/* ── Auth Provider ────────────────────────────────────────── */
export function AuthProvider({ children }) {
  const [{ session, authEvent }, setAuthState] = useState({ session: null, authEvent: null })
  const [loading, setLoading] = useState(isSupabaseLive)
  const [sessionError, setSessionError] = useState(null)
  const [sessionAttempt, setSessionAttempt] = useState(0)
  const logoutAttempt = useRef(null)
  const retrySession = useCallback(() => {
    setSessionError(null)
    setLoading(true)
    setSessionAttempt((attempt) => attempt + 1)
  }, [])
  const user = session?.user || null

  useEffect(() => {
    if (!isSupabaseLive) return undefined
    let mounted = true
    let receivedEvent = false
    let unsubscribe = () => {}

    try {
      unsubscribe = authService.onAuthStateChange((event, newSession) => {
        if (!mounted || (event === 'INITIAL_SESSION' && receivedEvent)) return
        receivedEvent = true
        if (event === 'SIGNED_OUT' && logoutAttempt.current) {
          // Keep Login closed until this device's logout wipe completes.
          logoutAttempt.current.signedOut = true
          return
        }
        setSessionError(null)
        setAuthState((previous) => ({
          session: newSession,
          // Refresh, USER_UPDATED, and focus events must not dismiss recovery.
          authEvent: newSession?.user?.id && newSession.user.id === previous.session?.user?.id &&
            previous.authEvent === 'PASSWORD_RECOVERY' ? previous.authEvent : event,
        }))
      })
    } catch (err) {
      console.error('[AuthContext] Auth subscription failed:', err)
    }

    authService.getSession().then((currentSession) => {
      if (mounted && !receivedEvent) setAuthState({ session: currentSession, authEvent: null })
    }).catch((err) => {
      if (mounted && !receivedEvent) {
        setSessionError(err?.message || 'Hali ya kikao haikuweza kuthibitishwa.')
      }
    }).finally(() => {
      if (mounted) setLoading(false)
    })

    return () => {
      mounted = false
      unsubscribe()
    }
  }, [sessionAttempt])

  useEffect(() => {
    const ownerId = session?.user?.id
    if (!isSupabaseLive || !ownerId) return undefined
    let active = true
    let engine = null
    import('../utils/syncEngine.js').then(({ syncEngine }) => {
      if (!active) return
      engine = syncEngine
      engine.start()
    }).catch((error) => {
      if (active) console.error('[AuthContext] Offline sync could not start:', error)
    })
    return () => {
      active = false
      engine?.stop()
    }
  }, [session?.user?.id])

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
  const signOut = useCallback(async (options) => {
    if (logoutAttempt.current) return { success: false, error: 'Tayari unatoka kwenye akaunti.' }
    const attempt = { signedOut: false }
    logoutAttempt.current = attempt
    try {
      const result = await authService.signOut(options)
      if (result.error) {
        return { success: false, error: result.error, requiresDiscardConfirmation: result.requiresDiscardConfirmation }
      }
      attempt.signedOut = true
      return { success: true, discardedPending: result.discardedPending }
    } finally {
      logoutAttempt.current = null
      if (attempt.signedOut) setAuthState({ session: null, authEvent: 'SIGNED_OUT' })
    }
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
    setAuthState((previous) => previous.session?.user?.id === user?.id && previous.authEvent === 'PASSWORD_RECOVERY'
      ? { ...previous, authEvent: 'USER_UPDATED' }
      : previous)
    return { success: true }
  }, [user?.id])

  const value = {
    user,
    session,
    loading,
    isAuthenticated: !!user,
    authEvent,
    sessionError,
    retrySession,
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
