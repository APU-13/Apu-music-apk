import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '6mb' }));

// Allow standalone Capacitor Android APK (https://localhost / capacitor://localhost) to call API endpoints cleanly
app.use('/api', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

const YT_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const YT_PLAYLIST_REGEX = /^[a-zA-Z0-9_-]{12,64}$/;
const SPOTIFY_PLAYLIST_REGEX = /^[a-zA-Z0-9]{22}$/;

function getAiClient(): GoogleGenAI {
  const rawKey = process.env.GEMINI_API_KEY || '';
  const apiKey = rawKey.trim().replace(/^['"]|['"]$/g, '');
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured. Please set a valid Gemini API key in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(error: unknown, fallback: string): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error || fallback);
  const lower = raw.toLowerCase();
  if (
    lower.includes('api key not valid') ||
    lower.includes('api_key_invalid') ||
    lower.includes('unauthenticated') ||
    lower.includes('access_token_type_unsupported') ||
    lower.includes('permission_denied') ||
    lower.includes('gemini_api_key is not configured')
  ) {
    return {
      status: 401,
      message:
        'Gemini API key is missing or invalid. Please check or select a valid GEMINI_API_KEY in Settings > Secrets, then try again.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message:
        'Gemini API quota limit reached. Please wait a moment or check your billing-enabled API key in Settings > Secrets.',
    };
  }
  try {
    const parsed = JSON.parse(raw) as { error?: { code?: number; message?: string } };
    if (parsed?.error?.message) {
      return {
        status: typeof parsed.error.code === 'number' && parsed.error.code >= 400 ? parsed.error.code : 500,
        message: parsed.error.message,
      };
    }
  } catch {
    // raw string is not JSON
  }
  return { status: 500, message: raw || fallback };
}

async function generateGeminiWithRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
      const isTransient = msg.includes('503') || msg.includes('unavailable') || msg.includes('overloaded') || msg.includes('timeout');
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
  throw lastError;
}

function parseJsonSafe(rawText: string | undefined): Record<string, unknown> {
  const cleaned = (rawText ?? '{}')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned || '{}') as Record<string, unknown>;
}

function parseDurationToSeconds(text: string): number {
  if (!text || typeof text !== 'string') return 180;
  const parts = text
    .trim()
    .split(':')
    .map((p) => Number(p))
    .filter((n) => Number.isFinite(n) && n >= 0);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return 180;
}

function parseLrcText(lrc: string): Array<{ time: number; text: string }> {
  const lines: Array<{ time: number; text: string }> = [];
  const rawLines = lrc.split(/\r?\n/);
  const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)/;
  for (const raw of rawLines) {
    const m = raw.match(regex);
    if (!m) continue;
    const mins = Number(m[1]);
    const secs = Number(m[2]);
    const frac = m[3] ? Number(m[3].padEnd(3, '0')) / 1000 : 0;
    const text = m[4].trim();
    if (text.length > 0) {
      lines.push({
        time: Math.round((mins * 60 + secs + frac) * 100) / 100,
        text,
      });
    }
  }
  lines.sort((a, b) => a.time - b.time);
  return lines;
}

interface YouTubeResultItem {
  videoId: string;
  title: string;
  artist: string;
  album?: string;
  durationSec: number;
  thumbnail: string;
  viewsLabel: string;
  explicit: boolean;
  isVideo?: boolean;
}

interface YtMusicArtistItem {
  browseId: string;
  name: string;
  subscribers: string;
  thumbnail: string;
}

interface YtMusicAlbumItem {
  browseId: string;
  title: string;
  artist: string;
  year: string;
  kind: string;
  thumbnail: string;
}

interface YtMusicTopResult {
  type: 'artist' | 'song' | 'album' | 'video' | 'playlist';
  title: string;
  subtitle: string;
  thumbnail: string;
  browseId?: string;
  videoId?: string;
  artist?: string;
  album?: string;
  durationSec?: number;
  topSongs?: YouTubeResultItem[];
}

interface YtMusicHomeCard {
  id: string;
  title: string;
  subtitle: string;
  thumbnail: string;
  videoId?: string;
  browseId?: string;
  playlistId?: string;
  kind: 'song' | 'album' | 'playlist' | 'artist' | 'video';
}

interface YtMusicHomeShelf {
  title: string;
  kind: 'songs' | 'cards';
  songs?: YouTubeResultItem[];
  cards?: YtMusicHomeCard[];
}

const YT_MUSIC_HEADERS = {
  'Content-Type': 'application/json',
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Origin: 'https://music.youtube.com',
  Referer: 'https://music.youtube.com/',
  'Accept-Language': 'en-US,en;q=0.9',
};

const YT_MUSIC_CONTEXT = {
  client: {
    clientName: 'WEB_REMIX',
    clientVersion: '1.20240529.01.00',
    hl: 'en',
    gl: 'US',
  },
};

const YT_MUSIC_FILTER_PARAMS: Record<string, string> = {
  songs: 'EgWKAQIIAWoSEAUQBBAJEAMQEBAKEBUQDhAR',
  videos: 'EgWKAQIQAWoSEAUQBBAJEAMQEBAKEBUQDhAR',
  artists: 'EgWKAQIgAWoSEAUQBBAJEAMQEBAKEBUQDhAR',
  albums: 'EgWKAQIYAWoSEAUQBBAJEAMQEBAKEBUQDhAR',
};

function upscaleYtMusicThumb(url: string | undefined, isArtist = false): string {
  if (!url || typeof url !== 'string') return '';
  if (url.includes('googleusercontent.com')) {
    return url.replace(/=w\d+-h\d+[^&]*/i, isArtist ? '=w544-h544-p-l90-rj' : '=w544-h544-l90-rj');
  }
  return url;
}

function runsToText(obj: unknown): string {
  const rec = obj as { runs?: Array<{ text?: string }>; simpleText?: string } | undefined;
  if (!rec) return '';
  if (Array.isArray(rec.runs)) return rec.runs.map((r) => r.text || '').join('').trim();
  if (typeof rec.simpleText === 'string') return rec.simpleText.trim();
  return '';
}

function getLastThumbUrl(thumbObj: unknown, isArtist = false): string {
  const rec = thumbObj as {
    musicThumbnailRenderer?: { thumbnail?: { thumbnails?: Array<{ url?: string }> } };
    thumbnail?: { thumbnails?: Array<{ url?: string }> };
    thumbnails?: Array<{ url?: string }>;
  } | undefined;
  const list =
    rec?.musicThumbnailRenderer?.thumbnail?.thumbnails ||
    rec?.thumbnail?.thumbnails ||
    rec?.thumbnails ||
    [];
  const raw = list.length > 0 ? list[list.length - 1]?.url || '' : '';
  return upscaleYtMusicThumb(raw, isArtist);
}

function getBrowsePageType(navEndpoint: unknown): string {
  const nav = navEndpoint as {
    browseEndpoint?: {
      browseEndpointContextSupportedConfigs?: {
        browseEndpointContextMusicConfig?: { pageType?: string };
      };
    };
  } | undefined;
  return (
    nav?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig
      ?.pageType || ''
  );
}

function getBrowseId(navEndpoint: unknown): string {
  const nav = navEndpoint as { browseEndpoint?: { browseId?: string } } | undefined;
  return typeof nav?.browseEndpoint?.browseId === 'string' ? nav.browseEndpoint.browseId : '';
}

function getResponsiveVideoId(m: Record<string, unknown>): string {
  const pid = (m.playlistItemData as { videoId?: string } | undefined)?.videoId;
  if (pid && YT_ID_REGEX.test(pid)) return pid;

  const overlay = m.overlay as {
    musicItemThumbnailOverlayRenderer?: {
      content?: {
        musicPlayButtonRenderer?: {
          playNavigationEndpoint?: { watchEndpoint?: { videoId?: string } };
        };
      };
    };
  } | undefined;
  const ovid =
    overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
      ?.playNavigationEndpoint?.watchEndpoint?.videoId;
  if (ovid && YT_ID_REGEX.test(ovid)) return ovid;

  const flex0 = (m.flexColumns as Array<Record<string, unknown>> | undefined)?.[0];
  const runs = (
    flex0?.musicResponsiveListItemFlexColumnRenderer as {
      text?: { runs?: Array<{ navigationEndpoint?: { watchEndpoint?: { videoId?: string } } }> };
    }
  )?.text?.runs;
  const fvid = runs?.[0]?.navigationEndpoint?.watchEndpoint?.videoId;
  if (fvid && YT_ID_REGEX.test(fvid)) return fvid;

  return '';
}

function isDurationToken(s: string): boolean {
  return /^\d{1,2}:\d{2}(?::\d{2})?$/.test(s.trim());
}

function isViewsOrPlaysToken(s: string): boolean {
  return /\b(?:plays|views|listeners|monthly|subscribers)\b/i.test(s);
}

function parseMusicResponsiveSong(
  m: Record<string, unknown>,
  fallbackArtist = 'YouTube Music',
  fallbackAlbum = ''
): YouTubeResultItem | null {
  const videoId = getResponsiveVideoId(m);
  if (!videoId) return null;

  const flexCols = Array.isArray(m.flexColumns) ? (m.flexColumns as Array<Record<string, unknown>>) : [];
  const colTexts = flexCols.map((fc) =>
    runsToText((fc.musicResponsiveListItemFlexColumnRenderer as { text?: unknown } | undefined)?.text)
  );
  const fixedCols = Array.isArray(m.fixedColumns)
    ? (m.fixedColumns as Array<Record<string, unknown>>).map((fc) =>
        runsToText((fc.musicResponsiveListItemFixedColumnRenderer as { text?: unknown } | undefined)?.text)
      )
    : [];

  const title = (colTexts[0] || 'Untitled Track').slice(0, 120);
  const metaJoined = colTexts.slice(1).join(' • ');
  const parts = metaJoined
    .split(/\s*[•·]\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  // Skip podcast episodes
  if (parts.some((p) => /^episode$/i.test(p) || /^podcast$/i.test(p))) return null;

  const isVideo = parts.some((p) => /^video$/i.test(p));
  let durationSec = 210;
  let viewsLabel = 'YouTube Music';
  const descriptive: string[] = [];

  for (const token of [...parts, ...fixedCols]) {
    if (/^(song|video|single|album|ep)$/i.test(token)) continue;
    if (isDurationToken(token)) {
      durationSec = parseDurationToSeconds(token);
    } else if (isViewsOrPlaysToken(token)) {
      viewsLabel = token;
    } else {
      descriptive.push(token);
    }
  }

  const artist = (descriptive[0] || fallbackArtist).replace(/\s*-\s*Topic$/i, '').slice(0, 90);
  const album = (descriptive[1] || fallbackAlbum || (isVideo ? 'Music Video' : 'YouTube Music')).slice(0, 90);

  const badges = Array.isArray(m.badges) ? m.badges : [];
  const explicit =
    badges.some((b) => JSON.stringify(b).includes('MUSIC_EXPLICIT_BADGE')) ||
    /\bexplicit\b/i.test(title);

  const thumb =
    getLastThumbUrl(m.thumbnail, false) || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  return {
    videoId,
    title,
    artist,
    album,
    durationSec: durationSec >= 20 ? durationSec : 210,
    thumbnail: thumb,
    viewsLabel: viewsLabel.slice(0, 40),
    explicit,
    isVideo,
  };
}

async function fetchYtMusicInnertube(
  endpoint: 'search' | 'browse' | 'next',
  bodyPayload: Record<string, unknown>,
  glOverride?: string
): Promise<Record<string, unknown>> {
  const ctx = glOverride
    ? {
        ...YT_MUSIC_CONTEXT,
        client: {
          ...YT_MUSIC_CONTEXT.client,
          gl: glOverride,
        },
      }
    : YT_MUSIC_CONTEXT;
  const resp = await fetch(`https://music.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, {
    method: 'POST',
    headers: YT_MUSIC_HEADERS,
    body: JSON.stringify({
      context: ctx,
      ...bodyPayload,
    }),
    signal: AbortSignal.timeout(9500),
  });
  if (!resp.ok) {
    throw new Error(`YouTube Music ${endpoint} returned ${resp.status}`);
  }
  return (await resp.json()) as Record<string, unknown>;
}

function extractSectionsFromSearch(data: Record<string, unknown>): Array<Record<string, unknown>> {
  const tabs = (
    data.contents as {
      tabbedSearchResultsRenderer?: {
        tabs?: Array<{
          tabRenderer?: {
            content?: { sectionListRenderer?: { contents?: Array<Record<string, unknown>> } };
          };
        }>;
      };
    }
  )?.tabbedSearchResultsRenderer?.tabs;
  return tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
}

async function searchYouTubeMusicStructured(queryText: string, filter = 'all') {
  const safeQuery = queryText.trim().slice(0, 120);
  const songs: YouTubeResultItem[] = [];
  const videos: YouTubeResultItem[] = [];
  const artists: YtMusicArtistItem[] = [];
  const albums: YtMusicAlbumItem[] = [];
  let topResult: YtMusicTopResult | null = null;

  const seenSongs = new Set<string>();
  const seenVideos = new Set<string>();
  const seenArtists = new Set<string>();
  const seenAlbums = new Set<string>();

  const pushSong = (s: YouTubeResultItem | null) => {
    if (!s) return;
    if (s.isVideo) {
      if (!seenVideos.has(s.videoId)) {
        seenVideos.add(s.videoId);
        videos.push(s);
      }
      return;
    }
    if (!seenSongs.has(s.videoId)) {
      seenSongs.add(s.videoId);
      songs.push(s);
    }
  };

  const pushArtist = (a: YtMusicArtistItem) => {
    if (!a.browseId || !a.name || seenArtists.has(a.browseId)) return;
    seenArtists.add(a.browseId);
    artists.push(a);
  };

  const pushAlbum = (al: YtMusicAlbumItem) => {
    if (!al.browseId || !al.title || seenAlbums.has(al.browseId)) return;
    seenAlbums.add(al.browseId);
    albums.push(al);
  };

  const processResponsiveItem = (m: Record<string, unknown>, forceMode?: string) => {
    const pageType = getBrowsePageType(m.navigationEndpoint);
    const browseId = getBrowseId(m.navigationEndpoint);
    const flexCols = Array.isArray(m.flexColumns)
      ? (m.flexColumns as Array<Record<string, unknown>>).map((fc) =>
          runsToText((fc.musicResponsiveListItemFlexColumnRenderer as { text?: unknown } | undefined)?.text)
        )
      : [];

    if (forceMode === 'artists' || pageType === 'MUSIC_PAGE_TYPE_ARTIST') {
      const name = flexCols[0] || '';
      const subParts = (flexCols[1] || '')
        .split(/\s*[•·]\s*/)
        .map((p) => p.trim())
        .filter((p) => p && !/^artist$/i.test(p));
      pushArtist({
        browseId: browseId || `artist-${name.toLowerCase().replace(/\s+/g, '-')}`,
        name: name.slice(0, 80),
        subscribers: (subParts[0] || 'Artist').slice(0, 50),
        thumbnail: getLastThumbUrl(m.thumbnail, true),
      });
      return;
    }

    if (forceMode === 'albums' || pageType === 'MUSIC_PAGE_TYPE_ALBUM') {
      const title = flexCols[0] || '';
      const parts = (flexCols[1] || '')
        .split(/\s*[•·]\s*/)
        .map((p) => p.trim())
        .filter(Boolean);
      const kind = /^(album|single|ep)$/i.test(parts[0] || '') ? parts[0] : 'Album';
      const rest = /^(album|single|ep)$/i.test(parts[0] || '') ? parts.slice(1) : parts;
      const year = rest.find((p) => /^\d{4}$/.test(p)) || '';
      const artist = rest.find((p) => !/^\d{4}$/.test(p)) || 'Artist';
      pushAlbum({
        browseId,
        title: title.slice(0, 100),
        artist: artist.slice(0, 80),
        year,
        kind,
        thumbnail: getLastThumbUrl(m.thumbnail, false),
      });
      return;
    }

    if (pageType === 'MUSIC_PAGE_TYPE_PLAYLIST' || pageType === 'MUSIC_PAGE_TYPE_USER_CHANNEL') {
      return;
    }

    const parsed = parseMusicResponsiveSong(m);
    if (parsed) {
      if (forceMode === 'videos') {
        parsed.isVideo = true;
      } else if (forceMode === 'songs') {
        parsed.isVideo = false;
      }
      pushSong(parsed);
    }
  };

  // Specific BitChord filter tab (Songs / Videos / Artists / Albums)
  if (filter !== 'all' && YT_MUSIC_FILTER_PARAMS[filter]) {
    const filteredData = await fetchYtMusicInnertube('search', {
      query: safeQuery,
      params: YT_MUSIC_FILTER_PARAMS[filter],
    });
    const secs = extractSectionsFromSearch(filteredData);
    for (const sec of secs) {
      const shelf = sec.musicShelfRenderer as { contents?: Array<Record<string, unknown>> } | undefined;
      if (shelf?.contents) {
        for (const item of shelf.contents) {
          const m = item.musicResponsiveListItemRenderer as Record<string, unknown> | undefined;
          if (m) processResponsiveItem(m, filter);
        }
      }
      const isr = sec.itemSectionRenderer as { contents?: Array<Record<string, unknown>> } | undefined;
      if (isr?.contents) {
        for (const item of isr.contents) {
          const m = item.musicResponsiveListItemRenderer as Record<string, unknown> | undefined;
          if (m) processResponsiveItem(m, filter);
        }
      }
    }
    return {
      topResult,
      songs,
      videos,
      artists,
      albums,
      results: filter === 'videos' ? videos : songs,
    };
  }

  // Default "Top Results" ('all'): Run official unfiltered YouTube Music search + Official Songs search in parallel
  // so Top Result (Artist / Song / Album) + Top Songs + Official Artists + Albums + Videos are ALWAYS accurate & complete!
  const [mainData, songsData] = await Promise.all([
    fetchYtMusicInnertube('search', { query: safeQuery }),
    fetchYtMusicInnertube('search', {
      query: safeQuery,
      params: YT_MUSIC_FILTER_PARAMS.songs,
    }).catch(() => null),
  ]);

  const mainSecs = extractSectionsFromSearch(mainData);
  for (const sec of mainSecs) {
    // 1. Official YouTube Music Top Result Card (musicCardShelfRenderer)
    if (sec.musicCardShelfRenderer && !topResult) {
      const card = sec.musicCardShelfRenderer as Record<string, unknown>;
      const titleRuns = (card.title as { runs?: Array<{ text?: string; navigationEndpoint?: unknown }> })
        ?.runs;
      const cardTitle = runsToText(card.title);
      const cardSubtitle = runsToText(card.subtitle);
      const titleNav = titleRuns?.[0]?.navigationEndpoint || card.onTap;
      const pageType = getBrowsePageType(titleNav);
      const browseId = getBrowseId(titleNav);
      const watchVid = (
        titleNav as { watchEndpoint?: { videoId?: string } } | undefined
      )?.watchEndpoint?.videoId;

      const subParts = cardSubtitle
        .split(/\s*[•·]\s*/)
        .map((p) => p.trim())
        .filter(Boolean);

      let type: YtMusicTopResult['type'] = 'song';
      if (pageType === 'MUSIC_PAGE_TYPE_ARTIST' || /^artist$/i.test(subParts[0] || '')) {
        type = 'artist';
      } else if (pageType === 'MUSIC_PAGE_TYPE_ALBUM' || /^(album|single|ep)$/i.test(subParts[0] || '')) {
        type = 'album';
      } else if (pageType === 'MUSIC_PAGE_TYPE_PLAYLIST' || /^playlist$/i.test(subParts[0] || '')) {
        type = 'playlist';
      } else if (/^video$/i.test(subParts[0] || '')) {
        type = 'video';
      }

      const cardThumb = getLastThumbUrl(card.thumbnail, type === 'artist');

      // Extract nested top songs inside the Artist / Top Result card!
      const nestedTopSongs: YouTubeResultItem[] = [];
      const cardContents = Array.isArray(card.contents)
        ? (card.contents as Array<Record<string, unknown>>)
        : [];
      for (const cItem of cardContents) {
        const m = cItem.musicResponsiveListItemRenderer as Record<string, unknown> | undefined;
        if (!m) continue;
        const parsed = parseMusicResponsiveSong(m, type === 'artist' ? cardTitle : 'YouTube Music');
        if (parsed) {
          parsed.isVideo = false;
          nestedTopSongs.push(parsed);
          pushSong(parsed);
        }
      }

      if (type === 'artist') {
        const audience = subParts.slice(1).join(' · ') || 'Artist';
        pushArtist({
          browseId: browseId || `artist-${cardTitle.toLowerCase().replace(/\s+/g, '-')}`,
          name: cardTitle.slice(0, 80),
          subscribers: audience.slice(0, 50),
          thumbnail: cardThumb,
        });
      } else if (type === 'album' && browseId) {
        pushAlbum({
          browseId,
          title: cardTitle.slice(0, 100),
          artist: subParts[1] || 'Artist',
          year: subParts.find((p) => /^\d{4}$/.test(p)) || '',
          kind: subParts[0] || 'Album',
          thumbnail: cardThumb,
        });
      } else if ((type === 'song' || type === 'video') && watchVid && YT_ID_REGEX.test(watchVid)) {
        const durToken = subParts.find(isDurationToken);
        const descriptive = subParts.filter(
          (p) => !/^(song|video)$/i.test(p) && !isDurationToken(p) && !isViewsOrPlaysToken(p)
        );
        const cardSong: YouTubeResultItem = {
          videoId: watchVid,
          title: cardTitle.slice(0, 120),
          artist: (descriptive[0] || 'YouTube Music').slice(0, 90),
          album: (descriptive[1] || 'YouTube Music').slice(0, 90),
          durationSec: durToken ? parseDurationToSeconds(durToken) : 210,
          thumbnail: cardThumb || `https://i.ytimg.com/vi/${watchVid}/hqdefault.jpg`,
          viewsLabel: subParts.find(isViewsOrPlaysToken) || 'YouTube Music',
          explicit: false,
          isVideo: type === 'video',
        };
        pushSong(cardSong);
      }

      topResult = {
        type,
        title: cardTitle,
        subtitle: cardSubtitle,
        thumbnail: cardThumb,
        browseId: browseId || undefined,
        videoId: watchVid && YT_ID_REGEX.test(watchVid) ? watchVid : undefined,
        artist: type === 'artist' ? cardTitle : subParts[1] || undefined,
        topSongs: nestedTopSongs.length > 0 ? nestedTopSongs : undefined,
      };
      continue;
    }

    // 2. Unfiltered search result rows (itemSectionRenderer or musicShelfRenderer)
    const shelf = sec.musicShelfRenderer as { contents?: Array<Record<string, unknown>> } | undefined;
    if (shelf?.contents) {
      for (const item of shelf.contents) {
        const m = item.musicResponsiveListItemRenderer as Record<string, unknown> | undefined;
        if (m) processResponsiveItem(m);
      }
    }
    const isr = sec.itemSectionRenderer as { contents?: Array<Record<string, unknown>> } | undefined;
    if (isr?.contents) {
      for (const item of isr.contents) {
        const m = item.musicResponsiveListItemRenderer as Record<string, unknown> | undefined;
        if (m) processResponsiveItem(m);
      }
    }
  }

  // Merge official Songs filter results so the Songs section always has crisp, verified official audio tracks
  if (songsData) {
    const songSecs = extractSectionsFromSearch(songsData);
    for (const sec of songSecs) {
      const shelf = sec.musicShelfRenderer as { contents?: Array<Record<string, unknown>> } | undefined;
      if (shelf?.contents) {
        for (const item of shelf.contents) {
          const m = item.musicResponsiveListItemRenderer as Record<string, unknown> | undefined;
          if (m) processResponsiveItem(m, 'songs');
        }
      }
    }
  }

  // Spotify/BitChord rule: if the user searched an exact/near-exact Artist name and YouTube didn't emit a card,
  // elevate the matched official Artist to Top Result right in front!
  const qNorm = safeQuery.toLowerCase();
  if (!topResult && artists.length > 0) {
    const exactArtist = artists.find(
      (a) => a.name.toLowerCase() === qNorm || a.name.toLowerCase().includes(qNorm)
    );
    if (exactArtist) {
      topResult = {
        type: 'artist',
        title: exactArtist.name,
        subtitle: `Artist • ${exactArtist.subscribers}`,
        thumbnail: exactArtist.thumbnail,
        browseId: exactArtist.browseId,
        artist: exactArtist.name,
        topSongs: songs.slice(0, 4),
      };
    }
  }

  return {
    topResult,
    songs: songs.slice(0, 20),
    videos: videos.slice(0, 12),
    artists: artists.slice(0, 10),
    albums: albums.slice(0, 10),
    results: songs.slice(0, 20),
  };
}

