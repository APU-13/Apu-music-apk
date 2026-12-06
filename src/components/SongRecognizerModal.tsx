import React, { useEffect, useRef, useState } from 'react';
import { AudioWaveform, ListPlus, Loader2, Mic, Play, Radio, Search, Sparkles, X } from 'lucide-react';
import type { Track } from '../types/music';
import { apiUrl } from '../utils/apiBase';
import { nativeHaptic } from '../utils/nativeBridge';
import { ytItemToTrack, type YouTubeResultItem } from './YouTubeStreamView';

interface SongRecognizerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPlayTrack: (track: Track, queueList: Track[]) => void;
  onAddToQueue: (track: Track) => void;
}

interface RecognitionResult {
  recognized: boolean;
  title: string;
  artist: string;
  album?: string;
  confidence: string;
  reason: string;
  matches: Track[];
}

const LISTEN_SECONDS = 6;

export const SongRecognizerModal: React.FC<SongRecognizerModalProps> = ({
  isOpen,
  onClose,
  onPlayTrack,
  onAddToQueue,
}) => {
  const [phase, setPhase] = useState<'idle' | 'listening' | 'analyzing' | 'result' | 'error'>('idle');
  const [secondsLeft, setSecondsLeft] = useState(LISTEN_SECONDS);
  const [micLevel, setMicLevel] = useState(0);
  const [spokenHint, setSpokenHint] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<RecognitionResult | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const cleanupRecording = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    mediaRecorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setMicLevel(0);
  };

  useEffect(() => {
    if (!isOpen) {
      cleanupRecording();
      setPhase('idle');
      setErrorMsg(null);
    }
    return () => cleanupRecording();
  }, [isOpen]);

  const submitForRecognition = async (audioBase64?: string, mimeType?: string, hint?: string) => {
    setPhase('analyzing');
    setErrorMsg(null);
    try {
      const resp = await fetch(apiUrl('/api/ai/recognize-song'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          mimeType,
          spokenHint: hint || spokenHint.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Could not identify this audio clip.');
      }
      const matches = Array.isArray(data.matches)
        ? (data.matches as YouTubeResultItem[]).map(ytItemToTrack)
        : [];
      setResult({
        recognized: Boolean(data.recognized),
        title: data.title || matches[0]?.title || 'No clear match found',
        artist: data.artist || matches[0]?.artist || '',
        album: data.album || '',
        confidence: data.confidence || 'medium',
        reason: data.reason || '',
        matches,
      });
      setPhase('result');
      nativeHaptic('medium');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Song recognition failed.');
      setPhase('error');
    }
  };

  const startListening = async () => {
    cleanupRecording();
    setResult(null);
    setErrorMsg(null);
    setSecondsLeft(LISTEN_SECONDS);
    nativeHaptic('medium');

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone access is unavailable in this browser. Type a lyric snippet below instead.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      setPhase('listening');

      // Live acoustic level meter for the Shazam radar ripple
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const dataArr = new Uint8Array(analyser.frequencyBinCount);

      const updateLevel = () => {
        analyser.getByteTimeDomainData(dataArr);
        let sum = 0;
        for (let i = 0; i < dataArr.length; i++) {
          const v = (dataArr[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / dataArr.length);
        setMicLevel(Math.min(1, rms * 4.5));
        rafRef.current = requestAnimationFrame(updateLevel);
      };
      rafRef.current = requestAnimationFrame(updateLevel);

      chunksRef.current = [];
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime, audioBitsPerSecond: 64000 })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const mime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mime });
        cleanupRecording();
        if (blob.size < 400) {
          setErrorMsg('Audio clip was too short. Try humming or holding your phone closer to the speaker.');
          setPhase('error');
          return;
        }
        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          void submitForRecognition(dataUrl, mime);
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();

      let remaining = LISTEN_SECONDS;
      timerRef.current = window.setInterval(() => {
        remaining -= 1;
        setSecondsLeft(Math.max(0, remaining));
        if (remaining <= 0) {
          if (timerRef.current !== null) {
            window.clearInterval(timerRef.current);
            timerRef.current = null;
          }
          if (recorder.state === 'recording') {
            recorder.stop();
          }
        }
      }, 1000);
    } catch (err) {
      cleanupRecording();
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Microphone permission denied. You can also type a lyric line or melody description below.'
      );
      setPhase('error');
    }
  };

  const stopEarlyAndAnalyze = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[88] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#111116] border border-white/15 text-white p-5 space-y-5 shadow-2xl max-h-[90dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#fa243c]/18 text-[#fa243c] flex items-center justify-center">
              <AudioWaveform className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base">Hum &amp; Song Recognizer</h2>
              <p className="text-[11px] text-white/60">Hum a tune or listen to nearby music</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close song recognizer"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Acoustic Shazam-Style Radar Stage */}
        <div className="py-5 flex flex-col items-center justify-center text-center space-y-4">
          <div className="relative flex items-center justify-center w-40 h-40">
            {/* Dynamic sound-reactive rings */}
            <div
              className={`absolute inset-0 rounded-full border border-[#fa243c]/30 transition-transform duration-150 ${
                phase === 'listening' ? 'opacity-100' : 'opacity-25'
              }`}
              style={{
                transform: `scale(${1 + micLevel * 0.42})`,
              }}
            />
            <div
              className={`absolute inset-4 rounded-full bg-[#fa243c]/12 transition-transform duration-150 ${
                phase === 'listening' ? 'opacity-100' : 'opacity-30'
              }`}
              style={{
                transform: `scale(${1 + micLevel * 0.25})`,
              }}
            />

            <button
              type="button"
              onClick={() => {
                if (phase === 'listening') stopEarlyAndAnalyze();
                else if (phase !== 'analyzing') void startListening();
              }}
              disabled={phase === 'analyzing'}
              className="relative z-10 w-24 h-24 rounded-full apu-accent-bg text-white shadow-[0_12px_40px_rgba(250,36,60,0.55)] flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform"
              aria-label={phase === 'listening' ? 'Stop listening and identify' : 'Start listening'}
            >
              {phase === 'analyzing' ? (
                <Loader2 className="w-8 h-8 animate-spin" />
              ) : phase === 'listening' ? (
                <>
                  <Radio className="w-7 h-7 animate-pulse" />
                  <span className="text-[11px] font-mono font-bold">{secondsLeft}s</span>
                </>
              ) : (
                <>
                  <Mic className="w-8 h-8" />
                  <span className="text-[10px] font-bold tracking-wide">TAP</span>
                </>
              )}
            </button>
          </div>

          <div className="space-y-1">
            <p className="font-display font-bold text-sm">
              {phase === 'idle' && 'Tap to Listen or Hum a Melody'}
              {phase === 'listening' && 'Listening... Hum, sing, or hold near speaker'}
              {phase === 'analyzing' && 'Identifying melody & matching on YouTube Music...'}
              {phase === 'result' && (result?.matches.length ? 'Match Found!' : 'Closest Match')}
              {phase === 'error' && 'Could not capture audio'}
            </p>
            <p className="text-xs text-white/55">
              {phase === 'listening'
                ? 'Tap the center button anytime to identify early'
                : 'Works with Bollywood, Punjabi, Bengali, K-Pop & Global tracks'}
            </p>
          </div>
        </div>

        {/* Or type remembered lyrics / hummed phrase */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (spokenHint.trim().length >= 3) {
              void submitForRecognition(undefined, undefined, spokenHint.trim());
            }
          }}
          className="flex items-center gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-white/45 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={spokenHint}
              onChange={(e) => setSpokenHint(e.target.value)}
              placeholder="Or type a lyric line you remember..."
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-white/[0.07] border border-white/10 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-[#fa243c]"
            />
          </div>
          <button
            type="submit"
            disabled={spokenHint.trim().length < 3 || phase === 'analyzing'}
            className="h-10 px-3.5 rounded-xl bg-white text-black font-semibold text-xs disabled:opacity-40 whitespace-nowrap"
          >
            Find
          </button>
        </form>

        {errorMsg && (
          <div className="rounded-xl border border-[#fa243c]/40 bg-[#fa243c]/12 px-3.5 py-2.5 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* Recognized Results */}
        {phase === 'result' && result && (
          <div className="space-y-3 pt-1">
            {result.reason && (
              <p className="text-xs text-white/65 flex items-start gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#fa243c] shrink-0 mt-0.5" />
                <span>{result.reason}</span>
              </p>
            )}

            {result.matches.length > 0 ? (
              <div className="space-y-2">
                {result.matches.slice(0, 3).map((track, idx) => (
                  <div
                    key={track.id}
                    className={`rounded-2xl p-2.5 border flex items-center gap-3 ${
                      idx === 0
                        ? 'border-[#fa243c]/45 bg-[#fa243c]/12'
                        : 'border-white/10 bg-white/[0.04]'
                    }`}
                  >
                    <img
                      src={track.coverUrl}
                      alt={track.title}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-xl object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-display font-bold text-xs sm:text-sm truncate">{track.title}</p>
                      <p className="text-[11px] text-white/65 truncate">{track.artist}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onAddToQueue(track);
                        }}
                        aria-label="Add to queue"
                        className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
                      >
                        <ListPlus className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onPlayTrack(track, result.matches);
                          onClose();
                        }}
                        className="h-9 px-3 rounded-xl apu-accent-bg text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        Play
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-center space-y-1">
                <p className="font-display font-semibold text-sm">{result.title}</p>
                {result.artist && <p className="text-xs text-white/60">{result.artist}</p>}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
