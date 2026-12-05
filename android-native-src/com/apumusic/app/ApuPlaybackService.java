package com.apumusic.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.audiofx.BassBoost;
import android.media.audiofx.Equalizer;
import android.media.audiofx.LoudnessEnhancer;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.ForwardingPlayer;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.PlaybackParameters;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.okhttp.OkHttpDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;
import java.io.File;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import okhttp3.Request;
import okhttp3.Response;

/**
 * Full-fledged AndroidX Media3 (ExoPlayer) Foreground Playback Service for APU Music.
 * Powers uninterrupted background & screen-off playback (with explicit Foreground Media Notification,
 * CPU Partial WakeLock, Wi-Fi Lock, and Native Queue auto-advance even when Android freezes WebView JS!),
 * Android Media Notification + Bluetooth controls, NewPipeExtractor YouTube audio playback,
 * Offline file playback, Local MediaStore playback, Skip Silence, and Android Hardware Equalizer.
 */
@UnstableApi
public class ApuPlaybackService extends MediaSessionService {
    private static final String TAG = "ApuPlaybackService";
    private static final String CHANNEL_ID = "apu_music_playback_channel";
    private static final int FOREGROUND_NOTIF_ID = 4201;

    public static class QueueEntry {
        public final String id;
        public final String videoId;
        public final String audioUrl;
        public final String localUri;
        public final String title;
        public final String artist;
        public final String album;
        public final String coverUrl;

        public QueueEntry(
            String id,
            String videoId,
            String audioUrl,
            String localUri,
            String title,
            String artist,
            String album,
            String coverUrl
        ) {
            this.id = id != null ? id : "";
            this.videoId = videoId != null ? videoId : "";
            this.audioUrl = audioUrl != null ? audioUrl : "";
            this.localUri = localUri != null ? localUri : "";
            this.title = title != null && !title.isEmpty() ? title : "APU Music";
            this.artist = artist != null && !artist.isEmpty() ? artist : "Unknown Artist";
            this.album = album != null && !album.isEmpty() ? album : "APU Music";
            this.coverUrl = coverUrl != null ? coverUrl : "";
        }
    }

    public interface PlaybackEventListener {
        void onPlaybackUpdate(boolean isPlaying, boolean isBuffering, double positionSec, double durationSec, String trackId);
        void onTrackChanged(String trackId);
        void onTrackEnded(String trackId);
        void onNextRequested();
        void onPrevRequested();
        void onPlaybackError(String trackId, String message);
    }

    private static volatile ApuPlaybackService activeInstance;
    private static volatile PlaybackEventListener listener;

    private ExoPlayer exoPlayer;
    private MediaSession mediaSession;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService ioExecutor = Executors.newCachedThreadPool();
    private final Random random = new Random();

    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;

    private Equalizer hardwareEq;
    private BassBoost bassBoost;
    private LoudnessEnhancer loudnessEnhancer;

    private double[] pendingEqGains = new double[15];
    private boolean eqEnabled = true;
    private int pendingBassBoost = 0;
    private double pendingLoudnessDb = 0.0;

    private volatile String currentTrackId = "";
    private volatile String currentVideoId = "";
    private volatile String currentTitle = "APU Music";
    private volatile String currentArtist = "Ready to play";
    private volatile String currentQuality = "lossless";
    private volatile Bitmap currentArtBitmap = null;
    private volatile boolean retriedOnceForTrack = false;
    private volatile int loadGeneration = 0;
    private volatile boolean isInForeground = false;

    // Native mirror of playback queue so screen-off track transitions NEVER stop when WebView JS sleeps!
    private final Object queueLock = new Object();
    private final List<QueueEntry> nativeQueue = new ArrayList<>();
    private volatile String repeatMode = "all";
    private volatile boolean shuffleEnabled = false;
    private volatile boolean stopAtTrackEnd = false;

    private final Runnable progressTicker = new Runnable() {
        @Override
        public void run() {
            if (exoPlayer != null) {
                emitState();
            }
            mainHandler.postDelayed(this, 600);
        }
    };

    public static void setListener(PlaybackEventListener l) {
        listener = l;
    }

