import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Disc3,
  Download,
  Pause,
  Play,
  Plus,
  Share2,
  Trash2,
} from 'lucide-react';
import type { ScrobbleEntry, Track } from '../types/music';

interface BitChordReplayViewProps {
  scrobbleHistory: ScrobbleEntry[];
  trackMap: Map<string, Track>;
  currentTrackId: string;
  isPlaying: boolean;
  onPlayTrack: (track: Track, queueList: Track[]) => void;
  onTogglePlay: () => void;
  onBack: () => void;
  onCopySummary: (summaryText: string) => void;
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
}) => {
  const year = new Date().getFullYear();

  const stats = useMemo(() => {
    const artistCount = new Map<string, { name: string; count: number; coverUrl: string }>();
    const songCount = new Map<string, { entry: ScrobbleEntry; count: number; track?: Track }>();
    const albumCount = new Map<string, { album: string; artist: string; count: number; coverUrl: string }>();
    let totalSec = 0;

    for (const entry of scrobbleHistory) {
      const tr = trackMap.get(entry.trackId);
      totalSec += tr?.duration || 210;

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

    return {
      totalMinutes: Math.max(0, Math.round(totalSec / 60)),
      totalPlays: scrobbleHistory.length,
      uniqueArtists: artistCount.size,
      topArtists: topArtists.slice(0, 6),
      topSongs: topSongs.slice(0, 10),
      topAlbums: topAlbums.slice(0, 6),
    };
  }, [scrobbleHistory, trackMap]);

  const playableTopTracks = useMemo(
    () => stats.topSongs.map((s) => s.track).filter((t): t is Track => Boolean(t)),
    [stats.topSongs]
  );

  const handleShare = () => {
    const topArtist = stats.topArtists[0]?.name || 'Various Artists';
    const topSong = stats.topSongs[0]?.entry.title || '—';
    const summary = `APU Music Replay ${year} · ${stats.totalMinutes} mins listened · ${stats.totalPlays} plays across ${stats.uniqueArtists} artists · #1 Artist: ${topArtist} · #1 Song: ${topSong}`;
    onCopySummary(summary);
  };

  const handleDownloadWrappedPoster = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 1080, 1920);
    grad.addColorStop(0, '#4c0f24');
    grad.addColorStop(0.45, '#121216');
    grad.addColorStop(1, '#050507');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1920);

    ctx.fillStyle = '#fa2d48';
    ctx.font = '700 36px system-ui, sans-serif';
    ctx.fillText(`APU MUSIC WRAPPED · ${year}`, 96, 180);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 84px system-ui, sans-serif';
    ctx.fillText('Your Sound', 96, 300);
    ctx.fillText('In Review.', 96, 396);

    // Big stat cards
    const statItems = [
      { label: 'MINUTES LISTENED', val: String(stats.totalMinutes) },
      { label: 'TOTAL PLAYS', val: String(stats.totalPlays) },
      { label: 'UNIQUE ARTISTS', val: String(stats.uniqueArtists) },
    ];
    statItems.forEach((item, i) => {
      const y = 510 + i * 190;
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.beginPath();
      ctx.roundRect(96, y, 888, 156, 36);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.font = '700 24px system-ui, sans-serif';
      ctx.fillText(item.label, 144, y + 58);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 62px system-ui, sans-serif';
      ctx.fillText(item.val, 144, y + 128);
    });

    // Top Artist & Song
    const topArtist = stats.topArtists[0]?.name || '—';
    const topSong = stats.topSongs[0]?.entry.title || '—';
    ctx.fillStyle = 'rgba(250,45,72,0.18)';
    ctx.beginPath();
    ctx.roundRect(96, 1130, 888, 420, 40);
    ctx.fill();

    ctx.fillStyle = '#ff6b81';
    ctx.font = '700 26px system-ui, sans-serif';
    ctx.fillText('#1 TOP ARTIST', 144, 1210);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 54px system-ui, sans-serif';
    ctx.fillText(topArtist.slice(0, 24), 144, 1285);

    ctx.fillStyle = '#ff6b81';
    ctx.font = '700 26px system-ui, sans-serif';
    ctx.fillText('#1 TOP SONG', 144, 1390);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 48px system-ui, sans-serif';
    ctx.fillText(topSong.slice(0, 26), 144, 1465);

    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '600 28px system-ui, sans-serif';
    ctx.fillText('APU Music 1.9 · Made with love from APU', 96, 1810);

    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `APU_Music_Wrapped_${year}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      onCopySummary(`Saved APU Music Wrapped ${year} Story Card PNG!`);
    }, 'image/png');
  };

  return (
    <div className="space-y-8">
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
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadWrappedPoster}
              className="min-h-[40px] px-3.5 rounded-xl bg-zinc-200/85 dark:bg-white/10 hover:bg-zinc-300 dark:hover:bg-white/15 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Wrapped Story PNG
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="min-h-[40px] px-4 rounded-xl bg-[#fa2d48] text-white text-xs font-semibold inline-flex items-center gap-2 hover:bg-[#e11d38] transition-colors whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share Summary
            </button>
          </div>
        )}
      </div>

      {/* Hero Replay Banner */}
      <section
        className="rounded-3xl p-6 sm:p-8 border border-zinc-200/80 dark:border-white/[0.08] overflow-hidden relative"
        style={{
          background:
            'linear-gradient(135deg, rgba(250, 45, 72, 0.24) 0%, rgba(13, 13, 15, 0.92) 72%)',
        }}
      >
        <p className="text-xs font-semibold text-[#fa2d48]">Replay {year}</p>
        <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight text-white mt-1">
          Your Replay is ready.
        </h1>
        <p className="text-sm text-zinc-300 mt-2 max-w-xl">
          Built privately from your listening history on this device.
        </p>

        <div className="grid grid-cols-3 gap-3 mt-6 max-w-lg">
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
        </div>
      </section>

      {stats.totalPlays === 0 ? (
        <div className="rounded-3xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] p-10 text-center space-y-2">
          <Disc3 className="w-8 h-8 text-zinc-400 mx-auto" />
          <p className="font-display font-semibold">Listen a little more to unlock Replay</p>
          <p className="text-sm text-zinc-500 dark:text-[#8e8e93]">
            Play tracks across Home, Explore, or Search and APU Music will build your personal Replay here.
          </p>
        </div>
      ) : (
        <>
          {/* #1 Artist Spotlight + Top Artists */}
          {stats.topArtists.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-xl font-display font-bold tracking-tight">Top Artists</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                {stats.topArtists.map((artist, idx) => (
                  <div
                    key={artist.name}
                    className="rounded-2xl bg-white dark:bg-[#1c1c1e] border border-zinc-200/80 dark:border-white/[0.08] p-4 flex flex-col items-center text-center space-y-2.5"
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
                  </div>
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
