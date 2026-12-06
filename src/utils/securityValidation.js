// ══════════════════════════════════════════════════════════════
// PASIHAI — END-TO-END SECURITY & PRIVACY VALIDATION
//
// Implements comprehensive security validation for the offline relay engine.
// Includes encryption, authentication, authorization, integrity verification,
// replay protection, and privacy controls.
// ═══════════════════════════════════════════════════════════════

import { generateUUID } from './transmissionProtocol.js'

// Security constants
export const SECURITY_CONSTANTS = {
  // Encryption
  ENCRYPTION_ALGORITHM: 'AES-GCM',
  KEY_LENGTH: 256,
  IV_LENGTH: 12, // 96 bits for GCM
  TAG_LENGTH: 16,  // 128-bit authentication tag

  // Key derivation
  KDF_ALGORITHM: 'HKDF',
  KDF_HASH: 'SHA-256',
  KDF_SALT_LENGTH: 32,
  KDF_INFO: 'pasihai-messaging',

  // Signatures
  SIGNATURE_ALGORITHM: 'ECDSA',
  SIGNATURE_CURVE: 'P-256',
  SIGNATURE_HASH: 'SHA-256',

  // Key exchange
  KEX_ALGORITHM: 'ECDH',
  KEX_CURVE: 'P-256',

  // Session
  SESSION_KEY_DURATION_MS: 24 * 60 * 60 * 1000, // 24 hours
  MAX_SESSION_MESSAGES: 10000,
  SESSION_REKEY_THRESHOLD: 1000, // Rekey after N messages

  // Replay protection
  REPLAY_WINDOW_MS: 5 * 60 * 1000, // 5 minutes
  MAX_MESSAGE_AGE_MS: 24 * 60 * 60 * 1000, // 24 hours

  // Rate limiting
  MAX_MESSAGES_PER_MINUTE: 60,
  MAX_BYTES_PER_MINUTE: 1024 * 1024, // 1 MB/min

  // Crypto
  SALT_LENGTH: 32,
  TAG_LENGTH: 16
}

export const SECURITY_LEVELS = {
  NONE: 0,           // No encryption (public content only)
  TRANSPORT: 1,      // Transport-layer security only
  END_TO_END: 2,     // Full end-to-end encryption
  E2E_VERIFIED: 3    // E2E + identity verification
}

export const MESSAGE_TYPES = {
  SECURE_MESSAGE: 'secure_message',
  KEY_EXCHANGE: 'key_exchange',
  KEY_CONFIRMATION: 'key_confirmation',
  REKEY_REQUEST: 'rekey_request',
  REKEY_RESPONSE: 'rekey_response',
  REVOKE: 'revoke',
  VERIFICATION: 'verification'
}

class SecurityValidationEngine {
  constructor() {
    this.initialized = false
    this.deviceKeys = null
    this.activeSessions = new Map() // sessionId -> session info
    this.receivedNonces = new Set()
    this.messageSequenceNumbers = new Map() // senderId -> sequence number
    this.revokedDevices = new Set()
    this.trustedDevices = new Map() // deviceId -> trust info
    this.blockedDevices = new Set()
    this.messageRateLimiter = new Map() // senderId -> { count, windowStart }
    this.pendingVerifications = new Map()
    this.securityEvents = []
    this.maxSecurityEvents = 1000
  }

  /**
   * Initialize security engine
   */
  async initialize() {
    console.log('[SecurityValidation] Initializing...')

    // Load device keys from secure storage
    this.deviceKeys = await this.loadOrGenerateDeviceKeys()

    // Load trusted devices
    await this.loadTrustedDevices()

    // Load blocked devices
    await this.loadBlockedDevices()

    // Start cleanup interval
    this.startCleanupInterval()

    this.initialized = true
    console.log('[SecurityValidation] Initialized')
    return true
  }

