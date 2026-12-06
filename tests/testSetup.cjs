// Test setup for Node.js environment
// Provides minimal browser-like globals for testing

// Minimal localStorage implementation
const localStorageStore = {}
global.localStorage = {
  _store: localStorageStore,
  getItem(key) { return this._store[key] || null },
  setItem(key, value) { this._store[key] = String(value) },
  removeItem(key) { delete this._store[key] },
  clear() { Object.keys(this._store).forEach(k => delete this._store[k]) },
  get length() { return Object.keys(this._store).length },
  key(i) { return Object.keys(this._store)[i] || null }
}

// Minimal sessionStorage implementation
const sessionStorageStore = {}
global.sessionStorage = {
  _store: sessionStorageStore,
  getItem(key) { return this._store[key] || null },
  setItem(key, value) { this._store[key] = String(value) },
  removeItem(key) { delete this._store[key] },
  clear() { Object.keys(this._store).forEach(k => delete this._store[k]) },
  get length() { return Object.keys(this._store).length },
  key(i) { return Object.keys(this._store)[i] || null }
}

// Use Node.js crypto
const crypto = require('crypto')
global.crypto = {
  subtle: require('crypto').webcrypto.subtle,
  randomUUID: () => crypto.randomUUID(),
  getRandomValues: (arr) => crypto.getRandomValues(arr)
}

// TextEncoder/TextDecoder
const { TextEncoder, TextDecoder } = require('util')
global.TextEncoder = TextEncoder
global.TextDecoder = TextDecoder

// btoa/atob
global.btoa = (str) => Buffer.from(str, 'binary').toString('base64')
global.atob = (b64) => Buffer.from(b64, 'base64').toString('binary')

// Blob/File/FileReader minimal mocks
global.Blob = class Blob {
  constructor(parts, options = {}) {
    this.parts = parts
    this.type = options.type || ''
    this.size = parts.reduce((sum, p) => sum + (p.byteLength || p.length || 0), 0)
  }
  slice() { return new Blob([]) }
  async text() { return '' }
  async arrayBuffer() { return new ArrayBuffer(0) }
}

global.File = class File extends Blob {
  constructor(parts, name, options = {}) {
    super(parts, options)
    this.name = name
    this.lastModified = Date.now()
  }
}

global.FileReader = class FileReader {
  constructor() {
    this.readyState = 0
    this.result = null
    this.onload = null
    this.onerror = null
  }
  readAsArrayBuffer(blob) {
    setTimeout(() => {
      this.readyState = 2
      this.result = new ArrayBuffer(0)
      if (this.onload) this.onload({ target: this })
    }, 0)
  }
  readAsText(blob) {
    setTimeout(() => {
      this.readyState = 2
      this.result = ''
      if (this.onload) this.onload({ target: this })
    }, 0)
  }
}

// CompressionStream/DecompressionStream mocks
global.CompressionStream = class CompressionStream {
  constructor() {
    this.readable = { getReader: () => ({ read: async () => ({ done: true, value: new Uint8Array(0) }) }) }
    this.writable = { getWriter: () => ({ write: async () => {}, close: async () => {} }) }
  }
}

global.DecompressionStream = class DecompressionStream {
  constructor() {
    this.readable = { getReader: () => ({ read: async () => ({ done: true, value: new Uint8Array(0) }) }) }
    this.writable = { getWriter: () => ({ write: async () => {}, close: async () => {} }) }
  }
}

// Mock navigator
global.navigator = {
  onLine: true,
  bluetooth: {
    requestDevice: () => Promise.resolve({
      id: 'test-device',
      name: 'Test Device',
      gatt: {
        connect: () => Promise.resolve({
          getPrimaryService: () => Promise.resolve({
            getCharacteristic: () => Promise.resolve({
              startNotifications: () => Promise.resolve(),
              addEventListener: () => {},
              writeValue: () => Promise.resolve()
            })
          })
        })
      },
      addEventListener: () => {}
    }),
    stopScan: () => {}
  },
  wifiDirect: {
    requestDevice: () => Promise.resolve({}),
    stopScan: () => {}
  }
}

// Mock window
global.window = {}

// Mock document
global.document = {}

// Mock fetch
global.fetch = async () => ({ ok: true, json: async () => ({}), text: async () => '' })

console.log('[TestSetup] Minimal browser environment initialized')
