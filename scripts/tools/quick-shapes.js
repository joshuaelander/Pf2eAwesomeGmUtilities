/**
 * PF2e Awesome GM Utilities - Quick Shapes & Area Effects
 *
 * Lightweight Foundry VTT v14 utility built directly on core Scene Regions (`RegionDocument`),
 * native Region Behaviors (`adjustDarknessLevel`, `modifyMovementCost`, `executeScript`),
 * and PF2e's native condition API:
 *  - Exact PF2e grid-based shapes (`gridBased` + `highlightMode: "coverage"`)
 *  - Two PF2e Darkness modes using native Region Darkness (respects Darkvision & Greater Darkvision)
 *  - Automated PF2e area effects (Fog -> Concealed/Hidden, Difficult Terrain, Damage & Sickness triggers,
 *    Bright Light, and Custom Zones)
 *  - Clean GM-only Enable/Disable lifecycle (zero hooks when disabled; UI sync hooks attach only while open)
 */

import { MODULE_ID } from "../constants.js";
import { escapeHtml } from "../utils.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export const QUICK_SHAPES_ENABLE_SETTING = "enableQuickShapes";

export function isQuickShapesEnabled() {
  try {
    return Boolean(game.settings?.get(MODULE_ID, QUICK_SHAPES_ENABLE_SETTING));
  } catch {
    return true;
  }
}

/* ------------------------------------------------------------------------- */
/* Runtime Stylesheet Fallback (Hot-Reload Friendly)                         */
/* ------------------------------------------------------------------------- */

let _stylesheetLoaded = false;
let _stylesheetPromise = null;

function ensureQuickShapesStylesheet() {
  if (_stylesheetLoaded) return Promise.resolve();
  if (_stylesheetPromise) return _stylesheetPromise;

  const href = `modules/${MODULE_ID}/styles/quick-shapes.css`;
  const existing = document.querySelector(`link[rel="stylesheet"][href*="${href}"]`);
  if (existing?.sheet) {
    _stylesheetLoaded = true;
    return Promise.resolve();
  }

  _stylesheetPromise = new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      _stylesheetLoaded = true;
      resolve();
    };
    const link = existing || document.createElement("link");
    link.addEventListener("load", done, { once: true });
    link.addEventListener("error", done, { once: true });
    setTimeout(done, 1500);
    if (!existing) {
      link.rel = "stylesheet";
      link.href = href;
      document.head.appendChild(link);
    }
  });

  return _stylesheetPromise;
}

/* ------------------------------------------------------------------------- */
/* Static Configuration Catalogs                                             */
/* ------------------------------------------------------------------------- */

const SHAPE_DEFS = [
  { id: "burst",     label: "Burst",     icon: "fa-regular fa-circle",        defaultSize: 20, presets: [5, 10, 15, 20, 30, 40, 60], hint: "PF2e burst from a grid corner (5 ft = 2×2, 10 ft = 4×4, 20 ft = 8×8)." },
  { id: "emanation", label: "Emanation", icon: "fa-solid fa-bullseye",        defaultSize: 10, presets: [5, 10, 15, 20, 30, 60],     hint: "Radiates outward from a creature's space (5 ft around Medium = 3×3)." },
  { id: "cone",      label: "Cone",      icon: "fa-solid fa-location-arrow",  defaultSize: 15, presets: [15, 30, 60],                hint: "PF2e 90° grid cone. Scroll wheel rotates during placement." },
  { id: "line",      label: "Line",      icon: "fa-solid fa-arrows-left-right", defaultSize: 30, presets: [30, 60, 100, 120],        hint: "PF2e straight grid line. Scroll wheel rotates during placement." },
  { id: "square",    label: "Square",    icon: "fa-regular fa-square",        defaultSize: 15, presets: [5, 10, 15, 20, 30],         hint: "Exact grid-aligned square or rectangle (15 ft = 3×3 squares)." }
];

const COLOR_PRESETS = [
  { id: "crimson",  label: "Pathfinder Crimson", hex: "#c93b4b" },
  { id: "ember",    label: "Ember Flame",        hex: "#d97724" },
  { id: "gold",     label: "Pathfinder Gold",    hex: "#d8aa4b" },
  { id: "royal",    label: "Royal Blue",         hex: "#5c8ef2" },
  { id: "purple",   label: "Arcane Purple",      hex: "#8e6ce6" },
  { id: "rose",     label: "Venom Rose",         hex: "#b5486e" },
  { id: "slate",    label: "Mist Slate",         hex: "#9eb2d4" },
  { id: "obsidian", label: "Shadow Obsidian",    hex: "#3a2d5c" }
];

const EFFECT_PRESETS = [
  { id: "none",     shortLabel: "Plain",    iconClass: "fa-solid fa-draw-polygon",       defaultColor: null,       summary: "Standard PF2e measured shape with no extra lighting or status automation." },
  { id: "darkness", shortLabel: "Darkness", iconClass: "fa-solid fa-moon",               defaultColor: "obsidian", recommendedShape: "burst", recommendedSize: 20, summary: "Darkvision-aware PF2e Darkness: Rank 2 respects Darkvision; Rank 4 adds Concealed for Darkvision." },
  { id: "terrain",  shortLabel: "Terrain",  iconClass: "fa-solid fa-mountain",           defaultColor: "gold",     summary: "Uses Foundry v14's Modify Movement Cost behavior (×2 or ×3 ground movement cost)." },
  { id: "damage",   shortLabel: "Damage",   iconClass: "fa-solid fa-fire",               defaultColor: "ember",    summary: "Automatically prompts PF2e saves & damage rolls in chat when tokens trigger the hazard." },
  { id: "sickness", shortLabel: "Sickness", iconClass: "fa-solid fa-skull-crossbones",   defaultColor: "rose",     recommendedShape: "burst", recommendedSize: 20, summary: "Applies Concealed inside cloud + triggers Fortitude save with 1-click Apply Condition (or auto-applies)." },
  { id: "fog",      shortLabel: "Fog",      iconClass: "fa-solid fa-smog",               defaultColor: "slate",    recommendedShape: "burst", recommendedSize: 20, summary: "Automatically applies PF2e Concealed (DC 5) or Hidden (DC 11) to tokens inside and removes it on exit." },
  { id: "light",    shortLabel: "Light",    iconClass: "fa-solid fa-sun",                defaultColor: "gold",     recommendedShape: "burst", recommendedSize: 20, summary: "Drops a Foundry Ambient Light (bright + 2× dim radius) paired for 1-click cleanup." },
  { id: "custom",   shortLabel: "Custom",   iconClass: "fa-solid fa-wand-magic-sparkles",defaultColor: "purple",   summary: "Named zone with optional auto-applied PF2e condition while inside and/or save trigger." }
];

const DAMAGE_TYPES = [
  { id: "fire", label: "Fire", colorId: "ember" },
  { id: "acid", label: "Acid", colorId: "gold" },
  { id: "cold", label: "Cold", colorId: "royal" },
  { id: "electricity", label: "Electricity", colorId: "royal" },
  { id: "poison", label: "Poison", colorId: "rose" },
  { id: "void", label: "Void", colorId: "obsidian" },
  { id: "vitality", label: "Vitality", colorId: "gold" },
  { id: "spirit", label: "Spirit", colorId: "purple" },
  { id: "force", label: "Force", colorId: "purple" },
  { id: "mental", label: "Mental", colorId: "purple" },
  { id: "sonic", label: "Sonic", colorId: "slate" },
  { id: "bludgeoning", label: "Bludgeoning", colorId: "crimson" },
  { id: "piercing", label: "Piercing", colorId: "crimson" },
  { id: "slashing", label: "Slashing", colorId: "crimson" }
];

const SAVE_TYPES = [
  { id: "reflex", label: "Reflex" },
  { id: "fortitude", label: "Fortitude" },
  { id: "will", label: "Will" },
  { id: "none", label: "No Save" }
];

const DAMAGE_TRIGGERS = [
  { id: "start", label: "Start of Turn" },
  { id: "end",   label: "End of Turn" },
  { id: "enter", label: "Entering / Moving Into" },
  { id: "both",  label: "On Entry & Start of Turn" }
];

const SICKNESS_CONDITIONS = [
  { id: "sickened-1",     label: "Sickened 1",                        slug: "sickened",  value: 1,    extra: "" },
  { id: "sickened-2",     label: "Sickened 2",                        slug: "sickened",  value: 2,    extra: "" },
  { id: "stinking-cloud", label: "Sickened 1 + Slowed 1 (Crit Fail)", slug: "sickened",  value: 1,    extra: "@Condition[slowed|value:1] on critical failure" },
  { id: "dazzled",        label: "Dazzled",                           slug: "dazzled",   value: null, extra: "" },
  { id: "drained-1",      label: "Drained 1",                         slug: "drained",   value: 1,    extra: "" },
  { id: "enfeebled-1",    label: "Enfeebled 1",                       slug: "enfeebled", value: 1,    extra: "" },
  { id: "fatigued",       label: "Fatigued",                          slug: "fatigued",  value: null, extra: "" }
];

const CUSTOM_CONDITIONS = [
  { id: "none",         label: "None (No Auto Condition)", slug: null,        value: null },
  { id: "concealed",    label: "Concealed (DC 5)",         slug: "concealed", value: null },
  { id: "hidden",       label: "Hidden (DC 11)",           slug: "hidden",    value: null },
  { id: "dazzled",      label: "Dazzled",                  slug: "dazzled",   value: null },
  { id: "off-guard",    label: "Off-Guard (-2 AC)",        slug: "off-guard", value: null },
  { id: "deafened",     label: "Deafened",                 slug: "deafened",  value: null },
  { id: "clumsy-1",     label: "Clumsy 1",                 slug: "clumsy",    value: 1 },
  { id: "enfeebled-1",  label: "Enfeebled 1",              slug: "enfeebled", value: 1 },
  { id: "frightened-1", label: "Frightened 1",             slug: "frightened",value: 1 },
  { id: "sickened-1",   label: "Sickened 1",               slug: "sickened",  value: 1 },
  { id: "slowed-1",     label: "Slowed 1",                 slug: "slowed",    value: 1 }
];

