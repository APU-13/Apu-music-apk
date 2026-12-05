package com.apumusic.app;

import android.content.Context;
import android.util.Log;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import javax.annotation.Nonnull;
import okhttp3.MediaType;
import okhttp3.RequestBody;
import org.json.JSONArray;
import org.json.JSONObject;
import org.schabi.newpipe.extractor.MediaFormat;
import org.schabi.newpipe.extractor.NewPipe;
import org.schabi.newpipe.extractor.ServiceList;
import org.schabi.newpipe.extractor.downloader.Downloader;
import org.schabi.newpipe.extractor.downloader.Request;
import org.schabi.newpipe.extractor.downloader.Response;
import org.schabi.newpipe.extractor.exceptions.ReCaptchaException;
import org.schabi.newpipe.extractor.localization.ContentCountry;
import org.schabi.newpipe.extractor.localization.Localization;
import org.schabi.newpipe.extractor.stream.AudioStream;
import org.schabi.newpipe.extractor.stream.DeliveryMethod;
import org.schabi.newpipe.extractor.stream.StreamInfo;

/**
 * Resolves raw high-bitrate audio stream URLs for any YouTube / YouTube Music videoId
 * directly on the Android device using NewPipeExtractor (same engine as BitChord)
 * with an InnerTube ANDROID_VR / IOS fallback and 3-hour memory cache.
 */
public final class ApuStreamExtractor {
    private static final String TAG = "ApuStreamExtractor";
    private static final long CACHE_TTL_MS = 3L * 60L * 60L * 1000L;

    private static volatile boolean initialized = false;
    private static final Map<String, CachedStream> cache = new ConcurrentHashMap<>();

    public static final class StreamResult {
        public final String url;
        public final String mimeType;
        public final int bitrateKbps;
        public final long durationSec;
        public final String engine;

        public StreamResult(String url, String mimeType, int bitrateKbps, long durationSec, String engine) {
            this.url = url;
            this.mimeType = mimeType;
            this.bitrateKbps = bitrateKbps;
            this.durationSec = durationSec;
            this.engine = engine;
        }
    }

    private static final class CachedStream {
        final StreamResult result;
        final long expiresAt;

        CachedStream(StreamResult result, long expiresAt) {
            this.result = result;
            this.expiresAt = expiresAt;
        }
    }

    private static final class ApuNewPipeDownloader extends Downloader {
        private final Context appContext;

        ApuNewPipeDownloader(Context ctx) {
            this.appContext = ctx.getApplicationContext();
        }

        @Override
        public Response execute(@Nonnull Request request) throws IOException, ReCaptchaException {
            String httpMethod = request.httpMethod();
            String url = request.url();
            Map<String, List<String>> headers = request.headers();
            byte[] dataToSend = request.dataToSend();

            okhttp3.Request.Builder rb = new okhttp3.Request.Builder().url(url);
            boolean hasUa = false;

            if (headers != null) {
                for (Map.Entry<String, List<String>> entry : headers.entrySet()) {
                    String headerName = entry.getKey();
                    if (headerName == null || entry.getValue() == null) continue;
                    if (headerName.equalsIgnoreCase("User-Agent")) hasUa = true;
                    rb.removeHeader(headerName);
                    for (String val : entry.getValue()) {
                        if (val != null) rb.addHeader(headerName, val);
                    }
                }
            }

            if (!hasUa) {
                rb.header("User-Agent", ApuHttpClient.CHROME_UA);
            }

            if (url.contains("youtube.com")) {
                String cookie = ApuAuthStore.getCookie(appContext);
                if (!cookie.isEmpty()) {
                    rb.header("Cookie", cookie);
                }
            }

            if ("POST".equalsIgnoreCase(httpMethod)) {
                RequestBody body = RequestBody.create(
                    dataToSend != null ? dataToSend : new byte[0],
                    MediaType.parse("application/json; charset=utf-8")
                );
                rb.post(body);
            } else if ("HEAD".equalsIgnoreCase(httpMethod)) {
                rb.head();
            } else {
                rb.get();
            }

            try (okhttp3.Response resp = ApuHttpClient.getClient().newCall(rb.build()).execute()) {
                if (resp.code() == 429) {
                    throw new ReCaptchaException("reCaptcha Challenge requested", url);
                }
                String bodyStr = resp.body() != null ? resp.body().string() : "";
                String latestUrl = resp.request().url().toString();
                return new Response(
                    resp.code(),
                    resp.message(),
                    resp.headers().toMultimap(),
                    bodyStr,
                    latestUrl
                );
            }
        }
    }

