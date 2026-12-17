package com.pasihai.bluetooth;

import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECFieldFp;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPublicKeySpec;
import java.security.spec.EllipticCurve;
import java.util.Arrays;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * Pure-JDK (API 23+ / JDK 11+) cryptographic primitives for PasiHai's
 * PASIHAI-BT-V1 mutually-authenticated Bluetooth transport:
 *   - NIST P-256 (secp256r1) ECDH key agreement & ECDSA-SHA256 signatures
 *   - RFC 7518 JWK export/import with strict 32-byte coordinate & on-curve checks
 *   - IEEE P1363 (64-byte raw r||s) ECDSA encoding for WebCrypto & CryptoKit interop
 *   - RFC 5869 HKDF-SHA256 session key derivation bound to both challenges & device IDs
 *   - AES-256-GCM authenticated encryption (12-byte random IV, 128-bit tag, AAD)
 */
public final class P2pCrypto {

    public static final String PROTOCOL_VERSION = "PASIHAI-BT-V1";
    public static final int P256_COORD_BYTES = 32;
    public static final int P1363_SIG_BYTES = 64;
    public static final int GCM_IV_BYTES = 12;
    public static final int GCM_TAG_BITS = 128;
    public static final int GCM_TAG_BYTES = 16;
    public static final int SESSION_KEY_BYTES = 32;
    public static final int CHALLENGE_BYTES = 32;
    public static final long HANDSHAKE_MAX_SKEW_MS = 5L * 60L * 1000L;

    private static final char[] B64URL_ALPHABET =
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_".toCharArray();
    private static final int[] B64URL_DECODE = new int[128];
    private static final Pattern JWK_FIELD_PATTERN =
        Pattern.compile("\"([A-Za-z0-9_]+)\"\\s*:\\s*\"([^\"]*)\"");
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    static {
        Arrays.fill(B64URL_DECODE, -1);
        for (int i = 0; i < B64URL_ALPHABET.length; i++) {
            B64URL_DECODE[B64URL_ALPHABET[i]] = i;
        }
    }

    private P2pCrypto() {}

    public static ECParameterSpec p256Spec() throws GeneralSecurityException {
        AlgorithmParameters params = AlgorithmParameters.getInstance("EC");
        params.init(new ECGenParameterSpec("secp256r1"));
        return params.getParameterSpec(ECParameterSpec.class);
    }

    public static KeyPair generateEcKeyPair() throws GeneralSecurityException {
        KeyPairGenerator gen = KeyPairGenerator.getInstance("EC");
        gen.initialize(new ECGenParameterSpec("secp256r1"), SECURE_RANDOM);
        return gen.generateKeyPair();
    }

    public static String randomChallenge() {
        byte[] bytes = new byte[CHALLENGE_BYTES];
        SECURE_RANDOM.nextBytes(bytes);
        return base64UrlEncode(bytes);
    }

    public static boolean isTimestampFresh(long timestampMs, long nowMs) {
        return timestampMs > 0 && Math.abs(nowMs - timestampMs) <= HANDSHAKE_MAX_SKEW_MS;
    }

    public static byte[] toUnsignedFixedLength(BigInteger value, int length) {
        if (value == null || value.signum() < 0) {
            throw new IllegalArgumentException("Coordinate must be non-negative");
        }
        byte[] raw = value.toByteArray();
        if (raw.length == length) return raw;
        byte[] out = new byte[length];
        if (raw.length == length + 1 && raw[0] == 0) {
            System.arraycopy(raw, 1, out, 0, length);
            return out;
        }
        if (raw.length < length) {
            System.arraycopy(raw, 0, out, length - raw.length, raw.length);
            return out;
        }
        throw new IllegalArgumentException("Coordinate exceeds " + length + " bytes");
    }

    public static String exportPublicKeyJwk(PublicKey publicKey) {
        if (!(publicKey instanceof ECPublicKey)) {
            throw new IllegalArgumentException("Expected ECPublicKey");
        }
        ECPoint w = ((ECPublicKey) publicKey).getW();
        byte[] x = toUnsignedFixedLength(w.getAffineX(), P256_COORD_BYTES);
        byte[] y = toUnsignedFixedLength(w.getAffineY(), P256_COORD_BYTES);
        return "{\"crv\":\"P-256\",\"kty\":\"EC\",\"x\":\"" + base64UrlEncode(x)
            + "\",\"y\":\"" + base64UrlEncode(y) + "\"}";
    }

