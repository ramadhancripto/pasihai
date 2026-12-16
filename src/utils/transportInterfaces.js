// ══════════════════════════════════════════════════════════════
// PASIHAI — TRANSPORT INTERFACES
//
// Interfaces for transport layers:
//  1. Bluetooth - Native BLE on Android/iOS, Web Bluetooth on Web
//  2. Wi-Fi Direct - Native Wi-Fi Direct on Android, Network Framework on iOS
//  3. Internet Relay - Server-side relay via Supabase
//  4. Local Wi-Fi - Local network communication
//
// IMPORTANT:
//   - These are now IMPLEMENTED transports with native Capacitor plugins
//   - Transport implementations use native bridges where available
//   - Use get*Transport() functions to get platform-appropriate instances
//
// RULES:
//   - Content sharing ≠ messaging
//   - Internet relay = small messages only (no media)
//   - Local messaging works without internet
//   - Respect privacy and access permissions
// ═══════════════════════════════════════════════════════════════

import { Capacitor } from '@capacitor/core'

function runtimePlatform() {
  try {
    return Capacitor.isNativePlatform() ? Capacitor.getPlatform() : 'web'
  } catch {
    return 'web'
  }
}

function adaptLegacyNativeTransport(module) {
  const raw = module.default || module
  let connected = false
  const transport = { ...raw }
  transport.isConnected = typeof raw.isConnected === 'function' ? raw.isConnected.bind(raw) : () => connected
  transport.isTransportReady = typeof raw.isTransportReady === 'function' ? raw.isTransportReady.bind(raw) : () => false
  if (typeof raw.setMessageHandler === 'function') transport.setMessageHandler = raw.setMessageHandler.bind(raw)
  else if (typeof raw.onMessage === 'function') transport.setMessageHandler = raw.onMessage.bind(raw)
  if (typeof raw.setDisconnectHandler === 'function') transport.setDisconnectHandler = raw.setDisconnectHandler.bind(raw)
  else if (typeof raw.onDisconnect === 'function') transport.setDisconnectHandler = raw.onDisconnect.bind(raw)
  if (typeof raw.setErrorHandler === 'function') transport.setErrorHandler = raw.setErrorHandler.bind(raw)
  else if (typeof raw.onError === 'function') transport.setErrorHandler = raw.onError.bind(raw)

  if (typeof raw.initialize === 'function') {
    transport.initialize = async (...args) => {
      const result = await raw.initialize(...args)
      if (typeof raw.getState === 'function') {
        const state = await raw.getState().catch(() => null)
        connected = state === 'connected' || state === 'paired'
      }
      return result
    }
  }
  if (typeof raw.connect === 'function') {
    transport.connect = async (...args) => {
      const result = await raw.connect(...args)
      connected = result?.connected !== false
      return result
    }
  }
  if (typeof raw.disconnect === 'function') {
    transport.disconnect = async (...args) => {
      const result = await raw.disconnect(...args)
      connected = false
      return result
    }
  }
  return transport
}

async function loadTransport(loader, factoryName) {
  const module = await loader()
  if (typeof module[factoryName] === 'function') return module[factoryName]()
  return adaptLegacyNativeTransport(module)
}

/** Get the platform-appropriate Bluetooth transport adapter. */
export function getBluetoothTransport() {
  const platform = runtimePlatform()
  if (platform === 'android') return loadTransport(() => import('./bluetoothTransportAndroid.js'), 'getBluetoothTransport')
  if (platform === 'ios') return loadTransport(() => import('./bluetoothTransportIOS.js'), 'getBluetoothTransport')
  return loadTransport(() => import('./bluetoothTransport.js'), 'getBluetoothTransport')
}

/** Get the platform-appropriate Wi-Fi Direct transport adapter. */
export function getWiFiDirectTransport() {
  const platform = runtimePlatform()
  if (platform === 'android') return loadTransport(() => import('./wifiDirectTransportAndroid.js'), 'getWiFiDirectTransport')
  if (platform === 'ios') return loadTransport(() => import('./wifiDirectTransportIOS.js'), 'getWiFiDirectTransport')
  return loadTransport(() => import('./wifiDirectTransport.js'), 'getWiFiDirectTransport')
}

