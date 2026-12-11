import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Car,
  ChevronRight,
  Cloud,
  Cpu,
  Download,
  ExternalLink,
  FolderOpen,
  Globe,
  HardDrive,
  Headphones,
  Info,
  Mail,
  Moon,
  Palette,
  Radio,
  Scissors,
  Search,
  Server,
  Sliders,
  Sparkles,
  Upload,
  UserCheck,
  Volume2,
  Wand2,
  Wrench,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  CHART_COUNTRIES,
  type AccentThemeMode,
  type AudioQualityTier,
  type BitChordPreferences,
  type BitPerfectMode,
  type ChartCountryCode,
  type LyricStyle,
  type PlayerThemeMode,
  type RefreshRateMode,
  type SongCacheLimit,
  type SurfaceThemeMode,
  type UserSyncSettings,
} from '../types/music';
import { ACCENT_SWATCHES } from '../utils/albumTheme';
import { getConfiguredApiBase, setConfiguredApiBase } from '../utils/apiBase';
import { hasNativeAndroidEngine } from '../utils/nativeBridge';

type SettingsSectionId =
  | null
  | 'account'
  | 'audio'
  | 'downloads'
  | 'playback'
  | 'content'
  | 'appearance'
  | 'performance'
  | 'local'
  | 'storage'
  | 'data'
  | 'misc'
  | 'about';

interface BitChordSettingsViewProps {
  user: User | null;
  settings: UserSyncSettings;
  prefs: BitChordPreferences;
  listenBrainzToken: string;
  downloadedCount: number;
  importedCount: number;
  offlineStorageBytes: number;
  sleepRemainingSec: number | null;
  onUpdateSettings: (patch: Partial<UserSyncSettings>) => void;
  onUpdatePrefs: (patch: Partial<BitChordPreferences>) => void;
  onChangeListenBrainzToken: (token: string) => void;
  onOpenEqualizer: () => void;
  onOpenCloudSync: () => void;
  onOpenJamRoom: () => void;
  onOpenSleepTimer: () => void;
  onOpenReplay: () => void;
  onOpenLibraryOffline: () => void;
  onClearOfflineVault: () => void;
  onImportLocalFiles: (files: FileList) => void;
  onScanPhoneMusic?: () => void;
  onSignIn?: () => void;
  onSignOut?: () => void;
  onExportBackup: () => void;
  onImportBackup: (jsonText: string) => void;
  onClearHistory: () => void;
  onOpenCarMode?: () => void;
  onOpenPitchLab?: () => void;
  onOpenImportExport?: () => void;
  onOpenLibraryTools?: () => void;
  onOpenRingtoneMaker?: () => void;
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
      checked ? 'apu-accent-bg' : 'bg-zinc-300 dark:bg-[#3a3a3c]'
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
  { id: 'lossless', label: 'Lossless', detail: '24-bit FLAC / Master' },
  { id: 'high', label: 'High', detail: '256 kbps AAC / Opus' },
  { id: 'medium', label: 'Medium', detail: '160 kbps Opus' },
  { id: 'low', label: 'Low', detail: '96 kbps Data Saver' },
];

const PLAYER_THEMES: Array<{ id: PlayerThemeMode; label: string; subtitle: string }> = [
  { id: 'default', label: 'Default', subtitle: "The cover's own colours carry on below it" },
  { id: 'simple', label: 'Simple', subtitle: 'A soft blur of the cover behind the whole player' },
  { id: 'legacy', label: 'Legacy', subtitle: 'Drifting colour glow behind the player' },
];

const CACHE_LIMITS: Array<{ id: SongCacheLimit; label: string }> = [
  { id: '512mb', label: '512 MB' },
  { id: '1gb', label: '1 GB' },
  { id: '2gb', label: '2 GB' },
  { id: '4gb', label: '4 GB' },
  { id: 'unlimited', label: 'Unlimited' },
];

const LANGUAGES = [
  'English',
  'हिन्दी (Hindi)',
  'বাংলা (Bengali)',
  'Español',
  'Français',
  'Deutsch',
  '日本語 (Japanese)',
  '한국어 (Korean)',
  'Português',
];

const LYRIC_LANGS = ['Off', 'English', 'Hindi', 'Bengali', 'Spanish', 'Japanese', 'Korean'];

const ToggleRow: React.FC<{
  title: string;
  subtitle: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}> = ({ title, subtitle, checked, onChange }) => (
  <div className="p-4 flex items-center justify-between gap-4">
    <div className="min-w-0">
      <p className="text-sm font-semibold">{title}</p>
      <p className="text-xs text-zinc-500 dark:text-[#8e8e93] mt-0.5">{subtitle}</p>
    </div>
    <IosToggle checked={checked} onChange={onChange} label={title} />
  </div>
);

