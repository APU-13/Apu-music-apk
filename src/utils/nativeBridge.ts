import {
  directFetchAccountProfile,
  directFetchAppleMotionCover,
  directFetchBrowse,
  directFetchExplore,
  directFetchHome,
  directFetchLyrics,
  directFetchMoodCategory,
  directFetchSuggest,
  directFetchTrack,
  directScrobbleListenBrainz,
  directSearchYouTubeMusic,
  type NativeHttpOptions,
  type NativeHttpResponse,
} from './ytMusicClient';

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
}

export interface NativeDownloadItem {
  id: string;
  videoId: string;
  title: string;
  artist: string;
  album: string;
  coverUrl: string;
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
  }) => Promise<void>;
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
          const data = await directFetchAppleMotionCover(nativeHttp, title, artist, album);
          return jsonResponse(data);
        }

        if (path === '/api/scrobble/listenbrainz' && (init?.method || 'GET').toUpperCase() === 'POST') {
          const bodyObj = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
          const res = await directScrobbleListenBrainz(nativeHttp, bodyObj);
          return jsonResponse(res, res.ok ? 200 : 502);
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
}): Promise<void> {
  const plugin = getPlugin();
  if (!plugin?.syncQueue) return;
  await plugin.syncQueue(opts).catch(() => {});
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

export function subscribeNativeEvents(handlers: {
  onPlaybackUpdate?: (ev: NativePlaybackUpdate) => void;
  onTrackChanged?: (trackId: string) => void;
  onTrackEnded?: (trackId: string) => void;
  onMediaNext?: () => void;
  onMediaPrev?: () => void;
  onPlaybackError?: (trackId: string, message: string) => void;
  onDownloadProgress?: (id: string, percent: number) => void;
}): () => void {
  const plugin = getPlugin();
  if (!plugin) return () => {};

  const handles: Array<Promise<{ remove: () => Promise<void> }>> = [];

  if (handlers.onPlaybackUpdate) {
    handles.push(
      plugin.addListener('playbackUpdate', (d) => {
        handlers.onPlaybackUpdate?.({
          isPlaying: Boolean(d.isPlaying),
          isBuffering: Boolean(d.isBuffering),
          positionSec: Number(d.positionSec || 0),
          durationSec: Number(d.durationSec || 0),
          trackId: String(d.trackId || ''),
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

  return () => {
    for (const h of handles) {
      void h.then((handle) => handle.remove()).catch(() => {});
    }
  };
}