    public static ApuPlaybackService getInstance() {
        return activeInstance;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        activeInstance = this;

        ensureNotificationChannel();
        initPowerLocks();

        Map<String, String> defaultHeaders = new HashMap<>();
        defaultHeaders.put("User-Agent", ApuHttpClient.CHROME_UA);
        OkHttpDataSource.Factory okHttpFactory = new OkHttpDataSource.Factory(ApuHttpClient.getClient())
            .setDefaultRequestProperties(defaultHeaders);
        DefaultDataSource.Factory dataSourceFactory = new DefaultDataSource.Factory(this, okHttpFactory);

        AudioAttributes audioAttributes = new AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            .build();

        exoPlayer = new ExoPlayer.Builder(this)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(dataSourceFactory))
            .setAudioAttributes(audioAttributes, true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build();

        exoPlayer.addListener(new Player.Listener() {
            @Override
            public void onIsPlayingChanged(boolean isPlaying) {
                if (isPlaying) {
                    acquirePowerLocks();
                    promoteToForeground();
                } else {
                    if (exoPlayer == null || exoPlayer.getPlaybackState() != Player.STATE_BUFFERING) {
                        releasePowerLocks();
                    }
                    updateForegroundNotificationIfActive();
                }
                emitState();
            }

            @Override
            public void onPlaybackStateChanged(int playbackState) {
                if (playbackState == Player.STATE_BUFFERING) {
                    acquirePowerLocks();
                } else if (playbackState == Player.STATE_IDLE || playbackState == Player.STATE_ENDED) {
                    if (exoPlayer == null || !exoPlayer.getPlayWhenReady()) {
                        releasePowerLocks();
                    }
                }
                emitState();
                if (playbackState == Player.STATE_ENDED) {
                    handleNativeTrackEnded();
                }
            }

            @Override
            public void onAudioSessionIdChanged(int audioSessionId) {
                if (audioSessionId != C.AUDIO_SESSION_ID_UNSET && audioSessionId != 0) {
                    attachHardwareAudioEffects(audioSessionId);
                }
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                Log.e(TAG, "ExoPlayer error: " + error.getMessage(), error);
                // Auto-invalidate cached YouTube stream URL once if a signed stream expired (HTTP 403)
                if (!currentVideoId.isEmpty() && !retriedOnceForTrack) {
                    retriedOnceForTrack = true;
                    ApuStreamExtractor.invalidate(currentVideoId);
                    retryCurrentYouTubeStream();
                    return;
                }
                releasePowerLocks();
                PlaybackEventListener l = listener;
                if (l != null) {
                    l.onPlaybackError(currentTrackId, error.getMessage() != null ? error.getMessage() : "Playback error");
                }
            }
        });

        ForwardingPlayer sessionPlayer = new ForwardingPlayer(exoPlayer) {
            @Override
            public Player.Commands getAvailableCommands() {
                return super.getAvailableCommands().buildUpon()
                    .add(Player.COMMAND_SEEK_TO_NEXT)
                    .add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
                    .add(Player.COMMAND_SEEK_TO_PREVIOUS)
                    .add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
                    .build();
            }

            @Override
            public boolean isCommandAvailable(int command) {
                if (command == Player.COMMAND_SEEK_TO_NEXT
                    || command == Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM
                    || command == Player.COMMAND_SEEK_TO_PREVIOUS
                    || command == Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM) {
                    return true;
                }
                return super.isCommandAvailable(command);
            }

            @Override
            public boolean hasNextMediaItem() {
                return true;
            }

            @Override
            public boolean hasPreviousMediaItem() {
                return true;
            }

            @Override
            public void seekToNext() {
                if (!advanceNativeQueue(1)) {
                    PlaybackEventListener l = listener;
                    if (l != null) l.onNextRequested();
                }
            }

            @Override
            public void seekToNextMediaItem() {
                seekToNext();
            }

            @Override
            public void seekToPrevious() {
                if (exoPlayer.getCurrentPosition() > 3500) {
                    exoPlayer.seekTo(0);
                    return;
                }
                if (!advanceNativeQueue(-1)) {
                    PlaybackEventListener l = listener;
                    if (l != null) l.onPrevRequested();
                }
            }

            @Override
            public void seekToPreviousMediaItem() {
                seekToPrevious();
            }
        };

        mediaSession = new MediaSession.Builder(this, sessionPlayer).build();
        mainHandler.post(progressTicker);
    }

