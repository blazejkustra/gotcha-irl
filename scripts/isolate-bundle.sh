#!/usr/bin/env bash
# Dev only: runs the phone's object isolation code (modules/capture/ios) on a capture bundle on this Mac.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NATIVE="$ROOT/modules/capture/ios"
BIN="$ROOT/node_modules/.cache/gotcha-isolate"
mkdir -p "$(dirname "$BIN")"
swiftc -O -o "$BIN" "$NATIVE/OrbitMath.swift" "$NATIVE/CaptureBundle.swift" "$NATIVE/ObjectIsolation.swift" "$ROOT/dev/isolate/main.swift"
for bundle in "$@"; do "$BIN" "$bundle"; done
