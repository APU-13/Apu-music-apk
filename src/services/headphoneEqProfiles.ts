export interface HeadphoneEqProfile {
  id: string;
  brand: string;
  name: string;
  deviceType: 'earbuds' | 'over-ear' | 'wired' | 'car';
  tagline: string;
  matchKeywords: string[];
  /** 15-band EQ curve matching EQ_FREQUENCIES (25Hz -> 16kHz) */
  gains: number[];
}

export const HEADPHONE_EQ_PROFILES: HeadphoneEqProfile[] = [
  {
    id: 'sony-xm5',
    brand: 'Sony',
    name: 'Sony WH / WF-1000XM5',
    deviceType: 'over-ear',
    tagline: 'Tames mid-bass bloat & opens upper vocal air',
    matchKeywords: ['sony', 'wh-1000', 'wf-1000', 'xm4', 'xm5', 'linkbuds', 'ult'],
    gains: [1.5, 0.5, -1.5, -2.5, -2.0, -0.5, 1.0, 2.0, 2.5, 1.5, 1.0, 2.0, 2.5, 1.5, 1.0],
  },
  {
    id: 'airpods-pro',
    brand: 'Apple',
    name: 'AirPods Pro 2 / Max',
    deviceType: 'earbuds',
    tagline: 'Adds deep sub-bass punch & crisp treble sparkle',
    matchKeywords: ['airpods', 'beats', 'apple'],
    gains: [2.5, 2.0, 1.0, 0.0, -0.5, 0.0, 0.5, 1.0, 1.5, 1.0, 0.5, 1.5, 2.0, 2.0, 1.5],
  },
  {
    id: 'oneplus-buds',
    brand: 'OnePlus',
    name: 'OnePlus Buds Pro / Nord',
    deviceType: 'earbuds',
    tagline: 'Tightens punchy bass & smooths bright 6kHz peak',
    matchKeywords: ['oneplus', 'nord buds', 'bullets'],
    gains: [1.5, 0.5, -1.0, -1.5, -1.0, 0.5, 1.5, 2.0, 1.5, 0.5, -1.5, -1.0, 1.0, 1.5, 1.0],
  },
  {
    id: 'boat-audio',
    brand: 'boAt',
    name: 'boAt Airdopes / Nirvana',
    deviceType: 'earbuds',
    tagline: 'Cleans heavy boAt bass for crystal Bollywood vocals',
    matchKeywords: ['boat', 'airdopes', 'rockerz', 'nirvana', 'immortal'],
    gains: [-1.0, -2.0, -3.0, -2.5, -1.0, 0.5, 2.0, 3.0, 2.5, 2.0, 1.5, 1.0, 2.0, 1.5, 1.0],
  },
  {
    id: 'jbl-tune',
    brand: 'JBL',
    name: 'JBL Tune / Live / Flip',
    deviceType: 'over-ear',
    tagline: 'Balances JBL Pure Bass with wide acoustic mids',
    matchKeywords: ['jbl', 'harman', 'tune', 'live', 'flip', 'charge'],
    gains: [0.5, -0.5, -1.5, -1.0, 0.0, 1.0, 1.5, 2.0, 2.0, 1.5, 1.0, 1.5, 1.5, 1.0, 0.5],
  },
  {
    id: 'galaxy-buds',
    brand: 'Samsung',
    name: 'Galaxy Buds2 / 3 Pro',
    deviceType: 'earbuds',
    tagline: 'Warm AKG harmonic balance with effortless detail',
    matchKeywords: ['galaxy buds', 'samsung', 'akg'],
    gains: [1.5, 1.0, 0.5, 0.0, 0.5, 1.0, 1.0, 0.5, 0.0, 0.5, 1.0, 1.5, 1.5, 1.0, 0.5],
  },
  {
    id: 'wired-studio',
    brand: 'Studio',
    name: 'Wired IEM / Studio Monitors',
    deviceType: 'wired',
    tagline: 'Harman target neutrality with subtle sub extension',
    matchKeywords: ['wired', 'usb', 'dac', 'realtek', 'headset', 'sennheiser', 'audio-technica', 'kz', 'moondrop'],
    gains: [2.0, 1.5, 0.5, 0.0, 0.0, 0.0, 0.5, 0.5, 0.5, 0.0, 0.0, 0.5, 1.0, 0.5, 0.0],
  },
  {
    id: 'car-stereo',
    brand: 'Car Audio',
    name: 'Car Stereo / Bluetooth Auto',
    deviceType: 'car',
    tagline: 'Cuts cabin road rumble & projects vocals cleanly',
    matchKeywords: ['car', 'hands-free', 'suzuki', 'hyundai', 'tata', 'kia', 'honda', 'toyota', 'mahindra', 'bmw', 'sync', 'android auto', 'carplay'],
    gains: [-2.0, -1.5, -1.0, 0.5, 1.0, 1.5, 2.5, 3.0, 2.5, 2.0, 1.5, 1.5, 1.0, 0.5, 0.0],
  },
];

export function matchHeadphoneProfileByLabel(label: string): HeadphoneEqProfile | null {
  const lower = (label || '').toLowerCase().trim();
  if (!lower) return null;
  for (const profile of HEADPHONE_EQ_PROFILES) {
    if (profile.matchKeywords.some((kw) => lower.includes(kw))) {
      return profile;
    }
  }
  if (lower.includes('bluetooth') || lower.includes('buds') || lower.includes('headphone') || lower.includes('earphone')) {
    return HEADPHONE_EQ_PROFILES[0];
  }
  return null;
}

export async function detectConnectedAudioOutputs(): Promise<
  Array<{ deviceId: string; label: string; matchedProfile: HeadphoneEqProfile | null }>
> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'audiooutput' && d.label && d.label.trim().length > 0)
      .map((d) => ({
        deviceId: d.deviceId,
        label: d.label.trim(),
        matchedProfile: matchHeadphoneProfileByLabel(d.label),
      }));
  } catch {
    return [];
  }
}
