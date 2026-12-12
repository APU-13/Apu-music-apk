import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const ANDROID_DIR = path.join(ROOT, 'android');
const APP_DIR = path.join(ANDROID_DIR, 'app');
const NATIVE_SRC_DIR = path.join(ROOT, 'android-native-src', 'com', 'apumusic', 'app');
const TARGET_JAVA_DIR = path.join(APP_DIR, 'src', 'main', 'java', 'com', 'apumusic', 'app');

// 1. Copy all native Android Java classes into Capacitor Android project
fs.mkdirSync(TARGET_JAVA_DIR, { recursive: true });
const javaFiles = fs.readdirSync(NATIVE_SRC_DIR).filter((f) => f.endsWith('.java'));
for (const file of javaFiles) {
  fs.copyFileSync(path.join(NATIVE_SRC_DIR, file), path.join(TARGET_JAVA_DIR, file));
  console.log(`Copied native Android class: ${file}`);
}

// 2. Add JitPack repository to android/build.gradle so NewPipeExtractor resolves cleanly
const rootGradlePath = path.join(ANDROID_DIR, 'build.gradle');
let rootGradle = fs.readFileSync(rootGradlePath, 'utf8');
if (!rootGradle.includes('https://jitpack.io')) {
  rootGradle = rootGradle.replace(
    /allprojects\s*\{\s*repositories\s*\{/,
    "allprojects {\n    repositories {\n        maven { url 'https://jitpack.io' }"
  );
  fs.writeFileSync(rootGradlePath, rootGradle);
  console.log('Added JitPack repository to android/build.gradle');
}

// 3. Patch android/app/build.gradle with Java 17, coreLibraryDesugaring, Media3, NewPipeExtractor, OkHttp & Conscrypt
const appGradlePath = path.join(APP_DIR, 'build.gradle');
let appGradle = fs.readFileSync(appGradlePath, 'utf8');

const appVersionName = process.env.APP_VERSION_NAME || '1.9.0';
const appVersionCode = Math.max(1, Number(process.env.APP_VERSION_CODE || '190') || 190);
appGradle = appGradle.replace(/versionName\s+"[^"]*"/, `versionName "${appVersionName}"`);
appGradle = appGradle.replace(/versionCode\s+\d+/, `versionCode ${appVersionCode}`);

if (!appGradle.includes('coreLibraryDesugaringEnabled true')) {
  appGradle = appGradle.replace(
    /defaultConfig\s*\{/,
    'defaultConfig {\n        multiDexEnabled true'
  );
  appGradle = appGradle.replace(
    /buildTypes\s*\{/,
    `compileOptions {
        coreLibraryDesugaringEnabled true
        sourceCompatibility JavaVersion.VERSION_17
        targetCompatibility JavaVersion.VERSION_17
    }
    packagingOptions {
        resources {
            excludes += ['META-INF/DEPENDENCIES', 'META-INF/LICENSE', 'META-INF/LICENSE.txt', 'META-INF/NOTICE', 'META-INF/NOTICE.txt', 'META-INF/*.kotlin_module']
        }
    }
    buildTypes {`
  );
}

const nativeDepsBlock = `
    // APU Music Native Engine (Media3 + NewPipeExtractor + Conscrypt + OkHttp)
    coreLibraryDesugaring 'com.android.tools:desugar_jdk_libs_nio:2.1.2'
    implementation 'androidx.media3:media3-exoplayer:1.4.1'
    implementation 'androidx.media3:media3-exoplayer-dash:1.4.1'
    implementation 'androidx.media3:media3-exoplayer-hls:1.4.1'
    implementation 'androidx.media3:media3-session:1.4.1'
    implementation 'androidx.media3:media3-ui:1.4.1'
    implementation 'androidx.media3:media3-datasource-okhttp:1.4.1'
    implementation 'androidx.media3:media3-common:1.4.1'
    implementation 'com.squareup.okhttp3:okhttp:4.12.0'
    implementation 'org.conscrypt:conscrypt-android:2.5.3'
    implementation 'com.github.TeamNewPipe:NewPipeExtractor:v0.26.3'
    implementation 'com.google.code.findbugs:jsr305:3.0.2'
`;

if (!appGradle.includes('media3-exoplayer')) {
  const idx = appGradle.lastIndexOf('dependencies {');
  if (idx !== -1) {
    const insertAt = idx + 'dependencies {'.length;
    appGradle = appGradle.slice(0, insertAt) + nativeDepsBlock + appGradle.slice(insertAt);
  }
}

fs.writeFileSync(appGradlePath, appGradle);
console.log('Patched android/app/build.gradle with Media3, NewPipeExtractor, Conscrypt & OkHttp');

// 4. Patch AndroidManifest.xml with foreground media playback, audio storage, notifications, Login Activity & Playback Service
const manifestPath = path.join(APP_DIR, 'src', 'main', 'AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf8');

const permissions = [
  '<uses-permission android:name="android.permission.INTERNET" />',
  '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
  '<uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />',
  '<uses-permission android:name="android.permission.WAKE_LOCK" />',
  '<uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />',
  '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
  '<uses-permission android:name="android.permission.VIBRATE" />',
  '<uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />',
  '<uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />',
  '<uses-permission android:name="android.permission.WRITE_SETTINGS" />',
  '<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
  '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />',
  '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
  '<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />',
  '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
  '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />',
  '<uses-permission android:name="android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION" />',
];

for (const permTag of permissions) {
  const nameMatch = permTag.match(/android:name="([^"]+)"/);
  if (nameMatch && !manifest.includes(nameMatch[1])) {
    manifest = manifest.replace('<application', `    ${permTag}\n\n    <application`);
  }
}

if (!manifest.includes('android:usesCleartextTraffic')) {
  manifest = manifest.replace(
    '<application',
    '<application android:usesCleartextTraffic="true" android:hardwareAccelerated="true" android:largeHeap="true"'
  );
} else if (!manifest.includes('android:largeHeap')) {
  manifest = manifest.replace('<application', '<application android:largeHeap="true"');
}

// Harden MainActivity so lock/unlock, dark-mode, screen density, or rotation changes never destroy & crash the WebView
manifest = manifest.replace(
  /<activity\b[^>]*android:name="[^"]*MainActivity"[^>]*>/,
  (tag) => {
    const fullConfigChanges =
      'orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode|density';
    let updated = tag;
    if (/android:configChanges="[^"]*"/.test(updated)) {
      updated = updated.replace(/android:configChanges="[^"]*"/, `android:configChanges="${fullConfigChanges}"`);
    } else {
      updated = updated.replace('<activity', `<activity android:configChanges="${fullConfigChanges}"`);
    }
    if (/android:launchMode="[^"]*"/.test(updated)) {
      updated = updated.replace(/android:launchMode="[^"]*"/, 'android:launchMode="singleTask"');
    } else {
      updated = updated.replace('<activity', '<activity android:launchMode="singleTask"');
    }
    return updated;
  }
);

