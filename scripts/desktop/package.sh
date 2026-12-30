#!/bin/sh
# Builds the committed HEAD in a temporary folder and packs a ZIP for a desktop computer:
# Meridian-Windows-x64.zip with node.exe, or meridian-desktop-COMMIT.zip without it.
# Usage: scripts/desktop/package.sh OUTPUT_FOLDER [NODE_FOLDER]
# NODE_FOLDER holds node.exe and LICENSE from the official Windows x64 ZIP of Node 24.13 or newer. Nothing is downloaded for it.
set -eu

fail() { echo "$1" >&2; exit 1; }
[ $# -eq 1 ] || [ $# -eq 2 ] || { echo "Usage: $0 OUTPUT_FOLDER [NODE_FOLDER]" >&2; exit 2; }
[ -d "$1" ] || fail "The output folder does not exist: $1"
output=$(cd "$1" && pwd -P)
repo=$(cd "$(dirname "$0")/../.." && pwd -P)
case "$output/" in "$repo"/*) fail "The output folder must be outside the repository." ;; esac
runtime=
if [ $# -eq 2 ]; then
  [ -f "$2/node.exe" ] && [ -f "$2/LICENSE" ] || fail "node.exe or LICENSE is missing in $2"
  runtime=$(cd "$2" && pwd -P)
  file -b "$runtime/node.exe" | grep 'PE32+' | grep -q 'x86-64' || fail "node.exe is not a Windows x64 program."
fi
name=meridian-desktop-$(git -C "$repo" rev-parse --short=12 HEAD)
zip=$name.zip
[ -z "$runtime" ] || zip=Meridian-Windows-x64.zip
[ ! -e "$output/$zip" ] || fail "$output/$zip exists already."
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
mkdir -p "$release/src/watch" "$release/src/context" "$release/src/layers" "$release/src/countries" "$release/src/intelligence" "$release/scripts/desktop" "$release/licenses"
cp -R dist server package.json package-lock.json "$release/"
cp -R src/data src/lib "$release/src/"
cp src/watch/engine.js src/watch/prefs.js "$release/src/watch/"
if [ -f src/watch/briefing.js ]; then cp src/watch/briefing.js "$release/src/watch/"; fi
cp src/context/actors.js src/context/archive.js src/context/why.js "$release/src/context/"
# Saved briefings use the rules of the page.
cp src/intelligence/analysis.js src/intelligence/changes.js src/intelligence/daily.js src/intelligence/evidence.js src/intelligence/history.js src/intelligence/signals.js "$release/src/intelligence/"
cp src/layers/lib.js "$release/src/layers/"
cp src/countries/directory.json "$release/src/countries/"
cp scripts/enable-push.mjs "$release/scripts/"
cp scripts/desktop/host.js scripts/desktop/start.js "$release/scripts/desktop/"
awk '{ printf "%s\r\n", $0 }' scripts/desktop/start.cmd > "$release/Start Meridian.cmd"
awk '{ printf "%s\r\n", $0 }' scripts/desktop/NOTICES.txt > "$release/NOTICES.txt"
if [ -n "$runtime" ]; then
  cp "$runtime/node.exe" "$release/node.exe"
  cp "$runtime/LICENSE" "$release/node-LICENSE.txt"
fi
cd "$release"
npm ci --omit=dev --ignore-scripts --no-bin-links --no-audit --no-fund
cp node_modules/leaflet/LICENSE licenses/leaflet.txt
for font in noto-sans noto-serif source-serif-4; do cp "node_modules/@fontsource-variable/$font/LICENSE" "licenses/$font.txt"; done
# Only for development, or already part of dist.
rm -r server/vite.js node_modules/leaflet node_modules/@fontsource-variable

# NOTICES.txt has the licences of packages that come without a file.
find node_modules -name package.json -not -path '*/@nodable/entities/*' -not -path '*/http_ece/*' | while read -r file; do
  dir=${file%package.json}
  [ -f "${dir}LICENSE" ] || [ -f "${dir}LICENSE.txt" ] || [ -f "${dir}license.md" ] || fail "${dir} has no LICENSE."
done

# Compiled modules from this computer would not load on another system.
if find . -name '*.node' | grep .; then fail "The release contains compiled modules."; fi
# Fails here, not on the other computer, when the server needs a file that is not packed.
node --input-type=module -e "for (const file of ['server/app.js', 'server/archive.js', 'server/config.js', 'server/push.js', 'scripts/desktop/host.js']) await import('./' + file)"

cd "$work"
zip -qrX "$output/$zip" "$name"
cd "$output"
shasum -a 256 "$zip" > "$zip.sha256"
echo "$output/$zip"
