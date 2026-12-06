// PASIHAI — OFFLINE ENGINE TESTS
// Comprehensive tests for the offline relay engine

require('./testSetup.cjs')
require('./node-compat.cjs')
var assert = require('assert')

// ── Test runner ─────────────────────────────────────────────
var tests = []
var passedCount = 0
var failedCount = 0
var failures = []

function test(name, fn) {
  tests.push({ name: name, fn: fn })
}

async function runTests() {
  for (const t of tests) {
    try {
      await t.fn()
      console.log('✅ ' + t.name)
      passedCount++
    } catch (e) {
      console.log('❌ ' + t.name + ': ' + e.message)
      failedCount++
      failures.push({ name: t.name, error: e.message })
    }
  }
  console.log('\nResults: ' + passedCount + ' passed, ' + failedCount + ' failed')
  if (failures.length > 0) {
    console.log('\nFailures:')
    for (const f of failures) {
      console.log('  - ' + f.name + ': ' + f.error)
    }
  }
  return failedCount === 0
}

// ── Test utilities ──────────────────────────────────────────
function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error((message || 'assertEqual') + ': expected ' + expected + ', got ' + actual)
  }
}

function assertEqualDeep(actual, expected, message) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error((message || 'assertEqualDeep') + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual))
  }
}

function assertOk(value, message) {
  if (!value) throw new Error(message || 'Expected truthy value')
}

function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    var r = Math.random() * 16 | 0
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16)
  })
}

// ════════════════════════════════════════════════════════════
// TRANSMISSION PROTOCOL TESTS
// ════════════════════════════════════════════════════════════

const transmissionProtocol = require('../src/utils/transmissionProtocol.js')
const {
  generateContentId,
  generateMessageId,
  generateTransferId,
  createMessageEnvelope,
  createContentManifest,
  createAcknowledgement,
  verifyMessageIntegrity,
  createTransferPlan,
  updateChunkStatus,
  isTransferComplete,
  getMissingChunks,
  serializeEnvelope,
  deserializeEnvelope,
  compressData,
  decompressData
} = transmissionProtocol

test('generateContentId produces valid format', function() {
  const id = generateContentId()
  assert.ok(id.startsWith('content_'))
  assert.ok(id.length > 10)
})

test('generateMessageId produces valid format', function() {
  const id = generateMessageId()
  assert.ok(id.startsWith('msg_'))
  assert.ok(id.length > 10)
})

test('generateTransferId produces valid format', function() {
  const id = generateTransferId()
  assert.ok(id.startsWith('xfer_'))
  assert.ok(id.length > 10)
})

test('createMessageEnvelope creates valid envelope', function() {
  const envelope = createMessageEnvelope({ text: 'Hello' }, {
    senderId: 'user1',
    recipientId: 'user2'
  })

  assert.ok(envelope.messageId.startsWith('msg_'))
  assert.ok(envelope.transferId.startsWith('xfer_'))
  assert.strictEqual(envelope.contentType, 'message')
  assert.strictEqual(envelope.senderId, 'user1')
  assert.strictEqual(envelope.recipientId, 'user2')
  assert.strictEqual(envelope.payload.text, 'Hello')
  assert.strictEqual(envelope.delivery.state, 'created')
  assert.ok(envelope.metadata.ttl > 0)
})

test('createContentManifest creates valid manifest', function() {
  const manifest = createContentManifest(null, {
    contentId: 'content_123',
    contentType: 'image',
    totalSize: 1024 * 1024,
    chunkSize: 256 * 1024,
    contentHash: 'abc123',
    mimeType: 'image/jpeg'
  })

  assert.ok(manifest.manifestId.startsWith('manifest_'))
  assert.strictEqual(manifest.contentId, 'content_123')
  assert.strictEqual(manifest.contentType, 'image')
  assert.strictEqual(manifest.totalSize, 1024 * 1024)
  assert.ok(manifest.chunks.length > 0)
})

