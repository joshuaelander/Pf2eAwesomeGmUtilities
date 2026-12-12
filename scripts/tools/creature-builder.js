/**
 * PF2e Awesome GM Utilities - Monster & Hazard Builder
 *
 * Strictly GM-only, zero-idle-hook ApplicationV2 workshop for creating custom PF2e
 * Hazards (Simple/Complex, Environmental, Traps, Haunts) and custom PF2e Monsters/NPCs
 * using official PF2e Remaster GM Core building tables, starter presets, role roadmaps,
 * and a mix-and-match abilities library (curated + lazy-loaded PF2e Bestiary Glossary).
 */

import { MODULE_ID } from "../constants.js";
import { escapeHtml } from "../utils.js";
import {
  CREATURE_TABLES,
  HAZARD_TABLES,
  getCreatureRow,
  getHazardRow,
  getRecommendedProficiency,
  PROFICIENCY_LABELS,
  DAMAGE_TYPES,
  CREATURE_SIZES,
  RARITY_OPTIONS,
  CORE_SKILLS,
  CREATURE_TRAIT_CHIPS,
  HAZARD_TRAIT_CHIPS,
  HAZARD_PRESETS,
  MONSTER_ROLES,
  ABILITY_CATEGORIES,
  CURATED_MONSTER_ABILITIES
} from "./creature-builder-data.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export const CREATURE_BUILDER_ENABLE_SETTING = "enableCreatureBuilder";

export function isCreatureBuilderEnabled() {
  try {
    return Boolean(game.settings?.get(MODULE_ID, CREATURE_BUILDER_ENABLE_SETTING));
  } catch {
    return true;
  }
}

/* ------------------------------------------------------------------------- */
/* Runtime Stylesheet Fallback (Hot-Reload Friendly)                         */
/* ------------------------------------------------------------------------- */

let _stylesheetLoaded = false;
let _stylesheetPromise = null;

