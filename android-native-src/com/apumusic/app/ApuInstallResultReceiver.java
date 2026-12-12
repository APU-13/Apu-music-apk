package com.apumusic.app;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import java.io.File;
import java.lang.ref.WeakReference;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Receives Android PackageInstaller.Session commit callbacks for seamless in-app APK updates.
 *
 * Key reliability guarantees for Android 8-16 (including Xiaomi HyperOS/MIUI, OneUI, ColorOS):
 * 1. Launches STATUS_PENDING_USER_ACTION from the foreground Activity (never solely from a
 *    BroadcastReceiver context, which Android 10-16 & HyperOS silently block via BAL rules).
 * 2. If the app was backgrounded while downloading, stores the pending confirmation intent +
 *    APK path, posts a high-priority "Update Ready — Tap to Install" notification, and also
 *    auto-launches the installer the instant the user returns to APU Music.
 * 3. Falls back automatically to foreground Activity ACTION_VIEW (via dedicated ApuFileProvider)
 *    if PackageInstaller confirmation cannot be launched or stalls.
 */
public class ApuInstallResultReceiver extends BroadcastReceiver {
    private static final String TAG = "ApuInstallReceiver";
    public static final String ACTION_INSTALL_COMMIT = "com.apumusic.app.ACTION_INSTALL_COMMIT";
    public static final String EXTRA_INSTALL_PENDING_UPDATE = "apu_install_pending_update";
    private static final String UPDATE_CHANNEL_ID = "apu_music_updates";
    private static final int UPDATE_NOTIFICATION_ID = 4901;

    public interface InstallStatusListener {
        void onInstallStatus(String status, String message);
    }

    private static volatile InstallStatusListener listener;
    private static volatile WeakReference<Activity> foregroundActivityRef = new WeakReference<>(null);
    private static volatile boolean activityResumed = false;
    private static volatile Intent pendingConfirmIntent = null;
    private static volatile String pendingApkPath = null;
    private static volatile String pendingVersion = null;
    private static final AtomicBoolean sessionCallbackReceived = new AtomicBoolean(false);

    public static void setListener(InstallStatusListener l) {
        listener = l;
    }

    public static void clearListenerIfMatches(InstallStatusListener l) {
        if (listener == l) {
            listener = null;
        }
    }

    public static void setForegroundActivity(Activity activity, boolean resumed) {
        if (activity != null && !activity.isFinishing() && !activity.isDestroyed()) {
            foregroundActivityRef = new WeakReference<>(activity);
            activityResumed = resumed;
        } else if (!resumed) {
            activityResumed = false;
        }
    }

    public static void markActivityPaused(Activity activity) {
        Activity current = foregroundActivityRef.get();
        if (current == null || current == activity) {
            activityResumed = false;
        }
    }

    public static Activity getUsableForegroundActivity() {
        Activity act = foregroundActivityRef.get();
        if (act != null && !act.isFinishing() && !act.isDestroyed()) {
            return act;
        }
        return null;
    }

    public static boolean isActivityInForeground() {
        return activityResumed && getUsableForegroundActivity() != null;
    }

    public static void prepareForSessionInstall(File apkFile, String version) {
        sessionCallbackReceived.set(false);
        pendingConfirmIntent = null;
        pendingApkPath = apkFile != null ? apkFile.getAbsolutePath() : null;
        pendingVersion = version;
    }

    public static boolean hasSessionCallbackFired() {
        return sessionCallbackReceived.get();
    }

    public static boolean hasPendingInstallPrompt() {
        return pendingConfirmIntent != null || (pendingApkPath != null && new File(pendingApkPath).exists());
    }

