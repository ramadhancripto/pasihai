// ══════════════════════════════════════════════════════════════
// PASIHAI — SYNC ENGINE
//
// Inasimamia usawazishaji wa data kati ya local database na
// Supabase server. Inachakata outbox queue na kutuma actions
// kwa server kwa utaratibu sahihi.
//
// FEATURES:
//   - Process outbox queue (pending actions)
//   - Retry logic na exponential backoff
//   - Idempotency keys (kuzuia duplicates)
//   - Conflict detection na resolution
//   - Server acknowledgements
//   - Network status monitoring
//
// MATUMIZI:
//   import { syncEngine } from '../utils/syncEngine.js'
//   syncEngine.start() // Anza background sync
//   await syncEngine.processQueue() // Process manually
// ══════════════════════════════════════════════════════════════

import { outboxManager, STATUS } from './outboxManager.js'
import { getCurrentSession, isSupabaseLive } from '../lib/supabaseClient.js'
import { PASIHAIError, parseSupabaseError, isRetryable } from './errors.js'

/* ── Configuration ─────────────────────────────────────────── */
const CONFIG = {
  autoSync: true,              // Auto-sync wakati online
  syncInterval: 30000,         // 30 seconds kwa periodic sync

}

/* ── State ─────────────────────────────────────────────────── */
let isProcessing = false
let syncTimer = null
let isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true

/* ── Event Listeners (kwa cleanup) ─────────────────────────── */
let onlineHandler = null
let offlineHandler = null

/* ── Action handlers ───────────────────────────────────────── */
const actionHandlers = {
  // Legacy ambiguous toggles are intentionally not replayed; new offline actions
  // use desired-state operations (setLike/setSaved) so retries remain idempotent.
  async toggleLike() {
    throw new Error('Reaction ya zamani haina hali lengwa; fungua chapisho mtandaoni na chagua tena.')
  },
  async toggleSaved() {
    throw new Error('Bookmark ya zamani haina hali lengwa; fungua chapisho mtandaoni na chagua tena.')
  },
  async setLike(payload, _idempotencyKey, ownerId) {
    if (typeof payload.liked !== 'boolean') throw new Error('setLike inahitaji hali lengwa ya boolean.')
    const { supabaseContentRepository } = await import('../data/repositories/supabaseContentRepository.js')
    return supabaseContentRepository.toggleLike(payload.postId, { desired: payload.liked, expectedUserId: ownerId, skipOffline: true })
  },
  async setSaved(payload, _idempotencyKey, ownerId) {
    if (typeof payload.saved !== 'boolean') throw new Error('setSaved inahitaji hali lengwa ya boolean.')
    const { supabaseContentRepository } = await import('../data/repositories/supabaseContentRepository.js')
    return supabaseContentRepository.toggleSaved(payload.item, { desired: payload.saved, expectedUserId: ownerId, skipOffline: true })
  },
  /**
   * Ongeza comment kwenye post.
   */
  async addComment(payload, idempotencyKey, ownerId) {
    const { postId, text, parentId } = payload
    const { supabaseContentRepository } = await import('../data/repositories/supabaseContentRepository.js')
    return await supabaseContentRepository.addComment(postId, text, { idempotencyKey, parentId, expectedUserId: ownerId, skipOffline: true })
  },
  
  /**
   * Ongeza post mpya.
   */
  async addPost(payload, idempotencyKey, ownerId) {
    const { draft } = payload
    const { supabaseContentRepository } = await import('../data/repositories/supabaseContentRepository.js')
    return await supabaseContentRepository.addPost(draft, { skipOffline: true, idempotencyKey, expectedUserId: ownerId })
  },
  
  /**
   * Toggle follow user.
   */
  /**
   * Tuma ujumbe wa chat uliokwama offline (071). Key ya outbox = client_id ya ujumbe,
   * hivyo kurudia hakuundi nakala (server inarudisha safu iliyopo).
   */
  async sendChatMessage(payload, idempotencyKey, ownerId) {
    const { supabaseChatRepository } = await import('../data/repositories/supabaseChatRepository.js')
    return await supabaseChatRepository.sendMessage(payload.convId, { text: payload.text, replyToId: payload.replyToId, clientId: idempotencyKey, expectedUserId: ownerId })
  },

  async toggleFollow(payload, idempotencyKey, ownerId) {
    const { userId, on } = payload
    const { supabaseIdentityRepository } = await import('../data/repositories/supabaseIdentityRepository.js')
    const res = await supabaseIdentityRepository.toggleFollow(userId, on, { idempotencyKey, expectedUserId: ownerId, skipOffline: true })
    // Kushindwa hakuondolewi kwenye outbox kimya kimya: kurusha kosa kunafanya action ijaribiwe tena.
    if (res?.state === 'error') throw new Error('toggleFollow haikufanikiwa kwenye server')
    return res
  },
  
  /**
   * Sasisha profile.
   */
  async updateProfile(payload, idempotencyKey, ownerId) {
    const { patch } = payload
    const { supabaseIdentityRepository } = await import('../data/repositories/supabaseIdentityRepository.js')
    return await supabaseIdentityRepository.updateProfile(patch, { idempotencyKey, expectedUserId: ownerId, skipOffline: true })
  },
  
  /**
   * Ficha post (hide).
   */
  async hideItem(payload, idempotencyKey) {
    const { itemId } = payload
    const { supabaseContentRepository } = await import('../data/repositories/supabaseContentRepository.js')
    return await supabaseContentRepository.hideItem(itemId, { skipOffline: true, idempotencyKey })
  },
  
  /**
   * Ripoti post (report).
   */
  async reportItem(payload, idempotencyKey) {
    const { itemId, reason } = payload
    const { supabaseContentRepository } = await import('../data/repositories/supabaseContentRepository.js')
    return await supabaseContentRepository.reportItem(itemId, reason, { skipOffline: true, idempotencyKey })
  },
}

