import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Flame,
  Heart,
  ListPlus,
  Loader2,
  Music2,
  Play,
  Share2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { Track } from '../types/music';
import { apiUrl } from '../utils/apiBase';
import { nativeHaptic } from '../utils/nativeBridge';
import { ytItemToTrack, type YouTubeResultItem } from './YouTubeStreamView';

interface VibeReelsViewProps {
  likedIds: Set<string>;
  isOnline: boolean;
  effectiveOfflineMode: boolean;
  onPlayFullTrack: (track: Track, queueList: Track[]) => void;
  onToggleLike: (track: Track) => void;
  onAddToQueue: (track: Track) => void;
  onShareTrack: (track: Track) => void;
  onPauseMainPlayer: () => void;
}

interface ReelCardItem {
  track: Track;
  verticalShortId?: string | null;
}

let cachedReelsFeed: Track[] | null = null;

export const VibeReelsView: React.FC<VibeReelsViewProps> = ({
  likedIds,
  isOnline,
  effectiveOfflineMode,
  onPlayFullTrack,
  onToggleLike,
  onAddToQueue,
  onShareTrack,
  onPauseMainPlayer,
}) => {
  const [items, setItems] = useState<ReelCardItem[]>(() =>
    cachedReelsFeed ? cachedReelsFeed.map((track) => ({ track })) : []
  );
  const [loading, setLoading] = useState(!cachedReelsFeed);
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(false);
  const [previewSec, setPreviewSec] = useState(0);
  const [heartBurstId, setHeartBurstId] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastTapRef = useRef<number>(0);

  // Pause main music player while auditioning Vibe Reels previews
  useEffect(() => {
    onPauseMainPlayer();
  }, [onPauseMainPlayer]);

  // Load trending Shorts + India + Global discovery tracks
  useEffect(() => {
    if (!isOnline || effectiveOfflineMode || cachedReelsFeed) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);

    Promise.all([
      fetch(apiUrl('/api/youtube/charts?type=shorts-top50')).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch(apiUrl('/api/youtube/charts?type=india-top50')).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch(apiUrl('/api/youtube/charts?type=global-top50')).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ])
      .then(([shortsData, indiaData, globalData]) => {
        if (cancelled) return;
        const pool: YouTubeResultItem[] = [];
        const seen = new Set<string>();
        const sources = [
          ...(Array.isArray(shortsData?.songs) ? shortsData.songs : []),
          ...(Array.isArray(indiaData?.songs) ? indiaData.songs.slice(0, 15) : []),
          ...(Array.isArray(globalData?.songs) ? globalData.songs.slice(0, 15) : []),
        ];
        for (const s of sources) {
          if (!s?.videoId || seen.has(s.videoId)) continue;
          seen.add(s.videoId);
          pool.push(s);
          if (pool.length >= 30) break;
        }
        const tracks = pool.map(ytItemToTrack);
        cachedReelsFeed = tracks;
        setItems(tracks.map((track) => ({ track })));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOnline, effectiveOfflineMode]);

  // Pre-fetch vertical Short clip ID for the active card + next card
  useEffect(() => {
    if (items.length === 0 || !isOnline || effectiveOfflineMode) return;
    const indices = [activeIndex, activeIndex + 1].filter((i) => i >= 0 && i < items.length);
    indices.forEach((idx) => {
      const target = items[idx];
      if (!target || target.verticalShortId !== undefined) return;
      const params = new URLSearchParams({
        title: target.track.title,
        artist: target.track.artist,
      });
      void fetch(apiUrl(`/api/canvas/apple?${params.toString()}`))
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          const shortId =
            typeof data?.verticalShortId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(data.verticalShortId)
              ? data.verticalShortId
              : null;
          setItems((prev) =>
            prev.map((it, i) => (i === idx ? { ...it, verticalShortId: shortId } : it))
          );
        })
        .catch(() => {
          setItems((prev) =>
            prev.map((it, i) => (i === idx ? { ...it, verticalShortId: null } : it))
          );
        });
    });
  }, [activeIndex, items.length, isOnline, effectiveOfflineMode]);

  // 30-second chorus preview progress ring
  useEffect(() => {
    setPreviewSec(0);
    if (items.length === 0) return;
    const iv = window.setInterval(() => {
      setPreviewSec((prev) => (prev >= 30 ? 0 : prev + 1));
    }, 1000);
    return () => window.clearInterval(iv);
  }, [activeIndex, items.length]);

  const scrollToIndex = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(items.length - 1, nextIdx));
    setActiveIndex(clamped);
    const container = containerRef.current;
    if (container) {
      container.scrollTo({
        top: clamped * container.clientHeight,
        behavior: 'smooth',
      });
    }
  };

  const handleScroll = () => {
    const container = containerRef.current;
    if (!container || container.clientHeight === 0) return;
    const idx = Math.round(container.scrollTop / container.clientHeight);
    if (idx !== activeIndex && idx >= 0 && idx < items.length) {
      setActiveIndex(idx);
    }
  };

  const triggerLikeWithBurst = (track: Track) => {
    nativeHaptic('medium');
    if (!likedIds.has(track.id)) {
      onToggleLike(track);
    }
    setHeartBurstId(track.id);
    window.setTimeout(() => setHeartBurstId(null), 600);
  };

  if (loading) {
    return (
      <div className="h-[calc(100dvh-180px)] min-h-[460px] flex flex-col items-center justify-center gap-3 text-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#fa243c]" />
        <p className="font-display font-bold text-base">Loading Vibe Reels...</p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Fetching trending 30-second vertical music previews
        </p>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="h-[calc(100dvh-200px)] min-h-[420px] flex flex-col items-center justify-center gap-3 text-center px-6">
        <Flame className="w-10 h-10 text-[#fa243c]" />
        <p className="font-display font-bold text-lg">Vibe Reels needs an internet connection</p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-sm">
          Go online to swipe through 30-second vertical previews of trending songs.
        </p>
      </div>
    );
  }

  const allReelTracks = items.map((i) => i.track);

  return (
    <div className="relative w-full max-w-[440px] mx-auto h-[calc(100dvh-175px)] sm:h-[calc(100dvh-165px)] min-h-[480px] rounded-3xl overflow-hidden bg-black shadow-2xl border border-zinc-200/20 dark:border-white/10">
      {/* Vertical Snap-Scrolling Reel Deck */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="w-full h-full overflow-y-scroll snap-y snap-mandatory scroll-smooth no-scrollbar"
      >
        {items.map((item, idx) => {
          const { track, verticalShortId } = item;
          const isActive = idx === activeIndex;
          const isLiked = likedIds.has(track.id);
          const previewVideoId = verticalShortId || track.youtubeVideoId;
          // Jump to chorus (~42s) for full tracks, or start from 0s for Shorts
          const startSec = verticalShortId ? 0 : Math.min(42, Math.floor((track.duration || 180) * 0.25));

          return (
            <div
              key={track.id}
              onTouchStart={(e) => {
                const t = e.touches[0];
                if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
              }}
              onTouchEnd={(e) => {
                const start = touchStartRef.current;
                touchStartRef.current = null;
                const t = e.changedTouches[0];
                if (start && t) {
                  const dx = t.clientX - start.x;
                  const dy = t.clientY - start.y;
                  if (dx > 75 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                    triggerLikeWithBurst(track);
                    return;
                  }
                }
                const now = Date.now();
                if (now - lastTapRef.current < 280) {
                  lastTapRef.current = 0;
                  triggerLikeWithBurst(track);
                } else {
                  lastTapRef.current = now;
                }
              }}
              onDoubleClick={() => triggerLikeWithBurst(track)}
              className="relative w-full h-full snap-start snap-always overflow-hidden bg-zinc-950 select-none"
            >
              {/* Base high-res cover backdrop */}
              <img
                src={track.coverUrl}
                alt={track.title}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover scale-105 opacity-75"
              />

              {/* Active 30-second Vertical Preview Player */}
              {isActive && previewVideoId && (
                <iframe
                  key={`reel-${track.id}-${previewVideoId}-${muted ? 'm' : 'u'}`}
                  src={`https://www.youtube-nocookie.com/embed/${previewVideoId}?autoplay=1&mute=${
                    muted ? 1 : 0
                  }&controls=0&loop=1&playlist=${previewVideoId}&start=${startSec}&playsinline=1&modestbranding=1&rel=0&iv_load_policy=3`}
                  title={`${track.title} 30s preview`}
                  allow="autoplay; encrypted-media; picture-in-picture"
                  className={`absolute inset-0 w-full h-full border-0 pointer-events-none ${
                    verticalShortId ? 'scale-[1.16]' : 'scale-[2.25]'
                  }`}
                />
              )}

              {/* Legibility Gradient Scrim */}
              <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-transparent via-45% to-black/92 pointer-events-none" />

              {/* Top Bar: Vibe Reels Header + 30s Chorus Progress Bar + Mute */}
              <div className="absolute top-3 inset-x-4 z-10 space-y-2">
                <div className="w-full h-1 rounded-full bg-white/25 overflow-hidden">
                  <div
                    className="h-full bg-[#fa243c] transition-[width] duration-700 ease-linear"
                    style={{ width: isActive ? `${(previewSec / 30) * 100}%` : '0%' }}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-display font-bold text-white/95 inline-flex items-center gap-1.5 drop-shadow">
                    <Flame className="w-4 h-4 text-[#fa243c]" />
                    Vibe Reels · 30s Chorus
                  </span>
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    aria-label={muted ? 'Unmute preview' : 'Mute preview'}
                    className="w-9 h-9 rounded-full bg-black/50 backdrop-blur-md border border-white/15 text-white flex items-center justify-center"
                  >
                    {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Heart Burst Animation */}
              {heartBurstId === track.id && (
                <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
                  <Heart className="w-20 h-20 text-[#fa243c] fill-current animate-ping" />
                </div>
              )}

              {/* Floating Right Vertical Action Rail */}
              <div className="absolute right-3 bottom-24 z-10 flex flex-col items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    nativeHaptic('medium');
                    onToggleLike(track);
                  }}
                  aria-label={isLiked ? 'Unlike song' : 'Like song'}
                  className="flex flex-col items-center gap-1"
                >
                  <div
                    className={`w-11 h-11 rounded-full backdrop-blur-md border flex items-center justify-center transition-colors ${
                      isLiked
                        ? 'bg-[#fa243c] border-[#fa243c] text-white'
                        : 'bg-black/45 border-white/20 text-white hover:bg-black/65'
                    }`}
                  >
                    <Heart className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`} />
                  </div>
                  <span className="text-[10px] font-semibold text-white/90">
                    {isLiked ? 'Liked' : 'Like'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    nativeHaptic('light');
                    onAddToQueue(track);
                  }}
                  aria-label="Add to queue"
                  className="flex flex-col items-center gap-1"
                >
                  <div className="w-11 h-11 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md border border-white/20 text-white flex items-center justify-center">
                    <ListPlus className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-semibold text-white/90">Queue</span>
                </button>

                <button
                  type="button"
                  onClick={() => onShareTrack(track)}
                  aria-label="Share track"
                  className="flex flex-col items-center gap-1"
                >
                  <div className="w-11 h-11 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md border border-white/20 text-white flex items-center justify-center">
                    <Share2 className="w-4 h-4" />
                  </div>
                  <span className="text-[10px] font-semibold text-white/90">Share</span>
                </button>

                <div className="hidden sm:flex flex-col gap-1.5 pt-2">
                  <button
                    type="button"
                    onClick={() => scrollToIndex(idx - 1)}
                    disabled={idx === 0}
                    aria-label="Previous reel"
                    className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-30 text-white flex items-center justify-center"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToIndex(idx + 1)}
                    disabled={idx === items.length - 1}
                    aria-label="Next reel"
                    className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-30 text-white flex items-center justify-center"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Bottom Info & Primary Play Full Track CTA */}
              <div className="absolute inset-x-4 bottom-4 z-10 pr-14 space-y-3">
                <div className="flex items-center gap-3">
                  <img
                    src={track.coverUrl}
                    alt={track.title}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-xl object-cover ring-2 ring-white/25 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="font-display font-bold text-base text-white truncate drop-shadow">
                      {track.title}
                    </p>
                    <p className="text-xs text-white/80 truncate flex items-center gap-1">
                      <Music2 className="w-3 h-3 text-[#fa243c] shrink-0" />
                      <span className="truncate">{track.artist}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onPlayFullTrack(track, allReelTracks)}
                    className="h-10 px-4 rounded-xl apu-accent-bg text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-lg active:scale-95 transition-transform"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Play Full Song
                  </button>
                  <span className="text-[11px] text-white/70">
                    Swipe right to like · Up for next
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
