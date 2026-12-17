import Foundation
import Capacitor
import CoreBluetooth
import CryptoKit
import Security

/// iOS CoreBluetooth plugin implementing the PASIHAI-BT-V1 mutually-authenticated
/// P2P transport protocol (NIST P-256 ECDH + ECDSA-SHA256 P1363 + HKDF-SHA256 + AES-256-GCM)
/// backed by iOS Keychain (kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly).
@objc(PasihaiBluetoothPlugin)
public class PasihaiBluetoothPlugin: CAPPlugin, CBCentralManagerDelegate, CBPeripheralDelegate, CBPeripheralManagerDelegate {

    // MARK: - Protocol Constants

    private static let protocolVersion = "PASIHAI-BT-V1"
    private static let handshakeMaxSkewMs: Int64 = 5 * 60 * 1000
    private static let maxReconnectAttempts = 3
    private static let defaultChunkSize = 509

    private let pasihaiServiceUUID = CBUUID(string: "a1b2c3d4-e5f6-7890-abcd-ef1234567890")
    private let messageCharUUID = CBUUID(string: "a1b2c3d4-e5f6-7890-abcd-ef1234567891")
    private let ackCharUUID = CBUUID(string: "a1b2c3d4-e5f6-7890-abcd-ef1234567892")
    private let discoveryCharUUID = CBUUID(string: "a1b2c3d4-e5f6-7890-abcd-ef1234567893")
    private let deviceInfoCharUUID = CBUUID(string: "a1b2c3d4-e5f6-7890-abcd-ef1234567894")

    private let keychainService = "com.pasihai.bluetooth.identity"
    private let keychainEcdhAccount = "ecdh_p256_v1"
    private let keychainSigningAccount = "ecdsa_p256_v1"
    private let keychainDeviceIdAccount = "device_id_v1"
    private let trustedDevicesKey = "pasihai_bt_trusted_devices_v1"
    private let blockedDevicesKey = "pasihai_bt_blocked_devices_v1"

    // MARK: - CoreBluetooth State

    private var centralManager: CBCentralManager?
    private var peripheralManager: CBPeripheralManager?
    private var discoveredPeripherals: [CBPeripheral] = []
    private var connectedPeripheral: CBPeripheral?
    private var lastReconnectTarget: CBPeripheral?
    private var characteristics: [CBUUID: CBCharacteristic] = [:]

    private var currentState = "disconnected"
    private var isManualDisconnect = false
    private var reconnectAttempts = 0
    private var reconnectWorkItem: DispatchWorkItem?
    private var scanWorkItem: DispatchWorkItem?

    private var initializeCall: CAPPluginCall?
    private var scanCall: CAPPluginCall?
    private var connectCall: CAPPluginCall?
    private var messageHandlerCall: CAPPluginCall?
    private var disconnectHandlerCall: CAPPluginCall?
    private var errorHandlerCall: CAPPluginCall?

    private var pendingMessages: [String: CAPPluginCall] = [:]
    private var receivedMessageIds = Set<String>()
    private var acknowledgedIds = Set<String>()

    // MARK: - Cryptographic Identity & Session State

    private var cachedDeviceId: String?
    private var ecdhPrivateKey: P256.KeyAgreement.PrivateKey?
    private var signingPrivateKey: P256.Signing.PrivateKey?
    private var secureSessionVerified = false
    private var activeSessionKey: SymmetricKey?
    private var pendingSessionKey: SymmetricKey?
    private var activePeerDeviceId: String?
    private var pendingLocalChallenge: String?
    private var pendingRemoteChallenge: String?
    private var pendingPeerDeviceId: String?
    private var pendingPeerName: String?
    private var pendingPeerEcdhJwk: String?
    private var pendingPeerSigningJwk: String?
    private var pendingPeerSigningKey: P256.Signing.PublicKey?
    private var txSeq: Int64 = 0
    private var lastRxSeq: Int64 = -1

    // MARK: - Lifecycle

    public override func load() {
        _ = ensureIdentity()
    }

    deinit {
        isManualDisconnect = true
        performDisconnect(reason: "deinit", notify: false)
    }

    private func ensureManagers() {
        if centralManager == nil {
            centralManager = CBCentralManager(delegate: self, queue: .main)
        }
        if peripheralManager == nil {
            peripheralManager = CBPeripheralManager(delegate: self, queue: .main)
        }
    }

    private func updateState(_ next: String) {
        currentState = next
    }

    private func nowMs() -> Int64 {
        return Int64(Date().timeIntervalSince1970 * 1000.0)
    }

    // MARK: - Plugin Methods

    @objc func isSupported(_ call: CAPPluginCall) {
        call.resolve(["supported": true])
    }

    @objc func getState(_ call: CAPPluginCall) {
        call.resolve(["state": currentState])
    }

    @objc func initialize(_ call: CAPPluginCall) {
        let identityReady = ensureIdentity()
        ensureManagers()
        guard let central = centralManager else {
            call.reject("Bluetooth manager unavailable")
            return
        }
        switch central.state {
        case .poweredOn:
            call.resolve(["initialized": true, "identityReady": identityReady])
        case .unknown, .resetting:
            initializeCall?.reject("Superseded by another initialize request")
            initializeCall = call
        case .unsupported:
            call.reject("Bluetooth Low Energy is not supported on this device")
        case .unauthorized:
            call.reject("Bluetooth permission is not authorized")
        case .poweredOff:
            call.reject("Bluetooth is powered off")
        @unknown default:
            call.reject("Bluetooth not available")
        }
    }

    @objc func getDeviceIdentity(_ call: CAPPluginCall) {
        guard ensureIdentity(),
              let ecdh = ecdhPrivateKey,
              let signing = signingPrivateKey else {
            call.reject("Unable to initialize secure Bluetooth device identity.")
            return
        }
        let pubJwk = exportPublicKeyJwk(ecdh.publicKey.rawRepresentation)
        let sigJwk = exportPublicKeyJwk(signing.publicKey.rawRepresentation)
        call.resolve([
            "ready": true,
            "protocolVersion": Self.protocolVersion,
            "deviceId": getDeviceId(),
            "publicKey": pubJwk,
            "signingPublicKey": sigJwk,
            "fingerprint": computeFingerprint(ecdhJwk: pubJwk, signingJwk: sigJwk)
        ])
    }

