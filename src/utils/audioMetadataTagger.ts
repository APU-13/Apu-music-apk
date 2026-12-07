/**
 * Pure TypeScript binary audio metadata & album art tagger for Web / Browser downloads.
 *
 * - For M4A / MP4 audio: embeds iTunes ISO-BMFF atoms inside moov/udta/meta/ilst
 *   (©nam Title, ©ART Artist, aART Album Artist, ©alb Album, ©too APU Music, covr JPEG/PNG Album Art)
 *   and shifts stco/co64 chunk offsets automatically whenever moov precedes mdat.
 * - For WAV audio: appends RIFF LIST/INFO (INAM, IART, IPRD, ISFT) + an `id3 ` chunk
 *   with ID3v2.3 frames (TIT2, TPE1, TALB, APIC embedded cover art).
 */

export interface AudioTagMetadata {
  title: string;
  artist: string;
  album: string;
  coverBytes?: Uint8Array | null;
}

const textEncoder = new TextEncoder();

function asciiBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

function concatUint8(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = parts.reduce((sum, p) => sum + p.byteLength, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.byteLength;
  }
  return out;
}

function u32Be(n: number): Uint8Array {
  const buf = new Uint8Array(4);
  new DataView(buf.buffer).setUint32(0, n >>> 0, false);
  return buf;
}

function u32Le(n: number): Uint8Array {
  const buf = new Uint8Array(4);
  new DataView(buf.buffer).setUint32(0, n >>> 0, true);
  return buf;
}

function readU32Be(bytes: Uint8Array, off: number): number {
  return (
    ((bytes[off] << 24) >>> 0) |
    (bytes[off + 1] << 16) |
    (bytes[off + 2] << 8) |
    bytes[off + 3]
  );
}

function readU64Be(bytes: Uint8Array, off: number): number {
  const hi = readU32Be(bytes, off);
  const lo = readU32Be(bytes, off + 4);
  return hi * 4294967296 + lo;
}

function writeU32Be(bytes: Uint8Array, off: number, val: number): void {
  const v = val >>> 0;
  bytes[off] = (v >>> 24) & 0xff;
  bytes[off + 1] = (v >>> 16) & 0xff;
  bytes[off + 2] = (v >>> 8) & 0xff;
  bytes[off + 3] = v & 0xff;
}

function writeU64Be(bytes: Uint8Array, off: number, val: number): void {
  const hi = Math.floor(val / 4294967296);
  const lo = val >>> 0;
  writeU32Be(bytes, off, hi);
  writeU32Be(bytes, off + 4, lo);
}

function boxTypeAt(bytes: Uint8Array, off: number): string {
  return String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
}

function wrapMp4Box(type4: Uint8Array, payload: Uint8Array): Uint8Array {
  return concatUint8(u32Be(8 + payload.byteLength), type4.slice(0, 4), payload);
}

function buildMp4DataItem(atomType4: Uint8Array, dataType: number, payload: Uint8Array): Uint8Array {
  const dataBody = concatUint8(u32Be(dataType), new Uint8Array(4), payload);
  const dataBox = wrapMp4Box(asciiBytes('data'), dataBody);
  return wrapMp4Box(atomType4, dataBox);
}

function buildMp4UdtaBox(meta: AudioTagMetadata): Uint8Array {
  const cleanTitle = meta.title.trim() || 'Unknown Title';
  const cleanArtist = meta.artist.trim() || 'Unknown Artist';
  const cleanAlbum = meta.album.trim() || `${cleanTitle} (Single)`;

  const items: Uint8Array[] = [
    buildMp4DataItem(new Uint8Array([0xa9, 0x6e, 0x61, 0x6d]), 1, textEncoder.encode(cleanTitle)), // ©nam
    buildMp4DataItem(new Uint8Array([0xa9, 0x41, 0x52, 0x54]), 1, textEncoder.encode(cleanArtist)), // ©ART
    buildMp4DataItem(asciiBytes('aART'), 1, textEncoder.encode(cleanArtist)),
    buildMp4DataItem(new Uint8Array([0xa9, 0x61, 0x6c, 0x62]), 1, textEncoder.encode(cleanAlbum)), // ©alb
    buildMp4DataItem(new Uint8Array([0xa9, 0x74, 0x6f, 0x6f]), 1, textEncoder.encode('APU Music')), // ©too
  ];

  if (meta.coverBytes && meta.coverBytes.byteLength > 64) {
    const isPng =
      meta.coverBytes[0] === 0x89 &&
      meta.coverBytes[1] === 0x50 &&
      meta.coverBytes[2] === 0x4e &&
      meta.coverBytes[3] === 0x47;
    items.push(buildMp4DataItem(asciiBytes('covr'), isPng ? 14 : 13, meta.coverBytes));
  }

  const ilstBox = wrapMp4Box(asciiBytes('ilst'), concatUint8(...items));
  const hdlrPayload = concatUint8(
    new Uint8Array(8), // version/flags + pre_defined
    asciiBytes('mdir'),
    asciiBytes('appl'),
    new Uint8Array(9) // reserved[1..2] + null name
  );
  const hdlrBox = wrapMp4Box(asciiBytes('hdlr'), hdlrPayload);
  const metaBox = wrapMp4Box(asciiBytes('meta'), concatUint8(new Uint8Array(4), hdlrBox, ilstBox));
  return wrapMp4Box(asciiBytes('udta'), metaBox);
}

