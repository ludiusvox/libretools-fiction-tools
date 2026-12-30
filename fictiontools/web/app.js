/* Fiction Studio — fictiontools branch
 * Vanilla JS, no build step. Talks to server.py (same origin).
 */
"use strict";

// ---------------------------------------------------------------- state ----

const state = {
  characters: [],
  places: [],
  themes: [],
  chapters: [],
  objects: [],
  reports: [],
  habits: [],
  settings: { lmstudio_port: 1234, model: "", story_title: "", premise: "",
              api_base_url: "", api_key: "" },
  projects: [],
  sel: { characterId: null, placeId: null, themeId: null, objectId: null },
  tab: "storyboard",
};

// The project this window has loaded. Each project is its own database on the
// server (data/projects/<pid>/) with its own IndexedDB media store. Switching
// projects unloads the current one and loads the new one; two windows can sit
// on two different projects at the same time.
let currentProject = "default";
try {
  currentProject = localStorage.getItem("fictiontools.project") || "default";
} catch (e) { /* storage blocked — stay on default */ }

// POST routes whose payload is scoped to currentProject; api() injects the
// project id automatically (the server treats a missing one as "default").
const PROJECT_SCOPED_ROUTES = new Set(["upsert", "delete", "reorder", "settings", "generate"]);

const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// --------------------------------------------------------------- field defs --

const CHARACTER_FIELDS = [
  { k: "name", label: "Name", type: "text" },
  { k: "role", label: "Role / archetype", type: "text" },
  { k: "background", label: "Background", type: "textarea", ai: true },
  { k: "strengths", label: "Strengths", type: "textarea", ai: true },
  { k: "weaknesses", label: "Weaknesses", type: "textarea", ai: true },
  { k: "flaws", label: "Flaws", type: "textarea", ai: true },
  { k: "quirks", label: "Personality quirks", type: "textarea", ai: true },
  { k: "motivation", label: "Motivation / goal", type: "textarea", ai: true },
  { k: "appearance", label: "Appearance", type: "textarea", ai: true },
  { k: "voice", label: "Voice & speech patterns", type: "textarea", ai: true },
  { k: "relationships", label: "Relationships", type: "textarea", ai: true },
  { k: "arc", label: "Character arc", type: "textarea", ai: true },
  { k: "firstAppearance", label: "First appearance", type: "text" },
  { k: "notes", label: "Notes", type: "textarea", ai: true },
];

const PLACE_FIELDS = [
  { k: "name", label: "Name", type: "text" },
  { k: "type", label: "Type", type: "text", placeholder: "city, room, realm, landmark…" },
  { k: "description", label: "Description", type: "textarea", ai: true },
  { k: "sensory", label: "Sensory details", type: "textarea", ai: true },
  { k: "mood", label: "Mood / atmosphere", type: "text" },
  { k: "history", label: "Historical significance", type: "textarea", ai: true },
  { k: "storyRole", label: "Role in the story", type: "textarea", ai: true },
  { k: "firstAppearance", label: "First appearance", type: "text" },
  { k: "notes", label: "Notes", type: "textarea" },
];

const THEME_CATEGORIES = [
  "Central theme", "Motif & symbol", "Value tension",
  "Thematic question", "Thematic arc", "Other",
];

const THEME_FIELDS = [
  { k: "name", label: "Theme", type: "text" },
  { k: "category", label: "Category", type: "select", options: THEME_CATEGORIES },
  { k: "elements", label: "Elements / motifs", type: "textarea", ai: true },
  { k: "tension", label: "Value tension", type: "textarea", ai: true },
  { k: "question", label: "Thematic question", type: "textarea", ai: true },
  { k: "arc", label: "Thematic arc (beginning → end)", type: "textarea", ai: true },
  { k: "notes", label: "Notes", type: "textarea" },
];

const OBJECT_TYPES = [
  "Weapon", "Tool", "Artifact", "Clothing", "Vehicle",
  "Document", "Jewelry", "Food & drink", "Other",
];

const OBJECT_FIELDS = [
  { k: "name", label: "Name", type: "text" },
  { k: "type", label: "Type", type: "select", options: OBJECT_TYPES },
  { k: "description", label: "Description", type: "textarea", ai: true },
  { k: "appearance", label: "Visual appearance", type: "textarea", ai: true },
  { k: "significance", label: "Significance to the story", type: "textarea", ai: true },
  { k: "firstAppearance", label: "First appearance", type: "text" },
  { k: "notes", label: "Notes", type: "textarea" },
];

// ABDCE in story order (Alice Adams). The C slot is the climax = the conflict.
const ABDCE = [
  { k: "action", letter: "A", label: "Action — inciting incident" },
  { k: "background", letter: "B", label: "Background — how we got here" },
  { k: "development", letter: "D", label: "Development — rising action" },
  { k: "climax", letter: "C", label: "Climax — the conflict" },
  { k: "ending", letter: "E", label: "Ending — resolution" },
];

const CHAPTER_STATUSES = ["planned", "drafted", "revised"];
const CARD_COLORS = ["#7a5c3e", "#5b6e9c", "#4e7d51", "#a4453e", "#8a5a8a", "#b0813d"];

const THEME_PRESETS = [
  { id: "parchment", name: "Parchment", bg: "#f6f4ef", accent: "#7a5c3e" },
  { id: "slate", name: "Slate", bg: "#eef1f5", accent: "#46689a" },
  { id: "ocean", name: "Ocean", bg: "#edf3f7", accent: "#2e7ea5" },
  { id: "forest", name: "Forest", bg: "#f0f4ec", accent: "#5a7d4a" },
  { id: "midnight", name: "Midnight", bg: "#14161c", accent: "#c89b6d" },
  { id: "espresso", name: "Espresso", bg: "#1e1813", accent: "#b98a5a" },
];

function setThemeAttr(id) {
  const theme = id || "parchment";
  if (theme === "parchment") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", theme);
}

function applyTheme(id) {
  setThemeAttr(id);
  state.settings.theme = id || "parchment";
  api("settings", { theme: state.settings.theme }).catch(() =>
    toast("Theme applied, but could not be saved", true));
}

// ------------------------------------------------------- media (Dexie/IDB) --

let mediaDb = null;
const containerUrls = new Map(); // listEl.id -> Set<objectURL>

function mediaUid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function mediaDbName(pid) {
  // The original store keeps its name, so attachments made before projects
  // existed stay attached to the migrated "default" project. Every other
  // project gets its own store.
  return pid === "default" ? "fiction-studio" : "fiction-studio-" + pid;
}

async function openMediaDbFor(pid) {
  if (typeof Dexie === "undefined") {
    toast("Dexie library failed to load — attachments disabled", true);
    mediaDb = null;
    return;
  }
  if (mediaDb) {
    try { await mediaDb.close(); } catch (e) { /* already closed */ }
    mediaDb = null;
  }
  const db = new Dexie(mediaDbName(pid));
  db.version(1).stores({
    media: "id, ownerCollection, ownerId, kind, createdAt",
  });
  try {
    await db.open();
    mediaDb = db;
    // ask the browser for persistent storage so media isn't evicted
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persisted()
        .then((persisted) => { if (!persisted) navigator.storage.persist(); })
        .catch(() => {});
    }
  } catch (e) {
    mediaDb = null;
    toast("Media storage unavailable: " + e.message, true);
  }
}

function kindOf(file) {
  const t = file.type || "";
  if (t.startsWith("image/")) return "image";
  if (t.startsWith("audio/")) return "audio";
  if (t.startsWith("video/")) return "video";
  return "file";
}

function formatSize(bytes) {
  if (bytes == null) return "";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

async function addMediaFiles(collection, ownerId, fileList) {
  if (!mediaDb) return;
  try {
    for (const file of Array.from(fileList)) {
      await mediaDb.media.put({
        id: mediaUid(),
        ownerCollection: collection,
        ownerId: ownerId,
        kind: kindOf(file),
        mime: file.type || "application/octet-stream",
        name: file.name || "attachment",
        size: file.size,
        blob: file, // Blob/File goes straight into IndexedDB
        createdAt: new Date().toISOString(),
      });
    }
    refreshAttachmentList(collection, ownerId);
    updateAttachmentBadges();
    toast("Attached " + fileList.length + " file(s)");
  } catch (e) {
    toast("Could not store attachment: " + e.message, true);
  }
}

async function deleteMedia(id, collection, ownerId) {
  if (!mediaDb) return;
  await mediaDb.media.delete(id);
  refreshAttachmentList(collection, ownerId);
  updateAttachmentBadges();
}

function attachmentField(collection, ownerId) {
  const wrap = document.createElement("div");
  wrap.className = "field";
  const label = document.createElement("label");
  label.textContent = "Attachments — portraits, voice, video";
  wrap.appendChild(label);

  const zone = document.createElement("div");
  zone.className = "drop-zone";
  zone.append("Drop images / audio / video here, or ");

  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.multiple = true;
  fileInput.accept = "image/*,audio/*,video/*";
  fileInput.style.display = "none";
  const browse = document.createElement("button");
  browse.type = "button";
  browse.className = "mini-btn";
  browse.textContent = "browse files";
  browse.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    if (fileInput.files.length) addMediaFiles(collection, ownerId, fileInput.files);
    fileInput.value = "";
  });
  zone.append(browse, fileInput);

  zone.addEventListener("dragover", (e) => {
    e.preventDefault();
    zone.classList.add("over");
  });
  zone.addEventListener("dragleave", () => zone.classList.remove("over"));
  zone.addEventListener("drop", (e) => {
    e.preventDefault();
    zone.classList.remove("over");
    if (e.dataTransfer && e.dataTransfer.files.length) {
      addMediaFiles(collection, ownerId, e.dataTransfer.files);
    }
  });
  wrap.appendChild(zone);

  const list = document.createElement("div");
  list.className = "att-list";
  list.id = "att-list-" + collection + "-" + ownerId;
  wrap.appendChild(list);
  setTimeout(() => refreshAttachmentList(collection, ownerId), 0);
  return wrap;
}

function refreshAttachmentList(collection, ownerId) {
  if (!mediaDb) return;
  const listEl = document.getElementById("att-list-" + collection + "-" + ownerId);
  if (!listEl) return;
  // revoke object URLs from the previous render of this list
  const old = containerUrls.get(listEl.id);
  if (old) old.forEach((u) => URL.revokeObjectURL(u));
  const fresh = new Set();
  containerUrls.set(listEl.id, fresh);

  mediaDb.media.where("ownerId").equals(ownerId).toArray().then((items) => {
    if (!listEl.isConnected) return;
    listEl.innerHTML = "";
    if (!items.length) {
      const hint = document.createElement("span");
      hint.className = "hint";
      hint.textContent = "No attachments yet.";
      listEl.appendChild(hint);
      return;
    }
    for (const att of items) {
      const url = URL.createObjectURL(att.blob);
      fresh.add(url);

      const row = document.createElement("div");
      row.className = "att-item";

      const info = document.createElement("div");
      info.className = "att-info";
      const infoText = document.createElement("span");
      infoText.innerHTML = "<b>" + esc(att.name) + "</b> <span class='hint'>" +
        esc(att.kind) + " · " + formatSize(att.size) + "</span>";
      const del = document.createElement("button");
      del.type = "button";
      del.className = "mini-btn";
      del.textContent = "Remove";
      del.addEventListener("click", () => deleteMedia(att.id, collection, ownerId));
      info.append(infoText, del);
      row.appendChild(info);

      const prev = document.createElement("div");
      prev.className = "att-preview";
      if (att.kind === "image") {
        const img = document.createElement("img");
        img.src = url;
        img.alt = att.name;
        prev.appendChild(img);
      } else if (att.kind === "audio") {
        const au = document.createElement("audio");
        au.controls = true;
        au.src = url;
        prev.appendChild(au);
      } else if (att.kind === "video") {
        const vd = document.createElement("video");
        vd.controls = true;
        vd.src = url;
        prev.appendChild(vd);
      } else {
        const a = document.createElement("a");
        a.href = url;
        a.download = att.name;
        a.textContent = "Download " + att.name;
        prev.appendChild(a);
      }
      row.appendChild(prev);
      listEl.appendChild(row);
    }
  }).catch((e) => toast("Media load failed: " + e.message, true));
}

