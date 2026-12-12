import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Download,
  Heart,
  ListPlus,
  Loader2,
  MoreVertical,
  Pause,
  Pin,
  PinOff,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Shuffle,
  UserCheck,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  FavoriteArtist,
  ReleaseRadarItem,
  ScrobbleEntry,
  Track,
  UserPlaylist,
} from '../types/music';
import type { UserPersonalizationProfile } from '../services/googlePersonalization';
import type { SavedPlaybackSession } from '../utils/playbackSession';
import { apiUrl } from '../utils/apiBase';
import { nativeHaptic } from '../utils/nativeBridge';
import { ytItemToTrack, type YouTubeResultItem } from './YouTubeStreamView';

interface HomeMoodChip {
  label: string;
  params: string;
  selected?: boolean;
}

interface HomeCardItem {
  id: string;
  title: string;
  subtitle: string;
  thumbnail: string;
  videoId?: string;
  browseId?: string;
  playlistId?: string;
  kind: 'song' | 'album' | 'playlist' | 'artist' | 'video';
}

interface HomeShelf {
  title: string;
  kind: 'songs' | 'cards';
  songs?: YouTubeResultItem[];
  cards?: HomeCardItem[];
}

interface BrowseCollection {
  browseId?: string;
  title: string;
  subtitle: string;
  thumbnail: string;
  kind: 'artist' | 'album' | 'playlist';
  tracks: Track[];
}

interface BitChordHomeViewProps {
  allTracks: Track[];
  trackMap: Map<string, Track>;
  scrobbleHistory: ScrobbleEntry[];
  likedTrackIds: string[];
  favoriteArtists: FavoriteArtist[];
  downloadedIds: Set<string>;
  downloadingIds: Set<string>;
  savedTrackIds: Set<string>;
  currentTrack: Track;
  isPlaying: boolean;
  isOnline: boolean;
  effectiveOfflineMode: boolean;
  onPlayTrack: (track: Track, queueList: Track[]) => void;
  onTogglePlay: () => void;
  onPlayNext: (track: Track) => void;
  onAddToLibrary: (track: Track) => void;
  onToggleLike: (trackId: string) => void;
  onToggleFavoriteArtist: (artist: Omit<FavoriteArtist, 'favoritedAt'>) => void;
  onOpenArtistSearch?: (artistName: string) => void;
  onToggleDownload: (trackId: string) => void;
  onOpenMoodMix: () => void;
  onOpenReplay: () => void;
  onDisableOfflineMode: () => void;
  hideTopPicks?: boolean;
  hideHomeMoods?: boolean;
  hideRecents?: boolean;
  hideHomeVideos?: boolean;
  userName?: string | null;
  userPhotoUrl?: string | null;
  isSignedIn?: boolean;
  isSyncingGoogle?: boolean;
  personalization?: UserPersonalizationProfile | null;
  playlists?: UserPlaylist[];
  onSignIn?: () => void;
  onRefreshGoogleSync?: () => void;
  onOpenPlaylist?: (playlist: UserPlaylist) => void;
  onPlayPlaylist?: (playlist: UserPlaylist) => void;
  onTogglePinPlaylist?: (playlistId: string) => void;
  onOpenLikedSongs?: () => void;
  resumeCheckpoint?: SavedPlaybackSession | null;
  onResumeLastSession?: () => void;
  onDismissResumeCard?: () => void;
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  onRegisterHomeBackHandler?: (fn: (() => boolean) | null) => void;
}

const MUSIC_QUOTES: readonly string[] = [
  "Never be ashamed of trying. Effortlessness is a myth.",
  "I'm intimidated by the fear of being average.",
  "You are not the opinion of someone who doesn't know you.",
  "Fearless is getting back up and fighting for what you want over and over again.",
  "I've always strived to be successful, not famous.",
  "People haven't always been there for me, but music always has.",
  "Everything I learn, I synthesize into music.",
  "Songwriting is the ultimate form of self-expression.",
  "If you're horrible to me, I'm going to write a song about it, and you won't like it.",
  "Music is art, and art is important and rare.",
  "No matter what happens in life, be good to people.",
  "A lot of the time, when we lose things, we gain things too.",
  "You're always going to know more in the future than you know now.",
  "People are going to judge you anyway, so you might as well do what you want.",
  "Just be yourself, there is no one better.",
  "I had a marvelous time ruining everything.",
  "Long live all the magic we made.",
  "Everything you lose is a step you take.",
  "I don't dress for women, I don't dress for men, lately I've been dressing for revenge.",
  "Step into the daylight and let it go.",
];

const QUOTE_STORAGE_KEY = 'apu_music_home_quote_v1';
const QUOTE_ROTATE_MS = 10 * 60 * 1000; // 10 minutes

interface QuoteDeckState {
  order: number[];
  cursor: number;
  updatedAt: number;
}

function createShuffledOrder(excludeFirst?: number): number[] {
  const arr = MUSIC_QUOTES.map((_, i) => i);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  if (excludeFirst !== undefined && arr[0] === excludeFirst && arr.length > 1) {
    const tmp = arr[0];
    arr[0] = arr[1];
    arr[1] = tmp;
  }
  return arr;
}

function loadOrAdvanceQuoteDeck(forceAdvance = false): QuoteDeckState {
  const now = Date.now();
  try {
    const raw = localStorage.getItem(QUOTE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as QuoteDeckState;
      if (
        Array.isArray(parsed.order) &&
        parsed.order.length === MUSIC_QUOTES.length &&
        typeof parsed.cursor === 'number' &&
        typeof parsed.updatedAt === 'number'
      ) {
        const elapsed = now - parsed.updatedAt;
        if (!forceAdvance && elapsed >= 0 && elapsed < QUOTE_ROTATE_MS) {
          return parsed;
        }
        const steps = forceAdvance ? 1 : Math.max(1, Math.floor(elapsed / QUOTE_ROTATE_MS));
        const nextCursor = parsed.cursor + steps;
        if (nextCursor < parsed.order.length) {
          const nextState: QuoteDeckState = {
            order: parsed.order,
            cursor: nextCursor,
            updatedAt: now,
          };
          localStorage.setItem(QUOTE_STORAGE_KEY, JSON.stringify(nextState));
          return nextState;
        }
        const currentQuoteIdx = parsed.order[parsed.cursor % parsed.order.length];
        const reshuffled: QuoteDeckState = {
          order: createShuffledOrder(currentQuoteIdx),
          cursor: 0,
          updatedAt: now,
        };
        localStorage.setItem(QUOTE_STORAGE_KEY, JSON.stringify(reshuffled));
        return reshuffled;
      }
    }
  } catch {
    // fallback to fresh deck
  }
  const fresh: QuoteDeckState = {
    order: createShuffledOrder(),
    cursor: 0,
    updatedAt: now,
  };
  try {
    localStorage.setItem(QUOTE_STORAGE_KEY, JSON.stringify(fresh));
  } catch {
    // ignore storage errors
  }
  return fresh;
}

function getGreeting(now: Date = new Date()): string {
  const hr = now.getHours();
  if (hr >= 5 && hr < 12) return 'Good Morning';
  if (hr >= 12 && hr < 17) return 'Good Afternoon';
  if (hr >= 17 && hr < 21) return 'Good Evening';
  return 'Good Night';
}

function fmtTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

