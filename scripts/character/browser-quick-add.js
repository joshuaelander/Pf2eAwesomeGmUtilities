/**
 * PF2e Awesome GM Utilities — Compendium Browser Quick-Add
 *
 * Lightweight subcategory of PF2e Character Checker that adds a clean `Add` button
 * to PF2e Compendium Browser rows (Feats, Spells, and Equipment without native
 * Take/Buy buttons) for both GMs and Players (for characters they own).
 *
 * Zero idle overhead:
 *  - When disabled by GM in Module Settings, all hooks and observers are torn down.
 *  - When enabled, the MutationObserver ONLY runs while `#compendium-browser` is open
 *    and disconnects immediately on `closeCompendiumBrowser`.
 */

import { MODULE_ID } from "../constants.js";
import { escapeHtml } from "../utils.js";
import { extractGroupSlots } from "./character-checker-engine.js";

export const BROWSER_QUICK_ADD_ENABLE_SETTING = "enableBrowserQuickAdd";
export const BROWSER_QUICK_ADD_CLOSE_FEATS_SETTING = "browserQuickAddCloseFeats";
export const BROWSER_QUICK_ADD_CLOSE_OTHER_SETTING = "browserQuickAddCloseOther";

const SUPPORTED_TABS = new Set(["feat", "spell", "equipment"]);
const STACKABLE_TYPES = new Set(["consumable", "treasure"]);

/* ------------------------------------------------------------------------- */
/* Settings Helpers                                                          */
/* ------------------------------------------------------------------------- */

export function isBrowserQuickAddEnabled() {
  try {
    return Boolean(game.settings?.get(MODULE_ID, BROWSER_QUICK_ADD_ENABLE_SETTING));
  } catch {
    return true;
  }
}

export function shouldAutoCloseBrowser(tabName) {
  try {
    if (tabName === "feat") {
      return Boolean(game.settings?.get(MODULE_ID, BROWSER_QUICK_ADD_CLOSE_FEATS_SETTING));
    }
    return Boolean(game.settings?.get(MODULE_ID, BROWSER_QUICK_ADD_CLOSE_OTHER_SETTING));
  } catch {
    return tabName === "feat";
  }
}

/* ------------------------------------------------------------------------- */
/* Runtime Stylesheet Fallback (Hot-Reload Friendly)                         */
/* ------------------------------------------------------------------------- */

let _stylesheetLoaded = false;

