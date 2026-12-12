import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  ArrowDownToLine,
  ArrowLeft,
  AudioLines,
  Bell,
  Car,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  CloudOff,
  CloudRain,
  Compass,
  Disc3,
  Download,
  Flame,
  Heart,
  LayoutGrid,
  Library,
  ListMusic,
  ListPlus,
  Loader2,
  MessageSquareQuote,
  Mic,
  Moon,
  Pause,
  Pin,
  PinOff,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Scissors,
  Search,
  Settings,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sun,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  WifiOff,
  Wrench,
  Sparkles,
  Maximize2,
  Trash2,
  UserRound,
  X,
  Youtube,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { audioEngine } from './audio/audioEngine';
import { youtubeEngine } from './audio/youtubeEngine';
import { synthesizeTrackWav } from './audio/trackSynthesizer';
import { EQ_PRESETS, INITIAL_TRACKS } from './data/catalog';
import { auth, getStoredGoogleYouTubeToken, signInWithGoogle, signOutAccount } from './firebase';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePWAInstall } from './hooks/usePWAInstall';
import {
  clearOfflineSyncItem,
  deleteImportedTrack,
  enqueueOfflineSync,
  getImportedTracks,
  getOfflineAudioBlob,
  getOfflineSyncQueue,
  listOfflineTrackMeta,
  removeOfflineAudioBlob,
  saveImportedTrack,
  saveOfflineAudioBlob,
} from './services/offlineVault';
import {
  createJamRoom,
  deleteUserPlaylistFromCloud,
  endJamRoom,
  getOrCreateDeviceInfo,
  loadUserPlaylistsFromCloud,
  loadUserSyncProfile,
  pushDeviceSession,
  saveUserPlaylistToCloud,
  saveUserSyncProfile,
  sendJamMessage,
  subscribeJamMessages,
  subscribeJamRoom,
  subscribeUserDevices,
  updateJamPlayback,
} from './services/cloudSync';
import {
  buildPersonalizationProfile,
  fetchGoogleYouTubePersonalData,
  loadStoredPersonalization,
  saveStoredPersonalization,
  type UserPersonalizationProfile,
} from './services/googlePersonalization';
import {
  BUNDLED_APP_VERSION,
  GITHUB_RELEASES_URL,
  buildAppShareMessage,
  fetchLatestGitHubRelease,
  getDismissedUpdateTag,
  isNewerRelease,
  setDismissedUpdateTag as saveDismissedUpdateTag,
  shareAppDownloadLink,
  triggerDirectApkDownload,
  type AppReleaseInfo,
} from './services/appUpdater';
import {
  detectConnectedAudioOutputs,
  matchHeadphoneProfileByLabel,
  type HeadphoneEqProfile,
} from './services/headphoneEqProfiles';
import {
  formatAlarmTime12h,
  getCurrentHHMM,
  getCurrentMinuteKey,
  loadMusicAlarms,
  saveMusicAlarms,
  type MusicAlarmItem,
} from './services/musicAlarm';
import type {
  ActiveTab,
  AdaptiveEnvMode,
  AudioQualityTier,
  BitChordPreferences,
  DeviceSession,
  FavoriteArtist,
  JamMessage,
  JamRoom,
  LyricLine,
  LyricStyle,
  ScrobbleEntry,
  SpatialAudioMode,
  ThemeMode,
  Track,
  TrackTagOverride,
  UpNextChip,
  UserPlaylist,
  UserSyncSettings,
} from './types/music';
import { AmbientMixerModal } from './components/AmbientMixerModal';
import { BitChordExploreView } from './components/BitChordExploreView';
import { BitChordHomeView } from './components/BitChordHomeView';
import { BitChordHistoryView, BitChordReplayView } from './components/BitChordReplayView';
import {
  BitChordSearchView,
  type BitChordSearchFilter,
  type StructuredSearchData,
} from './components/BitChordSearchView';
import { BitChordSettingsView } from './components/BitChordSettingsView';
import { EqualizerPanel } from './components/EqualizerPanel';
import { ErrorBoundary } from './components/ErrorBoundary';
import { JamRoomView } from './components/JamRoomView';
import { MoodGeneratorView } from './components/MoodGeneratorView';
import {
  NowPlayingView,
  type AutoMixLiveStatus,
  type NowPlayingPanelMode,
} from './components/NowPlayingView';
import { ShareModal } from './components/ShareModal';
import { SleepTimerModal } from './components/SleepTimerModal';
import { SmoothVolumeSlider } from './components/SmoothVolumeSlider';
import { SyncAndDevicesView } from './components/SyncAndDevicesView';
import { VoiceControlModal, type VoiceActionResult } from './components/VoiceControlModal';
import { YouTubeStreamView, ytItemToTrack, type YouTubeResultItem } from './components/YouTubeStreamView';
import {
  AMBIENT_CHANNELS,
  ambientSoundEngine,
  loadAmbientMixState,
  saveAmbientMixState,
  type AmbientMixState,
} from './utils/ambientSoundEngine';
import {
  embedM4aMetadata,
  embedWavMetadata,
  fetchSquareCoverJpeg,
  normalizeDownloadAlbum,
  sanitizeDownloadFilename,
  triggerBrowserFileDownload,
} from './utils/audioMetadataTagger';
import { buildSmartAutoPlaylists } from './utils/smartPlaylists';
import { apiUrl } from './utils/apiBase';
import {
  applyAppThemeToRoot,
  DEFAULT_ALBUM_PALETTE,
  extractAlbumPalette,
  type AlbumPalette,
} from './utils/albumTheme';
import {
  hasNativeAndroidEngine,
  nativeDeleteDownload,
  nativeDownloadAndInstallUpdate,
  nativeDownloadTrack,
  nativeFetchPersonalLibrary,
  nativeGetAppVersion,
  nativeGetPlaybackState,
  nativeGetUpdateState,
  nativeHaptic,
  nativeInstallCachedUpdate,
  nativeListDownloads,
  nativePause,
  nativePlayTrack,
  nativeRestoreGoogleAccount,
  nativeResume,
  nativeScanLocalMusic,
  nativeSeekTo,
  nativeSetBluetoothAutoPlay,
  nativeSetEqualizer,
  nativeSetPlaybackSpeed,
  nativeSetSkipSilence,
  nativeSetVolume,
  nativeShareInstalledApk,
  nativeSignInGoogle,
  nativeSignOutGoogle,
  nativeStop,
  nativeSyncQueue,
  subscribeNativeEvents,
  type NativeGoogleAccount,
} from './utils/nativeBridge';
import type { AppUpdatePhase } from './components/AppUpdatesView';
import {
  clearPlaybackSession,
  loadPlaybackSession,
  savePlaybackSession,
  type SavedPlaybackSession,
} from './utils/playbackSession';

const AppUpdatesView = lazy(() =>
  import('./components/AppUpdatesView').then((m) => ({ default: m.AppUpdatesView }))
);

const CarModeView = lazy(() =>
  import('./components/CarModeView').then((m) => ({ default: m.CarModeView }))
);
const LyricsCardModal = lazy(() =>
  import('./components/LyricsCardModal').then((m) => ({ default: m.LyricsCardModal }))
);
const PitchSpeedLabModal = lazy(() =>
  import('./components/PitchSpeedLabModal').then((m) => ({ default: m.PitchSpeedLabModal }))
);
const PlaylistImportExportModal = lazy(() =>
  import('./components/PlaylistImportExportModal').then((m) => ({
    default: m.PlaylistImportExportModal,
  }))
);
const LibraryToolsModal = lazy(() =>
  import('./components/LibraryToolsModal').then((m) => ({ default: m.LibraryToolsModal }))
);
const RingtoneMakerView = lazy(() =>
  import('./components/RingtoneMakerView').then((m) => ({ default: m.RingtoneMakerView }))
);
const VibeReelsView = lazy(() =>
  import('./components/VibeReelsView').then((m) => ({ default: m.VibeReelsView }))
);
const SongRecognizerModal = lazy(() =>
  import('./components/SongRecognizerModal').then((m) => ({ default: m.SongRecognizerModal }))
);
const MusicAlarmModal = lazy(() =>
  import('./components/MusicAlarmModal').then((m) => ({ default: m.MusicAlarmModal }))
);

const LOCAL_SETTINGS_KEY = 'apu_music_settings_v1';
const LOCAL_THEME_KEY = 'apu_music_theme_v1';
const LOCAL_PLAYLISTS_KEY = 'apu_music_playlists_v1';
const LOCAL_YT_TRACKS_KEY = 'apu_music_yt_tracks_v1';
const LOCAL_HISTORY_KEY = 'apu_music_history_v1';
const LOCAL_BITCHORD_PREFS_KEY = 'apu_music_bitchord_v1';
const LOCAL_LB_TOKEN_KEY = 'apu_music_lb_token_v1';
const LOCAL_TAG_OVERRIDES_KEY = 'apu_music_tag_overrides_v1';
const SPEED_CYCLE = [0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 0.5];

function loadLocalTagOverrides(): Record<string, TrackTagOverride> {
  try {
    const raw = localStorage.getItem(LOCAL_TAG_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, TrackTagOverride>) : {};
  } catch {
    return {};
  }
}

const PLAYER_QUALITY_OPTIONS: Array<{
  id: AudioQualityTier;
  label: string;
  shortLabel: string;
  spec: string;
}> = [
  { id: 'lossless', label: 'Lossless', shortLabel: 'Lossless', spec: '24-bit FLAC / Master Opus' },
  { id: 'high', label: 'High', shortLabel: 'High', spec: '256 kbps AAC / Opus' },
  { id: 'medium', label: 'Medium', shortLabel: 'Med', spec: '160 kbps Opus' },
  { id: 'low', label: 'Low', shortLabel: 'Low', spec: '96 kbps Data Saver' },
];

function extractMainYtVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed);
    const v = u.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    if (u.hostname.includes('youtu.be')) {
      const seg = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (/^[a-zA-Z0-9_-]{11}$/.test(seg)) return seg;
    }
    const embedMatch = u.pathname.match(/\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{11})/);
    if (embedMatch) return embedMatch[1];
  } catch {
    // Plain search query
  }
  return null;
}

const DEFAULT_SETTINGS: UserSyncSettings = {
  theme: 'dark',
  offlineMode: false,
  eqPreset: 'Flat Reference',
  eqGains: new Array(15).fill(0),
  adaptiveEnv: 'off',
  crossfadeSec: 6,
  replayGain: true,
  lyricStyle: 'glow',
  downloadedTrackIds: [],
  likedTrackIds: ['trk-glass-rain', 'trk-fjord-mist'],
  favoriteArtists: [],
};

function fmtTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

function resolveInitialTheme(fallback?: ThemeMode): ThemeMode {
  try {
    const stored = localStorage.getItem(LOCAL_THEME_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
    if (fallback === 'light' || fallback === 'dark') return fallback;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches) {
      return 'light';
    }
  } catch {
    // ignore storage access errors
  }
  return 'dark';
}

function loadLocalSettings(): UserSyncSettings {
  try {
    const raw = localStorage.getItem(LOCAL_SETTINGS_KEY);
    if (!raw) {
      return {
        ...DEFAULT_SETTINGS,
        theme: resolveInitialTheme(),
      };
    }
    const parsed = JSON.parse(raw);
    const parsedTheme: ThemeMode | undefined =
      parsed?.theme === 'light' || parsed?.theme === 'dark' ? parsed.theme : undefined;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      theme: resolveInitialTheme(parsedTheme),
      eqGains:
        Array.isArray(parsed.eqGains) && parsed.eqGains.length === 15
          ? parsed.eqGains
          : DEFAULT_SETTINGS.eqGains,
      favoriteArtists: Array.isArray(parsed.favoriteArtists) ? parsed.favoriteArtists : [],
    };
  } catch {
    return {
      ...DEFAULT_SETTINGS,
      theme: resolveInitialTheme(),
    };
  }
}

function loadLocalPlaylists(): UserPlaylist[] {
  try {
    const raw = localStorage.getItem(LOCAL_PLAYLISTS_KEY);
    return raw ? (JSON.parse(raw) as UserPlaylist[]) : [];
  } catch {
    return [];
  }
}

function loadLocalYouTubeTracks(): Track[] {
  try {
    const raw = localStorage.getItem(LOCAL_YT_TRACKS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as Track[]) : [];
  } catch {
    return [];
  }
}

function loadLocalHistory(): ScrobbleEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as ScrobbleEntry[]) : [];
  } catch {
    return [];
  }
}

const DEFAULT_BITCHORD_PREFS: BitChordPreferences = {
  // Audio Quality
  audioQualityWifi: 'lossless',
  audioQualityCellular: 'high',
  downloadQuality: 'lossless',
  dolbyAtmos: false,
  directSourceStream: true,
  bitPerfectMode: 'off',

  // Downloads
  wifiOnlyDownloads: true,
  downloadLikedSongs: false,
  syncDownloadedPlaylists: true,
  exportCompatibleDownloads: true,

  // Playback
  playbackSpeed: 1.0,
  skipSilence: false,
  automixBeta: true,
  automixArtTransition: true,
  automixPerformanceMode: false,
  spatialAudio: false,
  autoplay: true,
  sleepTimerFadeOut: true,
  smartReplaceEnabled: true,

  // Account & Scrobbling
  autoScrobbleEnabled: true,
  scrobblePrimaryArtistOnly: false,
  lastFmScrobble: false,
  lastFmUsername: '',

  // Content Preferences
  preferMusicOnly: true,
  chartCountry: 'IN',
  hideTopPicks: false,
  hideHomeMoods: false,
  hideRecents: false,
  hideHomeVideos: false,
  squareVideoThumbnails: false,

  // Appearance & Player
  surfaceTheme: 'dark',
  accentMode: 'dynamic',
  customAccentHex: '#38bdf8',
  floatingGlassPlayer: true,
  playerTheme: 'default',
  fontStyle: 'default',
  animatedCoverArt: true,
  animatedCoverCellular: false,
  fullScreenCoverArt: false,
  liquidGlass: true,
  progressiveBlur: true,
  reduceAnimation: false,
  reduceDynamicBlur: false,
  disableBlendEffects: false,
  showTotalDuration: false,
  syncedLyricsEnabled: true,
  hideLyricsPreview: false,
  lyricsBlur: true,
  lyricsTranslationLang: 'Off',

  // Performance
  highPerformanceMode: false,
  refreshRate: 'auto',

  // Local Music
  useAllAudioFolders: true,
  filterNonMusicAudio: true,

  // Storage & Data
  songCacheLimit: '2gb',
  replayGenres: true,

  // Misc & Language
  playNextOnSwipe: true,
  dontRepeatSongs: false,
  stopMusicOnClose: false,
  hideVolumeBar: false,
  showListenTogetherButton: true,
  showQueueHistory: true,
  showNerdStats: false,
  appLanguage: 'English',

  // Studio & Smart Additions
  audioVisualizerEnabled: false,
  bluetoothAutoPlay: true,
  smartOfflineCache: true,
  reverbMix: 0,
};

function normalizeQualityTier(raw: unknown, fallback: AudioQualityTier): AudioQualityTier {
  if (raw === 'lossless' || raw === 'high' || raw === 'medium' || raw === 'low') return raw;
  if (raw === 'normal') return 'medium';
  return fallback;
}

function loadBitChordPrefs(): BitChordPreferences {
  try {
    const raw = localStorage.getItem(LOCAL_BITCHORD_PREFS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      ...DEFAULT_BITCHORD_PREFS,
      ...parsed,
      audioQualityWifi: normalizeQualityTier(parsed.audioQualityWifi, DEFAULT_BITCHORD_PREFS.audioQualityWifi),
      audioQualityCellular: normalizeQualityTier(
        parsed.audioQualityCellular,
        DEFAULT_BITCHORD_PREFS.audioQualityCellular
      ),
      downloadQuality: normalizeQualityTier(parsed.downloadQuality, DEFAULT_BITCHORD_PREFS.downloadQuality),
      playbackSpeed:
        typeof parsed.playbackSpeed === 'number' && parsed.playbackSpeed >= 0.5 && parsed.playbackSpeed <= 2
          ? parsed.playbackSpeed
          : 1.0,
    };
  } catch {
    return DEFAULT_BITCHORD_PREFS;
  }
}

