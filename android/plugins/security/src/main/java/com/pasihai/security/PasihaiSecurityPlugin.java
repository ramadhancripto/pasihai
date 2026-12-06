package com.pasihai.security;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.Key;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.KeyStoreException;
import java.security.NoSuchAlgorithmException;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.Security;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPublicKeySpec;
import java.security.spec.InvalidKeySpecException;
import java.security.spec.KeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;

import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.KeyGenerator;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.Key;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPublicKeySpec;
import java.security.spec.InvalidKeySpecException;
import java.security.spec.KeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;

import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.KeyGenerator;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

import android.util.Base64;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.Key;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPublicKeySpec;
import java.security.spec.InvalidKeySpecException;
import java.security.spec.KeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;

import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.KeyGenerator;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.Key;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPublicKeySpec;
import java.security.spec.InvalidKeySpecException;
import java.security.spec.KeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;

import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.KeyGenerator;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.Key;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPublicKeySpec;
import java.security.spec.InvalidKeySpecException;
import java.security.spec.KeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;

import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.KeyGenerator;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

@CapacitorPlugin(name = "PasihaiSecurity")
public class PasihaiSecurityPlugin extends Plugin {

    private static final String TAG = "PasihaiSecurity";
    private static final String KEYSTORE_PROVIDER = "AndroidKeyStore";
    private static final String KEY_ALIAS_PREFIX = "pasihai_";
    private static final String PREFS_NAME = "pasihai_secure_prefs";
    private static final String MASTER_KEY_ALIAS = "pasihai_master_key";

    private static final String EC_KEY_ALGORITHM = "EC";
    private static final String EC_CURVE = "P-256";
    private static final String AES_KEY_ALGORITHM = "AES";
    private static final String AES_GCM_TRANSFORMATION = "AES/GCM/NoPadding";
    private static final String HKDF_ALGORITHM = "HmacSHA256";
    private static final String ECDH_ALGORITHM = "ECDH";

    private static final int AES_KEY_SIZE = 256;
    private static final int GCM_IV_LENGTH = 12;
    private static final int GCM_TAG_LENGTH = 16;
    private static final int HKDF_SALT_LENGTH = 32;
    private static final int HKDF_OUTPUT_LENGTH = 32;

    private static final String EC_KEY_ALGORITHM_NAME = "EC";
    private static final String EC_CURVE_NAME = "P-256";
    private static final String AES_KEY_ALGORITHM = "AES";
    private static final String AES_GCM_TRANSFORMATION = "AES/GCM/NoPadding";
    private static final String HKDF_ALGORITHM = "HmacSHA256";
    private static final String ECDH_ALGORITHM = "ECDH";

    private SharedPreferences securePrefs;
    private KeyStore keyStore;
    private MasterKey masterKey;

    @Override
    protected void handleOnStart() {
        super.handleOnStart();
        initializeSecurity();
    }

    private void initializeSecurity() {
        try {
            // Create or load master key for EncryptedSharedPreferences
            KeyGenParameterSpec masterKeySpec = new KeyGenParameterSpec.Builder(
                    MASTER_KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    .build();

            masterKey = new MasterKey.Builder(getContext())
                    .setKeyGenParameterSpec(masterKeySpec)
                    .build();

            securePrefs = EncryptedSharedPreferences.create(
                    PREFS_NAME,
                    masterKey,
                    getContext(),
                    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            );

            // Initialize KeyStore
            keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER);
            keyStore.load(null);

            Log.d(TAG, "Security initialized successfully");
        } catch (Exception e) {
            Log.e(TAG, "Failed to initialize security", e);
        }
    }