/* ------------------------------------------------------------------------- */
/* Foundry v14 Geometry & Live Schema Helpers                                */
/* ------------------------------------------------------------------------- */

function getGridMetrics() {
  const gridDist = Number(canvas?.grid?.distance) || 5;
  const gridSize = Number(canvas?.grid?.size) || 100;
  const pxPerUnit = Number(canvas?.dimensions?.distancePixels) || (gridSize / gridDist);
  const units = canvas?.grid?.units || "ft";
  return { gridDist, gridSize, pxPerUnit, units };
}

function distanceToPixels(distanceUnits) {
  const { gridDist, gridSize } = getGridMetrics();
  return Math.max(1, Math.round((Number(distanceUnits) / gridDist) * gridSize));
}

function getColorHex(colorId) {
  return COLOR_PRESETS.find(c => c.id === colorId)?.hex || COLOR_PRESETS[0].hex;
}

function getShapeTypesMap() {
  const docCls = typeof getDocumentClass === "function" ? getDocumentClass("Region") : null;
  const fieldTypes = docCls?.schema?.fields?.shapes?.element?.types;
  if (fieldTypes && typeof fieldTypes === "object") return fieldTypes;
  return foundry?.data?.BaseShapeData?.TYPES || CONFIG?.Region?.shapeTypes || {};
}

function getShapeDataClass(shapeType) {
  const map = getShapeTypesMap();
  if (map?.[shapeType]) return map[shapeType];
  const fallback = {
    circle: "CircleShapeData",
    cone: "ConeShapeData",
    line: "LineShapeData",
    rectangle: "RectangleShapeData",
    emanation: "EmanationShapeData"
  }[shapeType];
  return fallback ? (foundry?.data?.[fallback] || null) : null;
}

function getShapeFields(shapeType) {
  return getShapeDataClass(shapeType)?.schema?.fields || null;
}

function validateShape(shapeData) {
  const cls = getShapeDataClass(shapeData?.type);
  if (!cls) return false;
  try {
    new cls(shapeData);
    return true;
  } catch {
    return false;
  }
}

function buildV14Shape(state, { origin = { x: 0, y: 0 }, token = null, rotation = 0, forInteractivePlace = false } = {}) {
  const { gridSize, gridDist } = getGridMetrics();
  const tmplCfg = CONFIG?.Region?.templateModeConfig || {};
  const size = Math.max(1, Number(state.size) || 15);
  const sizePx = distanceToPixels(size);
  const gridBased = tmplCfg.gridBased !== undefined ? Boolean(tmplCfg.gridBased) : true;

  if (state.shape === "burst") {
    const fields = getShapeFields("circle");
    const circle = { type: "circle", x: Math.round(origin.x), y: Math.round(origin.y), radius: sizePx };
    if (fields?.gridBased) circle.gridBased = gridBased;
    return circle;
  }

  if (state.shape === "emanation") {
    const fields = getShapeFields("emanation");
    const baseW = token ? Math.round(Number(token.w ?? ((token.document?.width || 1) * gridSize))) : gridSize;
    const baseH = token ? Math.round(Number(token.h ?? ((token.document?.height || 1) * gridSize))) : gridSize;
    const baseX = token ? Math.round(Number(token.x ?? token.document?.x ?? origin.x)) : (forInteractivePlace ? 0 : Math.round(origin.x - baseW / 2));
    const baseY = token ? Math.round(Number(token.y ?? token.document?.y ?? origin.y)) : (forInteractivePlace ? 0 : Math.round(origin.y - baseH / 2));

    if (fields) {
      const candidate = { type: "emanation" };
      candidate[fields.distance && !fields.radius ? "distance" : "radius"] = sizePx;
      if (fields.base) {
        candidate.base = { type: "rectangle", x: baseX, y: baseY, width: baseW, height: baseH, rotation: 0 };
      } else {
        if (fields.x) candidate.x = baseX;
        if (fields.y) candidate.y = baseY;
        if (fields.width) candidate.width = baseW;
        if (fields.height) candidate.height = baseH;
      }
      if (fields.gridBased) candidate.gridBased = gridBased;
      if (validateShape(candidate)) return candidate;
    }

    const circleFields = getShapeFields("circle");
    const fallback = {
      type: "circle",
      x: token ? Math.round(baseX + baseW / 2) : Math.round(origin.x),
      y: token ? Math.round(baseY + baseH / 2) : Math.round(origin.y),
      radius: Math.round(sizePx + Math.max(baseW, baseH) / 2)
    };
    if (circleFields?.gridBased) fallback.gridBased = gridBased;
    return fallback;
  }

  if (state.shape === "cone") {
    const fields = getShapeFields("cone");
    const angle = Number(state.coneAngle) || Number(tmplCfg.coneAngle) || 90;
    if (fields) {
      const candidate = { type: "cone", x: Math.round(origin.x), y: Math.round(origin.y) };
      candidate[fields.distance && !fields.radius ? "distance" : "radius"] = sizePx;
      if (fields.angle) candidate.angle = angle;
      candidate[fields.direction && !fields.rotation ? "direction" : "rotation"] = rotation;
      if (fields.curvature) {
        const curv = tmplCfg.coneCurvature || "flat";
        const choices = fields.curvature.choices;
        const ok = !choices || (Array.isArray(choices) ? choices.includes(curv) : Object.prototype.hasOwnProperty.call(choices, curv));
        if (ok) candidate.curvature = curv;
      }
      if (fields.gridBased) candidate.gridBased = gridBased;
      if (validateShape(candidate)) return candidate;
    }
    const half = ((angle / 2) * Math.PI) / 180;
    const base = (rotation * Math.PI) / 180;
    const pts = [Math.round(origin.x), Math.round(origin.y)];
    for (let i = 0; i <= 12; i++) {
      const a = base - half + (i / 12) * half * 2;
      pts.push(Math.round(origin.x + Math.cos(a) * sizePx), Math.round(origin.y + Math.sin(a) * sizePx));
    }
    return { type: "polygon", points: pts };
  }

  if (state.shape === "line") {
    const fields = getShapeFields("line");
    const widthPx = distanceToPixels(Math.max(gridDist, Number(state.lineWidth) || gridDist));
    if (fields) {
      const candidate = { type: "line", x: Math.round(origin.x), y: Math.round(origin.y) };
      candidate[fields.distance && !fields.length ? "distance" : "length"] = sizePx;
      if (fields.width) candidate.width = widthPx;
      candidate[fields.direction && !fields.rotation ? "direction" : "rotation"] = rotation;
      if (fields.gridBased) candidate.gridBased = gridBased;
      if (validateShape(candidate)) return candidate;
    }
    return { type: "rectangle", x: Math.round(origin.x), y: Math.round(origin.y - widthPx / 2), width: sizePx, height: widthPx, rotation };
  }

  const wPx = distanceToPixels(Math.max(gridDist, Number(state.size) || 15));
  const hPx = distanceToPixels(state.squareLinked ? Math.max(gridDist, Number(state.size) || 15) : Math.max(gridDist, Number(state.squareHeight) || 15));
  return {
    type: "rectangle",
    x: forInteractivePlace ? 0 : Math.round((origin.x - wPx / 2) / gridSize) * gridSize,
    y: forInteractivePlace ? 0 : Math.round((origin.y - hPx / 2) / gridSize) * gridSize,
    width: wPx,
    height: hPx,
    rotation: 0
  };
}

/* ------------------------------------------------------------------------- */
/* Native Foundry v14 Region Behaviors                                       */
/* ------------------------------------------------------------------------- */

function buildDifficultTerrainBehavior(multiplier) {
  const mult = Number(multiplier) === 3 ? 3 : 2;
  const dataModel = CONFIG?.RegionBehavior?.dataModels?.modifyMovementCost
    || foundry?.data?.regionBehaviors?.ModifyMovementCostRegionBehaviorType
    || null;
  const fields = dataModel?.schema?.fields;
  if (!fields) return null;

  const system = {};
  const ignoreAir = new Set(["fly", "blink", "teleport", "displace"]);
  if (fields.difficulties) {
    const difficulties = {};
    const keys = fields.difficulties.fields
      ? Object.keys(fields.difficulties.fields)
      : Object.keys(CONFIG?.Token?.movement?.actions || { walk: {}, climb: {}, crawl: {}, swim: {}, burrow: {} });
    for (const k of keys) {
      if (!ignoreAir.has(k)) difficulties[k] = mult;
    }
    if (!Object.keys(difficulties).length) difficulties.walk = mult;
    system.difficulties = difficulties;
  } else if (fields.cost || fields.multiplier) {
    if (fields.cost) system.cost = mult;
    if (fields.multiplier) system.multiplier = mult;
    if (fields.movementTypes) {
      const keys = Object.keys(CONFIG?.Token?.movement?.actions || { walk: {}, climb: {}, crawl: {}, swim: {}, burrow: {} });
      system.movementTypes = keys.filter(k => !ignoreAir.has(k));
    }
  }

  try {
    if (typeof dataModel === "function") new dataModel(system);
  } catch (err) {
    console.warn("PF2e Awesome GM Utilities | modifyMovementCost validation failed:", err);
    return null;
  }

  return {
    name: mult >= 3 ? "Greater Difficult Terrain (×3)" : "Difficult Terrain (×2)",
    type: "modifyMovementCost",
    disabled: false,
    system
  };
}

function buildAdjustDarknessBehavior() {
  const dataModel = CONFIG?.RegionBehavior?.dataModels?.adjustDarknessLevel
    || foundry?.data?.regionBehaviors?.AdjustDarknessLevelRegionBehaviorType
    || null;
  if (!dataModel?.schema?.fields) return null;

  const modes = dataModel.MODES || CONST?.REGION_DARKNESS_MODES || {};
  const system = { mode: typeof modes.OVERRIDE === "number" ? modes.OVERRIDE : 0, modifier: 1 };
  try {
    if (typeof dataModel === "function") new dataModel(system);
  } catch (err) {
    console.warn("PF2e Awesome GM Utilities | adjustDarknessLevel validation failed:", err);
    return null;
  }

  return { name: "Area of Darkness", type: "adjustDarknessLevel", disabled: false, system };
}

