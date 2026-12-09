
import { generateUUID } from './transmissionProtocol.js'
import { getBluetoothTransport } from './bluetoothTransport.js'
import { getWiFiDirectTransport } from './wifiDirectTransport.js'
import { getRoutingEngine } from './routingEngine.js'
import { isDeviceTrusted, getTrustLevel, addTrustedDevice, updateDeviceLastSeen, isDeviceBlocked } from './deviceIdentity.js'
import { createMessageEnvelope, DELIVERY_STATES, TRANSPORT_TYPES, PRIORITY } from './transmissionProtocol.js'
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
  async initialize() {
    this.nodeId = (await import('./deviceIdentity.js')).then(m => m.initializeDeviceIdentity()).then(dk => dk.deviceId)
    this.running = true
    this.startCleanupInterval()
    console.log('[MultiPeerRelay] Engine initialized for node:', this.nodeId)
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

    // Check if we're blocked by sender or recipient
    if (isDeviceBlocked(envelope.senderId) || isDeviceBlocked(envelope.recipientId)) {
      return { accepted: false, reason: 'blocked' }
    }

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
      // Store for later forwarding
      return await this.storeForLater(envelope)
    }

    // Forward to next hop
    return await this.forwardToNextHop(envelope, nextHop)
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
      const transport = this.getTransportToNode(cachedPath.nextHop)
      if (transport && transport.isAvailable()) {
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
  getTransportToNode(nodeId) {
    // Check available transports to this node
    // This would check what transports are available to reach a specific node
    // For now, return the best available transport
    return {
      type: 'bluetooth', // or wifi_direct, etc.
      isAvailable: () => true
    }
  }

  /**
   * Forward message to next hop
   */
  async forwardToNextHop(envelope, nextHop) {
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
        // Store for retry
        await this.storeForLater(envelope)
        return { accepted: true, stored: true }
      }
    } catch (error) {
      console.error('[MultiPeerRelay] Forward failed:', error)
      await this.storeForLater(envelope)
      return { accepted: true, stored: true, error: error.message }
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
    const transport = this.getTransport(route.type)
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

    return await transport.send(envelope)
  }

  /**
   * Get transport instance by type
   */
  getTransport(type) {
    switch (type) {
      case 'bluetooth':
        return import('./bluetoothTransport.js').then(m => m.getBluetoothTransport())
      case 'wifi_direct':
        return import('./wifiDirectTransport.js').then(m => m.getWiFiDirectTransport())
      case 'internet':
        return Promise.resolve({ send: (env) => this.sendViaInternet(envelope) })
      default:
        return null
    }
  }

  /**
   * Store message for later forwarding
   */
  async storeForLater(envelope) {
    const messageId = envelope.messageId
    const sizeMB = JSON.stringify(envelope).length / (1024 * 1024)

    // Check storage limit
    if (this.getStorageUsedMB() + (JSON.stringify(envelope).length / (1024 * 1024)) > this.storageLimitMB) {
      await this.cleanupOldestMessages()
    }

    this.storedMessages.set(envelope.messageId, {
      envelope,
      storedAt: Date.now(),
      retryCount: 0,
      lastAttempt: Date.now()
    })

    this.relayStats.messagesStored++
    this.updateStorageStats()

    return { accepted: true, stored: true }
  }

  /**
   * Deliver message locally (we are the destination)
   */
  async deliverLocally(envelope) {
    // Deliver to local application
    if (this.onMessageReceived) {
      try {
        await this.onMessageReceived(envelope)
      } catch (error) {
        console.error('[MultiPeerRelay] Local delivery error:', error)
      }
    }

    // Send delivery acknowledgement back to sender
    await this.sendDeliveryAck(envelope)

    this.relayStats.messagesDelivered++
    return { accepted: true, delivered: true }
  }

  /**
   * Send delivery acknowledgement back through the path
   */
  async sendDeliveryAck(envelope) {
    const ackEnvelope = createMessageEnvelope({
      type: 'delivery_ack',
      originalMessageId: envelope.messageId,
      deliveredAt: new Date().toISOString(),
      deliveredTo: this.nodeId
    }, {
      contentType: 'delivery_ack',
      priority: PRIORITY.P0,
      senderId: this.nodeId,
      recipientId: envelope.senderId
    })

    // Send ack back through the path (would need path tracking)
    // For now, just log
    console.log('[MultiPeerRelay] Delivery ACK for:', envelope.messageId)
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
        this.relayStats.messagesExpired++
      } else if (age > this.messageTTL) {
        this.storedMessages.delete(envelope.messageId)
        cleaned++
        this.relayStats.messagesExpired++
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
    const now = Date.now()
    const toRetry = []

    for (const [messageId, stored] of this.storedMessages.entries()) {
      const envelope = stored.envelope
      if (now - stored.lastAttempt > 60000 && stored.retryCount < 3) { // retry after 1 minute, max 3 times
        toRetry.push(envelope)
      }
    }

    for (const envelope of toRetry) {
      await this.processRelayMessage(envelope, this.nodeId)
    }
  }

  /**
   * Handle incoming message from another node
   */
  async handleIncomingMessage(envelope, fromNodeId) {
    // Verify message integrity
    const verified = await verifyMessageIntegrity(envelope)
    if (!verified.valid) {
      return { accepted: false, reason: 'integrity_check_failed' }
    }

    // Check if we've seen this message
    if (this.storedMessages.has(envelope.messageId) || this.receivedMessageIds.has(envelope.messageId)) {
      return { accepted: false, reason: 'duplicate' }
    }

    // Process as relay message
    return await this.processRelayMessage(envelope, fromNodeId)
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