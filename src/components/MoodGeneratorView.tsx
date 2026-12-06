import React, { useState } from 'react';
import { Download, Loader2, Play, Plus, Sliders, Wand2 } from 'lucide-react';
import { CURATED_MOODS, EQ_PRESETS } from '../data/catalog';
import type { Track, UserPlaylist } from '../types/music';
import { apiUrl } from '../utils/apiBase';

interface MoodGeneratorViewProps {
  catalog: Track[];
  initialPrompt?: string;
  onPlayPlaylist: (trackIds: string[]) => void;
  onSavePlaylist: (playlist: UserPlaylist) => void;
  onDownloadTracks: (trackIds: string[]) => void;
  onApplyEqPreset: (presetName: string, gains: number[]) => void;
}

export const MoodGeneratorView: React.FC<MoodGeneratorViewProps> = ({
  catalog,
  initialPrompt = '',
  onPlayPlaylist,
  onSavePlaylist,
  onDownloadTracks,
  onApplyEqPreset,
}) => {
  const [prompt, setPrompt] = useState(initialPrompt);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generated, setGenerated] = useState<UserPlaylist | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleGenerate = async (moodText: string) => {
    const trimmed = moodText.trim();
    if (!trimmed) return;
    setPrompt(trimmed);
    setError(null);
    setSavedNotice(false);
    setLoading(true);

    try {
      const resp = await fetch(apiUrl('/api/ai/mood-playlist'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          moodPrompt: trimmed,
          catalog: catalog.map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            album: t.album,
            genre: t.genre,
            mood: t.mood,
            bpm: t.bpm,
            energy: t.energy,
          })),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Could not generate personalized playlist.');
      }

      const newPl: UserPlaylist = {
        id: `pl-${Date.now().toString(36)}`,
        name: data.name,
        description: data.description,
        mood: data.mood,
        accentColor: data.accentColor || '#d97706',
        recommendedEqPreset: data.recommendedEqPreset || 'Flat Reference',
        trackIds: Array.isArray(data.trackIds) ? data.trackIds : [],
        isOfflineSynced: false,
        createdAt: Date.now(),
      };
      setGenerated(newPl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach playlist generator.');
    } finally {
      setLoading(false);
    }
  };

  const trackMap = React.useMemo(() => new Map(catalog.map((t) => [t.id, t])), [catalog]);

  return (
    <div className="space-y-8 pb-8">
      <div>
        <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight">
          Personalized Mood Playlist Generator
        </h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
          Describe how you feel, where you are, or what you are doing to assemble a sequenced mix with matching acoustic EQ.
        </p>
      </div>

      {/* Prompt Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleGenerate(prompt);
        }}
        className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe your mood... e.g., 'Rainy midnight coding session with warm bass'"
            className="flex-1 min-h-[48px] px-4 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.04] text-sm focus:outline-none focus:border-[#fa243c]"
          />
          <button
            type="submit"
            disabled={loading || !prompt.trim()}
            className="min-h-[48px] px-6 rounded-xl bg-[#fa243c] text-white font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#e11d38] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
            {loading ? 'Curating...' : 'Generate Mix'}
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 pt-1">
          {CURATED_MOODS.map((m) => (
            <button
              key={m.label}
              type="button"
              onClick={() => void handleGenerate(m.prompt)}
              className="text-left p-3.5 rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.03] hover:border-[#fa243c]/60 transition-colors"
            >
              <p className="font-display font-semibold text-sm">{m.label}</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 line-clamp-1">
                {m.prompt}
              </p>
            </button>
          ))}
        </div>
      </form>

      {error && (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3 overflow-hidden">
          <p className="break-words min-w-0 leading-relaxed">{error}</p>
          {prompt.trim() && (
            <button
              type="button"
              onClick={() => void handleGenerate(prompt)}
              disabled={loading}
              className="min-h-[36px] px-3.5 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-700 dark:text-red-200 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {generated && (
        <section className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] overflow-hidden">
          <div
            className="p-6 sm:p-8 border-b border-zinc-200 dark:border-white/10 flex flex-col lg:flex-row lg:items-end justify-between gap-6"
            style={{
              background: `linear-gradient(135deg, ${generated.accentColor}22 0%, transparent 65%)`,
            }}
          >
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Mood Mix · {generated.mood} · Recommended EQ: {generated.recommendedEqPreset}
              </p>
              <h3 className="text-2xl sm:text-3xl font-display font-bold tracking-tight">
                {generated.name}
              </h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {generated.description}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onPlayPlaylist(generated.trackIds)}
                className="min-h-[44px] px-5 rounded-xl bg-[#fa243c] text-white font-semibold text-sm flex items-center gap-2 hover:bg-[#e11d38] transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4 fill-current" />
                Play Mix
              </button>

              <button
                type="button"
                onClick={() => {
                  onSavePlaylist(generated);
                  setSavedNotice(true);
                }}
                className="min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-white/[0.06] text-sm font-medium flex items-center gap-2 hover:border-[#fa243c]/60 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                {savedNotice ? 'Saved to Cloud' : 'Save Playlist'}
              </button>

              <button
                type="button"
                onClick={() => onDownloadTracks(generated.trackIds)}
                className="min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-white/[0.06] text-sm font-medium flex items-center gap-2 hover:border-[#fa243c]/60 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                Download Offline
              </button>

              <button
                type="button"
                onClick={() => {
                  const found = EQ_PRESETS.find((p) => p.name === generated.recommendedEqPreset);
                  if (found) onApplyEqPreset(found.name, found.gains);
                }}
                className="min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-white/[0.06] text-sm font-medium flex items-center gap-2 hover:border-[#fa243c]/60 transition-colors whitespace-nowrap shrink-0"
              >
                <Sliders className="w-4 h-4" />
                Apply EQ
              </button>
            </div>
          </div>

          <div className="divide-y divide-zinc-100 dark:divide-white/[0.06]">
            {generated.trackIds.map((id, idx) => {
              const t = trackMap.get(id);
              if (!t) return null;
              return (
                <button
                  key={`${id}-${idx}`}
                  type="button"
                  onClick={() => onPlayPlaylist([id, ...generated.trackIds.filter((x) => x !== id)])}
                  className="w-full px-6 py-3.5 flex items-center gap-4 hover:bg-zinc-50 dark:hover:bg-white/[0.03] text-left transition-colors"
                >
                  <span className="w-6 text-xs font-mono tabular-nums text-zinc-400">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <img
                    src={t.coverUrl}
                    alt={t.title}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-lg object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-sm truncate">{t.title}</p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      {t.artist} · {t.genre} · {t.bpm} BPM
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {Math.floor(t.duration / 60)}:{String(t.duration % 60).padStart(2, '0')}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
