import React, { useEffect, useState } from 'react';
import { AudioLines, Bluetooth, Check, Headphones, Mic, RefreshCw, RotateCcw, Sliders, Volume2 } from 'lucide-react';
import { ADAPTIVE_ENV_OFFSETS, EQ_LABELS, EQ_PRESETS } from '../data/catalog';
import { audioEngine } from '../audio/audioEngine';
import type { AdaptiveEnvMode } from '../types/music';
import { HEADPHONE_EQ_PROFILES, type HeadphoneEqProfile } from '../services/headphoneEqProfiles';
import { SpectrumVisualizer } from './SpectrumVisualizer';

interface EqualizerPanelProps {
  gains: number[];
  activePreset: string;
  adaptiveEnv: AdaptiveEnvMode;
  crossfadeSec: number;
  replayGain: boolean;
  playbackSpeed: number;
  skipSilence: boolean;
  automixBeta: boolean;
  isPlaying: boolean;
  accentHex: string;
  headphoneAutoEq?: boolean;
  activeHeadphoneProfileId?: string;
  detectedAudioDevice?: string | null;
  onToggleHeadphoneAutoEq?: (enabled: boolean) => void;
  onSelectHeadphoneProfile?: (profile: HeadphoneEqProfile) => void;
  onScanAudioDevices?: () => void;
  onChangeBand: (index: number, value: number) => void;
  onSelectPreset: (name: string, gains: number[]) => void;
  onChangeAdaptiveEnv: (mode: AdaptiveEnvMode) => void;
  onChangeCrossfade: (sec: number) => void;
  onToggleReplayGain: (enabled: boolean) => void;
  onChangePlaybackSpeed: (rate: number) => void;
  onToggleSkipSilence: (enabled: boolean) => void;
  onToggleAutomixBeta: (enabled: boolean) => void;
}

const ENV_MODES: AdaptiveEnvMode[] = ['off', 'quiet', 'commute', 'office', 'gym', 'auto'];
const SPEED_OPTIONS = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0];

