package com.apumusic.app;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Pure-Java Android M4A/MP4 remuxer and ISO-BMFF iTunes metadata tagger.
 *
 * 1. Remuxes fragmented YouTube DASH .m4a streams into clean, universally seekable
 *    standard MP4/M4A files via Android MediaExtractor + MediaMuxer (zero re-encoding).
 * 2. Embeds standard MP4/iTunes metadata atoms inside moov/udta/meta/ilst:
 *    - ©nam (Track Title)
 *    - ©ART (Artist Name)
 *    - aART (Album Artist)
 *    - ©alb (Album Name)
 *    - ©too (APU Music)
 *    - covr (JPEG/PNG Album Artwork)
 * 3. Automatically updates stco / co64 chunk offsets if moov precedes mdat.
 */
public final class ApuAudioTagger {
    private static final String TAG = "ApuAudioTagger";

    private ApuAudioTagger() {}

    /**
     * Decodes raw downloaded artwork bytes, center-crops 16:9 YouTube thumbnails
     * into crisp square cover art (trimming top/bottom letterbox bars on hqdefault),
     * resizes to <= 600x600, and compresses to high-quality JPEG bytes.
     */
    public static byte[] prepareSquareCoverJpeg(byte[] rawBytes, int maxSizePx, int jpegQuality) {
        if (rawBytes == null || rawBytes.length < 128) return null;
        Bitmap original = null;
        Bitmap cropped = null;
        Bitmap scaled = null;
        try {
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inPreferredConfig = Bitmap.Config.ARGB_8888;
            original = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.length, opts);
            if (original == null) return null;

            int w = original.getWidth();
            int h = original.getHeight();
            if (w <= 0 || h <= 0) return null;

            Bitmap working = original;

            // Detect 4:3 hqdefault YouTube thumbnails (480x360) which carry ~45px black bars top & bottom
            if (w == 480 && h == 360) {
                int cropY = 45;
                int cropH = 270;
                int cropX = (w - cropH) / 2;
                cropped = Bitmap.createBitmap(original, cropX, cropY, cropH, cropH);
                working = cropped;
            } else if (Math.abs(w - h) > Math.min(w, h) * 0.08) {
                // Center-crop rectangular artwork into a clean square
                int side = Math.min(w, h);
                int cropX = (w - side) / 2;
                int cropY = (h - side) / 2;
                cropped = Bitmap.createBitmap(original, cropX, cropY, side, side);
                working = cropped;
            }

            int target = Math.max(120, maxSizePx);
            if (working.getWidth() > target || working.getHeight() > target) {
                scaled = Bitmap.createScaledBitmap(working, target, target, true);
                working = scaled;
            }

            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            working.compress(Bitmap.CompressFormat.JPEG, Math.max(50, Math.min(95, jpegQuality)), baos);
            byte[] out = baos.toByteArray();
            return out.length > 256 ? out : null;
        } catch (Throwable t) {
            Log.w(TAG, "Cover art processing failed: " + t.getMessage());
            return null;
        } finally {
            if (scaled != null && scaled != cropped && scaled != original) scaled.recycle();
            if (cropped != null && cropped != original) cropped.recycle();
            if (original != null) original.recycle();
        }
    }

    /**
     * Remuxes a fragmented DASH .m4a into a standard non-fragmented .m4a using Android's
     * MediaExtractor + MediaMuxer (fast packet copy, zero quality loss).
     */
    public static boolean remuxToStandardM4a(File inputFile, File outputFile) {
        if (inputFile == null || !inputFile.exists() || inputFile.length() < 8192) {
            return false;
        }
        MediaExtractor extractor = new MediaExtractor();
        MediaMuxer muxer = null;
        boolean muxerStarted = false;
        try {
            extractor.setDataSource(inputFile.getAbsolutePath());
            int audioTrackIndex = -1;
            MediaFormat audioFormat = null;
            for (int i = 0; i < extractor.getTrackCount(); i++) {
                MediaFormat fmt = extractor.getTrackFormat(i);
                String mime = fmt.getString(MediaFormat.KEY_MIME);
                if (mime != null && mime.startsWith("audio/")) {
                    // MPEG_4 MediaMuxer supports AAC (audio/mp4a-latm) cleanly
                    if (mime.contains("mp4a") || mime.contains("aac")) {
                        audioTrackIndex = i;
                        audioFormat = fmt;
                        break;
                    }
                }
            }
            if (audioTrackIndex < 0 || audioFormat == null) {
                return false;
            }

            extractor.selectTrack(audioTrackIndex);
            if (outputFile.exists()) outputFile.delete();
            muxer = new MediaMuxer(outputFile.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            int muxTrackIndex = muxer.addTrack(audioFormat);
            muxer.start();
            muxerStarted = true;

            int maxBufSize = 256 * 1024;
            if (audioFormat.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE)) {
                int hinted = audioFormat.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE);
                if (hinted > maxBufSize && hinted <= 2 * 1024 * 1024) {
                    maxBufSize = hinted;
                }
            }

            ByteBuffer buffer = ByteBuffer.allocate(maxBufSize);
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            long lastPts = -1L;

            while (true) {
                buffer.clear();
                int sampleSize = extractor.readSampleData(buffer, 0);
                if (sampleSize < 0) break;

                long pts = extractor.getSampleTime();
                if (pts < 0) pts = lastPts >= 0 ? lastPts + 21333L : 0L;
                if (lastPts >= 0 && pts < lastPts) {
                    pts = lastPts + 1L;
                }
                lastPts = pts;

                info.offset = 0;
                info.size = sampleSize;
                info.presentationTimeUs = pts;
                int sampleFlags = extractor.getSampleFlags();
                info.flags = ((sampleFlags & MediaExtractor.SAMPLE_FLAG_SYNC) != 0)
                    ? MediaCodec.BUFFER_FLAG_KEY_FRAME
                    : 0;

                muxer.writeSampleData(muxTrackIndex, buffer, info);
                extractor.advance();
            }

            muxer.stop();
            muxerStarted = false;
            muxer.release();
            muxer = null;

            return outputFile.exists() && outputFile.length() > 8192;
        } catch (Throwable t) {
            Log.w(TAG, "M4A remux skipped: " + t.getMessage());
            try {
                if (outputFile.exists()) outputFile.delete();
            } catch (Throwable ignored) {}
            return false;
        } finally {
            try {
                extractor.release();
            } catch (Throwable ignored) {}
            if (muxer != null) {
                try {
                    if (muxerStarted) muxer.stop();
                } catch (Throwable ignored) {}
                try {
                    muxer.release();
                } catch (Throwable ignored) {}
            }
        }
    }

    private static final class BoxInfo {
        final String type;
        final long offset;
        final long size;
        final int headerSize;

        BoxInfo(String type, long offset, long size, int headerSize) {
            this.type = type;
            this.offset = offset;
            this.size = size;
            this.headerSize = headerSize;
        }
    }

    /**
     * Embeds Title, Artist, Album Artist, Album, Encoder, and JPEG/PNG Album Art into an MP4/M4A file.
     * Returns true if metadata atoms were successfully written.
     */
    public static boolean embedM4aMetadata(
        File m4aFile,
        String title,
        String artist,
        String album,
        byte[] coverJpegBytes
    ) {
        if (m4aFile == null || !m4aFile.exists() || m4aFile.length() < 64) {
            return false;
        }

        File tempOut = new File(m4aFile.getParentFile(), m4aFile.getName() + ".tagtmp");
        try {
            List<BoxInfo> topBoxes = scanTopLevelBoxes(m4aFile);
            BoxInfo moovBox = null;
            long firstMdatOffset = Long.MAX_VALUE;

            for (BoxInfo box : topBoxes) {
                if ("moov".equals(box.type) && moovBox == null) {
                    moovBox = box;
                } else if ("mdat".equals(box.type) && box.offset < firstMdatOffset) {
                    firstMdatOffset = box.offset;
                }
            }

            if (moovBox == null || moovBox.size <= moovBox.headerSize || moovBox.size > 64L * 1024L * 1024L) {
                Log.w(TAG, "Valid moov box not found in " + m4aFile.getName());
                return false;
            }

            // Read existing moov payload (excluding its 8/16-byte box header)
            int moovPayloadLen = (int) (moovBox.size - moovBox.headerSize);
            byte[] moovPayload = new byte[moovPayloadLen];
            try (RandomAccessFile raf = new RandomAccessFile(m4aFile, "r")) {
                raf.seek(moovBox.offset + moovBox.headerSize);
                raf.readFully(moovPayload);
            }

            // Strip any existing udta child inside moov so we replace cleanly without duplicates
            byte[] strippedPayload = stripChildBox(moovPayload, "udta");

            // Build fresh udta -> meta -> hdlr + ilst box
            byte[] udtaBox = buildUdtaBox(title, artist, album, coverJpegBytes);

            int newMoovSize = 8 + strippedPayload.length + udtaBox.length;
            long delta = newMoovSize - moovBox.size;

            // Assemble new moov payload
            byte[] newMoovPayload = new byte[strippedPayload.length + udtaBox.length];
            System.arraycopy(strippedPayload, 0, newMoovPayload, 0, strippedPayload.length);
            System.arraycopy(udtaBox, 0, newMoovPayload, strippedPayload.length, udtaBox.length);

            // If moov appears BEFORE mdat, shift all stco / co64 chunk offsets by delta
            if (delta != 0 && moovBox.offset < firstMdatOffset) {
                shiftChunkOffsetsInPlace(newMoovPayload, 0, strippedPayload.length, delta);
            }

            // Stream the complete updated file cleanly (without loading mdat into RAM!)
            if (tempOut.exists()) tempOut.delete();
            try (
                FileInputStream fis = new FileInputStream(m4aFile);
                FileOutputStream fos = new FileOutputStream(tempOut)
            ) {
                // 1. Copy everything before moov
                copyBytes(fis, fos, moovBox.offset);

                // 2. Skip original moov
                skipFully(fis, moovBox.size);

                // 3. Write new moov box
                fos.write(intToBe(newMoovSize));
                fos.write("moov".getBytes(StandardCharsets.US_ASCII));
                fos.write(newMoovPayload);

                // 4. Copy remaining file after moov
                byte[] buf = new byte[65536];
                int r;
                while ((r = fis.read(buf)) != -1) {
                    fos.write(buf, 0, r);
                }
                fos.flush();
            }

            if (!tempOut.exists() || tempOut.length() < 1024) {
                if (tempOut.exists()) tempOut.delete();
                return false;
            }

            if (!m4aFile.delete() || !tempOut.renameTo(m4aFile)) {
                // Fallback byte copy if atomic rename fails across filesystems
                try (
                    FileInputStream in = new FileInputStream(tempOut);
                    FileOutputStream out = new FileOutputStream(m4aFile)
                ) {
                    byte[] buf = new byte[65536];
                    int r;
                    while ((r = in.read(buf)) != -1) {
                        out.write(buf, 0, r);
                    }
                    out.flush();
                }
                tempOut.delete();
            }
            return true;
        } catch (Throwable t) {
            Log.w(TAG, "embedM4aMetadata failed: " + t.getMessage());
            try {
                if (tempOut.exists()) tempOut.delete();
            } catch (Throwable ignored) {}
            return false;
        }
    }

    private static List<BoxInfo> scanTopLevelBoxes(File file) throws IOException {
        List<BoxInfo> list = new ArrayList<>();
        long fileLen = file.length();
        try (RandomAccessFile raf = new RandomAccessFile(file, "r")) {
            long pos = 0;
            byte[] hdr = new byte[8];
            while (pos + 8 <= fileLen) {
                raf.seek(pos);
                raf.readFully(hdr);
                long size = readUInt32(hdr, 0);
                String type = new String(hdr, 4, 4, StandardCharsets.ISO_8859_1);
                int headerSize = 8;
                if (size == 1) {
                    if (pos + 16 > fileLen) break;
                    byte[] ext = new byte[8];
                    raf.readFully(ext);
                    size = readInt64(ext, 0);
                    headerSize = 16;
                } else if (size == 0) {
                    size = fileLen - pos;
                }
                if (size < headerSize || pos + size > fileLen) {
                    break;
                }
                list.add(new BoxInfo(type, pos, size, headerSize));
                pos += size;
            }
        }
        return list;
    }

    private static byte[] stripChildBox(byte[] parentPayload, String targetType) {
        ByteArrayOutputStream out = new ByteArrayOutputStream(parentPayload.length);
        int pos = 0;
        while (pos + 8 <= parentPayload.length) {
            long size = readUInt32(parentPayload, pos);
            String type = new String(parentPayload, pos + 4, 4, StandardCharsets.ISO_8859_1);
            int headerSize = 8;
            if (size == 1 && pos + 16 <= parentPayload.length) {
                size = readInt64(parentPayload, pos + 8);
                headerSize = 16;
            } else if (size == 0) {
                size = parentPayload.length - pos;
            }
            if (size < headerSize || pos + size > parentPayload.length) {
                out.write(parentPayload, pos, parentPayload.length - pos);
                break;
            }
            if (!targetType.equals(type)) {
                out.write(parentPayload, pos, (int) size);
            }
            pos += (int) size;
        }
        return out.toByteArray();
    }

    private static void shiftChunkOffsetsInPlace(byte[] buf, int start, int end, long delta) {
        int pos = start;
        while (pos + 8 <= end) {
            long size = readUInt32(buf, pos);
            String type = new String(buf, pos + 4, 4, StandardCharsets.ISO_8859_1);
            int headerSize = 8;
            if (size == 1 && pos + 16 <= end) {
                size = readInt64(buf, pos + 8);
                headerSize = 16;
            } else if (size == 0) {
                size = end - pos;
            }
            if (size < headerSize || pos + size > end) break;
            int boxEnd = pos + (int) size;

            if ("trak".equals(type) || "mdia".equals(type) || "minf".equals(type) || "stbl".equals(type)) {
                shiftChunkOffsetsInPlace(buf, pos + headerSize, boxEnd, delta);
            } else if ("stco".equals(type)) {
                // FullBox: 4 bytes version/flags + 4 bytes entryCount + entryCount * 4-byte uint32
                int dataStart = pos + headerSize;
                if (dataStart + 8 <= boxEnd) {
                    long count = readUInt32(buf, dataStart + 4);
                    int entryPos = dataStart + 8;
                    for (long i = 0; i < count && entryPos + 4 <= boxEnd; i++, entryPos += 4) {
                        long oldOff = readUInt32(buf, entryPos);
                        long newOff = oldOff + delta;
                        writeUInt32(buf, entryPos, newOff);
                    }
                }
            } else if ("co64".equals(type)) {
                // FullBox: 4 bytes version/flags + 4 bytes entryCount + entryCount * 8-byte int64
                int dataStart = pos + headerSize;
                if (dataStart + 8 <= boxEnd) {
                    long count = readUInt32(buf, dataStart + 4);
                    int entryPos = dataStart + 8;
                    for (long i = 0; i < count && entryPos + 8 <= boxEnd; i++, entryPos += 8) {
                        long oldOff = readInt64(buf, entryPos);
                        long newOff = oldOff + delta;
                        writeInt64(buf, entryPos, newOff);
                    }
                }
            }
            pos = boxEnd;
        }
    }

    private static byte[] buildUdtaBox(String title, String artist, String album, byte[] coverBytes)
        throws IOException {
        ByteArrayOutputStream ilstPayload = new ByteArrayOutputStream();

        String cleanTitle = (title != null && !title.trim().isEmpty()) ? title.trim() : "Unknown Title";
        String cleanArtist = (artist != null && !artist.trim().isEmpty()) ? artist.trim() : "Unknown Artist";
        String cleanAlbum = (album != null && !album.trim().isEmpty()) ? album.trim() : (cleanTitle + " (Single)");

        // ©nam (Title)
        ilstPayload.write(buildTextMetaItem(new byte[] { (byte) 0xA9, 'n', 'a', 'm' }, cleanTitle));
        // ©ART (Artist)
        ilstPayload.write(buildTextMetaItem(new byte[] { (byte) 0xA9, 'A', 'R', 'T' }, cleanArtist));
        // aART (Album Artist)
        ilstPayload.write(buildTextMetaItem(new byte[] { 'a', 'A', 'R', 'T' }, cleanArtist));
        // ©alb (Album)
        ilstPayload.write(buildTextMetaItem(new byte[] { (byte) 0xA9, 'a', 'l', 'b' }, cleanAlbum));
        // ©too (Encoding tool)
        ilstPayload.write(buildTextMetaItem(new byte[] { (byte) 0xA9, 't', 'o', 'o' }, "APU Music"));

        // covr (Embedded JPEG or PNG Album Artwork)
        if (coverBytes != null && coverBytes.length > 64) {
            boolean isPng =
                coverBytes.length > 8 &&
                (coverBytes[0] & 0xFF) == 0x89 &&
                coverBytes[1] == 'P' &&
                coverBytes[2] == 'N' &&
                coverBytes[3] == 'G';
            int dataType = isPng ? 14 : 13; // 13 = JPEG, 14 = PNG per Apple QuickTime/MP4 spec
            ilstPayload.write(buildBinaryMetaItem(new byte[] { 'c', 'o', 'v', 'r' }, dataType, coverBytes));
        }

        byte[] ilstBox = wrapBox("ilst".getBytes(StandardCharsets.US_ASCII), ilstPayload.toByteArray());
        byte[] hdlrBox = buildMdirHdlrBox();

        // meta is a FullBox: 4 bytes version/flags (0) + hdlr + ilst
        ByteArrayOutputStream metaPayload = new ByteArrayOutputStream();
        metaPayload.write(new byte[] { 0, 0, 0, 0 });
        metaPayload.write(hdlrBox);
        metaPayload.write(ilstBox);
        byte[] metaBox = wrapBox("meta".getBytes(StandardCharsets.US_ASCII), metaPayload.toByteArray());

        return wrapBox("udta".getBytes(StandardCharsets.US_ASCII), metaBox);
    }

    private static byte[] buildMdirHdlrBox() throws IOException {
        ByteArrayOutputStream p = new ByteArrayOutputStream();
        p.write(new byte[] { 0, 0, 0, 0 }); // version/flags
        p.write(new byte[] { 0, 0, 0, 0 }); // pre_defined
        p.write("mdir".getBytes(StandardCharsets.US_ASCII)); // handler_type
        p.write("appl".getBytes(StandardCharsets.US_ASCII)); // reserved[0] = appl (iTunes convention)
        p.write(new byte[] { 0, 0, 0, 0, 0, 0, 0, 0 }); // reserved[1..2]
        p.write(0); // null-terminated empty name
        return wrapBox("hdlr".getBytes(StandardCharsets.US_ASCII), p.toByteArray());
    }

    private static byte[] buildTextMetaItem(byte[] atomType, String value) throws IOException {
        byte[] utf8 = value.getBytes(StandardCharsets.UTF_8);
        return buildBinaryMetaItem(atomType, 1, utf8); // type 1 = UTF-8 text
    }

    private static byte[] buildBinaryMetaItem(byte[] atomType, int dataType, byte[] payload) throws IOException {
        ByteArrayOutputStream dataBody = new ByteArrayOutputStream(8 + payload.length);
        dataBody.write(intToBe(dataType)); // 4-byte type indicator (1=UTF8, 13=JPEG, 14=PNG)
        dataBody.write(new byte[] { 0, 0, 0, 0 }); // 4-byte locale
        dataBody.write(payload);
        byte[] dataBox = wrapBox("data".getBytes(StandardCharsets.US_ASCII), dataBody.toByteArray());
        return wrapBox(atomType, dataBox);
    }

    private static byte[] wrapBox(byte[] type4, byte[] payload) throws IOException {
        int totalSize = 8 + payload.length;
        ByteArrayOutputStream out = new ByteArrayOutputStream(totalSize);
        out.write(intToBe(totalSize));
        out.write(Arrays.copyOf(type4, 4));
        out.write(payload);
        return out.toByteArray();
    }

    private static void copyBytes(FileInputStream fis, FileOutputStream fos, long count) throws IOException {
        byte[] buf = new byte[65536];
        long remaining = count;
        while (remaining > 0) {
            int toRead = (int) Math.min(buf.length, remaining);
            int r = fis.read(buf, 0, toRead);
            if (r < 0) break;
            fos.write(buf, 0, r);
            remaining -= r;
        }
    }

    private static void skipFully(FileInputStream fis, long count) throws IOException {
        long remaining = count;
        while (remaining > 0) {
            long skipped = fis.skip(remaining);
            if (skipped <= 0) {
                if (fis.read() < 0) break;
                remaining--;
            } else {
                remaining -= skipped;
            }
        }
    }

    private static byte[] intToBe(int v) {
        return new byte[] {
            (byte) ((v >>> 24) & 0xFF),
            (byte) ((v >>> 16) & 0xFF),
            (byte) ((v >>> 8) & 0xFF),
            (byte) (v & 0xFF)
        };
    }

    private static long readUInt32(byte[] b, int off) {
        return ((long) (b[off] & 0xFF) << 24)
            | ((long) (b[off + 1] & 0xFF) << 16)
            | ((long) (b[off + 2] & 0xFF) << 8)
            | ((long) (b[off + 3] & 0xFF));
    }

    private static void writeUInt32(byte[] b, int off, long val) {
        b[off] = (byte) ((val >>> 24) & 0xFF);
        b[off + 1] = (byte) ((val >>> 16) & 0xFF);
        b[off + 2] = (byte) ((val >>> 8) & 0xFF);
        b[off + 3] = (byte) (val & 0xFF);
    }

    private static long readInt64(byte[] b, int off) {
        return ((long) (b[off] & 0xFF) << 56)
            | ((long) (b[off + 1] & 0xFF) << 48)
            | ((long) (b[off + 2] & 0xFF) << 40)
            | ((long) (b[off + 3] & 0xFF) << 32)
            | ((long) (b[off + 4] & 0xFF) << 24)
            | ((long) (b[off + 5] & 0xFF) << 16)
            | ((long) (b[off + 6] & 0xFF) << 8)
            | ((long) (b[off + 7] & 0xFF));
    }

    private static void writeInt64(byte[] b, int off, long val) {
        b[off] = (byte) ((val >>> 56) & 0xFF);
        b[off + 1] = (byte) ((val >>> 48) & 0xFF);
        b[off + 2] = (byte) ((val >>> 40) & 0xFF);
        b[off + 3] = (byte) ((val >>> 32) & 0xFF);
        b[off + 4] = (byte) ((val >>> 24) & 0xFF);
        b[off + 5] = (byte) ((val >>> 16) & 0xFF);
        b[off + 6] = (byte) ((val >>> 8) & 0xFF);
        b[off + 7] = (byte) (val & 0xFF);
    }
}