function ApuMusicWorkspace() {
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const deviceInfo = useMemo(() => getOrCreateDeviceInfo(), []);
  const initialBitChordPrefs = useMemo(() => loadBitChordPrefs(), []);

  // Auth & Cloud Sync state
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [nativeAccount, setNativeAccount] = useState<NativeGoogleAccount | null>(null);
  const user: User | null = useMemo(() => {
    if (firebaseUser) return firebaseUser;
    if (nativeAccount) {
      return {
        uid: nativeAccount.uid,
        displayName: nativeAccount.displayName,
        email: nativeAccount.email,
        photoURL: nativeAccount.photoURL || null,
      } as unknown as User;
    }
    return null;
  }, [firebaseUser, nativeAccount]);
  const [authReady, setAuthReady] = useState(false);
  const [devices, setDevices] = useState<DeviceSession[]>([]);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  // Restore last playback session checkpoint once on startup (strictly paused until user taps Resume)
  const [initialSavedSession] = useState<SavedPlaybackSession | null>(() => loadPlaybackSession());
  const [resumeCheckpoint, setResumeCheckpoint] = useState<SavedPlaybackSession | null>(() =>
    initialSavedSession && (initialSavedSession.positionSec >= 5 || initialSavedSession.track.source === 'youtube')
      ? initialSavedSession
      : null
  );

  // Settings & Library state
  const [settings, setSettings] = useState<UserSyncSettings>(loadLocalSettings);
  const [importedTracks, setImportedTracks] = useState<Track[]>([]);
  const [deviceLocalTracks, setDeviceLocalTracks] = useState<Track[]>([]);
  const [youtubeTracks, setYoutubeTracks] = useState<Track[]>(() => {
    const base = loadLocalYouTubeTracks();
    if (!initialSavedSession) return base;
    const seen = new Set(base.map((t) => t.id));
    const extras: Track[] = [];
    for (const t of [initialSavedSession.track, ...initialSavedSession.queueTracks]) {
      if (t && t.id && t.source === 'youtube' && !seen.has(t.id)) {
        seen.add(t.id);
        extras.push(t);
      }
    }
    return extras.length > 0 ? [...extras, ...base] : base;
  });
  const [nativeDownloadedIds, setNativeDownloadedIds] = useState<Set<string>>(new Set());
  const [lyricsByTrackId, setLyricsByTrackId] = useState<
    Record<string, { lyrics: LyricLine[]; source: string }>
  >({});
  const [isLoadingLyrics, setIsLoadingLyrics] = useState(false);
  const [playlists, setPlaylists] = useState<UserPlaylist[]>(loadLocalPlaylists);
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(new Set());
  const [downloadQualityByTrackId, setDownloadQualityByTrackId] = useState<
    Record<string, AudioQualityTier>
  >({});
  const [downloadingIds, setDownloadingIds] = useState<Set<string>>(new Set());
  const [downloadProgressById, setDownloadProgressById] = useState<Record<string, number>>({});
  const [offlineStorageBytes, setOfflineStorageBytes] = useState(0);
  const [isBatchDownloading, setIsBatchDownloading] = useState(false);

  // Ambient Soundscape Mixer & Smart Auto-Playlist state
  const [ambientMixState, setAmbientMixState] = useState<AmbientMixState>(loadAmbientMixState);
  const [ambientModalOpen, setAmbientModalOpen] = useState(false);
  const [expandedSmartPlaylistId, setExpandedSmartPlaylistId] = useState<string | null>(null);

  // BitChord Audiophile, Scrobbling, Preferences & Video Canvas state (stored locally)
  const [bitChordPrefs, setBitChordPrefs] = useState<BitChordPreferences>(initialBitChordPrefs);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(initialBitChordPrefs.playbackSpeed);
  const [skipSilence, setSkipSilence] = useState<boolean>(initialBitChordPrefs.skipSilence);
  const [automixBeta, setAutomixBeta] = useState<boolean>(initialBitChordPrefs.automixBeta);
  const [showVideoCanvas, setShowVideoCanvas] = useState<boolean>(false);
  const [ytStageRect, setYtStageRect] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);
  const [scrobbleHistory, setScrobbleHistory] = useState<ScrobbleEntry[]>(loadLocalHistory);
  const [listenBrainzToken, setListenBrainzToken] = useState<string>(() => {
    try {
      return localStorage.getItem(LOCAL_LB_TOKEN_KEY) || '';
    } catch {
      return '';
    }
  });
  const [autoScrobbleEnabled, setAutoScrobbleEnabled] = useState<boolean>(
    initialBitChordPrefs.autoScrobbleEnabled
  );

  // Navigation & UI state
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchSourceFilter, setSearchSourceFilter] = useState<BitChordSearchFilter>('all');
  const [mainSearchData, setMainSearchData] = useState<StructuredSearchData>({
    topResult: null,
    songs: [],
    videos: [],
    artists: [],
    albums: [],
  });
  const [mainYtLoading, setMainYtLoading] = useState(false);
  const [mainYtError, setMainYtError] = useState<string | null>(null);
  const [youtubeQuerySeed, setYoutubeQuerySeed] = useState('');
  const [libraryFilter, setLibraryFilter] = useState<'all' | 'offline' | 'liked' | 'artists' | 'playlists'>('all');
  const [moodPromptSeed, setMoodPromptSeed] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  // Modals & Fullscreen Now Playing
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [nowPlayingInitialPanel, setNowPlayingInitialPanel] = useState<NowPlayingPanelMode>('player');
  const [playerQualityMenuOpen, setPlayerQualityMenuOpen] = useState(false);
  const [albumPalette, setAlbumPalette] = useState<AlbumPalette>(DEFAULT_ALBUM_PALETTE);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [sleepModalOpen, setSleepModalOpen] = useState(false);
  const [shareTarget, setShareTarget] = useState<{
    type: 'track' | 'playlist' | 'jam';
    track?: Track;
    playlist?: UserPlaylist;
    jamCode?: string;
    jamTitle?: string;
  } | null>(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [carModeOpen, setCarModeOpen] = useState(false);
  const [lyricsCardOpen, setLyricsCardOpen] = useState(false);
  const [pitchLabOpen, setPitchLabOpen] = useState(false);
  const [importExportOpen, setImportExportOpen] = useState(false);
  const [libraryToolsOpen, setLibraryToolsOpen] = useState(false);
  const [tagOverrides, setTagOverrides] = useState<Record<string, TrackTagOverride>>(
    loadLocalTagOverrides
  );
  const autoCachedTrackIdsRef = useRef<Set<string>>(new Set());
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const headerSearchInputRef = useRef<HTMLInputElement | null>(null);
  const homeBackHandlerRef = useRef<(() => boolean) | null>(null);
  const playerBackHandlerRef = useRef<(() => boolean) | null>(null);
  const tabHistoryRef = useRef<ActiveTab[]>([]);
  const prevActiveTabRef = useRef<ActiveTab>('home');
  const isSteppingBackTabRef = useRef<boolean>(false);
  const lastHomeBackAtRef = useRef<number>(0);

  // Track non-Home tab history so Back steps cleanly back through visited tabs before landing on Home
  useEffect(() => {
    const prev = prevActiveTabRef.current;
    if (prev !== activeTab) {
      if (isSteppingBackTabRef.current) {
        isSteppingBackTabRef.current = false;
      } else if (activeTab === 'home') {
        tabHistoryRef.current = [];
      } else {
        const nextHistory = [...tabHistoryRef.current.filter((t) => t !== prev), prev].slice(-20);
        tabHistoryRef.current = nextHistory;
      }
      prevActiveTabRef.current = activeTab;
    }
  }, [activeTab]);

  useEffect(() => {
    if (!mobileSidebarOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileSidebarOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileSidebarOpen]);

  // YouTube Music Unlimited Up Next Radio engine & Google account personalization profile
  const [ytSuggestions, setYtSuggestions] = useState<Track[]>([]);
  const [ytSuggestionsLoading, setYtSuggestionsLoading] = useState(false);
  const [upNextChips, setUpNextChips] = useState<UpNextChip[]>([
    { id: 'chip-all', label: 'All', mode: 'all' },
    { id: 'chip-familiar', label: 'Familiar', mode: 'familiar' },
    { id: 'chip-discover', label: 'Discover', mode: 'discover' },
    { id: 'chip-popular', label: 'Popular', mode: 'popular' },
  ]);
  const [activeUpNextChipId, setActiveUpNextChipId] = useState<string>('chip-all');
  const [upNextLoadingMore, setUpNextLoadingMore] = useState(false);
  const [upNextChipSwitching, setUpNextChipSwitching] = useState(false);
  const [autoplayStartIndex, setAutoplayStartIndex] = useState<number | null>(() =>
    initialSavedSession ? initialSavedSession.autoplayStartIndex : 1
  );
  const [queueSourceLabel, setQueueSourceLabel] = useState<string>(
    () => initialSavedSession?.queueSourceLabel || 'YouTube Music Radio'
  );
  const [upNextSeedTitle, setUpNextSeedTitle] = useState<string>('');
  const upNextContinuationRef = useRef<string | null>(null);
  const upNextPlaylistIdRef = useRef<string | null>(null);
  const upNextSeenIdsRef = useRef<Set<string>>(new Set());
  const upNextRequestGenRef = useRef<number>(0);
  const upNextFetchingMoreRef = useRef<boolean>(false);
  const upNextSeedTrackRef = useRef<Track | null>(null);
  const upNextAbortRef = useRef<AbortController | null>(null);
  const queueIdsRef = useRef<string[]>([]);
  const autoplayStartIndexRef = useRef<number | null>(1);
  const [personalization, setPersonalization] = useState<UserPersonalizationProfile | null>(null);
  const [isSyncingGoogle, setIsSyncingGoogle] = useState(false);
  const lastAutoSyncedUidRef = useRef<string | null>(null);

  // Automatic GitHub App Update Checker & APK Direct Installer / Sharer state
  const [installedVersion, setInstalledVersion] = useState<string>(BUNDLED_APP_VERSION);
  const [latestRelease, setLatestRelease] = useState<AppReleaseInfo | null>(null);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [updateCheckError, setUpdateCheckError] = useState<string | null>(null);
  const [lastUpdateCheckedAt, setLastUpdateCheckedAt] = useState<number | null>(null);
  const [dismissedUpdateTag, setDismissedUpdateTagState] = useState<string>(getDismissedUpdateTag);
  const [updateDownloadProgress, setUpdateDownloadProgress] = useState<number | null>(null);
  const [isUpdatingApp, setIsUpdatingApp] = useState(false);
  const [updatePhase, setUpdatePhase] = useState<AppUpdatePhase>('idle');
  const [updateStatusMessage, setUpdateStatusMessage] = useState<string | null>(null);
  const [cachedUpdateVersion, setCachedUpdateVersion] = useState<string | null>(null);
  const latestReleaseRef = useRef<AppReleaseInfo | null>(null);
  const updateInFlightRef = useRef(false);
  const updateInstallSettleTimerRef = useRef<number | null>(null);

  useEffect(() => {
    latestReleaseRef.current = latestRelease;
  }, [latestRelease]);

  const hasAppUpdate = useMemo(
    () => Boolean(latestRelease && isNewerRelease(latestRelease.version, installedVersion)),
    [latestRelease, installedVersion]
  );

  const isCachedUpdateReady = Boolean(
    latestRelease?.version && cachedUpdateVersion === latestRelease.version
  );

  // New Studio Feature State: Song Recognizer, Music Alarm Clock, Headphone Auto-EQ, Expanded Playlist
  const [recognizerOpen, setRecognizerOpen] = useState(false);
  const [musicAlarmOpen, setMusicAlarmOpen] = useState(false);
  const [musicAlarms, setMusicAlarms] = useState<MusicAlarmItem[]>(loadMusicAlarms);
  const [ringingAlarm, setRingingAlarm] = useState<MusicAlarmItem | null>(null);
  const alarmFadeRafRef = useRef<number | null>(null);
  const [detectedAudioDevice, setDetectedAudioDevice] = useState<string | null>(null);
  const lastAutoHeadphoneLabelRef = useRef<string>('');
  const [expandedPlaylistId, setExpandedPlaylistId] = useState<string | null>(null);
  const [pendingArtistRequest, setPendingArtistRequest] = useState<{
    name: string;
    requestId: number;
  } | null>(null);
  const hydratedYtIdsRef = useRef<Set<string>>(new Set());

  const handleOpenArtistPage = useCallback((artistName: string) => {
    const clean = artistName.trim();
    if (!clean) return;
    setNowPlayingOpen(false);
    setSearchQuery(clean);
    setSearchSourceFilter('all');
    setActiveTab('search');
    setPendingArtistRequest({ name: clean, requestId: Date.now() });
  }, []);

  // Playback state
  const allTracks = useMemo(() => {
    const seen = new Set<string>();
    const merged: Track[] = [];
    for (const t of [...INITIAL_TRACKS, ...importedTracks, ...deviceLocalTracks, ...youtubeTracks]) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      merged.push(t);
    }
    return merged.map((t) => {
      const fetched = lyricsByTrackId[t.id];
      const override = tagOverrides[t.id];
      if (!fetched && !override) return t;
      return {
        ...t,
        ...(override?.title ? { title: override.title } : {}),
        ...(override?.artist ? { artist: override.artist } : {}),
        ...(override?.album ? { album: override.album } : {}),
        ...(override?.genre ? { genre: override.genre } : {}),
        ...(override?.coverUrl ? { coverUrl: override.coverUrl } : {}),
        ...(fetched ? { lyrics: fetched.lyrics, lyricsSource: fetched.source } : {}),
      };
    });
  }, [importedTracks, deviceLocalTracks, youtubeTracks, lyricsByTrackId, tagOverrides]);

  const trackMap = useMemo(() => new Map(allTracks.map((t) => [t.id, t])), [allTracks]);
  const loadedNativeTrackIdRef = useRef<string | null>(null);

  const smartAutoPlaylists = useMemo(
    () =>
      buildSmartAutoPlaylists({
        allTracks,
        trackMap,
        scrobbleHistory,
        likedTrackIds: settings.likedTrackIds,
        downloadedIds,
      }),
    [allTracks, trackMap, scrobbleHistory, settings.likedTrackIds, downloadedIds]
  );

  const ambientActiveCount = useMemo(
    () =>
      ambientMixState.enabled
        ? AMBIENT_CHANNELS.filter((c) => ambientMixState.channels[c.id] > 0.005).length
        : 0,
    [ambientMixState]
  );

  useEffect(() => {
    ambientSoundEngine.sync(ambientMixState);
    saveAmbientMixState(ambientMixState);
  }, [ambientMixState]);

  const [queueIds, setQueueIds] = useState<string[]>(() =>
    initialSavedSession && initialSavedSession.queueIds.length > 0
      ? initialSavedSession.queueIds
      : INITIAL_TRACKS.map((t) => t.id)
  );
  queueIdsRef.current = queueIds;
  autoplayStartIndexRef.current = autoplayStartIndex;
  const [currentTrackId, setCurrentTrackId] = useState<string>(
    () => initialSavedSession?.track.id || INITIAL_TRACKS[0].id
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState<number>(() => initialSavedSession?.positionSec || 0);
  const [duration, setDuration] = useState<number>(
    () => initialSavedSession?.durationSec || INITIAL_TRACKS[0].duration
  );
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<'off' | 'all' | 'one'>('all');

  // Sleep Timer state
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [stopAtTrackEnd, setStopAtTrackEnd] = useState(false);
  const [sleepFadeOut, setSleepFadeOut] = useState(true);

  // Live AutoMix working status (drives indicator in Mini Player & Now Playing)
  const [autoMixStatus, setAutoMixStatus] = useState<AutoMixLiveStatus>({
    active: false,
    phase: '',
    nextTitle: '',
  });
  const autoMixStatusRef = useRef<AutoMixLiveStatus>({ active: false, phase: '', nextTitle: '' });
  const autoMixTriggeredTrackRef = useRef<string | null>(null);
  const autoMixFadeInRafRef = useRef<number | null>(null);
  const lastLiveVolBridgeMsRef = useRef<number>(0);

  const updateAutoMixStatus = useCallback((next: AutoMixLiveStatus) => {
    const prev = autoMixStatusRef.current;
    if (
      prev.active === next.active &&
      prev.phase === next.phase &&
      prev.nextTitle === next.nextTitle
    ) {
      return;
    }
    autoMixStatusRef.current = next;
    setAutoMixStatus(next);
  }, []);

  const stopWebAutoMixFadeIn = useCallback(() => {
    if (autoMixFadeInRafRef.current !== null) {
      window.cancelAnimationFrame(autoMixFadeInRafRef.current);
      autoMixFadeInRafRef.current = null;
    }
  }, []);

  const startWebAutoMixFadeIn = useCallback(
    (incomingTitle: string, targetEngine: 'youtube' | 'audio') => {
      stopWebAutoMixFadeIn();
      const start = performance.now();
      const durationMs = 2200;
      updateAutoMixStatus({ active: true, phase: 'in', nextTitle: incomingTitle });
      if (targetEngine === 'youtube') {
        youtubeEngine.setFadeMultiplier(0.12);
      } else {
        audioEngine.setFadeMultiplier(0.12);
      }

      const step = (now: number) => {
        const frac = Math.max(0, Math.min(1, (now - start) / durationMs));
        const gain = Math.max(0.1, Math.sin(frac * Math.PI * 0.5));
        if (targetEngine === 'youtube') {
          youtubeEngine.setFadeMultiplier(gain);
        } else {
          audioEngine.setFadeMultiplier(gain);
        }
        if (frac < 1) {
          autoMixFadeInRafRef.current = window.requestAnimationFrame(step);
        } else {
          autoMixFadeInRafRef.current = null;
          if (targetEngine === 'youtube') {
            youtubeEngine.setFadeMultiplier(1);
          } else {
            audioEngine.setFadeMultiplier(1);
          }
          updateAutoMixStatus({ active: false, phase: '', nextTitle: '' });
        }
      };

      autoMixFadeInRafRef.current = window.requestAnimationFrame(step);
    },
    [stopWebAutoMixFadeIn, updateAutoMixStatus]
  );

  // Zero-lag direct volume driver (runs during slider drags without re-rendering App)
  const handleLiveVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    audioEngine.setVolume(clamped);
    const now = performance.now();
    if (now - lastLiveVolBridgeMsRef.current >= 36 || clamped === 0 || clamped === 1) {
      lastLiveVolBridgeMsRef.current = now;
      youtubeEngine.setVolume(clamped);
      if (hasNativeAndroidEngine()) {
        void nativeSetVolume(clamped);
      }
    }
  }, []);

  // APU Jam state
  const [activeJamId, setActiveJamId] = useState<string | null>(null);
  const [activeJamRoom, setActiveJamRoom] = useState<JamRoom | null>(null);
  const [jamMessages, setJamMessages] = useState<JamMessage[]>([]);

  const blobUrlCacheRef = useRef<Map<string, string>>(new Map());
  const loadedTrackIdRef = useRef<string | null>(null);
  const loadedYtTrackIdRef = useRef<string | null>(null);
  const lastRenderedTimeRef = useRef<number>(-1);
  const playSessionRef = useRef<number>(0);
  const scrobbledSessionRef = useRef<string | null>(null);
  const attemptedLyricsRef = useRef<Set<string>>(new Set());
  const isRemoteJamSyncRef = useRef(false);
  const settingsSyncTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const currentTrack = trackMap.get(currentTrackId) ?? allTracks[0];
  const effectiveOfflineMode = settings.offlineMode || !isOnline;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Unified deterministic Back-Button Stack (Native Android APK + Mobile Browser/PWA):
  // Player sub-sheets -> Full-screen Player -> Open Modals/Drawer -> Home sub-views -> Visited Tabs -> Home (2s double-back exit guard)
  const handleGlobalBackRef = useRef<() => boolean>(() => false);
  handleGlobalBackRef.current = (): boolean => {
    if (ringingAlarm) {
      setRingingAlarm(null);
      return true;
    }
    if (nowPlayingOpen) {
      if (playerBackHandlerRef.current?.()) {
        return true;
      }
      setNowPlayingOpen(false);
      return true;
    }
    if (shareTarget) {
      setShareTarget(null);
      return true;
    }
    if (sleepModalOpen) {
      setSleepModalOpen(false);
      return true;
    }
    if (voiceOpen) {
      setVoiceOpen(false);
      return true;
    }
    if (ambientModalOpen) {
      setAmbientModalOpen(false);
      return true;
    }
    if (pitchLabOpen) {
      setPitchLabOpen(false);
      return true;
    }
    if (carModeOpen) {
      setCarModeOpen(false);
      return true;
    }
    if (lyricsCardOpen) {
      setLyricsCardOpen(false);
      return true;
    }
    if (recognizerOpen) {
      setRecognizerOpen(false);
      return true;
    }
    if (musicAlarmOpen) {
      setMusicAlarmOpen(false);
      return true;
    }
    if (importExportOpen) {
      setImportExportOpen(false);
      return true;
    }
    if (libraryToolsOpen) {
      setLibraryToolsOpen(false);
      return true;
    }
    if (playerQualityMenuOpen) {
      setPlayerQualityMenuOpen(false);
      return true;
    }
    if (mobileSidebarOpen) {
      setMobileSidebarOpen(false);
      return true;
    }
    if (activeTab === 'home' && homeBackHandlerRef.current?.()) {
      return true;
    }
    if (activeTab !== 'home') {
      const nextTab = tabHistoryRef.current.pop() ?? 'home';
      isSteppingBackTabRef.current = true;
      setActiveTab(nextTab);
      return true;
    }
    // Already at Home root: require a second Back press within 2s before exiting/minimizing
    const now = Date.now();
    if (now - lastHomeBackAtRef.current > 2000) {
      lastHomeBackAtRef.current = now;
      showToast('Press back again to exit');
      return true;
    }
    lastHomeBackAtRef.current = 0;
    return false;
  };

  useEffect(() => {
    const win = window as Window & { __apuHandleAndroidBack?: () => boolean };
    win.__apuHandleAndroidBack = () => handleGlobalBackRef.current();

    // Web / PWA browser Back-button sentinel (Native Android APK handles Back via OnBackPressedCallback directly)
    let onPopState: (() => void) | null = null;
    if (!hasNativeAndroidEngine() && typeof window.history?.pushState === 'function') {
      try {
        if (!window.history.state?.apuBackGuard) {
          window.history.pushState({ apuBackGuard: true }, '');
        }
      } catch {
        // ignore sandboxed iframe history restrictions
      }
      onPopState = () => {
        const handled = handleGlobalBackRef.current();
        if (handled) {
          try {
            window.history.pushState({ apuBackGuard: true }, '');
          } catch {
            // ignore
          }
        }
      };
      window.addEventListener('popstate', onPopState);
    }

    return () => {
      delete win.__apuHandleAndroidBack;
      if (onPopState) {
        window.removeEventListener('popstate', onPopState);
      }
    };
  }, []);

  // Sync Tailwind dark mode + persist theme & settings to localStorage
  useEffect(() => {
    const root = document.documentElement;
    const isDark = settings.theme === 'dark';
    root.classList.toggle('dark', isDark);
    root.style.colorScheme = settings.theme;
    root.setAttribute('data-theme', settings.theme);
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', isDark ? '#000000' : '#f5f5f7');
    }
    try {
      localStorage.setItem(LOCAL_THEME_KEY, settings.theme);
      localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage quota errors
    }
  }, [settings]);

  // Keep theme synced across multiple open tabs/windows
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_THEME_KEY && (e.newValue === 'light' || e.newValue === 'dark')) {
        const nextTheme = e.newValue;
        setSettings((prev) => (prev.theme === nextTheme ? prev : { ...prev, theme: nextTheme }));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const handleToggleTheme = useCallback(() => {
    setSettings((prev) => {
      const nextTheme: ThemeMode = prev.theme === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(LOCAL_THEME_KEY, nextTheme);
      } catch {
        // ignore storage errors
      }
      setBitChordPrefs((p) => ({
        ...p,
        surfaceTheme: nextTheme === 'light' ? 'light' : p.surfaceTheme === 'light' ? 'dark' : p.surfaceTheme || 'dark',
      }));
      return { ...prev, theme: nextTheme };
    });
  }, []);

  // Extract palette from currently playing cover art (debounced slightly so rapid skips stay 60fps)
  useEffect(() => {
    let cancelled = false;
    const seed = `${currentTrack.title}-${currentTrack.artist}-${currentTrack.id}`;
    const timer = window.setTimeout(() => {
      void extractAlbumPalette(currentTrack.coverUrl, currentTrack.accentHex, seed).then((palette) => {
        if (cancelled) return;
        setAlbumPalette(palette);
      });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    currentTrack.id,
    currentTrack.coverUrl,
    currentTrack.accentHex,
    currentTrack.title,
    currentTrack.artist,
  ]);

  // Immediately apply Surface Style (Light / Dark / OLED / Bloomee Obsidian) & App Accent Mode (Dynamic / Bloomee / Crimson / Custom)
  useEffect(() => {
    const resolvedSurface =
      settings.theme === 'light'
        ? 'light'
        : bitChordPrefs.surfaceTheme && bitChordPrefs.surfaceTheme !== 'light'
        ? bitChordPrefs.surfaceTheme
        : 'dark';
    applyAppThemeToRoot({
      surfaceTheme: resolvedSurface,
      accentMode: bitChordPrefs.accentMode || 'dynamic',
      customAccentHex: bitChordPrefs.customAccentHex || '#38bdf8',
      albumPalette,
    });
  }, [
    settings.theme,
    bitChordPrefs.surfaceTheme,
    bitChordPrefs.accentMode,
    bitChordPrefs.customAccentHex,
    albumPalette,
  ]);

  // Unified Main Search (BitChord / Spotify style): live debounced YouTube Music query with official artists, albums, songs, and videos
  useEffect(() => {
    const trimmed = searchQuery.trim();
    const emptyData: StructuredSearchData = {
      topResult: null,
      songs: [],
      videos: [],
      artists: [],
      albums: [],
    };
    if (trimmed.length < 2) {
      setMainSearchData(emptyData);
      setMainYtLoading(false);
      setMainYtError(null);
      return;
    }
    if (searchSourceFilter === 'library') {
      setMainYtLoading(false);
      return;
    }
    if (!isOnline || effectiveOfflineMode) {
      setMainSearchData(emptyData);
      setMainYtLoading(false);
      setMainYtError(null);
      return;
    }

    const controller = new AbortController();
    setMainYtLoading(true);
    setMainYtError(null);

    const timer = window.setTimeout(async () => {
      try {
        const directId = extractMainYtVideoId(trimmed);
        if (directId) {
          const resp = await fetch(apiUrl(`/api/youtube/track/${encodeURIComponent(directId)}`), {
            signal: controller.signal,
          });
          const data = await resp.json();
          if (!resp.ok || !data.videoId) {
            throw new Error(data.error || 'Could not load that YouTube track.');
          }
          const directTrack = ytItemToTrack(data);
          setMainSearchData({
            topResult: {
              type: 'song',
              title: data.title,
              subtitle: `Song · ${data.artist}`,
              thumbnail: data.thumbnail,
              videoId: data.videoId,
              artist: data.artist,
              durationSec: data.durationSec,
            },
            songs: [directTrack],
            videos: [],
            artists: [],
            albums: [],
          });
        } else {
          // Always pass searchSourceFilter as-is ('all' fetches both official songs & fallback videos;
          // BitChordSearchView displays Official Songs first and shows Video Music only when Songs are empty).
          const resp = await fetch(
            apiUrl(
              `/api/youtube/search?q=${encodeURIComponent(trimmed)}&filter=${encodeURIComponent(searchSourceFilter)}`
            ),
            { signal: controller.signal }
          );
          const data = await resp.json();
          if (!resp.ok) {
            throw new Error(data.error || 'YouTube Music search is currently unavailable.');
          }
          setMainSearchData({
            topResult: data.topResult ?? null,
            songs: Array.isArray(data.songs) ? data.songs.map(ytItemToTrack) : [],
            videos: Array.isArray(data.videos) ? data.videos.map(ytItemToTrack) : [],
            artists: Array.isArray(data.artists) ? data.artists : [],
            albums: Array.isArray(data.albums) ? data.albums : [],
          });
        }
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setMainSearchData(emptyData);
        setMainYtError(err instanceof Error ? err.message : 'Unable to reach YouTube Music search.');
      } finally {
        if (!controller.signal.aborted) {
          setMainYtLoading(false);
        }
      }
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, searchSourceFilter, isOnline, effectiveOfflineMode]);

  useEffect(() => {
    localStorage.setItem(LOCAL_PLAYLISTS_KEY, JSON.stringify(playlists));
  }, [playlists]);

  useEffect(() => {
    // Keep all liked & playlist tracks pinned first so they are never evicted from localStorage
    const pinnedIds = new Set<string>(settings.likedTrackIds);
    for (const pl of playlists) {
      for (const id of pl.trackIds) pinnedIds.add(id);
    }
    const pinned = youtubeTracks.filter((t) => pinnedIds.has(t.id));
    const rest = youtubeTracks.filter((t) => !pinnedIds.has(t.id));
    const combined = [...pinned, ...rest].slice(0, 350);
    try {
      localStorage.setItem(LOCAL_YT_TRACKS_KEY, JSON.stringify(combined));
    } catch {
      try {
        localStorage.setItem(LOCAL_YT_TRACKS_KEY, JSON.stringify(combined.slice(0, 180)));
      } catch {
        // ignore storage quota
      }
    }
  }, [youtubeTracks, settings.likedTrackIds, playlists]);

  useEffect(() => {
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(scrobbleHistory.slice(0, 100)));
  }, [scrobbleHistory]);

  useEffect(() => {
    localStorage.setItem(
      LOCAL_BITCHORD_PREFS_KEY,
      JSON.stringify({
        ...bitChordPrefs,
        playbackSpeed,
        skipSilence,
        automixBeta,
        autoScrobbleEnabled,
        sleepTimerFadeOut: sleepFadeOut,
      })
    );
  }, [bitChordPrefs, playbackSpeed, skipSilence, automixBeta, autoScrobbleEnabled, sleepFadeOut]);

  // Apply Web Audio & Native Android Hardware EQ, Adaptive Env, Volume, Playback Speed, Skip Silence, and ReplayGain
  useEffect(() => {
    audioEngine.setUserEqGains(settings.eqGains);
    audioEngine.setAdaptiveMode(settings.adaptiveEnv);
    audioEngine.setReplayGain(settings.replayGain, currentTrack.replayGainDb);
    if (hasNativeAndroidEngine()) {
      const bassAvg = Math.max(0, (settings.eqGains[0] + settings.eqGains[1] + settings.eqGains[2]) / 3);
      const bassStrength = Math.min(1000, Math.round((bassAvg / 12) * 1000));
      void nativeSetEqualizer({
        gains: settings.eqGains,
        bassBoost: bassStrength,
        loudnessDb: settings.replayGain ? Math.max(0, currentTrack.replayGainDb + 3) : 0,
        enabled: true,
      });
    }
  }, [settings.eqGains, settings.adaptiveEnv, settings.replayGain, currentTrack.replayGainDb]);

  useEffect(() => {
    const effectiveVol = muted ? 0 : volume;
    audioEngine.setVolume(effectiveVol);
    youtubeEngine.setVolume(effectiveVol);
    if (hasNativeAndroidEngine()) {
      void nativeSetVolume(effectiveVol);
    }
  }, [volume, muted]);

  useEffect(() => {
    audioEngine.setPlaybackRate(playbackSpeed);
    youtubeEngine.setPlaybackRate(playbackSpeed);
    if (hasNativeAndroidEngine()) {
      void nativeSetPlaybackSpeed(playbackSpeed);
    }
  }, [playbackSpeed]);

  useEffect(() => {
    audioEngine.setSkipSilence(skipSilence);
    if (hasNativeAndroidEngine()) {
      void nativeSetSkipSilence(skipSilence);
    }
  }, [skipSilence]);

  // Keep persistent YouTube Motion Video Canvas aligned with Now Playing stage anchor
  useEffect(() => {
    if (!(nowPlayingOpen && showVideoCanvas && currentTrack.source === 'youtube')) {
      setYtStageRect(null);
      return;
    }

    const syncRect = () => {
      const anchor = document.getElementById('apu-yt-stage-anchor');
      if (!anchor) return;
      const r = anchor.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setYtStageRect({ top: r.top, left: r.left, width: r.width, height: r.height });
      }
    };

    syncRect();
    const raf = window.requestAnimationFrame(syncRect);
    const anchorEl = document.getElementById('apu-yt-stage-anchor');
    const ro = typeof ResizeObserver !== 'undefined' && anchorEl ? new ResizeObserver(syncRect) : null;
    if (ro && anchorEl) ro.observe(anchorEl);
    window.addEventListener('resize', syncRect);
    window.addEventListener('scroll', syncRect, true);

    return () => {
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('resize', syncRect);
      window.removeEventListener('scroll', syncRect, true);
    };
  }, [nowPlayingOpen, showVideoCanvas, currentTrack.source, currentTrack.id]);

  // Load Offline Vault metadata, imported tracks & native Android downloaded files on startup
  const refreshOfflineVault = useCallback(async () => {
    try {
      const [meta, imported, queue, nativeDownloads] = await Promise.all([
        listOfflineTrackMeta(),
        getImportedTracks(),
        getOfflineSyncQueue(),
        hasNativeAndroidEngine() ? nativeListDownloads().catch(() => []) : Promise.resolve([]),
      ]);
      const combinedIds = new Set(meta.trackIds);
      const nativeIds = new Set<string>();
      const qualityMap: Record<string, AudioQualityTier> = {};
      let nativeBytes = 0;
      const hydratedYt: Track[] = [];

      for (const dl of nativeDownloads) {
        combinedIds.add(dl.id);
        nativeIds.add(dl.id);
        nativeBytes += dl.sizeBytes || 0;
        const qTier = normalizeQualityTier(dl.quality, 'high');
        qualityMap[dl.id] = qTier;
        hydratedYt.push({
          id: dl.id,
          title: dl.title,
          artist: dl.artist,
          album: dl.album || `${dl.title} (Single)`,
          duration: dl.durationSec || 210,
          coverUrl: dl.coverDataUrl || dl.coverUrl || INITIAL_TRACKS[0].coverUrl,
          accentHex: '#fa2d48',
          accentRgb: '250, 45, 72',
          genre: 'Offline Audio',
          mood: 'Downloaded',
          bpm: 110,
          energy: 0.7,
          formatLabel:
            qTier === 'lossless'
              ? 'Lossless Offline'
              : `${dl.bitrateKbps || 160}kbps Offline`,
          replayGainDb: 0,
          lyrics: [],
          source: 'youtube',
          youtubeVideoId: dl.videoId,
          sizeMb: Number(((dl.sizeBytes || 0) / (1024 * 1024)).toFixed(1)),
          downloadedQuality: qTier,
        });
      }

      if (hydratedYt.length > 0) {
        setYoutubeTracks((prev) => {
          const map = new Map(prev.map((t) => [t.id, t]));
          hydratedYt.forEach((t) => {
            const existing = map.get(t.id);
            map.set(t.id, existing ? { ...existing, downloadedQuality: t.downloadedQuality } : t);
          });
          return Array.from(map.values());
        });
      }

      setNativeDownloadedIds(nativeIds);
      setDownloadedIds(combinedIds);
      setDownloadQualityByTrackId((prev) => ({ ...prev, ...qualityMap }));
      setOfflineStorageBytes(meta.totalBytes + nativeBytes);
      setImportedTracks(imported);
      setPendingSyncCount(queue.length);
    } catch (err) {
      console.error('Offline vault read failed:', err);
    }
  }, []);

  useEffect(() => {
    void refreshOfflineVault();
    if (!hasNativeAndroidEngine()) return;

    void nativeRestoreGoogleAccount().then((acc) => {
      if (acc) setNativeAccount(acc);
    });

    let cancelled = false;
    let unlockSyncTimer: number | null = null;

    const syncActiveNativeState = () => {
      void nativeGetPlaybackState()
        .then((snap) => {
          if (cancelled || !snap?.active || !snap.trackId) return;
          loadedNativeTrackIdRef.current = snap.trackId;
          setCurrentTrackId(snap.trackId);
          setIsPlaying(snap.isPlaying);
          if (snap.durationSec > 1) setDuration(snap.durationSec);
          if (snap.positionSec >= 0) {
            lastRenderedTimeRef.current = snap.positionSec;
            setCurrentTime(snap.positionSec);
          }
        })
        .catch(() => {
          // Ignore transient bridge errors while WebView resumes from screen-off sleep
        });
    };

    syncActiveNativeState();
    const onVisChange = () => {
      if (unlockSyncTimer !== null) {
        window.clearTimeout(unlockSyncTimer);
        unlockSyncTimer = null;
      }
      if (document.visibilityState === 'visible') {
        unlockSyncTimer = window.setTimeout(() => {
          unlockSyncTimer = null;
          if (!cancelled && document.visibilityState === 'visible') {
            syncActiveNativeState();
          }
        }, 180);
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      cancelled = true;
      if (unlockSyncTimer !== null) {
        window.clearTimeout(unlockSyncTimer);
      }
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [refreshOfflineVault]);

  // Parse deep-link query params (?track=..., ?jam=..., ?mood=...) on startup
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const trackParam = params.get('track');
    const jamParam = params.get('jam');
    const moodParam = params.get('mood');

    if (trackParam && INITIAL_TRACKS.some((t) => t.id === trackParam)) {
      setCurrentTrackId(trackParam);
      setNowPlayingOpen(true);
    }
    if (jamParam) {
      setActiveJamId(jamParam.toUpperCase());
      setActiveTab('jam');
    }
    if (moodParam) {
      setMoodPromptSeed(moodParam);
      setActiveTab('mood');
    }
  }, []);

  // Resolve playable audio URL for a track (IndexedDB offline vault first, else synthesize studio WAV)
  const resolveTrackBlobUrl = useCallback(async (track: Track): Promise<string> => {
    const cached = blobUrlCacheRef.current.get(track.id);
    if (cached) return cached;

    let blob = await getOfflineAudioBlob(track.id);
    if (!blob) {
      if (track.isLocalImport) {
        throw new Error('Local imported audio file is missing from offline storage.');
      }
      blob = synthesizeTrackWav(track);
    }
    const url = URL.createObjectURL(blob);
    blobUrlCacheRef.current.set(track.id, url);
    return url;
  }, []);

  // Live LRCLIB Synchronized Lyrics Fetcher (BitChord Feature)
  const fetchLiveLyricsForTrack = useCallback(
    async (target: Track, manual = false) => {
      if (!isOnline) {
        if (manual) showToast('Connect to the internet to search LRCLIB live lyrics.');
        return;
      }
      setIsLoadingLyrics(true);
      try {
        const params = new URLSearchParams({
          title: target.title,
          artist: target.artist,
          duration: String(Math.round(target.duration || 0)),
        });
        const resp = await fetch(apiUrl(`/api/lyrics/lrclib?${params.toString()}`));
        const data = await resp.json();
        if (resp.ok && Array.isArray(data.lines) && data.lines.length > 0) {
          setLyricsByTrackId((prev) => ({
            ...prev,
            [target.id]: {
              lyrics: data.lines as LyricLine[],
              source: typeof data.source === 'string' ? data.source : 'LRCLIB Synced',
            },
          }));
          if (manual) showToast(`Loaded ${data.lines.length} live lyric lines from LRCLIB.`);
        } else if (manual) {
          showToast('No synced lyrics found on LRCLIB for this track.');
        }
      } catch {
        if (manual) showToast('Unable to reach LRCLIB right now.');
      } finally {
        setIsLoadingLyrics(false);
      }
    },
    [isOnline, showToast]
  );

  // Auto-fetch live LRCLIB lyrics when switching to a track without embedded lyrics (debounced so rapid Next taps cancel stale fetches)
  useEffect(() => {
    if (
      !isOnline ||
      currentTrack.lyrics.length > 0 ||
      attemptedLyricsRef.current.has(currentTrack.id)
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (attemptedLyricsRef.current.has(currentTrack.id)) return;
      attemptedLyricsRef.current.add(currentTrack.id);
      void fetchLiveLyricsForTrack(currentTrack, false);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [currentTrack, isOnline, fetchLiveLyricsForTrack]);

  const shouldUseNativeMedia3 = useCallback(
    (target: Track) =>
      hasNativeAndroidEngine() &&
      (target.source === 'youtube' || Boolean(target.localUri) || nativeDownloadedIds.has(target.id)),
    [nativeDownloadedIds]
  );

  const officialAudioCacheRef = useRef<Map<string, YouTubeResultItem | null>>(new Map());
  const failedVideoIdsByTrackRef = useRef<Map<string, Set<string>>>(new Map());
  const smartReplacingRef = useRef<Set<string>>(new Set());

  const looksLikeVideoTrack = useCallback((t: Track): boolean => {
    if (t.source !== 'youtube' || !t.youtubeVideoId) return false;
    const fmt = (t.formatLabel || '').toLowerCase();
    const alb = (t.album || '').toLowerCase();
    if (fmt.includes('video') || alb === 'music video') return true;
    return /\b(official\s+(music\s+)?video|music\s+video|video\s+song|lyric\s+video|full\s+video|4k\s+video|hd\s+video|mv)\b/i.test(
      t.title
    );
  }, []);

  const resolveOfficialAudioTrack = useCallback(
    async (candidate: Track): Promise<Track> => {
      if (
        !bitChordPrefs.preferMusicOnly ||
        !isOnline ||
        effectiveOfflineMode ||
        candidate.localUri ||
        downloadedIds.has(candidate.id) ||
        !looksLikeVideoTrack(candidate) ||
        !candidate.youtubeVideoId
      ) {
        return candidate;
      }

      const cacheKey = candidate.youtubeVideoId;
      let resolvedItem: YouTubeResultItem | null | undefined =
        officialAudioCacheRef.current.get(cacheKey);

      if (resolvedItem === undefined) {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 2400);
        try {
          const qs = new URLSearchParams({
            videoId: candidate.youtubeVideoId,
            title: candidate.title,
            artist: candidate.artist,
            duration: String(candidate.duration || 0),
          });
          const resp = await fetch(apiUrl(`/api/youtube/resolve-official-audio?${qs.toString()}`), {
            signal: controller.signal,
          });
          if (resp.ok) {
            const data = await resp.json();
            const found = data?.track ?? data?.item;
            resolvedItem = data?.matched && found?.videoId ? (found as YouTubeResultItem) : null;
          } else {
            resolvedItem = null;
          }
        } catch {
          resolvedItem = null;
        } finally {
          window.clearTimeout(timeoutId);
        }
        officialAudioCacheRef.current.set(cacheKey, resolvedItem);
      }

      if (!resolvedItem || !resolvedItem.videoId || resolvedItem.videoId === candidate.youtubeVideoId) {
        return candidate;
      }

      const upgraded: Track = {
        ...candidate,
        youtubeVideoId: resolvedItem.videoId,
        duration: resolvedItem.durationSec || candidate.duration,
        coverUrl: resolvedItem.thumbnail || candidate.coverUrl,
        album:
          resolvedItem.album && resolvedItem.album !== 'Music Video'
            ? resolvedItem.album
            : 'Official Audio',
        formatLabel: 'Official Audio · YouTube Music',
      };

      setYoutubeTracks((prev) => {
        const idx = prev.findIndex((x) => x.id === candidate.id);
        if (idx === -1) return [upgraded, ...prev];
        const next = [...prev];
        next[idx] = { ...next[idx], ...upgraded };
        return next;
      });
      return upgraded;
    },
    [bitChordPrefs.preferMusicOnly, isOnline, effectiveOfflineMode, downloadedIds, looksLikeVideoTrack]
  );

  // Load & Play Track (Routes cleanly between Native Android Media3 ExoPlayer, Web Audio Engine, and YouTube IFrame Engine)
  const playTrackById = useCallback(
    async (trackId: string, startSec = 0, autoPlay = true, overrideTrack?: Track) => {
      const initialTarget = overrideTrack ?? trackMap.get(trackId);
      if (!initialTarget) return;

      // Official Music Audio First: auto-switch music video tracks to verified Official Studio Audio when available
      const target = await resolveOfficialAudioTrack(initialTarget);
      if (target.youtubeVideoId && target.youtubeVideoId !== initialTarget.youtubeVideoId) {
        showToast('Playing Official Studio Audio');
      }

      const isYouTube = target.source === 'youtube' && Boolean(target.youtubeVideoId);

      // 1. Native Android Media3 Foreground Service (True lock-screen & background audio, NewPipeExtractor, Offline & MediaStore!)
      if (shouldUseNativeMedia3(target)) {
        const isOfflineReady = nativeDownloadedIds.has(target.id) || Boolean(target.localUri);
        if (effectiveOfflineMode && !isOfflineReady) {
          showToast('Offline Mode is on — download this song first or disable Offline Mode.');
          return;
        }
        const el = audioEngine.ensureAudioElement();
        el.pause();
        youtubeEngine.stop();
        loadedTrackIdRef.current = null;
        loadedYtTrackIdRef.current = null;

        playSessionRef.current += 1;
        loadedNativeTrackIdRef.current = target.id;
        lastRenderedTimeRef.current = startSec;
        setCurrentTrackId(target.id);
        setDuration(target.duration || 210);
        setCurrentTime(startSec);
        if (autoPlay) setIsPlaying(true);

        try {
          // Fire nativePlayTrack immediately without waiting on 3 sequential IPC round-trips
          const playPromise = nativePlayTrack({
            id: target.id,
            videoId: target.youtubeVideoId,
            localUri: target.localUri,
            title: target.title,
            artist: target.artist,
            album: target.album,
            coverUrl: target.coverUrl,
            startPositionSec: startSec,
            autoPlay,
            quality: bitChordPrefs.audioQualityWifi,
          });
          // Sync audio parameters non-blocking in parallel
          void nativeSetVolume(muted ? 0 : volume);
          void nativeSetPlaybackSpeed(playbackSpeed);
          void nativeSetSkipSilence(skipSilence);
          await playPromise;
        } catch (err) {
          console.error('Native Media3 playback error:', err);
          setIsPlaying(false);
          showToast('Could not start native audio playback — trying again.');
        }
        return;
      }

      if (hasNativeAndroidEngine()) {
        void nativeStop();
        loadedNativeTrackIdRef.current = null;
      }

      if (isYouTube) {
        if (effectiveOfflineMode) {
          showToast('YouTube streams require an internet connection — disable Offline Mode first.');
          return;
        }
        const el = audioEngine.ensureAudioElement();
        el.pause();
        loadedTrackIdRef.current = null;

        playSessionRef.current += 1;
        setCurrentTrackId(target.id);
        setDuration(target.duration);
        setCurrentTime(startSec);

        try {
          loadedYtTrackIdRef.current = target.id;
          youtubeEngine.setVolume(muted ? 0 : volume);
          youtubeEngine.setPlaybackRate(playbackSpeed);
          const loadPromise = youtubeEngine.loadAndPlay(target.youtubeVideoId!, startSec, autoPlay);
          if (autoPlay && youtubeEngine.isReady()) {
            setIsPlaying(true);
          } else if (!autoPlay) {
            setIsPlaying(false);
          }
          await loadPromise;

          if (
            !isRemoteJamSyncRef.current &&
            user &&
            activeJamRoom &&
            activeJamRoom.hostId === user.uid &&
            activeJamRoom.status === 'active'
          ) {
            void updateJamPlayback(activeJamRoom.roomId, target.id, startSec, autoPlay);
          }
        } catch (err) {
          console.error('YouTube playback error:', err);
          setIsPlaying(false);
          showToast('Could not start YouTube stream — try another result.');
        }
        return;
      }

      if (effectiveOfflineMode && !downloadedIds.has(trackId) && !target.isLocalImport) {
        showToast('Offline Mode is on — download this track first or disable Offline Mode.');
        return;
      }

      // Stop YouTube engine when playing Studio or Local audio
      youtubeEngine.stop();
      loadedYtTrackIdRef.current = null;
      playSessionRef.current += 1;

      setCurrentTrackId(trackId);
      setDuration(target.duration);
      const el = audioEngine.ensureAudioElement();
      audioEngine.initGraph();

      try {
        if (loadedTrackIdRef.current !== trackId) {
          const url = await resolveTrackBlobUrl(target);
          el.src = url;
          loadedTrackIdRef.current = trackId;
        }
        el.currentTime = Math.max(0, Math.min(Math.max(0, target.duration - 0.5), startSec));
        setCurrentTime(el.currentTime);
        audioEngine.setReplayGain(settings.replayGain, target.replayGainDb);
        audioEngine.setPlaybackRate(playbackSpeed);
        audioEngine.applyAutomixTempoRatio(1);
        audioEngine.setFadeMultiplier(1);

        if (autoPlay) {
          el.muted = false;
          await audioEngine.resumeContext();
          await el.play();
          await audioEngine.resumeContext();
          setIsPlaying(true);
        } else {
          el.pause();
          setIsPlaying(false);
        }

        if (
          !isRemoteJamSyncRef.current &&
          user &&
          activeJamRoom &&
          activeJamRoom.hostId === user.uid &&
          activeJamRoom.status === 'active'
        ) {
          void updateJamPlayback(activeJamRoom.roomId, trackId, startSec, autoPlay);
        }
      } catch (err) {
        console.error('Playback error:', err);
        showToast('Tap Play again to start audio output.');
      }
    },
    [
      trackMap,
      resolveOfficialAudioTrack,
      shouldUseNativeMedia3,
      nativeDownloadedIds,
      effectiveOfflineMode,
      downloadedIds,
      resolveTrackBlobUrl,
      settings.replayGain,
      playbackSpeed,
      skipSilence,
      bitChordPrefs.audioQualityWifi,
      muted,
      volume,
      user,
      activeJamRoom,
      showToast,
    ]
  );

  const handleTogglePlay = useCallback(async () => {
    if (shouldUseNativeMedia3(currentTrack)) {
      if (loadedNativeTrackIdRef.current !== currentTrack.id) {
        await playTrackById(currentTrack.id, currentTime, true, currentTrack);
        return;
      }
      if (isPlaying) {
        await nativePause();
        setIsPlaying(false);
      } else {
        await nativeSetVolume(muted ? 0 : volume);
        await nativeResume();
        setIsPlaying(true);
      }
      return;
    }

    if (currentTrack.source === 'youtube' && currentTrack.youtubeVideoId) {
      if (loadedYtTrackIdRef.current !== currentTrack.id) {
        await playTrackById(currentTrack.id, currentTime, true, currentTrack);
        return;
      }
      if (isPlaying) {
        youtubeEngine.pause();
        setIsPlaying(false);
        if (user && activeJamRoom && activeJamRoom.hostId === user.uid && activeJamRoom.status === 'active') {
          void updateJamPlayback(activeJamRoom.roomId, currentTrack.id, currentTime, false);
        }
      } else {
        youtubeEngine.setVolume(muted ? 0 : volume);
        youtubeEngine.play();
        setIsPlaying(true);
        if (user && activeJamRoom && activeJamRoom.hostId === user.uid && activeJamRoom.status === 'active') {
          void updateJamPlayback(activeJamRoom.roomId, currentTrack.id, currentTime, true);
        }
      }
      return;
    }

    const el = audioEngine.ensureAudioElement();
    audioEngine.initGraph();

    if (loadedTrackIdRef.current !== currentTrack.id) {
      await playTrackById(currentTrack.id, currentTime, true);
      return;
    }

    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
      if (user && activeJamRoom && activeJamRoom.hostId === user.uid && activeJamRoom.status === 'active') {
        void updateJamPlayback(activeJamRoom.roomId, currentTrack.id, el.currentTime, false);
      }
    } else {
      try {
        el.muted = false;
        audioEngine.setFadeMultiplier(1);
        await audioEngine.resumeContext();
        await el.play();
        await audioEngine.resumeContext();
        setIsPlaying(true);
        if (user && activeJamRoom && activeJamRoom.hostId === user.uid && activeJamRoom.status === 'active') {
          void updateJamPlayback(activeJamRoom.roomId, currentTrack.id, el.currentTime, true);
        }
      } catch {
        setIsPlaying(false);
        showToast('Audio playback blocked until interaction.');
      }
    }
  }, [shouldUseNativeMedia3, currentTrack, currentTime, isPlaying, muted, volume, playTrackById, user, activeJamRoom, showToast]);

  const handleNext = useCallback(() => {
    const playableIds = effectiveOfflineMode
      ? queueIds.filter((id) => downloadedIds.has(id) || trackMap.get(id)?.isLocalImport)
      : queueIds;
    if (playableIds.length === 0) return;

    const currentIdx = playableIds.indexOf(currentTrackId);
    const atEndOfQueue = currentIdx >= playableIds.length - 1;

    // Auto-continue using live YouTube Music Up Next suggestions if user skipped rapidly to end of queue
    if (
      !shuffle &&
      atEndOfQueue &&
      repeatMode !== 'one' &&
      bitChordPrefs.autoplay &&
      !effectiveOfflineMode &&
      isOnline &&
      ytSuggestions.length > 0
    ) {
      const nextSuggestion =
        ytSuggestions.find((t) => !queueIds.includes(t.id) && t.id !== currentTrackId) ||
        ytSuggestions.find((t) => t.id !== currentTrackId);
      if (nextSuggestion) {
        setYoutubeTracks((prev) => {
          if (prev.some((x) => x.id === nextSuggestion.id)) return prev;
          return [nextSuggestion, ...prev];
        });
        setQueueIds((prev) => (prev.includes(nextSuggestion.id) ? prev : [...prev, nextSuggestion.id]));
        void playTrackById(nextSuggestion.id, 0, true, nextSuggestion);
        return;
      }
    }

    let nextId: string;
    if (shuffle && playableIds.length > 1) {
      const others = playableIds.filter((id) => id !== currentTrackId);
      nextId = others[Math.floor(Math.random() * others.length)];
    } else {
      const nextIdx = (currentIdx + 1) % playableIds.length;
      nextId = playableIds[nextIdx];
    }
    void playTrackById(nextId, 0, true);
  }, [
    effectiveOfflineMode,
    queueIds,
    downloadedIds,
    trackMap,
    currentTrackId,
    shuffle,
    repeatMode,
    bitChordPrefs.autoplay,
    isOnline,
    ytSuggestions,
    playTrackById,
  ]);

  const handlePrev = useCallback(() => {
    if (currentTime > 3) {
      if (shouldUseNativeMedia3(currentTrack)) {
        void nativeSeekTo(0);
      } else if (currentTrack.source === 'youtube') {
        youtubeEngine.seekTo(0);
      } else {
        audioEngine.ensureAudioElement().currentTime = 0;
      }
      setCurrentTime(0);
      return;
    }
    const playableIds = effectiveOfflineMode
      ? queueIds.filter((id) => downloadedIds.has(id) || trackMap.get(id)?.isLocalImport)
      : queueIds;
    if (playableIds.length === 0) return;
    const idx = playableIds.indexOf(currentTrackId);
    const prevIdx = (idx - 1 + playableIds.length) % playableIds.length;
    void playTrackById(playableIds[prevIdx], 0, true);
  }, [currentTime, shouldUseNativeMedia3, currentTrack, effectiveOfflineMode, queueIds, downloadedIds, trackMap, currentTrackId, playTrackById]);

  useEffect(() => {
    autoMixTriggeredTrackRef.current = null;
  }, [currentTrackId]);

  const handleSeek = useCallback(
    (sec: number) => {
      const clamped = Math.max(0, Math.min(duration, sec));
      autoMixTriggeredTrackRef.current = null;
      stopWebAutoMixFadeIn();
      youtubeEngine.setFadeMultiplier(1);
      audioEngine.setFadeMultiplier(1);
      updateAutoMixStatus({ active: false, phase: '', nextTitle: '' });
      if (shouldUseNativeMedia3(currentTrack)) {
        void nativeSeekTo(clamped);
      } else if (currentTrack.source === 'youtube') {
        youtubeEngine.seekTo(clamped);
      } else {
        const el = audioEngine.ensureAudioElement();
        if (loadedTrackIdRef.current === currentTrack.id) {
          el.currentTime = clamped;
        }
      }
      lastRenderedTimeRef.current = clamped;
      setCurrentTime(clamped);
      if (user && activeJamRoom && activeJamRoom.hostId === user.uid && activeJamRoom.status === 'active') {
        void updateJamPlayback(activeJamRoom.roomId, currentTrack.id, clamped, isPlaying);
      }
    },
    [
      duration,
      shouldUseNativeMedia3,
      currentTrack,
      user,
      activeJamRoom,
      isPlaying,
      stopWebAutoMixFadeIn,
      updateAutoMixStatus,
    ]
  );

  // Switch live streaming audio quality directly from Player Bar or Now Playing (Lossless / High / Medium / Low)
  const handleSelectStreamQuality = useCallback(
    (tier: AudioQualityTier) => {
      const meta = PLAYER_QUALITY_OPTIONS.find((q) => q.id === tier);
      setBitChordPrefs((prev) => ({
        ...prev,
        audioQualityWifi: tier,
        audioQualityCellular: tier,
      }));
      setPlayerQualityMenuOpen(false);
      showToast(`Audio quality set to ${meta?.label || tier} (${meta?.spec || ''})`);

      // Re-apply immediately on active Native Android stream from current playback position
      if (
        hasNativeAndroidEngine() &&
        loadedNativeTrackIdRef.current === currentTrack.id &&
        currentTrack.source === 'youtube' &&
        currentTrack.youtubeVideoId
      ) {
        void nativePlayTrack({
          id: currentTrack.id,
          videoId: currentTrack.youtubeVideoId,
          localUri: currentTrack.localUri,
          title: currentTrack.title,
          artist: currentTrack.artist,
          album: currentTrack.album,
          coverUrl: currentTrack.coverUrl,
          startPositionSec: currentTime,
          autoPlay: isPlaying,
          quality: tier,
        }).catch(() => {});
      }
    },
    [currentTrack, currentTime, isPlaying, showToast]
  );

  // Mirror playable queue + repeat/shuffle/sleep state into Android Native Service so screen-off track transitions NEVER stop!
  useEffect(() => {
    if (!hasNativeAndroidEngine()) return;
    const nativeTracks = queueIds
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t && shouldUseNativeMedia3(t)))
      .slice(0, 120)
      .map((t) => ({
        id: t.id,
        videoId: t.youtubeVideoId || '',
        localUri: t.localUri || '',
        title: t.title,
        artist: t.artist,
        album: t.album,
        coverUrl: t.coverUrl,
      }));

    void nativeSyncQueue({
      tracks: nativeTracks,
      repeatMode,
      shuffle,
      stopAtTrackEnd,
      quality: bitChordPrefs.audioQualityWifi,
      automixEnabled: automixBeta,
      automixSec: Math.max(4, settings.crossfadeSec || 6),
    });
  }, [
    queueIds,
    trackMap,
    shouldUseNativeMedia3,
    repeatMode,
    shuffle,
    stopAtTrackEnd,
    bitChordPrefs.audioQualityWifi,
    automixBeta,
    settings.crossfadeSec,
  ]);

  // Pre-warm cover art for the next 2 tracks in queue so tapping Next swaps artwork with zero flicker
  useEffect(() => {
    const idx = queueIds.indexOf(currentTrackId);
    if (idx < 0) return;
    const upcomingIds = queueIds.slice(idx + 1, idx + 3);
    upcomingIds.forEach((id) => {
      const t = trackMap.get(id);
      if (t?.coverUrl) {
        const img = new Image();
        img.referrerPolicy = 'no-referrer';
        img.src = t.coverUrl;
      }
    });
  }, [currentTrackId, queueIds, trackMap]);

  // --- Resume Where You Left Off: Persist active playback track, timestamp & queue across app restarts ---
  const lastSavedSessionMsRef = useRef<number>(0);
  const hasUserPlayedThisSessionRef = useRef<boolean>(false);
  const playbackPersistRef = useRef({
    track: currentTrack,
    positionSec: currentTime,
    durationSec: duration,
    queueIds,
    trackMap,
    autoplayStartIndex,
    queueSourceLabel,
  });
  playbackPersistRef.current = {
    track: currentTrack,
    positionSec: currentTime,
    durationSec: duration,
    queueIds,
    trackMap,
    autoplayStartIndex,
    queueSourceLabel,
  };

  // Once playback starts, clear the Home resume banner and mark session active
  useEffect(() => {
    if (isPlaying) {
      hasUserPlayedThisSessionRef.current = true;
      setResumeCheckpoint((prev) => (prev ? null : prev));
    }
  }, [isPlaying]);

  // Throttled save every 4s while playing + immediate save on pause or track switch
  useEffect(() => {
    if (!hasUserPlayedThisSessionRef.current) return;
    const now = Date.now();
    if (!isPlaying || now - lastSavedSessionMsRef.current >= 4000) {
      lastSavedSessionMsRef.current = now;
      savePlaybackSession(playbackPersistRef.current);
    }
  }, [currentTrack.id, currentTime, duration, isPlaying, queueIds, autoplayStartIndex, queueSourceLabel]);

  // Flush final checkpoint when app is backgrounded or closed
  useEffect(() => {
    const flushSession = () => {
      if (!hasUserPlayedThisSessionRef.current) return;
      savePlaybackSession(playbackPersistRef.current);
    };
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') flushSession();
    };
    document.addEventListener('visibilitychange', onVisChange);
    window.addEventListener('pagehide', flushSession);
    return () => {
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('pagehide', flushSession);
    };
  }, []);

  const handleResumeLastSession = useCallback(() => {
    if (!resumeCheckpoint) return;
    const cp = resumeCheckpoint;
    nativeHaptic('medium');
    hasUserPlayedThisSessionRef.current = true;
    setResumeCheckpoint(null);
    if (cp.queueIds.length > 0) {
      setQueueIds(cp.queueIds);
      setAutoplayStartIndex(cp.autoplayStartIndex);
      setQueueSourceLabel(cp.queueSourceLabel);
    }
    void playTrackById(cp.track.id, cp.positionSec, true, cp.track);
  }, [resumeCheckpoint, playTrackById]);

  const handleDismissResumeCard = useCallback(() => {
    nativeHaptic('light');
    setResumeCheckpoint(null);
    clearPlaybackSession();
  }, []);

  // Bloomee-inspired Smart Replace Auto-Recovery (Official Studio Audio first, Video Music fallback only if unavailable)
  const smartReplaceTrack = useCallback(
    async (failedTrack: Track, opts?: { manual?: boolean }): Promise<boolean> => {
      const isManual = Boolean(opts?.manual);
      if (!isManual && bitChordPrefs.smartReplaceEnabled === false) return false;
      if (!isOnline || effectiveOfflineMode) {
        if (isManual) showToast('Connect to the internet to run Smart Replace.');
        return false;
      }
      if (failedTrack.source !== 'youtube' && !failedTrack.youtubeVideoId) {
        if (isManual) showToast('Smart Replace works on streamed tracks.');
        return false;
      }
      if (smartReplacingRef.current.has(failedTrack.id)) return false;

      let tried = failedVideoIdsByTrackRef.current.get(failedTrack.id);
      if (!tried) {
        tried = new Set<string>();
        failedVideoIdsByTrackRef.current.set(failedTrack.id, tried);
      }
      if (failedTrack.youtubeVideoId) {
        tried.add(failedTrack.youtubeVideoId);
      }
      if (!isManual && tried.size > 2) {
        return false;
      }

      smartReplacingRef.current.add(failedTrack.id);
      if (isManual) {
        showToast(`Finding a clean official stream for "${failedTrack.title}"...`);
      }

      try {
        const cleanTitle = failedTrack.title
          .replace(/\s*[\(\[](official|music|video|lyric|lyrics|audio|hd|4k|full|mv)[^\)\]]*[\)\]]/gi, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        const primaryArtist = failedTrack.artist.split(/[,&•·]|feat\.|ft\./i)[0]?.trim() || failedTrack.artist;
        const query = `${cleanTitle || failedTrack.title} ${primaryArtist}`.trim();

        const pickBestCandidate = (items: YouTubeResultItem[]): YouTubeResultItem | null => {
          const filtered = items.filter((c) => c.videoId && !tried!.has(c.videoId));
          if (filtered.length === 0) return null;
          const targetDur = failedTrack.duration || 0;
          const scored = filtered
            .map((c) => {
              let score = c.isVideo ? 0 : 25;
              if (targetDur > 30 && c.durationSec > 30) {
                const diff = Math.abs(c.durationSec - targetDur);
                if (diff <= 15) score += 20;
                else if (diff <= 35) score += 10;
              }
              const lowTitle = (c.title || '').toLowerCase();
              if (!/\b(karaoke|8d|slowed|reverb|sped\s+up|nightcore|cover)\b/i.test(lowTitle)) {
                score += 12;
              }
              return { item: c, score };
            })
            .sort((a, b) => b.score - a.score);
          return scored[0]?.item || null;
        };

        // 1. Official Studio Songs FIRST
        let replacement: YouTubeResultItem | null = null;
        const songResp = await fetch(
          apiUrl(`/api/youtube/search?q=${encodeURIComponent(query)}&filter=songs`)
        );
        if (songResp.ok) {
          const songData = await songResp.json();
          const songCandidates = Array.isArray(songData.songs)
            ? (songData.songs as YouTubeResultItem[])
            : [];
          replacement = pickBestCandidate(songCandidates);
        }

        // 2. Fallback to Video Music ONLY if no Official Song candidate worked
        if (!replacement) {
          const vidResp = await fetch(
            apiUrl(`/api/youtube/search?q=${encodeURIComponent(query)}&filter=videos`)
          );
          if (vidResp.ok) {
            const vidData = await vidResp.json();
            const vidCandidates = [
              ...(Array.isArray(vidData.songs) ? (vidData.songs as YouTubeResultItem[]) : []),
              ...(Array.isArray(vidData.videos) ? (vidData.videos as YouTubeResultItem[]) : []),
            ];
            replacement = pickBestCandidate(vidCandidates);
          }
        }

        if (!replacement?.videoId) {
          showToast('Smart Replace could not find another working stream.');
          return false;
        }

        tried.add(replacement.videoId);
        const healedTrack: Track = {
          ...failedTrack,
          youtubeVideoId: replacement.videoId,
          duration: replacement.durationSec || failedTrack.duration,
          coverUrl: replacement.thumbnail || failedTrack.coverUrl,
          formatLabel: replacement.isVideo
            ? 'Video Music · Smart Replace'
            : 'Official Audio · Smart Replace',
        };

        // Permanently heal this track's YouTube ID in library & saved playlists
        setYoutubeTracks((prev) => {
          const idx = prev.findIndex((x) => x.id === failedTrack.id);
          if (idx === -1) return [healedTrack, ...prev];
          const next = [...prev];
          next[idx] = { ...next[idx], ...healedTrack };
          return next;
        });

        await playTrackById(failedTrack.id, 0, true, healedTrack);
        showToast(
          replacement.isVideo
            ? `Smart Replace recovered "${failedTrack.title}" (Video Music fallback).`
            : `Smart Replace recovered "${failedTrack.title}" with Official Audio.`
        );
        return true;
      } catch {
        showToast('Smart Replace failed — try another track.');
        return false;
      } finally {
        smartReplacingRef.current.delete(failedTrack.id);
      }
    },
    [bitChordPrefs.smartReplaceEnabled, isOnline, effectiveOfflineMode, playTrackById, showToast]
  );

  // Keep latest callbacks in refs for stable YouTube & Native Media3 subscriptions
  const ytHandlersRef = useRef({
    stopAtTrackEnd,
    repeatMode,
    queueIds,
    currentTrackId,
    shuffle,
    automixBeta,
    crossfadeSec: settings.crossfadeSec,
    trackMap,
    playTrackById,
    smartReplaceTrack,
    handleNext,
    handlePrev,
    handleTogglePlay,
    handleSeek,
    showToast,
  });
  ytHandlersRef.current = {
    stopAtTrackEnd,
    repeatMode,
    queueIds,
    currentTrackId,
    shuffle,
    automixBeta,
    crossfadeSec: settings.crossfadeSec,
    trackMap,
    playTrackById,
    smartReplaceTrack,
    handleNext,
    handlePrev,
    handleTogglePlay,
    handleSeek,
    showToast,
  };

  // Full Web Media Session API (Windows Media Overlay + Mobile Browser Lock-Screen & Notification Player)
  useEffect(() => {
    if (hasNativeAndroidEngine() || typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || 'APU Music',
        artwork: currentTrack.coverUrl
          ? [
              { src: currentTrack.coverUrl, sizes: '256x256', type: 'image/jpeg' },
              { src: currentTrack.coverUrl, sizes: '512x512', type: 'image/jpeg' },
            ]
          : [],
      });
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      navigator.mediaSession.setActionHandler('play', () => {
        void ytHandlersRef.current.handleTogglePlay();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        void ytHandlersRef.current.handleTogglePlay();
      });
      navigator.mediaSession.setActionHandler('nexttrack', () => {
        ytHandlersRef.current.handleNext();
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => {
        ytHandlersRef.current.handlePrev();
      });
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          ytHandlersRef.current.handleSeek(details.seekTime);
        }
      });
    } catch {
      // Ignore browsers that partially implement MediaSession
    }
  }, [currentTrack.title, currentTrack.artist, currentTrack.album, currentTrack.coverUrl, isPlaying]);

  // Subscribe to Native Android Media3 ExoPlayer events (lock screen controls, screen-off track advance, AutoMix status, progress, errors)
  useEffect(() => {
    if (!hasNativeAndroidEngine()) return;
    return subscribeNativeEvents({
      onPlaybackUpdate: (ev) => {
        if (!loadedNativeTrackIdRef.current && !ev.trackId) return;
        if (ev.trackId && ev.trackId !== loadedNativeTrackIdRef.current) {
          loadedNativeTrackIdRef.current = ev.trackId;
          setCurrentTrackId(ev.trackId);
          lastRenderedTimeRef.current = -1;
        }
        setIsPlaying(ev.isPlaying);
        if (ev.durationSec > 1) setDuration(ev.durationSec);
        if (
          ev.positionSec >= 0 &&
          (Math.abs(ev.positionSec - lastRenderedTimeRef.current) >= 0.45 || ev.positionSec < 0.5)
        ) {
          lastRenderedTimeRef.current = ev.positionSec;
          setCurrentTime(ev.positionSec);
        }
        updateAutoMixStatus({
          active: Boolean(ev.autoMixActive),
          phase: ev.autoMixPhase || '',
          nextTitle: ev.autoMixNextTitle || '',
        });
      },
      onTrackChanged: (trackId) => {
        if (!trackId) return;
        loadedNativeTrackIdRef.current = trackId;
        lastRenderedTimeRef.current = 0;
        playSessionRef.current += 1;
        setCurrentTrackId(trackId);
        setCurrentTime(0);
        setIsPlaying(true);
      },
      onTrackEnded: () => {
        if (!loadedNativeTrackIdRef.current) return;
        const h = ytHandlersRef.current;
        if (h.stopAtTrackEnd) {
          setStopAtTrackEnd(false);
          setIsPlaying(false);
          h.showToast('Sleep timer paused playback at end of track.');
          return;
        }
        if (h.repeatMode === 'one') {
          void h.playTrackById(h.currentTrackId, 0, true);
        } else {
          h.handleNext();
        }
      },
      onMediaNext: () => {
        ytHandlersRef.current.handleNext();
      },
      onMediaPrev: () => {
        ytHandlersRef.current.handlePrev();
      },
      onPlaybackError: (failedTrackId, message) => {
        setIsPlaying(false);
        const h = ytHandlersRef.current;
        const targetId = failedTrackId || loadedNativeTrackIdRef.current || h.currentTrackId;
        const failedTrack = targetId ? h.trackMap.get(targetId) : undefined;
        if (failedTrack && failedTrack.source === 'youtube') {
          void h.smartReplaceTrack(failedTrack).then((recovered) => {
            if (!recovered) {
              h.showToast(`Stream error: ${message}`);
            }
          });
          return;
        }
        h.showToast(`Stream error: ${message}`);
      },
      onDownloadProgress: (id, percent) => {
        if (!id) return;
        setDownloadProgressById((prev) => ({
          ...prev,
          [id]: Math.max(0, Math.min(100, Math.round(percent))),
        }));
      },
      onUpdateDownloadProgress: (percent) => {
        const clamped = Math.max(0, Math.min(100, Math.round(percent)));
        setUpdateDownloadProgress(clamped);
        if (clamped < 100) {
          setIsUpdatingApp(true);
          setUpdatePhase('downloading');
          setUpdateStatusMessage(`Downloading update (${clamped}%)...`);
        } else {
          const ver = latestReleaseRef.current?.version;
          if (ver) setCachedUpdateVersion(ver);
        }
      },
      onUpdateInstallStatus: (status, message) => {
        if (updateInstallSettleTimerRef.current !== null) {
          window.clearTimeout(updateInstallSettleTimerRef.current);
          updateInstallSettleTimerRef.current = null;
        }
        const ver = latestReleaseRef.current?.version || null;

        if (status === 'resuming' || status === 'downloading') {
          setIsUpdatingApp(true);
          setUpdatePhase('downloading');
          setUpdateStatusMessage(message || 'Downloading update...');
        } else if (status === 'verifying') {
          setIsUpdatingApp(true);
          setUpdatePhase('verifying');
          setUpdateStatusMessage(message || 'Verifying APK package...');
        } else if (status === 'installing' || status === 'prompting') {
          setIsUpdatingApp(false);
          setUpdateDownloadProgress(100);
          if (ver) setCachedUpdateVersion(ver);
          setUpdatePhase('installing');
          setUpdateStatusMessage(message || 'Opening Android installer...');
          // If the system installer stays open or is dismissed without callback, settle cleanly to 'ready'
          // so the user sees an instant one-tap "Install Now" button (zero re-download!).
          updateInstallSettleTimerRef.current = window.setTimeout(() => {
            setUpdatePhase((prev) => (prev === 'installing' ? 'ready' : prev));
            updateInstallSettleTimerRef.current = null;
          }, 6000);
        } else if (status === 'ready' || status === 'cancelled') {
          setIsUpdatingApp(false);
          setUpdateDownloadProgress(null);
          if (ver) setCachedUpdateVersion(ver);
          setUpdatePhase('ready');
          setUpdateStatusMessage(message || 'Update downloaded. Tap Install Now anytime.');
        } else if (status === 'needs_permission') {
          setIsUpdatingApp(false);
          setUpdateDownloadProgress(null);
          setUpdatePhase('needs_permission');
          setUpdateStatusMessage(
            message || "Allow 'Install unknown apps' in Android Settings — update resumes automatically."
          );
        } else if (status === 'success') {
          setIsUpdatingApp(false);
          setUpdateDownloadProgress(null);
          setUpdatePhase('idle');
          setUpdateStatusMessage(null);
        } else if (status === 'error' || status === 'conflict') {
          setIsUpdatingApp(false);
          setUpdateDownloadProgress(null);
          setUpdatePhase('error');
          setUpdateStatusMessage(message || 'Update installation failed. Tap Retry Update.');
        }

        if (message && status !== 'downloading' && status !== 'verifying') {
          ytHandlersRef.current.showToast(message);
        }
      },
    });
  }, [updateAutoMixStatus]);

  // Pre-warm the YouTube IFrame engine on web browsers only (Native Android APK uses Media3 ExoPlayer directly)
  useEffect(() => {
    if (isOnline && !effectiveOfflineMode && !hasNativeAndroidEngine()) {
      youtubeEngine.preload();
    }
  }, [isOnline, effectiveOfflineMode]);

  useEffect(() => {
    const unsubState = youtubeEngine.subscribeState((ev) => {
      if (!loadedYtTrackIdRef.current) return;
      if (ev.state === 'playing') {
        setIsPlaying(true);
      } else if (ev.state === 'paused') {
        setIsPlaying(false);
      } else if (ev.state === 'blocked') {
        setIsPlaying(false);
        ytHandlersRef.current.showToast('Tap Play once more to start audio on mobile.');
      } else if (ev.state === 'error') {
        setIsPlaying(false);
        const h = ytHandlersRef.current;
        const activeId = loadedYtTrackIdRef.current;
        const failedTrack = h.trackMap.get(activeId);
        // Smart Replace Auto-Recovery: tries Official Studio Audio first, falls back to Video Music only if unavailable
        if (failedTrack) {
          void h.smartReplaceTrack(failedTrack).then((recovered) => {
            if (!recovered) {
              h.showToast('This stream is unavailable — try another track.');
            }
          });
          return;
        }
        h.showToast('This stream is unavailable — try another result.');
      } else if (ev.state === 'ended') {
        const h = ytHandlersRef.current;
        if (h.stopAtTrackEnd) {
          setStopAtTrackEnd(false);
          setIsPlaying(false);
          h.showToast('Sleep timer paused playback at end of track.');
          return;
        }
        if (h.repeatMode === 'one') {
          void h.playTrackById(h.currentTrackId, 0, true);
          return;
        }
        if (h.repeatMode === 'all' || h.queueIds.indexOf(h.currentTrackId) < h.queueIds.length - 1) {
          h.handleNext();
        } else {
          setIsPlaying(false);
        }
      }
    });

    const unsubTime = youtubeEngine.subscribeTime((t, d) => {
      if (!loadedYtTrackIdRef.current) return;
      if (Math.abs(t - lastRenderedTimeRef.current) >= 0.45 || t < 0.5) {
        lastRenderedTimeRef.current = t;
        setCurrentTime(t);
      }
      if (d > 0) setDuration(d);

      // Web / Windows YouTube AutoMix smooth fade-out & seamless transition
      const h = ytHandlersRef.current;
      const windowSec = Math.max(4, h.crossfadeSec || 6);
      const remaining = d - t;
      if (
        h.automixBeta &&
        d > 16 &&
        !h.stopAtTrackEnd &&
        h.repeatMode !== 'one' &&
        remaining > 0 &&
        remaining <= windowSec
      ) {
        const idx = h.queueIds.indexOf(h.currentTrackId);
        const hasNext = h.repeatMode === 'all' || (idx >= 0 && idx < h.queueIds.length - 1);
        if (hasNext && h.queueIds.length > 0) {
          const nextId = h.queueIds[(idx + 1) % h.queueIds.length];
          const nextTrack = nextId ? trackMap.get(nextId) : undefined;
          const frac = Math.max(0, Math.min(1, remaining / windowSec));
          const gain = Math.max(0.08, Math.cos((1 - frac) * Math.PI * 0.46));
          youtubeEngine.setFadeMultiplier(gain);
          updateAutoMixStatus({
            active: true,
            phase: 'out',
            nextTitle: nextTrack?.title || 'Next Track',
          });

          if (remaining <= 1.15 && autoMixTriggeredTrackRef.current !== h.currentTrackId) {
            autoMixTriggeredTrackRef.current = h.currentTrackId;
            const incomingTitle = nextTrack?.title || 'Next Track';
            const incomingEngine: 'youtube' | 'audio' =
              nextTrack?.source === 'youtube' ? 'youtube' : 'audio';
            h.handleNext();
            startWebAutoMixFadeIn(incomingTitle, incomingEngine);
          }
          return;
        }
      }

      if (autoMixStatusRef.current.active && autoMixStatusRef.current.phase === 'out') {
        youtubeEngine.setFadeMultiplier(1);
        updateAutoMixStatus({ active: false, phase: '', nextTitle: '' });
      }
    });

    return () => {
      unsubState();
      unsubTime();
    };
  }, [trackMap, startWebAutoMixFadeIn, updateAutoMixStatus]);

  // Wire HTML5 audio timeupdate & ended events (plus AutoMix smooth equal-power transition & End-of-Track Sleep Timer)
  useEffect(() => {
    const el = audioEngine.ensureAudioElement();

    const onTimeUpdate = () => {
      if (loadedYtTrackIdRef.current) return;
      const t = el.currentTime || 0;
      const d = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : currentTrack.duration;
      if (Math.abs(t - lastRenderedTimeRef.current) >= 0.45 || t < 0.5) {
        lastRenderedTimeRef.current = t;
        setCurrentTime(t);
      }
      setDuration(d);

      // Smooth AutoMix / Gapless Crossfade equal-power volume ramp + BPM tempo glide near end of track
      const activeWindow = automixBeta
        ? Math.max(4, settings.crossfadeSec || 6)
        : settings.crossfadeSec;
      const remaining = d - t;
      const idx = queueIds.indexOf(currentTrack.id);
      const hasNext =
        !stopAtTrackEnd &&
        repeatMode !== 'one' &&
        queueIds.length > 0 &&
        (repeatMode === 'all' || (idx >= 0 && idx < queueIds.length - 1));

      if (activeWindow > 0 && d > 12 && hasNext && remaining <= activeWindow && remaining > 0) {
        const remainingFrac = Math.max(0, Math.min(1, remaining / activeWindow));
        const ratio = Math.max(0.08, Math.cos((1 - remainingFrac) * Math.PI * 0.46));
        audioEngine.setFadeMultiplier(ratio);

        const nextId = queueIds[(idx + 1) % Math.max(1, queueIds.length)];
        const nextTrack = nextId ? trackMap.get(nextId) : undefined;

        if (automixBeta) {
          updateAutoMixStatus({
            active: true,
            phase: 'out',
            nextTitle: nextTrack?.title || 'Next Track',
          });
          if (currentTrack.bpm > 0 && nextTrack && nextTrack.bpm > 0) {
            const targetRatio = Math.max(0.88, Math.min(1.12, nextTrack.bpm / currentTrack.bpm));
            const glideProgress = 1 - remainingFrac;
            audioEngine.applyAutomixTempoRatio(1 + (targetRatio - 1) * glideProgress);
          }
          if (remaining <= 0.8 && autoMixTriggeredTrackRef.current !== currentTrack.id) {
            autoMixTriggeredTrackRef.current = currentTrack.id;
            audioEngine.applyAutomixTempoRatio(1);
            const incomingTitle = nextTrack?.title || 'Next Track';
            const incomingEngine: 'youtube' | 'audio' =
              nextTrack?.source === 'youtube' ? 'youtube' : 'audio';
            handleNext();
            startWebAutoMixFadeIn(incomingTitle, incomingEngine);
          }
        }
      } else {
        audioEngine.applyAutomixTempoRatio(1);
        if (autoMixStatusRef.current.active && autoMixStatusRef.current.phase === 'out') {
          updateAutoMixStatus({ active: false, phase: '', nextTitle: '' });
        }
        if (
          autoMixFadeInRafRef.current === null &&
          (sleepRemainingSec === null || sleepRemainingSec > 10)
        ) {
          audioEngine.setFadeMultiplier(1);
        }
      }
    };

    const onEnded = () => {
      if (loadedYtTrackIdRef.current) return;
      audioEngine.applyAutomixTempoRatio(1);
      if (stopAtTrackEnd) {
        setStopAtTrackEnd(false);
        setIsPlaying(false);
        showToast('Sleep timer paused playback at end of track.');
        return;
      }
      if (repeatMode === 'one') {
        void playTrackById(currentTrack.id, 0, true);
        return;
      }
      if (repeatMode === 'all' || queueIds.indexOf(currentTrack.id) < queueIds.length - 1) {
        handleNext();
      } else {
        setIsPlaying(false);
      }
    };

    el.addEventListener('timeupdate', onTimeUpdate);
    el.addEventListener('ended', onEnded);
    return () => {
      el.removeEventListener('timeupdate', onTimeUpdate);
      el.removeEventListener('ended', onEnded);
    };
  }, [
    currentTrack.duration,
    currentTrack.id,
    currentTrack.bpm,
    settings.crossfadeSec,
    automixBeta,
    sleepRemainingSec,
    stopAtTrackEnd,
    repeatMode,
    queueIds,
    trackMap,
    playTrackById,
    handleNext,
    showToast,
    startWebAutoMixFadeIn,
    updateAutoMixStatus,
  ]);

  // Listening History & ListenBrainz Auto-Scrobbler (triggers once per play session after 25s or 45%)
  useEffect(() => {
    if (!isPlaying) return;
    const threshold = Math.min(25, Math.max(8, duration * 0.45));
    if (currentTime < threshold) return;

    const sessionKey = `${currentTrack.id}-${playSessionRef.current}`;
    if (scrobbledSessionRef.current === sessionKey) return;
    scrobbledSessionRef.current = sessionKey;

    const entryId = `scr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const sourceKind: 'studio' | 'local' | 'youtube' =
      currentTrack.source === 'youtube'
        ? 'youtube'
        : currentTrack.isLocalImport
        ? 'local'
        : 'studio';

    const newEntry: ScrobbleEntry = {
      id: entryId,
      trackId: currentTrack.id,
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album,
      coverUrl: currentTrack.coverUrl,
      playedAt: Date.now(),
      source: sourceKind,
      scrobbledToListenBrainz: false,
    };

    setScrobbleHistory((prev) => [newEntry, ...prev].slice(0, 100));

    if (autoScrobbleEnabled && listenBrainzToken && isOnline) {
      void fetch(apiUrl('/api/scrobble/listenbrainz'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: listenBrainzToken,
          artist: currentTrack.artist,
          track: currentTrack.title,
          album: currentTrack.album,
        }),
      })
        .then((r) => {
          if (r.ok) {
            setScrobbleHistory((prev) =>
              prev.map((item) =>
                item.id === entryId ? { ...item, scrobbledToListenBrainz: true } : item
              )
            );
          }
        })
        .catch(() => {
          // Local history remains safely recorded even if remote scrobble is unreachable
        });
    }
  }, [
    isPlaying,
    currentTime,
    duration,
    currentTrack,
    autoScrobbleEnabled,
    listenBrainzToken,
    isOnline,
  ]);

  // Sleep Timer countdown interval with smooth 10-second audio fade-out across both engines
  useEffect(() => {
    if (sleepRemainingSec === null) return;
    const id = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          audioEngine.ensureAudioElement().pause();
          youtubeEngine.pause();
          setIsPlaying(false);
          audioEngine.setFadeMultiplier(1);
          youtubeEngine.setVolume(muted ? 0 : volume);
          showToast('Sleep timer completed — playback paused.');
          return null;
        }
        const next = prev - 1;
        if (sleepFadeOut && next <= 10) {
          const mult = Math.max(0.05, next / 10);
          audioEngine.setFadeMultiplier(mult);
          youtubeEngine.setVolume((muted ? 0 : volume) * mult);
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepRemainingSec, sleepFadeOut, muted, volume, showToast]);

  // Offline Download & Cache Management (embeds real Album Art, Artist & Album metadata across Android & Web)
  const handleToggleDownload = useCallback(
    async (trackId: string, qualityOverride?: AudioQualityTier, forceRedownload = false) => {
      const target = trackMap.get(trackId);
      if (!target) {
        showToast('Track metadata not ready yet — please try again.');
        return;
      }

      if (target.localUri && !target.youtubeVideoId) {
        showToast(`"${target.title}" is already stored on your device.`);
        return;
      }

      const chosenQuality: AudioQualityTier = qualityOverride || bitChordPrefs.downloadQuality;
      const qualityLabel =
        chosenQuality === 'lossless'
          ? 'Lossless'
          : chosenQuality === 'high'
          ? 'High (256 kbps)'
          : chosenQuality === 'medium'
          ? 'Medium (160 kbps)'
          : 'Low (96 kbps)';

      const cleanTitle = target.title.trim() || 'Unknown Track';
      const cleanArtist = target.artist.trim() || 'Unknown Artist';
      const cleanAlbum = normalizeDownloadAlbum(target.album, cleanTitle);

      // 1. Native Android APK YouTube download (M4A remux + embedded MP4 iTunes tags + cover art + Music/APU Music export)
      if (target.source === 'youtube' && hasNativeAndroidEngine()) {
        if (!target.youtubeVideoId) {
          showToast('Missing video source for this track.');
          return;
        }
        if (nativeDownloadedIds.has(trackId) && !forceRedownload) {
          await nativeDeleteDownload(trackId);
          await refreshOfflineVault();
          setDownloadQualityByTrackId((prev) => {
            const next = { ...prev };
            delete next[trackId];
            return next;
          });
          setSettings((prev) => ({
            ...prev,
            downloadedTrackIds: prev.downloadedTrackIds.filter((id) => id !== trackId),
          }));
          showToast(`Removed "${cleanTitle}" from offline storage.`);
          return;
        }

        setDownloadingIds((prev) => new Set(prev).add(trackId));
        setDownloadProgressById((prev) => ({ ...prev, [trackId]: 4 }));
        showToast(`Downloading "${cleanTitle}" with album art & tags...`);
        try {
          await nativeDownloadTrack({
            id: target.id,
            videoId: target.youtubeVideoId,
            title: cleanTitle,
            artist: cleanArtist,
            album: cleanAlbum,
            coverUrl: target.coverUrl,
            durationSec: target.duration,
            quality: chosenQuality,
          });
          setDownloadQualityByTrackId((prev) => ({ ...prev, [trackId]: chosenQuality }));
          await refreshOfflineVault();
          setSettings((prev) => ({
            ...prev,
            downloadedTrackIds: Array.from(new Set([...prev.downloadedTrackIds, trackId])),
          }));
          showToast(`Saved "${cleanTitle}" (${qualityLabel}) with cover art, artist & album.`);
        } catch (err) {
          showToast(
            err instanceof Error
              ? err.message
              : 'Download failed — please check your internet connection and retry.'
          );
        } finally {
          setDownloadingIds((prev) => {
            const next = new Set(prev);
            next.delete(trackId);
            return next;
          });
          setDownloadProgressById((prev) => {
            const next = { ...prev };
            delete next[trackId];
            return next;
          });
        }
        return;
      }

      // 2. Web / Browser remove existing download
      if (downloadedIds.has(trackId) && !forceRedownload) {
        if (target.isLocalImport) {
          await deleteImportedTrack(trackId);
          showToast(`Removed imported track "${cleanTitle}".`);
        } else {
          await removeOfflineAudioBlob(trackId);
          showToast(`Removed "${cleanTitle}" from offline vault.`);
        }
        setDownloadQualityByTrackId((prev) => {
          const next = { ...prev };
          delete next[trackId];
          return next;
        });
        await refreshOfflineVault();
        setSettings((prev) => ({
          ...prev,
          downloadedTrackIds: prev.downloadedTrackIds.filter((id) => id !== trackId),
        }));
        return;
      }

      // 3. Web / Browser download with embedded Album Art, Artist Name & Album Name
      setDownloadingIds((prev) => new Set(prev).add(trackId));
      setDownloadProgressById((prev) => ({ ...prev, [trackId]: 5 }));
      showToast(`Preparing "${cleanTitle}" with album art & metadata...`);
      try {
        let taggedBlob: Blob | null = null;
        let fileExt = '.m4a';

        // Fetch square cover art (CORS-safe via proxy) in parallel
        const coverPromise = fetchSquareCoverJpeg(target.coverUrl, target.youtubeVideoId);

        if (target.source === 'youtube' && target.youtubeVideoId) {
          const resp = await fetch(
            apiUrl(
              `/api/youtube/download?videoId=${encodeURIComponent(
                target.youtubeVideoId
              )}&quality=${encodeURIComponent(chosenQuality)}`
            )
          );
          if (!resp.ok) {
            let errMsg = `Download unavailable (HTTP ${resp.status}).`;
            try {
              const errJson = (await resp.json()) as { error?: string };
              if (errJson.error) errMsg = errJson.error;
            } catch {
              // ignore non-json
            }
            throw new Error(errMsg);
          }

          const formatHint = resp.headers.get('X-Audio-Format') || 'm4a';
          const contentLength = Number(resp.headers.get('Content-Length') || '0');
          const chunks: Uint8Array[] = [];
          let received = 0;

          if (resp.body) {
            const reader = resp.body.getReader();
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value) {
                chunks.push(value);
                received += value.byteLength;
                if (contentLength > 0) {
                  const pct = Math.min(84, Math.max(8, Math.round((received / contentLength) * 84)));
                  setDownloadProgressById((prev) => ({ ...prev, [trackId]: pct }));
                }
              }
            }
          } else {
            const buf = new Uint8Array(await resp.arrayBuffer());
            chunks.push(buf);
            received = buf.byteLength;
          }

          if (received < 4096) {
            throw new Error('Downloaded audio stream was empty.');
          }

          const merged = new Uint8Array(received);
          let off = 0;
          for (const c of chunks) {
            merged.set(c, off);
            off += c.byteLength;
          }

          setDownloadProgressById((prev) => ({ ...prev, [trackId]: 90 }));
          const { jpegBytes } = await coverPromise;

          if (formatHint === 'webm') {
            fileExt = '.webm';
            taggedBlob = new Blob([merged], { type: 'audio/webm' });
          } else {
            fileExt = '.m4a';
            taggedBlob = embedM4aMetadata(merged.buffer, {
              title: cleanTitle,
              artist: cleanArtist,
              album: cleanAlbum,
              coverBytes: jpegBytes,
            });
          }
        } else {
          // Local / built-in studio track -> embed RIFF LIST/INFO + ID3v2.3 Title, Artist, Album & Album Art
          setDownloadProgressById((prev) => ({ ...prev, [trackId]: 45 }));
          const rawWav = synthesizeTrackWav(target);
          const rawBuf = await rawWav.arrayBuffer();
          setDownloadProgressById((prev) => ({ ...prev, [trackId]: 88 }));
          const { jpegBytes } = await coverPromise;
          fileExt = '.wav';
          taggedBlob = embedWavMetadata(rawBuf, {
            title: cleanTitle,
            artist: cleanArtist,
            album: cleanAlbum,
            coverBytes: jpegBytes,
          });
        }

        setDownloadProgressById((prev) => ({ ...prev, [trackId]: 97 }));
        await saveOfflineAudioBlob(trackId, taggedBlob);
        triggerBrowserFileDownload(
          taggedBlob,
          sanitizeDownloadFilename(cleanArtist, cleanTitle, fileExt)
        );
        setDownloadQualityByTrackId((prev) => ({ ...prev, [trackId]: chosenQuality }));
        await refreshOfflineVault();
        setSettings((prev) => ({
          ...prev,
          downloadedTrackIds: Array.from(new Set([...prev.downloadedTrackIds, trackId])),
        }));
        showToast(`Downloaded "${cleanTitle}" (${qualityLabel}) with album art, artist & album.`);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Download failed — please try again.'
        );
      } finally {
        setDownloadingIds((prev) => {
          const next = new Set(prev);
          next.delete(trackId);
          return next;
        });
        setDownloadProgressById((prev) => {
          const next = { ...prev };
          delete next[trackId];
          return next;
        });
      }
    },
    [trackMap, downloadedIds, nativeDownloadedIds, bitChordPrefs.downloadQuality, refreshOfflineVault, showToast]
  );

  const handleDownloadTracksBatch = useCallback(
    async (trackIds: string[]) => {
      setIsBatchDownloading(true);
      try {
        let added = 0;
        const downloadableIds: string[] = [];
        for (const id of trackIds) {
          const t = trackMap.get(id);
          if (!t || downloadedIds.has(id)) continue;
          if (t.source === 'youtube') {
            if (hasNativeAndroidEngine() && t.youtubeVideoId) {
              try {
                await nativeDownloadTrack({
                  id: t.id,
                  videoId: t.youtubeVideoId,
                  title: t.title,
                  artist: t.artist,
                  album: t.album,
                  coverUrl: t.coverUrl,
                  durationSec: t.duration,
                  quality: bitChordPrefs.downloadQuality,
                });
                downloadableIds.push(id);
                added++;
              } catch {
                // skip failed item
              }
            }
            continue;
          }
          const blob = synthesizeTrackWav(t);
          await saveOfflineAudioBlob(id, blob);
          downloadableIds.push(id);
          added++;
        }
        await refreshOfflineVault();
        setSettings((prev) => ({
          ...prev,
          downloadedTrackIds: Array.from(new Set([...prev.downloadedTrackIds, ...downloadableIds])),
        }));
        showToast(
          added > 0
            ? `Saved ${added} tracks to offline vault.`
            : 'All offline-eligible tracks in this selection are already cached.'
        );
      } finally {
        setIsBatchDownloading(false);
      }
    },
    [trackMap, downloadedIds, bitChordPrefs.downloadQuality, refreshOfflineVault, showToast]
  );

  const handleClearOfflineVault = useCallback(async () => {
    for (const id of Array.from(downloadedIds)) {
      if (nativeDownloadedIds.has(id)) {
        await nativeDeleteDownload(id);
        continue;
      }
      const t = trackMap.get(id);
      if (t && !t.isLocalImport) {
        await removeOfflineAudioBlob(id);
      }
    }
    await refreshOfflineVault();
    setSettings((prev) => ({ ...prev, downloadedTrackIds: [] }));
    showToast('Cleared cached offline tracks.');
  }, [downloadedIds, nativeDownloadedIds, trackMap, refreshOfflineVault, showToast]);

  const handleScanPhoneMusic = useCallback(async () => {
    if (!hasNativeAndroidEngine()) {
      showToast('Phone storage scanning is available in the APU Music Android APK.');
      return;
    }
    try {
      const scanned = await nativeScanLocalMusic();
      const mapped: Track[] = scanned.map((item, idx) => ({
        id: item.id,
        title: item.title,
        artist: item.artist,
        album: item.album,
        duration: item.durationSec,
        coverUrl: INITIAL_TRACKS[idx % INITIAL_TRACKS.length].coverUrl,
        accentHex: '#fa2d48',
        accentRgb: '250, 45, 72',
        genre: 'Phone Music',
        mood: 'Local Storage',
        bpm: 100,
        energy: 0.65,
        formatLabel: item.mimeType.replace('audio/', '').toUpperCase(),
        replayGainDb: 0,
        lyrics: [],
        source: 'local',
        localUri: item.localUri,
        isLocalImport: true,
        sizeMb: Number((item.sizeBytes / (1024 * 1024)).toFixed(1)),
      }));
      setDeviceLocalTracks(mapped);
      showToast(
        mapped.length > 0
          ? `Found ${mapped.length} songs on your phone storage.`
          : 'No local audio files found in phone storage.'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Allow Audio permission to scan phone music.');
    }
  }, [showToast]);

  const handleImportLocalFiles = useCallback(
    async (files: FileList) => {
      let count = 0;
      for (const file of Array.from(files)) {
        const cleanTitle = file.name.replace(/\.[^/.]+$/, '').slice(0, 80);
        const id = `loc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        // Probe audio duration quickly
        const tempUrl = URL.createObjectURL(file);
        const probedDuration = await new Promise<number>((resolve) => {
          const a = new Audio();
          a.preload = 'metadata';
          a.onloadedmetadata = () => {
            resolve(Number.isFinite(a.duration) && a.duration > 1 ? Math.round(a.duration) : 180);
            URL.revokeObjectURL(tempUrl);
          };
          a.onerror = () => {
            resolve(180);
            URL.revokeObjectURL(tempUrl);
          };
          a.src = tempUrl;
        });

        const importedTrack: Track = {
          id,
          title: cleanTitle || 'Local Audio Track',
          artist: 'Local Library',
          album: 'Imported Offline',
          duration: probedDuration,
          coverUrl: INITIAL_TRACKS[count % INITIAL_TRACKS.length].coverUrl,
          accentHex: '#fa243c',
          accentRgb: '250, 36, 60',
          genre: 'Local File',
          mood: 'Personal Library',
          bpm: 100,
          energy: 0.6,
          formatLabel: file.type ? file.type.replace('audio/', '').toUpperCase() : 'LOCAL AUDIO',
          replayGainDb: 0,
          sizeMb: Number((file.size / (1024 * 1024)).toFixed(1)),
          lyrics: [],
          isLocalImport: true,
        };
        await saveImportedTrack(importedTrack, file);
        count++;
      }
      await refreshOfflineVault();
      showToast(`Imported ${count} local audio file${count > 1 ? 's' : ''} into your offline vault.`);
    },
    [refreshOfflineVault, showToast]
  );

  // Firebase Auth & Cloud Sync Subscription
  const flushOfflineSyncQueue = useCallback(
    async (activeUser?: User | null) => {
      const targetUser = activeUser ?? user;
      if (!targetUser || !navigator.onLine) return;
      setIsSyncing(true);
      try {
        const queued = await getOfflineSyncQueue();
        for (const item of queued) {
          if (item.type === 'settings') {
            await saveUserSyncProfile(
              targetUser.uid,
              targetUser.displayName || 'APU Listener',
              targetUser.photoURL || '',
              item.payload as UserSyncSettings
            );
          } else if (item.type === 'playlist_save') {
            await saveUserPlaylistToCloud(targetUser.uid, item.payload as UserPlaylist);
          } else if (item.type === 'playlist_delete') {
            await deleteUserPlaylistFromCloud(targetUser.uid, String(item.payload));
          }
          await clearOfflineSyncItem(item.id);
        }
        // Also ensure latest settings are synced
        await saveUserSyncProfile(
          targetUser.uid,
          targetUser.displayName || 'APU Listener',
          targetUser.photoURL || '',
          settings
        );
        setLastSyncedAt(Date.now());
        const remaining = await getOfflineSyncQueue();
        setPendingSyncCount(remaining.length);
      } catch (err) {
        console.error('Sync flush notice:', err);
      } finally {
        setIsSyncing(false);
      }
    },
    [user, settings]
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setFirebaseUser(u);
      setAuthReady(true);
      if (u && navigator.onLine) {
        try {
          const [remoteSettings, remotePlaylists] = await Promise.all([
            loadUserSyncProfile(u.uid),
            loadUserPlaylistsFromCloud(u.uid),
          ]);
          if (remoteSettings) {
            const explicitLocalTheme = (() => {
              try {
                const v = localStorage.getItem(LOCAL_THEME_KEY);
                return v === 'light' || v === 'dark' ? (v as ThemeMode) : null;
              } catch {
                return null;
              }
            })();
            setSettings((prev) => ({
              ...prev,
              ...remoteSettings,
              theme: explicitLocalTheme ?? remoteSettings.theme ?? prev.theme,
            }));
          } else {
            await saveUserSyncProfile(
              u.uid,
              u.displayName || 'APU Listener',
              u.photoURL || '',
              loadLocalSettings()
            );
          }
          if (remotePlaylists.length > 0) {
            setPlaylists(remotePlaylists);
          }
          setLastSyncedAt(Date.now());
        } catch (err) {
          console.error('Initial cloud hydrate warning:', err);
        }
      }
    });
    return unsub;
  }, []);

  // Auto-flush offline sync queue when reconnecting to the network
  useEffect(() => {
    if (isOnline && user && pendingSyncCount > 0) {
      void flushOfflineSyncQueue(user);
      showToast('Back online — synced queued offline changes to cloud.');
    }
  }, [isOnline, user, pendingSyncCount, flushOfflineSyncQueue, showToast]);

  // Subscribe to user's devices when signed in for Seamless Device Switching
  useEffect(() => {
    if (!authReady || !user) {
      setDevices([]);
      return;
    }
    return subscribeUserDevices(user.uid, (devs) => setDevices(devs));
  }, [authReady, user]);

  // Debounced cloud sync whenever settings mutate (or queue offline if disconnected!)
  useEffect(() => {
    if (!authReady || !user) return;
    if (settingsSyncTimerRef.current) window.clearTimeout(settingsSyncTimerRef.current);
    settingsSyncTimerRef.current = window.setTimeout(async () => {
      if (!navigator.onLine || settings.offlineMode) {
        await enqueueOfflineSync({
          id: 'settings-latest',
          type: 'settings',
          payload: settings,
          createdAt: Date.now(),
        });
        const q = await getOfflineSyncQueue();
        setPendingSyncCount(q.length);
        return;
      }
      try {
        await saveUserSyncProfile(
          user.uid,
          user.displayName || 'APU Listener',
          user.photoURL || '',
          settings
        );
        setLastSyncedAt(Date.now());
      } catch (err) {
        console.error('Debounced settings sync failed:', err);
      }
    }, 1500);

    return () => {
      if (settingsSyncTimerRef.current) window.clearTimeout(settingsSyncTimerRef.current);
    };
  }, [settings, authReady, user]);

  // Subscribe to active APU Jam room & messages
  useEffect(() => {
    if (!authReady || !user || !activeJamId) {
      setActiveJamRoom(null);
      setJamMessages([]);
      return;
    }

    const unsubRoom = subscribeJamRoom(
      activeJamId,
      (room) => {
        setActiveJamRoom(room);
        if (!room) {
          showToast(`Jam room ${activeJamId} not found.`);
          setActiveJamId(null);
          return;
        }
        // If we are a guest listener (not host), mirror host track & playback state!
        if (room.hostId !== user.uid && room.status === 'active') {
          isRemoteJamSyncRef.current = true;
          const drift = Math.abs(currentTime - room.positionSec);
          if (room.currentTrackId !== currentTrackId || drift > 3.5) {
            void playTrackById(room.currentTrackId, room.positionSec, room.isPlaying).finally(() => {
              isRemoteJamSyncRef.current = false;
            });
          } else {
            const el = audioEngine.ensureAudioElement();
            if (room.isPlaying && el.paused) {
              void el.play().then(() => setIsPlaying(true));
            } else if (!room.isPlaying && !el.paused) {
              el.pause();
              setIsPlaying(false);
            }
            isRemoteJamSyncRef.current = false;
          }
        }
      },
      (err) => {
        showToast(err.message || 'Could not join Jam room.');
      }
    );

    const unsubMsgs = subscribeJamMessages(activeJamId, (msgs) => setJamMessages(msgs));

    return () => {
      unsubRoom();
      unsubMsgs();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, user, activeJamId]);

  const handlePushCurrentDevice = useCallback(async () => {
    if (!user) return;
    await pushDeviceSession(user.uid, {
      deviceId: deviceInfo.deviceId,
      deviceName: deviceInfo.deviceName,
      platform: deviceInfo.platform,
      currentTrackId: currentTrack.id,
      currentTrackTitle: currentTrack.title,
      currentTrackArtist: currentTrack.artist,
      positionSec: currentTime,
      isPlaying,
      isActive: true,
    });
    setLastSyncedAt(Date.now());
    showToast('Pushed playback state to cloud for seamless handoff.');
  }, [user, deviceInfo, currentTrack, currentTime, isPlaying, showToast]);

  const handleHandoffFromDevice = useCallback(
    (dev: DeviceSession) => {
      void playTrackById(dev.currentTrackId, dev.positionSec, true);
      showToast(`Continuing "${dev.currentTrackTitle}" at ${fmtTime(dev.positionSec)} from ${dev.deviceName}.`);
    },
    [playTrackById, showToast]
  );

  const handleSavePlaylist = useCallback(
    async (playlist: UserPlaylist) => {
      setPlaylists((prev) => [playlist, ...prev.filter((p) => p.id !== playlist.id)]);
      if (user) {
        if (!navigator.onLine || settings.offlineMode) {
          await enqueueOfflineSync({
            id: `pl-${playlist.id}`,
            type: 'playlist_save',
            payload: playlist,
            createdAt: Date.now(),
          });
          const q = await getOfflineSyncQueue();
          setPendingSyncCount(q.length);
          showToast(`Saved "${playlist.name}" locally (queued for cloud sync).`);
        } else {
          await saveUserPlaylistToCloud(user.uid, playlist);
          setLastSyncedAt(Date.now());
          showToast(`Saved "${playlist.name}" to your library & cloud.`);
        }
      } else {
        showToast(`Saved "${playlist.name}" to your library.`);
      }
    },
    [user, settings.offlineMode, showToast]
  );

  const handleDeletePlaylist = useCallback(
    async (playlistId: string) => {
      setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      if (user) {
        if (!navigator.onLine || settings.offlineMode) {
          await enqueueOfflineSync({
            id: `pl-del-${playlistId}`,
            type: 'playlist_delete',
            payload: playlistId,
            createdAt: Date.now(),
          });
          const q = await getOfflineSyncQueue();
          setPendingSyncCount(q.length);
        } else {
          await deleteUserPlaylistFromCloud(user.uid, playlistId);
        }
      }
      showToast('Playlist removed.');
    },
    [user, settings.offlineMode, showToast]
  );

  const handleTogglePinPlaylist = useCallback(
    async (playlistId: string) => {
      nativeHaptic('light');
      let updatedPlaylist: UserPlaylist | null = null;
      let nextPinned = false;
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          nextPinned = !pl.isPinned;
          updatedPlaylist = {
            ...pl,
            isPinned: nextPinned,
            pinnedAt: nextPinned ? Date.now() : undefined,
          };
          return updatedPlaylist;
        })
      );
      if (updatedPlaylist && user && navigator.onLine && !settings.offlineMode) {
        void saveUserPlaylistToCloud(user.uid, updatedPlaylist).catch(() => {});
      }
      showToast(nextPinned ? 'Pinned to Home & top of Library.' : 'Unpinned playlist.');
    },
    [user, settings.offlineMode, showToast]
  );

  const handleToggleLike = useCallback(
    (trackId: string) => {
      let added = false;
      setSettings((prev) => {
        const exists = prev.likedTrackIds.includes(trackId);
        added = !exists;
        return {
          ...prev,
          likedTrackIds: exists
            ? prev.likedTrackIds.filter((id) => id !== trackId)
            : [...prev.likedTrackIds, trackId],
        };
      });
      if (added && bitChordPrefs.downloadLikedSongs && !downloadedIds.has(trackId)) {
        void handleToggleDownload(trackId, bitChordPrefs.downloadQuality);
      }
    },
    [bitChordPrefs.downloadLikedSongs, bitChordPrefs.downloadQuality, downloadedIds, handleToggleDownload]
  );

  const handleToggleFavoriteArtist = useCallback(
    (artist: Omit<FavoriteArtist, 'favoritedAt'>) => {
      const cleanName = artist.name.trim();
      if (!cleanName) return;
      const key = cleanName.toLowerCase();
      let isNowFavorited = false;
      setSettings((prev) => {
        const list = prev.favoriteArtists || [];
        const exists = list.some(
          (a) =>
            (artist.browseId && a.browseId === artist.browseId) ||
            a.name.trim().toLowerCase() === key
        );
        if (exists) {
          isNowFavorited = false;
          return {
            ...prev,
            favoriteArtists: list.filter(
              (a) =>
                !(
                  (artist.browseId && a.browseId === artist.browseId) ||
                  a.name.trim().toLowerCase() === key
                )
            ),
          };
        }
        isNowFavorited = true;
        const entry: FavoriteArtist = {
          id: artist.id || `art-${key.replace(/[^a-z0-9]+/g, '-')}`,
          browseId: artist.browseId,
          name: cleanName,
          thumbnail: artist.thumbnail || '',
          subscribers: artist.subscribers,
          favoritedAt: Date.now(),
        };
        return {
          ...prev,
          favoriteArtists: [entry, ...list].slice(0, 120),
        };
      });
      showToast(
        isNowFavorited
          ? `Added ${cleanName} to Favorite Artists.`
          : `Removed ${cleanName} from Favorite Artists.`
      );
    },
    [showToast]
  );

  const handleExecuteVoiceAction = useCallback(
    (res: VoiceActionResult) => {
      showToast(res.confirmation);
      switch (res.action) {
        case 'play':
          if (!isPlaying) void handleTogglePlay();
          setVoiceOpen(false);
          break;
        case 'pause':
          if (isPlaying) void handleTogglePlay();
          setVoiceOpen(false);
          break;
        case 'next':
          handleNext();
          setVoiceOpen(false);
          break;
        case 'previous':
          handlePrev();
          setVoiceOpen(false);
          break;
        case 'volume_up':
          setMuted(false);
          setVolume((v) => Math.min(1, Number((v + 0.15).toFixed(2))));
          break;
        case 'volume_down':
          setVolume((v) => Math.max(0.05, Number((v - 0.15).toFixed(2))));
          break;
        case 'mute':
          setMuted(true);
          break;
        case 'offline_on':
          setSettings((prev) => ({ ...prev, offlineMode: true }));
          setVoiceOpen(false);
          break;
        case 'offline_off':
          setSettings((prev) => ({ ...prev, offlineMode: false }));
          setVoiceOpen(false);
          break;
        case 'theme_dark':
          setSettings((prev) => ({ ...prev, theme: 'dark' }));
          setVoiceOpen(false);
          break;
        case 'theme_light':
          setSettings((prev) => ({ ...prev, theme: 'light' }));
          setVoiceOpen(false);
          break;
        case 'sleep_timer':
          if (res.sleepMinutes > 0) {
            setStopAtTrackEnd(false);
            setSleepRemainingSec(res.sleepMinutes * 60);
          }
          setVoiceOpen(false);
          break;
        case 'open_eq':
          setActiveTab('equalizer');
          setVoiceOpen(false);
          break;
        case 'open_lyrics':
          setNowPlayingInitialPanel('lyrics');
          setNowPlayingOpen(true);
          setVoiceOpen(false);
          break;
        case 'open_jam':
          setActiveTab('jam');
          setVoiceOpen(false);
          break;
        case 'open_youtube':
          setActiveTab('youtube');
          setVoiceOpen(false);
          break;
        case 'youtube_search': {
          const ytQ = res.youtubeQuery || res.moodQuery;
          if (ytQ) {
            setYoutubeQuerySeed(ytQ);
            setSearchQuery(ytQ);
            setSearchSourceFilter('all');
          }
          setActiveTab('search');
          setVoiceOpen(false);
          break;
        }
        case 'generate_mood':
          setMoodPromptSeed(res.moodQuery || '');
          setActiveTab('mood');
          setVoiceOpen(false);
          break;
        case 'play_track':
          if (res.trackIds.length > 0) {
            setQueueIds(res.trackIds);
            void playTrackById(res.trackIds[0], 0, true);
            setVoiceOpen(false);
          }
          break;
        default:
          if (res.trackIds.length > 0) {
            const first = trackMap.get(res.trackIds[0]);
            if (first) setSearchQuery(first.genre);
            setActiveTab('search');
            setVoiceOpen(false);
          }
          break;
      }
    },
    [isPlaying, handleTogglePlay, handleNext, handlePrev, playTrackById, trackMap, showToast]
  );

  // Save ListenBrainz token strictly on-device
  const handleSaveListenBrainzToken = useCallback(
    (token: string) => {
      setListenBrainzToken(token);
      try {
        if (token) {
          localStorage.setItem(LOCAL_LB_TOKEN_KEY, token);
          showToast('Saved ListenBrainz token on this device.');
        } else {
          localStorage.removeItem(LOCAL_LB_TOKEN_KEY);
          showToast('Cleared ListenBrainz token.');
        }
      } catch {
        showToast('Could not persist token in browser storage.');
      }
    },
    [showToast]
  );

  // Full Library Backup & Restore (BitChord Feature — excludes sensitive tokens)
  const handleExportBackup = useCallback(() => {
    const backup = {
      version: 1,
      app: 'APU Music',
      exportedAt: new Date().toISOString(),
      settings,
      playlists,
      youtubeTracks,
      scrobbleHistory,
      playbackPrefs: {
        playbackSpeed,
        skipSilence,
        automixBeta,
        autoScrobbleEnabled,
      },
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `apu-music-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Exported complete APU Music library backup.');
  }, [settings, playlists, youtubeTracks, scrobbleHistory, playbackSpeed, skipSilence, automixBeta, autoScrobbleEnabled, showToast]);

  const handleImportBackup = useCallback(
    async (file: File) => {
      try {
        if (file.size > 5 * 1024 * 1024) {
          showToast('Backup file exceeds 5 MB limit.');
          return;
        }
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object') {
          throw new Error('Invalid backup JSON');
        }
        if (parsed.settings && typeof parsed.settings === 'object') {
          setSettings((prev) => ({
            ...prev,
            ...parsed.settings,
            eqGains:
              Array.isArray(parsed.settings.eqGains) && parsed.settings.eqGains.length === 15
                ? parsed.settings.eqGains.map((n: unknown) => Math.max(-12, Math.min(12, Number(n) || 0)))
                : prev.eqGains,
          }));
        }
        if (Array.isArray(parsed.playlists)) {
          setPlaylists(parsed.playlists.slice(0, 100) as UserPlaylist[]);
        }
        if (Array.isArray(parsed.youtubeTracks)) {
          const safeYt = (parsed.youtubeTracks as Track[]).filter(
            (t) =>
              t &&
              typeof t.id === 'string' &&
              typeof t.youtubeVideoId === 'string' &&
              /^[a-zA-Z0-9_-]{11}$/.test(t.youtubeVideoId)
          );
          setYoutubeTracks(safeYt.slice(0, 120));
        }
        if (Array.isArray(parsed.scrobbleHistory)) {
          setScrobbleHistory((parsed.scrobbleHistory as ScrobbleEntry[]).slice(0, 100));
        }
        if (parsed.playbackPrefs && typeof parsed.playbackPrefs === 'object') {
          const sp = Number(parsed.playbackPrefs.playbackSpeed);
          if (Number.isFinite(sp) && sp >= 0.5 && sp <= 2) setPlaybackSpeed(sp);
          if (typeof parsed.playbackPrefs.skipSilence === 'boolean') setSkipSilence(parsed.playbackPrefs.skipSilence);
          if (typeof parsed.playbackPrefs.automixBeta === 'boolean') setAutomixBeta(parsed.playbackPrefs.automixBeta);
          if (typeof parsed.playbackPrefs.autoScrobbleEnabled === 'boolean') {
            setAutoScrobbleEnabled(parsed.playbackPrefs.autoScrobbleEnabled);
          }
        }
        showToast('Restored library, playlists, EQ, and history from backup.');
      } catch {
        showToast('Invalid backup file — please select a valid APU Music JSON backup.');
      }
    },
    [showToast]
  );

  // Filtered tracks for Library Search
  const visibleTracks = useMemo(() => {
    return allTracks.filter((t) => {
      if (effectiveOfflineMode && !downloadedIds.has(t.id) && !t.isLocalImport) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.album.toLowerCase().includes(q) ||
          t.genre.toLowerCase().includes(q) ||
          t.mood.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allTracks, effectiveOfflineMode, downloadedIds, searchQuery]);

  const libraryTracks = useMemo(() => {
    if (libraryFilter === 'offline') {
      return allTracks.filter((t) => downloadedIds.has(t.id) || t.isLocalImport);
    }
    if (libraryFilter === 'liked') {
      // Preserve exact order of likedTrackIds (newest synced YouTube likes first!)
      const ordered: Track[] = [];
      for (const id of settings.likedTrackIds) {
        const found = trackMap.get(id);
        if (found) ordered.push(found);
      }
      return ordered;
    }
    return allTracks;
  }, [allTracks, libraryFilter, downloadedIds, settings.likedTrackIds, trackMap]);

  // Auto-hydrate any YouTube track IDs (`yt-XXXXXXXXXXX`) present in likedTrackIds or playlists that are missing from trackMap
  useEffect(() => {
    if (!isOnline || effectiveOfflineMode) return;
    const neededVideoIds: string[] = [];
    const seen = new Set<string>();
    const collectIfMissing = (id: string) => {
      if (!id.startsWith('yt-') || trackMap.has(id) || hydratedYtIdsRef.current.has(id)) return;
      const vid = id.slice(3);
      if (!/^[a-zA-Z0-9_-]{11}$/.test(vid) || seen.has(vid)) return;
      seen.add(vid);
      neededVideoIds.push(vid);
    };
    for (const id of settings.likedTrackIds) collectIfMissing(id);
    for (const pl of playlists) {
      for (const id of pl.trackIds) collectIfMissing(id);
    }
    if (neededVideoIds.length === 0) return;

    const batch = neededVideoIds.slice(0, 20);
    batch.forEach((vid) => hydratedYtIdsRef.current.add(`yt-${vid}`));

    let cancelled = false;
    void Promise.all(
      batch.map(async (vid) => {
        try {
          const resp = await fetch(apiUrl(`/api/youtube/track/${encodeURIComponent(vid)}`));
          if (!resp.ok) return null;
          const data = (await resp.json()) as YouTubeResultItem;
          if (!data?.videoId) return null;
          return ytItemToTrack(data);
        } catch {
          return null;
        }
      })
    ).then((resolved) => {
      if (cancelled) return;
      const valid = resolved.filter((t): t is Track => t !== null);
      if (valid.length > 0) {
        setYoutubeTracks((prev) => {
          const byId = new Map(prev.map((t) => [t.id, t]));
          for (const t of valid) byId.set(t.id, t);
          return Array.from(byId.values()).slice(0, 400);
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isOnline, effectiveOfflineMode, settings.likedTrackIds, playlists, trackMap]);

  // BitChord Player & Queue Helpers
  const queueTracks = useMemo(
    () => queueIds.map((id) => trackMap.get(id)).filter((t): t is Track => Boolean(t)),
    [queueIds, trackMap]
  );

  const savedTrackIdSet = useMemo(
    () => new Set(allTracks.map((t) => t.id)),
    [allTracks]
  );

  const openNowPlaying = useCallback((panel: NowPlayingPanelMode = 'player') => {
    setNowPlayingInitialPanel(panel);
    setNowPlayingOpen(true);
  }, []);

  const mergeYouTubeTracks = useCallback((tracks: Track[]) => {
    const ytOnly = tracks.filter((t) => t.source === 'youtube');
    if (ytOnly.length === 0) return;
    setYoutubeTracks((prev) => {
      const byId = new Map(prev.map((t) => [t.id, t]));
      ytOnly.forEach((t) => byId.set(t.id, t));
      const all = Array.from(byId.values());
      if (all.length <= 750) return all;
      const activeSet = new Set(queueIdsRef.current);
      const pinned = all.filter((t) => activeSet.has(t.id));
      const pinnedSet = new Set(pinned.map((t) => t.id));
      const rest = all.filter((t) => !pinnedSet.has(t.id));
      return [...pinned, ...rest.slice(-(Math.max(100, 750 - pinned.length)))];
    });
  }, []);

  const rememberSeenTrackIds = useCallback((tracksOrIds: Array<Track | string>) => {
    const set = upNextSeenIdsRef.current;
    for (const item of tracksOrIds) {
      const raw =
        typeof item === 'string'
          ? item.replace(/^yt-/, '')
          : (item.youtubeVideoId || item.id.replace(/^yt-/, ''));
      if (raw) set.add(raw);
    }
    if (set.size > 240) {
      const excess = set.size - 200;
      let i = 0;
      for (const k of set) {
        set.delete(k);
        i++;
        if (i >= excess) break;
      }
    }
  }, []);

  // Core Unlimited YouTube Music Up Next Radio fetcher (handles initial seed, vibe chips, continuations, and tail-seed chaining)
  const fetchAndApplyUpNextBatch = useCallback(
    async (opts: {
      seedTrack: Track;
      chip?: UpNextChip | null;
      continuation?: string | null;
      playlistId?: string | null;
      mode: 'replace' | 'append';
      cutIndex?: number;
      resetChips?: boolean;
      gen: number;
      isChainRetry?: boolean;
    }) => {
      const {
        seedTrack,
        chip,
        continuation,
        playlistId,
        mode,
        cutIndex,
        resetChips = false,
        gen,
        isChainRetry = false,
      } = opts;

      if (!isOnline || effectiveOfflineMode) return;

      const controller = new AbortController();
      if (mode === 'replace') {
        upNextAbortRef.current?.abort();
        upNextAbortRef.current = controller;
        setYtSuggestionsLoading(true);
      } else {
        upNextFetchingMoreRef.current = true;
        setUpNextLoadingMore(true);
      }

      try {
        const params = new URLSearchParams();
        if (seedTrack.youtubeVideoId) params.set('videoId', seedTrack.youtubeVideoId);
        params.set('title', seedTrack.title);
        params.set('artist', seedTrack.artist);

        if (continuation) {
          params.set('continuation', continuation);
        } else {
          const activeMode = chip?.mode || 'all';
          params.set('mode', activeMode);
          if (chip?.params) params.set('params', chip.params);
          if (chip?.playlistId) params.set('playlistId', chip.playlistId);
          else if (playlistId) params.set('playlistId', playlistId);
        }

        const preservedIds =
          mode === 'replace' && typeof cutIndex === 'number'
            ? queueIdsRef.current.slice(0, cutIndex)
            : queueIdsRef.current;

        const excludeSet = new Set<string>();
        for (const qId of preservedIds) {
          excludeSet.add(qId.replace(/^yt-/, ''));
        }
        if (mode === 'append') {
          for (const seenId of upNextSeenIdsRef.current) {
            excludeSet.add(seenId);
          }
        }
        if (seedTrack.youtubeVideoId) excludeSet.add(seedTrack.youtubeVideoId);

        const excludeArr = Array.from(excludeSet).slice(-75);
        if (excludeArr.length > 0) {
          params.set('excludeIds', excludeArr.join(','));
        }

        const resp = await fetch(apiUrl(`/api/youtube/up-next?${params.toString()}`), {
          signal: controller.signal,
        });
        const data = await resp.json().catch(() => null);
        if (!resp.ok || !data || !Array.isArray(data.suggestions)) return;
        if (upNextRequestGenRef.current !== gen) return;

        const rawTracks = (data.suggestions as YouTubeResultItem[]).map(ytItemToTrack);
        const preservedSet = new Set(preservedIds);
        let freshTracks = rawTracks.filter((t) => {
          if (t.id === seedTrack.id) return false;
          if (preservedSet.has(t.id)) return false;
          if (mode === 'append' && t.youtubeVideoId && upNextSeenIdsRef.current.has(t.youtubeVideoId)) {
            return false;
          }
          return true;
        });

        // Personalize ranking gently toward user's favorite artists on All/Familiar
        const topArtistsLower = (personalization?.topArtists || []).map((a) => a.toLowerCase());
        const chipMode = chip?.mode || 'all';
        if (
          topArtistsLower.length > 0 &&
          freshTracks.length > 3 &&
          (chipMode === 'all' || chipMode === 'familiar')
        ) {
          freshTracks = [...freshTracks].sort((a, b) => {
            const aMatch = topArtistsLower.some((art) => a.artist.toLowerCase().includes(art)) ? 1 : 0;
            const bMatch = topArtistsLower.some((art) => b.artist.toLowerCase().includes(art)) ? 1 : 0;
            return bMatch - aMatch;
          });
        }

        // If continuation ran dry, seamlessly chain a fresh RDAMVM radio from the tail track!
        if (mode === 'append' && continuation && freshTracks.length < 4 && !isChainRetry) {
          upNextContinuationRef.current = null;
          upNextPlaylistIdRef.current = null;
          const tailId = queueIdsRef.current[queueIdsRef.current.length - 1];
          const tailTrack = (tailId ? trackMap.get(tailId) : null) || seedTrack;
          await fetchAndApplyUpNextBatch({
            seedTrack: tailTrack,
            chip,
            continuation: null,
            playlistId: null,
            mode: 'append',
            resetChips: false,
            gen,
            isChainRetry: true,
          });
          return;
        }

        upNextContinuationRef.current =
          typeof data.continuation === 'string' && data.continuation.trim()
            ? data.continuation.trim()
            : null;
        if (typeof data.playlistId === 'string' && data.playlistId.trim()) {
          upNextPlaylistIdRef.current = data.playlistId.trim();
        }

        if (resetChips && Array.isArray(data.chips) && data.chips.length > 0) {
          setUpNextChips(data.chips as UpNextChip[]);
        }

        if (freshTracks.length > 0) {
          mergeYouTubeTracks(freshTracks);
          rememberSeenTrackIds(freshTracks);
          setYtSuggestions((prev) => {
            if (mode === 'replace') return freshTracks;
            const seen = new Set(prev.map((x) => x.id));
            return [...prev, ...freshTracks.filter((x) => !seen.has(x.id))].slice(-80);
          });

          setQueueIds((prev) => {
            if (mode === 'replace') {
              const effCut = Math.min(
                prev.length,
                Math.max(1, typeof cutIndex === 'number' ? cutIndex : prev.length)
              );
              const head = prev.slice(0, effCut);
              const headSet = new Set(head);
              const additions = freshTracks.map((t) => t.id).filter((id) => !headSet.has(id));
              setAutoplayStartIndex(head.length);
              return [...head, ...additions];
            }
            const existing = new Set(prev);
            const additions = freshTracks.map((t) => t.id).filter((id) => !existing.has(id));
            if (additions.length === 0) return prev;
            if (autoplayStartIndexRef.current === null) {
              setAutoplayStartIndex(prev.length);
            }
            return [...prev, ...additions];
          });
        }
      } catch {
        // ignore abort / transient network issue
      } finally {
        if (mode === 'replace') {
          if (upNextRequestGenRef.current === gen) {
            setYtSuggestionsLoading(false);
            setUpNextChipSwitching(false);
          }
        } else {
          upNextFetchingMoreRef.current = false;
          setUpNextLoadingMore(false);
        }
      }
    },
    [
      isOnline,
      effectiveOfflineMode,
      personalization?.topArtists,
      mergeYouTubeTracks,
      rememberSeenTrackIds,
      trackMap,
    ]
  );

  const triggerAutoplayFromSeed = useCallback(
    (seedTrack: Track, cutIndex: number, sourceLabel: string) => {
      const gen = ++upNextRequestGenRef.current;
      upNextSeedTrackRef.current = seedTrack;
      upNextContinuationRef.current = null;
      upNextPlaylistIdRef.current = null;
      setUpNextSeedTitle(seedTrack.title);
      setQueueSourceLabel(sourceLabel);
      setActiveUpNextChipId('chip-all');
      setAutoplayStartIndex(bitChordPrefs.autoplay ? cutIndex : null);
      rememberSeenTrackIds([seedTrack]);

      if (!bitChordPrefs.autoplay || !isOnline || effectiveOfflineMode) {
        return;
      }

      void fetchAndApplyUpNextBatch({
        seedTrack,
        chip: { id: 'chip-all', label: 'All', mode: 'all' },
        mode: 'replace',
        cutIndex,
        resetChips: true,
        gen,
      });
    },
    [bitChordPrefs.autoplay, isOnline, effectiveOfflineMode, rememberSeenTrackIds, fetchAndApplyUpNextBatch]
  );

  const handleLoadMoreUpNext = useCallback(() => {
    if (upNextFetchingMoreRef.current || !bitChordPrefs.autoplay || !isOnline || effectiveOfflineMode) {
      return;
    }
    const q = queueIdsRef.current;
    const tailId = q[q.length - 1];
    const tailTrack = (tailId ? trackMap.get(tailId) : null) || upNextSeedTrackRef.current || currentTrack;
    if (!tailTrack) return;
    const activeChip = upNextChips.find((c) => c.id === activeUpNextChipId) || null;
    void fetchAndApplyUpNextBatch({
      seedTrack: tailTrack,
      chip: activeChip,
      continuation: upNextContinuationRef.current,
      playlistId: upNextPlaylistIdRef.current,
      mode: 'append',
      resetChips: false,
      gen: upNextRequestGenRef.current,
    });
  }, [
    bitChordPrefs.autoplay,
    isOnline,
    effectiveOfflineMode,
    trackMap,
    currentTrack,
    upNextChips,
    activeUpNextChipId,
    fetchAndApplyUpNextBatch,
  ]);

  const handleSelectUpNextChip = useCallback(
    (chip: UpNextChip) => {
      setActiveUpNextChipId(chip.id);
      if (!bitChordPrefs.autoplay) {
        setBitChordPrefs((prev) => ({ ...prev, autoplay: true }));
      }
      if (!isOnline || effectiveOfflineMode) {
        showToast('Connect online to filter YouTube Music recommendations.');
        return;
      }

      const q = queueIdsRef.current;
      const currIdx = q.indexOf(currentTrackId);
      const minCut = currIdx >= 0 ? currIdx + 1 : 1;
      const cutIndex = Math.min(
        q.length,
        Math.max(minCut, autoplayStartIndexRef.current ?? minCut)
      );
      const seedId = q[Math.max(0, cutIndex - 1)];
      const seedTrack = (seedId ? trackMap.get(seedId) : null) || upNextSeedTrackRef.current || currentTrack;
      if (!seedTrack) return;

      const gen = ++upNextRequestGenRef.current;
      upNextContinuationRef.current = null;
      upNextPlaylistIdRef.current = chip.playlistId || null;
      setUpNextChipSwitching(true);

      void fetchAndApplyUpNextBatch({
        seedTrack,
        chip,
        mode: 'replace',
        cutIndex,
        resetChips: false,
        gen,
      });
    },
    [
      bitChordPrefs.autoplay,
      isOnline,
      effectiveOfflineMode,
      showToast,
      currentTrackId,
      trackMap,
      currentTrack,
      fetchAndApplyUpNextBatch,
    ]
  );

  const handleToggleAutoplay = useCallback(() => {
    const nextEnabled = !bitChordPrefs.autoplay;
    setBitChordPrefs((prev) => ({ ...prev, autoplay: nextEnabled }));

    if (!nextEnabled) {
      upNextAbortRef.current?.abort();
      upNextRequestGenRef.current += 1;
      setYtSuggestionsLoading(false);
      setUpNextLoadingMore(false);
      setUpNextChipSwitching(false);
      setQueueIds((prev) => {
        const currIdx = prev.indexOf(currentTrackId);
        const cut = Math.max(currIdx >= 0 ? currIdx + 1 : 1, autoplayStartIndexRef.current ?? prev.length);
        return prev.slice(0, cut);
      });
      setAutoplayStartIndex(null);
      showToast('Autoplay paused. Up Next will stop after your queued tracks.');
      return;
    }

    const q = queueIdsRef.current;
    const tailTrack = (q.length > 0 ? trackMap.get(q[q.length - 1]) : null) || currentTrack;
    if (tailTrack) {
      const gen = ++upNextRequestGenRef.current;
      upNextSeedTrackRef.current = tailTrack;
      upNextContinuationRef.current = null;
      upNextPlaylistIdRef.current = null;
      setUpNextSeedTitle(tailTrack.title);
      setAutoplayStartIndex(q.length);
      if (isOnline && !effectiveOfflineMode) {
        const activeChip = upNextChips.find((c) => c.id === activeUpNextChipId) || {
          id: 'chip-all',
          label: 'All',
          mode: 'all' as const,
        };
        void fetchAndApplyUpNextBatch({
          seedTrack: tailTrack,
          chip: activeChip,
          mode: 'replace',
          cutIndex: q.length,
          resetChips: true,
          gen,
        });
      }
    }
    showToast('Autoplay on — unlimited YouTube Music recommendations resumed.');
  }, [
    bitChordPrefs.autoplay,
    currentTrackId,
    trackMap,
    currentTrack,
    isOnline,
    effectiveOfflineMode,
    upNextChips,
    activeUpNextChipId,
    fetchAndApplyUpNextBatch,
    showToast,
  ]);

  const startPlaylistQueueAndPlay = useCallback(
    (ids: string[], startTrackId: string, label: string, directTrack?: Track) => {
      if (ids.length === 0) return;
      const uniqueIds = Array.from(new Set(ids));
      setQueueIds(uniqueIds);
      queueIdsRef.current = uniqueIds;
      rememberSeenTrackIds(uniqueIds);
      void playTrackById(startTrackId, 0, true, directTrack);

      const tailId = uniqueIds[uniqueIds.length - 1];
      const seedTrack =
        (tailId === directTrack?.id ? directTrack : trackMap.get(tailId)) ||
        directTrack ||
        trackMap.get(startTrackId);
      if (seedTrack) {
        triggerAutoplayFromSeed(
          seedTrack,
          uniqueIds.length,
          uniqueIds.length <= 1 ? 'YouTube Music Radio' : label
        );
      }
    },
    [playTrackById, rememberSeenTrackIds, trackMap, triggerAutoplayFromSeed]
  );

  const handlePlayFromSearch = useCallback(
    (track: Track, queueList: Track[], openVideoCanvas = false) => {
      const baseBatch = queueList.length > 0 ? queueList : [track];
      const isSingleSong = baseBatch.length <= 1;

      if (isSingleSong) {
        mergeYouTubeTracks([track]);
        if (!isOnline || effectiveOfflineMode) {
          const offlineFallback = [
            track,
            ...youtubeTracks.filter((t) => t.id !== track.id && downloadedIds.has(t.id)).slice(0, 29),
          ];
          const ids = Array.from(new Set(offlineFallback.map((t) => t.id)));
          setQueueIds(ids);
          queueIdsRef.current = ids;
          setAutoplayStartIndex(null);
          setQueueSourceLabel('Offline Queue');
        } else {
          setQueueIds([track.id]);
          queueIdsRef.current = [track.id];
          triggerAutoplayFromSeed(track, 1, 'YouTube Music Radio');
        }
      } else {
        const mergedBatch = baseBatch.some((t) => t.id === track.id) ? baseBatch : [track, ...baseBatch];
        mergeYouTubeTracks(mergedBatch);
        const startIdx = mergedBatch.findIndex((t) => t.id === track.id);
        const ordered =
          startIdx > 0
            ? [...mergedBatch.slice(startIdx), ...mergedBatch.slice(0, startIdx)]
            : mergedBatch;
        const ids = Array.from(new Set(ordered.map((t) => t.id)));
        setQueueIds(ids);
        queueIdsRef.current = ids;
        rememberSeenTrackIds(ordered);
        const seedTrack = ordered[ordered.length - 1] || track;
        triggerAutoplayFromSeed(
          seedTrack,
          ids.length,
          track.album && track.album !== 'YouTube Music' ? track.album : 'Playlist'
        );
      }

      if (openVideoCanvas && track.source === 'youtube') {
        setShowVideoCanvas(true);
        openNowPlaying('player');
      }
      void playTrackById(track.id, 0, true, track);
    },
    [
      mergeYouTubeTracks,
      isOnline,
      effectiveOfflineMode,
      youtubeTracks,
      downloadedIds,
      triggerAutoplayFromSeed,
      rememberSeenTrackIds,
      openNowPlaying,
      playTrackById,
    ]
  );

  const handlePlayNext = useCallback(
    (track: Track) => {
      mergeYouTubeTracks([track]);
      setQueueIds((prev) => {
        const existingIdx = prev.indexOf(track.id);
        const filtered = prev.filter((id) => id !== track.id);
        const currIdx = filtered.indexOf(currentTrackId);
        const insertIdx = currIdx === -1 ? 0 : currIdx + 1;
        const next = [...filtered];
        next.splice(insertIdx, 0, track.id);

        setAutoplayStartIndex((prevBoundary) => {
          if (prevBoundary === null) return null;
          let adjusted = prevBoundary;
          if (existingIdx !== -1 && existingIdx < adjusted) adjusted -= 1;
          if (insertIdx <= adjusted) adjusted += 1;
          return Math.max(1, Math.min(next.length, adjusted));
        });
        return next;
      });
      showToast(`"${track.title}" will play next.`);
    },
    [mergeYouTubeTracks, currentTrackId, showToast]
  );

  const handleAddToQueue = useCallback(
    (track: Track) => {
      mergeYouTubeTracks([track]);
      setQueueIds((prev) => {
        if (prev.includes(track.id)) return prev;
        const boundary = autoplayStartIndexRef.current;
        if (boundary !== null && boundary <= prev.length) {
          const next = [...prev];
          next.splice(boundary, 0, track.id);
          setAutoplayStartIndex(boundary + 1);
          return next;
        }
        return [...prev, track.id];
      });
      showToast(`Added "${track.title}" to Up Next queue.`);
    },
    [mergeYouTubeTracks, showToast]
  );

  const handleAddYouTubeToLibrary = useCallback(
    (track: Track) => {
      setYoutubeTracks((prev) => (prev.some((t) => t.id === track.id) ? prev : [track, ...prev]));
      showToast(`Added "${track.title}" to your APU Music Library.`);
    },
    [showToast]
  );

  const handleOpenLyricsForTrack = useCallback(
    (track: Track, queueList: Track[]) => {
      if (track.id !== currentTrackId) {
        handlePlayFromSearch(track, queueList, false);
      }
      openNowPlaying('lyrics');
    },
    [currentTrackId, handlePlayFromSearch, openNowPlaying]
  );

  const handleRemoveFromQueue = useCallback(
    (trackId: string) => {
      if (trackId === currentTrackId) return;
      setQueueIds((prev) => {
        const idx = prev.indexOf(trackId);
        if (idx === -1) return prev;
        setAutoplayStartIndex((prevBoundary) => {
          if (prevBoundary === null) return null;
          return idx < prevBoundary ? Math.max(1, prevBoundary - 1) : prevBoundary;
        });
        return prev.filter((id) => id !== trackId);
      });
    },
    [currentTrackId]
  );

  const handleMoveQueueItem = useCallback((fromIdx: number, toIdx: number) => {
    setQueueIds((prev) => {
      if (fromIdx < 0 || toIdx < 0 || fromIdx >= prev.length || toIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }, []);

  // Automatically sync user's Google / YouTube playlists, liked songs, favorite artists, and taste profile
  const syncGooglePersonalData = useCallback(
    async (
      account: { uid: string; displayName: string | null },
      opts?: { showSummaryToast?: boolean; accessToken?: string | null }
    ) => {
      if (!navigator.onLine || effectiveOfflineMode) return;
      setIsSyncingGoogle(true);
      try {
        let fetchedLikes: Track[] = [];
        let fetchedPlaylists: UserPlaylist[] = [];
        let fetchedPlaylistTracks: Track[] = [];
        let fetchedArtists: Array<Omit<FavoriteArtist, 'favoritedAt'>> = [];
        let fetchedHistory: Track[] = [];
        let source: 'youtube-api' | 'youtube-music-native' | 'cloud-profile' = 'cloud-profile';

        if (hasNativeAndroidEngine()) {
          const nativeLib = await nativeFetchPersonalLibrary();
          if (nativeLib) {
            source = 'youtube-music-native';
            fetchedLikes = nativeLib.likedSongs.map(ytItemToTrack);
            fetchedHistory = nativeLib.historySongs.map(ytItemToTrack);
            fetchedArtists = nativeLib.artists.map((a) => ({
              id: `art-${a.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}`,
              name: a.name,
              browseId: a.browseId,
              thumbnail: a.thumbnail,
            }));
            const accents = ['#fa243c', '#f97316', '#ec4899', '#8b5cf6', '#06b6d4', '#10b981'];
            nativeLib.playlists.forEach((pl, idx) => {
              const plTracks = pl.tracks.map(ytItemToTrack);
              fetchedPlaylistTracks.push(...plTracks);
              const safeId = `ytpl-${pl.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 56)}`;
              fetchedPlaylists.push({
                id: safeId,
                name: pl.name.slice(0, 100),
                description: (pl.description || 'Synced from your YouTube Music account').slice(0, 300),
                mood: 'YouTube Sync',
                accentColor: accents[idx % accents.length],
                recommendedEqPreset: 'Flat Reference',
                trackIds: plTracks.map((t) => t.id).slice(0, 100),
                isOfflineSynced: false,
                createdAt: Date.now() - idx * 1000,
              });
            });
          }
        } else {
          let token = opts?.accessToken || getStoredGoogleYouTubeToken();
          // If the user explicitly clicked "Sync Google" and their YouTube OAuth token expired/missing, prompt quick re-consent
          if (!token && opts?.showSummaryToast) {
            try {
              await signInWithGoogle();
              token = getStoredGoogleYouTubeToken();
            } catch {
              // User dismissed re-consent popup
            }
          }
          if (token) {
            let ytRes = await fetchGoogleYouTubePersonalData(token);
            // Retry once with fresh YouTube consent if token lacked youtube.readonly scope or expired
            if (ytRes.apiPermissionWarning && opts?.showSummaryToast) {
              try {
                await signInWithGoogle();
                const refreshed = getStoredGoogleYouTubeToken();
                if (refreshed) {
                  ytRes = await fetchGoogleYouTubePersonalData(refreshed);
                }
              } catch {
                // ignore cancelled retry
              }
            }
            if (
              ytRes.likedTracks.length > 0 ||
              ytRes.playlists.length > 0 ||
              ytRes.favoriteArtists.length > 0
            ) {
              source = 'youtube-api';
              fetchedLikes = ytRes.likedTracks;
              fetchedPlaylists = ytRes.playlists;
              fetchedPlaylistTracks = ytRes.playlistTracks;
              fetchedArtists = ytRes.favoriteArtists;
            } else if (ytRes.apiPermissionWarning && opts?.showSummaryToast) {
              showToast('Please allow YouTube access during Google Sign-In to import your Liked Songs & Playlists.');
            }
          }
        }

        // Merge newly fetched tracks into youtubeTracks catalog (capped generously so Liked Songs & Playlists never vanish)
        const allFetchedTracks = [...fetchedLikes, ...fetchedPlaylistTracks, ...fetchedHistory];
        if (allFetchedTracks.length > 0) {
          setYoutubeTracks((prev) => {
            const byId = new Map<string, Track>();
            for (const t of allFetchedTracks) byId.set(t.id, t);
            for (const t of prev) {
              if (!byId.has(t.id)) byId.set(t.id, t);
            }
            return Array.from(byId.values()).slice(0, 400);
          });
        }

        // Merge liked tracks & favorite artists into settings (auto-synced to Firestore)
        if (fetchedLikes.length > 0 || fetchedArtists.length > 0) {
          setSettings((prev) => {
            const likedSet = new Set([...fetchedLikes.map((t) => t.id), ...prev.likedTrackIds]);
            const existingArtists = prev.favoriteArtists || [];
            const seenArtistNames = new Set(existingArtists.map((a) => a.name.toLowerCase()));
            const mergedArtists: FavoriteArtist[] = [...existingArtists];
            for (const a of fetchedArtists) {
              if (!seenArtistNames.has(a.name.toLowerCase())) {
                seenArtistNames.add(a.name.toLowerCase());
                mergedArtists.push({ ...a, favoritedAt: Date.now() });
              }
            }
            return {
              ...prev,
              likedTrackIds: Array.from(likedSet).slice(0, 200),
              favoriteArtists: mergedArtists.slice(0, 120),
            };
          });
        }

        // Merge synced YouTube playlists into playlists (and persist to Firestore if signed into Firebase)
        if (fetchedPlaylists.length > 0) {
          setPlaylists((prev) => {
            const map = new Map<string, UserPlaylist>();
            for (const pl of prev) map.set(pl.id, pl);
            for (const pl of fetchedPlaylists) map.set(pl.id, pl);
            return Array.from(map.values()).slice(0, 80);
          });
          if (auth.currentUser) {
            const uid = auth.currentUser.uid;
            // Ensure parent user doc exists before writing subcollection playlists per firestore.rules
            void saveUserSyncProfile(
              uid,
              auth.currentUser.displayName || 'APU Listener',
              auth.currentUser.photoURL || '',
              settings
            )
              .then(() =>
                Promise.all(
                  fetchedPlaylists.slice(0, 8).map((pl) => saveUserPlaylistToCloud(uid, pl).catch(() => {}))
                )
              )
              .catch(() => {});
          }
        }

        // Merge recent YouTube Music history into scrobbleHistory (Android APK)
        if (fetchedHistory.length > 0) {
          setScrobbleHistory((prev) => {
            const existingIds = new Set(prev.slice(0, 40).map((e) => e.trackId));
            const additions: ScrobbleEntry[] = fetchedHistory
              .filter((t) => !existingIds.has(t.id))
              .slice(0, 20)
              .map((t, i) => ({
                id: `yt-hist-${t.id}-${Date.now() - i}`,
                trackId: t.id,
                title: t.title,
                artist: t.artist,
                album: t.album,
                coverUrl: t.coverUrl,
                duration: t.duration,
                source: t.source || 'youtube',
                playedAt: Date.now() - (i + 1) * 60_000,
                scrobbledToListenBrainz: false,
              }));
            return [...prev, ...additions].slice(0, 500);
          });
        }

        // Build & save personalized taste DNA profile
        const combinedLikedTracks = [
          ...fetchedLikes,
          ...settings.likedTrackIds
            .map((id) => trackMap.get(id))
            .filter((t): t is Track => Boolean(t)),
        ];
        const combinedArtists: FavoriteArtist[] = [
          ...(settings.favoriteArtists || []),
          ...fetchedArtists.map((a) => ({ ...a, favoritedAt: Date.now() })),
        ];
        const combinedPlaylists = [...fetchedPlaylists, ...playlists];

        const profile = buildPersonalizationProfile({
          uid: account.uid,
          likedTracks: combinedLikedTracks,
          playlists: combinedPlaylists,
          favoriteArtists: combinedArtists,
          scrobbleHistory,
          importedPlaylistsCount: fetchedPlaylists.length,
          importedLikesCount: fetchedLikes.length,
          importedArtistsCount: fetchedArtists.length,
          importedHistoryCount: fetchedHistory.length,
          source,
        });
        setPersonalization(profile);
        saveStoredPersonalization(account.uid, profile);

        if (opts?.showSummaryToast) {
          const first = account.displayName?.trim().split(/\s+/)[0] || '';
          const importedParts: string[] = [];
          if (fetchedPlaylists.length > 0) importedParts.push(`${fetchedPlaylists.length} playlists`);
          if (fetchedLikes.length > 0) importedParts.push(`${fetchedLikes.length} liked songs`);
          if (fetchedArtists.length > 0) importedParts.push(`${fetchedArtists.length} artists`);

          if (importedParts.length > 0) {
            showToast(
              `Welcome${first ? `, ${first}` : ''}! Synced ${importedParts.join(', ')} from your Google account.`
            );
          } else {
            showToast(
              `Welcome${first ? `, ${first}` : ''}! Your cloud playlists, liked songs & taste profile are synced.`
            );
          }
        }
      } catch (err) {
        console.warn('Google personalization sync notice:', err);
      } finally {
        setIsSyncingGoogle(false);
      }
    },
    [effectiveOfflineMode, playlists, scrobbleHistory, settings, showToast, trackMap]
  );

  // Restore stored personalization & run automatic sync once per signed-in user session
  useEffect(() => {
    if (!user) {
      setPersonalization(null);
      lastAutoSyncedUidRef.current = null;
      return;
    }
    const cached = loadStoredPersonalization(user.uid);
    if (cached) {
      setPersonalization(cached);
    }
    if (lastAutoSyncedUidRef.current !== user.uid && isOnline && !effectiveOfflineMode) {
      lastAutoSyncedUidRef.current = user.uid;
      void syncGooglePersonalData(
        { uid: user.uid, displayName: user.displayName },
        { showSummaryToast: false }
      );
    }
  }, [user, isOnline, effectiveOfflineMode, syncGooglePersonalData]);

  // Track played IDs for session-wide deduplication & proactively keep the unlimited Up Next queue topped up
  useEffect(() => {
    if (!currentTrack) return;
    rememberSeenTrackIds([currentTrack]);
  }, [currentTrack, rememberSeenTrackIds]);

  useEffect(() => {
    if (!isOnline || effectiveOfflineMode || !bitChordPrefs.autoplay || !currentTrack) {
      return;
    }
    const currIdx = queueIds.indexOf(currentTrackId);
    const remainingAhead = currIdx >= 0 ? queueIds.length - 1 - currIdx : 0;

    // Initial auto-fill if playing a single track or queue was never seeded yet
    if (
      remainingAhead === 0 &&
      !ytSuggestionsLoading &&
      !upNextFetchingMoreRef.current &&
      upNextSeedTrackRef.current?.id !== currentTrack.id
    ) {
      const cut = currIdx >= 0 ? currIdx + 1 : queueIds.length;
      triggerAutoplayFromSeed(currentTrack, cut, 'YouTube Music Radio');
      return;
    }

    // Proactive lookahead refill whenever fewer than 8 songs remain ahead of the active track
    if (
      remainingAhead < 8 &&
      !ytSuggestionsLoading &&
      !upNextFetchingMoreRef.current &&
      autoplayStartIndex !== null
    ) {
      handleLoadMoreUpNext();
    }
  }, [
    currentTrack,
    currentTrackId,
    queueIds,
    isOnline,
    effectiveOfflineMode,
    bitChordPrefs.autoplay,
    ytSuggestionsLoading,
    autoplayStartIndex,
    triggerAutoplayFromSeed,
    handleLoadMoreUpNext,
  ]);

  const handleQueueAllSuggestions = useCallback(
    (tracks: Track[]) => {
      if (tracks.length === 0) return;
      mergeYouTubeTracks(tracks);
      setQueueIds((prev) => {
        const seen = new Set(prev);
        const toAdd = tracks.map((t) => t.id).filter((id) => !seen.has(id));
        return toAdd.length > 0 ? [...prev, ...toAdd] : prev;
      });
      showToast(`Added ${tracks.length} YouTube Music suggestions to Up Next.`);
    },
    [mergeYouTubeTracks, showToast]
  );

  const handleSignIn = async () => {
    if (hasNativeAndroidEngine()) {
      try {
        const account = await nativeSignInGoogle();
        if (account) {
          setNativeAccount(account);
          lastAutoSyncedUidRef.current = account.uid;
          showToast(`Signed in as ${account.displayName} — syncing your YouTube Music library...`);
          void syncGooglePersonalData(
            { uid: account.uid, displayName: account.displayName },
            { showSummaryToast: true }
          );
        } else {
          showToast('Google Sign-In was cancelled.');
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Google Sign-In failed.');
      }
      return;
    }
    try {
      const cred = await signInWithGoogle();
      lastAutoSyncedUidRef.current = cred.user.uid;
      showToast('Signed in — syncing your Google playlists, liked songs & taste...');
      void syncGooglePersonalData(
        { uid: cred.user.uid, displayName: cred.user.displayName },
        { showSummaryToast: true, accessToken: getStoredGoogleYouTubeToken() }
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Google Sign-In was cancelled.');
    }
  };

  const handleSignOut = async () => {
    if (hasNativeAndroidEngine()) {
      await nativeSignOutGoogle();
      setNativeAccount(null);
    }
    if (firebaseUser) {
      await signOutAccount().catch(() => {});
    }
    setPersonalization(null);
    lastAutoSyncedUidRef.current = null;
    showToast('Signed out.');
  };

  const handleCheckForUpdates = useCallback(
    async (forceRefresh = false, silent = false) => {
      if (!navigator.onLine) {
        if (!silent) showToast('Connect to the internet to check for GitHub updates.');
        return;
      }
      setIsCheckingUpdate(true);
      setUpdateCheckError(null);
      try {
        const release = await fetchLatestGitHubRelease(forceRefresh);
        setLatestRelease(release);
        setLastUpdateCheckedAt(Date.now());
        if (!silent) {
          if (isNewerRelease(release.version, installedVersion)) {
            showToast(`New update available: APU Music v${release.version}`);
          } else {
            showToast(`APU Music v${installedVersion} is up to date.`);
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to check GitHub releases.';
        setUpdateCheckError(msg);
        if (!silent) showToast(msg);
      } finally {
        setIsCheckingUpdate(false);
      }
    },
    [installedVersion, showToast]
  );

  // Read real installed Android APK versionName & run automatic background GitHub update check
  useEffect(() => {
    if (hasNativeAndroidEngine()) {
      void nativeGetAppVersion().then((v) => {
        if (v) setInstalledVersion(v);
      });
    }
    const startupTimer = window.setTimeout(() => {
      if (navigator.onLine) {
        void handleCheckForUpdates(false, true);
      }
    }, 2500);
    const interval = window.setInterval(() => {
      if (navigator.onLine) {
        void handleCheckForUpdates(false, true);
      }
    }, 6 * 60 * 60 * 1000);
    return () => {
      window.clearTimeout(startupTimer);
      window.clearInterval(interval);
    };
  }, [handleCheckForUpdates]);

  // Check whether the latest GitHub release APK is already downloaded & verified on this Android device
  useEffect(() => {
    if (!hasNativeAndroidEngine() || !latestRelease?.version) return;
    let cancelled = false;
    void nativeGetUpdateState(latestRelease.version, latestRelease.apkSizeBytes || 0).then((st) => {
      if (cancelled || !st) return;
      if (st.hasCachedApk) {
        setCachedUpdateVersion(latestRelease.version);
        setUpdatePhase((prev) => (prev === 'idle' ? 'ready' : prev));
      } else {
        setCachedUpdateVersion((prev) => (prev === latestRelease.version ? null : prev));
      }
      if (st.isDownloading) {
        setIsUpdatingApp(true);
        setUpdatePhase('downloading');
        setUpdateDownloadProgress(st.progress > 0 ? st.progress : 5);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [latestRelease?.version, latestRelease?.apkSizeBytes]);

  useEffect(() => {
    return () => {
      if (updateInstallSettleTimerRef.current !== null) {
        window.clearTimeout(updateInstallSettleTimerRef.current);
      }
    };
  }, []);

  const handleDownloadAppUpdate = useCallback(
    async (forceRedownload = false) => {
      if (updateInFlightRef.current) return;
      const apkUrl = latestRelease?.apkDownloadUrl || GITHUB_RELEASES_URL;
      const targetVer = latestRelease?.version || installedVersion;
      const expectedSizeBytes = latestRelease?.apkSizeBytes || 0;
      const fileName = latestRelease?.apkFileName || `APU-Music-${targetVer}.apk`;

      if (hasNativeAndroidEngine()) {
        if (!apkUrl.toLowerCase().includes('.apk')) {
          showToast('Latest release APK asset was not found yet. Opening GitHub Releases...');
          triggerDirectApkDownload(apkUrl, fileName);
          return;
        }

        updateInFlightRef.current = true;
        if (updateInstallSettleTimerRef.current !== null) {
          window.clearTimeout(updateInstallSettleTimerRef.current);
          updateInstallSettleTimerRef.current = null;
        }

        const useCachedFirst = !forceRedownload && cachedUpdateVersion === targetVer;
        setIsUpdatingApp(true);
        setUpdatePhase(useCachedFirst ? 'installing' : 'downloading');
        setUpdateDownloadProgress(useCachedFirst ? 100 : 2);
        setUpdateStatusMessage(
          useCachedFirst
            ? `Opening Android installer for v${targetVer}...`
            : `Downloading APU Music v${targetVer}...`
        );

        try {
          let res = useCachedFirst
            ? await nativeInstallCachedUpdate(targetVer, expectedSizeBytes)
            : null;

          // If cached APK was cleaned up by Android, seamlessly fall straight into full download + install
          if (!res || (!res.success && !res.needsPermission && !res.inProgress)) {
            if (useCachedFirst) {
              setCachedUpdateVersion(null);
              setUpdatePhase('downloading');
              setUpdateDownloadProgress(2);
              setUpdateStatusMessage(`Downloading APU Music v${targetVer}...`);
            }
            res = await nativeDownloadAndInstallUpdate(apkUrl, targetVer, {
              expectedSizeBytes,
              forceRedownload,
            });
          }

          if (res?.success) {
            if (res.inProgress) {
              setIsUpdatingApp(true);
              setUpdatePhase('downloading');
              showToast(res.message || 'Update download already in progress...');
            } else {
              setCachedUpdateVersion(targetVer);
              setIsUpdatingApp(false);
              setUpdateDownloadProgress(100);
              setUpdatePhase('installing');
              setUpdateStatusMessage(res.message || `Opening Android installer for v${targetVer}...`);
              showToast(res.message || `Opening Android installer for v${targetVer}...`);
              updateInstallSettleTimerRef.current = window.setTimeout(() => {
                setUpdatePhase((prev) => (prev === 'installing' ? 'ready' : prev));
                updateInstallSettleTimerRef.current = null;
              }, 6000);
            }
          } else if (res?.needsPermission) {
            setIsUpdatingApp(false);
            setUpdateDownloadProgress(null);
            setUpdatePhase('needs_permission');
            const msg =
              res.message ||
              "Allow 'Install unknown apps' for APU Music — update will resume automatically when you come back.";
            setUpdateStatusMessage(msg);
            showToast(msg);
          } else {
            // Never silently trigger a browser download-only fallback inside the native Android APK!
            // Keep clear retry controls right in the banner & Updates page.
            setIsUpdatingApp(false);
            setUpdateDownloadProgress(null);
            setUpdatePhase('error');
            const msg = res?.message || 'Could not download or open the update installer. Tap Retry Update.';
            setUpdateStatusMessage(msg);
            showToast(msg);
          }
        } catch (err) {
          setIsUpdatingApp(false);
          setUpdateDownloadProgress(null);
          setUpdatePhase('error');
          const msg = err instanceof Error ? err.message : 'Update failed. Please tap Retry Update.';
          setUpdateStatusMessage(msg);
          showToast(msg);
        } finally {
          updateInFlightRef.current = false;
        }
        return;
      }

      triggerDirectApkDownload(apkUrl, fileName);
      showToast(`Downloading APU Music v${targetVer} APK directly from GitHub...`);
    },
    [latestRelease, installedVersion, cachedUpdateVersion, showToast]
  );

  const handleShareFullApk = useCallback(async () => {
    const shareMsg = buildAppShareMessage(latestRelease);
    if (hasNativeAndroidEngine()) {
      showToast('Preparing full APU Music APK file to share...');
      const res = await nativeShareInstalledApk(shareMsg.text);
      if (res?.success) {
        showToast(`Sharing ${res.fileName || 'APU Music APK'}...`);
        return;
      }
      showToast(res?.message || 'Falling back to sharing download link...');
    }
    const apkUrl = latestRelease?.apkDownloadUrl || GITHUB_RELEASES_URL;
    const fileName = latestRelease?.apkFileName || `APU-Music-${installedVersion}.apk`;
    triggerDirectApkDownload(apkUrl, fileName);
    await navigator.clipboard?.writeText(apkUrl).catch(() => {});
    showToast('Downloading full APK file & copied direct GitHub APK link.');
  }, [latestRelease, installedVersion, showToast]);

  const handleShareAppLink = useCallback(async () => {
    const mode = await shareAppDownloadLink(latestRelease);
    if (mode === 'copied') {
      showToast('Copied APU Music APK & Web download links to clipboard.');
    }
  }, [latestRelease, showToast]);

  const navItems: Array<{ id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: 'Home', icon: Compass },
    { id: 'explore', label: 'Explore', icon: LayoutGrid },
    { id: 'reels', label: 'Vibe Reels', icon: Flame },
    { id: 'library', label: 'Library', icon: Library },
    { id: 'search', label: 'Search', icon: Search },
    { id: 'replay', label: 'Replay', icon: Disc3 },
    { id: 'history', label: 'History', icon: Clock },
    { id: 'equalizer', label: 'Equalizer', icon: Sliders },
    { id: 'ringtone', label: 'Ringtone Maker', icon: Scissors },
    { id: 'jam', label: 'Listen Together', icon: Radio },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  // Persist custom tag overrides
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_TAG_OVERRIDES_KEY, JSON.stringify(tagOverrides));
    } catch {
      // ignore storage quota
    }
  }, [tagOverrides]);

  // Sync Pitch & Speed Lab studio reverb, Spatial 8D/Hall, and Karaoke Vocal Remover to Web Audio engine
  useEffect(() => {
    audioEngine.setReverbMix(bitChordPrefs.reverbMix ?? 0);
  }, [bitChordPrefs.reverbMix]);

  useEffect(() => {
    audioEngine.setSpatialMode(bitChordPrefs.spatialMode ?? 'off');
  }, [bitChordPrefs.spatialMode]);

  useEffect(() => {
    audioEngine.setKaraokeVocalCut(bitChordPrefs.karaokeVocalCut ?? 0);
  }, [bitChordPrefs.karaokeVocalCut]);

  // Headphone-Specific Auto-EQ: detect connected Bluetooth/Wired audio output devices & auto-switch EQ curve
  const scanConnectedHeadphones = useCallback(
    async (notifyIfUnmatched = false) => {
      const outputs = await detectConnectedAudioOutputs();
      const nonDefault =
        outputs.find((o) => o.label && !/^(default|communications|speakers)$/i.test(o.label.trim())) ||
        outputs.find((o) => Boolean(o.label));
      if (!nonDefault?.label) {
        setDetectedAudioDevice(null);
        if (notifyIfUnmatched) {
          showToast('No labeled Bluetooth or wired headphones detected — pick your model below.');
        }
        return;
      }
      setDetectedAudioDevice(nonDefault.label);
      const matched = matchHeadphoneProfileByLabel(nonDefault.label);
      if (matched && bitChordPrefs.headphoneAutoEq !== false) {
        if (lastAutoHeadphoneLabelRef.current !== `${nonDefault.label}::${matched.id}` || notifyIfUnmatched) {
          lastAutoHeadphoneLabelRef.current = `${nonDefault.label}::${matched.id}`;
          setSettings((prev) => ({
            ...prev,
            eqPreset: matched.name,
            eqGains: [...matched.gains],
          }));
          setBitChordPrefs((prev) => ({ ...prev, activeHeadphoneProfileId: matched.id }));
          showToast(`Auto-EQ applied for ${matched.name} (${nonDefault.label})`);
        }
      } else if (notifyIfUnmatched) {
        showToast(`Connected output: ${nonDefault.label}. Select a matching profile below.`);
      }
    },
    [bitChordPrefs.headphoneAutoEq, showToast]
  );

  useEffect(() => {
    if (bitChordPrefs.headphoneAutoEq === false) return;
    void scanConnectedHeadphones(false);
    const md = navigator.mediaDevices;
    if (!md?.addEventListener) return;
    const onChange = () => {
      void scanConnectedHeadphones(false);
    };
    md.addEventListener('devicechange', onChange);
    return () => {
      md.removeEventListener('devicechange', onChange);
    };
  }, [bitChordPrefs.headphoneAutoEq, scanConnectedHeadphones]);

  // Music Alarm Clock & Smart Wake-Up Fade trigger helper
  const stopAlarmFade = useCallback(() => {
    if (alarmFadeRafRef.current !== null) {
      window.cancelAnimationFrame(alarmFadeRafRef.current);
      alarmFadeRafRef.current = null;
    }
    audioEngine.setFadeMultiplier(1);
    youtubeEngine.setFadeMultiplier(1);
  }, []);

  const triggerMusicAlarm = useCallback(
    (alarm: MusicAlarmItem) => {
      stopAlarmFade();
      setRingingAlarm(alarm);
      setMuted(false);
      nativeHaptic('medium');

      let startTrackId: string | null = null;
      let nextQueue: string[] = [];

      if (alarm.playlistId) {
        const pl = playlists.find((p) => p.id === alarm.playlistId);
        if (pl && pl.trackIds.length > 0) {
          nextQueue = pl.trackIds;
          startTrackId = pl.trackIds[0];
        }
      }
      if (!startTrackId && alarm.trackId && trackMap.has(alarm.trackId)) {
        startTrackId = alarm.trackId;
        nextQueue = [alarm.trackId, ...queueIds.filter((id) => id !== alarm.trackId)];
      }
      if (!startTrackId && allTracks.length > 0) {
        startTrackId = allTracks[0].id;
        nextQueue = allTracks.slice(0, 15).map((t) => t.id);
      }

      // Start gentle volume ramp from 5% -> 100% over alarm.fadeDurationSec
      audioEngine.setFadeMultiplier(0.05);
      youtubeEngine.setFadeMultiplier(0.05);

      if (startTrackId) {
        if (nextQueue.length > 0) setQueueIds(nextQueue);
        void playTrackById(startTrackId, 0, true);
      }

      const fadeMs = Math.max(5, alarm.fadeDurationSec || 60) * 1000;
      const startedAt = performance.now();
      const stepFade = () => {
        const elapsed = performance.now() - startedAt;
        const progress = Math.min(1, elapsed / fadeMs);
        // Smooth ease-in-out wake-up volume curve
        const mult = 0.05 + 0.95 * (progress * progress * (3 - 2 * progress));
        audioEngine.setFadeMultiplier(mult);
        youtubeEngine.setFadeMultiplier(mult);
        if (progress < 1) {
          alarmFadeRafRef.current = window.requestAnimationFrame(stepFade);
        } else {
          alarmFadeRafRef.current = null;
        }
      };
      alarmFadeRafRef.current = window.requestAnimationFrame(stepFade);
    },
    [allTracks, playlists, playTrackById, queueIds, stopAlarmFade, trackMap]
  );

  // Live minute watcher for scheduled Music Alarms
  useEffect(() => {
    const checkAlarms = () => {
      const now = new Date();
      const hhmm = getCurrentHHMM(now);
      const dayOfWeek = now.getDay();
      const minuteKey = getCurrentMinuteKey(now);

      let updated = false;
      const nextAlarms = musicAlarms.map((alarm) => {
        if (!alarm.enabled || alarm.time !== hhmm) return alarm;
        if (alarm.lastTriggeredKey === minuteKey) return alarm;
        const matchesDay = alarm.days.length === 0 || alarm.days.includes(dayOfWeek);
        if (!matchesDay) return alarm;

        updated = true;
        triggerMusicAlarm(alarm);
        return {
          ...alarm,
          lastTriggeredKey: minuteKey,
          enabled: alarm.days.length === 0 ? false : alarm.enabled,
        };
      });

      if (updated) {
        setMusicAlarms(nextAlarms);
        saveMusicAlarms(nextAlarms);
      }
    };

    const timer = window.setInterval(checkAlarms, 15_000);
    return () => window.clearInterval(timer);
  }, [musicAlarms, triggerMusicAlarm]);

  useEffect(() => {
    return () => stopAlarmFade();
  }, [stopAlarmFade]);

  // Sync Bluetooth Auto-Play preference to Android native SharedPreferences
  useEffect(() => {
    void nativeSetBluetoothAutoPlay(Boolean(bitChordPrefs.bluetoothAutoPlay));
  }, [bitChordPrefs.bluetoothAutoPlay]);

  // Smart Offline Cache: silently cache favorite songs once played 3+ times
  useEffect(() => {
    if (!bitChordPrefs.smartOfflineCache || !isOnline || scrobbleHistory.length < 3) return;
    const latest = scrobbleHistory[0];
    if (!latest?.trackId) return;
    if (
      downloadedIds.has(latest.trackId) ||
      downloadingIds.has(latest.trackId) ||
      autoCachedTrackIdsRef.current.has(latest.trackId)
    ) {
      return;
    }
    const track = trackMap.get(latest.trackId);
    if (!track || track.isLocalImport) return;
    let playCount = 0;
    for (const entry of scrobbleHistory) {
      if (entry.trackId === latest.trackId) playCount++;
      if (playCount >= 3) break;
    }
    if (playCount >= 3) {
      autoCachedTrackIdsRef.current.add(latest.trackId);
      void handleToggleDownload(latest.trackId, bitChordPrefs.downloadQuality, true);
    }
  }, [
    bitChordPrefs.smartOfflineCache,
    bitChordPrefs.downloadQuality,
    isOnline,
    scrobbleHistory,
    downloadedIds,
    downloadingIds,
    trackMap,
    handleToggleDownload,
  ]);

  // Quick Smart Playlists (auto-updating, memoized for zero lag)
  const smartPlaylists = useMemo(() => {
    const counts = new Map<string, number>();
    const lastPlayed = new Map<string, number>();
    for (const s of scrobbleHistory) {
      counts.set(s.trackId, (counts.get(s.trackId) || 0) + 1);
      const prev = lastPlayed.get(s.trackId) || 0;
      if (s.playedAt > prev) lastPlayed.set(s.trackId, s.playedAt);
    }

    const mostPlayed = [...allTracks]
      .filter((t) => (counts.get(t.id) || 0) > 0)
      .sort((a, b) => (counts.get(b.id) || 0) - (counts.get(a.id) || 0))
      .slice(0, 25);

    const recentlyAdded = [...youtubeTracks, ...importedTracks, ...deviceLocalTracks].slice(0, 25);

    const lateNight = allTracks
      .filter(
        (t) =>
          (t.energy ?? 0.5) <= 0.55 ||
          /ambient|chill|lo-fi|lofi|acoustic|jazz|piano|ballad|sleep|night|rain|calm/i.test(
            `${t.genre} ${t.mood} ${t.title}`
          )
      )
      .slice(0, 25);

    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const forgottenFavorites = settings.likedTrackIds
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t))
      .sort((a, b) => (lastPlayed.get(a.id) || 0) - (lastPlayed.get(b.id) || 0))
      .filter((t) => (lastPlayed.get(t.id) || 0) < sevenDaysAgo || settings.likedTrackIds.length > 0)
      .slice(0, 25);

    const offlineReady = allTracks
      .filter((t) => downloadedIds.has(t.id) || Boolean(t.isLocalImport))
      .slice(0, 40);

    return [
      {
        id: 'smart-most-played',
        title: 'Most Played',
        subtitle: mostPlayed.length > 0 ? `${mostPlayed.length} top repeats` : 'Play songs to build',
        accent: '#fa2d48',
        tracks: mostPlayed.length > 0 ? mostPlayed : allTracks.slice(0, 12),
      },
      {
        id: 'smart-recently-added',
        title: 'Recently Added',
        subtitle: `${recentlyAdded.length} fresh saves`,
        accent: '#3b82f6',
        tracks: recentlyAdded.length > 0 ? recentlyAdded : allTracks.slice(0, 12),
      },
      {
        id: 'smart-late-night',
        title: 'Late Night Vibes',
        subtitle: `${lateNight.length} mellow tracks`,
        accent: '#8b5cf6',
        tracks: lateNight.length > 0 ? lateNight : allTracks.slice(0, 12),
      },
      {
        id: 'smart-forgotten',
        title: 'Forgotten Favorites',
        subtitle: `${forgottenFavorites.length} liked gems`,
        accent: '#f59e0b',
        tracks: forgottenFavorites.length > 0 ? forgottenFavorites : allTracks.slice(0, 12),
      },
      {
        id: 'smart-offline',
        title: 'Offline Ready',
        subtitle: `${offlineReady.length} playable anywhere`,
        accent: '#10b981',
        tracks: offlineReady,
      },
    ];
  }, [
    allTracks,
    scrobbleHistory,
    youtubeTracks,
    importedTracks,
    deviceLocalTracks,
    settings.likedTrackIds,
    trackMap,
    downloadedIds,
  ]);

  // Instant Song Radio ("Start Radio")
  const handleStartSongRadio = useCallback(
    async (seedTrack: Track) => {
      showToast(`Starting radio based on “${seedTrack.title}”...`);
      const collected: Track[] = [seedTrack];
      const seenIds = new Set<string>([seedTrack.id]);

      if (isOnline) {
        try {
          const query = `${seedTrack.artist} ${seedTrack.title} similar songs mix`;
          const resp = await fetch(
            apiUrl(`/api/youtube/search?q=${encodeURIComponent(query)}&filter=songs`)
          );
          if (resp.ok) {
            const data = (await resp.json()) as {
              songs?: Array<Record<string, unknown>>;
              items?: Array<Record<string, unknown>>;
            };
            const items = Array.isArray(data.songs)
              ? data.songs
              : Array.isArray(data.items)
              ? data.items
              : [];
            const newYtTracks: Track[] = [];
            for (const raw of items) {
              const videoId = typeof raw.videoId === 'string' ? raw.videoId : '';
              if (!videoId) continue;
              const converted = ytItemToTrack({
                videoId,
                title: String(raw.title || 'Unknown Title'),
                artist: String(raw.artist || seedTrack.artist),
                album: typeof raw.album === 'string' ? raw.album : 'Radio Mix',
                durationSec: Number(raw.durationSec || raw.duration) || 210,
                thumbnail:
                  typeof raw.thumbnail === 'string'
                    ? raw.thumbnail
                    : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
              });
              if (seenIds.has(converted.id)) continue;
              seenIds.add(converted.id);
              collected.push(converted);
              newYtTracks.push(converted);
              if (collected.length >= 25) break;
            }
            if (newYtTracks.length > 0) {
              setYoutubeTracks((prev) => {
                const existing = new Set(prev.map((t) => t.id));
                const fresh = newYtTracks.filter((t) => !existing.has(t.id));
                return [...fresh, ...prev].slice(0, 180);
              });
            }
          }
        } catch {
          // Graceful offline/library fallback below
        }
      }

      if (collected.length < 10) {
        const seedArtist = seedTrack.artist.toLowerCase();
        const seedGenre = (seedTrack.genre || '').toLowerCase();
        const libraryRelated = allTracks
          .filter((t) => !seenIds.has(t.id))
          .sort((a, b) => {
            const scoreA =
              (a.artist.toLowerCase().includes(seedArtist) ? 3 : 0) +
              ((a.genre || '').toLowerCase() === seedGenre ? 2 : 0) +
              (Math.abs((a.bpm || 100) - (seedTrack.bpm || 100)) < 18 ? 1 : 0);
            const scoreB =
              (b.artist.toLowerCase().includes(seedArtist) ? 3 : 0) +
              ((b.genre || '').toLowerCase() === seedGenre ? 2 : 0) +
              (Math.abs((b.bpm || 100) - (seedTrack.bpm || 100)) < 18 ? 1 : 0);
            return scoreB - scoreA;
          });
        for (const t of libraryRelated) {
          collected.push(t);
          seenIds.add(t.id);
          if (collected.length >= 25) break;
        }
      }

      const radioIds = collected.map((t) => t.id);
      setQueueIds(radioIds);
      queueIdsRef.current = radioIds;
      upNextSeedTrackRef.current = seedTrack;
      setUpNextSeedTitle(seedTrack.title);
      setQueueSourceLabel('Song Radio');
      setAutoplayStartIndex(1);
      if (radioIds.length > 1) {
        showToast(`Song Radio queued ${radioIds.length} tracks around “${seedTrack.title}”.`);
        void playTrackById(radioIds[0], 0, true);
      } else {
        showToast('Could not find extra radio tracks while offline.');
      }
    },
    [allTracks, isOnline, playTrackById, showToast]
  );

  const handleImportPlaylist = useCallback(
    (name: string, imported: Track[]) => {
      if (imported.length === 0) return;
      setYoutubeTracks((prev) => {
        const existing = new Set(prev.map((t) => t.id));
        const fresh = imported.filter((t) => t.source === 'youtube' && !existing.has(t.id));
        return [...fresh, ...prev].slice(0, 220);
      });
      const newPl: UserPlaylist = {
        id: `pl-${Date.now().toString(36)}`,
        name: name.trim() || 'Imported Playlist',
        description: `Imported ${imported.length} tracks`,
        mood: 'Imported',
        accentColor: '#fa2d48',
        recommendedEqPreset: settings.eqPreset || 'Flat Reference',
        trackIds: imported.map((t) => t.id),
        isOfflineSynced: false,
        createdAt: Date.now(),
      };
      void handleSavePlaylist(newPl);
      showToast(`Imported “${newPl.name}” (${imported.length} tracks).`);
    },
    [handleSavePlaylist, settings.eqPreset, showToast]
  );

  const handleCleanDuplicates = useCallback(() => {
    let removedFromPlaylists = 0;
    const cleanedPlaylists = playlists.map((pl) => {
      const seen = new Set<string>();
      const uniqueIds: string[] = [];
      for (const id of pl.trackIds) {
        if (seen.has(id)) {
          removedFromPlaylists++;
        } else {
          seen.add(id);
          uniqueIds.push(id);
        }
      }
      return uniqueIds.length === pl.trackIds.length ? pl : { ...pl, trackIds: uniqueIds };
    });
    if (removedFromPlaylists > 0) {
      setPlaylists(cleanedPlaylists);
      for (const pl of cleanedPlaylists) {
        void handleSavePlaylist(pl);
      }
    }

    let removedFromLibrary = 0;
    const seenKeys = new Set<string>();
    const dedupedYt: Track[] = [];
    for (const t of youtubeTracks) {
      const key =
        t.youtubeVideoId ||
        `${t.title.trim().toLowerCase()}::${t.artist.trim().toLowerCase()}`;
      if (seenKeys.has(key)) {
        removedFromLibrary++;
      } else {
        seenKeys.add(key);
        dedupedYt.push(t);
      }
    }
    if (removedFromLibrary > 0) {
      setYoutubeTracks(dedupedYt);
    }

    return { removedFromPlaylists, removedFromLibrary };
  }, [playlists, youtubeTracks, handleSavePlaylist]);

  const handleSaveTagOverride = useCallback((trackId: string, override: TrackTagOverride) => {
    setTagOverrides((prev) => ({ ...prev, [trackId]: override }));
  }, []);

  const handleUpdateBitChordPrefs = useCallback((patch: Partial<BitChordPreferences>) => {
    setBitChordPrefs((prev) => ({ ...prev, ...patch }));
    if (patch.playbackSpeed !== undefined) setPlaybackSpeed(patch.playbackSpeed);
    if (patch.skipSilence !== undefined) setSkipSilence(patch.skipSilence);
    if (patch.automixBeta !== undefined) setAutomixBeta(patch.automixBeta);
    if (patch.autoScrobbleEnabled !== undefined) setAutoScrobbleEnabled(patch.autoScrobbleEnabled);
    if (patch.sleepTimerFadeOut !== undefined) setSleepFadeOut(patch.sleepTimerFadeOut);
  }, []);

  const isCurrentLiked = settings.likedTrackIds.includes(currentTrack.id);
  const isCurrentDownloaded = downloadedIds.has(currentTrack.id) || Boolean(currentTrack.isLocalImport);
  const currentTrackDownloadedQuality =
    downloadQualityByTrackId[currentTrack.id] ?? currentTrack.downloadedQuality;
  const isCurrentArtistFavorited = useMemo(() => {
    const primary = currentTrack.artist.split(/[,&•·]|feat\.|ft\./i)[0]?.trim().toLowerCase() || '';
    if (!primary) return false;
    return (settings.favoriteArtists || []).some(
      (a) => a.name.trim().toLowerCase() === primary
    );
  }, [currentTrack.artist, settings.favoriteArtists]);

  return (
    <div
      className={`h-[100dvh] w-full max-w-[100vw] overflow-hidden flex flex-col md:flex-row apu-surface-bg text-[#1d1d1f] dark:text-[#f5f5f7] relative selection:bg-[var(--apu-accent)]/30 ${
        bitChordPrefs.fontStyle === 'editorial' ? 'font-serif' : ''
      }`}
    >
      {/* Dynamic Album-Art Adaptive Ambient Backdrop (smoothly shifts with the currently playing album) */}
      <div
        className="fixed inset-0 pointer-events-none transition-opacity duration-700 opacity-55 dark:opacity-95 apu-gpu-layer"
        style={{
          background:
            settings.theme === 'dark'
              ? `radial-gradient(ellipse 75% 48% at 78% 0%, rgba(${albumPalette.accentRgb}, 0.24), transparent 72%), radial-gradient(ellipse 65% 45% at 15% 100%, rgba(${albumPalette.secondaryRgb}, 0.16), transparent 70%)`
              : `radial-gradient(ellipse 75% 48% at 78% 0%, rgba(${albumPalette.accentLightRgb}, 0.14), transparent 72%), radial-gradient(ellipse 65% 45% at 15% 100%, rgba(${albumPalette.secondaryRgb}, 0.10), transparent 70%)`,
        }}
        aria-hidden="true"
      />

      {/* Desktop Left Sidebar (Adaptive Glass Navigation) */}
      <aside className="hidden md:flex md:w-64 lg:w-68 shrink-0 flex-col border-r border-zinc-200/80 dark:border-white/[0.08] bg-white/88 dark:bg-[#121214]/92 backdrop-blur-md z-20 h-full">
        <div className="px-6 py-6 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-3 text-left"
          >
            <img
              src="/pwa-192x192.png"
              alt="APU Music"
              className="w-9 h-9 rounded-xl shrink-0 shadow-sm object-cover"
            />
            <span className="font-display font-bold text-lg tracking-tight whitespace-nowrap">
              APU Music
            </span>
          </button>
        </div>

        <nav className="flex-1 px-3 space-y-1 overflow-y-auto apu-scroll-layer">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm transition-colors whitespace-nowrap ${
                  active
                    ? 'apu-accent-soft font-semibold'
                    : 'font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}

          {/* Quick Studio Tools in Desktop Sidebar: Hum Recognizer, Music Alarm & Ambience */}
          <div className="pt-4 px-1 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setRecognizerOpen(true)}
              className="min-h-[38px] px-2.5 rounded-xl bg-zinc-100/80 dark:bg-white/[0.05] hover:bg-[#fa243c]/12 hover:text-[#fa243c] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <AudioLines className="w-3.5 h-3.5 text-[#fa243c]" />
              <span>Hum ID</span>
            </button>
            <button
              type="button"
              onClick={() => setMusicAlarmOpen(true)}
              className="min-h-[38px] px-2.5 rounded-xl bg-zinc-100/80 dark:bg-white/[0.05] hover:bg-[#fa243c]/12 hover:text-[#fa243c] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <AlarmClock className="w-3.5 h-3.5 text-[#fa243c]" />
              <span>Alarm</span>
            </button>
            <button
              type="button"
              onClick={() => setAmbientModalOpen(true)}
              className={`col-span-2 min-h-[38px] px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                ambientActiveCount > 0
                  ? 'bg-[#fa243c]/15 text-[#fa243c] border border-[#fa243c]/30'
                  : 'bg-zinc-100/80 dark:bg-white/[0.05] hover:bg-[#fa243c]/12 hover:text-[#fa243c]'
              }`}
            >
              <CloudRain className="w-3.5 h-3.5 text-[#fa243c]" />
              <span>
                {ambientActiveCount > 0 ? `Ambience (${ambientActiveCount} active)` : 'Ambient Mixer'}
              </span>
            </button>
          </div>

          {playlists.length > 0 && (
            <div className="pt-5 px-3 space-y-2">
              <p className="text-xs font-medium text-zinc-400 dark:text-zinc-500">Your Playlists</p>
              {playlists.slice(0, 5).map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    const playable = pl.trackIds.filter((id) => trackMap.has(id));
                    if (playable.length > 0) {
                      setQueueIds(playable);
                      void playTrackById(playable[0], 0, true);
                    } else {
                      setLibraryFilter('playlists');
                      setExpandedPlaylistId(pl.id);
                      setActiveTab('library');
                    }
                  }}
                  className="w-full py-1.5 text-left text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white flex items-center gap-2 truncate"
                >
                  <ListMusic className="w-3.5 h-3.5 shrink-0 text-[#fa243c]" />
                  <span className="truncate">{pl.name}</span>
                </button>
              ))}
            </div>
          )}
        </nav>

        {/* Sidebar App Update & Version Card + Footer Controls */}
        <div className="p-4 border-t border-zinc-200/80 dark:border-white/[0.08] space-y-2.5 pb-4">
          <div
            className={`rounded-2xl p-2.5 border transition-colors ${
              activeTab === 'updates'
                ? 'border-[#fa243c]/50 bg-[#fa243c]/12'
                : hasAppUpdate
                ? 'border-[#fa243c]/45 bg-gradient-to-r from-[#fa243c]/15 to-transparent'
                : 'border-zinc-200/80 dark:border-white/10 bg-zinc-100/70 dark:bg-white/[0.04]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('updates')}
                className="flex-1 min-w-0 flex items-center gap-2.5 text-left"
              >
                <div className="relative w-8 h-8 rounded-xl bg-[#fa243c]/15 text-[#fa243c] flex items-center justify-center shrink-0">
                  <ArrowDownToLine className="w-4 h-4" />
                  {hasAppUpdate && (
                    <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#fa243c] ring-2 ring-white dark:ring-[#121214] animate-pulse" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                    {hasAppUpdate && latestRelease
                      ? `Update v${latestRelease.version}`
                      : 'App Updates'}
                  </p>
                  <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
                    v{installedVersion}
                    {hasAppUpdate ? ' · New release' : ' · Latest'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('updates')}
                title="Share APU Music APK or Download Link"
                aria-label="Share APU Music app"
                className="w-8 h-8 rounded-xl bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 text-zinc-700 dark:text-zinc-200 flex items-center justify-center shrink-0 transition-colors"
              >
                <Share2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={() => void install()}
              className="w-full min-h-[40px] px-3.5 rounded-xl bg-[#fa243c]/12 text-[#fa233b] dark:bg-[#fa243c]/20 dark:text-[#ff375f] text-xs font-semibold flex items-center justify-center gap-2 hover:bg-[#fa243c]/25 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Install App
            </button>
          )}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() =>
                setSettings((prev) => ({
                  ...prev,
                  theme: prev.theme === 'dark' ? 'light' : 'dark',
                }))
              }
              className="flex-1 min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
            >
              {settings.theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              {settings.theme === 'dark' ? 'Light' : 'Dark'}
            </button>

            <button
              type="button"
              onClick={() =>
                setSettings((prev) => ({ ...prev, offlineMode: !prev.offlineMode }))
              }
              className={`flex-1 min-h-[40px] px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                effectiveOfflineMode
                  ? 'border-[#fa243c]/50 bg-[#fa243c]/15 text-[#fa233b] dark:text-[#ff375f]'
                  : 'border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06]'
              }`}
            >
              {effectiveOfflineMode ? <WifiOff className="w-3.5 h-3.5" /> : <Cloud className="w-3.5 h-3.5" />}
              {effectiveOfflineMode ? 'Offline' : 'Online'}
            </button>
          </div>
        </div>
      </aside>

      {/* Adaptive Flex Main Content Shell (keeps Header, Scrollable Body & Docked MiniPlayer locked to 100dvh) */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden relative z-10">
        {/* YouTube Music-Inspired Compact Mobile Top Bar + Full Desktop Studio Header */}
        <header
          className="relative shrink-0 z-30 liquid-glass border-b border-zinc-200/70 dark:border-white/[0.07] px-3 sm:px-6 lg:px-8 h-14 md:h-16 flex items-center justify-between gap-2.5 sm:gap-3"
          style={
            activeTab === 'home' && settings.theme === 'dark'
              ? {
                  backgroundImage: `radial-gradient(ellipse 90% 130% at 50% -35%, rgba(${albumPalette.accentRgb}, 0.24), transparent 72%)`,
                }
              : undefined
          }
        >
          {/* Mobile Top-Left: APU Music Brand (opens menu) OR Back button when Search is active */}
          {activeTab === 'search' ? (
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              aria-label="Back to Home"
              className="flex md:hidden items-center justify-center w-10 h-10 -ml-1 rounded-full text-zinc-700 dark:text-white hover:bg-black/5 dark:hover:bg-white/10 active:scale-95 transition-all shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open APU Music menu"
              aria-expanded={mobileSidebarOpen}
              className="flex md:hidden items-center gap-2 min-h-[44px] pr-2 -ml-0.5 rounded-xl active:scale-95 transition-transform shrink-0"
            >
              <img
                src="/pwa-192x192.png"
                alt="APU Music"
                width={28}
                height={28}
                className="w-7 h-7 rounded-full shadow-xs object-cover shrink-0 block ring-1 ring-black/10 dark:ring-white/20"
              />
              <span className="font-display text-[19px] font-bold tracking-tight text-zinc-900 dark:text-white leading-none">
                APU Music
              </span>
            </button>
          )}

          {/* Search Input Form: Always visible on Desktop (md+), shown inline on Mobile only when Search tab is active */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setActiveTab('search');
            }}
            className={`${
              activeTab === 'search' ? 'flex' : 'hidden md:flex'
            } flex-1 min-w-0 max-w-2xl items-center gap-2`}
          >
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={headerSearchInputRef}
                type="search"
                value={searchQuery}
                onFocus={() => {
                  if (activeTab !== 'search') setActiveTab('search');
                }}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (e.target.value.trim().length > 0 && activeTab !== 'search') {
                    setActiveTab('search');
                  }
                }}
                placeholder="Search songs, artists..."
                className="w-full h-9 sm:h-10 pl-9 sm:pl-10 pr-10 rounded-full md:rounded-xl border border-zinc-200/80 dark:border-white/[0.09] bg-zinc-200/55 dark:bg-white/[0.06] text-xs sm:text-sm focus:outline-none focus:border-[#fa243c] transition-colors"
              />
              {mainYtLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#fa243c] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              ) : (
                <button
                  type="button"
                  onClick={() => setRecognizerOpen(true)}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-[#fa243c] transition-colors"
                  aria-label="Identify playing or hummed song"
                  title="Hum or identify song"
                >
                  <AudioLines className="w-4 h-4" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setVoiceOpen(true)}
              className="hidden sm:flex h-10 px-3 rounded-xl border border-zinc-200/90 dark:border-white/10 bg-zinc-200/60 dark:bg-white/[0.07] hover:border-[#fa2d48]/60 items-center justify-center gap-1.5 text-xs font-medium transition-colors shrink-0"
              aria-label="Open voice control and search"
            >
              <Mic className="w-4 h-4 text-[#fa2d48]" />
              <span className="whitespace-nowrap">Voice</span>
            </button>
          </form>

          {/* Right Action Cluster: Mobile = Updates Bell + Search Icon + Profile Avatar; Desktop = Theme + Bell + Settings + Profile */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* Mobile Updates Bell (with crisp red notification badge when update available) */}
            {activeTab !== 'search' && (
              <button
                type="button"
                onClick={() => setActiveTab('updates')}
                aria-label="App Updates and Notifications"
                title={`APU Music v${installedVersion} · Updates`}
                className={`relative flex md:hidden w-10 h-10 rounded-full items-center justify-center transition-colors active:scale-95 shrink-0 ${
                  activeTab === 'updates'
                    ? 'text-[#fa243c] bg-[#fa243c]/12'
                    : 'text-zinc-800 dark:text-white hover:bg-black/5 dark:hover:bg-white/10'
                }`}
              >
                <Bell className="w-[21px] h-[21px]" />
                {hasAppUpdate && (
                  <span className="absolute top-1.5 right-1.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#fa243c] text-white text-[9px] font-bold leading-none flex items-center justify-center ring-2 ring-white dark:ring-[#121214]">
                    1
                  </span>
                )}
              </button>
            )}

            {/* Mobile Search Trigger (opens Search tab & focuses search input) */}
            {activeTab !== 'search' && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('search');
                  window.setTimeout(() => {
                    headerSearchInputRef.current?.focus();
                  }, 60);
                }}
                aria-label="Search songs and artists"
                title="Search"
                className="flex md:hidden w-10 h-10 rounded-full items-center justify-center text-zinc-800 dark:text-white hover:bg-black/5 dark:hover:bg-white/10 active:scale-95 transition-colors shrink-0"
              >
                <Search className="w-[21px] h-[21px]" />
              </button>
            )}

            {/* Desktop Theme Toggle */}
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={settings.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={settings.theme === 'dark'}
              title={settings.theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="hidden md:flex w-9 h-9 min-w-[36px] max-w-[36px] max-h-[36px] rounded-full border border-zinc-200/90 dark:border-white/12 bg-zinc-200/60 dark:bg-white/[0.07] hover:border-[#fa243c]/60 text-zinc-700 dark:text-amber-300 items-center justify-center transition-all active:scale-95 shrink-0"
            >
              {settings.theme === 'dark' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4 text-zinc-700" />
              )}
            </button>

            {/* Desktop Updates Bell */}
            <button
              type="button"
              onClick={() => setActiveTab('updates')}
              className={`hidden md:flex relative w-9 h-9 min-w-[36px] max-w-[36px] max-h-[36px] rounded-full border items-center justify-center transition-colors shrink-0 ${
                activeTab === 'updates'
                  ? 'border-transparent apu-accent-bg text-white'
                  : hasAppUpdate
                  ? 'border-[#fa243c]/50 bg-[#fa243c]/15 text-[#fa243c]'
                  : 'border-zinc-200/90 dark:border-white/10 bg-zinc-200/60 dark:bg-white/[0.07] text-zinc-700 dark:text-zinc-200 hover:border-white/30'
              }`}
              aria-label="App Updates and Share"
              title={`APU Music v${installedVersion} · Updates & Share`}
            >
              <Bell className="w-4 h-4" />
              {hasAppUpdate && (
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#fa243c] ring-2 ring-white dark:ring-[#121214] animate-pulse" />
              )}
            </button>

            {/* Desktop Settings */}
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`hidden md:flex w-9 h-9 min-w-[36px] max-w-[36px] max-h-[36px] rounded-full border items-center justify-center transition-colors shrink-0 ${
                activeTab === 'settings'
                  ? 'border-transparent apu-accent-bg text-white'
                  : 'border-zinc-200/90 dark:border-white/10 bg-zinc-200/60 dark:bg-white/[0.07] text-zinc-700 dark:text-zinc-200 hover:border-white/30'
              }`}
              aria-label="Open Settings"
              title="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>

            {/* Profile Avatar (Mobile & Desktop) */}
            <button
              type="button"
              onClick={() => (user ? setActiveTab('settings') : void handleSignIn())}
              className="w-10 h-10 md:w-9 md:h-9 rounded-full flex items-center justify-center transition-colors shrink-0 p-0 active:scale-95"
              aria-label={user ? `Account: ${user.displayName || user.email}` : 'Sign in with Google'}
              title={user ? user.displayName || user.email || 'Account' : 'Sign in with Google'}
            >
              <span className="w-8 h-8 md:w-9 md:h-9 rounded-full border border-zinc-200/90 dark:border-white/15 bg-zinc-200/70 dark:bg-white/[0.1] hover:border-[#fa2d48]/60 flex items-center justify-center overflow-hidden">
                {user?.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Account'}
                    width={36}
                    height={36}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover block"
                  />
                ) : (
                  <span className="text-xs font-display font-bold text-[#fa2d48]">
                    {user ? (user.displayName || 'G').slice(0, 1).toUpperCase() : 'G'}
                  </span>
                )}
              </span>
            </button>
          </div>
        </header>

        {/* Automatic GitHub App Update Notification Banner (Full 1-Tap Download + Auto-Install) */}
        {hasAppUpdate && latestRelease && dismissedUpdateTag !== latestRelease.tagName && (() => {
          const bannerBusy =
            isUpdatingApp ||
            updatePhase === 'downloading' ||
            updatePhase === 'verifying' ||
            updatePhase === 'installing';
          const bannerBtnLabel =
            updatePhase === 'downloading'
              ? updateDownloadProgress !== null
                ? `Downloading ${updateDownloadProgress}%`
                : 'Downloading...'
              : updatePhase === 'verifying'
              ? 'Verifying...'
              : updatePhase === 'installing'
              ? 'Opening Installer...'
              : updatePhase === 'needs_permission'
              ? 'Allow & Install'
              : updatePhase === 'error'
              ? 'Retry Update'
              : hasNativeAndroidEngine() && isCachedUpdateReady
              ? 'Install Now'
              : 'Update Now';
          const bannerHeadline =
            updatePhase === 'downloading'
              ? `Downloading APU Music v${latestRelease.version}${
                  updateDownloadProgress !== null ? ` · ${updateDownloadProgress}%` : ''
                }`
              : updatePhase === 'verifying'
              ? `Verifying APU Music v${latestRelease.version}...`
              : updatePhase === 'installing'
              ? `Installing APU Music v${latestRelease.version}...`
              : updatePhase === 'needs_permission'
              ? 'Allow install permission — resumes automatically'
              : updatePhase === 'error'
              ? updateStatusMessage || 'Update failed — tap Retry'
              : hasNativeAndroidEngine() && isCachedUpdateReady
              ? `APU Music v${latestRelease.version} downloaded & ready`
              : `New update available: APU Music v${latestRelease.version}`;

          return (
            <div className="relative shrink-0 bg-gradient-to-r from-[#fa243c] via-[#e11d48] to-[#be123c] text-white px-3.5 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs shadow-md z-20 overflow-hidden">
              <div className="flex items-center gap-2 min-w-0">
                {bannerBusy ? (
                  <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4 shrink-0" />
                )}
                <span className="font-semibold truncate">{bannerHeadline}</span>
                {!bannerBusy && updatePhase === 'idle' && (
                  <span className="hidden md:inline text-white/85 truncate">
                    (installed: v{installedVersion})
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={bannerBusy}
                  onClick={() => void handleDownloadAppUpdate(false)}
                  className="min-h-[30px] px-3 rounded-lg bg-white text-black font-bold text-[11px] hover:bg-white/90 transition-colors inline-flex items-center gap-1.5 disabled:opacity-80 tabular-nums"
                >
                  {bannerBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ArrowDownToLine className="w-3.5 h-3.5" />
                  )}
                  {bannerBtnLabel}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('updates')}
                  className="min-h-[30px] px-2.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold text-[11px] transition-colors"
                >
                  Details
                </button>
                {!bannerBusy && (
                  <button
                    type="button"
                    onClick={() => {
                      saveDismissedUpdateTag(latestRelease.tagName);
                      setDismissedUpdateTagState(latestRelease.tagName);
                    }}
                    aria-label="Dismiss update notification"
                    className="w-7 h-7 rounded-lg hover:bg-white/15 flex items-center justify-center transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {bannerBusy && (
                <div className="absolute inset-x-0 bottom-0 h-[3px] bg-black/25">
                  <div
                    className="h-full bg-white transition-all duration-200"
                    style={{
                      width: `${
                        updatePhase === 'installing' || updatePhase === 'verifying'
                          ? 100
                          : Math.max(6, updateDownloadProgress ?? 10)
                      }%`,
                    }}
                  />
                </div>
              )}
            </div>
          );
        })()}

        {/* Connectivity / Offline Mode Banner */}
        {effectiveOfflineMode && (
          <div className="shrink-0 apu-accent-soft border-b apu-accent-ring px-3.5 sm:px-8 py-2 flex items-center justify-between gap-3 text-xs">
            <span className="font-medium truncate">
              {!isOnline
                ? 'No internet connection — playing from your offline audio vault.'
                : `Offline Listening Mode active · ${downloadedIds.size + importedTracks.length} downloaded tracks.`}
            </span>
            {isOnline && (
              <button
                type="button"
                onClick={() => setSettings((prev) => ({ ...prev, offlineMode: false }))}
                className="font-semibold underline whitespace-nowrap shrink-0"
              >
                Go Online
              </button>
            )}
          </div>
        )}

        {/* Scrollable Primary Viewport (60fps GPU scroll layer; flex-1 min-h-0 keeps bottom player docked) */}
        <main
          ref={mainScrollRef}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain apu-scroll-layer px-3.5 sm:px-6 lg:px-8 py-3.5 sm:py-6 max-w-7xl w-full mx-auto"
        >
          {/* HOME TAB */}
          {activeTab === 'home' && (
            <BitChordHomeView
              allTracks={allTracks}
              trackMap={trackMap}
              scrobbleHistory={scrobbleHistory}
              likedTrackIds={settings.likedTrackIds}
              favoriteArtists={settings.favoriteArtists || []}
              downloadedIds={downloadedIds}
              downloadingIds={downloadingIds}
              savedTrackIds={savedTrackIdSet}
              currentTrack={currentTrack}
              isPlaying={isPlaying}
              isOnline={isOnline}
              effectiveOfflineMode={effectiveOfflineMode}
              onPlayTrack={(track, list) => handlePlayFromSearch(track, list, false)}
              onTogglePlay={() => void handleTogglePlay()}
              onPlayNext={handlePlayNext}
              onAddToLibrary={handleAddYouTubeToLibrary}
              onToggleLike={handleToggleLike}
              onToggleFavoriteArtist={handleToggleFavoriteArtist}
              onOpenArtistSearch={handleOpenArtistPage}
              onToggleDownload={(id) => void handleToggleDownload(id)}
              onOpenMoodMix={() => setActiveTab('mood')}
              onOpenReplay={() => setActiveTab('replay')}
              onDisableOfflineMode={() =>
                setSettings((prev) => ({ ...prev, offlineMode: false }))
              }
              hideTopPicks={bitChordPrefs.hideTopPicks}
              hideHomeMoods={bitChordPrefs.hideHomeMoods}
              hideRecents={bitChordPrefs.hideRecents}
              hideHomeVideos={bitChordPrefs.hideHomeVideos}
              userName={user?.displayName || null}
              userPhotoUrl={user?.photoURL || null}
              isSignedIn={Boolean(user)}
              isSyncingGoogle={isSyncingGoogle}
              personalization={personalization}
              playlists={playlists}
              onSignIn={() => void handleSignIn()}
              onRefreshGoogleSync={() => {
                if (user) {
                  void syncGooglePersonalData(
                    { uid: user.uid, displayName: user.displayName },
                    { showSummaryToast: true }
                  );
                }
              }}
              onOpenPlaylist={(pl) => {
                setLibraryFilter('playlists');
                setExpandedPlaylistId(pl.id);
                setActiveTab('library');
              }}
              onPlayPlaylist={(pl) => {
                const playableIds = pl.trackIds.filter((id) => trackMap.has(id));
                if (playableIds.length > 0) {
                  startPlaylistQueueAndPlay(playableIds, playableIds[0], pl.name);
                } else {
                  showToast('Syncing playlist tracks — try again in a moment.');
                }
              }}
              onTogglePinPlaylist={(id) => void handleTogglePinPlaylist(id)}
              onOpenLikedSongs={() => {
                setLibraryFilter('liked');
                setActiveTab('library');
              }}
              resumeCheckpoint={resumeCheckpoint}
              onResumeLastSession={handleResumeLastSession}
              onDismissResumeCard={handleDismissResumeCard}
              scrollContainerRef={mainScrollRef}
              onRegisterHomeBackHandler={(fn) => {
                homeBackHandlerRef.current = fn;
              }}
            />
          )}

          {/* 30-SECOND VERTICAL MUSIC DISCOVERY FEED ("VIBE REELS") */}
          {activeTab === 'reels' && (
            <Suspense
              fallback={
                <div className="py-20 flex flex-col items-center justify-center gap-3 text-zinc-500">
                  <Loader2 className="w-6 h-6 animate-spin text-[#fa243c]" />
                  <p className="text-xs font-medium">Loading Vibe Reels...</p>
                </div>
              }
            >
              <VibeReelsView
                likedIds={new Set(settings.likedTrackIds)}
                isOnline={isOnline}
                effectiveOfflineMode={effectiveOfflineMode}
                onPlayFullTrack={(t, list) => handlePlayFromSearch(t, list, false)}
                onToggleLike={(t) => {
                  mergeYouTubeTracks([t]);
                  handleToggleLike(t.id);
                }}
                onAddToQueue={handleAddToQueue}
                onShareTrack={(t) => setShareTarget({ type: 'track', track: t })}
                onPauseMainPlayer={() => {
                  if (isPlaying) void handleTogglePlay();
                }}
              />
            </Suspense>
          )}

          {/* EXPLORE TAB (Trending India & Global Top 50, Shorts Top 50, Top Artists, Language Atlas & Moods) */}
          {activeTab === 'explore' && (
            <BitChordExploreView
              currentTrackId={currentTrack.id}
              isPlaying={isPlaying}
              isOnline={isOnline}
              effectiveOfflineMode={effectiveOfflineMode}
              savedTrackIds={savedTrackIdSet}
              favoriteArtists={settings.favoriteArtists || []}
              isSignedIn={Boolean(user)}
              chartCountry={bitChordPrefs.chartCountry || 'IN'}
              onChangeChartCountry={(code) => handleUpdateBitChordPrefs({ chartCountry: code })}
              onPlayTrack={(track, list) => handlePlayFromSearch(track, list, false)}
              onTogglePlay={() => void handleTogglePlay()}
              onPlayNext={handlePlayNext}
              onAddToLibrary={handleAddYouTubeToLibrary}
              onToggleFavoriteArtist={handleToggleFavoriteArtist}
              onSignIn={() => void handleSignIn()}
              onOpenMoodMix={() => setActiveTab('mood')}
              onDisableOfflineMode={() =>
                setSettings((prev) => ({ ...prev, offlineMode: false }))
              }
            />
          )}

          {/* BITCHORD REPLAY & MONTHLY WRAPPED INSIGHTS SCREEN */}
          {activeTab === 'replay' && (
            <BitChordReplayView
              scrobbleHistory={scrobbleHistory}
              trackMap={trackMap}
              currentTrackId={currentTrack.id}
              isPlaying={isPlaying}
              onPlayTrack={(track, list) => handlePlayFromSearch(track, list, false)}
              onTogglePlay={() => void handleTogglePlay()}
              onBack={() => setActiveTab('home')}
              onOpenArtist={handleOpenArtistPage}
              onCopySummary={(summary) => {
                void navigator.clipboard?.writeText(summary).catch(() => {});
                showToast('Wrapped summary copied to clipboard.');
              }}
            />
          )}

          {/* BITCHORD LISTENING HISTORY SCREEN */}
          {activeTab === 'history' && (
            <BitChordHistoryView
              scrobbleHistory={scrobbleHistory}
              trackMap={trackMap}
              savedTrackIds={savedTrackIdSet}
              currentTrackId={currentTrack.id}
              isPlaying={isPlaying}
              onPlayTrack={(track, list) => handlePlayFromSearch(track, list, false)}
              onTogglePlay={() => void handleTogglePlay()}
              onAddToLibrary={handleAddYouTubeToLibrary}
              onClearHistory={() => {
                setScrobbleHistory([]);
                showToast('Cleared local listening history.');
              }}
              onBack={() => setActiveTab('library')}
            />
          )}

          {/* BITCHORD FULL 11-CATEGORY SETTINGS HUB */}
          {activeTab === 'settings' && (
            <BitChordSettingsView
              user={user}
              settings={settings}
              prefs={{
                ...bitChordPrefs,
                playbackSpeed,
                skipSilence,
                automixBeta,
                autoScrobbleEnabled,
                sleepTimerFadeOut: sleepFadeOut,
              }}
              listenBrainzToken={listenBrainzToken}
              downloadedCount={downloadedIds.size + importedTracks.length + deviceLocalTracks.length}
              importedCount={importedTracks.length + deviceLocalTracks.length}
              offlineStorageBytes={offlineStorageBytes}
              sleepRemainingSec={sleepRemainingSec}
              onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
              onUpdatePrefs={handleUpdateBitChordPrefs}
              onChangeListenBrainzToken={handleSaveListenBrainzToken}
              onOpenEqualizer={() => setActiveTab('equalizer')}
              onOpenCloudSync={() => setActiveTab('sync')}
              onOpenJamRoom={() => setActiveTab('jam')}
              onOpenSleepTimer={() => setSleepModalOpen(true)}
              onOpenReplay={() => setActiveTab('replay')}
              onOpenLibraryOffline={() => {
                setLibraryFilter('offline');
                setActiveTab('library');
              }}
              onClearOfflineVault={() => void handleClearOfflineVault()}
              onImportLocalFiles={handleImportLocalFiles}
              onScanPhoneMusic={() => void handleScanPhoneMusic()}
              onSignIn={() => void handleSignIn()}
              onSignOut={() => void handleSignOut()}
              onExportBackup={handleExportBackup}
              onImportBackup={(jsonText) => {
                const file = new File([jsonText], 'apu-music-backup.json', {
                  type: 'application/json',
                });
                void handleImportBackup(file);
              }}
              onClearHistory={() => {
                setScrobbleHistory([]);
                showToast('Cleared local listening history.');
              }}
              onOpenCarMode={() => setCarModeOpen(true)}
              onOpenPitchLab={() => setPitchLabOpen(true)}
              onOpenImportExport={() => setImportExportOpen(true)}
              onOpenLibraryTools={() => setLibraryToolsOpen(true)}
              onOpenRingtoneMaker={() => setActiveTab('ringtone')}
              onNotify={showToast}
            />
          )}

          {/* SIDE PANEL RINGTONE MAKER STUDIO */}
          {activeTab === 'ringtone' && (
            <Suspense
              fallback={
                <div className="py-20 flex items-center justify-center text-sm text-zinc-500 dark:text-zinc-400">
                  Loading Ringtone Maker...
                </div>
              }
            >
              <RingtoneMakerView
                tracks={allTracks}
                downloadedIds={downloadedIds}
                onDownloadTrackForRingtone={async (track) => {
                  await handleToggleDownload(track.id, bitChordPrefs.downloadQuality, true);
                }}
                onNotify={showToast}
              />
            </Suspense>
          )}

          {/* APP UPDATES & SHARE APK / LINK VIEW */}
          {activeTab === 'updates' && (
            <Suspense
              fallback={
                <div className="py-20 flex items-center justify-center text-sm text-zinc-500 dark:text-zinc-400">
                  Loading App Updates...
                </div>
              }
            >
              <AppUpdatesView
                installedVersion={installedVersion}
                latestRelease={latestRelease}
                hasUpdate={hasAppUpdate}
                isChecking={isCheckingUpdate}
                checkError={updateCheckError}
                lastCheckedAt={lastUpdateCheckedAt}
                updateDownloadProgress={updateDownloadProgress}
                isUpdating={isUpdatingApp}
                updatePhase={updatePhase}
                updateStatusMessage={updateStatusMessage}
                isCachedUpdateReady={isCachedUpdateReady}
                onCheckNow={() => void handleCheckForUpdates(true, false)}
                onDownloadUpdate={() => void handleDownloadAppUpdate(false)}
                onForceRedownload={() => void handleDownloadAppUpdate(true)}
                onShareFullApk={() => void handleShareFullApk()}
                onShareDownloadLink={() => void handleShareAppLink()}
                onCopyApkLink={() => {
                  const link = latestRelease?.apkDownloadUrl || GITHUB_RELEASES_URL;
                  void navigator.clipboard?.writeText(link).catch(() => {});
                  showToast('Direct GitHub APK link copied to clipboard.');
                }}
              />
            </Suspense>
          )}

          {/* FULL BITCHORD / SPOTIFY SEARCH TAB (Official YouTube Music Artists, Albums, Songs, Videos & Library) */}
          {activeTab === 'search' && (
            <BitChordSearchView
              query={searchQuery}
              filter={searchSourceFilter}
              searchData={mainSearchData}
              ytLoading={mainYtLoading}
              ytError={mainYtError}
              libraryMatches={visibleTracks}
              allLibraryTracks={allTracks}
              savedTrackIds={savedTrackIdSet}
              downloadedIds={downloadedIds}
              likedTrackIds={settings.likedTrackIds}
              favoriteArtists={settings.favoriteArtists || []}
              squareVideoThumbnails={bitChordPrefs.squareVideoThumbnails}
              preferMusicOnly={bitChordPrefs.preferMusicOnly}
              currentTrackId={currentTrack.id}
              isPlaying={isPlaying}
              isOnline={isOnline}
              offlineMode={effectiveOfflineMode}
              onChangeQuery={setSearchQuery}
              onChangeFilter={setSearchSourceFilter}
              onPlayTrack={handlePlayFromSearch}
              onTogglePlay={() => void handleTogglePlay()}
              onPlayNext={handlePlayNext}
              onAddToQueue={handleAddToQueue}
              onAddToLibrary={handleAddYouTubeToLibrary}
              onToggleLike={handleToggleLike}
              onToggleFavoriteArtist={handleToggleFavoriteArtist}
              onToggleDownload={(id) => void handleToggleDownload(id)}
              onOpenLyrics={handleOpenLyricsForTrack}
              onShareTrack={(t) => setShareTarget({ type: 'track', track: t })}
              onOpenVoice={() => setVoiceOpen(true)}
              pendingArtistRequest={pendingArtistRequest}
              onConsumeArtistRequest={() => setPendingArtistRequest(null)}
            />
          )}

          {/* LIBRARY, FAVORITE ARTISTS & OFFLINE DOWNLOADS TAB */}
          {activeTab === 'library' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight">
                    Library
                  </h2>
                  <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                    {downloadedIds.size + importedTracks.length} offline · {settings.likedTrackIds.length} songs · {(settings.favoriteArtists || []).length} artists · {playlists.length} playlists
                  </p>
                </div>

                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setMusicAlarmOpen(true)}
                    className="min-h-[36px] px-3 rounded-xl bg-zinc-200/75 dark:bg-[#1c1c1e] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <AlarmClock className="w-3.5 h-3.5 text-[#fa2d48]" />
                    Music Alarm
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('ringtone')}
                    className="min-h-[36px] px-3 rounded-xl bg-zinc-200/75 dark:bg-[#1c1c1e] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Scissors className="w-3.5 h-3.5 text-[#fa2d48]" />
                    Ringtone
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportExportOpen(true)}
                    className="min-h-[36px] px-3 rounded-xl bg-zinc-200/75 dark:bg-[#1c1c1e] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#fa2d48]" />
                    Import / Export
                  </button>
                  <button
                    type="button"
                    onClick={() => setLibraryToolsOpen(true)}
                    className="min-h-[36px] px-3 rounded-xl bg-zinc-200/75 dark:bg-[#1c1c1e] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Wrench className="w-3.5 h-3.5 text-[#fa2d48]" />
                    Clean &amp; Tags
                  </button>
                  <button
                    type="button"
                    onClick={() => setCarModeOpen(true)}
                    className="min-h-[36px] px-3 rounded-xl bg-zinc-200/75 dark:bg-[#1c1c1e] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Car className="w-3.5 h-3.5 text-[#fa2d48]" />
                    Car Mode
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('history')}
                    className="min-h-[36px] px-3 rounded-xl bg-zinc-200/75 dark:bg-[#1c1c1e] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Clock className="w-3.5 h-3.5 text-[#fa2d48]" />
                    History
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('replay')}
                    className="min-h-[36px] px-3 rounded-xl bg-zinc-200/75 dark:bg-[#1c1c1e] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Disc3 className="w-3.5 h-3.5 text-[#fa2d48]" />
                    Replay
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('equalizer')}
                    className="min-h-[36px] px-3 rounded-xl bg-zinc-200/75 dark:bg-[#1c1c1e] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Sliders className="w-3.5 h-3.5 text-[#fa2d48]" />
                    Equalizer
                  </button>
                </div>
              </div>

              {/* Quick Smart Playlists (auto-updating mixes) */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  Quick Smart Playlists
                </p>
                <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1.5">
                  {smartPlaylists.map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      disabled={sp.tracks.length === 0}
                      onClick={() => {
                        if (sp.tracks.length === 0) return;
                        const ids = sp.tracks.map((t) => t.id);
                        setQueueIds(ids);
                        void playTrackById(ids[0], 0, true);
                        showToast(`Playing ${sp.title} (${ids.length} tracks)`);
                      }}
                      className="min-w-[168px] max-w-[190px] shrink-0 p-3.5 rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] hover:border-[#fa2d48]/50 text-left transition-colors disabled:opacity-45 flex flex-col justify-between gap-2"
                      style={{
                        backgroundImage: `linear-gradient(135deg, ${sp.accent}1a 0%, transparent 70%)`,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: sp.accent }}
                        />
                        <Play className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-display font-bold text-sm truncate">{sp.title}</p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                          {sp.subtitle}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center overflow-x-auto pb-1">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-200/75 dark:bg-[#1c1c1e]">
                  {(
                    [
                      { id: 'all', label: 'All Tracks' },
                      { id: 'offline', label: 'Offline Vault' },
                      { id: 'liked', label: 'Favorite Songs' },
                      { id: 'artists', label: 'Favorite Artists' },
                      { id: 'playlists', label: 'Playlists' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setLibraryFilter(tab.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        libraryFilter === tab.id
                          ? 'bg-white dark:bg-[#2c2c2e] text-zinc-950 dark:text-white shadow-sm'
                          : 'text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {libraryFilter === 'artists' ? (
                (settings.favoriteArtists || []).length === 0 ? (
                  <div className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-10 text-center space-y-4">
                    <p className="font-display font-semibold">No favorite artists yet</p>
                    <p className="text-sm text-zinc-500 dark:text-zinc-400">
                      Tap the Follow / Heart button on any artist in Search or on the Now Playing screen.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('search')}
                      className="min-h-[44px] px-5 rounded-xl bg-[#fa243c] hover:bg-[#e61e35] text-white font-semibold text-sm transition-colors"
                    >
                      Discover Artists
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
                    {(settings.favoriteArtists || []).map((artist) => (
                      <div
                        key={artist.id}
                        className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-4 flex flex-col items-center text-center relative group"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleFavoriteArtist({
                              id: artist.id,
                              browseId: artist.browseId,
                              name: artist.name,
                              thumbnail: artist.thumbnail,
                              subscribers: artist.subscribers,
                            })
                          }
                          aria-label={`Remove ${artist.name} from favorite artists`}
                          className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full flex items-center justify-center text-[#fa2d48] bg-zinc-100/90 dark:bg-white/[0.08] hover:scale-105 transition-transform"
                        >
                          <Heart className="w-3.5 h-3.5 fill-current" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery(artist.name);
                            setSearchSourceFilter('all');
                            setActiveTab('search');
                          }}
                          className="flex flex-col items-center w-full"
                        >
                          {artist.thumbnail ? (
                            <img
                              src={artist.thumbnail}
                              alt={artist.name}
                              referrerPolicy="no-referrer"
                              className="w-20 h-20 sm:w-24 sm:h-24 rounded-full object-cover shadow-md ring-2 ring-[#fa2d48]/30"
                            />
                          ) : (
                            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-zinc-200 dark:bg-white/10 flex items-center justify-center">
                              <UserRound className="w-9 h-9 text-zinc-400" />
                            </div>
                          )}
                          <p className="font-display font-bold text-sm mt-3 truncate w-full group-hover:text-[#fa2d48] transition-colors">
                            {artist.name}
                          </p>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate w-full mt-0.5">
                            {artist.subscribers || 'Favorite Artist'}
                          </p>
                        </button>
                      </div>
                    ))}
                  </div>
                )
              ) : libraryFilter === 'playlists' ? (
                <div className="space-y-4">
                  {/* Sync YouTube Playlists Banner */}
                  {isOnline && !effectiveOfflineMode && (
                    <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-white dark:bg-[#1c1c1e] px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-900 dark:text-white">
                          {user ? 'YouTube & Cloud Playlists' : 'Import your YouTube Playlists'}
                        </p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {user
                            ? 'Refresh to pull newly added playlists and tracks from your Google YouTube account.'
                            : 'Sign in with Google to import all your YouTube & YouTube Music playlists automatically.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isSyncingGoogle}
                        onClick={() => {
                          if (user) {
                            void syncGooglePersonalData(
                              { uid: user.uid, displayName: user.displayName },
                              { showSummaryToast: true }
                            );
                          } else {
                            void handleSignIn();
                          }
                        }}
                        className="min-h-[34px] px-3.5 rounded-xl bg-[#fa243c] hover:bg-[#e11d38] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isSyncingGoogle ? 'animate-spin' : ''}`} />
                        {user ? (isSyncingGoogle ? 'Syncing...' : 'Sync YouTube Playlists') : 'Sign In with Google'}
                      </button>
                    </div>
                  )}

                  {/* Smart Auto-Playlists (Auto-Updating Mixes from Listening Activity) */}
                  {smartAutoPlaylists.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <div>
                          <h2 className="text-lg font-display font-bold tracking-tight">
                            Smart Auto-Playlists
                          </h2>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400">
                            Updated automatically from your plays, favorites, and offline vault
                          </p>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-zinc-400">
                          {smartAutoPlaylists.length} mixes
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {smartAutoPlaylists.map((sp) => {
                          const covers = sp.tracks
                            .map((t) => t.coverUrl)
                            .filter(Boolean)
                            .slice(0, 4);
                          const isExpanded = expandedSmartPlaylistId === sp.id;
                          return (
                            <div
                              key={sp.id}
                              className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-5 flex flex-col justify-between gap-4"
                            >
                              <div className="flex items-start gap-3.5">
                                <div
                                  className="w-16 h-16 rounded-2xl overflow-hidden shrink-0 shadow-sm grid grid-cols-2 grid-rows-2"
                                  style={{
                                    background: `linear-gradient(135deg, ${sp.accentFrom}, ${sp.accentTo})`,
                                  }}
                                >
                                  {covers.length >= 4 ? (
                                    covers.map((src, idx) => (
                                      <img
                                        key={`${sp.id}-c-${idx}`}
                                        src={src}
                                        alt=""
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover"
                                      />
                                    ))
                                  ) : covers.length > 0 ? (
                                    <img
                                      src={covers[0]}
                                      alt={sp.title}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover col-span-2 row-span-2"
                                    />
                                  ) : (
                                    <div className="col-span-2 row-span-2 flex items-center justify-center text-white">
                                      <Sparkles className="w-6 h-6" />
                                    </div>
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                    {sp.updatedLabel} ·{' '}
                                    <span className="font-mono tabular-nums">{sp.tracks.length}</span>{' '}
                                    {sp.tracks.length === 1 ? 'track' : 'tracks'}
                                  </p>
                                  <h3 className="text-base sm:text-lg font-display font-bold mt-0.5 truncate">
                                    {sp.title}
                                  </h3>
                                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 line-clamp-2">
                                    {sp.subtitle}
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    nativeHaptic('medium');
                                    const ids = sp.tracks.map((t) => t.id);
                                    if (ids.length > 0) {
                                      startPlaylistQueueAndPlay(ids, ids[0], sp.title);
                                    }
                                  }}
                                  className="min-h-[38px] px-4 rounded-xl bg-[#fa243c] hover:bg-[#e61e35] text-white font-semibold text-xs flex items-center gap-1.5 transition-colors"
                                >
                                  <Play className="w-3.5 h-3.5 fill-current" />
                                  Play
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    nativeHaptic('light');
                                    const shuffled = [...sp.tracks]
                                      .sort(() => Math.random() - 0.5)
                                      .map((t) => t.id);
                                    if (shuffled.length > 0) {
                                      setShuffle(true);
                                      startPlaylistQueueAndPlay(shuffled, shuffled[0], sp.title);
                                    }
                                  }}
                                  className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium flex items-center gap-1.5 hover:border-[#fa243c]/60"
                                >
                                  <Shuffle className="w-3.5 h-3.5" />
                                  Shuffle
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    nativeHaptic('light');
                                    const savedCopy: UserPlaylist = {
                                      id: `pl-smart-${Date.now()}`,
                                      name: sp.title,
                                      description: sp.subtitle,
                                      mood: 'Smart Mix',
                                      accentColor: sp.accentFrom,
                                      recommendedEqPreset: 'Studio Flat',
                                      trackIds: sp.tracks.map((t) => t.id),
                                      createdAt: Date.now(),
                                      isOfflineSynced: sp.id === 'smart-offline-ready',
                                    };
                                    setPlaylists((prev) => [savedCopy, ...prev]);
                                    showToast(`Saved "${sp.title}" to your playlists.`);
                                  }}
                                  className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium flex items-center gap-1.5 hover:border-[#fa243c]/60"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  Save Copy
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedSmartPlaylistId(isExpanded ? null : sp.id)
                                  }
                                  className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium flex items-center gap-1 hover:border-[#fa243c]/60 ml-auto"
                                >
                                  {isExpanded ? (
                                    <ChevronUp className="w-3.5 h-3.5" />
                                  ) : (
                                    <ChevronDown className="w-3.5 h-3.5" />
                                  )}
                                  {isExpanded ? 'Hide' : 'Tracks'}
                                </button>
                              </div>

                              {isExpanded && (
                                <div className="pt-2 border-t border-zinc-200/70 dark:border-white/[0.08] space-y-1 max-h-64 overflow-y-auto">
                                  {sp.tracks.slice(0, 12).map((tr, idx) => (
                                    <button
                                      key={`${sp.id}-${tr.id}`}
                                      type="button"
                                      onClick={() => {
                                        startPlaylistQueueAndPlay(
                                          sp.tracks.map((t) => t.id),
                                          tr.id,
                                          sp.title,
                                          tr
                                        );
                                      }}
                                      className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/[0.05] text-left transition-colors"
                                    >
                                      <span className="w-5 text-[11px] font-mono tabular-nums text-zinc-400">
                                        {idx + 1}
                                      </span>
                                      <img
                                        src={tr.coverUrl}
                                        alt=""
                                        referrerPolicy="no-referrer"
                                        className="w-8 h-8 rounded-lg object-cover shrink-0"
                                      />
                                      <div className="min-w-0 flex-1">
                                        <p className="text-xs font-semibold truncate">{tr.title}</p>
                                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                          {tr.artist}
                                        </p>
                                      </div>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {playlists.length === 0 ? (
                    <div className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-10 text-center space-y-4">
                      <p className="font-display font-semibold">No saved playlists yet</p>
                      <p className="text-sm text-zinc-500 dark:text-zinc-400">
                        Sync your YouTube account or create a personalized mix based on your mood.
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('mood')}
                        className="min-h-[44px] px-5 rounded-xl bg-[#fa243c] hover:bg-[#e61e35] text-white font-semibold text-sm transition-colors"
                      >
                        Open Mood Generator
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {[...playlists]
                        .sort((a, b) => {
                          if (Boolean(a.isPinned) !== Boolean(b.isPinned)) {
                            return a.isPinned ? -1 : 1;
                          }
                          if (a.isPinned && b.isPinned) {
                            return (b.pinnedAt || 0) - (a.pinnedAt || 0);
                          }
                          return 0;
                        })
                        .map((pl) => {
                        const resolvedTracks = pl.trackIds
                          .map((id) => trackMap.get(id))
                          .filter((t): t is Track => Boolean(t));
                        const covers = resolvedTracks
                          .map((t) => t.coverUrl)
                          .filter(Boolean)
                          .slice(0, 4);
                        const isExpanded = expandedPlaylistId === pl.id;

                        return (
                          <div
                            key={pl.id}
                            className={`rounded-3xl border bg-white dark:bg-[#1c1c1e] p-5 flex flex-col justify-between gap-4 transition-colors ${
                              pl.isPinned
                                ? 'border-[var(--apu-accent)]/45 shadow-sm'
                                : 'border-zinc-200 dark:border-white/10'
                            }`}
                          >
                            <div className="flex items-start gap-3.5">
                              {/* Cover Art Mosaic */}
                              <div className="w-16 h-16 rounded-2xl overflow-hidden bg-zinc-200 dark:bg-white/10 shrink-0 shadow-sm grid grid-cols-2 grid-rows-2">
                                {covers.length >= 4 ? (
                                  covers.map((src, idx) => (
                                    <img
                                      key={`${pl.id}-c-${idx}`}
                                      src={src}
                                      alt=""
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover"
                                    />
                                  ))
                                ) : covers.length > 0 ? (
                                  <img
                                    src={covers[0]}
                                    alt={pl.name}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover col-span-2 row-span-2"
                                  />
                                ) : (
                                  <div
                                    className="col-span-2 row-span-2 flex items-center justify-center text-white"
                                    style={{ backgroundColor: pl.accentColor || '#fa243c' }}
                                  >
                                    <ListMusic className="w-6 h-6" />
                                  </div>
                                )}
                              </div>

                              <div className="min-w-0 flex-1">
                                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                  {pl.mood} · {resolvedTracks.length || pl.trackIds.length} tracks · EQ: {pl.recommendedEqPreset}
                                </p>
                                <h3 className="text-base sm:text-lg font-display font-bold mt-0.5 truncate">
                                  {pl.name}
                                </h3>
                                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 line-clamp-2">
                                  {pl.description}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  const playableIds = resolvedTracks.map((t) => t.id);
                                  if (playableIds.length > 0) {
                                    startPlaylistQueueAndPlay(playableIds, playableIds[0], pl.name);
                                  } else {
                                    showToast('Syncing playlist tracks — try again in a moment.');
                                  }
                                }}
                                className="min-h-[38px] px-4 rounded-xl bg-[#fa243c] hover:bg-[#e61e35] text-white font-semibold text-xs flex items-center gap-1.5 transition-colors"
                              >
                                <Play className="w-3.5 h-3.5 fill-current" />
                                Play
                              </button>
                              <button
                                type="button"
                                onClick={() => setExpandedPlaylistId(isExpanded ? null : pl.id)}
                                className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium flex items-center gap-1.5 hover:border-[#fa243c]/60"
                              >
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                                {isExpanded ? 'Hide Songs' : 'View Songs'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDownloadTracksBatch(resolvedTracks.map((t) => t.id))}
                                className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium flex items-center gap-1.5 hover:border-[#fa243c]/60"
                              >
                                <Download className="w-3.5 h-3.5" />
                                Offline
                              </button>
                                <button
                                  type="button"
                                  onClick={() => void handleTogglePinPlaylist(pl.id)}
                                  className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                                    pl.isPinned
                                      ? 'apu-accent-soft border-[var(--apu-accent)]'
                                      : 'border-zinc-200 dark:border-white/10 hover:border-[var(--apu-accent)]/60'
                                  }`}
                                  aria-label={pl.isPinned ? `Unpin ${pl.name}` : `Pin ${pl.name}`}
                                >
                                  {pl.isPinned ? (
                                    <PinOff className="w-3.5 h-3.5" />
                                  ) : (
                                    <Pin className="w-3.5 h-3.5" />
                                  )}
                                  {pl.isPinned ? 'Pinned' : 'Pin'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setShareTarget({ type: 'playlist', playlist: pl })}
                                  className="min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium flex items-center gap-1.5 hover:border-[var(--apu-accent)]/60"
                                >
                                  <Share2 className="w-3.5 h-3.5" />
                                  Share
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeletePlaylist(pl.id)}
                                  className="min-h-[44px] min-w-[44px] ml-auto flex items-center justify-center rounded-xl text-zinc-400 hover:text-red-500"
                                  aria-label={`Delete ${pl.name}`}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>

                            {/* Expandable Tracklist Inside Playlist Card */}
                            {isExpanded && (
                              <div className="pt-2 border-t border-zinc-100 dark:border-white/[0.07] max-h-72 overflow-y-auto divide-y divide-zinc-100 dark:divide-white/[0.05]">
                                {resolvedTracks.length === 0 ? (
                                  <p className="text-xs text-zinc-500 py-4 text-center">
                                    Loading tracks for this playlist...
                                  </p>
                                ) : (
                                  resolvedTracks.map((tr, ti) => (
                                    <button
                                      key={`${pl.id}-tr-${tr.id}`}
                                      type="button"
                                      onClick={() => {
                                        startPlaylistQueueAndPlay(
                                          resolvedTracks.map((x) => x.id),
                                          tr.id,
                                          pl.name,
                                          tr
                                        );
                                      }}
                                      className="w-full py-2 flex items-center gap-3 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.04] rounded-xl px-1.5 transition-colors"
                                    >
                                      <span className="text-[11px] font-mono text-zinc-400 w-5 text-right shrink-0">
                                        {ti + 1}
                                      </span>
                                      <img
                                        src={tr.coverUrl}
                                        alt={tr.title}
                                        referrerPolicy="no-referrer"
                                        className="w-9 h-9 rounded-lg object-cover shrink-0"
                                      />
                                      <div className="min-w-0 flex-1">
                                        <p className="text-xs font-semibold truncate">{tr.title}</p>
                                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                          {tr.artist}
                                        </p>
                                      </div>
                                      <Play className="w-3.5 h-3.5 text-[#fa243c] shrink-0" />
                                    </button>
                                  ))
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {/* YouTube Liked Songs Sync Strip when viewing Favorite Songs */}
                  {libraryFilter === 'liked' && isOnline && !effectiveOfflineMode && (
                    <div className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-gradient-to-r from-[#fa243c]/10 via-white to-white dark:from-[#fa243c]/15 dark:via-[#1c1c1e] dark:to-[#1c1c1e] px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-900 dark:text-white flex items-center gap-1.5">
                          <Heart className="w-3.5 h-3.5 text-[#fa243c] fill-current" />
                          {user
                            ? `Liked Songs (${libraryTracks.length} synced)`
                            : 'Import your previously liked YouTube songs'}
                        </p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {user
                            ? 'Pull all your previously liked songs from YouTube & YouTube Music directly into this list.'
                            : 'Sign in with Google to import your YouTube Liked Songs playlist.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isSyncingGoogle}
                        onClick={() => {
                          if (user) {
                            void syncGooglePersonalData(
                              { uid: user.uid, displayName: user.displayName },
                              { showSummaryToast: true }
                            );
                          } else {
                            void handleSignIn();
                          }
                        }}
                        className="min-h-[34px] px-3.5 rounded-xl bg-[#fa243c] hover:bg-[#e11d38] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isSyncingGoogle ? 'animate-spin' : ''}`} />
                        {user
                          ? isSyncingGoogle
                            ? 'Syncing...'
                            : 'Sync YouTube Likes'
                          : 'Sign In with Google'}
                      </button>
                    </div>
                  )}

                  {libraryTracks.length === 0 ? (
                    <div className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-10 text-center space-y-4">
                      <p className="font-display font-semibold">
                        {libraryFilter === 'offline'
                          ? 'Your Offline Audio Vault is empty'
                          : 'No favorite tracks saved yet'}
                      </p>
                      <p className="text-sm text-zinc-500 dark:text-zinc-400">
                        {libraryFilter === 'offline'
                          ? 'Download tracks to listen anywhere with zero internet connection.'
                          : 'Tap Sync YouTube Likes above or tap the heart icon on any song.'}
                      </p>
                      {libraryFilter === 'offline' && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleDownloadTracksBatch(INITIAL_TRACKS.slice(0, 6).map((t) => t.id))
                          }
                          className="min-h-[44px] px-5 rounded-xl bg-[#fa243c] hover:bg-[#e61e35] text-white font-semibold text-sm transition-colors"
                        >
                          Download Top 6 Tracks Offline
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
                      {libraryTracks.map((t) => {
                        const isDl = downloadedIds.has(t.id) || Boolean(t.isLocalImport);
                        const liked = settings.likedTrackIds.includes(t.id);
                        return (
                          <div
                            key={t.id}
                            className="px-4 sm:px-6 py-3.5 flex items-center gap-4 hover:bg-zinc-50 dark:hover:bg-white/[0.03]"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setQueueIds(libraryTracks.map((x) => x.id));
                                void playTrackById(t.id, 0, true);
                              }}
                              className="flex items-center gap-3.5 flex-1 min-w-0 text-left"
                            >
                              <img
                                src={t.coverUrl}
                                alt={t.title}
                                referrerPolicy="no-referrer"
                                className="w-11 h-11 rounded-xl object-cover shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="font-medium text-sm truncate">{t.title}</p>
                                <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                                  {t.artist} · {t.formatLabel} · {t.sizeMb} MB
                                </p>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePlayNext(t)}
                              className="hidden sm:flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                              aria-label={`Play ${t.title} next`}
                              title="Play Next"
                            >
                              <ListPlus className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleLike(t.id)}
                              className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl ${
                                liked ? 'text-[#fa243c]' : 'text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                              }`}
                              aria-label="Toggle favorite"
                            >
                              <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleDownload(t.id)}
                              className={`min-h-[38px] px-3 rounded-xl text-xs font-medium flex items-center gap-1.5 ${
                                isDl
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                  : 'border border-zinc-200 dark:border-white/10'
                              }`}
                            >
                              {isDl ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
                              {isDl ? 'Offline' : 'Save'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* MOOD GENERATOR TAB */}
          {activeTab === 'mood' && (
            <MoodGeneratorView
              catalog={allTracks}
              initialPrompt={moodPromptSeed}
              onPlayPlaylist={(ids) => {
                if (ids.length === 0) return;
                startPlaylistQueueAndPlay(ids, ids[0], 'Mood Mix');
              }}
              onSavePlaylist={(pl) => void handleSavePlaylist(pl)}
              onDownloadTracks={(ids) => void handleDownloadTracksBatch(ids)}
              onApplyEqPreset={(name, gains) => {
                setSettings((prev) => ({ ...prev, eqPreset: name, eqGains: [...gains] }));
                showToast(`Applied ${name} 15-band EQ preset.`);
              }}
            />
          )}

          {/* APU JAM TAB */}
          {activeTab === 'jam' && (
            <JamRoomView
              user={user}
              activeRoom={activeJamRoom}
              messages={jamMessages}
              catalog={allTracks}
              currentTrack={currentTrack}
              onSignIn={() => void handleSignIn()}
              onCreateRoom={async (title) => {
                if (!user) return;
                const roomId = await createJamRoom(
                  user.uid,
                  user.displayName || 'APU Host',
                  title,
                  currentTrack.id,
                  currentTime,
                  isPlaying
                );
                setActiveJamId(roomId);
                showToast(`Live Jam Room ${roomId} started.`);
              }}
              onJoinRoom={(code) => {
                setActiveJamId(code);
              }}
              onLeaveRoom={() => {
                setActiveJamId(null);
                setActiveJamRoom(null);
              }}
              onEndRoom={async () => {
                if (!activeJamRoom) return;
                await endJamRoom(activeJamRoom.roomId);
                setActiveJamId(null);
                setActiveJamRoom(null);
                showToast('APU Jam session ended.');
              }}
              onSendMessage={async (text, trackId) => {
                if (!user || !activeJamRoom) return;
                await sendJamMessage(
                  activeJamRoom.roomId,
                  user.uid,
                  user.displayName || 'Listener',
                  text,
                  trackId
                );
              }}
              onHostSelectTrack={(trackId) => {
                void playTrackById(trackId, 0, true);
              }}
              onShareRoom={(room) =>
                setShareTarget({
                  type: 'jam',
                  jamCode: room.roomId,
                  jamTitle: room.title,
                })
              }
            />
          )}

          {/* YOUTUBE MUSIC STREAMING & PLAYLIST IMPORTER TAB */}
          {activeTab === 'youtube' && (
            <YouTubeStreamView
              initialQuery={youtubeQuerySeed}
              currentTrackId={currentTrack.id}
              isPlaying={isPlaying}
              isOnline={isOnline}
              onPlayYouTubeTrack={(track, queueTracks) => {
                const batch = queueTracks && queueTracks.length > 0 ? queueTracks : [track];
                handlePlayFromSearch(track, batch, false);
              }}
              onAddYouTubeTrackToLibrary={(track) => {
                setYoutubeTracks((prev) =>
                  prev.some((t) => t.id === track.id) ? prev : [track, ...prev]
                );
                showToast(`Added "${track.title}" to your APU Music Library.`);
              }}
              onSaveImportedPlaylist={(playlist, tracks) => {
                setYoutubeTracks((prev) => {
                  const byId = new Map(prev.map((t) => [t.id, t]));
                  tracks.forEach((t) => byId.set(t.id, t));
                  return Array.from(byId.values());
                });
                void handleSavePlaylist(playlist);
              }}
            />
          )}

          {/* 15-BAND PARAMETRIC EQUALIZER TAB */}
          {activeTab === 'equalizer' && (
            <EqualizerPanel
              gains={settings.eqGains}
              activePreset={settings.eqPreset}
              adaptiveEnv={settings.adaptiveEnv}
              crossfadeSec={settings.crossfadeSec}
              replayGain={settings.replayGain}
              playbackSpeed={playbackSpeed}
              skipSilence={skipSilence}
              automixBeta={automixBeta}
              isPlaying={isPlaying}
              accentHex={currentTrack.accentHex}
              headphoneAutoEq={bitChordPrefs.headphoneAutoEq ?? true}
              activeHeadphoneProfileId={bitChordPrefs.activeHeadphoneProfileId ?? ''}
              detectedAudioDevice={detectedAudioDevice}
              onToggleHeadphoneAutoEq={(enabled) => {
                handleUpdateBitChordPrefs({ headphoneAutoEq: enabled });
                showToast(
                  enabled
                    ? 'Headphone Auto-EQ enabled — switches automatically on connect.'
                    : 'Headphone Auto-EQ paused.'
                );
              }}
              onSelectHeadphoneProfile={(profile: HeadphoneEqProfile) => {
                setSettings((prev) => ({
                  ...prev,
                  eqPreset: profile.name,
                  eqGains: [...profile.gains],
                }));
                handleUpdateBitChordPrefs({ activeHeadphoneProfileId: profile.id });
                showToast(`Applied ${profile.name} Auto-EQ curve.`);
              }}
              onScanAudioDevices={() => void scanConnectedHeadphones(true)}
              onChangeBand={(idx, val) =>
                setSettings((prev) => {
                  const next = [...prev.eqGains];
                  next[idx] = val;
                  return { ...prev, eqPreset: 'Custom Curve', eqGains: next };
                })
              }
              onSelectPreset={(name, gains) =>
                setSettings((prev) => ({ ...prev, eqPreset: name, eqGains: [...gains] }))
              }
              onChangeAdaptiveEnv={(mode: AdaptiveEnvMode) =>
                setSettings((prev) => ({ ...prev, adaptiveEnv: mode }))
              }
              onChangeCrossfade={(sec) =>
                setSettings((prev) => ({ ...prev, crossfadeSec: sec }))
              }
              onToggleReplayGain={(enabled) =>
                setSettings((prev) => ({ ...prev, replayGain: enabled }))
              }
              onChangePlaybackSpeed={(rate) => {
                setPlaybackSpeed(rate);
                showToast(`Playback speed set to ${rate}×`);
              }}
              onToggleSkipSilence={(enabled) => {
                setSkipSilence(enabled);
                showToast(enabled ? 'Skip Silence enabled.' : 'Skip Silence disabled.');
              }}
              onToggleAutomixBeta={(enabled) => {
                setAutomixBeta(enabled);
                showToast(enabled ? 'AutoMix DJ Transitions (Beta) enabled.' : 'AutoMix DJ disabled.');
              }}
            />
          )}

          {/* CLOUD SYNC, DEVICES, SCROBBLING & BACKUP TAB */}
          {activeTab === 'sync' && (
            <SyncAndDevicesView
              user={user}
              isOnline={isOnline}
              offlineMode={settings.offlineMode}
              currentDeviceId={deviceInfo.deviceId}
              currentDeviceName={deviceInfo.deviceName}
              devices={devices}
              downloadedCount={downloadedIds.size + importedTracks.length}
              offlineStorageBytes={offlineStorageBytes}
              pendingSyncCount={pendingSyncCount}
              lastSyncedAt={lastSyncedAt}
              isSyncing={isSyncing}
              isBatchDownloading={isBatchDownloading}
              scrobbleHistory={scrobbleHistory}
              listenBrainzToken={listenBrainzToken}
              autoScrobbleEnabled={autoScrobbleEnabled}
              onSignIn={() => void handleSignIn()}
              onSignOut={() => void handleSignOut()}
              onToggleOfflineMode={(val) => setSettings((prev) => ({ ...prev, offlineMode: val }))}
              onPushCurrentDevice={handlePushCurrentDevice}
              onHandoffFromDevice={handleHandoffFromDevice}
              onFlushOfflineSync={() => flushOfflineSyncQueue()}
              onDownloadAllLibrary={() => handleDownloadTracksBatch(INITIAL_TRACKS.map((t) => t.id))}
              onClearOfflineVault={handleClearOfflineVault}
              onImportLocalFiles={handleImportLocalFiles}
              onSaveListenBrainzToken={handleSaveListenBrainzToken}
              onToggleAutoScrobble={setAutoScrobbleEnabled}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
            />
          )}
        </main>

        {/* Docked Adaptive Bottom Chrome (Bloomee Floating Frosted-Glass Mini Player + Mobile 4-Tab Nav) */}
        <div
          className={`shrink-0 z-30 w-full relative pb-[env(safe-area-inset-bottom)] ${
            bitChordPrefs.floatingGlassPlayer !== false
              ? 'bg-transparent'
              : 'apu-surface-bg border-t border-zinc-200/80 dark:border-white/[0.08]'
          }`}
        >
          {/* Floating Audio Quality Selector Popover directly above Player Bar */}
          {playerQualityMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setPlayerQualityMenuOpen(false)}
                aria-hidden="true"
              />
              <div className="absolute bottom-full right-3 sm:right-6 mb-2 z-50 w-72 rounded-2xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#16161a] shadow-2xl p-2 space-y-1">
                <div className="px-2.5 py-1.5 flex items-center justify-between border-b border-zinc-100 dark:border-white/[0.08]">
                  <span className="text-xs font-display font-bold">Streaming Quality</span>
                  <span className="text-[10px] font-mono uppercase apu-accent-text">
                    {bitChordPrefs.audioQualityWifi}
                  </span>
                </div>
                {PLAYER_QUALITY_OPTIONS.map((opt) => {
                  const active = bitChordPrefs.audioQualityWifi === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectStreamQuality(opt.id)}
                      className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 text-left transition-colors ${
                        active
                          ? 'apu-accent-soft font-semibold'
                          : 'hover:bg-zinc-100 dark:hover:bg-white/[0.07]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-display font-bold leading-tight">{opt.label}</p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {opt.spec}
                        </p>
                      </div>
                      {active && <Check className="w-4 h-4 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {/* Bloomee-Style Floating Frosted-Glass Mini Player (or Classic Liquid Glass Dock) */}
          <div
            className={
              bitChordPrefs.floatingGlassPlayer !== false
                ? 'px-3 pt-1 pb-2 md:px-5 md:py-3'
                : 'px-2.5 pt-2 pb-1.5 md:px-4 md:py-2.5'
            }
          >
            <div
              className={
                bitChordPrefs.floatingGlassPlayer !== false
                  ? 'rounded-[22px] apu-floating-glass overflow-hidden transition-all duration-300'
                  : 'rounded-2xl liquid-glass border border-zinc-200/80 dark:border-white/12 shadow-[0_8px_24px_rgba(0,0,0,0.14)] dark:shadow-[0_10px_32px_rgba(0,0,0,0.58)] overflow-hidden'
              }
            >
              {/* Top 2.5px Album-Adaptive Real-Time Progress Indicator */}
              <div className="h-[2.5px] w-full bg-zinc-200/70 dark:bg-white/10">
                <div
                  className="h-full apu-accent-bg transition-[width] duration-300 ease-linear"
                  style={{ width: `${Math.min(100, (currentTime / Math.max(1, duration)) * 100)}%` }}
                />
              </div>

              <div className="px-2.5 sm:px-5 py-2 flex items-center justify-between gap-2 sm:gap-5">
                {/* Active Track Summary (tap opens full-screen Now Playing) */}
                <button
                  type="button"
                  onClick={() => openNowPlaying('player')}
                  className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 md:flex-none md:w-64 lg:w-72 text-left group"
                >
                  <img
                    src={currentTrack.coverUrl}
                    alt={currentTrack.title}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl object-cover shrink-0 shadow-sm"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="font-display font-semibold text-xs sm:text-sm truncate transition-colors">
                        {currentTrack.title}
                      </p>
                      {autoMixStatus.active && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full apu-accent-soft border apu-accent-ring text-[9px] font-bold uppercase tracking-wider shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full apu-accent-bg animate-ping" />
                          AutoMix
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      {autoMixStatus.active && autoMixStatus.phase === 'out' && autoMixStatus.nextTitle
                        ? `AutoMix → ${autoMixStatus.nextTitle}`
                        : currentTrack.artist}
                    </p>
                  </div>
                </button>

                {/* Center Transport & Scrubber */}
                <div className="flex flex-col items-center gap-1 md:flex-1 md:max-w-lg shrink-0">
                  <div className="flex items-center gap-1 sm:gap-3">
                    {/* Mobile Inline Audio Quality Selector Button right on Player Bar */}
                    <button
                      type="button"
                      onClick={() => setPlayerQualityMenuOpen((v) => !v)}
                      className="flex md:hidden h-8 px-2 rounded-lg apu-accent-soft border apu-accent-ring items-center gap-1 text-[10px] font-bold tracking-tight whitespace-nowrap shrink-0"
                      aria-label="Select audio quality"
                      title="Select audio quality"
                    >
                      <AudioLines className="w-3 h-3 shrink-0" />
                      <span>
                        {PLAYER_QUALITY_OPTIONS.find((q) => q.id === bitChordPrefs.audioQualityWifi)
                          ?.shortLabel || 'Lossless'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        nativeHaptic('medium');
                        handlePrev();
                      }}
                      className="hidden sm:flex min-h-[38px] min-w-[38px] items-center justify-center rounded-full hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors"
                      aria-label="Previous track"
                    >
                      <SkipBack className="w-4 h-4 fill-current" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        nativeHaptic('medium');
                        void handleTogglePlay();
                      }}
                      className="w-9 h-9 sm:w-10 sm:h-10 rounded-full apu-accent-bg flex items-center justify-center text-white shadow-md transition-transform active:scale-95"
                      aria-label={isPlaying ? 'Pause' : 'Play'}
                    >
                      {isPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        nativeHaptic('medium');
                        handleNext();
                      }}
                      className="w-9 h-9 sm:min-h-[38px] sm:min-w-[38px] flex items-center justify-center rounded-full hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors"
                      aria-label="Next track"
                    >
                      <SkipForward className="w-4 h-4 fill-current" />
                    </button>
                  </div>

                  <div className="hidden md:flex items-center gap-2.5 w-full">
                    <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 w-9 text-right">
                      {fmtTime(currentTime)}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, duration)}
                      step={0.1}
                      value={Math.min(currentTime, duration || 1)}
                      onChange={(e) => handleSeek(Number(e.target.value))}
                      aria-label="Playback progress"
                      className="apu-range flex-1"
                    />
                    <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 w-9">
                      {bitChordPrefs.showTotalDuration
                        ? fmtTime(duration)
                        : `-${fmtTime(Math.max(0, duration - currentTime))}`}
                    </span>
                  </div>
                </div>

                {/* Right Utility Controls: Quality Picker, Like, Lyrics, Up Next Queue, Volume, Expand */}
                <div className="hidden md:flex items-center justify-end gap-1 lg:w-80">
                  <button
                    type="button"
                    onClick={() => setPlayerQualityMenuOpen((v) => !v)}
                    className="h-8 px-2.5 rounded-lg apu-accent-soft border apu-accent-ring flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
                    aria-label="Select audio quality"
                    title="Switch audio quality (Lossless / High / Medium / Low)"
                  >
                    <AudioLines className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {PLAYER_QUALITY_OPTIONS.find((q) => q.id === bitChordPrefs.audioQualityWifi)
                        ?.label || 'Lossless'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      nativeHaptic('light');
                      handleToggleLike(currentTrack.id);
                    }}
                    className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl transition-colors ${
                      isCurrentLiked ? 'apu-accent-text' : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                    aria-label="Toggle favorite"
                  >
                    <Heart className={`w-4 h-4 ${isCurrentLiked ? 'fill-current' : ''}`} />
                  </button>

                  <button
                    type="button"
                    onClick={() => openNowPlaying('lyrics')}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition-colors"
                    aria-label="Open synced lyrics"
                    title="Synced Lyrics"
                  >
                    <MessageSquareQuote className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => openNowPlaying('queue')}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition-colors"
                    aria-label="Open Up Next queue"
                    title="Up Next Queue"
                  >
                    <ListMusic className="w-4 h-4" />
                  </button>

                  {!bitChordPrefs.hideVolumeBar && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          nativeHaptic('light');
                          setMuted((m) => !m);
                        }}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition-colors"
                        aria-label={muted ? 'Unmute' : 'Mute'}
                      >
                        {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                      </button>

                      <SmoothVolumeSlider
                        value={volume}
                        muted={muted}
                        onLiveChange={handleLiveVolume}
                        onCommit={(v) => {
                          setMuted(false);
                          setVolume(v);
                        }}
                        className="w-20 lg:w-24"
                        trackBgClass="bg-zinc-300 dark:bg-white/20"
                        fillClass="apu-accent-bg"
                        ariaLabel="Volume"
                      />
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => openNowPlaying('player')}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition-colors"
                    aria-label="Expand Now Playing"
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Mobile 4-Tab Docked Navigation Bar (Home, Explore, Library, Search) */}
          <nav className="md:hidden h-14 border-t border-zinc-200/70 dark:border-white/[0.08] grid grid-cols-4 items-center">
            {(
              [
                { id: 'home', label: 'Home', icon: Compass },
                { id: 'explore', label: 'Explore', icon: LayoutGrid },
                { id: 'library', label: 'Library', icon: Library },
                { id: 'search', label: 'Search', icon: Search },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`h-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                    active ? 'apu-accent-text' : 'text-zinc-500 dark:text-[#8e8e93]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-[10px] font-medium tracking-tight">{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Persistent YouTube IFrame Host (for web playback; hidden inside Android native video mode) */}
      <div
        id="apu-yt-host"
        className={
          !hasNativeAndroidEngine() &&
          nowPlayingOpen &&
          showVideoCanvas &&
          currentTrack.source === 'youtube' &&
          ytStageRect
            ? 'fixed z-[55] rounded-3xl overflow-hidden bg-black shadow-2xl opacity-100 pointer-events-auto'
            : 'fixed bottom-2 right-2 w-[200px] h-[112px] opacity-[0.01] pointer-events-none z-0 overflow-hidden'
        }
        style={
          !hasNativeAndroidEngine() &&
          nowPlayingOpen &&
          showVideoCanvas &&
          currentTrack.source === 'youtube' &&
          ytStageRect
            ? {
                top: ytStageRect.top,
                left: ytStageRect.left,
                width: ytStageRect.width,
                height: ytStageRect.height,
              }
            : undefined
        }
      >
        <div id="apu-yt-player-slot" className="w-full h-full" />
      </div>

      {/* Full-Screen Now Playing, Playable Album Video, Audio Quality, Lossless Downloads & Lyrics */}
      <NowPlayingView
        isOpen={nowPlayingOpen}
        initialPanel={nowPlayingInitialPanel}
        onClose={() => setNowPlayingOpen(false)}
        track={currentTrack}
        albumPalette={albumPalette}
        queueTracks={queueTracks}
        scrobbleHistory={scrobbleHistory}
        isPlaying={isPlaying}
        currentTime={currentTime}
        duration={duration}
        volume={volume}
        muted={muted}
        isLiked={isCurrentLiked}
        isArtistFavorited={isCurrentArtistFavorited}
        isDownloaded={isCurrentDownloaded}
        isDownloading={downloadingIds.has(currentTrack.id)}
        downloadProgress={downloadProgressById[currentTrack.id] ?? null}
        downloadedQuality={currentTrackDownloadedQuality}
        shuffle={shuffle}
        repeatMode={repeatMode}
        lyricStyle={settings.lyricStyle}
        playbackSpeed={playbackSpeed}
        showVideoCanvas={showVideoCanvas}
        isLoadingLyrics={isLoadingLyrics}
        sleepRemainingSec={sleepRemainingSec}
        autoMixStatus={autoMixStatus}
        prefs={{
          ...bitChordPrefs,
          playbackSpeed,
          skipSilence,
          automixBeta,
          autoScrobbleEnabled,
          sleepTimerFadeOut: sleepFadeOut,
        }}
        onTogglePlay={() => void handleTogglePlay()}
        onNext={handleNext}
        onPrev={handlePrev}
        onSeek={handleSeek}
        onLiveVolume={handleLiveVolume}
        onChangeVolume={(v) => {
          setMuted(false);
          setVolume(v);
        }}
        onToggleMute={() => setMuted((m) => !m)}
        onToggleAutoMix={() => {
          setAutomixBeta((prev) => {
            const next = !prev;
            showToast(next ? 'AutoMix smooth transitions enabled.' : 'AutoMix turned off.');
            return next;
          });
        }}
        onToggleLike={() => handleToggleLike(currentTrack.id)}
        onToggleFavoriteArtist={() => {
          const primaryName =
            currentTrack.artist.split(/[,&•·]|feat\.|ft\./i)[0]?.trim() || currentTrack.artist;
          handleToggleFavoriteArtist({
            id: `art-${primaryName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
            name: primaryName,
            thumbnail: currentTrack.coverUrl,
          });
        }}
        onDownloadWithQuality={(quality) => void handleToggleDownload(currentTrack.id, quality, true)}
        onRemoveDownload={() => void handleToggleDownload(currentTrack.id, undefined, false)}
        onSelectStreamQuality={handleSelectStreamQuality}
        onToggleShuffle={() => setShuffle((s) => !s)}
        onCycleRepeat={() =>
          setRepeatMode((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'))
        }
        onChangeLyricStyle={(style: LyricStyle) =>
          setSettings((prev) => ({ ...prev, lyricStyle: style }))
        }
        onCycleSpeed={() => {
          const idx = SPEED_CYCLE.findIndex((r) => Math.abs(r - playbackSpeed) < 0.01);
          const next = SPEED_CYCLE[(idx + 1) % SPEED_CYCLE.length];
          setPlaybackSpeed(next);
          showToast(`Playback speed: ${next}×`);
        }}
        onToggleVideoCanvas={() => setShowVideoCanvas((v) => !v)}
        onSetVideoCanvas={(enabled) => setShowVideoCanvas(enabled)}
        onFetchLiveLyrics={() => void fetchLiveLyricsForTrack(currentTrack, true)}
        onPlayFromQueue={(id) => void playTrackById(id, 0, true)}
        onRemoveFromQueue={handleRemoveFromQueue}
        onMoveQueueItem={handleMoveQueueItem}
        onOpenSleepTimer={() => setSleepModalOpen(true)}
        onOpenEq={() => setActiveTab('equalizer')}
        onOpenShare={() => setShareTarget({ type: 'track', track: currentTrack })}
        onOpenVoice={() => setVoiceOpen(true)}
        onOpenJam={() => {
          setNowPlayingOpen(false);
          setActiveTab('jam');
        }}
        onStartRadio={() => void handleStartSongRadio(currentTrack)}
        onSmartReplaceTrack={(t) => void smartReplaceTrack(t, { manual: true })}
        onOpenPitchLab={() => setPitchLabOpen(true)}
        onOpenCarMode={() => setCarModeOpen(true)}
        onOpenRingtoneMaker={() => setActiveTab('ringtone')}
        onOpenLyricsCard={() => setLyricsCardOpen(true)}
        ytSuggestions={ytSuggestions}
        ytSuggestionsLoading={ytSuggestionsLoading}
        upNextChips={upNextChips}
        activeUpNextChipId={activeUpNextChipId}
        upNextLoadingMore={upNextLoadingMore}
        upNextChipSwitching={upNextChipSwitching}
        autoplayEnabled={bitChordPrefs.autoplay}
        autoplayStartIndex={autoplayStartIndex}
        queueSourceLabel={queueSourceLabel}
        upNextSeedTitle={upNextSeedTitle || currentTrack.title}
        onToggleAutoplay={handleToggleAutoplay}
        onSelectUpNextChip={handleSelectUpNextChip}
        onLoadMoreUpNext={handleLoadMoreUpNext}
        isSignedIn={Boolean(user)}
        userName={user?.displayName || null}
        onSignIn={() => void handleSignIn()}
        onPlaySuggestion={(t, list) => handlePlayFromSearch(t, list, false)}
        onQueueAllSuggestions={handleQueueAllSuggestions}
        karaokeVocalCut={bitChordPrefs.karaokeVocalCut ?? 0}
        onChangeKaraokeVocalCut={(val) => handleUpdateBitChordPrefs({ karaokeVocalCut: val })}
        spatialMode={bitChordPrefs.spatialMode ?? 'off'}
        onChangeSpatialMode={(mode: SpatialAudioMode) => {
          handleUpdateBitChordPrefs({ spatialMode: mode });
          const label =
            mode === '8d'
              ? '8D Spatial Orbit'
              : mode === 'concert'
              ? 'Concert Hall'
              : mode === 'arena'
              ? 'Live Arena'
              : 'Studio Stereo';
          showToast(`Spatial Audio: ${label}`);
        }}
        onOpenRecognizer={() => setRecognizerOpen(true)}
        onOpenMusicAlarm={() => setMusicAlarmOpen(true)}
        onOpenArtist={handleOpenArtistPage}
        ambientActiveCount={ambientActiveCount}
        onOpenAmbientMixer={() => setAmbientModalOpen(true)}
        onRegisterBackHandler={(fn) => {
          playerBackHandlerRef.current = fn;
        }}
      />

      {/* Lazy-Loaded Studio & Smart Overlays (zero initial load / zero idle lag) */}
      <Suspense fallback={null}>
        {carModeOpen && (
          <CarModeView
            isOpen={carModeOpen}
            track={currentTrack}
            albumPalette={albumPalette}
            isPlaying={isPlaying}
            isLiked={isCurrentLiked}
            bluetoothAutoPlay={Boolean(bitChordPrefs.bluetoothAutoPlay)}
            autoMixStatus={autoMixStatus}
            onTogglePlay={() => void handleTogglePlay()}
            onNext={handleNext}
            onPrev={handlePrev}
            onToggleLike={() => handleToggleLike(currentTrack.id)}
            onOpenVoice={() => setVoiceOpen(true)}
            onClose={() => setCarModeOpen(false)}
          />
        )}

        {lyricsCardOpen && (
          <LyricsCardModal
            isOpen={lyricsCardOpen}
            track={currentTrack}
            albumPalette={albumPalette}
            onClose={() => setLyricsCardOpen(false)}
            onNotify={showToast}
          />
        )}

        {pitchLabOpen && (
          <PitchSpeedLabModal
            isOpen={pitchLabOpen}
            speed={playbackSpeed}
            reverbMix={bitChordPrefs.reverbMix ?? 0}
            spatialMode={bitChordPrefs.spatialMode ?? 'off'}
            smartOfflineCache={Boolean(bitChordPrefs.smartOfflineCache)}
            onChangeSpeed={(sp) => {
              setPlaybackSpeed(sp);
              handleUpdateBitChordPrefs({ playbackSpeed: sp });
            }}
            onChangeReverbMix={(mix) => handleUpdateBitChordPrefs({ reverbMix: mix })}
            onChangeSpatialMode={(mode) => handleUpdateBitChordPrefs({ spatialMode: mode })}
            onToggleSmartOfflineCache={(enabled) =>
              handleUpdateBitChordPrefs({ smartOfflineCache: enabled })
            }
            onClose={() => setPitchLabOpen(false)}
          />
        )}

        {recognizerOpen && (
          <SongRecognizerModal
            isOpen={recognizerOpen}
            onClose={() => setRecognizerOpen(false)}
            onPlayTrack={(t, list) => handlePlayFromSearch(t, list, false)}
            onAddToQueue={handleAddToQueue}
          />
        )}

        {musicAlarmOpen && (
          <MusicAlarmModal
            isOpen={musicAlarmOpen}
            alarms={musicAlarms}
            tracks={allTracks}
            playlists={playlists}
            onSaveAlarms={(next) => {
              setMusicAlarms(next);
              saveMusicAlarms(next);
            }}
            onTestWakeFade={(alarm) => {
              setMusicAlarmOpen(false);
              triggerMusicAlarm(alarm);
            }}
            onClose={() => setMusicAlarmOpen(false)}
          />
        )}

        {importExportOpen && (
          <PlaylistImportExportModal
            isOpen={importExportOpen}
            playlists={playlists}
            trackMap={trackMap}
            onImportPlaylist={handleImportPlaylist}
            onClose={() => setImportExportOpen(false)}
            onNotify={showToast}
          />
        )}

        {libraryToolsOpen && (
          <LibraryToolsModal
            isOpen={libraryToolsOpen}
            tracks={allTracks}
            playlists={playlists}
            onCleanDuplicates={handleCleanDuplicates}
            onSaveTagOverride={handleSaveTagOverride}
            onClose={() => setLibraryToolsOpen(false)}
            onNotify={showToast}
          />
        )}
      </Suspense>

      {/* Active Music Alarm Ringing Overlay (Smart Wake-Up Fade + Snooze 5m / Dismiss) */}
      {ringingAlarm && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="Music Alarm Ringing"
          className="fixed inset-0 z-[80] bg-black/85 backdrop-blur-xl flex items-center justify-center p-6 text-white"
        >
          <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-gradient-to-b from-[#1e1e24] to-[#111115] p-6 text-center space-y-5 shadow-2xl">
            <div className="w-16 h-16 rounded-full bg-[#fa243c]/20 border border-[#fa243c]/40 mx-auto flex items-center justify-center animate-pulse">
              <AlarmClock className="w-8 h-8 text-[#fa243c]" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#ff5d73]">
                {ringingAlarm.label || 'Wake-Up Alarm'}
              </p>
              <p className="text-4xl font-display font-bold tabular-nums">
                {(() => {
                  const fmt = formatAlarmTime12h(ringingAlarm.time);
                  return (
                    <>
                      {fmt.display}{' '}
                      <span className="text-lg font-semibold text-white/65">{fmt.period}</span>
                    </>
                  );
                })()}
              </p>
              <p className="text-xs text-white/65 truncate pt-1">
                Gentle {ringingAlarm.fadeDurationSec}s wake-up fade ·{' '}
                {ringingAlarm.playlistName || ringingAlarm.trackTitle || currentTrack.title}
              </p>
            </div>
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  stopAlarmFade();
                  if (isPlaying) void handleTogglePlay();
                  const snoozeTarget = ringingAlarm;
                  setRingingAlarm(null);
                  showToast('Snoozed for 5 minutes.');
                  window.setTimeout(() => {
                    triggerMusicAlarm(snoozeTarget);
                  }, 5 * 60 * 1000);
                }}
                className="flex-1 min-h-[46px] rounded-2xl bg-white/10 hover:bg-white/20 text-sm font-semibold transition-colors"
              >
                Snooze 5m
              </button>
              <button
                type="button"
                onClick={() => {
                  stopAlarmFade();
                  setRingingAlarm(null);
                  showToast('Good morning! Alarm dismissed.');
                }}
                className="flex-1 min-h-[46px] rounded-2xl bg-[#fa243c] hover:bg-[#e11d38] text-white text-sm font-bold transition-colors"
              >
                I&apos;m Awake
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Voice Control & Natural Language Search Modal */}
      <VoiceControlModal
        isOpen={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        catalog={allTracks}
        onExecuteAction={handleExecuteVoiceAction}
      />

      {/* Sleep Timer Modal */}
      <SleepTimerModal
        isOpen={sleepModalOpen}
        onClose={() => setSleepModalOpen(false)}
        remainingSec={sleepRemainingSec}
        stopAtTrackEnd={stopAtTrackEnd}
        fadeOutEnabled={sleepFadeOut}
        onSetMinutes={(mins) => {
          setStopAtTrackEnd(false);
          setSleepRemainingSec(mins * 60);
          showToast(`Sleep timer set for ${mins} minutes.`);
        }}
        onSetEndOfTrack={() => {
          setSleepRemainingSec(null);
          setStopAtTrackEnd(true);
          showToast('Sleep timer: stop after this track.');
        }}
        onCancelTimer={() => {
          setSleepRemainingSec(null);
          setStopAtTrackEnd(false);
          audioEngine.setFadeMultiplier(1);
          youtubeEngine.setVolume(muted ? 0 : volume);
          showToast('Sleep timer cancelled.');
        }}
        onToggleFadeOut={setSleepFadeOut}
      />

      {/* Ambient Soundscape Mixer Sheet */}
      <AmbientMixerModal
        isOpen={ambientModalOpen}
        state={ambientMixState}
        onChange={setAmbientMixState}
        onClose={() => setAmbientModalOpen(false)}
      />

      {/* Social Media & Deep Link Share Modal */}
      <ShareModal target={shareTarget} onClose={() => setShareTarget(null)} />

      {/* Mobile Slide-Out Sidebar Drawer (Full Parity with Desktop Sidebar) */}
      <div
        aria-hidden={!mobileSidebarOpen}
        className={`fixed inset-0 z-[58] md:hidden transition-opacity duration-200 ${
          mobileSidebarOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Frosted Backdrop */}
        <button
          type="button"
          aria-label="Close sidebar navigation"
          tabIndex={mobileSidebarOpen ? 0 : -1}
          onClick={() => setMobileSidebarOpen(false)}
          className="absolute inset-0 bg-black/55 backdrop-blur-xs"
        />

        {/* Slide-In Sidebar Panel */}
        <aside
          role="dialog"
          aria-modal="true"
          aria-label="APU Music navigation sidebar"
          className={`relative z-10 w-[286px] max-w-[85vw] h-full bg-white/96 dark:bg-[#121215]/96 backdrop-blur-xl border-r border-zinc-200/80 dark:border-white/10 shadow-2xl flex flex-col transition-transform duration-200 ease-out ${
            mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {/* Drawer Header */}
          <div className="px-4 pt-4 pb-3 border-b border-zinc-200/80 dark:border-white/[0.08] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveTab('home');
                setMobileSidebarOpen(false);
              }}
              className="flex items-center gap-2.5 min-w-0 text-left"
            >
              <img
                src="/pwa-192x192.png"
                alt="APU Music"
                width={34}
                height={34}
                className="w-[34px] h-[34px] rounded-xl shadow-sm object-cover shrink-0"
              />
              <div className="min-w-0">
                <p className="font-display font-bold text-base tracking-tight text-zinc-950 dark:text-white leading-tight truncate">
                  APU Music
                </p>
                <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                  v{installedVersion}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              aria-label="Close sidebar"
              className="w-10 h-10 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-100/80 dark:bg-white/[0.06] text-zinc-700 dark:text-zinc-200 flex items-center justify-center shrink-0 active:scale-95 transition-transform"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Drawer Nav Links + Playlists */}
          <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto apu-scroll-layer">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={`mobile-drawer-${item.id}`}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileSidebarOpen(false);
                  }}
                  className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm transition-colors whitespace-nowrap ${
                    active
                      ? 'apu-accent-soft font-semibold'
                      : 'font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}

            {/* Quick Studio Actions inside Mobile Drawer: Hum ID, Voice Control, Music Alarm & Ambience */}
            <div className="pt-3 px-1 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  setRecognizerOpen(true);
                }}
                className="min-h-[40px] px-2 rounded-xl bg-zinc-100/90 dark:bg-white/[0.06] text-[11px] font-semibold flex items-center justify-center gap-1.5 text-zinc-800 dark:text-zinc-200"
              >
                <AudioLines className="w-3.5 h-3.5 text-[#fa243c]" />
                <span>Hum ID</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  setVoiceOpen(true);
                }}
                className="min-h-[40px] px-2 rounded-xl bg-zinc-100/90 dark:bg-white/[0.06] text-[11px] font-semibold flex items-center justify-center gap-1.5 text-zinc-800 dark:text-zinc-200"
              >
                <Mic className="w-3.5 h-3.5 text-[#fa243c]" />
                <span>Voice</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  setMusicAlarmOpen(true);
                }}
                className="min-h-[40px] px-2 rounded-xl bg-zinc-100/90 dark:bg-white/[0.06] text-[11px] font-semibold flex items-center justify-center gap-1.5 text-zinc-800 dark:text-zinc-200"
              >
                <AlarmClock className="w-3.5 h-3.5 text-[#fa243c]" />
                <span>Alarm</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  setAmbientModalOpen(true);
                }}
                className={`min-h-[40px] px-2 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1.5 ${
                  ambientActiveCount > 0
                    ? 'bg-[#fa243c]/15 text-[#fa243c] border border-[#fa243c]/30'
                    : 'bg-zinc-100/90 dark:bg-white/[0.06] text-zinc-800 dark:text-zinc-200'
                }`}
              >
                <CloudRain className="w-3.5 h-3.5 text-[#fa243c]" />
                <span>{ambientActiveCount > 0 ? `Ambience (${ambientActiveCount})` : 'Ambience'}</span>
              </button>
            </div>

            {playlists.length > 0 && (
              <div className="pt-5 px-3 space-y-1.5">
                <p className="text-xs font-medium text-zinc-400 dark:text-zinc-500">Your Playlists</p>
                {playlists.slice(0, 6).map((pl) => (
                  <button
                    key={`mobile-pl-${pl.id}`}
                    type="button"
                    onClick={() => {
                      setLibraryFilter('playlists');
                      setExpandedPlaylistId(pl.id);
                      setActiveTab('library');
                      setMobileSidebarOpen(false);
                    }}
                    className="w-full min-h-[38px] py-1.5 text-left text-xs text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white flex items-center gap-2.5 truncate"
                  >
                    <ListMusic className="w-3.5 h-3.5 shrink-0 text-[#fa243c]" />
                    <span className="truncate">{pl.name}</span>
                  </button>
                ))}
              </div>
            )}
          </nav>

          {/* Drawer Footer: App Update & Version Card + Install + Theme/Offline */}
          <div className="p-3.5 border-t border-zinc-200/80 dark:border-white/[0.08] space-y-2.5 pb-[max(env(safe-area-inset-bottom),14px)]">
            <div
              className={`rounded-2xl p-2.5 border transition-colors ${
                activeTab === 'updates'
                  ? 'border-[#fa243c]/50 bg-[#fa243c]/12'
                  : hasAppUpdate
                  ? 'border-[#fa243c]/45 bg-gradient-to-r from-[#fa243c]/15 to-transparent'
                  : 'border-zinc-200/80 dark:border-white/10 bg-zinc-100/70 dark:bg-white/[0.04]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('updates');
                    setMobileSidebarOpen(false);
                  }}
                  className="flex-1 min-w-0 flex items-center gap-2.5 text-left"
                >
                  <div className="relative w-9 h-9 rounded-xl bg-[#fa243c]/15 text-[#fa243c] flex items-center justify-center shrink-0">
                    <ArrowDownToLine className="w-4 h-4" />
                    {hasAppUpdate && (
                      <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#fa243c] ring-2 ring-white dark:ring-[#121215]" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                      {hasAppUpdate && latestRelease
                        ? `Update v${latestRelease.version}`
                        : 'App Updates'}
                    </p>
                    <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
                      v{installedVersion}
                      {hasAppUpdate ? ' · New release' : ' · Latest'}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('updates');
                    setMobileSidebarOpen(false);
                  }}
                  aria-label="Share APU Music app"
                  className="w-9 h-9 rounded-xl bg-white/90 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 text-zinc-700 dark:text-zinc-200 flex items-center justify-center shrink-0 transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  void install();
                }}
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#fa243c]/12 text-[#fa233b] dark:bg-[#fa243c]/20 dark:text-[#ff375f] text-xs font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Install App
              </button>
            )}

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  setSettings((prev) => ({
                    ...prev,
                    theme: prev.theme === 'dark' ? 'light' : 'dark',
                  }))
                }
                className="flex-1 min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
              >
                {settings.theme === 'dark' ? (
                  <Sun className="w-3.5 h-3.5" />
                ) : (
                  <Moon className="w-3.5 h-3.5" />
                )}
                {settings.theme === 'dark' ? 'Light' : 'Dark'}
              </button>

              <button
                type="button"
                onClick={() =>
                  setSettings((prev) => ({ ...prev, offlineMode: !prev.offlineMode }))
                }
                className={`flex-1 min-h-[42px] px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                  effectiveOfflineMode
                    ? 'border-[#fa243c]/50 bg-[#fa243c]/15 text-[#fa233b] dark:text-[#ff375f]'
                    : 'border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06]'
                }`}
              >
                {effectiveOfflineMode ? (
                  <WifiOff className="w-3.5 h-3.5" />
                ) : (
                  <Cloud className="w-3.5 h-3.5" />
                )}
                {effectiveOfflineMode ? 'Offline' : 'Online'}
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Subtle Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed top-20 right-4 sm:right-8 z-[65] max-w-sm rounded-2xl bg-zinc-950/92 dark:bg-white text-white dark:text-zinc-950 px-4 py-3 text-xs font-medium shadow-xl border border-white/10 dark:border-zinc-200"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ApuMusicWorkspace />
    </ErrorBoundary>
  );
}
