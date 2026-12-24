#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
[[ $(uname -sm) == "Darwin arm64" ]] || { echo "Requires Apple Silicon"; exit 1; }
mkdir -p .build dist
fetch() {
  local file=".build/$1"
  if [[ ! -f "$file" ]]; then
    curl --proto '=https' -fsSL --retry 2 "$2" -o "$file.part"
    mv "$file.part" "$file"
  fi
  [[ "$(openssl dgst -"$3" -binary "$file" | openssl base64 -A)" == "$4" ]] || { echo "Digest mismatch: $file"; exit 1; }
}
fetch electron.zip https://github.com/electron/electron/releases/download/v45.8.2/electron-v45.8.2-darwin-arm64.zip sha256 S3AIKymsu3RtGg1PICkMp/mI8sB6KaIIKys7iLrHmx4=
fetch koffi.tgz https://registry.npmjs.org/koffi/-/koffi-3.5.1.tgz sha512 pCmXjnf0KQWd0b6mUwQiN0Rgf5DBqKiCDHa/zxNDFuQIOTg42GZPSXNohER/kvwZNFKxLXmFZz4Frv74VsYOkg==
fetch native.tgz https://registry.npmjs.org/@koromix/koffi-darwin-arm64/-/koffi-darwin-arm64-3.5.1.tgz sha512 zG+PeEzi0EKVWmN8dQZE8SYNmtrj95si2Lg5jqV+lh7QQDd4xTIAazkyS2iRTGMGpXfFNlvzC6V8nqND5ucZSA==
for dep in koffi native; do
  dest=node_modules/koffi
  if [[ $dep == native ]]; then dest=node_modules/@koromix/koffi-darwin-arm64; fi
  mkdir -p "$dest"
  tar xzf ".build/$dep.tgz" --strip-components=1 -C "$dest"
done
[[ ${1:-} != --deps ]] || exit 0
if [[ ! -d .build/runtime/Electron.app ]]; then ditto -xk .build/electron.zip .build/runtime; fi
runtime=.build/runtime
ELECTRON_RUN_AS_NODE=1 "$runtime/Electron.app/Contents/MacOS/Electron" icons.js
app=dist/Clasp.app
rm -rf "$app"
ditto "$runtime/Electron.app" "$app"
res="$app/Contents/Resources"
rm "$res/default_app.asar"
cp "$runtime/LICENSE" "$res/Electron-LICENSE"
cp "$runtime/LICENSES.chromium.html" "$res/"
cp .build/Clasp.icns "$res/ClaspRose.icns"
mkdir -p "$res/app/test"
cp -R package.json src node_modules "$res/app/"
cp test/smoke.js "$res/app/test/"
xcrun swiftc -target arm64-apple-macos13.0 -O native/Recognize.swift -o "$app/Contents/MacOS/ClaspVision"
plist="$app/Contents/Info.plist"
plutil -remove ElectronAsarIntegrity "$plist"
for k in CFBundleName CFBundleDisplayName CFBundleExecutable; do plutil -replace "$k" -string Clasp "$plist"; done
mv "$app/Contents/MacOS/Electron" "$app/Contents/MacOS/Clasp"
plutil -replace CFBundleIdentifier -string dev.enleak.clasp "$plist"
plutil -replace CFBundleIconFile -string ClaspRose.icns "$plist"
plutil -replace CFBundleVersion -string 3 "$plist"
plutil -replace CFBundleShortVersionString -string 0.3.0 "$plist"
plutil -insert LSUIElement -bool YES "$plist"
plutil -insert NSPasteboardUsageDescription -string 'Clasp reads new copies for your local history while capture is enabled.' "$plist"
mkdir -p "$app/Contents/Frameworks/Electron Helper.app/Contents/Resources"
codesign --force --deep --sign - "$app"
codesign --verify --strict --deep "$app"
