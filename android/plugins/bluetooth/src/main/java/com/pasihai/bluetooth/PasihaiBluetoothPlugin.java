package com.pasihai.bluetooth;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.AdvertiseCallback;
import android.bluetooth.le.AdvertiseData;
import android.bluetooth.le.AdvertiseSettings;
import android.bluetooth.le.BluetoothLeAdvertiser;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanRecord;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;
import android.util.Log;

import androidx.activity.result.ActivityResult;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.interfaces.ECPublicKey;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import javax.crypto.SecretKey;

@CapacitorPlugin(
    name = "PasihaiBluetooth",
    permissions = {
        @Permission(alias = "bluetooth", strings = {Manifest.permission.BLUETOOTH, Manifest.permission.BLUETOOTH_ADMIN}),
        @Permission(alias = "bluetooth_scan", strings = {Manifest.permission.BLUETOOTH_SCAN}),
        @Permission(alias = "bluetooth_connect", strings = {Manifest.permission.BLUETOOTH_CONNECT}),
        @Permission(alias = "bluetooth_advertise", strings = {Manifest.permission.BLUETOOTH_ADVERTISE}),
        @Permission(alias = "location", strings = {Manifest.permission.ACCESS_FINE_LOCATION})
    }
)
public class PasihaiBluetoothPlugin extends Plugin {

    private static final String TAG = "PasihaiBluetooth";
    private static final UUID PASIHAI_SERVICE_UUID = UUID.fromString("a1b2c3d4-e5f6-7890-abcd-ef1234567890");
    private static final UUID MESSAGE_CHAR_UUID = UUID.fromString("a1b2c3d4-e5f6-7890-abcd-ef1234567891");
    private static final UUID ACK_CHAR_UUID = UUID.fromString("a1b2c3d4-e5f6-7890-abcd-ef1234567892");
    private static final UUID DISCOVERY_CHAR_UUID = UUID.fromString("a1b2c3d4-e5f6-7890-abcd-ef1234567893");
    private static final UUID DEVICE_INFO_CHAR_UUID = UUID.fromString("a1b2c3d4-e5f6-7890-abcd-ef1234567894");

    private static final int SCAN_DURATION_MS = 15000;
    private static final int CONNECTION_TIMEOUT_MS = 10000;
    private static final int MAX_RECONNECT_ATTEMPTS = 3;
    private static final int RECONNECT_DELAY_MS = 5000;
    private static final int MTU = 512;
    private static final int DEFAULT_BLE_MTU = 23;
    private static final int MAX_INBOUND_PACKET_BYTES = 65536;

    // State constants
    private static final String STATE_DISCONNECTED = "disconnected";
    private static final String STATE_SCANNING = "scanning";
    private static final String STATE_CONNECTING = "connecting";
    private static final String STATE_CONNECTED = "connected";
    private static final String STATE_PAIRED = "paired";
    private static final String STATE_ERROR = "error";

    // Message types
    private static final String MSG_HANDSHAKE = "handshake";
    private static final String MSG_HANDSHAKE_RESPONSE = "handshake_response";
    private static final String MSG_HANDSHAKE_CONFIRM = "handshake_confirm";
    private static final String MSG_MESSAGE = "message";
    private static final String MSG_ACK = "ack";
    private static final String MSG_PING = "ping";
    private static final String MSG_PONG = "pong";
    private static final String MSG_DISCONNECT = "disconnect";
    private static final String MSG_ERROR = "error";

    // BLE components
    private BluetoothAdapter bluetoothAdapter;
    private BluetoothLeScanner bleScanner;
    private BluetoothLeAdvertiser bleAdvertiser;
    private BluetoothManager bluetoothManager;

    // Connection state
    private BluetoothDevice connectedDevice;
    private BluetoothGatt bluetoothGatt;
    private Map<UUID, BluetoothGattCharacteristic> characteristics = new HashMap<>();
    private Map<String, PluginCall> pendingCalls = new ConcurrentHashMap<>();
    private Set<String> receivedMessageIds = new HashSet<>();
    private Set<String> acknowledgedIds = new HashSet<>();
    private Map<String, PendingMessage> pendingMessages = new ConcurrentHashMap<>();
    private volatile int negotiatedMtu = DEFAULT_BLE_MTU;
    private volatile boolean servicesDiscoveredForConnection = false;
    private final ByteArrayOutputStream inboundChunkBuffer = new ByteArrayOutputStream();
    private String currentState = STATE_DISCONNECTED;
    private Handler mainHandler = new Handler(Looper.getMainLooper());

    // Scanning
    private boolean isScanning = false;
    private ScanCallback scanCallback;
    private AdvertiseCallback advertiseCallback;
    private BluetoothGattCallback gattCallback;
    // Secure identity & PASIHAI-BT-V1 session state (always starts unverified; reset on disconnect)
    private PasihaiBluetoothIdentity identity;
    private volatile boolean secureSessionVerified = false;
    private SecretKey activeSessionKey;
    private SecretKey pendingSessionKey;
    private String activePeerDeviceId;
    private String pendingLocalChallenge;
    private String pendingRemoteChallenge;
    private String pendingPeerDeviceId;
    private String pendingPeerName;
    private String pendingPeerEcdhJwk;
    private String pendingPeerSigningJwk;
    private ECPublicKey pendingPeerSigningKey;
    private long txSeq = 0;
    private long lastRxSeq = -1;
    private boolean manualDisconnect = false;

    // Reconnection
    private int reconnectAttempts = 0;
    private Runnable reconnectRunnable;

    // Message handling
    private PluginCall connectCall;
    private PluginCall messageHandlerCall;
    private PluginCall disconnectHandlerCall;
    private PluginCall errorHandlerCall;

    private synchronized boolean ensureIdentity() {
        if (identity != null && identity.isReady()) return true;
        identity = PasihaiBluetoothIdentity.loadOrCreate(getContext());
        return identity != null && identity.isReady();
    }

    private void clearSecureSession() {
        secureSessionVerified = false;
        activeSessionKey = null;
        pendingSessionKey = null;
        activePeerDeviceId = null;
        pendingLocalChallenge = null;
        pendingRemoteChallenge = null;
        pendingPeerDeviceId = null;
        pendingPeerName = null;
        pendingPeerEcdhJwk = null;
        pendingPeerSigningJwk = null;
        pendingPeerSigningKey = null;
        txSeq = 0;
        lastRxSeq = -1;
    }

    @Override
    protected void handleOnDestroy() {
        stopScan();
        stopAdvertising();
        manualDisconnect = true;
        disconnect();
        mainHandler.removeCallbacksAndMessages(null);
        super.handleOnDestroy();
    }