  /**
   * Load or generate device keys from secure storage
   */
  async loadOrGenerateDeviceKeys() {
    // Try to load from secure storage (Keychain/Keystore via native plugin)
    try {
      const { Capacitor } = await import('@capacitor/core')
      if (Capacitor.isNativePlatform() && Capacitor.Plugins.PasihaiSecurity) {
        const plugin = Capacitor.Plugins.PasihaiSecurity
        const result = await plugin.loadKeys()
        if (result.keys) {
          return this.reconstructKeysFromJWK(result.keys)
        }
      }
    } catch (e) {
      console.warn('[SecurityValidation] Native secure storage not available:', e)
    }

    // Fallback to localStorage (for web/testing only)
    try {
      const stored = localStorage.getItem('pasihai_device_keys')
      if (stored) {
        const keys = JSON.parse(stored)
        return {
          deviceId: keys.deviceId,
          keyPair: {
            publicKey: await crypto.subtle.importKey(
              'jwk', keys.keyPair.publicKeyJwk,
              { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey', 'deriveBits']
            ),
            privateKey: await crypto.subtle.importKey(
              'jwk', keys.keyPair.privateKeyJwk,
              { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey', 'deriveBits']
            ),
            publicKeyJwk: keys.keyPair.publicKeyJwk,
            privateKeyJwk: keys.keyPair.privateKeyJwk
          },
          signingKeyPair: {
            publicKey: await crypto.subtle.importKey(
              'jwk', keys.signingKeyPair.publicKeyJwk,
              { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' }, true, ['verify']
            ),
            privateKey: await crypto.subtle.importKey(
              'jwk', keys.signingKeyPair.privateKeyJwk,
              { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' }, true, ['sign']
            ),
            publicKeyJwk: keys.signingKeyPair.publicKeyJwk,
            privateKeyJwk: keys.signingKeyPair.privateKeyJwk
          },
          createdAt: keys.createdAt,
          version: keys.version
        }
      }
    } catch (e) {
      console.warn('[SecurityValidation] Failed to load keys from localStorage:', e)
    }

    // Generate new keys
    const keys = await this.generateDeviceKeyPair()
    await this.storeDeviceKeys(keys)
    return keys
  }

  /**
   * Generate new device key pair
   */
  async generateDeviceKeyPair() {
    if (typeof crypto === 'undefined' || !crypto.subtle) {
      throw new Error('Web Crypto API not available')
    }

    const keyPair = await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true, ['deriveKey', 'deriveBits']
    )

    const signingKeyPair = await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' },
      true, ['sign', 'verify']
    )

    const publicKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey)
    const privateKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey)
    const signingPublicKeyJwk = await crypto.subtle.exportKey('jwk', signingKeyPair.publicKey)
    const signingPrivateKeyJwk = await crypto.subtle.exportKey('jwk', signingKeyPair.privateKey)

    const deviceId = generateUUID()

    const keys = {
      deviceId,
      keyPair: {
        publicKey: keyPair.publicKey,
        privateKey: keyPair.privateKey,
        publicKeyJwk,
        privateKeyJwk
      },
      signingKeyPair: {
        publicKey: signingKeyPair.publicKey,
        privateKey: signingKeyPair.privateKey,
        publicKeyJwk: signingPublicKeyJwk,
        privateKeyJwk: signingPrivateKeyJwk
      },
      createdAt: new Date().toISOString(),
      version: 1
    }

    await this.storeDeviceKeys(keys)
    return keys
  }

