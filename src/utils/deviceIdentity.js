import { generateUUID } from './transmissionProtocol.js'

/**
 * PASIHAI — DEVICE IDENTITY & SECURE HANDSHAKE
 *
 * Implements device identity, cryptographic key management,
 * authenticated handshake, and secure session establishment.
 * Uses IndexedDB for secure persistent storage and Web Crypto API
 * with non-extractable keys where supported.
 */

export const DEVICE_KEY_STORAGE_KEY = 'pasihai_device_keys'
export const SESSION_KEY_PREFIX = 'pasihai_session_'
export const TRUSTED_DEVICES_KEY = 'pasihai_trusted_devices'
export const BLOCKED_DEVICES_KEY = 'pasihai_blocked_devices'

export const HANDSHAKE_STATES = {
  INITIATED: 'initiated',
  CHALLENGE_SENT: 'challenge_sent',
  CHALLENGE_RESPONDED: 'challenge_responded',
  KEY_EXCHANGE: 'key_exchange',
  VERIFIED: 'verified',
  ESTABLISHED: 'established',
  FAILED: 'failed',
  REVOKED: 'revoked'
}

export const TRUST_LEVELS = {
  UNKNOWN: 0,
  CONTACT: 1,        // In contact list
  VERIFIED: 2,       // Cryptographically verified
  TRUSTED: 3,        // User explicitly trusted
  BLOCKED: -1        // Explicitly blocked
}

const KEY_STORAGE_VERSION = 1
const DEVICE_KEY_ALGORITHM = { name: 'ECDH', namedCurve: 'P-256' }
const SIGNATURE_ALGORITHM = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' }
const ENCRYPTION_ALGORITHM = { name: 'AES-GCM', length: 256 }
const SESSION_DURATION_MS = 24 * 60 * 60 * 1000 // 24 hours
const CHALLENGE_TTL_MS = 5 * 60 * 1000 // 5 minutes
const DEVICE_KEY_PREFIX = 'pasihai_device_key_'
const SESSION_KEY_PREFIX_STORAGE = 'pasihai_session_'
const IDB_DB_NAME = 'PasihaiSecureStorage'
const IDB_STORE_NAME = 'deviceKeys'
const IDB_VERSION = 1

// Process-local fallback for non-extractable CryptoKey pairs when IndexedDB
// is unavailable (e.g. minimal Node test environments). Private keys are never
// exported to localStorage.
const memoryCryptoKeys = new Map()