export const EqualizerPanel: React.FC<EqualizerPanelProps> = ({
  gains,
  activePreset,
  adaptiveEnv,
  crossfadeSec,
  replayGain,
  playbackSpeed,
  skipSilence,
  automixBeta,
  isPlaying,
  accentHex,
  headphoneAutoEq = true,
  activeHeadphoneProfileId = '',
  detectedAudioDevice = null,
  onToggleHeadphoneAutoEq,
  onSelectHeadphoneProfile,
  onScanAudioDevices,
  onChangeBand,
  onSelectPreset,
  onChangeAdaptiveEnv,
  onChangeCrossfade,
  onToggleReplayGain,
  onChangePlaybackSpeed,
  onToggleSkipSilence,
  onToggleAutomixBeta,
}) => {
  const [ambientDb, setAmbientDb] = useState<number | null>(null);
  const [ambientProfileLabel, setAmbientProfileLabel] = useState<string>('');
  const [micError, setMicError] = useState<string | null>(null);
  const [isScanningDevices, setIsScanningDevices] = useState(false);

  useEffect(() => {
    if (adaptiveEnv === 'auto') {
      setMicError(null);
      void audioEngine
        .startAmbientMicMonitor((db, label) => {
          setAmbientDb(db);
          setAmbientProfileLabel(label);
        })
        .then((res) => {
          if (!res.ok) {
            setMicError(res.error || 'Microphone access denied — choose a manual environment below.');
          }
        });
    } else {
      audioEngine.stopAmbientMicMonitor();
      setAmbientDb(null);
      setAmbientProfileLabel('');
      setMicError(null);
    }
    return () => {
      if (adaptiveEnv === 'auto') {
        audioEngine.stopAmbientMicMonitor();
      }
    };
  }, [adaptiveEnv]);

  const activeOffset = ADAPTIVE_ENV_OFFSETS[adaptiveEnv]?.gains ?? new Array(15).fill(0);

  return (
    <div className="space-y-8 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight">
            15-Band Parametric Equalizer
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            Direct Web Audio BiquadFilter chain with AutoEQ headphone compensation and adaptive environmental acoustics.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onSelectPreset('Flat Reference', new Array(15).fill(0))}
          className="min-h-[42px] px-4 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-white/[0.04] hover:border-[#fa243c]/60 text-xs font-semibold flex items-center gap-2 self-start sm:self-auto whitespace-nowrap shrink-0 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Flat
        </button>
      </div>

      {/* Live Spectrum + 15-band Vertical Parametric EQ Console */}
      <section className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-5 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-medium">
            <Sliders className="w-4 h-4 text-[#fa243c]" />
            <span>Active Curve: {activePreset}</span>
            <span className="text-zinc-400 dark:text-zinc-600" aria-hidden="true">·</span>
            <span className="text-zinc-500 dark:text-zinc-400">
              Environment: {ADAPTIVE_ENV_OFFSETS[adaptiveEnv].label}
            </span>
          </div>
          <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
            -12 dB to +12 dB · 15 Bands
          </span>
        </div>

        <div className="rounded-2xl bg-zinc-100/80 dark:bg-black/30 px-4 py-3 border border-zinc-200/70 dark:border-white/[0.06]">
          <SpectrumVisualizer isPlaying={isPlaying} accentHex={accentHex} barCount={45} height={54} />
        </div>

        <div className="overflow-x-auto pb-2">
          <div className="grid grid-cols-15 gap-2 min-w-[660px] items-end pt-2">
            {EQ_LABELS.map((label, idx) => {
              const gainVal = gains[idx] ?? 0;
              const envAdd = adaptiveEnv !== 'auto' ? activeOffset[idx] ?? 0 : 0;
              return (
                <div key={label} className="flex flex-col items-center gap-2">
                  <span className="text-[11px] font-mono tabular-nums text-zinc-700 dark:text-zinc-300 font-medium">
                    {gainVal > 0 ? `+${gainVal.toFixed(1)}` : gainVal.toFixed(1)}
                  </span>
                  <div className="h-44 flex items-center justify-center relative">
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={gainVal}
                      onChange={(e) => onChangeBand(idx, Number(e.target.value))}
                      aria-label={`${label} Hz equalizer gain`}
                      className="apu-range w-36 -rotate-90"
                    />
                  </div>
                  <div className="text-center">
                    <p className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                      {label}
                    </p>
                    {envAdd !== 0 && (
                      <p className="text-[10px] font-mono tabular-nums text-[#fa233b] dark:text-[#ff375f]">
                        {envAdd > 0 ? `+${envAdd.toFixed(1)}` : envAdd.toFixed(1)}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Adaptive Environmental Equalization */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <AudioLines className="w-5 h-5 text-[#fa243c]" />
            <h3 className="text-lg font-display font-semibold">Adaptive Environmental Equalization</h3>
          </div>
          {adaptiveEnv === 'auto' && ambientDb !== null && (
            <div className="text-xs font-mono tabular-nums text-[#fa233b] dark:text-[#ff375f]">
              Ambient {ambientDb} dB · {ambientProfileLabel}
            </div>
          )}
        </div>

        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Dynamically compensates frequency response for ambient room noise, transit rumble, or open environments.
        </p>

        {micError && (
          <div className="rounded-xl border border-[#fa243c]/30 bg-[#fa243c]/10 px-4 py-3 text-xs text-[#e11d38] dark:text-[#ff6482]">
            {micError}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {ENV_MODES.map((mode) => {
            const info = ADAPTIVE_ENV_OFFSETS[mode];
            const active = adaptiveEnv === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => onChangeAdaptiveEnv(mode)}
                className={`text-left p-4 rounded-2xl border transition-all ${
                  active
                    ? 'border-[#fa243c] bg-[#fa243c]/10'
                    : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] hover:border-zinc-300 dark:hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-semibold text-sm flex items-center gap-2">
                    {mode === 'auto' && <Mic className="w-4 h-4 text-[#fa243c]" />}
                    {info.label}
                  </span>
                  {active && (
                    <span className="text-xs font-semibold text-[#fa233b] dark:text-[#ff375f]">
                      Active
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                  {info.summary}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Headphone-Specific Auto-EQ & Device Profiles */}
      <section className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <Bluetooth className="w-5 h-5 text-[#fa243c]" />
              <h3 className="text-lg font-display font-semibold">Headphone-Specific Auto-EQ</h3>
            </div>
            <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
              Precision 15-band acoustic compensation tailored for your earbuds, over-ear headphones, IEMs, or car audio.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onScanAudioDevices && (
              <button
                type="button"
                onClick={() => {
                  setIsScanningDevices(true);
                  onScanAudioDevices();
                  window.setTimeout(() => setIsScanningDevices(false), 900);
                }}
                className="min-h-[38px] px-3.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.05] hover:border-[#fa243c]/60 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#fa243c] ${isScanningDevices ? 'animate-spin' : ''}`} />
                Scan Connected Headphones
              </button>
            )}
            {onToggleHeadphoneAutoEq && (
              <label className="min-h-[38px] px-3.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.05] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={headphoneAutoEq}
                  onChange={(e) => onToggleHeadphoneAutoEq(e.target.checked)}
                  className="w-4 h-4 accent-[#fa243c] rounded cursor-pointer"
                />
                Auto-Switch on Connect
              </label>
            )}
          </div>
        </div>

        {detectedAudioDevice && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <Headphones className="w-4 h-4 shrink-0" />
            <span className="truncate">
              Connected output detected: <strong className="font-semibold">{detectedAudioDevice}</strong>
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {HEADPHONE_EQ_PROFILES.map((profile) => {
            const isSelected = activeHeadphoneProfileId === profile.id || activePreset === profile.name;
            return (
              <button
                key={profile.id}
                type="button"
                onClick={() => {
                  if (onSelectHeadphoneProfile) onSelectHeadphoneProfile(profile);
                  else onSelectPreset(profile.name, profile.gains);
                }}
                className={`text-left p-4 rounded-2xl border transition-all ${
                  isSelected
                    ? 'border-[#fa243c] bg-[#fa243c]/10'
                    : 'border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.03] hover:border-zinc-300 dark:hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    {profile.brand}
                  </span>
                  {isSelected && <Check className="w-4 h-4 text-[#fa243c] shrink-0" />}
                </div>
                <p className="font-display font-semibold text-sm mt-1 truncate">{profile.name}</p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 line-clamp-2 leading-relaxed">
                  {profile.tagline}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* AutoEQ Headphone & Acoustic Presets */}
      <section className="space-y-4">
        <div className="flex items-center gap-2.5">
          <Headphones className="w-5 h-5 text-[#fa243c]" />
          <h3 className="text-lg font-display font-semibold">Studio &amp; Acoustic Curve Presets</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {EQ_PRESETS.map((preset) => {
            const selected = activePreset === preset.name;
            return (
              <button
                key={preset.name}
                type="button"
                onClick={() => onSelectPreset(preset.name, preset.gains)}
                className={`text-left p-4 rounded-2xl border transition-all ${
                  selected
                    ? 'border-[#fa243c] bg-[#fa243c]/10'
                    : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] hover:border-zinc-300 dark:hover:border-white/20'
                }`}
              >
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{preset.category}</p>
                <p className="font-display font-semibold text-sm mt-0.5">{preset.name}</p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 line-clamp-2 leading-relaxed">
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Audiophile Output Controls: Crossfade, AutoMix Beta, Playback Speed, Skip Silence & ReplayGain */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-[#fa243c]" />
              <h4 className="font-display font-semibold text-sm">Gapless Crossfade</h4>
            </div>
            <span className="text-xs font-mono tabular-nums font-semibold text-[#fa233b] dark:text-[#ff375f]">
              {crossfadeSec === 0 ? 'Off' : `${crossfadeSec}s`}
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Smoothly blends volume between sequential queue tracks up to 12 seconds without abrupt gaps.
          </p>
          <input
            type="range"
            min={0}
            max={12}
            step={1}
            value={crossfadeSec}
            onChange={(e) => onChangeCrossfade(Number(e.target.value))}
            aria-label="Crossfade duration in seconds"
            className="apu-range w-full"
          />
        </div>

        <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-display font-semibold text-sm">Playback Speed</h4>
            <span className="text-xs font-mono tabular-nums font-semibold text-[#fa233b] dark:text-[#ff375f]">
              {playbackSpeed.toFixed(2).replace(/\.00$/, '.0')}×
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Pitch-preserving tempo control across Studio, Local, and YouTube streams.
          </p>
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {SPEED_OPTIONS.map((rate) => {
              const selected = Math.abs(playbackSpeed - rate) < 0.01;
              return (
                <button
                  key={rate}
                  type="button"
                  onClick={() => onChangePlaybackSpeed(rate)}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-mono tabular-nums font-medium transition-colors whitespace-nowrap shrink-0 ${
                    selected
                      ? 'bg-[#fa243c] text-white font-semibold'
                      : 'border border-zinc-200 dark:border-white/10 hover:border-[#fa243c]/50 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {rate === 1 ? '1.0×' : `${rate}×`}
                </button>
              );
            })}
          </div>
        </div>

        <label className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-5 flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <h4 className="font-display font-semibold text-sm">AutoMix DJ Transitions (Beta)</h4>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Beat-matches tempo glide into the next queued track during crossfade transitions.
            </p>
          </div>
          <input
            type="checkbox"
            checked={automixBeta}
            onChange={(e) => onToggleAutomixBeta(e.target.checked)}
            className="w-5 h-5 accent-[#fa243c] rounded shrink-0 cursor-pointer"
          />
        </label>

        <label className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-5 flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <h4 className="font-display font-semibold text-sm">Skip Silence</h4>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Automatically accelerates past dead air and silent intros or outros using real-time RMS detection.
            </p>
          </div>
          <input
            type="checkbox"
            checked={skipSilence}
            onChange={(e) => onToggleSkipSilence(e.target.checked)}
            className="w-5 h-5 accent-[#fa243c] rounded shrink-0 cursor-pointer"
          />
        </label>

        <label className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-5 flex items-center justify-between gap-4 cursor-pointer md:col-span-2">
          <div>
            <h4 className="font-display font-semibold text-sm">ReplayGain / LUFS Normalization</h4>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Balances perceived loudness across albums using per-track ReplayGain metadata.
            </p>
          </div>
          <input
            type="checkbox"
            checked={replayGain}
            onChange={(e) => onToggleReplayGain(e.target.checked)}
            className="w-5 h-5 accent-[#fa243c] rounded shrink-0 cursor-pointer"
          />
        </label>
      </section>
    </div>
  );
};
