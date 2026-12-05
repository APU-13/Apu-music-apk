import React, { useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ArrowDown,
  ArrowUp,
  AudioLines,
  Check,
  ChevronDown,
  Clock,
  Disc3,
  Download,
  Film,
  Gauge,
  Heart,
  History,
  ListMusic,
  Loader2,
  MessageSquareQuote,
  Mic,
  Moon,
  Music2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Repeat,
  Repeat1,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AudioQualityTier,
  BitChordPreferences,
  LyricStyle,
  ScrobbleEntry,
  Track,
} from '../types/music';
import type { AlbumPalette } from '../utils/albumTheme';
import { apiUrl } from '../utils/apiBase';
import { hasNativeAndroidEngine, nativeResolveVideoStream } from '../utils/nativeBridge';

export type NowPlayingPanelMode = 'player' | 'lyrics' | 'queue';

interface NowPlayingViewProps {
  isOpen: boolean;
  initialPanel?: NowPlayingPanelMode;
  onClose: () => void;
  track: Track;
  albumPalette?: AlbumPalette;
  queueTracks: Track[];
  scrobbleHistory: ScrobbleEntry[];
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  isLiked: boolean;
  isArtistFavorited: boolean;
  isDownloaded: boolean;
  isDownloading: boolean;
  downloadedQuality?: AudioQualityTier;
  shuffle: boolean;
  repeatMode: 'off' | 'all' | 'one';
  lyricStyle: LyricStyle;
  playbackSpeed: number;
  showVideoCanvas: boolean;
  isLoadingLyrics: boolean;
  sleepRemainingSec: number | null;
  prefs: BitChordPreferences;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (sec: number) => void;
  onChangeVolume: (vol: number) => void;
  onToggleMute: () => void;
  onToggleLike: () => void;
  onToggleFavoriteArtist: () => void;
  onDownloadWithQuality: (quality: AudioQualityTier) => void;
  onRemoveDownload: () => void;
  onSelectStreamQuality?: (quality: AudioQualityTier) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onChangeLyricStyle: (style: LyricStyle) => void;
  onCycleSpeed: () => void;
  onToggleVideoCanvas: () => void;
  onSetVideoCanvas?: (enabled: boolean) => void;
  onFetchLiveLyrics: () => void;
  onPlayFromQueue: (trackId: string) => void;
  onRemoveFromQueue: (trackId: string) => void;
  onMoveQueueItem: (fromIdx: number, toIdx: number) => void;
  onOpenSleepTimer: () => void;
  onOpenEq: () => void;
  onOpenShare: () => void;
  onOpenVoice: () => void;
  onOpenJam?: () => void;
}