    private ApuStreamExtractor() {}

    public static synchronized void ensureInitialized(Context context) {
        if (!initialized) {
            NewPipe.init(
                new ApuNewPipeDownloader(context),
                Localization.DEFAULT,
                ContentCountry.DEFAULT
            );
            initialized = true;
        }
    }

    public static void invalidate(String videoId) {
        if (videoId == null) return;
        for (String key : new ArrayList<>(cache.keySet())) {
            if (key.startsWith(videoId + ":")) {
                cache.remove(key);
            }
        }
    }

    public static StreamResult resolveAudioStream(Context context, String videoId, String quality) throws Exception {
        String qTier = (quality == null || quality.isEmpty()) ? "high" : quality.toLowerCase();
        String cacheKey = videoId + ":" + qTier;
        CachedStream cached = cache.get(cacheKey);
        if (cached != null && System.currentTimeMillis() < cached.expiresAt) {
            return cached.result;
        }

        StreamResult resolved = null;
        Exception lastError = null;

        // 1. Primary: NewPipeExtractor (with full JS signature & n-param deobfuscation)
        try {
            ensureInitialized(context);
            String watchUrl = "https://www.youtube.com/watch?v=" + videoId;
            StreamInfo info = StreamInfo.getInfo(ServiceList.YouTube, watchUrl);
            List<AudioStream> audioStreams = info.getAudioStreams();
            if (audioStreams != null && !audioStreams.isEmpty()) {
                AudioStream best = pickBestAudioStream(audioStreams, qTier);
                if (best != null && best.getContent() != null && !best.getContent().isEmpty()) {
                    MediaFormat fmt = best.getFormat();
                    String mime = fmt != null ? fmt.mimeType : "audio/mp4";
                    int kbps = best.getAverageBitrate() > 0 ? best.getAverageBitrate() : 160;
                    resolved = new StreamResult(
                        best.getContent(),
                        mime,
                        kbps,
                        Math.max(0, info.getDuration()),
                        "NewPipeExtractor"
                    );
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "NewPipeExtractor fallback triggered for " + videoId + ": " + e.getMessage());
            lastError = e;
        }

        // 2. Fallback: Direct InnerTube ANDROID_VR / IOS player API
        if (resolved == null) {
            try {
                resolved = resolveViaInnertubeClient(context, videoId, qTier, "ANDROID_VR", "1.60.19",
                    "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip");
            } catch (Exception e) {
                Log.w(TAG, "ANDROID_VR fallback failed for " + videoId + ": " + e.getMessage());
                lastError = e;
            }
        }

        if (resolved == null) {
            try {
                resolved = resolveViaInnertubeClient(context, videoId, qTier, "IOS", "19.45.4",
                    "com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)");
            } catch (Exception e) {
                Log.w(TAG, "IOS fallback failed for " + videoId + ": " + e.getMessage());
                lastError = e;
            }
        }

        if (resolved == null) {
            throw lastError != null ? lastError : new IOException("No playable audio stream found for " + videoId);
        }

        cache.put(cacheKey, new CachedStream(resolved, System.currentTimeMillis() + CACHE_TTL_MS));
        return resolved;
    }

    private static AudioStream pickBestAudioStream(List<AudioStream> streams, String quality) {
        List<AudioStream> candidates = new ArrayList<>();
        for (AudioStream s : streams) {
            if (s == null || !s.isUrl()) continue;
            if (s.getDeliveryMethod() != DeliveryMethod.PROGRESSIVE_HTTP) continue;
            String url = s.getContent();
            if (url == null || !url.startsWith("http")) continue;
            candidates.add(s);
        }
        if (candidates.isEmpty()) return null;

        candidates.sort(Comparator.comparingInt(AudioStream::getAverageBitrate).reversed());

        if ("normal".equals(quality) || "low".equals(quality)) {
            for (AudioStream s : candidates) {
                if (s.getAverageBitrate() > 0 && s.getAverageBitrate() <= 135) {
                    return s;
                }
            }
            return candidates.get(candidates.size() - 1);
        }

        // Prefer high-bitrate Opus / M4A (Lossless / High tier)
        for (AudioStream s : candidates) {
            MediaFormat fmt = s.getFormat();
            if (fmt == MediaFormat.M4A || fmt == MediaFormat.WEBMA_OPUS) {
                return s;
            }
        }
        return candidates.get(0);
    }

    private static StreamResult resolveViaInnertubeClient(
        Context context,
        String videoId,
        String quality,
        String clientName,
        String clientVersion,
        String userAgent
    ) throws Exception {
        JSONObject client = new JSONObject();
        client.put("clientName", clientName);
        client.put("clientVersion", clientVersion);
        client.put("hl", "en");
        client.put("gl", "US");

        JSONObject body = new JSONObject();
        body.put("videoId", videoId);
        body.put("contentCheckOk", true);
        body.put("racyCheckOk", true);
        body.put("context", new JSONObject().put("client", client));

        Map<String, String> headers = new HashMap<>();
        headers.put("Content-Type", "application/json");
        headers.put("User-Agent", userAgent);

        ApuHttpClient.HttpResult res = ApuHttpClient.execute(
            context,
            "https://www.youtube.com/youtubei/v1/player?prettyPrint=false",
            "POST",
            headers,
            body.toString(),
            false
        );

        if (res.status < 200 || res.status >= 300) {
            throw new IOException("InnerTube " + clientName + " HTTP " + res.status);
        }

        JSONObject json = new JSONObject(res.body);
        JSONObject streamingData = json.optJSONObject("streamingData");
        if (streamingData == null) {
            throw new IOException("No streamingData in " + clientName);
        }
        JSONArray adaptive = streamingData.optJSONArray("adaptiveFormats");
        if (adaptive == null || adaptive.length() == 0) {
            throw new IOException("No adaptiveFormats in " + clientName);
        }

        String bestUrl = null;
        String bestMime = "audio/mp4";
        int bestBitrate = -1;
        long durationSec = 0;

        JSONObject videoDetails = json.optJSONObject("videoDetails");
        if (videoDetails != null) {
            try {
                durationSec = Long.parseLong(videoDetails.optString("lengthSeconds", "0"));
            } catch (Exception ignored) {}
        }

        boolean capBitrate = "normal".equals(quality) || "low".equals(quality);

        for (int i = 0; i < adaptive.length(); i++) {
            JSONObject fmt = adaptive.optJSONObject(i);
            if (fmt == null) continue;
            String mime = fmt.optString("mimeType", "");
            if (!mime.startsWith("audio/")) continue;
            String url = fmt.optString("url", "");
            if (url.isEmpty()) continue;
            int bitrate = fmt.optInt("bitrate", 0);
            int kbps = bitrate / 1000;
            if (capBitrate && kbps > 140 && bestUrl != null) continue;
            if (bitrate > bestBitrate) {
                bestBitrate = bitrate;
                bestUrl = url;
                bestMime = mime.split(";")[0];
            }
        }

        if (bestUrl == null) {
            throw new IOException("No direct audio URL in " + clientName);
        }
        return new StreamResult(bestUrl, bestMime, Math.max(64, bestBitrate / 1000), durationSec, clientName);
    }
}
