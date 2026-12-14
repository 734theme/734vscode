#!/usr/bin/env bash
# regenerates images/734dark.png, images/734light.png and images/hero.png
# from real vscode running this checkout's themes
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
images=$here/../../images
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$images"

(cd "$here/../.." && node build.mjs >/dev/null) # themes/*.json from the palette
node "$here/capture.mjs" dark "$tmp/dark.png"
node "$here/capture.mjs" light "$tmp/light.png"

"$here/render.py" "$images/734dark.png" "$tmp/dark.png"
"$here/render.py" "$images/734light.png" "$tmp/light.png"
"$here/render.py" "$images/hero.png" "$tmp/dark.png" "$tmp/light.png"
ls -l "$images"/734dark.png "$images"/734light.png "$images"/hero.png