// --- Legacy fallback helper kept for playlist importer ---
async function searchYouTubeInnertube(queryText: string, maxResults = 16): Promise<YouTubeResultItem[]> {
  const data = await searchYouTubeMusicStructured(queryText, 'songs');
  return data.songs.slice(0, maxResults);
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', app: 'APU Music' });
});

// --- YouTube Music Live Autocomplete Suggestions (BitChord Search) ---
app.get('/api/youtube/suggest', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    if (q.length < 1) {
      res.json({ suggestions: [] });
      return;
    }
    const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(q)}`;
    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(4000),
    });
    if (!resp.ok) {
      res.json({ suggestions: [] });
      return;
    }
    const raw = (await resp.json()) as unknown;
    const list =
      Array.isArray(raw) && Array.isArray(raw[1])
        ? (raw[1] as unknown[])
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .slice(0, 8)
        : [];
    res.json({ suggestions: list });
  } catch {
    res.json({ suggestions: [] });
  }
});

// --- Real YouTube Music Structured Search (BitChord / Spotify style: Top Result, Songs, Artists, Albums, Videos) ---
app.get('/api/youtube/search', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const filter = typeof req.query.filter === 'string' ? req.query.filter.trim().toLowerCase() : 'all';
    if (!q) {
      res.status(400).json({ error: 'Search query is required.' });
      return;
    }
    const structured = await searchYouTubeMusicStructured(q, filter);
    res.json({ ...structured, filter });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'YouTube Music search failed.';
    console.error('YouTube Music search error:', message);
    res.status(502).json({ error: message });
  }
});

// --- Real YouTube Music Home Feed + Mood Filter Chips (BitChord Home Screen) ---
app.get('/api/youtube/home', async (req, res) => {
  try {
    const params = typeof req.query.params === 'string' ? req.query.params.trim().slice(0, 180) : '';
    const payload: Record<string, unknown> = { browseId: 'FEmusic_home' };
    if (params) payload.params = params;

    const data = await fetchYtMusicInnertube('browse', payload);
    const slr = (
      data.contents as {
        singleColumnBrowseResultsRenderer?: {
          tabs?: Array<{
            tabRenderer?: {
              content?: {
                sectionListRenderer?: {
                  header?: {
                    chipCloudRenderer?: {
                      chips?: Array<{
                        chipCloudChipRenderer?: {
                          text?: unknown;
                          isSelected?: boolean;
                          navigationEndpoint?: { browseEndpoint?: { params?: string } };
                        };
                      }>;
                    };
                  };
                  contents?: Array<Record<string, unknown>>;
                };
              };
            };
          }>;
        };
      }
    )?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer;

    const chips = (slr?.header?.chipCloudRenderer?.chips || [])
      .map((c) => {
        const cr = c.chipCloudChipRenderer;
        return {
          label: runsToText(cr?.text),
          params: cr?.navigationEndpoint?.browseEndpoint?.params || '',
          selected: Boolean(cr?.isSelected),
        };
      })
      .filter((c) => c.label && c.params);

    const shelves: YtMusicHomeShelf[] = [];
    const quickPicks: YouTubeResultItem[] = [];
    const seenQuick = new Set<string>();

    for (const sec of slr?.contents || []) {
      const car = sec.musicCarouselShelfRenderer as {
        header?: { musicCarouselShelfBasicHeaderRenderer?: { title?: unknown } };
        contents?: Array<Record<string, unknown>>;
      } | undefined;
      if (!car || !Array.isArray(car.contents) || car.contents.length === 0) continue;

      const title = runsToText(car.header?.musicCarouselShelfBasicHeaderRenderer?.title) || 'Recommended';
      const first = car.contents[0];

      if (first?.musicResponsiveListItemRenderer) {
        const shelfSongs: YouTubeResultItem[] = [];
        for (const item of car.contents) {
          const m = item.musicResponsiveListItemRenderer as Record<string, unknown> | undefined;
          if (!m) continue;
          const parsed = parseMusicResponsiveSong(m);
          if (parsed && !parsed.isVideo) {
            shelfSongs.push(parsed);
            if (!seenQuick.has(parsed.videoId) && quickPicks.length < 27) {
              seenQuick.add(parsed.videoId);
              quickPicks.push(parsed);
            }
          }
        }
        if (shelfSongs.length > 0) {
          shelves.push({ title, kind: 'songs', songs: shelfSongs.slice(0, 20) });
        }
      } else if (first?.musicTwoRowItemRenderer) {
        const cards: YtMusicHomeCard[] = [];
        for (const item of car.contents) {
          const m = item.musicTwoRowItemRenderer as Record<string, unknown> | undefined;
          if (!m) continue;
          const cTitle = runsToText(m.title);
          const cSub = runsToText(m.subtitle);
          if (!cTitle) continue;
          const nav = m.navigationEndpoint as {
            watchEndpoint?: { videoId?: string; playlistId?: string };
            browseEndpoint?: { browseId?: string };
          } | undefined;
          const overlayPlay = (
            m.thumbnailOverlay as {
              musicItemThumbnailOverlayRenderer?: {
                content?: {
                  musicPlayButtonRenderer?: {
                    playNavigationEndpoint?: {
                      watchEndpoint?: { videoId?: string; playlistId?: string };
                      watchPlaylistEndpoint?: { playlistId?: string };
                    };
                  };
                };
              };
            }
          )?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint;

          const videoId =
            nav?.watchEndpoint?.videoId || overlayPlay?.watchEndpoint?.videoId || undefined;
          const browseId = nav?.browseEndpoint?.browseId || undefined;
          const playlistId =
            nav?.watchEndpoint?.playlistId ||
            overlayPlay?.watchEndpoint?.playlistId ||
            overlayPlay?.watchPlaylistEndpoint?.playlistId ||
            undefined;
          const pageType = getBrowsePageType(nav);

          let kind: YtMusicHomeCard['kind'] = 'playlist';
          if (pageType === 'MUSIC_PAGE_TYPE_ARTIST') kind = 'artist';
          else if (pageType === 'MUSIC_PAGE_TYPE_ALBUM') kind = 'album';
          else if (videoId && !browseId) kind = 'song';

          const thumb = getLastThumbUrl(m.thumbnailRenderer, kind === 'artist');
          if (!thumb) continue;

          cards.push({
            id: videoId || browseId || playlistId || `${title}-${cards.length}`,
            title: cTitle.slice(0, 90),
            subtitle: cSub.slice(0, 100),
            thumbnail: thumb,
            videoId: videoId && YT_ID_REGEX.test(videoId) ? videoId : undefined,
            browseId,
            playlistId,
            kind,
          });
        }
        if (cards.length > 0) {
          shelves.push({ title, kind: 'cards', cards: cards.slice(0, 12) });
        }
      }
    }

    // Ensure enough official-audio Quick Picks to populate the 3x3 swipeable Speed Dial & Song mixes
    if (quickPicks.length < 18) {
      const trending = await searchYouTubeMusicStructured(
        params ? 'chill hits official audio' : 'top hits official audio',
        'songs'
      ).catch(() => null);
      if (trending?.songs) {
        for (const s of trending.songs) {
          if (!seenQuick.has(s.videoId) && quickPicks.length < 27) {
            seenQuick.add(s.videoId);
            quickPicks.push(s);
          }
        }
      }
    }

    res.json({ chips, quickPicks, shelves });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to load YouTube Music home feed.';
    console.error('YouTube Music home error:', message);
    res.status(502).json({ error: message });
  }
});

// --- Official YouTube Music Artist / Album / Playlist Browse (Click Artist or Album to view tracks!) ---
app.get('/api/youtube/browse/:browseId', async (req, res) => {
  try {
    const browseId = String(req.params.browseId || '').trim();
    if (!/^[a-zA-Z0-9_-]{8,80}$/.test(browseId)) {
      res.status(400).json({ error: 'Invalid YouTube Music browse ID.' });
      return;
    }

    const data = await fetchYtMusicInnertube('browse', { browseId });
    const headerObj = data.header as Record<string, Record<string, unknown>> | undefined;
    const hdr =
      headerObj?.musicImmersiveHeaderRenderer ||
      headerObj?.musicVisualHeaderRenderer ||
      headerObj?.musicDetailHeaderRenderer ||
      headerObj?.musicResponsiveHeaderRenderer;

    const kind: 'artist' | 'album' | 'playlist' = browseId.startsWith('UC')
      ? 'artist'
      : browseId.startsWith('MPRE')
      ? 'album'
      : 'playlist';

    let title = runsToText(hdr?.title) || 'YouTube Music';
    let subtitle = runsToText(hdr?.subtitle) || runsToText(hdr?.description) || '';
    let thumbnail = getLastThumbUrl(hdr?.thumbnail, kind === 'artist');

    // Two-column browse layout (used by newer albums & playlists on WEB_REMIX)
    const twoCol = (
      data.contents as {
        twoColumnBrowseResultsRenderer?: {
          tabs?: Array<{
            tabRenderer?: {
              content?: { sectionListRenderer?: { contents?: Array<Record<string, unknown>> } };
            };
          }>;
          secondaryContents?: {
            sectionListRenderer?: { contents?: Array<Record<string, unknown>> };
          };
        };
        singleColumnBrowseResultsRenderer?: {
          tabs?: Array<{
            tabRenderer?: {
              content?: { sectionListRenderer?: { contents?: Array<Record<string, unknown>> } };
            };
          }>;
        };
      }
    );

    const primaryTabs = twoCol?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
    for (const sec of primaryTabs) {
      const rh = sec.musicResponsiveHeaderRenderer as Record<string, unknown> | undefined;
      if (rh) {
        if (!title || title === 'YouTube Music') title = runsToText(rh.title) || title;
        if (!subtitle) subtitle = runsToText(rh.subtitle) || runsToText(rh.straplineTextOne) || '';
        if (!thumbnail) thumbnail = getLastThumbUrl(rh.thumbnail, kind === 'artist');
      }
    }

    const sections: Array<Record<string, unknown>> = [
      ...(twoCol?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || []),
      ...(twoCol?.twoColumnBrowseResultsRenderer?.secondaryContents?.sectionListRenderer?.contents || []),
    ];

    const tracks: YouTubeResultItem[] = [];
    const albums: YtMusicAlbumItem[] = [];
    const seenTrackIds = new Set<string>();
    const seenAlbumIds = new Set<string>();

    const fallbackArtist = kind === 'artist' ? title : subtitle.split(/[•·]/)[1]?.trim() || title;
    const fallbackAlbum = kind === 'album' ? title : '';

    for (const sec of sections) {
      const shelf = (sec.musicShelfRenderer || sec.musicPlaylistShelfRenderer) as
        | { contents?: Array<Record<string, unknown>> }
        | undefined;
      if (shelf?.contents) {
        for (const item of shelf.contents) {
          const m = item.musicResponsiveListItemRenderer as Record<string, unknown> | undefined;
          if (!m) continue;
          const parsed = parseMusicResponsiveSong(m, fallbackArtist, fallbackAlbum);
          if (parsed && !seenTrackIds.has(parsed.videoId)) {
            if (!parsed.thumbnail || parsed.thumbnail.includes('hqdefault')) {
              if (thumbnail && kind === 'album') parsed.thumbnail = thumbnail;
            }
            seenTrackIds.add(parsed.videoId);
            tracks.push(parsed);
          }
        }
      }

      const car = sec.musicCarouselShelfRenderer as {
        header?: { musicCarouselShelfBasicHeaderRenderer?: { title?: unknown } };
        contents?: Array<Record<string, unknown>>;
      } | undefined;
      if (car?.contents) {
        const carTitle = runsToText(car.header?.musicCarouselShelfBasicHeaderRenderer?.title).toLowerCase();
        if (carTitle.includes('album') || carTitle.includes('single')) {
          for (const item of car.contents) {
            const m = item.musicTwoRowItemRenderer as Record<string, unknown> | undefined;
            if (!m) continue;
            const aBid = getBrowseId(m.navigationEndpoint);
            const aTitle = runsToText(m.title);
            const aSub = runsToText(m.subtitle);
            if (!aBid || !aTitle || seenAlbumIds.has(aBid)) continue;
            seenAlbumIds.add(aBid);
            const parts = aSub.split(/\s*[•·]\s*/).filter(Boolean);
            albums.push({
              browseId: aBid,
              title: aTitle.slice(0, 100),
              artist: fallbackArtist.slice(0, 80),
              year: parts.find((p) => /^\d{4}$/.test(p)) || '',
              kind: parts.find((p) => /^(album|single|ep)$/i.test(p)) || 'Album',
              thumbnail: getLastThumbUrl(m.thumbnailRenderer, false),
            });
          }
        }
      }
    }

    // If artist browse only returned top 5 songs, top up with official artist Songs search so full discography plays!
    if (kind === 'artist' && tracks.length < 12 && title && title !== 'YouTube Music') {
      const more = await searchYouTubeMusicStructured(title, 'songs').catch(() => null);
      if (more?.songs) {
        for (const s of more.songs) {
          if (!seenTrackIds.has(s.videoId) && tracks.length < 20) {
            seenTrackIds.add(s.videoId);
            tracks.push(s);
          }
        }
      }
    }

    res.json({
      browseId,
      kind,
      title,
      subtitle,
      thumbnail,
      tracks: tracks.slice(0, 40),
      albums: albums.slice(0, 12),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to load YouTube Music collection.';
    console.error('YouTube Music browse error:', message);
    res.status(502).json({ error: message });
  }
});

// --- BitChord Explore Screen: Real YouTube Music Moods, Moments & Genres (FEmusic_moods_and_genres) ---
app.get('/api/youtube/explore', async (_req, res) => {
  try {
    const data = await fetchYtMusicInnertube('browse', { browseId: 'FEmusic_moods_and_genres' });
    const tabs = (
      (data.contents as Record<string, unknown> | undefined)?.singleColumnBrowseResultsRenderer as
        | { tabs?: Array<Record<string, unknown>> }
        | undefined
    )?.tabs;
    const sections =
      (
        (
          (tabs?.[0]?.tabRenderer as Record<string, unknown> | undefined)?.content as
            | Record<string, unknown>
            | undefined
        )?.sectionListRenderer as { contents?: Array<Record<string, unknown>> } | undefined
      )?.contents || [];

    const groups: Array<{
      title: string;
      items: Array<{ title: string; params: string; colorHex: string }>;
    }> = [];

    for (const sec of sections) {
      const grid = sec.gridRenderer as {
        header?: { gridHeaderRenderer?: { title?: unknown } };
        items?: Array<Record<string, unknown>>;
      } | undefined;
      if (!grid?.items) continue;
      const groupTitle = runsToText(grid.header?.gridHeaderRenderer?.title) || 'Explore';
      const items: Array<{ title: string; params: string; colorHex: string }> = [];
      for (const it of grid.items) {
        const btn = it.musicNavigationButtonRenderer as {
          buttonText?: unknown;
          solid?: { leftStripeColor?: number };
          clickCommand?: { browseEndpoint?: { params?: string } };
        } | undefined;
        if (!btn) continue;
        const label = runsToText(btn.buttonText);
        const params = btn.clickCommand?.browseEndpoint?.params || '';
        const stripe = btn.solid?.leftStripeColor;
        const colorHex =
          typeof stripe === 'number'
            ? `#${(stripe & 0xffffff).toString(16).padStart(6, '0')}`
            : '#fa2d48';
        if (label) {
          items.push({ title: label, params, colorHex });
        }
      }
      if (items.length > 0) {
        groups.push({ title: groupTitle, items });
      }
    }

    res.json({ groups });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to load Explore categories.';
    console.error('YouTube Music explore error:', message);
    res.status(502).json({ error: message });
  }
});

