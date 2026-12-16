package com.pasihai.wifidirect;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.ContextWrapper;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.net.NetworkInfo;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.net.wifi.WpsInfo;
import android.net.wifi.p2p.WifiP2pConfig;
import android.net.wifi.p2p.WifiP2pDevice;
import android.net.wifi.p2p.WifiP2pDeviceList;
import android.net.wifi.p2p.WifiP2pGroup;
import android.net.wifi.p2p.WifiP2pInfo;
import android.net.wifi.p2p.WifiP2pManager;
import android.net.wifi.p2p.nsd.WifiP2pDnsSdServiceInfo;
import android.net.wifi.p2p.nsd.WifiP2pDnsSdServiceRequest;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.InputStream;

@CapacitorPlugin(
    name = "PasihaiWifiDirect",
    permissions = {
        @Permission(alias = "wifi", strings = {Manifest.permission.ACCESS_WIFI_STATE, Manifest.permission.CHANGE_WIFI_STATE}),
        @Permission(alias = "location", strings = {Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}),
        @Permission(alias = "nearby", strings = {Manifest.permission.NEARBY_WIFI_DEVICES})
    }
)
public class PasihaiWifiDirectPlugin extends Plugin {

    private static final String TAG = "PasihaiWifiDirect";
    private static final String SERVICE_INSTANCE = "_pasihai._tcp";
    private static final String SERVICE_REG_TYPE = "_pasihai._tcp.local.";
    private static final int SERVER_PORT = 8888;
    private static final int CONNECTION_TIMEOUT_MS = 15000;
    private static final int DISCOVERY_TIMEOUT_MS = 20000;
    private static final int MAX_RECONNECT_ATTEMPTS = 5;
    private static final int RECONNECT_DELAY_MS = 3000;

    private static final String STATE_DISCONNECTED = "disconnected";
    private static final String STATE_SCANNING = "scanning";
    private static final String STATE_CONNECTING = "connecting";
    private static final String STATE_CONNECTED = "connected";
    private static final String STATE_TRANSFERRING = "transferring";
    private static final String STATE_ERROR = "error";

    private static final String MSG_HANDSHAKE = "handshake";
    private static final String MSG_HANDSHAKE_RESPONSE = "handshake_response";
    private static final String MSG_MESSAGE = "message";
    private static final String MSG_ACK = "ack";
    private static final String MSG_PING = "ping";
    private static final String MSG_PONG = "pong";
    private static final String MSG_DISCONNECT = "disconnect";
    private static final String MSG_ERROR = "error";
    private static final String MSG_FILE_START = "file_start";
    private static final String MSG_CHUNK_DATA = "chunk_data";
    private static final String MSG_CHUNK_ACK = "chunk_ack";
    private static final String MSG_FILE_COMPLETE = "file_complete";

    // Wi-Fi Direct components
    private WifiP2pManager wifiP2pManager;
    private WifiP2pManager.Channel wifiP2pChannel;
    private WifiManager wifiManager;
    private BroadcastReceiver wifiDirectReceiver;

    // Connection state
    private String currentState = STATE_DISCONNECTED;
    private WifiP2pDevice connectedPeer;
    private WifiP2pInfo wifiP2pInfo;
    private ServerSocket serverSocket;
    private Socket clientSocket;
    private volatile Socket activePeerSocket;
    private final Object socketWriteLock = new Object();
    private Thread serverThread;
    private Thread clientThread;
    private Handler mainHandler = new Handler(Looper.getMainLooper());
    private ExecutorService executor = Executors.newSingleThreadExecutor();

    // Connection management
    private Map<String, PluginCall> pendingCalls = new ConcurrentHashMap<>();
    private Map<String, PendingMessage> pendingMessages = new ConcurrentHashMap<>();
    private Map<String, FileTransfer> fileTransfers = new ConcurrentHashMap<>();
    private Set<String> receivedMessageIds = new HashSet<>();
    private Set<String> acknowledgedIds = new HashSet<>();
    private int reconnectAttempts = 0;
    private boolean isGroupOwner = false;
    // P2P remains disabled until deviceIdentity keys are wired into verified handshakes.
    private boolean secureSessionVerified = false;

    // Service discovery
    private boolean isDiscovering = false;
    private List<WifiP2pDevice> discoveredDevices = new ArrayList<>();
    private PluginCall scanCall;
    private PluginCall connectCall;
    private Runnable connectTimeoutRunnable;

    // Handlers
    private PluginCall messageHandlerCall;
    private PluginCall disconnectHandlerCall;
    private PluginCall errorHandlerCall;

    @Override
    protected void handleOnDestroy() {
        stopDiscovery();
        disconnect(null);
        if (wifiDirectReceiver != null) {
            try {
                getContext().unregisterReceiver(wifiDirectReceiver);
            } catch (Exception e) {
                Log.w(TAG, "Unregister receiver error", e);
            }
        }
        executor.shutdown();
        super.handleOnDestroy();
    }

