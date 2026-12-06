import { ADAPTIVE_ENV_OFFSETS, EQ_FREQUENCIES } from '../data/catalog';
import type { AdaptiveEnvMode, SpatialAudioMode } from '../types/music';

/**
 * Audiophile Web Audio Engine powering APU Music:
 * - Real 15-band Parametric Equalizer (BiquadFilterNode chain)
 * - Adaptive Environmental Equalization (preset curves + live microphone dB sensing)
 * - Real-time Karaoke Vocal Remover (center-channel phase cancellation + bass retention)
 * - Spatial 8D Auto-Orbit Panner & Concert Hall / Arena Impulse Reverb
 * - ReplayGain loudness normalization & FFT Spectrum Analyser
 */
class ApuAudioEngine {
  private audioEl: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private replayGainNode: GainNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private reverbMix = 0;
  private analyser: AnalyserNode | null = null;

  // Karaoke Vocal Remover nodes (Dry path vs Phase-Cancelled Side + Bass Retention)
  private karaokeDryGain: GainNode | null = null;
  private karaokeWetGain: GainNode | null = null;
  private karaokeSumNode: GainNode | null = null;
  private karaokeVocalCut = 0;

  // Spatial 8D Orbit & Hall nodes
  private spatialPanner: StereoPannerNode | null = null;
  private spatialLfo: OscillatorNode | null = null;
  private spatialLfoDepth: GainNode | null = null;
  private spatialMode: SpatialAudioMode = 'off';
  private activeImpulseStyle: 'studio' | 'concert' | 'arena' = 'studio';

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

    // 15-band Parametric EQ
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

    // Real-Time Karaoke Vocal Remover Stage (Dry Stereo vs L-R Phase-Cancelled Instrumental + Low Bass Retention)
    const karaokeDryGain = ctx.createGain();
    karaokeDryGain.gain.value = 1 - this.karaokeVocalCut;
    this.karaokeDryGain = karaokeDryGain;

    const karaokeWetGain = ctx.createGain();
    karaokeWetGain.gain.value = this.karaokeVocalCut;
    this.karaokeWetGain = karaokeWetGain;

    const karaokeSumNode = ctx.createGain();
    karaokeSumNode.gain.value = 1;
    this.karaokeSumNode = karaokeSumNode;

    const splitter = ctx.createChannelSplitter(2);
    const invertR = ctx.createGain();
    invertR.gain.value = -1;
    const sideMix = ctx.createGain();
    sideMix.gain.value = 0.92;
    const sideHighPass = ctx.createBiquadFilter();
    sideHighPass.type = 'highpass';
    sideHighPass.frequency.value = 165;

    const bassKeep = ctx.createBiquadFilter();
    bassKeep.type = 'lowpass';
    bassKeep.frequency.value = 185;
    const bassKeepGain = ctx.createGain();
    bassKeepGain.gain.value = 0.85;

    // Wire Karaoke internal bus
    splitter.connect(sideMix, 0);
    splitter.connect(invertR, 1);
    invertR.connect(sideMix);
    sideMix.connect(sideHighPass);
    sideHighPass.connect(karaokeWetGain);
    bassKeep.connect(bassKeepGain);
    bassKeepGain.connect(karaokeWetGain);
    karaokeDryGain.connect(karaokeSumNode);
    karaokeWetGain.connect(karaokeSumNode);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -6;
    compressor.knee.value = 12;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.15;
    this.compressor = compressor;

    // Spatial 8D Hardware-Timed LFO StereoPanner
    const spatialPanner = ctx.createStereoPanner();
    spatialPanner.pan.value = 0;
    this.spatialPanner = spatialPanner;

    const spatialLfo = ctx.createOscillator();
    spatialLfo.type = 'sine';
    spatialLfo.frequency.value = 0.13; // ~7.7s smooth 360-degree head orbit
    const spatialLfoDepth = ctx.createGain();
    spatialLfoDepth.gain.value = this.spatialMode === '8d' ? 0.82 : 0;
    spatialLfo.connect(spatialLfoDepth);
    spatialLfoDepth.connect(spatialPanner.pan);
    spatialLfo.start();
    this.spatialLfo = spatialLfo;
    this.spatialLfoDepth = spatialLfoDepth;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.baseVolume * this.fadeMultiplier;
    this.masterGain = masterGain;

    const dryGain = ctx.createGain();
    dryGain.gain.value = 1;
    this.dryGain = dryGain;

    const wetGain = ctx.createGain();
    wetGain.gain.value = 0;
    this.wetGain = wetGain;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.82;
    this.analyser = analyser;

