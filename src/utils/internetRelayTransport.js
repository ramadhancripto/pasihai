/**
 * PASIHAI — INTERNET RELAY TRANSPORT ADAPTER
 *
 * Transport ya WebSocket kwenda kwenye relay server ya PasiHai kwa mawasiliano
 * muhimu tu (maandishi, delivery acks, notifications, system, emergency).
 *
 * Sera:
 * - Ridhaa ya wazi ya mtumiaji inahitajika (enableRelay({ consent: true })).
 *   Transport HAIWASHWI yenyewe wakati wa initialize — hata kama config ya
 *   zamani ilisema `enabled: true`.
 * - Quota ya kila siku: default 3 MB, kikomo 5 MB, ujumbe ≤ 20 KB.
 *   Quota inayoamua ni ya server (Edge Function `relay-quota`, migration 078);
 *   hesabu ya hapa ni ya kuonyesha tu.
 * - Hakuna media/faili/video.
 *
 * Mabadiliko (2026-12) — toleo la awali lilikuwa na:
 *   * `sendMessage` nne zilizojirudia (moja ilijiita yenyewe bila mwisho),
 *   * vigezo visivyofafanuliwa (`privateKey`, `publicKey`, `registerMessage`),
 *   * private key inayotolewa (extractable) iliyohifadhiwa kwenye localStorage,
 *   * URL ya server iliyoandikwa ndani ya code, na `connectToRelayServer`
 *     ambayo haikuwahi ku-resolve,
 *   * forwarding ya "store for later" iliyokuwa no-op lakini ikiripoti mafanikio,
 *   * kujiwasha yenyewe kutoka localStorage bila ridhaa.
 * Sasa:
 *   * Njia moja ya kutuma (`sendMessage`) + `_wsSend` ya ndani.
 *   * URL inatoka `VITE_RELAY_URL`; ikikosekana → kosa NOT_CONFIGURED.
 *   * Funguo za kusaini ni zile za `deviceIdentity` (hakuna mfumo wa pili wa
 *     funguo); public JWK pekee ndiyo inayotumwa.
 *   * Kifaa hiki hakifanyi forwarding kwa vifaa vingine kupitia relay hii —
 *     routing ni kazi ya server. Ujumbe usio wetu unakataliwa kwa ack.
 *
 * HALI: Hakuna relay server ndani ya repo hii. Transport hii haijajaribiwa
 * dhidi ya server halisi.
 */

import { initializeDeviceIdentity } from './deviceIdentity.js'
import { getSupabaseClient } from '../lib/supabaseClient.js'

const RELAY_API_VERSION = 'v1'
const DEFAULT_DAILY_LIMIT_MB = 3
const HARD_MAX_DAILY_LIMIT_MB = 5
const MAX_RELAY_MESSAGE_BYTES = 20 * 1024
const CONNECT_TIMEOUT_MS = 10000
const ACK_TIMEOUT_MS = 10000
const HEARTBEAT_MS = 30000
const SYNC_MS = 60000
const MAX_RECONNECT_ATTEMPTS = 5
const RECONNECT_BASE_DELAY_MS = 5000
const DELIVERED_IDS_LIMIT = 2000

const CONFIG_STORAGE_KEY = 'pasihai_relay_config'
const USAGE_STORAGE_KEY = 'pasihai_relay_usage'
// Toleo la zamani lilihifadhi private key hapa kama JWK — tunaifuta.
const LEGACY_KEYS_STORAGE_KEY = 'pasihai_relay_keys'

const ELIGIBLE_MESSAGE_TYPES = ['text', 'delivery_ack', 'notification', 'system', 'emergency']

export const RELAY_STATES = {
  DISABLED: 'disabled',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  DISCONNECTING: 'disconnecting',
  DISCONNECTED: 'disconnected',
  ERROR: 'error',
  QUOTA_EXCEEDED: 'quota_exceeded',
}

