import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Check,
  ChevronRight,
  Flame,
  Globe2,
  Languages,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Plus,
  Shuffle,
  Sparkles,
  TrendingUp,
  UserCheck,
  UserPlus,
  Wand2,
  WifiOff,
  Zap,
  Film,
} from 'lucide-react';
import {
  CHART_COUNTRIES,
  type ChartCountryCode,
  type FavoriteArtist,
  type Track,
} from '../types/music';
import { apiUrl } from '../utils/apiBase';
import { ytItemToTrack, type YouTubeResultItem } from './YouTubeStreamView';

interface ExploreCategoryItem {
  title: string;
  params: string;
  colorHex: string;
}

interface ExploreGroup {
  title: string;
  items: ExploreCategoryItem[];
}

interface ExploreCardItem {
  id: string;
  title: string;
  subtitle: string;
  thumbnail: string;
  videoId?: string;
  browseId?: string;
  kind: 'song' | 'album' | 'playlist' | 'artist' | 'video';
}

interface TrendingArtistItem {
  rank: number;
  browseId: string;
  name: string;
  subscribers: string;
  thumbnail: string;
}

interface ChartDetailState {
  type: string;
  title: string;
  subtitle: string;
  accentFrom: string;
  accentTo: string;
  songs: Track[];
  artists: TrendingArtistItem[];
}

interface CategoryDetailState {
  title: string;
  colorHex: string;
  cards: ExploreCardItem[];
  songs: Track[];
}

interface BrowsePlaylistDetail {
  title: string;
  subtitle: string;
  thumbnail: string;
  tracks: Track[];
}

interface BitChordExploreViewProps {
  currentTrackId: string;
  isPlaying: boolean;
  isOnline: boolean;
  effectiveOfflineMode: boolean;
  savedTrackIds: Set<string>;
  favoriteArtists?: FavoriteArtist[];
  isSignedIn?: boolean;
  chartCountry?: ChartCountryCode;
  onChangeChartCountry?: (code: ChartCountryCode) => void;
  onPlayTrack: (track: Track, queueList: Track[]) => void;
  onTogglePlay: () => void;
  onPlayNext: (track: Track) => void;
  onAddToLibrary: (track: Track) => void;
  onToggleFavoriteArtist?: (artist: { id: string; name: string; thumbnail: string }) => void;
  onSignIn?: () => void;
  onOpenMoodMix: () => void;
  onDisableOfflineMode: () => void;
}

interface ChartCardConfig {
  id: string;
  label: string;
  shortLabel: string;
  badge: string;
  subtitle: string;
  shortSubtitle: string;
  kind: 'songs' | 'artists';
  from: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
}

function buildChartCardsForCountry(countryCode: ChartCountryCode): ChartCardConfig[] {
  const country = CHART_COUNTRIES.find((c) => c.code === countryCode) || CHART_COUNTRIES[0];
  const isGlobal = country.code === 'ZZ';

  if (isGlobal) {
    return [
      {
        id: 'global-top50',
        label: 'Trending Globally',
        shortLabel: 'Global Top 50',
        badge: 'Top 50 · Global',
        subtitle: 'Most played songs across the world right now',
        shortSubtitle: 'Worldwide top hits',
        kind: 'songs',
        from: '#2563eb',
        to: '#4f46e5',
        icon: Globe2,
      },
      {
        id: 'regional-videos',
        label: 'Global Music Videos',
        shortLabel: 'Global Videos',
        badge: 'Videos · Global',
        subtitle: 'Top music videos globally · Plays official studio audio first',
        shortSubtitle: 'Top global video hits',
        kind: 'songs',
        from: '#ea580c',
        to: '#be123c',
        icon: Film,
      },
      {
        id: 'shorts-top50',
        label: 'YouTube Shorts Hits',
        shortLabel: 'Shorts Top 50',
        badge: 'Viral · Shorts',
        subtitle: '50 viral tracks blowing up on Shorts & Reels',
        shortSubtitle: 'Viral Shorts & Reels',
        kind: 'songs',
        from: '#db2777',
        to: '#9333ea',
        icon: Zap,
      },
      {
        id: 'artists-global',
        label: 'Top Artists · Global',
        shortLabel: 'Global Artists',
        badge: 'Artists · Global',
        subtitle: 'Worldwide top streamed artists on YouTube Music',
        shortSubtitle: 'Top streamed icons',
        kind: 'artists',
        from: '#059669',
        to: '#0f766e',
        icon: Award,
      },
    ];
  }

  return [
    {
      id: 'regional-top50',
      label: `Trending in ${country.name}`,
      shortLabel: `${country.shortLabel} Top 50`,
      badge: `Top 50 · ${country.name}`,
      subtitle: `Live YouTube Music ${country.name} chartbusters updated daily`,
      shortSubtitle: `Daily ${country.shortLabel} hits`,
      kind: 'songs',
      from: '#ea580c',
      to: '#be123c',
      icon: Flame,
    },
    {
      id: 'global-top50',
      label: 'Trending Globally',
      shortLabel: 'Global Top 50',
      badge: 'Top 50 · World',
      subtitle: 'Most played songs across the world right now',
      shortSubtitle: 'Worldwide top hits',
      kind: 'songs',
      from: '#2563eb',
      to: '#4f46e5',
      icon: Globe2,
    },
    {
      id: 'shorts-top50',
      label: 'YouTube Shorts Hits',
      shortLabel: 'Shorts Top 50',
      badge: 'Viral · Shorts',
      subtitle: '50 viral tracks blowing up on Shorts & Reels',
      shortSubtitle: 'Viral Shorts & Reels',
      kind: 'songs',
      from: '#db2777',
      to: '#9333ea',
      icon: Zap,
    },
    {
      id: 'regional-videos',
      label: `Top Music Videos · ${country.name}`,
      shortLabel: `${country.shortLabel} Videos`,
      badge: `Videos · ${country.shortLabel}`,
      subtitle: `Top charting music videos in ${country.name} · Official audio plays first`,
      shortSubtitle: `${country.shortLabel} video chart`,
      kind: 'songs',
      from: '#0284c7',
      to: '#7c3aed',
      icon: Film,
    },
    {
      id: 'artists-regional',
      label: `Top Artists · ${country.name}`,
      shortLabel: `Artists · ${country.shortLabel}`,
      badge: `Artists · ${country.name}`,
      subtitle: `${country.name}’s biggest charting singers & artists`,
      shortSubtitle: `Top ${country.shortLabel} stars`,
      kind: 'artists',
      from: '#d97706',
      to: '#b91c1c',
      icon: TrendingUp,
    },
    {
      id: 'artists-global',
      label: 'Top Artists · Global',
      shortLabel: 'Global Artists',
      badge: 'Artists · World',
      subtitle: 'Worldwide top streamed artists on YouTube Music',
      shortSubtitle: 'Top streamed icons',
      kind: 'artists',
      from: '#059669',
      to: '#0f766e',
      icon: Award,
    },
  ];
}

