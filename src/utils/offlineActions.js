// ══════════════════════════════════════════════════════════════
// PASIHAI — OFFLINE ACTIONS (Outbox Integration)
//
// Module inayosimamia kuunganisha outbox na repositories.
// Inahakikisha kwamba write actions zinafanya kazi offline
// na kusync wakati mtandao unapatikana.
//
// MKAKATI:
//   1. MTUMIAJI anafanya action (k.m., addPost)
//   2. Action inahifadhiwa kwenye outbox (na optimistic update)
//   3. Sync engine inatuma action kwa Supabase (wakati online)
//   4. Server inathibitisha, action inafutwa kutoka outbox
//
// IDEMPOTENCY:
//   - Kila action ina idempotency key ya kipekee
//   - Server inakataa duplicates
//   - Hata kama acknowledgement inapotea, action haitumwi tena
//
// MATUMIZI:
//   import { offlineActions } from '../utils/offlineActions.js'
//   const post = await offlineActions.addPost(draft)
//   const comment = await offlineActions.addComment(postId, text)
//   const liked = await offlineActions.toggleLike(postId)
// ══════════════════════════════════════════════════════════════

import { outboxManager, STATUS } from './outboxManager.js'
import { contentCache } from './contentCache.js'
import { supabaseContentRepository } from '../data/repositories/supabaseContentRepository.js'
import { supabaseIdentityRepository } from '../data/repositories/supabaseIdentityRepository.js'

/* ── UUID generator ────────────────────────────────────────── */
function generateUUID() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  // Fallback kwa browsers za zamani
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0
    const v = c === 'x' ? r : (r & 0x3 | 0x8)
    return v.toString(16)
  })
}

function queuedComment(action) {
  return {
    id: `temp-${action.idempotencyKey}`,
    clientKey: action.idempotencyKey,
    userId: action.ownerId,
    mine: true,
    author: 'Wewe',
    text: action.payload.text,
    createdAt: action.createdAt,
    parentId: action.payload.parentId || null,
    queued: true,
    syncState: action.status === STATUS.FAILED ? 'failed' : 'pending',
  }
}