function stripMp4ChildBox(payload: Uint8Array, targetType: string): Uint8Array {
  const kept: Uint8Array[] = [];
  let pos = 0;
  while (pos + 8 <= payload.byteLength) {
    let size = readU32Be(payload, pos);
    const type = boxTypeAt(payload, pos + 4);
    let headerSize = 8;
    if (size === 1 && pos + 16 <= payload.byteLength) {
      size = readU64Be(payload, pos + 8);
      headerSize = 16;
    } else if (size === 0) {
      size = payload.byteLength - pos;
    }
    if (size < headerSize || pos + size > payload.byteLength) {
      kept.push(payload.slice(pos));
      break;
    }
    if (type !== targetType) {
      kept.push(payload.slice(pos, pos + size));
    }
    pos += size;
  }
  return concatUint8(...kept);
}

function shiftMp4ChunkOffsets(buf: Uint8Array, start: number, end: number, delta: number): void {
  let pos = start;
  while (pos + 8 <= end) {
    let size = readU32Be(buf, pos);
    const type = boxTypeAt(buf, pos + 4);
    let headerSize = 8;
    if (size === 1 && pos + 16 <= end) {
      size = readU64Be(buf, pos + 8);
      headerSize = 16;
    } else if (size === 0) {
      size = end - pos;
    }
    if (size < headerSize || pos + size > end) break;
    const boxEnd = pos + size;

    if (type === 'trak' || type === 'mdia' || type === 'minf' || type === 'stbl') {
      shiftMp4ChunkOffsets(buf, pos + headerSize, boxEnd, delta);
    } else if (type === 'stco') {
      const dataStart = pos + headerSize;
      if (dataStart + 8 <= boxEnd) {
        const count = readU32Be(buf, dataStart + 4);
        let ep = dataStart + 8;
        for (let i = 0; i < count && ep + 4 <= boxEnd; i++, ep += 4) {
          writeU32Be(buf, ep, readU32Be(buf, ep) + delta);
        }
      }
    } else if (type === 'co64') {
      const dataStart = pos + headerSize;
      if (dataStart + 8 <= boxEnd) {
        const count = readU32Be(buf, dataStart + 4);
        let ep = dataStart + 8;
        for (let i = 0; i < count && ep + 8 <= boxEnd; i++, ep += 8) {
          writeU64Be(buf, ep, readU64Be(buf, ep) + delta);
        }
      }
    }
    pos = boxEnd;
  }
}

/**
 * Embeds Title, Artist, Album, and Album Art into an MP4/M4A ArrayBuffer.
 */
export function embedM4aMetadata(buffer: ArrayBuffer, meta: AudioTagMetadata): Blob {
  const bytes = new Uint8Array(buffer);
  let pos = 0;
  let moovOffset = -1;
  let moovSize = 0;
  let moovHeader = 8;
  let firstMdatOffset = Number.MAX_SAFE_INTEGER;

  while (pos + 8 <= bytes.byteLength) {
    let size = readU32Be(bytes, pos);
    const type = boxTypeAt(bytes, pos + 4);
    let headerSize = 8;
    if (size === 1 && pos + 16 <= bytes.byteLength) {
      size = readU64Be(bytes, pos + 8);
      headerSize = 16;
    } else if (size === 0) {
      size = bytes.byteLength - pos;
    }
    if (size < headerSize || pos + size > bytes.byteLength) break;

    if (type === 'moov' && moovOffset === -1) {
      moovOffset = pos;
      moovSize = size;
      moovHeader = headerSize;
    } else if (type === 'mdat' && pos < firstMdatOffset) {
      firstMdatOffset = pos;
    }
    pos += size;
  }

  if (moovOffset === -1 || moovSize <= moovHeader) {
    return new Blob([bytes], { type: 'audio/mp4' });
  }

  const origMoovPayload = bytes.slice(moovOffset + moovHeader, moovOffset + moovSize);
  const stripped = stripMp4ChildBox(origMoovPayload, 'udta');
  const udtaBox = buildMp4UdtaBox(meta);
  const newMoovPayload = concatUint8(stripped, udtaBox);
  const newMoovSize = 8 + newMoovPayload.byteLength;
  const delta = newMoovSize - moovSize;

  if (delta !== 0 && moovOffset < firstMdatOffset) {
    shiftMp4ChunkOffsets(newMoovPayload, 0, stripped.byteLength, delta);
  }

  const newMoovBox = concatUint8(u32Be(newMoovSize), asciiBytes('moov'), newMoovPayload);
  const before = bytes.slice(0, moovOffset);
  const after = bytes.slice(moovOffset + moovSize);
  return new Blob([before, newMoovBox, after], { type: 'audio/mp4' });
}