    // Chain: source -> replayGain -> 15 EQ -> Karaoke(dry + wet) -> compressor -> spatialPanner -> (dry + reverb) -> masterGain -> analyser -> destination
    source.connect(replayGain);
    let prev: AudioNode = replayGain;
    for (const f of filters) {
      prev.connect(f);
      prev = f;
    }
    prev.connect(karaokeDryGain);
    prev.connect(splitter);
    prev.connect(bassKeep);
    karaokeSumNode.connect(compressor);
    compressor.connect(spatialPanner);
    spatialPanner.connect(dryGain);
    dryGain.connect(masterGain);

    masterGain.connect(analyser);
    analyser.connect(ctx.destination);

    this.applyCombinedEq();
    this.applyReplayGain();
    this.applySpatialAndReverb();
    this.startSkipSilenceLoop();
  }

  private buildImpulseBuffer(style: 'studio' | 'concert' | 'arena'): AudioBuffer | null {
    if (!this.ctx) return null;
    const sr = this.ctx.sampleRate;
    const durationSec = style === 'arena' ? 3.4 : style === 'concert' ? 2.4 : 1.75;
    const decayExp = style === 'arena' ? 1.85 : style === 'concert' ? 2.15 : 2.55;
    const len = Math.floor(sr * durationSec);
    const impulse = this.ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      const stereoOffset = ch === 0 ? 1 : 0.96;
      for (let i = 0; i < len; i++) {
        const decay = Math.pow(1 - i / len, decayExp);
        data[i] = (Math.random() * 2 - 1) * decay * 0.55 * stereoOffset;
      }
    }
    return impulse;
  }

  private ensureReverbNode(style: 'studio' | 'concert' | 'arena' = 'studio'): void {
    if (!this.ctx || !this.spatialPanner || !this.wetGain || !this.masterGain) return;
    try {
      if (!this.convolver) {
        const conv = this.ctx.createConvolver();
        conv.buffer = this.buildImpulseBuffer(style);
        this.convolver = conv;
        this.activeImpulseStyle = style;
        this.spatialPanner.connect(conv);
        conv.connect(this.wetGain);
        this.wetGain.connect(this.masterGain);
      } else if (this.activeImpulseStyle !== style) {
        this.convolver.buffer = this.buildImpulseBuffer(style);
        this.activeImpulseStyle = style;
      }
    } catch {
      // Ignore if AudioContext unavailable
    }
  }

  private applySpatialAndReverb(): void {
    const modeReverb =
      this.spatialMode === 'arena'
        ? 0.65
        : this.spatialMode === 'concert'
        ? 0.48
        : this.spatialMode === '8d'
        ? 0.28
        : 0;
    const effectiveMix = Math.max(this.reverbMix, modeReverb);
    const impulseStyle: 'studio' | 'concert' | 'arena' =
      this.spatialMode === 'arena'
        ? 'arena'
        : this.spatialMode === 'concert'
        ? 'concert'
        : 'studio';

    if (effectiveMix > 0.01 && this.ctx) {
      this.ensureReverbNode(impulseStyle);
    }
    if (this.ctx && this.dryGain && this.wetGain) {
      const now = this.ctx.currentTime;
      this.dryGain.gain.setTargetAtTime(1 - effectiveMix * 0.36, now, 0.04);
      this.wetGain.gain.setTargetAtTime(effectiveMix * 0.72, now, 0.04);
    }
    if (this.ctx && this.spatialLfoDepth) {
      const now = this.ctx.currentTime;
      this.spatialLfoDepth.gain.setTargetAtTime(this.spatialMode === '8d' ? 0.82 : 0, now, 0.12);
    }
  }

  public setReverbMix(mix01: number): void {
    this.reverbMix = Math.max(0, Math.min(1, mix01));
    this.applySpatialAndReverb();
  }

  public setSpatialMode(mode: SpatialAudioMode): void {
    this.spatialMode = mode;
    this.applySpatialAndReverb();
  }

  public setKaraokeVocalCut(amount01: number): void {
    this.karaokeVocalCut = Math.max(0, Math.min(1, amount01));
    if (this.ctx && this.karaokeDryGain && this.karaokeWetGain) {
      const now = this.ctx.currentTime;
      this.karaokeDryGain.gain.setTargetAtTime(1 - this.karaokeVocalCut * 0.94, now, 0.04);
      this.karaokeWetGain.gain.setTargetAtTime(this.karaokeVocalCut * 1.15, now, 0.04);
    }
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
    const target = Math.max(0, Math.min(1, this.baseVolume * this.fadeMultiplier));
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(target, now, 0.012);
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
