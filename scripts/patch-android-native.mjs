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

if (!appGradle.includes('coreLibraryDesugaringEnabled true')) {
  appGradle = appGradle.replace(/versionName\s+"[^"]*"/, 'versionName "1.9"');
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
  '<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
  '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />',
  '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
  '<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />',
  '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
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
    '<application android:usesCleartextTraffic="true" android:hardwareAccelerated="true"'
  );
}

const componentsXml = `
        <activity
            android:name=".ApuGoogleLoginActivity"
            android:exported="false"
            android:theme="@style/Theme.AppCompat.NoActionBar"
            android:configChanges="orientation|keyboardHidden|screenSize" />

        <service
            android:name=".ApuPlaybackService"
            android:exported="true"
            android:foregroundServiceType="mediaPlayback">
            <intent-filter>
                <action android:name="androidx.media3.session.MediaSessionService" />
            </intent-filter>
        </service>
`;

if (!manifest.includes('ApuPlaybackService')) {
  manifest = manifest.replace('</application>', `${componentsXml}\n    </application>`);
}

fs.writeFileSync(manifestPath, manifest);
console.log('Patched AndroidManifest.xml with Media3 Foreground Service & Google Login Activity');
