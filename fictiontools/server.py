#!/usr/bin/env python3
"""Fiction Studio server — `fictiontools` branch.

A tiny stdlib-only local web server powering the Fiction Studio writing tool:
drag-and-drop ABDCE chapter cards, character sketches, places, themes.

  Data:  %USERPROFILE%\\Documents\\FictionTools\\data\\*.json
  UI:    http://127.0.0.1:8765 (first free port from 8765 upward)
  AI:    LM Studio OpenAI-compatible API (port configurable in Settings)

The existing LibreOffice pipeline files in the repo root are intentionally
untouched; the only shared artifact is Documents\\lmstudio_output.txt, which
the "append to text file" action writes to, matching the plugin's output file.

Run:  python server.py    (or launch_fictiontools.bat)
"""

import json
import os
import sys
import threading
import urllib.request
import uuid
from datetime import datetime
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path

HOST = "127.0.0.1"
FIRST_PORT = 8765
PORT_RANGE = 20

DATA_DIR = Path(os.path.expanduser("~")) / "Documents" / "FictionTools" / "data"
WEB_DIR = Path(__file__).resolve().parent / "web"
OUTPUT_TXT = Path(os.path.expanduser("~")) / "Documents" / "lmstudio_output.txt"
COLLECTIONS = ("characters", "places", "themes", "chapters", "objects", "reports")

_lock = threading.Lock()
_bound_port = FIRST_PORT

CONTENT_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
}


# ---------------------------------------------------------------- storage --

def _collection_path(name):
    return DATA_DIR / (name + ".json")


def load_collection(name):
    p = _collection_path(name)
    if not p.exists():
        return []
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return []


