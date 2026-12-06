// ══════════════════════════════════════════════════════════════
// PASIHAI — BLUETOOTH TRANSPORT (ANDROID NATIVE BRIDGE)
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

let pluginInstance = null;
let messageHandler = null;
let disconnectHandler = null;
let errorHandler = null;

/**
 * Get the native Bluetooth plugin
 */
function getPlugin() {
  if (!pluginInstance && Capacitor.isNativePlatform()) {
    pluginInstance = Capacitor.Plugins[PLUGIN_NAME];
  }
  return pluginInstance;
}

/**
 * Check if Bluetooth is supported on this platform
 */
export function isSupported() {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

/**
 * Get current transport state
 */
export async function getState() {
  const plugin = getPlugin();
  if (!plugin) return 'unsupported';
  const result = await plugin.getState();
  return result.state;
}

/**
 * Initialize Bluetooth transport
 */
export async function initialize() {
  const plugin = getPlugin();
  if (!plugin) throw new Error('Bluetooth plugin not available on this platform');
  const result = await plugin.initialize();
  return result.initialized;
}

/**
 * Scan for nearby PasiHai devices
 */
export async function scanForDevices(timeoutMs = 15000) {
  const plugin = getPlugin();
  if (!plugin) throw new Error('Bluetooth plugin not available');
  const result = await plugin.scanForDevices({ duration: timeoutMs });
  return result.devices;
}

/**
 * Stop scanning
 */
export async function stopScan() {
  const plugin = getPlugin();
  if (!plugin) return;
  await plugin.stopScan();
}

/**
 * Connect to a specific device
 */
export async function connect(deviceId) {
  const plugin = getPlugin();
  if (!plugin) throw new Error('Bluetooth plugin not available');
  const result = await plugin.connect({ deviceId });
  return result;
}

/**
 * Disconnect from current device
 */
export async function disconnect() {
  const plugin = getPlugin();
  if (!plugin) return;
  await plugin.disconnect();
}

/**
 * Send a message
 */
export async function sendMessage(messageJson, messageId) {
  const plugin = getPlugin();
  if (!plugin) throw new Error('Bluetooth plugin not available');
  const result = await plugin.sendMessage({ message: messageJson, messageId });
  return result;
}

/**
 * Set message handler
 */
export function setMessageHandler(handler) {
  const plugin = getPlugin();
  if (!plugin) return;
  messageHandler = handler;
  plugin.setMessageHandler();
}

/**
 * Set disconnect handler
 */
export function setDisconnectHandler(handler) {
  const plugin = getPlugin();
  if (!plugin) return;
  disconnectHandler = handler;
  plugin.setDisconnectHandler();
}

/**
 * Set error handler
 */
export function setErrorHandler(handler) {
  const plugin = getPlugin();
  if (!plugin) return;
  errorHandler = handler;
  plugin.setErrorHandler();
}

/**
 * Get connection info
 */
export async function getConnectionInfo() {
  const plugin = getPlugin();
  if (!plugin) return { supported: false };
  const result = await plugin.getConnectionInfo();
  return result;
}

// Event listeners (set up by native plugin)
export function addListener(eventName, handler) {
  if (!Capacitor.isNativePlatform()) return;
  const plugin = getPlugin();
  if (!plugin) return;

  plugin.addListener(eventName, (data) => {
    switch (eventName) {
      case 'bluetoothDeviceFound':
        break;
      case 'bluetoothMessageReceived':
        if (messageHandler) messageHandler(data);
        break;
      case 'bluetoothDisconnected':
        if (disconnectHandler) disconnectHandler(data);
        break;
      case 'bluetoothError':
        if (errorHandler) errorHandler(data);
        break;
      case 'bluetoothPaired':
      case 'bluetoothConnected':
      case 'bluetoothConnectionFailed':
      case 'bluetoothStateChanged':
        break;
    }
    handler(data);
  });
}

export function removeAllListeners() {
  if (!Capacitor.isNativePlatform()) return;
  const plugin = getPlugin();
  if (!plugin) return;
  plugin.removeAllListeners();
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
  setMessageHandler,
  setDisconnectHandler,
  setErrorHandler,
  getConnectionInfo,
  addListener,
  removeAllListeners,
  BLUETOOTH_STATES
};