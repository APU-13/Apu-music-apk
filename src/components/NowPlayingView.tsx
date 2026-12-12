import React, { useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  AlarmClock,
  ArrowDown,
  ArrowUp,
  AudioLines,
  Car,
  Check,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Clock,
  CloudRain,
  Disc3,
  Download,
  Film,
  Gauge,
  Heart,
  History,
  Image as ImageIcon,
  Languages,
  ListMusic,
  Loader2,
  MessageSquareQuote,
  Mic,
  Moon,
  MoreHorizontal,
  Music2,
  Orbit,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Scissors,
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
  Wand2,
  X,
} from 'lucide-react';
import type {
  AudioQualityTier,
  BitChordPreferences,
  LyricStyle,
  ScrobbleEntry,
  SpatialAudioMode,
  Track,
  UpNextChip,
} from '../types/music';
import type { AlbumPalette } from '../utils/albumTheme';
import { apiUrl } from '../utils/apiBase';
import {
  hasNativeAndroidEngine,
  nativeHaptic,
  nativeResolveVideoStream,
} from '../utils/nativeBridge';
import { AudioVisualizerCanvas } from './AudioVisualizerCanvas';
import { SmoothVolumeSlider } from './SmoothVolumeSlider';

export type NowPlayingPanelMode = 'player' | 'lyrics' | 'queue';

export interface AutoMixLiveStatus {
  active: boolean;
  phase: 'out' | 'in' | '';
  nextTitle: string;
}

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
  downloadProgress?: number | null;
  downloadedQuality?: AudioQualityTier;
  shuffle: boolean;
  repeatMode: 'off' | 'all' | 'one';
  lyricStyle: LyricStyle;
  playbackSpeed: number;
  showVideoCanvas: boolean;
  isLoadingLyrics: boolean;
  sleepRemainingSec: number | null;
  autoMixStatus?: AutoMixLiveStatus;
  prefs: BitChordPreferences;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (sec: number) => void;
  onLiveVolume?: (vol: number) => void;
  onChangeVolume: (vol: number) => void;
  onToggleMute: () => void;
  onToggleAutoMix?: () => void;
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
  onStartRadio?: () => void;
  onSmartReplaceTrack?: (track: Track) => void;
  onOpenPitchLab?: () => void;
  onOpenCarMode?: () => void;
  onOpenRingtoneMaker?: () => void;
  onOpenLyricsCard?: () => void;
  ytSuggestions?: Track[];
  ytSuggestionsLoading?: boolean;
  upNextChips?: UpNextChip[];
  activeUpNextChipId?: string;
  upNextLoadingMore?: boolean;
  upNextChipSwitching?: boolean;
  autoplayEnabled?: boolean;
  autoplayStartIndex?: number | null;
  queueSourceLabel?: string;
  upNextSeedTitle?: string;
  onToggleAutoplay?: () => void;
  onSelectUpNextChip?: (chip: UpNextChip) => void;
  onLoadMoreUpNext?: () => void;
  isSignedIn?: boolean;
  userName?: string | null;
  onSignIn?: () => void;
  onPlaySuggestion?: (track: Track, list: Track[]) => void;
  onQueueAllSuggestions?: (tracks: Track[]) => void;
  karaokeVocalCut?: number;
  onChangeKaraokeVocalCut?: (val: number) => void;
  spatialMode?: SpatialAudioMode;
  onChangeSpatialMode?: (mode: SpatialAudioMode) => void;
  onOpenRecognizer?: () => void;
  onOpenMusicAlarm?: () => void;
  onOpenArtist?: (artistName: string) => void;
  ambientActiveCount?: number;
  onOpenAmbientMixer?: () => void;
  onRegisterBackHandler?: (fn: (() => boolean) | null) => void;
}

interface WordTiming {
  word: string;
  start: number;
  end: number;
}

const LYRIC_TRANSLATE_MODES = [
  { id: 'original', label: 'Original' },
  { id: 'romanize', label: 'Romanized' },
  { id: 'en', label: 'English' },
  { id: 'hi', label: 'Hindi' },
  { id: 'bn', label: 'Bengali' },
  { id: 'es', label: 'Spanish' },
] as const;

type LyricTranslateMode = (typeof LYRIC_TRANSLATE_MODES)[number]['id'];

const LYRIC_OFFSET_STORAGE_PREFIX = 'apu_lyric_offset_v1_';

function loadTrackLyricOffset(trackId: string): number {
  try {
    const raw = localStorage.getItem(`${LYRIC_OFFSET_STORAGE_PREFIX}${trackId}`);
    const num = Number(raw);
    if (Number.isFinite(num) && Math.abs(num) <= 5) return num;
  } catch {
    // ignore storage errors
  }
  return 0;
}

function saveTrackLyricOffset(trackId: string, sec: number): void {
  try {
    localStorage.setItem(`${LYRIC_OFFSET_STORAGE_PREFIX}${trackId}`, String(Math.round(sec * 100) / 100));
  } catch {
    // ignore
  }
}

/**
 * Computes natural vocal phrasing word-by-word windows for a lyric line.
 * Supports Enhanced LRC inline `<mm:ss.xx>word` tags natively, and otherwise uses
 * syllable/character weighting with instrumental-gap clamping so words stay locked to singing cadence.
 */
