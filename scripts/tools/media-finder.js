/**
 * PF2e Awesome GM Utilities - Media Finder (ApplicationV2)
 *
 * Strictly GM-only, zero-world-impact cross-module Art & Audio search tool for Foundry VTT v14:
 *  - Indexes opt-in installed modules (enabled OR disabled) and custom folders via FilePicker.browse
 *  - Stores lightweight path metadata strictly in the GM browser's local IndexedDB (0 bytes in world DB, 0 bytes sent to players)
 *  - Loads index into RAM only while open and releases it immediately on close
 *  - Images: instant search + lazy-loaded paged thumbnails, 1-click Set Portrait / Token / Both, drag to Canvas (Tile) or Actor Portrait
 *  - Audio: instant search, private GM preview with scrubber, stoppable socket-synced Play Live (zero world DB writes),
 *    Sound Pad Up Next queueing, 1-click + Playlist, and drag to Sound Pad or Playlists sidebar
 */

import { MODULE_ID, SOCKET_EVENT } from "../constants.js";
import { copyToClipboard, escapeHtml } from "../utils.js";
import { audioController } from "../sound-pad/audio-controller.js";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

export const MEDIA_FINDER_ENABLE_SETTING = "enableMediaFinder";

const MEDIA_FINDER_TEMPLATE = `modules/${MODULE_ID}/templates/media-finder.hbs`;
const DRAG_DATA_TYPE = "Pf2eGmMediaFinder";

// IndexedDB configuration (GM browser local storage only — never written to Foundry world DB)
const IDB_NAME = "pf2e-awesome-gm-media-finder";
const IDB_VERSION = 1;
const IDB_STORE = "sources";

// Supported media extensions (strictly extension-classified during scan; zero file downloads)
const IMAGE_EXTS = new Set(["webp", "png", "jpg", "jpeg", "gif", "avif", "svg", "bmp"]);
const AUDIO_EXTS = new Set(["ogg", "mp3", "wav", "flac", "m4a", "opus", "aac"]);

// Paced BFS scanner guardrails
const SCAN_CONCURRENCY = 3;
const SCAN_YIELD_MS = 10;
const SCAN_MAX_DEPTH = 8;
const SCAN_MAX_FOLDERS_PER_SOURCE = 750;
const SCAN_SKIP_DIRS = new Set([
  "node_modules", ".git", ".github", ".vscode", ".agents",
  "packs", "scripts", "script", "src", "dist", "build",
  "lang", "languages", "styles", "css", "templates", "template",
  "tests", "test", "docs", "types", "__pycache__", "compendium", "compendiums"
]);

const IMAGE_PAGE_SIZE = 48;
const AUDIO_PAGE_SIZE = 60;

export function isMediaFinderEnabled() {
  try {
    return Boolean(game.settings?.get(MODULE_ID, MEDIA_FINDER_ENABLE_SETTING));
  } catch {
    return true;
  }
}

/* ------------------------------------------------------------------------- */
/* Runtime Stylesheet Fallback (Hot-Reload Friendly)                         */
/* ------------------------------------------------------------------------- */

let _stylesheetLoaded = false;

function ensureMediaFinderStylesheet() {
  if (_stylesheetLoaded || typeof document === "undefined") return;
  const href = `modules/${MODULE_ID}/styles/media-finder.css`;
  if (document.querySelector(`link[rel="stylesheet"][href*="${href}"]`)) {
    _stylesheetLoaded = true;
    return;
  }
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  document.head.appendChild(link);
  _stylesheetLoaded = true;
}

/* ------------------------------------------------------------------------- */
/* Pure Helpers: Paths, Media Classification & Search Tokenization           */
/* ------------------------------------------------------------------------- */

function getFilePickerImpl() {
  return foundry.applications?.apps?.FilePicker?.implementation
    ?? foundry.applications?.apps?.FilePicker
    ?? globalThis.FilePicker;
}

function safeDecode(str) {
  if (!str) return "";
  try {
    return decodeURIComponent(str);
  } catch {
    return String(str);
  }
}

function normalizePath(path) {
  const clean = String(path || "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  if (!clean) return "";
  return clean
    .split("/")
    .filter(Boolean)
    .map(safeDecode)
    .join("/");
}

function getBasename(rawPath) {
  const clean = normalizePath(rawPath);
  if (!clean) return "";
  const idx = clean.lastIndexOf("/");
  return idx >= 0 ? clean.slice(idx + 1) : clean;
}

function getExtension(filename) {
  const dot = String(filename || "").lastIndexOf(".");
  if (dot <= 0) return "";
  return filename.slice(dot + 1).toLowerCase();
}

function humanizeFilename(filename) {
  const noExt = String(filename || "").replace(/\.[^/.]+$/, "");
  return noExt
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim() || noExt;
}

function normalizeSearchText(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[_\-/.\\]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function classifyImageSubtype(normPath, filename) {
  const combined = `${normPath}/${filename}`.toLowerCase();
  if (/(^|[\/_\-\s])(tokens?|topdown|top-down|pogs?)([\/_\-\s.]|$)/.test(combined)) return "token";
  if (/(^|[\/_\-\s])(maps?|scenes?|battlemaps?|gridless|gridded)([\/_\-\s.]|$)/.test(combined)) return "map";
  if (/(^|[\/_\-\s])(portraits?|actors?|npcs?|characters?|avatars?|busts?|bestiary|monsters?|creatures?|art)([\/_\-\s.]|$)/.test(combined)) return "portrait";
  return "art";
}

function classifyAudioSubtype(normPath, filename) {
  const combined = `${normPath}/${filename}`.toLowerCase();
  if (/(^|[\/_\-\s])(sfx|effects?|foley|oneshots?|one-shots?|stingers?|ui|spells?|impacts?|weapons?|footsteps?|doors?|vocals?|cries)([\/_\-\s.]|$)/.test(combined)) return "sfx";
  if (/(^|[\/_\-\s])(ambien\w*|weather|rain|wind|storm|forest|tavern|crowd|nature|environment|city|dungeon-ambience|ocean|river|fire|campfire|cave)([\/_\-\s.]|$)/.test(combined)) return "ambience";
  return "music";
}

function formatDuration(seconds) {
  const s = Number(seconds);
  if (!Number.isFinite(s) || s < 0) return "0:00";
  const mins = Math.floor(s / 60);
  const secs = Math.floor(s % 60);
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

function formatBytesEstimate(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getOriginScopeKey() {
  // Scope IndexedDB records to this Foundry host so multiple Foundry servers never collide,
  // while still letting all worlds on the same Foundry server reuse the same scanned module index!
  return typeof location !== "undefined" ? (location.origin || "local") : "local";
}

/* ------------------------------------------------------------------------- */
/* GM-Local IndexedDB Storage Layer (Zero World DB / Player Impact)          */
/* ------------------------------------------------------------------------- */

const _memoryFallbackStore = new Map();
let _idbAvailable = true;

function openMediaDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      _idbAvailable = false;
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: "storeKey" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("IndexedDB open failed"));
    } catch (err) {
      reject(err);
    }
  });
}

function makeStoreKey(sourceId) {
  return `${getOriginScopeKey()}::${sourceId}`;
}

async function idbLoadAllSources() {
  const scopePrefix = `${getOriginScopeKey()}::`;
  if (!_idbAvailable) {
    return Array.from(_memoryFallbackStore.values()).filter((r) => r.storeKey.startsWith(scopePrefix));
  }
  try {
    const db = await openMediaDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const store = tx.objectStore(IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? req.result : [];
        resolve(rows.filter((r) => typeof r?.storeKey === "string" && r.storeKey.startsWith(scopePrefix)));
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    });
  } catch (err) {
    _idbAvailable = false;
    console.warn("PF2e Awesome GM Utilities | Media Finder IndexedDB unavailable, using session cache:", err);
    return Array.from(_memoryFallbackStore.values()).filter((r) => r.storeKey.startsWith(scopePrefix));
  }
}

async function idbPutSource(record) {
  const full = { ...record, storeKey: makeStoreKey(record.id) };
  _memoryFallbackStore.set(full.storeKey, full);
  if (!_idbAvailable) return;
  try {
    const db = await openMediaDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(full);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  } catch (err) {
    _idbAvailable = false;
    console.warn("PF2e Awesome GM Utilities | Media Finder failed writing IndexedDB:", err);
  }
}

async function idbDeleteSource(sourceId) {
  const key = makeStoreKey(sourceId);
  _memoryFallbackStore.delete(key);
  if (!_idbAvailable) return;
  try {
    const db = await openMediaDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  } catch { /* ignore */ }
}

async function idbClearAllSources() {
  const scopePrefix = `${getOriginScopeKey()}::`;
  for (const key of Array.from(_memoryFallbackStore.keys())) {
    if (key.startsWith(scopePrefix)) _memoryFallbackStore.delete(key);
  }
  if (!_idbAvailable) return;
  try {
    const db = await openMediaDb();
    const existing = await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).getAllKeys();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error);
    });
    const toDelete = existing.filter((k) => typeof k === "string" && k.startsWith(scopePrefix));
    if (toDelete.length > 0) {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, "readwrite");
        const store = tx.objectStore(IDB_STORE);
        for (const k of toDelete) store.delete(k);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
    db.close();
  } catch { /* ignore */ }
}

/* ------------------------------------------------------------------------- */
/* Socket-Synced Live Audio Player (Zero World DB Writes, Stoppable)         */
/* ------------------------------------------------------------------------- */

const _liveAudioState = {
  audioEl: null,
  src: "",
  name: "",
  volume: 0.5,
  loop: true,
  playing: false,
  listeners: new Set()
};

