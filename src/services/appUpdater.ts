import { apiUrl } from '../utils/apiBase';

export const GITHUB_REPO = 'APU-13/Apu-music-apk';
export const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases/latest`;
export const WEB_APP_URL =
  'https://ais-pre-dudlcuwi2l72xooio2wlbr-468495435279.asia-northeast1.run.app';

// Automatically stamped during GitHub Actions APK builds via VITE_APP_VERSION (e.g. "1.9.42")
const ENV_VERSION = (import.meta.env?.VITE_APP_VERSION as string | undefined)?.trim();
export const BUNDLED_APP_VERSION = ENV_VERSION && ENV_VERSION.length > 0 ? ENV_VERSION : '1.9.0';

export interface AppReleaseInfo {
  tagName: string;
  version: string;
  releaseName: string;
  body: string;
  publishedAt: string;
  htmlUrl: string;
  apkDownloadUrl: string;
  apkFileName: string;
  apkSizeBytes: number;
  downloadCount: number;
}

const DISMISSED_VERSION_KEY = 'apu_dismissed_update_tag_v1';

export function getDismissedUpdateTag(): string {
  try {
    return localStorage.getItem(DISMISSED_VERSION_KEY) || '';
  } catch {
    return '';
  }
}

export function setDismissedUpdateTag(tag: string): void {
  try {
    localStorage.setItem(DISMISSED_VERSION_KEY, tag);
  } catch {
    // ignore storage errors
  }
}

function parseVersionParts(raw: string): number[] {
  const cleaned = (raw || '')
    .trim()
    .replace(/^v/i, '')
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n));
  return cleaned.length > 0 ? cleaned : [0];
}

/**
 * Returns > 0 if versionA > versionB, < 0 if versionA < versionB, 0 if equal.
 * Supports tags like "v1.9.42", "1.9", "2.0.1".
 */
export function compareVersions(versionA: string, versionB: string): number {
  const a = parseVersionParts(versionA);
  const b = parseVersionParts(versionB);
  const maxLen = Math.max(a.length, b.length);
  for (let i = 0; i < maxLen; i++) {
    const na = a[i] ?? 0;
    const nb = b[i] ?? 0;
    if (na !== nb) return na - nb;
  }
  return 0;
}

export function isNewerRelease(latestVersion: string, installedVersion: string): boolean {
  if (!latestVersion) return false;
  return compareVersions(latestVersion, installedVersion) > 0;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function formatReleaseDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export async function fetchLatestGitHubRelease(forceRefresh = false): Promise<AppReleaseInfo> {
  const url = apiUrl(`/api/app/latest-release${forceRefresh ? '?force=1' : ''}`);
  const resp = await fetch(url);
  const data = (await resp.json().catch(() => ({}))) as Partial<AppReleaseInfo> & {
    error?: string;
  };
  if (!resp.ok || !data.version) {
    throw new Error(data.error || 'Could not reach GitHub Releases.');
  }
  return {
    tagName: data.tagName || `v${data.version}`,
    version: data.version,
    releaseName: data.releaseName || `APU Music ${data.version}`,
    body: data.body || '',
    publishedAt: data.publishedAt || '',
    htmlUrl: data.htmlUrl || GITHUB_RELEASES_URL,
    apkDownloadUrl: data.apkDownloadUrl || GITHUB_RELEASES_URL,
    apkFileName: data.apkFileName || `APU-Music-${data.version}.apk`,
    apkSizeBytes: Number(data.apkSizeBytes || 0),
    downloadCount: Number(data.downloadCount || 0),
  };
}

/**
 * Triggers a direct file download in Web browsers without using window.open (iframe safe).
 */
export function triggerDirectApkDownload(url: string, fileName = 'APU-Music.apk'): void {
  const safeUrl = url && url.startsWith('https://') ? url : GITHUB_RELEASES_URL;
  const a = document.createElement('a');
  a.href = safeUrl;
  a.download = fileName;
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function buildAppShareMessage(release?: AppReleaseInfo | null): {
  title: string;
  text: string;
  url: string;
} {
  const apkUrl = release?.apkDownloadUrl || GITHUB_RELEASES_URL;
  const versionLabel = release?.version ? `v${release.version}` : `v${BUNDLED_APP_VERSION}`;
  return {
    title: `APU Music ${versionLabel}`,
    text: `Check out APU Music (${versionLabel}) — lossless-grade music streaming, AutoMix, Ringtone Maker, Car Mode & offline playback!\n\nDirect Android APK Download:\n${apkUrl}\n\nPlay on Windows / Web:\n${WEB_APP_URL}`,
    url: apkUrl,
  };
}

export async function shareAppDownloadLink(
  release?: AppReleaseInfo | null
): Promise<'shared' | 'copied'> {
  const payload = buildAppShareMessage(release);
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
      });
      return 'shared';
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        return 'shared';
      }
    }
  }
  await navigator.clipboard?.writeText(payload.text).catch(() => {});
  return 'copied';
}
