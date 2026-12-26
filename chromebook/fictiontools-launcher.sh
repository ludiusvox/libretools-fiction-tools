#!/usr/bin/env bash
# Fiction Studio launcher — starts the server if needed, then opens the browser.
# Installed as ~/.local/bin/fictiontools by chromebook/install.sh.
#
# Env overrides:
#   FICTIONTOOLS_HOME  where server.py + web/ live
#                      (default ~/.local/share/fictiontools)
set -u

APPDIR="${FICTIONTOOLS_HOME:-$HOME/.local/share/fictiontools}"
PORTFILE="$HOME/Documents/FictionTools/data/server_port.txt"

server_port() {
  local p
  p="$(cat "$PORTFILE" 2>/dev/null | tr -dc '0-9')"
  printf '%s' "${p:-8765}"
}

# A listening port proves nothing — verify the server actually answers.
server_alive() {
  python3 -c 'import sys, urllib.request
try:
    urllib.request.urlopen("http://127.0.0.1:%s/api/state" % sys.argv[1], timeout=2)
except Exception:
    sys.exit(1)' "$(server_port)" >/dev/null 2>&1
}

if server_alive; then
  echo "Fiction Studio is already running."
else
  echo "Starting Fiction Studio server..."
  nohup python3 "$APPDIR/server.py" >/dev/null 2>&1 &
  for _ in $(seq 1 15); do
    sleep 1
    server_alive && break
  done
fi

if server_alive; then
  URL="http://127.0.0.1:$(server_port)"
  if command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" >/dev/null 2>&1 || true
  fi
  echo "Fiction Studio: $URL"
else
  echo "The server did not come up. Try running it directly:" >&2
  echo "  python3 $APPDIR/server.py" >&2
  exit 1
fi
