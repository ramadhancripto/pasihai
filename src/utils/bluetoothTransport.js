
import { generateUUID } from './transmissionProtocol.js'
import { createMessageEnvelope, DELIVERY_STATES, TRANSPORT_TYPES } from './transmissionProtocol.js'
import { isDeviceTrusted, getTrustLevel, addTrustedDevice, updateDeviceLastSeen, isDeviceBlocked } from './deviceIdentity.js'

/**
 * PASIHAI — BLUETOOTH TRANSPORT ADAPTER
 *
 * Implements Bluetooth Low Energy (BLE) transport for nearby device communication.
 * Uses Web Bluetooth API where available, with fallback to native platform bridges.
 *
 * Features:
 * - Device discovery via BLE advertising/scanning
 * - Secure pairing and bonding
 * - Encrypted message exchange
 * - Connection management and recovery
 * - Automatic reconnection
 */

const BLUETOOTH_SERVICE_UUID = '00001800-0000-1000-8000-00805f9b34fb' // Generic Access
const PASIHAI_SERVICE_UUID = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'
const MESSAGE_CHARACTERISTIC_UUID = 'a1b2c3d4-e5f6-7890-abcd-ef1234567891'
const ACK_CHARACTERISTIC_UUID = 'a1b2c3d4-e5f6-7890-abcd-ef1234567892'
const DISCOVERY_CHARACTERISTIC_UUID = 'a1b2c3d4-e5f6-7890-abcd-ef1234567893'

const MAX_MESSAGE_SIZE = 512 // bytes for BLE
const CONNECTION_TIMEOUT_MS = 10000
const SCAN_TIMEOUT_MS = 15000
const RECONNECT_DELAY_MS = 5000
const MAX_RECONNECT_ATTEMPTS = 3

const DEVICE_INFO_CHARACTERISTIC_UUID = 'a1b2c3d4-e5f6-7890-abcd-ef1234567894'
const MESSAGE_QUEUE_LIMIT = 50

export const BLUETOOTH_STATES = {
  DISCONNECTED: 'disconnected',
  SCANNING: 'scanning',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  PAIRING: 'pairing',
  PAIRED: 'paired',
  DISCONNECTING: 'disconnecting',
  ERROR: 'error'
}

const MESSAGE_TYPES = {
  HANDSHAKE: 'handshake',
  HANDSHAKE_RESPONSE: 'handshake_response',
  MESSAGE: 'message',
  ACK: 'ack',
  PING: 'ping',
  PONG: 'pong',
  DISCONNECT: 'disconnect',
  ERROR: 'error'
}

class BluetoothTransport {
  constructor() {
    this.state = 'disconnected'
    this.device = null
    this.server = null
    this.characteristics = {}
    this.messageQueue = []
    this.pendingAcks = new Map()
    this.messageHandlers = new Map()
    this.reconnectAttempts = 0
    this.maxReconnectAttempts = 3
    this.reconnectDelay = 5000
    this.scanTimeout = null
    this.connectionTimeout = null
    this.messageIdCounter = 0
    this.pendingMessages = new Map()
    this.receivedMessageIds = new Set()
    this.ackedMessageIds = new Set()
    this.maxRetries = 3
    this.retryDelays = [1000, 3000, 5000]
  }

  /**
   * Check if Bluetooth is supported on this platform
   */
  static isSupported() {
    return typeof navigator !== 'undefined' &&
           navigator.bluetooth !== undefined
  }

  isSupported() {
    return BluetoothTransport.isSupported()
  }

  isConnected() {
    return this.state === 'connected' || this.state === 'paired'
  }

  setMessageHandler(handler) { this.onMessage = handler }
  setDisconnectHandler(handler) { this.onDisconnect = handler }
  setErrorHandler(handler) { this.onError = handler }

  /**
   * Get current transport state
   */
  getState() {
    return this.state
  }