function notifyOutboxChange(status) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('pasihai-outbox-updated', { detail: { status } }))
}

/* ── Sync Engine ───────────────────────────────────────────── */
export const syncEngine = {
  /**
   * Anza background sync (auto-sync wakati online).
   */
  start() {
    if (!CONFIG.autoSync || syncTimer) return
    isOnline = typeof navigator === 'undefined' || navigator.onLine !== false
    
    // Monitor network status (na named functions kwa cleanup)
    if (typeof window !== 'undefined') {
      // Ondoa listeners za zamani kama zipo (kuzuia duplicates)
      if (onlineHandler) {
        window.removeEventListener('online', onlineHandler)
      }
      if (offlineHandler) {
        window.removeEventListener('offline', offlineHandler)
      }
      
      // Unda handlers mpya (tumia syncEngine moja kwa moja badala ya 'this')
      onlineHandler = () => {
        isOnline = true
        console.log('[SyncEngine] Online — kuanza sync')
        syncEngine.processQueue()
      }
      
      offlineHandler = () => {
        isOnline = false
        console.log('[SyncEngine] Offline — kusimamisha sync')
      }
      
      // Sajili handlers
      window.addEventListener('online', onlineHandler)
      window.addEventListener('offline', offlineHandler)
    }
    
    // Periodic sync
    if (syncTimer) clearInterval(syncTimer)
    syncTimer = setInterval(() => {
      if (isOnline && isSupabaseLive) {
        syncEngine.processQueue()
      }
    }, CONFIG.syncInterval)
    
    void syncEngine.processQueue()
  },
  
  /**
   * Simamisha background sync na kusafisha resources.
   */
  stop() {
    // Safisha timer
    if (syncTimer) {
      clearInterval(syncTimer)
      syncTimer = null
    }
    
    // Ondoa event listeners (kuzuia memory leak)
    if (typeof window !== 'undefined') {
      if (onlineHandler) {
        window.removeEventListener('online', onlineHandler)
        onlineHandler = null
      }
      if (offlineHandler) {
        window.removeEventListener('offline', offlineHandler)
        offlineHandler = null
      }
    }
    
    console.log('[SyncEngine] Imesimama (resources zimesafishwa)')
  },
  
  /**
   * Chakata outbox queue na kutuma actions kwa server.
   * @returns {Promise<Object>} - { processed, succeeded, failed }
   */
  async processQueue() {
    if (isProcessing) {
      console.log('[SyncEngine] Tayari inachakata — kuruka')
      return { processed: 0, succeeded: 0, failed: 0 }
    }
    
    if (!isSupabaseLive) {
      console.log('[SyncEngine] Mock mode — hakuna sync')
      return { processed: 0, succeeded: 0, failed: 0 }
    }
    
    if (!isOnline) {
      console.log('[SyncEngine] Offline — hakuna sync')
      return { processed: 0, succeeded: 0, failed: 0 }
    }
    
    isProcessing = true
    const stats = { processed: 0, succeeded: 0, failed: 0 }
    
    try {
      const drain = async () => {
        const ownerId = (await getCurrentSession())?.user?.id
        if (!ownerId) return
        // Without recorded ownership a legacy action cannot safely be replayed.
        await outboxManager.recoverStuckActions(60000, ownerId)
        // getQueue returns the authoritative priority-then-age order; do not override it here.
        const actions = await outboxManager.getQueue({ ownerId })
        for (const action of actions) {
          if (!isOnline || (await getCurrentSession())?.user?.id !== ownerId) break
          if (action.status === STATUS.SENDING) break
          if (action.status === STATUS.FAILED && !outboxManager.shouldRetry(action)) {
            if (outboxManager.hasRetriesRemaining(action)) break
            continue
          }
          if (![STATUS.PENDING, STATUS.FAILED].includes(action.status)) continue
          stats.processed++
          try {
            await this.processAction(action)
            stats.succeeded++
          } catch {
            stats.failed++
            // Preserve order across connectivity failures.
            const failed = await outboxManager.getAction(action.id)
            if (!failed || failed.status === STATUS.SENDING || outboxManager.hasRetriesRemaining(failed)) break
          }
        }
      }
      const locks = globalThis.navigator?.locks
      if (locks) await locks.request('pasihai-server-outbox', { ifAvailable: true }, (lock) => lock ? drain() : undefined)
      else await drain()

      console.log(`[SyncEngine] Imekamilika: ${stats.succeeded}/${stats.processed} succeeded`)
    } catch (err) {
      console.error('[SyncEngine] Hitilafu:', err)
    } finally {
      isProcessing = false
    }
    
    return stats
  },
  
  /**
   * Chakata action moja.
   * @param {Object} action - Action kutoka outbox
   * @returns {Promise<any>} - Result ya action
   */
  async processAction(action) {
    const { id, type, payload, idempotencyKey, ownerId } = action
    if (!ownerId || (await getCurrentSession())?.user?.id !== ownerId) {
      throw new Error('Akaunti ya kitendo hiki haijaingia.')
    }
    try {
      await outboxManager.updateStatus(id, STATUS.SENDING)
      const handler = Object.hasOwn(actionHandlers, type) && actionHandlers[type]
      if (!handler) throw new Error(`Handler haijapatikana kwa action type: ${type}`)
      const result = await handler(payload, idempotencyKey, ownerId)
      if (result == null || result?.queued || result?._optimistic || result?.state === 'error') {
        throw new Error('Server haikuthibitisha kitendo hiki.')
      }

      // Two-phase commit: weka SENT_TO_SERVER kwanza, kisha futa
      // Hii inazuia duplicate submission kama remove() inashindwa
      await outboxManager.updateStatus(id, STATUS.SENT_TO_SERVER)
      
      // Jaribu kufuta action kutoka outbox
      try {
        await outboxManager.remove(id)
        // Kama imefanikiwa, weka status kuwa SENT (au tayari imefutwa)
      } catch (removeError) {
        // Kama remove inashindwa, action itabaki na status SENT_TO_SERVER
        // Sync engine haitaituma tena (inachuja SENT_TO_SERVER)
        console.warn(`[SyncEngine] Action ${id} imetumwa lakini imeshindwa kufutwa kutoka outbox — itabaki na SENT_TO_SERVER`)
      }
      
      notifyOutboxChange(STATUS.SENT_TO_SERVER)
      return result
    } catch (err) {
      try {
        const parsed = err instanceof PASIHAIError ? err : parseSupabaseError(err, `sync:${type}`)
        const retryable = isRetryable(parsed) || ['NETWORK', 'retryable_fetch_error'].includes(err?.code)
        await outboxManager.updateStatus(id, STATUS.FAILED, parsed.message, { retryable })
        notifyOutboxChange(STATUS.FAILED)
      } catch (statusError) {
        // Preserve the action. A subsequent drain can recover an interrupted send.
        console.error(`[SyncEngine] Could not update outbox action ${id}:`, statusError)
      }

      throw err
    }
  },
  
  /**
   * Pata status ya sync engine.
   * @returns {Object} - { isProcessing, isOnline, queueStats }
   */
  async getStatus() {
    const queueStats = await outboxManager.count()
    return {
      isProcessing,
      isOnline,
      isLiveMode: isSupabaseLive,
      queue: queueStats,
    }
  },
  
  /**
   * Jaribu tena action iliyoshindwa.
   * @param {string} actionId - ID ya action
   */
  async retryAction(actionId) {
    const action = await outboxManager.getAction(actionId)
    if (!action) {
      throw new Error(`Action ${actionId} haipatikani`)
    }
    
    if (action.status !== STATUS.FAILED) {
      throw new Error(`Action ${actionId} si failed (status: ${action.status})`)
    }
    
    if (!action.ownerId || (await getCurrentSession())?.user?.id !== action.ownerId) {
      throw new Error('Akaunti ya kitendo hiki haijaingia.')
    }
    await outboxManager.updateStatus(actionId, STATUS.PENDING, null, { resetRetries: true })
    return this.processQueue()
  },
  
  /**
   * Futa actions zote zilizotumwa.
   */
  async clearSent() {
    const count = await outboxManager.clearSent()
    console.log(`[SyncEngine] Imefuta sent actions ${count}`)
    return count
  },
  
  /**
   * Futa actions zote zilizoshindwa.
   */
  async clearFailed() {
    const count = await outboxManager.clearFailed()
    console.log(`[SyncEngine] Imefuta failed actions ${count}`)
    return count
  },
}

export default syncEngine
