/**
 * PF2e Awesome GM Utilities - Quick Shapes & Tactical Area Effects Tool
 *
 * Foundry VTT v14 native PF2e area-placement utility built on Scene Regions (`RegionDocument`),
 * native Region Behaviors (`adjustDarknessLevel`, `modifyMovementCost`, `executeScript`),
 * and PF2e native conditions & lighting:
 *  - Exact PF2e grid-based shapes (`gridBased: true` + `highlightMode: "coverage"` + live
 *    `RegionDocument.schema.fields.shapes.element.types` schema introspection) for Burst,
 *    Emanation, 90° Cone, Line, and Square/Box
 *  - Darkvision-aware Area of Darkness:
 *      * Rank 2 Darkness: native `adjustDarknessLevel` (1.0) so Darkvision & Greater Darkvision
 *        see through normally while Normal/Low-Light Vision sees pitch black (+ 1-click scene
 *        Global Light threshold fix when needed)
 *      * Rank 4 Magical Darkness (PF2e RAW): `adjustDarknessLevel` (1.0) + automatic PF2e
 *        `Concealed` condition on targets inside (for standard Darkvision; Greater Darkvision ignores)
 *      * Rank 4 Total Sight Blocker: true Foundry `PointDarknessSource` (`negative: true`)
 *        that extinguishes lights and physically blocks normal darkvision
 *  - Real automated PF2e Tactical Area Effects on placement, token entry, combat turns, exit & deletion:
 *      * Fog / Obscuring Mist: auto-applies & removes PF2e `Concealed` (DC 5) or `Hidden` (DC 11)
 *      * Difficult Terrain / Greater Difficult Terrain: native v14 `modifyMovementCost` (×2 / ×3 ground)
 *      * Area of Damage: triggers targeted PF2e `@Check` + `@Damage` cards on token turn/entry
 *      * Sickness / Poison Cloud: auto-applies `Concealed` (if cloud) + triggers Fortitude save
 *        prompt with 1-click Apply Condition button (or auto-applies Sickened/Dazzled/etc. on entry)
 *      * Bright Light / Torch: real paired `AmbientLightDocument`
 *      * Custom Zone: optional auto-applied PF2e condition while inside + optional save prompt
 */

import { MODULE_ID } from "../constants.js";
import { escapeHtml } from "../utils.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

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
  {
    id: "burst",
    label: "Burst",
    icon: "fa-regular fa-circle",
    defaultSize: 20,
    presets: [5, 10, 15, 20, 30, 40, 60],
    hint: "PF2e burst from a grid corner (e.g. 5 ft = 2×2, 10 ft = 4×4, 20 ft = 8×8)."
  },
  {
    id: "emanation",
    label: "Emanation",
    icon: "fa-solid fa-bullseye",
    defaultSize: 10,
    presets: [5, 10, 15, 20, 30, 60],
    hint: "Radiates outward from a creature's space (5 ft around Medium = 3×3)."
  },
  {
    id: "cone",
    label: "Cone",
    icon: "fa-solid fa-location-arrow",
    defaultSize: 15,
    presets: [15, 30, 60],
    hint: "PF2e 90° grid cone. Scroll wheel rotates during placement."
  },
  {
    id: "line",
    label: "Line",
    icon: "fa-solid fa-arrows-left-right",
    defaultSize: 30,
    presets: [30, 60, 100, 120],
    hint: "PF2e straight grid line. Scroll wheel rotates during placement."
  },
  {
    id: "square",
    label: "Square",
    icon: "fa-regular fa-square",
    defaultSize: 15,
    presets: [5, 10, 15, 20, 30],
    hint: "Exact grid-aligned square or rectangle (15 ft = 3×3 squares)."
  }
];

/**
 * Canvas hex presets used strictly for Foundry RegionDocument.color / AmbientLight config.
 */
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
  {
    id: "none",
    label: "Plain Shape",
    shortLabel: "Plain",
    iconClass: "fa-solid fa-draw-polygon",
    defaultColor: null,
    summary: "Standard PF2e measured shape with no extra lighting or status automation."
  },
  {
    id: "darkness",
    label: "Area of Darkness",
    shortLabel: "Darkness",
    iconClass: "fa-solid fa-moon",
    defaultColor: "obsidian",
    recommendedShape: "burst",
    recommendedSize: 20,
    summary: "Darkvision-aware PF2e Darkness: Rank 2 respects Darkvision; Rank 4 conceals or blocks Darkvision."
  },
  {
    id: "terrain",
    label: "Difficult Terrain",
    shortLabel: "Terrain",
    iconClass: "fa-solid fa-mountain",
    defaultColor: "gold",
    summary: "Adds Foundry v14's Modify Movement Cost behavior (×2 or ×3 ground movement cost)."
  },
  {
    id: "damage",
    label: "Area of Damage",
    shortLabel: "Damage",
    iconClass: "fa-solid fa-fire",
    defaultColor: "ember",
    summary: "Automatically prompts PF2e saves & damage rolls in chat when tokens trigger the hazard."
  },
  {
    id: "sickness",
    label: "Sickness / Poison Cloud",
    shortLabel: "Sickness",
    iconClass: "fa-solid fa-skull-crossbones",
    defaultColor: "rose",
    recommendedShape: "burst",
    recommendedSize: 20,
    summary: "Applies Concealed inside cloud + triggers Fortitude save with 1-click Apply Condition (or auto-applies)."
  },
  {
    id: "fog",
    label: "Fog / Obscuring Mist",
    shortLabel: "Fog",
    iconClass: "fa-solid fa-smog",
    defaultColor: "slate",
    recommendedShape: "burst",
    recommendedSize: 20,
    summary: "Automatically applies PF2e Concealed (DC 5) or Hidden (DC 11) to tokens inside and removes it on exit."
  },
  {
    id: "light",
    label: "Bright Light / Torch",
    shortLabel: "Light",
    iconClass: "fa-solid fa-sun",
    defaultColor: "gold",
    recommendedShape: "burst",
    recommendedSize: 20,
    summary: "Drops a real Foundry Ambient Light (bright + 2× dim radius) paired for 1-click cleanup."
  },
  {
    id: "custom",
    label: "Custom Zone",
    shortLabel: "Custom",
    iconClass: "fa-solid fa-wand-magic-sparkles",
    defaultColor: "purple",
    summary: "Named zone with optional auto-applied PF2e condition while inside and/or save trigger."
  }
];

const DAMAGE_TYPES = [
  { id: "fire",        label: "Fire",        colorId: "ember" },
  { id: "acid",        label: "Acid",        colorId: "gold" },
  { id: "cold",        label: "Cold",        colorId: "royal" },
  { id: "electricity", label: "Electricity", colorId: "royal" },
  { id: "poison",      label: "Poison",      colorId: "rose" },
  { id: "void",        label: "Void",        colorId: "obsidian" },
  { id: "vitality",    label: "Vitality",    colorId: "gold" },
  { id: "spirit",      label: "Spirit",      colorId: "purple" },
  { id: "force",       label: "Force",       colorId: "purple" },
  { id: "mental",      label: "Mental",      colorId: "purple" },
  { id: "sonic",       label: "Sonic",       colorId: "slate" },
  { id: "bludgeoning", label: "Bludgeoning", colorId: "crimson" },
  { id: "piercing",    label: "Piercing",    colorId: "crimson" },
  { id: "slashing",    label: "Slashing",    colorId: "crimson" }
];

const SAVE_TYPES = [
  { id: "reflex",    label: "Reflex" },
  { id: "fortitude", label: "Fortitude" },
  { id: "will",      label: "Will" },
  { id: "none",      label: "No Save" }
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
  { id: "none",        label: "None (No Auto Condition)", slug: null,        value: null },
  { id: "concealed",   label: "Concealed (DC 5)",         slug: "concealed", value: null },
  { id: "hidden",      label: "Hidden (DC 11)",           slug: "hidden",    value: null },
  { id: "dazzled",     label: "Dazzled",                  slug: "dazzled",   value: null },
  { id: "off-guard",   label: "Off-Guard (-2 AC)",        slug: "off-guard", value: null },
  { id: "deafened",    label: "Deafened",                 slug: "deafened",  value: null },
  { id: "clumsy-1",    label: "Clumsy 1",                 slug: "clumsy",    value: 1 },
  { id: "enfeebled-1", label: "Enfeebled 1",              slug: "enfeebled", value: 1 },
  { id: "frightened-1",label: "Frightened 1",             slug: "frightened",value: 1 },
  { id: "sickened-1",  label: "Sickened 1",               slug: "sickened",  value: 1 },
  { id: "slowed-1",    label: "Slowed 1",                 slug: "slowed",    value: 1 }
];

/* ------------------------------------------------------------------------- */
/* Foundry v14 Geometry & Live Schema Introspection                          */
/* ------------------------------------------------------------------------- */

function getGridMetrics() {
  const gridDist = Number(canvas?.grid?.distance) || 5;
  const gridSize = Number(canvas?.grid?.size) || 100;
  const pxPerUnit = Number(canvas?.dimensions?.distancePixels) || (gridSize / gridDist);
  const units = canvas?.grid?.units || "ft";
  return { gridDist, gridSize, pxPerUnit, units };
}

function getColorHex(colorId) {
  return COLOR_PRESETS.find(c => c.id === colorId)?.hex || COLOR_PRESETS[0].hex;
}

/**
 * Resolves the authoritative Foundry v14 shape DataModel map directly from
 * `RegionDocument.schema.fields.shapes` (so `circle`, `cone`, `line`, `emanation`,
 * `rectangle`, `grid`, etc. are always discovered accurately regardless of namespace).
 */
function getShapeTypesMap() {
  const docCls = typeof getDocumentClass === "function" ? getDocumentClass("Region") : null;
  const shapesField = docCls?.schema?.fields?.shapes;
  const elementField = shapesField?.element;
  if (elementField?.types && typeof elementField.types === "object") {
    return elementField.types;
  }
  if (foundry?.data?.BaseShapeData?.TYPES) return foundry.data.BaseShapeData.TYPES;
  if (foundry?.data?.ShapeData?.TYPES) return foundry.data.ShapeData.TYPES;
  if (CONFIG?.Region?.shapeTypes && typeof CONFIG.Region.shapeTypes === "object") {
    return CONFIG.Region.shapeTypes;
  }
  return {};
}

function getShapeDataClass(shapeType) {
  const map = getShapeTypesMap();
  if (map?.[shapeType]) return map[shapeType];
  const classNames = {
    circle: "CircleShapeData",
    cone: "ConeShapeData",
    line: "LineShapeData",
    rectangle: "RectangleShapeData",
    emanation: "EmanationShapeData",
    polygon: "PolygonShapeData",
    grid: "GridShapeData"
  };
  const clsName = classNames[shapeType];
  return clsName ? (foundry?.data?.[clsName] || null) : null;
}

