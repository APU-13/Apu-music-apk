/**
 * Direct On-Device YouTube Music InnerTube + LRCLIB + ListenBrainz Client.
 * Runs inside the standalone Android APK using Native OkHttp (ApuNative.httpRequest),
 * eliminating all external proxy server dependencies, CORS issues, and IAP redirects,
 * while automatically carrying the user's real signed-in Google / YouTube Music cookies!
 */

export interface NativeHttpOptions {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  useYouTubeAuth?: boolean;
}

export interface NativeHttpResponse {
  status: number;
  body: string;
}

export type NativeHttpTransport = (
  url: string,
  options?: NativeHttpOptions
) => Promise<NativeHttpResponse>;

const YT_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

const YT_MUSIC_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json',
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Origin: 'https://music.youtube.com',
  Referer: 'https://music.youtube.com/',
  'Accept-Language': 'en-US,en;q=0.9',
};

const YT_MUSIC_CONTEXT = {
  client: {
    clientName: 'WEB_REMIX',
    clientVersion: '1.20250115.01.00',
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

export interface YtSongItem {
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

export interface YtArtistItem {
  browseId: string;
  name: string;
  subscribers: string;
  thumbnail: string;
}

export interface YtAlbumItem {
  browseId: string;
  title: string;
  artist: string;
  year: string;
  kind: string;
  thumbnail: string;
}

export interface YtTopResult {
  type: 'artist' | 'song' | 'album' | 'video' | 'playlist';
  title: string;
  subtitle: string;
  thumbnail: string;
  browseId?: string;
  videoId?: string;
  artist?: string;
  album?: string;
  durationSec?: number;
  topSongs?: YtSongItem[];
}

export interface YtHomeCard {
  id: string;
  title: string;
  subtitle: string;
  thumbnail: string;
  videoId?: string;
  browseId?: string;
  playlistId?: string;
  kind: 'song' | 'album' | 'playlist' | 'artist' | 'video';
}

export interface YtHomeShelf {
  title: string;
  kind: 'songs' | 'cards';
  songs?: YtSongItem[];
  cards?: YtHomeCard[];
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

function upscaleThumb(url: string | undefined, isArtist = false): string {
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
  const rec = thumbObj as
    | {
        musicThumbnailRenderer?: { thumbnail?: { thumbnails?: Array<{ url?: string }> } };
        thumbnail?: { thumbnails?: Array<{ url?: string }> };
        thumbnails?: Array<{ url?: string }>;
      }
    | undefined;
  const list =
    rec?.musicThumbnailRenderer?.thumbnail?.thumbnails ||
    rec?.thumbnail?.thumbnails ||
    rec?.thumbnails ||
    [];
  const raw = list.length > 0 ? list[list.length - 1]?.url || '' : '';
  return upscaleThumb(raw, isArtist);
}

function getBrowsePageType(navEndpoint: unknown): string {
  const nav = navEndpoint as
    | {
        browseEndpoint?: {
          browseEndpointContextSupportedConfigs?: {
            browseEndpointContextMusicConfig?: { pageType?: string };
          };
        };
      }
    | undefined;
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

  const overlay = m.overlay as
    | {
        musicItemThumbnailOverlayRenderer?: {
          content?: {
            musicPlayButtonRenderer?: {
              playNavigationEndpoint?: { watchEndpoint?: { videoId?: string } };
            };
          };
        };
      }
    | undefined;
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
): YtSongItem | null {
  const videoId = getResponsiveVideoId(m);
  if (!videoId) return null;

  const flexCols = Array.isArray(m.flexColumns)
    ? (m.flexColumns as Array<Record<string, unknown>>)
    : [];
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

async function callInnertube(
  transport: NativeHttpTransport,
  endpoint: string,
  payload: Record<string, unknown>,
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
  const res = await transport(`https://music.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, {
    method: 'POST',
    headers: YT_MUSIC_HEADERS,
    body: JSON.stringify({
      context: ctx,
      ...payload,
    }),
    useYouTubeAuth: true,
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`YouTube Music ${endpoint} returned HTTP ${res.status}`);
  }
  return JSON.parse(res.body) as Record<string, unknown>;
}

export async function directSearchYouTubeMusic(
  transport: NativeHttpTransport,
  queryText: string,
  filter = 'all'
) {
  const safeQuery = queryText.trim().slice(0, 120);
  const songs: YtSongItem[] = [];
  const videos: YtSongItem[] = [];
  const artists: YtArtistItem[] = [];
  const albums: YtAlbumItem[] = [];
  let topResult: YtTopResult | null = null;

  const seenSongs = new Set<string>();
  const seenVideos = new Set<string>();
  const seenArtists = new Set<string>();
  const seenAlbums = new Set<string>();

  const pushSong = (s: YtSongItem | null) => {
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

  const pushArtist = (a: YtArtistItem) => {
    if (!a.browseId || !a.name || seenArtists.has(a.browseId)) return;
    seenArtists.add(a.browseId);
    artists.push(a);
  };

  const pushAlbum = (al: YtAlbumItem) => {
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
      if (forceMode === 'videos') parsed.isVideo = true;
      else if (forceMode === 'songs') parsed.isVideo = false;
      pushSong(parsed);
    }
  };

  if (filter !== 'all' && YT_MUSIC_FILTER_PARAMS[filter]) {
    const filteredData = await callInnertube(transport, 'search', {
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
      filter,
    };
  }

  const [mainData, songsData] = await Promise.all([
    callInnertube(transport, 'search', { query: safeQuery }),
    callInnertube(transport, 'search', {
      query: safeQuery,
      params: YT_MUSIC_FILTER_PARAMS.songs,
    }).catch(() => null),
  ]);

  const mainSecs = extractSectionsFromSearch(mainData);
  for (const sec of mainSecs) {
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

      let type: YtTopResult['type'] = 'song';
      if (pageType === 'MUSIC_PAGE_TYPE_ARTIST' || /^artist$/i.test(subParts[0] || '')) type = 'artist';
      else if (pageType === 'MUSIC_PAGE_TYPE_ALBUM' || /^(album|single|ep)$/i.test(subParts[0] || ''))
        type = 'album';
      else if (pageType === 'MUSIC_PAGE_TYPE_PLAYLIST' || /^playlist$/i.test(subParts[0] || ''))
        type = 'playlist';
      else if (/^video$/i.test(subParts[0] || '')) type = 'video';

      const cardThumb = getLastThumbUrl(card.thumbnail, type === 'artist');
      const nestedTopSongs: YtSongItem[] = [];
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
        pushSong({
          videoId: watchVid,
          title: cardTitle.slice(0, 120),
          artist: (descriptive[0] || 'YouTube Music').slice(0, 90),
          album: (descriptive[1] || 'YouTube Music').slice(0, 90),
          durationSec: durToken ? parseDurationToSeconds(durToken) : 210,
          thumbnail: cardThumb || `https://i.ytimg.com/vi/${watchVid}/hqdefault.jpg`,
          viewsLabel: subParts.find(isViewsOrPlaysToken) || 'YouTube Music',
          explicit: false,
          isVideo: type === 'video',
        });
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
    filter,
  };
}

export async function directFetchHome(transport: NativeHttpTransport, params = '') {
  const payload: Record<string, unknown> = { browseId: 'FEmusic_home' };
  if (params) payload.params = params;
  const data = await callInnertube(transport, 'browse', payload);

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

  const shelves: YtHomeShelf[] = [];
  const quickPicks: YtSongItem[] = [];
  const seenQuick = new Set<string>();

  for (const sec of slr?.contents || []) {
    const car = sec.musicCarouselShelfRenderer as
      | {
          header?: { musicCarouselShelfBasicHeaderRenderer?: { title?: unknown } };
          contents?: Array<Record<string, unknown>>;
        }
      | undefined;
    if (!car || !Array.isArray(car.contents) || car.contents.length === 0) continue;

    const title = runsToText(car.header?.musicCarouselShelfBasicHeaderRenderer?.title) || 'Recommended';
    const first = car.contents[0];

    if (first?.musicResponsiveListItemRenderer) {
      const shelfSongs: YtSongItem[] = [];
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
      const cards: YtHomeCard[] = [];
      for (const item of car.contents) {
        const m = item.musicTwoRowItemRenderer as Record<string, unknown> | undefined;
        if (!m) continue;
        const cTitle = runsToText(m.title);
        const cSub = runsToText(m.subtitle);
        if (!cTitle) continue;
        const nav = m.navigationEndpoint as
          | {
              watchEndpoint?: { videoId?: string; playlistId?: string };
              browseEndpoint?: { browseId?: string };
            }
          | undefined;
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

        let kind: YtHomeCard['kind'] = 'playlist';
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

  if (quickPicks.length < 18) {
    const trending = await directSearchYouTubeMusic(
      transport,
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

  return { chips, quickPicks, shelves };
}

export async function directFetchExplore(transport: NativeHttpTransport) {
  const data = await callInnertube(transport, 'browse', { browseId: 'FEmusic_moods_and_genres' });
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
    const grid = sec.gridRenderer as
      | {
          header?: { gridHeaderRenderer?: { title?: unknown } };
          items?: Array<Record<string, unknown>>;
        }
      | undefined;
    if (!grid?.items) continue;
    const groupTitle = runsToText(grid.header?.gridHeaderRenderer?.title) || 'Explore';
    const items: Array<{ title: string; params: string; colorHex: string }> = [];
    for (const it of grid.items) {
      const btn = it.musicNavigationButtonRenderer as
        | {
            buttonText?: unknown;
            solid?: { leftStripeColor?: number };
            clickCommand?: { browseEndpoint?: { params?: string } };
          }
        | undefined;
      if (!btn) continue;
      const label = runsToText(btn.buttonText);
      const params = btn.clickCommand?.browseEndpoint?.params || '';
      const stripe = btn.solid?.leftStripeColor;
      const colorHex =
        typeof stripe === 'number'
          ? `#${(stripe & 0xffffff).toString(16).padStart(6, '0')}`
          : '#fa2d48';
      if (label) items.push({ title: label, params, colorHex });
    }
    if (items.length > 0) groups.push({ title: groupTitle, items });
  }

  return { groups };
}

export async function directFetchMoodCategory(
  transport: NativeHttpTransport,
  params: string,
  title: string
) {
  const songs: YtSongItem[] = [];
  const cards: YtHomeCard[] = [];
  const seenIds = new Set<string>();

  if (params) {
    const data = await callInnertube(transport, 'browse', {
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

  const songRes = await directSearchYouTubeMusic(transport, `${title} music`, 'songs').catch(() => null);
  if (songRes?.songs) {
    for (const s of songRes.songs) {
      if (!seenIds.has(s.videoId)) {
        seenIds.add(s.videoId);
        songs.push(s);
      }
    }
  }

  return { title, cards: cards.slice(0, 20), songs: songs.slice(0, 20) };
}

export async function directFetchBrowse(transport: NativeHttpTransport, browseId: string) {
  const data = await callInnertube(transport, 'browse', { browseId });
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

  const twoCol = data.contents as {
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
  };

  const primaryTabs =
    twoCol?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer
      ?.contents || [];
  for (const sec of primaryTabs) {
    const rh = sec.musicResponsiveHeaderRenderer as Record<string, unknown> | undefined;
    if (rh) {
      if (!title || title === 'YouTube Music') title = runsToText(rh.title) || title;
      if (!subtitle) subtitle = runsToText(rh.subtitle) || runsToText(rh.straplineTextOne) || '';
      if (!thumbnail) thumbnail = getLastThumbUrl(rh.thumbnail, kind === 'artist');
    }
  }

  const sections: Array<Record<string, unknown>> = [
    ...(twoCol?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content
      ?.sectionListRenderer?.contents || []),
    ...(twoCol?.twoColumnBrowseResultsRenderer?.secondaryContents?.sectionListRenderer?.contents ||
      []),
  ];

  const tracks: YtSongItem[] = [];
  const albums: YtAlbumItem[] = [];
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

    const car = sec.musicCarouselShelfRenderer as
      | {
          header?: { musicCarouselShelfBasicHeaderRenderer?: { title?: unknown } };
          contents?: Array<Record<string, unknown>>;
        }
      | undefined;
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

  if (kind === 'artist' && tracks.length < 12 && title && title !== 'YouTube Music') {
    const more = await directSearchYouTubeMusic(transport, title, 'songs').catch(() => null);
    if (more?.songs) {
      for (const s of more.songs) {
        if (!seenTrackIds.has(s.videoId) && tracks.length < 20) {
          seenTrackIds.add(s.videoId);
          tracks.push(s);
        }
      }
    }
  }

  return {
    browseId,
    kind,
    title,
    subtitle,
    thumbnail,
    tracks: tracks.slice(0, 40),
    albums: albums.slice(0, 12),
  };
}

export async function directFetchSuggest(transport: NativeHttpTransport, q: string) {
  const safe = q.trim().slice(0, 80);
  if (!safe) return { suggestions: [] };
  const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(safe)}`;
  const res = await transport(url, {
    method: 'GET',
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (res.status < 200 || res.status >= 300) return { suggestions: [] };
  const raw = JSON.parse(res.body) as unknown;
  const list =
    Array.isArray(raw) && Array.isArray(raw[1])
      ? (raw[1] as unknown[])
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(0, 8)
      : [];
  return { suggestions: list };
}

export async function directFetchTrack(transport: NativeHttpTransport, videoId: string) {
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
    `https://www.youtube.com/watch?v=${videoId}`
  )}&format=json`;
  const res = await transport(oembedUrl, { method: 'GET' });
  if (res.status < 200 || res.status >= 300) {
    throw new Error('Track not found');
  }
  const info = JSON.parse(res.body) as { title?: string; author_name?: string };
  return {
    videoId,
    title: (info.title || 'YouTube Track').slice(0, 120),
    artist: (info.author_name || 'YouTube Channel').replace(/\s*-\s*Topic$/i, '').slice(0, 80),
    durationSec: 210,
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };
}

export async function directFetchLyrics(
  transport: NativeHttpTransport,
  title: string,
  artist: string,
  durationSec = 180
) {
  const cleanTitle = title
    .replace(/\s*\((?:Official|Lyrics?|Audio|Video|Music Video|HD|4K|Visualizer)[^)]*\)/gi, '')
    .replace(/\s*\[(?:Official|Lyrics?|Audio|Video|Music Video|HD|4K|Visualizer)[^\]]*\]/gi, '')
    .trim();

  const params = new URLSearchParams({
    q: `${cleanTitle} ${artist}`.trim(),
  });
  const res = await transport(`https://lrclib.net/api/search?${params.toString()}`, {
    method: 'GET',
    headers: { 'User-Agent': 'APU-Music/1.9 (https://github.com/APU-13/Apu-music-apk)' },
  });
  if (res.status < 200 || res.status >= 300) {
    return { source: 'lrclib', synced: false, lines: [] };
  }
  const matches = JSON.parse(res.body) as Array<{
    trackName?: string;
    artistName?: string;
    syncedLyrics?: string | null;
    plainLyrics?: string | null;
  }>;
  if (!Array.isArray(matches) || matches.length === 0) {
    return { source: 'lrclib', synced: false, lines: [] };
  }

  const withSynced = matches.find(
    (m) => typeof m.syncedLyrics === 'string' && m.syncedLyrics.trim().length > 0
  );
  if (withSynced?.syncedLyrics) {
    return {
      source: 'LRCLIB Synced',
      synced: true,
      matchedTitle: withSynced.trackName || cleanTitle,
      matchedArtist: withSynced.artistName || artist,
      lines: parseLrcText(withSynced.syncedLyrics),
    };
  }

  const withPlain = matches.find(
    (m) => typeof m.plainLyrics === 'string' && m.plainLyrics.trim().length > 0
  );
  if (withPlain?.plainLyrics) {
    const duration = Math.max(60, Math.min(600, durationSec || 180));
    const rawLines = withPlain.plainLyrics
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0)
      .slice(0, 80);
    const step = Math.max(2.2, (duration - 10) / Math.max(1, rawLines.length));
    return {
      source: 'LRCLIB Plain',
      synced: false,
      matchedTitle: withPlain.trackName || cleanTitle,
      matchedArtist: withPlain.artistName || artist,
      lines: rawLines.map((text, i) => ({
        time: Math.round((4 + i * step) * 10) / 10,
        text,
      })),
    };
  }
  return { source: 'lrclib', synced: false, lines: [] };
}

export async function directFetchAccountProfile(transport: NativeHttpTransport): Promise<{
  signedIn: boolean;
  displayName?: string;
  email?: string;
  photoURL?: string;
}> {
  try {
    const data = await callInnertube(transport, 'account/account_menu', {});
    const actions = data.actions as Array<Record<string, unknown>> | undefined;
    const popup = actions?.[0]?.openPopupAction as Record<string, unknown> | undefined;
    const renderer = (popup?.popup as Record<string, unknown> | undefined)
      ?.multiPageMenuRenderer as Record<string, unknown> | undefined;
    const header = (renderer?.header as Record<string, unknown> | undefined)
      ?.activeAccountHeaderRenderer as Record<string, unknown> | undefined;
    if (!header) return { signedIn: false };
    const displayName = runsToText(header.accountName) || 'YouTube Music User';
    const email = runsToText(header.email) || runsToText(header.channelHandle) || '';
    const photoURL = getLastThumbUrl(header.accountPhoto, true);
    return { signedIn: true, displayName, email, photoURL };
  } catch {
    return { signedIn: false };
  }
}

export async function directScrobbleListenBrainz(
  transport: NativeHttpTransport,
  payload: { token: string; title: string; artist: string; album?: string; duration?: number }
) {
  const res = await transport('https://api.listenbrainz.org/1/submit-listens', {
    method: 'POST',
    headers: {
      Authorization: `Token ${payload.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      listen_type: 'single',
      payload: [
        {
          listened_at: Math.floor(Date.now() / 1000),
          track_metadata: {
            artist_name: payload.artist,
            track_name: payload.title,
            release_name: payload.album || undefined,
            additional_info: {
              media_player: 'APU Music Android',
              duration_ms: Math.round((payload.duration || 180) * 1000),
            },
          },
        },
      ],
    }),
  });
  return { ok: res.status >= 200 && res.status < 300, status: res.status };
}

// --- Official Vertical Canvas & Verified Official Music Video Loop Engine (Spotify Canvas style) ---
interface DirectCanvasCacheEntry {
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

let cachedAppleToken: { token: string; expiresAt: number } | null = null;
const appleCanvasCache = new Map<string, DirectCanvasCacheEntry>();

const DIRECT_CANVAS_ALWAYS_BANNED_RE =
  /\b(lyrics?|lyrical|lirik|terjemahan|sub\s*espa|status|whatsapp|reel|reels|shorts?|slowed|reverb|8d|sped\s*up|nightcore|karaoke|instrumental|reaction|review|tutorial|guitar|piano|chords|interview|making\s+of|behind\s+the\s+scenes|full\s+audio|audio\s+only|jukebox|mashup|fan\s*made|fan\s*video|aesthetic\s*edit|sings|sung\s+by|performed\s+by|tribute|dance\s+cover|choreography|teaser|trailer|promo|bhajan|bhakti|revisited|dj\s+mix|kidz\s+bop)\b|#shorts?/i;

const DIRECT_CANVAS_CONDITIONAL_BANNED = ['live', 'concert', 'cover', 'unplugged', 'acoustic', 'remix'] as const;

const DIRECT_CANVAS_OFFICIAL_LABEL_RE =
  /\b(vevo|t-series|sony\s*music|zee\s*music|saregama|yrf|tips\s*official|speed\s*records|universal\s*music|atlantic|republic|interscope|columbia|warner|emi|def\s*jam|coke\s*studio|hybe|smtown|jyp|yg\s*entertainment|dharma|eros\s*now|shemaroo|times\s*music|desi\s*music\s*factory)\b/i;

function isBannedDirectCanvasTitle(candidateTitle: string, requestedTitle: string): boolean {
  if (DIRECT_CANVAS_ALWAYS_BANNED_RE.test(candidateTitle)) return true;
  if (/^@[a-z0-9_.-]+/i.test(candidateTitle.trim())) return true;
  const reqLower = requestedTitle.toLowerCase();
  const candLower = candidateTitle.toLowerCase();
  for (const word of DIRECT_CANVAS_CONDITIONAL_BANNED) {
    const wordRe = new RegExp(`\\b${word}\\b`, 'i');
    if (wordRe.test(candLower) && !wordRe.test(reqLower)) {
      return true;
    }
  }
  return false;
}

function parseDirectCanvasViewsBonus(viewsLabel?: string): number {
  const v = (viewsLabel || '').trim().toLowerCase();
  if (!v) return 0;
  if (v === 'youtube music') return 6;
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

function cleanAppleQuery(raw: string): string {
  return raw
    .replace(/\s*\((?:Official|Lyrics?|Audio|Video|Music Video|HD|4K|Visualizer|feat\.?|ft\.?)[^)]*\)/gi, '')
    .replace(/\s*\[(?:Official|Lyrics?|Audio|Video|Music Video|HD|4K|Visualizer)[^\]]*\]/gi, '')
    .replace(/\s*-\s*Topic$/i, '')
    .trim();
}

function tokenizeDirectCanvasText(raw: string): string[] {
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

function computeDirectCanvasHighlightWindow(durationSec?: number): {
  loopStartSec: number;
  loopDurationSec: number;
} {
  const safeDur = Math.max(75, Number(durationSec || 210));
  const loopStartSec = Math.round(Math.min(68, Math.max(24, safeDur * 0.35)));
  return { loopStartSec, loopDurationSec: 8 };
}

async function directSearchVerifiedOfficialVideo(
  transport: NativeHttpTransport,
  title: string,
  artist: string
): Promise<{ videoId: string; title: string; durationSec: number } | null> {
  try {
    const query = `${title} ${artist}`.trim();
    const [resAll, resVideos] = await Promise.all([
      directSearchYouTubeMusic(transport, query, 'all').catch(() => null),
      directSearchYouTubeMusic(transport, query, 'videos').catch(() => null),
    ]);
    const seenIds = new Set<string>();
    const candidates = [...(resAll?.videos || []), ...(resVideos?.videos || [])].filter((v) => {
      if (!v.videoId || seenIds.has(v.videoId)) return false;
      seenIds.add(v.videoId);
      return true;
    });
    if (candidates.length === 0) return null;

    const titleTokens = tokenizeDirectCanvasText(title);
    const artistTokens = tokenizeDirectCanvasText(artist);
    const cleanTargetTitle = title.toLowerCase().trim();

    let best: { videoId: string; title: string; durationSec: number } | null = null;
    let bestScore = -1;

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (!c.videoId || !c.title) continue;
      const lowerTitle = c.title.toLowerCase();
      const lowerArtist = (c.artist || '').toLowerCase();
      const lowerAlbum = (c.album || '').toLowerCase();
      const creditMeta = `${lowerArtist} ${lowerAlbum}`;

      if (isBannedDirectCanvasTitle(c.title, title) || /-\s*topic$/i.test(lowerArtist)) {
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
        DIRECT_CANVAS_OFFICIAL_LABEL_RE.test(creditMeta) ||
        DIRECT_CANVAS_OFFICIAL_LABEL_RE.test(lowerTitle);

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
      score += parseDirectCanvasViewsBonus(c.viewsLabel);
      if (
        /\b(official\s*music\s*video|official\s*video|full\s*video|video\s*song|music\s*video)\b/i.test(
          lowerTitle
        )
      ) {
        score += 5;
      }
      if (isOfficialLabel) score += 5;

      if (score >= 12 && score > bestScore) {
        bestScore = score;
        best = {
          videoId: c.videoId,
          title: c.title,
          durationSec: c.durationSec || 210,
        };
      }
    }

    return best;
  } catch {
    return null;
  }
}

async function getAppleMusicWebToken(transport: NativeHttpTransport): Promise<string | null> {
  if (cachedAppleToken && Date.now() < cachedAppleToken.expiresAt) {
    return cachedAppleToken.token;
  }
  try {
    const htmlRes = await transport('https://music.apple.com/us/browse', {
      method: 'GET',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html',
      },
    });
    if (htmlRes.status < 200 || htmlRes.status >= 300) return null;

    const jsMatches = Array.from(
      htmlRes.body.matchAll(/<script[^>]+src="(\/assets\/index[^"]+\.js)"/g)
    );
    const jsPath = jsMatches[0]?.[1];
    if (!jsPath) return null;

    const jsRes = await transport(`https://music.apple.com${jsPath}`, {
      method: 'GET',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    });
    if (jsRes.status < 200 || jsRes.status >= 300) return null;

    const jwtMatch = jsRes.body.match(/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/);
    if (!jwtMatch) return null;

    cachedAppleToken = {
      token: jwtMatch[0],
      expiresAt: Date.now() + 6 * 60 * 60 * 1000,
    };
    return jwtMatch[0];
  } catch {
    return null;
  }
}

function extractEditorialVideoUrls(
  editorialVideo: Record<string, { video?: string }> | undefined
): { square: string | null; tall: string | null } {
  if (!editorialVideo || typeof editorialVideo !== 'object') {
    return { square: null, tall: null };
  }
  const square =
    editorialVideo.motionDetailSquare?.video ||
    editorialVideo.motionSquareVideo1x1?.video ||
    null;
  const tall =
    editorialVideo.motionDetailTall?.video ||
    editorialVideo.motionTallVideo3x4?.video ||
    null;
  return { square, tall };
}

export async function directFetchAppleMotionCover(
  transport: NativeHttpTransport,
  title: string,
  artist: string,
  album = '',
  videoId = ''
): Promise<{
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
}> {
  const cleanTitle = cleanAppleQuery(title);
  const cleanArtist = cleanAppleQuery(artist).split(/[,&•·]/)[0]?.trim() || cleanAppleQuery(artist);
  const cacheKey = `${cleanTitle.toLowerCase()}::${cleanArtist.toLowerCase()}::${videoId || ''}`;

  const hit = appleCanvasCache.get(cacheKey);
  if (hit && Date.now() < hit.expiresAt) {
    return {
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
    };
  }

  if (!cleanTitle) {
    return {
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
    };
  }

  try {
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

    const fetchApple = async (): Promise<{ square: string | null; tall: string | null }> => {
      try {
        const token = await getAppleMusicWebToken(transport);
        if (!token) return { square: null, tall: null };

        const query = `${cleanTitle} ${cleanArtist}`.trim();
        const appleHeaders = {
          Authorization: `Bearer ${token}`,
          Origin: 'https://music.apple.com',
          Referer: 'https://music.apple.com/',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        };

        const targetTitle = cleanTitle.toLowerCase();
        const targetArtist = cleanArtist.toLowerCase();
        const targetAlbum = cleanAppleQuery(album).toLowerCase();
        const artistTokens = tokenizeDirectCanvasText(cleanArtist);

        let bestSquare: string | null = null;
        let bestTall: string | null = null;
        let bestScore = 0;

        const considerCandidate = (
          ev: AppleEditorialVideo | undefined,
          name: string,
          artName: string,
          albName: string
        ) => {
          const { square: sq, tall: tl } = extractEditorialVideoUrls(ev);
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

        const storefronts = ['in', 'us'] as const;
        const sfResults = await Promise.all(
          storefronts.map(async (sf) => {
            try {
              const url = `https://amp-api.music.apple.com/v1/catalog/${sf}/search?term=${encodeURIComponent(
                query
              )}&types=songs,albums&limit=6&extend=editorialVideo`;
              const res = await transport(url, { method: 'GET', headers: appleHeaders });
              if (res.status < 200 || res.status >= 300) {
                return { sf, songs: [] as AppleSongItem[], albums: [] as AppleAlbumItem[] };
              }
              const json = JSON.parse(res.body) as {
                results?: {
                  songs?: { data?: AppleSongItem[] };
                  albums?: { data?: AppleAlbumItem[] };
                };
              };
              return {
                sf,
                songs: json.results?.songs?.data || [],
                albums: json.results?.albums?.data || [],
              };
            } catch {
              return { sf, songs: [] as AppleSongItem[], albums: [] as AppleAlbumItem[] };
            }
          })
        );

        for (const sfRes of sfResults) {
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

        if (!bestTall && !bestSquare) {
          for (const sfRes of sfResults) {
            const verifiedSongAlbumMap = new Map<
              string,
              { songName: string; artistName: string; albumName: string }
            >();
            for (const s of sfRes.songs) {
              const sName = s.attributes?.name || '';
              const sArtist = s.attributes?.artistName || '';
              const sAlbum = s.attributes?.albumName || '';
              if (!sName || isBannedDirectCanvasTitle(sName, cleanTitle)) continue;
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
            ).slice(0, 8);
            if (albumIds.length === 0) continue;
            const batchRes = await transport(
              `https://amp-api.music.apple.com/v1/catalog/${sfRes.sf}/albums?ids=${albumIds.join(
                ','
              )}&extend=editorialVideo`,
              { method: 'GET', headers: appleHeaders }
            );
            if (batchRes.status >= 200 && batchRes.status < 300) {
              const batchJson = JSON.parse(batchRes.body) as { data?: AppleAlbumItem[] };
              for (const al of batchJson.data || []) {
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
            if (bestTall || bestSquare) break;
          }
        }

        return { square: bestSquare, tall: bestTall };
      } catch {
        return { square: null, tall: null };
      }
    };

    const [appleMotion, officialMv] = await Promise.all([
      fetchApple(),
      directSearchVerifiedOfficialVideo(transport, cleanTitle, cleanArtist),
    ]);

    const portraitUrl = appleMotion.tall || null;
    const videoUrl = appleMotion.square || appleMotion.tall || null;
    const officialVideoId = officialMv?.videoId || null;
    const verticalTitle = officialMv?.title || null;
    const { loopStartSec, loopDurationSec } = computeDirectCanvasHighlightWindow(officialMv?.durationSec);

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

    appleCanvasCache.set(cacheKey, {
      ...result,
      expiresAt: Date.now() + 60 * 60 * 1000,
    });
    return result;
  } catch {
    return {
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
    };
  }
}

async function directFetchChartPlaylistTracks(
  transport: NativeHttpTransport,
  browseId: string,
  limit = 50,
  gl = 'IN'
): Promise<YtSongItem[]> {
  const data = await callInnertube(transport, 'browse', { browseId }, gl);
  const songs: YtSongItem[] = [];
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

const DIRECT_CHART_COUNTRY_NAMES: Record<string, string> = {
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

function normalizeDirectChartCountry(raw?: string): string {
  const code = String(raw || 'IN').trim().toUpperCase();
  return DIRECT_CHART_COUNTRY_NAMES[code] ? code : 'IN';
}

export async function directFetchCharts(
  transport: NativeHttpTransport,
  chartTypeRaw = 'regional-top50',
  countryRaw = 'IN'
) {
  const chartType = chartTypeRaw.trim().toLowerCase();
  const country = normalizeDirectChartCountry(countryRaw);
  const countryName = DIRECT_CHART_COUNTRY_NAMES[country] || 'India';
  const gl = country === 'ZZ' ? 'US' : country;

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
          (flex[0]?.musicResponsiveListItemFlexColumnRenderer as Record<string, unknown> | undefined)?.text
        );
        const subscribers = runsToText(
          (flex[1]?.musicResponsiveListItemFlexColumnRenderer as Record<string, unknown> | undefined)?.text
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

  if (chartType === 'previews') {
    const [regChart, glChart, glSongs, shortsRes] = await Promise.all([
      callInnertube(
        transport,
        'browse',
        { browseId: 'FEmusic_charts', formData: { selectedValues: [country] } },
        gl
      ).catch(() => ({})),
      callInnertube(
        transport,
        'browse',
        { browseId: 'FEmusic_charts', formData: { selectedValues: ['ZZ'] } },
        'US'
      ).catch(() => ({})),
      directFetchChartPlaylistTracks(transport, 'VLPL4fGSI1pDJn5kI81J1fYWK5eZRl1zJ5kM', 4, 'US').catch(
        () => []
      ),
      directSearchYouTubeMusic(transport, `viral YouTube Shorts trending songs ${countryName}`, 'songs').catch(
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
        ? directFetchChartPlaylistTracks(transport, topSongsBrowseId, 4, gl).catch(() => [])
        : directFetchChartPlaylistTracks(transport, fallbackRegPlaylist, 4, gl).catch(() => []),
      topVideosBrowseId
        ? directFetchChartPlaylistTracks(transport, topVideosBrowseId, 4, gl).catch(() => [])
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

    return {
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
      const chartHome = await callInnertube(
        transport,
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
      // Fallback below
    }

    let songs = targetBrowseId
      ? await directFetchChartPlaylistTracks(transport, targetBrowseId, 50, effectiveGl).catch(() => [])
      : [];
    if (songs.length < 15) {
      const searchFallback = await directSearchYouTubeMusic(
        transport,
        isVideos
          ? `Top Music Videos ${effectiveName} charts`
          : `Top 50 Songs ${effectiveName} music charts`,
        isVideos ? 'videos' : 'songs'
      ).catch(() => null);
      const extra = isVideos ? searchFallback?.videos || [] : searchFallback?.songs || [];
      if (extra.length > songs.length) songs = extra;
    }
    if (songs.length < 15) {
      songs = await directFetchChartPlaylistTracks(transport, fallbackPlaylist, 50, effectiveGl).catch(
        () => songs
      );
    }

    return {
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
  }

  if (chartType === 'shorts-top50') {
    const seen = new Set<string>();
    const songs: YtSongItem[] = [];

    const plSearch = await callInnertube(
      transport,
      'search',
      { query: `Top Songs YouTube Shorts viral hits ${countryName}`, params: 'EgeKAQQoAEABagoQAxAEEAkQChAF' },
      gl
    ).catch(() => null);

    const candidateBrowseIds: string[] = [];
    if (plSearch) {
      for (const sec of extractSectionsFromSearch(plSearch)) {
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
      const plTracks = await directFetchChartPlaylistTracks(transport, bid, 50, gl).catch(() => []);
      for (const t of plTracks) {
        if (!seen.has(t.videoId)) {
          seen.add(t.videoId);
          songs.push(t);
          if (songs.length >= 50) break;
        }
      }
    }

    if (songs.length < 50) {
      for (const eq of [
        `trending YouTube Shorts songs viral hits ${countryName}`,
        'viral reels shorts songs global',
      ]) {
        if (songs.length >= 50) break;
        const resSearch = await directSearchYouTubeMusic(transport, eq, 'songs').catch(() => null);
        for (const s of resSearch?.songs || []) {
          if (!seen.has(s.videoId)) {
            seen.add(s.videoId);
            songs.push(s);
            if (songs.length >= 50) break;
          }
        }
      }
    }

    return {
      type: chartType,
      country,
      countryName,
      title: `Trending in Shorts · ${countryName}`,
      subtitle: `50 viral tracks dominating Shorts & Reels across ${countryName}`,
      songs: songs.slice(0, 50),
      artists: [],
    };
  }

  if (
    chartType === 'artists-regional' ||
    chartType === 'artists-india' ||
    chartType === 'artists-global'
  ) {
    const isGlobal = chartType === 'artists-global';
    const effectiveCountry = isGlobal ? 'ZZ' : country;
    const effectiveName = isGlobal ? 'Worldwide' : countryName;
    const effectiveGl = effectiveCountry === 'ZZ' ? 'US' : effectiveCountry;
    const chartHome = await callInnertube(
      transport,
      'browse',
      { browseId: 'FEmusic_charts', formData: { selectedValues: [effectiveCountry] } },
      effectiveGl
    );
    const artists = extractChartArtists(chartHome as Record<string, unknown>);

    return {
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
  }

  // Regional / Language Atlas chart
  const langMap: Record<string, { title: string; browseId?: string; query: string }> = {
    'lang-hindi': { title: 'Hindi · Bollywood & Indie Hits', browseId: 'VLPL4fGSI1pDJn5RgLW0Sb_zECecWdH_4zOX', query: 'top Hindi songs trending India' },
    'lang-bengali': { title: 'বাংলা · Bengali Hits & Indie Soul', query: 'top Bengali songs trending Bangla music' },
    'lang-punjabi': { title: 'ਪੰਜਾਬੀ · Punjabi Chartbusters', query: 'top Punjabi songs trending India' },
    'lang-tamil': { title: 'தமிழ் · Tamil Kollywood & Melody', browseId: 'VLPL4fGSI1pDJn4WX22qg1Po7qKOwOb4H6Sk', query: 'top Tamil songs trending' },
    'lang-telugu': { title: 'తెలుగు · Telugu Tollywood Hits', query: 'top Telugu songs trending' },
    'lang-english': { title: 'English · Global Pop & R&B', browseId: 'VLPL4fGSI1pDJn49TUu37nJoN2QTeYuRwmNv', query: 'top English pop songs global hits' },
    'lang-korean': { title: '한국어 · K-Pop & K-Indie', query: 'top K-pop songs trending Korea' },
    'lang-japanese': { title: '日本語 · J-Pop, City Pop & Anime', query: 'top J-pop anime songs trending Japan' },
    'lang-spanish': { title: 'Español · Latin & Reggaeton Heat', query: 'top Spanish Latin songs trending global' },
    'lang-malayalam': { title: 'മലയാളം · Malayalam Melodies & Hits', query: 'top Malayalam songs trending' },
    'lang-haryanvi': { title: 'हरियाणवी · Haryanvi Desi Beats', browseId: 'VLPL4fGSI1pDJn4tiNLMZVGGt2Kghgw__2u0', query: 'top Haryanvi songs trending' },
    'lang-bhojpuri': { title: 'भोजपुरी · Bhojpuri Trending Hits', browseId: 'VLPL4fGSI1pDJn4ivDqrsepD3tvHsp0KTDRM', query: 'top Bhojpuri songs trending' },
  };
  const cfg = langMap[chartType] || {
    title: `${chartType.replace('lang-', '')} Top Songs`,
    query: `top ${chartType.replace('lang-', '')} songs trending`,
  };
  const seen = new Set<string>();
  const songs: YtSongItem[] = [];
  if (cfg.browseId) {
    const chartSongs = await directFetchChartPlaylistTracks(transport, cfg.browseId, 40, 'IN').catch(() => []);
    for (const s of chartSongs) {
      if (!seen.has(s.videoId)) {
        seen.add(s.videoId);
        songs.push(s);
      }
    }
  }
  if (songs.length < 25) {
    const resSearch = await directSearchYouTubeMusic(transport, cfg.query, 'songs').catch(() => null);
    for (const s of resSearch?.songs || []) {
      if (!seen.has(s.videoId)) {
        seen.add(s.videoId);
        songs.push(s);
      }
    }
  }

  return {
    type: chartType,
    title: cfg.title,
    subtitle: 'Curated regional hits & top songs from YouTube Music',
    songs: songs.slice(0, 50),
    artists: [],
  };
}

export interface DirectUpNextChip {
  id: string;
  label: string;
  params?: string;
  playlistId?: string;
  mode?: 'all' | 'familiar' | 'discover' | 'popular' | 'native';
}

export interface DirectUpNextOptions {
  continuation?: string;
  playlistId?: string;
  params?: string;
  mode?: string;
  excludeIds?: string[];
}

function extractDirectUpNextPanelItems(
  panelContents: Array<Record<string, unknown>>,
  seen: Set<string>,
  fallbackArtist: string,
  maxItems = 30
): { items: YtSongItem[]; automixPlaylistId: string } {
  const items: YtSongItem[] = [];
  let automixPlaylistId = '';

  for (const item of panelContents) {
    const automix = (
      (item.automixPreviewVideoRenderer as Record<string, unknown> | undefined)?.content as
        | Record<string, unknown>
        | undefined
    )?.automixPlaylistVideoRenderer as Record<string, unknown> | undefined;
    if (automix) {
      const watchPl = (
        automix.navigationEndpoint as Record<string, unknown> | undefined
      )?.watchPlaylistEndpoint as { playlistId?: string } | undefined;
      if (watchPl?.playlistId) automixPlaylistId = watchPl.playlistId;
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

  return { items, automixPlaylistId };
}

function extractDirectContinuation(continuations: unknown): string {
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

function extractDirectUpNextChips(
  musicQueueRenderer: Record<string, unknown> | undefined,
  defaultPlaylistId: string
): DirectUpNextChip[] {
  const rawChips =
    (
      (musicQueueRenderer?.subHeaderChipCloud as Record<string, unknown> | undefined)
        ?.chipCloudRenderer as { chips?: Array<Record<string, unknown>> } | undefined
    )?.chips || [];

  const extracted: DirectUpNextChip[] = [];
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

    const mode: DirectUpNextChip['mode'] =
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

  const baseline: DirectUpNextChip[] = [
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

export async function directFetchUpNext(
  transport: NativeHttpTransport,
  videoId: string,
  title = '',
  artist = '',
  opts: DirectUpNextOptions = {}
) {
  const suggestions: YtSongItem[] = [];
  const seen = new Set<string>();
  if (videoId) seen.add(videoId);
  for (const rawId of (opts.excludeIds || []).slice(0, 120)) {
    const clean = rawId.trim().replace(/^yt-/, '');
    if (clean) seen.add(clean);
  }

  const continuation = (opts.continuation || '').trim();
  const chipParams = (opts.params || '').trim();
  const mode = (opts.mode || 'all').trim().toLowerCase();
  let activePlaylistId =
    (opts.playlistId || '').trim() || (YT_ID_REGEX.test(videoId) ? `RDAMVM${videoId}` : '');
  let nextContinuation = '';
  let chips: DirectUpNextChip[] = [];

  if (continuation) {
    try {
      const data = await callInnertube(
        transport,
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
      const extracted = extractDirectUpNextPanelItems(panelContents, seen, artist, 30);
      suggestions.push(...extracted.items);
      nextContinuation = extractDirectContinuation(contPanel?.continuations);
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
      const data = await callInnertube(transport, 'next', body, 'IN');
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

      const extracted = extractDirectUpNextPanelItems(panelContents, seen, artist, 30);
      suggestions.push(...extracted.items);
      nextContinuation = extractDirectContinuation(playlistPanel?.continuations);
      if (!nextContinuation && extracted.automixPlaylistId) {
        activePlaylistId = extracted.automixPlaylistId;
      }
      chips = extractDirectUpNextChips(musicQueueRenderer, activePlaylistId || `RDAMVM${videoId}`);
    } catch {
      // Fallback search below
    }
  }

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

    const resSearch = await directSearchYouTubeMusic(transport, modeQuery, 'songs').catch(() => null);
    const modeItems: YtSongItem[] = [];
    for (const s of resSearch?.songs || []) {
      if (!seen.has(s.videoId)) {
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
      suggestions.unshift(...modeItems.slice(0, 12));
    } else {
      suggestions.push(...modeItems);
    }
  }

  if (chips.length === 0 && !continuation) {
    chips = extractDirectUpNextChips(undefined, activePlaylistId || `RDAMVM${videoId}`);
  }

  const videoTitleHintRe =
    /\b(official\s*(music\s*)?video|full\s*video|video\s*song|4k\s*video|lyric\s*video|lyrical\s*video|status\s*video)\b/i;
  const officialAudioItems = suggestions.filter(
    (item) => !item.isVideo && !videoTitleHintRe.test(item.title || '')
  );
  const orderedSuggestions =
    officialAudioItems.length >= 4
      ? officialAudioItems
      : [...officialAudioItems, ...suggestions.filter((s) => !officialAudioItems.includes(s))];

  return {
    source: 'youtube-music',
    suggestions: orderedSuggestions.slice(0, 28),
    continuation: nextContinuation || null,
    playlistId: activePlaylistId || null,
    chips,
  };
}

const DIRECT_OFFICIAL_AUDIO_CACHE = new Map<
  string,
  { expiresAt: number; payload: { matched: boolean; track: YtSongItem | null } }
>();

const DIRECT_OFFICIAL_AUDIO_REJECT_RE =
  /\b(karaoke|instrumental|8d|slowed|reverb|sped\s*up|nightcore|reaction|tutorial|guitar|piano|chords|status|whatsapp|ringtone|teaser|trailer|promo|jukebox|mashup|parody|tribute|fan\s*made|sings|sung\s+by|performed\s+by|cover\s+by)\b/i;

const DIRECT_OFFICIAL_AUDIO_CONDITIONAL = ['live', 'concert', 'cover', 'unplugged', 'acoustic', 'remix', 'lofi', 'lo-fi'] as const;

function cleanDirectTitleForOfficialLookup(raw: string): string {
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

export async function directResolveOfficialAudio(
  transport: NativeHttpTransport,
  rawTitle: string,
  rawArtist = '',
  currentVideoId = '',
  durationSec = 0
): Promise<{ matched: boolean; track: YtSongItem | null }> {
  const cleanTitle = cleanDirectTitleForOfficialLookup(rawTitle);
  const cleanArtist =
    rawArtist
      .replace(/\s*-\s*Topic$/i, '')
      .replace(/\b(vevo|official|records|music\s*india|t-series|sony\s*music|zee\s*music)\b/gi, '')
      .split(/[,&•·|]/)[0]
      ?.trim() || '';

  if (!cleanTitle) return { matched: false, track: null };

  const cacheKey = `${currentVideoId}::${cleanTitle.toLowerCase()}::${cleanArtist.toLowerCase()}`;
  const hit = DIRECT_OFFICIAL_AUDIO_CACHE.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.payload;
  }

  try {
    const query = `${cleanTitle} ${cleanArtist}`.trim();
    const searchRes = await directSearchYouTubeMusic(transport, query, 'songs').catch(() => null);
    const songs = (searchRes?.songs || []).filter((s) => s.videoId && !s.isVideo);

    const targetTitleLow = cleanTitle.toLowerCase();
    const titleTokens = targetTitleLow
      .split(/[^a-z0-9\u0900-\u0d7f]+/)
      .filter((w) => w.length >= 2 && !['the', 'and', 'feat', 'ft', 'from', 'song'].includes(w));
    const artistTokens = cleanArtist
      .toLowerCase()
      .split(/[^a-z0-9\u0900-\u0d7f]+/)
      .filter((w) => w.length >= 2 && !['the', 'and'].includes(w));

    let best: YtSongItem | null = null;
    let bestScore = -1;

    for (let i = 0; i < songs.length; i++) {
      const s = songs[i];
      if (DIRECT_OFFICIAL_AUDIO_REJECT_RE.test(s.title)) continue;
      let condFail = false;
      for (const word of DIRECT_OFFICIAL_AUDIO_CONDITIONAL) {
        const re = new RegExp(`\\b${word}\\b`, 'i');
        if (re.test(s.title.toLowerCase()) && !re.test(targetTitleLow)) {
          condFail = true;
          break;
        }
      }
      if (condFail) continue;
      if (s.durationSec > 0 && (s.durationSec < 45 || s.durationSec > 720)) continue;

      const candTitleClean = cleanDirectTitleForOfficialLookup(s.title).toLowerCase();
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
    DIRECT_OFFICIAL_AUDIO_CACHE.set(cacheKey, { expiresAt: Date.now() + 30 * 60 * 1000, payload });
    return payload;
  } catch {
    return { matched: false, track: null };
  }
}

export interface YtReleaseRadarItem {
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

function normalizeDirectReleaseKind(raw?: string): 'Single' | 'Album' | 'EP' | 'Song' {
  const lower = String(raw || '').toLowerCase();
  if (lower.includes('ep')) return 'EP';
  if (lower.includes('album')) return 'Album';
  if (lower.includes('single')) return 'Single';
  return 'Song';
}

function parseDirectReleaseYear(raw?: string): number {
  const m = String(raw || '').match(/\b(19\d{2}|20\d{2})\b/);
  return m ? Number(m[1]) : 0;
}

export async function directFetchReleaseRadar(
  transport: NativeHttpTransport,
  artists: string[]
): Promise<{ items: YtReleaseRadarItem[]; artistsChecked: string[]; updatedAt: number }> {
  const artistNames = Array.from(
    new Set(artists.map((a) => a.trim()).filter((a) => a.length >= 2))
  ).slice(0, 6);

  if (artistNames.length === 0) {
    return { items: [], artistsChecked: [], updatedAt: Date.now() };
  }

  const currentYear = new Date().getFullYear();

  const perArtistBuckets = await Promise.all(
    artistNames.map(async (artistName) => {
      const lowerArtist = artistName.toLowerCase();
      const primaryToken = lowerArtist.split(/\s+/)[0] || lowerArtist;
      const [allRes, albumRes] = await Promise.all([
        directSearchYouTubeMusic(transport, `${artistName} latest song ${currentYear}`, 'all').catch(() => null),
        directSearchYouTubeMusic(transport, `${artistName} new single album`, 'albums').catch(() => null),
      ]);

      const scored: Array<{ item: YtReleaseRadarItem; score: number }> = [];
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

        const yrNum = parseDirectReleaseYear(alb.year);
        const kind = normalizeDirectReleaseKind(alb.kind);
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

  const merged: YtReleaseRadarItem[] = [];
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

  return {
    items: merged,
    artistsChecked: artistNames,
    updatedAt: Date.now(),
  };
}

export interface NativePersonalLibraryResult {
  likedSongs: YtSongItem[];
  playlists: Array<{
    id: string;
    name: string;
    description: string;
    thumbnail: string;
    tracks: YtSongItem[];
  }>;
  historySongs: YtSongItem[];
  artists: YtArtistItem[];
}

function collectByKey(root: unknown, key: string): Array<Record<string, unknown>> {
  const results: Array<Record<string, unknown>> = [];
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node || typeof node !== 'object') continue;
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) stack.push(node[i]);
      continue;
    }
    const rec = node as Record<string, unknown>;
    if (rec[key] && typeof rec[key] === 'object' && !Array.isArray(rec[key])) {
      results.push(rec[key] as Record<string, unknown>);
    }
    for (const v of Object.values(rec)) {
      if (v && typeof v === 'object') stack.push(v);
    }
  }
  return results;
}

/**
 * Fetches the signed-in user's real YouTube Music Liked Songs, Playlists, Listening History,
 * and Library Artists directly via Native OkHttp using their authenticated YouTube cookies!
 */
export async function directFetchPersonalLibrary(
  transport: NativeHttpTransport
): Promise<NativePersonalLibraryResult> {
  const [vllmData, likedData, playlistsData, historyData, artistsData] = await Promise.all([
    callInnertube(transport, 'browse', { browseId: 'VLLM' }, 'IN').catch(() => ({})),
    callInnertube(transport, 'browse', { browseId: 'FEmusic_liked_videos' }, 'IN').catch(() => ({})),
    callInnertube(transport, 'browse', { browseId: 'FEmusic_liked_playlists' }, 'IN').catch(() => ({})),
    callInnertube(transport, 'browse', { browseId: 'FEmusic_history' }, 'IN').catch(() => ({})),
    callInnertube(transport, 'browse', { browseId: 'FEmusic_library_corpus_track_artists' }, 'IN').catch(
      () => ({})
    ),
  ]);

  const extractSongsFromNodes = (roots: unknown[], maxCount = 60): YtSongItem[] => {
    const out: YtSongItem[] = [];
    const seen = new Set<string>();
    for (const root of roots) {
      const items = collectByKey(root, 'musicResponsiveListItemRenderer');
      for (const m of items) {
        const song = parseMusicResponsiveSong(m);
        if (song && !seen.has(song.videoId)) {
          seen.add(song.videoId);
          out.push(song);
          if (out.length >= maxCount) return out;
        }
      }
    }
    return out;
  };

  const likedSongs = extractSongsFromNodes([vllmData, likedData], 60);
  const historySongs = extractSongsFromNodes([historyData], 25);

  // Extract library / subscribed artists
  const artists: YtArtistItem[] = [];
  const seenArtists = new Set<string>();
  const artistNodes = collectByKey(artistsData, 'musicResponsiveListItemRenderer');
  for (const m of artistNodes) {
    const browseId = getBrowseId(m.navigationEndpoint);
    const flexCols = Array.isArray(m.flexColumns) ? (m.flexColumns as Array<Record<string, unknown>>) : [];
    const name = runsToText(
      (flexCols[0]?.musicResponsiveListItemFlexColumnRenderer as { text?: unknown } | undefined)?.text
    );
    const subscribers = runsToText(
      (flexCols[1]?.musicResponsiveListItemFlexColumnRenderer as { text?: unknown } | undefined)?.text
    );
    const thumbnail = getLastThumbUrl(m.thumbnail, true);
    if (name && !seenArtists.has(name.toLowerCase())) {
      seenArtists.add(name.toLowerCase());
      artists.push({
        browseId: browseId || `art-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        name,
        subscribers,
        thumbnail,
      });
      if (artists.length >= 20) break;
    }
  }

  // Extract user's YouTube Music playlists from BOTH two-row cards & list items and fetch tracks for top 12 playlists
  const twoRowItems = collectByKey(playlistsData, 'musicTwoRowItemRenderer');
  const candidatePlaylists: Array<{ browseId: string; title: string; subtitle: string; thumbnail: string }> = [];
  const seenPl = new Set<string>();
  const pushPlCandidate = (bid: string, title: string, subtitle: string, thumbnail: string) => {
    if (!bid || !title || seenPl.has(bid)) return;
    if (
      bid === 'VLLM' ||
      bid === 'FEmusic_liked_videos' ||
      bid === 'VLSE' ||
      /^(new playlist|liked music|episodes for later)$/i.test(title.trim())
    ) {
      return;
    }
    seenPl.add(bid);
    candidatePlaylists.push({ browseId: bid, title, subtitle, thumbnail });
  };

  for (const item of twoRowItems) {
    if (candidatePlaylists.length >= 12) break;
    pushPlCandidate(
      getBrowseId(item.navigationEndpoint),
      runsToText(item.title),
      runsToText(item.subtitle),
      getLastThumbUrl(item.thumbnailRenderer)
    );
  }
  if (candidatePlaylists.length < 12) {
    const listPlItems = collectByKey(playlistsData, 'musicResponsiveListItemRenderer');
    for (const m of listPlItems) {
      if (candidatePlaylists.length >= 12) break;
      const flexCols = Array.isArray(m.flexColumns) ? (m.flexColumns as Array<Record<string, unknown>>) : [];
      const title = runsToText(
        (flexCols[0]?.musicResponsiveListItemFlexColumnRenderer as { text?: unknown } | undefined)?.text
      );
      const subtitle = runsToText(
        (flexCols[1]?.musicResponsiveListItemFlexColumnRenderer as { text?: unknown } | undefined)?.text
      );
      pushPlCandidate(
        getBrowseId(m.navigationEndpoint),
        title,
        subtitle,
        getLastThumbUrl(m.thumbnail)
      );
    }
  }

  const playlists: NativePersonalLibraryResult['playlists'] = [];
  const plBrowsed = await Promise.all(
    candidatePlaylists.map((p) => directFetchBrowse(transport, p.browseId).catch(() => null))
  );

  candidatePlaylists.forEach((meta, idx) => {
    const detail = plBrowsed[idx];
    const tracks = Array.isArray(detail?.tracks) ? detail.tracks.slice(0, 50) : [];
    if (tracks.length > 0) {
      playlists.push({
        id: meta.browseId,
        name: detail?.title || meta.title,
        description: detail?.subtitle || meta.subtitle || 'Synced from your YouTube Music library',
        thumbnail: detail?.thumbnail || meta.thumbnail,
        tracks,
      });
    }
  });

  return {
    likedSongs,
    playlists,
    historySongs,
    artists,
  };
}
