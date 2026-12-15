
import { generateUUID } from './transmissionProtocol.js'
import { getBluetoothTransport, getWiFiDirectTransport } from './transportInterfaces.js'
import { getRoutingEngine } from './routingEngine.js'
import { initializeDeviceIdentity, isDeviceTrusted, getTrustLevel, addTrustedDevice, updateDeviceLastSeen, isDeviceBlocked } from './deviceIdentity.js'
import { outboxManager } from './outboxManager.js'

/**
 * PASIHAI — MULTI-PEER STORE-AND-FORWARD RELAY ENGINE
 *
 * Implements multi-hop message forwarding through intermediary devices.
 * Supports A → B → C → D style message forwarding where intermediate
 * devices temporarily store and forward messages.
 */

const MAX_HOPS = 5
const MESSAGE_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours
const RELAY_STORAGE_LIMIT_MB = 50
const RELAY_CLEANUP_INTERVAL_MS = 60 * 60 * 1000 // 1 hour
const RELAY_STORAGE_CLEANUP_THRESHOLD = 0.9 // 90% capacity

const RELAY_MESSAGE_TYPES = {
  FORWARD: 'relay_forward',
  FORWARD_ACK: 'relay_forward_ack',
  STORE: 'relay_store',
  STORE_ACK: 'relay_store_ack',
  DELIVERY_NOTIFICATION: 'delivery_notification',
  PATH_REQUEST: 'path_request',
  PATH_RESPONSE: 'path_response'
}

class MultiPeerRelayEngine {
  constructor() {
    this.nodeId = null
    this.deviceKeys = null
    this.initialized = false
    this.receivedMessageIds = new Set()
    this.relayEnabled = false
    this.maxHops = MAX_HOPS
    this.messageTTL = MESSAGE_TTL_MS
    this.storageLimitMB = RELAY_STORAGE_LIMIT_MB
    this.cleanupInterval = null
    this.storedMessages = new Map() // messageId -> stored message
    this.forwardingQueue = new Map() // messageId -> {target, nextHop, attempts}
    this.pathCache = new Map() // destination -> {nextHop, hops, timestamp}
    this.relayStats = {
      messagesReceived: 0,
      messagesForwarded: 0,
      messagesStored: 0,
      messagesDelivered: 0,
      messagesExpired: 0,
      storageUsedMB: 0
    }
    this.running = false
    this.cleanupInterval = null
    this.forwardingInProgress = new Set()
  }

  /**
   * Initialize the relay engine
   */
  async initialize(deviceKeys = null) {
    if (this.initialized) return true
    this.deviceKeys = deviceKeys || await initializeDeviceIdentity()
    this.nodeId = this.deviceKeys?.deviceId || null
    if (!this.nodeId) throw new Error('Relay identity haikuweza kuthibitishwa; relay imebaki imezimwa.')
    this.running = true
    this.initialized = true
    this.startCleanupInterval()
    console.log('[MultiPeerRelay] Engine initialized for node identity.')
    return true
  }

  /**
   * Start cleanup interval for expired messages
   */
  startCleanupInterval() {
    if (this.cleanupInterval) return
    this.cleanupInterval = setInterval(() => this.cleanupExpiredMessages(), 60 * 60 * 1000) // 1 hour
  }