    @objc func getTrustedDevices(_ call: CAPPluginCall) {
        let map = loadTrustedMap()
        call.resolve(["devices": Array(map.values)])
    }

    @objc func setDeviceTrustLevel(_ call: CAPPluginCall) {
        guard let deviceId = call.getString("deviceId"),
              let level = call.getInt("trustLevel"),
              (0...3).contains(level) else {
            call.reject("Valid deviceId and trustLevel (0-3) are required.")
            return
        }
        var map = loadTrustedMap()
        guard var entry = map[deviceId] else {
            call.reject("Trusted device not found.")
            return
        }
        entry["trustLevel"] = level
        map[deviceId] = entry
        saveTrustedMap(map)
        call.resolve(["deviceId": deviceId, "trustLevel": level])
    }

    @objc func removeTrustedDevice(_ call: CAPPluginCall) {
        guard let deviceId = call.getString("deviceId") else {
            call.reject("deviceId is required.")
            return
        }
        var map = loadTrustedMap()
        let removed = map.removeValue(forKey: deviceId) != nil
        if removed { saveTrustedMap(map) }
        call.resolve(["removed": removed])
    }

    @objc func blockDevice(_ call: CAPPluginCall) {
        guard let deviceId = call.getString("deviceId"), !deviceId.isEmpty else {
            call.reject("deviceId is required.")
            return
        }
        var blocked = loadBlockedSet()
        blocked.insert(deviceId)
        saveBlockedSet(blocked)
        var map = loadTrustedMap()
        if map.removeValue(forKey: deviceId) != nil { saveTrustedMap(map) }
        if deviceId == activePeerDeviceId || deviceId == pendingPeerDeviceId {
            isManualDisconnect = true
            performDisconnect(reason: "blocked", notify: true)
        }
        call.resolve(["blocked": true])
    }

    @objc func unblockDevice(_ call: CAPPluginCall) {
        guard let deviceId = call.getString("deviceId"), !deviceId.isEmpty else {
            call.reject("deviceId is required.")
            return
        }
        var blocked = loadBlockedSet()
        blocked.remove(deviceId)
        saveBlockedSet(blocked)
        call.resolve(["blocked": false])
    }

