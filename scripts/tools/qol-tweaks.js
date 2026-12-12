/**
 * PF2e Awesome GM Utilities - Quality of Life (QoL) Improvements
 *
 * Lightweight, individually toggleable Foundry v14 / PF2e QoL enhancements with
 * zero idle overhead when disabled:
 *  1. Icon-Only Sheet Header Buttons (hides text labels on crowded document sheet
 *     window headers while preserving native hover tooltips; works for GM & Players).
 *  2. Right-Click "Move to Folder..." & Bulk Move for World Actors, Items, Scenes,
 *     Journals, Macros, RollTables, Playlists, and Cards (GM-only).
 */

import { MODULE_ID } from "../constants.js";
import { escapeHtml, resolveHtmlRoot } from "../utils.js";

export const QOL_COMPACT_HEADERS_SETTING = "qolCompactSheetHeaders";
export const QOL_MOVE_TO_FOLDER_SETTING = "qolQuickMoveToFolder";

const COMPACT_BODY_CLASS = "pf2e-gm-compact-headers";

const DIRECTORY_CONFIGS = [
  { type: "Actor",        hook: "getActorContextOptions",        label: "Actor",         plural: "Actors",        collection: () => game.actors,    docClass: () => Actor },
  { type: "Item",         hook: "getItemContextOptions",         label: "Item",          plural: "Items",         collection: () => game.items,     docClass: () => Item },
  { type: "Scene",        hook: "getSceneContextOptions",        label: "Scene",         plural: "Scenes",        collection: () => game.scenes,    docClass: () => Scene },
  { type: "JournalEntry", hook: "getJournalEntryContextOptions", label: "Journal Entry", plural: "Journals",      collection: () => game.journal,   docClass: () => JournalEntry },
  { type: "Macro",        hook: "getMacroContextOptions",        label: "Macro",         plural: "Macros",        collection: () => game.macros,    docClass: () => Macro },
  { type: "RollTable",    hook: "getRollTableContextOptions",    label: "Roll Table",    plural: "Roll Tables",   collection: () => game.tables,    docClass: () => RollTable },
  { type: "Playlist",     hook: "getPlaylistContextOptions",     label: "Playlist",      plural: "Playlists",     collection: () => game.playlists, docClass: () => Playlist },
  { type: "Cards",        hook: "getCardsContextOptions",        label: "Card Stack",    plural: "Card Stacks",   collection: () => game.cards,     docClass: () => Cards }
];

const CONFIG_BY_TYPE = new Map(DIRECTORY_CONFIGS.map((c) => [c.type, c]));

export function isCompactHeadersEnabled() {
  try {
    return Boolean(game.settings?.get(MODULE_ID, QOL_COMPACT_HEADERS_SETTING));
  } catch {
    return true;
  }
}

export function isMoveToFolderEnabled() {
  try {
    return Boolean(game.settings?.get(MODULE_ID, QOL_MOVE_TO_FOLDER_SETTING));
  } catch {
    return true;
  }
}

/* ------------------------------------------------------------------------- */
/* 1. ICON-ONLY SHEET HEADER BUTTONS                                         */
/* ------------------------------------------------------------------------- */

const _compactHookIds = [];

const COMPACT_SHEET_SELECTOR = ".window-app.sheet, .application.sheet";
const COMPACT_SHEET_HOOKS = [
  "renderActorSheet",
  "renderItemSheet",
  "renderJournalSheet",
  "renderJournalEntrySheet",
  "renderActorSheetPF2e",
  "renderItemSheetPF2e",
  "renderActorSheetV2",
  "renderItemSheetV2"
];

function annotateHeaderButtons(rootEl) {
  if (!(rootEl instanceof HTMLElement)) return;
  const header = rootEl.matches(".window-header")
    ? rootEl
    : rootEl.querySelector(":scope > .window-header, .window-header");
  if (!header) return;

  // Target AppV1 header links and AppV2 direct top-bar controls (never dropdown menu items)
  const buttons = header.querySelectorAll("a.header-button, :scope > button.header-control");
  for (const btn of buttons) {
    if (btn.closest(".controls-dropdown")) continue;
    const hasIcon = Boolean(btn.querySelector("i, svg, img"));
    if (!hasIcon) {
      btn.classList.add("pf2e-gm-keep-label");
      continue;
    }
    btn.classList.remove("pf2e-gm-keep-label");

    // Extract clean text label from non-icon child nodes for hover tooltip
    const label = String(btn.textContent || "").replace(/\s+/g, " ").trim();
    if (label) {
      if (!btn.dataset.tooltip && !btn.getAttribute("title")) {
        btn.dataset.tooltip = label;
      }
      if (!btn.getAttribute("aria-label")) {
        btn.setAttribute("aria-label", label);
      }
    }
  }
}

