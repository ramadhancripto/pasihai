
import { generateUUID } from './transmissionProtocol.js'
import { getRoutingEngine } from './routingEngine.js'
import { getMultiPeerRelay } from './multiPeerRelay.js'
import { getBluetoothTransport } from './bluetoothTransport.js'
import { getWiFiDirectTransport } from './wifiDirectTransport.js'
import { outboxManager } from './outboxManager.js'
import { contentCache } from './contentCache.js'
import { contentSharingIndex } from './contentSharingIndex.js'
import { syncEngine } from './syncEngine.js'
import { isDeviceTrusted, getTrustLevel, addTrustedDevice, updateDeviceLastSeen, isDeviceBlocked } from './deviceIdentity.js'
import { createMessageEnvelope, DELIVERY_STATES, TRANSPORT_TYPES, PRIORITY } from './transmissionProtocol.js'

/**
 * PASIHAI — OFFLINE ENGINE ORCHESTRATOR
 *
 * Main entry point for offline communication capabilities.
 * Integrates all offline components into a unified engine.
 */

export class OfflineEngine {
  constructor() {
    this.initialized = false
    this.running = false
    this.components = {
      database: null,
      outbox: null,
      sync: null,
      cache: null,
      sharingIndex: null,
      routing: null,
      relay: null,
      bluetooth: null,
      wifiDirect: null
    }
    this.eventHandlers = new Map()
    this.initialized = false
  }

  /**
   * Initialize the offline engine
   */
  async initialize() {
    if (this.initialized) return true

    try {
      console.log('[OfflineEngine] Initializing...')

      // Initialize core components
      this.components.database = await import('./localDatabase.js').then(m => m.localDb)
      await this.components.database.open()

      this.components.outbox = await import('./outboxManager.js').then(m => m.outboxManager)
      this.components.sync = await import('./syncEngine.js').then(m => m.syncEngine)
      this.components.cache = await import('./contentCache.js').then(m => m.contentCache)
      this.components.sharingIndex = await import('./contentSharingIndex.js').then(m => m.contentSharingIndex)
      this.components.routing = await import('./routingEngine.js').then(m => m.getRoutingEngine())
      this.components.relay = await import('./multiPeerRelay.js').then(m => m.getMultiPeerRelay())

      // Initialize transports
      const bluetoothTransport = await import('./bluetoothTransport.js').then(m => m.getBluetoothTransport())
      const wifiDirectTransport = await import('./wifiDirectTransport.js').then(m => m.getWiFiDirectTransport())

      this.components.bluetooth = bluetoothTransport
      this.components.wifiDirect = wifiDirectTransport

      // Initialize components
      await this.components.relay.initialize()
      this.components.routing.registerTransport('bluetooth', {
        type: 'bluetooth',
        send: (envelope) => this.components.bluetooth.sendMessage(envelope),
        isAvailable: () => bluetoothTransport.isSupported() && bluetoothTransport.isConnected(),
        getAvailability: () => bluetoothTransport.getConnectionInfo(),
        maxPayload: 512,
        supportedTypes: ['message'],
        priority: 10,
        costPerByte: 0,
        latency: 100,
        reliability: 0.8
      })

      this.components.routing.registerTransport('wifi_direct', {
        type: 'wifi_direct',
        send: (envelope) => this.components.wifiDirect.sendMessage(envelope),
        isAvailable: () => this.components.wifiDirect.isSupported() && this.components.wifiDirect.isConnected(),
        getAvailability: () => this.components.wifiDirect.getConnectionInfo(),
        maxPayload: 64 * 1024,
        supportedTypes: ['message', 'file'],
        priority: 8,
        costPerByte: 0,
        latency: 50,
        reliability: 0.9
      })

      this.components.routing.registerTransport('internet', {
        type: 'internet',
        send: (envelope) => this.sendViaInternet(envelope),
        isAvailable: () => navigator.onLine,
        getAvailability: () => ({ available: navigator.onLine }),
        maxPayload: 50 * 1024 * 1024,
        supportedTypes: ['message', 'post', 'image', 'video', 'audio', 'file'],
        priority: 10,
        costPerByte: 0.001,
        latency: 100,
        reliability: 0.99
      })

      // Initialize relay
      await this.components.relay.initialize()

      // Set up message handler for relay
      this.components.relay.onMessageReceived(this.handleIncomingMessage.bind(this))

      // Register transport availability listeners
      // Transport listeners are registered by their transport adapters.

      this.initialized = true
      console.log('[OfflineEngine] Initialized successfully')
      return true
    } catch (error) {
      console.error('[OfflineEngine] Initialization failed:', error)
      throw error
    }
  }