function updateAttachmentBadges() {
  if (!mediaDb) return;
  for (const li of document.querySelectorAll("#charList li[data-id]")) {
    const id = li.dataset.id;
    mediaDb.media.where("ownerId").equals(id).count().then((n) => {
      if (!li.isConnected) return;
      let badge = li.querySelector(".att-badge");
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "att-badge";
        li.appendChild(badge);
      }
      badge.textContent = n ? "📎" + n : "";
    }).catch(() => {});
  }
}

// ------------------------------------------------------------------- API ----

async function api(path, body, method) {
  if (body && typeof body === "object" && body.project === undefined &&
      PROJECT_SCOPED_ROUTES.has(path.split("?")[0])) {
    body.project = currentProject;
  }
  const res = await fetch("/api/" + path, {
    method: method || (body ? "POST" : "GET"),
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ("HTTP " + res.status));
  return data;
}

let toastTimer = null;
function toast(msg, isError) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.toggle("error", !!isError);
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), isError ? 5000 : 2500);
}

let saveTimer = null;
function markSaving() {
  const el = $("#saveState");
  el.textContent = "Saving…";
  el.classList.remove("saved");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    el.textContent = "Saved ✓";
    el.classList.add("saved");
    setTimeout(() => { el.textContent = ""; }, 1600);
  }, 450);
}

// ------------------------------------------------------- persistence glue ----

const dirtyTimers = {};
function scheduleSave(collection, item) {
  markSaving();
  habit.wordsDirty = true;
  clearTimeout(dirtyTimers[collection]);
  // Capture the project NOW: if the user switches projects before the debounce
  // fires, the pending save must still land in the project the edit was made
  // in, not the one that gets loaded next.
  const proj = currentProject;
  dirtyTimers[collection] = setTimeout(async () => {
    try {
      // Snapshot what the server is about to receive. If a later edit (an AI
      // draft) changes the item before this response lands, the stale echo
      // must not overwrite that newer local value.
      const snapshot = { ...item };
      const res = await api("upsert", { collection, item, project: proj });
      // replace in local state with the server-assigned version
      const arr = state[collection];
      const i = arr.findIndex((x) => x.id === res.item.id);
      if (i < 0) { arr.push(res.item); return; }
      const live = arr[i];
      // MERGE the server echo into the existing object — do NOT replace it.
      // Replacing orphans the object the form's input listeners and any
      // in-flight AI draft closure still reference: the diverged object
      // graphs then silently lose fields on subsequent saves (drafted text
      // lands on the orphan, the form re-binds to the echo, and the next
      // save reverts it). Keeping identity stable is what makes the form,
      // the AI drafts and the save path agree on one object. But skip fields
      // the local item changed after this request's snapshot: an older
      // save's echo (e.g. the autosave from typing) must not roll back a
      // newer AI draft.
      for (const k of Object.keys(res.item)) {
        if (k in item && item[k] !== snapshot[k]) continue;
        live[k] = res.item[k];
      }
      if (collection in RAIL_TABS) renderRail();
    } catch (e) {
      toast("Save failed: " + e.message, true);
    }
  }, 600);
}

async function deleteItem(collection, id) {
  try {
    await api("delete", { collection, id });
    state[collection] = state[collection].filter((x) => x.id !== id);
    habit.wordsDirty = true;
    if (collection in RAIL_TABS) renderRail();
  } catch (e) {
    toast("Delete failed: " + e.message, true);
  }
}

// ------------------------------------------------------------------ AI -------

const AI_SYSTEM =
  "You are a fiction development assistant helping a writer build their story. " +
  "Be concrete, specific and vivid. Avoid clichés and filler. " +
  "Output only the requested content — no preamble, no explanations, no markdown headings.";

function storyContext() {
  const s = state.settings;
  const parts = [];
  if (s.story_title) parts.push("Story title: " + s.story_title);
  if (s.premise) parts.push("Premise: " + s.premise);
  return parts.join("\n");
}

function truncate(s, n) {
  s = String(s == null ? "" : s).trim();
  return s.length > n ? s.slice(0, n) + "…" : s;
}

function wordCount(s) {
  const t = String(s == null ? "" : s).trim();
  return t ? t.split(/\s+/).length : 0;
}

async function generate(prompt, maxTokens, system) {
  const res = await api("generate", { prompt, system: system || AI_SYSTEM, max_tokens: maxTokens || 900 });
  if (!res.ok) throw new Error(res.error || "generation failed");
  return res.text;
}

