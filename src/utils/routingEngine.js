
import { generateUUID } from './transmissionProtocol.js'
import { getBluetoothTransport } from './bluetoothTransport.js'
import { getWiFiDirectTransport } from './wifiDirectTransport.js'
import { isDeviceTrusted, getTrustLevel, isDeviceBlocked } from './deviceIdentity.js'
import { createMessageEnvelope, DELIVERY_STATES, TRANSPORT_TYPES, PRIORITY } from './transmissionProtocol.js'

/**
 * PASIHAI — INTELLIGENT TRANSPORT ROUTING ENGINE
 *
 * Automatically selects the best available transport based on:
 * - Network availability
 * - Device proximity
 * * Transfer size
 * - Battery condition
 * - Data cost and user policy
 * - Transfer urgency
 * - Recipient availability
 * - Trust and permissions
 * - Remaining relay quota
 */

const ROUTING_FACTORS = {
  // Network availability weights
  internetAvailable: { weight: 100, threshold: 0 },
  wifiAvailable: { weight: 90, threshold: 0 },
  bluetoothAvailable: { weight: 70, threshold: 0 },
  wifiDirectAvailable: { weight: 85, threshold: 0 },
  relayAvailable: { weight: 40, threshold: 0 },

  // Payload characteristics
  payloadSize: {
    small: { weight: 100, maxBytes: 480 },      // Text messages
    medium: { weight: 80, maxBytes: 1024 * 1024 }, // 1MB
    large: { weight: 50, maxBytes: 50 * 1024 * 1024 } // 50MB
  },

  // Battery conditions
  battery: {
    high: { weight: 100, threshold: 0.5 },      // >50%
    medium: { weight: 70, threshold: 0.2 },     // >20%
    low: { weight: 30, threshold: 0.1 },        // >10%
    critical: { weight: 10, threshold: 0 }       // >0%
  },

  // Data cost preferences
  dataCost: {
    wifi: { weight: 100, costPerMB: 0 },
    mobile: { weight: 50, costPerMB: 1 },       // Relative cost
    relay: { weight: 60, costPerMB: 0.5 }       // Relay uses some data
  },

  // Transport urgency weights
  urgency: {
    critical: { weight: 100, timeoutMs: 5000 },
    high: { weight: 90, timeoutMs: 30000 },
    normal: { weight: 70, timeoutMs: 300000 },
    low: { weight: 50, timeoutMs: 3600000 }
  },

  // Relay factors
  relay: {
    quotaWeight: { weight: 80, threshold: 0.8 }, // Use relay if <80% quota used
    trustWeight: { weight: 60, threshold: 2 },   // Require trust level >= 2
    hopLimit: 5
  }
}

const ROUTE_SELECTION_LOG = true

// Funguo za transport zinatumika kwa mitindo miwili ('wifi_direct' na
// 'wifiDirect'); zisawazishe kuwa mtindo mmoja wa transportAvailability.
function normalizeTransportKey(type) {
  if (type === 'wifi_direct' || type === 'wifi-direct') return 'wifiDirect'
  return type
}

export class RoutingEngine {
  constructor() {
    this.routes = new Map()
    this.transportAvailability = {
      internet: false,
      wifi: false,
      wifiDirect: false,
      bluetooth: false,
      relay: false
    }
    this.deviceCapabilities = {}
    this.relayQuota = { used: 0, limit: 5 * 1024 * 1024 } // 5MB default
    this.routingHistory = []
    this.maxHistory = 100
    this.customRules = []
  }

  /**
   * Register a transport capability
   */
  registerTransport(type, capabilities) {
    this.routes.set(capabilities.type, {
      type: capabilities.type,
      send: capabilities.send,
      isAvailable: capabilities.isAvailable,
      getAvailability: capabilities.getAvailability,
      maxPayload: capabilities.maxPayload || Infinity,
      supportedTypes: capabilities.supportedTypes || ['message'],
      priority: capabilities.priority || 0,
      costPerByte: capabilities.costPerByte || 0,
      latency: capabilities.latency || 0,
      reliability: capabilities.reliability || 1.0
    })
  }

  /**
   * Update transport availability
   */
  updateTransportAvailability(type, available, metadata = {}) {
    const key = normalizeTransportKey(type)
    this.transportAvailability[key] = available
    if (metadata) {
      this.deviceCapabilities[key] = metadata
    }
  }

  /**
   * Je, transport hii inapatikana sasa hivi?
   *
   * Hapo awali ilitegemea tu this.transportAvailability, ambayo haikusasishwa
   * na mtu yeyote, na funguo zake ('wifiDirect') hazikulingana na funguo za
   * routes ('wifi_direct') — hivyo selectRoute ilirudisha "No available
   * transport" kila mara. Sasa predicate ya moja kwa moja ya transport
   * (isAvailable) ndiyo chanzo cha ukweli; flag iliyowekwa kwa mkono
   * hutumika tu kama hakuna predicate.
   */
  isRouteAvailable(type, route) {
    if (route && typeof route.isAvailable === 'function') {
      try {
        return route.isAvailable() === true
      } catch (error) {
        console.warn('[RoutingEngine] isAvailable failed for', type, error)
        return false
      }
    }
    return this.transportAvailability[normalizeTransportKey(type)] === true
  }