    @PluginMethod
    public void storeKeys(PluginCall call) {
        try {
            String deviceId = call.getString("deviceId");
            String keyPairPublicJwk = call.getString("keyPairPublicJwk");
            String keyPairPrivateJwk = call.getString("keyPairPrivateJwk");
            String signingKeyPairPublicJwk = call.getString("signingKeyPairPublicJwk");
            String signingKeyPairPrivateJwk = call.getString("signingKeyPairPrivateJwk");
            String createdAt = call.getString("createdAt");
            int version = call.getInt("version", 1);

            if (deviceId == null || keyPairPublicJwk == null || keyPairPrivateJwk == null ||
                signingKeyPairPublicJwk == null || signingKeyPairPrivateJwk == null) {
                call.reject("Missing required key fields");
                return;
            }

            // Store keys in KeyStore
            storeECPrivateKey(KEY_ALIAS_PREFIX + deviceId + "_ecdh_private", keyPairPrivateJwk);
            storeECPrivateKey(KEY_ALIAS_PREFIX + deviceId + "_ecdsa_private", signingKeyPairPrivateJwk);

            // Store public keys and metadata in encrypted prefs
            securePrefs.edit()
                    .putString("deviceId", deviceId)
                    .putString("keyPairPublicJwk", keyPairPublicJwk)
                    .putString("keyPairPrivateJwk", keyPairPrivateJwk) // Will be encrypted
                    .putString("signingKeyPairPublicJwk", signingKeyPairPublicJwk)
                    .putString("signingKeyPairPrivateJwk", signingKeyPairPrivateJwk)
                    .putString("createdAt", createdAt != null ? createdAt : String.valueOf(System.currentTimeMillis()))
                    .putInt("version", version)
                    .apply();

            call.resolve(new JSObject().put("success", true));
        } catch (Exception e) {
            Log.e(TAG, "Failed to store keys", e);
            call.reject("Failed to store keys: " + e.getMessage());
        }
    }

    @PluginMethod
    public void loadKeys(PluginCall call) {
        try {
            String deviceId = call.getString("deviceId");

            if (deviceId == null) {
                // Try to get from prefs
                deviceId = securePrefs.getString("deviceId", null);
            }

            if (deviceId == null) {
                call.resolve(new JSObject().put("keys", new JSObject()));
                return;
            }

            String keyPairPublicJwk = securePrefs.getString("keyPairPublicJwk", null);
            String keyPairPrivateJwk = securePrefs.getString("keyPairPrivateJwk", null);
            String signingKeyPairPublicJwk = securePrefs.getString("signingKeyPairPublicJwk", null);
            String signingKeyPairPrivateJwk = securePrefs.getString("signingKeyPairPrivateJwk", null);
            String createdAt = securePrefs.getString("createdAt", null);
            int version = securePrefs.getInt("version", 1);

            if (keyPairPublicJwk == null) {
                call.resolve(new JSObject().put("keys", new JSObject()));
                return;
            }

            JSObject keys = new JSObject();
            keys.put("deviceId", deviceId);
            keys.put("keyPairPublicJwk", keyPairPublicJwk);
            keys.put("keyPairPrivateJwk", keyPairPrivateJwk);
            keys.put("signingKeyPairPublicJwk", signingKeyPairPublicJwk);
            keys.put("signingKeyPairPrivateJwk", signingKeyPairPrivateJwk);
            keys.put("createdAt", createdAt);
            keys.put("version", version);

            call.resolve(new JSObject().put("keys", keys));
        } catch (Exception e) {
            Log.e(TAG, "Failed to load keys", e);
            call.reject("Failed to load keys: " + e.getMessage());
        }
    }

