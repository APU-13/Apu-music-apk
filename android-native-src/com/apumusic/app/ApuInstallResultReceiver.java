package com.apumusic.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import android.util.Log;

/**
 * Receives Android PackageInstaller.Session commit callbacks for seamless in-app APK updates.
 * Launches the system confirmation prompt on STATUS_PENDING_USER_ACTION and reports
 * success, user cancellation, or signature conflict back to the JS UI bridge.
 */
public class ApuInstallResultReceiver extends BroadcastReceiver {
    private static final String TAG = "ApuInstallReceiver";
    public static final String ACTION_INSTALL_COMMIT = "com.apumusic.app.ACTION_INSTALL_COMMIT";

    public interface InstallStatusListener {
        void onInstallStatus(String status, String message);
    }

    private static volatile InstallStatusListener listener;

    public static void setListener(InstallStatusListener l) {
        listener = l;
    }

    public static void clearListenerIfMatches(InstallStatusListener l) {
        if (listener == l) {
            listener = null;
        }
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
                        confirmIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(confirmIntent);
                        emit("prompting", "Confirm update in Android installer...");
                    } else {
                        emit("error", "Android installer prompt was unavailable.");
                    }
                    break;
                }

                case PackageInstaller.STATUS_SUCCESS:
                    emit("success", "APU Music updated successfully!");
                    break;

                case PackageInstaller.STATUS_FAILURE_ABORTED:
                    emit("cancelled", "Update installation was cancelled.");
                    break;

                case PackageInstaller.STATUS_FAILURE_CONFLICT:
                case PackageInstaller.STATUS_FAILURE_INCOMPATIBLE:
                    emit(
                        "conflict",
                        "Signature changed from an older build. Uninstall the old app once and install the new APK — all future updates will install seamlessly!"
                    );
                    break;

                case PackageInstaller.STATUS_FAILURE_STORAGE:
                    emit("error", "Not enough free storage space to install the update.");
                    break;

                case PackageInstaller.STATUS_FAILURE_INVALID:
                    emit("error", "Downloaded APK package was invalid or incomplete. Please try updating again.");
                    break;

                default:
                    Log.w(TAG, "Install failed (" + status + "): " + rawMsg);
                    emit(
                        "error",
                        (rawMsg != null && !rawMsg.isEmpty())
                            ? ("Update install failed: " + rawMsg)
                            : "Update installation failed. Please try again."
                    );
                    break;
            }
        } catch (Throwable t) {
            Log.w(TAG, "Install receiver guard: " + t.getMessage());
            emit("error", "Could not complete Android update: " + t.getMessage());
        }
    }
}