// --- BitChord Explore Category Drilldown (Playlists & Songs for a Mood or Genre) ---
app.get('/api/youtube/mood-category', async (req, res) => {
  try {
    const params = String(req.query.params || '').trim();
    const title = String(req.query.title || 'Mood').trim().slice(0, 80);

    const songs: YouTubeResultItem[] = [];
    const cards: YtMusicHomeCard[] = [];
    const seenIds = new Set<string>();

    if (params) {
      const data = await fetchYtMusicInnertube('browse', {
        browseId: 'FEmusic_moods_and_genres_category',
        params,
      }).catch(() => null);

      if (data) {
        const tabs = (
          (data.contents as Record<string, unknown> | undefined)?.singleColumnBrowseResultsRenderer as
            | { tabs?: Array<Record<string, unknown>> }
            | undefined
        )?.tabs;
        const sections =
          (
            (
              (tabs?.[0]?.tabRenderer as Record<string, unknown> | undefined)?.content as
                | Record<string, unknown>
                | undefined
            )?.sectionListRenderer as { contents?: Array<Record<string, unknown>> } | undefined
          )?.contents || [];

        for (const sec of sections) {
          const items =
            (sec.musicCarouselShelfRenderer as { contents?: Array<Record<string, unknown>> } | undefined)
              ?.contents ||
            (sec.gridRenderer as { items?: Array<Record<string, unknown>> } | undefined)?.items ||
            [];

          for (const it of items) {
            const two = it.musicTwoRowItemRenderer as Record<string, unknown> | undefined;
            if (two) {
              const cardTitle = runsToText(two.title);
              const cardSub = runsToText(two.subtitle);
              const browseId = getBrowseId(two.navigationEndpoint);
              const watchId =
                (two.navigationEndpoint as { watchEndpoint?: { videoId?: string } } | undefined)
                  ?.watchEndpoint?.videoId || '';
              const id = watchId || browseId;
              if (!id || !cardTitle || seenIds.has(id)) continue;
              seenIds.add(id);
              cards.push({
                id,
                title: cardTitle.slice(0, 100),
                subtitle: cardSub.slice(0, 100),
                thumbnail: getLastThumbUrl(two.thumbnailRenderer, false),
                videoId: watchId && YT_ID_REGEX.test(watchId) ? watchId : undefined,
                browseId: browseId || undefined,
                kind: watchId ? 'song' : browseId.startsWith('MPRE') ? 'album' : 'playlist',
              });
            }
          }
        }
      }
    }

    // Always include playable official songs matching the category so users can hit Play immediately
    const songRes = await searchYouTubeMusicStructured(`${title} music`, 'songs').catch(() => null);
    if (songRes?.songs) {
      for (const s of songRes.songs) {
        if (!seenIds.has(s.videoId)) {
          seenIds.add(s.videoId);
          songs.push(s);
        }
      }
    }

    res.json({ title, cards: cards.slice(0, 20), songs: songs.slice(0, 20) });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to load category.';
    res.status(502).json({ error: message });
  }
});

// --- Helper: Extract up to 50 tracks from a YouTube Music chart playlist browseId ---
async function fetchChartPlaylistTracks(
  browseId: string,
  limit = 50,
  gl = 'IN'
): Promise<YouTubeResultItem[]> {
  const data = await fetchYtMusicInnertube('browse', { browseId }, gl);
  const songs: YouTubeResultItem[] = [];
  const seen = new Set<string>();

  const twoCol = (data.contents as Record<string, unknown> | undefined)
    ?.twoColumnBrowseResultsRenderer as Record<string, unknown> | undefined;
  const secContents =
    (
      (twoCol?.secondaryContents as Record<string, unknown> | undefined)?.sectionListRenderer as
        | { contents?: Array<Record<string, unknown>> }
        | undefined
    )?.contents ||
    (
      (
        (
          (
            (data.contents as Record<string, unknown> | undefined)
              ?.singleColumnBrowseResultsRenderer as
              | { tabs?: Array<Record<string, unknown>> }
              | undefined
          )?.tabs?.[0]?.tabRenderer as Record<string, unknown> | undefined
        )?.content as Record<string, unknown> | undefined
      )?.sectionListRenderer as { contents?: Array<Record<string, unknown>> } | undefined
    )?.contents ||
    [];

  for (const sec of secContents) {
    const items =
      (sec.musicPlaylistShelfRenderer as { contents?: Array<Record<string, unknown>> } | undefined)
        ?.contents ||
      (sec.musicShelfRenderer as { contents?: Array<Record<string, unknown>> } | undefined)
        ?.contents ||
      [];
    for (const it of items) {
      const m = it.musicResponsiveListItemRenderer as Record<string, unknown> | undefined;
      if (!m) continue;
      const parsed = parseMusicResponsiveSong(m);
      if (parsed && !seen.has(parsed.videoId)) {
        seen.add(parsed.videoId);
        songs.push({ ...parsed, isVideo: false });
        if (songs.length >= limit) return songs;
      }
    }
  }
  return songs;
}

// --- Live YouTube Music Charts (India Top 50, Global Top 50, Shorts Top 50, Trending Artists India & Global) ---
const CHARTS_CACHE = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();

const CHART_COUNTRY_NAMES: Record<string, string> = {
  IN: 'India',
  US: 'United States',
  GB: 'United Kingdom',
  KR: 'South Korea',
  JP: 'Japan',
  BR: 'Brazil',
  DE: 'Germany',
  FR: 'France',
  AU: 'Australia',
  CA: 'Canada',
  ZZ: 'Worldwide',
};

function normalizeChartCountry(raw: unknown): string {
  const code = String(raw || 'IN').trim().toUpperCase();
  return CHART_COUNTRY_NAMES[code] ? code : 'IN';
}

app.get('/api/youtube/charts', async (req, res) => {
  try {
    const chartType = String(req.query.type || 'india-top50').trim().toLowerCase();
    const country = normalizeChartCountry(req.query.country);
    const countryName = CHART_COUNTRY_NAMES[country] || 'India';
    const gl = country === 'ZZ' ? 'US' : country;
    const cacheKey = `${chartType}::${country}`;
    const cached = CHARTS_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    const extractChartSections = (chartHome: Record<string, unknown>) =>
      (
        (
          (
            (chartHome.contents as Record<string, unknown> | undefined)
              ?.singleColumnBrowseResultsRenderer as
              | { tabs?: Array<Record<string, unknown>> }
              | undefined
          )?.tabs?.[0]?.tabRenderer as Record<string, unknown> | undefined
        )?.content as Record<string, unknown> | undefined
      )?.sectionListRenderer as { contents?: Array<Record<string, unknown>> } | undefined;

    const extractChartPlaylists = (chartHome: Record<string, unknown>) => {
      const sections = extractChartSections(chartHome);
      let topSongsBrowseId = '';
      let topVideosBrowseId = '';
      for (const sec of sections?.contents || []) {
        const car = sec.musicCarouselShelfRenderer as
          | {
              header?: { musicCarouselShelfBasicHeaderRenderer?: { title?: unknown } };
              contents?: Array<Record<string, unknown>>;
            }
          | undefined;
        const shelfHeader = runsToText(
          car?.header?.musicCarouselShelfBasicHeaderRenderer?.title
        ).toLowerCase();
        for (const item of car?.contents || []) {
          const two = item.musicTwoRowItemRenderer as Record<string, unknown> | undefined;
          if (!two) continue;
          const title = runsToText(two.title).toLowerCase();
          const bid = getBrowseId(two.navigationEndpoint);
          if (!bid) continue;
          if (title.includes('music video') || shelfHeader.includes('video')) {
            if (!topVideosBrowseId) topVideosBrowseId = bid;
          } else if (title.includes('top 100') || title.includes('daily top') || title.includes('top song')) {
            if (!topSongsBrowseId || title.includes('top 100')) topSongsBrowseId = bid;
          }
        }
      }
      return { topSongsBrowseId, topVideosBrowseId };
    };

    const extractChartArtists = (chartHome: Record<string, unknown>) => {
      const sections = extractChartSections(chartHome);
      const artists: Array<{
        rank: number;
        browseId: string;
        name: string;
        subscribers: string;
        thumbnail: string;
      }> = [];
      const seenArtists = new Set<string>();
      for (const sec of sections?.contents || []) {
        const car = sec.musicCarouselShelfRenderer as
          | {
              header?: { musicCarouselShelfBasicHeaderRenderer?: { title?: unknown } };
              contents?: Array<Record<string, unknown>>;
            }
          | undefined;
        if (!car?.contents) continue;
        const headerTitle = runsToText(
          car.header?.musicCarouselShelfBasicHeaderRenderer?.title
        ).toLowerCase();
        if (!headerTitle.includes('artist')) continue;
        for (const item of car.contents) {
          const m = item.musicResponsiveListItemRenderer as Record<string, unknown> | undefined;
          if (!m) continue;
          const flex = (m.flexColumns as Array<Record<string, unknown>> | undefined) || [];
          const name = runsToText(
            (flex[0]?.musicResponsiveListItemFlexColumnRenderer as Record<string, unknown> | undefined)
              ?.text
          );
          const subscribers = runsToText(
            (flex[1]?.musicResponsiveListItemFlexColumnRenderer as Record<string, unknown> | undefined)
              ?.text
          );
          const browseId = getBrowseId(m.navigationEndpoint);
          const thumb = getLastThumbUrl(m.thumbnail, true);
          if (!name || !browseId || seenArtists.has(browseId)) continue;
          seenArtists.add(browseId);
          artists.push({
            rank: artists.length + 1,
            browseId,
            name,
            subscribers: subscribers || 'Trending Artist',
            thumbnail: thumb,
          });
        }
      }
      return artists;
    };

    let payload: Record<string, unknown>;

    if (chartType === 'previews') {
      const [regChart, glChart, glSongs, shortsRes] = await Promise.all([
        fetchYtMusicInnertube(
          'browse',
          { browseId: 'FEmusic_charts', formData: { selectedValues: [country] } },
          gl
        ).catch(() => ({})),
        fetchYtMusicInnertube(
          'browse',
          { browseId: 'FEmusic_charts', formData: { selectedValues: ['ZZ'] } },
          'US'
        ).catch(() => ({})),
        fetchChartPlaylistTracks('VLPL4fGSI1pDJn5kI81J1fYWK5eZRl1zJ5kM', 4, 'US').catch(() => []),
        searchYouTubeMusicStructured(`viral YouTube Shorts trending songs ${countryName}`, 'songs').catch(
          () => null
        ),
      ]);

      const { topSongsBrowseId, topVideosBrowseId } = extractChartPlaylists(
        regChart as Record<string, unknown>
      );
      const fallbackRegPlaylist =
        country === 'IN'
          ? 'VLPL4fGSI1pDJn40WjZ6utkIuj2rNg-7iGsq'
          : 'VLPL4fGSI1pDJn5kI81J1fYWK5eZRl1zJ5kM';

      const [regSongs, regVideos] = await Promise.all([
        topSongsBrowseId
          ? fetchChartPlaylistTracks(topSongsBrowseId, 4, gl).catch(() => [])
          : fetchChartPlaylistTracks(fallbackRegPlaylist, 4, gl).catch(() => []),
        topVideosBrowseId
          ? fetchChartPlaylistTracks(topVideosBrowseId, 4, gl).catch(() => [])
          : Promise.resolve([]),
      ]);

      const regThumbs = regSongs.map((s) => s.thumbnail).filter(Boolean).slice(0, 4);
      const regVideoThumbs = regVideos.map((s) => s.thumbnail).filter(Boolean).slice(0, 4);
      const regArtistThumbs = extractChartArtists(regChart as Record<string, unknown>)
        .map((a) => a.thumbnail)
        .filter(Boolean)
        .slice(0, 4);
      const glArtistThumbs = extractChartArtists(glChart as Record<string, unknown>)
        .map((a) => a.thumbnail)
        .filter(Boolean)
        .slice(0, 4);

      payload = {
        country,
        countryName,
        previews: {
          'regional-top50': regThumbs,
          'india-top50': regThumbs,
          'regional-videos': regVideoThumbs.length > 0 ? regVideoThumbs : regThumbs,
          'global-top50': glSongs.map((s) => s.thumbnail).filter(Boolean).slice(0, 4),
          'shorts-top50': (shortsRes?.songs || [])
            .map((s) => s.thumbnail)
            .filter(Boolean)
            .slice(0, 4),
          'artists-regional': regArtistThumbs,
          'artists-india': regArtistThumbs,
          'artists-global': glArtistThumbs,
        },
      };
      CHARTS_CACHE.set(cacheKey, { expiresAt: Date.now() + 15 * 60 * 1000, payload });
      res.json(payload);
      return;
    }

    if (
      chartType === 'regional-top50' ||
      chartType === 'india-top50' ||
      chartType === 'global-top50' ||
      chartType === 'regional-videos'
    ) {
      const isGlobal = chartType === 'global-top50';
      const isVideos = chartType === 'regional-videos';
      const effectiveCountry = isGlobal ? 'ZZ' : country;
      const effectiveName = isGlobal ? 'Worldwide' : countryName;
      const effectiveGl = effectiveCountry === 'ZZ' ? 'US' : effectiveCountry;
      const fallbackPlaylist =
        effectiveCountry === 'IN'
          ? 'VLPL4fGSI1pDJn40WjZ6utkIuj2rNg-7iGsq'
          : 'VLPL4fGSI1pDJn5kI81J1fYWK5eZRl1zJ5kM';

      let targetBrowseId = '';
      try {
        const chartHome = await fetchYtMusicInnertube(
          'browse',
          { browseId: 'FEmusic_charts', formData: { selectedValues: [effectiveCountry] } },
          effectiveGl
        );
        const { topSongsBrowseId, topVideosBrowseId } = extractChartPlaylists(
          chartHome as Record<string, unknown>
        );
        targetBrowseId = isVideos
          ? topVideosBrowseId || topSongsBrowseId
          : topSongsBrowseId || topVideosBrowseId;
      } catch {
        // Use verified playlist/search fallback below
      }

      let songs = targetBrowseId
        ? await fetchChartPlaylistTracks(targetBrowseId, 50, effectiveGl).catch(() => [])
        : [];
      if (songs.length < 15) {
        const searchFallback = await searchYouTubeMusicStructured(
          isVideos
            ? `Top Music Videos ${effectiveName} charts`
            : `Top 50 Songs ${effectiveName} music charts`,
          isVideos ? 'videos' : 'songs'
        ).catch(() => null);
        const extra = isVideos ? searchFallback?.videos || [] : searchFallback?.songs || [];
        if (extra.length > songs.length) songs = extra;
      }
      if (songs.length < 15) {
        songs = await fetchChartPlaylistTracks(fallbackPlaylist, 50, effectiveGl).catch(() => songs);
      }

      payload = {
        type: chartType,
        country: effectiveCountry,
        countryName: effectiveName,
        title: isGlobal
          ? 'Trending Globally · Top 50'
          : isVideos
            ? `Top Music Videos · ${effectiveName}`
            : `Top 50 · ${effectiveName}`,
        subtitle: isGlobal
          ? 'Live YouTube Music Global Top 50 chart updated from YouTube Trends'
          : isVideos
            ? `Most-watched official music videos trending in ${effectiveName}`
            : `Live YouTube Music Top 50 songs trending in ${effectiveName}`,
        songs: songs.slice(0, 50),
        artists: [],
      };
    } else if (chartType === 'shorts-top50') {
      const seen = new Set<string>();
      const songs: YouTubeResultItem[] = [];

      const plSearch = await fetchYtMusicInnertube(
        'search',
        { query: `Top Songs YouTube Shorts viral hits ${countryName}`, params: 'EgeKAQQoAEABagoQAxAEEAkQChAF' },
        gl
      ).catch(() => null);

      const candidateBrowseIds: string[] = [];
      if (plSearch) {
        const sections = extractSectionsFromSearch(plSearch);
        for (const sec of sections) {
          const items =
            (sec.musicShelfRenderer as { contents?: Array<Record<string, unknown>> } | undefined)
              ?.contents || [];
          for (const it of items) {
            const m = it.musicResponsiveListItemRenderer as Record<string, unknown> | undefined;
            const bid = m ? getBrowseId(m.navigationEndpoint) : '';
            if (bid && !candidateBrowseIds.includes(bid)) {
              candidateBrowseIds.push(bid);
              if (candidateBrowseIds.length >= 2) break;
            }
          }
          if (candidateBrowseIds.length >= 2) break;
        }
      }
      if (candidateBrowseIds.length === 0) {
        candidateBrowseIds.push('VLPLGBKsNyGY-ac52Jr6H00sZLur0xW81jFp');
      }

      for (const bid of candidateBrowseIds) {
        if (songs.length >= 50) break;
        const plTracks = await fetchChartPlaylistTracks(bid, 50, gl).catch(() => []);
        for (const t of plTracks) {
          if (!seen.has(t.videoId)) {
            seen.add(t.videoId);
            songs.push(t);
            if (songs.length >= 50) break;
          }
        }
      }

      if (songs.length < 50) {
        const extraQueries = [
          `trending YouTube Shorts songs viral hits ${countryName}`,
          'viral reels shorts songs global',
        ];
        for (const eq of extraQueries) {
          if (songs.length >= 50) break;
          const resSearch = await searchYouTubeMusicStructured(eq, 'songs').catch(() => null);
          for (const s of resSearch?.songs || []) {
            if (!seen.has(s.videoId)) {
              seen.add(s.videoId);
              songs.push(s);
              if (songs.length >= 50) break;
            }
          }
        }
      }

      payload = {
        type: chartType,
        country,
        countryName,
        title: `Trending in Shorts · ${countryName}`,
        subtitle: `50 viral tracks dominating Shorts & Reels across ${countryName}`,
        songs: songs.slice(0, 50),
        artists: [],
      };
    } else if (
      chartType === 'artists-regional' ||
      chartType === 'artists-india' ||
      chartType === 'artists-global'
    ) {
      const isGlobal = chartType === 'artists-global';
      const effectiveCountry = isGlobal ? 'ZZ' : country;
      const effectiveName = isGlobal ? 'Worldwide' : countryName;
      const effectiveGl = effectiveCountry === 'ZZ' ? 'US' : effectiveCountry;
      const chartHome = await fetchYtMusicInnertube(
        'browse',
        { browseId: 'FEmusic_charts', formData: { selectedValues: [effectiveCountry] } },
        effectiveGl
      );
      const artists = extractChartArtists(chartHome as Record<string, unknown>);

      payload = {
        type: chartType,
        country: effectiveCountry,
        countryName: effectiveName,
        title: isGlobal ? 'Top Trending Artists · Global' : `Top Trending Artists · ${effectiveName}`,
        subtitle: isGlobal
          ? 'Top global artists charting worldwide on YouTube Music'
          : `Most streamed artists across ${effectiveName} on YouTube Music right now`,
        songs: [],
        artists: artists.slice(0, 40),
      };
    } else if (chartType.startsWith('lang-')) {
      const langBrowseMap: Record<string, { title: string; browseId?: string; query: string }> = {
        'lang-hindi': {
          title: 'Hindi · Bollywood & Indie Hits',
          browseId: 'VLPL4fGSI1pDJn5RgLW0Sb_zECecWdH_4zOX',
          query: 'top Hindi songs trending India',
        },
        'lang-bengali': {
          title: 'বাংলা · Bengali Hits & Indie Soul',
          query: 'top Bengali songs trending Bangla music',
        },
        'lang-punjabi': {
          title: 'ਪੰਜਾਬੀ · Punjabi Chartbusters',
          query: 'top Punjabi songs trending India',
        },
        'lang-tamil': {
          title: 'தமிழ் · Tamil Kollywood & Melody',
          browseId: 'VLPL4fGSI1pDJn4WX22qg1Po7qKOwOb4H6Sk',
          query: 'top Tamil songs trending',
        },
        'lang-telugu': {
          title: 'తెలుగు · Telugu Tollywood Hits',
          query: 'top Telugu songs trending',
        },
        'lang-english': {
          title: 'English · Global Pop & R&B',
          browseId: 'VLPL4fGSI1pDJn49TUu37nJoN2QTeYuRwmNv',
          query: 'top English pop songs global hits',
        },
        'lang-korean': {
          title: '한국어 · K-Pop & K-Indie',
          query: 'top K-pop songs trending Korea',
        },
        'lang-japanese': {
          title: '日本語 · J-Pop, City Pop & Anime',
          query: 'top J-pop anime songs trending Japan',
        },
        'lang-spanish': {
          title: 'Español · Latin & Reggaeton Heat',
          query: 'top Spanish Latin songs trending global',
        },
        'lang-malayalam': {
          title: 'മലയാളം · Malayalam Melodies & Hits',
          query: 'top Malayalam songs trending',
        },
        'lang-haryanvi': {
          title: 'हरियाणवी · Haryanvi Desi Beats',
          browseId: 'VLPL4fGSI1pDJn4tiNLMZVGGt2Kghgw__2u0',
          query: 'top Haryanvi songs trending',
        },
        'lang-bhojpuri': {
          title: 'भोजपुरी · Bhojpuri Trending Hits',
          browseId: 'VLPL4fGSI1pDJn4ivDqrsepD3tvHsp0KTDRM',
          query: 'top Bhojpuri songs trending',
        },
      };
      const cfg = langBrowseMap[chartType] || {
        title: `${chartType.replace('lang-', '')} Top Songs`,
        query: `top ${chartType.replace('lang-', '')} songs trending`,
      };

      const seen = new Set<string>();
      const songs: YouTubeResultItem[] = [];
      if (cfg.browseId) {
        const chartSongs = await fetchChartPlaylistTracks(cfg.browseId, 40, 'IN').catch(() => []);
        for (const s of chartSongs) {
          if (!seen.has(s.videoId)) {
            seen.add(s.videoId);
            songs.push(s);
          }
        }
      }
      if (songs.length < 25) {
        const resSearch = await searchYouTubeMusicStructured(cfg.query, 'songs').catch(() => null);
        for (const s of resSearch?.songs || []) {
          if (!seen.has(s.videoId)) {
            seen.add(s.videoId);
            songs.push(s);
          }
        }
      }

      payload = {
        type: chartType,
        title: cfg.title,
        subtitle: 'Curated regional hits & top songs from YouTube Music',
        songs: songs.slice(0, 50),
        artists: [],
      };
    } else {
      res.status(400).json({ error: 'Unknown chart type.' });
      return;
    }

    CHARTS_CACHE.set(chartType, {
      expiresAt: Date.now() + 10 * 60 * 1000, // 10 min cache for instant revisit
      payload,
    });
    res.json(payload);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to load YouTube charts.';
    console.error('YouTube charts error:', message);
    res.status(502).json({ error: message });
  }
});

