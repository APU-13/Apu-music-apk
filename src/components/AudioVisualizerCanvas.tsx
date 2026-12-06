import React, { useEffect, useRef } from 'react';
import { audioEngine } from '../audio/audioEngine';

interface AudioVisualizerCanvasProps {
  enabled: boolean;
  isPlaying: boolean;
  primaryRgb: string;
  secondaryRgb: string;
  bpm?: number;
  className?: string;
}

/**
 * Lightweight, GPU-friendly ambient audio waveform visualizer.
 * Runs ONLY while enabled, playing, and page is visible; throttled to ~38fps
 * with zero shadowBlur so mobile phones stay silky smooth and cool.
 */
export const AudioVisualizerCanvas: React.FC<AudioVisualizerCanvasProps> = React.memo(
  ({ enabled, isPlaying, primaryRgb, secondaryRgb, bpm = 110, className = '' }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    useEffect(() => {
      if (!enabled) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { alpha: true });
      if (!ctx) return;

      const BAR_COUNT = 28;
      const freqBuf = new Uint8Array(new ArrayBuffer(128));
      const smoothed = new Float32Array(BAR_COUNT);
      let rafId = 0;
      let lastDraw = 0;
      const beatFreq = Math.max(1.1, Math.min(3.2, (bpm || 110) / 60));

      const draw = (now: number) => {
        if (document.hidden) {
          rafId = window.requestAnimationFrame(draw);
          return;
        }
        if (now - lastDraw < 26) {
          rafId = window.requestAnimationFrame(draw);
          return;
        }
        lastDraw = now;

        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);

        let hasLiveFft = false;
        if (isPlaying && audioEngine.getFrequencyData(freqBuf)) {
          let energy = 0;
          for (let i = 0; i < 32; i++) energy += freqBuf[i];
          hasLiveFft = energy > 60;
        }

        const t = now * 0.001;
        const gap = 4;
        const barW = Math.max(3, (w - gap * (BAR_COUNT - 1)) / BAR_COUNT);
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, `rgba(${primaryRgb}, 0.85)`);
        grad.addColorStop(0.5, `rgba(255, 255, 255, 0.85)`);
        grad.addColorStop(1, `rgba(${secondaryRgb}, 0.85)`);
        ctx.fillStyle = grad;

        for (let i = 0; i < BAR_COUNT; i++) {
          let target = 0.08;
          if (isPlaying) {
            if (hasLiveFft) {
              const bin = Math.min(freqBuf.length - 1, Math.floor((i / BAR_COUNT) * 68) + 2);
              target = Math.max(0.1, (freqBuf[bin] / 255) * 0.95);
            } else {
              // Musical harmonic waveform synced to track BPM for YouTube/Native Android streams
              const centerWeight = 1 - Math.abs((i / (BAR_COUNT - 1)) * 2 - 1) * 0.55;
              const waveA = Math.sin(t * beatFreq * 2.4 + i * 0.42) * 0.32 + 0.38;
              const waveB = Math.cos(t * beatFreq * 1.35 - i * 0.28) * 0.22 + 0.25;
              target = Math.max(0.12, Math.min(0.95, (waveA + waveB) * centerWeight));
            }
          }

          smoothed[i] += (target - smoothed[i]) * 0.24;
          const barH = Math.max(4, smoothed[i] * h);
          const x = i * (barW + gap);
          const y = (h - barH) * 0.5;
          const r = Math.min(barW * 0.5, 4);

          ctx.beginPath();
          ctx.roundRect(x, y, barW, barH, r);
          ctx.fill();
        }

        if (isPlaying || smoothed[Math.floor(BAR_COUNT / 2)] > 0.1) {
          rafId = window.requestAnimationFrame(draw);
        }
      };

      rafId = window.requestAnimationFrame(draw);
      return () => {
        if (rafId) window.cancelAnimationFrame(rafId);
      };
    }, [enabled, isPlaying, primaryRgb, secondaryRgb, bpm]);

    if (!enabled) return null;

    return (
      <canvas
        ref={canvasRef}
        width={320}
        height={38}
        aria-hidden="true"
        className={`w-full h-9 pointer-events-none select-none opacity-90 ${className}`}
      />
    );
  }
);

AudioVisualizerCanvas.displayName = 'AudioVisualizerCanvas';