function getShapeSchemaFields(shapeType) {
  const cls = getShapeDataClass(shapeType);
  return cls?.schema?.fields || null;
}

function tryValidateShape(shapeData) {
  const cls = getShapeDataClass(shapeData?.type);
  if (!cls) return { ok: false, cls: null };
  try {
    new cls(shapeData);
    return { ok: true, cls };
  } catch (err) {
    console.warn(`PF2e Awesome GM Utilities | Shape validation failed for ${shapeData?.type}:`, err, shapeData);
    return { ok: false, cls };
  }
}

/**
 * Computes the exact pixel length corresponding to `distanceUnits` (feet) on the current grid.
 * Note: Foundry v14 shape data models (`CircleShapeData`, `ConeShapeData`, `LineShapeData`,
 * `EmanationShapeData`, `RectangleShapeData`) store coordinates and dimensions in canvas pixels
 * (`(distanceUnits / grid.distance) * grid.size`).
 */
function distanceToPixels(distanceUnits) {
  const { gridDist, gridSize } = getGridMetrics();
  return Math.max(1, Math.round((Number(distanceUnits) / gridDist) * gridSize));
}

/**
 * Builds an exact Foundry v14 + PF2e `ShapeData` object using live schema inspection
 * and `CONFIG.Region.templateModeConfig`, ensuring PF2e grid sizes match 1:1.
 */
function buildV14Shape(state, { origin = { x: 0, y: 0 }, token = null, rotation = 0, forInteractivePlace = false } = {}) {
  const { gridSize, gridDist } = getGridMetrics();
  const tmplCfg = CONFIG?.Region?.templateModeConfig || {};
  const size = Math.max(1, Number(state.size) || 15);
  const sizePx = distanceToPixels(size);
  const preferGridBased = tmplCfg.gridBased !== undefined ? Boolean(tmplCfg.gridBased) : true;

  // 1. BURST (PF2e circle radiating `size` ft from a grid intersection)
  if (state.shape === "burst") {
    const fields = getShapeSchemaFields("circle");
    const circle = {
      type: "circle",
      x: Math.round(origin.x),
      y: Math.round(origin.y),
      radius: sizePx
    };
    if (fields?.gridBased) circle.gridBased = preferGridBased;
    return circle;
  }

  // 2. EMANATION (PF2e emanation radiating `size` ft outward from a creature's space)
  if (state.shape === "emanation") {
    const fields = getShapeSchemaFields("emanation");
    const baseW = token
      ? Math.round(Number(token.w ?? ((token.document?.width || 1) * gridSize)))
      : gridSize;
    const baseH = token
      ? Math.round(Number(token.h ?? ((token.document?.height || 1) * gridSize)))
      : gridSize;
    const baseX = token
      ? Math.round(Number(token.x ?? token.document?.x ?? origin.x))
      : (forInteractivePlace ? 0 : Math.round(origin.x - baseW / 2));
    const baseY = token
      ? Math.round(Number(token.y ?? token.document?.y ?? origin.y))
      : (forInteractivePlace ? 0 : Math.round(origin.y - baseH / 2));

    if (fields) {
      const candidate = { type: "emanation" };
      if (fields.radius) candidate.radius = sizePx;
      else if (fields.distance) candidate.distance = sizePx;
      else candidate.radius = sizePx;

      if (fields.base) {
        candidate.base = {
          type: "rectangle",
          x: baseX,
          y: baseY,
          width: baseW,
          height: baseH,
          rotation: 0
        };
      } else {
        if (fields.x) candidate.x = baseX;
        if (fields.y) candidate.y = baseY;
        if (fields.width) candidate.width = baseW;
        if (fields.height) candidate.height = baseH;
        if (fields.rotation) candidate.rotation = 0;
      }

      if (fields.gridBased) candidate.gridBased = preferGridBased;
      if (tryValidateShape(candidate).ok) {
        return candidate;
      }
    }

    // Fallback: grid-based circle centered on creature space expanding `size + halfSpace`
    const centerX = token ? Math.round(baseX + baseW / 2) : Math.round(origin.x);
    const centerY = token ? Math.round(baseY + baseH / 2) : Math.round(origin.y);
    const circleFields = getShapeSchemaFields("circle");
    const fallback = {
      type: "circle",
      x: centerX,
      y: centerY,
      radius: Math.round(sizePx + Math.max(baseW, baseH) / 2)
    };
    if (circleFields?.gridBased) fallback.gridBased = preferGridBased;
    return fallback;
  }

  // 3. CONE (PF2e 90° grid cone)
  if (state.shape === "cone") {
    const fields = getShapeSchemaFields("cone");
    const angle = Number(state.coneAngle) || Number(tmplCfg.coneAngle) || 90;
    if (fields) {
      const candidate = {
        type: "cone",
        x: Math.round(origin.x),
        y: Math.round(origin.y)
      };
      if (fields.radius) candidate.radius = sizePx;
      else if (fields.distance) candidate.distance = sizePx;
      else if (fields.length) candidate.length = sizePx;
      else candidate.radius = sizePx;

      if (fields.angle) candidate.angle = angle;
      if (fields.rotation) candidate.rotation = rotation;
      else if (fields.direction) candidate.direction = rotation;

      if (fields.curvature) {
        const desiredCurv = tmplCfg.coneCurvature || "flat";
        const choices = fields.curvature.choices;
        const validChoice = !choices
          || (Array.isArray(choices) ? choices.includes(desiredCurv) : Object.prototype.hasOwnProperty.call(choices, desiredCurv));
        if (validChoice) candidate.curvature = desiredCurv;
      }

      if (fields.gridBased) candidate.gridBased = preferGridBased;
      if (tryValidateShape(candidate).ok) {
        return candidate;
      }
    }

    // Geometric polygon fallback only if ConeShapeData is unavailable
    const halfRad = ((angle / 2) * Math.PI) / 180;
    const baseRad = (rotation * Math.PI) / 180;
    const steps = 12;
    const pts = [Math.round(origin.x), Math.round(origin.y)];
    for (let i = 0; i <= steps; i++) {
      const a = baseRad - halfRad + (i / steps) * (halfRad * 2);
      pts.push(
        Math.round(origin.x + Math.cos(a) * sizePx),
        Math.round(origin.y + Math.sin(a) * sizePx)
      );
    }
    return { type: "polygon", points: pts };
  }

  // 4. LINE (PF2e grid line with configurable width: 5 / 10 / 15 ft)
  if (state.shape === "line") {
    const fields = getShapeSchemaFields("line");
    const widthUnits = Math.max(gridDist, Number(state.lineWidth) || gridDist);
    const widthPx = distanceToPixels(widthUnits);
    if (fields) {
      const candidate = {
        type: "line",
        x: Math.round(origin.x),
        y: Math.round(origin.y)
      };
      if (fields.length) candidate.length = sizePx;
      else if (fields.distance) candidate.distance = sizePx;
      else if (fields.radius) candidate.radius = sizePx;
      else candidate.length = sizePx;

      if (fields.width) candidate.width = widthPx;
      if (fields.rotation) candidate.rotation = rotation;
      else if (fields.direction) candidate.direction = rotation;
      if (fields.gridBased) candidate.gridBased = preferGridBased;

      if (tryValidateShape(candidate).ok) {
        return candidate;
      }
    }

    return {
      type: "rectangle",
      x: Math.round(origin.x),
      y: Math.round(origin.y - widthPx / 2),
      width: sizePx,
      height: widthPx,
      rotation
    };
  }

  // 5. SQUARE / RECTANGLE (exact grid-aligned N×M squares — no half-square offset!)
  const wUnits = Math.max(gridDist, Number(state.size) || 15);
  const hUnits = state.squareLinked ? wUnits : Math.max(gridDist, Number(state.squareHeight) || wUnits);
  const wPx = distanceToPixels(wUnits);
  const hPx = distanceToPixels(hUnits);

  if (forInteractivePlace) {
    // Align top-left at (0, 0) so `placeRegion` snaps directly onto grid lines
    return {
      type: "rectangle",
      x: 0,
      y: 0,
      width: wPx,
      height: hPx,
      rotation: 0
    };
  }

  // Snap top-left to nearest grid intersection so odd sizes (5 ft, 15 ft) never straddle half-squares
  const rawX = origin.x - wPx / 2;
  const rawY = origin.y - hPx / 2;
  const snappedX = Math.round(rawX / gridSize) * gridSize;
  const snappedY = Math.round(rawY / gridSize) * gridSize;
  return {
    type: "rectangle",
    x: snappedX,
    y: snappedY,
    width: wPx,
    height: hPx,
    rotation: 0
  };
}

/* ------------------------------------------------------------------------- */
/* Foundry v14 Region Behaviors Builders (Live Schema Inspected)             */
/* ------------------------------------------------------------------------- */

/**
 * Dynamically inspects Foundry v14's `modifyMovementCost` RegionBehavior schema
 * (supporting both `difficulties` map and `cost`/`movementTypes` structures).
 */
function buildDifficultTerrainBehavior(multiplier) {
  const mult = Number(multiplier) === 3 ? 3 : 2;
  const label = mult >= 3 ? "Greater Difficult Terrain (×3)" : "Difficult Terrain (×2)";

  const dataModel = CONFIG?.RegionBehavior?.dataModels?.modifyMovementCost
    || foundry?.data?.regionBehaviors?.ModifyMovementCostRegionBehaviorType
    || null;
  const schemaFields = dataModel?.schema?.fields || null;
  if (!schemaFields) {
    console.warn("PF2e Awesome GM Utilities | modifyMovementCost RegionBehavior data model not found.");
    return null;
  }

  const system = {};
  const groundIgnore = new Set(["fly", "blink", "teleport", "displace"]);

  if (schemaFields.difficulties) {
    const difficulties = {};
    const actionKeys = schemaFields.difficulties.fields
      ? Object.keys(schemaFields.difficulties.fields)
      : Object.keys(CONFIG?.Token?.movement?.actions || { walk: {}, climb: {}, crawl: {}, swim: {}, burrow: {} });
    for (const key of actionKeys) {
      if (groundIgnore.has(key)) continue;
      difficulties[key] = mult;
    }
    if (Object.keys(difficulties).length === 0) {
      difficulties.walk = mult;
    }
    system.difficulties = difficulties;
  } else if (schemaFields.cost || schemaFields.multiplier) {
    if (schemaFields.cost) system.cost = mult;
    if (schemaFields.multiplier) system.multiplier = mult;
    if (schemaFields.movementTypes) {
      const actionKeys = Object.keys(CONFIG?.Token?.movement?.actions || { walk: {}, climb: {}, crawl: {}, swim: {}, burrow: {} });
      system.movementTypes = actionKeys.filter(k => !groundIgnore.has(k));
    }
  }

  try {
    if (typeof dataModel === "function") {
      new dataModel(system);
    }
  } catch (err) {
    console.warn("PF2e Awesome GM Utilities | modifyMovementCost behavior schema validation failed:", err, system);
    return null;
  }

  return {
    name: label,
    type: "modifyMovementCost",
    disabled: false,
    system
  };
}

