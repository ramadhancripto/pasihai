//
//  PasihaiSecurityPlugin.swift
//  PasiHai Security Plugin for iOS
//  Uses iOS Keychain for secure key storage
//

import Foundation
import Security
import CryptoKit
import CommonCrypto
import Capacitor

@objc(PasihaiSecurityPlugin)
public class PasihaiSecurityPlugin: CAPPlugin {

    // Keychain constants
    private let serviceName = "com.pasihai.security"
    private let deviceKeysAccount = "device_keys"
    private let trustedDevicesAccount = "trusted_devices"
    private let blockedDevicesAccount = "blocked_devices"

    // Key identifiers
    private let ecdhPrivateKeyTag = "com.pasihai.ecdh.private"
    private let ecdsaPrivateKeyTag = "com.pasihai.ecdsa.private"

    // Keychain access group (for app groups if needed)
    private let accessGroup: String? = nil

    public override func load() {
        // Initialize keychain access
    }

    // MARK: - Plugin Methods

    @objc func storeKeys(_ call: CAPPluginCall) {
        guard let deviceId = call.getString("deviceId"),
              let keyPairPublicJwk = call.getString("keyPairPublicJwk"),
              let keyPairPrivateJwk = call.getString("keyPairPrivateJwk"),
              let signingKeyPairPublicJwk = call.getString("signingKeyPairPublicJwk"),
              let signingKeyPairPrivateJwk = call.getString("signingKeyPairPrivateJwk") else {
            call.reject("Missing required key fields")
            return
        }

        let createdAt = call.getString("createdAt") ?? String(Date().timeIntervalSince1970 * 1000)
        let version = call.getInt("version") ?? 1

        do {
            // Store private keys in Keychain
            try storeECPrivateKeyInKeychain(
                privateKeyJwk: keyPairPrivateJwk,
                tag: "\(ecdhePrivateKeyTag).\(call.getString("deviceId") ?? "")"
            )

            try storeECPrivateKeyInKeychain(
                privateKeyJwk: signingKeyPairPrivateJwk,
                tag: "\(ecdsaPrivateKeyTag).\(call.getString("deviceId") ?? "")"
            )

            // Store public keys and metadata
            let keysData: [String: Any] = [
                "deviceId": call.getString("deviceId") ?? "",
                "keyPairPublicJwk": keyPairPublicJwk,
                "keyPairPrivateJwk": keyPairPrivateJwk,
                "signingKeyPairPublicJwk": signingKeyPairPublicJwk,
                "signingKeyPairPrivateJwk": signingKeyPairPrivateJwk,
                "createdAt": createdAt,
                "version": version
            ]

            try saveToKeychain(account: deviceKeysAccount, data: keysData)
            call.resolve(["success": true])
        } catch {
            call.reject("Failed to store keys: \(error.localizedDescription)")
        }
    }

    @objc func loadKeys(_ call: CAPPluginCall) {
        let deviceId = call.getString("deviceId")

        do {
            let keysData: [String: Any]?

            if let deviceId = deviceId {
                // Try to load specific device keys
                keysData = try loadFromKeychain(account: deviceKeysAccount) as? [String: Any]
                if keysData?["deviceId"] as? String != deviceId {
                    call.resolve(["keys": [:]])
                    return
                }
            } else {
                // Load default keys
                keysData = try loadFromKeychain(account: deviceKeysAccount) as? [String: Any]
            }

            if let keys = keysData {
                call.resolve(["keys": keys])
            } else {
                call.resolve(["keys": [:]])
            }
        } catch {
            call.reject("Failed to load keys: \(error.localizedDescription)")
        }
    }

    @objc func generateKeyPair(_ call: CAPPluginCall) {
        let deviceId = call.getString("deviceId") ?? "device_\(Date().timeIntervalSince1970)"

        do {
            // Generate ECDH key pair for key exchange
            let ecdhPrivateKey = try generateECPrivateKey(tag: "\(ecdhPrivateKeyTag).\(deviceId)")
            let ecdhPublicKey = try getPublicKey(from: ecdhPrivateKey)

            // Generate ECDSA key pair for signing
            let ecdsaPrivateKey = try generateECPrivateKey(tag: "\(ecdsaPrivateKeyTag).\(deviceId)")
            let ecdsaPublicKey = try getPublicKey(from: ecdsaPrivateKey)

            // Export public keys as JWK
            let ecdhPublicJwk = try exportPublicKeyAsJwk(ecdhPublicKey)
            let ecdsaPublicJwk = try exportPublicKeyAsJwk(ecdsaPublicKey)

            let result: [String: Any] = [
                "deviceId": deviceId,
                "keyPairPublicJwk": ecdhPublicJwk,
                "signingKeyPairPublicJwk": ecdsaPublicJwk,
                "createdAt": String(Int(Date().timeIntervalSince1970 * 1000)),
                "version": 1
            ]

            call.resolve(result)
        } catch {
            call.reject("Failed to generate key pair: \(error.localizedDescription)")
        }
    }