function notifyLiveAudioListeners() {
  for (const fn of _liveAudioState.listeners) {
    try { fn(); } catch { /* ignore */ }
  }
}

function getEffectiveClientVolume(baseVol) {
  const v = Math.max(0, Math.min(1, Number(baseVol) || 0));
  if (game.audio?.globalMute) return 0;
  let globalMusic = 1;
  try {
    const raw = game.settings?.get?.("core", "globalPlaylistVolume");
    if (typeof raw === "number" && Number.isFinite(raw)) globalMusic = Math.max(0, Math.min(1, raw));
  } catch { /* ignore */ }
  return Math.max(0, Math.min(1, v * globalMusic));
}

function stopLocalLiveAudioElement() {
  if (_liveAudioState.audioEl) {
    try {
      _liveAudioState.audioEl.pause();
      _liveAudioState.audioEl.removeAttribute("src");
      _liveAudioState.audioEl.load();
    } catch { /* ignore */ }
    _liveAudioState.audioEl = null;
  }
  _liveAudioState.src = "";
  _liveAudioState.name = "";
  _liveAudioState.playing = false;
  notifyLiveAudioListeners();
}

async function startLocalLiveAudioElement({ src, name = "", volume = 0.5, loop = true }) {
  stopLocalLiveAudioElement();
  if (!src) return;

  const audio = new Audio(src);
  audio.preload = "auto";
  audio.loop = Boolean(loop);
  audio.volume = getEffectiveClientVolume(volume);

  _liveAudioState.audioEl = audio;
  _liveAudioState.src = src;
  _liveAudioState.name = name || humanizeFilename(getBasename(src));
  _liveAudioState.volume = Math.max(0, Math.min(1, Number(volume) || 0.5));
  _liveAudioState.loop = Boolean(loop);
  _liveAudioState.playing = true;

  audio.addEventListener("ended", () => {
    if (_liveAudioState.audioEl === audio && !audio.loop) {
      stopLocalLiveAudioElement();
    }
  });
  audio.addEventListener("error", () => {
    if (_liveAudioState.audioEl === audio) {
      stopLocalLiveAudioElement();
    }
  });

  try {
    await audio.play();
  } catch (err) {
    // Autoplay policy on player clients before first click
    console.warn("PF2e Awesome GM Utilities | Media Finder live audio playback blocked/failed:", err);
  }
  notifyLiveAudioListeners();
}

export function stopMediaFinderLiveAudio({ broadcast = true } = {}) {
  const hadLive = Boolean(_liveAudioState.audioEl || _liveAudioState.playing);
  stopLocalLiveAudioElement();
  if (broadcast && hadLive && game.user?.isGM) {
    game.socket?.emit(SOCKET_EVENT, { type: "mediaFinderAudioStop" });
  }
}

async function playMediaFinderLiveAudio({ src, name, volume = 0.5, loop = true }) {
  if (!game.user?.isGM || !src) return;
  const vol = Math.max(0, Math.min(1, Number(volume) || 0.5));
  await startLocalLiveAudioElement({ src, name, volume: vol, loop });
  game.socket?.emit(SOCKET_EVENT, {
    type: "mediaFinderAudioPlay",
    src,
    name: name || "",
    volume: vol,
    loop: Boolean(loop)
  });
}

function updateMediaFinderLiveAudio({ volume = null, loop = null } = {}) {
  if (!game.user?.isGM || !_liveAudioState.audioEl) return;
  const payload = { type: "mediaFinderAudioUpdate" };
  if (volume != null) {
    const v = Math.max(0, Math.min(1, Number(volume) || 0));
    _liveAudioState.volume = v;
    _liveAudioState.audioEl.volume = getEffectiveClientVolume(v);
    payload.volume = v;
  }
  if (loop != null) {
    _liveAudioState.loop = Boolean(loop);
    _liveAudioState.audioEl.loop = Boolean(loop);
    payload.loop = Boolean(loop);
  }
  game.socket?.emit(SOCKET_EVENT, payload);
  notifyLiveAudioListeners();
}

/* ------------------------------------------------------------------------- */
/* Reversible Lifecycle Hooks (Socket, Global Volume, Canvas Tile Drop)      */
/* ------------------------------------------------------------------------- */

let _socketHandler = null;
let _dropCanvasHookId = null;
let _globalVolHookId = null;
let _stopAllHookId = null;
let _activeFinderApp = null;

function resolveNaturalImageSize(src) {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve({ width: 400, height: 400 }), 3500);
    img.onload = () => {
      clearTimeout(timer);
      resolve({
        width: img.naturalWidth || 400,
        height: img.naturalHeight || 400
      });
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve({ width: 400, height: 400 });
    };
    img.src = src;
  });
}

let _lastTileDropSig = "";
let _lastTileDropTs = 0;

function getActiveLevelPatch(docClassName) {
  const levelId = canvas?.level?.id;
  const docCls = levelId && typeof getDocumentClass === "function" ? getDocumentClass(docClassName) : null;
  return docCls?.schema?.fields?.levels ? { levels: [levelId] } : {};
}

function resolveCanvasDropCoords(event) {
  if (typeof canvas?.canvasCoordinatesFromClient === "function") {
    const pt = canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });
    if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) return pt;
  }
  const board = document.getElementById("board");
  if (board && canvas?.stage?.worldTransform?.applyInverse) {
    const rect = board.getBoundingClientRect();
    const pt = canvas.stage.worldTransform.applyInverse({
      x: event.clientX - rect.left,
      y: event.clientY - rect.top
    });
    if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) return pt;
  }
  if (canvas?.mousePosition && Number.isFinite(canvas.mousePosition.x) && Number.isFinite(canvas.mousePosition.y)) {
    return { x: canvas.mousePosition.x, y: canvas.mousePosition.y };
  }
  return { x: 0, y: 0 };
}

async function createCanvasTileFromDrop(canvasObj, dropData) {
  const scene = canvasObj?.scene;
  if (!scene || !dropData?.src) return;

  const now = Date.now();
  const sig = `${dropData.src}:${Math.round(Number(dropData.x) || 0)}:${Math.round(Number(dropData.y) || 0)}`;
  if (sig === _lastTileDropSig && (now - _lastTileDropTs) < 400) return;
  _lastTileDropSig = sig;
  _lastTileDropTs = now;

  const { width: natW, height: natH } = await resolveNaturalImageSize(dropData.src);
  const gridSize = canvasObj.grid?.size || 100;
  // Cap oversized initial drop to a sensible 4x4 grid max while preserving aspect ratio (maps keep native size)
  const maxDim = dropData.subtype === "map" ? Math.max(natW, natH) : Math.max(gridSize * 4, 400);
  let w = natW;
  let h = natH;
  if (dropData.subtype !== "map" && (w > maxDim || h > maxDim)) {
    const scale = maxDim / Math.max(w, h);
    w = Math.max(32, Math.round(w * scale));
    h = Math.max(32, Math.round(h * scale));
  }

  const x = Math.round((Number(dropData.x) || 0) - w / 2);
  const y = Math.round((Number(dropData.y) || 0) - h / 2);
  const elevation = Number(canvasObj?.level?.elevation?.bottom ?? 0);

  try {
    await scene.createEmbeddedDocuments("Tile", [{
      texture: { src: dropData.src },
      width: w,
      height: h,
      x,
      y,
      elevation: Number.isFinite(elevation) ? elevation : 0,
      ...getActiveLevelPatch("Tile")
    }]);
    ui.notifications?.info(`Placed tile "${dropData.name || getBasename(dropData.src)}".`);
  } catch (err) {
    console.error("PF2e Awesome GM Utilities | Media Finder failed creating Tile:", err);
    ui.notifications?.error("Could not place tile on canvas.");
  }
}

export async function clearMediaFinderIndex() {
  await idbClearAllSources();
  if (_activeFinderApp) {
    _activeFinderApp._sourcesMap.clear();
    _activeFinderApp._selectedModuleIds.clear();
    _activeFinderApp._allImages = [];
    _activeFinderApp._allAudio = [];
    _activeFinderApp._estimatedBytes = 0;
    _activeFinderApp._indexLoaded = false;
    _activeFinderApp._sourceFilter = "all";
  }
}

export async function promptClearMediaFinderIndexOnDisable() {
  const records = await idbLoadAllSources();
  if (!records.length) return;

  let bytes = 0;
  let totalFiles = 0;
  for (const src of records) {
    const entries = Array.isArray(src.entries) ? src.entries : [];
    totalFiles += entries.length;
    bytes += 180;
    for (const e of entries) {
      bytes += (e.p?.length || 0) + (e.n?.length || 0) + (e.s?.length || 0) + 48;
    }
  }

  const sizeLabel = formatBytesEstimate(bytes);
  const srcWord = records.length === 1 ? "source" : "sources";
  const choice = await DialogV2.wait({
    window: { title: "Clear Media Finder Cache?" },
    classes: ["pf2e-gm-utility", "pf2e-mf-dialog"],
    content: `<p>Media Finder has <strong>${records.length} ${srcWord}</strong> (${totalFiles} files, ~${escapeHtml(sizeLabel)}) cached in this browser.</p><p>Clear it now, or keep it for other worlds?</p>`,
    buttons: [
      {
        action: "keep",
        label: "Keep Cache",
        default: true,
        callback: () => "keep"
      },
      {
        action: "clear",
        label: "Clear Cache",
        callback: () => "clear"
      }
    ],
    rejectClose: false
  });

  if (choice === "clear") {
    await clearMediaFinderIndex();
    ui.notifications?.info("Media Finder browser cache cleared.");
  }
}

