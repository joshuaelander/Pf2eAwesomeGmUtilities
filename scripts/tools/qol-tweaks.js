/**
 * PF2e Awesome GM Utilities - Quality of Life (QoL) Improvements
 *
 * Lightweight, individually toggleable Foundry v14 / PF2e QoL enhancements with
 * zero idle overhead when disabled:
 *  1. Icon-Only Sheet Header Buttons (GM & Players, client setting)
 *  2. Right-Click "Move to Folder..." & Bulk Move (GM-only, world setting)
 *  3. Item Property Runes on Item Sheets (GM & Players, client setting)
 *  4. Item Property Runes on Actor Sheet Item Summaries (GM & Players, client setting)
 *  5. Weapon Base Damage Display below Price (GM & Players, client setting)
 *  6. Hide "Sell All Treasure" Button (world setting)
 *  7. Highlight Party-Known Creature Languages on NPC Sheets (GM-only, client setting)
 */

import { MODULE_ID } from "../constants.js";
import { escapeHtml, resolveHtmlRoot } from "../utils.js";

export const QOL_COMPACT_HEADERS_SETTING = "qolCompactSheetHeaders";
export const QOL_MOVE_TO_FOLDER_SETTING = "qolQuickMoveToFolder";
export const QOL_PROPERTY_RUNES_ITEM_SETTING = "qolPropertyRunesItemSheet";
export const QOL_PROPERTY_RUNES_ACTOR_SETTING = "qolPropertyRunesActorSheet";
export const QOL_WEAPON_BASE_DAMAGE_SETTING = "qolWeaponBaseDamage";
export const QOL_HIDE_SELL_ALL_SETTING = "qolHideSellAllTreasure";
export const QOL_HIGHLIGHT_LANGUAGES_SETTING = "qolHighlightKnownLanguages";

const COMPACT_BODY_CLASS = "pf2e-gm-compact-headers";
const HIDE_SELL_ALL_BODY_CLASS = "pf2e-gm-hide-sell-all";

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

export function isPropertyRunesItemSheetEnabled() {
  try {
    return Boolean(game.settings?.get(MODULE_ID, QOL_PROPERTY_RUNES_ITEM_SETTING));
  } catch {
    return true;
  }
}

export function isPropertyRunesActorSheetEnabled() {
  try {
    return Boolean(game.settings?.get(MODULE_ID, QOL_PROPERTY_RUNES_ACTOR_SETTING));
  } catch {
    return true;
  }
}

export function isWeaponBaseDamageEnabled() {
  try {
    return Boolean(game.settings?.get(MODULE_ID, QOL_WEAPON_BASE_DAMAGE_SETTING));
  } catch {
    return true;
  }
}

export function isHideSellAllTreasureEnabled() {
  try {
    return Boolean(game.settings?.get(MODULE_ID, QOL_HIDE_SELL_ALL_SETTING));
  } catch {
    return true;
  }
}