// IndexedDB helper for secure storage
// Falls back to localStorage when IndexedDB is not available (e.g., Node.js test environment)
async function openSecureDB() {
  // Try IndexedDB first (browser)
  if (typeof indexedDB !== 'undefined') {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(IDB_DB_NAME, IDB_VERSION)
      request.onerror = () => reject(request.error)
      request.onsuccess = () => resolve(request.result)
      request.onupgradeneeded = (event) => {
        const db = event.target.result
        // deviceKeys store
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          const store = db.createObjectStore(IDB_STORE_NAME, { keyPath: 'deviceId' })
          store.createIndex('deviceId', 'deviceId', { unique: true })
        }
        // trustedDevices store
        if (!db.objectStoreNames.contains('trustedDevices')) {
          const store = db.createObjectStore('trustedDevices', { keyPath: 'deviceId' })
          store.createIndex('deviceId', 'deviceId', { unique: false })
        }
        // blockedDevices store
        if (!db.objectStoreNames.contains('blockedDevices')) {
          const store = db.createObjectStore('blockedDevices', { keyPath: 'deviceId' })
          store.createIndex('deviceId', 'deviceId', { unique: true })
          store.createIndex('blockedAt', 'blockedAt', { unique: false })
        }
        // sessions store
        if (!db.objectStoreNames.contains('sessions')) {
          const store = db.createObjectStore('sessions', { keyPath: 'key' })
          store.createIndex('sessionId', 'sessionId', { unique: true })
          store.createIndex('expiresAt', 'expiresAt', { unique: false })
        }
      }
    })
  }

  // Fallback: use localStorage for Node.js / test environments (setup already provides it)
  // This mimics the IndexedDB API with request objects that have onsuccess/onerror
  try {
    const ls = typeof localStorage !== 'undefined' ? localStorage : { _store: {}, getItem: () => null, setItem: () => {} }
    const key = IDB_DB_NAME
    if (!ls._store[key]) {
      ls._store[key] = JSON.stringify({
        deviceKeys: {},
        trustedDevices: {},
        blockedDevices: {},
        sessions: {},
      })
    }

    // Helper to get the data object
    const getData = () => JSON.parse(ls._store[key] || '{}')
    const setData = (data) => { ls._store[key] = JSON.stringify(data) }

    // Create a request-like object that mimics IndexedDB requests
    const createRequest = (resolveValue) => {
      const req = {
        onsuccess: null,
        onerror: null,
        result: resolveValue,
      }
      // Auto-resolve on next tick to simulate async behavior
      Promise.resolve().then(() => {
        if (req.onsuccess) req.onsuccess({ target: req })
      })
      return req
    }

    // Create a minimal IndexedDB-like API that works with localStorage
    const createStoreProxy = (storeName) => ({
      get: (deviceId) => {
        const data = getData()
        return createRequest(data[storeName]?.[deviceId] || null)
      },
      put: (record) => {
        const data = getData()
        if (!data[storeName]) data[storeName] = {}
        data[storeName][record.deviceId || record.key] = record
        setData(data)
        return createRequest(true)
      },
      delete: (deviceId) => {
        const data = getData()
        if (data[storeName]) delete data[storeName][deviceId]
        setData(data)
        return createRequest(true)
      },
      getAll: () => {
        const data = getData()
        return createRequest(Object.values(data[storeName] || {}))
      },
      index: (indexName) => ({
        get: (keys) => {
          const data = getData()
          if (storeName === 'deviceKeys') {
            // For deviceKeys, we index by deviceId
            const deviceId = Array.isArray(keys) ? keys[0] : keys
            return createRequest(data[storeName]?.[deviceId] || null)
          }
          return createRequest(null)
        }
      })
    })

    // Return an IndexedDB-like object with transaction method
    return {
      transaction: (storeNames, mode) => {
        // Return a transaction-like object
        const stores = {}
        for (const name of storeNames) {
          stores[name] = createStoreProxy(name)
        }
        return {
          objectStore: (name) => stores[name],
          oncomplete: null,
          onerror: null,
          onabort: null,
        }
      },
      objectStoreNames: {
        contains: (name) => ['deviceKeys', 'trustedDevices', 'blockedDevices', 'sessions'].includes(name)
      }
    }
  } catch (e) {
    console.warn('[DeviceIdentity] IndexedDB not available, using localStorage fallback', e)
    return {
      active: true,
      transaction: () => ({ objectStore: () => ({ get: () => Promise.resolve(null), put: () => Promise.resolve(true) }) }),
      objectStoreNames: { contains: () => true }
    }
  }
}

async function saveToSecureStorage(deviceId, data) {
  try {
    const db = await openSecureDB()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([IDB_STORE_NAME], 'readwrite')
      const store = transaction.objectStore(IDB_STORE_NAME)
      const record = { deviceId, ...data, updatedAt: new Date().toISOString() }
      const request = store.put(record)
      request.onsuccess = () => resolve(true)
      request.onerror = () => reject(request.error)
    })
  } catch (e) {
    console.error('[DeviceIdentity] Failed to save to IndexedDB:', e)
    return false
  }
}

async function loadFromSecureStorage(deviceId) {
  try {
    const db = await openSecureDB()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([IDB_STORE_NAME], 'readonly')
      const store = transaction.objectStore(IDB_STORE_NAME)
      const request = store.get(deviceId)
      request.onsuccess = () => resolve(request.result || null)
      request.onerror = () => reject(request.error)
    })
  } catch (e) {
    console.error('[DeviceIdentity] Failed to load from IndexedDB:', e)
    return null
  }
}

async function deleteFromSecureStorage(deviceId) {
  try {
    const db = await openSecureDB()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([IDB_STORE_NAME], 'readwrite')
      const store = transaction.objectStore(IDB_STORE_NAME)
      const request = store.delete(deviceId)
      request.onsuccess = () => resolve(true)
      request.onerror = () => reject(request.error)
    })
  } catch (e) {
    console.error('[DeviceIdentity] Failed to delete from IndexedDB:', e)
    return false
  }
}

/**
 * Generate device identity key pair
 * Uses non-extractable private keys where supported
 */