function parseJsonLoose(text) {
  // strip code fences, then grab the first balanced {…} block
  const t = String(text).replace(/```[a-z]*\n?/gi, "").trim();
  const start = t.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  for (let i = start; i < t.length; i++) {
    if (t[i] === "{") depth++;
    else if (t[i] === "}") {
      depth--;
      if (depth === 0) {
        try { return JSON.parse(t.slice(start, i + 1)); } catch (e) { return null; }
      }
    }
  }
  // unbalanced (e.g. truncated generation): repair by closing what's open
  return repairJson(t.slice(start));
}

function repairJson(s) {
  // drop trailing commas, then close any open strings/brackets
  let t = s.replace(/,\s*$/, "");
  let inString = false, depth = 0;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else {
      if (c === '"') inString = true;
      else if (c === "{") depth++;
      else if (c === "}") depth--;
    }
  }
  if (inString) t += '"';
  t = t.replace(/,\s*$/, "");
  t += "}".repeat(Math.max(0, depth));
  try { return JSON.parse(t); } catch (e) { return null; }
}

async function withBusyButton(btn, fn) {
  if (!btn) return fn();
  const old = btn.textContent;
  btn.disabled = true;
  btn.textContent = "…";
  try {
    return await fn();
  } finally {
    btn.disabled = false;
    btn.textContent = old;
  }
}

// ------------------------------------------------------------- character AI --

async function draftCharacterField(char, fieldKey, btn) {
  const def = CHARACTER_FIELDS.find((f) => f.k === fieldKey);
  const base = String(char[fieldKey] == null ? "" : char[fieldKey]).trim();
  const known = CHARACTER_FIELDS
    .filter((f) => f.k !== fieldKey && char[f.k])
    .map((f) => f.label + ": " + truncate(char[f.k], 160))
    .join("\n");
  const prompt =
    (storyContext() ? storyContext() + "\n" : "") +
    "Write ONLY the \"" + def.label + "\" section for this fictional character.\n" +
    (char.name ? "Name: " + char.name + "\n" : "") +
    (char.role ? "Role: " + char.role + "\n" : "") +
    (known ? "Already established:\n" + known + "\n" : "") +
    (base
      ? "Text already in this field (keep its facts and voice, and expand on it):\n" +
        truncate(base, 1200) + "\n"
      : "") +
    (base
      ? "Use the text above as the base: keep its facts and voice and expand it into 2-4 sentences with new specific detail. Do not contradict it. Return only the finished section, no preamble."
      : "2-4 sentences, concrete and specific. No preamble.");
  await withBusyButton(btn, async () => {
    try {
      const text = await generate(prompt, 500);
      if (base && !confirm("Replace the existing \"" + def.label + "\" text with the AI-expanded version? Your text is used as the base.")) return;
      char[fieldKey] = text.trim();
      scheduleSave("characters", char);
      renderCharForm();
      toast((base ? "Extended " : "Drafted ") + def.label);
    } catch (e) {
      toast("AI error: " + e.message, true);
    }
  });
}

async function draftWholeCharacter(char, btn) {
  await withBusyButton(btn, async () => {
    try {
      const known = CHARACTER_FIELDS
        .filter((f) => f.k !== "name" && char[f.k])
        .map((f) => f.label + ": " + truncate(char[f.k], 160))
        .join("\n");
      const prompt =
        (storyContext() ? storyContext() + "\n" : "") +
        "Create a character sketch for a fiction story.\n" +
        (char.name ? "Character name: " + char.name + "\n" : "") +
        (char.role ? "Role: " + char.role + "\n" : "") +
        (known ? "Already established (keep these details; fill only the empty keys):\n" + known + "\n" : "") +
        "Return ONLY a JSON object with exactly these keys: " +
        "background, strengths, weaknesses, flaws, quirks, motivation, appearance, voice, relationships, arc, notes. " +
        "Each value: 1-4 sentences, concrete and specific.";
      const text = await generate(prompt, 2500);
      const obj = parseJsonLoose(text);
      if (!obj) {
        char.notes = ((char.notes ? char.notes + "\n\n" : "") + "-- AI draft (raw) --\n" + text.trim());
        scheduleSave("characters", char);
        renderCharForm();
        toast("AI returned non-JSON; raw draft placed in Notes", true);
        return;
      }
      let filled = 0;
      for (const key of Object.keys(obj)) {
        if (!char[key] && obj[key]) { char[key] = String(obj[key]).trim(); filled++; }
      }
      scheduleSave("characters", char);
      renderCharForm();
      toast(filled ? "Drafted " + filled + " field(s) — review and edit" : "Nothing filled (all fields already had text)");
    } catch (e) {
      toast("AI error: " + e.message, true);
    }
  });
}

// ---------------------------------------------------------------- generic AI --

async function draftGenericField(item, fieldKey, fieldsDef, btn, kindLabel) {
  const def = fieldsDef.find((f) => f.k === fieldKey);
  const base = String(item[fieldKey] == null ? "" : item[fieldKey]).trim();
  const known = fieldsDef
    .filter((f) => f.k !== fieldKey && item[f.k])
    .map((f) => f.label + ": " + truncate(item[f.k], 160))
    .join("\n");
  const prompt =
    (storyContext() ? storyContext() + "\n" : "") +
    "Write ONLY the \"" + def.label + "\" section for this " + kindLabel + ".\n" +
    (item.name ? "Name: " + item.name + "\n" : "") +
    (known ? "Already established:\n" + known + "\n" : "") +
    (base
      ? "Text already in this field (keep its facts and voice, and expand on it):\n" +
        truncate(base, 1200) + "\n"
      : "") +
    (base
      ? "Use the text above as the base: keep its facts and voice and expand it into 2-4 sentences with new specific detail. Do not contradict it. Return only the finished section, no preamble."
      : "2-4 sentences, concrete and specific. No preamble.");
  await withBusyButton(btn, async () => {
    try {
      const text = await generate(prompt, 500);
      if (base && !confirm("Replace the existing \"" + def.label + "\" text with the AI-expanded version? Your text is used as the base.")) return;
      item[fieldKey] = text.trim();
      scheduleSave(item.__collection, item);
      toast((base ? "Extended " : "Drafted ") + def.label);
    } catch (e) {
      toast("AI error: " + e.message, true);
    }
  });
}

// ------------------------------------------------------------- place/theme AI --

async function draftPlaceField(place, fieldKey, btn) {
  place.__collection = "places";
  await draftGenericField(place, fieldKey, PLACE_FIELDS, btn, "place");
  renderPlaceForm();
}

async function draftThemeField(theme, fieldKey, btn) {
  theme.__collection = "themes";
  await draftGenericField(theme, fieldKey, THEME_FIELDS, btn, "theme");
  renderThemeForm();
}

async function draftChapterField(chapter, fieldKey, btn) {
  const def = ABDCE.find((f) => f.k === fieldKey);
  const base = String(chapter[fieldKey] == null ? "" : chapter[fieldKey]).trim();
  const known = ABDCE
    .filter((f) => f.k !== fieldKey && chapter[f.k])
    .map((f) => f.letter + " (" + f.label + "): " + truncate(chapter[f.k], 200))
    .join("\n");
  const prompt =
    (storyContext() ? storyContext() + "\n" : "") +
    "Write ONLY the " + def.letter + " beat — \"" + def.label + "\" — for a chapter.\n" +
    (chapter.title ? "Chapter title: " + chapter.title + "\n" : "") +
    (known ? "Other beats already written:\n" + known + "\n" : "") +
    (base
      ? "Text already in this beat (keep its facts and voice, and expand on it):\n" +
        truncate(base, 1200) + "\n"
      : "") +
    (base
      ? "Use the text above as the base: keep its facts and voice and expand it into 2-5 sentences with new specific detail. Do not contradict it. Return only the finished beat, no preamble."
      : "2-5 sentences, concrete and specific. No preamble.");
  await withBusyButton(btn, async () => {
    try {
      const text = await generate(prompt, 600);
      if (base && !confirm("Replace the existing " + def.letter + " beat with the AI-expanded version? Your text is used as the base.")) return;
      chapter[fieldKey] = text.trim();
      scheduleSave("chapters", chapter);
      renderChapterModal();
      toast((base ? "Extended " : "Drafted ") + def.letter);
    } catch (e) {
      toast("AI error: " + e.message, true);
    }
  });
}

// ================================================================ RENDERING ===

// --------------------------------------------------------------- tabs ----

function switchTab(name) {
  state.tab = name;
  $$("#tabs .tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  $$(".pane").forEach((p) => p.classList.toggle("active", p.id === "pane-" + name));
  $("#charSearch").value = ""; // each tab's rail search starts fresh
  document.body.classList.toggle("no-rail", name === "habit");
  if (name === "habit") {
    habitTick();
    renderHabitPane();
  } else {
    renderRail();
  }
  if (name === "characters") renderCharForm();
}

// ------------------------------------------------------- universal rail ----

// The left rail follows the active top tab: it lists that tab's entries.
// Clicking an entry selects it (chapters open their editor), the search box
// filters the list, "+ New" creates an entry of the active type, and the
// footer counts the collection.

const RAIL_TABS = {
  storyboard: {
    placeholder: "Search chapters…",
    newTitle: "New chapter",
    items: () => state.chapters.map((c) => ({
      id: c.id,
      label: (c.number ? c.number + ". " : "") + (c.title || "(untitled)"),
      sub: c.status || "",
      selected: false,
    })),
    pick: (id) => openChapterModal(id),
    count: () => state.chapters.length + " chapter(s)",
    newFn: () => newChapter(),
  },
  characters: {
    placeholder: "Search characters…",
    newTitle: "New character",
    items: () => state.characters
      .map((c) => ({
        id: c.id,
        label: c.name || "(untitled)",
        sub: c.role || "",
        selected: c.id === state.sel.characterId,
      }))
      .sort((a, b) => (a.label || "").localeCompare(b.label || "")),
    pick: (id) => {
      state.sel.characterId = id;
      switchTab("characters");
      const nameInput = $("#charForm input[name=name]");
      if (nameInput) nameInput.focus();
    },
    count: () => state.characters.length + " character(s)",
    newFn: () => newCharacter(),
  },
  places: {
    placeholder: "Search places…",
    newTitle: "New place",
    items: () => state.places.map((p) => ({
      id: p.id,
      label: p.name || "(untitled)",
      sub: p.type || "",
      selected: p.id === state.sel.placeId,
    })),
    pick: (id) => {
      state.sel.placeId = id;
      renderPlaceList();
      renderPlaceForm();
      renderRail();
    },
    count: () => state.places.length + " place(s)",
    newFn: () => newPlace(),
  },
  themes: {
    placeholder: "Search themes…",
    newTitle: "New theme",
    items: () => state.themes.map((t) => ({
      id: t.id,
      label: t.name || "(untitled)",
      sub: t.category || "",
      selected: t.id === state.sel.themeId,
    })),
    pick: (id) => {
      state.sel.themeId = id;
      renderThemeList();
      renderThemeForm();
      renderRail();
    },
    count: () => state.themes.length + " theme(s)",
    newFn: () => newTheme(),
  },
  objects: {
    placeholder: "Search objects…",
    newTitle: "New object",
    items: () => state.objects.map((o) => ({
      id: o.id,
      label: o.name || "(untitled)",
      sub: o.type || "",
      selected: o.id === state.sel.objectId,
    })),
    pick: (id) => {
      state.sel.objectId = id;
      renderObjectList();
      renderObjectForm();
      renderRail();
    },
    count: () => state.objects.length + " object(s)",
    newFn: () => newObject(),
  },
};

function renderRail() {
  const cfg = RAIL_TABS[state.tab] || RAIL_TABS.characters;
  const search = $("#charSearch");
  search.placeholder = cfg.placeholder;
  $("#btnNewChar").title = cfg.newTitle;
  const q = (search.value || "").trim().toLowerCase();
  const list = $("#charList");
  list.innerHTML = "";

  const matches = (it) =>
    !q || ((it.label || "").toLowerCase().includes(q) || (it.sub || "").toLowerCase().includes(q));

  const makeItem = (it) => {
    const li = document.createElement("li");
    li.dataset.id = it.id;
    li.classList.toggle("selected", !!it.selected);
    li.innerHTML =
      '<span class="swatch"></span><span class="cname">' + esc(it.label) + "</span>" +
      (it.sub ? '<span class="role">' + esc(it.sub) + "</span>" : "");
    li.addEventListener("click", () => cfg.pick(it.id));
    return li;
  };

  if (state.tab === "storyboard") {
    const visible = state.chapters
      .map((c) => ({
        c,
        label: (c.number ? c.number + ". " : "") + (c.title || "(untitled)"),
        sub: c.status || "",
      }))
      .filter(matches);
    for (const act of chapterActs()) {
      const items = visible.filter((it) => chapterAct(it.c) === act);
      if (!items.length) continue;
      const head = document.createElement("li");
      head.className = "rail-group";
      head.textContent = actLabel(act);
      list.appendChild(head);
      for (const it of items) {
        list.appendChild(makeItem({ id: it.c.id, label: it.label, sub: it.sub, selected: false }));
      }
    }
    if (!visible.length && state.chapters.length) {
      const li = document.createElement("li");
      li.className = "hint";
      li.textContent = "No chapters match";
      list.appendChild(li);
    }
  } else {
    for (const it of cfg.items()) {
      if (!matches(it)) continue;
      list.appendChild(makeItem(it));
    }
  }

  const assignedActs = new Set(state.chapters.map((c) => chapterAct(c)).filter((a) => a > 0));
  const unassigned = state.chapters.filter((c) => chapterAct(c) === 0).length;
  let foot = state.chapters.length + " chapter(s)";
  if (assignedActs.size) foot += " · " + assignedActs.size + " act(s)";
  if (unassigned) foot += " · " + unassigned + " unassigned";
  $("#railFoot").textContent = state.tab === "storyboard" ? foot : cfg.count();
  updateAttachmentBadges();
}

// ------------------------------------------------------- character form ----

function fieldEl(def, item, onAi) {
  const wrap = document.createElement("div");
  wrap.className = "field";
  const label = document.createElement("label");
  label.textContent = def.label;
  wrap.appendChild(label);

  const row = document.createElement("div");
  row.className = "field-row";

  let input;
  if (def.type === "select") {
    input = document.createElement("select");
    input.name = def.k;
    for (const opt of def.options) {
      const o = document.createElement("option");
      o.value = opt; o.textContent = opt;
      input.appendChild(o);
    }
    input.value = item[def.k] || def.options[0];
  } else if (def.type === "textarea") {
    input = document.createElement("textarea");
    input.name = def.k;
    input.rows = 3;
    input.value = item[def.k] || "";
    if (def.placeholder) input.placeholder = def.placeholder;
  } else {
    input = document.createElement("input");
    input.type = "text";
    input.name = def.k;
    input.value = item[def.k] || "";
    if (def.placeholder) input.placeholder = def.placeholder;
  }

  input.addEventListener("input", () => {
    item[def.k] = input.value;
    scheduleSave(item.__collection, item);
  });
  // Deliberately no "change" listener: it can fire again during a re-render
  // (and after an async AI draft) and write the pre-draft value back over
  // the field. The input listener above already tracks every keystroke and
  // schedules the save, so the change event adds nothing but this race.

  row.appendChild(input);

  if (def.ai) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mini-btn";
    btn.textContent = "✨";
    btn.title = "Draft this section with the local LLM (uses any text already in the field)";
    btn.addEventListener("click", () => onAi(def.k, btn));
    row.appendChild(btn);
  }

  wrap.appendChild(row);
  return wrap;
}

function chipRow(labelText, allItems, selectedIds, collection) {
  const wrap = document.createElement("div");
  wrap.className = "field";
  const label = document.createElement("label");
  label.textContent = labelText;
  wrap.appendChild(label);
  const row = document.createElement("div");
  row.className = "tag-row";
  if (!allItems.length) {
    const span = document.createElement("span");
    span.className = "hint";
    span.textContent = "(none yet)";
    row.appendChild(span);
  }
  for (const it of allItems) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "tag" + (selectedIds.includes(it.id) ? " on" : "");
    chip.textContent = it.name || "(untitled)";
    chip.addEventListener("click", () => {
      const i = selectedIds.indexOf(it.id);
      if (i >= 0) selectedIds.splice(i, 1); else selectedIds.push(it.id);
      chip.classList.toggle("on");
      scheduleSave(collection, wrap.__item);
    });
    row.appendChild(chip);
  }
  wrap.__row = row;
  wrap.appendChild(row);
  return wrap;
}

function renderCharForm() {
  const form = $("#charForm");
  const empty = $("#charEmpty");
  const delBtn = $("#btnDeleteChar");
  form.innerHTML = "";

  const char = state.characters.find((c) => c.id === state.sel.characterId);
  if (!char) {
    form.classList.add("hidden");
    empty.classList.remove("hidden");
    delBtn.classList.add("hidden");
    return;
  }
    empty.classList.add("hidden");
  form.classList.remove("hidden");
  delBtn.classList.remove("hidden");
  char.__collection = "characters";

  const grid = document.createElement("div");
  grid.className = "field-grid";
  for (const def of CHARACTER_FIELDS) {
    grid.appendChild(fieldEl(def, char, (k, btn) => draftCharacterField(char, k, btn)));
  }
  form.appendChild(grid);
  form.appendChild(attachmentField("characters", char.id));
}

async function newCharacter() {
  try {
    const res = await api("upsert", { collection: "characters", item: { name: "" } });
    state.characters.push(res.item);
    state.sel.characterId = res.item.id;
    renderRail();
    switchTab("characters");
    const nameInput = $("#charForm input[name=name]");
    if (nameInput) nameInput.focus();
  } catch (e) {
    toast("Could not create character: " + e.message, true);
  }
}

async function deleteSelectedCharacter() {
  const char = state.characters.find((c) => c.id === state.sel.characterId);
  if (!char) return;
  if (!confirm("Delete character \"" + (char.name || "(untitled)") + "\"? This cannot be undone.")) return;
  await deleteItem("characters", char.id);
  state.sel.characterId = null;
  renderRail();
  renderCharForm();
}

// ----------------------------------------------------------- storyboard ----

const MAX_ACT = 9;
function chapterAct(ch) {
  const a = Number(ch.act);
  return Number.isInteger(a) && a >= 0 ? a : 0;
}
function chapterActs() {
  const acts = [...new Set(state.chapters.map(chapterAct))].filter((a) => a > 0).sort((a, b) => a - b);
  if (state.chapters.some((c) => chapterAct(c) === 0)) acts.push(0);
  return acts;
}
function actLabel(act) {
  return act === 0 ? "Unassigned" : "Act " + act;
}
function chapterActOptions() {
  const highest = state.chapters.reduce((m, c) => Math.max(m, chapterAct(c)), 0);
  const max = Math.max(MAX_ACT, highest + 1);
  const opts = [0];
  for (let a = 1; a <= max; a++) opts.push(a);
  return opts;
}

function renderBoard() {
  const board = $("#chapterBoard");
  board.innerHTML = "";
  const chapters = state.chapters; // already in saved order
  $("#boardEmpty").classList.toggle("hidden", chapters.length > 0);

  // Group by act, keeping saved order inside each act. Unassigned goes last.
  const byAct = {};
  for (const ch of chapters) {
    const act = chapterAct(ch);
    (byAct[act] = byAct[act] || []).push(ch);
  }
  const ordered = [];
  for (const act of chapterActs()) for (const ch of byAct[act]) ordered.push(ch);

  let lastAct = null;
  ordered.forEach((ch, idx) => {
    const act = chapterAct(ch);
    if (act !== lastAct) {
      const band = document.createElement("div");
      band.className = "act-band";
      band.innerHTML = '<span class="act-label">' + actLabel(act) + '</span>' +
        '<span class="act-count">' + byAct[act].length + ' chapter' + (byAct[act].length === 1 ? '' : 's') + '</span>';
      board.appendChild(band);
      lastAct = act;
    }
    const card = document.createElement("div");
    card.className = "chapter-card";
    card.draggable = true;
    card.dataset.id = ch.id;
    card.tabIndex = 0;

    const dots = ABDCE.map((f) => {
      const filled = !!(ch[f.k] && String(ch[f.k]).trim());
      return '<span class="dot' + (filled ? " filled" : "") + (f.letter === "C" ? " climax" : "") + '" title="' +
        esc(f.letter + " — " + f.label) + '">' + f.letter + "</span>";
    }).join("");

    const words = wordCount(ch.body);
    const color = ch.color || CARD_COLORS[idx % CARD_COLORS.length];
    card.innerHTML =
      '<div class="card-top">' +
        '<span class="card-num">' + esc(ch.number != null && ch.number !== "" ? ch.number : idx + 1) + "</span>" +
        '<span class="status-pill ' + esc(ch.status || "planned") + '">' + esc(ch.status || "planned") + "</span>" +
        '<span class="card-color" style="background:' + esc(color) + '"></span>' +
      "</div>" +
      "<h3>" + esc(ch.title || "(untitled chapter)") + "</h3>" +
      '<div class="abdce-dots">' + dots + "</div>" +
      '<div class="card-words">' + words + ' word' + (words === 1 ? "" : "s") + "</div>";

    // drag & drop
    card.addEventListener("dragstart", (e) => {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", ch.id);
      card.classList.add("dragging");
      dragMoved = false;
    });
    card.addEventListener("dragend", () => {
      card.classList.remove("dragging");
      $$(".chapter-card", board).forEach((c) => c.classList.remove("drag-over"));
      if (dragMoved) commitBoardOrder();
    });
    card.addEventListener("click", () => {
      if (suppressClickUntil > Date.now()) return;
      openChapterModal(ch.id);
    });
    card.addEventListener("keydown", (e) => {
      if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        moveChapterByKeyboard(ch.id, e.key === "ArrowLeft" ? -1 : 1);
      } else if (e.key === "Enter") {
        openChapterModal(ch.id);
      }
    });

    board.appendChild(card);
  });
}

let dragMoved = false;
let suppressClickUntil = 0;

function getDragAfterElement(container, x, y) {
  const els = $$(".chapter-card:not(.dragging)", container);
  let closest = { offset: Infinity, el: null };
  for (const el of els) {
    const box = el.getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    const dist = Math.hypot(x - cx, y - cy);
    if (dist < closest.offset) closest = { offset: dist, el };
  }
  return closest.el;
}

function commitBoardOrder() {
  const board = $("#chapterBoard");
  const order = $$(".chapter-card", board).map((el) => el.dataset.id);
  dragMoved = true;
  suppressClickUntil = Date.now() + 250;
  // reorder local state
  const byId = Object.fromEntries(state.chapters.map((c) => [c.id, c]));
  state.chapters = order.map((id) => byId[id]).filter(Boolean);
  renderBoard();
  renderRail();
  api("reorder", { collection: "chapters", order }).catch((e) =>
    toast("Reorder failed: " + e.message, true));
}

function moveChapterByKeyboard(id, dir) {
  const arr = state.chapters;
  const i = arr.findIndex((c) => c.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= arr.length) return;
  const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
  renderBoard();
  renderRail();
  const card = $('.chapter-card[data-id="' + id + '"]');
  if (card) card.focus();
  api("reorder", { collection: "chapters", order: arr.map((c) => c.id) }).catch(() => {});
}

let openChapterId = null;

function openChapterModal(id) {
  openChapterId = id;
  const ch = state.chapters.find((c) => c.id === id);
  if (!ch) return;
  ch.__collection = "chapters";
  $("#chapterModal").classList.remove("hidden");
  renderChapterModal();
}

function renderChapterModal() {
  const ch = state.chapters.find((c) => c.id === openChapterId);
  if (!ch) return;
  const form = $("#chapterForm");
  form.innerHTML = "";

  $("#chapterModalTitle").textContent =
    (ch.number != null && ch.number !== "" ? "Chapter " + ch.number : "Chapter") +
    (ch.title ? " — " + ch.title : "");
  const pill = $("#chapterStatus");
  pill.textContent = ch.status || "planned";
  pill.className = "status-pill " + (ch.status || "planned");

  // top row: number / title / status / color
  const top = document.createElement("div");
  top.className = "field-grid";
  top.appendChild(fieldEl({ k: "number", label: "Chapter #", type: "text" }, ch, null));
  top.appendChild(fieldEl({ k: "title", label: "Title", type: "text" }, ch, null));
  form.appendChild(top);

  const meta = document.createElement("div");
  meta.className = "field-grid";

  const statusField = document.createElement("div");
  statusField.className = "field";
  statusField.innerHTML = "<label>Status</label>";
  const statusSel = document.createElement("select");
  for (const s of CHAPTER_STATUSES) {
    const o = document.createElement("option");
    o.value = s; o.textContent = s;
    statusSel.appendChild(o);
  }
  statusSel.value = ch.status || "planned";
  statusSel.addEventListener("change", () => {
    ch.status = statusSel.value;
    scheduleSave("chapters", ch);
    renderBoard();
  });
  statusField.appendChild(statusSel);
  meta.appendChild(statusField);

  const actField = document.createElement("div");
  actField.className = "field";
  actField.innerHTML = "<label>Act</label>";
  const actSel = document.createElement("select");
  for (const a of chapterActOptions()) {
    const o = document.createElement("option");
    o.value = String(a);
    o.textContent = a === 0 ? "Unassigned" : "Act " + a;
    actSel.appendChild(o);
  }
  actSel.value = String(chapterAct(ch));
  actSel.addEventListener("change", () => {
    ch.act = Number(actSel.value);
    scheduleSave("chapters", ch);
    renderBoard();
    renderRail();
  });
  actField.appendChild(actSel);
  meta.appendChild(actField);

  const colorField = document.createElement("div");
  colorField.className = "field";
  colorField.innerHTML = "<label>Card color</label>";
  const colorRow = document.createElement("div");
  colorRow.className = "tag-row";
  for (const color of CARD_COLORS) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "tag" + ((ch.color || "") === color ? " on" : "");
    chip.style.background = color;
    chip.style.color = "#fff";
    chip.style.minWidth = "34px";
    chip.addEventListener("click", () => {
      ch.color = color;
      scheduleSave("chapters", ch);
      renderBoard();
      renderChapterModal();
    });
    colorRow.appendChild(chip);
  }
  colorField.appendChild(colorRow);
  meta.appendChild(colorField);
  form.appendChild(meta);

  // ABDCE fields
  const grid = document.createElement("div");
  grid.className = "field-grid";
  for (const f of ABDCE) {
    const def = { k: f.k, label: f.letter + " — " + f.label, type: "textarea", ai: true };
    grid.appendChild(fieldEl(def, ch, (k, btn) => draftChapterField(ch, k, btn)));
  }
  form.appendChild(grid);

  // Raw chapter prose that hasn't been processed into the world yet. Sits
  // under the structured beats so the two can be told apart.
  const bodyField = fieldEl({
    k: "body",
    label: "Body — unprocessed writing",
    type: "textarea",
    placeholder: "Write or paste the raw chapter body here…",
  }, ch, null);
  bodyField.classList.add("chapter-body-field");
  const bodyCount = document.createElement("div");
  bodyCount.className = "field-hint";
  const bodyText = bodyField.querySelector("textarea");
  const updateBodyCount = () => {
    bodyCount.textContent = "Words: " + wordCount(bodyText.value);
  };
  bodyText.addEventListener("input", updateBodyCount);
  updateBodyCount();
  bodyField.appendChild(bodyCount);
  form.appendChild(bodyField);

  // notes
  form.appendChild(fieldEl({ k: "notes", label: "Notes", type: "textarea" }, ch, null));

  // tags: characters / places / themes
  ch.tags = ch.tags || {};
  for (const key of ["characters", "places", "themes"]) {
    ch.tags[key] = ch.tags[key] || [];
    const items = state[key];
    const rowWrap = chipRow("Links: " + key, items, ch.tags[key], "chapters");
    rowWrap.__item = ch;
    form.appendChild(rowWrap);
  }
  form.appendChild(attachmentField("chapters", ch.id));
}

function closeChapterModal() {
  $("#chapterModal").classList.add("hidden");
  openChapterId = null;
  renderBoard();
}

async function newChapter() {
  try {
    const res = await api("upsert", {
      collection: "chapters",
      item: {
        title: "",
        status: "planned",
        number: state.chapters.length + 1,
        body: "",
        act: 0,
      },
    });
    state.chapters.push(res.item);
    renderBoard();
    renderRail();
    openChapterModal(res.item.id);
  } catch (e) {
    toast("Could not create chapter: " + e.message, true);
  }
}

// -------------------------------------------------------------- places ----

function renderPlaceList() {
  const list = $("#placeList");
  list.innerHTML = "";
  for (const p of state.places) {
    const li = document.createElement("li");
    li.classList.toggle("selected", p.id === state.sel.placeId);
    li.innerHTML = esc(p.name || "(untitled)") +
      (p.type ? '<span class="el-type">' + esc(p.type) + "</span>" : "");
    li.addEventListener("click", () => {
      state.sel.placeId = p.id;
      renderPlaceList();
      renderPlaceForm();
    });
    list.appendChild(li);
  }
  if (!state.places.length) {
    const li = document.createElement("li");
    li.className = "hint";
    li.textContent = "No places yet.";
    list.appendChild(li);
  }
}

function renderPlaceForm() {
  const form = $("#placeForm");
  form.innerHTML = "";
  const place = state.places.find((p) => p.id === state.sel.placeId);
  if (!place) { form.classList.add("hidden"); return; }
  form.classList.remove("hidden");
  place.__collection = "places";

  const grid = document.createElement("div");
  grid.className = "field-grid";
  for (const def of PLACE_FIELDS) {
    grid.appendChild(fieldEl(def, place, (k, btn) => draftPlaceField(place, k, btn)));
  }
  form.appendChild(grid);

  place.tags = place.tags || {};
  place.tags.characters = place.tags.characters || [];
  place.tags.themes = place.tags.themes || [];
  const cRow = chipRow("Related characters", state.characters, place.tags.characters, "places");
  cRow.__item = place;
  form.appendChild(cRow);
  const tRow = chipRow("Related themes", state.themes, place.tags.themes, "places");
  tRow.__item = place;
  form.appendChild(tRow);
  form.appendChild(attachmentField("places", place.id));
}

async function newPlace() {
  try {
    const res = await api("upsert", { collection: "places", item: { name: "" } });
    state.places.push(res.item);
    state.sel.placeId = res.item.id;
    renderPlaceList();
    renderPlaceForm();
    renderRail();
  } catch (e) {
    toast("Could not create place: " + e.message, true);
  }
}

// -------------------------------------------------------------- themes ----

function renderThemeList() {
  const list = $("#themeList");
  list.innerHTML = "";
  for (const t of state.themes) {
    const li = document.createElement("li");
    li.classList.toggle("selected", t.id === state.sel.themeId);
    li.innerHTML = esc(t.name || "(untitled)") +
      (t.category ? '<span class="el-type">' + esc(t.category) + "</span>" : "");
    li.addEventListener("click", () => {
      state.sel.themeId = t.id;
      renderThemeList();
      renderThemeForm();
    });
    list.appendChild(li);
  }
  if (!state.themes.length) {
    const li = document.createElement("li");
    li.className = "hint";
    li.textContent = "No themes yet.";
    list.appendChild(li);
  }
}

function renderThemeForm() {
  const form = $("#themeForm");
  form.innerHTML = "";
  const theme = state.themes.find((t) => t.id === state.sel.themeId);
  if (!theme) { form.classList.add("hidden"); return; }
  form.classList.remove("hidden");
  theme.__collection = "themes";

  const grid = document.createElement("div");
  grid.className = "field-grid";
  for (const def of THEME_FIELDS) {
    grid.appendChild(fieldEl(def, theme, (k, btn) => draftThemeField(theme, k, btn)));
  }
  form.appendChild(grid);

  theme.tags = theme.tags || {};
  theme.tags.characters = theme.tags.characters || [];
  theme.tags.places = theme.tags.places || [];
  const cRow = chipRow("Appears in characters", state.characters, theme.tags.characters, "themes");
  cRow.__item = theme;
  form.appendChild(cRow);
  const pRow = chipRow("Appears in places", state.places, theme.tags.places, "themes");
  pRow.__item = theme;
  form.appendChild(pRow);
  form.appendChild(attachmentField("themes", theme.id));
}

async function newTheme() {
  try {
    const res = await api("upsert", { collection: "themes", item: { name: "", category: THEME_CATEGORIES[0] } });
    state.themes.push(res.item);
    state.sel.themeId = res.item.id;
    renderThemeList();
    renderThemeForm();
    renderRail();
  } catch (e) {
    toast("Could not create theme: " + e.message, true);
  }
}

// -------------------------------------------------------------- objects ----

function renderObjectList() {
  const list = $("#objectList");
  list.innerHTML = "";
  for (const o of state.objects) {
    const li = document.createElement("li");
    li.classList.toggle("selected", o.id === state.sel.objectId);
    li.innerHTML = esc(o.name || "(untitled)") +
      (o.type ? '<span class="el-type">' + esc(o.type) + "</span>" : "");
    li.addEventListener("click", () => {
      state.sel.objectId = o.id;
      renderObjectList();
      renderObjectForm();
    });
    list.appendChild(li);
  }
  if (!state.objects.length) {
    const li = document.createElement("li");
    li.className = "hint";
    li.textContent = "No objects yet.";
    list.appendChild(li);
  }
}

function renderObjectForm() {
  const form = $("#objectForm");
  form.innerHTML = "";
  const obj = state.objects.find((o) => o.id === state.sel.objectId);
  if (!obj) { form.classList.add("hidden"); return; }
  form.classList.remove("hidden");
  obj.__collection = "objects";

  const grid = document.createElement("div");
  grid.className = "field-grid";
  for (const def of OBJECT_FIELDS) {
    grid.appendChild(fieldEl(def, obj, (k, btn) => draftObjectField(obj, k, btn)));
  }
  form.appendChild(grid);

  obj.tags = obj.tags || {};
  obj.tags.characters = obj.tags.characters || [];
  const cRow = chipRow("Associated characters", state.characters, obj.tags.characters, "objects");
  cRow.__item = obj;
  form.appendChild(cRow);
  form.appendChild(attachmentField("objects", obj.id));
}

async function draftObjectField(obj, fieldKey, btn) {
  obj.__collection = "objects";
  await draftGenericField(obj, fieldKey, OBJECT_FIELDS, btn, "object");
  renderObjectForm();
}

async function newObject() {
  try {
    const res = await api("upsert", { collection: "objects", item: { name: "", type: OBJECT_TYPES[0] } });
    state.objects.push(res.item);
    state.sel.objectId = res.item.id;
    renderObjectList();
    renderObjectForm();
    renderRail();
  } catch (e) {
    toast("Could not create object: " + e.message, true);
  }
}

// -------------------------------------------------------------- projects ----

// Each project is a separate database: server-side JSON collections under
// data/projects/<pid>/ plus a per-project IndexedDB media store. "Loading" a
// project fetches its state and opens its media store; "unloading" happens
// implicitly when another project is loaded or the window closes.

function projectNameOf(pid) {
  const p = state.projects.find((x) => x.id === pid);
  return (p && p.name) || pid;
}

function updateDocTitle() {
  const name = projectNameOf(currentProject);
  document.title = (name && name !== "Main project" ? name + " — " : "") + "Fiction Studio";
}

function renderProjectSelect() {
  const sel = $("#projectSelect");
  if (!sel) return;
  sel.innerHTML = "";
  for (const p of state.projects) {
    const o = document.createElement("option");
    o.value = p.id;
    o.textContent = p.name || p.id;
    if (p.id === currentProject) o.selected = true;
    sel.appendChild(o);
  }
}

function revokeAllObjectUrls() {
  for (const set of containerUrls.values()) {
    for (const u of set) URL.revokeObjectURL(u);
  }
  containerUrls.clear();
}

async function loadProject(pid) {
  let res = await api("state?project=" + encodeURIComponent(pid));
  if (!(res.projects || []).some((p) => p.id === pid)) {
    // This project no longer exists (deleted from another window) — fall
    // back to the first project that does.
    pid = res.projects && res.projects.length ? res.projects[0].id : "default";
    res = await api("state?project=" + encodeURIComponent(pid));
  }
  currentProject = pid;
  try { localStorage.setItem("fictiontools.project", pid); } catch (e) {}
  applyProjectState(res);
  await openMediaDbFor(pid);
}

async function switchProject(pid) {
  if (pid === currentProject) return;
  if (habit.active) pauseHabit(Date.now());
  flushHabitNow();
  revokeAllObjectUrls();
  await loadProject(pid);
  toast("Loaded project: " + projectNameOf(pid));
}

function applyProjectState(res) {
  state.characters = res.collections.characters || [];
  state.places = res.collections.places || [];
  state.themes = res.collections.themes || [];
  state.chapters = res.collections.chapters || [];
  state.objects = res.collections.objects || [];
  state.reports = res.collections.reports || [];
  state.habits = res.collections.habits || [];
  state.settings = res.settings || state.settings;
  state.projects = res.projects || [];
  state.sel = { characterId: null, placeId: null, themeId: null, objectId: null };
  openChapterId = null;
  currentReportText = "";
  $("#chapterModal").classList.add("hidden");
  $("#reportView").textContent =
    "Generate a report to see it here. The report is built from every component: chapters (ABDCE), characters, places, themes and objects.";
  renderProjectSelect();
  renderRail();
  renderBoard();
  renderPlaceList();
  renderThemeList();
  renderObjectList();
  renderCharForm();
  renderReportSelect();
  setThemeAttr(state.settings.theme);
  updateAttachmentBadges();
  updateDocTitle();
  resetHabitTracker();
  $("#saveState").textContent = "";
}

async function createProject() {
  const name = prompt("Name for the new project:", "");
  if (name === null) return;
  try {
    const res = await api("projects", { action: "create", name: name.trim() });
    await loadProject(res.project.id);
    toast("Project created: " + res.project.name);
  } catch (e) {
    toast("Could not create project: " + e.message, true);
  }
}

async function renameProject() {
  const cur = projectNameOf(currentProject);
  const name = prompt("Rename project:", cur);
  if (name === null) return;
  const trimmed = name.trim();
  if (!trimmed || trimmed === cur) return;
  try {
    await api("projects", { action: "rename", id: currentProject, name: trimmed });
    const res = await api("projects");
    state.projects = res.projects || [];
    renderProjectSelect();
    updateDocTitle();
    toast("Project renamed");
  } catch (e) {
    toast("Rename failed: " + e.message, true);
  }
}

async function deleteProject() {
  if (state.projects.length <= 1) {
    toast("This is the only project — create another one before deleting it");
    return;
  }
  const doomed = currentProject;
  const doomedDb = mediaDbName(doomed);
  if (!confirm("Delete project \"" + projectNameOf(doomed) + "\" and ALL of its chapters, characters, places, themes, objects, reports and attachments?\n\nThis cannot be undone.")) return;
  try {
    await api("projects", { action: "delete", id: doomed });
    // Drop the project's media store too, then load whatever remains.
    if (mediaDb) { try { await mediaDb.close(); } catch (e) {} mediaDb = null; }
    await new Promise((resolve) => {
      const req = indexedDB.deleteDatabase(doomedDb);
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
    revokeAllObjectUrls();
    await loadProject("default");
    toast("Project deleted");
  } catch (e) {
    toast("Could not delete project: " + e.message, true);
  }
}

// ------------------------------------------------------------ settings ----

function renderSettingsForm() {
  const form = $("#settingsForm");
  form.innerHTML = "";
  const s = state.settings;

  function row(labelText, inputEl) {
    const wrap = document.createElement("div");
    wrap.className = "field";
    const label = document.createElement("label");
    label.textContent = labelText;
    wrap.appendChild(label);
    wrap.appendChild(inputEl);
    return wrap;
  }

  const portInput = document.createElement("input");
  portInput.type = "number";
  portInput.value = s.lmstudio_port || 1234;
  portInput.min = 1;

  // color theme presets — apply immediately on click
  const themeField = document.createElement("div");
  themeField.className = "field";
  const themeLabel = document.createElement("label");
  themeLabel.textContent = "Color theme";
  themeField.appendChild(themeLabel);
  const themeRow = document.createElement("div");
  themeRow.className = "tag-row";
  for (const preset of THEME_PRESETS) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "tag" + ((s.theme || "parchment") === preset.id ? " on" : "");
    chip.innerHTML =
      '<span class="swatch-dot" style="background:' + preset.bg + '"></span>' +
      '<span class="swatch-dot" style="background:' + preset.accent + '"></span> ' +
      esc(preset.name);
    chip.addEventListener("click", () => {
      applyTheme(preset.id);
      $$(".tag", themeRow).forEach((t) => t.classList.remove("on"));
      chip.classList.add("on");
    });
    themeRow.appendChild(chip);
  }
  themeField.appendChild(themeRow);
  form.appendChild(themeField);

  const modelInput = document.createElement("input");
  modelInput.type = "text";
  modelInput.value = s.model || "";
  modelInput.placeholder = "(empty = first loaded model; required for remote APIs)";
  const modelList = document.createElement("datalist");
  modelList.id = "modelList";
  modelInput.setAttribute("list", "modelList");
  const apiBaseInput = document.createElement("input");
  apiBaseInput.type = "text";
  apiBaseInput.value = s.api_base_url || "";
  apiBaseInput.placeholder = "empty = local LM Studio — e.g. https://inference-api.nousresearch.com/v1";
  const apiKeyInput = document.createElement("input");
  apiKeyInput.type = "password";
  apiKeyInput.value = s.api_key || "";
  apiKeyInput.placeholder = "API key for the base URL above (e.g. Nous Portal key)";
  form.appendChild(row("LM Studio port (used when API base URL is empty)", portInput));
  form.appendChild(row("Model", modelInput));
  form.appendChild(modelList);
  form.appendChild(row("AI API base URL (empty = local LM Studio)", apiBaseInput));
  form.appendChild(row("AI API key", apiKeyInput));

  const titleInput = document.createElement("input");
  titleInput.type = "text";
  titleInput.value = s.story_title || "";
  titleInput.placeholder = "e.g. the novel's working title";
  form.appendChild(row("Story title (used in AI prompts)", titleInput));

  const premiseInput = document.createElement("textarea");
  premiseInput.rows = 3;
  premiseInput.value = s.premise || "";
  premiseInput.placeholder = "One-paragraph premise — feeds every AI draft";
  form.appendChild(row("Premise", premiseInput));

  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = "primary-btn";
  saveBtn.textContent = "Save settings";
  saveBtn.addEventListener("click", async () => {
    try {
      const res = await api("settings", {
        lmstudio_port: parseInt(portInput.value, 10) || 1234,
        model: modelInput.value.trim(),
        story_title: titleInput.value.trim(),
        premise: premiseInput.value,
        api_base_url: apiBaseInput.value.trim(),
        api_key: apiKeyInput.value.trim(),
      });
      state.settings = res.settings;
      toast("Settings saved");
      refreshModelList();
    } catch (e) {
      toast("Settings save failed: " + e.message, true);
    }
  });
  form.appendChild(saveBtn);

  // export actions
  const exportRow = document.createElement("div");
  exportRow.className = "field";
  exportRow.innerHTML = "<label>Export</label>";
  const btnRow = document.createElement("div");
  btnRow.className = "tag-row";

  const dlBtn = document.createElement("button");
  dlBtn.type = "button";
  dlBtn.className = "ghost-btn";
  dlBtn.textContent = "Download story bible (.md)";
  dlBtn.addEventListener("click", downloadStoryBible);

  const appendBtn = document.createElement("button");
  appendBtn.type = "button";
  appendBtn.className = "ghost-btn";
  appendBtn.textContent = "Append story bible to lmstudio_output.txt";
  appendBtn.addEventListener("click", async () => {
    try {
      const res = await api("appendtextfile", { text: buildStoryBible(), label: "story bible" });
      toast("Appended to " + res.path);
    } catch (e) {
      toast("Append failed: " + e.message, true);
    }
  });

  btnRow.appendChild(dlBtn);
  btnRow.appendChild(appendBtn);
  exportRow.appendChild(btnRow);
  form.appendChild(exportRow);
}

async function refreshModelList() {
  try {
    const res = await api("models?project=" + encodeURIComponent(currentProject));
    const list = $("#modelList");
    if (!list) return;
    list.innerHTML = "";
    for (const m of res.models || []) {
      const o = document.createElement("option");
      o.value = m;
      list.appendChild(o);
    }
  } catch (e) {
    // LM Studio unreachable; leave the list empty
  }
}

// ---------------------------------------------------------- story bible ----

function buildStoryBible() {
  const s = state.settings;
  const lines = [];
  lines.push("# " + (s.story_title || "Untitled story") + " — Story Bible");
  lines.push("_Exported from Fiction Studio " + new Date().toLocaleString() + "_");
  if (s.premise) { lines.push(""); lines.push("## Premise"); lines.push(""); lines.push(s.premise); }

  lines.push(""); lines.push("## Chapters (ABDCE)"); lines.push("");
  state.chapters.forEach((ch, i) => {
    const num = ch.number != null && ch.number !== "" ? ch.number : i + 1;
    lines.push("### Chapter " + num + (ch.title ? ": " + ch.title : "") + " [" + (ch.status || "planned") + "]");
    for (const f of ABDCE) {
      if (ch[f.k] && String(ch[f.k]).trim()) lines.push("- **" + f.letter + " — " + f.label + ":** " + String(ch[f.k]).trim());
    }
    if (ch.body && String(ch.body).trim()) lines.push("- **Body (unprocessed):** " + String(ch.body).trim());
    if (ch.notes) lines.push("- Notes: " + ch.notes);
    lines.push("");
  });

  lines.push("## Characters"); lines.push("");
  for (const c of state.characters) {
    lines.push("### " + (c.name || "(untitled)") + (c.role ? " — " + c.role : ""));
    for (const f of CHARACTER_FIELDS) {
      if (f.k === "name") continue;
      if (c[f.k] && String(c[f.k]).trim()) lines.push("- **" + f.label + ":** " + String(c[f.k]).trim());
    }
    lines.push("");
  }

  lines.push("## Places"); lines.push("");
  for (const p of state.places) {
    lines.push("### " + (p.name || "(untitled)") + (p.type ? " (" + p.type + ")" : ""));
    for (const f of PLACE_FIELDS) {
      if (f.k === "name" || f.k === "type") continue;
      if (p[f.k] && String(p[f.k]).trim()) lines.push("- **" + f.label + ":** " + String(p[f.k]).trim());
    }
    lines.push("");
  }

  lines.push("## Objects"); lines.push("");
  for (const o of state.objects) {
    lines.push("### " + (o.name || "(untitled)") + (o.type ? " (" + o.type + ")" : ""));
    for (const f of OBJECT_FIELDS) {
      if (f.k === "name" || f.k === "type") continue;
      if (o[f.k] && String(o[f.k]).trim()) lines.push("- **" + f.label + ":** " + String(o[f.k]).trim());
    }
    lines.push("");
  }

  lines.push("## Themes"); lines.push("");
  for (const t of state.themes) {
    lines.push("### " + (t.name || "(untitled)") + (t.category ? " [" + t.category + "]" : ""));
    for (const f of THEME_FIELDS) {
      if (f.k === "name" || f.k === "category") continue;
      if (t[f.k] && String(t[f.k]).trim()) lines.push("- **" + f.label + ":** " + String(t[f.k]).trim());
    }
    lines.push("");
  }
  return lines.join("\n");
}

function downloadStoryBible() {
  const blob = new Blob([buildStoryBible()], { type: "text/markdown;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  const title = (state.settings.story_title || "story").replace(/[^\w]+/g, "_");
  a.download = title + "_story_bible.md";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

// ---------------------------------------------------------- compiled chapter bodies
// Bundle each chapter's Body field (the unprocessed prose) into one plain-text
// document, in story-board order. Only body text is included: ABDCE beats,
// notes, and chapter metadata are deliberately excluded.

function buildCompiledBodies() {
  const chapters = state.chapters || [];
  const blocks = [];
  let withBody = 0;
  chapters.forEach((ch, i) => {
    const body = (ch.body || "").trim();
    if (!body) return;
    withBody++;
    const num = ch.number != null && ch.number !== "" ? ch.number : i + 1;
    const title = (ch.title || "").trim();
    blocks.push("Chapter " + num + (title ? ": " + title : ""));
    blocks.push("=".repeat(56));
    blocks.push("");
    blocks.push(body);
    blocks.push("");
  });
  const header = [
    "FICTION STUDIO — COMPILED CHAPTER BODIES",
    "Story: " + (state.settings.story_title || "Untitled story"),
    "Compiled: " + new Date().toLocaleString(),
    "Chapters: " + chapters.length + " total · " + withBody + " with body text",
    "",
    "=".repeat(56),
    "",
  ];
  return { text: header.concat(blocks).join("\n"), total: chapters.length, withBody };
}

function openCompileModal() {
  const { text, total, withBody } = buildCompiledBodies();
  $("#compileSummary").textContent =
    total + " chapter" + (total === 1 ? "" : "s") +
    " · " + withBody + " with body text";
  if (withBody === 0) {
    $("#compileView").textContent =
      "No chapter body text yet. Open a chapter, add text under “Body — unprocessed writing”, then reopen this document.";
    $("#btnDownloadCompile").disabled = true;
    $("#btnCopyCompile").disabled = true;
  } else {
    $("#compileView").textContent = text;
    $("#btnDownloadCompile").disabled = false;
    $("#btnCopyCompile").disabled = false;
  }
  $("#compileModal").classList.remove("hidden");
}

function closeCompileModal() {
  $("#compileModal").classList.add("hidden");
}

function downloadCompiledText() {
  const { text, withBody } = buildCompiledBodies();
  if (!withBody) { toast("Nothing to compile yet"); return; }
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "chapter_bodies_" + new Date().toISOString().slice(0, 10) + ".txt";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  toast("Compiled chapter bodies downloaded as .txt");
}

async function copyCompiledText() {
  const { text, withBody } = buildCompiledBodies();
  if (!withBody) { toast("Nothing to copy"); return; }
  try {
    await navigator.clipboard.writeText(text);
    toast("Compiled chapter bodies copied");
  } catch (e) {
    toast("Clipboard unavailable: " + e.message, true);
  }
}

function openHelpModal() {
  $("#helpModal").classList.remove("hidden");
}

function closeHelpModal() {
  $("#helpModal").classList.add("hidden");
}

// ---------------------------------------------------------- database backup --
// One-click full-database download (every project + settings, API key
// excluded) and restore from that file. Restore replaces the whole database
// after a confirmation.

function backupFilename() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return "fiction-studio-database-" +
    d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) +
    "_" + p(d.getHours()) + p(d.getMinutes()) + ".json";
}

function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

async function downloadDatabaseBackup() {
  try {
    const data = await api("backup/export", null, "GET");
    downloadJson(data, backupFilename());
    const n = (data.projects || []).length;
    toast("Database backup downloaded (" + n + " project" + (n === 1 ? "" : "s") + "). AI API key not included.");
  } catch (e) {
    toast("Backup failed: " + e.message, true);
  }
}

async function restoreDatabaseBackup(file) {
  let backup;
  try {
    backup = JSON.parse(await file.text());
  } catch (e) {
    toast("That file isn't valid JSON", true);
    return;
  }
  const projects = backup && backup.projects;
  if (!backup || backup.app !== "fiction-tools" || !Array.isArray(projects) || !projects.length) {
    toast("That doesn't look like a Fiction Studio database backup", true);
    return;
  }
  const names = projects.map((p) => (p && p.name) || (p && p.id) || "?").join(", ");
  const ok = confirm(
    "Restore this backup?\n\n" +
    projects.length + " project(s): " + names + "\n\n" +
    "This REPLACES the current database. Any unsaved changes in this window will be lost."
  );
  if (!ok) return;
  try {
    await api("backup/restore", { backup });
  } catch (e) {
    toast("Restore failed: " + e.message, true);
    return;
  }
  // Load the project that was current, or the first one in the backup.
  const target = projects.some((p) => p && p.id === currentProject)
    ? currentProject : projects[0].id;
  try { localStorage.setItem("fictiontools.project", target); } catch (e) {}
  await loadProject(target);
  toast("Database restored (" + projects.length + " project" + (projects.length === 1 ? "" : "s") + ")");
}

// ---------------------------------------------------------- story report ----

// Reasoning models need headroom: budget must cover internal reasoning + answer.
const REPORT_DEPTH_TOKENS = { concise: 4000, standard: 8000, indepth: 16000 };

const REPORT_SYSTEM =
  "You are a developmental editor and story analyst. The user will give you a story's " +
  "development material broken into components: chapters (each with an ABDCE structure — " +
  "Action, Background, Development, Climax, Ending), character sketches, places, themes, " +
  "and objects. Produce a comprehensive story development report in Markdown.\n" +
  "Rules: be specific and concrete; base every claim on the material provided; never invent " +
  "facts — if something is missing, unclear or contradictory, say so plainly and raise it as " +
  "a question for the author. Use exactly these section headings:\n" +
  "## Synopsis\n## Plot & Structure (ABDCE)\n## Characters\n## Places & Setting\n" +
  "## Themes\n## Objects\n## Consistency & Continuity\n## Strengths\n" +
  "## Weaknesses & Risks\n## Suggested Next Steps & Questions for the Author";

let currentReportText = "";

function buildReportContext() {
  // The story bible already aggregates every component into one Markdown document.
  // Drop the export stamp line — it's noise for the model.
  return buildStoryBible()
    .split("\n")
    .filter((line) => !line.startsWith("_Exported from"))
    .join("\n");
}

function reportTitle() {
  const base = (state.settings.story_title || "Story report").trim();
  return base + " — " + new Date().toLocaleDateString();
}

async function generateStoryReport(btn) {
  const context = buildReportContext();
  const bodyChars = context.length;
  $("#reportCtxHint").textContent = "Context: " + bodyChars.toLocaleString() + " characters";
  if (bodyChars < 200 &&
      !confirm("There is very little material to report on. Generate anyway?")) return;
  await withBusyButton(btn, async () => {
    try {
      const depth = $("#reportDepth").value || "standard";
      const text = await generate(context, REPORT_DEPTH_TOKENS[depth] || 3500, REPORT_SYSTEM);
      if (!text || !text.trim()) {
        throw new Error("model returned empty content — try a longer report setting");
      }
      currentReportText = text;
      $("#reportView").textContent = text;
      toast("Report generated (" + text.length.toLocaleString() + " characters)");
    } catch (e) {
      toast("Report failed: " + e.message, true);
    }
  });
}

function renderReportSelect() {
  const sel = $("#reportSelect");
  sel.innerHTML = "";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = state.reports.length
    ? "(choose a saved report)" : "(no saved reports yet)";
  sel.appendChild(placeholder);
  const sorted = [...state.reports].sort((a, b) =>
    String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  for (const r of sorted) {
    const o = document.createElement("option");
    o.value = r.id;
    o.textContent = (r.title || "(untitled)") +
      (r.createdAt ? " · " + String(r.createdAt).slice(0, 16).replace("T", " ") : "");
    sel.appendChild(o);
  }
}

async function saveCurrentReport() {
  if (!currentReportText) { toast("Generate or load a report first"); return; }
  try {
    const res = await api("upsert", {
      collection: "reports",
      item: { title: reportTitle(), text: currentReportText },
    });
    const i = state.reports.findIndex((r) => r.id === res.item.id);
    if (i >= 0) state.reports[i] = res.item; else state.reports.push(res.item);
    renderReportSelect();
    $("#reportSelect").value = res.item.id;
    toast("Report saved to library");
  } catch (e) {
    toast("Save failed: " + e.message, true);
  }
}

async function deleteSelectedReport() {
  const sel = $("#reportSelect");
  const id = sel.value;
  if (!id) { toast("Choose a saved report first"); return; }
  const rep = state.reports.find((r) => r.id === id);
  if (!confirm("Delete report \"" + (rep ? rep.title : id) + "\"?")) return;
  try {
    await api("delete", { collection: "reports", id });
    state.reports = state.reports.filter((r) => r.id !== id);
    renderReportSelect();
    if (currentReportText) $("#reportView").textContent = "(deleted — generate or load another report)";
    currentReportText = "";
    toast("Report deleted");
  } catch (e) {
    toast("Delete failed: " + e.message, true);
  }
}

function loadSelectedReport() {
  const id = $("#reportSelect").value;
  const rep = state.reports.find((r) => r.id === id);
  if (!rep) return;
  currentReportText = rep.text || "";
  $("#reportView").textContent = currentReportText;
}

function downloadCurrentReport() {
  if (!currentReportText) { toast("Nothing to download"); return; }
  const blob = new Blob([currentReportText], { type: "text/markdown;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "story_report_" + new Date().toISOString().slice(0, 10) + ".md";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

async function copyCurrentReport() {
  if (!currentReportText) { toast("Nothing to copy"); return; }
  try {
    await navigator.clipboard.writeText(currentReportText);
    toast("Report copied to clipboard");
  } catch (e) {
    toast("Clipboard unavailable: " + e.message, true);
  }
}

async function appendCurrentReport() {
  if (!currentReportText) { toast("Nothing to append"); return; }
  try {
    const res = await api("appendtextfile", { text: currentReportText, label: "story report" });
    toast("Appended to " + res.path);
  } catch (e) {
    toast("Append failed: " + e.message, true);
  }
}

function openReportModal() {
  renderReportSelect();
  $("#reportModal").classList.remove("hidden");
}

function closeReportModal() {
  $("#reportModal").classList.add("hidden");
}

// ------------------------------------------------------------ habit log ---
// One entry per calendar day per project: active foreground time, a cumulative
// story word count, and the word count at the start of the day. The client
// owns the clock; the server only persists the entries.

const HABIT_CONTENT_FIELDS = {
  characters: ["background", "strengths", "weaknesses", "flaws", "quirks", "motivation",
               "appearance", "voice", "relationships", "arc", "notes"],
  places: ["description", "sensory", "history", "storyRole", "notes"],
  themes: ["elements", "tension", "question", "arc", "notes"],
  objects: ["description", "appearance", "significance", "notes"],
  chapters: ["title", "action", "background", "development", "climax", "ending", "body", "notes"],
};

const habit = {
  dayKey: localDateKey(Date.now()),
  active: false,
  lastTick: Date.now(),
  sessionStart: 0,
  totalWords: 0,
  wordsDirty: true,
  lastWordCount: 0,
  lastSavedAt: 0,
  saveTimer: null,
};

const habitExpanded = new Set();
let habitSaveTimer = null;

function localDateKey(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}

function shiftDateKey(dateKey, delta) {
  // Noon avoids the DST edge when shifting whole days.
  const d = new Date(dateKey + "T12:00:00");
  d.setDate(d.getDate() + delta);
  return localDateKey(d.getTime());
}

function countWords(text) {
  const t = String(text == null ? "" : text).trim();
  return t ? t.split(/\s+/).length : 0;
}

function totalProjectWords() {
  let total = 0;
  for (const coll of Object.keys(HABIT_CONTENT_FIELDS)) {
    const items = state[coll] || [];
    const keys = HABIT_CONTENT_FIELDS[coll];
    for (const item of items) {
      for (const k of keys) total += countWords(item[k]);
    }
  }
  return total;
}

function getHabitEntry(dateKey) {
  return state.habits.find((h) => h && h.date === dateKey) || null;
}

function newHabitEntry(dateKey, words) {
  const now = new Date().toISOString();
  return {
    id: dateKey,
    date: dateKey,
    seconds: 0,
    words,
    wordsStart: words,
    sessions: [],
    closed: false,
    createdAt: now,
    updatedAt: now,
  };
}

function ensureTodayHabitEntry() {
  const today = localDateKey(Date.now());
  const existing = getHabitEntry(today);
  if (existing) return existing;
  // Starting a fresh day: baseline the net counter at the current total so
  // text written before the app was opened isn't charged to today.
  const entry = newHabitEntry(today, totalProjectWords());
  state.habits.push(entry);
  scheduleHabitSave(true);
  return entry;
}

function finalizeHabitEntry(entry) {
  if (!entry || entry.closed) return;
  entry.closed = true;
  entry.finalizedAt = new Date().toISOString();
  entry.updatedAt = entry.finalizedAt;
}

function addHabitSeconds(seconds) {
  const e = getHabitEntry(habit.dayKey);
  if (!e) return;
  e.seconds = Math.round(((e.seconds || 0) + seconds) * 10) / 10;
}

function pauseHabit(now) {
  if (!habit.active) return;
  const rest = (now - habit.lastTick) / 1000;
  if (rest > 0) addHabitSeconds(rest);
  habit.lastTick = now;
  const e = getHabitEntry(habit.dayKey);
  if (e && habit.sessionStart) {
    const secs = Math.round((now - habit.sessionStart) / 1000);
    if (secs > 0) {
      e.sessions = e.sessions || [];
      e.sessions.push({
        start: new Date(habit.sessionStart).toISOString(),
        end: new Date(now).toISOString(),
        seconds: secs,
      });
    }
  }
  habit.sessionStart = 0;
  habit.active = false;
}

function rollHabitDay(newKey) {
  const now = Date.now();
  pauseHabit(now);
  const old = getHabitEntry(habit.dayKey);
  if (old && !old.closed) finalizeHabitEntry(old);
  saveHabitEntry(old);
  const entry = newHabitEntry(newKey, totalProjectWords());
  state.habits.push(entry);
  habit.dayKey = newKey;
  habit.lastTick = now;
  habit.sessionStart = now;
  habit.active = document.visibilityState === "visible" && document.hasFocus();
  habit.wordsDirty = true;
  scheduleHabitSave(true);
  renderHabitPane();
}

function resetHabitTracker() {
  habit.active = false;
  habit.sessionStart = 0;
  habit.lastTick = Date.now();
  habit.dayKey = localDateKey(Date.now());
  habit.wordsDirty = true;
  const today = habit.dayKey;
  // If the app was closed across midnight, close the last open day using the
  // snapshot already stored for it (never borrow today's totals).
  const open = state.habits
    .filter((h) => h.date < today && !h.closed)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
  if (open) finalizeHabitEntry(open);
  saveHabitEntry(open);
  ensureTodayHabitEntry();
  renderHabitPane();
}

function syncHabitWordCount() {
  habit.totalWords = totalProjectWords();
  habit.wordsDirty = false;
  habit.lastWordCount = Date.now();
  const e = getHabitEntry(habit.dayKey);
  if (e) e.words = habit.totalWords;
}

function habitNetWords(entry) {
  if (!entry) return null;
  const start = Number(entry.wordsStart != null ? entry.wordsStart : (entry.words || 0));
  return Math.max(0, Number(entry.words || 0) - start);
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.round(seconds || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h) return h + "h " + m + "m";
  if (m) return m + "m " + s + "s";
  return s + "s";
}

function formatClock(seconds) {
  const total = Math.max(0, Math.round(seconds || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h + ":" + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
}

function formatClockTime(value) {
  const d = value instanceof Date ? value : new Date(value);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatLongDate(dateKey) {
  return new Date(dateKey + "T12:00:00")
    .toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}

function formatShortDate(dateKey) {
  return new Date(dateKey + "T12:00:00")
    .toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function renderSessionLines(sessions, live) {
  if (!sessions || !sessions.length) {
    return '<span class="hint">' + (live ? "No session logged yet." : "No sessions logged.") + "</span>";
  }
  const shown = sessions.slice(-5);
  let html = shown.map((s) =>
    '<div class="habit-session-line"><span class="habit-session-time">' +
    formatClockTime(s.start) + " – " + formatClockTime(s.end) +
    '</span> <span class="hint">· ' + formatDuration(s.seconds) + "</span></div>"
  ).join("");
  if (sessions.length > shown.length) {
    html += '<div class="hint">+' + (sessions.length - shown.length) + " earlier session(s)</div>";
  }
  return html;
}

function habitDetailHtml(entry, isToday) {
  if (!entry) return '<div class="habit-detail-line">No entry for this day.</div>';
  const live = isToday && habit.active && habit.sessionStart;
  let html =
    '<div class="habit-detail-line"><strong>' + formatDuration(entry.seconds) +
    "</strong> tracked · <strong>" + habitNetWords(entry).toLocaleString() +
    "</strong> words written</div>";
  if (live) {
    html += '<div class="habit-detail-line">Live session · since ' +
      formatClockTime(habit.sessionStart) + " · " +
      formatDuration((Date.now() - habit.sessionStart) / 1000) + "</div>";
  }
  const sessions = entry.sessions || [];
  if (!sessions.length && !live) {
    html += '<div class="habit-detail-line">No sessions logged.</div>';
  }
  for (const s of sessions) {
    html += '<div class="habit-detail-line">' + formatClockTime(s.start) + " – " +
      formatClockTime(s.end) +
      ' <span class="hint">· ' + formatDuration(s.seconds) + "</span></div>";
  }
  return html;
}

function renderHabitLog() {
  const wrap = $("#habitLog");
  if (!wrap) return;
  const todayKey = localDateKey(Date.now());
  const dates = [];
  for (let i = 0; i < 14; i += 1) dates.push(shiftDateKey(todayKey, -i));
  const entries = dates.map((d) => getHabitEntry(d));
  if (!entries.some(Boolean)) {
    wrap.innerHTML = '<div class="habit-empty">No habit log yet. Keep this window open and focused while you write — time and words will be logged here.</div>';
    return;
  }
  wrap.innerHTML = dates.map((d, i) => {
    const e = entries[i];
    const isToday = i === 0;
    const expanded = habitExpanded.has(d);
    const sessions = e ? (e.sessions || []) : [];
    const sessionCount = sessions.length + (isToday && habit.active && habit.sessionStart ? 1 : 0);
    return '<div class="habit-log-row' + (isToday ? " today" : "") + (expanded ? " expanded" : "") +
      '" data-date="' + d + '">' +
      '<span class="habit-log-day">' + formatShortDate(d) + (isToday ? ' <b>today</b>' : "") + "</span>" +
      '<span class="habit-log-time">' + (e ? formatDuration(e.seconds) : "—") + "</span>" +
      '<span class="habit-log-words">' + (e ? habitNetWords(e).toLocaleString() : "—") + " words</span>" +
      '<span class="habit-log-sessions">' + sessionCount + (sessionCount === 1 ? " session" : " sessions") + "</span>" +
      '<span class="habit-log-chevron">' + (expanded ? "▾" : "▸") + "</span>" +
      "</div>" +
      '<div class="habit-log-detail' + (expanded ? "" : " hidden") + '">' +
      habitDetailHtml(e, isToday) + "</div>";
  }).join("");
}

function renderHabitPane() {
  const now = Date.now();
  if (localDateKey(now) > habit.dayKey) {
    rollHabitDay(localDateKey(now));
    return;
  }
  const todayKey = localDateKey(now);
  const yKey = shiftDateKey(todayKey, -1);
  if (habit.wordsDirty) syncHabitWordCount();
  const today = ensureTodayHabitEntry();
  const yest = getHabitEntry(yKey);

  $("#habitYesterdayDate").textContent = formatLongDate(yKey);
  $("#habitTodayDate").textContent = formatLongDate(todayKey);
  $("#habitYesterdayTime").textContent = yest ? formatDuration(yest.seconds) : "—";
  $("#habitYesterdayWords").textContent = yest ? habitNetWords(yest).toLocaleString() : "—";
  $("#habitYesterdaySessions").innerHTML = yest
    ? renderSessionLines(yest.sessions || [], false)
    : '<span class="hint">No log for yesterday.</span>';

  $("#habitTodayTime").textContent = formatClock(today.seconds);
  $("#habitTodayWords").textContent = habitNetWords(today).toLocaleString();
  let liveText;
  if (habit.active && habit.sessionStart) {
    liveText = "Live session · started " + formatClockTime(habit.sessionStart);
  } else {
    const sessions = today.sessions || [];
    liveText = sessions.length
      ? "Last session ended " + formatClockTime(sessions[sessions.length - 1].end)
      : "No session yet";
  }
  $("#habitTodaySession").textContent = liveText;
  $("#habitStoryTotal").textContent = "Story total: " + habit.totalWords.toLocaleString() + " words";
  renderHabitLog();
}

function scheduleHabitSave(immediate) {
  if (habit.saveTimer) {
    clearTimeout(habit.saveTimer);
    habit.saveTimer = null;
  }
  if (!immediate) {
    habit.saveTimer = setTimeout(() => {
      habit.saveTimer = null;
      flushHabitSave();
    }, 2000);
    return;
  }
  flushHabitSave();
}

function saveHabitEntry(entry) {
  if (!entry) return Promise.resolve();
  entry.updatedAt = new Date().toISOString();
  return api("upsert", { collection: "habits", item: entry })
    .then((res) => {
      if (res && res.item && res.item.updatedAt) entry.updatedAt = res.item.updatedAt;
    })
    .catch(() => { /* the next tick retries */ });
}

function flushHabitSave() {
  const today = localDateKey(Date.now());
  if (today > habit.dayKey) {
    rollHabitDay(today);
    return;
  }
  const e = getHabitEntry(habit.dayKey);
  if (!e) return;
  habit.lastSavedAt = Date.now();
  saveHabitEntry(e);
}

function flushHabitNow() {
  const today = localDateKey(Date.now());
  if (today > habit.dayKey) {
    rollHabitDay(today);
    return;
  }
  syncHabitWordCount();
  if (habit.active) pauseHabit(Date.now());
  flushHabitSave();
}

function habitTick() {
  const now = Date.now();
  const day = localDateKey(now);
  if (day !== habit.dayKey) rollHabitDay(day);

  const active = document.visibilityState === "visible" && document.hasFocus();
  if (active) {
    if (!habit.active) {
      habit.active = true;
      habit.lastTick = now;
      habit.sessionStart = now;
    } else if (now > habit.lastTick) {
      addHabitSeconds((now - habit.lastTick) / 1000);
      habit.lastTick = now;
    }
  } else if (habit.active) {
    pauseHabit(now);
  }

  if (habit.wordsDirty || now - habit.lastWordCount > 60000) syncHabitWordCount();

  const e = getHabitEntry(habit.dayKey);
  if (!e) ensureTodayHabitEntry();
  else if (now - habit.lastSavedAt > 20000) flushHabitSave();

  if ($("#pane-habit").classList.contains("active")) renderHabitPane();
}

// ------------------------------------------------------------------ boot ----

async function boot() {
  // wire tabs
  $$("#tabs .tab").forEach((btn) => btn.addEventListener("click", () => switchTab(btn.dataset.tab)));

  // wire project switcher (load/unload databases)
  $("#projectSelect").addEventListener("change", (e) => switchProject(e.target.value));
  $("#btnNewProject").addEventListener("click", createProject);
  $("#btnRenameProject").addEventListener("click", renameProject);
  $("#btnDeleteProject").addEventListener("click", deleteProject);

  // wire rail (follows the active tab: search, "+ New", list, count)
  $("#charSearch").addEventListener("input", renderRail);
  $("#btnNewChar").addEventListener("click", () => (RAIL_TABS[state.tab] || RAIL_TABS.characters).newFn());

  // wire storyboard
  $("#btnNewChapter").addEventListener("click", newChapter);
  const board = $("#chapterBoard");
  board.addEventListener("dragover", (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const dragging = $(".chapter-card.dragging", board);
    if (!dragging) return;
    dragMoved = true;
    const after = getDragAfterElement(board, e.clientX, e.clientY);
    if (after == null) board.appendChild(dragging);
    else board.insertBefore(dragging, after);
  });
  board.addEventListener("drop", (e) => { e.preventDefault(); commitBoardOrder(); });

  // wire chapter modal
  $("#btnCloseChapter").addEventListener("click", closeChapterModal);
  $(".modal-backdrop", $("#chapterModal")).addEventListener("click", closeChapterModal);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!$("#chapterModal").classList.contains("hidden")) closeChapterModal();
      if (!$("#settingsModal").classList.contains("hidden")) $("#settingsModal").classList.add("hidden");
      if (!$("#reportModal").classList.contains("hidden")) closeReportModal();
      if (!$("#helpModal").classList.contains("hidden")) closeHelpModal();
    }
  });

  // wire characters
  $("#btnDraftChar").addEventListener("click", () => {
    const char = state.characters.find((c) => c.id === state.sel.characterId);
    if (!char) { toast("Select a character first"); return; }
    draftWholeCharacter(char, $("#btnDraftChar"));
  });
  $("#btnDeleteChar").addEventListener("click", deleteSelectedCharacter);

  // wire places / themes / objects
  $("#btnNewPlace").addEventListener("click", newPlace);
  $("#btnNewTheme").addEventListener("click", newTheme);
  $("#btnNewObject").addEventListener("click", newObject);

  // wire settings
  $("#btnSettings").addEventListener("click", () => {
    renderSettingsForm();
    $("#settingsModal").classList.remove("hidden");
    refreshModelList();
  });
  $("#btnCloseSettings").addEventListener("click", () => $("#settingsModal").classList.add("hidden"));
  $(".modal-backdrop", $("#settingsModal")).addEventListener("click", () => $("#settingsModal").classList.add("hidden"));

  // wire database backup / restore
  $("#btnBackup").addEventListener("click", downloadDatabaseBackup);
  $("#btnRestore").addEventListener("click", () => $("#backupFile").click());
  $("#backupFile").addEventListener("change", (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (f) restoreDatabaseBackup(f);
  });

  // wire help
  $("#btnHelp").addEventListener("click", openHelpModal);
  $("#btnCloseHelp").addEventListener("click", closeHelpModal);
  $(".modal-backdrop", $("#helpModal")).addEventListener("click", closeHelpModal);

  // wire story report
  $("#btnReport").addEventListener("click", openReportModal);
  $("#btnGenReport").addEventListener("click", function () { generateStoryReport(this); });
  $("#btnCloseReport").addEventListener("click", closeReportModal);
  $(".modal-backdrop", $("#reportModal")).addEventListener("click", closeReportModal);
  $("#btnSaveReport").addEventListener("click", saveCurrentReport);
  $("#btnDownloadReport").addEventListener("click", downloadCurrentReport);
  $("#btnCopyReport").addEventListener("click", copyCurrentReport);
  $("#btnAppendReport").addEventListener("click", appendCurrentReport);
  $("#btnDeleteReport").addEventListener("click", deleteSelectedReport);
  $("#reportSelect").addEventListener("change", loadSelectedReport);

  // wire compiled chapter bodies
  $("#btnCompileText").addEventListener("click", openCompileModal);
  $("#btnCloseCompile").addEventListener("click", closeCompileModal);
  $(".modal-backdrop", $("#compileModal")).addEventListener("click", closeCompileModal);
  $("#btnDownloadCompile").addEventListener("click", downloadCompiledText);
  $("#btnCopyCompile").addEventListener("click", copyCompiledText);

  // wire habit log: click a day to expand its session detail
  $("#habitLog").addEventListener("click", (e) => {
    const row = e.target.closest(".habit-log-row");
    if (!row) return;
    const d = row.dataset.date;
    if (habitExpanded.has(d)) habitExpanded.delete(d);
    else habitExpanded.add(d);
    renderHabitPane();
  });

  // The habit clock runs for the whole window, not just this tab: time is
  // counted only while the window is visible and focused, and the log is
  // persisted periodically so closing the app doesn't lose the day.
  setInterval(habitTick, 5000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      if (habit.active) pauseHabit(Date.now());
      flushHabitNow();
    } else {
      habit.lastTick = Date.now();
      habitTick();
    }
  });
  window.addEventListener("blur", () => {
    if (habit.active) pauseHabit(Date.now());
    flushHabitNow();
  });
  window.addEventListener("focus", () => {
    habit.lastTick = Date.now();
    habitTick();
  });
  window.addEventListener("pagehide", () => {
    if (habit.active) pauseHabit(Date.now());
    flushHabitNow();
  });

  // load the project this window was last on (loadProject falls back if it
  // was deleted elsewhere); applyProjectState renders every pane
  try {
    await loadProject(currentProject);
  } catch (e) {
    toast("Cannot reach the Fiction Studio server: " + e.message, true);
    renderRail();
    renderBoard();
    renderPlaceList();
    renderThemeList();
    renderObjectList();
    renderCharForm();
  }

  switchTab("storyboard");
}

boot();