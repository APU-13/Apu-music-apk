import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Package,
  RefreshCw,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import {
  formatBytes,
  formatReleaseDate,
  GITHUB_RELEASES_URL,
  GITHUB_REPO,
  WEB_APP_URL,
  type AppReleaseInfo,
} from '../services/appUpdater';
import { hasNativeAndroidEngine } from '../utils/nativeBridge';

export type AppUpdatePhase =
  | 'idle'
  | 'needs_permission'
  | 'downloading'
  | 'verifying'
  | 'installing'
  | 'ready'
  | 'error';

interface AppUpdatesViewProps {
  installedVersion: string;
  latestRelease: AppReleaseInfo | null;
  hasUpdate: boolean;
  isChecking: boolean;
  checkError: string | null;
  lastCheckedAt: number | null;
  updateDownloadProgress: number | null;
  isUpdating: boolean;
  updatePhase: AppUpdatePhase;
  updateStatusMessage: string | null;
  isCachedUpdateReady: boolean;
  onCheckNow: () => void;
  onDownloadUpdate: () => void;
  onForceRedownload: () => void;
  onShareFullApk: () => void;
  onShareDownloadLink: () => void;
  onCopyApkLink: () => void;
}

function parseReleaseNotes(body: string): string[] {
  if (!body) return [];
  return body
    .split(/\r?\n/)
    .map((line) => line.replace(/^[\s\-*•]+/, '').replace(/\*\*/g, '').trim())
    .filter((line) => line.length > 0)
    .slice(0, 10);
}

