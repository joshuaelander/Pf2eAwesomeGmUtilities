/**
 * PF2e Awesome GM Utilities - Quick File Browser & Batch Uploader (ApplicationV2)
 *
 * Strictly GM-only, zero-overhead standalone asset browser for Foundry VTT v14:
 *  - Instant access to `data`, `public`, `s3`, and Forge storage without creating a document
 *  - Labeled & categorized quick folder bookmarks persisted per world (GM-only)
 *  - Drag-and-drop & multi-file sequential batch uploading with live progress & cancel
 *  - Subfolder creation via native DialogV2
 *  - Instant client-side filtering by filename & media type (zero extra server requests)
 *  - Lightweight List (default) and lazy-loaded Grid thumbnail views
 *  - Built-in Foundry ImagePopout preview, lightweight single-element audio preview, and 1-click path copy
 *
 * NOTE: Core Foundry VTT's server intentionally does not expose delete/move/rename file APIs.
 */

import { MODULE_ID } from "../constants.js";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

const FILE_BROWSER_TEMPLATE = `modules/${MODULE_ID}/templates/file-browser.hbs`;
const BOOKMARKS_SETTING = "fileBrowserBookmarks";
const LAST_STATE_SETTING = "fileBrowserLastState";

export const BOOKMARK_CATEGORIES = [
  { id: "folder", label: "Folder", icon: "fa-solid fa-folder" },
  { id: "images", label: "Images", icon: "fa-solid fa-image" },
  { id: "maps", label: "Maps", icon: "fa-solid fa-map" },
  { id: "tokens", label: "Tokens", icon: "fa-solid fa-circle-user" },
  { id: "music", label: "Music", icon: "fa-solid fa-music" },
  { id: "audio", label: "Audio / SFX", icon: "fa-solid fa-volume-high" },
  { id: "video", label: "Video", icon: "fa-solid fa-film" },
  { id: "handouts", label: "Docs / Handouts", icon: "fa-solid fa-file-lines" }
];

const CATEGORY_MAP = new Map(BOOKMARK_CATEGORIES.map(c => [c.id, c]));

const IMAGE_EXTS = new Set(["webp", "png", "jpg", "jpeg", "gif", "svg", "avif", "bmp"]);
const AUDIO_EXTS = new Set(["ogg", "mp3", "wav", "flac", "m4a", "opus", "aac"]);
const VIDEO_EXTS = new Set(["webm", "mp4", "m4v", "ogv"]);

// Lightweight subfolder media scanner guardrails (strictly on-demand)
const SCAN_CONCURRENCY = 2;
const SCAN_MAX_DEPTH = 5;
const SCAN_MAX_FOLDERS = 250;
const SCAN_SKIP_DIRS = new Set([
  "node_modules", ".git", ".github", ".vscode", ".agents",
  "packs", "scripts", "lang", "languages", "styles", "css",
  "templates", "src", "dist", "build", "tests", "test", "docs", "types", "__pycache__"
]);

/* ------------------------------------------------------------------------- */
/* Pure Helper Utilities                                                     */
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
  const parts = clean.split("/");
  return parts[parts.length - 1] || "";
}

function getExtension(filename) {
  const dot = String(filename || "").lastIndexOf(".");
  if (dot <= 0) return "";
  return filename.slice(dot + 1).toLowerCase();
}

function classifyFile(rawPath) {
  const name = getBasename(rawPath);
  const ext = getExtension(name);
  if (IMAGE_EXTS.has(ext)) {
    return { name, ext, kind: "image", icon: "fa-regular fa-image" };
  }
  if (AUDIO_EXTS.has(ext)) {
    return { name, ext, kind: "audio", icon: "fa-solid fa-music" };
  }
  if (VIDEO_EXTS.has(ext)) {
    return { name, ext, kind: "video", icon: "fa-solid fa-film" };
  }
  if (ext === "pdf") {
    return { name, ext, kind: "other", icon: "fa-regular fa-file-pdf" };
  }
  if (ext === "json" || ext === "xml" || ext === "csv" || ext === "txt" || ext === "md") {
    return { name, ext, kind: "other", icon: "fa-regular fa-file-code" };
  }
  return { name, ext, kind: "other", icon: "fa-regular fa-file" };
}

