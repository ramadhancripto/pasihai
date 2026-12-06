//
//  PasihaiWifiDirectPlugin.swift
//  PasiHai Wi-Fi Direct Plugin for iOS using Network Framework
//

import Foundation
import Network
import Capacitor

@objc(PasihaiWifiDirectPlugin)
public class PasihaiWifiDirectPlugin: CAPPlugin {

    // Network Framework
    private var listener: NWListener?
    private var connection: NWConnection?
    private var browser: NWBrowser?

    // State
    private var currentState = "disconnected"
    private var connectedPeer: NWEndpoint?
    private var isGroupOwner = false

    // Service
    private let serviceName = "_pasihai._tcp"
    private let serviceType = "_pasihai._tcp."
    private let port: NWEndpoint.Port = 8888

    // Handlers
    private var messageHandlerCall: CAPPluginCall?
    private var disconnectHandlerCall: CAPPluginCall?
    private var errorHandlerCall: CAPPluginCall?
    private var scanCall: CAPPluginCall?

    // Message handling
    private var pendingMessages: [String: CAPPluginCall] = [:]
    private var receivedMessageIds: Set<String> = []
    private var acknowledgedIds: Set<String> = []
    private var fileTransfers: [String: FileTransfer] = [:]

    // Discovered peers
    private var discoveredPeers: [NWBrowser.Result] = []

    // Reconnection
    private var reconnectAttempts = 0
    private let maxReconnectAttempts = 5
    private let reconnectDelayMs = 3000

    // File transfer
    private struct FileTransfer {
        let transferId: String
        let fileName: String
        let fileSize: Int64
        let mimeType: String
        let totalChunks: Int
        var chunksReceived: Int = 0
        var chunksAcked: Set<Int> = []
        var fileHandle: FileHandle?
        let completionCall: CAPPluginCall
    }

    // MARK: - Plugin Methods

    @objc func isSupported(_ call: CAPPluginCall) {
        // Network Framework is available on iOS 12+
        let supported = #available(iOS 12.0, *)
        call.resolve(["supported": supported])
    }

    @objc func getState(_ call: CAPPluginCall) {
        call.resolve(["state": currentState])
    }