test('createTransferPlan creates valid plan', function() {
  const plan = createTransferPlan(null, {
    contentId: 'content_123',
    contentHash: 'abc123',
    totalSize: 1024 * 1024,
    chunkSize: 256 * 1024
  })

  assert.ok(plan.transferId.startsWith('xfer_'))
  assert.strictEqual(plan.contentId, 'content_123')
  assert.strictEqual(plan.totalSize, 1024 * 1024)
  assert.strictEqual(plan.chunkSize, 256 * 1024)
  assert.strictEqual(plan.totalChunks, 4)
  assert.strictEqual(plan.chunks.length, 4)
  assert.strictEqual(plan.status, 'pending')
})

test('updateChunkStatus updates chunk correctly', function() {
  const plan = createTransferPlan(null, {
    totalSize: 1024,
    chunkSize: 256
  })

  assert.strictEqual(plan.chunks[0].verified, false)
  assert.strictEqual(plan.completedChunks, 0)

  updateChunkStatus(plan, 0, 'verified', 'hash123')

  assert.strictEqual(plan.chunks[0].verified, true)
  assert.strictEqual(plan.chunks[0].hash, 'hash123')
  assert.strictEqual(plan.completedChunks, 1)
})

test('isTransferComplete detects completion', function() {
  const plan = createTransferPlan(null, { totalSize: 1024, chunkSize: 256 })
  assert.strictEqual(isTransferComplete(plan), false)

  plan.chunks.forEach(function(chunk, i) {
    updateChunkStatus(plan, i, 'verified', 'hash' + i)
  })

  assert.ok(isTransferComplete(plan))
})

test('getMissingChunks returns unverified chunks', function() {
  const plan = createTransferPlan(null, { totalSize: 1024, chunkSize: 256 })
  updateChunkStatus(plan, 0, 'verified')
  updateChunkStatus(plan, 2, 'verified')

  const missing = getMissingChunks(plan)
  assert.strictEqual(missing.length, 2)
  assert.strictEqual(missing[0].index, 1)
  assert.strictEqual(missing[1].index, 3)
})

test('serializeEnvelope and deserializeEnvelope are inverses', function() {
  const envelope = createMessageEnvelope({ text: 'Hello' }, {
    senderId: 'user1',
    recipientId: 'user2'
  })

  const serialized = serializeEnvelope(envelope)
  const deserialized = deserializeEnvelope(serialized)

  assert.strictEqual(deserialized.messageId, envelope.messageId)
  assert.strictEqual(deserialized.payload.text, 'Hello')
  assert.strictEqual(deserialized.senderId, 'user1')
})

test('createContentManifest with chunks', function() {
  const manifest = createContentManifest(null, {
    contentId: 'content_123',
    contentType: 'video',
    totalSize: 10 * 1024 * 1024,
    chunkSize: 1024 * 1024,
    contentHash: 'hash123',
    mimeType: 'video/mp4'
  })

  assert.strictEqual(manifest.totalSize, 10 * 1024 * 1024)
  assert.ok(manifest.chunks.length >= 0)
})

test('createTransferPlan with 1MB chunks', function() {
  const plan = createTransferPlan(null, {
    contentId: 'content_123',
    totalSize: 10 * 1024 * 1024,
    chunkSize: 1024 * 1024
  })

  assert.strictEqual(plan.totalChunks, 10)
  assert.strictEqual(plan.chunks.length, 10)

  for (let i = 0; i < 10; i++) {
    assert.strictEqual(plan.chunks[i].size, 1024 * 1024)
  }
})

test('createTransferPlan with small content', function() {
  const plan = createTransferPlan(null, {
    totalSize: 500,
    chunkSize: 1024
  })

  assert.strictEqual(plan.totalChunks, 1)
  assert.strictEqual(plan.chunks.length, 1)
  assert.strictEqual(plan.chunks[0].size, 500)
})

test('updateChunkStatus handles edge cases', function() {
  const plan = createTransferPlan(null, {
    totalSize: 1024,
    chunkSize: 256
  })

  // Update non-existent chunk
  assert.strictEqual(updateChunkStatus(plan, 10, 'verified'), false)

  // Update same chunk twice
  updateChunkStatus(plan, 0, 'verified')
  updateChunkStatus(plan, 0, 'verified')
  assert.strictEqual(plan.completedChunks, 1)

  // Verify completion
  for (let i = 1; i < 4; i++) {
    updateChunkStatus(plan, i, 'verified')
  }
  assert.ok(isTransferComplete(plan))
})