    private void ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && nm.getNotificationChannel(CHANNEL_ID) == null) {
                NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "APU Music Playback",
                    NotificationManager.IMPORTANCE_LOW
                );
                channel.setDescription("Keeps APU Music playing continuously when the screen is off");
                channel.setShowBadge(false);
                channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                nm.createNotificationChannel(channel);
            }
        }
    }

    private void initPowerLocks() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ApuMusic::PlaybackWakeLock");
                wakeLock.setReferenceCounted(false);
            }
        } catch (Exception e) {
            Log.w(TAG, "WakeLock init failed: " + e.getMessage());
        }
        try {
            WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm != null) {
                int mode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                    ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                    : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
                wifiLock = wm.createWifiLock(mode, "ApuMusic::PlaybackWifiLock");
                wifiLock.setReferenceCounted(false);
            }
        } catch (Exception e) {
            Log.w(TAG, "WifiLock init failed: " + e.getMessage());
        }
    }

    private void acquirePowerLocks() {
        try {
            if (wakeLock != null && !wakeLock.isHeld()) {
                // Max 6-hour safety timeout, re-acquired cleanly on every track transition
                wakeLock.acquire(6 * 60 * 60 * 1000L);
            }
        } catch (Exception ignored) {}
        try {
            if (wifiLock != null && !wifiLock.isHeld()) {
                wifiLock.acquire();
            }
        } catch (Exception ignored) {}
    }

    private void releasePowerLocks() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {}
        try {
            if (wifiLock != null && wifiLock.isHeld()) {
                wifiLock.release();
            }
        } catch (Exception ignored) {}
    }

    private Notification buildForegroundNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent contentIntent = PendingIntent.getActivity(this, 0, openIntent, piFlags);

        boolean playing = exoPlayer != null && (exoPlayer.isPlaying() || exoPlayer.getPlayWhenReady());
        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(currentTitle)
            .setContentText(currentArtist)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentIntent(contentIntent)
            .setOngoing(playing)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_LOW);

        if (currentArtBitmap != null) {
            builder.setLargeIcon(currentArtBitmap);
        }
        return builder.build();
    }

    private void promoteToForeground() {
        try {
            Notification notif = buildForegroundNotification();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(FOREGROUND_NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(FOREGROUND_NOTIF_ID, notif);
            }
            isInForeground = true;
        } catch (Exception e) {
            Log.w(TAG, "startForeground warning: " + e.getMessage());
        }
    }

    private void updateForegroundNotificationIfActive() {
        if (!isInForeground) return;
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.notify(FOREGROUND_NOTIF_ID, buildForegroundNotification());
            }
        } catch (Exception ignored) {}
    }

    @Nullable
    @Override
    public MediaSession onGetSession(MediaSession.ControllerInfo controllerInfo) {
        return mediaSession;
    }

    @Override
    public int onStartCommand(@Nullable Intent intent, int flags, int startId) {
        super.onStartCommand(intent, flags, startId);
        // Immediately satisfy startForegroundService() contract so Android never kills the service after 5s or 5m!
        promoteToForeground();
        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(@Nullable Intent rootIntent) {
        // Keep playing uninterrupted if user turns off screen or clears recents while music is playing!
        if (exoPlayer == null || (!exoPlayer.isPlaying() && !exoPlayer.getPlayWhenReady())) {
            releasePowerLocks();
            stopSelf();
        }
    }

    public void syncQueue(
        List<QueueEntry> entries,
        String newRepeatMode,
        boolean newShuffle,
        boolean newStopAtTrackEnd,
        String quality
    ) {
        synchronized (queueLock) {
            nativeQueue.clear();
            if (entries != null) {
                nativeQueue.addAll(entries);
            }
        }
        if (newRepeatMode != null && !newRepeatMode.isEmpty()) {
            repeatMode = newRepeatMode;
        }
        shuffleEnabled = newShuffle;
        stopAtTrackEnd = newStopAtTrackEnd;
        if (quality != null && !quality.isEmpty()) {
            currentQuality = quality;
        }
    }

    private void handleNativeTrackEnded() {
        if (stopAtTrackEnd) {
            stopAtTrackEnd = false;
            releasePowerLocks();
            PlaybackEventListener l = listener;
            if (l != null && !currentTrackId.isEmpty()) {
                l.onTrackEnded(currentTrackId);
            }
            return;
        }

        if ("one".equals(repeatMode) && exoPlayer != null) {
            acquirePowerLocks();
            exoPlayer.seekTo(0);
            exoPlayer.play();
            return;
        }

        // Advance natively in Java so screen-off playback NEVER stops when WebView JS is frozen!
        if (advanceNativeQueue(1)) {
            return;
        }

        // Fallback to JS handler if native queue is empty
        PlaybackEventListener l = listener;
        if (l != null && !currentTrackId.isEmpty()) {
            l.onTrackEnded(currentTrackId);
        }
    }

    private boolean advanceNativeQueue(int delta) {
        QueueEntry nextEntry = null;
        synchronized (queueLock) {
            int size = nativeQueue.size();
            if (size == 0) return false;

            int currentIdx = -1;
            for (int i = 0; i < size; i++) {
                if (nativeQueue.get(i).id.equals(currentTrackId)) {
                    currentIdx = i;
                    break;
                }
            }

            if (delta > 0 && shuffleEnabled && size > 1) {
                int pick = currentIdx;
                for (int tries = 0; tries < 6 && pick == currentIdx; tries++) {
                    pick = random.nextInt(size);
                }
                nextEntry = nativeQueue.get(pick);
            } else if (delta > 0) {
                int nextIdx = currentIdx + 1;
                if (nextIdx >= size) {
                    if ("all".equals(repeatMode)) {
                        nextIdx = 0;
                    } else {
                        return false;
                    }
                }
                nextEntry = nativeQueue.get(nextIdx);
            } else {
                int prevIdx = (currentIdx <= 0 ? size - 1 : currentIdx - 1);
                nextEntry = nativeQueue.get(prevIdx);
            }
        }

        if (nextEntry == null) return false;

        final QueueEntry target = nextEntry;
        PlaybackEventListener l = listener;
        if (l != null) {
            l.onTrackChanged(target.id);
        }
        playTrack(
            target.id,
            target.videoId,
            target.audioUrl,
            target.localUri,
            target.title,
            target.artist,
            target.album,
            target.coverUrl,
            0L,
            true,
            currentQuality
        );
        return true;
    }

    public void playTrack(
        String trackId,
        String videoId,
        String directUrl,
        String localUri,
        String title,
        String artist,
        String album,
        String coverUrl,
        long startPositionMs,
        boolean autoPlay,
        String quality
    ) {
        final int gen = ++loadGeneration;
        currentTrackId = trackId == null ? "" : trackId;
        currentVideoId = videoId == null ? "" : videoId;
        currentTitle = (title != null && !title.isEmpty()) ? title : "APU Music";
        currentArtist = (artist != null && !artist.isEmpty()) ? artist : "Unknown Artist";
        currentQuality = (quality == null || quality.isEmpty()) ? "lossless" : quality;
        retriedOnceForTrack = false;

        acquirePowerLocks();
        mainHandler.post(this::promoteToForeground);

        ioExecutor.execute(() -> {
            try {
                Uri playableUri = null;

                // 1. Offline downloaded file takes highest priority (works in Airplane Mode!)
                File offlineFile = ApuDownloadManager.getLocalFileIfDownloaded(this, currentTrackId, currentVideoId);
                if (offlineFile != null) {
                    playableUri = Uri.fromFile(offlineFile);
                }

                // 2. Local phone MediaStore URI (content:// or file://)
                if (playableUri == null && localUri != null && !localUri.isEmpty()) {
                    playableUri = Uri.parse(localUri);
                }

                // 3. Direct HTTP audio URL (e.g., studio stream)
                if (playableUri == null && directUrl != null && !directUrl.isEmpty() && directUrl.startsWith("http")) {
                    playableUri = Uri.parse(directUrl);
                }

                // 4. YouTube / YouTube Music videoId -> Native NewPipeExtractor resolution
                if (playableUri == null && !currentVideoId.isEmpty()) {
                    ApuStreamExtractor.StreamResult res = ApuStreamExtractor.resolveAudioStream(
                        this,
                        currentVideoId,
                        currentQuality
                    );
                    playableUri = Uri.parse(res.url);
                }

                if (playableUri == null) {
                    throw new Exception("No audio source available for track");
                }

                // Load cover art bytes asynchronously for crisp Android lock-screen notification art
                byte[] artBytes = fetchArtworkBytes(coverUrl);
                Bitmap artBmp = null;
                if (artBytes != null && artBytes.length > 0) {
                    try {
                        artBmp = BitmapFactory.decodeByteArray(artBytes, 0, artBytes.length);
                    } catch (Throwable ignored) {}
                }

                if (gen != loadGeneration) return;

                final Uri finalUri = playableUri;
                final Bitmap finalBmp = artBmp;
                mainHandler.post(() -> {
                    if (gen != loadGeneration || exoPlayer == null) return;
                    currentArtBitmap = finalBmp;
                    MediaMetadata.Builder metaBuilder = new MediaMetadata.Builder()
                        .setTitle(currentTitle)
                        .setArtist(currentArtist)
                        .setAlbumTitle(album != null ? album : "APU Music");
                    if (artBytes != null && artBytes.length > 0) {
                        metaBuilder.setArtworkData(artBytes, MediaMetadata.PICTURE_TYPE_FRONT_COVER);
                    } else if (coverUrl != null && coverUrl.startsWith("http")) {
                        metaBuilder.setArtworkUri(Uri.parse(coverUrl));
                    }

                    MediaItem item = new MediaItem.Builder()
                        .setMediaId(currentTrackId)
                        .setUri(finalUri)
                        .setMediaMetadata(metaBuilder.build())
                        .build();

                    exoPlayer.setMediaItem(item);
                    if (startPositionMs > 0) {
                        exoPlayer.seekTo(startPositionMs);
                    }
                    exoPlayer.prepare();
                    exoPlayer.setPlayWhenReady(autoPlay);
                    promoteToForeground();
                    emitState();
                });
            } catch (Exception e) {
                Log.e(TAG, "Failed to resolve & play track: " + e.getMessage(), e);
                if (gen != loadGeneration) return;
                PlaybackEventListener l = listener;
                if (l != null) {
                    l.onPlaybackError(currentTrackId, e.getMessage() != null ? e.getMessage() : "Stream extraction failed");
                }
            }
        });
    }

    private void retryCurrentYouTubeStream() {
        final String vid = currentVideoId;
        final String tid = currentTrackId;
        final int gen = loadGeneration;
        acquirePowerLocks();
        ioExecutor.execute(() -> {
            try {
                ApuStreamExtractor.StreamResult res = ApuStreamExtractor.resolveAudioStream(this, vid, currentQuality);
                if (gen != loadGeneration) return;
                mainHandler.post(() -> {
                    if (gen != loadGeneration || exoPlayer == null) return;
                    MediaItem current = exoPlayer.getCurrentMediaItem();
                    MediaMetadata meta = current != null ? current.mediaMetadata : MediaMetadata.EMPTY;
                    long pos = Math.max(0, exoPlayer.getCurrentPosition());
                    MediaItem refreshed = new MediaItem.Builder()
                        .setMediaId(tid)
                        .setUri(Uri.parse(res.url))
                        .setMediaMetadata(meta)
                        .build();
                    exoPlayer.setMediaItem(refreshed);
                    exoPlayer.seekTo(pos);
                    exoPlayer.prepare();
                    exoPlayer.setPlayWhenReady(true);
                    promoteToForeground();
                });
            } catch (Exception e) {
                releasePowerLocks();
                PlaybackEventListener l = listener;
                if (l != null) l.onPlaybackError(tid, e.getMessage() != null ? e.getMessage() : "Retry failed");
            }
        });
    }

    private byte[] fetchArtworkBytes(String url) {
        if (url == null || !url.startsWith("http")) return null;
        try {
            Request req = new Request.Builder().url(url).build();
            try (Response resp = ApuHttpClient.getClient().newCall(req).execute()) {
                if (resp.isSuccessful() && resp.body() != null) {
                    byte[] bytes = resp.body().bytes();
                    if (bytes.length <= 2 * 1024 * 1024) return bytes;
                }
            }
        } catch (Exception ignored) {}
        return null;
    }

    public void pause() {
        mainHandler.post(() -> {
            if (exoPlayer != null) {
                exoPlayer.pause();
                releasePowerLocks();
                updateForegroundNotificationIfActive();
                emitState();
            }
        });
    }

    public void resume() {
        mainHandler.post(() -> {
            if (exoPlayer != null) {
                acquirePowerLocks();
                promoteToForeground();
                exoPlayer.play();
                emitState();
            }
        });
    }

    public void stopPlayback() {
        mainHandler.post(() -> {
            if (exoPlayer != null) {
                exoPlayer.stop();
                currentTrackId = "";
                currentVideoId = "";
                releasePowerLocks();
                emitState();
            }
        });
    }

    public void seekTo(long positionMs) {
        mainHandler.post(() -> {
            if (exoPlayer != null) {
                exoPlayer.seekTo(Math.max(0, positionMs));
                emitState();
            }
        });
    }

    public void setVolume(float vol) {
        mainHandler.post(() -> {
            if (exoPlayer != null) {
                exoPlayer.setVolume(Math.max(0f, Math.min(1f, vol)));
            }
        });
    }

    public void setPlaybackSpeed(float speed) {
        mainHandler.post(() -> {
            if (exoPlayer != null) {
                float clamped = Math.max(0.5f, Math.min(2.0f, speed));
                exoPlayer.setPlaybackParameters(new PlaybackParameters(clamped));
            }
        });
    }

    public void setSkipSilence(boolean enabled) {
        mainHandler.post(() -> {
            if (exoPlayer != null) {
                exoPlayer.setSkipSilenceEnabled(enabled);
            }
        });
    }

    public void applyEqualizer(double[] gains15, int bassStrength, double loudnessDb, boolean enabled) {
        if (gains15 != null && gains15.length > 0) {
            pendingEqGains = gains15;
        }
        pendingBassBoost = Math.max(0, Math.min(1000, bassStrength));
        pendingLoudnessDb = Math.max(-6.0, Math.min(12.0, loudnessDb));
        eqEnabled = enabled;
        mainHandler.post(this::syncHardwareAudioEffects);
    }

    private void attachHardwareAudioEffects(int sessionId) {
        releaseAudioEffects();
        try {
            hardwareEq = new Equalizer(0, sessionId);
            bassBoost = new BassBoost(0, sessionId);
            loudnessEnhancer = new LoudnessEnhancer(sessionId);
            syncHardwareAudioEffects();
        } catch (Exception e) {
            Log.w(TAG, "Hardware AudioEffect unavailable: " + e.getMessage());
        }
    }

    private void syncHardwareAudioEffects() {
        try {
            if (hardwareEq != null) {
                hardwareEq.setEnabled(eqEnabled);
                short numBands = hardwareEq.getNumberOfBands();
                short[] range = hardwareEq.getBandLevelRange();
                short minMb = range[0];
                short maxMb = range[1];
                for (short b = 0; b < numBands; b++) {
                    int idx = Math.min(pendingEqGains.length - 1, (b * pendingEqGains.length) / Math.max(1, numBands));
                    short targetMb = (short) Math.max(minMb, Math.min(maxMb, Math.round(pendingEqGains[idx] * 100.0)));
                    hardwareEq.setBandLevel(b, targetMb);
                }
            }
            if (bassBoost != null && bassBoost.getStrengthSupported()) {
                bassBoost.setEnabled(eqEnabled && pendingBassBoost > 0);
                bassBoost.setStrength((short) pendingBassBoost);
            }
            if (loudnessEnhancer != null) {
                int targetGainMb = (int) Math.round(pendingLoudnessDb * 100.0);
                loudnessEnhancer.setEnabled(eqEnabled && targetGainMb != 0);
                loudnessEnhancer.setTargetGain(targetGainMb);
            }
        } catch (Exception ignored) {}
    }

    private void releaseAudioEffects() {
        try { if (hardwareEq != null) hardwareEq.release(); } catch (Exception ignored) {}
        try { if (bassBoost != null) bassBoost.release(); } catch (Exception ignored) {}
        try { if (loudnessEnhancer != null) loudnessEnhancer.release(); } catch (Exception ignored) {}
        hardwareEq = null;
        bassBoost = null;
        loudnessEnhancer = null;
    }

    public boolean isPlaying() {
        return exoPlayer != null && exoPlayer.isPlaying();
    }

    public double getPositionSec() {
        return exoPlayer != null ? Math.max(0, exoPlayer.getCurrentPosition() / 1000.0) : 0.0;
    }

    public double getDurationSec() {
        if (exoPlayer == null) return 0.0;
        long d = exoPlayer.getDuration();
        return d == C.TIME_UNSET ? 0.0 : Math.max(0, d / 1000.0);
    }

    public String getCurrentTrackId() {
        return currentTrackId;
    }

    private void emitState() {
        PlaybackEventListener l = listener;
        if (l == null || exoPlayer == null) return;
        boolean playing = exoPlayer.isPlaying();
        boolean buffering = exoPlayer.getPlaybackState() == Player.STATE_BUFFERING;
        double pos = Math.max(0, exoPlayer.getCurrentPosition() / 1000.0);
        long rawDur = exoPlayer.getDuration();
        double dur = rawDur == C.TIME_UNSET ? 0.0 : Math.max(0, rawDur / 1000.0);
        l.onPlaybackUpdate(playing, buffering, pos, dur, currentTrackId);
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacks(progressTicker);
        releasePowerLocks();
        releaseAudioEffects();
        if (mediaSession != null) {
            mediaSession.release();
            mediaSession = null;
        }
        if (exoPlayer != null) {
            exoPlayer.release();
            exoPlayer = null;
        }
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.onDestroy();
    }
}