export function setMediaFinderEnabled(enabled) {
  const on = Boolean(enabled);

  // Clean up any existing hooks/listeners first
  if (_socketHandler && game.socket) {
    game.socket.off(SOCKET_EVENT, _socketHandler);
    _socketHandler = null;
  }
  if (_dropCanvasHookId != null) {
    Hooks.off("dropCanvasData", _dropCanvasHookId);
    _dropCanvasHookId = null;
  }
  if (_globalVolHookId != null) {
    Hooks.off("globalPlaylistVolumeChanged", _globalVolHookId);
    _globalVolHookId = null;
  }
  if (_stopAllHookId != null) {
    Hooks.off("pf2eAwesomeGmUtilities.stopAllAudio", _stopAllHookId);
    _stopAllHookId = null;
  }

  if (!on) {
    stopMediaFinderLiveAudio({ broadcast: Boolean(game.user?.isGM) });
    if (_activeFinderApp?.rendered) {
      _activeFinderApp.close();
    }
    return;
  }

  // Socket listener runs for both GM and players so live audio broadcasts stay stoppable & synced
  if (game.socket) {
    _socketHandler = (msg) => {
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "mediaFinderAudioPlay" && msg.src) {
        startLocalLiveAudioElement({
          src: msg.src,
          name: msg.name || "",
          volume: msg.volume ?? 0.5,
          loop: msg.loop !== false
        });
      } else if (msg.type === "mediaFinderAudioStop") {
        stopLocalLiveAudioElement();
      } else if (msg.type === "mediaFinderAudioUpdate" && _liveAudioState.audioEl) {
        if (msg.volume != null) {
          _liveAudioState.volume = Math.max(0, Math.min(1, Number(msg.volume) || 0));
          _liveAudioState.audioEl.volume = getEffectiveClientVolume(_liveAudioState.volume);
        }
        if (msg.loop != null) {
          _liveAudioState.loop = Boolean(msg.loop);
          _liveAudioState.audioEl.loop = Boolean(msg.loop);
        }
        notifyLiveAudioListeners();
      }
    };
    game.socket.on(SOCKET_EVENT, _socketHandler);
  }

  _globalVolHookId = Hooks.on("globalPlaylistVolumeChanged", () => {
    if (_liveAudioState.audioEl) {
      _liveAudioState.audioEl.volume = getEffectiveClientVolume(_liveAudioState.volume);
    }
  });

  // GM-only Canvas Tile drop & Sound Pad Stop All integration
  if (game.user?.isGM) {
    _dropCanvasHookId = Hooks.on("dropCanvasData", (canvasObj, data) => {
      if (data?.type !== DRAG_DATA_TYPE || data?.kind !== "i" || !data?.src) return;
      createCanvasTileFromDrop(canvasObj, data);
      return false;
    });
    _stopAllHookId = Hooks.on("pf2eAwesomeGmUtilities.stopAllAudio", () => {
      stopMediaFinderLiveAudio({ broadcast: true });
    });
  }
}

/* ------------------------------------------------------------------------- */
/* Target Actor / Token Resolution & Art Application                         */
/* ------------------------------------------------------------------------- */

function getAllOpenApps() {
  const out = [];
  if (foundry?.applications?.instances) {
    for (const app of foundry.applications.instances.values()) out.push(app);
  }
  if (ui?.windows) {
    for (const app of Object.values(ui.windows)) out.push(app);
  }
  return out;
}

function resolveArtTarget() {
  // 1. Currently controlled token on active canvas (highest priority)
  const token = canvas?.tokens?.controlled?.[0] || null;
  if (token?.actor) {
    return {
      kind: "token",
      token,
      actor: token.actor,
      name: token.name || token.actor.name || "Token",
      linked: Boolean(token.document?.actorLink)
    };
  }

  // 2. Topmost open Actor sheet
  let bestApp = null;
  let bestZ = -Infinity;
  for (const app of getAllOpenApps()) {
    const actor = app?.actor ?? (app?.document?.documentName === "Actor" ? app.document : null);
    if (!actor) continue;
    const z = Number(app.position?.zIndex ?? app.element?.style?.zIndex ?? 0);
    if (z >= bestZ) {
      bestZ = z;
      bestApp = { app, actor };
    }
  }
  if (bestApp) {
    return {
      kind: "actor",
      token: null,
      actor: bestApp.actor,
      name: bestApp.actor.name || "Actor",
      linked: true
    };
  }
  return null;
}

async function applyImageToTarget(filePath, mode = "both", explicitTarget = null) {
  const target = explicitTarget || resolveArtTarget();
  if (!target?.actor) {
    ui.notifications?.warn("Select a token on the canvas or open an Actor sheet first.");
    return false;
  }

  const wantsPortrait = mode === "portrait" || mode === "both";
  const wantsToken = mode === "token" || mode === "both";

  try {
    if (target.kind === "token" && target.token) {
      const tokDoc = target.token.document;
      if (wantsToken && tokDoc) {
        await tokDoc.update({ "texture.src": filePath });
      }
      if (wantsPortrait) {
        await target.actor.update({ img: filePath });
      }
      // For linked actors (e.g. PCs / named unique NPCs), keep prototype token in sync too
      if (wantsToken && target.linked && target.actor && !target.actor.isToken) {
        await target.actor.update({ "prototypeToken.texture.src": filePath });
      }
    } else {
      const updates = {};
      if (wantsPortrait) updates.img = filePath;
      if (wantsToken) updates["prototypeToken.texture.src"] = filePath;
      if (Object.keys(updates).length > 0) {
        await target.actor.update(updates);
      }
    }

    const modeLabel = mode === "both" ? "portrait & token" : mode;
    ui.notifications?.info(`Updated ${target.name} (${modeLabel}).`);
    return true;
  } catch (err) {
    console.error("PF2e Awesome GM Utilities | Failed applying image to actor/token:", err);
    ui.notifications?.error(`Could not update ${target.name}.`);
    return false;
  }
}

/* ------------------------------------------------------------------------- */
/* Temporary Drag-Only Drop Interception (Actor Portrait & Playlists Sidebar)*/
/* ------------------------------------------------------------------------- */

let _activeDragPayload = null;
let _dragCleanupFn = null;

function findActorForSheetElement(el) {
  if (!(el instanceof HTMLElement)) return null;
  const win = el.closest(".application.sheet, .window-app.sheet");
  if (!win) return null;
  for (const app of getAllOpenApps()) {
    const appEl = app?.element instanceof HTMLElement ? app.element : app?.element?.[0];
    if (appEl === win) {
      const actor = app.actor ?? (app.document?.documentName === "Actor" ? app.document : null);
      if (actor) return actor;
    }
  }
  return null;
}

function findPlaylistForSidebarElement(el) {
  if (!(el instanceof HTMLElement)) return null;
  const sidebar = el.closest("#playlists, .playlists-sidebar, [data-tab='playlists']");
  if (!sidebar) return null;
  const entry = el.closest("[data-entry-id], [data-document-id]");
  const id = entry?.dataset?.entryId || entry?.dataset?.documentId;
  if (!id) return null;
  return game.playlists?.get(id) || null;
}

function beginTrackedMediaDrag(payload, { syncTokenOnPortraitDrop = false } = {}) {
  endTrackedMediaDrag();
  _activeDragPayload = payload;

  const isPortraitDropZone = (target) => {
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(
      target.closest('img[data-edit="img"], .profile-img, .actor-image, .image-container, .sheet-header img.profile, .char-header img')
      && findActorForSheetElement(target)
    );
  };

  const isCanvasDropZone = (target) => {
    if (!canvas?.ready || !canvas?.scene) return false;
    if (!(target instanceof Element)) return false;
    if (target.id === "board" || target.closest("#board")) return true;
    return !target.closest(".application, .window-app, #sidebar, #sidebar-content, #controls, #scene-controls, #navigation, #hotbar, #players");
  };

  const onDragOver = (event) => {
    if (!_activeDragPayload) return;
    const t = event.target;
    if (_activeDragPayload.kind === "i" && (isPortraitDropZone(t) || isCanvasDropZone(t))) {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    } else if (_activeDragPayload.kind === "a" && findPlaylistForSidebarElement(t)) {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    }
  };

  const onDrop = async (event) => {
    const item = _activeDragPayload;
    if (!item) return;
    const t = event.target;

    if (item.kind === "i" && isPortraitDropZone(t)) {
      const actor = findActorForSheetElement(t);
      if (!actor) return;
      event.preventDefault();
      event.stopPropagation();
      endTrackedMediaDrag();
      const target = actor.isToken && actor.token?.object
        ? { kind: "token", token: actor.token.object, actor, name: actor.name, linked: false }
        : { kind: "actor", token: null, actor, name: actor.name, linked: true };
      await applyImageToTarget(item.src, syncTokenOnPortraitDrop ? "both" : "portrait", target);
      return;
    }

    if (item.kind === "i" && isCanvasDropZone(t)) {
      event.preventDefault();
      event.stopPropagation();
      const coords = resolveCanvasDropCoords(event);
      endTrackedMediaDrag();
      await createCanvasTileFromDrop(canvas, { ...item, x: coords.x, y: coords.y });
      return;
    }

    if (item.kind === "a") {
      const playlist = findPlaylistForSidebarElement(t);
      if (!playlist) return;
      event.preventDefault();
      event.stopPropagation();
      endTrackedMediaDrag();
      await addAudioTrackToPlaylist(playlist, item);
    }
  };

  const onDragEnd = () => endTrackedMediaDrag();

  document.addEventListener("dragover", onDragOver, true);
  document.addEventListener("drop", onDrop, true);
  document.addEventListener("dragend", onDragEnd, true);

  _dragCleanupFn = () => {
    document.removeEventListener("dragover", onDragOver, true);
    document.removeEventListener("drop", onDrop, true);
    document.removeEventListener("dragend", onDragEnd, true);
    _activeDragPayload = null;
    _dragCleanupFn = null;
  };
}