/**
 * Dynamically inspects Foundry v14's `adjustDarknessLevel` RegionBehavior schema
 * so Rank 2 Darkness respects Darkvision natively!
 */
function buildAdjustDarknessBehavior() {
  const dataModel = CONFIG?.RegionBehavior?.dataModels?.adjustDarknessLevel
    || foundry?.data?.regionBehaviors?.AdjustDarknessLevelRegionBehaviorType
    || null;
  if (!dataModel?.schema?.fields) {
    console.warn("PF2e Awesome GM Utilities | adjustDarknessLevel RegionBehavior data model not found.");
    return null;
  }

  const modes = dataModel.MODES || CONST?.REGION_DARKNESS_MODES || {};
  const overrideMode = typeof modes.OVERRIDE === "number" ? modes.OVERRIDE : 0;
  const system = {
    mode: overrideMode,
    modifier: 1
  };

  try {
    if (typeof dataModel === "function") {
      new dataModel(system);
    }
  } catch (err) {
    console.warn("PF2e Awesome GM Utilities | adjustDarknessLevel behavior schema validation failed:", err, system);
    return null;
  }

  return {
    name: "Area of Darkness",
    type: "adjustDarknessLevel",
    disabled: false,
    system
  };
}

/**
 * Builds a lightweight 1-line Foundry v14 `executeScript` RegionBehavior that delegates
 * `tokenEnter`, `tokenExit`, `tokenTurnStart`, and `tokenTurnEnd` events back to our
 * GM-side Quick Shapes automation handler.
 */
function buildAreaEffectScriptBehavior(eventsList) {
  const behaviorDocCls = typeof getDocumentClass === "function" ? getDocumentClass("RegionBehavior") : null;
  const dataModel = CONFIG?.RegionBehavior?.dataModels?.executeScript
    || foundry?.data?.regionBehaviors?.ExecuteScriptRegionBehaviorType
    || null;
  const sysFields = dataModel?.schema?.fields || null;
  const rootFields = behaviorDocCls?.schema?.fields || null;

  const validEvents = Array.isArray(eventsList) && eventsList.length
    ? eventsList
    : [
        CONST?.REGION_EVENTS?.TOKEN_ENTER || "tokenEnter",
        CONST?.REGION_EVENTS?.TOKEN_EXIT || "tokenExit",
        CONST?.REGION_EVENTS?.TOKEN_TURN_START || "tokenTurnStart",
        CONST?.REGION_EVENTS?.TOKEN_TURN_END || "tokenTurnEnd"
      ];

  const sourceCode = `if (game.user.isActiveGM) { await game.pf2eAwesomeGmUtilities?.quickShapes?.handleRegionEvent?.(event, region, behavior); }`;

  const behavior = {
    name: "Quick Shapes Area Automation",
    type: "executeScript",
    disabled: false,
    system: {
      source: sourceCode
    }
  };

  // Place `events` in whichever location the active v14 schema expects (root vs system)
  if (sysFields?.events) {
    behavior.system.events = validEvents;
  }
  if (rootFields?.events) {
    behavior.events = validEvents;
  }
  if (!sysFields?.events && !rootFields?.events) {
    behavior.system.events = validEvents;
  }

  return behavior;
}

/**
 * Checks if the active scene has Global Illumination enabled with a darkness threshold
 * that ignores Darkness = 1.0 (which would prevent `adjustDarknessLevel` from darkening it).
 */
function sceneBlocksRegionDarkness() {
  const scene = canvas?.scene;
  if (!scene) return false;
  const envGl = scene.environment?.globalLight;
  if (envGl && typeof envGl === "object") {
    if (!envGl.enabled) return false;
    const maxDark = Number(envGl.darkness?.max ?? 1);
    return maxDark >= 1;
  }
  // Legacy fallback check
  if (scene.globalLight === true) {
    const thresh = scene.globalLightThreshold;
    return thresh === null || thresh === undefined || Number(thresh) >= 1;
  }
  return false;
}

/**
 * Extracts a reliable canvas world `{ x, y }` center point from a placed `RegionDocument`.
 */
function getRegionCenter(regionDoc) {
  const shape = regionDoc?.shapes?.[0];
  if (shape) {
    if (shape.type === "rectangle") {
      return {
        x: Number(shape.x || 0) + Number(shape.width || 0) / 2,
        y: Number(shape.y || 0) + Number(shape.height || 0) / 2
      };
    }
    if (shape.type === "emanation") {
      if (shape.base?.type === "rectangle") {
        return {
          x: Number(shape.base.x || 0) + Number(shape.base.width || 0) / 2,
          y: Number(shape.base.y || 0) + Number(shape.base.height || 0) / 2
        };
      }
      if (Number.isFinite(shape.x) && Number.isFinite(shape.y)) {
        return {
          x: shape.x + Number(shape.width || 0) / 2,
          y: shape.y + Number(shape.height || 0) / 2
        };
      }
    }
    if (Number.isFinite(shape.x) && Number.isFinite(shape.y)) {
      return { x: shape.x, y: shape.y };
    }
    if (Array.isArray(shape.points) && shape.points.length >= 2) {
      let sx = 0;
      let sy = 0;
      const count = Math.floor(shape.points.length / 2);
      for (let i = 0; i < count; i++) {
        sx += shape.points[i * 2];
        sy += shape.points[i * 2 + 1];
      }
      return { x: sx / count, y: sy / count };
    }
  }
  const objCenter = regionDoc?.object?.bounds?.center || regionDoc?.object?.center;
  if (objCenter && Number.isFinite(objCenter.x) && Number.isFinite(objCenter.y)) {
    return { x: objCenter.x, y: objCenter.y };
  }
  return null;
}

function getActiveLevelPatch(docClassName) {
  const levelId = canvas?.level?.id;
  if (!levelId) return {};
  const docCls = typeof getDocumentClass === "function" ? getDocumentClass(docClassName) : null;
  if (docCls?.schema?.fields?.levels) {
    return { levels: [levelId] };
  }
  return {};
}

function getTokenAttachmentPatch(token) {
  if (!token?.id) return {};
  const docCls = typeof getDocumentClass === "function" ? getDocumentClass("Region") : null;
  const attachField = docCls?.schema?.fields?.attachment;
  if (!attachField) return {};
  if (attachField.fields?.token) {
    return { attachment: { token: token.id } };
  }
  return {};
}

/* ------------------------------------------------------------------------- */
/* PF2e Condition & Sense Automation Engine                                  */
/* ------------------------------------------------------------------------- */

/**
 * Inspects a PF2e actor's senses to classify vision tier:
 * `"greater-darkvision"` | `"darkvision"` | `"low-light-vision"` | `"normal"`.
 */
function getActorVisionTier(actor) {
  if (!actor) return "normal";
  const sensesRaw = actor.perception?.senses
    ?? actor.system?.perception?.senses
    ?? actor.system?.traits?.senses
    ?? [];

  const list = Array.isArray(sensesRaw)
    ? sensesRaw
    : (sensesRaw instanceof Map || sensesRaw instanceof Set
      ? Array.from(sensesRaw.values())
      : (typeof sensesRaw === "object" ? Object.values(sensesRaw) : []));

  let tier = "normal";
  for (const s of list) {
    const type = String(s?.type ?? s?.slug ?? s ?? "").toLowerCase();
    if (type === "greater-darkvision" || type === "greaterdarkvision") return "greater-darkvision";
    if (type === "darkvision") tier = "darkvision";
    else if (type === "low-light-vision" && tier === "normal") tier = "low-light-vision";
  }
  return tier;
}

/**
 * Safely applies a native PF2e condition to an actor and tags it with `regionId` so
 * exiting or deleting the region ONLY removes conditions granted by Quick Shapes
 * (never clobbering pre-existing spell/feat conditions).
 */
async function applyTrackedCondition(actor, slug, value, regionId, { persistent = false } = {}) {
  if (!actor || !slug) return false;
  const numericVal = value ? Math.max(1, Number(value)) : null;

  const findCondition = () => (actor.itemTypes?.condition || []).find(
    c => c.slug === slug && !c.isLocked && !c.system?.references?.parent
  );

  const existing = findCondition();
  if (existing) {
    if (!persistent && regionId) {
      const tracked = existing.flags?.[MODULE_ID]?.quickShapeRegions;
      if (Array.isArray(tracked)) {
        if (!tracked.includes(regionId)) {
          await existing.setFlag(MODULE_ID, "quickShapeRegions", [...tracked, regionId]);
        }
        if (numericVal && Number(existing.value || 0) < numericVal && typeof actor.increaseCondition === "function") {
          await actor.increaseCondition(slug, { min: numericVal });
        }
        return true;
      }
      // Already has this condition from another source (e.g. Blur spell) — leave ownership alone
      return false;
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
    } else if (game.pf2e?.ConditionManager?.getCondition) {
      const condDoc = game.pf2e.ConditionManager.getCondition(slug);
      if (condDoc) {
        const data = condDoc.toObject();
        if (numericVal && data.system?.value) data.system.value.value = numericVal;
        await actor.createEmbeddedDocuments("Item", [data]);
      }
    }

    if (!persistent && regionId) {
      const created = findCondition();
      if (created) {
        await created.setFlag(MODULE_ID, "quickShapeRegions", [regionId]);
      }
    }
    return true;
  } catch (err) {
    console.warn(`PF2e Awesome GM Utilities | Failed to apply condition '${slug}' to ${actor.name}:`, err);
    return false;
  }
}

/**
 * Removes a Quick-Shapes-tracked PF2e condition granted by `regionId` from an actor.
 */
async function removeTrackedCondition(actor, slug, regionId) {
  if (!actor || !regionId) return;
  const conds = (actor.itemTypes?.condition || []).filter(c => !slug || c.slug === slug);
  for (const cond of conds) {
    const tracked = cond.flags?.[MODULE_ID]?.quickShapeRegions;
    if (!Array.isArray(tracked) || !tracked.includes(regionId)) continue;
    const remaining = tracked.filter(id => id !== regionId);
    try {
      if (remaining.length > 0) {
        await cond.setFlag(MODULE_ID, "quickShapeRegions", remaining);
      } else {
        await cond.delete();
      }
    } catch (err) {
      console.warn(`PF2e Awesome GM Utilities | Failed to remove tracked condition '${cond.slug}' from ${actor.name}:`, err);
    }
  }
}

