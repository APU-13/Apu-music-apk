import { ADAPTIVE_ENV_OFFSETS, EQ_FREQUENCIES } from '../data/catalog';
import type { AdaptiveEnvMode } from '../types/music';

/**
 * Audiophile Web Audio Engine powering APU Music:
 * - Real 15-band Parametric Equalizer (BiquadFilterNode chain)
 * - Adaptive Environmental Equalization (preset curves + live microphone dB sensing)
 * - ReplayGain loudness normalization
 * - Real-time FFT AnalyserNode for spectrum visualization
 * - Smooth Sleep Timer volume fade-out
 */
class ApuAudioEngine {
  private audioEl: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private replayGainNode: GainNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;

  private userEqGains: number[] = new Array(15).fill(0);
  private adaptiveMode: AdaptiveEnvMode = 'off';
  private autoDynamicOffsets: number[] = new Array(15).fill(0);
  private baseVolume = 0.85;
  private fadeMultiplier = 1;
  private replayGainEnabled = true;
  private currentReplayGainDb = 0;
  private userPlaybackRate = 1.0;
  private skipSilenceEnabled = false;
  private silenceCheckTimer: number | null = null;
  private silentFrames = 0;
  private isSkippingSilence = false;

  // Live Ambient Microphone Sensing
  private micStream: MediaStream | null = null;
  private micContext: AudioContext | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private micRafId: number | null = null;
  private ambientDbCallback: ((db: number, envLabel: string) => void) | null = null;

  private gestureUnlockBound = false;