function ensureStylesheet() {
  if (_stylesheetLoaded || typeof document === "undefined") return;
  const href = `modules/${MODULE_ID}/styles/browser-quick-add.css`;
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
/* State (Zero Persistence Overhead; Cleared on Close / Disable)             */
/* ------------------------------------------------------------------------- */

let _hooksActive = false;
let _hookIds = []; // [[hookName, id], ...]

// Active Compendium Browser session handles
let _activeBrowserApp = null;
let _activeBrowserRoot = null;
let _activeObserver = null;
let _rafPending = 0;
let _delegatedClickHandler = null;
let _lastRenderedBarSig = "";
const _recentlyAddedKeys = new Set(); // `${actorId}:${uuid}`

// Lightweight O(1) lookup cache built directly from PF2e's already-loaded `tab.indexData`
// so Svelte 5 rows without `data-*-uuid` DOM attributes resolve cleanly in <0.01ms.
const _tabIndexLookupCache = new Map(); // tabName -> { ref, len, byNameLevel, byNameImg, byName }

// Target actor & slot context captured from Character Sheets / Spell Preparation or top bar dropdowns
const _state = {
  selectedActorId: "",
  userPickedActorInSession: false,
  lastActiveSheetActorId: "",
  lastActiveSpellEntryId: "",
  featSlotChoice: "auto", // "auto" | "bonus" | concrete slotId (e.g. "class-4")
  spellEntryId: "",
  clickedSpellRank: null, // number (0 = cantrip, 1..10 = rank) captured from clicked magnifying glass, or null
  equipmentMode: "inventory", // "inventory" | "formula"
  userOverrodeChoice: false,
  sheetContext: null // { actorId, kind, featGroupId, featSlotId, featLevel, spellEntryId, spellRank, ts }
};

/**
 * Allows other tools (e.g. Character Checker / Level Planner) to seed the active
 * Compendium Browser quick-add target right before opening the browser.
 */
export function setBrowserQuickAddContext(ctx = {}) {
  if (!ctx || !ctx.actorId) return;
  _state.sheetContext = {
    actorId: ctx.actorId,
    kind: ctx.kind || "",
    featGroupId: ctx.featGroupId || "",
    featSlotId: ctx.featSlotId || "",
    featLevel: ctx.featLevel ?? null,
    spellEntryId: ctx.spellEntryId || "",
    spellRank: ctx.spellRank ?? null,
    ts: Date.now()
  };
  _state.selectedActorId = ctx.actorId;
  _state.lastActiveSheetActorId = ctx.actorId;
  _state.userPickedActorInSession = false;

  const actor = game.actors?.get(ctx.actorId);
  if (ctx.featSlotId) {
    _state.featSlotChoice = ctx.featSlotId;
  } else if (ctx.featGroupId && actor) {
    const emptySlots = collectEmptyFeatSlots(actor);
    const wantedGroup = String(ctx.featGroupId).toLowerCase();
    const match = emptySlots.find(s =>
      s.groupIdLower === wantedGroup && (ctx.featLevel == null || s.level === Number(ctx.featLevel))
    ) || emptySlots.find(s => s.groupIdLower === wantedGroup);
    _state.featSlotChoice = match ? match.slotId : "auto";
  } else if (ctx.kind === "feat") {
    _state.featSlotChoice = "auto";
  }

  if (ctx.spellEntryId) {
    _state.spellEntryId = ctx.spellEntryId;
    _state.lastActiveSpellEntryId = ctx.spellEntryId;
  } else if (ctx.kind === "spell") {
    _state.spellEntryId = "";
  }
  _state.clickedSpellRank = (ctx.spellRank != null && Number.isFinite(Number(ctx.spellRank)))
    ? Number(ctx.spellRank)
    : null;

  if (ctx.kind === "formula") _state.equipmentMode = "formula";
  else if (ctx.kind === "equipment") _state.equipmentMode = "inventory";

  _state.userOverrodeChoice = false;
  _lastRenderedBarSig = "";
  if (_activeBrowserRoot) scheduleSync();
}

/* ------------------------------------------------------------------------- */
/* Actor, Feat Slot & Spellcasting Entry Discovery                           */
/* ------------------------------------------------------------------------- */

function canEditActor(actor) {
  if (!actor || actor.type !== "character") return false;
  return Boolean(game.user?.isGM || actor.isOwner);
}

function getEditableCharacters() {
  const all = (game.actors || []).filter(canEditActor);
  if (!game.user?.isGM) {
    return all.sort((a, b) => a.name.localeCompare(b.name));
  }

  // For GMs, surface active PF2e Party members first, then other world PCs
  const partyMembers = (game.actors?.party?.members || []).filter(canEditActor);
  const partyIds = new Set(partyMembers.map(a => a.id));
  const partySorted = partyMembers.slice().sort((a, b) => a.name.localeCompare(b.name));
  const othersSorted = all.filter(a => !partyIds.has(a.id)).sort((a, b) => a.name.localeCompare(b.name));
  return [...partySorted, ...othersSorted];
}

function resolveSheetActor(app) {
  if (!app) return null;
  const direct = app.actor ?? app.document ?? app.object;
  if (canEditActor(direct)) return direct;
  // SpellPreparationSheet / Item sheets reference their owning actor via `document.actor` or `item.actor`
  const owner = app.document?.actor ?? app.item?.actor ?? app.object?.actor;
  if (canEditActor(owner)) return owner;
  return null;
}

function getOpenCharacterSheets() {
  const sheets = [];
  const seen = new Set();
  const visit = (app) => {
    if (!app || seen.has(app)) return;
    if (app.id === "compendium-browser" || app === _activeBrowserApp) return;
    const a = resolveSheetActor(app);
    if (a) {
      seen.add(app);
      sheets.push({ app, actor: a });
    }
  };
  if (foundry.applications?.instances?.values) {
    for (const app of foundry.applications.instances.values()) visit(app);
  }
  for (const app of Object.values(ui.windows || {})) visit(app);
  return sheets;
}

function getOpenEditableCharacterSheetActor() {
  const sheets = getOpenCharacterSheets();
  if (!sheets.length) return null;
  sheets.sort((a, b) => Number(b.app.position?.zIndex ?? 0) - Number(a.app.position?.zIndex ?? 0));
  return sheets[0].actor;
}

function isActorCraftingTabActive(actor) {
  if (!actor) return false;
  for (const { app, actor: a } of getOpenCharacterSheets()) {
    if (a.id !== actor.id) continue;
    const el = app.element instanceof HTMLElement ? app.element : app.element?.[0];
    if (el?.querySelector?.('.tab[data-tab="crafting"].active')) return true;
  }
  return false;
}

function resolveTargetActor() {
  // 1. Explicit dropdown pick inside the current open browser session
  if (_state.userPickedActorInSession && _state.selectedActorId) {
    const picked = game.actors?.get(_state.selectedActorId);
    if (canEditActor(picked)) return picked;
  }

  // 2. Fresh browse click from a Character Sheet or Spell Preparation window (within 15s)
  const ctx = _state.sheetContext;
  if (ctx?.actorId && (Date.now() - ctx.ts) < 15000) {
    const ctxActor = game.actors?.get(ctx.actorId);
    if (canEditActor(ctxActor)) {
      _state.selectedActorId = ctxActor.id;
      return ctxActor;
    }
  }

  // 3. Most recently interacted open Character Sheet or Spell Preparation window
  const openSheets = getOpenCharacterSheets();
  if (_state.lastActiveSheetActorId && openSheets.some(s => s.actor.id === _state.lastActiveSheetActorId)) {
    const active = game.actors?.get(_state.lastActiveSheetActorId);
    if (canEditActor(active)) {
      _state.selectedActorId = active.id;
      return active;
    }
  }

  // 4. Topmost currently open Character Sheet or Spell Preparation window
  if (openSheets.length > 0) {
    openSheets.sort((a, b) => Number(b.app.position?.zIndex ?? 0) - Number(a.app.position?.zIndex ?? 0));
    const topActor = openSheets[0].actor;
    _state.selectedActorId = topActor.id;
    return topActor;
  }

  // 5. Controlled character token on canvas
  const controlled = canvas?.tokens?.controlled?.find(t => canEditActor(t.actor))?.actor;
  if (controlled) {
    _state.selectedActorId = controlled.id;
    return controlled;
  }

  // 6. Player's assigned character
  if (canEditActor(game.user?.character)) {
    _state.selectedActorId = game.user.character.id;
    return game.user.character;
  }

  // 7. Previous valid selection or first editable character (active party first for GMs)
  if (_state.selectedActorId) {
    const prev = game.actors?.get(_state.selectedActorId);
    if (canEditActor(prev)) return prev;
  }
  const list = getEditableCharacters();
  if (list.length > 0) {
    _state.selectedActorId = list[0].id;
    return list[0];
  }
  return null;
}

function formatGroupLabel(groupId, fallback = "") {
  if (fallback) return fallback;
  const map = {
    ancestry: "Ancestry",
    class: "Class",
    skill: "Skill",
    general: "General",
    archetype: "Archetype",
    dualclass: "Dual Class",
    campaign: "Campaign",
    calling: "Calling"
  };
  return map[groupId] || String(groupId || "Feat").replace(/[-_]/g, " ");
}

/**
 * Lists all currently empty feat slots on a PF2e character from native `actor.feats`.
 * Uses `extractGroupSlots` because PF2e stores `group.slots` as a Map (not a plain Array).
 */
function collectEmptyFeatSlots(actor) {
  const slots = [];
  if (!actor?.feats || typeof actor.feats.values !== "function") return slots;
  for (const group of actor.feats.values()) {
    const groupId = String(group?.id || "");
    const groupIdLower = groupId.toLowerCase();
    if (!groupIdLower || groupIdLower === "bonus" || groupIdLower === "ancestryfeature" || groupIdLower === "classfeature") continue;
    const rawLabel = group?.label ? (game.i18n?.localize?.(group.label) || group.label) : "";
    const groupLabel = formatGroupLabel(groupIdLower, rawLabel);
    const groupSlots = extractGroupSlots(group);
    for (const slot of groupSlots) {
      if (!slot || slot.feat) continue; // Already filled
      const lvl = Number(slot.level ?? 0);
      const slotId = String(slot.id || (lvl > 0 ? `${groupId}-${lvl}` : ""));
      if (!slotId) continue;
      const label = lvl > 0 ? `${groupLabel} (Lvl ${lvl})` : groupLabel;
      slots.push({ slotId, groupId, groupIdLower, level: lvl, label });
    }
  }
  return slots;
}

/**
 * Auto-selects the best empty PF2e feat slot matching a feat document's category & level.
 */
function findAutoFeatSlot(actor, featDoc) {
  const emptySlots = collectEmptyFeatSlots(actor);
  if (!emptySlots.length) return null;

  const cat = String(featDoc.category || featDoc.system?.category || "").toLowerCase();
  const traits = new Set(
    (Array.isArray(featDoc.system?.traits?.value) ? featDoc.system.traits.value : [])
      .map(t => String(t || "").toLowerCase())
  );
  const featLvl = Number(featDoc.level ?? featDoc.system?.level?.value ?? 1);
  const isArchetype = traits.has("archetype") || traits.has("dedication");

  const preferredGroups = [];
  if (cat === "ancestry") preferredGroups.push("ancestry", "ancestryparagon", "ancestry-paragon");
  else if (cat === "skill") preferredGroups.push("skill", "general");
  else if (cat === "general") preferredGroups.push("general");
  else if (cat === "class") {
    if (isArchetype) preferredGroups.push("archetype", "class", "dualclass");
    else preferredGroups.push("class", "dualclass", "archetype");
  } else if (cat === "calling") preferredGroups.push("calling");
  else if (cat === "pfsboon" || cat === "curse" || cat === "deityboon") return null;

  for (const gId of preferredGroups) {
    const matching = emptySlots
      .filter(s => s.groupIdLower === gId && (s.level === 0 || s.level >= featLvl))
      .sort((a, b) => a.level - b.level);
    if (matching.length > 0) return matching[0];
  }
  return null;
}

/**
 * Lists real PF2e spellcasting entries on an actor for the Spells tab selector
 * (explicitly excludes PF2e's synthetic `Rituals` entry).
 */
function collectSpellcastingEntries(actor) {
  const entries = [];
  const raw = actor?.spellcasting?.contents
    || (actor?.items || []).filter(i => i.type === "spellcastingEntry");
  for (const e of raw) {
    if (!e?.id) continue;
    const prepType = String(e.system?.prepared?.value || "").toLowerCase();
    const cat = String(e.category || "").toLowerCase();
    const trad = String(e.tradition || e.system?.tradition?.value || "").toLowerCase();
    const nameLower = String(e.name || "").trim().toLowerCase();
    if (e.isRitual || e.id === "rituals" || prepType === "ritual" || cat === "ritual" || (nameLower === "rituals" && !trad)) {
      continue;
    }
    entries.push({
      id: e.id,
      name: e.name || "Spellcasting",
      tradition: trad,
      prepType,
      isFocus: prepType === "focus",
      isRankDistinct: prepType === "spontaneous" || prepType === "innate"
    });
  }
  return entries;
}

function getKnownFormulaUuids(actor) {
  const list = Array.isArray(actor?.system?.crafting?.formulas) ? actor.system.crafting.formulas : [];
  return new Set(list.map(f => f?.uuid).filter(Boolean));
}

/* ------------------------------------------------------------------------- */
/* Compendium Browser Tab, Result Row & UUID Detection (Svelte 5 Safe)       */
/* ------------------------------------------------------------------------- */

function detectBrowserTab(app, root) {
  const raw = String(
    app?.activeTab?.tabName
    || game.pf2e?.compendiumBrowser?.activeTab?.tabName
    || ""
  ).toLowerCase().trim();
  if (raw) {
    if (raw === "feat" || raw === "feats") return "feat";
    if (raw === "spell" || raw === "spells") return "spell";
    if (raw === "equipment" || raw === "items") return "equipment";
    return null;
  }

  // Fallback: inspect active navigation tab in the DOM
  const activeNav = root?.querySelector?.(
    'nav [data-tab].active, nav button.active, [role="tab"][aria-selected="true"], nav a.active'
  );
  if (activeNav) {
    const key = String(
      activeNav.dataset?.tabName
      || activeNav.dataset?.tab
      || activeNav.textContent
      || ""
    ).toLowerCase().trim();
    if (key.includes("feat")) return "feat";
    if (key.includes("spell")) return "spell";
    if (key.includes("equip")) return "equipment";
  }
  return null;
}

function normalizeLookupName(str) {
  return String(str || "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ")
    .toLowerCase()
    .trim();
}

function getTabIndexLookup(app, tabName) {
  const browser = app || game.pf2e?.compendiumBrowser;
  const tab = browser?.tabs?.[tabName] || browser?.activeTab;
  const indexData = (Array.isArray(tab?.indexData) && tab.indexData.length > 0 && tab.indexData)
    || (Array.isArray(tab?.results) && tab.results.length > 0 && tab.results)
    || (Array.isArray(tab?.currentIndex) && tab.currentIndex.length > 0 && tab.currentIndex)
    || null;
  if (!indexData || !indexData.length) return null;

  const cached = _tabIndexLookupCache.get(tabName);
  if (cached && cached.ref === indexData && cached.len === indexData.length) {
    return cached;
  }

  const byNameLevel = new Map();
  const byNameImg = new Map();
  const byName = new Map();

  for (const entry of indexData) {
    if (!entry?.uuid || !entry?.name) continue;
    const nameKey = normalizeLookupName(entry.name);
    const lvl = entry.level ?? entry.rank ?? "";
    const lvlKey = `${nameKey}|${lvl}`;
    if (!byNameLevel.has(lvlKey)) byNameLevel.set(lvlKey, entry.uuid);
    if (entry.img) {
      const imgKey = `${nameKey}|${String(entry.img).trim()}`;
      if (!byNameImg.has(imgKey)) byNameImg.set(imgKey, entry.uuid);
    }
    if (!byName.has(nameKey)) byName.set(nameKey, entry.uuid);
  }

  const built = { ref: indexData, len: indexData.length, byNameLevel, byNameImg, byName };
  _tabIndexLookupCache.set(tabName, built);
  return built;
}

function rowHasNativeTakeOrBuy(row) {
  if (row.querySelector(
    '[data-action="take-item"], [data-action="buy-item"], button.take, button.buy, a.take-item, a.buy-item'
  )) {
    return true;
  }
  for (const el of row.querySelectorAll("button, a")) {
    if (el.classList.contains("pf2e-cb-qa-btn")) continue;
    const tip = String(
      el.dataset?.tooltip
      || el.getAttribute("aria-label")
      || el.getAttribute("title")
      || ""
    ).toLowerCase();
    if (tip.includes("take") || tip.includes("buy") || tip.includes("purchase")) return true;
    if (el.querySelector(".fa-hand-holding-box, .fa-cart-shopping, .fa-coins")) return true;
  }
  return false;
}

// Note: do NOT exclude `button` here—PF2e's Svelte browser renders item names inside `<div class="name"><button>...</button></div>`!
const EXCLUDE_NAME_DESCENDANTS = ".action-glyph, .pf2e-action-glyph, [class*='glyph'], [class*='action-icon'], .rarity, .tag, .tags, .pf2e-cb-qa-btn, .level, .rank";

function extractCleanText(el) {
  if (!el) return "";
  let out = "";
  for (const node of el.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      out += node.textContent || "";
    } else if (node instanceof HTMLElement) {
      if (node.matches(EXCLUDE_NAME_DESCENDANTS)) continue;
      out += extractCleanText(node);
    }
  }
  return out.replace(/\s+/g, " ").trim();
}