    @PluginMethod
    public void isSupported(PluginCall call) {
        Context ctx = getContext();
        BluetoothAdapter adapter = bluetoothAdapter;
        if (adapter == null && ctx != null) {
            BluetoothManager mgr = (BluetoothManager) ctx.getSystemService(Context.BLUETOOTH_SERVICE);
            if (mgr != null) adapter = mgr.getAdapter();
        }
        boolean supported = ctx != null
            && adapter != null
            && ctx.getPackageManager().hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE);
        JSObject result = new JSObject();
        result.put("supported", supported);
        call.resolve(result);
    }

    @PluginMethod
    public void requestEnable(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) {
            call.reject("Context unavailable");
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
            && ActivityCompat.checkSelfPermission(ctx, Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
            requestBluetoothPermissions(call);
            return;
        }
        BluetoothManager mgr = (BluetoothManager) ctx.getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter adapter = mgr != null ? mgr.getAdapter() : bluetoothAdapter;
        if (adapter == null) {
            call.reject("Bluetooth is not supported on this device.");
            return;
        }
        if (adapter.isEnabled()) {
            call.resolve(new JSObject().put("enabled", true));
            return;
        }
        // Always request explicit user/system consent; never attempt silent enable.
        Intent enableIntent = new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE);
        startActivityForResult(call, enableIntent, "bluetoothEnableCallback");
    }

    @ActivityCallback
    private void bluetoothEnableCallback(PluginCall call, ActivityResult result) {
        if (call == null) return;
        boolean enabled = result != null && result.getResultCode() == Activity.RESULT_OK;
        if (enabled && bluetoothAdapter == null && getContext() != null) {
            BluetoothManager mgr = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
            if (mgr != null) bluetoothAdapter = mgr.getAdapter();
        }
        JSObject out = new JSObject();
        out.put("enabled", enabled && (bluetoothAdapter == null || bluetoothAdapter.isEnabled()));
        call.resolve(out);
    }

    @PluginMethod
    public void getState(PluginCall call) {
        JSObject result = new JSObject();
        result.put("state", currentState);
        call.resolve(result);
    }

    @PluginMethod
    public void initialize(PluginCall call) {
        if (!checkBluetoothPermissions()) {
            requestBluetoothPermissions(call);
            return;
        }

        try {
            Context ctx = getContext();
            if (ctx == null) {
                call.reject("Context unavailable");
                return;
            }
            bluetoothManager = (BluetoothManager) ctx.getSystemService(Context.BLUETOOTH_SERVICE);
            if (bluetoothManager == null) {
                call.reject("Bluetooth service unavailable");
                return;
            }
            bluetoothAdapter = bluetoothManager.getAdapter();
            if (bluetoothAdapter == null || !bluetoothAdapter.isEnabled()) {
                call.reject("Bluetooth not available or disabled");
                return;
            }
            bleScanner = bluetoothAdapter.getBluetoothLeScanner();
            bleAdvertiser = bluetoothAdapter.getBluetoothLeAdvertiser();
            if (bleScanner == null) {
                call.reject("Bluetooth LE scanner unavailable");
                return;
            }

            setupCallbacks();
            currentState = STATE_DISCONNECTED;
            call.resolve(new JSObject().put("initialized", true));
        } catch (Exception e) {
            Log.e(TAG, "Initialize failed", e);
            call.reject("Initialize failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void scanForDevices(PluginCall call) {
        if (!checkBluetoothPermissions()) {
            requestBluetoothPermissions(call);
            return;
        }
        if (bluetoothAdapter == null || !bluetoothAdapter.isEnabled()) {
            call.reject("Bluetooth not available or disabled");
            return;
        }
        if (bleScanner == null) {
            bleScanner = bluetoothAdapter.getBluetoothLeScanner();
        }
        if (bleScanner == null) {
            call.reject("Bluetooth LE scanner unavailable");
            return;
        }

        int duration = call.getInt("duration", SCAN_DURATION_MS);
        stopScan();

        List<ScanFilter> filters = new ArrayList<>();
        ScanFilter filter = new ScanFilter.Builder()
            .setServiceUuid(new ParcelUuid(PASIHAI_SERVICE_UUID))
            .build();
        filters.add(filter);

        ScanSettings settings = new ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
            .setCallbackType(ScanSettings.CALLBACK_TYPE_ALL_MATCHES)
            .setMatchMode(ScanSettings.MATCH_MODE_AGGRESSIVE)
            .setNumOfMatches(ScanSettings.MATCH_NUM_ONE_ADVERTISEMENT)
            .setReportDelay(0)
            .build();

        final Map<String, JSObject> foundDevices = new ConcurrentHashMap<>();
        scanCallback = new ScanCallback() {

            @Override
            public void onScanResult(int callbackType, ScanResult result) {
                if (result == null) return;
                BluetoothDevice device = result.getDevice();
                if (device == null) return;

                String deviceId = device.getAddress();
                if (deviceId == null) return;
                String name = null;
                try {
                    name = device.getName();
                } catch (SecurityException ignored) {}
                if (name == null || name.isEmpty()) {
                    ScanRecord record = result.getScanRecord();
                    if (record != null) name = record.getDeviceName();
                }
                if (name == null || name.isEmpty()) {
                    name = "PasiHai Device";
                }

                if (!foundDevices.containsKey(deviceId)) {
                    JSObject deviceInfo = new JSObject();
                    deviceInfo.put("id", deviceId);
                    deviceInfo.put("name", name);
                    deviceInfo.put("rssi", result.getRssi());
                    foundDevices.put(deviceId, deviceInfo);

                    notifyListeners("bluetoothDeviceFound", deviceInfo);
                }
            }

            @Override
            public void onBatchScanResults(List<ScanResult> results) {
                for (ScanResult result : results) {
                    onScanResult(ScanSettings.CALLBACK_TYPE_ALL_MATCHES, result);
                }
            }

            @Override
            public void onScanFailed(int errorCode) {
                Log.e(TAG, "Scan failed: " + errorCode);
                isScanning = false;
                JSObject error = new JSObject();
                error.put("error", "Scan failed: " + errorCode);
                notifyListeners("bluetoothScanError", error);
            }
        };

        isScanning = true;
        bleScanner.startScan(filters, settings, scanCallback);

        mainHandler.postDelayed(() -> {
            stopScan();
            JSObject result = new JSObject();
            JSArray deviceArray = new JSArray();
            for (JSObject deviceInfo : foundDevices.values()) {
                deviceArray.put(deviceInfo);
            }
            result.put("devices", deviceArray);
            call.resolve(result);
        }, duration);
    }

    @PluginMethod
    public void stopScan(PluginCall call) {
        stopScan();
        if (call != null) call.resolve();
    }

    private void stopScan() {
        if (isScanning && bleScanner != null && scanCallback != null) {
            try {
                bleScanner.stopScan(scanCallback);
            } catch (Exception e) {
                Log.w(TAG, "stopScan error", e);
            } finally {
                isScanning = false;
            }
        }
    }

    private void stopAdvertising() {
        if (bleAdvertiser != null && advertiseCallback != null) {
            try {
                bleAdvertiser.stopAdvertising(advertiseCallback);
            } catch (SecurityException ignored) {
            } finally {
                advertiseCallback = null;
            }
        }
    }

    @PluginMethod
    public void connect(PluginCall call) {
        if (!ensureIdentity()) {
            call.reject("Secure PasiHai device identity is not configured; Bluetooth connection cannot proceed.");
            return;
        }
        manualDisconnect = false;
        clearSecureSession();
        String deviceId = call.getString("deviceId");
        if (deviceId == null) {
            call.reject("deviceId required");
            return;
        }
        if (!secureSessionVerified || getPublicKey().isEmpty() || getSigningPublicKey().isEmpty()) {
            call.reject("Secure PasiHai device identity is not configured; Bluetooth connection is blocked.");
            return;
        }

        if (bluetoothAdapter == null || !bluetoothAdapter.isEnabled()) {
            call.reject("Bluetooth not available or disabled");
            return;
        }

        if (STATE_CONNECTED.equals(currentState) || STATE_PAIRED.equals(currentState)) {
            JSObject result = new JSObject();
            result.put("connected", true);
            result.put("deviceId", connectedDevice != null ? connectedDevice.getAddress() : deviceId);
            result.put("deviceName", connectedDevice != null ? connectedDevice.getName() : null);
            call.resolve(result);
            return;
        }
        if (STATE_CONNECTING.equals(currentState)) {
            call.reject("Already connecting");
            return;
        }

        BluetoothDevice device = bluetoothAdapter.getRemoteDevice(deviceId);
        if (device == null) {
            call.reject("Device not found");
            return;
        }

        currentState = STATE_CONNECTING;
        connectedDevice = device;
        connectCall = call;

        mainHandler.postDelayed(() -> {
            if (STATE_CONNECTING.equals(currentState) && connectedDevice == device) {
                currentState = STATE_DISCONNECTED;
                reconnectAttempts = 0;
                notifyConnectionFailed("Connection timeout");
            }
        }, CONNECTION_TIMEOUT_MS);

        bluetoothGatt = device.connectGatt(getContext(), false, gattCallback);
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        manualDisconnect = true;
        disconnect();
        if (call != null) call.resolve();
    }

    private void disconnect() {
        if (reconnectRunnable != null) {
            mainHandler.removeCallbacks(reconnectRunnable);
            reconnectRunnable = null;
        }
        if (bluetoothGatt != null) {
            try {
                bluetoothGatt.close();
            } catch (Exception e) {
                Log.w(TAG, "Close error", e);
            }
            bluetoothGatt = null;
        }
        connectedDevice = null;
        characteristics.clear();
        rejectAllPendingMessages("Bluetooth disconnected before acknowledgement.");
        receivedMessageIds.clear();
        acknowledgedIds.clear();
        clearSecureSession();
        currentState = STATE_DISCONNECTED;
        reconnectAttempts = 0;
        if (connectCall != null) {
            connectCall.reject("Bluetooth disconnected before connection completed.");
            connectCall = null;
        }
    }

    private void rejectAllPendingMessages(String reason) {
        for (Map.Entry<String, PendingMessage> entry : pendingMessages.entrySet()) {
            PendingMessage pending = entry.getValue();
            if (pending != null && pending.call != null) {
                pending.call.reject(reason);
            }
        }
        pendingMessages.clear();
    }

    @PluginMethod
    public void sendMessage(PluginCall call) {
        if (!secureSessionVerified || activeSessionKey == null || activePeerDeviceId == null || !ensureIdentity()) {
            call.reject("Secure PasiHai peer verification is unavailable; Bluetooth message was not sent.");
            return;
        }
        if ((!STATE_CONNECTED.equals(currentState) && !STATE_PAIRED.equals(currentState)) || bluetoothGatt == null) {
            call.reject("Not connected");
            return;
        }

        String messageJson = call.getString("message");
        if (messageJson == null) {
            call.reject("Message required");
            return;
        }

        BluetoothGattCharacteristic characteristic = characteristics.get(MESSAGE_CHAR_UUID);
        if (characteristic == null) {
            call.reject("Message characteristic not available");
            return;
        }

        String messageId = call.getString("messageId", "msg_" + System.currentTimeMillis());
        String wireFrame;
        try {
            long seq = ++txSeq;
            byte[] aad = P2pCrypto.buildMessageAad(identity.getDeviceId(), activePeerDeviceId, messageId, seq);
            byte[] sealed = P2pCrypto.encryptAesGcm(
                activeSessionKey,
                messageJson.getBytes(StandardCharsets.UTF_8),
                aad
            );
            JSObject envelope = new JSObject();
            envelope.put("type", MSG_MESSAGE);
            envelope.put("v", P2pCrypto.PROTOCOL_VERSION);
            envelope.put("messageId", messageId);
            envelope.put("seq", seq);
            envelope.put("payload", P2pCrypto.base64UrlEncode(sealed));
            wireFrame = envelope.toString();
        } catch (Exception e) {
            call.reject("Failed to encrypt Bluetooth message: " + e.getMessage());
            return;
        }

        PendingMessage pending = new PendingMessage(messageId, call);
        pendingMessages.put(messageId, pending);

        // Split encrypted envelope into chunks sized for the negotiated ATT MTU
        byte[] data = wireFrame.getBytes(StandardCharsets.UTF_8);
        int chunkSize = Math.max(20, negotiatedMtu - 3);
        List<byte[]> chunks = new ArrayList<>();
        for (int i = 0; i < data.length; i += chunkSize) {
            chunks.add(Arrays.copyOfRange(data, i, Math.min(i + chunkSize, data.length)));
        }

        sendChunks(messageId, chunks, 0);
    }

    private void sendChunks(String messageId, List<byte[]> chunks, int index) {
        if (index >= chunks.size()) {
            // All chunks sent, wait for ACK
            mainHandler.postDelayed(() -> {
                PendingMessage pending = pendingMessages.get(messageId);
                if (pending != null && !acknowledgedIds.contains(messageId)) {
                    pendingMessages.remove(messageId);
                    pending.call.reject("ACK timeout");
                }
            }, 10000);
            return;
        }

        BluetoothGattCharacteristic characteristic = characteristics.get(MESSAGE_CHAR_UUID);
        if (characteristic == null || bluetoothGatt == null) {
            PendingMessage removed = pendingMessages.remove(messageId);
            if (removed != null && removed.call != null) removed.call.reject("Characteristic unavailable");
            return;
        }

        characteristic.setValue(chunks.get(index));
        characteristic.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);
        boolean success = bluetoothGatt.writeCharacteristic(characteristic);

        if (!success) {
            PendingMessage removed = pendingMessages.remove(messageId);
            if (removed != null && removed.call != null) removed.call.reject("Write failed");
        } else {
            mainHandler.postDelayed(() -> sendChunks(messageId, chunks, index + 1), 50);
        }
    }

    @PluginMethod
    public void setMessageHandler(PluginCall call) {
        call.setKeepAlive(true);
        messageHandlerCall = call;
    }

    @PluginMethod
    public void setDisconnectHandler(PluginCall call) {
        call.setKeepAlive(true);
        disconnectHandlerCall = call;
    }

    @PluginMethod
    public void setErrorHandler(PluginCall call) {
        call.setKeepAlive(true);
        errorHandlerCall = call;
    }

    @PluginMethod
    public void getConnectionInfo(PluginCall call) {
        JSObject info = new JSObject();
        info.put("state", currentState);
        info.put("deviceId", connectedDevice != null ? connectedDevice.getAddress() : null);
        info.put("peerDeviceId", activePeerDeviceId);
        info.put("deviceName", connectedDevice != null ? connectedDevice.getName() : null);
        info.put("connected", STATE_CONNECTED.equals(currentState) || STATE_PAIRED.equals(currentState));
        info.put("paired", STATE_PAIRED.equals(currentState));
        info.put("secureSessionVerified", secureSessionVerified);
        info.put("identityReady", ensureIdentity());
        info.put("supported", bluetoothAdapter != null && getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE));
        call.resolve(info);
    }

    @PluginMethod
    public void getDeviceIdentity(PluginCall call) {
        if (!ensureIdentity()) {
            call.reject("Unable to initialize secure Bluetooth device identity.");
            return;
        }
        JSObject result = new JSObject();
        result.put("ready", true);
        result.put("protocolVersion", P2pCrypto.PROTOCOL_VERSION);
        result.put("deviceId", identity.getDeviceId());
        result.put("publicKey", identity.getEcdhPublicKeyJwk());
        result.put("signingPublicKey", identity.getSigningPublicKeyJwk());
        result.put("fingerprint", identity.getFingerprint());
        call.resolve(result);
    }

    @PluginMethod
    public void getTrustedDevices(PluginCall call) {
        if (!ensureIdentity()) {
            call.reject("Unable to initialize secure Bluetooth device identity.");
            return;
        }
        JSObject result = new JSObject();
        result.put("devices", identity.listTrustedDevices());
        call.resolve(result);
    }

    @PluginMethod
    public void setDeviceTrustLevel(PluginCall call) {
        if (!ensureIdentity()) {
            call.reject("Unable to initialize secure Bluetooth device identity.");
            return;
        }
        String deviceId = call.getString("deviceId");
        Integer trustLevel = call.getInt("trustLevel");
        if (deviceId == null || trustLevel == null || trustLevel < 0 || trustLevel > 3) {
            call.reject("Valid deviceId and trustLevel (0-3) are required.");
            return;
        }
        if (!identity.setTrustLevel(deviceId, trustLevel)) {
            call.reject("Trusted device not found.");
            return;
        }
        JSObject result = new JSObject();
        result.put("deviceId", deviceId);
        result.put("trustLevel", trustLevel);
        call.resolve(result);
    }

    @PluginMethod
    public void removeTrustedDevice(PluginCall call) {
        if (!ensureIdentity()) {
            call.reject("Unable to initialize secure Bluetooth device identity.");
            return;
        }
        String deviceId = call.getString("deviceId");
        if (deviceId == null) {
            call.reject("deviceId is required.");
            return;
        }
        JSObject result = new JSObject();
        result.put("removed", identity.removeTrustedDevice(deviceId));
        call.resolve(result);
    }

    @PluginMethod
    public void blockDevice(PluginCall call) {
        if (!ensureIdentity()) {
            call.reject("Unable to initialize secure Bluetooth device identity.");
            return;
        }
        String deviceId = call.getString("deviceId");
        if (deviceId == null || deviceId.isEmpty()) {
            call.reject("deviceId is required.");
            return;
        }
        identity.blockDevice(deviceId);
        if (deviceId.equals(activePeerDeviceId) || deviceId.equals(pendingPeerDeviceId)) {
            manualDisconnect = true;
            disconnect();
        }
        JSObject result = new JSObject();
        result.put("blocked", true);
        call.resolve(result);
    }

    @PluginMethod
    public void unblockDevice(PluginCall call) {
        if (!ensureIdentity()) {
            call.reject("Unable to initialize secure Bluetooth device identity.");
            return;
        }
        String deviceId = call.getString("deviceId");
        if (deviceId == null || deviceId.isEmpty()) {
            call.reject("deviceId is required.");
            return;
        }
        identity.unblockDevice(deviceId);
        JSObject result = new JSObject();
        result.put("blocked", false);
        call.resolve(result);
    }

    // Permission handling
    private boolean checkBluetoothPermissions() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return ActivityCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED
                && ActivityCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED
                && ActivityCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_ADVERTISE) == PackageManager.PERMISSION_GRANTED;
        } else {
            return ActivityCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH) == PackageManager.PERMISSION_GRANTED
                && ActivityCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_ADMIN) == PackageManager.PERMISSION_GRANTED
                && ActivityCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        }
    }

    private void requestBluetoothPermissions(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            requestPermissionForAliases(
                new String[]{"bluetooth_scan", "bluetooth_connect", "bluetooth_advertise"},
                call,
                "bluetoothPermissionsCallback"
            );
        } else {
            requestPermissionForAliases(
                new String[]{"bluetooth", "location"},
                call,
                "bluetoothPermissionsCallback"
            );
        }
    }

    @PermissionCallback
    private void bluetoothPermissionsCallback(PluginCall call) {
        if (checkBluetoothPermissions()) {
            initialize(call);
        } else {
            call.reject("Bluetooth permissions denied");
        }
    }

    // Callback setup
    private void setupCallbacks() {
        gattCallback = new BluetoothGattCallback() {
            @Override
            public void onConnectionStateChange(BluetoothGatt gatt, int status, int newState) {
                if (newState == BluetoothProfile.STATE_CONNECTED) {
                    Log.d(TAG, "Connected to GATT server");
                    negotiatedMtu = DEFAULT_BLE_MTU;
                    servicesDiscoveredForConnection = false;
                    synchronized (inboundChunkBuffer) {
                        inboundChunkBuffer.reset();
                    }
                    boolean mtuRequested = false;
                    try {
                        mtuRequested = gatt.requestMtu(MTU);
                    } catch (SecurityException e) {
                        Log.w(TAG, "requestMtu security exception; falling back to default MTU", e);
                    }
                    if (!mtuRequested) {
                        servicesDiscoveredForConnection = true;
                        gatt.discoverServices();
                    } else {
                        mainHandler.postDelayed(() -> {
                            if (!servicesDiscoveredForConnection && bluetoothGatt == gatt) {
                                servicesDiscoveredForConnection = true;
                                Log.w(TAG, "MTU callback timed out; discovering services with default MTU " + negotiatedMtu);
                                try {
                                    gatt.discoverServices();
                                } catch (SecurityException e) {
                                    Log.w(TAG, "discoverServices fallback failed", e);
                                }
                            }
                        }, 2000);
                    }
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                    Log.d(TAG, "Disconnected from GATT server");
                    handleDisconnect(STATE_DISCONNECTED);
                }
            }

            @Override
            public void onMtuChanged(BluetoothGatt gatt, int mtu, int status) {
                if (status == BluetoothGatt.GATT_SUCCESS && mtu >= DEFAULT_BLE_MTU) {
                    negotiatedMtu = Math.min(MTU, mtu);
                    Log.d(TAG, "Negotiated BLE MTU: " + negotiatedMtu);
                } else {
                    negotiatedMtu = DEFAULT_BLE_MTU;
                    Log.w(TAG, "MTU negotiation failed (status=" + status + "), using default " + DEFAULT_BLE_MTU);
                }
                if (!servicesDiscoveredForConnection) {
                    servicesDiscoveredForConnection = true;
                    try {
                        gatt.discoverServices();
                    } catch (SecurityException e) {
                        Log.w(TAG, "discoverServices failed after MTU change", e);
                    }
                }
            }

            @Override
            public void onServicesDiscovered(BluetoothGatt gatt, int status) {
                if (status == BluetoothGatt.GATT_SUCCESS) {
                    setupCharacteristics(gatt);
                    if (!ensureIdentity() || getPublicKey().isEmpty() || getSigningPublicKey().isEmpty()) {
                        notifyConnectionFailed("Secure PasiHai device identity is not configured; refusing Bluetooth pairing.");
                        manualDisconnect = true;
                        disconnect();
                        return;
                    }
                    secureSessionVerified = false;
                    currentState = STATE_CONNECTING;
                    exchangeDeviceInfo();
                }
            }

            @Override
            public void onCharacteristicChanged(BluetoothGatt gatt, BluetoothGattCharacteristic characteristic) {
                handleCharacteristicChanged(characteristic);
            }

            @Override
            public void onCharacteristicWrite(BluetoothGatt gatt, BluetoothGattCharacteristic characteristic, int status) {
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    Log.w(TAG, "Write failed: " + status);
                }
            }

            @Override
            public void onDescriptorWrite(BluetoothGatt gatt, BluetoothGattDescriptor descriptor, int status) {
                if (status == BluetoothGatt.GATT_SUCCESS) {
                    Log.d(TAG, "Notifications enabled for: " + descriptor.getCharacteristic().getUuid());
                }
            }
        };
    }

    private void setupCharacteristics(BluetoothGatt gatt) {
        BluetoothGattService service = gatt.getService(PASIHAI_SERVICE_UUID);
        if (service == null) {
            notifyConnectionFailed("PasiHai service not found");
            return;
        }

        UUID[] charUuids = {MESSAGE_CHAR_UUID, ACK_CHAR_UUID, DISCOVERY_CHAR_UUID, DEVICE_INFO_CHAR_UUID};
        for (UUID uuid : charUuids) {
            BluetoothGattCharacteristic ch = service.getCharacteristic(uuid);
            if (ch != null) {
                characteristics.put(uuid, ch);
                if (uuid.equals(MESSAGE_CHAR_UUID) || uuid.equals(ACK_CHAR_UUID)) {
                    gatt.setCharacteristicNotification(ch, true);
                    BluetoothGattDescriptor descriptor = ch.getDescriptor(UUID.fromString("00002902-0000-1000-8000-00805f9b34fb"));
                    if (descriptor != null) {
                        descriptor.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);
                        gatt.writeDescriptor(descriptor);
                    }
                }
            }
        }
    }

    private void exchangeDeviceInfo() {
        if (!ensureIdentity() || bluetoothGatt == null) {
            notifyConnectionFailed("Secure PasiHai device identity is not configured; refusing Bluetooth pairing.");
            manualDisconnect = true;
            disconnect();
            return;
        }
        BluetoothGattCharacteristic target = characteristics.get(DEVICE_INFO_CHAR_UUID);
        if (target == null) target = characteristics.get(MESSAGE_CHAR_UUID);
        if (target == null) {
            notifyConnectionFailed("Handshake characteristic not available.");
            manualDisconnect = true;
            disconnect();
            return;
        }

        clearSecureSession();
        pendingLocalChallenge = P2pCrypto.randomChallenge();

        JSObject hello = new JSObject();
        hello.put("type", MSG_HANDSHAKE);
        hello.put("v", P2pCrypto.PROTOCOL_VERSION);
        hello.put("deviceId", identity.getDeviceId());
        hello.put("deviceName", "PasiHai Device");
        hello.put("publicKey", identity.getEcdhPublicKeyJwk());
        hello.put("signingPublicKey", identity.getSigningPublicKeyJwk());
        hello.put("challenge", pendingLocalChallenge);
        hello.put("timestamp", System.currentTimeMillis());

        writePacketToCharacteristic(target, hello);
    }

    private void handleCharacteristicChanged(BluetoothGattCharacteristic characteristic) {
        byte[] value = characteristic.getValue();
        if (value == null || value.length == 0) return;

        String raw;
        synchronized (inboundChunkBuffer) {
            if (inboundChunkBuffer.size() == 0) {
                String single = new String(value, StandardCharsets.UTF_8);
                try {
                    new JSObject(single);
                    raw = single;
                } catch (Exception ignored) {
                    String trimmed = single.trim();
                    if (!trimmed.startsWith("{") || value.length > MAX_INBOUND_PACKET_BYTES) {
                        Log.w(TAG, "Dropping malformed or oversized BLE packet chunk (" + value.length + " bytes)");
                        return;
                    }
                    inboundChunkBuffer.write(value, 0, value.length);
                    return;
                }
            } else {
                if (inboundChunkBuffer.size() + value.length > MAX_INBOUND_PACKET_BYTES) {
                    Log.w(TAG, "Inbound BLE chunk buffer exceeded " + MAX_INBOUND_PACKET_BYTES + " bytes; resetting");
                    inboundChunkBuffer.reset();
                    return;
                }
                inboundChunkBuffer.write(value, 0, value.length);
                String combined = new String(inboundChunkBuffer.toByteArray(), StandardCharsets.UTF_8);
                try {
                    new JSObject(combined);
                    inboundChunkBuffer.reset();
                    raw = combined;
                } catch (Exception ignored) {
                    // Wait for remaining BLE chunks to complete the JSON packet.
                    return;
                }
            }
        }

        try {
            JSObject packet = new JSObject(raw);
            String type = packet.getString("type");
            if (type == null) return;

            switch (type) {
                case MSG_HANDSHAKE:
                    handleHandshake(packet);
                    break;
                case MSG_HANDSHAKE_RESPONSE:
                    handleHandshakeResponse(packet);
                    break;
                case MSG_HANDSHAKE_CONFIRM:
                    handleHandshakeConfirm(packet);
                    break;
                case MSG_MESSAGE:
                    handleIncomingMessage(packet);
                    break;
                case MSG_ACK:
                    handleAck(packet);
                    break;
                case MSG_PING:
                    if (secureSessionVerified) sendPong(packet.getString("messageId"));
                    break;
                case MSG_PONG:
                    break;
                case MSG_DISCONNECT:
                    handleDisconnectPacket(packet);
                    break;
                case MSG_ERROR:
                    handleErrorPacket(packet);
                    break;
                default:
                    Log.w(TAG, "Ignoring unknown packet type: " + type);
                    break;
            }
        } catch (Exception e) {
            Log.e(TAG, "Handle message error", e);
        }
    }

    private void handleHandshake(JSObject packet) {
        if (!ensureIdentity()) {
            failHandshake("Secure PasiHai device identity is not configured.");
            return;
        }
        String peerId = packet.getString("deviceId");
        String version = packet.getString("v");
        String peerEcdhRaw = packet.getString("publicKey");
        String peerSigningRaw = packet.getString("signingPublicKey");
        String initiatorChallenge = packet.getString("challenge");
        long ts = packet.optLong("timestamp", 0L);

        if (peerId == null || peerId.isEmpty() || peerId.equals(identity.getDeviceId())
            || !P2pCrypto.PROTOCOL_VERSION.equals(version)
            || initiatorChallenge == null || initiatorChallenge.length() < 32
            || !P2pCrypto.isTimestampFresh(ts, System.currentTimeMillis())) {
            failHandshake("Invalid or stale Bluetooth handshake request.");
            return;
        }
        if (identity.isBlocked(peerId)) {
            sendError("Device blocked");
            failHandshake("Peer device is blocked.");
            return;
        }

        try {
            ECPublicKey peerEcdh = P2pCrypto.importPublicKeyJwk(peerEcdhRaw);
            ECPublicKey peerSigning = P2pCrypto.importPublicKeyJwk(peerSigningRaw);
            String canonicalEcdh = P2pCrypto.exportPublicKeyJwk(peerEcdh);
            String canonicalSigning = P2pCrypto.exportPublicKeyJwk(peerSigning);

            if (!identity.matchesPinnedSigningKey(peerId, canonicalSigning)) {
                sendError("Identity key mismatch");
                failHandshake("Peer signing key does not match previously pinned key.");
                return;
            }

            clearSecureSession();
            String responderChallenge = P2pCrypto.randomChallenge();
            long now = System.currentTimeMillis();
            String transcript = P2pCrypto.buildResponseTranscript(
                initiatorChallenge,
                identity.getDeviceId(),
                peerId,
                identity.getEcdhPublicKeyJwk(),
                responderChallenge,
                now
            );
            byte[] sig = identity.sign(transcript);
            SecretKey derived = identity.deriveSessionKey(peerEcdh, initiatorChallenge, responderChallenge, peerId);

            pendingPeerDeviceId = peerId;
            pendingPeerName = packet.getString("deviceName");
            pendingPeerEcdhJwk = canonicalEcdh;
            pendingPeerSigningJwk = canonicalSigning;
            pendingPeerSigningKey = peerSigning;
            pendingRemoteChallenge = initiatorChallenge;
            pendingLocalChallenge = responderChallenge;
            pendingSessionKey = derived;

            JSObject response = new JSObject();
            response.put("type", MSG_HANDSHAKE_RESPONSE);
            response.put("v", P2pCrypto.PROTOCOL_VERSION);
            response.put("deviceId", identity.getDeviceId());
            response.put("deviceName", "PasiHai Device");
            response.put("publicKey", identity.getEcdhPublicKeyJwk());
            response.put("signingPublicKey", identity.getSigningPublicKeyJwk());
            response.put("challenge", responderChallenge);
            response.put("signature", P2pCrypto.base64UrlEncode(sig));
            response.put("timestamp", now);

            sendMessagePacket(response);
        } catch (Exception e) {
            failHandshake("Handshake verification error: " + e.getMessage());
        }
    }

    private void handleHandshakeResponse(JSObject packet) {
        if (!ensureIdentity() || pendingLocalChallenge == null) {
            failHandshake("Unexpected Bluetooth handshake response.");
            return;
        }
        String peerId = packet.getString("deviceId");
        String version = packet.getString("v");
        String peerEcdhRaw = packet.getString("publicKey");
        String peerSigningRaw = packet.getString("signingPublicKey");
        String responderChallenge = packet.getString("challenge");
        String sigB64 = packet.getString("signature");
        long ts = packet.optLong("timestamp", 0L);

        if (peerId == null || peerId.isEmpty() || peerId.equals(identity.getDeviceId())
            || !P2pCrypto.PROTOCOL_VERSION.equals(version)
            || responderChallenge == null || responderChallenge.length() < 32
            || sigB64 == null || !P2pCrypto.isTimestampFresh(ts, System.currentTimeMillis())) {
            failHandshake("Invalid or stale Bluetooth handshake response.");
            return;
        }
        if (identity.isBlocked(peerId)) {
            sendError("Device blocked");
            failHandshake("Peer device is blocked.");
            return;
        }

        try {
            ECPublicKey peerEcdh = P2pCrypto.importPublicKeyJwk(peerEcdhRaw);
            ECPublicKey peerSigning = P2pCrypto.importPublicKeyJwk(peerSigningRaw);
            String canonicalEcdh = P2pCrypto.exportPublicKeyJwk(peerEcdh);
            String canonicalSigning = P2pCrypto.exportPublicKeyJwk(peerSigning);

            if (!identity.matchesPinnedSigningKey(peerId, canonicalSigning)) {
                sendError("Identity key mismatch");
                failHandshake("Peer signing key does not match previously pinned key.");
                return;
            }

            String expectedTranscript = P2pCrypto.buildResponseTranscript(
                pendingLocalChallenge,
                peerId,
                identity.getDeviceId(),
                canonicalEcdh,
                responderChallenge,
                ts
            );
            byte[] peerSig = P2pCrypto.base64UrlDecode(sigB64);
            if (!P2pCrypto.verifyP1363(peerSigning, expectedTranscript.getBytes(StandardCharsets.UTF_8), peerSig)) {
                sendError("Invalid signature");
                failHandshake("Peer handshake signature verification failed.");
                return;
            }

            SecretKey derived = identity.deriveSessionKey(peerEcdh, pendingLocalChallenge, responderChallenge, peerId);
            long now = System.currentTimeMillis();
            String confirmTranscript = P2pCrypto.buildConfirmTranscript(
                responderChallenge,
                identity.getDeviceId(),
                peerId,
                identity.getEcdhPublicKeyJwk(),
                pendingLocalChallenge,
                now
            );
            byte[] confirmSig = identity.sign(confirmTranscript);

            JSObject confirm = new JSObject();
            confirm.put("type", MSG_HANDSHAKE_CONFIRM);
            confirm.put("v", P2pCrypto.PROTOCOL_VERSION);
            confirm.put("deviceId", identity.getDeviceId());
            confirm.put("signature", P2pCrypto.base64UrlEncode(confirmSig));
            confirm.put("timestamp", now);
            sendMessagePacket(confirm);

            int trustLevel = identity.recordVerifiedPeer(
                peerId,
                packet.getString("deviceName"),
                canonicalEcdh,
                canonicalSigning,
                1
            );
            activateVerifiedSession(peerId, derived, trustLevel);
        } catch (Exception e) {
            failHandshake("Handshake response error: " + e.getMessage());
        }
    }

    private void handleHandshakeConfirm(JSObject packet) {
        if (!ensureIdentity() || pendingSessionKey == null || pendingPeerSigningKey == null
            || pendingLocalChallenge == null || pendingRemoteChallenge == null || pendingPeerDeviceId == null) {
            failHandshake("Unexpected Bluetooth handshake confirmation.");
            return;
        }
        String peerId = packet.getString("deviceId");
        String version = packet.getString("v");
        String sigB64 = packet.getString("signature");
        long ts = packet.optLong("timestamp", 0L);

        if (!pendingPeerDeviceId.equals(peerId)
            || !P2pCrypto.PROTOCOL_VERSION.equals(version)
            || sigB64 == null
            || !P2pCrypto.isTimestampFresh(ts, System.currentTimeMillis())) {
            failHandshake("Invalid or stale Bluetooth handshake confirmation.");
            return;
        }

        try {
            String expectedTranscript = P2pCrypto.buildConfirmTranscript(
                pendingLocalChallenge,
                peerId,
                identity.getDeviceId(),
                pendingPeerEcdhJwk,
                pendingRemoteChallenge,
                ts
            );
            byte[] peerSig = P2pCrypto.base64UrlDecode(sigB64);
            if (!P2pCrypto.verifyP1363(pendingPeerSigningKey, expectedTranscript.getBytes(StandardCharsets.UTF_8), peerSig)) {
                sendError("Invalid confirmation signature");
                failHandshake("Peer confirmation signature verification failed.");
                return;
            }
            int trustLevel = identity.recordVerifiedPeer(
                peerId,
                pendingPeerName,
                pendingPeerEcdhJwk,
                pendingPeerSigningJwk,
                1
            );
            SecretKey session = pendingSessionKey;
            activateVerifiedSession(peerId, session, trustLevel);
        } catch (Exception e) {
            failHandshake("Handshake confirmation error: " + e.getMessage());
        }
    }

    private void activateVerifiedSession(String peerId, SecretKey sessionKey, int trustLevel) {
        activeSessionKey = sessionKey;
        activePeerDeviceId = peerId;
        secureSessionVerified = true;
        pendingSessionKey = null;
        pendingLocalChallenge = null;
        pendingRemoteChallenge = null;
        pendingPeerDeviceId = null;
        pendingPeerName = null;
        pendingPeerEcdhJwk = null;
        pendingPeerSigningJwk = null;
        pendingPeerSigningKey = null;
        txSeq = 0;
        lastRxSeq = -1;
        reconnectAttempts = 0;
        currentState = STATE_PAIRED;

        notifyListeners("bluetoothPaired", new JSObject()
            .put("deviceId", peerId)
            .put("trustLevel", trustLevel)
            .put("protocolVersion", P2pCrypto.PROTOCOL_VERSION));
        notifyConnectionSuccess();
    }

    private void failHandshake(String reason) {
        clearSecureSession();
        notifyConnectionFailed(reason);
        manualDisconnect = true;
        disconnect();
    }

    private void handleIncomingMessage(JSObject packet) {
        if (!secureSessionVerified || activeSessionKey == null || activePeerDeviceId == null || !ensureIdentity()) {
            Log.w(TAG, "Dropping unverified incoming Bluetooth message");
            return;
        }
        String messageId = packet.getString("messageId");
        String payloadB64 = packet.getString("payload");
        long seq = packet.optLong("seq", -1L);
        if (messageId == null || payloadB64 == null || seq <= 0) return;

        // Deduplication
        if (receivedMessageIds.contains(messageId)) {
            sendAck(messageId);
            return;
        }
        // Strict monotonic sequence check against replay
        if (seq <= lastRxSeq) {
            Log.w(TAG, "Dropping replayed/out-of-order Bluetooth message seq=" + seq);
            return;
        }

        String plaintext;
        try {
            byte[] aad = P2pCrypto.buildMessageAad(activePeerDeviceId, identity.getDeviceId(), messageId, seq);
            byte[] raw = P2pCrypto.decryptAesGcm(activeSessionKey, P2pCrypto.base64UrlDecode(payloadB64), aad);
            plaintext = new String(raw, StandardCharsets.UTF_8);
        } catch (Exception e) {
            Log.w(TAG, "Failed to authenticate incoming Bluetooth message", e);
            sendError("Authentication failed");
            return;
        }

        lastRxSeq = seq;
        receivedMessageIds.add(messageId);
        if (receivedMessageIds.size() > 1000) {
            receivedMessageIds.remove(receivedMessageIds.iterator().next());
        }
        identity.updateLastSeen(activePeerDeviceId);
        sendAck(messageId);

        JSObject delivered = new JSObject();
        delivered.put("type", MSG_MESSAGE);
        delivered.put("messageId", messageId);
        delivered.put("seq", seq);
        delivered.put("senderDeviceId", activePeerDeviceId);
        delivered.put("message", plaintext);
        delivered.put("verified", true);
        delivered.put("timestamp", System.currentTimeMillis());

        if (messageHandlerCall != null) {
            messageHandlerCall.resolve(delivered);
        } else {
            notifyListeners("bluetoothMessageReceived", delivered);
        }
    }

    private void handleAck(JSObject packet) {
        String messageId = packet.getString("messageId");
        if (messageId == null) return;

        acknowledgedIds.add(messageId);
        PendingMessage pending = pendingMessages.remove(messageId);
        if (pending != null) {
            pending.call.resolve(new JSObject().put("acked", true).put("messageId", messageId));
        }
    }

    private void handleDisconnectPacket(JSObject packet) {
        String reason = packet.getString("reason");
        handleDisconnect(reason);
    }

    private void handleErrorPacket(JSObject packet) {
        String error = packet.getString("error");
        if (errorHandlerCall != null) {
            errorHandlerCall.resolve(new JSObject().put("error", error));
        }
        notifyListeners("bluetoothError", new JSObject().put("error", error));
    }

    private void sendAck(String messageId) {
        JSObject ack = new JSObject();
        ack.put("type", MSG_ACK);
        ack.put("messageId", messageId);
        ack.put("timestamp", System.currentTimeMillis());
        sendMessagePacket(ack);
    }

    private void sendPong(String messageId) {
        JSObject pong = new JSObject();
        pong.put("type", MSG_PONG);
        pong.put("messageId", messageId);
        pong.put("timestamp", System.currentTimeMillis());
        sendMessagePacket(pong);
    }

    private void sendMessagePacket(JSObject packet) {
        if (bluetoothGatt == null) return;
        BluetoothGattCharacteristic characteristic = characteristics.get(MESSAGE_CHAR_UUID);
        if (characteristic != null) {
            writePacketToCharacteristic(characteristic, packet);
        }
    }

    private void writePacketToCharacteristic(BluetoothGattCharacteristic characteristic, JSObject packet) {
        if (bluetoothGatt == null || characteristic == null || packet == null) return;
        byte[] data = packet.toString().getBytes(StandardCharsets.UTF_8);
        characteristic.setValue(data);
        characteristic.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);
        bluetoothGatt.writeCharacteristic(characteristic);
    }

    private void sendError(String error) {
        JSObject errorPacket = new JSObject();
        errorPacket.put("type", MSG_ERROR);
        errorPacket.put("error", error);
        errorPacket.put("timestamp", System.currentTimeMillis());
        sendMessagePacket(errorPacket);
    }

    private void reconnectToDevice(String deviceId) {
        if (deviceId == null || bluetoothAdapter == null) return;
        if (connectedDevice == null || !deviceId.equals(connectedDevice.getAddress())) return;
        if (!bluetoothAdapter.isEnabled()) return;
        if (STATE_CONNECTED.equals(currentState) || STATE_CONNECTING.equals(currentState)) return;
        try {
            BluetoothDevice device = bluetoothAdapter.getRemoteDevice(deviceId);
            if (bluetoothGatt != null) {
                try { bluetoothGatt.close(); } catch (Exception ignored) {}
                bluetoothGatt = null;
            }
            connectedDevice = device;
            currentState = STATE_CONNECTING;
            bluetoothGatt = device.connectGatt(getContext(), false, gattCallback);
            if (bluetoothGatt == null) currentState = STATE_DISCONNECTED;
            mainHandler.postDelayed(() -> {
                if (STATE_CONNECTING.equals(currentState) && connectedDevice == device) {
                    currentState = STATE_DISCONNECTED;
                    if (bluetoothGatt != null) {
                        try { bluetoothGatt.close(); } catch (Exception ignored) {}
                        bluetoothGatt = null;
                    }
                    notifyConnectionFailed(STATE_DISCONNECTED);
                }
            }, CONNECTION_TIMEOUT_MS);
        } catch (Exception e) {
            Log.e(TAG, TAG, e);
            currentState = STATE_DISCONNECTED;
        }
    }

    private void handleDisconnect(String reason) {
        clearSecureSession();
        negotiatedMtu = DEFAULT_BLE_MTU;
        servicesDiscoveredForConnection = false;
        synchronized (inboundChunkBuffer) {
            inboundChunkBuffer.reset();
        }
        rejectAllPendingMessages("Bluetooth disconnected: " + reason);
        currentState = STATE_DISCONNECTED;
        if (connectCall != null) {
            connectCall.reject("Bluetooth disconnected during connection: " + reason);
            connectCall = null;
        }
        if (disconnectHandlerCall != null) {
            disconnectHandlerCall.resolve(new JSObject().put("reason", reason));
        }
        notifyListeners("bluetoothDisconnected", new JSObject().put("reason", reason));

        // Attempt reconnection only when disconnect was not explicitly initiated by the user/app
        if (!manualDisconnect && reconnectAttempts < MAX_RECONNECT_ATTEMPTS && connectedDevice != null) {
            reconnectAttempts++;
            final String reconnectAddress = connectedDevice.getAddress();
            reconnectRunnable = () -> reconnectToDevice(reconnectAddress);
            mainHandler.postDelayed(reconnectRunnable, RECONNECT_DELAY_MS * reconnectAttempts);
        }
    }

    private void notifyConnectionSuccess() {
        JSObject connection = new JSObject()
            .put("connected", true)
            .put("paired", true)
            .put("secureSessionVerified", secureSessionVerified)
            .put("peerDeviceId", activePeerDeviceId)
            .put("deviceId", connectedDevice != null ? connectedDevice.getAddress() : null)
            .put("deviceName", connectedDevice != null ? connectedDevice.getName() : null);
        if (connectCall != null) {
            connectCall.resolve(connection);
            connectCall = null;
        }
        if (connectedDevice != null) {
            notifyListeners("bluetoothConnected", connection);
        }
    }

    private void notifyConnectionFailed(String error) {
        currentState = STATE_DISCONNECTED;
        if (connectCall != null) {
            connectCall.reject(error);
            connectCall = null;
        }
        notifyListeners("bluetoothConnectionFailed", new JSObject().put("error", error));
    }

    // Identity helpers backed by AndroidKeyStore via PasihaiBluetoothIdentity
    private synchronized String getDeviceId() {
        return ensureIdentity() ? identity.getDeviceId() : "";
    }

    private String getPublicKey() {
        return ensureIdentity() ? identity.getEcdhPublicKeyJwk() : "";
    }

    private String getSigningPublicKey() {
        return ensureIdentity() ? identity.getSigningPublicKeyJwk() : "";
    }

    private boolean isDeviceBlocked(String deviceId) {
        return ensureIdentity() && identity.isBlocked(deviceId);
    }

    private static class PendingMessage {
        String messageId;
        PluginCall call;

        PendingMessage(String messageId, PluginCall call) {
            this.messageId = messageId;
            this.call = call;
        }
    }
}