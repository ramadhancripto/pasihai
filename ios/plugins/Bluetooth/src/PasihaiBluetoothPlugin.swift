//
//  PasihaiBluetoothPlugin.swift
//  PasiHai Bluetooth Plugin for iOS
//

import Foundation
import CoreBluetooth
import Capacitor

@objc(PasihaiBluetoothPlugin)
public class PasihaiBluetoothPlugin: CAPPlugin, CBCentralManagerDelegate, CBPeripheralManagerDelegate, CBPeripheralDelegate {

    // Service and Characteristic UUIDs
    private let pasihaiServiceUUID = CBUUID(string: "a1b2c3d4-e5f6-7890-abcd-ef1234567890")
    private let messageCharUUID = CBUUID(string: "a1b2c3d4-e5f6-7890-abcd-ef1234567891")
    private let ackCharUUID = CBUUID(string: "a1b2c3d4-e5f6-7890-abcd-ef1234567892")
    private let discoveryCharUUID = CBUUID(string: "a1b2c3d4-e5f6-7890-abcd-ef1234567893")
    private let deviceInfoCharUUID = CBUUID(string: "a1b2c3d4-e5f6-7890-abcd-ef1234567894")

    // BLE Managers (lazily initialized on demand so iOS does not prompt at cold launch)
    private var centralManager: CBCentralManager?
    private var peripheralManager: CBPeripheralManager?
    private var discoveredPeripherals: [CBPeripheral] = []
    private var connectedPeripheral: CBPeripheral?
    private var messageCharacteristic: CBCharacteristic?
    private var ackCharacteristic: CBCharacteristic?
    private var discoveryCharacteristic: CBCharacteristic?
    private var deviceInfoCharacteristic: CBCharacteristic?

    // State
    private var currentState = "disconnected"
    private var scanCall: CAPPluginCall?
    private var connectCall: CAPPluginCall?
    private var messageHandlerCall: CAPPluginCall?
    private var disconnectHandlerCall: CAPPluginCall?
    private var errorHandlerCall: CAPPluginCall?

    // Message handling
    private var pendingMessages: [String: CAPPluginCall] = [:]
    private var receivedMessageIds: Set<String> = []
    private var acknowledgedIds: Set<String> = []
    private let maxMessageSize = 512
    private let mtu = 512

    // Advertising
    private var isAdvertising = false

    // Reconnection
    private var reconnectAttempts = 0
    private let maxReconnectAttempts = 3
    private let reconnectDelayMs = 5000

    public override func load() {
        // Defer CoreBluetooth manager creation until initialize()/scanForDevices()
        // to avoid triggering the iOS Bluetooth permission dialog on app launch.
    }

    private func ensureManagers() {
        if centralManager == nil {
            centralManager = CBCentralManager(delegate: self, queue: nil)
        }
        if peripheralManager == nil {
            peripheralManager = CBPeripheralManager(delegate: self, queue: nil)
        }
    }

    // MARK: - CBCentralManagerDelegate

    public func centralManagerDidUpdateState(_ central: CBCentralManager) {
        switch central.state {
        case .poweredOn:
            print("[PasihaiBluetooth] Central manager powered on")
        case .poweredOff:
            print("[PasihaiBluetooth] Central manager powered off")
            updateState("error")
        case .unauthorized:
            print("[PasihaiBluetooth] Bluetooth unauthorized")
            updateState("error")
        case .unsupported:
            print("[PasihaiBluetooth] Bluetooth unsupported")
            updateState("error")
        case .resetting:
            print("[PasihaiBluetooth] Central manager resetting")
        case .unknown:
            print("[PasihaiBluetooth] Central manager unknown")
        @unknown default:
            print("[PasihaiBluetooth] Central manager unknown state")
        }
    }