/**
 * Strips any conditions granted by `regionId` from all actors on `scene`.
 */
async function cleanupAllConditionsForRegion(scene, regionId) {
  if (!scene || !regionId) return;
  const seenActorUuids = new Set();
  for (const tokenDoc of scene.tokens || []) {
    const actor = tokenDoc.actor;
    if (!actor || seenActorUuids.has(actor.uuid)) continue;
    seenActorUuids.add(actor.uuid);
    await removeTrackedCondition(actor, null, regionId);
  }
}

/**
 * Resolves the ongoing condition(s) that a Quick Shape region automatically applies
 * while a token is inside its boundary (and removes upon exit/deletion).
 */
function getOngoingConditionsForMeta(meta, actor) {
  const list = [];
  if (!meta) return list;

  if (meta.effect === "fog" && meta.fogAutoCondition !== false) {
    list.push({ slug: meta.fogLevel === "hidden" ? "hidden" : "concealed", value: null });
  } else if (meta.effect === "darkness" && meta.darknessTier === "rank4-pf2e" && meta.darknessAutoConcealed !== false) {
    // PF2e Rank 4 Darkness: targets inside are Concealed even to standard Darkvision; Greater Darkvision ignores!
    // Apply Concealed to tokens inside so strikes against them trigger DC 5 flat checks (Greater Darkvision notes exemption).
    list.push({ slug: "concealed", value: null });
  } else if (meta.effect === "sickness") {
    if (meta.sicknessConcealed) {
      list.push({ slug: "concealed", value: null });
    }
    if (meta.sicknessMode === "auto" && meta.sicknessRemoveOnExit) {
      const condObj = SICKNESS_CONDITIONS.find(c => c.id === meta.sicknessCondition) || SICKNESS_CONDITIONS[0];
      if (condObj?.slug) list.push({ slug: condObj.slug, value: condObj.value });
    }
  } else if (meta.effect === "custom" && meta.customCondition && meta.customCondition !== "none") {
    const cc = CUSTOM_CONDITIONS.find(c => c.id === meta.customCondition);
    if (cc?.slug) list.push({ slug: cc.slug, value: cc.value });
  }

  // Silence unused-param linter while keeping actor available for future sense filtering
  void actor;
  return list;
}

/**
 * Determines which Foundry v14 Region events a tactical effect needs to subscribe to.
 */
function getRequiredRegionEvents(meta) {
  const E = CONST?.REGION_EVENTS || {};
  const ENTER = E.TOKEN_ENTER || "tokenEnter";
  const EXIT = E.TOKEN_EXIT || "tokenExit";
  const TURN_START = E.TOKEN_TURN_START || "tokenTurnStart";
  const TURN_END = E.TOKEN_TURN_END || "tokenTurnEnd";

  if (!meta || meta.effect === "none" || meta.effect === "light" || meta.effect === "terrain") {
    return [];
  }
  if (meta.effect === "fog") {
    return meta.fogAutoCondition !== false ? [ENTER, EXIT] : [];
  }
  if (meta.effect === "darkness") {
    return (meta.darknessTier === "rank4-pf2e" && meta.darknessAutoConcealed !== false)
      ? [ENTER, EXIT]
      : [];
  }
  if (meta.effect === "damage") {
    if (meta.damageTrigger === "start") return [TURN_START];
    if (meta.damageTrigger === "end") return [TURN_END];
    if (meta.damageTrigger === "enter") return [ENTER];
    return [ENTER, TURN_START];
  }
  if (meta.effect === "sickness") {
    const evs = new Set([ENTER, EXIT]);
    if (meta.sicknessMode !== "auto") evs.add(TURN_START);
    return Array.from(evs);
  }
  if (meta.effect === "custom") {
    const evs = new Set();
    if (meta.customCondition && meta.customCondition !== "none") {
      evs.add(ENTER);
      evs.add(EXIT);
    }
    if (meta.customSave && meta.customSave !== "none") {
      evs.add(ENTER);
      evs.add(TURN_START);
    }
    return Array.from(evs);
  }
  return [];
}

/* ------------------------------------------------------------------------- */
/* Human-Readable Naming & PF2e Chat Reference / Trigger Cards               */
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
    case "darkness": {
      if (state.darknessTier === "rank4-total") return `Magical Darkness (Rank 4 · Blocks Sight) — ${shapeText}`;
      if (state.darknessTier === "rank4-pf2e") return `Magical Darkness (Rank 4 · Concealing) — ${shapeText}`;
      return `Darkness (Rank 2) — ${shapeText}`;
    }
    case "terrain": {
      const tLabel = Number(state.terrainMultiplier) >= 3 ? "Greater Difficult Terrain" : "Difficult Terrain";
      return `${tLabel} — ${shapeText}`;
    }
    case "damage": {
      const dt = DAMAGE_TYPES.find(d => d.id === state.damageType)?.label || "Fire";
      const formula = (state.damageFormula || "2d6").trim();
      const saveStr = state.damageSave && state.damageSave !== "none"
        ? ` · DC ${Number(state.damageDC) || 20} ${SAVE_TYPES.find(s => s.id === state.damageSave)?.label || ""}`
        : "";
      return `${dt} Hazard (${formula}${saveStr})`;
    }
    case "sickness": {
      const cond = SICKNESS_CONDITIONS.find(c => c.id === state.sicknessCondition)?.label || "Sickened 1";
      return `Noxious Cloud (${cond} · DC ${Number(state.sicknessDC) || 20} Fort)`;
    }
    case "fog": {
      const fogLabel = state.fogLevel === "hidden" ? "Thick Fog (Hidden · DC 11)" : "Obscuring Mist (Concealed · DC 5)";
      return `${fogLabel} — ${shapeText}`;
    }
    case "light":
      return `Light Source (${Number(state.size) || 20}/${(Number(state.size) || 20) * 2} ${getGridMetrics().units})`;
    case "custom": {
      const lbl = (state.customLabel || "").trim() || "Tactical Zone";
      return `${lbl} — ${shapeText}`;
    }
    default:
      return shapeText;
  }
}

function buildEffectBadge(meta) {
  switch (meta.effect) {
    case "darkness":
      if (meta.darknessTier === "rank4-total") return "Darkness R4 (Total)";
      if (meta.darknessTier === "rank4-pf2e") return "Darkness R4";
      return "Darkness R2";
    case "terrain":
      return Number(meta.terrainMultiplier) >= 3 ? "Terrain ×3" : "Terrain ×2";
    case "damage": {
      const dt = DAMAGE_TYPES.find(d => d.id === meta.damageType)?.label || meta.damageType || "Damage";
      return `${meta.damageFormula || "2d6"} ${dt}`;
    }
    case "sickness":
      return `DC ${meta.sicknessDC || 20} Fort`;
    case "fog":
      return meta.fogLevel === "hidden" ? "Hidden DC 11" : "Concealed DC 5";
    case "light":
      return "Light";
    case "custom": {
      const cc = CUSTOM_CONDITIONS.find(c => c.id === meta.customCondition);
      if (cc?.slug) return cc.label.split(" ")[0];
      return meta.customSave && meta.customSave !== "none" ? `DC ${meta.customDC || 20}` : "Custom";
    }
    default:
      return meta.shapeSummary || "Shape";
  }
}

function getEffectIcon(effectId) {
  return EFFECT_PRESETS.find(p => p.id === effectId)?.iconClass || "fa-solid fa-draw-polygon";
}

/**
 * Posts a clickable PF2e chat card (either general zone overview OR targeted at a specific
 * token that just entered / started / ended its turn inside the region).
 */
