import React, { useEffect, useState } from 'react';
import {
  Link2,
  ListPlus,
  Loader2,
  Play,
  Plus,
  Search,
  Sparkles,
  Youtube,
} from 'lucide-react';
import type { Track, UserPlaylist } from '../types/music';
import { apiUrl } from '../utils/apiBase';

export interface YouTubeResultItem {
  videoId: string;
  title: string;
  artist: string;
  album?: string;
  durationSec: number;
  thumbnail: string;
  viewsLabel?: string;
  explicit?: boolean;
  isVideo?: boolean;
}

export interface YtMusicArtistItem {
  browseId: string;
  name: string;
  subscribers: string;
  thumbnail: string;
}

export interface YtMusicAlbumItem {
  browseId: string;
  title: string;
  artist: string;
  year: string;
  kind: string;
  thumbnail: string;
}

export interface YtMusicTopResult {
  type: 'artist' | 'song' | 'album' | 'video' | 'playlist';
  title: string;
  subtitle: string;
  thumbnail: string;
  browseId?: string;
  videoId?: string;
  artist?: string;
  album?: string;
  durationSec?: number;
  topSongs?: YouTubeResultItem[];
}

interface YouTubeStreamViewProps {
  initialQuery?: string;
  currentTrackId: string;
  isPlaying: boolean;
  isOnline: boolean;
  onPlayYouTubeTrack: (track: Track, queueTracks?: Track[]) => void;
  onAddYouTubeTrackToLibrary: (track: Track) => void;
  onSaveImportedPlaylist: (playlist: UserPlaylist, tracks: Track[]) => void;
}

const CURATED_YT_QUERIES = [
  { label: 'Lofi Beats', query: 'lofi hip hop chill beats official audio' },
  { label: 'Indie Chill', query: 'indie chill acoustic songs official audio' },
  { label: 'Synthwave Night', query: 'synthwave midnight drive electronic music' },
  { label: 'Bollywood Unplugged', query: 'hindi acoustic unplugged songs official audio' },
  { label: 'Deep Focus Piano', query: 'modern classical solo piano ambient' },
  { label: 'Late Night Jazz', query: 'smooth late night jazz trio instrumental' },
];

const ACCENT_PALETTE = [
  { hex: '#e11d48', rgb: '225, 29, 72' },
  { hex: '#d97706', rgb: '217, 119, 6' },
  { hex: '#3b82f6', rgb: '59, 130, 246' },
  { hex: '#10b981', rgb: '16, 185, 129' },
  { hex: '#8b5cf6', rgb: '139, 92, 246' },
  { hex: '#ea580c', rgb: '234, 88, 12' },
];

export function ytItemToTrack(item: YouTubeResultItem): Track {
  let hash = 0;
  for (let i = 0; i < item.videoId.length; i++) {
    hash = (hash * 31 + item.videoId.charCodeAt(i)) >>> 0;
  }
  const palette = ACCENT_PALETTE[hash % ACCENT_PALETTE.length];
  return {
    id: `yt-${item.videoId}`,
    title: item.title,
    artist: item.artist,
    album: item.album && item.album.trim().length > 0 ? item.album : 'YouTube Music',
    duration: item.durationSec || 210,
    coverUrl: item.thumbnail,
    accentHex: palette.hex,
    accentRgb: palette.rgb,
    genre: item.isVideo ? 'Music Video' : 'YouTube Music',
    mood: 'Streaming',
    bpm: 108,
    energy: 0.65,
    formatLabel: item.viewsLabel || 'YouTube Music',
    replayGainDb: 0,
    lyrics: [],
    source: 'youtube',
    youtubeVideoId: item.videoId,
    explicit: Boolean(item.explicit),
    sizeMb: 4.5,
  };
}

function fmtDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const patterns = [
    /[?&]v=([a-zA-Z0-9_-]{11})/,
    /youtu\.be\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/embed\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/,
  ];
  for (const re of patterns) {
    const m = trimmed.match(re);
    if (m) return m[1];
  }
  return null;
}

