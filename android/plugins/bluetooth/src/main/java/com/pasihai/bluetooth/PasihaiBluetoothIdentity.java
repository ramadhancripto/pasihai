package com.pasihai.bluetooth;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Log;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Set;
import java.util.UUID;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Android KeyStore-backed device identity & TOFU trust store for PasihaiBluetooth.
 * Compatible with Android API 23-35 (no PURPOSE_AGREE_KEY API 31 requirement, no extra Gradle deps):
 *   - ECDSA P-256 signing private key lives directly in AndroidKeyStore (non-extractable).
 *   - ECDH P-256 private key is generated via standard EC KeyPairGenerator and persisted
 *     as PKCS#8 wrapped with an AndroidKeyStore AES-256-GCM wrapping key.
 */
final class PasihaiBluetoothIdentity {

    private static final String TAG = "PasihaiBtIdentity";
    private static final String ANDROID_KEYSTORE = "AndroidKeyStore";
    private static final String ALIAS_SIGNING = "pasihai_bt_ecdsa_v1";
    private static final String ALIAS_WRAP = "pasihai_bt_wrap_v1";

    private static final String PREFS_NAME = "pasihai_bt_identity_v1";
    private static final String LEGACY_PREFS = "pasihai";
    private static final String KEY_DEVICE_ID = "device_id";
    private static final String KEY_ECDH_PRIV_WRAPPED = "ecdh_priv_wrapped";
    private static final String KEY_ECDH_PRIV_IV = "ecdh_priv_iv";
    private static final String KEY_ECDH_PUB_X509 = "ecdh_pub_x509";
    private static final String KEY_TRUSTED_JSON = "trusted_devices_json";
    private static final String KEY_BLOCKED_SET = "blocked_devices";

    private final SharedPreferences prefs;
    private final String deviceId;
    private final KeyStore keyStore;
    private final PublicKey signingPublicKey;
    private final PrivateKey ecdhPrivateKey;
    private final PublicKey ecdhPublicKey;
    private final String ecdhPublicKeyJwk;
    private final String signingPublicKeyJwk;
    private final String fingerprint;

    private PasihaiBluetoothIdentity(
        SharedPreferences prefs,
        String deviceId,
        KeyStore keyStore,
        PublicKey signingPublicKey,
        PrivateKey ecdhPrivateKey,
        PublicKey ecdhPublicKey
    ) throws GeneralSecurityException {
        this.prefs = prefs;
        this.deviceId = deviceId;
        this.keyStore = keyStore;
        this.signingPublicKey = signingPublicKey;
        this.ecdhPrivateKey = ecdhPrivateKey;
        this.ecdhPublicKey = ecdhPublicKey;
        this.ecdhPublicKeyJwk = P2pCrypto.exportPublicKeyJwk(ecdhPublicKey);
        this.signingPublicKeyJwk = P2pCrypto.exportPublicKeyJwk(signingPublicKey);
        this.fingerprint = P2pCrypto.fingerprint(this.ecdhPublicKeyJwk, this.signingPublicKeyJwk);
    }

    static synchronized PasihaiBluetoothIdentity loadOrCreate(Context context) {
        if (context == null) return null;
        try {
            Context appCtx = context.getApplicationContext() != null ? context.getApplicationContext() : context;
            SharedPreferences prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String deviceId = resolveDeviceId(appCtx, prefs);

            KeyStore ks = KeyStore.getInstance(ANDROID_KEYSTORE);
            ks.load(null);

            PublicKey signingPub = ensureSigningKey(ks);
            SecretKey wrapKey = ensureWrapKey(ks);
            KeyPair ecdhPair = ensureEcdhKeyPair(prefs, wrapKey);

            return new PasihaiBluetoothIdentity(
                prefs,
                deviceId,
                ks,
                signingPub,
                ecdhPair.getPrivate(),
                ecdhPair.getPublic()
            );
        } catch (Exception e) {
            Log.e(TAG, "Failed to initialize Bluetooth device identity", e);
            return null;
        }
    }

    private static String resolveDeviceId(Context ctx, SharedPreferences prefs) {
        String id = prefs.getString(KEY_DEVICE_ID, null);
        if (id != null && !id.isEmpty()) return id;
        SharedPreferences legacy = ctx.getSharedPreferences(LEGACY_PREFS, Context.MODE_PRIVATE);
        String legacyRaw = legacy.getString(KEY_DEVICE_ID, null);
        if (legacyRaw == null || legacyRaw.isEmpty()) {
            legacyRaw = UUID.randomUUID().toString();
            legacy.edit().putString(KEY_DEVICE_ID, legacyRaw).apply();
        }
        id = legacyRaw.startsWith("device_") ? legacyRaw : "device_" + legacyRaw;
        prefs.edit().putString(KEY_DEVICE_ID, id).apply();
        return id;
    }

