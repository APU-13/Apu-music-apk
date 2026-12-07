package com.apumusic.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.os.Build;
import android.widget.RemoteViews;
import androidx.media3.common.util.UnstableApi;

/**
 * APU Music Home Screen Widget (4x1 / 4x2 resizable).
 * Displays cover artwork, track title, artist, and Previous / Play-Pause / Next controls.
 * Updates strictly on track or playback state transitions (zero background polling!).
 */
@UnstableApi
public class ApuMusicWidgetProvider extends AppWidgetProvider {

    private static volatile String lastTitle = "APU Music";
    private static volatile String lastArtist = "Tap to open & play";
    private static volatile boolean lastPlaying = false;
    private static volatile Bitmap lastArtwork = null;

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        try {
            ApuPlaybackService svc = ApuPlaybackService.getInstance();
            if (svc != null && !svc.getCurrentTrackId().isEmpty()) {
                lastTitle = svc.getCurrentTitle();
                lastArtist = svc.getCurrentArtist();
                lastPlaying = svc.isPlaying();
                Bitmap art = svc.getCurrentArtBitmap();
                if (art != null && !art.isRecycled()) {
                    lastArtwork = art;
                }
            }
            if (appWidgetIds != null) {
                for (int widgetId : appWidgetIds) {
                    appWidgetManager.updateAppWidget(widgetId, buildRemoteViews(context));
                }
            }
        } catch (Throwable ignored) {}
    }

    public static void updateAllWidgets(
        Context context,
        String title,
        String artist,
        boolean isPlaying,
        Bitmap artwork
    ) {
        if (context == null) return;
        lastTitle = (title != null && !title.isEmpty()) ? title : "APU Music";
        lastArtist = (artist != null && !artist.isEmpty()) ? artist : "APU Music";
        lastPlaying = isPlaying;
        if (artwork != null && !artwork.isRecycled()) {
            lastArtwork = artwork;
        }
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            ComponentName cn = new ComponentName(context, ApuMusicWidgetProvider.class);
            int[] ids = mgr.getAppWidgetIds(cn);
            if (ids != null && ids.length > 0) {
                RemoteViews views = buildRemoteViews(context);
                for (int id : ids) {
                    mgr.updateAppWidget(id, views);
                }
            }
        } catch (Throwable ignored) {}
    }

    private static PendingIntent buildActionIntent(Context context, String action, int reqCode) {
        Intent intent = new Intent(context, ApuPlaybackService.class);
        intent.setAction(action);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return PendingIntent.getForegroundService(context, reqCode, intent, flags);
        }
        return PendingIntent.getService(context, reqCode, intent, flags);
    }

    private static RemoteViews buildRemoteViews(Context context) {
        int layoutId = context.getResources().getIdentifier("apu_music_widget", "layout", context.getPackageName());
        RemoteViews views = new RemoteViews(context.getPackageName(), layoutId);

        int idRoot = context.getResources().getIdentifier("apu_widget_root", "id", context.getPackageName());
        int idArt = context.getResources().getIdentifier("apu_widget_art", "id", context.getPackageName());
        int idTitle = context.getResources().getIdentifier("apu_widget_title", "id", context.getPackageName());
        int idArtist = context.getResources().getIdentifier("apu_widget_artist", "id", context.getPackageName());
        int idPrev = context.getResources().getIdentifier("apu_widget_prev", "id", context.getPackageName());
        int idPlay = context.getResources().getIdentifier("apu_widget_play", "id", context.getPackageName());
        int idNext = context.getResources().getIdentifier("apu_widget_next", "id", context.getPackageName());

        if (idTitle != 0) views.setTextViewText(idTitle, lastTitle);
        if (idArtist != 0) views.setTextViewText(idArtist, lastArtist);
        if (idArt != 0) {
            Bitmap art = lastArtwork;
            if (art != null && !art.isRecycled()) {
                views.setImageViewBitmap(idArt, art);
            } else {
                views.setImageViewResource(idArt, android.R.drawable.ic_media_play);
            }
        }
        if (idPlay != 0) {
            views.setImageViewResource(
                idPlay,
                lastPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play
            );
            views.setOnClickPendingIntent(idPlay, buildActionIntent(context, ApuPlaybackService.ACTION_TOGGLE_PLAY, 202));
        }
        if (idPrev != 0) {
            views.setOnClickPendingIntent(idPrev, buildActionIntent(context, ApuPlaybackService.ACTION_PREV, 201));
        }
        if (idNext != 0) {
            views.setOnClickPendingIntent(idNext, buildActionIntent(context, ApuPlaybackService.ACTION_NEXT, 203));
        }

        Intent launch = new Intent(context, MainActivity.class);
        launch.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent openPi = PendingIntent.getActivity(context, 200, launch, flags);
        if (idRoot != 0) views.setOnClickPendingIntent(idRoot, openPi);

        return views;
    }
}
