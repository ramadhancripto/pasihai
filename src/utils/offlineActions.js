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
//   const liked = await offlineActions.toggleLike(postId, desiredState)
// ══════════════════════════════════════════════════════════════

import { outboxManager, STATUS } from './outboxManager.js'
import { contentCache } from './contentCache.js'
import { getCurrentSession, isSupabaseLive } from '../lib/supabaseClient.js'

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

async function currentOwnerId() {
  if (!isSupabaseLive) throw new Error('Outbox ya akaunti inahitaji Supabase live mode.')
  const session = await getCurrentSession()
  if (!session?.user?.id) throw new Error('Ingia mtandaoni angalau mara moja kabla ya kuhifadhi kitendo offline.')
  return session.user.id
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
   * Queue an explicit desired like state for idempotent replay.
   * @param {string} postId - Post ID
   * @param {boolean} liked - Target state, not a toggle to replay later
   * @returns {Promise<Object>} - queued desired state
   */
  async toggleLike(postId, liked) {
    if (!postId || typeof liked !== 'boolean') {
      throw new Error('Hali lengwa ya like inahitajika ili kuzuia replay ya toggle isiyo salama.')
    }
    const ownerId = await currentOwnerId()
    const idempotencyKey = generateUUID()
    await outboxManager.enqueue({
      type: 'setLike',
      ownerId,
      payload: { postId, liked },
      idempotencyKey,
      priority: 1,
    })
    return { postId, liked, queued: true, idempotencyKey }
  },
  
  /**
   * Queue an explicit desired bookmark state for idempotent replay.
   * @param {Object|string} item - Post item au ID
   * @param {boolean} saved - Target state, not a toggle to replay later
   * @returns {Promise<Object>} - queued desired state
   */
  async toggleSaved(item, saved) {
    const itemId = typeof item === 'string' ? item : item?.id
    if (!itemId || typeof saved !== 'boolean') {
      throw new Error('Hali lengwa ya bookmark inahitajika ili kuzuia replay ya toggle isiyo salama.')
    }
    const ownerId = await currentOwnerId()
    const idempotencyKey = generateUUID()
    await outboxManager.enqueue({
      type: 'setSaved',
      ownerId,
      payload: { item: typeof item === 'string' ? { id: item } : item, saved },
      idempotencyKey,
      priority: 1,
    })
    return { itemId, saved, queued: true, idempotencyKey }
  },
  
  /**
   * Queue an explicit desired follow state for idempotent replay.
   * @param {string} userId - User ID kufuata/kutoa
   * @param {boolean} following - Target state
   * @returns {Promise<Object>} - queued desired state
   */
  async toggleFollow(userId, following) {
    if (!userId || typeof following !== 'boolean') {
      throw new Error('Hali lengwa ya kufuata inahitajika ili kuzuia replay ya toggle isiyo salama.')
    }
    const ownerId = await currentOwnerId()
    const idempotencyKey = generateUUID()
    await outboxManager.enqueue({
      type: 'toggleFollow',
      ownerId,
      payload: { userId, on: following },
      idempotencyKey,
      priority: 1,
    })
    return { userId, following, state: 'queued', queued: true, idempotencyKey }
  },
  
  /**
   * Sasisha profile (offline-safe).
   * @param {Object} updates - Mabadiliko ya profile
   * @returns {Promise<Object>} - Profile iliyosasishwa (optimistic)
   */
  async updateProfile(updates) {
    if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
      throw new Error('Mabadiliko ya wasifu si sahihi.')
    }
    const allowed = new Set(['displayName', 'name', 'bio', 'location', 'avatarTone', 'avatarUrl', 'category'])
    const safeUpdates = Object.fromEntries(Object.entries(updates).filter(([key]) => allowed.has(key)))
    if (!Object.keys(safeUpdates).length) throw new Error('Hakuna mabadiliko salama ya wasifu ya kuhifadhi offline.')
    const ownerId = await currentOwnerId()
    const idempotencyKey = generateUUID()
    const currentProfile = await contentCache.getProfile(ownerId).catch(() => null)
    const localPatch = {
      ...safeUpdates,
      ...(safeUpdates.displayName !== undefined ? { name: safeUpdates.displayName } : {}),
    }
    const optimisticProfile = {
      ...(currentProfile || {}),
      id: ownerId,
      userId: ownerId,
      ...localPatch,
      _optimistic: true,
      _queued: true,
      queued: true,
    }

    await contentCache.cacheProfile(optimisticProfile)
    await outboxManager.enqueue({
      type: 'updateProfile',
      ownerId,
      payload: { patch: safeUpdates },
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