interface LanguageAtlasCard {
  id: string;
  name: string;
  nativeScript: string;
  vibe: string;
  region: 'indian' | 'global';
  accent: string;
  glow: string;
}

const LANGUAGE_ATLAS: LanguageAtlasCard[] = [
  {
    id: 'lang-hindi',
    name: 'Hindi',
    nativeScript: 'हिन्दी',
    vibe: 'Bollywood & Indie Soul',
    region: 'indian',
    accent: '#fa2d48',
    glow: '#fb7185',
  },
  {
    id: 'lang-bengali',
    name: 'Bengali',
    nativeScript: 'বাংলা',
    vibe: 'Adhunik, Indie & Folk',
    region: 'indian',
    accent: '#f59e0b',
    glow: '#fbbf24',
  },
  {
    id: 'lang-punjabi',
    name: 'Punjabi',
    nativeScript: 'ਪੰਜਾਬੀ',
    vibe: 'Bhangra, Drill & Pop',
    region: 'indian',
    accent: '#f97316',
    glow: '#fb923c',
  },
  {
    id: 'lang-tamil',
    name: 'Tamil',
    nativeScript: 'தமிழ்',
    vibe: 'Kollywood & Melody',
    region: 'indian',
    accent: '#10b981',
    glow: '#34d399',
  },
  {
    id: 'lang-telugu',
    name: 'Telugu',
    nativeScript: 'తెలుగు',
    vibe: 'Tollywood Chartbusters',
    region: 'indian',
    accent: '#06b6d4',
    glow: '#22d3ee',
  },
  {
    id: 'lang-malayalam',
    name: 'Malayalam',
    nativeScript: 'മലയാളം',
    vibe: 'Acoustic & Cinema Gold',
    region: 'indian',
    accent: '#14b8a6',
    glow: '#2dd4bf',
  },
  {
    id: 'lang-haryanvi',
    name: 'Haryanvi',
    nativeScript: 'हरियाणवी',
    vibe: 'Desi Bass & Folk',
    region: 'indian',
    accent: '#eab308',
    glow: '#facc15',
  },
  {
    id: 'lang-bhojpuri',
    name: 'Bhojpuri',
    nativeScript: 'भोजपुरी',
    vibe: 'Desi Party & Rhythm',
    region: 'indian',
    accent: '#ef4444',
    glow: '#f87171',
  },
  {
    id: 'lang-english',
    name: 'English',
    nativeScript: 'ENG',
    vibe: 'Global Pop, R&B & Rock',
    region: 'global',
    accent: '#3b82f6',
    glow: '#60a5fa',
  },
  {
    id: 'lang-korean',
    name: 'Korean',
    nativeScript: '한국어',
    vibe: 'K-Pop, OST & K-Indie',
    region: 'global',
    accent: '#ec4899',
    glow: '#f472b6',
  },
  {
    id: 'lang-japanese',
    name: 'Japanese',
    nativeScript: '日本語',
    vibe: 'J-Pop, City Pop & Anime',
    region: 'global',
    accent: '#8b5cf6',
    glow: '#a78bfa',
  },
  {
    id: 'lang-spanish',
    name: 'Spanish',
    nativeScript: 'ESPAÑOL',
    vibe: 'Reggaeton & Latin Heat',
    region: 'global',
    accent: '#e11d48',
    glow: '#fb7185',
  },
];

const FALLBACK_EXPLORE_GROUPS: ExploreGroup[] = [
  {
    title: 'Moods & moments',
    items: [
      { title: 'Chill', params: '', colorHex: '#3b82f6' },
      { title: 'Workout', params: '', colorHex: '#ef4444' },
      { title: 'Focus', params: '', colorHex: '#8b5cf6' },
      { title: 'Feel Good', params: '', colorHex: '#f59e0b' },
      { title: 'Party', params: '', colorHex: '#ec4899' },
      { title: 'Romance', params: '', colorHex: '#fa2d48' },
      { title: 'Sleep', params: '', colorHex: '#6366f1' },
      { title: 'Commute', params: '', colorHex: '#10b981' },
    ],
  },
  {
    title: 'Genres',
    items: [
      { title: 'Indian Pop', params: '', colorHex: '#fa2d48' },
      { title: 'Pop', params: '', colorHex: '#f43f5e' },
      { title: 'Hip-Hop', params: '', colorHex: '#f97316' },
      { title: 'R&B & Soul', params: '', colorHex: '#a855f7' },
      { title: 'Indie & Alternative', params: '', colorHex: '#14b8a6' },
      { title: 'Electronic', params: '', colorHex: '#06b6d4' },
      { title: 'Rock', params: '', colorHex: '#dc2626' },
      { title: 'Classical & Piano', params: '', colorHex: '#64748b' },
    ],
  },
];

// Module-level preview cover cache keyed by country so reopening Explore is instant
const cachedChartPreviewsByCountry = new Map<string, Record<string, string[]>>();

function fmtTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

