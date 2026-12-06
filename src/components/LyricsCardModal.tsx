import React, { useMemo, useState } from 'react';
import { Check, Download, Share2, Sparkles, X } from 'lucide-react';
import type { Track } from '../types/music';
import type { AlbumPalette } from '../utils/albumTheme';

interface LyricsCardModalProps {
  isOpen: boolean;
  track: Track;
  albumPalette?: AlbumPalette;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

type CardStyleId = 'album' | 'midnight' | 'editorial' | 'sunset';

const CARD_STYLES: Array<{ id: CardStyleId; label: string; bg: [string, string]; text: string; muted: string }> = [
  { id: 'album', label: 'Album Glow', bg: ['#1c1018', '#09090b'], text: '#ffffff', muted: 'rgba(255,255,255,0.72)' },
  { id: 'midnight', label: 'OLED Pure', bg: ['#111114', '#000000'], text: '#ffffff', muted: 'rgba(255,255,255,0.65)' },
  { id: 'editorial', label: 'Paper Cream', bg: ['#f5f0e6', '#e7dfd1'], text: '#161618', muted: 'rgba(22,22,24,0.68)' },
  { id: 'sunset', label: 'Crimson Haze', bg: ['#4a1026', '#120810'], text: '#ffffff', muted: 'rgba(255,255,255,0.75)' },
];

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export const LyricsCardModal: React.FC<LyricsCardModalProps> = ({
  isOpen,
  track,
  albumPalette,
  onClose,
  onNotify,
}) => {
  const [selectedIndices, setSelectedIndices] = useState<number[]>(() =>
    track.lyrics.length > 0 ? [0, Math.min(1, track.lyrics.length - 1)].filter((v, i, a) => a.indexOf(v) === i) : []
  );
  const [styleId, setStyleId] = useState<CardStyleId>('album');
  const [exporting, setExporting] = useState(false);

  const selectedLines = useMemo(() => {
    if (track.lyrics.length === 0) {
      return [`"People haven't always been there for me, but music always has."`];
    }
    const sorted = [...selectedIndices].sort((a, b) => a - b);
    const chosen = sorted.map((i) => track.lyrics[i]?.text).filter(Boolean);
    return chosen.length > 0 ? chosen : [track.lyrics[0].text];
  }, [selectedIndices, track.lyrics]);

  if (!isOpen) return null;

  const toggleLine = (idx: number) => {
    setSelectedIndices((prev) => {
      if (prev.includes(idx)) {
        return prev.length > 1 ? prev.filter((x) => x !== idx) : prev;
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), idx];
      }
      return [...prev, idx];
    });
  };

  const renderPosterCanvas = async (): Promise<HTMLCanvasElement> => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext('2d')!;
    const style = CARD_STYLES.find((s) => s.id === styleId) || CARD_STYLES[0];

    const grad = ctx.createLinearGradient(0, 0, 1080, 1350);
    if (styleId === 'album' && albumPalette) {
      grad.addColorStop(0, `rgb(${albumPalette.accentRgb})`);
      grad.addColorStop(0.55, '#131318');
      grad.addColorStop(1, '#070709');
    } else {
      grad.addColorStop(0, style.bg[0]);
      grad.addColorStop(1, style.bg[1]);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1350);

    // Subtle overlay card frame
    ctx.fillStyle = styleId === 'editorial' ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.roundRect(72, 72, 936, 1206, 48);
    ctx.fill();

    // Cover art thumbnail
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = track.coverUrl;
      });
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(128, 128, 148, 148, 28);
      ctx.clip();
      ctx.drawImage(img, 128, 128, 148, 148);
      ctx.restore();
    } catch {
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      ctx.roundRect(128, 128, 148, 148, 28);
      ctx.fill();
    }

    // Track Title & Artist
    ctx.fillStyle = style.text;
    ctx.font = '700 40px system-ui, -apple-system, sans-serif';
    ctx.fillText(track.title.slice(0, 28), 308, 194);
    ctx.fillStyle = style.muted;
    ctx.font = '500 30px system-ui, -apple-system, sans-serif';
    ctx.fillText(track.artist.slice(0, 34), 308, 242);

    // Lyric Lines
    ctx.fillStyle = style.text;
    ctx.font = '800 58px system-ui, -apple-system, sans-serif';
    let y = 415;
    for (const raw of selectedLines) {
      const wrapped = wrapText(ctx, raw, 820);
      for (const line of wrapped) {
        if (y > 1060) break;
        ctx.fillText(line, 128, y);
        y += 78;
      }
      y += 28;
    }

    // APU Music Signature Footer
    ctx.fillStyle = style.muted;
    ctx.font = '600 26px system-ui, -apple-system, sans-serif';
    ctx.fillText('APU Music', 128, 1210);
    ctx.font = '500 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(track.album || 'Now Playing', 128, 1244);

    return canvas;
  };

  const handleDownloadOrShare = async (share: boolean) => {
    setExporting(true);
    try {
      const canvas = await renderPosterCanvas();
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('Could not generate image');

      const fileName = `${track.title.replace(/[^a-z0-9]+/gi, '_').slice(0, 30)}_APU_Lyrics.png`;
      const file = new File([blob], fileName, { type: 'image/png' });

      if (share && navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: `${track.title} — ${track.artist}`,
          text: selectedLines.join('\n'),
          files: [file],
        });
        onNotify('Shared lyrics card.');
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        onNotify('Saved Lyrics Card PNG.');
      }
    } catch {
      onNotify('Saved image failed — try downloading directly.');
    } finally {
      setExporting(false);
    }
  };

  const activeStyle = CARD_STYLES.find((s) => s.id === styleId) || CARD_STYLES[0];

  return (
    <div
      className="fixed inset-0 z-[85] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90dvh] rounded-3xl bg-[#141418] border border-white/15 text-white flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 apu-accent-text" />
            <h2 className="font-display font-bold text-base">Shareable Lyrics Card</h2>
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

        <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Live Preview */}
          <div className="space-y-3">
            <div
              className="aspect-[4/5] rounded-2xl p-5 flex flex-col justify-between shadow-xl border border-white/10"
              style={{
                background:
                  styleId === 'album' && albumPalette
                    ? `linear-gradient(150deg, rgb(${albumPalette.accentRgb}), #131318 60%, #070709)`
                    : `linear-gradient(150deg, ${activeStyle.bg[0]}, ${activeStyle.bg[1]})`,
                color: activeStyle.text,
              }}
            >
              <div className="flex items-center gap-3">
                <img
                  src={track.coverUrl}
                  alt={track.title}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-xl object-cover shrink-0 shadow"
                />
                <div className="min-w-0">
                  <p className="font-display font-bold text-sm truncate">{track.title}</p>
                  <p className="text-xs truncate" style={{ color: activeStyle.muted }}>
                    {track.artist}
                  </p>
                </div>
              </div>

              <div className="space-y-2 my-auto py-3">
                {selectedLines.map((line, idx) => (
                  <p key={idx} className="font-display font-extrabold text-lg sm:text-xl leading-snug">
                    {line}
                  </p>
                ))}
              </div>

              <div className="flex items-center justify-between text-[11px] font-semibold" style={{ color: activeStyle.muted }}>
                <span>APU Music</span>
                <span className="truncate max-w-[140px]">{track.album}</span>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {CARD_STYLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStyleId(s.id)}
                  className={`py-1.5 px-2 rounded-xl text-[11px] font-semibold border transition-colors ${
                    styleId === s.id
                      ? 'apu-accent-soft apu-accent-ring text-white'
                      : 'border-white/10 bg-white/[0.04] text-white/70'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Line Selector */}
          <div className="flex flex-col min-h-0">
            <p className="text-xs font-semibold text-white/70 mb-2">
              Tap up to 4 lyric lines ({selectedIndices.length}/4 selected)
            </p>
            <div className="flex-1 max-h-64 md:max-h-80 overflow-y-auto space-y-1.5 pr-1">
              {track.lyrics.length === 0 ? (
                <p className="text-xs text-white/55 p-3 rounded-xl bg-white/[0.04]">
                  No synced lyrics loaded for this song yet — using signature music quote.
                </p>
              ) : (
                track.lyrics.map((l, idx) => {
                  const chosen = selectedIndices.includes(idx);
                  return (
                    <button
                      key={`${l.time}-${idx}`}
                      type="button"
                      onClick={() => toggleLine(idx)}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs transition-colors flex items-center justify-between gap-2 ${
                        chosen
                          ? 'apu-accent-soft border apu-accent-ring text-white font-semibold'
                          : 'bg-white/[0.04] hover:bg-white/[0.08] text-white/75 border border-transparent'
                      }`}
                    >
                      <span className="line-clamp-2">{l.text}</span>
                      {chosen && <Check className="w-3.5 h-3.5 apu-accent-text shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-4 mt-auto">
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleDownloadOrShare(false)}
                className="min-h-[44px] rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 font-semibold text-xs inline-flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                Save PNG
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleDownloadOrShare(true)}
                className="min-h-[44px] rounded-xl apu-accent-bg text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5"
              >
                <Share2 className="w-4 h-4" />
                Share Card
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
