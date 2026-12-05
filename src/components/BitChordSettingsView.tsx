import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Cloud,
  Download,
  FolderOpen,
  HardDrive,
  Headphones,
  Moon,
  Palette,
  Radio,
  Search,
  Server,
  Sliders,
  Sparkles,
  Upload,
  UserCheck,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AudioQualityTier,
  BitChordPreferences,
  LyricStyle,
  PlayerThemeMode,
  UserSyncSettings,
} from '../types/music';
import { getConfiguredApiBase, setConfiguredApiBase } from '../utils/apiBase';
import { hasNativeAndroidEngine } from '../utils/nativeBridge';

type SettingsSectionId =
  | null
  | 'account'
  | 'playback'
  | 'appearance'
  | 'downloads'
  | 'content'
  | 'local'
  | 'storage';

interface BitChordSettingsViewProps {
  user: User | null;
  settings: UserSyncSettings;
  prefs: BitChordPreferences;
  listenBrainzToken: string;
  downloadedCount: number;
  importedCount: number;
  sleepRemainingSec: number | null;
  onUpdateSettings: (patch: Partial<UserSyncSettings>) => void;
  onUpdatePrefs: (patch: Partial<BitChordPreferences>) => void;
  onChangeListenBrainzToken: (token: string) => void;
  onOpenEqualizer: () => void;
  onOpenCloudSync: () => void;
  onOpenJamRoom: () => void;
  onOpenSleepTimer: () => void;
  onOpenLibraryOffline: () => void;
  onImportLocalFiles: (files: FileList) => void;
  onScanPhoneMusic?: () => void;
  onSignIn?: () => void;
  onSignOut?: () => void;
  onExportBackup: () => void;
  onImportBackup: (jsonText: string) => void;
  onClearHistory: () => void;
  onNotify: (msg: string) => void;
}

