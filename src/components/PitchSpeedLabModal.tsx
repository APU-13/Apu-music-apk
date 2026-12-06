import React from 'react';
import { Gauge, Headphones, Orbit, RotateCcw, Sparkles, Waves, X } from 'lucide-react';
import type { SpatialAudioMode } from '../types/music';
import { nativeHaptic } from '../utils/nativeBridge';

interface PitchSpeedLabModalProps {
  isOpen: boolean;
  speed: number;
  reverbMix: number;
  spatialMode: SpatialAudioMode;
  smartOfflineCache: boolean;
  onChangeSpeed: (speed: number) => void;
  onChangeReverbMix: (mix: number) => void;
  onChangeSpatialMode: (mode: SpatialAudioMode) => void;
  onToggleSmartOfflineCache: (enabled: boolean) => void;
  onClose: () => void;
}

const LAB_PRESETS = [
  { id: 'normal', label: 'Original', subtitle: '1.0× · Dry', speed: 1.0, reverb: 0 },
  { id: 'slowed-reverb', label: 'Slowed + Reverb', subtitle: '0.85× · Lush 55%', speed: 0.85, reverb: 0.55 },
  { id: 'deep-slowed', label: 'Deep Slowed', subtitle: '0.75× · Hall 70%', speed: 0.75, reverb: 0.7 },
  { id: 'sped-up', label: 'Sped Up', subtitle: '1.15× · Clean', speed: 1.15, reverb: 0.08 },
  { id: 'nightcore', label: 'Nightcore', subtitle: '1.25× · Crisp', speed: 1.25, reverb: 0.12 },
  { id: 'focus', label: 'Late-Night Warm', subtitle: '0.92× · Soft 30%', speed: 0.92, reverb: 0.3 },
];

const SPATIAL_MODES: Array<{ id: SpatialAudioMode; label: string; desc: string }> = [
  { id: 'off', label: 'Studio Stereo', desc: 'Pure reference' },
  { id: '8d', label: '8D Spatial Orbit', desc: '360° headphone pan' },
  { id: 'concert', label: 'Concert Hall', desc: 'Warm acoustic hall' },
  { id: 'arena', label: 'Live Arena', desc: 'Wide stadium tail' },
];

export const PitchSpeedLabModal: React.FC<PitchSpeedLabModalProps> = ({
  isOpen,
  speed,
  reverbMix,
  spatialMode,
  smartOfflineCache,
  onChangeSpeed,
  onChangeReverbMix,
  onChangeSpatialMode,
  onToggleSmartOfflineCache,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[85] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#141418] border border-white/15 text-white p-5 space-y-5 shadow-2xl max-h-[88dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 apu-accent-text" />
            <div>
              <h2 className="font-display font-bold text-base">Audio Lab · Pitch, 8D &amp; Hall</h2>
              <p className="text-[11px] text-white/55">Slowed + Reverb, 8D Spatial Orbit &amp; Smart Cache</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                nativeHaptic('light');
                onChangeSpeed(1.0);
                onChangeReverbMix(0);
                onChangeSpatialMode('off');
              }}
              className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Spatial 8D / Concert Hall / Live Arena Audio Switch */}
        <div className="space-y-2.5 rounded-2xl bg-white/[0.04] border border-white/10 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-display font-bold inline-flex items-center gap-1.5">
              <Orbit className="w-4 h-4 apu-accent-text" />
              Spatial 8D &amp; Concert Hall Switch
            </span>
            <span className="text-[11px] font-medium text-white/55 inline-flex items-center gap-1">
              <Headphones className="w-3 h-3" />
              Best with headphones
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {SPATIAL_MODES.map((m) => {
              const active = spatialMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    nativeHaptic('light');
                    onChangeSpatialMode(m.id);
                  }}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    active
                      ? 'apu-accent-soft apu-accent-ring text-white'
                      : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.08] text-white/80'
                  }`}
                >
                  <p className="font-display font-bold text-xs">{m.label}</p>
                  <p className="text-[11px] text-white/55 mt-0.5">{m.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* One-Tap Speed / Reverb Presets */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {LAB_PRESETS.map((p) => {
            const active = Math.abs(speed - p.speed) < 0.02 && Math.abs(reverbMix - p.reverb) < 0.06;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  nativeHaptic('light');
                  onChangeSpeed(p.speed);
                  onChangeReverbMix(p.reverb);
                }}
                className={`p-3 rounded-2xl border text-left transition-colors ${
                  active
                    ? 'apu-accent-soft apu-accent-ring text-white'
                    : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.08] text-white/85'
                }`}
              >
                <p className="font-display font-bold text-xs">{p.label}</p>
                <p className="text-[11px] text-white/60 mt-0.5">{p.subtitle}</p>
              </button>
            );
          })}
        </div>

        {/* Fine Tempo / Speed Slider */}
        <div className="space-y-2 rounded-2xl bg-white/[0.04] border border-white/10 p-4">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5">
              <Gauge className="w-4 h-4 apu-accent-text" />
              Playback Speed / Tempo
            </span>
            <span className="font-mono tabular-nums apu-accent-text">{speed.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.0}
            step={0.05}
            value={speed}
            onChange={(e) => onChangeSpeed(Number(e.target.value))}
            className="w-full apu-range"
          />
          <div className="flex justify-between text-[10px] text-white/45 font-mono">
            <span>0.50× Deep</span>
            <span>1.00× Normal</span>
            <span>2.00× Fast</span>
          </div>
        </div>

        {/* Studio Reverb Mix Slider */}
        <div className="space-y-2 rounded-2xl bg-white/[0.04] border border-white/10 p-4">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5">
              <Waves className="w-4 h-4 apu-accent-text" />
              Studio Hall Reverb
            </span>
            <span className="font-mono tabular-nums apu-accent-text">{Math.round(reverbMix * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={reverbMix}
            onChange={(e) => onChangeReverbMix(Number(e.target.value))}
            className="w-full apu-range"
          />
          <p className="text-[11px] text-white/50">
            Adds lush studio tail depth on local &amp; offline audio tracks with zero lag.
          </p>
        </div>

        {/* Smart Offline Cache Quick Toggle */}
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.04] border border-white/10 p-4">
          <div>
            <p className="text-xs font-display font-bold">Smart Offline Cache</p>
            <p className="text-[11px] text-white/55 mt-0.5">
              Auto-save your most replayed tracks (3+ plays) for instant offline listening
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={smartOfflineCache}
            onClick={() => {
              nativeHaptic('light');
              onToggleSmartOfflineCache(!smartOfflineCache);
            }}
            className={`w-12 h-7 rounded-full transition-colors p-0.5 shrink-0 ${
              smartOfflineCache ? 'apu-accent-bg' : 'bg-white/20'
            }`}
          >
            <span
              className={`block w-6 h-6 rounded-full bg-white shadow transition-transform ${
                smartOfflineCache ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>
    </div>
  );
};
