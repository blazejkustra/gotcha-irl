#!/usr/bin/env bash
# Development only: downloads two Objectron recordings (Google, C-UDA 1.0, never shipped in the app)
# and converts them into capture bundles under .verification/datasets/bundles.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DATA="${ROOT}/.verification/datasets"
BASE="https://storage.googleapis.com/objectron/videos"

fetch() {
  local name="$1" sample="$2"
  local dir="${DATA}/objectron/${name}/${sample}"
  mkdir -p "${dir}"
  for file in video.MOV geometry.pbdata; do
    [[ -f "${dir}/${file}" ]] || curl --fail --location --silent --show-error --output "${dir}/${file}" "${BASE}/${name}/${sample}/${file}"
  done
  node "${ROOT}/scripts/datasets/objectron-to-bundle.mjs" "${dir}" "${DATA}/bundles/${name}" 2
}

fetch shoe batch-14/30
fetch cup batch-16/47