    @PluginMethod
    public void generateKeyPair(PluginCall call) {
        try {
            String deviceId = call.getString("deviceId", "device_" + System.currentTimeMillis());

            // Generate ECDH key pair for key exchange
            KeyPairGenerator ecdhGenerator = KeyPairGenerator.getInstance("EC", "AndroidKeyStore");
            KeyGenParameterSpec ecdhSpec = new KeyGenParameterSpec.Builder(
                    KEY_ALIAS_PREFIX + deviceId + "_ecdh_private",
                    KeyProperties.PURPOSE_DERIVE_KEY | KeyProperties.PURPOSE_DECRYPT)
                    .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
                    .setDigests(KeyProperties.DIGEST_SHA256, KeyProperties.DIGEST_SHA384, KeyProperties.DIGEST_SHA512)
                    .setUserAuthenticationRequired(false)
                    .build();
            ecdhGenerator.initialize(ecdhSpec);
            KeyPair ecdhPair = ecdhGenerator.generateKeyPair();

            // Generate ECDSA key pair for signing
            KeyPairGenerator ecdsaGenerator = KeyPairGenerator.getInstance("EC", "AndroidKeyStore");
            KeyGenParameterSpec ecdsaSpec = new KeyGenParameterSpec.Builder(
                    KEY_ALIAS_PREFIX + deviceId + "_ecdsa_private",
                    KeyProperties.PURPOSE_SIGN | KeyProperties.PURPOSE_VERIFY)
                    .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
                    .setDigests(KeyProperties.DIGEST_SHA256, KeyProperties.DIGEST_SHA384, KeyProperties.DIGEST_SHA512)
                    .setUserAuthenticationRequired(false)
                    .build();
            ecdsaGenerator.initialize(ecdsaSpec);
            KeyPair ecdsaPair = ecdsaGenerator.generateKeyPair();

            // Export public keys as JWK
            String ecdhPublicJwk = exportPublicKeyAsJwk(ecdhPair.getPublic());
            String ecdsaPublicJwk = exportPublicKeyAsJwk(ecdsaPair.getPublic());

            JSObject result = new JSObject();
            result.put("deviceId", deviceId);
            result.put("keyPairPublicJwk", ecdhPublicJwk);
            result.put("signingKeyPairPublicJwk", ecdsaPublicJwk);
            result.put("createdAt", String.valueOf(System.currentTimeMillis()));
            result.put("version", 1);

            call.resolve(result);
        } catch (Exception e) {
            Log.e(TAG, "Failed to generate key pair", e);
            call.reject("Failed to generate key pair: " + e.getMessage());
        }
    }

    @PluginMethod
    public void deriveSharedSecret(PluginCall call) {
        try {
            String alias = call.getString("alias");
            String peerPublicKeyJwk = call.getString("peerPublicKeyJwk");

            if (alias == null || peerPublicKeyJwk == null) {
                call.reject("Missing alias or peer public key");
                return;
            }

            // Import peer's public key
            PublicKey peerPublicKey = importPublicKeyFromJwk(peerPublicKeyJwk);

            // Get our private key from KeyStore
            KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
            keyStore.load(null);
            PrivateKey privateKey = (PrivateKey) keyStore.getKey(alias, null);

            if (privateKey == null) {
                call.reject("Private key not found for alias: " + alias);
                return;
            }

            // Perform ECDH using KeyAgreement
            KeyAgreement keyAgreement = KeyAgreement.getInstance("ECDH");
            keyAgreement.init(privateKey);
            keyAgreement.doPhase(peerPublicKey, true);

            // Derive shared secret
            byte[] sharedSecret = keyAgreement.generateSecret();

            // Derive AES key using HKDF
            SecretKey aesKey = deriveKeyFromSharedSecret(sharedSecret, "pasihai-session");

            // Store derived key for later use
            String sessionAlias = KEY_ALIAS_PREFIX + alias + "_session";
            storeSessionKey(sessionAlias, aesKey);

            JSObject result = new JSObject();
            result.put("success", true);
            result.put("sessionAlias", sessionAlias);
            call.resolve(result);
        } catch (Exception e) {
            Log.e(TAG, "Failed to derive shared secret", e);
            call.reject("Failed to derive shared secret: " + e.getMessage());
        }
    }

    @PluginMethod
    public void sign(PluginCall call) {
        try {
            String alias = call.getString("alias");
            String dataBase64 = call.getString("data");

            if (alias == null || dataBase64 == null) {
                call.reject("Missing alias or data");
                return;
            }

            byte[] data = Base64.decode(dataBase64, Base64.DEFAULT);

            KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
            keyStore.load(null);
            PrivateKey privateKey = (PrivateKey) keyStore.getKey(alias, null);

            if (privateKey == null) {
                call.reject("Private key not found for alias: " + alias);
                return;
            }

            java.security.Signature signature = java.security.Signature.getInstance("SHA256withECDSA");
            signature.initSign(privateKey);
            signature.update(data);
            byte[] sigBytes = signature.sign();

            String sigBase64 = Base64.encodeToString(sigBytes, Base64.DEFAULT);
            call.resolve(new JSObject().put("signature", sigBase64));
        } catch (Exception e) {
            Log.e(TAG, "Failed to sign", e);
            call.reject("Failed to sign: " + e.getMessage());
        }
    }