    public static ECPublicKey importPublicKeyJwk(String jwkJson) throws GeneralSecurityException {
        if (jwkJson == null || jwkJson.length() > 1024) {
            throw new GeneralSecurityException("Invalid JWK payload");
        }
        String kty = null, crv = null, xStr = null, yStr = null;
        Matcher m = JWK_FIELD_PATTERN.matcher(jwkJson);
        while (m.find()) {
            String key = m.group(1);
            String val = m.group(2);
            if ("kty".equals(key)) kty = val;
            else if ("crv".equals(key)) crv = val;
            else if ("x".equals(key)) xStr = val;
            else if ("y".equals(key)) yStr = val;
        }
        if (!"EC".equals(kty) || !"P-256".equals(crv) || xStr == null || yStr == null) {
            throw new GeneralSecurityException("JWK must specify EC P-256 with x and y");
        }
        byte[] xBytes = base64UrlDecode(xStr);
        byte[] yBytes = base64UrlDecode(yStr);
        if (xBytes.length != P256_COORD_BYTES || yBytes.length != P256_COORD_BYTES) {
            throw new GeneralSecurityException("P-256 JWK coordinates must be exactly 32 bytes");
        }
        BigInteger x = new BigInteger(1, xBytes);
        BigInteger y = new BigInteger(1, yBytes);
        ECParameterSpec spec = p256Spec();
        EllipticCurve curve = spec.getCurve();
        BigInteger p = ((ECFieldFp) curve.getField()).getP();
        if (x.signum() <= 0 || x.compareTo(p) >= 0 || y.signum() <= 0 || y.compareTo(p) >= 0) {
            throw new GeneralSecurityException("P-256 point coordinate out of range");
        }
        BigInteger lhs = y.multiply(y).mod(p);
        BigInteger rhs = x.modPow(BigInteger.valueOf(3), p)
            .add(curve.getA().multiply(x))
            .add(curve.getB())
            .mod(p);
        if (!lhs.equals(rhs)) {
            throw new GeneralSecurityException("P-256 point is not on secp256r1 curve");
        }
        ECPoint point = new ECPoint(x, y);
        KeyFactory kf = KeyFactory.getInstance("EC");
        return (ECPublicKey) kf.generatePublic(new ECPublicKeySpec(point, spec));
    }

    public static String fingerprint(String ecdhJwk, String signingJwk) throws GeneralSecurityException {
        MessageDigest sha = MessageDigest.getInstance("SHA-256");
        sha.update((ecdhJwk == null ? "" : ecdhJwk).getBytes(StandardCharsets.UTF_8));
        sha.update((byte) '|');
        sha.update((signingJwk == null ? "" : signingJwk).getBytes(StandardCharsets.UTF_8));
        byte[] digest = sha.digest();
        StringBuilder sb = new StringBuilder(digest.length * 2 + 8);
        for (int i = 0; i < digest.length; i++) {
            if (i > 0 && i % 4 == 0) sb.append('-');
            sb.append(String.format(Locale.US, "%02X", digest[i] & 0xFF));
        }
        return sb.toString();
    }

    public static String buildResponseTranscript(
        String initiatorChallenge,
        String responderDeviceId,
        String initiatorDeviceId,
        String responderEcdhJwk,
        String responderChallenge,
        long timestampMs
    ) {
        return PROTOCOL_VERSION + "|RESP|" + initiatorChallenge + "|" + responderDeviceId
            + "|" + initiatorDeviceId + "|" + responderEcdhJwk + "|" + responderChallenge
            + "|" + timestampMs;
    }

    public static String buildConfirmTranscript(
        String responderChallenge,
        String initiatorDeviceId,
        String responderDeviceId,
        String initiatorEcdhJwk,
        String initiatorChallenge,
        long timestampMs
    ) {
        return PROTOCOL_VERSION + "|CONF|" + responderChallenge + "|" + initiatorDeviceId
            + "|" + responderDeviceId + "|" + initiatorEcdhJwk + "|" + initiatorChallenge
            + "|" + timestampMs;
    }

    public static byte[] buildMessageAad(
        String senderDeviceId,
        String recipientDeviceId,
        String messageId,
        long seq
    ) {
        return ("PASIHAI-BT-MSG|" + senderDeviceId + "|" + recipientDeviceId
            + "|" + messageId + "|" + seq).getBytes(StandardCharsets.UTF_8);
    }

    public static byte[] signP1363(PrivateKey signingKey, byte[] message) throws GeneralSecurityException {
        Signature sig = Signature.getInstance("SHA256withECDSA");
        sig.initSign(signingKey, SECURE_RANDOM);
        sig.update(message);
        byte[] der = sig.sign();
        return derToP1363(der, P256_COORD_BYTES);
    }

