// ══════════════════════════════════════════════════════════════
// PASIHAI — WIFI DIRECT TRANSPORT (ANDROID NATIVE BRIDGE)
// Uses @pasihai/wifi-direct Capacitor plugin
// ═══════════════════════════════════════════════════════════════

import { Capacitor } from '@capacitor/core';

const PLUGIN_NAME = 'PasihaiWifiDirect';

// State constants
export const WIFI_DIRECT_STATES = {
  DISCONNECTED: 'disconnected',
  SCANNING: 'scanning',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  TRANSFERRING: 'transferring',
  ERROR: 'error'
};

let messageHandler = null;
let disconnectHandler = null;
let errorHandler = null;

/**
 * Check if Wi-Fi Direct is supported on this platform
 */
export function isSupported() {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

/**
 * Get current transport state
 */
export async function getState() {
  const plugin = Capacitor.Plugins.PasihaiWifiDirect;
  if (!plugin) return 'unsupported';
  const result = await plugin.getState();
  return result.state;
}

/**
 * Initialize Wi-Fi Direct transport
 */
export async function initialize() {
  const plugin = Capacitor.Plugins.PasihaiWifiDirect;
  if (!plugin) throw new Error('Wi-Fi Direct plugin not available on this platform');
  const result = await plugin.initialize();
  return result.initialized;
}

/**
 * Scan for nearby PasiHai devices
 */
export async function scanForDevices(timeoutMs = 20000) {
  const plugin = Capacitor.Plugins.PasihaiWifiDirect;
  if (!plugin) throw new Error('Wi-Fi Direct plugin not available');
  const result = await plugin.scanForDevices({ duration: timeoutMs });
  return result.devices;
}

/**
 * Stop scanning
 */
export async function stopScan() {
  const plugin = Capacitor.Plugins.PasihaiWifiDirect;
  if (!plugin) return;
  await plugin.stopDiscovery();
}

/**
 * Connect to a specific device
 */
export async function connect(deviceId) {
  const plugin = Capacitor.Plugins.PasihaiWifiDirect;
  if (!plugin) throw new Error('Wi-Fi Direct plugin not available');
  const result = await plugin.connect({ deviceId });
  return result;
}

/**
 * Disconnect from current peer
 */
export async function disconnect() {
  const plugin = Capacitor.Plugins.PasihaiWifiDirect;
  if (!plugin) return;
  await plugin.disconnect();
}

/**
 * Send a message
 */
export async function sendMessage(messageJson, messageId) {
  const plugin = Capacitor.Plugins.PasihaiWifiDirect;
  if (!plugin) throw new Error('Wi-Fi Direct plugin not available');
  const result = await plugin.sendMessage({ message: messageJson, messageId });
  return result;
}

/**
 * Send a file (placeholder)
 */
export async function sendFile(fileUri, options) {
  const plugin = Capacitor.Plugins.PasihaiWifiDirect;
  if (!plugin) throw new Error('Wi-Fi Direct plugin not available');
  return plugin.sendFile({ fileUri, ...options });
}

/**
 * Get connection info
 */
export async function getConnectionInfo() {
  const plugin = Capacitor.Plugins.PasihaiWifiDirect;
  if (!plugin) return { supported: false };
  const result = await plugin.getConnectionInfo();
  return result;
}

export default {
  isSupported,
  getState,
  initialize,
  scanForDevices,
  stopScan,
  connect,
  disconnect,
  sendMessage,
  sendFile,
  getConnectionInfo,
  WIFI_DIRECT_STATES: {
    DISCONNECTED: 'disconnected',
    SCANNING: 'scanning',
    CONNECTING: 'connecting',
    CONNECTED: 'connected',
    TRANSFERRING: 'transferring',
    ERROR: 'error'
  }
};