function extractRowName(row) {
  const nameEl = row.querySelector(
    ".name > a, .name > button, .name a, .name button, a.item-link, a.content-link, a[data-link], .name, .item-name, h4, a"
  );
  if (nameEl && !nameEl.classList.contains("pf2e-cb-qa-btn")) {
    const cleaned = extractCleanText(nameEl);
    if (cleaned) return cleaned;
  }
  // Fallback: collect direct text excluding action glyphs, rarity tags, level numbers & our injected button
  const parts = [];
  for (const child of row.childNodes) {
    if (child instanceof HTMLElement) {
      if (child.tagName === "IMG" || child.matches(EXCLUDE_NAME_DESCENDANTS)) continue;
      const t = extractCleanText(child);
      if (t && !/^-?\d+$/.test(t)) parts.push(t);
    } else if (child.nodeType === Node.TEXT_NODE) {
      const t = String(child.textContent || "").trim();
      if (t && !/^-?\d+$/.test(t)) parts.push(t);
    }
  }
  return parts[0] || "";
}

function extractRowLevel(row) {
  const lvlEl = row.querySelector(".level, .rank");
  if (lvlEl) {
    const m = /-?\d+/.exec(String(lvlEl.textContent || ""));
    if (m) return m[0];
  }
  // Fallback: last small numeric element inside the row (PF2e Svelte rows show level as the rightmost number)
  const children = Array.from(row.children).filter(el => !el.classList.contains("pf2e-cb-qa-btn"));
  for (let i = children.length - 1; i >= 0; i--) {
    const txt = String(children[i].textContent || "").trim();
    if (/^-?\d{1,2}$/.test(txt)) return txt;
  }
  return "";
}

function extractRowUuid(row, indexLookup) {
  // Layer 1: Direct DOM UUID attributes (if present on row or any descendant)
  const direct = row.dataset?.entryUuid
    || row.dataset?.itemUuid
    || row.dataset?.documentUuid
    || row.dataset?.uuid
    || row.querySelector("[data-entry-uuid]")?.dataset?.entryUuid
    || row.querySelector("[data-item-uuid]")?.dataset?.itemUuid
    || row.querySelector("[data-document-uuid]")?.dataset?.documentUuid
    || row.querySelector("[data-uuid]")?.dataset?.uuid
    || "";
  if (direct) return String(direct).trim();

  // Layer 2: Any data-* attribute containing a Compendium/Item UUID
  for (const attr of row.attributes || []) {
    if (attr.name.startsWith("data-") && (attr.value.includes(".Item.") || attr.value.startsWith("Item."))) {
      return attr.value.trim();
    }
  }

  // Layer 3: O(1) lookup against PF2e's already-loaded `tab.indexData` (works cleanly on Svelte 5 rows!)
  if (indexLookup) {
    const rawName = extractRowName(row);
    if (rawName) {
      const lvl = extractRowLevel(row);
      const imgSrc = row.querySelector("img")?.getAttribute("src")?.trim() || "";
      const tryLookup = (nameCandidate) => {
        const key = normalizeLookupName(nameCandidate);
        if (!key) return "";
        if (lvl !== "") {
          const byLvl = indexLookup.byNameLevel.get(`${key}|${lvl}`);
          if (byLvl) return byLvl;
        }
        if (imgSrc) {
          const byImg = indexLookup.byNameImg.get(`${key}|${imgSrc}`);
          if (byImg) return byImg;
        }
        return indexLookup.byName.get(key) || "";
      };

      const found = tryLookup(rawName);
      if (found) return found;

      // Safety fallback in case a bare text PF2e action glyph (1/2/3/A/D/T/F/R) slipped into the name string
      const stripped = rawName.replace(/\s+(?:[123]|[aAdDfFrRtT]|[◆◇↻]+)$/, "").trim();
      if (stripped && stripped !== rawName) {
        const foundStripped = tryLookup(stripped);
        if (foundStripped) return foundStripped;
      }
    }
  }

  return "";
}

