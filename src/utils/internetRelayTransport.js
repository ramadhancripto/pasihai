
import { generateUUID } from './transmissionProtocol.js'
import { createMessageEnvelope, DELIVERY_STATES, TRANSPORT_TYPES, PRIORITY } from './transmissionProtocol.js'
import { isDeviceTrusted, getTrustLevel, addTrustedDevice, updateDeviceLastSeen, isDeviceBlocked } from './deviceIdentity.js'
import { supabase } from '../lib/supabaseClient.js'

/**
 * PASIHAI — INTERNET RELAY TRANSPORT ADAPTER
 *
 * Implements the Internet Relay transport for essential communication
 * when direct internet is unavailable.
 *
 * Policy:
 * - Explicit user opt-in required
 * - Default quota: 3 MB/day
 * - Hard cap: 5 MB/day
 * - Only for essential communication (text messages, delivery acks, notifications)
 * - NO media, videos, images, files, or general content
 * - Explicit user consent and transparent data accounting
 */

const RELAY_SERVER_URL = 'https://relay.pasihai.app' // Would be configurable
const RELAY_API_VERSION = 'v1'
const DEFAULT_DAILY_LIMIT_MB = 3
const HARD_MAX_DAILY_LIMIT_MB = 5
const MESSAGE_TTL_HOURS = 24
const MAX_HOPS = 5

const RELAY_MESSAGE_TYPES = {
  RELAY_MESSAGE: 'relay_message',
  RELAY_ACK: 'relay_ack',
  FETCH_MESSAGES: 'fetch_messages',
  FETCH_ACK: 'fetch_ack',
  QUOTA_INFO: 'quota_info',
  QUOTA_ACK: 'quota_ack',
  ENABLE_RELAY: 'enable_relay',
  DISABLE_RELAY: 'disable_relay',
  HEARTBEAT: 'heartbeat',
  HEARTBEAT_ACK: 'heartbeat_ack'
}

const ELIGIBLE_MESSAGE_TYPES = [
  'text',
  'delivery_ack',
  'notification',
  'system',
  'emergency'
]

const MAX_RELAY_MESSAGE_BYTES = 20 * 1024 // 20 KB per message

const RELAY_STATES = {
  DISABLED: 'disabled',
  ENABLED: 'enabled',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  SYNCING: 'syncing',
  ERROR: 'error',
  QUOTA_EXCEEDED: 'quota_exceeded'
}

const RELAY_EVENTS = {
  MESSAGE_RECEIVED: 'message_received',
  MESSAGE_SENT: 'message_sent',
  QUOTA_WARNING: 'quota_warning',
  QUOTA_EXCEEDED: 'quota_exceeded',
  CONNECTED: 'connected',
  DISCONNECTED: 'disconnected',
  ERROR: 'error'
}

const DEFAULT_RELAY_CONFIG = {
  dailyLimitMB: DEFAULT_DAILY_LIMIT_MB,
  hardMaxMB: HARD_MAX_DAILY_LIMIT_MB,
  enabled: false,
  autoAccept: false,
  allowedSenders: [], // Empty = all trusted contacts
  blockedSenders: [],
  forwardToContacts: false,
  storeAndForward: true
}

class InternetRelayTransport {
  constructor() {
    this.state = 'disabled'
    this.config = { ...DEFAULT_RELAY_CONFIG }
    this.usage = {
      sentMB: 0,
      receivedMB: 0,
      lastReset: new Date().toISOString().split('T')[0],
      sessions: 0
    }
    this.messageQueue = []
    this.pendingAcks = new Map()
    this.messageHandlers = new Map()
    this.reconnectAttempts = 0
    this.maxReconnectAttempts = 5
    this.reconnectDelay = 5000
    this.heartbeatInterval = null
    this.syncInterval = null
    this.ws = null
    this.relayServerUrl = RELAY_SERVER_URL
    this.authToken = null
    this.deviceId = null
    this.publicKey = null
    this.privateKey = null
    this.messageQueue = []
    this.pendingRelayMessages = new Map()
    this.deliveredMessageIds = new Set()
    this.relayStats = {
      messagesSent: 0,
      messagesReceived: 0,
      bytesSent: 0,
      bytesReceived: 0,
      quotaUsedMB: 0,
      lastReset: new Date().toISOString().split('T')[0]
    }
    this.eventHandlers = new Map()
    this.initialized = false
  }

