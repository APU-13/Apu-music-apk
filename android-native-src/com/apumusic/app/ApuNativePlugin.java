package com.apumusic.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.os.Build;
import android.webkit.CookieManager;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import androidx.media3.common.util.UnstableApi;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Capacitor Native Bridge exposing APU Music's full native Android engine to the BitChord UI:
 * - Native OkHttp (Direct YouTube Music InnerTube, LRCLIB, ListenBrainz with Google cookies)
 * - Native Google / YouTube Music Sign-In Activity
 * - Native Media3 ExoPlayer Background Service + Lock Screen Controls + Hardware Equalizer
 * - Native NewPipeExtractor Audio Stream Extraction
 * - Native Offline Audio Downloader
 * - Native MediaStore Phone Music Scanner
 */
@UnstableApi
@CapacitorPlugin(
    name = "ApuNative",
    permissions = {
        @Permission(
            alias = "audio",
            strings = {
                Manifest.permission.READ_MEDIA_AUDIO,
                Manifest.permission.READ_EXTERNAL_STORAGE
            }
        )
    }
)
public class ApuNativePlugin extends Plugin {
    private final ExecutorService executor = Executors.newCachedThreadPool();

    @Override
    public void load() {
        super.load();
        ensureServiceStarted();
        ApuPlaybackService.setListener(new ApuPlaybackService.PlaybackEventListener() {
            @Override
            public void onPlaybackUpdate(boolean isPlaying, boolean isBuffering, double positionSec, double durationSec, String trackId) {
                JSObject data = new JSObject();
                data.put("isPlaying", isPlaying);
                data.put("isBuffering", isBuffering);
                data.put("positionSec", positionSec);
                data.put("durationSec", durationSec);
                data.put("trackId", trackId);
                notifyListeners("playbackUpdate", data);
            }

            @Override
            public void onTrackChanged(String trackId) {
                JSObject data = new JSObject();
                data.put("trackId", trackId);
                notifyListeners("trackChanged", data);
            }

            @Override
            public void onTrackEnded(String trackId) {
                JSObject data = new JSObject();
                data.put("trackId", trackId);
                notifyListeners("trackEnded", data);
            }

            @Override
            public void onNextRequested() {
                notifyListeners("mediaNext", new JSObject());
            }

            @Override
            public void onPrevRequested() {
                notifyListeners("mediaPrev", new JSObject());
            }

            @Override
            public void onPlaybackError(String trackId, String message) {
                JSObject data = new JSObject();
                data.put("trackId", trackId);
                data.put("message", message);
                notifyListeners("playbackError", data);
            }
        });
    }

    private void ensureServiceStarted() {
        try {
            Intent intent = new Intent(getContext(), ApuPlaybackService.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ContextCompat.startForegroundService(getContext(), intent);
            } else {
                getContext().startService(intent);
            }
        } catch (Exception e) {
            try {
                getContext().startService(new Intent(getContext(), ApuPlaybackService.class));
            } catch (Exception ignored) {}
        }
    }

