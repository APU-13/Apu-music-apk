export interface AlbumPalette {
  accentHex: string;
  accentRgb: string;
  accentLightHex: string;
  accentLightRgb: string;
  secondaryRgb: string;
  deepBgHex: string;
}

export const DEFAULT_ALBUM_PALETTE: AlbumPalette = {
  accentHex: '#fa243c',
  accentRgb: '250, 36, 60',
  accentLightHex: '#e11d38',
  accentLightRgb: '225, 29, 56',
  secondaryRgb: '168, 85, 247',
  deepBgHex: '#18090d',
};

const paletteCache = new Map<string, AlbumPalette>();

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0'))
      .join('')
  );
}

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function buildPaletteFromRgb(
  primary: [number, number, number],
  secondary?: [number, number, number]
): AlbumPalette {
  const [h, s, l] = rgbToHsl(primary[0], primary[1], primary[2]);

  // Boost dark-mode accent so it pops crisply on OLED black
  const darkS = clamp(s < 0.22 ? 0.62 : s * 1.18, 0.52, 0.92);
  const darkL = clamp(l, 0.52, 0.64);
  const [dr, dg, db] = hslToRgb(h, darkS, darkL);

  // Tune light-mode accent for crisp contrast on light gray/white surfaces
  const lightS = clamp(darkS, 0.58, 0.9);
  const lightL = clamp(darkL - 0.11, 0.38, 0.49);
  const [lr, lg, lb] = hslToRgb(h, lightS, lightL);

  // Secondary analogous ambient glow color
  let sr: number;
  let sg: number;
  let sb: number;
  if (secondary) {
    const [sh, ss, sl] = rgbToHsl(secondary[0], secondary[1], secondary[2]);
    [sr, sg, sb] = hslToRgb(sh, clamp(ss < 0.2 ? 0.55 : ss * 1.1, 0.45, 0.85), clamp(sl, 0.42, 0.58));
  } else {
    [sr, sg, sb] = hslToRgb((h + 0.085) % 1, clamp(darkS * 0.85, 0.45, 0.8), 0.48);
  }

  // Deep ambient background tint for dark surfaces
  const [br, bg, bb] = hslToRgb(h, clamp(darkS * 0.55, 0.25, 0.5), 0.08);

  return {
    accentHex: rgbToHex(dr, dg, db),
    accentRgb: `${dr}, ${dg}, ${db}`,
    accentLightHex: rgbToHex(lr, lg, lb),
    accentLightRgb: `${lr}, ${lg}, ${lb}`,
    secondaryRgb: `${sr}, ${sg}, ${sb}`,
    deepBgHex: rgbToHex(br, bg, bb),
  };
}

function fallbackPaletteForSeed(seed: string, fallbackHex?: string): AlbumPalette {
  const parsed = fallbackHex && fallbackHex !== '#fa2d48' && fallbackHex !== '#fa243c'
    ? hexToRgb(fallbackHex)
    : null;
  if (parsed) {
    return buildPaletteFromRgb(parsed);
  }
  // Deterministic rich vibrant hue derived from track/album seed
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const hue = (hash % 360) / 360;
  const rgb = hslToRgb(hue, 0.76, 0.56);
  return buildPaletteFromRgb(rgb);
}

/**
 * Extracts vibrant primary + secondary colors from an album cover image via offscreen canvas.
 * Cached per coverUrl so subsequent plays resolve instantaneously.
 */
export async function extractAlbumPalette(
  coverUrl: string,
  fallbackHex?: string,
  seed = 'apu-music'
): Promise<AlbumPalette> {
  const cacheKey = coverUrl || seed;
  const cached = paletteCache.get(cacheKey);
  if (cached) return cached;

  if (!coverUrl || typeof window === 'undefined' || typeof document === 'undefined') {
    const fb = fallbackPaletteForSeed(seed, fallbackHex);
    paletteCache.set(cacheKey, fb);
    return fb;
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.referrerPolicy = 'no-referrer';
      const timer = window.setTimeout(() => reject(new Error('timeout')), 3500);
      el.onload = () => {
        window.clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('load error'));
      };
      el.src = coverUrl;
    });

    const size = 28;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('no ctx');

    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);

    // Quantize into 24 hue buckets to find vibrant dominant + secondary colors
    const buckets = Array.from({ length: 24 }, () => ({
      r: 0,
      g: 0,
      b: 0,
      weight: 0,
    }));

    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let count = 0;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 180) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const [h, s, l] = rgbToHsl(r, g, b);

      // Ignore near-black and near-white pixels
      if (l < 0.1 || l > 0.92) continue;

      sumR += r;
      sumG += g;
      sumB += b;
      count++;

      // Prefer vivid mid-luminance swatches
      const satWeight = Math.pow(s, 1.55) + 0.06;
      const lumWeight = 1 - Math.abs(l - 0.52) * 1.1;
      const w = Math.max(0.05, satWeight * Math.max(0.2, lumWeight));

      const bIdx = Math.min(23, Math.floor(h * 24));
      buckets[bIdx].r += r * w;
      buckets[bIdx].g += g * w;
      buckets[bIdx].b += b * w;
      buckets[bIdx].weight += w;
    }

    const ranked = buckets
      .map((bk, idx) => ({ ...bk, idx }))
      .filter((bk) => bk.weight > 0.25)
      .sort((a, b) => b.weight - a.weight);

    let primaryRgb: [number, number, number];
    let secondaryRgb: [number, number, number] | undefined;

    if (ranked.length > 0) {
      const top = ranked[0];
      primaryRgb = [top.r / top.weight, top.g / top.weight, top.b / top.weight];

      // Pick a secondary swatch at least 2 hue buckets away for lush ambient contrast
      const second = ranked.find((bk) => {
        const dist = Math.min(Math.abs(bk.idx - top.idx), 24 - Math.abs(bk.idx - top.idx));
        return dist >= 2;
      });
      if (second) {
        secondaryRgb = [
          second.r / second.weight,
          second.g / second.weight,
          second.b / second.weight,
        ];
      }
    } else if (count > 0) {
      primaryRgb = [sumR / count, sumG / count, sumB / count];
    } else {
      throw new Error('empty swatch');
    }

    const palette = buildPaletteFromRgb(primaryRgb, secondaryRgb);
    paletteCache.set(cacheKey, palette);
    return palette;
  } catch {
    const fb = fallbackPaletteForSeed(seed, fallbackHex);
    paletteCache.set(cacheKey, fb);
    return fb;
  }
}

