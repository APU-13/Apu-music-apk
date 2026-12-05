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
  payload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const res = await transport(`https://music.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, {
    method: 'POST',
    headers: YT_MUSIC_HEADERS,
    body: JSON.stringify({
      context: YT_MUSIC_CONTEXT,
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

  if (quickPicks.length < 8) {
    const trending = await directSearchYouTubeMusic(
      transport,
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
    headers: { 'User-Agent': 'APU-Music/2.0 (https://github.com/APU-13/Apu-music-apk)' },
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

// --- BitChord Apple Music Motion Artwork (Animated Album Cover HLS .m3u8) ---
let cachedAppleToken: { token: string; expiresAt: number } | null = null;
const appleCanvasCache = new Map<
  string,
  { videoUrl: string | null; portraitUrl: string | null; source: string; expiresAt: number }
>();

function cleanAppleQuery(raw: string): string {
  return raw
    .replace(/\s*\((?:Official|Lyrics?|Audio|Video|Music Video|HD|4K|Visualizer|feat\.?|ft\.?)[^)]*\)/gi, '')
    .replace(/\s*\[(?:Official|Lyrics?|Audio|Video|Music Video|HD|4K|Visualizer)[^\]]*\]/gi, '')
    .replace(/\s*-\s*Topic$/i, '')
    .trim();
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
  album = ''
): Promise<{ videoUrl: string | null; portraitUrl: string | null; source: string }> {
  const cleanTitle = cleanAppleQuery(title);
  const cleanArtist = cleanAppleQuery(artist).split(/[,&•·]/)[0]?.trim() || cleanAppleQuery(artist);
  const cacheKey = `${cleanTitle.toLowerCase()}::${cleanArtist.toLowerCase()}`;

  const hit = appleCanvasCache.get(cacheKey);
  if (hit && Date.now() < hit.expiresAt) {
    return { videoUrl: hit.videoUrl, portraitUrl: hit.portraitUrl, source: hit.source };
  }

  if (!cleanTitle) {
    return { videoUrl: null, portraitUrl: null, source: 'none' };
  }

  try {
    const token = await getAppleMusicWebToken(transport);
    if (!token) {
      return { videoUrl: null, portraitUrl: null, source: 'none' };
    }

    const query = `${cleanTitle} ${cleanArtist}`.trim();
    const appleHeaders = {
      Authorization: `Bearer ${token}`,
      Origin: 'https://music.apple.com',
      Referer: 'https://music.apple.com/',
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    };
    const url = `https://amp-api.music.apple.com/v1/catalog/us/search?term=${encodeURIComponent(
      query
    )}&types=songs,albums&limit=8&extend=editorialVideo`;

    const res = await transport(url, {
      method: 'GET',
      headers: appleHeaders,
    });

    if (res.status < 200 || res.status >= 300) {
      return { videoUrl: null, portraitUrl: null, source: 'none' };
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

    const json = JSON.parse(res.body) as {
      results?: {
        songs?: { data?: AppleSongItem[] };
        albums?: { data?: AppleAlbumItem[] };
      };
    };

    const songs = json.results?.songs?.data || [];
    const albums = json.results?.albums?.data || [];
    const targetTitle = cleanTitle.toLowerCase();
    const targetArtist = cleanArtist.toLowerCase();
    const targetAlbum = cleanAppleQuery(album).toLowerCase();

    let bestSquare: string | null = null;
    let bestTall: string | null = null;
    let bestScore = -1;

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
      let score = 0;
      if (n === targetTitle || (targetAlbum && al === targetAlbum)) score += 5;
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

    if (!bestSquare && !bestTall) {
      const albumIds = Array.from(
        new Set(
          songs
            .map((s) => s.attributes?.url?.match(/\/album\/[^/]+\/(\d+)/)?.[1])
            .filter((id): id is string => Boolean(id))
        )
      ).slice(0, 5);

      if (albumIds.length > 0) {
        const batchRes = await transport(
          `https://amp-api.music.apple.com/v1/catalog/us/albums?ids=${albumIds.join(',')}&extend=editorialVideo`,
          { method: 'GET', headers: appleHeaders }
        );
        if (batchRes.status >= 200 && batchRes.status < 300) {
          const batchJson = JSON.parse(batchRes.body) as { data?: AppleAlbumItem[] };
          for (const al of batchJson.data || []) {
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

    appleCanvasCache.set(cacheKey, {
      ...result,
      expiresAt: Date.now() + 60 * 60 * 1000,
    });
    return result;
  } catch {
    return { videoUrl: null, portraitUrl: null, source: 'none' };
  }
}
