package com.apumusic.app;

import android.bluetooth.BluetoothDevice;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import androidx.core.content.ContextCompat;
import androidx.media3.common.util.UnstableApi;

/**
 * Automatically resumes APU Music playback when Bluetooth earbuds, headphones,
 * or car audio connect (controlled by user's Bluetooth Auto-Play toggle in Settings).
 */
@UnstableApi
public class ApuBluetoothReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        SharedPreferences prefs = context.getSharedPreferences("apu_music_system_prefs", Context.MODE_PRIVATE);
        if (!prefs.getBoolean("bluetooth_autoplay", true)) return;

        String action = intent.getAction();
        boolean connected = false;
        if (BluetoothDevice.ACTION_ACL_CONNECTED.equals(action)) {
            connected = true;
        } else if (Intent.ACTION_HEADSET_PLUG.equals(action)) {
            connected = intent.getIntExtra("state", 0) == 1;
        }
        if (!connected) return;

        ApuPlaybackService svc = ApuPlaybackService.getInstance();
        if (svc != null && !svc.isPlaying() && !svc.getCurrentTrackId().isEmpty()) {
            Intent resumeIntent = new Intent(context, ApuPlaybackService.class);
            resumeIntent.setAction(ApuPlaybackService.ACTION_RESUME_BT);
            try {
                ContextCompat.startForegroundService(context, resumeIntent);
            } catch (Throwable ignored) {}
        }
    }
}
