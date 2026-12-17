// PASIHAI — INTEGRATION TESTS
// End-to-end tests for the offline relay engine

require('./testSetup.cjs')
const assert = require('assert')

// ── Test Utilities ──────────────────────────────────────────
function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message || 'assertEqual'}: expected ${expected}, got ${actual}`);
  }
}

function assertEqualDeep(actual, expected, message) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${message || 'assertEqualDeep'}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function assertOk(value, message) {
  if (!value) throw new Error(message || 'Expected truthy value');
}

// ── Test Runner ─────────────────────────────────────────────
async function runTests() {
  let passed = 0;
  let failed = 0;
  const failures = [];

  async function test(name, fn) {
    try {
      await fn();
      console.log(`✅ ${name}`);
      passed++;
    } catch (e) {
      console.log(`❌ ${name}: ${e.message}`);
      failed++;
      failures.push({ name, error: e.message });
    }
  }

  console.log('=== PASIHAI Integration Tests ===\n');

  // Transmission Protocol Tests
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
    deserializeEnvelope
  } = require('../src/utils/transmissionProtocol.js');

  await test('generateContentId produces valid format', () => {
    const id = generateContentId();
    assert.ok(id.startsWith('content_'));
    assert.ok(id.length > 10);
  });

  await test('generateMessageId produces valid format', () => {
    const id = generateMessageId();
    assert.ok(id.startsWith('msg_'));
    assert.ok(id.length > 10);
  });

  await test('generateTransferId produces valid format', () => {
    const id = generateTransferId();
    assert.ok(id.startsWith('xfer_'));
    assert.ok(id.length > 10);
  });

  await test('createMessageEnvelope creates valid envelope', () => {
    const envelope = createMessageEnvelope({ text: 'Hello' }, {
      senderId: 'user1',
      recipientId: 'user2'
    });
    assert.ok(envelope.messageId.startsWith('msg_'));
    assert.ok(envelope.transferId.startsWith('xfer_'));
    assert.strictEqual(envelope.contentType, 'message');
    assert.strictEqual(envelope.senderId, 'user1');
    assert.strictEqual(envelope.recipientId, 'user2');
    assert.strictEqual(envelope.payload.text, 'Hello');
    assert.strictEqual(envelope.delivery.state, 'created');
    assert.ok(envelope.metadata.ttl > 0);
  });

  await test('createContentManifest creates valid manifest', () => {
    const manifest = createContentManifest(null, {
      contentId: 'content_123',
      contentType: 'image',
      totalSize: 1024 * 1024,
      chunkSize: 256 * 1024,
      contentHash: 'abc123',
      mimeType: 'image/jpeg'
    });
    assert.ok(manifest.manifestId.startsWith('manifest_'));
    assert.strictEqual(manifest.contentId, 'content_123');
    assert.strictEqual(manifest.contentType, 'image');
    assert.strictEqual(manifest.totalSize, 1024 * 1024);
    assert.ok(manifest.chunks.length > 0);
  });

  await test('createTransferPlan creates valid plan', () => {
    const plan = createTransferPlan(null, {
      contentId: 'content_123',
      contentHash: 'abc123',
      totalSize: 1024 * 1024,
      chunkSize: 256 * 1024
    });
    assert.ok(plan.transferId.startsWith('xfer_'));
    assert.strictEqual(plan.contentId, 'content_123');
    assert.strictEqual(plan.totalSize, 1024 * 1024);
    assert.strictEqual(plan.chunkSize, 256 * 1024);
    assert.strictEqual(plan.totalChunks, 4);
    assert.strictEqual(plan.chunks.length, 4);
    assert.strictEqual(plan.status, 'pending');
  });

  await test('updateChunkStatus updates chunk correctly', () => {
    const plan = createTransferPlan(null, {
      totalSize: 512,
      chunkSize: 256
    });
    assert.strictEqual(plan.chunks[0].verified, false);
    assert.strictEqual(plan.completedChunks, 0);
    updateChunkStatus(plan, 0, 'verified', 'hash123');
    assert.strictEqual(plan.chunks[0].verified, true);
    assert.strictEqual(plan.chunks[0].hash, 'hash123');
    assert.strictEqual(plan.completedChunks, 1);
  });

  await test('isTransferComplete detects completion', () => {
    const plan = createTransferPlan(null, { totalSize: 1024, chunkSize: 256 });
    assert.strictEqual(isTransferComplete(plan), false);
    plan.chunks.forEach((_, i) => updateChunkStatus(plan, i, 'verified'));
    assert.ok(isTransferComplete(plan));
  });

  await test('getMissingChunks returns unverified chunks', () => {
    const plan = createTransferPlan(null, { totalSize: 1024, chunkSize: 256 });
    updateChunkStatus(plan, 0, 'verified');
    updateChunkStatus(plan, 2, 'verified');
    const missing = getMissingChunks(plan);
    assert.strictEqual(missing.length, 2);
    assert.strictEqual(missing[0].index, 1);
    assert.strictEqual(missing[1].index, 3);
  });

  await test('serializeEnvelope and deserializeEnvelope are inverses', () => {
    const envelope = createMessageEnvelope({ text: 'Hello' }, {
      senderId: 'user1',
      recipientId: 'user2'
    });
    const serialized = serializeEnvelope(envelope);
    const deserialized = deserializeEnvelope(serialized);
    assert.strictEqual(deserialized.messageId, envelope.messageId);
    assert.strictEqual(deserialized.payload.text, 'Hello');
    assert.strictEqual(deserialized.senderId, 'user1');
  });

  await test('createAcknowledgement creates valid ack', () => {
    const ack = createAcknowledgement('msg_123', 'delivered', {
      recipientId: 'user2',
      relayId: 'relay1',
      transport: 'bluetooth',
      hopCount: 2
    });
    assert.ok(ack.ackId.startsWith('ack_'));
    assert.strictEqual(ack.messageId, 'msg_123');
    assert.strictEqual(ack.type, 'delivered');
    assert.strictEqual(ack.recipientId, 'user2');
    assert.strictEqual(ack.relayId, 'relay1');
    assert.strictEqual(ack.transport, 'bluetooth');
    assert.strictEqual(ack.hopCount, 2);
  });

  // Device Identity Tests
  const {
    initializeDeviceIdentity,
    generateDeviceKeyPair,
    storeDeviceKeys,
    loadDeviceKeys,
    exportDevicePublicKeys,
    verifyDeviceIdentity,
    addTrustedDevice,
    getTrustedDevices,
    blockDevice,
    isDeviceBlocked,
    isDeviceTrusted,
    getTrustLevel,
    setTrustLevel,
    updateDeviceLastSeen,
    removeTrustedDevice,
    generateHandshakeChallenge,
    signHandshakeChallenge,
    verifyHandshakeChallenge,
    performKeyExchange,
    createSessionKey,
    createHandshakeInitiation,
    createHandshakeResponse,
    completeHandshake
  } = require('../src/utils/deviceIdentity.js');

  await test('Device identity initialization', async () => {
    const keys = await generateDeviceKeyPair();
    assert.ok(keys.deviceId);
    assert.ok(keys.keyPair.publicKey);
    assert.ok(keys.keyPair.privateKey);
    assert.ok(keys.signingKeyPair.publicKey);
    assert.ok(keys.signingKeyPair.privateKey);
  });

  await test('Device key storage and retrieval', async () => {
    const keys = await generateDeviceKeyPair();
    const stored = await storeDeviceKeys(keys);
    assert.strictEqual(stored, true);
    const loaded = await loadDeviceKeys(keys.deviceId);
    assert.ok(loaded, 'loaded device keys should not be null');
    assert.strictEqual(loaded.deviceId, keys.deviceId);
    assert.ok(loaded.keyPair?.privateKey, 'loaded ECDH private key missing');
    assert.ok(loaded.signingKeyPair?.privateKey, 'loaded ECDSA private key missing');
    // Confirm reloaded keys can actually sign and verify a challenge
    const ch = generateHandshakeChallenge();
    const sig = await signHandshakeChallenge(loaded, ch.challenge);
    const verified = await verifyHandshakeChallenge(
      { signingPublicKey: loaded.signingKeyPair.publicKeyJwk },
      ch.challenge,
      sig
    );
    assert.strictEqual(verified, true, 'reloaded signing key failed verification');
    // Confirm challenge TTL is 5 minutes (not 5 hours)
    const ttlMs = Date.parse(ch.expiresAt) - Date.parse(ch.timestamp);
    assert.ok(ttlMs > 0 && ttlMs <= 5 * 60 * 1000 + 1000, `challenge TTL should be ~5 minutes, got ${ttlMs}`);
  });

  await test('Device public key export', async () => {
    const keys = await generateDeviceKeyPair();
    const exported = exportDevicePublicKeys(keys);
    assert.ok(exported.deviceId);
    assert.ok(exported.publicKey);
    assert.ok(exported.signingPublicKey);
  });

  await test('Device identity verification', async () => {
    const keys = await generateDeviceKeyPair();
    const verified = await verifyDeviceIdentity({
      deviceId: keys.deviceId,
      publicKey: keys.keyPair.publicKeyJwk,
      signingPublicKey: keys.signingKeyPair.publicKeyJwk
    });
    assert.ok(verified.verified);
  });

  await test('Handshake challenge generation', () => {
    const challenge = generateHandshakeChallenge();
    assert.ok(challenge.challenge);
    assert.ok(challenge.timestamp);
    assert.ok(challenge.expiresAt);
  });

  await test('Handshake challenge signing', async () => {
    const challenge = generateHandshakeChallenge();
    const keys = await generateDeviceKeyPair();
    const signature = await signHandshakeChallenge(keys, challenge.challenge);
    assert.ok(signature);
  });

  await test('Handshake challenge verification', async () => {
    const challenge = generateHandshakeChallenge();
    const keys = await generateDeviceKeyPair();
    const signature = await signHandshakeChallenge(keys, challenge.challenge);
    const verified = await verifyHandshakeChallenge({
      signingPublicKey: keys.signingKeyPair.publicKeyJwk
    }, challenge.challenge, signature);
    assert.ok(verified);
  });

  await test('Key exchange', async () => {
    const keys1 = await generateDeviceKeyPair();
    const keys2 = await generateDeviceKeyPair();
    const peerPublicKey = await crypto.subtle.importKey(
      'jwk', keys2.keyPair.publicKeyJwk,
      { name: 'ECDH', namedCurve: 'P-256' }, true, []
    );
    const sessionKey = await performKeyExchange(keys1, peerPublicKey);
    assert.ok(sessionKey);
  });

  await test('Session key creation', async () => {
    const keys1 = await generateDeviceKeyPair();
    const keys2 = await generateDeviceKeyPair();
    const session = await createSessionKey(keys1, keys2.keyPair.publicKeyJwk, keys2.signingKeyPair.publicKeyJwk);
    assert.ok(session.sessionId);
    assert.ok(session.sessionKey);
  });

  await test('Handshake initiation', async () => {
    const keys = await generateDeviceKeyPair();
    const initiation = createHandshakeInitiation(keys);
    assert.ok(initiation.challenge);
    assert.ok(initiation.deviceInfo);
  });

  await test('Handshake response creation', async () => {
    const keys1 = await generateDeviceKeyPair();
    const initiation = createHandshakeInitiation(keys1);
    const keys2 = await generateDeviceKeyPair();
    const response = await createHandshakeResponse(keys2, initiation);
    assert.ok(response.challengeResponse);
    assert.ok(response.deviceInfo);
  });

  await test('Handshake completion', async () => {
    const keys1 = await generateDeviceKeyPair();
    const keys2 = await generateDeviceKeyPair();
    const initiation = createHandshakeInitiation(keys1);
    const response = await createHandshakeResponse(keys2, initiation);
    const result = await completeHandshake(keys1, response, {
      publicKey: keys2.keyPair.publicKeyJwk,
      signingPublicKey: keys2.signingKeyPair.publicKeyJwk,
      deviceId: keys2.deviceId
    });
    assert.ok(result.established);
    assert.ok(result.session);
  });

  // Routing Engine Tests
  const { getRoutingEngine } = require('../src/utils/routingEngine.js');

  await test('Routing engine initialization', async () => {
    const engine = await getRoutingEngine();
    assert.ok(engine);
  });

  await test('Route selection', async () => {
    const engine = getRoutingEngine();
    // Register bluetooth transport (mock)
    engine.registerTransport('bluetooth', {
      type: 'bluetooth',
      send: async () => ({ success: true }),
      isAvailable: () => true,
      getAvailability: () => ({ available: true, latency: 50 }),
      maxPayload: 512,
      supportedTypes: ['message'],
      priority: 10,
      costPerByte: 0,
      latency: 100,
      reliability: 0.8
    });
    engine.updateTransportAvailability('bluetooth', true, { latency: 50 });
    const route = engine.selectRoute({
      type: 'message',
      size: 100,
      urgency: 'normal',
      recipientId: 'user123'
    });
    assert.ok(route.route);
  });

  await test('Transport availability update', () => {
    const engine = getRoutingEngine();
    engine.updateTransportAvailability('internet', true, { latency: 50 });
    engine.updateTransportAvailability('bluetooth', true, { latency: 50 });
    engine.updateTransportAvailability('wifi_direct', false);
  });

  await test('Route scoring', () => {
    const engine = getRoutingEngine();
    const routes = engine.getAvailableTransports({ type: 'message', size: 100 });
    assert.ok(Array.isArray(routes));
  });

  console.log(`\nResults: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    console.error('\nFailed tests:');
    for (const f of failures) {
      console.error(`  - ${f.name}: ${f.error}`);
    }
    process.exit(1);
  }
  console.log('\n=== All tests passed! ===');
  console.log('\n✅ All tests passed successfully!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