function findBrowserResultRows(root) {
  // 1. Explicit UUID-tagged list rows
  const tagged = root.querySelectorAll(
    "li[data-entry-uuid], li[data-item-uuid], li[data-document-uuid], li[data-uuid]"
  );
  if (tagged.length > 0) return Array.from(tagged);

  // 2. Standard PF2e result list containers (Svelte 5 Compendium Browser)
  const listRows = root.querySelectorAll(
    "ul.item-list > li, .result-list > li, .result-list ul > li, .results ul > li, ul.results > li"
  );
  if (listRows.length > 0) return Array.from(listRows);

  // 3. Structural fallback: any `li` in the content pane containing an item thumbnail `<img>`
  const content = root.querySelector(".window-content") || root;
  const fallback = [];
  for (const li of content.querySelectorAll("li")) {
    if (li.closest(".pf2e-cb-qa-bar, nav, .control-area, aside, .filtercontainer")) continue;
    if (li.querySelector("img")) fallback.push(li);
  }
  if (fallback.length > 0) return fallback;

  // 4. Tag-agnostic fallback (handles div/tr rows): walk up from each item <img> to its single-item row
  const seen = new Set();
  for (const img of content.querySelectorAll("img")) {
    if (img.closest(".pf2e-cb-qa-bar, nav, .control-area, aside, .filtercontainer")) continue;
    let row = img.closest("li, tr, .item, .result, .entry") || img.parentElement;
    while (
      row
      && row.parentElement
      && row.parentElement !== content
      && !/^(UL|OL|TBODY|TABLE|SECTION|MAIN|NAV)$/.test(row.parentElement.tagName)
      && row.parentElement.querySelectorAll("img").length === 1
    ) {
      row = row.parentElement;
    }
    if (row && !seen.has(row) && row.querySelectorAll("img").length === 1) {
      seen.add(row);
      fallback.push(row);
    }
  }
  return fallback;
}

/* ------------------------------------------------------------------------- */
/* Core Item Insertion Logic (Native PF2e Slot / Entry / Inventory)          */
/* ------------------------------------------------------------------------- */

async function addItemToActor(actor, uuid, tabName) {
  if (!canEditActor(actor)) {
    ui.notifications?.warn("You don't have permission to edit the selected character.");
    return false;
  }

  const doc = await fromUuid(uuid).catch(() => null);
  if (!doc || doc.documentName !== "Item") {
    ui.notifications?.warn("Could not load that compendium item.");
    return false;
  }

  // 1. FEAT INSERTION
  if (doc.type === "feat" || tabName === "feat") {
    const obj = doc.toObject();
    delete obj._id;
    obj.system = obj.system || {};

    let slotLabel = "Bonus Feats";
    let slotId = null;

    if (_state.featSlotChoice === "bonus") {
      slotId = null;
    } else if (_state.featSlotChoice && _state.featSlotChoice !== "auto") {
      const emptySlots = collectEmptyFeatSlots(actor);
      const exact = emptySlots.find(s => s.slotId === _state.featSlotChoice);
      if (exact) {
        slotId = exact.slotId;
        slotLabel = exact.label;
      } else {
        const nextAuto = findAutoFeatSlot(actor, doc);
        if (nextAuto) {
          slotId = nextAuto.slotId;
          slotLabel = nextAuto.label;
        }
      }
    } else {
      const autoSlot = findAutoFeatSlot(actor, doc);
      if (autoSlot) {
        slotId = autoSlot.slotId;
        slotLabel = autoSlot.label;
      }
    }

    obj.system.location = slotId;
    const created = await actor.createEmbeddedDocuments("Item", [obj]);
    if (!created?.length) return false;

    if (_state.featSlotChoice === slotId) {
      _state.featSlotChoice = "auto";
    }
    ui.notifications?.info(`Added "${doc.name}" to ${actor.name} (${slotLabel}).`);
    return true;
  }

  // 2. SPELL INSERTION
  if (doc.type === "spell" || tabName === "spell") {
    const entries = collectSpellcastingEntries(actor);
    if (!entries.length) {
      ui.notifications?.warn(`${actor.name} has no Spellcasting Entry yet. Add one on their Spellcasting tab first.`);
      return false;
    }

    const traits = Array.isArray(doc.system?.traits?.value)
      ? doc.system.traits.value.map(t => String(t || "").toLowerCase())
      : [];
    const isCantrip = Boolean(doc.isCantrip || traits.includes("cantrip"));
    const isFocus = Boolean(doc.isFocusSpell || traits.includes("focus"));
    const spellTrads = Array.isArray(doc.system?.traits?.traditions)
      ? doc.system.traits.traditions.map(t => String(t || "").toLowerCase())
      : [];

    let targetEntry = entries.find(e => e.id === _state.spellEntryId) || null;
    if (!targetEntry) {
      if (isFocus) {
        targetEntry = entries.find(e => e.isFocus) || entries[0];
      } else {
        targetEntry = entries.find(e => !e.isFocus && spellTrads.includes(e.tradition))
          || entries.find(e => !e.isFocus)
          || entries[0];
      }
    }

    const baseRank = Math.max(1, Number(doc.rank ?? doc.system?.level?.value ?? 1));
    // For spontaneous/innate entries opened from a specific rank's magnifying glass (e.g. "2nd Rank"),
    // heighten lower-rank spells cleanly to that rank; otherwise keep the spell's native rank.
    const clickedRank = _state.clickedSpellRank;
    const effectiveRank = isCantrip
      ? 0
      : (targetEntry.isRankDistinct && Number.isFinite(clickedRank) && clickedRank > baseRank ? clickedRank : baseRank);

    // Prevent exact duplicate in the same spellcasting entry (still allows heightened copies for spontaneous/innate casters!)
    const nameLower = String(doc.name || "").toLowerCase().trim();
    const duplicate = (actor.itemTypes?.spell || []).some(existing => {
      if (existing.system?.location?.value !== targetEntry.id) return false;
      const srcUuid = existing.flags?.core?.sourceId || existing._stats?.compendiumSource || "";
      const sameSpell = (srcUuid && srcUuid === uuid) || String(existing.name || "").toLowerCase().trim() === nameLower;
      if (!sameSpell) return false;
      if (targetEntry.isRankDistinct && !isCantrip) {
        const existingIsCantrip = Boolean(existing.isCantrip || existing.system?.traits?.value?.includes("cantrip"));
        if (existingIsCantrip) return false;
        const existingRank = Number(existing.system?.location?.heightenedLevel ?? existing.rank ?? existing.system?.level?.value ?? 1);
        return existingRank === effectiveRank;
      }
      return true;
    });
    if (duplicate) {
      ui.notifications?.info(`"${doc.name}" is already in ${actor.name}'s ${targetEntry.name}.`);
      return false;
    }

    const obj = doc.toObject();
    delete obj._id;
    obj.system = obj.system || {};
    obj.system.location = { ...(obj.system.location || {}), value: targetEntry.id };
    if (!targetEntry.isFocus && !isCantrip && effectiveRank > baseRank) {
      obj.system.location.heightenedLevel = effectiveRank;
    }

    const created = await actor.createEmbeddedDocuments("Item", [obj]);
    if (!created?.length) return false;

    const rankSuffix = (!targetEntry.isFocus && !isCantrip && effectiveRank > baseRank) ? ` (Rank ${effectiveRank})` : "";
    ui.notifications?.info(`Added "${doc.name}"${rankSuffix} to ${actor.name} (${targetEntry.name}).`);
    return true;
  }

  // 3. EQUIPMENT: FORMULA BOOK MODE (when opened from Crafting / Known Formulas tab)
  if (tabName === "equipment" && _state.equipmentMode === "formula") {
    const existing = Array.isArray(actor.system?.crafting?.formulas)
      ? foundry.utils.deepClone(actor.system.crafting.formulas)
      : [];
    if (existing.some(f => f?.uuid === uuid)) {
      ui.notifications?.info(`"${doc.name}" formula is already in ${actor.name}'s Formula Book.`);
      return false;
    }
    existing.push({ uuid });
    await actor.update({ "system.crafting.formulas": existing });
    ui.notifications?.info(`Added "${doc.name}" formula to ${actor.name}'s Formula Book.`);
    return true;
  }

  // 4. EQUIPMENT / INVENTORY INSERTION
  if (doc.type === "kit" && typeof doc.dumpContents === "function") {
    await doc.dumpContents({ actor });
    ui.notifications?.info(`Added kit "${doc.name}" to ${actor.name}'s Inventory.`);
    return true;
  }

  if (STACKABLE_TYPES.has(doc.type)) {
    const existing = (actor.items || []).find(i => {
      if (i.type !== doc.type || i.system?.containerId) return false;
      const srcUuid = i.flags?.core?.sourceId || i._stats?.compendiumSource || "";
      return (srcUuid && srcUuid === uuid) || i.name === doc.name;
    });
    if (existing) {
      const nextQty = Math.max(1, Number(existing.system?.quantity ?? 1)) + 1;
      await existing.update({ "system.quantity": nextQty });
      ui.notifications?.info(`Added "${doc.name}" to ${actor.name} (×${nextQty}).`);
      return true;
    }
  }

  const obj = doc.toObject();
  delete obj._id;
  const created = await actor.createEmbeddedDocuments("Item", [obj]);
  if (!created?.length) return false;
  ui.notifications?.info(`Added "${doc.name}" to ${actor.name}'s Inventory.`);
  return true;
}

