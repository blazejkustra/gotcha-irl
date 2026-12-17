#!/usr/bin/env bash
set -euo pipefail

VERSION="v0.3.0"
ARCHIVE="brush-app-aarch64-apple-darwin.tar.xz"
SHA256="65b2631398c839be3c1d4d7160fe2326389dec87830aac0710985e6690a1048c"
URL="https://github.com/ArthurBrussee/brush/releases/download/${VERSION}/${ARCHIVE}"

TOOLS="$(cd "$(dirname "$0")" && pwd)/.tools"
BINARY="${TOOLS}/brush-app-aarch64-apple-darwin/brush_app"

if [[ "$(uname -s)-$(uname -m)" != "Darwin-arm64" ]]; then
  echo "The reconstruction server needs a Mac with Apple silicon." >&2
  exit 1
fi

if [[ -x "${BINARY}" ]]; then
  echo "Brush ${VERSION} is installed."
  exit 0
fi

mkdir -p "${TOOLS}"
echo "Downloading Brush ${VERSION}..."
curl --fail --location --silent --show-error --output "${TOOLS}/${ARCHIVE}" "${URL}"
echo "${SHA256}  ${TOOLS}/${ARCHIVE}" | shasum -a 256 --check --status || {
  echo "Checksum mismatch for ${ARCHIVE}." >&2
  rm -f "${TOOLS}/${ARCHIVE}"
  exit 1
}
tar -xf "${TOOLS}/${ARCHIVE}" -C "${TOOLS}"
xattr -dr com.apple.quarantine "${TOOLS}/brush-app-aarch64-apple-darwin" 2>/dev/null || true
echo "Brush ${VERSION} installed."