function encodeSyncSafeInt(n: number): Uint8Array {
  return new Uint8Array([
    (n >>> 21) & 0x7f,
    (n >>> 14) & 0x7f,
    (n >>> 7) & 0x7f,
    n & 0x7f,
  ]);
}

function buildId3v23TextFrame(frameId: string, value: string): Uint8Array {
  // Encoding byte 0x03 = UTF-8 (widely supported in ID3v2.3/2.4 readers; use UTF-16LE w/ BOM for universal ID3v2.3)
  const utf16 = new Uint8Array(2 + value.length * 2);
  utf16[0] = 0xff;
  utf16[1] = 0xfe;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    utf16[2 + i * 2] = code & 0xff;
    utf16[3 + i * 2] = (code >>> 8) & 0xff;
  }
  const body = concatUint8(new Uint8Array([0x01]), utf16);
  return concatUint8(asciiBytes(frameId), u32Be(body.byteLength), new Uint8Array([0, 0]), body);
}

function buildId3v23ApicFrame(coverBytes: Uint8Array): Uint8Array {
  const isPng =
    coverBytes[0] === 0x89 &&
    coverBytes[1] === 0x50 &&
    coverBytes[2] === 0x4e &&
    coverBytes[3] === 0x47;
  const mime = asciiBytes(isPng ? 'image/png' : 'image/jpeg');
  // encoding(0x00) + mime + 0x00 + pictureType(0x03 Front Cover) + desc("") + 0x00 + image bytes
  const body = concatUint8(new Uint8Array([0x00]), mime, new Uint8Array([0x00, 0x03, 0x00]), coverBytes);
  return concatUint8(asciiBytes('APIC'), u32Be(body.byteLength), new Uint8Array([0, 0]), body);
}

function buildRiffInfoSubChunk(id4: string, value: string): Uint8Array {
  const encoded = textEncoder.encode(value);
  const nullTerminated = concatUint8(encoded, new Uint8Array([0]));
  const pad = nullTerminated.byteLength % 2 === 1 ? new Uint8Array([0]) : new Uint8Array(0);
  return concatUint8(asciiBytes(id4), u32Le(nullTerminated.byteLength), nullTerminated, pad);
}

/**
 * Embeds RIFF LIST/INFO tags AND an ID3v2.3 chunk (Title, Artist, Album, APIC Cover Art) into a WAV file.
 */
export function embedWavMetadata(buffer: ArrayBuffer, meta: AudioTagMetadata): Blob {
  const raw = new Uint8Array(buffer);
  if (raw.byteLength < 44 || boxTypeAt(raw, 0) !== 'RIFF' || boxTypeAt(raw, 8) !== 'WAVE') {
    return new Blob([raw], { type: 'audio/wav' });
  }

  const cleanTitle = meta.title.trim() || 'Unknown Title';
  const cleanArtist = meta.artist.trim() || 'Unknown Artist';
  const cleanAlbum = meta.album.trim() || `${cleanTitle} (Single)`;

  const listPayload = concatUint8(
    asciiBytes('INFO'),
    buildRiffInfoSubChunk('INAM', cleanTitle),
    buildRiffInfoSubChunk('IART', cleanArtist),
    buildRiffInfoSubChunk('IPRD', cleanAlbum),
    buildRiffInfoSubChunk('ISFT', 'APU Music')
  );
  const listChunk = concatUint8(asciiBytes('LIST'), u32Le(listPayload.byteLength), listPayload);

  const id3Frames: Uint8Array[] = [
    buildId3v23TextFrame('TIT2', cleanTitle),
    buildId3v23TextFrame('TPE1', cleanArtist),
    buildId3v23TextFrame('TPE2', cleanArtist),
    buildId3v23TextFrame('TALB', cleanAlbum),
  ];
  if (meta.coverBytes && meta.coverBytes.byteLength > 64) {
    id3Frames.push(buildId3v23ApicFrame(meta.coverBytes));
  }
  const framesBuf = concatUint8(...id3Frames);
  const id3Tag = concatUint8(
    asciiBytes('ID3'),
    new Uint8Array([0x03, 0x00, 0x00]),
    encodeSyncSafeInt(framesBuf.byteLength),
    framesBuf
  );
  const id3Pad = id3Tag.byteLength % 2 === 1 ? new Uint8Array([0]) : new Uint8Array(0);
  const id3Chunk = concatUint8(asciiBytes('id3 '), u32Le(id3Tag.byteLength), id3Tag, id3Pad);

  const basePad = raw.byteLength % 2 === 1 ? new Uint8Array([0]) : new Uint8Array(0);
  const combined = concatUint8(raw, basePad, listChunk, id3Chunk);
  new DataView(combined.buffer).setUint32(4, combined.byteLength - 8, true);

  return new Blob([combined], { type: 'audio/wav' });
}

