package com.apumusic.app;

import android.content.Intent;
import android.media.audiofx.BassBoost;
import android.media.audiofx.Equalizer;
import android.media.audiofx.LoudnessEnhancer;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import androidx.annotation.Nullable;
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
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import okhttp3.Request;
import okhttp3.Response;

/**
 * Full-fledged AndroidX Media3 (ExoPlayer) Foreground Playback Service for APU Music.
 * Powers background & lock-screen playback, Android Media Notification + Bluetooth controls,
 * NewPipeExtractor YouTube audio playback, Offline file playback, Local MediaStore playback,
 * built-in Skip Silence, and Android Hardware Equalizer / BassBoost / LoudnessEnhancer!
 */
@UnstableApi
public class ApuPlaybackService extends MediaSessionService {
    private static final String TAG = "ApuPlaybackService";

    public interface PlaybackEventListener {
        void onPlaybackUpdate(boolean isPlaying, boolean isBuffering, double positionSec, double durationSec, String trackId);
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

    private Equalizer hardwareEq;
    private BassBoost bassBoost;
    private LoudnessEnhancer loudnessEnhancer;

    private double[] pendingEqGains = new double[15];
    private boolean eqEnabled = true;
    private int pendingBassBoost = 0;
    private double pendingLoudnessDb = 0.0;

    private volatile String currentTrackId = "";
    private volatile String currentVideoId = "";
    private volatile String currentQuality = "high";
    private volatile boolean retriedOnceForTrack = false;
    private volatile int loadGeneration = 0;

    private final Runnable progressTicker = new Runnable() {
        @Override
        public void run() {
            if (exoPlayer != null) {
                emitState();
            }
            mainHandler.postDelayed(this, 500);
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
                emitState();
            }

            @Override
            public void onPlaybackStateChanged(int playbackState) {
                emitState();
                if (playbackState == Player.STATE_ENDED) {
                    PlaybackEventListener l = listener;
                    if (l != null && !currentTrackId.isEmpty()) {
                        l.onTrackEnded(currentTrackId);
                    }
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
                PlaybackEventListener l = listener;
                if (l != null) l.onNextRequested();
            }

            @Override
            public void seekToNextMediaItem() {
                PlaybackEventListener l = listener;
                if (l != null) l.onNextRequested();
            }

            @Override
            public void seekToPrevious() {
                if (exoPlayer.getCurrentPosition() > 3500) {
                    exoPlayer.seekTo(0);
                    return;
                }
                PlaybackEventListener l = listener;
                if (l != null) l.onPrevRequested();
            }

            @Override
            public void seekToPreviousMediaItem() {
                seekToPrevious();
            }
        };

        mediaSession = new MediaSession.Builder(this, sessionPlayer).build();
        mainHandler.post(progressTicker);
    }

    @Nullable
    @Override
    public MediaSession onGetSession(MediaSession.ControllerInfo controllerInfo) {
        return mediaSession;
    }

    @Override
    public int onStartCommand(@Nullable Intent intent, int flags, int startId) {
        super.onStartCommand(intent, flags, startId);
        return START_STICKY;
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
        currentQuality = (quality == null || quality.isEmpty()) ? "high" : quality;
        retriedOnceForTrack = false;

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

                if (gen != loadGeneration) return;

                final Uri finalUri = playableUri;
                mainHandler.post(() -> {
                    if (gen != loadGeneration || exoPlayer == null) return;
                    MediaMetadata.Builder metaBuilder = new MediaMetadata.Builder()
                        .setTitle(title != null ? title : "APU Music")
                        .setArtist(artist != null ? artist : "Unknown Artist")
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
                });
            } catch (Exception e) {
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
                emitState();
            }
        });
    }

    public void resume() {
        mainHandler.post(() -> {
            if (exoPlayer != null) {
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
