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
import android.os.SystemClock;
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
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;
import androidx.media3.session.MediaStyleNotificationHelper;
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
 * Powers rock-solid screen-off & app-closed background playback, proactive next-track stream
 * pre-resolution (zero 3-minute screen-off drops), native AutoMix smooth equal-power transitions,
 * Notification Center & Lock Screen MediaStyle mini player, CPU Partial WakeLock, Wi-Fi Lock,
 * NewPipeExtractor, Offline files, Local MediaStore playback, Skip Silence, and Hardware EQ.
 */
@UnstableApi
public class ApuPlaybackService extends MediaSessionService {
    private static final String TAG = "ApuPlaybackService";
    private static final String CHANNEL_ID = "apu_music_playback_channel";
    private static final int FOREGROUND_NOTIF_ID = 4201;
    private static final long AUTOMIX_FADE_IN_MS = 2200L;
    private static final int MAX_STREAM_RETRIES = 3;

    public static final String ACTION_PREV = "com.apumusic.app.ACTION_PREV";
    public static final String ACTION_TOGGLE_PLAY = "com.apumusic.app.ACTION_TOGGLE_PLAY";
    public static final String ACTION_NEXT = "com.apumusic.app.ACTION_NEXT";
    public static final String ACTION_RESUME_BT = "com.apumusic.app.ACTION_RESUME_BT";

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
        void onPlaybackUpdate(
            boolean isPlaying,
            boolean isBuffering,
            double positionSec,
            double durationSec,
            String trackId,
            boolean autoMixActive,
            String autoMixPhase,
            String autoMixNextTitle
        );
        void onTrackChanged(String trackId);
        void onTrackEnded(String trackId);
        void onNextRequested();
        void onPrevRequested();
        void onPlaybackError(String trackId, String message);
    }

    // Static queue mirror so syncQueue() called BEFORE service creation is NEVER dropped!
    private static final Object STATIC_QUEUE_LOCK = new Object();
    private static final List<QueueEntry> staticQueue = new ArrayList<>();
    private static volatile String staticRepeatMode = "all";
    private static volatile boolean staticShuffleEnabled = false;
    private static volatile boolean staticStopAtTrackEnd = false;
    private static volatile String staticQuality = "lossless";
    private static volatile boolean staticAutomixEnabled = true;
    private static volatile int staticAutomixSec = 6;

    private static volatile ApuPlaybackService activeInstance;
    private static volatile PlaybackEventListener listener;
    private static volatile boolean uiVisible = true;

    private ExoPlayer exoPlayer;
    private MediaSession mediaSession;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService ioExecutor = Executors.newCachedThreadPool();
    private final ExecutorService artworkExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService preloadExecutor = Executors.newFixedThreadPool(2);
    private volatile int preloadGeneration = 0;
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
    private volatile int retryCountForTrack = 0;
    private volatile int loadGeneration = 0;
    private volatile boolean isInForeground = false;
    private volatile boolean isTransitioningTrack = false;
    private volatile float userVolume = 1.0f;

    // Thread-safe volatile mirror of ExoPlayer state so Capacitor/Widget/Activity callers
    // NEVER touch ExoPlayer off the Android Main Looper thread (fixes IllegalStateException crash on unlock/reopen!)
    private volatile boolean cachedIsPlaying = false;
    private volatile boolean cachedIsBuffering = false;
    private volatile double cachedPositionSec = 0.0;
    private volatile double cachedDurationSec = 0.0;
    private volatile long cachedPositionAtElapsedMs = 0L;
    private volatile float cachedPlaybackSpeed = 1.0f;

    // Proactive next-track pre-resolution & native AutoMix state
    private volatile String preloadedForTrackId = "";
    private volatile String automixTriggeredForTrackId = "";
    private volatile boolean automixPendingFadeIn = false;
    private volatile long automixFadeInStartMs = 0L;
    private volatile boolean automixActive = false;
    private volatile String automixPhase = "";
    private volatile String automixNextTitle = "";
    private volatile QueueEntry plannedNextEntry = null;

    private final Runnable progressTicker = new Runnable() {
        @Override
        public void run() {
            boolean fastTick = false;
            try {
                if (exoPlayer != null) {
                    fastTick = tickAutoMixAndPreload();
                    syncCachedStateOnMainThread();
                    if (uiVisible) {
                        emitState();
                    }
                }
            } catch (Throwable t) {
                Log.w(TAG, "progressTicker guard caught: " + t.getMessage());
            }
            mainHandler.postDelayed(this, fastTick ? 220 : (uiVisible ? 550 : 1200));
        }
    };

    public static void setListener(PlaybackEventListener l) {
        listener = l;
    }

    public static void clearListenerIfMatches(PlaybackEventListener l) {
        if (listener == l) {
            listener = null;
        }
    }

    public static void setUiVisible(boolean visible) {
        uiVisible = visible;
        if (visible) {
            ApuPlaybackService svc = activeInstance;
            if (svc != null) {
                svc.emitStateNow();
            }
        }
    }

    public static ApuPlaybackService getInstance() {
        return activeInstance;
    }

    /**
     * Always stores the queue statically so calls before service start are never lost.
     */
    public static void syncQueueStatic(
        List<QueueEntry> entries,
        String newRepeatMode,
        boolean newShuffle,
        boolean newStopAtTrackEnd,
        String quality,
        boolean automixEnabled,
        int automixSec
    ) {
        synchronized (STATIC_QUEUE_LOCK) {
            staticQueue.clear();
            if (entries != null) {
                staticQueue.addAll(entries);
            }
        }
        if (newRepeatMode != null && !newRepeatMode.isEmpty()) {
            staticRepeatMode = newRepeatMode;
        }
        staticShuffleEnabled = newShuffle;
        staticStopAtTrackEnd = newStopAtTrackEnd;
        if (quality != null && !quality.isEmpty()) {
            staticQuality = quality;
        }
        staticAutomixEnabled = automixEnabled;
        staticAutomixSec = Math.max(3, Math.min(12, automixSec > 0 ? automixSec : 6));

        ApuPlaybackService svc = activeInstance;
        if (svc != null) {
            svc.onQueueUpdated();
        }
    }

    private void onQueueUpdated() {
        currentQuality = staticQuality;
        plannedNextEntry = null;
        preloadedForTrackId = "";
        if (!staticAutomixEnabled) {
            resetAutoMixVisualsAndVolume();
        }
        scheduleImmediateUpcomingPreload(300L);
    }

    private void scheduleImmediateUpcomingPreload(long delayMs) {
        final int pGen = ++preloadGeneration;
        mainHandler.postDelayed(() -> {
            if (pGen != preloadGeneration) return;
            final String activeId = currentTrackId;
            final String quality = currentQuality;
            final List<QueueEntry> targets = new ArrayList<>(2);
            synchronized (STATIC_QUEUE_LOCK) {
                int size = staticQueue.size();
                if (size == 0) return;
                int curIdx = -1;
                for (int i = 0; i < size; i++) {
                    if (staticQueue.get(i).id.equals(activeId)) {
                        curIdx = i;
                        break;
                    }
                }
                int base = curIdx >= 0 ? curIdx : 0;
                for (int step = 1; step <= 2; step++) {
                    int idx = base + step;
                    if (idx >= size) {
                        if ("all".equals(staticRepeatMode) && size > 1) {
                            idx = idx % size;
                        } else {
                            break;
                        }
                    }
                    QueueEntry e = staticQueue.get(idx);
                    if (e != null && !e.id.equals(activeId) && !e.videoId.isEmpty() && e.localUri.isEmpty()) {
                        targets.add(e);
                    }
                }
            }
            for (final QueueEntry target : targets) {
                preloadExecutor.execute(() -> {
                    if (pGen != preloadGeneration) return;
                    try {
                        if (ApuDownloadManager.getLocalFileIfDownloaded(ApuPlaybackService.this, target.id, target.videoId) != null) {
                            return;
                        }
                        ApuStreamExtractor.resolveAudioStream(ApuPlaybackService.this, target.videoId, quality);
                    } catch (Exception ignored) {}
                });
            }
        }, Math.max(0L, delayMs));
    }

    @Override
    public void onCreate() {
        super.onCreate();
        activeInstance = this;
        currentQuality = staticQuality;

        ensureNotificationChannel();
        initPowerLocks();

        Map<String, String> defaultHeaders = new HashMap<>();
        defaultHeaders.put("User-Agent", ApuHttpClient.CHROME_UA);
        OkHttpDataSource.Factory okHttpFactory = new OkHttpDataSource.Factory(ApuHttpClient.getClient())
            .setDefaultRequestProperties(defaultHeaders);
        DefaultDataSource.Factory dataSourceFactory = new DefaultDataSource.Factory(this, okHttpFactory);

        // Fast 350ms cold-start onset for instant Next/Prev skipping + deep 35s-120s buffer for Doze/screen-off stability!
        DefaultLoadControl loadControl = new DefaultLoadControl.Builder()
            .setBufferDurationsMs(
                35_000,   // minBufferMs
                120_000,  // maxBufferMs (2 full minutes buffered ahead!)
                350,      // bufferForPlaybackMs (instant onset on Next/Prev tap!)
                900       // bufferForPlaybackAfterRebufferMs
            )
            .setPrioritizeTimeOverSizeThresholds(true)
            .build();

        AudioAttributes audioAttributes = new AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            .build();

        exoPlayer = new ExoPlayer.Builder(this)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(dataSourceFactory))
            .setLoadControl(loadControl)
            .setAudioAttributes(audioAttributes, true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build();

        exoPlayer.addListener(new Player.Listener() {
            @Override
            public void onIsPlayingChanged(boolean isPlaying) {
                if (isPlaying) {
                    isTransitioningTrack = false;
                    acquirePowerLocks();
                    promoteToForeground();
                    if (automixPendingFadeIn) {
                        automixPendingFadeIn = false;
                        automixFadeInStartMs = SystemClock.elapsedRealtime();
                        automixActive = true;
                        automixPhase = "in";
                        automixNextTitle = currentTitle;
                        exoPlayer.setVolume(Math.max(0.06f, userVolume * 0.12f));
                    }
                } else {
                    int state = exoPlayer != null ? exoPlayer.getPlaybackState() : Player.STATE_IDLE;
                    boolean shouldKeepAlive =
                        isTransitioningTrack
                        || state == Player.STATE_BUFFERING
                        || (state == Player.STATE_ENDED && hasAnotherTrackToPlay());
                    if (!shouldKeepAlive) {
                        releasePowerLocks();
                    }
                    updateForegroundNotificationIfActive();
                }
                ApuMusicWidgetProvider.updateAllWidgets(
                    ApuPlaybackService.this,
                    currentTitle,
                    currentArtist,
                    isPlaying,
                    currentArtBitmap
                );
                emitState();
            }

            @Override
            public void onPlaybackStateChanged(int playbackState) {
                if (playbackState == Player.STATE_BUFFERING) {
                    acquirePowerLocks();
                } else if (playbackState == Player.STATE_READY) {
                    isTransitioningTrack = false;
                } else if (playbackState == Player.STATE_ENDED) {
                    // Hold power locks BEFORE calling handleNativeTrackEnded so CPU/Wi-Fi never sleep!
                    if (hasAnotherTrackToPlay()) {
                        isTransitioningTrack = true;
                        acquirePowerLocks();
                        promoteToForeground();
                    } else if (exoPlayer == null || !exoPlayer.getPlayWhenReady()) {
                        releasePowerLocks();
                    }
                } else if (playbackState == Player.STATE_IDLE) {
                    if (!isTransitioningTrack && (exoPlayer == null || !exoPlayer.getPlayWhenReady())) {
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
                Log.e(TAG, "ExoPlayer error (retry " + retryCountForTrack + "): " + error.getMessage(), error);
                // Auto-recover from expired signed URLs or screen-off TCP socket resets up to 3 times!
                if (!currentVideoId.isEmpty() && retryCountForTrack < MAX_STREAM_RETRIES) {
                    retryCountForTrack++;
                    isTransitioningTrack = true;
                    acquirePowerLocks();
                    promoteToForeground();
                    ApuStreamExtractor.invalidate(currentVideoId);
                    long backoffMs = retryCountForTrack == 1 ? 450L : (retryCountForTrack == 2 ? 1400L : 2800L);
                    mainHandler.postDelayed(() -> retryCurrentYouTubeStream(), backoffMs);
                    return;
                }

                // If a single track still fails while screen is off, advance to next song instead of dying silently!
                if (hasAnotherTrackToPlay() && advanceNativeQueue(1, false)) {
                    return;
                }

                isTransitioningTrack = false;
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
                if (!advanceNativeQueue(1, false)) {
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
                if (!advanceNativeQueue(-1, false)) {
                    PlaybackEventListener l = listener;
                    if (l != null) l.onPrevRequested();
                }
            }

            @Override
            public void seekToPreviousMediaItem() {
                seekToPrevious();
            }
        };

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent sessionActivityIntent = PendingIntent.getActivity(this, 10, openIntent, piFlags);

        mediaSession = new MediaSession.Builder(this, sessionPlayer)
            .setSessionActivity(sessionActivityIntent)
            .build();
        mainHandler.post(progressTicker);
    }

    private boolean hasAnotherTrackToPlay() {
        if (staticStopAtTrackEnd) return false;
        if ("one".equals(staticRepeatMode)) return true;
        synchronized (STATIC_QUEUE_LOCK) {
            if (staticQueue.isEmpty()) return false;
            if ("all".equals(staticRepeatMode) || staticShuffleEnabled) return true;
            for (int i = 0; i < staticQueue.size(); i++) {
                if (staticQueue.get(i).id.equals(currentTrackId)) {
                    return i + 1 < staticQueue.size();
                }
            }
            return true;
        }
    }

    private QueueEntry peekNextNativeEntry() {
        if (staticStopAtTrackEnd || "one".equals(staticRepeatMode)) return null;
        if (plannedNextEntry != null && !plannedNextEntry.id.equals(currentTrackId)) {
            return plannedNextEntry;
        }
        synchronized (STATIC_QUEUE_LOCK) {
            int size = staticQueue.size();
            if (size == 0) return null;

            int currentIdx = -1;
            for (int i = 0; i < size; i++) {
                if (staticQueue.get(i).id.equals(currentTrackId)) {
                    currentIdx = i;
                    break;
                }
            }

            if (staticShuffleEnabled && size > 1) {
                int pick = currentIdx;
                for (int tries = 0; tries < 6 && pick == currentIdx; tries++) {
                    pick = random.nextInt(size);
                }
                plannedNextEntry = staticQueue.get(pick);
                return plannedNextEntry;
            }

            int nextIdx = currentIdx + 1;
            if (nextIdx >= size) {
                if ("all".equals(staticRepeatMode)) {
                    nextIdx = 0;
                } else {
                    return null;
                }
            }
            plannedNextEntry = staticQueue.get(nextIdx);
            return plannedNextEntry;
        }
    }

    /**
     * Runs on the main thread from progressTicker:
     * 1) Proactively pre-resolves the next song's YouTube stream URL ~25s before current track ends
     *    so screen-off transitions happen in 0ms without Doze network delays!
     * 2) Performs smooth equal-power AutoMix fade-out & fade-in when AutoMix is enabled.
     * Returns true when actively animating AutoMix so ticker switches to fast 220ms cadence.
     */
    private boolean tickAutoMixAndPreload() {
        if (exoPlayer == null) return false;

        // 1. Handle AutoMix smooth equal-power Fade-In on incoming song
        if (automixFadeInStartMs > 0L) {
            long elapsed = SystemClock.elapsedRealtime() - automixFadeInStartMs;
            if (elapsed < AUTOMIX_FADE_IN_MS && exoPlayer.isPlaying()) {
                double frac = Math.max(0.0, Math.min(1.0, elapsed / (double) AUTOMIX_FADE_IN_MS));
                float gain = (float) Math.sin(frac * Math.PI * 0.5);
                exoPlayer.setVolume(Math.max(0.06f, userVolume * gain));
                automixActive = true;
                automixPhase = "in";
                automixNextTitle = currentTitle;
                return true;
            } else {
                automixFadeInStartMs = 0L;
                exoPlayer.setVolume(userVolume);
                automixActive = false;
                automixPhase = "";
                automixNextTitle = "";
            }
        }

        if (!exoPlayer.isPlaying() || currentTrackId.isEmpty()) {
            return false;
        }

        long rawDur = exoPlayer.getDuration();
        if (rawDur == C.TIME_UNSET || rawDur < 16_000L) {
            return false;
        }
        long pos = Math.max(0L, exoPlayer.getCurrentPosition());
        long remainingMs = rawDur - pos;

        // 2. Proactively pre-resolve next YouTube audio stream 25 seconds before song ends!
        if (remainingMs <= 25_000L && remainingMs > 2_000L && !currentTrackId.equals(preloadedForTrackId)) {
            QueueEntry upcoming = peekNextNativeEntry();
            if (upcoming != null && !upcoming.videoId.isEmpty()) {
                preloadedForTrackId = currentTrackId;
                final String nextVid = upcoming.videoId;
                final String q = currentQuality;
                ioExecutor.execute(() -> {
                    try {
                        ApuStreamExtractor.resolveAudioStream(ApuPlaybackService.this, nextVid, q);
                        Log.d(TAG, "Pre-resolved upcoming stream for instant screen-off transition: " + nextVid);
                    } catch (Exception ignored) {}
                });
            }
        }

        // 3. Smooth AutoMix equal-power Fade-Out + early gapless switch
        if (staticAutomixEnabled && !staticStopAtTrackEnd && !"one".equals(staticRepeatMode)) {
            long windowMs = staticAutomixSec * 1000L;
            QueueEntry upcoming = peekNextNativeEntry();
            if (upcoming != null && remainingMs > 0L && remainingMs <= windowMs) {
                double frac = Math.max(0.0, Math.min(1.0, remainingMs / (double) windowMs));
                float gain = (float) Math.max(0.08, Math.cos((1.0 - frac) * Math.PI * 0.46));
                exoPlayer.setVolume(userVolume * gain);
                automixActive = true;
                automixPhase = "out";
                automixNextTitle = upcoming.title;

                // Switch cleanly right before dead-air outro (~950ms left)
                if (remainingMs <= 950L && !currentTrackId.equals(automixTriggeredForTrackId)) {
                    automixTriggeredForTrackId = currentTrackId;
                    advanceNativeQueue(1, true);
                }
                return true;
            }
        }

        if (automixActive && "out".equals(automixPhase)) {
            resetAutoMixVisualsAndVolume();
        }
        return false;
    }

    private void resetAutoMixVisualsAndVolume() {
        automixFadeInStartMs = 0L;
        automixPendingFadeIn = false;
        automixActive = false;
        automixPhase = "";
        automixNextTitle = "";
        if (exoPlayer != null) {
            exoPlayer.setVolume(userVolume);
        }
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
            if (wakeLock != null) {
                // Re-acquire fresh 6-hour safety lease on every song start/transition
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

    private PendingIntent buildServiceActionIntent(String action, int requestCode) {
        Intent intent = new Intent(this, ApuPlaybackService.class);
        intent.setAction(action);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return PendingIntent.getForegroundService(this, requestCode, intent, piFlags);
        }
        return PendingIntent.getService(this, requestCode, intent, piFlags);
    }

    private Notification buildForegroundNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent contentIntent = PendingIntent.getActivity(this, 0, openIntent, piFlags);

        boolean playing = isTransitioningTrack
            || (exoPlayer != null && (exoPlayer.isPlaying() || exoPlayer.getPlayWhenReady()));
        int playPauseIcon = playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play;
        String playPauseLabel = playing ? "Pause" : "Play";

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(currentTitle)
            .setContentText(currentArtist)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentIntent(contentIntent)
            .setOngoing(playing)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setShowWhen(false)
            .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .addAction(
                android.R.drawable.ic_media_previous,
                "Previous",
                buildServiceActionIntent(ACTION_PREV, 101)
            )
            .addAction(
                playPauseIcon,
                playPauseLabel,
                buildServiceActionIntent(ACTION_TOGGLE_PLAY, 102)
            )
            .addAction(
                android.R.drawable.ic_media_next,
                "Next",
                buildServiceActionIntent(ACTION_NEXT, 103)
            );

        if (mediaSession != null) {
            builder.setStyle(
                new MediaStyleNotificationHelper.MediaStyle(mediaSession)
                    .setShowActionsInCompactView(0, 1, 2)
            );
        }

        if (currentArtBitmap != null && !currentArtBitmap.isRecycled()) {
            builder.setLargeIcon(currentArtBitmap);
        }
        return builder.build();
    }

    private Notification buildMinimalFallbackNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent contentIntent = PendingIntent.getActivity(this, 0, openIntent, piFlags);
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(currentTitle != null && !currentTitle.isEmpty() ? currentTitle : "APU Music")
            .setContentText(currentArtist != null && !currentArtist.isEmpty() ? currentArtist : "Playing audio")
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentIntent(contentIntent)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build();
    }

    private void promoteToForeground() {
        Notification notif;
        try {
            notif = buildForegroundNotification();
        } catch (Throwable t) {
            Log.w(TAG, "buildForegroundNotification fallback: " + t.getMessage());
            notif = buildMinimalFallbackNotification();
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(FOREGROUND_NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(FOREGROUND_NOTIF_ID, notif);
            }
            isInForeground = true;
        } catch (Throwable e) {
            Log.w(TAG, "startForeground warning: " + e.getMessage());
            // Last-resort minimal foreground notification so Android 12-16 never throws ForegroundServiceDidNotStartInTimeException
            try {
                Notification fallback = buildMinimalFallbackNotification();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(FOREGROUND_NOTIF_ID, fallback, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
                } else {
                    startForeground(FOREGROUND_NOTIF_ID, fallback);
                }
                isInForeground = true;
            } catch (Throwable ignored) {}
        }
    }

    private void updateForegroundNotificationIfActive() {
        if (!isInForeground) return;
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.notify(FOREGROUND_NOTIF_ID, buildForegroundNotification());
            }
        } catch (Throwable ignored) {}
    }

    @Override
    public void onUpdateNotification(MediaSession session, boolean startInForegroundRequired) {
        if (startInForegroundRequired || isTransitioningTrack || (exoPlayer != null && (exoPlayer.isPlaying() || exoPlayer.getPlayWhenReady()))) {
            promoteToForeground();
        } else {
            updateForegroundNotificationIfActive();
        }
    }

    @Nullable
    @Override
    public MediaSession onGetSession(MediaSession.ControllerInfo controllerInfo) {
        return mediaSession;
    }

    @Override
    public int onStartCommand(@Nullable Intent intent, int flags, int startId) {
        super.onStartCommand(intent, flags, startId);
        promoteToForeground();

        if (intent != null && intent.getAction() != null) {
            String action = intent.getAction();
            if (ACTION_RESUME_BT.equals(action)) {
                if (exoPlayer != null && !exoPlayer.isPlaying() && !currentTrackId.isEmpty()) {
                    resume();
                }
            } else if (ACTION_TOGGLE_PLAY.equals(action)) {
                if (exoPlayer != null) {
                    if (exoPlayer.isPlaying()) {
                        pause();
                    } else {
                        resume();
                    }
                }
            } else if (ACTION_NEXT.equals(action)) {
                if (!advanceNativeQueue(1, false)) {
                    PlaybackEventListener l = listener;
                    if (l != null) l.onNextRequested();
                }
            } else if (ACTION_PREV.equals(action)) {
                if (exoPlayer != null && exoPlayer.getCurrentPosition() > 3500) {
                    seekTo(0);
                } else if (!advanceNativeQueue(-1, false)) {
                    PlaybackEventListener l = listener;
                    if (l != null) l.onPrevRequested();
                }
            }
        }
        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(@Nullable Intent rootIntent) {
        // NEVER kill playback when user swipes app from Recents while music is playing or transitioning!
        if (isTransitioningTrack || (exoPlayer != null && (exoPlayer.isPlaying() || exoPlayer.getPlayWhenReady()))) {
            acquirePowerLocks();
            promoteToForeground();
            return;
        }
        releasePowerLocks();
        stopSelf();
    }

    private void handleNativeTrackEnded() {
        if (staticStopAtTrackEnd) {
            staticStopAtTrackEnd = false;
            isTransitioningTrack = false;
            resetAutoMixVisualsAndVolume();
            releasePowerLocks();
            PlaybackEventListener l = listener;
            if (l != null && !currentTrackId.isEmpty()) {
                l.onTrackEnded(currentTrackId);
            }
            return;
        }

        if ("one".equals(staticRepeatMode) && exoPlayer != null) {
            isTransitioningTrack = true;
            acquirePowerLocks();
            exoPlayer.seekTo(0);
            exoPlayer.play();
            return;
        }

        // Advance natively in Java so screen-off playback NEVER stops when WebView JS sleeps!
        if (advanceNativeQueue(1, false)) {
            return;
        }

        isTransitioningTrack = false;
        resetAutoMixVisualsAndVolume();
        PlaybackEventListener l = listener;
        if (l != null && !currentTrackId.isEmpty()) {
            l.onTrackEnded(currentTrackId);
        }
    }

    private boolean advanceNativeQueue(int delta, boolean viaAutoMix) {
        QueueEntry nextEntry = null;
        if (delta > 0 && plannedNextEntry != null && !plannedNextEntry.id.equals(currentTrackId)) {
            nextEntry = plannedNextEntry;
        } else {
            synchronized (STATIC_QUEUE_LOCK) {
                int size = staticQueue.size();
                if (size == 0) return false;

                int currentIdx = -1;
                for (int i = 0; i < size; i++) {
                    if (staticQueue.get(i).id.equals(currentTrackId)) {
                        currentIdx = i;
                        break;
                    }
                }

                if (delta > 0 && staticShuffleEnabled && size > 1) {
                    int pick = currentIdx;
                    for (int tries = 0; tries < 6 && pick == currentIdx; tries++) {
                        pick = random.nextInt(size);
                    }
                    nextEntry = staticQueue.get(pick);
                } else if (delta > 0) {
                    int nextIdx = currentIdx + 1;
                    if (nextIdx >= size) {
                        if ("all".equals(staticRepeatMode)) {
                            nextIdx = 0;
                        } else {
                            return false;
                        }
                    }
                    nextEntry = staticQueue.get(nextIdx);
                } else {
                    int prevIdx = (currentIdx <= 0 ? size - 1 : currentIdx - 1);
                    nextEntry = staticQueue.get(prevIdx);
                }
            }
        }

        if (nextEntry == null) return false;

        plannedNextEntry = null;
        isTransitioningTrack = true;
        automixPendingFadeIn = viaAutoMix;
        if (viaAutoMix) {
            automixActive = true;
            automixPhase = "in";
            automixNextTitle = nextEntry.title;
        } else {
            resetAutoMixVisualsAndVolume();
        }

        acquirePowerLocks();
        final QueueEntry target = nextEntry;
        PlaybackEventListener l = listener;
        if (l != null) {
            l.onTrackChanged(target.id);
        }
        playTrackInternal(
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
            currentQuality,
            viaAutoMix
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
        playTrackInternal(
            trackId,
            videoId,
            directUrl,
            localUri,
            title,
            artist,
            album,
            coverUrl,
            startPositionMs,
            autoPlay,
            quality,
            false
        );
    }

    private void playTrackInternal(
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
        String quality,
        boolean preserveAutoMixFadeIn
    ) {
        final int gen = ++loadGeneration;
        isTransitioningTrack = true;
        currentTrackId = trackId == null ? "" : trackId;
        currentVideoId = videoId == null ? "" : videoId;
        currentTitle = (title != null && !title.isEmpty()) ? title : "APU Music";
        currentArtist = (artist != null && !artist.isEmpty()) ? artist : "Unknown Artist";
        currentQuality = (quality == null || quality.isEmpty()) ? staticQuality : quality;
        retryCountForTrack = 0;
        preloadedForTrackId = "";
        automixTriggeredForTrackId = "";
        plannedNextEntry = null;

        if (!preserveAutoMixFadeIn) {
            mainHandler.post(() -> {
                if (gen != loadGeneration) return;
                resetAutoMixVisualsAndVolume();
                // Cut old song audio immediately on manual skip so Next/Prev feels crisp & zero-lag!
                if (exoPlayer != null && exoPlayer.isPlaying()) {
                    exoPlayer.pause();
                }
            });
        }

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

                // 4. YouTube / YouTube Music videoId -> Native NewPipeExtractor resolution (0ms hit when pre-resolved!)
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

                if (gen != loadGeneration) return;

                final Uri finalUri = playableUri;
                // START AUDIO IMMEDIATELY! Do NOT block playback waiting for cover art JPEG download!
                mainHandler.post(() -> {
                    if (gen != loadGeneration || exoPlayer == null) return;
                    MediaMetadata.Builder metaBuilder = new MediaMetadata.Builder()
                        .setTitle(currentTitle)
                        .setArtist(currentArtist)
                        .setAlbumTitle(album != null ? album : "APU Music");
                    if (coverUrl != null && coverUrl.startsWith("http")) {
                        metaBuilder.setArtworkUri(Uri.parse(coverUrl));
                    }

                    MediaItem item = new MediaItem.Builder()
                        .setMediaId(currentTrackId)
                        .setUri(finalUri)
                        .setMediaMetadata(metaBuilder.build())
                        .build();

                    if (automixPendingFadeIn) {
                        exoPlayer.setVolume(Math.max(0.06f, userVolume * 0.12f));
                    } else {
                        exoPlayer.setVolume(userVolume);
                    }

                    exoPlayer.setMediaItem(item);
                    if (startPositionMs > 0) {
                        exoPlayer.seekTo(startPositionMs);
                    }
                    exoPlayer.prepare();
                    exoPlayer.setPlayWhenReady(autoPlay);
                    promoteToForeground();
                    emitState();
                    // Proactively pre-resolve the next 2 tracks immediately for zero-lag subsequent skips!
                    scheduleImmediateUpcomingPreload(400L);
                });

                // Load & safely downscale cover art asynchronously AFTER audio playback has already begun
                if (coverUrl != null && !coverUrl.isEmpty()) {
                    artworkExecutor.execute(() -> {
                        if (gen != loadGeneration) return;
                        byte[] artBytes = fetchArtworkBytes(coverUrl);
                        Bitmap artBmp = decodeScaledArtwork(artBytes, 384);
                        if (gen != loadGeneration || artBmp == null) return;
                        mainHandler.post(() -> {
                            if (gen != loadGeneration) return;
                            currentArtBitmap = artBmp;
                            updateForegroundNotificationIfActive();
                            ApuMusicWidgetProvider.updateAllWidgets(
                                ApuPlaybackService.this,
                                currentTitle,
                                currentArtist,
                                exoPlayer != null && (exoPlayer.isPlaying() || exoPlayer.getPlayWhenReady()),
                                currentArtBitmap
                            );
                        });
                    });
                }
            } catch (Exception e) {
                Log.e(TAG, "Failed to resolve & play track: " + e.getMessage(), e);
                if (gen != loadGeneration) return;
                // Auto-advance if this track failed while screen is off instead of stopping!
                if (hasAnotherTrackToPlay() && advanceNativeQueue(1, false)) {
                    return;
                }
                isTransitioningTrack = false;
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
        isTransitioningTrack = true;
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
                if (hasAnotherTrackToPlay() && advanceNativeQueue(1, false)) {
                    return;
                }
                isTransitioningTrack = false;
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
        } catch (Throwable ignored) {}
        return null;
    }

    private Bitmap decodeScaledArtwork(byte[] bytes, int maxDimPx) {
        if (bytes == null || bytes.length == 0) return null;
        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
            int inSample = 1;
            int maxSrc = Math.max(bounds.outWidth, bounds.outHeight);
            while (maxSrc / inSample > maxDimPx * 2) {
                inSample *= 2;
            }
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = Math.max(1, inSample);
            opts.inPreferredConfig = Bitmap.Config.RGB_565;
            Bitmap decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
            if (decoded == null) return null;
            int w = decoded.getWidth();
            int h = decoded.getHeight();
            if (w > maxDimPx || h > maxDimPx) {
                float scale = Math.min((float) maxDimPx / w, (float) maxDimPx / h);
                int nw = Math.max(1, Math.round(w * scale));
                int nh = Math.max(1, Math.round(h * scale));
                Bitmap scaled = Bitmap.createScaledBitmap(decoded, nw, nh, true);
                if (scaled != decoded) {
                    decoded.recycle();
                }
                return scaled;
            }
            return decoded;
        } catch (Throwable ignored) {
            return null;
        }
    }

    public void pause() {
        mainHandler.post(() -> {
            isTransitioningTrack = false;
            resetAutoMixVisualsAndVolume();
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
                exoPlayer.setVolume(userVolume);
                exoPlayer.play();
                emitState();
            }
        });
    }

    public void stopPlayback() {
        mainHandler.post(() -> {
            isTransitioningTrack = false;
            resetAutoMixVisualsAndVolume();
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
            resetAutoMixVisualsAndVolume();
            if (exoPlayer != null) {
                exoPlayer.seekTo(Math.max(0, positionMs));
                emitState();
            }
        });
    }

    public void setVolume(float vol) {
        userVolume = Math.max(0f, Math.min(1f, vol));
        mainHandler.post(() -> {
            if (exoPlayer != null && !automixActive) {
                exoPlayer.setVolume(userVolume);
            }
        });
    }

    public void setPlaybackSpeed(float speed) {
        final float clamped = Math.max(0.5f, Math.min(2.0f, speed));
        cachedPlaybackSpeed = clamped;
        mainHandler.post(() -> {
            try {
                if (exoPlayer != null) {
                    exoPlayer.setPlaybackParameters(new PlaybackParameters(clamped));
                }
            } catch (Throwable ignored) {}
        });
    }

    public void setSkipSilence(boolean enabled) {
        mainHandler.post(() -> {
            try {
                if (exoPlayer != null) {
                    exoPlayer.setSkipSilenceEnabled(enabled);
                }
            } catch (Throwable ignored) {}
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
        } catch (Throwable e) {
            hardwareEq = null;
            Log.w(TAG, "Hardware Equalizer unavailable: " + e.getMessage());
        }
        try {
            bassBoost = new BassBoost(0, sessionId);
        } catch (Throwable e) {
            bassBoost = null;
        }
        try {
            loudnessEnhancer = new LoudnessEnhancer(sessionId);
        } catch (Throwable e) {
            loudnessEnhancer = null;
        }
        syncHardwareAudioEffects();
    }

    private void syncHardwareAudioEffects() {
        try {
            if (hardwareEq != null) {
                hardwareEq.setEnabled(eqEnabled);
                short numBands = hardwareEq.getNumberOfBands();
                short[] range = hardwareEq.getBandLevelRange();
                if (range != null && range.length >= 2) {
                    short minMb = range[0];
                    short maxMb = range[1];
                    for (short b = 0; b < numBands; b++) {
                        int idx = Math.min(pendingEqGains.length - 1, (b * pendingEqGains.length) / Math.max(1, numBands));
                        short targetMb = (short) Math.max(minMb, Math.min(maxMb, Math.round(pendingEqGains[idx] * 100.0)));
                        hardwareEq.setBandLevel(b, targetMb);
                    }
                }
            }
        } catch (Throwable ignored) {}
        try {
            if (bassBoost != null && bassBoost.getStrengthSupported()) {
                bassBoost.setEnabled(eqEnabled && pendingBassBoost > 0);
                bassBoost.setStrength((short) pendingBassBoost);
            }
        } catch (Throwable ignored) {}
        try {
            if (loudnessEnhancer != null) {
                int targetGainMb = (int) Math.round(pendingLoudnessDb * 100.0);
                loudnessEnhancer.setEnabled(eqEnabled && targetGainMb != 0);
                loudnessEnhancer.setTargetGain(targetGainMb);
            }
        } catch (Throwable ignored) {}
    }

    private void releaseAudioEffects() {
        try { if (hardwareEq != null) hardwareEq.release(); } catch (Throwable ignored) {}
        try { if (bassBoost != null) bassBoost.release(); } catch (Throwable ignored) {}
        try { if (loudnessEnhancer != null) loudnessEnhancer.release(); } catch (Throwable ignored) {}
        hardwareEq = null;
        bassBoost = null;
        loudnessEnhancer = null;
    }

    private void syncCachedStateOnMainThread() {
        if (exoPlayer == null) return;
        try {
            boolean playing = exoPlayer.isPlaying();
            boolean buffering = exoPlayer.getPlaybackState() == Player.STATE_BUFFERING;
            double pos = Math.max(0.0, exoPlayer.getCurrentPosition() / 1000.0);
            long rawDur = exoPlayer.getDuration();
            double dur = rawDur == C.TIME_UNSET ? 0.0 : Math.max(0.0, rawDur / 1000.0);
            cachedIsPlaying = playing;
            cachedIsBuffering = buffering;
            cachedPositionSec = pos;
            cachedDurationSec = dur;
            cachedPositionAtElapsedMs = SystemClock.elapsedRealtime();
        } catch (Throwable ignored) {}
    }

    // Thread-safe getters (safe to call from CapacitorPlugins background thread, Widgets, Receivers & MainActivity!)
    public boolean isPlaying() {
        return cachedIsPlaying;
    }

    public double getPositionSec() {
        double base = cachedPositionSec;
        if (cachedIsPlaying && cachedPositionAtElapsedMs > 0L) {
            double deltaSec = Math.max(0.0, (SystemClock.elapsedRealtime() - cachedPositionAtElapsedMs) / 1000.0) * cachedPlaybackSpeed;
            double estimated = base + deltaSec;
            double dur = cachedDurationSec;
            return dur > 0.0 ? Math.min(dur, estimated) : estimated;
        }
        return base;
    }

    public double getDurationSec() {
        return cachedDurationSec;
    }

    public String getCurrentTrackId() {
        return currentTrackId;
    }

    public String getCurrentTitle() {
        return currentTitle;
    }

    public String getCurrentArtist() {
        return currentArtist;
    }

    public Bitmap getCurrentArtBitmap() {
        Bitmap bmp = currentArtBitmap;
        return (bmp != null && !bmp.isRecycled()) ? bmp : null;
    }

    public boolean isBuffering() {
        return cachedIsBuffering;
    }

    public void emitStateNow() {
        mainHandler.post(() -> {
            syncCachedStateOnMainThread();
            emitState();
        });
    }

    private void emitState() {
        syncCachedStateOnMainThread();
        PlaybackEventListener l = listener;
        if (l == null || exoPlayer == null) return;
        try {
            l.onPlaybackUpdate(
                cachedIsPlaying,
                cachedIsBuffering,
                cachedPositionSec,
                cachedDurationSec,
                currentTrackId,
                automixActive,
                automixPhase,
                automixNextTitle
            );
        } catch (Throwable t) {
            Log.w(TAG, "emitState listener guard: " + t.getMessage());
        }
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacks(progressTicker);
        isTransitioningTrack = false;
        cachedIsPlaying = false;
        cachedIsBuffering = false;
        releasePowerLocks();
        releaseAudioEffects();
        try {
            if (mediaSession != null) {
                mediaSession.release();
                mediaSession = null;
            }
        } catch (Throwable ignored) {}
        try {
            if (exoPlayer != null) {
                exoPlayer.release();
                exoPlayer = null;
            }
        } catch (Throwable ignored) {}
        try {
            artworkExecutor.shutdownNow();
            preloadExecutor.shutdownNow();
        } catch (Throwable ignored) {}
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.onDestroy();
    }
}