    @objc func sign(_ call: CAPPluginCall) {
        guard let alias = call.getString("alias"),
              let dataBase64 = call.getString("data"),
              let data = Data(base64Encoded: dataBase64) else {
            call.reject("Missing alias or data")
            return
        }

        do {
            let privateKey = try loadPrivateKeyFromKeychain(tag: alias)
            let signature = try signData(data, with: privateKey)
            let signatureBase64 = signature.base64EncodedString()
            call.resolve(["signature": signatureBase64])
        } catch {
            call.reject("Failed to sign: \(error.localizedDescription)")
        }
    }

    @objc func verify(_ call: CAPPluginCall) {
        guard let publicKeyJwk = call.getString("publicKeyJwk"),
              let dataBase64 = call.getString("data"),
              let signatureBase64 = call.getString("signature"),
              let data = Data(base64Encoded: dataBase64),
              let signature = Data(base64Encoded: signatureBase64) else {
            call.reject("Missing required parameters")
            return
        }

        do {
            let publicKey = try importPublicKeyFromJwk(publicKeyJwk)
            let verified = try verifySignature(data, signature: signature, publicKey: publicKey)
            call.resolve(["verified": verified])
        } catch {
            call.reject("Failed to verify: \(error.localizedDescription)")
        }
    }

    @objc func encrypt(_ call: CAPPluginCall) {
        guard let sessionAlias = call.getString("sessionAlias"),
              let data = call.getString("data"),
              let dataBytes = data.data(using: .utf8) else {
            call.reject("Missing sessionAlias or data")
            return
        }

        do {
            // Get session key from Keychain
            let keyTag = "\(sessionKeyTagPrefix).\(sessionAlias)"
            let keyData = try loadKeyFromKeychain(tag: keyTag)

            // Generate random IV
            var iv = Data(count: 12)
            _ = iv.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, 12, $0.baseAddress!) }

            // Encrypt with AES-GCM using CryptoKit
            let symmetricKey = try SymmetricKey(data: keyData)
            let sealedBox = try AES.GCM.seal(data.data(using: .utf8)!, using: symmetricKey, nonce: AES.GCM.Nonce(data: iv))

            // Combine IV + ciphertext + tag
            var combined = Data()
            combined.append(iv)
            combined.append(sealedBox.ciphertext)
            combined.append(sealedBox.tag)

