#!/bin/bash
# Double-click to enable one-click and automatic updates for this extension.
# Registers updater/host.sh as a native messaging host for every installed Chromium browser
# (Chrome, Brave, Edge, Arc, Vivaldi, Chromium, Opera, Thorium). Undo: run it with --uninstall.
set -e
DIR="$(cd "$(dirname "$0")" && pwd -P)"
HOMEPAGE=$(sed -n 's/.*"homepage_url"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$DIR/manifest.json" | head -1)
OWNER=$(echo "$HOMEPAGE" | sed -n 's#.*github\.com/\([^/]*\)/\([^/]*\).*#\1#p')
REPO=$(echo "$HOMEPAGE" | sed -n 's#.*github\.com/\([^/]*\)/\([^/]*\).*#\2#p')
HOST=$(echo "com.$OWNER.$REPO" | tr 'A-Z' 'a-z' | sed 's/[^a-z0-9_.]/_/g')
NAME=$(sed -n 's/.*"name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$DIR/manifest.json" | head -1)

# Unpacked extension ID = SHA-256 of the folder path, first 32 hex chars mapped to a–p.
ID=$(printf '%s' "$DIR" | shasum -a 256 | cut -c1-32 | tr '0-9a-f' 'a-p')
IDS="\"chrome-extension://$ID/\""
for extra in "$@"; do
  case "$extra" in [a-p][a-p][a-p][a-p]*) IDS="$IDS, \"chrome-extension://$extra/\"" ;; esac
done

SUPPORT="$HOME/Library/Application Support"
BROWSERS=("Google/Chrome" "Google/Chrome Beta" "Google/Chrome Canary" "Chromium" "BraveSoftware/Brave-Browser"
          "Microsoft Edge" "Arc/User Data" "Vivaldi" "com.operasoftware.Opera" "Thorium")

if [ "$1" = "--uninstall" ]; then
  for b in "${BROWSERS[@]}"; do rm -f "$SUPPORT/$b/NativeMessagingHosts/$HOST.json"; done
  echo "Auto-update for $NAME removed."; exit 0
fi

chmod +x "$DIR/updater/host.sh"
xattr -dr com.apple.quarantine "$DIR" 2>/dev/null || true

n=0
for b in "${BROWSERS[@]}"; do
  [ -d "$SUPPORT/$b" ] || continue
  mkdir -p "$SUPPORT/$b/NativeMessagingHosts"
  cat > "$SUPPORT/$b/NativeMessagingHosts/$HOST.json" <<JSON
{
  "name": "$HOST",
  "description": "$NAME updater",
  "path": "$DIR/updater/host.sh",
  "type": "stdio",
  "allowed_origins": [ $IDS ]
}
JSON
  echo "✓ $b"
  n=$((n + 1))
done

echo
if [ "$n" = 0 ]; then echo "No Chromium browser found."; exit 1; fi
echo "Auto-update for $NAME is set up (extension ID $ID)."
echo "Do not move this folder; if you do, run this script again."
echo "Reload the extension once in chrome://extensions. You can close this window."