/* ── Offline Actions Manager ───────────────────────────────── */
export const offlineActions = {
  /**
   * Ongeza post mpya (offline-safe).
   * @param {Object} draft - Post draft
   * @param {string} draft.text - Maandishi ya post
   * @param {string} [draft.mediaUrl] - URL ya media
   * @param {string} [draft.visibility] - Visibility (public, followers, private)
   * @returns {Promise<Object>} - Post iliyoundwa (optimistic)
   */
  async addPost(draft, { ownerId, idempotencyKey = generateUUID() } = {}) {
    const text = String(draft.text || '').trim()
    if (!text || (draft.kind && draft.kind !== 'text') || draft.file || draft.spaceId || draft.mediaUrl
      || draft.pollQuestion || draft.scheduledFor || (draft.status && draft.status !== 'published')) {
      throw new Error('Bila mtandao unaweza kupanga chapisho la maandishi pekee.')
    }
    const action = await outboxManager.enqueue({
      type: 'addPost', ownerId,
      payload: { draft: { kind: 'text', text, visibility: draft.visibility || 'public' } },
      idempotencyKey, priority: 1,
    })
    return {
      id: `temp-${idempotencyKey}`, authorId: action.ownerId, text,
      kind: 'text', visibility: action.payload.draft.visibility,
      createdAt: action.createdAt, queued: true, _optimistic: true,
    }
  },

  /**
   * Ongeza comment (offline-safe).
   * @param {string} postId - Post ID
   * @param {string} text - Maandishi ya comment
   * @returns {Promise<Object>} - Comment iliyoundwa (optimistic)
   */
  async addComment(postId, text, { ownerId, parentId = null, idempotencyKey = generateUUID() } = {}) {
    const action = await outboxManager.enqueue({
      type: 'addComment', ownerId, payload: { postId, text: text.trim(), parentId },
      idempotencyKey, priority: 1,
    })
    return queuedComment(action)
  },

  async listQueuedComments(postId, ownerId) {
    const entries = await outboxManager.getQueue({ ownerId, type: 'addComment' })
    return entries.filter((entry) => entry.payload.postId === postId
      && [STATUS.PENDING, STATUS.SENDING, STATUS.FAILED].includes(entry.status)).map(queuedComment)
  },
  
  /**
   * Toggle like (offline-safe).
   * @param {string} postId - Post ID
   * @returns {Promise<boolean>} - true ikiwa liked, false ikiwa unliked
   */
  async toggleLike(postId) {
    const idempotencyKey = generateUUID()
    
    // Angalia hali ya sasa (kutoka cache au Supabase)
    const isCurrentlyLiked = await supabaseContentRepository.isLiked(postId)
    const newLikedState = !isCurrentlyLiked
    
    // Optimistic update: badilisha hali mara moja
    // (Implementation ya actual like state itategemea UI state management)
    
    // Ongeza kwenye outbox
    await outboxManager.enqueue({
      type: 'toggleLike',
      payload: { postId },
      idempotencyKey,
      priority: 1,
    })
    
    return newLikedState
  },
  
  /**
   * Toggle save/bookmark (offline-safe).
   * @param {Object|string} item - Post item au ID
   * @returns {Promise<boolean>} - true ikiwa saved, false ikiwa unsaved
   */
  async toggleSaved(item) {
    const idempotencyKey = generateUUID()
    const itemId = typeof item === 'string' ? item : item.id
    
    // Angalia hali ya sasa
    const isCurrentlySaved = await supabaseContentRepository.isSaved(itemId)
    const newSavedState = !isCurrentlySaved
    
    // Optimistic update: badilisha hali mara moja
    // (Implementation ya actual save state itategemea UI state management)
    
    // Ongeza kwenye outbox
    await outboxManager.enqueue({
      type: 'toggleSaved',
      payload: { item: typeof item === 'string' ? { id: item } : item },
      idempotencyKey,
      priority: 1,
    })
    
    return newSavedState
  },
  
  /**
   * Toggle follow (offline-safe).
   * @param {string} userId - User ID kufuata/kutoa
   * @returns {Promise<boolean>} - true ikiwa following, false ikiwa not following
   */
  async toggleFollow(userId) {
    const idempotencyKey = generateUUID()
    
    // Angalia hali ya sasa
    const isCurrentlyFollowing = await supabaseIdentityRepository.isFollowing(userId)
    const newFollowingState = !isCurrentlyFollowing
    
    // Ongeza kwenye outbox
    await outboxManager.enqueue({
      type: 'toggleFollow',
      payload: { userId, on: newFollowingState },
      idempotencyKey,
      priority: 1,
    })
    
    return newFollowingState
  },
  
  /**
   * Sasisha profile (offline-safe).
   * @param {Object} updates - Mabadiliko ya profile
   * @returns {Promise<Object>} - Profile iliyosasishwa (optimistic)
   */
  async updateProfile(updates) {
    const idempotencyKey = generateUUID()
    
    // Pata profile ya sasa
    const currentProfile = await supabaseIdentityRepository.getProfile('me')
    
    // Unda optimistic profile
    const optimisticProfile = {
      ...currentProfile,
      ...updates,
      _optimistic: true,
    }
    
    // Hifadhi kwenye cache
    await contentCache.cacheProfile(optimisticProfile)
    
    // Ongeza kwenye outbox
    await outboxManager.enqueue({
      type: 'updateProfile',
      payload: { patch: updates },
      idempotencyKey,
      priority: 1,
    })
    
    return optimisticProfile
  },
  
  /**
   * Pata takwimu za offline actions.
   * @returns {Promise<Object>}
   */
  async getStats() {
    const outboxStats = await outboxManager.count()
    const cacheStats = await contentCache.getStats()
    
    return {
      outbox: outboxStats,
      cache: cacheStats,
    }
  },
  
  /**
   * Futa actions zote zilizoshindwa (kwa testing au reset).
   * @returns {Promise<number>} - Idadi ya actions zilizofutwa
   */
  async clearFailedActions() {
    return await outboxManager.clearFailed()
  },
  
  /**
   * Jaribu tena action iliyoshindwa.
   * @param {string} actionId - Action ID
   * @returns {Promise<void>}
   */
  async retryAction(actionId) {
    await outboxManager.retryAction(actionId)
  },
}

export default offlineActions