    public static void clearPendingInstallPrompt(Context ctx) {
        pendingConfirmIntent = null;
        if (ctx != null) {
            try {
                NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) nm.cancel(UPDATE_NOTIFICATION_ID);
            } catch (Throwable ignored) {}
        }
    }

    /**
     * Launches a verified APK directly via ApuFileProvider + ACTION_VIEW from the foreground Activity.
     * Guaranteed to show Android's native Package Installer dialog on HyperOS/MIUI/OneUI/Pixel.
     */
    public static boolean launchDirectApkInstaller(Context ctx, File apkFile, String version) {
        if (ctx == null || apkFile == null || !apkFile.exists()) return false;
        try {
            Uri apkUri = ApuFileProvider.getUriForFile(
                ctx,
                ctx.getPackageName() + ".apufileprovider",
                apkFile
            );
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.setClipData(ClipData.newRawUri("APU Music Update", apkUri));
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            installIntent.putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                installIntent.putExtra(Intent.EXTRA_INSTALLER_PACKAGE_NAME, ctx.getPackageName());
            }

            Activity act = getUsableForegroundActivity();
            if (act != null && activityResumed) {
                act.runOnUiThread(() -> {
                    try {
                        act.startActivity(installIntent);
                    } catch (Throwable e) {
                        Log.w(TAG, "Foreground direct install failed, retrying with NEW_TASK: " + e.getMessage());
                        try {
                            installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            ctx.startActivity(installIntent);
                        } catch (Throwable e2) {
                            emit("error", "Could not open Android installer: " + e2.getMessage());
                        }
                    }
                });
                clearPendingInstallPrompt(ctx);
                emit("prompting", "Opening Android installer for v" + (version != null ? version : "") + "...");
                return true;
            }

            // App is backgrounded: save pending APK and show tap-to-install notification
            pendingApkPath = apkFile.getAbsolutePath();
            pendingVersion = version;
            postInstallReadyNotification(ctx, version);
            emit("ready", "Update downloaded! Tap Install Now or the notification to install.");
            return true;
        } catch (Throwable t) {
            Log.w(TAG, "Direct APK installer failed: " + t.getMessage());
            return false;
        }
    }

    /**
     * Called from MainActivity.onResume() / onNewIntent() to immediately show any queued
     * confirmation prompt or cached APK installer that completed while the app was backgrounded.
     */
    public static boolean consumePendingInstallOnResume(Activity activity, boolean forceFromNotificationTap) {
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) return false;
        Intent confirm = pendingConfirmIntent;
        if (confirm != null) {
            pendingConfirmIntent = null;
            clearPendingInstallPrompt(activity);
            activity.runOnUiThread(() -> {
                try {
                    activity.startActivity(confirm);
                    emit("prompting", "Confirm update in Android installer...");
                } catch (Throwable t) {
                    Log.w(TAG, "Pending confirm launch failed, falling back to direct installer: " + t.getMessage());
                    if (pendingApkPath != null) {
                        launchDirectApkInstaller(activity.getApplicationContext(), new File(pendingApkPath), pendingVersion);
                    } else {
                        emit("error", "Could not open Android installer: " + t.getMessage());
                    }
                }
            });
            return true;
        }
        if (forceFromNotificationTap && pendingApkPath != null) {
            File apk = new File(pendingApkPath);
            if (apk.exists()) {
                clearPendingInstallPrompt(activity);
                return launchDirectApkInstaller(activity.getApplicationContext(), apk, pendingVersion);
            }
        }
        return false;
    }

    private static void postInstallReadyNotification(Context ctx, String version) {
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel ch = new NotificationChannel(
                    UPDATE_CHANNEL_ID,
                    "APU Music Updates",
                    NotificationManager.IMPORTANCE_HIGH
                );
                ch.setDescription("Notifies when a downloaded APU Music update is ready to install");
                nm.createNotificationChannel(ch);
            }

            Intent tapIntent = new Intent(ctx, MainActivity.class);
            tapIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
            tapIntent.putExtra(EXTRA_INSTALL_PENDING_UPDATE, true);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent pi = PendingIntent.getActivity(ctx, UPDATE_NOTIFICATION_ID, tapIntent, flags);

            String label = (version != null && !version.isEmpty())
                ? ("APU Music v" + version + " Ready to Install")
                : "APU Music Update Ready to Install";

            Notification notification = new NotificationCompat.Builder(ctx, UPDATE_CHANNEL_ID)
                .setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setContentTitle(label)
                .setContentText("Tap to open the Android installer right now.")
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(pi)
                .build();

            nm.notify(UPDATE_NOTIFICATION_ID, notification);
        } catch (Throwable ignored) {}
    }

    private static void emit(String status, String message) {
        InstallStatusListener l = listener;
        if (l != null) {
            try {
                l.onInstallStatus(status, message);
            } catch (Throwable ignored) {}
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        sessionCallbackReceived.set(true);
        try {
            int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            String rawMsg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);

            switch (status) {
                case PackageInstaller.STATUS_PENDING_USER_ACTION: {
                    Intent confirmIntent;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        confirmIntent = intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class);
                    } else {
                        @SuppressWarnings("deprecation")
                        Intent legacy = intent.getParcelableExtra(Intent.EXTRA_INTENT);
                        confirmIntent = legacy;
                    }
                    if (confirmIntent != null) {
                        Activity act = getUsableForegroundActivity();
                        if (act != null && activityResumed) {
                            // Launch from the foreground Activity to bypass Android 10-16 & HyperOS/MIUI BAL blocks!
                            act.runOnUiThread(() -> {
                                try {
                                    act.startActivity(confirmIntent);
                                    clearPendingInstallPrompt(context);
                                    emit("prompting", "Confirm update in Android installer...");
                                } catch (Throwable t) {
                                    Log.w(TAG, "Foreground confirmIntent failed, switching to direct FileProvider installer: " + t.getMessage());
                                    if (pendingApkPath != null) {
                                        launchDirectApkInstaller(context.getApplicationContext(), new File(pendingApkPath), pendingVersion);
                                    } else {
                                        emit("error", "Could not open Android installer: " + t.getMessage());
                                    }
                                }
                            });
                        } else {
                            // App is currently backgrounded: queue for instant resume + notify user
                            pendingConfirmIntent = confirmIntent;
                            postInstallReadyNotification(context.getApplicationContext(), pendingVersion);
                            emit("ready", "Update downloaded! Return to APU Music or tap notification to install.");
                        }
                    } else if (pendingApkPath != null) {
                        launchDirectApkInstaller(context.getApplicationContext(), new File(pendingApkPath), pendingVersion);
                    } else {
                        emit("error", "Android installer prompt was unavailable.");
                    }
                    break;
                }

                case PackageInstaller.STATUS_SUCCESS:
                    clearPendingInstallPrompt(context);
                    emit("success", "APU Music updated successfully!");
                    break;

                case PackageInstaller.STATUS_FAILURE_ABORTED:
                    clearPendingInstallPrompt(context);
                    emit("cancelled", "Update installation was cancelled. Tap Install Now anytime to retry.");
                    break;

                case PackageInstaller.STATUS_FAILURE_CONFLICT:
                case PackageInstaller.STATUS_FAILURE_INCOMPATIBLE:
                    clearPendingInstallPrompt(context);
                    emit(
                        "conflict",
                        "Signature changed from an older build. Uninstall the old app once and install the new APK — all future updates will install seamlessly!"
                    );
                    break;

                case PackageInstaller.STATUS_FAILURE_STORAGE:
                    clearPendingInstallPrompt(context);
                    emit("error", "Not enough free storage space to install the update.");
                    break;

                case PackageInstaller.STATUS_FAILURE_INVALID:
                    clearPendingInstallPrompt(context);
                    emit("error", "Downloaded APK package was invalid or incomplete. Tap Retry Update.");
                    break;

                default:
                    Log.w(TAG, "Install failed (" + status + "): " + rawMsg);
                    // On OEMs like MIUI/HyperOS that occasionally reject PackageInstaller.Session with generic failure,
                    // fall back cleanly to foreground ACTION_VIEW installer with the verified APK before reporting failure.
                    if (pendingApkPath != null && new File(pendingApkPath).exists() && isActivityInForeground()) {
                        boolean launched = launchDirectApkInstaller(
                            context.getApplicationContext(),
                            new File(pendingApkPath),
                            pendingVersion
                        );
                        if (launched) break;
                    }
                    emit(
                        "error",
                        (rawMsg != null && !rawMsg.isEmpty())
                            ? ("Update install failed: " + rawMsg)
                            : "Update installation failed. Please tap Retry Update."
                    );
                    break;
            }
        } catch (Throwable t) {
            Log.w(TAG, "Install receiver guard: " + t.getMessage());
            if (pendingApkPath != null && new File(pendingApkPath).exists() && isActivityInForeground()) {
                launchDirectApkInstaller(context.getApplicationContext(), new File(pendingApkPath), pendingVersion);
            } else {
                emit("error", "Could not complete Android update: " + t.getMessage());
            }
        }
    }
}
