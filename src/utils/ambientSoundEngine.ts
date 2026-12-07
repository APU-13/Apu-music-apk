/**
 * Procedural Web Audio API Ambient Soundscape Engine for APU Music.
 * Synthesizes 6 rich atmospheric layers completely on-device (0 KB audio assets,
 * 100% offline-capable, zero network latency) and automatically suspends the
 * AudioContext whenever all channels are muted or at 0% to conserve battery.
 */

export type AmbientChannelId = 'rain' | 'thunder' | 'fireplace' | 'vinyl' | 'cafe' | 'brown';

export interface AmbientMixState {
  enabled: boolean;
  masterVolume: number; // 0..1
  activePresetId: string | null;
  channels: Record<AmbientChannelId, number>; // 0..1
}

export interface AmbientChannelMeta {
  id: AmbientChannelId;
  label: string;
  description: string;
}

export interface AmbientPreset {
  id: string;
  label: string;
  subtitle: string;
  channels: Record<AmbientChannelId, number>;
}

export const AMBIENT_STORAGE_KEY = 'apu_ambient_mix_v1';

export const AMBIENT_CHANNELS: AmbientChannelMeta[] = [
  { id: 'rain', label: 'Soft Rain', description: 'Gentle rainfall on a windowpane' },
  { id: 'thunder', label: 'Distant Thunder', description: 'Warm, rolling storm rumble' },
  { id: 'fireplace', label: 'Warm Fireplace', description: 'Cozy hearth glow & wood crackle' },
  { id: 'vinyl', label: 'Vinyl Crackle', description: 'Analog record warmth & soft pops' },
  { id: 'cafe', label: 'Cafe Hum', description: 'Soft mid-tone coffeehouse murmur' },
  { id: 'brown', label: 'Deep Brown Noise', description: 'Smooth low-frequency focus blanket' },
];

export const AMBIENT_PRESETS: AmbientPreset[] = [
  {
    id: 'rainy-study',
    label: 'Rainy Study',
    subtitle: 'Rain · Distant thunder · Cafe',
    channels: { rain: 0.62, thunder: 0.24, fireplace: 0, vinyl: 0, cafe: 0.18, brown: 0.12 },
  },
  {
    id: 'midnight-lofi',
    label: 'Midnight Lo-Fi',
    subtitle: 'Vinyl crackle · Soft rain',
    channels: { rain: 0.38, thunder: 0, fireplace: 0, vinyl: 0.56, cafe: 0, brown: 0.18 },
  },
  {
    id: 'cozy-hearth',
    label: 'Cozy Hearth',
    subtitle: 'Warm fireplace · Gentle rain',
    channels: { rain: 0.28, thunder: 0.15, fireplace: 0.68, vinyl: 0.12, cafe: 0, brown: 0 },
  },
  {
    id: 'deep-focus',
    label: 'Deep Focus',
    subtitle: 'Deep brown noise · Soft cafe',
    channels: { rain: 0, thunder: 0, fireplace: 0, vinyl: 0, cafe: 0.22, brown: 0.64 },
  },
];

export const DEFAULT_AMBIENT_STATE: AmbientMixState = {
  enabled: false,
  masterVolume: 0.72,
  activePresetId: null,
  channels: {
    rain: 0,
    thunder: 0,
    fireplace: 0,
    vinyl: 0,
    cafe: 0,
    brown: 0,
  },
};

export function loadAmbientMixState(): AmbientMixState {
  try {
    const raw = localStorage.getItem(AMBIENT_STORAGE_KEY);
    if (!raw) return DEFAULT_AMBIENT_STATE;
    const parsed = JSON.parse(raw) as Partial<AmbientMixState>;
    const ch = parsed.channels || ({} as Partial<Record<AmbientChannelId, number>>);
    return {
      // Never auto-start unexpected audio on cold boot; preserve saved sliders & preset!
      enabled: false,
      masterVolume:
        typeof parsed.masterVolume === 'number'
          ? Math.max(0, Math.min(1, parsed.masterVolume))
          : 0.72,
      activePresetId: typeof parsed.activePresetId === 'string' ? parsed.activePresetId : null,
      channels: {
        rain: clamp01(ch.rain),
        thunder: clamp01(ch.thunder),
        fireplace: clamp01(ch.fireplace),
        vinyl: clamp01(ch.vinyl),
        cafe: clamp01(ch.cafe),
        brown: clamp01(ch.brown),
      },
    };
  } catch {
    return DEFAULT_AMBIENT_STATE;
  }
}