function buildAreaEffectScriptBehavior(eventsList) {
  const behaviorDocCls = typeof getDocumentClass === "function" ? getDocumentClass("RegionBehavior") : null;
  const dataModel = CONFIG?.RegionBehavior?.dataModels?.executeScript
    || foundry?.data?.regionBehaviors?.ExecuteScriptRegionBehaviorType
    || null;
  const sysFields = dataModel?.schema?.fields || null;
  const rootFields = behaviorDocCls?.schema?.fields || null;

  const behavior = {
    name: "Quick Shapes Area Automation",
    type: "executeScript",
    disabled: false,
    system: {
      source: `if (game.user.isActiveGM) { await game.pf2eAwesomeGmUtilities?.quickShapes?.handleRegionEvent?.(event, region, behavior); }`
    }
  };
  if (sysFields?.events || !rootFields?.events) behavior.system.events = eventsList;
  if (rootFields?.events) behavior.events = eventsList;
  return behavior;
}

function sceneBlocksRegionDarkness() {
  const scene = canvas?.scene;
  if (!scene) return false;
  const gl = scene.environment?.globalLight;
  if (gl && typeof gl === "object") {
    return Boolean(gl.enabled) && Number(gl.darkness?.max ?? 1) >= 1;
  }
  return scene.globalLight === true && (scene.globalLightThreshold == null || Number(scene.globalLightThreshold) >= 1);
}

function getRegionCenter(regionDoc) {
  const s = regionDoc?.shapes?.[0];
  if (s) {
    if (s.type === "rectangle") return { x: Number(s.x || 0) + Number(s.width || 0) / 2, y: Number(s.y || 0) + Number(s.height || 0) / 2 };
    if (s.type === "emanation" && s.base?.type === "rectangle") {
      return { x: Number(s.base.x || 0) + Number(s.base.width || 0) / 2, y: Number(s.base.y || 0) + Number(s.base.height || 0) / 2 };
    }
    if (Number.isFinite(s.x) && Number.isFinite(s.y)) return { x: s.x, y: s.y };
  }
  const c = regionDoc?.object?.bounds?.center || regionDoc?.object?.center;
  return (c && Number.isFinite(c.x) && Number.isFinite(c.y)) ? { x: c.x, y: c.y } : null;
}

function getActiveLevelPatch(docClassName) {
  const levelId = canvas?.level?.id;
  const docCls = levelId && typeof getDocumentClass === "function" ? getDocumentClass(docClassName) : null;
  return docCls?.schema?.fields?.levels ? { levels: [levelId] } : {};
}

function getTokenAttachmentPatch(token) {
  const docCls = token?.id && typeof getDocumentClass === "function" ? getDocumentClass("Region") : null;
  return docCls?.schema?.fields?.attachment?.fields?.token ? { attachment: { token: token.id } } : {};
}

/* ------------------------------------------------------------------------- */
/* PF2e Native Condition & Sense Helpers                                     */
/* ------------------------------------------------------------------------- */

function getActorVisionTier(actor) {
  const raw = actor?.perception?.senses ?? actor?.system?.perception?.senses ?? actor?.system?.traits?.senses ?? [];
  const list = Array.isArray(raw) ? raw : (raw instanceof Map || raw instanceof Set ? Array.from(raw.values()) : (raw && typeof raw === "object" ? Object.values(raw) : []));
  let tier = "normal";
  for (const s of list) {
    const t = String(s?.type ?? s?.slug ?? s ?? "").toLowerCase();
    if (t === "greater-darkvision" || t === "greaterdarkvision") return "greater-darkvision";
    if (t === "darkvision") tier = "darkvision";
    else if (t === "low-light-vision" && tier === "normal") tier = "low-light-vision";
  }
  return tier;
}

async function applyTrackedCondition(actor, slug, value, regionId, { persistent = false } = {}) {
  if (!actor || !slug) return false;
  const numericVal = value ? Math.max(1, Number(value)) : null;
  const findCond = () => (actor.itemTypes?.condition || []).find(
    c => c.slug === slug && !c.isLocked && !c.system?.references?.parent
  );

  const existing = findCond();
  if (existing) {
    if (!persistent && regionId) {
      const tracked = existing.flags?.[MODULE_ID]?.quickShapeRegions;
      if (!Array.isArray(tracked)) return false; // Existing condition from another source — leave untouched
      if (!tracked.includes(regionId)) {
        await existing.setFlag(MODULE_ID, "quickShapeRegions", [...tracked, regionId]);
      }
    }
    if (numericVal && Number(existing.value || 0) < numericVal && typeof actor.increaseCondition === "function") {
      await actor.increaseCondition(slug, { min: numericVal });
    }
    return true;
  }

  try {
    if (numericVal && typeof actor.increaseCondition === "function") {
      await actor.increaseCondition(slug, { min: numericVal });
    } else if (typeof actor.toggleCondition === "function") {
      await actor.toggleCondition(slug, { active: true });
    }
    if (!persistent && regionId) {
      const created = findCond();
      if (created) await created.setFlag(MODULE_ID, "quickShapeRegions", [regionId]);
    }
    return true;
  } catch (err) {
    console.warn(`PF2e Awesome GM Utilities | Could not apply condition '${slug}' to ${actor.name}:`, err);
    return false;
  }
}

async function removeTrackedCondition(actor, slug, regionId) {
  if (!actor || !regionId) return;
  const conds = (actor.itemTypes?.condition || []).filter(c => !slug || c.slug === slug);
  for (const cond of conds) {
    const tracked = cond.flags?.[MODULE_ID]?.quickShapeRegions;
    if (!Array.isArray(tracked) || !tracked.includes(regionId)) continue;
    const remaining = tracked.filter(id => id !== regionId);
    try {
      if (remaining.length > 0) await cond.setFlag(MODULE_ID, "quickShapeRegions", remaining);
      else await cond.delete();
    } catch (err) {
      console.warn(`PF2e Awesome GM Utilities | Could not remove condition '${cond.slug}':`, err);
    }
  }
}

async function cleanupAllConditionsForRegion(scene, regionId) {
  if (!scene || !regionId) return;
  const seen = new Set();
  for (const td of scene.tokens || []) {
    const actor = td.actor;
    if (!actor || seen.has(actor.uuid)) continue;
    seen.add(actor.uuid);
    await removeTrackedCondition(actor, null, regionId);
  }
}

function getOngoingConditionsForMeta(meta) {
  const list = [];
  if (!meta) return list;
  if (meta.effect === "fog" && meta.fogAutoCondition !== false) {
    list.push({ slug: meta.fogLevel === "hidden" ? "hidden" : "concealed", value: null });
  } else if (meta.effect === "darkness" && meta.darknessTier === "rank4" && meta.darknessAutoConcealed !== false) {
    list.push({ slug: "concealed", value: null });
  } else if (meta.effect === "sickness") {
    if (meta.sicknessConcealed) list.push({ slug: "concealed", value: null });
    if (meta.sicknessMode === "auto" && meta.sicknessRemoveOnExit) {
      const c = SICKNESS_CONDITIONS.find(x => x.id === meta.sicknessCondition) || SICKNESS_CONDITIONS[0];
      if (c?.slug) list.push({ slug: c.slug, value: c.value });
    }
  } else if (meta.effect === "custom" && meta.customCondition && meta.customCondition !== "none") {
    const cc = CUSTOM_CONDITIONS.find(x => x.id === meta.customCondition);
    if (cc?.slug) list.push({ slug: cc.slug, value: cc.value });
  }
  return list;
}

function getRequiredRegionEvents(meta) {
  const E = CONST?.REGION_EVENTS || {};
  const ENTER = E.TOKEN_ENTER || "tokenEnter";
  const EXIT = E.TOKEN_EXIT || "tokenExit";
  const TURN_START = E.TOKEN_TURN_START || "tokenTurnStart";
  const TURN_END = E.TOKEN_TURN_END || "tokenTurnEnd";

  if (!meta || meta.effect === "none" || meta.effect === "light" || meta.effect === "terrain") return [];
  if (meta.effect === "fog") return meta.fogAutoCondition !== false ? [ENTER, EXIT] : [];
  if (meta.effect === "darkness") return (meta.darknessTier === "rank4" && meta.darknessAutoConcealed !== false) ? [ENTER, EXIT] : [];
  if (meta.effect === "damage") {
    if (meta.damageTrigger === "start") return [TURN_START];
    if (meta.damageTrigger === "end") return [TURN_END];
    if (meta.damageTrigger === "enter") return [ENTER];
    return [ENTER, TURN_START];
  }
  if (meta.effect === "sickness") {
    return meta.sicknessMode === "auto" ? [ENTER, EXIT] : [ENTER, EXIT, TURN_START];
  }
  if (meta.effect === "custom") {
    const evs = new Set();
    if (meta.customCondition && meta.customCondition !== "none") { evs.add(ENTER); evs.add(EXIT); }
    if (meta.customSave && meta.customSave !== "none") { evs.add(ENTER); evs.add(TURN_START); }
    return Array.from(evs);
  }
  return [];
}

/* ------------------------------------------------------------------------- */
/* Naming & PF2e Chat Cards                                                  */
/* ------------------------------------------------------------------------- */

function formatShapeSummary(state) {
  const { units } = getGridMetrics();
  const size = Math.max(1, Number(state.size) || 15);
  if (state.shape === "burst") return `${size} ${units} Burst`;
  if (state.shape === "emanation") return `${size} ${units} Emanation`;
  if (state.shape === "cone") return `${size} ${units} Cone (${Number(state.coneAngle) || 90}°)`;
  if (state.shape === "line") return `${size} ${units} × ${Number(state.lineWidth) || 5} ${units} Line`;
  const h = state.squareLinked ? size : Math.max(1, Number(state.squareHeight) || size);
  return h === size ? `${size} ${units} Square` : `${size} × ${h} ${units} Area`;
}