function fmt(sec: number): string {
  const safe = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

function estimateMb(durationSec: number, tier: AudioQualityTier): string {
  const d = Math.max(60, durationSec || 210);
  const kbps =
    tier === 'lossless' ? 920 : tier === 'high' ? 256 : tier === 'medium' ? 160 : 80;
  const mb = (d * kbps) / 8192;
  return `${mb.toFixed(1)} MB`;
}

const DOWNLOAD_TIERS: Array<{
  id: AudioQualityTier;
  label: string;
  spec: string;
  tagline: string;
}> = [
  {
    id: 'lossless',
    label: 'Lossless',
    spec: '24-bit FLAC / Master Opus',
    tagline: 'Studio master fidelity — highest bitrate stream available',
  },
  {
    id: 'high',
    label: 'High',
    spec: '256 kbps AAC / Opus',
    tagline: 'Transparent audiophile quality for headphones',
  },
  {
    id: 'medium',
    label: 'Medium',
    spec: '160 kbps Opus',
    tagline: 'Balanced clarity and phone storage footprint',
  },
  {
    id: 'low',
    label: 'Low',
    spec: '96 kbps Data Saver',
    tagline: 'Fastest downloads, minimal storage usage',
  },
];

export const NowPlayingView: React.FC<NowPlayingViewProps> = ({
  isOpen,
  initialPanel = 'player',
  onClose,
  track,
  albumPalette,
  queueTracks,
  scrobbleHistory,
  isPlaying,
  currentTime,
  duration,
  volume,
  muted,
  isLiked,
  isArtistFavorited,
  isDownloaded,
  isDownloading,
  downloadedQuality,
  shuffle,
  repeatMode,
  lyricStyle,
  playbackSpeed,
  showVideoCanvas,
  isLoadingLyrics,
  sleepRemainingSec,
  prefs,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onChangeVolume,
  onToggleMute,
  onToggleLike,
  onToggleFavoriteArtist,
  onDownloadWithQuality,
  onRemoveDownload,
  onSelectStreamQuality,
  onToggleShuffle,
  onCycleRepeat,
  onChangeLyricStyle,
  onCycleSpeed,
  onToggleVideoCanvas,
  onSetVideoCanvas,
  onFetchLiveLyrics,
  onPlayFromQueue,
  onRemoveFromQueue,
  onMoveQueueItem,
  onOpenSleepTimer,
  onOpenEq,
  onOpenShare,
  onOpenVoice,
  onOpenJam,
}) => {
  const [panel, setPanel] = useState<NowPlayingPanelMode>(initialPanel);
  const [queueSubTab, setQueueSubTab] = useState<'upnext' | 'history'>('upnext');
  const [downloadSheetOpen, setDownloadSheetOpen] = useState(false);
  const [qualitySheetOpen, setQualitySheetOpen] = useState(false);

  // Animated Cover Art (Motion HLS .m3u8) state
  const [motionCoverUrl, setMotionCoverUrl] = useState<string | null>(null);
  const [motionReady, setMotionReady] = useState(false);
  const motionVideoRef = useRef<HTMLVideoElement | null>(null);

  // Native Android Playable Music Video inside Album Cover state
  const [nativeVideoUrl, setNativeVideoUrl] = useState<string | null>(null);
  const [nativeVideoLoading, setNativeVideoLoading] = useState(false);
  const [nativeVideoRes, setNativeVideoRes] = useState<string>('');
  const [nativeVideoError, setNativeVideoError] = useState<string | null>(null);
  const nativeVideoRef = useRef<HTMLVideoElement | null>(null);

  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const dragIdxRef = useRef<number | null>(null);

  const isNativeApk = hasNativeAndroidEngine();
  const isYouTube = track.source === 'youtube' && Boolean(track.youtubeVideoId);

  useEffect(() => {
    if (isOpen) {
      setPanel(initialPanel);
    } else {
      setDownloadSheetOpen(false);
      setQualitySheetOpen(false);
    }
  }, [isOpen, initialPanel]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (downloadSheetOpen) setDownloadSheetOpen(false);
        else if (qualitySheetOpen) setQualitySheetOpen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, downloadSheetOpen, qualitySheetOpen, onClose]);

  // 1. Fetch BitChord Apple Music Motion Artwork (.m3u8) for animated album cover
  useEffect(() => {
    setMotionCoverUrl(null);
    setMotionReady(false);
    if (!isOpen || !prefs.animatedCoverArt || prefs.reduceAnimation) return;

    const controller = new AbortController();
    const params = new URLSearchParams({
      title: track.title,
      artist: track.artist,
      album: track.album || '',
    });

    void fetch(apiUrl(`/api/canvas/apple?${params.toString()}`), {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data || controller.signal.aborted) return;
        const chosen = prefs.fullScreenCoverArt
          ? data.portraitUrl || data.videoUrl
          : data.videoUrl || data.portraitUrl;
        if (typeof chosen === 'string' && chosen.startsWith('http')) {
          setMotionCoverUrl(chosen);
        }
      })
      .catch(() => {
        // Silent graceful fallback to static album cover
      });

    return () => controller.abort();
  }, [
    isOpen,
    track.id,
    track.title,
    track.artist,
    track.album,
    prefs.animatedCoverArt,
    prefs.fullScreenCoverArt,
    prefs.reduceAnimation,
  ]);

  // Attach HLS.js to Motion Artwork <video>
  useEffect(() => {
    const videoEl = motionVideoRef.current;
    if (!videoEl || !motionCoverUrl || showVideoCanvas || !isOpen) {
      setMotionReady(false);
      return;
    }

    let hls: Hls | null = null;
    const onPlaying = () => setMotionReady(true);
    videoEl.addEventListener('playing', onPlaying);

    if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
      videoEl.src = motionCoverUrl;
      if (isPlaying) void videoEl.play().catch(() => {});
    } else if (Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        startLevel: -1,
      });
      hls.loadSource(motionCoverUrl);
      hls.attachMedia(videoEl);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (isPlaying) void videoEl.play().catch(() => {});
      });
      hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (data.fatal) {
          setMotionReady(false);
          hls?.destroy();
        }
      });
    }

    return () => {
      videoEl.removeEventListener('playing', onPlaying);
      if (hls) {
        hls.destroy();
      } else {
        videoEl.removeAttribute('src');
        videoEl.load();
      }
    };
  }, [motionCoverUrl, showVideoCanvas, isOpen]);

  // Pause/Resume Motion Artwork cleanly with music playback
  useEffect(() => {
    const v = motionVideoRef.current;
    if (!v || !motionCoverUrl || showVideoCanvas) return;
    if (isPlaying) {
      void v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, [isPlaying, motionCoverUrl, showVideoCanvas]);

  // 2. On Android APK: Resolve real playable MP4 Music Video when Video mode is enabled!
  useEffect(() => {
    setNativeVideoUrl(null);
    setNativeVideoRes('');
    setNativeVideoError(null);

    if (!isOpen || !showVideoCanvas || !isNativeApk || !isYouTube || !track.youtubeVideoId) {
      setNativeVideoLoading(false);
      return;
    }

    let cancelled = false;
    setNativeVideoLoading(true);

    void nativeResolveVideoStream(track.youtubeVideoId)
      .then((res) => {
        if (cancelled) return;
        if (res?.url) {
          setNativeVideoUrl(res.url);
          setNativeVideoRes(res.resolution || '720p');
        } else {
          setNativeVideoError('Video stream unavailable for this audio-only track.');
        }
      })
      .catch(() => {
        if (!cancelled) setNativeVideoError('Could not load music video stream.');
      })
      .finally(() => {
        if (!cancelled) setNativeVideoLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, showVideoCanvas, isNativeApk, isYouTube, track.youtubeVideoId]);

  // Sync Native APK Music Video <video> play/pause & timestamp tightly to Media3 ExoPlayer!
  useEffect(() => {
    const v = nativeVideoRef.current;
    if (!v || !nativeVideoUrl || !showVideoCanvas) return;
    v.muted = true; // Audio stays on Native Media3 ExoPlayer with EQ & lock screen!
    v.playbackRate = playbackSpeed;
    if (isPlaying) {
      if (v.paused) void v.play().catch(() => {});
    } else {
      if (!v.paused) v.pause();
    }
  }, [isPlaying, nativeVideoUrl, showVideoCanvas, playbackSpeed]);

  useEffect(() => {
    const v = nativeVideoRef.current;
    if (!v || !nativeVideoUrl || !showVideoCanvas) return;
    if (v.readyState >= 1 && Math.abs(v.currentTime - currentTime) > 0.75) {
      try {
        v.currentTime = currentTime;
      } catch {
        // ignore seek before metadata
      }
    }
  }, [currentTime, nativeVideoUrl, showVideoCanvas]);

  // Active lyric line calculation
  const activeLyricIndex = useMemo(() => {
    if (!track.lyrics || track.lyrics.length === 0) return -1;
    let idx = 0;
    for (let i = 0; i < track.lyrics.length; i++) {
      if (currentTime >= track.lyrics[i].time - 0.15) idx = i;
      else break;
    }
    return idx;
  }, [track.lyrics, currentTime]);

  useEffect(() => {
    if (panel === 'lyrics' && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({
        behavior: prefs.reduceAnimation ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  }, [activeLyricIndex, panel, prefs.reduceAnimation]);

  if (!isOpen) return null;

  const progressPct = Math.min(100, (currentTime / Math.max(1, duration)) * 100);
  const currentQueueIdx = queueTracks.findIndex((t) => t.id === track.id);
  const upcomingTracks = currentQueueIdx >= 0 ? queueTracks.slice(currentQueueIdx + 1) : queueTracks;
  const activeLyricText =
    activeLyricIndex >= 0 && track.lyrics[activeLyricIndex]
      ? track.lyrics[activeLyricIndex].text
      : '';

  const showMotionCover =
    Boolean(motionCoverUrl) && !showVideoCanvas && prefs.animatedCoverArt && !prefs.reduceAnimation;

  const handleSelectVideoMode = (wantVideo: boolean) => {
    if (onSetVideoCanvas) {
      onSetVideoCanvas(wantVideo);
    } else if (wantVideo !== showVideoCanvas) {
      onToggleVideoCanvas();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Now Playing"
      className="fixed inset-0 z-50 flex flex-col bg-[#08080a] text-white overflow-hidden select-none"
    >
      {/* Dynamic Album-Color Ambient Backdrop (60fps GPU-friendly blur & dual radial gradient) */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden apu-gpu-layer" aria-hidden="true">
        {(() => {
          const primaryRgb = albumPalette?.accentRgb ?? track.accentRgb ?? '250, 36, 60';
          const secondaryRgb = albumPalette?.secondaryRgb ?? '168, 85, 247';
          const deepBg = albumPalette?.deepBgHex ?? '#09090b';
          if (prefs.playerTheme === 'legacy') {
            return (
              <div
                className="absolute inset-0 transition-all duration-1000"
                style={{
                  background: `radial-gradient(circle at 25% 18%, rgba(${primaryRgb}, 0.56), transparent 56%), radial-gradient(circle at 82% 80%, rgba(${secondaryRgb}, 0.36), transparent 54%), ${deepBg}`,
                }}
              />
            );
          }
          return (
            <>
              <img
                src={track.coverUrl}
                alt=""
                referrerPolicy="no-referrer"
                className={`w-full h-full object-cover ${
                  prefs.playerTheme === 'simple' || prefs.reduceDynamicBlur
                    ? 'scale-110 blur-[18px] opacity-30'
                    : 'scale-115 blur-[26px] opacity-38'
                } saturate-150 will-change-transform transition-opacity duration-700`}
              />
              {!prefs.disableBlendEffects && (
                <div
                  className="absolute inset-0 transition-all duration-1000"
                  style={{
                    background: `radial-gradient(circle at 28% 16%, rgba(${primaryRgb}, 0.44), transparent 56%), radial-gradient(circle at 82% 76%, rgba(${secondaryRgb}, 0.28), transparent 54%), linear-gradient(180deg, rgba(10,10,12,0.45) 0%, rgba(8,8,10,0.84) 64%, rgba(8,8,10,0.96) 100%)`,
                  }}
                />
              )}
            </>
          );
        })()}
      </div>

      {/* Top Bar: Dismiss Handle, Song/Video Switcher or Mode Switcher, Utility Actions */}
      <header className="relative z-10 flex items-center justify-between gap-2 px-4 sm:px-8 pt-4 pb-2 shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] min-w-[44px] rounded-full bg-white/10 hover:bg-white/15 backdrop-blur-md flex items-center justify-center transition-colors shrink-0"
          aria-label="Minimize Now Playing"
        >
          <ChevronDown className="w-5 h-5" />
        </button>

        {/* Center Segmented Mode Switcher: Player | Lyrics | Up Next */}
        <div className="flex items-center gap-1 p-1 rounded-2xl bg-white/10 backdrop-blur-md border border-white/10">
          {(
            [
              { id: 'player', label: 'Player', icon: Disc3 },
              { id: 'lyrics', label: 'Lyrics', icon: MessageSquareQuote },
              { id: 'queue', label: 'Up Next', icon: ListMusic },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = panel === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPanel(tab.id)}
                className={`min-h-[34px] px-3 sm:px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                  active
                    ? 'bg-white text-black shadow-sm'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setDownloadSheetOpen(true)}
            className={`min-h-[44px] min-w-[44px] rounded-full backdrop-blur-md flex items-center justify-center transition-colors ${
              isDownloaded
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                : 'bg-white/10 hover:bg-white/15 text-white'
            }`}
            aria-label="Download track quality options"
            title={isDownloaded ? 'Downloaded · Tap for quality options' : 'Download track'}
          >
            {isDownloading ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#fa2d48]" />
            ) : isDownloaded ? (
              <Check className="w-4 h-4" />
            ) : (
              <Download className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenShare}
            className="min-h-[44px] min-w-[44px] rounded-full bg-white/10 hover:bg-white/15 backdrop-blur-md flex items-center justify-center transition-colors"
            aria-label="Share track"
          >
            <Share2 className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="relative z-10 flex-1 overflow-y-auto px-5 sm:px-8 pb-8 flex flex-col">
        {/* PANEL 1: BITCHORD / APPLE MUSIC PLAYER VIEW */}
        {panel === 'player' && (
          <div className="flex-1 flex flex-col justify-between max-w-xl w-full mx-auto py-1 sm:py-3 gap-4 sm:gap-5">
            {/* BitChord Song ↔ Video Switcher right above Album Photo */}
            {isYouTube && (
              <div className="flex items-center justify-center">
                <div className="inline-flex items-center p-0.5 rounded-xl bg-white/10 backdrop-blur-md border border-white/10">
                  <button
                    type="button"
                    onClick={() => handleSelectVideoMode(false)}
                    className={`min-h-[30px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                      !showVideoCanvas
                        ? 'bg-white text-black shadow-sm'
                        : 'text-white/75 hover:text-white'
                    }`}
                  >
                    <Music2 className="w-3.5 h-3.5" />
                    Song
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectVideoMode(true)}
                    className={`min-h-[30px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                      showVideoCanvas
                        ? 'apu-accent-bg text-white shadow-sm'
                        : 'text-white/75 hover:text-white'
                    }`}
                  >
                    <Film className="w-3.5 h-3.5" />
                    Video
                  </button>
                </div>
              </div>
            )}

            {/* PLAYABLE VIDEO / ANIMATED MOTION ALBUM COVER FRAME */}
            <div className="flex-1 flex items-center justify-center min-h-[220px]">
              {showVideoCanvas && isYouTube ? (
                /* Playable Music Video inside the Album Cover Frame! */
                isNativeApk ? (
                  <div
                    onClick={onTogglePlay}
                    className={`relative w-full overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.72)] border border-white/15 bg-black cursor-pointer group ${
                      prefs.fullScreenCoverArt
                        ? 'max-w-[400px] aspect-[4/5] rounded-3xl'
                        : 'max-w-[420px] aspect-square sm:aspect-video rounded-3xl'
                    }`}
                  >
                    {/* Base cover art while video resolves */}
                    <img
                      src={track.coverUrl}
                      alt={track.title}
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover opacity-55"
                    />
                    {nativeVideoUrl && (
                      <video
                        ref={nativeVideoRef}
                        src={nativeVideoUrl}
                        muted
                        playsInline
                        autoPlay={isPlaying}
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    )}
                    {nativeVideoLoading && (
                      <div className="absolute inset-0 bg-black/55 backdrop-blur-sm flex flex-col items-center justify-center gap-2 text-xs text-white/85">
                        <Loader2 className="w-6 h-6 animate-spin text-[#fa2d48]" />
                        <span>Loading Music Video...</span>
                      </div>
                    )}
                    {nativeVideoError && !nativeVideoLoading && (
                      <div className="absolute inset-0 bg-black/65 backdrop-blur-sm flex flex-col items-center justify-center gap-2.5 p-5 text-center">
                        <Film className="w-6 h-6 text-white/60" />
                        <p className="text-xs text-white/80">{nativeVideoError}</p>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectVideoMode(false);
                          }}
                          className="min-h-[34px] px-3.5 rounded-xl bg-white/15 text-xs font-semibold"
                        >
                          Back to Cover Art
                        </button>
                      </div>
                    )}
                    {/* Subtle Play/Pause feedback overlay */}
                    {!isPlaying && !nativeVideoLoading && !nativeVideoError && (
                      <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                        <div className="w-14 h-14 rounded-full bg-black/60 backdrop-blur-md flex items-center justify-center border border-white/20">
                          <Play className="w-6 h-6 fill-current ml-0.5" />
                        </div>
                      </div>
                    )}
                    {nativeVideoRes && !nativeVideoLoading && (
                      <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-black/60 backdrop-blur-md text-[11px] font-mono text-white/85">
                        Video · {nativeVideoRes}
                      </div>
                    )}
                  </div>
                ) : (
                  <div
                    id="apu-yt-stage-anchor"
                    className="w-full max-w-[440px] aspect-video rounded-3xl overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.65)] border border-white/15 bg-black/60 relative flex items-center justify-center"
                  >
                    <span className="text-xs text-white/50">Connecting Music Video...</span>
                  </div>
                )
              ) : (
                /* BitChord Animated Motion Cover (HLS .m3u8) + One-Tap Video Cover Toggle */
                <div
                  onClick={() => {
                    if (isYouTube) handleSelectVideoMode(true);
                    else onTogglePlay();
                  }}
                  className={`relative w-full overflow-hidden shadow-[0_28px_80px_rgba(0,0,0,0.72)] border border-white/15 bg-zinc-900 cursor-pointer group transition-transform duration-500 ${
                    prefs.fullScreenCoverArt
                      ? 'max-w-[390px] aspect-[4/5] rounded-3xl'
                      : 'max-w-[340px] sm:max-w-[380px] aspect-square rounded-3xl'
                  } ${
                    prefs.reduceAnimation
                      ? ''
                      : isPlaying
                      ? 'scale-100'
                      : 'scale-[0.94] opacity-95'
                  }`}
                >
                  {/* Base High-Res Album Photo (with subtle living motion when playing if no Apple HLS exists) */}
                  <img
                    src={track.coverUrl}
                    alt={`${track.title} album art`}
                    referrerPolicy="no-referrer"
                    className={`w-full h-full object-cover transition-transform duration-[4000ms] ease-out ${
                      isPlaying && !prefs.reduceAnimation && !motionReady
                        ? 'scale-[1.04]'
                        : 'scale-100'
                    }`}
                  />

                  {/* Live Apple Music Motion Artwork (.m3u8 HLS Video Layer) */}
                  {showMotionCover && (
                    <video
                      ref={motionVideoRef}
                      muted
                      loop
                      playsInline
                      autoPlay={isPlaying}
                      className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-700 ${
                        motionReady ? 'opacity-100' : 'opacity-0'
                      }`}
                    />
                  )}

                  {/* Subtle bottom gradient for clean interactive Video trigger */}
                  {isYouTube && (
                    <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/70 via-black/25 to-transparent flex items-end justify-between p-3.5">
                      <span className="text-[11px] font-medium text-white/80">
                        {motionReady ? 'Animated Cover' : 'Tap cover for Video'}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectVideoMode(true);
                        }}
                        className="min-h-[34px] px-3 rounded-xl bg-black/55 hover:bg-[#fa2d48] backdrop-blur-md border border-white/20 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors"
                        aria-label="Play music video inside cover"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        Video
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Track Title, Favorite Song, Artist + Favorite Artist & Live Lyric Peek */}
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h2
                    className={`text-xl sm:text-2xl font-bold tracking-tight truncate ${
                      prefs.fontStyle === 'editorial' ? 'font-serif' : 'font-display'
                    }`}
                  >
                    {track.title}
                  </h2>
                  <div className="flex items-center gap-2 mt-0.5 min-w-0">
                    <p className="text-sm sm:text-base text-white/75 truncate">
                      {track.artist}
                      {track.album && track.album !== 'YouTube Music' ? ` · ${track.album}` : ''}
                    </p>
                    <button
                      type="button"
                      onClick={onToggleFavoriteArtist}
                      className={`min-h-[28px] px-2 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 transition-colors ${
                        isArtistFavorited
                          ? 'bg-[#fa2d48]/25 text-[#ff5d73] border border-[#fa2d48]/40'
                          : 'bg-white/10 text-white/75 hover:text-white hover:bg-white/15'
                      }`}
                      aria-label={isArtistFavorited ? 'Remove artist from favorites' : 'Favorite artist'}
                      title={isArtistFavorited ? 'Favorited Artist' : 'Favorite Artist'}
                    >
                      {isArtistFavorited ? (
                        <UserCheck className="w-3 h-3" />
                      ) : (
                        <UserPlus className="w-3 h-3" />
                      )}
                      <span>{isArtistFavorited ? 'Artist Saved' : 'Follow'}</span>
                    </button>
                  </div>
                </div>

                {/* Quick Favorite Song & Download Quality Buttons */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={onToggleLike}
                    className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center transition-colors ${
                      isLiked
                        ? 'bg-[#fa2d48]/20 text-[#fa2d48]'
                        : 'bg-white/10 text-white/75 hover:text-white'
                    }`}
                    aria-label={isLiked ? 'Remove song from favorites' : 'Add song to favorites'}
                    title={isLiked ? 'Favorited Song' : 'Favorite Song'}
                  >
                    <Heart className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Optional BitChord Nerd Stats line */}
              {prefs.showNerdStats && (
                <p className="text-[11px] font-mono text-white/55 truncate">
                  {track.formatLabel} · Quality: {prefs.audioQualityWifi.toUpperCase()}
                  {downloadedQuality ? ` · Offline: ${downloadedQuality.toUpperCase()}` : ''} ·{' '}
                  {isNativeApk ? 'Media3 Native' : 'Web Audio'}
                </p>
              )}

              {/* Subtle 1-line synced lyric peek (tappable -> opens Lyrics panel) */}
              {prefs.syncedLyricsEnabled && !prefs.hideLyricsPreview && activeLyricText && (
                <button
                  type="button"
                  onClick={() => setPanel('lyrics')}
                  className="w-full text-left px-3.5 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.08] text-xs sm:text-sm text-white/85 truncate transition-colors"
                >
                  “{activeLyricText}”
                </button>
              )}
            </div>

            {/* Scrubber & Timestamps */}
            <div className="space-y-1.5">
              <div className="relative h-6 flex items-center">
                <div className="w-full h-1.5 rounded-full bg-white/20 overflow-hidden">
                  <div
                    className="h-full bg-white rounded-full transition-[width] duration-150 ease-linear"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, duration)}
                  step={0.1}
                  value={Math.min(currentTime, duration || 1)}
                  onChange={(e) => onSeek(Number(e.target.value))}
                  aria-label="Seek track timeline"
                  className="absolute inset-0 w-full opacity-0 cursor-pointer"
                />
              </div>
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-white/60">
                <span>{fmt(currentTime)}</span>
                <button
                  type="button"
                  onClick={() => setQualitySheetOpen(true)}
                  className="px-2.5 py-0.5 rounded-lg border border-white/15 bg-white/10 hover:bg-white/15 inline-flex items-center gap-1.5 text-[11px] font-sans font-semibold text-white/95 transition-colors max-w-[200px]"
                  aria-label="Select streaming audio quality"
                  title="Tap to switch audio quality"
                >
                  <AudioLines className="w-3 h-3 apu-accent-text shrink-0" />
                  <span className="truncate">
                    {DOWNLOAD_TIERS.find((t) => t.id === prefs.audioQualityWifi)?.label || 'Lossless'}
                    {isDownloaded
                      ? ` · Offline`
                      : prefs.audioQualityWifi === 'lossless'
                      ? ' · 24-bit'
                      : ''}
                  </span>
                </button>
                <span>
                  {prefs.showTotalDuration
                    ? fmt(duration)
                    : `-${fmt(Math.max(0, duration - currentTime))}`}
                </span>
              </div>
            </div>

            {/* Primary Transport Controls */}
            <div className="flex items-center justify-between gap-2 px-1">
              <button
                type="button"
                onClick={onToggleShuffle}
                className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center transition-colors ${
                  shuffle ? 'apu-accent-text' : 'text-white/60 hover:text-white'
                }`}
                aria-label="Toggle shuffle"
              >
                <Shuffle className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={onPrev}
                className="min-h-[48px] min-w-[48px] rounded-full flex items-center justify-center hover:bg-white/10 active:scale-95 transition-all"
                aria-label="Previous track"
              >
                <SkipBack className="w-7 h-7 fill-current" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                className="w-16 h-16 sm:w-[70px] sm:h-[70px] rounded-full bg-white text-black flex items-center justify-center shadow-2xl hover:scale-105 active:scale-95 transition-transform"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? (
                  <Pause className="w-7 h-7 fill-current" />
                ) : (
                  <Play className="w-7 h-7 fill-current ml-1" />
                )}
              </button>

              <button
                type="button"
                onClick={onNext}
                className="min-h-[48px] min-w-[48px] rounded-full flex items-center justify-center hover:bg-white/10 active:scale-95 transition-all"
                aria-label="Next track"
              >
                <SkipForward className="w-7 h-7 fill-current" />
              </button>

              <button
                type="button"
                onClick={onCycleRepeat}
                className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center transition-colors ${
                  repeatMode !== 'off' ? 'apu-accent-text' : 'text-white/60 hover:text-white'
                }`}
                aria-label={`Repeat mode ${repeatMode}`}
              >
                {repeatMode === 'one' ? <Repeat1 className="w-5 h-5" /> : <Repeat className="w-5 h-5" />}
              </button>
            </div>

            {/* Volume Slider (respects BitChord Hide Volume Bar toggle) */}
            {!prefs.hideVolumeBar && (
              <div className="flex items-center gap-3 px-1">
                <button
                  type="button"
                  onClick={onToggleMute}
                  className="text-white/65 hover:text-white transition-colors"
                  aria-label={muted ? 'Unmute' : 'Mute'}
                >
                  {muted || volume === 0 ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={muted ? 0 : volume}
                  onChange={(e) => onChangeVolume(Number(e.target.value))}
                  aria-label="Volume"
                  className="apu-range flex-1"
                />
              </div>
            )}

            {/* Bottom Utility Bar (Audio Quality, Download Quality, Video, Speed, EQ, Sleep, Jam, Voice) */}
            <div className="flex items-center justify-between gap-1 pt-2 border-t border-white/10 overflow-x-auto">
              <button
                type="button"
                onClick={() => setQualitySheetOpen(true)}
                className="min-h-[42px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold apu-accent-soft border apu-accent-ring transition-colors whitespace-nowrap shrink-0"
                aria-label="Switch streaming audio quality"
              >
                <AudioLines className="w-4 h-4" />
                <span>
                  {DOWNLOAD_TIERS.find((t) => t.id === prefs.audioQualityWifi)?.label || 'Lossless'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setDownloadSheetOpen(true)}
                className={`min-h-[42px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isDownloaded
                    ? 'text-emerald-400 bg-emerald-500/15'
                    : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
                aria-label="Download with quality picker"
              >
                {isDownloading ? (
                  <Loader2 className="w-4 h-4 animate-spin apu-accent-text" />
                ) : isDownloaded ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>
                  {isDownloading
                    ? 'Saving...'
                    : isDownloaded
                    ? 'Offline'
                    : 'Download'}
                </span>
              </button>

              {isYouTube && (
                <button
                  type="button"
                  onClick={onToggleVideoCanvas}
                  className={`min-h-[42px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    showVideoCanvas
                      ? 'apu-accent-bg text-white'
                      : 'text-white/75 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Film className="w-4 h-4" />
                  <span>Video</span>
                </button>
              )}

              <button
                type="button"
                onClick={onCycleSpeed}
                className="min-h-[42px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-mono font-medium text-white/75 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
                title="Cycle playback speed"
              >
                <Gauge className="w-4 h-4" />
                <span>{playbackSpeed}×</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenEq();
                }}
                className="min-h-[42px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-medium text-white/75 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
              >
                <Sliders className="w-4 h-4" />
                <span>EQ</span>
              </button>

              <button
                type="button"
                onClick={onOpenSleepTimer}
                className={`min-h-[42px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  sleepRemainingSec !== null
                    ? 'text-[#ff375f] bg-[#fa2d48]/20'
                    : 'text-white/75 hover:text-white hover:bg-white/10'
                }`}
              >
                <Moon className="w-4 h-4" />
                <span>
                  {sleepRemainingSec !== null ? `${Math.ceil(sleepRemainingSec / 60)}m` : 'Sleep'}
                </span>
              </button>

              {prefs.showListenTogetherButton && onOpenJam && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenJam();
                  }}
                  className="min-h-[42px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-medium text-white/75 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
                  aria-label="Listen Together"
                >
                  <Radio className="w-4 h-4" />
                  <span className="hidden sm:inline">Jam</span>
                </button>
              )}

              <button
                type="button"
                onClick={onOpenVoice}
                className="min-h-[42px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-medium text-white/75 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
                aria-label="Voice control"
              >
                <Mic className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* PANEL 2: APPLE MUSIC / BITCHORD SYNCED LYRICS VIEW */}
        {panel === 'lyrics' && (
          <div className="flex-1 flex flex-col max-w-2xl w-full mx-auto py-3 gap-4 min-h-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={track.coverUrl}
                  alt={track.title}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-xl object-cover shrink-0 shadow-md"
                />
                <div className="min-w-0">
                  <p className="font-display font-bold text-sm truncate">{track.title}</p>
                  <p className="text-xs text-white/65 truncate">
                    {track.artist}
                    {track.lyricsSource ? ` · ${track.lyricsSource}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-white/10">
                  {(['flow', 'halo', 'letter'] as LyricStyle[]).map((style) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() => onChangeLyricStyle(style)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize transition-colors ${
                        lyricStyle === style
                          ? 'bg-white text-black'
                          : 'text-white/70 hover:text-white'
                      }`}
                    >
                      {style}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={onFetchLiveLyrics}
                  disabled={isLoadingLyrics}
                  className="min-h-[34px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingLyrics ? 'animate-spin' : ''}`} />
                  LRCLIB
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto py-6 space-y-5 pr-2">
              {isLoadingLyrics ? (
                <div className="h-full flex flex-col items-center justify-center text-white/60 gap-2 py-16">
                  <RefreshCw className="w-6 h-6 animate-spin text-[#fa2d48]" />
                  <p className="text-sm">Fetching millisecond-synced lyrics...</p>
                </div>
              ) : track.lyrics.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-16 space-y-3">
                  <p className="text-base font-display font-semibold">No synced lyrics loaded yet</p>
                  <p className="text-xs text-white/60 max-w-sm">
                    Search LRCLIB for real-time synchronized lyrics for “{track.title}”.
                  </p>
                  <button
                    type="button"
                    onClick={onFetchLiveLyrics}
                    className="min-h-[42px] px-5 rounded-xl bg-[#fa2d48] hover:bg-[#e11d38] text-white text-xs font-semibold"
                  >
                    Fetch Live Lyrics
                  </button>
                </div>
              ) : (
                track.lyrics.map((line, i) => {
                  const isActive = i === activeLyricIndex;
                  const isPast = i < activeLyricIndex;
                  const dist = Math.abs(i - activeLyricIndex);
                  const blurClass =
                    prefs.lyricsBlur && !isActive && dist >= 2 ? 'blur-[1.5px]' : '';
                  return (
                    <button
                      key={`${line.time}-${i}`}
                      ref={isActive ? activeLineRef : undefined}
                      type="button"
                      onClick={() => onSeek(line.time)}
                      className={`block w-full text-left font-display font-bold tracking-tight transition-all duration-300 ${blurClass} ${
                        isActive
                          ? lyricStyle === 'halo'
                            ? 'text-2xl sm:text-4xl text-white drop-shadow-[0_0_24px_rgba(255,255,255,0.65)] scale-[1.01] origin-left'
                            : lyricStyle === 'letter'
                            ? 'text-2xl sm:text-4xl text-[#ff375f] tracking-wide'
                            : 'text-2xl sm:text-4xl text-white scale-[1.01] origin-left'
                          : isPast
                          ? 'text-xl sm:text-2xl text-white/30 hover:text-white/60'
                          : 'text-xl sm:text-2xl text-white/45 hover:text-white/75'
                      }`}
                    >
                      {line.text}
                    </button>
                  );
                })
              )}
            </div>

            {/* Compact Transport Strip at Bottom of Lyrics */}
            <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-4">
              <span className="text-xs font-mono tabular-nums text-white/60">{fmt(currentTime)}</span>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={onPrev}
                  className="p-2 text-white/80 hover:text-white"
                  aria-label="Previous"
                >
                  <SkipBack className="w-5 h-5 fill-current" />
                </button>
                <button
                  type="button"
                  onClick={onTogglePlay}
                  className="w-12 h-12 rounded-full bg-white text-black flex items-center justify-center"
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                >
                  {isPlaying ? (
                    <Pause className="w-5 h-5 fill-current" />
                  ) : (
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onNext}
                  className="p-2 text-white/80 hover:text-white"
                  aria-label="Next"
                >
                  <SkipForward className="w-5 h-5 fill-current" />
                </button>
              </div>
              <span className="text-xs font-mono tabular-nums text-white/60">
                {prefs.showTotalDuration
                  ? fmt(duration)
                  : `-${fmt(Math.max(0, duration - currentTime))}`}
              </span>
            </div>
          </div>
        )}

        {/* PANEL 3: BITCHORD UP NEXT QUEUE & HISTORY MANAGER */}
        {panel === 'queue' && (
          <div className="flex-1 flex flex-col max-w-2xl w-full mx-auto py-3 gap-4 min-h-0">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQueueSubTab('upnext')}
                  className={`min-h-[36px] px-4 rounded-xl text-xs font-semibold transition-colors ${
                    queueSubTab === 'upnext'
                      ? 'bg-[#fa2d48] text-white'
                      : 'bg-white/10 text-white/75 hover:text-white'
                  }`}
                >
                  Up Next ({upcomingTracks.length})
                </button>
                {prefs.showQueueHistory && (
                  <button
                    type="button"
                    onClick={() => setQueueSubTab('history')}
                    className={`min-h-[36px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                      queueSubTab === 'history'
                        ? 'bg-[#fa2d48] text-white'
                        : 'bg-white/10 text-white/75 hover:text-white'
                    }`}
                  >
                    <History className="w-3.5 h-3.5" />
                    History ({scrobbleHistory.length})
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleShuffle}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-medium flex items-center gap-1.5 ${
                    shuffle ? 'bg-[#fa2d48] text-white' : 'bg-white/10 text-white/75'
                  }`}
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  Shuffle
                </button>
                <button
                  type="button"
                  onClick={onCycleRepeat}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-medium flex items-center gap-1.5 ${
                    repeatMode !== 'off' ? 'bg-[#fa2d48] text-white' : 'bg-white/10 text-white/75'
                  }`}
                >
                  {repeatMode === 'one' ? (
                    <Repeat1 className="w-3.5 h-3.5" />
                  ) : (
                    <Repeat className="w-3.5 h-3.5" />
                  )}
                  <span className="capitalize">{repeatMode}</span>
                </button>
              </div>
            </div>

            {queueSubTab === 'upnext' ? (
              <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                <p className="text-[11px] uppercase tracking-wider text-white/50 font-medium px-1">
                  Now Playing
                </p>
                <div className="p-3 rounded-2xl bg-white/12 border border-white/15 flex items-center gap-3">
                  <img
                    src={track.coverUrl}
                    alt={track.title}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-xl object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-sm truncate text-[#ff375f]">{track.title}</p>
                    <p className="text-xs text-white/70 truncate">{track.artist}</p>
                  </div>
                  <span className="text-xs font-mono text-white/60">{fmt(track.duration)}</span>
                </div>

                <p className="text-[11px] uppercase tracking-wider text-white/50 font-medium px-1 pt-3">
                  Playing Next — Drag or Use Arrows to Reorder
                </p>
                {upcomingTracks.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-white/[0.06] text-center text-sm text-white/60">
                    End of queue. Search any song and tap “Play Next” or “Add to Queue”.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {upcomingTracks.map((item, offset) => {
                      const realIdx = currentQueueIdx >= 0 ? currentQueueIdx + 1 + offset : offset;
                      return (
                        <div
                          key={`${item.id}-${realIdx}`}
                          draggable
                          onDragStart={() => {
                            dragIdxRef.current = realIdx;
                          }}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => {
                            if (dragIdxRef.current !== null && dragIdxRef.current !== realIdx) {
                              onMoveQueueItem(dragIdxRef.current, realIdx);
                            }
                            dragIdxRef.current = null;
                          }}
                          className="p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.06] flex items-center gap-3 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => onPlayFromQueue(item.id)}
                            className="flex items-center gap-3 flex-1 min-w-0 text-left"
                          >
                            <img
                              src={item.coverUrl}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-xl object-cover shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-medium truncate">{item.title}</p>
                              <p className="text-xs text-white/60 truncate">{item.artist}</p>
                            </div>
                          </button>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={offset === 0}
                              onClick={() => onMoveQueueItem(realIdx, realIdx - 1)}
                              className="p-1.5 rounded-lg text-white/60 hover:text-white disabled:opacity-25"
                              aria-label="Move up"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={realIdx >= queueTracks.length - 1}
                              onClick={() => onMoveQueueItem(realIdx, realIdx + 1)}
                              className="p-1.5 rounded-lg text-white/60 hover:text-white disabled:opacity-25"
                              aria-label="Move down"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRemoveFromQueue(item.id)}
                              className="p-1.5 rounded-lg text-white/60 hover:text-red-400"
                              aria-label={`Remove ${item.title} from queue`}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
                {scrobbleHistory.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-white/[0.06] text-center text-sm text-white/60">
                    Tracks you play will appear here.
                  </div>
                ) : (
                  scrobbleHistory.slice(0, 30).map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => onPlayFromQueue(entry.trackId)}
                      className="w-full p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] flex items-center gap-3 text-left transition-colors"
                    >
                      <img
                        src={entry.coverUrl}
                        alt={entry.title}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-xl object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">{entry.title}</p>
                        <p className="text-xs text-white/60 truncate">{entry.artist}</p>
                      </div>
                      <span className="text-[11px] text-white/50 flex items-center gap-1 shrink-0">
                        <Clock className="w-3 h-3" />
                        {new Date(entry.playedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* BitChord Download Quality Picker Bottom Sheet (All 4 Tiers including Lossless!) */}
      {downloadSheetOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-6"
          onClick={() => setDownloadSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[#161618] border border-white/15 shadow-2xl p-5 space-y-4 text-white"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={track.coverUrl}
                  alt={track.title}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl object-cover shrink-0"
                />
                <div className="min-w-0">
                  <p className="font-display font-bold text-base truncate">Download Quality</p>
                  <p className="text-xs text-white/65 truncate">
                    {track.title} · {track.artist}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDownloadSheetOpen(false)}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center shrink-0"
                aria-label="Close download quality picker"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              {DOWNLOAD_TIERS.map((tier) => {
                const isSelectedDefault =
                  (downloadedQuality || prefs.downloadQuality) === tier.id;
                const isLossless = tier.id === 'lossless';
                return (
                  <button
                    key={tier.id}
                    type="button"
                    disabled={isDownloading}
                    onClick={() => {
                      setDownloadSheetOpen(false);
                      onDownloadWithQuality(tier.id);
                    }}
                    className={`w-full p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition-colors ${
                      isSelectedDefault
                        ? 'border-[#fa2d48] bg-[#fa2d48]/14'
                        : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.08]'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-bold text-sm">{tier.label}</span>
                        {isLossless && (
                          <Sparkles className="w-3.5 h-3.5 text-[#fa2d48] shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-white/75">{tier.spec}</p>
                      <p className="text-[11px] text-white/50">{tier.tagline}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-mono font-semibold text-white/90">
                        ~{estimateMb(duration, tier.id)}
                      </p>
                      <p className="text-[11px] text-[#ff5d73] font-medium mt-0.5">
                        {isDownloaded && downloadedQuality === tier.id ? 'Saved' : 'Download'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {isDownloaded && (
              <button
                type="button"
                onClick={() => {
                  setDownloadSheetOpen(false);
                  onRemoveDownload();
                }}
                className="w-full min-h-[44px] rounded-2xl border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                Remove Offline Download
              </button>
            )}
          </div>
        </div>
      )}

      {/* Streaming Audio Quality Picker Sheet (Lossless / High / Medium / Low) */}
      {qualitySheetOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-6"
          onClick={() => setQualitySheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[#161618] border border-white/15 shadow-2xl p-5 space-y-4 text-white"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl apu-accent-soft border apu-accent-ring flex items-center justify-center shrink-0">
                  <AudioLines className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-display font-bold text-base truncate">Audio Quality</p>
                  <p className="text-xs text-white/65 truncate">
                    Select live streaming quality for APU Music
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQualitySheetOpen(false)}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center shrink-0"
                aria-label="Close audio quality picker"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              {DOWNLOAD_TIERS.map((tier) => {
                const isActive = prefs.audioQualityWifi === tier.id;
                const isLossless = tier.id === 'lossless';
                return (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => {
                      setQualitySheetOpen(false);
                      onSelectStreamQuality?.(tier.id);
                    }}
                    className={`w-full p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition-colors ${
                      isActive
                        ? 'apu-accent-ring apu-accent-soft'
                        : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.08] text-white'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-bold text-sm text-white">
                          {tier.label}
                        </span>
                        {isLossless && (
                          <Sparkles className="w-3.5 h-3.5 apu-accent-text shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-white/75">{tier.spec}</p>
                      <p className="text-[11px] text-white/50">{tier.tagline}</p>
                    </div>
                    <div className="shrink-0">
                      {isActive ? (
                        <span className="w-7 h-7 rounded-full apu-accent-bg text-white flex items-center justify-center">
                          <Check className="w-4 h-4" />
                        </span>
                      ) : (
                        <span className="text-[11px] text-white/50 font-medium">Select</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
