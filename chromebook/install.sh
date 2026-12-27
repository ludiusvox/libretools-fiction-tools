#!/usr/bin/env bash
# =============================================================================
# Fiction Studio — Chromebook (Crostini) / Linux installer
#
#   bash chromebook/install.sh               full install (incl. LibreOffice)
#   bash chromebook/install.sh --web-only   web app only, no apt packages
#
# Idempotent: safe to re-run after updates. It only refreshes the installed
# files — your story data in ~/Documents/FictionTools is never touched. The
# full install also updates the optional LibreOffice dialog/script in the
# LibreOffice user profile.
# =============================================================================
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$HERE")"
APPDIR="$HOME/.local/share/fictiontools"
BIN="$HOME/.local/bin"
APPS="$HOME/.local/share/applications"
WEB_ONLY=0

usage() { sed -n '2,10p' "${BASH_SOURCE[0]}" | sed 's/^#\s\{0,1\}//'; }
for arg in "$@"; do
  case "$arg" in
    --web-only) WEB_ONLY=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "unknown option: $arg (try --help)" >&2; exit 2 ;;
  esac
done

say()  { printf '\n\033[1;32m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[!]  %s\033[0m\n' "$*"; }
die()  { printf '\033[1;31m[x]  %s\033[0m\n' "$*" >&2; exit 1; }

[ -f "$ROOT/fictiontools/server.py" ] || die \
  "fictiontools/server.py not found next to this script — run it from a repo checkout or the GitHub download"

# ------------------------------------------------------------------ 1. packages
if [ "$WEB_ONLY" -eq 0 ] && command -v apt-get >/dev/null 2>&1; then
  say "Installing LibreOffice Writer + Python UNO bridge via apt (sudo may ask for your password)..."
  sudo apt-get update
  sudo apt-get install -y python3 libreoffice-writer python3-uno
elif ! command -v python3 >/dev/null 2>&1; then
  die "python3 is required but was not found. On Debian/Ubuntu/Crostini: sudo apt install python3"
fi

# ----------------------------------------------------------------- 2. app files
say "Installing Fiction Studio app files to $APPDIR ..."
mkdir -p "$APPDIR"
cp "$ROOT/fictiontools/server.py" "$APPDIR/server.py"
rm -rf "$APPDIR/web"
cp -R "$ROOT/fictiontools/web" "$APPDIR/web"
[ -f "$ROOT/MyDialog.xdl" ] && cp "$ROOT/MyDialog.xdl" "$APPDIR/MyDialog.xdl"
[ -f "$ROOT/scriptlocatepython.py" ] && cp "$ROOT/scriptlocatepython.py" "$APPDIR/scriptlocatepython.py"

# ------------------------------------------------------------------- 3. launcher
say "Creating launcher $BIN/fictiontools ..."
mkdir -p "$BIN"
cp "$HERE/fictiontools-launcher.sh" "$BIN/fictiontools"
chmod +x "$BIN/fictiontools"
case ":$PATH:" in
  *":$BIN:"*) ;;
  *)
    warn "$BIN is not on your PATH — adding it to ~/.profile (takes effect at next login)"
    if ! grep -qs '.local/bin' "$HOME/.profile" 2>/dev/null; then
      printf '\nexport PATH="$HOME/.local/bin:$PATH"\n' >> "$HOME/.profile"
    fi
    ;;
esac

# ------------------------------------------------------------- 4. app shortcut
mkdir -p "$APPS"
cat > "$APPS/fictiontools.desktop" <<EOF
[Desktop Entry]
Type=Application
Version=1.0
Name=Fiction Studio
Comment=Fiction writing studio with AI drafts (ABDCE storyboard)
Exec=$BIN/fictiontools
Icon=accessories-text-editor
Categories=Office;TextEditor;
Terminal=false
EOF

# --------------------------------------------- 5. LibreOffice Writer plugin (opt)
if [ "$WEB_ONLY" -eq 0 ]; then
  LO_PROFILE="$HOME/.config/libreoffice/4/user"
  if [ ! -d "$LO_PROFILE" ] && [ -d "$HOME/.libreoffice/4/user" ]; then
    LO_PROFILE="$HOME/.libreoffice/4/user"
  fi
  if [ -d "$LO_PROFILE" ] || command -v soffice >/dev/null 2>&1; then
    DIALOG_SRC="$ROOT/MyDialog.xdl"
    [ -f "$DIALOG_SRC" ] || DIALOG_SRC="$APPDIR/MyDialog.xdl"
    SCRIPT_SRC="$ROOT/scriptlocatepython.py"
    [ -f "$SCRIPT_SRC" ] || SCRIPT_SRC="$APPDIR/scriptlocatepython.py"

    if [ -f "$ROOT/install_libreoffice_dialog.py" ] && [ -f "$DIALOG_SRC" ] && [ -f "$SCRIPT_SRC" ]; then
      if python3 "$ROOT/install_libreoffice_dialog.py" \
           --profile "$LO_PROFILE" \
           --dialog "$DIALOG_SRC" \
           --script "$SCRIPT_SRC"; then
        say "LibreOffice Writer plugin (script + dialog) installed/registered."
      else
        warn "Could not update the LibreOffice dialog automatically."
      fi
    else
      warn "Could not find the dialog/script sources; skipping the Writer plugin."
      warn "Install it later and re-run this script."
    fi
  else
    warn "LibreOffice not detected — skipping the Writer plugin."
    warn "Install it later (sudo apt install libreoffice-writer) and re-run this script."
  fi
fi

# ---------------------------------------------------------------- 6. next steps
cat <<STEPS

=============================================================
 Fiction Studio installed!
=============================================================

 1. Start it:      fictiontools        (or open it from the
                   Chromebook app launcher)

 2. Connect the AI: in the app, open Settings and set
      API base URL:  https://inference-api.nousresearch.com/v1
      API key:       your Nous Portal key (portal.nousresearch.com)
      Model:         e.g. Hermes-4.3-36B
    Leave the base URL empty to use a local LM Studio instead.

STEPS

if [ "$WEB_ONLY" -eq 0 ]; then
cat <<STEPS2
 3. Writer plugin (optional):
      a. The installer has copied scriptlocatepython.py and MyDialog.xdl into
         your LibreOffice user profile and registered MyDialog in Standard.
         If LibreOffice was running, close and reopen it (or restart LO).
      b. Run the scriptlocatepython macro. In its Port field
         enter the Fiction Studio port (see
         ~/Documents/FictionTools/data/server_port.txt,
         usually 8765) to route Writer generations through
         the AI provider configured in step 2 — including
         the remote Hermes API.
      c. If the dialog still doesn't appear, import it manually:
         Tools > Macros > Organize Dialogs > Libraries > Edit > File >
         Import Dialog, choose  $APPDIR/MyDialog.xdl, then run
         scriptlocatepython.

=============================================================
STEPS2
fi
