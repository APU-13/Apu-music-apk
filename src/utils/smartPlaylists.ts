import type { ScrobbleEntry, Track } from '../types/music';

export interface SmartAutoPlaylist {
  id: string;
  title: string;
  subtitle: string;
  updatedLabel: string;
  accentFrom: string;
  accentTo: string;
  tracks: Track[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const CHILL_KEYWORDS =
  /\b(lofi|lo-fi|chill|acoustic|unplugged|rain|night|midnight|slowed|reverb|ambient|piano|sleep|calm|soft|soul|ballad|dream)\b/i;

/**
 * Pure deterministic selector that generates 5 self-updating Smart Auto-Playlists
 * directly from real playback history, liked songs, and offline library state.
 */
export function buildSmartAutoPlaylists(params: {
  allTracks: Track[];
  trackMap: Map<string, Track>;
  scrobbleHistory: ScrobbleEntry[];
  likedTrackIds: string[];
  downloadedIds: Set<string>;
}): SmartAutoPlaylist[] {
  const { allTracks, trackMap, scrobbleHistory, likedTrackIds, downloadedIds } = params;
  const now = Date.now();
  const days14Ago = now - 14 * DAY_MS;
  const days30Ago = now - 30 * DAY_MS;
  const days7Ago = now - 7 * DAY_MS;

  const counts14d = new Map<string, number>();
  const counts30d = new Map<string, number>();
  const nightCounts = new Map<string, number>();
  const lastPlayedAt = new Map<string, number>();

  for (const entry of scrobbleHistory) {
    const prevLast = lastPlayedAt.get(entry.trackId) || 0;
    if (entry.playedAt > prevLast) {
      lastPlayedAt.set(entry.trackId, entry.playedAt);
    }
    if (entry.playedAt >= days14Ago) {
      counts14d.set(entry.trackId, (counts14d.get(entry.trackId) || 0) + 1);
    }
    if (entry.playedAt >= days30Ago) {
      counts30d.set(entry.trackId, (counts30d.get(entry.trackId) || 0) + 1);
    }
    const hr = new Date(entry.playedAt).getHours();
    if (hr >= 21 || hr <= 4) {
      nightCounts.set(entry.trackId, (nightCounts.get(entry.trackId) || 0) + 1);
    }
  }

  const resolveSorted = (map: Map<string, number>, limit = 25): Track[] =>
    Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t))
      .slice(0, limit);

  // 1. On Repeat (last 14 days most played)
  const onRepeatTracks = resolveSorted(counts14d, 20);

  // 2. Most Played This Month (last 30 days)
  const monthlyTopTracks = resolveSorted(counts30d, 25);

  // 3. Forgotten Favorites (liked songs not played in the last 7 days, or older liked tracks)
  const likedTracks = likedTrackIds
    .map((id) => trackMap.get(id))
    .filter((t): t is Track => Boolean(t));
  const unplayedRecently = likedTracks.filter((t) => {
    const last = lastPlayedAt.get(t.id) || 0;
    return last === 0 || last < days7Ago;
  });
  const forgottenFavorites = (
    unplayedRecently.length > 0 ? unplayedRecently : [...likedTracks].reverse()
  ).slice(0, 25);

  // 4. Late Night & Chill (nighttime plays + calm/lofi/acoustic tracks)
  const nightTracks = resolveSorted(nightCounts, 20);
  const nightIds = new Set(nightTracks.map((t) => t.id));
  const chillMatches = allTracks.filter(
    (t) =>
      !nightIds.has(t.id) &&
      (CHILL_KEYWORDS.test(t.title) ||
        CHILL_KEYWORDS.test(t.album || '') ||
        CHILL_KEYWORDS.test(t.genre || '') ||
        CHILL_KEYWORDS.test(t.mood || ''))
  );
  const lateNightTracks = [...nightTracks, ...chillMatches].slice(0, 25);

  // 5. Offline Ready (downloaded + imported local songs)
  const offlineTracks = allTracks
    .filter((t) => downloadedIds.has(t.id) || Boolean(t.isLocalImport))
    .slice(0, 40);

  const candidates: SmartAutoPlaylist[] = [
    {
      id: 'smart-on-repeat',
      title: 'On Repeat',
      subtitle: 'Songs you played most in the last 2 weeks',
      updatedLabel: 'Auto-updated · 14d',
      accentFrom: '#fa243c',
      accentTo: '#9f1239',
      tracks: onRepeatTracks,
    },
    {
      id: 'smart-monthly-top',
      title: 'Most Played This Month',
      subtitle: 'Your top rotation over the past 30 days',
      updatedLabel: 'Auto-updated · 30d',
      accentFrom: '#e11d48',
      accentTo: '#581c87',
      tracks: monthlyTopTracks,
    },
    {
      id: 'smart-forgotten-favorites',
      title: 'Forgotten Favorites',
      subtitle: 'Liked songs you have not revisited lately',
      updatedLabel: 'Auto-updated · Rediscover',
      accentFrom: '#ea580c',
      accentTo: '#9a3412',
      tracks: forgottenFavorites,
    },
    {
      id: 'smart-late-night',
      title: 'Late Night & Chill',
      subtitle: 'After-hours listens and calm atmospheric cuts',
      updatedLabel: 'Auto-updated · Night mix',
      accentFrom: '#2563eb',
      accentTo: '#1e1b4b',
      tracks: lateNightTracks,
    },
    {
      id: 'smart-offline-ready',
      title: 'Offline Ready',
      subtitle: 'Instant playback without internet or data',
      updatedLabel: 'Auto-updated · Local vault',
      accentFrom: '#059669',
      accentTo: '#064e3b',
      tracks: offlineTracks,
    },
  ];

  return candidates.filter((pl) => pl.tracks.length > 0);
}
