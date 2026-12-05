import React, { useRef, useState } from 'react';
import {
  Activity,
  Cloud,
  CloudOff,
  Download,
  FileDown,
  FileUp,
  HardDrive,
  Laptop,
  LogIn,
  LogOut,
  RefreshCw,
  Smartphone,
  Tablet,
  Trash2,
  Upload,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { DeviceSession, ScrobbleEntry } from '../types/music';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface SyncAndDevicesViewProps {
  user: User | null;
  isOnline: boolean;
  offlineMode: boolean;
  currentDeviceId: string;
  currentDeviceName: string;
  devices: DeviceSession[];
  downloadedCount: number;
  offlineStorageBytes: number;
  pendingSyncCount: number;
  lastSyncedAt: number | null;
  isSyncing: boolean;
  isBatchDownloading: boolean;
  scrobbleHistory: ScrobbleEntry[];
  listenBrainzToken: string;
  autoScrobbleEnabled: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onToggleOfflineMode: (val: boolean) => void;
  onPushCurrentDevice: () => Promise<void>;
  onHandoffFromDevice: (device: DeviceSession) => void;
  onFlushOfflineSync: () => Promise<void>;
  onDownloadAllLibrary: () => Promise<void>;
  onClearOfflineVault: () => Promise<void>;
  onImportLocalFiles: (files: FileList) => Promise<void>;
  onSaveListenBrainzToken: (token: string) => void;
  onToggleAutoScrobble: (enabled: boolean) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => Promise<void>;
}

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const SyncAndDevicesView: React.FC<SyncAndDevicesViewProps> = ({
  user,
  isOnline,
  offlineMode,
  currentDeviceId,
  currentDeviceName,
  devices,
  downloadedCount,
  offlineStorageBytes,
  pendingSyncCount,
  lastSyncedAt,
  isSyncing,
  isBatchDownloading,
  scrobbleHistory,
  listenBrainzToken,
  autoScrobbleEnabled,
  onSignIn,
  onSignOut,
  onToggleOfflineMode,
  onPushCurrentDevice,
  onHandoffFromDevice,
  onFlushOfflineSync,
  onDownloadAllLibrary,
  onClearOfflineVault,
  onImportLocalFiles,
  onSaveListenBrainzToken,
  onToggleAutoScrobble,
  onExportBackup,
  onImportBackup,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [tokenDraft, setTokenDraft] = useState(listenBrainzToken);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const mbUsed = (offlineStorageBytes / (1024 * 1024)).toFixed(1);

  return (
    <div className="space-y-8 pb-8">
      <div>
        <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight">
          Cloud Sync, Devices & Offline Vault
        </h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
          Switch seamlessly between desktop and mobile, manage local offline downloads, and keep offline edits queued for cloud sync.
        </p>
      </div>

      {/* Cloud Account & Offline Sync Queue */}
      <section className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          {user?.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'User'}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-2xl object-cover shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded-2xl bg-[#fa243c]/15 text-[#fa243c] flex items-center justify-center shrink-0">
              {isOnline ? <Cloud className="w-6 h-6" /> : <CloudOff className="w-6 h-6" />}
            </div>
          )}
          <div>
            <h3 className="font-display font-semibold text-base">
              {user ? user.displayName || 'APU Cloud Account' : 'Local Mode (Sign in for Cloud Sync)'}
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              {isOnline ? 'Network online' : 'Network offline'} ·{' '}
              {pendingSyncCount > 0
                ? `${pendingSyncCount} offline change${pendingSyncCount > 1 ? 's' : ''} queued`
                : lastSyncedAt
                ? `Synced at ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : 'Ready to sync'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {user ? (
            <>
              <button
                type="button"
                disabled={isSyncing || !isOnline}
                onClick={() => void onFlushOfflineSync()}
                className="min-h-[42px] px-4 rounded-xl border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-white/[0.04] hover:border-[#fa243c]/60 text-xs font-semibold flex items-center gap-2 disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                {pendingSyncCount > 0 ? `Sync Queue (${pendingSyncCount})` : 'Sync Now'}
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[42px] px-4 rounded-xl border border-zinc-200 dark:border-white/15 text-xs font-semibold flex items-center gap-2 hover:bg-zinc-100 dark:hover:bg-white/10 whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="min-h-[44px] px-5 rounded-xl bg-[#fa243c] text-white font-semibold text-sm flex items-center gap-2 hover:bg-[#e11d38] transition-colors whitespace-nowrap shrink-0"
            >
              <LogIn className="w-4 h-4" />
              Connect Google Cloud Sync
            </button>
          )}
        </div>
      </section>

      {/* Seamless Cross-Device Switching */}
      <section className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-display font-semibold">Seamless Device Switching</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              This device: {currentDeviceName}
            </p>
          </div>
          {user && (
            <button
              type="button"
              disabled={!isOnline}
              onClick={() => void onPushCurrentDevice()}
              className="min-h-[42px] px-4 rounded-xl bg-[#fa243c] text-white font-semibold text-xs hover:bg-[#e11d38] disabled:opacity-45 transition-colors self-start sm:self-auto whitespace-nowrap shrink-0"
            >
              Push Playback State to Cloud
            </button>
          )}
        </div>

        {!user ? (
          <p className="text-sm text-zinc-500 dark:text-zinc-400 py-4">
            Sign in with Google above to view your active desktop and mobile devices and resume tracks at the exact second across screens.
          </p>
        ) : devices.length === 0 ? (
          <p className="text-sm text-zinc-500 dark:text-zinc-400 py-4">
            No remote device snapshots yet. Tap “Push Playback State to Cloud” to register this device for cross-platform handoff.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {devices.map((dev) => {
              const isCurrent = dev.deviceId === currentDeviceId;
              const Icon =
                dev.platform === 'mobile'
                  ? Smartphone
                  : dev.platform === 'tablet'
                  ? Tablet
                  : Laptop;
              return (
                <div
                  key={dev.deviceId}
                  className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.03] p-4 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#fa243c]/15 text-[#fa243c] flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-display font-semibold text-sm truncate">
                        {dev.deviceName} {isCurrent ? '(This Device)' : ''}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {dev.currentTrackTitle} · <span className="font-mono tabular-nums">{fmtTime(dev.positionSec)}</span>
                      </p>
                    </div>
                  </div>
                  {!isCurrent && (
                    <button
                      type="button"
                      onClick={() => onHandoffFromDevice(dev)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0"
                    >
                      Continue Here
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Offline Playback Vault, Local File Import & PWA Install */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <HardDrive className="w-5 h-5 text-[#fa243c]" />
              <h3 className="text-lg font-display font-semibold">Offline Audio Vault</h3>
            </div>
            <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
              {downloadedCount} tracks · {mbUsed} MB
            </span>
          </div>

          <label className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200 dark:border-white/10 cursor-pointer">
            <div>
              <p className="text-sm font-semibold">Offline Listening Mode</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Restrict library to locally cached audio and queue cloud edits until back online.
              </p>
            </div>
            <input
              type="checkbox"
              checked={offlineMode}
              onChange={(e) => onToggleOfflineMode(e.target.checked)}
              className="w-5 h-5 accent-[#fa243c] rounded shrink-0 cursor-pointer"
            />
          </label>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={isBatchDownloading}
              onClick={() => void onDownloadAllLibrary()}
              className="min-h-[44px] px-4 rounded-xl bg-[#fa243c] text-white font-semibold text-xs flex items-center gap-2 hover:bg-[#e11d38] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              {isBatchDownloading ? 'Caching Library...' : 'Download All Library Offline'}
            </button>

            <button
              type="button"
              onClick={() => void onClearOfflineVault()}
              className="min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-white/15 text-xs font-semibold flex items-center gap-2 hover:border-red-500/50 hover:text-red-500 transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-4 h-4" />
              Clear Cache
            </button>
          </div>
        </div>

        <div className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-6 space-y-5">
          <div>
            <h3 className="text-lg font-display font-semibold">Local Files & Cross-Platform App</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
              Import your own lossless FLAC, WAV, or MP3 audio directly into your offline vault, or install APU Music as a standalone app on desktop and mobile.
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                void onImportLocalFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] px-4 rounded-xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 font-semibold text-xs flex items-center gap-2 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              <Upload className="w-4 h-4" />
              Import Audio Files (MP3 / FLAC / WAV)
            </button>

            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={() => void install()}
                className="min-h-[44px] px-4 rounded-xl border border-[#fa243c]/50 bg-[#fa243c]/10 text-[#fa233b] dark:text-[#ff375f] font-semibold text-xs flex items-center gap-2 hover:bg-[#fa243c]/20 whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                Install APU Music App
              </button>
            )}

            {!isInstalled && isIOS && (
              <button
                type="button"
                onClick={() => setShowIOSGuide(true)}
                className="min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-white/15 text-xs font-semibold hover:border-[#fa243c]/50 whitespace-nowrap shrink-0"
              >
                Install on iPhone / iPad
              </button>
            )}
          </div>
        </div>
      </section>

      {/* ListenBrainz Scrobbling, Listening History & Library Backup (BitChord Features) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Activity className="w-5 h-5 text-[#fa243c]" />
              <h3 className="text-lg font-display font-semibold">ListenBrainz Scrobbling & History</h3>
            </div>
            <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
              {scrobbleHistory.length} plays
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSaveListenBrainzToken(tokenDraft.trim());
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              type="password"
              value={tokenDraft}
              onChange={(e) => setTokenDraft(e.target.value)}
              placeholder="Paste ListenBrainz User Token (stored on-device)"
              className="flex-1 min-h-[42px] px-3.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.04] text-xs focus:outline-none focus:border-[#fa243c]"
            />
            <button
              type="submit"
              className="min-h-[42px] px-4 rounded-xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 font-semibold text-xs whitespace-nowrap shrink-0"
            >
              Save Token
            </button>
          </form>

          <label className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200 dark:border-white/10 cursor-pointer">
            <div>
              <p className="text-sm font-semibold">Auto-Scrobble Completed Plays</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Logs every played track locally and submits to ListenBrainz when a token is saved.
              </p>
            </div>
            <input
              type="checkbox"
              checked={autoScrobbleEnabled}
              onChange={(e) => onToggleAutoScrobble(e.target.checked)}
              className="w-5 h-5 accent-[#fa243c] rounded shrink-0 cursor-pointer"
            />
          </label>

          {scrobbleHistory.length === 0 ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 py-2">
              Play any track for 25+ seconds to build your listening history.
            </p>
          ) : (
            <div className="max-h-48 overflow-y-auto divide-y divide-zinc-100 dark:divide-white/[0.06] border border-zinc-200/80 dark:border-white/10 rounded-2xl">
              {scrobbleHistory.slice(0, 15).map((entry) => (
                <div key={entry.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">{entry.title}</p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      {entry.artist} · {entry.source}
                      {entry.scrobbledToListenBrainz ? ' · Scrobbled' : ''}
                    </p>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-zinc-400 shrink-0">
                    {new Date(entry.playedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-2">
            <h3 className="text-lg font-display font-semibold">Full Library Backup & Restore</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Export your complete APU Music library — including playlists, favorites, saved YouTube streams, 15-band EQ curve, playback settings, and listening history — into a portable JSON file, or restore it anytime.
            </p>
          </div>

          <input
            ref={backupInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                void onImportBackup(file);
                e.target.value = '';
              }
            }}
          />

          <div className="flex flex-wrap gap-2.5 pt-2">
            <button
              type="button"
              onClick={onExportBackup}
              className="min-h-[44px] px-4 rounded-xl bg-[#fa243c] text-white font-semibold text-xs flex items-center gap-2 hover:bg-[#e11d38] transition-colors whitespace-nowrap shrink-0"
            >
              <FileDown className="w-4 h-4" />
              Export Library Backup (.json)
            </button>

            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-white/15 font-semibold text-xs flex items-center gap-2 hover:border-[#fa243c]/60 transition-colors whitespace-nowrap shrink-0"
            >
              <FileUp className="w-4 h-4" />
              Restore from Backup
            </button>
          </div>
        </div>
      </section>

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-w-sm w-full rounded-3xl bg-white dark:bg-[#1c1c1e] border border-zinc-200 dark:border-white/10 p-6 space-y-4">
            <h4 className="font-display font-semibold text-base">Install APU Music on iOS</h4>
            <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
              1. Tap the <strong>Share</strong> icon in Safari.<br />
              2. Select <strong>Add to Home Screen</strong> for standalone offline playback.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[42px] rounded-xl bg-[#fa243c] text-white font-semibold text-sm"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