/* ------------------------------------------------------------------------- */
/* Slim Top Target Bar & Row Button Injection (Zero Decorative Icons)        */
/* ------------------------------------------------------------------------- */

function ensureTopBar(root, tabName, actor, hideForNativeEquipment = false) {
  const container = root.querySelector(".window-content") || root;
  let bar = container.querySelector(".pf2e-cb-qa-bar");

  if (!tabName || !SUPPORTED_TABS.has(tabName) || !actor || hideForNativeEquipment) {
    if (bar) bar.hidden = true;
    return;
  }

  if (!bar) {
    bar = document.createElement("div");
    bar.className = "pf2e-cb-qa-bar";
    container.prepend(bar);
  }
  bar.hidden = false;

  const editableActors = getEditableCharacters();
  const emptySlots = tabName === "feat" ? collectEmptyFeatSlots(actor) : [];
  const spellEntries = tabName === "spell" ? collectSpellcastingEntries(actor) : [];

  if (tabName === "spell" && spellEntries.length > 0 && !spellEntries.some(e => e.id === _state.spellEntryId)) {
    const preferred = spellEntries.find(e => !e.isFocus) || spellEntries[0];
    _state.spellEntryId = preferred.id;
  }
  if (tabName === "feat" && _state.featSlotChoice !== "auto" && _state.featSlotChoice !== "bonus") {
    if (!emptySlots.some(s => s.slotId === _state.featSlotChoice)) {
      _state.featSlotChoice = "auto";
    }
  }

  const autoClose = shouldAutoCloseBrowser(tabName);

  const sig = JSON.stringify({
    tabName,
    actorId: actor.id,
    actorIds: editableActors.map(a => a.id),
    featSlotChoice: _state.featSlotChoice,
    emptySlotIds: emptySlots.map(s => s.slotId),
    spellEntryId: _state.spellEntryId,
    spellEntryIds: spellEntries.map(e => e.id),
    clickedSpellRank: _state.clickedSpellRank,
    equipmentMode: _state.equipmentMode,
    autoClose
  });
  if (sig === _lastRenderedBarSig && bar.childElementCount > 0) return;
  _lastRenderedBarSig = sig;

  const actorControlHtml = editableActors.length > 1
    ? `<select class="pf2e-cb-qa-select" data-qa-control="actor" title="Target character sheet">
        ${editableActors.map(a => `<option value="${escapeHtml(a.id)}" ${a.id === actor.id ? "selected" : ""}>${escapeHtml(a.name)} (Lvl ${Number(a.level || 1)})</option>`).join("")}
      </select>`
    : `<strong class="pf2e-cb-qa-actor-name">${escapeHtml(actor.name)}</strong>`;

  let contextHtml = "";
  if (tabName === "feat") {
    const slotOpts = [
      `<option value="auto" ${_state.featSlotChoice === "auto" ? "selected" : ""}>Auto-Match Empty Slot</option>`,
      ...emptySlots.map(s => `<option value="${escapeHtml(s.slotId)}" ${_state.featSlotChoice === s.slotId ? "selected" : ""}>${escapeHtml(s.label)}</option>`),
      `<option value="bonus" ${_state.featSlotChoice === "bonus" ? "selected" : ""}>Bonus Feats</option>`
    ].join("");
    contextHtml = `
      <label class="pf2e-cb-qa-field">
        <span>Slot:</span>
        <select class="pf2e-cb-qa-select" data-qa-control="featSlot" title="Feat slot where Add places the feat">
          ${slotOpts}
        </select>
      </label>
    `;
  } else if (tabName === "spell") {
    if (spellEntries.length > 0) {
      const activeEntry = spellEntries.find(e => e.id === _state.spellEntryId) || spellEntries[0];
      const entryOpts = spellEntries
        .map(e => `<option value="${escapeHtml(e.id)}" ${e.id === _state.spellEntryId ? "selected" : ""}>${escapeHtml(e.name)}</option>`)
        .join("");
      const rankChipHtml = (activeEntry?.isRankDistinct && Number.isFinite(_state.clickedSpellRank) && _state.clickedSpellRank >= 1)
        ? `<span class="pf2e-cb-qa-chip">Rank ${_state.clickedSpellRank}</span>`
        : (_state.clickedSpellRank === 0 ? `<span class="pf2e-cb-qa-chip">Cantrips</span>` : "");
      contextHtml = `
        <label class="pf2e-cb-qa-field">
          <span>Entry:</span>
          <select class="pf2e-cb-qa-select" data-qa-control="spellEntry" title="Target Spellcasting Entry">
            ${entryOpts}
          </select>
        </label>
        ${rankChipHtml}
      `;
    } else {
      contextHtml = `<span class="pf2e-cb-qa-warn">No Spellcasting Entry on ${escapeHtml(actor.name)}</span>`;
    }
  } else if (tabName === "equipment") {
    contextHtml = _state.equipmentMode === "formula"
      ? `<span class="pf2e-cb-qa-chip">Formula Book</span>`
      : `<span class="pf2e-cb-qa-chip">Inventory</span>`;
  }

  const closePillHtml = autoClose
    ? `<button type="button" class="pf2e-cb-qa-close-pill is-on" data-qa-control="toggleClose" title="Browser closes after adding on this tab (click to toggle; saved in Module Settings)">Auto-Close</button>`
    : `<button type="button" class="pf2e-cb-qa-close-pill" data-qa-control="toggleClose" title="Browser stays open after adding on this tab (click to toggle; saved in Module Settings)">Stay Open</button>`;

  bar.innerHTML = `
    <div class="pf2e-cb-qa-left">
      <span class="pf2e-cb-qa-brand">Selected Actor:</span>
      ${actorControlHtml}
      ${contextHtml}
    </div>
    <div class="pf2e-cb-qa-right">
      ${closePillHtml}
    </div>
  `;

  bar.querySelector('[data-qa-control="actor"]')?.addEventListener("change", (ev) => {
    _state.selectedActorId = ev.currentTarget.value;
    _state.userPickedActorInSession = true;
    _state.featSlotChoice = "auto";
    _state.spellEntryId = "";
    _state.clickedSpellRank = null;
    _state.userOverrodeChoice = true;
    _state.sheetContext = null;
    _lastRenderedBarSig = "";
    syncBrowserDom();
  });
  bar.querySelector('[data-qa-control="featSlot"]')?.addEventListener("change", (ev) => {
    _state.featSlotChoice = ev.currentTarget.value || "auto";
    _state.userOverrodeChoice = true;
  });
  bar.querySelector('[data-qa-control="spellEntry"]')?.addEventListener("change", (ev) => {
    _state.spellEntryId = ev.currentTarget.value || "";
    _state.clickedSpellRank = null;
    _state.userOverrodeChoice = true;
    _lastRenderedBarSig = "";
    syncBrowserDom();
  });
  bar.querySelector('[data-qa-control="toggleClose"]')?.addEventListener("click", async (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    const settingKey = tabName === "feat"
      ? BROWSER_QUICK_ADD_CLOSE_FEATS_SETTING
      : BROWSER_QUICK_ADD_CLOSE_OTHER_SETTING;
    const nextVal = !shouldAutoCloseBrowser(tabName);
    try {
      await game.settings?.set?.(MODULE_ID, settingKey, nextVal);
    } catch { /* ignore */ }
    _lastRenderedBarSig = "";
    scheduleSync();
  });
}