export const AppUpdatesView: React.FC<AppUpdatesViewProps> = ({
  installedVersion,
  latestRelease,
  hasUpdate,
  isChecking,
  checkError,
  lastCheckedAt,
  updateDownloadProgress,
  isUpdating,
  updatePhase,
  updateStatusMessage,
  isCachedUpdateReady,
  onCheckNow,
  onDownloadUpdate,
  onForceRedownload,
  onShareFullApk,
  onShareDownloadLink,
  onCopyApkLink,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const isNativeAndroid = hasNativeAndroidEngine();
  const notes = parseReleaseNotes(latestRelease?.body || '');
  const directApkUrl = latestRelease?.apkDownloadUrl || GITHUB_RELEASES_URL;
  const isBusy = isUpdating || updatePhase === 'downloading' || updatePhase === 'verifying' || updatePhase === 'installing';

  const handleCopy = () => {
    onCopyApkLink();
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  const primaryButtonLabel = (() => {
    if (updatePhase === 'downloading') {
      return updateDownloadProgress !== null
        ? `Downloading (${updateDownloadProgress}%)...`
        : 'Downloading Update...';
    }
    if (updatePhase === 'verifying') return 'Verifying APK...';
    if (updatePhase === 'installing') return 'Opening Installer...';
    if (updatePhase === 'needs_permission') return 'Allow & Install Update';
    if (updatePhase === 'error') return 'Retry Update';
    if (isNativeAndroid && isCachedUpdateReady && latestRelease) {
      return `Install Now (v${latestRelease.version} · Ready)`;
    }
    if (hasUpdate && latestRelease) {
      return isNativeAndroid
        ? `Update Now (v${latestRelease.version})`
        : `Direct Download APK (v${latestRelease.version})`;
    }
    return isNativeAndroid ? 'Re-download & Install Latest APK' : 'Direct Download Android APK';
  })();

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider apu-accent-text">
            GitHub Auto-Updater
          </p>
          <h1 className="text-3xl font-display font-bold tracking-tight">App Updates &amp; Share</h1>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
            Stay up to date directly from <span className="font-mono">{GITHUB_REPO}</span> releases or share APU Music with friends.
          </p>
        </div>

        <button
          type="button"
          disabled={isChecking}
          onClick={onCheckNow}
          className="min-h-[40px] px-4 rounded-xl bg-zinc-200/80 dark:bg-white/10 hover:bg-zinc-200 dark:hover:bg-white/15 text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
          {isChecking ? 'Checking GitHub...' : 'Check for Updates'}
        </button>
      </div>

      {/* Installed Version & Update Status Card */}
      <section className="rounded-3xl p-5 sm:p-6 bg-white/85 dark:bg-[#1c1c1e] border border-zinc-200/80 dark:border-white/10 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src="/pwa-192x192.png"
              alt="APU Music"
              className="w-14 h-14 rounded-2xl shadow-md object-cover shrink-0"
            />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-display font-bold">
                  APU Music v{installedVersion}
                </h2>
                <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-zinc-100 dark:bg-white/10 text-zinc-700 dark:text-zinc-200">
                  {isNativeAndroid ? 'Android Native APK' : 'Web / Desktop App'}
                </span>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {hasUpdate && latestRelease
                  ? isCachedUpdateReady
                    ? `v${latestRelease.version} is downloaded & verified — tap Install Now to update immediately.`
                    : `New version v${latestRelease.version} is ready on GitHub Releases.`
                  : latestRelease
                  ? `You’re on the latest release (GitHub latest: v${latestRelease.version}).`
                  : 'Connected to GitHub Releases for automatic update notifications.'}
              </p>
              {lastCheckedAt && (
                <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
                  Last checked:{' '}
                  {new Date(lastCheckedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
              )}
            </div>
          </div>

          <div className="shrink-0">
            {hasUpdate ? (
              <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#fa243c]/15 text-[#fa243c] border border-[#fa243c]/30 text-xs font-bold">
                <Sparkles className="w-3.5 h-3.5" />
                {isCachedUpdateReady ? 'Ready to Install' : 'Update Available'}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 text-xs font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Up to Date
              </span>
            )}
          </div>
        </div>

        {checkError && (
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-300">
            {checkError}
          </div>
        )}

        {/* Latest GitHub Release Details + Direct Download / Install Update */}
        <div
          className={`rounded-2xl p-4 sm:p-5 border space-y-4 ${
            hasUpdate
              ? 'bg-gradient-to-br from-[#fa243c]/12 via-zinc-50 to-zinc-100/80 dark:from-[#fa243c]/18 dark:via-[#242428] dark:to-[#18181b] border-[#fa243c]/35'
              : 'bg-zinc-50/90 dark:bg-white/[0.04] border-zinc-200/70 dark:border-white/[0.08]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Latest GitHub Release
              </p>
              <h3 className="text-base sm:text-lg font-display font-bold mt-0.5">
                {latestRelease ? latestRelease.releaseName : `APU Music v${installedVersion}`}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
              {latestRelease?.tagName && (
                <span className="px-2 py-0.5 rounded-md bg-zinc-200/70 dark:bg-white/10 text-zinc-800 dark:text-zinc-200 font-semibold">
                  {latestRelease.tagName}
                </span>
              )}
              {latestRelease?.apkSizeBytes ? (
                <span>{formatBytes(latestRelease.apkSizeBytes)}</span>
              ) : null}
              {latestRelease?.publishedAt ? (
                <span>· {formatReleaseDate(latestRelease.publishedAt)}</span>
              ) : null}
            </div>
          </div>

          {notes.length > 0 && (
            <ul className="space-y-1.5 text-xs text-zinc-600 dark:text-zinc-300 list-disc pl-4">
              {notes.map((line, i) => (
                <li key={i} className="leading-relaxed">
                  {line}
                </li>
              ))}
            </ul>
          )}

          {/* Live Android APK download / verification / install progress bar */}
          {isBusy && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium">
                <span className="flex items-center gap-2 text-[#fa243c]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {updateStatusMessage ||
                    (updatePhase === 'verifying'
                      ? 'Verifying downloaded APK package...'
                      : updatePhase === 'installing'
                      ? 'Opening Android installer...'
                      : 'Downloading APK from GitHub...')}
                </span>
                <span className="font-mono tabular-nums">
                  {updatePhase === 'installing' || updatePhase === 'verifying'
                    ? '100%'
                    : updateDownloadProgress !== null
                    ? `${updateDownloadProgress}%`
                    : '...'}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-zinc-200 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full apu-accent-bg transition-all duration-200"
                  style={{
                    width: `${
                      updatePhase === 'installing' || updatePhase === 'verifying'
                        ? 100
                        : Math.max(8, updateDownloadProgress ?? 12)
                    }%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Persistent Status Callouts for Permission, Ready-to-Install, or Errors */}
          {!isBusy && updatePhase === 'needs_permission' && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {updateStatusMessage ||
                  "Enable 'Allow from this source' in Android Settings — the update will download and install automatically as soon as you return."}
              </span>
            </div>
          )}

          {!isBusy && updatePhase === 'error' && updateStatusMessage && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-600 dark:text-red-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{updateStatusMessage}</span>
            </div>
          )}

          {!isBusy && isNativeAndroid && isCachedUpdateReady && updatePhase !== 'error' && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-700 dark:text-emerald-300 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                APK verified and cached on your phone. Tap <strong>Install Now</strong> to launch Android&apos;s installer immediately with zero re-download.
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={isBusy}
              onClick={onDownloadUpdate}
              className="min-h-[44px] px-5 rounded-xl apu-accent-bg text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-md hover:opacity-95 transition-opacity disabled:opacity-60"
            >
              {isBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ArrowDownToLine className="w-4 h-4" />
              )}
              {primaryButtonLabel}
            </button>

            {isNativeAndroid && isCachedUpdateReady && !isBusy && (
              <button
                type="button"
                onClick={onForceRedownload}
                className="min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-white/15 bg-white/70 dark:bg-white/[0.06] hover:bg-white dark:hover:bg-white/10 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Re-download APK
              </button>
            )}

            <a
              href={latestRelease?.htmlUrl || GITHUB_RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-white/15 bg-white/70 dark:bg-white/[0.06] hover:bg-white dark:hover:bg-white/10 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              GitHub Release Page
            </a>
          </div>
        </div>
      </section>

      {/* Share APU Music: Full APK File OR Download Link */}
      <section className="rounded-3xl p-5 sm:p-6 bg-white/85 dark:bg-[#1c1c1e] border border-zinc-200/80 dark:border-white/10 shadow-sm space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-display font-bold flex items-center gap-2">
            <Share2 className="w-5 h-5 text-[#fa243c]" />
            Share APU Music with Friends
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Send the full Android APK file directly (WhatsApp, Telegram, Quick Share, Bluetooth) or share the instant download link.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onShareFullApk}
            className="p-4 rounded-2xl border border-[#fa243c]/30 bg-[#fa243c]/10 hover:bg-[#fa243c]/18 text-left transition-colors flex items-start gap-3.5"
          >
            <div className="w-10 h-10 rounded-xl apu-accent-bg text-white flex items-center justify-center shrink-0">
              <Package className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-display font-bold text-zinc-900 dark:text-white">
                Share Full APK File
              </p>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-snug">
                {isNativeAndroid
                  ? 'Extracts your installed APU Music APK and opens Android Share Sheet directly.'
                  : 'Downloads the full signed .apk package from GitHub ready to send anywhere.'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onShareDownloadLink}
            className="p-4 rounded-2xl border border-zinc-200 dark:border-white/12 bg-zinc-50 dark:bg-white/[0.04] hover:bg-zinc-100 dark:hover:bg-white/[0.09] text-left transition-colors flex items-start gap-3.5"
          >
            <div className="w-10 h-10 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-black flex items-center justify-center shrink-0">
              <Link2 className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-display font-bold text-zinc-900 dark:text-white">
                Share Download Link
              </p>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-snug">
                Share a ready-made invite with both the Direct GitHub APK link and the Web App link.
              </p>
            </div>
          </button>
        </div>

        {/* One-tap Copy Direct APK URL */}
        <div className="p-3 rounded-2xl bg-zinc-100/90 dark:bg-black/30 border border-zinc-200/70 dark:border-white/[0.08] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Smartphone className="w-4 h-4 text-zinc-400 shrink-0" />
            <span className="text-xs font-mono text-zinc-600 dark:text-zinc-300 truncate">
              {directApkUrl}
            </span>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="min-h-[34px] px-3 rounded-xl bg-white dark:bg-white/10 hover:bg-zinc-50 dark:hover:bg-white/15 border border-zinc-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedLink ? 'Copied' : 'Copy Link'}
          </button>
        </div>

        <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
          Web / Desktop App URL: <span className="font-mono">{WEB_APP_URL}</span>
        </p>
      </section>
    </div>
  );
};