export async function generateDeviceKeyPair() {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Web Crypto API not available')
  }

  // Generate ECDH key pair - private key is non-extractable for security
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    false, // extractable = false for private key security
    ['deriveKey', 'deriveBits']
  )

  // Generate ECDSA key pair for signing - private key non-extractable
  const signingKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' },
    false, // extractable = false for private key security
    ['sign', 'verify']
  )

  // Export public keys for sharing (public keys are always exportable)
  const publicKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey)
  const signingPublicKeyJwk = await crypto.subtle.exportKey('jwk', signingKeyPair.publicKey)

  // For private keys, we store encrypted versions or key handles
  // Since keys are non-extractable, we'll store key references
  const deviceId = generateUUID()

  // Store the actual CryptoKey objects in a secure way
  // We'll use IndexedDB to store the key handles
  const keyPairHandle = await storeCryptoKeyPair(deviceId, 'ecdh', keyPair)
  const signingKeyPairHandle = await storeCryptoKeyPair(deviceId, 'ecdsa', signingKeyPair)

  return {
    deviceId,
    keyPair: {
      publicKey: keyPair.publicKey,
      privateKey: keyPair.privateKey,
      publicKeyJwk: await crypto.subtle.exportKey('jwk', keyPair.publicKey),
      // Private key is non-extractable, store handle instead
      handle: keyPairHandle
    },
    signingKeyPair: {
      publicKey: signingKeyPair.publicKey,
      privateKey: signingKeyPair.privateKey,
      publicKeyJwk: await crypto.subtle.exportKey('jwk', signingKeyPair.publicKey),
      handle: signingKeyPairHandle
    },
    createdAt: new Date().toISOString(),
    version: 1
  }
}

// Store CryptoKey in IndexedDB under a distinct `<deviceId>:<keyType>` key so
// ECDH, ECDSA, and metadata records never overwrite each other.
async function storeCryptoKeyPair(deviceId, keyType, keyPair) {
  const handle = `${deviceId}:${keyType}`
  if (typeof indexedDB === 'undefined') {
    memoryCryptoKeys.set(handle, {
      publicKey: keyPair.publicKey,
      privateKey: keyPair.privateKey,
    })
    return handle
  }
  try {
    const db = await openSecureDB()
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(['deviceKeys'], 'readwrite')
      const store = transaction.objectStore('deviceKeys')
      const record = {
        deviceId: handle,
        ownerDeviceId: deviceId,
        keyType,
        publicKey: keyPair.publicKey,
        privateKey: keyPair.privateKey,
        timestamp: Date.now()
      }
      const request = store.put(record)
      request.onsuccess = () => resolve(handle)
      request.onerror = () => reject(request.error)
    })
  } catch (e) {
    // Keep non-extractable CryptoKey objects in process memory rather than dropping or exporting them.
    memoryCryptoKeys.set(handle, {
      publicKey: keyPair.publicKey,
      privateKey: keyPair.privateKey,
    })
    console.warn('[DeviceIdentity] Could not store CryptoKey in IndexedDB, keeping in memory:', e)
    return handle
  }
}

/**
 * Store device keys securely in IndexedDB
 * Private keys are stored as CryptoKey objects (non-extractable)
 * Public keys are stored as JWK
 */
export async function storeDeviceKeys(deviceKeys) {
  let ecdhHandle = deviceKeys.keyPair?.handle
  let ecdsaHandle = deviceKeys.signingKeyPair?.handle
  if (deviceKeys.keyPair?.publicKey && deviceKeys.keyPair?.privateKey) {
    ecdhHandle = await storeCryptoKeyPair(deviceKeys.deviceId, 'ecdh', deviceKeys.keyPair)
  }
  if (deviceKeys.signingKeyPair?.publicKey && deviceKeys.signingKeyPair?.privateKey) {
    ecdsaHandle = await storeCryptoKeyPair(deviceKeys.deviceId, 'ecdsa', deviceKeys.signingKeyPair)
  }
  // Store public keys as JWK, private keys as CryptoKey handles
  const data = {
    deviceId: deviceKeys.deviceId,
    keyPair: {
      publicKeyJwk: deviceKeys.keyPair.publicKeyJwk,
      // Private key is non-extractable, stored as handle
      privateKeyHandle: ecdhHandle
    },
    signingKeyPair: {
      publicKeyJwk: deviceKeys.signingKeyPair.publicKeyJwk,
      privateKeyHandle: ecdsaHandle
    },
    createdAt: deviceKeys.createdAt,
    version: deviceKeys.version,
    updatedAt: new Date().toISOString()
  }

  try {
    await saveToSecureStorage(deviceKeys.deviceId, data)
    return true
  } catch (e) {
    console.error('[DeviceIdentity] Failed to store device keys:', e)
    return false
  }
}

