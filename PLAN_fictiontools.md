# FictionTools Branch — Plan

Branch: `fictiontools` (from `main`). Existing LibreOffice pipeline stays untouched and working.

## 1. What already works (preserved as-is)

- `scriptlocatepython.py` — the live plugin: XDL dialog → LM Studio (`http://localhost:<port>/v1/chat/completions`) → appends to `Documents\lmstudio_output.txt` AND inserts into the open Writer document.
- `MyDialog.xdl` — dialog layout (port, prompt, length, perspective, voice).
- `windows_setup.bat` — installs the script into `C:\Program Files\LibreOffice\share\Scripts\python`.

None of these files are modified on this branch. The new tools are additive.

## 2. New component: "Fiction Studio" — a local web window

Why a local web app instead of another LibreOffice dialog: drag-and-drop chapter cards, tabbed layout, and rich forms are reliable in a browser window; a LibreOffice Basic/XDL dialog cannot do real drag-and-drop. The window opens chromeless (Edge/Chrome `--app` mode) so it feels like a standalone desktop app.

- `fictiontools/server.py` — Python stdlib-only server (no pip installs), `http://127.0.0.1:8765`.
- `fictiontools/web/` — single-page UI (vanilla HTML/CSS/JS, no build step).
- `fictiontools/launch_fictiontools.bat` — starts the server and opens the app window.
- Data persisted as JSON in `Documents\FictionTools\data\` (characters.json, places.json, themes.json, chapters.json) — file-based, backup-friendly, git-ignorable.

## 3. Window layout

- **Left rail (selection tab):** the character list — create/select/rename/delete, search. Clicking a character loads their full sketch. (This is the "places to make character names" panel.)
- **Top tabs:** ① ABCDE Storyboard ② Characters ③ Places ④ Themes.

## 4. Tab 1 — ABCDE Storyboard

- Board of chapter cards with HTML5 drag-and-drop reordering.
- Each card: chapter number, title, status (planned/drafted/revised), accent color.
- Click a card → editor with the five ABDCE fields, in story order (Alice Adams formula, per your correction that the conflict slot is the climax):
  - **A** — Action (inciting incident / hook)
  - **B** — Background (backstory & context)
  - **D** — Development (rising action)
  - **C** — Climax (the conflict)
  - **E** — Ending (resolution)
  - Field labels are editable in settings in case you use different words.
- Per-field "Draft with AI" button (LM Studio), plus chapter-level notes and tags linking characters/places/themes to that chapter.

## 5. Tab 2 — Character Sketches

Fields: Name, Role/Archetype, Background, Strengths, Weaknesses, Flaws, Personality Quirks (your list) + suggested extras: Motivation/Goal, Appearance, Voice & speech patterns, Relationships, Character arc, First appearance chapter.
AI: "Draft sketch" fills the whole form from name + premise; each field can be regenerated individually.

## 6. Tab 3 — Places

Fields: Name, Type, Description + suggested extras: Sensory details, Mood/atmosphere, Historical significance, Role in the story, Associated characters, Associated themes, First appearance. AI description generator per field.

## 7. Tab 4 — Themes

Suggested categories you can put in:
- **Central themes** — what the story is really about
- **Motifs & symbols** — recurring images/objects
- **Value tensions** — opposing forces (e.g., faith vs. doubt, loyalty vs. honesty)
- **Thematic questions** — questions the story asks the reader
- **Thematic arc** — how the theme shifts from beginning to end

Each theme entry cross-links to the characters, places, and chapters where it appears.

## 8. AI integration

Same pattern as the existing plugin: LM Studio OpenAI-compatible API, port configurable in the UI (default 1234, already verified running). Prompt templates per tool (character sketch, chapter beat, place description, theme sweep).

## 9. Keeping the "impute text" functionality

- The existing macro path is unchanged.
- Fiction Studio adds "Send to text file" (appends to the same `lmstudio_output.txt`) and, once LibreOffice is installed, "Insert into Writer" via the UNO socket bridge — reusing the approach already in `libretools_plugin.py`.

## Milestones

1. **M1 — DONE** — branch `fictiontools`, skeleton: stdlib server (`fictiontools/server.py`, 127.0.0.1:8765+), app shell, character rail, tabs, JSON storage in `Documents\FictionTools\data\`.
2. **M2 — DONE** — Characters: rail list + search, sketch form (name, role, background, strengths, weaknesses, flaws, quirks + motivation, appearance, voice, relationships, arc, first appearance, notes), autosave, per-field ✨ AI draft + whole-sketch JSON draft with repair.
3. **M3 — DONE** — ABCDE storyboard: chapter cards, HTML5 drag-and-drop reorder (+ Alt+arrow keyboard reorder), click-to-open editor with A/B/D/C/E fields in story order (C = Climax = the conflict), status, card color, per-field AI draft.
4. **M4 — DONE** — Places (name, type, description, sensory details, mood, history, story role, first appearance + character/theme link chips) and Themes (name, category, elements, tension, question, arc + character/place link chips).
5. **M5 — PARTIAL** — LM Studio integration done (port/model/story-title/premise in Settings; model list auto-discovered). Story-bible export done (Markdown download + append to `Documents\lmstudio_output.txt`, the same file the LibreOffice plugin writes). Remaining: end-to-end test with LibreOffice installed.

## How to run

Double-click `fictiontools\launch_fictiontools.bat` — starts the server hidden and opens an Edge app window at `http://127.0.0.1:8765`. Data lives in `Documents\FictionTools\data\*.json`.