    @PluginMethod
    public void isSupported(PluginCall call) {
        boolean supported = getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_WIFI_DIRECT);
        JSObject result = new JSObject();
        result.put("supported", supported);
        call.resolve(result);
    }

    @PluginMethod
    public void getState(PluginCall call) {
        JSObject result = new JSObject();
        result.put("state", currentState);
        call.resolve(result);
    }

    private void resolveConnectCall() {
        if (connectTimeoutRunnable != null) {
            mainHandler.removeCallbacks(connectTimeoutRunnable);
            connectTimeoutRunnable = null;
        }
        if (connectCall == null) return;
        JSObject result = new JSObject();
        result.put("connected", true);
        result.put("state", currentState);
        result.put("deviceId", connectedPeer != null ? connectedPeer.deviceAddress : null);
        result.put("deviceName", connectedPeer != null ? connectedPeer.deviceName : null);
        connectCall.resolve(result);
        connectCall = null;
    }

    private void rejectConnectCall(String message) {
        if (connectTimeoutRunnable != null) {
            mainHandler.removeCallbacks(connectTimeoutRunnable);
            connectTimeoutRunnable = null;
        }
        if (connectCall != null) {
            connectCall.reject(message);
            connectCall = null;
        }
    }

    @PluginMethod
    public void initialize(PluginCall call) {
        if (!checkPermissions()) {
            requestWifiPermissions(call);
            return;
        }

        try {
            wifiManager = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            wifiP2pManager = (WifiP2pManager) getContext().getSystemService(Context.WIFI_P2P_SERVICE);

            if (wifiP2pManager == null) {
                call.reject("Wi-Fi Direct not supported on this device");
                return;
            }

            wifiP2pChannel = wifiP2pManager.initialize(getContext(), getContext().getMainLooper(), null);
            setupReceiver();
            currentState = STATE_DISCONNECTED;
            startServer();
            registerService();

            call.resolve(new JSObject().put("initialized", true));
        } catch (Exception e) {
            Log.e(TAG, "Initialize failed", e);
            call.reject("Initialize failed: " + e.getMessage());
        }
    }

    private void setupReceiver() {
        wifiDirectReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                String action = intent.getAction();
                if (WifiP2pManager.WIFI_P2P_STATE_CHANGED_ACTION.equals(action)) {
                    int state = intent.getIntExtra(WifiP2pManager.EXTRA_WIFI_STATE, -1);
                    if (state == WifiP2pManager.WIFI_P2P_STATE_ENABLED) {
                        Log.d(TAG, "Wi-Fi Direct enabled");
                    } else {
                        Log.d(TAG, "Wi-Fi Direct disabled");
                    }
                } else if (WifiP2pManager.WIFI_P2P_PEERS_CHANGED_ACTION.equals(action)) {
                    if (wifiP2pManager != null && wifiP2pChannel != null) {
                        wifiP2pManager.requestPeers(wifiP2pChannel, peerListListener);
                    }
                } else if (WifiP2pManager.WIFI_P2P_CONNECTION_CHANGED_ACTION.equals(action)) {
                    NetworkInfo networkInfo = intent.getParcelableExtra(WifiP2pManager.EXTRA_NETWORK_INFO);
                    if (networkInfo != null && networkInfo.isConnected()) {
                        wifiP2pManager.requestConnectionInfo(wifiP2pChannel, connectionInfoListener);
                    } else {
                        handleDisconnect("Peer disconnected");
                    }
                } else if (WifiP2pManager.WIFI_P2P_THIS_DEVICE_CHANGED_ACTION.equals(action)) {
                    // This device changed
                } else if (WifiP2pManager.WIFI_P2P_DISCOVERY_CHANGED_ACTION.equals(action)) {
                    int state = intent.getIntExtra(WifiP2pManager.EXTRA_DISCOVERY_STATE, -1);
                    isDiscovering = (state == WifiP2pManager.WIFI_P2P_DISCOVERY_STARTED);
                }
            }
        };

        IntentFilter filter = new IntentFilter();
        filter.addAction(WifiP2pManager.WIFI_P2P_STATE_CHANGED_ACTION);
        filter.addAction(WifiP2pManager.WIFI_P2P_PEERS_CHANGED_ACTION);
        filter.addAction(WifiP2pManager.WIFI_P2P_CONNECTION_CHANGED_ACTION);
        filter.addAction(WifiP2pManager.WIFI_P2P_THIS_DEVICE_CHANGED_ACTION);
        filter.addAction(WifiP2pManager.WIFI_P2P_DISCOVERY_CHANGED_ACTION);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getContext().registerReceiver(wifiDirectReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            getContext().registerReceiver(wifiDirectReceiver, filter);
        }
    }

    private final WifiP2pManager.PeerListListener peerListListener = new WifiP2pManager.PeerListListener() {
        @Override
        public void onPeersAvailable(WifiP2pDeviceList peers) {
            discoveredDevices.clear();
            for (WifiP2pDevice device : peers.getDeviceList()) {
                if (isPasihaiDevice(device)) {
                    discoveredDevices.add(device);
                    JSObject deviceInfo = new JSObject();
                    deviceInfo.put("deviceId", device.deviceAddress);
                    deviceInfo.put("deviceName", device.deviceName);
                    deviceInfo.put("status", getDeviceStatus(device.status));
                    notifyListeners("wifiDirectDeviceFound", deviceInfo);
                }
            }
            if (scanCall != null) {
                JSObject result = new JSObject();
                JSArray deviceList = new JSArray();
                for (WifiP2pDevice device : discoveredDevices) {
                    JSObject d = new JSObject();
                    d.put("id", device.deviceAddress);
                    d.put("name", device.deviceName);
                    d.put("status", getDeviceStatus(device.status));
                    deviceList.put(d);
                }
                result.put("devices", deviceList);
                scanCall.resolve(result);
                scanCall = null;
            }
        }
    };

    private final WifiP2pManager.ConnectionInfoListener connectionInfoListener = new WifiP2pManager.ConnectionInfoListener() {
        @Override
        public void onConnectionInfoAvailable(WifiP2pInfo info) {
            wifiP2pInfo = info;
            isGroupOwner = info.isGroupOwner;

            if (info.groupFormed && info.groupOwnerAddress != null) {
                InetAddress groupOwner = info.groupOwnerAddress;
                if (isGroupOwner) {
                    startServer();
                } else {
                    connectToServer(groupOwner);
                }
            }
        }
    };

    private boolean isPasihaiDevice(WifiP2pDevice device) {
        // Check if this is a PasiHai device by looking at device name or service info
        return device.deviceName != null && device.deviceName.startsWith("PasiHai");
    }

    private String getDeviceStatus(int status) {
        switch (status) {
            case WifiP2pDevice.AVAILABLE: return "available";
            case WifiP2pDevice.INVITED: return "invited";
            case WifiP2pDevice.CONNECTED: return "connected";
            case WifiP2pDevice.FAILED: return "failed";
            case WifiP2pDevice.UNAVAILABLE: return "unavailable";
            default: return "unknown";
        }
    }

    private void registerService() {
        WifiP2pDnsSdServiceInfo serviceInfo = WifiP2pDnsSdServiceInfo.newInstance(
            SERVICE_INSTANCE, SERVICE_REG_TYPE, null);

        wifiP2pManager.addLocalService(wifiP2pChannel, serviceInfo, new WifiP2pManager.ActionListener() {
            @Override
            public void onSuccess() {
                Log.d(TAG, "Service registered");
            }

            @Override
            public void onFailure(int reason) {
                Log.w(TAG, "Service registration failed: " + reason);
            }
        });

        // Also discover services
        wifiP2pManager.discoverServices(wifiP2pChannel, new WifiP2pManager.ActionListener() {
            @Override
            public void onSuccess() {
                Log.d(TAG, "Service discovery started");
            }

            @Override
            public void onFailure(int reason) {
                Log.w(TAG, "Service discovery failed: " + reason);
            }
        });
    }

    private void startServer() {
        serverThread = new Thread(() -> {
            try {
                serverSocket = new ServerSocket(SERVER_PORT);
                Log.d(TAG, "Server started on port " + SERVER_PORT);
                while (!Thread.currentThread().isInterrupted() && serverSocket != null && !serverSocket.isClosed()) {
                    try {
                        Socket socket = serverSocket.accept();
                        handleClient(socket);
                    } catch (IOException e) {
                        if (!Thread.currentThread().isInterrupted()) {
                            Log.e(TAG, "Server accept error", e);
                        }
                    }
                }
            } catch (IOException e) {
                Log.e(TAG, "Server socket error", e);
            }
        });
        serverThread.start();
    }

    private void handleClient(Socket socket) {
        activePeerSocket = socket;
        try {
            InputStream in = socket.getInputStream();
            OutputStream out = socket.getOutputStream();

            readFrames(in, out);
        } catch (IOException e) {
            Log.e(TAG, "Client handler error", e);
        } finally {
            if (activePeerSocket == socket) {
                activePeerSocket = null;
            }

            try {
                socket.close();
            } catch (IOException e) {
                Log.w(TAG, "Close socket error", e);
            }
        }
    }

    private void connectToServer(InetAddress address) {
        clientThread = new Thread(() -> {
            Socket socket = new Socket();
            try {
                clientSocket = socket;
                socket.connect(new InetSocketAddress(address, SERVER_PORT), CONNECTION_TIMEOUT_MS);
                if (clientSocket != socket) return;
                activePeerSocket = socket;
                InputStream in = socket.getInputStream();
                OutputStream out = socket.getOutputStream();
                sendHandshake(out);
                readFrames(in, out);
            } catch (IOException e) {
                Log.e(TAG, e.getMessage(), e);
                if (clientSocket == socket) {
                    handleDisconnect(e.getMessage());
                }
            } finally {
                if (activePeerSocket == socket) {
                    handleDisconnect(address.getHostAddress());
                } else {
                    if (clientSocket == socket) clientSocket = null;
                    try { socket.close(); } catch (IOException e) {
                        Log.w(TAG, e.getMessage(), e);
                    }
                }
            }
        });
        clientThread.start();
    }
    private void readFrames(InputStream in, OutputStream out) throws IOException {
        ByteArrayOutputStream frame = new ByteArrayOutputStream();
        byte[] buffer = new byte[4096];
        int count;
        final int maxFrameSize = 1024 * 1024;

        while ((count = in.read(buffer)) != -1) {
            for (int i = 0; i < count; i++) {
                int value = buffer[i] & 0xFF;
                if (value == 10) {
                    byte[] bytes = frame.toByteArray();
                    frame.reset();
                    int length = bytes.length;
                    if (length > 0 && bytes[length - 1] == 13) length--;
                    if (length > 0) {
                        String message = new String(bytes, 0, length, StandardCharsets.UTF_8);
                        handleIncomingMessage(message, out);
                    }
                } else {
                    if (frame.size() >= maxFrameSize) throw new IOException("Wi-Fi Direct frame exceeds 1 MiB limit");
                    frame.write(value);
                }
            }
        }
        if (frame.size() > 0) throw new IOException("Incomplete Wi-Fi Direct frame at end of stream");
    }

    private void sendHandshake(OutputStream out) throws IOException {
        JSObject handshake = new JSObject();
        handshake.put("type", MSG_HANDSHAKE);
        handshake.put("deviceId", getDeviceId());
        handshake.put("deviceName", "PasiHai Device");
        handshake.put("publicKey", getPublicKey());
        handshake.put("signingPublicKey", getSigningPublicKey());
        handshake.put("timestamp", System.currentTimeMillis());

        String json = handshake.toString() + "\n";
        out.write(json.getBytes(StandardCharsets.UTF_8));
        out.flush();
    }

    private void handleIncomingMessage(String message, OutputStream out) {
        try {
            JSObject packet = new JSObject(message);
            String type = packet.getString("type");

            switch (type) {
                case MSG_HANDSHAKE:
                    handleHandshake(packet, out);
                    break;
                case MSG_HANDSHAKE_RESPONSE:
                    handleHandshakeResponse(packet);
                    break;
                case MSG_MESSAGE:
                    handleIncomingMessage(packet, out);
                    break;
                case MSG_ACK:
                    handleAck(packet);
                    break;
                case MSG_PING:
                    sendPong(packet.getString("messageId"), out);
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
                case MSG_FILE_START:
                    handleFileStart(packet);
                    break;
                case MSG_CHUNK_DATA:
                    handleChunkData(packet, out);
                    break;
                case MSG_CHUNK_ACK:
                    handleChunkAck(packet);
                    break;
                case MSG_FILE_COMPLETE:
                    handleFileComplete(packet);
                    break;
            }
        } catch (Exception e) {
            Log.e(TAG, "Handle message error", e);
        }
    }

    private void handleAck(JSObject packet) {
        String messageId = packet.getString("messageId");
        if (messageId == null) return;
        PendingMessage pending = pendingMessages.remove(messageId);
        if (pending != null) {
            acknowledgedIds.add(messageId);
            pending.call.resolve();
        }
    }

    private void sendPong(String messageId, OutputStream out) {
        JSObject pong = new JSObject();
        pong.put("type", MSG_PONG);
        pong.put("messageId", messageId);
        pong.put("timestamp", System.currentTimeMillis());
        sendMessage(pong, out);
    }

    private void handleDisconnectPacket(JSObject packet) {
        String reason = packet.optString("reason", "Peer disconnected");
        handleDisconnect(reason);
    }

    private void handleErrorPacket(JSObject packet) {
        Log.w(TAG, "Peer error: " + packet.optString("message", "Unknown peer error"));
        notifyListeners("wifiDirectError", packet);
    }

    private void sendError(OutputStream out, String message) {
        JSObject error = new JSObject();
        error.put("type", MSG_ERROR);
        error.put("message", message);
        error.put("timestamp", System.currentTimeMillis());
        sendMessage(error, out);
    }

    private void reconnectToPeer(String deviceAddress) {
        if (deviceAddress == null || wifiP2pManager == null || wifiP2pChannel == null) return;
        WifiP2pConfig config = new WifiP2pConfig();
        config.deviceAddress = deviceAddress;
        config.wps.setup = WpsInfo.PBC;
        wifiP2pManager.connect(wifiP2pChannel, config, new WifiP2pManager.ActionListener() {
            @Override
            public void onSuccess() {
                Log.d(TAG, "Reconnect initiated");
            }
            @Override
            public void onFailure(int reason) {
                Log.w(TAG, "Reconnect failed: " + reason);
            }
        });
    }
    private void handleHandshake(JSObject packet, OutputStream out) {
        String deviceId = packet.getString("deviceId");
        String publicKey = packet.getString("publicKey");
        String signingKey = packet.getString("signingPublicKey");
        if (!secureSessionVerified || publicKey == null || publicKey.isEmpty() || signingKey == null || signingKey.isEmpty()
            || getPublicKey().isEmpty() || getSigningPublicKey().isEmpty()) {
            sendError(out, "secure_identity_unavailable");
            mainHandler.post(() -> handleDisconnect("Unverified PasiHai peer"));
            return;
        }
        if (isDeviceBlocked(deviceId)) {
            sendError(out, "Device blocked");
            return;
        }

        if (connectedPeer == null && deviceId != null) connectedPeer = findDevice(deviceId);
        currentState = STATE_CONNECTED;
        resolveConnectCall();
        notifyListeners("wifiDirectConnected", new JSObject()
            .put("deviceId", deviceId)
            .put("deviceName", packet.getString("deviceName"))
            .put("isGroupOwner", isGroupOwner));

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

        sendMessage(response, out);
    }

    private void handleHandshakeResponse(JSObject packet) {
        String deviceId = packet.getString("deviceId");
        String publicKey = packet.getString("publicKey");
        String signingKey = packet.getString("signingPublicKey");
        if (!secureSessionVerified || publicKey == null || publicKey.isEmpty() || signingKey == null || signingKey.isEmpty()
            || getPublicKey().isEmpty() || getSigningPublicKey().isEmpty()) {
            rejectConnectCall("Secure PasiHai peer identity is missing or unverified.");
            handleDisconnect("Unverified PasiHai peer");
            return;
        }
        addTrustedDevice(deviceId, packet.getString("deviceName"),
            packet.getString("publicKey"), packet.getString("signingPublicKey"), 1);
        updateDeviceLastSeen(deviceId);

        currentState = STATE_CONNECTED;
        resolveConnectCall();
        notifyListeners("wifiDirectConnected", new JSObject()
            .put("deviceId", deviceId)
            .put("deviceName", packet.getString("deviceName"))
            .put("isGroupOwner", isGroupOwner));
    }

    private void handleIncomingMessage(JSObject packet, OutputStream out) {
        String messageId = packet.getString("messageId");
        if (messageId == null) return;

        // Deduplication
        if (receivedMessageIds.contains(messageId)) {
            sendAck(messageId, out);
            return;
        }
        receivedMessageIds.add(messageId);
        if (receivedMessageIds.size() > 1000) {
            receivedMessageIds.remove(receivedMessageIds.iterator().next());
        }

        sendAck(messageId, out);

        if (messageHandlerCall != null) {
            messageHandlerCall.resolve(packet);
            messageHandlerCall = null;
        } else {
            notifyListeners("wifiDirectMessageReceived", packet);
        }
    }

    private void sendAck(String messageId, OutputStream out) {
        JSObject ack = new JSObject();
        ack.put("type", MSG_ACK);
        ack.put("messageId", messageId);
        ack.put("timestamp", System.currentTimeMillis());
        sendMessage(ack, out);
    }

    private void sendMessage(JSObject message, OutputStream out) {
        try {
            String json = message.toString() + "\n";
            out.write(json.getBytes(StandardCharsets.UTF_8));
            out.flush();
        } catch (IOException e) {
            Log.e(TAG, "Send message error", e);
        }
    }

    private void sendMessage(JSObject message) {
        Socket socket = activePeerSocket;
        if (socket != null && socket.isConnected() && !socket.isClosed()) {
            try {
                OutputStream out = socket.getOutputStream();
                sendMessage(message, out);
            } catch (IOException e) {
                Log.e(TAG, "Send message error", e);
 }
 }
 }

    @PluginMethod
    public void scanForDevices(PluginCall call) {
        if (!checkPermissions()) {
            requestWifiPermissions(call);
            return;
        }

        int duration = call.getInt("duration", DISCOVERY_TIMEOUT_MS);
        scanCall = call;
        discoveredDevices.clear();

        wifiP2pManager.discoverPeers(wifiP2pChannel, new WifiP2pManager.ActionListener() {
            @Override
            public void onSuccess() {
                Log.d(TAG, "Discovery started");
                mainHandler.postDelayed(() -> {
                    stopDiscovery();
                    List<JSObject> deviceList = new ArrayList<>();
                    for (WifiP2pDevice device : discoveredDevices) {
                        JSObject d = new JSObject();
                        d.put("id", device.deviceAddress);
                        d.put("name", device.deviceName);
                        d.put("status", getDeviceStatus(device.status));
                        deviceList.add(d);
                    }
                    JSObject result = new JSObject();
                    result.put("devices", deviceList);
                    if (scanCall != null) {
                        scanCall.resolve(result);
                        scanCall = null;
                    }
                }, duration);
            }

            @Override
            public void onFailure(int reason) {
                Log.w(TAG, "Discovery failed: " + reason);
                if (scanCall != null) {
                    scanCall.reject("Discovery failed: " + reason);
                    scanCall = null;
                }
            }
        });
    }

    @PluginMethod
    public void stopDiscovery(PluginCall call) {
        stopDiscovery();
        if (call != null) call.resolve();
    }

    private void stopDiscovery() {
        if (isDiscovering && wifiP2pManager != null && wifiP2pChannel != null) {
            wifiP2pManager.stopPeerDiscovery(wifiP2pChannel, new WifiP2pManager.ActionListener() {
                @Override
                public void onSuccess() {
                    isDiscovering = false;
                }

                @Override
                public void onFailure(int reason) {
                    isDiscovering = false;
                }
            });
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
            call.reject("Secure PasiHai device identity is not configured; Wi-Fi Direct connection is blocked.");
            return;
        }

        if (currentState == STATE_CONNECTED) {
            JSObject result = new JSObject();
            result.put("connected", true);
            result.put("state", currentState);
            result.put("deviceId", connectedPeer != null ? connectedPeer.deviceAddress : deviceId);
            call.resolve(result);
            return;
        }
        if (currentState == STATE_CONNECTING) {
            call.reject("Already connecting");
            return;
        }

        WifiP2pDevice device = findDevice(deviceId);
        if (device == null) {
            call.reject("Device not found");
            return;
        }

        currentState = STATE_CONNECTING;
        connectedPeer = device;
        connectCall = call;
        connectTimeoutRunnable = () -> {
            if (connectCall != null && currentState != STATE_CONNECTED) {
                currentState = STATE_DISCONNECTED;
                rejectConnectCall("Wi-Fi Direct connection timed out before handshake completed.");
            }
        };
        mainHandler.postDelayed(connectTimeoutRunnable, CONNECTION_TIMEOUT_MS);

        WifiP2pConfig config = new WifiP2pConfig();
        config.deviceAddress = deviceId;
        config.wps.setup = WpsInfo.PBC;

        wifiP2pManager.connect(wifiP2pChannel, config, new WifiP2pManager.ActionListener() {
            @Override
            public void onSuccess() {
                Log.d(TAG, "Connection initiated; waiting for PasiHai handshake");
            }

            @Override
            public void onFailure(int reason) {
                currentState = STATE_DISCONNECTED;
                rejectConnectCall("Connection failed: " + reason);
            }
        });
    }

    private WifiP2pDevice findDevice(String deviceId) {
        for (WifiP2pDevice device : discoveredDevices) {
            if (device.deviceAddress.equals(deviceId)) {
                return device;
            }
        }
        return null;
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        if (wifiP2pManager != null && wifiP2pChannel != null) {
            wifiP2pManager.removeGroup(wifiP2pChannel, new WifiP2pManager.ActionListener() {
                @Override
                public void onSuccess() {
                    handleDisconnect("User disconnected");
                    if (call != null) call.resolve();
                }

                @Override
                public void onFailure(int reason) {
                    if (call != null) call.reject("Disconnect failed: " + reason);
                }
            });
        } else {
            handleDisconnect("Not initialized");
            if (call != null) call.resolve();
        }
    }

    private void handleDisconnect(String reason) {
        String peerAddress = connectedPeer != null ? connectedPeer.deviceAddress : null;
        Socket socketToClose = activePeerSocket;
        activePeerSocket = null;
        clientSocket = null;
        if (socketToClose != null) {
            try {
                socketToClose.close();
            } catch (IOException e) {
                Log.w(TAG, "Close active peer socket error", e);
 }
 }
        currentState = STATE_DISCONNECTED;
        rejectConnectCall("Wi-Fi Direct connection ended before confirmation.");
        connectedPeer = null;
        wifiP2pInfo = null;
        isGroupOwner = false;

        if (disconnectHandlerCall != null) {
            disconnectHandlerCall.resolve(new JSObject().put("reason", reason));
            disconnectHandlerCall = null;
        }
        notifyListeners("wifiDirectDisconnected", new JSObject().put("reason", reason));

        boolean userInitiated = "User disconnected".equals(reason) || "Not initialized".equals(reason);
        if (!userInitiated && peerAddress != null && reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
            reconnectAttempts++;
            long delay = (long) RECONNECT_DELAY_MS * reconnectAttempts;
            mainHandler.postDelayed(() -> reconnectToPeer(peerAddress), delay);
        }
    }

    @PluginMethod
    public void sendMessage(PluginCall call) {
        if (!secureSessionVerified) {
            call.reject("Secure PasiHai peer verification is unavailable; Wi-Fi Direct message was not sent.");
            return;
        }
        String messageJson = call.getString("message");
        if (messageJson == null) {
            call.reject("Message required");
            return;
        }

        if (currentState != STATE_CONNECTED) {
            call.reject("Not connected");
            return;
        }

        String messageId = call.getString("messageId", "msg_" + System.currentTimeMillis());

        PendingMessage pending = new PendingMessage(messageId, call);
        pendingMessages.put(messageId, pending);

        JSObject message = new JSObject();
        message.put("type", MSG_MESSAGE);
        message.put("messageId", messageId);
        message.put("payload", messageJson);
        message.put("timestamp", System.currentTimeMillis());

        sendMessage(message);
        mainHandler.postDelayed(() -> {
            PendingMessage timedOutMessage = pendingMessages.remove(messageId);
            if (timedOutMessage != null && !acknowledgedIds.contains(messageId)) {
                timedOutMessage.call.reject("ACK timeout");
            }
        }, 10000);
    }

    @PluginMethod
    public void sendFile(PluginCall call) {
        if (!secureSessionVerified) {
            call.reject("Secure PasiHai peer verification is unavailable; Wi-Fi Direct file was not sent.");
            return;
        }
        if (currentState != STATE_CONNECTED) {
            call.reject("Not connected");
            return;
        }

        String fileUri = call.getString("fileUri");
        String fileName = call.getString("fileName");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        long fileSize = call.getLong("fileSize", -1L);
        String transferId = call.getString("transferId", "xfer_" + UUID.randomUUID().toString());

        if (fileUri == null || fileName == null) {
            call.reject("fileUri and fileName required");
            return;
        }

        File file = new File(Uri.parse(fileUri).getPath());
        if (!file.exists() || !file.canRead()) {
            call.reject("File not found or not readable");
            return;
        }

        long actualSize = file.length();
        if (fileSize > 0 && fileSize != actualSize) {
            Log.w(TAG, "Provided fileSize differs from actual: " + fileSize + " vs " + actualSize);
        }
        fileSize = actualSize;

        int chunkSize = 16384; // 16KB chunks
        int totalChunks = (int) Math.ceil((double) fileSize / chunkSize);

        FileTransfer transfer = new FileTransfer();
        transfer.transferId = transferId;
        transfer.fileName = fileName;
        transfer.fileSize = fileSize;
        transfer.mimeType = mimeType;
        transfer.totalChunks = totalChunks;
        transfer.chunksReceived = 0;
        transfer.chunksAcked = new HashSet<>();
        transfer.call = call;

        try {
            FileInputStream fis = new FileInputStream(file);
            transfer.fileInput = fis;
            fileTransfers.put(transferId, transfer);

            // Send file start notification
            JSObject startMsg = new JSObject();
            startMsg.put("type", MSG_FILE_START);
            startMsg.put("transferId", transferId);
            startMsg.put("fileName", fileName);
            startMsg.put("fileSize", fileSize);
            startMsg.put("mimeType", mimeType);
            startMsg.put("totalChunks", totalChunks);
            startMsg.put("timestamp", System.currentTimeMillis());

            sendMessage(startMsg);

            // Start sending chunks
            sendNextChunk(transferId, 0);

            call.resolve(new JSObject().put("transferId", transferId).put("started", true));
        } catch (Exception e) {
            Log.e(TAG, "Failed to start file transfer", e);
            call.reject("Failed to start file transfer: " + e.getMessage());
        }
    }

    @PluginMethod
    public void setMessageHandler(PluginCall call) {
        messageHandlerCall = call;
    }

    @PluginMethod
    public void setDisconnectHandler(PluginCall call) {
        disconnectHandlerCall = call;
    }

    @PluginMethod
    public void setErrorHandler(PluginCall call) {
        errorHandlerCall = call;
    }

    @PluginMethod
    public void getConnectionInfo(PluginCall call) {
        JSObject info = new JSObject();
        info.put("state", currentState);
        info.put("peerId", connectedPeer != null ? connectedPeer.deviceAddress : null);
        info.put("peerName", connectedPeer != null ? connectedPeer.deviceName : null);
        info.put("connected", STATE_CONNECTED.equals(currentState));
        info.put("isGroupOwner", isGroupOwner);
        info.put("supported", getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_WIFI_DIRECT));
        call.resolve(info);
    }

    private void sendNextChunk(String transferId, int chunkIndex) {
        FileTransfer transfer = fileTransfers.get(transferId);
        if (transfer == null || transfer.fileInput == null) return;

        if (chunkIndex >= transfer.totalChunks) {
            // All chunks sent, send file complete
            JSObject completeMsg = new JSObject();
            completeMsg.put("type", MSG_FILE_COMPLETE);
            completeMsg.put("transferId", transferId);
            completeMsg.put("totalChunks", transfer.totalChunks);
            completeMsg.put("timestamp", System.currentTimeMillis());
            sendMessage(completeMsg);
            return;
        }

        try {
            byte[] buffer = new byte[16384];
            int bytesRead = transfer.fileInput.read(buffer);
            if (bytesRead <= 0) {
                // End of file
                transfer.fileInput.close();
                transfer.fileInput = null;
                return;
            }

            byte[] chunkData = Arrays.copyOf(buffer, bytesRead);
            String chunkHash = hashData(chunkData);

            JSObject chunkMsg = new JSObject();
            chunkMsg.put("type", MSG_CHUNK_DATA);
            chunkMsg.put("transferId", transferId);
            chunkMsg.put("chunkIndex", chunkIndex);
            chunkMsg.put("totalChunks", transfer.totalChunks);
            chunkMsg.put("data", Base64.encodeToString(chunkData, Base64.DEFAULT));
            chunkMsg.put("hash", chunkHash);
            chunkMsg.put("timestamp", System.currentTimeMillis());

            sendMessage(chunkMsg);

            // Wait for ACK before sending next chunk
            mainHandler.postDelayed(() -> {
                FileTransfer t = fileTransfers.get(transferId);
                if (t != null && !t.chunksAcked.contains(chunkIndex)) {
                    // Retry chunk
                    sendNextChunk(transferId, chunkIndex);
                }
            }, 5000);

        } catch (IOException e) {
            Log.e(TAG, "Failed to read chunk", e);
            if (transfer.call != null) {
                transfer.call.reject("File read error: " + e.getMessage());
            }
            fileTransfers.remove(transferId);
        }
    }

    /**
     * Husafisha jina la faili linalotoka kwa peer (data isiyoaminika) ili
     * kuzuia path traversal (mf. "../../shared_prefs/x.xml"). Hurudisha null
     * ikiwa jina si salama.
     */
    private static String sanitizeFileName(String raw) {
        if (raw == null) return null;
        String name = new File(raw.replace('\\', '/')).getName().trim();
        if (name.isEmpty() || ".".equals(name) || "..".equals(name)) return null;
        if (name.length() > 200) name = name.substring(name.length() - 200);
        return name;
    }

    /** transferId hutumika kwenye jina la faili la cache — ruhusu herufi salama tu. */
    private static boolean isSafeTransferId(String id) {
        return id != null && id.matches("[A-Za-z0-9_-]{1,128}");
    }

    private void handleChunkData(JSObject packet, OutputStream out) {
        String transferId = packet.getString("transferId");
        if (!isSafeTransferId(transferId)) {
            Log.w(TAG, "Rejected chunk with unsafe transferId");
            return;
        }
        int chunkIndex = packet.optInt("chunkIndex", -1);
        int totalChunks = packet.optInt("totalChunks", -1);
        String base64Data = packet.getString("data");
        String expectedHash = packet.getString("hash");

        FileTransfer transfer = fileTransfers.get(transferId);
        if (transfer == null) {
            // Create new transfer
            String fileName = sanitizeFileName(packet.getString("fileName"));
            if (fileName == null) {
                Log.w(TAG, "Rejected file transfer with unsafe file name");
                sendChunkAck(transferId, chunkIndex, false);
                return;
            }
            String mimeType = packet.getString("mimeType");
            long fileSize = packet.optLong("fileSize", -1L);
            int totalChunksMsg = packet.optInt("totalChunks", -1);

            File outputFile = new File(getContext().getCacheDir(), "pasihai_transfer_" + transferId);
            try {
                FileOutputStream fos = new FileOutputStream(outputFile);
                transfer = new FileTransfer();
                transfer.transferId = transferId;
                transfer.fileName = fileName;
                transfer.fileSize = fileSize;
                transfer.mimeType = mimeType;
                transfer.totalChunks = totalChunksMsg;
                transfer.fileOutput = fos;
                transfer.call = null; // Receiving, not sending
                fileTransfers.put(transferId, transfer);
            } catch (IOException e) {
                Log.e(TAG, "Failed to create output file", e);
                return;
            }
        }

        if (transfer == null) return;

        try {
            byte[] chunkData = Base64.decode(base64Data, Base64.DEFAULT);
            String actualHash = hashData(chunkData);

            if (!actualHash.equals(expectedHash)) {
                Log.w(TAG, "Chunk hash mismatch: " + chunkIndex);
                sendChunkAck(transferId, chunkIndex, false);
                return;
            }

            transfer.fileOutput.write(chunkData);
            transfer.chunksReceived++;
            transfer.chunksAcked.add(chunkIndex);

            sendChunkAck(transferId, chunkIndex, true);

            if (transfer.chunksReceived >= transfer.totalChunks) {
                // Transfer complete
                transfer.fileOutput.close();
                File completeFile = new File(getContext().getCacheDir(), "pasihai_transfer_" + transferId);
                File targetFile = new File(getContext().getFilesDir(), transfer.fileName);
                // Hakikisha lengo bado liko ndani ya filesDir (ulinzi wa ziada).
                String filesRoot = getContext().getFilesDir().getCanonicalPath() + File.separator;
                if (!targetFile.getCanonicalPath().startsWith(filesRoot)) {
                    Log.w(TAG, "Rejected file outside app storage");
                    completeFile.delete();
                    fileTransfers.remove(transferId);
                    return;
                }
                if (!completeFile.renameTo(targetFile)) {
                    Log.e(TAG, "Failed to move received file into place");
                    completeFile.delete();
                    fileTransfers.remove(transferId);
                    notifyListeners("wifiDirectFileError", new JSObject()
                        .put("transferId", transferId)
                        .put("error", "Failed to store received file"));
                    return;
                }

                if (transfer.call != null) {
                    transfer.call.resolve(new JSObject()
                        .put("transferId", transferId)
                        .put("fileName", transfer.fileName)
                        .put("fileSize", transfer.fileSize)
                        .put("mimeType", transfer.mimeType)
                        .put("path", targetFile.getAbsolutePath()));
                }

                fileTransfers.remove(transferId);
                notifyListeners("wifiDirectFileReceived", new JSObject()
                    .put("transferId", transferId)
                    .put("fileName", transfer.fileName)
                    .put("fileSize", transfer.fileSize));
            }

        } catch (IOException e) {
            Log.e(TAG, "Failed to write chunk", e);
        }
    }

    private void sendChunkAck(String transferId, int chunkIndex, boolean success) {
        JSObject ackMsg = new JSObject();
        ackMsg.put("type", MSG_CHUNK_ACK);
        ackMsg.put("transferId", transferId);
        ackMsg.put("chunkIndex", chunkIndex);
        ackMsg.put("success", success);
        ackMsg.put("timestamp", System.currentTimeMillis());
        sendMessage(ackMsg);
    }

    private void handleChunkAck(JSObject packet) {
        String transferId = packet.getString("transferId");
        int chunkIndex = packet.optInt("chunkIndex", -1);
        boolean success = packet.getBoolean("success", true);

        FileTransfer transfer = fileTransfers.get(transferId);
        if (transfer == null) return;

        if (success) {
            transfer.chunksAcked.add(chunkIndex);
            // Send next chunk
            int nextIndex = chunkIndex + 1;
            if (nextIndex < transfer.totalChunks) {
                sendNextChunk(transferId, nextIndex);
            }
        } else {
            // Retry chunk
            mainHandler.postDelayed(() -> sendNextChunk(transferId, chunkIndex), 1000);
        }
    }

    private void handleFileStart(JSObject packet) {
        // Handled in handleChunkData for receiver
    }

    private void handleFileComplete(JSObject packet) {
        // Handled in handleChunkData
    }

    private String hashData(byte[] data) {
        try {
            java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest(data);
            StringBuilder sb = new StringBuilder();
            for (byte b : hash) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception e) {
            Log.e(TAG, "Hash failed", e);
            return "";
        }
    }

    private boolean checkPermissions() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ActivityCompat.checkSelfPermission(getContext(), Manifest.permission.NEARBY_WIFI_DEVICES) == PackageManager.PERMISSION_GRANTED
                && ActivityCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        } else {
            return ActivityCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        }
    }

    private void requestWifiPermissions(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            requestPermissionForAliases(new String[]{"nearby", "location"}, call, "wifiPermissionsCallback");
        } else {
            requestPermissionForAlias("location", call, "wifiPermissionsCallback");
        }
    }

    @PermissionCallback
    private void wifiPermissionsCallback(PluginCall call) {
        if (checkPermissions()) {
            initialize(call);
        } else {
            call.reject("Wi-Fi Direct permissions denied");
        }
    }

    private String getDeviceId() {
        android.content.SharedPreferences prefs = getContext().getSharedPreferences("pasihai", Context.MODE_PRIVATE);
        String deviceId = prefs.getString("device_id", null);
        if (deviceId == null) {
            deviceId = UUID.randomUUID().toString();
            prefs.edit().putString("device_id", deviceId).apply();
        }
        return "device_" + deviceId;
    }

    private String getPublicKey() { return ""; }
    private String getSigningPublicKey() { return ""; }

    private void addTrustedDevice(String deviceId, String name, String publicKey, String signingKey, int trustLevel) {}
    private void updateDeviceLastSeen(String deviceId) {}
    private boolean isDeviceBlocked(String deviceId) { return false; }

    private static class PendingMessage {
        String messageId;
        PluginCall call;
        PendingMessage(String messageId, PluginCall call) {
            this.messageId = messageId;
            this.call = call;
        }
    }

    private static class FileTransfer {
        String transferId;
        String fileName;
        long fileSize;
        String mimeType;
        int totalChunks;
        int chunksReceived;
        Set<Integer> chunksAcked = new HashSet<>();
        InputStream fileInput;
        OutputStream fileOutput;
        PluginCall call;
    }
}



