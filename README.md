# NorthCarolinaUSAChapter_LibreToolsAIAssistantPlugin

"North Carolina, USA Chapter" - LibreTools AI Assistant Plugin

Installation instructions for Windows and Ubuntu: [https://omdenaai.github.io/Omdena-NorthCarolina-Libretools/](http://omdenaai.github.io/Omdena-NorthCarolina-Libretools/)

## Chromebook (Crostini) / Linux install

Open the Chromebook Linux terminal (Crostini: `Ctrl+Alt+T`, type `shell`, Enter) and run:

```bash
curl -fsSL https://ludiusvox.github.io/libretools-fiction-tools/install.sh | bash
```

That downloads this repo from GitHub, installs LibreOffice Writer + the Python UNO
bridge, and sets up a `fictiontools` command plus an app-launcher shortcut. Add
`--web-only` to skip the LibreOffice step. The site with the same one-liner is at
[https://ludiusvox.github.io/libretools-fiction-tools/](https://ludiusvox.github.io/libretools-fiction-tools/).

## Connecting the AI (Hermes / Nous models API)

Fiction Studio talks to any OpenAI-compatible endpoint. In the app's **Settings**:

- **AI API base URL** — e.g. `https://inference-api.nousresearch.com/v1` for the
  Nous/Hermes models (`/v1` is appended automatically if you leave it off).
- **AI API key** — your Nous Portal key from [portal.nousresearch.com](https://portal.nousresearch.com).
- **Model** — e.g. `Hermes-4.3-36B`.

Leave the base URL empty to use a local **LM Studio** instead (the original behavior).
The API key is stored only in your local settings file (`~/Documents/FictionTools/...`),
never committed.

The LibreOffice Writer plugin (`scriptlocatepython.py`) also works with a remote API:
point its Port field at the Fiction Studio server port (see
`~/Documents/FictionTools/data/server_port.txt`, usually `8765`) and the server's
`/v1/chat/completions` shim forwards to whichever provider you configured.