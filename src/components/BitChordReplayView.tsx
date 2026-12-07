import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Disc3,
  Download,
  Flame,
  Pause,
  Play,
  Plus,
  Share2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { ScrobbleEntry, Track } from '../types/music';
import { nativeHaptic } from '../utils/nativeBridge';

type WrappedTimeframe = 'this-month' | 'last-30' | 'this-year' | 'all-time';

interface BitChordReplayViewProps {
  scrobbleHistory: ScrobbleEntry[];
  trackMap: Map<string, Track>;
  currentTrackId: string;
  isPlaying: boolean;
  onPlayTrack: (track: Track, queueList: Track[]) => void;
  onTogglePlay: () => void;
  onBack: () => void;
  onCopySummary: (summaryText: string) => void;
  onOpenArtist?: (artistName: string) => void;
}

const TIMEFRAME_OPTIONS: Array<{ id: WrappedTimeframe; label: string }> = [
  { id: 'this-month', label: 'This Month' },
  { id: 'last-30', label: 'Last 30 Days' },
  { id: 'this-year', label: 'This Year' },
  { id: 'all-time', label: 'All Time' },
];

function toDayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatHourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return '12 AM';
  if (h === 12) return '12 PM';
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

function computeListenerPersona(hourBuckets: number[]): {
  title: string;
  subtitle: string;
  peakHour: number;
} {
  const total = hourBuckets.reduce((s, n) => s + n, 0);
  if (total === 0) {
    return { title: 'Fresh Explorer', subtitle: 'Start playing tracks to reveal your sound clock', peakHour: 20 };
  }
  let peakHour = 0;
  for (let h = 1; h < 24; h++) {
    if (hourBuckets[h] > hourBuckets[peakHour]) peakHour = h;
  }
  const lateNight = hourBuckets[22] + hourBuckets[23] + hourBuckets[0] + hourBuckets[1] + hourBuckets[2] + hourBuckets[3];
  const morning = hourBuckets[5] + hourBuckets[6] + hourBuckets[7] + hourBuckets[8] + hourBuckets[9] + hourBuckets[10];
  const afternoon = hourBuckets[11] + hourBuckets[12] + hourBuckets[13] + hourBuckets[14] + hourBuckets[15] + hourBuckets[16];
  const evening = hourBuckets[17] + hourBuckets[18] + hourBuckets[19] + hourBuckets[20] + hourBuckets[21];

  const maxBucket = Math.max(lateNight, morning, afternoon, evening);
  if (maxBucket === lateNight && lateNight / total >= 0.3) {
    return {
      title: 'Midnight Owl',
      subtitle: `Peak listening around ${formatHourLabel(peakHour)} · After-hours resonance`,
      peakHour,
    };
  }
  if (maxBucket === morning && morning / total >= 0.3) {
    return {
      title: 'Morning Ritualist',
      subtitle: `Peak listening around ${formatHourLabel(peakHour)} · Bright start energy`,
      peakHour,
    };
  }
  if (maxBucket === evening && evening / total >= 0.3) {
    return {
      title: 'Golden Hour Cruiser',
      subtitle: `Peak listening around ${formatHourLabel(peakHour)} · Unwind & sunset grooves`,
      peakHour,
    };
  }
  if (maxBucket === afternoon && afternoon / total >= 0.3) {
    return {
      title: 'Daytime Flow',
      subtitle: `Peak listening around ${formatHourLabel(peakHour)} · Focus & momentum`,
      peakHour,
    };
  }
  return {
    title: 'All-Day Audiophile',
    subtitle: `Balanced rotation with peak at ${formatHourLabel(peakHour)}`,
    peakHour,
  };
}