function buildPlacementName(state) {
  const shapeText = formatShapeSummary(state);
  switch (state.effect) {
    case "darkness":
      return `${state.darknessTier === "rank4" ? "Magical Darkness (Rank 4)" : "Darkness (Rank 2)"} — ${shapeText}`;
    case "terrain":
      return `${Number(state.terrainMultiplier) >= 3 ? "Greater Difficult Terrain" : "Difficult Terrain"} — ${shapeText}`;
    case "damage": {
      const dt = DAMAGE_TYPES.find(d => d.id === state.damageType)?.label || "Fire";
      const saveStr = state.damageSave && state.damageSave !== "none"
        ? ` · DC ${Number(state.damageDC) || 20} ${SAVE_TYPES.find(s => s.id === state.damageSave)?.label || ""}`
        : "";
      return `${dt} Hazard (${(state.damageFormula || "2d6").trim()}${saveStr})`;
    }
    case "sickness": {
      const cond = SICKNESS_CONDITIONS.find(c => c.id === state.sicknessCondition)?.label || "Sickened 1";
      return `Noxious Cloud (${cond} · DC ${Number(state.sicknessDC) || 20} Fort)`;
    }
    case "fog":
      return `${state.fogLevel === "hidden" ? "Thick Fog (Hidden · DC 11)" : "Obscuring Mist (Concealed · DC 5)"} — ${shapeText}`;
    case "light":
      return `Light Source (${Number(state.size) || 20}/${(Number(state.size) || 20) * 2} ${getGridMetrics().units})`;
    case "custom":
      return `${(state.customLabel || "").trim() || "Tactical Zone"} — ${shapeText}`;
    default:
      return shapeText;
  }
}

function buildEffectBadge(meta) {
  switch (meta.effect) {
    case "darkness": return meta.darknessTier === "rank4" ? "Darkness R4" : "Darkness R2";
    case "terrain":  return Number(meta.terrainMultiplier) >= 3 ? "Terrain ×3" : "Terrain ×2";
    case "damage":   return `${meta.damageFormula || "2d6"} ${DAMAGE_TYPES.find(d => d.id === meta.damageType)?.label || "Damage"}`;
    case "sickness": return `DC ${meta.sicknessDC || 20} Fort`;
    case "fog":      return meta.fogLevel === "hidden" ? "Hidden DC 11" : "Concealed DC 5";
    case "light":    return "Light";
    case "custom": {
      const cc = CUSTOM_CONDITIONS.find(c => c.id === meta.customCondition);
      if (cc?.slug) return cc.label.split(" ")[0];
      return meta.customSave && meta.customSave !== "none" ? `DC ${meta.customDC || 20}` : "Custom";
    }
    default:         return meta.shapeSummary || "Shape";
  }
}

function getEffectIcon(effectId) {
  return EFFECT_PRESETS.find(p => p.id === effectId)?.iconClass || "fa-solid fa-draw-polygon";
}

async function postQuickShapeChatCard(meta, { tokenDoc = null, triggerText = "" } = {}) {
  const title = escapeHtml(meta.name || "Tactical Area");
  const shapeInfo = escapeHtml(meta.shapeSummary || "");
  const icon = getEffectIcon(meta.effect);
  const lines = [];
  const actor = tokenDoc?.actor || null;

  if (tokenDoc) {
    lines.push(`<p class="pf2e-qs-chat-target"><strong>${escapeHtml(tokenDoc.name || actor?.name || "Creature")}</strong> ${escapeHtml(triggerText || "is inside this area.")}</p>`);
  }

  if (meta.effect === "darkness") {
    if (meta.darknessTier === "rank4") {
      lines.push(`<p><strong>Magical Darkness (Rank 4+):</strong> Pitch black to normal/low-light vision. Standard <strong>darkvision</strong> treats targets inside as @Condition[concealed] (@Check[flat|dc:5]); <strong>Greater Darkvision</strong> sees clearly.</p>`);
    } else {
      lines.push(`<p><strong>Darkness (Rank 2):</strong> Suppresses non-magical light. Normal/low-light vision cannot see inside (@Condition[hidden] — @Check[flat|dc:11]); creatures with <strong>Darkvision</strong> see normally.</p>`);
    }
  } else if (meta.effect === "terrain") {
    const extra = Number(meta.terrainMultiplier) >= 3 ? "+10 ft (×3)" : "+5 ft (×2)";
    lines.push(`<p><strong>${Number(meta.terrainMultiplier) >= 3 ? "Greater " : ""}Difficult Terrain:</strong> Each square costs <strong>${extra}</strong> extra movement. Cannot Step into difficult terrain.</p>`);
  } else if (meta.effect === "damage") {
    const formula = (meta.damageFormula || "2d6").trim();
    const dtype = (meta.damageType || "fire").toLowerCase();
    if (!tokenDoc) {
      lines.push(`<p><strong>Trigger:</strong> ${escapeHtml(DAMAGE_TRIGGERS.find(t => t.id === meta.damageTrigger)?.label || "Start of Turn")}</p>`);
    }
    if (meta.damageSave && meta.damageSave !== "none") {
      lines.push(`<p><strong>Save:</strong> @Check[${escapeHtml(meta.damageSave)}|dc:${Number(meta.damageDC) || 20}|basic] · <strong>Damage:</strong> @Damage[${escapeHtml(formula)}[${escapeHtml(dtype)}]]</p>`);
    } else {
      lines.push(`<p><strong>Damage:</strong> @Damage[${escapeHtml(formula)}[${escapeHtml(dtype)}]]</p>`);
    }
  } else if (meta.effect === "sickness") {
    const condObj = SICKNESS_CONDITIONS.find(c => c.id === meta.sicknessCondition) || SICKNESS_CONDITIONS[0];
    const condTag = condObj.value ? `@Condition[${condObj.slug}|value:${condObj.value}]` : `@Condition[${condObj.slug}]`;
    lines.push(`<p><strong>Save:</strong> @Check[fortitude|dc:${Number(meta.sicknessDC) || 20}] · <strong>Failure:</strong> ${condTag}${condObj.extra ? ` (${condObj.extra})` : ""}</p>`);
    if (meta.sicknessConcealed) {
      lines.push(`<p><strong>Cloud:</strong> Creatures inside automatically gain @Condition[concealed] (@Check[flat|dc:5]).</p>`);
    }
    if (actor && condObj?.slug) {
      lines.push(
        `<div class="pf2e-qs-chat-actions"><button type="button" class="pf2e-qs-chat-apply-btn" ` +
        `data-qs-apply-condition="${escapeHtml(condObj.slug)}" data-qs-cond-value="${condObj.value || ""}" ` +
        `data-qs-actor-uuid="${escapeHtml(actor.uuid)}"><i class="fa-solid fa-biohazard"></i> Apply ${escapeHtml(condObj.label)} to ${escapeHtml(tokenDoc.name)}</button></div>`
      );
    }
  } else if (meta.effect === "fog") {
    lines.push(meta.fogLevel === "hidden"
      ? `<p><strong>Heavy Fog:</strong> Tokens inside automatically receive @Condition[hidden] (@Check[flat|dc:11]).</p>`
      : `<p><strong>Obscuring Mist:</strong> Tokens inside automatically receive @Condition[concealed] (@Check[flat|dc:5]).</p>`);
  } else if (meta.effect === "light") {
    const bright = Number(meta.size) || 20;
    const { units } = getGridMetrics();
    lines.push(`<p><strong>Illumination:</strong> Bright light in <strong>${bright} ${units}</strong> and dim light out to <strong>${bright * 2} ${units}</strong>.</p>`);
  } else if (meta.effect === "custom") {
    if (meta.customSave && meta.customSave !== "none") lines.push(`<p><strong>Check:</strong> @Check[${escapeHtml(meta.customSave)}|dc:${Number(meta.customDC) || 20}]</p>`);
    const cc = CUSTOM_CONDITIONS.find(c => c.id === meta.customCondition);
    if (cc?.slug) lines.push(`<p><strong>Condition Inside:</strong> ${cc.value ? `@Condition[${cc.slug}|value:${cc.value}]` : `@Condition[${cc.slug}]`}</p>`);
    if (meta.customNote) lines.push(`<p>${escapeHtml(meta.customNote)}</p>`);
  } else {
    lines.push(`<p>Measured PF2e area placed on the active scene.</p>`);
  }

  await ChatMessage.create({
    user: game.user.id,
    speaker: { alias: "PF2e Quick Shapes" },
    content: `<div class="pf2e-qs-chat-card"><div class="pf2e-qs-chat-header"><i class="${icon}"></i><div class="pf2e-qs-chat-titles"><strong>${title}</strong>${shapeInfo ? `<span>${shapeInfo}</span>` : ""}</div></div><div class="pf2e-qs-chat-body">${lines.join("\n")}</div></div>`
  });
}

/* ------------------------------------------------------------------------- */
/* Reversible Hook Lifecycle (Zero Overhead When Disabled or Closed)         */
/* ------------------------------------------------------------------------- */

const _deletingGroupIds = new Set();
const _recentEventDedup = new Map();
let _activeAppInstance = null;
let _coreHooks = [];
let _chatClickHandler = null;

function isDuplicateEvent(key, windowMs = 1200) {
  const now = Date.now();
  if (now - (_recentEventDedup.get(key) || 0) < windowMs) return true;
  _recentEventDedup.set(key, now);
  if (_recentEventDedup.size > 150) {
    for (const [k, ts] of _recentEventDedup) {
      if (now - ts > 5000) _recentEventDedup.delete(k);
    }
  }
  return false;
}

function scheduleAppRefresh() {
  if (!_activeAppInstance?.rendered) return;
  clearTimeout(_activeAppInstance._refreshTimer);
  _activeAppInstance._refreshTimer = setTimeout(() => {
    if (_activeAppInstance?.rendered) _activeAppInstance.render({ force: false });
  }, 60);
}

