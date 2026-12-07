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
import org.schabi.newpipe.extractor.stream.VideoStream;

/**
 * Resolves raw high-bitrate audio AND video stream URLs for any YouTube / YouTube Music videoId
 * directly on the Android device using NewPipeExtractor (same engine as BitChord)
 * with an InnerTube ANDROID_VR / IOS fallback and 3-hour memory cache.
 */
public final class ApuStreamExtractor {
    private static final String TAG = "ApuStreamExtractor";
    private static final long CACHE_TTL_MS = 3L * 60L * 60L * 1000L;

    private static volatile boolean initialized = false;
    private static final Map<String, CachedStream> cache = new ConcurrentHashMap<>();
    private static final Map<String, CachedVideoStream> videoCache = new ConcurrentHashMap<>();

    public static final class StreamResult {
        public final String url;
        public final String mimeType;
        public final int bitrateKbps;
        public final long durationSec;
        public final String engine;
        public final String userAgent;

        public StreamResult(String url, String mimeType, int bitrateKbps, long durationSec, String engine) {
            this(url, mimeType, bitrateKbps, durationSec, engine, ApuHttpClient.CHROME_UA);
        }

        public StreamResult(String url, String mimeType, int bitrateKbps, long durationSec, String engine, String userAgent) {
            this.url = url;
            this.mimeType = mimeType;
            this.bitrateKbps = bitrateKbps;
            this.durationSec = durationSec;
            this.engine = engine;
            this.userAgent = (userAgent != null && !userAgent.isEmpty()) ? userAgent : ApuHttpClient.CHROME_UA;
        }
    }

    public static final class VideoStreamResult {
        public final String url;
        public final String resolution;
        public final String mimeType;
        public final String engine;

