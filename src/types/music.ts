export type LyricStyle = 'glow' | 'flow' | 'halo' | 'letter';

export type AdaptiveEnvMode = 'off' | 'quiet' | 'commute' | 'office' | 'gym' | 'auto';

export type ThemeMode = 'dark' | 'light';

export type SurfaceThemeMode = 'dark' | 'light' | 'oled' | 'bloomee';

export type AccentThemeMode = 'dynamic' | 'bloomee' | 'crimson' | 'custom';

export type ChartCountryCode =
  | 'IN'
  | 'US'
  | 'GB'
  | 'KR'
  | 'JP'
  | 'BR'
  | 'DE'
  | 'FR'
  | 'AU'
  | 'CA'
  | 'ZZ';

export interface ChartCountryOption {
  code: ChartCountryCode;
  name: string;
  shortLabel: string;
}

export const CHART_COUNTRIES: ChartCountryOption[] = [
  { code: 'IN', name: 'India', shortLabel: 'India' },
  { code: 'US', name: 'United States', shortLabel: 'US' },
  { code: 'GB', name: 'United Kingdom', shortLabel: 'UK' },
  { code: 'KR', name: 'South Korea', shortLabel: 'Korea' },
  { code: 'JP', name: 'Japan', shortLabel: 'Japan' },
  { code: 'BR', name: 'Brazil', shortLabel: 'Brazil' },
  { code: 'DE', name: 'Germany', shortLabel: 'Germany' },
  { code: 'FR', name: 'France', shortLabel: 'France' },
  { code: 'AU', name: 'Australia', shortLabel: 'Australia' },
  { code: 'CA', name: 'Canada', shortLabel: 'Canada' },
  { code: 'ZZ', name: 'Worldwide', shortLabel: 'Global' },
];

export type PlayerThemeMode = 'default' | 'simple' | 'legacy';

export type AudioQualityTier = 'lossless' | 'high' | 'medium' | 'low';

export type BitPerfectMode = 'off' | 'usb-dac' | 'direct';

export type RefreshRateMode = 'auto' | '60' | '90' | '120';

export type SongCacheLimit = '512mb' | '1gb' | '2gb' | '4gb' | 'unlimited';

export type SpatialAudioMode = 'off' | '8d' | 'concert' | 'arena';

export type ActiveTab =
  | 'home'
  | 'explore'
  | 'reels'
  | 'search'
  | 'library'
  | 'youtube'
  | 'mood'
  | 'jam'
  | 'equalizer'
  | 'replay'
  | 'history'
  | 'ringtone'
  | 'updates'
  | 'settings'
  | 'sync';

export interface FavoriteArtist {
  id: string;
  browseId?: string;
  name: string;
  thumbnail: string;
  subscribers?: string;
  favoritedAt: number;
}

export interface BitChordPreferences {
  // Audio Quality
  audioQualityWifi: AudioQualityTier;
  audioQualityCellular: AudioQualityTier;
  downloadQuality: AudioQualityTier;
  dolbyAtmos: boolean;
  directSourceStream: boolean;
  bitPerfectMode: BitPerfectMode;

  // Downloads
  wifiOnlyDownloads: boolean;
  downloadLikedSongs: boolean;
  syncDownloadedPlaylists: boolean;
  exportCompatibleDownloads: boolean;

  // Playback
  playbackSpeed: number;
  skipSilence: boolean;
  automixBeta: boolean;
  automixArtTransition: boolean;
  automixPerformanceMode: boolean;
  spatialAudio: boolean;
  autoplay: boolean;
  sleepTimerFadeOut: boolean;

  // Account & Scrobbling
  autoScrobbleEnabled: boolean;
  scrobblePrimaryArtistOnly: boolean;
  lastFmScrobble: boolean;
  lastFmUsername: string;

  // Content Preferences
  preferMusicOnly: boolean;
  hideTopPicks: boolean;
  hideHomeMoods: boolean;
  hideRecents: boolean;
  hideHomeVideos: boolean;
  squareVideoThumbnails: boolean;

  // Appearance & Player
  playerTheme: PlayerThemeMode;
  fontStyle: 'default' | 'editorial';
  animatedCoverArt: boolean;
  animatedCoverCellular: boolean;
  fullScreenCoverArt: boolean;
  liquidGlass: boolean;
  progressiveBlur: boolean;
  reduceAnimation: boolean;
  reduceDynamicBlur: boolean;
  disableBlendEffects: boolean;
  showTotalDuration: boolean;
  syncedLyricsEnabled: boolean;
  hideLyricsPreview: boolean;
  lyricsBlur: boolean;
  lyricsTranslationLang: string;

  // Performance
  highPerformanceMode: boolean;
  refreshRate: RefreshRateMode;

  // Local Music
  useAllAudioFolders: boolean;
  filterNonMusicAudio: boolean;

