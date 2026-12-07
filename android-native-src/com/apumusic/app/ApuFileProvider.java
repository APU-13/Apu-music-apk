package com.apumusic.app;

import androidx.core.content.FileProvider;

/**
 * Dedicated FileProvider subclass for APU Music APK updates and APK sharing.
 * Prevents AndroidManifest component-name collision with Capacitor's built-in
 * androidx.core.content.FileProvider (${applicationId}.fileprovider), which caused
 * "There was a problem while parsing the package" errors on Android 10-16.
 */
public class ApuFileProvider extends FileProvider {
}
