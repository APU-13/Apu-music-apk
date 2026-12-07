package com.apumusic.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Real Android offline audio downloader with embedded metadata & album art.
 *
 * - Resolves M4A audio streams via ApuStreamExtractor (with matching client User-Agent & auto-retry).
 * - Remuxes fragmented DASH M4A into clean, seekable standard M4A via MediaExtractor + MediaMuxer.
 * - Downloads & square-crops high-resolution album cover art.
 * - Embeds genuine MP4/iTunes metadata atoms (Title, Artist, Album Artist, Album, Album Art).
 * - Keeps an app-private offline copy + local artwork for true airplane-mode playback.
 * - Exports a tagged copy to Android's public Music/APU Music/ folder via MediaStore (Android 10+).
 */
public final class ApuDownloadManager {
    private static final String TAG = "ApuDownloadManager";
    private static final String DIR_NAME = "APU_Downloads";
    private static final String INDEX_FILE = "downloads_index.json";
    private static final long MIN_VALID_AUDIO_BYTES = 8192L;

    private static volatile OkHttpClient downloadClient;

    public interface ProgressCallback {
        void onProgress(int percent);
    }

    private ApuDownloadManager() {}

    private static OkHttpClient getDownloadClient() {
        if (downloadClient == null) {
            synchronized (ApuDownloadManager.class) {
                if (downloadClient == null) {
                    downloadClient = ApuHttpClient.getClient()
                        .newBuilder()
                        .connectTimeout(25, TimeUnit.SECONDS)
                        .readTimeout(120, TimeUnit.SECONDS)
                        .writeTimeout(60, TimeUnit.SECONDS)
                        .retryOnConnectionFailure(true)
                        .build();
                }
            }
        }
        return downloadClient;
    }

    public static File getDownloadsDir(Context context) {
        File base = context.getExternalFilesDir(Environment.DIRECTORY_MUSIC);
        if (base == null) base = context.getFilesDir();
        File dir = new File(base, DIR_NAME);
        if (!dir.exists()) {
            dir.mkdirs();
        }
        return dir;
    }

    private static String sanitizeId(String id) {
        return id == null ? "track" : id.replaceAll("[^a-zA-Z0-9_-]", "_");
    }

    private static String sanitizeFileName(String raw) {
        if (raw == null || raw.trim().isEmpty()) return "Track";
        String cleaned = raw.trim()
            .replaceAll("[\\\\/:*?\"<>|\\r\\n\\t]+", " ")
            .replaceAll("\\s+", " ")
            .trim();
        if (cleaned.length() > 96) {
            cleaned = cleaned.substring(0, 96).trim();
        }
        return cleaned.isEmpty() ? "Track" : cleaned;
    }

    private static String normalizeAlbumName(String album, String title) {
        String a = album != null ? album.trim() : "";
        if (
            a.isEmpty() ||
            a.equalsIgnoreCase("YouTube Music") ||
            a.equalsIgnoreCase("YouTube") ||
            a.equalsIgnoreCase("Downloads") ||
            a.equalsIgnoreCase("Offline Downloads")
        ) {
            String t = (title != null && !title.trim().isEmpty()) ? title.trim() : "Single";
            return t + " (Single)";
        }
        return a;
    }

    private static String upgradeCoverUrl(String coverUrl) {
        if (coverUrl == null || coverUrl.trim().isEmpty()) return "";
        String url = coverUrl.trim();
        // Upgrade small Google/YouTube Music thumbnails (=w120-h120-l90-rj) to crisp 600x600 artwork
        if (url.contains("googleusercontent.com") || url.contains("ggpht.com")) {
            return url.replaceAll("=w\\d+-h\\d+[^\\s]*", "=w600-h600-l90-rj");
        }
        return url;
    }

