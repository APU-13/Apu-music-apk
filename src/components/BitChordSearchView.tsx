import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpLeft,
  Check,
  ChevronRight,
  Clock,
  Disc3,
  Download,
  Film,
  Heart,
  ListEnd,
  ListPlus,
  Loader2,
  MessageSquareQuote,
  Mic,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Search,
  Share2,
  Shuffle,
  UserRound,
  WifiOff,
  X,
} from 'lucide-react';
import type { FavoriteArtist, Track } from '../types/music';
import { apiUrl } from '../utils/apiBase';
import {
  ytItemToTrack,
  type YouTubeResultItem,
  type YtMusicAlbumItem,
  type YtMusicArtistItem,
  type YtMusicTopResult,
} from './YouTubeStreamView';

export type BitChordSearchFilter = 'all' | 'songs' | 'videos' | 'artists' | 'albums' | 'library';

export interface StructuredSearchData {
  topResult: YtMusicTopResult | null;
  songs: Track[];
  videos: Track[];
  artists: YtMusicArtistItem[];
  albums: YtMusicAlbumItem[];
}

interface BrowseCollectionDetail {
  browseId: string;
  kind: 'artist' | 'album' | 'playlist';
  title: string;
  subtitle: string;
  thumbnail: string;
  tracks: Track[];
  albums: YtMusicAlbumItem[];
}

interface BitChordSearchViewProps {
  query: string;
  filter: BitChordSearchFilter;
  searchData: StructuredSearchData;
  ytLoading: boolean;
  ytError: string | null;
  libraryMatches: Track[];
  allLibraryTracks: Track[];
  savedTrackIds: Set<string>;
  downloadedIds: Set<string>;
  likedTrackIds: string[];
  favoriteArtists: FavoriteArtist[];
  squareVideoThumbnails?: boolean;
  preferMusicOnly?: boolean;
  currentTrackId: string;
  isPlaying: boolean;
  isOnline: boolean;
  offlineMode: boolean;
  onChangeQuery: (q: string) => void;
  onChangeFilter: (f: BitChordSearchFilter) => void;
  onPlayTrack: (track: Track, queueList: Track[], openVideoCanvas?: boolean) => void;
  onTogglePlay: () => void;
  onPlayNext: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onAddToLibrary: (track: Track) => void;
  onToggleLike: (trackId: string) => void;
  onToggleFavoriteArtist: (artist: Omit<FavoriteArtist, 'favoritedAt'>) => void;
  onToggleDownload: (trackId: string) => void;
  onOpenLyrics: (track: Track, queueList: Track[]) => void;
  onShareTrack: (track: Track) => void;
  onOpenVoice: () => void;
  pendingArtistRequest?: { name: string; requestId: number } | null;
  onConsumeArtistRequest?: () => void;
}

const RECENT_SEARCHES_KEY = 'apu_music_recent_searches_v1';

const BROWSE_CATEGORIES: Array<{
  title: string;
  subtitle: string;
  query: string;
  gradient: string;
}> = [
  {
    title: 'Pop Hits',
    subtitle: 'Chart-topping singles',
    query: 'The Weeknd',
    gradient: 'from-[#fa243c] to-[#a6142c]',
  },
  {
    title: 'Bollywood Hits',
    subtitle: 'Arijit, Pritam & more',
    query: 'Arijit Singh',
    gradient: 'from-[#e11d48] to-[#7c2d50]',
  },
  {
    title: 'Hip-Hop & R&B',
    subtitle: 'Essential beats & bars',
    query: 'Kendrick Lamar',
    gradient: 'from-[#c026d3] to-[#6b21a8]',
  },
  {
    title: 'Lofi & Chill',
    subtitle: 'Late night study beats',
    query: 'lofi chill beats',
    gradient: 'from-[#2563eb] to-[#1e1b4b]',
  },
  {
    title: 'Indie & Alt',
    subtitle: 'Dream pop & acoustic',
    query: 'Cigarettes After Sex',
    gradient: 'from-[#0f766e] to-[#115e59]',
  },
  {
    title: 'Electronic',
    subtitle: 'Synthwave & house',
    query: 'Daft Punk',
    gradient: 'from-[#4f46e5] to-[#312e81]',
  },
  {
    title: 'Acoustic & Folk',
    subtitle: 'Stripped studio takes',
    query: 'Ed Sheeran',
    gradient: 'from-[#ea580c] to-[#9a3412]',
  },
  {
    title: 'Classical & Piano',
    subtitle: 'Deep focus instrumental',
    query: 'Ludovico Einaudi',
    gradient: 'from-[#0284c7] to-[#1e3a8a]',
  },
];

const FILTER_TABS: Array<{ id: BitChordSearchFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'songs', label: 'Songs' },
  { id: 'artists', label: 'Artists' },
  { id: 'albums', label: 'Albums' },
  { id: 'videos', label: 'Videos' },
  { id: 'library', label: 'Library' },
];

function fmtTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

function loadRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 10)
      : [];
  } catch {
    return [];
  }
}

