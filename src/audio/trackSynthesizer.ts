import type { Track } from '../types/music';

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function encodeWavStereo(left: Float32Array, right: Float32Array, sampleRate: number): Blob {
  const numSamples = left.length;
  const buffer = new ArrayBuffer(44 + numSamples * 4);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 4, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 2, true); // stereo
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 4, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-0.98, Math.min(0.98, left[i]));
    const r = Math.max(-0.98, Math.min(0.98, right[i]));
    view.setInt16(offset, Math.round(l * 32767), true);
    view.setInt16(offset + 2, Math.round(r * 32767), true);
    offset += 4;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Renders a studio-warm, musical stereo WAV blob for any catalog track so every
 * song plays immediately offline or online through the Web Audio 15-band EQ chain.
 */
export function synthesizeTrackWav(track: Track): Blob {
  const sampleRate = 22050;
  const duration = Math.max(20, Math.min(90, track.duration));
  const totalSamples = Math.floor(sampleRate * duration);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  const recipe = track.synth ?? {
    style: 'ambient-rain',
    rootMidi: 57,
    chords: [
      [57, 60, 64, 67],
      [53, 57, 60, 64],
      [55, 59, 62, 67],
      [52, 55, 59, 64],
    ],
    bpm: 92,
    brightness: 0.55,
    padMix: 0.5,
  };

  const beatDur = 60 / recipe.bpm;
  const barDur = beatDur * 4;
  const twoPi = Math.PI * 2;

  // Deterministic pseudo-random for brushed percussion & rain texture
  let seed = 1337;
  for (let i = 0; i < track.id.length; i++) {
    seed = (seed * 31 + track.id.charCodeAt(i)) >>> 0;
  }
  const nextNoise = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  // Precompute chord frequencies
  const chordFreqs = recipe.chords.map((c) => c.map(midiToFreq));
  const bassFreqs = recipe.chords.map((c) => midiToFreq(c[0] - 12));

  // Simple one-pole lowpass state for warm analog polish
  let lpL = 0;
  let lpR = 0;
  const lpAlpha = 0.22 + recipe.brightness * 0.42;

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const barIdx = Math.floor(t / barDur) % chordFreqs.length;
    const barPos = (t % barDur) / barDur; // 0..1
    const beatFloat = t / beatDur;
    const beatIdx = Math.floor(beatFloat) % 4;
    const beatPos = beatFloat - Math.floor(beatFloat); // 0..1
    const eighthFloat = t / (beatDur * 0.5);
    const eighthIdx = Math.floor(eighthFloat) % 8;
    const eighthPos = eighthFloat - Math.floor(eighthFloat);

    const chord = chordFreqs[barIdx];
    const bassFreq = bassFreqs[barIdx];

    let sigL = 0;
    let sigR = 0;

    // 1. Warm Stereo Pad / Rhodes Bed
    const padEnv = Math.sin(Math.PI * Math.min(1, barPos * 1.15)) * 0.35 + 0.65;
    for (let n = 0; n < chord.length; n++) {
      const f = chord[n];
      const detune = (n % 2 === 0 ? 1 : -1) * 0.0024;
      const wL = Math.sin(twoPi * f * (1 + detune) * t) + 0.28 * Math.sin(twoPi * f * 2 * t);
      const wR = Math.sin(twoPi * f * (1 - detune) * t) + 0.28 * Math.sin(twoPi * f * 2 * t + 0.4);
      const amp = (0.095 * recipe.padMix * padEnv) / chord.length;
      sigL += wL * amp;
      sigR += wR * amp;
    }

    // 2. Style-specific Lead / Pluck / Piano Voice
    const noteIdx = (eighthIdx + barIdx) % chord.length;
    const leadFreq = chord[noteIdx] * (recipe.style === 'nordic-piano' ? 2 : 1);

    if (recipe.style === 'nordic-piano') {
      // Felt piano arpeggio with soft hammer attack & natural decay
      const pEnv = Math.exp(-eighthPos * 4.5) * (1 - Math.exp(-eighthPos * 140));
      const felt =
        Math.sin(twoPi * leadFreq * t) +
        0.32 * Math.sin(twoPi * leadFreq * 2 * t) * Math.exp(-eighthPos * 6) +
        0.1 * Math.sin(twoPi * leadFreq * 3 * t) * Math.exp(-eighthPos * 9);
      const pan = 0.5 + 0.25 * Math.sin(barIdx * 1.3 + noteIdx);
      sigL += felt * pEnv * 0.24 * (1 - pan * 0.4);
      sigR += felt * pEnv * 0.24 * (0.6 + pan * 0.4);
    } else if (recipe.style === 'desert-folk') {
      // Fingerpicked acoustic guitar pluck
      const gEnv = Math.exp(-eighthPos * 6.2) * (1 - Math.exp(-eighthPos * 200));
      const guitar =
        Math.sin(twoPi * leadFreq * t) +
        0.45 * Math.sin(twoPi * leadFreq * 2 * t) * Math.exp(-eighthPos * 5) +
        0.22 * Math.sin(twoPi * leadFreq * 3 * t) * Math.exp(-eighthPos * 8);
      sigL += guitar * gEnv * 0.22;
      sigR += guitar * gEnv * 0.19;
    } else if (recipe.style === 'deep-house') {
      // Plucky house chord stab on off-beats + rhythmic synth pulse
      const stabBeat = beatIdx === 0 || beatIdx === 2 || eighthIdx === 3 || eighthIdx === 6;
      if (stabBeat) {
        const sEnv = Math.exp(-eighthPos * 8.5) * (1 - Math.exp(-eighthPos * 240));
        let stab = 0;
        for (let n = 0; n < chord.length; n++) {
          stab += Math.sin(twoPi * chord[n] * t) + 0.35 * Math.sin(twoPi * chord[n] * 2 * t);
        }
        sigL += (stab / chord.length) * sEnv * 0.26;
        sigR += (stab / chord.length) * sEnv * 0.24;
      }
    } else if (recipe.style === 'neo-soul') {
      // Warm Rhodes chord swell with subtle tremolo
      const trem = 0.85 + 0.15 * Math.sin(twoPi * 4.2 * t);
      const rEnv = Math.exp(-beatPos * 2.4) * (1 - Math.exp(-beatPos * 120));
      const rhodes =
        Math.sin(twoPi * leadFreq * t) +
        0.25 * Math.sin(twoPi * leadFreq * 3 * t) * Math.exp(-beatPos * 9);
      sigL += rhodes * rEnv * trem * 0.22;
      sigR += rhodes * rEnv * (1.7 - trem) * 0.22;
    } else if (recipe.style === 'late-jazz') {
      // Warm jazz comping & gentle melody
      const swingMask = eighthIdx % 2 === 0 || eighthIdx === 5;
      if (swingMask) {
        const jEnv = Math.exp(-eighthPos * 5.0) * (1 - Math.exp(-eighthPos * 150));
        const tone =
          Math.sin(twoPi * leadFreq * t) +
          0.3 * Math.sin(twoPi * leadFreq * 2 * t) * Math.exp(-eighthPos * 7);
        sigL += tone * jEnv * 0.2;
        sigR += tone * jEnv * 0.22;
      }
    } else {
      // Ambient rain chimes & gentle melodic shimmer
      const aEnv = Math.exp(-beatPos * 3.2) * (1 - Math.exp(-beatPos * 90));
      const chimeFreq = chord[beatIdx % chord.length] * 2;
      const chime = Math.sin(twoPi * chimeFreq * t) + 0.18 * Math.sin(twoPi * chimeFreq * 2 * t);
      sigL += chime * aEnv * 0.14;
      sigR += chime * aEnv * 0.17;
      // Soft rain air bed
      const rain = nextNoise() * 0.014;
      sigL += rain;
      sigR += nextNoise() * 0.014;
    }

    // 3. Deep Musical Bassline
    const bassEnv =
      recipe.style === 'deep-house'
        ? Math.exp(-eighthPos * 4.5) * (1 - Math.exp(-eighthPos * 160))
        : Math.exp(-beatPos * 2.2) * (1 - Math.exp(-beatPos * 80));
    const bassOct =
      recipe.style === 'late-jazz' && beatIdx % 2 === 1 ? bassFreq * 1.25 : bassFreq;
    const bass =
      Math.sin(twoPi * bassOct * t) * 0.24 + Math.sin(twoPi * bassOct * 2 * t) * 0.06;
    const bassGain = recipe.style === 'nordic-piano' ? 0.35 : 0.9;
    sigL += bass * bassEnv * bassGain;
    sigR += bass * bassEnv * bassGain;

    // 4. Percussion Layer (style-matched)
    if (recipe.style === 'deep-house' || recipe.style === 'neo-soul' || recipe.style === 'ambient-rain') {
      // Soft analog kick
      const hasKick =
        recipe.style === 'deep-house'
          ? true
          : beatIdx === 0 || (beatIdx === 2 && recipe.style === 'neo-soul');
      if (hasKick && beatPos < 0.28) {
        const kPitch = 46 + 95 * Math.exp(-beatPos * 26);
        const kEnv = Math.exp(-beatPos * 14);
        const kick = Math.sin(twoPi * kPitch * beatPos) * kEnv * (recipe.style === 'deep-house' ? 0.32 : 0.2);
        sigL += kick;
        sigR += kick;
      }
      // Soft brushed hi-hat / snare
      if (eighthPos < 0.08 && (recipe.style === 'deep-house' || eighthIdx % 2 === 1)) {
        const hEnv = Math.exp(-eighthPos * 45);
        const hat = nextNoise() * hEnv * (recipe.style === 'deep-house' ? 0.075 : 0.04);
        sigL += hat * 0.9;
        sigR += hat * 1.1;
      }
    } else if (recipe.style === 'late-jazz') {
      // Gentle jazz brushed ride cymbal
      if (eighthPos < 0.11 && (eighthIdx % 2 === 0 || eighthIdx === 3 || eighthIdx === 7)) {
        const rEnv = Math.exp(-eighthPos * 32);
        const ride = nextNoise() * rEnv * 0.045;
        sigL += ride * 0.8;
        sigR += ride * 1.15;
      }
    }

    // 5. Analog warmth low-pass filter
    lpL += lpAlpha * (sigL - lpL);
    lpR += lpAlpha * (sigR - lpR);

    // 6. Smooth fade-in (1.2s) and fade-out (2.5s)
    let masterEnv = 1;
    if (t < 1.2) masterEnv = t / 1.2;
    else if (t > duration - 2.5) masterEnv = Math.max(0, (duration - t) / 2.5);

    // Gentle soft-clipping limiter for studio loudness
    left[i] = Math.tanh(lpL * masterEnv * 1.35);
    right[i] = Math.tanh(lpR * masterEnv * 1.35);
  }

  return encodeWavStereo(left, right, sampleRate);
}
