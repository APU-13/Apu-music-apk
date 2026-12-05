import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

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
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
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
  endpoint: 'search' | 'browse',
  bodyPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const resp = await fetch(`https://music.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, {
    method: 'POST',
    headers: YT_MUSIC_HEADERS,
    body: JSON.stringify({
      context: YT_MUSIC_CONTEXT,
      ...bodyPayload,
    }),
    signal: AbortSignal.timeout(9000),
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
            if (!seenQuick.has(parsed.videoId) && quickPicks.length < 16) {
              seenQuick.add(parsed.videoId);
              quickPicks.push(parsed);
            }
          }
        }
        if (shelfSongs.length > 0) {
          shelves.push({ title, kind: 'songs', songs: shelfSongs.slice(0, 16) });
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

    // If FEmusic_home didn't return enough Quick Picks songs, fetch official trending songs cleanly
    if (quickPicks.length < 8) {
      const trending = await searchYouTubeMusicStructured(
        params ? 'chill hits official audio' : 'top global hits 2025',
        'songs'
      ).catch(() => null);
      if (trending?.songs) {
        for (const s of trending.songs) {
          if (!seenQuick.has(s.videoId) && quickPicks.length < 16) {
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

// --- BitChord Apple Music Motion Artwork (Animated Album Cover HLS .m3u8) ---
let serverAppleToken: { token: string; expiresAt: number } | null = null;
const serverAppleCanvasCache = new Map<
  string,
  { videoUrl: string | null; portraitUrl: string | null; source: string; expiresAt: number }
>();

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
    const match = html.match(/<script[^>]+src="(\/assets\/index[^"]+\.js)"/);
    if (!match?.[1]) return null;

    const jsResp = await fetch(`https://music.apple.com${match[1]}`, {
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

    if (!title) {
      res.json({ videoUrl: null, portraitUrl: null, source: 'none' });
      return;
    }

    const cacheKey = `${title.toLowerCase()}::${artist.toLowerCase()}`;
    const hit = serverAppleCanvasCache.get(cacheKey);
    if (hit && Date.now() < hit.expiresAt) {
      res.json({ videoUrl: hit.videoUrl, portraitUrl: hit.portraitUrl, source: hit.source });
      return;
    }

    const token = await getServerAppleWebToken();
    if (!token) {
      res.json({ videoUrl: null, portraitUrl: null, source: 'none' });
      return;
    }

    const q = `${title} ${artist}`.trim();
    const appleHeaders = {
      Authorization: `Bearer ${token}`,
      Origin: 'https://music.apple.com',
      Referer: 'https://music.apple.com/',
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    };

    const apiResp = await fetch(
      `https://amp-api.music.apple.com/v1/catalog/us/search?term=${encodeURIComponent(
        q
      )}&types=songs,albums&limit=8&extend=editorialVideo`,
      { headers: appleHeaders, signal: AbortSignal.timeout(7000) }
    );

    if (!apiResp.ok) {
      res.json({ videoUrl: null, portraitUrl: null, source: 'none' });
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

    const data = (await apiResp.json()) as {
      results?: {
        songs?: { data?: AppleSongItem[] };
        albums?: { data?: AppleAlbumItem[] };
      };
    };

    const extractEv = (ev?: AppleEditorialVideo) => ({
      sq: ev?.motionDetailSquare?.video || ev?.motionSquareVideo1x1?.video || null,
      tl: ev?.motionDetailTall?.video || ev?.motionTallVideo3x4?.video || null,
    });

    const songs = data.results?.songs?.data || [];
    const albums = data.results?.albums?.data || [];
    const targetTitle = title.toLowerCase();
    const targetArtist = artist.toLowerCase();
    const targetAlbum = album.toLowerCase();

    let bestSquare: string | null = null;
    let bestTall: string | null = null;
    let bestScore = -1;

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
      let score = 0;
      if (n === targetTitle || al === targetAlbum) score += 5;
      else if (n.includes(targetTitle) || targetTitle.includes(n)) score += 3;
      if (targetArtist && (a.includes(targetArtist) || targetArtist.includes(a))) score += 4;
      if (targetAlbum && (al.includes(targetAlbum) || targetAlbum.includes(al))) score += 3;
      if (sq) score += 1;
      if (score > bestScore) {
        bestScore = score;
        bestSquare = sq;
        bestTall = tl;
      }
    };

    for (const s of songs) {
      considerCandidate(
        s.attributes?.editorialVideo,
        s.attributes?.name || '',
        s.attributes?.artistName || '',
        s.attributes?.albumName || ''
      );
    }
    for (const al of albums) {
      considerCandidate(
        al.attributes?.editorialVideo,
        al.attributes?.name || '',
        al.attributes?.artistName || '',
        al.attributes?.name || ''
      );
    }

    // If search results didn't inline album editorialVideo, batch-resolve the song's album IDs in 1 call
    if (!bestSquare && !bestTall) {
      const albumIds = Array.from(
        new Set(
          songs
            .map((s) => s.attributes?.url?.match(/\/album\/[^/]+\/(\d+)/)?.[1])
            .filter((id): id is string => Boolean(id))
        )
      ).slice(0, 5);

      if (albumIds.length > 0) {
        const batchResp = await fetch(
          `https://amp-api.music.apple.com/v1/catalog/us/albums?ids=${albumIds.join(',')}&extend=editorialVideo`,
          { headers: appleHeaders, signal: AbortSignal.timeout(6000) }
        );
        if (batchResp.ok) {
          const batchData = (await batchResp.json()) as { data?: AppleAlbumItem[] };
          for (const al of batchData.data || []) {
            considerCandidate(
              al.attributes?.editorialVideo,
              al.attributes?.name || '',
              al.attributes?.artistName || '',
              al.attributes?.name || ''
            );
          }
        }
      }
    }

    const result = {
      videoUrl: bestSquare || bestTall,
      portraitUrl: bestTall || bestSquare,
      source: bestSquare || bestTall ? 'Apple Music Motion' : 'none',
    };
    serverAppleCanvasCache.set(cacheKey, {
      ...result,
      expiresAt: Date.now() + 60 * 60 * 1000,
    });
    res.json(result);
  } catch {
    res.json({ videoUrl: null, portraitUrl: null, source: 'none' });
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

    const response = await ai.models.generateContent({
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
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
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
    const message = error instanceof Error ? error.message : 'Failed to generate mood playlist.';
    console.error('Mood playlist API error:', message);
    res.status(500).json({ error: message });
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

    const response = await ai.models.generateContent({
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
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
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
    const message = error instanceof Error ? error.message : 'Voice search failed.';
    console.error('Voice search API error:', message);
    res.status(500).json({ error: message });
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
    const response = await ai.models.generateContent({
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
    });
    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json({ lines: Array.isArray(parsed.lines) ? parsed.lines : [] });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not generate lyrics.';
    console.error('Lyrics API error:', message);
    res.status(500).json({ error: message });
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