function computeLineWordTimings(lineText: string, lineStart: number, nextLineStart: number): WordTiming[] {
  // 1. Check Enhanced LRC word timestamps: <00:12.34>Hello <00:12.80>world
  const enhancedRegex = /<(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?>([^<]+)/g;
  const enhancedMatches = Array.from(lineText.matchAll(enhancedRegex));
  if (enhancedMatches.length >= 2) {
    const parsed: WordTiming[] = [];
    for (let i = 0; i < enhancedMatches.length; i++) {
      const m = enhancedMatches[i];
      const mins = Number(m[1]);
      const secs = Number(m[2]);
      const frac = m[3] ? Number(m[3].padEnd(3, '0')) / 1000 : 0;
      const start = mins * 60 + secs + frac;
      const word = m[4].trim();
      if (!word) continue;
      let end = start + 0.45;
      if (i + 1 < enhancedMatches.length) {
        const nm = enhancedMatches[i + 1];
        const nFrac = nm[3] ? Number(nm[3].padEnd(3, '0')) / 1000 : 0;
        end = Math.max(start + 0.08, Number(nm[1]) * 60 + Number(nm[2]) + nFrac);
      } else if (nextLineStart > start) {
        end = Math.min(nextLineStart, start + 0.9);
      }
      parsed.push({ word, start, end });
    }
    if (parsed.length > 0) return parsed;
  }

  // 2. Natural syllable + punctuation weighted cadence synced to line start & next line start
  const cleanText = lineText.replace(/<\d{1,2}:\d{2}(?:\.\d{1,3})?>/g, '').trim();
  const words = cleanText.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const rawGap = Math.max(0.7, nextLineStart - lineStart);
  // Cap active singing window so words finish naturally before long instrumental breaks/interludes
  const maxNaturalSingSec = Math.max(2.0, words.length * 0.58 + 0.65);
  const singDuration = Math.min(rawGap * 0.94, maxNaturalSingSec);

  const SHORT_FUNCTION_WORDS = new Set([
    'a', 'i', 'in', 'on', 'to', 'of', 'at', 'by', 'is', 'it', 'be', 'or', 'so', 'my', 'me', 'we', 'he', 'do', 'no',
    'the', 'and', 'for', 'but', 'tu', 'se', 'ke', 'ki', 'ka', 'ho', 'na', 'ya', 'jo', 'ye',
  ]);

  const weights = words.map((w) => {
    const lettersOnly = w.replace(/[^a-zA-Z0-9\u0900-\u0d7f]/g, '');
    const lower = lettersOnly.toLowerCase();
    const vowelGroups = (lower.match(/[aeiouy\u0905-\u0914\u093e-\u094c]+/g) || []).length;
    const estSyllables = Math.max(1, vowelGroups || Math.ceil(lettersOnly.length / 3));
    let weight = SHORT_FUNCTION_WORDS.has(lower)
      ? 0.55
      : 0.55 + estSyllables * 0.52 + Math.min(lettersOnly.length, 10) * 0.06;
    // Slight vocal phrasing breath on punctuation
    if (/[,;—–-]$/.test(w)) weight += 0.35;
    else if (/[.!?]$/.test(w)) weight += 0.25;
    return weight;
  });

  const totalWeight = weights.reduce((acc, v) => acc + v, 0) || 1;
  let cursor = lineStart;
  return words.map((word, idx) => {
    const dur = (weights[idx] / totalWeight) * singDuration;
    const start = cursor;
    const end = cursor + Math.max(0.08, dur);
    cursor = end;
    return { word, start, end };
  });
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
  downloadProgress = null,
  downloadedQuality,
  shuffle,
  repeatMode,
  lyricStyle,
  playbackSpeed,
  showVideoCanvas,
  isLoadingLyrics,
  sleepRemainingSec,
  autoMixStatus,
  prefs,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onLiveVolume,
  onChangeVolume,
  onToggleMute,
  onToggleAutoMix,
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
  onStartRadio,
  onSmartReplaceTrack,
  onOpenPitchLab,
  onOpenCarMode,
  onOpenRingtoneMaker,
  onOpenLyricsCard,
  ytSuggestions = [],
  ytSuggestionsLoading = false,
  upNextChips = [],
  activeUpNextChipId = 'chip-all',
  upNextLoadingMore = false,
  upNextChipSwitching = false,
  autoplayEnabled = true,
  autoplayStartIndex = null,
  queueSourceLabel = 'YouTube Music Radio',
  upNextSeedTitle = '',
  onToggleAutoplay,
  onSelectUpNextChip,
  onLoadMoreUpNext,
  isSignedIn = false,
  userName,
  onSignIn,
  onPlaySuggestion,
  onQueueAllSuggestions,
  karaokeVocalCut = 0,
  onChangeKaraokeVocalCut,
  spatialMode = 'off',
  onChangeSpatialMode,
  onOpenRecognizer,
  onOpenMusicAlarm,
  onOpenArtist,
  ambientActiveCount = 0,
  onOpenAmbientMixer,
  onRegisterBackHandler,
}) => {
  const trackArtists = useMemo(() => {
    const parts = track.artist
      .split(/\s*(?:,|&|•|·|\bfeat\.?\b|\bft\.?\b|×)\s*/i)
      .map((s) => s.trim())
      .filter(Boolean);
    return parts.length > 0 ? parts : [track.artist];
  }, [track.artist]);

  const handleTapArtist = (artistName: string) => {
    const clean = artistName.trim();
    if (!clean || !onOpenArtist) return;
    nativeHaptic('light');
    setMoreSheetOpen(false);
    onOpenArtist(clean);
  };
  const [panel, setPanel] = useState<NowPlayingPanelMode>(initialPanel);
  const [queueSubTab, setQueueSubTab] = useState<'upnext' | 'history'>('upnext');
  const [downloadSheetOpen, setDownloadSheetOpen] = useState(false);
  const [qualitySheetOpen, setQualitySheetOpen] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [heartBurst, setHeartBurst] = useState(false);
  const [seekGestureHud, setSeekGestureHud] = useState<{ dir: 'back' | 'forward'; sec: number } | null>(null);
  const [swipeHintDir, setSwipeHintDir] = useState<'next' | 'prev' | null>(null);
  const seekHudTimerRef = useRef<number | null>(null);

  // Live Lyrics Translation / Romanization & Fine-Tune Word Sync state
  const [translateMode, setTranslateMode] = useState<LyricTranslateMode>('original');
  const [translatedLines, setTranslatedLines] = useState<string[] | null>(null);
  const [isTranslatingLyrics, setIsTranslatingLyrics] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const translationCacheRef = useRef<Map<string, string[]>>(new Map());
  const [lyricSyncOffset, setLyricSyncOffset] = useState<number>(() => loadTrackLyricOffset(track.id));
  const [smoothLyricTime, setSmoothLyricTime] = useState<number>(currentTime);
  const lyricClockAnchorRef = useRef<{ baseTime: number; perfNow: number }>({
    baseTime: currentTime,
    perfNow: performance.now(),
  });

  // Compact-by-default Lyrics Tools Card (Karaoke + Timing + Translate): expands smoothly on tap & auto-collapses after use
  const [lyricsToolsExpanded, setLyricsToolsExpanded] = useState(false);
  const lyricsToolsCardRef = useRef<HTMLDivElement | null>(null);
  const lyricsToolsCollapseTimerRef = useRef<number | null>(null);
  const isDraggingKaraokeSliderRef = useRef(false);

  const cancelLyricsToolsAutoCollapse = () => {
    if (lyricsToolsCollapseTimerRef.current !== null) {
      window.clearTimeout(lyricsToolsCollapseTimerRef.current);
      lyricsToolsCollapseTimerRef.current = null;
    }
  };

  const scheduleLyricsToolsAutoCollapse = (delayMs = 2100) => {
    cancelLyricsToolsAutoCollapse();
    lyricsToolsCollapseTimerRef.current = window.setTimeout(() => {
      if (!isDraggingKaraokeSliderRef.current) {
        setLyricsToolsExpanded(false);
      }
    }, delayMs);
  };

  useEffect(() => {
    if (!lyricsToolsExpanded) {
      cancelLyricsToolsAutoCollapse();
      return;
    }
    const handlePointerDownOutside = (e: PointerEvent) => {
      const card = lyricsToolsCardRef.current;
      if (card && !card.contains(e.target as Node)) {
        cancelLyricsToolsAutoCollapse();
        setLyricsToolsExpanded(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDownOutside, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDownOutside, true);
      cancelLyricsToolsAutoCollapse();
    };
  }, [lyricsToolsExpanded]);

  useEffect(() => {
    if (!isOpen || panel !== 'lyrics') {
      cancelLyricsToolsAutoCollapse();
      setLyricsToolsExpanded(false);
    }
  }, [isOpen, panel]);

  // Zero-re-render ref-driven swipe & double-tap gesture state for Now Playing artwork
  const coverFrameRef = useRef<HTMLDivElement | null>(null);
  const gestureStartRef = useRef<{ x: number; y: number; time: number; moved: boolean } | null>(null);
  const lastTapAtRef = useRef<number>(0);
  const suppressNextClickRef = useRef<boolean>(false);
  const heartBurstTimerRef = useRef<number | null>(null);

  // Animated Cover Art (Motion HLS .m3u8) + Spotify-Style Official Vertical Video Canvas state
  const [motionCoverUrl, setMotionCoverUrl] = useState<string | null>(null);
  const [verticalPortraitUrl, setVerticalPortraitUrl] = useState<string | null>(null);
  const [verticalShortId, setVerticalShortId] = useState<string | null>(null);
  const [canvasLoopStartSec, setCanvasLoopStartSec] = useState<number>(32);
  const [canvasLoopDurationSec, setCanvasLoopDurationSec] = useState<number>(8);
  const [canvasKind, setCanvasKind] = useState<'official-canvas' | 'official-video-loop' | 'none'>('none');
  const [verticalLoading, setVerticalLoading] = useState(false);
  const [canvasViewPref, setCanvasViewPref] = useState<'auto' | 'canvas' | 'song'>('auto');
  const [cleanCinemaMode, setCleanCinemaMode] = useState(false);
  const [motionReady, setMotionReady] = useState(false);
  const [verticalHlsReady, setVerticalHlsReady] = useState(false);
  const [verticalHlsFailed, setVerticalHlsFailed] = useState(false);
  const [verticalIframeLoaded, setVerticalIframeLoaded] = useState(false);
  const motionVideoRef = useRef<HTMLVideoElement | null>(null);
  const verticalHlsVideoRef = useRef<HTMLVideoElement | null>(null);
  const verticalIframeRef = useRef<HTMLIFrameElement | null>(null);

  // Native Android Playable Official Music Video MP4 (resolved via NewPipeExtractor for 8s Spotify Canvas loop)
  const [nativeVerticalUrl, setNativeVerticalUrl] = useState<string | null>(null);
  const [nativeVerticalReady, setNativeVerticalReady] = useState(false);
  const nativeVerticalVideoRef = useRef<HTMLVideoElement | null>(null);

  // Native Android Playable Music Video inside Album Cover state
  const [nativeVideoUrl, setNativeVideoUrl] = useState<string | null>(null);
  const [nativeVideoLoading, setNativeVideoLoading] = useState(false);
  const [nativeVideoRes, setNativeVideoRes] = useState<string>('');
  const [nativeVideoError, setNativeVideoError] = useState<string | null>(null);
  const nativeVideoRef = useRef<HTMLVideoElement | null>(null);

  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const dragIdxRef = useRef<number | null>(null);
  const upNextScrollRef = useRef<HTMLDivElement | null>(null);
  const upNextSentinelRef = useRef<HTMLDivElement | null>(null);

  const isNativeApk = hasNativeAndroidEngine();
  const isYouTube = track.source === 'youtube' && Boolean(track.youtubeVideoId);

  useEffect(() => {
    return () => {
      if (heartBurstTimerRef.current !== null) {
        window.clearTimeout(heartBurstTimerRef.current);
      }
      if (seekHudTimerRef.current !== null) {
        window.clearTimeout(seekHudTimerRef.current);
      }
    };
  }, []);

  const triggerHeartBurst = () => {
    setHeartBurst(true);
    if (heartBurstTimerRef.current !== null) {
      window.clearTimeout(heartBurstTimerRef.current);
    }
    heartBurstTimerRef.current = window.setTimeout(() => {
      setHeartBurst(false);
      heartBurstTimerRef.current = null;
    }, 550);
  };

  const triggerZoneDoubleAction = (clientX: number, rect: DOMRect | null) => {
    if (!rect || rect.width <= 0) {
      nativeHaptic('medium');
      if (!isLiked) onToggleLike();
      triggerHeartBurst();
      return;
    }
    const relX = (clientX - rect.left) / rect.width;
    if (relX < 0.33) {
      nativeHaptic('light');
      const nextTime = Math.max(0, currentTime - 10);
      onSeek(nextTime);
      setSeekGestureHud({ dir: 'back', sec: 10 });
      if (seekHudTimerRef.current !== null) window.clearTimeout(seekHudTimerRef.current);
      seekHudTimerRef.current = window.setTimeout(() => {
        setSeekGestureHud(null);
        seekHudTimerRef.current = null;
      }, 600);
    } else if (relX > 0.67) {
      nativeHaptic('light');
      const maxDur = duration > 0 ? duration : currentTime + 10;
      const nextTime = Math.min(maxDur, currentTime + 10);
      onSeek(nextTime);
      setSeekGestureHud({ dir: 'forward', sec: 10 });
      if (seekHudTimerRef.current !== null) window.clearTimeout(seekHudTimerRef.current);
      seekHudTimerRef.current = window.setTimeout(() => {
        setSeekGestureHud(null);
        seekHudTimerRef.current = null;
      }, 600);
    } else {
      nativeHaptic('medium');
      if (!isLiked) onToggleLike();
      triggerHeartBurst();
    }
  };

  const handleCoverTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    gestureStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now(), moved: false };
    setSwipeHintDir(null);
    if (coverFrameRef.current) {
      coverFrameRef.current.style.transition = 'none';
    }
  };

  const handleCoverTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = gestureStartRef.current;
    if (!start || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
      start.moved = true;
    }
    const el = coverFrameRef.current;
    if (!el) return;
    if (Math.abs(dx) >= Math.abs(dy)) {
      const clampedX = Math.max(-110, Math.min(110, dx * 0.68));
      el.style.transform = `translate3d(${clampedX}px, 0px, 0px) rotate(${(clampedX * 0.035).toFixed(2)}deg)`;
      if (dx < -40) setSwipeHintDir('next');
      else if (dx > 40) setSwipeHintDir('prev');
      else setSwipeHintDir(null);
    } else if (dy > 0) {
      setSwipeHintDir(null);
      const clampedY = Math.min(115, dy * 0.65);
      el.style.transform = `translate3d(0px, ${clampedY}px, 0px) scale(${Math.max(0.92, 1 - clampedY * 0.0006).toFixed(3)})`;
    }
  };

  const handleCoverTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = gestureStartRef.current;
    gestureStartRef.current = null;
    setSwipeHintDir(null);
    const el = coverFrameRef.current;
    if (el) {
      el.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      el.style.transform = 'translate3d(0px, 0px, 0px)';
    }
    if (!start) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;

    if (Math.abs(dx) > 72 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      suppressNextClickRef.current = true;
      nativeHaptic('medium');
      if (dx < 0) onNext();
      else onPrev();
      return;
    }
    if (dy > 95 && dy > Math.abs(dx) * 1.35) {
      suppressNextClickRef.current = true;
      nativeHaptic('light');
      onClose();
      return;
    }

    // 3-zone double-tap detection: Left = -10s · Center = Like · Right = +10s
    if (!start.moved) {
      const now = Date.now();
      if (now - lastTapAtRef.current < 280) {
        lastTapAtRef.current = 0;
        suppressNextClickRef.current = true;
        triggerZoneDoubleAction(t.clientX, coverFrameRef.current?.getBoundingClientRect() ?? null);
      } else {
        lastTapAtRef.current = now;
      }
    }
  };

  useEffect(() => {
    if (isOpen) {
      setPanel(initialPanel);
    } else {
      setDownloadSheetOpen(false);
      setQualitySheetOpen(false);
      setMoreSheetOpen(false);
    }
  }, [isOpen, initialPanel]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (downloadSheetOpen) setDownloadSheetOpen(false);
        else if (qualitySheetOpen) setQualitySheetOpen(false);
        else if (moreSheetOpen) setMoreSheetOpen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, downloadSheetOpen, qualitySheetOpen, moreSheetOpen, onClose]);

  // 1. Fetch Official Vertical Canvas (Apple 9:16 Tall Motion HLS -> Verified Official Music Video 8s Loop -> Clean Album Art)
  useEffect(() => {
    setMotionCoverUrl(null);
    setVerticalPortraitUrl(null);
    setVerticalShortId(null);
    setCanvasLoopStartSec(32);
    setCanvasLoopDurationSec(8);
    setCanvasKind('none');
    setMotionReady(false);
    setVerticalHlsReady(false);
    setVerticalHlsFailed(false);
    setVerticalIframeLoaded(false);
    setNativeVerticalUrl(null);
    setNativeVerticalReady(false);
    setCleanCinemaMode(false);
    if (!isOpen || prefs.reduceAnimation) {
      setVerticalLoading(false);
      return;
    }

    const controller = new AbortController();
    setVerticalLoading(true);
    const params = new URLSearchParams({
      title: track.title,
      artist: track.artist,
      album: track.album || '',
    });
    if (track.youtubeVideoId) {
      params.set('videoId', track.youtubeVideoId);
    }

    void fetch(apiUrl(`/api/canvas/apple?${params.toString()}`), {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (controller.signal.aborted || !data) return;
        const chosenSquare =
          typeof data?.videoUrl === 'string' && data.videoUrl.startsWith('http')
            ? data.videoUrl
            : null;
        const chosenPortrait =
          typeof data?.portraitUrl === 'string' && data.portraitUrl.startsWith('http')
            ? data.portraitUrl
            : null;
        const rawOfficialId =
          typeof data?.officialVideoId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(data.officialVideoId)
            ? data.officialVideoId
            : typeof data?.verticalShortId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(data.verticalShortId)
            ? data.verticalShortId
            : null;
        const startSec =
          typeof data?.loopStartSec === 'number' && Number.isFinite(data.loopStartSec)
            ? Math.max(0, Math.round(data.loopStartSec))
            : 32;
        const durSec =
          typeof data?.loopDurationSec === 'number' && Number.isFinite(data.loopDurationSec)
            ? Math.max(5, Math.min(12, Math.round(data.loopDurationSec)))
            : 8;

        if (chosenSquare || chosenPortrait) {
          setMotionCoverUrl(prefs.fullScreenCoverArt ? chosenPortrait || chosenSquare : chosenSquare || chosenPortrait);
        }
        if (chosenPortrait) {
          setVerticalPortraitUrl(chosenPortrait);
        }
        if (rawOfficialId) {
          setVerticalShortId(rawOfficialId);
        }
        setCanvasLoopStartSec(startSec);
        setCanvasLoopDurationSec(durSec);
        if (chosenPortrait) {
          setCanvasKind('official-canvas');
        } else if (rawOfficialId) {
          setCanvasKind('official-video-loop');
        } else {
          setCanvasKind('none');
        }
      })
      .catch(() => {
        // On failure, stay in clean Album Cover mode rather than showing unrelated or broken videos
      })
      .finally(() => {
        if (!controller.signal.aborted) setVerticalLoading(false);
      });

    return () => controller.abort();
  }, [
    isOpen,
    track.id,
    track.title,
    track.artist,
    track.album,
    track.youtubeVideoId,
    prefs.fullScreenCoverArt,
    prefs.reduceAnimation,
  ]);

  const effectiveVerticalHls = verticalPortraitUrl && !verticalHlsFailed ? verticalPortraitUrl : null;
  const hasVerticalVideo = Boolean(effectiveVerticalHls || verticalShortId);
  const isVerticalCanvasActive =
    panel === 'player' &&
    !showVideoCanvas &&
    !prefs.reduceAnimation &&
    hasVerticalVideo &&
    (canvasViewPref === 'canvas' || (canvasViewPref === 'auto' && prefs.animatedCoverArt));

  // Helper: pick highest H.264 (avc1) HLS level so Chrome/Edge/Android WebView never stall on HEVC (hvc1)
  const selectBestAvcLevel = (hlsInstance: Hls) => {
    const levels = hlsInstance.levels || [];
    let bestAvcIdx = -1;
    let bestBitrate = -1;
    levels.forEach((lvl, idx) => {
      const codec = (lvl.videoCodec || lvl.codecSet || '').toLowerCase();
      const isAvc = codec.includes('avc1') || (!codec.includes('hvc1') && !codec.includes('hev1'));
      if (isAvc && (lvl.bitrate || 0) >= bestBitrate) {
        bestBitrate = lvl.bitrate || 0;
        bestAvcIdx = idx;
      }
    });
    if (bestAvcIdx >= 0) {
      hlsInstance.currentLevel = bestAvcIdx;
    }
  };

  // Attach HLS.js to Song-mode Motion Artwork <video>
  useEffect(() => {
    const videoEl = motionVideoRef.current;
    if (!videoEl || !motionCoverUrl || showVideoCanvas || isVerticalCanvasActive || !isOpen) {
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
        if (hls) selectBestAvcLevel(hls);
        void videoEl.play().catch(() => {});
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
  }, [motionCoverUrl, showVideoCanvas, isVerticalCanvasActive, isOpen]);

  // Attach HLS.js to Full-Bleed Vertical Canvas <video> (with H.264 selection & automatic fallback to verticalShortId on error!)
  useEffect(() => {
    const videoEl = verticalHlsVideoRef.current;
    if (!videoEl || !effectiveVerticalHls || !isVerticalCanvasActive || !isOpen) {
      setVerticalHlsReady(false);
      return;
    }

    let hls: Hls | null = null;
    const onPlaying = () => setVerticalHlsReady(true);
    const onError = () => {
      setVerticalHlsReady(false);
      setVerticalHlsFailed(true);
    };
    videoEl.addEventListener('playing', onPlaying);
    videoEl.addEventListener('error', onError);

    if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
      videoEl.src = effectiveVerticalHls;
      void videoEl.play().catch(() => {});
    } else if (Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        startLevel: -1,
      });
      hls.loadSource(effectiveVerticalHls);
      hls.attachMedia(videoEl);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (hls) selectBestAvcLevel(hls);
        void videoEl.play().catch(() => {});
      });
      hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (data.fatal) {
          setVerticalHlsReady(false);
          setVerticalHlsFailed(true);
          hls?.destroy();
        }
      });
    } else {
      setVerticalHlsFailed(true);
    }

    return () => {
      videoEl.removeEventListener('playing', onPlaying);
      videoEl.removeEventListener('error', onError);
      if (hls) {
        hls.destroy();
      } else {
        videoEl.removeAttribute('src');
        videoEl.load();
      }
    };
  }, [effectiveVerticalHls, isVerticalCanvasActive, isOpen]);

  // On Android APK: resolve direct MP4 for Verified Official Music Video when no Official Tall HLS exists
  useEffect(() => {
    setNativeVerticalUrl(null);
    setNativeVerticalReady(false);
    if (!isOpen || !isVerticalCanvasActive || !isNativeApk || effectiveVerticalHls || !verticalShortId) {
      return;
    }
    let cancelled = false;
    void nativeResolveVideoStream(verticalShortId)
      .then((res) => {
        if (!cancelled && res?.url) {
          setNativeVerticalUrl(res.url);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen, isVerticalCanvasActive, isNativeApk, effectiveVerticalHls, verticalShortId]);

  // Pause/Resume Motion Artwork, Full-Bleed Vertical HLS, Native Vertical MP4 & Web Vertical Short iframe with music playback
  useEffect(() => {
    const v = motionVideoRef.current;
    if (v && motionCoverUrl && !showVideoCanvas && !isVerticalCanvasActive) {
      if (isPlaying) void v.play().catch(() => {});
      else v.pause();
    }

    const vh = verticalHlsVideoRef.current;
    if (vh && effectiveVerticalHls && isVerticalCanvasActive) {
      if (isPlaying) void vh.play().catch(() => {});
      else vh.pause();
    }

    const nv = nativeVerticalVideoRef.current;
    if (nv && nativeVerticalUrl && isVerticalCanvasActive) {
      nv.muted = true;
      if (isPlaying) void nv.play().catch(() => {});
      else nv.pause();
    }

    const iframe = verticalIframeRef.current;
    if (iframe && iframe.contentWindow && verticalShortId && isVerticalCanvasActive && !effectiveVerticalHls && !isNativeApk) {
      try {
        iframe.contentWindow.postMessage(
          JSON.stringify({
            event: 'command',
            func: isPlaying ? 'playVideo' : 'pauseVideo',
            args: [],
          }),
          '*'
        );
      } catch {
        // ignore cross-origin before iframe ready
      }
    }
  }, [
    isPlaying,
    motionCoverUrl,
    effectiveVerticalHls,
    verticalShortId,
    nativeVerticalUrl,
    showVideoCanvas,
    isVerticalCanvasActive,
    isNativeApk,
    verticalIframeLoaded,
  ]);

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

  // Reset translation & load per-track sync offset when track changes
  useEffect(() => {
    setTranslateMode('original');
    setTranslatedLines(null);
    setTranslateError(null);
    setLyricSyncOffset(loadTrackLyricOffset(track.id));
  }, [track.id]);

  // Fetch AI Lyrics Translation or Romanization whenever translateMode changes
  useEffect(() => {
    if (translateMode === 'original' || !track.lyrics || track.lyrics.length === 0) {
      setTranslatedLines(null);
      setTranslateError(null);
      setIsTranslatingLyrics(false);
      return;
    }
    const cacheKey = `${track.id}::${translateMode}::${track.lyrics.length}`;
    const cached = translationCacheRef.current.get(cacheKey);
    if (cached) {
      setTranslatedLines(cached);
      setTranslateError(null);
      setIsTranslatingLyrics(false);
      return;
    }

    const controller = new AbortController();
    setIsTranslatingLyrics(true);
    setTranslateError(null);

    void fetch(apiUrl('/api/ai/translate-lyrics'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        lines: track.lyrics.map((l) => l.text),
        mode: translateMode === 'romanize' ? 'romanize' : 'translate',
        targetLanguage:
          translateMode === 'en'
            ? 'English'
            : translateMode === 'hi'
            ? 'Hindi'
            : translateMode === 'bn'
            ? 'Bengali'
            : translateMode === 'es'
            ? 'Spanish'
            : 'English',
        title: track.title,
        artist: track.artist,
      }),
    })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (controller.signal.aborted) return;
        if (!ok || !Array.isArray(d?.translatedLines)) {
          setTranslateError(d?.error || 'Could not translate lyrics right now.');
          return;
        }
        translationCacheRef.current.set(cacheKey, d.translatedLines);
        setTranslatedLines(d.translatedLines);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setTranslateError('Translation unavailable offline.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsTranslatingLyrics(false);
      });

    return () => controller.abort();
  }, [translateMode, track.id, track.lyrics, track.title, track.artist]);

  // 60fps High-Precision Audio Clock Interpolation for silky word-by-word lyric glow
  useEffect(() => {
    lyricClockAnchorRef.current = { baseTime: currentTime, perfNow: performance.now() };
    setSmoothLyricTime(currentTime);
  }, [currentTime, track.id]);

  useEffect(() => {
    if (!isOpen || panel !== 'lyrics' || !isPlaying) return;
    let rafId = 0;
    const tick = () => {
      const anchor = lyricClockAnchorRef.current;
      const elapsedSec = ((performance.now() - anchor.perfNow) / 1000) * (playbackSpeed || 1);
      // Clamp extrapolation slightly so paused/buffering audio never drifts far ahead
      const next = anchor.baseTime + Math.min(elapsedSec, 0.45);
      setSmoothLyricTime(next);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isOpen, panel, isPlaying, playbackSpeed]);

  const syncedLyricClock = Math.max(0, smoothLyricTime + lyricSyncOffset);

  // Active lyric line calculation locked to high-res clock + per-track offset
  const activeLyricIndex = useMemo(() => {
    if (!track.lyrics || track.lyrics.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < track.lyrics.length; i++) {
      if (syncedLyricClock >= track.lyrics[i].time - 0.08) idx = i;
      else break;
    }
    return idx;
  }, [track.lyrics, syncedLyricClock]);

  // Precompute word-by-word timing maps for every lyric line (zero per-frame allocations!)
  const lyricWordTimings = useMemo(() => {
    if (!track.lyrics || track.lyrics.length === 0) return [] as WordTiming[][];
    return track.lyrics.map((line, i) => {
      const nextStart =
        i + 1 < track.lyrics.length
          ? track.lyrics[i + 1].time
          : Math.max(duration || line.time + 4.5, line.time + 4.5);
      return computeLineWordTimings(line.text, line.time, nextStart);
    });
  }, [track.lyrics, duration]);

  useEffect(() => {
    if (panel === 'lyrics' && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({
        behavior: prefs.reduceAnimation ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  }, [activeLyricIndex, panel, prefs.reduceAnimation]);

  const progressPct = Math.min(100, (currentTime / Math.max(1, duration)) * 100);
  const currentQueueIdx = queueTracks.findIndex((t) => t.id === track.id);
  const upcomingStartIdx = currentQueueIdx >= 0 ? currentQueueIdx + 1 : 0;
  const upcomingTracks = useMemo(
    () => queueTracks.slice(upcomingStartIdx),
    [queueTracks, upcomingStartIdx]
  );

  const { manualUpcomingTracks, autoplayUpcomingTracks } = useMemo(() => {
    if (!autoplayEnabled || autoplayStartIndex === null || autoplayStartIndex === undefined) {
      return { manualUpcomingTracks: upcomingTracks, autoplayUpcomingTracks: [] as Track[] };
    }
    const splitOffset = Math.max(0, Math.min(upcomingTracks.length, autoplayStartIndex - upcomingStartIdx));
    return {
      manualUpcomingTracks: upcomingTracks.slice(0, splitOffset),
      autoplayUpcomingTracks: upcomingTracks.slice(splitOffset),
    };
  }, [autoplayEnabled, autoplayStartIndex, upcomingStartIdx, upcomingTracks]);

  // Infinite scroll observer for unlimited YouTube Music Up Next queue
  useEffect(() => {
    if (!isOpen || panel !== 'queue' || queueSubTab !== 'upnext' || !autoplayEnabled || !onLoadMoreUpNext) {
      return;
    }
    const sentinel = upNextSentinelRef.current;
    const root = upNextScrollRef.current;
    if (!sentinel || !root || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !upNextLoadingMore && !ytSuggestionsLoading) {
          onLoadMoreUpNext();
        }
      },
      { root, rootMargin: '220px 0px', threshold: 0.01 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    isOpen,
    panel,
    queueSubTab,
    autoplayEnabled,
    onLoadMoreUpNext,
    upNextLoadingMore,
    ytSuggestionsLoading,
    upcomingTracks.length,
  ]);

  // Register deterministic Back-button handler while full-screen player is open:
  // Sub-sheets -> Cinema mode -> Lyrics/Up Next panel -> Collapse player back to Home
  useEffect(() => {
    if (!onRegisterBackHandler) return;
    if (!isOpen) {
      onRegisterBackHandler(null);
      return;
    }
    const handler = (): boolean => {
      if (moreSheetOpen) {
        setMoreSheetOpen(false);
        return true;
      }
      if (qualitySheetOpen) {
        setQualitySheetOpen(false);
        return true;
      }
      if (downloadSheetOpen) {
        setDownloadSheetOpen(false);
        return true;
      }
      if (cleanCinemaMode) {
        setCleanCinemaMode(false);
        return true;
      }
      if (panel !== 'player') {
        setPanel('player');
        return true;
      }
      onClose();
      return true;
    };
    onRegisterBackHandler(handler);
    return () => onRegisterBackHandler(null);
  }, [
    isOpen,
    onRegisterBackHandler,
    moreSheetOpen,
    qualitySheetOpen,
    downloadSheetOpen,
    cleanCinemaMode,
    panel,
    onClose,
  ]);

  // Smooth swipe-down-to-minimize gesture on full-screen player (never conflicts with horizontal art swipe or scrolled Lyrics/Up Next lists)
  const [dismissDragY, setDismissDragY] = useState(0);
  const [isDismissDragging, setIsDismissDragging] = useState(false);
  const dismissGestureRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    active: boolean;
    cancelled: boolean;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setDismissDragY(0);
      setIsDismissDragging(false);
      dismissGestureRef.current = null;
    }
  }, [isOpen]);

  const handlePlayerTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    if (moreSheetOpen || qualitySheetOpen || downloadSheetOpen) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [data-no-dismiss-drag="true"]')) return;
    // Allow normal scroll inside Lyrics / Up Next lists unless already scrolled to the very top
    let node: HTMLElement | null = target;
    while (node && node !== e.currentTarget) {
      if (node.scrollHeight > node.clientHeight + 6 && node.scrollTop > 3) {
        return;
      }
      node = node.parentElement;
    }
    const touch = e.touches[0];
    dismissGestureRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: performance.now(),
      active: false,
      cancelled: false,
    };
  };

  const handlePlayerTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const g = dismissGestureRef.current;
    if (!g || g.cancelled || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - g.startX;
    const dy = touch.clientY - g.startY;
    if (!g.active) {
      if (dy < -10 || (Math.abs(dx) > 12 && Math.abs(dx) >= dy * 0.9)) {
        g.cancelled = true;
        return;
      }
      if (dy > 14 && dy > Math.abs(dx) * 1.45) {
        g.active = true;
        setIsDismissDragging(true);
      } else {
        return;
      }
    }
    const clamped = Math.max(0, Math.min(360, Math.round(dy * 0.92)));
    setDismissDragY(clamped);
  };

  const handlePlayerTouchEnd = () => {
    const g = dismissGestureRef.current;
    dismissGestureRef.current = null;
    if (!g || !g.active) {
      setIsDismissDragging(false);
      setDismissDragY(0);
      return;
    }
    const elapsedMs = Math.max(16, performance.now() - g.startTime);
    const velocity = dismissDragY / elapsedMs;
    const shouldClose = dismissDragY >= 86 || (dismissDragY >= 38 && velocity >= 0.55);
    setIsDismissDragging(false);
    setDismissDragY(0);
    if (shouldClose) {
      nativeHaptic('light');
      onClose();
    }
  };

  if (!isOpen) return null;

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
      onTouchStart={handlePlayerTouchStart}
      onTouchMove={handlePlayerTouchMove}
      onTouchEnd={handlePlayerTouchEnd}
      onTouchCancel={handlePlayerTouchEnd}
      style={{
        transform: dismissDragY > 0 ? `translate3d(0, ${dismissDragY}px, 0)` : undefined,
        opacity: dismissDragY > 0 ? Math.max(0.62, 1 - dismissDragY / 560) : 1,
        borderRadius: dismissDragY > 6 ? '22px' : undefined,
      }}
      className={`fixed inset-0 z-50 flex flex-col bg-[#08080a] text-white overflow-hidden select-none ${
        isDismissDragging ? '' : 'transition-[transform,opacity,border-radius] duration-200 ease-out'
      }`}
    >
      {/* Dynamic Album-Color Ambient Backdrop + Full-Bleed Vertical Playable Video Canvas */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden apu-gpu-layer" aria-hidden="true">
        {(() => {
          const primaryRgb = albumPalette?.accentRgb ?? track.accentRgb ?? '250, 36, 60';
          const secondaryRgb = albumPalette?.secondaryRgb ?? '168, 85, 247';
          const deepBg = albumPalette?.deepBgHex ?? '#09090b';
          if (prefs.playerTheme === 'legacy') {
            return (
              <div
                className="absolute inset-0 transition-opacity duration-700"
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
                  className="absolute inset-0 transition-opacity duration-700"
                  style={{
                    background: `radial-gradient(circle at 28% 16%, rgba(${primaryRgb}, 0.44), transparent 56%), radial-gradient(circle at 82% 76%, rgba(${secondaryRgb}, 0.28), transparent 54%), linear-gradient(180deg, rgba(10,10,12,0.45) 0%, rgba(8,8,10,0.84) 64%, rgba(8,8,10,0.96) 100%)`,
                  }}
                />
              )}
            </>
          );
        })()}

        {/* FULL-BLEED SPOTIFY CANVAS VIDEO LAYER (Tier 1: Official 9:16 Tall HLS · Tier 2: Verified Official Music Video 8s Loop) */}
        {isVerticalCanvasActive && (
          <div className="absolute inset-0 flex items-center justify-center overflow-hidden bg-black">
            {/* Soft ambient desktop wings behind centered 9:16 Canvas */}
            <img
              src={track.coverUrl}
              alt=""
              referrerPolicy="no-referrer"
              className="hidden sm:block absolute inset-0 w-full h-full object-cover scale-125 blur-[42px] opacity-35 saturate-150"
            />
            <div className="relative w-full h-full sm:max-w-[520px] sm:h-full overflow-hidden sm:shadow-[0_0_100px_rgba(0,0,0,0.92)]">
              {/* High-Res Cover Art Underlay while official Canvas buffers (zero black flash) */}
              <img
                src={track.coverUrl}
                alt=""
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover scale-105 brightness-75 saturate-110 transition-opacity duration-500"
              />

              {/* Tier 1: Official 9:16 Tall Motion Canvas (Apple HLS .m3u8 with H.264 priority) */}
              {effectiveVerticalHls ? (
                <video
                  ref={verticalHlsVideoRef}
                  muted
                  loop
                  playsInline
                  autoPlay
                  className={`relative z-[1] w-full h-full object-cover transition-opacity duration-500 ${
                    verticalHlsReady ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              ) : verticalShortId ? (
                isNativeApk ? (
                  /* Tier 2 (Android APK): Verified Official Music Video looping iconic 8-second Spotify Canvas slice */
                  nativeVerticalUrl ? (
                    <video
                      ref={nativeVerticalVideoRef}
                      src={nativeVerticalUrl}
                      muted
                      playsInline
                      autoPlay={isPlaying}
                      onLoadedMetadata={(e) => {
                        const v = e.currentTarget;
                        const maxStart = Number.isFinite(v.duration) && v.duration > 14 ? v.duration - 10 : 0;
                        const start = Math.min(canvasLoopStartSec, maxStart);
                        try {
                          if (start > 0) v.currentTime = start;
                        } catch {
                          // ignore early seek
                        }
                      }}
                      onTimeUpdate={(e) => {
                        const v = e.currentTarget;
                        const maxStart = Number.isFinite(v.duration) && v.duration > 14 ? v.duration - 10 : 0;
                        const start = Math.min(canvasLoopStartSec, maxStart);
                        const loopEnd = start + canvasLoopDurationSec;
                        if (v.currentTime >= loopEnd || (start > 2 && v.currentTime < start - 1.5)) {
                          try {
                            v.currentTime = start;
                          } catch {
                            // ignore seek error
                          }
                        }
                      }}
                      onPlaying={() => setNativeVerticalReady(true)}
                      className={`relative z-[1] w-full h-full object-cover transition-opacity duration-500 ${
                        nativeVerticalReady ? 'opacity-100' : 'opacity-0'
                      }`}
                    />
                  ) : null
                ) : (
                  /* Tier 2 (Web): Verified Official Music Video looping iconic 8-second highlight slice, center-cropped to 9:16 */
                  <iframe
                    ref={verticalIframeRef}
                    key={`vertical-canvas-${verticalShortId}-${canvasLoopStartSec}`}
                    src={`https://www.youtube.com/embed/${verticalShortId}?autoplay=1&mute=1&controls=0&loop=1&playlist=${verticalShortId}&start=${canvasLoopStartSec}&end=${
                      canvasLoopStartSec + canvasLoopDurationSec
                    }&playsinline=1&modestbranding=1&rel=0&iv_load_policy=3&disablekb=1&fs=0&enablejsapi=1&origin=${encodeURIComponent(
                      window.location.origin
                    )}`}
                    onLoad={() => {
                      setVerticalIframeLoaded(true);
                      const iframe = verticalIframeRef.current;
                      if (iframe?.contentWindow) {
                        try {
                          iframe.contentWindow.postMessage(
                            JSON.stringify({
                              event: 'command',
                              func: isPlaying ? 'playVideo' : 'pauseVideo',
                              args: [],
                            }),
                            '*'
                          );
                        } catch {
                          // ignore
                        }
                      }
                    }}
                    title={`${track.title} official canvas loop`}
                    allow="autoplay; encrypted-media; picture-in-picture"
                    className={`relative z-[1] w-full h-full border-0 pointer-events-none transition-opacity duration-500 ${
                      canvasKind === 'official-video-loop' ? 'scale-[2.35]' : 'scale-[1.12]'
                    } ${verticalIframeLoaded ? 'opacity-100' : 'opacity-0'}`}
                  />
                )
              ) : null}

              {/* Authentic Spotify Canvas Scrims: Whisper-light top feather + rich floating bottom dock gradient */}
              <div
                className={`absolute inset-x-0 top-0 h-[20%] z-[2] bg-gradient-to-b from-black/55 via-black/20 to-transparent transition-opacity duration-300 ${
                  cleanCinemaMode ? 'opacity-0' : 'opacity-100'
                }`}
              />
              <div
                className={`absolute inset-x-0 bottom-0 h-[52%] z-[2] bg-gradient-to-t from-black/95 via-black/62 to-transparent transition-opacity duration-300 ${
                  cleanCinemaMode ? 'opacity-25' : 'opacity-100'
                }`}
              />
            </div>
          </div>
        )}
      </div>

      {/* Top Bar: Minimal Transparent Spotify Header when Canvas is active, Classic Segmented Bar otherwise */}
      {isVerticalCanvasActive ? (
        <header
          className={`relative z-10 flex items-center justify-between gap-2 px-4 sm:px-6 pt-4 pb-2 max-w-[520px] w-full mx-auto shrink-0 transition-opacity duration-200 ${
            cleanCinemaMode ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-full hover:bg-white/10 active:scale-95 flex items-center justify-center transition-all shrink-0 text-white"
            aria-label="Minimize Now Playing"
          >
            <ChevronDown className="w-6 h-6" />
          </button>

          <div className="min-w-0 flex-1 text-center px-2">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/70 truncate">
              Playing from
            </p>
            <p className="text-xs font-semibold text-white truncate">
              {queueSourceLabel || (track.album && track.album !== 'YouTube Music' ? track.album : 'APU Music')}
            </p>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                nativeHaptic('light');
                setCanvasViewPref('song');
                setCleanCinemaMode(false);
                handleSelectVideoMode(false);
              }}
              className="min-h-[44px] min-w-[44px] rounded-full hover:bg-white/10 active:scale-95 flex items-center justify-center transition-all text-white/90"
              aria-label="Switch to album cover art"
              title="Switch to album cover art"
            >
              <Disc3 className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setMoreSheetOpen(true)}
              className="min-h-[44px] min-w-[44px] rounded-full hover:bg-white/10 active:scale-95 flex items-center justify-center transition-all text-white"
              aria-label="More options"
              title="More options"
            >
              <MoreHorizontal className="w-5 h-5" />
            </button>
          </div>
        </header>
      ) : (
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
            {onOpenAmbientMixer && (
              <button
                type="button"
                onClick={() => {
                  nativeHaptic('light');
                  onOpenAmbientMixer();
                }}
                className={`relative min-h-[44px] min-w-[44px] rounded-full backdrop-blur-md flex items-center justify-center transition-colors ${
                  ambientActiveCount > 0
                    ? 'bg-[#fa2d48]/25 text-[#ff6d82] border border-[#fa2d48]/40'
                    : 'bg-white/10 hover:bg-white/15 text-white'
                }`}
                aria-label="Open Ambient Soundscape Mixer"
                title={
                  ambientActiveCount > 0
                    ? `Ambience active (${ambientActiveCount} layers)`
                    : 'Ambient Soundscape Mixer'
                }
              >
                <CloudRain className="w-4 h-4" />
                {ambientActiveCount > 0 && (
                  <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#fa2d48] shadow-[0_0_8px_#fa2d48]" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                nativeHaptic('light');
                setDownloadSheetOpen(true);
              }}
              className={`min-h-[44px] min-w-[44px] px-2 rounded-full backdrop-blur-md flex items-center justify-center gap-1 transition-colors ${
                isDownloading
                  ? 'bg-[#fa2d48]/25 text-white border border-[#fa2d48]/45'
                  : isDownloaded
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                  : 'bg-white/10 hover:bg-white/15 text-white'
              }`}
              aria-label={
                isDownloading
                  ? `Downloading track ${downloadProgress ?? 0}%`
                  : 'Download track with album art and metadata'
              }
              title={
                isDownloading
                  ? `Downloading ${downloadProgress ?? 0}%`
                  : isDownloaded
                  ? 'Downloaded with cover art & tags · Tap for options'
                  : 'Download track with album art & metadata'
              }
            >
              {isDownloading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff6d82] shrink-0" />
                  {typeof downloadProgress === 'number' && downloadProgress > 0 && (
                    <span className="text-[10px] font-mono tabular-nums font-bold pr-0.5">
                      {downloadProgress}%
                    </span>
                  )}
                </>
              ) : isDownloaded ? (
                <Check className="w-4 h-4" />
              ) : (
                <Download className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMoreSheetOpen(true)}
              className="min-h-[44px] min-w-[44px] rounded-full bg-white/10 hover:bg-white/15 backdrop-blur-md flex items-center justify-center transition-colors"
              aria-label="More options"
              title="More options"
            >
              <MoreHorizontal className="w-5 h-5" />
            </button>
          </div>
        </header>
      )}

      {/* Main Content Area */}
      <div
        className={`relative z-10 flex-1 overflow-y-auto flex flex-col ${
          isVerticalCanvasActive ? 'px-5 sm:px-6 pb-5' : 'px-5 sm:px-8 pb-8'
        }`}
      >
        {/* PANEL 1: SPOTIFY CANVAS / CLASSIC ALBUM PLAYER VIEW */}
        {panel === 'player' && (
          <div
            className={`flex-1 flex flex-col justify-between w-full mx-auto ${
              isVerticalCanvasActive
                ? 'max-w-[520px] py-1 gap-3'
                : 'max-w-xl py-1 sm:py-3 gap-4 sm:gap-5'
            }`}
          >
            {/* Song ↔ Canvas ↔ Full Video Switcher (shown cleanly in classic Album Cover & Full Video modes; hidden in Spotify Canvas mode) */}
            {!isVerticalCanvasActive && (isYouTube || hasVerticalVideo || verticalLoading) && (
              <div className="flex items-center justify-center">
                <div className="inline-flex items-center p-0.5 rounded-xl bg-black/35 backdrop-blur-md border border-white/15">
                  <button
                    type="button"
                    onClick={() => {
                      setCanvasViewPref('song');
                      setCleanCinemaMode(false);
                      handleSelectVideoMode(false);
                    }}
                    className={`min-h-[32px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                      !showVideoCanvas && !isVerticalCanvasActive
                        ? 'bg-white text-black shadow-sm'
                        : 'text-white/80 hover:text-white'
                    }`}
                  >
                    <Music2 className="w-3.5 h-3.5" />
                    Song
                  </button>

                  {(hasVerticalVideo || verticalLoading) && (
                    <button
                      type="button"
                      disabled={!hasVerticalVideo}
                      onClick={() => {
                        setCanvasViewPref('canvas');
                        handleSelectVideoMode(false);
                      }}
                      className={`min-h-[32px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                        hasVerticalVideo
                          ? 'text-white/85 hover:text-white'
                          : 'text-white/45 cursor-wait'
                      }`}
                    >
                      {verticalLoading && !hasVerticalVideo ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Clapperboard className="w-3.5 h-3.5" />
                      )}
                      <span>Canvas</span>
                    </button>
                  )}

                  {isYouTube && (
                    <button
                      type="button"
                      onClick={() => {
                        setCleanCinemaMode(false);
                        handleSelectVideoMode(true);
                      }}
                      className={`min-h-[32px] px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                        showVideoCanvas
                          ? 'apu-accent-bg text-white shadow-sm'
                          : 'text-white/80 hover:text-white'
                      }`}
                    >
                      <Film className="w-3.5 h-3.5" />
                      Video
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* PLAYABLE VIDEO / OPEN SPOTIFY CANVAS STAGE / ANIMATED MOTION ALBUM COVER FRAME */}
            <div className="flex-1 flex items-center justify-center min-h-[220px]">
              {isVerticalCanvasActive ? (
                /* Open Unobstructed Spotify Canvas Stage (Single-tap hide/show controls · Double-tap seek/like · Swipe next/prev) */
                <div
                  ref={coverFrameRef}
                  onTouchStart={handleCoverTouchStart}
                  onTouchMove={handleCoverTouchMove}
                  onTouchEnd={handleCoverTouchEnd}
                  onDoubleClick={(e) => {
                    triggerZoneDoubleAction(
                      e.clientX,
                      coverFrameRef.current?.getBoundingClientRect() ?? null
                    );
                  }}
                  onClick={() => {
                    if (suppressNextClickRef.current) {
                      suppressNextClickRef.current = false;
                      return;
                    }
                    setCleanCinemaMode((prev) => !prev);
                  }}
                  className="relative w-full h-full min-h-[260px] flex flex-col items-center justify-center cursor-pointer touch-pan-y select-none"
                >
                  {/* 3-Zone Double-Tap Seek HUD (-10s / +10s) */}
                  {seekGestureHud && (
                    <div
                      className={`absolute inset-y-0 flex items-center justify-center pointer-events-none w-1/2 ${
                        seekGestureHud.dir === 'back' ? 'left-0' : 'right-0'
                      }`}
                    >
                      <div className="px-4 py-3 rounded-2xl bg-black/60 backdrop-blur-md border border-white/15 flex flex-col items-center gap-1 text-white shadow-xl">
                        {seekGestureHud.dir === 'back' ? (
                          <RotateCcw className="w-6 h-6" />
                        ) : (
                          <RotateCw className="w-6 h-6" />
                        )}
                        <span className="text-xs font-mono tabular-nums font-bold">
                          {seekGestureHud.dir === 'back' ? `-${seekGestureHud.sec}s` : `+${seekGestureHud.sec}s`}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Double-tap Heart Burst overlay */}
                  {heartBurst && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-24 h-24 rounded-full bg-[#fa2d48]/25 backdrop-blur-sm flex items-center justify-center animate-ping">
                        <Heart className="w-12 h-12 text-[#fa2d48] fill-current" />
                      </div>
                      <Heart className="w-14 h-14 text-white fill-[#fa2d48] absolute drop-shadow-[0_6px_24px_rgba(250,45,72,0.85)]" />
                    </div>
                  )}
                </div>
              ) : showVideoCanvas && isYouTube ? (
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
                /* BitChord Animated Motion Cover (HLS .m3u8) + 60fps Swipe/Double-Tap Gestures */
                <div
                  ref={coverFrameRef}
                  onTouchStart={handleCoverTouchStart}
                  onTouchMove={handleCoverTouchMove}
                  onTouchEnd={handleCoverTouchEnd}
                  onDoubleClick={(e) => {
                    triggerZoneDoubleAction(
                      e.clientX,
                      coverFrameRef.current?.getBoundingClientRect() ?? null
                    );
                  }}
                  onClick={() => {
                    if (suppressNextClickRef.current) {
                      suppressNextClickRef.current = false;
                      return;
                    }
                    if (isYouTube) handleSelectVideoMode(true);
                    else onTogglePlay();
                  }}
                  className={`relative w-full overflow-hidden shadow-[0_28px_80px_rgba(0,0,0,0.72)] border border-white/15 bg-zinc-900 cursor-pointer group transition-transform duration-500 will-change-transform touch-pan-y ${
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

                  {/* 3-Zone Double-Tap Seek HUD (-10s / +10s) */}
                  {seekGestureHud && (
                    <div
                      className={`absolute inset-y-0 flex items-center justify-center pointer-events-none w-1/2 bg-black/25 ${
                        seekGestureHud.dir === 'back' ? 'left-0 rounded-l-3xl' : 'right-0 rounded-r-3xl'
                      }`}
                    >
                      <div className="px-4 py-3 rounded-2xl bg-black/65 backdrop-blur-md border border-white/15 flex flex-col items-center gap-1 text-white shadow-xl">
                        {seekGestureHud.dir === 'back' ? (
                          <RotateCcw className="w-6 h-6" />
                        ) : (
                          <RotateCw className="w-6 h-6" />
                        )}
                        <span className="text-xs font-mono tabular-nums font-bold">
                          {seekGestureHud.dir === 'back' ? `-${seekGestureHud.sec}s` : `+${seekGestureHud.sec}s`}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Live Horizontal Swipe-to-Skip Edge Cue */}
                  {swipeHintDir && (
                    <div
                      className={`absolute inset-y-0 flex items-center pointer-events-none px-4 ${
                        swipeHintDir === 'next' ? 'right-0' : 'left-0'
                      }`}
                    >
                      <div className="w-11 h-11 rounded-full bg-black/65 backdrop-blur-md border border-white/20 flex items-center justify-center text-white shadow-lg">
                        {swipeHintDir === 'next' ? (
                          <SkipForward className="w-5 h-5 fill-current" />
                        ) : (
                          <SkipBack className="w-5 h-5 fill-current" />
                        )}
                      </div>
                    </div>
                  )}

                  {/* Double-tap Heart Burst overlay */}
                  {heartBurst && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none bg-black/15">
                      <div className="w-24 h-24 rounded-full bg-[#fa2d48]/25 backdrop-blur-sm flex items-center justify-center animate-ping">
                        <Heart className="w-12 h-12 text-[#fa2d48] fill-current" />
                      </div>
                      <Heart className="w-14 h-14 text-white fill-[#fa2d48] absolute drop-shadow-[0_6px_24px_rgba(250,45,72,0.85)]" />
                    </div>
                  )}

                  {/* Subtle bottom gradient for clean interactive Video trigger */}
                  {isYouTube && (
                    <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/70 via-black/25 to-transparent flex items-end justify-between p-3.5">
                      <span className="text-[11px] font-medium text-white/80">
                        {motionReady ? 'Animated Cover' : 'Swipe skip · 2× tap ±10s / like'}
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

            {/* Floating Bottom Controls Dock (Spotify Canvas Style when active · Classic Layout otherwise) */}
            <div
              className={`space-y-2.5 transition-all duration-200 ${
                isVerticalCanvasActive && cleanCinemaMode
                  ? 'opacity-0 pointer-events-none translate-y-3'
                  : 'opacity-100'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                {isVerticalCanvasActive && (
                  <img
                    src={track.coverUrl}
                    alt={track.title}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-lg object-cover shrink-0 shadow-lg border border-white/15"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <h2
                    className={`text-xl sm:text-2xl font-bold tracking-tight truncate ${
                      prefs.fontStyle === 'editorial' ? 'font-serif' : 'font-display'
                    }`}
                  >
                    {track.title}
                  </h2>
                  <div className="flex items-center gap-2 mt-0.5 min-w-0">
                    <div className="flex items-center min-w-0 text-sm sm:text-base text-white/80 truncate">
                      {onOpenArtist ? (
                        <span className="inline-flex items-center min-w-0 truncate">
                          {trackArtists.map((artistName, idx) => (
                            <React.Fragment key={`${artistName}-${idx}`}>
                              {idx > 0 && <span className="text-white/50 mx-0.5 shrink-0">,</span>}
                              <button
                                type="button"
                                onClick={() => handleTapArtist(artistName)}
                                className="inline-flex items-center gap-0.5 text-left text-white/85 hover:text-white active:opacity-70 hover:underline decoration-white/50 underline-offset-2 transition-all truncate min-w-0"
                                title={`Open ${artistName} artist page`}
                                aria-label={`Open ${artistName} artist page`}
                              >
                                <span className="truncate">{artistName}</span>
                                {!isVerticalCanvasActive && trackArtists.length === 1 && (
                                  <ChevronRight className="w-3.5 h-3.5 text-white/50 shrink-0" />
                                )}
                              </button>
                            </React.Fragment>
                          ))}
                        </span>
                      ) : (
                        <span className="truncate">{track.artist}</span>
                      )}
                      {!isVerticalCanvasActive && track.album && track.album !== 'YouTube Music' ? (
                        <span className="text-white/55 truncate shrink"> · {track.album}</span>
                      ) : null}
                    </div>
                    {!isVerticalCanvasActive && (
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
                    )}
                  </div>
                </div>

                {/* Quick Favorite Song Button */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      nativeHaptic('medium');
                      onToggleLike();
                    }}
                    className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center transition-colors ${
                      isLiked
                        ? isVerticalCanvasActive
                          ? 'text-[#fa2d48]'
                          : 'bg-[#fa2d48]/20 text-[#fa2d48]'
                        : isVerticalCanvasActive
                        ? 'text-white/85 hover:text-white'
                        : 'bg-white/10 text-white/75 hover:text-white'
                    }`}
                    aria-label={isLiked ? 'Remove song from favorites' : 'Add song to favorites'}
                    title={isLiked ? 'Favorited Song' : 'Favorite Song'}
                  >
                    <Heart className={`w-6 h-6 ${isLiked ? 'fill-current' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Optional BitChord Nerd Stats line (Classic mode) */}
              {!isVerticalCanvasActive && prefs.showNerdStats && (
                <p className="text-[11px] font-mono text-white/55 truncate">
                  {track.formatLabel} · Quality: {prefs.audioQualityWifi.toUpperCase()}
                  {downloadedQuality ? ` · Offline: ${downloadedQuality.toUpperCase()}` : ''} ·{' '}
                  {isNativeApk ? 'Media3 Native' : 'Web Audio'}
                </p>
              )}

              {/* Subtle 1-line synced lyric peek (Classic mode) */}
              {!isVerticalCanvasActive && prefs.syncedLyricsEnabled && !prefs.hideLyricsPreview && activeLyricText && (
                <button
                  type="button"
                  onClick={() => setPanel('lyrics')}
                  className="w-full text-left px-3.5 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.08] text-xs sm:text-sm text-white/85 truncate transition-colors"
                >
                  “{activeLyricText}”
                </button>
              )}
              {/* Optional Live Audio Visualizer / Ambient Waveform (Classic mode) */}
              {!isVerticalCanvasActive && prefs.audioVisualizerEnabled && (
                <div className="pt-1">
                  <AudioVisualizerCanvas
                    enabled={Boolean(prefs.audioVisualizerEnabled)}
                    isPlaying={isPlaying}
                    primaryRgb={albumPalette?.accentRgb ?? track.accentRgb ?? '250, 36, 60'}
                    secondaryRgb={albumPalette?.secondaryRgb ?? '168, 85, 247'}
                    bpm={track.bpm}
                  />
                </div>
              )}
            </div>

            {/* Scrubber & Timestamps */}
            <div
              className={`space-y-1 transition-all duration-200 ${
                isVerticalCanvasActive && cleanCinemaMode
                  ? 'opacity-0 pointer-events-none translate-y-3'
                  : 'opacity-100'
              }`}
            >
              {autoMixStatus?.active && (
                <div className="flex items-center justify-center pb-0.5">
                  <p className="text-[11px] font-semibold text-white/85 truncate max-w-[260px]">
                    {autoMixStatus.phase === 'out' && autoMixStatus.nextTitle
                      ? `AutoMix · Mixing into ${autoMixStatus.nextTitle}`
                      : 'AutoMix · Smoothly blending'}
                  </p>
                </div>
              )}
              <div className="relative h-6 flex items-center group">
                <div
                  className={`w-full rounded-full bg-white/25 overflow-hidden ${
                    isVerticalCanvasActive ? 'h-1' : 'h-1.5'
                  }`}
                >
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
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-white/70">
                <span>{fmt(currentTime)}</span>
                {!isVerticalCanvasActive && (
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
                )}
                <span>
                  {prefs.showTotalDuration
                    ? fmt(duration)
                    : `-${fmt(Math.max(0, duration - currentTime))}`}
                </span>
              </div>
            </div>

            {/* Primary Transport Controls */}
            <div
              className={`flex items-center justify-between gap-2 px-1 transition-all duration-200 ${
                isVerticalCanvasActive && cleanCinemaMode
                  ? 'opacity-0 pointer-events-none translate-y-3'
                  : 'opacity-100'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  nativeHaptic('light');
                  onToggleShuffle();
                }}
                className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center transition-colors ${
                  shuffle ? 'apu-accent-text' : 'text-white/70 hover:text-white'
                }`}
                aria-label="Toggle shuffle"
              >
                <Shuffle className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  nativeHaptic('medium');
                  onPrev();
                }}
                className="min-h-[48px] min-w-[48px] rounded-full flex items-center justify-center hover:bg-white/10 active:scale-95 transition-all"
                aria-label="Previous track"
              >
                <SkipBack className="w-7 h-7 fill-current" />
              </button>

              <button
                type="button"
                onClick={() => {
                  nativeHaptic('medium');
                  onTogglePlay();
                }}
                className="w-16 h-16 sm:w-[68px] sm:h-[68px] rounded-full bg-white text-black flex items-center justify-center shadow-2xl hover:scale-105 active:scale-95 transition-transform"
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
                onClick={() => {
                  nativeHaptic('medium');
                  onNext();
                }}
                className="min-h-[48px] min-w-[48px] rounded-full flex items-center justify-center hover:bg-white/10 active:scale-95 transition-all"
                aria-label="Next track"
              >
                <SkipForward className="w-7 h-7 fill-current" />
              </button>

              <button
                type="button"
                onClick={() => {
                  nativeHaptic('light');
                  onCycleRepeat();
                }}
                className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center transition-colors ${
                  repeatMode !== 'off' ? 'apu-accent-text' : 'text-white/70 hover:text-white'
                }`}
                aria-label={`Repeat mode ${repeatMode}`}
              >
                {repeatMode === 'one' ? <Repeat1 className="w-5 h-5" /> : <Repeat className="w-5 h-5" />}
              </button>
            </div>

            {/* Spotify Canvas Bottom Thumb-Zone Utility Bar OR Classic Volume Slider */}
            {isVerticalCanvasActive ? (
              <div
                className={`flex items-center justify-between pt-0.5 transition-all duration-200 ${
                  cleanCinemaMode ? 'opacity-0 pointer-events-none translate-y-3' : 'opacity-100'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    nativeHaptic('light');
                    setPanel('lyrics');
                  }}
                  className="min-h-[44px] px-2.5 rounded-xl flex items-center gap-1.5 text-white/80 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap"
                  aria-label="Open Lyrics"
                >
                  <MessageSquareQuote className="w-4 h-4 shrink-0" />
                  <span className="text-xs font-medium">Lyrics</span>
                </button>

                <div className="flex items-center gap-1">
                  {isYouTube && (
                    <button
                      type="button"
                      onClick={() => {
                        nativeHaptic('light');
                        setCleanCinemaMode(false);
                        handleSelectVideoMode(true);
                      }}
                      className="min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 transition-colors"
                      aria-label="Watch full music video"
                      title="Watch full music video"
                    >
                      <Film className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      nativeHaptic('light');
                      setQualitySheetOpen(true);
                    }}
                    className="min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 transition-colors"
                    aria-label="Audio quality"
                    title={`Quality: ${
                      DOWNLOAD_TIERS.find((t) => t.id === prefs.audioQualityWifi)?.label || 'Lossless'
                    }`}
                  >
                    <AudioLines className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      nativeHaptic('light');
                      setDownloadSheetOpen(true);
                    }}
                    className={`min-h-[44px] min-w-[44px] px-1.5 rounded-full flex items-center justify-center gap-1 transition-colors ${
                      isDownloading
                        ? 'text-[#ff6d82]'
                        : isDownloaded
                        ? 'text-emerald-400'
                        : 'text-white/80 hover:text-white hover:bg-white/10'
                    }`}
                    aria-label={
                      isDownloading
                        ? `Downloading ${downloadProgress ?? 0}%`
                        : isDownloaded
                        ? 'Downloaded'
                        : 'Download track'
                    }
                    title="Download with cover art & tags"
                  >
                    {isDownloading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        {typeof downloadProgress === 'number' && downloadProgress > 0 && (
                          <span className="text-[10px] font-mono tabular-nums font-bold">
                            {downloadProgress}%
                          </span>
                        )}
                      </>
                    ) : isDownloaded ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      nativeHaptic('light');
                      setPanel('queue');
                    }}
                    className="min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 transition-colors"
                    aria-label="Open Up Next queue"
                    title="Up Next"
                  >
                    <ListMusic className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              !prefs.hideVolumeBar && (
                <div className="flex items-center gap-3 px-1 pb-1">
                  <button
                    type="button"
                    onClick={() => {
                      nativeHaptic('light');
                      onToggleMute();
                    }}
                    className="text-white/65 hover:text-white transition-colors"
                    aria-label={muted ? 'Unmute' : 'Mute'}
                  >
                    {muted || volume === 0 ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                  <SmoothVolumeSlider
                    value={volume}
                    muted={muted}
                    onLiveChange={(v) => (onLiveVolume ? onLiveVolume(v) : onChangeVolume(v))}
                    onCommit={onChangeVolume}
                    trackBgClass="bg-white/20"
                    fillClass="bg-white"
                    ariaLabel="Volume"
                  />
                </div>
              )
            )}
          </div>
        )}

        {/* PANEL 2: WORD-BY-WORD GLOW SYNCED LYRICS, KARAOKE VOCAL REMOVER & LIVE TRANSLATION */}
        {panel === 'lyrics' && (
          <div className="flex-1 flex flex-col max-w-2xl w-full mx-auto py-2 gap-3 min-h-0">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={track.coverUrl}
                  alt={track.title}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-xl object-cover shrink-0 shadow-md"
                />
                <div className="min-w-0">
                  <p className="font-display font-bold text-sm truncate">{track.title}</p>
                  <p className="text-xs text-white/65 truncate flex items-center gap-1">
                    {onOpenArtist ? (
                      <button
                        type="button"
                        onClick={() => handleTapArtist(trackArtists[0])}
                        className="inline-flex items-center gap-0.5 text-white/75 hover:text-white hover:underline underline-offset-2 truncate transition-colors"
                        title={`Open ${trackArtists[0]} artist page`}
                      >
                        <span className="truncate">{track.artist}</span>
                        <ChevronRight className="w-3 h-3 text-white/45 shrink-0" />
                      </button>
                    ) : (
                      <span className="truncate">{track.artist}</span>
                    )}
                    {track.lyricsSource ? <span className="text-white/50 shrink-0">· {track.lyricsSource}</span> : null}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex items-center gap-0.5 p-1 rounded-xl bg-white/10">
                  {(
                    [
                      { id: 'glow', label: 'Glow' },
                      { id: 'flow', label: 'Flow' },
                      { id: 'halo', label: 'Halo' },
                      { id: 'letter', label: 'Letter' },
                    ] as const
                  ).map((style) => (
                    <button
                      key={style.id}
                      type="button"
                      onClick={() => onChangeLyricStyle(style.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                        lyricStyle === style.id
                          ? 'bg-white text-black shadow-sm'
                          : 'text-white/70 hover:text-white'
                      }`}
                    >
                      {style.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={onFetchLiveLyrics}
                  disabled={isLoadingLyrics}
                  className="min-h-[32px] px-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingLyrics ? 'animate-spin' : ''}`} />
                  Sync
                </button>
                {onOpenLyricsCard && track.lyrics.length > 0 && (
                  <button
                    type="button"
                    onClick={onOpenLyricsCard}
                    className="min-h-[32px] px-2.5 rounded-xl apu-accent-bg text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    Card
                  </button>
                )}
              </div>
            </div>

            {/* Compact-by-Default Expandable Karaoke + Timing + Live Translation Card */}
            <div
              ref={lyricsToolsCardRef}
              className={`rounded-2xl border backdrop-blur-md transition-[background-color,border-color,padding,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                lyricsToolsExpanded
                  ? 'bg-white/[0.09] border-white/18 p-3 shadow-[0_12px_32px_rgba(0,0,0,0.32)]'
                  : 'bg-white/[0.05] hover:bg-white/[0.08] border-white/10 px-3 py-1.5'
              }`}
            >
              {/* Compact Always-Visible Trigger Pill Row */}
              <button
                type="button"
                onClick={() => {
                  nativeHaptic('light');
                  setLyricsToolsExpanded((prev) => {
                    const next = !prev;
                    if (!next) cancelLyricsToolsAutoCollapse();
                    return next;
                  });
                }}
                aria-expanded={lyricsToolsExpanded}
                aria-label={
                  lyricsToolsExpanded
                    ? 'Collapse Karaoke, Timing and Translation controls'
                    : 'Expand Karaoke, Timing and Translation controls'
                }
                className="w-full flex items-center justify-between gap-2 text-left py-0.5"
              >
                <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
                  {onChangeKaraokeVocalCut && (
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 transition-colors ${
                        karaokeVocalCut > 0
                          ? 'bg-[#fa2d48] text-white'
                          : 'bg-white/10 text-white/80'
                      }`}
                    >
                      <Mic className="w-3 h-3" />
                      {karaokeVocalCut > 0
                        ? `Karaoke ${Math.round(karaokeVocalCut * 100)}%`
                        : 'Karaoke'}
                    </span>
                  )}

                  {track.lyrics.length > 0 && (
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-mono tabular-nums inline-flex items-center gap-1 shrink-0 transition-colors ${
                        Math.abs(lyricSyncOffset) > 0.01
                          ? 'bg-amber-400/20 text-amber-200 border border-amber-300/25'
                          : 'bg-white/[0.07] text-white/70'
                      }`}
                    >
                      <Clock className="w-2.5 h-2.5" />
                      {lyricSyncOffset > 0
                        ? `+${lyricSyncOffset.toFixed(1)}s`
                        : lyricSyncOffset < 0
                        ? `${lyricSyncOffset.toFixed(1)}s`
                        : 'Sync'}
                    </span>
                  )}

                  {track.lyrics.length > 0 && (
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 truncate transition-colors ${
                        translateMode !== 'original'
                          ? 'bg-white text-black font-semibold'
                          : 'bg-white/[0.07] text-white/75'
                      }`}
                    >
                      {isTranslatingLyrics ? (
                        <Loader2 className="w-3 h-3 animate-spin text-[#fa2d48] shrink-0" />
                      ) : (
                        <Languages className="w-3 h-3 text-[#fa2d48] shrink-0" />
                      )}
                      <span className="truncate">
                        {LYRIC_TRANSLATE_MODES.find((m) => m.id === translateMode)?.label ||
                          'Original'}
                      </span>
                    </span>
                  )}
                </div>

                <span className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center shrink-0 text-white/75">
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      lyricsToolsExpanded ? 'rotate-180' : 'rotate-0'
                    }`}
                  />
                </span>
              </button>

              {/* Smooth Apple Spring Expandable Controls Body */}
              <div
                className={`apu-expand-grid ${lyricsToolsExpanded ? 'mt-2.5' : 'mt-0'}`}
                data-expanded={lyricsToolsExpanded ? 'true' : 'false'}
                aria-hidden={!lyricsToolsExpanded}
              >
                <div className="apu-expand-inner space-y-2.5 pt-2 border-t border-white/10">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {/* Karaoke Sing-Along Vocal Cut */}
                    {onChangeKaraokeVocalCut && (
                      <div className="flex items-center gap-2.5 flex-1 min-w-[210px]">
                        <button
                          type="button"
                          tabIndex={lyricsToolsExpanded ? 0 : -1}
                          onClick={() => {
                            nativeHaptic('light');
                            onChangeKaraokeVocalCut(karaokeVocalCut > 0 ? 0 : 0.85);
                            scheduleLyricsToolsAutoCollapse(2000);
                          }}
                          className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                            karaokeVocalCut > 0
                              ? 'bg-[#fa2d48] text-white shadow-sm'
                              : 'bg-white/10 text-white/80 hover:text-white'
                          }`}
                        >
                          <Mic className="w-3 h-3" />
                          Karaoke{' '}
                          {karaokeVocalCut > 0 ? `${Math.round(karaokeVocalCut * 100)}%` : 'Off'}
                        </button>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          tabIndex={lyricsToolsExpanded ? 0 : -1}
                          value={Math.round(karaokeVocalCut * 100)}
                          onPointerDown={() => {
                            isDraggingKaraokeSliderRef.current = true;
                            cancelLyricsToolsAutoCollapse();
                          }}
                          onPointerUp={() => {
                            isDraggingKaraokeSliderRef.current = false;
                            scheduleLyricsToolsAutoCollapse(2000);
                          }}
                          onTouchEnd={() => {
                            isDraggingKaraokeSliderRef.current = false;
                            scheduleLyricsToolsAutoCollapse(2000);
                          }}
                          onChange={(e) => {
                            onChangeKaraokeVocalCut(Number(e.target.value) / 100);
                            if (!isDraggingKaraokeSliderRef.current) {
                              scheduleLyricsToolsAutoCollapse(2000);
                            }
                          }}
                          aria-label="Karaoke vocal remover strength"
                          className="apu-range flex-1 max-w-[140px]"
                        />
                      </div>
                    )}

                    {/* Word Sync Fine-Tune Offset (-0.2s / Reset / +0.2s) */}
                    {track.lyrics.length > 0 && (
                      <div className="flex items-center gap-1 text-[11px]">
                        <span className="text-white/55 mr-0.5">Timing</span>
                        <button
                          type="button"
                          tabIndex={lyricsToolsExpanded ? 0 : -1}
                          onClick={() => {
                            nativeHaptic('light');
                            const next = Math.max(-4, Math.round((lyricSyncOffset - 0.2) * 10) / 10);
                            setLyricSyncOffset(next);
                            saveTrackLyricOffset(track.id, next);
                            scheduleLyricsToolsAutoCollapse(2200);
                          }}
                          className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white/85 font-mono"
                          title="Make lyrics appear 0.2s earlier"
                        >
                          −0.2s
                        </button>
                        <button
                          type="button"
                          tabIndex={lyricsToolsExpanded ? 0 : -1}
                          onClick={() => {
                            nativeHaptic('light');
                            setLyricSyncOffset(0);
                            saveTrackLyricOffset(track.id, 0);
                            scheduleLyricsToolsAutoCollapse(1800);
                          }}
                          className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-white/75 font-mono tabular-nums min-w-[46px] text-center"
                          title="Reset lyric sync offset"
                        >
                          {lyricSyncOffset > 0
                            ? `+${lyricSyncOffset.toFixed(1)}s`
                            : `${lyricSyncOffset.toFixed(1)}s`}
                        </button>
                        <button
                          type="button"
                          tabIndex={lyricsToolsExpanded ? 0 : -1}
                          onClick={() => {
                            nativeHaptic('light');
                            const next = Math.min(4, Math.round((lyricSyncOffset + 0.2) * 10) / 10);
                            setLyricSyncOffset(next);
                            saveTrackLyricOffset(track.id, next);
                            scheduleLyricsToolsAutoCollapse(2200);
                          }}
                          className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white/85 font-mono"
                          title="Make lyrics appear 0.2s later"
                        >
                          +0.2s
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Live Lyrics Translation & Romanization Selector */}
                  {track.lyrics.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                      <span className="text-[11px] text-white/60 inline-flex items-center gap-1 shrink-0 mr-1">
                        {isTranslatingLyrics ? (
                          <Loader2 className="w-3 h-3 animate-spin text-[#fa2d48]" />
                        ) : (
                          <Languages className="w-3 h-3 text-[#fa2d48]" />
                        )}
                        Translate:
                      </span>
                      {LYRIC_TRANSLATE_MODES.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          tabIndex={lyricsToolsExpanded ? 0 : -1}
                          onClick={() => {
                            nativeHaptic('light');
                            setTranslateMode(m.id);
                            scheduleLyricsToolsAutoCollapse(1400);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                            translateMode === m.id
                              ? 'bg-white text-black'
                              : 'bg-white/[0.07] text-white/75 hover:bg-white/15 hover:text-white'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {translateError && (
                    <p className="text-[11px] text-amber-300/90">{translateError}</p>
                  )}
                </div>
              </div>
            </div>

            <div
              onTouchMove={() => {
                if (lyricsToolsExpanded) {
                  cancelLyricsToolsAutoCollapse();
                  setLyricsToolsExpanded(false);
                }
              }}
              onWheel={() => {
                if (lyricsToolsExpanded) {
                  cancelLyricsToolsAutoCollapse();
                  setLyricsToolsExpanded(false);
                }
              }}
              className="flex-1 overflow-y-auto py-5 space-y-5 pr-2 apu-scroll-layer"
            >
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
                  const useWordGlow = lyricStyle === 'glow' || karaokeVocalCut > 0;
                  const wordTimings = lyricWordTimings[i] || [];
                  const translatedLine =
                    translateMode !== 'original' && translatedLines?.[i] ? translatedLines[i] : null;
                  const karaokeBoost = karaokeVocalCut > 0;

                  return (
                    <button
                      key={`${line.time}-${i}`}
                      ref={isActive ? activeLineRef : undefined}
                      type="button"
                      data-no-press="true"
                      onClick={() => {
                        if (lyricsToolsExpanded) {
                          cancelLyricsToolsAutoCollapse();
                          setLyricsToolsExpanded(false);
                        }
                        onSeek(Math.max(0, line.time - lyricSyncOffset));
                      }}
                      className={`block w-full text-left font-display font-bold tracking-tight transition-[opacity,transform,color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:opacity-75 ${blurClass} ${
                        isActive
                          ? karaokeBoost
                            ? 'text-3xl sm:text-5xl leading-[1.18] origin-left'
                            : lyricStyle === 'halo'
                            ? 'text-2xl sm:text-4xl text-white drop-shadow-[0_0_24px_rgba(255,255,255,0.65)] scale-[1.01] origin-left'
                            : lyricStyle === 'letter'
                            ? 'text-2xl sm:text-4xl text-[#ff375f] tracking-wide'
                            : 'text-2xl sm:text-4xl text-white scale-[1.01] origin-left'
                          : isPast
                          ? 'text-xl sm:text-2xl text-white/28 hover:text-white/60'
                          : 'text-xl sm:text-2xl text-white/42 hover:text-white/75'
                      }`}
                    >
                      {isActive && useWordGlow && wordTimings.length > 0 ? (
                        <span className="inline-flex flex-wrap gap-x-[0.28em] gap-y-1 leading-[1.22]">
                          {wordTimings.map((wt, wi) => {
                            const span = Math.max(0.06, wt.end - wt.start);
                            const progress = Math.max(
                              0,
                              Math.min(1, (syncedLyricClock - wt.start) / span)
                            );
                            const pct = Math.round(progress * 100);
                            const isCurrentWord = progress > 0.02 && progress < 0.98;
                            const isDoneWord = progress >= 0.98;
                            return (
                              <span
                                key={`${i}-w-${wi}`}
                                className="inline-block will-change-transform transition-transform duration-150"
                                style={{
                                  backgroundImage: isDoneWord
                                    ? 'linear-gradient(90deg, #ffffff 100%, #ffffff 100%)'
                                    : progress <= 0.01
                                    ? 'linear-gradient(90deg, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.34) 100%)'
                                    : `linear-gradient(90deg, #ffffff 0%, #ffffff ${pct}%, rgba(255,255,255,0.34) ${Math.min(
                                        100,
                                        pct + 12
                                      )}%, rgba(255,255,255,0.34) 100%)`,
                                  WebkitBackgroundClip: 'text',
                                  backgroundClip: 'text',
                                  color: 'transparent',
                                  transform: isCurrentWord
                                    ? 'translateY(-1.5px) scale(1.03)'
                                    : 'translateY(0px) scale(1)',
                                  filter: isCurrentWord
                                    ? 'drop-shadow(0 0 14px rgba(255, 255, 255, 0.88))'
                                    : isDoneWord
                                    ? 'drop-shadow(0 0 8px rgba(255, 255, 255, 0.35))'
                                    : 'none',
                                }}
                              >
                                {wt.word}
                              </span>
                            );
                          })}
                        </span>
                      ) : (
                        <span>{line.text.replace(/<\d{1,2}:\d{2}(?:\.\d{1,3})?>/g, '')}</span>
                      )}

                      {translatedLine && (
                        <span
                          className={`block font-sans font-medium tracking-normal mt-1.5 ${
                            isActive
                              ? 'text-sm sm:text-base text-white/85'
                              : 'text-xs sm:text-sm text-white/45'
                          }`}
                        >
                          {translatedLine}
                        </span>
                      )}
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
                  onClick={() => {
                    nativeHaptic('medium');
                    onPrev();
                  }}
                  className="p-2 text-white/80 hover:text-white"
                  aria-label="Previous"
                >
                  <SkipBack className="w-5 h-5 fill-current" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    nativeHaptic('medium');
                    onTogglePlay();
                  }}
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
                  onClick={() => {
                    nativeHaptic('medium');
                    onNext();
                  }}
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

        {/* PANEL 3: BLOOMEE-STYLE TRANSLUCENT FROSTED-GLASS UP NEXT SHEET & HISTORY MANAGER */}
        {panel === 'queue' && (
          <div className="flex-1 flex flex-col max-w-2xl w-full mx-auto mt-1 min-h-0 apu-upnext-sheet rounded-t-3xl px-3.5 sm:px-5 pt-2.5 pb-1 gap-3 shadow-2xl">
            {/* Centered Bottom-Sheet Drag Handle */}
            <div className="flex justify-center pt-0.5 pb-0.5 shrink-0" aria-hidden="true">
              <span className="w-10 h-1.5 rounded-full bg-white/30" />
            </div>

            <div className="flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setQueueSubTab('upnext')}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                    queueSubTab === 'upnext'
                      ? 'apu-accent-bg text-white shadow-sm'
                      : 'bg-white/10 text-white/75 hover:text-white'
                  }`}
                >
                  Up Next{' '}
                  <span className="tabular-nums opacity-85">
                    ({upcomingTracks.length}
                    {autoplayEnabled && upcomingTracks.length > 0 ? '+' : ''})
                  </span>
                </button>
                {prefs.showQueueHistory && (
                  <button
                    type="button"
                    onClick={() => setQueueSubTab('history')}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      queueSubTab === 'history'
                        ? 'apu-accent-bg text-white shadow-sm'
                        : 'bg-white/10 text-white/75 hover:text-white'
                    }`}
                  >
                    <History className="w-3.5 h-3.5 shrink-0" />
                    History <span className="tabular-nums opacity-85">({scrobbleHistory.length})</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onToggleShuffle}
                  className={`min-h-[40px] px-3 rounded-xl text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    shuffle ? 'apu-accent-bg text-white shadow-sm' : 'bg-white/10 text-white/75 hover:text-white'
                  }`}
                  aria-label="Toggle shuffle"
                >
                  <Shuffle className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Shuffle</span>
                </button>
                <button
                  type="button"
                  onClick={onCycleRepeat}
                  className={`min-h-[40px] px-3 rounded-xl text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    repeatMode !== 'off'
                      ? 'apu-accent-bg text-white shadow-sm'
                      : 'bg-white/10 text-white/75 hover:text-white'
                  }`}
                  aria-label={`Repeat mode: ${repeatMode}`}
                >
                  {repeatMode === 'one' ? (
                    <Repeat1 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Repeat className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="capitalize hidden sm:inline">{repeatMode}</span>
                </button>
              </div>
            </div>

            {queueSubTab === 'upnext' ? (
              <div ref={upNextScrollRef} className="flex-1 overflow-y-auto space-y-2 pr-1 pb-6">
                <div className="flex items-center justify-between gap-2 px-1">
                  <p className="text-[11px] uppercase tracking-wider text-white/50 font-medium truncate">
                    Playing from · {queueSourceLabel}
                  </p>
                  {isSignedIn && userName && (
                    <span className="text-[11px] text-emerald-400/90 shrink-0 truncate max-w-[45%]">
                      Tailored for {userName.trim().split(/\s+/)[0]}
                    </span>
                  )}
                </div>

                {/* Active Track Card */}
                <div className="p-3 rounded-2xl bg-white/12 border border-white/15 flex items-center gap-3">
                  <img
                    src={track.coverUrl}
                    alt={track.title}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-xl object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-sm truncate apu-accent-text">{track.title}</p>
                    {onOpenArtist ? (
                      <button
                        type="button"
                        onClick={() => handleTapArtist(trackArtists[0])}
                        className="inline-flex items-center gap-0.5 text-xs text-white/75 hover:text-white hover:underline underline-offset-2 truncate max-w-full transition-colors"
                      >
                        <span className="truncate">{track.artist}</span>
                        <ChevronRight className="w-3 h-3 text-white/45 shrink-0" />
                      </button>
                    ) : (
                      <p className="text-xs text-white/70 truncate">{track.artist}</p>
                    )}
                  </div>
                  <span className="text-xs font-mono tabular-nums text-white/60 shrink-0">
                    {fmt(track.duration)}
                  </span>
                </div>

                {/* TIER 1: Manual / Playlist Tracks (preserved ahead of Autoplay) */}
                {manualUpcomingTracks.length > 0 && (
                  <div className="pt-2 space-y-1.5">
                    <div className="flex items-center justify-between px-1">
                      <p className="text-[11px] uppercase tracking-wider text-white/55 font-semibold">
                        Playing Next · {manualUpcomingTracks.length}{' '}
                        {manualUpcomingTracks.length === 1 ? 'track' : 'tracks'}
                      </p>
                      <span className="text-[11px] text-white/40">Drag or use arrows</span>
                    </div>
                    {manualUpcomingTracks.map((item, offset) => {
                      const realIdx = upcomingStartIdx + offset;
                      return (
                        <div
                          key={`man-${item.id}-${realIdx}`}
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
                          className="p-2.5 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.07] flex items-center gap-3 transition-colors"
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
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium truncate text-white">{item.title}</p>
                              <p className="text-xs text-white/60 truncate">{item.artist}</p>
                            </div>
                          </button>
                          <span className="text-[11px] font-mono tabular-nums text-white/45 hidden sm:inline shrink-0">
                            {fmt(item.duration)}
                          </span>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={offset === 0}
                              onClick={() => onMoveQueueItem(realIdx, realIdx - 1)}
                              className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-white/60 hover:text-white disabled:opacity-25"
                              aria-label="Move up"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={realIdx >= queueTracks.length - 1}
                              onClick={() => onMoveQueueItem(realIdx, realIdx + 1)}
                              className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-white/60 hover:text-white disabled:opacity-25"
                              aria-label="Move down"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRemoveFromQueue(item.id)}
                              className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-white/60 hover:text-red-400"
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

                {/* TIER 2: AUTOPLAY HEADER + SWITCH + VIBE FILTER CHIPS + UNLIMITED RADIO LIST */}
                <div className="pt-3 space-y-2.5">
                  <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3 px-1">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 apu-accent-text shrink-0" />
                        <span>Autoplay</span>
                      </p>
                      <p className="text-[11px] text-white/55 truncate mt-0.5">
                        {autoplayEnabled
                          ? `Similar to ${upNextSeedTitle || track.title}`
                          : 'Paused · Turn on for endless recommendations'}
                      </p>
                    </div>

                    {onToggleAutoplay && (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={autoplayEnabled}
                        aria-label={autoplayEnabled ? 'Pause Autoplay' : 'Enable Autoplay'}
                        onClick={() => {
                          nativeHaptic('light');
                          onToggleAutoplay();
                        }}
                        className="min-w-[48px] min-h-[44px] flex items-center justify-end shrink-0"
                      >
                        <span
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-200 ${
                            autoplayEnabled ? 'apu-accent-bg' : 'bg-white/20'
                          }`}
                        >
                          <span
                            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                              autoplayEnabled ? 'translate-x-5.5' : 'translate-x-0.5'
                            }`}
                          />
                        </span>
                      </button>
                    )}
                  </div>

                  {/* YouTube Music Style Vibe Filter Bar (All, Familiar, Discover, Popular, + live mood chips) */}
                  {upNextChips.length > 0 && onSelectUpNextChip && (
                    <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1 no-scrollbar">
                      {upNextChips.map((chip) => {
                        const isSelected = activeUpNextChipId === chip.id && autoplayEnabled;
                        return (
                          <button
                            key={chip.id}
                            type="button"
                            onClick={() => {
                              nativeHaptic('light');
                              onSelectUpNextChip(chip);
                            }}
                            className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                              isSelected
                                ? 'apu-accent-bg text-white shadow-sm'
                                : 'bg-white/10 text-white/80 hover:bg-white/16 hover:text-white'
                            }`}
                          >
                            {chip.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {!isSignedIn && onSignIn && autoplayEnabled && (
                    <div className="p-3 rounded-2xl bg-gradient-to-r from-[#fa2d48]/16 via-white/[0.06] to-white/[0.04] border border-[#fa2d48]/28 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white">
                          Personalize your Up Next radio
                        </p>
                        <p className="text-[11px] text-white/65 leading-snug mt-0.5">
                          Sign in with Google to blend your liked songs &amp; favorite artists into recommendations.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={onSignIn}
                        className="min-h-[36px] px-3.5 rounded-xl bg-white text-black hover:bg-white/90 text-xs font-bold shrink-0 whitespace-nowrap transition-colors"
                      >
                        Sign In
                      </button>
                    </div>
                  )}

                  {!autoplayEnabled ? (
                    manualUpcomingTracks.length === 0 ? (
                      <div className="p-6 rounded-2xl bg-white/[0.05] text-center space-y-2">
                        <p className="text-sm text-white/75 font-medium">Autoplay is paused</p>
                        <p className="text-xs text-white/50">
                          Turn Autoplay back on above for unlimited YouTube Music recommendations, or add songs manually.
                        </p>
                      </div>
                    ) : null
                  ) : upNextChipSwitching || (ytSuggestionsLoading && autoplayUpcomingTracks.length === 0) ? (
                    <div className="space-y-1.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <div
                          key={`sk-${n}`}
                          className="p-2.5 rounded-2xl bg-white/[0.05] border border-white/[0.05] flex items-center gap-3 animate-pulse"
                        >
                          <div className="w-10 h-10 rounded-xl bg-white/10 shrink-0" />
                          <div className="flex-1 space-y-2">
                            <div className="h-3.5 w-3/5 rounded bg-white/12" />
                            <div className="h-3 w-2/5 rounded bg-white/10" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : autoplayUpcomingTracks.length === 0 ? (
                    <div className="p-6 rounded-2xl bg-white/[0.05] text-center space-y-3">
                      <p className="text-xs text-white/60">
                        Play any song online to build your unlimited YouTube Music Up Next mix.
                      </p>
                      {onLoadMoreUpNext && (
                        <button
                          type="button"
                          onClick={onLoadMoreUpNext}
                          className="min-h-[38px] px-4 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-semibold text-white transition-colors"
                        >
                          Load Recommendations
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {autoplayUpcomingTracks.map((item, idx) => {
                        const realIdx = upcomingStartIdx + manualUpcomingTracks.length + idx;
                        return (
                          <div
                            key={`auto-${item.id}-${realIdx}`}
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
                            className="p-2.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.05] flex items-center gap-3 transition-colors"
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
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium truncate text-white">{item.title}</p>
                                <p className="text-xs text-white/60 truncate">{item.artist}</p>
                              </div>
                            </button>

                            <span className="text-[11px] font-mono tabular-nums text-white/45 hidden sm:inline shrink-0">
                              {fmt(item.duration)}
                            </span>

                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                disabled={realIdx <= upcomingStartIdx}
                                onClick={() => onMoveQueueItem(realIdx, realIdx - 1)}
                                className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-white/55 hover:text-white disabled:opacity-25"
                                aria-label="Move up"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={realIdx >= queueTracks.length - 1}
                                onClick={() => onMoveQueueItem(realIdx, realIdx + 1)}
                                className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-white/55 hover:text-white disabled:opacity-25"
                                aria-label="Move down"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onRemoveFromQueue(item.id)}
                                className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-white/55 hover:text-red-400"
                                aria-label={`Remove ${item.title} from queue`}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}

                      {/* Infinite Scroll Sentinel + Loading State / Manual Load More Fallback */}
                      <div ref={upNextSentinelRef} className="pt-2 pb-1 flex flex-col items-center gap-2">
                        {upNextLoadingMore ? (
                          <div className="w-full py-3 rounded-2xl bg-white/[0.04] flex items-center justify-center gap-2 text-xs text-white/65">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#fa2d48]" />
                            <span>Loading more Up Next tracks...</span>
                          </div>
                        ) : onLoadMoreUpNext ? (
                          <button
                            type="button"
                            onClick={onLoadMoreUpNext}
                            className="min-h-[40px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-white/80 hover:text-white transition-colors"
                          >
                            Load more recommendations
                          </button>
                        ) : null}
                      </div>
                    </div>
                  )}
                </div>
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
                  className="w-12 h-12 rounded-xl object-cover shrink-0 border border-white/10"
                />
                <div className="min-w-0">
                  <p className="font-display font-bold text-base truncate">Download with Metadata</p>
                  <p className="text-xs text-white/75 truncate">
                    {track.title} · {track.artist}
                  </p>
                  <p className="text-[11px] text-white/50 truncate mt-0.5">
                    Embeds Album Art · {track.artist} ·{' '}
                    {track.album && track.album !== 'YouTube Music'
                      ? track.album
                      : `${track.title} (Single)`}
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

            {isDownloading && (
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-white/90 inline-flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#fa2d48]" />
                    {typeof downloadProgress === 'number' && downloadProgress >= 88
                      ? 'Embedding album art, artist & album tags...'
                      : 'Downloading high-clarity audio...'}
                  </span>
                  <span className="font-mono tabular-nums font-bold text-[#ff6d82]">
                    {downloadProgress ?? 0}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#fa2d48] transition-[width] duration-200"
                    style={{ width: `${Math.max(5, Math.min(100, downloadProgress ?? 8))}%` }}
                  />
                </div>
              </div>
            )}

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
                      nativeHaptic('medium');
                      setDownloadSheetOpen(false);
                      onDownloadWithQuality(tier.id);
                    }}
                    className={`w-full p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition-colors disabled:opacity-50 ${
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
                      <p className="text-xs font-mono tabular-nums font-semibold text-white/90">
                        ~{estimateMb(duration, tier.id)}
                      </p>
                      <p className="text-[11px] text-[#ff5d73] font-medium mt-0.5">
                        {isDownloaded && downloadedQuality === tier.id
                          ? 'Saved · Re-tag'
                          : 'Download'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {isDownloaded && !isDownloading && (
              <button
                type="button"
                onClick={() => {
                  nativeHaptic('light');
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

      {/* More Options Menu Sheet (Audio Quality, Download, Video, Speed, EQ, Sleep Timer, Jam, Voice, Share) */}
      {moreSheetOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-6"
          onClick={() => setMoreSheetOpen(false)}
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
                  className="w-11 h-11 rounded-xl object-cover shrink-0"
                />
                <div className="min-w-0">
                  <p className="font-display font-bold text-base truncate">{track.title}</p>
                  {onOpenArtist ? (
                    <button
                      type="button"
                      onClick={() => handleTapArtist(trackArtists[0])}
                      className="inline-flex items-center gap-0.5 text-xs text-white/75 hover:text-white hover:underline underline-offset-2 truncate max-w-full transition-colors"
                    >
                      <span className="truncate">{track.artist}</span>
                      <ChevronRight className="w-3 h-3 text-white/45 shrink-0" />
                    </button>
                  ) : (
                    <p className="text-xs text-white/65 truncate">{track.artist}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMoreSheetOpen(false)}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center shrink-0"
                aria-label="Close more options"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMoreSheetOpen(false);
                  setQualitySheetOpen(true);
                }}
                className="p-3 rounded-2xl border apu-accent-ring apu-accent-soft flex items-center gap-2.5 text-left transition-colors"
              >
                <AudioLines className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-display font-bold text-white truncate">Audio Quality</p>
                  <p className="text-[11px] opacity-85 truncate">
                    {DOWNLOAD_TIERS.find((t) => t.id === prefs.audioQualityWifi)?.label || 'Lossless'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreSheetOpen(false);
                  setDownloadSheetOpen(true);
                }}
                className={`p-3 rounded-2xl border flex items-center gap-2.5 text-left transition-colors ${
                  isDownloaded
                    ? 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                    : 'border-white/10 bg-white/[0.05] hover:bg-white/[0.1] text-white'
                }`}
              >
                {isDownloading ? (
                  <Loader2 className="w-4 h-4 animate-spin apu-accent-text shrink-0" />
                ) : isDownloaded ? (
                  <Check className="w-4 h-4 shrink-0" />
                ) : (
                  <Download className="w-4 h-4 shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-display font-bold text-white truncate">
                    {isDownloading ? 'Saving...' : isDownloaded ? 'Offline Saved' : 'Download'}
                  </p>
                  <p className="text-[11px] text-white/60 truncate">
                    {isDownloaded
                      ? (downloadedQuality || prefs.downloadQuality).toUpperCase()
                      : 'All qualities'}
                  </p>
                </div>
              </button>

              {isYouTube && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleVideoCanvas();
                    setMoreSheetOpen(false);
                  }}
                  className={`p-3 rounded-2xl border flex items-center gap-2.5 text-left transition-colors ${
                    showVideoCanvas
                      ? 'border-transparent apu-accent-bg text-white'
                      : 'border-white/10 bg-white/[0.05] hover:bg-white/[0.1] text-white'
                  }`}
                >
                  <Film className="w-4 h-4 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-display font-bold truncate">Music Video</p>
                    <p className="text-[11px] text-white/70 truncate">
                      {showVideoCanvas ? 'Active' : 'Switch to video'}
                    </p>
                  </div>
                </button>
              )}

              {onToggleAutoMix && (
                <button
                  type="button"
                  onClick={onToggleAutoMix}
                  className={`p-3 rounded-2xl border flex items-center gap-2.5 text-left transition-colors ${
                    prefs.automixBeta
                      ? 'apu-accent-ring apu-accent-soft'
                      : 'border-white/10 bg-white/[0.05] hover:bg-white/[0.1] text-white'
                  }`}
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-display font-bold text-white truncate">AutoMix</p>
                    <p className="text-[11px] text-white/65 truncate">
                      {prefs.automixBeta ? 'On · Smooth blend' : 'Off'}
                    </p>
                  </div>
                </button>
              )}

              <button
                type="button"
                onClick={onCycleSpeed}
                className="p-3 rounded-2xl border border-white/10 bg-white/[0.05] hover:bg-white/[0.1] flex items-center gap-2.5 text-left transition-colors"
              >
                <Gauge className="w-4 h-4 shrink-0 text-white/80" />
                <div className="min-w-0">
                  <p className="text-xs font-display font-bold truncate">Speed</p>
                  <p className="text-[11px] font-mono text-white/65 truncate">{playbackSpeed}×</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreSheetOpen(false);
                  onClose();
                  onOpenEq();
                }}
                className="p-3 rounded-2xl border border-white/10 bg-white/[0.05] hover:bg-white/[0.1] flex items-center gap-2.5 text-left transition-colors"
              >
                <Sliders className="w-4 h-4 shrink-0 text-white/80" />
                <div className="min-w-0">
                  <p className="text-xs font-display font-bold truncate">Equalizer</p>
                  <p className="text-[11px] text-white/60 truncate">15-band EQ</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreSheetOpen(false);
                  onOpenSleepTimer();
                }}
                className={`p-3 rounded-2xl border flex items-center gap-2.5 text-left transition-colors ${
                  sleepRemainingSec !== null
                    ? 'apu-accent-ring apu-accent-soft'
                    : 'border-white/10 bg-white/[0.05] hover:bg-white/[0.1] text-white'
                }`}
              >
                <Moon className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-display font-bold text-white truncate">Sleep Timer</p>
                  <p className="text-[11px] text-white/65 truncate">
                    {sleepRemainingSec !== null
                      ? `${Math.ceil(sleepRemainingSec / 60)} min left`
                      : 'Off'}
                  </p>
                </div>
              </button>

              {onOpenAmbientMixer && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    onOpenAmbientMixer();
                  }}
                  className={`p-3 rounded-2xl border flex items-center gap-2.5 text-left transition-colors ${
                    ambientActiveCount > 0
                      ? 'apu-accent-ring apu-accent-soft'
                      : 'border-white/10 bg-white/[0.05] hover:bg-white/[0.1] text-white'
                  }`}
                >
                  <CloudRain className="w-4 h-4 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-display font-bold text-white truncate">Ambience</p>
                    <p className="text-[11px] text-white/65 truncate">
                      {ambientActiveCount > 0 ? `${ambientActiveCount} layers active` : 'Rain · Vinyl · Fire'}
                    </p>
                  </div>
                </button>
              )}

              {prefs.showListenTogetherButton && onOpenJam && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    onClose();
                    onOpenJam();
                  }}
                  className="p-3 rounded-2xl border border-white/10 bg-white/[0.05] hover:bg-white/[0.1] flex items-center gap-2.5 text-left transition-colors"
                >
                  <Radio className="w-4 h-4 shrink-0 text-white/80" />
                  <div className="min-w-0">
                    <p className="text-xs font-display font-bold truncate">Listen Together</p>
                    <p className="text-[11px] text-white/60 truncate">Start a Jam</p>
                  </div>
                </button>
              )}

              {onStartRadio && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    onStartRadio();
                  }}
                  className="p-3 rounded-2xl border border-white/10 bg-white/[0.05] hover:bg-white/[0.1] flex items-center gap-2.5 text-left transition-colors"
                >
                  <Radio className="w-4 h-4 shrink-0 apu-accent-text" />
                  <div className="min-w-0">
                    <p className="text-xs font-display font-bold truncate">Start Song Radio</p>
                    <p className="text-[11px] text-white/60 truncate">25+ similar songs</p>
                  </div>
                </button>
              )}

              {onSmartReplaceTrack && track.source === 'youtube' && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    onSmartReplaceTrack(track);
                  }}
                  className="p-3 rounded-2xl border border-white/10 bg-white/[0.05] hover:bg-white/[0.1] flex items-center gap-2.5 text-left transition-colors"
                >
                  <RefreshCw className="w-4 h-4 shrink-0 apu-accent-text" />
                  <div className="min-w-0">
                    <p className="text-xs font-display font-bold truncate">Smart Replace</p>
                    <p className="text-[11px] text-white/60 truncate">Switch official stream</p>
                  </div>
                </button>
              )}

              {onOpenPitchLab && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    onOpenPitchLab();
                  }}
                  className="p-3 rounded-2xl border border-white/10 bg-white/[0.05] hover:bg-white/[0.1] flex items-center gap-2.5 text-left transition-colors"
                >
                  <Wand2 className="w-4 h-4 shrink-0 text-white/80" />
                  <div className="min-w-0">
                    <p className="text-xs font-display font-bold truncate">Pitch &amp; 8D Lab</p>
                    <p className="text-[11px] text-white/60 truncate">Slowed · 8D · Hall</p>
                  </div>
                </button>
              )}

              {onChangeSpatialMode && (
                <button
                  type="button"
                  onClick={() => {
                    const order: SpatialAudioMode[] = ['off', '8d', 'concert', 'arena'];
                    const next = order[(order.indexOf(spatialMode) + 1) % order.length];
                    onChangeSpatialMode(next);
                  }}
                  className={`p-3 rounded-2xl border flex items-center gap-2.5 text-left transition-colors ${
                    spatialMode !== 'off'
                      ? 'apu-accent-ring apu-accent-soft'
                      : 'border-white/10 bg-white/[0.05] hover:bg-white/[0.1] text-white'
                  }`}
                >
                  <Orbit className="w-4 h-4 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-display font-bold text-white truncate">Spatial 8D / Hall</p>
                    <p className="text-[11px] text-white/65 truncate">
                      {spatialMode === 'off'
                        ? 'Studio Stereo'
                        : spatialMode === '8d'
                        ? '8D Spatial Orbit'
                        : spatialMode === 'concert'
                        ? 'Concert Hall'
                        : 'Live Arena'}
                    </p>
                  </div>
                </button>
              )}

              {onOpenRecognizer && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    onOpenRecognizer();
                  }}
                  className="p-3 rounded-2xl border border-white/10 bg-white/[0.05] hover:bg-white/[0.1] flex items-center gap-2.5 text-left transition-colors"
                >
                  <AudioLines className="w-4 h-4 shrink-0 text-[#fa2d48]" />
                  <div className="min-w-0">
                    <p className="text-xs font-display font-bold truncate">Hum / Song ID</p>
                    <p className="text-[11px] text-white/60 truncate">Identify playing song</p>
                  </div>
                </button>
              )}

              {onOpenMusicAlarm && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    onOpenMusicAlarm();
                  }}
                  className="p-3 rounded-2xl border border-white/10 bg-white/[0.05] hover:bg-white/[0.1] flex items-center gap-2.5 text-left transition-colors"
                >
                  <AlarmClock className="w-4 h-4 shrink-0 text-white/80" />
                  <div className="min-w-0">
                    <p className="text-xs font-display font-bold truncate">Music Alarm</p>
                    <p className="text-[11px] text-white/60 truncate">Wake-up song fade</p>
                  </div>
                </button>
              )}

              {onOpenCarMode && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    onOpenCarMode();
                  }}
                  className="p-3 rounded-2xl border border-white/10 bg-white/[0.05] hover:bg-white/[0.1] flex items-center gap-2.5 text-left transition-colors"
                >
                  <Car className="w-4 h-4 shrink-0 text-white/80" />
                  <div className="min-w-0">
                    <p className="text-xs font-display font-bold truncate">Car Mode</p>
                    <p className="text-[11px] text-white/60 truncate">Large drive controls</p>
                  </div>
                </button>
              )}

              {onOpenRingtoneMaker && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    onClose();
                    onOpenRingtoneMaker();
                  }}
                  className="p-3 rounded-2xl border border-white/10 bg-white/[0.05] hover:bg-white/[0.1] flex items-center gap-2.5 text-left transition-colors"
                >
                  <Scissors className="w-4 h-4 shrink-0 text-white/80" />
                  <div className="min-w-0">
                    <p className="text-xs font-display font-bold truncate">Ringtone Maker</p>
                    <p className="text-[11px] text-white/60 truncate">Cut &amp; set ringtone</p>
                  </div>
                </button>
              )}

              {onOpenLyricsCard && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    onOpenLyricsCard();
                  }}
                  className="p-3 rounded-2xl border border-white/10 bg-white/[0.05] hover:bg-white/[0.1] flex items-center gap-2.5 text-left transition-colors"
                >
                  <ImageIcon className="w-4 h-4 shrink-0 text-white/80" />
                  <div className="min-w-0">
                    <p className="text-xs font-display font-bold truncate">Lyrics Card</p>
                    <p className="text-[11px] text-white/60 truncate">Shareable PNG card</p>
                  </div>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMoreSheetOpen(false);
                  onOpenVoice();
                }}
                className="p-3 rounded-2xl border border-white/10 bg-white/[0.05] hover:bg-white/[0.1] flex items-center gap-2.5 text-left transition-colors"
              >
                <Mic className="w-4 h-4 shrink-0 text-white/80" />
                <div className="min-w-0">
                  <p className="text-xs font-display font-bold truncate">Voice Control</p>
                  <p className="text-[11px] text-white/60 truncate">Hands-free</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreSheetOpen(false);
                  onOpenShare();
                }}
                className="p-3 rounded-2xl border border-white/10 bg-white/[0.05] hover:bg-white/[0.1] flex items-center gap-2.5 text-left transition-colors col-span-2"
              >
                <Share2 className="w-4 h-4 shrink-0 text-white/80" />
                <div className="min-w-0">
                  <p className="text-xs font-display font-bold truncate">Share Track</p>
                  <p className="text-[11px] text-white/60 truncate">Copy link or share card</p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
