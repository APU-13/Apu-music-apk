package com.apumusic.app;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.provider.MediaStore;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Scans the Android device's local MediaStore for MP3, FLAC, M4A, WAV, and OGG music files
 * so users can play their own phone storage music directly in APU Music's Media3 engine.
 */
public final class ApuLocalMusicScanner {
    private ApuLocalMusicScanner() {}

    public static JSONArray scanDeviceAudio(Context context) {
        JSONArray results = new JSONArray();
        ContentResolver resolver = context.getContentResolver();
        Uri collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;

        String[] projection = new String[] {
            MediaStore.Audio.Media._ID,
            MediaStore.Audio.Media.TITLE,
            MediaStore.Audio.Media.ARTIST,
            MediaStore.Audio.Media.ALBUM,
            MediaStore.Audio.Media.ALBUM_ID,
            MediaStore.Audio.Media.DURATION,
            MediaStore.Audio.Media.MIME_TYPE,
            MediaStore.Audio.Media.SIZE
        };

        String selection = MediaStore.Audio.Media.IS_MUSIC + " != 0 AND " + MediaStore.Audio.Media.DURATION + " >= 15000";
        String sortOrder = MediaStore.Audio.Media.DATE_ADDED + " DESC";

        try (Cursor cursor = resolver.query(collection, projection, selection, null, sortOrder)) {
            if (cursor == null) return results;

            int idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID);
            int titleCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE);
            int artistCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST);
            int albumCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM);
            int albumIdCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM_ID);
            int durCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION);
            int mimeCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.MIME_TYPE);
            int sizeCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.SIZE);

            int count = 0;
            while (cursor.moveToNext() && count < 400) {
                long id = cursor.getLong(idCol);
                String title = cursor.getString(titleCol);
                String artist = cursor.getString(artistCol);
                String album = cursor.getString(albumCol);
                long albumId = cursor.getLong(albumIdCol);
                long durationMs = cursor.getLong(durCol);
                String mime = cursor.getString(mimeCol);
                long size = cursor.getLong(sizeCol);

                Uri contentUri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, id);
                Uri artUri = ContentUris.withAppendedId(Uri.parse("content://media/external/audio/albumart"), albumId);

                JSONObject item = new JSONObject();
                item.put("id", "device-audio-" + id);
                item.put("title", (title == null || title.trim().isEmpty()) ? "Unknown Track" : title.trim());
                item.put("artist", (artist == null || "<unknown>".equalsIgnoreCase(artist.trim()) || artist.trim().isEmpty())
                    ? "Local Artist" : artist.trim());
                item.put("album", (album == null || album.trim().isEmpty()) ? "Phone Storage" : album.trim());
                item.put("durationSec", Math.max(15, (int) (durationMs / 1000L)));
                item.put("localUri", contentUri.toString());
                item.put("albumArtUri", artUri.toString());
                item.put("mimeType", mime == null ? "audio/mpeg" : mime);
                item.put("sizeBytes", size);
                results.put(item);
                count++;
            }
        } catch (Exception ignored) {
            // Permission denied or empty media store
        }
        return results;
    }
}
