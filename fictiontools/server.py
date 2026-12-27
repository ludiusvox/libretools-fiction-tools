#!/usr/bin/env python3
"""Fiction Studio server — `fictiontools` branch.

A tiny stdlib-only local web server powering the Fiction Studio writing tool:
drag-and-drop ABDCE chapter cards, character sketches, places, themes.

  Data:  %USERPROFILE%\\Documents\\FictionTools\\data\\projects\\<project>\\*.json
  UI:    http://127.0.0.1:8765 (first free port from 8765 upward)
  AI:    any OpenAI-compatible endpoint — LM Studio locally by default, or a
         remote API (e.g. https://inference-api.nousresearch.com/v1 for the
         Hermes models) via the api_base_url/api_key settings

The existing LibreOffice pipeline files in the repo root are intentionally
untouched; the only shared artifact is Documents\\lmstudio_output.txt, which
the "append to text file" action writes to, matching the plugin's output file.

Run:  python server.py    (or launch_fictiontools.bat)
"""

import json
import os
import re
import shutil
import sys
import threading
import urllib.parse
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
COLLECTIONS = ("characters", "places", "themes", "chapters", "objects", "reports", "habits")
# The pre-projects flat layout predates the habit log; keep it separate so a
# stray habits.json can never abort the one-time migration.
LEGACY_COLLECTIONS = ("characters", "places", "themes", "chapters", "objects", "reports")

# Multi-project storage: every project is a directory of collection JSON files
# under data/projects/<pid>/, listed in data/projects.json. The pre-projects
# flat layout (data/*.json) is migrated into the "default" project on first run.
PROJECTS_DIR = DATA_DIR / "projects"
PROJECTS_INDEX = DATA_DIR / "projects.json"
GLOBAL_SETTINGS = DATA_DIR / "settings.json"
DEFAULT_PID = "default"
PROJECT_ID_RE = re.compile(r"[a-z0-9][a-z0-9_-]{0,63}")
PROJECT_SETTINGS_KEYS = ("lmstudio_port", "model", "story_title", "premise",
                         "api_base_url", "api_key")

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

def _valid_pid(pid):
    return isinstance(pid, str) and PROJECT_ID_RE.fullmatch(pid) is not None


