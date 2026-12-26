#!/usr/bin/env bash
# =============================================================================
# Fiction Studio — one-line installer (Chromebook/Crostini or any Linux)
#
#   curl -fsSL https://ludiusvox.github.io/libretools-fiction-tools/install.sh | bash
#
# Downloads the app from GitHub and runs the Chromebook installer.
# Append --web-only to skip the LibreOffice/apt step.
#
# Env overrides:
#   FICTIONTOOLS_REPO  default ludiusvox/libretools-fiction-tools
#   FICTIONTOOLS_REF   default main
# =============================================================================
set -euo pipefail

REPO="${FICTIONTOOLS_REPO:-ludiusvox/libretools-fiction-tools}"
REF="${FICTIONTOOLS_REF:-main}"

if ! command -v curl >/dev/null 2>&1 && ! command -v wget >/dev/null 2>&1; then
  echo "error: need curl or wget to download from GitHub" >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "Downloading $REPO (@$REF) from GitHub ..."
URL="https://codeload.github.com/$REPO/tar.gz/refs/heads/$REF"
if command -v curl >/dev/null 2>&1; then
  curl -fsSL "$URL" | tar -xz -C "$TMP"
else
  wget -qO- "$URL" | tar -xz -C "$TMP"
fi

SRC="$(find "$TMP" -maxdepth 1 -mindepth 1 -type d 2>/dev/null | head -n 1 || true)"
[ -n "$SRC" ] && [ -f "$SRC/chromebook/install.sh" ] || {
  echo "error: downloaded archive did not contain chromebook/install.sh" >&2
  exit 1
}

bash "$SRC/chromebook/install.sh" "$@"