  /**
   * Check if Internet Relay is supported on this platform
   */
  static isSupported() {
    return typeof navigator !== 'undefined' &&
           typeof fetch !== 'undefined' &&
           typeof WebSocket !== 'undefined'
  }

  /**
   * Initialize the Internet Relay transport
   */
  async initialize(config = {}) {
    if (this.initialized) return true

    try {
      // Load config from storage
      await this.loadConfig()

      // Merge with provided config
      this.config = { ...this.config, ...config }

      // Initialize crypto keys
      await this.initializeCrypto()

      // Load usage stats
      await this.loadUsageStats()

      // Check if already enabled
      if (this.config.enabled) {
        await this.enable()
      }

      this.initialized = true
      console.log('[InternetRelayTransport] Initialized')
      return true
    } catch (error) {
      console.error('[InternetRelayTransport] Initialization failed:', error)
      throw error
    }
  }

  /**
   * Load configuration from storage
   */
  async loadConfig() {
    try {
      if (typeof localStorage !== 'undefined') {
        const stored = localStorage.getItem('pasihai_relay_config')
        if (stored) {
          this.config = { ...DEFAULT_RELAY_CONFIG, ...JSON.parse(stored) }
        }
      }
    } catch (e) {
      console.warn('[InternetRelayTransport] Failed to load config:', e)
    }
  }