def load_index():
    if PROJECTS_INDEX.exists():
        try:
            data = json.loads(PROJECTS_INDEX.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except Exception:
            pass
    return {}


def save_index(index):
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = PROJECTS_INDEX.with_name(PROJECTS_INDEX.name + ".tmp")
    tmp.write_text(json.dumps(index, indent=2, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, PROJECTS_INDEX)


def projects_list():
    """Project index entries for the UI, newest-opened first."""
    out = []
    for pid, meta in load_index().items():
        meta = meta if isinstance(meta, dict) else {}
        out.append({
            "id": pid,
            "name": meta.get("name") or pid,
            "createdAt": meta.get("createdAt", ""),
            "lastOpened": meta.get("lastOpened", ""),
        })
    out.sort(key=lambda p: p["lastOpened"], reverse=True)
    return out


def touch_project(pid):
    index = load_index()
    meta = index.get(pid)
    if not isinstance(meta, dict):
        return
    meta["lastOpened"] = datetime.now().isoformat(timespec="seconds")
    save_index(index)


def _project_dir(pid):
    if not _valid_pid(pid):
        raise ValueError("invalid project id")
    return PROJECTS_DIR / pid


def load_collection(pid, name):
    p = _project_dir(pid) / (name + ".json")
    if not p.exists():
        return []
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return []


def save_collection(pid, name, items):
    pdir = _project_dir(pid)
    pdir.mkdir(parents=True, exist_ok=True)
    p = pdir / (name + ".json")
    tmp = p.with_name(p.name + ".tmp")
    tmp.write_text(json.dumps(items, indent=2, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, p)


def load_project_settings(pid):
    defaults = {"lmstudio_port": 1234, "model": "", "story_title": "", "premise": "",
                "api_base_url": "", "api_key": ""}
    p = _project_dir(pid) / "settings.json"
    if p.exists():
        try:
            stored = json.loads(p.read_text(encoding="utf-8"))
            if isinstance(stored, dict):
                defaults.update({k: stored[k] for k in PROJECT_SETTINGS_KEYS if k in stored})
        except Exception:
            pass
    return defaults


def save_project_settings(pid, new):
    pdir = _project_dir(pid)
    pdir.mkdir(parents=True, exist_ok=True)
    cur = load_project_settings(pid)
    cur.update({k: new[k] for k in PROJECT_SETTINGS_KEYS if k in new})
    (pdir / "settings.json").write_text(
        json.dumps(cur, indent=2, ensure_ascii=False), encoding="utf-8")
    return cur


def load_global_settings():
    """Appearance settings shared by all projects (currently: theme only)."""
    cur = {"theme": "parchment"}
    if GLOBAL_SETTINGS.exists():
        try:
            stored = json.loads(GLOBAL_SETTINGS.read_text(encoding="utf-8"))
            if isinstance(stored, dict) and stored.get("theme"):
                cur["theme"] = stored["theme"]
        except Exception:
            pass
    return cur


def save_global_settings(new):
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    cur = load_global_settings()
    if new.get("theme"):
        cur["theme"] = new["theme"]
    GLOBAL_SETTINGS.write_text(
        json.dumps(cur, indent=2, ensure_ascii=False), encoding="utf-8")
    return cur


def merged_settings(pid):
    """One settings object for the client: theme is global, the rest per project."""
    p = load_project_settings(pid)
    return {
        "theme": load_global_settings().get("theme", "parchment"),
        "lmstudio_port": p["lmstudio_port"],
        "model": p["model"],
        "story_title": p["story_title"],
        "premise": p["premise"],
        "api_base_url": p["api_base_url"],
        "api_key": p["api_key"],
    }


def _migrate_legacy():
    """One-time move of the old flat data files into projects/default.

    Originals are kept under data/legacy_backup/ so an older checkout can
    still find them. Aborts cleanly (flat files untouched) if anything
    fails to parse.
    """
    if PROJECTS_INDEX.exists():
        return
    legacy = [DATA_DIR / (c + ".json") for c in LEGACY_COLLECTIONS]
    legacy_settings = DATA_DIR / "settings.json"
    if not any(p.exists() for p in legacy) and not legacy_settings.exists():
        return
    if (PROJECTS_DIR / DEFAULT_PID).exists():
        return

    # Validate everything before moving anything.
    parsed = {}
    for src in legacy:
        if not src.exists():
            continue
        try:
            items = json.loads(src.read_text(encoding="utf-8"))
        except Exception as e:
            print("Migration aborted: %s is not valid JSON (%s)" % (src.name, e),
                  file=sys.stderr)
            return
        if not isinstance(items, list):
            print("Migration aborted: %s is not a JSON list" % src.name, file=sys.stderr)
            return
        parsed[src.name] = items
    stored = {}
    if legacy_settings.exists():
        try:
            loaded = json.loads(legacy_settings.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                stored = loaded
        except Exception:
            stored = {}

    try:
        backup = DATA_DIR / "legacy_backup"
        backup.mkdir(parents=True, exist_ok=True)
        pdir = PROJECTS_DIR / DEFAULT_PID
        pdir.mkdir(parents=True, exist_ok=True)
        for fname, items in parsed.items():
            save_collection(DEFAULT_PID, fname[:-len(".json")], items)
            os.replace(DATA_DIR / fname, backup / fname)
        # settings.json splits: theme is global, story fields belong to the project
        save_global_settings({"theme": stored.get("theme") or "parchment"})
        save_project_settings(DEFAULT_PID, {
            "lmstudio_port": stored.get("lmstudio_port", 1234),
            "model": stored.get("model", ""),
            "story_title": stored.get("story_title", ""),
            "premise": stored.get("premise", ""),
        })
        if legacy_settings.exists():
            os.replace(legacy_settings, backup / "settings.json")
        index = load_index()
        now = datetime.now().isoformat(timespec="seconds")
        index[DEFAULT_PID] = {
            "name": (stored.get("story_title") or "").strip() or "Main project",
            "createdAt": now,
            "lastOpened": now,
        }
        save_index(index)
        print("Migrated legacy data into project '%s'" % index[DEFAULT_PID]["name"])
    except Exception as e:
        print("Migration failed (%s); flat files left in place." % e, file=sys.stderr)


def _ensure_default_project():
    """Fresh install (no data at all): make sure a default project exists."""
    index = load_index()
    if not index:
        now = datetime.now().isoformat(timespec="seconds")
        index[DEFAULT_PID] = {"name": "Main project", "createdAt": now, "lastOpened": now}
        save_index(index)


def append_to_output_file(text, label=""):
    """Append to the same text file the LibreOffice plugin writes to."""
    OUTPUT_TXT.parent.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    tag = " — " + label if label else ""
    with open(OUTPUT_TXT, "a", encoding="utf-8") as f:
        f.write("\n\n=== Fiction Studio%s — %s ===\n" % (tag, stamp))
        f.write(text.rstrip() + "\n")
    return str(OUTPUT_TXT)


# ------------------------------------------------------------ database backup --
#
# A full export of every project (all collections + settings) and the global
# settings, as one JSON file. The API key is deliberately excluded: backups
# are meant to be copied to cloud storage, and a key there would leak.

BACKUP_VERSION = 1


def build_backup():
    """Snapshot the entire database (all projects) for download."""
    index = load_index()
    projects = []
    for pid, meta in index.items():
        meta = meta if isinstance(meta, dict) else {}
        settings = load_project_settings(pid)
        settings.pop("api_key", None)
        projects.append({
            "id": pid,
            "name": meta.get("name") or pid,
            "createdAt": meta.get("createdAt", ""),
            "lastOpened": meta.get("lastOpened", ""),
            "settings": settings,
            "collections": {c: load_collection(pid, c) for c in COLLECTIONS},
        })
    projects.sort(key=lambda p: p["id"])
    return {
        "app": "fiction-tools",
        "backupVersion": BACKUP_VERSION,
        "exportedAt": datetime.now().isoformat(timespec="seconds"),
        "globalSettings": load_global_settings(),
        "projects": projects,
    }


def restore_backup(backup):
    """Replace the whole database with `backup`. Returns a summary.

    Every project directory, the project index and the global settings are
    rebuilt from the backup. Anything not in the backup is removed. The AI
    API key is never written (it stays in the existing settings file), so a
    backup copied to cloud storage cannot leak a credential into the app.
    """
    if not isinstance(backup, dict):
        raise ValueError("that file is not a database backup")
    if backup.get("app") != "fiction-tools":
        raise ValueError("that file is not a Fiction Studio database backup")
    if backup.get("backupVersion") != BACKUP_VERSION:
        raise ValueError("unsupported backup version: %r" % (backup.get("backupVersion"),))
    projects = backup.get("projects")
    if not isinstance(projects, list) or not projects:
        raise ValueError("the backup contains no projects")

    # Validate the entire backup before writing anything, so a malformed file
    # can't leave the database half-restored.
    cleaned = []
    seen = set()
    for p in projects:
        if not isinstance(p, dict):
            raise ValueError("the backup contains a malformed project")
        pid = p.get("id")
        if not _valid_pid(pid) or pid in seen:
            raise ValueError("the backup has an invalid or duplicate project id: %r" % (pid,))
        seen.add(pid)
        colls = p.get("collections")
        if not isinstance(colls, dict):
            raise ValueError("project %r has no collections" % pid)
        clean_colls = {}
        for c in COLLECTIONS:
            items = colls.get(c, [])
            if not isinstance(items, list):
                raise ValueError("project %r has a bad '%s' collection" % (pid, c))
            clean_colls[c] = [it for it in items if isinstance(it, dict)]
        settings = p.get("settings")
        if settings is None:
            settings = {}
        if not isinstance(settings, dict):
            raise ValueError("project %r has bad settings" % pid)
        # api_key is never restored: it stays in the existing settings file.
        clean_settings = {k: settings[k] for k in PROJECT_SETTINGS_KEYS
                          if k in settings and k != "api_key"}
        cleaned.append({
            "id": pid,
            "name": str(p.get("name") or pid)[:80],
            "createdAt": p.get("createdAt") or "",
            "lastOpened": p.get("lastOpened") or "",
            "settings": clean_settings,
            "collections": clean_colls,
        })

    global_settings = backup.get("globalSettings")
    if global_settings is None:
        global_settings = {}
    if not isinstance(global_settings, dict):
        raise ValueError("the backup has invalid global settings")

    # All validation passed: replace the database.
    index = {}
    for p in cleaned:
        pdir = _project_dir(p["id"])
        pdir.mkdir(parents=True, exist_ok=True)
        for c in COLLECTIONS:
            save_collection(p["id"], c, p["collections"][c])
        save_project_settings(p["id"], p["settings"])
        index[p["id"]] = {
            "name": p["name"],
            "createdAt": p["createdAt"] or datetime.now().isoformat(timespec="seconds"),
            "lastOpened": p["lastOpened"] or "",
        }
    save_index(index)
    save_global_settings({"theme": global_settings.get("theme") or "parchment"})
    # Drop project dirs that weren't in the backup.
    if PROJECTS_DIR.exists():
        for child in PROJECTS_DIR.iterdir():
            if child.is_dir() and child.name not in seen:
                shutil.rmtree(child, ignore_errors=True)
    return {
        "projects": len(cleaned),
        "items": sum(len(p["collections"][c]) for p in cleaned for c in COLLECTIONS),
    }


# ------------------------------------------- AI endpoint (LM Studio or any
# OpenAI-compatible API, e.g. the Nous/Hermes inference API) -----------------

def ai_endpoint(settings):
    """Resolve the OpenAI-compatible endpoint for these settings.

    api_base_url set   -> remote API (e.g. https://inference-api.nousresearch.com
                          for the Hermes models); "/v1" is appended automatically
                          when the user leaves it off. An api_key becomes a
                          Bearer token.
    api_base_url empty -> local LM Studio at http://HOST:lmstudio_port (legacy).

    Returns (base_url, headers).
    """
    base = (settings.get("api_base_url") or "").strip().rstrip("/")
    if not base:
        base = "http://%s:%s" % (HOST, settings.get("lmstudio_port") or 1234)
    if not base.endswith("/v1"):
        base += "/v1"
    headers = {"Accept": "application/json"}
    key = (settings.get("api_key") or "").strip()
    if key:
        headers["Authorization"] = "Bearer " + key
    return base, headers


def lmstudio_models(settings):
    base, headers = ai_endpoint(settings)
    req = urllib.request.Request(base + "/models", headers=headers)
    with urllib.request.urlopen(req, timeout=15) as r:
        data = json.loads(r.read().decode("utf-8"))
    return [m.get("id", "") for m in data.get("data", []) if m.get("id")]


def lmstudio_chat(messages, settings, model=None, max_tokens=900, temperature=0.7):
    base, headers = ai_endpoint(settings)
    url = base + "/chat/completions"
    payload = {
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": temperature,
        "stream": False,
    }
    if model:
        payload["model"] = model
    data = _lm_post(url, payload, headers)
    choice = data["choices"][0]
    content = choice["message"].get("content")
    # Reasoning models can burn the whole max_tokens budget on internal
    # reasoning, leaving empty content with finish_reason="length".
    # Retry once with a bigger budget in that case.
    if (not content or not str(content).strip()) and choice.get("finish_reason") == "length":
        payload["max_tokens"] = min(int(max_tokens) * 3 + 500, 32000)
        data = _lm_post(url, payload, headers)
        choice = data["choices"][0]
    return choice["message"].get("content") or ""


def _lm_post(url, payload, headers=None):
    h = {"Content-Type": "application/json"}
    if headers:
        h.update(headers)
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers=h,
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

    @staticmethod
    def _pid_from_query(query):
        """Project id from ?project=, or None when one was given but invalid."""
        pid = (query.get("project") or [DEFAULT_PID])[0]
        if not _valid_pid(pid):
            return None
        return pid

    @staticmethod
    def _pid_from_body(body):
        pid = body.get("project") or DEFAULT_PID
        return pid if _valid_pid(pid) else None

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
        query = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        if route == "/api/state":
            pid = self._pid_from_query(query)
            if pid is None:
                self._json({"error": "invalid project id"}, 400)
                return
            with _lock:
                touch_project(pid)
                self._json({
                    "collections": {c: load_collection(pid, c) for c in COLLECTIONS},
                    "settings": merged_settings(pid),
                    "projects": projects_list(),
                    "project": pid,
                    "port": _bound_port,
                })
        elif route == "/api/backup/export":
            with _lock:
                self._json(build_backup())
        elif route == "/api/projects":
            self._json({"projects": projects_list()})
        elif route == "/api/models":
            pid = self._pid_from_query(query) or DEFAULT_PID
            try:
                self._json({"models": lmstudio_models(load_project_settings(pid))})
            except Exception as e:
                self._json({"models": [], "error": str(e)})
        elif route == "/v1/models":
            # OpenAI-compatible shim so clients that only know
            # "http://localhost:<port>/v1/..." (e.g. the LibreOffice Writer
            # plugin) can use the project's configured AI provider — including
            # a remote API like Nous/Hermes — by pointing at this port.
            pid = self._pid_from_query(query) or DEFAULT_PID
            try:
                models = lmstudio_models(load_project_settings(pid))
                self._json({"object": "list",
                           "data": [{"id": m, "object": "model"} for m in models]})
            except Exception as e:
                self._json({"error": {"message": str(e), "type": "upstream_error"}}, 502)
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
            pid = self._pid_from_body(body)
            if coll not in COLLECTIONS or not isinstance(item, dict) or pid is None:
                self._json({"error": "bad request"}, 400)
                return
            with _lock:
                items = load_collection(pid, coll)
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
                save_collection(pid, coll, items)
            self._json({"ok": True, "item": item, "count": len(items)})

        elif route == "/api/delete":
            coll = body.get("collection")
            item_id = body.get("id")
            pid = self._pid_from_body(body)
            if coll not in COLLECTIONS or not item_id or pid is None:
                self._json({"error": "bad request"}, 400)
                return
            with _lock:
                items = [it for it in load_collection(pid, coll) if it.get("id") != item_id]
                save_collection(pid, coll, items)
            self._json({"ok": True})

        elif route == "/api/reorder":
            coll = body.get("collection")
            order = body.get("order")
            pid = self._pid_from_body(body)
            if coll not in COLLECTIONS or not isinstance(order, list) or pid is None:
                self._json({"error": "bad request"}, 400)
                return
            with _lock:
                items = load_collection(pid, coll)
                by_id = {it.get("id"): it for it in items}
                reordered = [by_id[i] for i in order if i in by_id]
                seen = {it.get("id") for it in reordered}
                reordered += [it for it in items if it.get("id") not in seen]
                save_collection(pid, coll, reordered)
            self._json({"ok": True})

        elif route == "/api/generate":
            prompt = body.get("prompt") or ""
            system = body.get("system") or None
            max_tokens = int(body.get("max_tokens") or 900)
            pid = self._pid_from_body(body)
            if pid is None:
                self._json({"error": "bad request"}, 400)
                return
            settings = merged_settings(pid)
            messages = []
            if system:
                messages.append({"role": "system", "content": system})
            messages.append({"role": "user", "content": prompt})
            try:
                text = lmstudio_chat(
                    messages,
                    settings,
                    model=settings.get("model") or None,
                    max_tokens=max_tokens,
                )
                self._json({"ok": True, "text": text})
            except Exception as e:
                self._json({"ok": False, "error": str(e)}, 502)

        elif route == "/api/settings":
            pid = self._pid_from_body(body)
            if pid is None:
                self._json({"error": "bad request"}, 400)
                return
            with _lock:
                if body.get("theme"):
                    save_global_settings(body)
                save_project_settings(pid, body)
            self._json({"ok": True, "settings": merged_settings(pid)})

        elif route == "/api/projects":
            action = body.get("action")
            with _lock:
                if action == "create":
                    name = str(body.get("name") or "").strip()[:80] or "Untitled project"
                    index = load_index()
                    pid = "p" + uuid.uuid4().hex[:8]
                    while pid in index:
                        pid = "p" + uuid.uuid4().hex[:8]
                    now = datetime.now().isoformat(timespec="seconds")
                    index[pid] = {"name": name, "createdAt": now, "lastOpened": now}
                    save_index(index)
                    self._json({"ok": True, "project": {"id": pid, "name": name}})
                elif action == "rename":
                    pid = body.get("id")
                    name = str(body.get("name") or "").strip()[:80]
                    index = load_index()
                    if not _valid_pid(pid) or pid not in index or not name:
                        self._json({"error": "bad request"}, 400)
                        return
                    index[pid]["name"] = name
                    save_index(index)
                    self._json({"ok": True})
                elif action == "delete":
                    pid = body.get("id")
                    index = load_index()
                    if not _valid_pid(pid) or pid not in index:
                        self._json({"error": "bad request"}, 400)
                        return
                    if len(index) <= 1:
                        self._json({"error": "cannot delete the only project"}, 400)
                        return
                    del index[pid]
                    save_index(index)
                    shutil.rmtree(PROJECTS_DIR / pid, ignore_errors=True)
                    self._json({"ok": True})
                else:
                    self._json({"error": "bad request"}, 400)

        elif route == "/api/backup/restore":
            backup = body.get("backup") if isinstance(body, dict) else None
            try:
                summary = restore_backup(backup)
                self._json({"ok": True, **summary})
            except Exception as e:
                self._json({"ok": False, "error": str(e)}, 400)

        elif route == "/api/appendtextfile":
            text = body.get("text") or ""
            label = body.get("label") or ""
            try:
                path = append_to_output_file(text, label)
                self._json({"ok": True, "path": path})
            except Exception as e:
                self._json({"ok": False, "error": str(e)}, 500)

        elif route == "/v1/chat/completions":
            # OpenAI-compatible shim (see /v1/models above): lets any client
            # that speaks the OpenAI format and only knows a localhost port —
            # e.g. scriptlocatepython.py's get_lmstudio_output() — use the
            # project's configured AI provider, remote (Hermes API) or local.
            pid = self._pid_from_body(body) or DEFAULT_PID
            settings = load_project_settings(pid)
            # A client that sends no model (e.g. the Writer plugin) falls back
            # to the project's configured model — remote APIs require one.
            effective_model = body.get("model") or settings.get("model") or None
            messages = body.get("messages")
            if not isinstance(messages, list) or not messages:
                self._json({"error": {"message": "messages are required",
                                      "type": "invalid_request_error"}}, 400)
                return
            try:
                text = lmstudio_chat(
                    messages,
                    settings,
                    model=effective_model,
                    max_tokens=int(body.get("max_tokens") or 900),
                    temperature=float(body.get("temperature", 0.7)),
                )
                self._json({
                    "id": "fs-" + uuid.uuid4().hex[:10],
                    "object": "chat.completion",
                    "created": int(datetime.now().timestamp()),
                    "model": effective_model or "",
                    "choices": [{"index": 0,
                                 "message": {"role": "assistant", "content": text},
                                 "finish_reason": "stop"}],
                    "usage": {"prompt_tokens": 0, "completion_tokens": 0,
                              "total_tokens": 0},
                })
            except Exception as e:
                self._json({"error": {"message": str(e),
                                      "type": "upstream_error"}}, 502)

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

    # When launched console-less (e.g. the LibreOffice macro starts the bat
    # with CREATE_NO_WINDOW), pythonw leaves sys.stdout/sys.stderr as None and
    # every request handler would crash in log_message -> empty HTTP replies
    # (ERR_EMPTY_RESPONSE) while the port stays open. Give the streams a real
    # target so the server works no matter how it was started.
    if sys.stdout is None:
        sys.stdout = open(os.devnull, "w")
    if sys.stderr is None:
        sys.stderr = open(os.devnull, "w")

    if _already_running():
        print("Fiction Studio is already running (see server_port.txt). Exiting.")
        return

    # Migrate the old flat layout into projects/ only once we know this
    # process will be THE server (never while an older one is live).
    _migrate_legacy()
    _ensure_default_project()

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