import React from 'react';
import {
  CloudLightning,
  CloudRain,
  Coffee,
  Disc3,
  Flame,
  Power,
  RotateCcw,
  Volume2,
  Waves,
  X,
} from 'lucide-react';
import {
  AMBIENT_CHANNELS,
  AMBIENT_PRESETS,
  hasActiveAmbientChannels,
  type AmbientChannelId,
  type AmbientMixState,
} from '../utils/ambientSoundEngine';
import { nativeHaptic } from '../utils/nativeBridge';

interface AmbientMixerModalProps {
  isOpen: boolean;
  state: AmbientMixState;
  onChange: (next: AmbientMixState) => void;
  onClose: () => void;
}

const CHANNEL_ICON: Record<AmbientChannelId, React.ComponentType<{ className?: string }>> = {
  rain: CloudRain,
  thunder: CloudLightning,
  fireplace: Flame,
  vinyl: Disc3,
  cafe: Coffee,
  brown: Waves,
};

export const AmbientMixerModal: React.FC<AmbientMixerModalProps> = ({
  isOpen,
  state,
  onChange,
  onClose,
}) => {
  if (!isOpen) return null;

  const active = hasActiveAmbientChannels(state);
  const activeCount = AMBIENT_CHANNELS.filter((c) => state.channels[c.id] > 0.005).length;

  const applyPreset = (presetId: string) => {
    const preset = AMBIENT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    nativeHaptic('medium');
    onChange({
      ...state,
      enabled: true,
      activePresetId: preset.id,
      channels: { ...preset.channels },
    });
  };

  const handleChannelChange = (id: AmbientChannelId, value: number) => {
    const clamped = Math.max(0, Math.min(1, value));
    const nextChannels = { ...state.channels, [id]: clamped };
    const anyNonZero = Object.values(nextChannels).some((v) => v > 0.005);
    onChange({
      ...state,
      enabled: anyNonZero ? true : state.enabled,
      activePresetId: null,
      channels: nextChannels,
    });
  };

  const handleTogglePower = () => {
    nativeHaptic('medium');
    if (active) {
      onChange({ ...state, enabled: false });
      return;
    }
    const anySlider = Object.values(state.channels).some((v) => v > 0.005);
    if (anySlider) {
      onChange({ ...state, enabled: true });
    } else {
      // Turn on default Rainy Study preset if all sliders are currently at 0
      applyPreset('rainy-study');
    }
  };

  const handleReset = () => {
    nativeHaptic('light');
    onChange({
      enabled: false,
      masterVolume: 0.72,
      activePresetId: null,
      channels: { rain: 0, thunder: 0, fireplace: 0, vinyl: 0, cafe: 0, brown: 0 },
    });
  };

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Ambient Soundscape Mixer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[88dvh] rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#161618] border border-zinc-200/80 dark:border-white/12 text-zinc-900 dark:text-white shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-zinc-300 dark:bg-white/20" />
        </div>

        {/* Header */}
        <div className="px-5 pt-3 sm:pt-5 pb-4 border-b border-zinc-200/70 dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-lg font-display font-bold tracking-tight">
              Ambient Soundscape Mixer
            </h2>
            <p className="text-xs text-zinc-500 dark:text-[#8e8e93] mt-0.5">
              {active
                ? `${activeCount} active ${activeCount === 1 ? 'layer' : 'layers'} · Plays under music or solo`
                : 'Layer rain, fire, vinyl, or noise underneath any song'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleTogglePower}
              className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#fa2d48] text-white hover:bg-[#e11d38]'
                  : 'bg-zinc-100 dark:bg-white/10 text-zinc-700 dark:text-white hover:bg-zinc-200 dark:hover:bg-white/15'
              }`}
              aria-label={active ? 'Pause ambient soundscape' : 'Start ambient soundscape'}
            >
              <Power className="w-3.5 h-3.5" />
              <span>{active ? 'On' : 'Off'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] rounded-full bg-zinc-100 dark:bg-white/10 hover:bg-zinc-200 dark:hover:bg-white/15 flex items-center justify-center transition-colors"
              aria-label="Close ambient mixer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Mixer Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Quick Scene Presets */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-zinc-500 dark:text-[#8e8e93]">
                Quick Scenes
              </p>
              {activeCount > 0 && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="text-xs font-semibold text-zinc-500 hover:text-[#fa2d48] inline-flex items-center gap-1 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset All
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {AMBIENT_PRESETS.map((preset) => {
                const isSelected = active && state.activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    className={`min-h-[56px] px-3.5 py-2.5 rounded-2xl border text-left transition-all active:scale-[0.98] ${
                      isSelected
                        ? 'bg-[#fa2d48]/12 border-[#fa2d48]/45 text-zinc-900 dark:text-white'
                        : 'bg-zinc-50 dark:bg-white/[0.04] border-zinc-200/80 dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/15'
                    }`}
                  >
                    <p
                      className={`text-xs font-display font-bold truncate ${
                        isSelected ? 'text-[#fa2d48]' : ''
                      }`}
                    >
                      {preset.label}
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-[#8e8e93] truncate mt-0.5">
                      {preset.subtitle}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Master Ambience Volume */}
          <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50 dark:bg-white/[0.04] p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold inline-flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-[#fa2d48]" />
                Master Ambience Level
              </span>
              <span className="font-mono tabular-nums text-zinc-500 dark:text-[#8e8e93]">
                {Math.round(state.masterVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(state.masterVolume * 100)}
              onChange={(e) =>
                onChange({ ...state, masterVolume: Number(e.target.value) / 100 })
              }
              aria-label="Master ambient volume"
              className="w-full h-2 rounded-full accent-[#fa2d48] cursor-pointer"
            />
          </div>

          {/* 6 Procedural Ambient Channels */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-zinc-500 dark:text-[#8e8e93]">
              Individual Sound Layers
            </p>
            <div className="divide-y divide-zinc-200/70 dark:divide-white/[0.06] rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] overflow-hidden">
              {AMBIENT_CHANNELS.map((ch) => {
                const Icon = CHANNEL_ICON[ch.id];
                const pct = Math.round(state.channels[ch.id] * 100);
                const isChannelLive = state.enabled && pct > 0;

                return (
                  <div key={ch.id} className="px-4 py-3 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          nativeHaptic('light');
                          handleChannelChange(ch.id, pct > 0 ? 0 : 0.45);
                        }}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left"
                      >
                        <span
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                            isChannelLive
                              ? 'bg-[#fa2d48]/15 text-[#fa2d48]'
                              : 'bg-zinc-100 dark:bg-white/[0.07] text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{ch.label}</p>
                          <p className="text-[11px] text-zinc-500 dark:text-[#8e8e93] truncate">
                            {ch.description}
                          </p>
                        </div>
                      </button>
                      <span
                        className={`text-xs font-mono tabular-nums w-10 text-right shrink-0 ${
                          isChannelLive
                            ? 'text-[#fa2d48] font-semibold'
                            : 'text-zinc-400 dark:text-zinc-500'
                        }`}
                      >
                        {pct}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={pct}
                      onChange={(e) => handleChannelChange(ch.id, Number(e.target.value) / 100)}
                      aria-label={`${ch.label} volume`}
                      className="w-full h-1.5 rounded-full accent-[#fa2d48] cursor-pointer"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