async function postQuickShapeChatCard(meta, { tokenDoc = null, triggerText = "" } = {}) {
  const title = escapeHtml(meta.name || "Tactical Area");
  const shapeInfo = escapeHtml(meta.shapeSummary || "");
  const icon = getEffectIcon(meta.effect);
  const lines = [];
  const actor = tokenDoc?.actor || null;

  if (tokenDoc) {
    const actorName = escapeHtml(tokenDoc.name || actor?.name || "Creature");
    lines.push(`<p class="pf2e-qs-chat-target"><strong>${actorName}</strong> ${escapeHtml(triggerText || "is inside this area.")}</p>`);
  }

  if (meta.effect === "darkness") {
    if (meta.darknessTier === "rank4-total") {
      lines.push(`<p><strong>Magical Darkness (Rank 4+):</strong> Suppresses light and blocks normal vision and standard darkvision. Only <strong>Greater Darkvision</strong> sees clearly inside.</p>`);
    } else if (meta.darknessTier === "rank4-pf2e") {
      lines.push(`<p><strong>Magical Darkness (Rank 4+):</strong> Pitch black to normal/low-light vision. Creatures with standard <strong>darkvision</strong> treat targets inside as @Condition[concealed] (@Check[flat|dc:5]); <strong>Greater Darkvision</strong> sees clearly.</p>`);
    } else {
      lines.push(`<p><strong>Darkness (Rank 2):</strong> Suppresses non-magical light. Normal/low-light vision cannot see inside (@Condition[hidden] — @Check[flat|dc:11]); creatures with <strong>Darkvision</strong> see normally.</p>`);
    }
  } else if (meta.effect === "terrain") {
    if (Number(meta.terrainMultiplier) >= 3) {
      lines.push(`<p><strong>Greater Difficult Terrain:</strong> Each square costs <strong>+10 ft</strong> extra movement (×3). Cannot Step into greater difficult terrain.</p>`);
    } else {
      lines.push(`<p><strong>Difficult Terrain:</strong> Each square costs <strong>+5 ft</strong> extra movement (×2). Cannot Step into difficult terrain.</p>`);
    }
  } else if (meta.effect === "damage") {
    const formula = (meta.damageFormula || "2d6").trim();
    const dtype = (meta.damageType || "fire").toLowerCase();
    const triggerLabel = DAMAGE_TRIGGERS.find(t => t.id === meta.damageTrigger)?.label || "Start of Turn";
    if (!tokenDoc) {
      lines.push(`<p><strong>Trigger:</strong> ${escapeHtml(triggerLabel)}</p>`);
    }
    if (meta.damageSave && meta.damageSave !== "none") {
      const dc = Number(meta.damageDC) || 20;
      lines.push(`<p><strong>Save:</strong> @Check[${escapeHtml(meta.damageSave)}|dc:${dc}|basic] · <strong>Damage:</strong> @Damage[${escapeHtml(formula)}[${escapeHtml(dtype)}]]</p>`);
    } else {
      lines.push(`<p><strong>Damage:</strong> @Damage[${escapeHtml(formula)}[${escapeHtml(dtype)}]]</p>`);
    }
  } else if (meta.effect === "sickness") {
    const dc = Number(meta.sicknessDC) || 20;
    const condObj = SICKNESS_CONDITIONS.find(c => c.id === meta.sicknessCondition) || SICKNESS_CONDITIONS[0];
    const condTag = condObj.value
      ? `@Condition[${condObj.slug}|value:${condObj.value}]`
      : `@Condition[${condObj.slug}]`;
    lines.push(`<p><strong>Save:</strong> @Check[fortitude|dc:${dc}] · <strong>Failure:</strong> ${condTag}${condObj.extra ? ` (${condObj.extra})` : ""}</p>`);
    if (meta.sicknessConcealed) {
      lines.push(`<p><strong>Cloud:</strong> Creatures inside automatically gain @Condition[concealed] (@Check[flat|dc:5]).</p>`);
    }
    if (actor && condObj?.slug) {
      lines.push(
        `<div class="pf2e-qs-chat-actions">` +
          `<button type="button" class="pf2e-qs-chat-apply-btn" ` +
            `data-qs-apply-condition="${escapeHtml(condObj.slug)}" ` +
            `data-qs-cond-value="${condObj.value || ""}" ` +
            `data-qs-actor-uuid="${escapeHtml(actor.uuid)}">` +
            `<i class="fa-solid fa-biohazard"></i> Apply ${escapeHtml(condObj.label)} to ${escapeHtml(tokenDoc.name)}` +
          `</button>` +
        `</div>`
      );
    }
  } else if (meta.effect === "fog") {
    if (meta.fogLevel === "hidden") {
      lines.push(`<p><strong>Heavy Fog:</strong> Tokens inside automatically receive @Condition[hidden] (@Check[flat|dc:11] to target).</p>`);
    } else {
      lines.push(`<p><strong>Obscuring Mist:</strong> Tokens inside automatically receive @Condition[concealed] (@Check[flat|dc:5] to target).</p>`);
    }
  } else if (meta.effect === "light") {
    const bright = Number(meta.size) || 20;
    const { units } = getGridMetrics();
    lines.push(`<p><strong>Illumination:</strong> Bright light in a <strong>${bright} ${units}</strong> radius and dim light out to <strong>${bright * 2} ${units}</strong>.</p>`);
  } else if (meta.effect === "custom") {
    if (meta.customSave && meta.customSave !== "none") {
      const dc = Number(meta.customDC) || 20;
      lines.push(`<p><strong>Check:</strong> @Check[${escapeHtml(meta.customSave)}|dc:${dc}]</p>`);
    }
    const cc = CUSTOM_CONDITIONS.find(c => c.id === meta.customCondition);
    if (cc?.slug) {
      const cTag = cc.value ? `@Condition[${cc.slug}|value:${cc.value}]` : `@Condition[${cc.slug}]`;
      lines.push(`<p><strong>Active Condition Inside:</strong> ${cTag}</p>`);
    }
    if (meta.customNote) {
      lines.push(`<p>${escapeHtml(meta.customNote)}</p>`);
    }
  } else {
    lines.push(`<p>Measured PF2e area placed on the active scene.</p>`);
  }

  const content = `
    <div class="pf2e-qs-chat-card">
      <div class="pf2e-qs-chat-header">
        <i class="${icon}"></i>
        <div class="pf2e-qs-chat-titles">
          <strong>${title}</strong>
          ${shapeInfo ? `<span>${shapeInfo}</span>` : ""}
        </div>
      </div>
      <div class="pf2e-qs-chat-body">
        ${lines.join("\n")}
      </div>
    </div>
  `;

  await ChatMessage.create({
    user: game.user.id,
    speaker: { alias: "PF2e Quick Shapes" },
    content
  });
}

/* ------------------------------------------------------------------------- */
/* Linked Cleanup Hooks, Chat Action Delegation & Event Handling             */
/* ------------------------------------------------------------------------- */

const _deletingGroupIds = new Set();
const _recentEventDedup = new Map();
let _activeAppInstance = null;
let _hooksInitialized = false;

function isDuplicateEvent(key, windowMs = 1200) {
  const now = Date.now();
  const prev = _recentEventDedup.get(key) || 0;
  if (now - prev < windowMs) return true;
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
    if (_activeAppInstance?.rendered) {
      _activeAppInstance.render({ force: false });
    }
  }, 60);
}

/**
 * Central GM-side handler invoked by Quick Shapes' native Foundry v14 `executeScript`
 * Region Behavior whenever a token enters, exits, starts turn, or ends turn inside a region.
 */