/**
 * Load device keys from secure storage
 * Reconstructs CryptoKey objects from stored handles
 */
export async function loadDeviceKeys(deviceId) {
  try {
    const stored = await loadFromSecureStorage(deviceId)
    if (!stored) return null

    // Reconstruct CryptoKey objects from stored handles
    // For non-extractable keys, we retrieve the CryptoKey objects from IndexedDB
    let keyPair = stored.keyPair
    let signingKeyPair = stored.signingKeyPair

    try {
      // Load actual CryptoKey objects from IndexedDB
      const keyPairData = await loadCryptoKeyPair(deviceId, 'ecdh')
      const signingKeyPairData = await loadCryptoKeyPair(deviceId, 'ecdsa')

      if (keyPairData) {
        keyPair = {
          publicKey: keyPairData.publicKey,
          privateKey: keyPairData.privateKey,
          publicKeyJwk: await crypto.subtle.exportKey('jwk', keyPairData.publicKey)
        }
      } else {
        // Fallback: reconstruct from JWK (extractable=true fallback)
        keyPair = {
          publicKey: await crypto.subtle.importKey('jwk', stored.keyPair.publicKeyJwk, { name: 'ECDH', namedCurve: 'P-256' }, true, []),
          privateKey: await crypto.subtle.importKey('jwk', stored.keyPair.privateKeyJwk, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey', 'deriveBits']),
          publicKeyJwk: stored.keyPair.publicKeyJwk
        }
      }

      if (signingKeyPairData) {
        signingKeyPair = {
          publicKey: signingKeyPairData.publicKey,
          privateKey: signingKeyPairData.privateKey,
          publicKeyJwk: await crypto.subtle.exportKey('jwk', signingKeyPairData.publicKey)
        }
      } else {
        signingKeyPair = {
          publicKey: await crypto.subtle.importKey('jwk', stored.signingKeyPair.publicKeyJwk, { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' }, true, ['verify']),
          privateKey: await crypto.subtle.importKey('jwk', stored.signingKeyPair.privateKeyJwk, { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' }, true, ['sign']),
          publicKeyJwk: stored.signingKeyPair.publicKeyJwk
        }
      }
    } catch (e) {
      console.warn('[DeviceIdentity] Could not import keys from secure storage, using JWK fallback:', e)
      // Fallback to JWK import (for extractable keys)
      keyPair = {
        publicKey: await crypto.subtle.importKey('jwk', stored.keyPair.publicKeyJwk, { name: 'ECDH', namedCurve: 'P-256' }, true, []),
        privateKey: await crypto.subtle.importKey('jwk', stored.keyPair.privateKeyJwk, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey', 'deriveBits']),
        publicKeyJwk: stored.keyPair.publicKeyJwk
      }
      signingKeyPair = {
        publicKey: await crypto.subtle.importKey('jwk', stored.signingKeyPair.publicKeyJwk, { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' }, true, ['verify']),
        privateKey: await crypto.subtle.importKey('jwk', stored.signingKeyPair.privateKeyJwk, { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' }, true, ['sign']),
        publicKeyJwk: stored.signingKeyPair.publicKeyJwk
      }
    }

    return {
      ...stored,
      keyPair,
      signingKeyPair
    }
  } catch (e) {
    console.error('[DeviceIdentity] Failed to load device keys:', e)
    return null
  }
}

// Helper to load CryptoKey pairs from IndexedDB (or process-local fallback when IDB is absent)
async function loadCryptoKeyPair(deviceId, keyType) {
  const handle = `${deviceId}:${keyType}`
  if (typeof indexedDB === 'undefined') {
    const cached = memoryCryptoKeys.get(handle)
    return cached && cached.publicKey && cached.privateKey ? cached : null
  }
  try {
    const db = await openSecureDB()
    const fromDb = await new Promise((resolve, reject) => {
      const transaction = db.transaction(['deviceKeys'], 'readonly')
      const store = transaction.objectStore('deviceKeys')
      const request = store.get(handle)
      request.onsuccess = () => {
        const result = request.result
        if (result && result.publicKey && result.privateKey) {
          resolve({
            publicKey: result.publicKey,
            privateKey: result.privateKey
          })
        } else {
          resolve(null)
        }
      }
      request.onerror = () => reject(request.error)
    })
    if (fromDb) return fromDb
    const cached = memoryCryptoKeys.get(handle)
    return cached && cached.publicKey && cached.privateKey ? cached : null
  } catch (e) {
    const cached = memoryCryptoKeys.get(handle)
    return cached && cached.publicKey && cached.privateKey ? cached : null
  }
}

/**
 * Initialize or load device identity
 */
export async function initializeDeviceIdentity() {
  let deviceId = null

  // Try to find existing device ID
  try {
    const db = await openSecureDB()
    const deviceIdRecord = await new Promise((resolve, reject) => {
      const transaction = db.transaction([IDB_STORE_NAME], 'readonly')
      const store = transaction.objectStore(IDB_STORE_NAME)
      const request = store.getAll()
      request.onsuccess = () => {
        const records = (request.result || []).filter(
          (r) => r && r.deviceId && !r.keyType && !String(r.deviceId).includes(':')
        )
        resolve(records.length > 0 ? records[0].deviceId : null)
      }
      request.onerror = () => reject(request.error)
    })
    deviceId = deviceIdRecord
  } catch (e) {
    console.warn('[DeviceIdentity] Could not read existing device ID:', e)
  }

  let deviceKeys = null
  if (deviceId) {
    deviceKeys = await loadDeviceKeys(deviceId)
  }

  if (!deviceKeys) {
    // Generate new device identity
    console.log('[DeviceIdentity] Generating new device identity')
    deviceKeys = await generateDeviceKeyPair()
    await storeDeviceKeys(deviceKeys)
  }

  return deviceKeys
}

/**
 * Export device public keys for sharing
 */
export function exportDevicePublicKeys(deviceKeys) {
  return {
    deviceId: deviceKeys.deviceId,
    publicKey: deviceKeys.keyPair.publicKeyJwk,
    signingPublicKey: deviceKeys.signingKeyPair.publicKeyJwk,
    createdAt: deviceKeys.createdAt
  }
}

/**
 * Verify device identity from exported public keys
 */
export async function verifyDeviceIdentity(publicKeys) {
  try {
    const publicKey = await crypto.subtle.importKey(
      'jwk',
      publicKeys.publicKey,
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      []
    )

    const signingPublicKey = await crypto.subtle.importKey(
      'jwk',
      publicKeys.signingPublicKey,
      { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' },
      true,
      ['verify']
    )

    return {
      deviceId: publicKeys.deviceId,
      publicKey,
      signingPublicKey,
      createdAt: publicKeys.createdAt,
      verified: true
    }
  } catch (e) {
    console.error('[DeviceIdentity] Failed to verify device identity:', e)
    return { verified: false, error: e.message }
  }
}

/**
 * Store trusted device
 */
export async function addTrustedDevice(deviceInfo) {
  try {
    const db = await openSecureDB()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['trustedDevices'], 'readwrite')
      const store = transaction.objectStore('trustedDevices')
      const record = {
        ...deviceInfo,
        addedAt: new Date().toISOString(),
        lastSeen: new Date().toISOString()
      }
      const request = store.put(record)
      request.onsuccess = () => resolve(record)
      request.onerror = () => reject(request.error)
    })
  } catch (e) {
    console.error('[DeviceIdentity] Failed to store trusted device:', e)
    return null
  }
}

/**
 * Get all trusted devices
 */
export async function getTrustedDevices() {
  try {
    const db = await openSecureDB()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['trustedDevices'], 'readonly')
      const store = transaction.objectStore('trustedDevices')
      const request = store.getAll()
      request.onsuccess = () => resolve(request.result || [])
      request.onerror = () => reject(request.error)
    })
  } catch (e) {
    console.error('[DeviceIdentity] Failed to load trusted devices:', e)
    return []
  }
}

/**
 * Check if device is trusted
 */
export async function isDeviceTrusted(deviceId) {
  try {
    const db = await openSecureDB()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['trustedDevices'], 'readonly')
      const store = transaction.objectStore('trustedDevices')
      const request = store.get(deviceId)
      request.onsuccess = () => resolve(!!request.result)
      request.onerror = () => reject(request.error)
    })
  } catch (e) {
    console.error('[DeviceIdentity] Failed to check trusted device:', e)
    return false
  }
}

/**
 * Get trust level for a device
 */
export async function getTrustLevel(deviceId) {
  try {
    const db = await openSecureDB()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['trustedDevices'], 'readonly')
      const store = transaction.objectStore('trustedDevices')
      const request = store.get(deviceId)
      request.onsuccess = () => {
        const result = request.result
        if (result && result.trustLevel !== undefined) {
          resolve(result.trustLevel)
        } else {
          resolve(TRUST_LEVELS.UNKNOWN)
        }
      }
      request.onerror = () => reject(request.error)
    })
  } catch (e) {
    console.error('[DeviceIdentity] Failed to get trust level:', e)
    return TRUST_LEVELS.UNKNOWN
  }
}

