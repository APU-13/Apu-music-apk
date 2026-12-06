import React, { useState } from 'react';
import { AlarmClock, Bell, Music2, Play, Plus, Trash2, Volume2, X } from 'lucide-react';
import type { Track, UserPlaylist } from '../types/music';
import {
  formatAlarmTime12h,
  type MusicAlarmItem,
} from '../services/musicAlarm';
import { nativeHaptic } from '../utils/nativeBridge';

interface MusicAlarmModalProps {
  isOpen: boolean;
  alarms: MusicAlarmItem[];
  tracks: Track[];
  playlists: UserPlaylist[];
  onSaveAlarms: (alarms: MusicAlarmItem[]) => void;
  onTestWakeFade: (alarm: MusicAlarmItem) => void;
  onClose: () => void;
}

const DAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const FADE_OPTIONS: Array<30 | 60 | 120> = [30, 60, 120];

export const MusicAlarmModal: React.FC<MusicAlarmModalProps> = ({
  isOpen,
  alarms,
  tracks,
  playlists,
  onSaveAlarms,
  onTestWakeFade,
  onClose,
}) => {
  const [time, setTime] = useState('07:00');
  const [label, setLabel] = useState('Morning Wake-Up');
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [fadeDurationSec, setFadeDurationSec] = useState<30 | 60 | 120>(60);
  const [selectedSource, setSelectedSource] = useState<string>(
    tracks[0] ? `track:${tracks[0].id}` : ''
  );

  if (!isOpen) return null;

  const toggleDay = (d: number) => {
    setDays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b)
    );
  };

  const handleAddAlarm = (e: React.FormEvent) => {
    e.preventDefault();
    nativeHaptic('medium');
    let trackId: string | undefined;
    let trackTitle: string | undefined;
    let playlistId: string | undefined;
    let playlistName: string | undefined;

    if (selectedSource.startsWith('playlist:')) {
      const pid = selectedSource.slice('playlist:'.length);
      const pl = playlists.find((p) => p.id === pid);
      if (pl) {
        playlistId = pl.id;
        playlistName = pl.name;
      }
    } else if (selectedSource.startsWith('track:')) {
      const tid = selectedSource.slice('track:'.length);
      const t = tracks.find((tr) => tr.id === tid);
      if (t) {
        trackId = t.id;
        trackTitle = `${t.title} · ${t.artist}`;
      }
    } else if (tracks[0]) {
      trackId = tracks[0].id;
      trackTitle = `${tracks[0].title} · ${tracks[0].artist}`;
    }

    const next: MusicAlarmItem = {
      id: `alarm-${Date.now()}`,
      time,
      label: label.trim() || 'Music Alarm',
      days,
      enabled: true,
      fadeDurationSec,
      trackId,
      trackTitle,
      playlistId,
      playlistName,
    };

    onSaveAlarms([next, ...alarms]);
  };

  const handleToggleAlarm = (id: string) => {
    nativeHaptic('light');
    onSaveAlarms(alarms.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a)));
  };

  const handleDeleteAlarm = (id: string) => {
    nativeHaptic('light');
    onSaveAlarms(alarms.filter((a) => a.id !== id));
  };

  return (
    <div
      className="fixed inset-0 z-[88] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#131318] border border-white/15 text-white p-5 space-y-5 shadow-2xl max-h-[90dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/18 text-amber-400 flex items-center justify-center">
              <AlarmClock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base">Music Alarm &amp; Smart Fade</h2>
              <p className="text-[11px] text-white/60">Wake up gently to your favorite song or playlist</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close music alarm"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Create New Music Alarm Form */}
        <form
          onSubmit={handleAddAlarm}
          className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 space-y-3.5"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-white/60 mb-1">Wake-Up Time</label>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                required
                className="w-full h-11 px-3 rounded-xl bg-black/40 border border-white/15 font-mono text-base font-bold text-white focus:outline-none focus:border-[#fa243c]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-white/60 mb-1">Alarm Label</label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                maxLength={40}
                placeholder="Morning Chill"
                className="w-full h-11 px-3 rounded-xl bg-black/40 border border-white/15 text-xs text-white focus:outline-none focus:border-[#fa243c]"
              />
            </div>
          </div>

          {/* Repeat Days */}
          <div className="space-y-1.5">
            <span className="block text-[11px] font-medium text-white/60">
              Repeat Days {days.length === 0 ? '(Once)' : ''}
            </span>
            <div className="grid grid-cols-7 gap-1.5">
              {DAY_LABELS.map((dLabel, idx) => {
                const active = days.includes(idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => toggleDay(idx)}
                    className={`h-9 rounded-xl text-xs font-bold transition-colors ${
                      active
                        ? 'apu-accent-bg text-white'
                        : 'bg-white/[0.06] text-white/65 hover:text-white'
                    }`}
                  >
                    {dLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Wake-Up Soundtrack Picker */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-white/60">Wake-Up Soundtrack</label>
            <select
              value={selectedSource}
              onChange={(e) => setSelectedSource(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-black/50 border border-white/15 text-xs text-white focus:outline-none focus:border-[#fa243c]"
            >
              {playlists.length > 0 && (
                <optgroup label="Your Playlists">
                  {playlists.map((pl) => (
                    <option key={pl.id} value={`playlist:${pl.id}`}>
                      Playlist: {pl.name} ({pl.trackIds.length} songs)
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Songs">
                {tracks.slice(0, 35).map((t) => (
                  <option key={t.id} value={`track:${t.id}`}>
                    {t.title} — {t.artist}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          {/* Smart Wake-Up Fade Duration */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-xs text-white/75 inline-flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-amber-400" />
              Gentle Fade-In
            </span>
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-black/40 border border-white/10">
              {FADE_OPTIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setFadeDurationSec(sec)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    fadeDurationSec === sec
                      ? 'bg-white text-black'
                      : 'text-white/65 hover:text-white'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="w-full h-11 rounded-xl apu-accent-bg text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition-transform"
          >
            <Plus className="w-4 h-4" />
            Save Music Alarm
          </button>
        </form>

        {/* Active Alarms List */}
        <div className="space-y-2.5">
          <p className="text-xs font-semibold text-white/65">
            Scheduled Alarms ({alarms.length})
          </p>
          {alarms.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-center space-y-1">
              <Bell className="w-6 h-6 text-white/35 mx-auto" />
              <p className="text-xs text-white/60">No music alarms yet. Create one above to wake up smoothly.</p>
            </div>
          ) : (
            alarms.map((alarm) => {
              const { display, period } = formatAlarmTime12h(alarm.time);
              return (
                <div
                  key={alarm.id}
                  className={`rounded-2xl p-3.5 border flex items-center justify-between gap-3 transition-colors ${
                    alarm.enabled
                      ? 'border-white/15 bg-white/[0.06]'
                      : 'border-white/8 bg-white/[0.02] opacity-60'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-mono font-bold text-xl tabular-nums">{display}</span>
                      <span className="text-xs font-semibold text-white/65">{period}</span>
                      <span className="text-xs text-white/55 truncate ml-1">· {alarm.label}</span>
                    </div>
                    <p className="text-[11px] text-white/60 truncate mt-0.5 flex items-center gap-1">
                      <Music2 className="w-3 h-3 text-[#fa243c] shrink-0" />
                      <span className="truncate">
                        {alarm.playlistName
                          ? `Playlist: ${alarm.playlistName}`
                          : alarm.trackTitle || 'Default Song'}
                        {' · '}Fade {alarm.fadeDurationSec}s
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onTestWakeFade(alarm)}
                      title="Test wake-up fade now"
                      aria-label="Test wake-up fade"
                      className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={alarm.enabled}
                      onClick={() => handleToggleAlarm(alarm.id)}
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors ${
                        alarm.enabled ? 'apu-accent-bg' : 'bg-white/20'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                          alarm.enabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAlarm(alarm.id)}
                      aria-label="Delete alarm"
                      className="w-8 h-8 rounded-xl hover:bg-white/10 text-white/55 hover:text-rose-400 flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