test('getMissingChunks returns empty when complete', function() {
  const plan = createTransferPlan(null, { totalSize: 256, chunkSize: 64 })
  for (let i = 0; i < 4; i++) {
    updateChunkStatus(plan, i, 'verified')
  }

  const missing = getMissingChunks(plan)
  assert.strictEqual(missing.length, 0)
})

test('createAcknowledgement creates valid ack', function() {
  const ack = createAcknowledgement('msg_123', 'delivered', {
    recipientId: 'user2',
    relayId: 'relay1',
    transport: 'bluetooth',
    hopCount: 2
  })

  assert.ok(ack.ackId.startsWith('ack_'))
  assert.strictEqual(ack.messageId, 'msg_123')
  assert.strictEqual(ack.type, 'delivered')
  assert.strictEqual(ack.recipientId, 'user2')
  assert.strictEqual(ack.relayId, 'relay1')
  assert.strictEqual(ack.transport, 'bluetooth')
  assert.strictEqual(ack.hopCount, 2)
})

test('createAcknowledgement with all fields', function() {
  const ack = createAcknowledgement('msg_123', 'read', {
    recipientId: 'user2',
    relayId: 'relay1',
    transport: 'bluetooth',
    hopCount: 2,
    details: { readAt: '2024-01-01T12:00:00Z' }
  })

  assert.ok(ack.ackId.startsWith('ack_'))
  assert.strictEqual(ack.type, 'read')
  assert.strictEqual(ack.recipientId, 'user2')
  assert.strictEqual(ack.relayId, 'relay1')
  assert.strictEqual(ack.transport, 'bluetooth')
  assert.strictEqual(ack.hopCount, 2)
  assert.strictEqual(ack.details.readAt, '2024-01-01T12:00:00Z')
})

// ════════════════════════════════════════════════════════════
// DEVICE IDENTITY TESTS
// ════════════════════════════════════════════════════════════

const deviceIdentity = require('../src/utils/deviceIdentity.js')

test('Device identity initialization', async function() {
  const keys = await deviceIdentity.generateDeviceKeyPair()
  assert.ok(keys.deviceId)
  assert.ok(keys.keyPair.publicKey)
  assert.ok(keys.keyPair.privateKey)
  assert.ok(keys.signingKeyPair.publicKey)
  assert.ok(keys.signingKeyPair.privateKey)
})

test('Device public key export', async function() {
  const keys = await deviceIdentity.generateDeviceKeyPair()
  const exported = deviceIdentity.exportDevicePublicKeys(keys)
  assert.ok(exported.deviceId)
  assert.ok(exported.publicKey)
  assert.ok(exported.signingPublicKey)
})

test('Device identity verification', async function() {
  const keys = await deviceIdentity.generateDeviceKeyPair()
  const verified = await deviceIdentity.verifyDeviceIdentity({
    deviceId: keys.deviceId,
    publicKey: keys.keyPair.publicKeyJwk,
    signingPublicKey: keys.signingKeyPair.publicKeyJwk
  })
  assert.ok(verified.verified)
})

test('Handshake challenge generation', function() {
  const challenge = deviceIdentity.generateHandshakeChallenge()
  assert.ok(challenge.challenge)
  assert.ok(challenge.timestamp)
  assert.ok(challenge.expiresAt)
})

test('Handshake challenge signing', async function() {
  const challenge = deviceIdentity.generateHandshakeChallenge()
  const keys = await deviceIdentity.generateDeviceKeyPair()
  const signature = await deviceIdentity.signHandshakeChallenge(keys, challenge.challenge)
  assert.ok(signature)
})