// --- Real YouTube Music Unlimited Up Next Radio (youtubei/v1/next RDAMVM + continuations + vibe chips) ---
interface UpNextChipPayload {
  id: string;
  label: string;
  params?: string;
  playlistId?: string;
  mode?: 'all' | 'familiar' | 'discover' | 'popular' | 'native';
}

function extractUpNextItemsFromPanel(
  panelContents: Array<Record<string, unknown>>,
  seen: Set<string>,
  fallbackArtist: string,
  maxItems = 30
): { items: YouTubeResultItem[]; automixPlaylistId: string; automixParams: string } {
  const items: YouTubeResultItem[] = [];
  let automixPlaylistId = '';
  let automixParams = '';

  for (const item of panelContents) {
    const automix = (
      (item.automixPreviewVideoRenderer as Record<string, unknown> | undefined)?.content as
        | Record<string, unknown>
        | undefined
    )?.automixPlaylistVideoRenderer as Record<string, unknown> | undefined;
    if (automix) {
      const watchPl = (
        automix.navigationEndpoint as Record<string, unknown> | undefined
      )?.watchPlaylistEndpoint as { playlistId?: string; params?: string } | undefined;
      if (watchPl?.playlistId) {
        automixPlaylistId = watchPl.playlistId;
        automixParams = watchPl.params || '';
      }
      continue;
    }

    const wrapperPrimary = (
      (item.playlistPanelVideoWrapperRenderer as Record<string, unknown> | undefined)
        ?.primaryRenderer as Record<string, unknown> | undefined
    )?.playlistPanelVideoRenderer as Record<string, unknown> | undefined;

    const r =
      (item.playlistPanelVideoRenderer as Record<string, unknown> | undefined) || wrapperPrimary;
    if (!r) continue;
    const id = typeof r.videoId === 'string' ? r.videoId : '';
    if (!id || !YT_ID_REGEX.test(id) || seen.has(id)) continue;
    const songTitle = runsToText(r.title);
    if (!songTitle) continue;
    const byline = runsToText(r.shortBylineText) || runsToText(r.longBylineText);
    const parts = byline
      .split(/[•·]/)
      .map((p) => p.trim())
      .filter(Boolean);
    const artistPart = parts[0] || fallbackArtist || 'YouTube Music';
    const albumPart =
      parts.find((p, idx) => idx > 0 && !/^\d{4}$/.test(p) && !/views|plays/i.test(p)) ||
      'YouTube Up Next';
    const lenText = runsToText(r.lengthText);
    const thumbList =
      (r.thumbnail as { thumbnails?: Array<{ url?: string }> } | undefined)?.thumbnails || [];
    const thumbUrl =
      thumbList[thumbList.length - 1]?.url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

    seen.add(id);
    items.push({
      videoId: id,
      title: songTitle,
      artist: artistPart,
      album: albumPart,
      durationSec: parseDurationToSeconds(lenText),
      thumbnail: thumbUrl,
      viewsLabel: '',
      explicit: false,
      isVideo: false,
    });
    if (items.length >= maxItems) break;
  }

  return { items, automixPlaylistId, automixParams };
}

function extractContinuationFromList(continuations: unknown): string {
  if (!Array.isArray(continuations)) return '';
  for (const c of continuations) {
    if (!c || typeof c !== 'object') continue;
    const rec = c as Record<string, unknown>;
    const radioData = rec.nextRadioContinuationData as { continuation?: string } | undefined;
    if (radioData?.continuation) return radioData.continuation;
    const nextData = rec.nextContinuationData as { continuation?: string } | undefined;
    if (nextData?.continuation) return nextData.continuation;
  }
  return '';
}

function extractUpNextChips(
  musicQueueRenderer: Record<string, unknown> | undefined,
  defaultPlaylistId: string
): UpNextChipPayload[] {
  const rawChips =
    (
      (musicQueueRenderer?.subHeaderChipCloud as Record<string, unknown> | undefined)
        ?.chipCloudRenderer as { chips?: Array<Record<string, unknown>> } | undefined
    )?.chips || [];

  const extracted: UpNextChipPayload[] = [];
  const seenLabels = new Set<string>();

  for (const c of rawChips) {
    const renderer = c.chipCloudChipRenderer as Record<string, unknown> | undefined;
    if (!renderer) continue;
    const label = runsToText(renderer.text).trim();
    if (!label) continue;
    const lower = label.toLowerCase();
    if (seenLabels.has(lower)) continue;
    seenLabels.add(lower);

    const nav = renderer.navigationEndpoint as Record<string, unknown> | undefined;
    const watchEndpoint =
      (
        (
          (nav?.queueUpdateCommand as Record<string, unknown> | undefined)
            ?.fetchContentsCommand as Record<string, unknown> | undefined
        )?.watchEndpoint as { playlistId?: string; params?: string } | undefined
      ) ||
      (nav?.watchEndpoint as { playlistId?: string; params?: string } | undefined);

    const mode: UpNextChipPayload['mode'] =
      lower === 'all'
        ? 'all'
        : lower.includes('familiar')
        ? 'familiar'
        : lower.includes('discover')
        ? 'discover'
        : lower.includes('popular')
        ? 'popular'
        : 'native';

    extracted.push({
      id: `chip-${lower.replace(/[^a-z0-9]+/g, '-')}`,
      label,
      playlistId: watchEndpoint?.playlistId || defaultPlaylistId,
      params: watchEndpoint?.params || undefined,
      mode,
    });
  }

  // Ensure the 4 signature YouTube Music vibe chips are always available
  const baseline: UpNextChipPayload[] = [
    { id: 'chip-all', label: 'All', playlistId: defaultPlaylistId, mode: 'all' },
    { id: 'chip-familiar', label: 'Familiar', playlistId: defaultPlaylistId, mode: 'familiar' },
    { id: 'chip-discover', label: 'Discover', playlistId: defaultPlaylistId, mode: 'discover' },
    { id: 'chip-popular', label: 'Popular', playlistId: defaultPlaylistId, mode: 'popular' },
  ];

  if (extracted.length === 0) return baseline;

  const merged = [...extracted];
  for (const base of baseline) {
    const exists = merged.some(
      (x) => x.mode === base.mode || x.label.toLowerCase() === base.label.toLowerCase()
    );
    if (!exists) {
      if (base.mode === 'all') merged.unshift(base);
      else merged.push(base);
    }
  }
  return merged.slice(0, 8);
}

