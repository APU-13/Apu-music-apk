import { hasNativeAndroidEngine } from './nativeBridge';

const STORAGE_API_BASE_KEY = 'apu_music_api_base_v1';

const DEFAULT_APK_BACKEND =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '') ||
  'https://ais-pre-dudlcuwi2l72xooio2wlbr-468495435279.asia-northeast1.run.app';

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
  };
  if (win.Capacitor?.isNativePlatform?.()) return true;
  if (window.location.protocol === 'capacitor:' || window.location.protocol === 'ionic:') return true;
  if (
    window.location.hostname === 'localhost' &&
    window.location.protocol === 'https:' &&
    !window.location.port
  ) {
    return true;
  }
  return false;
}

export function getConfiguredApiBase(): string {
  if (hasNativeAndroidEngine()) {
    return '';
  }
  try {
    const custom = localStorage.getItem(STORAGE_API_BASE_KEY)?.trim().replace(/\/+$/, '');
    if (custom && /^https?:\/\//i.test(custom)) return custom;
  } catch {
    // ignore
  }
  return isCapacitorNative() ? DEFAULT_APK_BACKEND : '';
}

export function setConfiguredApiBase(url: string): void {
  try {
    const cleaned = url.trim().replace(/\/+$/, '');
    if (!cleaned) {
      localStorage.removeItem(STORAGE_API_BASE_KEY);
    } else {
      localStorage.setItem(STORAGE_API_BASE_KEY, cleaned);
    }
  } catch {
    // ignore
  }
}

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  if (hasNativeAndroidEngine()) {
    return normalized;
  }
  const base = getConfiguredApiBase();
  return base ? `${base}${normalized}` : normalized;
}