export function isHighlightKnownLanguagesEnabled() {
  try {
    return Boolean(game.settings?.get(MODULE_ID, QOL_HIGHLIGHT_LANGUAGES_SETTING));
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

  // Target AppV1 header links and non-native AppV2 direct top-bar controls (never dropdown items or native `.icon` controls)
  const buttons = header.querySelectorAll("a.header-button, :scope > button.header-control");
  for (const btn of buttons) {
    if (btn.closest(".controls-dropdown")) continue;
    if (btn.classList.contains("icon")) continue;
    const hasIcon = Boolean(btn.querySelector("i, svg, img"))
      || Array.from(btn.classList).some((c) => c.startsWith("fa-"));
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
    `<option value="" ${defaultTargetId === "" ? "selected" : ""}>Root (No Folder)</option>`,
    ...folders.map((f) =>
      `<option value="${escapeHtml(f.id)}" ${f.id === defaultTargetId ? "selected" : ""}>${escapeHtml(f.fullPath)}</option>`
    )
  ].join("");

  // Build source filter options for bulk list
  const sourceFilterOptionsHtml = [
    `<option value="root" selected>Unfoldered (Root)</option>`,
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
         <span>Currently in: ${escapeHtml(primaryDoc.folder?.name || "Root")}</span>
       </div>`
    : `<div class="qol-mf-summary">
         <strong>Move into ${escapeHtml(preselectedFolder?.name || "Folder")}</strong>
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
        <summary>${primaryDoc ? `Add More ${escapeHtml(cfg.plural)}` : `Select ${escapeHtml(cfg.plural)}`}</summary>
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
      listEl.innerHTML = `<div class="qol-mf-empty">No matching ${escapeHtml(cfg.plural.toLowerCase())}.</div>`;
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
      name: "Bulk Move Here...",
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

/* ------------------------------------------------------------------------- */
/* 3 & 4. ITEM PROPERTY RUNES (ITEM SHEET & ACTOR SHEET SUMMARIES)           */
/* ------------------------------------------------------------------------- */

const _runeItemHookIds = [];
const _runeActorHookIds = [];
const _boundActorRuneRoots = new WeakSet();
const _itemRuneRenderSeq = new WeakMap();

let _runeIndexPromise = null;
const _runeDocCache = new Map();

function camelToKebab(str) {
  return String(str || "")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[\s_]+/g, "-")
    .toLowerCase();
}

function getItemPropertyRunes(item) {
  const raw = item?.system?.runes?.property;
  if (!Array.isArray(raw) || raw.length === 0) return [];
  return raw.map((r) => String(r || "").trim()).filter(Boolean);
}

function getPropertyRuneConfig(slug, itemType) {
  const runesCfg = CONFIG.PF2E?.runes;
  if (!runesCfg) return null;
  if (itemType === "armor") {
    return runesCfg.armor?.property?.[slug] || runesCfg.weapon?.property?.[slug] || null;
  }
  if (itemType === "shield") {
    return runesCfg.shield?.property?.[slug] || runesCfg.armor?.property?.[slug] || runesCfg.weapon?.property?.[slug] || null;
  }
  return runesCfg.weapon?.property?.[slug] || runesCfg.armor?.property?.[slug] || null;
}

function buildRuneSlugCandidates(slug, cfg) {
  const candidates = new Set();
  if (cfg?.slug) candidates.add(String(cfg.slug).toLowerCase());
  const kebab = camelToKebab(slug);
  if (kebab) candidates.add(kebab);

  // PF2e stores e.g. `greaterFlaming` in item.system.runes.property, while the
  // equipment compendium slug is `flaming-greater` (tier as suffix).
  const tierMatch = kebab.match(/^(lesser|moderate|greater|major|true)-(.+)$/);
  if (tierMatch) {
    candidates.add(`${tierMatch[2]}-${tierMatch[1]}`);
  }
  const suffixMatch = kebab.match(/^(.+)-(lesser|moderate|greater|major|true)$/);
  if (suffixMatch) {
    candidates.add(`${suffixMatch[2]}-${suffixMatch[1]}`);
  }

  return Array.from(candidates);
}

function getRunePackIndex() {
  if (!_runeIndexPromise) {
    const pack = game.packs?.get?.("pf2e.equipment-srd");
    if (!pack) return Promise.resolve(null);
    _runeIndexPromise = pack.getIndex({ fields: ["system.slug"] }).then((index) => {
      const bySlug = new Map();
      const byName = new Map();
      for (const entry of index) {
        const s = String(entry?.system?.slug || "").toLowerCase();
        const n = String(entry?.name || "").toLowerCase();
        if (s && !bySlug.has(s)) bySlug.set(s, entry);
        if (n && !byName.has(n)) byName.set(n, entry);
      }
      return { pack, bySlug, byName };
    }).catch((err) => {
      _runeIndexPromise = null;
      console.warn("PF2e Awesome GM Utilities | Failed indexing equipment compendium for property runes:", err);
      return null;
    });
  }
  return _runeIndexPromise;
}

async function resolvePropertyRuneData(slug, itemType) {
  const cacheKey = `${itemType || "any"}:${slug}`;
  if (_runeDocCache.has(cacheKey)) return _runeDocCache.get(cacheKey);

  const cfg = getPropertyRuneConfig(slug, itemType);
  const localizedName = cfg?.name
    ? game.i18n.localize(cfg.name)
    : camelToKebab(slug).replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

  let result = { name: localizedName, rawDesc: "", uuid: "" };

  try {
    const lookup = await getRunePackIndex();
    if (lookup) {
      let hit = null;
      for (const cand of buildRuneSlugCandidates(slug, cfg)) {
        hit = lookup.bySlug.get(cand);
        if (hit) break;
      }
      if (!hit && localizedName) {
        const normName = localizedName.toLowerCase();
        hit = lookup.byName.get(normName);
        if (!hit) {
          // Try "Greater Flaming" <-> "Flaming (Greater)"
          const mPrefix = normName.match(/^(lesser|moderate|greater|major|true)\s+(.+)$/);
          if (mPrefix) hit = lookup.byName.get(`${mPrefix[2]} (${mPrefix[1]})`);
          const mParen = !hit && normName.match(/^(.+?)\s*\((lesser|moderate|greater|major|true)\)$/);
          if (mParen) hit = lookup.byName.get(`${mParen[2]} ${mParen[1]}`);
        }
      }
      if (hit) {
        const doc = await lookup.pack.getDocument(hit._id);
        if (doc) {
          result = {
            name: doc.name || localizedName,
            rawDesc: String(doc.system?.description?.value || ""),
            uuid: doc.uuid || ""
          };
        }
      }
    }
  } catch (err) {
    console.warn("PF2e Awesome GM Utilities | Failed resolving property rune:", slug, err);
  }

  _runeDocCache.set(cacheKey, result);
  return result;
}

async function enrichPf2eHtml(html, relativeTo = null) {
  if (!html) return "";
  try {
    const impl = foundry?.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
    if (typeof impl?.enrichHTML === "function") {
      return await impl.enrichHTML(html, {
        async: true,
        rollData: relativeTo?.getRollData?.() ?? {},
        relativeTo: relativeTo || undefined
      });
    }
  } catch { /* fallback to raw HTML */ }
  return html;
}

async function buildPropertyRunesSection(item, { compact = false } = {}) {
  const slugs = getItemPropertyRunes(item);
  if (!slugs.length) return null;

  const resolved = await Promise.all(slugs.map((s) => resolvePropertyRuneData(s, item.type)));
  const entries = [];
  for (const r of resolved) {
    const descHtml = r.rawDesc ? await enrichPf2eHtml(r.rawDesc, item) : "";
    entries.push({ ...r, descHtml });
  }

  const wrapper = document.createElement("div");
  wrapper.className = compact ? "pf2e-qol-rune-descs is-compact" : "pf2e-qol-rune-descs";
  wrapper.dataset.pf2eQolRuneSig = slugs.join(",");

  const heading = document.createElement("h4");
  heading.className = "pf2e-qol-rune-heading";
  heading.textContent = entries.length === 1 ? "Property Rune" : "Property Runes";
  wrapper.appendChild(heading);

  for (const entry of entries) {
    const card = document.createElement("div");
    card.className = "pf2e-qol-rune-entry";

    const title = document.createElement("div");
    title.className = "pf2e-qol-rune-name";
    if (entry.uuid) {
      const link = document.createElement("a");
      link.className = "content-link pf2e-qol-rune-link";
      link.dataset.link = "";
      link.dataset.uuid = entry.uuid;
      link.dataset.type = "Item";
      link.textContent = entry.name;
      title.appendChild(link);
    } else {
      title.textContent = entry.name;
    }
    card.appendChild(title);

    if (entry.descHtml) {
      const body = document.createElement("div");
      body.className = "pf2e-qol-rune-body";
      body.innerHTML = entry.descHtml;
      card.appendChild(body);
    }
    wrapper.appendChild(card);
  }

  return wrapper;
}

async function injectPropertyRunesOnItemSheet(app, html) {
  if (!isPropertyRunesItemSheetEnabled()) return;
  const item = app?.item ?? app?.document;
  if (!item) return;
  if (!game.user?.isGM && item.isIdentified === false) return;

  const root = resolveHtmlRoot(html) || resolveHtmlRoot(app?.element);
  if (!root) return;

  // Clear stale block and layout class first
  root.querySelectorAll(".pf2e-qol-rune-descs").forEach((el) => el.remove());
  root.querySelectorAll(".pf2e-qol-has-runes").forEach((el) => el.classList.remove("pf2e-qol-has-runes"));

  const slugs = getItemPropertyRunes(item);
  if (!slugs.length) return;

  const seq = (_itemRuneRenderSeq.get(root) || 0) + 1;
  _itemRuneRenderSeq.set(root, seq);

  const section = await buildPropertyRunesSection(item, { compact: false });
  if (!section || !root.isConnected || _itemRuneRenderSeq.get(root) !== seq) return;

  // Append as a read-only sibling at the bottom of the Description tab (NEVER inside <prose-mirror> / .editor-content)
  const descTab = root.querySelector('.tab[data-tab="description"], .tab.description, section.description, .item-description');
  if (!descTab) return;

  descTab.querySelectorAll(".pf2e-qol-rune-descs").forEach((el) => el.remove());
  descTab.classList.add("pf2e-qol-has-runes");
  descTab.appendChild(section);
}

function isSummaryPopulatedByPf2e(summaryEl) {
  if (!summaryEl || summaryEl.hidden || summaryEl.style.display === "none") return false;
  return Array.from(summaryEl.children).some(
    (child) => !child.classList.contains("pf2e-qol-rune-descs") && String(child.textContent || "").trim().length > 0
  );
}

async function injectPropertyRunesIntoSummary(summaryEl, item) {
  if (!summaryEl || !item || !isPropertyRunesActorSheetEnabled()) return;
  if (!game.user?.isGM && item.isIdentified === false) return;
  // Never inject into an empty or hidden PF2e `.item-summary` stub before PF2e renders its own traits/price/description
  if (!isSummaryPopulatedByPf2e(summaryEl)) return;

  const slugs = getItemPropertyRunes(item);
  if (!slugs.length) return;

  const sig = slugs.join(",");
  const existing = summaryEl.querySelector(".pf2e-qol-rune-descs");
  if (existing && existing.dataset.pf2eQolRuneSig === sig) return;
  if (existing) existing.remove();

  // Guard concurrent async calls on the same summary element
  if (summaryEl.dataset.pf2eQolRunePending === sig) return;
  summaryEl.dataset.pf2eQolRunePending = sig;

  try {
    const section = await buildPropertyRunesSection(item, { compact: true });
    if (!section || !summaryEl.isConnected || !isPropertyRunesActorSheetEnabled()) return;
    if (!isSummaryPopulatedByPf2e(summaryEl)) return;
    summaryEl.querySelectorAll(".pf2e-qol-rune-descs").forEach((el) => el.remove());
    summaryEl.appendChild(section);
  } finally {
    delete summaryEl.dataset.pf2eQolRunePending;
  }
}

function findSummaryForRow(row) {
  if (!row) return null;
  const host = row.closest("li") || row;
  return host.querySelector(":scope > .item-summary, .item-summary");
}

function attachActorSheetRuneListener(app, html) {
  if (!isPropertyRunesActorSheetEnabled()) return;
  const actor = app?.actor ?? app?.document;
  if (!actor?.items) return;

  const root = resolveHtmlRoot(html) || resolveHtmlRoot(app?.element);
  if (!root) return;

  // Populate only already-expanded & PF2e-populated item summaries
  for (const summary of root.querySelectorAll(".item-summary")) {
    if (!isSummaryPopulatedByPf2e(summary)) continue;
    const row = summary.closest("[data-item-id]");
    const itemId = row?.dataset?.itemId;
    if (!itemId) continue;
    const item = actor.items.get(itemId);
    if (item && getItemPropertyRunes(item).length > 0) {
      injectPropertyRunesIntoSummary(summary, item);
    }
  }

  if (_boundActorRuneRoots.has(root)) return;
  _boundActorRuneRoots.add(root);

  // Use capture phase so PF2e click handlers calling stopPropagation() never block detection
  root.addEventListener("click", (event) => {
    if (!isPropertyRunesActorSheetEnabled()) return;
    const row = event.target?.closest?.("[data-item-id]");
    if (!row || !root.contains(row)) return;
    const itemId = row.dataset.itemId;
    if (!itemId) return;
    const liveActor = app?.actor ?? app?.document;
    const item = liveActor?.items?.get?.(itemId);
    if (!item || getItemPropertyRunes(item).length === 0) return;

    const host = row.closest("li") || row;
    const tryInject = () => {
      const summary = findSummaryForRow(row);
      if (isSummaryPopulatedByPf2e(summary) && !summary.querySelector(".pf2e-qol-rune-descs")) {
        injectPropertyRunesIntoSummary(summary, item);
      }
    };

    // Keep observer alive briefly (2s) so even multi-pass async summary updates keep our rune box below PF2e's text
    const observer = new MutationObserver(() => {
      tryInject();
    });
    observer.observe(host, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["hidden", "style", "class"]
    });
    requestAnimationFrame(tryInject);
    setTimeout(() => {
      tryInject();
      observer.disconnect();
    }, 2000);
  }, { capture: true, passive: true });
}

function getAllOpenApps() {
  const apps = new Set();
  if (ui?.windows) {
    for (const app of Object.values(ui.windows)) apps.add(app);
  }
  if (foundry?.applications?.instances) {
    for (const app of foundry.applications.instances.values()) apps.add(app);
  }
  return apps;
}

export function setPropertyRunesItemSheetEnabled(enabled) {
  while (_runeItemHookIds.length > 0) {
    const [hookName, id] = _runeItemHookIds.pop();
    Hooks.off(hookName, id);
  }

  if (enabled) {
    for (const hookName of ["renderItemSheetPF2e", "renderWeaponSheetPF2e", "renderArmorSheetPF2e", "renderItemSheet"]) {
      const id = Hooks.on(hookName, (app, html) => {
        injectPropertyRunesOnItemSheet(app, html);
      });
      _runeItemHookIds.push([hookName, id]);
    }
    for (const app of getAllOpenApps()) {
      const item = app?.item ?? app?.document;
      if (item?.documentName === "Item") {
        injectPropertyRunesOnItemSheet(app, app.element);
      }
    }
  } else {
    document.querySelectorAll(".sheet.item .pf2e-qol-rune-descs, .item.sheet .pf2e-qol-rune-descs").forEach((el) => el.remove());
    document.querySelectorAll(".pf2e-qol-has-runes").forEach((el) => el.classList.remove("pf2e-qol-has-runes"));
  }
}

export function setPropertyRunesActorSheetEnabled(enabled) {
  while (_runeActorHookIds.length > 0) {
    const [hookName, id] = _runeActorHookIds.pop();
    Hooks.off(hookName, id);
  }

  if (enabled) {
    for (const hookName of ["renderActorSheetPF2e", "renderCharacterSheetPF2e", "renderNPCSheetPF2e", "renderPartySheetPF2e", "renderLootSheetPF2e", "renderActorSheet"]) {
      const id = Hooks.on(hookName, (app, html) => {
        attachActorSheetRuneListener(app, html);
      });
      _runeActorHookIds.push([hookName, id]);
    }
    for (const app of getAllOpenApps()) {
      const actor = app?.actor ?? app?.document;
      if (actor?.documentName === "Actor") {
        attachActorSheetRuneListener(app, app.element);
      }
    }
  } else {
    document.querySelectorAll(".item-summary .pf2e-qol-rune-descs").forEach((el) => el.remove());
  }
}

/* ------------------------------------------------------------------------- */
/* 5. WEAPON BASE DAMAGE DISPLAY (BELOW PRICE ON WEAPON SHEETS)              */
/* ------------------------------------------------------------------------- */

const _weaponDamageHookIds = [];

function localizeDamageType(slug) {
  const key = String(slug || "").trim().toLowerCase();
  if (!key) return "";
  const cfg = CONFIG.PF2E?.damageTypes?.[key];
  if (cfg) return game.i18n.localize(cfg);
  return key.charAt(0).toUpperCase() + key.slice(1);
}

function computeWeaponBaseDamageDisplay(item) {
  if (!item || item.type !== "weapon") return null;
  const srcDmg = item._source?.system?.damage || {};
  const sysDmg = item.system?.damage || {};
  const baseDmg = item.baseDamage || {};

  const die = String(baseDmg.die || sysDmg.die || srcDmg.die || "").trim();
  if (!die) return null;

  const srcDice = Number(srcDmg.dice ?? sysDmg.dice ?? 0);
  const derivedDice = Number(baseDmg.dice ?? sysDmg.dice ?? srcDice);
  const striking = Math.max(0, Number(item.system?.runes?.striking ?? 0));
  const totalDice = Math.max(derivedDice, srcDice > 0 ? srcDice + striking : 0);
  if (!Number.isFinite(totalDice) || totalDice <= 0) return null;

  const dmgTypeSlug = baseDmg.damageType || sysDmg.damageType || srcDmg.damageType || "";
  const dmgTypeLabel = localizeDamageType(dmgTypeSlug);
  const mod = Number(baseDmg.modifier ?? 0);
  const modText = mod > 0 ? `+${mod}` : (mod < 0 ? `${mod}` : "");

  let mainText = `${totalDice}${die}${modText}${dmgTypeLabel ? ` ${dmgTypeLabel}` : ""}`;

  // Check for PF2e Two-Hand trait (e.g. `two-hand-d10`)
  const traits = Array.isArray(item.system?.traits?.value) ? item.system.traits.value : [];
  const twoHandTrait = traits.find((t) => /^two-hand-d\d+$/i.test(String(t)));
  if (twoHandTrait) {
    const thDie = String(twoHandTrait).replace(/^two-hand-/i, "").toLowerCase();
    mainText += ` (2H: ${totalDice}${thDie}${modText})`;
  }

  const strikingLabels = ["", "Striking", "Greater Striking", "Major Striking"];
  const baseDiceText = `${srcDice || 1}${die}`;
  const tooltip = striking > 0
    ? `Base ${baseDiceText} + ${strikingLabels[striking] || `Striking ${striking}`} (+${striking} ${striking === 1 ? "die" : "dice"})`
    : `Base weapon damage (${baseDiceText})`;

  return { text: mainText, tooltip };
}

function injectWeaponBaseDamage(app, html) {
  if (!isWeaponBaseDamageEnabled()) return;
  const item = app?.item ?? app?.document;
  if (!item || item.type !== "weapon") return;

  const root = resolveHtmlRoot(html) || resolveHtmlRoot(app?.element);
  if (!root) return;

  root.querySelectorAll(".pf2e-qol-weapon-damage").forEach((el) => el.remove());

  const info = computeWeaponBaseDamageDisplay(item);
  if (!info) return;

  // Anchor directly below the Price row in the PF2e weapon sheet sidebar
  const priceField = root.querySelector(
    'input[name="system.price.value"], [data-property="system.price.value"], .inventory-details .price input, .sheet-sidebar .price input'
  );
  const priceRow = priceField?.closest?.(".form-group, li, .price, .detail-item")
    || root.querySelector(".inventory-details .price, .sheet-sidebar .inventory-details .form-group:last-of-type");

  const container = priceRow ? null : root.querySelector(".sheet-sidebar .inventory-details, .sidebar .inventory-details, .inventory-details");
  if (!priceRow && !container) return;

  const row = document.createElement("div");
  row.className = "form-group pf2e-qol-weapon-damage";
  row.dataset.tooltip = info.tooltip;
  row.innerHTML = `
    <label>Base Damage</label>
    <span class="pf2e-qol-weapon-damage-val">${escapeHtml(info.text)}</span>
  `;

  if (priceRow && priceRow.parentElement) {
    priceRow.insertAdjacentElement("afterend", row);
  } else if (container) {
    container.appendChild(row);
  }
}

export function setWeaponBaseDamageEnabled(enabled) {
  while (_weaponDamageHookIds.length > 0) {
    const [hookName, id] = _weaponDamageHookIds.pop();
    Hooks.off(hookName, id);
  }

  if (enabled) {
    for (const hookName of ["renderWeaponSheetPF2e", "renderItemSheetPF2e", "renderItemSheet"]) {
      const id = Hooks.on(hookName, (app, html) => {
        injectWeaponBaseDamage(app, html);
      });
      _weaponDamageHookIds.push([hookName, id]);
    }
    for (const app of getAllOpenApps()) {
      const item = app?.item ?? app?.document;
      if (item?.type === "weapon") {
        injectWeaponBaseDamage(app, app.element);
      }
    }
  } else {
    document.querySelectorAll(".pf2e-qol-weapon-damage").forEach((el) => el.remove());
  }
}

/* ------------------------------------------------------------------------- */
/* 6. HIDE "SELL ALL TREASURE" BUTTON                                        */
/* ------------------------------------------------------------------------- */

const _sellAllHookIds = [];

function tagSellAllButtons(rootEl) {
  if (!(rootEl instanceof HTMLElement)) return;
  const candidates = rootEl.querySelectorAll(
    '[data-action*="sell-all"], [data-action*="sellAll"], .sell-all-treasure, .inventory button, .inventory a, .tab.inventory button, .tab.inventory a'
  );
  for (const el of candidates) {
    const action = String(el.dataset?.action || "").toLowerCase();
    const label = String(el.dataset?.tooltip || el.getAttribute("title") || el.textContent || "").trim().toLowerCase();
    if (
      action.includes("sell-all")
      || action.includes("sellall")
      || el.classList.contains("sell-all-treasure")
      || label === "sell all treasure"
    ) {
      el.classList.add("pf2e-qol-hidden-sell-all");
    }
  }
}

export function setHideSellAllTreasureEnabled(enabled) {
  const on = Boolean(enabled);
  if (typeof document !== "undefined" && document.body) {
    document.body.classList.toggle(HIDE_SELL_ALL_BODY_CLASS, on);
  }

  while (_sellAllHookIds.length > 0) {
    const [hookName, id] = _sellAllHookIds.pop();
    Hooks.off(hookName, id);
  }

  if (on) {
    for (const hookName of ["renderActorSheetPF2e", "renderCharacterSheetPF2e", "renderPartySheetPF2e", "renderLootSheetPF2e", "renderActorSheet"]) {
      const id = Hooks.on(hookName, (app, html) => {
        const root = resolveHtmlRoot(html) || resolveHtmlRoot(app?.element);
        if (root) tagSellAllButtons(root);
      });
      _sellAllHookIds.push([hookName, id]);
    }
    document.querySelectorAll(".actor.sheet, .sheet.actor").forEach((el) => tagSellAllButtons(el));
  }
}

/* ------------------------------------------------------------------------- */
/* 7. HIGHLIGHT PARTY-KNOWN CREATURE LANGUAGES (NPC SHEETS, GM-ONLY)         */
/* ------------------------------------------------------------------------- */

const _langHighlightHookIds = [];

function getActivePartyCharacters() {
  // 1. Native PF2e Active Party members
  const nativeParty = game.actors?.party?.members;
  if (Array.isArray(nativeParty) && nativeParty.length > 0) {
    const pcs = nativeParty.filter((a) => a?.type === "character");
    if (pcs.length > 0) return pcs;
  }

  // 2. Actor folder named "Party" / "PCs" / "Player Characters"
  const partyFolder = (game.folders || []).find((f) =>
    f.type === "Actor" && /^(the\s+)?(party|pcs|player\s+characters)$/i.test(String(f.name || "").trim())
  );
  if (partyFolder) {
    const folderPcs = (game.actors || []).filter((a) => a.type === "character" && a.folder?.id === partyFolder.id);
    if (folderPcs.length > 0) return folderPcs;
  }

  // 3. Fallback: player-owned character actors
  return (game.actors || []).filter((a) => a.type === "character" && a.hasPlayerOwner);
}

function buildPartyLanguageData() {
  const pcs = getActivePartyCharacters();
  const pcNames = pcs.map((pc) => String(pc.name || "PC").trim()).sort((a, b) => a.localeCompare(b));
  const map = new Map();
  const cfgLangs = CONFIG.PF2E?.languages || {};

  const addSpeaker = (rawKey, pcName) => {
    const key = String(rawKey || "").trim().toLowerCase();
    if (!key) return;
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(pcName);
  };

  for (const pc of pcs) {
    const pcName = String(pc.name || "PC").trim();
    const langObj = pc.system?.details?.languages || pc.system?.traits?.languages || {};
    const values = Array.isArray(langObj.value) ? langObj.value : [];

    for (const slug of values) {
      const s = String(slug || "").trim().toLowerCase();
      if (!s) continue;
      addSpeaker(s, pcName);
      const locKey = cfgLangs[s];
      if (locKey) {
        addSpeaker(game.i18n.localize(locKey), pcName);
      }
    }

    // Also include custom languages (comma/semicolon separated)
    const customStr = String(langObj.details || langObj.custom || "").trim();
    if (customStr) {
      for (const part of customStr.split(/[,;]+/)) {
        const cleaned = part.replace(/\(.*?\)/g, "").trim();
        if (cleaned) addSpeaker(cleaned, pcName);
      }
    }
  }

  return { map, pcNames };
}

function buildLanguageTooltipHtml(speakersSet, allPcNames) {
  const total = allPcNames.length;
  const known = allPcNames.filter((n) => speakersSet?.has(n));
  const unknown = allPcNames.filter((n) => !speakersSet?.has(n));
  const header = `<strong>${known.length} / ${total} members</strong>`;
  const rows = [
    ...known.map((n) => `<div class="pf2e-qol-lang-tip-known">${escapeHtml(n)}</div>`),
    ...unknown.map((n) => `<div class="pf2e-qol-lang-tip-unknown">${escapeHtml(n)}</div>`)
  ];
  return `<div class="pf2e-qol-lang-tip">${header}${rows.join("")}</div>`;
}

function findNpcLanguagesContainer(root) {
  // 1. Standard PF2e NPC sheet `.languages` section body
  const body = root.querySelector(
    '.languages .section-body, .section-container.languages .section-body, section.languages .section-body, .languages .tags, .languages .list'
  );
  if (body) return body;

  // 2. Fallback: locate the "LANGUAGES" heading on the NPC sheet and grab its sibling/parent section body
  for (const heading of root.querySelectorAll("h3, h4, header, .section-header, label")) {
    if (String(heading.textContent || "").trim().toUpperCase() === "LANGUAGES") {
      const section = heading.closest(".section-container, section, .side-bar-section, .subsection, .languages") || heading.parentElement;
      if (!section) continue;
      const secBody = section.querySelector(".section-body, .tags, .list");
      if (secBody) return secBody;
      if (heading.nextElementSibling) return heading.nextElementSibling;
    }
  }
  return null;
}

function clearNpcLanguageHighlights(root) {
  if (!(root instanceof HTMLElement)) return;
  // Unwrap any text-node wrapper spans we created
  const parentsToNormalize = new Set();
  for (const chip of root.querySelectorAll("span.pf2e-qol-lang-chip")) {
    const parent = chip.parentNode;
    if (parent) {
      parentsToNormalize.add(parent);
      chip.replaceWith(document.createTextNode(chip.textContent || ""));
    }
  }
  for (const p of parentsToNormalize) p.normalize();

  for (const el of root.querySelectorAll(".pf2e-qol-lang-known, .pf2e-qol-lang-single, .pf2e-qol-lang-unknown")) {
    el.classList.remove("pf2e-qol-lang-known", "pf2e-qol-lang-single", "pf2e-qol-lang-unknown");
    if (el.dataset.pf2eQolLangTip === "1") {
      delete el.dataset.tooltip;
      delete el.dataset.tooltipHtml;
      delete el.dataset.pf2eQolLangTip;
    }
  }
}

function resolveSpeakersForLanguageText(rawSlug, rawText, langMap, npcLangNameToSlug, cfgLangs) {
  const slug = String(rawSlug || "").trim().toLowerCase();
  const full = String(rawText || "").trim().toLowerCase();
  const base = full.replace(/\(.*?\)/g, "").replace(/[.;:]+$/, "").trim();
  if (!base || base === "none" || base === "—" || base === "-") return { skip: true, speakers: null };

  let speakers = (slug && langMap.get(slug)) || langMap.get(full) || langMap.get(base) || null;
  if (!speakers && slug && cfgLangs[slug]) {
    speakers = langMap.get(game.i18n.localize(cfgLangs[slug]).toLowerCase()) || null;
  }
  if (!speakers && npcLangNameToSlug.has(base)) {
    const mappedSlug = npcLangNameToSlug.get(base);
    speakers = langMap.get(mappedSlug) || null;
  }
  return { skip: false, speakers };
}

function applyLanguageHighlight(el, speakers, allPcNames) {
  const count = speakers?.size || 0;
  if (count > 1) {
    el.classList.add("pf2e-qol-lang-known");
  } else if (count === 1) {
    el.classList.add("pf2e-qol-lang-single");
  } else {
    el.classList.add("pf2e-qol-lang-unknown");
  }
  el.dataset.tooltipHtml = buildLanguageTooltipHtml(speakers, allPcNames);
  el.dataset.pf2eQolLangTip = "1";
}

function highlightNpcKnownLanguages(app, html) {
  if (!game.user?.isGM || !isHighlightKnownLanguagesEnabled()) return;
  const actor = app?.actor ?? app?.document;
  if (!actor || actor.type !== "npc") return;

  const root = resolveHtmlRoot(html) || resolveHtmlRoot(app?.element);
  if (!root) return;

  clearNpcLanguageHighlights(root);

  const container = findNpcLanguagesContainer(root);
  if (!container) return;

  const { map: langMap, pcNames } = buildPartyLanguageData();
  if (pcNames.length === 0) return;

  const cfgLangs = CONFIG.PF2E?.languages || {};
  const npcLangNameToSlug = new Map();
  const npcLangValues = Array.isArray(actor.system?.details?.languages?.value)
    ? actor.system.details.languages.value
    : [];
  for (const s of npcLangValues) {
    const slug = String(s || "").trim().toLowerCase();
    if (!slug) continue;
    npcLangNameToSlug.set(slug, slug);
    if (cfgLangs[slug]) {
      npcLangNameToSlug.set(game.i18n.localize(cfgLangs[slug]).toLowerCase(), slug);
    }
  }

  // Path A: Structured tag elements (e.g., `.tag`, `li.tag`, `.tagify__tag`)
  const tagEls = Array.from(container.querySelectorAll(".tag, li.tag, .tagify__tag")).filter(
    (el) => !el.matches("a, button, .tag_secondary, .edit") && !el.querySelector("i.fa-plus, i.fa-pen-to-square")
  );
  if (tagEls.length > 0) {
    for (const tagEl of tagEls) {
      const rawSlug = tagEl.dataset?.slug || tagEl.getAttribute("data-slug") || tagEl.getAttribute("value") || "";
      const { skip, speakers } = resolveSpeakersForLanguageText(rawSlug, tagEl.textContent, langMap, npcLangNameToSlug, cfgLangs);
      if (!skip) applyLanguageHighlight(tagEl, speakers, pcNames);
    }
    return;
  }

  // Path B: Plain comma/semicolon-separated text inside `.languages .section-body` (standard PF2e NPC sheet)
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const textNodes = [];
  let node;
  while ((node = walker.nextNode())) {
    if (!node.nodeValue || !node.nodeValue.trim()) continue;
    const parentEl = node.parentElement;
    if (!parentEl || parentEl.closest("a, button, input, textarea, select, .controls, .section-header, .pf2e-qol-lang-chip")) continue;
    textNodes.push(node);
  }

  for (const textNode of textNodes) {
    const raw = textNode.nodeValue;
    const parts = raw.split(/([,;]\s*)/);
    const frag = document.createDocumentFragment();
    let changed = false;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!part) continue;
      if (/^[,;]\s*$/.test(part)) {
        frag.appendChild(document.createTextNode(part));
        continue;
      }

      const leadMatch = part.match(/^(\s*)([\s\S]*?)(\s*)$/);
      const lead = leadMatch ? leadMatch[1] : "";
      const core = leadMatch ? leadMatch[2] : part.trim();
      const trail = leadMatch ? leadMatch[3] : "";

      const { skip, speakers } = resolveSpeakersForLanguageText("", core, langMap, npcLangNameToSlug, cfgLangs);
      if (skip) {
        frag.appendChild(document.createTextNode(part));
        continue;
      }

      if (lead) frag.appendChild(document.createTextNode(lead));
      const span = document.createElement("span");
      span.className = "pf2e-qol-lang-chip";
      span.textContent = core;
      applyLanguageHighlight(span, speakers, pcNames);
      frag.appendChild(span);
      if (trail) frag.appendChild(document.createTextNode(trail));
      changed = true;
    }

    if (changed) {
      textNode.replaceWith(frag);
    }
  }
}

