package com.pasihai.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;
import com.pasihai.bluetooth.PasihaiBluetoothPlugin;
import com.pasihai.wifidirect.PasihaiWifiDirectPlugin;
import com.pasihai.security.PasihaiSecurityPlugin;

import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private String pendingDeepLinkHash = null;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PasihaiBluetoothPlugin.class);
        registerPlugin(PasihaiWifiDirectPlugin.class);
        registerPlugin(PasihaiSecurityPlugin.class);
        super.onCreate(savedInstanceState);

        extractDeepLink(getIntent());

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView == null) {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                    return;
                }
                webView.evaluateJavascript(
                    "(function(){var e=new CustomEvent('pasihai-back',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented;})()",
                    (result) -> {
                        if (!"true".equals(result)) {
                            runOnUiThread(() -> {
                                if (webView.canGoBack()) {
                                    webView.goBack();
                                } else {
                                    setEnabled(false);
                                    getOnBackPressedDispatcher().onBackPressed();
                                    setEnabled(true);
                                }
                            });
                        }
                    }
                );
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        extractDeepLink(intent);
        dispatchPendingDeepLink();
    }

    @Override
    public void onResume() {
        super.onResume();
        dispatchPendingDeepLink();
    }

    private void extractDeepLink(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return;
        Uri data = intent.getData();
        if (data == null || !"pasihai".equalsIgnoreCase(data.getScheme())) return;
        String host = data.getHost() != null ? data.getHost() : "";
        String path = data.getPath() != null ? data.getPath() : "";
        String combined = (host + path).replaceAll("^/+", "");
        if (!combined.isEmpty() && combined.matches("^[A-Za-z0-9._~:/@-]+$")) {
            pendingDeepLinkHash = "#/" + combined;
        }
    }

    private void dispatchPendingDeepLink() {
        if (pendingDeepLinkHash == null || getBridge() == null) return;
        WebView webView = getBridge().getWebView();
        if (webView == null) return;
        final String hash = pendingDeepLinkHash;
        pendingDeepLinkHash = null;
        webView.post(() -> webView.evaluateJavascript(
            "window.location.hash = " + JSONObject.quote(hash) + ";",
            null
        ));
    }
}