function formatDuration(seconds) {
  const s = Number(seconds);
  if (!Number.isFinite(s) || s < 0) return "0:00";
  const mins = Math.floor(s / 60);
  const secs = Math.floor(s % 60);
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

function escapeHtml(str) {
  const text = String(str ?? "");
  if (foundry?.utils?.escapeHTML) return foundry.utils.escapeHTML(text);
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function detectAvailableSources() {
  const sources = [];
  const storages = Array.isArray(game.data?.files?.storages) ? game.data.files.storages : null;
  const s3Buckets = Array.isArray(game.data?.files?.s3?.buckets) ? game.data.files.s3.buckets : [];

  sources.push({ id: "data", label: "User Data", icon: "fa-solid fa-folder-open" });
  sources.push({ id: "public", label: "Core Data", icon: "fa-solid fa-lock" });

  if (s3Buckets.length > 0 || storages?.includes("s3")) {
    sources.push({ id: "s3", label: "S3", icon: "fa-solid fa-cloud" });
  }
  if (globalThis.ForgeVTT?.usingTheForge || storages?.includes("forgevtt")) {
    sources.push({ id: "forgevtt", label: "Forge", icon: "fa-solid fa-fire" });
  }
  return { sources, s3Buckets };
}

function getDefaultInitialTarget() {
  const worldId = game.world?.id;
  return worldId ? `worlds/${worldId}` : "";
}

function loadBookmarks() {
  try {
    const raw = game.settings?.get?.(MODULE_ID, BOOKMARKS_SETTING);
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(b => b && typeof b === "object" && typeof b.label === "string")
      .map(b => ({
        id: String(b.id || foundry.utils.randomID(8)),
        label: b.label.trim() || "Folder",
        category: CATEGORY_MAP.has(b.category) ? b.category : "folder",
        source: String(b.source || "data"),
        target: normalizePath(b.target || ""),
        bucket: String(b.bucket || "")
      }));
  } catch {
    return [];
  }
}

async function saveBookmarks(bookmarks) {
  try {
    await game.settings?.set?.(MODULE_ID, BOOKMARKS_SETTING, bookmarks);
  } catch (err) {
    console.warn("PF2e Awesome GM Utilities | Failed saving file browser bookmarks:", err);
  }
}

function loadLastState() {
  try {
    const raw = game.settings?.get?.(MODULE_ID, LAST_STATE_SETTING);
    if (raw && typeof raw === "object") {
      return {
        source: typeof raw.source === "string" && raw.source ? raw.source : "data",
        target: typeof raw.target === "string" ? normalizePath(raw.target) : getDefaultInitialTarget(),
        bucket: typeof raw.bucket === "string" ? raw.bucket : "",
        viewMode: raw.viewMode === "grid" ? "grid" : "list"
      };
    }
  } catch {
    // Setting not registered yet
  }
  return {
    source: "data",
    target: getDefaultInitialTarget(),
    bucket: "",
    viewMode: "list"
  };
}

function saveLastState(state) {
  try {
    game.settings?.set?.(MODULE_ID, LAST_STATE_SETTING, {
      source: state.source,
      target: normalizePath(state.target),
      bucket: state.bucket || "",
      viewMode: state.viewMode === "grid" ? "grid" : "list"
    });
  } catch {
    // Non-critical client preference
  }
}

function guessCategoryForFolder(targetPath, files = []) {
  const lower = normalizePath(targetPath).toLowerCase();
  if (/(^|\/)(music|bgm|soundtrack|songs?)(\/|$)/.test(lower)) return "music";
  if (/(^|\/)(sfx|sound|audio|ambience|ambient)(\/|$)/.test(lower)) return "audio";
  if (/(^|\/)(maps?|scenes?|battlemaps?)(\/|$)/.test(lower)) return "maps";
  if (/(^|\/)(tokens?|portraits?|avatars?|npcs?)(\/|$)/.test(lower)) return "tokens";
  if (/(^|\/)(video|videos|animated)(\/|$)/.test(lower)) return "video";
  if (/(^|\/)(handouts?|docs?|pdfs?|journals?)(\/|$)/.test(lower)) return "handouts";
  if (/(^|\/)(images?|art|assets?|icons?)(\/|$)/.test(lower)) return "images";

  if (files.length > 0) {
    let audioCount = 0;
    let imgCount = 0;
    let vidCount = 0;
    const sample = files.slice(0, 30);
    for (const f of sample) {
      const kind = typeof f === "string" ? classifyFile(f).kind : f.kind;
      if (kind === "audio") audioCount++;
      else if (kind === "image") imgCount++;
      else if (kind === "video") vidCount++;
    }
    if (audioCount > imgCount && audioCount > vidCount && audioCount >= sample.length * 0.5) return "music";
    if (vidCount > imgCount && vidCount >= sample.length * 0.5) return "video";
    if (imgCount >= sample.length * 0.5) return "images";
  }
  return "folder";
}

async function copyToClipboard(text) {
  try {
    if (game.clipboard?.copyPlainText) {
      await game.clipboard.copyPlainText(text);
      return true;
    }
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------------- */
/* FileBrowserApp (ApplicationV2)                                            */
/* ------------------------------------------------------------------------- */

export class FileBrowserApp extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(options = {}) {
    super(options);

    const last = loadLastState();
    const { s3Buckets } = detectAvailableSources();

    this._source = last.source || "data";
    this._target = last.target;
    this._bucket = last.bucket || s3Buckets[0] || "";
    this._s3Buckets = s3Buckets;
    this._viewMode = last.viewMode || "list"; // "list" | "grid"

    this._dirs = [];
    this._files = [];
    this._browseError = "";
    this._isLoading = false;
    this._browseSeq = 0;

    this._searchQuery = "";
    this._typeFilter = "all"; // "all" | "image" | "audio" | "video" | "other"
    this._pathEditMode = false;

    // Batch upload state (transient, zero cost when idle)
    this._uploading = false;
    this._uploadCancelRequested = false;
    this._uploadProgress = { current: 0, total: 0, fileName: "" };
    this._dragDepth = 0;

    // Lazy single shared audio preview element (only created on play)
    this._audioEl = null;
    this._audioSrc = "";
    this._audioLabel = "";
    this._audioPlaying = false;

    // On-demand subfolder media scanner (session-only, cleared on close)
    this._scanSeq = 0;
    this._scanCancelRequested = false;
    this._scanState = this._createEmptyScanState();
  }

  _createEmptyScanState() {
    return {
      open: false,
      scanning: false,
      canceled: false,
      capped: false,
      rootSource: "data",
      rootBucket: "",
      rootTarget: "",
      scannedCount: 0,
      skippedCount: 0,
      results: []
    };
  }

  static DEFAULT_OPTIONS = {
    id: "pf2e-file-browser",
    tag: "div",
    classes: ["pf2e-gm-utility", "pf2e-fb-window"],
    window: {
      frame: true,
      title: "PF2E_AWESOME_GM.FileBrowser.Title",
      icon: "fa-solid fa-folder-tree",
      resizable: true,
      minimizable: true
    },
    position: {
      width: 720,
      height: 560
    }
  };

  static PARTS = {
    main: {
      template: FILE_BROWSER_TEMPLATE,
      scrollable: [".pf2e-fb-listing"]
    }
  };

  /* ----------------------------------------------------------------------- */
  /* Lifecycle & Public Controls                                             */
  /* ----------------------------------------------------------------------- */

  render(options = {}, _legacyOptions = {}) {
    if (!game.user?.isGM) return this;
    if (typeof options === "boolean") {
      options = { force: options };
    }
    return super.render(options, _legacyOptions);
  }

  async toggle() {
    if (!game.user?.isGM) return;
    if (this.rendered) {
      await this.close();
    } else {
      await this.open();
    }
  }

  /**
   * Opens the file browser, optionally jumping straight to a specific folder.
   * @param {object} [opts]
   * @param {string} [opts.source]
   * @param {string} [opts.target]
   * @param {string} [opts.bucket]
   */
  async open(opts = {}) {
    if (!game.user?.isGM) return;
    if (typeof opts.source === "string" && opts.source) this._source = opts.source;
    if (typeof opts.target === "string") this._target = normalizePath(opts.target);
    if (typeof opts.bucket === "string") this._bucket = opts.bucket;

    await this._browseCurrent({ renderAfter: false });
    await this.render({ force: true });
  }

  _onClose(options) {
    this._stopAudioPreview(true);
    this._uploadCancelRequested = true;
    this._scanCancelRequested = true;
    this._scanSeq++;
    this._scanState = this._createEmptyScanState();
    this._dragDepth = 0;
    this._pathEditMode = false;
    super._onClose(options);
  }

  /* ----------------------------------------------------------------------- */
  /* Server Directory Browsing                                               */
  /* ----------------------------------------------------------------------- */

  _isCurrentLocationWritable() {
    if (!game.user?.isGM) return false;
    if (this._source === "public") return false;
    if (typeof game.user?.can === "function" && !game.user.can("FILES_UPLOAD")) return false;
    return true;
  }

  async _browseCurrent({ renderAfter = true, fallbackToRoot = true } = {}) {
    const FP = getFilePickerImpl();
    if (!FP?.browse) {
      this._browseError = "Foundry FilePicker API is unavailable.";
      this._dirs = [];
      this._files = [];
      if (renderAfter && this.rendered) this.render({ force: false });
      return;
    }

    const seq = ++this._browseSeq;
    this._isLoading = true;
    this._browseError = "";

    const browseOptions = {};
    if (this._source === "s3" && this._bucket) {
      browseOptions.bucket = this._bucket;
    }

    try {
      const result = await FP.browse(this._source, this._target, browseOptions);
      if (seq !== this._browseSeq) return; // Superseded by a newer navigation

      if (this._source === "s3" && Array.isArray(result?.buckets) && result.buckets.length > 0) {
        this._s3Buckets = result.buckets;
        if (!this._bucket && result.buckets[0]) {
          this._bucket = result.buckets[0];
        }
      }

      this._target = normalizePath(result?.target ?? this._target);
      this._dirs = Array.isArray(result?.dirs)
        ? result.dirs
          .map(raw => ({
            rawPath: normalizePath(raw),
            name: getBasename(raw) || safeDecode(raw)
          }))
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }))
        : [];

      this._files = Array.isArray(result?.files)
        ? result.files
          .map(raw => {
            const info = classifyFile(raw);
            return {
              rawPath: String(raw),
              displayPath: safeDecode(raw),
              name: info.name,
              ext: info.ext,
              extUpper: info.ext ? info.ext.toUpperCase() : "FILE",
              kind: info.kind,
              icon: info.icon,
              isImage: info.kind === "image",
              isAudio: info.kind === "audio",
              isVideo: info.kind === "video",
              isPlaying: this._audioPlaying && this._audioSrc === String(raw)
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }))
        : [];

      saveLastState({
        source: this._source,
        target: this._target,
        bucket: this._bucket,
        viewMode: this._viewMode
      });
    } catch (err) {
      if (seq !== this._browseSeq) return;
      // If a remembered folder no longer exists, gracefully fall back to root once
      if (fallbackToRoot && this._target) {
        this._target = "";
        this._isLoading = false;
        return this._browseCurrent({ renderAfter, fallbackToRoot: false });
      }
      this._dirs = [];
      this._files = [];
      this._browseError = err?.message || String(err || "Unable to browse this directory.");
    } finally {
      if (seq === this._browseSeq) {
        this._isLoading = false;
      }
    }

    if (renderAfter && this.rendered) {
      await this.render({ force: false });
    }
  }

  async navigateTo(target, { source = this._source, bucket = this._bucket } = {}) {
    if (this._scanState.scanning) {
      this._scanCancelRequested = true;
    }
    this._scanState.open = false;
    this._source = source || "data";
    this._target = normalizePath(target);
    this._bucket = this._source === "s3" ? (bucket || this._s3Buckets[0] || "") : "";
    this._searchQuery = "";
    this._pathEditMode = false;
    await this._browseCurrent({ renderAfter: true, fallbackToRoot: false });
  }

  async navigateUp() {
    if (!this._target) return;
    const parts = this._target.split("/").filter(Boolean);
    parts.pop();
    await this.navigateTo(parts.join("/"));
  }

  /* ----------------------------------------------------------------------- */
  /* Bookmarks Management                                                    */
  /* ----------------------------------------------------------------------- */

  _findBookmarkForLocation(source, target, bucket = "") {
    const normTarget = normalizePath(target);
    const normBucket = source === "s3" ? String(bucket || "") : "";
    return loadBookmarks().find(
      b => b.source === source && normalizePath(b.target) === normTarget && (b.source !== "s3" || b.bucket === normBucket)
    ) || null;
  }

  async _openBookmarkDialog({ existing = null, source = this._source, target = this._target, bucket = this._bucket, suggestedCategory = null } = {}) {
    const normTarget = normalizePath(target);
    const defaultLabel = existing?.label || getBasename(normTarget) || (source === "public" ? "Core Root" : "Data Root");
    const defaultCategory = existing?.category
      || (suggestedCategory && CATEGORY_MAP.has(suggestedCategory) ? suggestedCategory : null)
      || guessCategoryForFolder(normTarget, normTarget === this._target ? this._files : []);

    const categoryOptions = BOOKMARK_CATEGORIES.map(c =>
      `<option value="${c.id}" ${c.id === defaultCategory ? "selected" : ""}>${escapeHtml(c.label)}</option>`
    ).join("");

    const pathPreview = `${source}${source === "s3" && bucket ? `:${bucket}` : ""}://${normTarget || "(root)"}`;

    const content = `
      <div class="pf2e-fb-dialog-form">
        <div class="form-group">
          <label>Bookmark Label</label>
          <input type="text" name="label" value="${escapeHtml(defaultLabel)}" placeholder="e.g., Battle Music, Dungeon Maps" autofocus />
        </div>
        <div class="form-group">
          <label>Category</label>
          <select name="category">${categoryOptions}</select>
        </div>
        <p class="pf2e-fb-dialog-path" title="${escapeHtml(pathPreview)}">${escapeHtml(pathPreview)}</p>
      </div>
    `;

    const buttons = [
      {
        action: "save",
        label: existing ? "Save Changes" : "Add Bookmark",
        icon: "fa-solid fa-bookmark",
        default: true,
        callback: (_event, button, dialog) => {
          const root = button?.form || dialog?.element || dialog;
          const label = root?.querySelector?.('input[name="label"]')?.value?.trim() || "";
          const category = root?.querySelector?.('select[name="category"]')?.value || "folder";
          return { action: "save", label, category };
        }
      }
    ];

    if (existing) {
      buttons.push({
        action: "remove",
        label: "Remove",
        icon: "fa-solid fa-trash",
        callback: () => ({ action: "remove" })
      });
    }

    buttons.push({
      action: "cancel",
      label: "Cancel",
      icon: "fa-solid fa-xmark",
      callback: () => ({ action: "cancel" })
    });

    const result = await DialogV2.wait({
      window: {
        title: existing ? "Edit Folder Bookmark" : "Bookmark Folder",
        icon: "fa-solid fa-bookmark"
      },
      classes: ["pf2e-gm-utility", "pf2e-fb-dialog"],
      content,
      buttons,
      rejectClose: false
    });

    if (!result || result.action === "cancel") return;

    const bookmarks = loadBookmarks();
    if (result.action === "remove" && existing) {
      const next = bookmarks.filter(b => b.id !== existing.id);
      await saveBookmarks(next);
      ui.notifications?.info(`Removed bookmark "${existing.label}".`);
      this.render({ force: false });
      return;
    }

    if (result.action === "save") {
      const cleanLabel = result.label || defaultLabel;
      const cleanCategory = CATEGORY_MAP.has(result.category) ? result.category : "folder";
      if (existing) {
        const updated = bookmarks.map(b =>
          b.id === existing.id ? { ...b, label: cleanLabel, category: cleanCategory } : b
        );
        await saveBookmarks(updated);
        ui.notifications?.info(`Updated bookmark "${cleanLabel}".`);
      } else {
        bookmarks.push({
          id: foundry.utils.randomID(8),
          label: cleanLabel,
          category: cleanCategory,
          source,
          target: normTarget,
          bucket: source === "s3" ? String(bucket || "") : ""
        });
        await saveBookmarks(bookmarks);
        ui.notifications?.info(`Bookmarked "${cleanLabel}".`);
      }
      this.render({ force: false });
    }
  }

  /* ----------------------------------------------------------------------- */
  /* Create Folder                                                           */
  /* ----------------------------------------------------------------------- */

  async _openCreateFolderDialog() {
    if (!this._isCurrentLocationWritable()) {
      ui.notifications?.warn("Cannot create folders in this read-only location.");
      return;
    }

    const locationLabel = this._target ? `${this._source}://${safeDecode(this._target)}` : `${this._source}://(root)`;
    const content = `
      <div class="pf2e-fb-dialog-form">
        <div class="form-group">
          <label>New Folder Name</label>
          <input type="text" name="folderName" placeholder="e.g., battle-maps" autofocus />
        </div>
        <p class="pf2e-fb-dialog-path">Inside: ${escapeHtml(locationLabel)}</p>
      </div>
    `;

    const result = await DialogV2.wait({
      window: {
        title: "Create New Folder",
        icon: "fa-solid fa-folder-plus"
      },
      classes: ["pf2e-gm-utility", "pf2e-fb-dialog"],
      content,
      buttons: [
        {
          action: "create",
          label: "Create Folder",
          icon: "fa-solid fa-folder-plus",
          default: true,
          callback: (_event, button, dialog) => {
            const root = button?.form || dialog?.element || dialog;
            const folderName = root?.querySelector?.('input[name="folderName"]')?.value?.trim() || "";
            return { action: "create", folderName };
          }
        },
        {
          action: "cancel",
          label: "Cancel",
          icon: "fa-solid fa-xmark",
          callback: () => ({ action: "cancel" })
        }
      ],
      rejectClose: false
    });

    if (!result || result.action !== "create") return;

    const rawName = result.folderName;
    if (!rawName) {
      ui.notifications?.warn("Please enter a folder name.");
      return;
    }
    if (/[\\/:*?"<>|]/.test(rawName) || rawName === "." || rawName === "..") {
      ui.notifications?.warn("Folder name contains invalid characters.");
      return;
    }

    const FP = getFilePickerImpl();
    const parentTarget = normalizePath(this._target);
    const newPath = parentTarget ? `${parentTarget}/${rawName}` : rawName;
    const opts = this._source === "s3" && this._bucket ? { bucket: this._bucket } : {};

    try {
      await FP.createDirectory(this._source, newPath, opts);
      ui.notifications?.info(`Created folder "${rawName}".`);
      await this._browseCurrent({ renderAfter: true, fallbackToRoot: false });
    } catch (err) {
      ui.notifications?.error(`Failed to create folder: ${err?.message || err}`);
    }
  }

  /* ----------------------------------------------------------------------- */
  /* Sequential Batch Uploading (Low Server & Client Impact)                 */
  /* ----------------------------------------------------------------------- */

  async _uploadFilesBatch(fileList) {
    if (!this._isCurrentLocationWritable()) {
      ui.notifications?.warn("This location is read-only. Switch to User Data (or S3) to upload files.");
      return;
    }
    if (this._uploading) {
      ui.notifications?.warn("An upload batch is already in progress.");
      return;
    }

    const files = Array.from(fileList || []).filter(f => f instanceof File && f.name);
    if (files.length === 0) return;

    const FP = getFilePickerImpl();
    if (!FP?.upload) {
      ui.notifications?.error("Foundry FilePicker upload API is unavailable.");
      return;
    }

    this._uploading = true;
    this._uploadCancelRequested = false;
    this._uploadProgress = { current: 0, total: files.length, fileName: files[0].name };
    this._syncUploadBarDom();

    const targetSource = this._source;
    const targetPath = normalizePath(this._target);
    const uploadBody = targetSource === "s3" && this._bucket ? { bucket: this._bucket } : {};

    let uploadedCount = 0;
    const failedNames = [];

    try {
      for (let i = 0; i < files.length; i++) {
        if (this._uploadCancelRequested) break;
        const file = files[i];
        this._uploadProgress = { current: i + 1, total: files.length, fileName: file.name };
        this._syncUploadBarDom();

        try {
          const response = await FP.upload(targetSource, targetPath, file, uploadBody, { notify: false });
          if (response === false || response?.status === "error") {
            failedNames.push(file.name);
          } else {
            uploadedCount++;
          }
        } catch (err) {
          console.warn(`PF2e Awesome GM Utilities | Failed uploading "${file.name}":`, err);
          failedNames.push(file.name);
        }
      }
    } finally {
      const wasCanceled = this._uploadCancelRequested;
      this._uploading = false;
      this._uploadCancelRequested = false;
      this._uploadProgress = { current: 0, total: 0, fileName: "" };
      this._syncUploadBarDom();

      const destLabel = targetPath ? safeDecode(targetPath) : `${targetSource} root`;
      if (wasCanceled) {
        ui.notifications?.info(`Upload canceled after ${uploadedCount} of ${files.length} file(s).`);
      } else if (failedNames.length === 0) {
        const plural = uploadedCount === 1 ? "file" : "files";
        ui.notifications?.info(`Uploaded ${uploadedCount} ${plural} to ${destLabel}.`);
      } else if (uploadedCount > 0) {
        ui.notifications?.warn(
          `Uploaded ${uploadedCount} file(s), but ${failedNames.length} failed (${failedNames.slice(0, 3).join(", ")}${failedNames.length > 3 ? "..." : ""}).`
        );
      } else {
        ui.notifications?.error(
          `Upload failed for ${failedNames.length} file(s). Make sure this folder is writable.`
        );
      }

      if (uploadedCount > 0 && this.rendered && this._source === targetSource && this._target === targetPath) {
        await this._browseCurrent({ renderAfter: true, fallbackToRoot: false });
      }
    }
  }

  _syncUploadBarDom() {
    const root = this.element?.querySelector?.(".pf2e-fb-root");
    if (!root) return;
    const bar = root.querySelector(".pf2e-fb-upload-bar");
    if (!bar) return;

    if (!this._uploading) {
      bar.classList.add("is-hidden");
      return;
    }

    bar.classList.remove("is-hidden");
    const { current, total, fileName } = this._uploadProgress;
    const pct = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;
    const textEl = bar.querySelector(".pf2e-fb-upload-text");
    const fillEl = bar.querySelector(".pf2e-fb-upload-fill");
    if (textEl) textEl.textContent = `Uploading ${current}/${total}: ${fileName}`;
    if (fillEl) fillEl.style.width = `${pct}%`;
  }

  /* ----------------------------------------------------------------------- */
  /* Lightweight Media Previews (ImagePopout, Single Audio, Video Dialog)    */
  /* ----------------------------------------------------------------------- */

  _previewFile(rawPath, kind, name) {
    if (kind === "image") {
      const ImagePopoutCls = foundry.applications?.apps?.ImagePopout ?? globalThis.ImagePopout;
      if (ImagePopoutCls) {
        new ImagePopoutCls({
          src: rawPath,
          window: { title: name }
        }).render({ force: true });
      }
      return;
    }

    if (kind === "audio") {
      this._toggleAudioPreview(rawPath, name);
      return;
    }

    if (kind === "video") {
      const safeSrc = escapeHtml(rawPath);
      DialogV2.wait({
        window: {
          title: name,
          icon: "fa-solid fa-film"
        },
        classes: ["pf2e-gm-utility", "pf2e-fb-dialog", "pf2e-fb-video-dialog"],
        content: `<div class="pf2e-fb-video-wrap"><video src="${safeSrc}" controls autoplay loop muted playsinline></video></div>`,
        buttons: [
          {
            action: "copy",
            label: "Copy Path",
            icon: "fa-regular fa-copy",
            callback: async () => {
              const ok = await copyToClipboard(rawPath);
              if (ok) ui.notifications?.info(`Copied path: ${safeDecode(rawPath)}`);
            }
          },
          {
            action: "close",
            label: "Close",
            icon: "fa-solid fa-xmark",
            default: true
          }
        ],
        rejectClose: false
      });
      return;
    }

    // Other files (PDF, JSON, etc.): copy path for quick reuse
    copyToClipboard(rawPath).then((ok) => {
      if (ok) ui.notifications?.info(`Copied path: ${safeDecode(rawPath)}`);
    });
  }

  _ensureAudioElement() {
    if (this._audioEl) return this._audioEl;
    const el = new Audio();
    el.preload = "none";
    el.volume = 0.45;
    el.addEventListener("timeupdate", () => this._syncAudioPlayerDom());
    el.addEventListener("loadedmetadata", () => this._syncAudioPlayerDom());
    el.addEventListener("ended", () => {
      this._audioPlaying = false;
      this._syncAudioPlayerDom();
      this._syncPlayingRowHighlight();
    });
    el.addEventListener("error", () => {
      this._audioPlaying = false;
      this._syncAudioPlayerDom();
      this._syncPlayingRowHighlight();
      ui.notifications?.warn("Unable to preview this audio file.");
    });
    this._audioEl = el;
    return el;
  }

  _toggleAudioPreview(rawPath, name) {
    const audio = this._ensureAudioElement();
    if (this._audioSrc === rawPath) {
      if (audio.paused) {
        audio.play().then(() => {
          this._audioPlaying = true;
          this._syncAudioPlayerDom();
          this._syncPlayingRowHighlight();
        }).catch(() => {});
      } else {
        audio.pause();
        this._audioPlaying = false;
        this._syncAudioPlayerDom();
        this._syncPlayingRowHighlight();
      }
      return;
    }

    audio.pause();
    audio.src = rawPath;
    this._audioSrc = rawPath;
    this._audioLabel = name || getBasename(rawPath);
    audio.currentTime = 0;
    audio.play().then(() => {
      this._audioPlaying = true;
      this._syncAudioPlayerDom();
      this._syncPlayingRowHighlight();
    }).catch(() => {
      this._audioPlaying = false;
      this._syncAudioPlayerDom();
      this._syncPlayingRowHighlight();
    });
  }

  _stopAudioPreview(releaseElement = false) {
    if (this._audioEl) {
      try {
        this._audioEl.pause();
        this._audioEl.removeAttribute("src");
        this._audioEl.load();
      } catch {
        // Ignore cleanup errors
      }
      if (releaseElement) {
        this._audioEl = null;
      }
    }
    this._audioSrc = "";
    this._audioLabel = "";
    this._audioPlaying = false;
    this._syncAudioPlayerDom();
    this._syncPlayingRowHighlight();
  }

  _syncAudioPlayerDom() {
    const root = this.element?.querySelector?.(".pf2e-fb-root");
    if (!root) return;
    const bar = root.querySelector(".pf2e-fb-audio-bar");
    if (!bar) return;

    if (!this._audioSrc) {
      bar.classList.add("is-hidden");
      return;
    }

    bar.classList.remove("is-hidden");
    const toggleIcon = bar.querySelector("[data-fb-audio-toggle] i");
    if (toggleIcon) {
      toggleIcon.className = this._audioPlaying ? "fa-solid fa-pause" : "fa-solid fa-play";
    }
    const nameEl = bar.querySelector(".pf2e-fb-audio-name");
    if (nameEl) nameEl.textContent = this._audioLabel;

    const audio = this._audioEl;
    const cur = audio?.currentTime || 0;
    const dur = audio?.duration || 0;
    const timeEl = bar.querySelector(".pf2e-fb-audio-time");
    if (timeEl) timeEl.textContent = `${formatDuration(cur)} / ${formatDuration(dur)}`;

    const seekEl = bar.querySelector(".pf2e-fb-audio-seek");
    if (seekEl && document.activeElement !== seekEl) {
      seekEl.max = Number.isFinite(dur) && dur > 0 ? String(dur) : "100";
      seekEl.value = Number.isFinite(cur) ? String(cur) : "0";
    }
  }

  _syncPlayingRowHighlight() {
    const root = this.element?.querySelector?.(".pf2e-fb-root");
    if (!root) return;
    const items = root.querySelectorAll("[data-fb-file]");
    for (const item of items) {
      const isPlaying = this._audioPlaying && item.dataset.fbFile === this._audioSrc;
      item.classList.toggle("is-playing", isPlaying);
      const previewBtnIcon = item.querySelector("[data-fb-preview] i");
      if (previewBtnIcon && item.dataset.fbKind === "audio") {
        previewBtnIcon.className = isPlaying ? "fa-solid fa-pause" : "fa-solid fa-play";
      }
    }
  }

  /* ----------------------------------------------------------------------- */
  /* On-Demand Subfolder Media Scanner (Paced BFS, Zero Asset Loading)       */
  /* ----------------------------------------------------------------------- */

  _hasCachedScanForCurrent() {
    const s = this._scanState;
    return !s.scanning
      && s.scannedCount > 0
      && s.rootSource === this._source
      && s.rootTarget === normalizePath(this._target)
      && (s.rootSource !== "s3" || s.rootBucket === this._bucket);
  }

  async _toggleMediaScan() {
    if (this._scanState.scanning) {
      this._stopMediaScan();
      return;
    }
    if (this._scanState.open) {
      this._scanState.open = false;
      this.render({ force: false });
      return;
    }
    if (this._hasCachedScanForCurrent()) {
      if (this._typeFilter === "other") this._typeFilter = "all";
      this._scanState.open = true;
      this.render({ force: false });
      return;
    }
    await this._startMediaScan();
  }

  _stopMediaScan() {
    if (!this._scanState.scanning) return;
    this._scanCancelRequested = true;
  }

  async _startMediaScan(opts = {}) {
    const FP = getFilePickerImpl();
    if (!FP?.browse) {
      ui.notifications?.error("Foundry FilePicker browse API is unavailable.");
      return;
    }

    const scanSeq = ++this._scanSeq;
    this._scanCancelRequested = false;

    const rootSource = typeof opts.source === "string" && opts.source ? opts.source : this._source;
    const rootBucket = rootSource === "s3" ? String(opts.bucket ?? this._bucket ?? "") : "";
    const rootTarget = normalizePath(typeof opts.target === "string" ? opts.target : this._target);
    const rootLabel = getBasename(rootTarget) || (rootSource === "public" ? "Core Root" : "Data Root");
    const browseOptions = rootSource === "s3" && rootBucket ? { bucket: rootBucket } : {};

    if (this._typeFilter === "other") this._typeFilter = "all";
    this._searchQuery = "";

    this._scanState = {
      open: true,
      scanning: true,
      canceled: false,
      capped: false,
      rootSource,
      rootBucket,
      rootTarget,
      scannedCount: 0,
      skippedCount: 0,
      results: []
    };

    if (this.rendered) {
      await this.render({ force: false });
    }

    const queue = [{ path: rootTarget, depth: 0 }];
    const visited = new Set([rootTarget]);
    let lastDomUpdate = 0;

    const updateProgressThrottled = (force = false) => {
      const now = performance.now();
      if (!force && now - lastDomUpdate < 90) return;
      lastDomUpdate = now;
      this._syncScanStatusDom();
    };

    let activeWorkers = 0;
    const runWorker = async () => {
      while (true) {
        if (this._scanCancelRequested || scanSeq !== this._scanSeq) break;
        if (this._scanState.scannedCount >= SCAN_MAX_FOLDERS) {
          this._scanState.capped = true;
          break;
        }

        const next = queue.shift();
        if (!next) {
          if (activeWorkers === 0) break;
          await new Promise(resolve => setTimeout(resolve, 15));
          continue;
        }

        activeWorkers++;
        try {
          this._scanState.scannedCount++;
          updateProgressThrottled(false);

          let result = null;
          try {
            result = await FP.browse(rootSource, next.path, browseOptions);
          } catch {
            // Skip unreadable or restricted directories without aborting scan
            continue;
          }

          if (this._scanCancelRequested || scanSeq !== this._scanSeq) break;

          // Classify media by extension only (zero image/audio network fetches)
          let images = 0;
          let audio = 0;
          let video = 0;
          if (Array.isArray(result?.files)) {
            for (const rawFile of result.files) {
              const ext = getExtension(getBasename(rawFile));
              if (!ext) continue;
              if (IMAGE_EXTS.has(ext)) images++;
              else if (AUDIO_EXTS.has(ext)) audio++;
              else if (VIDEO_EXTS.has(ext)) video++;
            }
          }

          const totalMedia = images + audio + video;
          if (totalMedia > 0) {
            let relPath = next.path;
            if (rootTarget && next.path === rootTarget) {
              relPath = "(this folder)";
            } else if (rootTarget && next.path.startsWith(`${rootTarget}/`)) {
              relPath = next.path.slice(rootTarget.length + 1);
            } else if (!next.path) {
              relPath = "(root)";
            }

            this._scanState.results.push({
              path: next.path,
              relPath,
              name: getBasename(next.path) || rootLabel,
              images,
              audio,
              video,
              totalMedia
            });
            updateProgressThrottled(false);
          }

          // Enqueue child directories within depth cap, skipping code/non-asset noise folders
          if (next.depth < SCAN_MAX_DEPTH && Array.isArray(result?.dirs)) {
            for (const rawDir of result.dirs) {
              const childPath = normalizePath(rawDir);
              if (!childPath || visited.has(childPath)) continue;
              const segName = getBasename(childPath).toLowerCase();
              if (segName.startsWith(".") || SCAN_SKIP_DIRS.has(segName)) {
                this._scanState.skippedCount++;
                continue;
              }
              visited.add(childPath);
              queue.push({ path: childPath, depth: next.depth + 1 });
            }
          }
        } finally {
          activeWorkers--;
        }

        // Tiny yield between directories keeps canvas rendering & UI silky smooth
        await new Promise(resolve => setTimeout(resolve, 12));
      }
    };

    try {
      await Promise.all(Array.from({ length: SCAN_CONCURRENCY }, () => runWorker()));
    } finally {
      if (scanSeq !== this._scanSeq) return;
      this._scanState.canceled = this._scanCancelRequested;
      this._scanState.scanning = false;
      this._scanCancelRequested = false;
      this._scanState.results.sort((a, b) => {
        if (a.relPath === "(this folder)") return -1;
        if (b.relPath === "(this folder)") return 1;
        return a.relPath.localeCompare(b.relPath, undefined, { numeric: true, sensitivity: "base" });
      });
      if (this.rendered) {
        await this.render({ force: false });
      }
    }
  }

  _syncScanStatusDom() {
    const root = this.element?.querySelector?.(".pf2e-fb-root");
    if (!root) return;
    const statusEl = root.querySelector(".pf2e-fb-scan-status");
    if (!statusEl || !this._scanState.scanning) return;
    const found = this._scanState.results.length;
    statusEl.textContent = `Scanning ${this._scanState.scannedCount} folders… (${found} with media)`;
  }

  /* ----------------------------------------------------------------------- */
  /* Context Preparation                                                     */
  /* ----------------------------------------------------------------------- */

  async _prepareContext(_options = {}) {
    const { sources, s3Buckets } = detectAvailableSources();
    if (s3Buckets.length > 0 && this._s3Buckets.length === 0) {
      this._s3Buckets = s3Buckets;
      if (!this._bucket) this._bucket = s3Buckets[0];
    }

    const bookmarksRaw = loadBookmarks();
    const bookmarks = bookmarksRaw.map(b => {
      const cat = CATEGORY_MAP.get(b.category) || BOOKMARK_CATEGORIES[0];
      const isActive =
        b.source === this._source
        && normalizePath(b.target) === this._target
        && (b.source !== "s3" || b.bucket === this._bucket);
      const pathHint = `${b.source}${b.source === "s3" && b.bucket ? `:${b.bucket}` : ""}://${safeDecode(b.target) || "(root)"}`;
      return {
        ...b,
        icon: cat.icon,
        categoryLabel: cat.label,
        isActive,
        tooltip: `${b.label} (${cat.label})\n${pathHint}\nRight-click to edit or remove`
      };
    });

    const activeBookmark = this._findBookmarkForLocation(this._source, this._target, this._bucket);
    const bookmarkedDirSet = new Set(
      bookmarksRaw
        .filter(b => b.source === this._source && (b.source !== "s3" || b.bucket === this._bucket))
        .map(b => normalizePath(b.target))
    );

    const segments = this._target ? this._target.split("/").filter(Boolean) : [];
    const breadcrumbs = segments.map((seg, idx) => ({
      label: safeDecode(seg),
      target: segments.slice(0, idx + 1).join("/"),
      isLast: idx === segments.length - 1
    }));

    const dirs = this._dirs.map(d => ({
      ...d,
      isBookmarked: bookmarkedDirSet.has(d.rawPath),
      searchKey: d.name.toLowerCase()
    }));

    const files = this._files.map(f => ({
      ...f,
      isPlaying: this._audioPlaying && this._audioSrc === f.rawPath,
      searchKey: f.name.toLowerCase()
    }));

    const isWritable = this._isCurrentLocationWritable();
    const showBucketSelect = this._source === "s3" && this._s3Buckets.length > 0;
    const sourceOptions = sources.map(s => ({
      ...s,
      isActive: s.id === this._source
    }));

    const counts = {
      folders: dirs.length,
      files: files.length,
      images: files.filter(f => f.isImage).length,
      audio: files.filter(f => f.isAudio).length,
      video: files.filter(f => f.isVideo).length
    };

    const currentLocationLabel = this._target
      ? `${this._source}://${safeDecode(this._target)}`
      : `${this._source}://(root)`;

    const scanOpen = Boolean(this._scanState.open);
    const typePills = scanOpen
      ? [
          { id: "all", label: "All", isActive: this._typeFilter === "all" },
          { id: "image", label: "Images", isActive: this._typeFilter === "image" },
          { id: "audio", label: "Audio", isActive: this._typeFilter === "audio" },
          { id: "video", label: "Video", isActive: this._typeFilter === "video" }
        ]
      : [
          { id: "all", label: "All", isActive: this._typeFilter === "all" },
          { id: "image", label: "Images", isActive: this._typeFilter === "image" },
          { id: "audio", label: "Audio", isActive: this._typeFilter === "audio" },
          { id: "video", label: "Video", isActive: this._typeFilter === "video" },
          { id: "other", label: "Other", isActive: this._typeFilter === "other" }
        ];

    const scanBookmarkedSet = new Set(
      bookmarksRaw
        .filter(b => b.source === this._scanState.rootSource && (b.source !== "s3" || b.bucket === this._scanState.rootBucket))
        .map(b => normalizePath(b.target))
    );

    const scanResults = this._scanState.results.map(r => ({
      ...r,
      isBookmarked: scanBookmarkedSet.has(r.path),
      hasImage: r.images > 0,
      hasAudio: r.audio > 0,
      hasVideo: r.video > 0,
      searchKey: `${r.relPath} ${r.name}`.toLowerCase()
    }));

    const scanRootLabel = this._scanState.rootTarget
      ? safeDecode(this._scanState.rootTarget)
      : `${this._scanState.rootSource} root`;

    let scanSummary = "";
    if (this._scanState.scanning) {
      scanSummary = `Scanning ${this._scanState.scannedCount} folders… (${scanResults.length} with media)`;
    } else {
      const parts = [`${scanResults.length} media ${scanResults.length === 1 ? "folder" : "folders"}`, `scanned ${this._scanState.scannedCount}`];
      if (this._scanState.canceled) parts.push("stopped early");
      if (this._scanState.capped) parts.push(`limit ${SCAN_MAX_FOLDERS}`);
      scanSummary = parts.join(" · ");
    }

    const scan = {
      open: scanOpen,
      scanning: this._scanState.scanning,
      canceled: this._scanState.canceled,
      capped: this._scanState.capped,
      rootLabel: scanRootLabel,
      summary: scanSummary,
      results: scanResults,
      hasResults: scanResults.length > 0,
      hasCachedReturn: !scanOpen && !this._scanState.scanning && scanResults.length > 0,
      cachedCount: scanResults.length
    };

    return {
      source: this._source,
      sources: sourceOptions,
      showBucketSelect,
      buckets: this._s3Buckets.map(b => ({ name: b, isSelected: b === this._bucket })),
      target: this._target,
      displayTarget: safeDecode(this._target),
      currentLocationLabel,
      hasParent: Boolean(this._target),
      breadcrumbs,
      pathEditMode: this._pathEditMode,
      bookmarks,
      hasBookmarks: bookmarks.length > 0,
      isCurrentBookmarked: Boolean(activeBookmark),
      isWritable,
      viewMode: this._viewMode,
      isListView: this._viewMode === "list",
      isGridView: this._viewMode === "grid",
      searchQuery: this._searchQuery,
      typeFilter: this._typeFilter,
      typePills,
      isLoading: this._isLoading,
      browseError: this._browseError,
      dirs,
      files,
      isEmpty: !this._isLoading && !this._browseError && dirs.length === 0 && files.length === 0,
      counts,
      scan,
      uploading: this._uploading,
      uploadProgress: this._uploadProgress,
      hasAudioPreview: Boolean(this._audioSrc),
      audioLabel: this._audioLabel,
      audioPlaying: this._audioPlaying
    };
  }

  /* ----------------------------------------------------------------------- */
  /* Client-Side Instant Filter (Zero Re-renders, Zero Server Calls)         */
  /* ----------------------------------------------------------------------- */

  _applyClientFilter(root) {
    const container = root || this.element?.querySelector?.(".pf2e-fb-root");
    if (!container) return;

    const query = String(this._searchQuery || "").trim().toLowerCase();
    const type = this._typeFilter || "all";

    const clearBtn = container.querySelector("[data-fb-clear-search]");
    if (clearBtn) {
      clearBtn.classList.toggle("is-hidden", !query);
    }

    if (this._scanState.open) {
      let visibleScan = 0;
      for (const el of container.querySelectorAll("[data-fb-scan-row]")) {
        const key = el.dataset.fbSearch || "";
        const queryMatch = !query || key.includes(query);
        let typeMatch = true;
        if (type === "image") typeMatch = el.dataset.fbHasImage === "1";
        else if (type === "audio") typeMatch = el.dataset.fbHasAudio === "1";
        else if (type === "video") typeMatch = el.dataset.fbHasVideo === "1";
        const show = queryMatch && typeMatch;
        el.classList.toggle("is-hidden", !show);
        if (show) visibleScan++;
      }

      const emptyFilterEl = container.querySelector(".pf2e-fb-scan-filter-empty");
      if (emptyFilterEl) {
        const showEmpty = !this._scanState.scanning && this._scanState.results.length > 0 && visibleScan === 0;
        emptyFilterEl.classList.toggle("is-hidden", !showEmpty);
      }

      const countEl = container.querySelector(".pf2e-fb-count");
      if (countEl) {
        countEl.textContent = `${visibleScan} media ${visibleScan === 1 ? "folder" : "folders"}`;
      }
      return;
    }

    let visibleDirs = 0;
    let visibleFiles = 0;

    for (const el of container.querySelectorAll("[data-fb-dir]")) {
      const key = el.dataset.fbSearch || "";
      const match = !query || key.includes(query);
      el.classList.toggle("is-hidden", !match);
      if (match) visibleDirs++;
    }

    for (const el of container.querySelectorAll("[data-fb-file]")) {
      const key = el.dataset.fbSearch || "";
      const kind = el.dataset.fbKind || "other";
      const typeMatch = type === "all" || kind === type;
      const queryMatch = !query || key.includes(query);
      const show = typeMatch && queryMatch;
      el.classList.toggle("is-hidden", !show);
      if (show) visibleFiles++;
    }

    const emptyFilterEl = container.querySelector(".pf2e-fb-filter-empty");
    if (emptyFilterEl) {
      const totalItems = this._dirs.length + this._files.length;
      const showEmpty = totalItems > 0 && visibleDirs === 0 && visibleFiles === 0;
      emptyFilterEl.classList.toggle("is-hidden", !showEmpty);
    }

    const countEl = container.querySelector(".pf2e-fb-count");
    if (countEl) {
      countEl.textContent = `${visibleDirs} ${visibleDirs === 1 ? "folder" : "folders"}, ${visibleFiles} ${visibleFiles === 1 ? "file" : "files"}`;
    }
  }

  /* ----------------------------------------------------------------------- */
  /* DOM Event Listeners (Strictly Scoped Inside .pf2e-fb-root)              */
  /* ----------------------------------------------------------------------- */

  _onRender(_context, _options) {
    const root = this.element?.querySelector?.(".pf2e-fb-root");
    if (!root) return;

    this._applyClientFilter(root);
    this._syncUploadBarDom();
    this._syncScanStatusDom();
    this._syncAudioPlayerDom();
    this._syncPlayingRowHighlight();

    // Hidden multi-file input for the Upload button
    const fileInput = root.querySelector(".pf2e-fb-file-input");
    if (fileInput) {
      fileInput.addEventListener("change", (ev) => {
        const picked = ev.target?.files;
        if (picked?.length) {
          this._uploadFilesBatch(picked);
        }
        ev.target.value = "";
      });
    }

    // Source selector
    const sourceSelect = root.querySelector("[data-fb-source-select]");
    if (sourceSelect) {
      sourceSelect.addEventListener("change", (ev) => {
        const nextSource = ev.target?.value || "data";
        this.navigateTo("", { source: nextSource, bucket: nextSource === "s3" ? this._bucket : "" });
      });
    }

    // S3 bucket selector
    const bucketSelect = root.querySelector("[data-fb-bucket-select]");
    if (bucketSelect) {
      bucketSelect.addEventListener("change", (ev) => {
        const nextBucket = ev.target?.value || "";
        this.navigateTo("", { source: "s3", bucket: nextBucket });
      });
    }

    // Direct path edit input
    const pathInput = root.querySelector(".pf2e-fb-path-input");
    if (pathInput) {
      pathInput.focus();
      pathInput.select();
      pathInput.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          this.navigateTo(pathInput.value);
        } else if (ev.key === "Escape") {
          ev.preventDefault();
          this._pathEditMode = false;
          this.render({ force: false });
        }
      });
      pathInput.addEventListener("blur", () => {
        setTimeout(() => {
          if (this._pathEditMode && this.rendered) {
            this._pathEditMode = false;
            this.render({ force: false });
          }
        }, 120);
      });
    }

    // Client-side search input
    const searchInput = root.querySelector(".pf2e-fb-search");
    if (searchInput) {
      searchInput.addEventListener("input", (ev) => {
        this._searchQuery = ev.target?.value || "";
        this._applyClientFilter(root);
      });
      searchInput.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape" && this._searchQuery) {
          ev.preventDefault();
          this._searchQuery = "";
          searchInput.value = "";
          this._applyClientFilter(root);
        }
      });
    }

    // Audio seek bar
    const seekEl = root.querySelector(".pf2e-fb-audio-seek");
    if (seekEl) {
      seekEl.addEventListener("input", (ev) => {
        if (this._audioEl && Number.isFinite(this._audioEl.duration)) {
          this._audioEl.currentTime = Number(ev.target.value) || 0;
          this._syncAudioPlayerDom();
        }
      });
    }

    // Drag-and-Drop Batch Upload inside the root container
    const dropOverlay = root.querySelector(".pf2e-fb-drop-overlay");
    const isFileDrag = (ev) => {
      const types = ev.dataTransfer?.types;
      return Boolean(types && Array.from(types).includes("Files"));
    };

    root.addEventListener("dragenter", (ev) => {
      if (!isFileDrag(ev)) return;
      ev.preventDefault();
      this._dragDepth++;
      if (dropOverlay && this._isCurrentLocationWritable()) {
        dropOverlay.classList.add("is-active");
      }
    });

    root.addEventListener("dragover", (ev) => {
      if (!isFileDrag(ev)) return;
      ev.preventDefault();
      if (ev.dataTransfer) {
        ev.dataTransfer.dropEffect = this._isCurrentLocationWritable() ? "copy" : "none";
      }
    });

    root.addEventListener("dragleave", (ev) => {
      if (!isFileDrag(ev)) return;
      this._dragDepth = Math.max(0, this._dragDepth - 1);
      if (this._dragDepth === 0 && dropOverlay) {
        dropOverlay.classList.remove("is-active");
      }
    });

    root.addEventListener("drop", (ev) => {
      if (!isFileDrag(ev)) return;
      ev.preventDefault();
      this._dragDepth = 0;
      if (dropOverlay) dropOverlay.classList.remove("is-active");

      if (!this._isCurrentLocationWritable()) {
        ui.notifications?.warn("This location is read-only. Switch to User Data (or S3) to upload files.");
        return;
      }

      const items = ev.dataTransfer?.items ? Array.from(ev.dataTransfer.items) : [];
      const droppedFiles = [];
      let skippedDirs = 0;

      if (items.length > 0 && typeof items[0]?.webkitGetAsEntry === "function") {
        for (const item of items) {
          if (item.kind !== "file") continue;
          const entry = item.webkitGetAsEntry();
          if (entry?.isDirectory) {
            skippedDirs++;
            continue;
          }
          const file = item.getAsFile();
          if (file) droppedFiles.push(file);
        }
      } else {
        for (const f of Array.from(ev.dataTransfer?.files || [])) {
          droppedFiles.push(f);
        }
      }

      if (skippedDirs > 0) {
        ui.notifications?.warn(
          `Skipped ${skippedDirs} dropped folder(s) — create a folder first, then drop files inside.`
        );
      }
      if (droppedFiles.length > 0) {
        this._uploadFilesBatch(droppedFiles);
      }
    });

    // Right-click on bookmark chip opens Edit/Remove Bookmark dialog
    root.addEventListener("contextmenu", (ev) => {
      const bmChip = ev.target?.closest?.("[data-fb-bookmark-id]");
      if (!bmChip) return;
      ev.preventDefault();
      const bmId = bmChip.dataset.fbBookmarkId;
      const existing = loadBookmarks().find(b => b.id === bmId);
      if (existing) {
        this._openBookmarkDialog({
          existing,
          source: existing.source,
          target: existing.target,
          bucket: existing.bucket
        });
      }
    });

    // Delegated click handler strictly inside .pf2e-fb-root
    root.addEventListener("click", async (ev) => {
      const target = ev.target;

      // Edit bookmark pencil icon
      const editBmBtn = target.closest("[data-fb-edit-bookmark]");
      if (editBmBtn) {
        ev.stopPropagation();
        const bmId = editBmBtn.dataset.fbEditBookmark;
        const existing = loadBookmarks().find(b => b.id === bmId);
        if (existing) {
          this._openBookmarkDialog({
            existing,
            source: existing.source,
            target: existing.target,
            bucket: existing.bucket
          });
        }
        return;
      }

      // Click bookmark chip -> jump to folder
      const bmChip = target.closest("[data-fb-bookmark-id]");
      if (bmChip) {
        const bmId = bmChip.dataset.fbBookmarkId;
        const bm = loadBookmarks().find(b => b.id === bmId);
        if (bm) {
          await this.navigateTo(bm.target, { source: bm.source, bucket: bm.bucket });
        }
        return;
      }

      // Navigate up
      if (target.closest("[data-fb-up]")) {
        await this.navigateUp();
        return;
      }

      // Breadcrumb navigation
      const crumb = target.closest("[data-fb-crumb]");
      if (crumb) {
        await this.navigateTo(crumb.dataset.fbCrumb || "");
        return;
      }

      // Toggle direct path editing
      if (target.closest("[data-fb-edit-path]")) {
        this._pathEditMode = true;
        this.render({ force: false });
        return;
      }

      // Refresh directory
      if (target.closest("[data-fb-refresh]")) {
        await this._browseCurrent({ renderAfter: true, fallbackToRoot: false });
        return;
      }

      // Bookmark current folder
      if (target.closest("[data-fb-bookmark-current]")) {
        const existing = this._findBookmarkForLocation(this._source, this._target, this._bucket);
        this._openBookmarkDialog({ existing, source: this._source, target: this._target, bucket: this._bucket });
        return;
      }

      // New folder
      if (target.closest("[data-fb-new-folder]")) {
        this._openCreateFolderDialog();
        return;
      }

      // Trigger multi-file upload picker
      if (target.closest("[data-fb-upload-btn]")) {
        if (!this._isCurrentLocationWritable()) {
          ui.notifications?.warn("This location is read-only.");
          return;
        }
        fileInput?.click();
        return;
      }

      // Cancel active batch upload
      if (target.closest("[data-fb-upload-cancel]")) {
        this._uploadCancelRequested = true;
        return;
      }

      // Scan subfolders for images/audio/video
      if (target.closest("[data-fb-scan-toggle]")) {
        await this._toggleMediaScan();
        return;
      }

      // Rescan displayed scan root
      if (target.closest("[data-fb-scan-rescan]")) {
        await this._startMediaScan({
          source: this._scanState.rootSource,
          target: this._scanState.rootTarget,
          bucket: this._scanState.rootBucket
        });
        return;
      }

      // Stop active scan early (keeps results found so far)
      if (target.closest("[data-fb-scan-stop]")) {
        this._stopMediaScan();
        return;
      }

      // Close scan view (returns to current folder listing)
      if (target.closest("[data-fb-scan-close]")) {
        if (this._scanState.scanning) this._stopMediaScan();
        this._scanState.open = false;
        this.render({ force: false });
        return;
      }

      // Reopen cached session scan results from footer
      if (target.closest("[data-fb-scan-reopen]")) {
        if (this._scanState.results.length > 0) {
          if (this._typeFilter === "other") this._typeFilter = "all";
          this._scanState.open = true;
          this.render({ force: false });
        }
        return;
      }

      // Bookmark a discovered folder directly from scan results
      const scanBmBtn = target.closest("[data-fb-bookmark-scan]");
      if (scanBmBtn) {
        ev.stopPropagation();
        const scanPath = scanBmBtn.dataset.fbBookmarkScan || "";
        const row = this._scanState.results.find(r => r.path === scanPath);
        const src = this._scanState.rootSource;
        const bkt = this._scanState.rootBucket;
        const existing = this._findBookmarkForLocation(src, scanPath, bkt);
        let suggestedCategory = null;
        if (!existing && row) {
          const pathGuess = guessCategoryForFolder(scanPath);
          if (row.audio > row.images && row.audio >= row.video) {
            suggestedCategory = (pathGuess === "music" || pathGuess === "audio") ? pathGuess : "music";
          } else if (row.video > row.images) {
            suggestedCategory = "video";
          } else {
            suggestedCategory = pathGuess !== "folder" ? pathGuess : "images";
          }
        }
        this._openBookmarkDialog({ existing, source: src, target: scanPath, bucket: bkt, suggestedCategory });
        return;
      }

      // Click a scan result row -> jump straight into that folder
      const scanRow = target.closest("[data-fb-scan-row]");
      if (scanRow) {
        const destPath = scanRow.dataset.fbScanRow ?? "";
        await this.navigateTo(destPath, {
          source: this._scanState.rootSource,
          bucket: this._scanState.rootBucket
        });
        return;
      }

      // View mode toggle (list / grid)
      const viewBtn = target.closest("[data-fb-view]");
      if (viewBtn) {
        const nextView = viewBtn.dataset.fbView === "grid" ? "grid" : "list";
        if (nextView !== this._viewMode) {
          this._viewMode = nextView;
          saveLastState({
            source: this._source,
            target: this._target,
            bucket: this._bucket,
            viewMode: this._viewMode
          });
          this.render({ force: false });
        }
        return;
      }

      // Type filter pills
      const typeBtn = target.closest("[data-fb-type]");
      if (typeBtn) {
        this._typeFilter = typeBtn.dataset.fbType || "all";
        for (const pill of root.querySelectorAll("[data-fb-type]")) {
          pill.classList.toggle("is-active", pill.dataset.fbType === this._typeFilter);
        }
        this._applyClientFilter(root);
        return;
      }

      // Clear search
      if (target.closest("[data-fb-clear-search]")) {
        this._searchQuery = "";
        if (searchInput) searchInput.value = "";
        this._applyClientFilter(root);
        searchInput?.focus();
        return;
      }

      // Bookmark a subfolder directly from its row
      const dirBmBtn = target.closest("[data-fb-bookmark-dir]");
      if (dirBmBtn) {
        ev.stopPropagation();
        const dirPath = dirBmBtn.dataset.fbBookmarkDir || "";
        const existing = this._findBookmarkForLocation(this._source, dirPath, this._bucket);
        this._openBookmarkDialog({ existing, source: this._source, target: dirPath, bucket: this._bucket });
        return;
      }

      // Copy path (folder or file)
      const copyBtn = target.closest("[data-fb-copy]");
      if (copyBtn) {
        ev.stopPropagation();
        const path = copyBtn.dataset.fbCopy || "";
        const ok = await copyToClipboard(path);
        if (ok) ui.notifications?.info(`Copied path: ${safeDecode(path)}`);
        return;
      }

      // Preview file button
      const previewBtn = target.closest("[data-fb-preview]");
      if (previewBtn) {
        ev.stopPropagation();
        const item = previewBtn.closest("[data-fb-file]");
        if (item) {
          this._previewFile(item.dataset.fbFile, item.dataset.fbKind, item.dataset.fbName);
        }
        return;
      }

      // Navigate into subfolder
      const dirEl = target.closest("[data-fb-dir]");
      if (dirEl) {
        await this.navigateTo(dirEl.dataset.fbDir || "");
        return;
      }

      // Click on a file row/card -> preview (or copy if non-media)
      const fileEl = target.closest("[data-fb-file]");
      if (fileEl) {
        this._previewFile(fileEl.dataset.fbFile, fileEl.dataset.fbKind, fileEl.dataset.fbName);
        return;
      }

      // Inline audio bar controls
      if (target.closest("[data-fb-audio-toggle]")) {
        if (this._audioSrc) {
          this._toggleAudioPreview(this._audioSrc, this._audioLabel);
        }
        return;
      }
      if (target.closest("[data-fb-audio-stop]")) {
        this._stopAudioPreview(false);
        return;
      }

      // Open native Foundry FilePicker at current folder
      if (target.closest("[data-fb-native-picker]")) {
        const FP = getFilePickerImpl();
        if (FP) {
          const fpOpts = {
            type: "any",
            activeSource: this._source,
            current: this._target,
            callback: async (selectedPath) => {
              if (!selectedPath) return;
              const ok = await copyToClipboard(selectedPath);
              if (ok) ui.notifications?.info(`Copied path: ${safeDecode(selectedPath)}`);
            }
          };
          if (this._source === "s3" && this._bucket) {
            fpOpts.bucket = this._bucket;
          }
          const fp = new FP(fpOpts);
          fp.render({ force: true });
        }
      }
    });
  }
}