            let encryptedBase64 = combined.base64EncodedString()
            call.resolve(["encrypted": encryptedBase64])
        } catch {
            call.reject("Failed to encrypt: \(error.localizedDescription)")
        }
    }

    @objc func decrypt(_ call: CAPPluginCall) {
        guard let sessionAlias = call.getString("sessionAlias"),
              let encryptedBase64 = call.getString("encrypted"),
              let combined = Data(base64Encoded: encryptedBase64) else {
            call.reject("Missing sessionAlias or encrypted data")
            return
        }

        do {
            // Get session key from Keychain
            let keyTag = "\(sessionKeyTagPrefix).\(sessionAlias)"
            let keyData = try loadKeyFromKeychain(tag: "\(sessionKeyTagPrefix).\(sessionAlias)")

            // Extract IV (first 12 bytes), ciphertext, and tag (last 16 bytes)
            guard combined.count >= 12 + 16 else {
                call.reject("Invalid encrypted data: too short")
                return
            }

            let iv = combined.prefix(12)
            let tag = combined.suffix(16)
            let ciphertext = combined.dropFirst(12).dropLast(16)

            // Decrypt with AES-GCM using CryptoKit
            let symmetricKey = try SymmetricKey(data: try loadKeyFromKeychain(tag: "\(sessionKeyTagPrefix).\(sessionAlias)"))
            let sealedBox = try AES.GCM.SealedBox(nonce: AES.GCM.Nonce(data: iv), ciphertext: Data(ciphertext), tag: Data(tag))
            let decryptedData = try AES.GCM.open(sealedBox, using: symmetricKey)

            let decrypted = String(data: decryptedData, encoding: .utf8) ?? ""
            call.resolve(["decrypted": decrypted])
        } catch {
            call.reject("Failed to decrypt: \(error.localizedDescription)")
        }
    }

    @objc func deriveKey(_ call: CAPPluginCall) {
        guard let sessionAlias = call.getString("sessionAlias"),
              let peerPublicKeyJwk = call.getString("peerPublicKeyJwk") else {
            call.reject("Missing sessionAlias or peerPublicKeyJwk")
            return
        }

        let info = call.getString("info") ?? "pasihai-session"
        let saltBase64 = call.getString("salt")

        do {
            // Load our private key from Keychain
            let privateKeyTag = "\(ecdhPrivateKeyTag).\(sessionAlias)"
            let privateKey = try loadPrivateKeyFromKeychain(tag: privateKeyTag)

            // Import peer's public key
            let peerPublicKey = try importPublicKeyFromJwk(peerPublicKeyJwk)

            // Perform ECDH
            let sharedSecret = try performECDH(privateKey: privateKey, peerPublicKey: peerPublicKey)

            // Derive key using HKDF
            let infoStr = info ?? "pasihai-session"
            let salt: Data
            if let saltBase64 = call.getString("salt"), let providedSalt = Data(base64Encoded: saltBase64) {
                salt = providedSalt
            } else {
                var salt = Data(count: 32)
                _ = salt.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, 32, $0.baseAddress!) }
            }

            let derivedKey = try hkdfExpand(inputKey: sharedSecret, info: infoStr, salt: salt, outputLength: 32)

            // Store derived key
            let derivedAlias = "\(sessionKeyTagPrefix).\(sessionAlias)_derived"
            try saveKeyToKeychain(key: derivedKey, tag: "\(sessionKeyTagPrefix).\(sessionAlias)_derived")

            let result: [String: Any] = [
                "success": true,
                "derivedAlias": derivedAlias,
                "salt": salt.base64EncodedString()
            ]
            call.resolve(result)
        } catch {
            call.reject("Failed to derive key: \(error.localizedDescription)")
        }
    }

    @objc func hkdfExpand(_ call: CAPPluginCall) {
        guard let inputKeyBase64 = call.getString("inputKey") else {
            call.reject("Missing inputKey")
            return
        }

        let info = call.getString("info") ?? "pasihai-session"
        let saltBase64 = call.getString("salt")
        let outputLength = call.getInt("length") ?? 32

        do {
            let inputKey = Data(base64Encoded: inputKeyBase64) ?? Data()
            var salt = Data(count: 32)
            if let saltBase64 = call.getString("salt"), let providedSalt = Data(base64Encoded: saltBase64) {
                salt = providedSalt
            } else {
                var salt = Data(count: 32)
                _ = salt.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, 32, $0.baseAddress!) }
            }

            let derivedKey = try hkdfExpand(inputKey: inputKey, info: info, salt: salt, outputLength: outputLength)

            let result: [String: Any] = [
                "key": derivedKey.base64EncodedString(),
                "salt": salt.base64EncodedString()
            ]
            call.resolve(result)
        } catch {
            call.reject("Failed to expand key: \(error.localizedDescription)")
        }
    }

    @objc func deriveKey(_ call: CAPPluginCall) {
        guard let sessionAlias = call.getString("sessionAlias"),
              let peerPublicKeyJwk = call.getString("peerPublicKeyJwk") else {
            call.reject("Missing sessionAlias or peerPublicKeyJwk")
            return
        }

        let info = call.getString("info") ?? "pasihai-session"
        let saltBase64 = call.getString("salt")

        do {
            // Load our private key from Keychain
            let privateKeyTag = "\(ecdhPrivateKeyTag).\(sessionAlias)"
            let privateKey = try loadPrivateKeyFromKeychain(tag: privateKeyTag)

            // Import peer's public key
            let peerPublicKey = try importPublicKeyFromJwk(peerPublicKeyJwk)

            // Perform ECDH
            let sharedSecret = try performECDH(privateKey: privateKey, peerPublicKey: peerPublicKey)

            // Derive key using HKDF
            let infoStr = call.getString("info") ?? "pasihai-session"
            var salt = Data(count: 32)
            if let saltBase64 = call.getString("salt"), let providedSalt = Data(base64Encoded: saltBase64) {
                salt = providedSalt
            } else {
                var salt = Data(count: 32)
                _ = salt.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, 32, $0.baseAddress!) }
            }

            let derivedKey = try hkdfExpand(inputKey: sharedSecret, info: infoStr, salt: salt, outputLength: 32)

            // Store derived key
            let derivedAlias = "\(sessionKeyTagPrefix).\(sessionAlias)_derived"
            try saveKeyToKeychain(key: derivedKey, tag: "\(sessionKeyTagPrefix).\(sessionAlias)_derived")

            let result: [String: Any] = [
                "success": true,
                "derivedAlias": derivedAlias,
                "salt": salt.base64EncodedString()
            ]
            call.resolve(result)
        } catch {
            call.reject("Failed to derive key: \(error.localizedDescription)")
        }
    }

    @objc func hkdfExpand(_ call: CAPPluginCall) {
        guard let inputKeyBase64 = call.getString("inputKey") else {
            call.reject("Missing inputKey")
            return
        }

        let info = call.getString("info") ?? "pasihai-session"
        let saltBase64 = call.getString("salt")
        let outputLength = call.getInt("length") ?? 32

        do {
            let inputKey = Data(base64Encoded: inputKeyBase64) ?? Data()
            var salt = Data(count: 32)
            if let saltBase64 = call.getString("salt"), let providedSalt = Data(base64Encoded: saltBase64) {
                salt = providedSalt
            } else {
                var salt = Data(count: 32)
                _ = salt.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, 32, $0.baseAddress!) }
            }

            let derivedKey = try hkdfExpand(inputKey: inputKey, info: info, salt: salt, outputLength: outputLength)

            let result: [String: Any] = [
                "key": derivedKey.base64EncodedString(),
                "salt": salt.base64EncodedString()
            ]
            call.resolve(result)
        } catch {
            call.reject("Failed to expand key: \(error.localizedDescription)")
        }
    }

    // MARK: - Cryptographic Helper Methods

    private let sessionKeyTagPrefix = "com.pasihai.session"
    private let ecdhPrivateKeyTag = "com.pasihai.ecdh.private"
    private let ecdsaPrivateKeyTag = "com.pasihai.ecdsa.private"
    private let sessionKeyTagPrefix = "com.pasihai.session"

    private func loadKeyFromKeychain(tag: String) throws -> Data {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: serviceName,
            kSecAttrAccount as String: tag,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]

        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)

        guard status == errSecSuccess, let data = result as? Data else {
            if status == errSecItemNotFound {
                throw KeychainError.itemNotFound
            }
            throw KeychainError(status: status)
        }
        return data
    }

    private func saveKeyToKeychain(key: SymmetricKey, tag: String) throws {
        let keyData = key.withUnsafeBytes { Data($0) }
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: serviceName,
            kSecAttrAccount as String: tag,
            kSecValueData as String: keyData,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]

        SecItemDelete(query as CFDictionary)
        let status = SecItemAdd(query as CFDictionary, nil)
        guard status == errSecSuccess else {
            throw KeychainError(status: status)
        }
    }

    private func loadKeyFromKeychain(tag: String) throws -> Data {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: serviceName,
            kSecAttrAccount as String: tag,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]

        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)

        guard status == errSecSuccess, let data = result as? Data else {
            if status == errSecItemNotFound {
                throw KeychainError.itemNotFound
            }
            throw KeychainError(status: status)
        }
        return data
    }

    private func performECDH(privateKey: SecKey, peerPublicKey: SecKey) throws -> Data {
        let algorithm = SecKeyAlgorithm.ecdhKeyExchangeStandard
        guard SecKeyIsAlgorithmSupported(privateKey, .deriveKey, algorithm),
              SecKeyIsAlgorithmSupported(peerPublicKey, .deriveKey, algorithm) else {
            throw KeychainError.algorithmNotSupported
        }

        var error: Unmanaged<CFError>?
        guard let sharedSecret = SecKeyCopyKeyExchangeResult(privateKey, algorithm, peerPublicKey, nil, &error) as Data? else {
            if let error = error?.takeRetainedValue() {
                throw error
            }
            throw KeychainError.keyExchangeFailed
        }
        return sharedSecret
    }

    private func hkdfExpand(inputKey: Data, info: String, salt: Data, outputLength: Int) throws -> SymmetricKey {
        // HKDF-Extract
        let hkdfSalt = SymmetricKey(data: salt)
        let prk = HKDF<SHA256>.deriveKey(inputKeyMaterial: SymmetricKey(data: inputKey), salt: hkdfSalt, info: Data())

        // HKDF-Expand
        let infoData = Data(info.utf8)
        let derivedKey = HKDF<SHA256>.expandPseudoRandomKey(prk, info: infoData, outputByteCount: 32)
        return derivedKey
    }

    private func hkdfExpand(inputKey: Data, info: String, salt: Data, outputLength: Int) throws -> Data {
        // HKDF-Extract using CommonCrypto
        var prk = Data(count: CC_SHA256_DIGEST_LENGTH)
        prk.withUnsafeMutableBytes { prkBytes in
            salt.withUnsafeBytes { saltBytes in
                inputKey.withUnsafeBytes { inputBytes in
                    CCHmac(CCHmacAlgorithm(kCCHmacAlgSHA256), saltBytes.baseAddress, salt.count, inputBytes.baseAddress, inputKey.count, prkBytes.baseAddress)
                }
            }
        }

        // HKDF-Expand
        var output = Data(count: outputLength)
        var counter: UInt32 = 1
        var t = Data()
        var outputData = Data()

        while outputData.count < outputLength {
            var hmac = Data(count: CC_SHA256_DIGEST_LENGTH)
            hmac.withUnsafeMutableBytes { hmacBytes in
                t.withUnsafeBytes { tBytes in
                    info.data(using: .utf8)!.withUnsafeBytes { infoBytes in
                        var counterData = withUnsafeBytes(of: counter.bigEndian) { Data($0) }
                        var combined = Data()
                        combined.append(t)
                        combined.append(info)
                        combined.append(counterData)

                        CCHmac(CCHmacAlgorithm(kCCHmacAlgSHA256), prk.bytes, prk.count, combined.bytes, combined.count, hmacBytes.baseAddress)
                    }
                }
            }
            t = hmac
            outputData.append(hmac)
            counter += 1
        }

        return outputData.prefix(outputLength)
    }

    // AES-GCM Encryption using CryptoKit
    @objc func encrypt(_ call: CAPPluginCall) {
        guard let sessionAlias = call.getString("sessionAlias"),
              let data = call.getString("data"),
              let dataBytes = data.data(using: .utf8) else {
            call.reject("Missing sessionAlias or data")
            return
        }

        do {
            let keyData = try loadKeyFromKeychain(tag: "\(sessionKeyTagPrefix).\(sessionAlias)")
            let symmetricKey = try SymmetricKey(data: keyData)

            let iv = AES.GCM.Nonce()
            let sealedBox = try AES.GCM.seal(dataBytes, using: symmetricKey, nonce: iv)

            var combined = Data()
            combined.append(iv)
            combined.append(sealedBox.ciphertext)
            combined.append(sealedBox.tag)

            let encryptedBase64 = combined.base64EncodedString()
            call.resolve(["encrypted": encryptedBase64])
        } catch {
            call.reject("Failed to encrypt: \(error.localizedDescription)")
        }
    }

    @objc func decrypt(_ call: CAPPluginCall) {
        guard let sessionAlias = call.getString("sessionAlias"),
              let encryptedBase64 = call.getString("encrypted"),
              let combined = Data(base64Encoded: encryptedBase64) else {
            call.reject("Missing sessionAlias or encrypted data")
            return
        }

        do {
            let keyData = try loadKeyFromKeychain(tag: "\(sessionKeyTagPrefix).\(sessionAlias)")
            let symmetricKey = SymmetricKey(data: keyData)

            guard combined.count >= 12 + 16 else {
                call.reject("Invalid encrypted data: too short")
                return
            }

            let iv = combined.prefix(12)
            let tag = combined.suffix(16)
            let ciphertext = combined.dropFirst(12).dropLast(16)

            let sealedBox = try AES.GCM.SealedBox(nonce: AES.GCM.Nonce(data: iv), ciphertext: ciphertext, tag: tag)
            let decryptedData = try AES.GCM.open(sealedBox, using: symmetricKey)
            let decrypted = String(data: decryptedData, encoding: .utf8) ?? ""

            call.resolve(["decrypted": decrypted])
        } catch {
            call.reject("Failed to decrypt: \(error.localizedDescription)")
        }
    }

    // MARK: - Keychain Operations

    private func saveToKeychain(account: String, data: [String: Any]) throws {
        let dataToSave = try JSONSerialization.data(withJSONObject: data)

        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: serviceName,
            kSecAttrAccount as String: account,
            kSecValueData as String: dataToSave,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]

        // Delete existing item
        SecItemDelete(query as CFDictionary)

        let status = SecItemAdd(query as CFDictionary, nil)
        guard status == errSecSuccess else {
            throw KeychainError(status: status)
        }
    }

    private func loadFromKeychain(account: String) throws -> Any? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: serviceName,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]

        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)

        guard status == errSecSuccess, let data = result as? Data else {
            if status == errSecItemNotFound {
                return nil
            }
            throw KeychainError(status: status)
        }

        return try JSONSerialization.jsonObject(with: data)
    }

    private func deleteFromKeychain(account: String) throws {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: serviceName,
            kSecAttrAccount as String: account
        ]

        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            throw KeychainError(status: status)
        }
    }

    // MARK: - Private Key Storage

    private func storeECPrivateKeyInKeychain(privateKeyJwk: String, tag: String) throws {
        // Parse JWK and extract private key components
        guard let jwkData = privateKeyJwk.data(using: .utf8),
              let jwk = try JSONSerialization.jsonObject(with: jwkData) as? [String: String],
              let d = jwk["d"],
              let dData = Data(base64URLEncoded: d) else {
            throw KeychainError.invalidKeyFormat
        }

        let attributes: [String: Any] = [
            kSecClass as String: kSecClassKey,
            kSecAttrKeyType as String: kSecAttrKeyTypeEC,
            kSecAttrKeyClass as String: kSecAttrKeyClassPrivate,
            kSecAttrApplicationTag as String: tag,
            kSecValueData as String: dData,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]

        // Delete existing
        let deleteQuery: [String: Any] = [
            kSecClass as String: kSecClassKey,
            kSecAttrApplicationTag as String: tag
        ]
        SecItemDelete(deleteQuery as CFDictionary)

        let status = SecItemAdd(attributes as CFDictionary, nil)
        guard status == errSecSuccess else {
            throw KeychainError(status: status)
        }
    }

    private func loadPrivateKeyFromKeychain(tag: String) throws -> SecKey {
        let query: [String: Any] = [
            kSecClass as String: kSecClassKey,
            kSecAttrApplicationTag as String: tag,
            kSecAttrKeyClass as String: kSecAttrKeyClassPrivate,
            kSecReturnRef as String: true
        ]

        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)

        guard status == errSecSuccess, let key = result as? SecKey else {
            throw KeychainError(status: status)
        }

        return key
    }

    // MARK: - Key Generation

    private func generateECPrivateKey(tag: String) throws -> SecKey {
        let attributes: [String: Any] = [
            kSecAttrKeyType as String: kSecAttrKeyTypeEC,
            kSecAttrKeySizeInBits as String: 256,
            kSecAttrKeyClass as String: kSecAttrKeyClassPrivate,
            kSecAttrApplicationTag as String: tag,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]

        var error: Unmanaged<CFError>?
        guard let privateKey = SecKeyCreateRandomKey(attributes as CFDictionary, &error) else {
            if let error = error?.takeRetainedValue() {
                throw error
            }
            throw KeychainError.keyGenerationFailed
        }

        return privateKey
    }

    private func getPublicKey(from privateKey: SecKey) throws -> SecKey {
        guard let publicKey = SecKeyCopyPublicKey(privateKey) else {
            throw KeychainError.publicKeyExtractionFailed
        }
        return publicKey
    }

    // MARK: - Signing

    private func signData(_ data: Data, with privateKey: SecKey) throws -> Data {
        let algorithm = SecKeyAlgorithm.ecdsaSignatureMessageX962SHA256
        guard SecKeyIsAlgorithmSupported(privateKey, .sign, algorithm) else {
            throw KeychainError.algorithmNotSupported
        }

        var error: Unmanaged<CFError>?
        guard let signature = SecKeyCreateSignature(privateKey, algorithm, data as CFData, &error) as Data? else {
            if let error = error?.takeRetainedValue() {
                throw error
            }
            throw KeychainError.signingFailed
        }

        return signature
    }

    // MARK: - Verification

    private func verifySignature(_ data: Data, signature: Data, publicKey: SecKey) throws -> Bool {
        let algorithm = SecKeyAlgorithm.ecdsaSignatureMessageX962SHA256
        guard SecKeyIsAlgorithmSupported(publicKey, .verify, algorithm) else {
            throw KeychainError.algorithmNotSupported
        }

        var error: Unmanaged<CFError>?
        let verified = SecKeyVerifySignature(publicKey, algorithm, data as CFData, signature as CFData, &error)

        if let error = error?.takeRetainedValue() {
            throw error
        }

        return verified
    }

    // MARK: - JWK Export/Import

    private func exportPublicKeyAsJwk(_ publicKey: SecKey) throws -> String {
        var error: Unmanaged<CFError>?
        guard let publicKeyData = SecKeyCopyExternalRepresentation(publicKey, &error) as Data? else {
            if let error = error?.takeRetainedValue() {
                throw error
            }
            throw KeychainError.publicKeyExportFailed
        }

        // P-256 public key is 65 bytes (0x04 + 32 bytes X + 32 bytes Y)
        guard publicKeyData.count == 65, publicKeyData[0] == 0x04 else {
            throw KeychainError.invalidKeyFormat
        }

        let x = publicKeyData.subdata(in: 1..<33)
        let y = publicKeyData.subdata(in: 33..<65)

        let xBase64 = x.base64URLEncodedString()
        let yBase64 = y.base64URLEncodedString()

        return "{\"kty\":\"EC\",\"crv\":\"P-256\",\"x\":\"\(xBase64)\",\"y\":\"\(yBase64)\"}"
    }

    private func importPublicKeyFromJwk(_ jwk: String) throws -> SecKey {
        guard let jwkData = jwk.data(using: .utf8),
              let jwkDict = try JSONSerialization.jsonObject(with: jwkData) as? [String: String],
              let xBase64 = jwkDict["x"],
              let yBase64 = jwkDict["y"],
              let xData = Data(base64URLEncoded: xBase64),
              let yData = Data(base64URLEncoded: yBase64) else {
            throw KeychainError.invalidKeyFormat
        }

        var keyData = Data()
        keyData.append(0x04) // Uncompressed point prefix
        keyData.append(xData)
        keyData.append(yData)

        let attributes: [String: Any] = [
            kSecAttrKeyType as String: kSecAttrKeyTypeEC,
            kSecAttrKeyClass as String: kSecAttrKeyClassPublic,
            kSecAttrKeySizeInBits as String: 256
        ]

        var error: Unmanaged<CFError>?
        guard let publicKey = SecKeyCreateWithData(keyData as CFData, attributes as CFDictionary, &error) else {
            if let error = error?.takeRetainedValue() {
                throw error
            }
            throw KeychainError.publicKeyImportFailed
        }

        return publicKey
    }
}