export const RELAY_EVENTS = {
  MESSAGE_RECEIVED: 'message_received',
  MESSAGE_SENT: 'message_sent',
  QUOTA_WARNING: 'quota_warning',
  QUOTA_EXCEEDED: 'quota_exceeded',
  CONNECTED: 'connected',
  DISCONNECTED: 'disconnected',
  ERROR: 'error',
}

const DEFAULT_RELAY_CONFIG = {
  enabled: false,
  consentedAt: null,
  dailyLimitMB: DEFAULT_DAILY_LIMIT_MB,
  blockedSenders: [],
}

function relayError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}

function today() {
  return new Date().toISOString().split('T')[0]
}

function byteLength(value) {
  return new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value)).length
}

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer)
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s)
}

function fromBase64(b64) {
  const s = atob(b64)
  const bytes = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i)
  return bytes
}

// Muundo thabiti wa data inayosainiwa (bila `signature`).
function signingPayload(envelope) {
  const { signature: _sig, ...rest } = envelope
  const keys = Object.keys(rest).sort()
  return JSON.stringify(rest, keys)
}

function readJson(key) {
  try {
    if (typeof localStorage === 'undefined') return null
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function writeJson(key, value) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(value))
  } catch (e) {
    console.warn('[InternetRelayTransport] Storage write failed:', e)
  }
}

export function getRelayServerUrl() {
  const url = (import.meta.env && import.meta.env.VITE_RELAY_URL) || ''
  return String(url).trim().replace(/\/+$/, '')
}

class InternetRelayTransport {
  constructor() {
    this.state = RELAY_STATES.DISABLED
    this.config = { ...DEFAULT_RELAY_CONFIG }
    this.usage = { date: today(), sentBytes: 0, receivedBytes: 0 }
    this.stats = { messagesSent: 0, messagesReceived: 0 }
    this.ws = null
    this.deviceKeys = null
    this.deviceId = null
    this.publicKeyJwk = null
    this.pendingAcks = new Map()
    this.deliveredMessageIds = new Set()
    this.eventHandlers = new Map()
    this.heartbeatInterval = null
    this.syncInterval = null
    this.reconnectTimer = null
    this.reconnectAttempts = 0
    this.initialized = false
    this.serverQuota = null
  }

  static isSupported() {
    return typeof WebSocket !== 'undefined' &&
      typeof crypto !== 'undefined' && !!crypto.subtle
  }

