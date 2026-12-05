import React, { useEffect, useRef, useState } from 'react';
import { apiUrl } from '../utils/apiBase';
import { Mic, MicOff, Send, X } from 'lucide-react';
import type { Track } from '../types/music';

export interface VoiceActionResult {
  action: string;
  trackIds: string[];
  sleepMinutes: number;
  moodQuery: string;
  youtubeQuery?: string;
  confirmation: string;
}

interface VoiceControlModalProps {
  isOpen: boolean;
  onClose: () => void;
  catalog: Track[];
  onExecuteAction: (result: VoiceActionResult) => void;
}

const EXAMPLE_COMMANDS = [
  'Stream lofi beats on YouTube',
  'Play something calm for midnight focus',
  'Set sleep timer to 15 minutes',
  'Open equalizer',
  'Turn on offline mode',
  'Make a rainy commute playlist',
];

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
  isFinal: boolean;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const VoiceControlModal: React.FC<VoiceControlModalProps> = ({
  isOpen,
  onClose,
  catalog,
  onExecuteAction,
}) => {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [statusMessage, setStatusMessage] = useState('Tap the microphone or type a natural command.');
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const SpeechRecognitionCtor =
    typeof window !== 'undefined'
      ? (
          window as unknown as {
            SpeechRecognition?: new () => SpeechRecognitionInstance;
            webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
          }
        ).SpeechRecognition ||
        (
          window as unknown as {
            webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
          }
        ).webkitSpeechRecognition
      : undefined;

  useEffect(() => {
    if (!isOpen && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
    }
  }, [isOpen]);

  const tryFastLocalCommand = (raw: string): VoiceActionResult | null => {
    const q = raw.toLowerCase().trim();
    if (q === 'pause' || q === 'pause music' || q === 'pause playback' || q === 'stop') {
      return { action: 'pause', trackIds: [], sleepMinutes: 0, moodQuery: '', confirmation: 'Playback paused.' };
    }
    if (q === 'play' || q === 'resume' || q === 'resume playback') {
      return { action: 'play', trackIds: [], sleepMinutes: 0, moodQuery: '', confirmation: 'Resuming playback.' };
    }
    if (q === 'next' || q === 'next track' || q === 'next song' || q === 'skip') {
      return { action: 'next', trackIds: [], sleepMinutes: 0, moodQuery: '', confirmation: 'Skipped to next track.' };
    }
    if (q === 'previous' || q === 'previous track' || q === 'go back') {
      return { action: 'previous', trackIds: [], sleepMinutes: 0, moodQuery: '', confirmation: 'Returned to previous track.' };
    }
    if (q.includes('volume up') || q.includes('louder')) {
      return { action: 'volume_up', trackIds: [], sleepMinutes: 0, moodQuery: '', confirmation: 'Increased volume.' };
    }
    if (q.includes('volume down') || q.includes('quieter')) {
      return { action: 'volume_down', trackIds: [], sleepMinutes: 0, moodQuery: '', confirmation: 'Lowered volume.' };
    }
    if (q.includes('offline mode on') || q.includes('turn on offline') || q.includes('enable offline')) {
      return { action: 'offline_on', trackIds: [], sleepMinutes: 0, moodQuery: '', confirmation: 'Offline listening mode enabled.' };
    }
    if (q.includes('offline mode off') || q.includes('turn off offline') || q.includes('go online')) {
      return { action: 'offline_off', trackIds: [], sleepMinutes: 0, moodQuery: '', confirmation: 'Offline listening mode disabled.' };
    }
    if (q.includes('light mode')) {
      return { action: 'theme_light', trackIds: [], sleepMinutes: 0, moodQuery: '', confirmation: 'Switched to Light Mode.' };
    }
    if (q.includes('dark mode')) {
      return { action: 'theme_dark', trackIds: [], sleepMinutes: 0, moodQuery: '', confirmation: 'Switched to Dark Mode.' };
    }
    if (q.includes('open equalizer') || q === 'equalizer' || q === 'eq') {
      return { action: 'open_eq', trackIds: [], sleepMinutes: 0, moodQuery: '', confirmation: 'Opening 15-band Equalizer.' };
    }
    if (q.includes('open lyrics') || q === 'show lyrics') {
      return { action: 'open_lyrics', trackIds: [], sleepMinutes: 0, moodQuery: '', confirmation: 'Opening synced lyrics view.' };
    }
    if (q === 'open youtube' || q === 'youtube' || q === 'youtube music') {
      return { action: 'open_youtube', trackIds: [], sleepMinutes: 0, moodQuery: '', youtubeQuery: '', confirmation: 'Opening YouTube Music streaming.' };
    }
    const ytMatch = q.match(/(?:stream|play|search|find)\s+(.+?)\s+(?:on|from)\s+youtube/i) || q.match(/^youtube\s+(.+)/i);
    if (ytMatch && ytMatch[1]) {
      const ytQ = ytMatch[1].trim();
      return {
        action: 'youtube_search',
        trackIds: [],
        sleepMinutes: 0,
        moodQuery: '',
        youtubeQuery: ytQ,
        confirmation: `Searching YouTube Music for "${ytQ}".`,
      };
    }
    const timerMatch = q.match(/sleep timer.*?(\d+)/);
    if (timerMatch) {
      const mins = Math.max(1, Math.min(240, Number(timerMatch[1])));
      return {
        action: 'sleep_timer',
        trackIds: [],
        sleepMinutes: mins,
        moodQuery: '',
        confirmation: `Sleep timer set for ${mins} minutes.`,
      };
    }
    return null;
  };

  const processTranscript = async (text: string) => {
    const cleaned = text.trim();
    if (!cleaned) return;
    setErrorMsg(null);

    const local = tryFastLocalCommand(cleaned);
    if (local) {
      setStatusMessage(local.confirmation);
      onExecuteAction(local);
      return;
    }

    if (!navigator.onLine) {
      // Offline natural-language fallback matching local catalog
      const lower = cleaned.toLowerCase();
      const matched = catalog
        .filter(
          (t) =>
            t.title.toLowerCase().includes(lower) ||
            t.artist.toLowerCase().includes(lower) ||
            t.genre.toLowerCase().includes(lower) ||
            t.mood.toLowerCase().includes(lower)
        )
        .map((t) => t.id);
      const res: VoiceActionResult = {
        action: matched.length > 0 ? 'play_track' : 'search',
        trackIds: matched,
        sleepMinutes: 0,
        moodQuery: '',
        confirmation:
          matched.length > 0
            ? `Found ${matched.length} offline catalog match${matched.length > 1 ? 'es' : ''}.`
            : 'No offline tracks matched that query.',
      };
      setStatusMessage(res.confirmation);
      onExecuteAction(res);
      return;
    }

    setIsProcessing(true);
    setStatusMessage('Understanding your request...');
    try {
      const resp = await fetch(apiUrl('/api/ai/voice-search'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: cleaned,
          catalog: catalog.map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            album: t.album,
            genre: t.genre,
            mood: t.mood,
          })),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Voice search request failed.');
      }
      setStatusMessage(data.confirmation || 'Done.');
      onExecuteAction(data as VoiceActionResult);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to process voice command.';
      setErrorMsg(msg);
      setStatusMessage('Could not complete smart voice lookup.');
    } finally {
      setIsProcessing(false);
    }
  };

  const toggleMic = () => {
    setErrorMsg(null);
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    if (!SpeechRecognitionCtor) {
      setErrorMsg('Browser speech recognition is unavailable here. Type your command below instead.');
      return;
    }

    const rec = new SpeechRecognitionCtor();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = 'en-US';
    recognitionRef.current = rec;

    let finalSpoken = '';
    rec.onresult = (event) => {
      let combined = '';
      for (let i = 0; i < event.results.length; i++) {
        combined += event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalSpoken = combined;
        }
      }
      setTranscript(combined);
    };

    rec.onerror = (ev) => {
      setIsListening(false);
      setErrorMsg(`Microphone error: ${ev.error}. You can still type commands below.`);
    };

    rec.onend = () => {
      setIsListening(false);
      if (finalSpoken.trim()) {
        void processTranscript(finalSpoken);
      }
    };

    setTranscript('');
    setStatusMessage('Listening... speak your song or command');
    setIsListening(true);
    rec.start();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#1c1c1e] border border-zinc-200 dark:border-white/10 p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-display font-semibold">Voice Control & Search</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Hands-free playback commands and natural-language song discovery
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
            aria-label="Close voice control"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col items-center py-4 space-y-4">
          <button
            type="button"
            onClick={toggleMic}
            className={`w-20 h-20 rounded-full flex items-center justify-center transition-all shadow-lg ${
              isListening
                ? 'bg-red-500 text-white scale-105 ring-8 ring-red-500/20'
                : 'bg-[#fa243c] text-white hover:bg-[#e11d38]'
            }`}
            aria-label={isListening ? 'Stop listening' : 'Start voice listening'}
          >
            {isListening ? <MicOff className="w-8 h-8" /> : <Mic className="w-8 h-8" />}
          </button>

          <p className="text-sm font-medium text-center min-h-[20px]">
            {isProcessing ? 'Analyzing command...' : statusMessage}
          </p>

          {errorMsg && (
            <p className="text-xs text-red-600 dark:text-red-400 text-center max-w-sm">
              {errorMsg}
            </p>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void processTranscript(transcript);
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Say or type: 'Play warm late-night jazz'"
            className="flex-1 min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.04] text-sm focus:outline-none focus:border-[#fa243c]"
          />
          <button
            type="submit"
            disabled={isProcessing || !transcript.trim()}
            className="min-h-[44px] px-4 rounded-xl bg-[#fa243c] text-white font-semibold text-sm flex items-center gap-1.5 disabled:opacity-40 hover:bg-[#e11d38] transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            Run
          </button>
        </form>

        <div className="space-y-2 pt-2 border-t border-zinc-200 dark:border-white/10">
          <p className="text-xs text-zinc-500 dark:text-zinc-400 font-medium">Try saying or tapping</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {EXAMPLE_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => {
                  setTranscript(cmd);
                  void processTranscript(cmd);
                }}
                className="text-left px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03] hover:border-[#fa243c]/50 text-xs text-zinc-700 dark:text-zinc-300 transition-colors truncate"
              >
                “{cmd}”
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