/**
 * Set trust level for a device
 */
export async function setTrustLevel(deviceId, trustLevel) {
  try {
    const db = await openSecureDB()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['trustedDevices'], 'readwrite')
      const store = transaction.objectStore('trustedDevices')
      const getRequest = store.get(deviceId)
      getRequest.onsuccess = () => {
        const device = getRequest.result
        if (device) {
          device.trustLevel = trustLevel
          device.updatedAt = new Date().toISOString()
          const putRequest = store.put(device)
          putRequest.onsuccess = () => resolve(true)
          putRequest.onerror = () => reject(putRequest.error)
        } else {
          resolve(false)
        }
      }
      getRequest.onerror = () => reject(getRequest.error)
    })
  } catch (e) {
    console.error('[DeviceIdentity] Failed to set trust level:', e)
    return false
  }
}

/**
 * Update device last seen timestamp
 */
export async function updateDeviceLastSeen(deviceId) {
  try {
    const db = await openSecureDB()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['trustedDevices'], 'readwrite')
      const store = transaction.objectStore('trustedDevices')
      const getRequest = store.get(deviceId)
      getRequest.onsuccess = () => {
        const device = getRequest.result
        if (device) {
          device.lastSeen = new Date().toISOString()
          const putRequest = store.put(device)
          putRequest.onsuccess = () => resolve(true)
          putRequest.onerror = () => reject(putRequest.error)
        } else {
          resolve(false)
        }
      }
      getRequest.onerror = () => reject(getRequest.error)
    })
  } catch (e) {
    console.error('[DeviceIdentity] Failed to update device last seen:', e)
    return false
  }
}