export const BitChordHomeView: React.FC<BitChordHomeViewProps> = ({
  allTracks,
  trackMap,
  scrobbleHistory,
  likedTrackIds,
  favoriteArtists,
  downloadedIds,
  downloadingIds,
  savedTrackIds,
  currentTrack,
  isPlaying,
  isOnline,
  effectiveOfflineMode,
  onPlayTrack,
  onTogglePlay,
  onPlayNext,
  onAddToLibrary,
  onToggleLike,
  onToggleFavoriteArtist,
  onOpenArtistSearch,
  onToggleDownload,
  onOpenMoodMix,
  onOpenReplay,
  onDisableOfflineMode,
  hideTopPicks = false,
  hideHomeMoods = false,
  hideRecents = false,
  hideHomeVideos = false,
  userName,
  userPhotoUrl,
  isSignedIn = false,
  isSyncingGoogle = false,
  personalization,
  playlists = [],
  onSignIn,
  onRefreshGoogleSync,
  onOpenPlaylist,
  onPlayPlaylist,
  onTogglePinPlaylist,
  onOpenLikedSongs,
  resumeCheckpoint,
  onResumeLastSession,
  onDismissResumeCard,
  scrollContainerRef,
  onRegisterHomeBackHandler,
}) => {
  const pinnedPlaylists = useMemo(
    () =>
      playlists
        .filter((p) => Boolean(p.isPinned))
        .sort((a, b) => (b.pinnedAt || 0) - (a.pinnedAt || 0)),
    [playlists]
  );
  const [chips, setChips] = useState<HomeMoodChip[]>([]);
  const [activeMoodParams, setActiveMoodParams] = useState<string>('');
  const [quickPicks, setQuickPicks] = useState<Track[]>([]);
  const [quickPickViewsMap, setQuickPickViewsMap] = useState<Record<string, string>>({});
  const [shelves, setShelves] = useState<HomeShelf[]>([]);
  const [loadingHome, setLoadingHome] = useState(false);
  const [homeError, setHomeError] = useState<string | null>(null);
  const [homeRefreshTick, setHomeRefreshTick] = useState(0);
  const [personalMixTracks, setPersonalMixTracks] = useState<Track[]>([]);
  const [loadingPersonalMix, setLoadingPersonalMix] = useState(false);
  const [releaseRadarItems, setReleaseRadarItems] = useState<ReleaseRadarItem[]>([]);
  const [loadingReleaseRadar, setLoadingReleaseRadar] = useState(false);
  const [releaseRadarRefreshTick, setReleaseRadarRefreshTick] = useState(0);

  const [openedCollection, setOpenedCollection] = useState<BrowseCollection | null>(null);
  const [collectionLoading, setCollectionLoading] = useState(false);

  // Speed Dial pagination, Song mixes 3-dot action sheet, and Pull-to-Refresh state
  const [speedDialPage, setSpeedDialPage] = useState(0);
  const speedDialScrollRef = useRef<HTMLDivElement | null>(null);
  const [actionSheetTrack, setActionSheetTrack] = useState<Track | null>(null);
  const [pullOffset, setPullOffset] = useState(0);
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);
  const pullStartYRef = useRef<number | null>(null);
  const pullActiveRef = useRef(false);

  const firstName = userName?.trim().split(/\s+/)[0] || '';

  // Register Home's inner back handler (closes 3-dot song sheet or artist/album collection first)
  useEffect(() => {
    if (!onRegisterHomeBackHandler) return;
    onRegisterHomeBackHandler(() => {
      if (actionSheetTrack) {
        setActionSheetTrack(null);
        return true;
      }
      if (openedCollection) {
        setOpenedCollection(null);
        return true;
      }
      return false;
    });
    return () => onRegisterHomeBackHandler(null);
  }, [onRegisterHomeBackHandler, actionSheetTrack, openedCollection]);

  // Load real YouTube Music Home feed & Mood Chips
  useEffect(() => {
    if (!isOnline || effectiveOfflineMode) {
      setLoadingHome(false);
      setIsPullRefreshing(false);
      return;
    }
    const controller = new AbortController();
    setLoadingHome(true);
    setHomeError(null);

    const qs = new URLSearchParams();
    if (activeMoodParams) qs.set('params', activeMoodParams);
    if (homeRefreshTick > 0) qs.set('refresh', String(homeRefreshTick));
    const url = apiUrl(`/api/youtube/home${qs.toString() ? `?${qs.toString()}` : ''}`);

    void fetch(url, { signal: controller.signal })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok) throw new Error(d.error || 'Could not load Home feed.');
        if (Array.isArray(d.chips) && d.chips.length > 0 && chips.length === 0) {
          setChips(d.chips as HomeMoodChip[]);
        }
        const rawPicks = Array.isArray(d.quickPicks) ? (d.quickPicks as YouTubeResultItem[]) : [];
        const rawShelves = Array.isArray(d.shelves) ? (d.shelves as HomeShelf[]) : [];
        const viewsLookup: Record<string, string> = {};
        const recordViews = (item: YouTubeResultItem) => {
          const trackId = `yt-${item.videoId}`;
          const viewStr = (item as YouTubeResultItem & { views?: string }).views;
          if (viewStr && viewStr.trim()) {
            viewsLookup[trackId] = viewStr.trim();
          }
        };
        rawPicks.forEach(recordViews);
        rawShelves.forEach((s) => {
          if (s.kind === 'songs' && Array.isArray(s.songs)) {
            s.songs.forEach(recordViews);
          }
        });
        setQuickPickViewsMap(viewsLookup);
        setQuickPicks(rawPicks.map(ytItemToTrack));
        setShelves(rawShelves);
      })
      .catch((err) => {
        if ((err as Error).name === 'AbortError') return;
        setHomeError(err instanceof Error ? err.message : 'Unable to reach YouTube Music Home.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingHome(false);
          setIsPullRefreshing(false);
        }
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMoodParams, isOnline, effectiveOfflineMode, homeRefreshTick]);

  // Trigger a fresh pull-to-refresh Home reload
  const triggerHomeRefresh = useCallback(() => {
    if (!isOnline || effectiveOfflineMode) return;
    nativeHaptic('medium');
    setIsPullRefreshing(true);
    setHomeRefreshTick((t) => t + 1);
    setReleaseRadarRefreshTick((t) => t + 1);
    onRefreshGoogleSync?.();
  }, [isOnline, effectiveOfflineMode, onRefreshGoogleSync]);

  // Touch Pull-to-Refresh handlers (strictly active when parent scroll viewport is at top)
  const handleHomeTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (isPullRefreshing || e.touches.length !== 1) return;
      const scrollEl = scrollContainerRef?.current;
      const atTop = scrollEl ? scrollEl.scrollTop <= 2 : window.scrollY <= 2;
      if (!atTop) {
        pullStartYRef.current = null;
        pullActiveRef.current = false;
        return;
      }
      pullStartYRef.current = e.touches[0].clientY;
      pullActiveRef.current = true;
    },
    [isPullRefreshing, scrollContainerRef]
  );

  const handleHomeTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (!pullActiveRef.current || pullStartYRef.current === null || e.touches.length !== 1) return;
      const scrollEl = scrollContainerRef?.current;
      if (scrollEl && scrollEl.scrollTop > 2) {
        pullActiveRef.current = false;
        pullStartYRef.current = null;
        setPullOffset(0);
        return;
      }
      const deltaY = e.touches[0].clientY - pullStartYRef.current;
      if (deltaY > 6) {
        const damped = Math.min(76, Math.round((deltaY - 6) * 0.48));
        setPullOffset(damped);
      } else {
        setPullOffset(0);
      }
    },
    [scrollContainerRef]
  );

  const handleHomeTouchEnd = useCallback(() => {
    if (pullActiveRef.current && pullOffset >= 52) {
      triggerHomeRefresh();
    }
    pullStartYRef.current = null;
    pullActiveRef.current = false;
    setPullOffset(0);
  }, [pullOffset, triggerHomeRefresh]);

  // 3x3 Swipeable Speed Dial Pool: Priority merge of Recent plays -> Liked songs -> Live Quick Picks -> Library
  const speedDialTracks = useMemo(() => {
    const out: Track[] = [];
    const seen = new Set<string>();
    const pushTrack = (t?: Track | null) => {
      if (!t || !t.id || !t.coverUrl || seen.has(t.id)) return;
      if (out.length >= 27) return;
      seen.add(t.id);
      out.push(t);
    };

    // When a mood filter chip is actively selected, prioritize live mood tracks first
    if (activeMoodParams) {
      quickPicks.forEach(pushTrack);
      shelves.forEach((s) => {
        if (s.kind === 'songs' && Array.isArray(s.songs)) {
          s.songs.map(ytItemToTrack).forEach(pushTrack);
        }
      });
    }

    // 1. Recent listening history
    for (const entry of scrobbleHistory) {
      pushTrack(trackMap.get(entry.trackId));
      if (out.length >= 10 && !effectiveOfflineMode) break;
    }
    // 2. Liked songs
    for (const id of likedTrackIds) {
      pushTrack(trackMap.get(id));
      if (out.length >= 16 && !effectiveOfflineMode) break;
    }
    // 3. Live YouTube Music Quick Picks (Official Audio prioritized)
    if (!effectiveOfflineMode && isOnline) {
      quickPicks.forEach(pushTrack);
      shelves.forEach((s) => {
        if (s.kind === 'songs' && Array.isArray(s.songs)) {
          s.songs.map(ytItemToTrack).forEach(pushTrack);
        }
      });
    }
    // 4. Fallback to saved/local library tracks so Speed Dial always has vibrant covers offline too
    allTracks.forEach(pushTrack);

    return out.slice(0, 27);
  }, [
    activeMoodParams,
    scrobbleHistory,
    likedTrackIds,
    trackMap,
    quickPicks,
    shelves,
    allTracks,
    effectiveOfflineMode,
    isOnline,
  ]);

  const speedDialPages = useMemo(() => {
    const pages: Track[][] = [];
    for (let i = 0; i < speedDialTracks.length; i += 9) {
      const slice = speedDialTracks.slice(i, i + 9);
      if (slice.length > 0) pages.push(slice);
      if (pages.length >= 3) break;
    }
    return pages;
  }, [speedDialTracks]);

  // Reset Speed Dial scroll to page 0 when mood chip changes
  useEffect(() => {
    setSpeedDialPage(0);
    if (speedDialScrollRef.current) {
      speedDialScrollRef.current.scrollTo({ left: 0, behavior: 'auto' });
    }
  }, [activeMoodParams]);

  // "Song mixes" Horizontal 4-Row Carousel Pool (prioritizes fresh live songs not on Speed Dial page 1)
  const songMixTracks = useMemo(() => {
    const out: Track[] = [];
    const seen = new Set<string>();
    const pageOneIds = new Set((speedDialPages[0] || []).map((t) => t.id));
    const pushIfNew = (t?: Track | null, skipPageOne = false) => {
      if (!t || !t.id || !t.coverUrl || seen.has(t.id)) return;
      if (skipPageOne && pageOneIds.has(t.id)) return;
      if (out.length >= 20) return;
      seen.add(t.id);
      out.push(t);
    };

    const shelfSongsList: Track[] = [];
    shelves.forEach((s) => {
      if (s.kind === 'songs' && Array.isArray(s.songs)) {
        s.songs.forEach((item) => shelfSongsList.push(ytItemToTrack(item)));
      }
    });

    // Pass 1: Fresh songs not already displayed on Speed Dial page 1
    shelfSongsList.forEach((t) => pushIfNew(t, true));
    quickPicks.forEach((t) => pushIfNew(t, true));
    personalMixTracks.forEach((t) => pushIfNew(t, true));

    // Pass 2: Allow remaining tracks if we have fewer than 12 songs
    if (out.length < 12) {
      quickPicks.forEach((t) => pushIfNew(t, false));
      shelfSongsList.forEach((t) => pushIfNew(t, false));
      allTracks.forEach((t) => pushIfNew(t, false));
    }

    return out.slice(0, 20);
  }, [shelves, quickPicks, personalMixTracks, allTracks, speedDialPages]);

  const songMixColumns = useMemo(() => {
    const cols: Track[][] = [];
    for (let i = 0; i < songMixTracks.length; i += 4) {
      cols.push(songMixTracks.slice(i, i + 4));
    }
    return cols;
  }, [songMixTracks]);

  // Fetch personalized "Made Just For {FirstName}" mix based on the user's synced Google listening taste
  const personalQuery = personalization?.recommendedQuery || '';
  useEffect(() => {
    if (!isSignedIn || !personalQuery || !isOnline || effectiveOfflineMode) {
      setPersonalMixTracks([]);
      return;
    }
    const controller = new AbortController();
    setLoadingPersonalMix(true);
    void fetch(
      apiUrl(`/api/youtube/search?q=${encodeURIComponent(personalQuery)}&filter=songs`),
      { signal: controller.signal }
    )
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok) return;
        const list = Array.isArray(d.songs)
          ? (d.songs as YouTubeResultItem[]).slice(0, 12).map(ytItemToTrack)
          : [];
        setPersonalMixTracks(list);
      })
      .catch(() => {
        // ignore abort or transient failure
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingPersonalMix(false);
      });

    return () => controller.abort();
  }, [isSignedIn, personalQuery, isOnline, effectiveOfflineMode]);

  // Build prioritized artist list for Artist Release Radar (favorite artists + Google taste + top scrobbled artists)
  const radarArtists = useMemo(() => {
    const list: string[] = [];
    const seen = new Set<string>();
    const pushArtist = (raw: string) => {
      const primary = raw
        .split(/[,&•·]|feat\.|ft\./i)[0]
        ?.trim();
      if (!primary || primary.length < 2) return;
      const lower = primary.toLowerCase();
      if (lower === 'various artists' || lower === 'unknown artist' || lower === 'youtube music') return;
      if (seen.has(lower)) return;
      seen.add(lower);
      list.push(primary);
    };

    for (const fa of favoriteArtists) {
      pushArtist(fa.name);
      if (list.length >= 6) return list;
    }
    for (const top of personalization?.topArtists || []) {
      pushArtist(top);
      if (list.length >= 6) return list;
    }
    const artistCounts = new Map<string, { name: string; count: number }>();
    for (const entry of scrobbleHistory) {
      const primary = entry.artist.split(/[,&•·]|feat\.|ft\./i)[0]?.trim();
      if (!primary || primary.length < 2) continue;
      const key = primary.toLowerCase();
      const prev = artistCounts.get(key);
      if (prev) prev.count += 1;
      else artistCounts.set(key, { name: primary, count: 1 });
    }
    const rankedHistory = Array.from(artistCounts.values()).sort((a, b) => b.count - a.count);
    for (const item of rankedHistory) {
      pushArtist(item.name);
      if (list.length >= 6) break;
    }
    return list;
  }, [favoriteArtists, personalization?.topArtists, scrobbleHistory]);

  const radarArtistsKey = radarArtists.join(',');

  // Fetch Artist Release Radar with 30-minute localStorage cache (instant on reopen, refreshable on demand)
  useEffect(() => {
    if (!radarArtistsKey || !isOnline || effectiveOfflineMode) {
      if (!radarArtistsKey) setReleaseRadarItems([]);
      setLoadingReleaseRadar(false);
      return;
    }

    const cacheStorageKey = 'apu_release_radar_cache_v1';
    const isManualRefresh = releaseRadarRefreshTick > 0;
    if (!isManualRefresh) {
      try {
        const raw = localStorage.getItem(cacheStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            key: string;
            items: ReleaseRadarItem[];
            savedAt: number;
          };
          if (
            parsed &&
            parsed.key === radarArtistsKey &&
            Array.isArray(parsed.items) &&
            Date.now() - parsed.savedAt < 30 * 60 * 1000
          ) {
            setReleaseRadarItems(parsed.items);
            setLoadingReleaseRadar(false);
            return;
          }
        }
      } catch {
        // ignore cache errors
      }
    }

    const controller = new AbortController();
    setLoadingReleaseRadar(true);
    const forceParam = isManualRefresh ? '&force=1' : '';
    void fetch(
      apiUrl(`/api/youtube/release-radar?artists=${encodeURIComponent(radarArtistsKey)}${forceParam}`),
      { signal: controller.signal }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (controller.signal.aborted || !data) return;
        const items = Array.isArray(data.items) ? (data.items as ReleaseRadarItem[]) : [];
        setReleaseRadarItems(items);
        try {
          localStorage.setItem(
            cacheStorageKey,
            JSON.stringify({ key: radarArtistsKey, items, savedAt: Date.now() })
          );
        } catch {
          // ignore storage quota
        }
      })
      .catch(() => {
        // ignore abort or transient network error
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingReleaseRadar(false);
      });

    return () => controller.abort();
  }, [radarArtistsKey, isOnline, effectiveOfflineMode, releaseRadarRefreshTick]);

  // "Listen Again" / Jump Back In tiles (real user listening history + favorites)
  const listenAgainTracks = useMemo(() => {
    const seen = new Set<string>();
    const list: Track[] = [];
    for (const entry of scrobbleHistory) {
      const t = trackMap.get(entry.trackId);
      if (t && !seen.has(t.id)) {
        if (effectiveOfflineMode && !downloadedIds.has(t.id) && !t.isLocalImport) continue;
        seen.add(t.id);
        list.push(t);
      }
      if (list.length >= 6) break;
    }
    for (const id of likedTrackIds) {
      if (list.length >= 6) break;
      const t = trackMap.get(id);
      if (t && !seen.has(t.id)) {
        if (effectiveOfflineMode && !downloadedIds.has(t.id) && !t.isLocalImport) continue;
        seen.add(t.id);
        list.push(t);
      }
    }
    for (const t of allTracks) {
      if (list.length >= 6) break;
      if (!seen.has(t.id)) {
        if (effectiveOfflineMode && !downloadedIds.has(t.id) && !t.isLocalImport) continue;
        seen.add(t.id);
        list.push(t);
      }
    }
    return list;
  }, [scrobbleHistory, likedTrackIds, allTracks, trackMap, effectiveOfflineMode, downloadedIds]);

  const offlineStudioTracks = useMemo(
    () =>
      allTracks.filter((t) => {
        if (t.source === 'youtube') return false;
        if (effectiveOfflineMode && !downloadedIds.has(t.id) && !t.isLocalImport) return false;
        return true;
      }),
    [allTracks, effectiveOfflineMode, downloadedIds]
  );

  // Open a YouTube Music Home Carousel Card (Album / Playlist / Artist) or play a Song Card directly
  const handleCardClick = async (card: HomeCardItem) => {
    if (card.videoId && card.kind === 'song') {
      const track = ytItemToTrack({
        videoId: card.videoId,
        title: card.title,
        artist: card.subtitle || 'YouTube Music',
        durationSec: 210,
        thumbnail: card.thumbnail,
      });
      onPlayTrack(track, [track]);
      return;
    }

    const targetBrowseId = card.browseId || (card.playlistId ? `VL${card.playlistId}` : '');
    if (!targetBrowseId) return;

    setCollectionLoading(true);
    try {
      const resp = await fetch(apiUrl(`/api/youtube/browse/${encodeURIComponent(targetBrowseId)}`));
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not open playlist.');
      const mapped = Array.isArray(data.tracks)
        ? (data.tracks as YouTubeResultItem[]).map(ytItemToTrack)
        : [];
      setOpenedCollection({
        browseId: data.browseId || targetBrowseId,
        title: data.title || card.title,
        subtitle: data.subtitle || card.subtitle,
        thumbnail: data.thumbnail || card.thumbnail,
        kind: data.kind || 'playlist',
        tracks: mapped,
      });
    } catch {
      // Fallback: if browse fails and card has videoId, play it directly
      if (card.videoId) {
        const track = ytItemToTrack({
          videoId: card.videoId,
          title: card.title,
          artist: card.subtitle || 'YouTube Music',
          durationSec: 210,
          thumbnail: card.thumbnail,
        });
        onPlayTrack(track, [track]);
      }
    } finally {
      setCollectionLoading(false);
    }
  };

  // Open or play an Artist Release Radar card (1-tap play for singles/songs, album view for Albums/EPs)
  const handleReleaseRadarClick = (item: ReleaseRadarItem) => {
    if (item.videoId) {
      const track = ytItemToTrack({
        videoId: item.videoId,
        title: item.title,
        artist: item.artist,
        durationSec: item.durationSec || 210,
        thumbnail: item.thumbnail,
      });
      onPlayTrack(track, [track]);
      return;
    }
    if (item.browseId) {
      void handleCardClick({
        id: item.id,
        title: item.title,
        subtitle: item.artist,
        thumbnail: item.thumbnail,
        browseId: item.browseId,
        kind: 'album',
      });
    }
  };

  // Loading an opened Home Playlist/Album Collection
  if (collectionLoading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center gap-3 text-zinc-500 dark:text-zinc-400">
        <Loader2 className="w-7 h-7 animate-spin text-[#fa243c]" />
        <p className="text-sm font-medium">Loading tracks...</p>
      </div>
    );
  }

  // Opened BitChord Editorial Playlist / Album Detail View
  if (openedCollection) {
    return (
      <div className="space-y-8">
        <button
          type="button"
          onClick={() => setOpenedCollection(null)}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#fa233b] dark:text-[#ff375f] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Home
        </button>

        <section
          className="rounded-3xl border border-zinc-200/80 dark:border-white/10 p-6 sm:p-8 flex flex-col sm:flex-row items-center sm:items-end gap-6"
          style={{
            background:
              'linear-gradient(135deg, rgba(250, 36, 60, 0.2) 0%, rgba(28, 28, 30, 0.08) 72%)',
          }}
        >
          <img
            src={openedCollection.thumbnail}
            alt={openedCollection.title}
            referrerPolicy="no-referrer"
            className={`w-36 h-36 sm:w-44 sm:h-44 object-cover shadow-2xl border border-white/15 shrink-0 ${
              openedCollection.kind === 'artist' ? 'rounded-full' : 'rounded-2xl'
            }`}
          />
          <div className="flex-1 min-w-0 text-center sm:text-left space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#fa233b] dark:text-[#ff375f]">
              {openedCollection.kind === 'artist'
                ? 'Artist'
                : openedCollection.kind === 'album'
                ? 'Album'
                : 'Curated Mix'}
            </p>
            <h2 className="text-3xl sm:text-4xl font-display font-bold tracking-tight [text-wrap:balance]">
              {openedCollection.title}
            </h2>
            {openedCollection.subtitle && (
              <p className="text-sm text-zinc-600 dark:text-zinc-300 line-clamp-2 max-w-2xl">
                {openedCollection.subtitle}
              </p>
            )}
            {openedCollection.tracks.length > 0 && (
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => onPlayTrack(openedCollection.tracks[0], openedCollection.tracks)}
                  className="min-h-[44px] px-6 rounded-xl bg-[#fa243c] hover:bg-[#e61e35] text-white font-semibold text-sm flex items-center gap-2 shadow-md shadow-[#fa243c]/25 whitespace-nowrap shrink-0"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Play All
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const shuf = [...openedCollection.tracks].sort(() => Math.random() - 0.5);
                    onPlayTrack(shuf[0], shuf);
                  }}
                  className="min-h-[44px] px-5 rounded-xl bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Shuffle className="w-4 h-4 text-[#fa243c]" />
                  Shuffle
                </button>
                {openedCollection.kind === 'artist' && (
                  <button
                    type="button"
                    onClick={() =>
                      onToggleFavoriteArtist({
                        id: openedCollection.browseId || `artist-${openedCollection.title.toLowerCase()}`,
                        browseId: openedCollection.browseId,
                        name: openedCollection.title,
                        thumbnail: openedCollection.thumbnail,
                        subscribers: openedCollection.subtitle,
                      })
                    }
                    className={`min-h-[44px] px-5 rounded-xl text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                      favoriteArtists.some(
                        (a) =>
                          (openedCollection.browseId && a.browseId === openedCollection.browseId) ||
                          a.name.toLowerCase() === openedCollection.title.toLowerCase()
                      )
                        ? 'bg-[#fa2d48]/15 text-[#fa2d48] border border-[#fa2d48]/40'
                        : 'bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15'
                    }`}
                  >
                    <Heart
                      className={`w-4 h-4 ${
                        favoriteArtists.some(
                          (a) =>
                            (openedCollection.browseId && a.browseId === openedCollection.browseId) ||
                            a.name.toLowerCase() === openedCollection.title.toLowerCase()
                        )
                          ? 'fill-current text-[#fa2d48]'
                          : ''
                      }`}
                    />
                    {favoriteArtists.some(
                      (a) =>
                        (openedCollection.browseId && a.browseId === openedCollection.browseId) ||
                        a.name.toLowerCase() === openedCollection.title.toLowerCase()
                    )
                      ? 'Favorited'
                      : 'Favorite Artist'}
                  </button>
                )}
              </div>
            )}
          </div>
        </section>

        <div className="rounded-3xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
          {openedCollection.tracks.map((track, idx) => {
            const active = track.id === currentTrack.id;
            const saved = savedTrackIds.has(track.id);
            return (
              <div
                key={track.id}
                className={`px-4 sm:px-5 py-3 flex items-center gap-3.5 hover:bg-zinc-50 dark:hover:bg-white/[0.04] transition-colors ${
                  active ? 'bg-[#fa243c]/[0.08]' : ''
                }`}
              >
                <span className="w-5 text-xs font-mono tabular-nums text-zinc-400 text-right hidden sm:inline shrink-0">
                  {idx + 1}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (active) onTogglePlay();
                    else onPlayTrack(track, openedCollection.tracks);
                  }}
                  className="flex items-center gap-3.5 flex-1 min-w-0 text-left"
                >
                  <img
                    src={track.coverUrl}
                    alt={track.title}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-xl object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <p
                      className={`font-medium text-sm truncate ${
                        active ? 'text-[#fa233b] dark:text-[#ff375f]' : ''
                      }`}
                    >
                      {track.title}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      {track.artist}
                      {track.album && track.album !== 'YouTube Music' ? ` · ${track.album}` : ''}
                    </p>
                  </div>
                </button>
                <span className="hidden md:inline text-xs font-mono tabular-nums text-zinc-400">
                  {fmtTime(track.duration)}
                </span>
                <button
                  type="button"
                  onClick={() => onPlayNext(track)}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                  title="Play Next"
                  aria-label={`Play ${track.title} next`}
                >
                  <ListPlus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onAddToLibrary(track)}
                  className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl ${
                    saved ? 'text-emerald-500' : 'text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                  title={saved ? 'Saved in Library' : 'Add to Library'}
                  aria-label="Add to library"
                >
                  {saved ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      className="space-y-7 sm:space-y-8 relative"
      onTouchStart={handleHomeTouchStart}
      onTouchMove={handleHomeTouchMove}
      onTouchEnd={handleHomeTouchEnd}
      onTouchCancel={handleHomeTouchEnd}
    >
      {/* PULL-TO-REFRESH INDICATOR (Smooth compositor transform, visible only when pulling or refreshing) */}
      {(pullOffset > 0 || isPullRefreshing) && (
        <div
          className="flex items-center justify-center overflow-hidden transition-all duration-150"
          style={{
            height: isPullRefreshing ? 44 : Math.max(24, pullOffset),
            opacity: isPullRefreshing ? 1 : Math.min(1, pullOffset / 46),
          }}
        >
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-zinc-200/90 dark:bg-white/[0.12] backdrop-blur-md text-xs font-semibold text-zinc-800 dark:text-white shadow-sm">
            <RefreshCw
              className={`w-3.5 h-3.5 ${isPullRefreshing ? 'animate-spin apu-accent-text' : ''}`}
              style={
                !isPullRefreshing
                  ? { transform: `rotate(${Math.round(pullOffset * 4)}deg)` }
                  : undefined
              }
            />
            <span>
              {isPullRefreshing
                ? 'Refreshing mixes...'
                : pullOffset >= 52
                ? 'Release to refresh'
                : 'Pull for fresh mixes'}
            </span>
          </div>
        </div>
      )}

      {/* 1. HORIZONTAL MOOD FILTER CHIPS (YouTube Music Style) */}
      {!hideHomeMoods && !effectiveOfflineMode && isOnline && (
        <section aria-label="Mood filters" className="-mx-3.5 px-3.5 sm:-mx-1 sm:px-1">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => {
                nativeHaptic('tick');
                setActiveMoodParams('');
              }}
              className={`min-h-[38px] px-3.5 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 border ${
                activeMoodParams === ''
                  ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-white dark:text-black dark:border-white font-semibold'
                  : 'bg-zinc-200/80 dark:bg-white/[0.11] text-zinc-800 dark:text-zinc-100 border-zinc-300/60 dark:border-white/[0.08] hover:bg-zinc-200 dark:hover:bg-white/[0.18]'
              }`}
            >
              All
            </button>
            {chips.map((chip) => {
              const active = activeMoodParams === chip.params;
              return (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => {
                    nativeHaptic('tick');
                    setActiveMoodParams(active ? '' : chip.params);
                  }}
                  className={`min-h-[38px] px-3.5 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 border ${
                    active
                      ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-white dark:text-black dark:border-white font-semibold'
                      : 'bg-zinc-200/80 dark:bg-white/[0.11] text-zinc-800 dark:text-zinc-100 border-zinc-300/60 dark:border-white/[0.08] hover:bg-zinc-200 dark:hover:bg-white/[0.18]'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. ABOVE-THE-FOLD HERO STAGE: 3×3 SWIPEABLE SPEED DIAL + SONG MIXES 4-ROW CAROUSEL */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-8 items-start">
        {/* 2A. 3×3 SWIPEABLE SPEED DIAL GRID */}
        <section aria-label="Speed Dial" className="lg:col-span-5 space-y-3">
          {loadingHome && speedDialTracks.length === 0 ? (
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <div
                  key={`sd-skel-${n}`}
                  className="aspect-square rounded-xl bg-zinc-200 dark:bg-white/[0.08] animate-pulse"
                />
              ))}
            </div>
          ) : (
            <>
              <div
                ref={speedDialScrollRef}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  if (el.clientWidth > 0) {
                    const idx = Math.round(el.scrollLeft / el.clientWidth);
                    if (idx !== speedDialPage && idx >= 0 && idx < speedDialPages.length) {
                      setSpeedDialPage(idx);
                    }
                  }
                }}
                className="flex overflow-x-auto snap-x snap-mandatory gap-3 no-scrollbar -mx-0.5 px-0.5 py-0.5"
              >
                {speedDialPages.map((pageTracks, pageIdx) => (
                  <div
                    key={`sd-page-${pageIdx}`}
                    className="w-full shrink-0 snap-center grid grid-cols-3 gap-2.5 sm:gap-3"
                  >
                    {pageTracks.map((track) => {
                      const active = track.id === currentTrack.id;
                      return (
                        <button
                          key={`sd-${pageIdx}-${track.id}`}
                          type="button"
                          onClick={() => {
                            nativeHaptic('light');
                            if (active) {
                              onTogglePlay();
                            } else {
                              onPlayTrack(track, speedDialTracks);
                            }
                          }}
                          className={`group relative aspect-square rounded-xl overflow-hidden bg-zinc-200 dark:bg-zinc-900 text-left transition-transform duration-150 active:scale-[0.97] ${
                            active
                              ? 'ring-[2.5px] ring-zinc-900 dark:ring-white shadow-lg z-10'
                              : 'ring-1 ring-black/5 dark:ring-white/[0.08]'
                          }`}
                          aria-label={active ? `Toggle pause for ${track.title}` : `Play ${track.title}`}
                        >
                          <img
                            src={track.coverUrl}
                            alt={track.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          {/* Bottom readability scrim ensuring >= 4.5:1 contrast over bright covers */}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent pointer-events-none" />

                          {/* Subtle active playback indicator */}
                          {active && (
                            <div className="absolute inset-0 flex items-center justify-center bg-black/25 pointer-events-none">
                              <div className="w-9 h-9 rounded-full bg-black/55 backdrop-blur-sm text-white flex items-center justify-center shadow-md">
                                {isPlaying ? (
                                  <Pause className="w-4 h-4 fill-current" />
                                ) : (
                                  <Play className="w-4 h-4 fill-current ml-0.5" />
                                )}
                              </div>
                            </div>
                          )}

                          <span className="absolute inset-x-0 bottom-0 px-2 pb-1.5 pt-5 text-[11px] sm:text-xs font-semibold text-white truncate drop-shadow-sm">
                            {track.title}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>

              {/* Pagination Dots (• • •) */}
              {speedDialPages.length > 1 && (
                <div className="flex items-center justify-center gap-2 pt-0.5" role="tablist" aria-label="Speed Dial pages">
                  {speedDialPages.map((_, idx) => {
                    const isCurrentPage = idx === speedDialPage;
                    return (
                      <button
                        key={`sd-dot-${idx}`}
                        type="button"
                        role="tab"
                        aria-selected={isCurrentPage}
                        aria-label={`Speed Dial page ${idx + 1}`}
                        onClick={() => {
                          setSpeedDialPage(idx);
                          if (speedDialScrollRef.current) {
                            speedDialScrollRef.current.scrollTo({
                              left: idx * speedDialScrollRef.current.clientWidth,
                              behavior: 'smooth',
                            });
                          }
                        }}
                        className="p-1.5 flex items-center justify-center"
                      >
                        <span
                          className={`block rounded-full transition-all duration-200 ${
                            isCurrentPage
                              ? 'w-2 h-2 bg-zinc-900 dark:bg-white'
                              : 'w-1.5 h-1.5 bg-zinc-400/55 dark:bg-white/30'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>

        {/* 2B. SONG MIXES — HORIZONTAL 4-ROW SNAP CAROUSEL WITH PLAY ALL & 3-DOT MENU */}
        <section aria-label="Song mixes" className="lg:col-span-7 space-y-3.5 min-w-0">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[22px] sm:text-2xl font-display font-bold tracking-tight">
              Song mixes
            </h2>
            {songMixTracks.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  nativeHaptic('light');
                  onPlayTrack(songMixTracks[0], songMixTracks);
                }}
                className="min-h-[34px] px-4 rounded-full border border-zinc-300 dark:border-white/25 text-xs font-semibold text-zinc-900 dark:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 active:scale-95 transition-all whitespace-nowrap shrink-0"
              >
                Play all
              </button>
            )}
          </div>

          {loadingHome && songMixTracks.length === 0 ? (
            <div className="space-y-3">
              {[1, 2, 3, 4].map((n) => (
                <div key={`mix-skel-${n}`} className="flex items-center gap-3 animate-pulse">
                  <div className="w-[52px] h-[52px] rounded-lg bg-zinc-200 dark:bg-white/10 shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-3/5 rounded bg-zinc-200 dark:bg-white/10" />
                    <div className="h-3 w-2/5 rounded bg-zinc-200 dark:bg-white/10" />
                  </div>
                </div>
              ))}
            </div>
          ) : homeError && songMixTracks.length === 0 ? (
            <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-5 flex items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
              <span>{homeError}</span>
              <button
                type="button"
                onClick={triggerHomeRefresh}
                className="min-h-[36px] px-3 rounded-lg apu-accent-bg text-white font-semibold shrink-0"
              >
                Retry
              </button>
            </div>
          ) : (
            <div className="flex gap-3.5 overflow-x-auto snap-x snap-mandatory pb-1 -mx-3.5 px-3.5 sm:-mx-1 sm:px-1 no-scrollbar">
              {songMixColumns.map((colTracks, colIdx) => (
                <div
                  key={`mix-col-${colIdx}`}
                  className="w-[87%] sm:w-[76%] lg:w-[88%] shrink-0 snap-start space-y-2.5"
                >
                  {colTracks.map((track) => {
                    const active = track.id === currentTrack.id;
                    const viewsLabel = quickPickViewsMap[track.id];
                    const secondaryMeta = viewsLabel
                      ? `${track.artist} · ${viewsLabel}`
                      : track.album && track.album !== 'YouTube Music' && track.album !== 'Single'
                      ? `${track.artist} · ${track.album}`
                      : track.artist;

                    return (
                      <div
                        key={`mix-row-${track.id}`}
                        className={`group flex items-center gap-3 rounded-xl py-1 pr-0.5 transition-colors ${
                          active ? 'bg-zinc-200/60 dark:bg-white/[0.08] pl-1' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            nativeHaptic('light');
                            if (active) {
                              onTogglePlay();
                            } else {
                              onPlayTrack(track, songMixTracks);
                            }
                          }}
                          className="flex items-center gap-3 flex-1 min-w-0 text-left"
                        >
                          <div className="relative w-[52px] h-[52px] rounded-lg overflow-hidden bg-zinc-200 dark:bg-zinc-900 shrink-0 shadow-xs">
                            <img
                              src={track.coverUrl}
                              alt={track.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            <div
                              className={`absolute inset-0 bg-black/45 flex items-center justify-center transition-opacity ${
                                active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                              }`}
                            >
                              {active && isPlaying ? (
                                <Pause className="w-4 h-4 text-white fill-current" />
                              ) : (
                                <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                              )}
                            </div>
                          </div>
                          <div className="min-w-0 flex-1">
                            <p
                              className={`font-semibold text-[14px] leading-snug truncate ${
                                active ? 'apu-accent-text' : 'text-zinc-900 dark:text-white'
                              }`}
                            >
                              {track.title}
                            </p>
                            <p className="text-[12.5px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                              {secondaryMeta}
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            nativeHaptic('tick');
                            setActionSheetTrack(track);
                          }}
                          className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-zinc-500 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
                          aria-label={`More options for ${track.title}`}
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 3. PINNED PLAYLISTS QUICK-ACCESS STRIP (Shown only when user pins playlists) */}
      {pinnedPlaylists.length > 0 && (
        <section aria-label="Pinned Playlists" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg font-display font-bold tracking-tight flex items-center gap-1.5">
              <Pin className="w-4 h-4 apu-accent-text" />
              Pinned Playlists
            </h2>
            <span className="text-xs font-mono tabular-nums text-zinc-400">
              {pinnedPlaylists.length} pinned
            </span>
          </div>
          <div className="flex items-stretch gap-3 overflow-x-auto pb-1 -mx-1 px-1 no-scrollbar">
            {pinnedPlaylists.map((pl) => {
              const resolvedTracks = pl.trackIds
                .map((id) => trackMap.get(id))
                .filter((t): t is Track => Boolean(t));
              const cover = resolvedTracks[0]?.coverUrl;
              const count = resolvedTracks.length || pl.trackIds.length;
              return (
                <div
                  key={`pinned-home-${pl.id}`}
                  className="shrink-0 w-[238px] rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#16161a] p-2.5 flex items-center gap-2.5 shadow-sm transition-colors hover:border-zinc-300 dark:hover:border-white/20"
                >
                  <button
                    type="button"
                    onClick={() => onOpenPlaylist?.(pl)}
                    className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
                  >
                    {cover ? (
                      <img
                        src={cover}
                        alt={pl.name}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-xl object-cover shrink-0 shadow-sm"
                      />
                    ) : (
                      <div
                        className="w-11 h-11 rounded-xl shrink-0 flex items-center justify-center text-white font-display font-bold text-sm shadow-sm"
                        style={{ backgroundColor: pl.accentColor || 'var(--apu-accent)' }}
                      >
                        {pl.name.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-display font-bold truncate">{pl.name}</p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {count} {count === 1 ? 'song' : 'songs'}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {resolvedTracks.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          onPlayPlaylist
                            ? onPlayPlaylist(pl)
                            : onPlayTrack(resolvedTracks[0], resolvedTracks)
                        }
                        className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center apu-accent-text hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors"
                        aria-label={`Play ${pl.name}`}
                      >
                        <Play className="w-4 h-4 fill-current" />
                      </button>
                    )}
                    {onTogglePinPlaylist && (
                      <button
                        type="button"
                        onClick={() => onTogglePinPlaylist(pl.id)}
                        className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors"
                        aria-label={`Unpin ${pl.name}`}
                      >
                        <PinOff className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. PICK UP WHERE YOU LEFT OFF — SESSION CHECKPOINT */}
      {resumeCheckpoint && !isPlaying && onResumeLastSession && (
        <section aria-label="Resume last playback session">
          <div className="rounded-2xl p-3.5 sm:p-4 bg-white/95 dark:bg-[#16161a] border border-zinc-200/80 dark:border-white/10 shadow-sm flex items-center gap-3.5">
            <img
              src={resumeCheckpoint.track.coverUrl}
              alt={resumeCheckpoint.track.title}
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-xl object-cover bg-zinc-200 dark:bg-zinc-800 shrink-0 shadow-sm"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider apu-accent-text">
                Pick up where you left off
              </p>
              <p className="font-display font-bold text-sm truncate">
                {resumeCheckpoint.track.title}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {resumeCheckpoint.track.artist}
                {resumeCheckpoint.queueIds.length > 1
                  ? ` · ${resumeCheckpoint.queueIds.length - 1} in queue`
                  : ''}
              </p>
              <div className="flex items-center gap-2 pt-0.5">
                <div className="flex-1 h-1 rounded-full bg-zinc-200 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full apu-accent-bg"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.max(
                          2,
                          (resumeCheckpoint.positionSec /
                            Math.max(1, resumeCheckpoint.durationSec)) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
                <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                  {fmtTime(resumeCheckpoint.positionSec)} / {fmtTime(resumeCheckpoint.durationSec)}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onResumeLastSession}
                className="min-h-[44px] px-4 rounded-xl apu-accent-bg text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm hover:opacity-95 active:scale-95 transition-all whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Resume
              </button>
              {onDismissResumeCard && (
                <button
                  type="button"
                  onClick={onDismissResumeCard}
                  aria-label="Dismiss resume card"
                  className="w-11 h-11 rounded-xl flex items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 5. PERSONALIZED GOOGLE QUICK-LAUNCH (Compact synced strip when signed in) */}
      {isSignedIn && (likedTrackIds.length > 0 || playlists.length > 0) && (
        <section aria-label="Your synced playlists" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg font-display font-bold tracking-tight flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 apu-accent-text" />
              {firstName ? `${firstName}’s Library` : 'Your Library'}
            </h2>
            {onRefreshGoogleSync && isOnline && !effectiveOfflineMode && (
              <button
                type="button"
                disabled={isSyncingGoogle}
                onClick={onRefreshGoogleSync}
                className="min-h-[34px] px-3 rounded-full border border-zinc-200 dark:border-white/15 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 hover:bg-zinc-200/60 dark:hover:bg-white/10 transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${isSyncingGoogle ? 'animate-spin' : ''}`} />
                {isSyncingGoogle ? 'Syncing...' : 'Sync'}
              </button>
            )}
          </div>
          <div className="flex gap-2.5 overflow-x-auto pb-0.5 -mx-1 px-1 no-scrollbar">
            <button
              type="button"
              onClick={onOpenLikedSongs}
              className="shrink-0 min-w-[156px] p-3 rounded-2xl bg-gradient-to-br from-[#fa243c] to-[#be123c] text-white text-left shadow-sm hover:opacity-95 transition-opacity"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center -space-x-1.5">
                  {likedTrackIds
                    .map((id) => trackMap.get(id)?.coverUrl)
                    .filter(Boolean)
                    .slice(0, 3)
                    .map((cover, idx) => (
                      <img
                        key={`liked-thumb-${idx}`}
                        src={cover}
                        alt=""
                        className="w-6 h-6 rounded-md object-cover ring-1 ring-white/40"
                      />
                    ))}
                  {!likedTrackIds.some((id) => trackMap.get(id)?.coverUrl) && (
                    <Heart className="w-4 h-4 fill-current" />
                  )}
                </div>
                <span className="text-[10px] font-semibold opacity-90 tabular-nums">
                  {likedTrackIds.length} songs
                </span>
              </div>
              <p className="font-display font-bold text-xs mt-2.5 truncate">Liked Songs</p>
              <p className="text-[10px] text-white/80 truncate">Saved favorites</p>
            </button>

            {playlists.slice(0, 8).map((pl) => {
              const resolvedTracks = pl.trackIds
                .map((id) => trackMap.get(id))
                .filter((t): t is Track => Boolean(t));
              const firstCover = resolvedTracks[0]?.coverUrl;
              const displayCount = resolvedTracks.length || pl.trackIds.length;
              return (
                <button
                  key={`home-pl-${pl.id}`}
                  type="button"
                  onClick={() => onOpenPlaylist?.(pl)}
                  className="shrink-0 min-w-[162px] max-w-[192px] p-3 rounded-2xl bg-white/85 dark:bg-white/[0.06] hover:bg-white dark:hover:bg-white/[0.11] border border-zinc-200/70 dark:border-white/10 text-left transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    {firstCover ? (
                      <img
                        src={firstCover}
                        alt={pl.name}
                        className="w-7 h-7 rounded-lg object-cover shadow-sm"
                      />
                    ) : (
                      <span
                        className="w-7 h-7 rounded-lg shrink-0 flex items-center justify-center text-[10px] font-bold text-white shadow-sm"
                        style={{ backgroundColor: pl.accentColor || 'var(--apu-accent)' }}
                      >
                        {pl.name.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span className="text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                      {displayCount} {displayCount === 1 ? 'track' : 'tracks'}
                    </span>
                  </div>
                  <p className="font-display font-semibold text-xs text-zinc-900 dark:text-white mt-2 truncate">
                    {pl.name}
                  </p>
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                    {pl.mood || 'Synced Playlist'}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 6. ARTIST RELEASE RADAR — NEW RELEASES FROM FAVORITE & TOP-PLAYED ARTISTS */}
      {!effectiveOfflineMode &&
        isOnline &&
        radarArtists.length > 0 &&
        (releaseRadarItems.length > 0 || loadingReleaseRadar) && (
          <section className="space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider apu-accent-text">
                  Release Radar
                </p>
                <h2 className="text-xl sm:text-2xl font-display font-bold tracking-tight truncate">
                  New Releases from Your Artists
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setReleaseRadarRefreshTick((t) => t + 1)}
                disabled={loadingReleaseRadar}
                aria-label="Refresh artist releases"
                className="w-11 h-11 rounded-xl bg-zinc-200/75 dark:bg-[#1c1c1e] hover:bg-zinc-200 dark:hover:bg-[#2c2c2e] text-zinc-700 dark:text-zinc-300 flex items-center justify-center transition-colors shrink-0 disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-4 h-4 ${loadingReleaseRadar ? 'animate-spin apu-accent-text' : ''}`}
                />
              </button>
            </div>

            {loadingReleaseRadar && releaseRadarItems.length === 0 ? (
              <div className="p-5 rounded-2xl bg-zinc-100/80 dark:bg-[#1c1c1e] flex items-center gap-2.5 text-xs text-zinc-500 dark:text-zinc-400">
                <Loader2 className="w-4 h-4 animate-spin apu-accent-text" />
                Checking {radarArtists.slice(0, 3).join(', ')} for newest drops...
              </div>
            ) : (
              <div className="flex gap-3.5 overflow-x-auto pb-2 -mx-1 px-1 no-scrollbar">
                {releaseRadarItems.map((item) => {
                  const isCurrentSingle =
                    Boolean(item.videoId) && currentTrack.youtubeVideoId === item.videoId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        isCurrentSingle ? onTogglePlay() : handleReleaseRadarClick(item)
                      }
                      className="group w-36 sm:w-40 shrink-0 text-left space-y-2"
                    >
                      <div className="relative aspect-square rounded-2xl overflow-hidden bg-zinc-200 dark:bg-[#1c1c1e] shadow-sm">
                        <img
                          src={item.thumbnail}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-black/65 backdrop-blur-md text-white flex items-center justify-center group-hover:bg-[#fa243c] transition-colors">
                          {isCurrentSingle && isPlaying ? (
                            <Pause className="w-3.5 h-3.5 fill-current" />
                          ) : (
                            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                          )}
                        </div>
                      </div>
                      <div className="px-0.5 space-y-0.5">
                        <p className="font-display font-semibold text-xs sm:text-sm text-zinc-900 dark:text-white truncate">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {item.artist}
                        </p>
                        <p className="text-[11px] text-zinc-400 dark:text-zinc-500 truncate tabular-nums">
                          {item.kind} · {item.year}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

      {/* 7. MADE JUST FOR {FIRSTNAME} — PERSONALIZED MIX */}
      {isSignedIn && !effectiveOfflineMode && isOnline && (personalMixTracks.length > 0 || loadingPersonalMix) && (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider apu-accent-text">
                Personalized Mix
              </p>
              <h2 className="text-xl sm:text-2xl font-display font-bold tracking-tight truncate">
                {firstName ? `Made Just For ${firstName}` : 'Made Just For You'}
              </h2>
            </div>
            {personalMixTracks.length > 0 && (
              <button
                type="button"
                onClick={() => onPlayTrack(personalMixTracks[0], personalMixTracks)}
                className="min-h-[34px] px-4 rounded-full border border-zinc-300 dark:border-white/25 text-xs font-semibold hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
              >
                Play all
              </button>
            )}
          </div>

          {loadingPersonalMix && personalMixTracks.length === 0 ? (
            <div className="p-5 rounded-2xl bg-zinc-100/80 dark:bg-[#1c1c1e] flex items-center gap-2.5 text-xs text-zinc-500 dark:text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin apu-accent-text" />
              Curating tracks based on your listening taste...
            </div>
          ) : (
            <div className="flex gap-3.5 overflow-x-auto pb-2 -mx-1 px-1 no-scrollbar">
              {personalMixTracks.map((track) => {
                const active = track.id === currentTrack.id;
                return (
                  <button
                    key={`personal-mix-${track.id}`}
                    type="button"
                    onClick={() =>
                      active ? onTogglePlay() : onPlayTrack(track, personalMixTracks)
                    }
                    className="group w-36 sm:w-40 shrink-0 text-left space-y-2"
                  >
                    <div className="relative aspect-square rounded-2xl overflow-hidden bg-zinc-200 dark:bg-[#1c1c1e] shadow-sm">
                      <img
                        src={track.coverUrl}
                        alt={track.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-black/65 backdrop-blur-md text-white flex items-center justify-center group-hover:bg-[#fa243c] transition-colors">
                        {active && isPlaying ? (
                          <Pause className="w-3.5 h-3.5 fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        )}
                      </div>
                    </div>
                    <div className="min-w-0 px-0.5">
                      <p
                        className={`text-xs font-semibold truncate ${
                          active ? 'apu-accent-text' : 'text-zinc-900 dark:text-white'
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {track.artist}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 8. FAVORITE ARTISTS CAROUSEL */}
      {favoriteArtists.length > 0 && (
        <section className="space-y-3.5">
          <h2 className="text-xl sm:text-2xl font-display font-bold tracking-tight">
            Favorite Artists
          </h2>
          <div className="flex gap-3.5 overflow-x-auto pb-1 -mx-1 px-1 no-scrollbar">
            {favoriteArtists.map((artist) => (
              <button
                key={artist.id}
                type="button"
                onClick={() => {
                  if (artist.browseId && isOnline && !effectiveOfflineMode) {
                    void handleCardClick({
                      id: artist.browseId,
                      title: artist.name,
                      subtitle: artist.subscribers || 'Artist',
                      thumbnail: artist.thumbnail,
                      browseId: artist.browseId,
                      kind: 'artist',
                    });
                  } else {
                    onOpenArtistSearch?.(artist.name);
                  }
                }}
                className="group w-24 sm:w-28 shrink-0 text-center space-y-2"
              >
                <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden bg-zinc-900 border border-zinc-200/70 dark:border-white/10 shadow-md mx-auto">
                  <img
                    src={artist.thumbnail}
                    alt={artist.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <p className="font-display font-semibold text-xs sm:text-sm truncate">
                  {artist.name}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 9. SONG MIXES 3-DOT FLOATING QUICK-ACTION SHEET */}
      {actionSheetTrack && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 sm:p-4"
          onClick={() => setActionSheetTrack(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Options for ${actionSheetTrack.title}`}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#1a1a1f] border border-zinc-200/80 dark:border-white/12 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 flex items-center gap-3 border-b border-zinc-200/70 dark:border-white/[0.08]">
              <img
                src={actionSheetTrack.coverUrl}
                alt={actionSheetTrack.title}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-xl object-cover shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="font-display font-bold text-sm truncate">{actionSheetTrack.title}</p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                  {actionSheetTrack.artist}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActionSheetTrack(null)}
                aria-label="Close options"
                className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-2 space-y-1">
              <button
                type="button"
                onClick={() => {
                  onPlayTrack(actionSheetTrack, [actionSheetTrack]);
                  setActionSheetTrack(null);
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors"
              >
                <Radio className="w-4 h-4 apu-accent-text shrink-0" />
                <span>Start Song Radio</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onPlayNext(actionSheetTrack);
                  setActionSheetTrack(null);
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors"
              >
                <ListPlus className="w-4 h-4 text-zinc-500 dark:text-zinc-300 shrink-0" />
                <span>Play Next</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onToggleLike(actionSheetTrack.id);
                  setActionSheetTrack(null);
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors"
              >
                <Heart
                  className={`w-4 h-4 shrink-0 ${
                    likedTrackIds.includes(actionSheetTrack.id)
                      ? 'text-[#fa243c] fill-current'
                      : 'text-zinc-500 dark:text-zinc-300'
                  }`}
                />
                <span>
                  {likedTrackIds.includes(actionSheetTrack.id)
                    ? 'Remove from Liked Songs'
                    : 'Add to Liked Songs'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onAddToLibrary(actionSheetTrack);
                  setActionSheetTrack(null);
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors"
              >
                {savedTrackIds.has(actionSheetTrack.id) ? (
                  <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                ) : (
                  <Plus className="w-4 h-4 text-zinc-500 dark:text-zinc-300 shrink-0" />
                )}
                <span>
                  {savedTrackIds.has(actionSheetTrack.id) ? 'Saved in Library' : 'Add to Library'}
                </span>
              </button>
              {isOnline && (
                <button
                  type="button"
                  onClick={() => {
                    onAddToLibrary(actionSheetTrack);
                    onToggleDownload(actionSheetTrack.id);
                    setActionSheetTrack(null);
                  }}
                  className="w-full min-h-[46px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors"
                >
                  <Download className="w-4 h-4 text-zinc-500 dark:text-zinc-300 shrink-0" />
                  <span>
                    {downloadedIds.has(actionSheetTrack.id) ? 'Downloaded Offline' : 'Download Offline'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4. REAL YOUTUBE MUSIC EDITORIAL SHELVES (Apple Music / BitChord Carousels!) */}
      {!effectiveOfflineMode &&
        isOnline &&
        shelves
          .filter((s) => {
            if (s.kind !== 'cards' || !s.cards || s.cards.length === 0) return false;
            if (hideHomeVideos && /video/i.test(s.title)) return false;
            return true;
          })
          .slice(0, 4)
          .map((shelf) => (
            <section key={shelf.title} className="space-y-4">
              <h2 className="text-xl sm:text-2xl font-display font-bold tracking-tight">
                {shelf.title}
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {shelf.cards!.slice(0, 5).map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => void handleCardClick(card)}
                    className="group text-left space-y-2.5"
                  >
                    <div
                      className={`relative aspect-square overflow-hidden bg-zinc-900 shadow-md border border-zinc-200/70 dark:border-white/[0.08] ${
                        card.kind === 'artist' ? 'rounded-full' : 'rounded-2xl'
                      }`}
                    >
                      <img
                        src={card.thumbnail}
                        alt={card.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full bg-[#fa243c] text-white flex items-center justify-center shadow-lg opacity-0 group-hover:opacity-100 transition-opacity">
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </div>
                    </div>
                    <div className="min-w-0">
                      <p className="font-display font-semibold text-sm truncate">{card.title}</p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2 mt-0.5">
                        {card.subtitle}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          ))}

      {/* 5. STUDIO MASTERS & OFFLINE-READY SHELF (Always works 100% Offline too!) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              {effectiveOfflineMode ? 'Offline Audio Vault' : 'Lossless Offline-Ready'}
            </p>
            <h2 className="text-xl sm:text-2xl font-display font-bold tracking-tight">
              Studio Masters
            </h2>
          </div>
          {effectiveOfflineMode && isOnline && (
            <button
              type="button"
              onClick={onDisableOfflineMode}
              className="min-h-[36px] px-4 rounded-xl bg-[#fa243c] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <WifiOff className="w-3.5 h-3.5" />
              Go Online
            </button>
          )}
        </div>

        {offlineStudioTracks.length === 0 ? (
          <div className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-10 text-center space-y-3">
            <p className="font-display font-semibold">No offline tracks saved yet</p>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Turn off Offline Mode or download tracks in your Library for zero-connection playback.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
            {offlineStudioTracks.slice(0, 10).map((track) => {
              const active = track.id === currentTrack.id;
              const isDl = downloadedIds.has(track.id) || Boolean(track.isLocalImport);
              const isDlBusy = downloadingIds.has(track.id);
              const liked = likedTrackIds.includes(track.id);

              return (
                <div
                  key={track.id}
                  className={`group rounded-2xl border overflow-hidden flex flex-col transition-colors ${
                    active
                      ? 'border-[#fa243c]/70 bg-white dark:bg-[#1c1c1e]'
                      : 'border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e]'
                  }`}
                >
                  <div className="relative aspect-square overflow-hidden bg-zinc-900">
                    <img
                      src={track.coverUrl}
                      alt={track.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-end p-3">
                      <button
                        type="button"
                        onClick={() => {
                          if (active) onTogglePlay();
                          else onPlayTrack(track, offlineStudioTracks);
                        }}
                        className="w-10 h-10 rounded-full bg-[#fa243c] text-white flex items-center justify-center shadow-lg hover:scale-105 transition-transform"
                        aria-label={`Play ${track.title}`}
                      >
                        {active && isPlaying ? (
                          <Pause className="w-4 h-4 fill-current" />
                        ) : (
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                    <button
                      type="button"
                      onClick={() => onPlayTrack(track, offlineStudioTracks)}
                      className="text-left min-w-0"
                    >
                      <p
                        className={`font-display font-semibold text-sm truncate ${
                          active ? 'text-[#fa233b] dark:text-[#ff375f]' : ''
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {track.artist}
                      </p>
                    </button>

                    <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-white/[0.06]">
                      <button
                        type="button"
                        onClick={() => onToggleLike(track.id)}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                          liked ? 'text-[#fa243c]' : 'text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                        aria-label="Toggle favorite"
                      >
                        <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
                      </button>

                      <button
                        type="button"
                        disabled={isDlBusy}
                        onClick={() => onToggleDownload(track.id)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap ${
                          isDl
                            ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                        }`}
                      >
                        {isDl ? <Check className="w-3 h-3" /> : <Download className="w-3 h-3" />}
                        {isDlBusy ? 'Saving' : isDl ? 'Offline' : 'Save'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
