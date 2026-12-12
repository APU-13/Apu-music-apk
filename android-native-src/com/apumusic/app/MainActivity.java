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
import androidx.activity.OnBackPressedCallback;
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

        // Modern AndroidX Back handler: delegates to web app Back stack (Player -> Sheets -> Tabs -> Home)
        // so tapping Back from the full-screen player returns to Home instead of closing the app!
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                try {
                    WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                    if (webView != null) {
                        webView.evaluateJavascript(
                            "(function(){ try { return typeof window.__apuHandleAndroidBack === 'function' ? Boolean(window.__apuHandleAndroidBack()) : false; } catch(e) { return false; } })()",
                            value -> {
                                if ("true".equals(value)) {
                                    // Web layer handled back step (closed sheet, minimized player to Home, popped tab, or showed exit toast)
                                    return;
                                }
                                runOnUiThread(() -> handleRootBackExit(this));
                            }
                        );
                        return;
                    }
                } catch (Throwable t) {
                    Log.w(TAG, "Back dispatcher JS bridge fallback: " + t.getMessage());
                }
                handleRootBackExit(this);
            }
        });
    }

    private void handleRootBackExit(OnBackPressedCallback callback) {
        try {
            // Keep music playing seamlessly in the background when user double-backs out from Home!
            ApuPlaybackService svc = ApuPlaybackService.getInstance();
            if (svc != null && svc.isPlaying()) {
                moveTaskToBack(true);
                return;
            }
        } catch (Throwable ignored) {}
        try {
            callback.setEnabled(false);
            getOnBackPressedDispatcher().onBackPressed();
        } catch (Throwable ignored) {
            finish();
        } finally {
            try {
                callback.setEnabled(true);
            } catch (Throwable ignored) {}
        }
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
        ApuInstallResultReceiver.setForegroundActivity(this, true);
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().onResume();
            }
        } catch (Throwable ignored) {}
        try {
            boolean fromNotif = getIntent() != null
                && getIntent().getBooleanExtra(ApuInstallResultReceiver.EXTRA_INSTALL_PENDING_UPDATE, false);
            if (fromNotif) {
                getIntent().removeExtra(ApuInstallResultReceiver.EXTRA_INSTALL_PENDING_UPDATE);
            }
            ApuInstallResultReceiver.consumePendingInstallOnResume(this, fromNotif);
        } catch (Throwable ignored) {}
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        try {
            if (intent != null && intent.getBooleanExtra(ApuInstallResultReceiver.EXTRA_INSTALL_PENDING_UPDATE, false)) {
                intent.removeExtra(ApuInstallResultReceiver.EXTRA_INSTALL_PENDING_UPDATE);
                ApuInstallResultReceiver.setForegroundActivity(this, true);
                ApuInstallResultReceiver.consumePendingInstallOnResume(this, true);
            }
        } catch (Throwable ignored) {}
    }

    @Override
    public void onPause() {
        ApuPlaybackService.setUiVisible(false);
        ApuInstallResultReceiver.markActivityPaused(this);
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
}