const IosToggle: React.FC<{ checked: boolean; onChange: (next: boolean) => void; label: string }> = ({
  checked,
  onChange,
  label,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={`w-12 h-7 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
      checked ? 'bg-[#fa2d48]' : 'bg-zinc-300 dark:bg-[#3a3a3c]'
    }`}
  >
    <span
      className={`w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${
        checked ? 'translate-x-5' : 'translate-x-0'
      }`}
    />
  </button>
);

const QUALITY_OPTIONS: Array<{ id: AudioQualityTier; label: string; detail: string }> = [
  { id: 'lossless', label: 'Lossless', detail: '24-bit FLAC / Best Opus' },
  { id: 'high', label: 'High', detail: '256 kbps AAC / Opus' },
  { id: 'normal', label: 'Normal', detail: '128 kbps Data Saver' },
];

const PLAYER_THEMES: Array<{ id: PlayerThemeMode; label: string; subtitle: string }> = [
  { id: 'default', label: 'Default', subtitle: "The cover's own colours carry on below it" },
  { id: 'simple', label: 'Simple', subtitle: 'A soft blur of the cover behind the whole player' },
  { id: 'legacy', label: 'Legacy', subtitle: 'Drifting colour glow behind the player' },
];

export const BitChordSettingsView: React.FC<BitChordSettingsViewProps> = ({
  user,
  settings,
  prefs,
  listenBrainzToken,
  downloadedCount,
  importedCount,
  sleepRemainingSec,
  onUpdateSettings,
  onUpdatePrefs,
  onChangeListenBrainzToken,
  onOpenEqualizer,
  onOpenCloudSync,
  onOpenJamRoom,
  onOpenSleepTimer,
  onOpenLibraryOffline,
  onImportLocalFiles,
  onScanPhoneMusic,
  onSignIn,
  onSignOut,
  onExportBackup,
  onImportBackup,
  onClearHistory,
  onNotify,
}) => {
  const isNativeApk = hasNativeAndroidEngine();
  const [section, setSection] = useState<SettingsSectionId>(null);
  const [search, setSearch] = useState('');
  const [apiBaseDraft, setApiBaseDraft] = useState(getConfiguredApiBase);
  const localFileInputRef = useRef<HTMLInputElement | null>(null);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  const categories: Array<{
    id: Exclude<SettingsSectionId, null>;
    title: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    keywords: string;
  }> = [
    {
      id: 'account',
      title: 'Account & Scrobbling',
      subtitle: user ? `Signed in · ${user.email || user.displayName}` : 'Cloud Sync, Devices & ListenBrainz',
      icon: UserCheck,
      keywords: 'account google sync devices scrobble listenbrainz',
    },
    {
      id: 'playback',
      title: 'Playback & Audio',
      subtitle: `${prefs.audioQualityWifi} · Equalizer · Crossfade · AutoMix`,
      icon: Headphones,
      keywords: 'playback audio quality equalizer crossfade automix skip silence speed sleep timer replaygain loudness',
    },
    {
      id: 'appearance',
      title: 'Appearance & Player',
      subtitle: `${settings.theme === 'dark' ? 'Dark' : 'Light'} · ${prefs.playerTheme} player · Lyrics`,
      icon: Palette,
      keywords: 'appearance dark light theme player liquid glass lyrics blur animation',
    },
    {
      id: 'downloads',
      title: 'Downloads & Offline',
      subtitle: `${downloadedCount} offline tracks · ${settings.offlineMode ? 'Offline Mode On' : 'Online'}`,
      icon: Download,
      keywords: 'downloads offline vault wifi quality',
    },
    {
      id: 'content',
      title: 'Content Preferences',
      subtitle: 'Customize Home rows, Top Picks, Moods & Recents',
      icon: Sparkles,
      keywords: 'content home hide top picks moods recents music only',
    },
    {
      id: 'local',
      title: 'Local Music',
      subtitle: `${importedCount} imported audio files on this device`,
      icon: FolderOpen,
      keywords: 'local music files import flac mp3 wav',
    },
    {
      id: 'storage',
      title: 'Storage, Server & Backup',
      subtitle: 'APK Server URL · Backup & Restore · Clear Cache',
      icon: HardDrive,
      keywords: 'storage cache backup export import apk server api url',
    },
  ];

  const q = search.trim().toLowerCase();
  const visibleCategories = q
    ? categories.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.subtitle.toLowerCase().includes(q) ||
          c.keywords.includes(q)
      )
    : categories;

  const renderSection = () => {
    if (section === 'account') {
      return (
        <div className="space-y-5">
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Account'}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-full object-cover shrink-0 border border-white/10"
                />
              ) : (
                <div className="w-11 h-11 rounded-full bg-[#fa2d48]/15 text-[#fa2d48] flex items-center justify-center shrink-0 font-display font-bold">
                  {(user?.displayName || 'G').slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">
                  {user ? user.displayName || 'Google Account' : 'Google / YouTube Music'}
                </p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93] truncate">
                  {user
                    ? user.email || 'Connected to YouTube Music'
                    : isNativeApk
                    ? 'Sign in to personalize Home, Liked Songs & Library'
                    : 'Sign in with Google to sync playlists & devices'}
                </p>
              </div>
            </div>
            {user ? (
              <button
                type="button"
                onClick={() => onSignOut?.()}
                className="min-h-[38px] px-3.5 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:border-red-500/60 hover:text-red-500 shrink-0"
              >
                Sign Out
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onSignIn?.()}
                className="min-h-[38px] px-4 rounded-xl bg-[#fa2d48] hover:bg-[#e11d38] text-white text-xs font-semibold shrink-0 transition-colors"
              >
                Sign In
              </button>
            )}
          </div>

          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
            <button
              type="button"
              onClick={onOpenCloudSync}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Cloud className="w-5 h-5 text-[#fa2d48] shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold">Cloud Sync & Connected Devices</p>
                  <p className="text-xs text-zinc-500 dark:text-[#8e8e93] truncate">
                    {user ? `Synced as ${user.email || user.displayName}` : 'Manage device handoff and offline sync'}
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={onOpenJamRoom}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Radio className="w-5 h-5 text-[#fa2d48] shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold">Listen Together (APU Jam)</p>
                  <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                    Host or join synchronized live listening rooms
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
            </button>
          </div>

          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-4 space-y-4">
            <p className="text-xs font-semibold text-zinc-500 dark:text-[#8e8e93]">
              ListenBrainz Scrobbling
            </p>
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">Auto-Scrobble Plays</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Submit tracks to ListenBrainz automatically when played
                </p>
              </div>
              <IosToggle
                checked={prefs.autoScrobbleEnabled}
                onChange={(v) => onUpdatePrefs({ autoScrobbleEnabled: v })}
                label="Toggle auto scrobble"
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">Only Scrobble Primary Artist</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Use the first credited artist for multi-artist collaborations
                </p>
              </div>
              <IosToggle
                checked={prefs.scrobblePrimaryArtistOnly}
                onChange={(v) => onUpdatePrefs({ scrobblePrimaryArtistOnly: v })}
                label="Only scrobble primary artist"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-500 dark:text-[#8e8e93]">
                ListenBrainz User Token
              </label>
              <input
                type="password"
                value={listenBrainzToken}
                onChange={(e) => onChangeListenBrainzToken(e.target.value)}
                placeholder="Paste your ListenBrainz token..."
                className="w-full h-10 px-3.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0d0d0f] text-sm focus:outline-none focus:border-[#fa2d48]"
              />
            </div>
          </div>
        </div>
      );
    }

    if (section === 'playback') {
      return (
        <div className="space-y-5">
          {/* Quick Links: Equalizer + Sleep Timer */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
            <button
              type="button"
              onClick={onOpenEqualizer}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]"
            >
              <div className="flex items-center gap-3">
                <Sliders className="w-5 h-5 text-[#fa2d48]" />
                <div>
                  <p className="text-sm font-semibold">15-Band Equalizer & AutoEQ</p>
                  <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                    Active preset: {settings.eqPreset} · Adaptive: {settings.adaptiveEnv}
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-400" />
            </button>

            <button
              type="button"
              onClick={onOpenSleepTimer}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]"
            >
              <div className="flex items-center gap-3">
                <Moon className="w-5 h-5 text-[#fa2d48]" />
                <div>
                  <p className="text-sm font-semibold">Sleep Timer</p>
                  <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                    {sleepRemainingSec !== null
                      ? `${Math.ceil(sleepRemainingSec / 60)} min remaining`
                      : 'Off · Tap to schedule fade-out pause'}
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-400" />
            </button>
          </div>

          {/* Audio Quality */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-4 space-y-3">
            <p className="text-sm font-semibold">Streaming Quality (Wi-Fi)</p>
            <div className="grid grid-cols-3 gap-2">
              {QUALITY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdatePrefs({ audioQualityWifi: opt.id })}
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    prefs.audioQualityWifi === opt.id
                      ? 'border-[#fa2d48] bg-[#fa2d48]/12 text-[#fa2d48]'
                      : 'border-zinc-200 dark:border-white/10'
                  }`}
                >
                  <p className="text-xs font-semibold">{opt.label}</p>
                  <p className="text-[11px] text-zinc-500 dark:text-[#8e8e93] truncate">{opt.detail}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Playback Toggles & Sliders */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">Loudness Normalization (ReplayGain)</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Keep consistent perceived volume across tracks
                </p>
              </div>
              <IosToggle
                checked={settings.replayGain}
                onChange={(v) => onUpdateSettings({ replayGain: v })}
                label="Loudness normalization"
              />
            </div>

            <div className="p-4 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">Gapless Crossfade</p>
                <span className="text-xs font-mono tabular-nums text-[#fa2d48]">
                  {settings.crossfadeSec === 0 ? 'Off' : `${settings.crossfadeSec}s`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={12}
                step={1}
                value={settings.crossfadeSec}
                onChange={(e) => onUpdateSettings({ crossfadeSec: Number(e.target.value) })}
                className="w-full accent-[#fa2d48]"
              />
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">AutoMix Smart Fade (Beta)</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Smooth beat-matched tempo glide between songs
                </p>
              </div>
              <IosToggle
                checked={prefs.automixBeta}
                onChange={(v) => onUpdatePrefs({ automixBeta: v })}
                label="AutoMix Beta"
              />
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">Skip Silence</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Speed past silent intros and outros automatically
                </p>
              </div>
              <IosToggle
                checked={prefs.skipSilence}
                onChange={(v) => onUpdatePrefs({ skipSilence: v })}
                label="Skip silence"
              />
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">Sleep Timer Fade-Out</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Gradually lowers volume over the last 30 seconds
                </p>
              </div>
              <IosToggle
                checked={prefs.sleepTimerFadeOut}
                onChange={(v) => onUpdatePrefs({ sleepTimerFadeOut: v })}
                label="Sleep timer fade out"
              />
            </div>

            <div className="p-4 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">Playback Speed</p>
                <span className="text-xs font-mono tabular-nums text-[#fa2d48]">
                  {prefs.playbackSpeed.toFixed(2)}x
                </span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {[0.75, 1.0, 1.25, 1.5, 1.75, 2.0].map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => onUpdatePrefs({ playbackSpeed: sp })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold ${
                      Math.abs(prefs.playbackSpeed - sp) < 0.01
                        ? 'bg-[#fa2d48] text-white'
                        : 'bg-zinc-100 dark:bg-[#2c2c2e] text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (section === 'appearance') {
      return (
        <div className="space-y-5">
          {/* Light / Dark Theme */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-4 space-y-3">
            <p className="text-sm font-semibold">App Theme</p>
            <div className="grid grid-cols-2 gap-2.5">
              {(['dark', 'light'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onUpdateSettings({ theme: t })}
                  className={`min-h-[46px] rounded-xl border text-sm font-semibold capitalize transition-colors ${
                    settings.theme === t
                      ? 'border-[#fa2d48] bg-[#fa2d48]/12 text-[#fa2d48]'
                      : 'border-zinc-200 dark:border-white/10'
                  }`}
                >
                  {t} Mode
                </button>
              ))}
            </div>
          </div>

          {/* BitChord Player Theme */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-4 space-y-2.5">
            <p className="text-sm font-semibold">Player Theme</p>
            {PLAYER_THEMES.map((pt) => (
              <button
                key={pt.id}
                type="button"
                onClick={() => onUpdatePrefs({ playerTheme: pt.id })}
                className={`w-full p-3 rounded-xl border text-left transition-colors ${
                  prefs.playerTheme === pt.id
                    ? 'border-[#fa2d48] bg-[#fa2d48]/10'
                    : 'border-zinc-200/80 dark:border-white/[0.08]'
                }`}
              >
                <p
                  className={`text-sm font-semibold ${
                    prefs.playerTheme === pt.id ? 'text-[#fa2d48]' : ''
                  }`}
                >
                  {pt.label}
                </p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93] mt-0.5">{pt.subtitle}</p>
              </button>
            ))}
          </div>

          {/* Lyrics & Visual Toggles */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
            <div className="p-4 space-y-2.5">
              <p className="text-sm font-semibold">Synced Lyrics Animation</p>
              <div className="grid grid-cols-3 gap-2">
                {(['flow', 'halo', 'letter'] as LyricStyle[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => onUpdateSettings({ lyricStyle: st })}
                    className={`min-h-[40px] rounded-xl text-xs font-semibold capitalize ${
                      settings.lyricStyle === st
                        ? 'bg-[#fa2d48] text-white'
                        : 'bg-zinc-100 dark:bg-[#2c2c2e] text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">Synced Lyrics</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Lights up the words on the player as they’re sung
                </p>
              </div>
              <IosToggle
                checked={prefs.syncedLyricsEnabled}
                onChange={(v) => onUpdatePrefs({ syncedLyricsEnabled: v })}
                label="Synced lyrics"
              />
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">Lyrics Depth Blur</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Softly blurs inactive lyric lines like Apple Music
                </p>
              </div>
              <IosToggle
                checked={prefs.lyricsBlur}
                onChange={(v) => onUpdatePrefs({ lyricsBlur: v })}
                label="Lyrics depth blur"
              />
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">Show Listen Together Button</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Display quick Jam Room button inside Now Playing
                </p>
              </div>
              <IosToggle
                checked={prefs.showListenTogetherButton}
                onChange={(v) => onUpdatePrefs({ showListenTogetherButton: v })}
                label="Show listen together button"
              />
            </div>
          </div>
        </div>
      );
    }

    if (section === 'downloads') {
      return (
        <div className="space-y-5">
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">Offline Listening Mode</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Play only downloaded tracks and local audio files
                </p>
              </div>
              <IosToggle
                checked={settings.offlineMode}
                onChange={(v) => onUpdateSettings({ offlineMode: v })}
                label="Offline listening mode"
              />
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">Wi-Fi Only Downloads</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Avoid using cellular data for offline vault caching
                </p>
              </div>
              <IosToggle
                checked={prefs.wifiOnlyDownloads}
                onChange={(v) => onUpdatePrefs({ wifiOnlyDownloads: v })}
                label="Wi-Fi only downloads"
              />
            </div>

            <button
              type="button"
              onClick={onOpenLibraryOffline}
              className="w-full p-4 flex items-center justify-between text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold">Manage Downloaded Tracks</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  {downloadedCount} tracks stored in your offline vault
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-400" />
            </button>
          </div>
        </div>
      );
    }

    if (section === 'content') {
      return (
        <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
          <div className="p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold">Hide Top Picks on Home</p>
              <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                Remove the vertical 3:4 Top Picks spotlight carousel
              </p>
            </div>
            <IosToggle
              checked={prefs.hideTopPicks}
              onChange={(v) => onUpdatePrefs({ hideTopPicks: v })}
              label="Hide top picks"
            />
          </div>

          <div className="p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold">Hide Mood Chips on Home</p>
              <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                Hide the horizontal mood filter chips row at top of Home
              </p>
            </div>
            <IosToggle
              checked={prefs.hideHomeMoods}
              onChange={(v) => onUpdatePrefs({ hideHomeMoods: v })}
              label="Hide home moods"
            />
          </div>

          <div className="p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold">Hide Listen Again Recents</p>
              <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                Hide recently played shortcuts on your Home screen
              </p>
            </div>
            <IosToggle
              checked={prefs.hideRecents}
              onChange={(v) => onUpdatePrefs({ hideRecents: v })}
              label="Hide recents"
            />
          </div>

          <div className="p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold">Prefer Music Only</p>
              <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                Prioritize official audio tracks over music videos in Search
              </p>
            </div>
            <IosToggle
              checked={prefs.preferMusicOnly}
              onChange={(v) => onUpdatePrefs({ preferMusicOnly: v })}
              label="Prefer music only"
            />
          </div>
        </div>
      );
    }

    if (section === 'local') {
      return (
        <div className="space-y-4">
          {isNativeApk && onScanPhoneMusic && (
            <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-5 space-y-3">
              <p className="text-sm font-semibold">Scan Phone Music Storage</p>
              <p className="text-xs text-zinc-500 dark:text-[#8e8e93] leading-relaxed">
                Automatically scan your Android phone for all MP3, FLAC, M4A, WAV, and OGG songs and play them natively with lock-screen controls and hardware EQ.
              </p>
              <button
                type="button"
                onClick={onScanPhoneMusic}
                className="min-h-[44px] px-5 rounded-xl bg-[#fa2d48] text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#e11d38] transition-colors"
              >
                <FolderOpen className="w-4 h-4" />
                Scan Phone Storage
              </button>
            </div>
          )}

          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-5 space-y-4">
            <p className="text-sm font-semibold">Import Local Audio Files</p>
            <p className="text-xs text-zinc-500 dark:text-[#8e8e93] leading-relaxed">
              Add FLAC, MP3, WAV, M4A, or OGG files from your device into APU Music’s offline library ({importedCount} local tracks loaded).
            </p>
            <input
              ref={localFileInputRef}
              type="file"
              accept="audio/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onImportLocalFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              onClick={() => localFileInputRef.current?.click()}
              className="min-h-[44px] px-5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-black text-sm font-semibold inline-flex items-center gap-2 hover:opacity-90 transition-opacity"
            >
              <Upload className="w-4 h-4" />
              Choose Audio Files
            </button>
          </div>
        </div>
      );
    }

    if (section === 'storage') {
      return (
        <div className="space-y-5">
          {/* Native Engine / Server Info */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-[#fa2d48]" />
              <p className="text-sm font-semibold">
                {isNativeApk ? 'On-Device Native Music Engine' : 'APK Music Server URL'}
              </p>
            </div>
            {isNativeApk ? (
              <p className="text-xs text-zinc-500 dark:text-[#8e8e93] leading-relaxed">
                APU Music is running directly on your phone using Media3 ExoPlayer, NewPipeExtractor, and direct YouTube Music InnerTube — no external proxy server required.
              </p>
            ) : (
              <>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Optional custom server URL when running in web mode. Leave blank to use the built-in server.
                </p>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={apiBaseDraft}
                    onChange={(e) => setApiBaseDraft(e.target.value)}
                    placeholder="https://your-apu-music-server.run.app"
                    className="flex-1 h-10 px-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0d0d0f] text-xs font-mono focus:outline-none focus:border-[#fa2d48]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setConfiguredApiBase(apiBaseDraft);
                      onNotify('Saved server URL.');
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-[#fa2d48] text-white text-xs font-semibold whitespace-nowrap"
                  >
                    Save
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Backup & Restore */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
            <button
              type="button"
              onClick={onExportBackup}
              className="w-full p-4 flex items-center justify-between text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold">Export Backup (JSON)</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Save your playlists, liked tracks, EQ presets, and preferences
                </p>
              </div>
              <Download className="w-4 h-4 text-[#fa2d48]" />
            </button>

            <button
              type="button"
              onClick={() => backupFileInputRef.current?.click()}
              className="w-full p-4 flex items-center justify-between text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold">Restore Backup (JSON)</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Import a previously exported APU Music backup file
                </p>
              </div>
              <Upload className="w-4 h-4 text-zinc-400" />
            </button>
            <input
              ref={backupFileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                void file.text().then((txt) => onImportBackup(txt));
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={onClearHistory}
              className="w-full p-4 flex items-center justify-between text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-[#fa2d48]">Clear Listening History</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Reset local play history and Replay counters on this device
                </p>
              </div>
            </button>
          </div>
        </div>
      );
    }

    return null;
  };

  if (section) {
    const activeCat = categories.find((c) => c.id === section);
    return (
      <div className="space-y-6 max-w-3xl">
        <button
          type="button"
          onClick={() => setSection(null)}
          className="min-h-[40px] px-3.5 rounded-xl bg-zinc-200/80 dark:bg-[#1c1c1e] text-xs font-semibold inline-flex items-center gap-2 hover:bg-zinc-300 dark:hover:bg-[#2c2c2e] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Settings
        </button>

        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight">
            {activeCat?.title}
          </h1>
          <p className="text-sm text-zinc-500 dark:text-[#8e8e93] mt-1">{activeCat?.subtitle}</p>
        </div>

        {renderSection()}
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-zinc-500 dark:text-[#8e8e93] mt-1">
          Audio engine, appearance, downloads, and account sync
        </p>
      </div>

      {/* Search Settings Input */}
      <div className="relative">
        <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search settings..."
          className="w-full h-11 pl-10 pr-4 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] text-sm focus:outline-none focus:border-[#fa2d48]"
        />
      </div>

      {/* BitChord Grouped Category List */}
      <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
        {visibleCategories.map((cat) => {
          const Icon = cat.icon;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSection(cat.id)}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.04] transition-colors"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#fa2d48]/12 text-[#fa2d48] flex items-center justify-center shrink-0">
                  <Icon className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{cat.title}</p>
                  <p className="text-xs text-zinc-500 dark:text-[#8e8e93] truncate">{cat.subtitle}</p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
            </button>
          );
        })}
      </div>

      <p className="text-xs text-zinc-400 dark:text-zinc-500 text-center pt-2">
        APU Music · BitChord Edition
      </p>
    </div>
  );
};
