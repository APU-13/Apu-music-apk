package com.apumusic.app;

import android.content.Context;
import java.io.IOException;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

/**
 * Shared OkHttp client used for on-device YouTube Music InnerTube calls,
 * LRCLIB lyrics, NewPipeExtractor network requests, and offline downloads.
 */
public final class ApuHttpClient {
    public static final String CHROME_UA =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    private static volatile OkHttpClient instance;

    private ApuHttpClient() {}

    public static OkHttpClient getClient() {
        if (instance == null) {
            synchronized (ApuHttpClient.class) {
                if (instance == null) {
                    instance = new OkHttpClient.Builder()
                        .connectTimeout(20, TimeUnit.SECONDS)
                        .readTimeout(35, TimeUnit.SECONDS)
                        .writeTimeout(20, TimeUnit.SECONDS)
                        .pingInterval(20, TimeUnit.SECONDS)
                        .retryOnConnectionFailure(true)
                        .followRedirects(true)
                        .followSslRedirects(true)
                        .build();
                }
            }
        }
        return instance;
    }

    public static final class HttpResult {
        public final int status;
        public final String body;

        public HttpResult(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    public static HttpResult execute(
        Context context,
        String url,
        String method,
        Map<String, String> headers,
        String bodyStr,
        boolean useYouTubeAuth
    ) throws IOException {
        Request.Builder rb = new Request.Builder().url(url);

        boolean hasUserAgent = false;
        String contentType = "application/json; charset=utf-8";

        if (headers != null) {
            for (Map.Entry<String, String> entry : headers.entrySet()) {
                String k = entry.getKey();
                String v = entry.getValue();
                if (k == null || v == null) continue;
                if (k.equalsIgnoreCase("User-Agent")) hasUserAgent = true;
                if (k.equalsIgnoreCase("Content-Type")) contentType = v;
                rb.header(k, v);
            }
        }

        if (!hasUserAgent) {
            rb.header("User-Agent", CHROME_UA);
        }

        if (useYouTubeAuth && context != null) {
            String cookie = ApuAuthStore.getCookie(context);
            if (!cookie.isEmpty()) {
                rb.header("Cookie", cookie);
                String auth = ApuAuthStore.computeSapisidHash(cookie, "https://music.youtube.com");
                if (!auth.isEmpty()) {
                    rb.header("Authorization", auth);
                    rb.header("X-Origin", "https://music.youtube.com");
                }
            }
        }

        String upperMethod = method == null ? "GET" : method.toUpperCase();
        if ("POST".equals(upperMethod) || "PUT".equals(upperMethod) || "PATCH".equals(upperMethod)) {
            MediaType mt = MediaType.parse(contentType);
            RequestBody reqBody = RequestBody.create(bodyStr == null ? "" : bodyStr, mt);
            rb.method(upperMethod, reqBody);
        } else {
            rb.get();
        }

        try (Response resp = getClient().newCall(rb.build()).execute()) {
            String respBody = resp.body() != null ? resp.body().string() : "";
            return new HttpResult(resp.code(), respBody);
        }
    }
}