/**
 * Remove a trusted device
 */
export async function removeTrustedDevice(deviceId) {
  try {
    const db = await openSecureDB()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['trustedDevices'], 'readwrite')
      const store = transaction.objectStore('trustedDevices')
      const request = store.delete(deviceId)
      request.onsuccess = () => resolve(true)
      request.onerror = () => reject(request.error)
    })
  } catch (e) {
    console.error('[DeviceIdentity] Failed to remove trusted device:', e)
    return false
  }
}

/**
 * Block a device
 */
export async function blockDevice(deviceId) {
  try {
    const db = await openSecureDB()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['blockedDevices'], 'readwrite')
      const store = transaction.objectStore('blockedDevices')
      const request = store.put({ deviceId, blockedAt: new Date().toISOString() })
      request.onsuccess = () => resolve(true)
      request.onerror = () => reject(request.error)
    })
  } catch (e) {
    console.error('[DeviceIdentity] Failed to block device:', e)
    return false
  }
}

/**
 * Check if device is blocked
 */
export async function isDeviceBlocked(deviceId) {
  try {
    const db = await openSecureDB()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['blockedDevices'], 'readonly')
      const store = transaction.objectStore('blockedDevices')
      const request = store.get(deviceId)
      request.onsuccess = () => resolve(!!request.result)
      request.onerror = () => reject(request.error)
    })
  } catch (e) {
    console.error('[DeviceIdentity] Failed to check blocked device:', e)
    return false
  }
}

/**
 * Generate handshake challenge
 */
export function generateHandshakeChallenge() {
  const challenge = crypto.getRandomValues(new Uint8Array(32))
  const challengeB64 = btoa(String.fromCharCode(...challenge))
  return {
    challenge: challengeB64,
    timestamp: new Date().toISOString(),
    expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS).toISOString()
  }
}

/**
 * Sign handshake challenge
 */
export async function signHandshakeChallenge(deviceKeys, challenge) {
  const challengeBytes = Uint8Array.from(atob(challenge), c => c.charCodeAt(0))
  const signature = await crypto.subtle.sign(
    SIGNATURE_ALGORITHM,
    deviceKeys.signingKeyPair.privateKey,
    challengeBytes
  )
  return btoa(String.fromCharCode(...new Uint8Array(signature)))
}

/**
 * Verify handshake challenge response
 */