    @objc func initialize(_ call: CAPPluginCall) {
        if #available(iOS 12.0, *) {
            setupListener()
            setupBrowser()
            currentState = "disconnected"
            call.resolve(["initialized": true])
        } else {
            call.reject("Network Framework requires iOS 12+")
        }
    }

    @objc func scanForDevices(_ call: CAPPluginCall) {
        guard #available(iOS 12.0, *) else {
            call.reject("Network Framework requires iOS 12+")
            return
        }

        let duration = call.getInt("duration") ?? 20000
        scanCall = call
        discoveredPeers.removeAll()

        // Start browsing
        browser?.cancel()
        startBrowser()

        DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(duration)) { [weak self] in
            self?.stopBrowser()
            let peers = self?.discoveredPeers.compactMap { result -> [String: Any]? in
                guard case .service(let name, let type, let domain, let interface) = result.endpoint else { return nil }
                return [
                    "id": name,
                    "name": name,
                    "type": type,
                    "domain": domain
                ]
            } ?? []

            self?.scanCall?.resolve(["devices": peers])
            self?.scanCall = nil
        }
    }

    @objc func stopScan(_ call: CAPPluginCall) {
        if #available(iOS 12.0, *) {
            stopBrowser()
            scanCall?.resolve()
            scanCall = nil
            if call != nil { call.resolve() }
        }
    }

    @objc func connect(_ call: CAPPluginCall) {
        guard #available(iOS 12.0, *), let deviceId = call.getString("deviceId") else {
            call.reject("deviceId required")
            return
        }

        if currentState == "connecting" {
            call.reject("Already connecting")
            return
        }

        // Find peer by name
        guard let peer = discoveredPeers.first(where: {
            guard case .service(let name, _, _, _) = $0.endpoint else { return false }
            return name == deviceId
        }) else {
            call.reject("Device not found")
            return
        }

        if currentState == "connecting" {
            call.reject("Already connecting")
            return
        }

        currentState = "connecting"
        connect(peer.endpoint)
    }

    @objc func disconnect(_ call: CAPPluginCall) {
        if #available(iOS 12.0, *) {
            disconnect()
            call.resolve()
        }
    }

    @objc func sendMessage(_ call: CAPPluginCall) {
        guard #available(iOS 12.0, *), let messageJson = call.getString("message") else {
            call.reject("Message required")
            return
        }

        guard currentState == "connected", let connection = connection else {
            call.reject("Not connected")
            return
        }

        let messageId = call.getString("messageId") ?? "msg_\(Date().timeIntervalSince1970)"
        pendingMessages[messageId] = call

        let message: [String: Any] = [
            "type": "message",
            "messageId": messageId,
            "payload": messageJson,
            "timestamp": Date().timeIntervalSince1970 * 1000
        ]

        sendMessage(message)

        // ACK timeout
        DispatchQueue.main.asyncAfter(deadline: .now() + 10) { [weak self] in
            if self?.pendingMessages.removeValue(forKey: messageId) != nil,
               !(self?.acknowledgedIds.contains(messageId) ?? false) {
                self?.callForMessage(messageId)?.reject("ACK timeout")
            }
        }
    }

    @objc func sendFile(_ call: CAPPluginCall) {
        guard let fileUri = call.getString("fileUri"),
              let fileName = call.getString("fileName") else {
            call.reject("fileUri and fileName required")
            return
        }

        let mimeType = call.getString("mimeType") ?? "application/octet-stream"
        let fileSize = call.getLong("fileSize") ?? -1
        let transferId = call.getString("transferId") ?? "xfer_\(UUID().uuidString)"

        guard let fileURL = URL(string: fileUri), fileURL.isFileURL else {
            call.reject("Invalid file URI")
            return
        }

        let fileManager = FileManager.default
        guard fileManager.fileExists(atPath: fileURL.path) else {
            call.reject("File not found")
            return
        }

        do {
            let fileAttr = try FileManager.default.attributesOfItem(atPath: fileURL.path)
            let actualSize = fileAttr[.size] as? Int64 ?? 0

            let chunkSize = 16384
            let totalChunks = Int(ceil(Double(fileSize > 0 ? fileSize : actualSize) / Double(chunkSize)))

            let transfer = FileTransfer(
                transferId: transferId,
                fileName: fileURL.lastPathComponent,
                fileSize: fileSize > 0 ? fileSize : actualSize,
                mimeType: mimeType,
                totalChunks: totalChunks,
                completionCall: call
            )

            fileTransfers[transferId] = transfer

            // Send file start
            let startMsg: [String: Any] = [
                "type": "file_start",
                "transferId": transferId,
                "fileName": fileURL.lastPathComponent,
                "fileSize": fileSize > 0 ? fileSize : actualSize,
                "mimeType": mimeType,
                "totalChunks": totalChunks,
                "timestamp": Date().timeIntervalSince1970 * 1000
            ]
            sendMessage(startMsg)

            // Start sending chunks
            sendNextChunk(transferId: transferId, chunkIndex: 0)

            call.resolve(["transferId": transferId, "started": true])
        } catch {
            call.reject("Failed to start file transfer: \(error.localizedDescription)")
        }
    }

    private func sendNextChunk(transferId: String, chunkIndex: Int) {
        guard let transfer = fileTransfers[transferId] else { return }

        if chunkIndex >= transfer.totalChunks {
            // All chunks sent, send file complete
            let completeMsg: [String: Any] = [
                "type": "file_complete",
                "transferId": transferId,
                "totalChunks": transfer.totalChunks,
                "timestamp": Date().timeIntervalSince1970 * 1000
            ]
            sendMessage(completeMsg)
            return
        }

        let chunkSize = 16384
        let offset = chunkIndex * chunkSize
        let chunkSizeActual = min(chunkSize, Int(transfer.fileSize) - chunkIndex * chunkSize)

        do {
            let fileHandle = try FileHandle(forReadingFrom: URL(fileURLWithPath: NSTemporaryDirectory() + "pasihai_transfer_\(transferId)"))
            try fileHandle.seek(toOffset: UInt64(chunkIndex * 16384))
            let chunkData = fileHandle.readData(ofLength: chunkSize)
            try fileHandle.close()

            let chunkHash = hashData(chunkData)

            let chunkMsg: [String: Any] = [
                "type": "chunk_data",
                "transferId": transferId,
                "chunkIndex": chunkIndex,
                "totalChunks": transfer.totalChunks,
                "data": chunkData.base64EncodedString(),
                "hash": chunkHash,
                "timestamp": Date().timeIntervalSince1970 * 1000
            ]

            sendMessage(chunkMsg)

            // Wait for ACK before sending next chunk
            DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in
                guard let self = self, let transfer = self.fileTransfers[transferId] else { return }
                if !transfer.chunksAcked.contains(chunkIndex) {
                    // Retry chunk
                    self.sendNextChunk(transferId: transferId, chunkIndex: chunkIndex)
                }
            })
        } catch {
            print("[PasihaiWifiDirect] Failed to read chunk: \(error)")
            self.callForTransfer(transferId)?.reject("File read error: \(error.localizedDescription)")
        }
    }

    private func callForTransfer(_ transferId: String) -> CAPPluginCall? {
        return fileTransfers[transferId]?.completionCall
    }

    @available(iOS 12.0, *)
    private func handleChunkData(_ packet: [String: Any]) {
        guard let transferId = packet["transferId"] as? String,
              let chunkIndex = packet["chunkIndex"] as? Int,
              let totalChunks = packet["totalChunks"] as? Int,
              let base64Data = packet["data"] as? String,
              let expectedHash = packet["hash"] as? String,
              let chunkData = Data(base64Encoded: base64Data) else { return }

        var transfer = fileTransfers[transferId]
        if transfer == nil {
            // Create new transfer
            let fileName = packet["fileName"] as? String ?? "unknown"
            let mimeType = packet["mimeType"] as? String ?? "application/octet-stream"
            let fileSize = packet["fileSize"] as? Int64 ?? -1
            let totalChunks = packet["totalChunks"] as? Int ?? 0

            let tempURL = URL(fileURLWithPath: NSTemporaryDirectory() + "pasihai_transfer_\(transferId)")
            FileManager.default.createFile(atPath: tempURL.path, contents: nil, attributes: nil)

            transfer = FileTransfer(
                transferId: transferId,
                fileName: fileName,
                fileSize: fileSize,
                mimeType: mimeType,
                totalChunks: totalChunks,
                completionCall: nil
            )
            fileTransfers[transferId] = transfer
        }

        guard var transfer = fileTransfers[transferId] else { return }

        let chunkHash = hashData(chunkData)
        if chunkHash != expectedHash {
            print("[PasihaiWifiDirect] Chunk hash mismatch: \(chunkIndex)")
            sendChunkAck(transferId: transferId, chunkIndex: chunkIndex, success: false)
            return
        }

        // Write chunk to temp file
        let tempURL = URL(fileURLWithPath: NSTemporaryDirectory() + "pasihai_transfer_\(transferId)")
        do {
            let fileHandle = try FileHandle(forWritingTo: tempURL)
            try fileHandle.seek(toOffset: UInt64(chunkIndex * 16384))
            fileHandle.write(chunkData)
            try fileHandle.close()
        } catch {
            print("[PasihaiWifiDirect] Failed to write chunk: \(error)")
            return
        }

        transfer.chunksReceived += 1
        transfer.chunksAcked.insert(chunkIndex)

        sendChunkAck(transferId: transferId, chunkIndex: chunkIndex, success: true)

        if transfer.chunksReceived >= transfer.totalChunks {
            // Transfer complete
            let tempURL = URL(fileURLWithPath: NSTemporaryDirectory() + "pasihai_transfer_\(transferId)")
            let destURL = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent(transfer.fileName)

            do {
                try FileManager.default.moveItem(at: tempURL, to: destURL)
            } catch {
                print("[PasihaiWifiDirect] Failed to move file: \(error)")
            }

            if let call = transfer.completionCall {
                call.resolve([
                    "transferId": transferId,
                    "fileName": transfer.fileName,
                    "fileSize": transfer.fileSize,
                    "mimeType": transfer.mimeType,
                    "path": destURL.path
                ])
            }

            fileTransfers.removeValue(forKey: transferId)
            notifyListeners("wifiDirectFileReceived", data: [
                "transferId": transferId,
                "fileName": transfer.fileName,
                "fileSize": transfer.fileSize
            ])
        }
    }

    private func hashData(_ data: Data) -> String {
        var digest = [UInt8](repeating: 0, count: Int(CC_SHA256_DIGEST_LENGTH))
        data.withUnsafeBytes { _ = CC_SHA256($0.baseAddress, CC_LONG(data.count), &digest) }
        return digest.map { String(format: "%02x", $0) }.joined()
    }

    private func sendChunkAck(transferId: String, chunkIndex: Int, success: Bool) {
        let ackMsg: [String: Any] = [
            "type": "chunk_ack",
            "transferId": transferId,
            "chunkIndex": chunkIndex,
            "success": success,
            "timestamp": Date().timeIntervalSince1970 * 1000
        ]
        sendMessage(ackMsg)
    }

    private func handleChunkAck(_ packet: [String: Any]) {
        guard let transferId = packet["transferId"] as? String,
              let chunkIndex = packet["chunkIndex"] as? Int,
              let success = packet["success"] as? Bool else { return }

        guard var transfer = fileTransfers[transferId] else { return }

        if success {
            transfer.chunksAcked.insert(chunkIndex)
            // Send next chunk
            let nextIndex = chunkIndex + 1
            if nextIndex < transfer.totalChunks {
                sendNextChunk(transferId: transferId, chunkIndex: nextIndex)
            }
        } else {
            // Retry chunk
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in
                self?.sendNextChunk(transferId: transferId, chunkIndex: chunkIndex)
            }
        }
    }

    private func handleFileStart(_ packet: [String: Any]) {
        // Handled in handleChunkData for receiver
    }

    private func handleFileComplete(_ packet: [String: Any]) {
        // Handled in handleChunkData
    }

    @objc func setMessageHandler(_ call: CAPPluginCall) {
        messageHandlerCall = call
    }

    @objc func setDisconnectHandler(_ call: CAPPluginCall) {
        disconnectHandlerCall = call
    }

    @objc func setErrorHandler(_ call: CAPPluginCall) {
        errorHandlerCall = call
    }

    @objc func getConnectionInfo(_ call: CAPPluginCall) {
        call.resolve([
            "state": currentState,
            "peerId": connectedPeer?.debugDescription,
            "peerName": connectedPeer?.debugDescription,
            "connected": currentState == "connected",
            "isGroupOwner": isGroupOwner,
            "supported": #available(iOS 12.0, *)
        ])
    }

    // MARK: - Network Framework Setup

    @available(iOS 12.0, *)
    private func setupListener() {
        do {
            let parameters = NWParameters.tcp
            parameters.allowLocalEndpointReuse = true
            parameters.includePeerToPeer = true

            listener = try NWListener(using: parameters)
            listener?.service = NWListener.Service(name: "PasiHai", type: serviceType, domain: nil, txtRecord: nil)
            listener?.stateUpdateHandler = { [weak self] state in
                self?.handleListenerState(state)
            }
            listener?.newConnectionHandler = { [weak self] connection in
                self?.handleNewConnection(connection)
            }
            listener?.start(queue: .main)
        } catch {
            print("[PasihaiWifiDirect] Listener error: \(error)")
        }
    }

    @available(iOS 12.0, *)
    private func setupBrowser() {
        let parameters = NWParameters()
        parameters.includePeerToPeer = true
        parameters.allowLocalEndpointReuse = true

        let browserDescriptor = NWBrowser.Descriptor.bonjour(type: serviceType, domain: nil)
        browser = NWBrowser(for: browserDescriptor, using: parameters)
        browser?.stateUpdateHandler = { [weak self] state in
            self?.handleBrowserState(state)
        }
        browser?.browseResultsChangedHandler = { [weak self] results, changes in
            self?.handleBrowserResults(results, changes: changes)
        }
    }

    @available(iOS 12.0, *)
    private func startBrowser() {
        browser?.start(queue: .main)
    }

    @available(iOS 12.0, *)
    private func stopBrowser() {
        browser?.cancel()
        discoveredPeers.removeAll()
    }

    @available(iOS 12.0, *)
    private func handleListenerState(_ state: NWListener.State) {
        switch state {
        case .ready:
            print("[PasihaiWifiDirect] Listener ready")
        case .failed(let error):
            print("[PasihaiWifiDirect] Listener failed: \(error)")
        case .cancelled:
            print("[PasihaiWifiDirect] Listener cancelled")
        default:
            break
        }
    }

    @available(iOS 12.0, *)
    private func handleBrowserState(_ state: NWBrowser.State) {
        switch state {
        case .ready:
            print("[PasihaiWifiDirect] Browser ready")
        case .failed(let error):
            print("[PasihaiWifiDirect] Browser failed: \(error)")
        case .cancelled:
            print("[PasihaiWifiDirect] Browser cancelled")
        default:
            break
        }
    }

    @available(iOS 12.0, *)
    private func handleBrowserResults(_ results: Set<NWBrowser.Result>, changes: Set<NWBrowser.Result.Change>) {
        for change in changes {
            switch change {
            case .added(let result):
                discoveredPeers.insert(result)
                if case .service(let name, let type, let domain, _) = result.endpoint {
                    let peerInfo: [String: Any] = [
                        "id": name,
                        "name": name,
                        "type": type,
                        "domain": domain
                    ]
                    notifyListeners("wifiDirectDeviceFound", data: peerInfo)
                }
            case .removed(let result):
                discoveredPeers.remove(result)
            case .changed(let result, _):
                break
            @unknown default:
                break
            }
        }
    }

    @available(iOS 12.0, *)
    private func connect(_ endpoint: NWEndpoint) {
        let parameters = NWParameters.tcp
        parameters.includePeerToPeer = true

        connection = NWConnection(to: endpoint, using: parameters)
        connection?.stateUpdateHandler = { [weak self] state in
            self?.handleConnectionState(state)
        }
        connection?.start(queue: .main)
        receive()
    }

    @available(iOS 12.0, *)
    private func handleNewConnection(_ connection: NWConnection) {
        self.connection = connection
        isGroupOwner = true
        connection.stateUpdateHandler = { [weak self] state in
            self?.handleConnectionState(state)
        }
        connection.start(queue: .main)
        receive()
    }

    @available(iOS 12.0, *)
    private func handleConnectionState(_ state: NWConnection.State) {
        switch state {
        case .ready:
            print("[PasihaiWifiDirect] Connection ready")
            currentState = "connected"
            isGroupOwner = connection?.endpoint.debugDescription == "group_owner" // Simplified
            sendHandshake()
            notifyConnectionSuccess()
        case .failed(let error):
            print("[PasihaiWifiDirect] Connection failed: \(error)")
            currentState = "disconnected"
            handleDisconnect(reason: error.localizedDescription)
        case .cancelled:
            print("[PasihaiWifiDirect] Connection cancelled")
            handleDisconnect(reason: "cancelled")
        case .waiting(let error):
            print("[PasihaiWifiDirect] Connection waiting: \(error)")
        case .preparing:
            print("[PasihaiWifiDirect] Connection preparing")
        case .setup:
            print("[PasihaiWifiDirect] Connection setup")
        @unknown default:
            break
        }
    }

    @available(iOS 12.0, *)
    private func sendHandshake() {
        let handshake: [String: Any] = [
            "type": "handshake",
            "deviceId": getDeviceId(),
            "deviceName": "PasiHai Device",
            "publicKey": getPublicKey(),
            "signingPublicKey": getSigningPublicKey(),
            "timestamp": Date().timeIntervalSince1970 * 1000
        ]
        sendMessage(handshake)
    }

    @available(iOS 12.0, *)
    private func receive() {
        connection?.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, isComplete, error in
            if let error = error {
                print("[PasihaiWifiDirect] Receive error: \(error)")
                self?.handleDisconnect(reason: error.localizedDescription)
                return
            }

            if let data = data, !data.isEmpty {
                let message = String(data: data, encoding: .utf8) ?? ""
                self?.handleIncomingMessage(message)
            }

            if isComplete {
                self?.handleDisconnect(reason: "connection closed")
            } else {
                self?.receive()
            }
        }
    }

    @available(iOS 12.0, *)
    private func handleIncomingMessage(_ message: String) {
        do {
            guard let data = message.data(using: .utf8),
                  let json = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let type = json["type"] as? String else { return }

            switch type {
            case "handshake":
                handleHandshake(json)
            case "handshake_response":
                handleHandshakeResponse(json)
            case "message":
                handleIncomingMessage(json)
            case "ack":
                handleAck(json)
            case "ping":
                sendPong(messageId: json["messageId"] as? String ?? "")
            case "pong":
                break
            case "disconnect":
                handleDisconnectPacket(json)
            case "error":
                handleErrorPacket(json)
            case "file_start":
                handleFileStart(json)
            case "chunk_data":
                handleChunkData(json)
            case "chunk_ack":
                handleChunkAck(json)
            case "file_complete":
                handleFileComplete(json)
            default:
                break
            }
        } catch {
            print("[PasihaiWifiDirect] JSON parse error: \(error)")
        }
    }

    private func handleHandshake(_ packet: [String: Any]) {
        guard let deviceId = packet["deviceId"] as? String else { return }
        if isDeviceBlocked(deviceId) {
            sendError("Device blocked")
            return
        }

        addTrustedDevice(deviceId, packet["deviceName"] as? String ?? "",
                         packet["publicKey"] as? String ?? "",
                         packet["signingPublicKey"] as? String ?? "", 1)

        sendHandshakeResponse()
    }

    private func handleHandshakeResponse(_ packet: [String: Any]) {
        guard let deviceId = packet["deviceId"] as? String else { return }
        addTrustedDevice(deviceId, packet["deviceName"] as? String ?? "",
                         packet["publicKey"] as? String ?? "",
                         packet["signingPublicKey"] as? String ?? "", 1)
        updateDeviceLastSeen(deviceId)

        currentState = "connected"
        notifyListeners("wifiDirectConnected", data: [
            "deviceId": deviceId,
            "deviceName": packet["deviceName"] as? String ?? "",
            "isGroupOwner": isGroupOwner
        ])
    }

    private func handleIncomingMessage(_ packet: [String: Any]) {
        guard let messageId = packet["messageId"] as? String else { return }

        // Deduplication
        if receivedMessageIds.contains(messageId) {
            sendAck(messageId: messageId)
            return
        }
        receivedMessageIds.insert(messageId)
        if receivedMessageIds.count > 1000 {
            receivedMessageIds.remove(receivedMessageIds.first!)
        }

        sendAck(messageId: messageId)

        if let call = messageHandlerCall {
            messageHandlerCall = nil
            call.resolve(packet)
        } else {
            notifyListeners("wifiDirectMessageReceived", data: packet)
        }
    }

    private func handleAck(_ packet: [String: Any]) {
        guard let messageId = packet["messageId"] as? String else { return }
        acknowledgedIds.insert(messageId)
        if let call = pendingMessages.removeValue(forKey: messageId) {
            call.resolve(["acked": true, "messageId": messageId])
        }
    }

    private func handleDisconnectPacket(_ packet: [String: Any]) {
        let reason = packet["reason"] as? String ?? "unknown"
        handleDisconnect(reason: reason)
    }

    private func handleErrorPacket(_ packet: [String: Any]) {
        let error = packet["error"] as? String ?? "unknown"
        if let call = errorHandlerCall {
            errorHandlerCall = nil
            call.resolve(["error": error])
        }
    }

    private func sendAck(messageId: String) {
        let ack: [String: Any] = [
            "type": "ack",
            "messageId": messageId,
            "timestamp": Date().timeIntervalSince1970 * 1000
        ]
        sendMessage(ack)
    }

    private func sendPong(messageId: String) {
        let pong: [String: Any] = [
            "type": "pong",
            "messageId": messageId,
            "timestamp": Date().timeIntervalSince1970 * 1000
        ]
        sendMessage(pong)
    }

    private func handleDisconnectPacket(_ packet: [String: Any]) {
        let reason = packet["reason"] as? String ?? "unknown"
        handleDisconnect(reason: reason)
    }

    private func handleErrorPacket(_ packet: [String: Any]) {
        let error = packet["error"] as? String ?? "unknown"
        if let call = errorHandlerCall {
            errorHandlerCall = nil
            call.resolve(["error": error])
        }
    }

    @available(iOS 12.0, *)
    private func sendMessage(_ message: [String: Any]) {
        do {
            let data = try JSONSerialization.data(withJSONObject: message)
            connection?.send(content: data, completion: .contentProcessed { error in
                if let error = error {
                    print("[PasihaiWifiDirect] Send error: \(error)")
                }
            })
        } catch {
            print("[PasihaiWifiDirect] Send serialization error: \(error)")
        }
    }

    private func disconnect() {
        connection?.cancel()
        connection = nil
        currentState = "disconnected"
        notifyListeners("wifiDirectDisconnected", data: ["reason": "user disconnected"])
    }

    private func handleDisconnect(reason: String) {
        currentState = "disconnected"
        connection = nil
        isGroupOwner = false

        if let call = disconnectHandlerCall {
            disconnectHandlerCall = nil
            call.resolve(["reason": reason])
        }
        notifyListeners("wifiDirectDisconnected", data: ["reason": reason])

        // Attempt reconnection
        if reconnectAttempts < maxReconnectAttempts, let peer = connectedPeer {
            reconnectAttempts += 1
            DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(reconnectDelayMs * reconnectAttempts)) { [weak self] in
                self?.connect(peer)
            }
        }
    }

    private func notifyConnectionSuccess() {
        notifyListeners("wifiDirectConnected", data: [
            "deviceId": connectedPeer?.debugDescription ?? "",
            "deviceName": connectedPeer?.debugDescription ?? "",
            "isGroupOwner": isGroupOwner
        ])
    }

    private func sendMessage(_ message: [String: Any]) {
        let jsonData = try! JSONSerialization.data(withJSONObject: message)
        connection?.send(content: jsonData, completion: .contentProcessed { error in
            if let error = error {
                print("[PasihaiWifiDirect] Send error: \(error)")
            }
        })
    }

    private func sendError(_ error: String) {
        let packet: [String: Any] = [
            "type": "error",
            "error": error,
            "timestamp": Date().timeIntervalSince1970 * 1000
        ]
        sendMessage(packet)
    }

    // MARK: - Helper Methods

    private func getDeviceId() -> String {
        let defaults = UserDefaults.standard
        if let id = defaults.string(forKey: "pasihai_device_id") {
            return id
        }
        let id = UUID().uuidString
        defaults.set(id, forKey: "pasihai_device_id")
        return id
    }

    private func getPublicKey() -> String { return "" }
    private func getSigningPublicKey() -> String { return "" }

    private func addTrustedDevice(_ deviceId: String, _ name: String, _ publicKey: String, _ signingKey: String, _ trustLevel: Int) {}
    private func updateDeviceLastSeen(_ deviceId: String) {}
    private func isDeviceBlocked(_ deviceId: String) -> Bool { return false }

    // MARK: - Plugin Methods

    @objc func setMessageHandler(_ call: CAPPluginCall) {
        messageHandlerCall = call
    }

    @objc func setDisconnectHandler(_ call: CAPPluginCall) {
        disconnectHandlerCall = call
    }

    @objc func setErrorHandler(_ call: CAPPluginCall) {
        errorHandlerCall = call
    }

    @objc func getConnectionInfo(_ call: CAPPluginCall) {
        call.resolve([
            "state": currentState,
            "peerId": connectedPeer?.debugDescription,
            "peerName": connectedPeer?.debugDescription,
            "connected": currentState == "connected",
            "isGroupOwner": isGroupOwner,
            "supported": #available(iOS 12.0, *)
        ])
    }
}