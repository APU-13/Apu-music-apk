package com.apumusic.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Log;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.media3.common.util.UnstableApi;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.security.Security;
import org.conscrypt.Conscrypt;

@UnstableApi
public class MainActivity extends BridgeActivity {
    private static final String TAG = "ApuMainActivity";
    private boolean renderRecoveryClientInstalled = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Install Conscrypt TLS provider once per process for modern HTTP/2 & TLS 1.3 compatibility
        try {
            if (Security.getProvider("Conscrypt") == null) {
                Security.insertProviderAt(Conscrypt.newProvider(), 1);
            }
        } catch (Throwable ignored) {}

        // Register APU Music's full native Android engine plugin BEFORE super.onCreate()
        registerPlugin(ApuNativePlugin.class);

        super.onCreate(savedInstanceState);

        try {
            // Enforce Window-level GPU hardware acceleration (do NOT force WebView.LAYER_TYPE_HARDWARE,
            // which causes Mali/Adreno GPU surface-lost crashes on Android 10-15 when unlocking the screen!)
            getWindow().setFlags(
                WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
                WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED
            );

            // Keep WebView cleanly inset between Android status bar & navigation/gesture bar so Now Playing never clips!
            WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
            getWindow().setStatusBarColor(Color.BLACK);
            getWindow().setNavigationBarColor(Color.BLACK);
        } catch (Throwable ignored) {}

        // Request Android 13+ notification permission so Media3 lock-screen & notification controls show immediately
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            try {
                if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                    ActivityCompat.requestPermissions(
                        this,
                        new String[] { Manifest.permission.POST_NOTIFICATIONS },
                        1001
                    );
                }
            } catch (Throwable ignored) {}
        }

        // Request Android battery optimization exemption once so OEM power managers never kill audio when screen is off
        requestUnrestrictedBackgroundAudioOnce();
    }

    private void requestUnrestrictedBackgroundAudioOnce() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null && pm.isIgnoringBatteryOptimizations(getPackageName())) return;
            SharedPreferences prefs = getSharedPreferences("apu_music_system_prefs", Context.MODE_PRIVATE);
            if (prefs.getBoolean("battery_opt_prompted_v1", false)) return;
            prefs.edit().putBoolean("battery_opt_prompted_v1", true).apply();

            Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            intent.setData(Uri.parse("package:" + getPackageName()));
            startActivity(intent);
        } catch (Throwable ignored) {}
    }

    @Override
    public void onStart() {
        super.onStart();
        configureWebViewSafely();
    }

    @Override
    public void onResume() {
        super.onResume();
        ApuPlaybackService.setUiVisible(true);
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().onResume();
            }
        } catch (Throwable ignored) {}
    }

    @Override
    public void onPause() {
        ApuPlaybackService.setUiVisible(false);
        super.onPause();
    }

    private void configureWebViewSafely() {
        try {
            if (getBridge() == null || getBridge().getWebView() == null) return;
            WebView webView = getBridge().getWebView();
            webView.setBackgroundColor(Color.BLACK);
            // Use LAYER_TYPE_NONE so Chromium manages GPU surfaces natively across lock/unlock transitions!
            webView.setLayerType(View.LAYER_TYPE_NONE, null);
            webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

            // Prevent Android 10-16 background Low-Memory-Killer WebView renderer kills from crashing the entire app on unlock!
            if (!renderRecoveryClientInstalled) {
                renderRecoveryClientInstalled = true;
                webView.setWebViewClient(new BridgeWebViewClient(getBridge()) {
                    @Override
                    public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                        boolean didCrash = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                            && detail != null
                            && detail.didCrash();
                        Log.w(TAG, "WebView render process gone (didCrash=" + didCrash + ") — recovering gracefully without killing music!");
                        try {
                            if (!isFinishing() && !isDestroyed()) {
                                runOnUiThread(() -> {
                                    try {
                                        recreate();
                                    } catch (Throwable ignored) {}
                                });
                            }
                        } catch (Throwable ignored) {}
                        return true; // Returning true prevents Android from terminating the entire process!
                    }
                });
            }

            try {
                CookieManager.getInstance().setAcceptCookie(true);
                CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);
            } catch (Throwable ignored) {}

            WebSettings settings = webView.getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setCacheMode(WebSettings.LOAD_DEFAULT);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            // Lock 1:1 responsive CSS scaling on all Android phone DPIs (prevents zoomed-in UI!)
            settings.setTextZoom(100);
            settings.setUseWideViewPort(true);
            settings.setLoadWithOverviewMode(true);
            settings.setSupportZoom(false);
            settings.setBuiltInZoomControls(false);
            settings.setDisplayZoomControls(false);
        } catch (Throwable t) {
            Log.w(TAG, "WebView config guard: " + t.getMessage());
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        try {
            if (getBridge() != null && getBridge().getWebView() != null && getBridge().getWebView().canGoBack()) {
                getBridge().getWebView().goBack();
                return;
            }
            // Keep music playing seamlessly in the background when user leaves the app via Back!
            ApuPlaybackService svc = ApuPlaybackService.getInstance();
            if (svc != null && svc.isPlaying()) {
                moveTaskToBack(true);
                return;
            }
        } catch (Throwable ignored) {}
        super.onBackPressed();
    }
}
