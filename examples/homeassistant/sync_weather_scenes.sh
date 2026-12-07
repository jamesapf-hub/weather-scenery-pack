#!/bin/sh
set -eu

TARGET_DIR="${1:-/config/www/weather_scenes}"
ARCHIVE_URL="https://codeload.github.com/jamesapf-hub/weather-scenery-pack/tar.gz/refs/heads/main"
TMP_DIR="$(mktemp -d)"

cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT INT TERM

if command -v curl >/dev/null 2>&1; then
  curl -fsSL "$ARCHIVE_URL" -o "$TMP_DIR/pack.tar.gz"
elif command -v wget >/dev/null 2>&1; then
  wget -qO "$TMP_DIR/pack.tar.gz" "$ARCHIVE_URL"
else
  echo "Error: curl or wget is required." >&2
  exit 1
fi

tar -xzf "$TMP_DIR/pack.tar.gz" -C "$TMP_DIR"
SRC_DIR="$(find "$TMP_DIR" -maxdepth 1 -mindepth 1 -type d | head -n 1)"

if [ -z "$SRC_DIR" ] || [ ! -f "$SRC_DIR/manifest.json" ]; then
  echo "Error: extracted archive missing manifest.json." >&2
  exit 1
fi

mkdir -p "$TARGET_DIR/scenes/480x480" "$TARGET_DIR/scenes/hires" \
  "$TARGET_DIR/celestial" "$TARGET_DIR/moons" "$TARGET_DIR/trees" "$TARGET_DIR/effects"

cp -f "$SRC_DIR"/scenes/480x480/*.jpg "$TARGET_DIR/scenes/480x480/"
cp -f "$SRC_DIR"/scenes/480x480/*.jpg "$TARGET_DIR/"
cp -f "$SRC_DIR"/scenes/hires/*.jpg "$TARGET_DIR/scenes/hires/"
cp -Rf "$SRC_DIR/celestial/." "$TARGET_DIR/celestial/"
cp -Rf "$SRC_DIR/moons/." "$TARGET_DIR/moons/"
cp -Rf "$SRC_DIR/trees/." "$TARGET_DIR/trees/"
cp -Rf "$SRC_DIR/effects/." "$TARGET_DIR/effects/"

if [ -f "$SRC_DIR/dist/weather-scenery-card.js" ]; then
  cp -f "$SRC_DIR/dist/weather-scenery-card.js" "$TARGET_DIR/weather-scenery-card.js"
fi
cp -f "$SRC_DIR/manifest.json" "$TARGET_DIR/manifest.json"

VERSION="$(sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$TARGET_DIR/manifest.json" | head -n 1)"
echo "Synced weather-scenery-pack v${VERSION:-unknown} to $TARGET_DIR"