    @objc func scanForDevices(_ call: CAPPluginCall) {
        ensureManagers()
        guard let central = centralManager, central.state == .poweredOn else {
            call.reject("Bluetooth not available or disabled")
            return
        }
        let duration = max(1000, min(60000, call.getInt("duration") ?? 15000))
        scanWorkItem?.cancel()
        scanCall?.reject("Superseded by a new scan request")
        scanCall = call
        discoveredPeripherals.removeAll()
        updateState("scanning")

        central.scanForPeripherals(withServices: [pasihaiServiceUUID], options: [
            CBCentralManagerScanOptionAllowDuplicatesKey: false
        ])

        let work = DispatchWorkItem { [weak self] in
            guard let self = self else { return }
            self.centralManager?.stopScan()
            if self.currentState == "scanning" {
                self.updateState(self.connectedPeripheral != nil ? (self.secureSessionVerified ? "paired" : "connected") : "disconnected")
            }
            let devices = self.discoveredPeripherals.map { peripheral -> [String: Any] in
                [
                    "id": peripheral.identifier.uuidString,
                    "deviceId": peripheral.identifier.uuidString,
                    "name": peripheral.name ?? "Unknown Device",
                    "rssi": 0
                ]
            }
            self.scanCall?.resolve(["devices": devices])
            self.scanCall = nil
            self.scanWorkItem = nil
        }
        scanWorkItem = work
        DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(duration), execute: work)
    }

    @objc func stopScan(_ call: CAPPluginCall) {
        scanWorkItem?.cancel()
        scanWorkItem = nil
        centralManager?.stopScan()
        if currentState == "scanning" {
            updateState(connectedPeripheral != nil ? (secureSessionVerified ? "paired" : "connected") : "disconnected")
        }
        scanCall?.resolve(["devices": []])
        scanCall = nil
        call.resolve()
    }

    @objc func connect(_ call: CAPPluginCall) {
        guard ensureIdentity() else {
            call.reject("Secure PasiHai device identity is not configured; Bluetooth connection is blocked.")
            return
        }
        guard let deviceId = call.getString("deviceId"), let uuid = UUID(uuidString: deviceId) else {
            call.reject("Valid deviceId UUID required")
            return
        }
        ensureManagers()
        guard let central = centralManager, central.state == .poweredOn else {
            call.reject("Bluetooth not available or disabled")
            return
        }
        if currentState == "connecting" {
            call.reject("Already connecting")
            return
        }

        reconnectWorkItem?.cancel()
        reconnectWorkItem = nil
        isManualDisconnect = false
        reconnectAttempts = 0
        clearSecureSession()
        connectCall = call
        updateState("connecting")

        let target: CBPeripheral? = central.retrievePeripherals(withIdentifiers: [uuid]).first
            ?? discoveredPeripherals.first(where: { $0.identifier == uuid })

        guard let peripheral = target else {
            updateState("disconnected")
            connectCall = nil
            call.reject("Device not found")
            return
        }

        lastReconnectTarget = peripheral
        peripheral.delegate = self
        central.connect(peripheral, options: nil)
    }

    @objc func disconnect(_ call: CAPPluginCall) {
        isManualDisconnect = true
        performDisconnect(reason: "manual", notify: false)
        call.resolve()
    }

    @objc func sendMessage(_ call: CAPPluginCall) {
        guard secureSessionVerified,
              let sessionKey = activeSessionKey,
              let peerId = activePeerDeviceId,
              ensureIdentity() else {
            call.reject("Secure PasiHai peer verification is unavailable; Bluetooth message was not sent.")
            return
        }
        guard (currentState == "connected" || currentState == "paired"),
              let peripheral = connectedPeripheral,
              characteristics[messageCharUUID] != nil else {
            call.reject("Not connected")
            return
        }
        guard let messageJson = call.getString("message"),
              let plaintext = messageJson.data(using: .utf8) else {
            call.reject("Message required")
            return
        }

        let messageId = call.getString("messageId") ?? "msg_\(nowMs())"
        txSeq += 1
        let seq = txSeq
        let aad = Data("PASIHAI-BT-MSG|\(getDeviceId())|\(peerId)|\(messageId)|\(seq)".utf8)

        guard let sealed = try? AES.GCM.seal(plaintext, using: sessionKey, authenticating: aad),
              let combined = sealed.combined else {
            call.reject("Failed to encrypt Bluetooth message.")
            return
        }

        let envelope: [String: Any] = [
            "type": "message",
            "v": Self.protocolVersion,
            "messageId": messageId,
            "seq": seq,
            "payload": base64UrlEncode(combined)
        ]
        guard let wireData = try? JSONSerialization.data(withJSONObject: envelope, options: []) else {
            call.reject("Failed to encode Bluetooth envelope.")
            return
        }

        pendingMessages[messageId] = call
        let maxLen = max(20, min(Self.defaultChunkSize, peripheral.maximumWriteValueLength(for: .withResponse)))
        var chunks: [Data] = []
        var offset = 0
        while offset < wireData.count {
            let end = min(offset + maxLen, wireData.count)
            chunks.append(wireData.subdata(in: offset..<end))
            offset = end
        }
        sendChunks(messageId: messageId, chunks: chunks, index: 0)
    }

    private func sendChunks(messageId: String, chunks: [Data], index: Int) {
        guard index < chunks.count else {
            DispatchQueue.main.asyncAfter(deadline: .now() + .seconds(10)) { [weak self] in
                guard let self = self else { return }
                if !self.acknowledgedIds.contains(messageId),
                   let pendingCall = self.pendingMessages.removeValue(forKey: messageId) {
                    pendingCall.reject("ACK timeout")
                }
            }
            return
        }
        guard let peripheral = connectedPeripheral,
              let characteristic = characteristics[messageCharUUID] else {
            if let pendingCall = pendingMessages.removeValue(forKey: messageId) {
                pendingCall.reject("Characteristic unavailable")
            }
            return
        }
        peripheral.writeValue(chunks[index], for: characteristic, type: .withResponse)
        DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(50)) { [weak self] in
            self?.sendChunks(messageId: messageId, chunks: chunks, index: index + 1)
        }
    }

    @objc func setMessageHandler(_ call: CAPPluginCall) {
        call.keepAlive = true
        messageHandlerCall = call
    }

    @objc func setDisconnectHandler(_ call: CAPPluginCall) {
        call.keepAlive = true
        disconnectHandlerCall = call
    }

    @objc func setErrorHandler(_ call: CAPPluginCall) {
        call.keepAlive = true
        errorHandlerCall = call
    }

    @objc func getConnectionInfo(_ call: CAPPluginCall) {
        var info: [String: Any] = [
            "state": currentState,
            "connected": currentState == "connected" || currentState == "paired",
            "paired": currentState == "paired",
            "secureSessionVerified": secureSessionVerified,
            "identityReady": ensureIdentity(),
            "supported": true
        ]
        if let peripheral = connectedPeripheral {
            info["deviceId"] = peripheral.identifier.uuidString
            info["deviceName"] = peripheral.name ?? "Unknown Device"
        }
        if let peerId = activePeerDeviceId {
            info["peerDeviceId"] = peerId
        }
        call.resolve(info)
    }

    // MARK: - CBCentralManagerDelegate

    public func centralManagerDidUpdateState(_ central: CBCentralManager) {
        if let pendingInit = initializeCall {
            initializeCall = nil
            if central.state == .poweredOn {
                pendingInit.resolve(["initialized": true, "identityReady": ensureIdentity()])
            } else {
                pendingInit.reject("Bluetooth not available (state \(central.state.rawValue))")
            }
        }
        if central.state == .poweredOff || central.state == .unauthorized || central.state == .unsupported {
            isManualDisconnect = true
            performDisconnect(reason: "bluetooth_unavailable", notify: true)
        }
    }

    public func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
        if !discoveredPeripherals.contains(where: { $0.identifier == peripheral.identifier }) {
            discoveredPeripherals.append(peripheral)
            notifyListeners("bluetoothDeviceDiscovered", data: [
                "id": peripheral.identifier.uuidString,
                "deviceId": peripheral.identifier.uuidString,
                "name": peripheral.name ?? "Unknown Device",
                "rssi": RSSI.intValue
            ])
        }
    }

    public func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        connectedPeripheral = peripheral
        lastReconnectTarget = peripheral
        peripheral.delegate = self
        characteristics.removeAll()
        peripheral.discoverServices([pasihaiServiceUUID])
    }

    public func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        clearSecureSession()
        connectedPeripheral = nil
        updateState("disconnected")
        let reason = error?.localizedDescription ?? "Connection failed"
        connectCall?.reject(reason)
        connectCall = nil
        notifyListeners("bluetoothConnectionFailed", data: ["error": reason])
        scheduleReconnectIfNeeded(peripheral: peripheral)
    }

    public func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        let reason = error?.localizedDescription ?? (isManualDisconnect ? "manual" : "disconnected")
        handleDisconnect(reason: reason, disconnectedPeripheral: peripheral)
    }

    // MARK: - CBPeripheralDelegate

    public func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        guard error == nil, let services = peripheral.services,
              let service = services.first(where: { $0.uuid == pasihaiServiceUUID }) else {
            failHandshake("PasiHai service not found")
            return
        }
        peripheral.discoverCharacteristics([messageCharUUID, ackCharUUID, discoveryCharUUID, deviceInfoCharUUID], for: service)
    }

    public func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        guard error == nil, let chars = service.characteristics else {
            failHandshake("Failed to discover PasiHai characteristics")
            return
        }
        for ch in chars {
            characteristics[ch.uuid] = ch
            if ch.uuid == messageCharUUID || ch.uuid == ackCharUUID {
                peripheral.setNotifyValue(true, for: ch)
            }
        }
        guard ensureIdentity(), !getPublicKey().isEmpty, !getSigningPublicKey().isEmpty else {
            failHandshake("Secure PasiHai device identity is not configured; refusing Bluetooth pairing.")
            return
        }
        secureSessionVerified = false
        updateState("connecting")
        exchangeDeviceInfo()
    }

    public func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard error == nil,
              let data = characteristic.value,
              let packet = (try? JSONSerialization.jsonObject(with: data, options: [])) as? [String: Any],
              let type = packet["type"] as? String else {
            return
        }
        switch type {
        case "handshake":
            handleHandshake(packet)
        case "handshake_response":
            handleHandshakeResponse(packet)
        case "handshake_confirm":
            handleHandshakeConfirm(packet)
        case "message":
            handleIncomingMessage(packet)
        case "ack":
            handleAck(packet)
        case "ping":
            if secureSessionVerified, let msgId = packet["messageId"] as? String {
                sendPacket(["type": "pong", "messageId": msgId, "timestamp": nowMs()])
            }
        case "disconnect":
            isManualDisconnect = true
            let reason = packet["reason"] as? String ?? "peer_disconnect"
            performDisconnect(reason: reason, notify: true)
        case "error":
            let err = packet["error"] as? String ?? "Peer error"
            errorHandlerCall?.resolve(["error": err])
            notifyListeners("bluetoothError", data: ["error": err])
        default:
            break
        }
    }

    // MARK: - CBPeripheralManagerDelegate

    public func peripheralManagerDidUpdateState(_ peripheral: CBPeripheralManager) {
        if peripheral.state == .poweredOn {
            setupPeripheralServices()
        }
    }

    // MARK: - PASIHAI-BT-V1 Handshake

    private func exchangeDeviceInfo() {
        guard ensureIdentity(),
              let target = characteristics[deviceInfoCharUUID] ?? characteristics[messageCharUUID],
              let peripheral = connectedPeripheral else {
            failHandshake("Handshake characteristic unavailable")
            return
        }
        clearSecureSession()
        guard let challenge = randomChallenge() else {
            failHandshake("Unable to generate handshake challenge")
            return
        }
        pendingLocalChallenge = challenge
        let hello: [String: Any] = [
            "type": "handshake",
            "v": Self.protocolVersion,
            "deviceId": getDeviceId(),
            "deviceName": "PasiHai Device",
            "publicKey": getPublicKey(),
            "signingPublicKey": getSigningPublicKey(),
            "challenge": challenge,
            "timestamp": nowMs()
        ]
        writePacket(hello, to: target, peripheral: peripheral)
    }

    private func handleHandshake(_ packet: [String: Any]) {
        guard ensureIdentity(),
              let ecdh = ecdhPrivateKey,
              let signing = signingPrivateKey else {
            failHandshake("Secure PasiHai device identity is not configured.")
            return
        }
        guard let peerId = packet["deviceId"] as? String, !peerId.isEmpty, peerId != getDeviceId(),
              (packet["v"] as? String) == Self.protocolVersion,
              let peerEcdhRaw = packet["publicKey"] as? String,
              let peerSigningRaw = packet["signingPublicKey"] as? String,
              let initChallenge = packet["challenge"] as? String, initChallenge.count >= 32,
              let ts = int64Value(packet["timestamp"]), isTimestampFresh(ts) else {
            failHandshake("Invalid or stale Bluetooth handshake request.")
            return
        }
        if isDeviceBlocked(peerId) {
            sendError("Device blocked")
            failHandshake("Peer device is blocked.")
            return
        }
        guard let peerEcdh = importEcdhPublicKey(peerEcdhRaw),
              let peerSigning = importSigningPublicKey(peerSigningRaw),
              let respChallenge = randomChallenge() else {
            failHandshake("Invalid peer public key.")
            return
        }
        let canonicalEcdh = exportPublicKeyJwk(peerEcdh.rawRepresentation)
        let canonicalSigning = exportPublicKeyJwk(peerSigning.rawRepresentation)
        guard matchesPinnedSigningKey(peerId: peerId, candidateSigningJwk: canonicalSigning) else {
            sendError("Identity key mismatch")
            failHandshake("Peer signing key does not match previously pinned key.")
            return
        }

        clearSecureSession()
        let tsNow = nowMs()
        let myEcdhJwk = exportPublicKeyJwk(ecdh.publicKey.rawRepresentation)
        let transcript = "\(Self.protocolVersion)|RESP|\(initChallenge)|\(getDeviceId())|\(peerId)|\(myEcdhJwk)|\(respChallenge)|\(tsNow)"
        guard let sig = try? signing.signature(for: Data(transcript.utf8)),
              let derived = deriveSessionKey(peerEcdh: peerEcdh, initiatorChallenge: initChallenge, responderChallenge: respChallenge, peerDeviceId: peerId) else {
            failHandshake("Failed to compute handshake response.")
            return
        }

        pendingPeerDeviceId = peerId
        pendingPeerName = packet["deviceName"] as? String ?? "PasiHai Device"
        pendingPeerEcdhJwk = canonicalEcdh
        pendingPeerSigningJwk = canonicalSigning
        pendingPeerSigningKey = peerSigning
        pendingRemoteChallenge = initChallenge
        pendingLocalChallenge = respChallenge
        pendingSessionKey = derived

        sendPacket([
            "type": "handshake_response",
            "v": Self.protocolVersion,
            "deviceId": getDeviceId(),
            "deviceName": "PasiHai Device",
            "publicKey": myEcdhJwk,
            "signingPublicKey": exportPublicKeyJwk(signing.publicKey.rawRepresentation),
            "challenge": respChallenge,
            "signature": base64UrlEncode(sig.rawRepresentation),
            "timestamp": tsNow
        ])
    }

    private func handleHandshakeResponse(_ packet: [String: Any]) {
        guard ensureIdentity(),
              let ecdh = ecdhPrivateKey,
              let signing = signingPrivateKey,
              let initChallenge = pendingLocalChallenge else {
            failHandshake("Unexpected Bluetooth handshake response.")
            return
        }
        guard let peerId = packet["deviceId"] as? String, !peerId.isEmpty, peerId != getDeviceId(),
              (packet["v"] as? String) == Self.protocolVersion,
              let peerEcdhRaw = packet["publicKey"] as? String,
              let peerSigningRaw = packet["signingPublicKey"] as? String,
              let respChallenge = packet["challenge"] as? String, respChallenge.count >= 32,
              let sigB64 = packet["signature"] as? String,
              let ts = int64Value(packet["timestamp"]), isTimestampFresh(ts) else {
            failHandshake("Invalid or stale Bluetooth handshake response.")
            return
        }
        if isDeviceBlocked(peerId) {
            sendError("Device blocked")
            failHandshake("Peer device is blocked.")
            return
        }
        guard let peerEcdh = importEcdhPublicKey(peerEcdhRaw),
              let peerSigning = importSigningPublicKey(peerSigningRaw),
              let sigBytes = base64UrlDecode(sigB64),
              let parsedSig = try? P256.Signing.ECDSASignature(rawRepresentation: sigBytes) else {
            failHandshake("Invalid peer key or signature encoding.")
            return
        }
        let canonicalEcdh = exportPublicKeyJwk(peerEcdh.rawRepresentation)
        let canonicalSigning = exportPublicKeyJwk(peerSigning.rawRepresentation)
        guard matchesPinnedSigningKey(peerId: peerId, candidateSigningJwk: canonicalSigning) else {
            sendError("Identity key mismatch")
            failHandshake("Peer signing key does not match previously pinned key.")
            return
        }
        let expected = "\(Self.protocolVersion)|RESP|\(initChallenge)|\(peerId)|\(getDeviceId())|\(canonicalEcdh)|\(respChallenge)|\(ts)"
        guard peerSigning.isValidSignature(parsedSig, for: Data(expected.utf8)) else {
            sendError("Invalid signature")
            failHandshake("Peer handshake signature verification failed.")
            return
        }
        guard let derived = deriveSessionKey(peerEcdh: peerEcdh, initiatorChallenge: initChallenge, responderChallenge: respChallenge, peerDeviceId: peerId) else {
            failHandshake("Failed to derive Bluetooth session key.")
            return
        }

        let tsNow = nowMs()
        let myEcdhJwk = exportPublicKeyJwk(ecdh.publicKey.rawRepresentation)
        let confirmTranscript = "\(Self.protocolVersion)|CONF|\(respChallenge)|\(getDeviceId())|\(peerId)|\(myEcdhJwk)|\(initChallenge)|\(tsNow)"
        guard let confirmSig = try? signing.signature(for: Data(confirmTranscript.utf8)) else {
            failHandshake("Failed to sign handshake confirmation.")
            return
        }

        sendPacket([
            "type": "handshake_confirm",
            "v": Self.protocolVersion,
            "deviceId": getDeviceId(),
            "signature": base64UrlEncode(confirmSig.rawRepresentation),
            "timestamp": tsNow
        ])

        let trustLevel = addTrustedDevice(peerId, packet["deviceName"] as? String ?? "PasiHai Device", canonicalEcdh, canonicalSigning, 1)
        activateVerifiedSession(peerId: peerId, sessionKey: derived, trustLevel: trustLevel)
    }

    private func handleHandshakeConfirm(_ packet: [String: Any]) {
        guard ensureIdentity(),
              let derived = pendingSessionKey,
              let peerSigning = pendingPeerSigningKey,
              let respChallenge = pendingLocalChallenge,
              let initChallenge = pendingRemoteChallenge,
              let expectedPeerId = pendingPeerDeviceId,
              let peerEcdhJwk = pendingPeerEcdhJwk,
              let peerSigningJwk = pendingPeerSigningJwk else {
            failHandshake("Unexpected Bluetooth handshake confirmation.")
            return
        }
        guard (packet["deviceId"] as? String) == expectedPeerId,
              (packet["v"] as? String) == Self.protocolVersion,
              let sigB64 = packet["signature"] as? String,
              let ts = int64Value(packet["timestamp"]), isTimestampFresh(ts),
              let sigBytes = base64UrlDecode(sigB64),
              let parsedSig = try? P256.Signing.ECDSASignature(rawRepresentation: sigBytes) else {
            failHandshake("Invalid or stale Bluetooth handshake confirmation.")
            return
        }
        let expected = "\(Self.protocolVersion)|CONF|\(respChallenge)|\(expectedPeerId)|\(getDeviceId())|\(peerEcdhJwk)|\(initChallenge)|\(ts)"
        guard peerSigning.isValidSignature(parsedSig, for: Data(expected.utf8)) else {
            sendError("Invalid confirmation signature")
            failHandshake("Peer confirmation signature verification failed.")
            return
        }
        let trustLevel = addTrustedDevice(expectedPeerId, pendingPeerName ?? "PasiHai Device", peerEcdhJwk, peerSigningJwk, 1)
        activateVerifiedSession(peerId: expectedPeerId, sessionKey: derived, trustLevel: trustLevel)
    }

    private func activateVerifiedSession(peerId: String, sessionKey: SymmetricKey, trustLevel: Int) {
        activeSessionKey = sessionKey
        activePeerDeviceId = peerId
        secureSessionVerified = true
        pendingSessionKey = nil
        pendingLocalChallenge = nil
        pendingRemoteChallenge = nil
        pendingPeerDeviceId = nil
        pendingPeerName = nil
        pendingPeerEcdhJwk = nil
        pendingPeerSigningJwk = nil
        pendingPeerSigningKey = nil
        txSeq = 0
        lastRxSeq = -1
        reconnectAttempts = 0
        updateState("paired")

        notifyListeners("bluetoothPaired", data: [
            "deviceId": peerId,
            "trustLevel": trustLevel,
            "protocolVersion": Self.protocolVersion
        ])
        var connection: [String: Any] = [
            "connected": true,
            "paired": true,
            "secureSessionVerified": true,
            "peerDeviceId": peerId
        ]
        if let peripheral = connectedPeripheral {
            connection["deviceId"] = peripheral.identifier.uuidString
            connection["deviceName"] = peripheral.name ?? "Unknown Device"
        }
        connectCall?.resolve(connection)
        connectCall = nil
        notifyListeners("bluetoothConnected", data: connection)
    }

    private func failHandshake(_ reason: String) {
        clearSecureSession()
        isManualDisconnect = true
        connectCall?.reject(reason)
        connectCall = nil
        notifyListeners("bluetoothConnectionFailed", data: ["error": reason])
        performDisconnect(reason: reason, notify: false)
    }

    // MARK: - Encrypted Data Plane

    private func handleIncomingMessage(_ packet: [String: Any]) {
        guard secureSessionVerified,
              let sessionKey = activeSessionKey,
              let peerId = activePeerDeviceId else {
            return
        }
        guard let messageId = packet["messageId"] as? String,
              let payloadB64 = packet["payload"] as? String,
              let seq = int64Value(packet["seq"]), seq > 0 else {
            return
        }
        if receivedMessageIds.contains(messageId) {
            sendPacket(["type": "ack", "messageId": messageId, "timestamp": nowMs()])
            return
        }
        guard seq > lastRxSeq else { return }

        let aad = Data("PASIHAI-BT-MSG|\(peerId)|\(getDeviceId())|\(messageId)|\(seq)".utf8)
        guard let combined = base64UrlDecode(payloadB64),
              let sealedBox = try? AES.GCM.SealedBox(combined: combined),
              let plaintextData = try? AES.GCM.open(sealedBox, using: sessionKey, authenticating: aad),
              let plaintext = String(data: plaintextData, encoding: .utf8) else {
            sendError("Authentication failed")
            return
        }

        lastRxSeq = seq
        receivedMessageIds.insert(messageId)
        if receivedMessageIds.count > 1000, let first = receivedMessageIds.first {
            receivedMessageIds.remove(first)
        }
        updateDeviceLastSeen(peerId)
        sendPacket(["type": "ack", "messageId": messageId, "timestamp": nowMs()])

        let delivered: [String: Any] = [
            "type": "message",
            "messageId": messageId,
            "seq": seq,
            "senderDeviceId": peerId,
            "message": plaintext,
            "verified": true,
            "timestamp": nowMs()
        ]
        if let handler = messageHandlerCall {
            handler.resolve(delivered)
        } else {
            notifyListeners("bluetoothMessageReceived", data: delivered)
        }
    }

    private func handleAck(_ packet: [String: Any]) {
        guard let messageId = packet["messageId"] as? String else { return }
        acknowledgedIds.insert(messageId)
        if let pendingCall = pendingMessages.removeValue(forKey: messageId) {
            pendingCall.resolve(["acked": true, "messageId": messageId])
        }
    }

    private func sendPacket(_ packet: [String: Any]) {
        guard let peripheral = connectedPeripheral,
              let ch = characteristics[messageCharUUID] else { return }
        writePacket(packet, to: ch, peripheral: peripheral)
    }

    private func writePacket(_ packet: [String: Any], to characteristic: CBCharacteristic, peripheral: CBPeripheral) {
        guard let data = try? JSONSerialization.data(withJSONObject: packet, options: []) else { return }
        peripheral.writeValue(data, for: characteristic, type: .withResponse)
    }

    private func sendError(_ error: String) {
        sendPacket(["type": "error", "error": error, "timestamp": nowMs()])
    }

    // MARK: - Disconnect & Reconnect

    private func performDisconnect(reason: String, notify: Bool) {
        reconnectWorkItem?.cancel()
        reconnectWorkItem = nil
        if let peripheral = connectedPeripheral {
            centralManager?.cancelPeripheralConnection(peripheral)
        }
        clearSecureSession()
        connectedPeripheral = nil
        characteristics.removeAll()
        rejectAllPendingMessages("Bluetooth disconnected: \(reason)")
        receivedMessageIds.removeAll()
        acknowledgedIds.removeAll()
        reconnectAttempts = 0
        updateState("disconnected")
        connectCall?.reject("Bluetooth disconnected before connection completed.")
        connectCall = nil
        if isManualDisconnect {
            lastReconnectTarget = nil
        }
        if notify {
            disconnectHandlerCall?.resolve(["reason": reason])
            notifyListeners("bluetoothDisconnected", data: ["reason": reason])
        }
    }

    private func handleDisconnect(reason: String, disconnectedPeripheral: CBPeripheral) {
        let targetForReconnect = isManualDisconnect ? nil : (lastReconnectTarget ?? disconnectedPeripheral)
        clearSecureSession()
        connectedPeripheral = nil
        characteristics.removeAll()
        rejectAllPendingMessages("Bluetooth disconnected: \(reason)")
        updateState("disconnected")
        connectCall?.reject("Bluetooth disconnected during connection: \(reason)")
        connectCall = nil
        disconnectHandlerCall?.resolve(["reason": reason])
        notifyListeners("bluetoothDisconnected", data: ["reason": reason])

        if let target = targetForReconnect {
            scheduleReconnectIfNeeded(peripheral: target)
        }
    }

    private func scheduleReconnectIfNeeded(peripheral: CBPeripheral) {
        guard !isManualDisconnect,
              reconnectAttempts < Self.maxReconnectAttempts,
              let central = centralManager,
              central.state == .poweredOn else {
            return
        }
        reconnectWorkItem?.cancel()
        reconnectAttempts += 1
        let delaySeconds = 5 * reconnectAttempts
        let work = DispatchWorkItem { [weak self] in
            guard let self = self,
                  !self.isManualDisconnect,
                  self.currentState == "disconnected",
                  let central = self.centralManager,
                  central.state == .poweredOn else {
                return
            }
            self.updateState("connecting")
            peripheral.delegate = self
            central.connect(peripheral, options: nil)
        }
        reconnectWorkItem = work
        DispatchQueue.main.asyncAfter(deadline: .now() + .seconds(delaySeconds), execute: work)
    }

    private func rejectAllPendingMessages(_ reason: String) {
        let calls = pendingMessages.values
        pendingMessages.removeAll()
        for call in calls {
            call.reject(reason)
        }
    }

    private func clearSecureSession() {
        secureSessionVerified = false
        activeSessionKey = nil
        pendingSessionKey = nil
        activePeerDeviceId = nil
        pendingLocalChallenge = nil
        pendingRemoteChallenge = nil
        pendingPeerDeviceId = nil
        pendingPeerName = nil
        pendingPeerEcdhJwk = nil
        pendingPeerSigningJwk = nil
        pendingPeerSigningKey = nil
        txSeq = 0
        lastRxSeq = -1
    }

    // MARK: - Identity, Keychain & Trust Store

    @discardableResult
    private func ensureIdentity() -> Bool {
        if ecdhPrivateKey != nil && signingPrivateKey != nil && cachedDeviceId != nil {
            return true
        }
        _ = getDeviceId()
        if ecdhPrivateKey == nil {
            if let raw = readKeychain(account: keychainEcdhAccount),
               let key = try? P256.KeyAgreement.PrivateKey(rawRepresentation: raw) {
                ecdhPrivateKey = key
            } else {
                let key = P256.KeyAgreement.PrivateKey()
                if saveKeychain(account: keychainEcdhAccount, data: key.rawRepresentation) {
                    ecdhPrivateKey = key
                }
            }
        }
        if signingPrivateKey == nil {
            if let raw = readKeychain(account: keychainSigningAccount),
               let key = try? P256.Signing.PrivateKey(rawRepresentation: raw) {
                signingPrivateKey = key
            } else {
                let key = P256.Signing.PrivateKey()
                if saveKeychain(account: keychainSigningAccount, data: key.rawRepresentation) {
                    signingPrivateKey = key
                }
            }
        }
        return ecdhPrivateKey != nil && signingPrivateKey != nil
    }

    private func getDeviceId() -> String {
        if let id = cachedDeviceId { return id }
        if let data = readKeychain(account: keychainDeviceIdAccount),
           let id = String(data: data, encoding: .utf8), !id.isEmpty {
            cachedDeviceId = id
            return id
        }
        let defaults = UserDefaults.standard
        let legacy = defaults.string(forKey: "pasihai_device_id") ?? UUID().uuidString
        let id = legacy.hasPrefix("device_") ? legacy : "device_\(legacy)"
        _ = saveKeychain(account: keychainDeviceIdAccount, data: Data(id.utf8))
        cachedDeviceId = id
        return id
    }

    private func getPublicKey() -> String {
        guard ensureIdentity(), let ecdh = ecdhPrivateKey else { return "" }
        return exportPublicKeyJwk(ecdh.publicKey.rawRepresentation)
    }

    private func getSigningPublicKey() -> String {
        guard ensureIdentity(), let signing = signingPrivateKey else { return "" }
        return exportPublicKeyJwk(signing.publicKey.rawRepresentation)
    }

    private func deriveSessionKey(
        peerEcdh: P256.KeyAgreement.PublicKey,
        initiatorChallenge: String,
        responderChallenge: String,
        peerDeviceId: String
    ) -> SymmetricKey? {
        guard let ecdh = ecdhPrivateKey,
              let secret = try? ecdh.sharedSecretFromKeyAgreement(with: peerEcdh) else {
            return nil
        }
        let salt = Data(SHA256.hash(data: Data("\(initiatorChallenge):\(responderChallenge)".utf8)))
        let myId = getDeviceId()
        let ordered = myId <= peerDeviceId ? "\(myId)|\(peerDeviceId)" : "\(peerDeviceId)|\(myId)"
        let info = Data("pasihai-bt-session-v1|\(ordered)".utf8)
        return secret.hkdfDerivedSymmetricKey(using: SHA256.self, salt: salt, sharedInfo: info, outputByteCount: 32)
    }

    private func exportPublicKeyJwk(_ raw64: Data) -> String {
        guard raw64.count == 64 else { return "" }
        let x = base64UrlEncode(raw64.prefix(32))
        let y = base64UrlEncode(raw64.suffix(32))
        return "{\"crv\":\"P-256\",\"kty\":\"EC\",\"x\":\"\(x)\",\"y\":\"\(y)\"}"
    }

    private func decodeJwkRaw64(_ jwk: String) -> Data? {
        guard let data = jwk.data(using: .utf8),
              let obj = (try? JSONSerialization.jsonObject(with: data, options: [])) as? [String: Any],
              (obj["kty"] as? String) == "EC",
              (obj["crv"] as? String) == "P-256",
              let xStr = obj["x"] as? String,
              let yStr = obj["y"] as? String,
              let x = base64UrlDecode(xStr), x.count == 32,
              let y = base64UrlDecode(yStr), y.count == 32 else {
            return nil
        }
        return x + y
    }

    private func importEcdhPublicKey(_ jwk: String) -> P256.KeyAgreement.PublicKey? {
        guard let raw = decodeJwkRaw64(jwk) else { return nil }
        return try? P256.KeyAgreement.PublicKey(rawRepresentation: raw)
    }

    private func importSigningPublicKey(_ jwk: String) -> P256.Signing.PublicKey? {
        guard let raw = decodeJwkRaw64(jwk) else { return nil }
        return try? P256.Signing.PublicKey(rawRepresentation: raw)
    }

    private func computeFingerprint(ecdhJwk: String, signingJwk: String) -> String {
        let digest = SHA256.hash(data: Data("\(ecdhJwk)|\(signingJwk)".utf8))
        let bytes = Array(digest)
        var parts: [String] = []
        for i in stride(from: 0, to: bytes.count, by: 4) {
            let chunk = bytes[i..<min(i + 4, bytes.count)].map { String(format: "%02X", $0) }.joined()
            parts.append(chunk)
        }
        return parts.joined(separator: "-")
    }

    private func matchesPinnedSigningKey(peerId: String, candidateSigningJwk: String) -> Bool {
        let map = loadTrustedMap()
        guard let existing = map[peerId] else { return true }
        guard let pinned = existing["signingPublicKey"] as? String, !pinned.isEmpty else { return false }
        return constantTimeEquals(pinned, candidateSigningJwk)
    }

    private func constantTimeEquals(_ a: String, _ b: String) -> Bool {
        let da = Array(a.utf8)
        let db = Array(b.utf8)
        guard da.count == db.count else { return false }
        var diff: UInt8 = 0
        for i in 0..<da.count { diff |= da[i] ^ db[i] }
        return diff == 0
    }

    @discardableResult
    private func addTrustedDevice(_ deviceId: String, _ name: String, _ publicKey: String, _ signingKey: String, _ defaultTrustLevel: Int) -> Int {
        var map = loadTrustedMap()
        let existing = map[deviceId]
        let trustLevel = (existing?["trustLevel"] as? Int) ?? defaultTrustLevel
        let now = nowMs()
        map[deviceId] = [
            "deviceId": deviceId,
            "name": name.isEmpty ? "PasiHai Device" : name,
            "publicKey": publicKey,
            "signingPublicKey": signingKey,
            "fingerprint": computeFingerprint(ecdhJwk: publicKey, signingJwk: signingKey),
            "trustLevel": trustLevel,
            "firstSeen": int64Value(existing?["firstSeen"]) ?? now,
            "lastSeen": now
        ]
        saveTrustedMap(map)
        return trustLevel
    }

    private func updateDeviceLastSeen(_ deviceId: String) {
        var map = loadTrustedMap()
        guard var entry = map[deviceId] else { return }
        entry["lastSeen"] = nowMs()
        map[deviceId] = entry
        saveTrustedMap(map)
    }

    private func isDeviceBlocked(_ deviceId: String) -> Bool {
        return loadBlockedSet().contains(deviceId)
    }

    private func loadTrustedMap() -> [String: [String: Any]] {
        guard let data = UserDefaults.standard.data(forKey: trustedDevicesKey),
              let map = (try? JSONSerialization.jsonObject(with: data, options: [])) as? [String: [String: Any]] else {
            return [:]
        }
        return map
    }

    private func saveTrustedMap(_ map: [String: [String: Any]]) {
        if let data = try? JSONSerialization.data(withJSONObject: map, options: []) {
            UserDefaults.standard.set(data, forKey: trustedDevicesKey)
        }
    }

    private func loadBlockedSet() -> Set<String> {
        return Set(UserDefaults.standard.stringArray(forKey: blockedDevicesKey) ?? [])
    }

    private func saveBlockedSet(_ set: Set<String>) {
        UserDefaults.standard.set(Array(set), forKey: blockedDevicesKey)
    }

    private func readKeychain(account: String) -> Data? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        return status == errSecSuccess ? (result as? Data) : nil
    }

    private func saveKeychain(account: String, data: Data) -> Bool {
        let deleteQuery: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: account
        ]
        SecItemDelete(deleteQuery as CFDictionary)
        let addQuery: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: account,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
            kSecValueData as String: data
        ]
        return SecItemAdd(addQuery as CFDictionary, nil) == errSecSuccess
    }

    // MARK: - Encoding & Random Helpers

    private func randomChallenge() -> String? {
        var bytes = [UInt8](repeating: 0, count: 32)
        let status = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        guard status == errSecSuccess else { return nil }
        return base64UrlEncode(Data(bytes))
    }

    private func base64UrlEncode(_ data: Data) -> String {
        return data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    private func base64UrlDecode(_ input: String) -> Data? {
        var str = input
            .replacingOccurrences(of: "-", with: "+")
            .replacingOccurrences(of: "_", with: "/")
        let rem = str.count % 4
        if rem == 1 { return nil }
        if rem > 0 { str += String(repeating: "=", count: 4 - rem) }
        return Data(base64Encoded: str)
    }

    private func int64Value(_ value: Any?) -> Int64? {
        if let v = value as? Int64 { return v }
        if let v = value as? Int { return Int64(v) }
        if let v = value as? NSNumber { return v.int64Value }
        return nil
    }

    private func isTimestampFresh(_ ts: Int64) -> Bool {
        return ts > 0 && abs(nowMs() - ts) <= Self.handshakeMaxSkewMs
    }

    // MARK: - Peripheral Mode Services

    private func setupPeripheralServices() {
        let service = CBMutableService(type: pasihaiServiceUUID, primary: true)
        let messageChar = CBMutableCharacteristic(
            type: messageCharUUID,
            properties: [.write, .notify, .writeWithoutResponse],
            value: nil,
            permissions: [.writeable]
        )
        let ackChar = CBMutableCharacteristic(
            type: ackCharUUID,
            properties: [.notify],
            value: nil,
            permissions: [.readable]
        )
        let discoveryChar = CBMutableCharacteristic(
            type: discoveryCharUUID,
            properties: [.notify],
            value: nil,
            permissions: [.readable]
        )
        let deviceInfoChar = CBMutableCharacteristic(
            type: deviceInfoCharUUID,
            properties: [.write, .read],
            value: nil,
            permissions: [.writeable, .readable]
        )
        service.characteristics = [messageChar, ackChar, discoveryChar, deviceInfoChar]
        peripheralManager?.add(service)
    }
}
