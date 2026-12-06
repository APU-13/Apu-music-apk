import type { FavoriteArtist, ScrobbleEntry, Track, UserPlaylist } from '../types/music';
import { ytItemToTrack, type YouTubeResultItem } from '../components/YouTubeStreamView';

export interface UserPersonalizationProfile {
  uid: string;
  topArtists: string[];
  tasteTags: string[];
  recommendedQuery: string;
  importedPlaylistsCount: number;
  importedLikesCount: number;
  importedArtistsCount: number;
  importedHistoryCount: number;
  source: 'youtube-api' | 'youtube-music-native' | 'cloud-profile';
  lastSyncedAt: number;
}

export interface GooglePersonalSyncResult {
  likedTracks: Track[];
  playlists: UserPlaylist[];
  playlistTracks: Track[];
  favoriteArtists: Array<Omit<FavoriteArtist, 'favoritedAt'>>;
  recentHistoryTracks: Track[];
  source: 'youtube-api' | 'youtube-music-native';
  apiPermissionWarning?: string;
}

const PERSONALIZATION_STORAGE_PREFIX = 'apu_personalization_v1_';

export function loadStoredPersonalization(uid: string): UserPersonalizationProfile | null {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(`${PERSONALIZATION_STORAGE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserPersonalizationProfile;
    if (parsed && typeof parsed.uid === 'string') return parsed;
  } catch {
    // ignore malformed storage
  }
  return null;
}

export function saveStoredPersonalization(uid: string, profile: UserPersonalizationProfile): void {
  if (!uid) return;
  try {
    localStorage.setItem(`${PERSONALIZATION_STORAGE_PREFIX}${uid}`, JSON.stringify(profile));
  } catch {
    // ignore storage quota errors
  }
}

function parseIsoDurationSec(iso: string | undefined): number {
  if (!iso || typeof iso !== 'string') return 210;
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 210;
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  const total = h * 3600 + m * 60 + s;
  return total > 0 ? total : 210;
}

function cleanChannelArtistName(raw: string): string {
  return (raw || 'YouTube Music')
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/\s*VEVO$/i, '')
    .replace(/\s*Official$/i, '')
    .trim();
}

function parseTitleAndArtist(rawTitle: string, channelTitle: string): { title: string; artist: string } {
  const cleanedChannel = cleanChannelArtistName(channelTitle);
  const trimmed = (rawTitle || '').trim();
  const dashIdx = trimmed.indexOf(' - ');
  if (dashIdx > 1 && dashIdx < 55) {
    const left = trimmed.slice(0, dashIdx).trim();
    const right = trimmed
      .slice(dashIdx + 3)
      .replace(/\s*\((?:Official\s*(?:Music\s*)?Video|Official\s*Audio|Lyric\s*Video|Lyrics|Audio|HD|4K)[^)]*\)/gi, '')
      .replace(/\s*\[(?:Official\s*(?:Music\s*)?Video|Official\s*Audio|Lyric\s*Video|Lyrics|Audio|HD|4K)[^\]]*\]/gi, '')
      .trim();
    if (right.length >= 2) {
      return { title: right, artist: left };
    }
  }
  const cleanTitle = trimmed
    .replace(/\s*\((?:Official\s*(?:Music\s*)?Video|Official\s*Audio|Lyric\s*Video|Lyrics|Audio|HD|4K)[^)]*\)/gi, '')
    .replace(/\s*\[(?:Official\s*(?:Music\s*)?Video|Official\s*Audio|Lyric\s*Video|Lyrics|Audio|HD|4K)[^\]]*\]/gi, '')
    .trim();
  return { title: cleanTitle || trimmed, artist: cleanedChannel || 'YouTube Music' };
}

function pickBestThumb(thumbnails: Record<string, { url?: string }> | undefined, videoId?: string): string {
  const url =
    thumbnails?.maxres?.url ||
    thumbnails?.standard?.url ||
    thumbnails?.high?.url ||
    thumbnails?.medium?.url ||
    thumbnails?.default?.url;
  if (url) return url;
  return videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '';
}

function sanitizePlaylistId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64);
  return cleaned ? `ytpl-${cleaned}` : `ytpl-${Date.now()}`;
}

const PLAYLIST_ACCENTS = [
  '#fa243c',
  '#f97316',
  '#ec4899',
  '#8b5cf6',
  '#06b6d4',
  '#10b981',
  '#eab308',
  '#6366f1',
];

/**
 * Fetches the user's real YouTube playlists, liked music videos, and subscribed artists
 * using the Google OAuth access token obtained during Firebase Google Sign-In.
 */
export async function fetchGoogleYouTubePersonalData(
  accessToken: string
): Promise<GooglePersonalSyncResult> {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/json',
  };

  const fetchJson = async (url: string) => {
    const resp = await fetch(url, { headers });
    const data = await resp.json().catch(() => ({}));
    return { ok: resp.ok, status: resp.status, data };
  };

  const [likedPlaylistRes, likesRes, playlistsRes, subsRes] = await Promise.all([
    fetchJson(
      'https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=LL&maxResults=50'
    ).catch(() => ({ ok: false, status: 0, data: {} })),
    fetchJson(
      'https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&myRating=like&maxResults=50'
    ).catch(() => ({ ok: false, status: 0, data: {} })),
    fetchJson(
      'https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&mine=true&maxResults=25'
    ).catch(() => ({ ok: false, status: 0, data: {} })),
    fetchJson(
      'https://www.googleapis.com/youtube/v3/subscriptions?part=snippet&mine=true&maxResults=30'
    ).catch(() => ({ ok: false, status: 0, data: {} })),
  ]);

  if (!likedPlaylistRes.ok && !likesRes.ok && !playlistsRes.ok && !subsRes.ok) {
    const errMsg =
      (likedPlaylistRes.data as { error?: { message?: string } })?.error?.message ||
      (likesRes.data as { error?: { message?: string } })?.error?.message ||
      (playlistsRes.data as { error?: { message?: string } })?.error?.message ||
      'YouTube Data API access not enabled or expired';
    return {
      likedTracks: [],
      playlists: [],
      playlistTracks: [],
      favoriteArtists: [],
      recentHistoryTracks: [],
      source: 'youtube-api',
      apiPermissionWarning: errMsg,
    };
  }

  // 1. Parse Previously Liked Songs from BOTH `videos?myRating=like` (has categoryId + duration) AND `playlistId=LL` (full liked music list)
  const likedTracks: Track[] = [];
  const seenLikedIds = new Set<string>();

  const rawLikedItems = Array.isArray((likesRes.data as { items?: unknown[] }).items)
    ? ((likesRes.data as { items: Array<Record<string, unknown>> }).items)
    : [];

  // Prefer music categoryId === '10' first, then include remaining reasonable-length liked videos
  const musicLiked = rawLikedItems.filter((it) => {
    const snippet = it.snippet as { categoryId?: string } | undefined;
    return snippet?.categoryId === '10';
  });
  const otherLiked = rawLikedItems.filter((it) => {
    const snippet = it.snippet as { categoryId?: string } | undefined;
    return snippet?.categoryId !== '10';
  });
  const orderedVideoLikes = [...musicLiked, ...otherLiked];

  for (const item of orderedVideoLikes) {
    const videoId = typeof item.id === 'string' ? item.id : '';
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId) || seenLikedIds.has(videoId)) continue;
    const snippet = (item.snippet || {}) as {
      title?: string;
      channelTitle?: string;
      categoryId?: string;
      thumbnails?: Record<string, { url?: string }>;
    };
    const details = (item.contentDetails || {}) as { duration?: string };
    const durationSec = parseIsoDurationSec(details.duration);
    // Skip very long non-music livestreams/podcasts (> 15 min) unless explicitly Music category
    if (durationSec > 900 && snippet.categoryId !== '10') continue;
    seenLikedIds.add(videoId);
    const { title, artist } = parseTitleAndArtist(snippet.title || '', snippet.channelTitle || '');
    likedTracks.push(
      ytItemToTrack({
        videoId,
        title,
        artist,
        album: 'YouTube Liked Songs',
        durationSec,
        thumbnail: pickBestThumb(snippet.thumbnails, videoId),
      })
    );
    if (likedTracks.length >= 50) break;
  }

  // Also union any additional items from the user's `LL` (Liked Videos / Liked Music) playlist
  const rawLikedPlItems = Array.isArray((likedPlaylistRes.data as { items?: unknown[] }).items)
    ? ((likedPlaylistRes.data as { items: Array<Record<string, unknown>> }).items)
    : [];
  for (const entry of rawLikedPlItems) {
    if (likedTracks.length >= 60) break;
    const s = (entry.snippet || {}) as {
      title?: string;
      videoOwnerChannelTitle?: string;
      channelTitle?: string;
      resourceId?: { videoId?: string };
      thumbnails?: Record<string, { url?: string }>;
    };
    const videoId =
      s.resourceId?.videoId ||
      ((entry.contentDetails as { videoId?: string } | undefined)?.videoId ?? '');
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId) || seenLikedIds.has(videoId)) continue;
    if (!s.title || s.title === 'Deleted video' || s.title === 'Private video') continue;
    seenLikedIds.add(videoId);
    const { title, artist } = parseTitleAndArtist(
      s.title,
      s.videoOwnerChannelTitle || s.channelTitle || 'YouTube Music'
    );
    likedTracks.push(
      ytItemToTrack({
        videoId,
        title,
        artist,
        album: 'YouTube Liked Songs',
        durationSec: 210,
        thumbnail: pickBestThumb(s.thumbnails, videoId),
      })
    );
  }

  // 2. Parse User Playlists + fetch tracks for top 15 playlists in parallel
  const rawPlaylists = Array.isArray((playlistsRes.data as { items?: unknown[] }).items)
    ? ((playlistsRes.data as { items: Array<Record<string, unknown>> }).items)
    : [];

  const playlists: UserPlaylist[] = [];
  const playlistTracks: Track[] = [];
  const seenTrackIds = new Set<string>(likedTracks.map((t) => t.id));

  const topPlaylists = rawPlaylists.slice(0, 15);
  const plItemsResults = await Promise.all(
    topPlaylists.map((pl) => {
      const pid = typeof pl.id === 'string' ? pl.id : '';
      if (!pid) return Promise.resolve({ ok: false, status: 0, data: {} });
      return fetchJson(
        `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(
          pid
        )}&maxResults=35`
      ).catch(() => ({ ok: false, status: 0, data: {} }));
    })
  );

  topPlaylists.forEach((pl, idx) => {
    const rawId = typeof pl.id === 'string' ? pl.id : `pl-${idx}`;
    const snippet = (pl.snippet || {}) as { title?: string; description?: string };
    const plItems = Array.isArray((plItemsResults[idx]?.data as { items?: unknown[] })?.items)
      ? ((plItemsResults[idx].data as { items: Array<Record<string, unknown>> }).items)
      : [];

    const trackIds: string[] = [];
    for (const entry of plItems) {
      const s = (entry.snippet || {}) as {
        title?: string;
        videoOwnerChannelTitle?: string;
        channelTitle?: string;
        resourceId?: { videoId?: string };
        thumbnails?: Record<string, { url?: string }>;
      };
      const videoId =
        s.resourceId?.videoId ||
        ((entry.contentDetails as { videoId?: string } | undefined)?.videoId ?? '');
      if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) continue;
      if (!s.title || s.title === 'Deleted video' || s.title === 'Private video') continue;

      const { title, artist } = parseTitleAndArtist(
        s.title,
        s.videoOwnerChannelTitle || s.channelTitle || 'YouTube Music'
      );
      const track = ytItemToTrack({
        videoId,
        title,
        artist,
        album: snippet.title || 'YouTube Playlist',
        durationSec: 210,
        thumbnail: pickBestThumb(s.thumbnails, videoId),
      });
      if (!trackIds.includes(track.id)) {
        trackIds.push(track.id);
      }
      if (!seenTrackIds.has(track.id)) {
        seenTrackIds.add(track.id);
        playlistTracks.push(track);
      }
    }

    if (trackIds.length > 0) {
      playlists.push({
        id: sanitizePlaylistId(rawId),
        name: (snippet.title || 'YouTube Playlist').slice(0, 100),
        description: (snippet.description || 'Synced automatically from your Google YouTube account').slice(
          0,
          300
        ),
        mood: 'YouTube Sync',
        accentColor: PLAYLIST_ACCENTS[idx % PLAYLIST_ACCENTS.length],
        recommendedEqPreset: 'Flat Reference',
        trackIds: trackIds.slice(0, 100),
        isOfflineSynced: false,
        createdAt: Date.now() - idx * 1000,
      });
    }
  });

  // 3. Parse Subscribed Music Channels / Artists
  const favoriteArtists: Array<Omit<FavoriteArtist, 'favoritedAt'>> = [];
  const seenArtistLower = new Set<string>();
  const rawSubs = Array.isArray((subsRes.data as { items?: unknown[] }).items)
    ? ((subsRes.data as { items: Array<Record<string, unknown>> }).items)
    : [];

  for (const sub of rawSubs) {
    const s = (sub.snippet || {}) as {
      title?: string;
      description?: string;
      resourceId?: { channelId?: string };
      thumbnails?: Record<string, { url?: string }>;
    };
    const rawName = (s.title || '').trim();
    const channelId = s.resourceId?.channelId || '';
    if (!rawName || !channelId) continue;

    // Prioritize music/artist channels (Topic, VEVO, Official, Music, Records, Singer, Band)
    const isLikelyMusic =
      /topic|vevo|music|records|singer|band|beats|audio|sound|official|arijit|taylor|weeknd|drake|shreya|pritam|anirudh|diljit|badshah|honey|sonu|atif|bts|blackpink|eminem|billie|coldplay|ed sheeran|lana|dua|ariana|justin|selena|rihanna|kanye|travis/i.test(
        `${rawName} ${s.description || ''}`
      );
    if (!isLikelyMusic && favoriteArtists.length >= 10) continue;

    const cleanName = cleanChannelArtistName(rawName);
    const key = cleanName.toLowerCase();
    if (!cleanName || seenArtistLower.has(key)) continue;
    seenArtistLower.add(key);

    favoriteArtists.push({
      id: `art-${key.replace(/[^a-z0-9]+/g, '-').slice(0, 48)}`,
      name: cleanName,
      browseId: channelId,
      thumbnail: pickBestThumb(s.thumbnails),
    });
    if (favoriteArtists.length >= 20) break;
  }

  // Also derive top artists directly from liked songs if subscriptions had few music channels
  const artistCounts = new Map<string, { name: string; count: number; thumb: string }>();
  for (const tr of [...likedTracks, ...playlistTracks]) {
    const primary = tr.artist.split(/[,&•·]|feat\.|ft\./i)[0]?.trim();
    if (!primary || /^youtube music$/i.test(primary) || primary.length < 2) continue;
    const key = primary.toLowerCase();
    const prev = artistCounts.get(key);
    artistCounts.set(key, {
      name: prev?.name || primary,
      count: (prev?.count || 0) + 1,
      thumb: prev?.thumb || tr.coverUrl,
    });
  }
  const sortedFromTracks = [...artistCounts.values()].sort((a, b) => b.count - a.count);
  for (const entry of sortedFromTracks) {
    if (favoriteArtists.length >= 16) break;
    const key = entry.name.toLowerCase();
    if (seenArtistLower.has(key)) continue;
    seenArtistLower.add(key);
    favoriteArtists.push({
      id: `art-${key.replace(/[^a-z0-9]+/g, '-').slice(0, 48)}`,
      name: entry.name,
      thumbnail: entry.thumb,
    });
  }

  return {
    likedTracks,
    playlists,
    playlistTracks,
    favoriteArtists,
    recentHistoryTracks: [],
    source: 'youtube-api',
  };
}

const TASTE_PATTERNS: Array<{ tag: string; regex: RegExp }> = [
  { tag: 'Bollywood', regex: /arijit|pritam|shreya|atif|jubin|vishal|bollywood|hindi|darshan|arman|sonu|shankar|udit|alka|kumar sanu|sachin-jigar|amit trivedi/i },
  { tag: 'Punjabi', regex: /diljit|ap dhillon|karan aujla|sidhu|shubh|punjabi|guru randhawa|harrdy|b praak|parmish/i },
  { tag: 'Bengali', regex: /bengali|bangla|anupam|fossils|rupam|nachiketa|rabindra|shreya ghoshal|arindom|imran/i },
  { tag: 'South Indian', regex: /anirudh|rahman|thaman|devi sri|tamil|telugu|malayalam|sid sriram|ilayaraja|yuvan|harris/i },
  { tag: 'Pop', regex: /taylor swift|the weeknd|dua lipa|ariana|billie|olivia rodrigo|sabrina|charlie puth|shawn mendes|justin bieber|ed sheeran|bruno mars|pop/i },
  { tag: 'Hip-Hop & Rap', regex: /eminem|drake|kendrick|travis scott|kanye|divine|raftaar|kr\$na|seedhe maut|badshah|honey singh|rap|hip-hop/i },
  { tag: 'Lo-Fi & Chill', regex: /lofi|lo-fi|chill|ambient|rain|study|slowed|reverb|acoustic|unplugged/i },
  { tag: 'K-Pop', regex: /bts|blackpink|jungkook|newjeans|stray kids|twice|aespa|k-pop|kpop|korean/i },
  { tag: 'Rock & Indie', regex: /coldplay|imagine dragons|arctic monkeys|linkin park|local train|prateek kuhad|anuv jain|indie|rock|nirvana|queen/i },
  { tag: 'Electronic', regex: /alan walker|marshmello|martin garrix|avicii|calvin harris|daft punk|edm|house|synth|electronic/i },
];

export function buildPersonalizationProfile(params: {
  uid: string;
  likedTracks: Track[];
  playlists: UserPlaylist[];
  favoriteArtists: FavoriteArtist[];
  scrobbleHistory: ScrobbleEntry[];
  importedPlaylistsCount?: number;
  importedLikesCount?: number;
  importedArtistsCount?: number;
  importedHistoryCount?: number;
  source: 'youtube-api' | 'youtube-music-native' | 'cloud-profile';
}): UserPersonalizationProfile {
  const artistScores = new Map<string, { name: string; score: number }>();

  const bump = (raw: string, weight: number) => {
    const primary = raw.split(/[,&•·]|feat\.|ft\./i)[0]?.trim();
    if (!primary || primary.length < 2 || /^youtube music$/i.test(primary) || /^apu/i.test(primary)) {
      return;
    }
    const key = primary.toLowerCase();
    const prev = artistScores.get(key);
    artistScores.set(key, {
      name: prev?.name || primary,
      score: (prev?.score || 0) + weight,
    });
  };

  for (const a of params.favoriteArtists) bump(a.name, 4);
  for (const t of params.likedTracks) bump(t.artist, 3);
  for (const h of params.scrobbleHistory.slice(0, 40)) bump(h.artist, 2);

  const topArtists = [...artistScores.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((x) => x.name);

  const corpus = [
    ...topArtists,
    ...params.likedTracks.slice(0, 30).map((t) => `${t.title} ${t.artist} ${t.genre}`),
    ...params.playlists.slice(0, 12).map((p) => `${p.name} ${p.description} ${p.mood}`),
    ...params.scrobbleHistory.slice(0, 25).map((s) => `${s.title} ${s.artist}`),
  ].join(' ');

  const tasteTags = TASTE_PATTERNS.filter((p) => p.regex.test(corpus))
    .map((p) => p.tag)
    .slice(0, 5);

  const recommendedQuery =
    topArtists.length >= 2
      ? `${topArtists[0]} ${topArtists[1]} mix songs`
      : topArtists.length === 1
      ? `${topArtists[0]} best songs mix`
      : tasteTags.length > 0
      ? `${tasteTags[0]} top hits mix`
      : 'top trending music mix';

  return {
    uid: params.uid,
    topArtists,
    tasteTags,
    recommendedQuery,
    importedPlaylistsCount: params.importedPlaylistsCount ?? params.playlists.length,
    importedLikesCount: params.importedLikesCount ?? params.likedTracks.length,
    importedArtistsCount: params.importedArtistsCount ?? params.favoriteArtists.length,
    importedHistoryCount: params.importedHistoryCount ?? params.scrobbleHistory.length,
    source: params.source,
    lastSyncedAt: Date.now(),
  };
}