export function normalizeDownloadAlbum(album?: string, title?: string): string {
  const a = (album || '').trim();
  if (
    !a ||
    a.toLowerCase() === 'youtube music' ||
    a.toLowerCase() === 'youtube' ||
    a.toLowerCase() === 'downloads' ||
    a.toLowerCase() === 'offline downloads'
  ) {
    return `${(title || 'Single').trim()} (Single)`;
  }
  return a;
}

export function sanitizeDownloadFilename(artist: string, title: string, ext: string): string {
  const base = `${artist || 'Unknown Artist'} - ${title || 'Track'}`
    .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 96);
  return `${base || 'APU Music Track'}${ext}`;
}

/**
 * Fetches album art (via CORS-safe proxy fallback), crops to crisp square <= 600x600 JPEG,
 * and returns raw JPEG bytes for embedding inside M4A/WAV + lightweight dataUrl for offline UI.
 */
export async function fetchSquareCoverJpeg(
  coverUrl?: string,
  videoId?: string
): Promise<{ jpegBytes: Uint8Array | null; dataUrl: string }> {
  const upgraded =
    coverUrl && (coverUrl.includes('googleusercontent.com') || coverUrl.includes('ggpht.com'))
      ? coverUrl.replace(/=w\d+-h\d+[^\s]*/g, '=w600-h600-l90-rj')
      : coverUrl || '';

  const candidates = [
    upgraded,
    videoId ? `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg` : '',
  ].filter(Boolean);

  for (const url of candidates) {
    try {
      let resp: Response | null = null;
      if (url.startsWith('data:')) {
        resp = await fetch(url);
      } else {
        try {
          resp = await fetch(`/api/image-proxy?url=${encodeURIComponent(url)}`);
          if (!resp.ok) resp = null;
        } catch {
          resp = null;
        }
        if (!resp) {
          resp = await fetch(url, { mode: 'cors' });
        }
      }
      if (!resp || !resp.ok) continue;
      const imgBlob = await resp.blob();
      if (imgBlob.size < 256) continue;

      const objUrl = URL.createObjectURL(imgBlob);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.crossOrigin = 'anonymous';
          el.onload = () => resolve(el);
          el.onerror = reject;
          el.src = objUrl;
        });

        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (w <= 0 || h <= 0) continue;

        let sx = 0;
        let sy = 0;
        let sw = w;
        let sh = h;
        if (w === 480 && h === 360) {
          // Trim YouTube hqdefault black letterbox bars
          sy = 45;
          sh = 270;
          sw = 270;
          sx = Math.floor((w - sw) / 2);
        } else if (Math.abs(w - h) > Math.min(w, h) * 0.08) {
          const side = Math.min(w, h);
          sx = Math.floor((w - side) / 2);
          sy = Math.floor((h - side) / 2);
          sw = side;
          sh = side;
        }

        const size = Math.min(600, Math.max(sw, 240));
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size);

        const jpegBlob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
        );
        if (!jpegBlob || jpegBlob.size < 256) continue;

        const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
        const thumbCanvas = document.createElement('canvas');
        thumbCanvas.width = 180;
        thumbCanvas.height = 180;
        const tctx = thumbCanvas.getContext('2d');
        let dataUrl = '';
        if (tctx) {
          tctx.drawImage(canvas, 0, 0, 180, 180);
          dataUrl = thumbCanvas.toDataURL('image/jpeg', 0.82);
        }
        return { jpegBytes, dataUrl };
      } finally {
        URL.revokeObjectURL(objUrl);
      }
    } catch {
      // Try next cover candidate
    }
  }
  return { jpegBytes: null, dataUrl: '' };
}

export function triggerBrowserFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 4000);
}
