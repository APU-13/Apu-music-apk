import React, { useState } from 'react';
import { Moon, X } from 'lucide-react';

interface SleepTimerModalProps {
  isOpen: boolean;
  onClose: () => void;
  remainingSec: number | null;
  stopAtTrackEnd: boolean;
  fadeOutEnabled: boolean;
  onSetMinutes: (minutes: number) => void;
  onSetEndOfTrack: () => void;
  onCancelTimer: () => void;
  onToggleFadeOut: (val: boolean) => void;
}

const PRESETS = [5, 10, 15, 30, 45, 60];

function formatCountdown(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const SleepTimerModal: React.FC<SleepTimerModalProps> = ({
  isOpen,
  onClose,
  remainingSec,
  stopAtTrackEnd,
  fadeOutEnabled,
  onSetMinutes,
  onSetEndOfTrack,
  onCancelTimer,
  onToggleFadeOut,
}) => {
  const [customMin, setCustomMin] = useState('20');

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#1c1c1e] border border-zinc-200 dark:border-white/10 p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Moon className="w-5 h-5 text-[#fa243c]" />
            <h3 className="text-lg font-display font-semibold">Sleep Timer</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
            aria-label="Close sleep timer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {(remainingSec !== null || stopAtTrackEnd) && (
          <div className="rounded-2xl bg-[#fa243c]/10 border border-[#fa243c]/25 p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs text-[#fa233b] dark:text-[#ff375f] font-medium">Scheduled Termination</p>
              <p className="text-2xl font-mono tabular-nums font-semibold mt-0.5">
                {stopAtTrackEnd ? 'stop after this track' : formatCountdown(remainingSec ?? 0)}
              </p>
            </div>
            <button
              type="button"
              onClick={onCancelTimer}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              Turn Off
            </button>
          </div>
        )}

        <div className="grid grid-cols-3 gap-2.5">
          {PRESETS.map((min) => (
            <button
              key={min}
              type="button"
              onClick={() => {
                onSetMinutes(min);
                onClose();
              }}
              className="min-h-[44px] rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.04] hover:border-[#fa243c]/60 hover:bg-[#fa243c]/10 text-sm font-medium font-mono tabular-nums transition-colors"
            >
              {min} min
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            onSetEndOfTrack();
            onClose();
          }}
          className="w-full min-h-[44px] rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.04] hover:border-[#fa243c]/60 text-sm font-medium transition-colors"
        >
          stop after this track
        </button>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const parsed = Math.max(1, Math.min(240, Number(customMin) || 15));
            onSetMinutes(parsed);
            onClose();
          }}
          className="flex items-center gap-2.5"
        >
          <input
            type="number"
            min={1}
            max={240}
            value={customMin}
            onChange={(e) => setCustomMin(e.target.value)}
            className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.04] text-sm font-mono tabular-nums focus:outline-none focus:border-[#fa243c]"
            placeholder="Custom minutes"
          />
          <button
            type="submit"
            className="min-h-[44px] px-5 rounded-xl bg-[#fa243c] text-white font-semibold text-sm hover:bg-[#e11d38] transition-colors whitespace-nowrap shrink-0"
          >
            Start
          </button>
        </form>

        <label className="flex items-center justify-between pt-2 border-t border-zinc-200 dark:border-white/10 cursor-pointer">
          <div>
            <p className="text-sm font-medium">Smooth 10-second fade-out</p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Gently lowers volume before pausing</p>
          </div>
          <input
            type="checkbox"
            checked={fadeOutEnabled}
            onChange={(e) => onToggleFadeOut(e.target.checked)}
            className="w-5 h-5 accent-[#fa243c] rounded cursor-pointer"
          />
        </label>
      </div>
    </div>
  );
};
