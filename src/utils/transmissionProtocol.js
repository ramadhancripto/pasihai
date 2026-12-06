/**
 * PASIHAI — SHARED TRANSMISSION PROTOCOL
 *
 * Unified protocol for all content transmission across transports.
 * Provides: message identifiers, manifests, acknowledgements, deduplication,
 * encryption, compression, and delivery state tracking.
 */

/* ── UUID generator (shared, no circular deps) ────────────── */
export function generateUUID() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  // Fallback kwa browsers za zamani
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0
    const v = c === 'x' ? r : (r & 0x3 | 0x8)
    return v.toString(16)
  })
}

export const PROTOCOL_VERSION = 1
export const MAX_PAYLOAD_SIZE = 50 * 1024 * 1024 // 50MB max per message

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

export const TRANSPORT_TYPES = {
  INTERNET: 'internet',
  RELAY: 'relay',
  WIFI_DIRECT: 'wifi_direct',
  LOCAL_WIFI: 'local_wifi',
  BLUETOOTH: 'bluetooth',
  MULTI_PEER: 'multi_peer'
}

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

export const PRIORITY = {
  P0: 0, // Critical emergency
  P1: 1, // Direct personal
  P2: 2, // Groups/Communities/Channels
  P3: 3, // Recommended
  P4: 4  // Low interest
}

/**
 * Generate a globally unique content identifier
 */
export function generateContentId() {
  return `content_${generateUUID()}`
}

/**
 * Generate a unique message identifier
 */
export function generateMessageId() {
  return `msg_${generateUUID()}`
}

/**
 * Generate a unique transfer identifier
 */
export function generateTransferId() {
  return `xfer_${generateUUID()}`
}

/**
 * Create a standardized message envelope
 */
export function createMessageEnvelope(payload, options = {}) {
  const messageId = options.messageId || generateMessageId()
  const now = new Date().toISOString()

  return {
    protocolVersion: PROTOCOL_VERSION,
    messageId,
    transferId: options.transferId || generateTransferId(),
    contentId: options.contentId || null,
    contentType: options.contentType || 'message',
    priority: options.priority || PRIORITY.P1,
    senderId: options.senderId || null,
    recipientId: options.recipientId || null,
    groupId: options.groupId || null,
    payload,
    metadata: {
      createdAt: now,
      updatedAt: now,
      expiresAt: options.expiresAt || null,
      ttl: options.ttl || 86400, // 24 hours default
      priority: options.priority || PRIORITY.P1,
      transport: options.transport || null,
      hopCount: 0,
      maxHops: options.maxHops || 5,
      ttl: options.ttl || 86400,
      encryption: options.encryption || null,
      compression: options.compression || false,
      chunked: options.chunked || false,
      chunkIndex: options.chunkIndex || 0,
      totalChunks: options.totalChunks || 1,
      parentMessageId: options.parentMessageId || null,
      replyToId: options.replyToId || null
    },
    delivery: {
      state: DELIVERY_STATES.CREATED,
      route: null,
      hopHistory: [],
      acknowledgedAt: null,
      readAt: null,
      deliveredAt: null,
      failedAt: null,
      error: null,
      retries: 0,
      maxRetries: 3
    },
    security: {
      encrypted: options.encrypted || false,
      encryptionKeyId: options.encryptionKeyId || null,
      signature: null,
      senderPublicKey: options.senderPublicKey || null,
      recipientPublicKey: options.recipientPublicKey || null
    }
  }
}

/**
 * Create a content manifest for multi-part transfers
 */
export function createContentManifest(content, options = {}) {
  const manifestId = `manifest_${generateUUID()}`
  const now = new Date().toISOString()

  const chunks = options.chunks || [{
    index: 0,
    hash: options.hash || null,
    size: options.size || 0,
    offset: 0
  }]

  return {
    manifestId,
    contentId: options.contentId || generateUUID(),
    contentType: options.contentType || 'unknown',
    totalSize: options.totalSize || 0,
    chunkCount: chunks.length,
    chunks,
    metadata: {
      createdAt: now,
      updatedAt: now,
      expiresAt: options.expiresAt || null,
      version: 1,
      hash: options.contentHash || null,
      encryptionKeyId: options.encryptionKeyId || null,
      compression: options.compression || false,
      mimeType: options.mimeType || 'application/octet-stream'
    },
    permissions: {
      visibility: options.visibility || 'public',
      authorId: options.authorId || null,
      allowedGroups: options.allowedGroups || [],
      allowedRecipients: options.allowedRecipients || []
    },
    chunksReceived: new Set(),
    chunksVerified: new Set()
  }
}

/**
 * Create an acknowledgement packet
 */
export function createAcknowledgement(messageId, type, details = {}) {
  return {
    ackId: `ack_${generateUUID()}`,
    messageId,
    type, // 'received', 'delivered', 'read', 'failed', 'expired'
    timestamp: new Date().toISOString(),
    recipientId: details.recipientId || null,
    relayId: details.relayId || null,
    transport: details.transport || null,
    hopCount: details.hopCount || 0,
    details: details.details || null,
    signature: details.signature || null
  }
}

/**
 * Verify message integrity
 */
