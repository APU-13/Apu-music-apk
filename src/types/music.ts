export type LyricStyle = 'flow' | 'halo' | 'letter';

export type AdaptiveEnvMode = 'off' | 'quiet' | 'commute' | 'office' | 'gym' | 'auto';

export type ThemeMode = 'dark' | 'light';

export type PlayerThemeMode = 'default' | 'simple' | 'legacy';

export type AudioQualityTier = 'lossless' | 'high' | 'normal';

export type ActiveTab =
  | 'home'
  | 'explore'
  | 'search'
  | 'library'
  | 'youtube'
  | 'mood'
  | 'jam'
  | 'equalizer'
  | 'replay'
  | 'history'
  | 'settings'
  | 'sync';

export interface BitChordPreferences {
  playbackSpeed: number;
  skipSilence: boolean;
  automixBeta: boolean;
  autoScrobbleEnabled: boolean;
  scrobblePrimaryArtistOnly: boolean;
  audioQualityWifi: AudioQualityTier;
  audioQualityCellular: AudioQualityTier;
  downloadQuality: AudioQualityTier;
  wifiOnlyDownloads: boolean;
  autoplay: boolean;
  playerTheme: PlayerThemeMode;
  liquidGlass: boolean;
  syncedLyricsEnabled: boolean;
  hideLyricsPreview: boolean;
  lyricsBlur: boolean;
  showListenTogetherButton: boolean;
  reduceAnimation: boolean;
  hideTopPicks: boolean;
  hideHomeMoods: boolean;
  hideRecents: boolean;
  preferMusicOnly: boolean;
  sleepTimerFadeOut: boolean;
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
}

export interface OfflineSyncQueueItem {
  id: string;
  type: 'settings' | 'playlist_save' | 'playlist_delete' | 'device_push';
  payload: unknown;
  createdAt: number;
}