export function setHighlightKnownLanguagesEnabled(enabled) {
  while (_langHighlightHookIds.length > 0) {
    const [hookName, id] = _langHighlightHookIds.pop();
    Hooks.off(hookName, id);
  }

  if (enabled && game.user?.isGM) {
    for (const hookName of ["renderNPCSheetPF2e", "renderActorSheetPF2e", "renderActorSheet", "renderActorSheetV2"]) {
      const id = Hooks.on(hookName, (app, html) => {
        highlightNpcKnownLanguages(app, html);
      });
      _langHighlightHookIds.push([hookName, id]);
    }
    for (const app of getAllOpenApps()) {
      const actor = app?.actor ?? app?.document;
      if (actor?.type === "npc") {
        highlightNpcKnownLanguages(app, app.element);
      }
    }
  } else {
    document.querySelectorAll(".actor.sheet, .sheet.actor").forEach((el) => clearNpcLanguageHighlights(el));
  }
}

export function initializeQolTweaks() {
  setCompactSheetHeadersEnabled(isCompactHeadersEnabled());
  setMoveToFolderEnabled(isMoveToFolderEnabled());
  setPropertyRunesItemSheetEnabled(isPropertyRunesItemSheetEnabled());
  setPropertyRunesActorSheetEnabled(isPropertyRunesActorSheetEnabled());
  setWeaponBaseDamageEnabled(isWeaponBaseDamageEnabled());
  setHideSellAllTreasureEnabled(isHideSellAllTreasureEnabled());
  setHighlightKnownLanguagesEnabled(isHighlightKnownLanguagesEnabled());
}
