#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';

const root = process.cwd();
const p2pCryptoPath = path.join(root, 'android/plugins/bluetooth/src/main/java/com/pasihai/bluetooth/P2pCrypto.java');
const btJavaPath = path.join(root, 'android/plugins/bluetooth/src/main/java/com/pasihai/bluetooth/PasihaiBluetoothPlugin.java');
const btSwiftPath = path.join(root, 'ios/plugins/Bluetooth/src/PasihaiBluetoothPlugin.swift');
const secJavaPath = path.join(root, 'android/plugins/security/src/main/java/com/pasihai/security/PasihaiSecurityPlugin.java');

// 1. Static wire-protocol parity checks (Android Java <-> iOS Swift)
const p2pJava = fs.readFileSync(p2pCryptoPath, 'utf8');
const btJava = fs.readFileSync(btJavaPath, 'utf8');
const btSwift = fs.readFileSync(btSwiftPath, 'utf8');
const secJava = fs.readFileSync(secJavaPath, 'utf8');

for (const token of ['PASIHAI-BT-V1', 'pasihai-bt-session-v1|', 'PASIHAI-BT-MSG|']) {
  assert.ok(p2pJava.includes(token), `P2pCrypto.java missing ${token}`);
  assert.ok(btSwift.includes(token), `PasihaiBluetoothPlugin.swift missing ${token}`);
}
for (const msgType of ['handshake', 'handshake_response', 'handshake_confirm', 'message', 'ack']) {
  assert.ok(btJava.includes(`"${msgType}"`), `PasihaiBluetoothPlugin.java missing ${msgType}`);
  assert.ok(btSwift.includes(`"${msgType}"`), `PasihaiBluetoothPlugin.swift missing ${msgType}`);
}
for (const method of ['getDeviceIdentity', 'getTrustedDevices', 'setDeviceTrustLevel', 'removeTrustedDevice', 'blockDevice', 'unblockDevice']) {
  assert.ok(btJava.includes(`void ${method}(PluginCall`), `Java plugin missing @PluginMethod ${method}`);
  assert.ok(btSwift.includes(`func ${method}(_ call: CAPPluginCall)`), `Swift plugin missing @objc func ${method}`);
}
assert.ok(!btSwift.includes('try!'), 'Swift plugin must not contain force-try (try!)');
assert.ok(!btSwift.includes('sendHandshakeResponse('), 'Swift plugin must not reference undefined sendHandshakeResponse');
assert.ok(!btSwift.includes('peripheral?.writeValue('), 'Swift plugin must not reference undefined peripheral in sendChunks');
assert.ok(btSwift.includes('isManualDisconnect'), 'Swift plugin must guard auto-reconnect with isManualDisconnect');
assert.ok(btSwift.includes('matchesPinnedSigningKey'), 'Swift plugin must enforce TOFU signing key pinning');
assert.ok(btSwift.includes('call.keepAlive = true'), 'Swift plugin must keep handler calls alive');
assert.ok(secJava.includes('Build.VERSION.SDK_INT >= Build.VERSION_CODES.S'), 'PasihaiSecurityPlugin must guard PURPOSE_AGREE_KEY for API 31+');
assert.ok(secJava.includes('toUnsignedFixed32'), 'PasihaiSecurityPlugin must normalize EC coordinates to 32 unsigned bytes');
assert.ok(secJava.includes('AlgorithmParameters.getInstance("EC")'), 'PasihaiSecurityPlugin must use standard secp256r1 curve parameters');
assert.ok(secJava.includes('new JSONObject(jwk)'), 'PasihaiSecurityPlugin must parse JWK with JSONObject');
console.log('✓ Native protocol parity & security static checks passed (24 assertions)');

