# Fiction Studio

AI-assisted fiction writing for **Windows, Linux, and Chromebooks (Crostini)**.
ABDCE storyboard, character sketches, places, themes, objects, media
attachments, one-click AI drafts, a story report, and multi-project storage —
all in a local web app with no account and no telemetry.

Built for the “North Carolina, USA Chapter” LibreTools effort by the Omdena
community.

## What you get

- **ABDCE storyboard** — drag-and-drop chapter cards (Action, Background,
  Development, Climax, Ending), with per-field AI drafts. Each chapter also
  has a raw **Body** field under the beats for prose not yet processed.
- **Characters, places, themes, objects** — searchable cards with
  image/audio/video attachments.
- **Story Report** — a developmental-editor pass over your whole story bible.
- **Compile chapter bodies** — top-bar button bundles every chapter's Body
  field into one plain-text document in story-board order; preview, copy, or
  download as `chapter_bodies_YYYY-MM-DD.txt`.
- **Habit menu** — a daily log of writing time and words, tracked while the
  app window is open and focused; each day is finalized when it ends or when
  the app is reopened.
- **Multi-project** — each story gets its own database; switch from the top bar.
- **Database backup/restore** — **Save database** in the top bar downloads the
  entire database (every project, all collections, settings, and the global
  theme) as one timestamped JSON file for cloud or folder storage.
  **Restore** replaces the whole database from that file after a confirmation.
- **LibreOffice Writer plugin** (optional) — the original LibreTools dialog
  pipeline, wired to the same AI provider.

**Compiling chapter bodies:** the top-bar **📄 Compile bodies** button pulls
only the Body — unprocessed writing text from every chapter, in story-board
order, and skips chapters with empty bodies. The modal shows the chapter/body
counts; **Copy** puts the text on the clipboard, and **Download .txt** saves a
timestamped plain-text file. ABDCE beats, notes, and chapter metadata are not
included.

## Windows

### One-click installer