def save_collection(name, items):
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    p = _collection_path(name)
    tmp = p.with_name(p.name + ".tmp")
    tmp.write_text(json.dumps(items, indent=2, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, p)


def load_settings():
    defaults = {"lmstudio_port": 1234, "model": "", "story_title": "", "premise": "", "theme": "parchment"}
    p = DATA_DIR / "settings.json"
    if p.exists():
        try:
            stored = json.loads(p.read_text(encoding="utf-8"))
            if isinstance(stored, dict):
                defaults.update(stored)
        except Exception:
            pass
    return defaults


def save_settings(new):
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    cur = load_settings()
    cur.update({k: v for k, v in new.items() if k in cur})
    (DATA_DIR / "settings.json").write_text(
        json.dumps(cur, indent=2, ensure_ascii=False), encoding="utf-8")
    return cur


def append_to_output_file(text, label=""):
    """Append to the same text file the LibreOffice plugin writes to."""
    OUTPUT_TXT.parent.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    tag = " — " + label if label else ""
    with open(OUTPUT_TXT, "a", encoding="utf-8") as f:
        f.write("\n\n=== Fiction Studio%s — %s ===\n" % (tag, stamp))
        f.write(text.rstrip() + "\n")
    return str(OUTPUT_TXT)


# ----------------------------------------------------------------- LM Studio --

def lmstudio_models(port):
    url = "http://%s:%d/v1/models" % (HOST, port)
    req = urllib.request.Request(url, headers={"Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=5) as r:
        data = json.loads(r.read().decode("utf-8"))
    return [m.get("id", "") for m in data.get("data", []) if m.get("id")]


def lmstudio_chat(messages, port, model=None, max_tokens=900, temperature=0.7):
    url = "http://%s:%d/v1/chat/completions" % (HOST, port)
    payload = {
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": temperature,
        "stream": False,
    }
    if model:
        payload["model"] = model
    data = _lm_post(url, payload)
    choice = data["choices"][0]
    content = choice["message"].get("content")
    # Reasoning models can burn the whole max_tokens budget on internal
    # reasoning, leaving empty content with finish_reason="length".
    # Retry once with a bigger budget in that case.
    if (not content or not str(content).strip()) and choice.get("finish_reason") == "length":
        payload["max_tokens"] = min(int(max_tokens) * 3 + 500, 32000)
        data = _lm_post(url, payload)
        choice = data["choices"][0]
    return choice["message"].get("content") or ""


def _lm_post(url, payload):
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=600) as r:
        return json.loads(r.read().decode("utf-8"))


# ------------------------------------------------------------------- server --

class Handler(BaseHTTPRequestHandler):
    server_version = "FictionStudio/1.0"

    def log_message(self, fmt, *args):
        sys.stderr.write("%s %s\n" % (self.log_date_time_string(), fmt % args))

    # -- helpers --
    def _send(self, code, body=b"", ctype="application/json; charset=utf-8"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _json(self, obj, code=200):
        self._send(code, json.dumps(obj, ensure_ascii=False).encode("utf-8"))

    def _read_json(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0:
            return {}
        try:
            return json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception:
            return {}

    def _serve_static(self, rel):
        path = (WEB_DIR / rel).resolve()
        if not str(path).startswith(str(WEB_DIR.resolve())) or not path.is_file():
            self._json({"error": "not found"}, 404)
            return
        ctype = CONTENT_TYPES.get(path.suffix, "application/octet-stream")
        self._send(200, path.read_bytes(), ctype)

    # -- routes --
    def do_GET(self):
        route = self.path.split("?", 1)[0]
        if route == "/api/state":
            with _lock:
                self._json({
                    "collections": {c: load_collection(c) for c in COLLECTIONS},
                    "settings": load_settings(),
                    "port": _bound_port,
                })
        elif route == "/api/models":
            port = load_settings().get("lmstudio_port", 1234)
            try:
                self._json({"models": lmstudio_models(port)})
            except Exception as e:
                self._json({"models": [], "error": str(e)})
        elif route in ("/", "/index.html"):
            self._serve_static("index.html")
        else:
            # any other file under web/ (app.js, style.css, vendor/...)
            self._serve_static(route.lstrip("/"))

    def do_POST(self):
        route = self.path.split("?", 1)[0]
        body = self._read_json()

        if route == "/api/upsert":
            coll = body.get("collection")
            item = body.get("item")
            if coll not in COLLECTIONS or not isinstance(item, dict):
                self._json({"error": "bad request"}, 400)
                return
            with _lock:
                items = load_collection(coll)
                if not item.get("id"):
                    item["id"] = uuid.uuid4().hex[:10]
                now = datetime.now().isoformat(timespec="seconds")
                item["updatedAt"] = now
                item.setdefault("createdAt", now)
                for i, existing in enumerate(items):
                    if existing.get("id") == item["id"]:
                        items[i] = item
                        break
                else:
                    items.append(item)
                save_collection(coll, items)
            self._json({"ok": True, "item": item, "count": len(items)})

        elif route == "/api/delete":
            coll = body.get("collection")
            item_id = body.get("id")
            if coll not in COLLECTIONS or not item_id:
                self._json({"error": "bad request"}, 400)
                return
            with _lock:
                items = [it for it in load_collection(coll) if it.get("id") != item_id]
                save_collection(coll, items)
            self._json({"ok": True})

        elif route == "/api/reorder":
            coll = body.get("collection")
            order = body.get("order")
            if coll not in COLLECTIONS or not isinstance(order, list):
                self._json({"error": "bad request"}, 400)
                return
            with _lock:
                items = load_collection(coll)
                by_id = {it.get("id"): it for it in items}
                reordered = [by_id[i] for i in order if i in by_id]
                seen = {it.get("id") for it in reordered}
                reordered += [it for it in items if it.get("id") not in seen]
                save_collection(coll, reordered)
            self._json({"ok": True})

        elif route == "/api/generate":
            prompt = body.get("prompt") or ""
            system = body.get("system") or None
            max_tokens = int(body.get("max_tokens") or 900)
            settings = load_settings()
            messages = []
            if system:
                messages.append({"role": "system", "content": system})
            messages.append({"role": "user", "content": prompt})
            try:
                text = lmstudio_chat(
                    messages,
                    int(settings.get("lmstudio_port") or 1234),
                    model=settings.get("model") or None,
                    max_tokens=max_tokens,
                )
                self._json({"ok": True, "text": text})
            except Exception as e:
                self._json({"ok": False, "error": str(e)}, 502)

        elif route == "/api/settings":
            with _lock:
                cur = save_settings(body)
            self._json({"ok": True, "settings": cur})

        elif route == "/api/appendtextfile":
            text = body.get("text") or ""
            label = body.get("label") or ""
            try:
                path = append_to_output_file(text, label)
                self._json({"ok": True, "path": path})
            except Exception as e:
                self._json({"ok": False, "error": str(e)}, 500)

        else:
            self._json({"error": "not found"}, 404)


def _already_running():
    p = DATA_DIR / "server_port.txt"
    if not p.exists():
        return False
    try:
        port = int(p.read_text(encoding="utf-8").strip())
    except Exception:
        return False
    try:
        req = urllib.request.Request(
            "http://%s:%d/api/state" % (HOST, port),
            headers={"Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=2) as r:
            return r.status == 200
    except Exception:
        return False


def main():
    global _bound_port
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    if _already_running():
        print("Fiction Studio is already running (see server_port.txt). Exiting.")
        return

    httpd = None
    for port in range(FIRST_PORT, FIRST_PORT + PORT_RANGE):
        try:
            httpd = ThreadingHTTPServer((HOST, port), Handler)
            _bound_port = port
            break
        except OSError:
            continue
    if httpd is None:
        print("No free port in %d-%d" % (FIRST_PORT, FIRST_PORT + PORT_RANGE - 1),
              file=sys.stderr)
        sys.exit(1)

    (DATA_DIR / "server_port.txt").write_text(str(_bound_port), encoding="utf-8")
    print("Fiction Studio running at http://%s:%d" % (HOST, _bound_port))
    print("Data: %s" % DATA_DIR)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()