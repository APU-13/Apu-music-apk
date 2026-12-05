package com.apumusic.app;

import android.content.Context;
import android.os.Environment;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Real Android offline audio downloader.
 * Resolves the highest-quality YouTube audio stream via ApuStreamExtractor,
 * writes the raw audio file directly to external app Music storage, and maintains
 * a persistent JSON catalog for true airplane-mode offline playback.
 */
public final class ApuDownloadManager {
    private static final String DIR_NAME = "APU_Downloads";
    private static final String INDEX_FILE = "downloads_index.json";

    public interface ProgressCallback {
        void onProgress(int percent);
    }

    private ApuDownloadManager() {}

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
                if (f.exists() && f.length() > 8192) {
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
        ApuStreamExtractor.StreamResult stream = ApuStreamExtractor.resolveAudioStream(context, videoId, quality);
        String ext = (stream.mimeType != null && stream.mimeType.contains("webm")) ? ".webm" : ".m4a";
        String safeName = sanitizeId(trackId.isEmpty() ? videoId : trackId);
        File dir = getDownloadsDir(context);
        File outFile = new File(dir, safeName + ext);
        File tempFile = new File(dir, safeName + ext + ".part");

        Request req = new Request.Builder()
            .url(stream.url)
            .header("User-Agent", ApuHttpClient.CHROME_UA)
            .build();

        try (Response resp = ApuHttpClient.getClient().newCall(req).execute()) {
            if (!resp.isSuccessful() || resp.body() == null) {
                throw new Exception("Download failed HTTP " + resp.code());
            }
            ResponseBody body = resp.body();
            long total = body.contentLength();
            long downloaded = 0;
            int lastPercent = -1;

            try (InputStream in = body.byteStream(); FileOutputStream out = new FileOutputStream(tempFile)) {
                byte[] buffer = new byte[16384];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                    downloaded += read;
                    if (total > 0 && callback != null) {
                        int pct = (int) Math.min(99, (downloaded * 100L) / total);
                        if (pct != lastPercent && (pct % 5 == 0 || pct == 99)) {
                            lastPercent = pct;
                            callback.onProgress(pct);
                        }
                    }
                }
                out.flush();
            }
        }

        if (outFile.exists()) outFile.delete();
        if (!tempFile.renameTo(outFile)) {
            throw new Exception("Could not finalize offline file");
        }

        if (callback != null) callback.onProgress(100);

        JSONObject meta = new JSONObject();
        meta.put("id", trackId);
        meta.put("videoId", videoId);
        meta.put("title", title);
        meta.put("artist", artist);
        meta.put("album", album);
        meta.put("coverUrl", coverUrl);
        meta.put("durationSec", durationSec > 0 ? durationSec : (int) stream.durationSec);
        meta.put("filePath", outFile.getAbsolutePath());
        meta.put("sizeBytes", outFile.length());
        meta.put("bitrateKbps", stream.bitrateKbps);
        meta.put("quality", (quality == null || quality.isEmpty()) ? "high" : quality.toLowerCase());
        meta.put("downloadedAt", System.currentTimeMillis());

        upsertIndex(context, meta);
        return meta;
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