    public func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral,
                               advertisementData: [String : Any], rssi RSSI: NSNumber) {
        if !discoveredPeripherals.contains(peripheral) {
            discoveredPeripherals.append(peripheral)

            let deviceInfo: [String: Any] = [
                "id": peripheral.identifier.uuidString,
                "name": peripheral.name ?? "Unknown Device",
                "rssi": RSSI.intValue
            ]
            notifyListeners("bluetoothDeviceFound", data: deviceInfo)
        }
    }

    public func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        print("[PasihaiBluetooth] Connected to peripheral")
        peripheral.delegate = self
        peripheral.discoverServices([pasihaiServiceUUID])
    }

    public func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        print("[PasihaiBluetooth] Failed to connect: \(error?.localizedDescription ?? "unknown")")
        updateState("disconnected")
        connectCall?.reject("Connection failed: \(error?.localizedDescription ?? "unknown")")
        connectCall = nil
    }

    public func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        print("[PasihaiBluetooth] Disconnected from peripheral: \(error?.localizedDescription ?? "no error")")
        handleDisconnect(reason: error?.localizedDescription ?? "unknown")
    }

    // MARK: - CBPeripheralManagerDelegate

    public func peripheralManagerDidUpdateState(_ peripheral: CBPeripheralManager) {
        switch peripheral.state {
        case .poweredOn:
            print("[PasihaiBluetooth] Peripheral manager powered on")
            setupPeripheralServices()
            startAdvertising()
        case .poweredOff:
            print("[PasihaiBluetooth] Peripheral manager powered off")
        case .unauthorized:
            print("[PasihaiBluetooth] Peripheral unauthorized")
        case .unsupported:
            print("[PasihaiBluetooth] Peripheral unsupported")
        case .resetting:
            print("[PasihaiBluetooth] Peripheral resetting")
        case .unknown:
            print("[PasihaiBluetooth] Peripheral unknown")
        @unknown default:
            print("[PasihaiBluetooth] Peripheral unknown state")
        }
    }

    public func peripheralManager(_ peripheral: CBPeripheralManager, didAdd service: CBService, error: Error?) {
        if let error = error {
            print("[PasihaiBluetooth] Service add error: \(error)")
        } else {
            print("[PasihaiBluetooth] Service added successfully")
        }
    }

    public func peripheralManagerDidStartAdvertising(_ peripheral: CBPeripheralManager, error: Error?) {
        if let error = error {
            print("[PasihaiBluetooth] Advertising error: \(error)")
            isAdvertising = false
        } else {
            print("[PasihaiBluetooth] Advertising started")
            isAdvertising = true
        }
    }

    // MARK: - CBPeripheralDelegate

    public func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        if let error = error {
            print("[PasihaiBluetooth] Service discovery error: \(error)")
            connectCall?.reject("Service discovery failed: \(error.localizedDescription)")
            connectCall = nil
            return
        }

        guard let services = peripheral.services else { return }
        for service in services {
            if service.uuid == pasihaiServiceUUID {
                peripheral.discoverCharacteristics([
                    messageCharUUID,
                    ackCharUUID,
                    discoveryCharUUID,
                    deviceInfoCharUUID
                ], for: service)
            }
        }
    }

    public func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        if let error = error {
            print("[PasihaiBluetooth] Characteristic discovery error: \(error)")
            connectCall?.reject("Characteristic discovery failed: \(error.localizedDescription)")
            connectCall = nil
            return
        }

        guard let characteristics = service.characteristics else { return }

        for characteristic in characteristics {
            switch characteristic.uuid {
            case messageCharUUID:
                messageCharacteristic = characteristic
                peripheral.setNotifyValue(true, for: characteristic)
            case ackCharUUID:
                ackCharacteristic = characteristic
                peripheral.setNotifyValue(true, for: characteristic)
            case discoveryCharUUID:
                discoveryCharacteristic = characteristic
                peripheral.setNotifyValue(true, for: characteristic)
            case deviceInfoCharUUID:
                deviceInfoCharacteristic = characteristic
            default:
                break
            }
        }

        // All characteristics found, exchange device info
        if messageCharacteristic != nil && ackCharacteristic != nil {
            updateState("connected")
            reconnectAttempts = 0
            exchangeDeviceInfo()
            connectCall?.resolve(["connected": true,
                                 "deviceId": peripheral.identifier.uuidString,
                                 "deviceName": peripheral.name ?? "Unknown"])
            connectCall = nil
        }
    }

    public func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        if let error = error {
            print("[PasihaiBluetooth] Characteristic update error: \(error)")
            return
        }

        guard let data = characteristic.value else { return }

        if characteristic.uuid == messageCharUUID || characteristic.uuid == ackCharUUID {
            handleIncomingData(data)
        }
    }

    public func peripheral(_ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?) {
        if let error = error {
            print("[PasihaiBluetooth] Notification state error: \(error)")
        }
    }

    // MARK: - Plugin Methods

    @objc func isSupported(_ call: CAPPluginCall) {
        call.resolve(["supported": true])
    }

    @objc func getState(_ call: CAPPluginCall) {
        call.resolve(["state": currentState])
    }

    @objc func initialize(_ call: CAPPluginCall) {
        ensureManagers()
        if centralManager?.state == .poweredOn {
            call.resolve(["initialized": true])
        } else {
            call.reject("Bluetooth not available or disabled")
        }
    }

    @objc func scanForDevices(_ call: CAPPluginCall) {
        ensureManagers()
        guard let central = centralManager, central.state == .poweredOn else {
            call.reject("Bluetooth not available or disabled")
            return
        }
        let duration = call.getInt("duration") ?? 15000
        scanCall = call
        discoveredPeripherals.removeAll()

        central.scanForPeripherals(withServices: [pasihaiServiceUUID], options: [
            CBCentralManagerScanOptionAllowDuplicatesKey: false
        ])

        DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(duration)) { [weak self] in
            self?.stopScan()
            let devices = self?.discoveredPeripherals.map { peripheral in
                return [
                    "id": peripheral.identifier.uuidString,
                    "name": peripheral.name ?? "Unknown Device",
                    "rssi": 0 // RSSI not directly available after scan
                ] as [String: Any]
            } ?? []

            self?.scanCall?.resolve(["devices": devices])
            self?.scanCall = nil
        }
    }

    @objc func stopScan(_ call: CAPPluginCall) {
        centralManager?.stopScan()
        scanCall?.resolve()
        scanCall = nil
        call.resolve()
    }

    @objc func connect(_ call: CAPPluginCall) {
        guard let deviceId = call.getString("deviceId"), let uuid = UUID(uuidString: deviceId) else {
            call.reject("Valid deviceId UUID required")
            return
        }
        ensureManagers()
        guard let central = centralManager else {
            call.reject("Bluetooth manager unavailable")
            return
        }

        if currentState == "connecting" {
            call.reject("Already connecting")
            return
        }

        connectCall = call
        updateState("connecting")

        let peripherals = central.retrievePeripherals(withIdentifiers: [uuid])
        if let peripheral = peripherals.first {
            central.connect(peripheral, options: nil)
        } else {
            // Try to find in discovered
            for p in discoveredPeripherals {
                if p.identifier.uuidString == deviceId {
                    central.connect(p, options: nil)
                    return
                }
            }
            updateState("disconnected")
            call.reject("Device not found")
            connectCall = nil
        }
    }

    @objc func disconnect(_ call: CAPPluginCall) {
        disconnect()
        call.resolve()
    }

    @objc func sendMessage(_ call: CAPPluginCall) {
        guard let messageJson = call.getString("message") else {
            call.reject("Message required")
            return
        }

        guard currentState == "connected", let peripheral = connectedPeripheral,
              let characteristic = messageCharacteristic else {
            call.reject("Not connected")
            return
        }

        let messageId = call.getString("messageId") ?? "msg_\(Date().timeIntervalSince1970)"
        pendingMessages[messageId] = call

        let data = messageJson.data(using: .utf8)!
        sendData(data, characteristic: characteristic, messageId: messageId)

        // ACK timeout
        DispatchQueue.main.asyncAfter(deadline: .now() + 10) { [weak self] in
            if self?.pendingMessages.removeValue(forKey: messageId) != nil,
               !(self?.acknowledgedIds.contains(messageId) ?? false) {
                self?.callForMessage(messageId)?.reject("ACK timeout")
            }
        }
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
            "deviceId": connectedPeripheral?.identifier.uuidString,
            "deviceName": connectedPeripheral?.name,
            "connected": currentState == "connected",
            "paired": currentState == "paired",
            "supported": true
        ])
    }

    // MARK: - Private Methods

    private func updateState(_ state: String) {
        currentState = state
        notifyListeners("bluetoothStateChanged", data: ["state": state])
    }

    private func stopScan() {
        centralManager?.stopScan()
        scanCall?.resolve()
        scanCall = nil
    }

    private func disconnect() {
        if let peripheral = connectedPeripheral {
            centralManager?.cancelPeripheralConnection(peripheral)
        }
        connectedPeripheral = nil
        messageCharacteristic = nil
        ackCharacteristic = nil
        discoveryCharacteristic = nil
        deviceInfoCharacteristic = nil
        pendingMessages.removeAll()
        updateState("disconnected")
    }

    private func sendData(_ data: Data, characteristic: CBCharacteristic, messageId: String) {
        guard let peripheral = connectedPeripheral else { return }

        // Split into chunks for MTU
        let chunkSize = mtu - 3
        var chunks: [Data] = []
        var offset = 0
        while offset < data.count {
            let end = min(offset + chunkSize, data.count)
            chunks.append(data.subdata(in: offset..<end))
            offset = end
        }

        sendChunks(chunks, index: 0, messageId: messageId, characteristic: characteristic)
    }

    private func sendChunks(_ chunks: [Data], index: Int, messageId: String, characteristic: CBCharacteristic) {
        guard index < chunks.count else {
            // All chunks sent, wait for ACK
            DispatchQueue.main.asyncAfter(deadline: .now() + 10) { [weak self] in
                if self?.pendingMessages.removeValue(forKey: messageId) != nil,
                   !(self?.acknowledgedIds.contains(messageId) ?? false) {
                    self?.callForMessage(messageId)?.reject("ACK timeout")
                }
            }
            return
        }

        let chunk = chunks[index]
        peripheral?.writeValue(chunk, for: characteristic, type: .withoutResponse)

        DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { [weak self] in
            self?.sendChunks(chunks, index: index + 1, messageId: messageId, characteristic: characteristic)
        }
    }

    private func callForMessage(_ messageId: String) -> CAPPluginCall? {
        return pendingMessages[messageId]
    }

    private func exchangeDeviceInfo() {
        let deviceInfo: [String: Any] = [
            "type": "handshake",
            "deviceId": getDeviceId(),
            "deviceName": "PasiHai Device",
            "publicKey": getPublicKey(),
            "signingPublicKey": getSigningPublicKey(),
            "timestamp": Date().timeIntervalSince1970 * 1000
        ]

        let data = try! JSONSerialization.data(withJSONObject: deviceInfo)
        if let characteristic = deviceInfoCharacteristic {
            connectedPeripheral?.writeValue(data, for: characteristic, type: .withResponse)
        }
    }

    private func handleIncomingData(_ data: Data) {
        do {
            guard let json = try JSONSerialization.jsonObject(with: data) as? [String: Any],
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
            default:
                break
            }
        } catch {
            print("[PasihaiBluetooth] JSON parse error: \(error)")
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

        updateState("paired")
        notifyListeners("bluetoothPaired", data: ["deviceId": deviceId, "trustLevel": 1])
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
            notifyListeners("bluetoothMessageReceived", data: packet)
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
        sendMessagePacket(ack)
    }

    private func sendPong(messageId: String) {
        let pong: [String: Any] = [
            "type": "pong",
            "messageId": messageId,
            "timestamp": Date().timeIntervalSince1970 * 1000
        ]
        sendMessagePacket(pong)
    }

    private func sendMessagePacket(_ packet: [String: Any]) {
        let data = try! JSONSerialization.data(withJSONObject: packet)
        if let characteristic = messageCharacteristic {
            connectedPeripheral?.writeValue(data, for: characteristic, type: .withoutResponse)
        }
    }

    private func sendError(_ error: String) {
        let packet: [String: Any] = [
            "type": "error",
            "error": error,
            "timestamp": Date().timeIntervalSince1970 * 1000
        ]
        sendMessagePacket(packet)
    }

    private func handleDisconnect(reason: String) {
        if let peripheral = connectedPeripheral {
            centralManager?.cancelPeripheralConnection(peripheral)
        }
        connectedPeripheral = nil
        messageCharacteristic = nil
        ackCharacteristic = nil
        discoveryCharacteristic = nil
        deviceInfoCharacteristic = nil
        pendingMessages.removeAll()
        updateState("disconnected")

        if let call = disconnectHandlerCall {
            disconnectHandlerCall = nil
            call.resolve(["reason": reason])
        }
        notifyListeners("bluetoothDisconnected", data: ["reason": reason])

        // Attempt reconnection
        if reconnectAttempts < 3, let peripheral = connectedPeripheral {
            reconnectAttempts += 1
            DispatchQueue.main.asyncAfter(deadline: .now() + .seconds(5 * reconnectAttempts)) { [weak self] in
                self?.centralManager?.connect(peripheral, options: nil)
            }
        }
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

    // Advertising setup for peripheral mode (duplicate @objc plugin method block removed)
    private func setupPeripheralServices() {
        let service = CBMutableService(type: pasihaiServiceUUID, primary: true)

        let messageChar = CBMutableCharacteristic(type: messageCharUUID,
                                                  properties: [.write, .notify, .writeWithoutResponse],
                                                  value: nil,
                                                  permissions: [.writeable])

        let ackChar = CBMutableCharacteristic(type: ackCharUUID,
                                              properties: [.notify],
                                              value: nil,
                                              permissions: [.readable])

        let discoveryChar = CBMutableCharacteristic(type: discoveryCharUUID,
                                                    properties: [.notify],
                                                    value: nil,
                                                    permissions: [.readable])

        let deviceInfoChar = CBMutableCharacteristic(type: deviceInfoCharUUID,
                                                     properties: [.write, .read],
                                                     value: nil,
                                                     permissions: [.writeable, .readable])

        service.characteristics = [messageChar, ackChar, discoveryChar, deviceInfoChar]
        peripheralManager?.add(service)
    }

    private func startAdvertising() {
        ensureManagers()
        let advertisementData: [String: Any] = [
            CBAdvertisementDataServiceUUIDsKey: [pasihaiServiceUUID],
            CBAdvertisementDataLocalNameKey: "PasiHai"
        ]
        peripheralManager?.startAdvertising(advertisementData)
    }
}