    @PluginMethod
    public void getCapabilities(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("nativeEngine", true);
        ret.put("version", "1.9");
        ret.put("media3", true);
        ret.put("newPipe", true);
        ret.put("hardwareEq", true);
        ret.put("signedIn", ApuAuthStore.isSignedIn(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void httpRequest(PluginCall call) {
        String url = call.getString("url", "");
        String method = call.getString("method", "GET");
        String body = call.getString("body", null);
        boolean useYouTubeAuth = Boolean.TRUE.equals(call.getBoolean("useYouTubeAuth", false));
        JSObject headersObj = call.getObject("headers");

        if (url == null || url.isEmpty()) {
            call.reject("URL is required");
            return;
        }

        Map<String, String> headers = new HashMap<>();
        if (headersObj != null) {
            Iterator<String> keys = headersObj.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                String v = headersObj.optString(k, null);
                if (v != null) headers.put(k, v);
            }
        }

        executor.execute(() -> {
            try {
                ApuHttpClient.HttpResult res = ApuHttpClient.execute(
                    getContext(),
                    url,
                    method,
                    headers,
                    body,
                    useYouTubeAuth
                );
                JSObject ret = new JSObject();
                ret.put("status", res.status);
                ret.put("body", res.body);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Native HTTP error: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void signInGoogleYouTube(PluginCall call) {
        Intent intent = new Intent(getContext(), ApuGoogleLoginActivity.class);
        startActivityForResult(call, intent, "handleGoogleLoginResult");
    }

    @ActivityCallback
    private void handleGoogleLoginResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        boolean ok = result != null && result.getResultCode() == Activity.RESULT_OK && ApuAuthStore.isSignedIn(getContext());
        JSObject ret = new JSObject();
        ret.put("signedIn", ok);
        call.resolve(ret);
    }

    @PluginMethod
    public void signOutGoogleYouTube(PluginCall call) {
        ApuAuthStore.clear(getContext());
        try {
            CookieManager cm = CookieManager.getInstance();
            cm.removeAllCookies(null);
            cm.flush();
        } catch (Exception ignored) {}
        JSObject ret = new JSObject();
        ret.put("signedIn", false);
        call.resolve(ret);
    }

    @PluginMethod
    public void getAuthStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("signedIn", ApuAuthStore.isSignedIn(getContext()));
        ret.put("displayName", ApuAuthStore.getName(getContext()));
        ret.put("email", ApuAuthStore.getEmail(getContext()));
        ret.put("photoURL", ApuAuthStore.getPhoto(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void saveAccountProfile(PluginCall call) {
        ApuAuthStore.saveProfile(
            getContext(),
            call.getString("displayName", ""),
            call.getString("email", ""),
            call.getString("photoURL", "")
        );
        call.resolve();
    }

    @PluginMethod
    public void playTrack(PluginCall call) {
        ensureServiceStarted();
        String trackId = call.getString("id", "");
        String videoId = call.getString("videoId", "");
        String directUrl = call.getString("audioUrl", "");
        String localUri = call.getString("localUri", "");
        String title = call.getString("title", "APU Music");
        String artist = call.getString("artist", "Artist");
        String album = call.getString("album", "APU Music");
        String coverUrl = call.getString("coverUrl", "");
        Double startSec = call.getDouble("startPositionSec", 0.0);
        Boolean autoPlay = call.getBoolean("autoPlay", true);
        String quality = call.getString("quality", "high");

        executor.execute(() -> {
            // Wait briefly for service instance if just started
            int tries = 0;
            while (ApuPlaybackService.getInstance() == null && tries < 25) {
                try { Thread.sleep(60); } catch (InterruptedException ignored) {}
                tries++;
            }
            ApuPlaybackService svc = ApuPlaybackService.getInstance();
            if (svc == null) {
                call.reject("Media3 Playback Service not ready");
                return;
            }
            svc.playTrack(
                trackId,
                videoId,
                directUrl,
                localUri,
                title,
                artist,
                album,
                coverUrl,
                Math.round((startSec != null ? startSec : 0.0) * 1000.0),
                Boolean.TRUE.equals(autoPlay),
                quality
            );
            call.resolve();
        });
    }

    @PluginMethod
    public void syncQueue(PluginCall call) {
        JSArray tracksArr = call.getArray("tracks");
        String repeatMode = call.getString("repeatMode", "all");
        Boolean shuffle = call.getBoolean("shuffle", false);
        Boolean stopAtTrackEnd = call.getBoolean("stopAtTrackEnd", false);
        String quality = call.getString("quality", "lossless");

        List<ApuPlaybackService.QueueEntry> list = new ArrayList<>();
        if (tracksArr != null) {
            for (int i = 0; i < tracksArr.length(); i++) {
                JSONObject obj = tracksArr.optJSONObject(i);
                if (obj == null) continue;
                list.add(new ApuPlaybackService.QueueEntry(
                    obj.optString("id", ""),
                    obj.optString("videoId", ""),
                    obj.optString("audioUrl", ""),
                    obj.optString("localUri", ""),
                    obj.optString("title", "APU Music"),
                    obj.optString("artist", "Artist"),
                    obj.optString("album", "APU Music"),
                    obj.optString("coverUrl", "")
                ));
            }
        }

        ApuPlaybackService svc = ApuPlaybackService.getInstance();
        if (svc != null) {
            svc.syncQueue(
                list,
                repeatMode,
                Boolean.TRUE.equals(shuffle),
                Boolean.TRUE.equals(stopAtTrackEnd),
                quality
            );
        }
        call.resolve();
    }

    @PluginMethod
    public void pause(PluginCall call) {
        ApuPlaybackService svc = ApuPlaybackService.getInstance();
        if (svc != null) svc.pause();
        call.resolve();
    }

    @PluginMethod
    public void resume(PluginCall call) {
        ApuPlaybackService svc = ApuPlaybackService.getInstance();
        if (svc != null) svc.resume();
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        ApuPlaybackService svc = ApuPlaybackService.getInstance();
        if (svc != null) svc.stopPlayback();
        call.resolve();
    }

    @PluginMethod
    public void seekTo(PluginCall call) {
        Double sec = call.getDouble("positionSec", 0.0);
        ApuPlaybackService svc = ApuPlaybackService.getInstance();
        if (svc != null) svc.seekTo(Math.round((sec != null ? sec : 0.0) * 1000.0));
        call.resolve();
    }

    @PluginMethod
    public void setVolume(PluginCall call) {
        Double vol = call.getDouble("volume", 1.0);
        ApuPlaybackService svc = ApuPlaybackService.getInstance();
        if (svc != null) svc.setVolume(vol != null ? vol.floatValue() : 1.0f);
        call.resolve();
    }

    @PluginMethod
    public void setPlaybackSpeed(PluginCall call) {
        Double speed = call.getDouble("speed", 1.0);
        ApuPlaybackService svc = ApuPlaybackService.getInstance();
        if (svc != null) svc.setPlaybackSpeed(speed != null ? speed.floatValue() : 1.0f);
        call.resolve();
    }

    @PluginMethod
    public void setSkipSilence(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled", false);
        ApuPlaybackService svc = ApuPlaybackService.getInstance();
        if (svc != null) svc.setSkipSilence(Boolean.TRUE.equals(enabled));
        call.resolve();
    }

    @PluginMethod
    public void setEqualizer(PluginCall call) {
        JSArray gainsArr = call.getArray("gains");
        double[] gains = new double[15];
        if (gainsArr != null) {
            for (int i = 0; i < Math.min(15, gainsArr.length()); i++) {
                gains[i] = gainsArr.optDouble(i, 0.0);
            }
        }
        int bass = call.getInt("bassBoost", 0);
        Double loudness = call.getDouble("loudnessDb", 0.0);
        Boolean enabled = call.getBoolean("enabled", true);

        ApuPlaybackService svc = ApuPlaybackService.getInstance();
        if (svc != null) {
            svc.applyEqualizer(gains, bass, loudness != null ? loudness : 0.0, Boolean.TRUE.equals(enabled));
        }
        call.resolve();
    }

    @PluginMethod
    public void resolveVideoStream(PluginCall call) {
        String videoId = call.getString("videoId", "");
        if (videoId == null || videoId.isEmpty()) {
            call.reject("videoId is required");
            return;
        }
        executor.execute(() -> {
            try {
                ApuStreamExtractor.VideoStreamResult res = ApuStreamExtractor.resolveVideoStream(getContext(), videoId);
                JSObject ret = new JSObject();
                ret.put("url", res.url);
                ret.put("resolution", res.resolution);
                ret.put("mimeType", res.mimeType);
                ret.put("engine", res.engine);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Video stream error: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void downloadTrack(PluginCall call) {
        String id = call.getString("id", "");
        String videoId = call.getString("videoId", "");
        String title = call.getString("title", "Track");
        String artist = call.getString("artist", "Artist");
        String album = call.getString("album", "Downloads");
        String coverUrl = call.getString("coverUrl", "");
        int durationSec = call.getInt("durationSec", 180);
        String quality = call.getString("quality", "high");

        if (videoId == null || videoId.isEmpty()) {
            call.reject("YouTube videoId is required for native download");
            return;
        }

        executor.execute(() -> {
            try {
                JSONObject meta = ApuDownloadManager.downloadTrack(
                    getContext(),
                    id,
                    videoId,
                    title,
                    artist,
                    album,
                    coverUrl,
                    durationSec,
                    quality,
                    percent -> {
                        JSObject prog = new JSObject();
                        prog.put("id", id);
                        prog.put("percent", percent);
                        notifyListeners("downloadProgress", prog);
                    }
                );
                call.resolve(JSObject.fromJSONObject(meta));
            } catch (Exception e) {
                call.reject("Download failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void listDownloads(PluginCall call) {
        executor.execute(() -> {
            try {
                JSONArray list = ApuDownloadManager.listDownloads(getContext());
                JSObject ret = new JSObject();
                ret.put("downloads", list);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("List downloads error: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void deleteDownload(PluginCall call) {
        String id = call.getString("id", "");
        executor.execute(() -> {
            boolean removed = ApuDownloadManager.deleteDownload(getContext(), id);
            JSObject ret = new JSObject();
            ret.put("removed", removed);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void scanLocalMusic(PluginCall call) {
        boolean hasPerm = hasAudioPermission();
        if (!hasPerm) {
            requestPermissionForAlias("audio", call, "audioPermissionCallback");
            return;
        }
        runLocalScan(call);
    }

    private boolean hasAudioPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return getContext().checkSelfPermission(Manifest.permission.READ_MEDIA_AUDIO)
                == android.content.pm.PackageManager.PERMISSION_GRANTED;
        }
        return getContext().checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE)
            == android.content.pm.PackageManager.PERMISSION_GRANTED;
    }

    @PermissionCallback
    private void audioPermissionCallback(PluginCall call) {
        if (hasAudioPermission() || getPermissionState("audio") == PermissionState.GRANTED) {
            runLocalScan(call);
        } else {
            call.reject("Audio storage permission was denied");
        }
    }

    private void runLocalScan(PluginCall call) {
        executor.execute(() -> {
            try {
                JSONArray tracks = ApuLocalMusicScanner.scanDeviceAudio(getContext());
                JSObject ret = new JSObject();
                ret.put("tracks", tracks);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Local music scan error: " + e.getMessage());
            }
        });
    }
}
