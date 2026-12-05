import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Plus,
  Shuffle,
  Wand2,
  WifiOff,
} from 'lucide-react';
import type { Track } from '../types/music';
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
  onPlayTrack: (track: Track, queueList: Track[]) => void;
  onTogglePlay: () => void;
  onPlayNext: (track: Track) => void;
  onAddToLibrary: (track: Track) => void;
  onOpenMoodMix: () => void;
  onDisableOfflineMode: () => void;
}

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
  onPlayTrack,
  onTogglePlay,
  onPlayNext,
  onAddToLibrary,
  onOpenMoodMix,
  onDisableOfflineMode,
}) => {
  const [groups, setGroups] = useState<ExploreGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [categoryDetail, setCategoryDetail] = useState<CategoryDetailState | null>(null);
  const [categoryLoading, setCategoryLoading] = useState(false);
  const [playlistDetail, setPlaylistDetail] = useState<BrowsePlaylistDetail | null>(null);
  const [playlistLoading, setPlaylistLoading] = useState(false);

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

  const handleOpenCategory = async (item: ExploreCategoryItem) => {
    setCategoryLoading(true);
    setPlaylistDetail(null);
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

  // Playlist drilldown inside Explore
  if (playlistDetail || playlistLoading) {
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setPlaylistDetail(null)}
          className="min-h-[40px] px-3.5 rounded-xl bg-zinc-200/80 dark:bg-[#1c1c1e] text-xs font-semibold inline-flex items-center gap-2 hover:bg-zinc-300 dark:hover:bg-[#2c2c2e] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to {categoryDetail?.title || 'Explore'}
        </button>

        {playlistLoading ? (
          <div className="py-16 flex items-center justify-center gap-3 text-sm text-zinc-500">
            <Loader2 className="w-5 h-5 animate-spin text-[#fa2d48]" />
            Loading playlist tracks...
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
                    <span className="w-5 text-center text-xs font-mono tabular-nums text-zinc-400 shrink-0">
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
                        <p
                          className={`text-sm font-semibold truncate ${
                            active ? 'text-[#fa2d48]' : ''
                          }`}
                        >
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
                Explore · Moods & Genres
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
            Loading {categoryDetail.title} playlists & songs...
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
                            <p
                              className={`text-sm font-semibold truncate ${
                                active ? 'text-[#fa2d48]' : ''
                              }`}
                            >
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

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight">Explore</h1>
          <p className="text-sm text-zinc-500 dark:text-[#8e8e93] mt-1">
            Moods, moments, and genres straight from YouTube Music
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenMoodMix}
          className="min-h-[44px] px-5 rounded-xl bg-[#fa2d48] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#e11d38] transition-colors whitespace-nowrap shrink-0"
        >
          <Wand2 className="w-4 h-4" />
          Custom Mood Mix
        </button>
      </div>

      {effectiveOfflineMode || !isOnline ? (
        <div className="rounded-3xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-10 text-center space-y-3">
          <WifiOff className="w-8 h-8 text-zinc-400 mx-auto" />
          <p className="font-display font-semibold">Explore needs an internet connection</p>
          <p className="text-sm text-zinc-500 dark:text-[#8e8e93]">
            Go online to browse live Moods, Moments, and Genres.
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
      ) : loading && groups.length === 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="h-20 rounded-2xl bg-zinc-200/70 dark:bg-[#1c1c1e] animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="space-y-8">
          {(groups.length > 0 ? groups : FALLBACK_EXPLORE_GROUPS).map((group) => (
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
          ))}
        </div>
      )}
    </div>
  );
};