app.get('/api/youtube/up-next', async (req, res) => {
  try {
    const videoId = String(req.query.videoId || '').trim();
    const title = String(req.query.title || '').trim();
    const artist = String(req.query.artist || '').trim();
    const continuation = String(req.query.continuation || '').trim();
    const requestedPlaylistId = String(req.query.playlistId || '').trim();
    const chipParams = String(req.query.params || '').trim();
    const mode = String(req.query.mode || 'all').trim().toLowerCase();
    const excludeRaw = String(req.query.excludeIds || '').trim();

    const suggestions: YouTubeResultItem[] = [];
    const seen = new Set<string>();
    if (videoId) seen.add(videoId);
    if (excludeRaw) {
      for (const rawId of excludeRaw.split(',').slice(0, 120)) {
        const clean = rawId.trim().replace(/^yt-/, '');
        if (clean) seen.add(clean);
      }
    }

    let nextContinuation = '';
    let activePlaylistId =
      requestedPlaylistId || (YT_ID_REGEX.test(videoId) ? `RDAMVM${videoId}` : '');
    let chips: UpNextChipPayload[] = [];

    if (continuation) {
      try {
        const data = await fetchYtMusicInnertube(
          'next',
          {
            continuation,
            isAudioOnly: true,
            enablePersistentPlaylistPanel: true,
          },
          'IN'
        );
        const contPanel = (
          data.continuationContents as Record<string, unknown> | undefined
        )?.playlistPanelContinuation as Record<string, unknown> | undefined;
        const panelContents = (contPanel?.contents as Array<Record<string, unknown>> | undefined) || [];
        const extracted = extractUpNextItemsFromPanel(panelContents, seen, artist, 30);
        suggestions.push(...extracted.items);
        nextContinuation = extractContinuationFromList(contPanel?.continuations);
        if (!nextContinuation && extracted.automixPlaylistId) {
          activePlaylistId = extracted.automixPlaylistId;
        }
      } catch {
        // Fall through to seed-based radio or search fallback
      }
    }

    if (suggestions.length < 5 && YT_ID_REGEX.test(videoId)) {
      try {
        const body: Record<string, unknown> = {
          videoId,
          playlistId: activePlaylistId || `RDAMVM${videoId}`,
          isAudioOnly: true,
          enablePersistentPlaylistPanel: true,
          tunerSettingValue:
            mode === 'discover'
              ? 'AUTOMIX_SETTING_LESS_FAMILIAR'
              : mode === 'familiar'
              ? 'AUTOMIX_SETTING_MORE_FAMILIAR'
              : 'AUTOMIX_SETTING_NORMAL',
        };
        if (chipParams) {
          body.params = chipParams;
        }
        const data = await fetchYtMusicInnertube('next', body, 'IN');
        const tabs =
          (
            (
              (data.contents as Record<string, unknown> | undefined)
                ?.singleColumnMusicWatchNextResultsRenderer as Record<string, unknown> | undefined
            )?.tabbedRenderer as { watchNextTabbedResultsRenderer?: { tabs?: Array<Record<string, unknown>> } } | undefined
          )?.watchNextTabbedResultsRenderer?.tabs || [];

        const musicQueueRenderer = (
          (tabs[0]?.tabRenderer as Record<string, unknown> | undefined)?.content as
            | Record<string, unknown>
            | undefined
        )?.musicQueueRenderer as Record<string, unknown> | undefined;

        const playlistPanel = (
          musicQueueRenderer?.content as Record<string, unknown> | undefined
        )?.playlistPanelRenderer as Record<string, unknown> | undefined;

        const panelContents =
          (playlistPanel?.contents as Array<Record<string, unknown>> | undefined) || [];

        const extracted = extractUpNextItemsFromPanel(panelContents, seen, artist, 30);
        suggestions.push(...extracted.items);

        nextContinuation = extractContinuationFromList(playlistPanel?.continuations);
        if (!nextContinuation && extracted.automixPlaylistId) {
          activePlaylistId = extracted.automixPlaylistId;
        }
        chips = extractUpNextChips(musicQueueRenderer, activePlaylistId || `RDAMVM${videoId}`);
      } catch {
        // Fallback to YouTube Music search below
      }
    }

    // Apply mode-aware enrichment when chip had no native InnerTube params or batch is thin
    const needsModeSearch =
      suggestions.length < 8 ||
      (!chipParams && (mode === 'discover' || mode === 'popular' || mode === 'familiar') && !continuation);

    if (needsModeSearch && (title || artist)) {
      const primaryArtist = artist.split(/[,&•·]|feat\.|ft\./i)[0]?.trim() || artist;
      const modeQuery =
        mode === 'discover'
          ? `${title} indie hidden gem similar vibe songs`.trim()
          : mode === 'popular'
          ? `${primaryArtist || title} top hit popular songs`.trim()
          : mode === 'familiar'
          ? `${primaryArtist} best songs`.trim()
          : `${primaryArtist} ${title} similar songs`.trim();

      const resSearch = await searchYouTubeMusicStructured(modeQuery, 'songs').catch(() => null);
      const modeItems: YouTubeResultItem[] = [];
      for (const s of resSearch?.songs || []) {
        if (!seen.has(s.videoId)) {
          // For Discover mode, prefer tracks by other artists
          if (
            mode === 'discover' &&
            primaryArtist &&
            s.artist.toLowerCase().includes(primaryArtist.toLowerCase())
          ) {
            continue;
          }
          seen.add(s.videoId);
          modeItems.push(s);
          if (modeItems.length >= 16) break;
        }
      }
      if (!chipParams && (mode === 'discover' || mode === 'popular' || mode === 'familiar')) {
        // Blend mode-specific picks to the front so switching chips visibly tunes Up Next
        suggestions.unshift(...modeItems.slice(0, 12));
      } else {
        suggestions.push(...modeItems);
      }
    }

    if (chips.length === 0 && !continuation) {
      chips = extractUpNextChips(undefined, activePlaylistId || `RDAMVM${videoId}`);
    }

    // Prefer Official Studio Audio tracks first; only include video items if official audio pool is thin
    const videoTitleHintRe =
      /\b(official\s*(music\s*)?video|full\s*video|video\s*song|4k\s*video|lyric\s*video|lyrical\s*video|status\s*video)\b/i;
    const officialAudioItems = suggestions.filter(
      (item) => !item.isVideo && !videoTitleHintRe.test(item.title || '')
    );
    const orderedSuggestions =
      officialAudioItems.length >= 4
        ? officialAudioItems
        : [...officialAudioItems, ...suggestions.filter((s) => !officialAudioItems.includes(s))];

    res.json({
      source: 'youtube-music',
      suggestions: orderedSuggestions.slice(0, 28),
      continuation: nextContinuation || null,
      playlistId: activePlaylistId || null,
      chips,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to load Up Next suggestions.';
    res.status(502).json({ error: message });
  }
});

// --- Official Studio Audio Resolver (auto-upgrades Music Video tracks to Official Studio Audio when available) ---
const OFFICIAL_AUDIO_CACHE = new Map<
  string,
  {
    expiresAt: number;
    payload: { matched: boolean; track: YouTubeResultItem | null };
  }
>();

const OFFICIAL_AUDIO_REJECT_RE =
  /\b(karaoke|instrumental|8d|slowed|reverb|sped\s*up|nightcore|reaction|tutorial|guitar|piano|chords|status|whatsapp|ringtone|teaser|trailer|promo|jukebox|mashup|parody|tribute|fan\s*made|sings|sung\s+by|performed\s+by|cover\s+by)\b/i;

const OFFICIAL_AUDIO_CONDITIONAL_RE = ['live', 'concert', 'cover', 'unplugged', 'acoustic', 'remix', 'lofi', 'lo-fi'] as const;

function cleanTrackTitleForOfficialLookup(raw: string): string {
  return raw
    .replace(
      /\s*[\(\[](?:official\s*(?:music\s*)?video|full\s*(?:video|song)|video\s*song|music\s*video|4k|hd|uhd|lyrical?|lyrics?|audio|visualizer|out\s*now|from\s*["'][^"']+["'])[^\)\]]*[\)\]]/gi,
      ''
    )
    .replace(/\s*\|\s*.*$/g, '')
    .replace(/\s*-\s*(?:official\s*(?:music\s*)?video|full\s*video|video\s*song|4k|hd).*$/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function isOfficialAudioCandidateDisqualified(candTitle: string, reqTitle: string): boolean {
  if (OFFICIAL_AUDIO_REJECT_RE.test(candTitle)) return true;
  const reqLow = reqTitle.toLowerCase();
  const candLow = candTitle.toLowerCase();
  for (const word of OFFICIAL_AUDIO_CONDITIONAL_RE) {
    const re = new RegExp(`\\b${word}\\b`, 'i');
    if (re.test(candLow) && !re.test(reqLow)) return true;
  }
  return false;
}

app.get('/api/youtube/resolve-official-audio', async (req, res) => {
  try {
    const rawTitle = String(req.query.title || '').trim().slice(0, 140);
    const rawArtist = String(req.query.artist || '').trim().slice(0, 100);
    const currentVideoId = String(req.query.videoId || '').trim();
    const durationSec = Math.max(0, Number(req.query.duration || 0));

    const cleanTitle = cleanTrackTitleForOfficialLookup(rawTitle);
    const cleanArtist =
      rawArtist
        .replace(/\s*-\s*Topic$/i, '')
        .replace(/\b(vevo|official|records|music\s*india|t-series|sony\s*music|zee\s*music)\b/gi, '')
        .split(/[,&•·|]/)[0]
        ?.trim() || '';

    if (!cleanTitle) {
      res.json({ matched: false, track: null });
      return;
    }

    const cacheKey = `${currentVideoId}::${cleanTitle.toLowerCase()}::${cleanArtist.toLowerCase()}`;
    const hit = OFFICIAL_AUDIO_CACHE.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      res.json(hit.payload);
      return;
    }

    const query = `${cleanTitle} ${cleanArtist}`.trim();
    const searchRes = await searchYouTubeMusicStructured(query, 'songs').catch(() => null);
    const songs = (searchRes?.songs || []).filter((s) => s.videoId && !s.isVideo);

    const targetTitleLow = cleanTitle.toLowerCase();
    const titleTokens = targetTitleLow
      .split(/[^a-z0-9\u0900-\u0d7f]+/)
      .filter((w) => w.length >= 2 && !['the', 'and', 'feat', 'ft', 'from', 'song'].includes(w));
    const artistTokens = cleanArtist
      .toLowerCase()
      .split(/[^a-z0-9\u0900-\u0d7f]+/)
      .filter((w) => w.length >= 2 && !['the', 'and'].includes(w));

    let best: YouTubeResultItem | null = null;
    let bestScore = -1;

    for (let i = 0; i < songs.length; i++) {
      const s = songs[i];
      if (isOfficialAudioCandidateDisqualified(s.title, cleanTitle)) continue;
      if (s.durationSec > 0 && (s.durationSec < 45 || s.durationSec > 720)) continue;

      const candTitleClean = cleanTrackTitleForOfficialLookup(s.title).toLowerCase();
      const candArtistLow = (s.artist || '').toLowerCase();

      const exactTitle =
        candTitleClean === targetTitleLow ||
        (targetTitleLow.length >= 3 && candTitleClean.includes(targetTitleLow)) ||
        (candTitleClean.length >= 3 && targetTitleLow.includes(candTitleClean));

      let titleHits = 0;
      for (const tok of titleTokens) {
        if (candTitleClean.includes(tok)) titleHits += 1;
      }
      const titleRatio = titleTokens.length > 0 ? titleHits / titleTokens.length : 0;
      if (!exactTitle && titleRatio < 0.6) continue;

      let artistHits = 0;
      for (const tok of artistTokens) {
        if (candArtistLow.includes(tok) || candTitleClean.includes(tok)) artistHits += 1;
      }
      if (artistTokens.length > 0 && artistHits === 0 && !exactTitle) continue;

      let score = Math.max(0, 6 - i * 0.6);
      if (candTitleClean === targetTitleLow) score += 12;
      else if (exactTitle) score += 8;
      score += titleHits * 3;
      score += artistHits * 5;

      if (durationSec > 45 && s.durationSec > 45) {
        const diff = Math.abs(durationSec - s.durationSec);
        if (diff <= 12) score += 5;
        else if (diff <= 30) score += 2;
        else if (diff > 90) score -= 5;
      }

      if (score >= 12 && score > bestScore) {
        bestScore = score;
        best = { ...s, isVideo: false };
      }
    }

    const payload = best ? { matched: true, track: best } : { matched: false, track: null };
    OFFICIAL_AUDIO_CACHE.set(cacheKey, { expiresAt: Date.now() + 30 * 60 * 1000, payload });
    res.json(payload);
  } catch {
    res.json({ matched: false, track: null });
  }
});

// --- Artist Release Radar (Newest Singles, EPs & Albums from User's Favorite Artists) ---
interface ReleaseRadarItemServer {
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

const releaseRadarCache = new Map<string, { items: ReleaseRadarItemServer[]; artistsChecked: string[]; expiresAt: number }>();

function normalizeReleaseKind(raw?: string): 'Single' | 'Album' | 'EP' | 'Song' {
  const lower = String(raw || '').toLowerCase();
  if (lower.includes('ep')) return 'EP';
  if (lower.includes('album')) return 'Album';
  if (lower.includes('single')) return 'Single';
  return 'Song';
}

function parseReleaseYearNum(raw?: string): number {
  const m = String(raw || '').match(/\b(19\d{2}|20\d{2})\b/);
  return m ? Number(m[1]) : 0;
}

app.get('/api/youtube/release-radar', async (req, res) => {
  try {
    const rawArtists = String(req.query.artists || '');
    const force = req.query.force === '1' || req.query.force === 'true';
    const artistNames = Array.from(
      new Set(
        rawArtists
          .split(',')
          .map((a) => a.trim())
          .filter((a) => a.length >= 2)
      )
    ).slice(0, 6);

    if (artistNames.length === 0) {
      res.json({ items: [], artistsChecked: [], updatedAt: Date.now() });
      return;
    }

    const cacheKey = artistNames.map((a) => a.toLowerCase()).sort().join('|');
    const cached = releaseRadarCache.get(cacheKey);
    if (!force && cached && cached.expiresAt > Date.now()) {
      res.json({
        items: cached.items,
        artistsChecked: cached.artistsChecked,
        updatedAt: cached.expiresAt - 15 * 60 * 1000,
      });
      return;
    }

    const currentYear = new Date().getFullYear();

    const perArtistBuckets = await Promise.all(
      artistNames.map(async (artistName) => {
        const lowerArtist = artistName.toLowerCase();
        const primaryToken = lowerArtist.split(/\s+/)[0] || lowerArtist;
        const [allRes, albumRes] = await Promise.all([
          searchYouTubeMusicStructured(`${artistName} latest song ${currentYear}`, 'all').catch(() => null),
          searchYouTubeMusicStructured(`${artistName} new single album`, 'albums').catch(() => null),
        ]);

        const scored: Array<{ item: ReleaseRadarItemServer; score: number }> = [];
        const localSeen = new Set<string>();

        const combinedAlbums = [...(albumRes?.albums || []), ...(allRes?.albums || [])];
        for (const alb of combinedAlbums) {
          if (!alb.browseId || !alb.title) continue;
          const key = `alb:${alb.browseId}`;
          if (localSeen.has(key)) continue;
          localSeen.add(key);

          const itemArtist = (alb.artist || artistName).trim();
          const artistMatch =
            itemArtist.toLowerCase().includes(lowerArtist) ||
            lowerArtist.includes(itemArtist.toLowerCase()) ||
            itemArtist.toLowerCase().includes(primaryToken);
          if (!artistMatch) continue;

          const yrNum = parseReleaseYearNum(alb.year);
          const kind = normalizeReleaseKind(alb.kind);
          const recencyScore =
            yrNum >= currentYear
              ? 120
              : yrNum === currentYear - 1
              ? 100
              : yrNum === currentYear - 2
              ? 75
              : yrNum >= 2020
              ? 40
              : 15;
          const kindBonus = kind === 'Single' ? 18 : kind === 'EP' ? 14 : 10;

          scored.push({
            score: recencyScore + kindBonus,
            item: {
              id: `rr-alb-${alb.browseId}`,
              title: alb.title,
              artist: itemArtist,
              year: yrNum ? String(yrNum) : alb.year || 'New',
              kind,
              thumbnail: alb.thumbnail,
              browseId: alb.browseId,
            },
          });
        }

        for (const song of allRes?.songs || []) {
          if (!song.videoId || !song.title) continue;
          const key = `vid:${song.videoId}`;
          if (localSeen.has(key)) continue;
          localSeen.add(key);

          const itemArtist = (song.artist || artistName).trim();
          const artistMatch =
            itemArtist.toLowerCase().includes(lowerArtist) ||
            lowerArtist.includes(itemArtist.toLowerCase()) ||
            itemArtist.toLowerCase().includes(primaryToken);
          if (!artistMatch) continue;

          scored.push({
            score: 88,
            item: {
              id: `rr-vid-${song.videoId}`,
              title: song.title,
              artist: itemArtist,
              year: String(currentYear),
              kind: 'Single',
              thumbnail: song.thumbnail,
              videoId: song.videoId,
              durationSec: song.durationSec || 210,
            },
          });
        }

        scored.sort((a, b) => b.score - a.score);
        return scored.slice(0, 4).map((s) => s.item);
      })
    );

    // Round-robin interleave across artists so every followed artist appears up front
    const merged: ReleaseRadarItemServer[] = [];
    const seenKeys = new Set<string>();
    for (let round = 0; round < 4; round++) {
      for (const bucket of perArtistBuckets) {
        const candidate = bucket[round];
        if (!candidate) continue;
        const dedupeKey = `${candidate.title.toLowerCase().replace(/[^a-z0-9]+/g, '')}::${candidate.artist
          .toLowerCase()
          .split(/[,&]/)[0]
          .trim()}`;
        if (seenKeys.has(dedupeKey)) continue;
        seenKeys.add(dedupeKey);
        merged.push(candidate);
        if (merged.length >= 16) break;
      }
      if (merged.length >= 16) break;
    }

    const now = Date.now();
    releaseRadarCache.set(cacheKey, {
      items: merged,
      artistsChecked: artistNames,
      expiresAt: now + 15 * 60 * 1000,
    });
    if (releaseRadarCache.size > 40) {
      const firstKey = releaseRadarCache.keys().next().value;
      if (firstKey) releaseRadarCache.delete(firstKey);
    }

    res.json({
      items: merged,
      artistsChecked: artistNames,
      updatedAt: now,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to load Release Radar.';
    res.status(502).json({ error: message, items: [] });
  }
});

// --- GitHub Latest App Release Checker (Direct APK & Auto-Update Feed) ---
interface CachedGitHubRelease {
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

const GITHUB_RELEASE_REPO = 'APU-13/Apu-music-apk';
let cachedLatestRelease: { data: CachedGitHubRelease; expiresAt: number } | null = null;

app.get('/api/app/latest-release', async (req, res) => {
  try {
    const forceRefresh = req.query.force === '1' || req.query.force === 'true';
    if (!forceRefresh && cachedLatestRelease && cachedLatestRelease.expiresAt > Date.now()) {
      res.json(cachedLatestRelease.data);
      return;
    }

    const ghHeaders: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'APU-Music-Updater/1.9',
    };

    let releaseObj: Record<string, unknown> | null = null;
    const latestResp = await fetch(
      `https://api.github.com/repos/${GITHUB_RELEASE_REPO}/releases/latest`,
      { headers: ghHeaders, signal: AbortSignal.timeout(8000) }
    );

    if (latestResp.ok) {
      releaseObj = (await latestResp.json()) as Record<string, unknown>;
    } else {
      const listResp = await fetch(
        `https://api.github.com/repos/${GITHUB_RELEASE_REPO}/releases?per_page=1`,
        { headers: ghHeaders, signal: AbortSignal.timeout(8000) }
      );
      if (listResp.ok) {
        const list = (await listResp.json()) as Array<Record<string, unknown>>;
        if (Array.isArray(list) && list.length > 0) {
          releaseObj = list[0];
        }
      }
    }

    if (!releaseObj) {
      if (cachedLatestRelease) {
        res.json(cachedLatestRelease.data);
        return;
      }
      res.status(404).json({ error: 'No published GitHub releases found yet.' });
      return;
    }

    const tagName = String(releaseObj.tag_name || '').trim();
    const version = tagName.replace(/^v/i, '') || '1.9.0';
    const assets = Array.isArray(releaseObj.assets)
      ? (releaseObj.assets as Array<Record<string, unknown>>)
      : [];
    const apkAsset =
      assets.find((a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.apk')) ||
      assets[0];

    const data: CachedGitHubRelease = {
      tagName: tagName || `v${version}`,
      version,
      releaseName: String(releaseObj.name || `APU Music ${version}`),
      body: String(releaseObj.body || '').slice(0, 4000),
      publishedAt: String(releaseObj.published_at || releaseObj.created_at || ''),
      htmlUrl: String(
        releaseObj.html_url || `https://github.com/${GITHUB_RELEASE_REPO}/releases/latest`
      ),
      apkDownloadUrl: String(
        apkAsset?.browser_download_url ||
          `https://github.com/${GITHUB_RELEASE_REPO}/releases/latest`
      ),
      apkFileName: String(apkAsset?.name || `APU-Music-${version}.apk`),
      apkSizeBytes: Number(apkAsset?.size || 0),
      downloadCount: Number(apkAsset?.download_count || 0),
    };

    cachedLatestRelease = { data, expiresAt: Date.now() + 5 * 60 * 1000 };
    res.json(data);
  } catch (error) {
    if (cachedLatestRelease) {
      res.json(cachedLatestRelease.data);
      return;
    }
    const message = error instanceof Error ? error.message : 'Unable to check GitHub releases.';
    res.status(502).json({ error: message });
  }
});

// --- Direct YouTube Video ID Lookup via Official oEmbed ---
app.get('/api/youtube/track/:videoId', async (req, res) => {
  try {
    const videoId = String(req.params.videoId || '').trim();
    if (!YT_ID_REGEX.test(videoId)) {
      res.status(400).json({ error: 'Invalid YouTube video ID.' });
      return;
    }
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`
    )}&format=json`;
    const resp = await fetch(oembedUrl, { signal: AbortSignal.timeout(6000) });
    if (!resp.ok) {
      res.status(404).json({ error: 'YouTube video not found or unavailable for embedding.' });
      return;
    }
    const info = (await resp.json()) as { title?: string; author_name?: string };
    res.json({
      videoId,
      title: (info.title || 'YouTube Track').slice(0, 120),
      artist: (info.author_name || 'YouTube Channel').replace(/\s*-\s*Topic$/i, '').slice(0, 80),
      durationSec: 210,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to load YouTube video info.';
    res.status(502).json({ error: message });
  }
});

// --- SSRF-Safe Cover Art Image Proxy for Client-Side Album Art Embedding ---
const ALLOWED_IMAGE_HOSTS = [
  'lh3.googleusercontent.com',
  'lh4.googleusercontent.com',
  'lh5.googleusercontent.com',
  'yt3.ggpht.com',
  'yt3.googleusercontent.com',
  'i.ytimg.com',
  'img.youtube.com',
  'images.unsplash.com',
];

function isAllowedImageHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    ALLOWED_IMAGE_HOSTS.includes(h) ||
    h.endsWith('.googleusercontent.com') ||
    h.endsWith('.ggpht.com') ||
    h.endsWith('.mzstatic.com') ||
    h.endsWith('.ytimg.com')
  );
}

app.get('/api/image-proxy', async (req, res) => {
  try {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || !rawUrl.startsWith('https://')) {
      res.status(400).json({ error: 'Valid HTTPS image URL required.' });
      return;
    }
    const parsed = new URL(rawUrl);
    if (!isAllowedImageHost(parsed.hostname)) {
      res.status(403).json({ error: 'Image host not allowed.' });
      return;
    }
    const imgResp = await fetch(parsed.toString(), {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!imgResp.ok) {
      res.status(imgResp.status).end();
      return;
    }
    const contentType = imgResp.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) {
      res.status(400).json({ error: 'Upstream response is not an image.' });
      return;
    }
    const buf = Buffer.from(await imgResp.arrayBuffer());
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buf);
  } catch {
    res.status(502).end();
  }
});

// --- Web M4A Audio Stream Downloader (InnerTube ANDROID_VR / IOS) ---
app.get('/api/youtube/download', async (req, res) => {
  try {
    const videoId = typeof req.query.videoId === 'string' ? req.query.videoId.trim() : '';
    const quality = typeof req.query.quality === 'string' ? req.query.quality.toLowerCase() : 'high';
    if (!YT_ID_REGEX.test(videoId)) {
      res.status(400).json({ error: 'Invalid YouTube video ID.' });
      return;
    }

    const clients = [
      {
        clientName: 'ANDROID_VR',
        clientVersion: '1.60.19',
        userAgent:
          'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
      },
      {
        clientName: 'IOS',
        clientVersion: '19.45.4',
        userAgent: 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)',
      },
    ];

    const maxKbps =
      quality === 'low' ? 85 : quality === 'medium' || quality === 'normal' ? 145 : quality === 'high' ? 275 : 99999;

    let resolved: { url: string; mime: string; userAgent: string } | null = null;

    for (const c of clients) {
      try {
        const playerResp = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': c.userAgent,
          },
          body: JSON.stringify({
            videoId,
            contentCheckOk: true,
            racyCheckOk: true,
            context: {
              client: {
                clientName: c.clientName,
                clientVersion: c.clientVersion,
                hl: 'en',
                gl: 'US',
              },
            },
          }),
          signal: AbortSignal.timeout(12000),
        });
        if (!playerResp.ok) continue;
        const data = (await playerResp.json()) as {
          streamingData?: {
            adaptiveFormats?: Array<{ mimeType?: string; url?: string; bitrate?: number }>;
          };
        };
        const adaptive = data.streamingData?.adaptiveFormats || [];
        let bestUrl = '';
        let bestMime = 'audio/mp4';
        let bestBitrate = -1;
        let bestIsMp4 = false;

        for (const fmt of adaptive) {
          const mime = fmt.mimeType || '';
          if (!mime.startsWith('audio/') || !fmt.url) continue;
          const bitrate = Number(fmt.bitrate || 0);
          const kbps = bitrate / 1000;
          const isMp4 = mime.startsWith('audio/mp4');
          if (bestIsMp4 && !isMp4) continue;
          if (!bestIsMp4 && isMp4) {
            bestUrl = fmt.url;
            bestMime = mime.split(';')[0];
            bestBitrate = bitrate;
            bestIsMp4 = true;
            continue;
          }
          if (kbps > maxKbps && bestUrl) continue;
          if (bitrate > bestBitrate) {
            bestUrl = fmt.url;
            bestMime = mime.split(';')[0];
            bestBitrate = bitrate;
            bestIsMp4 = isMp4;
          }
        }
        if (bestUrl) {
          resolved = { url: bestUrl, mime: bestMime, userAgent: c.userAgent };
          break;
        }
      } catch {
        // Try next InnerTube client
      }
    }

    if (!resolved) {
      res.status(502).json({ error: 'Unable to resolve downloadable audio stream for this track right now.' });
      return;
    }

    const audioResp = await fetch(resolved.url, {
      headers: {
        'User-Agent': resolved.userAgent,
        Accept: '*/*',
      },
      signal: AbortSignal.timeout(90000),
    });

    if (!audioResp.ok || !audioResp.body) {
      res.status(502).json({ error: `Audio CDN returned HTTP ${audioResp.status}.` });
      return;
    }

    res.setHeader('Content-Type', resolved.mime || 'audio/mp4');
    res.setHeader('X-Audio-Format', resolved.mime.includes('webm') ? 'webm' : 'm4a');
    const contentLen = audioResp.headers.get('content-length');
    if (contentLen) {
      res.setHeader('Content-Length', contentLen);
    }

    const reader = audioResp.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        res.write(Buffer.from(value));
      }
    }
    res.end();
  } catch (error) {
    if (!res.headersSent) {
      const message = error instanceof Error ? error.message : 'Download stream failed.';
      res.status(502).json({ error: message });
    } else {
      res.end();
    }
  }
});