  /**
   * Inapakia config na matumizi. HAIUNGANISHI — ridhaa lazima itolewe upya
   * kupitia enableRelay({ consent: true }).
   */
  async initialize() {
    if (this.initialized) return true
    const stored = readJson(CONFIG_STORAGE_KEY) || {}
    this.config = {
      ...DEFAULT_RELAY_CONFIG,
      dailyLimitMB: clampLimit(stored.dailyLimitMB),
      blockedSenders: Array.isArray(stored.blockedSenders) ? stored.blockedSenders : [],
      consentedAt: stored.consentedAt || null,
      // Hatujiwashi wenyewe: enabled inabaki false hadi enableRelay().
      enabled: false,
    }
    this._loadUsage()
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(LEGACY_KEYS_STORAGE_KEY)
    } catch { /* hakuna storage */ }
    this.initialized = true
    return true
  }

  async _ensureIdentity() {
    if (this.deviceKeys) return
    const keys = await initializeDeviceIdentity()
    const signing = keys && keys.signingKeyPair
    if (!keys || !keys.deviceId || !signing || !signing.privateKey || !signing.publicKeyJwk) {
      throw relayError('IDENTITY_UNAVAILABLE', 'Device signing keys are unavailable')
    }
    this.deviceKeys = keys
    this.deviceId = keys.deviceId
    this.publicKeyJwk = signing.publicKeyJwk
  }

  /**
   * Washa relay kwa ridhaa ya wazi ya mtumiaji.
   * @param {{ consent: boolean, dailyLimitMB?: number }} options
   */
  async enableRelay(options = {}) {
    await this.initialize()
    if (options.consent !== true) {
      throw relayError('CONSENT_REQUIRED', 'Explicit user consent is required to enable Internet Relay')
    }
    if (!InternetRelayTransport.isSupported()) {
      throw relayError('UNSUPPORTED', 'Internet Relay is not supported on this platform')
    }
    const url = getRelayServerUrl()
    if (!url) {
      throw relayError('NOT_CONFIGURED', 'Relay server URL (VITE_RELAY_URL) is not configured')
    }

    const dailyLimitMB = clampLimit(options.dailyLimitMB ?? this.config.dailyLimitMB)
    await this._recordServerConsent(true, dailyLimitMB)

    this.config = { ...this.config, enabled: true, consentedAt: new Date().toISOString(), dailyLimitMB }
    this._saveConfig()
    try {
      await this.connectToRelayServer()
    } catch (err) {
      this.state = RELAY_STATES.ERROR
      throw err
    }
    return this.getStatus()
  }

  /** Jina la zamani; bado linahitaji { consent: true }. */
  async enable(options = {}) {
    return this.enableRelay(options)
  }

  /** Futa hesabu ya matumizi ya kifaa hiki (haibadilishi quota ya server). */
  resetDailyUsage() {
    this.usage = { date: today(), sentBytes: 0, receivedBytes: 0 }
    this._saveUsage()
  }

  /** Zima relay na ondoa ridhaa (pia upande wa server ikiwezekana). */
  async disable() {
    await this.initialize()
    this.config = { ...this.config, enabled: false, consentedAt: null }
    this._saveConfig()
    this.state = RELAY_STATES.DISCONNECTING
    this._teardownSocket()
    this._rejectAllPending(relayError('DISABLED', 'Internet Relay was disabled'))
    this.state = RELAY_STATES.DISABLED
    this.emit(RELAY_EVENTS.DISCONNECTED)
    // Kosa la server linarudishwa kwa anayeita, lakini relay tayari imezimwa hapa.
    await this._recordServerConsent(false, this.config.dailyLimitMB)
    return true
  }

  async _recordServerConsent(enabled, dailyLimitMB) {
    const client = getSupabaseClient()
    if (!client) {
      throw relayError('BACKEND_UNAVAILABLE', 'Supabase is not configured; relay consent cannot be recorded')
    }
    const { data, error } = await client.rpc('set_relay_consent', {
      p_enabled: enabled,
      p_daily_limit_mb: dailyLimitMB,
    })
    if (error) {
      throw relayError('CONSENT_NOT_RECORDED', `Relay consent could not be recorded: ${error.message}`)
    }
    this.serverQuota = data || null
    return data
  }

  /**
   * Fungua WebSocket na thibitisha utambulisho. Ina-resolve baada ya server
   * kujibu `authenticated`; ina-reject kwa timeout, kufungwa au kukataliwa.
   */
  async connectToRelayServer() {
    if (!this.config.enabled || !this.config.consentedAt) {
      throw relayError('CONSENT_REQUIRED', 'Internet Relay is not enabled')
    }
    const base = getRelayServerUrl()
    if (!base) throw relayError('NOT_CONFIGURED', 'Relay server URL (VITE_RELAY_URL) is not configured')
    await this._ensureIdentity()

    const client = getSupabaseClient()
    const session = client ? (await client.auth.getSession()).data?.session : null
    if (!session?.access_token) {
      throw relayError('AUTH_REQUIRED', 'Sign in is required to use Internet Relay')
    }

    this._teardownSocket()
    this.state = RELAY_STATES.CONNECTING
    const wsUrl = `${base.replace(/^http/, 'ws')}/ws?version=${RELAY_API_VERSION}`

    return new Promise((resolve, reject) => {
      let settled = false
      const ws = new WebSocket(wsUrl)
      this.ws = ws

      const finish = (err) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (err) {
          this.state = RELAY_STATES.ERROR
          this._teardownSocket()
          reject(err)
        } else {
          resolve(true)
        }
      }
      const timer = setTimeout(() => finish(relayError('TIMEOUT', 'Relay connection timeout')), CONNECT_TIMEOUT_MS)

      ws.onopen = async () => {
        try {
          const nonce = toBase64(crypto.getRandomValues(new Uint8Array(32)))
          const timestamp = new Date().toISOString()
          const proof = await this._sign(`${this.deviceId}.${nonce}.${timestamp}`)
          this._wsSend({
            type: 'authenticate',
            accessToken: session.access_token,
            deviceId: this.deviceId,
            publicKey: this.publicKeyJwk,
            nonce,
            timestamp,
            proof,
          })
        } catch (err) {
          finish(err)
        }
      }
      ws.onmessage = (event) => {
        let message
        try {
          message = JSON.parse(event.data)
        } catch {
          return
        }
        if (message && message.type === 'authenticated') {
          if (message.success) {
            this.state = RELAY_STATES.CONNECTED
            this.reconnectAttempts = 0
            if (message.quota) this.serverQuota = message.quota
            this._startTimers()
            this.emit(RELAY_EVENTS.CONNECTED)
            finish(null)
          } else {
            finish(relayError('AUTH_REJECTED', `Relay authentication failed: ${message.error || 'unknown'}`))
          }
          return
        }
        this.handleServerMessage(message)
      }
      ws.onerror = () => {
        if (!settled) finish(relayError('CONNECTION_FAILED', 'Relay connection failed'))
        else this.emit(RELAY_EVENTS.ERROR, relayError('CONNECTION_FAILED', 'Relay connection error'))
      }
      ws.onclose = () => {
        if (!settled) {
          finish(relayError('CONNECTION_CLOSED', 'Relay connection closed before authentication'))
          return
        }
        this._handleDisconnect()
      }
    })
  }

  handleServerMessage(message) {
    switch (message.type) {
      case 'relay_message':
        this.handleRelayMessage(message).catch((err) =>
          console.error('[InternetRelayTransport] Incoming message failed:', err))
        break
      case 'relay_ack':
        this.handleRelayAck(message)
        break
      case 'fetch_messages':
        for (const envelope of message.messages || []) {
          this.handleRelayMessage({ envelope }).catch((err) =>
            console.error('[InternetRelayTransport] Fetched message failed:', err))
        }
        break
      case 'quota_info':
        this.serverQuota = message.quota || null
        break
      case 'quota_warning':
        this.emit(RELAY_EVENTS.QUOTA_WARNING, message)
        break
      case 'quota_exceeded':
        this.state = RELAY_STATES.QUOTA_EXCEEDED
        this.emit(RELAY_EVENTS.QUOTA_EXCEEDED, message)
        break
      case 'error':
        this.emit(RELAY_EVENTS.ERROR, relayError('SERVER_ERROR', message.error || 'Relay server error'))
        break
      case 'pong':
        break
      default:
        console.warn('[InternetRelayTransport] Unknown message type:', message.type)
    }
  }

  /** Ujumbe unaoingia: thibitisha saini, hakikisha ni wetu, kisha wasilisha. */
  async handleRelayMessage(message) {
    const envelope = message && message.envelope
    if (!envelope || !envelope.messageId) return

    if (envelope.recipientId !== this.deviceId) {
      // Routing ni kazi ya server; kifaa hiki hakifanyi forwarding.
      this.sendAck(envelope.messageId, false, 'not_recipient')
      return
    }
    if (this.deliveredMessageIds.has(envelope.messageId)) {
      this.sendAck(envelope.messageId, true, 'duplicate')
      return
    }
    if (this.config.blockedSenders.includes(envelope.senderId)) {
      this.sendAck(envelope.messageId, false, 'blocked')
      return
    }
    if (!ELIGIBLE_MESSAGE_TYPES.includes(envelope.contentType)) {
      this.sendAck(envelope.messageId, false, 'ineligible_content')
      return
    }
    if (envelope.expiresAt && new Date(envelope.expiresAt) < new Date()) {
      this.sendAck(envelope.messageId, false, 'expired')
      return
    }
    if (!(await this.verifyMessageIntegrity(envelope))) {
      this.sendAck(envelope.messageId, false, 'integrity_check_failed')
      return
    }
    this.deliverLocally(envelope)
  }

  deliverLocally(envelope) {
    this.deliveredMessageIds.add(envelope.messageId)
    if (this.deliveredMessageIds.size > DELIVERED_IDS_LIMIT) {
      const oldest = this.deliveredMessageIds.values().next().value
      this.deliveredMessageIds.delete(oldest)
    }
    this.stats.messagesReceived++
    this.usage.receivedBytes += byteLength(envelope)
    this._saveUsage()

    this.emit(RELAY_EVENTS.MESSAGE_RECEIVED, {
      messageId: envelope.messageId,
      senderId: envelope.senderId,
      contentType: envelope.contentType,
      content: envelope.payload,
      receivedAt: new Date().toISOString(),
    })
    this.sendAck(envelope.messageId, true, null)
  }

  /** Thibitisha saini ya ECDSA P-256 ya mtumaji (public JWK iko ndani ya envelope). */
  async verifyMessageIntegrity(envelope) {
    try {
      if (!envelope.signature || !envelope.senderPublicKey) return false
      const key = await crypto.subtle.importKey(
        'jwk', envelope.senderPublicKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'],
      )
      return await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        key,
        fromBase64(envelope.signature),
        new TextEncoder().encode(signingPayload(envelope)),
      )
    } catch {
      return false
    }
  }

  async _sign(text) {
    const sig = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      this.deviceKeys.signingKeyPair.privateKey,
      new TextEncoder().encode(text),
    )
    return toBase64(sig)
  }

  /**
   * Tuma ujumbe mmoja kupitia relay. Ina-resolve tu baada ya server kutoa
   * relay_ack ya mafanikio; vinginevyo inatupa kosa (hakuna mafanikio bandia).
   * @param {{ messageId: string, recipientId: string, contentType: string, payload: any, expiresAt?: string, recipientUserId?: string }} envelope
   */
  async sendMessage(envelope) {
    await this.initialize()
    if (!this.config.enabled || !this.config.consentedAt) {
      throw relayError('CONSENT_REQUIRED', 'Internet Relay is not enabled')
    }
    if (this.state !== RELAY_STATES.CONNECTED || !this.ws) {
      throw relayError('NOT_CONNECTED', 'Relay not connected')
    }
    if (!envelope || !envelope.messageId || !envelope.recipientId) {
      throw relayError('INVALID_ENVELOPE', 'Envelope requires messageId and recipientId')
    }
    if (!ELIGIBLE_MESSAGE_TYPES.includes(envelope.contentType)) {
      throw relayError('INELIGIBLE', 'Message type not eligible for relay')
    }

    const unsigned = {
      messageId: String(envelope.messageId),
      senderId: this.deviceId,
      senderPublicKey: this.publicKeyJwk,
      recipientId: String(envelope.recipientId),
      contentType: envelope.contentType,
      payload: envelope.payload ?? null,
      createdAt: new Date().toISOString(),
      expiresAt: envelope.expiresAt || new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    }
    const signed = { ...unsigned, signature: await this._sign(signingPayload(unsigned)) }
    const size = byteLength(signed)
    if (size > MAX_RELAY_MESSAGE_BYTES) {
      throw relayError('TOO_LARGE', `Message too large for relay (max ${MAX_RELAY_MESSAGE_BYTES} bytes)`)
    }

    // Quota inayoamua ni ya server.
    await this._authorizeWithServer(signed, size, envelope.recipientUserId)

    const ack = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingAcks.delete(signed.messageId)
        reject(relayError('ACK_TIMEOUT', 'Relay ACK timeout'))
      }, ACK_TIMEOUT_MS)
      this.pendingAcks.set(signed.messageId, { resolve, reject, timeout })
    })
    if (!this._wsSend({ type: 'relay_message', envelope: signed })) {
      const pending = this.pendingAcks.get(signed.messageId)
      if (pending) clearTimeout(pending.timeout)
      this.pendingAcks.delete(signed.messageId)
      throw relayError('NOT_CONNECTED', 'Relay socket is not open')
    }
    const result = await ack
    this.stats.messagesSent++
    this.usage.sentBytes += size
    this._saveUsage()
    this.emit(RELAY_EVENTS.MESSAGE_SENT, { messageId: signed.messageId, bytes: size })
    return result
  }

  async _authorizeWithServer(envelope, size, recipientUserId) {
    const client = getSupabaseClient()
    if (!client) throw relayError('BACKEND_UNAVAILABLE', 'Supabase is not configured')
    const { data, error } = await client.functions.invoke('relay-quota', {
      body: {
        device_id: this.deviceId,
        message_id: envelope.messageId,
        message_type: envelope.contentType,
        message_size: size,
        recipient_id: recipientUserId || null,
        encrypted: false,
      },
    })
    if (error) {
      throw relayError('QUOTA_CHECK_FAILED', `Relay quota check failed: ${error.message}`)
    }
    if (!data || data.allowed !== true) {
      throw relayError('QUOTA_DENIED', (data && data.message) || 'Relay not allowed')
    }
    return data
  }

  handleRelayAck(message) {
    const pending = this.pendingAcks.get(message.messageId)
    if (!pending) return
    clearTimeout(pending.timeout)
    this.pendingAcks.delete(message.messageId)
    if (message.success) pending.resolve({ success: true, messageId: message.messageId })
    else pending.reject(relayError('RELAY_REJECTED', message.error || 'Relay rejected'))
  }

  sendAck(messageId, success, error = null) {
    this._wsSend({ type: 'relay_ack', messageId, success, error, timestamp: new Date().toISOString() })
  }

  /** @returns {boolean} kama ujumbe ulikabidhiwa kwa socket iliyo wazi */
  _wsSend(message) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message))
      return true
    }
    return false
  }

  _startTimers() {
    this._stopTimers()
    this.heartbeatInterval = setInterval(() => {
      this._wsSend({ type: 'ping', timestamp: new Date().toISOString() })
    }, HEARTBEAT_MS)
    this.syncInterval = setInterval(() => {
      if (this.state === RELAY_STATES.CONNECTED) {
        this._wsSend({ type: 'fetch_messages', limit: 50 })
        this._wsSend({ type: 'quota_info' })
      }
    }, SYNC_MS)
  }

  _stopTimers() {
    if (this.heartbeatInterval) clearInterval(this.heartbeatInterval)
    if (this.syncInterval) clearInterval(this.syncInterval)
    this.heartbeatInterval = null
    this.syncInterval = null
  }

  _teardownSocket() {
    this._stopTimers()
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.ws) {
      const ws = this.ws
      this.ws = null
      ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null
      try {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'disconnect' }))
        ws.close()
      } catch { /* tayari imefungwa */ }
    }
  }

  _rejectAllPending(err) {
    for (const [, pending] of this.pendingAcks) {
      clearTimeout(pending.timeout)
      pending.reject(err)
    }
    this.pendingAcks.clear()
  }

  _handleDisconnect() {
    this.ws = null
    this._stopTimers()
    this._rejectAllPending(relayError('DISCONNECTED', 'Relay disconnected'))
    this.state = RELAY_STATES.DISCONNECTED
    this.emit(RELAY_EVENTS.DISCONNECTED)

    if (!this.config.enabled || this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) return
    this.reconnectAttempts++
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.connectToRelayServer().catch((err) => {
        this.emit(RELAY_EVENTS.ERROR, err)
        if (this.config.enabled) this._handleDisconnect()
      })
    }, RECONNECT_BASE_DELAY_MS * this.reconnectAttempts)
  }

  async getQuotaInfo() {
    await this.initialize()
    this._loadUsage()
    const usedMB = this.usage.sentBytes / (1024 * 1024)
    return {
      dailyLimitMB: this.config.dailyLimitMB,
      hardMaxMB: HARD_MAX_DAILY_LIMIT_MB,
      // Hesabu ya kifaa hiki tu; server ndiyo chanzo cha kweli (serverQuota).
      localUsedMB: usedMB,
      localRemainingMB: Math.max(0, this.config.dailyLimitMB - usedMB),
      serverQuota: this.serverQuota,
      date: this.usage.date,
      enabled: this.config.enabled,
      consentedAt: this.config.consentedAt,
    }
  }

  getStatus() {
    return {
      state: this.state,
      configured: !!getRelayServerUrl(),
      enabled: this.config.enabled,
      consentedAt: this.config.consentedAt,
      dailyLimitMB: this.config.dailyLimitMB,
      usage: { ...this.usage },
      stats: { ...this.stats },
      serverQuota: this.serverQuota,
    }
  }

  getPublicKeyJwk() {
    return this.publicKeyJwk
  }

  async getPublicKey() {
    await this._ensureIdentity()
    return this.publicKeyJwk
  }

  getDeviceId() {
    return this.deviceId
  }

  getDeviceInfo() {
    return {
      deviceId: this.deviceId,
      publicKey: this.publicKeyJwk,
      capabilities: { maxMessageSize: MAX_RELAY_MESSAGE_BYTES, supportedTypes: [...ELIGIBLE_MESSAGE_TYPES] },
    }
  }

  on(event, handler) {
    if (!this.eventHandlers.has(event)) this.eventHandlers.set(event, [])
    this.eventHandlers.get(event).push(handler)
  }

  off(event, handler) {
    const handlers = this.eventHandlers.get(event)
    if (!handlers) return
    const index = handlers.indexOf(handler)
    if (index >= 0) handlers.splice(index, 1)
  }

  emit(event, data) {
    for (const handler of this.eventHandlers.get(event) || []) {
      try {
        handler(data)
      } catch (error) {
        console.error('[InternetRelayTransport] Event handler error:', error)
      }
    }
  }

  /** Funga muunganisho bila kubadilisha ridhaa iliyohifadhiwa. */
  async shutdown() {
    const wasEnabled = this.config.enabled
    this.config.enabled = false // zuia reconnect
    this._teardownSocket()
    this._rejectAllPending(relayError('SHUTDOWN', 'Relay shut down'))
    this.config.enabled = wasEnabled
    this.state = RELAY_STATES.DISABLED
  }

  _saveConfig() {
    writeJson(CONFIG_STORAGE_KEY, {
      dailyLimitMB: this.config.dailyLimitMB,
      blockedSenders: this.config.blockedSenders,
      consentedAt: this.config.consentedAt,
    })
  }

  _loadUsage() {
    const stored = readJson(USAGE_STORAGE_KEY)
    if (stored && stored.date === today()) {
      this.usage = {
        date: stored.date,
        sentBytes: Number(stored.sentBytes) || 0,
        receivedBytes: Number(stored.receivedBytes) || 0,
      }
    } else if (this.usage.date !== today()) {
      this.usage = { date: today(), sentBytes: 0, receivedBytes: 0 }
    }
  }

  _saveUsage() {
    if (this.usage.date !== today()) this.usage = { date: today(), sentBytes: 0, receivedBytes: 0 }
    writeJson(USAGE_STORAGE_KEY, this.usage)
  }
}

function clampLimit(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return DEFAULT_DAILY_LIMIT_MB
  return Math.min(HARD_MAX_DAILY_LIMIT_MB, Math.max(1, Math.round(n)))
}

let internetRelayTransportInstance = null

export function getInternetRelayTransport() {
  if (!internetRelayTransportInstance) {
    internetRelayTransportInstance = new InternetRelayTransport()
  }
  return internetRelayTransportInstance
}

export function createInternetRelayTransport() {
  return new InternetRelayTransport()
}

export default InternetRelayTransport
