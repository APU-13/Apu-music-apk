package com.apumusic.app;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;

/**
 * Native Google / YouTube Music sign-in screen (matching BitChord's WebView cookie auth).
 * Uses a clean Mobile Chrome User-Agent (without "; wv") so Google OAuth never blocks login,
 * captures SAPISID / __Secure-3PAPISID session cookies, and unlocks personalized YouTube Music!
 */
public class ApuGoogleLoginActivity extends AppCompatActivity {
    private static final String LOGIN_URL =
        "https://accounts.google.com/ServiceLogin?ltmpl=music&service=youtube&passive=true&continue=https%3A%2F%2Fmusic.youtube.com%2F";
    private static final String MOBILE_CHROME_UA =
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

    private WebView webView;
    private boolean completed = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.BLACK);
        getWindow().setNavigationBarColor(Color.BLACK);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.BLACK);
        root.setFitsSystemWindows(true);

        // BitChord-style dark top action bar
        LinearLayout topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setBackgroundColor(Color.parseColor("#111113"));
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        int padH = dp(12);
        int padV = dp(10);
        topBar.setPadding(padH, padV, padH, padV);

        Button cancelBtn = new Button(this);
        cancelBtn.setText("Close");
        cancelBtn.setTextColor(Color.parseColor("#8E8E93"));
        cancelBtn.setBackgroundColor(Color.TRANSPARENT);
        cancelBtn.setAllCaps(false);
        cancelBtn.setOnClickListener(v -> {
            setResult(RESULT_CANCELED);
            finish();
        });

        TextView titleView = new TextView(this);
        titleView.setText("Google / YouTube Music");
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        titleView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        titleView.setLayoutParams(titleLp);

        Button doneBtn = new Button(this);
        doneBtn.setText("Done");
        doneBtn.setTextColor(Color.parseColor("#FA2D48"));
        doneBtn.setBackgroundColor(Color.TRANSPARENT);
        doneBtn.setAllCaps(false);
        doneBtn.setOnClickListener(v -> tryCaptureAndFinish(true));

        topBar.addView(cancelBtn);
        topBar.addView(titleView);
        topBar.addView(doneBtn);

        webView = new WebView(this);
        LinearLayout.LayoutParams webLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            0,
            1f
        );
        webView.setLayoutParams(webLp);
        webView.setBackgroundColor(Color.BLACK);

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(webView, true);

        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setSupportMultipleWindows(false);
        ws.setUserAgentString(MOBILE_CHROME_UA);

        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (url != null && url.contains("music.youtube.com")) {
                    tryCaptureAndFinish(false);
                }
            }
        });

        root.addView(topBar);
        root.addView(webView);
        setContentView(root);

        webView.loadUrl(LOGIN_URL);
    }

    private void tryCaptureAndFinish(boolean manualDone) {
        if (completed) return;
        CookieManager cm = CookieManager.getInstance();
        cm.flush();
        String ytmCookie = cm.getCookie("https://music.youtube.com");
        String ytCookie = cm.getCookie("https://www.youtube.com");
        String bestCookie = (ytmCookie != null && !ytmCookie.isEmpty()) ? ytmCookie : ytCookie;

        if (bestCookie != null && (bestCookie.contains("SAPISID=") || bestCookie.contains("__Secure-3PAPISID="))) {
            completed = true;
            ApuAuthStore.saveCookie(this, bestCookie);
            Intent data = new Intent();
            data.putExtra("signedIn", true);
            setResult(RESULT_OK, data);
            finish();
        } else if (manualDone) {
            setResult(RESULT_CANCELED);
            finish();
        }
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value,
            getResources().getDisplayMetrics()
        ));
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }
}
