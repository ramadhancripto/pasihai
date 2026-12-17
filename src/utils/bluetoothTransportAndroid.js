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
let adapterInstance = null;
let currentState = 'disconnected';
let identityReady = false;
let messageHandler = null;
let disconnectHandler = null;
let errorHandler = null;
const eventHandlers = new Map();
const registeredEvents = new Set();
const nativeListenerHandles = [];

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
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android' && Boolean(getPlugin());
}

/**
 * Get current transport state
 */
export async function getState() {
  const plugin = getPlugin();
  if (!plugin) return 'unsupported';
  const result = await plugin.getState();
  currentState = result?.state || currentState;
  return currentState;
}

/**
 * Prompt the user via Android system dialog (ACTION_REQUEST_ENABLE) to turn on Bluetooth.
 * Never enables Bluetooth silently.
 */
export async function requestEnable() {
  const plugin = getPlugin();
  if (!plugin || typeof plugin.requestEnable !== 'function') {
    throw new Error('Bluetooth enable prompt not available on this platform');
  }
  const result = await plugin.requestEnable();
  return Boolean(result?.enabled);
}

/**
 * Initialize Bluetooth transport
 */
export async function initialize() {
  const plugin = getPlugin();
  if (!plugin) throw new Error('Bluetooth plugin not available on this platform');
  const result = await plugin.initialize();
  currentState = result?.initialized ? 'disconnected' : 'error';
  if (result?.initialized && typeof plugin.getDeviceIdentity === 'function') {
    const identity = await plugin.getDeviceIdentity().catch(() => null);
    identityReady = Boolean(identity?.ready && identity?.publicKey && identity?.signingPublicKey);
  } else {
    identityReady = false;
  }
  await getState().catch(() => {});
  return Boolean(result?.initialized);
}

export async function getDeviceIdentity() {
  const plugin = getPlugin();
  if (!plugin || typeof plugin.getDeviceIdentity !== 'function') return null;
  const identity = await plugin.getDeviceIdentity();
  identityReady = Boolean(identity?.ready && identity?.publicKey && identity?.signingPublicKey);
  return identity;
}

export async function getTrustedDevices() {
  const plugin = getPlugin();
  if (!plugin || typeof plugin.getTrustedDevices !== 'function') return [];
  const res = await plugin.getTrustedDevices();
  return Array.isArray(res?.devices) ? res.devices : [];
}

export async function setDeviceTrustLevel(deviceId, trustLevel) {
  const plugin = getPlugin();
  if (!plugin || typeof plugin.setDeviceTrustLevel !== 'function') {
    throw new Error('Bluetooth trust management is not available on this platform');
  }
  return plugin.setDeviceTrustLevel({ deviceId, trustLevel });
}

export async function removeTrustedDevice(deviceId) {
  const plugin = getPlugin();
  if (!plugin || typeof plugin.removeTrustedDevice !== 'function') return false;
  const res = await plugin.removeTrustedDevice({ deviceId });
  return Boolean(res?.removed);
}

export async function blockDevice(deviceId) {
  const plugin = getPlugin();
  if (!plugin || typeof plugin.blockDevice !== 'function') {
    throw new Error('Bluetooth device blocking is not available on this platform');
  }
  const res = await plugin.blockDevice({ deviceId });
  return Boolean(res?.blocked);
}

export async function unblockDevice(deviceId) {
  const plugin = getPlugin();
  if (!plugin || typeof plugin.unblockDevice !== 'function') return false;
  const res = await plugin.unblockDevice({ deviceId });
  return Boolean(res?.blocked === false);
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
  if (!deviceId) throw new Error('Bluetooth deviceId is required.')
  currentState = 'connecting'
  try {
    const result = await plugin.connect({ deviceId });
    currentState = result?.state || 'connected'
    return result;
  } catch (error) {
    currentState = 'disconnected'
    throw error
  }
}

/**
 * Disconnect from current device
 */
export async function disconnect() {
  const plugin = getPlugin();
  if (!plugin) return;
  await plugin.disconnect();
  currentState = 'disconnected';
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
  messageHandler = handler;
  ensureNativeListener('bluetoothMessageReceived');
}

/**
 * Set disconnect handler
 */