    private static PublicKey ensureSigningKey(KeyStore ks) throws GeneralSecurityException {
        if (!ks.containsAlias(ALIAS_SIGNING)) {
            KeyPairGenerator kpg = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, ANDROID_KEYSTORE);
            KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                ALIAS_SIGNING,
                KeyProperties.PURPOSE_SIGN | KeyProperties.PURPOSE_VERIFY
            )
                .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
                .setDigests(KeyProperties.DIGEST_SHA256)
                .setUserAuthenticationRequired(false)
                .build();
            kpg.initialize(spec);
            return kpg.generateKeyPair().getPublic();
        }
        KeyStore.Entry entry = ks.getEntry(ALIAS_SIGNING, null);
        if (!(entry instanceof KeyStore.PrivateKeyEntry)) {
            ks.deleteEntry(ALIAS_SIGNING);
            return ensureSigningKey(ks);
        }
        return ((KeyStore.PrivateKeyEntry) entry).getCertificate().getPublicKey();
    }

    private static SecretKey ensureWrapKey(KeyStore ks) throws GeneralSecurityException {
        if (!ks.containsAlias(ALIAS_WRAP)) {
            KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE);
            KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                ALIAS_WRAP,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setUserAuthenticationRequired(false)
                .build();
            kg.init(spec);
            return kg.generateKey();
        }
        return (SecretKey) ks.getKey(ALIAS_WRAP, null);
    }

    private static KeyPair ensureEcdhKeyPair(SharedPreferences prefs, SecretKey wrapKey)
        throws GeneralSecurityException {
        String wrappedB64 = prefs.getString(KEY_ECDH_PRIV_WRAPPED, null);
        String ivB64 = prefs.getString(KEY_ECDH_PRIV_IV, null);
        String pubB64 = prefs.getString(KEY_ECDH_PUB_X509, null);
        KeyFactory kf = KeyFactory.getInstance("EC");

        if (wrappedB64 != null && ivB64 != null && pubB64 != null) {
            byte[] pkcs8 = null;
            try {
                byte[] iv = P2pCrypto.base64UrlDecode(ivB64);
                byte[] wrapped = P2pCrypto.base64UrlDecode(wrappedB64);
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE, wrapKey, new GCMParameterSpec(P2pCrypto.GCM_TAG_BITS, iv));
                pkcs8 = cipher.doFinal(wrapped);
                PrivateKey priv = kf.generatePrivate(new PKCS8EncodedKeySpec(pkcs8));
                PublicKey pub = kf.generatePublic(new X509EncodedKeySpec(P2pCrypto.base64UrlDecode(pubB64)));
                return new KeyPair(pub, priv);
            } catch (Exception e) {
                Log.w(TAG, "Stored wrapped ECDH key invalid; regenerating", e);
            } finally {
                if (pkcs8 != null) Arrays.fill(pkcs8, (byte) 0);
            }
        }

        KeyPair pair = P2pCrypto.generateEcKeyPair();
        byte[] pkcs8 = pair.getPrivate().getEncoded();
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, wrapKey);
            byte[] iv = cipher.getIV();
            byte[] wrapped = cipher.doFinal(pkcs8);
            prefs.edit()
                .putString(KEY_ECDH_PRIV_WRAPPED, P2pCrypto.base64UrlEncode(wrapped))
                .putString(KEY_ECDH_PRIV_IV, P2pCrypto.base64UrlEncode(iv))
                .putString(KEY_ECDH_PUB_X509, P2pCrypto.base64UrlEncode(pair.getPublic().getEncoded()))
                .apply();
        } finally {
            if (pkcs8 != null) Arrays.fill(pkcs8, (byte) 0);
        }
        return pair;
    }

    boolean isReady() {
        return deviceId != null && !deviceId.isEmpty()
            && ecdhPrivateKey != null && ecdhPublicKey != null && signingPublicKey != null
            && !ecdhPublicKeyJwk.isEmpty() && !signingPublicKeyJwk.isEmpty();
    }

    String getDeviceId() { return deviceId; }
    String getEcdhPublicKeyJwk() { return ecdhPublicKeyJwk; }
    String getSigningPublicKeyJwk() { return signingPublicKeyJwk; }
    String getFingerprint() { return fingerprint; }

    byte[] sign(String transcript) throws GeneralSecurityException {
        PrivateKey signingPriv = (PrivateKey) keyStore.getKey(ALIAS_SIGNING, null);
        if (signingPriv == null) throw new GeneralSecurityException("Signing key missing from KeyStore");
        return P2pCrypto.signP1363(signingPriv, transcript.getBytes(StandardCharsets.UTF_8));
    }

    SecretKey deriveSessionKey(
        PublicKey peerEcdhPublic,
        String initiatorChallenge,
        String responderChallenge,
        String peerDeviceId
    ) throws GeneralSecurityException {
        return P2pCrypto.deriveSessionKey(
            ecdhPrivateKey,
            peerEcdhPublic,
            initiatorChallenge,
            responderChallenge,
            deviceId,
            peerDeviceId
        );
    }

    /**
     * Enforces TOFU key pinning: returns false if peerDeviceId is already trusted with a
     * different signingPublicKey (potential impersonation / MITM). Caller must reject.
     */
    synchronized boolean matchesPinnedSigningKey(String peerDeviceId, String candidateSigningJwk) {
        if (peerDeviceId == null || candidateSigningJwk == null) return false;
        JSONObject trusted = loadTrustedMap();
        JSONObject existing = trusted.optJSONObject(peerDeviceId);
        if (existing == null) return true; // First contact
        String pinned = existing.optString("signingPublicKey", "");
        return !pinned.isEmpty() && P2pCrypto.constantTimeEquals(pinned, candidateSigningJwk);
    }

    synchronized int recordVerifiedPeer(
        String peerDeviceId,
        String name,
        String ecdhJwk,
        String signingJwk,
        int defaultTrustLevel
    ) {
        if (peerDeviceId == null || ecdhJwk == null || signingJwk == null) return 0;
        JSONObject map = loadTrustedMap();
        JSONObject existing = map.optJSONObject(peerDeviceId);
        long now = System.currentTimeMillis();
        int trustLevel = existing != null ? existing.optInt("trustLevel", defaultTrustLevel) : defaultTrustLevel;
        try {
            JSONObject entry = new JSONObject();
            entry.put("deviceId", peerDeviceId);
            entry.put("name", (name != null && !name.isEmpty()) ? name : "PasiHai Device");
            entry.put("publicKey", ecdhJwk);
            entry.put("signingPublicKey", signingJwk);
            entry.put("fingerprint", P2pCrypto.fingerprint(ecdhJwk, signingJwk));
            entry.put("trustLevel", trustLevel);
            entry.put("firstSeen", existing != null ? existing.optLong("firstSeen", now) : now);
            entry.put("lastSeen", now);
            map.put(peerDeviceId, entry);
            prefs.edit().putString(KEY_TRUSTED_JSON, map.toString()).apply();
        } catch (Exception e) {
            Log.e(TAG, "Failed to persist trusted peer", e);
        }
        return trustLevel;
    }

    synchronized void updateLastSeen(String peerDeviceId) {
        if (peerDeviceId == null) return;
        JSONObject map = loadTrustedMap();
        JSONObject entry = map.optJSONObject(peerDeviceId);
        if (entry == null) return;
        try {
            entry.put("lastSeen", System.currentTimeMillis());
            map.put(peerDeviceId, entry);
            prefs.edit().putString(KEY_TRUSTED_JSON, map.toString()).apply();
        } catch (Exception ignored) {}
    }

    synchronized boolean setTrustLevel(String peerDeviceId, int trustLevel) {
        if (peerDeviceId == null || trustLevel < 0 || trustLevel > 3) return false;
        JSONObject map = loadTrustedMap();
        JSONObject entry = map.optJSONObject(peerDeviceId);
        if (entry == null) return false;
        try {
            entry.put("trustLevel", trustLevel);
            map.put(peerDeviceId, entry);
            prefs.edit().putString(KEY_TRUSTED_JSON, map.toString()).apply();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    synchronized boolean removeTrustedDevice(String peerDeviceId) {
        if (peerDeviceId == null) return false;
        JSONObject map = loadTrustedMap();
        if (!map.has(peerDeviceId)) return false;
        map.remove(peerDeviceId);
        prefs.edit().putString(KEY_TRUSTED_JSON, map.toString()).apply();
        return true;
    }

    synchronized JSArray listTrustedDevices() {
        JSArray arr = new JSArray();
        JSONObject map = loadTrustedMap();
        Iterator<String> keys = map.keys();
        while (keys.hasNext()) {
            JSONObject entry = map.optJSONObject(keys.next());
            if (entry != null) {
                try {
                    arr.put(new JSObject(entry.toString()));
                } catch (Exception ignored) {}
            }
        }
        return arr;
    }

    synchronized void blockDevice(String peerDeviceId) {
        if (peerDeviceId == null || peerDeviceId.isEmpty()) return;
        Set<String> set = new HashSet<>(prefs.getStringSet(KEY_BLOCKED_SET, new HashSet<>()));
        set.add(peerDeviceId);
        prefs.edit().putStringSet(KEY_BLOCKED_SET, set).apply();
        removeTrustedDevice(peerDeviceId);
    }

    synchronized void unblockDevice(String peerDeviceId) {
        if (peerDeviceId == null || peerDeviceId.isEmpty()) return;
        Set<String> set = new HashSet<>(prefs.getStringSet(KEY_BLOCKED_SET, new HashSet<>()));
        set.remove(peerDeviceId);
        prefs.edit().putStringSet(KEY_BLOCKED_SET, set).apply();
    }

    synchronized boolean isBlocked(String peerDeviceId) {
        if (peerDeviceId == null || peerDeviceId.isEmpty()) return false;
        Set<String> set = prefs.getStringSet(KEY_BLOCKED_SET, null);
        return set != null && set.contains(peerDeviceId);
    }

    private JSONObject loadTrustedMap() {
        String raw = prefs.getString(KEY_TRUSTED_JSON, "{}");
        try {
            return raw != null ? new JSONObject(raw) : new JSONObject();
        } catch (Exception e) {
            return new JSONObject();
        }
    }
}
