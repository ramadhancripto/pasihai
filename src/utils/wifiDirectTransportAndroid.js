// ══════════════════════════════════════════════════════════════
// PASIHAI — WIFI DIRECT TRANSPORT (ANDROID NATIVE BRIDGE)
// Uses @pasihai/wifi-direct Capacitor plugin
// ═══════════════════════════════════════════════════════════════

import { Capacitor } from '@capacitor/core';

const PLUGIN_NAME = 'PasihaiWifiDirect';
let currentState = 'disconnected';
let adapterInstance = null;
let messageHandler = null;
let disconnectHandler = null;
let errorHandler = null;
const eventHandlers = new Map();
const registeredEvents = new Set();
const nativeListenerHandles = [];

function getPlugin() {
  return Capacitor.isNativePlatform() ? Capacitor.Plugins?.[PLUGIN_NAME] : null;
}

// State constants
export const WIFI_DIRECT_STATES = {
  DISCONNECTED: 'disconnected',
  SCANNING: 'scanning',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  TRANSFERRING: 'transferring',
  ERROR: 'error'
};

/**
 * Check if Wi-Fi Direct is supported on this platform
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
 * Initialize Wi-Fi Direct transport
 */
export async function initialize() {
  const plugin = getPlugin();
  if (!plugin) throw new Error('Wi-Fi Direct plugin not available on this platform');
  const result = await plugin.initialize();
  currentState = result?.initialized ? 'disconnected' : 'error';
  await getState().catch(() => {});
  return Boolean(result?.initialized);
}

/**
 * Scan for nearby PasiHai devices
 */
export async function scanForDevices(timeoutMs = 20000) {
  const plugin = getPlugin();
  if (!plugin) throw new Error('Wi-Fi Direct plugin not available');
  const result = await plugin.scanForDevices({ duration: timeoutMs });
  return result.devices;
}

/**
 * Stop scanning
 */
export async function stopScan() {
  const plugin = getPlugin();
  if (!plugin) return;
  await plugin.stopDiscovery();
}

/**
 * Connect to a specific device
 */
export async function connect(deviceId) {
  const plugin = getPlugin();
  if (!plugin) throw new Error('Wi-Fi Direct plugin not available');
  const normalizedId = typeof deviceId === 'string' ? deviceId : deviceId?.deviceId || deviceId?.id || deviceId?.address;
  if (!normalizedId) throw new Error('Wi-Fi Direct deviceId is required.');
  currentState = 'connecting';
  try {
    const result = await plugin.connect({ deviceId: normalizedId });
    currentState = result?.state || (result?.connected ? 'connected' : currentState);
    return result;
  } catch (error) {
    currentState = 'disconnected';
    throw error;
  }
}

/**
 * Disconnect from current peer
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
  if (!plugin) throw new Error('Wi-Fi Direct plugin not available');
  const result = await plugin.sendMessage({ message: messageJson, messageId });
  return result;
}

/**
 * Send a file (placeholder)
 */
export async function sendFile(fileUri, options) {
  const plugin = getPlugin();
  if (!plugin) throw new Error('Wi-Fi Direct plugin not available');
  return plugin.sendFile({ fileUri, ...options });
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

function dispatchEvent(eventName, data) {
  if (eventName === 'wifiDirectConnected') currentState = 'connected';
  if (eventName === 'wifiDirectDisconnected') currentState = 'disconnected';
  if (eventName === 'wifiDirectMessageReceived') messageHandler?.(data);
  if (eventName === 'wifiDirectDisconnected') disconnectHandler?.(data);
  if (eventName === 'wifiDirectError') errorHandler?.(data);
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

export function setMessageHandler(handler) {
  messageHandler = handler;
  ensureNativeListener('wifiDirectMessageReceived');
}

export function setDisconnectHandler(handler) {
  disconnectHandler = handler;
  ensureNativeListener('wifiDirectDisconnected');
}

export function setErrorHandler(handler) {
  errorHandler = handler;
  ensureNativeListener('wifiDirectError');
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

export function getWiFiDirectTransport() {
  if (adapterInstance) return adapterInstance;
  adapterInstance = {
    isSupported,
    // Native handshakes still return empty keys; fail closed until verified.
    isTransportReady: () => false,
    isConnected: () => currentState === 'connected',
    getState,
    initialize,
    scanForDevices,
    stopScan,
    connect,
    disconnect,
    sendMessage: (envelope) => {
      const payload = typeof envelope === 'string' ? envelope : JSON.stringify(envelope);
      const messageId = typeof envelope === 'object' && envelope ? envelope.messageId || envelope.id : undefined;
      return sendMessage(payload, messageId);
    },
    sendFile,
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
  initialize,
  scanForDevices,
  stopScan,
  connect,
  disconnect,
  sendMessage,
  sendFile,
  getConnectionInfo,
  setMessageHandler,
  setDisconnectHandler,
  setErrorHandler,
  addListener,
  removeAllListeners,
  getWiFiDirectTransport,
  WIFI_DIRECT_STATES: {
    DISCONNECTED: 'disconnected',
    SCANNING: 'scanning',
    CONNECTING: 'connecting',
    CONNECTED: 'connected',
    TRANSFERRING: 'transferring',
    ERROR: 'error'
  }
};