function syncBrowserRows(root, app, tabName, actor) {
  const rows = findBrowserResultRows(root);
  const supported = Boolean(tabName && SUPPORTED_TABS.has(tabName) && actor);
  const indexLookup = supported ? getTabIndexLookup(app, tabName) : null;
  const isFormulaMode = tabName === "equipment" && _state.equipmentMode === "formula";
  const knownFormulas = isFormulaMode ? getKnownFormulaUuids(actor) : null;

  let nativeTakeBuyCount = 0;
  let injectedCount = 0;

  for (const row of rows) {
    const existingBtn = row.querySelector(".pf2e-cb-qa-btn");

    if (!supported) {
      if (existingBtn) existingBtn.remove();
      continue;
    }

    // Respect PF2e's native Take / Buy buttons on normal Equipment browsing,
    // EXCEPT in Formula Book mode (where Take/Buy only add physical items, not formulas!)
    if (tabName === "equipment" && !isFormulaMode && rowHasNativeTakeOrBuy(row)) {
      nativeTakeBuyCount++;
      if (existingBtn) existingBtn.remove();
      continue;
    }

    const uuid = extractRowUuid(row, indexLookup);
    if (!uuid || (!uuid.includes(".Item.") && !uuid.startsWith("Item."))) {
      if (existingBtn) existingBtn.remove();
      continue;
    }

    injectedCount++;
    const addedKey = `${actor.id}:${isFormulaMode ? "formula:" : ""}${uuid}`;
    const alreadyKnownFormula = Boolean(isFormulaMode && knownFormulas?.has(uuid));
    const wasAdded = alreadyKnownFormula || _recentlyAddedKeys.has(addedKey);
    const defaultLabel = isFormulaMode ? "Add Formula" : "Add";
    const doneLabel = isFormulaMode ? "Known" : "Added";
    const tipText = isFormulaMode
      ? (alreadyKnownFormula ? `Already in ${actor.name}'s Formula Book` : `Add formula to ${actor.name}'s Formula Book`)
      : `Add directly to ${actor.name}`;

    if (existingBtn) {
      if (existingBtn.dataset.uuid !== uuid) {
        existingBtn.dataset.uuid = uuid;
      }
      existingBtn.disabled = alreadyKnownFormula;
      existingBtn.title = tipText;
      if (wasAdded) {
        existingBtn.classList.add("is-added");
        existingBtn.textContent = doneLabel;
      } else {
        existingBtn.classList.remove("is-added");
        existingBtn.textContent = defaultLabel;
      }
      continue;
    }

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `pf2e-cb-qa-btn${wasAdded ? " is-added" : ""}`;
    btn.dataset.pf2eCbQa = "add";
    btn.dataset.uuid = uuid;
    btn.disabled = alreadyKnownFormula;
    btn.title = tipText;
    btn.textContent = wasAdded ? doneLabel : defaultLabel;

    // Append cleanly without disturbing Svelte's existing child order
    const controls = row.querySelector(".controls");
    if (controls) controls.appendChild(btn);
    else row.appendChild(btn);
  }

  return { rowCount: rows.length, nativeTakeBuyCount, injectedCount };
}

function syncBrowserDom() {
  if (!_activeBrowserRoot || !isBrowserQuickAddEnabled()) return;
  const tabName = detectBrowserTab(_activeBrowserApp, _activeBrowserRoot);
  const actor = resolveTargetActor();
  if (tabName && actor && !_state.userOverrodeChoice) {
    const freshSheetClick = _state.sheetContext && (Date.now() - _state.sheetContext.ts) < 2000;
    if (!freshSheetClick) {
      inferContextFromBrowserFilter(_activeBrowserApp, tabName, actor);
    }
    if (tabName === "equipment" && (!freshSheetClick || _state.sheetContext?.kind !== "equipment")) {
      if (isActorCraftingTabActive(actor)) {
        _state.equipmentMode = "formula";
      }
    }
  }
  const rowStats = syncBrowserRows(_activeBrowserRoot, _activeBrowserApp, tabName, actor);
  const hideForNativeEquipment = tabName === "equipment"
    && _state.equipmentMode !== "formula"
    && rowStats.nativeTakeBuyCount > 0
    && rowStats.injectedCount === 0;
  ensureTopBar(_activeBrowserRoot, tabName, actor, hideForNativeEquipment);
}

function scheduleSync() {
  if (_rafPending) return;
  _rafPending = requestAnimationFrame(() => {
    _rafPending = 0;
    syncBrowserDom();
  });
}

/* ------------------------------------------------------------------------- */
/* Compendium Browser Lifecycle Attachment & Cleanup                         */
/* ------------------------------------------------------------------------- */

function detachFromBrowser({ removeUi = false, resetSelection = false } = {}) {
  if (_rafPending) {
    cancelAnimationFrame(_rafPending);
    _rafPending = 0;
  }
  if (_activeObserver) {
    _activeObserver.disconnect();
    _activeObserver = null;
  }
  if (_activeBrowserRoot && _delegatedClickHandler) {
    _activeBrowserRoot.removeEventListener("click", _delegatedClickHandler, true);
  }
  if (removeUi && _activeBrowserRoot) {
    _activeBrowserRoot.querySelector(".pf2e-cb-qa-bar")?.remove();
    for (const btn of _activeBrowserRoot.querySelectorAll(".pf2e-cb-qa-btn")) btn.remove();
  }
  _delegatedClickHandler = null;
  _activeBrowserRoot = null;
  _activeBrowserApp = null;
  _lastRenderedBarSig = "";
  _recentlyAddedKeys.clear();
  if (resetSelection) {
    _state.userPickedActorInSession = false;
    _state.featSlotChoice = "auto";
    _state.clickedSpellRank = null;
    _state.equipmentMode = "inventory";
    _state.userOverrodeChoice = false;
  }
}

/**
 * Reads PF2e's own live Compendium Browser `filterData` (which PF2e sets from whichever
 * magnifying glass was clicked) as a clean fallback when no explicit sheet click was captured.
 */