    @PluginMethod
    public void verify(PluginCall call) {
        try {
            String publicKeyJwk = call.getString("publicKeyJwk");
            String dataBase64 = call.getString("data");
            String signatureBase64 = call.getString("signature");

            if (publicKeyJwk == null || dataBase64 == null || signatureBase64 == null) {
                call.reject("Missing required parameters");
                return;
            }

            PublicKey publicKey = importPublicKeyFromJwk(publicKeyJwk);
            byte[] data = Base64.decode(dataBase64, Base64.DEFAULT);
            byte[] signature = Base64.decode(signatureBase64, Base64.DEFAULT);

            java.security.Signature sig = java.security.Signature.getInstance("SHA256withECDSA");
            sig.initVerify(publicKey);
            sig.update(data);
            boolean verified = sig.verify(signature);

            call.resolve(new JSObject().put("verified", verified));
        } catch (Exception e) {
            Log.e(TAG, "Failed to verify", e);
            call.reject("Failed to verify: " + e.getMessage());
        }
    }

    @PluginMethod
    public void encrypt(PluginCall call) {
        try {
            String sessionAlias = call.getString("sessionAlias");
            String data = call.getString("data");

            if (sessionAlias == null || data == null) {
                call.reject("Missing sessionAlias or data");
                return;
            }

            // Get session key from KeyStore
            KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
            keyStore.load(null);
            Key sessionKey = keyStore.getKey(KEY_ALIAS_PREFIX + sessionAlias, null);

            if (sessionKey == null) {
                call.reject("Session key not found for alias: " + sessionAlias);
                return;
            }

            // Generate random IV
            byte[] iv = new byte[GCM_IV_LENGTH];
            SecureRandom random = new SecureRandom();
            random.nextBytes(iv);

            // Encrypt with AES-GCM
            Cipher cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION);
            GCMParameterSpec gcmSpec = new GCMParameterSpec(GCM_TAG_LENGTH * 8, iv);
            cipher.init(Cipher.ENCRYPT_MODE, (SecretKey) keyStore.getKey(sessionAlias, null), gcmSpec);

            byte[] data = call.getString("data").getBytes(StandardCharsets.UTF_8);
            byte[] encryptedData = cipher.doFinal(data.getBytes(StandardCharsets.UTF_8));

            // Combine IV + ciphertext + auth tag
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            output.write(iv);
            output.write(encryptedData);
            byte[] combined = output.toByteArray();

            String encryptedBase64 = Base64.encodeToString(combined, Base64.DEFAULT);

            JSObject result = new JSObject();
            result.put("encrypted", encryptedBase64);
            call.resolve(result);
        } catch (Exception e) {
            Log.e(TAG, "Failed to encrypt", e);
            call.reject("Failed to encrypt: " + e.getMessage());
        }
    }

    @PluginMethod
    public void decrypt(PluginCall call) {
        try {
            String sessionAlias = call.getString("sessionAlias");
            String encryptedBase64 = call.getString("encrypted");

            if (sessionAlias == null || encryptedBase64 == null) {
                call.reject("Missing sessionAlias or encrypted data");
                return;
            }

            KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
            keyStore.load(null);
            Key sessionKey = keyStore.getKey(KEY_ALIAS_PREFIX + sessionAlias, null);

            if (sessionKey == null) {
                call.reject("Session key not found for alias: " + sessionAlias);
                return;
            }

            byte[] combined = Base64.decode(call.getString("encrypted"), Base64.DEFAULT);

            // Extract IV (first 12 bytes) and ciphertext
            if (combined.length < GCM_IV_LENGTH) {
                call.reject("Invalid encrypted data: too short");
                return;
            }

            byte[] iv = new byte[GCM_IV_LENGTH];
            System.arraycopy(combined, 0, iv, 0, GCM_IV_LENGTH);
            byte[] ciphertext = new byte[combined.length - GCM_IV_LENGTH];
            System.arraycopy(combined, GCM_IV_LENGTH, ciphertext, 0, ciphertext.length);

            // Decrypt with AES-GCM
            Cipher cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION);
            GCMParameterSpec gcmSpec = new GCMParameterSpec(GCM_TAG_LENGTH * 8, iv);
            cipher.init(Cipher.DECRYPT_MODE, (SecretKey) keyStore.getKey(KEY_ALIAS_PREFIX + sessionAlias, null), gcmSpec);

            byte[] decrypted = cipher.doFinal(ciphertext);

            JSObject result = new JSObject();
            result.put("decrypted", new String(decrypted, StandardCharsets.UTF_8));
            call.resolve(result);
        } catch (Exception e) {
            Log.e(TAG, "Failed to decrypt", e);
            call.reject("Failed to decrypt: " + e.getMessage());
        }
    }

    @PluginMethod
    public void deriveKey(PluginCall call) {
        try {
            String sessionAlias = call.getString("sessionAlias");
            String peerPublicKeyJwk = call.getString("peerPublicKeyJwk");
            String info = call.getString("info", "pasihai-session");
            String saltBase64 = call.getString("salt");

            if (sessionAlias == null || peerPublicKeyJwk == null) {
                call.reject("Missing sessionAlias or peerPublicKeyJwk");
                return;
            }

            // Get our private key from KeyStore
            KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
            keyStore.load(null);
            PrivateKey privateKey = (PrivateKey) keyStore.getKey(KEY_ALIAS_PREFIX + sessionAlias + "_ecdh", null);

            if (privateKey == null) {
                call.reject("Private key not found for alias");
                return;
            }

            // Import peer's public key
            PublicKey peerPublicKey = importPublicKeyFromJwk(peerPublicKeyJwk);

            // Perform ECDH
            KeyAgreement keyAgreement = KeyAgreement.getInstance("ECDH");
            keyAgreement.init(privateKey);
            keyAgreement.doPhase(peerPublicKey, true);
            byte[] sharedSecret = keyAgreement.generateSecret();

            // Derive key using HKDF
            String infoStr = info != null ? info : "pasihai-session";
            byte[] salt = new byte[HKDF_SALT_LENGTH];
            if (saltBase64 != null) {
                byte[] providedSalt = Base64.decode(saltBase64, Base64.DEFAULT);
                System.arraycopy(providedSalt, 0, salt, 0, Math.min(providedSalt.length, HKDF_SALT_LENGTH));
            } else {
                new SecureRandom().nextBytes(salt);
            }

            SecretKey derivedKey = deriveKeyFromSharedSecret(sharedSecret, infoStr, salt);

            // Store derived key
            String derivedAlias = KEY_ALIAS_PREFIX + sessionAlias + "_derived";
            storeSessionKey(derivedAlias, derivedKey);

            JSObject result = new JSObject();
            result.put("success", true);
            result.put("derivedAlias", derivedAlias);
            result.put("salt", Base64.encodeToString(salt, Base64.DEFAULT));
            call.resolve(result);
        } catch (Exception e) {
            Log.e(TAG, "Failed to derive key", e);
            call.reject("Failed to derive key: " + e.getMessage());
        }
    }

    @PluginMethod
    public void hkdfExpand(PluginCall call) {
        try {
            String inputKeyBase64 = call.getString("inputKey");
            String info = call.getString("info", "pasihai-session");
            String saltBase64 = call.getString("salt");
            int outputLength = call.getInt("length", HKDF_OUTPUT_LENGTH);

            if (inputKeyBase64 == null) {
                call.reject("Missing inputKey");
                return;
            }

            byte[] inputKey = Base64.decode(inputKeyBase64, Base64.DEFAULT);
            byte[] salt = new byte[HKDF_SALT_LENGTH];
            if (saltBase64 != null) {
                byte[] providedSalt = Base64.decode(saltBase64, Base64.DEFAULT);
                System.arraycopy(providedSalt, 0, salt, 0, Math.min(providedSalt.length, HKDF_SALT_LENGTH));
            } else {
                new SecureRandom().nextBytes(salt);
            }

            SecretKey derivedKey = hkdfExpand(inputKey, info, salt, outputLength);

            JSObject result = new JSObject();
            result.put("key", Base64.encodeToString(derivedKey.getEncoded(), Base64.DEFAULT));
            result.put("salt", Base64.encodeToString(salt, Base64.DEFAULT));
            call.resolve(result);
        } catch (Exception e) {
            Log.e(TAG, "Failed to expand key", e);
            call.reject("Failed to expand key: " + e.getMessage());
        }
    }

    // Helper methods for cryptography

    private SecretKey deriveKeyFromSharedSecret(byte[] sharedSecret, String info) {
        return deriveKeyFromSharedSecret(sharedSecret, info, new byte[HKDF_SALT_LENGTH]);
    }

    private SecretKey deriveKeyFromSharedSecret(byte[] sharedSecret, String info, byte[] salt) {
        try {
            // HKDF-Extract
            Mac mac = Mac.getInstance(HKDF_ALGORITHM);
            SecretKeySpec saltKey = new SecretKeySpec(salt, HKDF_ALGORITHM);
            mac.init(saltKey);
            byte[] prk = mac.doFinal(sharedSecret);

            // HKDF-Expand
            SecretKeySpec prkKey = new SecretKeySpec(prk, HKDF_ALGORITHM);
            Mac expandMac = Mac.getInstance(HKDF_ALGORITHM);
            expandMac.init(prkKey);

            byte[] infoBytes = info.getBytes(StandardCharsets.UTF_8);
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            byte[] counter = new byte[]{1};
            byte[] t = new byte[0];

            while (output.size() < HKDF_OUTPUT_LENGTH) {
                expandMac.update(t);
                expandMac.update(infoBytes);
                expandMac.update(counter);
                t = expandMac.doFinal();
                output.write(t);
                counter[0]++;
            }

            byte[] outputKey = new byte[HKDF_OUTPUT_LENGTH];
            System.arraycopy(output.toByteArray(), 0, outputKey, 0, HKDF_OUTPUT_LENGTH);

            return new SecretKeySpec(outputKey, "AES");
        } catch (Exception e) {
            Log.e(TAG, "HKDF derivation failed", e);
            throw new RuntimeException("HKDF derivation failed", e);
        }
    }

    private SecretKey hkdfExpand(byte[] inputKey, String info, byte[] salt, int outputLength) {
        try {
            // HKDF-Extract
            Mac mac = Mac.getInstance(HKDF_ALGORITHM);
            SecretKeySpec saltKey = new SecretKeySpec(salt, HKDF_ALGORITHM);
            mac.init(saltKey);
            byte[] prk = mac.doFinal(inputKey);

            // HKDF-Expand
            SecretKeySpec prkKey = new SecretKeySpec(prk, HKDF_ALGORITHM);
            Mac expandMac = Mac.getInstance(HKDF_ALGORITHM);
            expandMac.init(prkKey);

            byte[] infoBytes = info.getBytes(StandardCharsets.UTF_8);
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            byte[] counter = new byte[]{1};
            byte[] t = new byte[0];

            while (output.size() < outputLength) {
                expandMac.update(t);
                expandMac.update(infoBytes);
                expandMac.update(counter);
                t = expandMac.doFinal();
                output.write(t);
                counter[0]++;
            }

            byte[] outputKey = new byte[outputLength];
            System.arraycopy(output.toByteArray(), 0, outputKey, 0, outputLength);

            return new SecretKeySpec(outputKey, "AES");
        } catch (Exception e) {
            Log.e(TAG, "HKDF expand failed", e);
            throw new RuntimeException("HKDF expand failed", e);
        }
    }

    private void storeSessionKey(String alias, SecretKey key) {
        try {
            // Store in EncryptedSharedPreferences as base64 encoded
            String keyBase64 = Base64.encodeToString(key.getEncoded(), Base64.DEFAULT);
            securePrefs.edit()
                    .putString(alias, keyBase64)
                    .apply();
        } catch (Exception e) {
            Log.e(TAG, "Failed to store session key", e);
        }
    }

    private SecretKey getSessionKey(String alias) {
        try {
            String keyBase64 = securePrefs.getString(alias, null);
            if (keyBase64 == null) return null;
            byte[] keyBytes = Base64.decode(keyBase64, Base64.DEFAULT);
            return new SecretKeySpec(keyBytes, "AES");
        } catch (Exception e) {
            Log.e(TAG, "Failed to load session key", e);
            return null;
        }
    }

    private void storeECPrivateKey(String alias, String privateKeyJwk) {
        // Keys are generated directly in the KeyStore via generateKeyPair()
        // JWK import would require additional logic
    }

    private String exportPublicKeyAsJwk(PublicKey publicKey) {
        try {
            java.security.interfaces.ECPublicKey ecPublicKey = (java.security.interfaces.ECPublicKey) publicKey;
            java.math.BigInteger x = ecPublicKey.getW().getAffineX();
            java.math.BigInteger y = ecPublicKey.getW().getAffineY();

            String xBase64 = Base64.encodeToString(x.toByteArray(), Base64.URL_SAFE | Base64.NO_WRAP);
            String yBase64 = Base64.encodeToString(y.toByteArray(), Base64.URL_SAFE | Base64.NO_WRAP);

            return String.format("{\"kty\":\"EC\",\"crv\":\"P-256\",\"x\":\"%s\",\"y\":\"%s\"}", xBase64, yBase64);
        } catch (Exception e) {
            Log.e(TAG, "Failed to export public key as JWK", e);
            return "{}";
        }
    }

    private PublicKey importPublicKeyFromJwk(String jwk) throws Exception {
        // Parse JWK and create PublicKey
        java.util.Map<String, Object> jwkMap = parseJwk(jwk);
        String x = (String) jwkMap.get("x");
        String y = (String) jwkMap.get("y");

        if (x == null || y == null) {
            throw new Exception("Invalid JWK: missing x or y coordinate");
        }

        byte[] xBytes = Base64.decode(x.replace('-', '+').replace('_', '/'), Base64.URL_SAFE);
        byte[] yBytes = Base64.decode(y.replace('-', '+').replace('_', '/'), Base64.URL_SAFE);

        java.math.BigInteger xInt = new java.math.BigInteger(1, xBytes);
        java.math.BigInteger yInt = new java.math.BigInteger(1, yBytes);

        ECParameterSpec ecSpec = new ECParameterSpec(
                new java.security.spec.EllipticCurve(
                        new java.security.spec.EllipticCurve.FieldFp(new java.math.BigInteger("FFFFFFFF00000001000000000000000000000000FFFFFFFFFFFFFFFFFFFFFFFF", 16)),
                        new java.math.BigInteger("FFFFFFFF00000001000000000000000000000000FFFFFFFFFFFFFFFFFFFFFFFC", 16),
                        new java.math.BigInteger("5AC635D8AA3A93E7B3EBBD55769886BC651D06B0CC53B0F63BCE3C3E27D2604B", 16)
                ),
                new ECPoint(xInt, yInt),
                new java.math.BigInteger("FFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551", 16),
                1
        );

        ECPublicKeySpec pubSpec = new ECPublicKeySpec(new ECPoint(xInt, yInt), ecSpec);
        KeyFactory keyFactory = KeyFactory.getInstance("EC");
        return keyFactory.generatePublic(pubSpec);
    }

    private java.util.Map<String, Object> parseJwk(String jwk) throws Exception {
        // Simple JSON parsing for JWK
        String cleaned = jwk.trim();
        if (cleaned.startsWith("{") && cleaned.endsWith("}")) {
            cleaned = cleaned.substring(1, cleaned.length() - 1);
        }
        java.util.Map<String, Object> map = new HashMap<>();
        String[] pairs = cleaned.split(",");
        for (String pair : pairs) {
            String[] kv = pair.split(":", 2);
            if (kv.length == 2) {
                String key = kv[0].trim().replace("\"", "").replace("'", "");
                String value = kv[1].trim().replace("\"", "").replace("'", "");
                map.put(key, value);
            }
        }
        return map;
    }
}