  /**
   * Save configuration to storage
   */
  async saveConfig() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('pasihai_relay_config', JSON.stringify(this.config))
      }
    } catch (e) {
      console.error('[InternetRelayTransport] Failed to save config:', e)
    }
  }

  /**
   * Initialize cryptographic keys
   */
  async initializeCrypto() {
    try {
      // Load or generate key pair
      const storedKeys = localStorage.getItem('pasihai_relay_keys')
      if (storedKeys) {
        const keys = JSON.parse(storedKeys)
        this.privateKey = await crypto.subtle.importKey(
          'jwk', keys.privateKey, { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' },
          true, ['sign']
        )
        this.publicKey = await crypto.subtle.importKey(
          'jwk', keys.publicKey, { name: 'ECDSA', namedCurve: 'P-256' },
          true, ['verify']
        )
      } else {
        // Generate new key pair
        const keyPair = await crypto.subtle.generateKey(
          { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' },
          true, ['sign', 'verify']
        )

        const privateKeyJwk = await crypto.subtle.exportKey('jwk', privateKey)
        const publicKeyJwk = await crypto.subtle.exportKey('jwk', publicKey)

        localStorage.setItem('pasihai_relay_keys', JSON.stringify({
          privateKey: privateKeyJwk,
          publicKey: publicKeyJwk
        }))

        this.privateKey = privateKey
        this.publicKey = publicKey
      }
    } catch (e) {
      console.error('[InternetRelayTransport] Crypto initialization failed:', e)
      throw error
    }
  }

  /**
   * Enable Internet Relay
   */
  async enable() {
    if (!InternetRelayTransport.isSupported()) {
      throw new Error('Internet Relay not supported on this platform')
    }

    if (this.state === 'enabled') return true

    this.state = 'connecting'

    try {
      // Connect to relay server
      await this.connectToRelayServer()

      // Register device
      await this.registerDevice()

      // Start heartbeat
      this.startHeartbeat()

      // Start sync interval
      this.startSyncInterval()

      this.state = 'enabled'
      this.config.enabled = true
      await this.saveConfig()

      this.emit(RELAY_EVENTS.CONNECTED)
      console.log('[InternetRelayTransport] Enabled successfully')
      return true
    } catch (error) {
      this.state = 'error'
      throw error
    }
  }

  /**
   * Disable Internet Relay
   */
  async disable() {
    if (this.state === 'disabled') return true

    this.state = 'disconnecting'

    try {
      // Notify relay server
      await this.notifyServerDisconnect()

      // Close WebSocket
      if (this.ws) {
        this.ws.close()
        this.ws = null
      }

      // Stop intervals
      this.stopHeartbeat()
      this.stopSyncInterval()

      this.state = 'disabled'
      this.config.enabled = false
      await this.saveConfig()

      this.emit(RELAY_EVENTS.DISCONNECTED)
      console.log('[InternetRelayTransport] Disabled')
      return true
    } catch (error) {
      console.error('[InternetRelayTransport] Disable failed:', error)
      throw error
    }
  }

  /**
   * Connect to relay server via WebSocket
   */
  async connectToRelayServer() {
    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(`${RELAY_SERVER_URL}/ws?deviceId=${this.deviceId}&version=${RELAY_API_VERSION}`)

        this.ws.onopen = () => {
          console.log('[InternetRelayTransport] Connected to relay server')
          this.authenticate()
        }

        this.ws.onmessage = (event) => {
          this.handleServerMessage(event.data)
        }

        this.ws.onclose = () => {
          console.log('[InternetRelayTransport] Disconnected from relay server')
          this.handleDisconnect()
        }

        this.ws.onerror = (error) => {
          console.error('[InternetRelayTransport] WebSocket error:', error)
          this.handleError(error)
        }

        // Timeout
        setTimeout(() => {
          if (this.ws.readyState !== WebSocket.OPEN) {
            reject(new Error('Connection timeout'))
          }
        }, 10000)
      } catch (error) {
        reject(error)
      }
    })
  }

  /**
   * Authenticate with relay server
   */
  async authenticate() {
    const challenge = crypto.getRandomValues(new Uint8Array(32))
    const challengeB64 = btoa(String.fromCharCode(...challenge))

    const authMessage = {
      type: 'authenticate',
      deviceId: this.deviceId,
      publicKey: this.getPublicKeyJwk(),
      challenge: btoa(String.fromCharCode(...challenge)),
      timestamp: new Date().toISOString()
    }

    this.sendMessage({ type: 'authenticate', ...authMessage })

    // Wait for auth response (handled in handleServerMessage)
  }

  /**
   * Register device with relay server
   */
  async registerDevice() {
    const message = {
      type: 'register_device',
      deviceId: this.deviceId,
      publicKey: this.getPublicKeyJwk(),
      capabilities: {
        maxMessageSize: MAX_RELAY_MESSAGE_BYTES,
        supportedTypes: ELIGIBLE_MESSAGE_TYPES,
        maxHops: MAX_HOPS
      },
      timestamp: new Date().toISOString()
    }

    this.sendMessage({ type: 'register_device', ...registerMessage })
  }

  /**
   * Handle incoming server message
   */
  handleServerMessage(data) {
    try {
      const message = JSON.parse(data)

      switch (message.type) {
        case 'authenticated':
          this.handleAuthenticated(message)
          break
        case 'relay_message':
          this.handleRelayMessage(message)
          break
        case 'relay_ack':
          this.handleRelayAck(message)
          break
        case 'fetch_messages':
          this.handleFetchMessages(message)
          break
        case 'quota_info':
          this.handleQuotaInfo(message)
          break
        case 'quota_warning':
          this.emit(RELAY_EVENTS.QUOTA_WARNING, message)
          break
        case 'quota_exceeded':
          this.state = 'quota_exceeded'
          this.emit(RELAY_EVENTS.QUOTA_EXCEEDED, message)
          break
        case 'error':
          this.handleError(message)
          break
        case 'pong':
          // Heartbeat response
          break
        default:
          console.warn('[InternetRelayTransport] Unknown message type:', message.type)
      }
    } catch (error) {
      console.error('[InternetRelayTransport] Error handling server message:', error)
    }
  }

  /**
   * Handle authentication response
   */
  handleAuthenticated(message) {
    if (message.success) {
      this.authToken = message.token
      this.relayQuota = message.quota || { usedMB: 0, limitMB: this.config.dailyLimitMB }
      this.state = 'connected'
      this.reconnectAttempts = 0
      this.emit(RELAY_EVENTS.CONNECTED)
      console.log('[InternetRelayTransport] Authenticated successfully')
    } else {
      this.state = 'error'
      throw new Error('Authentication failed: ' + message.error)
    }
  }

  /**
   * Handle incoming relay message
   */
  async handleRelayMessage(message) {
    const envelope = message.envelope

    // Verify message integrity
    if (!this.verifyMessageIntegrity(envelope)) {
      this.sendAck(envelope.messageId, false, 'integrity_check_failed')
      return
    }

    // Check if we're the destination
    if (envelope.recipientId === this.deviceId) {
      this.deliverLocally(envelope)
      return
    }

    // Check TTL and hops
    if (envelope.metadata.hopCount >= MAX_HOPS) {
      this.sendAck(envelope.messageId, false, 'max_hops_exceeded')
      return
    }

    if (envelope.metadata.expiresAt && new Date(envelope.metadata.expiresAt) < new Date()) {
      this.sendAck(envelope.messageId, false, 'expired')
      return
    }

    // Check if we've already seen this message
    if (this.deliveredMessageIds.has(envelope.messageId)) {
      this.sendAck(envelope.messageId, true, 'duplicate')
      return
    }

    // Check if we're blocked by sender or recipient
    if (this.config.blockedSenders.includes(envelope.senderId) ||
        this.config.blockedSenders.includes(envelope.recipientId)) {
      this.sendAck(envelope.messageId, false, 'blocked')
      return
    }

    // Check quota
    if (this.usage.quotaUsedMB >= this.config.hardMaxMB) {
      this.sendAck(envelope.messageId, false, 'quota_exceeded')
      return
    }

    // Check if message type is eligible for relay
    if (!ELIGIBLE_MESSAGE_TYPES.includes(envelope.contentType)) {
      this.sendAck(envelope.messageId, false, 'ineligible_content')
      return
    }

    // Check message size
    const messageSize = JSON.stringify(message.envelope).length
    if (messageSize > MAX_RELAY_MESSAGE_BYTES) {
      this.sendAck(envelope.messageId, false, 'message_too_large')
      return
    }

    // Check quota
    const messageSizeMB = messageSize / (1024 * 1024)
    if (this.usage.quotaUsedMB + messageSizeMB > this.config.dailyLimitMB) {
      this.sendAck(envelope.messageId, false, 'quota_exceeded')
      return
    }

    // Determine next hop
    const nextHop = this.determineNextHop(message)
    if (!nextHop) {
      // Store for later forwarding
      this.storeForLater(message)
      this.sendAck(message.messageId, true, 'stored_for_later')
      return
    }

    // Forward to next hop
    this.forwardToNextHop(message, nextHop)
  }

  /**
   * Determine next hop for message
   */
  determineNextHop(message) {
    // In a real implementation, this would use a routing table
    // For now, return null to indicate store-and-forward
    return null
  }

  /**
   * Forward message to next hop
   */
  async forwardToNextHop(message, nextHop) {
    // In a real implementation, this would connect to the next hop device
    // For now, we'll store for later delivery
    this.storeForLater(message)
  }

  /**
   * Deliver message locally
   */
  async deliverLocally(message) {
    const envelope = message.envelope

    // Check if we're the recipient
    if (envelope.recipientId !== this.deviceId) {
      return
    }

    // Verify message integrity
    if (!this.verifyMessageIntegrity(message)) {
      this.sendAck(message.messageId, false, 'integrity_check_failed')
      return
    }

    // Check for duplicates
    if (this.deliveredMessageIds.has(message.messageId)) {
      this.sendAck(message.messageId, true, 'duplicate')
      return
    }

    // Mark as delivered
    this.deliveredMessageIds.add(message.messageId)
    this.relayStats.messagesReceived++
    this.usage.receivedMB += message.payloadSize / (1024 * 1024)
    this.saveUsageStats()

    // Emit event for UI
    this.emit(RELAY_EVENTS.MESSAGE_RECEIVED, {
      messageId: message.messageId,
      senderId: message.envelope.senderId,
      content: message.payload,
      timestamp: new Date().toISOString()
    })

    // Send delivery acknowledgement
    this.sendDeliveryAck(message)

    // Notify UI
    this.emit(RELAY_EVENTS.MESSAGE_RECEIVED, message.envelope)
  }

  /**
   * Send message via relay
   */
  async sendMessage(envelope) {
    if (this.state !== 'connected') {
      throw new Error('Relay not connected')
    }

    // Check if message type is eligible
    if (!ELIGIBLE_MESSAGE_TYPES.includes(envelope.contentType)) {
      throw new Error('Message type not eligible for relay')
    }

    // Check message size
    const messageSize = JSON.stringify(envelope).length
    if (messageSize > MAX_RELAY_MESSAGE_BYTES) {
      throw new Error('Message too large for relay')
    }

    // Check quota
    const messageSizeMB = JSON.stringify(envelope).length / (1024 * 1024)
    if (this.usage.quotaUsedMB + messageSizeMB > this.config.dailyLimitMB) {
      throw new Error('Daily quota exceeded')
    }

    // Create relay message
    const relayMessage = {
      type: 'relay_message',
      envelope: envelope,
      timestamp: new Date().toISOString()
    }

    // Send via WebSocket
    this.sendMessage(message)

    // Track usage
    const messageSizeMB = JSON.stringify(envelope).length / (1024 * 1024)
    this.usage.quotaUsedMB += messageSizeMB
    this.relayStats.messagesSent++
    this.saveUsageStats()

    return true
  }

  /**
   * Send a message via the relay
   */
  async sendMessage(envelope) {
    if (!this.initialized) await this.initialize()

    if (!this.config.enabled) {
      throw new Error('Internet Relay is not enabled')
    }

    if (this.state !== 'connected') {
      throw new Error('Relay not connected')
    }

    // Check eligibility
    if (!ELIGIBLE_MESSAGE_TYPES.includes(envelope.contentType)) {
      throw new Error('Message type not eligible for relay')
    }

    // Check quota
    const messageSize = JSON.stringify(envelope).length / (1024 * 1024)
    if (this.usage.quotaUsedMB + messageSize > this.config.dailyLimitMB) {
      throw new Error('Daily quota exceeded')
    }

    // Create relay message
    const relayMessage = {
      type: 'relay_message',
      envelope,
      timestamp: new Date().toISOString()
    }

    // Send via WebSocket
    this.sendMessage(relayMessage)

    // Track usage
    this.usage.quotaUsedMB += JSON.stringify(envelope).length / (1024 * 1024)
    this.relayStats.messagesSent++
    this.saveUsageStats()

    // Return a promise that resolves when ACK received
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingRelayMessages.delete(envelope.messageId)
        reject(new Error('Relay ACK timeout'))
      }, 10000)

      this.pendingRelayMessages.set(envelope.messageId, { resolve, reject, timeout })
    })
  }

  /**
   * Get quota information
   */
  async getQuotaInfo() {
    if (!this.initialized) await this.initialize()

    return {
      dailyLimitMB: this.config.dailyLimitMB,
      hardMaxMB: this.config.hardMaxMB,
      usedMB: this.usage.quotaUsedMB,
      remainingMB: Math.max(0, this.config.dailyLimitMB - this.usage.quotaUsedMB),
      hardRemainingMB: Math.max(0, this.config.hardMaxMB - this.usage.quotaUsedMB),
      lastReset: this.usage.lastReset,
      enabled: this.config.enabled
    }
  }

  /**
   * Enable relay with config
   */
  async enableRelay(config = {}) {
    this.config = { ...this.config, ...config, enabled: true }
    await this.saveConfig()
    await this.enable()
  }

  /**
   * Disable relay
   */
  async disable() {
    if (this.state === 'disabled') return true

    this.state = 'disconnecting'

    try {
      if (this.ws) {
        this.ws.close()
        this.ws = null
      }

      this.stopHeartbeat()
      this.stopSyncInterval()

      this.state = 'disabled'
      this.config.enabled = false
      await this.saveConfig()

      this.emit(RELAY_EVENTS.DISCONNECTED)
      console.log('[InternetRelayTransport] Disabled')
      return true
    } catch (error) {
      console.error('[InternetRelayTransport] Disable failed:', error)
      throw error
    }
  }

  /**
   * Get relay status
   */
  getStatus() {
    return {
      state: this.state,
      config: { ...this.config },
      usage: { ...this.usage },
      stats: { ...this.relayStats },
      quotaUsedPercent: (this.usage.quotaUsedMB / this.config.dailyLimitMB) * 100
    }
  }

  /**
   * Event handling
   */
  on(event, handler) {
    if (!this.eventHandlers.has(event)) {
      this.eventHandlers.set(event, [])
    }
    this.eventHandlers.get(event).push(handler)
  }

  off(event, handler) {
    if (this.eventHandlers.has(event)) {
      const handlers = this.eventHandlers.get(event)
      const index = handlers.indexOf(handler)
      if (index >= 0) handlers.splice(index, 1)
    }
  }

  emit(event, data) {
    const handlers = this.eventHandlers.get(event) || []
    for (const handler of handlers) {
      try {
        handler(data)
      } catch (error) {
        console.error('[InternetRelayTransport] Event handler error:', error)
      }
    }
  }

  /**
   * WebSocket message handling
   */
  sendMessage(message) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message))
    }
  }

  handleAuthenticated(message) {
    this.authToken = message.token
    this.relayQuota = message.quota
    this.state = 'connected'
    this.reconnectAttempts = 0
    this.emit('connected')
    console.log('[InternetRelayTransport] Authenticated successfully')
  }

  handleRelayAck(message) {
    const pending = this.pendingRelayMessages.get(message.messageId)
    if (pending) {
      clearTimeout(pending.timeout)
      this.pendingRelayMessages.delete(message.messageId)
      if (message.success) {
        pending.resolve({ success: true })
      } else {
        pending.reject(new Error(message.error || 'Relay rejected'))
      }
    }
  }

  handleFetchMessages(message) {
    // Handle fetch messages response
    if (message.messages) {
      for (const msg of message.messages) {
        this.deliverLocally({ envelope: msg, messageId: msg.id })
      }
    }
  }

  handleQuotaInfo(message) {
    this.usage.quotaUsedMB = message.usedMB
    this.usage.quotaLimitMB = message.limitMB
    this.usage.lastReset = message.resetAt
    this.saveUsageStats()
  }

  handleError(message) {
    console.error('[InternetRelayTransport] Server error:', message.error)
    this.emit('error', new Error(message.error))
  }

  handleDisconnect() {
    this.state = 'disconnected'
    this.ws = null

    if (this.config.enabled) {
      // Attempt reconnection
      this.reconnectAttempts++
      if (this.reconnectAttempts <= this.maxReconnectAttempts) {
        setTimeout(() => {
          this.connectToRelayServer()
        }, this.reconnectDelay * this.reconnectAttempts)
      }
    }

    this.emit('disconnected')
  }

  handleError(error) {
    this.emit('error', error)
  }

  /**
   * Heartbeat
   */
  startHeartbeat() {
    if (this.heartbeatInterval) return
    this.heartbeatInterval = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.sendMessage({ type: 'ping', timestamp: new Date().toISOString() })
      }
    }, 30000) // Every 30 seconds
  }

  stopHeartbeat() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval)
      this.heartbeatInterval = null
    }
  }

  /**
   * Periodic sync
   */
  startSyncInterval() {
    this.syncInterval = setInterval(() => {
      if (this.state === 'connected') {
        this.syncWithServer()
      }
    }, 60000) // Every minute
  }

  stopSyncInterval() {
    if (this.syncInterval) {
      clearInterval(this.syncInterval)
      this.syncInterval = null
    }
  }

  async syncWithServer() {
    if (this.state !== 'connected') return

    try {
      // Fetch pending messages
      this.sendMessage({ type: 'fetch_messages', limit: 50 })

      // Update quota info
      this.sendMessage({ type: 'quota_info' })
    } catch (error) {
      console.error('[InternetRelayTransport] Sync failed:', error)
    }
  }

  /**
   * Notify server of disconnect
   */
  async notifyServerDisconnect() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendMessage({ type: 'disconnect', timestamp: new Date().toISOString() })
    }
  }

  /**
   * Send message via WebSocket
   */
  sendMessage(message) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message))
    }
  }

  /**
   * Send ACK for received message
   */
  sendAck(messageId, success, error = null) {
    const ack = {
      type: 'relay_ack',
      messageId,
      success,
      error,
      timestamp: new Date().toISOString()
    }
    this.sendMessage({ type: 'relay_ack', ...ack })
  }

  /**
   * Send delivery acknowledgement
   */
  sendDeliveryAck(message) {
    const ack = {
      type: 'delivery_ack',
      messageId: message.messageId,
      deliveredAt: new Date().toISOString(),
      deliveredBy: this.deviceId
    }
    this.sendMessage({ type: 'delivery_ack', ...ack })
  }

  /**
   * Store message for later delivery
   */
  storeForLater(message) {
    // Store in IndexedDB or localStorage for later delivery
    // Implementation would use IndexedDB
    console.log('[InternetRelayTransport] Storing message for later:', message.messageId)
  }

  /**
   * Get public key as JWK
   */
  getPublicKeyJwk() {
    // Return public key as JWK
    return this.publicKeyJwk || null
  }

  /**
   * Get device ID
   */
  getDeviceId() {
    return this.deviceId || 'unknown'
  }

  /**
   * Event handling
   */
  on(event, handler) {
    if (!this.eventHandlers.has(event)) {
      this.eventHandlers.set(event, [])
    }
    this.eventHandlers.get(event).push(handler)
  }

  off(event, handler) {
    if (this.eventHandlers.has(event)) {
      const handlers = this.eventHandlers.get(event)
      const index = handlers.indexOf(handler)
      if (index >= 0) handlers.splice(index, 1)
    }
  }

  emit(event, data) {
    const handlers = this.eventHandlers.get(event) || []
    for (const handler of handlers) {
      try {
        handler(data)
      } catch (error) {
        console.error('[InternetRelayTransport] Event handler error:', error)
      }
    }
  }

  /**
   * Get relay status
   */
  getStatus() {
    return {
      state: this.state,
      config: { ...this.config },
      usage: { ...this.usage },
      stats: { ...this.relayStats },
      quotaUsedPercent: (this.usage.quotaUsedMB / this.config.dailyLimitMB) * 100
    }
  }

  /**
   * Save usage stats to localStorage
   */
  async saveUsageStats() {
    try {
      localStorage.setItem('pasihai_relay_usage', JSON.stringify(this.usage))
      localStorage.setItem('pasihai_relay_stats', JSON.stringify(this.relayStats))
    } catch (e) {
      console.warn('[InternetRelayTransport] Failed to save usage stats:', e)
    }
  }

  /**
   * Load usage stats from localStorage
   */
  async loadUsageStats() {
    try {
      const usage = localStorage.getItem('pasihai_relay_usage')
      const stats = localStorage.getItem('pasihai_relay_stats')

      if (usage) this.usage = JSON.parse(usage)
      if (stats) this.relayStats = JSON.parse(stats)

      // Check if we need to reset daily usage
      const today = new Date().toISOString().split('T')[0]
      if (this.usage.lastReset !== today) {
        this.usage.quotaUsedMB = 0
        this.usage.lastReset = today
        this.usage.sessions = 0
      }
    } catch (e) {
      console.warn('[InternetRelayTransport] Failed to load usage stats:', e)
    }
  }

  /**
   * Save configuration
   */
  async saveConfig() {
    try {
      localStorage.setItem('pasihai_relay_config', JSON.stringify(this.config))
    } catch (e) {
      console.error('[InternetRelayTransport] Failed to save config:', e)
    }
  }

  /**
   * Reset daily usage (called at midnight)
   */
  resetDailyUsage() {
    this.usage.quotaUsedMB = 0
    this.usage.lastReset = new Date().toISOString().split('T')[0]
    this.usage.sessions = 0
    this.saveUsageStats()
  }

  /**
   * Get public key as JWK
   */
  getPublicKeyJwk() {
    return this.publicKeyJwk || null
  }

  /**
   * Get device ID
   */
  getDeviceId() {
    return this.deviceId || 'unknown'
  }

  /**
   * Shutdown
   */
  async shutdown() {
    this.stopHeartbeat()
    this.stopSyncInterval()

    if (this.ws) {
      this.ws.close()
      this.ws = null
    }

    this.state = 'disabled'
    this.config.enabled = false
    this.saveConfig()
  }

  /**
   * Get public key for device
   */
  async getPublicKey() {
    return this.getPublicKeyJwk()
  }

  /**
   * Get device info
   */
  getDeviceInfo() {
    return {
      deviceId: this.deviceId,
      publicKey: this.getPublicKeyJwk(),
      capabilities: {
        maxMessageSize: MAX_RELAY_MESSAGE_BYTES,
        supportedTypes: ELIGIBLE_MESSAGE_TYPES,
        maxHops: MAX_HOPS
      }
    }
  }
}

// Singleton instance
let internetRelayTransportInstance = null

export function getInternetRelayTransport() {
  if (!internetRelayTransportInstance) {
    internetRelayTransportInstance = new InternetRelayTransport()
  }
  return internetRelayTransportInstance
}

export function createInternetRelayTransport() {
  return new InternetRelayTransport()
}

export default InternetRelayTransport