    public static boolean verifyP1363(PublicKey signingPublicKey, byte[] message, byte[] rawSig)
        throws GeneralSecurityException {
        if (rawSig == null || rawSig.length != P1363_SIG_BYTES) return false;
        BigInteger n = p256Spec().getOrder();
        BigInteger r = new BigInteger(1, Arrays.copyOfRange(rawSig, 0, P256_COORD_BYTES));
        BigInteger s = new BigInteger(1, Arrays.copyOfRange(rawSig, P256_COORD_BYTES, P1363_SIG_BYTES));
        if (r.signum() <= 0 || r.compareTo(n) >= 0 || s.signum() <= 0 || s.compareTo(n) >= 0) {
            return false;
        }
        byte[] der = p1363ToDer(r, s);
        Signature sig = Signature.getInstance("SHA256withECDSA");
        sig.initVerify(signingPublicKey);
        sig.update(message);
        return sig.verify(der);
    }

    public static SecretKey deriveSessionKey(
        PrivateKey localEcdhPrivate,
        PublicKey peerEcdhPublic,
        String initiatorChallenge,
        String responderChallenge,
        String deviceIdA,
        String deviceIdB
    ) throws GeneralSecurityException {
        if (initiatorChallenge == null || responderChallenge == null
            || deviceIdA == null || deviceIdB == null) {
            throw new GeneralSecurityException("Missing handshake transcript inputs");
        }
        byte[] sharedSecret = null;
        byte[] prk = null;
        try {
            KeyAgreement ka = KeyAgreement.getInstance("ECDH");
            ka.init(localEcdhPrivate);
            ka.doPhase(peerEcdhPublic, true);
            sharedSecret = ka.generateSecret();
            boolean allZero = true;
            for (byte b : sharedSecret) {
                if (b != 0) { allZero = false; break; }
            }
            if (sharedSecret.length == 0 || allZero) {
                throw new GeneralSecurityException("Degenerate ECDH shared secret");
            }

            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            byte[] salt = sha.digest((initiatorChallenge + ":" + responderChallenge)
                .getBytes(StandardCharsets.UTF_8));
            String orderedIds = deviceIdA.compareTo(deviceIdB) <= 0
                ? deviceIdA + "|" + deviceIdB
                : deviceIdB + "|" + deviceIdA;
            byte[] info = ("pasihai-bt-session-v1|" + orderedIds).getBytes(StandardCharsets.UTF_8);

            // HKDF-Extract
            Mac extract = Mac.getInstance("HmacSHA256");
            extract.init(new SecretKeySpec(salt, "HmacSHA256"));
            prk = extract.doFinal(sharedSecret);

            // HKDF-Expand (single 32-byte block)
            Mac expand = Mac.getInstance("HmacSHA256");
            expand.init(new SecretKeySpec(prk, "HmacSHA256"));
            expand.update(info);
            expand.update((byte) 0x01);
            byte[] okm = expand.doFinal();
            return new SecretKeySpec(Arrays.copyOf(okm, SESSION_KEY_BYTES), "AES");
        } finally {
            if (sharedSecret != null) Arrays.fill(sharedSecret, (byte) 0);
            if (prk != null) Arrays.fill(prk, (byte) 0);
        }
    }