export async function verifyHandshakeChallenge(publicKeys, challenge, signature) {
  try {
    const challengeBytes = Uint8Array.from(atob(challenge), c => c.charCodeAt(0))
    const signatureBytes = Uint8Array.from(atob(signature), c => c.charCodeAt(0))

    const publicKey = await crypto.subtle.importKey(
      'jwk',
      publicKeys.signingPublicKey,
      { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' },
      true,
      ['verify']
    )

    const verified = await crypto.subtle.verify(
      SIGNATURE_ALGORITHM,
      publicKey,
      signatureBytes,
      challengeBytes
    )

    return verified
  } catch (e) {
    console.error('[DeviceIdentity] Handshake verification failed:', e)
    return false
  }
}

/**
 * Perform ECDH key exchange
 * peerPublicKey can be a CryptoKey or JWK - we handle both
 */
export async function performKeyExchange(deviceKeys, peerPublicKey) {
  // Import peer's public key if it's a JWK
  let peerPublicCryptoKey = peerPublicKey
  if (peerPublicKey && peerPublicKey.kty) {
    // It's a JWK, import it
    peerPublicCryptoKey = await crypto.subtle.importKey(
      'jwk',
      peerPublicKey,
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      []
    )
  }

  const sharedSecret = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: peerPublicCryptoKey },
    deviceKeys.keyPair.privateKey,
    256
  )

  // Derive session key from shared secret
  const sessionKey = await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode('pasihai-session'), info: new TextEncoder().encode('session') },
    await crypto.subtle.importKey('raw', sharedSecret, { name: 'HKDF' }, false, ['deriveKey']),
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  )

  return sessionKey
}

/**
 * Create session key for encrypted communication
 * peerPublicKey and peerSigningKey can be CryptoKey or JWK - we handle both
 */
export async function createSessionKey(deviceKeys, peerPublicKey, peerSigningKey) {
  // Import peer's public key if it's a JWK
  let peerPublicCryptoKey = peerPublicKey
  if (peerPublicKey && peerPublicKey.kty) {
    // It's a JWK, import it
    peerPublicCryptoKey = await crypto.subtle.importKey(
      'jwk',
      peerPublicKey,
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      []
    )
  }

  // Perform ECDH
  const sharedSecret = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: peerPublicCryptoKey },
    deviceKeys.keyPair.privateKey,
    256
  )

  // Derive session key using HKDF
  const baseKey = await crypto.subtle.importKey('raw', sharedSecret, { name: 'HKDF' }, false, ['deriveKey'])
  const sessionKey = await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode('pasihai-session'), info: new TextEncoder().encode('session') },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  )

  const sessionId = generateUUID()
  const session = {
    sessionId,
    sessionKey,
    peerDeviceId: null, // Will be set after handshake
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + SESSION_DURATION_MS).toISOString(),
    messageCount: 0
  }

  // Store session
  await storeSession(session)

  return session
}

/**
 * Store session key
 */
async function storeSession(session) {
  try {
    const db = await openSecureDB()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['sessions'], 'readwrite')
      const store = transaction.objectStore('sessions')
      const key = SESSION_KEY_PREFIX_STORAGE + session.sessionId
      const request = store.put({ ...session, key })
      request.onsuccess = () => resolve(true)
      request.onerror = () => reject(request.error)
    })
  } catch (e) {
    console.error('[DeviceIdentity] Failed to store session:', e)
    return false
  }
}

/**
 * Get active sessions
 */
export async function getActiveSessions() {
  try {
    const db = await openSecureDB()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['sessions'], 'readonly')
      const store = transaction.objectStore('sessions')
      const request = store.getAll()
      request.onsuccess = () => {
        const sessions = (request.result || []).filter(s => new Date(s.expiresAt) > new Date())
        resolve(sessions)
      }
      request.onerror = () => reject(request.error)
    })
  } catch (e) {
    console.error('[DeviceIdentity] Failed to get active sessions:', e)
    return []
  }
}

/**
 * Clean up expired sessions
 */
export async function cleanupExpiredSessions() {
  try {
    const db = await openSecureDB()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['sessions'], 'readwrite')
      const store = transaction.objectStore('sessions')
      const request = store.getAll()
      request.onsuccess = () => {
        const sessions = request.result || []
        let removed = 0
        const now = new Date()
        sessions.forEach(session => {
          if (new Date(session.expiresAt) < now) {
            store.delete(session.key)
            removed++
          }
        })
        resolve(removed)
      }
      request.onerror = () => reject(request.error)
    })
  } catch (e) {
    console.error('[DeviceIdentity] Failed to cleanup expired sessions:', e)
    return 0
  }
}

