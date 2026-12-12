import {
  directFetchAccountProfile,
  directFetchAppleMotionCover,
  directFetchBrowse,
  directFetchCharts,
  directFetchExplore,
  directFetchHome,
  directFetchLyrics,
  directFetchMoodCategory,
  directFetchPersonalLibrary,
  directFetchReleaseRadar,
  directFetchSuggest,
  directFetchTrack,
  directFetchUpNext,
  directResolveOfficialAudio,
  directScrobbleListenBrainz,
  directSearchYouTubeMusic,
  type NativeHttpOptions,
  type NativeHttpResponse,
  type NativePersonalLibraryResult,
} from './ytMusicClient';

export type HapticStyle = 'tick' | 'light' | 'medium' | 'edge';

export interface NativeGoogleAccount {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
}

export interface NativePlaybackUpdate {
  isPlaying: boolean;
  isBuffering: boolean;
  positionSec: number;
  durationSec: number;
  trackId: string;
  autoMixActive?: boolean;
  autoMixPhase?: 'out' | 'in' | '';
  autoMixNextTitle?: string;
}

export interface NativePlaybackSnapshot {
  active: boolean;
  isPlaying: boolean;
  isBuffering: boolean;
  positionSec: number;
  durationSec: number;
  trackId: string;
  title?: string;
  artist?: string;
}

export interface NativeDownloadItem {
  id: string;
  videoId: string;
  title: string;
  artist: string;
  album: string;
  coverUrl: string;
  coverDataUrl?: string;
  coverPath?: string;
  publicUri?: string;
  metadataEmbedded?: boolean;
  durationSec: number;
  filePath: string;
  sizeBytes: number;
  bitrateKbps: number;
  quality?: string;
  downloadedAt: number;
}

export interface NativeLocalTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  localUri: string;
  albumArtUri: string;
  mimeType: string;
  sizeBytes: number;
}

