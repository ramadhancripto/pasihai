package com.pasihai.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;
import com.pasihai.bluetooth.PasihaiBluetoothPlugin;
import com.pasihai.wifidirect.PasihaiWifiDirectPlugin;
import com.pasihai.security.PasihaiSecurityPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PasihaiBluetoothPlugin.class);
        registerPlugin(PasihaiWifiDirectPlugin.class);
        registerPlugin(PasihaiSecurityPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