export async function handleQuickShapeRegionEvent(event, region) {
  if (!game.user?.isActiveGM || !isQuickShapesEnabled()) return;
  const meta = region?.flags?.[MODULE_ID]?.quickShape;
  if (!meta) return;

  const eventName = event?.name || "";
  const tokenDoc = event?.data?.token || null;
  const actor = tokenDoc?.actor || null;
  if (!tokenDoc || !actor) return;

  const E = CONST?.REGION_EVENTS || {};
  const ENTER = E.TOKEN_ENTER || "tokenEnter";
  const EXIT = E.TOKEN_EXIT || "tokenExit";
  const TURN_START = E.TOKEN_TURN_START || "tokenTurnStart";
  const TURN_END = E.TOKEN_TURN_END || "tokenTurnEnd";

  if (eventName === ENTER) {
    for (const c of getOngoingConditionsForMeta(meta)) {
      await applyTrackedCondition(actor, c.slug, c.value, region.id);
    }
    if (meta.effect === "sickness") {
      if (meta.sicknessMode === "auto" && !meta.sicknessRemoveOnExit) {
        const c = SICKNESS_CONDITIONS.find(x => x.id === meta.sicknessCondition) || SICKNESS_CONDITIONS[0];
        if (c?.slug) await applyTrackedCondition(actor, c.slug, c.value, region.id, { persistent: true });
      } else if (meta.sicknessMode !== "auto" && !isDuplicateEvent(`${region.id}:${tokenDoc.id}:enter`)) {
        await postQuickShapeChatCard(meta, { tokenDoc, triggerText: "entered the noxious cloud — Fortitude save required:" });
      }
    } else if (meta.effect === "damage" && (meta.damageTrigger === "enter" || meta.damageTrigger === "both")) {
      if (!isDuplicateEvent(`${region.id}:${tokenDoc.id}:enter`)) {
        await postQuickShapeChatCard(meta, { tokenDoc, triggerText: "entered the hazard area:" });
      }
    } else if (meta.effect === "custom" && meta.customSave && meta.customSave !== "none") {
      if (!isDuplicateEvent(`${region.id}:${tokenDoc.id}:enter`)) {
        await postQuickShapeChatCard(meta, { tokenDoc, triggerText: "entered the zone:" });
      }
    }
    return;
  }

  if (eventName === EXIT) {
    await removeTrackedCondition(actor, null, region.id);
    return;
  }

  if (eventName === TURN_START) {
    if (meta.effect === "damage" && (meta.damageTrigger === "start" || meta.damageTrigger === "both")) {
      if (!isDuplicateEvent(`${region.id}:${tokenDoc.id}:turnStart`)) {
        await postQuickShapeChatCard(meta, { tokenDoc, triggerText: "started their turn inside the hazard:" });
      }
    } else if (meta.effect === "sickness" && meta.sicknessMode !== "auto") {
      if (!isDuplicateEvent(`${region.id}:${tokenDoc.id}:turnStart`)) {
        await postQuickShapeChatCard(meta, { tokenDoc, triggerText: "started their turn inside the noxious cloud:" });
      }
    } else if (meta.effect === "custom" && meta.customSave && meta.customSave !== "none") {
      if (!isDuplicateEvent(`${region.id}:${tokenDoc.id}:turnStart`)) {
        await postQuickShapeChatCard(meta, { tokenDoc, triggerText: "started their turn inside the zone:" });
      }
    }
    return;
  }

  if (eventName === TURN_END && meta.effect === "damage" && meta.damageTrigger === "end") {
    if (!isDuplicateEvent(`${region.id}:${tokenDoc.id}:turnEnd`)) {
      await postQuickShapeChatCard(meta, { tokenDoc, triggerText: "ended their turn inside the hazard:" });
    }
  }
}

/* ------------------------------------------------------------------------- */
/* QuickShapesApp (ApplicationV2)                                            */
/* ------------------------------------------------------------------------- */