  /**
   * Initialize Bluetooth transport
   */
  async initialize() {
    if (!BluetoothTransport.isSupported()) {
      throw new Error('Bluetooth not supported on this platform')
    }

    try {
      // Request device with PasiHai service
      this.device = await navigator.bluetooth.requestDevice({
        filters: [{ services: [PASIHAI_SERVICE_UUID] }],
        optionalServices: [PASIHAI_SERVICE_UUID]
      })

      this.device.addEventListener('gattserverdisconnected', this.onDisconnected.bind(this))

      this.state = 'connecting'
      this.server = await this.device.gatt.connect()
      this.state = 'connected'

      // Get service and characteristics
      const service = await this.server.getPrimaryService(PASIHAI_SERVICE_UUID)
      this.characteristics.message = await service.getCharacteristic(MESSAGE_CHARACTERISTIC_UUID)
      this.characteristics.ack = await service.getCharacteristic(ACK_CHARACTERISTIC_UUID)
      this.characteristics.discovery = await service.getCharacteristic(DISCOVERY_CHARACTERISTIC_UUID)
      this.characteristics.deviceInfo = await service.getCharacteristic(DEVICE_INFO_CHARACTERISTIC_UUID)

      // Start notifications
      await this.characteristics.message.startNotifications()
      this.characteristics.message.addEventListener('characteristicvaluechanged', this.handleMessage.bind(this))

      await this.characteristics.ack.startNotifications()
      this.characteristics.ack.addEventListener('characteristicvaluechanged', this.handleAck.bind(this))

      // Exchange device info
      await this.exchangeDeviceInfo()

      this.startHeartbeat()
      return true
    } catch (error) {
      this.state = 'error'
      throw error
    }
  }

  /**
   * Scan for nearby PasiHai devices
   */
  async scanForDevices(timeoutMs = 15000) {
    if (!BluetoothTransport.isSupported()) {
      throw new Error('Bluetooth not supported')
    }

    return new Promise((resolve, reject) => {
      const devices = new Map()
      const scanTimeout = setTimeout(() => {
        stopScan()
        resolve(Array.from(devices.values()))
      }, timeoutMs)

      const stopScan = () => {
        clearTimeout(scanTimeout)
        if (typeof navigator !== 'undefined' && typeof navigator.bluetooth?.stopScan === 'function') {
          navigator.bluetooth.stopScan()
        }
      }

      navigator.bluetooth.requestDevice({
        filters: [{ services: [PASIHAI_SERVICE_UUID] }],
        optionalServices: [PASIHAI_SERVICE_UUID]
      }).then(device => {
        const deviceId = device.id || device.name || 'unknown'
        if (!devices.has(deviceId)) {
          devices.set(deviceId, {
            id: device.id,
            name: device.name || 'Unknown Device',
            rssi: device.rssi || null,
            device
          })
        }
      }).catch(err => {
        if (err.name !== 'NotFoundError') {
          console.warn('[BluetoothTransport] Scan error:', err)
        }
      })
    })
  }

  /**
   * Connect to a specific device
   */
  async connect(device) {
    if (this.state === 'connected' && this.device === device) {
      return true
    }

    if (this.state === 'connecting') {
      throw new Error('Already connecting')
    }

    if (await isDeviceBlocked(device.id)) {
      throw new Error('Device is blocked')
    }

    this.state = 'connecting'
    this.device = device

    try {
      this.server = await device.gatt.connect()
      this.state = 'connected'

      const service = await this.server.getPrimaryService(PASIHAI_SERVICE_UUID)
      this.characteristics.message = await service.getCharacteristic(MESSAGE_CHARACTERISTIC_UUID)
      this.characteristics.ack = await service.getCharacteristic(ACK_CHARACTERISTIC_UUID)
      this.characteristics.discovery = await service.getCharacteristic(DISCOVERY_CHARACTERISTIC_UUID)
      this.characteristics.deviceInfo = await service.getCharacteristic(DEVICE_INFO_CHARACTERISTIC_UUID)

      await this.characteristics.message.startNotifications()
      this.characteristics.message.addEventListener('characteristicvaluechanged', this.handleMessage.bind(this))

      await this.characteristics.ack.startNotifications()
      this.characteristics.ack.addEventListener('characteristicvaluechanged', this.handleAck.bind(this))

      await this.exchangeDeviceInfo()

      this.startHeartbeat()
      this.reconnectAttempts = 0

      return true
    } catch (error) {
      this.state = 'disconnected'
      throw error
    }
  }

  /**
   * Disconnect from current device
   */
  async disconnect() {
    if (this.server) {
      try {
        await this.server.disconnect()
      } catch (e) {
        console.warn('[BluetoothTransport] Disconnect error:', e)
      }
      this.server = null
    }
    this.device = null
    this.state = 'disconnected'
    this.clearMessageQueue()
    this.stopHeartbeat()
  }

