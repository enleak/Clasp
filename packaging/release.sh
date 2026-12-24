#!/bin/bash
# Run in a clean checkout after installing dmgbuild in a Python virtual environment.
set -euo pipefail
cd "$(dirname "$0")/.."
bash build.sh
xcrun swift test/vision-fixture.swift > .build/vision-test.png
export CLASP_FIXTURE="$PWD/.build/vision-test.png"
app=dist/Clasp.app
exe="$app/Contents/MacOS/Clasp"
ELECTRON_RUN_AS_NODE=1 "$exe" --test test/*.test.js
"$exe" --self-test
name=Clasp-macOS-arm64.dmg
"${PYTHON:-python3}" -m dmgbuild -s packaging/dmg.py Clasp "dist/$name"
hdiutil verify "dist/$name"
(cd dist && shasum -a 256 "$name" > "$name.sha256")

# Verify a copy from the final image, including extended attributes.
check=$(mktemp -d)
mkdir "$check/volume"
hdiutil attach "dist/$name" -readonly -nobrowse -mountpoint "$check/volume"
trap 'hdiutil detach "$check/volume"' EXIT
test "$(readlink "$check/volume/Applications")" = /Applications
ditto "$check/volume/Clasp.app" "$check/Clasp.app"
codesign --verify --deep --strict "$check/Clasp.app"
"$check/Clasp.app/Contents/MacOS/Clasp" --self-test
hdiutil detach "$check/volume"
trap - EXIT
rm -rf "$check"