    public static File getLocalFileIfDownloaded(Context context, String trackId, String videoId) {
        File dir = getDownloadsDir(context);
        String[] candidates = new String[] {
            sanitizeId(trackId),
            sanitizeId(videoId)
        };
        String[] exts = new String[] { ".m4a", ".webm", ".mp3" };
        for (String base : candidates) {
            if (base == null || base.isEmpty() || "track".equals(base)) continue;
            for (String ext : exts) {
                File f = new File(dir, base + ext);
                if (f.exists() && f.length() > MIN_VALID_AUDIO_BYTES) {
                    return f;
                }
            }
        }
        return null;
    }

    public static JSONObject downloadTrack(
        Context context,
        String trackId,
        String videoId,
        String title,
        String artist,
        String album,
        String coverUrl,
        int durationSec,
        String quality,
        ProgressCallback callback
    ) throws Exception {
        String cleanTitle = (title != null && !title.trim().isEmpty()) ? title.trim() : "Unknown Track";
        String cleanArtist = (artist != null && !artist.trim().isEmpty()) ? artist.trim() : "Unknown Artist";
        String cleanAlbum = normalizeAlbumName(album, cleanTitle);
        String safeName = sanitizeId(trackId == null || trackId.isEmpty() ? videoId : trackId);
        File dir = getDownloadsDir(context);

        if (callback != null) callback.onProgress(2);

        // 1. Download audio stream with automatic fresh-URL retry on HTTP 403 / 410 / network hiccups
        ApuStreamExtractor.StreamResult stream = null;
        File tempFile = null;
        String ext = ".m4a";
        Exception lastDownloadErr = null;

        for (int attempt = 0; attempt < 2; attempt++) {
            boolean forceFresh = (attempt > 0);
            try {
                stream = ApuStreamExtractor.resolveAudioStreamForDownload(context, videoId, quality, forceFresh);
                ext = (stream.mimeType != null && stream.mimeType.contains("webm")) ? ".webm" : ".m4a";
                tempFile = new File(dir, safeName + ext + ".part");
                if (tempFile.exists()) tempFile.delete();

                downloadStreamToFile(stream.url, stream.userAgent, tempFile, pct -> {
                    if (callback != null) {
                        // Reserve 86%..100% for cover art fetch, remux, metadata tagging & MediaStore export
                        int scaled = 4 + (int) Math.round(pct * 0.82);
                        callback.onProgress(Math.min(86, Math.max(4, scaled)));
                    }
                });

                if (tempFile.exists() && tempFile.length() > MIN_VALID_AUDIO_BYTES) {
                    lastDownloadErr = null;
                    break;
                } else {
                    throw new IOException("Downloaded audio file was incomplete.");
                }
            } catch (Exception e) {
                lastDownloadErr = e;
                Log.w(TAG, "Download attempt " + (attempt + 1) + " failed for " + videoId + ": " + e.getMessage());
                if (tempFile != null && tempFile.exists()) {
                    tempFile.delete();
                }
                ApuStreamExtractor.invalidate(videoId);
            }
        }

        if (lastDownloadErr != null || stream == null || tempFile == null || !tempFile.exists()) {
            throw lastDownloadErr != null ? lastDownloadErr : new IOException("Unable to download audio stream.");
        }

        // 2. Fetch & prepare high-res square album artwork (JPEG) + offline thumbnail cache
        if (callback != null) callback.onProgress(88);
        byte[] rawCover = fetchCoverBytes(upgradeCoverUrl(coverUrl), videoId);
        byte[] embeddedCoverJpeg = ApuAudioTagger.prepareSquareCoverJpeg(rawCover, 600, 90);
        byte[] uiThumbJpeg = ApuAudioTagger.prepareSquareCoverJpeg(rawCover, 200, 82);

        File coverFile = new File(dir, safeName + ".jpg");
        String coverDataUrl = "";
        if (embeddedCoverJpeg != null && embeddedCoverJpeg.length > 256) {
            try (FileOutputStream cfos = new FileOutputStream(coverFile)) {
                cfos.write(embeddedCoverJpeg);
                cfos.flush();
            } catch (Exception ignored) {}
        }
        if (uiThumbJpeg != null && uiThumbJpeg.length > 128) {
            coverDataUrl = "data:image/jpeg;base64," + Base64.encodeToString(uiThumbJpeg, Base64.NO_WRAP);
        }

        // 3. Remux fragmented DASH .m4a -> standard M4A and embed Title, Artist, Album & Album Art
        boolean metadataEmbedded = false;
        File workingFile = tempFile;
        if (".m4a".equals(ext)) {
            if (callback != null) callback.onProgress(91);
            File remuxedFile = new File(dir, safeName + ".remux.m4a");
            if (ApuAudioTagger.remuxToStandardM4a(tempFile, remuxedFile)) {
                tempFile.delete();
                workingFile = remuxedFile;
            }
            if (callback != null) callback.onProgress(94);
            metadataEmbedded = ApuAudioTagger.embedM4aMetadata(
                workingFile,
                cleanTitle,
                cleanArtist,
                cleanAlbum,
                embeddedCoverJpeg
            );
        }

        // 4. Clean up any older file with a different extension (e.g. old .webm replaced by .m4a)
        File outFile = new File(dir, safeName + ext);
        for (String oldExt : new String[] { ".m4a", ".webm", ".mp3" }) {
            if (!oldExt.equals(ext)) {
                File oldOther = new File(dir, safeName + oldExt);
                if (oldOther.exists()) oldOther.delete();
            }
        }
        if (outFile.exists()) outFile.delete();
        if (!workingFile.renameTo(outFile)) {
            copyFile(workingFile, outFile);
            workingFile.delete();
        }

        // 5. Export tagged audio copy to public Android Music/APU Music/ via MediaStore (Android 10+)
        if (callback != null) callback.onProgress(97);
        int finalDurationSec = durationSec > 0 ? durationSec : (int) stream.durationSec;
        String publicUri = exportToPublicMusicStore(
            context,
            outFile,
            ext,
            cleanTitle,
            cleanArtist,
            cleanAlbum,
            finalDurationSec
        );

        if (callback != null) callback.onProgress(100);

        JSONObject meta = new JSONObject();
        meta.put("id", trackId);
        meta.put("videoId", videoId);
        meta.put("title", cleanTitle);
        meta.put("artist", cleanArtist);
        meta.put("album", cleanAlbum);
        meta.put("coverUrl", coverUrl != null ? coverUrl : "");
        meta.put("coverDataUrl", coverDataUrl);
        meta.put("coverPath", coverFile.exists() ? coverFile.getAbsolutePath() : "");
        meta.put("durationSec", finalDurationSec);
        meta.put("filePath", outFile.getAbsolutePath());
        meta.put("publicUri", publicUri != null ? publicUri : "");
        meta.put("sizeBytes", outFile.length());
        meta.put("bitrateKbps", stream.bitrateKbps);
        meta.put("quality", (quality == null || quality.isEmpty()) ? "high" : quality.toLowerCase());
        meta.put("metadataEmbedded", metadataEmbedded);
        meta.put("downloadedAt", System.currentTimeMillis());

        upsertIndex(context, meta);
        return meta;
    }

