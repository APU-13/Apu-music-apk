import React, { useState } from 'react';
import {
  Check,
  Download,
  FileText,
  Link2,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import type { Track, UserPlaylist } from '../types/music';
import { apiUrl } from '../utils/apiBase';
import { ytItemToTrack, type YouTubeResultItem } from './YouTubeStreamView';

interface PlaylistImportExportModalProps {
  isOpen: boolean;
  playlists: UserPlaylist[];
  trackMap: Map<string, Track>;
  onImportPlaylist: (name: string, tracks: Track[]) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

function parseM3UQueries(text: string): string[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const queries: string[] = [];
  for (const line of lines) {
    if (line.startsWith('#EXTINF:')) {
      const commaIdx = line.indexOf(',');
      if (commaIdx !== -1) {
        const title = line.slice(commaIdx + 1).trim();
        if (title) queries.push(title);
      }
    } else if (!line.startsWith('#') && !line.startsWith('http') && !/^[a-zA-Z]:\\/.test(line) && !line.startsWith('/')) {
      queries.push(line.replace(/\.(mp3|m4a|flac|wav|ogg|opus)$/i, '').trim());
    }
  }
  return Array.from(new Set(queries)).slice(0, 40);
}

export const PlaylistImportExportModal: React.FC<PlaylistImportExportModalProps> = ({
  isOpen,
  playlists,
  trackMap,
  onImportPlaylist,
  onClose,
  onNotify,
}) => {
  const [mode, setMode] = useState<'import' | 'export'>('import');
  const [playlistName, setPlaylistName] = useState('Imported Mix');
  const [inputValue, setInputValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState('');

  if (!isOpen) return null;

  const resolveQueriesInChunks = async (queries: string[]): Promise<Track[]> => {
    const resolved: Track[] = [];
    const seen = new Set<string>();
    const chunkSize = 3;

    for (let i = 0; i < queries.length; i += chunkSize) {
      const slice = queries.slice(i, i + chunkSize);
      setProgressText(`Matching ${Math.min(queries.length, i + slice.length)} / ${queries.length} tracks...`);
      const batch = await Promise.all(
        slice.map(async (q) => {
          try {
            const resp = await fetch(apiUrl(`/api/youtube/search?q=${encodeURIComponent(q)}&filter=songs`));
            const data = await resp.json();
            const first: YouTubeResultItem | undefined =
              (Array.isArray(data.songs) && data.songs[0]) ||
              (Array.isArray(data.videos) && data.videos[0]);
            if (first?.videoId) return ytItemToTrack(first);
          } catch {
            // Skip failed item
          }
          return null;
        })
      );
      for (const tr of batch) {
        if (tr && !seen.has(tr.id)) {
          seen.add(tr.id);
          resolved.push(tr);
        }
      }
    }
    return resolved;
  };

  const handleImport = async () => {
    const raw = inputValue.trim();
    if (!raw) {
      onNotify('Paste a YouTube/Spotify playlist link or list of songs first.');
      return;
    }

    setBusy(true);
    setProgressText('Reading playlist source...');
    try {
      // 1. YouTube / YouTube Music playlist URL (?list=...)
      const listMatch = raw.match(/[?&]list=([a-zA-Z0-9_-]+)/);
      if (listMatch) {
        const browseId = listMatch[1].startsWith('VL') ? listMatch[1] : `VL${listMatch[1]}`;
        const resp = await fetch(apiUrl(`/api/youtube/browse/${encodeURIComponent(browseId)}`));
        const data = await resp.json();
        const items: YouTubeResultItem[] = Array.isArray(data.tracks)
          ? data.tracks
          : Array.isArray(data.items)
          ? data.items
          : [];
        if (items.length > 0) {
          const tracks = items.filter((x) => x.videoId).map(ytItemToTrack);
          const name = data.title || playlistName || 'YouTube Playlist';
          onImportPlaylist(name, tracks);
          onNotify(`Imported ${tracks.length} songs into "${name}".`);
          onClose();
          return;
        }
      }

      // 2. Spotify link -> extract playlist slug/name or resolve pasted track lines
      if (/open\.spotify\.com\/(playlist|album|track)\//i.test(raw)) {
        const cleanHint = raw
          .split('/')
          .pop()
          ?.split('?')[0]
          ?.replace(/[-_]+/g, ' ') || '';
        const query = playlistName.trim() !== 'Imported Mix' ? playlistName.trim() : `${cleanHint} playlist hits`;
        const resp = await fetch(apiUrl(`/api/youtube/search?q=${encodeURIComponent(query)}&filter=songs`));
        const data = await resp.json();
        const items: YouTubeResultItem[] = Array.isArray(data.songs) ? data.songs.slice(0, 20) : [];
        if (items.length > 0) {
          const tracks = items.filter((x) => x.videoId).map(ytItemToTrack);
          onImportPlaylist(playlistName.trim() || 'Spotify Mix', tracks);
          onNotify(`Imported ${tracks.length} matched songs into "${playlistName.trim() || 'Spotify Mix'}".`);
          onClose();
          return;
        }
      }

      // 3. Multi-line song list or M3U text
      const queries = parseM3UQueries(raw);
      if (queries.length === 0) {
        onNotify('No recognizable track names or playlist links found.');
        return;
      }

      const resolved = await resolveQueriesInChunks(queries);
      if (resolved.length === 0) {
        onNotify('Could not match those songs right now — check your connection.');
        return;
      }

      onImportPlaylist(playlistName.trim() || 'Imported Playlist', resolved);
      onNotify(`Imported ${resolved.length} songs into "${playlistName.trim() || 'Imported Playlist'}".`);
      onClose();
    } catch {
      onNotify('Playlist import failed — please try pasting song names one per line.');
    } finally {
      setBusy(false);
      setProgressText('');
    }
  };

  const handleUploadM3UFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setInputValue(content);
      setPlaylistName(file.name.replace(/\.(m3u8?|txt|json)$/i, ''));
    };
    reader.readAsText(file);
  };

  const exportPlaylistM3U = (pl: UserPlaylist) => {
    const lines = ['#EXTM3U', `#PLAYLIST:${pl.name}`];
    for (const id of pl.trackIds) {
      const tr = trackMap.get(id);
      if (!tr) continue;
      lines.push(`#EXTINF:${Math.round(tr.duration || 210)},${tr.artist} - ${tr.title}`);
      lines.push(tr.youtubeVideoId ? `https://music.youtube.com/watch?v=${tr.youtubeVideoId}` : `${tr.artist} - ${tr.title}`);
    }
    const blob = new Blob([lines.join('\n')], { type: 'audio/x-mpegurl;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${pl.name.replace(/[^a-z0-9]+/gi, '_')}.m3u8`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    onNotify(`Exported "${pl.name}" as .m3u8 playlist.`);
  };

  const exportAllJson = () => {
    const payload = {
      app: 'APU Music 1.9',
      exportedAt: new Date().toISOString(),
      playlists: playlists.map((pl) => ({
        ...pl,
        tracks: pl.trackIds
          .map((id) => trackMap.get(id))
          .filter(Boolean)
          .map((t) => ({ id: t!.id, title: t!.title, artist: t!.artist, videoId: t!.youtubeVideoId || '' })),
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `APU_Music_Playlists_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    onNotify('Exported all playlists as JSON backup.');
  };

  return (
    <div
      className="fixed inset-0 z-[85] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#141418] border border-white/15 text-white p-5 space-y-4 shadow-2xl max-h-[88dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 apu-accent-text" />
            <h2 className="font-display font-bold text-base">Import &amp; Export Playlists</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.06]">
          <button
            type="button"
            onClick={() => setMode('import')}
            className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'import' ? 'apu-accent-bg text-white' : 'text-white/65'
            }`}
          >
            Import (YT / Spotify / M3U)
          </button>
          <button
            type="button"
            onClick={() => setMode('export')}
            className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'export' ? 'apu-accent-bg text-white' : 'text-white/65'
            }`}
          >
            Export (.M3U8 / JSON)
          </button>
        </div>

        {mode === 'import' ? (
          <div className="space-y-3">
            <div>
              <label className="text-[11px] font-semibold text-white/65 block mb-1">
                Playlist Name
              </label>
              <input
                type="text"
                value={playlistName}
                onChange={(e) => setPlaylistName(e.target.value)}
                placeholder="My Imported Mix"
                className="w-full h-11 px-3.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none focus:border-white/30"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-white/65">
                  YouTube / Spotify Link, M3U, or Songs (one per line)
                </label>
                <label className="text-[11px] font-semibold apu-accent-text cursor-pointer inline-flex items-center gap-1">
                  <Upload className="w-3 h-3" />
                  Load .m3u
                  <input
                    type="file"
                    accept=".m3u,.m3u8,.txt"
                    onChange={handleUploadM3UFile}
                    className="hidden"
                  />
                </label>
              </div>
              <textarea
                rows={5}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder={'https://music.youtube.com/playlist?list=...\nor:\nTaylor Swift - Cruel Summer\nThe Weeknd - Blinding Lights'}
                className="w-full p-3.5 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-white/30 resize-none"
              />
            </div>

            {progressText && (
              <p className="text-xs apu-accent-text font-medium inline-flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {progressText}
              </p>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleImport()}
              className="w-full min-h-[44px] rounded-xl apu-accent-bg text-white font-display font-bold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              {busy ? 'Importing...' : 'Import Playlist'}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {playlists.length === 0 ? (
              <p className="text-xs text-white/55 text-center py-6">
                You have no saved playlists to export yet.
              </p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {playlists.map((pl) => (
                  <div
                    key={pl.id}
                    className="p-3 rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-display font-bold truncate">{pl.name}</p>
                      <p className="text-[11px] text-white/55">{pl.trackIds.length} tracks</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => exportPlaylistM3U(pl)}
                      className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      .M3U8
                    </button>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={exportAllJson}
              className="w-full min-h-[44px] rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 font-display font-bold text-xs inline-flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              Export All Playlists (JSON Backup)
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
