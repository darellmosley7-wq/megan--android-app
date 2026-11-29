#!/usr/bin/env bash
# Build Megan's debug APK. Run from the project root (megan-android-app/).
# Needs: Node 20+, JDK 17, Android SDK (API 36 + build-tools 36.0.0).
# See BUILD-APK.md for the full recipe and troubleshooting.
set -euo pipefail

cd "$(dirname "$0")/.."

: "${JAVA_HOME:?Set JAVA_HOME to your JDK 17, e.g. /usr/lib/jvm/java-17-openjdk}"
: "${ANDROID_HOME:?Set ANDROID_HOME to your Android SDK, e.g. ~/Android/Sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"

if ! command -v node >/dev/null; then echo "Node.js is required (20+)."; exit 1; fi
if ! command -v npm >/dev/null; then echo "npm is required."; exit 1; fi

echo "== 1. Web bundle =="
npm install
npm run build

echo "== 2. Sync into the Android project =="
npx cap sync android

echo "== 3. Build the debug APK =="
cd android
./gradlew assembleDebug

APK="app/build/outputs/apk/debug/app-debug.apk"
echo ""
echo "Done. APK: $(pwd)/$APK"
ls -la "$APK"
