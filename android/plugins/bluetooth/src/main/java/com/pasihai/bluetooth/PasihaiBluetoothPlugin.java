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

import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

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
    private String currentState = STATE_DISCONNECTED;
    private Handler mainHandler = new Handler(Looper.getMainLooper());

    // Scanning
    private boolean isScanning = false;
    private ScanCallback scanCallback;
    private AdvertiseCallback advertiseCallback;
    private BluetoothGattCallback gattCallback;
    // P2P is disabled until deviceIdentity keys are wired into and verified by this plugin.
    private boolean secureSessionVerified = false;

    // Reconnection
    private int reconnectAttempts = 0;
    private Runnable reconnectRunnable;

    // Message handling
    private PluginCall connectCall;
    private PluginCall messageHandlerCall;
    private PluginCall disconnectHandlerCall;
    private PluginCall errorHandlerCall;

    @Override
    protected void handleOnDestroy() {
        stopScan();
        stopAdvertising();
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
        pendingMessages.clear();
        currentState = STATE_DISCONNECTED;
        reconnectAttempts = 0;
        if (connectCall != null) {
            connectCall.reject("Bluetooth disconnected before connection completed.");
            connectCall = null;
        }
    }

    @PluginMethod
    public void sendMessage(PluginCall call) {
        if (!secureSessionVerified) {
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

        PendingMessage pending = new PendingMessage(messageId, call);
        pendingMessages.put(messageId, pending);

        // Split into chunks for MTU
        byte[] data = messageJson.getBytes(StandardCharsets.UTF_8);
        int chunkSize = MTU - 3;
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
        info.put("deviceName", connectedDevice != null ? connectedDevice.getName() : null);
        info.put("connected", STATE_CONNECTED.equals(currentState));
        info.put("paired", STATE_PAIRED.equals(currentState));
        info.put("supported", bluetoothAdapter != null && getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE));
        call.resolve(info);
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
                    gatt.discoverServices();
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                    Log.d(TAG, "Disconnected from GATT server");
                    handleDisconnect(STATE_DISCONNECTED);
                }
            }

            @Override
            public void onServicesDiscovered(BluetoothGatt gatt, int status) {
                if (status == BluetoothGatt.GATT_SUCCESS) {
                    setupCharacteristics(gatt);
                    if (!secureSessionVerified || getPublicKey().isEmpty() || getSigningPublicKey().isEmpty()) {
                        notifyConnectionFailed("Secure PasiHai device identity is not configured; refusing Bluetooth pairing.");
                        disconnect();
                        return;
                    }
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
        BluetoothGattCharacteristic charInfo = characteristics.get(DEVICE_INFO_CHAR_UUID);
        if (charInfo != null) {
            // Send device info
            JSObject deviceInfo = new JSObject();
            deviceInfo.put("type", MSG_HANDSHAKE);
            deviceInfo.put("deviceId", getDeviceId());
            deviceInfo.put("deviceName", "PasiHai Device");
            deviceInfo.put("publicKey", getPublicKey());
            deviceInfo.put("signingPublicKey", getSigningPublicKey());
            deviceInfo.put("timestamp", System.currentTimeMillis());

            String json = deviceInfo.toString();
            charInfo.setValue(json.getBytes(StandardCharsets.UTF_8));
            bluetoothGatt.writeCharacteristic(charInfo);
        }
    }

    private void handleCharacteristicChanged(BluetoothGattCharacteristic characteristic) {
        UUID uuid = characteristic.getUuid();
        byte[] value = characteristic.getValue();
        if (value == null) return;

        String json = new String(value, StandardCharsets.UTF_8);
        try {
            JSObject packet = new JSObject(json);
            String type = packet.getString("type");

            switch (type) {
                case MSG_HANDSHAKE:
                    handleHandshake(packet);
                    break;
                case MSG_HANDSHAKE_RESPONSE:
                    handleHandshakeResponse(packet);
                    break;
                case MSG_MESSAGE:
                    handleIncomingMessage(packet);
                    break;
                case MSG_ACK:
                    handleAck(packet);
                    break;
                case MSG_PING:
                    sendPong(packet.getString("messageId"));
                    break;
                case MSG_PONG:
                    // Handle pong
                    break;
                case MSG_DISCONNECT:
                    handleDisconnectPacket(packet);
                    break;
                case MSG_ERROR:
                    handleErrorPacket(packet);
                    break;
            }
        } catch (Exception e) {
            Log.e(TAG, "Handle message error", e);
        }
    }

    private void handleHandshake(JSObject packet) {
        String deviceId = packet.getString("deviceId");
        if (!secureSessionVerified || packet.getString("publicKey") == null || packet.getString("publicKey").isEmpty()
            || packet.getString("signingPublicKey") == null || packet.getString("signingPublicKey").isEmpty()) {
            notifyConnectionFailed("Secure PasiHai peer identity is missing or unverified.");
            disconnect();
            return;
        }
        if (isDeviceBlocked(deviceId)) {
            sendError("Device blocked");
            return;
        }

        // Add to trusted devices
        addTrustedDevice(deviceId, packet.getString("deviceName"),
            packet.getString("publicKey"), packet.getString("signingPublicKey"), 1);

        // Send response
        JSObject response = new JSObject();
        response.put("type", MSG_HANDSHAKE_RESPONSE);
        response.put("deviceId", getDeviceId());
        response.put("deviceName", "PasiHai Device");
        response.put("publicKey", getPublicKey());
        response.put("signingPublicKey", getSigningPublicKey());
        response.put("timestamp", System.currentTimeMillis());

        sendMessagePacket(response);
    }

    private void handleHandshakeResponse(JSObject packet) {
        String deviceId = packet.getString("deviceId");
        if (!secureSessionVerified || packet.getString("publicKey") == null || packet.getString("publicKey").isEmpty()
            || packet.getString("signingPublicKey") == null || packet.getString("signingPublicKey").isEmpty()) {
            notifyConnectionFailed("Secure PasiHai peer identity is missing or unverified.");
            disconnect();
            return;
        }
        addTrustedDevice(deviceId, packet.getString("deviceName"),
            packet.getString("publicKey"), packet.getString("signingPublicKey"), 1);
        updateDeviceLastSeen(deviceId);

        currentState = STATE_PAIRED;
        notifyListeners("bluetoothPaired", new JSObject().put("deviceId", deviceId).put("trustLevel", 1));
    }

    private void handleIncomingMessage(JSObject packet) {
        String messageId = packet.getString("messageId");
        if (messageId == null) return;

        // Deduplication
        if (receivedMessageIds.contains(messageId)) {
            sendAck(messageId);
            return;
        }
        receivedMessageIds.add(messageId);
        if (receivedMessageIds.size() > 1000) {
            receivedMessageIds.remove(receivedMessageIds.iterator().next());
        }

        sendAck(messageId);

        if (messageHandlerCall != null) {
            messageHandlerCall.resolve(packet);
            messageHandlerCall = null; // One-shot handler
        } else {
            notifyListeners("bluetoothMessageReceived", packet);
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
            errorHandlerCall = null;
        }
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
            String json = packet.toString();
            characteristic.setValue(json.getBytes(StandardCharsets.UTF_8));
            bluetoothGatt.writeCharacteristic(characteristic);
        }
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
        currentState = STATE_DISCONNECTED;
        if (disconnectHandlerCall != null) {
            disconnectHandlerCall.resolve(new JSObject().put("reason", reason));
            disconnectHandlerCall = null;
        }
        notifyListeners("bluetoothDisconnected", new JSObject().put("reason", reason));

        // Attempt reconnection
        if (reconnectAttempts < MAX_RECONNECT_ATTEMPTS && connectedDevice != null) {
            reconnectAttempts++;
            final String reconnectAddress = connectedDevice.getAddress();
            reconnectRunnable = () -> reconnectToDevice(reconnectAddress);
            mainHandler.postDelayed(reconnectRunnable, RECONNECT_DELAY_MS * reconnectAttempts);
        }
    }

    private void notifyConnectionSuccess() {
        JSObject connection = new JSObject()
            .put("connected", true)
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

    // Identity helpers (would integrate with deviceIdentity module)
    private synchronized String getDeviceId() {
        Context ctx = getContext();
        if (ctx == null) return "device_" + UUID.randomUUID().toString();
        SharedPreferences prefs = ctx.getSharedPreferences("pasihai", Context.MODE_PRIVATE);
        String id = prefs.getString("device_id", null);
        if (id == null || id.isEmpty()) {
            id = UUID.randomUUID().toString();
            prefs.edit().putString("device_id", id).apply();
        }
        return "device_" + id;
    }

    private String getPublicKey() {
        // Return public key from device identity
        return "";
    }

    private String getSigningPublicKey() {
        return "";
    }

    private void addTrustedDevice(String deviceId, String name, String publicKey, String signingKey, int trustLevel) {
        // Store in SharedPreferences
    }

    private void updateDeviceLastSeen(String deviceId) {
        // Update last seen timestamp
    }

    private boolean isDeviceBlocked(String deviceId) {
        return false;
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