  private bindGestureUnlock(): void {
    if (this.gestureUnlockBound || typeof window === 'undefined') return;
    this.gestureUnlockBound = true;
    const unlock = () => {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('touchstart', unlock, { passive: true });
    window.addEventListener('click', unlock, { passive: true });
  }

  public ensureAudioElement(): HTMLAudioElement {
    if (!this.audioEl) {
      const el = document.createElement('audio');
      el.preload = 'auto';
      el.preservesPitch = true;
      el.setAttribute('playsinline', 'true');
      el.muted = false;
      el.volume = 1;
      el.style.display = 'none';
      if (typeof document !== 'undefined' && document.body) {
        document.body.appendChild(el);
      }
      this.audioEl = el;
    }
    return this.audioEl;
  }

  public async resumeContext(): Promise<boolean> {
    if (!this.ctx) return true;
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        return false;
      }
    }
    return this.ctx.state === 'running';
  }

  public initGraph(): void {
    const el = this.ensureAudioElement();
    this.bindGestureUnlock();
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    const source = ctx.createMediaElementSource(el);
    this.sourceNode = source;

    const replayGain = ctx.createGain();
    this.replayGainNode = replayGain;

    // Create 15 real BiquadFilterNodes matching LastWave-native's 15-band EQ
    const filters: BiquadFilterNode[] = EQ_FREQUENCIES.map((freq, idx) => {
      const filter = ctx.createBiquadFilter();
      if (idx === 0) filter.type = 'lowshelf';
      else if (idx === EQ_FREQUENCIES.length - 1) filter.type = 'highshelf';
      else {
        filter.type = 'peaking';
        filter.Q.value = 1.41;
      }
      filter.frequency.value = freq;
      filter.gain.value = 0;
      return filter;
    });
    this.filters = filters;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -6;
    compressor.knee.value = 12;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.15;
    this.compressor = compressor;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.baseVolume * this.fadeMultiplier;
    this.masterGain = masterGain;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.82;
    this.analyser = analyser;

    // Connect chain: source -> replayGain -> 15 EQ filters -> compressor -> masterGain -> analyser -> destination
    source.connect(replayGain);
    let prev: AudioNode = replayGain;
    for (const f of filters) {
      prev.connect(f);
      prev = f;
    }
    prev.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(analyser);
    analyser.connect(ctx.destination);

    this.applyCombinedEq();
    this.applyReplayGain();
    this.startSkipSilenceLoop();
  }

  public setPlaybackRate(rate: number): void {
    this.userPlaybackRate = Math.max(0.5, Math.min(2.0, rate));
    if (this.audioEl && !this.isSkippingSilence) {
      this.audioEl.playbackRate = this.userPlaybackRate;
    }
  }

  public applyAutomixTempoRatio(ratio: number): void {
    if (!this.audioEl || this.isSkippingSilence) return;
    const clamped = Math.max(0.85, Math.min(1.18, this.userPlaybackRate * ratio));
    this.audioEl.playbackRate = clamped;
  }

  public setSkipSilence(enabled: boolean): void {
    this.skipSilenceEnabled = enabled;
    if (!enabled && this.audioEl) {
      this.isSkippingSilence = false;
      this.silentFrames = 0;
      this.audioEl.playbackRate = this.userPlaybackRate;
    }
  }

  private startSkipSilenceLoop(): void {
    if (this.silenceCheckTimer !== null) return;
    const buf = new Float32Array(128);
    this.silenceCheckTimer = window.setInterval(() => {
      if (!this.skipSilenceEnabled || !this.analyser || !this.audioEl || this.audioEl.paused) {
        if (this.isSkippingSilence && this.audioEl) {
          this.isSkippingSilence = false;
          this.audioEl.playbackRate = this.userPlaybackRate;
        }
        return;
      }
      this.analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      if (rms < 0.0045) {
        this.silentFrames++;
        if (this.silentFrames >= 4 && !this.isSkippingSilence) {
          this.isSkippingSilence = true;
          this.audioEl.playbackRate = 3.0;
        }
      } else {
        this.silentFrames = 0;
        if (this.isSkippingSilence) {
          this.isSkippingSilence = false;
          this.audioEl.playbackRate = this.userPlaybackRate;
        }
      }
    }, 120);
  }

  public setUserEqGains(gains: number[]): void {
    this.userEqGains = gains.slice(0, 15).map((g) => Math.max(-12, Math.min(12, g)));
    while (this.userEqGains.length < 15) this.userEqGains.push(0);
    this.applyCombinedEq();
  }

  public setAdaptiveMode(mode: AdaptiveEnvMode): void {
    this.adaptiveMode = mode;
    if (mode !== 'auto') {
      this.stopAmbientMicMonitor();
    }
    this.applyCombinedEq();
  }

  private applyCombinedEq(): void {
    if (!this.ctx || this.filters.length === 0) return;
    const envOffsets =
      this.adaptiveMode === 'auto'
        ? this.autoDynamicOffsets
        : ADAPTIVE_ENV_OFFSETS[this.adaptiveMode]?.gains ?? new Array(15).fill(0);

    const now = this.ctx.currentTime;
    for (let i = 0; i < this.filters.length; i++) {
      const combined = Math.max(-14, Math.min(14, (this.userEqGains[i] || 0) + (envOffsets[i] || 0)));
      this.filters[i].gain.setTargetAtTime(combined, now, 0.035);
    }
  }

  public setVolume(vol: number): void {
    this.baseVolume = Math.max(0, Math.min(1, vol));
    this.updateOutputGain();
  }

  public setFadeMultiplier(mult: number): void {
    this.fadeMultiplier = Math.max(0, Math.min(1, mult));
    this.updateOutputGain();
  }

  private updateOutputGain(): void {
    const target = this.baseVolume * this.fadeMultiplier;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
    } else if (this.audioEl) {
      this.audioEl.volume = target;
    }
  }

  public setReplayGain(enabled: boolean, trackGainDb: number): void {
    this.replayGainEnabled = enabled;
    this.currentReplayGainDb = trackGainDb;
    this.applyReplayGain();
  }

  private applyReplayGain(): void {
    if (!this.replayGainNode || !this.ctx) return;
    const linear = this.replayGainEnabled ? Math.pow(10, this.currentReplayGainDb / 20) : 1;
    this.replayGainNode.gain.setTargetAtTime(linear, this.ctx.currentTime, 0.04);
  }

  public getFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
    if (!this.analyser) return false;
    this.analyser.getByteFrequencyData(target);
    return true;
  }

  public async startAmbientMicMonitor(
    onReading: (db: number, detectedEnv: string) => void
  ): Promise<{ ok: boolean; error?: string }> {
    this.stopAmbientMicMonitor();
    this.ambientDbCallback = onReading;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.micStream = stream;
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const mCtx = new AudioCtx();
      this.micContext = mCtx;
      const src = mCtx.createMediaStreamSource(stream);
      const analyser = mCtx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);
      this.micAnalyser = analyser;

      const timeData = new Float32Array(analyser.fftSize);
      let smoothedDb = 38;
      let lastUpdate = 0;

      const loop = (now: number) => {
        if (!this.micAnalyser) return;
        this.micAnalyser.getFloatTimeDomainData(timeData);
        let sumSq = 0;
        for (let i = 0; i < timeData.length; i++) {
          sumSq += timeData[i] * timeData[i];
        }
        const rms = Math.sqrt(sumSq / timeData.length);
        const rawDb = Math.max(28, Math.min(92, Math.round(95 + 20 * Math.log10(Math.max(rms, 0.0004)))));
        smoothedDb = smoothedDb * 0.92 + rawDb * 0.08;

        if (now - lastUpdate > 350) {
          lastUpdate = now;
          const rounded = Math.round(smoothedDb);
          let profile: AdaptiveEnvMode = 'quiet';
          let label = 'Quiet Room';
          if (rounded >= 70) {
            profile = 'commute';
            label = 'High Noise · Transit Boost';
          } else if (rounded >= 56) {
            profile = 'gym';
            label = 'Active Space · Punch Boost';
          } else if (rounded >= 44) {
            profile = 'office';
            label = 'Moderate · Vocal Clarity';
          }
          this.autoDynamicOffsets = [...ADAPTIVE_ENV_OFFSETS[profile].gains];
          this.applyCombinedEq();
          this.ambientDbCallback?.(rounded, label);
        }
        this.micRafId = requestAnimationFrame(loop);
      };
      this.micRafId = requestAnimationFrame(loop);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Microphone permission denied.';
      return { ok: false, error: msg };
    }
  }

  public stopAmbientMicMonitor(): void {
    if (this.micRafId !== null) {
      cancelAnimationFrame(this.micRafId);
      this.micRafId = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.micContext) {
      void this.micContext.close();
      this.micContext = null;
    }
    this.micAnalyser = null;
    this.autoDynamicOffsets = new Array(15).fill(0);
  }
}

export const audioEngine = new ApuAudioEngine();
