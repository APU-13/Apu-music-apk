import type { Track } from '../types/music';

const PLAYBACK_SESSION_STORAGE_KEY = 'apu_music_playback_session_v1';
const MAX_SESSION_AGE_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const MAX_SAVED_QUEUE_TRACKS = 40;

export interface SavedPlaybackSession {
  track: Track;
  positionSec: number;
  durationSec: number;
  queueIds: string[];
  queueTracks: Track[];
  autoplayStartIndex: number | null;
  queueSourceLabel: string;
  savedAt: number;
}

function sanitizeTrackForStorage(track: Track): Track {
  // Strip bulky lyrics arrays so localStorage writes stay fast (<2ms) and never hit quota
  return {
    ...track,
    lyrics: [],
  };
}

export function loadPlaybackSession(): SavedPlaybackSession | null {
  try {
    const raw = localStorage.getItem(PLAYBACK_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedPlaybackSession>;
    if (
      !parsed ||
      !parsed.track ||
      typeof parsed.track.id !== 'string' ||
      typeof parsed.track.title !== 'string' ||
      typeof parsed.savedAt !== 'number'
    ) {
      return null;
    }
    if (Date.now() - parsed.savedAt > MAX_SESSION_AGE_MS) {
      return null;
    }
    const positionSec =
      typeof parsed.positionSec === 'number' && Number.isFinite(parsed.positionSec)
        ? Math.max(0, parsed.positionSec)
        : 0;
    const durationSec =
      typeof parsed.durationSec === 'number' && Number.isFinite(parsed.durationSec) && parsed.durationSec > 0
        ? parsed.durationSec
        : parsed.track.duration || 210;
    const queueIds = Array.isArray(parsed.queueIds)
      ? parsed.queueIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
      : [parsed.track.id];
    const queueTracks = Array.isArray(parsed.queueTracks)
      ? parsed.queueTracks.filter((t): t is Track => Boolean(t && typeof t.id === 'string' && typeof t.title === 'string'))
      : [parsed.track];

    return {
      track: parsed.track,
      positionSec: Math.min(Math.max(0, durationSec - 2), positionSec),
      durationSec,
      queueIds: queueIds.includes(parsed.track.id) ? queueIds : [parsed.track.id, ...queueIds],
      queueTracks: queueTracks.some((t) => t.id === parsed.track!.id)
        ? queueTracks
        : [parsed.track, ...queueTracks],
      autoplayStartIndex:
        typeof parsed.autoplayStartIndex === 'number' ? parsed.autoplayStartIndex : null,
      queueSourceLabel:
        typeof parsed.queueSourceLabel === 'string' && parsed.queueSourceLabel.trim()
          ? parsed.queueSourceLabel
          : 'YouTube Music Radio',
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

export function savePlaybackSession(input: {
  track: Track;
  positionSec: number;
  durationSec: number;
  queueIds: string[];
  trackMap: Map<string, Track>;
  autoplayStartIndex: number | null;
  queueSourceLabel: string;
}): void {
  try {
    const { track, positionSec, durationSec, queueIds, trackMap, autoplayStartIndex, queueSourceLabel } =
      input;
    if (!track || !track.id) return;

    const currentIdx = queueIds.indexOf(track.id);
    const sliceStart = currentIdx >= 0 ? Math.max(0, currentIdx - 3) : 0;
    const trimmedIds = queueIds.slice(sliceStart, sliceStart + MAX_SAVED_QUEUE_TRACKS);
    if (!trimmedIds.includes(track.id)) {
      trimmedIds.unshift(track.id);
    }

    const queueTracks: Track[] = [];
    const seen = new Set<string>();
    for (const id of trimmedIds) {
      if (seen.has(id)) continue;
      const found = id === track.id ? track : trackMap.get(id);
      if (found) {
        seen.add(id);
        queueTracks.push(sanitizeTrackForStorage(found));
      }
    }

    const adjustedAutoplayStart =
      autoplayStartIndex !== null
        ? Math.max(1, autoplayStartIndex - sliceStart)
        : null;

    const snapshot: SavedPlaybackSession = {
      track: sanitizeTrackForStorage(track),
      positionSec: Math.max(0, Math.floor(positionSec)),
      durationSec: Math.max(1, Math.floor(durationSec || track.duration || 210)),
      queueIds: trimmedIds,
      queueTracks,
      autoplayStartIndex:
        adjustedAutoplayStart !== null && adjustedAutoplayStart <= trimmedIds.length
          ? adjustedAutoplayStart
          : null,
      queueSourceLabel: queueSourceLabel || 'YouTube Music Radio',
      savedAt: Date.now(),
    };

    localStorage.setItem(PLAYBACK_SESSION_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore storage quota errors
  }
}

export function clearPlaybackSession(): void {
  try {
    localStorage.removeItem(PLAYBACK_SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}
