import React, { useEffect, useRef, useState } from 'react';
import { nativeHaptic } from '../utils/nativeBridge';

interface SmoothVolumeSliderProps {
  value: number;
  muted: boolean;
  onLiveChange: (vol: number) => void;
  onCommit: (vol: number) => void;
  className?: string;
  trackBgClass?: string;
  fillClass?: string;
  ariaLabel?: string;
}

/**
 * Zero-lag 60/120fps volume slider.
 * Updates its own lightweight local thumb & drives audio engines directly via `onLiveChange`
 * during drags so dragging NEVER triggers full-app React re-renders or bridge backlog,
 * emits crisp tactile 5% notch ticks & boundary bumps on Android,
 * then commits the final value to React state on pointer release.
 */
export const SmoothVolumeSlider: React.FC<SmoothVolumeSliderProps> = React.memo(
  ({
    value,
    muted,
    onLiveChange,
    onCommit,
    className = 'flex-1',
    trackBgClass = 'bg-white/20',
    fillClass = 'bg-white',
    ariaLabel = 'Volume',
  }) => {
    const [localVal, setLocalVal] = useState<number>(muted ? 0 : value);
    const draggingRef = useRef(false);
    const latestValRef = useRef(localVal);
    const lastHapticDetentRef = useRef<number>(Math.round((muted ? 0 : value) * 20));

    useEffect(() => {
      if (!draggingRef.current) {
        const next = muted ? 0 : value;
        setLocalVal(next);
        latestValRef.current = next;
        lastHapticDetentRef.current = Math.round(next * 20);
      }
    }, [value, muted]);

    const pct = Math.max(0, Math.min(100, localVal * 100));

    const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
      const next = Number(e.target.value);
      draggingRef.current = true;
      latestValRef.current = next;
      setLocalVal(next);

      const detent = Math.round(next * 20);
      if (detent !== lastHapticDetentRef.current) {
        lastHapticDetentRef.current = detent;
        if (detent === 0 || detent === 20) {
          nativeHaptic('edge');
        } else {
          nativeHaptic('tick');
        }
      }

      onLiveChange(next);
    };

    const handleRelease = () => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      onCommit(latestValRef.current);
    };

    return (
      <div className={`relative h-7 flex items-center select-none touch-none ${className}`}>
        <div className={`w-full h-1.5 rounded-full ${trackBgClass} overflow-hidden pointer-events-none`}>
          <div
            className={`h-full rounded-full ${fillClass}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <div
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-md pointer-events-none"
          style={{ left: `${pct}%` }}
        />
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={localVal}
          onChange={handleInput}
          onPointerUp={handleRelease}
          onTouchEnd={handleRelease}
          onMouseUp={handleRelease}
          onBlur={handleRelease}
          onKeyUp={handleRelease}
          aria-label={ariaLabel}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer m-0"
        />
      </div>
    );
  }
);

SmoothVolumeSlider.displayName = 'SmoothVolumeSlider';