interface ApuNativePluginInterface {
  getCapabilities: () => Promise<{ nativeEngine: boolean; version: string; signedIn?: boolean }>;
  httpRequest: (opts: {
    url: string;
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    useYouTubeAuth?: boolean;
  }) => Promise<NativeHttpResponse>;
  signInGoogleYouTube: () => Promise<{ signedIn: boolean }>;
  signOutGoogleYouTube: () => Promise<{ signedIn: boolean }>;
  getAuthStatus: () => Promise<{
    signedIn: boolean;
    displayName: string;
    email: string;
    photoURL: string;
  }>;
  saveAccountProfile: (opts: {
    displayName: string;
    email: string;
    photoURL: string;
  }) => Promise<void>;
  playTrack: (opts: {
    id: string;
    videoId?: string;
    audioUrl?: string;
    localUri?: string;
    title: string;
    artist: string;
    album?: string;
    coverUrl?: string;
    startPositionSec?: number;
    autoPlay?: boolean;
    quality?: string;
  }) => Promise<void>;
  syncQueue: (opts: {
    tracks: Array<{
      id: string;
      videoId?: string;
      audioUrl?: string;
      localUri?: string;
      title: string;
      artist: string;
      album?: string;
      coverUrl?: string;
    }>;
    repeatMode: 'off' | 'all' | 'one';
    shuffle: boolean;
    stopAtTrackEnd: boolean;
    quality: string;
    automixEnabled?: boolean;
    automixSec?: number;
  }) => Promise<void>;
  getPlaybackState: () => Promise<{
    active: boolean;
    isPlaying?: boolean;
    isBuffering?: boolean;
    positionSec?: number;
    durationSec?: number;
    trackId?: string;
    title?: string;
    artist?: string;
  }>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  stop: () => Promise<void>;
  seekTo: (opts: { positionSec: number }) => Promise<void>;
  setVolume: (opts: { volume: number }) => Promise<void>;
  setPlaybackSpeed: (opts: { speed: number }) => Promise<void>;
  setSkipSilence: (opts: { enabled: boolean }) => Promise<void>;
  setEqualizer: (opts: {
    gains: number[];
    bassBoost?: number;
    loudnessDb?: number;
    enabled: boolean;
  }) => Promise<void>;
  resolveVideoStream: (opts: { videoId: string }) => Promise<{
    url: string;
    resolution: string;
    mimeType: string;
    engine: string;
  }>;
  downloadTrack: (opts: {
    id: string;
    videoId: string;
    title: string;
    artist: string;
    album?: string;
    coverUrl?: string;
    durationSec?: number;
    quality?: string;
  }) => Promise<NativeDownloadItem>;
  listDownloads: () => Promise<{ downloads: NativeDownloadItem[] }>;
  deleteDownload: (opts: { id: string }) => Promise<{ removed: boolean }>;
  scanLocalMusic: () => Promise<{ tracks: NativeLocalTrack[] }>;
  hapticImpact?: (opts: { style: HapticStyle }) => Promise<void>;
  setBluetoothAutoPlay?: (opts: { enabled: boolean }) => Promise<void>;
  setPhoneRingtone?: (opts: {
    title: string;
    base64Wav?: string;
    trackId?: string;
    videoId?: string;
    localUri?: string;
    startSec: number;
    endSec: number;
    type: 'ringtone' | 'notification' | 'alarm';
  }) => Promise<{ success: boolean; needsPermission?: boolean; message?: string; uri?: string }>;
  getUpdateState?: (opts: {
    version: string;
    expectedSizeBytes?: number;
  }) => Promise<{
    hasCachedApk: boolean;
    canRequestPackageInstalls: boolean;
    isDownloading: boolean;
    progress: number;
    version: string;
  }>;
  installCachedUpdate?: (opts: {
    version: string;
    expectedSizeBytes?: number;
  }) => Promise<{
    success: boolean;
    needsPermission?: boolean;
    inProgress?: boolean;
    cached?: boolean;
    method?: string;
    message?: string;
  }>;
  downloadAndInstallUpdate?: (opts: {
    url: string;
    version: string;
    expectedSizeBytes?: number;
    forceRedownload?: boolean;
  }) => Promise<{
    success: boolean;
    needsPermission?: boolean;
    inProgress?: boolean;
    cached?: boolean;
    method?: string;
    message?: string;
  }>;
  shareInstalledApk?: (opts: {
    message?: string;
  }) => Promise<{ success: boolean; fileName?: string; message?: string }>;
  addListener: (
    eventName: string,
    listenerFunc: (data: Record<string, unknown>) => void
  ) => Promise<{ remove: () => Promise<void> }>;
}

function getPlugin(): ApuNativePluginInterface | null {
  if (typeof window === 'undefined') return null;
  const cap = (
    window as unknown as {
      Capacitor?: {
        isNativePlatform?: () => boolean;
        Plugins?: { ApuNative?: ApuNativePluginInterface };
      };
    }
  ).Capacitor;
  if (cap?.Plugins?.ApuNative) {
    return cap.Plugins.ApuNative;
  }
  return null;
}

export function hasNativeAndroidEngine(): boolean {
  return getPlugin() !== null;
}