function ensureCreatureBuilderStylesheet() {
  if (_stylesheetLoaded) return Promise.resolve();
  if (_stylesheetPromise) return _stylesheetPromise;

  const href = `modules/${MODULE_ID}/styles/creature-builder.css`;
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
/* Lazy Compendium Caches (Zero Startup Overhead)                            */
/* ------------------------------------------------------------------------- */

let _conditionUuidMapPromise = null;
let _glossaryIndexPromise = null;
let _spellIndexPromise = null;

async function getConditionUuidMap() {
  if (_conditionUuidMapPromise) return _conditionUuidMapPromise;
  _conditionUuidMapPromise = (async () => {
    const map = new Map();
    const pack = game.packs?.get("pf2e.conditionitems");
    if (!pack) return map;
    try {
      const index = await pack.getIndex();
      for (const entry of index) {
        if (!entry?.name) continue;
        const uuid = entry.uuid || `Compendium.pf2e.conditionitems.Item.${entry._id}`;
        map.set(entry.name.toLowerCase(), uuid);
      }
    } catch {
      // Fallback to bold plain text
    }
    return map;
  })();
  return _conditionUuidMapPromise;
}

function formatConditionLink(condMap, condName, value = null) {
  const label = value !== null && value !== undefined && value !== "" ? `${condName} ${value}` : condName;
  const uuid = condMap?.get(String(condName || "").toLowerCase());
  if (uuid) return `@UUID[${uuid}]{${label}}`;
  return `<strong>${escapeHtml(label.toLowerCase())}</strong>`;
}

async function getGlossaryAbilitiesIndex() {
  if (_glossaryIndexPromise) return _glossaryIndexPromise;
  _glossaryIndexPromise = (async () => {
    const pack = game.packs?.get("pf2e.bestiary-ability-glossary-srd");
    if (!pack) return [];
    try {
      const index = await pack.getIndex({
        fields: ["type", "system.actionType.value", "system.actions.value", "system.category", "system.traits.value"]
      });
      return Array.from(index)
        .filter((e) => e && e.name)
        .map((e) => {
          const actionType = e.system?.actionType?.value || "passive";
          const actions = e.system?.actions?.value ?? null;
          let costLabel = "Passive";
          if (actionType === "action" && actions) costLabel = `${actions}A`;
          else if (actionType === "reaction") costLabel = "Reaction";
          else if (actionType === "free") costLabel = "Free";
          return {
            id: e._id,
            uuid: e.uuid || `Compendium.pf2e.bestiary-ability-glossary-srd.Item.${e._id}`,
            name: e.name,
            costLabel,
            category: e.system?.category || ""
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch (err) {
      console.warn("PF2e Awesome GM Utilities | Could not load Bestiary Ability Glossary:", err);
      return [];
    }
  })();
  return _glossaryIndexPromise;
}

async function getSpellSrdIndex() {
  if (_spellIndexPromise) return _spellIndexPromise;
  _spellIndexPromise = (async () => {
    const pack = game.packs?.get("pf2e.spells-srd");
    if (!pack) return [];
    try {
      const index = await pack.getIndex({
        fields: [
          "type",
          "system.level.value",
          "system.traits.traditions",
          "system.traditions.value",
          "system.traits.rarity",
          "system.traits.value",
          "system.ritual"
        ]
      });
      return Array.from(index);
    } catch (err) {
      console.warn("PF2e Awesome GM Utilities | Could not load pf2e.spells-srd index:", err);
      return [];
    }
  })();
  return _spellIndexPromise;
}

/* ------------------------------------------------------------------------- */
/* Formatting, Math & Schema Helpers                                         */
/* ------------------------------------------------------------------------- */

function clampInt(val, min, max, fallback) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function parseOptionalInt(val) {
  const s = String(val ?? "").trim();
  if (!s) return null;
  const n = Math.round(Number(s));
  return Number.isFinite(n) ? n : null;
}

function fmtSigned(n) {
  const num = Number(n) || 0;
  return num >= 0 ? `+${num}` : `${num}`;
}

function computeSneakDice(level) {
  const lvl = Number(level) || 0;
  if (lvl <= 1) return "1d4";
  if (lvl <= 4) return "1d6";
  if (lvl <= 8) return "2d6";
  if (lvl <= 12) return "3d6";
  if (lvl <= 16) return "4d6";
  return "5d6";
}

function parseCsvSlugs(raw) {
  return String(raw || "")
    .split(",")
    .map((s) => s.trim().toLowerCase().replace(/\s+/g, "-"))
    .filter(Boolean);
}

function toParagraphHtml(rawText) {
  const text = String(rawText || "").trim();
  if (!text) return "";
  if (/<(p|div|ul|ol|aside|table)\b/i.test(text)) return text;
  return text
    .split(/\n{2,}/)
    .map((block) => `<p>${block.replace(/\n/g, "<br/>")}</p>`)
    .join("");
}

/**
 * Expands hazard template tokens ({save}, {damage}, {cond:Name[:Val]}) into native PF2e enrichers.
 */
function expandHazardTokens(rawText, { saveType, saveDc, damageFormula, damageType, condMap }) {
  let out = String(rawText || "");
  out = out.replace(/\{damage\}/gi, `@Damage[${damageFormula}[${damageType}]]`);
  out = out.replace(/\(\{save\}\)/gi, `(@Check[${saveType}|dc:${saveDc}|basic:true] save)`);
  out = out.replace(/\{save\}/gi, `@Check[${saveType}|dc:${saveDc}]`);
  out = out.replace(/\{cond:([^}:]+)(?::([^}]+))?\}/gi, (_m, name, val) =>
    formatConditionLink(condMap, name.trim(), val !== undefined ? val.trim() : null)
  );
  return out;
}

/**
 * Builds a PF2e v14-safe `melee` embedded Strike item (supports both melee & ranged attacks).
 */
function buildStrikeItem({ name, isRanged, rangeFt, bonus, damage, damageType, traitsRaw, attackEffects = [] }) {
  const traits = parseCsvSlugs(traitsRaw);
  const rangeNum = isRanged ? Math.max(10, clampInt(rangeFt, 10, 500, 60)) : 0;

  // Detect live PF2e schema shape for ranged melee items (range object vs weaponType)
  const meleeFields = CONFIG?.Item?.dataModels?.melee?.schema?.fields || null;
  const hasRangeField = Boolean(meleeFields?.range);
  const hasWeaponTypeField = Boolean(meleeFields?.weaponType);

  if (isRanged && !hasRangeField) {
    const hasRangeTrait = traits.some((t) => t.startsWith("range-"));
    if (!hasRangeTrait) traits.push(`range-increment-${rangeNum}`);
  }

  const rollId = foundry.utils?.randomID?.() || Math.random().toString(36).slice(2, 10);
  const system = {
    action: "strike",
    bonus: { value: Number(bonus) || 0 },
    damageRolls: {
      [rollId]: {
        damage: String(damage || "1d6").trim(),
        damageType: String(damageType || "bludgeoning").toLowerCase(),
        category: null
      }
    },
    attackEffects: { value: Array.isArray(attackEffects) ? [...new Set(attackEffects)] : [] },
    traits: { value: [...new Set(traits)] },
    description: { value: "" }
  };

  if (hasRangeField) {
    system.range = isRanged ? { increment: rangeNum, max: null } : null;
  }
  if (hasWeaponTypeField || !hasRangeField) {
    system.weaponType = { value: isRanged ? "ranged" : "melee" };
  }

  return {
    name: String(name || "Strike").trim(),
    type: "melee",
    system
  };
}

/**
 * Computes default Actor folder options for creation dropdown.
 */
function getActorFolderOptions(selectedId) {
  const folders = Array.from(game.folders?.values?.() || [])
    .filter((f) => f.type === "Actor")
    .sort((a, b) => a.name.localeCompare(b.name));
  return [
    { id: "", label: "Actor Directory (Root)", selected: !selectedId },
    ...folders.map((f) => ({
      id: f.id,
      label: f.name,
      selected: f.id === selectedId
    }))
  ];
}

function getWorldNpcOptions(selectedUuid) {
  const npcs = Array.from(game.actors?.values?.() || [])
    .filter((a) => a && a.type === "npc")
    .sort((a, b) => a.name.localeCompare(b.name));
  return [
    { uuid: "", label: "— Load World Monster —", selected: !selectedUuid },
    ...npcs.map((a) => ({
      uuid: a.uuid,
      label: `${a.name} (Lv ${a.system?.details?.level?.value ?? 0})`,
      selected: a.uuid === selectedUuid
    }))
  ];
}

function getWorldHazardOptions(selectedUuid) {
  const hazards = Array.from(game.actors?.values?.() || [])
    .filter((a) => a && a.type === "hazard")
    .sort((a, b) => a.name.localeCompare(b.name));
  return [
    { uuid: "", label: "— Load World Hazard —", selected: !selectedUuid },
    ...hazards.map((a) => ({
      uuid: a.uuid,
      label: `${a.name} (Lv ${a.system?.details?.level?.value ?? 0})`,
      selected: a.uuid === selectedUuid
    }))
  ];
}

function parseProficiencyFromText(text) {
  const m = String(text || "").toLowerCase().match(/\b(trained|expert|master|legendary)\b/);
  return m ? m[1] : "auto";
}

function parseCheckTag(text, allowedTypes = null) {
  const re = /@Check\[([^\]]+)\]/gi;
  let m;
  while ((m = re.exec(String(text || ""))) !== null) {
    const inner = m[1];
    const parts = inner.split("|").map((p) => p.trim());
    let type = "";
    let dc = null;
    for (const part of parts) {
      if (part.includes(":")) {
        const [k, v] = part.split(":").map((x) => x.trim().toLowerCase());
        if (k === "type") type = v;
        else if (k === "dc") dc = Number(v);
      } else if (!type) {
        type = part.toLowerCase();
      }
    }
    if (type && (!allowedTypes || allowedTypes.includes(type))) {
      return { type, dc: Number.isFinite(dc) ? dc : null };
    }
  }
  return null;
}

function parseDamageTag(text) {
  const m = String(text || "").match(/@Damage\[([^\[\]|]+)(?:\[([^\]]+)\])?/i);
  if (!m) return null;
  const rawFormula = String(m[1] || "").replace(/[()]/g, "").trim();
  const rawTypes = String(m[2] || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const dmgType = rawTypes.find((t) => DAMAGE_TYPES.some((dt) => dt.id === t)) || "";
  return { formula: rawFormula, dmgType };
}

function parseHazardDisableOptions(disableHtml, row) {
  const validSkills = new Set(CORE_SKILLS.map((s) => s.slug));
  const raw = String(disableHtml || "").trim();
  if (!raw) {
    return [{ id: "dis-1", skill: "thievery", tier: "high", prof: "auto", overrideDc: "", note: "" }];
  }

  // Split into individual disable clauses by paragraph, <br>, or "; or "
  const chunks = raw
    .replace(/<\/p>\s*<p[^>]*>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/;\s*or\s+/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .split(/\n+/)
    .map((s) => s.replace(/^\s*(?:or\s+)?/i, "").replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const parsed = [];
  for (const chunk of chunks) {
    if (parsed.length >= 4) break;
    // Try @Check[...] first
    const checkRe = /@Check\[([^\]]+)\](?:\{[^}]*\})?/i;
    const cm = chunk.match(checkRe);
    if (cm) {
      const info = parseCheckTag(cm[0]);
      const skill = info?.type && validSkills.has(info.type) ? info.type : "thievery";
      const dc = info?.dc;
      const tier = Number.isFinite(dc) ? findClosestTier(dc, row.dc, ["low", "high", "extreme"]) : "high";
      let rest = chunk.replace(cm[0], "").trim();
      const profMatch = rest.match(/^\(\s*(trained|expert|master|legendary)\s*\)\s*/i);
      const prof = profMatch ? profMatch[1].toLowerCase() : "auto";
      if (profMatch) rest = rest.slice(profMatch[0].length).trim();
      parsed.push({
        id: `dis-${parsed.length + 1}`,
        skill,
        tier,
        prof,
        overrideDc: Number.isFinite(dc) && dc !== row.dc[tier] ? String(dc) : "",
        note: rest
      });
      continue;
    }

    // Fallback plain text: "DC 20 Thievery (trained) to ..."
    const plain = chunk.match(/\bDC\s*(\d+)\s+([a-z]+)\b\s*(?:\(\s*(trained|expert|master|legendary)\s*\))?\s*(.*)$/i);
    if (plain) {
      const dc = Number(plain[1]);
      const sk = plain[2].toLowerCase();
      const skill = validSkills.has(sk) ? sk : "thievery";
      const tier = Number.isFinite(dc) ? findClosestTier(dc, row.dc, ["low", "high", "extreme"]) : "high";
      const prof = plain[3] ? plain[3].toLowerCase() : "auto";
      parsed.push({
        id: `dis-${parsed.length + 1}`,
        skill,
        tier,
        prof,
        overrideDc: Number.isFinite(dc) && dc !== row.dc[tier] ? String(dc) : "",
        note: String(plain[4] || "").trim()
      });
    }
  }

  if (parsed.length > 0) return parsed;
  return [{
    id: "dis-1",
    skill: "thievery",
    tier: "high",
    prof: "auto",
    overrideDc: "",
    note: stripSimpleHtmlToText(raw)
  }];
}

function createHazardStateFromActor(actor) {
  const src = actor?._source?.system ?? actor?.system ?? {};
  const level = clampInt(src?.details?.level?.value, -1, 20, 1);
  const row = getHazardRow(level);
  const isComplex = Boolean(src?.details?.isComplex);

  const chipSet = new Set(HAZARD_TRAIT_CHIPS);
  const allTraits = Array.isArray(src?.traits?.value) ? src.traits.value.map((t) => String(t).toLowerCase()) : [];
  const traits = allTraits.filter((t) => chipSet.has(t));
  const extraTraits = allTraits.filter((t) => !chipSet.has(t)).join(", ");

  const hpMax = Number(src?.attributes?.hp?.max ?? 0);
  const hasPhysicalBody = hpMax > 0;
  const acVal = Number(src?.attributes?.ac?.value ?? row.ac.high);
  const hardnessVal = Number(src?.attributes?.hardness ?? row.hardness);
  const fortVal = Number(src?.saves?.fortitude?.value ?? row.save.high);
  const refVal = Number(src?.saves?.reflex?.value ?? row.save.low);

  const acTier = findClosestTier(acVal, row.ac, ["low", "high", "extreme"]);
  const fortTier = findClosestTier(fortVal, row.save, ["low", "high", "extreme"]);
  const refTier = findClosestTier(refVal, row.save, ["low", "high", "extreme"]);

  const stealthRaw = src?.attributes?.stealth?.value;
  const autoDetected = stealthRaw === null || stealthRaw === undefined || stealthRaw === "";
  const stealthDc = autoDetected ? row.dc.high : Number(stealthRaw) + 10;
  const stealthTier = findClosestTier(stealthDc, row.dc, ["low", "high", "extreme"]);
  const stealthProf = autoDetected ? "auto" : parseProficiencyFromText(src?.attributes?.stealth?.details);

  const disableOptions = parseHazardDisableOptions(src?.details?.disable, row);

  // Inspect primary Trigger reaction action item
  const triggerItem = actor.items.find((i) => i.type === "action" && (i._source?.system ?? i.system)?.actionType?.value === "reaction")
    || actor.items.find((i) => i.type === "action")
    || null;
  let triggerName = triggerItem?.name || "Trigger";
  let triggerText = "";
  let effectText = "";
  const rawTrigDesc = String((triggerItem?._source?.system ?? triggerItem?.system)?.description?.value || "");
  if (rawTrigDesc) {
    const plainTrig = stripSimpleHtmlToText(rawTrigDesc);
    const teMatch = plainTrig.match(/Trigger\s*:?\s*([\s\S]*?)(?:\bEffect\s*:?\s*([\s\S]*))$/i);
    if (teMatch) {
      triggerText = teMatch[1].replace(/[;\s]+$/, "").trim();
      effectText = (teMatch[2] || "").trim();
    } else {
      effectText = plainTrig;
    }
  }

  // Inspect primary Attack Strike (melee item)
  const strikeItem = actor.items.find((i) => i.type === "melee") || null;
  let attackName = "Hazard Strike";
  let attackIsRanged = false;
  let attackRangeFt = 60;
  let overrideAtk = "";
  let strikeDmgFormula = "";
  let strikeDmgType = "";
  if (strikeItem) {
    const sSrc = strikeItem._source?.system ?? strikeItem.system ?? {};
    attackName = strikeItem.name || "Hazard Strike";
    const sTraits = Array.isArray(sSrc?.traits?.value) ? sSrc.traits.value : [];
    const rTrait = sTraits.find((t) => /^range(?:-increment)?-\d+$/i.test(String(t)));
    const rFromTrait = rTrait ? Number(String(rTrait).match(/(\d+)/)?.[1]) : 0;
    const rFromObj = Number(sSrc?.range?.increment || sSrc?.range?.max || 0);
    attackIsRanged = sSrc?.weaponType?.value === "ranged" || rFromObj > 0 || rFromTrait > 0;
    attackRangeFt = rFromObj || rFromTrait || 60;
    const atkBonus = Number(sSrc?.bonus?.value);
    const atkTable = isComplex ? row.complexAtk : row.simpleAtk;
    if (Number.isFinite(atkBonus)) {
      const closestAtkTier = findClosestTier(atkBonus, atkTable, ["low", "high", "extreme"]);
      if (atkBonus !== atkTable[closestAtkTier]) overrideAtk = String(atkBonus);
    }
    const firstRoll = Object.values(sSrc?.damageRolls || {})[0];
    if (firstRoll?.damage) strikeDmgFormula = String(firstRoll.damage).trim();
    if (firstRoll?.damageType) strikeDmgType = String(firstRoll.damageType).toLowerCase();
  }

  // Detect save & damage from Trigger Effect and Routine
  const routineText = stripSimpleHtmlToText(src?.details?.routine || "");
  const trigSave = parseCheckTag(effectText, ["fortitude", "reflex", "will"]);
  const trigDmg = parseDamageTag(effectText);
  const routSave = parseCheckTag(routineText, ["fortitude", "reflex", "will"]);
  const routDmg = parseDamageTag(routineText);

  const hasSaveInText = Boolean(trigSave || routSave);
  const offenseMode = strikeItem
    ? (hasSaveInText ? "both" : "attack")
    : "save";

  const saveType = trigSave?.type || routSave?.type || "reflex";
  const saveDcVal = trigSave?.dc ?? routSave?.dc ?? row.saveDc.high;
  const saveDcTier = findClosestTier(saveDcVal, row.saveDc, ["low", "high", "extreme"]);

  const dmgTable = isComplex ? row.complexDmg : row.simpleDmg;
  const primaryFormula = strikeDmgFormula || trigDmg?.formula || routDmg?.formula || "";
  const dmgTier = primaryFormula ? findClosestDamageTier(primaryFormula, { ...dmgTable, moderate: dmgTable.high }) : "high";
  const safeDmgTier = ["low", "high", "extreme"].includes(dmgTier) ? dmgTier : "high";
  const damageType = DAMAGE_TYPES.some((dt) => dt.id === (strikeDmgType || trigDmg?.dmgType || routDmg?.dmgType))
    ? (strikeDmgType || trigDmg?.dmgType || routDmg?.dmgType)
    : "bludgeoning";

  // Routine custom offense if Routine uses a different save or damage type/DC
  const routineCustomOffense = Boolean(
    isComplex && (
      (routSave && trigSave && (routSave.type !== trigSave.type || (routSave.dc && trigSave.dc && routSave.dc !== trigSave.dc)))
      || (routDmg && trigDmg && routDmg.dmgType && trigDmg.dmgType && routDmg.dmgType !== trigDmg.dmgType)
    )
  );
  const routineSaveType = routSave?.type || saveType;
  const routineSaveDcVal = routSave?.dc ?? saveDcVal;
  const routineSaveDcTier = findClosestTier(routineSaveDcVal, row.saveDc, ["low", "high", "extreme"]);
  const routineDamageType = DAMAGE_TYPES.some((dt) => dt.id === routDmg?.dmgType) ? routDmg.dmgType : damageType;
  const routineDmgFormula = routDmg?.formula || "";
  const routineDmgTierRaw = routineDmgFormula ? findClosestDamageTier(routineDmgFormula, { ...row.complexDmg, moderate: row.complexDmg.high }) : "high";
  const routineDmgTier = ["low", "high", "extreme"].includes(routineDmgTierRaw) ? routineDmgTierRaw : "high";

  const state = createHazardStateFromPreset("custom-hazard", level);
  return Object.assign(state, {
    presetId: "",
    name: actor.name || "Custom Hazard",
    level,
    rarity: src?.traits?.rarity || "common",
    isComplex,
    traits,
    extraTraits,
    hasPhysicalBody,
    autoDetected,
    stealthTier,
    stealthProf,
    disableOptions,
    acTier,
    fortTier,
    refTier,
    offenseMode,
    saveType,
    saveDcTier,
    dmgTier: safeDmgTier,
    damageType,
    attackName,
    attackIsRanged,
    attackRangeFt,
    description: stripSimpleHtmlToText(src?.details?.description || ""),
    triggerName,
    triggerText,
    effectText,
    routineText,
    routineCustomOffense,
    routineSaveType,
    routineSaveDcTier,
    routineDmgTier,
    routineDamageType,
    resetText: stripSimpleHtmlToText(src?.details?.reset || ""),
    overrideStealthDc: !autoDetected && stealthDc !== row.dc[stealthTier] ? String(stealthDc) : "",
    overrideAc: hasPhysicalBody && acVal !== row.ac[acTier] ? String(acVal) : "",
    overrideHardness: hasPhysicalBody && hardnessVal !== row.hardness ? String(hardnessVal) : "",
    overrideHp: hasPhysicalBody && hpMax !== row.hp ? String(hpMax) : "",
    overrideFort: hasPhysicalBody && fortVal !== row.save[fortTier] ? String(fortVal) : "",
    overrideRef: hasPhysicalBody && refVal !== row.save[refTier] ? String(refVal) : "",
    overrideAtk,
    overrideSaveDc: Number.isFinite(saveDcVal) && saveDcVal !== row.saveDc[saveDcTier] ? String(saveDcVal) : "",
    overrideDmg: primaryFormula && primaryFormula !== dmgTable[safeDmgTier] ? primaryFormula : "",
    overrideRoutineSaveDc: routineCustomOffense && Number.isFinite(routineSaveDcVal) && routineSaveDcVal !== row.saveDc[routineSaveDcTier] ? String(routineSaveDcVal) : "",
    overrideRoutineDmg: routineCustomOffense && routineDmgFormula && routineDmgFormula !== row.complexDmg[routineDmgTier] ? routineDmgFormula : "",
    existingTriggerItemId: triggerItem?.id || null,
    existingAttackItemId: strikeItem?.id || null,
    preservedImmunities: foundry.utils.deepClone(Array.isArray(src?.attributes?.immunities) ? src.attributes.immunities : []),
    preservedResistances: foundry.utils.deepClone(Array.isArray(src?.attributes?.resistances) ? src.attributes.resistances : []),
    preservedWeaknesses: foundry.utils.deepClone(Array.isArray(src?.attributes?.weaknesses) ? src.attributes.weaknesses : []),
    preservedEmitsSound: src?.attributes?.emitsSound ?? "encounter",
    initialHasPhysicalBody: hasPhysicalBody
  });
}

function findClosestTier(value, tierMap, keys) {
  const num = Number(value);
  if (!Number.isFinite(num) || !tierMap) return keys[Math.floor(keys.length / 2)] || "moderate";
  let bestKey = keys[0];
  let bestDiff = Infinity;
  for (const k of keys) {
    const v = Number(tierMap[k]);
    if (!Number.isFinite(v)) continue;
    const diff = Math.abs(num - v);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestKey = k;
    }
  }
  return bestKey;
}

function estimateDiceAverage(formula) {
  const m = String(formula || "").trim().match(/^(\d+)d(\d+)(?:\s*([+-])\s*(\d+))?$/i);
  if (!m) {
    const n = Number(formula);
    return Number.isFinite(n) ? n : 0;
  }
  const dice = Number(m[1]);
  const faces = Number(m[2]);
  const sign = m[3] === "-" ? -1 : 1;
  const flat = m[4] ? sign * Number(m[4]) : 0;
  return dice * ((faces + 1) / 2) + flat;
}

function findClosestDamageTier(formula, dmgMap) {
  const avg = estimateDiceAverage(formula);
  let bestKey = "moderate";
  let bestDiff = Infinity;
  for (const k of ["low", "moderate", "high", "extreme"]) {
    const diff = Math.abs(avg - estimateDiceAverage(dmgMap[k]));
    if (diff < bestDiff) {
      bestDiff = diff;
      bestKey = k;
    }
  }
  return bestKey;
}

function stripSimpleHtmlToText(html) {
  if (!html) return "";
  return String(html)
    .replace(/<\/p>\s*<p[^>]*>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .trim();
}

function formatActionCostLabel(actionItem) {
  const src = actionItem?._source?.system ?? actionItem?.system ?? {};
  const t = src?.actionType?.value || "passive";
  const n = src?.actions?.value ?? null;
  if (t === "action" && n) return `${n}A`;
  if (t === "reaction") return "Reaction";
  if (t === "free") return "Free";
  return "Passive";
}

/* ------------------------------------------------------------------------- */
/* Default Builder State Factories                                           */
/* ------------------------------------------------------------------------- */

function createHazardStateFromPreset(presetId, level = 1) {
  const preset = HAZARD_PRESETS.find((p) => p.id === presetId) || HAZARD_PRESETS[0];
  const d = preset.defaults;
  const rawDisables = Array.isArray(d.disableOptions) && d.disableOptions.length > 0
    ? d.disableOptions
    : [{ skill: "thievery", tier: "high", prof: "auto", note: "to safely bypass or disable the hazard" }];

  return {
    presetId: preset.id,
    name: d.name,
    level: clampInt(level, -1, 20, 1),
    rarity: "common",
    isComplex: Boolean(d.isComplex),
    traits: [...(d.traits || [])],
    extraTraits: "",
    hasPhysicalBody: Boolean(d.hasPhysicalBody),
    autoDetected: Boolean(d.autoDetected),
    stealthTier: d.stealthTier || "high",
    stealthProf: "auto",
    disableOptions: rawDisables.map((opt, idx) => ({
      id: `dis-${idx + 1}`,
      skill: opt.skill || "thievery",
      tier: opt.tier || "high",
      prof: opt.prof || "auto",
      overrideDc: "",
      note: opt.note || ""
    })),
    acTier: d.acTier || "high",
    fortTier: d.fortTier || "high",
    refTier: d.refTier || "low",
    offenseMode: d.offenseMode || "save", // "save" | "attack" | "both"
    saveType: d.saveType || "reflex",
    saveDcTier: d.saveDcTier || "high",
    dmgTier: d.dmgTier || "high",
    damageType: d.damageType || "bludgeoning",
    attackName: d.attackName || "Hazard Strike",
    attackIsRanged: Boolean(d.attackIsRanged),
    attackRangeFt: 60,
    description: d.description || "",
    triggerName: d.triggerName || "Hazard Trigger",
    triggerText: d.triggerText || "",
    effectText: d.effectText || "",
    routineText: d.routineText || "",
    routineCustomOffense: false,
    routineSaveType: d.routineSaveType || d.saveType || "reflex",
    routineSaveDcTier: d.routineSaveDcTier || d.saveDcTier || "high",
    routineDmgTier: d.routineDmgTier || d.dmgTier || "high",
    routineDamageType: d.routineDamageType || d.damageType || "bludgeoning",
    resetText: d.resetText || "",
    // Optional numeric overrides (blank = auto from GM Core tables)
    overrideStealthDc: "",
    overrideAc: "",
    overrideHardness: "",
    overrideHp: "",
    overrideFort: "",
    overrideRef: "",
    overrideAtk: "",
    overrideSaveDc: "",
    overrideDmg: "",
    overrideRoutineSaveDc: "",
    overrideRoutineDmg: ""
  };
}

function createMonsterStateFromRole(roleId, level = 1) {
  const role = MONSTER_ROLES.find((r) => r.id === roleId) || MONSTER_ROLES[0];
  return {
    roleId: role.id,
    name: `Custom ${role.label}`,
    level: clampInt(level, -1, 24, 1),
    rarity: "common",
    size: "med",
    traits: ["humanoid"],
    extraTraits: "",
    languages: "common",
    vision: "normal", // "normal" | "low-light-vision" | "darkvision" | "greater-darkvision"
    speed: role.speed || 25,
    flySpeed: "",
    swimSpeed: "",
    climbSpeed: "",
    burrowSpeed: "",
    blurb: "",
    publicNotes: "",
    // GM Core tiers
    acTier: role.tiers.ac,
    hpTier: role.tiers.hp,
    percTier: role.tiers.perc,
    fortTier: role.tiers.fort,
    refTier: role.tiers.ref,
    willTier: role.tiers.will,
    dcTier: role.tiers.dc,
    // Ability modifier tiers & optional exact loaded overrides
    abiTiers: { ...role.abilities },
    exactAbilities: null,
    // Optional overrides
    overrideAc: "",
    overrideHp: "",
    overridePerc: "",
    overrideFort: "",
    overrideRef: "",
    overrideWill: "",
    overrideDc: "",
    // Defenses (comma-separated damage types)
    immunities: "",
    resistances: "",
    weaknesses: "",
    existingDefenseMap: null,
    // Skills (array of slugs)
    skills: [...(role.skills || [])],
    skillTier: "high",
    existingSkillMods: null,
    // Preserved non-vision senses & existing abilities (when editing a loaded monster)
    preservedSenses: [],
    existingAbilities: [],
    removedExistingAbilityIds: [],
    hasExistingSpellcasting: false,
    // Strikes
    strikes: (role.defaultStrikes || []).map((s, idx) => ({
      id: `s-${idx + 1}`,
      existingItemId: null,
      name: s.name,
      isRanged: Boolean(s.isRanged),
      rangeFt: s.range || 60,
      dmgType: s.dmgType || "bludgeoning",
      traits: s.traits || "",
      atkTier: s.atkTier || "moderate",
      dmgTier: s.dmgTier || "moderate",
      overrideAtk: null,
      overrideDmg: null,
      attackEffects: []
    })),
    // Selected Abilities
    selectedCuratedIds: [],
    selectedGlossaryUuids: [], // array of { uuid, id, name, costLabel }
    customAbilities: [], // array of { id, name, actionType, actions, category, traits, description }
    // Ability Picker UI filters
    abilityCategory: "suggested",
    abilitySearch: "",
    // Custom Ability Draft
    draftAbilityName: "",
    draftAbilityCost: "2", // "1"|"2"|"3"|"reaction"|"free"|"passive"
    draftAbilityCategory: "offensive",
    draftAbilityBasicSave: true,
    draftAbilityDmgType: "bludgeoning",
    draftAbilityDesc: "",
    // Optional Spellcasting
    enableSpellcasting: Boolean(role.spellcasting),
    spellTradition: "arcane",
    spellCastingType: "prepared", // "prepared" | "spontaneous" | "innate"
    autoFillSpells: true
  };
}

/* ------------------------------------------------------------------------- */
/* Effective Stat Calculators                                                */
/* ------------------------------------------------------------------------- */

function computeEffectiveHazardStats(h) {
  const row = getHazardRow(h.level);
  const autoProf = getRecommendedProficiency(h.level);
  const stealthDc = parseOptionalInt(h.overrideStealthDc) ?? row.dc[h.stealthTier] ?? row.dc.high;
  const ac = parseOptionalInt(h.overrideAc) ?? row.ac[h.acTier] ?? row.ac.high;
  const fort = parseOptionalInt(h.overrideFort) ?? row.save[h.fortTier] ?? row.save.high;
  const ref = parseOptionalInt(h.overrideRef) ?? row.save[h.refTier] ?? row.save.low;
  const hardness = parseOptionalInt(h.overrideHardness) ?? row.hardness;
  const hp = parseOptionalInt(h.overrideHp) ?? row.hp;
  const bt = Math.floor(hp / 2);

  const atkTable = h.isComplex ? row.complexAtk : row.simpleAtk;
  const dmgTable = h.isComplex ? row.complexDmg : row.simpleDmg;
  const attackBonus = parseOptionalInt(h.overrideAtk) ?? atkTable[h.dmgTier] ?? atkTable.high;
  const saveDc = parseOptionalInt(h.overrideSaveDc) ?? row.saveDc[h.saveDcTier] ?? row.saveDc.high;
  const damageFormula = String(h.overrideDmg || "").trim() || dmgTable[h.dmgTier] || dmgTable.high;

  const routineSaveDc = h.routineCustomOffense
    ? (parseOptionalInt(h.overrideRoutineSaveDc) ?? row.saveDc[h.routineSaveDcTier] ?? row.saveDc.high)
    : saveDc;
  const routineDamageFormula = h.routineCustomOffense
    ? (String(h.overrideRoutineDmg || "").trim() || row.complexDmg[h.routineDmgTier] || row.complexDmg.high)
    : damageFormula;
  const routineSaveType = h.routineCustomOffense ? (h.routineSaveType || h.saveType) : h.saveType;
  const routineDamageType = h.routineCustomOffense ? (h.routineDamageType || h.damageType) : h.damageType;

  const stealthProf = h.stealthProf === "auto" ? autoProf : h.stealthProf;
  const disableOptions = (Array.isArray(h.disableOptions) && h.disableOptions.length > 0
    ? h.disableOptions
    : [{ id: "dis-1", skill: "thievery", tier: "high", prof: "auto", overrideDc: "", note: "" }]
  ).map((opt) => {
    const dc = parseOptionalInt(opt.overrideDc) ?? row.dc[opt.tier] ?? row.dc.high;
    const prof = opt.prof === "auto" ? autoProf : opt.prof;
    return {
      ...opt,
      resolvedDc: dc,
      resolvedProf: prof,
      resolvedProfLabel: PROFICIENCY_LABELS[prof] || "Untrained"
    };
  });

  const uniqueDisableDcs = [...new Set(disableOptions.map((d) => d.resolvedDc))];
  const disableSummary = uniqueDisableDcs.map((dc) => `DC ${dc}`).join(" / ");

  return {
    stealthDc,
    stealthMod: stealthDc - 10,
    stealthProf,
    stealthProfLabel: PROFICIENCY_LABELS[stealthProf] || "Untrained",
    disableOptions,
    disableSummary,
    ac,
    fort,
    ref,
    hardness,
    hp,
    bt,
    attackBonus,
    saveDc,
    damageFormula,
    routineSaveDc,
    routineDamageFormula,
    routineSaveType,
    routineDamageType
  };
}

function createMonsterStateFromActor(actor) {
  const src = actor?._source?.system ?? actor?.system ?? {};
  const level = clampInt(src?.details?.level?.value, -1, 24, 1);
  const row = getCreatureRow(level);

  const acVal = Number(src?.attributes?.ac?.value ?? row.ac.moderate);
  const hpVal = Number(src?.attributes?.hp?.max ?? row.hp.moderate);
  const percVal = Number(src?.perception?.mod ?? src?.attributes?.perception?.value ?? row.saves.moderate);
  const fortVal = Number(src?.saves?.fortitude?.value ?? row.saves.moderate);
  const refVal = Number(src?.saves?.reflex?.value ?? row.saves.moderate);
  const willVal = Number(src?.saves?.will?.value ?? row.saves.moderate);

  const spellEntries = actor.items.filter((i) => i.type === "spellcastingEntry");
  const existingSpellDc = spellEntries
    .map((e) => Number((e._source?.system ?? e.system)?.spelldc?.dc))
    .find((n) => Number.isFinite(n) && n > 0);
  const dcVal = existingSpellDc ?? row.dc.moderate;

  const acTier = findClosestTier(acVal, row.ac, ["low", "moderate", "high", "extreme"]);
  const hpTier = findClosestTier(hpVal, row.hp, ["low", "moderate", "high", "extreme"]);
  const percTier = findClosestTier(percVal, row.saves, ["terrible", "low", "moderate", "high", "extreme"]);
  const fortTier = findClosestTier(fortVal, row.saves, ["terrible", "low", "moderate", "high", "extreme"]);
  const refTier = findClosestTier(refVal, row.saves, ["terrible", "low", "moderate", "high", "extreme"]);
  const willTier = findClosestTier(willVal, row.saves, ["terrible", "low", "moderate", "high", "extreme"]);
  const dcTier = findClosestTier(dcVal, row.dc, ["low", "moderate", "high", "extreme"]);

  const abiTiers = {};
  const exactAbilities = {};
  for (const key of ["str", "dex", "con", "int", "wis", "cha"]) {
    const mod = Number(src?.abilities?.[key]?.mod ?? 0);
    abiTiers[key] = findClosestTier(mod, row.ability, ["terrible", "low", "moderate", "high", "extreme"]);
    exactAbilities[key] = mod;
  }

  // Traits split into chip traits vs extraTraits
  const chipSet = new Set(CREATURE_TRAIT_CHIPS);
  const allTraits = Array.isArray(src?.traits?.value) ? src.traits.value.map((t) => String(t).toLowerCase()) : [];
  const traits = allTraits.filter((t) => chipSet.has(t));
  const extraTraits = allTraits.filter((t) => !chipSet.has(t)).join(", ");

  // Vision & preserved extra senses
  const rawSenses = Array.isArray(src?.perception?.senses) ? src.perception.senses : [];
  let vision = "normal";
  const preservedSenses = [];
  for (const s of rawSenses) {
    const st = String(s?.type || "").toLowerCase();
    if (st === "greater-darkvision") vision = "greater-darkvision";
    else if (st === "darkvision" && vision !== "greater-darkvision") vision = "darkvision";
    else if (st === "low-light-vision" && vision === "normal") vision = "low-light-vision";
    else if (st) preservedSenses.push(foundry.utils.deepClone(s));
  }

  // Speeds
  const speed = clampInt(src?.attributes?.speed?.value, 0, 120, 25);
  const otherSpeeds = Array.isArray(src?.attributes?.speed?.otherSpeeds) ? src.attributes.speed.otherSpeeds : [];
  const getOtherSpeed = (type) => {
    const found = otherSpeeds.find((s) => String(s?.type || "").toLowerCase() === type);
    return found?.value ? String(found.value) : "";
  };

  // Languages
  const langArr = Array.isArray(src?.details?.languages?.value) ? src.details.languages.value : [];
  const languages = langArr.join(", ");

  // Defenses (preserve exact existing objects by type so untouched entries keep values & exceptions)
  const rawImm = Array.isArray(src?.attributes?.immunities) ? src.attributes.immunities : [];
  const rawRes = Array.isArray(src?.attributes?.resistances) ? src.attributes.resistances : [];
  const rawWeak = Array.isArray(src?.attributes?.weaknesses) ? src.attributes.weaknesses : [];

  const existingDefenseMap = {
    immunities: new Map(rawImm.filter((x) => x?.type).map((x) => [String(x.type).toLowerCase(), foundry.utils.deepClone(x)])),
    resistances: new Map(rawRes.filter((x) => x?.type).map((x) => [String(x.type).toLowerCase(), foundry.utils.deepClone(x)])),
    weaknesses: new Map(rawWeak.filter((x) => x?.type).map((x) => [String(x.type).toLowerCase(), foundry.utils.deepClone(x)]))
  };

  // Skills
  const existingSkillMods = {};
  const skills = [];
  const rawSkills = src?.skills || {};
  const validSkillSlugs = new Set(CORE_SKILLS.map((s) => s.slug));
  for (const [slug, sData] of Object.entries(rawSkills)) {
    const base = Number(sData?.base);
    if (validSkillSlugs.has(slug) && Number.isFinite(base) && base !== 0) {
      skills.push(slug);
      existingSkillMods[slug] = base;
    }
  }
  const avgSkill = skills.length
    ? Math.round(skills.reduce((sum, sl) => sum + existingSkillMods[sl], 0) / skills.length)
    : row.skill.high;
  const skillTier = findClosestTier(avgSkill, row.skill, ["low", "moderate", "high", "extreme"]);

  // Strikes
  const meleeItems = actor.items.filter((i) => i.type === "melee");
  const strikes = meleeItems.length > 0
    ? meleeItems.slice(0, 4).map((item, idx) => {
        const isrc = item._source?.system ?? item.system ?? {};
        const itemTraits = Array.isArray(isrc?.traits?.value) ? isrc.traits.value : [];
        const rangeTrait = itemTraits.find((t) => /^range(?:-increment)?-\d+$/i.test(String(t)));
        const rangeFromTrait = rangeTrait ? Number(String(rangeTrait).match(/(\d+)/)?.[1]) : 0;
        const rangeFromObj = Number(isrc?.range?.increment || isrc?.range?.max || 0);
        const isRanged = isrc?.weaponType?.value === "ranged" || rangeFromObj > 0 || rangeFromTrait > 0;
        const rangeFt = rangeFromObj || rangeFromTrait || 60;

        const atkBonus = Number(isrc?.bonus?.value ?? row.atk.moderate);
        const atkTier = findClosestTier(atkBonus, row.atk, ["low", "moderate", "high", "extreme"]);

        const dmgEntries = Object.values(isrc?.damageRolls || {});
        const firstRoll = dmgEntries[0] || { damage: row.dmg.moderate, damageType: "bludgeoning" };
        const dmgFormula = String(firstRoll.damage || row.dmg.moderate).trim();
        const dmgType = String(firstRoll.damageType || "bludgeoning").toLowerCase();
        const dmgTier = findClosestDamageTier(dmgFormula, row.dmg);

        const cleanTraits = itemTraits.filter((t) => !/^range-increment-\d+$/i.test(String(t)));

        return {
          id: `s-ex-${idx + 1}`,
          existingItemId: item.id,
          name: item.name || "Strike",
          isRanged,
          rangeFt,
          dmgType: DAMAGE_TYPES.some((dt) => dt.id === dmgType) ? dmgType : "bludgeoning",
          traits: cleanTraits.join(", "),
          atkTier,
          dmgTier,
          overrideAtk: atkBonus !== row.atk[atkTier] ? atkBonus : null,
          overrideDmg: dmgFormula !== row.dmg[dmgTier] ? dmgFormula : null,
          attackEffects: Array.isArray(isrc?.attackEffects?.value) ? [...isrc.attackEffects.value] : []
        };
      })
    : [{
        id: "s-1",
        existingItemId: null,
        name: "Strike",
        isRanged: false,
        rangeFt: 60,
        dmgType: "bludgeoning",
        traits: "",
        atkTier: "moderate",
        dmgTier: "moderate",
        overrideAtk: null,
        overrideDmg: null,
        attackEffects: []
      }];

  // Existing action items (shown as removable chips in Abilities & Traits Kit)
  const existingAbilities = actor.items
    .filter((i) => i.type === "action")
    .map((item) => ({
      id: item.id,
      name: item.name,
      costLabel: formatActionCostLabel(item)
    }));

  const state = createMonsterStateFromRole("custom", level);
  return Object.assign(state, {
    roleId: "custom",
    name: actor.name || "Custom Monster",
    level,
    rarity: src?.traits?.rarity || "common",
    size: src?.traits?.size?.value || "med",
    traits,
    extraTraits,
    languages,
    vision,
    speed,
    flySpeed: getOtherSpeed("fly"),
    swimSpeed: getOtherSpeed("swim"),
    climbSpeed: getOtherSpeed("climb"),
    burrowSpeed: getOtherSpeed("burrow"),
    blurb: String(src?.details?.blurb || ""),
    publicNotes: stripSimpleHtmlToText(src?.details?.publicNotes || ""),
    acTier,
    hpTier,
    percTier,
    fortTier,
    refTier,
    willTier,
    dcTier,
    abiTiers,
    exactAbilities,
    overrideAc: acVal !== row.ac[acTier] ? String(acVal) : "",
    overrideHp: hpVal !== row.hp[hpTier] ? String(hpVal) : "",
    overridePerc: percVal !== row.saves[percTier] ? String(percVal) : "",
    overrideFort: fortVal !== row.saves[fortTier] ? String(fortVal) : "",
    overrideRef: refVal !== row.saves[refTier] ? String(refVal) : "",
    overrideWill: willVal !== row.saves[willTier] ? String(willVal) : "",
    overrideDc: existingSpellDc && dcVal !== row.dc[dcTier] ? String(dcVal) : "",
    immunities: rawImm.map((x) => x?.type).filter(Boolean).join(", "),
    resistances: rawRes.map((x) => x?.type).filter(Boolean).join(", "),
    weaknesses: rawWeak.map((x) => x?.type).filter(Boolean).join(", "),
    existingDefenseMap,
    skills,
    skillTier,
    existingSkillMods,
    preservedSenses,
    existingAbilities,
    removedExistingAbilityIds: [],
    hasExistingSpellcasting: spellEntries.length > 0,
    strikes,
    enableSpellcasting: false
  });
}

function computeEffectiveMonsterStats(m) {
  const row = getCreatureRow(m.level);
  const ac = parseOptionalInt(m.overrideAc) ?? row.ac[m.acTier] ?? row.ac.moderate;
  const hp = parseOptionalInt(m.overrideHp) ?? row.hp[m.hpTier] ?? row.hp.moderate;
  const perc = parseOptionalInt(m.overridePerc) ?? row.saves[m.percTier] ?? row.saves.moderate;
  const fort = parseOptionalInt(m.overrideFort) ?? row.saves[m.fortTier] ?? row.saves.moderate;
  const ref = parseOptionalInt(m.overrideRef) ?? row.saves[m.refTier] ?? row.saves.moderate;
  const will = parseOptionalInt(m.overrideWill) ?? row.saves[m.willTier] ?? row.saves.moderate;
  const dc = parseOptionalInt(m.overrideDc) ?? row.dc[m.dcTier] ?? row.dc.moderate;
  const skillMod = row.skill[m.skillTier] ?? row.skill.high;

  const abilities = {};
  for (const key of ["str", "dex", "con", "int", "wis", "cha"]) {
    if (m.exactAbilities && Number.isFinite(m.exactAbilities[key])) {
      abilities[key] = m.exactAbilities[key];
    } else {
      const tier = m.abiTiers?.[key] || "moderate";
      abilities[key] = row.ability[tier] ?? 0;
    }
  }

  const strikes = (m.strikes || []).map((s) => ({
    ...s,
    resolvedAtk: Number.isFinite(s.overrideAtk) ? s.overrideAtk : (row.atk[s.atkTier] ?? row.atk.moderate),
    resolvedDmg: s.overrideDmg ? s.overrideDmg : (row.dmg[s.dmgTier] ?? row.dmg.moderate)
  }));

  return {
    row,
    ac,
    hp,
    perc,
    fort,
    ref,
    will,
    dc,
    spellAtk: dc - 8,
    skillMod,
    abilities,
    strikes,
    sneakDice: computeSneakDice(m.level),
    areaLimited: row.areaLimited,
    areaUnlimited: row.areaUnlimited,
    resHigh: row.res.high,
    resLow: row.res.low,
    fastHeal: row.fastHeal
  };
}

/* ------------------------------------------------------------------------- */
/* Canvas Click-to-Place Helper (Foundry v14 / PIXI v8 Native)               */
/* ------------------------------------------------------------------------- */

let _activePlacementCleanup = null;

export function cancelActivePlacement() {
  if (typeof _activePlacementCleanup === "function") {
    _activePlacementCleanup();
    _activePlacementCleanup = null;
  }
}

function startTokenCanvasPlacement(actor, { hidden = false } = {}) {
  cancelActivePlacement();

  if (!canvas?.ready || !canvas.scene) {
    ui.notifications?.warn("Open a scene canvas first to place tokens.");
    return;
  }

  const banner = document.createElement("div");
  banner.className = "cb-place-banner";
  banner.innerHTML = `
    <strong>Click map to place ${escapeHtml(actor.name)}</strong>
    <span>(Right-click or ESC to cancel)</span>
  `;
  document.body.appendChild(banner);

  const cleanup = () => {
    window.removeEventListener("pointerdown", onPointerDown, true);
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("contextmenu", onContextMenu, true);
    banner.remove();
    if (_activePlacementCleanup === cleanup) _activePlacementCleanup = null;
  };

  const onKeyDown = (ev) => {
    if (ev.key === "Escape") {
      ev.preventDefault();
      ev.stopPropagation();
      cleanup();
    }
  };

  const onContextMenu = (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    cleanup();
  };

  const onPointerDown = async (ev) => {
    if (ev.button === 2) {
      ev.preventDefault();
      ev.stopPropagation();
      window.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
      }, { capture: true, once: true });
      cleanup();
      return;
    }
    if (ev.button !== 0) return;

    // Ignore clicks on Foundry UI overlays (sidebar, windows, controls, hotbar)
    if (ev.target?.closest?.("#interface, .application, .window-app, #sidebar, #controls, #navigation, #hotbar")) {
      return;
    }

    ev.preventDefault();
    ev.stopPropagation();

    let rawPos = null;
    if (typeof canvas.canvasCoordinatesFromClient === "function") {
      rawPos = canvas.canvasCoordinatesFromClient({ x: ev.clientX, y: ev.clientY });
    } else if (canvas.mousePosition) {
      rawPos = { x: canvas.mousePosition.x, y: canvas.mousePosition.y };
    }
    cleanup();
    if (!rawPos || !Number.isFinite(rawPos.x) || !Number.isFinite(rawPos.y)) return;

    const gridSize = canvas.grid?.size || 100;
    let snapped = null;
    if (typeof canvas.grid?.getTopLeftPoint === "function") {
      snapped = canvas.grid.getTopLeftPoint({ x: rawPos.x, y: rawPos.y });
    }
    if (!snapped || !Number.isFinite(snapped.x) || !Number.isFinite(snapped.y)) {
      snapped = {
        x: Math.floor(rawPos.x / gridSize) * gridSize,
        y: Math.floor(rawPos.y / gridSize) * gridSize
      };
    }

    try {
      const tokenDoc = await actor.getTokenDocument({
        x: Math.round(snapped.x),
        y: Math.round(snapped.y),
        hidden
      });
      await canvas.scene.createEmbeddedDocuments("Token", [tokenDoc.toObject()]);
      ui.notifications?.info(`Placed ${actor.name} on ${canvas.scene.name}.`);
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed to place created token:", err);
      ui.notifications?.error(`Could not place ${actor.name} on the scene.`);
    }
  };

  _activePlacementCleanup = cleanup;
  window.addEventListener("pointerdown", onPointerDown, true);
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("contextmenu", onContextMenu, true);
}

/* ------------------------------------------------------------------------- */
/* Monster & Hazard Builder ApplicationV2                                    */
/* ------------------------------------------------------------------------- */

export class CreatureBuilderApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "pf2e-creature-builder",
    tag: "div",
    classes: ["pf2e-gm-utility", "pf2e-cb-window"],
    window: {
      title: "Monster & Hazard Builder",
      resizable: true,
      minimizable: true
    },
    position: {
      width: 840,
      height: 760
    },
    actions: {
      switchTab: CreatureBuilderApp._onSwitchTab,
      selectHazardPreset: CreatureBuilderApp._onSelectHazardPreset,
      loadSelectedTokenHazard: CreatureBuilderApp._onLoadSelectedTokenHazard,
      clearLoadedHazard: CreatureBuilderApp._onClearLoadedHazard,
      toggleHazardTrait: CreatureBuilderApp._onToggleHazardTrait,
      toggleHazardFlag: CreatureBuilderApp._onToggleHazardFlag,
      setHazardTier: CreatureBuilderApp._onSetHazardTier,
      addHazardDisable: CreatureBuilderApp._onAddHazardDisable,
      removeHazardDisable: CreatureBuilderApp._onRemoveHazardDisable,
      setHazardDisableTier: CreatureBuilderApp._onSetHazardDisableTier,
      resetHazardOverrides: CreatureBuilderApp._onResetHazardOverrides,
      saveOverHazard: CreatureBuilderApp._onSaveOverHazard,
      createHazard: CreatureBuilderApp._onCreateHazard,
      createHazardAndPlace: CreatureBuilderApp._onCreateHazardAndPlace,

      selectMonsterRole: CreatureBuilderApp._onSelectMonsterRole,
      loadSelectedTokenMonster: CreatureBuilderApp._onLoadSelectedTokenMonster,
      clearLoadedMonster: CreatureBuilderApp._onClearLoadedMonster,
      removeExistingAbility: CreatureBuilderApp._onRemoveExistingAbility,
      toggleMonsterTrait: CreatureBuilderApp._onToggleMonsterTrait,
      toggleMonsterSkill: CreatureBuilderApp._onToggleMonsterSkill,
      setMonsterTier: CreatureBuilderApp._onSetMonsterTier,
      setMonsterAbilityCategory: CreatureBuilderApp._onSetMonsterAbilityCategory,
      toggleCuratedAbility: CreatureBuilderApp._onToggleCuratedAbility,
      toggleGlossaryAbility: CreatureBuilderApp._onToggleGlossaryAbility,
      addStrike: CreatureBuilderApp._onAddStrike,
      removeStrike: CreatureBuilderApp._onRemoveStrike,
      addCustomAbility: CreatureBuilderApp._onAddCustomAbility,
      insertAbilityTag: CreatureBuilderApp._onInsertAbilityTag,
      removeCustomAbility: CreatureBuilderApp._onRemoveCustomAbility,
      resetMonsterOverrides: CreatureBuilderApp._onResetMonsterOverrides,
      saveOverMonster: CreatureBuilderApp._onSaveOverMonster,
      createMonster: CreatureBuilderApp._onCreateMonster,
      createMonsterAndPlace: CreatureBuilderApp._onCreateMonsterAndPlace
    }
  };

  static PARTS = {
    main: {
      template: `modules/${MODULE_ID}/templates/creature-builder.hbs`
    }
  };

  constructor(options = {}) {
    super(options);
    this._activeTab = "hazard";
    this._targetFolderId = "";
    this._hazard = createHazardStateFromPreset("falling-wood", 1);
    this._loadedHazard = null;
    this._monster = createMonsterStateFromRole("brute", 1);
    this._loadedMonster = null;
    this._glossaryList = null;
    this._glossaryLoading = false;
    this._savedScrollTop = 0;
    this._savedAbilityScrollTop = 0;
    this._skillsDetailsOpen = false;
    this._customAbilityDetailsOpen = false;
  }

  async openForActor(actor) {
    if (!game.user?.isGM) {
      ui.notifications?.warn("Monster & Hazard Builder is GM-only.");
      return;
    }
    if (!isCreatureBuilderEnabled()) {
      ui.notifications?.warn("Enable 'Monster & Hazard Builder' in Module Settings first.");
      return;
    }
    if (!actor || (actor.type !== "npc" && actor.type !== "hazard")) {
      ui.notifications?.warn("Select or drop a PF2e Monster (NPC) or Hazard actor.");
      return;
    }
    await ensureCreatureBuilderStylesheet();
    if (actor.type === "hazard") {
      this._loadHazardFromActor(actor);
      this._activeTab = "hazard";
    } else {
      this._loadMonsterFromActor(actor);
      this._activeTab = "monster";
    }
    this._savedScrollTop = 0;
    this.render({ force: true });
  }

  _loadHazardFromActor(actor) {
    if (!actor || actor.type !== "hazard") return;
    this._hazard = createHazardStateFromActor(actor);
    this._loadedHazard = {
      uuid: actor.uuid,
      id: actor.id,
      name: actor.name,
      img: actor.img || "systems/pf2e/icons/default-icons/hazard.svg",
      isCompendium: Boolean(actor.pack),
      isToken: Boolean(actor.isToken),
      canSaveOver: !actor.pack,
      sourceLabel: actor.pack
        ? `Compendium (${actor.pack})`
        : (actor.isToken ? "Scene Token Actor" : "World Actor")
    };
  }

  _loadMonsterFromActor(actor) {
    if (!actor || actor.type !== "npc") return;
    this._monster = createMonsterStateFromActor(actor);
    this._loadedMonster = {
      uuid: actor.uuid,
      id: actor.id,
      name: actor.name,
      img: actor.img || "icons/svg/mystery-man.svg",
      isCompendium: Boolean(actor.pack),
      isToken: Boolean(actor.isToken),
      canSaveOver: !actor.pack,
      sourceLabel: actor.pack
        ? `Compendium (${actor.pack})`
        : (actor.isToken ? "Scene Token Actor" : "World Actor")
    };
  }

  render(options = {}, _legacyOptions = {}) {
    if (typeof options === "boolean") options = { force: options };
    this._captureScrollPositions();
    return super.render(options, _legacyOptions);
  }

  async toggle(tab = null) {
    if (!game.user?.isGM) {
      ui.notifications?.warn("Monster & Hazard Builder is GM-only.");
      return;
    }
    if (!isCreatureBuilderEnabled()) {
      ui.notifications?.warn("Enable 'Monster & Hazard Builder' in Module Settings first.");
      return;
    }
    await ensureCreatureBuilderStylesheet();
    if (tab === "hazard" || tab === "monster") {
      this._activeTab = tab;
    }
    if (this.rendered && !tab) {
      this.close();
    } else {
      this.render({ force: true });
    }
  }

  _captureScrollPositions() {
    const root = this.element;
    if (!root) return;
    const body = root.querySelector(".cb-scroll-body");
    if (body) this._savedScrollTop = body.scrollTop;
    const abilityList = root.querySelector(".cb-ability-scroll");
    if (abilityList) this._savedAbilityScrollTop = abilityList.scrollTop;
  }

  _restoreScrollPositions() {
    const root = this.element;
    if (!root) return;
    const body = root.querySelector(".cb-scroll-body");
    if (body && this._savedScrollTop > 0) body.scrollTop = this._savedScrollTop;
    const abilityList = root.querySelector(".cb-ability-scroll");
    if (abilityList && this._savedAbilityScrollTop > 0) abilityList.scrollTop = this._savedAbilityScrollTop;
  }

  async _prepareContext() {
    await ensureCreatureBuilderStylesheet();

    const h = this._hazard;
    const hStats = computeEffectiveHazardStats(h);
    const m = this._monster;
    const mStats = computeEffectiveMonsterStats(m);
    const activeRole = MONSTER_ROLES.find((r) => r.id === m.roleId) || MONSTER_ROLES[0];

    // Hazard context
    const hazardPresets = HAZARD_PRESETS.map((p) => ({
      id: p.id,
      label: p.label,
      shortDesc: p.shortDesc,
      active: p.id === h.presetId
    }));

    const hazardTraitChips = HAZARD_TRAIT_CHIPS.map((t) => ({
      id: t,
      label: t.charAt(0).toUpperCase() + t.slice(1),
      active: h.traits.includes(t)
    }));

    const hazardProfOptions = (current) => {
      const autoLabel = `Auto (${PROFICIENCY_LABELS[getRecommendedProficiency(h.level)]})`;
      return [
        { id: "auto", label: autoLabel, selected: current === "auto" },
        { id: "untrained", label: "Untrained", selected: current === "untrained" },
        { id: "trained", label: "Trained", selected: current === "trained" },
        { id: "expert", label: "Expert", selected: current === "expert" },
        { id: "master", label: "Master", selected: current === "master" },
        { id: "legendary", label: "Legendary", selected: current === "legendary" }
      ];
    };

    const hazardDisableRows = hStats.disableOptions.map((opt, idx) => ({
      ...opt,
      index: idx,
      canRemove: hStats.disableOptions.length > 1,
      skills: CORE_SKILLS.map((s) => ({ ...s, selected: s.slug === opt.skill })),
      profs: hazardProfOptions(opt.prof),
      tiers: [
        { id: "low", label: "Low", active: opt.tier === "low" },
        { id: "high", label: "High", active: opt.tier === "high" },
        { id: "extreme", label: "Extreme", active: opt.tier === "extreme" }
      ]
    }));

    const hazardHasOverrides = Boolean(
      h.overrideStealthDc || h.overrideAc || h.overrideHardness ||
      h.overrideHp || h.overrideFort || h.overrideRef || h.overrideAtk || h.overrideSaveDc || h.overrideDmg ||
      h.overrideRoutineSaveDc || h.overrideRoutineDmg ||
      h.disableOptions.some((d) => String(d.overrideDc || "").trim())
    );

    // Monster context
    const monsterRoles = MONSTER_ROLES.map((r) => ({
      id: r.id,
      label: r.label,
      summary: r.summary,
      active: r.id === m.roleId
    }));

    const monsterTraitChips = CREATURE_TRAIT_CHIPS.map((t) => ({
      id: t,
      label: t.charAt(0).toUpperCase() + t.slice(1),
      active: m.traits.includes(t)
    }));

    const monsterSkills = CORE_SKILLS.map((s) => ({
      ...s,
      active: m.skills.includes(s.slug),
      modLabel: fmtSigned(mStats.skillMod)
    }));

    const abilityModRows = [
      { key: "str", label: "STR" },
      { key: "dex", label: "DEX" },
      { key: "con", label: "CON" },
      { key: "int", label: "INT" },
      { key: "wis", label: "WIS" },
      { key: "cha", label: "CHA" }
    ].map((a) => ({
      ...a,
      tier: m.abiTiers?.[a.key] || "moderate",
      value: fmtSigned(mStats.abilities[a.key]),
      tiers: ["extreme", "high", "moderate", "low", "terrible"].map((t) => ({
        id: t,
        label: t.charAt(0).toUpperCase() + t.slice(1),
        selected: (m.abiTiers?.[a.key] || "moderate") === t
      }))
    }));

    // Build filtered abilities list (Curated OR PF2e Glossary)
    const searchLower = String(m.abilitySearch || "").trim().toLowerCase();
    const isGlossaryMode = m.abilityCategory === "glossary";
    const selectedCuratedSet = new Set(m.selectedCuratedIds);
    const selectedGlossarySet = new Set(m.selectedGlossaryUuids.map((g) => g.uuid));

    let displayedAbilities = [];
    if (isGlossaryMode) {
      const list = Array.isArray(this._glossaryList) ? this._glossaryList : [];
      const filtered = searchLower
        ? list.filter((item) => item.name.toLowerCase().includes(searchLower))
        : list;
      displayedAbilities = filtered.slice(0, 80).map((item) => ({
        isGlossary: true,
        id: item.id,
        uuid: item.uuid,
        name: item.name,
        costLabel: item.costLabel,
        summary: item.category ? `PF2e Glossary (${item.category})` : "Official PF2e Bestiary Ability Glossary",
        selected: selectedGlossarySet.has(item.uuid)
      }));
    } else {
      const suggestedSet = new Set(activeRole.suggestedAbilities || []);
      let pool = CURATED_MONSTER_ABILITIES;
      if (m.abilityCategory === "suggested" && !searchLower) {
        pool = CURATED_MONSTER_ABILITIES.filter(
          (a) => suggestedSet.has(a.id) || (a.roles || []).includes(m.roleId)
        );
      } else if (m.abilityCategory !== "suggested") {
        pool = CURATED_MONSTER_ABILITIES.filter((a) => a.category === m.abilityCategory);
      }
      if (searchLower) {
        pool = CURATED_MONSTER_ABILITIES.filter(
          (a) => a.name.toLowerCase().includes(searchLower) || a.summary.toLowerCase().includes(searchLower)
        );
      }
      displayedAbilities = pool.map((a) => ({
        isGlossary: false,
        id: a.id,
        name: a.name,
        costLabel: a.costLabel,
        summary: a.summary,
        isSuggested: suggestedSet.has(a.id),
        selected: selectedCuratedSet.has(a.id)
      }));
    }

    const existingAbilityChips = (m.existingAbilities || []).map((ea) => ({
      isExisting: true,
      id: ea.id,
      label: `${ea.name} (${ea.costLabel})`
    }));

    const selectedAbilitiesChips = [
      ...existingAbilityChips,
      ...m.selectedCuratedIds
        .map((id) => CURATED_MONSTER_ABILITIES.find((a) => a.id === id))
        .filter(Boolean)
        .map((a) => ({ isCurated: true, id: a.id, label: `${a.name} (${a.costLabel})` })),
      ...m.selectedGlossaryUuids.map((g) => ({
        isGlossary: true,
        id: g.uuid,
        label: `${g.name} (${g.costLabel})`
      })),
      ...m.customAbilities.map((c) => ({
        isCustom: true,
        id: c.id,
        label: `${c.name} (${c.costLabel})`
      }))
    ];

    const monsterHasOverrides = Boolean(
      m.overrideAc || m.overrideHp || m.overridePerc || m.overrideFort ||
      m.overrideRef || m.overrideWill || m.overrideDc || m.exactAbilities ||
      m.existingSkillMods || m.strikes.some((s) => Number.isFinite(s.overrideAtk) || Boolean(s.overrideDmg))
    );

    const strikeRows = mStats.strikes.map((s, idx) => ({
      ...s,
      index: idx,
      canRemove: mStats.strikes.length > 1,
      atkSigned: fmtSigned(s.resolvedAtk),
      damageTypes: DAMAGE_TYPES.map((dt) => ({ ...dt, selected: dt.id === s.dmgType })),
      atkTiers: ["extreme", "high", "moderate", "low"].map((t) => ({
        id: t,
        label: t.charAt(0).toUpperCase() + t.slice(1),
        selected: t === s.atkTier
      })),
      dmgTiers: ["extreme", "high", "moderate", "low"].map((t) => ({
        id: t,
        label: t.charAt(0).toUpperCase() + t.slice(1),
        selected: t === s.dmgTier
      }))
    }));

    const tierButtons3 = (field, current) => [
      { id: "low", label: "Low", field, active: current === "low" },
      { id: "high", label: "High", field, active: current === "high" },
      { id: "extreme", label: "Extreme", field, active: current === "extreme" }
    ];

    const tierButtons4 = (field, current) => [
      { id: "low", label: "Low", field, active: current === "low" },
      { id: "moderate", label: "Mod", field, active: current === "moderate" },
      { id: "high", label: "High", field, active: current === "high" },
      { id: "extreme", label: "Ext", field, active: current === "extreme" }
    ];

    const tierButtons5 = (field, current) => [
      { id: "terrible", label: "Ter", field, active: current === "terrible" },
      { id: "low", label: "Low", field, active: current === "low" },
      { id: "moderate", label: "Mod", field, active: current === "moderate" },
      { id: "high", label: "High", field, active: current === "high" },
      { id: "extreme", label: "Ext", field, active: current === "extreme" }
    ];

    return {
      isHazardTab: this._activeTab === "hazard",
      isMonsterTab: this._activeTab === "monster",
      hasActiveScene: Boolean(canvas?.scene),
      folderOptions: getActorFolderOptions(this._targetFolderId),
      skillsDetailsOpen: this._skillsDetailsOpen,
      customAbilityDetailsOpen: this._customAbilityDetailsOpen,

      // Hazard tab data
      hazard: h,
      loadedHazard: this._loadedHazard,
      isEditingLoadedHazard: Boolean(this._loadedHazard),
      worldHazardOptions: getWorldHazardOptions(this._loadedHazard?.uuid || ""),
      hStats: {
        ...hStats,
        stealthModSigned: fmtSigned(hStats.stealthMod),
        fortSigned: fmtSigned(hStats.fort),
        refSigned: fmtSigned(hStats.ref),
        attackBonusSigned: fmtSigned(hStats.attackBonus)
      },
      hazardPresets,
      hazardTraitChips,
      hazardDisableRows,
      hazardCanAddDisable: hStats.disableOptions.length < 4,
      hazardRarities: RARITY_OPTIONS.map((r) => ({ ...r, selected: r.id === h.rarity })),
      hazardDamageTypes: DAMAGE_TYPES.map((dt) => ({ ...dt, selected: dt.id === h.damageType })),
      hazardRoutineDamageTypes: DAMAGE_TYPES.map((dt) => ({ ...dt, selected: dt.id === h.routineDamageType })),
      hazardStealthProfs: hazardProfOptions(h.stealthProf),
      hazardSaveTypes: [
        { id: "fortitude", label: "Fortitude", selected: h.saveType === "fortitude" },
        { id: "reflex", label: "Reflex", selected: h.saveType === "reflex" },
        { id: "will", label: "Will", selected: h.saveType === "will" }
      ],
      hazardRoutineSaveTypes: [
        { id: "fortitude", label: "Fortitude", selected: h.routineSaveType === "fortitude" },
        { id: "reflex", label: "Reflex", selected: h.routineSaveType === "reflex" },
        { id: "will", label: "Will", selected: h.routineSaveType === "will" }
      ],
      hazardOffenseModes: [
        { id: "save", label: "Saving Throw", selected: h.offenseMode === "save" },
        { id: "attack", label: "Attack Roll", selected: h.offenseMode === "attack" },
        { id: "both", label: "Attack + Save", selected: h.offenseMode === "both" }
      ],
      hazardShowAttack: h.offenseMode === "attack" || h.offenseMode === "both",
      hazardShowSave: h.offenseMode === "save" || h.offenseMode === "both",
      hazardHasOverrides,
      hStealthTiers: tierButtons3("stealthTier", h.stealthTier),
      hAcTiers: tierButtons3("acTier", h.acTier),
      hFortTiers: tierButtons3("fortTier", h.fortTier),
      hRefTiers: tierButtons3("refTier", h.refTier),
      hSaveDcTiers: tierButtons3("saveDcTier", h.saveDcTier),
      hDmgTiers: tierButtons3("dmgTier", h.dmgTier),
      hRoutineSaveDcTiers: tierButtons3("routineSaveDcTier", h.routineSaveDcTier),
      hRoutineDmgTiers: tierButtons3("routineDmgTier", h.routineDmgTier),

      // Monster tab data
      monster: m,
      loadedMonster: this._loadedMonster,
      isEditingLoadedMonster: Boolean(this._loadedMonster),
      worldNpcOptions: getWorldNpcOptions(this._loadedMonster?.uuid || ""),
      activeRoleSummary: activeRole.summary,
      mStats: {
        ...mStats,
        percSigned: fmtSigned(mStats.perc),
        fortSigned: fmtSigned(mStats.fort),
        refSigned: fmtSigned(mStats.ref),
        willSigned: fmtSigned(mStats.will),
        spellAtkSigned: fmtSigned(mStats.spellAtk),
        primaryAtkSigned: fmtSigned(mStats.strikes[0]?.resolvedAtk ?? mStats.row.atk.moderate),
        skillModSigned: fmtSigned(mStats.skillMod),
        maxSpellRank: Math.max(1, Math.min(10, Math.ceil(Math.max(1, m.level) / 2)))
      },
      monsterRoles,
      monsterTraitChips,
      monsterSkills,
      monsterSizes: CREATURE_SIZES.map((s) => ({ ...s, selected: s.id === m.size })),
      monsterRarities: RARITY_OPTIONS.map((r) => ({ ...r, selected: r.id === m.rarity })),
      monsterVisions: [
        { id: "normal", label: "Normal Vision", selected: m.vision === "normal" },
        { id: "low-light-vision", label: "Low-Light Vision", selected: m.vision === "low-light-vision" },
        { id: "darkvision", label: "Darkvision", selected: m.vision === "darkvision" },
        { id: "greater-darkvision", label: "Greater Darkvision", selected: m.vision === "greater-darkvision" }
      ],
      monsterSkillTiers: ["extreme", "high", "moderate", "low"].map((t) => ({
        id: t,
        label: t.charAt(0).toUpperCase() + t.slice(1),
        selected: t === m.skillTier
      })),
      abilityModRows,
      strikeRows,
      abilityCategories: ABILITY_CATEGORIES.map((c) => ({
        ...c,
        active: c.id === m.abilityCategory
      })),
      isGlossaryMode,
      glossaryLoading: this._glossaryLoading,
      glossaryTotalCount: Array.isArray(this._glossaryList) ? this._glossaryList.length : 0,
      displayedAbilities,
      selectedAbilitiesChips,
      selectedAbilityCount: selectedAbilitiesChips.length,
      monsterHasOverrides,
      mAcTiers: tierButtons4("acTier", m.acTier),
      mHpTiers: tierButtons4("hpTier", m.hpTier),
      mPercTiers: tierButtons5("percTier", m.percTier),
      mFortTiers: tierButtons5("fortTier", m.fortTier),
      mRefTiers: tierButtons5("refTier", m.refTier),
      mWillTiers: tierButtons5("willTier", m.willTier),
      mDcTiers: tierButtons4("dcTier", m.dcTier),
      spellTraditions: [
        { id: "arcane", label: "Arcane", selected: m.spellTradition === "arcane" },
        { id: "divine", label: "Divine", selected: m.spellTradition === "divine" },
        { id: "occult", label: "Occult", selected: m.spellTradition === "occult" },
        { id: "primal", label: "Primal", selected: m.spellTradition === "primal" }
      ],
      spellCastingTypes: [
        { id: "prepared", label: "Prepared", selected: m.spellCastingType === "prepared" },
        { id: "spontaneous", label: "Spontaneous", selected: m.spellCastingType === "spontaneous" },
        { id: "innate", label: "Innate", selected: m.spellCastingType === "innate" }
      ],
      draftAbilityCosts: [
        { id: "1", label: "1 Action", selected: m.draftAbilityCost === "1" },
        { id: "2", label: "2 Actions", selected: m.draftAbilityCost === "2" },
        { id: "3", label: "3 Actions", selected: m.draftAbilityCost === "3" },
        { id: "reaction", label: "Reaction", selected: m.draftAbilityCost === "reaction" },
        { id: "free", label: "Free Action", selected: m.draftAbilityCost === "free" },
        { id: "passive", label: "Passive / Aura", selected: m.draftAbilityCost === "passive" }
      ],
      draftAbilityCategories: [
        { id: "offensive", label: "Offensive", selected: m.draftAbilityCategory === "offensive" },
        { id: "defensive", label: "Defensive", selected: m.draftAbilityCategory === "defensive" },
        { id: "interaction", label: "Interaction", selected: m.draftAbilityCategory === "interaction" }
      ],
      draftAbilityDamageTypes: DAMAGE_TYPES.map((dt) => ({
        ...dt,
        selected: dt.id === (m.draftAbilityDmgType || "bludgeoning")
      }))
    };
  }

  _onRender(context, options) {
    super._onRender(context, options);
    this._restoreScrollPositions();
    const root = this.element;
    if (!root) return;

    // Folder selector
    root.querySelector("[data-cb-folder]")?.addEventListener("change", (ev) => {
      this._targetFolderId = ev.currentTarget.value || "";
    });

    // World Hazard quick-load dropdown & drag-and-drop loader
    root.querySelector("[data-cb-load-hazard]")?.addEventListener("change", async (ev) => {
      const uuid = ev.currentTarget.value;
      if (!uuid) return;
      try {
        const doc = await fromUuid(uuid);
        if (doc && doc.type === "hazard") {
          this._loadHazardFromActor(doc);
          this.render({ force: false });
        }
      } catch (err) {
        console.warn("PF2e Awesome GM Utilities | Could not load selected Hazard:", err);
      }
    });

    const hazardDropZone = root.querySelector("[data-cb-hazard-drop]");
    if (hazardDropZone) {
      hazardDropZone.addEventListener("dragover", (ev) => {
        ev.preventDefault();
        hazardDropZone.classList.add("is-dragover");
      });
      hazardDropZone.addEventListener("dragleave", () => {
        hazardDropZone.classList.remove("is-dragover");
      });
      hazardDropZone.addEventListener("drop", async (ev) => {
        ev.preventDefault();
        hazardDropZone.classList.remove("is-dragover");
        let data = null;
        try {
          const raw = ev.dataTransfer?.getData("text/plain");
          if (raw) data = JSON.parse(raw);
        } catch {
          return;
        }
        if (!data?.uuid) return;
        try {
          const doc = await fromUuid(data.uuid);
          const actor = doc?.actor ?? doc;
          if (!actor || actor.type !== "hazard") {
            ui.notifications?.warn("Drop a PF2e Hazard actor here to load it.");
            return;
          }
          this._loadHazardFromActor(actor);
          this.render({ force: false });
          ui.notifications?.info(`Loaded ${actor.name} into Hazard Builder.`);
        } catch (err) {
          console.warn("PF2e Awesome GM Utilities | Failed to load dropped hazard:", err);
          ui.notifications?.error("Could not load dropped hazard.");
        }
      });
    }

    // Hazard text & textarea live bindings (no re-render while typing)
    root.querySelectorAll("[data-cb-hazard-text]").forEach((el) => {
      el.addEventListener("input", (ev) => {
        const key = ev.currentTarget.dataset.cbHazardText;
        this._hazard[key] = ev.currentTarget.value;
      });
    });

    // Hazard per-option Disable fields
    root.querySelectorAll("[data-cb-disable-field]").forEach((el) => {
      const idx = Number(el.dataset.cbDisableIdx);
      const field = el.dataset.cbDisableField;
      if (el.tagName === "INPUT") {
        el.addEventListener("input", (ev) => {
          const opt = this._hazard.disableOptions[idx];
          if (opt) opt[field] = ev.currentTarget.value;
        });
        if (field === "overrideDc") {
          el.addEventListener("change", () => this.render({ force: false }));
        }
      } else {
        el.addEventListener("change", (ev) => {
          const opt = this._hazard.disableOptions[idx];
          if (!opt) return;
          opt[field] = ev.currentTarget.value;
          this.render({ force: false });
        });
      }
    });

    // Preserve <details> open states across re-renders
    root.querySelectorAll("[data-cb-details]").forEach((el) => {
      el.addEventListener("toggle", (ev) => {
        const key = ev.currentTarget.dataset.cbDetails;
        if (key === "skills") this._skillsDetailsOpen = Boolean(ev.currentTarget.open);
        else if (key === "customAbility") this._customAbilityDetailsOpen = Boolean(ev.currentTarget.open);
      });
    });

    // Hazard override & level/select bindings (live state sync on input + re-render on change)
    root.querySelectorAll("[data-cb-hazard-change]").forEach((el) => {
      if (el.tagName === "INPUT" && (el.type === "text" || el.type === "number")) {
        el.addEventListener("input", (ev) => {
          const key = ev.currentTarget.dataset.cbHazardChange;
          if (key !== "level") this._hazard[key] = ev.currentTarget.value;
        });
      }
      el.addEventListener("change", (ev) => {
        const key = ev.currentTarget.dataset.cbHazardChange;
        if (key === "level") {
          this._hazard.level = clampInt(ev.currentTarget.value, -1, 20, 1);
        } else if (ev.currentTarget.type === "checkbox") {
          this._hazard[key] = Boolean(ev.currentTarget.checked);
        } else {
          this._hazard[key] = ev.currentTarget.value;
        }
        this.render({ force: false });
      });
    });

    // Monster text & textarea live bindings (no re-render while typing)
    root.querySelectorAll("[data-cb-monster-text]").forEach((el) => {
      el.addEventListener("input", (ev) => {
        const key = ev.currentTarget.dataset.cbMonsterText;
        this._monster[key] = ev.currentTarget.value;
      });
    });

    // Monster select/checkbox/level/override bindings
    root.querySelectorAll("[data-cb-monster-change]").forEach((el) => {
      if (el.tagName === "INPUT" && (el.type === "text" || el.type === "number")) {
        el.addEventListener("input", (ev) => {
          const key = ev.currentTarget.dataset.cbMonsterChange;
          if (key !== "level" && key !== "speed") this._monster[key] = ev.currentTarget.value;
        });
      }
      el.addEventListener("change", (ev) => {
        const key = ev.currentTarget.dataset.cbMonsterChange;
        if (key === "level") {
          this._monster.level = clampInt(ev.currentTarget.value, -1, 24, 1);
        } else if (key === "speed") {
          this._monster.speed = clampInt(ev.currentTarget.value, 0, 120, 25);
        } else if (ev.currentTarget.type === "checkbox") {
          this._monster[key] = Boolean(ev.currentTarget.checked);
        } else if (key === "skillTier") {
          this._monster.skillTier = ev.currentTarget.value;
          this._monster.existingSkillMods = null;
        } else {
          this._monster[key] = ev.currentTarget.value;
        }
        this.render({ force: false });
      });
    });

    // World NPC quick-load dropdown & drag-and-drop loader
    root.querySelector("[data-cb-load-npc]")?.addEventListener("change", async (ev) => {
      const uuid = ev.currentTarget.value;
      if (!uuid) return;
      try {
        const doc = await fromUuid(uuid);
        if (doc && doc.type === "npc") {
          this._loadMonsterFromActor(doc);
          this.render({ force: false });
        }
      } catch (err) {
        console.warn("PF2e Awesome GM Utilities | Could not load selected NPC:", err);
      }
    });

    const dropZone = root.querySelector("[data-cb-monster-drop]");
    if (dropZone) {
      dropZone.addEventListener("dragover", (ev) => {
        ev.preventDefault();
        dropZone.classList.add("is-dragover");
      });
      dropZone.addEventListener("dragleave", () => {
        dropZone.classList.remove("is-dragover");
      });
      dropZone.addEventListener("drop", async (ev) => {
        ev.preventDefault();
        dropZone.classList.remove("is-dragover");
        let data = null;
        try {
          const raw = ev.dataTransfer?.getData("text/plain");
          if (raw) data = JSON.parse(raw);
        } catch {
          return;
        }
        if (!data?.uuid) return;
        try {
          const doc = await fromUuid(data.uuid);
          const actor = doc?.actor ?? doc;
          if (!actor || actor.type !== "npc") {
            ui.notifications?.warn("Drop a PF2e NPC / Monster actor here to load it.");
            return;
          }
          this._loadMonsterFromActor(actor);
          this.render({ force: false });
          ui.notifications?.info(`Loaded ${actor.name} into Monster Builder.`);
        } catch (err) {
          console.warn("PF2e Awesome GM Utilities | Failed to load dropped actor:", err);
          ui.notifications?.error("Could not load dropped monster.");
        }
      });
    }

    // Monster ability modifier tier selects
    root.querySelectorAll("[data-cb-abi-tier]").forEach((el) => {
      el.addEventListener("change", (ev) => {
        const abiKey = ev.currentTarget.dataset.cbAbiTier;
        this._monster.abiTiers[abiKey] = ev.currentTarget.value;
        if (this._monster.exactAbilities) {
          delete this._monster.exactAbilities[abiKey];
        }
        this.render({ force: false });
      });
    });

    // Monster strike field inputs
    root.querySelectorAll("[data-cb-strike-field]").forEach((el) => {
      const handler = (ev) => {
        const idx = Number(ev.currentTarget.dataset.cbStrikeIdx);
        const field = ev.currentTarget.dataset.cbStrikeField;
        const strike = this._monster.strikes[idx];
        if (!strike) return;
        if (field === "isRanged") {
          strike.isRanged = ev.currentTarget.value === "ranged";
          this.render({ force: false });
        } else if (field === "rangeFt") {
          strike.rangeFt = clampInt(ev.currentTarget.value, 10, 500, 60);
        } else if (field === "atkTier") {
          strike.atkTier = ev.currentTarget.value;
          strike.overrideAtk = null;
          this.render({ force: false });
        } else if (field === "dmgTier") {
          strike.dmgTier = ev.currentTarget.value;
          strike.overrideDmg = null;
          this.render({ force: false });
        } else if (field === "dmgType") {
          strike.dmgType = ev.currentTarget.value;
          this.render({ force: false });
        } else {
          strike[field] = ev.currentTarget.value;
        }
      };
      const isText = el.tagName === "INPUT" && (el.type === "text" || el.type === "number");
      el.addEventListener(isText ? "input" : "change", handler);
    });

    // Ability search input (debounced re-render, keeping input focus & caret)
    const searchInput = root.querySelector("[data-cb-ability-search]");
    if (searchInput) {
      searchInput.addEventListener("input", (ev) => {
        const val = ev.currentTarget.value;
        const selStart = ev.currentTarget.selectionStart ?? val.length;
        this._monster.abilitySearch = val;
        this._savedAbilityScrollTop = 0;
        clearTimeout(this._searchTimer);
        this._searchTimer = setTimeout(async () => {
          await this.render({ force: false });
          const nextInput = this.element?.querySelector("[data-cb-ability-search]");
          if (nextInput) {
            nextInput.focus();
            nextInput.setSelectionRange(selStart, selStart);
          }
        }, 120);
      });
    }
  }

  /* ----------------------------------------------------------------------- */
  /* Action Handlers                                                         */
  /* ----------------------------------------------------------------------- */

  static _onSwitchTab(_event, target) {
    const tab = target.dataset.tab;
    if (tab === "hazard" || tab === "monster") {
      this._activeTab = tab;
      this._savedScrollTop = 0;
      this.render({ force: false });
    }
  }

  static _onLoadSelectedTokenHazard() {
    const controlled = canvas?.tokens?.controlled || [];
    const hazardToken = controlled.find((t) => t?.actor?.type === "hazard");
    if (!hazardToken?.actor) {
      ui.notifications?.warn("Select a Hazard token on the map first.");
      return;
    }
    this._loadHazardFromActor(hazardToken.actor);
    this.render({ force: false });
    ui.notifications?.info(`Loaded ${hazardToken.actor.name} into Hazard Builder.`);
  }

  static _onClearLoadedHazard() {
    const level = this._hazard.level;
    this._loadedHazard = null;
    this._hazard = createHazardStateFromPreset("falling-wood", level);
    this.render({ force: false });
  }

  static _onSelectHazardPreset(_event, target) {
    const presetId = target.dataset.presetId;
    this._loadedHazard = null;
    this._hazard = createHazardStateFromPreset(presetId, this._hazard.level);
    this.render({ force: false });
  }

  static _onToggleHazardTrait(_event, target) {
    const trait = target.dataset.trait;
    if (!trait) return;
    const idx = this._hazard.traits.indexOf(trait);
    if (idx >= 0) this._hazard.traits.splice(idx, 1);
    else this._hazard.traits.push(trait);
    this.render({ force: false });
  }

  static _onToggleHazardFlag(_event, target) {
    const field = target.dataset.field;
    if (!field) return;
    if (field === "isComplex") {
      this._hazard.isComplex = target.dataset.val === "true";
    } else {
      this._hazard[field] = !this._hazard[field];
    }
    this.render({ force: false });
  }

  static _onSetHazardTier(_event, target) {
    const field = target.dataset.field;
    const tier = target.dataset.tier;
    if (field && tier) {
      this._hazard[field] = tier;
      const overrideMap = {
        stealthTier: "overrideStealthDc",
        acTier: "overrideAc",
        fortTier: "overrideFort",
        refTier: "overrideRef",
        saveDcTier: "overrideSaveDc",
        dmgTier: "overrideDmg",
        routineSaveDcTier: "overrideRoutineSaveDc",
        routineDmgTier: "overrideRoutineDmg"
      };
      if (overrideMap[field]) this._hazard[overrideMap[field]] = "";
      this.render({ force: false });
    }
  }

  static _onAddHazardDisable() {
    if (this._hazard.disableOptions.length >= 4) return;
    const used = new Set(this._hazard.disableOptions.map((d) => d.skill));
    const fallbackOrder = ["thievery", "athletics", "survival", "crafting", "arcana", "religion", "occultism", "medicine", "nature"];
    const nextSkill = fallbackOrder.find((s) => !used.has(s)) || "thievery";
    this._hazard.disableOptions.push({
      id: `dis-${Date.now()}`,
      skill: nextSkill,
      tier: "high",
      prof: "auto",
      overrideDc: "",
      note: "to disable or bypass the hazard"
    });
    this.render({ force: false });
  }

  static _onRemoveHazardDisable(_event, target) {
    const idx = Number(target.dataset.disableIdx);
    if (this._hazard.disableOptions.length <= 1 || !Number.isInteger(idx)) return;
    this._hazard.disableOptions.splice(idx, 1);
    this.render({ force: false });
  }

  static _onSetHazardDisableTier(_event, target) {
    const idx = Number(target.dataset.disableIdx);
    const tier = target.dataset.tier;
    const opt = this._hazard.disableOptions[idx];
    if (opt && tier) {
      opt.tier = tier;
      opt.overrideDc = "";
      this.render({ force: false });
    }
  }

  static _onResetHazardOverrides() {
    Object.assign(this._hazard, {
      overrideStealthDc: "",
      overrideAc: "",
      overrideHardness: "",
      overrideHp: "",
      overrideFort: "",
      overrideRef: "",
      overrideAtk: "",
      overrideSaveDc: "",
      overrideDmg: "",
      overrideRoutineSaveDc: "",
      overrideRoutineDmg: ""
    });
    for (const opt of this._hazard.disableOptions) {
      opt.overrideDc = "";
    }
    this.render({ force: false });
  }

  static async _onSaveOverHazard() {
    await this._saveOverLoadedHazard();
  }

  static async _onCreateHazard() {
    await this._createHazardActor({ placeOnScene: false });
  }

  static async _onCreateHazardAndPlace() {
    await this._createHazardActor({ placeOnScene: true });
  }

  static _onLoadSelectedTokenMonster() {
    const controlled = canvas?.tokens?.controlled || [];
    const npcToken = controlled.find((t) => t?.actor?.type === "npc");
    if (!npcToken?.actor) {
      ui.notifications?.warn("Select an NPC / Monster token on the map first.");
      return;
    }
    this._loadMonsterFromActor(npcToken.actor);
    this.render({ force: false });
    ui.notifications?.info(`Loaded ${npcToken.actor.name} into Monster Builder.`);
  }

  static _onClearLoadedMonster() {
    const level = this._monster.level;
    this._loadedMonster = null;
    this._monster = createMonsterStateFromRole("brute", level);
    this.render({ force: false });
  }

  static _onRemoveExistingAbility(_event, target) {
    const id = target.dataset.abilityId;
    if (!id) return;
    this._monster.existingAbilities = (this._monster.existingAbilities || []).filter((a) => a.id !== id);
    if (!this._monster.removedExistingAbilityIds.includes(id)) {
      this._monster.removedExistingAbilityIds.push(id);
    }
    this.render({ force: false });
  }

  static _onSelectMonsterRole(_event, target) {
    const roleId = target.dataset.roleId;
    const role = MONSTER_ROLES.find((r) => r.id === roleId);
    if (!role) return;

    if (this._loadedMonster) {
      // Applying a role roadmap to a loaded monster adjusts its stat tiers cleanly without wiping its identity/existing abilities
      Object.assign(this._monster, {
        roleId: role.id,
        acTier: role.tiers.ac,
        hpTier: role.tiers.hp,
        percTier: role.tiers.perc,
        fortTier: role.tiers.fort,
        refTier: role.tiers.ref,
        willTier: role.tiers.will,
        dcTier: role.tiers.dc,
        abiTiers: { ...role.abilities },
        exactAbilities: null,
        overrideAc: "",
        overrideHp: "",
        overridePerc: "",
        overrideFort: "",
        overrideRef: "",
        overrideWill: "",
        overrideDc: ""
      });
      this.render({ force: false });
      return;
    }

    const prevName = this._monster.name;
    const prevWasDefault = MONSTER_ROLES.some((r) => `Custom ${r.label}` === prevName);
    const prevTraits = [...this._monster.traits];
    const prevSize = this._monster.size;
    const prevSelectedCurated = [...this._monster.selectedCuratedIds];
    const prevSelectedGlossary = [...this._monster.selectedGlossaryUuids];
    const prevCustom = [...this._monster.customAbilities];

    this._monster = createMonsterStateFromRole(roleId, this._monster.level);
    if (!prevWasDefault && prevName.trim()) this._monster.name = prevName;
    this._monster.traits = prevTraits;
    this._monster.size = prevSize;
    this._monster.selectedCuratedIds = prevSelectedCurated;
    this._monster.selectedGlossaryUuids = prevSelectedGlossary;
    this._monster.customAbilities = prevCustom;
    this.render({ force: false });
  }

  static _onToggleMonsterTrait(_event, target) {
    const trait = target.dataset.trait;
    if (!trait) return;
    const idx = this._monster.traits.indexOf(trait);
    if (idx >= 0) this._monster.traits.splice(idx, 1);
    else this._monster.traits.push(trait);
    this.render({ force: false });
  }

  static _onToggleMonsterSkill(_event, target) {
    const slug = target.dataset.skill;
    if (!slug) return;
    const idx = this._monster.skills.indexOf(slug);
    if (idx >= 0) this._monster.skills.splice(idx, 1);
    else this._monster.skills.push(slug);
    this.render({ force: false });
  }

  static _onSetMonsterTier(_event, target) {
    const field = target.dataset.field;
    const tier = target.dataset.tier;
    if (field && tier) {
      this._monster[field] = tier;
      const overrideMap = {
        acTier: "overrideAc",
        hpTier: "overrideHp",
        percTier: "overridePerc",
        fortTier: "overrideFort",
        refTier: "overrideRef",
        willTier: "overrideWill",
        dcTier: "overrideDc"
      };
      if (overrideMap[field]) this._monster[overrideMap[field]] = "";
      this.render({ force: false });
    }
  }

  static async _onSetMonsterAbilityCategory(_event, target) {
    const cat = target.dataset.category;
    if (!cat) return;
    this._monster.abilityCategory = cat;
    this._savedAbilityScrollTop = 0;

    if (cat === "glossary" && !this._glossaryList && !this._glossaryLoading) {
      this._glossaryLoading = true;
      this.render({ force: false });
      this._glossaryList = await getGlossaryAbilitiesIndex();
      this._glossaryLoading = false;
    }
    this.render({ force: false });
  }

  static _onToggleCuratedAbility(_event, target) {
    const id = target.dataset.abilityId;
    if (!id) return;
    const idx = this._monster.selectedCuratedIds.indexOf(id);
    if (idx >= 0) this._monster.selectedCuratedIds.splice(idx, 1);
    else this._monster.selectedCuratedIds.push(id);
    this.render({ force: false });
  }

  static _onToggleGlossaryAbility(_event, target) {
    const uuid = target.dataset.uuid;
    if (!uuid) return;
    const idx = this._monster.selectedGlossaryUuids.findIndex((g) => g.uuid === uuid);
    if (idx >= 0) {
      this._monster.selectedGlossaryUuids.splice(idx, 1);
    } else {
      const entry = (this._glossaryList || []).find((g) => g.uuid === uuid);
      if (entry) {
        this._monster.selectedGlossaryUuids.push({
          uuid: entry.uuid,
          id: entry.id,
          name: entry.name,
          costLabel: entry.costLabel
        });
      }
    }
    this.render({ force: false });
  }

  static _onAddStrike() {
    if (this._monster.strikes.length >= 4) {
      ui.notifications?.warn("Up to 4 strikes can be configured here (add more directly on the NPC sheet).");
      return;
    }
    this._monster.strikes.push({
      id: `s-${Date.now()}`,
      existingItemId: null,
      name: "Secondary Attack",
      isRanged: false,
      rangeFt: 60,
      dmgType: "bludgeoning",
      traits: "agile",
      atkTier: "moderate",
      dmgTier: "low",
      overrideAtk: null,
      overrideDmg: null,
      attackEffects: []
    });
    this.render({ force: false });
  }

  static _onRemoveStrike(_event, target) {
    const idx = Number(target.dataset.strikeIdx);
    if (this._monster.strikes.length <= 1 || !Number.isInteger(idx)) return;
    this._monster.strikes.splice(idx, 1);
    this.render({ force: false });
  }

  static _onInsertAbilityTag(_event, target) {
    const tagKind = target.dataset.tagKind;
    const mStats = computeEffectiveMonsterStats(this._monster);
    const basicSuffix = this._monster.draftAbilityBasicSave ? "|basic:true" : "";
    const dmgType = this._monster.draftAbilityDmgType || "bludgeoning";
    const atkBonus = mStats.strikes[0]?.resolvedAtk ?? mStats.row.atk.moderate;
    const atkSigned = fmtSigned(atkBonus);

    let snippet = "";
    if (tagKind === "fort") snippet = `@Check[fortitude|dc:${mStats.dc}${basicSuffix}]`;
    else if (tagKind === "ref") snippet = `@Check[reflex|dc:${mStats.dc}${basicSuffix}]`;
    else if (tagKind === "will") snippet = `@Check[will|dc:${mStats.dc}${basicSuffix}]`;
    else if (tagKind === "atk") snippet = `[[/r 1d20${atkSigned} # Attack Roll]]`;
    else if (tagKind === "dmg") snippet = `@Damage[${mStats.row.dmg.moderate}[${dmgType}]]`;
    else if (tagKind === "dmgHigh") snippet = `@Damage[${mStats.row.dmg.high}[${dmgType}]]`;
    else if (tagKind === "aoe") snippet = `@Damage[${mStats.areaLimited}[${dmgType}]]`;

    const textarea = this.element?.querySelector('[data-cb-monster-text="draftAbilityDesc"]');
    const current = this._monster.draftAbilityDesc || "";
    const next = current ? `${current} ${snippet}` : snippet;
    this._monster.draftAbilityDesc = next;
    if (textarea) {
      textarea.value = next;
      textarea.focus();
    }
  }

  static _onAddCustomAbility() {
    const name = String(this._monster.draftAbilityName || "").trim();
    const desc = String(this._monster.draftAbilityDesc || "").trim();
    if (!name) {
      ui.notifications?.warn("Enter a name for the custom ability first.");
      return;
    }

    const cost = this._monster.draftAbilityCost || "2";
    let actionType = "action";
    let actions = 2;
    let costLabel = "2A";
    if (cost === "1" || cost === "2" || cost === "3") {
      actionType = "action";
      actions = Number(cost);
      costLabel = `${cost}A`;
    } else if (cost === "reaction") {
      actionType = "reaction";
      actions = null;
      costLabel = "Reaction";
    } else if (cost === "free") {
      actionType = "free";
      actions = null;
      costLabel = "Free";
    } else {
      actionType = "passive";
      actions = null;
      costLabel = "Passive";
    }

    this._monster.customAbilities.push({
      id: `ca-${Date.now()}`,
      name,
      actionType,
      actions,
      costLabel,
      category: this._monster.draftAbilityCategory || "offensive",
      description: desc || "Describe the ability's mechanical effect."
    });
    this._monster.draftAbilityName = "";
    this._monster.draftAbilityDesc = "";
    this.render({ force: false });
  }

  static _onRemoveCustomAbility(_event, target) {
    const id = target.dataset.abilityId;
    this._monster.customAbilities = this._monster.customAbilities.filter((c) => c.id !== id);
    this.render({ force: false });
  }

  static _onResetMonsterOverrides() {
    Object.assign(this._monster, {
      overrideAc: "",
      overrideHp: "",
      overridePerc: "",
      overrideFort: "",
      overrideRef: "",
      overrideWill: "",
      overrideDc: "",
      exactAbilities: null,
      existingSkillMods: null
    });
    for (const s of this._monster.strikes) {
      s.overrideAtk = null;
      s.overrideDmg = null;
    }
    this.render({ force: false });
  }

  static async _onSaveOverMonster() {
    await this._saveOverLoadedMonster();
  }

  static async _onCreateMonster() {
    await this._createMonsterActor({ placeOnScene: false });
  }

  static async _onCreateMonsterAndPlace() {
    await this._createMonsterActor({ placeOnScene: true });
  }

  /* ----------------------------------------------------------------------- */
  /* Native PF2e Actor Builders                                              */
  /* ----------------------------------------------------------------------- */

  async _buildHazardParts() {
    const h = this._hazard;
    const stats = computeEffectiveHazardStats(h);
    const condMap = await getConditionUuidMap();

    const name = String(h.name || "Custom Hazard").trim();
    const traits = [...new Set([...h.traits, ...parseCsvSlugs(h.extraTraits)])];

    const tokenCtx = {
      saveType: h.saveType,
      saveDc: stats.saveDc,
      damageFormula: stats.damageFormula,
      damageType: h.damageType,
      condMap
    };

    const disableLines = stats.disableOptions.map((opt, idx) => {
      const profTag = opt.resolvedProf !== "untrained" ? ` (${opt.resolvedProf})` : "";
      const prefix = idx > 0 ? "<strong>or</strong> " : "";
      const noteText = String(opt.note || "").trim();
      return `<p>${prefix}@Check[${opt.skill}|dc:${opt.resolvedDc}]${profTag}${noteText ? ` ${escapeHtml(noteText)}` : ""}</p>`;
    });
    const disableHtml = disableLines.join("");

    const routineTokenCtx = {
      saveType: stats.routineSaveType,
      saveDc: stats.routineSaveDc,
      damageFormula: stats.routineDamageFormula,
      damageType: stats.routineDamageType,
      condMap
    };

    const descriptionHtml = toParagraphHtml(expandHazardTokens(h.description, tokenCtx));
    const routineHtml = h.isComplex ? toParagraphHtml(expandHazardTokens(h.routineText, routineTokenCtx)) : "";
    const resetHtml = toParagraphHtml(expandHazardTokens(h.resetText, tokenCtx));

    const triggerPart = String(h.triggerText || "").trim();
    const effectPart = expandHazardTokens(h.effectText, tokenCtx).trim();
    const actionDescHtml = [
      triggerPart ? `<p><strong>Trigger</strong> ${escapeHtml(triggerPart)}</p>` : "",
      effectPart ? `<p><strong>Effect</strong> ${effectPart}</p>` : ""
    ].filter(Boolean).join("");

    const triggerItem = (h.triggerName || actionDescHtml)
      ? {
          name: String(h.triggerName || "Trigger").trim(),
          type: "action",
          system: {
            actionType: { value: "reaction" },
            actions: { value: null },
            category: "offensive",
            traits: { value: [] },
            description: { value: actionDescHtml || "<p>Hazard activates.</p>" }
          }
        }
      : null;

    const strikeItem = (h.offenseMode === "attack" || h.offenseMode === "both")
      ? buildStrikeItem({
          name: h.attackName || "Hazard Strike",
          isRanged: Boolean(h.attackIsRanged),
          rangeFt: h.attackRangeFt || 60,
          bonus: stats.attackBonus,
          damage: stats.damageFormula,
          damageType: h.damageType,
          traitsRaw: ""
        })
      : null;

    const stealthDetails = h.autoDetected
      ? "<p>Obvious (auto-detected)</p>"
      : (stats.stealthProf !== "untrained" ? `<p>(${stats.stealthProf})</p>` : "");

    // Preserve loaded defenses unless physical-body toggle changed
    const keepPreservedImm = Boolean(this._loadedHazard && h.hasPhysicalBody === h.initialHasPhysicalBody);
    const immunities = keepPreservedImm
      ? foundry.utils.deepClone(h.preservedImmunities || [])
      : (h.hasPhysicalBody ? [{ type: "critical-hits" }, { type: "precision" }] : []);
    const resistances = this._loadedHazard ? foundry.utils.deepClone(h.preservedResistances || []) : [];
    const weaknesses = this._loadedHazard ? foundry.utils.deepClone(h.preservedWeaknesses || []) : [];

    const systemData = {
      attributes: {
        ac: { value: h.hasPhysicalBody ? stats.ac : 10 },
        hp: h.hasPhysicalBody
          ? { value: stats.hp, max: stats.hp, temp: 0, details: "" }
          : { value: 0, max: 0, temp: 0, details: "" },
        hardness: h.hasPhysicalBody ? stats.hardness : 0,
        stealth: {
          value: h.autoDetected ? null : stats.stealthMod,
          details: stealthDetails
        },
        emitsSound: h.preservedEmitsSound ?? "encounter",
        immunities,
        resistances,
        weaknesses
      },
      details: {
        isComplex: Boolean(h.isComplex),
        level: { value: h.level },
        description: descriptionHtml,
        disable: disableHtml,
        routine: routineHtml,
        reset: resetHtml
      },
      saves: {
        fortitude: { value: h.hasPhysicalBody ? stats.fort : 0 },
        reflex: { value: h.hasPhysicalBody ? stats.ref : 0 },
        will: { value: 0 }
      },
      traits: {
        rarity: h.rarity || "common",
        size: { value: "med" },
        value: traits
      }
    };

    return { name, stats, systemData, triggerItem, strikeItem };
  }

  async _saveOverLoadedHazard() {
    if (!this._loadedHazard?.canSaveOver) {
      ui.notifications?.warn("Compendium hazards cannot be overwritten directly. Use 'Create New Copy' instead.");
      return;
    }

    const targetActor = await fromUuid(this._loadedHazard.uuid).catch(() => null);
    if (!targetActor || targetActor.type !== "hazard") {
      ui.notifications?.error("Could not find the original hazard actor to update.");
      return;
    }

    const h = this._hazard;
    const { name, stats, systemData, triggerItem, strikeItem } = await this._buildHazardParts();

    try {
      const targetMaxHp = h.hasPhysicalBody ? stats.hp : 0;
      const prevMax = Number(targetActor.system?.attributes?.hp?.max ?? targetMaxHp);
      const prevVal = Number(targetActor.system?.attributes?.hp?.value ?? prevMax);
      const wasFullHp = prevVal >= prevMax;
      const nextCurHp = h.hasPhysicalBody
        ? (wasFullHp ? targetMaxHp : Math.max(0, Math.min(targetMaxHp, prevVal)))
        : 0;

      await targetActor.update({
        name,
        "system.attributes.ac.value": systemData.attributes.ac.value,
        "system.attributes.hp.max": targetMaxHp,
        "system.attributes.hp.value": Math.min(prevMax, nextCurHp),
        "system.attributes.hardness": systemData.attributes.hardness,
        "system.attributes.stealth": systemData.attributes.stealth,
        "system.attributes.immunities": systemData.attributes.immunities,
        "system.attributes.resistances": systemData.attributes.resistances,
        "system.attributes.weaknesses": systemData.attributes.weaknesses,
        "system.details": systemData.details,
        "system.saves.fortitude.value": systemData.saves.fortitude.value,
        "system.saves.reflex.value": systemData.saves.reflex.value,
        "system.traits": systemData.traits
      });

      if (Number(targetActor.system?.attributes?.hp?.value) !== nextCurHp) {
        await targetActor.update({ "system.attributes.hp.value": nextCurHp });
      }

      const updates = [];
      const creates = [];
      const deletes = [];

      if (triggerItem) {
        if (h.existingTriggerItemId && targetActor.items.has(h.existingTriggerItemId)) {
          updates.push({
            _id: h.existingTriggerItemId,
            name: triggerItem.name,
            "system.description.value": triggerItem.system.description.value
          });
        } else {
          creates.push(triggerItem);
        }
      }

      if (strikeItem) {
        if (h.existingAttackItemId && targetActor.items.has(h.existingAttackItemId)) {
          updates.push({
            _id: h.existingAttackItemId,
            name: strikeItem.name,
            system: strikeItem.system
          });
        } else {
          creates.push(strikeItem);
        }
      } else if (h.existingAttackItemId && targetActor.items.has(h.existingAttackItemId)) {
        deletes.push(h.existingAttackItemId);
      }

      if (deletes.length > 0) await targetActor.deleteEmbeddedDocuments("Item", deletes);
      if (updates.length > 0) await targetActor.updateEmbeddedDocuments("Item", updates);
      if (creates.length > 0) await targetActor.createEmbeddedDocuments("Item", creates);

      this._loadHazardFromActor(targetActor);
      this.render({ force: false });

      ui.notifications?.info(`Saved changes to ${targetActor.name} (Level ${h.level}).`);
      targetActor.sheet?.render(true);
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed to update Hazard actor:", err);
      ui.notifications?.error("Could not save changes to hazard. Check the console for details.");
    }
  }

  async _createHazardActor({ placeOnScene = false } = {}) {
    const h = this._hazard;
    const { name, systemData, triggerItem, strikeItem } = await this._buildHazardParts();

    let actorData = null;

    if (this._loadedHazard?.uuid) {
      const sourceActor = await fromUuid(this._loadedHazard.uuid).catch(() => null);
      if (sourceActor && sourceActor.type === "hazard") {
        const cloned = sourceActor.toObject();
        delete cloned._id;
        if (cloned._stats) delete cloned._stats.compendiumSource;
        cloned.name = name;
        cloned.folder = this._targetFolderId || null;
        if (cloned.prototypeToken) {
          cloned.prototypeToken.name = name;
        }
        cloned.system = foundry.utils.mergeObject(cloned.system || {}, systemData, { inplace: false, overwrite: true });
        cloned.system.attributes.stealth = systemData.attributes.stealth;
        cloned.system.attributes.immunities = systemData.attributes.immunities;
        cloned.system.attributes.resistances = systemData.attributes.resistances;
        cloned.system.attributes.weaknesses = systemData.attributes.weaknesses;
        cloned.system.traits = systemData.traits;

        // Keep any extra embedded items while replacing the edited primary trigger & strike
        const preservedItems = (cloned.items || []).filter((it) => {
          if (h.existingTriggerItemId && it._id === h.existingTriggerItemId) return false;
          if (h.existingAttackItemId && it._id === h.existingAttackItemId) return false;
          return true;
        });
        cloned.items = [
          ...preservedItems,
          ...(triggerItem ? [triggerItem] : []),
          ...(strikeItem ? [strikeItem] : [])
        ];
        actorData = cloned;
      }
    }

    if (!actorData) {
      actorData = {
        name,
        type: "hazard",
        folder: this._targetFolderId || null,
        system: systemData,
        items: [
          ...(triggerItem ? [triggerItem] : []),
          ...(strikeItem ? [strikeItem] : [])
        ]
      };
    }

    try {
      const created = await Actor.create(actorData, { renderSheet: !placeOnScene });
      if (!created) return;
      ui.notifications?.info(`Created PF2e Hazard: ${created.name} (Level ${h.level}).`);
      if (placeOnScene) {
        this.minimize?.();
        startTokenCanvasPlacement(created, { hidden: true });
      }
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed to create Hazard actor:", err);
      ui.notifications?.error("Could not create Hazard actor. Check the console for details.");
    }
  }

  async _buildMonsterParts() {
    const m = this._monster;
    const stats = computeEffectiveMonsterStats(m);
    const condMap = await getConditionUuidMap();
    const cond = (name, val = null) => formatConditionLink(condMap, name, val);

    const name = String(m.name || "Custom Monster").trim();
    const traits = [...new Set([...m.traits, ...parseCsvSlugs(m.extraTraits)])];
    const languages = parseCsvSlugs(m.languages);

    // Senses (vision + preserved non-vision senses + any selected sense abilities)
    const senses = [];
    if (m.vision && m.vision !== "normal") {
      senses.push({ type: m.vision });
    }
    for (const ps of m.preservedSenses || []) {
      const st = String(ps?.type || "").toLowerCase();
      if (st && !senses.some((s) => s.type === st)) {
        senses.push(foundry.utils.deepClone(ps));
      }
    }

    const selectedCurated = m.selectedCuratedIds
      .map((id) => CURATED_MONSTER_ABILITIES.find((a) => a.id === id))
      .filter(Boolean);

    const strikeEffects = [];
    for (const ab of selectedCurated) {
      if (ab.strikeEffect) strikeEffects.push(ab.strikeEffect);
      if (ab.sense && !senses.some((s) => s.type === ab.sense.type)) {
        senses.push({ ...ab.sense });
      }
    }

    // Other speeds
    const otherSpeeds = [];
    for (const [type, rawVal] of [
      ["fly", m.flySpeed],
      ["swim", m.swimSpeed],
      ["climb", m.climbSpeed],
      ["burrow", m.burrowSpeed]
    ]) {
      const spd = parseOptionalInt(rawVal);
      if (spd && spd > 0) otherSpeeds.push({ type, value: spd });
    }

    // Defenses (preserve exact values & exceptions for existing loaded entries)
    const defMap = m.existingDefenseMap;
    const immunities = parseCsvSlugs(m.immunities).map((type) =>
      defMap?.immunities?.has(type) ? foundry.utils.deepClone(defMap.immunities.get(type)) : { type }
    );
    const resistances = parseCsvSlugs(m.resistances).map((type) =>
      defMap?.resistances?.has(type)
        ? foundry.utils.deepClone(defMap.resistances.get(type))
        : { type, value: stats.resLow, exceptions: [] }
    );
    const weaknesses = parseCsvSlugs(m.weaknesses).map((type) =>
      defMap?.weaknesses?.has(type)
        ? foundry.utils.deepClone(defMap.weaknesses.get(type))
        : { type, value: stats.resLow }
    );

    // Skills (preserve original mod for untouched loaded skills, use GM Core tier for new skills)
    const skillsObj = {};
    for (const slug of m.skills) {
      const preserved = m.existingSkillMods?.[slug];
      skillsObj[slug] = { base: Number.isFinite(preserved) ? preserved : stats.skillMod };
    }

    // 1. Strikes (attach Grab/Knockdown/Push riders to primary melee strike + preserve existing riders)
    let attachedRider = false;
    const strikeItems = [];
    for (const s of stats.strikes) {
      const attachNow = !attachedRider && !s.isRanged && strikeEffects.length > 0;
      if (attachNow) attachedRider = true;
      const mergedEffects = [
        ...(Array.isArray(s.attackEffects) ? s.attackEffects : []),
        ...(attachNow ? strikeEffects : [])
      ];
      strikeItems.push({
        existingItemId: s.existingItemId || null,
        item: buildStrikeItem({
          name: s.name,
          isRanged: Boolean(s.isRanged),
          rangeFt: s.rangeFt,
          bonus: s.resolvedAtk,
          damage: s.resolvedDmg,
          damageType: s.dmgType,
          traitsRaw: s.traits,
          attackEffects: mergedEffects
        })
      });
    }

    // 2. Newly added abilities (Curated + PF2e Glossary + Custom)
    const newAbilityItems = [];
    const abCtx = {
      dc: stats.dc,
      lowDmg: stats.row.dmg.low,
      modDmg: stats.row.dmg.moderate,
      highDmg: stats.row.dmg.high,
      sneakDice: stats.sneakDice,
      areaLimited: stats.areaLimited,
      areaUnlimited: stats.areaUnlimited,
      resHigh: stats.resHigh,
      fastHeal: stats.fastHeal,
      cond
    };

    for (const ab of selectedCurated) {
      newAbilityItems.push({
        name: ab.name,
        type: "action",
        system: {
          actionType: { value: ab.actionType },
          actions: { value: ab.actions },
          category: ab.actionCategory || "offensive",
          traits: { value: [...(ab.traits || [])] },
          description: { value: ab.buildDescription(abCtx) }
        }
      });
    }

    if (m.selectedGlossaryUuids.length > 0) {
      const pack = game.packs?.get("pf2e.bestiary-ability-glossary-srd");
      if (pack) {
        for (const entry of m.selectedGlossaryUuids) {
          try {
            const doc = await pack.getDocument(entry.id);
            if (!doc) continue;
            const obj = doc.toObject();
            delete obj._id;
            newAbilityItems.push(obj);
          } catch (err) {
            console.warn("PF2e Awesome GM Utilities | Failed to load glossary ability:", entry.name, err);
          }
        }
      }
    }

    for (const ca of m.customAbilities) {
      newAbilityItems.push({
        name: ca.name,
        type: "action",
        system: {
          actionType: { value: ca.actionType },
          actions: { value: ca.actions },
          category: ca.category || "offensive",
          traits: { value: [] },
          description: { value: toParagraphHtml(ca.description) }
        }
      });
    }

    const roleObj = MONSTER_ROLES.find((r) => r.id === m.roleId);
    const systemData = {
      abilities: {
        str: { mod: stats.abilities.str },
        dex: { mod: stats.abilities.dex },
        con: { mod: stats.abilities.con },
        int: { mod: stats.abilities.int },
        wis: { mod: stats.abilities.wis },
        cha: { mod: stats.abilities.cha }
      },
      attributes: {
        ac: { value: stats.ac, details: "" },
        hp: { value: stats.hp, max: stats.hp, temp: 0, details: "" },
        speed: { value: clampInt(m.speed, 0, 120, 25), otherSpeeds, details: "" },
        immunities,
        resistances,
        weaknesses
      },
      details: {
        level: { value: m.level },
        blurb: String(m.blurb || "").trim() || (roleObj && roleObj.id !== "custom" ? `Custom ${roleObj.label}` : ""),
        publicNotes: toParagraphHtml(m.publicNotes),
        languages: { value: languages, details: "" }
      },
      perception: {
        mod: stats.perc,
        senses,
        details: ""
      },
      saves: {
        fortitude: { value: stats.fort, saveDetail: "" },
        reflex: { value: stats.ref, saveDetail: "" },
        will: { value: stats.will, saveDetail: "" }
      },
      skills: skillsObj,
      traits: {
        rarity: m.rarity || "common",
        size: { value: m.size || "med" },
        value: traits
      }
    };

    return { name, stats, systemData, strikeItems, newAbilityItems };
  }

  async _saveOverLoadedMonster() {
    if (!this._loadedMonster?.canSaveOver) {
      ui.notifications?.warn("Compendium monsters cannot be overwritten directly. Use 'Create New Copy' instead.");
      return;
    }

    const targetActor = await fromUuid(this._loadedMonster.uuid).catch(() => null);
    if (!targetActor || targetActor.type !== "npc") {
      ui.notifications?.error("Could not find the original monster actor to update.");
      return;
    }

    const m = this._monster;
    const { name, stats, systemData, strikeItems, newAbilityItems } = await this._buildMonsterParts();

    try {
      const prevMax = Number(targetActor.system?.attributes?.hp?.max ?? stats.hp);
      const prevVal = Number(targetActor.system?.attributes?.hp?.value ?? prevMax);
      const wasFullHp = prevVal >= prevMax;
      const nextCurHp = wasFullHp ? stats.hp : Math.max(0, Math.min(stats.hp, prevVal));

      const updateData = {
        name,
        "system.abilities": systemData.abilities,
        "system.attributes.ac.value": systemData.attributes.ac.value,
        "system.attributes.hp.max": stats.hp,
        "system.attributes.hp.value": Math.min(prevMax, nextCurHp),
        "system.attributes.speed": systemData.attributes.speed,
        "system.attributes.immunities": systemData.attributes.immunities,
        "system.attributes.resistances": systemData.attributes.resistances,
        "system.attributes.weaknesses": systemData.attributes.weaknesses,
        "system.details.level.value": systemData.details.level.value,
        "system.details.blurb": systemData.details.blurb,
        "system.details.publicNotes": systemData.details.publicNotes,
        "system.details.languages.value": systemData.details.languages.value,
        "system.perception.mod": systemData.perception.mod,
        "system.perception.senses": systemData.perception.senses,
        "system.saves.fortitude.value": systemData.saves.fortitude.value,
        "system.saves.reflex.value": systemData.saves.reflex.value,
        "system.saves.will.value": systemData.saves.will.value,
        "system.traits": systemData.traits
      };

      // Update & remove unchecked skills cleanly
      const oldSkills = Object.keys(targetActor._source?.system?.skills || {});
      for (const slug of oldSkills) {
        if (!systemData.skills[slug]) {
          updateData[`system.skills.-=${slug}`] = null;
        }
      }
      for (const [slug, skData] of Object.entries(systemData.skills)) {
        updateData[`system.skills.${slug}.base`] = skData.base;
      }

      await targetActor.update(updateData);

      // PF2e clamps hp.value against pre-update max HP during _preUpdate
      if (Number(targetActor.system?.attributes?.hp?.value) !== nextCurHp) {
        await targetActor.update({ "system.attributes.hp.value": nextCurHp });
      }

      // Sync Strikes: delete removed, update existing, create new
      const keptStrikeIds = new Set(strikeItems.map((s) => s.existingItemId).filter(Boolean));
      const deleteIds = [];
      for (const item of targetActor.items) {
        if (item.type === "melee" && !keptStrikeIds.has(item.id)) {
          deleteIds.push(item.id);
        } else if (item.type === "action" && m.removedExistingAbilityIds.includes(item.id)) {
          deleteIds.push(item.id);
        }
      }
      if (deleteIds.length > 0) {
        await targetActor.deleteEmbeddedDocuments("Item", deleteIds);
      }

      const strikeUpdates = [];
      const itemsToCreate = [];
      for (const sEntry of strikeItems) {
        if (sEntry.existingItemId && targetActor.items.has(sEntry.existingItemId)) {
          strikeUpdates.push({
            _id: sEntry.existingItemId,
            name: sEntry.item.name,
            system: sEntry.item.system
          });
        } else {
          itemsToCreate.push(sEntry.item);
        }
      }

      if (strikeUpdates.length > 0) {
        await targetActor.updateEmbeddedDocuments("Item", strikeUpdates);
      }
      if (newAbilityItems.length > 0) {
        itemsToCreate.push(...newAbilityItems);
      }
      if (itemsToCreate.length > 0) {
        await targetActor.createEmbeddedDocuments("Item", itemsToCreate);
      }

      if (m.enableSpellcasting) {
        await this._attachSpellcastingEntry(targetActor, m, stats);
      }

      // Refresh builder state from updated actor so added abilities become existing ones (prevents duplicate adds on re-save)
      this._loadMonsterFromActor(targetActor);
      this.render({ force: false });

      ui.notifications?.info(`Saved changes to ${targetActor.name} (Level ${m.level}).`);
      targetActor.sheet?.render(true);
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed to update Monster actor:", err);
      ui.notifications?.error("Could not save changes to monster. Check the console for details.");
    }
  }

  async _createMonsterActor({ placeOnScene = false } = {}) {
    const m = this._monster;
    const { name, stats, systemData, strikeItems, newAbilityItems } = await this._buildMonsterParts();

    let actorData = null;

    if (this._loadedMonster?.uuid) {
      const sourceActor = await fromUuid(this._loadedMonster.uuid).catch(() => null);
      if (sourceActor && sourceActor.type === "npc") {
        const cloned = sourceActor.toObject();
        delete cloned._id;
        if (cloned._stats) delete cloned._stats.compendiumSource;
        cloned.name = name;
        cloned.folder = this._targetFolderId || null;
        if (cloned.prototypeToken) {
          cloned.prototypeToken.name = name;
        }
        cloned.system = foundry.utils.mergeObject(cloned.system || {}, systemData, { inplace: false, overwrite: true });
        cloned.system.skills = systemData.skills;
        cloned.system.attributes.immunities = systemData.attributes.immunities;
        cloned.system.attributes.resistances = systemData.attributes.resistances;
        cloned.system.attributes.weaknesses = systemData.attributes.weaknesses;
        cloned.system.attributes.speed = systemData.attributes.speed;
        cloned.system.perception.senses = systemData.perception.senses;
        cloned.system.traits = systemData.traits;

        // Keep untouched gear, lore, spellcasting entries, and non-removed action items; replace melee strikes + append new abilities
        const removedSet = new Set(m.removedExistingAbilityIds || []);
        const preservedItems = (cloned.items || []).filter((it) => {
          if (it.type === "melee") return false;
          if (it.type === "action" && removedSet.has(it._id)) return false;
          return true;
        });
        cloned.items = [
          ...preservedItems,
          ...strikeItems.map((s) => s.item),
          ...newAbilityItems
        ];
        actorData = cloned;
      }
    }

    if (!actorData) {
      actorData = {
        name,
        type: "npc",
        folder: this._targetFolderId || null,
        system: systemData,
        items: [
          ...strikeItems.map((s) => s.item),
          ...newAbilityItems
        ]
      };
    }

    try {
      const created = await Actor.create(actorData, { renderSheet: false });
      if (!created) return;

      // Optional Spellcasting Entry + sample spells
      if (m.enableSpellcasting) {
        await this._attachSpellcastingEntry(created, m, stats);
      }

      ui.notifications?.info(`Created PF2e Monster: ${created.name} (Level ${m.level}).`);
      if (placeOnScene) {
        this.minimize?.();
        startTokenCanvasPlacement(created, { hidden: false });
      } else {
        created.sheet?.render(true);
      }
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed to create Monster actor:", err);
      ui.notifications?.error("Could not create Monster actor. Check the console for details.");
    }
  }

  async _attachSpellcastingEntry(actor, m, stats) {
    const tradition = m.spellTradition || "arcane";
    const prepType = m.spellCastingType || "prepared";
    const maxRank = Math.max(1, Math.min(10, Math.ceil(Math.max(1, m.level) / 2)));
    const tradLabel = tradition.charAt(0).toUpperCase() + tradition.slice(1);
    const prepLabel = prepType.charAt(0).toUpperCase() + prepType.slice(1);

    const slots = {
      slot0: { value: 0, max: 0 }
    };
    if (prepType === "prepared" || prepType === "spontaneous") {
      for (let r = 1; r <= maxRank; r++) {
        const count = r === maxRank ? 2 : 3;
        slots[`slot${r}`] = { value: count, max: count };
      }
    }

    const [entry] = await actor.createEmbeddedDocuments("Item", [{
      name: `${tradLabel} ${prepLabel} Spells`,
      type: "spellcastingEntry",
      system: {
        prepared: { value: prepType },
        tradition: { value: tradition },
        spelldc: {
          dc: stats.dc,
          value: stats.spellAtk
        },
        slots
      }
    }]);

    if (!entry || !m.autoFillSpells) return;

    const spellPack = game.packs?.get("pf2e.spells-srd");
    const spellIndex = await getSpellSrdIndex();
    if (!spellPack || !Array.isArray(spellIndex) || spellIndex.length === 0) return;

    const extractTraditions = (s) => {
      const raw = s?.system?.traits?.traditions ?? s?.system?.traditions?.value ?? s?.system?.traditions ?? [];
      const arr = Array.isArray(raw) ? raw : (raw instanceof Set ? Array.from(raw) : []);
      return arr.map((t) => String(t || "").toLowerCase());
    };

    const pickSpellsForRank = (rank, isCantrip, count) => {
      const pool = spellIndex.filter((s) => {
        if (!s || s.type !== "spell") return false;
        if (s.system?.ritual) return false;
        const rarity = String(s.system?.traits?.rarity || "common").toLowerCase();
        if (rarity !== "common") return false;
        const tList = (Array.isArray(s.system?.traits?.value) ? s.system.traits.value : [])
          .map((t) => String(t).toLowerCase());
        if (tList.includes("focus") || tList.includes("ritual")) return false;
        const hasCantrip = tList.includes("cantrip");
        if (isCantrip !== hasCantrip) return false;
        if (!isCantrip && Number(s.system?.level?.value) !== rank) return false;
        const trads = extractTraditions(s);
        return trads.includes(tradition);
      });

      const chosen = [];
      const copy = [...pool];
      for (let i = 0; i < count && copy.length > 0; i++) {
        const idx = Math.floor(Math.random() * copy.length);
        chosen.push(copy.splice(idx, 1)[0]);
      }
      return chosen;
    };

    const picksByRank = new Map();
    picksByRank.set(0, pickSpellsForRank(1, true, 4));
    for (let r = 1; r <= maxRank; r++) {
      const count = prepType === "innate" ? 1 : (r === maxRank ? 2 : (r >= maxRank - 1 ? 3 : 2));
      picksByRank.set(r, pickSpellsForRank(r, false, count));
    }

    const spellPayloads = [];
    const rankList = [];
    for (const [rank, entries] of picksByRank) {
      for (const e of entries) {
        try {
          const doc = await spellPack.getDocument(e._id);
          if (!doc) continue;
          const data = doc.toObject();
          delete data._id;
          data.system = data.system || {};
          data.system.location = { ...(data.system.location || {}), value: entry.id };
          spellPayloads.push(data);
          rankList.push(rank);
        } catch {
          // Skip unreadable spell
        }
      }
    }

    if (!spellPayloads.length) return;
    const createdSpells = await actor.createEmbeddedDocuments("Item", spellPayloads);

    if (prepType === "prepared" && createdSpells.length > 0) {
      const byRank = new Map();
      createdSpells.forEach((sp, i) => {
        const r = rankList[i];
        if (!byRank.has(r)) byRank.set(r, []);
        byRank.get(r).push(sp);
      });
      const cantripCount = (byRank.get(0) || []).length;
      if (cantripCount > 0) {
        await entry.update({
          "system.slots.slot0.max": cantripCount,
          "system.slots.slot0.value": cantripCount
        });
      }
      if (typeof entry.spells?.prepareSpell === "function") {
        for (const [r, spells] of byRank) {
          for (let idx = 0; idx < spells.length; idx++) {
            try {
              await entry.spells.prepareSpell(spells[idx], r, idx);
            } catch {
              // Ignore individual slot error
            }
          }
        }
      } else {
        const slotUpdates = {};
        for (const [r, spells] of byRank) {
          const prepMap = {};
          spells.forEach((sp, idx) => {
            prepMap[String(idx)] = { id: sp.id, expended: false };
          });
          slotUpdates[`system.slots.slot${r}.prepared`] = prepMap;
        }
        await entry.update(slotUpdates);
      }
    }
  }
}