// --- LRCLIB Millisecond-Synchronized Lyrics Lookup ---
app.get('/api/lyrics/lrclib', async (req, res) => {
  try {
    const title = typeof req.query.title === 'string' ? req.query.title.trim().slice(0, 120) : '';
    const artist = typeof req.query.artist === 'string' ? req.query.artist.trim().slice(0, 80) : '';
    if (!title) {
      res.status(400).json({ error: 'Track title is required.' });
      return;
    }

    const cleanTitle = title
      .replace(/\s*\((?:Official|Lyrics?|Audio|Video|Music Video|HD|4K|Visualizer)[^)]*\)/gi, '')
      .replace(/\s*\[(?:Official|Lyrics?|Audio|Video|Music Video|HD|4K|Visualizer)[^\]]*\]/gi, '')
      .trim();

    const params = new URLSearchParams({
      q: `${cleanTitle} ${artist}`.trim(),
    });
    const resp = await fetch(`https://lrclib.net/api/search?${params.toString()}`, {
      headers: { 'User-Agent': 'APU-Music/1.0 (https://apu-music.local)' },
      signal: AbortSignal.timeout(7000),
    });

    if (!resp.ok) {
      res.status(502).json({ error: 'LRCLIB lyrics service temporarily unavailable.' });
      return;
    }

    const matches = (await resp.json()) as Array<{
      trackName?: string;
      artistName?: string;
      syncedLyrics?: string | null;
      plainLyrics?: string | null;
    }>;

    if (!Array.isArray(matches) || matches.length === 0) {
      res.json({ source: 'lrclib', synced: false, lines: [] });
      return;
    }

    const withSynced = matches.find((m) => typeof m.syncedLyrics === 'string' && m.syncedLyrics.trim().length > 0);
    if (withSynced && withSynced.syncedLyrics) {
      const parsed = parseLrcText(withSynced.syncedLyrics);
      res.json({
        source: 'LRCLIB Synced',
        synced: true,
        matchedTitle: withSynced.trackName || cleanTitle,
        matchedArtist: withSynced.artistName || artist,
        lines: parsed,
      });
      return;
    }

    const withPlain = matches.find((m) => typeof m.plainLyrics === 'string' && m.plainLyrics.trim().length > 0);
    if (withPlain && withPlain.plainLyrics) {
      const duration = Math.max(60, Math.min(600, Number(req.query.duration) || 180));
      const rawLines = withPlain.plainLyrics
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0)
        .slice(0, 80);
      const step = Math.max(2.2, (duration - 10) / Math.max(1, rawLines.length));
      const timed = rawLines.map((text, i) => ({
        time: Math.round((4 + i * step) * 10) / 10,
        text,
      }));
      res.json({
        source: 'LRCLIB Plain',
        synced: false,
        matchedTitle: withPlain.trackName || cleanTitle,
        matchedArtist: withPlain.artistName || artist,
        lines: timed,
      });
      return;
    }

    res.json({ source: 'lrclib', synced: false, lines: [] });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Lyrics lookup failed.';
    res.status(502).json({ error: message });
  }
});

// --- Official Vertical Canvas & Verified Official Music Video Loop Engine (Spotify Canvas style) ---
interface ServerCanvasCacheEntry {
  videoUrl: string | null;
  portraitUrl: string | null;
  verticalShortId: string | null;
  officialVideoId: string | null;
  verticalTitle: string | null;
  loopStartSec: number;
  loopDurationSec: number;
  hasVertical: boolean;
  kind: 'official-canvas' | 'official-video-loop' | 'none';
  source: string;
  expiresAt: number;
}

let serverAppleToken: { token: string; expiresAt: number } | null = null;
const serverAppleCanvasCache = new Map<string, ServerCanvasCacheEntry>();

const CANVAS_ALWAYS_BANNED_RE =
  /\b(lyrics?|lyrical|lirik|terjemahan|sub\s*espa|status|whatsapp|reel|reels|shorts?|slowed|reverb|8d|sped\s*up|nightcore|karaoke|instrumental|reaction|review|tutorial|guitar|piano|chords|interview|making\s+of|behind\s+the\s+scenes|full\s+audio|audio\s+only|jukebox|mashup|fan\s*made|fan\s*video|aesthetic\s*edit|sings|sung\s+by|performed\s+by|tribute|dance\s+cover|choreography|teaser|trailer|promo|bhajan|bhakti|revisited|dj\s+mix|kidz\s+bop)\b|#shorts?/i;

const CANVAS_CONDITIONAL_BANNED_WORDS = ['live', 'concert', 'cover', 'unplugged', 'acoustic', 'remix'] as const;

const CANVAS_OFFICIAL_LABEL_RE =
  /\b(vevo|t-series|sony\s*music|zee\s*music|saregama|yrf|tips\s*official|speed\s*records|universal\s*music|atlantic|republic|interscope|columbia|warner|emi|def\s*jam|coke\s*studio|hybe|smtown|jyp|yg\s*entertainment|dharma|eros\s*now|shemaroo|times\s*music|desi\s*music\s*factory)\b/i;

function isBannedCanvasTitle(candidateTitle: string, requestedTitle: string): boolean {
  if (CANVAS_ALWAYS_BANNED_RE.test(candidateTitle)) return true;
  if (/^@[a-z0-9_.-]+/i.test(candidateTitle.trim())) return true;
  const reqLower = requestedTitle.toLowerCase();
  const candLower = candidateTitle.toLowerCase();
  for (const word of CANVAS_CONDITIONAL_BANNED_WORDS) {
    const wordRe = new RegExp(`\\b${word}\\b`, 'i');
    if (wordRe.test(candLower) && !wordRe.test(reqLower)) {
      return true;
    }
  }
  return false;
}

function parseCanvasViewsBonus(viewsLabel?: string): number {
  const v = (viewsLabel || '').trim().toLowerCase();
  if (!v) return 0;
  if (v === 'youtube music') return 6; // Canonical YouTube Music official video entry
  const m = v.match(/([\d.]+)\s*([kmb])?\s*view/);
  if (!m) return 0;
  const num = parseFloat(m[1]);
  const unit = m[2] || '';
  const count =
    unit === 'b' ? num * 1e9 : unit === 'm' ? num * 1e6 : unit === 'k' ? num * 1e3 : num;
  if (count >= 10_000_000) return 6;
  if (count >= 1_000_000) return 4;
  if (count >= 250_000) return 1;
  if (count < 50_000) return -6;
  return 0;
}

function computeCanvasHighlightWindow(durationSec?: number): {
  loopStartSec: number;
  loopDurationSec: number;
} {
  const safeDur = Math.max(75, Number(durationSec || 210));
  const loopStartSec = Math.round(Math.min(68, Math.max(24, safeDur * 0.35)));
  return { loopStartSec, loopDurationSec: 8 };
}

function tokenizeCanvasText(raw: string): string[] {
  return raw
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .split(/[^a-z0-9\u0900-\u0d7f]+/)
    .filter(
      (w) =>
        w.length >= 2 &&
        !['the', 'and', 'feat', 'ft', 'from', 'song', 'official', 'video', 'music'].includes(w)
    );
}

async function searchVerifiedOfficialMusicVideo(
  title: string,
  artist: string
): Promise<{ videoId: string; title: string; durationSec: number } | null> {
  try {
    // Query both 'all' (surfaces YouTube Music's canonical Music Video shelf) and 'videos' in parallel
    const query = `${title} ${artist}`.trim();
    const [resAll, resVideos] = await Promise.all([
      searchYouTubeMusicStructured(query, 'all').catch(() => null),
      searchYouTubeMusicStructured(query, 'videos').catch(() => null),
    ]);
    const seenIds = new Set<string>();
    const candidates = [...(resAll?.videos || []), ...(resVideos?.videos || [])].filter((v) => {
      if (!v.videoId || seenIds.has(v.videoId)) return false;
      seenIds.add(v.videoId);
      return true;
    });
    if (candidates.length === 0) return null;

    const titleTokens = tokenizeCanvasText(title);
    const artistTokens = tokenizeCanvasText(artist);
    const cleanTargetTitle = title.toLowerCase().trim();

    const scored: Array<{
      item: { videoId: string; title: string; durationSec: number; hasCreditArtist: boolean };
      score: number;
    }> = [];

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (!c.videoId || !c.title) continue;
      const lowerTitle = c.title.toLowerCase();
      const lowerArtist = (c.artist || '').toLowerCase();
      // YouTube Music video parser often places release date in c.artist and the true artist in c.album
      const lowerAlbum = (c.album || '').toLowerCase();
      const creditMeta = `${lowerArtist} ${lowerAlbum}`;

      if (isBannedCanvasTitle(c.title, title) || /-\s*topic$/i.test(lowerArtist)) {
        continue;
      }
      if (c.durationSec > 0 && (c.durationSec < 60 || c.durationSec > 600)) {
        continue;
      }

      let matchedTitleCount = 0;
      for (const tok of titleTokens) {
        if (lowerTitle.includes(tok)) matchedTitleCount += 1;
      }
      const titleRatio = titleTokens.length > 0 ? matchedTitleCount / titleTokens.length : 0;
      const exactTitleHit = cleanTargetTitle.length >= 3 && lowerTitle.includes(cleanTargetTitle);
      if (!exactTitleHit && titleRatio < 0.5) continue;

      let creditArtistMatches = 0;
      let titleArtistMatches = 0;
      for (const tok of artistTokens) {
        if (creditMeta.includes(tok)) creditArtistMatches += 1;
        else if (lowerTitle.includes(tok)) titleArtistMatches += 1;
      }
      const isOfficialLabel =
        CANVAS_OFFICIAL_LABEL_RE.test(creditMeta) || CANVAS_OFFICIAL_LABEL_RE.test(lowerTitle);

      // Reject fan covers mentioning "by <Artist>" in the title when neither artist nor album credit matches
      if (
        artistTokens.length > 0 &&
        creditArtistMatches === 0 &&
        !isOfficialLabel &&
        (titleArtistMatches === 0 || /\bby\s+/i.test(lowerTitle))
      ) {
        continue;
      }

      let score = Math.max(0, 6 - i * 0.5);
      if (exactTitleHit) score += 8;
      score += matchedTitleCount * 3;
      score += creditArtistMatches * 6 + titleArtistMatches * 2;
      score += parseCanvasViewsBonus(c.viewsLabel);
      if (lowerAlbum === 'music video') score += 4;
      if (
        /\b(official\s*music\s*video|official\s*video|full\s*video|video\s*song|music\s*video)\b/i.test(
          lowerTitle
        )
      ) {
        score += 5;
      }
      if (isOfficialLabel) score += 5;

      scored.push({
        item: {
          videoId: c.videoId,
          title: c.title,
          durationSec: c.durationSec || 210,
          hasCreditArtist: creditArtistMatches > 0 || isOfficialLabel,
        },
        score,
      });
    }

    scored.sort((a, b) => b.score - a.score);
    const qualified = scored.filter((s) => s.score >= 12).slice(0, 5).map((s) => s.item);
    if (qualified.length === 0) return null;

    // Verify embeddability AND real YouTube channel/title via YouTube oEmbed
    const oembedChecks = await Promise.all(
      qualified.map(async (cand) => {
        try {
          const oe = await fetch(
            `https://www.youtube.com/oembed?url=${encodeURIComponent(
              `https://www.youtube.com/watch?v=${cand.videoId}`
            )}&format=json`,
            { signal: AbortSignal.timeout(3500) }
          );
          if (!oe.ok) return null;
          const info = (await oe.json()) as { title?: string; author_name?: string };
          const oeTitle = String(info.title || cand.title);
          const oeAuthor = String(info.author_name || '').toLowerCase();
          const isMajorLabelChannel = CANVAS_OFFICIAL_LABEL_RE.test(oeAuthor);
          // Official movie music videos on major labels (e.g. T-Series) sometimes include "Full Song With Lyrics"
          const titleForBanCheck = isMajorLabelChannel
            ? oeTitle.replace(/\bfull\s+song\s+with\s+lyrics?\b/gi, '')
            : oeTitle;
          if (isBannedCanvasTitle(titleForBanCheck, title) || /-\s*topic$/i.test(oeAuthor)) {
            return null;
          }
          const authorMatchesArtist =
            artistTokens.length === 0 ||
            artistTokens.some((tok) => oeAuthor.includes(tok)) ||
            isMajorLabelChannel;
          if (!cand.hasCreditArtist && !authorMatchesArtist) {
            return null;
          }
          return {
            videoId: cand.videoId,
            title: oeTitle,
            durationSec: cand.durationSec,
            verifiedOfficial: authorMatchesArtist,
          };
        } catch {
          return null;
        }
      })
    );
    const valid = oembedChecks.filter(
      (x): x is { videoId: string; title: string; durationSec: number; verifiedOfficial: boolean } =>
        x !== null
    );
    const bestVerified = valid.find((v) => v.verifiedOfficial) || valid[0] || null;
    return bestVerified
      ? { videoId: bestVerified.videoId, title: bestVerified.title, durationSec: bestVerified.durationSec }
      : null;
  } catch {
    return null;
  }
}

async function getServerAppleWebToken(): Promise<string | null> {
  if (serverAppleToken && Date.now() < serverAppleToken.expiresAt) {
    return serverAppleToken.token;
  }
  try {
    const htmlResp = await fetch('https://music.apple.com/us/browse', {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(7000),
    });
    if (!htmlResp.ok) return null;
    const html = await htmlResp.text();
    const match = html.match(/src="(\/?assets\/index[^"']+\.js)"/);
    if (!match?.[1]) return null;

    const scriptPath = match[1].startsWith('/') ? match[1] : `/${match[1]}`;
    const jsResp = await fetch(`https://music.apple.com${scriptPath}`, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(9000),
    });
    if (!jsResp.ok) return null;
    const jsText = await jsResp.text();
    const jwt = jsText.match(
      /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/
    )?.[0];
    if (!jwt) return null;
    serverAppleToken = { token: jwt, expiresAt: Date.now() + 6 * 60 * 60 * 1000 };
    return jwt;
  } catch {
    return null;
  }
}