function endTrackedMediaDrag() {
  if (_dragCleanupFn) _dragCleanupFn();
}

async function addAudioTrackToPlaylist(playlist, item) {
  if (!playlist || !item?.src) return;
  const existing = playlist.sounds?.find?.((s) => s.path === item.src);
  if (existing) {
    ui.notifications?.info(`"${existing.name}" is already in "${playlist.name}".`);
    return;
  }
  try {
    const repeat = item.subtype !== "sfx";
    await playlist.createEmbeddedDocuments("PlaylistSound", [{
      name: item.name || humanizeFilename(getBasename(item.src)),
      path: item.src,
      repeat,
      volume: audioController.getDefaultVolume()
    }]);
    ui.notifications?.info(`Added "${item.name}" to playlist "${playlist.name}".`);
  } catch (err) {
    console.error("PF2e Awesome GM Utilities | Failed adding track to playlist:", err);
    ui.notifications?.error(`Could not add track to "${playlist.name}".`);
  }
}

async function openAddToPlaylistDialog(item) {
  const playlists = Array.from(game.playlists?.values?.() || [])
    .sort((a, b) => a.name.localeCompare(b.name));

  const optionsHtml = [
    ...playlists.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`),
    `<option value="__new__">+ New Playlist...</option>`
  ].join("");

  const content = `
    <div class="mf-dialog-form">
      <div class="mf-dialog-track">${escapeHtml(item.name)}</div>
      <label class="mf-dialog-field">
        <span>Playlist</span>
        <select name="playlistId" class="mf-input">${optionsHtml}</select>
      </label>
      <label class="mf-dialog-field mf-new-pl-wrap" style="${playlists.length ? "display:none;" : ""}">
        <span>New Playlist Name</span>
        <input type="text" name="newPlaylistName" class="mf-input" value="Media Finder" placeholder="Playlist name..." />
      </label>
    </div>
  `;

  const result = await DialogV2.wait({
    window: { title: "Add Track to Playlist" },
    classes: ["pf2e-gm-utility", "pf2e-mf-dialog"],
    content,
    render: (_ev, dlg) => {
      const root = dlg?.element;
      const sel = root?.querySelector('select[name="playlistId"]');
      const wrap = root?.querySelector(".mf-new-pl-wrap");
      if (sel && wrap) {
        const sync = () => { wrap.style.display = sel.value === "__new__" ? "" : "none"; };
        sel.addEventListener("change", sync);
        sync();
      }
    },
    buttons: [
      {
        action: "add",
        label: "Add",
        default: true,
        callback: (_ev, button, dlg) => {
          const root = button?.form || dlg?.element;
          return {
            action: "add",
            playlistId: root?.querySelector('select[name="playlistId"]')?.value || "__new__",
            newName: root?.querySelector('input[name="newPlaylistName"]')?.value?.trim() || "Media Finder"
          };
        }
      },
      { action: "cancel", label: "Cancel", callback: () => ({ action: "cancel" }) }
    ],
    rejectClose: false
  });

  if (!result || result.action !== "add") return;

  let playlist = null;
  if (result.playlistId === "__new__") {
    playlist = game.playlists?.find((p) => p.name === result.newName)
      || await Playlist.create({ name: result.newName, mode: CONST.PLAYLIST_MODES?.SIMULTANEOUS ?? 0 });
  } else {
    playlist = game.playlists?.get(result.playlistId);
  }
  if (playlist) {
    await addAudioTrackToPlaylist(playlist, item);
  }
}

/* ------------------------------------------------------------------------- */
/* MediaFinderApp (ApplicationV2)                                            */
/* ------------------------------------------------------------------------- */

export class MediaFinderApp extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(options = {}) {
    super(options);

    this._tab = "images"; // "images" | "audio" | "sources"
    this._query = "";
    this._sourceFilter = "all";
    this._imageSubtype = "all"; // "all" | "token" | "portrait" | "art" | "map"
    this._hideMaps = true;
    this._audioSubtype = "all"; // "all" | "music" | "ambience" | "sfx"
    this._syncTokenOnDrop = true;
    this._pageLimit = IMAGE_PAGE_SIZE;

    // Sources tab UI state
    this._moduleSearch = "";
    this._moduleFilter = "all"; // "all" | "disabled" | "indexed"
    this._selectedModuleIds = new Set();

    // In-memory index (loaded on open, explicitly freed on close)
    this._sourcesMap = new Map(); // sourceId -> source record (without holding duplicate copies)
    this._allImages = [];
    this._allAudio = [];
    this._indexLoaded = false;
    this._estimatedBytes = 0;

    // Active scan state
    this._scanning = false;
    this._scanCancelRequested = false;
    this._scanStatus = "";
    this._scanSeq = 0;

    // Private GM audio preview (single shared element)
    this._previewAudio = null;
    this._previewSrc = "";
    this._previewName = "";
    this._previewPlaying = false;
    this._previewVolume = 0.5;
    this._liveLoop = true;
    this._liveVolume = 0.5;

    this._searchDebounce = null;
    this._uiHooks = [];
    this._boundLiveUpdate = () => this._syncAudioDockDom();
  }

  static DEFAULT_OPTIONS = {
    id: "pf2e-media-finder",
    tag: "div",
    classes: ["pf2e-gm-utility", "pf2e-mf-window"],
    window: {
      frame: true,
      title: "PF2E_AWESOME_GM.MediaFinder.Title",
      icon: "fa-solid fa-photo-film",
      resizable: true,
      minimizable: true
    },
    position: {
      width: 780,
      height: 620
    }
  };

  static PARTS = {
    main: {
      template: MEDIA_FINDER_TEMPLATE
    }
  };

  render(options = {}, _legacyOptions = {}) {
    if (!game.user?.isGM) return this;
    if (typeof options === "boolean") options = { force: options };
    ensureMediaFinderStylesheet();
    return super.render(options, _legacyOptions);
  }

  async toggle(opts = {}) {
    if (!game.user?.isGM) return;
    if (this.rendered) {
      await this.close();
    } else {
      await this.open(opts);
    }
  }

  async open(opts = {}) {
    if (!game.user?.isGM) return;
    if (!isMediaFinderEnabled()) {
      ui.notifications?.warn("Media Finder is disabled in Module Settings.");
      return;
    }
    _activeFinderApp = this;
    ensureMediaFinderStylesheet();

    await this._loadIndexFromDb();

    if (opts.tab === "images" || opts.tab === "audio" || opts.tab === "sources") {
      this._tab = opts.tab;
    } else if (this._sourcesMap.size === 0) {
      this._tab = "sources";
    } else if (this._tab === "sources" && this._sourcesMap.size > 0) {
      this._tab = this._allImages.length > 0 ? "images" : "audio";
    }

    this._bindUiHooks();
    _liveAudioState.listeners.add(this._boundLiveUpdate);
    await this.render({ force: true });
  }

  _onClose(options) {
    this._unbindUiHooks();
    _liveAudioState.listeners.delete(this._boundLiveUpdate);
    endTrackedMediaDrag();
    this._stopPreview(true);
    clearTimeout(this._searchDebounce);
    this._searchDebounce = null;
    if (this._scanning) {
      this._scanCancelRequested = true;
      this._scanSeq++;
      this._scanning = false;
    }

    // Release in-memory arrays so closing the window drops RAM usage back to ~0
    this._sourcesMap.clear();
    this._allImages = [];
    this._allAudio = [];
    this._indexLoaded = false;

    super._onClose?.(options);
  }

  _bindUiHooks() {
    if (this._uiHooks.length > 0) return;
    const refreshTarget = () => this._syncTargetBarDom();
    const refreshOnActorClose = (app) => {
      if (app?.actor || app?.document?.documentName === "Actor") {
        // Defer one tick so closed app is removed from ui.windows / foundry.applications.instances
        setTimeout(() => this._syncTargetBarDom(), 0);
      }
    };
    this._uiHooks.push(
      ["controlToken", Hooks.on("controlToken", refreshTarget)],
      ["renderActorSheet", Hooks.on("renderActorSheet", refreshTarget)],
      ["renderActorSheetPF2e", Hooks.on("renderActorSheetPF2e", refreshTarget)],
      ["renderActorSheetV2", Hooks.on("renderActorSheetV2", refreshTarget)],
      ["closeActorSheet", Hooks.on("closeActorSheet", refreshOnActorClose)],
      ["closeActorSheetPF2e", Hooks.on("closeActorSheetPF2e", refreshOnActorClose)],
      ["closeActorSheetV2", Hooks.on("closeActorSheetV2", refreshOnActorClose)],
      ["closeApplicationV2", Hooks.on("closeApplicationV2", refreshOnActorClose)]
    );
  }

  _unbindUiHooks() {
    while (this._uiHooks.length > 0) {
      const [name, id] = this._uiHooks.pop();
      Hooks.off(name, id);
    }
  }

  /* ----------------------------------------------------------------------- */
  /* Index Loading & In-Memory Assembly                                      */
  /* ----------------------------------------------------------------------- */

  async _loadIndexFromDb() {
    const records = await idbLoadAllSources();
    this._sourcesMap.clear();
    this._selectedModuleIds.clear();
    for (const rec of records) {
      this._sourcesMap.set(rec.id, rec);
      if (rec.type === "module" && rec.moduleId) {
        this._selectedModuleIds.add(rec.moduleId);
      }
    }
    this._rebuildMemoryLists();
    this._indexLoaded = true;
  }

  _rebuildMemoryLists() {
    const imgs = [];
    const auds = [];
    let byteEst = 0;

    for (const src of this._sourcesMap.values()) {
      const entries = Array.isArray(src.entries) ? src.entries : [];
      byteEst += 180;
      for (const e of entries) {
        byteEst += (e.p?.length || 0) + (e.n?.length || 0) + (e.s?.length || 0) + 48;
        const item = {
          p: e.p,
          n: e.n,
          f: e.f || "",
          k: e.k,
          c: e.c,
          s: e.s,
          srcId: src.id,
          srcLabel: src.label
        };
        if (e.k === "i") imgs.push(item);
        else if (e.k === "a") auds.push(item);
      }
    }

    imgs.sort((a, b) => a.n.localeCompare(b.n, undefined, { numeric: true, sensitivity: "base" }));
    auds.sort((a, b) => a.n.localeCompare(b.n, undefined, { numeric: true, sensitivity: "base" }));

    this._allImages = imgs;
    this._allAudio = auds;
    this._estimatedBytes = byteEst;
  }

  /* ----------------------------------------------------------------------- */
  /* Paced FilePicker Directory Scanner (Opt-In Sources Only)                */
  /* ----------------------------------------------------------------------- */

  async _scanSingleSource(spec, scanSeq) {
    const FP = getFilePickerImpl();
    if (!FP?.browse) throw new Error("Foundry FilePicker API unavailable.");

    const storage = spec.storage || "data";
    const bucket = storage === "s3" ? String(spec.bucket || "") : "";
    const browseOpts = storage === "s3" && bucket ? { bucket } : {};
    const rootPath = normalizePath(spec.rootPath);

    const queue = [{ path: rootPath, depth: 0 }];
    const visited = new Set([rootPath]);
    const entries = [];
    let imageCount = 0;
    let audioCount = 0;
    let foldersScanned = 0;
    let activeWorkers = 0;

    const moduleSearchPrefix = normalizeSearchText(spec.label);

    const runWorker = async () => {
      while (true) {
        if (this._scanCancelRequested || scanSeq !== this._scanSeq) break;
        if (foldersScanned >= SCAN_MAX_FOLDERS_PER_SOURCE) break;

        const next = queue.shift();
        if (!next) {
          if (activeWorkers === 0) break;
          await new Promise((r) => setTimeout(r, 15));
          continue;
        }

        activeWorkers++;
        try {
          foldersScanned++;
          this._setScanStatusDom(`Scanning "${spec.label}" (${foldersScanned} folders, ${entries.length} files)...`);

          let res = null;
          try {
            res = await FP.browse(storage, next.path, browseOpts);
          } catch {
            continue;
          }
          if (this._scanCancelRequested || scanSeq !== this._scanSeq) break;

          const relFolder = next.path.startsWith(`${rootPath}/`)
            ? next.path.slice(rootPath.length + 1)
            : (next.path === rootPath ? "" : next.path);
          const folderSearch = normalizeSearchText(relFolder);

          if (Array.isArray(res?.files)) {
            for (const rawFile of res.files) {
              const fileStr = String(rawFile || "");
              const base = getBasename(fileStr);
              const ext = getExtension(base);
              if (!ext) continue;

              let kind = null;
              let subtype = "";
              if (IMAGE_EXTS.has(ext)) {
                kind = "i";
                subtype = classifyImageSubtype(relFolder, base);
                imageCount++;
              } else if (AUDIO_EXTS.has(ext)) {
                kind = "a";
                subtype = classifyAudioSubtype(relFolder, base);
                audioCount++;
              } else {
                continue;
              }

              const name = humanizeFilename(base);
              const nameSearch = normalizeSearchText(name);
              const searchHaystack = `${nameSearch} ${folderSearch} ${moduleSearchPrefix}`.trim();

              entries.push({
                p: fileStr,
                n: name,
                f: relFolder,
                k: kind,
                c: subtype,
                s: searchHaystack
              });
            }
          }

          if (next.depth < SCAN_MAX_DEPTH && Array.isArray(res?.dirs)) {
            for (const rawDir of res.dirs) {
              const childPath = normalizePath(rawDir);
              if (!childPath || visited.has(childPath)) continue;
              const seg = getBasename(childPath).toLowerCase();
              if (seg.startsWith(".") || SCAN_SKIP_DIRS.has(seg)) continue;
              visited.add(childPath);
              queue.push({ path: childPath, depth: next.depth + 1 });
            }
          }
        } finally {
          activeWorkers--;
        }

        await new Promise((r) => setTimeout(r, SCAN_YIELD_MS));
      }
    };

    await Promise.all(Array.from({ length: SCAN_CONCURRENCY }, () => runWorker()));

    return {
      id: spec.id,
      type: spec.type,
      moduleId: spec.moduleId || "",
      label: spec.label,
      storage,
      bucket,
      rootPath,
      scannedAt: Date.now(),
      imageCount,
      audioCount,
      fileCount: entries.length,
      entries
    };
  }

  async _scanSourcesList(specs) {
    if (this._scanning || !specs.length) return;
    const seq = ++this._scanSeq;
    this._scanning = true;
    this._scanCancelRequested = false;
    this._scanStatus = `Starting scan (${specs.length} ${specs.length === 1 ? "source" : "sources"})...`;
    await this.render({ force: false });

    let completed = 0;
    try {
      for (const spec of specs) {
        if (this._scanCancelRequested || seq !== this._scanSeq) break;
        const record = await this._scanSingleSource(spec, seq);
        if (this._scanCancelRequested || seq !== this._scanSeq) break;
        this._sourcesMap.set(record.id, record);
        await idbPutSource(record);
        completed++;
      }
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Media Finder scan error:", err);
      ui.notifications?.error(`Scan failed: ${err?.message || err}`);
    } finally {
      if (seq === this._scanSeq) {
        this._scanning = false;
        const wasCanceled = this._scanCancelRequested;
        this._scanCancelRequested = false;
        this._scanStatus = "";
        this._rebuildMemoryLists();
        if (completed > 0 && !wasCanceled) {
          ui.notifications?.info(`Media Finder indexed ${this._allImages.length} images and ${this._allAudio.length} audio files.`);
        }
        if (this.rendered) await this.render({ force: false });
      }
    }
  }

  _setScanStatusDom(text) {
    this._scanStatus = text;
    const el = this.element?.querySelector?.(".mf-scan-status");
    if (el) el.textContent = text;
  }

  /* ----------------------------------------------------------------------- */
  /* Instant Local Search & Ranking                                          */
  /* ----------------------------------------------------------------------- */

  _queryItems(kind) {
    const pool = kind === "i" ? this._allImages : this._allAudio;
    const subtypeFilter = kind === "i" ? this._imageSubtype : this._audioSubtype;
    const srcFilter = this._sourceFilter;
    const rawQ = normalizeSearchText(this._query);
    const tokens = rawQ ? rawQ.split(" ").filter(Boolean) : [];

    const matched = [];
    for (let i = 0; i < pool.length; i++) {
      const it = pool[i];
      if (srcFilter !== "all" && it.srcId !== srcFilter) continue;
      if (kind === "i" && this._hideMaps && it.c === "map") continue;
      if (subtypeFilter !== "all" && it.c !== subtypeFilter) continue;

      if (tokens.length === 0) {
        matched.push({ it, score: 0 });
        continue;
      }

      let ok = true;
      for (let t = 0; t < tokens.length; t++) {
        if (!it.s.includes(tokens[t])) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      // Score filename relevance higher than folder/module path matches
      const nameLower = it.n.toLowerCase();
      let score = 1;
      if (nameLower === rawQ) score = 100;
      else if (nameLower.startsWith(rawQ)) score = 60;
      else if (nameLower.includes(rawQ)) score = 40;
      else if (tokens.every((tk) => nameLower.includes(tk))) score = 25;
      matched.push({ it, score });
    }

    if (tokens.length > 0) {
      matched.sort((a, b) => (b.score - a.score) || a.it.n.localeCompare(b.it.n, undefined, { numeric: true, sensitivity: "base" }));
    }

    const total = matched.length;
    const visible = matched.slice(0, this._pageLimit).map((m) => m.it);
    return { total, visible, remaining: Math.max(0, total - visible.length) };
  }

  /* ----------------------------------------------------------------------- */
  /* Private GM Audio Preview                                                */
  /* ----------------------------------------------------------------------- */

  _ensurePreviewAudio() {
    if (this._previewAudio) return this._previewAudio;
    const audio = new Audio();
    audio.preload = "metadata";
    audio.volume = this._previewVolume;
    audio.addEventListener("timeupdate", () => this._syncAudioDockDom());
    audio.addEventListener("loadedmetadata", () => this._syncAudioDockDom());
    audio.addEventListener("ended", () => {
      this._previewPlaying = false;
      this._syncAudioDockDom();
      this._syncAudioRowsDom();
    });
    audio.addEventListener("error", () => {
      this._previewPlaying = false;
      this._syncAudioDockDom();
      this._syncAudioRowsDom();
    });
    this._previewAudio = audio;
    return audio;
  }

  async _togglePreview(src, name) {
    if (!src) return;
    if (this._previewSrc === src && this._previewAudio) {
      if (this._previewPlaying) {
        this._previewAudio.pause();
        this._previewPlaying = false;
      } else {
        await this._previewAudio.play().catch(() => {});
        this._previewPlaying = !this._previewAudio.paused;
      }
      this._syncAudioDockDom();
      this._syncAudioRowsDom();
      return;
    }

    const audio = this._ensurePreviewAudio();
    this._previewSrc = src;
    this._previewName = name || humanizeFilename(getBasename(src));
    audio.src = src;
    audio.volume = this._previewVolume;
    try {
      await audio.play();
      this._previewPlaying = true;
    } catch (err) {
      this._previewPlaying = false;
      console.warn("PF2e Awesome GM Utilities | Media Finder preview error:", err);
      ui.notifications?.warn(`Could not preview "${this._previewName}".`);
    }
    this._syncAudioDockDom();
    this._syncAudioRowsDom();
  }

  _stopPreview(releaseElement = false) {
    if (this._previewAudio) {
      try {
        this._previewAudio.pause();
        if (releaseElement) {
          this._previewAudio.removeAttribute("src");
          this._previewAudio.load();
        }
      } catch { /* ignore */ }
      if (releaseElement) this._previewAudio = null;
    }
    this._previewSrc = "";
    this._previewName = "";
    this._previewPlaying = false;
    this._syncAudioDockDom();
    this._syncAudioRowsDom();
  }

  /* ----------------------------------------------------------------------- */
  /* Template Context                                                        */
  /* ----------------------------------------------------------------------- */

  _buildInstalledModulesList() {
    const q = normalizeSearchText(this._moduleSearch);
    const list = [];
    for (const mod of game.modules?.values?.() || []) {
      if (!mod?.id || mod.id === MODULE_ID) continue;
      const srcId = `mod:${mod.id}`;
      const indexed = this._sourcesMap.get(srcId) || null;
      const isActive = Boolean(mod.active);
      if (this._moduleFilter === "disabled" && isActive) continue;
      if (this._moduleFilter === "indexed" && !indexed) continue;

      const title = String(mod.title || mod.id);
      if (q && !normalizeSearchText(`${title} ${mod.id}`).includes(q)) continue;

      list.push({
        moduleId: mod.id,
        sourceId: srcId,
        title,
        isActive,
        isSelected: this._selectedModuleIds.has(mod.id),
        isIndexed: Boolean(indexed),
        imageCount: indexed?.imageCount || 0,
        audioCount: indexed?.audioCount || 0,
        fileCount: indexed?.fileCount || 0
      });
    }

    list.sort((a, b) => {
      if (a.isIndexed !== b.isIndexed) return a.isIndexed ? -1 : 1;
      if (a.isSelected !== b.isSelected) return a.isSelected ? -1 : 1;
      return a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
    });
    return list;
  }

  async _prepareContext(_options) {
    if (!this._indexLoaded) {
      await this._loadIndexFromDb();
    }

    const sourcesList = Array.from(this._sourcesMap.values())
      .map((s) => ({
        id: s.id,
        type: s.type,
        label: s.label,
        rootPath: s.rootPath,
        storage: s.storage || "data",
        imageCount: s.imageCount || 0,
        audioCount: s.audioCount || 0,
        fileCount: s.fileCount || 0,
        isSelectedFilter: this._sourceFilter === s.id
      }))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }));

    if (this._sourceFilter !== "all" && !this._sourcesMap.has(this._sourceFilter)) {
      this._sourceFilter = "all";
    }

    const customFolders = sourcesList.filter((s) => s.type === "folder");
    const isImagesTab = this._tab === "images";
    const isAudioTab = this._tab === "audio";
    const isSourcesTab = this._tab === "sources";

    const imageQuery = isImagesTab ? this._queryItems("i") : { total: 0, visible: [], remaining: 0 };
    const audioQuery = isAudioTab ? this._queryItems("a") : { total: 0, visible: [], remaining: 0 };

    const subtypeLabels = {
      token: "Token",
      portrait: "Portrait",
      map: "Map",
      art: "Art",
      music: "Music",
      ambience: "Ambience",
      sfx: "SFX"
    };

    const images = imageQuery.visible.map((it) => ({
      src: it.p,
      name: it.n,
      folder: it.f,
      subtype: it.c,
      subtypeLabel: subtypeLabels[it.c] || "Art",
      sourceLabel: it.srcLabel,
      tooltip: `${it.n}\n${it.p}`
    }));

    const queueEnabled = audioController.isQueueEnabled();
    const audioItems = audioQuery.visible.map((it) => ({
      src: it.p,
      name: it.n,
      folder: it.f,
      subtype: it.c,
      subtypeLabel: subtypeLabels[it.c] || "Music",
      sourceLabel: it.srcLabel,
      isPreviewing: this._previewPlaying && this._previewSrc === it.p,
      isLive: _liveAudioState.playing && _liveAudioState.src === it.p,
      tooltip: `${it.n}\n${it.p}`
    }));

    const target = isImagesTab ? resolveArtTarget() : null;
    const installedModules = isSourcesTab ? this._buildInstalledModulesList() : [];

    return {
      isImagesTab,
      isAudioTab,
      isSourcesTab,
      query: this._query,
      sourcesList,
      hasIndexedSources: sourcesList.length > 0,
      sourceCount: sourcesList.length,
      totalImagesIndexed: this._allImages.length,
      totalAudioIndexed: this._allAudio.length,
      cacheSizeLabel: formatBytesEstimate(this._estimatedBytes),
      idbPersistent: _idbAvailable,

      // Images view
      imgFilterAll: this._imageSubtype === "all",
      imgFilterToken: this._imageSubtype === "token",
      imgFilterPortrait: this._imageSubtype === "portrait",
      imgFilterArt: this._imageSubtype === "art",
      imgFilterMap: this._imageSubtype === "map",
      hideMaps: this._hideMaps,
      images,
      imageMatchTotal: imageQuery.total,
      imageRemaining: imageQuery.remaining,
      hasMoreImages: imageQuery.remaining > 0,
      hasTarget: Boolean(target),
      targetName: target?.name || "",
      targetKindLabel: target?.kind === "token" ? "Selected Token" : "Open Actor Sheet",
      portraitApplyTitle: target ? `Replace ${target.name}'s Portrait` : "Select a token or open an Actor sheet to apply",
      tokenApplyTitle: target ? `Replace ${target.name}'s Token` : "Select a token or open an Actor sheet to apply",
      bothApplyTitle: target ? `Replace ${target.name}'s Portrait & Token` : "Select a token or open an Actor sheet to apply",
      syncTokenOnDrop: this._syncTokenOnDrop,

      // Audio view
      audFilterAll: this._audioSubtype === "all",
      audFilterMusic: this._audioSubtype === "music",
      audFilterAmbience: this._audioSubtype === "ambience",
      audFilterSfx: this._audioSubtype === "sfx",
      audioItems,
      audioMatchTotal: audioQuery.total,
      audioRemaining: audioQuery.remaining,
      hasMoreAudio: audioQuery.remaining > 0,
      queueEnabled,

      // Audio dock (Preview & Live)
      hasPreview: Boolean(this._previewSrc),
      previewName: this._previewName,
      previewPlaying: this._previewPlaying,
      previewVolume: this._previewVolume,
      previewVolPct: Math.round(this._previewVolume * 100),
      hasLiveAudio: _liveAudioState.playing,
      liveAudioName: _liveAudioState.name,
      liveLoop: _liveAudioState.loop,
      liveVolume: _liveAudioState.volume,
      liveVolPct: Math.round(_liveAudioState.volume * 100),

      // Sources tab
      scanning: this._scanning,
      scanStatus: this._scanStatus,
      moduleSearch: this._moduleSearch,
      modFilterAll: this._moduleFilter === "all",
      modFilterDisabled: this._moduleFilter === "disabled",
      modFilterIndexed: this._moduleFilter === "indexed",
      installedModules,
      selectedModuleCount: this._selectedModuleIds.size,
      customFolders,
      hasCustomFolders: customFolders.length > 0
    };
  }

  /* ----------------------------------------------------------------------- */
  /* DOM Event Binding & Surgical Live Sync                                  */
  /* ----------------------------------------------------------------------- */

  _syncTargetBarDom() {
    const el = this.element;
    if (!el) return;
    const nameEl = el.querySelector(".mf-target-name");
    const target = resolveArtTarget();
    if (nameEl) {
      if (target) {
        nameEl.textContent = target.name;
        nameEl.classList.remove("is-empty");
        nameEl.title = target.kind === "token" ? "Selected Token" : "Open Actor Sheet";
      } else {
        nameEl.textContent = "Select a token or open an Actor sheet";
        nameEl.classList.add("is-empty");
        nameEl.title = "Select a token on the canvas or open an Actor sheet";
      }
    }

    const noTargetTip = "Select a token or open an Actor sheet to apply";
    for (const btn of el.querySelectorAll("[data-mf-apply]")) {
      const mode = btn.dataset.mfApply || "both";
      if (target) {
        btn.classList.remove("is-disabled");
        btn.removeAttribute("aria-disabled");
        if (mode === "portrait") btn.title = `Replace ${target.name}'s Portrait`;
        else if (mode === "token") btn.title = `Replace ${target.name}'s Token`;
        else btn.title = `Replace ${target.name}'s Portrait & Token`;
      } else {
        btn.classList.add("is-disabled");
        btn.setAttribute("aria-disabled", "true");
        btn.title = noTargetTip;
      }
    }
  }

  _syncAudioRowsDom() {
    const root = this.element;
    if (!root) return;
    for (const row of root.querySelectorAll(".mf-audio-row")) {
      const src = row.dataset.mfSrc || "";
      const isPrev = this._previewPlaying && this._previewSrc === src;
      const isLive = _liveAudioState.playing && _liveAudioState.src === src;
      row.classList.toggle("is-previewing", isPrev);
      row.classList.toggle("is-live", isLive);
      const prevIcon = row.querySelector("[data-mf-preview] i");
      if (prevIcon) prevIcon.className = isPrev ? "fa-solid fa-pause" : "fa-solid fa-play";
      const liveBtn = row.querySelector("[data-mf-play-live]");
      if (liveBtn) liveBtn.classList.toggle("is-active", isLive);
    }
  }

  _syncAudioDockDom() {
    const root = this.element;
    if (!root) return;

    // Preview dock
    const prevDock = root.querySelector(".mf-preview-dock");
    if (prevDock) {
      prevDock.classList.toggle("is-hidden", !this._previewSrc);
      const nameEl = prevDock.querySelector(".mf-dock-name");
      if (nameEl) nameEl.textContent = this._previewName;
      const playIcon = prevDock.querySelector("[data-mf-prev-toggle] i");
      if (playIcon) playIcon.className = this._previewPlaying ? "fa-solid fa-pause" : "fa-solid fa-play";
      const timeEl = prevDock.querySelector(".mf-dock-time");
      const seekEl = prevDock.querySelector(".mf-dock-seek");
      const cur = this._previewAudio?.currentTime || 0;
      const dur = this._previewAudio?.duration || 0;
      if (timeEl) timeEl.textContent = `${formatDuration(cur)} / ${formatDuration(dur)}`;
      if (seekEl && document.activeElement !== seekEl) {
        seekEl.max = Number.isFinite(dur) && dur > 0 ? String(dur) : "100";
        seekEl.value = Number.isFinite(cur) ? String(cur) : "0";
      }
    }

    // Live broadcast dock
    const liveDock = root.querySelector(".mf-live-dock");
    if (liveDock) {
      liveDock.classList.toggle("is-hidden", !_liveAudioState.playing);
      const nameEl = liveDock.querySelector(".mf-live-name");
      if (nameEl) nameEl.textContent = _liveAudioState.name;
      const loopBtn = liveDock.querySelector("[data-mf-live-loop]");
      if (loopBtn) loopBtn.classList.toggle("is-active", _liveAudioState.loop);
      const volPctEl = liveDock.querySelector(".mf-live-vol-pct");
      if (volPctEl) volPctEl.textContent = `${Math.round(_liveAudioState.volume * 100)}%`;
    }

    this._syncAudioRowsDom();
  }

  _onRender(_context, _options) {
    const root = this.element;
    if (!root) return;

    // Tab switching
    for (const btn of root.querySelectorAll("[data-mf-tab]")) {
      btn.addEventListener("click", () => {
        const nextTab = btn.dataset.mfTab;
        if (nextTab && nextTab !== this._tab) {
          this._tab = nextTab;
          this._pageLimit = nextTab === "images" ? IMAGE_PAGE_SIZE : AUDIO_PAGE_SIZE;
          this.render({ force: false });
        }
      });
    }

    // Main search bar (debounced 75ms, preserves focus/caret cleanly)
    const searchInput = root.querySelector("#mf-search-input");
    if (searchInput) {
      searchInput.addEventListener("input", () => {
        this._query = searchInput.value;
        this._pageLimit = this._tab === "images" ? IMAGE_PAGE_SIZE : AUDIO_PAGE_SIZE;
        clearTimeout(this._searchDebounce);
        this._searchDebounce = setTimeout(() => {
          const caret = searchInput.selectionStart ?? searchInput.value.length;
          this.render({ force: false }).then(() => {
            const el = this.element?.querySelector?.("#mf-search-input");
            if (el) {
              el.focus();
              try { el.setSelectionRange(caret, caret); } catch { /* ignore */ }
            }
          });
        }, 75);
      });
    }

    root.querySelector("#mf-search-clear")?.addEventListener("click", () => {
      this._query = "";
      this._pageLimit = this._tab === "images" ? IMAGE_PAGE_SIZE : AUDIO_PAGE_SIZE;
      this.render({ force: false });
    });

    // Source dropdown filter
    root.querySelector("#mf-source-filter")?.addEventListener("change", (ev) => {
      this._sourceFilter = ev.currentTarget.value || "all";
      this._pageLimit = this._tab === "images" ? IMAGE_PAGE_SIZE : AUDIO_PAGE_SIZE;
      this.render({ force: false });
    });

    // Subtype pills
    for (const pill of root.querySelectorAll("[data-mf-img-sub]")) {
      pill.addEventListener("click", () => {
        const nextSub = pill.dataset.mfImgSub || "all";
        this._imageSubtype = nextSub;
        if (nextSub === "map") this._hideMaps = false;
        this._pageLimit = IMAGE_PAGE_SIZE;
        this.render({ force: false });
      });
    }
    root.querySelector("#mf-hide-maps-cb")?.addEventListener("change", (ev) => {
      this._hideMaps = Boolean(ev.currentTarget.checked);
      if (this._hideMaps && this._imageSubtype === "map") {
        this._imageSubtype = "all";
      }
      this._pageLimit = IMAGE_PAGE_SIZE;
      this.render({ force: false });
    });
    for (const pill of root.querySelectorAll("[data-mf-aud-sub]")) {
      pill.addEventListener("click", () => {
        this._audioSubtype = pill.dataset.mfAudSub || "all";
        this._pageLimit = AUDIO_PAGE_SIZE;
        this.render({ force: false });
      });
    }

    // Load more pagination
    root.querySelector("[data-mf-load-more]")?.addEventListener("click", () => {
      this._pageLimit += this._tab === "images" ? IMAGE_PAGE_SIZE : AUDIO_PAGE_SIZE;
      this.render({ force: false });
    });

    // Sync token on portrait drop toggle
    root.querySelector("#mf-sync-token-cb")?.addEventListener("change", (ev) => {
      this._syncTokenOnDrop = Boolean(ev.currentTarget.checked);
    });

    // Image card actions & drag
    for (const card of root.querySelectorAll(".mf-img-card")) {
      const src = card.dataset.mfSrc || "";
      const name = card.dataset.mfName || "";
      const subtype = card.dataset.mfSubtype || "art";

      card.addEventListener("dragstart", (ev) => {
        const payload = { type: DRAG_DATA_TYPE, kind: "i", src, name, subtype };
        ev.dataTransfer?.setData("text/plain", JSON.stringify(payload));
        if (ev.dataTransfer) {
          ev.dataTransfer.effectAllowed = "copy";
          const imgEl = card.querySelector("img");
          if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
            try { ev.dataTransfer.setDragImage(imgEl, Math.min(48, imgEl.width / 2), Math.min(48, imgEl.height / 2)); } catch { /* ignore */ }
          }
        }
        beginTrackedMediaDrag(payload, { syncTokenOnPortraitDrop: this._syncTokenOnDrop });
      });

      card.querySelector(".mf-img-thumb-wrap")?.addEventListener("click", () => {
        const ImagePopoutCls = foundry.applications?.apps?.ImagePopout ?? globalThis.ImagePopout;
        if (ImagePopoutCls) {
          new ImagePopoutCls({ src, window: { title: name } }).render(true);
        }
      });

      for (const applyBtn of card.querySelectorAll("[data-mf-apply]")) {
        applyBtn.addEventListener("click", async (ev) => {
          ev.stopPropagation();
          if (applyBtn.classList.contains("is-disabled") || !resolveArtTarget()) {
            this._syncTargetBarDom();
            return;
          }
          await applyImageToTarget(src, applyBtn.dataset.mfApply || "both");
        });
      }

      card.querySelector("[data-mf-copy]")?.addEventListener("click", async (ev) => {
        ev.stopPropagation();
        await copyToClipboard(src);
        ui.notifications?.info(`Copied path: ${src}`);
      });
    }

    // Audio row actions & drag
    for (const row of root.querySelectorAll(".mf-audio-row")) {
      const src = row.dataset.mfSrc || "";
      const name = row.dataset.mfName || "";
      const subtype = row.dataset.mfSubtype || "music";

      row.addEventListener("dragstart", (ev) => {
        // Payload is natively compatible with Sound Pad slots & Up Next (`type: "file", src, path, name`)
        const payload = { type: "file", mfType: DRAG_DATA_TYPE, kind: "a", src, path: src, name, subtype };
        ev.dataTransfer?.setData("text/plain", JSON.stringify(payload));
        if (ev.dataTransfer) ev.dataTransfer.effectAllowed = "copy";
        beginTrackedMediaDrag(payload);
      });

      row.querySelector("[data-mf-preview]")?.addEventListener("click", async () => {
        await this._togglePreview(src, name);
      });

      row.querySelector("[data-mf-play-live]")?.addEventListener("click", async () => {
        if (_liveAudioState.playing && _liveAudioState.src === src) {
          stopMediaFinderLiveAudio({ broadcast: true });
        } else {
          this._stopPreview(false);
          const loop = subtype !== "sfx";
          this._liveLoop = loop;
          await playMediaFinderLiveAudio({ src, name, volume: this._liveVolume, loop });
        }
        this._syncAudioDockDom();
      });

      row.querySelector("[data-mf-queue]")?.addEventListener("click", async () => {
        const ok = await audioController.enqueue({
          name,
          type: "file",
          src,
          volume: audioController.getDefaultVolume(),
          mode: subtype === "sfx" ? "oneshot" : "loop"
        });
        if (ok) ui.notifications?.info(`Queued "${name}" in Sound Pad Up Next.`);
      });

      row.querySelector("[data-mf-add-playlist]")?.addEventListener("click", async () => {
        await openAddToPlaylistDialog({ src, name, subtype });
      });

      row.querySelector("[data-mf-copy]")?.addEventListener("click", async () => {
        await copyToClipboard(src);
        ui.notifications?.info(`Copied path: ${src}`);
      });
    }

    // Preview dock controls
    root.querySelector("[data-mf-prev-toggle]")?.addEventListener("click", async () => {
      if (this._previewSrc) await this._togglePreview(this._previewSrc, this._previewName);
    });
    root.querySelector("[data-mf-prev-stop]")?.addEventListener("click", () => {
      this._stopPreview(false);
    });
    root.querySelector(".mf-dock-seek")?.addEventListener("input", (ev) => {
      if (this._previewAudio) {
        const val = parseFloat(ev.currentTarget.value);
        if (Number.isFinite(val)) this._previewAudio.currentTime = val;
      }
    });
    root.querySelector(".mf-dock-vol")?.addEventListener("input", (ev) => {
      const val = parseFloat(ev.currentTarget.value);
      if (Number.isFinite(val)) {
        this._previewVolume = Math.max(0, Math.min(1, val));
        if (this._previewAudio) this._previewAudio.volume = this._previewVolume;
        const pct = root.querySelector(".mf-prev-vol-pct");
        if (pct) pct.textContent = `${Math.round(this._previewVolume * 100)}%`;
      }
    });

    // Live broadcast dock controls
    root.querySelector("[data-mf-live-loop]")?.addEventListener("click", () => {
      this._liveLoop = !_liveAudioState.loop;
      updateMediaFinderLiveAudio({ loop: this._liveLoop });
    });
    root.querySelector(".mf-live-vol")?.addEventListener("input", (ev) => {
      const val = parseFloat(ev.currentTarget.value);
      if (Number.isFinite(val)) {
        this._liveVolume = Math.max(0, Math.min(1, val));
        updateMediaFinderLiveAudio({ volume: this._liveVolume });
      }
    });
    root.querySelector("[data-mf-live-stop]")?.addEventListener("click", () => {
      stopMediaFinderLiveAudio({ broadcast: true });
      this._syncAudioDockDom();
    });

    // Sources tab handlers
    const modSearchInput = root.querySelector("#mf-mod-search");
    if (modSearchInput) {
      modSearchInput.addEventListener("input", () => {
        this._moduleSearch = modSearchInput.value;
        const caret = modSearchInput.selectionStart ?? modSearchInput.value.length;
        this.render({ force: false }).then(() => {
          const el = this.element?.querySelector?.("#mf-mod-search");
          if (el) {
            el.focus();
            try { el.setSelectionRange(caret, caret); } catch { /* ignore */ }
          }
        });
      });
    }

    for (const mfBtn of root.querySelectorAll("[data-mf-mod-filter]")) {
      mfBtn.addEventListener("click", () => {
        this._moduleFilter = mfBtn.dataset.mfModFilter || "all";
        this.render({ force: false });
      });
    }

    for (const cb of root.querySelectorAll("[data-mf-mod-cb]")) {
      cb.addEventListener("change", () => {
        const modId = cb.dataset.mfModCb;
        if (!modId) return;
        if (cb.checked) this._selectedModuleIds.add(modId);
        else this._selectedModuleIds.delete(modId);
        const btn = root.querySelector("#mf-scan-selected-btn");
        if (btn) {
          btn.disabled = this._selectedModuleIds.size === 0 || this._scanning;
          btn.textContent = `Scan Selected (${this._selectedModuleIds.size})`;
        }
      });
    }

    root.querySelector("#mf-scan-selected-btn")?.addEventListener("click", async () => {
      // Remove any previously indexed module that was unchecked
      for (const src of Array.from(this._sourcesMap.values())) {
        if (src.type === "module" && src.moduleId && !this._selectedModuleIds.has(src.moduleId)) {
          this._sourcesMap.delete(src.id);
          await idbDeleteSource(src.id);
        }
      }
      const specs = [];
      for (const modId of this._selectedModuleIds) {
        const mod = game.modules?.get(modId);
        specs.push({
          id: `mod:${modId}`,
          type: "module",
          moduleId: modId,
          label: String(mod?.title || modId),
          storage: "data",
          rootPath: `modules/${modId}`
        });
      }
      await this._scanSourcesList(specs);
    });

    root.querySelector("#mf-rescan-all-btn")?.addEventListener("click", async () => {
      const specs = Array.from(this._sourcesMap.values()).map((s) => ({
        id: s.id,
        type: s.type,
        moduleId: s.moduleId || "",
        label: s.label,
        storage: s.storage || "data",
        bucket: s.bucket || "",
        rootPath: s.rootPath
      }));
      await this._scanSourcesList(specs);
    });

    root.querySelector("#mf-scan-stop-btn")?.addEventListener("click", () => {
      this._scanCancelRequested = true;
    });

    root.querySelector("#mf-add-folder-btn")?.addEventListener("click", () => this._openAddFolderDialog());

    root.querySelector("#mf-clear-index-btn")?.addEventListener("click", async () => {
      const ok = await DialogV2.confirm({
        window: { title: "Clear Media Finder Index" },
        classes: ["pf2e-gm-utility", "pf2e-mf-dialog"],
        content: "<p>Clear all cached media paths from this browser? Your actual files and Foundry data are untouched.</p>",
        rejectClose: false
      });
      if (!ok) return;
      await idbClearAllSources();
      this._sourcesMap.clear();
      this._selectedModuleIds.clear();
      this._allImages = [];
      this._allAudio = [];
      this._estimatedBytes = 0;
      this._sourceFilter = "all";
      ui.notifications?.info("Media Finder browser index cleared.");
      this.render({ force: false });
    });

    for (const btn of root.querySelectorAll("[data-mf-rescan-src]")) {
      btn.addEventListener("click", async () => {
        const src = this._sourcesMap.get(btn.dataset.mfRescanSrc);
        if (!src) return;
        await this._scanSourcesList([{
          id: src.id,
          type: src.type,
          moduleId: src.moduleId || "",
          label: src.label,
          storage: src.storage || "data",
          bucket: src.bucket || "",
          rootPath: src.rootPath
        }]);
      });
    }

    for (const btn of root.querySelectorAll("[data-mf-remove-src]")) {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.mfRemoveSrc;
        const src = this._sourcesMap.get(id);
        if (!src) return;
        this._sourcesMap.delete(id);
        if (src.type === "module" && src.moduleId) this._selectedModuleIds.delete(src.moduleId);
        await idbDeleteSource(id);
        this._rebuildMemoryLists();
        this.render({ force: false });
      });
    }

    this._syncAudioDockDom();
  }

  async _openAddFolderDialog() {
    const content = `
      <div class="mf-dialog-form">
        <label class="mf-dialog-field">
          <span>Label</span>
          <input type="text" name="label" class="mf-input" placeholder="e.g. Custom Music" />
        </label>
        <label class="mf-dialog-field">
          <span>Folder Path (User Data)</span>
          <div class="mf-dialog-path-row">
            <input type="text" name="rootPath" class="mf-input" placeholder="e.g. assets/music" />
            <button type="button" class="mf-mini-btn mf-pick-folder-btn" title="Browse folders">
              <i class="fa-solid fa-folder-open"></i>
            </button>
          </div>
        </label>
      </div>
    `;

    let pickedStorage = "data";
    let pickedBucket = "";

    const result = await DialogV2.wait({
      window: { title: "Add Index Folder" },
      classes: ["pf2e-gm-utility", "pf2e-mf-dialog"],
      content,
      render: (_ev, dlg) => {
        const root = dlg?.element;
        const pathInput = root?.querySelector('input[name="rootPath"]');
        const labelInput = root?.querySelector('input[name="label"]');
        root?.querySelector(".mf-pick-folder-btn")?.addEventListener("click", () => {
          const FP = getFilePickerImpl();
          if (!FP) return;
          const fp = new FP({
            type: "folder",
            current: pathInput?.value || "",
            callback: (path, picker) => {
              const clean = normalizePath(path);
              pickedStorage = picker?.activeSource || "data";
              pickedBucket = picker?.source?.bucket || "";
              if (pathInput) pathInput.value = clean;
              if (labelInput && !labelInput.value.trim()) {
                labelInput.value = getBasename(clean) || "Custom Folder";
              }
            }
          });
          fp.browse();
        });
      },
      buttons: [
        {
          action: "scan",
          label: "Add & Scan",
          default: true,
          callback: (_ev, button, dlg) => {
            const root = button?.form || dlg?.element;
            const rootPath = normalizePath(root?.querySelector('input[name="rootPath"]')?.value || "");
            const label = root?.querySelector('input[name="label"]')?.value?.trim() || getBasename(rootPath) || "Custom Folder";
            return { action: "scan", rootPath, label };
          }
        },
        { action: "cancel", label: "Cancel", callback: () => ({ action: "cancel" }) }
      ],
      rejectClose: false
    });

    if (!result || result.action !== "scan" || !result.rootPath) return;

    const id = `dir:${pickedStorage}:${pickedBucket}:${result.rootPath}`;
    await this._scanSourcesList([{
      id,
      type: "folder",
      label: result.label,
      storage: pickedStorage,
      bucket: pickedBucket,
      rootPath: result.rootPath
    }]);
  }
}