function annotateAllOpenSheets() {
  document.querySelectorAll(COMPACT_SHEET_SELECTOR).forEach((el) => annotateHeaderButtons(el));
}

function handleSheetRender(app, html) {
  const root = resolveHtmlRoot(html) || resolveHtmlRoot(app?.element);
  if (!root) return;
  const win = root.closest?.(COMPACT_SHEET_SELECTOR)
    || (root.matches?.(COMPACT_SHEET_SELECTOR) ? root : null);
  if (!win) return;

  annotateHeaderButtons(win);
  // Catch late-injected module header buttons (e.g., Tokenizer, Scale, Animations)
  requestAnimationFrame(() => annotateHeaderButtons(win));
  setTimeout(() => annotateHeaderButtons(win), 180);
}

export function setCompactSheetHeadersEnabled(enabled) {
  const on = Boolean(enabled);
  if (typeof document !== "undefined" && document.body) {
    document.body.classList.toggle(COMPACT_BODY_CLASS, on);
  }

  // Always clean up existing hooks before re-registering
  while (_compactHookIds.length > 0) {
    const [hookName, id] = _compactHookIds.pop();
    Hooks.off(hookName, id);
  }

  if (on) {
    for (const hookName of COMPACT_SHEET_HOOKS) {
      const id = Hooks.on(hookName, handleSheetRender);
      _compactHookIds.push([hookName, id]);
    }
    annotateAllOpenSheets();
  }
}

/* ------------------------------------------------------------------------- */
/* 2. RIGHT-CLICK "MOVE TO FOLDER..." + BULK MOVE                            */
/* ------------------------------------------------------------------------- */

const _moveFolderHookIds = [];

function resolveContextElement(li) {
  if (!li) return null;
  if (li instanceof HTMLElement) return li;
  if (li[0] instanceof HTMLElement) return li[0];
  return null;
}

function resolveEntryId(li) {
  const el = resolveContextElement(li);
  if (!el) return null;
  const host = el.matches?.("[data-entry-id], [data-document-id], [data-scene-id]")
    ? el
    : el.closest?.("[data-entry-id], [data-document-id], [data-scene-id]");
  return host?.dataset?.entryId || host?.dataset?.documentId || host?.dataset?.sceneId || null;
}

function resolveFolderId(li) {
  const el = resolveContextElement(li);
  if (!el) return null;
  const host = el.matches?.("[data-folder-id]") ? el : el.closest?.("[data-folder-id]");
  return host?.dataset?.folderId || null;
}

function getFolderHierarchyList(docType) {
  const folders = Array.from(game.folders?.values?.() || [])
    .filter((f) => f && f.type === docType);

  const byParent = new Map();
  for (const f of folders) {
    const parentId = f.folder?.id || "";
    if (!byParent.has(parentId)) byParent.set(parentId, []);
    byParent.get(parentId).push(f);
  }
  for (const list of byParent.values()) {
    list.sort((a, b) => (a.sort - b.sort) || a.name.localeCompare(b.name));
  }

  const out = [];
  const walk = (parentId, depth, prefixPath) => {
    for (const f of byParent.get(parentId) || []) {
      const fullPath = prefixPath ? `${prefixPath} / ${f.name}` : f.name;
      out.push({
        id: f.id,
        name: f.name,
        depth,
        fullPath,
        indentLabel: depth > 0 ? `${"— ".repeat(depth)}${f.name}` : f.name
      });
      walk(f.id, depth + 1, fullPath);
    }
  };
  walk("", 0, "");
  return out;
}

function isCompendiumDirectoryApp(app) {
  if (!app) return false;
  if (app.collection?.metadata?.packageType) return true;
  if (app.metadata?.packageType) return true;
  const CompCls = foundry?.documents?.collections?.CompendiumCollection;
  if (CompCls && app.collection instanceof CompCls) return true;
  return false;
}