export function saveAmbientMixState(state: AmbientMixState): void {
  try {
    localStorage.setItem(AMBIENT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function hasActiveAmbientChannels(state: AmbientMixState): boolean {
  return (
    state.enabled &&
    state.masterVolume > 0.005 &&
    AMBIENT_CHANNELS.some((c) => state.channels[c.id] > 0.005)
  );
}

function clamp01(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
}

class ProceduralAmbientEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private channelGains: Partial<Record<AmbientChannelId, GainNode>> = {};
  private initialized = false;

  private ensureGraph(): boolean {
    if (this.initialized && this.ctx && this.masterGain) return true;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.masterGain = master;

    const sr = ctx.sampleRate;

    // Helper: create looping stereo buffer filled by custom generator
    const makeLoopSource = (seconds: number, fill: (left: Float32Array, right: Float32Array) => void) => {
      const length = Math.floor(sr * seconds);
      const buffer = ctx.createBuffer(2, length, sr);
      fill(buffer.getChannelData(0), buffer.getChannelData(1));
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.start();
      return src;
    };

    // 1. SOFT RAIN — stereo pink-filtered noise with subtle droplet modulation
    {
      const rainGain = ctx.createGain();
      rainGain.gain.value = 0;
      const src = makeLoopSource(5, (l, r) => {
        let b0l = 0, b1l = 0, b2l = 0, b0r = 0, b1r = 0, b2r = 0;
        for (let i = 0; i < l.length; i++) {
          const wl = Math.random() * 2 - 1;
          b0l = 0.997 * b0l + wl * 0.029;
          b1l = 0.985 * b1l + wl * 0.032;
          b2l = 0.95 * b2l + wl * 0.048;
          l[i] = (b0l + b1l + b2l + wl * 0.02) * 1.4;

          const wr = Math.random() * 2 - 1;
          b0r = 0.997 * b0r + wr * 0.029;
          b1r = 0.985 * b1r + wr * 0.032;
          b2r = 0.95 * b2r + wr * 0.048;
          r[i] = (b0r + b1r + b2r + wr * 0.02) * 1.4;
        }
      });
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 420;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 4600;
      src.connect(hp);
      hp.connect(lp);
      lp.connect(rainGain);
      rainGain.connect(master);
      this.channelGains.rain = rainGain;
    }

    // 2. DISTANT THUNDER — deep sub-bass rumble with slow organic amplitude swell
    {
      const thunderGain = ctx.createGain();
      thunderGain.gain.value = 0;
      const src = makeLoopSource(9, (l, r) => {
        let lastL = 0, lastR = 0;
        for (let i = 0; i < l.length; i++) {
          const t = i / l.length;
          // Two gentle rolling thunder swells per 9-second cycle
          const env =
            0.3 +
            0.45 * Math.pow(Math.max(0, Math.sin(t * Math.PI * 2)), 2) +
            0.25 * Math.pow(Math.max(0, Math.sin(t * Math.PI * 4 + 1.1)), 3);
          lastL = (lastL + 0.035 * (Math.random() * 2 - 1)) / 1.035;
          lastR = (lastR + 0.035 * (Math.random() * 2 - 1)) / 1.035;
          l[i] = lastL * 3.8 * env;
          r[i] = lastR * 3.8 * env;
        }
      });
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 130;
      src.connect(lp);
      lp.connect(thunderGain);
      thunderGain.connect(master);
      this.channelGains.thunder = thunderGain;
    }

    // 3. WARM FIREPLACE — cozy low ember rumble + organic crisp hearth crackles
    {
      const fireGain = ctx.createGain();
      fireGain.gain.value = 0;
      const src = makeLoopSource(6, (l, r) => {
        let warmL = 0, warmR = 0;
        for (let i = 0; i < l.length; i++) {
          warmL = (warmL + 0.04 * (Math.random() * 2 - 1)) / 1.04;
          warmR = (warmR + 0.04 * (Math.random() * 2 - 1)) / 1.04;
          const popL = Math.random() > 0.9993 ? (Math.random() * 2 - 1) * 0.85 : 0;
          const popR = Math.random() > 0.9993 ? (Math.random() * 2 - 1) * 0.85 : 0;
          l[i] = warmL * 2.2 + popL;
          r[i] = warmR * 2.2 + popR;
        }
      });
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2600;
      src.connect(lp);
      lp.connect(fireGain);
      fireGain.connect(master);
      this.channelGains.fireplace = fireGain;
    }

    // 4. VINYL CRACKLE — delicate high-passed analog hiss + crisp lo-fi vinyl dust ticks
    {
      const vinylGain = ctx.createGain();
      vinylGain.gain.value = 0;
      const src = makeLoopSource(5, (l, r) => {
        for (let i = 0; i < l.length; i++) {
          const hiss = (Math.random() * 2 - 1) * 0.045;
          const crackleL = Math.random() > 0.9988 ? (Math.random() * 2 - 1) * 0.65 : 0;
          const crackleR = Math.random() > 0.9988 ? (Math.random() * 2 - 1) * 0.65 : 0;
          l[i] = hiss + crackleL;
          r[i] = hiss + crackleR;
        }
      });
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1100;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 7200;
      src.connect(hp);
      hp.connect(lp);
      lp.connect(vinylGain);
      vinylGain.connect(master);
      this.channelGains.vinyl = vinylGain;
    }

    // 5. CAFE HUM — warm mid-band ambient room murmur with gentle slow modulation
    {
      const cafeGain = ctx.createGain();
      cafeGain.gain.value = 0;
      const src = makeLoopSource(7, (l, r) => {
        let pL = 0, pR = 0;
        for (let i = 0; i < l.length; i++) {
          const t = i / l.length;
          const sway = 0.78 + 0.22 * Math.sin(t * Math.PI * 6);
          pL = 0.96 * pL + (Math.random() * 2 - 1) * 0.08;
          pR = 0.96 * pR + (Math.random() * 2 - 1) * 0.08;
          l[i] = pL * 1.9 * sway;
          r[i] = pR * 1.9 * sway;
        }
      });
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 540;
      bp.Q.value = 0.85;
      src.connect(bp);
      bp.connect(cafeGain);
      cafeGain.connect(master);
      this.channelGains.cafe = cafeGain;
    }

    // 6. DEEP BROWN NOISE — ultra-smooth focus & sleep blanket
    {
      const brownGain = ctx.createGain();
      brownGain.gain.value = 0;
      const src = makeLoopSource(6, (l, r) => {
        let lastL = 0, lastR = 0;
        for (let i = 0; i < l.length; i++) {
          lastL = (lastL + 0.02 * (Math.random() * 2 - 1)) / 1.02;
          lastR = (lastR + 0.02 * (Math.random() * 2 - 1)) / 1.02;
          l[i] = lastL * 3.1;
          r[i] = lastR * 3.1;
        }
      });
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 520;
      src.connect(lp);
      lp.connect(brownGain);
      brownGain.connect(master);
      this.channelGains.brown = brownGain;
    }

    this.initialized = true;
    return true;
  }

  public sync(state: AmbientMixState): void {
    const shouldPlay = hasActiveAmbientChannels(state);

    if (!shouldPlay) {
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(0, now, 0.04);
        const ctxRef = this.ctx;
        window.setTimeout(() => {
          if (ctxRef.state === 'running' && this.masterGain && this.masterGain.gain.value < 0.002) {
            void ctxRef.suspend().catch(() => {});
          }
        }, 180);
      }
      return;
    }

    if (!this.ensureGraph() || !this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    const now = this.ctx.currentTime;
    // Gentle headroom cap (0.45) so ambience layers smoothly underneath music without clipping
    const targetMaster = Math.max(0, Math.min(1, state.masterVolume)) * 0.45;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.05);

    const channelScale: Record<AmbientChannelId, number> = {
      rain: 0.55,
      thunder: 0.72,
      fireplace: 0.62,
      vinyl: 0.48,
      cafe: 0.52,
      brown: 0.58,
    };

    for (const ch of AMBIENT_CHANNELS) {
      const node = this.channelGains[ch.id];
      if (!node) continue;
      const v = clamp01(state.channels[ch.id]);
      // Perceptual square curve for smooth low-volume precision
      const target = v * v * channelScale[ch.id];
      node.gain.cancelScheduledValues(now);
      node.gain.setTargetAtTime(target, now, 0.05);
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.channelGains = {};
      this.initialized = false;
    }
  }
}

export const ambientSoundEngine = new ProceduralAmbientEngine();
