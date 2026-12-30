#!/bin/sh
# Builds the committed HEAD in a temporary folder and packs what the phone needs to run it.
# Usage: scripts/termux/package.sh OUTPUT_FOLDER
set -eu

[ $# -eq 1 ] || { echo "Usage: $0 OUTPUT_FOLDER" >&2; exit 2; }
mkdir -p "$1"
output=$(cd "$1" && pwd)
repo=$(cd "$(dirname "$0")/../.." && pwd)
name=meridian-$(git -C "$repo" rev-parse --short=12 HEAD)
[ -z "$(git -C "$repo" status --porcelain)" ] || echo "Note: uncommitted changes are not packaged." >&2

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/source"
git -C "$repo" archive --output="$work/source.tar" HEAD
tar -xf "$work/source.tar" -C "$work/source"
cd "$work/source"
npm ci --no-audit --no-fund
npm run build

release=$work/$name
mkdir -p "$release/src" "$release/scripts"
cp -R dist server package.json package-lock.json "$release/"
cp -R src/data src/lib "$release/src/"
cp -R scripts/termux "$release/scripts/"
cp scripts/backup.mjs "$release/scripts/"
(cd "$release" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)

# Compiled modules from this computer would not load on Android.
if find "$release" -name '*.node' | grep .; then echo "The release contains compiled modules." >&2; exit 1; fi
# Fails here, not on the phone, when the server needs a file that is not packed.
(cd "$release" && node --input-type=module -e "await import('./server/app.js'); await import('./server/archive.js')")

COPYFILE_DISABLE=1 tar --no-xattrs -czf "$output/$name.tar.gz" -C "$work" "$name"
cd "$output"
shasum -a 256 "$name.tar.gz" > "$name.tar.gz.sha256"
echo "$output/$name.tar.gz"
