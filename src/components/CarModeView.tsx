import React from 'react';
import {
  Bluetooth,
  Car,
  Heart,
  Mic,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
  X,
} from 'lucide-react';
import type { Track } from '../types/music';
import type { AlbumPalette } from '../utils/albumTheme';
import { nativeHaptic } from '../utils/nativeBridge';
import type { AutoMixLiveStatus } from './NowPlayingView';

interface CarModeViewProps {
  isOpen: boolean;
  track: Track;
  albumPalette?: AlbumPalette;
  isPlaying: boolean;
  isLiked: boolean;
  bluetoothAutoPlay: boolean;
  autoMixStatus?: AutoMixLiveStatus;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onToggleLike: () => void;
  onOpenVoice: () => void;
  onClose: () => void;
}

/**
 * High-contrast, large-target Car Mode interface designed for safe glanceable driving control.
 */
export const CarModeView: React.FC<CarModeViewProps> = ({
  isOpen,
  track,
  albumPalette,
  isPlaying,
  isLiked,
  bluetoothAutoPlay,
  autoMixStatus,
  onTogglePlay,
  onNext,
  onPrev,
  onToggleLike,
  onOpenVoice,
  onClose,
}) => {
  if (!isOpen) return null;

  const primaryRgb = albumPalette?.accentRgb || '250, 45, 72';

  return (
    <div
      className="fixed inset-0 z-[80] bg-black text-white flex flex-col justify-between p-5 sm:p-8 select-none overflow-hidden"
      style={{
        backgroundImage: `radial-gradient(circle at 50% 15%, rgba(${primaryRgb}, 0.28), transparent 62%)`,
      }}
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center">
            <Car className="w-5 h-5 text-white" />
          </div>
          <div>
            <p className="font-display font-bold text-base leading-tight">Car Mode</p>
            <p className="text-xs text-white/65 inline-flex items-center gap-1">
              <Bluetooth className="w-3 h-3 text-sky-400" />
              {bluetoothAutoPlay ? 'Bluetooth Auto-Play On' : 'APU Music Drive'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            nativeHaptic('light');
            onClose();
          }}
          className="min-h-[48px] px-4 rounded-2xl bg-white/12 hover:bg-white/20 border border-white/15 font-display font-bold text-sm inline-flex items-center gap-2 active:scale-95 transition-transform"
        >
          <X className="w-5 h-5" />
          Exit
        </button>
      </div>

      {/* Center Track Card */}
      <div className="flex flex-col items-center text-center gap-4 my-auto py-4 max-w-xl mx-auto w-full">
        <img
          src={track.coverUrl}
          alt={track.title}
          referrerPolicy="no-referrer"
          className="w-36 h-36 sm:w-44 sm:h-44 rounded-3xl object-cover shadow-2xl border border-white/15"
        />

        {autoMixStatus?.active && (
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full apu-accent-soft border apu-accent-ring text-xs font-bold">
            <Sparkles className="w-3.5 h-3.5 apu-accent-text" />
            <span>
              {autoMixStatus.phase === 'out' && autoMixStatus.nextTitle
                ? `AutoMix → ${autoMixStatus.nextTitle}`
                : 'AutoMix Blending'}
            </span>
          </div>
        )}

        <div className="w-full px-2">
          <h1 className="text-2xl sm:text-4xl font-display font-extrabold tracking-tight leading-tight line-clamp-2">
            {track.title}
          </h1>
          <p className="text-base sm:text-xl text-white/70 font-medium truncate mt-1.5">
            {track.artist}
          </p>
        </div>
      </div>

      {/* Giant Driver-Safe Controls */}
      <div className="space-y-4 max-w-xl mx-auto w-full pb-2">
        <div className="grid grid-cols-3 gap-3 sm:gap-4 items-center">
          <button
            type="button"
            onClick={() => {
              nativeHaptic('medium');
              onPrev();
            }}
            className="h-24 sm:h-28 rounded-3xl bg-white/10 hover:bg-white/15 border border-white/15 flex items-center justify-center active:scale-95 transition-transform"
            aria-label="Previous track"
          >
            <SkipBack className="w-10 h-10 fill-current" />
          </button>

          <button
            type="button"
            onClick={() => {
              nativeHaptic('medium');
              onTogglePlay();
            }}
            className="h-28 sm:h-32 rounded-[2rem] bg-white text-black flex items-center justify-center shadow-2xl active:scale-95 transition-transform"
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? (
              <Pause className="w-12 h-12 fill-current" />
            ) : (
              <Play className="w-12 h-12 fill-current ml-1.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              nativeHaptic('medium');
              onNext();
            }}
            className="h-24 sm:h-28 rounded-3xl bg-white/10 hover:bg-white/15 border border-white/15 flex items-center justify-center active:scale-95 transition-transform"
            aria-label="Next track"
          >
            <SkipForward className="w-10 h-10 fill-current" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              nativeHaptic('medium');
              onToggleLike();
            }}
            className={`h-16 rounded-2xl border font-display font-bold text-base inline-flex items-center justify-center gap-2.5 active:scale-95 transition-transform ${
              isLiked
                ? 'bg-[#fa2d48]/25 border-[#fa2d48]/50 text-[#ff5d73]'
                : 'bg-white/10 border-white/15 text-white'
            }`}
          >
            <Heart className={`w-6 h-6 ${isLiked ? 'fill-current' : ''}`} />
            {isLiked ? 'Liked' : 'Like Song'}
          </button>

          <button
            type="button"
            onClick={() => {
              nativeHaptic('light');
              onOpenVoice();
            }}
            className="h-16 rounded-2xl bg-white/10 border border-white/15 font-display font-bold text-base inline-flex items-center justify-center gap-2.5 active:scale-95 transition-transform"
          >
            <Mic className="w-6 h-6" />
            Voice Command
          </button>
        </div>
      </div>
    </div>
  );
};