/**
 * Opens a lightweight, theme-compliant Move to Folder (Single + Bulk) DialogV2.
 *
 * @param {object} opts
 * @param {string} opts.docType - Foundry document type ("Actor", "Item", "Scene", etc.)
 * @param {Document|null} [opts.primaryDoc=null] - Pre-selected document when triggered from an entry
 * @param {Folder|null} [opts.preselectedFolder=null] - Target folder when triggered from a Folder right-click
 * @param {boolean} [opts.openBulkByDefault=false] - Whether to expand the bulk checklist immediately
 */
async function openMoveToFolderDialog({ docType, primaryDoc = null, preselectedFolder = null, openBulkByDefault = false }) {
  const cfg = CONFIG_BY_TYPE.get(docType);
  if (!cfg) return;

  const collection = cfg.collection();
  const DocClass = cfg.docClass();
  if (!collection || !DocClass) return;

  const folders = getFolderHierarchyList(docType);
  if (folders.length === 0 && !primaryDoc?.folder) {
    ui.notifications?.warn(`Create at least one ${cfg.label} folder first.`);
    return;
  }

  const allDocs = Array.from(collection.values())
    .filter((d) => d && !d.pack)
    .sort((a, b) => a.name.localeCompare(b.name));

  const currentFolderId = primaryDoc?.folder?.id || "";
  const defaultTargetId = preselectedFolder?.id ?? (folders.find((f) => f.id !== currentFolderId)?.id ?? "");

  const selectedIds = new Set();
  if (primaryDoc?.id) selectedIds.add(primaryDoc.id);

  // Build folder options HTML
  const folderOptionsHtml = [
    `<option value="" ${defaultTargetId === "" ? "selected" : ""}>Root Directory (No Folder)</option>`,
    ...folders.map((f) =>
      `<option value="${escapeHtml(f.id)}" ${f.id === defaultTargetId ? "selected" : ""}>${escapeHtml(f.fullPath)}</option>`
    )
  ].join("");

  // Build source filter options for bulk list
  const sourceFilterOptionsHtml = [
    `<option value="root" selected>Root Only (Unfoldered)</option>`,
    ...(currentFolderId
      ? [`<option value="same">Same Folder (${escapeHtml(primaryDoc.folder.name)})</option>`]
      : []),
    `<option value="all">All ${escapeHtml(cfg.plural)} (${allDocs.length})</option>`,
    ...folders.map((f) =>
      `<option value="folder:${escapeHtml(f.id)}">In: ${escapeHtml(f.fullPath)}</option>`
    )
  ].join("");

  const headerLine = primaryDoc
    ? `<div class="qol-mf-summary">
         <strong>${escapeHtml(primaryDoc.name)}</strong>
         <span>Currently in: ${escapeHtml(primaryDoc.folder?.name || "Root Directory")}</span>
       </div>`
    : `<div class="qol-mf-summary">
         <strong>Bulk Move ${escapeHtml(cfg.plural)}</strong>
         <span>Select ${escapeHtml(cfg.plural.toLowerCase())} below to move into ${escapeHtml(preselectedFolder?.name || "the chosen folder")}</span>
       </div>`;

  const content = `
    <div class="qol-mf-root">
      ${headerLine}

      <label class="qol-mf-field">
        <span>Destination Folder</span>
        <select class="qol-mf-select" id="qol-mf-dest">
          ${folderOptionsHtml}
        </select>
      </label>

      <details class="qol-mf-bulk" id="qol-mf-bulk-details" ${openBulkByDefault ? "open" : ""}>
        <summary>${primaryDoc ? `Bulk Move Additional ${escapeHtml(cfg.plural)}` : `Select ${escapeHtml(cfg.plural)} to Move`}</summary>
        <div class="qol-mf-bulk-body">
          <div class="qol-mf-bulk-controls">
            <select class="qol-mf-select qol-mf-select-sm" id="qol-mf-source-filter">
              ${sourceFilterOptionsHtml}
            </select>
            <input type="text" class="qol-mf-input" id="qol-mf-search" placeholder="Filter by name..." />
          </div>
          <div class="qol-mf-bulk-actions">
            <button type="button" class="qol-mf-mini-btn" id="qol-mf-select-shown">Select Shown</button>
            <button type="button" class="qol-mf-mini-btn" id="qol-mf-clear-sel">Clear</button>
            <span class="qol-mf-count" id="qol-mf-count"></span>
          </div>
          <div class="qol-mf-list" id="qol-mf-list"></div>
        </div>
      </details>
    </div>
  `;

  const dialog = new foundry.applications.api.DialogV2({
    classes: ["pf2e-gm-utility", "pf2e-qol-move-window"],
    window: {
      title: primaryDoc ? `Move ${cfg.label} to Folder` : `Bulk Move ${cfg.plural} to Folder`
    },
    position: {
      width: 440,
      height: "auto"
    },
    content,
    buttons: [
      {
        action: "move",
        label: "Move",
        default: true,
        callback: async (_event, _button, dlg) => {
          const root = dialog.element ?? dlg?.element;
          const destVal = root?.querySelector("#qol-mf-dest")?.value ?? "";
          const targetFolderId = destVal || null;

          const idsToMove = Array.from(selectedIds);
          if (idsToMove.length === 0) {
            ui.notifications?.warn(`Select at least one ${cfg.label} to move.`);
            return;
          }

          const updates = [];
          for (const id of idsToMove) {
            const doc = collection.get(id);
            if (!doc) continue;
            const cur = doc.folder?.id || null;
            if (cur !== targetFolderId) {
              updates.push({ _id: id, folder: targetFolderId });
            }
          }

          if (updates.length === 0) {
            ui.notifications?.info("Already in that folder.");
            return;
          }

          try {
            await DocClass.updateDocuments(updates);
            const destName = targetFolderId
              ? (game.folders.get(targetFolderId)?.name || "Folder")
              : "Root Directory";
            const itemLabel = updates.length === 1
              ? (collection.get(updates[0]._id)?.name || cfg.label)
              : `${updates.length} ${cfg.plural}`;
            ui.notifications?.info(`Moved ${itemLabel} to "${destName}".`);
          } catch (err) {
            console.error(`PF2e Awesome GM Utilities | Failed to move ${cfg.plural}:`, err);
            ui.notifications?.error(`Could not move ${cfg.plural}. Check the console for details.`);
          }
        }
      },
      {
        action: "cancel",
        label: "Cancel"
      }
    ]
  });

  await dialog.render({ force: true });
  const root = dialog.element;
  if (!root) return;

  const destSelect = root.querySelector("#qol-mf-dest");
  const filterSelect = root.querySelector("#qol-mf-source-filter");
  const searchInput = root.querySelector("#qol-mf-search");
  const listEl = root.querySelector("#qol-mf-list");
  const countEl = root.querySelector("#qol-mf-count");
  const moveBtn = root.querySelector('button[data-action="move"]');

  const getFilteredDocs = () => {
    const mode = filterSelect?.value || "root";
    const query = String(searchInput?.value || "").trim().toLowerCase();
    const destId = destSelect?.value || "";

    return allDocs.filter((d) => {
      const fId = d.folder?.id || "";
      // Hide items already in the chosen destination (unless it's the primary clicked doc)
      if (!primaryDoc && fId === destId) return false;

      if (mode === "root" && fId !== "") return false;
      if (mode === "same" && fId !== currentFolderId) return false;
      if (mode.startsWith("folder:")) {
        const wantId = mode.slice(7);
        if (fId !== wantId) return false;
      }
      if (query && !d.name.toLowerCase().includes(query)) return false;
      return true;
    });
  };

  const updateCounts = () => {
    const n = selectedIds.size;
    if (countEl) countEl.textContent = `${n} selected`;
    if (moveBtn) {
      moveBtn.textContent = n > 1 ? `Move (${n})` : "Move";
    }
  };

  const renderList = () => {
    if (!listEl) return;
    const docs = getFilteredDocs();
    if (docs.length === 0) {
      listEl.innerHTML = `<div class="qol-mf-empty">No matching ${escapeHtml(cfg.plural.toLowerCase())} in this filter.</div>`;
      updateCounts();
      return;
    }

    listEl.innerHTML = docs.map((d) => {
      const checked = selectedIds.has(d.id) ? "checked" : "";
      const folderTag = d.folder?.name ? `<span class="qol-mf-tag">${escapeHtml(d.folder.name)}</span>` : "";
      return `
        <label class="qol-mf-row">
          <input type="checkbox" value="${escapeHtml(d.id)}" ${checked} />
          <span class="qol-mf-row-name">${escapeHtml(d.name)}</span>
          ${folderTag}
        </label>
      `;
    }).join("");

    listEl.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      cb.addEventListener("change", (ev) => {
        const id = ev.currentTarget.value;
        if (ev.currentTarget.checked) selectedIds.add(id);
        else selectedIds.delete(id);
        updateCounts();
      });
    });

    updateCounts();
  };

  filterSelect?.addEventListener("change", renderList);
  destSelect?.addEventListener("change", renderList);
  searchInput?.addEventListener("input", renderList);

  root.querySelector("#qol-mf-select-shown")?.addEventListener("click", () => {
    for (const d of getFilteredDocs()) selectedIds.add(d.id);
    renderList();
  });

  root.querySelector("#qol-mf-clear-sel")?.addEventListener("click", () => {
    selectedIds.clear();
    if (primaryDoc?.id) selectedIds.add(primaryDoc.id);
    renderList();
  });

  renderList();
}