  /**
   * Reconstruct CryptoKey objects from JWK
   */
  reconstructKeysFromJWK(keys) {
    return {
      deviceId: keys.deviceId,
      keyPair: {
        publicKey: crypto.subtle.importKey('jwk', keys.keyPair.publicKeyJwk, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey', 'deriveBits']),
        privateKey: crypto.subtle.importKey('jwk', keys.keyPair.privateKeyJwk, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey', 'deriveBits']),
        publicKeyJwk: keys.keyPair.publicKeyJwk,
        privateKeyJwk: keys.keyPair.privateKeyJwk
      },
      signingKeyPair: {
        publicKey: crypto.subtle.importKey('jwk', keys.signingKeyPair.publicKeyJwk, { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' }, true, ['verify']),
        privateKey: crypto.subtle.importKey('jwk', keys.signingKeyPair.privateKeyJwk, { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' }, true, ['sign']),
        publicKeyJwk: keys.signingKeyPair.publicKeyJwk,
        privateKeyJwk: keys.signingKeyPair.privateKeyJwk
      },
      createdAt: keys.createdAt,
      version: keys.version
    }
  }

  /**
   * Store device keys (to secure storage or localStorage fallback)
   */
  async storeDeviceKeys(keys) {
    const data = {
      deviceId: keys.deviceId,
      keyPair: {
        publicKeyJwk: keys.keyPair.publicKeyJwk,
        privateKeyJwk: keys.keyPair.privateKeyJwk
      },
      signingKeyPair: {
        publicKeyJwk: keys.signingKeyPair.publicKeyJwk,
        privateKeyJwk: keys.signingKeyPair.privateKeyJwk
      },
      createdAt: keys.createdAt,
      version: keys.version
    }

    // Try native secure storage first
    try {
      const { Capacitor } = await import('@capacitor/core')
      if (Capacitor.isNativePlatform() && Capacitor.Plugins.PasihaiSecurity) {
        await Capacitor.Plugins.PasihaiSecurity.storeKeys(data)
        return
      }
    } catch (e) {
      console.warn('[SecurityValidation] Native secure storage not available, using localStorage fallback')
    }

    // Fallback to localStorage
    try {
      localStorage.setItem('pasihai_device_keys', JSON.stringify(data))
    } catch (e) {
      console.error('[SecurityValidation] Failed to store device keys:', e)
    }
  }

  /**
   * Load trusted devices
   */
  async loadTrustedDevices() {
    try {
      const stored = localStorage.getItem('pasihai_trusted_devices')
      if (stored) {
        const devices = JSON.parse(stored)
        this.trustedDevices = new Map(devices.map(d => [d.deviceId, d]))
      }
    } catch (e) {
      console.warn('[SecurityValidation] Failed to load trusted devices:', e)
    }
  }

  /**
   * Load blocked devices
   */
  async loadBlockedDevices() {
    try {
      const stored = localStorage.getItem('pasihai_blocked_devices')
      if (stored) {
        this.blockedDevices = new Set(JSON.parse(stored))
      }
    } catch (e) {
      console.warn('[SecurityValidation] Failed to load blocked devices:', e)
    }
  }

  /**
   * Start cleanup interval
   */
  startCleanupInterval() {
    setInterval(() => this.cleanup(), 60 * 60 * 1000) // 1 hour
  }

  /**
   * Cleanup expired data
   */
  cleanup() {
    const now = Date.now()

    // Clean up nonces older than replay window
    const replayWindow = SECURITY_CONSTANTS.REPLAY_WINDOW_MS
    for (const nonce of this.receivedNonces) {
      // Nonce format: timestamp_random
      const timestamp = parseInt(nonce.split('_')[0], 10)
      if (now - timestamp > replayWindow) {
        this.receivedNonces.delete(nonce)
      }
    }

    // Clean up rate limiter
    const windowMs = 60 * 1000 // 1 minute
    for (const [senderId, data] of this.messageRateLimiter) {
      if (now - data.windowStart > windowMs) {
        this.messageRateLimiter.delete(senderId)
      }
    }

    // Clean up security events
    if (this.securityEvents.length > this.maxSecurityEvents) {
      this.securityEvents = this.securityEvents.slice(-this.maxSecurityEvents)
    }
  }

  // ─────────────────────────────────────────────────────────────────
  // ENCRYPTION / DECRYPTION
  // ─────────────────────────────────────────────────────────────────

  /**
   * Encrypt message for recipient
   */
  async encryptMessage(plaintext, recipientPublicKey) {
    if (!this.deviceKeys) await this.initialize()

    // Generate ephemeral key for this message
    const ephemeralKeyPair = await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true, ['deriveKey', 'deriveBits']
    )

    // Derive shared secret
    const recipientKey = await crypto.subtle.importKey(
      'jwk', recipientPublicKey,
      { name: 'ECDH', namedCurve: 'P-256' }, true, []
    )

    const sharedSecret = await crypto.subtle.deriveBits(
      { name: 'ECDH', public: recipientKey },
      ephemeralKeyPair.privateKey,
      256
    )

    // Derive encryption key using HKDF
    const baseKey = await crypto.subtle.importKey('raw', sharedSecret, { name: 'HKDF' }, false, ['deriveKey'])
    const encryptionKey = await crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode('pasihai-encryption'), info: new TextEncoder().encode('message') },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    )

    // Generate random IV
    const iv = crypto.getRandomValues(new Uint8Array(SECURITY_CONSTANTS.IV_LENGTH))

    // Encrypt
    const encoder = new TextEncoder()
    const plaintextData = encoder.encode(typeof plaintext === 'string' ? plaintext : JSON.stringify(plaintext))
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      encryptionKey,
      plaintextData
    )

    // Export ephemeral public key
    const ephemeralPublicKeyJwk = await crypto.subtle.exportKey('jwk', ephemeralKeyPair.publicKey)

    return {
      ciphertext: new Uint8Array(ciphertext),
      iv,
      ephemeralPublicKey: ephemeralPublicKeyJwk,
      algorithm: 'AES-GCM'
    }
  }

  /**
   * Decrypt message
   */
  async decryptMessage(encryptedData, senderPublicKey) {
    if (!this.deviceKeys) await this.initialize()

    // Import sender's public key
    const senderKey = await crypto.subtle.importKey(
      'jwk', senderPublicKey,
      { name: 'ECDH', namedCurve: 'P-256' }, true, []
    )

    // Derive shared secret
    const sharedSecret = await crypto.subtle.deriveBits(
      { name: 'ECDH', public: senderKey },
      this.deviceKeys.keyPair.privateKey,
      256
    )

    // Derive encryption key using HKDF
    const baseKey = await crypto.subtle.importKey('raw', sharedSecret, { name: 'HKDF' }, false, ['deriveKey'])
    const encryptionKey = await crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode('pasihai-encryption'), info: new TextEncoder().encode('message') },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    )

    // Decrypt
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: encryptedData.iv },
      encryptionKey,
      encryptedData.ciphertext
    )

    const decoder = new TextDecoder()
    return decoder.decode(decrypted)
  }

  // ─────────────────────────────────────────────────────────────────
  // SIGNATURES
  // ─────────────────────────────────────────────────────────────────

  /**
   * Sign data
   */
  async signData(data) {
    if (!this.deviceKeys) await this.initialize()

    const encoder = new TextEncoder()
    const dataBuffer = encoder.encode(typeof data === 'string' ? data : JSON.stringify(data))

    const signature = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      this.deviceKeys.signingKeyPair.privateKey,
      dataBuffer
    )

    return new Uint8Array(signature)
  }

  /**
   * Verify signature
   */
  async verifySignature(data, signature, signerPublicKey) {
    const encoder = new TextEncoder()
    const dataBuffer = encoder.encode(typeof data === 'string' ? data : JSON.stringify(data))

    const publicKey = await crypto.subtle.importKey(
      'jwk', signerPublicKey,
      { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' }, true, ['verify']
    )

    return await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      signature,
      dataBuffer
    )
  }

  // ─────────────────────────────────────────────────────────────────
  // REPLAY PROTECTION
  // ─────────────────────────────────────────────────────────────────

  /**
   * Check and record nonce
   */
  checkNonce(nonce) {
    if (this.receivedNonces.has(nonce)) {
      return { valid: false, reason: 'duplicate_nonce' }
    }

    // Check timestamp in nonce
    const timestamp = parseInt(nonce.split('_')[0], 10)
    const now = Date.now()
    if (now - timestamp > SECURITY_CONSTANTS.REPLAY_WINDOW_MS) {
      return { valid: false, reason: 'nonce_expired' }
    }

    this.receivedNonces.add(nonce)
    return { valid: true }
  }

  /**
   * Generate nonce
   */
  generateNonce() {
    return `${Date.now()}_${crypto.getRandomValues(new Uint32Array(1))[0]}`
  }

  // ─────────────────────────────────────────────────────────────────
  // RATE LIMITING
  // ─────────────────────────────────────────────────────────────────

  checkRateLimit(senderId, messageSize = 0) {
    const now = Date.now()
    const windowMs = 60 * 1000 // 1 minute

    let data = this.messageRateLimiter.get(senderId)
    if (!data || now - data.windowStart > 60000) {
      data = { count: 0, bytes: 0, windowStart: now }
      this.messageRateLimiter.set(senderId, data)
    }

    if (data.count >= SECURITY_CONSTANTS.MAX_MESSAGES_PER_MINUTE) {
      return { allowed: false, reason: 'rate_limit_messages' }
    }

    if (data.bytes + messageSize > SECURITY_CONSTANTS.MAX_BYTES_PER_MINUTE) {
      return { allowed: false, reason: 'rate_limit_bytes' }
    }

    data.count++
    data.bytes += messageSize
    return { allowed: true }
  }

  // ─────────────────────────────────────────────────────────────────
  // DEVICE TRUST & AUTHORIZATION
  // ─────────────────────────────────────────────────────────────────

  isDeviceTrusted(deviceId) {
    return this.trustedDevices.has(deviceId)
  }

  getTrustLevel(deviceId) {
    const device = this.trustedDevices.get(deviceId)
    return device?.trustLevel || 0
  }

  isDeviceBlocked(deviceId) {
    return this.blockedDevices.has(deviceId)
  }

  blockDevice(deviceId) {
    this.blockedDevices.add(deviceId)
    this.saveBlockedDevices()
  }

  unblockDevice(deviceId) {
    this.blockedDevices.delete(deviceId)
    this.saveBlockedDevices()
  }

  async addTrustedDevice(deviceInfo) {
    this.trustedDevices.set(deviceInfo.deviceId, {
      ...deviceInfo,
      addedAt: new Date().toISOString(),
      lastSeen: new Date().toISOString()
    })
    await this.saveTrustedDevices()
  }

  saveTrustedDevices() {
    try {
      localStorage.setItem('pasihai_trusted_devices', JSON.stringify(Array.from(this.trustedDevices.entries())))
    } catch (e) {
      console.error('[SecurityValidation] Failed to save trusted devices:', e)
    }
  }

  saveBlockedDevices() {
    try {
      localStorage.setItem('pasihai_blocked_devices', JSON.stringify(Array.from(this.blockedDevices)))
    } catch (e) {
      console.error('[SecurityValidation] Failed to save blocked devices:', e)
    }
  }

  // ─────────────────────────────────────────────────────────────────
  // MESSAGE SECURITY
  // ─────────────────────────────────────────────────────────────────

  /**
   * Secure a message for transmission
   */
  async secureMessage(message, recipientId, recipientPublicKey) {
    // Check rate limit
    const rateLimit = this.checkRateLimit(recipientId, JSON.stringify(message).length)
    if (!rateLimit.allowed) {
      throw new Error(`Rate limit exceeded: ${rateLimit.reason}`)
    }

    // Generate nonce
    const nonce = this.generateNonce()
    const timestamp = Date.now()

    // Encrypt message
    const encrypted = await this.encryptMessage(message, recipientPublicKey)

    // Sign the encrypted payload
    const payload = {
      nonce,
      timestamp,
      ciphertext: Array.from(encrypted.ciphertext),
      iv: Array.from(encrypted.iv),
      ephemeralPublicKey: encrypted.ephemeralPublicKey,
      algorithm: encrypted.algorithm
    }

    const payloadBytes = new TextEncoder().encode(JSON.stringify(payload))
    const signature = await this.signData(payloadBytes)

    return {
      payload,
      signature: Array.from(signature),
      senderId: this.deviceKeys.deviceId,
      securityLevel: SECURITY_LEVELS.END_TO_END
    }
  }

  /**
   * Verify and decrypt incoming message
   */
  async verifyAndDecryptMessage(secureMessage, senderPublicKey, signerPublicKey) {
    // Verify signature
    const payloadBytes = new TextEncoder().encode(JSON.stringify(secureMessage.payload))
    const valid = await this.verifySignature(payloadBytes, new Uint8Array(secureMessage.signature), signerPublicKey)
    if (!valid) {
      throw new Error('Signature verification failed')
    }

    // Check nonce
    const nonceCheck = this.checkNonce(secureMessage.payload.nonce)
    if (!nonceCheck.valid) {
      throw new Error(`Nonce check failed: ${nonceCheck.reason}`)
    }

    // Check message age
    const now = Date.now()
    if (now - secureMessage.payload.timestamp > SECURITY_CONSTANTS.MAX_MESSAGE_AGE_MS) {
      throw new Error('Message too old')
    }

    // Decrypt
    const decrypted = await this.decryptMessage(secureMessage.payload, senderPublicKey)
    return JSON.parse(decrypted)
  }

  // ─────────────────────────────────────────────────────────────────
  // SECURITY EVENTS & AUDIT
  // ─────────────────────────────────────────────────────────────────

  logSecurityEvent(event) {
    this.securityEvents.push({
      ...event,
      timestamp: new Date().toISOString()
    })
    if (this.securityEvents.length > this.maxSecurityEvents) {
      this.securityEvents.shift()
    }
  }

  getSecurityEvents(limit = 100) {
    return this.securityEvents.slice(-limit)
  }

  // ─────────────────────────────────────────────────────────────────
  // EXPORT
  // ─────────────────────────────────────────────────────────────────

  /**
   * Export public keys for sharing
   */
  exportPublicKeys() {
    if (!this.deviceKeys) return null
    return {
      deviceId: this.deviceKeys.deviceId,
      publicKey: this.deviceKeys.keyPair.publicKeyJwk,
      signingPublicKey: this.deviceKeys.signingKeyPair.publicKeyJwk,
      createdAt: this.deviceKeys.createdAt
    }
  }
}

// Export singleton
let securityEngineInstance = null

export function getSecurityEngine() {
  if (!securityEngineInstance) {
    securityEngineInstance = new SecurityValidationEngine()
  }
  return securityEngineInstance
}

export function createSecurityEngine() {
  return new SecurityValidationEngine()
}

export default SecurityValidationEngine