app.get('/api/canvas/apple', async (req, res) => {
  try {
    const clean = (s: string) =>
      s
        .replace(/\s*\((?:Official|Lyrics?|Audio|Video|Music Video|HD|4K|Visualizer|feat\.?|ft\.?)[^)]*\)/gi, '')
        .replace(/\s*\[(?:Official|Lyrics?|Audio|Video|Music Video|HD|4K|Visualizer)[^\]]*\]/gi, '')
        .replace(/\s*-\s*Topic$/i, '')
        .trim();

    const title = clean(String(req.query.title || '').slice(0, 120));
    const artistRaw = clean(String(req.query.artist || '').slice(0, 80));
    const artist = artistRaw.split(/[,&•·]/)[0]?.trim() || artistRaw;
    const album = clean(String(req.query.album || '').slice(0, 100));
    const rawVideoId = String(req.query.videoId || '').trim();
    const trackVideoId = /^[a-zA-Z0-9_-]{11}$/.test(rawVideoId) ? rawVideoId : null;

    if (!title) {
      res.json({
        videoUrl: null,
        portraitUrl: null,
        verticalShortId: null,
        officialVideoId: null,
        verticalTitle: null,
        loopStartSec: 32,
        loopDurationSec: 8,
        hasVertical: false,
        kind: 'none',
        source: 'none',
      });
      return;
    }

    const cacheKey = `${title.toLowerCase()}::${artist.toLowerCase()}::${trackVideoId || ''}`;
    const hit = serverAppleCanvasCache.get(cacheKey);
    if (hit && Date.now() < hit.expiresAt) {
      res.json({
        videoUrl: hit.videoUrl,
        portraitUrl: hit.portraitUrl,
        verticalShortId: hit.verticalShortId,
        officialVideoId: hit.officialVideoId,
        verticalTitle: hit.verticalTitle,
        loopStartSec: hit.loopStartSec,
        loopDurationSec: hit.loopDurationSec,
        hasVertical: hit.hasVertical,
        kind: hit.kind,
        source: hit.source,
      });
      return;
    }

    type AppleEditorialVideo = Record<string, { video?: string }>;
    type AppleAlbumItem = {
      id?: string;
      attributes?: {
        name?: string;
        artistName?: string;
        editorialVideo?: AppleEditorialVideo;
      };
    };
    type AppleSongItem = {
      attributes?: {
        name?: string;
        artistName?: string;
        albumName?: string;
        url?: string;
        editorialVideo?: AppleEditorialVideo;
      };
    };

    const fetchAppleMotion = async (): Promise<{ square: string | null; tall: string | null }> => {
      try {
        const token = await getServerAppleWebToken();
        if (!token) return { square: null, tall: null };

        const q = `${title} ${artist}`.trim();
        const appleHeaders = {
          Authorization: `Bearer ${token}`,
          Origin: 'https://music.apple.com',
          Referer: 'https://music.apple.com/',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        };

        const extractEv = (ev?: AppleEditorialVideo) => ({
          sq: ev?.motionDetailSquare?.video || ev?.motionSquareVideo1x1?.video || null,
          tl: ev?.motionDetailTall?.video || ev?.motionTallVideo3x4?.video || null,
        });

        const targetTitle = title.toLowerCase();
        const targetArtist = artist.toLowerCase();
        const targetAlbum = album.toLowerCase();
        const artistTokens = tokenizeCanvasText(artist);

        let bestSquare: string | null = null;
        let bestTall: string | null = null;
        let bestScore = 0;

        const considerCandidate = (
          ev: AppleEditorialVideo | undefined,
          name: string,
          artName: string,
          albName: string
        ) => {
          const { sq, tl } = extractEv(ev);
          if (!sq && !tl) return;
          const n = name.toLowerCase();
          const a = artName.toLowerCase();
          const al = albName.toLowerCase();

          const titleHit =
            n === targetTitle ||
            n.includes(targetTitle) ||
            targetTitle.includes(n) ||
            (Boolean(targetAlbum) && (al === targetAlbum || al.includes(targetAlbum)));
          const artistHit =
            !targetArtist ||
            a.includes(targetArtist) ||
            targetArtist.includes(a) ||
            artistTokens.some((tok) => a.includes(tok));

          // Strict verification gate: reject unrelated songs/albums
          if (!titleHit || !artistHit) return;

          let score = 0;
          if (n === targetTitle || (targetAlbum && al === targetAlbum)) score += 6;
          else score += 3;
          if (targetArtist && artistHit) score += 5;
          if (targetAlbum && (al.includes(targetAlbum) || targetAlbum.includes(al))) score += 3;
          if (tl) score += 3;
          if (sq) score += 1;
          if (score >= 8 && score > bestScore) {
            bestScore = score;
            bestSquare = sq;
            bestTall = tl;
          }
        };

        // Search BOTH India ('in') and US ('us') storefronts in parallel so regional & global hits get tall motion covers!
        const storefronts = ['in', 'us'] as const;
        const storefrontResults = await Promise.all(
          storefronts.map(async (sf) => {
            try {
              const apiResp = await fetch(
                `https://amp-api.music.apple.com/v1/catalog/${sf}/search?term=${encodeURIComponent(
                  q
                )}&types=songs,albums&limit=10&extend=editorialVideo`,
                { headers: appleHeaders, signal: AbortSignal.timeout(6500) }
              );
              if (!apiResp.ok) return { sf, songs: [] as AppleSongItem[], albums: [] as AppleAlbumItem[] };
              const data = (await apiResp.json()) as {
                results?: {
                  songs?: { data?: AppleSongItem[] };
                  albums?: { data?: AppleAlbumItem[] };
                };
              };
              return {
                sf,
                songs: data.results?.songs?.data || [],
                albums: data.results?.albums?.data || [],
              };
            } catch {
              return { sf, songs: [] as AppleSongItem[], albums: [] as AppleAlbumItem[] };
            }
          })
        );

        for (const sfRes of storefrontResults) {
          for (const s of sfRes.songs) {
            considerCandidate(
              s.attributes?.editorialVideo,
              s.attributes?.name || '',
              s.attributes?.artistName || '',
              s.attributes?.albumName || ''
            );
          }
          for (const al of sfRes.albums) {
            considerCandidate(
              al.attributes?.editorialVideo,
              al.attributes?.name || '',
              al.attributes?.artistName || '',
              al.attributes?.name || ''
            );
          }
        }

        // Batch-resolve album IDs from VERIFIED matching songs (Apple only returns editorialVideo on /albums?ids=...!)
        if (!bestTall && !bestSquare) {
          await Promise.all(
            storefrontResults.map(async (sfRes) => {
              const verifiedSongAlbumMap = new Map<
                string,
                { songName: string; artistName: string; albumName: string }
              >();
              for (const s of sfRes.songs) {
                const sName = s.attributes?.name || '';
                const sArtist = s.attributes?.artistName || '';
                const sAlbum = s.attributes?.albumName || '';
                if (!sName || isBannedCanvasTitle(sName, title)) continue;
                const n = sName.toLowerCase();
                const a = sArtist.toLowerCase();
                const titleOk =
                  n === targetTitle || n.includes(targetTitle) || targetTitle.includes(n);
                const artistOk =
                  !targetArtist ||
                  a.includes(targetArtist) ||
                  targetArtist.includes(a) ||
                  artistTokens.some((tok) => a.includes(tok));
                if (!titleOk || !artistOk) continue;
                const albId = s.attributes?.url?.match(/\/album\/[^/]+\/(\d+)/)?.[1];
                if (albId && !verifiedSongAlbumMap.has(albId)) {
                  verifiedSongAlbumMap.set(albId, {
                    songName: sName,
                    artistName: sArtist,
                    albumName: sAlbum,
                  });
                }
              }

              const directAlbumIds = sfRes.albums
                .map((al) => al.id)
                .filter((id): id is string => Boolean(id));
              const albumIds = Array.from(
                new Set([...verifiedSongAlbumMap.keys(), ...directAlbumIds])
              ).slice(0, 10);
              if (albumIds.length === 0) return;
              try {
                const batchResp = await fetch(
                  `https://amp-api.music.apple.com/v1/catalog/${sfRes.sf}/albums?ids=${albumIds.join(
                    ','
                  )}&extend=editorialVideo`,
                  { headers: appleHeaders, signal: AbortSignal.timeout(6000) }
                );
                if (batchResp.ok) {
                  const batchData = (await batchResp.json()) as { data?: AppleAlbumItem[] };
                  for (const al of batchData.data || []) {
                    const verifiedSong = al.id ? verifiedSongAlbumMap.get(al.id) : undefined;
                    if (verifiedSong) {
                      considerCandidate(
                        al.attributes?.editorialVideo,
                        verifiedSong.songName,
                        verifiedSong.artistName,
                        al.attributes?.name || verifiedSong.albumName
                      );
                    } else {
                      considerCandidate(
                        al.attributes?.editorialVideo,
                        al.attributes?.name || '',
                        al.attributes?.artistName || '',
                        al.attributes?.name || ''
                      );
                    }
                  }
                }
              } catch {
                // continue
              }
            })
          );
        }

        return { square: bestSquare, tall: bestTall };
      } catch {
        return { square: null, tall: null };
      }
    };

    // Run Tier 1 (Official 9:16 Tall Motion Canvas) + Tier 2 (Verified Official Music Video) in parallel
    const [appleMotion, officialMv] = await Promise.all([
      fetchAppleMotion(),
      searchVerifiedOfficialMusicVideo(title, artist),
    ]);

    const portraitUrl = appleMotion.tall || null;
    const videoUrl = appleMotion.square || appleMotion.tall || null;
    const officialVideoId = officialMv?.videoId || null;
    const verticalTitle = officialMv?.title || null;
    const { loopStartSec, loopDurationSec } = computeCanvasHighlightWindow(officialMv?.durationSec);

    const kind: 'official-canvas' | 'official-video-loop' | 'none' = portraitUrl
      ? 'official-canvas'
      : officialVideoId
      ? 'official-video-loop'
      : 'none';

    const hasVertical = kind !== 'none';
    const source =
      kind === 'official-canvas'
        ? 'Official Canvas'
        : kind === 'official-video-loop'
        ? 'Official Video Loop'
        : 'none';

    const result = {
      videoUrl,
      portraitUrl,
      verticalShortId: officialVideoId,
      officialVideoId,
      verticalTitle,
      loopStartSec,
      loopDurationSec,
      hasVertical,
      kind,
      source,
    };
    serverAppleCanvasCache.set(cacheKey, {
      ...result,
      expiresAt: Date.now() + 60 * 60 * 1000,
    });
    res.json(result);
  } catch {
    res.json({
      videoUrl: null,
      portraitUrl: null,
      verticalShortId: null,
      officialVideoId: null,
      verticalTitle: null,
      loopStartSec: 32,
      loopDurationSec: 8,
      hasVertical: false,
      kind: 'none',
      source: 'none',
    });
  }
});