export const BitChordReplayView: React.FC<BitChordReplayViewProps> = ({
  scrobbleHistory,
  trackMap,
  currentTrackId,
  isPlaying,
  onPlayTrack,
  onTogglePlay,
  onBack,
  onCopySummary,
  onOpenArtist,
}) => {
  const now = new Date();
  const year = now.getFullYear();
  const monthLabel = now.toLocaleString('en-US', { month: 'long' });
  const [timeframe, setTimeframe] = useState<WrappedTimeframe>('this-month');
  const [storyOpen, setStoryOpen] = useState(false);
  const [storySlide, setStorySlide] = useState(0);

  const periodTitle = useMemo(() => {
    if (timeframe === 'this-month') return `${monthLabel} ${year}`;
    if (timeframe === 'last-30') return 'Last 30 Days';
    if (timeframe === 'this-year') return `${year} Replay`;
    return 'All-Time Replay';
  }, [timeframe, monthLabel, year]);

  const filteredHistory = useMemo(() => {
    const nowTs = Date.now();
    const startOfMonth = new Date(year, now.getMonth(), 1).getTime();
    const startOfYear = new Date(year, 0, 1).getTime();
    const last30Cutoff = nowTs - 30 * 24 * 60 * 60 * 1000;

    return scrobbleHistory.filter((entry) => {
      if (timeframe === 'this-month') return entry.playedAt >= startOfMonth;
      if (timeframe === 'last-30') return entry.playedAt >= last30Cutoff;
      if (timeframe === 'this-year') return entry.playedAt >= startOfYear;
      return true;
    });
  }, [scrobbleHistory, timeframe, year, now]);

  // 28-Day Streak & Consistency Heatmap (always computed across recent 28 days of full history)
  const streakData = useMemo(() => {
    const playsByDay = new Map<string, number>();
    for (const entry of scrobbleHistory) {
      const k = toDayKey(entry.playedAt);
      playsByDay.set(k, (playsByDay.get(k) || 0) + 1);
    }

    const today = new Date();
    today.setHours(12, 0, 0, 0);
    const cells: Array<{ key: string; label: string; count: number }> = [];
    let maxDayPlays = 1;
    for (let i = 27; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 24 * 60 * 60 * 1000);
      const key = toDayKey(d.getTime());
      const count = playsByDay.get(key) || 0;
      if (count > maxDayPlays) maxDayPlays = count;
      cells.push({
        key,
        label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        count,
      });
    }

    // Current streak (counting back from today; if today has 0 plays yet, check starting yesterday)
    let currentStreak = 0;
    const todayKey = toDayKey(today.getTime());
    const startOffset = (playsByDay.get(todayKey) || 0) > 0 ? 0 : 1;
    for (let i = startOffset; i < 365; i++) {
      const d = new Date(today.getTime() - i * 24 * 60 * 60 * 1000);
      if ((playsByDay.get(toDayKey(d.getTime())) || 0) > 0) {
        currentStreak++;
      } else {
        break;
      }
    }

    // Longest streak across recorded history
    const activeDaysSorted = Array.from(playsByDay.keys()).sort();
    let longestStreak = 0;
    let running = 0;
    let prevDayTs = -1;
    for (const dayKey of activeDaysSorted) {
      const ts = new Date(`${dayKey}T12:00:00`).getTime();
      if (prevDayTs > 0 && Math.round((ts - prevDayTs) / (24 * 60 * 60 * 1000)) === 1) {
        running += 1;
      } else {
        running = 1;
      }
      if (running > longestStreak) longestStreak = running;
      prevDayTs = ts;
    }

    const activeDaysLast28 = cells.filter((c) => c.count > 0).length;

    return {
      cells,
      maxDayPlays,
      currentStreak,
      longestStreak: Math.max(longestStreak, currentStreak),
      activeDaysLast28,
    };
  }, [scrobbleHistory]);

  const stats = useMemo(() => {
    const artistCount = new Map<string, { name: string; count: number; coverUrl: string }>();
    const songCount = new Map<string, { entry: ScrobbleEntry; count: number; track?: Track }>();
    const albumCount = new Map<string, { album: string; artist: string; count: number; coverUrl: string }>();
    const hourBuckets = new Array<number>(24).fill(0);
    let totalSec = 0;

    for (const entry of filteredHistory) {
      const tr = trackMap.get(entry.trackId);
      totalSec += tr?.duration || 210;

      const hr = new Date(entry.playedAt).getHours();
      if (hr >= 0 && hr < 24) hourBuckets[hr] += 1;

      const artistKey = entry.artist.trim().toLowerCase();
      const prevA = artistCount.get(artistKey);
      if (prevA) prevA.count += 1;
      else artistCount.set(artistKey, { name: entry.artist, count: 1, coverUrl: entry.coverUrl });

      const prevS = songCount.get(entry.trackId);
      if (prevS) prevS.count += 1;
      else songCount.set(entry.trackId, { entry, count: 1, track: tr });

      if (entry.album && entry.album !== 'YouTube Music') {
        const albKey = `${entry.album.toLowerCase()}__${artistKey}`;
        const prevAlb = albumCount.get(albKey);
        if (prevAlb) prevAlb.count += 1;
        else
          albumCount.set(albKey, {
            album: entry.album,
            artist: entry.artist,
            count: 1,
            coverUrl: entry.coverUrl,
          });
      }
    }

    const topArtists = Array.from(artistCount.values()).sort((a, b) => b.count - a.count);
    const topSongs = Array.from(songCount.values()).sort((a, b) => b.count - a.count);
    const topAlbums = Array.from(albumCount.values()).sort((a, b) => b.count - a.count);
    const maxHourPlays = Math.max(1, ...hourBuckets);
    const persona = computeListenerPersona(hourBuckets);

    return {
      totalMinutes: Math.max(0, Math.round(totalSec / 60)),
      totalPlays: filteredHistory.length,
      uniqueArtists: artistCount.size,
      topArtists: topArtists.slice(0, 6),
      topSongs: topSongs.slice(0, 10),
      topAlbums: topAlbums.slice(0, 6),
      hourBuckets,
      maxHourPlays,
      persona,
    };
  }, [filteredHistory, trackMap]);

  const playableTopTracks = useMemo(
    () => stats.topSongs.map((s) => s.track).filter((t): t is Track => Boolean(t)),
    [stats.topSongs]
  );

  useEffect(() => {
    if (!storyOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setStoryOpen(false);
      else if (e.key === 'ArrowRight') setStorySlide((s) => Math.min(3, s + 1));
      else if (e.key === 'ArrowLeft') setStorySlide((s) => Math.max(0, s - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [storyOpen]);

  const handleShare = () => {
    const topArtist = stats.topArtists[0]?.name || 'Various Artists';
    const topSong = stats.topSongs[0]?.entry.title || '—';
    const summary = `APU Music ${periodTitle} · ${stats.totalMinutes} mins listened · ${stats.totalPlays} plays · ${streakData.currentStreak}d streak · Persona: ${stats.persona.title} · #1 Artist: ${topArtist} · #1 Song: ${topSong}`;
    onCopySummary(summary);
  };

  const handleDownloadWrappedPoster = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 1080, 1920);
    grad.addColorStop(0, '#5a0e29');
    grad.addColorStop(0.42, '#141418');
    grad.addColorStop(1, '#050507');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1920);

    ctx.fillStyle = '#fa2d48';
    ctx.font = '700 34px system-ui, sans-serif';
    ctx.fillText(`APU MUSIC WRAPPED · ${periodTitle.toUpperCase()}`, 96, 170);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 82px system-ui, sans-serif';
    ctx.fillText(stats.persona.title, 96, 286);
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.font = '500 30px system-ui, sans-serif';
    ctx.fillText(stats.persona.subtitle.slice(0, 48), 96, 348);

    const statItems = [
      { label: 'MINUTES LISTENED', val: String(stats.totalMinutes) },
      { label: 'TOTAL PLAYS', val: String(stats.totalPlays) },
      { label: 'STREAK / ARTISTS', val: `${streakData.currentStreak}d · ${stats.uniqueArtists}` },
    ];
    statItems.forEach((item, i) => {
      const y = 440 + i * 185;
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.beginPath();
      ctx.roundRect(96, y, 888, 150, 34);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.font = '700 24px system-ui, sans-serif';
      ctx.fillText(item.label, 144, y + 54);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 58px system-ui, sans-serif';
      ctx.fillText(item.val, 144, y + 122);
    });

    const topArtist = stats.topArtists[0]?.name || '—';
    const topSong = stats.topSongs[0]?.entry.title || '—';
    ctx.fillStyle = 'rgba(250,45,72,0.18)';
    ctx.beginPath();
    ctx.roundRect(96, 1050, 888, 430, 40);
    ctx.fill();

    ctx.fillStyle = '#ff6b81';
    ctx.font = '700 26px system-ui, sans-serif';
    ctx.fillText('#1 TOP ARTIST', 144, 1130);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 54px system-ui, sans-serif';
    ctx.fillText(topArtist.slice(0, 24), 144, 1205);

    ctx.fillStyle = '#ff6b81';
    ctx.font = '700 26px system-ui, sans-serif';
    ctx.fillText('#1 TOP SONG', 144, 1315);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 46px system-ui, sans-serif';
    ctx.fillText(topSong.slice(0, 26), 144, 1390);

    ctx.fillStyle = 'rgba(255,255,255,0.52)';
    ctx.font = '600 28px system-ui, sans-serif';
    ctx.fillText('APU Music · Personal Listening Insights', 96, 1810);

    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `APU_Music_Wrapped_${periodTitle.replace(/\s+/g, '_')}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      onCopySummary(`Saved APU Music ${periodTitle} Story PNG!`);
    }, 'image/png');
  };

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[40px] px-3.5 rounded-xl bg-zinc-200/80 dark:bg-[#1c1c1e] text-xs font-semibold inline-flex items-center gap-2 hover:bg-zinc-300 dark:hover:bg-[#2c2c2e] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        {stats.totalPlays > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                nativeHaptic('medium');
                setStorySlide(0);
                setStoryOpen(true);
              }}
              className="min-h-[40px] px-4 rounded-xl bg-[#fa2d48] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#e11d38] transition-colors whitespace-nowrap shadow-sm"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Play Story
            </button>
            <button
              type="button"
              onClick={handleDownloadWrappedPoster}
              className="min-h-[40px] px-3.5 rounded-xl bg-zinc-200/85 dark:bg-white/10 hover:bg-zinc-300 dark:hover:bg-white/15 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Story PNG
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="min-h-[40px] px-3.5 rounded-xl bg-zinc-200/85 dark:bg-white/10 hover:bg-zinc-300 dark:hover:bg-white/15 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share
            </button>
          </div>
        )}
      </div>

      {/* Timeframe Segmented Control */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-zinc-200/75 dark:bg-[#1c1c1e] border border-zinc-200/80 dark:border-white/[0.08]">
        {TIMEFRAME_OPTIONS.map((opt) => {
          const active = timeframe === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                nativeHaptic('tick');
                setTimeframe(opt.id);
              }}
              className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
                active
                  ? 'bg-white dark:bg-white text-black shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Hero Wrapped Banner */}
      <section
        className="rounded-3xl p-6 sm:p-8 border border-zinc-200/80 dark:border-white/[0.08] overflow-hidden relative"
        style={{
          background:
            'linear-gradient(135deg, rgba(250, 45, 72, 0.28) 0%, rgba(18, 18, 22, 0.94) 68%)',
        }}
      >
        <p className="text-xs font-semibold text-[#ff6d82]">
          {periodTitle} · {stats.persona.title}
        </p>
        <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-white mt-1">
          Your Listening Insights
        </h1>
        <p className="text-sm text-zinc-300 mt-1.5 max-w-xl">{stats.persona.subtitle}</p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6">
          <div className="rounded-2xl bg-white/[0.07] border border-white/10 p-3.5">
            <p className="text-2xl sm:text-3xl font-display font-bold font-mono tabular-nums text-white">
              {stats.totalMinutes}
            </p>
            <p className="text-xs text-zinc-300 mt-0.5">Minutes</p>
          </div>
          <div className="rounded-2xl bg-white/[0.07] border border-white/10 p-3.5">
            <p className="text-2xl sm:text-3xl font-display font-bold font-mono tabular-nums text-white">
              {stats.totalPlays}
            </p>
            <p className="text-xs text-zinc-300 mt-0.5">Plays</p>
          </div>
          <div className="rounded-2xl bg-white/[0.07] border border-white/10 p-3.5">
            <p className="text-2xl sm:text-3xl font-display font-bold font-mono tabular-nums text-white">
              {stats.uniqueArtists}
            </p>
            <p className="text-xs text-zinc-300 mt-0.5">Artists</p>
          </div>
          <div className="rounded-2xl bg-white/[0.07] border border-white/10 p-3.5">
            <p className="text-2xl sm:text-3xl font-display font-bold font-mono tabular-nums text-[#ff6d82] inline-flex items-center gap-1.5">
              <Flame className="w-5 h-5 shrink-0" />
              {streakData.currentStreak}d
            </p>
            <p className="text-xs text-zinc-300 mt-0.5">
              Streak · Best {streakData.longestStreak}d
            </p>
          </div>
        </div>
      </section>

      {/* Insights Row: 28-Day Streak Heatmap + 24-Hour Listening Clock */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 28-Day Streak Heatmap */}
        <section className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-bold tracking-tight">28-Day Consistency</h2>
              <p className="text-xs text-zinc-500 dark:text-[#8e8e93] mt-0.5">
                {streakData.activeDaysLast28} active days · Best streak {streakData.longestStreak}{' '}
                {streakData.longestStreak === 1 ? 'day' : 'days'}
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums font-bold text-[#fa2d48]">
              {streakData.currentStreak}d active
            </span>
          </div>

          <div className="grid grid-cols-7 gap-2">
            {streakData.cells.map((cell) => {
              const ratio = cell.count / streakData.maxDayPlays;
              const toneClass =
                cell.count === 0
                  ? 'bg-zinc-200/70 dark:bg-white/[0.06]'
                  : ratio < 0.34
                  ? 'bg-[#fa2d48]/30'
                  : ratio < 0.67
                  ? 'bg-[#fa2d48]/60'
                  : 'bg-[#fa2d48]';
              return (
                <div
                  key={cell.key}
                  title={`${cell.label}: ${cell.count} ${cell.count === 1 ? 'play' : 'plays'}`}
                  className={`aspect-square rounded-lg ${toneClass} transition-colors flex items-center justify-center`}
                >
                  {cell.count > 0 && (
                    <span className="text-[10px] font-mono tabular-nums font-bold text-white/95">
                      {cell.count}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-[#8e8e93]">
            <span>4 weeks ago</span>
            <span>Today</span>
          </div>
        </section>

        {/* 24-Hour Listening Clock */}
        <section className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-bold tracking-tight">24-Hour Sound Clock</h2>
              <p className="text-xs text-zinc-500 dark:text-[#8e8e93] mt-0.5">
                Persona: {stats.persona.title} · Peak {formatHourLabel(stats.persona.peakHour)}
              </p>
            </div>
            <Clock className="w-4 h-4 text-[#fa2d48] shrink-0 mt-0.5" />
          </div>

          <div className="h-32 flex items-end gap-1 pt-2">
            {stats.hourBuckets.map((count, hour) => {
              const pct = count === 0 ? 6 : Math.max(14, Math.round((count / stats.maxHourPlays) * 100));
              const isPeak = count > 0 && hour === stats.persona.peakHour;
              return (
                <div
                  key={hour}
                  title={`${formatHourLabel(hour)}: ${count} ${count === 1 ? 'play' : 'plays'}`}
                  className="flex-1 h-full flex items-end"
                >
                  <div
                    className={`w-full rounded-t-sm transition-all ${
                      isPeak
                        ? 'bg-[#fa2d48]'
                        : count > 0
                        ? 'bg-[#fa2d48]/55 dark:bg-[#fa2d48]/60'
                        : 'bg-zinc-200 dark:bg-white/[0.07]'
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-500 dark:text-[#8e8e93]">
            <span>12a</span>
            <span>6a</span>
            <span>12p</span>
            <span>6p</span>
            <span>11p</span>
          </div>
        </section>
      </div>

      {stats.totalPlays === 0 ? (
        <div className="rounded-3xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-10 text-center space-y-2">
          <Disc3 className="w-8 h-8 text-zinc-400 mx-auto" />
          <p className="font-display font-semibold">No plays recorded in {periodTitle}</p>
          <p className="text-sm text-zinc-500 dark:text-[#8e8e93]">
            Play tracks across Home, Explore, or Search — or switch timeframe to All Time.
          </p>
        </div>
      ) : (
        <>
          {/* Top Artists (Tappable -> Artist Page) */}
          {stats.topArtists.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-baseline justify-between">
                <h2 className="text-xl font-display font-bold tracking-tight">Top Artists</h2>
                <span className="text-xs text-zinc-500 dark:text-[#8e8e93]">Tap to open artist</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                {stats.topArtists.map((artist, idx) => (
                  <button
                    key={artist.name}
                    type="button"
                    onClick={() => {
                      if (!onOpenArtist) return;
                      nativeHaptic('light');
                      onOpenArtist(artist.name);
                    }}
                    className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-zinc-200/80 dark:border-white/[0.08] hover:border-[#fa2d48]/50 p-4 flex flex-col items-center text-center space-y-2.5 transition-colors"
                  >
                    <div className="relative">
                      <img
                        src={artist.coverUrl}
                        alt={artist.name}
                        referrerPolicy="no-referrer"
                        className="w-20 h-20 rounded-full object-cover bg-zinc-900"
                      />
                      <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[#fa2d48] text-white text-[11px] font-mono font-bold flex items-center justify-center shadow">
                        {idx + 1}
                      </span>
                    </div>
                    <div className="min-w-0 w-full">
                      <p className="text-sm font-semibold truncate">{artist.name}</p>
                      <p className="text-xs text-zinc-500 dark:text-[#8e8e93] font-mono tabular-nums">
                        {artist.count} {artist.count === 1 ? 'play' : 'plays'}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Top Songs */}
          {stats.topSongs.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-xl font-display font-bold tracking-tight">Top Songs</h2>
              <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0d0d0f] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
                {stats.topSongs.map(({ entry, count, track }, idx) => {
                  const active = entry.trackId === currentTrackId;
                  return (
                    <button
                      key={entry.trackId}
                      type="button"
                      onClick={() => {
                        if (!track) return;
                        if (active) onTogglePlay();
                        else onPlayTrack(track, playableTopTracks);
                      }}
                      className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors ${
                        active ? 'bg-[#fa2d48]/10' : 'hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      <span className="w-6 text-center text-sm font-mono font-bold tabular-nums text-[#fa2d48] shrink-0">
                        {idx + 1}
                      </span>
                      <div className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                        <img
                          src={entry.coverUrl}
                          alt={entry.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        {active && (
                          <div className="absolute inset-0 bg-black/45 flex items-center justify-center text-white">
                            {isPlaying ? (
                              <Pause className="w-4 h-4 fill-current" />
                            ) : (
                              <Play className="w-4 h-4 fill-current" />
                            )}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className={`text-sm font-semibold truncate ${active ? 'text-[#fa2d48]' : ''}`}>
                          {entry.title}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-[#8e8e93] truncate">
                          {entry.artist}
                        </p>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-zinc-400 shrink-0">
                        {count} {count === 1 ? 'play' : 'plays'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      {/* Interactive 4-Slide Wrapped Story Modal */}
      {storyOpen && stats.totalPlays > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Monthly Wrapped Story"
          className="fixed inset-0 z-[80] bg-black/90 backdrop-blur-xl flex items-center justify-center p-4"
          onClick={() => setStoryOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-sm aspect-[9/16] max-h-[88vh] rounded-3xl overflow-hidden border border-white/15 shadow-2xl flex flex-col justify-between p-6 text-white"
            style={{
              background:
                storySlide === 0
                  ? 'linear-gradient(160deg, #6b0f2a 0%, #141418 58%, #070709 100%)'
                  : storySlide === 1
                  ? 'linear-gradient(160deg, #1b2845 0%, #14141a 60%, #070709 100%)'
                  : storySlide === 2
                  ? 'linear-gradient(160deg, #4b1530 0%, #151218 58%, #070709 100%)'
                  : 'linear-gradient(160deg, #3c0d1f 0%, #111114 55%, #050507 100%)',
            }}
          >
            {/* Top Story Progress Bars & Close */}
            <div className="space-y-3 relative z-10">
              <div className="grid grid-cols-4 gap-1.5">
                {[0, 1, 2, 3].map((idx) => (
                  <button
                    key={idx}
                    type="button"
                    aria-label={`Go to slide ${idx + 1}`}
                    onClick={() => setStorySlide(idx)}
                    className="h-1 rounded-full bg-white/20 overflow-hidden"
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        idx <= storySlide ? 'w-full bg-white' : 'w-0'
                      }`}
                    />
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white/75">
                  APU Music · {periodTitle}
                </span>
                <button
                  type="button"
                  onClick={() => setStoryOpen(false)}
                  className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
                  aria-label="Close Wrapped Story"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Slide Body */}
            <div className="relative z-10 flex-1 flex flex-col justify-center py-6 space-y-5">
              {storySlide === 0 && (
                <div className="space-y-4">
                  <p className="text-xs font-semibold uppercase tracking-widest text-[#ff6d82]">
                    Your Listening Volume
                  </p>
                  <p className="text-6xl font-display font-bold font-mono tabular-nums tracking-tight">
                    {stats.totalMinutes}
                  </p>
                  <p className="text-lg font-display font-semibold text-white/90">
                    minutes soundtracked in {periodTitle}.
                  </p>
                  <p className="text-sm text-white/65">
                    {stats.totalPlays} plays across {stats.uniqueArtists} artists ·{' '}
                    {streakData.currentStreak}d active streak
                  </p>
                </div>
              )}

              {storySlide === 1 && (
                <div className="space-y-4">
                  <p className="text-xs font-semibold uppercase tracking-widest text-sky-300">
                    Your Sound Persona
                  </p>
                  <p className="text-4xl font-display font-bold tracking-tight">
                    {stats.persona.title}
                  </p>
                  <p className="text-sm text-white/75">{stats.persona.subtitle}</p>
                  <div className="h-24 flex items-end gap-1 pt-4">
                    {stats.hourBuckets.map((count, hr) => {
                      const pct =
                        count === 0 ? 8 : Math.max(16, Math.round((count / stats.maxHourPlays) * 100));
                      return (
                        <div
                          key={hr}
                          className={`flex-1 rounded-t-sm ${
                            hr === stats.persona.peakHour
                              ? 'bg-[#fa2d48]'
                              : count > 0
                              ? 'bg-white/60'
                              : 'bg-white/15'
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {storySlide === 2 && stats.topArtists[0] && (
                <div className="flex flex-col items-center text-center space-y-4">
                  <p className="text-xs font-semibold uppercase tracking-widest text-[#ff6d82]">
                    #1 Top Artist
                  </p>
                  <img
                    src={stats.topArtists[0].coverUrl}
                    alt={stats.topArtists[0].name}
                    referrerPolicy="no-referrer"
                    className="w-40 h-40 rounded-full object-cover shadow-2xl border-2 border-white/20"
                  />
                  <p className="text-3xl font-display font-bold tracking-tight">
                    {stats.topArtists[0].name}
                  </p>
                  <p className="text-sm font-mono tabular-nums text-white/70">
                    {stats.topArtists[0].count} plays in {periodTitle}
                  </p>
                  {onOpenArtist && (
                    <button
                      type="button"
                      onClick={() => {
                        setStoryOpen(false);
                        onOpenArtist(stats.topArtists[0].name);
                      }}
                      className="min-h-[40px] px-4 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold"
                    >
                      Open Artist Page
                    </button>
                  )}
                </div>
              )}

              {storySlide === 3 && (
                <div className="space-y-4">
                  <p className="text-xs font-semibold uppercase tracking-widest text-[#ff6d82]">
                    Your Top Rotation
                  </p>
                  <div className="space-y-2.5">
                    {stats.topSongs.slice(0, 5).map(({ entry, count }, i) => (
                      <div key={entry.trackId} className="flex items-center gap-3">
                        <span className="w-5 text-sm font-mono tabular-nums font-bold text-[#ff6d82]">
                          {i + 1}
                        </span>
                        <img
                          src={entry.coverUrl}
                          alt={entry.title}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold truncate">{entry.title}</p>
                          <p className="text-xs text-white/60 truncate">{entry.artist}</p>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-white/55">{count}×</span>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadWrappedPoster}
                    className="w-full min-h-[44px] rounded-2xl bg-[#fa2d48] hover:bg-[#e11d38] text-white text-xs font-bold inline-flex items-center justify-center gap-2 mt-2"
                  >
                    <Download className="w-4 h-4" />
                    Save HD Wrapped PNG
                  </button>
                </div>
              )}
            </div>

            {/* Bottom Prev / Next Story Controls */}
            <div className="relative z-10 flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                disabled={storySlide === 0}
                onClick={() => setStorySlide((s) => Math.max(0, s - 1))}
                className="min-h-[44px] px-3.5 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-30 text-xs font-semibold inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-4 h-4" />
                Prev
              </button>
              <span className="text-xs font-mono tabular-nums text-white/60">
                {storySlide + 1} / 4
              </span>
              {storySlide < 3 ? (
                <button
                  type="button"
                  onClick={() => setStorySlide((s) => Math.min(3, s + 1))}
                  className="min-h-[44px] px-3.5 rounded-xl bg-white text-black text-xs font-bold inline-flex items-center gap-1"
                >
                  Next
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setStoryOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl bg-white text-black text-xs font-bold"
                >
                  Done
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface BitChordHistoryViewProps {
  scrobbleHistory: ScrobbleEntry[];
  trackMap: Map<string, Track>;
  savedTrackIds: Set<string>;
  currentTrackId: string;
  isPlaying: boolean;
  onPlayTrack: (track: Track, queueList: Track[]) => void;
  onTogglePlay: () => void;
  onAddToLibrary: (track: Track) => void;
  onClearHistory: () => void;
  onBack: () => void;
}

export const BitChordHistoryView: React.FC<BitChordHistoryViewProps> = ({
  scrobbleHistory,
  trackMap,
  savedTrackIds,
  currentTrackId,
  isPlaying,
  onPlayTrack,
  onTogglePlay,
  onAddToLibrary,
  onClearHistory,
  onBack,
}) => {
  const [filterText, setFilterText] = useState('');

  const filtered = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return scrobbleHistory;
    return scrobbleHistory.filter(
      (e) => e.title.toLowerCase().includes(q) || e.artist.toLowerCase().includes(q)
    );
  }, [scrobbleHistory, filterText]);

  const queueTracks = useMemo(
    () =>
      filtered
        .map((e) => trackMap.get(e.trackId))
        .filter((t): t is Track => Boolean(t)),
    [filtered, trackMap]
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[40px] px-3.5 rounded-xl bg-zinc-200/80 dark:bg-[#1c1c1e] text-xs font-semibold inline-flex items-center gap-2 hover:bg-zinc-300 dark:hover:bg-[#2c2c2e] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Library
        </button>

        {scrobbleHistory.length > 0 && (
          <button
            type="button"
            onClick={onClearHistory}
            className="min-h-[40px] px-3.5 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-semibold text-zinc-500 hover:text-[#fa2d48] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear History
          </button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-display font-bold tracking-tight">Listening History</h1>
          <p className="text-sm text-zinc-500 dark:text-[#8e8e93] mt-1">
            {scrobbleHistory.length} recently played tracks
          </p>
        </div>

        <input
          type="search"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder="Filter history..."
          className="h-10 px-3.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] text-sm w-full sm:w-64 focus:outline-none focus:border-[#fa2d48]"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-10 text-center space-y-2">
          <Clock className="w-8 h-8 text-zinc-400 mx-auto" />
          <p className="font-display font-semibold">No history yet</p>
          <p className="text-sm text-zinc-500 dark:text-[#8e8e93]">
            Songs you play will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0d0d0f] divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
          {filtered.map((entry) => {
            const tr = trackMap.get(entry.trackId);
            const active = entry.trackId === currentTrackId;
            const isSaved = savedTrackIds.has(entry.trackId);
            const timeLabel = new Date(entry.playedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            });

            return (
              <div
                key={entry.id}
                className={`flex items-center gap-3 px-3.5 py-2.5 ${
                  active ? 'bg-[#fa2d48]/10' : 'hover:bg-zinc-100/70 dark:hover:bg-white/[0.04]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (!tr) return;
                    if (active) onTogglePlay();
                    else onPlayTrack(tr, queueTracks);
                  }}
                  className="flex-1 min-w-0 flex items-center gap-3 text-left"
                >
                  <div className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                    <img
                      src={entry.coverUrl}
                      alt={entry.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    {active && (
                      <div className="absolute inset-0 bg-black/45 flex items-center justify-center text-white">
                        {isPlaying ? (
                          <Pause className="w-4 h-4 fill-current" />
                        ) : (
                          <Play className="w-4 h-4 fill-current" />
                        )}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm font-semibold truncate ${active ? 'text-[#fa2d48]' : ''}`}>
                      {entry.title}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-[#8e8e93] truncate">
                      {entry.artist} · {timeLabel}
                    </p>
                  </div>
                </button>
                {tr && (
                  <button
                    type="button"
                    onClick={() => onAddToLibrary(tr)}
                    className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg ${
                      isSaved ? 'text-emerald-500' : 'text-zinc-400 hover:text-[#fa2d48]'
                    }`}
                    aria-label={`Save ${entry.title} to library`}
                  >
                    {isSaved ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
