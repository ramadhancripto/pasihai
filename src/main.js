
// PASIHAI — MAIN ENTRY POINT
// Initializes the complete offline relay engine

import { syncEngine } from './utils/syncEngine.js'
import { outboxManager } from './utils/outboxManager.js'
import { contentCache } from './utils/contentCache.js'
import { contentSharingIndex } from './utils/contentSharingIndex.js'
import { localDb } from './utils/localDatabase.js'
import { offlineActions } from './utils/offlineActions.js'
import { deviceIdentity } from './utils/deviceIdentity.js'

let initialized = false

/**
 * Initialize the complete PasiHai offline engine
 */
export async function initializePasiHai() {
  if (initialized || (typeof window !== 'undefined' && window.pasihaiInitialized)) {
    console.log('[PasiHai] Already initialized')
    return true
  }

  try {
    console.log('[PasiHai] Initializing offline relay engine...')

    // Initialize core services
    const offlineEngine = await import('./utils/offlineEngine.js')
      .then(m => m.getOfflineEngine())
    await offlineEngine.initialize()

    const routingEngine = await import('./utils/routingEngine.js')
      .then(m => m.getRoutingEngine())

    const bluetoothTransport = await import('./utils/bluetoothTransport.js')
      .then(m => m.getBluetoothTransport())

    const wifiDirectTransport = await import('./utils/wifiDirectTransport.js')
      .then(m => m.getWiFiDirectTransport())

    const internetRelay = await import('./utils/internetRelayTransport.js')
      .then(m => m.getInternetRelayTransport())

    const multiPeerRelay = await import('./utils/multiPeerRelay.js')
      .then(m => m.getMultiPeerRelay())

    // Keep references available during initialization
    void routingEngine
    void bluetoothTransport
    void wifiDirectTransport
    void internetRelay
    void multiPeerRelay

    // Start synchronization
    await syncEngine.start()
    console.log('[PasiHai] Sync engine started')

    // Initialize device identity once
    await import('./utils/deviceIdentity.js')
      .then(m => m.initializeDeviceIdentity())

    console.log('[PasiHai] Device identity initialized')

    // Set up network event listeners
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        console.log('[PasiHai] Network online - starting sync')
        syncEngine.processQueue()
      })

      window.addEventListener('offline', () => {
        console.log('[PasiHai] Network offline - switching to local mode')
      })

      window.pasihaiInitialized = true
    }

    initialized = true

    console.log('[PasiHai] Offline relay engine initialized successfully')
    return true
  } catch (error) {
    console.error('[PasiHai] Initialization failed:', error)
    throw error
  }
}

/**
 * Send a message through the offline engine
 */
export async function sendMessage(recipientId, content, options = {}) {
  const offlineEngine = await import('./utils/offlineEngine.js')
    .then(m => m.getOfflineEngine())

  return offlineEngine.sendMessage({
    recipientId,
    content,
    contentType: options.contentType || 'message',
    priority: options.priority || 1
  })
}

/**
 * Send a post
 */
export async function sendPost(draft, options = {}) {
  return offlineActions.addPost(draft, options)
}

/**
 * Send a comment
 */
export async function sendComment(postId, text) {
  return offlineActions.addComment(postId, text)
}

/**
 * Toggle like on a post
 */
export async function toggleLike(postId) {
  return offlineActions.toggleLike(postId)
}

/**
 * Toggle save/bookmark
 */
export async function toggleSaved(item) {
  return offlineActions.toggleSaved(item)
}

/**
 * Toggle follow
 */
export async function toggleFollow(userId, on) {
  return offlineActions.toggleFollow(userId, on)
}

/**
 * Update profile
 */
export async function updateProfile(updates) {
  return offlineActions.updateProfile(updates)
}

/**
 * Get the offline engine instance
 */
export function getOfflineEngine() {
  return import('./utils/offlineEngine.js')
    .then(m => m.getOfflineEngine())
}

/**
 * Get the routing engine
 */
export function getRoutingEngine() {
  return import('./utils/routingEngine.js')
    .then(m => m.getRoutingEngine())
}

/**
 * Get the Bluetooth transport
 */
export function getBluetoothTransport() {
  return import('./utils/bluetoothTransport.js')
    .then(m => m.getBluetoothTransport())
}

/**
 * Get the WiFi Direct transport
 */
export function getWiFiDirectTransport() {
  return import('./utils/wifiDirectTransport.js')
    .then(m => m.getWiFiDirectTransport())
}

/**
 * Get the internet relay transport
 */
export function getInternetRelayTransport() {
  return import('./utils/internetRelayTransport.js')
    .then(m => m.getInternetRelayTransport())
}

/**
 * Get the multi-peer relay engine
 */
export function getMultiPeerRelay() {
  return import('./utils/multiPeerRelay.js')
    .then(m => m.getMultiPeerRelay())
}

/**
 * Get the sync engine
 */
export function getSyncEngine() {
  return import('./utils/syncEngine.js')
    .then(m => m.syncEngine)
}

/**
 * Get the outbox manager
 */
export function getOutboxManager() {
  return import('./utils/outboxManager.js')
    .then(m => m.outboxManager)
}

/**
 * Get the content cache
 */
export function getContentCache() {
  return import('./utils/contentCache.js')
    .then(m => m.contentCache)
}

/**
 * Get the content sharing index
 */
export function getContentSharingIndex() {
  return import('./utils/contentSharingIndex.js')
    .then(m => m.contentSharingIndex)
}

/**
 * Get the local database
 */
export function getLocalDatabase() {
  return import('./utils/localDatabase.js')
    .then(m => m.localDb)
}

/**
 * Get the device identity manager
 */
export function getDeviceIdentity() {
  return import('./utils/deviceIdentity.js')
    .then(m => m.deviceIdentity)
}

/**
 * Initialize the complete PasiHai application
 */
export async function initializeApp() {
  try {
    console.log('[PasiHai] Starting application initialization...')

    await initializePasiHai()

    if (typeof window !== 'undefined') {
      window.addEventListener('unhandledrejection', event => {
        console.error('[PasiHai] Unhandled rejection:', event.reason)
      })

      window.addEventListener('error', event => {
        console.error('[PasiHai] Uncaught error:', event.error)
      })
    }

    console.log('[PasiHai] Application initialized successfully')
    return true
  } catch (error) {
    console.error('[PasiHai] Application initialization failed:', error)
    throw error
  }
}

// Export core service instances
export {
  syncEngine,
  outboxManager,
  contentCache,
  contentSharingIndex,
  localDb,
  offlineActions,
  deviceIdentity
}

// Default public API
export default {
  initializeApp,
  initializePasiHai,
  sendMessage,
  sendPost,
  sendComment,
  toggleLike,
  toggleSaved,
  toggleFollow,
  updateProfile,
  getOfflineEngine,
  getRoutingEngine,
  getBluetoothTransport,
  getWiFiDirectTransport,
  getInternetRelayTransport,
  getMultiPeerRelay,
  getSyncEngine,
  getOutboxManager,
  getContentCache,
  getContentSharingIndex,
  getLocalDatabase,
  getDeviceIdentity,
  syncEngine,
  outboxManager,
  contentCache,
  contentSharingIndex,
  localDb,
  offlineActions,
  deviceIdentity
}

// Do not auto-initialize.
// Let the application decide when to initialize.
if (typeof window !== 'undefined') {
  console.log('[PasiHai] Module loaded. Call initializeApp() to start.')
}