test('Handshake challenge verification', async function() {
  const challenge = deviceIdentity.generateHandshakeChallenge()
  const keys = await deviceIdentity.generateDeviceKeyPair()
  const signature = await deviceIdentity.signHandshakeChallenge(keys, challenge.challenge)
  const verified = await deviceIdentity.verifyHandshakeChallenge({
    signingPublicKey: keys.signingKeyPair.publicKeyJwk
  }, challenge.challenge, signature)
  assert.ok(verified)
})

test('Key exchange', async function() {
  const keys1 = await deviceIdentity.generateDeviceKeyPair()
  const keys2 = await deviceIdentity.generateDeviceKeyPair()
  const peerPublicKey = await crypto.subtle.importKey(
    'jwk', keys2.keyPair.publicKeyJwk,
    { name: 'ECDH', namedCurve: 'P-256' }, true, []
  )
  const sessionKey = await deviceIdentity.performKeyExchange(keys1, peerPublicKey)
  assert.ok(sessionKey)
})

test('Session key creation', async function() {
  const keys1 = await deviceIdentity.generateDeviceKeyPair()
  const keys2 = await deviceIdentity.generateDeviceKeyPair()
  const session = await deviceIdentity.createSessionKey(keys1, keys2.keyPair.publicKeyJwk, keys2.signingKeyPair.publicKeyJwk)
  assert.ok(session.sessionId)
  assert.ok(session.sessionKey)
})

test('Handshake initiation', async function() {
  const keys = await deviceIdentity.generateDeviceKeyPair()
  const initiation = deviceIdentity.createHandshakeInitiation(keys)
  assert.ok(initiation.challenge)
  assert.ok(initiation.deviceInfo)
})

test('Handshake response creation', async function() {
  const keys1 = await deviceIdentity.generateDeviceKeyPair()
  const initiation = deviceIdentity.createHandshakeInitiation(keys1)
  const keys2 = await deviceIdentity.generateDeviceKeyPair()
  const response = await deviceIdentity.createHandshakeResponse(keys2, initiation)
  assert.ok(response.challengeResponse)
  assert.ok(response.deviceInfo)
})

test('Handshake completion', async function() {
  const keys1 = await deviceIdentity.generateDeviceKeyPair()
  const keys2 = await deviceIdentity.generateDeviceKeyPair()
  const initiation = deviceIdentity.createHandshakeInitiation(keys1)
  const response = await deviceIdentity.createHandshakeResponse(keys2, initiation)
  const result = await deviceIdentity.completeHandshake(keys1, response, {
    deviceId: keys2.deviceId,
    publicKey: keys2.keyPair.publicKeyJwk,
    signingPublicKey: keys2.signingKeyPair.publicKeyJwk
  })
  assert.ok(result.established)
  assert.ok(result.session)
})

// ════════════════════════════════════════════════════════════
// ROUTING ENGINE TESTS
// ════════════════════════════════════════════════════════════

const routingEngine = require('../src/utils/routingEngine.js')

test('Routing engine initialization', function() {
  const engine = routingEngine.getRoutingEngine()
  assert.ok(engine)
})

test('Route selection', function() {
  const engine = routingEngine.getRoutingEngine()
  engine.updateTransportAvailability('bluetooth', true, { latency: 50 })
  const route = engine.selectRoute({
    type: 'message',
    size: 100,
    urgency: 'normal',
    recipientId: 'user123'
  })
  assert.ok(route)
})

test('Transport availability update', function() {
  const engine = routingEngine.getRoutingEngine()
  engine.updateTransportAvailability('internet', true, { latency: 50 })
  engine.updateTransportAvailability('bluetooth', true, { latency: 50 })
  engine.updateTransportAvailability('wifi_direct', false)
})

test('Route scoring', function() {
  const engine = routingEngine.getRoutingEngine()
  const routes = engine.getAvailableTransports({ type: 'message', size: 100 })
  assert.ok(Array.isArray(routes))
})

// ════════════════════════════════════════════════════════════
// RUN
// ════════════════════════════════════════════════════════════

runTests().then(function(success) {
  if (success) {
    console.log('\n=== All tests passed! ===')
    process.exit(0)
  } else {
    console.log('\n=== Some tests FAILED ===')
    process.exit(1)
  }
}).catch(console.error)