        public VideoStreamResult(String url, String resolution, String mimeType, String engine) {
            this.url = url;
            this.resolution = resolution;
            this.mimeType = mimeType;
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

    private static final class CachedVideoStream {
        final VideoStreamResult result;
        final long expiresAt;

        CachedVideoStream(VideoStreamResult result, long expiresAt) {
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
        videoCache.remove(videoId);
    }

    public static StreamResult resolveAudioStream(Context context, String videoId, String quality) throws Exception {
        return resolveAudioStreamInternal(context, videoId, quality, false, false);
    }

    /**
     * Resolves an audio stream specifically optimized for offline file downloads:
     * strongly prefers M4A (AAC in MP4 container) so Title, Artist, Album, and Album Art
     * can be natively embedded and read by Android MediaStore and all phone music apps.
     */
    public static StreamResult resolveAudioStreamForDownload(
        Context context,
        String videoId,
        String quality,
        boolean forceFresh
    ) throws Exception {
        return resolveAudioStreamInternal(context, videoId, quality, true, forceFresh);
    }

    private static StreamResult resolveAudioStreamInternal(
        Context context,
        String videoId,
        String quality,
        boolean preferM4a,
        boolean forceFresh
    ) throws Exception {
        String qTier = (quality == null || quality.isEmpty()) ? "high" : quality.toLowerCase();
        if ("normal".equals(qTier)) qTier = "medium";
        String cacheKey = videoId + ":" + qTier + (preferM4a ? ":m4a" : "");
        if (forceFresh) {
            invalidate(videoId);
        } else {
            CachedStream cached = cache.get(cacheKey);
            if (cached != null && System.currentTimeMillis() < cached.expiresAt) {
                return cached.result;
            }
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
                AudioStream best = pickBestAudioStream(audioStreams, qTier, preferM4a);
                if (best != null && best.getContent() != null && !best.getContent().isEmpty()) {
                    MediaFormat fmt = best.getFormat();
                    String mime = fmt != null ? fmt.mimeType : "audio/mp4";
                    int kbps = best.getAverageBitrate() > 0 ? best.getAverageBitrate() : 160;
                    resolved = new StreamResult(
                        best.getContent(),
                        mime,
                        kbps,
                        Math.max(0, info.getDuration()),
                        "NewPipeExtractor",
                        ApuHttpClient.CHROME_UA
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
                resolved = resolveViaInnertubeClient(context, videoId, qTier, preferM4a, "ANDROID_VR", "1.60.19",
                    "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip");
            } catch (Exception e) {
                Log.w(TAG, "ANDROID_VR fallback failed for " + videoId + ": " + e.getMessage());
                lastError = e;
            }
        }

        if (resolved == null) {
            try {
                resolved = resolveViaInnertubeClient(context, videoId, qTier, preferM4a, "IOS", "19.45.4",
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

    /**
     * Resolves a muted-friendly MP4 video stream for BitChord-style in-cover Music Video playback.
     */
    public static VideoStreamResult resolveVideoStream(Context context, String videoId) throws Exception {
        CachedVideoStream cached = videoCache.get(videoId);
        if (cached != null && System.currentTimeMillis() < cached.expiresAt) {
            return cached.result;
        }

        VideoStreamResult resolved = null;
        Exception lastError = null;

        try {
            ensureInitialized(context);
            String watchUrl = "https://www.youtube.com/watch?v=" + videoId;
            StreamInfo info = StreamInfo.getInfo(ServiceList.YouTube, watchUrl);
            List<VideoStream> pool = new ArrayList<>();
            if (info.getVideoStreams() != null) pool.addAll(info.getVideoStreams());
            if (info.getVideoOnlyStreams() != null) pool.addAll(info.getVideoOnlyStreams());

            VideoStream best = pickBestVideoStream(pool);
            if (best != null && best.getContent() != null && !best.getContent().isEmpty()) {
                MediaFormat fmt = best.getFormat();
                String mime = fmt != null ? fmt.mimeType : "video/mp4";
                String resLabel = best.getResolution() != null ? best.getResolution() : "480p";
                resolved = new VideoStreamResult(best.getContent(), resLabel, mime, "NewPipeExtractor");
            }
        } catch (Exception e) {
            Log.w(TAG, "NewPipe video stream fallback for " + videoId + ": " + e.getMessage());
            lastError = e;
        }

        if (resolved == null) {
            try {
                resolved = resolveVideoViaInnertubeClient(context, videoId, "ANDROID_VR", "1.60.19",
                    "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip");
            } catch (Exception e) {
                lastError = e;
            }
        }

        if (resolved == null) {
            try {
                resolved = resolveVideoViaInnertubeClient(context, videoId, "IOS", "19.45.4",
                    "com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)");
            } catch (Exception e) {
                lastError = e;
            }
        }

        if (resolved == null) {
            throw lastError != null ? lastError : new IOException("No playable video stream found for " + videoId);
        }

        videoCache.put(videoId, new CachedVideoStream(resolved, System.currentTimeMillis() + CACHE_TTL_MS));
        return resolved;
    }

    private static VideoStream pickBestVideoStream(List<VideoStream> streams) {
        List<VideoStream> mp4s = new ArrayList<>();
        List<VideoStream> others = new ArrayList<>();
        for (VideoStream v : streams) {
            if (v == null || !v.isUrl()) continue;
            if (v.getDeliveryMethod() != DeliveryMethod.PROGRESSIVE_HTTP) continue;
            String url = v.getContent();
            if (url == null || !url.startsWith("http")) continue;
            if (v.getFormat() == MediaFormat.MPEG_4) {
                mp4s.add(v);
            } else {
                others.add(v);
            }
        }
        List<VideoStream> list = !mp4s.isEmpty() ? mp4s : others;
        if (list.isEmpty()) return null;

        // Target 720p or 480p for crisp, instantaneous album-cover playback without stutter
        VideoStream best = null;
        int bestScore = Integer.MIN_VALUE;
        for (VideoStream v : list) {
            int h = parseResolutionHeight(v.getResolution());
            int score;
            if (h == 720) score = 1000;
            else if (h == 480) score = 900;
            else if (h == 360) score = 800;
            else if (h == 1080) score = 750;
            else if (h > 0 && h < 360) score = 400 + h;
            else score = 300;
            if (score > bestScore) {
                bestScore = score;
                best = v;
            }
        }
        return best;
    }

    private static int parseResolutionHeight(String res) {
        if (res == null || res.isEmpty()) return 0;
        String digits = res.replaceAll("[^0-9]", "");
        if (digits.isEmpty()) return 0;
        try {
            return Integer.parseInt(digits);
        } catch (Exception ignored) {
            return 0;
        }
    }

    private static AudioStream pickBestAudioStream(List<AudioStream> streams, String quality, boolean preferM4a) {
        List<AudioStream> allCandidates = new ArrayList<>();
        List<AudioStream> m4aCandidates = new ArrayList<>();
        for (AudioStream s : streams) {
            if (s == null || !s.isUrl()) continue;
            if (s.getDeliveryMethod() != DeliveryMethod.PROGRESSIVE_HTTP) continue;
            String url = s.getContent();
            if (url == null || !url.startsWith("http")) continue;
            allCandidates.add(s);
            MediaFormat fmt = s.getFormat();
            if (fmt == MediaFormat.M4A || (fmt != null && fmt.mimeType != null && fmt.mimeType.contains("mp4"))) {
                m4aCandidates.add(s);
            }
        }
        List<AudioStream> candidates = (preferM4a && !m4aCandidates.isEmpty()) ? m4aCandidates : allCandidates;
        if (candidates.isEmpty()) return null;

        candidates.sort(Comparator.comparingInt(AudioStream::getAverageBitrate).reversed());

        if ("low".equals(quality)) {
            for (AudioStream s : candidates) {
                if (s.getAverageBitrate() > 0 && s.getAverageBitrate() <= 80) {
                    return s;
                }
            }
            return candidates.get(candidates.size() - 1);
        }

        if ("medium".equals(quality) || "normal".equals(quality)) {
            for (AudioStream s : candidates) {
                if (s.getAverageBitrate() > 0 && s.getAverageBitrate() <= 145) {
                    return s;
                }
            }
            return candidates.get(candidates.size() - 1);
        }

        if ("high".equals(quality)) {
            for (AudioStream s : candidates) {
                MediaFormat fmt = s.getFormat();
                if ((fmt == MediaFormat.M4A || fmt == MediaFormat.WEBMA_OPUS) && s.getAverageBitrate() <= 270) {
                    return s;
                }
            }
            return candidates.get(0);
        }

        // Lossless / Master tier: highest possible bitrate M4A (when preferM4a) or Opus/M4A master available
        for (AudioStream s : candidates) {
            MediaFormat fmt = s.getFormat();
            if (preferM4a && fmt == MediaFormat.M4A) {
                return s;
            }
            if (!preferM4a && (fmt == MediaFormat.WEBMA_OPUS || fmt == MediaFormat.M4A)) {
                return s;
            }
        }
        return candidates.get(0);
    }

    private static StreamResult resolveViaInnertubeClient(
        Context context,
        String videoId,
        String quality,
        boolean preferM4a,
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
        boolean bestIsMp4 = false;
        long durationSec = 0;

        JSONObject videoDetails = json.optJSONObject("videoDetails");
        if (videoDetails != null) {
            try {
                durationSec = Long.parseLong(videoDetails.optString("lengthSeconds", "0"));
            } catch (Exception ignored) {}
        }

        int maxKbps = "low".equals(quality) ? 85 : ("medium".equals(quality) || "normal".equals(quality)) ? 145 : ("high".equals(quality) ? 275 : 99999);

        for (int i = 0; i < adaptive.length(); i++) {
            JSONObject fmt = adaptive.optJSONObject(i);
            if (fmt == null) continue;
            String mime = fmt.optString("mimeType", "");
            if (!mime.startsWith("audio/")) continue;
            String url = fmt.optString("url", "");
            if (url.isEmpty()) continue;
            int bitrate = fmt.optInt("bitrate", 0);
            int kbps = bitrate / 1000;
            boolean isMp4 = mime.startsWith("audio/mp4");

            if (preferM4a) {
                if (bestIsMp4 && !isMp4) continue;
                if (!bestIsMp4 && isMp4) {
                    // Prefer M4A over non-M4A even if bitrate differs slightly
                    bestBitrate = bitrate;
                    bestUrl = url;
                    bestMime = mime.split(";")[0];
                    bestIsMp4 = true;
                    continue;
                }
            }

            if (kbps > maxKbps && bestUrl != null) continue;
            if (bitrate > bestBitrate) {
                bestBitrate = bitrate;
                bestUrl = url;
                bestMime = mime.split(";")[0];
                bestIsMp4 = isMp4;
            }
        }

        if (bestUrl == null) {
            throw new IOException("No direct audio URL in " + clientName);
        }
        return new StreamResult(bestUrl, bestMime, Math.max(64, bestBitrate / 1000), durationSec, clientName, userAgent);
    }

    private static VideoStreamResult resolveVideoViaInnertubeClient(
        Context context,
        String videoId,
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
            throw new IOException("InnerTube video " + clientName + " HTTP " + res.status);
        }

        JSONObject json = new JSONObject(res.body);
        JSONObject streamingData = json.optJSONObject("streamingData");
        if (streamingData == null) throw new IOException("No streamingData");

        List<JSONObject> all = new ArrayList<>();
        JSONArray formats = streamingData.optJSONArray("formats");
        if (formats != null) {
            for (int i = 0; i < formats.length(); i++) {
                JSONObject o = formats.optJSONObject(i);
                if (o != null) all.add(o);
            }
        }
        JSONArray adaptive = streamingData.optJSONArray("adaptiveFormats");
        if (adaptive != null) {
            for (int i = 0; i < adaptive.length(); i++) {
                JSONObject o = adaptive.optJSONObject(i);
                if (o != null) all.add(o);
            }
        }

        String bestUrl = null;
        String bestRes = "480p";
        String bestMime = "video/mp4";
        int bestScore = Integer.MIN_VALUE;

        for (JSONObject fmt : all) {
            String mime = fmt.optString("mimeType", "");
            if (!mime.startsWith("video/mp4")) continue;
            String url = fmt.optString("url", "");
            if (url.isEmpty()) continue;
            int h = fmt.optInt("height", 0);
            int score = h == 720 ? 1000 : h == 480 ? 900 : h == 360 ? 800 : h == 1080 ? 750 : 400;
            if (score > bestScore) {
                bestScore = score;
                bestUrl = url;
                bestRes = h > 0 ? (h + "p") : "480p";
                bestMime = mime.split(";")[0];
            }
        }

        if (bestUrl == null) throw new IOException("No direct MP4 video stream");
        return new VideoStreamResult(bestUrl, bestRes, bestMime, clientName);
    }
}