export async function handleQuickShapeRegionEvent(event, region, _behavior) {
  if (!game.user?.isActiveGM) return;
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

  // 1. Token Entered Region
  if (eventName === ENTER) {
    const ongoing = getOngoingConditionsForMeta(meta, actor);
    for (const c of ongoing) {
      await applyTrackedCondition(actor, c.slug, c.value, region.id);
    }

    if (meta.effect === "sickness") {
      if (meta.sicknessMode === "auto") {
        if (!meta.sicknessRemoveOnExit) {
          const condObj = SICKNESS_CONDITIONS.find(c => c.id === meta.sicknessCondition) || SICKNESS_CONDITIONS[0];
          if (condObj?.slug) {
            await applyTrackedCondition(actor, condObj.slug, condObj.value, region.id, { persistent: true });
          }
        }
      } else if (!isDuplicateEvent(`${region.id}:${tokenDoc.id}:enter`)) {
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

  // 2. Token Exited Region
  if (eventName === EXIT) {
    await removeTrackedCondition(actor, null, region.id);
    return;
  }

  // 3. Token Turn Start inside Region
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

  // 4. Token Turn End inside Region
  if (eventName === TURN_END) {
    if (meta.effect === "damage" && meta.damageTrigger === "end") {
      if (!isDuplicateEvent(`${region.id}:${tokenDoc.id}:turnEnd`)) {
        await postQuickShapeChatCard(meta, { tokenDoc, triggerText: "ended their turn inside the hazard:" });
      }
    }
  }
}

/* ------------------------------------------------------------------------- */
/* Fallback Click-to-Place Session (Only if canvas.regions.placeRegion N/A)  */
/* ------------------------------------------------------------------------- */

class FallbackCanvasPlacementSession {
  constructor(onConfirm, onCancel) {
    this.onConfirm = onConfirm;
    this.onCancel = onCancel;
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onContextMenu = this._handleContextMenu.bind(this);
  }

  start() {
    document.body.classList.add("pf2e-placement-mode");
    window.addEventListener("pointerdown", this._onPointerDown, { capture: true });
    window.addEventListener("keydown", this._onKeyDown, { capture: true });
    window.addEventListener("contextmenu", this._onContextMenu, { capture: true });
  }

  stop() {
    document.body.classList.remove("pf2e-placement-mode");
    window.removeEventListener("pointerdown", this._onPointerDown, { capture: true });
    window.removeEventListener("keydown", this._onKeyDown, { capture: true });
    window.removeEventListener("contextmenu", this._onContextMenu, { capture: true });
  }

  _handleKeyDown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.stop();
      this.onCancel?.();
    }
  }

  _handleContextMenu(event) {
    event.preventDefault();
    event.stopPropagation();
    this.stop();
    this.onCancel?.();
  }

  _handlePointerDown(event) {
    if (event.button === 2) {
      event.preventDefault();
      event.stopPropagation();
      window.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
      }, { capture: true, once: true });
      this.stop();
      this.onCancel?.();
      return;
    }
    if (event.button !== 0) return;

    const uiTarget = event.target?.closest?.("#interface, .application, .window-app, #sidebar, #controls, #navigation, #hotbar");
    if (uiTarget) return;

    event.preventDefault();
    event.stopPropagation();

    let coords = null;
    if (typeof canvas?.canvasCoordinatesFromClient === "function") {
      coords = canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });
    } else if (canvas?.mousePosition) {
      coords = { x: canvas.mousePosition.x, y: canvas.mousePosition.y };
    }

    this.stop();
    if (!coords || Number.isNaN(coords.x) || Number.isNaN(coords.y)) {
      this.onCancel?.();
      return;
    }
    this.onConfirm?.(coords);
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
      width: 410,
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
    this._fallbackSession = null;
    this._refreshTimer = null;
    this._savedScrollTop = 0;

    this._state = {
      shape: "burst",
      size: 20,
      coneAngle: 90,
      lineWidth: 5,
      squareLinked: true,
      squareHeight: 15,
      color: "crimson",
      visibility: "always", // "always" | "gm"
      attachToToken: false,
      keepPlacing: false,
      advancedOpen: false,
      effect: "none",
      // Darkness options
      darknessTier: "rank2", // "rank2" | "rank4-pf2e" | "rank4-total"
      darknessHideOutline: true,
      darknessAutoConcealed: true,
      darknessAnimated: false,
      // Terrain options
      terrainMultiplier: 2,
      // Damage options
      damageFormula: "2d6",
      damageType: "fire",
      damageSave: "reflex",
      damageDC: 20,
      damageTrigger: "start",
      // Sickness options
      sicknessCondition: "sickened-1",
      sicknessDC: 20,
      sicknessConcealed: true,
      sicknessMode: "prompt", // "prompt" | "auto"
      sicknessRemoveOnExit: false,
      // Fog options
      fogLevel: "concealed", // "concealed" | "hidden"
      fogAutoCondition: true,
      // Custom zone options
      customLabel: "",
      customCondition: "none",
      customSave: "none",
      customDC: 20,
      customNote: "",
      // Chat card toggle
      postToChat: false
    };
  }

  /**
   * Registers lightweight GM-only scene hooks & chat-card button delegation:
   * - Cleans up paired Darkness/Light sources AND tracked PF2e conditions when a Quick Shape is deleted
   * - Handles 1-click "Apply Condition" buttons on Quick Shapes chat cards
   */
  static initializeHooks() {
    if (_hooksInitialized || !game.user?.isGM) return;
    _hooksInitialized = true;

    Hooks.on("deleteRegion", async (regionDoc) => {
      const qs = regionDoc?.flags?.[MODULE_ID]?.quickShape;
      if (!qs) return;

      const scene = regionDoc.parent;
      // 1. Strip any ongoing PF2e conditions granted by this region
      if (game.user.isActiveGM) {
        await cleanupAllConditionsForRegion(scene, regionDoc.id);
      }

      // 2. Delete paired Darkness / Light AmbientLightDocument
      const groupId = qs.groupId;
      if (qs.linkedLightId && groupId && !_deletingGroupIds.has(groupId)) {
        if (scene?.lights?.has(qs.linkedLightId)) {
          _deletingGroupIds.add(groupId);
          try {
            await scene.deleteEmbeddedDocuments("AmbientLight", [qs.linkedLightId]);
          } catch (err) {
            console.warn("PF2e Awesome GM Utilities | Failed to remove linked darkness/light:", err);
          } finally {
            _deletingGroupIds.delete(groupId);
          }
        }
      }
      scheduleAppRefresh();
    });

    Hooks.on("deleteAmbientLight", async (lightDoc) => {
      const qs = lightDoc?.flags?.[MODULE_ID]?.quickShape;
      if (!qs) return;
      const groupId = qs.groupId;
      if (qs.linkedRegionId && groupId && !_deletingGroupIds.has(groupId)) {
        const scene = lightDoc.parent;
        if (scene?.regions?.has(qs.linkedRegionId)) {
          _deletingGroupIds.add(groupId);
          try {
            await scene.deleteEmbeddedDocuments("Region", [qs.linkedRegionId]);
          } catch (err) {
            console.warn("PF2e Awesome GM Utilities | Failed to remove linked quick-shape region:", err);
          } finally {
            _deletingGroupIds.delete(groupId);
          }
        }
      }
      scheduleAppRefresh();
    });

    Hooks.on("createRegion", (doc) => {
      if (doc?.flags?.[MODULE_ID]?.quickShape) scheduleAppRefresh();
    });
    Hooks.on("updateRegion", (doc) => {
      if (doc?.flags?.[MODULE_ID]?.quickShape) scheduleAppRefresh();
    });
    Hooks.on("updateScene", (scene) => {
      if (scene?.id === canvas?.scene?.id) scheduleAppRefresh();
    });
    Hooks.on("canvasReady", () => scheduleAppRefresh());
    Hooks.on("controlToken", () => scheduleAppRefresh());

    // Delegated click handler for 1-click "Apply Condition" buttons on Quick Shapes chat cards
    document.addEventListener("click", async (event) => {
      const btn = event.target?.closest?.("[data-qs-apply-condition]");
      if (!btn || !game.user?.isGM) return;
      event.preventDefault();
      const slug = btn.dataset.qsApplyCondition;
      const value = btn.dataset.qsCondValue ? Number(btn.dataset.qsCondValue) : null;
      const actorUuid = btn.dataset.qsActorUuid;
      if (!slug || !actorUuid) return;

      try {
        const actor = await fromUuid(actorUuid);
        if (!actor) {
          ui.notifications?.warn("Could not find target actor on this scene.");
          return;
        }
        await applyTrackedCondition(actor, slug, value, null, { persistent: true });
        ui.notifications?.info(`Applied ${slug}${value ? ` ${value}` : ""} to ${actor.name}.`);
      } catch (err) {
        console.error("PF2e Awesome GM Utilities | Failed to apply condition from chat card:", err);
      }
    });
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
    await ensureQuickShapesStylesheet();
    if (this.rendered) {
      await this.close();
    } else {
      this.render({ force: true });
    }
  }

  async close(options = {}) {
    this._stopFallbackSession();
    this._removePlacementBanner();
    this._isPlacing = false;
    clearTimeout(this._refreshTimer);
    return super.close(options);
  }

  _preRender(context, options) {
    const scrollEl = this.element?.querySelector?.(".qs-scroll-body");
    if (scrollEl) {
      this._savedScrollTop = scrollEl.scrollTop;
    }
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

    const shapes = SHAPE_DEFS.map(def => ({
      ...def,
      active: def.id === s.shape
    }));

    const sizePresets = activeShapeDef.presets.map(val => ({
      value: val,
      label: `${val}`,
      units,
      active: Number(s.size) === val
    }));

    const colors = COLOR_PRESETS.map(c => ({
      ...c,
      active: c.id === s.color
    }));

    const effects = EFFECT_PRESETS.map(e => ({
      ...e,
      active: e.id === s.effect
    }));
    const activeEffectDef = effects.find(e => e.id === s.effect) || effects[0];

    const damageTypes = DAMAGE_TYPES.map(d => ({
      ...d,
      selected: d.id === s.damageType
    }));

    const saveTypes = SAVE_TYPES.map(sv => ({
      ...sv,
      selected: sv.id === s.damageSave
    }));

    const customSaveTypes = [
      { id: "none", label: "No Save", selected: s.customSave === "none" },
      { id: "reflex", label: "Reflex", selected: s.customSave === "reflex" },
      { id: "fortitude", label: "Fortitude", selected: s.customSave === "fortitude" },
      { id: "will", label: "Will", selected: s.customSave === "will" },
      { id: "flat", label: "Flat Check", selected: s.customSave === "flat" }
    ];

    const customConditions = CUSTOM_CONDITIONS.map(cc => ({
      ...cc,
      selected: cc.id === s.customCondition
    }));

    const damageTriggers = DAMAGE_TRIGGERS.map(tr => ({
      ...tr,
      selected: tr.id === s.damageTrigger
    }));

    const sicknessConditions = SICKNESS_CONDITIONS.map(sc => ({
      ...sc,
      selected: sc.id === s.sicknessCondition
    }));

    const isCircularForDarkness = s.shape === "burst" || s.shape === "emanation";
    const supportsTokenPlacement = s.shape === "burst" || s.shape === "emanation" || s.shape === "square";
    const needsGlobalLightFix = s.effect === "darkness"
      && s.darknessTier !== "rank4-total"
      && sceneBlocksRegionDarkness();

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
      isBurst: s.shape === "burst",
      isEmanation: s.shape === "emanation",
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
      isDarknessRank4Pf2e: s.darknessTier === "rank4-pf2e",
      isDarknessRank4Total: s.darknessTier === "rank4-total",
      needsGlobalLightFix,
      isCircularForDarkness,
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
      sceneName: canvas?.scene?.name || "",
      hasSelectedToken: Boolean(selectedToken),
      selectedTokenName: selectedToken?.name || "",
      supportsTokenPlacement,
      supportsTokenAttach: Boolean(
        supportsTokenPlacement
        && s.effect !== "light"
        && !(s.effect === "darkness" && s.darknessTier === "rank4-total")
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
        hasChatCard: (qs.effect && qs.effect !== "none"),
        createdAt: Number(qs.createdAt) || 0,
        meta: qs
      });
    }

    for (const light of scene.lights || []) {
      const qs = light.flags?.[MODULE_ID]?.quickShape;
      if (!qs) continue;
      const groupId = qs.groupId || light.id;
      if (byGroup.has(groupId)) {
        const entry = byGroup.get(groupId);
        if (!entry.lightId) entry.lightId = light.id;
        continue;
      }
      byGroup.set(groupId, {
        groupId,
        regionId: qs.linkedRegionId || null,
        lightId: light.id,
        name: qs.name || (qs.effect === "darkness" ? "Area of Darkness" : "Light Source"),
        effect: qs.effect || "darkness",
        icon: getEffectIcon(qs.effect || "darkness"),
        color: qs.color || "#3a2d5c",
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
    const root = this.element;
    if (!root) return;

    const scrollEl = root.querySelector(".qs-scroll-body");
    if (scrollEl && this._savedScrollTop > 0) {
      scrollEl.scrollTop = this._savedScrollTop;
    }

    const detailsEl = root.querySelector(".qs-advanced");
    if (detailsEl) {
      detailsEl.addEventListener("toggle", () => {
        this._state.advancedOpen = detailsEl.open;
      });
    }

    const fields = root.querySelectorAll("[data-qs-field]");
    for (const el of fields) {
      const field = el.dataset.qsField;
      if (!field) continue;

      const eventType = (el.tagName === "SELECT" || el.type === "checkbox") ? "change" : "input";
      el.addEventListener(eventType, () => {
        if (el.type === "checkbox") {
          this._state[field] = Boolean(el.checked);
        } else if (el.type === "number") {
          const parsed = Number(el.value);
          if (Number.isFinite(parsed) && parsed > 0) {
            this._state[field] = parsed;
            if (field === "size" && this._state.squareLinked) {
              this._state.squareHeight = parsed;
            }
          }
        } else {
          this._state[field] = el.value;
        }

        if (field === "damageType") {
          const dt = DAMAGE_TYPES.find(d => d.id === el.value);
          if (dt?.colorId) this._state.color = dt.colorId;
        }

        const previewEl = root.querySelector(".qs-preview-name");
        if (previewEl) {
          previewEl.textContent = buildPlacementName(this._state);
        }

        if (
          el.type === "checkbox" && (field === "squareLinked" || field === "darknessHideOutline")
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

  static _onSelectShape(_event, target) {
    const shapeId = target.dataset.shape;
    const def = SHAPE_DEFS.find(d => d.id === shapeId);
    if (!def) return;
    this._state.shape = shapeId;
    if (!def.presets.includes(Number(this._state.size))) {
      this._state.size = def.defaultSize;
      if (this._state.squareLinked) this._state.squareHeight = def.defaultSize;
    }
    this.render({ force: false });
  }

  static _onSelectPresetSize(_event, target) {
    const val = Number(target.dataset.size);
    if (!Number.isFinite(val) || val <= 0) return;
    this._state.size = val;
    if (this._state.squareLinked) this._state.squareHeight = val;
    this.render({ force: false });
  }

  static _onSelectColor(_event, target) {
    const colorId = target.dataset.color;
    if (!colorId) return;
    this._state.color = colorId;
    this.render({ force: false });
  }

  static _onSelectVisibility(_event, target) {
    const vis = target.dataset.visibility;
    if (vis !== "always" && vis !== "gm") return;
    this._state.visibility = vis;
    this.render({ force: false });
  }

  static _onSelectConeAngle(_event, target) {
    const angle = Number(target.dataset.angle);
    if (angle === 60 || angle === 90) {
      this._state.coneAngle = angle;
      this.render({ force: false });
    }
  }

  static _onSelectLineWidth(_event, target) {
    const width = Number(target.dataset.width);
    if (width > 0) {
      this._state.lineWidth = width;
      this.render({ force: false });
    }
  }

  static _onSelectEffect(_event, target) {
    const effectId = target.dataset.effect;
    const preset = EFFECT_PRESETS.find(e => e.id === effectId);
    if (!preset) return;

    if (this._state.effect === effectId && effectId !== "none") {
      this._state.effect = "none";
      this.render({ force: false });
      return;
    }

    this._state.effect = effectId;
    if (preset.defaultColor) {
      this._state.color = preset.defaultColor;
    }
    if (effectId === "darkness" || effectId === "light" || effectId === "sickness" || effectId === "fog") {
      if (preset.recommendedShape && this._state.shape !== "burst" && this._state.shape !== "emanation" && this._state.shape !== "square") {
        this._state.shape = preset.recommendedShape;
      }
      if (preset.recommendedSize && effectId === "darkness") {
        this._state.size = preset.recommendedSize;
      }
    }
    this.render({ force: false });
  }

  static _onResetEffect() {
    this._state.effect = "none";
    this.render({ force: false });
  }

  static _onSelectDarknessTier(_event, target) {
    const tier = target.dataset.tier;
    if (tier === "rank2" || tier === "rank4-pf2e" || tier === "rank4-total") {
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
      ui.notifications?.info(`Updated ${scene.name}: Global Illumination now yields to Darkness zones (daytime areas stay brightly lit, Darkness zones go dark for normal vision while Darkvision still sees).`);
      this.render({ force: false });
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed to update scene globalLight threshold:", err);
      ui.notifications?.error("Could not update scene Global Illumination threshold.");
    }
  }

  static _onSelectTerrainMult(_event, target) {
    const mult = Number(target.dataset.mult);
    if (mult === 2 || mult === 3) {
      this._state.terrainMultiplier = mult;
      this.render({ force: false });
    }
  }

  static _onSelectSicknessMode(_event, target) {
    const mode = target.dataset.mode;
    if (mode === "prompt" || mode === "auto") {
      this._state.sicknessMode = mode;
      this.render({ force: false });
    }
  }

  static async _onPlaceCanvas() {
    await this.startCanvasPlacement();
  }

  static async _onPlaceOnToken() {
    await this.placeOnSelectedToken();
  }

  static async _onPanPlaced(_event, target) {
    const groupId = target.dataset.groupId;
    const item = this._collectSceneQuickShapes().find(i => i.groupId === groupId);
    if (!item || !canvas?.scene) return;

    let pt = null;
    if (item.regionId) {
      const region = canvas.scene.regions.get(item.regionId);
      if (region) pt = getRegionCenter(region);
    }
    if (!pt && item.lightId) {
      const light = canvas.scene.lights.get(item.lightId);
      if (light) pt = { x: light.x, y: light.y };
    }
    if (pt) {
      canvas.animatePan({ x: pt.x, y: pt.y, duration: 250 });
      if (typeof canvas.ping === "function") {
        canvas.ping(pt, { style: CONFIG?.Canvas?.pings?.types?.PULSE });
      }
    }
  }

  static async _onTogglePlacedVis(_event, target) {
    const regionId = target.dataset.regionId;
    if (!regionId || !canvas?.scene) return;
    const region = canvas.scene.regions.get(regionId);
    if (!region) return;

    const alwaysVis = CONST?.REGION_VISIBILITY?.ALWAYS ?? 2;
    const gmVis = CONST?.REGION_VISIBILITY?.GAMEMASTER ?? 1;
    const nextVis = region.visibility === alwaysVis ? gmVis : alwaysVis;
    await region.update({ visibility: nextVis });
    this.render({ force: false });
  }

  static async _onPostPlacedCard(_event, target) {
    const groupId = target.dataset.groupId;
    const item = this._collectSceneQuickShapes().find(i => i.groupId === groupId);
    if (!item?.meta) return;
    await postQuickShapeChatCard(item.meta);
  }

  static async _onDeletePlaced(_event, target) {
    const groupId = target.dataset.groupId;
    if (!groupId) return;
    await this.deleteQuickShapeGroup(groupId);
  }

  static async _onClearQuickShapes() {
    await this.clearSceneQuickShapes();
  }

  /* ----------------------------------------------------------------------- */
  /* Core Placement Pipeline (Foundry v14 Native + Live Area Automation)     */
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
      darknessAnimated: Boolean(s.darknessAnimated),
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
    if ((s.effect === "darkness" || s.effect === "light") && s.darknessHideOutline) {
      visibility = gmVis;
    }

    const behaviors = [];

    // 1. Difficult Terrain native Foundry v14 movement cost behavior
    if (s.effect === "terrain") {
      const terrainBehavior = buildDifficultTerrainBehavior(s.terrainMultiplier);
      if (terrainBehavior) behaviors.push(terrainBehavior);
    }

    // 2. Darkness native Foundry v14 `adjustDarknessLevel` (respects Darkvision for Rank 2 & Rank 4 PF2e!)
    if (s.effect === "darkness") {
      const darkBehavior = buildAdjustDarknessBehavior();
      if (darkBehavior) behaviors.push(darkBehavior);
    }

    // 3. Automated PF2e area effects (Fog Concealed/Hidden, Rank 4 Concealed, Sickness, Damage, Custom)
    const eventsNeeded = getRequiredRegionEvents(meta);
    if (eventsNeeded.length > 0) {
      behaviors.push(buildAreaEffectScriptBehavior(eventsNeeded));
    }

    const docCls = typeof getDocumentClass === "function" ? getDocumentClass("Region") : null;
    const tmplCfg = CONFIG?.Region?.templateModeConfig || {};
    const highlightPatch = docCls?.schema?.fields?.highlightMode
      ? { highlightMode: tmplCfg.highlightMode || "coverage" }
      : {};

    const attachAllowed = Boolean(
      token
      && s.attachToToken
      && s.effect !== "light"
      && !(s.effect === "darkness" && s.darknessTier === "rank4-total")
    );

    return {
      name: meta.name,
      color: meta.color,
      visibility,
      displayMeasurements: true,
      ...highlightPatch,
      shapes: [shapeData],
      behaviors,
      ...getActiveLevelPatch("Region"),
      ...(attachAllowed ? getTokenAttachmentPatch(token) : {}),
      flags: {
        [MODULE_ID]: {
          quickShape: meta
        }
      }
    };
  }

  /**
   * Spawns a paired Foundry v14 `AmbientLightDocument` ONLY when genuinely needed:
   *  - `darkness` with `darknessTier === "rank4-total"` (true vision/darkvision-blocking PointDarknessSource)
   *  - `light` (real warm torch / bright light source)
   * Note: Rank 2 Darkness and Rank 4 PF2e RAW Darkness intentionally use `adjustDarknessLevel`
   * instead of `negative: true` so tokens with Darkvision can still see into the darkness!
   */
  async _createPairedLightIfNeeded(regionDoc, meta, { token = null } = {}) {
    const scene = canvas?.scene;
    if (!scene) return null;

    const wantsDarknessSource = meta.effect === "darkness"
      && meta.darknessTier === "rank4-total"
      && (meta.shape === "burst" || meta.shape === "emanation");
    const wantsBrightLight = meta.effect === "light";

    if (!wantsDarknessSource && !wantsBrightLight) return null;

    const center = getRegionCenter(regionDoc);
    if (!center) return null;

    const { pxPerUnit, gridDist } = getGridMetrics();
    let radiusUnits = Math.max(1, Number(meta.size) || 20);
    if (meta.shape === "emanation") {
      if (token) {
        const tokHalf = Math.max(Number(token.w || 0), Number(token.h || 0)) / 2;
        radiusUnits = Number((radiusUnits + tokHalf / pxPerUnit).toFixed(2));
      } else {
        radiusUnits = Number((radiusUnits + gridDist / 2).toFixed(2));
      }
    }

    const lightData = wantsDarknessSource
      ? {
          x: Math.round(center.x),
          y: Math.round(center.y),
          walls: true,
          vision: false,
          config: {
            negative: true,
            dim: radiusUnits,
            bright: radiusUnits,
            angle: 360,
            luminosity: 0.5,
            attenuation: 0.05,
            priority: 25,
            alpha: 0.5,
            color: "#140e24",
            coloration: 1,
            animation: {
              type: meta.darknessAnimated ? "blackhole" : null,
              speed: 2,
              intensity: 2
            }
          },
          ...getActiveLevelPatch("AmbientLight"),
          flags: {
            [MODULE_ID]: {
              quickShape: {
                ...meta,
                linkedRegionId: regionDoc.id
              }
            }
          }
        }
      : {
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
            animation: {
              type: "torch",
              speed: 2,
              intensity: 2
            }
          },
          ...getActiveLevelPatch("AmbientLight"),
          flags: {
            [MODULE_ID]: {
              quickShape: {
                ...meta,
                linkedRegionId: regionDoc.id
              }
            }
          }
        };

    try {
      const created = await scene.createEmbeddedDocuments("AmbientLight", [lightData]);
      const lightDoc = created?.[0] || null;
      if (lightDoc && regionDoc) {
        await regionDoc.setFlag(MODULE_ID, "quickShape.linkedLightId", lightDoc.id);
      }
      return lightDoc;
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed to create paired Darkness/Light source:", err);
      ui.notifications?.warn("Placed the region, but could not spawn the paired Foundry light source.");
      return null;
    }
  }

  /**
   * Immediately applies ongoing area conditions (e.g. Fog -> Concealed, Rank 4 Darkness -> Concealed,
   * Sickness -> Concealed / Auto-Sickened, Custom -> Condition) to any tokens ALREADY standing inside
   * the newly placed region.
   */
  async _syncTokensInsideRegion(regionDoc, meta) {
    if (!regionDoc || !meta || !game.user?.isActiveGM) return;

    // Wait a brief tick so Foundry v14 populates `regionDoc.tokens` and geometry bounds
    await new Promise(resolve => setTimeout(resolve, 120));
    const liveRegion = canvas?.scene?.regions?.get(regionDoc.id) || regionDoc;
    if (!liveRegion) return;

    const insideTokens = new Set();
    if (liveRegion.tokens && typeof liveRegion.tokens[Symbol.iterator] === "function") {
      for (const td of liveRegion.tokens) {
        if (td) insideTokens.add(td);
      }
    }

    // Geometric backup check via `RegionDocument#testPoint`
    if (insideTokens.size === 0 && typeof liveRegion.testPoint === "function") {
      for (const token of canvas?.tokens?.placeables || []) {
        const pt = token.center;
        const elev = Number(token.document?.elevation || 0);
        try {
          if (pt && liveRegion.testPoint({ x: pt.x, y: pt.y, elevation: elev })) {
            insideTokens.add(token.document);
          }
        } catch {
          try {
            if (pt && liveRegion.testPoint(pt, elev)) insideTokens.add(token.document);
          } catch { /* ignore */ }
        }
      }
    }

    let appliedCount = 0;
    for (const tokenDoc of insideTokens) {
      const actor = tokenDoc?.actor;
      if (!actor) continue;

      const ongoing = getOngoingConditionsForMeta(meta, actor);
      for (const c of ongoing) {
        const ok = await applyTrackedCondition(actor, c.slug, c.value, liveRegion.id);
        if (ok) appliedCount++;
      }

      if (meta.effect === "sickness" && meta.sicknessMode === "auto" && !meta.sicknessRemoveOnExit) {
        const condObj = SICKNESS_CONDITIONS.find(c => c.id === meta.sicknessCondition) || SICKNESS_CONDITIONS[0];
        if (condObj?.slug) {
          const ok = await applyTrackedCondition(actor, condObj.slug, condObj.value, liveRegion.id, { persistent: true });
          if (ok) appliedCount++;
        }
      }
    }

    // Warn cleanly if Rank 2/4 Region Darkness was placed on a Global-Illumination-always-on scene
    if (meta.effect === "darkness" && meta.darknessTier !== "rank4-total" && sceneBlocksRegionDarkness()) {
      ui.notifications?.warn(
        "This scene's Global Illumination is set to ignore darkness (max 1.0). Click 'Fix Scene Global Light' in Quick Shapes so normal-vision tokens cannot see inside Darkness!"
      );
    } else if (meta.effect === "darkness" && insideTokens.size > 0) {
      let normalCount = 0;
      let darkCount = 0;
      let greaterCount = 0;
      for (const td of insideTokens) {
        const tier = getActorVisionTier(td?.actor);
        if (tier === "greater-darkvision") greaterCount++;
        else if (tier === "darkvision") darkCount++;
        else normalCount++;
      }
      const parts = [];
      if (normalCount > 0) parts.push(`${normalCount} normal/low-light (blinded in darkness)`);
      if (darkCount > 0) {
        parts.push(
          meta.darknessTier === "rank2"
            ? `${darkCount} darkvision (sees normally)`
            : (meta.darknessTier === "rank4-pf2e"
              ? `${darkCount} darkvision (targets Concealed)`
              : `${darkCount} darkvision (sight blocked)`)
        );
      }
      if (greaterCount > 0) parts.push(`${greaterCount} greater darkvision (sees clearly)`);
      if (parts.length > 0) {
        ui.notifications?.info(`Darkness placed — tokens inside: ${parts.join(", ")}.`);
      }
    } else if (appliedCount > 0) {
      ui.notifications?.info(`Applied area effect to ${insideTokens.size} token${insideTokens.size === 1 ? "" : "s"} inside ${meta.name}.`);
    }
  }

  _showPlacementBanner(label) {
    this._removePlacementBanner();
    const banner = document.createElement("div");
    banner.className = "pf2e-placement-banner pf2e-qs-banner";
    const rotateTip = (this._state.shape === "cone" || this._state.shape === "line")
      ? " · Scroll wheel to rotate"
      : "";
    banner.innerHTML = `
      <i class="${getEffectIcon(this._state.effect)}"></i>
      <span>Placing <strong>${escapeHtml(label)}</strong> — Click map to place${rotateTip}</span>
      <span class="cancel-hint">(Right-click or ESC to cancel)</span>
    `;
    document.body.appendChild(banner);
    this._bannerEl = banner;
    this.element?.classList?.add("is-placing");
  }

  _removePlacementBanner() {
    if (this._bannerEl) {
      this._bannerEl.remove();
      this._bannerEl = null;
    }
    this.element?.classList?.remove("is-placing");
  }

  _stopFallbackSession() {
    if (this._fallbackSession) {
      this._fallbackSession.stop();
      this._fallbackSession = null;
    }
  }

  /**
   * Starts interactive placement on the active scene canvas using Foundry v14's
   * native `canvas.regions.placeRegion(...)` live preview (with automatic click fallback).
   */
  async startCanvasPlacement() {
    if (!game.user?.isGM) return;
    if (!canvas?.ready || !canvas?.scene) {
      ui.notifications?.warn("No active scene canvas to place shapes on.");
      return;
    }
    if (this._isPlacing) return;

    this._isPlacing = true;
    try {
      let continuePlacing = true;
      while (continuePlacing && canvas?.ready && canvas?.scene) {
        const groupId = foundry.utils.randomID();
        const name = buildPlacementName(this._state);
        const meta = this._buildMetaSnapshot(groupId, name);
        const shapeData = buildV14Shape(this._state, {
          origin: { x: 0, y: 0 },
          rotation: 0,
          forInteractivePlace: true
        });
        const regionData = this._buildRegionPayload(shapeData, meta);

        this._showPlacementBanner(name);
        let placedDoc = null;

        if (typeof canvas.regions?.placeRegion === "function") {
          try {
            placedDoc = await canvas.regions.placeRegion(regionData, { create: true });
          } catch (err) {
            console.warn("PF2e Awesome GM Utilities | canvas.regions.placeRegion failed, using click-to-place fallback:", err);
            placedDoc = await this._placeViaFallbackClick(meta);
          }
        } else {
          placedDoc = await this._placeViaFallbackClick(meta);
        }

        this._removePlacementBanner();

        if (!placedDoc) {
          continuePlacing = false;
          break;
        }

        const rawDoc = Array.isArray(placedDoc) ? placedDoc[0] : placedDoc;
        const regionDoc = rawDoc?.document || rawDoc;
        if (regionDoc) {
          await this._createPairedLightIfNeeded(regionDoc, meta);
          await this._syncTokensInsideRegion(regionDoc, meta);
          if (this._state.postToChat) {
            await postQuickShapeChatCard(meta);
          }
        }

        this.render({ force: false });
        continuePlacing = Boolean(this._state.keepPlacing);
      }
    } finally {
      this._removePlacementBanner();
      this._isPlacing = false;
    }
  }

  _placeViaFallbackClick(meta) {
    return new Promise((resolve) => {
      this._stopFallbackSession();
      this._fallbackSession = new FallbackCanvasPlacementSession(
        async (coords) => {
          this._fallbackSession = null;
          try {
            const snapMode = this._state.shape === "burst" || this._state.shape === "cone"
              ? (CONST?.GRID_SNAPPING_MODES?.VERTEX ?? 0)
              : (CONST?.GRID_SNAPPING_MODES?.CENTER ?? 0);
            const snapped = typeof canvas.grid?.getSnappedPoint === "function"
              ? canvas.grid.getSnappedPoint(coords, { mode: snapMode })
              : coords;

            const shapeData = buildV14Shape(this._state, { origin: snapped, rotation: 0, forInteractivePlace: false });
            const regionData = this._buildRegionPayload(shapeData, meta);
            const created = await canvas.scene.createEmbeddedDocuments("Region", [regionData]);
            resolve(created?.[0] || null);
          } catch (err) {
            console.error("PF2e Awesome GM Utilities | Fallback region placement failed:", err);
            ui.notifications?.error("Could not create Quick Shape region on this scene.");
            resolve(null);
          }
        },
        () => {
          this._fallbackSession = null;
          resolve(null);
        }
      );
      this._fallbackSession.start();
    });
  }

  /**
   * Immediately places the configured shape centered on the currently selected token.
   */
  async placeOnSelectedToken() {
    if (!game.user?.isGM) return;
    if (!canvas?.ready || !canvas?.scene) {
      ui.notifications?.warn("No active scene canvas.");
      return;
    }
    const token = canvas.tokens?.controlled?.[0];
    if (!token) {
      ui.notifications?.warn("Select a token on the canvas first.");
      return;
    }

    const groupId = foundry.utils.randomID();
    const baseName = buildPlacementName(this._state);
    const name = this._state.shape === "emanation"
      ? `${baseName} (${token.name})`
      : baseName;
    const meta = this._buildMetaSnapshot(groupId, name);

    const { gridSize } = getGridMetrics();
    let origin = token.center || {
      x: Number(token.x || 0) + Number(token.w || gridSize) / 2,
      y: Number(token.y || 0) + Number(token.h || gridSize) / 2
    };

    // PF2e Bursts originate at a grid intersection (vertex)
    if (this._state.shape === "burst") {
      origin = {
        x: Math.round(origin.x / gridSize) * gridSize,
        y: Math.round(origin.y / gridSize) * gridSize
      };
    }

    const shapeData = buildV14Shape(this._state, { origin, token, rotation: 0, forInteractivePlace: false });
    const regionData = this._buildRegionPayload(shapeData, meta, { token });

    try {
      const created = await canvas.scene.createEmbeddedDocuments("Region", [regionData]);
      const regionDoc = created?.[0] || null;
      if (regionDoc) {
        await this._createPairedLightIfNeeded(regionDoc, meta, { token });
        await this._syncTokensInsideRegion(regionDoc, meta);
        if (this._state.postToChat) {
          await postQuickShapeChatCard(meta);
        }
        ui.notifications?.info(`Placed ${name}.`);
      }
      this.render({ force: false });
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed to place Quick Shape on token:", err);
      ui.notifications?.error("Failed to place shape on selected token. Check console for details.");
    }
  }

  /**
   * Deletes a single Quick Shape group (Region + paired Light + any tracked conditions).
   */
  async deleteQuickShapeGroup(groupId) {
    const scene = canvas?.scene;
    if (!scene || !groupId) return;

    const item = this._collectSceneQuickShapes().find(i => i.groupId === groupId);
    if (!item) return;

    _deletingGroupIds.add(groupId);
    try {
      if (item.regionId) {
        await cleanupAllConditionsForRegion(scene, item.regionId);
        if (scene.regions?.has(item.regionId)) {
          await scene.deleteEmbeddedDocuments("Region", [item.regionId]);
        }
      }
      if (item.lightId && scene.lights?.has(item.lightId)) {
        await scene.deleteEmbeddedDocuments("AmbientLight", [item.lightId]);
      }
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed to delete Quick Shape group:", err);
    } finally {
      _deletingGroupIds.delete(groupId);
      this.render({ force: false });
    }
  }

  /**
   * Removes ALL Quick Shapes (Regions + paired Darkness/Lights + tracked conditions)
   * placed on the current scene, leaving normal scene regions and map lighting untouched.
   */
  async clearSceneQuickShapes() {
    const scene = canvas?.scene;
    if (!scene) return;

    const items = this._collectSceneQuickShapes();
    if (items.length === 0) {
      ui.notifications?.info("No Quick Shapes on this scene to clear.");
      return;
    }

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
      if (regionIds.length > 0) {
        await scene.deleteEmbeddedDocuments("Region", regionIds);
      }
      if (lightIds.length > 0) {
        await scene.deleteEmbeddedDocuments("AmbientLight", lightIds);
      }
      ui.notifications?.info(`Cleared ${items.length} Quick Shape${items.length === 1 ? "" : "s"} from ${scene.name}.`);
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed to clear Quick Shapes:", err);
    } finally {
      for (const item of items) _deletingGroupIds.delete(item.groupId);
      this.render({ force: false });
    }
  }
}
