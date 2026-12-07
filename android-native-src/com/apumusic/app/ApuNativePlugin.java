package com.apumusic.app;

import android.Manifest;
import android.app.Activity;
import android.app.PendingIntent;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.CookieManager;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.util.concurrent.TimeUnit;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import androidx.media3.common.util.UnstableApi;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;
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
    private ApuPlaybackService.PlaybackEventListener playbackListener;
    private ApuInstallResultReceiver.InstallStatusListener installStatusListener;

    private Context getSafeAppContext() {
        try {
            Context ctx = getContext();
            if (ctx != null) {
                Context appCtx = ctx.getApplicationContext();
                return appCtx != null ? appCtx : ctx;
            }
        } catch (Throwable ignored) {}
        return null;
    }

    private void safeNotify(String eventName, JSObject data) {
        try {
            if (getBridge() == null || getBridge().getWebView() == null) return;
            Activity act = getActivity();
            if (act != null && (act.isFinishing() || act.isDestroyed())) return;
            notifyListeners(eventName, data);
        } catch (Throwable ignored) {}
    }

    @Override
    public void load() {
        super.load();
        playbackListener = new ApuPlaybackService.PlaybackEventListener() {
            @Override
            public void onPlaybackUpdate(
                boolean isPlaying,
                boolean isBuffering,
                double positionSec,
                double durationSec,
                String trackId,
                boolean autoMixActive,
                String autoMixPhase,
                String autoMixNextTitle
            ) {
                JSObject data = new JSObject();
                data.put("isPlaying", isPlaying);
                data.put("isBuffering", isBuffering);
                data.put("positionSec", positionSec);
                data.put("durationSec", durationSec);
                data.put("trackId", trackId);
                data.put("autoMixActive", autoMixActive);
                data.put("autoMixPhase", autoMixPhase != null ? autoMixPhase : "");
                data.put("autoMixNextTitle", autoMixNextTitle != null ? autoMixNextTitle : "");
                safeNotify("playbackUpdate", data);
            }

            @Override
            public void onTrackChanged(String trackId) {
                JSObject data = new JSObject();
                data.put("trackId", trackId);
                safeNotify("trackChanged", data);
            }

            @Override
            public void onTrackEnded(String trackId) {
                JSObject data = new JSObject();
                data.put("trackId", trackId);
                safeNotify("trackEnded", data);
            }

            @Override
            public void onNextRequested() {
                safeNotify("mediaNext", new JSObject());
            }

            @Override
            public void onPrevRequested() {
                safeNotify("mediaPrev", new JSObject());
            }

            @Override
            public void onPlaybackError(String trackId, String message) {
                JSObject data = new JSObject();
                data.put("trackId", trackId);
                data.put("message", message);
                safeNotify("playbackError", data);
            }
        };
        ApuPlaybackService.setListener(playbackListener);
        installStatusListener = (status, message) -> {
            JSObject data = new JSObject();
            data.put("status", status != null ? status : "error");
            data.put("message", message != null ? message : "");
            safeNotify("updateInstallStatus", data);
        };
        ApuInstallResultReceiver.setListener(installStatusListener);
        ApuPlaybackService.setUiVisible(true);
        try {
            ApuPlaybackService existing = ApuPlaybackService.getInstance();
            if (existing != null && !existing.getCurrentTrackId().isEmpty()) {
                existing.emitStateNow();
            }
        } catch (Throwable ignored) {}
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        if (playbackListener != null) {
            ApuPlaybackService.setListener(playbackListener);
        }
        if (installStatusListener != null) {
            ApuInstallResultReceiver.setListener(installStatusListener);
        }
        ApuPlaybackService.setUiVisible(true);
    }

    @Override
    protected void handleOnPause() {
        ApuPlaybackService.setUiVisible(false);
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        ApuPlaybackService.clearListenerIfMatches(playbackListener);
        ApuInstallResultReceiver.clearListenerIfMatches(installStatusListener);
        super.handleOnDestroy();
    }

    private void ensureServiceStarted() {
        Context appCtx = getSafeAppContext();
        if (appCtx == null) return;
        try {
            Intent intent = new Intent(appCtx, ApuPlaybackService.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ContextCompat.startForegroundService(appCtx, intent);
            } else {
                appCtx.startService(intent);
            }
        } catch (Throwable e) {
            try {
                appCtx.startService(new Intent(appCtx, ApuPlaybackService.class));
            } catch (Throwable ignored) {}
        }
    }

    private String getInstalledVersionName() {
        try {
            Context appCtx = getSafeAppContext();
            if (appCtx == null) return "1.9.0";
            PackageInfo pInfo = appCtx.getPackageManager().getPackageInfo(appCtx.getPackageName(), 0);
            if (pInfo != null && pInfo.versionName != null && !pInfo.versionName.isEmpty()) {
                return pInfo.versionName;
            }
        } catch (Throwable ignored) {}
        return "1.9.0";
    }

    @PluginMethod
    public void getCapabilities(PluginCall call) {
        Context appCtx = getSafeAppContext();
        JSObject ret = new JSObject();
        ret.put("nativeEngine", true);
        ret.put("version", getInstalledVersionName());
        ret.put("media3", true);
        ret.put("newPipe", true);
        ret.put("hardwareEq", true);
        ret.put("signedIn", appCtx != null && ApuAuthStore.isSignedIn(appCtx));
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

        final Context appCtx = getSafeAppContext();
        if (appCtx == null) {
            call.reject("Android context unavailable");
            return;
        }

        executor.execute(() -> {
            try {
                ApuHttpClient.HttpResult res = ApuHttpClient.execute(
                    appCtx,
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
            } catch (Throwable e) {
                call.reject("Native HTTP error: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void signInGoogleYouTube(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) {
            call.reject("Android context unavailable");
            return;
        }
        Intent intent = new Intent(ctx, ApuGoogleLoginActivity.class);
        startActivityForResult(call, intent, "handleGoogleLoginResult");
    }

    @ActivityCallback
    private void handleGoogleLoginResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Context appCtx = getSafeAppContext();
        boolean ok = result != null
            && result.getResultCode() == Activity.RESULT_OK
            && appCtx != null
            && ApuAuthStore.isSignedIn(appCtx);
        JSObject ret = new JSObject();
        ret.put("signedIn", ok);
        call.resolve(ret);
    }

    @PluginMethod
    public void signOutGoogleYouTube(PluginCall call) {
        Context appCtx = getSafeAppContext();
        if (appCtx != null) {
            ApuAuthStore.clear(appCtx);
        }
        try {
            CookieManager cm = CookieManager.getInstance();
            cm.removeAllCookies(null);
            cm.flush();
        } catch (Throwable ignored) {}
        JSObject ret = new JSObject();
        ret.put("signedIn", false);
        call.resolve(ret);
    }

    @PluginMethod
    public void getAuthStatus(PluginCall call) {
        Context appCtx = getSafeAppContext();
        JSObject ret = new JSObject();
        ret.put("signedIn", appCtx != null && ApuAuthStore.isSignedIn(appCtx));
        ret.put("displayName", appCtx != null ? ApuAuthStore.getName(appCtx) : "");
        ret.put("email", appCtx != null ? ApuAuthStore.getEmail(appCtx) : "");
        ret.put("photoURL", appCtx != null ? ApuAuthStore.getPhoto(appCtx) : "");
        call.resolve(ret);
    }

    @PluginMethod
    public void saveAccountProfile(PluginCall call) {
        Context appCtx = getSafeAppContext();
        if (appCtx != null) {
            ApuAuthStore.saveProfile(
                appCtx,
                call.getString("displayName", ""),
                call.getString("email", ""),
                call.getString("photoURL", "")
            );
        }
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
        Boolean automixEnabled = call.getBoolean("automixEnabled", true);
        Integer automixSec = call.getInt("automixSec", 6);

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

        // Always persist statically so queues synced before playback starts are NEVER dropped!
        ApuPlaybackService.syncQueueStatic(
            list,
            repeatMode,
            Boolean.TRUE.equals(shuffle),
            Boolean.TRUE.equals(stopAtTrackEnd),
            quality,
            Boolean.TRUE.equals(automixEnabled),
            automixSec != null ? automixSec : 6
        );
        call.resolve();
    }

    @PluginMethod
    public void getPlaybackState(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            ApuPlaybackService svc = ApuPlaybackService.getInstance();
            if (svc != null && !svc.getCurrentTrackId().isEmpty()) {
                ret.put("active", true);
                ret.put("isPlaying", svc.isPlaying());
                ret.put("isBuffering", svc.isBuffering());
                ret.put("positionSec", svc.getPositionSec());
                ret.put("durationSec", svc.getDurationSec());
                ret.put("trackId", svc.getCurrentTrackId());
                ret.put("title", svc.getCurrentTitle());
                ret.put("artist", svc.getCurrentArtist());
            } else {
                ret.put("active", false);
            }
        } catch (Throwable ignored) {
            ret.put("active", false);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void pause(PluginCall call) {
        try {
            ApuPlaybackService svc = ApuPlaybackService.getInstance();
            if (svc != null) svc.pause();
        } catch (Throwable ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void resume(PluginCall call) {
        try {
            ApuPlaybackService svc = ApuPlaybackService.getInstance();
            if (svc != null) svc.resume();
        } catch (Throwable ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        try {
            ApuPlaybackService svc = ApuPlaybackService.getInstance();
            if (svc != null) svc.stopPlayback();
        } catch (Throwable ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void seekTo(PluginCall call) {
        try {
            Double sec = call.getDouble("positionSec", 0.0);
            ApuPlaybackService svc = ApuPlaybackService.getInstance();
            if (svc != null) svc.seekTo(Math.round((sec != null ? sec : 0.0) * 1000.0));
        } catch (Throwable ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void setVolume(PluginCall call) {
        try {
            Double vol = call.getDouble("volume", 1.0);
            ApuPlaybackService svc = ApuPlaybackService.getInstance();
            if (svc != null) svc.setVolume(vol != null ? vol.floatValue() : 1.0f);
        } catch (Throwable ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void setPlaybackSpeed(PluginCall call) {
        try {
            Double speed = call.getDouble("speed", 1.0);
            ApuPlaybackService svc = ApuPlaybackService.getInstance();
            if (svc != null) svc.setPlaybackSpeed(speed != null ? speed.floatValue() : 1.0f);
        } catch (Throwable ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void setSkipSilence(PluginCall call) {
        try {
            Boolean enabled = call.getBoolean("enabled", false);
            ApuPlaybackService svc = ApuPlaybackService.getInstance();
            if (svc != null) svc.setSkipSilence(Boolean.TRUE.equals(enabled));
        } catch (Throwable ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void setEqualizer(PluginCall call) {
        try {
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
        } catch (Throwable ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void resolveVideoStream(PluginCall call) {
        String videoId = call.getString("videoId", "");
        if (videoId == null || videoId.isEmpty()) {
            call.reject("videoId is required");
            return;
        }
        final Context appCtx = getSafeAppContext();
        if (appCtx == null) {
            call.reject("Android context unavailable");
            return;
        }
        executor.execute(() -> {
            try {
                ApuStreamExtractor.VideoStreamResult res = ApuStreamExtractor.resolveVideoStream(appCtx, videoId);
                JSObject ret = new JSObject();
                ret.put("url", res.url);
                ret.put("resolution", res.resolution);
                ret.put("mimeType", res.mimeType);
                ret.put("engine", res.engine);
                call.resolve(ret);
            } catch (Throwable e) {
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
        final Context appCtx = getSafeAppContext();
        if (appCtx == null) {
            call.reject("Android context unavailable");
            return;
        }

        executor.execute(() -> {
            try {
                JSONObject meta = ApuDownloadManager.downloadTrack(
                    appCtx,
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
                        safeNotify("downloadProgress", prog);
                    }
                );
                call.resolve(JSObject.fromJSONObject(meta));
            } catch (Throwable e) {
                call.reject("Download failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void listDownloads(PluginCall call) {
        final Context appCtx = getSafeAppContext();
        if (appCtx == null) {
            JSObject ret = new JSObject();
            ret.put("downloads", new JSONArray());
            call.resolve(ret);
            return;
        }
        executor.execute(() -> {
            try {
                JSONArray list = ApuDownloadManager.listDownloads(appCtx);
                JSObject ret = new JSObject();
                ret.put("downloads", list);
                call.resolve(ret);
            } catch (Throwable e) {
                call.reject("List downloads error: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void deleteDownload(PluginCall call) {
        String id = call.getString("id", "");
        final Context appCtx = getSafeAppContext();
        if (appCtx == null) {
            JSObject ret = new JSObject();
            ret.put("removed", false);
            call.resolve(ret);
            return;
        }
        executor.execute(() -> {
            try {
                boolean removed = ApuDownloadManager.deleteDownload(appCtx, id);
                JSObject ret = new JSObject();
                ret.put("removed", removed);
                call.resolve(ret);
            } catch (Throwable e) {
                call.reject("Delete download error: " + e.getMessage());
            }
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
        Context appCtx = getSafeAppContext();
        if (appCtx == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return appCtx.checkSelfPermission(Manifest.permission.READ_MEDIA_AUDIO)
                == android.content.pm.PackageManager.PERMISSION_GRANTED;
        }
        return appCtx.checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE)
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

    @PluginMethod
    public void hapticImpact(PluginCall call) {
        String style = call.getString("style", "light");
        call.resolve();
        try {
            Context ctx = getContext();
            if (ctx == null) return;
            Vibrator vibrator = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) ctx.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                if (vm != null) {
                    vibrator = vm.getDefaultVibrator();
                }
            } else {
                vibrator = (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (vibrator == null || !vibrator.hasVibrator()) return;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                int effectId;
                if ("tick".equals(style)) {
                    effectId = VibrationEffect.EFFECT_TICK;
                } else if ("medium".equals(style)) {
                    effectId = VibrationEffect.EFFECT_HEAVY_CLICK;
                } else if ("edge".equals(style)) {
                    effectId = VibrationEffect.EFFECT_DOUBLE_CLICK;
                } else {
                    effectId = VibrationEffect.EFFECT_CLICK;
                }
                vibrator.vibrate(VibrationEffect.createPredefined(effectId));
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                long durationMs = "tick".equals(style) ? 7L : ("medium".equals(style) ? 16L : ("edge".equals(style) ? 14L : 10L));
                int amplitude = "tick".equals(style) ? 50 : ("medium".equals(style) ? 170 : ("edge".equals(style) ? 145 : 105));
                vibrator.vibrate(VibrationEffect.createOneShot(durationMs, amplitude));
            } else {
                long durationMs = "tick".equals(style) ? 8L : ("medium".equals(style) ? 18L : 12L);
                vibrator.vibrate(durationMs);
            }
        } catch (Throwable ignored) {}
    }

    @PluginMethod
    public void setBluetoothAutoPlay(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled", true);
        try {
            Context ctx = getContext();
            if (ctx != null) {
                ctx.getSharedPreferences("apu_music_system_prefs", Context.MODE_PRIVATE)
                    .edit()
                    .putBoolean("bluetooth_autoplay", Boolean.TRUE.equals(enabled))
                    .apply();
            }
        } catch (Throwable ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void setPhoneRingtone(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) {
            call.reject("Android context unavailable");
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.System.canWrite(ctx)) {
            try {
                Intent permIntent = new Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS);
                permIntent.setData(Uri.parse("package:" + ctx.getPackageName()));
                permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(permIntent);
            } catch (Throwable ignored) {}
            JSObject ret = new JSObject();
            ret.put("success", false);
            ret.put("needsPermission", true);
            ret.put("message", "Enable Modify System Settings for APU Music, then try again.");
            call.resolve(ret);
            return;
        }

        String title = call.getString("title", "APU Music Ringtone");
        String base64Wav = call.getString("base64Wav", "");
        String trackId = call.getString("trackId", "");
        String videoId = call.getString("videoId", "");
        String localUri = call.getString("localUri", "");
        double startSec = call.getDouble("startSec", 0.0);
        double endSec = call.getDouble("endSec", 30.0);
        String typeStr = call.getString("type", "ringtone");

        executor.execute(() -> {
            File tempTrimmed = null;
            try {
                byte[] directBytes = null;
                String mimeType = "audio/wav";
                String ext = ".wav";

                if (base64Wav != null && !base64Wav.isEmpty()) {
                    directBytes = Base64.decode(base64Wav, Base64.DEFAULT);
                } else {
                    File srcFile = ApuDownloadManager.getLocalFileIfDownloaded(ctx, trackId, videoId);
                    Uri srcUri = srcFile != null
                        ? Uri.fromFile(srcFile)
                        : (localUri != null && !localUri.isEmpty() ? Uri.parse(localUri) : null);
                    if (srcUri == null) {
                        JSObject fail = new JSObject();
                        fail.put("success", false);
                        fail.put("message", "Download the song or pick a local file first.");
                        call.resolve(fail);
                        return;
                    }
                    tempTrimmed = new File(ctx.getCacheDir(), "apu_ringtone_" + System.currentTimeMillis() + ".m4a");
                    trimAudioToM4a(ctx, srcUri, tempTrimmed, Math.round(startSec * 1_000_000.0), Math.round(endSec * 1_000_000.0));
                    mimeType = "audio/mp4";
                    ext = ".m4a";
                }

                String safeName = (title == null ? "APU_Ringtone" : title).replaceAll("[^a-zA-Z0-9._ -]", "_").trim();
                if (safeName.isEmpty()) safeName = "APU_Ringtone";
                String fileName = safeName + "_" + (System.currentTimeMillis() % 100000) + ext;

                boolean isNotif = "notification".equals(typeStr);
                boolean isAlarm = "alarm".equals(typeStr);
                String relDir = isNotif
                    ? Environment.DIRECTORY_NOTIFICATIONS
                    : (isAlarm ? Environment.DIRECTORY_ALARMS : Environment.DIRECTORY_RINGTONES);

                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
                values.put(MediaStore.MediaColumns.TITLE, title);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                values.put(MediaStore.Audio.Media.IS_RINGTONE, !isNotif && !isAlarm);
                values.put(MediaStore.Audio.Media.IS_NOTIFICATION, isNotif);
                values.put(MediaStore.Audio.Media.IS_ALARM, isAlarm);
                values.put(MediaStore.Audio.Media.IS_MUSIC, false);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, relDir);
                }

                Uri insertedUri = ctx.getContentResolver().insert(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, values);
                if (insertedUri == null) {
                    throw new Exception("Could not create MediaStore ringtone entry");
                }

                try (OutputStream out = ctx.getContentResolver().openOutputStream(insertedUri)) {
                    if (out == null) throw new Exception("Could not open ringtone output stream");
                    if (directBytes != null) {
                        out.write(directBytes);
                    } else if (tempTrimmed != null) {
                        try (FileInputStream in = new FileInputStream(tempTrimmed)) {
                            byte[] buf = new byte[16384];
                            int n;
                            while ((n = in.read(buf)) > 0) {
                                out.write(buf, 0, n);
                            }
                        }
                    }
                    out.flush();
                }

                int rmType = isNotif
                    ? RingtoneManager.TYPE_NOTIFICATION
                    : (isAlarm ? RingtoneManager.TYPE_ALARM : RingtoneManager.TYPE_RINGTONE);
                RingtoneManager.setActualDefaultRingtoneUri(ctx, rmType, insertedUri);

                JSObject ok = new JSObject();
                ok.put("success", true);
                ok.put("uri", insertedUri.toString());
                call.resolve(ok);
            } catch (Exception e) {
                JSObject fail = new JSObject();
                fail.put("success", false);
                fail.put("message", e.getMessage() != null ? e.getMessage() : "Ringtone export failed");
                call.resolve(fail);
            } finally {
                if (tempTrimmed != null && tempTrimmed.exists()) {
                    tempTrimmed.delete();
                }
            }
        });
    }

    private void trimAudioToM4a(Context ctx, Uri srcUri, File dstFile, long startUs, long endUs) throws Exception {
        MediaExtractor extractor = new MediaExtractor();
        MediaMuxer muxer = null;
        try {
            extractor.setDataSource(ctx, srcUri, null);
            int audioTrackIdx = -1;
            MediaFormat audioFormat = null;
            for (int i = 0; i < extractor.getTrackCount(); i++) {
                MediaFormat fmt = extractor.getTrackFormat(i);
                String mime = fmt.getString(MediaFormat.KEY_MIME);
                if (mime != null && mime.startsWith("audio/")) {
                    audioTrackIdx = i;
                    audioFormat = fmt;
                    break;
                }
            }
            if (audioTrackIdx < 0 || audioFormat == null) {
                throw new Exception("No audio track found in source file");
            }
            extractor.selectTrack(audioTrackIdx);
            extractor.seekTo(Math.max(0L, startUs), MediaExtractor.SEEK_TO_CLOSEST_SYNC);

            muxer = new MediaMuxer(dstFile.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            int muxTrackIdx = muxer.addTrack(audioFormat);
            muxer.start();

            ByteBuffer buffer = ByteBuffer.allocate(256 * 1024);
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            long firstSampleTime = -1L;

            while (true) {
                info.offset = 0;
                info.size = extractor.readSampleData(buffer, 0);
                if (info.size < 0) break;
                long sampleTime = extractor.getSampleTime();
                if (endUs > startUs && sampleTime > endUs) break;
                if (firstSampleTime < 0L) firstSampleTime = sampleTime;
                info.presentationTimeUs = Math.max(0L, sampleTime - firstSampleTime);
                info.flags = extractor.getSampleFlags();
                muxer.writeSampleData(muxTrackIdx, buffer, info);
                extractor.advance();
            }
        } finally {
            try { if (muxer != null) { muxer.stop(); muxer.release(); } } catch (Exception ignored) {}
            try { extractor.release(); } catch (Exception ignored) {}
        }
    }

    private void runLocalScan(PluginCall call) {
        final Context appCtx = getSafeAppContext();
        if (appCtx == null) {
            call.reject("Android context unavailable");
            return;
        }
        executor.execute(() -> {
            try {
                JSONArray tracks = ApuLocalMusicScanner.scanDeviceAudio(appCtx);
                JSObject ret = new JSObject();
                ret.put("tracks", tracks);
                call.resolve(ret);
            } catch (Throwable e) {
                call.reject("Local music scan error: " + e.getMessage());
            }
        });
    }

    /**
     * Downloads a newer signed APK from GitHub Releases with strict integrity & package-archive
     * verification, then installs seamlessly via Android's native PackageInstaller.Session
     * (falling back to dedicated ApuFileProvider only if required).
     */
    @PluginMethod
    public void downloadAndInstallUpdate(PluginCall call) {
        final String url = call.getString("url", "");
        final String version = call.getString("version", "latest").replaceAll("[^a-zA-Z0-9._-]", "");
        if (url == null || !url.startsWith("https://")) {
            JSObject err = new JSObject();
            err.put("success", false);
            err.put("message", "Invalid APK download URL.");
            call.resolve(err);
            return;
        }
        final Context ctx = getSafeAppContext();
        if (ctx == null) {
            JSObject err = new JSObject();
            err.put("success", false);
            err.put("message", "Android context unavailable.");
            call.resolve(err);
            return;
        }

        executor.execute(() -> {
            File tmpFile = null;
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.getPackageManager().canRequestPackageInstalls()) {
                    Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
                    permIntent.setData(Uri.parse("package:" + ctx.getPackageName()));
                    permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    ctx.startActivity(permIntent);
                    JSObject needPerm = new JSObject();
                    needPerm.put("success", false);
                    needPerm.put("needsPermission", true);
                    needPerm.put("message", "Enable 'Allow from this source' in Android Settings, then tap Update Now again.");
                    call.resolve(needPerm);
                    return;
                }

                File updatesDir = new File(ctx.getCacheDir(), "updates");
                if (!updatesDir.exists()) updatesDir.mkdirs();

                // Clean up stale partial/previous update files so cache never fills up
                File[] oldFiles = updatesDir.listFiles();
                if (oldFiles != null) {
                    for (File old : oldFiles) {
                        try { old.delete(); } catch (Throwable ignored) {}
                    }
                }

                tmpFile = new File(updatesDir, "APU-Music-" + version + ".apk.tmp");
                File apkFile = new File(updatesDir, "APU-Music-" + version + ".apk");

                OkHttpClient downloadClient = ApuHttpClient.getClient().newBuilder()
                    .connectTimeout(30, TimeUnit.SECONDS)
                    .readTimeout(180, TimeUnit.SECONDS)
                    .writeTimeout(60, TimeUnit.SECONDS)
                    .callTimeout(0, TimeUnit.SECONDS)
                    .followRedirects(true)
                    .followSslRedirects(true)
                    .build();

                Request req = new Request.Builder()
                    .url(url)
                    .header("User-Agent", ApuHttpClient.CHROME_UA)
                    .header("Accept", "application/octet-stream, application/vnd.android.package-archive, */*")
                    .build();

                long totalBytes;
                long downloaded = 0L;
                try (Response resp = downloadClient.newCall(req).execute()) {
                    if (!resp.isSuccessful() || resp.body() == null) {
                        throw new Exception("GitHub download failed (HTTP " + resp.code() + ")");
                    }
                    ResponseBody body = resp.body();
                    totalBytes = body.contentLength();
                    int lastPercent = -1;

                    try (InputStream in = body.byteStream();
                         FileOutputStream out = new FileOutputStream(tmpFile)) {
                        byte[] buf = new byte[32 * 1024];
                        int read;
                        while ((read = in.read(buf)) != -1) {
                            out.write(buf, 0, read);
                            downloaded += read;
                            if (totalBytes > 0) {
                                int pct = (int) Math.min(99, (downloaded * 100L) / totalBytes);
                                if (pct != lastPercent) {
                                    lastPercent = pct;
                                    JSObject prog = new JSObject();
                                    prog.put("percent", pct);
                                    safeNotify("updateDownloadProgress", prog);
                                }
                            }
                        }
                        out.flush();
                        try { out.getFD().sync(); } catch (Throwable ignored) {}
                    }
                }

                // 1. Verify download completed fully & is not a truncated file or HTML error page
                if (downloaded < 500_000L || (totalBytes > 0 && downloaded != totalBytes)) {
                    throw new Exception("APK download was incomplete (" + (downloaded / 1024) + " KB). Please check your connection and try again.");
                }
                byte[] magic = new byte[4];
                try (FileInputStream fis = new FileInputStream(tmpFile)) {
                    if (fis.read(magic) != 4
                        || magic[0] != 0x50
                        || magic[1] != 0x4B
                        || magic[2] != 0x03
                        || magic[3] != 0x04) {
                        throw new Exception("Downloaded file is not a valid Android APK package.");
                    }
                }

                // 2. Pre-parse with Android PackageManager to verify manifest & package ID before launching installer
                PackageManager pm = ctx.getPackageManager();
                PackageInfo archiveInfo;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    archiveInfo = pm.getPackageArchiveInfo(
                        tmpFile.getAbsolutePath(),
                        PackageManager.PackageInfoFlags.of(0)
                    );
                } else {
                    @SuppressWarnings("deprecation")
                    PackageInfo legacyInfo = pm.getPackageArchiveInfo(tmpFile.getAbsolutePath(), 0);
                    archiveInfo = legacyInfo;
                }
                if (archiveInfo == null || archiveInfo.packageName == null) {
                    throw new Exception("Downloaded APK could not be parsed by Android. Please retry.");
                }
                if (!ctx.getPackageName().equals(archiveInfo.packageName)) {
                    throw new Exception("Update package ID mismatch (" + archiveInfo.packageName + ").");
                }

                // 3. Atomic move into final .apk file
                if (apkFile.exists()) apkFile.delete();
                if (!tmpFile.renameTo(apkFile)) {
                    try (FileInputStream in = new FileInputStream(tmpFile);
                         FileOutputStream out = new FileOutputStream(apkFile)) {
                        byte[] buf = new byte[32 * 1024];
                        int r;
                        while ((r = in.read(buf)) != -1) {
                            out.write(buf, 0, r);
                        }
                        out.flush();
                    }
                    tmpFile.delete();
                }
                tmpFile = null;

                JSObject doneProg = new JSObject();
                doneProg.put("percent", 100);
                safeNotify("updateDownloadProgress", doneProg);

                // 4. Primary: Seamless native PackageInstaller.Session (zero FileProvider URI parsing failures!)
                boolean installedViaSession = false;
                try {
                    installApkViaPackageInstallerSession(ctx, apkFile);
                    installedViaSession = true;
                } catch (Throwable sessionErr) {
                    // Fallback to dedicated ApuFileProvider with ClipData + READ_URI_PERMISSION
                    Uri apkUri = ApuFileProvider.getUriForFile(
                        ctx,
                        ctx.getPackageName() + ".apufileprovider",
                        apkFile
                    );
                    Intent installIntent = new Intent(Intent.ACTION_VIEW);
                    installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                    installIntent.setClipData(ClipData.newRawUri("APU Music Update", apkUri));
                    installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    ctx.startActivity(installIntent);
                }

                JSObject ok = new JSObject();
                ok.put("success", true);
                ok.put("method", installedViaSession ? "session" : "intent");
                ok.put("message", "Installing APU Music v" + version + "...");
                call.resolve(ok);
            } catch (Throwable e) {
                if (tmpFile != null && tmpFile.exists()) {
                    try { tmpFile.delete(); } catch (Throwable ignored) {}
                }
                JSObject fail = new JSObject();
                fail.put("success", false);
                fail.put("message", e.getMessage() != null ? e.getMessage() : "Update download failed.");
                call.resolve(fail);
            }
        });
    }

    private void installApkViaPackageInstallerSession(Context ctx, File apkFile) throws Exception {
        PackageInstaller packageInstaller = ctx.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(
            PackageInstaller.SessionParams.MODE_FULL_INSTALL
        );
        params.setAppPackageName(ctx.getPackageName());
        params.setSize(apkFile.length());
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        }

        int sessionId = packageInstaller.createSession(params);
        PackageInstaller.Session session = null;
        boolean committed = false;
        try {
            session = packageInstaller.openSession(sessionId);
            try (InputStream in = new FileInputStream(apkFile);
                 OutputStream out = session.openWrite("apu_music_update.apk", 0, apkFile.length())) {
                byte[] buf = new byte[64 * 1024];
                int read;
                while ((read = in.read(buf)) != -1) {
                    out.write(buf, 0, read);
                }
                out.flush();
                session.fsync(out);
            }

            Intent callbackIntent = new Intent(ctx, ApuInstallResultReceiver.class);
            callbackIntent.setAction(ApuInstallResultReceiver.ACTION_INSTALL_COMMIT);
            int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                piFlags |= PendingIntent.FLAG_MUTABLE;
            }
            PendingIntent statusReceiver = PendingIntent.getBroadcast(
                ctx,
                sessionId,
                callbackIntent,
                piFlags
            );
            session.commit(statusReceiver.getIntentSender());
            committed = true;
        } finally {
            if (session != null) {
                if (!committed) {
                    try { session.abandon(); } catch (Throwable ignored) {}
                }
                try { session.close(); } catch (Throwable ignored) {}
            }
        }
    }

    /**
     * Copies the currently installed APU Music APK from sourceDir into FileProvider cache
     * and opens the Android Share Sheet so users can send the full APK file directly.
     */
    @PluginMethod
    public void shareInstalledApk(PluginCall call) {
        final String shareText = call.getString(
            "message",
            "Try APU Music — lossless-grade music streaming, AutoMix & Ringtone Maker!"
        );
        final Context ctx = getSafeAppContext();
        if (ctx == null) {
            JSObject fail = new JSObject();
            fail.put("success", false);
            fail.put("message", "Android context unavailable.");
            call.resolve(fail);
            return;
        }
        executor.execute(() -> {
            try {
                String sourceApkPath = ctx.getApplicationInfo().sourceDir;
                File srcFile = new File(sourceApkPath);
                if (!srcFile.exists()) {
                    throw new Exception("Installed APK file is not accessible.");
                }
                File shareDir = new File(ctx.getCacheDir(), "share");
                if (!shareDir.exists()) shareDir.mkdirs();
                String ver = getInstalledVersionName().replaceAll("[^a-zA-Z0-9._-]", "");
                File dstFile = new File(shareDir, "APU-Music-v" + ver + ".apk");

                try (FileInputStream in = new FileInputStream(srcFile);
                     FileOutputStream out = new FileOutputStream(dstFile)) {
                    byte[] buf = new byte[32 * 1024];
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        out.write(buf, 0, read);
                    }
                    out.flush();
                }

                Uri apkUri = ApuFileProvider.getUriForFile(
                    ctx,
                    ctx.getPackageName() + ".apufileprovider",
                    dstFile
                );
                Intent shareIntent = new Intent(Intent.ACTION_SEND);
                shareIntent.setType("application/vnd.android.package-archive");
                shareIntent.putExtra(Intent.EXTRA_STREAM, apkUri);
                shareIntent.putExtra(Intent.EXTRA_SUBJECT, "APU Music v" + ver + " APK");
                shareIntent.putExtra(Intent.EXTRA_TEXT, shareText);
                shareIntent.setClipData(ClipData.newRawUri("APU Music APK", apkUri));
                shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                Intent chooser = Intent.createChooser(shareIntent, "Share APU Music APK");
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(chooser);

                JSObject ok = new JSObject();
                ok.put("success", true);
                ok.put("fileName", dstFile.getName());
                call.resolve(ok);
            } catch (Throwable e) {
                JSObject fail = new JSObject();
                fail.put("success", false);
                fail.put("message", e.getMessage() != null ? e.getMessage() : "Could not share APK file.");
                call.resolve(fail);
            }
        });
    }
}