export const BLOOMEE_OBSIDIAN_PALETTE: AlbumPalette = {
  accentHex: '#38bdf8',
  accentRgb: '56, 189, 248',
  accentLightHex: '#0284c7',
  accentLightRgb: '2, 132, 199',
  secondaryRgb: '236, 72, 153',
  deepBgHex: '#0a040c',
};

export const ACCENT_SWATCHES: Array<{ id: string; label: string; hex: string }> = [
  { id: 'sky', label: 'Bloomee Sky', hex: '#38bdf8' },
  { id: 'pink', label: 'Bloomee Pink', hex: '#ec4899' },
  { id: 'crimson', label: 'APU Crimson', hex: '#fa243c' },
  { id: 'violet', label: 'Electric Violet', hex: '#a855f7' },
  { id: 'emerald', label: 'Mint Emerald', hex: '#10b981' },
  { id: 'amber', label: 'Warm Amber', hex: '#f59e0b' },
  { id: 'indigo', label: 'Cobalt Indigo', hex: '#6366f1' },
  { id: 'coral', label: 'Coral Sunset', hex: '#fb7185' },
];

export function buildCustomAccentPalette(hex: string): AlbumPalette {
  const rgb = hexToRgb(hex);
  if (!rgb) return BLOOMEE_OBSIDIAN_PALETTE;
  return buildPaletteFromRgb(rgb);
}

export function applyAlbumThemeToRoot(palette: AlbumPalette, isDark: boolean): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const accentHex = isDark ? palette.accentHex : palette.accentLightHex;
  const accentRgb = isDark ? palette.accentRgb : palette.accentLightRgb;

  root.style.setProperty('--apu-accent', accentHex);
  root.style.setProperty('--apu-accent-rgb', accentRgb);
  root.style.setProperty('--apu-accent-secondary-rgb', palette.secondaryRgb);
  root.style.setProperty('--apu-deep-bg', palette.deepBgHex);
  root.style.setProperty(
    '--apu-surface-glow',
    isDark ? `rgba(${accentRgb}, 0.20)` : `rgba(${accentRgb}, 0.12)`
  );
}

export interface AppThemeApplyOptions {
  surfaceTheme: 'dark' | 'light' | 'oled' | 'bloomee';
  accentMode: 'dynamic' | 'bloomee' | 'crimson' | 'custom';
  customAccentHex?: string;
  albumPalette: AlbumPalette;
}

export function applyAppThemeToRoot(opts: AppThemeApplyOptions): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isDark = opts.surfaceTheme !== 'light';

  root.classList.toggle('dark', isDark);
  root.dataset.surface = opts.surfaceTheme;

  let activePalette: AlbumPalette;
  if (opts.accentMode === 'bloomee') {
    activePalette = BLOOMEE_OBSIDIAN_PALETTE;
  } else if (opts.accentMode === 'crimson') {
    activePalette = DEFAULT_ALBUM_PALETTE;
  } else if (opts.accentMode === 'custom' && opts.customAccentHex) {
    activePalette = buildCustomAccentPalette(opts.customAccentHex);
  } else {
    activePalette = opts.albumPalette || DEFAULT_ALBUM_PALETTE;
  }

  applyAlbumThemeToRoot(activePalette, isDark);

  const secondaryHex =
    opts.accentMode === 'bloomee' || opts.surfaceTheme === 'bloomee'
      ? '#ec4899'
      : `rgb(${activePalette.secondaryRgb})`;
  root.style.setProperty('--apu-accent-secondary', secondaryHex);
}