export function setDisconnectHandler(handler) {
  disconnectHandler = handler;
  ensureNativeListener('bluetoothDisconnected');
}

/**
 * Set error handler
 */
export function setErrorHandler(handler) {
  errorHandler = handler;
  ensureNativeListener('bluetoothError');
  ensureNativeListener('bluetoothConnectionFailed');
}

/**
 * Get connection info
 */
export async function getConnectionInfo() {
  const plugin = getPlugin();
  if (!plugin) return { supported: false };
  const result = await plugin.getConnectionInfo();
  if (result?.state) currentState = result.state;
  else if (result?.connected) currentState = 'connected';
  return result;
}

// Event listeners (set up by native plugin)
function dispatchEvent(eventName, data) {
  if (eventName === 'bluetoothConnected') currentState = 'connected';
  if (eventName === 'bluetoothPaired') currentState = 'paired';
  if (eventName === 'bluetoothDisconnected' || eventName === 'bluetoothConnectionFailed') currentState = 'disconnected';
  if (eventName === 'bluetoothStateChanged' && data?.state) currentState = data.state;
  if (eventName === 'bluetoothMessageReceived') messageHandler?.(data);
  if (eventName === 'bluetoothDisconnected') disconnectHandler?.(data);
  if (eventName === 'bluetoothError' || eventName === 'bluetoothConnectionFailed') errorHandler?.(data);
  for (const callback of eventHandlers.get(eventName) || []) callback(data);
}

function ensureNativeListener(eventName) {
  if (registeredEvents.has(eventName)) return;
  const plugin = getPlugin();
  if (!plugin?.addListener) return;
  registeredEvents.add(eventName);
  Promise.resolve(plugin.addListener(eventName, (data) => dispatchEvent(eventName, data)))
    .then((handle) => { if (handle) nativeListenerHandles.push(handle) })
    .catch((error) => errorHandler?.(error));
}

export function addListener(eventName, handler) {
  if (!isSupported() || typeof handler !== 'function') return () => {};
  const handlers = eventHandlers.get(eventName) || new Set();
  handlers.add(handler);
  eventHandlers.set(eventName, handlers);
  ensureNativeListener(eventName);
  return () => handlers.delete(handler);
}

export function removeAllListeners() {
  const plugin = getPlugin();
  if (!plugin) return;
  for (const handle of nativeListenerHandles) Promise.resolve(handle.remove?.()).catch(() => {});
  nativeListenerHandles.length = 0;
  registeredEvents.clear();
  eventHandlers.clear();
  messageHandler = null;
  disconnectHandler = null;
  errorHandler = null;
  plugin.removeAllListeners?.();
}

export function getBluetoothTransport() {
  if (adapterInstance) return adapterInstance;
  adapterInstance = {
    isSupported,
    // Fails closed until native KeyStore-backed PASIHAI-BT-V1 identity initializes.
    isTransportReady: () => Boolean(isSupported() && identityReady),
    isConnected: () => currentState === 'connected' || currentState === 'paired',
    getState,
    requestEnable,
    initialize,
    getDeviceIdentity,
    getTrustedDevices,
    setDeviceTrustLevel,
    removeTrustedDevice,
    blockDevice,
    unblockDevice,
    scanForDevices,
    stopScan,
    connect: (device) => connect(typeof device === 'string' ? device : device?.deviceId || device?.id || device?.address),
    disconnect,
    sendMessage: (envelope) => {
      const payload = typeof envelope === 'string' ? envelope : JSON.stringify(envelope);
      const messageId = typeof envelope === 'object' && envelope ? envelope.messageId || envelope.id : undefined;
      return sendMessage(payload, messageId);
    },
    getConnectionInfo,
    setMessageHandler,
    setDisconnectHandler,
    setErrorHandler,
    onMessage: setMessageHandler,
    onDisconnect: setDisconnectHandler,
    onError: setErrorHandler,
    removeAllListeners,
    async destroy() { removeAllListeners(); await disconnect(); },
  };
  return adapterInstance;
}

export default {
  isSupported,
  getState,
  requestEnable,
  initialize,
  getDeviceIdentity,
  getTrustedDevices,
  setDeviceTrustLevel,
  removeTrustedDevice,
  blockDevice,
  unblockDevice,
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
  getBluetoothTransport,
  BLUETOOTH_STATES
};