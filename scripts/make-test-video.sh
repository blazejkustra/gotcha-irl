#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/dev/test-orbit.mp4"
mkdir -p "$ROOT/dev"

python3 "$ROOT/scripts/render-orbit-frames.py" |
  ffmpeg -y -hide_banner -loglevel error \
    -f rawvideo -pix_fmt rgb24 -s 1080x1920 -r 30 -i - \
    -c:v libx264 -preset slow -profile:v high -crf 23 -maxrate 2000k -bufsize 4000k \
    -pix_fmt yuv420p -tag:v avc1 -movflags +faststart \
    "$OUT"

ls -l "$OUT"
