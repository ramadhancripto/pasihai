package com.pasihai.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import com.pasihai.bluetooth.PasihaiBluetoothPlugin;
import com.pasihai.wifidirect.PasihaiWifiDirectPlugin;
import com.pasihai.security.PasihaiSecurityPlugin;

import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private String pendingDeepLinkHash = null;
    private boolean webViewLoaded = false;
    private WebViewListener deepLinkWebViewListener = null;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PasihaiBluetoothPlugin.class);
        registerPlugin(PasihaiWifiDirectPlugin.class);
        registerPlugin(PasihaiSecurityPlugin.class);
        super.onCreate(savedInstanceState);

        if (savedInstanceState == null) {
            extractDeepLink(getIntent());
        }

        if (getBridge() != null) {
            deepLinkWebViewListener = new WebViewListener() {
                @Override
                public void onPageStarted(WebView webView) {
                    webViewLoaded = false;
                }

                @Override
                public void onPageLoaded(WebView webView) {
                    String url = webView != null ? webView.getUrl() : null;
                    if (url == null || "about:blank".equals(url)) return;
                    webViewLoaded = true;
                    dispatchPendingDeepLink();
                }
            };
            getBridge().addWebViewListener(deepLinkWebViewListener);
        }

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
        if (webViewLoaded) {
            dispatchPendingDeepLink();
        }
    }

    @Override
    public void onDestroy() {
        if (getBridge() != null && deepLinkWebViewListener != null) {
            getBridge().removeWebViewListener(deepLinkWebViewListener);
            deepLinkWebViewListener = null;
        }
        webViewLoaded = false;
        super.onDestroy();
    }

    private void extractDeepLink(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return;
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        Uri data = intent.getData();
        if (data == null || !"pasihai".equalsIgnoreCase(data.getScheme())) return;
        String host = data.getEncodedAuthority() != null ? data.getEncodedAuthority() : "";
        String path = data.getEncodedPath() != null ? data.getEncodedPath() : "";
        String combined = (host + path).replaceAll("^/+", "");
        if (!combined.isEmpty() && !combined.contains("..") && combined.matches("^[A-Za-z0-9._~:/@%-]+$")) {
            pendingDeepLinkHash = "#/" + combined;
        }
    }

    private void dispatchPendingDeepLink() {
        if (pendingDeepLinkHash == null || !webViewLoaded || getBridge() == null) return;
        WebView webView = getBridge().getWebView();
        if (webView == null) return;
        final String hash = pendingDeepLinkHash;
        pendingDeepLinkHash = null;
        final String quoted = JSONObject.quote(hash);
        webView.post(() -> webView.evaluateJavascript(
            "(function(h){window.__pasihaiPendingHash=h;if(window.location.hash===h){window.dispatchEvent(new HashChangeEvent('hashchange'));}else{window.location.hash=h;}})(" + quoted + ");",
            null
        ));
    }
}