  /**
   * Start the offline engine
   */
  async start() {
    if (!this.initialized) {
      await this.initialize()
    }

    if (this.running) return true

    this.running = true
    this.components.sync.start()
    this.components.relay.start()

    // Set up periodic sync
    this.syncInterval = setInterval(() => {
      if (navigator.onLine) {
        this.components.sync.processQueue()
      }
    }, 30000)

    console.log('[OfflineEngine] Started')
    return true
  }

  /**
   * Stop the offline engine
   */
  stop() {
    this.running = false
    if (this.syncInterval) {
      clearInterval(this.syncInterval)
      this.syncInterval = null
    }
    this.components.sync.stop()
    this.components.relay.stop()
    console.log('[OfflineEngine] Stopped')
  }

  /**
   * Send a message through the offline engine
   */
  async sendMessage(envelope) {
    if (!this.initialized) {
      await this.initialize()
    }

    // Route through routing engine
    // Kumbuka: routing iko ndani ya this.components (hapo awali this.routing
    // haikuwepo, hivyo sendMessage ilitupa TypeError kila mara).
    const routing = this.components.routing
    if (!routing) {
      throw new Error('Routing engine is not initialized')
    }
    const routeResult = routing.selectRoute(envelope)

    if (!routeResult || !routeResult.route) {
      throw new Error('No available transport for message')
    }

    // Send via selected transport
    return await routeResult.route.send(envelope)
  }

  /**
   * Njia ya "internet" ndani ya offline engine.
   *
   * Hapo awali route ya internet iliita this.sendViaInternet ambayo haikuwepo
   * (TypeError). Ujumbe halisi wa mtandaoni unapita kwenye chat repository
   * (Supabase: src/data/repositories) inayohitaji conversation_id, si
   * envelope ya P2P. Hatujifanyi kutuma hapa — tunatupa kosa la wazi ili
   * mpigaji atumie chat repository.
   */
  async sendViaInternet(_envelope) {
    const error = new Error(
      'Internet delivery from the offline engine is not implemented; use the chat repository (Supabase) for online messages.'
    )
    error.code = 'NOT_IMPLEMENTED'
    throw error
  }

  /**
   * Send a message (high-level API)
   */
  async send(recipientId, content, options = {}) {
    const envelope = createMessageEnvelope({
      content: content,
      contentType: options.contentType || 'message'
    }, {
      senderId: options.senderId,
      recipientId: recipientId,
      contentType: options.contentType || 'message',
      priority: options.priority || PRIORITY.P1,
      ttl: options.ttl || 86400
    })

    return await this.sendMessage(envelope)
  }

  /**
   * Send a post offline
   */
  async sendPost(draft, options = {}) {
    return await import('./offlineActions.js').then(m => m.offlineActions.addPost(draft, options))
  }

  /**
   * Send a comment
   */
  async sendComment(postId, text) {
    return await import('./offlineActions.js').then(m => m.offlineActions.addComment(postId, text))
  }

  /**
   * Toggle like
   */
  async toggleLike(postId) {
    return await import('./offlineActions.js').then(m => m.offlineActions.toggleLike(postId))
  }

