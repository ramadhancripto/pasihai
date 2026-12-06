// ══════════════════════════════════════════════════════════════
// PASIHAI — BLUETOOTH TRANSPORT (iOS NATIVE BRIDGE)
// Uses @pasihai/bluetooth Capacitor plugin
// ═══════════════════════════════════════════════════════════════

import { Capacitor } from '@capacitor/core';

const PLUGIN_NAME = 'PasihaiBluetooth';

// State constants
export const BLUETOOTH_STATES = {
  DISCONNECTED: 'disconnected',
  SCANNING: 'scanning',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  PAIRED: 'paired',
  ERROR: 'error'
};

let messageHandler = null;
let disconnectHandler = null;
let errorHandler = null;

/**
 * Check if Bluetooth is supported on this platform
 */
export function isSupported() {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
}

/**
 * Get current transport state
 */
export async function getState() {
  const plugin = Capacitor.Plugins.PasihaiBluetooth;
  if (!plugin) return 'unsupported';
  const result = await plugin.getState();
  return result.state;
}

/**
 * Initialize Bluetooth transport
 */
export async function initialize() {
  const plugin = Capacitor.Plugins.PasihaiBluetooth;
  if (!plugin) throw new Error('Bluetooth plugin not available on this platform');
  const result = await plugin.initialize();
  return result.initialized;
}

/**
 * Scan for nearby PasiHai devices
 */
export async function scanForDevices(timeoutMs = 15000) {
  const plugin = Capacitor.Plugins.PasihaiBluetooth;
  if (!plugin) throw new Error('Bluetooth plugin not available');
  const result = await plugin.scanForDevices({ duration: timeoutMs });
  return result.devices;
}

/**
 * Stop scanning
 */
export async function stopScan() {
  const plugin = Capacitor.Plugins.PasihaiBluetooth;
  if (!plugin) return;
  await plugin.stopScan();
}

/**
 * Connect to a specific device
 */
export async function connect(deviceId) {
  const plugin = Capacitor.Plugins.PasihaiBluetooth;
  if (!plugin) throw new Error('Bluetooth plugin not available');
  const result = await plugin.connect({ deviceId });
  return result;
}

/**
 * Disconnect from current device
 */
export async function disconnect() {
  const plugin = Capacitor.Plugins.PasihaiBluetooth;
  if (!plugin) return;
  await plugin.disconnect();
}

/**
 * Send a message
 */
export async function sendMessage(messageJson, messageId) {
  const plugin = Capacitor.Plugins.PasihaiBluetooth;
  if (!plugin) throw new Error('Bluetooth plugin not available');
  const result = await plugin.sendMessage({ message: messageJson, messageId });
  return result;
}

/**
 * Set message handler
 */
export function setMessageHandler(handler) {
  const plugin = Capacitor.Plugins.PasihaiBluetooth;
  if (!plugin) return;
  plugin.addListener('bluetoothMessageReceived', (data) => {
    if (messageHandler) messageHandler(data);
  });
}

/**
 * Set disconnect handler
 */
export function setDisconnectHandler(handler) {
  const plugin = Capacitor.Plugins.PasihaiBluetooth;
  if (!plugin) return;
  plugin.addListener('bluetoothDisconnected', (data) => {
    if (disconnectHandler) disconnectHandler(data);
  });
}

/**
 * Set error handler
 */
export function setErrorHandler(handler) {
  const plugin = Capacitor.Plugins.PasihaiBluetooth;
  if (!plugin) return;
  plugin.addListener('bluetoothError', (data) => {
    if (errorHandler) errorHandler(data);
  });
}

/**
 * Get connection info
 */
export async function getConnectionInfo() {
  const plugin = Capacitor.Plugins.PasihaiBluetooth;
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
  getConnectionInfo,
  BLUETOOTH_STATES: {
    DISCONNECTED: 'disconnected',
    SCANNING: 'scanning',
    CONNECTING: 'connecting',
    CONNECTED: 'connected',
    PAIRED: 'paired',
    ERROR: 'error'
  }
};