let _contextHooksRegistered = false;

function resolveHookArgs(arg1, arg2, arg3) {
  if (Array.isArray(arg2)) return { app: arg1, options: arg2 };
  if (Array.isArray(arg3)) return { app: arg1, options: arg3 };
  return { app: arg1, options: null };
}

function registerDirectoryContextHook(cfg) {
  const id = Hooks.on(cfg.hook, (arg1, arg2, arg3) => {
    const { app, options } = resolveHookArgs(arg1, arg2, arg3);
    if (!Array.isArray(options)) return;
    if (isCompendiumDirectoryApp(app)) return;
    if (options.some((o) => o?._pf2eGmMoveToFolder)) return;

    options.push({
      _pf2eGmMoveToFolder: true,
      name: "Move to Folder...",
      icon: '<i class="fa-solid fa-folder-open"></i>',
      condition: (li) => {
        if (!game.user?.isGM || !isMoveToFolderEnabled()) return false;
        const entryId = resolveEntryId(li);
        if (!entryId) return false;
        const doc = cfg.collection()?.get?.(entryId);
        return Boolean(doc && !doc.pack);
      },
      callback: (li) => {
        if (!game.user?.isGM || !isMoveToFolderEnabled()) return;
        const entryId = resolveEntryId(li);
        const doc = cfg.collection()?.get?.(entryId);
        if (!doc || doc.pack) return;
        openMoveToFolderDialog({ docType: cfg.type, primaryDoc: doc, openBulkByDefault: false });
      }
    });
  });
  _moveFolderHookIds.push([cfg.hook, id]);
}