// --- Spotify / YouTube Public Playlist Importer (BitChord Feature) ---
app.post('/api/import/playlist', async (req, res) => {
  try {
    const { url } = req.body as { url?: string };
    if (!url || typeof url !== 'string' || url.trim().length === 0) {
      res.status(400).json({ error: 'Please paste a public Spotify or YouTube playlist URL.' });
      return;
    }
    const raw = url.trim();

    // 1. Check Spotify Playlist URL strictly by regex ID extraction (zero raw URL fetch!)
    const spMatch = raw.match(/open\.spotify\.com\/playlist\/([a-zA-Z0-9]{22})/);
    if (spMatch && SPOTIFY_PLAYLIST_REGEX.test(spMatch[1])) {
      const playlistId = spMatch[1];
      const embedResp = await fetch(`https://open.spotify.com/embed/playlist/${playlistId}`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(8000),
      });
      if (!embedResp.ok) {
        res.status(404).json({ error: 'Could not read that Spotify playlist. Ensure it is public.' });
        return;
      }
      const html = await embedResp.text();
      const nextDataMatch = html.match(/<script id="__NEXT_DATA__" type="application\/json">([^<]+)<\/script>/);
      if (!nextDataMatch) {
        res.status(422).json({ error: 'Spotify playlist metadata could not be parsed.' });
        return;
      }
      const parsed = JSON.parse(nextDataMatch[1]) as {
        props?: {
          pageProps?: {
            state?: {
              data?: {
                entity?: {
                  name?: string;
                  trackList?: Array<{ title?: string; subtitle?: string; duration?: number }>;
                };
              };
            };
          };
        };
      };
      const entity = parsed.props?.pageProps?.state?.data?.entity;
      const playlistName = (entity?.name || 'Imported Spotify Mix').slice(0, 80);
      const trackList = (entity?.trackList || []).slice(0, 10);

      // Resolve tracks via YouTube Innertube in parallel (max 8 tracks for snappy response)
      const matched = await Promise.all(
        trackList.slice(0, 8).map(async (item) => {
          const queryStr = `${item.title || ''} ${item.subtitle || ''} audio`.trim();
          const yt = await searchYouTubeInnertube(queryStr, 1);
          return yt[0] ?? null;
        })
      );

      const tracks = matched.filter((x): x is YouTubeResultItem => x !== null);
      res.json({
        source: 'Spotify',
        name: playlistName,
        tracks,
      });
      return;
    }

    // 2. Check YouTube Playlist URL strictly by regex list ID extraction
    const ytMatch = raw.match(/[?&]list=([a-zA-Z0-9_-]{12,64})/);
    if (ytMatch && YT_PLAYLIST_REGEX.test(ytMatch[1])) {
      const listId = ytMatch[1];
      const resp = await fetch('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0',
        },
        body: JSON.stringify({
          context: {
            client: { clientName: 'WEB', clientVersion: '2.20240529.01.00', hl: 'en', gl: 'US' },
          },
          browseId: `VL${listId}`,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) {
        res.status(404).json({ error: 'Could not read that YouTube playlist.' });
        return;
      }
      const data = (await resp.json()) as Record<string, unknown>;
      const tracks: YouTubeResultItem[] = [];
      const seen = new Set<string>();
      const walk = (node: unknown) => {
        if (!node || typeof node !== 'object' || tracks.length >= 15) return;
        if (Array.isArray(node)) {
          for (const item of node) walk(item);
          return;
        }
        const obj = node as Record<string, unknown>;
        if (obj.playlistVideoRenderer && typeof obj.playlistVideoRenderer === 'object') {
          const pvr = obj.playlistVideoRenderer as Record<string, unknown>;
          const videoId = typeof pvr.videoId === 'string' ? pvr.videoId : '';
          if (YT_ID_REGEX.test(videoId) && !seen.has(videoId)) {
            seen.add(videoId);
            const titleObj = pvr.title as { runs?: Array<{ text?: string }> } | undefined;
            const byline = pvr.shortBylineText as { runs?: Array<{ text?: string }> } | undefined;
            const lenSec = Number(pvr.lengthSeconds) || 200;
            tracks.push({
              videoId,
              title: (titleObj?.runs?.map((r) => r.text || '').join('') || 'YouTube Track').slice(0, 120),
              artist: (byline?.runs?.[0]?.text || 'YouTube Artist').replace(/\s*-\s*Topic$/i, '').slice(0, 80),
              durationSec: lenSec,
              thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
              viewsLabel: 'YouTube Playlist',
              explicit: false,
            });
          }
        }
        for (const val of Object.values(obj)) {
          if (val && typeof val === 'object') walk(val);
        }
      };
      walk(data);
      res.json({
        source: 'YouTube',
        name: 'Imported YouTube Playlist',
        tracks,
      });
      return;
    }

    res.status(400).json({
      error: 'Please paste a valid public Spotify playlist URL (open.spotify.com/playlist/...) or YouTube playlist URL (?list=...).',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Playlist import failed.';
    res.status(502).json({ error: message });
  }
});

// --- ListenBrainz Scrobbling Proxy (BitChord & LastWave Feature) ---
app.post('/api/scrobble/listenbrainz', async (req, res) => {
  try {
    const { token, artist, track, album } = req.body as {
      token?: string;
      artist?: string;
      track?: string;
      album?: string;
    };

    if (!token || typeof token !== 'string' || !/^[a-zA-Z0-9\-]{16,128}$/.test(token.trim())) {
      res.status(400).json({ error: 'Valid ListenBrainz user token is required.' });
      return;
    }
    if (!artist || !track || typeof artist !== 'string' || typeof track !== 'string') {
      res.status(400).json({ error: 'Artist and track title are required.' });
      return;
    }

    const resp = await fetch('https://api.listenbrainz.org/1/submit-listens', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Token ${token.trim()}`,
      },
      body: JSON.stringify({
        listen_type: 'single',
        payload: [
          {
            listened_at: Math.floor(Date.now() / 1000),
            track_metadata: {
              artist_name: artist.slice(0, 120),
              track_name: track.slice(0, 120),
              release_name: (album || '').slice(0, 120),
              additional_info: { media_player: 'APU Music' },
            },
          },
        ],
      }),
      signal: AbortSignal.timeout(6000),
    });

    if (!resp.ok) {
      res.status(resp.status).json({ error: `ListenBrainz rejected scrobble (${resp.status}). Verify your token.` });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Scrobble submission failed.';
    res.status(502).json({ error: message });
  }
});

// --- Gemini AI Routes (Mood Playlists, Voice Search, Fallback Lyrics) ---
app.post('/api/ai/mood-playlist', async (req, res) => {
  try {
    const { moodPrompt, catalog } = req.body as {
      moodPrompt?: string;
      catalog?: Array<{
        id: string;
        title: string;
        artist: string;
        album: string;
        genre: string;
        mood: string;
        bpm: number;
        energy: number;
      }>;
    };

    if (!moodPrompt || typeof moodPrompt !== 'string' || moodPrompt.trim().length === 0) {
      res.status(400).json({ error: 'Please enter a mood or vibe description.' });
      return;
    }

    if (!Array.isArray(catalog) || catalog.length === 0) {
      res.status(400).json({ error: 'Music catalog is empty.' });
      return;
    }

    const ai = getAiClient();
    const safeCatalog = catalog.slice(0, 40).map((t) => ({
      id: String(t.id),
      title: String(t.title),
      artist: String(t.artist),
      genre: String(t.genre),
      mood: String(t.mood),
      bpm: Number(t.bpm) || 100,
      energy: Number(t.energy) || 0.5,
    }));

    const response = await generateGeminiWithRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Curate a personalized music playlist for the listener mood: "${moodPrompt.trim().slice(0, 200)}".
Available tracks in the APU Music library:
${JSON.stringify(safeCatalog, null, 2)}

Select between 4 and 7 track IDs from the provided catalog in the best listening flow order. Choose one recommended EQ preset from: "Flat Reference", "Sony WH-1000XM5", "AirPods Pro 2", "Sennheiser HD 650", "Warm Vinyl", "Deep Bass", "Studio Vocal", "Late Night". Pick an editorial hex accent color matching the mood.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are an audiophile music curator for APU Music. Only return valid track IDs that exist verbatim in the provided catalog. Keep titles evocative and concise.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING, description: 'Short evocative playlist title (2-5 words).' },
              description: { type: Type.STRING, description: 'One concise sentence explaining the sonic arc.' },
              mood: { type: Type.STRING, description: 'Short 1-2 word mood label.' },
              accentColor: { type: Type.STRING, description: 'Hex color string like #d97706 or #3b82f6.' },
              recommendedEqPreset: { type: Type.STRING, description: 'One of the listed EQ presets.' },
              trackIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Ordered array of matching track IDs from the catalog.',
              },
            },
            required: ['name', 'description', 'mood', 'accentColor', 'recommendedEqPreset', 'trackIds'],
          },
        },
      })
    );

    const parsed = parseJsonSafe(response.text);
    const validIds = new Set(safeCatalog.map((t) => t.id));
    const filteredTrackIds = Array.isArray(parsed.trackIds)
      ? parsed.trackIds.filter((id: unknown): id is string => typeof id === 'string' && validIds.has(id))
      : [];

    res.json({
      name: typeof parsed.name === 'string' ? parsed.name.slice(0, 80) : 'Custom Mood Mix',
      description: typeof parsed.description === 'string' ? parsed.description.slice(0, 240) : 'Curated sequence for your current atmosphere.',
      mood: typeof parsed.mood === 'string' ? parsed.mood.slice(0, 40) : moodPrompt.slice(0, 32),
      accentColor: typeof parsed.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.accentColor) ? parsed.accentColor : '#d97706',
      recommendedEqPreset: typeof parsed.recommendedEqPreset === 'string' ? parsed.recommendedEqPreset : 'Flat Reference',
      trackIds: filteredTrackIds.length > 0 ? filteredTrackIds : safeCatalog.slice(0, 5).map((t) => t.id),
    });
  } catch (error) {
    const formatted = formatGeminiError(error, 'Failed to generate mood playlist.');
    console.error('Mood playlist API error:', formatted.message);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/ai/voice-search', async (req, res) => {
  try {
    const { transcript, catalog } = req.body as {
      transcript?: string;
      catalog?: Array<{
        id: string;
        title: string;
        artist: string;
        album: string;
        genre: string;
        mood: string;
      }>;
    };

    if (!transcript || typeof transcript !== 'string' || transcript.trim().length === 0) {
      res.status(400).json({ error: 'Voice transcript is required.' });
      return;
    }

    const ai = getAiClient();
    const safeCatalog = (Array.isArray(catalog) ? catalog : []).slice(0, 40).map((t) => ({
      id: String(t.id),
      title: String(t.title),
      artist: String(t.artist),
      album: String(t.album),
      genre: String(t.genre),
      mood: String(t.mood),
    }));

    const response = await generateGeminiWithRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Analyze this voice command or natural-language song search for APU Music: "${transcript.trim().slice(0, 220)}"
Available library tracks:
${JSON.stringify(safeCatalog, null, 2)}

Determine the best action from:
- "play" (resume playback)
- "pause" (pause playback)
- "next" (skip to next track)
- "previous" (go to previous track)
- "volume_up" / "volume_down" / "mute"
- "offline_on" / "offline_off"
- "theme_dark" / "theme_light"
- "sleep_timer" (set sleepMinutes to requested number of minutes)
- "open_eq" / "open_lyrics" / "open_jam" / "open_youtube"
- "youtube_search" (when user asks to stream/search a real song or artist from YouTube; set moodQuery to the YouTube search query)
- "generate_mood" (when user asks to make a mood playlist; set moodQuery)
- "play_track" (when user wants to play a specific song from the library; include top matching trackIds)
- "search" (when user wants to discover matching songs; include ranked trackIds)`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are the hands-free voice command interpreter for APU Music. Only return track IDs that exist verbatim in the provided catalog. If the user names a real-world artist or song not in the catalog, choose "youtube_search" and put the song/artist in moodQuery.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              action: { type: Type.STRING, description: 'Exact action identifier from the allowed list.' },
              trackIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Ranked matching track IDs from the catalog.',
              },
              sleepMinutes: { type: Type.INTEGER, description: 'Minutes for sleep timer when action is sleep_timer, else 0.' },
              moodQuery: { type: Type.STRING, description: 'Mood or YouTube search query when applicable.' },
              confirmation: { type: Type.STRING, description: 'Short natural confirmation message for the user.' },
            },
            required: ['action', 'trackIds', 'sleepMinutes', 'moodQuery', 'confirmation'],
          },
        },
      })
    );

    const parsed = parseJsonSafe(response.text);
    const validIds = new Set(safeCatalog.map((t) => t.id));
    const filteredTrackIds = Array.isArray(parsed.trackIds)
      ? parsed.trackIds.filter((id: unknown): id is string => typeof id === 'string' && validIds.has(id))
      : [];

    res.json({
      action: typeof parsed.action === 'string' ? parsed.action : 'search',
      trackIds: filteredTrackIds,
      sleepMinutes: typeof parsed.sleepMinutes === 'number' ? Math.max(0, Math.min(240, parsed.sleepMinutes)) : 0,
      moodQuery: typeof parsed.moodQuery === 'string' ? parsed.moodQuery.slice(0, 120) : '',
      confirmation: typeof parsed.confirmation === 'string' ? parsed.confirmation.slice(0, 160) : 'Command processed.',
    });
  } catch (error) {
    const formatted = formatGeminiError(error, 'Voice search failed.');
    console.error('Voice search API error:', formatted.message);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/ai/lyrics', async (req, res) => {
  try {
    const { title, artist, duration } = req.body as { title?: string; artist?: string; duration?: number };
    if (!title || typeof title !== 'string') {
      res.status(400).json({ error: 'Track title is required.' });
      return;
    }
    const ai = getAiClient();
    const dur = Math.max(30, Math.min(600, Number(duration) || 180));
    const response = await generateGeminiWithRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Write an original set of 10 synced lyrical lines for an imported track titled "${title.slice(0, 100)}" by "${(artist || 'Independent Artist').slice(0, 80)}" lasting ${Math.round(dur)} seconds. Spread timestamps evenly between 4 seconds and ${Math.round(dur - 8)} seconds.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              lines: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    time: { type: Type.NUMBER },
                    text: { type: Type.STRING },
                  },
                  required: ['time', 'text'],
                },
              },
            },
            required: ['lines'],
          },
        },
      })
    );
    const parsed = parseJsonSafe(response.text);
    res.json({ lines: Array.isArray(parsed.lines) ? parsed.lines : [] });
  } catch (error) {
    const formatted = formatGeminiError(error, 'Could not generate lyrics.');
    console.error('Lyrics API error:', formatted.message);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// --- Shazam-Style Song & Hum Recognizer (Multimodal Gemini Audio + Live YouTube Music Match) ---
app.post('/api/ai/recognize-song', async (req, res) => {
  try {
    const { audioBase64, mimeType, spokenHint } = req.body as {
      audioBase64?: string;
      mimeType?: string;
      spokenHint?: string;
    };

    const cleanHint = typeof spokenHint === 'string' ? spokenHint.trim().slice(0, 260) : '';
    const hasAudio =
      typeof audioBase64 === 'string' && audioBase64.trim().length > 100 && audioBase64.length < 5_500_000;

    if (!hasAudio && !cleanHint) {
      res.status(400).json({ error: 'Please record audio, hum a tune, or type a lyric snippet.' });
      return;
    }

    const ai = getAiClient();
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

    if (hasAudio && audioBase64) {
      const safeMime =
        typeof mimeType === 'string' && /^audio\/[a-z0-9.+-]+$/i.test(mimeType.split(';')[0] || '')
          ? mimeType.split(';')[0]
          : 'audio/webm';
      parts.push({
        inlineData: {
          mimeType: safeMime,
          data: audioBase64.replace(/^data:[^,]+,/, '').trim(),
        },
      });
    }

    parts.push({
      text: `You are an expert music identification engine (Shazam & Hum-to-Search specialist covering Indian Bollywood, Punjabi, Bengali, Tamil, Telugu, K-Pop, and Global music).
Listen carefully to the audio clip (which may be a song playing on speakers, someone singing, or someone humming a melody)${
        cleanHint ? ` and also consider this lyric/melody hint: "${cleanHint}"` : ''
      }.
Identify the most likely song and artist. If the audio is silent or unidentifiable, set confidence to "low" and suggest the closest plausible query or empty title.
Return strict JSON with title, artist, album, confidence ("high" | "medium" | "low"), reason (short 1-sentence note on what you heard), and searchQuery (clean YouTube Music search query like "Title Artist").`,
    });

    const response = await generateGeminiWithRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              artist: { type: Type.STRING },
              album: { type: Type.STRING },
              confidence: { type: Type.STRING },
              reason: { type: Type.STRING },
              searchQuery: { type: Type.STRING },
            },
            required: ['title', 'artist', 'confidence', 'reason', 'searchQuery'],
          },
        },
      })
    );

    const parsed = parseJsonSafe(response.text);
    const title = String(parsed.title || '').trim();
    const artist = String(parsed.artist || '').trim();
    const album = String(parsed.album || '').trim();
    const confidence = String(parsed.confidence || 'medium').toLowerCase();
    const reason = String(parsed.reason || '').trim();
    const searchQuery = String(parsed.searchQuery || `${title} ${artist}` || cleanHint).trim();

    let matches: YouTubeResultItem[] = [];
    if (searchQuery.length >= 2) {
      try {
        const structured = await searchYouTubeMusicStructured(searchQuery, 'songs');
        matches = (structured.songs.length > 0 ? structured.songs : structured.results).slice(0, 5);
        if (matches.length === 0) {
          matches = (await searchYouTubeInnertube(searchQuery, 5)).slice(0, 5);
        }
      } catch {
        matches = [];
      }
    }

    res.json({
      recognized: Boolean(title || matches.length > 0),
      title: title || matches[0]?.title || '',
      artist: artist || matches[0]?.artist || '',
      album,
      confidence,
      reason,
      searchQuery,
      matches,
    });
  } catch (error) {
    const cleanHint = String((req.body as { spokenHint?: string } | undefined)?.spokenHint || '').trim();
    if (cleanHint.length >= 2) {
      try {
        const structured = await searchYouTubeMusicStructured(cleanHint, 'songs');
        let matches = (structured.songs.length > 0 ? structured.songs : structured.results).slice(0, 5);
        if (matches.length === 0) {
          matches = (await searchYouTubeInnertube(cleanHint, 5)).slice(0, 5);
        }
        if (matches.length > 0) {
          res.json({
            recognized: true,
            title: matches[0].title,
            artist: matches[0].artist,
            album: matches[0].album || '',
            confidence: 'medium',
            reason: 'Matched directly from your lyric/melody hint.',
            searchQuery: cleanHint,
            matches,
          });
          return;
        }
      } catch {
        // fall through to formatted error
      }
    }
    const formatted = formatGeminiError(error, 'Could not recognize song right now.');
    console.error('Recognize song API error:', formatted.message);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// --- Live Lyrics Translation & Phonetic Romanization (with 24h In-Memory Cache) ---
const serverLyricsTranslationCache = new Map<string, { translated: string[]; expiresAt: number }>();

const LYRIC_TARGET_LABELS: Record<string, string> = {
  romanize: 'Phonetic Romanization (Latin alphabet transliteration so anyone can sing along naturally; keep already-English lines clean and unchanged)',
  en: 'Natural, poetic English translation',
  hi: 'Natural Hindi (Devanagari) translation',
  bn: 'Natural Bengali (বাংলা) translation',
  es: 'Natural Spanish translation',
  ko: 'Natural Korean translation',
  ja: 'Natural Japanese translation',
};

async function fallbackTranslateLyrics(lines: string[], mode: string): Promise<string[]> {
  const tl = mode === 'romanize' ? 'en' : mode;
  const out: string[] = new Array(lines.length).fill('');
  // Batch in chunks of 18 lines joined by newline so line alignment stays exact
  const CHUNK_SIZE = 18;
  for (let start = 0; start < lines.length; start += CHUNK_SIZE) {
    const slice = lines.slice(start, start + CHUNK_SIZE);
    const nonEmpty = slice.map((s) => s.trim() || '—');
    const joined = nonEmpty.join('\n');
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
        tl
      )}&dt=t&dt=rm&q=${encodeURIComponent(joined)}`;
      const r = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(7000),
      });
      if (!r.ok) continue;
      const data = (await r.json()) as unknown[];
      const sentences = Array.isArray(data?.[0]) ? (data[0] as unknown[][]) : [];
      if (mode === 'romanize') {
        // Google returns full source transliteration in the final tuple element [3]
        const romanPieces = sentences
          .map((seg) => (typeof seg?.[3] === 'string' && seg[3].trim() ? seg[3] : ''))
          .filter(Boolean);
        const romanJoined = romanPieces.join('');
        const splitRoman = romanJoined ? romanJoined.split('\n') : [];
        for (let i = 0; i < slice.length; i++) {
          const orig = slice[i].trim();
          out[start + i] = orig ? (splitRoman[i]?.trim() || orig) : '';
        }
      } else {
        const transJoined = sentences
          .map((seg) => (typeof seg?.[0] === 'string' ? seg[0] : ''))
          .join('');
        const splitTrans = transJoined.split('\n');
        for (let i = 0; i < slice.length; i++) {
          const orig = slice[i].trim();
          out[start + i] = orig ? (splitTrans[i]?.trim() || orig) : '';
        }
      }
    } catch {
      for (let i = 0; i < slice.length; i++) {
        out[start + i] = slice[i];
      }
    }
  }
  return out;
}

app.post('/api/ai/translate-lyrics', async (req, res) => {
  try {
    const { lines, targetMode, title, artist } = req.body as {
      lines?: string[];
      targetMode?: string;
      title?: string;
      artist?: string;
    };

    if (!Array.isArray(lines) || lines.length === 0) {
      res.status(400).json({ error: 'Lyrics lines are required.' });
      return;
    }

    const mode = String(targetMode || 'romanize').toLowerCase();
    const targetDesc = LYRIC_TARGET_LABELS[mode] || LYRIC_TARGET_LABELS.en;
    const clipped = lines.slice(0, 140).map((l) => String(l || '').slice(0, 220));
    const cacheKey = `${mode}::${String(title || '').toLowerCase()}::${clipped.length}::${clipped[0] || ''}::${clipped[clipped.length - 1] || ''}`;

    const hit = serverLyricsTranslationCache.get(cacheKey);
    if (hit && Date.now() < hit.expiresAt) {
      res.json({ translated: hit.translated, targetMode: mode, cached: true });
      return;
    }

    let translated: string[] = [];
    try {
      const ai = getAiClient();
      const numbered = clipped.map((l, idx) => `${idx}: ${l}`).join('\n');

      const response = await generateGeminiWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Song: "${String(title || '').slice(0, 100)}" by "${String(artist || '').slice(0, 80)}".
Task: Produce ${targetDesc} for EVERY numbered lyric line below.
CRITICAL: Return a JSON array "translated" with EXACTLY ${clipped.length} strings, one for each input index 0..${clipped.length - 1} in exact order. For blank or musical-symbol lines, return an empty string "".

Lines:
${numbered}`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                translated: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['translated'],
            },
          },
        })
      );

      const parsed = parseJsonSafe(response.text);
      const rawArr = Array.isArray(parsed.translated) ? (parsed.translated as string[]) : [];
      translated = clipped.map((_, i) => String(rawArr[i] || '').trim());
    } catch {
      translated = await fallbackTranslateLyrics(clipped, mode);
    }

    serverLyricsTranslationCache.set(cacheKey, {
      translated,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
    });

    res.json({ translated, targetMode: mode, cached: false });
  } catch (error) {
    const formatted = formatGeminiError(error, 'Could not translate lyrics right now.');
    console.error('Translate lyrics API error:', formatted.message);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`APU Music server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