export const BitChordExploreView: React.FC<BitChordExploreViewProps> = ({
  currentTrackId,
  isPlaying,
  isOnline,
  effectiveOfflineMode,
  savedTrackIds,
  favoriteArtists = [],
  isSignedIn = false,
  chartCountry = 'IN',
  onChangeChartCountry,
  onPlayTrack,
  onTogglePlay,
  onPlayNext,
  onAddToLibrary,
  onToggleFavoriteArtist,
  onSignIn,
  onOpenMoodMix,
  onDisableOfflineMode,
}) => {
  const [groups, setGroups] = useState<ExploreGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [chartPreviews, setChartPreviews] = useState<Record<string, string[]>>(
    () => cachedChartPreviewsByCountry.get(chartCountry) || {}
  );
  const [langFilter, setLangFilter] = useState<'all' | 'indian' | 'global'>('all');
  const [chartDetail, setChartDetail] = useState<ChartDetailState | null>(null);
  const [chartLoading, setChartLoading] = useState(false);
  const [categoryDetail, setCategoryDetail] = useState<CategoryDetailState | null>(null);
  const [categoryLoading, setCategoryLoading] = useState(false);
  const [playlistDetail, setPlaylistDetail] = useState<BrowsePlaylistDetail | null>(null);
  const [playlistLoading, setPlaylistLoading] = useState(false);

  const activeChartCards = buildChartCardsForCountry(chartCountry);
  const selectedCountryMeta =
    CHART_COUNTRIES.find((c) => c.code === chartCountry) || CHART_COUNTRIES[0];

  useEffect(() => {
    if (!isOnline || effectiveOfflineMode) return;
    let cancelled = false;
    setLoading(true);
    fetch(apiUrl('/api/youtube/explore'))
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (Array.isArray(data.groups) && data.groups.length > 0) {
          setGroups(data.groups);
        } else {
          setGroups(FALLBACK_EXPLORE_GROUPS);
        }
      })
      .catch(() => {
        if (!cancelled) setGroups(FALLBACK_EXPLORE_GROUPS);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOnline, effectiveOfflineMode]);

  useEffect(() => {
    if (!isOnline || effectiveOfflineMode) return;
    const cached = cachedChartPreviewsByCountry.get(chartCountry);
    if (cached) {
      setChartPreviews(cached);
      return;
    }
    setChartPreviews({});
    let cancelled = false;
    fetch(apiUrl(`/api/youtube/charts?type=previews&country=${encodeURIComponent(chartCountry)}`))
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data || !data.previews || typeof data.previews !== 'object') return;
        const previews = data.previews as Record<string, string[]>;
        cachedChartPreviewsByCountry.set(chartCountry, previews);
        setChartPreviews(previews);
      })
      .catch(() => {
        // Fallback artwork deck renders automatically when previews are unavailable
      });
    return () => {
      cancelled = true;
    };
  }, [isOnline, effectiveOfflineMode, chartCountry]);

  const handleOpenChart = async (
    chartId: string,
    title: string,
    subtitle: string,
    accentFrom: string,
    accentTo: string
  ) => {
    setChartLoading(true);
    setPlaylistDetail(null);
    setCategoryDetail(null);
    setChartDetail({
      type: chartId,
      title,
      subtitle,
      accentFrom,
      accentTo,
      songs: [],
      artists: [],
    });
    try {
      const resp = await fetch(
        apiUrl(
          `/api/youtube/charts?type=${encodeURIComponent(chartId)}&country=${encodeURIComponent(chartCountry)}`
        )
      );
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not load chart.');
      const songs = Array.isArray(data.songs)
        ? (data.songs as YouTubeResultItem[]).map(ytItemToTrack)
        : [];
      const artists = Array.isArray(data.artists) ? (data.artists as TrendingArtistItem[]) : [];
      setChartDetail({
        type: chartId,
        title: data.title || title,
        subtitle: data.subtitle || subtitle,
        accentFrom,
        accentTo,
        songs,
        artists,
      });
    } catch {
      setChartDetail({
        type: chartId,
        title,
        subtitle: 'Could not load live chart right now. Please try again.',
        accentFrom,
        accentTo,
        songs: [],
        artists: [],
      });
    } finally {
      setChartLoading(false);
    }
  };

  const handleOpenArtist = async (artist: TrendingArtistItem) => {
    setPlaylistLoading(true);
    try {
      const resp = await fetch(apiUrl(`/api/youtube/browse/${encodeURIComponent(artist.browseId)}`));
      const data = await resp.json();
      let tracks: Track[] = Array.isArray(data.tracks)
        ? (data.tracks as YouTubeResultItem[]).map(ytItemToTrack)
        : [];
      if (tracks.length === 0) {
        const searchResp = await fetch(
          apiUrl(`/api/youtube/search?q=${encodeURIComponent(artist.name + ' top songs')}&filter=songs`)
        );
        const searchData = await searchResp.json();
        tracks = Array.isArray(searchData.songs)
          ? (searchData.songs as YouTubeResultItem[]).map(ytItemToTrack)
          : [];
      }
      setPlaylistDetail({
        title: data.title || artist.name,
        subtitle: data.subtitle || artist.subscribers,
        thumbnail: data.thumbnail || artist.thumbnail,
        tracks,
      });
    } catch {
      // ignore
    } finally {
      setPlaylistLoading(false);
    }
  };

  const handleOpenCategory = async (item: ExploreCategoryItem) => {
    setCategoryLoading(true);
    setPlaylistDetail(null);
    setChartDetail(null);
    setCategoryDetail({ title: item.title, colorHex: item.colorHex, cards: [], songs: [] });
    try {
      const qs = new URLSearchParams({ title: item.title });
      if (item.params) qs.set('params', item.params);
      const resp = await fetch(apiUrl(`/api/youtube/mood-category?${qs.toString()}`));
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not load category.');
      const songs = Array.isArray(data.songs)
        ? (data.songs as YouTubeResultItem[]).map(ytItemToTrack)
        : [];
      const cards = Array.isArray(data.cards) ? (data.cards as ExploreCardItem[]) : [];
      setCategoryDetail({ title: item.title, colorHex: item.colorHex, cards, songs });
    } catch {
      setCategoryDetail({ title: item.title, colorHex: item.colorHex, cards: [], songs: [] });
    } finally {
      setCategoryLoading(false);
    }
  };

  const handleOpenCard = async (card: ExploreCardItem) => {
    if (card.videoId) {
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
    if (!card.browseId) return;
    setPlaylistLoading(true);
    try {
      const resp = await fetch(apiUrl(`/api/youtube/browse/${encodeURIComponent(card.browseId)}`));
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not load playlist.');
      const tracks = Array.isArray(data.tracks)
        ? (data.tracks as YouTubeResultItem[]).map(ytItemToTrack)
        : [];
      setPlaylistDetail({
        title: data.title || card.title,
        subtitle: data.subtitle || card.subtitle,
        thumbnail: data.thumbnail || card.thumbnail,
        tracks,
      });
    } catch {
      // ignore
    } finally {
      setPlaylistLoading(false);
    }
  };

  // Playlist / Artist drilldown inside Explore
  if (playlistDetail || playlistLoading) {
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setPlaylistDetail(null)}
          className="min-h-[40px] px-3.5 rounded-xl bg-zinc-200/80 dark:bg-[#1c1c1e] text-xs font-semibold inline-flex items-center gap-2 hover:bg-zinc-300 dark:hover:bg-[#2c2c2e] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to {chartDetail?.title || categoryDetail?.title || 'Explore'}
        </button>

        {playlistLoading ? (
          <div className="py-16 flex items-center justify-center gap-3 text-sm text-zinc-500">
            <Loader2 className="w-5 h-5 animate-spin text-[#fa2d48]" />
            Loading tracks...
          </div>
        ) : playlistDetail ? (
          <>
            <section className="rounded-3xl bg-white dark:bg-[#1c1c1e] border border-zinc-200/80 dark:border-white/[0.08] p-5 sm:p-6 flex flex-col sm:flex-row items-center sm:items-end gap-5">
              {playlistDetail.thumbnail && (
                <img
                  src={playlistDetail.thumbnail}
                  alt={playlistDetail.title}
                  referrerPolicy="no-referrer"
                  className="w-36 h-36 sm:w-44 sm:h-44 rounded-2xl object-cover shadow-xl shrink-0"
                />
              )}
              <div className="flex-1 min-w-0 text-center sm:text-left space-y-3">
                <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight [text-wrap:balance]">
                  {playlistDetail.title}
                </h1>
                {playlistDetail.subtitle && (
                  <p className="text-sm text-zinc-500 dark:text-[#8e8e93]">{playlistDetail.subtitle}</p>
                )}
                {playlistDetail.tracks.length > 0 && (
                  <div className="flex items-center justify-center sm:justify-start gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => onPlayTrack(playlistDetail.tracks[0], playlistDetail.tracks)}
                      className="min-h-[44px] px-6 rounded-xl bg-[#fa2d48] text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#e11d38] transition-colors whitespace-nowrap"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      Play
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const shuffled = [...playlistDetail.tracks].sort(() => Math.random() - 0.5);
                        onPlayTrack(shuffled[0], shuffled);
                      }}
                      className="min-h-[44px] px-5 rounded-xl bg-zinc-200/80 dark:bg-[#2c2c2e] text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap"
                    >
                      <Shuffle className="w-4 h-4" />
                      Shuffle
                    </button>
                  </div>
                )}
              </div>
            </section>

            <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0d0d0f] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
              {playlistDetail.tracks.map((track, idx) => {
                const active = track.id === currentTrackId;
                const isSaved = savedTrackIds.has(track.id);
                return (
                  <div
                    key={track.id}
                    className={`flex items-center gap-3 px-3.5 py-2.5 ${
                      active ? 'bg-[#fa2d48]/10' : 'hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="w-6 text-center text-xs font-mono tabular-nums text-zinc-400 shrink-0">
                      {idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        active ? onTogglePlay() : onPlayTrack(track, playlistDetail.tracks)
                      }
                      className="flex-1 min-w-0 flex items-center gap-3 text-left"
                    >
                      <img
                        src={track.coverUrl}
                        alt={track.title}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-lg object-cover shrink-0 bg-zinc-900"
                      />
                      <div className="min-w-0 flex-1">
                        <p className={`text-sm font-semibold truncate ${active ? 'text-[#fa2d48]' : ''}`}>
                          {track.title}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-[#8e8e93] truncate">
                          {track.artist}
                        </p>
                      </div>
                    </button>
                    <span className="hidden sm:inline text-xs font-mono tabular-nums text-zinc-400">
                      {fmtTime(track.duration)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onPlayNext(track)}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                      aria-label={`Play ${track.title} next`}
                    >
                      <ListPlus className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddToLibrary(track)}
                      className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg ${
                        isSaved ? 'text-emerald-500' : 'text-zinc-400 hover:text-[#fa2d48]'
                      }`}
                      aria-label={`Add ${track.title} to library`}
                    >
                      {isSaved ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        ) : null}
      </div>
    );
  }

  // Live Trending Chart / Language Top 50 / Trending Artists View
  if (chartDetail) {
    const isArtistChart = chartDetail.type.startsWith('artists-');
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setChartDetail(null)}
          className="min-h-[40px] px-3.5 rounded-xl bg-zinc-200/80 dark:bg-[#1c1c1e] text-xs font-semibold inline-flex items-center gap-2 hover:bg-zinc-300 dark:hover:bg-[#2c2c2e] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Explore
        </button>

        <section
          className="rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden"
          style={{
            background: `linear-gradient(135deg, ${chartDetail.accentFrom} 0%, ${chartDetail.accentTo} 100%)`,
          }}
        >
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-widest text-white/80">
                YouTube Music Live Charts
              </p>
              <h1 className="text-2xl sm:text-4xl font-display font-bold tracking-tight">
                {chartDetail.title}
              </h1>
              <p className="text-xs sm:text-sm text-white/85 max-w-xl">{chartDetail.subtitle}</p>
            </div>
            {chartDetail.songs.length > 0 && (
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onPlayTrack(chartDetail.songs[0], chartDetail.songs)}
                  className="min-h-[44px] px-6 rounded-xl bg-white text-zinc-950 text-sm font-bold inline-flex items-center gap-2 hover:bg-white/90 transition-colors whitespace-nowrap shadow-md"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Play Top {chartDetail.songs.length}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const shuffled = [...chartDetail.songs].sort(() => Math.random() - 0.5);
                    onPlayTrack(shuffled[0], shuffled);
                  }}
                  className="min-h-[44px] px-5 rounded-xl bg-black/25 hover:bg-black/35 backdrop-blur-md text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap border border-white/20"
                >
                  <Shuffle className="w-4 h-4" />
                  Shuffle
                </button>
              </div>
            )}
          </div>
        </section>

        {chartLoading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-sm text-zinc-500">
            <Loader2 className="w-6 h-6 animate-spin text-[#fa2d48]" />
            <span>Loading live YouTube trends...</span>
          </div>
        ) : isArtistChart ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {chartDetail.artists.map((artist) => {
              const isFollowed = favoriteArtists.some(
                (a) => a.name.trim().toLowerCase() === artist.name.trim().toLowerCase()
              );
              return (
                <div
                  key={artist.browseId}
                  className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-3.5 flex items-center gap-3.5 hover:border-[#fa2d48]/50 transition-colors"
                >
                  <span
                    className={`w-7 text-center font-display font-bold text-sm shrink-0 tabular-nums ${
                      artist.rank <= 3 ? 'text-[#fa2d48]' : 'text-zinc-400'
                    }`}
                  >
                    #{artist.rank}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleOpenArtist(artist)}
                    className="flex-1 min-w-0 flex items-center gap-3 text-left"
                  >
                    <img
                      src={artist.thumbnail}
                      alt={artist.name}
                      referrerPolicy="no-referrer"
                      className="w-13 h-13 rounded-full object-cover shrink-0 bg-zinc-800 border border-white/10"
                    />
                    <div className="min-w-0">
                      <p className="font-display font-bold text-sm truncate">{artist.name}</p>
                      <p className="text-xs text-zinc-500 dark:text-[#8e8e93] truncate mt-0.5">
                        {artist.subscribers}
                      </p>
                    </div>
                  </button>
                  {onToggleFavoriteArtist && (
                    <button
                      type="button"
                      onClick={() =>
                        onToggleFavoriteArtist({
                          id: artist.browseId,
                          name: artist.name,
                          thumbnail: artist.thumbnail,
                        })
                      }
                      className={`min-h-[34px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 shrink-0 transition-colors ${
                        isFollowed
                          ? 'bg-[#fa2d48]/15 text-[#fa2d48]'
                          : 'bg-zinc-100 dark:bg-white/[0.06] text-zinc-600 dark:text-zinc-300 hover:text-[#fa2d48]'
                      }`}
                      aria-label={isFollowed ? `Unfollow ${artist.name}` : `Follow ${artist.name}`}
                    >
                      {isFollowed ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0d0d0f] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
            {chartDetail.songs.map((track, idx) => {
              const active = track.id === currentTrackId;
              const isSaved = savedTrackIds.has(track.id);
              return (
                <div
                  key={`${track.id}-${idx}`}
                  className={`flex items-center gap-3 px-3.5 py-2.5 ${
                    active ? 'bg-[#fa2d48]/10' : 'hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <span
                    className={`w-7 text-center text-xs font-mono font-bold tabular-nums shrink-0 ${
                      idx < 3 ? 'text-[#fa2d48]' : 'text-zinc-400'
                    }`}
                  >
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      active ? onTogglePlay() : onPlayTrack(track, chartDetail.songs)
                    }
                    className="flex-1 min-w-0 flex items-center gap-3 text-left"
                  >
                    <div className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                      <img
                        src={track.coverUrl}
                        alt={track.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      {active && (
                        <div className="absolute inset-0 bg-black/45 flex items-center justify-center text-white">
                          {isPlaying ? (
                            <Pause className="w-4 h-4 fill-current" />
                          ) : (
                            <Play className="w-4 h-4 fill-current" />
                          )}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-semibold truncate ${active ? 'text-[#fa2d48]' : ''}`}>
                        {track.title}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-[#8e8e93] truncate">
                        {track.artist}
                      </p>
                    </div>
                  </button>
                  <span className="hidden sm:inline text-xs font-mono tabular-nums text-zinc-400">
                    {fmtTime(track.duration)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onPlayNext(track)}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                    aria-label={`Play ${track.title} next`}
                  >
                    <ListPlus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddToLibrary(track)}
                    className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg ${
                      isSaved ? 'text-emerald-500' : 'text-zinc-400 hover:text-[#fa2d48]'
                    }`}
                    aria-label={`Add ${track.title} to library`}
                  >
                    {isSaved ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Category drilldown view
  if (categoryDetail) {
    return (
      <div className="space-y-7">
        <button
          type="button"
          onClick={() => setCategoryDetail(null)}
          className="min-h-[40px] px-3.5 rounded-xl bg-zinc-200/80 dark:bg-[#1c1c1e] text-xs font-semibold inline-flex items-center gap-2 hover:bg-zinc-300 dark:hover:bg-[#2c2c2e] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Explore
        </button>

        <section
          className="rounded-3xl p-6 sm:p-8 border border-zinc-200/80 dark:border-white/[0.08]"
          style={{
            background: `linear-gradient(135deg, ${categoryDetail.colorHex}33 0%, rgba(28, 28, 30, 0.2) 70%)`,
          }}
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-zinc-500 dark:text-[#8e8e93]">
                Explore · Moods &amp; Genres
              </p>
              <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight mt-1">
                {categoryDetail.title}
              </h1>
            </div>
            {categoryDetail.songs.length > 0 && (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onPlayTrack(categoryDetail.songs[0], categoryDetail.songs)}
                  className="min-h-[44px] px-6 rounded-xl bg-[#fa2d48] text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#e11d38] transition-colors whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Play Mix
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const shuffled = [...categoryDetail.songs].sort(() => Math.random() - 0.5);
                    onPlayTrack(shuffled[0], shuffled);
                  }}
                  className="min-h-[44px] px-5 rounded-xl bg-white/80 dark:bg-[#2c2c2e] text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <Shuffle className="w-4 h-4" />
                  Shuffle
                </button>
              </div>
            )}
          </div>
        </section>

        {categoryLoading ? (
          <div className="py-16 flex items-center justify-center gap-3 text-sm text-zinc-500">
            <Loader2 className="w-5 h-5 animate-spin text-[#fa2d48]" />
            Loading {categoryDetail.title} playlists &amp; songs...
          </div>
        ) : (
          <>
            {categoryDetail.cards.length > 0 && (
              <section className="space-y-3.5">
                <h2 className="text-xl font-display font-bold tracking-tight">Featured Playlists</h2>
                <div className="flex gap-4 overflow-x-auto pb-2 -mx-1 px-1">
                  {categoryDetail.cards.map((card) => (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => void handleOpenCard(card)}
                      className="group w-40 sm:w-44 shrink-0 text-left space-y-2"
                    >
                      <div className="relative aspect-square rounded-2xl overflow-hidden bg-zinc-900 border border-zinc-200/70 dark:border-white/[0.08]">
                        {card.thumbnail && (
                          <img
                            src={card.thumbnail}
                            alt={card.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{card.title}</p>
                        {card.subtitle && (
                          <p className="text-xs text-zinc-500 dark:text-[#8e8e93] truncate">
                            {card.subtitle}
                          </p>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {categoryDetail.songs.length > 0 && (
              <section className="space-y-3.5">
                <h2 className="text-xl font-display font-bold tracking-tight">Top Songs</h2>
                <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0d0d0f] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
                  {categoryDetail.songs.map((track) => {
                    const active = track.id === currentTrackId;
                    const isSaved = savedTrackIds.has(track.id);
                    return (
                      <div
                        key={track.id}
                        className={`flex items-center gap-3 px-3.5 py-2.5 ${
                          active ? 'bg-[#fa2d48]/10' : 'hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            active ? onTogglePlay() : onPlayTrack(track, categoryDetail.songs)
                          }
                          className="flex-1 min-w-0 flex items-center gap-3 text-left"
                        >
                          <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 bg-zinc-900">
                            <img
                              src={track.coverUrl}
                              alt={track.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            {active && (
                              <div className="absolute inset-0 bg-black/45 flex items-center justify-center text-white">
                                {isPlaying ? (
                                  <Pause className="w-4 h-4 fill-current" />
                                ) : (
                                  <Play className="w-4 h-4 fill-current" />
                                )}
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className={`text-sm font-semibold truncate ${active ? 'text-[#fa2d48]' : ''}`}>
                              {track.title}
                            </p>
                            <p className="text-xs text-zinc-500 dark:text-[#8e8e93] truncate">
                              {track.artist}
                            </p>
                          </div>
                        </button>
                        <span className="hidden sm:inline text-xs font-mono tabular-nums text-zinc-400">
                          {fmtTime(track.duration)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onPlayNext(track)}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                          aria-label={`Play ${track.title} next`}
                        >
                          <ListPlus className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onAddToLibrary(track)}
                          className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg ${
                            isSaved ? 'text-emerald-500' : 'text-zinc-400 hover:text-[#fa2d48]'
                          }`}
                          aria-label={`Add ${track.title} to library`}
                        >
                          {isSaved ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    );
  }

  const visibleLanguages =
    langFilter === 'all'
      ? LANGUAGE_ATLAS
      : LANGUAGE_ATLAS.filter((l) => l.region === langFilter);

  return (
    <div className="space-y-9 pb-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight">Explore</h1>
          <p className="text-sm text-zinc-500 dark:text-[#8e8e93] mt-1">
            Live YouTube Music Charts, Viral Shorts Top 50, Languages, Moods &amp; Genres
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenMoodMix}
          className="min-h-[44px] px-5 rounded-xl apu-accent-bg text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
        >
          <Wand2 className="w-4 h-4" />
          Custom Mood Mix
        </button>
      </div>

      {/* Personalized YouTube Suggestions Google Sign-in Prompt */}
      {!isSignedIn && onSignIn && isOnline && !effectiveOfflineMode && (
        <div className="rounded-2xl border border-[#fa2d48]/25 bg-gradient-to-r from-[#fa2d48]/10 via-white dark:via-[#1c1c1e] to-white dark:to-[#1c1c1e] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#fa2d48]/15 text-[#fa2d48] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-display font-bold">
                Add your Google account for smarter YouTube suggestions
              </p>
              <p className="text-xs text-zinc-500 dark:text-[#8e8e93] mt-0.5">
                Sign in to personalize your Next Play queue, Up Next radio, and trending recommendations.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onSignIn}
            className="min-h-[38px] px-4 rounded-xl bg-[#fa2d48] hover:bg-[#e11d38] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            Sign In with Google
          </button>
        </div>
      )}

      {effectiveOfflineMode || !isOnline ? (
        <div className="rounded-3xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-10 text-center space-y-3">
          <WifiOff className="w-8 h-8 text-zinc-400 mx-auto" />
          <p className="font-display font-semibold">Explore needs an internet connection</p>
          <p className="text-sm text-zinc-500 dark:text-[#8e8e93]">
            Go online to browse live India &amp; Global Top 50 Charts, Shorts Hits, Languages, and Moods.
          </p>
          {isOnline && (
            <button
              type="button"
              onClick={onDisableOfflineMode}
              className="mt-2 min-h-[44px] px-5 rounded-xl bg-[#fa2d48] text-white text-xs font-semibold"
            >
              Switch to Online Mode
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-10">
          {/* 1. COMPACT MULTI-COVER TRENDING CHARTS & TOP ARTISTS + COUNTRY SWITCHER */}
          <section className="space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <h2 className="text-xl font-display font-bold tracking-tight">
                  Trending Charts &amp; Top Artists
                </h2>
                <p className="text-xs text-zinc-500 dark:text-[#8e8e93] mt-0.5">
                  Showing {selectedCountryMeta.name} &amp; Global charts · Tap any deck to open Top 50
                </p>
              </div>
            </div>

            {/* Regional Country Switcher Bar */}
            {onChangeChartCountry && (
              <div
                className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1"
                role="tablist"
                aria-label="Chart Country Region"
              >
                {CHART_COUNTRIES.map((country) => {
                  const active = country.code === chartCountry;
                  return (
                    <button
                      key={country.code}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => onChangeChartCountry(country.code)}
                      className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all border ${
                        active
                          ? 'apu-accent-bg text-white border-transparent shadow-sm'
                          : 'bg-white dark:bg-[#16161a] text-zinc-700 dark:text-zinc-300 border-zinc-200/80 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20'
                      }`}
                    >
                      <span className="font-mono text-[10px] opacity-75">
                        {country.code === 'ZZ' ? 'GLB' : country.code}
                      </span>
                      <span>{country.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div
              className={`grid gap-3 ${
                activeChartCards.length === 4
                  ? 'grid-cols-2 sm:grid-cols-2 lg:grid-cols-4'
                  : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'
              }`}
            >
              {activeChartCards.map((card) => {
                const Icon = card.icon;
                const covers = (chartPreviews[card.id] || []).filter(Boolean);
                const displayCovers = covers.slice(0, 3);

                return (
                  <button
                    key={`${chartCountry}-${card.id}`}
                    type="button"
                    onClick={() =>
                      void handleOpenChart(card.id, card.label, card.subtitle, card.from, card.to)
                    }
                    className="group relative min-h-[146px] p-3.5 rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#16161a] hover:border-zinc-300 dark:hover:border-white/25 text-left overflow-hidden transition-transform duration-200 hover:-translate-y-0.5 active:scale-[0.98] flex flex-col justify-between"
                    style={{
                      backgroundImage: `radial-gradient(circle at 88% 14%, ${card.from}36 0%, ${card.to}14 48%, transparent 74%)`,
                    }}
                  >
                    {/* Top micro-kicker */}
                    <div className="relative z-10 flex items-center justify-between gap-1.5">
                      <span
                        className="inline-flex items-center gap-1 text-[11px] font-semibold tracking-tight truncate"
                        style={{ color: card.from }}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{card.badge}</span>
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-zinc-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
                    </div>

                    {/* Creative Multi-Cover Visual Stage */}
                    <div className="relative z-10 my-2.5 flex items-center justify-center h-[58px]">
                      {card.kind === 'songs' ? (
                        /* Fanned 3-Cover Vinyl Sleeve Deck for Song Charts */
                        <div className="flex items-center justify-center">
                          {displayCovers.length >= 2 ? (
                            displayCovers.slice(0, 3).map((src, idx) => {
                              const isCenter = idx === 1 || (displayCovers.length === 2 && idx === 0);
                              const fanClass =
                                idx === 0
                                  ? 'w-11 h-11 -rotate-12 -mr-3.5 translate-y-1.5 z-0 group-hover:-rotate-[16deg] group-hover:-translate-x-1'
                                  : isCenter
                                  ? 'w-[52px] h-[52px] rotate-0 z-10 group-hover:scale-105'
                                  : 'w-11 h-11 rotate-12 -ml-3.5 translate-y-1.5 z-0 group-hover:rotate-[16deg] group-hover:translate-x-1';
                              return (
                                <div
                                  key={`${card.id}-cover-${idx}`}
                                  className={`rounded-xl overflow-hidden bg-zinc-200 dark:bg-zinc-800 ring-2 ring-white dark:ring-[#16161a] shadow-md transition-transform duration-200 shrink-0 ${fanClass}`}
                                  style={
                                    isCenter
                                      ? { boxShadow: `0 8px 18px -6px ${card.from}80` }
                                      : undefined
                                  }
                                >
                                  <img
                                    src={src}
                                    alt={`${card.shortLabel} cover ${idx + 1}`}
                                    referrerPolicy="no-referrer"
                                    loading="lazy"
                                    decoding="async"
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                              );
                            })
                          ) : (
                            /* Styled multi-sleeve fallback while live previews load */
                            <div className="flex items-center justify-center">
                              <div
                                className="w-10 h-10 rounded-xl -rotate-12 -mr-3 translate-y-1 opacity-55 ring-2 ring-white dark:ring-[#16161a]"
                                style={{ background: `linear-gradient(135deg, ${card.to}, ${card.from})` }}
                              />
                              <div
                                className="w-12 h-12 rounded-xl z-10 flex items-center justify-center text-white shadow-md ring-2 ring-white dark:ring-[#16161a]"
                                style={{ background: `linear-gradient(135deg, ${card.from}, ${card.to})` }}
                              >
                                <Icon className="w-5 h-5" />
                              </div>
                              <div
                                className="w-10 h-10 rounded-xl rotate-12 -ml-3 translate-y-1 opacity-55 ring-2 ring-white dark:ring-[#16161a]"
                                style={{ background: `linear-gradient(135deg, ${card.from}, ${card.to})` }}
                              />
                            </div>
                          )}
                        </div>
                      ) : (
                        /* Overlapping Spotlight Circular Portraits for Top Artist Charts */
                        <div className="flex items-center justify-center -space-x-2.5">
                          {displayCovers.length >= 2 ? (
                            displayCovers.map((src, idx) => {
                              const isSpotlight = idx === 1;
                              return (
                                <div
                                  key={`${card.id}-artist-${idx}`}
                                  className={`rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-800 ring-2 ring-white dark:ring-[#16161a] shadow-md transition-transform duration-200 shrink-0 ${
                                    isSpotlight
                                      ? 'w-[52px] h-[52px] z-20 group-hover:scale-105'
                                      : idx === 0
                                      ? 'w-11 h-11 z-10 translate-y-1 group-hover:-translate-x-1'
                                      : 'w-11 h-11 z-10 translate-y-1 group-hover:translate-x-1'
                                  }`}
                                  style={
                                    isSpotlight
                                      ? { boxShadow: `0 8px 18px -5px ${card.from}85` }
                                      : undefined
                                  }
                                >
                                  <img
                                    src={src}
                                    alt={`${card.shortLabel} portrait ${idx + 1}`}
                                    referrerPolicy="no-referrer"
                                    loading="lazy"
                                    decoding="async"
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                              );
                            })
                          ) : (
                            /* Styled multi-portrait fallback while live previews load */
                            <div className="flex items-center justify-center -space-x-2.5">
                              <div
                                className="w-10 h-10 rounded-full translate-y-1 opacity-55 ring-2 ring-white dark:ring-[#16161a]"
                                style={{ background: `linear-gradient(135deg, ${card.to}, ${card.from})` }}
                              />
                              <div
                                className="w-12 h-12 rounded-full z-10 flex items-center justify-center text-white shadow-md ring-2 ring-white dark:ring-[#16161a]"
                                style={{ background: `linear-gradient(135deg, ${card.from}, ${card.to})` }}
                              >
                                <Icon className="w-5 h-5" />
                              </div>
                              <div
                                className="w-10 h-10 rounded-full translate-y-1 opacity-55 ring-2 ring-white dark:ring-[#16161a]"
                                style={{ background: `linear-gradient(135deg, ${card.from}, ${card.to})` }}
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Compact Bottom Title & 1-line Subtitle */}
                    <div className="relative z-10">
                      <h3 className="font-display font-bold text-sm sm:text-[15px] leading-tight text-zinc-950 dark:text-white truncate">
                        {card.shortLabel}
                      </h3>
                      <p className="text-[11px] text-zinc-500 dark:text-[#8e8e93] truncate mt-0.5">
                        {card.shortSubtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. CREATIVE "SOUND ATLAS" LANGUAGE SECTION */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#fa2d48]/12 text-[#fa2d48] flex items-center justify-center shrink-0">
                  <Languages className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xl font-display font-bold tracking-tight">
                    Sound Atlas · Explore by Language
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-[#8e8e93]">
                    Dive into regional beats &amp; global hits in their native voice
                  </p>
                </div>
              </div>

              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-zinc-200/75 dark:bg-[#1c1c1e] self-start sm:self-auto">
                {(
                  [
                    { id: 'all', label: 'All (12)' },
                    { id: 'indian', label: 'Indian' },
                    { id: 'global', label: 'Global' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setLangFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      langFilter === tab.id
                        ? 'bg-white dark:bg-[#2c2c2e] text-zinc-950 dark:text-white shadow-sm'
                        : 'text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {visibleLanguages.map((lang) => (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() =>
                    void handleOpenChart(
                      lang.id,
                      `${lang.nativeScript} · ${lang.name} Hits`,
                      `${lang.vibe} — Top trending songs in ${lang.name}`,
                      lang.accent,
                      '#111116'
                    )
                  }
                  className="group relative min-h-[112px] p-4 rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#16161a] hover:border-zinc-300 dark:hover:border-white/25 text-left overflow-hidden transition-all hover:-translate-y-0.5 flex flex-col justify-between"
                  style={{
                    backgroundImage: `radial-gradient(circle at 92% 18%, ${lang.accent}30 0%, transparent 58%)`,
                  }}
                >
                  {/* Stylized Native Script Typographic Watermark */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none select-none absolute -right-1.5 -top-1 text-3xl sm:text-4xl font-display font-black tracking-tight opacity-[0.14] dark:opacity-[0.18] group-hover:opacity-[0.26] group-hover:scale-105 transition-all"
                    style={{ color: lang.accent }}
                  >
                    {lang.nativeScript}
                  </span>

                  <div className="relative z-10 flex items-center gap-2">
                    <span
                      className="px-2 py-0.5 rounded-md text-[11px] font-bold"
                      style={{
                        backgroundColor: `${lang.accent}20`,
                        color: lang.accent,
                      }}
                    >
                      {lang.nativeScript}
                    </span>
                  </div>

                  <div className="relative z-10 mt-3">
                    <div className="flex items-center justify-between gap-1">
                      <p className="font-display font-bold text-base leading-tight">{lang.name}</p>
                      <ChevronRight className="w-3.5 h-3.5 text-zinc-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-[#8e8e93] truncate mt-0.5">
                      {lang.vibe}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* 3. MOODS, MOMENTS & GENRES */}
          {loading && groups.length === 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="h-20 rounded-2xl bg-zinc-200/70 dark:bg-[#1c1c1e] animate-pulse"
                />
              ))}
            </div>
          ) : (
            (groups.length > 0 ? groups : FALLBACK_EXPLORE_GROUPS).map((group) => (
              <section key={group.title} className="space-y-4">
                <h2 className="text-xl font-display font-bold tracking-tight">{group.title}</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {group.items.map((item) => (
                    <button
                      key={`${group.title}-${item.title}`}
                      type="button"
                      onClick={() => void handleOpenCategory(item)}
                      className="group relative min-h-[76px] p-4 rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] hover:border-zinc-300 dark:hover:border-white/20 text-left overflow-hidden transition-all flex items-center justify-between gap-2"
                      style={{
                        backgroundImage: `radial-gradient(circle at 0% 50%, ${item.colorHex}26 0%, transparent 62%)`,
                      }}
                    >
                      <span className="font-display font-semibold text-sm sm:text-[15px] leading-snug">
                        {item.title}
                      </span>
                      <ChevronRight className="w-4 h-4 text-zinc-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
                    </button>
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      )}
    </div>
  );
};