function inferContextFromBrowserFilter(app, tabName, actor) {
  if (!actor) return;
  const tab = app?.tabs?.[tabName] || app?.activeTab || game.pf2e?.compendiumBrowser?.tabs?.[tabName];
  const fd = tab?.filterData;
  if (!fd || typeof fd !== "object") return;

  if (tabName === "feat" && _state.featSlotChoice === "auto") {
    const selectedCats = Array.isArray(fd.checkboxes?.category?.selected) ? fd.checkboxes.category.selected : [];
    const maxLvl = Number(fd.sliders?.level?.values?.max ?? fd.sliders?.level?.values?.[1] ?? 0);
    if (selectedCats.length === 1) {
      const cat = String(selectedCats[0]).toLowerCase();
      const emptySlots = collectEmptyFeatSlots(actor);
      const exact = emptySlots.find(s => s.groupIdLower === cat && (maxLvl <= 0 || s.level === maxLvl))
        || emptySlots.find(s => s.groupIdLower === cat);
      if (exact) _state.featSlotChoice = exact.slotId;
    }
  } else if (tabName === "spell") {
    const entries = collectSpellcastingEntries(actor);
    if (!entries.length) return;
    if (!_state.spellEntryId || !entries.some(e => e.id === _state.spellEntryId)) {
      const selTrads = Array.isArray(fd.checkboxes?.traditions?.selected)
        ? fd.checkboxes.traditions.selected.map(t => String(t).toLowerCase())
        : [];
      const selCats = Array.isArray(fd.checkboxes?.category?.selected)
        ? fd.checkboxes.category.selected.map(c => String(c).toLowerCase())
        : [];
      if (selCats.length === 1 && selCats[0] === "focus") {
        const focusEntry = entries.find(e => e.isFocus);
        if (focusEntry) _state.spellEntryId = focusEntry.id;
      } else if (selTrads.length > 0) {
        const tradEntry = entries.find(e => !e.isFocus && selTrads.includes(e.tradition));
        if (tradEntry) _state.spellEntryId = tradEntry.id;
      }
    }
    if (_state.clickedSpellRank === null) {
      const selCats = Array.isArray(fd.checkboxes?.category?.selected) ? fd.checkboxes.category.selected : [];
      const selRanks = Array.isArray(fd.checkboxes?.rank?.selected) ? fd.checkboxes.rank.selected : [];
      if (selCats.length === 1 && String(selCats[0]).toLowerCase() === "cantrip") {
        _state.clickedSpellRank = 0;
      } else if (selRanks.length > 0) {
        const nums = selRanks.map(Number).filter(n => Number.isFinite(n) && n >= 1);
        if (nums.length > 0) _state.clickedSpellRank = Math.max(...nums);
      }
    }
  }
}

function attachToBrowser(app, html) {
  if (!isBrowserQuickAddEnabled()) return;
  const root = html instanceof HTMLElement ? html : (html?.[0] ?? app?.element);
  if (!root || typeof root.querySelector !== "function") return;

  ensureStylesheet();

  const tabName = detectBrowserTab(app, root);
  const actor = resolveTargetActor();
  if (tabName && actor) {
    // Only infer from PF2e's filterData when no fresh sheet browse click (<2s) already locked the slot/entry
    const freshSheetClick = _state.sheetContext && (Date.now() - _state.sheetContext.ts) < 2000;
    if (!freshSheetClick) {
      inferContextFromBrowserFilter(app, tabName, actor);
    }
  }

  if (_activeBrowserRoot === root && _activeObserver) {
    _activeBrowserApp = app;
    _lastRenderedBarSig = "";
    scheduleSync();
    return;
  }

  detachFromBrowser();
  _activeBrowserApp = app;
  _activeBrowserRoot = root;

  // Single delegated click handler for all injected "Add" buttons (0 per-row closures!)
  _delegatedClickHandler = async (ev) => {
    const btn = ev.target?.closest?.('[data-pf2e-cb-qa="add"]');
    if (!btn) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (btn.disabled) return;

    const tabName = detectBrowserTab(_activeBrowserApp, _activeBrowserRoot);
    const row = btn.closest("li, tr, .item, .result, .entry") || btn.parentElement;
    const indexLookup = tabName ? getTabIndexLookup(_activeBrowserApp, tabName) : null;
    const uuid = (row ? extractRowUuid(row, indexLookup) : "") || btn.dataset.uuid;
    const actor = resolveTargetActor();
    if (!uuid || !actor || !tabName) return;

    const isFormulaMode = tabName === "equipment" && _state.equipmentMode === "formula";
    btn.disabled = true;
    btn.textContent = "...";
    try {
      const ok = await addItemToActor(actor, uuid, tabName);
      if (ok) {
        _recentlyAddedKeys.add(`${actor.id}:${isFormulaMode ? "formula:" : ""}${uuid}`);
        if (shouldAutoCloseBrowser(tabName)) {
          _activeBrowserApp?.close?.();
          return;
        }
        btn.classList.add("is-added");
        btn.textContent = isFormulaMode ? "Known" : "Added";
        _lastRenderedBarSig = "";
        scheduleSync();
      } else {
        btn.textContent = isFormulaMode ? "Add Formula" : "Add";
      }
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Compendium Browser Quick-Add failed:", err);
      ui.notifications?.error("Failed to add item to character sheet. Check console for details.");
      btn.textContent = isFormulaMode ? "Add Formula" : "Add";
    } finally {
      if (btn.isConnected && !(isFormulaMode && getKnownFormulaUuids(actor).has(uuid))) {
        btn.disabled = false;
      }
    }
  };
  root.addEventListener("click", _delegatedClickHandler, true);

  // Lightweight RAF-debounced MutationObserver scoped ONLY to this open browser window
  const observeTarget = root.querySelector(".window-content") || root;
  _activeObserver = new MutationObserver((mutations) => {
    let relevant = false;
    for (const m of mutations) {
      const t = m.target;
      if (t instanceof HTMLElement && (t.closest(".pf2e-cb-qa-bar") || t.classList.contains("pf2e-cb-qa-btn"))) {
        continue;
      }
      relevant = true;
      break;
    }
    if (relevant) scheduleSync();
  });
  _activeObserver.observe(observeTarget, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-entry-uuid", "data-item-uuid", "data-uuid", "class", "aria-selected"]
  });

  // Initial pass + deferred passes while Svelte finishes hydrating/filtering rows
  scheduleSync();
  setTimeout(() => { if (_activeBrowserRoot === root) scheduleSync(); }, 180);
  setTimeout(() => { if (_activeBrowserRoot === root) scheduleSync(); }, 500);
}

/* ------------------------------------------------------------------------- */
/* Character Sheet & Spell Preparation Browse-Click Context Capture          */
/* ------------------------------------------------------------------------- */

function parseClickedSpellRank(trigger) {
  const rankRowEl = trigger.closest("[data-group-id], [data-cast-rank], [data-slot-level], [data-rank], .spell-level-header, li");
  const rawRank = trigger.dataset?.level
    ?? trigger.dataset?.rank
    ?? trigger.dataset?.maxRank
    ?? rankRowEl?.dataset?.castRank
    ?? rankRowEl?.dataset?.slotLevel
    ?? rankRowEl?.dataset?.groupId
    ?? rankRowEl?.dataset?.rank;
  if (rawRank !== undefined && rawRank !== null && /^\d+$/.test(String(rawRank))) {
    return Number(rawRank);
  }
  if (rankRowEl) {
    const rowTxt = String(rankRowEl.textContent || "").toLowerCase();
    if (rowTxt.includes("cantrip")) return 0;
    const rm = /(\d+)(?:st|nd|rd|th)\s*rank/i.exec(rowTxt);
    if (rm) return Number(rm[1]);
  }
  return null;
}

function attachSpellPrepCapture(sheet, html) {
  if (!isBrowserQuickAddEnabled()) return;
  const actor = resolveSheetActor(sheet);
  if (!actor) return;

  const entryId = String(sheet?.item?.id || sheet?.document?.id || sheet?.entry?.id || "").trim();
  _state.lastActiveSheetActorId = actor.id;
  if (entryId) _state.lastActiveSpellEntryId = entryId;

  const root = html instanceof HTMLElement ? html : (html?.[0] ?? sheet?.element);
  if (!root || root.dataset.pf2eCbQaSpellPrep === "1") return;
  root.dataset.pf2eCbQaSpellPrep = "1";

  // Any interaction inside the Spell Preparation window locks onto this actor & spellcasting entry
  root.addEventListener("pointerdown", () => {
    _state.lastActiveSheetActorId = actor.id;
    if (entryId) _state.lastActiveSpellEntryId = entryId;
  }, { capture: true, passive: true });

  root.addEventListener("click", (ev) => {
    const trigger = ev.target?.closest?.("button, a, [data-action]");
    if (!trigger) return;
    const action = String(trigger.dataset?.action || "").toLowerCase();
    const txt = String(trigger.textContent || "").toLowerCase();
    const isSpellSearch = action.includes("browse")
      || action.includes("spell")
      || action.includes("compendium")
      || txt.includes("search spells")
      || Boolean(trigger.querySelector(".fa-magnifying-glass, .fa-search"));
    if (!isSpellSearch) return;

    const spellRank = parseClickedSpellRank(trigger);
    setBrowserQuickAddContext({
      actorId: actor.id,
      kind: "spell",
      spellEntryId: entryId,
      spellRank
    });
  }, { capture: true, passive: true });
}

