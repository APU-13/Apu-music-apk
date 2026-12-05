import React, { useState } from 'react';
import { Check, Copy, Share2, X } from 'lucide-react';
import type { Track, UserPlaylist } from '../types/music';

interface ShareTarget {
  type: 'track' | 'playlist' | 'jam';
  track?: Track;
  playlist?: UserPlaylist;
  jamCode?: string;
  jamTitle?: string;
}

interface ShareModalProps {
  target: ShareTarget | null;
  onClose: () => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({ target, onClose }) => {
  const [copied, setCopied] = useState(false);

  if (!target) return null;

  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  let shareUrl = baseUrl;
  let shareText = 'Listening on APU Music';
  let title = 'APU Music';
  let subtitle = '';
  let coverUrl = '';

  if (target.type === 'track' && target.track) {
    shareUrl = `${baseUrl}?track=${encodeURIComponent(target.track.id)}`;
    title = target.track.title;
    subtitle = `${target.track.artist} · ${target.track.album}`;
    coverUrl = target.track.coverUrl;
    shareText = `Listening to "${target.track.title}" by ${target.track.artist} on APU Music`;
  } else if (target.type === 'playlist' && target.playlist) {
    shareUrl = `${baseUrl}?mood=${encodeURIComponent(target.playlist.mood)}`;
    title = target.playlist.name;
    subtitle = `${target.playlist.trackIds.length} tracks · ${target.playlist.mood}`;
    shareText = `Check out my "${target.playlist.name}" playlist on APU Music`;
  } else if (target.type === 'jam' && target.jamCode) {
    shareUrl = `${baseUrl}?jam=${encodeURIComponent(target.jamCode)}`;
    title = target.jamTitle || 'APU Jam Session';
    subtitle = `Room code ${target.jamCode} · Listen together in sync`;
    shareText = `Join my live APU Music listening room (${target.jamCode})`;
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title, text: shareText, url: shareUrl });
      } catch {
        // user cancelled
      }
    }
  };

  const encodedText = encodeURIComponent(shareText);
  const encodedUrl = encodeURIComponent(shareUrl);

  const socialLinks = [
    {
      name: 'X',
      href: `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`,
    },
    {
      name: 'WhatsApp',
      href: `https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`,
    },
    {
      name: 'Telegram',
      href: `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`,
    },
    {
      name: 'Reddit',
      href: `https://www.reddit.com/submit?url=${encodedUrl}&title=${encodedText}`,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#1c1c1e] border border-zinc-200 dark:border-white/10 p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Share2 className="w-5 h-5 text-[#fa243c]" />
            <h3 className="text-lg font-display font-semibold">Share</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
            aria-label="Close share dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-4 p-3.5 rounded-2xl bg-zinc-100 dark:bg-white/[0.04] border border-zinc-200/80 dark:border-white/10">
          {coverUrl ? (
            <img
              src={coverUrl}
              alt={title}
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-xl object-cover shrink-0"
            />
          ) : (
            <div className="w-14 h-14 rounded-xl bg-[#fa243c]/15 text-[#fa243c] flex items-center justify-center font-display font-bold text-lg shrink-0">
              APU
            </div>
          )}
          <div className="min-w-0">
            <p className="font-display font-semibold text-sm truncate">{title}</p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">{subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            readOnly
            value={shareUrl}
            className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.04] text-xs font-mono text-zinc-600 dark:text-zinc-300 truncate"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="min-h-[44px] px-4 rounded-xl bg-[#fa243c] text-white font-semibold text-xs flex items-center gap-1.5 hover:bg-[#e11d38] transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied' : 'Copy Link'}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {socialLinks.map((item) => (
            <a
              key={item.name}
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.04] hover:border-[#fa243c]/60 flex items-center justify-center text-xs font-medium transition-colors whitespace-nowrap"
            >
              {item.name}
            </a>
          ))}
        </div>

        {typeof navigator !== 'undefined' && 'share' in navigator && (
          <button
            type="button"
            onClick={handleNativeShare}
            className="w-full min-h-[44px] rounded-xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 font-semibold text-sm hover:opacity-90 transition-opacity"
          >
            Share via Device Sheet
          </button>
        )}
      </div>
    </div>
  );
};
