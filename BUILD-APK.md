# Building the APK for Megan

The project is complete. The web bundle builds and the Capacitor Android
project syncs (both verified 2026-11-29). This file is the exact recipe
for turning it into an installable `app-debug.apk`.

## Option 0 — GitHub Actions cloud build (recommended, no computer needed)

The project now includes `.github/workflows/build-apk.yml`. GitHub's
servers build the APK for free — no Android Studio, no Gradle on your
machine, and no permission flipping.

1. **Create a free GitHub account** at github.com if you don't have one,
   and sign in on your phone or a computer.
2. **Create a new repository** (green "New" button) — name it
   `megan-android-app`, leave it **Public** (or Private, your choice),
   and do **not** add a README/license (the project already has files).
3. **Upload the project:** on the new repo page, click
   "uploading an existing file" and drag in the contents of
   `megan-android-app.zip` (unzipped) — or, on a computer:
   ```bash
   cd megan-android-app
   git init
   git add .
   git commit -m "Megan Android app v1.0.0"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/megan-android-app.git
   git push -u origin main
   ```
   (Replace YOUR-USERNAME with your GitHub username.)
4. **Wait for the build:** open the repo's **Actions** tab — the
   "Build Megan APK" run starts automatically on push. It takes about
   5–10 minutes the first time.
5. **Download the APK:** when the run turns green, open it, scroll to
   **Artifacts**, download **megan-apk**, unzip it on your phone — the
   file inside is `app-debug.apk`. Then install it with the steps in
   "Install the APK on the S24 Ultra" below.
6. **To rebuild later** (after any change to the app), push the changed
   files to the repo and a new APK appears in Actions. You can also
   re-run it any time from Actions → "Build Megan APK" → Run workflow.

No keys or secrets are needed for this build, and nothing in the
project contains an API key — the AI key is entered later, in the app's
Setup tab on the phone.

## What you need

- A computer (Windows, Mac, or Linux) — or Android Studio.
- **Node.js 20+** and npm.
- **Java 17** (JDK 17 — Gradle 8.14 needs it; Java 21 also works).
- **Android SDK**: API level **36** platform, **build-tools 36.0.0**,
  platform-tools. Android Studio installs these for you; the manual
  route is below.
- About **2 GB** free disk, and a normal network connection (no sandbox
  proxy). **The build downloads ~1 GB** of SDK/Gradle dependencies on
  first run.

## Option A — Android Studio (easiest)

1. Unzip `megan-android-app.zip` and open a terminal in the folder.
2. `npm install`
3. `npm run build`
4. `npx cap sync android`
5. `npx cap open android` — opens the project in Android Studio.
6. Let Android Studio install the missing SDK pieces (it will prompt).
7. Menu: **Build → Build App Bundle(s) / APK(s) → Build APK(s)**.
8. The APK lands in `android/app/build/outputs/apk/debug/app-debug.apk`.

## Option B — command line

```bash
# 0. Prereqs: Node 20+, JDK 17, Android SDK (API 36 + build-tools 36.0.0).
#    Set these two variables to where yours live:
export JAVA_HOME=/path/to/jdk-17
export ANDROID_HOME=/path/to/android-sdk     # ANDROID_SDK_ROOT works too

# 1. Web bundle + sync it into the Android project
cd megan-android-app
npm install
npm run build
npx cap sync android

# 2. Build the debug APK (first run downloads Gradle + Android libraries)
cd android
./gradlew assembleDebug
# APK: android/app/build/outputs/apk/debug/app-debug.apk
```

Or run the script (same steps, with checks):

```bash
./scripts/build-apk.sh
```

For a signed release APK (Play Store / sharing), create a keystore with
`keytool -genkeypair` and add a `signingConfigs` block — the debug APK is
unsigned-for-release and is only for sideloading on your own phone.

## If you build on this VM (the one permission that blocks it)

A full APK **could not** be built on the Muse VM used to write this
project, for one specific reason — everything else was installed and
verified there (JDK 17 Temurin, Android SDK 36 + build-tools 36.0.0,
Gradle 8.14.3, licences accepted):

- Gradle talks to its own build daemon over **loopback TCP**
  (127.0.0.1). This VM's network sandbox blocks that: the daemon starts,
  the client connects, and instead of the daemon's bytes it receives the
  policy message *"muse: Other TCP connections is turned off for this
  assistant…"*, so Gradle fails with
  `Could not receive a message from the daemon` /
  `Unexpected type tag 109` (`109` = `m`, the first byte of that message).
  Proven with a plain Java loopback test on the same VM.
- **Fix attempted 2026-11-29:** Darell switched **other_tcp** from Deny
  to **Ask** in Settings → Permissions → Direct network protocols. That
  allowed exactly one daemon connection (port 38277, saved as a durable
  allow) — but Gradle picks a **new random port every time it starts a
  daemon**, so the next run asked for a different port (45533) and timed
  out again, and `--no-daemon` fails the same way (it still forks a
  single-use daemon over loopback). So the VM still cannot build the APK,
  even with the permission on Ask. **Use Option 0 (GitHub Actions) or
  Option A (Android Studio) instead.**
- A manual `aapt2`/`d8`/`apksigner` build without Gradle was considered
  and not attempted: it would need hand-compiling Capacitor's Android
  library and every AndroidX dependency, with a high risk of a broken
  package. The Gradle route above is the supported one.

## Install the APK on the S24 Ultra

1. Copy `app-debug.apk` to the phone.
2. **Settings → Security → Install unknown apps** → allow the app you
   open the APK from.
3. Tap the APK → **Install**.
4. Grant **Notifications** (reminders), **Microphone** (voice input) and
   **Camera** (self-camera in Video) when asked — only the ones you use.
5. Optional: **Settings → Apps → Megan → Battery → Unrestricted**, so
   Android pauses her less in the background.

## Troubleshooting

- `SDK location not found` → set `ANDROID_HOME` (or create
  `android/local.properties` with `sdk.dir=/path/to/android-sdk`).
- `JAVA_HOME is not set` / Gradle needs Java 17 → install JDK 17 and
  export `JAVA_HOME`.
- `npm run build` fails → delete `node_modules`, run `npm install` again,
  then `npm run build`.
- App opens but shows a white screen → re-run `npm run build` then
  `npx cap sync android` (the Android project copies `dist/` — it goes
  stale if you edit the web code without syncing).
- `INSTALL_FAILED_UPDATE_INCOMPATIBLE` on the phone → the installed copy
  was signed with a different key; uninstall the old Megan app first
  (your chats are stored in the app, so back them up in Setup first).
