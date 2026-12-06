export interface MusicAlarmItem {
  id: string;
  time: string; // "HH:MM" 24-hour
  label: string;
  days: number[]; // 0=Sun ... 6=Sat; empty array = one-time next occurrence
  enabled: boolean;
  fadeDurationSec: 30 | 60 | 120;
  trackId?: string;
  trackTitle?: string;
  playlistId?: string;
  playlistName?: string;
  lastTriggeredKey?: string; // "YYYY-MM-DD HH:MM" to prevent duplicate firing within the same minute
}

const ALARM_STORAGE_KEY = 'apu_music_alarms_v1';

export function loadMusicAlarms(): MusicAlarmItem[] {
  try {
    const raw = localStorage.getItem(ALARM_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MusicAlarmItem[]) : [];
  } catch {
    return [];
  }
}

export function saveMusicAlarms(alarms: MusicAlarmItem[]): void {
  try {
    localStorage.setItem(ALARM_STORAGE_KEY, JSON.stringify(alarms));
  } catch {
    // ignore storage quota errors
  }
}

export function formatAlarmTime12h(hhmm: string): { display: string; period: string } {
  const [hStr, mStr] = hhmm.split(':');
  const h24 = Math.max(0, Math.min(23, Number(hStr) || 0));
  const m = Math.max(0, Math.min(59, Number(mStr) || 0));
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return {
    display: `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
    period,
  };
}

export function getCurrentMinuteKey(date = new Date()): string {
  const y = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const h = String(date.getHours()).padStart(2, '0');
  const mi = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${mo}-${d} ${h}:${mi}`;
}

export function getCurrentHHMM(date = new Date()): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