export class QuickShapesApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "pf2e-quick-shapes",
    tag: "section",
    classes: ["pf2e-gm-utility", "pf2e-quick-shapes-window"],
    window: {
      title: "PF2E_AWESOME_GM.QuickShapes.Title",
      icon: "fa-solid fa-draw-polygon",
      resizable: true
    },
    position: {
      width: 416,
      height: "auto"
    },
    actions: {
      selectShape: QuickShapesApp._onSelectShape,
      selectPresetSize: QuickShapesApp._onSelectPresetSize,
      selectColor: QuickShapesApp._onSelectColor,
      selectVisibility: QuickShapesApp._onSelectVisibility,
      selectConeAngle: QuickShapesApp._onSelectConeAngle,
      selectLineWidth: QuickShapesApp._onSelectLineWidth,
      selectEffect: QuickShapesApp._onSelectEffect,
      resetEffect: QuickShapesApp._onResetEffect,
      selectDarknessTier: QuickShapesApp._onSelectDarknessTier,
      fixSceneGlobalLight: QuickShapesApp._onFixSceneGlobalLight,
      selectTerrainMult: QuickShapesApp._onSelectTerrainMult,
      selectSicknessMode: QuickShapesApp._onSelectSicknessMode,
      placeCanvas: QuickShapesApp._onPlaceCanvas,
      placeOnToken: QuickShapesApp._onPlaceOnToken,
      panPlaced: QuickShapesApp._onPanPlaced,
      togglePlacedVis: QuickShapesApp._onTogglePlacedVis,
      postPlacedCard: QuickShapesApp._onPostPlacedCard,
      deletePlaced: QuickShapesApp._onDeletePlaced,
      clearQuickShapes: QuickShapesApp._onClearQuickShapes
    }
  };

  static PARTS = {
    main: {
      template: `modules/${MODULE_ID}/templates/quick-shapes.hbs`
    }
  };

  constructor(options = {}) {
    super(options);
    _activeAppInstance = this;
    this._isPlacing = false;
    this._bannerEl = null;
    this._refreshTimer = null;
    this._savedScrollTop = 0;
    this._uiHooks = [];

    this._state = {
      shape: "burst",
      size: 20,
      coneAngle: 90,
      lineWidth: 5,
      squareLinked: true,
      squareHeight: 15,
      color: "crimson",
      visibility: "always",
      attachToToken: false,
      keepPlacing: false,
      advancedOpen: false,
      effect: "none",
      darknessTier: "rank2", // "rank2" | "rank4"
      darknessHideOutline: true,
      darknessAutoConcealed: true,
      terrainMultiplier: 2,
      damageFormula: "2d6",
      damageType: "fire",
      damageSave: "reflex",
      damageDC: 20,
      damageTrigger: "start",
      sicknessCondition: "sickened-1",
      sicknessDC: 20,
      sicknessConcealed: true,
      sicknessMode: "prompt",
      sicknessRemoveOnExit: false,
      fogLevel: "concealed",
      fogAutoCondition: true,
      customLabel: "",
      customCondition: "none",
      customSave: "none",
      customDC: 20,
      customNote: "",
      postToChat: false
    };
  }

  /**
   * Enables or disables background GM hooks cleanly so turning Quick Shapes OFF in
   * Module Settings leaves zero hooks and zero document listeners running.
   */
  static setEnabled(enabled) {
    if (!game.user?.isGM) return;
    if (enabled) {
      if (_coreHooks.length > 0) return;

      const onDeleteRegion = async (regionDoc) => {
        const qs = regionDoc?.flags?.[MODULE_ID]?.quickShape;
        if (!qs) return;
        const scene = regionDoc.parent;
        if (game.user.isActiveGM) await cleanupAllConditionsForRegion(scene, regionDoc.id);
        const groupId = qs.groupId;
        if (qs.linkedLightId && groupId && !_deletingGroupIds.has(groupId) && scene?.lights?.has(qs.linkedLightId)) {
          _deletingGroupIds.add(groupId);
          try {
            await scene.deleteEmbeddedDocuments("AmbientLight", [qs.linkedLightId]);
          } finally {
            _deletingGroupIds.delete(groupId);
          }
        }
        scheduleAppRefresh();
      };

      const onDeleteLight = async (lightDoc) => {
        const qs = lightDoc?.flags?.[MODULE_ID]?.quickShape;
        if (!qs) return;
        const groupId = qs.groupId;
        const scene = lightDoc.parent;
        if (qs.linkedRegionId && groupId && !_deletingGroupIds.has(groupId) && scene?.regions?.has(qs.linkedRegionId)) {
          _deletingGroupIds.add(groupId);
          try {
            await scene.deleteEmbeddedDocuments("Region", [qs.linkedRegionId]);
          } finally {
            _deletingGroupIds.delete(groupId);
          }
        }
        scheduleAppRefresh();
      };

      _coreHooks.push(
        ["deleteRegion", Hooks.on("deleteRegion", onDeleteRegion)],
        ["deleteAmbientLight", Hooks.on("deleteAmbientLight", onDeleteLight)]
      );

      _chatClickHandler = async (event) => {
        const btn = event.target?.closest?.("[data-qs-apply-condition]");
        if (!btn || !game.user?.isGM) return;
        event.preventDefault();
        const slug = btn.dataset.qsApplyCondition;
        const value = btn.dataset.qsCondValue ? Number(btn.dataset.qsCondValue) : null;
        const actorUuid = btn.dataset.qsActorUuid;
        if (!slug || !actorUuid) return;
        try {
          const actor = await fromUuid(actorUuid);
          if (!actor) return;
          await applyTrackedCondition(actor, slug, value, null, { persistent: true });
          ui.notifications?.info(`Applied ${slug}${value ? ` ${value}` : ""} to ${actor.name}.`);
        } catch (err) {
          console.error("PF2e Awesome GM Utilities | Failed to apply condition from chat card:", err);
        }
      };
      document.addEventListener("click", _chatClickHandler);
    } else {
      for (const [name, id] of _coreHooks) Hooks.off(name, id);
      _coreHooks = [];
      if (_chatClickHandler) {
        document.removeEventListener("click", _chatClickHandler);
        _chatClickHandler = null;
      }
      if (_activeAppInstance?.rendered) {
        _activeAppInstance.close();
      }
    }
  }

  _bindUiHooks() {
    if (this._uiHooks.length > 0) return;
    this._uiHooks.push(
      ["createRegion", Hooks.on("createRegion", (d) => { if (d?.flags?.[MODULE_ID]?.quickShape) scheduleAppRefresh(); })],
      ["updateRegion", Hooks.on("updateRegion", (d) => { if (d?.flags?.[MODULE_ID]?.quickShape) scheduleAppRefresh(); })],
      ["updateScene", Hooks.on("updateScene", (sc) => { if (sc?.id === canvas?.scene?.id) scheduleAppRefresh(); })],
      ["canvasReady", Hooks.on("canvasReady", () => scheduleAppRefresh())],
      ["controlToken", Hooks.on("controlToken", () => scheduleAppRefresh())]
    );
  }

  _unbindUiHooks() {
    for (const [name, id] of this._uiHooks) Hooks.off(name, id);
    this._uiHooks = [];
  }

  render(options = {}, _legacyOptions = {}) {
    if (typeof options === "boolean") options = { force: options };
    ensureQuickShapesStylesheet();
    return super.render(options, _legacyOptions);
  }

  async toggle() {
    if (!game.user?.isGM) {
      ui.notifications?.warn("Only the GM can use Quick Shapes.");
      return;
    }
    if (!isQuickShapesEnabled()) {
      ui.notifications?.warn("Enable 'Quick Shapes & Area Effects' in Module Settings first.");
      return;
    }
    await ensureQuickShapesStylesheet();
    if (this.rendered) await this.close();
    else this.render({ force: true });
  }

  async close(options = {}) {
    this._unbindUiHooks();
    this._removePlacementBanner();
    this._isPlacing = false;
    clearTimeout(this._refreshTimer);
    return super.close(options);
  }

  _preRender(context, options) {
    const scrollEl = this.element?.querySelector?.(".qs-scroll-body");
    if (scrollEl) this._savedScrollTop = scrollEl.scrollTop;
    return super._preRender?.(context, options);
  }

  /* ----------------------------------------------------------------------- */
  /* Template Context                                                        */
  /* ----------------------------------------------------------------------- */

  async _prepareContext(_options) {
    const s = this._state;
    const { units } = getGridMetrics();
    const activeShapeDef = SHAPE_DEFS.find(d => d.id === s.shape) || SHAPE_DEFS[0];
    const selectedToken = canvas?.tokens?.controlled?.[0] || null;
    const placedItems = this._collectSceneQuickShapes();

    const shapes = SHAPE_DEFS.map(def => ({ ...def, active: def.id === s.shape }));
    const sizePresets = activeShapeDef.presets.map(val => ({ value: val, label: `${val}`, units, active: Number(s.size) === val }));
    const colors = COLOR_PRESETS.map(c => ({ ...c, active: c.id === s.color }));
    const effects = EFFECT_PRESETS.map(e => ({ ...e, active: e.id === s.effect }));
    const activeEffectDef = effects.find(e => e.id === s.effect) || effects[0];

    const damageTypes = DAMAGE_TYPES.map(d => ({ ...d, selected: d.id === s.damageType }));
    const saveTypes = SAVE_TYPES.map(sv => ({ ...sv, selected: sv.id === s.damageSave }));
    const customSaveTypes = [
      { id: "none", label: "No Save", selected: s.customSave === "none" },
      { id: "reflex", label: "Reflex", selected: s.customSave === "reflex" },
      { id: "fortitude", label: "Fortitude", selected: s.customSave === "fortitude" },
      { id: "will", label: "Will", selected: s.customSave === "will" },
      { id: "flat", label: "Flat Check", selected: s.customSave === "flat" }
    ];
    const customConditions = CUSTOM_CONDITIONS.map(cc => ({ ...cc, selected: cc.id === s.customCondition }));
    const damageTriggers = DAMAGE_TRIGGERS.map(tr => ({ ...tr, selected: tr.id === s.damageTrigger }));
    const sicknessConditions = SICKNESS_CONDITIONS.map(sc => ({ ...sc, selected: sc.id === s.sicknessCondition }));

    const supportsTokenPlacement = s.shape === "burst" || s.shape === "emanation" || s.shape === "square";
    const needsGlobalLightFix = s.effect === "darkness" && sceneBlocksRegionDarkness();

    return {
      state: s,
      units,
      shapes,
      activeShapeDef,
      sizePresets,
      colors,
      effects,
      activeEffectDef,
      hasActiveEffect: s.effect !== "none",
      previewName: buildPlacementName(s),
      isCone: s.shape === "cone",
      isLine: s.shape === "line",
      isSquare: s.shape === "square",
      isCone90: Number(s.coneAngle) === 90,
      isCone60: Number(s.coneAngle) === 60,
      isLine5: Number(s.lineWidth) === 5,
      isLine10: Number(s.lineWidth) === 10,
      isLine15: Number(s.lineWidth) === 15,
      isVisAlways: s.visibility === "always",
      isVisGm: s.visibility === "gm",
      isEffectDarkness: s.effect === "darkness",
      isEffectTerrain: s.effect === "terrain",
      isEffectDamage: s.effect === "damage",
      isEffectSickness: s.effect === "sickness",
      isEffectFog: s.effect === "fog",
      isEffectLight: s.effect === "light",
      isEffectCustom: s.effect === "custom",
      isDarknessRank2: s.darknessTier === "rank2",
      isDarknessRank4: s.darknessTier === "rank4",
      needsGlobalLightFix,
      isTerrain2: Number(s.terrainMultiplier) === 2,
      isTerrain3: Number(s.terrainMultiplier) === 3,
      isSicknessPrompt: s.sicknessMode !== "auto",
      isSicknessAuto: s.sicknessMode === "auto",
      isFogConcealed: s.fogLevel === "concealed",
      isFogHidden: s.fogLevel === "hidden",
      damageTypes,
      saveTypes,
      customSaveTypes,
      customConditions,
      damageTriggers,
      sicknessConditions,
      hasScene: Boolean(canvas?.ready && canvas?.scene),
      hasSelectedToken: Boolean(selectedToken),
      selectedTokenName: selectedToken?.name || "",
      supportsTokenPlacement,
      supportsTokenAttach: Boolean(
        supportsTokenPlacement
        && s.effect !== "light"
        && getDocumentClass?.("Region")?.schema?.fields?.attachment?.fields?.token
      ),
      placedItems,
      placedCount: placedItems.length,
      hasPlacedItems: placedItems.length > 0
    };
  }

  _collectSceneQuickShapes() {
    const scene = canvas?.scene;
    if (!scene) return [];

    const byGroup = new Map();
    const gmVis = CONST?.REGION_VISIBILITY?.GAMEMASTER ?? 1;

    for (const region of scene.regions || []) {
      const qs = region.flags?.[MODULE_ID]?.quickShape;
      if (!qs) continue;
      const groupId = qs.groupId || region.id;
      const isGmOnly = region.visibility === gmVis || region.visibility === (CONST?.REGION_VISIBILITY?.LAYER ?? 0);
      byGroup.set(groupId, {
        groupId,
        regionId: region.id,
        lightId: qs.linkedLightId || null,
        name: region.name || qs.name || "Quick Shape",
        effect: qs.effect || "none",
        icon: getEffectIcon(qs.effect || "none"),
        color: region.color?.toString?.() || qs.color || "#c93b4b",
        badge: buildEffectBadge(qs),
        isGmOnly,
        hasChatCard: Boolean(qs.effect && qs.effect !== "none"),
        createdAt: Number(qs.createdAt) || 0,
        meta: qs
      });
    }

    for (const light of scene.lights || []) {
      const qs = light.flags?.[MODULE_ID]?.quickShape;
      if (!qs) continue;
      const groupId = qs.groupId || light.id;
      if (byGroup.has(groupId)) {
        if (!byGroup.get(groupId).lightId) byGroup.get(groupId).lightId = light.id;
        continue;
      }
      byGroup.set(groupId, {
        groupId,
        regionId: qs.linkedRegionId || null,
        lightId: light.id,
        name: qs.name || "Light Source",
        effect: qs.effect || "light",
        icon: getEffectIcon(qs.effect || "light"),
        color: qs.color || "#d8aa4b",
        badge: buildEffectBadge(qs),
        isGmOnly: false,
        hasChatCard: true,
        createdAt: Number(qs.createdAt) || 0,
        meta: qs
      });
    }

    return Array.from(byGroup.values()).sort((a, b) => b.createdAt - a.createdAt);
  }

  /* ----------------------------------------------------------------------- */
  /* DOM Input Listeners                                                     */
  /* ----------------------------------------------------------------------- */

  _onRender(context, options) {
    super._onRender?.(context, options);
    this._bindUiHooks();
    const root = this.element;
    if (!root) return;

    const scrollEl = root.querySelector(".qs-scroll-body");
    if (scrollEl && this._savedScrollTop > 0) scrollEl.scrollTop = this._savedScrollTop;

    const detailsEl = root.querySelector(".qs-advanced");
    if (detailsEl) {
      detailsEl.addEventListener("toggle", () => {
        this._state.advancedOpen = detailsEl.open;
      });
    }

    for (const el of root.querySelectorAll("[data-qs-field]")) {
      const field = el.dataset.qsField;
      if (!field) continue;
      const evType = (el.tagName === "SELECT" || el.type === "checkbox") ? "change" : "input";
      el.addEventListener(evType, () => {
        if (el.type === "checkbox") {
          this._state[field] = Boolean(el.checked);
        } else if (el.type === "number") {
          const parsed = Number(el.value);
          if (Number.isFinite(parsed) && parsed > 0) {
            this._state[field] = parsed;
            if (field === "size" && this._state.squareLinked) this._state.squareHeight = parsed;
          }
        } else {
          this._state[field] = el.value;
        }

        if (field === "damageType") {
          const dt = DAMAGE_TYPES.find(d => d.id === el.value);
          if (dt?.colorId) this._state.color = dt.colorId;
        }

        const previewEl = root.querySelector(".qs-preview-name");
        if (previewEl) previewEl.textContent = buildPlacementName(this._state);

        if (
          (el.type === "checkbox" && (field === "squareLinked" || field === "darknessHideOutline"))
          || field === "damageType"
          || field === "damageSave"
          || field === "customSave"
          || field === "customCondition"
          || field === "fogLevel"
        ) {
          this.render({ force: false });
        }
      });

      if (el.type === "number" && field === "size") {
        el.addEventListener("change", () => this.render({ force: false }));
      }
    }
  }

  /* ----------------------------------------------------------------------- */
  /* Action Handlers                                                         */
  /* ----------------------------------------------------------------------- */

  static _onSelectShape(_e, target) {
    const def = SHAPE_DEFS.find(d => d.id === target.dataset.shape);
    if (!def) return;
    this._state.shape = def.id;
    if (!def.presets.includes(Number(this._state.size))) {
      this._state.size = def.defaultSize;
      if (this._state.squareLinked) this._state.squareHeight = def.defaultSize;
    }
    this.render({ force: false });
  }

  static _onSelectPresetSize(_e, target) {
    const val = Number(target.dataset.size);
    if (!Number.isFinite(val) || val <= 0) return;
    this._state.size = val;
    if (this._state.squareLinked) this._state.squareHeight = val;
    this.render({ force: false });
  }

  static _onSelectColor(_e, target) {
    if (!target.dataset.color) return;
    this._state.color = target.dataset.color;
    this.render({ force: false });
  }

  static _onSelectVisibility(_e, target) {
    const vis = target.dataset.visibility;
    if (vis === "always" || vis === "gm") {
      this._state.visibility = vis;
      this.render({ force: false });
    }
  }

  static _onSelectConeAngle(_e, target) {
    const angle = Number(target.dataset.angle);
    if (angle === 60 || angle === 90) {
      this._state.coneAngle = angle;
      this.render({ force: false });
    }
  }

  static _onSelectLineWidth(_e, target) {
    const width = Number(target.dataset.width);
    if (width > 0) {
      this._state.lineWidth = width;
      this.render({ force: false });
    }
  }

  static _onSelectEffect(_e, target) {
    const effectId = target.dataset.effect;
    const preset = EFFECT_PRESETS.find(e => e.id === effectId);
    if (!preset) return;

    if (this._state.effect === effectId && effectId !== "none") {
      this._state.effect = "none";
      this.render({ force: false });
      return;
    }

    this._state.effect = effectId;
    if (preset.defaultColor) this._state.color = preset.defaultColor;
    if (preset.recommendedShape && !["burst", "emanation", "square"].includes(this._state.shape)) {
      this._state.shape = preset.recommendedShape;
    }
    if (preset.recommendedSize && effectId === "darkness") {
      this._state.size = preset.recommendedSize;
    }
    this.render({ force: false });
  }

  static _onResetEffect() {
    this._state.effect = "none";
    this.render({ force: false });
  }

  static _onSelectDarknessTier(_e, target) {
    const tier = target.dataset.tier;
    if (tier === "rank2" || tier === "rank4") {
      this._state.darknessTier = tier;
      this.render({ force: false });
    }
  }

  static async _onFixSceneGlobalLight() {
    const scene = canvas?.scene;
    if (!scene || !game.user?.isGM) return;
    try {
      if (scene.environment?.globalLight) {
        await scene.update({ "environment.globalLight.darkness.max": 0.75 });
      } else {
        await scene.update({ globalLightThreshold: 0.75 });
      }
      ui.notifications?.info(`Updated ${scene.name}: daytime areas stay lit while Darkness zones go dark for normal vision and remain visible to Darkvision.`);
      this.render({ force: false });
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed to update scene globalLight threshold:", err);
    }
  }

  static _onSelectTerrainMult(_e, target) {
    const mult = Number(target.dataset.mult);
    if (mult === 2 || mult === 3) {
      this._state.terrainMultiplier = mult;
      this.render({ force: false });
    }
  }

  static _onSelectSicknessMode(_e, target) {
    const mode = target.dataset.mode;
    if (mode === "prompt" || mode === "auto") {
      this._state.sicknessMode = mode;
      this.render({ force: false });
    }
  }

  static async _onPlaceCanvas() { await this.startCanvasPlacement(); }
  static async _onPlaceOnToken() { await this.placeOnSelectedToken(); }

  static async _onPanPlaced(_e, target) {
    const item = this._collectSceneQuickShapes().find(i => i.groupId === target.dataset.groupId);
    if (!item || !canvas?.scene) return;
    let pt = item.regionId ? getRegionCenter(canvas.scene.regions.get(item.regionId)) : null;
    if (!pt && item.lightId) {
      const light = canvas.scene.lights.get(item.lightId);
      if (light) pt = { x: light.x, y: light.y };
    }
    if (pt) {
      canvas.animatePan({ x: pt.x, y: pt.y, duration: 250 });
      canvas.ping?.(pt, { style: CONFIG?.Canvas?.pings?.types?.PULSE });
    }
  }

  static async _onTogglePlacedVis(_e, target) {
    const region = canvas?.scene?.regions?.get(target.dataset.regionId);
    if (!region) return;
    const alwaysVis = CONST?.REGION_VISIBILITY?.ALWAYS ?? 2;
    const gmVis = CONST?.REGION_VISIBILITY?.GAMEMASTER ?? 1;
    await region.update({ visibility: region.visibility === alwaysVis ? gmVis : alwaysVis });
    this.render({ force: false });
  }

  static async _onPostPlacedCard(_e, target) {
    const item = this._collectSceneQuickShapes().find(i => i.groupId === target.dataset.groupId);
    if (item?.meta) await postQuickShapeChatCard(item.meta);
  }

  static async _onDeletePlaced(_e, target) {
    if (target.dataset.groupId) await this.deleteQuickShapeGroup(target.dataset.groupId);
  }

  static async _onClearQuickShapes() { await this.clearSceneQuickShapes(); }

  /* ----------------------------------------------------------------------- */
  /* Placement & Scene Management                                            */
  /* ----------------------------------------------------------------------- */

  _buildMetaSnapshot(groupId, name) {
    const s = this._state;
    return {
      groupId,
      name,
      shape: s.shape,
      size: Number(s.size) || 15,
      coneAngle: Number(s.coneAngle) || 90,
      lineWidth: Number(s.lineWidth) || 5,
      squareHeight: s.squareLinked ? (Number(s.size) || 15) : (Number(s.squareHeight) || 15),
      shapeSummary: formatShapeSummary(s),
      color: getColorHex(s.color),
      effect: s.effect,
      darknessTier: s.darknessTier,
      darknessAutoConcealed: Boolean(s.darknessAutoConcealed),
      terrainMultiplier: Number(s.terrainMultiplier) || 2,
      damageFormula: (s.damageFormula || "2d6").trim(),
      damageType: s.damageType,
      damageSave: s.damageSave,
      damageDC: Number(s.damageDC) || 20,
      damageTrigger: s.damageTrigger,
      sicknessCondition: s.sicknessCondition,
      sicknessDC: Number(s.sicknessDC) || 20,
      sicknessConcealed: Boolean(s.sicknessConcealed),
      sicknessMode: s.sicknessMode,
      sicknessRemoveOnExit: Boolean(s.sicknessRemoveOnExit),
      fogLevel: s.fogLevel,
      fogAutoCondition: Boolean(s.fogAutoCondition),
      customLabel: (s.customLabel || "").trim(),
      customCondition: s.customCondition,
      customSave: s.customSave,
      customDC: Number(s.customDC) || 20,
      customNote: (s.customNote || "").trim(),
      linkedLightId: null,
      createdAt: Date.now()
    };
  }

  _buildRegionPayload(shapeData, meta, { token = null } = {}) {
    const s = this._state;
    const alwaysVis = CONST?.REGION_VISIBILITY?.ALWAYS ?? 2;
    const gmVis = CONST?.REGION_VISIBILITY?.GAMEMASTER ?? 1;
    let visibility = s.visibility === "gm" ? gmVis : alwaysVis;
    if ((s.effect === "darkness" || s.effect === "light") && s.darknessHideOutline) visibility = gmVis;

    const behaviors = [];
    if (s.effect === "terrain") {
      const b = buildDifficultTerrainBehavior(s.terrainMultiplier);
      if (b) behaviors.push(b);
    } else if (s.effect === "darkness") {
      const b = buildAdjustDarknessBehavior();
      if (b) behaviors.push(b);
    }

    const eventsNeeded = getRequiredRegionEvents(meta);
    if (eventsNeeded.length > 0) {
      behaviors.push(buildAreaEffectScriptBehavior(eventsNeeded));
    }

    const docCls = typeof getDocumentClass === "function" ? getDocumentClass("Region") : null;
    const tmplCfg = CONFIG?.Region?.templateModeConfig || {};
    const highlightPatch = docCls?.schema?.fields?.highlightMode
      ? { highlightMode: tmplCfg.highlightMode || "coverage" }
      : {};

    return {
      name: meta.name,
      color: meta.color,
      visibility,
      displayMeasurements: true,
      ...highlightPatch,
      shapes: [shapeData],
      behaviors,
      ...getActiveLevelPatch("Region"),
      ...(token && s.attachToToken && s.effect !== "light" ? getTokenAttachmentPatch(token) : {}),
      flags: { [MODULE_ID]: { quickShape: meta } }
    };
  }

  async _createPairedLightIfNeeded(regionDoc, meta, { token = null } = {}) {
    if (meta.effect !== "light" || !canvas?.scene) return null;
    const center = getRegionCenter(regionDoc);
    if (!center) return null;

    const { pxPerUnit, gridDist } = getGridMetrics();
    let radiusUnits = Math.max(1, Number(meta.size) || 20);
    if (meta.shape === "emanation") {
      radiusUnits = token
        ? Number((radiusUnits + Math.max(Number(token.w || 0), Number(token.h || 0)) / (2 * pxPerUnit)).toFixed(2))
        : Number((radiusUnits + gridDist / 2).toFixed(2));
    }

    try {
      const created = await canvas.scene.createEmbeddedDocuments("AmbientLight", [{
        x: Math.round(center.x),
        y: Math.round(center.y),
        walls: true,
        vision: false,
        config: {
          negative: false,
          bright: radiusUnits,
          dim: radiusUnits * 2,
          angle: 360,
          luminosity: 0.5,
          attenuation: 0.5,
          priority: 0,
          alpha: 0.45,
          color: "#ffe2a8",
          coloration: 1,
          animation: { type: "torch", speed: 2, intensity: 2 }
        },
        ...getActiveLevelPatch("AmbientLight"),
        flags: { [MODULE_ID]: { quickShape: { ...meta, linkedRegionId: regionDoc.id } } }
      }]);
      const lightDoc = created?.[0] || null;
      if (lightDoc) await regionDoc.setFlag(MODULE_ID, "quickShape.linkedLightId", lightDoc.id);
      return lightDoc;
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed to create paired light:", err);
      return null;
    }
  }

  async _syncTokensInsideRegion(regionDoc, meta) {
    if (!regionDoc || !meta || !game.user?.isActiveGM) return;
    await new Promise(resolve => setTimeout(resolve, 120));
    const liveRegion = canvas?.scene?.regions?.get(regionDoc.id) || regionDoc;
    if (!liveRegion) return;

    const insideTokens = new Set();
    if (liveRegion.tokens && typeof liveRegion.tokens[Symbol.iterator] === "function") {
      for (const td of liveRegion.tokens) if (td) insideTokens.add(td);
    }
    if (insideTokens.size === 0 && typeof liveRegion.testPoint === "function") {
      for (const t of canvas?.tokens?.placeables || []) {
        const pt = t.center;
        const elev = Number(t.document?.elevation || 0);
        try {
          if (pt && liveRegion.testPoint({ x: pt.x, y: pt.y, elevation: elev })) insideTokens.add(t.document);
        } catch {
          try { if (pt && liveRegion.testPoint(pt, elev)) insideTokens.add(t.document); } catch { /* ignore */ }
        }
      }
    }

    let applied = 0;
    for (const td of insideTokens) {
      const actor = td?.actor;
      if (!actor) continue;
      for (const c of getOngoingConditionsForMeta(meta)) {
        if (await applyTrackedCondition(actor, c.slug, c.value, liveRegion.id)) applied++;
      }
      if (meta.effect === "sickness" && meta.sicknessMode === "auto" && !meta.sicknessRemoveOnExit) {
        const c = SICKNESS_CONDITIONS.find(x => x.id === meta.sicknessCondition) || SICKNESS_CONDITIONS[0];
        if (c?.slug && await applyTrackedCondition(actor, c.slug, c.value, liveRegion.id, { persistent: true })) applied++;
      }
    }

    if (meta.effect === "darkness" && sceneBlocksRegionDarkness()) {
      ui.notifications?.warn("This scene's Global Illumination ignores Darkness (max 1.0). Click 'Fix Scene Global Light Threshold' in Quick Shapes.");
    } else if (meta.effect === "darkness" && insideTokens.size > 0) {
      let normal = 0; let dark = 0; let greater = 0;
      for (const td of insideTokens) {
        const tier = getActorVisionTier(td?.actor);
        if (tier === "greater-darkvision") greater++;
        else if (tier === "darkvision") dark++;
        else normal++;
      }
      const parts = [];
      if (normal) parts.push(`${normal} normal/low-light (cannot see)`);
      if (dark) parts.push(meta.darknessTier === "rank4" ? `${dark} darkvision (targets Concealed)` : `${dark} darkvision (sees normally)`);
      if (greater) parts.push(`${greater} greater darkvision (sees clearly)`);
      if (parts.length) ui.notifications?.info(`Darkness placed — inside: ${parts.join(", ")}.`);
    } else if (applied > 0) {
      ui.notifications?.info(`Applied area effect to ${insideTokens.size} token${insideTokens.size === 1 ? "" : "s"} inside ${meta.name}.`);
    }
  }

  _showPlacementBanner(label) {
    this._removePlacementBanner();
    const banner = document.createElement("div");
    banner.className = "pf2e-placement-banner pf2e-qs-banner";
    const rotateTip = (this._state.shape === "cone" || this._state.shape === "line") ? " · Scroll wheel to rotate" : "";
    banner.innerHTML = `<i class="${getEffectIcon(this._state.effect)}"></i><span>Placing <strong>${escapeHtml(label)}</strong> — Click map to place${rotateTip}</span><span class="cancel-hint">(Right-click or ESC to cancel)</span>`;
    document.body.appendChild(banner);
    this._bannerEl = banner;
    this.element?.classList?.add("is-placing");
  }

  _removePlacementBanner() {
    if (this._bannerEl) { this._bannerEl.remove(); this._bannerEl = null; }
    this.element?.classList?.remove("is-placing");
  }

  async startCanvasPlacement() {
    if (!game.user?.isGM || !isQuickShapesEnabled()) return;
    if (!canvas?.ready || !canvas?.scene) {
      ui.notifications?.warn("No active scene canvas to place shapes on.");
      return;
    }
    if (this._isPlacing) return;

    this._isPlacing = true;
    try {
      let keepGoing = true;
      while (keepGoing && canvas?.ready && canvas?.scene) {
        const groupId = foundry.utils.randomID();
        const name = buildPlacementName(this._state);
        const meta = this._buildMetaSnapshot(groupId, name);
        const shapeData = buildV14Shape(this._state, { origin: { x: 0, y: 0 }, forInteractivePlace: true });
        const regionData = this._buildRegionPayload(shapeData, meta);

        this._showPlacementBanner(name);
        let placedDoc = null;
        try {
          placedDoc = await canvas.regions.placeRegion(regionData, { create: true });
        } catch (err) {
          console.error("PF2e Awesome GM Utilities | canvas.regions.placeRegion failed:", err);
          ui.notifications?.error("Could not start Foundry region placement. Check console for details.");
        }
        this._removePlacementBanner();

        if (!placedDoc) break;
        const rawDoc = Array.isArray(placedDoc) ? placedDoc[0] : placedDoc;
        const regionDoc = rawDoc?.document || rawDoc;
        if (regionDoc) {
          await this._createPairedLightIfNeeded(regionDoc, meta);
          await this._syncTokensInsideRegion(regionDoc, meta);
          if (this._state.postToChat) await postQuickShapeChatCard(meta);
        }
        this.render({ force: false });
        keepGoing = Boolean(this._state.keepPlacing);
      }
    } finally {
      this._removePlacementBanner();
      this._isPlacing = false;
    }
  }

  async placeOnSelectedToken() {
    if (!game.user?.isGM || !isQuickShapesEnabled() || !canvas?.ready || !canvas?.scene) return;
    const token = canvas.tokens?.controlled?.[0];
    if (!token) {
      ui.notifications?.warn("Select a token on the canvas first.");
      return;
    }

    const groupId = foundry.utils.randomID();
    const baseName = buildPlacementName(this._state);
    const name = this._state.shape === "emanation" ? `${baseName} (${token.name})` : baseName;
    const meta = this._buildMetaSnapshot(groupId, name);

    const { gridSize } = getGridMetrics();
    let origin = token.center || { x: Number(token.x || 0) + Number(token.w || gridSize) / 2, y: Number(token.y || 0) + Number(token.h || gridSize) / 2 };
    if (this._state.shape === "burst") {
      origin = { x: Math.round(origin.x / gridSize) * gridSize, y: Math.round(origin.y / gridSize) * gridSize };
    }

    const shapeData = buildV14Shape(this._state, { origin, token, forInteractivePlace: false });
    const regionData = this._buildRegionPayload(shapeData, meta, { token });

    try {
      const created = await canvas.scene.createEmbeddedDocuments("Region", [regionData]);
      const regionDoc = created?.[0] || null;
      if (regionDoc) {
        await this._createPairedLightIfNeeded(regionDoc, meta, { token });
        await this._syncTokensInsideRegion(regionDoc, meta);
        if (this._state.postToChat) await postQuickShapeChatCard(meta);
      }
      this.render({ force: false });
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed to place Quick Shape on token:", err);
      ui.notifications?.error("Failed to place shape on selected token.");
    }
  }

  async deleteQuickShapeGroup(groupId) {
    const scene = canvas?.scene;
    const item = scene && groupId ? this._collectSceneQuickShapes().find(i => i.groupId === groupId) : null;
    if (!item) return;

    _deletingGroupIds.add(groupId);
    try {
      if (item.regionId) {
        await cleanupAllConditionsForRegion(scene, item.regionId);
        if (scene.regions?.has(item.regionId)) await scene.deleteEmbeddedDocuments("Region", [item.regionId]);
      }
      if (item.lightId && scene.lights?.has(item.lightId)) {
        await scene.deleteEmbeddedDocuments("AmbientLight", [item.lightId]);
      }
    } finally {
      _deletingGroupIds.delete(groupId);
      this.render({ force: false });
    }
  }

  async clearSceneQuickShapes() {
    const scene = canvas?.scene;
    const items = scene ? this._collectSceneQuickShapes() : [];
    if (!items.length) return;

    const regionIds = [];
    const lightIds = [];
    for (const item of items) {
      _deletingGroupIds.add(item.groupId);
      if (item.regionId) {
        await cleanupAllConditionsForRegion(scene, item.regionId);
        if (scene.regions?.has(item.regionId)) regionIds.push(item.regionId);
      }
      if (item.lightId && scene.lights?.has(item.lightId)) lightIds.push(item.lightId);
    }

    try {
      if (regionIds.length) await scene.deleteEmbeddedDocuments("Region", regionIds);
      if (lightIds.length) await scene.deleteEmbeddedDocuments("AmbientLight", lightIds);
      ui.notifications?.info(`Cleared ${items.length} Quick Shape${items.length === 1 ? "" : "s"} from ${scene.name}.`);
    } finally {
      for (const item of items) _deletingGroupIds.delete(item.groupId);
      this.render({ force: false });
    }
  }
}
