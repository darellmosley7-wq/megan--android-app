# Megan — Personal Agent Bot (Android app)

A real, installable Android app for **Megan**, Darell's personal agent bot.
Built with [Capacitor](https://capacitorjs.com/) — the same React web app
wrapped as a native Android app, so she can live on his Samsung S24 Ultra
as her own icon, not just inside Muse.

- **Package:** `com.darell.megan` · **Version:** 1.0.0 (versionCode 1)
- **Source of the design:** the Muse artifact `personal-agent-bot`
  (rebuilt 2026-11-29 with multi-bot support). This project is a **standalone
  rewrite** — it does **not** use Muse's runtime (`@hatch/space-sdk`) or the
  Muse database. Everything runs on the phone.

## What she does

| Tab | What works |
| --- | --- |
| **Chat** | Chat with the active bot. Voice input (mic), voice replies, thread list, source chips showing which taught notes she used. |
| **Video** | Her face — the original generated character (long dark hair, striking eyes), crossfading calm / listening / speaking portraits, with blinking, breathing sway, slow camera drift, and lip-sync while she talks. Optional self-camera. |
| **My bots** | Create and manage **multiple bots** (Grok-style). Each bot has her own name, personality, voice style, training, memories, chats, and virtual computer. Megan is bot 1, the default. Delete a bot (with confirmation) without touching the others — the last bot can't be deleted. |
| **Computer** | Each bot's own **virtual computer / VM workspace**: files, notes, and code; a JS runner (runs on the phone only); a terminal (`help`, `ls`, `cat`, `echo`, `date`, `whoami`, `clear`). |
| **Setup** | AI key settings, reminders (local notifications), backup / restore, and about. |

**Voice choices** (per bot, with sample buttons and pitch/speed sliders):

- **Megan Fox style** — low, smooth, sultry (pitch 0.85, rate 0.96)
- **Cardi B style** — bold, sassy, fast (pitch 1.28, rate 1.12)

Both are **original voices from the phone's own speech engine**, tuned in
those styles — **not recordings or clones of the real people**. The app says
so in the UI. Her face is likewise an original generated character, not a
real person's likeness.

**Tasks:** ask any bot in chat to make a checklist, plan, draft, or script
and she produces the finished work and **saves it into her own computer**
(Computer tab). Say "Remember that…" and she stores it as a long-term memory.

## Offline vs online

- **Offline (no key needed):** the app opens and works fully — chat answers
  come from her own training (facts + Q&A) and memories, tasks save files,
  video/voice use the phone's speech engine, and everything is stored
  on-device (localStorage). The app says "Offline mode" in Chat until a key
  is added.
- **Online (needs Darell's own AI key):** in **Setup**, paste an API key
  for an OpenAI-compatible endpoint (default `https://api.openai.com/v1`,
  model `gpt-4o-mini` — both changeable). The key is stored **only on the
  phone** (localStorage), is sent **only** to the endpoint he configured,
  and is never bundled in the app. Until he enters it, nothing is sent
  anywhere. Remove the key any time to go back offline.

## What she cannot do (honest limits)

- She cannot reach email, calendar, bank, or other apps, and she cannot
  trade or sign anything. She never asks for a password, seed phrase, or
  private key.
- She only runs while the app is open. Android will put her to sleep in the
  background unless battery optimisation is turned off for her (see below).
  Automatic background checks (like the ZEC bot watchdog) still live in
  Muse as scheduled tasks — this app does not replace those.
- No API key, mnemonic, seed phrase, or password is included anywhere in
  this project. **Never paste keys into a chat or a file — enter them in
  Setup on the phone.**

## Install on the S24 Ultra (sideload the APK)

See **BUILD-APK.md** for how to build the APK. Once you have
`app-debug.apk`:

1. Copy the APK to the phone (USB, Google Drive, or download it on the phone).
2. On the phone: **Settings → Security → Install unknown apps →** pick the
   app you are opening the APK from (e.g. Chrome / Files) → allow
   **"Allow from this source"**.
3. Tap the APK → **Install**. Megan's icon appears on the home screen.
4. Open her once, then grant what Android asks:
   - **Notifications** — for reminders set in Setup.
   - **Microphone** — only if you use voice input; **Camera** — only if you
     use self-camera in Video.
5. Optional, for longer background life: **Settings → Apps → Megan →
   Battery → Unrestricted** (Android may still pause her; she is not a
   system assistant).

To update later, build a new APK with a higher `versionCode` in
`android/app/build.gradle` and install over the old one — chats, training,
memories, and files stay on the phone.

## Build the web bundle (verified)

```bash
cd megan-android-app
npm install
npm run build        # TypeScript + Vite → dist/
npx cap sync android # copies dist/ into the Android project
```

Verified 2026-11-29 on this VM: `npm install` OK, `npm run build` OK,
`npx cap add android` + `npx cap sync android` OK.

## Build the APK

See **BUILD-APK.md** — including the one permission that is needed on the
machine that builds it. A full APK could **not** be built on this VM: its
network sandbox blocks loopback TCP, which Gradle needs to talk to its own
build daemon (see BUILD-APK.md for the exact error and the fix). The
project itself is complete and verified to the web-bundle + Capacitor-sync
stage; build the APK on any normal computer or in Android Studio.

## Project layout

```
megan-android-app/
├── capacitor.config.ts      # appId com.darell.megan, app name Megan
├── package.json             # React 19 + Vite 6 + Capacitor 8
├── src/
│   ├── App.tsx              # tabs: Chat / Video / My bots / Computer / Setup
│   ├── theme.css
│   ├── assets/              # Megan's 3 original portraits (neutral/smile/speaking)
│   ├── lib/
│   │   ├── store.ts         # on-device store (bots, threads, knowledge, memories, files, AI settings)
│   │   ├── brain.ts         # offline brain + online AI call + JS runner + terminal
│   │   └── voice.ts         # device speech synthesis, voice styles, voice input
│   └── components/Face.tsx  # animated video-chat face
├── android/                 # Capacitor Android project (generated, committed)
│   └── app/src/main/AndroidManifest.xml   # notifications / mic / camera permissions
├── assets/icon-512.png      # app icon (from her portrait)
├── README.md
├── BUILD-APK.md
└── scripts/build-apk.sh     # one-command APK build (normal machine)
```

## Files in this folder

- `megan-android-app.zip` (in `~/workspace/your_files/megan-android-app/`)
  is a zip of this project **without** `node_modules/`, `dist/`,
  `android/build/`, or the `.build-cache/` SDK downloads — run
  `npm install` after unzipping.
