import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Download,
  Film,
  Gauge,
  Heart,
  History,
  ListMusic,
  Loader2,
  MessageSquareQuote,
  Mic,
  Moon,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { LyricStyle, ScrobbleEntry, Track } from '../types/music';
import { SpectrumVisualizer } from './SpectrumVisualizer';

export type NowPlayingPanelMode = 'player' | 'lyrics' | 'queue';

interface NowPlayingViewProps {
  isOpen: boolean;
  initialPanel?: NowPlayingPanelMode;
  onClose: () => void;
  track: Track;
  queueTracks: Track[];
  scrobbleHistory: ScrobbleEntry[];
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  isLiked: boolean;
  isDownloaded: boolean;
  isDownloading: boolean;
  shuffle: boolean;
  repeatMode: 'off' | 'all' | 'one';
  lyricStyle: LyricStyle;
  playbackSpeed: number;
  showVideoCanvas: boolean;
  isLoadingLyrics: boolean;
  sleepRemainingSec: number | null;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (sec: number) => void;
  onChangeVolume: (v: number) => void;
  onToggleMute: () => void;
  onToggleLike: () => void;
  onToggleDownload: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onChangeLyricStyle: (style: LyricStyle) => void;
  onCycleSpeed: () => void;
  onToggleVideoCanvas: () => void;
  onFetchLiveLyrics: () => void;
  onPlayFromQueue: (trackId: string) => void;
  onRemoveFromQueue: (trackId: string) => void;
  onMoveQueueItem: (fromIdx: number, toIdx: number) => void;
  onOpenSleepTimer: () => void;
  onOpenEq: () => void;
  onOpenShare: () => void;
  onOpenVoice: () => void;
}

function fmtTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const NowPlayingView: React.FC<NowPlayingViewProps> = ({
  isOpen,
  initialPanel = 'player',
  onClose,
  track,
  queueTracks,
  scrobbleHistory,
  isPlaying,
  currentTime,
  duration,
  volume,
  muted,
  isLiked,
  isDownloaded,
  isDownloading,
  shuffle,
  repeatMode,
  lyricStyle,
  playbackSpeed,
  showVideoCanvas,
  isLoadingLyrics,
  sleepRemainingSec,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onChangeVolume,
  onToggleMute,
  onToggleLike,
  onToggleDownload,
  onToggleShuffle,
  onCycleRepeat,
  onChangeLyricStyle,
  onCycleSpeed,
  onToggleVideoCanvas,
  onFetchLiveLyrics,
  onPlayFromQueue,
  onRemoveFromQueue,
  onMoveQueueItem,
  onOpenSleepTimer,
  onOpenEq,
  onOpenShare,
  onOpenVoice,
}) => {
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const [mobilePanel, setMobilePanel] = useState<NowPlayingPanelMode>(initialPanel);
  const [desktopSidePanel, setDesktopSidePanel] = useState<'lyrics' | 'queue'>(
    initialPanel === 'queue' ? 'queue' : 'lyrics'
  );
  const [queueSubTab, setQueueSubTab] = useState<'upnext' | 'history'>('upnext');

  useEffect(() => {
    if (isOpen) {
      setMobilePanel(initialPanel);
      if (initialPanel === 'queue') setDesktopSidePanel('queue');
      else if (initialPanel === 'lyrics') setDesktopSidePanel('lyrics');
    }
  }, [isOpen, initialPanel]);

  const activeLyricIdx = React.useMemo(() => {
    let idx = 0;
    for (let i = 0; i < track.lyrics.length; i++) {
      if (currentTime >= track.lyrics[i].time - 0.15) {
        idx = i;
      }
    }
    return idx;
  }, [track.lyrics, currentTime]);

  useEffect(() => {
    if (isOpen && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIdx, isOpen, lyricStyle, mobilePanel, desktopSidePanel]);

  if (!isOpen) return null;

  const remainingSec = Math.max(0, (duration || 0) - currentTime);
  const currentQueueIdx = queueTracks.findIndex((t) => t.id === track.id);
  const upNextTracks =
    currentQueueIdx >= 0
      ? [...queueTracks.slice(currentQueueIdx + 1), ...queueTracks.slice(0, currentQueueIdx)]
      : queueTracks;

  const renderLyricsContent = () => (
    <div className="flex flex-col h-full">
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 sm:px-6 py-3.5 border-b border-white/10 shrink-0">
        <div>
          <p className="text-xs text-white/60">
            {track.lyricsSource ? `${track.lyricsSource} · ` : ''}
            Tap any line to seek
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isLoadingLyrics}
            onClick={onFetchLiveLyrics}
            className="min-h-[34px] px-3 rounded-lg border border-white/15 bg-white/[0.08] hover:bg-white/15 text-xs font-medium text-white flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
          >
            {isLoadingLyrics ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            {isLoadingLyrics ? 'Searching...' : 'LRCLIB'}
          </button>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-black/30 border border-white/10">
            {(
              [
                { id: 'flow', label: 'Flow' },
                { id: 'halo', label: 'Halo' },
                { id: 'letter', label: 'Word Sync' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onChangeLyricStyle(s.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  lyricStyle === s.id
                    ? 'bg-white text-black'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 sm:px-8 py-10 space-y-7">
        {isLoadingLyrics && track.lyrics.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-white/80 space-y-3">
            <Loader2 className="w-7 h-7 animate-spin text-[#ff375f]" />
            <p className="text-sm font-medium">Searching LRCLIB for live synced lyrics...</p>
          </div>
        ) : track.lyrics.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-white/65 space-y-3">
            <p className="text-base font-display font-semibold text-white">No Synced Lyrics Loaded</p>
            <p className="text-xs max-w-xs leading-relaxed">
              Fetch live timestamped lyrics from LRCLIB for this song, or enjoy it as an instrumental track.
            </p>
            <button
              type="button"
              disabled={isLoadingLyrics}
              onClick={onFetchLiveLyrics}
              className="min-h-[42px] px-5 rounded-xl bg-[#fa243c] text-white font-semibold text-xs flex items-center gap-2 hover:bg-[#e11d38] transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Fetch LRCLIB Lyrics
            </button>
          </div>
        ) : (
          track.lyrics.map((line, i) => {
            const isActive = i === activeLyricIdx;
            const isPast = i < activeLyricIdx;
            const nextTime = track.lyrics[i + 1]?.time ?? duration;
            const lineProgress = isActive
              ? Math.max(0, Math.min(1, (currentTime - line.time) / Math.max(0.5, nextTime - line.time)))
              : isPast
              ? 1
              : 0;

            if (lyricStyle === 'halo') {
              return (
                <button
                  key={`${line.time}-${i}`}
                  ref={isActive ? activeLineRef : null}
                  type="button"
                  onClick={() => onSeek(line.time)}
                  className={`block w-full text-center transition-all duration-300 py-2 rounded-2xl ${
                    isActive
                      ? 'text-2xl sm:text-3xl font-display font-bold text-white scale-[1.03]'
                      : 'text-lg sm:text-xl font-display font-semibold text-white/35 hover:text-white/75'
                  }`}
                  style={
                    isActive
                      ? {
                          textShadow: '0 0 28px rgba(255, 255, 255, 0.55)',
                        }
                      : undefined
                  }
                >
                  {line.text}
                </button>
              );
            }

            if (lyricStyle === 'letter') {
              const words = line.text.split(' ');
              return (
                <button
                  key={`${line.time}-${i}`}
                  ref={isActive ? activeLineRef : null}
                  type="button"
                  onClick={() => onSeek(line.time)}
                  className={`block w-full text-left transition-all duration-300 leading-snug ${
                    isActive
                      ? 'text-2xl sm:text-3xl font-display font-bold'
                      : 'text-lg sm:text-xl font-display font-semibold opacity-35 hover:opacity-75'
                  }`}
                >
                  {words.map((word, wIdx) => {
                    const wordThreshold = wIdx / Math.max(1, words.length);
                    const lit = isPast || (isActive && lineProgress >= wordThreshold);
                    return (
                      <span
                        key={`${wIdx}-${word}`}
                        className="inline-block mr-2 transition-all duration-200"
                        style={{
                          color: lit ? '#ffffff' : 'rgba(255,255,255,0.34)',
                          transform: isActive && lit ? 'translateY(-1px)' : 'translateY(0)',
                        }}
                      >
                        {word}
                      </span>
                    );
                  })}
                </button>
              );
            }

            // Default: Apple Music Flow style
            return (
              <button
                key={`${line.time}-${i}`}
                ref={isActive ? activeLineRef : null}
                type="button"
                onClick={() => onSeek(line.time)}
                className={`block w-full text-left transition-all duration-300 leading-snug ${
                  isActive
                    ? 'text-2xl sm:text-3xl font-display font-bold text-white scale-[1.01] origin-left'
                    : isPast
                    ? 'text-lg sm:text-xl font-display font-semibold text-white/40 hover:text-white/80'
                    : 'text-lg sm:text-xl font-display font-semibold text-white/30 blur-[0.45px] hover:blur-0 hover:text-white/80'
                }`}
              >
                {line.text}
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  const renderQueueContent = () => (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-3.5 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-black/30 border border-white/10">
          <button
            type="button"
            onClick={() => setQueueSubTab('upnext')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              queueSubTab === 'upnext' ? 'bg-white text-black' : 'text-white/70 hover:text-white'
            }`}
          >
            <ListMusic className="w-3.5 h-3.5" />
            Playing Next ({upNextTracks.length})
          </button>
          <button
            type="button"
            onClick={() => setQueueSubTab('history')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              queueSubTab === 'history' ? 'bg-white text-black' : 'text-white/70 hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            History ({scrobbleHistory.length})
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleShuffle}
            className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl transition-colors ${
              shuffle ? 'bg-[#fa243c] text-white' : 'bg-white/10 text-white/75 hover:text-white'
            }`}
            aria-label="Toggle shuffle"
          >
            <Shuffle className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onCycleRepeat}
            className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl transition-colors relative ${
              repeatMode !== 'off'
                ? 'bg-[#fa243c] text-white'
                : 'bg-white/10 text-white/75 hover:text-white'
            }`}
            aria-label="Cycle repeat"
          >
            <Repeat className="w-4 h-4" />
            {repeatMode === 'one' && (
              <span className="text-[9px] font-mono font-bold absolute -bottom-0.5">1</span>
            )}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-1.5">
        {queueSubTab === 'upnext' ? (
          upNextTracks.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-white/60 space-y-2 py-12">
              <p className="text-sm font-semibold text-white">Queue is empty</p>
              <p className="text-xs max-w-xs">
                Play any playlist, search result, or YouTube stream to populate Up Next.
              </p>
            </div>
          ) : (
            upNextTracks.map((item) => {
              const realIdx = queueTracks.findIndex((q) => q.id === item.id);
              return (
                <div
                  key={item.id}
                  className="group flex items-center gap-3 p-2.5 rounded-2xl hover:bg-white/10 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onPlayFromQueue(item.id)}
                    className="flex items-center gap-3 flex-1 min-w-0 text-left"
                  >
                    <img
                      src={item.coverUrl}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-xl object-cover shrink-0 shadow"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{item.title}</p>
                      <p className="text-xs text-white/60 truncate">
                        {item.artist} · {fmtTime(item.duration)}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    {realIdx > 0 && (
                      <button
                        type="button"
                        onClick={() => onMoveQueueItem(realIdx, realIdx - 1)}
                        className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-white/55 hover:text-white hover:bg-white/10"
                        aria-label={`Move ${item.title} up`}
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {realIdx >= 0 && realIdx < queueTracks.length - 1 && (
                      <button
                        type="button"
                        onClick={() => onMoveQueueItem(realIdx, realIdx + 1)}
                        className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-white/55 hover:text-white hover:bg-white/10"
                        aria-label={`Move ${item.title} down`}
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemoveFromQueue(item.id)}
                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-white/55 hover:text-[#ff375f] hover:bg-white/10"
                      aria-label={`Remove ${item.title} from queue`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )
        ) : scrobbleHistory.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-white/60 space-y-2 py-12">
            <p className="text-sm font-semibold text-white">No listening history yet</p>
            <p className="text-xs max-w-xs">
              Tracks played for 25+ seconds appear here for quick replay.
            </p>
          </div>
        ) : (
          scrobbleHistory.slice(0, 30).map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => onPlayFromQueue(entry.trackId)}
              className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-white/10 transition-colors text-left"
            >
              <img
                src={entry.coverUrl}
                alt={entry.title}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-xl object-cover shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-white truncate">{entry.title}</p>
                <p className="text-xs text-white/60 truncate">
                  {entry.artist} · {entry.source}
                </p>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-white/50 shrink-0">
                {new Date(entry.playedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0a0a0c] text-white overflow-hidden">
      {/* Apple Music / BitChord Animated Artwork Mesh Backdrop */}
      <div
        className="absolute inset-0 bg-cover bg-center blur-3xl opacity-55 apu-fluid-mesh pointer-events-none"
        style={{ backgroundImage: `url(${track.coverUrl})` }}
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 28% 20%, rgba(250, 36, 60, 0.24), transparent 58%), linear-gradient(180deg, rgba(10,10,14,0.48) 0%, rgba(8,8,12,0.88) 100%)',
        }}
        aria-hidden="true"
      />

      {/* Top Apple Music Sheet Handle & Header */}
      <header className="relative z-10 flex flex-col items-center px-5 sm:px-8 pt-2.5 pb-3 border-b border-white/10 shrink-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="Collapse player"
          className="w-11 h-1.5 rounded-full bg-white/30 hover:bg-white/50 transition-colors mb-2"
        />
        <div className="w-full flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-2.5 rounded-xl flex items-center gap-1.5 text-sm text-white/80 hover:text-white hover:bg-white/10 transition-colors"
          >
            <ChevronDown className="w-5 h-5" />
            <span className="hidden sm:inline">Library</span>
          </button>

          <div className="text-center min-w-0 px-2">
            <p className="text-xs text-white/65 truncate">{track.album}</p>
            <p className="text-[11px] font-mono text-white/80 tabular-nums mt-0.5">
              {track.formatLabel}
            </p>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenVoice}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Voice control"
            >
              <Mic className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={onOpenShare}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Share track"
            >
              <Share2 className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Compact Sticky Mini Track Header on Mobile when viewing Lyrics or Queue */}
      {mobilePanel !== 'player' && (
        <div className="lg:hidden relative z-10 px-5 py-3 flex items-center justify-between gap-3 border-b border-white/10 bg-black/25 backdrop-blur-xl shrink-0">
          <button
            type="button"
            onClick={() => setMobilePanel('player')}
            className="flex items-center gap-3 min-w-0 text-left flex-1"
          >
            <img
              src={track.coverUrl}
              alt={track.title}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-xl object-cover shrink-0 shadow"
            />
            <div className="min-w-0">
              <p className="text-sm font-display font-bold truncate">{track.title}</p>
              <p className="text-xs text-white/65 truncate">{track.artist}</p>
            </div>
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            className="min-h-[42px] min-w-[42px] rounded-full bg-white text-black flex items-center justify-center shrink-0"
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>
        </div>
      )}

      {/* Main Split Stage */}
      <div className="relative z-10 flex-1 overflow-y-auto">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-5 lg:py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center min-h-full">
          {/* Left Column: Apple Music / BitChord Core Player */}
          <div
            className={`lg:col-span-5 flex-col items-center lg:items-stretch space-y-5 ${
              mobilePanel === 'player' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {/* Tactile Scaling Album Art / YouTube Motion Canvas */}
            <div className="w-full max-w-[340px] lg:max-w-[380px] mx-auto">
              <div
                id="apu-yt-stage-anchor"
                className={`relative w-full rounded-2xl overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.58)] border border-white/15 bg-black/50 transition-transform duration-500 ease-out ${
                  showVideoCanvas && track.source === 'youtube'
                    ? 'aspect-video scale-100'
                    : isPlaying
                    ? 'aspect-square scale-100'
                    : 'aspect-square scale-[0.90]'
                }`}
              >
                {!(showVideoCanvas && track.source === 'youtube') && (
                  <img
                    src={track.coverUrl}
                    alt={track.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                )}
                {track.source === 'youtube' && !showVideoCanvas && (
                  <button
                    type="button"
                    onClick={onToggleVideoCanvas}
                    className="absolute top-3 right-3 z-20 min-h-[34px] px-3 rounded-xl bg-black/65 backdrop-blur-md border border-white/15 text-xs font-medium text-white flex items-center gap-1.5 hover:bg-black/80 transition-colors whitespace-nowrap"
                  >
                    <Film className="w-3.5 h-3.5 text-[#ff375f]" />
                    Motion Video
                  </button>
                )}
              </div>
            </div>

            <div className="w-full max-w-[380px] mx-auto space-y-4">
              {/* Track Title, Explicit Mark, Artist & Favorite */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-xl sm:text-2xl font-display font-bold tracking-tight truncate">
                    {track.title}
                  </h2>
                  <p className="text-sm text-white/75 truncate mt-0.5">
                    {track.artist}
                    {track.explicit ? ' · E' : ''}
                    {track.source !== 'youtube' ? ` · ${track.bpm} BPM` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onToggleLike}
                  className={`min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full transition-colors shrink-0 ${
                    isLiked
                      ? 'text-[#ff375f] bg-white/15'
                      : 'text-white/70 bg-white/10 hover:text-white hover:bg-white/15'
                  }`}
                  aria-label={isLiked ? 'Remove from favorites' : 'Save to favorites'}
                >
                  <Heart className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`} />
                </button>
              </div>

              <SpectrumVisualizer isPlaying={isPlaying} accentHex="#ffffff" barCount={34} height={28} />

              {/* Apple Music Progress Scrubber with Remaining Time */}
              <div className="space-y-1.5">
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, duration)}
                  step={0.1}
                  value={Math.min(currentTime, duration || 1)}
                  onChange={(e) => onSeek(Number(e.target.value))}
                  aria-label="Seek track position"
                  className="apu-player-range w-full"
                />
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-white/65">
                  <span>{fmtTime(currentTime)}</span>
                  <span className="text-white/50 truncate max-w-[160px] text-center">
                    {track.formatLabel}
                  </span>
                  <span>-{fmtTime(remainingSec)}</span>
                </div>
              </div>

              {/* Apple Music / BitChord Primary Transport */}
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={onToggleShuffle}
                  className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-colors ${
                    shuffle ? 'text-[#ff375f] bg-white/12' : 'text-white/60 hover:text-white'
                  }`}
                  aria-label="Toggle shuffle"
                >
                  <Shuffle className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={onPrev}
                  className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-full text-white hover:bg-white/10 transition-transform active:scale-90"
                  aria-label="Previous track"
                >
                  <SkipBack className="w-7 h-7 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={onTogglePlay}
                  className="w-16 h-16 rounded-full bg-white text-black flex items-center justify-center shadow-2xl transition-transform active:scale-92"
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                >
                  {isPlaying ? (
                    <Pause className="w-7 h-7 fill-current" />
                  ) : (
                    <Play className="w-7 h-7 fill-current ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={onNext}
                  className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-full text-white hover:bg-white/10 transition-transform active:scale-90"
                  aria-label="Next track"
                >
                  <SkipForward className="w-7 h-7 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={onCycleRepeat}
                  className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-colors relative ${
                    repeatMode !== 'off' ? 'text-[#ff375f] bg-white/12' : 'text-white/60 hover:text-white'
                  }`}
                  aria-label="Cycle repeat mode"
                >
                  <Repeat className="w-5 h-5" />
                  {repeatMode === 'one' && (
                    <span className="text-[10px] font-mono font-bold absolute -bottom-0.5">1</span>
                  )}
                </button>
              </div>

              {/* Built-In Apple Music Volume Slider */}
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onToggleMute}
                  className="text-white/65 hover:text-white transition-colors"
                  aria-label={muted ? 'Unmute' : 'Mute'}
                >
                  {muted || volume === 0 ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume1 className="w-4 h-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={muted ? 0 : volume}
                  onChange={(e) => onChangeVolume(Number(e.target.value))}
                  aria-label="Playback volume"
                  className="apu-player-range flex-1"
                />
                <Volume2 className="w-4 h-4 text-white/65 shrink-0" />
              </div>

              {/* Audiophile Quick Tools Row */}
              <div className="grid grid-cols-4 gap-2 pt-2 border-t border-white/10">
                {track.source === 'youtube' ? (
                  <button
                    type="button"
                    onClick={onToggleVideoCanvas}
                    className={`min-h-[40px] px-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                      showVideoCanvas
                        ? 'bg-[#fa243c] text-white'
                        : 'bg-white/[0.08] text-white/85 hover:bg-white/15'
                    }`}
                  >
                    <Film className="w-3.5 h-3.5 shrink-0" />
                    {showVideoCanvas ? 'Video' : 'Canvas'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onToggleDownload}
                    disabled={isDownloading}
                    className={`min-h-[40px] px-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                      isDownloaded
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-white/[0.08] text-white/85 hover:bg-white/15'
                    }`}
                  >
                    {isDownloaded ? <Check className="w-3.5 h-3.5 shrink-0" /> : <Download className="w-3.5 h-3.5 shrink-0" />}
                    {isDownloading ? 'Saving' : isDownloaded ? 'Offline' : 'Save'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={onCycleSpeed}
                  className={`min-h-[40px] px-2 rounded-xl text-xs font-mono tabular-nums font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                    Math.abs(playbackSpeed - 1) > 0.01
                      ? 'bg-[#fa243c] text-white'
                      : 'bg-white/[0.08] text-white/85 hover:bg-white/15'
                  }`}
                >
                  <Gauge className="w-3.5 h-3.5 shrink-0" />
                  {playbackSpeed.toFixed(2).replace(/\.00$/, '.0')}×
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenEq();
                  }}
                  className="min-h-[40px] px-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 bg-white/[0.08] text-white/85 hover:bg-white/15 transition-colors whitespace-nowrap"
                >
                  <Sliders className="w-3.5 h-3.5 shrink-0" />
                  EQ
                </button>

                <button
                  type="button"
                  onClick={onOpenSleepTimer}
                  className={`min-h-[40px] px-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                    sleepRemainingSec !== null
                      ? 'bg-[#fa243c] text-white font-mono tabular-nums'
                      : 'bg-white/[0.08] text-white/85 hover:bg-white/15'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5 shrink-0" />
                  {sleepRemainingSec !== null ? `${Math.ceil(sleepRemainingSec / 60)}m` : 'Sleep'}
                </button>
              </div>
            </div>
          </div>

          {/* Right Column (Desktop) / Full View (Mobile): BitChord Lyrics + Up Next Queue */}
          <div
            className={`lg:col-span-7 flex-col h-[520px] lg:h-[620px] rounded-3xl border border-white/12 bg-black/25 backdrop-blur-2xl overflow-hidden ${
              mobilePanel !== 'player' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {/* Desktop Mode Switcher: Lyrics vs Up Next */}
            <div className="hidden lg:flex items-center justify-between px-6 pt-4 pb-2 shrink-0">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-black/35 border border-white/10">
                <button
                  type="button"
                  onClick={() => setDesktopSidePanel('lyrics')}
                  className={`px-4 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    desktopSidePanel === 'lyrics'
                      ? 'bg-white text-black'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  <MessageSquareQuote className="w-3.5 h-3.5" />
                  Synced Lyrics
                </button>
                <button
                  type="button"
                  onClick={() => setDesktopSidePanel('queue')}
                  className={`px-4 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    desktopSidePanel === 'queue'
                      ? 'bg-white text-black'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  <ListMusic className="w-3.5 h-3.5" />
                  Up Next ({upNextTracks.length})
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0">
              {/* Mobile respects mobilePanel; Desktop respects desktopSidePanel */}
              <div className="lg:hidden h-full">
                {mobilePanel === 'lyrics' ? renderLyricsContent() : renderQueueContent()}
              </div>
              <div className="hidden lg:block h-full">
                {desktopSidePanel === 'lyrics' ? renderLyricsContent() : renderQueueContent()}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Apple Music / BitChord Mobile Mode Switcher (Lyrics · Player · Up Next) */}
      <footer className="lg:hidden relative z-10 px-6 py-3 border-t border-white/10 bg-black/30 backdrop-blur-xl flex items-center justify-around shrink-0">
        <button
          type="button"
          onClick={() => setMobilePanel((p) => (p === 'lyrics' ? 'player' : 'lyrics'))}
          className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
            mobilePanel === 'lyrics'
              ? 'bg-white text-black'
              : 'text-white/75 hover:text-white hover:bg-white/10'
          }`}
        >
          <MessageSquareQuote className="w-4 h-4" />
          Lyrics
        </button>

        <button
          type="button"
          onClick={() => setMobilePanel('player')}
          className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
            mobilePanel === 'player'
              ? 'bg-white/18 text-white'
              : 'text-white/70 hover:text-white'
          }`}
        >
          Now Playing
        </button>

        <button
          type="button"
          onClick={() => setMobilePanel((p) => (p === 'queue' ? 'player' : 'queue'))}
          className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
            mobilePanel === 'queue'
              ? 'bg-white text-black'
              : 'text-white/75 hover:text-white hover:bg-white/10'
          }`}
        >
          <ListMusic className="w-4 h-4" />
          Up Next
        </button>
      </footer>
    </div>
  );
};