function registerFolderContextHook() {
  const id = Hooks.on("getFolderContextOptions", (arg1, arg2, arg3) => {
    const { app, options } = resolveHookArgs(arg1, arg2, arg3);
    if (!Array.isArray(options)) return;
    if (isCompendiumDirectoryApp(app)) return;
    if (options.some((o) => o?._pf2eGmBulkMoveInto)) return;

    options.push({
      _pf2eGmBulkMoveInto: true,
      name: "Bulk Move Items Here...",
      icon: '<i class="fa-solid fa-folder-tree"></i>',
      condition: (li) => {
        if (!game.user?.isGM || !isMoveToFolderEnabled()) return false;
        const folderId = resolveFolderId(li);
        if (!folderId) return false;
        const folder = game.folders?.get?.(folderId);
        return Boolean(folder && CONFIG_BY_TYPE.has(folder.type));
      },
      callback: (li) => {
        if (!game.user?.isGM || !isMoveToFolderEnabled()) return;
        const folderId = resolveFolderId(li);
        const folder = game.folders?.get?.(folderId);
        if (!folder || !CONFIG_BY_TYPE.has(folder.type)) return;
        openMoveToFolderDialog({
          docType: folder.type,
          preselectedFolder: folder,
          openBulkByDefault: true
        });
      }
    });
  });
  _moveFolderHookIds.push(["getFolderContextOptions", id]);
}

/**
 * Registers Foundry v14 directory context-menu hooks during `init` (before sidebar
 * directories run `_onFirstRender` and cache their ContextMenu entries).
 * Visibility is evaluated lazily on right-click via `condition` (zero idle overhead).
 */
export function registerQolInitHooks() {
  if (_contextHooksRegistered) return;
  _contextHooksRegistered = true;
  for (const cfg of DIRECTORY_CONFIGS) {
    registerDirectoryContextHook(cfg);
  }
  registerFolderContextHook();
}

export function setMoveToFolderEnabled(enabled) {
  // ContextMenu entries check `isMoveToFolderEnabled()` dynamically on right-click,
  // so toggling the setting takes effect immediately without requiring a reload.
  if (enabled && !_contextHooksRegistered) {
    registerQolInitHooks();
  }
}

export function initializeQolTweaks() {
  setCompactSheetHeadersEnabled(isCompactHeadersEnabled());
  setMoveToFolderEnabled(isMoveToFolderEnabled());
}