## Open items

- Confirm the ABDCE field names (default above).
- LibreOffice 26.8.4.1 installed via winget (2026-12-25). Next: run `windows_setup.bat`, place MyDialog.xdl in the profile's Basic Standard library, and do the end-to-end Writer imputation test.
- Push to DagsHub pending user credentials.

## Additions after first review (2026-12-25)

- **Color theme presets** in Settings: Parchment, Slate, Ocean, Forest, Midnight, Espresso (CSS variables per `[data-theme]`, persisted server-side).
- **Media attachments via Dexie (IndexedDB)**: every entity form (characters, places, themes, chapters, objects) has a drop-zone/browse field storing image/audio/video blobs client-side, with previews, remove, and 📎 count badges in the character rail. `navigator.storage.persist()` requested; DB name `fiction-studio`, store `media`.
- **Objects tab**: fifth collection (name, type, description, visual appearance, significance, first appearance, notes + character links + attachments), included in the story-bible export.
- **📊 Story Report** (top bar): sends the entire story bible (all components in one Markdown context — large-context-window style) to the LM Studio model and produces a developmental-editor report (Synopsis, Plot & Structure ABDCE, Characters, Places, Themes, Objects, Consistency, Strengths, Weaknesses, Next Steps). Depth selector (Concise/Standard/In-depth = 4k/8k/16k token budgets). Reports can be saved to a `reports` library (server JSON), reloaded, deleted, downloaded as .md, copied, or appended to `lmstudio_output.txt`.
- **Reasoning-model fix**: qwen4-35b-a3b burns max_tokens on `reasoning_content`, returning empty `content` with finish_reason=length. server.py now retries once with a 3x budget when that happens; report budgets raised accordingly.
- Note: media blobs live in browser storage for the origin `http://127.0.0.1:<port>` — the server pins port 8765 first, keeping the origin stable. Clearing browser site data would remove them; a disk backup/restore for media is a possible follow-up.

## Multi-project databases (2026-12-25)

Fiction Studio can now hold several independent story projects and load/unload them:

- **Storage**: each project is a directory of collection JSON files under `Documents\FictionTools\data\projects\<pid>\`, listed in `data\projects.json` (name, createdAt, lastOpened). The old flat `data\*.json` layout is migrated into project `default` on first run of the new server; originals are kept in `data\legacy_backup\` so an older checkout can still find them. Migration validates every file before moving anything and aborts cleanly (flat files untouched) on a parse error.
- **Settings split**: `theme` is global (`data\settings.json`); `lmstudio_port`, `model`, `story_title`, `premise` are per-project (`projects\<pid>\settings.json`). The API still presents one merged settings object to the client.
- **API**: every collection route takes an optional `project` field (missing = `default`, so old clients keep working); `GET /api/state?project=<pid>` also returns the project list; `GET /api/projects` and `POST /api/projects` (actions create/rename/delete) manage the index. Pids are validated against `[a-z0-9][a-z0-9_-]{0,63}`; deleting the last project is refused.
- **UI**: top-bar project switcher (select + new/rename/delete buttons). Switching unloads the current project (state replaced, media store closed, object URLs revoked) and loads the new one; the window title shows the project name; the last-loaded project is remembered in `localStorage` (`fictiontools.project`). Two windows can sit on two different projects at the same time — the server scopes every request by project, there is no server-side "active project".
- **Media**: IndexedDB store is per project — `fiction-studio` stays the default project's store (pre-project attachments survive untouched), other projects use `fiction-studio-<pid>`. Deleting a project also drops its IndexedDB store.
- **Save-race guard**: `scheduleSave` captures the current project when the edit is made, so a pending debounced save always lands in the project it was typed into, even if the user switches projects before the debounce fires.
- **Verified 2026-12-25**: 37-check server test (migration, isolation, CRUD, backward compat, theme globality) + browser UI test (create/switch/reload/delete, per-project IDB stores).

## Habit menu / daily writing log (2026-12-27)

- **Habit** tab: a two-card summary (Yesterday and Today) plus a 14-day time
  log. A day row expands to show its sessions (start–end and duration).
- **Time** is counted only while the app window is visible and focused, in
  5-second ticks, and is flushed on hide/blur/pagehide. Sessions are closed
  when the window loses focus or the day rolls over.
- **Words** are the net change in story content fields across chapters,
  characters, places, themes and objects since the day started. The baseline
  is captured when the day is created, so text written before the app opened
  is not charged to that day.
- **Day rollover/finalization**: when the date changes while the app is open,
  the old day is marked `closed` and a new entry starts at the current total.
  If the app was closed across midnight, the next launch closes the last open
  day from its stored snapshot (never borrowing the new day's totals) and
  starts today fresh.
- Entries live in the new server-side `habits` collection, so they are project
  scoped and included in **Save database**/**Restore**. Backups made before
  this feature restore with an empty habit log; old flat data is untouched.
- Verifiable by: server API tests for habits CRUD/backup/restore, plus the UI
  showing yesterday's totals and live today totals.
- **Verified 2026-12-27**: server API tests (habits CRUD, backup inclusion,
  pre-habit backup restore) and jsdom UI tests (yesterday totals, live net
  words, midnight finalization/rollover).

## Chapter raw body field (2026-12-27)

- The chapter editor has a full-width **Body — unprocessed writing** textarea
  directly under the five ABDCE beats and above Notes.
- It is stored as `body` on each chapter item (new chapters start with `""`;
  existing chapters get the field when they are edited). No server schema
  change — the generic upsert/backup/restore paths carry it.
- The story-bible export includes it as `Body (unprocessed):`, and the habit
  word count includes it because it is still writing.
- Verified by a jsdom UI test covering field placement, autosave, story-bible
  export, and inclusion in the habit word count.

## Compiled chapter bodies (2026-12-27)

- Top-bar **📄 Compile bodies** opens a modal with every chapter's Body field
  in story-board order. Empty bodies are skipped; the header and modal summary
  report total chapters vs. chapters with body text.
- Only `ch.body` is included — ABDCE beats, notes, and metadata are excluded.
  The preview is plain text, with **Copy** and **Download .txt**
  (`chapter_bodies_YYYY-MM-DD.txt`) actions.
- Client-side only: it reads the already-loaded `state.chapters`, so there is
  no server/API change and no new collection.
- Verified by a jsdom test covering ordering, inclusion/exclusion, the empty
  state, and the downloaded .txt filename/content.

## LibreOffice dialog installer (2026-12-27)

- New `install_libreoffice_dialog.py` copies `MyDialog.xdl` and
  `scriptlocatepython.py` into the LibreOffice user profile, registers
  `MyDialog` in the Standard library (`dialog.xlb`), and removes the stale
  `MyDialog.pack`/`dialog.pack` caches so LibreOffice loads the loose `.xdl`.
- It handles a self-closing `dialog.xlb` library tag (which can otherwise make
  the library vanish), backs up changed files with timestamps, and restores
  `dialog.xlb` if a parse/write fails.
- `chromebook/install.sh` calls it in the full (non `--web-only`) path and prints
  a manual-import fallback if it cannot run. If LibreOffice is running, it tells
  the user to close/reopen LO; the dialog is loaded at startup.
- Verified with temp profiles and UNO checks: the dialog loads from the loose
  `.xdl` with packs removed, a self-closing `dialog.xlb` is expanded and
  registered, and re-runs are idempotent (one MyDialog element).

## Help, README, and GitHub Pages (2026-12-26)

- **Help button**: the top bar has a **Help** button opening a wide modal with
  six sections — what this is, saving/restoring the database, connecting the AI,
  installing/running, where data lives, and troubleshooting. It includes the
  backup caveats (API key excluded, browser attachments not included) and links
  to the README and GitHub Pages. Close via the ✕, backdrop, or Escape.
- **README.md** rewritten for the actual app with separate **Windows** and
  **Linux / Chromebook (Crostini)** quick starts, AI setup, backup/restore,
  data locations, troubleshooting, and uninstall notes. The Windows section
  documents `windows_setup.bat` (no admin, user LibreOffice profile) and the
  optional Writer plugin.
- **windows_setup.bat fixed**: removed the stray Linux `read -p`, no longer
  requires administrator rights, no longer writes to
  `C:\Program Files\LibreOffice\share\Scripts\python`; it copies the macro and
  dialog to `%APPDATA%\LibreOffice\4\user` and prints the import/run steps.
- **scriptlocatepython.py** Windows launcher lookup: searches
  `%USERPROFILE%\FictionTools`, `C:\FictionTools\fictiontools`, the old repos
  path, and `$FICTIONTOOLS_DIR` for `launch_fictiontools.bat` instead of one
  hard-coded path.
- **GitHub Pages** (root, `main`) is now a full instructions page (install,
  AI, backup/restore, data/troubleshooting) that links the canonical
  `README.md`; Pages was already enabled for `main` / `/`.

## Database backup / restore (2026-12-26)

- **Top bar**: a `💾 Save database` button downloads the full database immediately (every project — every collection + per-project settings — plus the global theme, in one timestamped JSON file for cloud storage or a folder). A separate **Restore** button restores from a backup file.
- **Privacy**: the export strips `api_key` from every project's settings — backups are meant to be copied off-machine, so credentials stay out of the file. Restore also never writes `api_key`, so an existing key is left intact.
- **Restore**: the **Restore** top-bar button opens a file picker. It validates the whole backup first (app marker, version, valid/duplicate project ids, collection shapes) and only then replaces the database: project index, every project directory, all collection JSONs and global settings. Projects absent from the backup are deleted; a malformed file can't half-restore. The client confirms with the project list and warns that the replace is destructive, then reloads the current project (or the first one in the backup if it no longer exists).
- **Not included**: browser IndexedDB attachments (images/audio/video) live outside the server database and are untouched by restore — noted in the button tooltips. A media-inclusive backup would need a client-side Dexie export.
- Verified: export/restore round trip with two projects and an API key present in settings (key absent from the file, retained on restore), invalid-file rejection, and the UI download/restore flow in the browser.