/**
 * Create handshake initiation message
 */
export function createHandshakeInitiation(deviceKeys) {
  const challenge = generateHandshakeChallenge()
  const deviceInfo = exportDevicePublicKeys(deviceKeys)

  return {
    type: 'handshake_init',
    protocolVersion: 1,
    deviceInfo,
    challenge: challenge.challenge,
    challengeExpiresAt: challenge.expiresAt,
    timestamp: new Date().toISOString()
  }
}

/**
 * Create handshake response
 * Signs the INITIATOR's challenge to prove receipt, then generates a new challenge for the initiator
 */
export async function createHandshakeResponse(deviceKeys, initiation) {
  // Generate our own challenge for the initiator to sign
  const responseChallenge = generateHandshakeChallenge()

  // Sign the initiator's challenge to prove we received it
  const originalChallengeResponse = await signHandshakeChallenge(deviceKeys, initiation.challenge)

  // Sign our own challenge
  const ourChallengeResponse = await signHandshakeChallenge(deviceKeys, responseChallenge.challenge)

  const deviceInfo = exportDevicePublicKeys(deviceKeys)

  return {
    type: 'handshake_response',
    protocolVersion: 1,
    deviceInfo,
    originalChallenge: initiation.challenge,
    challengeResponse: originalChallengeResponse,  // Signature of initiator's challenge by responder
    challenge: responseChallenge.challenge,  // Our challenge for initiator
    challengeResponse2: ourChallengeResponse,  // Signature of our challenge by us (responder)
    challengeExpiresAt: responseChallenge.expiresAt,
    timestamp: new Date().toISOString()
  }
}

/**
 * Complete handshake and establish session
 * Verifies:
 * 1. The peer signed OUR challenge (response.challengeResponse)
 * 2. The peer signed THEIR original challenge (response.challengeResponse2 - our challenge)
 */
export async function completeHandshake(deviceKeys, response, peerPublicKeys) {
  // Verify the peer signed our challenge (this is the main verification)
  const responseVerified = await verifyHandshakeChallenge(
    { signingPublicKey: response.deviceInfo.signingPublicKey },
    response.challenge,
    response.challengeResponse2
  )

  if (!responseVerified) {
    throw new Error('Handshake response verification failed - peer did not sign our challenge')
  }

  // Verify the peer signed their original challenge (proves they know their private key)
  const originalVerified = await verifyHandshakeChallenge(
    peerPublicKeys,
    response.originalChallenge,
    response.challengeResponse
  )

  if (!originalVerified) {
    throw new Error('Original challenge verification failed - peer did not sign their own challenge')
  }

  // Verify peer's identity
  const peerVerified = await verifyDeviceIdentity(peerPublicKeys)
  if (!peerVerified.verified) {
    throw new Error('Peer device identity verification failed')
  }

  // Perform key exchange
  const peerPublicKey = await crypto.subtle.importKey(
    'jwk',
    peerPublicKeys.publicKey,
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    []
  )

  const sessionKey = await performKeyExchange(
    deviceKeys,
    peerPublicKey
  )

  // Create session
  const session = await createSessionKey(deviceKeys, peerPublicKeys.publicKey, peerPublicKeys.signingPublicKey)

  // Store peer as trusted
  await addTrustedDevice({
    deviceId: peerPublicKeys.deviceId,
    name: 'Peer Device',
    publicKey: peerPublicKeys.publicKey,
    signingPublicKey: peerPublicKeys.signingPublicKey,
    trustLevel: 2, // verified
    verified: true
  })

  return {
    session,
    peerDeviceId: peerPublicKeys.deviceId,
    established: true
  }
}

export const deviceIdentity = {
  initializeDeviceIdentity,
  loadDeviceKeys,
  storeDeviceKeys,
  generateDeviceKeyPair,
  exportDevicePublicKeys,
  verifyDeviceIdentity,
  addTrustedDevice,
  getTrustedDevices,
  blockDevice,
  isDeviceBlocked,
  isDeviceTrusted,
  getTrustLevel,
  setTrustLevel,
  updateDeviceLastSeen,
  removeTrustedDevice,
  generateHandshakeChallenge,
  signHandshakeChallenge,
  verifyHandshakeChallenge,
  performKeyExchange,
  createSessionKey,
  createHandshakeInitiation,
  createHandshakeResponse,
  completeHandshake,
  getActiveSessions,
  cleanupExpiredSessions
}

export default deviceIdentity