export const BitChordSettingsView: React.FC<BitChordSettingsViewProps> = ({
  user,
  settings,
  prefs,
  listenBrainzToken,
  downloadedCount,
  importedCount,
  offlineStorageBytes,
  sleepRemainingSec,
  onUpdateSettings,
  onUpdatePrefs,
  onChangeListenBrainzToken,
  onOpenEqualizer,
  onOpenCloudSync,
  onOpenJamRoom,
  onOpenSleepTimer,
  onOpenReplay,
  onOpenLibraryOffline,
  onClearOfflineVault,
  onImportLocalFiles,
  onScanPhoneMusic,
  onSignIn,
  onSignOut,
  onExportBackup,
  onImportBackup,
  onClearHistory,
  onOpenCarMode,
  onOpenPitchLab,
  onOpenImportExport,
  onOpenLibraryTools,
  onOpenRingtoneMaker,
  onNotify,
}) => {
  const isNativeApk = hasNativeAndroidEngine();
  const [section, setSection] = useState<SettingsSectionId>(null);
  const [search, setSearch] = useState('');
  const [apiBaseDraft, setApiBaseDraft] = useState(getConfiguredApiBase);
  const localFileInputRef = useRef<HTMLInputElement | null>(null);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  const storageMb = (offlineStorageBytes / (1024 * 1024)).toFixed(1);

  const categories: Array<{
    id: Exclude<SettingsSectionId, null>;
    title: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    keywords: string;
  }> = [
    {
      id: 'account',
      title: 'Account & Integrations',
      subtitle: user
        ? `Signed in · ${user.email || user.displayName}`
        : 'Google / YouTube Music, ListenBrainz & Last.fm',
      icon: UserCheck,
      keywords: 'account google youtube sync devices scrobble listenbrainz lastfm jam',
    },
    {
      id: 'audio',
      title: 'Audio Quality',
      subtitle: `Wi-Fi: ${prefs.audioQualityWifi} · Data: ${prefs.audioQualityCellular} · ${
        prefs.dolbyAtmos ? 'Dolby Atmos' : 'Stereo'
      }`,
      icon: Volume2,
      keywords: 'audio quality lossless flac high medium low dolby atmos spatial usb dac bit perfect direct source',
    },
    {
      id: 'downloads',
      title: 'Downloads & Offline',
      subtitle: `${prefs.downloadQuality} quality · ${downloadedCount} offline tracks`,
      icon: Download,
      keywords: 'downloads offline lossless quality wifi liked songs playlists export',
    },
    {
      id: 'playback',
      title: 'Playback',
      subtitle: `EQ: ${settings.eqPreset} · AutoMix · Bluetooth & Car Mode`,
      icon: Headphones,
      keywords: 'playback equalizer crossfade automix skip silence speed pitch reverb bluetooth car mode widget sleep timer replaygain loudness autoplay',
    },
    {
      id: 'content',
      title: 'Content Preferences',
      subtitle: 'Music only, Home shelves, Top Picks, Moods & thumbnails',
      icon: Sparkles,
      keywords: 'content home hide top picks moods recents videos square thumbnails music only',
    },
    {
      id: 'appearance',
      title: 'Appearance & Player',
      subtitle: `${settings.theme === 'dark' ? 'Dark' : 'Light'} · ${
        prefs.audioVisualizerEnabled ? 'Visualizer ON' : 'Visualizer OFF'
      } · ${prefs.playerTheme}`,
      icon: Palette,
      keywords: 'appearance dark light theme font visualizer waveform ambient animated cover fullscreen liquid glass blur lyrics translation duration',
    },
    {
      id: 'performance',
      title: 'Performance',
      subtitle: `${prefs.highPerformanceMode ? 'High Performance' : 'Balanced'} · ${
        prefs.refreshRate === 'auto' ? 'Auto Hz' : `${prefs.refreshRate} Hz`
      }`,
      icon: Cpu,
      keywords: 'performance refresh rate 60 90 120 hz fps smooth high performance',
    },
    {
      id: 'local',
      title: 'Local Music',
      subtitle: `${importedCount} local tracks on this device`,
      icon: FolderOpen,
      keywords: 'local music scan phone storage folders filter non-music audio flac mp3 wav',
    },
    {
      id: 'storage',
      title: 'Storage & Engine',
      subtitle: `${storageMb} MB used · Cache limit: ${prefs.songCacheLimit.toUpperCase()}`,
      icon: HardDrive,
      keywords: 'storage cache limit clear image song server api url native engine',
    },
    {
      id: 'data',
      title: 'Your Data & Backup',
      subtitle: 'Replay stats · Export & Restore JSON backup · History',
      icon: BarChart3,
      keywords: 'data replay genres backup export import restore json clear listening history',
    },
    {
      id: 'misc',
      title: 'Miscellaneous & Language',
      subtitle: `${prefs.appLanguage} · Queue, Gestures & Nerd Stats`,
      icon: Globe,
      keywords: 'misc language swipe play next repeat stop close volume bar nerd stats queue history',
    },
    {
      id: 'about',
      title: 'About / Developer',
      subtitle: 'APURBA · APU Music 1.9 · GitHub, LinkedIn & Contact',
      icon: Info,
      keywords: 'about developer apurba apu email contact github linkedin website version updates',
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

  const renderQualityGrid = (
    title: string,
    current: AudioQualityTier,
    onSelect: (tier: AudioQualityTier) => void
  ) => (
    <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-4 space-y-3">
      <p className="text-sm font-semibold">{title}</p>
      <div className="grid grid-cols-2 gap-2">
        {QUALITY_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onSelect(opt.id)}
            className={`p-3 rounded-xl border text-left transition-colors ${
              current === opt.id
                ? 'border-[#fa2d48] bg-[#fa2d48]/12 text-[#fa2d48]'
                : 'border-zinc-200 dark:border-white/10'
            }`}
          >
            <p className="text-xs font-bold">{opt.label}</p>
            <p className="text-[11px] text-zinc-500 dark:text-[#8e8e93] truncate mt-0.5">
              {opt.detail}
            </p>
          </button>
        ))}
      </div>
    </div>
  );

  const renderSection = () => {
    if (section === 'account') {
      return (
        <div className="space-y-4">
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Account'}
                  width={44}
                  height={44}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 min-w-[44px] max-w-[44px] rounded-full object-cover shrink-0 border border-white/10"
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
                    ? 'Sign in for personalized Home, Liked Songs & Library'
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

          {/* ListenBrainz Scrobbling */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
            <ToggleRow
              title="ListenBrainz Auto-Scrobble"
              subtitle="Submit tracks to ListenBrainz automatically when played"
              checked={prefs.autoScrobbleEnabled}
              onChange={(v) => onUpdatePrefs({ autoScrobbleEnabled: v })}
            />
            <ToggleRow
              title="Only Scrobble Primary Artist"
              subtitle="Use the first credited artist for multi-artist collaborations"
              checked={prefs.scrobblePrimaryArtistOnly}
              onChange={(v) => onUpdatePrefs({ scrobblePrimaryArtistOnly: v })}
            />
            <div className="p-4 space-y-1.5">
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

          {/* Last.fm Scrobbling */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
            <ToggleRow
              title="Last.fm Scrobbling"
              subtitle="Track plays to your Last.fm music profile"
              checked={prefs.lastFmScrobble}
              onChange={(v) => onUpdatePrefs({ lastFmScrobble: v })}
            />
            {prefs.lastFmScrobble && (
              <div className="p-4 space-y-1.5">
                <label className="text-xs font-medium text-zinc-500 dark:text-[#8e8e93]">
                  Last.fm Username
                </label>
                <input
                  type="text"
                  value={prefs.lastFmUsername}
                  onChange={(e) => onUpdatePrefs({ lastFmUsername: e.target.value })}
                  placeholder="Enter Last.fm username"
                  className="w-full h-10 px-3.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0d0d0f] text-sm focus:outline-none focus:border-[#fa2d48]"
                />
              </div>
            )}
          </div>
        </div>
      );
    }

    if (section === 'audio') {
      return (
        <div className="space-y-4">
          {renderQualityGrid('Streaming Quality (Wi-Fi)', prefs.audioQualityWifi, (tier) => {
            onUpdatePrefs({ audioQualityWifi: tier });
            onNotify(`Wi-Fi streaming quality set to ${tier.toUpperCase()}.`);
          })}

          {renderQualityGrid('Streaming Quality (Mobile Data)', prefs.audioQualityCellular, (tier) => {
            onUpdatePrefs({ audioQualityCellular: tier });
            onNotify(`Mobile Data streaming quality set to ${tier.toUpperCase()}.`);
          })}

          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
            <ToggleRow
              title="Dolby Atmos & Spatial Audio"
              subtitle="Enable wider immersive soundstage on compatible headphones"
              checked={prefs.dolbyAtmos}
              onChange={(v) => onUpdatePrefs({ dolbyAtmos: v, spatialAudio: v })}
            />
            <ToggleRow
              title="Direct Source Stream"
              subtitle="Play highest native Opus / M4A container directly without resampling"
              checked={prefs.directSourceStream}
              onChange={(v) => onUpdatePrefs({ directSourceStream: v })}
            />
            <div className="p-4 space-y-2.5">
              <div>
                <p className="text-sm font-semibold">Bit-Perfect / USB DAC Mode</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Bypass Android mixer when outputting to external Hi-Res USB DACs
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'off', label: 'Off' },
                    { id: 'usb-dac', label: 'USB DAC' },
                    { id: 'direct', label: 'Direct Hi-Res' },
                  ] as Array<{ id: BitPerfectMode; label: string }>
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => onUpdatePrefs({ bitPerfectMode: mode.id })}
                    className={`min-h-[38px] rounded-xl text-xs font-semibold transition-colors ${
                      prefs.bitPerfectMode === mode.id
                        ? 'bg-[#fa2d48] text-white'
                        : 'bg-zinc-100 dark:bg-[#2c2c2e] text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (section === 'downloads') {
      return (
        <div className="space-y-4">
          {renderQualityGrid('Default Download Quality', prefs.downloadQuality, (tier) => {
            onUpdatePrefs({ downloadQuality: tier });
            onNotify(`Default download quality set to ${tier.toUpperCase()}.`);
          })}

          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
            <ToggleRow
              title="Offline Listening Mode"
              subtitle="Play only downloaded tracks and local audio files"
              checked={settings.offlineMode}
              onChange={(v) => onUpdateSettings({ offlineMode: v })}
            />
            <ToggleRow
              title="Wi-Fi Only Downloads"
              subtitle="Avoid using cellular data for offline downloads"
              checked={prefs.wifiOnlyDownloads}
              onChange={(v) => onUpdatePrefs({ wifiOnlyDownloads: v })}
            />
            <ToggleRow
              title="Auto-Download Favorite Songs"
              subtitle="Automatically save songs to offline storage when you heart them"
              checked={prefs.downloadLikedSongs}
              onChange={(v) => onUpdatePrefs({ downloadLikedSongs: v })}
            />
            <ToggleRow
              title="Sync Downloaded Playlists"
              subtitle="Keep tracks added to offline playlists downloaded automatically"
              checked={prefs.syncDownloadedPlaylists}
              onChange={(v) => onUpdatePrefs({ syncDownloadedPlaylists: v })}
            />
            <ToggleRow
              title="Smart Offline Cache"
              subtitle="Automatically download tracks you play 3+ times for instant offline playback"
              checked={Boolean(prefs.smartOfflineCache)}
              onChange={(v) => onUpdatePrefs({ smartOfflineCache: v })}
            />
            <ToggleRow
              title="Export Compatible Audio Files"
              subtitle="Store downloads in standard M4A / WebM containers readable by external players"
              checked={prefs.exportCompatibleDownloads}
              onChange={(v) => onUpdatePrefs({ exportCompatibleDownloads: v })}
            />

            <button
              type="button"
              onClick={onOpenLibraryOffline}
              className="w-full p-4 flex items-center justify-between text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold">Manage Downloaded Tracks</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  {downloadedCount} tracks stored in your offline vault ({storageMb} MB)
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-400" />
            </button>
          </div>
        </div>
      );
    }

    if (section === 'playback') {
      return (
        <div className="space-y-4">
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

            {onOpenCarMode && (
              <button
                type="button"
                onClick={onOpenCarMode}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]"
              >
                <div className="flex items-center gap-3">
                  <Car className="w-5 h-5 text-[#fa2d48]" />
                  <div>
                    <p className="text-sm font-semibold">Car Mode</p>
                    <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                      High-contrast large controls for safe driving
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-zinc-400" />
              </button>
            )}

            {onOpenPitchLab && (
              <button
                type="button"
                onClick={onOpenPitchLab}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]"
              >
                <div className="flex items-center gap-3">
                  <Wand2 className="w-5 h-5 text-[#fa2d48]" />
                  <div>
                    <p className="text-sm font-semibold">Pitch &amp; Speed Lab</p>
                    <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                      Slowed + Reverb, Nightcore, and custom studio tempo
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-zinc-400" />
              </button>
            )}

            {onOpenRingtoneMaker && (
              <button
                type="button"
                onClick={onOpenRingtoneMaker}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]"
              >
                <div className="flex items-center gap-3">
                  <Scissors className="w-5 h-5 text-[#fa2d48]" />
                  <div>
                    <p className="text-sm font-semibold">Ringtone Maker</p>
                    <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                      Trim any downloaded or local song and set as phone ringtone
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-zinc-400" />
              </button>
            )}
          </div>

          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
            <ToggleRow
              title="Loudness Normalization (ReplayGain)"
              subtitle="Keep consistent perceived volume across tracks"
              checked={settings.replayGain}
              onChange={(v) => onUpdateSettings({ replayGain: v })}
            />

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

            <ToggleRow
              title="AutoMix Smooth Transitions"
              subtitle="Seamlessly blend between songs and show live AutoMix status in the player"
              checked={prefs.automixBeta}
              onChange={(v) => onUpdatePrefs({ automixBeta: v })}
            />
            <ToggleRow
              title="AutoMix Cover Art Transition"
              subtitle="Blend album cover colors dynamically during AutoMix fades"
              checked={prefs.automixArtTransition}
              onChange={(v) => onUpdatePrefs({ automixArtTransition: v })}
            />
            <ToggleRow
              title="AutoMix Low-Latency Mode"
              subtitle="Reduce CPU overhead during beat transitions on older phones"
              checked={prefs.automixPerformanceMode}
              onChange={(v) => onUpdatePrefs({ automixPerformanceMode: v })}
            />
            <ToggleRow
              title="Skip Silence"
              subtitle="Speed past silent intros and outros automatically"
              checked={prefs.skipSilence}
              onChange={(v) => onUpdatePrefs({ skipSilence: v })}
            />
            <ToggleRow
              title="Autoplay Similar Music"
              subtitle="Continue playing related songs when your queue finishes"
              checked={prefs.autoplay}
              onChange={(v) => onUpdatePrefs({ autoplay: v })}
            />
            <ToggleRow
              title="Bluetooth & Headset Auto-Play"
              subtitle="Resume music automatically when Bluetooth headphones or car audio connect"
              checked={Boolean(prefs.bluetoothAutoPlay)}
              onChange={(v) => onUpdatePrefs({ bluetoothAutoPlay: v })}
            />
            <ToggleRow
              title="Smart Replace Auto-Recovery"
              subtitle="Automatically finds a working official audio replacement if a stream is unavailable or blocked"
              checked={prefs.smartReplaceEnabled !== false}
              onChange={(v) => onUpdatePrefs({ smartReplaceEnabled: v })}
            />
            <ToggleRow
              title="Smart Offline Cache"
              subtitle="Auto-cache favorite songs played 3+ times for instant gapless offline playback"
              checked={Boolean(prefs.smartOfflineCache)}
              onChange={(v) => onUpdatePrefs({ smartOfflineCache: v })}
            />
            <ToggleRow
              title="Sleep Timer Fade-Out"
              subtitle="Gradually lowers volume over the last 30 seconds"
              checked={prefs.sleepTimerFadeOut}
              onChange={(v) => onUpdatePrefs({ sleepTimerFadeOut: v })}
            />

            <div className="p-4 space-y-1 bg-zinc-50/70 dark:bg-white/[0.02]">
              <p className="text-xs font-semibold">Android Home Screen Music Widget</p>
              <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                Long-press your Android home screen → Widgets → APU Music to pin live cover art &amp; quick controls.
              </p>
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
                        ? 'apu-accent-bg text-white'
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

    if (section === 'content') {
      const currentCountry: ChartCountryCode = prefs.chartCountry || 'IN';
      return (
        <div className="space-y-4">
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
            <ToggleRow
              title="Official Music Audio First"
              subtitle="Play official studio audio first across Search, Play, Up Next & Smart Replace. Falls back to video music only when unavailable."
              checked={prefs.preferMusicOnly}
              onChange={(v) => onUpdatePrefs({ preferMusicOnly: v })}
            />
            <ToggleRow
              title="Hide Top Picks on Home"
              subtitle="Remove the vertical 3:4 Top Picks spotlight carousel"
              checked={prefs.hideTopPicks}
              onChange={(v) => onUpdatePrefs({ hideTopPicks: v })}
            />
            <ToggleRow
              title="Hide Mood Chips on Home"
              subtitle="Hide the horizontal mood filter chips row at top of Home"
              checked={prefs.hideHomeMoods}
              onChange={(v) => onUpdatePrefs({ hideHomeMoods: v })}
            />
            <ToggleRow
              title="Hide Listen Again Recents"
              subtitle="Hide recently played shortcuts on your Home screen"
              checked={prefs.hideRecents}
              onChange={(v) => onUpdatePrefs({ hideRecents: v })}
            />
            <ToggleRow
              title="Hide Home Videos"
              subtitle="Filter out video cards from Home editorial shelves"
              checked={prefs.hideHomeVideos}
              onChange={(v) => onUpdatePrefs({ hideHomeVideos: v })}
            />
            <ToggleRow
              title="Square Video Thumbnails"
              subtitle="Crop wide video thumbnails into uniform square album covers"
              checked={prefs.squareVideoThumbnails}
              onChange={(v) => onUpdatePrefs({ squareVideoThumbnails: v })}
            />
          </div>

          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-4 space-y-3">
            <div>
              <p className="text-sm font-semibold">Charts Country &amp; Region</p>
              <p className="text-xs text-zinc-500 dark:text-[#8e8e93] mt-0.5">
                Choose which country’s Top 50, Music Videos, and Top Artists appear in Explore
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {CHART_COUNTRIES.map((c) => {
                const active = currentCountry === c.code;
                return (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => onUpdatePrefs({ chartCountry: c.code })}
                    className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-colors ${
                      active
                        ? 'apu-accent-soft border-[var(--apu-accent)]'
                        : 'border-zinc-200 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="font-mono text-[10px] opacity-70 shrink-0">
                      {c.code === 'ZZ' ? 'GLB' : c.code}
                    </span>
                    <span className="truncate">{c.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    if (section === 'appearance') {
      const currentSurface: SurfaceThemeMode =
        prefs.surfaceTheme || (settings.theme === 'light' ? 'light' : 'dark');
      const currentAccentMode: AccentThemeMode = prefs.accentMode || 'dynamic';
      const customHex = prefs.customAccentHex || '#38bdf8';

      const SURFACE_OPTIONS: Array<{
        id: SurfaceThemeMode;
        label: string;
        detail: string;
        bgHex: string;
        cardHex: string;
      }> = [
        { id: 'light', label: 'Light', detail: 'Crisp studio white', bgHex: '#f5f5f7', cardHex: '#ffffff' },
        { id: 'dark', label: 'Classic Dark', detail: 'Deep charcoal gray', bgHex: '#0a0a0c', cardHex: '#18181b' },
        { id: 'oled', label: 'Pure OLED Black', detail: 'True #000000 pixels', bgHex: '#000000', cardHex: '#09090b' },
        { id: 'bloomee', label: 'Bloomee Obsidian', detail: 'Plum-black & frosted glass', bgHex: '#0a040c', cardHex: '#170d1d' },
      ];

      const ACCENT_MODES: Array<{ id: AccentThemeMode; label: string; detail: string }> = [
        { id: 'dynamic', label: 'Match Song Artwork', detail: 'Adapts live to the current cover' },
        { id: 'bloomee', label: 'Bloomee Sky & Pink', detail: '#38BDF8 sky blue + #EC4899 pink' },
        { id: 'crimson', label: 'APU Crimson', detail: 'Signature studio crimson' },
        { id: 'custom', label: 'Custom Color', detail: 'Pick any hex color below' },
      ];

      return (
        <div className="space-y-4">
          {/* 1. Surface Style Picker (Light / Dark / Pure OLED / Bloomee Obsidian) */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-4 space-y-3">
            <div>
              <p className="text-sm font-semibold">Surface Style</p>
              <p className="text-xs text-zinc-500 dark:text-[#8e8e93] mt-0.5">
                Includes Pure OLED Black for AMOLED displays and Bloomee Obsidian
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {SURFACE_OPTIONS.map((opt) => {
                const active = currentSurface === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onUpdatePrefs({ surfaceTheme: opt.id });
                      onUpdateSettings({ theme: opt.id === 'light' ? 'light' : 'dark' });
                    }}
                    className={`min-h-[68px] p-3 rounded-xl border text-left transition-all flex items-center gap-3 ${
                      active
                        ? 'apu-accent-soft border-[var(--apu-accent)]'
                        : 'border-zinc-200 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <span
                      className="w-8 h-8 rounded-lg border border-black/15 dark:border-white/15 shrink-0 flex items-end justify-end p-1 shadow-inner"
                      style={{ backgroundColor: opt.bgHex }}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-sm border border-black/10 dark:border-white/15"
                        style={{ backgroundColor: opt.cardHex }}
                      />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{opt.label}</p>
                      <p className="text-[11px] text-zinc-500 dark:text-[#8e8e93] truncate">
                        {opt.detail}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. App-Wide Accent Engine (Dynamic Album Art / Bloomee Sky-Pink / Crimson / Custom Hex) */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-4 space-y-3.5">
            <div>
              <p className="text-sm font-semibold">App Accent Color</p>
              <p className="text-xs text-zinc-500 dark:text-[#8e8e93] mt-0.5">
                Tints buttons, toggles, active tabs, and progress bars across the entire app
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ACCENT_MODES.map((m) => {
                const active = currentAccentMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onUpdatePrefs({ accentMode: m.id })}
                    className={`min-h-[54px] px-3.5 py-2.5 rounded-xl border text-left transition-colors ${
                      active
                        ? 'apu-accent-soft border-[var(--apu-accent)]'
                        : 'border-zinc-200 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <p className="text-xs font-semibold">{m.label}</p>
                    <p className="text-[11px] text-zinc-500 dark:text-[#8e8e93] mt-0.5">
                      {m.detail}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Curated Swatches + Native Hex Picker */}
            <div className="pt-1 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Quick Swatches &amp; Custom Picker
                </span>
                <label className="inline-flex items-center gap-2 text-xs font-mono cursor-pointer">
                  <span className="text-zinc-500 dark:text-zinc-400 uppercase">{customHex}</span>
                  <input
                    type="color"
                    value={customHex}
                    onChange={(e) =>
                      onUpdatePrefs({ accentMode: 'custom', customAccentHex: e.target.value })
                    }
                    aria-label="Pick custom app accent color"
                    className="w-8 h-8 rounded-lg cursor-pointer bg-transparent border border-zinc-300 dark:border-white/20 p-0.5"
                  />
                </label>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {ACCENT_SWATCHES.map((sw) => {
                  const selected =
                    currentAccentMode === 'custom' &&
                    customHex.toLowerCase() === sw.hex.toLowerCase();
                  return (
                    <button
                      key={sw.hex}
                      type="button"
                      title={sw.label}
                      aria-label={`Set accent color to ${sw.label}`}
                      onClick={() =>
                        onUpdatePrefs({ accentMode: 'custom', customAccentHex: sw.hex })
                      }
                      className={`w-10 h-10 rounded-full transition-transform hover:scale-105 active:scale-95 flex items-center justify-center ${
                        selected ? 'ring-2 ring-offset-2 ring-offset-white dark:ring-offset-[#1c1c1e] ring-zinc-900 dark:ring-white scale-105' : ''
                      }`}
                      style={{ backgroundColor: sw.hex }}
                    >
                      {selected && <span className="w-2.5 h-2.5 rounded-full bg-white shadow" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-4 space-y-3">
            <p className="text-sm font-semibold">Font Style</p>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  { id: 'default', label: 'APU Sans' },
                  { id: 'editorial', label: 'Editorial Serif' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onUpdatePrefs({ fontStyle: f.id })}
                  className={`min-h-[44px] rounded-xl border text-sm font-semibold transition-colors ${
                    prefs.fontStyle === f.id
                      ? 'apu-accent-soft border-[var(--apu-accent)]'
                      : 'border-zinc-200 dark:border-white/10'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-4 space-y-2.5">
            <p className="text-sm font-semibold">Player Theme</p>
            {PLAYER_THEMES.map((pt) => (
              <button
                key={pt.id}
                type="button"
                onClick={() => onUpdatePrefs({ playerTheme: pt.id })}
                className={`w-full p-3 rounded-xl border text-left transition-colors ${
                  prefs.playerTheme === pt.id
                    ? 'apu-accent-soft border-[var(--apu-accent)]'
                    : 'border-zinc-200/80 dark:border-white/[0.08]'
                }`}
              >
                <p
                  className={`text-sm font-semibold ${
                    prefs.playerTheme === pt.id ? 'apu-accent-text' : ''
                  }`}
                >
                  {pt.label}
                </p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93] mt-0.5">{pt.subtitle}</p>
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
            <ToggleRow
              title="Floating Frosted-Glass Mini-Player"
              subtitle="Elevate the bottom player bar into a translucent Bloomee-style floating card"
              checked={prefs.floatingGlassPlayer !== false}
              onChange={(v) => onUpdatePrefs({ floatingGlassPlayer: v })}
            />
            <ToggleRow
              title="Live Audio Visualizer / Ambient Waveform"
              subtitle="Show album-colored live waveform inside Now Playing (pauses automatically when idle)"
              checked={Boolean(prefs.audioVisualizerEnabled)}
              onChange={(v) => onUpdatePrefs({ audioVisualizerEnabled: v })}
            />
            <ToggleRow
              title="Animated Cover Art"
              subtitle="Play animated motion cover video loops inside the album photo"
              checked={prefs.animatedCoverArt}
              onChange={(v) => onUpdatePrefs({ animatedCoverArt: v })}
            />
            <ToggleRow
              title="Animated Cover on Mobile Data"
              subtitle="Allow animated album artwork loops over cellular connections"
              checked={prefs.animatedCoverCellular}
              onChange={(v) => onUpdatePrefs({ animatedCoverCellular: v })}
            />
            <ToggleRow
              title="Full-Screen Cover Art"
              subtitle="Use tall 4:5 portrait motion cover frame inside Now Playing"
              checked={prefs.fullScreenCoverArt}
              onChange={(v) => onUpdatePrefs({ fullScreenCoverArt: v })}
            />
            <ToggleRow
              title="Liquid Glass Surfaces"
              subtitle="Frosted translucent chrome for headers and mini player"
              checked={prefs.liquidGlass}
              onChange={(v) => onUpdatePrefs({ liquidGlass: v })}
            />
            <ToggleRow
              title="Progressive Blur"
              subtitle="Smooth layered gradient blur behind artwork and toolbars"
              checked={prefs.progressiveBlur}
              onChange={(v) => onUpdatePrefs({ progressiveBlur: v })}
            />
            <ToggleRow
              title="Reduce Dynamic Blur"
              subtitle="Lighter backdrop blur for cooler battery performance"
              checked={prefs.reduceDynamicBlur}
              onChange={(v) => onUpdatePrefs({ reduceDynamicBlur: v })}
            />
            <ToggleRow
              title="Reduce Animation"
              subtitle="Disable cover scale and motion transitions"
              checked={prefs.reduceAnimation}
              onChange={(v) => onUpdatePrefs({ reduceAnimation: v })}
            />
            <ToggleRow
              title="Disable Blend Effects"
              subtitle="Render cleaner dark player backdrop without radial color overlays"
              checked={prefs.disableBlendEffects}
              onChange={(v) => onUpdatePrefs({ disableBlendEffects: v })}
            />
            <ToggleRow
              title="Show Total Duration"
              subtitle="Show total song length instead of remaining countdown time"
              checked={prefs.showTotalDuration}
              onChange={(v) => onUpdatePrefs({ showTotalDuration: v })}
            />

            <div className="p-4 space-y-2.5">
              <p className="text-sm font-semibold">Synced Lyrics Animation</p>
              <div className="grid grid-cols-3 gap-2">
                {(['flow', 'halo', 'letter'] as LyricStyle[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => onUpdateSettings({ lyricStyle: st })}
                    className={`min-h-[38px] rounded-xl text-xs font-semibold capitalize ${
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

            <ToggleRow
              title="Synced Lyrics"
              subtitle="Highlight lines live in sync with the vocal track"
              checked={prefs.syncedLyricsEnabled}
              onChange={(v) => onUpdatePrefs({ syncedLyricsEnabled: v })}
            />
            <ToggleRow
              title="Hide Lyrics Preview on Player"
              subtitle="Hide the single-line lyric bar underneath song title"
              checked={prefs.hideLyricsPreview}
              onChange={(v) => onUpdatePrefs({ hideLyricsPreview: v })}
            />
            <ToggleRow
              title="Blur Unfocused Lyrics"
              subtitle="Softly blur inactive lyric lines while reading synced lyrics"
              checked={prefs.lyricsBlur}
              onChange={(v) => onUpdatePrefs({ lyricsBlur: v })}
            />

            <div className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">Lyrics Translation</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Preferred language for translated lyrics
                </p>
              </div>
              <select
                value={prefs.lyricsTranslationLang}
                onChange={(e) => onUpdatePrefs({ lyricsTranslationLang: e.target.value })}
                className="h-9 px-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0d0d0f] text-xs font-semibold"
              >
                {LYRIC_LANGS.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      );
    }

    if (section === 'performance') {
      return (
        <div className="space-y-4">
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
            <ToggleRow
              title="High Performance Mode"
              subtitle="Prioritize fluid 60–120fps scrolling by reducing heavy shader blurs"
              checked={prefs.highPerformanceMode}
              onChange={(v) =>
                onUpdatePrefs({
                  highPerformanceMode: v,
                  reduceDynamicBlur: v ? true : prefs.reduceDynamicBlur,
                })
              }
            />
            <div className="p-4 space-y-2.5">
              <div>
                <p className="text-sm font-semibold">Target Refresh Rate</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Match high-refresh-rate Android displays
                </p>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {(['auto', '60', '90', '120'] as RefreshRateMode[]).map((hz) => (
                  <button
                    key={hz}
                    type="button"
                    onClick={() => onUpdatePrefs({ refreshRate: hz })}
                    className={`min-h-[38px] rounded-xl text-xs font-semibold ${
                      prefs.refreshRate === hz
                        ? 'bg-[#fa2d48] text-white'
                        : 'bg-zinc-100 dark:bg-[#2c2c2e] text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {hz === 'auto' ? 'Auto' : `${hz} Hz`}
                  </button>
                ))}
              </div>
            </div>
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
                Automatically scan your Android phone for MP3, FLAC, M4A, WAV, and OGG songs with native lock-screen controls and hardware EQ.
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
              Add FLAC, MP3, WAV, M4A, or OGG files from your device ({importedCount} local tracks loaded).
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

          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
            <ToggleRow
              title="Use All Audio Folders"
              subtitle="Include Downloads, Recordings, and SD card folders during scan"
              checked={prefs.useAllAudioFolders}
              onChange={(v) => onUpdatePrefs({ useAllAudioFolders: v })}
            />
            <ToggleRow
              title="Filter Non-Music Audio"
              subtitle="Skip short clips under 30 seconds such as ringtones & voice notes"
              checked={prefs.filterNonMusicAudio}
              onChange={(v) => onUpdatePrefs({ filterNonMusicAudio: v })}
            />
          </div>
        </div>
      );
    }

    if (section === 'storage') {
      return (
        <div className="space-y-4">
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold">Song Cache Limit</p>
              <span className="text-xs font-mono text-[#fa2d48]">{storageMb} MB used</span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {CACHE_LIMITS.map((lim) => (
                <button
                  key={lim.id}
                  type="button"
                  onClick={() => onUpdatePrefs({ songCacheLimit: lim.id })}
                  className={`min-h-[38px] rounded-xl text-xs font-semibold ${
                    prefs.songCacheLimit === lim.id
                      ? 'bg-[#fa2d48] text-white'
                      : 'bg-zinc-100 dark:bg-[#2c2c2e] text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  {lim.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
            <button
              type="button"
              onClick={onClearOfflineVault}
              className="w-full p-4 flex items-center justify-between text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-[#fa2d48]">Clear Downloaded Song Cache</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Free {storageMb} MB of cached offline audio tracks
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  sessionStorage.clear();
                } catch {
                  // ignore
                }
                onNotify('Cleared artwork & motion cover cache.');
              }}
              className="w-full p-4 flex items-center justify-between text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold">Clear Image & Motion Artwork Cache</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Refresh cached thumbnails and Apple Motion Cover links
                </p>
              </div>
            </button>
          </div>

          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-[#fa2d48]" />
              <p className="text-sm font-semibold">
                {isNativeApk ? 'On-Device Native Music Engine v2.0.3' : 'Custom Music Server URL'}
              </p>
            </div>
            {isNativeApk ? (
              <p className="text-xs text-zinc-500 dark:text-[#8e8e93] leading-relaxed">
                Running 100% natively on Android with Media3 ExoPlayer, NewPipeExtractor, Apple Motion Artwork HLS, and direct YouTube Music InnerTube.
              </p>
            ) : (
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
            )}
          </div>
        </div>
      );
    }

    if (section === 'data') {
      return (
        <div className="space-y-4">
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
            <button
              type="button"
              onClick={onOpenReplay}
              className="w-full p-4 flex items-center justify-between text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold">Open Replay {new Date().getFullYear()} Stats</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  View your top songs, favorite artists, and listening minutes
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-400" />
            </button>

            <ToggleRow
              title="Work Out Genres for Replay"
              subtitle="Analyze played tracks to categorize your listening taste"
              checked={prefs.replayGenres}
              onChange={(v) => onUpdatePrefs({ replayGenres: v })}
            />

            {onOpenImportExport && (
              <button
                type="button"
                onClick={onOpenImportExport}
                className="w-full p-4 flex items-center justify-between text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]"
              >
                <div>
                  <p className="text-sm font-semibold">Import &amp; Export Playlists</p>
                  <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                    Bring in Spotify, YouTube, or M3U playlists and export M3U8 files
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-zinc-400" />
              </button>
            )}

            {onOpenLibraryTools && (
              <button
                type="button"
                onClick={onOpenLibraryTools}
                className="w-full p-4 flex items-center justify-between text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]"
              >
                <div className="flex items-center gap-3">
                  <Wrench className="w-4 h-4 text-[#fa2d48]" />
                  <div>
                    <p className="text-sm font-semibold">Duplicate Cleaner &amp; Tag Editor</p>
                    <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                      Remove duplicate tracks and edit custom titles, artists, or covers
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-zinc-400" />
              </button>
            )}

            <button
              type="button"
              onClick={onExportBackup}
              className="w-full p-4 flex items-center justify-between text-left hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold">Export Backup (JSON)</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  Save playlists, favorite songs, favorite artists, EQ, and settings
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

    if (section === 'misc') {
      return (
        <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
          <div className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">App Language</p>
              <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                Display language preference
              </p>
            </div>
            <select
              value={prefs.appLanguage}
              onChange={(e) => onUpdatePrefs({ appLanguage: e.target.value })}
              className="h-9 px-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0d0d0f] text-xs font-semibold"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>

          <ToggleRow
            title="Play Next on Swipe"
            subtitle="Queue songs right after current track instead of bottom of queue"
            checked={prefs.playNextOnSwipe}
            onChange={(v) => onUpdatePrefs({ playNextOnSwipe: v })}
          />
          <ToggleRow
            title="Don't Repeat Songs"
            subtitle="Avoid replaying songs already heard in the current shuffle session"
            checked={prefs.dontRepeatSongs}
            onChange={(v) => onUpdatePrefs({ dontRepeatSongs: v })}
          />
          <ToggleRow
            title="Stop Music on Close"
            subtitle="Pause playback when closing the app completely"
            checked={prefs.stopMusicOnClose}
            onChange={(v) => onUpdatePrefs({ stopMusicOnClose: v })}
          />
          <ToggleRow
            title="Hide Volume Bar in Player"
            subtitle="Keep Now Playing cleaner by using hardware volume buttons"
            checked={prefs.hideVolumeBar}
            onChange={(v) => onUpdatePrefs({ hideVolumeBar: v })}
          />
          <ToggleRow
            title="Show Listen Together Button"
            subtitle="Display quick APU Jam button in Now Playing utility bar"
            checked={prefs.showListenTogetherButton}
            onChange={(v) => onUpdatePrefs({ showListenTogetherButton: v })}
          />
          <ToggleRow
            title="Show Queue History Tab"
            subtitle="Allow switching between Up Next and Recently Played inside Queue"
            checked={prefs.showQueueHistory}
            onChange={(v) => onUpdatePrefs({ showQueueHistory: v })}
          />
          <ToggleRow
            title="Show Nerd Stats in Player"
            subtitle="Display audio codec, quality tier, and playback engine below artist"
            checked={prefs.showNerdStats}
            onChange={(v) => onUpdatePrefs({ showNerdStats: v })}
          />
        </div>
      );
    }

    if (section === 'about') {
      return (
        <div className="space-y-4">
          {/* App Identity Card */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-5 flex items-center gap-4">
            <img
              src="/pwa-192x192.png"
              alt="APU Music"
              width={56}
              height={56}
              className="w-14 h-14 rounded-2xl object-cover shadow-md shrink-0 block"
            />
            <div className="min-w-0">
              <p className="text-lg font-display font-bold tracking-tight">APU Music</p>
              <p className="text-xs text-zinc-500 dark:text-[#8e8e93] mt-0.5">
                Version 1.9 · Developed by APU
              </p>
            </div>
          </div>

          {/* Developer Profile Card */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
            <div className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">Developer Name</p>
                <p className="text-sm font-display font-bold mt-0.5">APURBA</p>
              </div>
              <span className="text-xs font-semibold text-[#fa2d48]">APU</span>
            </div>

            <a
              href="mailto:apurbam59@gmail.com"
              className="p-4 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Mail className="w-4 h-4 text-[#fa2d48] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">Email</p>
                  <p className="text-sm font-semibold truncate">apurbam59@gmail.com</p>
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-zinc-400 shrink-0" />
            </a>
          </div>

          {/* Official Links Card */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
            <a
              href="https://github.com/APU-13"
              target="_blank"
              rel="noopener noreferrer"
              className="p-4 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors"
            >
              <div>
                <p className="text-sm font-semibold">GitHub</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">https://github.com/APU-13</p>
              </div>
              <ExternalLink className="w-4 h-4 text-zinc-400 shrink-0" />
            </a>

            <a
              href="https://www.linkedin.com/in/apurba-mondal-460139155"
              target="_blank"
              rel="noopener noreferrer"
              className="p-4 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors"
            >
              <div>
                <p className="text-sm font-semibold">LinkedIn</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                  linkedin.com/in/apurba-mondal-460139155
                </p>
              </div>
              <ExternalLink className="w-4 h-4 text-zinc-400 shrink-0" />
            </a>

            <a
              href="https://apu-13.github.io"
              target="_blank"
              rel="noopener noreferrer"
              className="p-4 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors"
            >
              <div>
                <p className="text-sm font-semibold">Website</p>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">https://apu-13.github.io</p>
              </div>
              <ExternalLink className="w-4 h-4 text-zinc-400 shrink-0" />
            </a>
          </div>

          {/* Release Repository Info */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">App Releases</p>
              <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                APU-13/Apu-music-apk · Asset prefix: APU-Music-
              </p>
            </div>
            <a
              href="https://github.com/APU-13/Apu-music-apk/releases"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[36px] px-3.5 rounded-xl bg-[#fa2d48]/12 text-[#fa2d48] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#fa2d48]/20 transition-colors shrink-0"
            >
              Releases
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      );
    }

    return null;
  };

  if (section) {
    const activeCat = categories.find((c) => c.id === section);
    return (
      <div className="space-y-5 max-w-3xl">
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
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-2xl sm:text-4xl font-display font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-zinc-500 dark:text-[#8e8e93] mt-1">
          Audio engine, lossless downloads, appearance, and account sync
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

      {/* Grouped Settings Categories */}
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

      {/* APU Music Settings Footer */}
      <footer className="text-center space-y-1.5 pt-3 pb-4 px-2 text-xs text-zinc-500 dark:text-[#8e8e93]">
        <p className="font-semibold text-zinc-700 dark:text-zinc-200">APU Music 1.9</p>
        <p className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1">
          <a
            href="https://github.com/APU-13"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#fa2d48] hover:underline font-medium"
          >
            GitHub
          </a>
          <span aria-hidden="true">|</span>
          <a
            href="https://www.linkedin.com/in/apurba-mondal-460139155"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#fa2d48] hover:underline font-medium"
          >
            Developer
          </a>
          <span aria-hidden="true">|</span>
          <a
            href="mailto:apurbam59@gmail.com"
            className="text-[#fa2d48] hover:underline font-medium"
          >
            Contact
          </a>
          <span aria-hidden="true">|</span>
          <a
            href="https://apu-13.github.io"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#fa2d48] hover:underline font-medium"
          >
            Website
          </a>
        </p>
        <p>~YouTube Music &amp; Listen Together Backend</p>
        <p>Made with love from APU</p>
        <p className="italic text-[11px] text-zinc-400 dark:text-zinc-500 pt-1 max-w-md mx-auto">
          {"People haven't always been there for me, but music always has. — Taylor Swift"}
        </p>
      </footer>
    </div>
  );
};