    public static byte[] encryptAesGcm(SecretKey key, byte[] plaintext, byte[] aad)
        throws GeneralSecurityException {
        byte[] iv = new byte[GCM_IV_BYTES];
        SECURE_RANDOM.nextBytes(iv);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, iv));
        if (aad != null && aad.length > 0) cipher.updateAAD(aad);
        byte[] ct = cipher.doFinal(plaintext);
        byte[] out = new byte[iv.length + ct.length];
        System.arraycopy(iv, 0, out, 0, iv.length);
        System.arraycopy(ct, 0, out, iv.length, ct.length);
        return out;
    }

    public static byte[] decryptAesGcm(SecretKey key, byte[] ivAndCiphertext, byte[] aad)
        throws GeneralSecurityException {
        if (ivAndCiphertext == null || ivAndCiphertext.length < GCM_IV_BYTES + GCM_TAG_BYTES) {
            throw new GeneralSecurityException("Ciphertext too short");
        }
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, ivAndCiphertext, 0, GCM_IV_BYTES));
        if (aad != null && aad.length > 0) cipher.updateAAD(aad);
        return cipher.doFinal(ivAndCiphertext, GCM_IV_BYTES, ivAndCiphertext.length - GCM_IV_BYTES);
    }

    public static boolean constantTimeEquals(String a, String b) {
        if (a == null || b == null) return false;
        return MessageDigest.isEqual(
            a.getBytes(StandardCharsets.UTF_8),
            b.getBytes(StandardCharsets.UTF_8)
        );
    }

    public static String base64UrlEncode(byte[] data) {
        StringBuilder sb = new StringBuilder(((data.length + 2) / 3) * 4);
        int i = 0;
        while (i + 2 < data.length) {
            int n = ((data[i] & 0xFF) << 16) | ((data[i + 1] & 0xFF) << 8) | (data[i + 2] & 0xFF);
            sb.append(B64URL_ALPHABET[(n >>> 18) & 0x3F]);
            sb.append(B64URL_ALPHABET[(n >>> 12) & 0x3F]);
            sb.append(B64URL_ALPHABET[(n >>> 6) & 0x3F]);
            sb.append(B64URL_ALPHABET[n & 0x3F]);
            i += 3;
        }
        int rem = data.length - i;
        if (rem == 1) {
            int n = (data[i] & 0xFF) << 16;
            sb.append(B64URL_ALPHABET[(n >>> 18) & 0x3F]);
            sb.append(B64URL_ALPHABET[(n >>> 12) & 0x3F]);
        } else if (rem == 2) {
            int n = ((data[i] & 0xFF) << 16) | ((data[i + 1] & 0xFF) << 8);
            sb.append(B64URL_ALPHABET[(n >>> 18) & 0x3F]);
            sb.append(B64URL_ALPHABET[(n >>> 12) & 0x3F]);
            sb.append(B64URL_ALPHABET[(n >>> 6) & 0x3F]);
        }
        return sb.toString();
    }

    public static byte[] base64UrlDecode(String input) throws GeneralSecurityException {
        if (input == null) throw new GeneralSecurityException("Null base64url input");
        int end = input.length();
        while (end > 0 && input.charAt(end - 1) == '=') end--;
        if ((end & 3) == 1) throw new GeneralSecurityException("Invalid base64url length");
        ByteArrayOutputStream out = new ByteArrayOutputStream((end * 3) / 4);
        int i = 0;
        while (i < end) {
            int c0 = decodeChar(input.charAt(i++));
            int c1 = decodeChar(input.charAt(i++));
            out.write((c0 << 2) | (c1 >>> 4));
            if (i < end) {
                int c2 = decodeChar(input.charAt(i++));
                out.write(((c1 & 0x0F) << 4) | (c2 >>> 2));
                if (i < end) {
                    int c3 = decodeChar(input.charAt(i++));
                    out.write(((c2 & 0x03) << 6) | c3);
                }
            }
        }
        return out.toByteArray();
    }

    private static int decodeChar(char ch) throws GeneralSecurityException {
        if (ch >= 128) throw new GeneralSecurityException("Invalid base64url char");
        int v = B64URL_DECODE[ch];
        if (v < 0) throw new GeneralSecurityException("Invalid base64url char");
        return v;
    }

    private static byte[] derToP1363(byte[] der, int partLen) throws GeneralSecurityException {
        if (der == null || der.length < 8 || der[0] != 0x30) {
            throw new GeneralSecurityException("Invalid DER ECDSA signature");
        }
        int offset = 2;
        if ((der[1] & 0x80) != 0) {
            int lenBytes = der[1] & 0x7F;
            if (lenBytes != 1 || der.length < 3) throw new GeneralSecurityException("Unsupported DER length");
            offset = 3;
        }
        if (der[offset] != 0x02) throw new GeneralSecurityException("Expected ASN.1 INTEGER for r");
        int rLen = der[offset + 1] & 0xFF;
        BigInteger r = new BigInteger(1, Arrays.copyOfRange(der, offset + 2, offset + 2 + rLen));
        offset += 2 + rLen;
        if (offset + 2 >= der.length || der[offset] != 0x02) {
            throw new GeneralSecurityException("Expected ASN.1 INTEGER for s");
        }
        int sLen = der[offset + 1] & 0xFF;
        BigInteger s = new BigInteger(1, Arrays.copyOfRange(der, offset + 2, offset + 2 + sLen));
        byte[] out = new byte[partLen * 2];
        System.arraycopy(toUnsignedFixedLength(r, partLen), 0, out, 0, partLen);
        System.arraycopy(toUnsignedFixedLength(s, partLen), 0, out, partLen, partLen);
        return out;
    }

    private static byte[] p1363ToDer(BigInteger r, BigInteger s) {
        byte[] rb = r.toByteArray();
        byte[] sb = s.toByteArray();
        int total = 2 + rb.length + 2 + sb.length;
        ByteArrayOutputStream out = new ByteArrayOutputStream(total + 3);
        out.write(0x30);
        if (total >= 128) out.write(0x81);
        out.write(total);
        out.write(0x02);
        out.write(rb.length);
        out.write(rb, 0, rb.length);
        out.write(0x02);
        out.write(sb.length);
        out.write(sb, 0, sb.length);
        return out.toByteArray();
    }
}
