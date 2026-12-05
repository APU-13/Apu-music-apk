import React, { useEffect, useRef } from 'react';
import { audioEngine } from '../audio/audioEngine';

interface SpectrumVisualizerProps {
  isPlaying: boolean;
  accentHex: string;
  barCount?: number;
  height?: number;
}

export const SpectrumVisualizer: React.FC<SpectrumVisualizerProps> = ({
  isPlaying,
  accentHex,
  barCount = 36,
  height = 48,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const data = new Uint8Array(new ArrayBuffer(128));
    let rafId = 0;

    const render = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const hasLive = isPlaying && audioEngine.getFrequencyData(data);
      const gap = 3;
      const barW = Math.max(2, (w - gap * (barCount - 1)) / barCount);

      for (let i = 0; i < barCount; i++) {
        const binIdx = Math.min(data.length - 1, Math.floor((i / barCount) * 72));
        const val = hasLive ? data[binIdx] / 255 : 0.06;
        const barH = Math.max(3, val * (h - 4));
        const x = i * (barW + gap);
        const y = h - barH;

        ctx.fillStyle = accentHex;
        ctx.globalAlpha = isPlaying ? 0.35 + val * 0.65 : 0.22;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, 3);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (isPlaying) {
        rafId = requestAnimationFrame(render);
      }
    };

    render();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isPlaying, accentHex, barCount]);

  return (
    <canvas
      ref={canvasRef}
      style={{ height }}
      className="w-full block"
      aria-label="Live audio frequency spectrum"
    />
  );
};