// 4b. Write Home Screen Music Widget XML layout, background drawable, and provider info
const resDir = path.join(APP_DIR, 'src', 'main', 'res');
fs.mkdirSync(path.join(resDir, 'layout'), { recursive: true });
fs.mkdirSync(path.join(resDir, 'xml'), { recursive: true });
fs.mkdirSync(path.join(resDir, 'drawable'), { recursive: true });

fs.writeFileSync(
  path.join(resDir, 'drawable', 'apu_widget_bg.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#EE121216" />
    <corners android:radius="20dp" />
    <stroke android:width="1dp" android:color="#26FFFFFF" />
</shape>
`
);

fs.writeFileSync(
  path.join(resDir, 'layout', 'apu_music_widget.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/apu_widget_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@drawable/apu_widget_bg"
    android:gravity="center_vertical"
    android:orientation="horizontal"
    android:padding="12dp">

    <ImageView
        android:id="@+id/apu_widget_art"
        android:layout_width="52dp"
        android:layout_height="52dp"
        android:scaleType="centerCrop"
        android:src="@android:drawable/ic_media_play"
        android:contentDescription="Album artwork" />

    <LinearLayout
        android:layout_width="0dp"
        android:layout_height="wrap_content"
        android:layout_weight="1"
        android:orientation="vertical"
        android:paddingStart="12dp"
        android:paddingEnd="8dp">

        <TextView
            android:id="@+id/apu_widget_title"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:ellipsize="end"
            android:maxLines="1"
            android:text="APU Music"
            android:textColor="#FFFFFFFF"
            android:textSize="14sp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/apu_widget_artist"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:ellipsize="end"
            android:maxLines="1"
            android:text="Tap to play"
            android:textColor="#B3FFFFFF"
            android:textSize="12sp" />
    </LinearLayout>

    <ImageButton
        android:id="@+id/apu_widget_prev"
        android:layout_width="36dp"
        android:layout_height="36dp"
        android:background="@android:color/transparent"
        android:contentDescription="Previous track"
        android:src="@android:drawable/ic_media_previous"
        android:tint="#FFFFFFFF" />

    <ImageButton
        android:id="@+id/apu_widget_play"
        android:layout_width="42dp"
        android:layout_height="42dp"
        android:background="@android:color/transparent"
        android:contentDescription="Play or pause"
        android:src="@android:drawable/ic_media_play"
        android:tint="#FFFA2D48" />

    <ImageButton
        android:id="@+id/apu_widget_next"
        android:layout_width="36dp"
        android:layout_height="36dp"
        android:background="@android:color/transparent"
        android:contentDescription="Next track"
        android:src="@android:drawable/ic_media_next"
        android:tint="#FFFFFFFF" />
</LinearLayout>
`
);

fs.writeFileSync(
  path.join(resDir, 'xml', 'apu_music_widget_info.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="250dp"
    android:minHeight="64dp"
    android:targetCellWidth="4"
    android:targetCellHeight="1"
    android:updatePeriodMillis="0"
    android:initialLayout="@layout/apu_music_widget"
    android:resizeMode="horizontal|vertical"
    android:widgetCategory="home_screen" />
`
);

fs.writeFileSync(
  path.join(resDir, 'xml', 'apu_file_paths.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <cache-path name="apu_updates" path="updates/" />
    <cache-path name="apu_share" path="share/" />
    <cache-path name="apu_cache_root" path="." />
</paths>
`
);

const manifestComponents = [
  {
    marker: 'ApuFileProvider',
    xml: `        <provider
            android:name=".ApuFileProvider"
            android:authorities="\${applicationId}.apufileprovider"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/apu_file_paths" />
        </provider>`,
  },
  {
    marker: 'ApuInstallResultReceiver',
    xml: `        <receiver
            android:name=".ApuInstallResultReceiver"
            android:exported="false" />`,
  },
  {
    marker: 'ApuGoogleLoginActivity',
    xml: `        <activity
            android:name=".ApuGoogleLoginActivity"
            android:exported="false"
            android:theme="@style/Theme.AppCompat.NoActionBar"
            android:configChanges="orientation|keyboardHidden|screenSize" />`,
  },
  {
    marker: 'ApuPlaybackService',
    xml: `        <service
            android:name=".ApuPlaybackService"
            android:exported="true"
            android:stopWithTask="false"
            android:foregroundServiceType="mediaPlayback">
            <intent-filter>
                <action android:name="androidx.media3.session.MediaSessionService" />
                <action android:name="android.intent.action.MEDIA_BUTTON" />
            </intent-filter>
        </service>`,
  },
  {
    marker: 'ApuMusicWidgetProvider',
    xml: `        <receiver
            android:name=".ApuMusicWidgetProvider"
            android:exported="true"
            android:label="APU Music Player">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/apu_music_widget_info" />
        </receiver>`,
  },
  {
    marker: 'ApuBluetoothReceiver',
    xml: `        <receiver
            android:name=".ApuBluetoothReceiver"
            android:exported="true">
            <intent-filter>
                <action android:name="android.bluetooth.device.action.ACL_CONNECTED" />
                <action android:name="android.intent.action.HEADSET_PLUG" />
            </intent-filter>
        </receiver>`,
  },
];

for (const comp of manifestComponents) {
  if (!manifest.includes(comp.marker)) {
    manifest = manifest.replace('</application>', `\n${comp.xml}\n    </application>`);
  }
}

fs.writeFileSync(manifestPath, manifest);
console.log('Patched AndroidManifest.xml with Media3 Service, Update Installer, Home Screen Widget, Bluetooth Auto-Play & Google Login');
