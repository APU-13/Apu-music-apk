import React, { useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  ImagePlus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { Track, TrackTagOverride, UserPlaylist } from '../types/music';

interface LibraryToolsModalProps {
  isOpen: boolean;
  tracks: Track[];
  playlists: UserPlaylist[];
  onCleanDuplicates: () => { removedFromPlaylists: number; removedFromLibrary: number };
  onSaveTagOverride: (trackId: string, override: TrackTagOverride) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const LibraryToolsModal: React.FC<LibraryToolsModalProps> = ({
  isOpen,
  tracks,
  playlists,
  onCleanDuplicates,
  onSaveTagOverride,
  onClose,
  onNotify,
}) => {
  const [tab, setTab] = useState<'duplicates' | 'tags'>('duplicates');
  const [filterText, setFilterText] = useState('');
  const [editingTrack, setEditingTrack] = useState<Track | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftArtist, setDraftArtist] = useState('');
  const [draftAlbum, setDraftAlbum] = useState('');
  const [draftGenre, setDraftGenre] = useState('');
  const [draftCover, setDraftCover] = useState('');

  const duplicateSummary = useMemo(() => {
    let playlistDupes = 0;
    for (const pl of playlists) {
      const seen = new Set<string>();
      for (const id of pl.trackIds) {
        if (seen.has(id)) playlistDupes += 1;
        else seen.add(id);
      }
    }

    const seenKeys = new Set<string>();
    const libraryDupes: Track[] = [];
    for (const t of tracks) {
      const key = t.youtubeVideoId
        ? `yt:${t.youtubeVideoId}`
        : `${t.title.trim().toLowerCase()}__${t.artist.trim().toLowerCase()}`;
      if (seenKeys.has(key)) libraryDupes.push(t);
      else seenKeys.add(key);
    }

    return { playlistDupes, libraryDupes };
  }, [tracks, playlists]);

  const filteredTracks = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return tracks.slice(0, 40);
    return tracks
      .filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.album.toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [tracks, filterText]);

  if (!isOpen) return null;

  const openEditor = (t: Track) => {
    setEditingTrack(t);
    setDraftTitle(t.title);
    setDraftArtist(t.artist);
    setDraftAlbum(t.album);
    setDraftGenre(t.genre);
    setDraftCover(t.coverUrl);
  };

  const handleCoverUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setDraftCover(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveTags = () => {
    if (!editingTrack) return;
    onSaveTagOverride(editingTrack.id, {
      title: draftTitle.trim() || editingTrack.title,
      artist: draftArtist.trim() || editingTrack.artist,
      album: draftAlbum.trim() || editingTrack.album,
      genre: draftGenre.trim() || editingTrack.genre,
      coverUrl: draftCover.trim() || editingTrack.coverUrl,
    });
    onNotify(`Updated tags for "${draftTitle.trim() || editingTrack.title}".`);
    setEditingTrack(null);
  };

  const totalDupes = duplicateSummary.playlistDupes + duplicateSummary.libraryDupes.length;

  return (
    <div
      className="fixed inset-0 z-[85] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl bg-[#141418] border border-white/15 text-white p-5 space-y-4 shadow-2xl max-h-[88dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 apu-accent-text" />
            <h2 className="font-display font-bold text-base">Duplicate Cleaner &amp; Tag Editor</h2>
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
            onClick={() => {
              setTab('duplicates');
              setEditingTrack(null);
            }}
            className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'duplicates' ? 'apu-accent-bg text-white' : 'text-white/65'
            }`}
          >
            Duplicate Cleaner ({totalDupes})
          </button>
          <button
            type="button"
            onClick={() => setTab('tags')}
            className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'tags' ? 'apu-accent-bg text-white' : 'text-white/65'
            }`}
          >
            Tag &amp; Cover Editor
          </button>
        </div>

        {tab === 'duplicates' ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-white/[0.05] border border-white/10 p-4">
                <p className="text-2xl font-display font-bold font-mono">{duplicateSummary.playlistDupes}</p>
                <p className="text-xs text-white/60 mt-0.5">Playlist Duplicates</p>
              </div>
              <div className="rounded-2xl bg-white/[0.05] border border-white/10 p-4">
                <p className="text-2xl font-display font-bold font-mono">{duplicateSummary.libraryDupes.length}</p>
                <p className="text-xs text-white/60 mt-0.5">Library Duplicates</p>
              </div>
            </div>

            {totalDupes === 0 ? (
              <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 p-5 text-center space-y-1">
                <Check className="w-6 h-6 text-emerald-400 mx-auto" />
                <p className="font-display font-bold text-sm">Your library is spotless</p>
                <p className="text-xs text-white/60">No duplicate tracks found across your playlists or library.</p>
              </div>
            ) : (
              <>
                {duplicateSummary.libraryDupes.length > 0 && (
                  <div className="max-h-44 overflow-y-auto space-y-1.5">
                    {duplicateSummary.libraryDupes.slice(0, 15).map((t) => (
                      <div
                        key={t.id}
                        className="px-3 py-2 rounded-xl bg-white/[0.04] flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="truncate font-medium">{t.title}</span>
                        <span className="text-white/50 truncate">{t.artist}</span>
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const res = onCleanDuplicates();
                    onNotify(
                      `Cleaned ${res.removedFromPlaylists + res.removedFromLibrary} duplicate tracks.`
                    );
                  }}
                  className="w-full min-h-[44px] rounded-xl apu-accent-bg text-white font-display font-bold text-sm inline-flex items-center justify-center gap-2"
                >
                  <Trash2 className="w-4 h-4" />
                  Clean All {totalDupes} Duplicates
                </button>
              </>
            )}
          </div>
        ) : editingTrack ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <img
                src={draftCover || editingTrack.coverUrl}
                alt={draftTitle}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-2xl object-cover shrink-0 border border-white/15"
              />
              <div className="flex-1 min-w-0 space-y-1.5">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold cursor-pointer">
                  <ImagePlus className="w-3.5 h-3.5" />
                  Upload Custom Cover
                  <input type="file" accept="image/*" onChange={handleCoverUpload} className="hidden" />
                </label>
                <p className="text-[11px] text-white/50 truncate">Editing ID: {editingTrack.id}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] text-white/60 block mb-1">Song Title</label>
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-[11px] text-white/60 block mb-1">Artist</label>
                <input
                  type="text"
                  value={draftArtist}
                  onChange={(e) => setDraftArtist(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-[11px] text-white/60 block mb-1">Album</label>
                <input
                  type="text"
                  value={draftAlbum}
                  onChange={(e) => setDraftAlbum(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-[11px] text-white/60 block mb-1">Genre</label>
                <input
                  type="text"
                  value={draftGenre}
                  onChange={(e) => setDraftGenre(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingTrack(null)}
                className="flex-1 min-h-[42px] rounded-xl bg-white/10 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveTags}
                className="flex-1 min-h-[42px] rounded-xl apu-accent-bg text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                Save Changes
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Search any song in your library to edit tags..."
                className="w-full h-10 pl-10 pr-3 rounded-xl bg-white/[0.06] border border-white/10 text-xs text-white"
              />
            </div>

            <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
              {filteredTracks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => openEditor(t)}
                  className="w-full p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] flex items-center gap-3 text-left transition-colors"
                >
                  <img
                    src={t.coverUrl}
                    alt={t.title}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-lg object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-display font-bold truncate">{t.title}</p>
                    <p className="text-[11px] text-white/55 truncate">
                      {t.artist} · {t.album}
                    </p>
                  </div>
                  <Edit3 className="w-3.5 h-3.5 text-white/50 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