// MARK: - Supporting Types

enum KeychainError: Error {
    case status(OSStatus)
    case invalidKeyFormat
    case keyGenerationFailed
    case publicKeyExtractionFailed
    case algorithmNotSupported
    case signingFailed
    case publicKeyExportFailed
    case publicKeyImportFailed

    var localizedDescription: String {
        switch self {
        case .status(let status):
            return "Keychain error: \(status)"
        case .invalidKeyFormat:
            return "Invalid key format"
        case .keyGenerationFailed:
            return "Key generation failed"
        case .publicKeyExtractionFailed:
            return "Public key extraction failed"
        case .algorithmNotSupported:
            return "Algorithm not supported"
        case .signingFailed:
            return "Signing failed"
        case .publicKeyExportFailed:
            return "Public key export failed"
        case .publicKeyImportFailed:
            return "Public key import failed"
        }
    }
}

// MARK: - Data Extensions

extension Data {
    func base64URLEncodedString() -> String {
        return base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    init?(base64URLEncoded: String) {
        var base64 = base64URLEncoded
            .replacingOccurrences(of: "-", with: "+")
            .replacingOccurrences(of: "_", with: "/")

        // Add padding if needed
        let remainder = base64.count % 4
        if remainder > 0 {
            base64 += String(repeating: "=", count: 4 - remainder)
        }

        self.init(base64Encoded: base64)
    }
}