function attachSheetBrowseCapture(sheet, html) {
  if (!isBrowserQuickAddEnabled()) return;
  const actor = resolveSheetActor(sheet);
  if (!actor) return;

  const root = html instanceof HTMLElement ? html : (html?.[0] ?? sheet?.element);
  if (!root || root.dataset.pf2eCbQaSheet === "1") return;
  root.dataset.pf2eCbQaSheet = "1";

  // Keep track of which Character Sheet the user most recently interacted with
  root.addEventListener("pointerdown", () => {
    _state.lastActiveSheetActorId = actor.id;
  }, { capture: true, passive: true });

  // Passive capture listener: records which feat slot / spellcasting entry / crafting tab opened the browser
  root.addEventListener("click", (ev) => {
    // Also detect clicking "Spell Preparation" so the upcoming Spell Preparation window's actor & entry are known immediately
    const prepBtn = ev.target?.closest?.('[data-action*="spell-prep"], [data-action*="prepare"], button.open-spell-preparation, button, a');
    if (prepBtn) {
      const pAct = String(prepBtn.dataset?.action || "").toLowerCase();
      const pTxt = String(prepBtn.textContent || "").trim().toLowerCase();
      if (pAct.includes("prepare") || pAct.includes("spellbook") || pTxt === "spell preparation") {
        const entryEl = prepBtn.closest(".spellcasting-entry[data-item-id], [data-entry-id], [data-item-id]");
        const entryId = String(entryEl?.dataset?.entryId || entryEl?.dataset?.itemId || "").trim();
        _state.lastActiveSheetActorId = actor.id;
        if (entryId) {
          _state.lastActiveSpellEntryId = entryId;
          _state.spellEntryId = entryId;
        }
      }
    }

    const trigger = ev.target?.closest?.(
      '[data-action*="browse"], [data-action*="compendium"], [data-action*="formula"], a.browse-feats, button.browse-feats, a.browse-spells, button.browse-spells, .item-control, button, a'
    );
    if (!trigger) return;

    const action = String(trigger.dataset?.action || "").toLowerCase();
    const inFeatsTab = Boolean(trigger.closest('.tab[data-tab="feats"], .feats-pane'));
    const inSpellsTab = Boolean(trigger.closest('.tab[data-tab="spellcasting"], .spellcasting-pane'));
    const inCraftingTab = Boolean(trigger.closest('.tab[data-tab="crafting"], .crafting-pane'));
    const inInvTab = Boolean(trigger.closest('.tab[data-tab="inventory"], .inventory-pane'));
    const isBrowseBtn = action.includes("browse")
      || action.includes("compendium")
      || trigger.classList.contains("browse-feats")
      || trigger.classList.contains("browse-spells")
      || Boolean(trigger.querySelector(".fa-magnifying-glass, .fa-search"));
    if (!isBrowseBtn) return;

    let kind = "";
    let featGroupId = "";
    let featSlotId = "";
    let featLevel = null;
    let spellEntryId = "";
    let spellRank = null;

    if (action.includes("feat") || trigger.classList.contains("browse-feats") || inFeatsTab) {
      kind = "feat";
      const slotEl = trigger.closest("[data-slot-id], [data-feat-slot-id], li.slot, li");
      const groupEl = trigger.closest("[data-group-id], section");
      featSlotId = String(slotEl?.dataset?.slotId || slotEl?.dataset?.featSlotId || trigger.dataset?.slotId || "").trim();
      featGroupId = String(groupEl?.dataset?.groupId || trigger.dataset?.groupId || "").toLowerCase().trim();
      const rawLvl = trigger.dataset?.level ?? trigger.dataset?.maxLevel ?? slotEl?.dataset?.level ?? trigger.closest("[data-level]")?.dataset?.level;
      if (rawLvl !== undefined && rawLvl !== null && /^\d+$/.test(String(rawLvl))) {
        featLevel = Number(rawLvl);
      } else if (slotEl) {
        const lvlText = String(slotEl.querySelector(".feat-slot-title, .slot-level, .level")?.textContent || "").trim();
        if (/^\d+$/.test(lvlText)) featLevel = Number(lvlText);
      }
      if (!featGroupId && groupEl) {
        const hdr = String(groupEl.querySelector("header, h3, h4")?.textContent || "").toLowerCase();
        if (hdr.includes("ancestry paragon")) featGroupId = "ancestryparagon";
        else if (hdr.includes("ancestry")) featGroupId = "ancestry";
        else if (hdr.includes("archetype")) featGroupId = "archetype";
        else if (hdr.includes("dual")) featGroupId = "dualclass";
        else if (hdr.includes("class")) featGroupId = "class";
        else if (hdr.includes("skill")) featGroupId = "skill";
        else if (hdr.includes("general")) featGroupId = "general";
      }
    } else if (action.includes("spell") || trigger.classList.contains("browse-spells") || inSpellsTab) {
      kind = "spell";
      const entryEl = trigger.closest(".spellcasting-entry[data-item-id], [data-entry-id], [data-item-id]");
      spellEntryId = String(entryEl?.dataset?.entryId || entryEl?.dataset?.itemId || "").trim();
      spellRank = parseClickedSpellRank(trigger);
    } else if (inCraftingTab || action.includes("formula")) {
      kind = "formula";
    } else if (action.includes("equip") || action.includes("compendium") || inInvTab) {
      kind = "equipment";
    }

    setBrowserQuickAddContext({
      actorId: actor.id,
      kind,
      featGroupId,
      featSlotId,
      featLevel,
      spellEntryId,
      spellRank
    });
  }, { capture: true, passive: true });
}

/* ------------------------------------------------------------------------- */
/* Public Enable / Disable Entry Points                                      */
/* ------------------------------------------------------------------------- */

export function setBrowserQuickAddEnabled(enabled) {
  if (enabled) {
    if (!_hooksActive) {
      _hooksActive = true;
      const h1 = Hooks.on("renderCompendiumBrowser", (app, html) => attachToBrowser(app, html));
      const h2 = Hooks.on("closeCompendiumBrowser", () => detachFromBrowser({ resetSelection: true }));
      const h3 = Hooks.on("renderCharacterSheetPF2e", (sheet, html) => attachSheetBrowseCapture(sheet, html));
      const h4 = Hooks.on("renderSpellPreparationSheet", (sheet, html) => attachSpellPrepCapture(sheet, html));
      _hookIds = [
        ["renderCompendiumBrowser", h1],
        ["closeCompendiumBrowser", h2],
        ["renderCharacterSheetPF2e", h3],
        ["renderSpellPreparationSheet", h4]
      ];
    }
    // Attach browse-click capture to any character / spell-prep sheets already open
    for (const { app } of getOpenCharacterSheets()) {
      const ctorName = String(app?.constructor?.name || "");
      if (ctorName.toLowerCase().includes("spellprep") || ctorName.toLowerCase().includes("spellbook")) {
        attachSpellPrepCapture(app, app.element);
      } else {
        attachSheetBrowseCapture(app, app.element);
      }
    }
    // If Compendium Browser is already open when toggled ON, attach immediately
    const liveBrowser = game.pf2e?.compendiumBrowser;
    if (liveBrowser?.rendered && liveBrowser.element) {
      attachToBrowser(liveBrowser, liveBrowser.element);
    }
  } else {
    if (_hooksActive) {
      for (const [name, id] of _hookIds) {
        Hooks.off(name, id);
      }
      _hookIds = [];
      _hooksActive = false;
    }
    detachFromBrowser({ removeUi: true, resetSelection: true });
  }
}

export function refreshBrowserQuickAddBar() {
  if (!_activeBrowserRoot || !isBrowserQuickAddEnabled()) return;
  _lastRenderedBarSig = "";
  scheduleSync();
}