export const YouTubeStreamView: React.FC<YouTubeStreamViewProps> = ({
  initialQuery = '',
  currentTrackId,
  isPlaying,
  isOnline,
  onPlayYouTubeTrack,
  onAddYouTubeTrackToLibrary,
  onSaveImportedPlaylist,
}) => {
  const [query, setQuery] = useState(initialQuery || '');
  const [results, setResults] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Direct URL / Spotify & YouTube Playlist Importer state
  const [importUrl, setImportUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  const runSearch = async (searchText: string) => {
    const clean = searchText.trim();
    if (!clean) return;
    setError(null);
    setLoading(true);
    try {
      // Check if user pasted a direct YouTube track link or 11-char video ID
      const directId = extractYouTubeVideoId(clean);
      if (directId) {
        const resp = await fetch(apiUrl(`/api/youtube/track/${encodeURIComponent(directId)}`));
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Could not load that YouTube video.');
        const track = ytItemToTrack({
          videoId: data.videoId,
          title: data.title,
          artist: data.artist,
          durationSec: data.durationSec || 210,
          thumbnail: data.thumbnail,
          viewsLabel: 'Direct Link',
          explicit: false,
        });
        setResults([track]);
        onPlayYouTubeTrack(track, [track]);
        return;
      }

      const resp = await fetch(apiUrl(`/api/youtube/search?q=${encodeURIComponent(clean)}`));
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'YouTube search failed.');
      const mapped = (Array.isArray(data.results) ? data.results : []).map(ytItemToTrack);
      setResults(mapped);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to search YouTube right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery && isOnline) {
      setQuery(initialQuery);
      void runSearch(initialQuery);
    } else if (results.length === 0 && isOnline) {
      void runSearch('lofi chill beats official audio');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  const handleImportPlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importUrl.trim()) return;
    setImporting(true);
    setImportNotice(null);
    setError(null);
    try {
      const resp = await fetch(apiUrl('/api/import/playlist'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: importUrl.trim() }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Playlist import failed.');
      const tracks: Track[] = (Array.isArray(data.tracks) ? data.tracks : []).map(ytItemToTrack);
      if (tracks.length === 0) {
        throw new Error('No playable tracks were found in that public playlist.');
      }
      const pl: UserPlaylist = {
        id: `imp-${Date.now().toString(36)}`,
        name: data.name || `Imported ${data.source} Playlist`,
        description: `Imported from ${data.source} with ${tracks.length} playable streams.`,
        mood: data.source || 'Imported',
        accentColor: '#e11d48',
        recommendedEqPreset: 'Flat Reference',
        trackIds: tracks.map((t: Track) => t.id),
        isOfflineSynced: false,
        createdAt: Date.now(),
      };
      onSaveImportedPlaylist(pl, tracks);
      setResults(tracks);
      setImportNotice(`Imported "${pl.name}" (${tracks.length} tracks) to your Library.`);
      setImportUrl('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import playlist.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-8 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight flex items-center gap-2.5">
            <Youtube className="w-7 h-7 text-red-500 shrink-0" />
            YouTube Music Streaming
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            Stream millions of songs directly from YouTube with live LRCLIB synced lyrics, motion video canvas, and Spotify/YouTube playlist import.
          </p>
        </div>
      </div>

      {!isOnline && (
        <div className="rounded-2xl border border-[#fa243c]/30 bg-[#fa243c]/10 p-4 text-sm text-[#e11d38] dark:text-[#ff6482]">
          YouTube streaming requires an internet connection. Switch to your Library Offline Vault to play downloaded tracks offline.
        </div>
      )}

      {/* Search & Direct YouTube Link Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch(query);
        }}
        className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search any song, artist, or paste a YouTube video link..."
              className="w-full min-h-[48px] pl-11 pr-4 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.04] text-sm focus:outline-none focus:border-[#fa243c]"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !query.trim() || !isOnline}
            className="min-h-[48px] px-6 rounded-xl bg-[#fa243c] text-white font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#e11d38] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            {loading ? 'Searching...' : 'Search YouTube'}
          </button>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {CURATED_YT_QUERIES.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={!isOnline}
              onClick={() => {
                setQuery(item.label);
                void runSearch(item.query);
              }}
              className="px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.04] hover:border-[#fa243c]/60 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
            >
              {item.label}
            </button>
          ))}
        </div>
      </form>

      {/* Spotify & YouTube Public Playlist Importer (BitChord Feature) */}
      <form
        onSubmit={handleImportPlaylist}
        className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-5 flex flex-col lg:flex-row lg:items-center gap-3"
      >
        <div className="flex items-center gap-2.5 shrink-0">
          <ListPlus className="w-5 h-5 text-[#fa243c]" />
          <div className="text-left">
            <p className="font-display font-semibold text-sm">Import Spotify or YouTube Playlist</p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Auto-matches public tracks into APU Music
            </p>
          </div>
        </div>
        <div className="flex-1 flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Link2 className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="url"
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              placeholder="Paste public open.spotify.com/playlist/... or youtube.com/playlist?list=..."
              className="w-full min-h-[44px] pl-10 pr-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.04] text-xs focus:outline-none focus:border-[#fa243c]"
            />
          </div>
          <button
            type="submit"
            disabled={importing || !importUrl.trim() || !isOnline}
            className="min-h-[44px] px-5 rounded-xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 font-semibold text-xs flex items-center justify-center gap-2 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            {importing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {importing ? 'Importing...' : 'Import Playlist'}
          </button>
        </div>
      </form>

      {importNotice && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-700 dark:text-emerald-300">
          {importNotice}
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Results Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-display font-semibold">
            {results.length > 0 ? `Streaming Results (${results.length})` : 'Stream Catalog'}
          </h3>
          {results.length > 0 && (
            <button
              type="button"
              onClick={() => onPlayYouTubeTrack(results[0], results)}
              className="text-xs font-semibold text-[#fa233b] dark:text-[#ff375f] hover:underline whitespace-nowrap"
            >
              Play All as Queue
            </button>
          )}
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-4 space-y-3 animate-pulse"
              >
                <div className="aspect-video rounded-xl bg-zinc-200 dark:bg-white/10" />
                <div className="h-4 w-3/4 rounded bg-zinc-200 dark:bg-white/10" />
                <div className="h-3 w-1/2 rounded bg-zinc-200 dark:bg-white/10" />
              </div>
            ))}
          </div>
        ) : results.length === 0 ? (
          <div className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
            Search any artist, album, or song title above to stream directly from YouTube.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {results.map((track) => {
              const active = track.id === currentTrackId;
              return (
                <div
                  key={track.id}
                  className={`group rounded-2xl border overflow-hidden flex flex-col transition-all ${
                    active
                      ? 'border-[#fa243c] bg-white dark:bg-[#242426]'
                      : 'border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#1c1c1e] hover:border-zinc-300 dark:hover:border-white/20'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onPlayYouTubeTrack(track, results)}
                    className="relative aspect-video bg-zinc-900 overflow-hidden text-left"
                  >
                    <img
                      src={track.coverUrl}
                      alt={track.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent flex items-end justify-between p-3">
                      <span className="text-[11px] font-mono tabular-nums text-white/90">
                        {fmtDuration(track.duration)}
                      </span>
                      <span className="w-10 h-10 rounded-full bg-[#fa243c] text-white flex items-center justify-center shadow-lg">
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </span>
                    </div>
                  </button>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-display font-semibold text-sm line-clamp-2 leading-snug">
                        {track.title}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-1">
                        {track.artist}
                        {track.explicit ? ' · Explicit' : ''}
                        {active && isPlaying ? ' · Playing' : ''}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-white/[0.06]">
                      <span className="text-[11px] font-mono text-zinc-400">YouTube Opus</span>
                      <button
                        type="button"
                        onClick={() => onAddYouTubeTrackToLibrary(track)}
                        className="min-h-[34px] px-2.5 rounded-lg border border-zinc-200 dark:border-white/10 hover:border-[#fa243c]/60 text-xs font-medium flex items-center gap-1 whitespace-nowrap transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Library
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