export async function verifyMessageIntegrity(envelope, expectedHash = null) {
  if (!envelope.payload) return { valid: false, error: 'No payload' }

  const payloadStr = JSON.stringify(envelope.payload)
  const payloadHash = await hashString(payloadStr)

  if (expectedHash && payloadHash !== expectedHash) {
    return { valid: false, error: 'Hash mismatch', expected: expectedHash, actual: payloadHash }
  }

  return { valid: true, hash: payloadHash }
}

/**
 * Hash string using SHA-256
 */
async function hashString(str) {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoder = new TextEncoder()
    const data = encoder.encode(str)
    const hashBuffer = await crypto.subtle.digest('SHA-256', data)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
  }
  // Fallback for environments without crypto.subtle
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash = hash & hash
  }
  return Math.abs(hash).toString(16)
}

/**
 * Compress data using available compression
 */
export async function compressData(data) {
  if (typeof CompressionStream !== 'undefined') {
    const stream = new CompressionStream('gzip')
    const writer = stream.writable.getWriter()
    const reader = stream.readable.getReader()

    const encoder = new TextEncoder()
    writer.write(new TextEncoder().encode(typeof data === 'string' ? data : JSON.stringify(data)))
    writer.close()

    const chunks = []
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
    }

    const compressed = new Uint8Array(chunks.reduce((acc, chunk) => acc + chunk.length, 0))
    let offset = 0
    for (const chunk of chunks) {
      compressed.set(chunk, offset)
      offset += chunk.length
    }

    return compressed
  }
  // Fallback: return original
  return new TextEncoder().encode(typeof data === 'string' ? data : JSON.stringify(data))
}

/**
 * Decompress data
 */
export async function decompressData(data) {
  if (typeof DecompressionStream !== 'undefined') {
    const stream = new DecompressionStream('gzip')
    const writer = stream.writable.getWriter()
    const reader = stream.readable.getReader()

    writer.write(data)
    writer.close()

    const chunks = []
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
    }

    const decompressed = new Uint8Array(chunks.reduce((acc, chunk) => acc + chunk.length, 0))
    let offset = 0
    for (const chunk of chunks) {
      decompressed.set(chunk, offset)
      offset += chunk.length
    }

    return new TextDecoder().decode(decompressed)
  }
  return new TextDecoder().decode(data)
}

/**
 * Create a chunked transfer plan for large content
 */
export function createTransferPlan(content, options = {}) {
  const chunkSize = options.chunkSize || 1024 * 1024 // 1MB default
  const totalSize = options.totalSize || 0
  const contentId = options.contentId || generateUUID()
  const contentHash = options.contentHash || null

  const totalChunks = Math.ceil(totalSize / chunkSize)
  const chunks = []

  for (let i = 0; i < totalChunks; i++) {
    const offset = i * chunkSize
    const size = Math.min(chunkSize, totalSize - offset)
    chunks.push({
      index: i,
      offset: i * chunkSize,
      size,
      hash: null, // Will be filled during transfer
      verified: false,
      transferred: false
    })
  }

  return {
    transferId: `xfer_${generateUUID()}`,
    contentId,
    contentHash: contentHash,
    totalSize,
    chunkSize,
    totalChunks,
    chunks,
    status: 'pending',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    completedChunks: 0,
    failedChunks: 0,
    retries: 0
  }
}

/**
 * Update chunk status in transfer plan
 */
export function updateChunkStatus(plan, chunkIndex, status, hash = null) {
  if (chunkIndex < 0 || chunkIndex >= plan.chunks.length) return false

  const chunk = plan.chunks[chunkIndex]
  const wasVerified = chunk.verified
  const wasTransferred = chunk.transferred

  if (status === 'verified') {
    chunk.verified = true
    chunk.transferred = true
  } else if (status === 'transferred') {
    chunk.transferred = true
  }
  if (hash) chunk.hash = hash

  if (!wasVerified && chunk.verified) plan.completedChunks++
  else if (!wasTransferred && chunk.transferred && !chunk.verified) plan.completedChunks++

  plan.updatedAt = new Date().toISOString()

  if (plan.completedChunks >= plan.totalChunks) {
    plan.status = 'completed'
  }

  return true
}

/**
 * Check if transfer plan is complete
 */
export function isTransferComplete(plan) {
  return plan.status === 'completed' || plan.completedChunks >= plan.totalChunks
}

/**
 * Get missing chunks from transfer plan
 */
export function getMissingChunks(plan) {
  return plan.chunks
    .map((chunk, index) => ({ ...chunk, index }))
    .filter(chunk => !chunk.verified)
}

/**
 * Serialize envelope for transport
 */
export function serializeEnvelope(envelope) {
  return JSON.stringify(envelope)
}

/**
 * Deserialize envelope from transport
 */
export function deserializeEnvelope(data) {
  try {
    return JSON.parse(data)
  } catch (e) {
    throw new Error('Invalid envelope format: ' + e.message)
  }
}

export default {
  PROTOCOL_VERSION,
  MAX_PAYLOAD_SIZE,
  DELIVERY_STATES,
  TRANSPORT_TYPES,
  CONTENT_TYPES,
  PRIORITY,
  generateUUID,
  generateContentId,
  generateMessageId,
  generateTransferId,
  createMessageEnvelope,
  createContentManifest,
  createAcknowledgement,
  verifyMessageIntegrity,
  compressData,
  decompressData,
  createTransferPlan,
  updateChunkStatus,
  isTransferComplete,
  getMissingChunks,
  serializeEnvelope,
  deserializeEnvelope
}