/**
 * Get the Internet Relay transport instance
 */
export function getInternetRelayTransport() {
  return import('./internetRelayTransport.js').then(m => m.getInternetRelayTransport())
}

/**
 * Get the routing engine instance
 */
export function getRoutingEngine() {
  return import('./routingEngine.js').then(m => m.getRoutingEngine())
}

/**
 * Get the multi-peer relay engine instance
 */
export function getMultiPeerRelay() {
  return import('./multiPeerRelay.js').then(m => m.getMultiPeerRelay())
}

/**
 * Get the offline engine instance
 */
export function getOfflineEngine() {
  return import('./offlineEngine.js').then(m => m.getOfflineEngine())
}

/**
 * Transport type constants
 */
export const TRANSPORT_TYPES = {
  INTERNET: 'internet',
  RELAY: 'relay',
  WIFI_DIRECT: 'wifi_direct',
  LOCAL_WIFI: 'local_wifi',
  BLUETOOTH: 'bluetooth',
  MULTI_PEER: 'multi_peer'
}

/**
 * Content type constants
 */
export const CONTENT_TYPES = {
  MESSAGE: 'message',
  POST: 'post',
  IMAGE: 'image',
  VIDEO: 'video',
  AUDIO: 'audio',
  FILE: 'file',
  COMMENT: 'comment',
  REACTION: 'reaction',
  GROUP: 'group',
  COMMUNITY: 'community',
  CHANNEL: 'channel'
}

/**
 * Priority levels
 */
export const PRIORITY = {
  P0: 0, // Critical emergency
  P1: 1, // Direct personal
  P2: 2, // Groups/Communities/Channels
  P3: 3, // Recommended
  P4: 4  // Low interest
}

/**
 * Delivery states
 */
export const DELIVERY_STATES = {
  CREATED: 'created',
  QUEUED: 'queued',
  WAITING_CONNECTION: 'waiting_connection',
  WAITING_RELAY: 'waiting_relay',
  RELAY_FOUND: 'relay_found',
  PROVIDER_ACCEPTED: 'provider_accepted',
  TRANSFERRING: 'transferring',
  RECEIVED_BY_BACKEND: 'received_by_backend',
  DELIVERED_TO_RECIPIENT: 'delivered_to_recipient',
  STORED_LOCALLY: 'stored_locally',
  FAILED: 'failed',
  EXPIRED: 'expired',
  CANCELLED: 'cancelled'
}

export { createMessageEnvelope } from './transmissionProtocol.js'

export default {
  getBluetoothTransport,
  getWiFiDirectTransport,
  getInternetRelayTransport,
  getRoutingEngine,
  getMultiPeerRelay,
  getOfflineEngine,
  TRANSPORT_TYPES,
  CONTENT_TYPES: {
    MESSAGE: 'message',
    POST: 'post',
    IMAGE: 'image',
    VIDEO: 'video',
    AUDIO: 'audio',
    FILE: 'file',
    COMMENT: 'comment',
    REACTION: 'reaction',
    GROUP: 'group',
    COMMUNITY: 'community',
    CHANNEL: 'channel'
  },
  PRIORITY: {
    P0: 0,
    P1: 1,
    P2: 2,
    P3: 3,
    P4: 4
  },
  DELIVERY_STATES: {
    CREATED: 'created',
    QUEUED: 'queued',
    WAITING_CONNECTION: 'waiting_connection',
    WAITING_RELAY: 'waiting_relay',
    RELAY_FOUND: 'relay_found',
    PROVIDER_ACCEPTED: 'provider_accepted',
    TRANSFERRING: 'transferring',
    RECEIVED_BY_BACKEND: 'received_by_backend',
    DELIVERED_TO_RECIPIENT: 'delivered_to_recipient',
    STORED_LOCALLY: 'stored_locally',
    FAILED: 'failed',
    EXPIRED: 'expired',
    CANCELLED: 'cancelled'
  }
}