// 2. Find javac & java for bidirectional P2pCrypto <-> WebCrypto runtime test
function hasCmd(cmd) {
  try {
    execFileSync('which', [cmd], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

if (!hasCmd('javac') || !hasCmd('java')) {
  console.log('SKIP: javac/java not available; skipped JVM crypto interop execution');
  process.exit(0);
}

const javaBin = fs.existsSync('/usr/lib/jvm/java-21-openjdk-amd64/bin/java')
  ? '/usr/lib/jvm/java-21-openjdk-amd64/bin/java'
  : 'java';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pasihai-p2p-'));
try {
  const driverPath = path.join(tmpDir, 'InteropDriver.java');
  fs.writeFileSync(driverPath, `
import com.pasihai.bluetooth.P2pCrypto;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.interfaces.ECPublicKey;
import javax.crypto.SecretKey;

public class InteropDriver {
    public static void main(String[] args) throws Exception {
        String mode = args[0];
        if ("self".equals(mode)) {
            String[] bad = {
                "{\\"kty\\":\\"EC\\",\\"crv\\":\\"P-256\\",\\"x\\":\\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\\",\\"y\\":\\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\\"}",
                "{\\"kty\\":\\"EC\\",\\"crv\\":\\"P-256\\",\\"x\\":\\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAE\\",\\"y\\":\\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAE\\"}",
                "{\\"kty\\":\\"EC\\",\\"crv\\":\\"P-384\\",\\"x\\":\\"AAAA\\",\\"y\\":\\"AAAA\\"}"
            };
            for (String b : bad) {
                boolean threw = false;
                try { P2pCrypto.importPublicKeyJwk(b); } catch (Exception e) { threw = true; }
                if (!threw) throw new AssertionError("Accepted invalid JWK: " + b);
            }
            long now = System.currentTimeMillis();
            if (!P2pCrypto.isTimestampFresh(now, now) || P2pCrypto.isTimestampFresh(now - 360_000L, now)) {
                throw new AssertionError("Freshness check failed");
            }
            System.out.println("SELF_OK");
            return;
        }
        // mode == "verify-and-reply":
        // args: nodeEcdhJwk nodeSigJwk nodeCh msg nodeSigB64 nodeSealedB64
        KeyPair jEcdh = P2pCrypto.generateEcKeyPair();
        KeyPair jSig = P2pCrypto.generateEcKeyPair();
        ECPublicKey nEcdh = P2pCrypto.importPublicKeyJwk(args[1]);
        ECPublicKey nSig = P2pCrypto.importPublicKeyJwk(args[2]);
        String nCh = args[3];
        String msg = args[4];
        byte[] nSigBytes = P2pCrypto.base64UrlDecode(args[5]);
        if (!P2pCrypto.verifyP1363(nSig, msg.getBytes(StandardCharsets.UTF_8), nSigBytes)) {
            throw new AssertionError("Java failed to verify WebCrypto P1363 signature");
        }
        String jCh = P2pCrypto.randomChallenge();
        SecretKey k = P2pCrypto.deriveSessionKey(jEcdh.getPrivate(), nEcdh, nCh, jCh, "device_java", "device_node");
        String jEcdhJwk = P2pCrypto.exportPublicKeyJwk(jEcdh.getPublic());
        String jSigJwk = P2pCrypto.exportPublicKeyJwk(jSig.getPublic());
        byte[] replySig = P2pCrypto.signP1363(jSig.getPrivate(), msg.getBytes(StandardCharsets.UTF_8));
        byte[] aad = P2pCrypto.buildMessageAad("device_java", "device_node", "m1", 1);
        byte[] sealed = P2pCrypto.encryptAesGcm(k, "Salama PasiHai".getBytes(StandardCharsets.UTF_8), aad);
        // Also verify AES-GCM decrypt of Node-generated ciphertext under fixed key derived with args[6]
        if (args.length >= 8) {
            byte[] rawKey = P2pCrypto.base64UrlDecode(args[6]);
            SecretKey fixed = new javax.crypto.spec.SecretKeySpec(rawKey, "AES");
            byte[] nodePt = P2pCrypto.decryptAesGcm(fixed, P2pCrypto.base64UrlDecode(args[7]), aad);
            if (!"Jambo from Node".equals(new String(nodePt, StandardCharsets.UTF_8))) {
                throw new AssertionError("Node ciphertext plaintext mismatch");
            }
        }
        System.out.println("J_ECDH=" + jEcdhJwk);
        System.out.println("J_SIG=" + jSigJwk);
        System.out.println("J_CH=" + jCh);
        System.out.println("J_RSIG=" + P2pCrypto.base64UrlEncode(replySig));
        System.out.println("J_SEALED=" + P2pCrypto.base64UrlEncode(sealed));
        System.out.println("J_FP=" + P2pCrypto.fingerprint(jEcdhJwk, jSigJwk));
    }
}
`, 'utf8');

  const env = { ...process.env, LC_ALL: 'C.UTF-8' };
  execFileSync('javac', ['-encoding', 'UTF-8', '-cp', tmpDir, '-d', tmpDir, p2pCryptoPath, driverPath], { env });
  const selfOut = execFileSync(javaBin, ['-cp', tmpDir, 'InteropDriver', 'self'], { encoding: 'utf8', env }).trim();
  assert.equal(selfOut, 'SELF_OK');

  const subtle = webcrypto.subtle;
  const b64uDec = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4), 'base64');

  for (let i = 0; i < 3; i++) {
    const nEcdh = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const nSig = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const nCh = Buffer.from(webcrypto.getRandomValues(new Uint8Array(32))).toString('base64url');
    const msg = `PASIHAI-BT-V1|ROUND|${i}|${nCh}`;
    const nSigBytes = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, nSig.privateKey, Buffer.from(msg)));
    const fixedRaw = webcrypto.getRandomValues(new Uint8Array(32));
    const fixedKey = await subtle.importKey('raw', fixedRaw, 'AES-GCM', false, ['encrypt']);
    const iv = webcrypto.getRandomValues(new Uint8Array(12));
    const aad = Buffer.from('PASIHAI-BT-MSG|device_java|device_node|m1|1');
    const nodeCt = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, fixedKey, Buffer.from('Jambo from Node')));
    const nodeSealed = Buffer.concat([iv, nodeCt]).toString('base64url');

    const out = execFileSync(javaBin, [
      '-cp', tmpDir, 'InteropDriver', 'verify-and-reply',
      JSON.stringify(await subtle.exportKey('jwk', nEcdh.publicKey)),
      JSON.stringify(await subtle.exportKey('jwk', nSig.publicKey)),
      nCh,
      msg,
      Buffer.from(nSigBytes).toString('base64url'),
      Buffer.from(fixedRaw).toString('base64url'),
      nodeSealed
    ], { encoding: 'utf8', env });

    const kv = Object.fromEntries(out.trim().split('\n').map((l) => {
      const idx = l.indexOf('=');
      return [l.slice(0, idx), l.slice(idx + 1)];
    }));
    const jEcdh = await subtle.importKey('jwk', JSON.parse(kv.J_ECDH), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const jSig = await subtle.importKey('jwk', JSON.parse(kv.J_SIG), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    assert.equal(await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, jSig, b64uDec(kv.J_RSIG), Buffer.from(msg)), true);
    const bits = await subtle.deriveBits({ name: 'ECDH', public: jEcdh }, nEcdh.privateKey, 256);
    const salt = await subtle.digest('SHA-256', Buffer.from(`${nCh}:${kv.J_CH}`));
    const hkdf = await subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
    const aes = await subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt, info: Buffer.from('pasihai-bt-session-v1|device_java|device_node') },
      hkdf,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
    const jSealed = b64uDec(kv.J_SEALED);
    const pt = await subtle.decrypt({ name: 'AES-GCM', iv: jSealed.subarray(0, 12), additionalData: aad }, aes, jSealed.subarray(12));
    assert.equal(Buffer.from(pt).toString('utf8'), 'Salama PasiHai');
    const fp = Buffer.from(await subtle.digest('SHA-256', Buffer.from(`${kv.J_ECDH}|${kv.J_SIG}`))).toString('hex').toUpperCase().match(/.{1,8}/g).join('-');
    assert.equal(fp, kv.J_FP);
  }
  console.log('✓ Bidirectional JVM P2pCrypto <-> Node WebCrypto interop passed (3 rounds; not an Android/iOS BLE hardware test)');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
