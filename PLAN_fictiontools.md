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