  // Storage & Data
  songCacheLimit: SongCacheLimit;
  replayGenres: boolean;

  // Misc & Language
  playNextOnSwipe: boolean;
  dontRepeatSongs: boolean;
  stopMusicOnClose: boolean;
  hideVolumeBar: boolean;
  showListenTogetherButton: boolean;
  showQueueHistory: boolean;
  showNerdStats: boolean;
  appLanguage: string;

  // Advanced Experience & Audio Lab
  audioVisualizerEnabled?: boolean;
  bluetoothAutoPlay?: boolean;
  smartOfflineCache?: boolean;
  reverbMix?: number;
  spatialMode?: SpatialAudioMode;
  karaokeVocalCut?: number; // 0 to 1
  headphoneAutoEq?: boolean;
  activeHeadphoneProfileId?: string;

  // Bloomee-inspired Theme Studio, Smart Replace & Regional Charts
  surfaceTheme?: SurfaceThemeMode;
  accentMode?: AccentThemeMode;
  customAccentHex?: string;
  floatingGlassPlayer?: boolean;
  smartReplaceEnabled?: boolean;
  chartCountry?: ChartCountryCode;
}

export interface TrackTagOverride {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  coverUrl?: string;
}

export interface LyricLine {
  time: number; // seconds
  text: string;
}

export type SynthStyle =
  | 'ambient-rain'
  | 'desert-folk'
  | 'deep-house'
  | 'neo-soul'
  | 'nordic-piano'
  | 'late-jazz';

export interface SynthRecipe {
  style: SynthStyle;
  rootMidi: number;
  chords: number[][];
  bpm: number;
  brightness: number;
  padMix: number;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number; // seconds
  coverUrl: string;
  accentHex: string;
  accentRgb: string;
  genre: string;
  mood: string;
  bpm: number;
  energy: number; // 0-1
  formatLabel: string; // e.g., "24-bit / 96kHz FLAC" or "YouTube 256kbps Opus"
  replayGainDb: number;
  lyrics: LyricLine[];
  lyricsSource?: string;
  synth?: SynthRecipe;
  source?: 'studio' | 'local' | 'youtube';
  youtubeVideoId?: string;
  localUri?: string;
  explicit?: boolean;
  isLocalImport?: boolean;
  sizeMb: number;
  downloadedQuality?: AudioQualityTier;
}

export interface UpNextChip {
  id: string;
  label: string;
  params?: string;
  playlistId?: string;
  mode?: 'all' | 'familiar' | 'discover' | 'popular' | 'native';
}

export interface ReleaseRadarItem {
  id: string;
  title: string;
  artist: string;
  year: string;
  kind: 'Single' | 'Album' | 'EP' | 'Song';
  thumbnail: string;
  videoId?: string;
  browseId?: string;
  durationSec?: number;
}

export interface ScrobbleEntry {
  id: string;
  trackId: string;
  title: string;
  artist: string;
  album: string;
  coverUrl: string;
  source: 'studio' | 'local' | 'youtube';
  playedAt: number;
  scrobbledToListenBrainz?: boolean;
}

export interface EqPreset {
  name: string;
  category: 'Reference' | 'AutoEQ' | 'Signature';
  description: string;
  gains: number[]; // 15 bands (-12 to +12 dB)
}

export interface UserPlaylist {
  id: string;
  name: string;
  description: string;
  mood: string;
  accentColor: string;
  recommendedEqPreset: string;
  trackIds: string[];
  isOfflineSynced: boolean;
  createdAt?: number;
  isPinned?: boolean;
  pinnedAt?: number;
}

export interface DeviceSession {
  deviceId: string;
  ownerId: string;
  deviceName: string;
  platform: 'desktop' | 'mobile' | 'tablet';
  currentTrackId: string;
  currentTrackTitle: string;
  currentTrackArtist: string;
  positionSec: number;
  isPlaying: boolean;
  isActive: boolean;
  updatedAtMs?: number;
}

export interface JamRoom {
  roomId: string;
  hostId: string;
  hostName: string;
  title: string;
  currentTrackId: string;
  positionSec: number;
  isPlaying: boolean;
  status: 'active' | 'ended';
  listenerCount: number;
  updatedAtMs?: number;
}

export interface JamMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  text: string;
  trackId?: string;
  createdAtMs?: number;
}

export interface UserSyncSettings {
  theme: ThemeMode;
  offlineMode: boolean;
  eqPreset: string;
  eqGains: number[];
  adaptiveEnv: AdaptiveEnvMode;
  crossfadeSec: number;
  replayGain: boolean;
  lyricStyle: LyricStyle;
  downloadedTrackIds: string[];
  likedTrackIds: string[];
  favoriteArtists: FavoriteArtist[];
}

export interface OfflineSyncQueueItem {
  id: string;
  type: 'settings' | 'playlist_save' | 'playlist_delete' | 'device_push';
  payload: unknown;
  createdAt: number;
}