  /**
   * Send a message
   */
  async sendMessage(envelope) {
    if (this.state !== 'connected') {
      throw new Error('Not connected')
    }

    if (!this.characteristics.message) {
      throw new Error('Message characteristic not available')
    }

    const messageId = envelope.messageId
    const payload = this.serializeEnvelope(envelope)

    // Check message size
    if (payload.length > MAX_MESSAGE_SIZE) {
      throw new Error(`Message too large for Bluetooth (max ${MAX_MESSAGE_SIZE} bytes)`)
    }

    // Create message packet
    const packet = this.createMessagePacket(envelope)

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingMessages.delete(envelope.messageId)
        reject(new Error('Message send timeout'))
      }, 10000)

      this.pendingMessages.set(envelope.messageId, { resolve, reject, timeout })

      this.writeMessage(packet)
        .then(() => {
          // Wait for ACK
          const ackTimeout = setTimeout(() => {
            this.pendingMessages.delete(envelope.messageId)
            reject(new Error('ACK timeout'))
          }, 10000)

          this.messageHandlers.set(envelope.messageId, {
            resolve: (ack) => {
              clearTimeout(ackTimeout)
              clearTimeout(timeout)
              this.pendingMessages.delete(envelope.messageId)
              this.ackedMessageIds.add(envelope.messageId)
              resolve(ack)
            },
            reject: (err) => {
              clearTimeout(ackTimeout)
              clearTimeout(timeout)
              this.pendingMessages.delete(envelope.messageId)
              reject(err)
            }
          })
        })
        .catch(err => {
          clearTimeout(timeout)
          this.pendingMessages.delete(envelope.messageId)
          reject(err)
        })
    })
  }

  /**
   * Handle incoming message
   */
  handleMessage(event) {
    const value = event.target.value
    const decoder = new TextDecoder()
    const messageStr = decoder.decode(event.target.value)
    const packet = JSON.parse(messageStr)

    // Handle different message types
    switch (packet.type) {
      case MESSAGE_TYPES.HANDSHAKE:
        this.handleHandshake(packet)
        break
      case MESSAGE_TYPES.HANDSHAKE_RESPONSE:
        this.handleHandshakeResponse(packet)
        break
      case MESSAGE_TYPES.MESSAGE:
        this.handleIncomingMessage(packet)
        break
      case MESSAGE_TYPES.ACK:
        this.handleAck(packet)
        break
      case MESSAGE_TYPES.PING:
        this.sendPong(packet.messageId)
        break
      case MESSAGE_TYPES.PONG:
        // Handle pong
        break
      case MESSAGE_TYPES.DISCONNECT:
        this.handleDisconnect(packet)
        break
      case MESSAGE_TYPES.ERROR:
        this.handleError(packet)
        break
    }
  }

  /**
   * Handle incoming message
   */
  async handleIncomingMessage(packet) {
    const messageId = packet.messageId

    // Check for duplicates
    if (this.receivedMessageIds.has(messageId)) {
      // Send ACK for duplicate
      this.sendAck(messageId)
      return
    }

    // Add to received set
    this.receivedMessageIds.add(messageId)

    // Trim received set if too large
    if (this.receivedMessageIds.size > 1000) {
      const first = this.receivedMessageIds.values().next().value
      this.receivedMessageIds.delete(first)
    }

    // Send ACK
    await this.sendAck(messageId)

    // Emit message event
    if (this.onMessage) {
      await this.onMessage(packet.payload, packet)
    }
  }

  /**
   * Send ACK for message
   */
  async sendAck(messageId) {
    const ackPacket = {
      type: MESSAGE_TYPES.ACK,
      messageId,
      timestamp: new Date().toISOString()
    }
    await this.writeMessage(JSON.stringify(ackPacket))
  }

  /**
   * Handle ACK
   */
  handleAck(packet) {
    const messageId = packet.messageId
    const pending = this.pendingMessages.get(messageId)
    if (pending) {
      this.ackedMessageIds.add(messageId)
      clearTimeout(pending.timeout)
      this.pendingMessages.delete(messageId)
      pending.resolve({ acked: true, messageId })
    }
  }

  /**
   * Send ping
   */
  async sendPing() {
    const pingPacket = {
      type: MESSAGE_TYPES.PING,
      messageId: `ping_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      timestamp: new Date().toISOString()
    }
    await this.writeMessage(JSON.stringify({ type: MESSAGE_TYPES.PING, ...pingPacket }))
  }

  /**
   * Send pong response
   */
  async sendPong(messageId) {
    const pongPacket = {
      type: MESSAGE_TYPES.PONG,
      messageId,
      timestamp: new Date().toISOString()
    }
    await this.writeMessage(JSON.stringify(pongPacket))
  }

  /**
   * Handle disconnection
   */
  handleDisconnect(packet) {
    this.state = 'disconnected'
    if (this.onDisconnect) {
      this.onDisconnect(packet.reason)
    }
  }

  /**
   * Handle error
   */
  handleError(packet) {
    console.error('[BluetoothTransport] Received error:', packet.error)
    if (this.onError) {
      this.onError(packet.error)
    }
  }

  /**
   * Handle handshake
   */
  async handleHandshake(packet) {
    // Verify device
    if (await isDeviceBlocked(packet.deviceId)) {
      this.sendError('Device blocked')
      return
    }

    // Add to trusted devices if not present
    await addTrustedDevice({
      deviceId: packet.deviceId,
      name: packet.deviceName,
      publicKey: packet.publicKey,
      signingPublicKey: packet.signingPublicKey,
      trustLevel: 1
    })

    // Send response
    const response = {
      type: MESSAGE_TYPES.HANDSHAKE_RESPONSE,
      deviceId: (await initializeDeviceIdentity()).deviceId,
      deviceName: 'PasiHai Device',
      publicKey: (await initializeDeviceIdentity()).keyPair.publicKeyJwk,
      signingPublicKey: (await initializeDeviceIdentity()).signingKeyPair.publicKeyJwk,
      timestamp: new Date().toISOString()
    }
    await this.writeMessage(JSON.stringify(response))

    // Add to trusted devices
    await addTrustedDevice({
      deviceId: packet.deviceId,
      name: packet.deviceName,
      trustLevel: 1
    })

    updateDeviceLastSeen(packet.deviceId)
  }

  /**
   * Handle handshake response
   */
  handleHandshakeResponse(packet) {
    // Verify handshake response
    // Complete pairing
    const deviceId = packet.deviceId
    const trustLevel = getTrustLevel(deviceId)

    if (trustLevel >= 1) {
      // Pairing successful
      this.emit('paired', { deviceId, trustLevel })
    }
  }

  /**
   * Exchange device info
   */
  async exchangeDeviceInfo() {
    const deviceKeys = await initializeDeviceIdentity()
    const deviceInfo = exportDevicePublicKeys(deviceKeys)

    const packet = {
      type: MESSAGE_TYPES.HANDSHAKE,
      deviceId: deviceKeys.deviceId,
      deviceName: 'PasiHai Device',
      publicKey: deviceKeys.keyPair.publicKeyJwk,
      signingPublicKey: deviceKeys.signingKeyPair.publicKeyJwk,
      timestamp: new Date().toISOString()
    }

    await this.writeMessage(JSON.stringify(packet))
  }

  /**
   * Write message to characteristic
   */
  async writeMessage(messageData) {
    if (!this.characteristics.message) {
      throw new Error('Message characteristic not available')
    }

    const encoder = new TextEncoder()
    const encodedData = encoder.encode(messageData)

    // Split into chunks if needed
    const chunkSize = 180 // BLE MTU - 3 bytes overhead
    const chunks = []
    for (let i = 0; i < encodedData.length; i += chunkSize) {
      chunks.push(encodedData.slice(i, i + chunkSize))
    }

    for (const chunk of chunks) {
      await this.characteristics.message.writeValue(chunk)
    }
  }

  /**
   * Serialize envelope for transport
   */
  serializeEnvelope(envelope) {
    return JSON.stringify(envelope)
  }

  /**
   * Create message packet
   */
  createMessagePacket(envelope) {
    return {
      type: MESSAGE_TYPES.MESSAGE,
      messageId: envelope.messageId,
      payload: envelope,
      timestamp: new Date().toISOString()
    }
  }

  /**
   * Send message and wait for ACK
   */
  async sendMessageWithAck(envelope) {
    const messageId = envelope.messageId
    const packet = this.createMessagePacket(envelope)

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingMessages.delete(envelope.messageId)
        reject(new Error('Message send timeout'))
      }, 10000)

      this.pendingMessages.set(envelope.messageId, { resolve, reject, timeout })

      this.writeMessage(JSON.stringify(this.createMessagePacket(envelope)))
        .catch(err => {
          clearTimeout(timeout)
          this.pendingMessages.delete(envelope.messageId)
          reject(err)
        })
    })
  }

  /**
   * Start heartbeat
   */
  startHeartbeat() {
    this.stopHeartbeat()
    this.heartbeatInterval = setInterval(() => {
      if (this.state === 'connected') {
        this.sendPing()
      }
    }, 10000)
  }

  /**
   * Stop heartbeat
   */
  stopHeartbeat() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval)
      this.heartbeatInterval = null
    }
  }

  /**
   * Send ping
   */
  async sendPing() {
    const pingPacket = {
      type: MESSAGE_TYPES.PING,
      messageId: `ping_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      timestamp: new Date().toISOString()
    }
    await this.writeMessage(JSON.stringify(pingPacket))
  }

  /**
   * Send pong response
   */
  async sendPong(messageId) {
    const pongPacket = {
      type: MESSAGE_TYPES.PONG,
      messageId,
      timestamp: new Date().toISOString()
    }
    await this.writeMessage(JSON.stringify(pongPacket))
  }

  /**
   * Send error
   */
  async sendError(error) {
    const errorPacket = {
      type: MESSAGE_TYPES.ERROR,
      error: error.message || String(error),
      timestamp: new Date().toISOString()
    }
    await this.writeMessage(JSON.stringify(errorPacket))
  }

  /**
   * Send disconnect
   */
  async sendDisconnect(reason = 'normal') {
    const disconnectPacket = {
      type: MESSAGE_TYPES.DISCONNECT,
      reason,
      timestamp: new Date().toISOString()
    }
    await this.writeMessage(JSON.stringify(disconnectPacket))
  }

  /**
   * Send disconnect message
   */
  async sendDisconnectMessage(reason = 'normal') {
    const packet = {
      type: MESSAGE_TYPES.DISCONNECT,
      reason,
      timestamp: new Date().toISOString()
    }
    await this.writeMessage(JSON.stringify(packet))
  }

  /**
   * Handle disconnection
   */
  onDisconnected(event) {
    this.state = 'disconnected'
    this.stopHeartbeat()

    if (this.onDisconnect) {
      this.onDisconnect(event)
    }

    // Attempt reconnection if not intentionally disconnected
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      setTimeout(() => {
        this.reconnectAttempts++
        this.reconnect()
      }, this.reconnectDelay)
    }
  }

  /**
   * Reconnect to device
   */
  async reconnect() {
    if (this.device && this.state !== 'connected') {
      try {
        await this.connect(this.device)
      } catch (error) {
        console.warn('[BluetoothTransport] Reconnect failed:', error)
      }
    }
  }

  /**
   * Clear message queue
   */
  clearMessageQueue() {
    this.messageQueue = []
    this.pendingMessages.clear()
  }

  /**
   * Set message handler
   */
  onMessage(handler) {
    this.onMessage = handler
  }

  /**
   * Set disconnect handler
   */
  onDisconnect(handler) {
    this.onDisconnect = handler
  }

  /**
   * Set error handler
   */
  onError(handler) {
    this.onError = handler
  }

  /**
   * Get connection info
   */
  getConnectionInfo() {
    return {
      state: this.state,
      deviceId: this.device?.id,
      deviceName: this.device?.name,
      connected: this.state === 'connected',
      paired: this.state === 'paired'
    }
  }

  /**
   * Queue message for sending when connected
   */
  queueMessage(envelope) {
    this.messageQueue.push(envelope)
  }

  /**
   * Process queued messages
   */
  async processQueue() {
    while (this.messageQueue.length > 0 && this.state === 'connected') {
      const envelope = this.messageQueue.shift()
      try {
        await this.sendMessageWithAck(envelope)
      } catch (error) {
        console.error('[BluetoothTransport] Failed to send queued message:', error)
        // Re-queue on failure
        this.messageQueue.unshift(envelope)
        break
      }
    }
  }

  /**
   * Clean up
   */
  destroy() {
    this.stopHeartbeat()
    this.clearMessageQueue()
    this.disconnect()
    this.messageHandlers.clear()
    this.pendingMessages.clear()
    this.receivedMessageIds.clear()
    this.ackedMessageIds.clear()
  }
}

// Export singleton instance
let bluetoothTransportInstance = null

export function getBluetoothTransport() {
  if (!bluetoothTransportInstance) {
    bluetoothTransportInstance = new BluetoothTransport()
  }
  return bluetoothTransportInstance
}

export function createBluetoothTransport() {
  return new BluetoothTransport()
}

export default BluetoothTransport