  /**
   * Stop cleanup interval
   */
  stopCleanupInterval() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval)
      this.cleanupInterval = null
    }
  }

  /**
   * Enable or disable relay functionality
   */
  setRelayEnabled(enabled) {
    this.relayEnabled = enabled
    console.log('[MultiPeerRelay] Relay', enabled ? 'enabled' : 'disabled')
  }

  /**
   * Check if we can relay messages
   */
  canRelay() {
    return this.running && this.relayEnabled
  }

  /**
   * Process incoming relay message
   */
  async processRelayMessage(envelope, fromNodeId) {
    if (!this.canRelay()) {
      return { accepted: false, reason: 'relay_disabled' }
    }
    if (!envelope?.messageId || !envelope?.senderId || !envelope?.recipientId || !envelope?.payload || !envelope?.delivery) {
      return { accepted: false, reason: 'invalid_envelope' }
    }
    if (!fromNodeId || !(await isDeviceTrusted(fromNodeId))) {
      return { accepted: false, reason: 'untrusted_sender' }
    }

    // Check if we're the destination
    if (envelope.recipientId === this.nodeId) {
      return await this.deliverLocally(envelope)
    }

    // Check TTL and hop count
    if (envelope.delivery.hopCount >= this.maxHops) {
      return { accepted: false, reason: 'max_hops_exceeded' }
    }

    if (envelope.delivery.ttl && Date.now() > new Date(envelope.metadata.expiresAt).getTime()) {
      return { accepted: false, reason: 'expired' }
    }

    // Check if we've already seen this message
    if (this.storedMessages.has(envelope.messageId)) {
      return { accepted: false, reason: 'duplicate' }
    }

    // Check if we're blocked by sender or recipient. These lookups are async; do not treat their Promises as booleans.
    const senderBlocked = await isDeviceBlocked(envelope.senderId)
    const recipientBlocked = await isDeviceBlocked(envelope.recipientId)
    if (senderBlocked || recipientBlocked) return { accepted: false, reason: 'blocked' }

    // Check storage capacity
    if (this.getStorageUsedMB() >= this.storageLimitMB) {
      await this.cleanupOldestMessages()
      if (this.getStorageUsedMB() >= this.storageLimitMB) {
        return { accepted: false, reason: 'storage_full' }
      }
    }

    // Determine next hop
    const nextHop = await this.determineNextHop(envelope)
    if (!nextHop) {
      // Store for later forwarding; the retry gate re-checks this sender.
      return await this.storeForLater(envelope, fromNodeId)
    }

    // Forward to next hop
    return await this.forwardToNextHop(envelope, nextHop, fromNodeId)
  }

  /**
   * Determine next hop for message
   */
  async determineNextHop(envelope) {
    const destination = envelope.recipientId

    // Check path cache
    const cachedPath = this.pathCache.get(envelope.recipientId)
    if (cachedPath && Date.now() - cachedPath.timestamp < 300000) { // 5 min cache
      // Verify next hop is still available
      const transport = await this.getTransportToNode(cachedPath.nextHop)
      if (transport?.isSupported?.()
        && transport?.isTransportReady?.() === true
        && transport?.isConnected?.()) {
        return cachedPath.nextHop
      }
    }

    // Find route using routing engine
    const routingEngine = await import('./routingEngine.js').then(m => m.getRoutingEngine())
    const route = routingEngine.selectRoute({
      type: 'message',
      size: 100,
      urgency: 'normal',
      recipientId: envelope.recipientId
    })

    if (route.route) {
      // Cache the path
      this.pathCache.set(envelope.recipientId, {
        nextHop: route.type,
        hops: 1,
        timestamp: Date.now()
      })
      return route.type
    }

    return null
  }

  /**
   * Get available transport to a specific node
   */
  async getTransportToNode(type) {
    try {
      const transport = type === 'bluetooth'
        ? await getBluetoothTransport()
        : type === 'wifi_direct'
          ? await getWiFiDirectTransport()
          : null
      if (!transport?.isSupported?.() || transport.isTransportReady?.() !== true || !transport.isConnected?.()) return null
      return transport
    } catch {
      return null
    }
  }

  /**
   * Forward message to next hop
   */
  async forwardToNextHop(envelope, nextHop, fromNodeId = null) {
    const messageId = envelope.messageId
    const forwardId = `fwd_${generateUUID()}`

    // Update envelope for forwarding
    envelope.delivery.hopCount++
    envelope.delivery.route = 'multi_peer'
    envelope.delivery.hopHistory.push({
      nodeId: this.nodeId,
      timestamp: new Date().toISOString(),
      action: 'forwarded',
      nextHop
    })

    // Store forwarding state
    this.forwardingQueue.set(envelope.messageId, {
      target: envelope.recipientId,
      nextHop,
      attempts: 0,
      forwardId,
      timestamp: Date.now()
    })

    try {
      // Send to next hop via appropriate transport
      const sent = await this.sendViaTransport(nextHop, envelope)
      if (sent) {
        this.relayStats.messagesForwarded++
        this.forwardingQueue.delete(envelope.messageId)
        return { accepted: true, forwarded: true, nextHop }
      } else {
        // The queue is memory-only today; report that it is not durable.
        return { ...(await this.storeForLater(envelope, fromNodeId)), error: 'transport_not_confirmed' }
      }
    } catch (error) {
      console.error('[MultiPeerRelay] Forward failed:', error)
      return { ...(await this.storeForLater(envelope, fromNodeId)), error: error.message }
    }
  }

  /**
   * Send message via appropriate transport
   */
  async sendViaTransport(targetNodeId, envelope) {
    // Get routing engine to select best transport
    const routingEngine = await import('./routingEngine.js').then(m => m.getRoutingEngine())
    const route = routingEngine.selectRoute({
      type: 'message',
      size: JSON.stringify(envelope).length,
      urgency: 'normal',
      recipientId: envelope.recipientId
    })

    if (!route.route) {
      throw new Error('No available transport')
    }

    // Send via appropriate transport
    const transport = await this.getTransport(route.type)
    if (!transport) {
      throw new Error(`Transport ${route.type} not available`)
    }

    const envelopeWithRoute = {
      ...envelope,
      delivery: {
        ...envelope.delivery,
        route: transport.type
      }
    }

    return await transport.send(envelopeWithRoute)
  }

  /**
   * Get transport instance by type
   */
  async getTransport(type) {
    switch (type) {
      case 'bluetooth': {
        const adapter = await getBluetoothTransport()
        return {
          type,
          isAvailable: () => adapter.isSupported()
            && adapter.isTransportReady?.() === true
            && adapter.isConnected(),
          send: (env) => adapter.sendMessage(env),
        }
      }
      case 'wifi_direct': {
        const adapter = await getWiFiDirectTransport()
        return {
          type,
          isAvailable: () => adapter.isSupported()
            && adapter.isTransportReady?.() === true
            && adapter.isConnected(),
          send: (env) => adapter.sendMessage(env),
        }
      }
      case 'internet':
        return {
          type,
          isAvailable: () => false,
          send: async () => {
            const error = new Error('Internet relay route haijaunganishwa; tumia chatService kwa ujumbe wa mtandaoni.')
            error.code = 'LIVE_NOT_IMPLEMENTED'
            throw error
          },
        }
      default:
        return null
    }
  }

  /**
   * Store message for later forwarding
   */
  async storeForLater(envelope, fromNodeId = null) {
    const messageId = envelope.messageId
    const sizeMB = JSON.stringify(envelope).length / (1024 * 1024)

    // The store-and-forward map is ephemeral. Do not exceed its configured in-memory cap.
    if (this.getStorageUsedMB() + sizeMB > this.storageLimitMB) {
      await this.cleanupOldestMessages()
      if (this.getStorageUsedMB() + sizeMB > this.storageLimitMB) {
        return { accepted: false, storedInMemory: false, durable: false, reason: 'storage_full' }
      }
    }

    this.storedMessages.set(envelope.messageId, {
      envelope,
      fromNodeId,
      storedAt: Date.now(),
      retryCount: 0,
      lastAttempt: Date.now(),
    })

    this.relayStats.messagesStored++
    this.updateStorageStats()

    return { accepted: false, storedInMemory: true, durable: false, reason: 'persistent_relay_queue_unavailable' }
  }

  /**
   * Deliver message locally (we are the destination)
   */
  async deliverLocally(envelope) {
    if (typeof this.onMessageReceived !== 'function') {
      return { accepted: false, delivered: false, reason: 'local_handler_unavailable' }
    }
    try {
      await this.onMessageReceived(envelope)
    } catch (error) {
      console.error('[MultiPeerRelay] Local delivery error:', error)
      return { accepted: false, delivered: false, reason: 'local_delivery_failed' }
    }

    this.relayStats.messagesDelivered++
    const acknowledgement = await this.sendDeliveryAck(envelope)
    return { accepted: true, deliveredToLocal: true, acknowledged: acknowledgement.acknowledged }
  }

  /** No end-to-end acknowledgement route is implemented; never simulate one. */
  async sendDeliveryAck(envelope) {
    return {
      acknowledged: false,
      reason: 'acknowledgement_route_unavailable',
      messageId: envelope?.messageId || null,
    }
  }

  /**
   * Clean up expired messages
   */
  async cleanupExpiredMessages() {
    const now = Date.now()
    let cleaned = 0

    for (const [messageId, stored] of this.storedMessages.entries()) {
      const envelope = stored.envelope
      const age = Date.now() - stored.storedAt

      if (envelope.metadata.expiresAt && new Date(envelope.metadata.expiresAt).getTime() < Date.now()) {
        this.storedMessages.delete(envelope.messageId)
        cleaned++
      } else if (age > this.messageTTL) {
        this.storedMessages.delete(envelope.messageId)
        cleaned++
      }
    }

    if (cleaned > 0) {
      console.log(`[MultiPeerRelay] Cleaned up ${cleaned} expired messages`)
      this.updateStorageStats()
    }

    this.relayStats.messagesExpired += cleaned
  }

  /**
   * Clean up oldest messages when storage is full
   */
  async cleanupOldestMessages() {
    const entries = Array.from(this.storedMessages.entries())
      .sort((a, b) => a[1].storedAt - b[1].storedAt)

    // Remove oldest 10% or until under 80% capacity
    const targetSize = this.storageLimitMB * 1024 * 1024 * 0.8
    let currentSize = this.getStorageUsedBytes()
    let removed = 0

    for (const [messageId, stored] of entries) {
      if (currentSize <= targetSize) break
      const size = JSON.stringify(stored.envelope).length
      this.storedMessages.delete(messageId)
      currentSize -= size
      removed++
    }

    this.updateStorageStats()
    console.log(`[MultiPeerRelay] Cleaned up ${removed} oldest messages`)
  }

  /**
   * Get storage used in MB
   */
  getStorageUsedMB() {
    return this.getStorageUsedBytes() / (1024 * 1024)
  }

  getStorageUsedBytes() {
    let bytes = 0
    for (const [, stored] of this.storedMessages) {
      bytes += JSON.stringify(stored.envelope).length
    }
    return bytes
  }

  updateStorageStats() {
    this.relayStats.storageUsedMB = this.getStorageUsedMB()
  }

  /**
   * Retry forwarding stored messages
   */
  async retryStoredMessages() {
    if (!this.canRelay()) return 0
    const now = Date.now()
    const due = [...this.storedMessages.entries()]
      .filter(([, stored]) => now - stored.lastAttempt > 60000 && stored.retryCount < 3)
    let retried = 0

    for (const [messageId, stored] of due) {
      this.storedMessages.delete(messageId)
      try {
        const result = await this.processRelayMessage(stored.envelope, stored.fromNodeId)
        if (result?.storedInMemory || !result?.accepted) {
          const retained = this.storedMessages.get(messageId) || stored
          this.storedMessages.set(messageId, {
            ...retained,
            envelope: stored.envelope,
            fromNodeId: stored.fromNodeId,
            retryCount: stored.retryCount + 1,
            lastAttempt: now,
          })
        }
        retried++
      } catch {
        this.storedMessages.set(messageId, { ...stored, retryCount: stored.retryCount + 1, lastAttempt: now })
      }
    }
    this.updateStorageStats()
    return retried
  }

  /**
   * Handle incoming message from another node
   */
  async handleIncomingMessage(envelope) {
    if (!envelope || typeof envelope !== 'object' || !envelope.messageId || !envelope.payload) {
      return { accepted: false, reason: 'invalid_envelope' }
    }
    // The current protocol has no sender-signature verifier for peer envelopes.
    // Reject instead of treating a payload hash or claimed sender ID as identity proof.
    return { accepted: false, reason: 'secure_identity_verification_unavailable' }
  }

  /**
   * Start the relay engine
   */
  start() {
    this.running = true
    // Relay HAIWASHWI kiotomatiki: mtumiaji lazima atoe ridhaa kwa uwazi
    // kupitia setRelayEnabled(true). (Hapo awali start() iliiwasha bila ridhaa.)
    console.log('[MultiPeerRelay] Engine started')
  }

  /**
   * Stop the relay engine
   */
  stop() {
    this.running = false
    this.relayEnabled = false
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval)
      this.cleanupInterval = null
    }
    console.log('[MultiPeerRelay] Engine stopped')
  }

  /**
   * Get relay statistics
   */
  getStats() {
    return {
      ...this.relayStats,
      storedMessages: this.storedMessages.size,
      queuedForForwarding: this.forwardingQueue.size,
      pathCacheSize: this.pathCache.size,
      storageUsedMB: this.getStorageUsedMB(),
      relayEnabled: this.relayEnabled,
      running: this.running
    }
  }

  /**
   * Set message handler for local delivery
   */
  onMessageReceived(handler) {
    this.onMessageReceived = handler
  }

  /**
   * Shutdown
   */
  shutdown() {
    this.stop()
    this.storedMessages.clear()
    this.forwardingQueue.clear()
    this.pathCache.clear()
    this.receivedMessageIds.clear()
  }
}

let multiPeerRelayInstance = null

export function getMultiPeerRelay() {
  if (!multiPeerRelayInstance) {
    multiPeerRelayInstance = new MultiPeerRelayEngine()
  }
  return multiPeerRelayInstance
}

export function createMultiPeerRelay() {
  return new MultiPeerRelayEngine()
}

export default MultiPeerRelayEngine