    private static void downloadStreamToFile(
        String url,
        String userAgent,
        File destFile,
        ProgressCallback callback
    ) throws Exception {
        String ua = (userAgent != null && !userAgent.isEmpty()) ? userAgent : ApuHttpClient.CHROME_UA;
        Request req = new Request.Builder()
            .url(url)
            .header("User-Agent", ua)
            .header("Accept", "*/*")
            .header("Accept-Encoding", "identity")
            .build();

        try (Response resp = getDownloadClient().newCall(req).execute()) {
            if (!resp.isSuccessful() || resp.body() == null) {
                throw new IOException("HTTP " + resp.code() + " while downloading audio stream");
            }
            ResponseBody body = resp.body();
            long total = body.contentLength();
            long downloaded = 0;
            int lastPercent = -1;

            try (InputStream in = body.byteStream(); FileOutputStream out = new FileOutputStream(destFile)) {
                byte[] buffer = new byte[32768];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                    downloaded += read;
                    if (total > 0 && callback != null) {
                        int pct = (int) Math.min(99, (downloaded * 100L) / total);
                        if (pct != lastPercent && (pct % 4 == 0 || pct == 99)) {
                            lastPercent = pct;
                            callback.onProgress(pct);
                        }
                    }
                }
                out.flush();
            }

            if (downloaded < MIN_VALID_AUDIO_BYTES) {
                throw new IOException("Downloaded audio stream too small (" + downloaded + " bytes)");
            }
            if (total > 0 && downloaded < total - 4096) {
                throw new IOException("Download truncated (" + downloaded + "/" + total + " bytes)");
            }
            if (callback != null) callback.onProgress(100);
        }
    }

    private static byte[] fetchCoverBytes(String primaryUrl, String videoId) {
        String[] candidates = new String[] {
            primaryUrl,
            (videoId != null && !videoId.isEmpty())
                ? "https://i.ytimg.com/vi/" + videoId + "/maxresdefault.jpg"
                : "",
            (videoId != null && !videoId.isEmpty())
                ? "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg"
                : ""
        };
        for (String url : candidates) {
            if (url == null || url.isEmpty() || !url.startsWith("http")) continue;
            try {
                Request req = new Request.Builder()
                    .url(url)
                    .header("User-Agent", ApuHttpClient.CHROME_UA)
                    .build();
                try (Response resp = ApuHttpClient.getClient().newCall(req).execute()) {
                    if (!resp.isSuccessful() || resp.body() == null) continue;
                    byte[] bytes = resp.body().bytes();
                    if (bytes.length > 512) {
                        return bytes;
                    }
                }
            } catch (Throwable ignored) {}
        }
        return null;
    }

    /**
     * Exports the tagged audio file to Android's public Music/APU Music/ folder using MediaStore.
     * On Android 10+ (API 29+), scoped storage allows writing directly to Music/ with ZERO runtime permissions.
     */
    private static String exportToPublicMusicStore(
        Context context,
        File sourceFile,
        String ext,
        String title,
        String artist,
        String album,
        int durationSec
    ) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return "";
        }
        try {
            ContentResolver resolver = context.getContentResolver();
            String displayBase = sanitizeFileName(artist + " - " + title);
            String displayName = displayBase + ext;
            String mimeType = ".webm".equals(ext) ? "audio/webm" : "audio/mp4";
            String relativePath = Environment.DIRECTORY_MUSIC + "/APU Music";

            // Remove any prior duplicate with the exact same name in Music/APU Music/
            try {
                resolver.delete(
                    MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
                    MediaStore.Audio.Media.DISPLAY_NAME + "=? AND " + MediaStore.Audio.Media.RELATIVE_PATH + "=?",
                    new String[] { displayName, relativePath + "/" }
                );
            } catch (Throwable ignored) {}

            ContentValues values = new ContentValues();
            values.put(MediaStore.Audio.Media.DISPLAY_NAME, displayName);
            values.put(MediaStore.Audio.Media.TITLE, title);
            values.put(MediaStore.Audio.Media.ARTIST, artist);
            values.put(MediaStore.Audio.Media.ALBUM, album);
            values.put(MediaStore.Audio.Media.MIME_TYPE, mimeType);
            values.put(MediaStore.Audio.Media.IS_MUSIC, 1);
            if (durationSec > 0) {
                values.put(MediaStore.Audio.Media.DURATION, durationSec * 1000L);
            }
            values.put(MediaStore.Audio.Media.RELATIVE_PATH, relativePath);
            values.put(MediaStore.Audio.Media.IS_PENDING, 1);

            Uri itemUri = resolver.insert(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, values);
            if (itemUri == null) return "";

            try (
                OutputStream os = resolver.openOutputStream(itemUri);
                FileInputStream fis = new FileInputStream(sourceFile)
            ) {
                if (os == null) {
                    resolver.delete(itemUri, null, null);
                    return "";
                }
                byte[] buf = new byte[65536];
                int r;
                while ((r = fis.read(buf)) != -1) {
                    os.write(buf, 0, r);
                }
                os.flush();
            }

            ContentValues publish = new ContentValues();
            publish.put(MediaStore.Audio.Media.IS_PENDING, 0);
            resolver.update(itemUri, publish, null, null);
            return itemUri.toString();
        } catch (Throwable t) {
            Log.w(TAG, "Public MediaStore export skipped: " + t.getMessage());
            return "";
        }
    }

    public static synchronized JSONArray listDownloads(Context context) {
        File idxFile = new File(getDownloadsDir(context), INDEX_FILE);
        JSONArray cleaned = new JSONArray();
        if (!idxFile.exists()) return cleaned;
        try {
            byte[] bytes = readAllBytes(idxFile);
            JSONArray raw = new JSONArray(new String(bytes, StandardCharsets.UTF_8));
            for (int i = 0; i < raw.length(); i++) {
                JSONObject item = raw.optJSONObject(i);
                if (item == null) continue;
                String path = item.optString("filePath", "");
                if (!path.isEmpty() && new File(path).exists()) {
                    cleaned.put(item);
                }
            }
        } catch (Exception ignored) {}
        return cleaned;
    }

    public static synchronized boolean deleteDownload(Context context, String trackId) {
        JSONArray list = listDownloads(context);
        JSONArray next = new JSONArray();
        boolean removed = false;
        for (int i = 0; i < list.length(); i++) {
            JSONObject item = list.optJSONObject(i);
            if (item == null) continue;
            if (trackId.equals(item.optString("id")) || trackId.equals(item.optString("videoId"))) {
                String path = item.optString("filePath", "");
                if (!path.isEmpty()) {
                    new File(path).delete();
                }
                String coverPath = item.optString("coverPath", "");
                if (!coverPath.isEmpty()) {
                    new File(coverPath).delete();
                }
                String publicUri = item.optString("publicUri", "");
                if (!publicUri.isEmpty()) {
                    try {
                        context.getContentResolver().delete(Uri.parse(publicUri), null, null);
                    } catch (Throwable ignored) {}
                }
                removed = true;
            } else {
                next.put(item);
            }
        }
        writeIndex(context, next);
        return removed;
    }

    private static synchronized void upsertIndex(Context context, JSONObject entry) {
        JSONArray list = listDownloads(context);
        JSONArray next = new JSONArray();
        String id = entry.optString("id");
        next.put(entry);
        for (int i = 0; i < list.length(); i++) {
            JSONObject item = list.optJSONObject(i);
            if (item != null && !id.equals(item.optString("id"))) {
                next.put(item);
            }
        }
        writeIndex(context, next);
    }

    private static void writeIndex(Context context, JSONArray arr) {
        File idxFile = new File(getDownloadsDir(context), INDEX_FILE);
        try (FileOutputStream fos = new FileOutputStream(idxFile)) {
            fos.write(arr.toString().getBytes(StandardCharsets.UTF_8));
        } catch (Exception ignored) {}
    }

    private static void copyFile(File src, File dst) throws IOException {
        try (FileInputStream fis = new FileInputStream(src); FileOutputStream fos = new FileOutputStream(dst)) {
            byte[] buf = new byte[65536];
            int r;
            while ((r = fis.read(buf)) != -1) {
                fos.write(buf, 0, r);
            }
            fos.flush();
        }
    }

    private static byte[] readAllBytes(File f) throws Exception {
        byte[] data = new byte[(int) f.length()];
        try (FileInputStream fis = new FileInputStream(f)) {
            int offset = 0;
            while (offset < data.length) {
                int r = fis.read(data, offset, data.length - offset);
                if (r < 0) break;
                offset += r;
            }
        }
        return data;
    }
}
