# Changelog

All notable changes to **APU Music** are documented in this file.

## [1.9.1] — Android 10–16 Stability & UI Polish Release

### Fixed
- **Seamless In-App APK Updates ("There was a problem while parsing the package"):** Replaced the duplicate `FileProvider` manifest component with a dedicated `ApuFileProvider`, upgraded the in-app updater to Android's native `PackageInstaller.Session` API with atomic `.tmp` downloads, ZIP magic-byte & `PackageManager` archive pre-verification, and added persistent APK signing across GitHub Actions builds so future updates install smoothly in-place.
- **Android 10–16 Phone Unlock & Reopen Crash Loop:** Eliminated the Media3 `ExoPlayer` wrong-thread `IllegalStateException` triggered when unlocking the phone or reopening the app during background playback by mirroring playback state through thread-safe volatile snapshots on the main looper.
- **Screen-Off WebView Renderer & GPU Recovery:** Removed forced WebView hardware-layer allocation that caused Mali/Adreno GPU surface-lost crashes on unlock, added `onRenderProcessGone` graceful auto-recovery so background `lmkd` renderer kills never crash the app or stop music, and paused WebView bridge event spam while the screen is locked.
- **Foreground Service, Artwork Binder & Memory Hardening:** Downscaled notification/widget artwork bitmaps (`<= 384px`, `RGB_565`) to eliminate `TransactionTooLargeException` and OOM errors, added guaranteed fallback foreground promotion for Android 12–16, guarded hardware `AudioEffect` calls and recycled widget bitmaps, and enabled `android:largeHeap` + full `MainActivity` `configChanges` handling.

### Improved
- **Persistent Light/Dark Theme Toggle:** Header theme switch saves preference to `localStorage` across refreshes.
- **Compact Expandable Lyrics Tools & Apple Spring Interactions:** Lyrics Tools card stays compact by default, expands smoothly on tap, and collapses after use, paired with fluid spring tap animations across cards and buttons.
- **5-Second Auto-Dismissing Vertical Canvas Pill:** Vertical Canvas cinema toggle appears cleanly for the first 5 seconds of a track with a subtle progress sweep before fading away.

## [1.9.0] — Latest Major Release

### Added
- **Word-by-Word Glow Lyrics Engine:** 60fps audio-clock synced per-word highlight sweep with syllable-weighted cadence, Enhanced LRC `<mm:ss.xx>` support, and per-track timing offset adjustment (`−0.2s` / `0.0s` / `+0.2s`).
- **Live Lyrics Translation & Phonetic Romanization:** Instant inline switcher inside the Lyrics tab for **Original**, **Romanized**, **English**, **Hindi**, **Bengali**, and **Spanish**.
- **Karaoke Vocal Remover & Sing-Along Mode:** Real-time Web Audio L-R phase-cancellation vocal cut (`0–100%` slider) with 185Hz bass preservation and oversized sing-along lyrics view.
- **Vibe Reels (30-Second Vertical Music Discovery Feed):** Full-screen vertical swipe feed with instant 30s previews, Like, Play Full Song, and Add to Queue actions.
- **Instant Humming / Song Recognizer:** Identify songs by humming, singing, capturing nearby audio, or entering a lyric hint, with direct playable YouTube Music matches.
- **Spatial 8D, Concert Hall & Live Arena Audio:** 4-way spatial audio engine featuring smooth 360° 8D Orbit panning and procedural stereo Concert Hall & Live Arena convolution reverb.
- **Headphone-Specific Auto-EQ Profiles:** Auto-detects connected Bluetooth/wired headphones via live output device monitoring and applies curated 15-band EQ profiles (Sony WH-1000XM5, AirPods Pro 2, Galaxy Buds, Bose QC Ultra, Sennheiser HD 650 & more).
- **Music Alarm Clock with Smart Wake-Up Fade:** Schedule wake-up songs or playlists with gentle `30s / 60s / 120s` volume fade-in ramps, recurring days, and 5-minute snooze overlay.
- **Explore Live Trending Charts & Sound Atlas:** Compact multi-cover collage cards for **India Top 50**, **Global Top 50**, **YouTube Shorts Top 50**, and **Top Trending Artists**, plus **Sound Atlas** with 12 native-script regional & global languages.
- **Sidebar GitHub Auto-Updater & APK Share:** Automatic version checks against GitHub Releases with direct APK download and 1-tap APK/link sharing.
- **Minimal 3-Zone Mobile Top Header & Equalizer Drawer:** Clean mobile navigation bar with a custom 3-bar crimson equalizer toggle positioned beneath the APU Music logo.

### Fixed
- **Vertical Canvas Video Loading:** Fixed Apple Music motion-art lookup across album catalogs, enforced H.264 (`avc1`) HLS stream selection for seamless Chrome/Android WebView playback, added oEmbed-verified YouTube Shorts fallback, and rendered an animated album-cover underlay so Canvas never stalls on a blank frame.
- **YouTube Previously Liked Songs & Playlists Sync:** Combined YouTube `playlistId=LL` + `myRating=like` (web) and `VLLM` + `FEmusic_liked_videos` (Android APK), added automatic OAuth re-consent on expired tokens, auto-hydrated missing track metadata, pinned liked/playlist tracks in storage, and upgraded Library & Home playlist cards with 2×2 cover art mosaics and expandable track lists.