Download and run [`windows_install.bat`](https://ludiusvox.github.io/libretools-fiction-tools/windows_install.bat).
It installs the latest `main` to `%LOCALAPPDATA%\FictionTools`, creates a
Desktop shortcut, and launches the app. Requires Python 3.10+ on PATH; close
any running Fiction Studio before updating. To inspect the script first, it is
also in the repo root:
[`windows_install.bat`](https://github.com/ludiusvox/libretools-fiction-tools/blob/main/windows_install.bat).

### Quick install (curl.exe, Windows 10/11)

Open Command Prompt or PowerShell and run (requires Python 3.10+ on PATH —
install it first if needed):

```bat
curl.exe -L -o "%TEMP%\FictionStudio.zip" https://github.com/ludiusvox/libretools-fiction-tools/archive/refs/heads/main.zip
powershell -NoProfile -Command "Expand-Archive -Force '%TEMP%\FictionStudio.zip' '%TEMP%\FictionStudio'"
cmd /c start "" "%TEMP%\FictionStudio\libretools-fiction-tools-main\fictiontools\launch_fictiontools.bat"
```

This downloads the main branch to `%TEMP%` and launches it — good for a quick
try, but `%TEMP%` can be cleaned automatically. For a permanent install, use
the manual steps below.

**Manual install:**

1. Install **Python 3.10+** from <https://www.python.org/downloads/>. On the
   first installer screen, check **“Add python.exe to PATH”**. (The Microsoft
   Store build usually works too, but the python.org installer is the reliable
   choice for the launcher below.)
2. Download the project: on the GitHub page click **Code → Download ZIP**,
   then extract the ZIP (right-click → Extract All). Do not run it from inside
   the ZIP.
3. Open the extracted folder and go into the **`fictiontools`** subfolder.
   Double-click **`launch_fictiontools.bat`**. It starts the local server and
   opens Fiction Studio in an Edge app window (or your default browser if Edge
   is not installed).
   - If double-clicking does nothing, open Command Prompt in that folder and
     run `launch_fictiontools.bat`.
   - The server binds to `127.0.0.1` only; no port forwarding or firewall
     change is needed.
   - The app is already running when you see the writing screen. If you get
     “pythonw was not found on PATH”, Python is not on PATH — reinstall it
     with the option above, or run `python server.py` from Command Prompt.
4. **Data:** `%USERPROFILE%\Documents\FictionTools` (projects, settings, and
   the server port file). Your downloaded backups go wherever you save them.

### Optional: LibreOffice Writer plugin on Windows

1. Install **LibreOffice Writer**.
2. In the extracted project folder, run **`windows_setup.bat`**. It copies the
   macro and dialog into your LibreOffice user profile
   (`%APPDATA%\LibreOffice\4\user`) — no administrator rights needed, and it
   no longer writes to `C:\Program Files`.
3. In LibreOffice Writer: **Tools → Macros → Organize Dialogs → Libraries →
   Edit → File → Import Dialog**, choose `MyDialog.xdl`, and import it.
4. Run the macro: **Tools → Macros → Organize Macros → Python**, choose
   `scriptlocatepython`, and run it. Set its **Port** field to the Fiction
   Studio port in `Documents\FictionTools\data\server_port.txt` (usually
   `8765`). Start Fiction Studio first so the macro can reach it; the macro
   then just opens the app.
5. If the macro cannot find the app launcher, set the `FICTIONTOOLS_DIR`
   environment variable to the folder containing
   `launch_fictiontools.bat` (for example
   `C:\path\to\extracted\fictiontools`), or start Fiction Studio first.

## Linux / Chromebook (Crostini)

Open the Chromebook Linux terminal (Crostini: `Ctrl+Alt+T`, type `shell`,
Enter) and run:

```bash
curl -fsSL https://ludiusvox.github.io/libretools-fiction-tools/install.sh | bash
```

That downloads this repo from GitHub, installs LibreOffice Writer + the Python
UNO bridge, and sets up a `fictiontools` command plus an app-launcher shortcut.
Add `--web-only` to skip the LibreOffice step and install only the web app.

- **Updating:** re-run the same command. The installer is idempotent — it
  refreshes the app files and never touches your story data. The full install
  also updates the optional LibreOffice Writer plugin: it copies
  `scriptlocatepython.py` and `MyDialog.xdl` into your LibreOffice user profile
  and registers `MyDialog` in the Standard library. If LibreOffice was open,
  close and reopen it (or restart LO). If the dialog still doesn't appear,
  import `MyDialog.xdl` manually via
  Tools → Macros → Organize Dialogs → Libraries → Edit → File → Import Dialog.
- **Running:** `fictiontools`, or open the app-launcher shortcut.
- **Data:** `~/Documents/FictionTools`.

Manual install (no LibreOffice needed for the web app):

```bash
git clone https://github.com/ludiusvox/libretools-fiction-tools.git
cd libretools-fiction-tools/fictiontools
python3 server.py
```

Then open the URL printed by the server (or `http://127.0.0.1:8765`); if that
port is busy the server picks the next free one and writes it to
`~/Documents/FictionTools/data/server_port.txt`.

## Connecting the AI

Fiction Studio talks to any OpenAI-compatible endpoint. In the app's
**Settings** (⚙):

- **AI API base URL** — e.g. `https://inference-api.nousresearch.com/v1` for
  the Nous/Hermes models (`/v1` is appended automatically if you leave it off).
- **AI API key** — your Nous Portal key from
  [portal.nousresearch.com](https://portal.nousresearch.com).
- **Model** — e.g. `Hermes-4.3-36B`.

Leave the base URL empty to use a local **LM Studio** instead (the original
behavior). The API key is stored only in your local settings file
(`Documents/FictionTools/...`) and is never committed.

The optional LibreOffice Writer plugin (`scriptlocatepython.py`) works with a
remote API too: point its Port field at the Fiction Studio server port (see
`Documents/FictionTools/data/server_port.txt`, usually `8765`) and the server's
`/v1/chat/completions` shim forwards to whichever provider you configured.

## Database backup & restore

- **Save database** (top bar) downloads one JSON file with every project, all
  every collection, per-project settings, and the global theme. The filename
  includes the date/time, e.g.
  `fiction-studio-database-2026-12-26_1920.json`.
- Keep the file in cloud storage or a backup folder. Keep more than one dated
  copy; a backup is only as current as the day you made it.
- **Restore** (top bar) opens a file picker, lists the projects in the backup,
  and asks you to confirm. It then **replaces the whole database**: projects
  that are not in the backup are deleted. Anything unsaved in the open window
  is lost, so save or export first if you need it.
- The **AI API key is not included** in a backup and is not restored, so a
  file in cloud storage cannot leak it. The key already in the app is left
  alone.
- **Image/audio/video attachments are not in the JSON backup.** They live in
  this browser's local storage (IndexedDB), per project. Restore keeps whatever
  attachments are already in this browser, and clearing the site's data
  deletes them. Use the same browser/profile to keep attachments, or export
  the attachment files separately.
- A malformed or non-Fiction-Studio file is rejected without changing your
  data.

## Where your data lives

| What | Windows | Linux / Chromebook |
| --- | --- | --- |
| App data | `%USERPROFILE%\Documents\FictionTools` | `~/Documents/FictionTools` |
| Project index | `data\projects.json` | `data/projects.json` |
| Story data | `data\projects\<id>\*.json` | `data/projects/<id>/*.json` |
| Global settings (theme) | `data\settings.json` | `data/settings.json` |
| Server port | `data\server_port.txt` | `data/server_port.txt` |

## Troubleshooting

- **App won't open / server won't start:** another copy may already be
  running. The server picks the next free port from 8765 upward and rewrites
  `server_port.txt`; close extra copies or check that ports 8765–8784 are free.
  On Windows, run the launcher from Command Prompt if double-clicking fails.
- **AI errors:** check the base URL, key, and model in Settings. For a remote
  API, confirm the key is active and has credits; for LM Studio, confirm the
  local server is running and listening on the configured port.
- **Restore looks wrong:** it replaces the database, so restore the newest
  backup that contains the projects you need. The confirmation dialog lists
  exactly what will be loaded.
- **Missing attachments:** they are browser storage, not part of the JSON
  backup. Use the same browser/profile, or export the files separately.
- **Invalid backup file:** Restore only accepts a Fiction Studio database JSON
  (the one Save database produced). Malformed files are rejected without
  changing your data.

## Uninstall

Stop the app, then delete the app installation (the extracted folder on
Windows, or `~/.local/share/fictiontools` plus the `fictiontools` launcher on
Linux). Your story data in `Documents/FictionTools` is separate — delete that
folder only if you also want to remove your stories. Downloaded backups are
your own files.

## Links

- Source: <https://github.com/ludiusvox/libretools-fiction-tools>
- Documentation site (GitHub Pages):
  <https://ludiusvox.github.io/libretools-fiction-tools/>
- Original repo (DagsHub): <https://dagshub.com/ludiusvox/NorthCarolinaUSAChapter_LibreToolsAIAssistantPlugin_AdditionalFictionTools>
- Omdena chapter install docs: <https://omdenaai.github.io/Omdena-NorthCarolina-Libretools/>