#!/usr/bin/env bash
# Development only: copies recorded capture bundles into a simulator's copy of the app, so the
# scan screen can run them through the real pipeline (the simulator has no ARKit camera).
# Masks made on the Mac by scripts/isolate-bundle.sh come along, because Vision's foreground
# model can't run in the simulator.
# Usage: scripts/push-sample-scans.sh <simulator udid> <bundle dir>...
set -euo pipefail

DEVICE="$1"
shift
CONTAINER="$(xcrun simctl get_app_container "${DEVICE}" app.gotchairl.ios data)"
TARGET="${CONTAINER}/Documents/dev-scans"
mkdir -p "${TARGET}"

for BUNDLE in "$@"; do
  NAME="$(basename "${BUNDLE}")"
  rm -rf "${TARGET:?}/${NAME}"
  mkdir -p "${TARGET}/${NAME}"
  cp -R "${BUNDLE}/images" "${TARGET}/${NAME}/images"
  cp "${BUNDLE}/raw-points.ply" "${TARGET}/${NAME}/"
  if [[ -d "${BUNDLE}/masks" ]]; then cp -R "${BUNDLE}/masks" "${TARGET}/${NAME}/masks"; fi
  node -e '
    const fs = require("fs");
    const [source, target] = process.argv.slice(1);
    const transforms = JSON.parse(fs.readFileSync(source, "utf8"));
    delete transforms.ply_file_path;
    delete transforms.gotcha.orbit;
    fs.writeFileSync(target, JSON.stringify(transforms));
  ' "${BUNDLE}/transforms.json" "${TARGET}/${NAME}/transforms.json"
  echo "Pushed ${NAME} ($(ls "${TARGET}/${NAME}/images" | wc -l | tr -d ' ') photos)"
done