export const BitChordSearchView: React.FC<BitChordSearchViewProps> = ({
  query,
  filter,
  searchData,
  ytLoading,
  ytError,
  libraryMatches,
  allLibraryTracks,
  savedTrackIds,
  downloadedIds,
  likedTrackIds,
  favoriteArtists,
  squareVideoThumbnails = false,
  preferMusicOnly = true,
  currentTrackId,
  isPlaying,
  isOnline,
  offlineMode,
  onChangeQuery,
  onChangeFilter,
  onPlayTrack,
  onTogglePlay,
  onPlayNext,
  onAddToQueue,
  onAddToLibrary,
  onToggleLike,
  onToggleFavoriteArtist,
  onToggleDownload,
  onOpenLyrics,
  onShareTrack,
  onOpenVoice,
  pendingArtistRequest,
  onConsumeArtistRequest,
}) => {
  const isArtistFav = (name: string, browseId?: string) =>
    favoriteArtists.some(
      (a) =>
        (browseId && a.browseId === browseId) ||
        a.name.trim().toLowerCase() === name.trim().toLowerCase()
    );
  const [recentSearches, setRecentSearches] = useState<string[]>(loadRecentSearches);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [openMenuTrackId, setOpenMenuTrackId] = useState<string | null>(null);
  const [browseDetail, setBrowseDetail] = useState<BrowseCollectionDetail | null>(null);
  const [browseLoading, setBrowseLoading] = useState(false);
  const [browseError, setBrowseError] = useState<string | null>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const suppressClearForQueryRef = useRef<string | null>(null);
  const lastHandledArtistReqIdRef = useRef<number>(0);

  const trimmedQuery = query.trim();
  const { topResult, songs, videos, artists, albums } = searchData;
  const effectiveTopResult: YtMusicTopResult | null =
    preferMusicOnly && topResult?.type === 'video' && songs[0]
      ? {
          type: 'song',
          title: songs[0].title,
          subtitle: `Song · ${songs[0].artist}`,
          thumbnail: songs[0].coverUrl,
          videoId: songs[0].youtubeVideoId,
          artist: songs[0].artist,
          album: songs[0].album,
          durationSec: songs[0].duration,
        }
      : topResult;
  const isVideoFallbackInAll = preferMusicOnly && filter === 'all' && songs.length === 0 && videos.length > 0;
  const shouldShowVideosSection =
    filter === 'videos' || (filter === 'all' && (!preferMusicOnly || isVideoFallbackInAll));

  useEffect(() => {
    try {
      localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(recentSearches.slice(0, 10)));
    } catch {
      // ignore storage errors
    }
  }, [recentSearches]);

  const recordSearch = (term: string) => {
    const clean = term.trim();
    if (clean.length < 2) return;
    setRecentSearches((prev) => [clean, ...prev.filter((s) => s.toLowerCase() !== clean.toLowerCase())].slice(0, 10));
  };

  // Clear artist/album drilldown when user manually edits search query text
  useEffect(() => {
    if (
      suppressClearForQueryRef.current &&
      suppressClearForQueryRef.current.toLowerCase() === trimmedQuery.toLowerCase()
    ) {
      return;
    }
    suppressClearForQueryRef.current = null;
    setBrowseDetail(null);
    setBrowseError(null);
  }, [trimmedQuery]);

  // Close popovers on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
      const target = e.target as HTMLElement | null;
      if (target && !target.closest('[data-bitchord-menu]')) {
        setOpenMenuTrackId(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Live YouTube autocomplete suggestions
  useEffect(() => {
    if (!showSuggestions || trimmedQuery.length < 1 || !isOnline || offlineMode) {
      setSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const resp = await fetch(
          apiUrl(`/api/youtube/suggest?q=${encodeURIComponent(trimmedQuery)}`),
          {
            signal: controller.signal,
          }
        );
        if (!resp.ok) return;
        const data = await resp.json();
        if (Array.isArray(data.suggestions)) {
          setSuggestions(data.suggestions.slice(0, 7));
        }
      } catch {
        // ignore aborted suggestion calls
      }
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [trimmedQuery, showSuggestions, isOnline, offlineMode]);

  useEffect(() => {
    if (trimmedQuery.length >= 2 && !ytLoading && (songs.length > 0 || artists.length > 0 || libraryMatches.length > 0)) {
      recordSearch(trimmedQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ytLoading, trimmedQuery]);

  // Open an official Artist Page or Album Tracklist via /api/youtube/browse/:browseId
  const handleOpenBrowse = async (browseId: string, fallbackTitle?: string) => {
    if (!browseId || !isOnline || offlineMode) {
      if (fallbackTitle) {
        onChangeQuery(fallbackTitle);
        onChangeFilter('songs');
      }
      return;
    }
    setBrowseLoading(true);
    setBrowseError(null);
    try {
      const resp = await fetch(apiUrl(`/api/youtube/browse/${encodeURIComponent(browseId)}`));
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not load artist or album.');
      const mappedTracks = Array.isArray(data.tracks)
        ? (data.tracks as YouTubeResultItem[]).map(ytItemToTrack)
        : [];
      setBrowseDetail({
        browseId: data.browseId || browseId,
        kind: data.kind || 'artist',
        title: data.title || fallbackTitle || 'Artist',
        subtitle: data.subtitle || '',
        thumbnail: data.thumbnail || '',
        tracks: mappedTracks,
        albums: Array.isArray(data.albums) ? (data.albums as YtMusicAlbumItem[]) : [],
      });
    } catch (err) {
      setBrowseError(err instanceof Error ? err.message : 'Unable to load collection.');
    } finally {
      setBrowseLoading(false);
    }
  };

  // Directly open an Official Artist Page when user taps an artist name on the Player Screen or Home
  useEffect(() => {
    if (!pendingArtistRequest?.name) return;
    if (lastHandledArtistReqIdRef.current === pendingArtistRequest.requestId) return;
    lastHandledArtistReqIdRef.current = pendingArtistRequest.requestId;

    const artistName = pendingArtistRequest.name.trim();
    suppressClearForQueryRef.current = artistName;
    onConsumeArtistRequest?.();

    let cancelled = false;

    const buildLocalArtistFallback = (): BrowseCollectionDetail => {
      const needle = artistName.toLowerCase();
      const matchedLocal = allLibraryTracks.filter((t) =>
        t.artist.toLowerCase().includes(needle)
      );
      const favMatch = favoriteArtists.find(
        (a) => a.name.trim().toLowerCase() === needle
      );
      return {
        browseId: favMatch?.browseId || `artist-${needle.replace(/[^a-z0-9]+/g, '-')}`,
        kind: 'artist',
        title: favMatch?.name || artistName,
        subtitle:
          favMatch?.subscribers ||
          (matchedLocal.length > 0
            ? `${matchedLocal.length} song${matchedLocal.length === 1 ? '' : 's'} in your library`
            : 'Artist'),
        thumbnail: favMatch?.thumbnail || matchedLocal[0]?.coverUrl || '',
        tracks: matchedLocal,
        albums: [],
      };
    };

    const loadArtistPage = async () => {
      setBrowseError(null);
      setBrowseLoading(true);

      const favMatch = favoriteArtists.find(
        (a) => a.name.trim().toLowerCase() === artistName.toLowerCase()
      );
      const existingBrowseId =
        favMatch?.browseId && !favMatch.browseId.startsWith('art-') && !favMatch.browseId.startsWith('artist-')
          ? favMatch.browseId
          : '';

      if (!isOnline || offlineMode) {
        if (!cancelled) {
          setBrowseDetail(buildLocalArtistFallback());
          setBrowseLoading(false);
        }
        return;
      }

      try {
        let targetBrowseId = existingBrowseId;
        let fallbackSearchDetail: BrowseCollectionDetail | null = null;

        if (!targetBrowseId) {
          const searchResp = await fetch(
            apiUrl(`/api/youtube/search?q=${encodeURIComponent(artistName)}&limit=18`)
          );
          if (searchResp.ok) {
            const sData = await searchResp.json();
            const topRes = sData.topResult as YtMusicTopResult | null;
            const artistList = Array.isArray(sData.artists)
              ? (sData.artists as YtMusicArtistItem[])
              : [];
            const exactArtist =
              artistList.find(
                (a) => a.name.trim().toLowerCase() === artistName.toLowerCase() && a.browseId
              ) ||
              artistList.find((a) => a.browseId);

            if (topRes?.type === 'artist' && topRes.browseId) {
              targetBrowseId = topRes.browseId;
            } else if (exactArtist?.browseId) {
              targetBrowseId = exactArtist.browseId;
            }

            const rawSongs = Array.isArray(sData.songs)
              ? (sData.songs as YouTubeResultItem[]).map(ytItemToTrack)
              : Array.isArray(sData.items)
              ? (sData.items as YouTubeResultItem[]).map(ytItemToTrack)
              : [];
            const topArtistSongs =
              topRes?.type === 'artist' && Array.isArray(topRes.topSongs)
                ? topRes.topSongs.map(ytItemToTrack)
                : [];
            const mergedSongs = [
              ...topArtistSongs,
              ...rawSongs.filter(
                (s) => !topArtistSongs.some((ts) => ts.youtubeVideoId === s.youtubeVideoId)
              ),
            ];
            fallbackSearchDetail = {
              browseId: targetBrowseId || `artist-${artistName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
              kind: 'artist',
              title: exactArtist?.name || (topRes?.type === 'artist' ? topRes.title : artistName),
              subtitle:
                exactArtist?.subscribers ||
                (topRes?.type === 'artist' ? topRes.subtitle : '') ||
                `${mergedSongs.length} songs`,
              thumbnail:
                exactArtist?.thumbnail ||
                (topRes?.type === 'artist' ? topRes.thumbnail : '') ||
                mergedSongs[0]?.coverUrl ||
                '',
              tracks: mergedSongs,
              albums: Array.isArray(sData.albums) ? (sData.albums as YtMusicAlbumItem[]) : [],
            };
          }
        }

        if (targetBrowseId && !cancelled) {
          const browseResp = await fetch(
            apiUrl(`/api/youtube/browse/${encodeURIComponent(targetBrowseId)}`)
          );
          if (browseResp.ok) {
            const bData = await browseResp.json();
            const mappedTracks = Array.isArray(bData.tracks)
              ? (bData.tracks as YouTubeResultItem[]).map(ytItemToTrack)
              : [];
            if (!cancelled) {
              setBrowseDetail({
                browseId: bData.browseId || targetBrowseId,
                kind: 'artist',
                title: bData.title || artistName,
                subtitle: bData.subtitle || fallbackSearchDetail?.subtitle || '',
                thumbnail: bData.thumbnail || fallbackSearchDetail?.thumbnail || '',
                tracks:
                  mappedTracks.length > 0
                    ? mappedTracks
                    : fallbackSearchDetail?.tracks || [],
                albums:
                  Array.isArray(bData.albums) && bData.albums.length > 0
                    ? (bData.albums as YtMusicAlbumItem[])
                    : fallbackSearchDetail?.albums || [],
              });
              setBrowseLoading(false);
              return;
            }
          }
        }

        if (!cancelled) {
          setBrowseDetail(fallbackSearchDetail || buildLocalArtistFallback());
        }
      } catch {
        if (!cancelled) {
          setBrowseDetail(buildLocalArtistFallback());
        }
      } finally {
        if (!cancelled) {
          setBrowseLoading(false);
        }
      }
    };

    void loadArtistPage();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingArtistRequest]);

  // Play top result directly (if Artist, plays their top songs!)
  const handlePlayTopResult = () => {
    if (!effectiveTopResult) return;
    if (effectiveTopResult.type === 'artist') {
      const artistSongs =
        effectiveTopResult.topSongs && effectiveTopResult.topSongs.length > 0
          ? effectiveTopResult.topSongs.map(ytItemToTrack)
          : songs;
      if (artistSongs.length > 0) {
        onPlayTrack(artistSongs[0], artistSongs, false);
      } else if (effectiveTopResult.browseId) {
        void handleOpenBrowse(effectiveTopResult.browseId, effectiveTopResult.title);
      }
      return;
    }
    if (effectiveTopResult.type === 'album' && effectiveTopResult.browseId) {
      void handleOpenBrowse(effectiveTopResult.browseId, effectiveTopResult.title);
      return;
    }
    if (effectiveTopResult.videoId) {
      const matched =
        songs.find((s) => s.youtubeVideoId === effectiveTopResult.videoId) ||
        videos.find((v) => v.youtubeVideoId === effectiveTopResult.videoId) ||
        ytItemToTrack({
          videoId: effectiveTopResult.videoId,
          title: effectiveTopResult.title,
          artist: effectiveTopResult.artist || 'YouTube Music',
          album: effectiveTopResult.album,
          durationSec: effectiveTopResult.durationSec || 210,
          thumbnail: effectiveTopResult.thumbnail,
          isVideo: effectiveTopResult.type === 'video',
        });
      onPlayTrack(matched, [matched], !preferMusicOnly && effectiveTopResult.type === 'video');
    } else if (songs[0]) {
      onPlayTrack(songs[0], [songs[0]], false);
    } else if (videos[0]) {
      onPlayTrack(videos[0], [videos[0]], false);
    }
  };

  const renderTrackMenu = (track: Track, queueList: Track[]) => {
    const isSaved = savedTrackIds.has(track.id);
    const isLiked = likedTrackIds.includes(track.id);
    const isYt = track.source === 'youtube';
    const isDl = downloadedIds.has(track.id) || Boolean(track.isLocalImport);

    return (
      <div
        data-bitchord-menu="true"
        className="absolute right-0 top-11 z-40 w-56 rounded-2xl border border-zinc-200 dark:border-white/12 bg-white dark:bg-[#242426] shadow-2xl py-1.5 text-left"
      >
        <button
          type="button"
          onClick={() => {
            onPlayTrack(track, queueList, false);
            setOpenMenuTrackId(null);
          }}
          className="w-full px-3.5 py-2.5 text-xs font-medium flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors"
        >
          <Play className="w-3.5 h-3.5 text-[#fa243c]" />
          Play Now
        </button>

        <button
          type="button"
          onClick={() => {
            onPlayNext(track);
            setOpenMenuTrackId(null);
          }}
          className="w-full px-3.5 py-2.5 text-xs font-medium flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors"
        >
          <ListPlus className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-300" />
          Play Next
        </button>

        <button
          type="button"
          onClick={() => {
            onAddToQueue(track);
            setOpenMenuTrackId(null);
          }}
          className="w-full px-3.5 py-2.5 text-xs font-medium flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors"
        >
          <ListEnd className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-300" />
          Add to Queue
        </button>

        {isYt && (
          <button
            type="button"
            onClick={() => {
              onPlayTrack(track, queueList, true);
              setOpenMenuTrackId(null);
            }}
            className="w-full px-3.5 py-2.5 text-xs font-medium flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors"
          >
            <Film className="w-3.5 h-3.5 text-[#fa243c]" />
            Watch Motion Video
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            onOpenLyrics(track, queueList);
            setOpenMenuTrackId(null);
          }}
          className="w-full px-3.5 py-2.5 text-xs font-medium flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors"
        >
          <MessageSquareQuote className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-300" />
          View Synced Lyrics
        </button>

        <div className="my-1 border-t border-zinc-100 dark:border-white/[0.08]" />

        {isYt ? (
          <button
            type="button"
            onClick={() => {
              onAddToLibrary(track);
              setOpenMenuTrackId(null);
            }}
            className="w-full px-3.5 py-2.5 text-xs font-medium flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors"
          >
            {isSaved ? (
              <Check className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <Plus className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-300" />
            )}
            {isSaved ? 'Saved in Library' : 'Add to Library'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onToggleDownload(track.id);
              setOpenMenuTrackId(null);
            }}
            className="w-full px-3.5 py-2.5 text-xs font-medium flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors"
          >
            {isDl ? (
              <Check className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <Download className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-300" />
            )}
            {isDl ? 'Available Offline' : 'Download Offline'}
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            onToggleLike(track.id);
            setOpenMenuTrackId(null);
          }}
          className="w-full px-3.5 py-2.5 text-xs font-medium flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors"
        >
          <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-[#fa243c] text-[#fa243c]' : 'text-zinc-500 dark:text-zinc-300'}`} />
          {isLiked ? 'Remove from Favorites' : 'Add to Favorites'}
        </button>

        <button
          type="button"
          onClick={() => {
            onShareTrack(track);
            setOpenMenuTrackId(null);
          }}
          className="w-full px-3.5 py-2.5 text-xs font-medium flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors"
        >
          <Share2 className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-300" />
          Share Track
        </button>
      </div>
    );
  };

  const renderSongRow = (track: Track, queueList: Track[], indexNum?: number) => {
    const active = track.id === currentTrackId;
    const isSaved = savedTrackIds.has(track.id);
    const isDl = downloadedIds.has(track.id) || Boolean(track.isLocalImport);
    const isYt = track.source === 'youtube';
    const menuOpen = openMenuTrackId === track.id;

    return (
      <div
        key={track.id}
        className={`relative px-3.5 sm:px-5 py-2.5 flex items-center gap-3.5 hover:bg-zinc-100/75 dark:hover:bg-white/[0.05] transition-colors group ${
          active ? 'bg-[#fa243c]/[0.07] dark:bg-[#fa243c]/[0.12]' : ''
        }`}
      >
        {typeof indexNum === 'number' && (
          <span className="w-5 text-xs font-mono tabular-nums text-zinc-400 text-right hidden sm:inline shrink-0">
            {indexNum + 1}
          </span>
        )}

        <button
          type="button"
          onClick={() => {
            if (active) onTogglePlay();
            else onPlayTrack(track, queueList, false);
          }}
          className="flex items-center gap-3.5 flex-1 min-w-0 text-left"
        >
          <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-zinc-900 shrink-0 shadow-sm">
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
              className={`font-medium text-sm truncate ${
                active ? 'text-[#fa233b] dark:text-[#ff375f]' : ''
              }`}
            >
              {track.title}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
              {track.artist}
              {track.album && track.album !== 'YouTube Music' ? ` · ${track.album}` : ''}
              {track.formatLabel && track.formatLabel !== 'YouTube Music' ? ` · ${track.formatLabel}` : ''}
            </p>
          </div>
        </button>

        <span className="hidden md:inline text-xs font-mono tabular-nums text-zinc-400 shrink-0">
          {fmtTime(track.duration)}
        </span>

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0" data-bitchord-menu="true">
          <button
            type="button"
            onClick={() => onToggleLike(track.id)}
            className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl transition-colors ${
              likedTrackIds.includes(track.id)
                ? 'text-[#fa2d48]'
                : 'text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
            }`}
            aria-label={likedTrackIds.includes(track.id) ? 'Remove from favorites' : 'Favorite song'}
            title="Favorite Song"
          >
            <Heart className={`w-4 h-4 ${likedTrackIds.includes(track.id) ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => onPlayNext(track)}
            className="hidden sm:flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] transition-colors"
            aria-label={`Play ${track.title} next`}
            title="Play Next"
          >
            <ListPlus className="w-4 h-4" />
          </button>

          {isYt ? (
            <button
              type="button"
              onClick={() => onAddToLibrary(track)}
              className={`hidden sm:flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl transition-colors ${
                isSaved
                  ? 'text-emerald-500'
                  : 'text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/[0.08]'
              }`}
              aria-label={isSaved ? 'Saved in library' : 'Add to library'}
              title={isSaved ? 'Saved in Library' : 'Add to Library'}
            >
              {isSaved ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onToggleDownload(track.id)}
              className={`hidden sm:flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl transition-colors ${
                isDl
                  ? 'text-emerald-500'
                  : 'text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/[0.08]'
              }`}
              aria-label={isDl ? 'Available offline' : 'Download offline'}
              title={isDl ? 'Available Offline' : 'Download Offline'}
            >
              {isDl ? <Check className="w-4 h-4" /> : <Download className="w-4 h-4" />}
            </button>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenuTrackId(menuOpen ? null : track.id)}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] transition-colors"
              aria-label={`More actions for ${track.title}`}
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
            {menuOpen && renderTrackMenu(track, queueList)}
          </div>
        </div>
      </div>
    );
  };

  // INLINE ARTIST / ALBUM DETAIL VIEW (Spotify / BitChord Drilldown!)
  if (browseLoading) {
    return (
      <div className="py-20 flex flex-col items-center justify-center gap-3 text-zinc-500 dark:text-zinc-400">
        <Loader2 className="w-7 h-7 animate-spin text-[#fa243c]" />
        <p className="text-sm font-medium">Loading official tracks & discography...</p>
      </div>
    );
  }

  if (browseDetail) {
    const isArtistView = browseDetail.kind === 'artist';
    return (
      <div className="space-y-8">
        <button
          type="button"
          onClick={() => setBrowseDetail(null)}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#fa233b] dark:text-[#ff375f] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Search Results
        </button>

        {/* Artist / Album Hero Banner */}
        <section
          className="rounded-3xl border border-zinc-200/80 dark:border-white/10 p-6 sm:p-8 flex flex-col sm:flex-row items-center sm:items-end gap-6"
          style={{
            background:
              'linear-gradient(135deg, rgba(250, 36, 60, 0.22) 0%, rgba(28, 28, 30, 0.08) 72%)',
          }}
        >
          {browseDetail.thumbnail && (
            <img
              src={browseDetail.thumbnail}
              alt={browseDetail.title}
              referrerPolicy="no-referrer"
              className={`w-36 h-36 sm:w-44 sm:h-44 object-cover shadow-2xl border border-white/15 shrink-0 ${
                isArtistView ? 'rounded-full' : 'rounded-2xl'
              }`}
            />
          )}
          <div className="flex-1 min-w-0 text-center sm:text-left space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#fa233b] dark:text-[#ff375f]">
              {isArtistView ? 'Official Artist' : browseDetail.kind === 'album' ? 'Album' : 'Playlist'}
            </p>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-display font-bold tracking-tight [text-wrap:balance]">
              {browseDetail.title}
            </h2>
            {browseDetail.subtitle && (
              <p className="text-sm text-zinc-600 dark:text-zinc-300 line-clamp-2 max-w-2xl">
                {browseDetail.subtitle}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-2">
              {browseDetail.tracks.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => onPlayTrack(browseDetail.tracks[0], browseDetail.tracks, false)}
                    className="min-h-[44px] px-6 rounded-xl bg-[#fa243c] hover:bg-[#e61e35] text-white font-semibold text-sm flex items-center gap-2 shadow-md shadow-[#fa243c]/25 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Play
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const shuffled = [...browseDetail.tracks].sort(() => Math.random() - 0.5);
                      onPlayTrack(shuffled[0], shuffled, false);
                    }}
                    className="min-h-[44px] px-5 rounded-xl bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Shuffle className="w-4 h-4 text-[#fa243c]" />
                    Shuffle
                  </button>
                </>
              )}
              {isArtistView && (
                <button
                  type="button"
                  onClick={() =>
                    onToggleFavoriteArtist({
                      id: browseDetail.browseId || `artist-${browseDetail.title.toLowerCase()}`,
                      browseId: browseDetail.browseId,
                      name: browseDetail.title,
                      thumbnail: browseDetail.thumbnail,
                      subscribers: browseDetail.subtitle,
                    })
                  }
                  className={`min-h-[44px] px-5 rounded-xl text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                    isArtistFav(browseDetail.title, browseDetail.browseId)
                      ? 'bg-[#fa2d48]/18 text-[#fa2d48] border border-[#fa2d48]/45'
                      : 'bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15'
                  }`}
                >
                  <Heart
                    className={`w-4 h-4 ${
                      isArtistFav(browseDetail.title, browseDetail.browseId)
                        ? 'fill-current text-[#fa2d48]'
                        : ''
                    }`}
                  />
                  {isArtistFav(browseDetail.title, browseDetail.browseId)
                    ? 'Favorited Artist'
                    : 'Favorite Artist'}
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Popular Tracks / Album Tracklist */}
        <section className="space-y-3">
          <h3 className="text-lg font-display font-bold tracking-tight">
            {isArtistView ? 'Popular Songs' : 'Tracks'}
          </h3>
          <div className="rounded-3xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06]">
            {browseDetail.tracks.length === 0 ? (
              <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                No playable tracks found in this collection.
              </div>
            ) : (
              browseDetail.tracks.map((t, idx) => renderSongRow(t, browseDetail.tracks, idx))
            )}
          </div>
        </section>

        {/* Artist Albums & Singles Discography */}
        {browseDetail.albums.length > 0 && (
          <section className="space-y-3.5">
            <h3 className="text-lg font-display font-bold tracking-tight">Albums & Singles</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
              {browseDetail.albums.map((alb) => (
                <button
                  key={alb.browseId}
                  type="button"
                  onClick={() => void handleOpenBrowse(alb.browseId, alb.title)}
                  className="group rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-3 text-left hover:border-[#fa243c]/50 transition-colors"
                >
                  <div className="relative aspect-square rounded-xl overflow-hidden bg-zinc-900 mb-3">
                    <img
                      src={alb.thumbnail}
                      alt={alb.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <p className="font-display font-semibold text-sm truncate">{alb.title}</p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                    {alb.kind}{alb.year ? ` · ${alb.year}` : ''}
                  </p>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  // Decide the right-hand "Songs" list next to Top Result (Spotify / BitChord layout!)
  const spotlightSongs: Track[] =
    topResult?.type === 'artist' && topResult.topSongs && topResult.topSongs.length > 0
      ? [
          ...topResult.topSongs.map(ytItemToTrack),
          ...songs.filter((s) => !topResult.topSongs!.some((ts) => ts.videoId === s.youtubeVideoId)),
        ].slice(0, 4)
      : songs.slice(0, 4);

  return (
    <div className="space-y-6">
      {/* BitChord / Apple Music Search Header */}
      <div className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <h2 className="text-3xl sm:text-4xl font-display font-bold tracking-tight">Search</h2>
          <button
            type="button"
            onClick={onOpenVoice}
            className="min-h-[40px] px-4 rounded-xl bg-[#fa243c]/12 text-[#fa233b] dark:bg-[#fa243c]/20 dark:text-[#ff375f] font-semibold text-xs flex items-center gap-1.5 hover:bg-[#fa243c]/25 transition-colors whitespace-nowrap shrink-0"
          >
            <Mic className="w-3.5 h-3.5" />
            Voice Search
          </button>
        </div>

        {/* Dedicated BitChord Search Bar with Live Autocomplete Suggestions */}
        <div ref={searchBoxRef} className="relative">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setShowSuggestions(false);
              recordSearch(query);
            }}
            className="relative"
          >
            <Search className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onFocus={() => setShowSuggestions(true)}
              onChange={(e) => {
                onChangeQuery(e.target.value);
                setShowSuggestions(true);
              }}
              placeholder="Search artists, songs, albums, or YouTube Music..."
              className="w-full h-12 pl-11 pr-20 rounded-2xl border border-zinc-200/90 dark:border-white/12 bg-white dark:bg-[#1c1c1e] text-sm font-medium placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-[#fa243c] shadow-sm transition-colors"
            />
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {ytLoading && <Loader2 className="w-4 h-4 animate-spin text-[#fa243c] mr-1" />}
              {query.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeQuery('');
                    setShowSuggestions(false);
                  }}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </form>

          {/* Live Suggestions Popover */}
          {showSuggestions && trimmedQuery.length > 0 && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-[54px] z-30 rounded-2xl border border-zinc-200 dark:border-white/12 bg-white/95 dark:bg-[#1c1c1e]/95 backdrop-blur-2xl shadow-2xl overflow-hidden divide-y divide-zinc-100 dark:divide-white/[0.06]">
              {suggestions.map((s) => (
                <div
                  key={s}
                  className="flex items-center justify-between px-4 py-2.5 hover:bg-zinc-100/80 dark:hover:bg-white/[0.05] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onChangeQuery(s);
                      recordSearch(s);
                      setShowSuggestions(false);
                    }}
                    className="flex items-center gap-3 flex-1 min-w-0 text-left text-sm"
                  >
                    <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <span className="truncate font-medium">{s}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeQuery(s)}
                    className="p-1.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-white shrink-0"
                    aria-label={`Fill query ${s}`}
                  >
                    <ArrowUpLeft className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* BitChord / Spotify Filter Chips */}
        {trimmedQuery.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {FILTER_TABS.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeFilter(tab.id)}
                  className={`min-h-[36px] px-4 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'apu-accent-bg text-white shadow-sm'
                      : 'bg-zinc-200/75 dark:bg-[#1c1c1e] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-[#2c2c2e]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* EMPTY STATE: Recent Searches + Browse Categories */}
      {trimmedQuery.length === 0 ? (
        <div className="space-y-8">
          {recentSearches.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-display font-bold tracking-tight">Recent Searches</h3>
                <button
                  type="button"
                  onClick={() => setRecentSearches([])}
                  className="text-xs font-semibold text-[#fa233b] dark:text-[#ff375f] hover:underline"
                >
                  Clear
                </button>
              </div>
              <div className="rounded-3xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
                {recentSearches.slice(0, 6).map((term) => (
                  <div
                    key={term}
                    className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onChangeQuery(term);
                        setShowSuggestions(false);
                      }}
                      className="flex items-center gap-3 flex-1 min-w-0 text-left text-sm font-medium"
                    >
                      <Clock className="w-4 h-4 text-zinc-400 shrink-0" />
                      <span className="truncate">{term}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRecentSearches((prev) => prev.filter((item) => item !== term))}
                      className="p-1.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-white rounded-lg"
                      aria-label={`Remove ${term} from recent searches`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-3.5">
            <h3 className="text-base font-display font-bold tracking-tight">Browse Categories</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
              {BROWSE_CATEGORIES.map((cat) => (
                <button
                  key={cat.title}
                  type="button"
                  onClick={() => {
                    onChangeFilter('all');
                    onChangeQuery(cat.query);
                    recordSearch(cat.query);
                    setShowSuggestions(false);
                  }}
                  className={`group relative h-28 sm:h-32 rounded-2xl p-4 text-left overflow-hidden bg-gradient-to-br ${cat.gradient} text-white shadow-sm hover:scale-[1.015] active:scale-[0.99] transition-transform flex flex-col justify-end`}
                >
                  <div className="absolute -right-4 -top-4 w-20 h-20 rounded-full bg-white/15 blur-xl group-hover:scale-125 transition-transform" />
                  <p className="font-display font-bold text-base sm:text-lg leading-tight relative z-10">
                    {cat.title}
                  </p>
                  <p className="text-xs text-white/80 mt-0.5 relative z-10">{cat.subtitle}</p>
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-3.5">
            <h3 className="text-base font-display font-bold tracking-tight">Saved in Your Library</h3>
            <div className="rounded-3xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06]">
              {allLibraryTracks.slice(0, 4).map((t) => renderSongRow(t, allLibraryTracks))}
            </div>
          </section>
        </div>
      ) : (
        /* ACTIVE SEARCH RESULTS — SPOTIFY / BITCHORD REAL YOUTUBE MUSIC RESULTS */
        <div className="space-y-8">
          {(offlineMode || !isOnline) && filter !== 'library' && (
            <div className="rounded-2xl border border-[#fa243c]/25 bg-[#fa243c]/10 px-4 py-3 flex items-center gap-3 text-xs text-[#fa233b] dark:text-[#ff6b81]">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>Offline mode active — showing instant matches from your local & downloaded library.</span>
            </div>
          )}

          {(ytError || browseError) && filter !== 'library' && (
            <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">
              {ytError || browseError}
            </div>
          )}

          {/* 1. SPOTIFY / BITCHORD "TOP RESULT" (Artist IN FRONT!) + "SONGS" SPLIT */}
          {filter === 'all' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Top Result Card (Artist with circular photo when searching an artist, Song/Album card otherwise) */}
              <div className="lg:col-span-5 space-y-3">
                <h3 className="text-lg font-display font-bold tracking-tight">Top Result</h3>
                {ytLoading && !effectiveTopResult && songs.length === 0 ? (
                  <div className="rounded-3xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-6 h-[256px] animate-pulse flex flex-col justify-between">
                    <div className="w-24 h-24 rounded-full bg-zinc-200 dark:bg-white/10" />
                    <div className="space-y-2">
                      <div className="h-7 w-2/3 rounded-lg bg-zinc-200 dark:bg-white/10" />
                      <div className="h-4 w-1/2 rounded-lg bg-zinc-200 dark:bg-white/10" />
                    </div>
                  </div>
                ) : effectiveTopResult ? (
                  <div className="group relative rounded-3xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-6 space-y-5 shadow-sm transition-colors">
                    <div
                      onClick={() => {
                        if ((effectiveTopResult.type === 'artist' || effectiveTopResult.type === 'album') && effectiveTopResult.browseId) {
                          void handleOpenBrowse(effectiveTopResult.browseId, effectiveTopResult.title);
                        } else {
                          handlePlayTopResult();
                        }
                      }}
                      className="cursor-pointer space-y-4"
                    >
                      <img
                        src={effectiveTopResult.thumbnail}
                        alt={effectiveTopResult.title}
                        referrerPolicy="no-referrer"
                        className={`w-28 h-28 object-cover shadow-xl bg-zinc-900 ${
                          effectiveTopResult.type === 'artist' ? 'rounded-full' : 'rounded-2xl'
                        }`}
                      />
                      <div className="space-y-1">
                        <h4 className="text-2xl sm:text-3xl font-display font-bold tracking-tight line-clamp-2">
                          {effectiveTopResult.title}
                        </h4>
                        <p className="text-sm text-zinc-500 dark:text-zinc-400">
                          {effectiveTopResult.subtitle || (effectiveTopResult.type === 'artist' ? 'Artist' : 'Song · Official Audio')}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handlePlayTopResult}
                        className="min-h-[44px] px-5 rounded-xl apu-accent-bg hover:opacity-95 text-white font-semibold text-sm flex items-center gap-2 transition-opacity shadow-md whitespace-nowrap shrink-0"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        {effectiveTopResult.type === 'artist' ? 'Play Top Songs' : 'Play'}
                      </button>

                      {(effectiveTopResult.type === 'artist' || effectiveTopResult.type === 'album') && effectiveTopResult.browseId && (
                        <button
                          type="button"
                          onClick={() => void handleOpenBrowse(effectiveTopResult.browseId!, effectiveTopResult.title)}
                          className="min-h-[44px] px-4 rounded-xl bg-zinc-100 dark:bg-[#2c2c2e] hover:bg-zinc-200 dark:hover:bg-white/15 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                        >
                          {effectiveTopResult.type === 'artist' ? 'View Artist' : 'View Album'}
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {effectiveTopResult.type === 'artist' && (
                        <button
                          type="button"
                          onClick={() =>
                            onToggleFavoriteArtist({
                              id: effectiveTopResult.browseId || `artist-${effectiveTopResult.title.toLowerCase()}`,
                              browseId: effectiveTopResult.browseId,
                              name: effectiveTopResult.title,
                              thumbnail: effectiveTopResult.thumbnail,
                              subscribers: effectiveTopResult.subtitle,
                            })
                          }
                          className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                            isArtistFav(effectiveTopResult.title, effectiveTopResult.browseId)
                              ? 'apu-accent-soft'
                              : 'bg-zinc-100 dark:bg-[#2c2c2e] hover:bg-zinc-200 dark:hover:bg-white/15'
                          }`}
                        >
                          <Heart
                            className={`w-3.5 h-3.5 ${
                              isArtistFav(effectiveTopResult.title, effectiveTopResult.browseId) ? 'fill-current' : ''
                            }`}
                          />
                          {isArtistFav(effectiveTopResult.title, effectiveTopResult.browseId) ? 'Favorited' : 'Favorite'}
                        </button>
                      )}
                    </div>
                  </div>
                ) : songs[0] ? (
                  <div className="rounded-3xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-6 space-y-5 shadow-sm">
                    <img
                      src={songs[0].coverUrl}
                      alt={songs[0].title}
                      referrerPolicy="no-referrer"
                      className="w-28 h-28 rounded-2xl object-cover shadow-xl bg-zinc-900"
                    />
                    <div className="space-y-1">
                      <h4 className="text-2xl font-display font-bold tracking-tight line-clamp-2">
                        {songs[0].title}
                      </h4>
                      <p className="text-sm text-zinc-500 dark:text-zinc-400">
                        Song · {songs[0].artist}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => onPlayTrack(songs[0], [songs[0]], false)}
                        className="min-h-[44px] px-5 rounded-xl apu-accent-bg hover:opacity-95 text-white font-semibold text-sm flex items-center gap-2"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        Play
                      </button>
                      <button
                        type="button"
                        onClick={() => onPlayNext(songs[0])}
                        className="min-h-[44px] px-4 rounded-xl bg-zinc-100 dark:bg-[#2c2c2e] text-xs font-semibold flex items-center gap-1.5"
                      >
                        <ListPlus className="w-4 h-4" />
                        Play Next
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-3xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                    No top result for “{trimmedQuery}”.
                  </div>
                )}
              </div>

              {/* Right-hand Official Songs list (Spotify / BitChord split!) */}
              <div className="lg:col-span-7 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-display font-bold tracking-tight">Songs</h3>
                  {songs.length > 4 && (
                    <button
                      type="button"
                      onClick={() => onChangeFilter('songs')}
                      className="text-xs font-semibold text-[#fa233b] dark:text-[#ff375f] hover:underline"
                    >
                      See All
                    </button>
                  )}
                </div>

                <div className="rounded-3xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06]">
                  {ytLoading && spotlightSongs.length === 0 ? (
                    <div className="p-4 space-y-3">
                      {[1, 2, 3, 4].map((n) => (
                        <div key={n} className="flex items-center gap-3 animate-pulse">
                          <div className="w-12 h-12 rounded-xl bg-zinc-200 dark:bg-white/10 shrink-0" />
                          <div className="flex-1 space-y-2">
                            <div className="h-3.5 w-2/3 rounded bg-zinc-200 dark:bg-white/10" />
                            <div className="h-3 w-1/3 rounded bg-zinc-200 dark:bg-white/10" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : spotlightSongs.length === 0 ? (
                    <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                      No official songs found for “{trimmedQuery}”.
                    </div>
                  ) : (
                    spotlightSongs.map((t) => renderSongRow(t, [t]))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 2. OFFICIAL ARTISTS ROW (Real Artists with Official Circular Portraits — Clickable!) */}
          {(filter === 'all' || filter === 'artists') && (
            <>
              {filter === 'artists' && ytLoading && artists.length === 0 ? (
                <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#fa243c]" />
                  Searching official artists...
                </div>
              ) : artists.length > 0 ? (
                <section className="space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-display font-bold tracking-tight">Artists</h3>
                    {filter === 'all' && artists.length > 5 && (
                      <button
                        type="button"
                        onClick={() => onChangeFilter('artists')}
                        className="text-xs font-semibold text-[#fa233b] dark:text-[#ff375f] hover:underline"
                      >
                        See All
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                    {(filter === 'artists' ? artists : artists.slice(0, 5)).map((artist) => {
                      const fav = isArtistFav(artist.name, artist.browseId);
                      return (
                        <div
                          key={artist.browseId}
                          className="group relative rounded-3xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-4 flex flex-col items-center text-center hover:border-[#fa243c]/50 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onToggleFavoriteArtist({
                                id: artist.browseId || `artist-${artist.name.toLowerCase()}`,
                                browseId: artist.browseId,
                                name: artist.name,
                                thumbnail: artist.thumbnail,
                                subscribers: artist.subscribers,
                              })
                            }
                            className={`absolute top-2.5 right-2.5 w-8 h-8 rounded-full flex items-center justify-center transition-colors z-10 ${
                              fav
                                ? 'bg-[#fa2d48]/15 text-[#fa2d48]'
                                : 'bg-zinc-100/90 dark:bg-black/40 text-zinc-400 hover:text-[#fa2d48]'
                            }`}
                            aria-label={fav ? `Unfavorite ${artist.name}` : `Favorite ${artist.name}`}
                          >
                            <Heart className={`w-4 h-4 ${fav ? 'fill-current' : ''}`} />
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleOpenBrowse(artist.browseId, artist.name)}
                            className="flex flex-col items-center w-full"
                          >
                            <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden bg-zinc-900 shadow-md mb-3 flex items-center justify-center">
                              {artist.thumbnail ? (
                                <img
                                  src={artist.thumbnail}
                                  alt={artist.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                />
                              ) : (
                                <UserRound className="w-10 h-10 text-zinc-500" />
                              )}
                            </div>
                            <p className="font-display font-semibold text-sm truncate w-full">
                              {artist.name}
                            </p>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate w-full mt-0.5">
                              {artist.subscribers || 'Artist'}
                            </p>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ) : filter === 'artists' ? (
                <div className="rounded-3xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
                  No artists found for “{trimmedQuery}”.
                </div>
              ) : null}
            </>
          )}

          {/* 3. SONGS FULL LIST (in 'songs' filter OR remaining songs in 'all') */}
          {filter === 'songs' && (
            <section className="space-y-3">
              <h3 className="text-lg font-display font-bold tracking-tight">Songs</h3>
              <div className="rounded-3xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06]">
                {ytLoading && songs.length === 0 ? (
                  <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400 flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-[#fa243c]" />
                    Searching YouTube Music songs...
                  </div>
                ) : songs.length === 0 ? (
                  <div className="p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
                    No official songs matched “{trimmedQuery}”.
                  </div>
                ) : (
                  songs.map((t, idx) => renderSongRow(t, [t], idx))
                )}
              </div>
            </section>
          )}

          {/* 4. OFFICIAL ALBUMS & SINGLES (Clickable -> opens real Album tracklist!) */}
          {(filter === 'all' || filter === 'albums') && (
            <>
              {filter === 'albums' && ytLoading && albums.length === 0 ? (
                <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#fa243c]" />
                  Searching official albums...
                </div>
              ) : albums.length > 0 ? (
                <section className="space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-display font-bold tracking-tight">Albums & Singles</h3>
                    {filter === 'all' && albums.length > 5 && (
                      <button
                        type="button"
                        onClick={() => onChangeFilter('albums')}
                        className="text-xs font-semibold text-[#fa233b] dark:text-[#ff375f] hover:underline"
                      >
                        See All
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                    {(filter === 'albums' ? albums : albums.slice(0, 5)).map((alb) => (
                      <button
                        key={alb.browseId}
                        type="button"
                        onClick={() => void handleOpenBrowse(alb.browseId, alb.title)}
                        className="group rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-3 text-left hover:border-[#fa243c]/50 transition-colors"
                      >
                        <div className="relative aspect-square rounded-xl overflow-hidden bg-zinc-900 mb-3">
                          <img
                            src={alb.thumbnail}
                            alt={alb.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <div className="absolute bottom-2 right-2 w-9 h-9 rounded-full bg-[#fa243c] text-white flex items-center justify-center shadow-lg opacity-0 group-hover:opacity-100 transition-opacity">
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          </div>
                        </div>
                        <p className="font-display font-semibold text-sm truncate">{alb.title}</p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5 flex items-center gap-1">
                          <Disc3 className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {alb.artist}
                            {alb.year ? ` · ${alb.year}` : ''}
                          </span>
                        </p>
                      </button>
                    ))}
                  </div>
                </section>
              ) : filter === 'albums' ? (
                <div className="rounded-3xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
                  No albums found for “{trimmedQuery}”.
                </div>
              ) : null}
            </>
          )}

          {/* 5. MUSIC VIDEOS (In 'all' mode: hidden when Official Songs exist and preferMusicOnly is on; shown automatically as fallback only when Official Songs are unavailable) */}
          {shouldShowVideosSection && (
            <>
              {filter === 'videos' && ytLoading && videos.length === 0 ? (
                <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin apu-accent-text" />
                  Searching music videos...
                </div>
              ) : videos.length > 0 ? (
                <section className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-display font-bold tracking-tight">Music Videos</h3>
                      {isVideoFallbackInAll && (
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                          Official audio unavailable · Showing video music
                        </p>
                      )}
                    </div>
                    {filter === 'all' && videos.length > 4 && (
                      <button
                        type="button"
                        onClick={() => onChangeFilter('videos')}
                        className="text-xs font-semibold apu-accent-text hover:underline"
                      >
                        See All
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {(filter === 'videos' ? videos : videos.slice(0, 4)).map((video) => {
                      const active = video.id === currentTrackId;
                      return (
                        <div
                          key={`vid-${video.id}`}
                          className={`group rounded-2xl border overflow-hidden bg-white dark:bg-[#1c1c1e] transition-colors ${
                            active
                              ? 'border-[var(--apu-accent)]'
                              : 'border-zinc-200/80 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onPlayTrack(video, [video], !preferMusicOnly)}
                            className={`relative w-full overflow-hidden bg-black block ${
                              squareVideoThumbnails ? 'aspect-square' : 'aspect-video'
                            }`}
                          >
                            <img
                              src={video.coverUrl}
                              alt={video.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                              <div className="w-11 h-11 rounded-full apu-accent-bg text-white flex items-center justify-center shadow-lg">
                                <Play className="w-5 h-5 fill-current ml-0.5" />
                              </div>
                            </div>
                            <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md bg-black/80 text-white text-[11px] font-mono tabular-nums">
                              {fmtTime(video.duration)}
                            </span>
                          </button>
                          <div className="p-3.5 space-y-1">
                            <p className="font-display font-semibold text-sm line-clamp-1">{video.title}</p>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                              {video.artist} · {video.formatLabel}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ) : filter === 'videos' ? (
                <div className="rounded-3xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
                  No music videos found for “{trimmedQuery}”.
                </div>
              ) : null}
            </>
          )}

          {/* 6. MORE SONGS (in 'all' mode beyond top 4) */}
          {filter === 'all' && songs.length > 4 && (
            <section className="space-y-3">
              <h3 className="text-lg font-display font-bold tracking-tight">More Songs</h3>
              <div className="rounded-3xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06]">
                {songs.slice(4, 14).map((t) => renderSongRow(t, [t]))}
              </div>
            </section>
          )}

          {/* 7. LIBRARY & OFFLINE MATCHES */}
          {(filter === 'library' || (filter === 'all' && libraryMatches.length > 0)) && (
            <section className="space-y-3">
              <h3 className="text-lg font-display font-bold tracking-tight">In Your Library</h3>
              <div className="rounded-3xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] divide-y divide-zinc-100 dark:divide-white/[0.06]">
                {libraryMatches.length === 0 ? (
                  <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                    No library or offline tracks matched “{trimmedQuery}”.
                  </div>
                ) : (
                  libraryMatches.map((t) => renderSongRow(t, libraryMatches))
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