  /**
   * Toggle saved/bookmark
   */
  async toggleSaved(item) {
    return await import('./offlineActions.js').then(m => m.offlineActions.toggleSaved(item))
  }

  /**
   * Toggle follow
   */
  async toggleFollow(userId, on) {
    return await import('./offlineActions.js').then(m => m.offlineActions.toggleFollow(userId, on))
  }

  /**
   * Update profile
   */
  async updateProfile(updates) {
    return await import('./offlineActions.js').then(m => m.offlineActions.updateProfile(updates))
  }

  /**
   * Handle incoming message from relay
   */
  async handleIncomingMessage(envelope) {
    // Store in local cache
    await this.cacheMessage(envelope)

    // Emit event for UI
    this.emit('message_received', envelope)

    // Send delivery acknowledgement
    await this.sendDeliveryAck(envelope)
  }

  /**
   * Cache a received message
   */
  async cacheMessage(envelope) {
    // Store in local database
    await this.storeMessage(envelope)

    // Update content cache
    if (envelope.payload.content) {
      await import('./contentCache.js').then(m => m.contentCache.cachePost(envelope.payload))
    }

    // Update sharing index
    await import('./contentSharingIndex.js').then(m => m.contentSharingIndex.add(envelope.payload, {
      origin: 'relay',
      expiry: envelope.metadata.expiresAt
    }))
  }

  /**
   * Send delivery acknowledgement
   */
  async sendDeliveryAck(envelope) {
    const ackEnvelope = createMessageEnvelope({
      type: 'delivery_ack',
      originalMessageId: envelope.messageId,
      deliveredAt: new Date().toISOString(),
      deliveredTo: this.getNodeId()
    }, {
      contentType: 'delivery_ack',
      priority: PRIORITY.P0,
      senderId: this.getNodeId(),
      recipientId: envelope.senderId
    })

    // Send ack back through the path
    // For now, just log
    console.log('[OfflineEngine] Delivery ACK for:', envelope.messageId)
  }

  /**
   * Get node ID
   */
  getNodeId() {
    // This would come from device identity
    return 'local_node' // placeholder
  }

  /**
   * Register event handler
   */
  on(event, handler) {
    if (!this.eventHandlers.has(event)) {
      this.eventHandlers.set(event, [])
    }
    this.eventHandlers.get(event).push(handler)
  }

  /**
   * Emit event
   */
  emit(event, data) {
    const handlers = this.eventHandlers.get(event) || []
    for (const handler of handlers) {
      try {
        handler(data)
      } catch (error) {
        console.error('[OfflineEngine] Event handler error:', error)
      }
    }
  }

  /**
   * Get engine status
   */
  getStatus() {
    return {
      initialized: this.initialized,
      running: this.running,
      components: {
        database: !!this.components.database,
        outbox: !!this.components.outbox,
        sync: !!this.components.sync,
        cache: !!this.components.cache,
        sharingIndex: !!this.components.sharingIndex,
        routing: !!this.components.routing,
        relay: !!this.components.relay,
        bluetooth: !!this.components.bluetooth,
        wifiDirect: !!this.components.wifiDirect
      },
      sync: this.components.sync.getStatus ? this.components.sync.getStatus() : null,
      relay: this.components.relay.getStats ? this.components.relay.getStats() : null,
      routing: this.components.routing && this.components.routing.getStats
        ? this.components.routing.getStats()
        : null
    }
  }

  /**
   * Shutdown
   */
  shutdown() {
    this.stop()
    this.components.routing.clearHistory()
    console.log('[OfflineEngine] Shutdown complete')
  }
}

// Singleton instance
let offlineEngineInstance = null

export function getOfflineEngine() {
  if (!offlineEngineInstance) {
    offlineEngineInstance = new OfflineEngine()
  }
  return offlineEngineInstance
}

export function createOfflineEngine() {
  return new OfflineEngine()
}

export default OfflineEngine