export async function nativeHttp(
  url: string,
  options: NativeHttpOptions = {}
): Promise<NativeHttpResponse> {
  const plugin = getPlugin();
  if (!plugin) {
    throw new Error('ApuNative Android plugin is not available');
  }
  return plugin.httpRequest({
    url,
    method: options.method || 'GET',
    headers: options.headers,
    body: options.body,
    useYouTubeAuth: Boolean(options.useYouTubeAuth),
  });
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

let fetchBridgeInstalled = false;

/**
 * Intercepts `/api/*` requests inside the standalone Android APK and serves them
 * 100% locally via Native OkHttp -> YouTube Music / LRCLIB / ListenBrainz.
 * Zero external backend server needed!
 */
export function installNativeFetchBridge(): void {
  if (fetchBridgeInstalled || typeof window === 'undefined' || !hasNativeAndroidEngine()) {
    return;
  }
  fetchBridgeInstalled = true;

  const originalFetch = window.fetch.bind(window);

  const patchedFetch: typeof window.fetch = async (input, init) => {
    try {
      const rawUrl =
        typeof input === 'string'
          ? input
          : input instanceof URL
          ? input.toString()
          : input instanceof Request
          ? input.url
          : '';

      let parsed: URL | null = null;
      try {
        parsed = new URL(rawUrl, window.location.origin);
      } catch {
        parsed = null;
      }

      if (parsed && parsed.pathname.startsWith('/api/')) {
        const path = parsed.pathname;
        const params = parsed.searchParams;

        if (path === '/api/health') {
          return jsonResponse({ status: 'ok', app: 'APU Music Native Android 2.0' });
        }

        if (path === '/api/youtube/search') {
          const q = params.get('q') || '';
          const filter = params.get('filter') || 'all';
          if (!q.trim()) return jsonResponse({ error: 'Search query required' }, 400);
          const data = await directSearchYouTubeMusic(nativeHttp, q, filter);
          return jsonResponse(data);
        }

        if (path === '/api/youtube/home') {
          const moodParams = params.get('params') || '';
          const data = await directFetchHome(nativeHttp, moodParams);
          return jsonResponse(data);
        }

        if (path === '/api/youtube/explore') {
          const data = await directFetchExplore(nativeHttp);
          return jsonResponse(data);
        }

        if (path === '/api/youtube/mood-category') {
          const moodParams = params.get('params') || '';
          const title = params.get('title') || 'Mood';
          const data = await directFetchMoodCategory(nativeHttp, moodParams, title);
          return jsonResponse(data);
        }

        if (path === '/api/youtube/charts') {
          const chartType = params.get('type') || 'regional-top50';
          const country = params.get('country') || 'IN';
          const data = await directFetchCharts(nativeHttp, chartType, country);
          return jsonResponse(data);
        }

        if (path === '/api/youtube/resolve-official-audio') {
          const title = params.get('title') || '';
          const artist = params.get('artist') || '';
          const videoId = params.get('videoId') || '';
          const duration = Number(params.get('duration') || 0);
          const data = await directResolveOfficialAudio(nativeHttp, title, artist, videoId, duration);
          return jsonResponse(data);
        }

        if (path === '/api/youtube/up-next') {
          const videoId = params.get('videoId') || '';
          const title = params.get('title') || '';
          const artist = params.get('artist') || '';
          const continuation = params.get('continuation') || '';
          const playlistId = params.get('playlistId') || '';
          const chipParams = params.get('params') || '';
          const mode = params.get('mode') || 'all';
          const excludeIds = (params.get('excludeIds') || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          const data = await directFetchUpNext(nativeHttp, videoId, title, artist, {
            continuation,
            playlistId,
            params: chipParams,
            mode,
            excludeIds,
          });
          return jsonResponse(data);
        }

        if (path === '/api/youtube/release-radar') {
          const artists = (params.get('artists') || '')
            .split(',')
            .map((a) => a.trim())
            .filter(Boolean);
          const data = await directFetchReleaseRadar(nativeHttp, artists);
          return jsonResponse(data);
        }

        if (path.startsWith('/api/youtube/browse/')) {
          const browseId = decodeURIComponent(path.slice('/api/youtube/browse/'.length));
          const data = await directFetchBrowse(nativeHttp, browseId);
          return jsonResponse(data);
        }

        if (path === '/api/youtube/suggest') {
          const q = params.get('q') || '';
          const data = await directFetchSuggest(nativeHttp, q);
          return jsonResponse(data);
        }

        if (path.startsWith('/api/youtube/track/')) {
          const videoId = decodeURIComponent(path.slice('/api/youtube/track/'.length));
          const data = await directFetchTrack(nativeHttp, videoId);
          return jsonResponse(data);
        }

        if (path === '/api/lyrics/lrclib') {
          const title = params.get('title') || '';
          const artist = params.get('artist') || '';
          const duration = Number(params.get('duration') || '180');
          const data = await directFetchLyrics(nativeHttp, title, artist, duration);
          return jsonResponse(data);
        }

        if (path === '/api/canvas/apple') {
          const title = params.get('title') || '';
          const artist = params.get('artist') || '';
          const album = params.get('album') || '';
          const videoId = params.get('videoId') || '';
          const data = await directFetchAppleMotionCover(nativeHttp, title, artist, album, videoId);
          return jsonResponse(data);
        }

        if (path === '/api/scrobble/listenbrainz' && (init?.method || 'GET').toUpperCase() === 'POST') {
          const bodyObj = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
          const res = await directScrobbleListenBrainz(nativeHttp, bodyObj);
          return jsonResponse(res, res.ok ? 200 : 502);
        }

        if (path === '/api/app/latest-release') {
          const ghHeaders = {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'APU-Music-Updater/1.9',
          };
          let rel: Record<string, unknown> | null = null;
          const latestRes = await nativeHttp(
            'https://api.github.com/repos/APU-13/Apu-music-apk/releases/latest',
            { headers: ghHeaders }
          );
          if (latestRes.status >= 200 && latestRes.status < 300) {
            rel = JSON.parse(latestRes.body || '{}') as Record<string, unknown>;
          } else {
            const listRes = await nativeHttp(
              'https://api.github.com/repos/APU-13/Apu-music-apk/releases?per_page=1',
              { headers: ghHeaders }
            );
            if (listRes.status >= 200 && listRes.status < 300) {
              const arr = JSON.parse(listRes.body || '[]') as Array<Record<string, unknown>>;
              if (Array.isArray(arr) && arr.length > 0) rel = arr[0];
            }
          }
          if (!rel) return jsonResponse({ error: 'No GitHub releases found yet.' }, 404);
          const tagName = String(rel.tag_name || '').trim();
          const version = tagName.replace(/^v/i, '') || '1.9.0';
          const assets = Array.isArray(rel.assets)
            ? (rel.assets as Array<Record<string, unknown>>)
            : [];
          const apkAsset =
            assets.find((a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.apk')) ||
            assets[0];
          return jsonResponse({
            tagName: tagName || `v${version}`,
            version,
            releaseName: String(rel.name || `APU Music ${version}`),
            body: String(rel.body || '').slice(0, 4000),
            publishedAt: String(rel.published_at || rel.created_at || ''),
            htmlUrl: String(rel.html_url || 'https://github.com/APU-13/Apu-music-apk/releases/latest'),
            apkDownloadUrl: String(
              apkAsset?.browser_download_url || 'https://github.com/APU-13/Apu-music-apk/releases/latest'
            ),
            apkFileName: String(apkAsset?.name || `APU-Music-${version}.apk`),
            apkSizeBytes: Number(apkAsset?.size || 0),
            downloadCount: Number(apkAsset?.download_count || 0),
          });
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Native request failed';
      return jsonResponse({ error: msg }, 502);
    }

    return originalFetch(input, init);
  };

  try {
    Object.defineProperty(window, 'fetch', {
      value: patchedFetch,
      writable: true,
      configurable: true,
    });
  } catch {
    window.fetch = patchedFetch;
  }
}

export async function nativeSignInGoogle(): Promise<NativeGoogleAccount | null> {
  const plugin = getPlugin();
  if (!plugin) return null;
  const res = await plugin.signInGoogleYouTube();
  if (!res?.signedIn) return null;

  const profile = await directFetchAccountProfile(nativeHttp);
  const displayName = profile.displayName || 'Google Music User';
  const email = profile.email || 'Signed in with Google / YouTube Music';
  const photoURL = profile.photoURL || '';
  await plugin.saveAccountProfile({ displayName, email, photoURL }).catch(() => {});

  return {
    uid: `ytm-${email.toLowerCase().replace(/[^a-z0-9]/g, '') || 'user'}`,
    displayName,
    email,
    photoURL,
  };
}

export async function nativeRestoreGoogleAccount(): Promise<NativeGoogleAccount | null> {
  const plugin = getPlugin();
  if (!plugin) return null;
  const status = await plugin.getAuthStatus().catch(() => null);
  if (!status?.signedIn) return null;

  let displayName = status.displayName;
  let email = status.email;
  let photoURL = status.photoURL;

  if (!displayName) {
    const profile = await directFetchAccountProfile(nativeHttp);
    if (profile.signedIn) {
      displayName = profile.displayName || 'Google Music User';
      email = profile.email || 'YouTube Music Connected';
      photoURL = profile.photoURL || '';
      await plugin.saveAccountProfile({ displayName, email, photoURL }).catch(() => {});
    }
  }

  return {
    uid: `ytm-${(email || displayName || 'user').toLowerCase().replace(/[^a-z0-9]/g, '')}`,
    displayName: displayName || 'Google Music User',
    email: email || 'YouTube Music Connected',
    photoURL: photoURL || '',
  };
}

export async function nativeSignOutGoogle(): Promise<void> {
  const plugin = getPlugin();
  if (!plugin) return;
  await plugin.signOutGoogleYouTube();
}

export async function nativePlayTrack(opts: {
  id: string;
  videoId?: string;
  audioUrl?: string;
  localUri?: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  startPositionSec?: number;
  autoPlay?: boolean;
  quality?: string;
}): Promise<void> {
  const plugin = getPlugin();
  if (!plugin) return;
  await plugin.playTrack(opts);
}

export async function nativeSyncQueue(opts: {
  tracks: Array<{
    id: string;
    videoId?: string;
    audioUrl?: string;
    localUri?: string;
    title: string;
    artist: string;
    album?: string;
    coverUrl?: string;
  }>;
  repeatMode: 'off' | 'all' | 'one';
  shuffle: boolean;
  stopAtTrackEnd: boolean;
  quality: string;
  automixEnabled?: boolean;
  automixSec?: number;
}): Promise<void> {
  const plugin = getPlugin();
  if (!plugin?.syncQueue) return;
  await plugin.syncQueue(opts).catch(() => {});
}

export async function nativeGetPlaybackState(): Promise<NativePlaybackSnapshot | null> {
  const plugin = getPlugin();
  if (!plugin?.getPlaybackState) return null;
  try {
    const res = await plugin.getPlaybackState();
    if (!res?.active || !res.trackId) return null;
    return {
      active: true,
      isPlaying: Boolean(res.isPlaying),
      isBuffering: Boolean(res.isBuffering),
      positionSec: Number(res.positionSec || 0),
      durationSec: Number(res.durationSec || 0),
      trackId: String(res.trackId),
      title: res.title ? String(res.title) : undefined,
      artist: res.artist ? String(res.artist) : undefined,
    };
  } catch {
    return null;
  }
}

export async function nativePause(): Promise<void> {
  await getPlugin()?.pause();
}

export async function nativeResume(): Promise<void> {
  await getPlugin()?.resume();
}

export async function nativeStop(): Promise<void> {
  await getPlugin()?.stop();
}

export async function nativeSeekTo(positionSec: number): Promise<void> {
  await getPlugin()?.seekTo({ positionSec });
}

export async function nativeSetVolume(volume: number): Promise<void> {
  await getPlugin()?.setVolume({ volume });
}

export async function nativeSetPlaybackSpeed(speed: number): Promise<void> {
  await getPlugin()?.setPlaybackSpeed({ speed });
}

export async function nativeSetSkipSilence(enabled: boolean): Promise<void> {
  await getPlugin()?.setSkipSilence({ enabled });
}

export async function nativeSetEqualizer(opts: {
  gains: number[];
  bassBoost?: number;
  loudnessDb?: number;
  enabled: boolean;
}): Promise<void> {
  await getPlugin()?.setEqualizer(opts);
}

export async function nativeDownloadTrack(opts: {
  id: string;
  videoId: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  durationSec?: number;
  quality?: string;
}): Promise<NativeDownloadItem | null> {
  const plugin = getPlugin();
  if (!plugin) return null;
  return plugin.downloadTrack(opts);
}

export async function nativeListDownloads(): Promise<NativeDownloadItem[]> {
  const plugin = getPlugin();
  if (!plugin) return [];
  const res = await plugin.listDownloads();
  return Array.isArray(res?.downloads) ? res.downloads : [];
}

export async function nativeDeleteDownload(id: string): Promise<boolean> {
  const plugin = getPlugin();
  if (!plugin) return false;
  const res = await plugin.deleteDownload({ id });
  return Boolean(res?.removed);
}

export async function nativeScanLocalMusic(): Promise<NativeLocalTrack[]> {
  const plugin = getPlugin();
  if (!plugin) return [];
  const res = await plugin.scanLocalMusic();
  return Array.isArray(res?.tracks) ? res.tracks : [];
}

let lastTickHapticMs = 0;

/**
 * Triggers crisp hardware haptic feedback via Android VibratorManager / VibrationEffect
 * (with subtle vibration fallback on Android mobile web browsers).
 */
export function nativeHaptic(style: HapticStyle = 'light'): void {
  if (typeof window === 'undefined') return;
  if (style === 'tick') {
    const now = performance.now();
    if (now - lastTickHapticMs < 35) return;
    lastTickHapticMs = now;
  }

  const plugin = getPlugin();
  if (plugin?.hapticImpact) {
    void plugin.hapticImpact({ style }).catch(() => {});
    return;
  }

  // Gentle tactile fallback on Android mobile web browsers when vibration API is available
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const ms = style === 'tick' ? 5 : style === 'medium' ? 14 : style === 'edge' ? 12 : 9;
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore restricted browsers
  }
}

export async function nativeSetBluetoothAutoPlay(enabled: boolean): Promise<void> {
  await getPlugin()?.setBluetoothAutoPlay?.({ enabled }).catch(() => {});
}

export async function nativeSetPhoneRingtone(opts: {
  title: string;
  base64Wav?: string;
  trackId?: string;
  videoId?: string;
  localUri?: string;
  startSec: number;
  endSec: number;
  type: 'ringtone' | 'notification' | 'alarm';
}): Promise<{ success: boolean; needsPermission?: boolean; message?: string; uri?: string } | null> {
  const plugin = getPlugin();
  if (!plugin?.setPhoneRingtone) return null;
  try {
    return await plugin.setPhoneRingtone(opts);
  } catch {
    return { success: false, message: 'Ringtone service unavailable on this device.' };
  }
}

export async function nativeResolveVideoStream(videoId: string): Promise<{
  url: string;
  resolution: string;
  mimeType: string;
  engine: string;
} | null> {
  const plugin = getPlugin();
  if (!plugin || !videoId) return null;
  try {
    return await plugin.resolveVideoStream({ videoId });
  } catch {
    return null;
  }
}

export async function nativeFetchPersonalLibrary(): Promise<NativePersonalLibraryResult | null> {
  if (!hasNativeAndroidEngine()) return null;
  try {
    return await directFetchPersonalLibrary(nativeHttp);
  } catch {
    return null;
  }
}

export async function nativeGetAppVersion(): Promise<string | null> {
  const plugin = getPlugin();
  if (!plugin) return null;
  try {
    const caps = await plugin.getCapabilities();
    return caps?.version || null;
  } catch {
    return null;
  }
}

export interface NativeUpdateState {
  hasCachedApk: boolean;
  canRequestPackageInstalls: boolean;
  isDownloading: boolean;
  progress: number;
  version: string;
}

export async function nativeGetUpdateState(
  version: string,
  expectedSizeBytes = 0
): Promise<NativeUpdateState | null> {
  const plugin = getPlugin();
  if (!plugin?.getUpdateState || !version) return null;
  try {
    return await plugin.getUpdateState({ version, expectedSizeBytes });
  } catch {
    return null;
  }
}

export async function nativeInstallCachedUpdate(
  version: string,
  expectedSizeBytes = 0
): Promise<{
  success: boolean;
  needsPermission?: boolean;
  inProgress?: boolean;
  cached?: boolean;
  method?: string;
  message?: string;
} | null> {
  const plugin = getPlugin();
  if (!plugin?.installCachedUpdate || !version) return null;
  try {
    return await plugin.installCachedUpdate({ version, expectedSizeBytes });
  } catch {
    return { success: false, message: 'Could not launch cached APK installer.' };
  }
}

export async function nativeDownloadAndInstallUpdate(
  url: string,
  version: string,
  opts?: { expectedSizeBytes?: number; forceRedownload?: boolean }
): Promise<{
  success: boolean;
  needsPermission?: boolean;
  inProgress?: boolean;
  cached?: boolean;
  method?: string;
  message?: string;
} | null> {
  const plugin = getPlugin();
  if (!plugin?.downloadAndInstallUpdate) return null;
  try {
    return await plugin.downloadAndInstallUpdate({
      url,
      version,
      expectedSizeBytes: opts?.expectedSizeBytes ?? 0,
      forceRedownload: Boolean(opts?.forceRedownload),
    });
  } catch {
    return { success: false, message: 'In-app installer is unavailable on this device.' };
  }
}

export async function nativeShareInstalledApk(
  message?: string
): Promise<{ success: boolean; fileName?: string; message?: string } | null> {
  const plugin = getPlugin();
  if (!plugin?.shareInstalledApk) return null;
  try {
    return await plugin.shareInstalledApk({ message });
  } catch {
    return { success: false, message: 'Could not open Android APK share sheet.' };
  }
}

export function subscribeNativeEvents(handlers: {
  onPlaybackUpdate?: (ev: NativePlaybackUpdate) => void;
  onTrackChanged?: (trackId: string) => void;
  onTrackEnded?: (trackId: string) => void;
  onMediaNext?: () => void;
  onMediaPrev?: () => void;
  onPlaybackError?: (trackId: string, message: string) => void;
  onDownloadProgress?: (id: string, percent: number) => void;
  onUpdateDownloadProgress?: (percent: number) => void;
  onUpdateInstallStatus?: (status: string, message: string) => void;
}): () => void {
  const plugin = getPlugin();
  if (!plugin) return () => {};

  type ListenerHandle = { remove?: () => Promise<void> | void };
  const handles: Array<Promise<ListenerHandle> | ListenerHandle> = [];

  if (handlers.onPlaybackUpdate) {
    handles.push(
      plugin.addListener('playbackUpdate', (d) => {
        const rawPhase = String(d.autoMixPhase || '');
        handlers.onPlaybackUpdate?.({
          isPlaying: Boolean(d.isPlaying),
          isBuffering: Boolean(d.isBuffering),
          positionSec: Number(d.positionSec || 0),
          durationSec: Number(d.durationSec || 0),
          trackId: String(d.trackId || ''),
          autoMixActive: Boolean(d.autoMixActive),
          autoMixPhase: rawPhase === 'out' || rawPhase === 'in' ? rawPhase : '',
          autoMixNextTitle: String(d.autoMixNextTitle || ''),
        });
      })
    );
  }
  if (handlers.onTrackChanged) {
    handles.push(
      plugin.addListener('trackChanged', (d) => {
        const tid = String(d.trackId || '');
        if (tid) handlers.onTrackChanged?.(tid);
      })
    );
  }
  if (handlers.onTrackEnded) {
    handles.push(
      plugin.addListener('trackEnded', (d) => {
        handlers.onTrackEnded?.(String(d.trackId || ''));
      })
    );
  }
  if (handlers.onMediaNext) {
    handles.push(plugin.addListener('mediaNext', () => handlers.onMediaNext?.()));
  }
  if (handlers.onMediaPrev) {
    handles.push(plugin.addListener('mediaPrev', () => handlers.onMediaPrev?.()));
  }
  if (handlers.onPlaybackError) {
    handles.push(
      plugin.addListener('playbackError', (d) => {
        handlers.onPlaybackError?.(String(d.trackId || ''), String(d.message || 'Playback error'));
      })
    );
  }
  if (handlers.onDownloadProgress) {
    handles.push(
      plugin.addListener('downloadProgress', (d) => {
        handlers.onDownloadProgress?.(String(d.id || ''), Number(d.percent || 0));
      })
    );
  }
  if (handlers.onUpdateDownloadProgress) {
    handles.push(
      plugin.addListener('updateDownloadProgress', (d) => {
        handlers.onUpdateDownloadProgress?.(Number(d.percent || 0));
      })
    );
  }
  if (handlers.onUpdateInstallStatus) {
    handles.push(
      plugin.addListener('updateInstallStatus', (d) => {
        handlers.onUpdateInstallStatus?.(String(d.status || 'error'), String(d.message || ''));
      })
    );
  }

  return () => {
    for (const h of handles) {
      if (!h) continue;
      try {
        if (typeof (h as ListenerHandle).remove === 'function') {
          void Promise.resolve((h as ListenerHandle).remove?.()).catch(() => {});
        } else if (typeof (h as Promise<ListenerHandle>).then === 'function') {
          void (h as Promise<ListenerHandle>)
            .then((handle) => handle?.remove?.())
            .catch(() => {});
        }
      } catch {
        // Ignore cleanup errors during unmount
      }
    }
  };
}