  /**
   * Get available transports for a given payload
   */
  getAvailableTransports(payload = {}) {
    const payloadSize = payload.size || 0
    const payloadType = payload.type || 'message'
    const urgency = payload.urgency || 'normal'

    const available = []

    for (const [type, route] of this.routes) {
      // Check if transport is available
      if (!this.isRouteAvailable(type, route)) continue

      // Check if transport supports this payload type
      if (route.supportedTypes && !route.supportedTypes.includes(payload.type || 'message')) {
        continue
      }

      // Check payload size limit
      if (route.maxPayload && payload.size > route.maxPayload) {
        continue
      }

      // Check if transport supports the payload
      if (!this.canTransportPayload(route, payload)) {
        continue
      }

      available.push({
        type,
        route,
        score: this.calculateRouteScore(route, payload, urgency)
      })
    }

    // Sort by score descending
    return available.sort((a, b) => b.score - a.score)
  }

  /**
   * Check if transport can handle payload
   */
  canTransportPayload(route, payload) {
    const size = payload.size || 0
    const type = payload.type || 'message'

    // Check payload type support
    if (route.supportedTypes && !route.supportedTypes.includes(type)) {
      return false
    }

    // Check size limits
    if (route.maxPayload && payload.size > route.maxPayload) {
      return false
    }

    // Check content type restrictions for relay
    if (payload.isRelay && payload.contentCategory) {
      const allowed = ['text', 'deliveryAck', 'notification', 'system']
      if (!allowed.includes(payload.contentCategory)) {
        return false
      }
    }

    return true
  }

  /**
   * Calculate route score based on multiple factors
   */
  calculateRouteScore(route, payload, urgency = 'normal') {
    let score = route.priority || 0

    // Base reliability score
    score += route.reliability * 50

    // Latency penalty (lower is better)
    score -= route.latency * 0.01

    // Cost factor
    score -= route.costPerByte * 1000

    // Payload suitability
    if (route.maxPayload) {
      const sizeRatio = (payload.size || 0) / route.maxPayload
      if (sizeRatio > 0.8) score -= 20
      else if (sizeRatio > 0.5) score -= 10
    }

    // Urgency matching
    const urgencyWeights = { critical: 100, high: 80, normal: 50, low: 30 }
    score += urgencyWeights[urgency] || 50

    // Battery consideration (would need actual battery API)
    // For now, assume good battery

    // Relay quota consideration
    if (route.type === 'relay') {
      const quotaUsed = this.getRelayQuotaUsed()
      if (quotaUsed > 0.8) score -= 40
      else if (quotaUsed > 0.5) score -= 20
    }

    // Prefer internet when available
    if (route.type === 'internet' && this.isRouteAvailable('internet', route)) {
      score += 30
    }

    return score
  }

  /**
   * Select best route for a payload
   */
  selectRoute(payload, options = {}) {
    const available = this.getAvailableTransports(payload)

    if (available.length === 0) {
      return { route: null, reason: 'No available transport' }
    }

    const best = available[0]

    // Log routing decision
    this.logRoutingDecision(payload, best)

    return {
      route: best.route,
      type: best.route.type,
      reason: `Selected ${best.route.type} (score: ${best.score.toFixed(1)})`,
      fallback: available.slice(1).map(r => r.type)
    }
  }

  /**
   * Log routing decision for analysis
   */
  logRoutingDecision(payload, best) {
    const entry = {
      timestamp: new Date().toISOString(),
      payload: {
        type: payload.type,
        size: payload.size,
        urgency: payload.urgency
      },
      selected: best.route.type,
      score: best.score,
      alternatives: best.fallback
    }

    this.routingHistory.push(entry)
    if (this.routingHistory.length > this.maxHistory) {
      this.routingHistory.shift()
    }
  }

  /**
   * Get current relay quota usage
   */
  getRelayQuotaUsed() {
    return this.relayQuota.used / this.relayQuota.limit
  }

  /**
   * Update relay quota usage
   */
  updateRelayQuota(bytesUsed) {
    this.relayQuota.used += bytesUsed
    if (this.relayQuota.used > this.relayQuota.limit) {
      this.relayQuota.used = this.relayQuota.limit
    }
  }

  /**
   * Set relay quota limit
   */
  setRelayQuotaLimit(limitMB) {
    this.relayQuota.limit = limitMB * 1024 * 1024
  }

  /**
   * Add custom routing rule
   */
  addRoutingRule(rule) {
    this.customRules.push(rule)
  }

  /**
   * Get routing statistics
   */
  getRoutingStats() {
    const stats = {
      totalDecisions: this.routingHistory.length,
      byTransport: {},
      averageScore: 0
    }

    let totalScore = 0
    for (const entry of this.routingHistory) {
      stats.byTransport[entry.selected] = (stats.byTransport[entry.selected] || 0) + 1
      totalScore += entry.score
    }
    stats.averageScore = this.routingHistory.length > 0
      ? totalScore / this.routingHistory.length
      : 0

    return stats
  }

  /**
   * Get routing history
   */
  getRoutingHistory(limit = 50) {
    return this.routingHistory.slice(-limit)
  }

  /**
   * Clear routing history
   */
  clearHistory() {
    this.routingHistory = []
  }
}

// Default routing engine instance
let routingEngineInstance = null

export function getRoutingEngine() {
  if (!routingEngineInstance) {
    routingEngineInstance = new RoutingEngine()
  }
  return routingEngineInstance
}

export function createRoutingEngine() {
  return new RoutingEngine()
}

export default RoutingEngine