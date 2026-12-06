import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  Check,
  Download,
  FolderOpen,
  Loader2,
  Music2,
  Pause,
  Play,
  Scissors,
  Search,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import type { Track } from '../types/music';
import { getOfflineAudioBlob } from '../services/offlineVault';
import { synthesizeTrackWav } from '../audio/trackSynthesizer';
import {
  hasNativeAndroidEngine,
  nativeHaptic,
  nativeSetPhoneRingtone,
} from '../utils/nativeBridge';

interface RingtoneMakerViewProps {
  tracks: Track[];
  downloadedIds: Set<string>;
  onDownloadTrackForRingtone: (track: Track) => Promise<void>;
  onNotify: (msg: string) => void;
}

type RingtoneTargetType = 'ringtone' | 'notification' | 'alarm';

function fmtClip(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rem = (s % 60).toFixed(1).padStart(4, '0');
  return `${m}:${rem}`;
}

function encodeAudioBufferToWavBlob(
  buffer: AudioBuffer,
  startSec: number,
  endSec: number,
  fadeIn: boolean,
  fadeOut: boolean
): Blob {
  const sampleRate = buffer.sampleRate;
  const channels = Math.min(2, buffer.numberOfChannels);
  const startSample = Math.max(0, Math.floor(startSec * sampleRate));
  const endSample = Math.min(buffer.length, Math.floor(endSec * sampleRate));
  const frameCount = Math.max(1, endSample - startSample);

  const bytesPerSample = 2;
  const blockAlign = channels * bytesPerSample;
  const dataSize = frameCount * blockAlign;
  const out = new ArrayBuffer(44 + dataSize);
  const view = new DataView(out);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const fadeSamples = Math.min(Math.floor(frameCount * 0.25), Math.floor(sampleRate * 1.2));
  const channelArrays: Float32Array[] = [];
  for (let ch = 0; ch < channels; ch++) {
    channelArrays.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < frameCount; i++) {
    let env = 1;
    if (fadeIn && fadeSamples > 0 && i < fadeSamples) {
      env *= i / fadeSamples;
    }
    if (fadeOut && fadeSamples > 0 && i > frameCount - fadeSamples) {
      env *= (frameCount - i) / fadeSamples;
    }
    for (let ch = 0; ch < channels; ch++) {
      const sample = Math.max(-1, Math.min(1, (channelArrays[ch][startSample + i] || 0) * env));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([out], { type: 'audio/wav' });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const raw = typeof reader.result === 'string' ? reader.result : '';
      const idx = raw.indexOf(',');
      resolve(idx >= 0 ? raw.slice(idx + 1) : raw);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export const RingtoneMakerView: React.FC<RingtoneMakerViewProps> = ({
  tracks,
  downloadedIds,
  onDownloadTrackForRingtone,
  onNotify,
}) => {
  const [searchText, setSearchText] = useState('');
  const [selectedTrack, setSelectedTrack] = useState<Track | null>(null);
  const [customFileName, setCustomFileName] = useState<string>('');
  const [decodedBuffer, setDecodedBuffer] = useState<AudioBuffer | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [totalDuration, setTotalDuration] = useState<number>(30);
  const [startSec, setStartSec] = useState<number>(0);
  const [endSec, setEndSec] = useState<number>(28);
  const [fadeIn, setFadeIn] = useState<boolean>(true);
  const [fadeOut, setFadeOut] = useState<boolean>(true);
  const [ringtoneName, setRingtoneName] = useState<string>('APU Ringtone');
  const [targetType, setTargetType] = useState<RingtoneTargetType>('ringtone');
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [applying, setApplying] = useState(false);
  const [peaks, setPeaks] = useState<number[]>([]);

  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const isNative = hasNativeAndroidEngine();

  const stopPreview = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    setIsPreviewing(false);
  };

  useEffect(() => {
    return () => {
      stopPreview();
      if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl);
    };
  }, [previewBlobUrl]);

  const computePeaks = (buf: AudioBuffer) => {
    const bars = 48;
    const ch = buf.getChannelData(0);
    const step = Math.max(1, Math.floor(ch.length / bars));
    const arr: number[] = [];
    for (let i = 0; i < bars; i++) {
      let max = 0.08;
      const start = i * step;
      const limit = Math.min(ch.length, start + Math.min(step, 2000));
      for (let j = start; j < limit; j += 8) {
        const v = Math.abs(ch[j]);
        if (v > max) max = v;
      }
      arr.push(Math.min(1, max));
    }
    setPeaks(arr);
  };

  const loadAudioBlobForEditing = async (blob: Blob, label: string) => {
    setLoadingAudio(true);
    stopPreview();
    try {
      const arrayBuf = await blob.arrayBuffer();
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      void ctx.close().catch(() => {});

      const dur = Math.max(1, decoded.duration);
      setDecodedBuffer(decoded);
      computePeaks(decoded);
      setTotalDuration(dur);
      setStartSec(0);
      setEndSec(Math.min(dur, 30));
      setRingtoneName(label.slice(0, 40));

      if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl);
      const url = URL.createObjectURL(blob);
      setPreviewBlobUrl(url);
    } catch {
      onNotify('Could not decode audio file — try an MP3, WAV, or M4A file.');
    } finally {
      setLoadingAudio(false);
    }
  };

  const handleSelectTrack = async (track: Track) => {
    setSelectedTrack(track);
    setCustomFileName('');
    setRingtoneName(`${track.title} - ${track.artist}`.slice(0, 42));
    stopPreview();

    const isNativeOffline = isNative && (downloadedIds.has(track.id) || Boolean(track.localUri));
    if (isNativeOffline) {
      // Native Android trims directly on-device via MediaExtractor + MediaMuxer with zero RAM spikes!
      const dur = Math.max(5, track.duration || 180);
      setDecodedBuffer(null);
      setPreviewBlobUrl(null);
      setTotalDuration(dur);
      setStartSec(0);
      setEndSec(Math.min(dur, 30));
      setPeaks(
        Array.from({ length: 48 }, (_, i) =>
          Math.max(0.2, Math.min(0.95, 0.45 + Math.sin(i * 0.55) * 0.3 + Math.cos(i * 1.1) * 0.2))
        )
      );
      return;
    }

    // Web / Offline Vault / Studio track
    let blob = await getOfflineAudioBlob(track.id);
    if (!blob && track.source !== 'youtube') {
      blob = synthesizeTrackWav(track);
    }
    if (blob) {
      await loadAudioBlobForEditing(blob, `${track.title} - ${track.artist}`);
    } else {
      // YouTube track not yet downloaded: show ready-to-download state
      const dur = Math.max(5, track.duration || 180);
      setDecodedBuffer(null);
      setPreviewBlobUrl(null);
      setTotalDuration(dur);
      setStartSec(0);
      setEndSec(Math.min(dur, 30));
      setPeaks(
        Array.from({ length: 48 }, (_, i) =>
          Math.max(0.2, Math.min(0.95, 0.45 + Math.sin(i * 0.5) * 0.32))
        )
      );
    }
  };

  const handleUploadLocalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedTrack(null);
    const cleanName = file.name.replace(/\.[^.]+$/, '');
    setCustomFileName(cleanName);
    await loadAudioBlobForEditing(file, cleanName);
  };

  const togglePreviewClip = () => {
    nativeHaptic('light');
    if (isPreviewing) {
      stopPreview();
      return;
    }
    if (!previewBlobUrl) {
      onNotify('Select a local audio file or download this song first to preview the trimmed clip.');
      return;
    }
    if (!previewAudioRef.current) {
      previewAudioRef.current = new Audio();
    }
    const audio = previewAudioRef.current;
    audio.src = previewBlobUrl;
    audio.currentTime = startSec;
    audio.ontimeupdate = () => {
      if (audio.currentTime >= endSec) {
        audio.currentTime = startSec;
      }
    };
    void audio.play().then(() => setIsPreviewing(true)).catch(() => {
      onNotify('Tap Preview once more to play clip.');
    });
  };

  const applyClipPreset = (lenSec: number) => {
    nativeHaptic('light');
    const nextEnd = Math.min(totalDuration, startSec + lenSec);
    setEndSec(Math.max(startSec + 2, nextEnd));
  };

  const handleExportOrSetRingtone = async (setDirectlyOnPhone: boolean) => {
    nativeHaptic('medium');
    if (endSec - startSec < 1) {
      onNotify('Select at least 1 second for your ringtone clip.');
      return;
    }
    setApplying(true);
    try {
      // Path A: Decoded WebAudio buffer (uploaded local file, offline vault, or studio audio)
      if (decodedBuffer) {
        const wavBlob = encodeAudioBufferToWavBlob(decodedBuffer, startSec, endSec, fadeIn, fadeOut);
        if (setDirectlyOnPhone && isNative) {
          const b64 = await blobToBase64(wavBlob);
          const res = await nativeSetPhoneRingtone({
            title: ringtoneName.trim() || 'APU Ringtone',
            base64Wav: b64,
            startSec,
            endSec,
            type: targetType,
          });
          if (res?.needsPermission) {
            onNotify('Allow "Modify System Settings" for APU Music, then tap Set as Ringtone again.');
          } else if (res?.success) {
            onNotify(`Set "${ringtoneName.trim() || 'APU Ringtone'}" as your phone ${targetType}!`);
          } else {
            onNotify(res?.message || 'Could not apply ringtone on this device.');
          }
          return;
        }

        // Download trimmed .wav clip
        const url = URL.createObjectURL(wavBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${(ringtoneName || 'APU_Ringtone').replace(/[^a-z0-9]+/gi, '_')}.wav`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        onNotify(`Saved trimmed ringtone "${ringtoneName}".`);
        return;
      }

      // Path B: Native Android downloaded / MediaStore track trimmed directly on-device
      if (selectedTrack && isNative) {
        if (!downloadedIds.has(selectedTrack.id) && !selectedTrack.localUri) {
          onNotify('Downloading track first so you can cut it as a ringtone...');
          await onDownloadTrackForRingtone(selectedTrack);
        }
        const res = await nativeSetPhoneRingtone({
          title: ringtoneName.trim() || selectedTrack.title,
          trackId: selectedTrack.id,
          videoId: selectedTrack.youtubeVideoId || '',
          localUri: selectedTrack.localUri || '',
          startSec,
          endSec,
          type: targetType,
        });
        if (res?.needsPermission) {
          onNotify('Allow "Modify System Settings" for APU Music, then tap Set as Ringtone again.');
        } else if (res?.success) {
          onNotify(`Trimmed & set "${ringtoneName.trim() || selectedTrack.title}" as your phone ${targetType}!`);
        } else {
          onNotify(res?.message || 'Download this song or upload a local file to set as ringtone.');
        }
        return;
      }

      onNotify('Upload a local audio file or pick a downloaded/studio track to export your ringtone.');
    } catch {
      onNotify('Ringtone creation failed — try a shorter clip or local audio file.');
    } finally {
      setApplying(false);
    }
  };

  const filteredTracks = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const sorted = [...tracks].sort((a, b) => {
      const aReady = (downloadedIds.has(a.id) || Boolean(a.localUri) || a.source !== 'youtube') ? 1 : 0;
      const bReady = (downloadedIds.has(b.id) || Boolean(b.localUri) || b.source !== 'youtube') ? 1 : 0;
      return bReady - aReady;
    });
    if (!q) return sorted.slice(0, 30);
    return sorted
      .filter((t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q))
      .slice(0, 30);
  }, [tracks, downloadedIds, searchText]);

  const clipDuration = Math.max(0, endSec - startSec);
  const startPct = (startSec / Math.max(1, totalDuration)) * 100;
  const endPct = (endSec / Math.max(1, totalDuration)) * 100;

  return (
    <div className="space-y-6 pb-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold apu-accent-text inline-flex items-center gap-1.5">
            <Scissors className="w-3.5 h-3.5" />
            APU Music Studio Tool
          </p>
          <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight mt-0.5">
            Ringtone Maker
          </h2>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            Cut any downloaded song or local phone music and set it directly as your ringtone.
          </p>
        </div>

        <label className="min-h-[42px] px-4 rounded-xl apu-accent-bg text-white text-xs font-display font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-md whitespace-nowrap">
          <FolderOpen className="w-4 h-4" />
          Choose Local Audio File
          <input
            type="file"
            accept="audio/*"
            onChange={(e) => void handleUploadLocalFile(e)}
            className="hidden"
          />
        </label>
      </div>

      {/* Main Trimmer Workbench */}
      <section className="rounded-3xl border border-zinc-200/80 dark:border-white/10 bg-white dark:bg-[#141418] p-5 sm:p-6 space-y-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl apu-accent-soft border apu-accent-ring flex items-center justify-center shrink-0 overflow-hidden">
              {selectedTrack?.coverUrl ? (
                <img
                  src={selectedTrack.coverUrl}
                  alt={selectedTrack.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <BellRing className="w-5 h-5 apu-accent-text" />
              )}
            </div>
            <div className="min-w-0">
              <p className="font-display font-bold text-sm sm:text-base truncate">
                {selectedTrack?.title || customFileName || 'Pick a song below or upload local audio'}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {loadingAudio
                  ? 'Analyzing waveform...'
                  : `Selected Clip: ${fmtClip(startSec)} → ${fmtClip(endSec)} (${clipDuration.toFixed(1)}s)`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {[15, 30, 40].map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => applyClipPreset(sec)}
                className="px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-white/[0.07] hover:bg-zinc-200 dark:hover:bg-white/[0.12] text-[11px] font-semibold"
              >
                {sec}s
              </button>
            ))}
            <button
              type="button"
              onClick={togglePreviewClip}
              disabled={loadingAudio}
              className="min-h-[38px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-black text-xs font-display font-bold inline-flex items-center gap-1.5"
            >
              {isPreviewing ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              {isPreviewing ? 'Stop' : 'Preview'}
            </button>
          </div>
        </div>

        {/* Visual Waveform Trim Region */}
        <div className="relative h-24 rounded-2xl bg-zinc-100 dark:bg-black/60 border border-zinc-200/80 dark:border-white/10 px-3 py-4 overflow-hidden flex items-center gap-1">
          {/* Highlighted Selected Window */}
          <div
            className="absolute top-0 bottom-0 apu-accent-soft border-x-2 border-current pointer-events-none"
            style={{
              left: `${startPct}%`,
              width: `${Math.max(2, endPct - startPct)}%`,
            }}
          />
          {(peaks.length > 0 ? peaks : Array.from({ length: 48 }, () => 0.35)).map((val, i) => {
            const barPct = (i / 47) * 100;
            const inRange = barPct >= startPct && barPct <= endPct;
            return (
              <div
                key={i}
                className={`flex-1 rounded-full transition-opacity ${
                  inRange ? 'apu-accent-bg opacity-95' : 'bg-zinc-400/40 dark:bg-white/20 opacity-45'
                }`}
                style={{ height: `${Math.max(16, Math.round(val * 100))}%` }}
              />
            );
          })}
        </div>

        {/* Start & End Precision Sliders */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-semibold">
              <span>Start Time</span>
              <span className="font-mono apu-accent-text">{fmtClip(startSec)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(1, totalDuration - 1)}
              step={0.1}
              value={startSec}
              onChange={(e) => {
                const v = Number(e.target.value);
                setStartSec(Math.min(v, endSec - 1));
              }}
              className="w-full apu-range"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-semibold">
              <span>End Time</span>
              <span className="font-mono apu-accent-text">{fmtClip(endSec)}</span>
            </div>
            <input
              type="range"
              min={1}
              max={Math.max(2, totalDuration)}
              step={0.1}
              value={endSec}
              onChange={(e) => {
                const v = Number(e.target.value);
                setEndSec(Math.max(v, startSec + 1));
              }}
              className="w-full apu-range"
            />
          </div>
        </div>

        {/* Ringtone Name, Type & Fade Options */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 block mb-1">
              Ringtone Name
            </label>
            <input
              type="text"
              value={ringtoneName}
              onChange={(e) => setRingtoneName(e.target.value)}
              placeholder="My APU Ringtone"
              className="w-full h-10 px-3.5 rounded-xl bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200 dark:border-white/10 text-xs font-medium"
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 block mb-1">
              Set As
            </label>
            <select
              value={targetType}
              onChange={(e) => setTargetType(e.target.value as RingtoneTargetType)}
              className="w-full h-10 px-3 rounded-xl bg-zinc-100 dark:bg-[#1c1c20] border border-zinc-200 dark:border-white/10 text-xs font-semibold"
            >
              <option value="ringtone">Phone Ringtone</option>
              <option value="notification">Notification Tone</option>
              <option value="alarm">Alarm Sound</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setFadeIn((v) => !v)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 ${
                fadeIn
                  ? 'apu-accent-soft apu-accent-ring'
                  : 'border-zinc-200 dark:border-white/10 text-zinc-500'
              }`}
            >
              {fadeIn && <Check className="w-3 h-3" />}
              Smooth Fade-In
            </button>
            <button
              type="button"
              onClick={() => setFadeOut((v) => !v)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 ${
                fadeOut
                  ? 'apu-accent-soft apu-accent-ring'
                  : 'border-zinc-200 dark:border-white/10 text-zinc-500'
              }`}
            >
              {fadeOut && <Check className="w-3 h-3" />}
              Smooth Fade-Out
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={applying || (!decodedBuffer && !selectedTrack)}
              onClick={() => void handleExportOrSetRingtone(false)}
              className="min-h-[42px] px-4 rounded-xl bg-zinc-200/80 dark:bg-white/10 hover:bg-zinc-300 dark:hover:bg-white/15 text-xs font-display font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              Save WAV Clip
            </button>

            <button
              type="button"
              disabled={applying || (!decodedBuffer && !selectedTrack)}
              onClick={() => void handleExportOrSetRingtone(true)}
              className="min-h-[42px] px-5 rounded-xl apu-accent-bg text-white text-xs font-display font-bold inline-flex items-center gap-2 shadow-lg disabled:opacity-50"
            >
              {applying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Smartphone className="w-4 h-4" />}
              {isNative ? `Set as Phone ${targetType}` : 'Export Ringtone'}
            </button>
          </div>
        </div>
      </section>

      {/* Pick From Downloaded / Local / Library Songs */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="font-display font-bold text-base inline-flex items-center gap-2">
            <Music2 className="w-4 h-4 apu-accent-text" />
            Select from Downloaded &amp; Local Songs
          </h3>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Filter songs..."
              className="w-full h-9 pl-9 pr-3 rounded-xl bg-zinc-100 dark:bg-[#1c1c1e] border border-zinc-200 dark:border-white/10 text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {filteredTracks.map((t) => {
            const isReadyOffline = downloadedIds.has(t.id) || Boolean(t.localUri) || t.source !== 'youtube';
            const active = selectedTrack?.id === t.id;
            return (
              <div
                key={t.id}
                className={`p-3 rounded-2xl border flex items-center gap-3 transition-colors ${
                  active
                    ? 'apu-accent-soft apu-accent-ring'
                    : 'border-zinc-200/80 dark:border-white/10 bg-white dark:bg-[#1c1c1e]'
                }`}
              >
                <img
                  src={t.coverUrl}
                  alt={t.title}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-xl object-cover shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="font-display font-bold text-xs sm:text-sm truncate">{t.title}</p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    {t.artist} · {isReadyOffline ? 'Ready to cut' : 'Tap Download'}
                  </p>
                </div>

                {isReadyOffline ? (
                  <button
                    type="button"
                    onClick={() => void handleSelectTrack(t)}
                    className="px-3 py-1.5 rounded-xl apu-accent-bg text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                  >
                    <Scissors className="w-3 h-3" />
                    Cut
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      await onDownloadTrackForRingtone(t);
                      void handleSelectTrack(t);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-zinc-200/80 dark:bg-white/10 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
                  >
                    <Sparkles className="w-3 h-3" />
                    Download &amp; Cut
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
