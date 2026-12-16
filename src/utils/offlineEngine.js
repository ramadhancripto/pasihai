
import { generateUUID } from './transmissionProtocol.js'
import { getRoutingEngine } from './routingEngine.js'
import { getMultiPeerRelay } from './multiPeerRelay.js'
import { getBluetoothTransport, getWiFiDirectTransport } from './transportInterfaces.js'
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
    this.deviceKeys = null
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
    this.transportErrors = {}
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
      this.deviceKeys = await import('./deviceIdentity.js').then(m => m.initializeDeviceIdentity())

      this.components.outbox = await import('./outboxManager.js').then(m => m.outboxManager)
      this.components.sync = await import('./syncEngine.js').then(m => m.syncEngine)
      this.components.cache = await import('./contentCache.js').then(m => m.contentCache)
      this.components.sharingIndex = await import('./contentSharingIndex.js').then(m => m.contentSharingIndex)
      this.components.routing = await import('./routingEngine.js').then(m => m.getRoutingEngine())
      this.components.relay = await import('./multiPeerRelay.js').then(m => m.getMultiPeerRelay())

      // Select platform-specific adapters; browser transports must never stand in for Android plugins.
      const bluetoothTransport = await getBluetoothTransport()
      const wifiDirectTransport = await getWiFiDirectTransport()
      this.components.bluetooth = bluetoothTransport
      this.components.wifiDirect = wifiDirectTransport

      const receive = (source) => async (payload, packet) => {
        let envelope = packet || payload
        if (typeof envelope?.payload === 'string') {
          try { envelope = JSON.parse(envelope.payload) } catch { /* keep packet for the validation below */ }
        }
        if (!envelope || typeof envelope !== 'object' || !envelope.messageId || !envelope.payload) {
          throw new Error(`${source} returned a message without a valid PasiHai envelope.`)
        }
        await this.handleIncomingMessage(envelope)
      }
      const attach = (transport, source) => {
        const onMessage = transport.setMessageHandler || transport.onMessage
        if (typeof onMessage === 'function') {
          onMessage.call(transport, (payload, packet) => {
            receive(source)(payload, packet).catch((error) => this.emit('transport_error', { source, error }))
          })
        }
        const onDisconnect = transport.setDisconnectHandler || transport.onDisconnect
        if (typeof onDisconnect === 'function') onDisconnect.call(transport, (event) => this.emit('transport_disconnected', { source, event }))
        const onError = transport.setErrorHandler || transport.onError
        if (typeof onError === 'function') onError.call(transport, (error) => this.emit('transport_error', { source, error }))
      }
      this.transportErrors = {}
      for (const [name, transport] of [['bluetooth', bluetoothTransport], ['wifi_direct', wifiDirectTransport]]) {
        try {
          if (!transport.isSupported()) continue
          if (typeof transport.isTransportReady === 'function' && !transport.isTransportReady()) {
            this.transportErrors[name] = 'Secure device-identity handshake is not implemented; transport remains disabled.'
            continue
          }
          await transport.initialize()
          attach(transport, name)
        } catch (error) {
          this.transportErrors[name] = error?.message || 'Transport initialization failed.'
          this.emit('transport_error', { source: name, error })
        }
      }

      // Initialize components
      await this.components.relay.initialize(this.deviceKeys)
      this.components.routing.registerTransport('bluetooth', {
        type: 'bluetooth',
        send: (envelope) => this.components.bluetooth.sendMessage(envelope),
        isAvailable: () => bluetoothTransport.isSupported()
          && bluetoothTransport.isTransportReady?.() === true
          && bluetoothTransport.isConnected(),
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
        isAvailable: () => wifiDirectTransport.isSupported()
          && wifiDirectTransport.isTransportReady?.() === true
          && wifiDirectTransport.isConnected(),
        getAvailability: () => this.components.wifiDirect.getConnectionInfo(),
        maxPayload: 64 * 1024,
        supportedTypes: ['message'],
        priority: 8,
        costPerByte: 0,
        latency: 50,
        reliability: 0.9
      })

      this.components.routing.registerTransport('internet', {
        type: 'internet',
        send: (envelope) => this.sendViaInternet(envelope),
        isAvailable: () => typeof navigator !== 'undefined' && navigator.onLine !== false,
        getAvailability: () => ({ available: typeof navigator !== 'undefined' && navigator.onLine !== false }),
        maxPayload: 50 * 1024 * 1024,
        supportedTypes: ['message', 'post', 'image', 'video', 'audio', 'file'],
        priority: 10,
        costPerByte: 0.001,
        latency: 100,
        reliability: 0.99
      })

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
      if (typeof navigator !== 'undefined' && navigator.onLine) {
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
    this.components.sync?.stop()
    this.components.relay?.stop()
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
      senderId: options.senderId || this.getNodeId(),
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
  async toggleLike(postId, desired) {
    return await import('./offlineActions.js').then(m => m.offlineActions.toggleLike(postId, desired))
  }

  /**
   * Set saved/bookmark state to an explicit desired value.
   */
  async toggleSaved(item, desired) {
    return await import('./offlineActions.js').then(m => m.offlineActions.toggleSaved(item, desired))
  }

  /**
   * Set follow state to an explicit desired value.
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
  async cacheMessage() {
    const error = new Error('P2P inbox persistence and secure identity-to-chat mapping are not implemented; no peer message was accepted.')
    error.code = 'LIVE_NOT_IMPLEMENTED'
    throw error
  }

  /**
   * Send delivery acknowledgement
   */
  async sendDeliveryAck(envelope) {
    // Native BLE/Wi-Fi adapters provide link-level acknowledgements. There is
    // no persisted application-level receipt route yet, so never claim one.
    return {
      messageId: envelope?.messageId || null,
      acknowledged: false,
      reason: 'application_receipt_route_unavailable',
    }
  }

  /**
   * Get node ID
   */
  getNodeId() {
    const id = this.deviceKeys?.deviceId
    if (!id) throw new Error('Utambulisho wa kifaa haujapakiwa.')
    return id
  }

  /**
   * Register event handler
   */
  on(event, handler) {
    if (!this.eventHandlers.has(event)) {
      this.eventHandlers.set(event, [])
    }
    this.eventHandlers.get(event).push(handler)
    return () => this.off(event, handler)
  }

  /**
   * Unregister event handler
   */
  off(event, handler) {
    const handlers = this.eventHandlers.get(event)
    if (!handlers) return
    const next = handlers.filter((fn) => fn !== handler)
    if (next.length) this.eventHandlers.set(event, next)
    else this.eventHandlers.delete(event)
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
  async getStatus() {
    const [sync, relay, routing] = await Promise.all([
      this.components.sync?.getStatus?.() ?? null,
      this.components.relay?.getStats?.() ?? null,
      this.components.routing?.getStats?.() ?? null,
    ])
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
        wifiDirect: !!this.components.wifiDirect,
      },
      transportErrors: { ...this.transportErrors },
      sync,
      relay,
      routing,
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