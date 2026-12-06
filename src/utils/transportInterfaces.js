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

// Platform detection
const isNativeAndroid = typeof window !== 'undefined' && window.Capacitor && window.Capacitor.getPlatform() === 'android';
const isNativeIOS = typeof window !== 'undefined' && window.Capacitor && window.Capacitor.getPlatform() === 'ios';
const isWeb = !isNativeAndroid && !isNativeIOS;

/**
 * Get the Bluetooth transport instance (uses native plugin on Android/iOS)
 */
export function getBluetoothTransport() {
  if (isNativeAndroid) {
    return import('./bluetoothTransportAndroid.js').then(m => m.getBluetoothTransport())
  } else if (isNativeIOS) {
    return import('./bluetoothTransportIOS.js').then(m => m.getBluetoothTransport())
  } else {
    return import('./bluetoothTransport.js').then(m => m.getBluetoothTransport())
  }
}

/**
 * Get the Wi-Fi Direct transport instance (uses native plugin on Android/iOS)
 */
export function getWiFiDirectTransport() {
  if (isNativeAndroid) {
    return import('./wifiDirectTransportAndroid.js').then(m => m.getWiFiDirectTransport())
  } else if (isNativeIOS) {
    return import('./wifiDirectTransportIOS.js').then(m => m.getWiFiDirectTransport())
  } else {
    return import('./wifiDirectTransport.js').then(m => m.getWiFiDirectTransport())
  }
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