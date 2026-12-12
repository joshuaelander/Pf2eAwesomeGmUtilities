/**
 * PF2e Awesome GM Utilities - Party-Tailored Loot Generator
 *
 * Strictly GM-only, zero-idle-hook Planning utility that scans party PCs
 * (skills & missing item bonuses, spellcasting traditions, weapon/armor/shield style,
 * crafting/alchemy, darkvision, and already-owned gear) to recommend level-appropriate,
 * non-fundamental PF2e items from `pf2e.equipment-srd` for the GM to curate, reroll,
 * compare against PF2e GM Core Table 10-9 treasure budgets, and output directly into
 * a new or existing PF2e Loot Chest or Merchant Shop actor.
 */

import { MODULE_ID } from "../constants.js";
import { escapeHtml } from "../utils.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export const PARTY_LOOT_ENABLE_SETTING = "enablePartyLoot";

export function isPartyLootEnabled() {
  try {
    return Boolean(game.settings?.get(MODULE_ID, PARTY_LOOT_ENABLE_SETTING));
  } catch {
    return true;
  }
}

/* ------------------------------------------------------------------------- */
/* Runtime Stylesheet Fallback (Hot-Reload Friendly)                         */
/* ------------------------------------------------------------------------- */

let _stylesheetLoaded = false;
let _stylesheetPromise = null;

function ensurePartyLootStylesheet() {
  if (_stylesheetLoaded) return Promise.resolve();
  if (_stylesheetPromise) return _stylesheetPromise;

  const href = `modules/${MODULE_ID}/styles/party-loot.css`;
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
/* PF2e Table 10-9 Party Treasure Budget & Equipment Filtering Catalog       */
/* ------------------------------------------------------------------------- */

/**
 * PF2e Remaster GM Core Table 10-9: Total Treasure Value per Level for a 4-PC party (in gp).
 */
const PF2E_PARTY_TREASURE_GP = {
  1: 175, 2: 300, 3: 500, 4: 850, 5: 1350,
  6: 2000, 7: 2900, 8: 4000, 9: 5700, 10: 8000,
  11: 11500, 12: 16500, 13: 25000, 14: 36500, 15: 54500,
  16: 82500, 17: 128000, 18: 208000, 19: 355000, 20: 490000
};

const BUDGET_SCOPES = [
  { id: "hoard",     label: "Encounter / Boss Hoard (~25% of Level)", factor: 0.25 },
  { id: "half",      label: "Half-Level Adventure Milestone (50%)",    factor: 0.50 },
  { id: "full",      label: "Full Level Budget (100% Table 10-9)",     factor: 1.00 }
];

const LOOT_RARITIES = [
  { id: "common",   label: "Common Only" },
  { id: "uncommon", label: "Up to Uncommon" },
  { id: "rare",     label: "Up to Rare" },
  { id: "all",      label: "Any Rarity" }
];

const LOOT_ITEM_TYPES = new Set(["weapon", "armor", "shield", "equipment", "consumable", "backpack"]);

const PF2E_SKILL_SLUGS = new Set([
  "acrobatics", "arcana", "athletics", "crafting", "deception", "diplomacy",
  "intimidation", "medicine", "nature", "occultism", "performance", "religion",
  "society", "stealth", "survival", "thievery", "perception"
]);

const TRADITION_SLUGS = ["arcane", "divine", "occult", "primal"];

// Official PF2e skill actions -> parent skill slug(s) for detecting skill-action buff items
const SKILL_ACTION_TO_SKILLS = {
  "balance": ["acrobatics"],
  "maneuver-in-flight": ["acrobatics"],
  "squeeze": ["acrobatics"],
  "tumble-through": ["acrobatics"],
  "climb": ["athletics"],
  "disarm": ["athletics"],
  "force-open": ["athletics"],
  "grapple": ["athletics"],
  "high-jump": ["athletics"],
  "long-jump": ["athletics"],
  "reposition": ["athletics"],
  "shove": ["athletics"],
  "swim": ["athletics"],
  "trip": ["athletics"],
  "craft": ["crafting"],
  "repair": ["crafting"],
  "identify-alchemy": ["crafting"],
  "create-a-diversion": ["deception"],
  "feint": ["deception"],
  "impersonate": ["deception"],
  "lie": ["deception"],
  "bon-mot": ["diplomacy"],
  "gather-information": ["diplomacy"],
  "make-an-impression": ["diplomacy"],
  "request": ["diplomacy"],
  "coerce": ["intimidation"],
  "demoralize": ["intimidation"],
  "administer-first-aid": ["medicine"],
  "treat-disease": ["medicine"],
  "treat-poison": ["medicine"],
  "treat-wounds": ["medicine"],
  "command-an-animal": ["nature"],
  "perform": ["performance"],
  "conceal-an-object": ["stealth"],
  "hide": ["stealth"],
  "sneak": ["stealth"],
  "sense-direction": ["survival"],
  "subsist": ["survival"],
  "track": ["survival"],
  "disable-a-device": ["thievery"],
  "palm-an-object": ["thievery"],
  "pick-a-lock": ["thievery"],
  "steal": ["thievery"],
  "seek": ["perception"],
  "sense-motive": ["perception"],
  "decipher-writing": ["arcana", "occultism", "religion", "society"],
  "identify-magic": ["arcana", "nature", "occultism", "religion"],
  "recall-knowledge": ["arcana", "crafting", "medicine", "nature", "occultism", "religion", "society"]
};

const SKILL_ACTION_PHRASE_RE = /\b(tumble through|force open|high jump|long jump|create a diversion|gather information|make an impression|bon mot|administer first aid|treat disease|treat poison|treat wounds|command an animal|conceal an object|sense direction|disable a device|palm an object|pick a lock|identify alchemy|identify magic|decipher writing|recall knowledge|sense motive|demoralize|impersonate|grapple|reposition|disarm|shove|feint|coerce|perform|repair|climb|swim|trip|hide|sneak|track|steal|seek)\b/gi;

// Official PF2e Scroll & Magic Wand pricing by spell rank (in copper pieces)
const SCROLL_PRICE_CP = {
  1: 400, 2: 1200, 3: 3000, 4: 7000, 5: 15000,
  6: 30000, 7: 60000, 8: 130000, 9: 300000, 10: 800000
};
const WAND_PRICE_CP = {
  1: 6000, 2: 16000, 3: 36000, 4: 70000, 5: 150000,
  6: 300000, 7: 650000, 8: 1500000, 9: 4000000
};
const BLANK_SCROLL_RE = /^scroll of (\d+)(?:st|nd|rd|th)-rank spell$/i;
const BLANK_WAND_RE = /^magic wand \((\d+)(?:st|nd|rd|th)-rank spell\)$/i;

// Fundamental runes & blank placeholder items explicitly excluded per GM preference
const EXCLUDED_ITEM_NAME_RE = /^(weapon potency|armor potency|striking|greater striking|major striking|resilient|greater resilient|major resilient|scroll of \d|magic wand \(|formula\b|spellheart\b$)/i;

// Lightweight session caches (zero idle memory; populated on first GM scan only)
const _itemMetaCache = new Map();
let _spellIndexCache = null; // { byId: Map, byName: Map, castableSpells: Array }
let _spellTemplateUuidsCache = null; // { scrolls: Map<rank, {uuid,img}>, wands: Map<rank, {uuid,img}> }

function normalizeSlug(str) {
  return String(str || "")
    .toLowerCase()
    .trim()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function shuffleArrayInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

async function getSpellIndexCache() {
  if (_spellIndexCache) return _spellIndexCache;
  const byId = new Map();
  const byName = new Map();
  const castableSpells = [];

  const pack = game.packs?.get("pf2e.spells-srd");
  if (!pack) {
    _spellIndexCache = { byId, byName, castableSpells };
    return _spellIndexCache;
  }

  try {
    const index = await pack.getIndex({
      fields: ["img", "system.level.value", "system.traits.traditions", "system.traits.rarity", "system.traits.value"]
    });
    for (const entry of index) {
      const uuid = entry.uuid || `Compendium.pf2e.spells-srd.Item.${entry._id}`;
      const name = String(entry.name || "").trim();
      if (!name) continue;
      const nameLower = name.toLowerCase();
      const slug = normalizeSlug(name);
      const rank = Number(entry.system?.level?.value ?? 1);
      const rarity = String(entry.system?.traits?.rarity || "common").toLowerCase();
      const traits = (Array.isArray(entry.system?.traits?.value) ? entry.system.traits.value : [])
        .map(t => String(t || "").toLowerCase());
      const traditions = (Array.isArray(entry.system?.traits?.traditions) ? entry.system.traits.traditions : [])
        .map(t => String(t || "").toLowerCase())
        .filter(t => TRADITION_SLUGS.includes(t));

      const isCantrip = traits.includes("cantrip");
      const isFocus = traits.includes("focus");
      const isRitual = traits.includes("ritual");
      const rec = {
        id: entry._id,
        uuid,
        name,
        nameLower,
        slug,
        img: entry.img || "icons/svg/scroll.svg",
        rank,
        rarity,
        traits,
        traditions,
        isCastableSpell: !isCantrip && !isFocus && !isRitual && traditions.length > 0 && rank >= 1 && rank <= 10
      };
      byId.set(entry._id, rec);
      byName.set(nameLower, rec);
      byName.set(slug, rec);
      if (rec.isCastableSpell) castableSpells.push(rec);
    }
  } catch (err) {
    console.warn("PF2e Awesome GM Utilities | Failed to index pf2e.spells-srd:", err);
  }

  _spellIndexCache = { byId, byName, castableSpells };
  return _spellIndexCache;
}

function formatSlugLabel(slug) {
  return String(slug || "")
    .split("-")
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function priceObjToCp(priceVal) {
  if (!priceVal) return 0;
  if (typeof priceVal.copperValue === "number") return Math.max(0, Math.round(priceVal.copperValue));
  if (typeof priceVal === "number") return Math.max(0, Math.round(priceVal * 100));
  return Math.max(0, Math.round(
    Number(priceVal.pp || 0) * 1000
    + Number(priceVal.gp || 0) * 100
    + Number(priceVal.sp || 0) * 10
    + Number(priceVal.cp || 0)
  ));
}

function formatCp(cpAmount) {
  const total = Math.max(0, Math.round(Number(cpAmount) || 0));
  if (total === 0) return "0 gp";
  const gp = Math.floor(total / 100);
  const rem = total % 100;
  const sp = Math.floor(rem / 10);
  const cp = rem % 10;
  const parts = [];
  if (gp > 0) parts.push(`${gp.toLocaleString()} gp`);
  if (sp > 0) parts.push(`${sp} sp`);
  if (cp > 0) parts.push(`${cp} cp`);
  return parts.join(", ");
}

function matchesRarity(rarity, mode) {
  const r = String(rarity || "common").toLowerCase();
  if (mode === "all") return true;
  if (mode === "rare") return r === "common" || r === "uncommon" || r === "rare";
  if (mode === "uncommon") return r === "common" || r === "uncommon";
  return r === "common";
}

function computeBudgetGp(partyLevel, partySize, scopeId) {
  const lvl = Math.max(1, Math.min(20, Math.round(Number(partyLevel) || 1)));
  const base4 = PF2E_PARTY_TREASURE_GP[lvl] ?? 175;
  const scaled = Math.round(base4 * (Math.max(1, partySize) / 4));
  const scope = BUDGET_SCOPES.find(s => s.id === scopeId) || BUDGET_SCOPES[0];
  return Math.max(1, Math.round(scaled * scope.factor));
}

/* ------------------------------------------------------------------------- */
/* 1. Party PC Profiling (Reads Native PF2e Character Sheet Data)            */
/* ------------------------------------------------------------------------- */

function getMainPartyInfo() {
  const activeParty = game.actors?.party || null;
  const partyMembers = (activeParty?.members || []).filter(a => a?.type === "character");
  if (partyMembers.length > 0) {
    return {
      label: activeParty?.name || "Party",
      actors: partyMembers
    };
  }

  // Fallback 1: Actor folder named "Party" / "PCs" / "Player Characters"
  const partyFolder = (game.folders || []).find(f =>
    f.type === "Actor" && /^(the\s+)?(party|pcs|player\s+characters)$/i.test(String(f.name || "").trim())
  );
  if (partyFolder) {
    const folderPcs = (game.actors || []).filter(a => a.type === "character" && a.folder?.id === partyFolder.id);
    if (folderPcs.length > 0) {
      return {
        label: partyFolder.name,
        actors: folderPcs
      };
    }
  }

  // Fallback 2: Player-owned character actors
  const owned = (game.actors || []).filter(a => a.type === "character" && a.hasPlayerOwner);
  return {
    label: "Party PCs",
    actors: owned
  };
}

function profilePcActor(actor) {
  const level = Math.max(1, Number(actor.level ?? actor.system?.details?.level?.value ?? 1));
  const className = actor.class?.name || "Adventurer";
  const classSlug = String(actor.class?.slug || className).toLowerCase();

  // 1. Skills: rank + whether PC already has an active item bonus for that skill
  const allSkills = [];
  for (const [slug, sk] of Object.entries(actor.skills || {})) {
    if (!PF2E_SKILL_SLUGS.has(slug)) continue;
    const rank = Number(sk?.rank ?? 0);
    if (rank <= 0) continue;
    const mods = Array.isArray(sk?.modifiers) ? sk.modifiers : [];
    const hasItemBonus = mods.some(m => m?.type === "item" && m?.enabled !== false && Number(m?.modifier || 0) > 0);
    allSkills.push({ slug, label: formatSlugLabel(slug), rank, mod: Number(sk?.mod ?? 0), hasItemBonus });
  }
  const percMods = Array.isArray(actor.perception?.modifiers) ? actor.perception.modifiers : [];
  const percHasItem = percMods.some(m => m?.type === "item" && m?.enabled !== false && Number(m?.modifier || 0) > 0);
  const percRank = Number(actor.perception?.rank ?? actor.system?.perception?.rank ?? 1);
  if (percRank >= 2) {
    allSkills.push({
      slug: "perception",
      label: "Perception",
      rank: percRank,
      mod: Number(actor.perception?.mod ?? 0),
      hasItemBonus: percHasItem
    });
  }
  allSkills.sort((a, b) => b.rank - a.rank || (a.hasItemBonus ? 1 : 0) - (b.hasItemBonus ? 1 : 0) || b.mod - a.mod);
  const topSkills = allSkills.slice(0, 5);
  const skillMap = new Map(allSkills.map(s => [s.slug, s]));

  // 2. Spellcasting traditions & actual known/prepared spells on the sheet
  const traditions = new Set();
  const spellEntries = actor.spellcasting?.contents || (Array.isArray(actor.spellcasting) ? actor.spellcasting : []);
  let isPreparedCaster = false;
  for (const entry of spellEntries) {
    const trad = String(entry?.tradition || entry?.system?.tradition?.value || "").toLowerCase();
    if (TRADITION_SLUGS.includes(trad)) traditions.add(trad);
    if (entry?.isPrepared || entry?.system?.prepared?.value === "prepared") isPreparedCaster = true;
  }
  const isCaster = traditions.size > 0;
  if (isCaster && !isPreparedCaster) {
    isPreparedCaster = ["wizard", "cleric", "druid", "witch", "magus", "animist"].includes(classSlug);
  }
  const knownSpellNames = new Set();
  const knownSpellSlugs = new Set();
  const knownSpellUuids = new Set();

  // 3. Weapons (group, exact base weapon, ammo type, proficiency tier), Armor, Shields, Owned Items
  let usesMelee = false;
  let usesRanged = false;
  let usesBow = false;
  let usesCrossbow = false;
  let usesFirearm = false;
  let usesSling = false;
  let usesThrown = false;
  let usesAdvanced = false;
  let usesShield = false;
  let wearsArmor = false;
  const activeWeaponGroups = new Set();
  const allWeaponGroups = new Set();
  const weaponBaseItems = new Set();
  const ownedNames = new Set();
  const ownedUuids = new Set();
  let hasHandwraps = false;

  for (const item of actor.items || []) {
    const lowerName = String(item.name || "").toLowerCase().trim();
    ownedNames.add(lowerName);
    const src = item.flags?.core?.sourceId || item._stats?.compendiumSource;
    if (src) ownedUuids.add(src);

    if (item.type === "spell") {
      if (lowerName) knownSpellNames.add(lowerName);
      const spSlug = String(item.slug || normalizeSlug(lowerName)).toLowerCase();
      if (spSlug) knownSpellSlugs.add(spSlug);
      if (src) knownSpellUuids.add(src);
      continue;
    }

    if (item.type === "weapon") {
      const carryType = String(item.system?.equipped?.carryType || "worn").toLowerCase();
      const isStowed = carryType === "stowed" || Boolean(item.isStowed);
      const grp = String(item.system?.group || "").toLowerCase();
      const base = String(item.system?.baseItem || item.baseType || "").toLowerCase();
      const wCat = String(item.system?.category || "").toLowerCase();
      const wTraits = Array.isArray(item.system?.traits?.value)
        ? item.system.traits.value.map(t => String(t || "").toLowerCase())
        : [];

      if (lowerName.includes("handwraps") || base.includes("handwraps")) hasHandwraps = true;
      if (item.isRanged || Number(item.system?.range || 0) > 0) usesRanged = true;
      else usesMelee = true;
      if (wTraits.some(t => t.startsWith("thrown"))) usesThrown = true;
      if (wCat === "advanced") usesAdvanced = true;

      if (grp) {
        allWeaponGroups.add(grp);
        if (!isStowed) activeWeaponGroups.add(grp);
        if (grp === "bow") usesBow = true;
        else if (grp === "crossbow") usesCrossbow = true;
        else if (grp === "firearm") usesFirearm = true;
        else if (grp === "sling") usesSling = true;
      }
      if (base && !isStowed) weaponBaseItems.add(base);
    } else if (item.type === "shield") {
      usesShield = true;
    } else if (item.type === "armor") {
      const cat = String(item.system?.category || "").toLowerCase();
      if (cat && cat !== "unarmored") wearsArmor = true;
    }
  }

  // Prefer carried/held weapons over stowed backup weapons if any exist
  const weaponGroups = activeWeaponGroups.size > 0 ? activeWeaponGroups : allWeaponGroups;
  const isKineticist = classSlug === "kineticist";
  const isUnarmedClass = classSlug === "monk" || classSlug === "animal" || hasHandwraps || weaponGroups.has("brawling");
  if (!usesMelee && !usesRanged && !isCaster && !isKineticist) usesMelee = true;

  const isAlchemistOrCrafter = classSlug === "alchemist" || classSlug === "inventor"
    || (skillMap.get("crafting")?.rank ?? 0) >= 2
    || (Array.isArray(actor.system?.crafting?.formulas) && actor.system.crafting.formulas.length > 0);
  const isMedic = (skillMap.get("medicine")?.rank ?? 0) >= 1;

  // Darkvision check
  const senses = Array.isArray(actor.system?.perception?.senses) ? actor.system.perception.senses : [];
  const hasDarkvision = senses.some(s => {
    const t = String(s?.type || s?.slug || "").toLowerCase();
    return t === "darkvision" || t === "greater-darkvision";
  });

  // Compact summary tags for the UI card header (now shows actual weapon groups!)
  const tags = [];
  if (isCaster) tags.push(Array.from(traditions).map(formatSlugLabel).join(" / ") + " Caster");
  if (isKineticist) tags.push("Kineticist");
  const visibleWeaponGroups = Array.from(weaponGroups).filter(g => g !== "brawling" || isUnarmedClass).slice(0, 2);
  if (visibleWeaponGroups.length > 0) {
    tags.push(visibleWeaponGroups.map(formatSlugLabel).join(" / "));
  } else {
    if (usesMelee) tags.push("Melee");
    if (usesRanged) tags.push("Ranged");
  }
  if (usesShield) tags.push("Shield");
  if (isAlchemistOrCrafter) tags.push("Crafter/Alchemy");
  if (isMedic) tags.push("Medic");
  if (!hasDarkvision) tags.push("No Darkvision");
  if (topSkills.length) {
    tags.push("Top: " + topSkills.slice(0, 3).map(s => s.label).join(", "));
  }

  return {
    id: actor.id,
    name: actor.name,
    img: actor.img || "icons/svg/mystery-man.svg",
    level,
    className,
    classSlug,
    topSkills,
    skillMap,
    traditions,
    isCaster,
    isPreparedCaster,
    isKineticist,
    knownSpellNames,
    knownSpellSlugs,
    knownSpellUuids,
    usesMelee,
    usesRanged,
    usesBow,
    usesCrossbow,
    usesFirearm,
    usesSling,
    usesThrown,
    usesAdvanced,
    usesShield,
    wearsArmor,
    isUnarmedClass,
    weaponGroups,
    weaponBaseItems,
    isAlchemistOrCrafter,
    isMedic,
    hasDarkvision,
    ownedNames,
    ownedUuids,
    summaryTags: tags
  };
}

/* ------------------------------------------------------------------------- */
/* 2. On-Demand PF2e Compendium Indexing & Rule-Element Inspection           */
/* ------------------------------------------------------------------------- */

function extractItemMeta(doc, fallbackUuid, spellLookup = null) {
  const uuid = doc.uuid || fallbackUuid;
  const traits = new Set(
    (Array.isArray(doc.system?.traits?.value) ? doc.system.traits.value : [])
      .map(t => String(t || "").toLowerCase())
  );
  const category = String(doc.system?.category || "").toLowerCase();
  const group = String(doc.system?.group || "").toLowerCase();
  const baseItem = String(doc.system?.baseItem || doc.baseType || "").toLowerCase();
  const usage = String(doc.system?.usage?.value || "").toLowerCase();
  const nameLower = String(doc.name || "").toLowerCase();
  const descHtml = String(doc.system?.description?.value || "");
  const level = Number(doc.level ?? doc.system?.level?.value ?? 0);
  const rarity = String(doc.rarity || doc.system?.traits?.rarity || "common").toLowerCase();
  const priceCp = priceObjToCp(doc.system?.price?.value);

  // 1. Extract PF2e Rule Element bonuses to skills, skill actions, and senses
  const skillBonuses = []; // [{ slug, value }]
  const skillActionBuffs = []; // [{ skill, actionLabel }]
  const addSkillAction = (skill, actionLabel) => {
    if (!PF2E_SKILL_SLUGS.has(skill)) return;
    const label = actionLabel || formatSlugLabel(skill);
    if (!skillActionBuffs.some(b => b.skill === skill && b.actionLabel === label)) {
      skillActionBuffs.push({ skill, actionLabel: label });
    }
  };

  let grantsDarkvision = false;
  const rules = Array.isArray(doc.system?.rules) ? doc.system.rules : [];
  for (const r of rules) {
    if (!r || typeof r !== "object") continue;
    const predStrings = Array.isArray(r.predicate)
      ? r.predicate.flatMap(p => (typeof p === "string" ? [p.toLowerCase()] : []))
      : [];
    const actionPreds = predStrings
      .filter(p => p.startsWith("action:"))
      .map(p => p.slice(7));

    if (r.key === "FlatModifier") {
      const val = Number(r.value);
      if (Number.isFinite(val) && val <= 0) continue;
      const selectors = Array.isArray(r.selector) ? r.selector : [r.selector];
      for (const sel of selectors) {
        const s = String(sel || "").toLowerCase();
        if (PF2E_SKILL_SLUGS.has(s)) {
          if (r.type === "item" && actionPreds.length === 0) {
            if (!skillBonuses.some(b => b.slug === s)) {
              skillBonuses.push({ slug: s, value: Number.isFinite(val) ? val : 1 });
            }
          } else if (actionPreds.length > 0) {
            for (const ap of actionPreds) addSkillAction(s, formatSlugLabel(ap));
          } else if (r.type === "circumstance" || r.type === "status") {
            addSkillAction(s, formatSlugLabel(s));
          }
        } else if ((s === "skill-check" || s === "all") && actionPreds.length > 0) {
          for (const ap of actionPreds) {
            const mapped = SKILL_ACTION_TO_SKILLS[ap] || [];
            for (const ms of mapped) addSkillAction(ms, formatSlugLabel(ap));
          }
        }
      }
    } else if (r.key === "Note") {
      const selectors = Array.isArray(r.selector) ? r.selector : [r.selector];
      for (const sel of selectors) {
        const s = String(sel || "").toLowerCase();
        if (PF2E_SKILL_SLUGS.has(s)) {
          if (actionPreds.length > 0) {
            for (const ap of actionPreds) addSkillAction(s, formatSlugLabel(ap));
          } else {
            addSkillAction(s, `${formatSlugLabel(s)} Utility`);
          }
        }
      }
    } else if (r.key === "Sense" && String(r.selector || "").toLowerCase().includes("darkvision")) {
      grantsDarkvision = true;
    }
  }

  // Fallback description scan for items that buff specific PF2e skill actions (e.g. Demoralize, Treat Wounds, Trip)
  if (descHtml && skillBonuses.length === 0 && skillActionBuffs.length === 0) {
    const plainDesc = descHtml.replace(/<[^>]+>/g, " ");
    if (/\b(?:bonus|circumstance|status|item|advantage|reroll|gain)\b/i.test(plainDesc)) {
      SKILL_ACTION_PHRASE_RE.lastIndex = 0;
      let am;
      let hits = 0;
      while ((am = SKILL_ACTION_PHRASE_RE.exec(plainDesc)) !== null && hits < 3) {
        const phrase = am[1].toLowerCase().replace(/\s+/g, "-");
        const mapped = SKILL_ACTION_TO_SKILLS[phrase];
        if (mapped) {
          for (const ms of mapped.slice(0, 2)) addSkillAction(ms, formatSlugLabel(phrase));
          hits++;
        }
      }
    }
  }

  // 2. Caster item classification, embedded spell resolution & tradition inference
  const isStaff = traits.has("staff") || /\bstaff\b/.test(nameLower);
  const isWand = traits.has("wand") || category === "wand";
  const isScroll = traits.has("scroll") || category === "scroll";
  const isGrimoire = traits.has("grimoire");
  const isSpellheart = traits.has("spellheart");
  const isCatalyst = traits.has("catalyst") || category === "catalyst";

  const traditionSet = new Set(TRADITION_SLUGS.filter(t => traits.has(t)));
  const linkedSpells = [];
  const addLinkedSpell = (spRec) => {
    if (!spRec) return;
    if (!linkedSpells.some(x => x.slug === spRec.slug)) {
      linkedSpells.push({ uuid: spRec.uuid, name: spRec.name, nameLower: spRec.nameLower, slug: spRec.slug });
    }
    for (const t of spRec.traditions || []) traditionSet.add(t);
  };

  // Embedded spell on an existing PF2e Scroll or Wand document (e.g. AP loot chest scroll)
  const embeddedSpell = doc.system?.spell;
  if (embeddedSpell) {
    const embTrads = Array.isArray(embeddedSpell.system?.traits?.traditions)
      ? embeddedSpell.system.traits.traditions
      : [];
    for (const t of embTrads) {
      const tl = String(t || "").toLowerCase();
      if (TRADITION_SLUGS.includes(tl)) traditionSet.add(tl);
    }
    const embName = String(embeddedSpell.name || "").trim();
    if (embName) {
      linkedSpells.push({
        uuid: embeddedSpell.flags?.core?.sourceId || embeddedSpell._stats?.compendiumSource || "",
        name: embName,
        nameLower: embName.toLowerCase(),
        slug: normalizeSlug(embName)
      });
    }
  }

  // Parse @UUID[...spells-srd...] links inside descriptions (infers traditions for Remaster staves/wands/spellhearts & identifies catalyst spells!)
  if (descHtml && spellLookup && (isStaff || isWand || isScroll || isSpellheart || isCatalyst)) {
    const spUuidRe = /@UUID\[[^\]]*spells-srd\.Item\.([^\]|]+)\](?:\{([^}]+)\})?/gi;
    let sm;
    while ((sm = spUuidRe.exec(descHtml)) !== null) {
      const idOrName = String(sm[1] || "").trim();
      const label = String(sm[2] || "").trim();
      const rec = spellLookup.byId.get(idOrName)
        || spellLookup.byName.get(idOrName.toLowerCase())
        || (label ? spellLookup.byName.get(label.toLowerCase()) || spellLookup.byName.get(normalizeSlug(label)) : null);
      if (rec) addLinkedSpell(rec);
    }

    // For Spell Catalysts, also check italicized spell names (e.g. "casting <em>fear</em>") if no @UUID link was present
    if (isCatalyst && linkedSpells.length === 0) {
      const emRe = /<em>([^<]{2,42})<\/em>/gi;
      let em;
      while ((em = emRe.exec(descHtml)) !== null) {
        const candidate = String(em[1] || "").trim().toLowerCase();
        const rec = spellLookup.byName.get(candidate) || spellLookup.byName.get(normalizeSlug(candidate));
        if (rec) addLinkedSpell(rec);
      }
    }
  }

  const itemTraditions = Array.from(traditionSet);
  const catalystSpells = isCatalyst ? linkedSpells : [];

  // 3. Martial, Ammo, Talisman, Alchemy & Class-Specific Traits
  const isTalisman = traits.has("talisman") || category === "talisman";
  const isAmmo = traits.has("ammunition") || category === "ammo" || /\b(arrow|bolt|bullet|round|shot|ammunition|cartridge)\b/.test(nameLower);
  let ammoKind = "";
  if (isAmmo) {
    if (/\barrow\b/.test(nameLower)) ammoKind = "arrow";
    else if (/\bbolt\b/.test(nameLower)) ammoKind = "bolt";
    else if (/\bsling\b/.test(nameLower)) ammoKind = "sling";
    else if (/\b(bullet|round|shot|cartridge|pellet|shell|slug|firearm)\b/.test(nameLower) || traits.has("firearm")) ammoKind = "firearm";
    else ammoKind = "any-ranged";
  }

  const isAlchemical = traits.has("alchemical") || traits.has("elixir") || traits.has("mutagen") || traits.has("bomb") || traits.has("poison");
  const isHealing = traits.has("healing") || /\b(healing|elixir of life|soothing|antidote|antiplague)\b/.test(nameLower);
  const isWeaponRune = usage.includes("etched-onto-a-weapon") || usage.includes("etched-onto-melee") || usage.includes("etched-onto-ranged") || usage.includes("etched-onto-thrown");
  const isMeleeRune = usage.includes("etched-onto-melee");
  const isRangedRune = usage.includes("etched-onto-ranged");
  const isThrownRune = usage.includes("etched-onto-thrown");
  const isArmorRune = usage.includes("etched-onto-armor") || usage.includes("etched-onto-heavy") || usage.includes("etched-onto-light") || usage.includes("etched-onto-medium");
  const isShieldRune = usage.includes("etched-onto-a-shield") || (nameLower.includes("reinforcing") && traits.has("magical"));
  const isTalismanWeapon = isTalisman && usage.includes("affixed-to-a-weapon");
  const isTalismanArmor = isTalisman && usage.includes("affixed-to-armor");
  const isTalismanShield = isTalisman && usage.includes("affixed-to-a-shield");
  const isSpellheartWeapon = isSpellheart && usage.includes("affixed-to-a-weapon");
  const isSpellheartArmor = isSpellheart && usage.includes("affixed-to-armor");
  const isHandwraps = nameLower.includes("handwraps") || nameLower.includes("knuckle");
  const isGateAttenuator = nameLower.includes("gate attenuator") || traits.has("kineticist");
  // In PF2e, Wands have document type "consumable" (category "wand") but are Permanent daily-use items!
  const isConsumable = doc.type === "consumable" && !isWand;

  return {
    uuid,
    id: doc.id || doc._id,
    name: doc.name,
    img: doc.img || "icons/svg/item-bag.svg",
    type: doc.type,
    level,
    rarity,
    priceCp,
    priceText: formatCp(priceCp),
    category,
    group,
    baseItem,
    usage,
    traits: Array.from(traits),
    skillBonuses,
    skillActionBuffs,
    grantsDarkvision,
    itemTraditions,
    catalystSpells,
    isStaff,
    isWand,
    isScroll,
    isGrimoire,
    isSpellheart,
    isSpellheartWeapon,
    isSpellheartArmor,
    isCatalyst,
    isTalisman,
    isTalismanWeapon,
    isTalismanArmor,
    isTalismanShield,
    isAmmo,
    ammoKind,
    isAlchemical,
    isHealing,
    isWeaponRune,
    isMeleeRune,
    isRangedRune,
    isThrownRune,
    isArmorRune,
    isShieldRune,
    isHandwraps,
    isGateAttenuator,
    isConsumable,
    isSyntheticSpellItem: false,
    kind: isConsumable ? "consumable" : "permanent",
    isCasterItem: isStaff || isWand || isScroll || isGrimoire || isSpellheart || isCatalyst
  };
}

/**
 * Synthesizes tradition-matched Spell Scrolls (consumables) and Magic Wands (permanents)
 * from `pf2e.spells-srd` backed by the real `pf2e.equipment-srd` blank Scroll/Wand templates.
 */
function buildSpellConsumableCandidates({ minLvl, maxLvl, rarityMode, allowedLevels, excludeUnique, partyTraditions, spellLookup, templates }) {
  if (!partyTraditions || partyTraditions.size === 0 || !spellLookup?.castableSpells?.length || !templates) {
    return [];
  }

  const levelMatches = (lvl) => (allowedLevels ? allowedLevels.has(lvl) : (lvl >= minLvl && lvl <= maxLvl));
  const out = [];

  const addForKind = (kind) => {
    const isScroll = kind === "scroll";
    const maxRank = isScroll ? 10 : 9;
    const priceTable = isScroll ? SCROLL_PRICE_CP : WAND_PRICE_CP;
    const tmplMap = isScroll ? templates.scrolls : templates.wands;

    for (let rank = 1; rank <= maxRank; rank++) {
      const itemLvl = isScroll ? (rank * 2 - 1) : (rank * 2 + 1);
      if (!levelMatches(itemLvl)) continue;
      const tmpl = tmplMap.get(rank);
      if (!tmpl) continue;

      // Sample evenly per active party tradition so smaller lists (e.g. Divine) get equal representation alongside Arcane
      const sampledMap = new Map();
      for (const trad of partyTraditions) {
        const tradSpells = spellLookup.castableSpells.filter(sp =>
          sp.rank === rank
          && (!excludeUnique || sp.rarity !== "unique")
          && matchesRarity(sp.rarity, rarityMode)
          && sp.traditions.includes(trad)
        );
        shuffleArrayInPlace(tradSpells);
        let added = 0;
        for (const sp of tradSpells) {
          if (sampledMap.has(sp.uuid)) continue;
          sampledMap.set(sp.uuid, sp);
          if (++added >= 10) break;
        }
      }
      const sampled = Array.from(sampledMap.values());
      if (!sampled.length) continue;
      const priceCp = priceTable[rank] || 400;

      for (const sp of sampled) {
        const displayName = isScroll
          ? `Scroll of ${sp.name} (Rank ${rank})`
          : `Wand of ${sp.name} (Rank ${rank})`;
        out.push({
          uuid: `synthetic:${kind}:${rank}:${sp.uuid}`,
          id: `${kind}-${rank}-${sp.id}`,
          name: displayName,
          img: tmpl.img || (isScroll ? "icons/svg/scroll.svg" : "icons/svg/wand.svg"),
          type: "consumable",
          level: itemLvl,
          rarity: sp.rarity,
          priceCp,
          priceText: formatCp(priceCp),
          category: kind,
          group: "",
          baseItem: "",
          usage: "held-in-one-hand",
          traits: ["magical", kind, ...sp.traditions],
          skillBonuses: [],
          skillActionBuffs: [],
          grantsDarkvision: false,
          itemTraditions: sp.traditions.slice(),
          catalystSpells: [],
          isStaff: false,
          isWand: !isScroll,
          isScroll,
          isGrimoire: false,
          isSpellheart: false,
          isSpellheartWeapon: false,
          isSpellheartArmor: false,
          isCatalyst: false,
          isTalisman: false,
          isTalismanWeapon: false,
          isTalismanArmor: false,
          isTalismanShield: false,
          isAmmo: false,
          ammoKind: "",
          isAlchemical: false,
          isHealing: sp.traits.includes("healing"),
          isWeaponRune: false,
          isMeleeRune: false,
          isRangedRune: false,
          isThrownRune: false,
          isArmorRune: false,
          isShieldRune: false,
          isHandwraps: false,
          isGateAttenuator: false,
          isConsumable: isScroll, // Wands are reusable daily (permanent); Scrolls are single-use consumables
          isSyntheticSpellItem: true,
          syntheticKind: kind,
          spellUuid: sp.uuid,
          spellName: sp.name,
          spellRank: rank,
          templateUuid: tmpl.uuid,
          kind: isScroll ? "consumable" : "permanent",
          isCasterItem: true
        });
      }
    }
  };

  addForKind("scroll");
  addForKind("wand");
  return out;
}

/**
 * Materializes a chosen pick or swap replacement into a Foundry Item data object ready for `createEmbeddedDocuments`.
 * Supports both real `pf2e.equipment-srd` items and synthesized tradition-matched Spell Scrolls & Magic Wands.
 */
async function materializeItemObject(itemMeta, qty = 1) {
  const safeQty = Math.max(1, Number(qty) || 1);
  if (!itemMeta) return null;

  if (itemMeta.isSyntheticSpellItem && itemMeta.templateUuid && itemMeta.spellUuid) {
    const [tmplDoc, spellDoc] = await Promise.all([
      fromUuid(itemMeta.templateUuid).catch(() => null),
      fromUuid(itemMeta.spellUuid).catch(() => null)
    ]);
    if (!tmplDoc || !spellDoc) return null;

    const obj = tmplDoc.toObject();
    delete obj._id;
    obj.name = itemMeta.name;
    obj.system = obj.system || {};
    obj.system.quantity = safeQty;

    // Merge spell traditions & rarity cleanly onto the scroll/wand item
    obj.system.traits = obj.system.traits || {};
    const existingTraits = new Set(Array.isArray(obj.system.traits.value) ? obj.system.traits.value : []);
    for (const t of itemMeta.itemTraditions || []) existingTraits.add(t);
    obj.system.traits.value = Array.from(existingTraits);
    if (itemMeta.rarity && itemMeta.rarity !== "common") {
      obj.system.traits.rarity = itemMeta.rarity;
    }

    // Embed the actual PF2e spell document so cast buttons work natively
    const spellObj = spellDoc.toObject();
    delete spellObj._id;
    spellObj.system = spellObj.system || {};
    spellObj.system.location = {
      ...(spellObj.system.location || {}),
      value: null,
      heightenedLevel: itemMeta.spellRank
    };
    obj.system.spell = spellObj;

    // Also include a clickable @UUID spell link in description for instant reference
    obj.system.description = obj.system.description || {};
    const baseDesc = String(obj.system.description.value || "");
    obj.system.description.value = `<p>@UUID[${itemMeta.spellUuid}]{${escapeHtml(spellDoc.name)}} (Rank ${itemMeta.spellRank})</p>${baseDesc ? `<hr />${baseDesc}` : ""}`;
    return obj;
  }

  const doc = await fromUuid(itemMeta.uuid).catch(() => null);
  if (!doc) return null;
  const obj = doc.toObject();
  delete obj._id;
  obj.system = obj.system || {};
  obj.system.quantity = safeQty;
  return obj;
}

/**
 * Safely creates embedded items on an actor, with a clean fallback if a synthetic `system.spell`
 * payload is ever rejected by a future PF2e DataModel update.
 */
async function createEmbeddedItemsSafe(actor, objects) {
  if (!actor || !objects.length) return [];
  try {
    return await actor.createEmbeddedDocuments("Item", objects);
  } catch (err) {
    console.warn("PF2e Awesome GM Utilities | Retrying item creation with stripped synthetic spell payload:", err);
    const cleaned = objects.map(o => {
      if (!o?.system?.spell) return o;
      const copy = foundry.utils.deepClone(o);
      delete copy.system.spell;
      return copy;
    });
    return await actor.createEmbeddedDocuments("Item", cleaned);
  }
}

async function fetchCandidatePool({ minLvl, maxLvl, rarityMode, allowedLevels = null, excludeUnique = false, partyTraditions = null }) {
  const pack = game.packs?.get("pf2e.equipment-srd");
  if (!pack) {
    ui.notifications?.warn("Could not find the pf2e.equipment-srd compendium.");
    return [];
  }

  const [index, spellLookup] = await Promise.all([
    pack.getIndex({
      fields: ["type", "img", "system.level.value", "system.traits.rarity", "system.traits.value", "system.price.value"]
    }),
    getSpellIndexCache()
  ]);

  if (!_spellTemplateUuidsCache) {
    const scrolls = new Map();
    const wands = new Map();
    for (const entry of index) {
      const n = String(entry.name || "").trim();
      const sm = BLANK_SCROLL_RE.exec(n);
      if (sm) {
        const rank = Number(sm[1]);
        scrolls.set(rank, { uuid: entry.uuid || `Compendium.pf2e.equipment-srd.Item.${entry._id}`, img: entry.img || "icons/svg/scroll.svg" });
        continue;
      }
      const wm = BLANK_WAND_RE.exec(n);
      if (wm) {
        const rank = Number(wm[1]);
        wands.set(rank, { uuid: entry.uuid || `Compendium.pf2e.equipment-srd.Item.${entry._id}`, img: entry.img || "icons/svg/wand.svg" });
      }
    }
    _spellTemplateUuidsCache = { scrolls, wands };
  }

  const matchingEntries = [];
  for (const entry of index) {
    if (!LOOT_ITEM_TYPES.has(entry.type)) continue;
    const lvl = Number(entry.system?.level?.value ?? 0);
    if (allowedLevels) {
      if (!allowedLevels.has(lvl)) continue;
    } else if (lvl < minLvl || lvl > maxLvl) {
      continue;
    }
    const rarity = String(entry.system?.traits?.rarity || "common").toLowerCase();
    if (excludeUnique && rarity === "unique") continue;
    if (!matchesRarity(rarity, rarityMode)) continue;
    if (priceObjToCp(entry.system?.price?.value) <= 0) continue;
    if (EXCLUDED_ITEM_NAME_RE.test(String(entry.name || "").trim())) continue;

    // Skip plain non-magical 0-level mundane gear when scanning higher levels
    if (lvl === 0 && maxLvl >= 2 && entry.type !== "consumable") continue;

    const uuid = entry.uuid || `Compendium.pf2e.equipment-srd.Item.${entry._id}`;
    matchingEntries.push({ _id: entry._id, uuid });
  }

  // Load only uncached items in one clean batched compendium query (fast & lightweight!)
  const uncachedIds = matchingEntries.filter(e => !_itemMetaCache.has(e.uuid)).map(e => e._id);
  if (uncachedIds.length > 0) {
    let docs = [];
    try {
      docs = await pack.getDocuments({ _id__in: uncachedIds });
    } catch {
      const chunkSize = 40;
      for (let i = 0; i < uncachedIds.length; i += chunkSize) {
        const batch = await Promise.all(
          uncachedIds.slice(i, i + chunkSize).map(id => pack.getDocument(id).catch(() => null))
        );
        for (const d of batch) if (d) docs.push(d);
      }
    }
    for (const doc of docs) {
      if (!doc) continue;
      const u = doc.uuid || `Compendium.pf2e.equipment-srd.Item.${doc.id}`;
      _itemMetaCache.set(u, extractItemMeta(doc, u, spellLookup));
    }
  }

  const pool = [];
  for (const e of matchingEntries) {
    const meta = _itemMetaCache.get(e.uuid);
    if (meta) pool.push(meta);
  }

  // Append tradition-matched Spell Scrolls & Magic Wands when the party includes spellcasters
  if (partyTraditions && partyTraditions.size > 0) {
    const spellItems = buildSpellConsumableCandidates({
      minLvl,
      maxLvl,
      rarityMode,
      allowedLevels,
      excludeUnique,
      partyTraditions,
      spellLookup,
      templates: _spellTemplateUuidsCache
    });
    for (const si of spellItems) pool.push(si);
  }

  return pool;
}

/* ------------------------------------------------------------------------- */
/* 3. Tailored Per-PC Scoring & Variety Engine                               */
/* ------------------------------------------------------------------------- */

function scoreItemForPc(item, pc, targetLevel, { deterministic = false } = {}) {
  const nameKey = item.name.toLowerCase().trim();
  // Never recommend permanent items the PC already owns
  if (!item.isConsumable && (pc.ownedNames.has(nameKey) || pc.ownedUuids.has(item.uuid))) {
    return null;
  }

  // Hard compatibility exclusions so recommendations always make sense
  if (item.isShieldRune && !pc.usesShield) return null;
  if (item.isTalismanShield && !pc.usesShield) return null;
  if (item.type === "shield" && !pc.usesShield) return null;
  if ((item.isArmorRune || item.isTalismanArmor) && !pc.wearsArmor) return null;
  if (item.isMeleeRune && !pc.usesMelee) return null;
  if (item.isRangedRune && !pc.usesRanged) return null;
  if (item.isThrownRune && !pc.usesThrown) return null;
  if (item.isHandwraps && !pc.isUnarmedClass) return null;
  if (item.isGateAttenuator && !pc.isKineticist) return null;

  // Exact ammunition compatibility (no arrows for gunslingers, no bullets for archers!)
  if (item.isAmmo) {
    if (!pc.usesRanged) return null;
    if (item.ammoKind === "arrow" && !pc.usesBow) return null;
    if (item.ammoKind === "bolt" && !pc.usesCrossbow) return null;
    if (item.ammoKind === "firearm" && !pc.usesFirearm) return null;
    if (item.ammoKind === "sling" && !pc.usesSling) return null;
  }

  // Strict Spell Catalyst verification: ONLY recommend if the PC actually has that spell!
  let matchedCatalystSpell = null;
  if (item.isCatalyst) {
    if (!pc.isCaster || !item.catalystSpells?.length) return null;
    matchedCatalystSpell = item.catalystSpells.find(cs =>
      (cs.uuid && pc.knownSpellUuids.has(cs.uuid))
      || pc.knownSpellNames.has(cs.nameLower)
      || pc.knownSpellSlugs.has(cs.slug)
    );
    if (!matchedCatalystSpell) return null;
  }

  // Caster gear exclusions & tradition matching
  if ((item.isStaff || item.isWand || item.isScroll || item.isGrimoire) && !pc.isCaster) return null;
  if (item.isSpellheart && !pc.isCaster) {
    // Martials can still affix weapon/armor spellhearts cleanly if they match loadout
    const canAffix = (item.isSpellheartWeapon && (pc.usesMelee || pc.usesRanged))
      || (item.isSpellheartArmor && pc.wearsArmor);
    if (!canAffix) return null;
  }
  if ((item.isStaff || item.isWand || item.isScroll || item.isGrimoire) && item.itemTraditions.length > 0) {
    if (!item.itemTraditions.some(t => pc.traditions.has(t))) return null;
  }
  if (item.isGrimoire && !pc.isPreparedCaster) return null;

  // Exact Weapon Group & Category check (sword, axe, hammer, bow, firearm, etc.)
  if (item.type === "weapon" && !item.isStaff && !item.isHandwraps) {
    if (!item.group || !pc.weaponGroups.has(item.group)) return null;
    if (item.category === "advanced" && !pc.usesAdvanced && (!item.baseItem || !pc.weaponBaseItems.has(item.baseItem))) {
      return null;
    }
    const isSpecialWeapon = item.traits.includes("magical") || item.traits.includes("alchemical") || item.level >= 1;
    if (!isSpecialWeapon) return null;
  }
  if (item.type === "armor") {
    if (!pc.wearsArmor) return null;
    if (!item.traits.includes("magical") && item.level <= 0) return null;
  }

  let score = 0;
  let bucket = "misc";
  const reasons = [];

  // Balanced scoring (~36–46 per strong match so skills, caster items, weapons, runes, and skill-action gear compete fairly!)

  // 1. Skill Item Bonus Matching
  for (const sb of item.skillBonuses) {
    const pcSkill = pc.skillMap.get(sb.slug);
    if (!pcSkill) continue;
    if (!pcSkill.hasItemBonus) {
      score += 36 + Math.min(10, pcSkill.rank * 3);
      reasons.push(`+${sb.value} ${pcSkill.label} (gap)`);
      if (bucket === "misc") bucket = `skill:${sb.slug}`;
    } else if (sb.value >= 2 && pc.level >= 7) {
      score += 28 + Math.min(8, pcSkill.rank * 2);
      reasons.push(`+${sb.value} ${pcSkill.label} upgrade`);
      if (bucket === "misc") bucket = `skill:${sb.slug}`;
    } else {
      score += 12;
      reasons.push(`${pcSkill.label} gear`);
      if (bucket === "misc") bucket = `skill:${sb.slug}`;
    }
  }

  // 1b. Skill-Action Buff Items (Demoralize, Treat Wounds, Trip, Feint, Pick a Lock, Recall Knowledge, etc.)
  if (item.skillActionBuffs?.length > 0 && item.skillBonuses.length === 0) {
    let bestActSkill = null;
    let bestActLabel = "";
    for (const ab of item.skillActionBuffs) {
      const sk = pc.skillMap.get(ab.skill);
      if (sk && (!bestActSkill || sk.rank > bestActSkill.rank)) {
        bestActSkill = sk;
        bestActLabel = ab.actionLabel;
      }
    }
    if (bestActSkill) {
      score += 34 + Math.min(10, bestActSkill.rank * 3);
      reasons.push(`Buffs ${bestActLabel}`);
      if (bucket === "misc") bucket = `skill-action:${bestActSkill.slug}`;
    }
  }

  // 2. Darkvision helper for PCs without Darkvision
  if (item.grantsDarkvision && !pc.hasDarkvision) {
    score += 38;
    reasons.push("Grants Darkvision");
    if (bucket === "misc") bucket = "darkvision";
  }

  // 3. Kineticist Gate Attenuator
  if (item.isGateAttenuator && pc.isKineticist) {
    score += 44;
    reasons.push("Kineticist Gate Attenuator");
    bucket = "kineticist";
  }

  // 4. Spellcaster Gear (Staves, Spellhearts, Wands, Scrolls, Grimoires, Matched Catalysts)
  if (item.isCatalyst && matchedCatalystSpell) {
    score += 40;
    reasons.push(`Catalyst (${matchedCatalystSpell.name})`);
    bucket = "catalyst";
  } else if (pc.isCaster && item.isCasterItem) {
    const matchedTrads = item.itemTraditions.filter(t => pc.traditions.has(t));
    const tradLabel = matchedTrads.length ? formatSlugLabel(matchedTrads[0]) : "";
    if (item.isStaff) {
      score += matchedTrads.length ? 44 : 36;
      reasons.push(tradLabel ? `${tradLabel} Staff` : "Caster Staff");
      bucket = "staff";
    } else if (item.isSpellheart) {
      score += matchedTrads.length ? 42 : 38;
      reasons.push(tradLabel ? `${tradLabel} Spellheart` : "Spellheart");
      bucket = "spellheart";
    } else if (item.isGrimoire && pc.isPreparedCaster) {
      score += 40;
      reasons.push("Prepared Caster Grimoire");
      bucket = "grimoire";
    } else if (item.isWand) {
      score += matchedTrads.length ? 42 : 36;
      reasons.push(tradLabel ? `${tradLabel} Wand` : "Specialty Wand");
      bucket = "wand";
    } else if (item.isScroll) {
      score += matchedTrads.length ? 40 : 34;
      reasons.push(tradLabel ? `${tradLabel} Scroll` : "Caster Scroll");
      bucket = "scroll";
    }
  } else if (item.isSpellheart) {
    score += 36;
    reasons.push("Spellheart");
    bucket = "spellheart";
  }

  // 5. Weapon / Armor / Shield Gear & Property Runes (matched to PC's exact weapon group & base weapon!)
  if (item.isHandwraps && pc.isUnarmedClass) {
    score += 42;
    reasons.push("Unarmed / Handwraps");
    bucket = "weapon";
  }
  if (item.isWeaponRune && (pc.usesMelee || pc.usesRanged || pc.isUnarmedClass)) {
    score += 41;
    reasons.push("Weapon Property Rune");
    bucket = "weapon-rune";
  }
  if (item.isArmorRune && pc.wearsArmor) {
    score += 38;
    reasons.push("Armor Property Rune");
    bucket = "armor-rune";
  }
  if ((item.isShieldRune || item.type === "shield") && pc.usesShield) {
    score += 41;
    reasons.push(item.isShieldRune ? "Shield Rune" : "Shield Upgrade");
    bucket = "shield";
  }
  if (item.type === "weapon" && !item.isStaff && !item.isHandwraps && item.group && pc.weaponGroups.has(item.group)) {
    const exactBase = Boolean(item.baseItem && pc.weaponBaseItems.has(item.baseItem));
    score += exactBase ? 44 : 39;
    reasons.push(exactBase ? `Exact ${formatSlugLabel(item.baseItem)}` : `${formatSlugLabel(item.group)} Weapon`);
    bucket = "weapon";
  }
  if (item.type === "armor" && pc.wearsArmor) {
    score += 34;
    reasons.push("Magic Armor");
    bucket = "armor";
  }
  if (item.isAmmo && pc.usesRanged) {
    const ammoLabel = item.ammoKind === "arrow" ? "Magic Arrows"
      : item.ammoKind === "bolt" ? "Magic Bolts"
      : item.ammoKind === "firearm" ? "Firearm Rounds"
      : item.ammoKind === "sling" ? "Sling Bullets"
      : "Magic Ammunition";
    score += 39;
    reasons.push(ammoLabel);
    bucket = "ammo";
  }

  // 6. Talismans matched to PC loadout
  if (item.isTalismanWeapon && (pc.usesMelee || pc.usesRanged)) {
    score += 35;
    reasons.push("Weapon Talisman");
    if (bucket === "misc") bucket = "talisman";
  } else if (item.isTalismanArmor && pc.wearsArmor) {
    score += 35;
    reasons.push("Armor Talisman");
    if (bucket === "misc") bucket = "talisman";
  } else if (item.isTalismanShield && pc.usesShield) {
    score += 37;
    reasons.push("Shield Talisman");
    if (bucket === "misc") bucket = "talisman";
  } else if (item.isTalisman) {
    score += 28;
    reasons.push("Talisman");
    if (bucket === "misc") bucket = "talisman";
  }

  // 7. Alchemy / Crafting / Medicine Synergy
  if (item.isAlchemical && pc.isAlchemistOrCrafter) {
    score += 39;
    reasons.push("Alchemical / Crafting Fit");
    if (bucket === "misc") bucket = "alchemy";
  } else if (item.isHealing && pc.isMedic) {
    score += 36;
    reasons.push("Healing / Medic Supply");
    if (bucket === "misc") bucket = "healing";
  } else if (item.isHealing && item.isConsumable) {
    score += 30;
    reasons.push("Party Healing Consumable");
    if (bucket === "misc") bucket = "healing";
  } else if (item.isConsumable && item.isAlchemical) {
    score += 28;
    reasons.push("Utility Elixir / Mutagen");
    if (bucket === "misc") bucket = "alchemy";
  }

  // Skip completely unrelated items
  if (score <= 0) return null;

  // Favor items closest to target level
  const lvlDiff = Math.abs(item.level - targetLevel);
  score += Math.max(0, 10 - lvlDiff * 3);
  if (!deterministic) {
    score += Math.random() * 5;
  }

  return {
    item,
    score,
    bucket,
    reason: reasons.slice(0, 2).join(" · ")
  };
}

/**
 * Picks a tailored item using diversity-adjusted weighted sampling from the top-scoring tier,
 * eliminating repetitive "always grabs item #1" picks across PCs, categories, and AP swap rows.
 */
function selectVariedCandidate(candidates, { usedUuidCounts = null, usedBuckets = null, isConsumable = false, excludeUuids = null } = {}) {
  if (!candidates?.length) return null;

  let eligible = candidates.filter(c => !excludeUuids || !excludeUuids.has(c.item.uuid));
  if (!eligible.length) return null;

  // For permanent items, strictly avoid duplicates across the scan unless literally none remain
  if (!isConsumable && usedUuidCounts) {
    const unused = eligible.filter(c => (usedUuidCounts.get(c.item.uuid) || 0) === 0);
    if (unused.length > 0) eligible = unused;
  }

  const scored = eligible.map(c => {
    let adj = c.score;
    const dupCount = usedUuidCounts ? (usedUuidCounts.get(c.item.uuid) || 0) : 0;
    if (dupCount > 0) adj -= (isConsumable ? 36 : 48) * dupCount;
    const bucketCount = (usedBuckets && c.bucket) ? (usedBuckets.get(c.bucket) || 0) : 0;
    if (bucketCount > 0) adj -= 14 * bucketCount;
    return { cand: c, adj };
  });

  scored.sort((a, b) => b.adj - a.adj);
  const topAdj = scored[0].adj;
  const floor = topAdj - 13;
  const topTier = scored.filter(s => s.adj >= floor).slice(0, 10);

  // Weighted random draw across the top tier so every strong match gets a fair turn
  let totalWeight = 0;
  const weights = topTier.map(entry => {
    const w = Math.pow(Math.max(1, entry.adj - floor + 2), 1.5);
    totalWeight += w;
    return w;
  });

  let roll = Math.random() * totalWeight;
  let chosen = topTier[0].cand;
  for (let i = 0; i < topTier.length; i++) {
    roll -= weights[i];
    if (roll <= 0) {
      chosen = topTier[i].cand;
      break;
    }
  }

  if (usedUuidCounts) {
    usedUuidCounts.set(chosen.item.uuid, (usedUuidCounts.get(chosen.item.uuid) || 0) + 1);
  }
  if (usedBuckets && chosen.bucket) {
    usedBuckets.set(chosen.bucket, (usedBuckets.get(chosen.bucket) || 0) + 1);
  }
  return chosen;
}

/**
 * Reorders a sorted candidate list with gentle band shuffling so clicking the dice (reroll)
 * surfaces varied categories and fresh options instead of repeating the same alphabetical top 2.
 */
function diversifyCandidateOrder(sortedCandidates, firstChosenUuid = null) {
  if (!sortedCandidates.length) return [];
  const rest = firstChosenUuid
    ? sortedCandidates.filter(c => c.item.uuid !== firstChosenUuid)
    : sortedCandidates.slice();

  // Shuffle within 10-point score tiers so rerolls stay high-quality yet varied
  const out = [];
  let i = 0;
  while (i < rest.length) {
    const bandTop = rest[i].score;
    const band = [];
    while (i < rest.length && rest[i].score >= bandTop - 10 && band.length < 12) {
      band.push(rest[i++]);
    }
    shuffleArrayInPlace(band);
    for (const b of band) out.push(b);
  }
  return out;
}

function buildRankedListsForPc(pool, pc, targetLevel) {
  const perms = [];
  const cons = [];
  for (const item of pool) {
    const res = scoreItemForPc(item, pc, targetLevel);
    if (!res) continue;
    if (item.isConsumable) cons.push(res);
    else perms.push(res);
  }
  perms.sort((a, b) => b.score - a.score);
  cons.sort((a, b) => b.score - a.score);
  return { perms, cons };
}

function getFolderChain(folder) {
  const chain = [];
  let cur = folder;
  let depth = 0;
  while (cur && depth < 8) {
    chain.unshift(cur);
    cur = cur.folder || null;
    depth++;
  }
  return chain;
}

function getFolderPath(folder) {
  return getFolderChain(folder).map(f => f.name).join(" / ");
}

/**
 * Groups AP source items into 1-click Foundry folder blocks (Root AP Folder -> optional Subfolders).
 * Clicking the root folder selects every item across the entire AP; clicking a subfolder selects just that chapter/level.
 */
function groupSwapItemsByFolder(entries, selectedSet, query) {
  const q = (query || "").trim().toLowerCase();
  const rootMap = new Map();

  for (const entry of entries) {
    const chain = getFolderChain(entry.folder);
    const fullPath = chain.map(f => f.name).join(" / ") || "(Ungrouped)";
    if (q && !entry.name.toLowerCase().includes(q) && !fullPath.toLowerCase().includes(q)) {
      continue;
    }

    const rootId = chain.length > 0 ? chain[0].id : "__root__";
    const rootName = chain.length > 0 ? chain[0].name : "(Ungrouped)";
    if (!rootMap.has(rootId)) {
      rootMap.set(rootId, {
        folderId: rootId,
        folderName: rootName,
        directItems: [],
        subMap: new Map(),
        allIds: []
      });
    }
    const rootGroup = rootMap.get(rootId);
    rootGroup.allIds.push(entry.id);

    const itemObj = {
      id: entry.id,
      name: entry.name,
      sub: entry.sub || "",
      checked: selectedSet.has(entry.id)
    };

    if (chain.length <= 1) {
      rootGroup.directItems.push(itemObj);
    } else {
      const leafId = chain[chain.length - 1].id;
      const subName = chain.slice(1).map(f => f.name).join(" / ");
      if (!rootGroup.subMap.has(leafId)) {
        rootGroup.subMap.set(leafId, { folderId: leafId, folderName: subName, items: [] });
      }
      rootGroup.subMap.get(leafId).items.push(itemObj);
    }
  }

  return Array.from(rootMap.values())
    .sort((a, b) => {
      if (a.folderId === "__root__") return 1;
      if (b.folderId === "__root__") return -1;
      return a.folderName.localeCompare(b.folderName);
    })
    .map(g => {
      g.directItems.sort((a, b) => a.name.localeCompare(b.name));
      const subfolders = Array.from(g.subMap.values())
        .sort((a, b) => a.folderName.localeCompare(b.folderName))
        .map(sf => {
          sf.items.sort((a, b) => a.name.localeCompare(b.name));
          const sel = sf.items.filter(i => i.checked).length;
          return {
            folderId: sf.folderId,
            folderName: sf.folderName,
            items: sf.items,
            selectedCount: sel,
            totalCount: sf.items.length,
            allSelected: sf.items.length > 0 && sel === sf.items.length,
            isPartial: sel > 0 && sel < sf.items.length
          };
        });

      const totalCount = g.allIds.length;
      const selectedCount = g.allIds.filter(id => selectedSet.has(id)).length;
      return {
        folderId: g.folderId,
        folderName: g.folderName,
        allIds: g.allIds,
        directItems: g.directItems,
        hasDirectItems: g.directItems.length > 0,
        subfolders,
        hasSubfolders: subfolders.length > 0,
        selectedCount,
        totalCount,
        allSelected: totalCount > 0 && selectedCount === totalCount,
        isPartial: selectedCount > 0 && selectedCount < totalCount
      };
    });
}

function formatSignedCpDelta(deltaCp) {
  const rounded = Math.round(Number(deltaCp) || 0);
  if (rounded === 0) return "0 gp";
  const sign = rounded > 0 ? "+" : "-";
  return `${sign}${formatCp(Math.abs(rounded))}`;
}

/**
 * Scores a candidate replacement item for a specific PC when replacing `oldItem`.
 * Strictly enforces:
 *  - Never suggests `unique` items or 0-value items
 *  - Matches Permanent <-> Permanent and Consumable <-> Consumable
 *  - Strongly favors exact same level (±1 fallback) and similar gp price
 */
function buildSwapCandidatesForPc(pool, oldItem, pc) {
  const oldName = String(oldItem.name || "").toLowerCase().trim();
  const candidates = [];

  for (const cand of pool) {
    if (cand.rarity === "unique" || cand.priceCp <= 0) continue;
    if (cand.isConsumable !== oldItem.isConsumable) continue;
    if (cand.uuid === oldItem.uuid || cand.name.toLowerCase().trim() === oldName) continue;

    const lvlDiff = Math.abs(cand.level - oldItem.level);
    if (lvlDiff > 1) continue;

    const baseFit = scoreItemForPc(cand, pc, oldItem.level);
    if (!baseFit) continue;

    let total = baseFit.score;
    // Strongly prioritize exact same level
    total += lvlDiff === 0 ? 32 : 8;

    // Prioritize similar gp budget so AP treasure progression stays balanced
    if (oldItem.priceCp > 0) {
      const ratio = Math.abs(cand.priceCp - oldItem.priceCp) / oldItem.priceCp;
      if (ratio <= 0.25) total += 24;
      else if (ratio <= 0.5) total += 12;
      else if (ratio > 1.2) total -= 18;
    }

    candidates.push({
      item: cand,
      score: total,
      bucket: baseFit.bucket,
      reason: baseFit.reason
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

/**
 * Evaluates whether an existing AP item already fits any PC in the active party.
 */
function evaluateExistingItemFit(itemMeta, pcProfiles) {
  let bestScore = 0;
  let bestPc = null;
  let bestReason = "";
  for (const pc of pcProfiles) {
    const res = scoreItemForPc(itemMeta, pc, itemMeta.level, { deterministic: true });
    if (res && res.score > bestScore) {
      bestScore = res.score;
      bestPc = pc;
      bestReason = res.reason;
    }
  }
  const fitsParty = bestScore >= 36 && Boolean(bestPc);
  return {
    fitsParty,
    fitScore: Math.round(bestScore),
    fitLabel: fitsParty
      ? `Fits ${bestPc.name} (${bestReason})`
      : (bestPc ? `Weak fit (${bestPc.name})` : "Unused by party")
  };
}

/**
 * Inspects a candidate AP item document and either protects/skips it or returns normalized metadata.
 * Guardrails:
 *  - NEVER allows swapping `unique` rarity items (story artifacts/relics)
 *  - NEVER allows swapping 0-value items (story clues/keys/plot tokens)
 *  - Skips coins/treasure, fundamental runes, and mundane Lv 0 non-magical/non-consumable gear
 */
function inspectApLootDocument(doc, protectedStats, fallbackUuid = "", spellLookup = null) {
  if (!doc || doc.documentName !== "Item") return null;
  if (!LOOT_ITEM_TYPES.has(doc.type)) return null;

  const rarity = String(doc.rarity || doc.system?.traits?.rarity || "common").toLowerCase();
  if (rarity === "unique") {
    protectedStats.unique++;
    return null;
  }

  const priceCp = priceObjToCp(doc.system?.price?.value ?? doc.price?.value);
  if (priceCp <= 0) {
    protectedStats.zeroValue++;
    return null;
  }

  if (EXCLUDED_ITEM_NAME_RE.test(String(doc.name || "").trim())) {
    protectedStats.fundamental++;
    return null;
  }

  const meta = extractItemMeta(doc, fallbackUuid || doc.uuid || "", spellLookup);
  const hasSpecialTrait = meta.traits.includes("magical") || meta.traits.includes("alchemical");
  if (meta.level <= 0 && !meta.isConsumable && !hasSpecialTrait) {
    return null;
  }

  return meta;
}

/* ------------------------------------------------------------------------- */
/* PartyLootApp (ApplicationV2 — Strictly GM-Only, Zero Idle Hooks)          */
/* ------------------------------------------------------------------------- */

export class PartyLootApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "pf2e-party-loot",
    tag: "section",
    classes: ["pf2e-gm-utility", "pf2e-loot-window"],
    window: {
      title: "PF2E_AWESOME_GM.PartyLoot.Title",
      icon: "fa-solid fa-gem",
      resizable: true
    },
    position: {
      width: 860,
      height: 400
    },
    actions: {
      switchTab: PartyLootApp._onSwitchTab,
      togglePc: PartyLootApp._onTogglePc,
      togglePcPanel: PartyLootApp._onTogglePcPanel,
      toggleShowAllPcs: PartyLootApp._onToggleShowAllPcs,
      scanParty: PartyLootApp._onScanParty,
      togglePick: PartyLootApp._onTogglePick,
      rerollPick: PartyLootApp._onRerollPick,
      rerollPc: PartyLootApp._onRerollPc,
      inspectItem: PartyLootApp._onInspectItem,
      selectAllPicks: PartyLootApp._onSelectAllPicks,
      selectNonePicks: PartyLootApp._onSelectNonePicks,
      autoFillCoins: PartyLootApp._onAutoFillCoins,
      exportLoot: PartyLootApp._onExportLoot,
      selectAllSwapSource: PartyLootApp._onSelectAllSwapSource,
      clearAllSwapSource: PartyLootApp._onClearAllSwapSource,
      toggleSwapFolder: PartyLootApp._onToggleSwapFolder,
      scanApLoot: PartyLootApp._onScanApLoot,
      toggleSwapFilter: PartyLootApp._onToggleSwapFilter,
      selectAllSwaps: PartyLootApp._onSelectAllSwaps,
      selectNoneSwaps: PartyLootApp._onSelectNoneSwaps,
      toggleSwapRow: PartyLootApp._onToggleSwapRow,
      rerollSwap: PartyLootApp._onRerollSwap,
      applySwapsInPlace: PartyLootApp._onApplySwapsInPlace,
      createSwapLootActor: PartyLootApp._onCreateSwapLootActor,
      createSwapJournal: PartyLootApp._onCreateSwapJournal
    }
  };

  static PARTS = {
    main: {
      template: `modules/${MODULE_ID}/templates/party-loot.hbs`,
      scrollable: [
        ".ploot-scroll-body",
        "[data-ploot-scroll-key='lootActors']",
        "[data-ploot-scroll-key='scenes']",
        "[data-ploot-scroll-key='npcFolders']",
        "[data-ploot-scroll-key='journals']"
      ]
    }
  };

  constructor(options = {}) {
    super(options);
    this._tab = "generate"; // "generate" | "swap"
    this._selectedPcIds = null; // Set<string> initialized lazily from party
    this._pcPanelExpanded = true;
    this._showAllPcs = false;
    this._minLvl = null;
    this._maxLvl = null;
    this._rarity = "uncommon";
    this._permPerPc = 2;
    this._consPerPc = 2;
    this._budgetScope = "hoard";
    this._bonusCoinsGp = 0;
    this._destMode = "new-loot"; // "new-loot" | "existing"
    this._newLootName = "";
    this._shareNewLoot = true;
    this._targetLootId = "";
    this._isScanning = false;
    this._hasScanned = false;
    this._pcResults = [];
    this._savedScrollTop = 0;
    this._savedInnerScrolls = {};

    // Tab 2: Swap AP Loot state
    this._swapOpenSections = { lootActors: false, scenes: false, npcFolders: false, journals: false };
    this._swapSearch = "";
    this._restoreSwapSearchPos = null;
    this._swapRarity = "uncommon";
    this._swapLootActorIds = new Set();
    this._swapSceneIds = new Set();
    this._swapNpcFolderIds = new Set();
    this._swapJournalIds = new Set();
    this._swapOnlyPoorFit = false;
    this._isScanningSwaps = false;
    this._hasScannedSwaps = false;
    this._swapProtectedStats = { unique: 0, zeroValue: 0, fundamental: 0 };
    this._swapRows = [];
    this._swapPcProfiles = [];
    this._swapPool = [];
  }

  render(options = {}, _legacyOptions = {}) {
    if (typeof options === "boolean") options = { force: options };
    ensurePartyLootStylesheet();
    return super.render(options, _legacyOptions);
  }

  async toggle() {
    if (!game.user?.isGM) return;
    if (!isPartyLootEnabled()) {
      ui.notifications?.warn("Enable 'Party Loot Generator' in Module Settings first.");
      return;
    }
    await ensurePartyLootStylesheet();
    if (this.rendered) await this.close();
    else this.render({ force: true });
  }

  _preRender(context, options) {
    const root = this.element;
    if (root) {
      const scrollEl = root.querySelector(".ploot-scroll-body");
      if (scrollEl) this._savedScrollTop = scrollEl.scrollTop;
      for (const el of root.querySelectorAll("[data-ploot-scroll-key]")) {
        const key = el.dataset.plootScrollKey;
        if (key) this._savedInnerScrolls[key] = el.scrollTop;
      }
      for (const d of root.querySelectorAll("[data-ploot-section]")) {
        const key = d.dataset.plootSection;
        if (key) this._swapOpenSections[key] = Boolean(d.open);
      }
    }
    return super._preRender?.(context, options);
  }

  _collectSwapSources() {
    const q = (this._swapSearch || "").trim().toLowerCase();

    const lootEntries = (game.actors || [])
      .filter(a => a.type === "loot")
      .map(a => {
        const count = (a.items || []).filter(i => LOOT_ITEM_TYPES.has(i.type)).length;
        const kind = a.system?.lootSheetType === "Merchant" ? "Merchant" : "Loot";
        return {
          id: a.id,
          name: a.name,
          sub: `${kind} · ${count} item${count === 1 ? "" : "s"}`,
          folder: a.folder || null
        };
      });
    const lootActorGroups = groupSwapItemsByFolder(lootEntries, this._swapLootActorIds, q);

    const sceneEntries = (game.scenes || []).map(s => ({
      id: s.id,
      name: s.name,
      sub: "",
      folder: s.folder || null
    }));
    const sceneGroups = groupSwapItemsByFolder(sceneEntries, this._swapSceneIds, q);

    // Group NPC folders by their top-level AP parent folder (if nested) so an entire AP's NPC folders can be toggled in 1 click
    const npcCountByFolder = new Map();
    let ungroupedNpcCount = 0;
    for (const actor of game.actors || []) {
      if (actor.type !== "npc") continue;
      if (actor.folder?.id) {
        npcCountByFolder.set(actor.folder.id, (npcCountByFolder.get(actor.folder.id) || 0) + 1);
      } else {
        ungroupedNpcCount++;
      }
    }

    const npcByRoot = new Map();
    for (const f of game.folders || []) {
      if (f.type !== "Actor") continue;
      const count = npcCountByFolder.get(f.id) || 0;
      if (count === 0) continue;
      const chain = getFolderChain(f);
      const fullPath = chain.map(x => x.name).join(" / ");
      if (q && !fullPath.toLowerCase().includes(q)) continue;

      const root = chain[0];
      if (!npcByRoot.has(root.id)) {
        npcByRoot.set(root.id, { folderId: root.id, folderName: root.name, items: [] });
      }
      npcByRoot.get(root.id).items.push({
        id: f.id,
        name: chain.length > 1 ? chain.slice(1).map(x => x.name).join(" / ") : f.name,
        sub: `${count} NPC${count === 1 ? "" : "s"}`,
        checked: this._swapNpcFolderIds.has(f.id)
      });
    }

    // Multi-subfolder APs get their own 1-click root folder block; standalone top-level folders group neatly together
    const npcFolderGroups = [];
    const standaloneNpcFolders = [];
    for (const grp of npcByRoot.values()) {
      if (grp.items.length > 1) {
        grp.items.sort((a, b) => a.name.localeCompare(b.name));
        const allIds = grp.items.map(i => i.id);
        const sel = grp.items.filter(i => i.checked).length;
        npcFolderGroups.push({
          folderId: grp.folderId,
          folderName: grp.folderName,
          allIds,
          directItems: grp.items,
          hasDirectItems: true,
          subfolders: [],
          hasSubfolders: false,
          selectedCount: sel,
          totalCount: grp.items.length,
          allSelected: sel === grp.items.length,
          isPartial: sel > 0 && sel < grp.items.length
        });
      } else {
        standaloneNpcFolders.push(grp.items[0]);
      }
    }
    npcFolderGroups.sort((a, b) => a.folderName.localeCompare(b.folderName));

    if (ungroupedNpcCount > 0 && (!q || "ungrouped".includes(q))) {
      standaloneNpcFolders.push({
        id: "__ungrouped_npcs__",
        name: "(Ungrouped NPCs)",
        sub: `${ungroupedNpcCount} NPC${ungroupedNpcCount === 1 ? "" : "s"}`,
        checked: this._swapNpcFolderIds.has("__ungrouped_npcs__")
      });
    }
    if (standaloneNpcFolders.length > 0) {
      standaloneNpcFolders.sort((a, b) => {
        if (a.id === "__ungrouped_npcs__") return 1;
        if (b.id === "__ungrouped_npcs__") return -1;
        return a.name.localeCompare(b.name);
      });
      const sel = standaloneNpcFolders.filter(i => i.checked).length;
      npcFolderGroups.push({
        folderId: "__standalone_npcs__",
        folderName: npcFolderGroups.length > 0 ? "Other NPC Folders" : "NPC Folders",
        allIds: standaloneNpcFolders.map(i => i.id),
        directItems: standaloneNpcFolders,
        hasDirectItems: true,
        subfolders: [],
        hasSubfolders: false,
        selectedCount: sel,
        totalCount: standaloneNpcFolders.length,
        allSelected: sel === standaloneNpcFolders.length,
        isPartial: sel > 0 && sel < standaloneNpcFolders.length
      });
    }

    const journalEntries = (game.journal || []).map(j => ({
      id: j.id,
      name: j.name,
      sub: "",
      folder: j.folder || null
    }));
    const journalGroups = groupSwapItemsByFolder(journalEntries, this._swapJournalIds, q);

    return { lootActorGroups, sceneGroups, npcFolderGroups, journalGroups };
  }

  _ensureDefaults() {
    const allPcs = (game.actors || []).filter(a => a.type === "character");
    const mainParty = getMainPartyInfo();
    const partyIdSet = new Set(mainParty.actors.map(a => a.id));
    if (!this._selectedPcIds) {
      this._selectedPcIds = new Set(mainParty.actors.map(a => a.id));
    } else {
      // Remove stale IDs
      for (const id of Array.from(this._selectedPcIds)) {
        if (!game.actors?.get(id)) this._selectedPcIds.delete(id);
      }
    }

    const activePcs = allPcs.filter(a => this._selectedPcIds.has(a.id));
    const avgLvl = activePcs.length > 0
      ? Math.round(activePcs.reduce((s, a) => s + Number(a.level || 1), 0) / activePcs.length)
      : 1;

    if (this._minLvl === null) this._minLvl = Math.max(1, avgLvl - 1);
    if (this._maxLvl === null) this._maxLvl = Math.min(20, avgLvl + 1);
    if (!this._newLootName) this._newLootName = `Level ${avgLvl} Party Hoard`;

    return { allPcs, mainParty, partyIdSet, activePcs, avgLvl };
  }

  async _prepareContext(_options) {
    const { allPcs, mainParty, partyIdSet, activePcs, avgLvl } = this._ensureDefaults();

    const toChip = (a, isPartyMember) => ({
      id: a.id,
      name: a.name,
      level: Number(a.level || 1),
      isPartyMember,
      selected: this._selectedPcIds.has(a.id)
    });

    const partyPcs = allPcs
      .filter(a => partyIdSet.has(a.id))
      .sort((a, b) => a.name.localeCompare(b.name));
    const otherPcs = allPcs
      .filter(a => !partyIdSet.has(a.id))
      .sort((a, b) => a.name.localeCompare(b.name));

    const partyChips = partyPcs.map(a => toChip(a, true));
    // Show non-party PCs only when "Show All PCs" is toggled ON (or if a non-party PC is currently selected)
    const visibleOtherChips = this._showAllPcs
      ? otherPcs.map(a => toChip(a, false))
      : otherPcs.filter(a => this._selectedPcIds.has(a.id)).map(a => toChip(a, false));

    const selectedSummaryText = activePcs
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(a => a.name)
      .join(", ");

    // Compute selected totals & PF2e Table 10-9 budget meter
    let permCount = 0;
    let permCp = 0;
    let consCount = 0;
    let consCp = 0;
    for (const group of this._pcResults) {
      for (const p of group.picks) {
        if (!p.selected) continue;
        const lineCp = p.priceCp * Math.max(1, Number(p.qty) || 1);
        if (p.kind === "consumable") {
          consCount += Math.max(1, Number(p.qty) || 1);
          consCp += lineCp;
        } else {
          permCount += Math.max(1, Number(p.qty) || 1);
          permCp += lineCp;
        }
      }
    }
    const coinsCp = Math.max(0, Math.round(Number(this._bonusCoinsGp) || 0)) * 100;
    const totalCp = permCp + consCp + coinsCp;
    const totalItemsCount = permCount + consCount;
    const partySize = Math.max(1, activePcs.length || this._pcResults.length || 4);
    const targetBudgetGp = computeBudgetGp(avgLvl, partySize, this._budgetScope);
    const budgetPct = Math.min(100, Math.round((totalCp / (targetBudgetGp * 100)) * 100));
    const isOverBudget = totalCp > targetBudgetGp * 100 * 1.15;

    // Existing Loot & Merchant actors for destination dropdown
    const existingLootActors = (game.actors || [])
      .filter(a => a.type === "loot")
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(a => ({
        id: a.id,
        name: `${a.name}${a.system?.lootSheetType === "Merchant" ? " (Merchant Shop)" : " (Loot)"}`,
        selected: a.id === this._targetLootId
      }));
    if (!this._targetLootId && existingLootActors.length > 0) {
      this._targetLootId = existingLootActors[0].id;
      existingLootActors[0].selected = true;
    }

    // Tab 2: Swap AP Loot context
    const swapSources = this._tab === "swap"
      ? this._collectSwapSources()
      : { lootActorGroups: [], sceneGroups: [], npcFolderGroups: [], journalGroups: [] };
    const swapSelectedSourcesCount = this._swapLootActorIds.size
      + this._swapSceneIds.size
      + this._swapNpcFolderIds.size
      + this._swapJournalIds.size;

    const visibleSwapRows = this._swapRows
      .filter(r => !this._swapOnlyPoorFit || !r.fitsParty || r.selected)
      .map(r => ({
        ...r,
        hasMultiple: r.qty > 1,
        canToggle: !r.applied && Boolean(r.replacement),
        oldIsUncommon: r.oldItem.rarity && r.oldItem.rarity !== "common",
        newIsUncommon: r.replacement?.rarity && r.replacement.rarity !== "common",
        pcChoices: this._swapPcProfiles.map(pc => ({
          id: pc.id,
          name: pc.name,
          selected: pc.id === r.targetPcId
        })),
        deltaText: r.replacement
          ? formatSignedCpDelta((r.replacement.priceCp - r.oldItem.priceCp) * r.qty)
          : ""
      }));

    let swapCheckedCount = 0;
    let swapInPlaceCount = 0;
    let swapOldCp = 0;
    let swapNewCp = 0;
    for (const r of this._swapRows) {
      if (!r.selected || !r.replacement || r.applied) continue;
      swapCheckedCount++;
      if (r.canApplyInPlace) swapInPlaceCount++;
      swapOldCp += r.oldItem.priceCp * r.qty;
      swapNewCp += r.replacement.priceCp * r.qty;
    }
    const swapDeltaCp = swapNewCp - swapOldCp;
    const hasProtectedSkipped = (this._swapProtectedStats.unique + this._swapProtectedStats.zeroValue) > 0;

    return {
      isGenerateTab: this._tab === "generate",
      isSwapTab: this._tab === "swap",
      partyLabel: mainParty.label,
      partyChips,
      hasPartyChips: partyChips.length > 0,
      otherChips: visibleOtherChips,
      hasVisibleOtherChips: visibleOtherChips.length > 0,
      otherPcCount: otherPcs.length,
      hasOtherPcs: otherPcs.length > 0,
      pcPanelExpanded: this._pcPanelExpanded,
      showAllPcs: this._showAllPcs,
      selectedSummaryText,
      hasPcs: allPcs.length > 0,
      selectedPcCount: activePcs.length,
      avgLvl,
      minLvl: this._minLvl,
      maxLvl: this._maxLvl,
      rarities: LOOT_RARITIES.map(r => ({ ...r, selected: r.id === this._rarity })),
      permPerPc: this._permPerPc,
      consPerPc: this._consPerPc,
      budgetScopes: BUDGET_SCOPES.map(s => ({ ...s, selected: s.id === this._budgetScope })),
      isScanning: this._isScanning,
      hasScanned: this._hasScanned,
      pcResults: this._pcResults.map(g => ({
        pc: g.pc,
        picks: g.picks.map(p => ({
          ...p,
          isUncommon: p.rarity && p.rarity !== "common"
        }))
      })),
      hasResults: this._pcResults.length > 0,
      permCount,
      permValueText: formatCp(permCp),
      consCount,
      consValueText: formatCp(consCp),
      bonusCoinsGp: this._bonusCoinsGp,
      totalValueText: formatCp(totalCp),
      totalItemsCount,
      targetBudgetText: `${targetBudgetGp.toLocaleString()} gp`,
      budgetPct,
      isOverBudget,
      isNewLootMode: this._destMode === "new-loot",
      isExistingMode: this._destMode === "existing",
      newLootName: this._newLootName,
      shareNewLoot: this._shareNewLoot,
      existingLootActors,
      hasExistingLoot: existingLootActors.length > 0,
      canExport: totalItemsCount > 0 || coinsCp > 0,

      // Tab 2 (Swap AP Loot)
      swapSources,
      hasSwapLootActors: swapSources.lootActorGroups.length > 0,
      hasSwapScenes: swapSources.sceneGroups.length > 0,
      hasSwapNpcFolders: swapSources.npcFolderGroups.length > 0,
      hasSwapJournals: swapSources.journalGroups.length > 0,
      swapOpenSections: { ...this._swapOpenSections },
      swapLootCount: this._swapLootActorIds.size,
      swapSceneCount: this._swapSceneIds.size,
      swapNpcFolderCount: this._swapNpcFolderIds.size,
      swapJournalCount: this._swapJournalIds.size,
      swapSelectedSourcesCount,
      swapSearch: this._swapSearch,
      swapRarities: LOOT_RARITIES.filter(r => r.id !== "all").map(r => ({ ...r, selected: r.id === this._swapRarity })),
      swapOnlyPoorFit: this._swapOnlyPoorFit,
      isScanningSwaps: this._isScanningSwaps,
      hasScannedSwaps: this._hasScannedSwaps,
      swapProtectedStats: this._swapProtectedStats,
      hasProtectedSkipped,
      hasProtectedUnique: this._swapProtectedStats.unique > 0,
      hasProtectedZero: this._swapProtectedStats.zeroValue > 0,
      swapRows: visibleSwapRows,
      hasSwapRows: this._swapRows.length > 0,
      hasVisibleSwapRows: visibleSwapRows.length > 0,
      swapTotalFound: this._swapRows.length,
      swapCheckedCount,
      swapInPlaceCount,
      canApplySwapsInPlace: swapInPlaceCount > 0,
      canExportSwaps: swapCheckedCount > 0,
      swapOldValueText: formatCp(swapOldCp),
      swapNewValueText: formatCp(swapNewCp),
      swapDeltaText: formatSignedCpDelta(swapDeltaCp),
      swapDeltaOver: swapOldCp > 0 && swapDeltaCp > swapOldCp * 0.25
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const root = this.element;
    if (!root) return;

    const scrollEl = root.querySelector(".ploot-scroll-body");
    if (scrollEl && this._savedScrollTop > 0) scrollEl.scrollTop = this._savedScrollTop;

    // Restore inner scroll positions for Tab 2 source accordions
    for (const el of root.querySelectorAll("[data-ploot-scroll-key]")) {
      const key = el.dataset.plootScrollKey;
      const saved = key ? this._savedInnerScrolls[key] : 0;
      if (saved > 0) el.scrollTop = saved;
    }

    // Prevent All / None buttons inside <summary> from toggling <details>
    for (const btn of root.querySelectorAll(".ploot-src-actions button")) {
      btn.addEventListener("click", (e) => { e.preventDefault(); });
    }

    // Persist Tab 2 accordion open state + auto-scroll newly expanded sections into view
    for (const details of root.querySelectorAll("[data-ploot-section]")) {
      const key = details.dataset.plootSection;
      if (!key) continue;
      details.addEventListener("toggle", () => {
        this._swapOpenSections[key] = Boolean(details.open);
        if (details.open && scrollEl) {
          requestAnimationFrame(() => {
            const cRect = scrollEl.getBoundingClientRect();
            const dRect = details.getBoundingClientRect();
            if (dRect.bottom > cRect.bottom) {
              const overflow = dRect.bottom - cRect.bottom + 12;
              const maxAdv = Math.max(0, dRect.top - cRect.top - 8);
              scrollEl.scrollTo({ top: scrollEl.scrollTop + Math.min(overflow, maxAdv), behavior: "smooth" });
            }
          });
        }
      });
    }

    // Tab 2 search input (preserve cursor focus)
    const swapSearchEl = root.querySelector("[data-ploot-swap-search]");
    if (swapSearchEl) {
      if (this._restoreSwapSearchPos != null) {
        swapSearchEl.focus();
        try { swapSearchEl.setSelectionRange(this._restoreSwapSearchPos, this._restoreSwapSearchPos); } catch { /* ignore */ }
        this._restoreSwapSearchPos = null;
      }
      swapSearchEl.addEventListener("input", () => {
        this._swapSearch = swapSearchEl.value;
        this._restoreSwapSearchPos = swapSearchEl.selectionStart ?? swapSearchEl.value.length;
        this.render({ force: false });
      });
    }

    // Tab 2 source checkboxes
    for (const cb of root.querySelectorAll("[data-ploot-src-type]")) {
      cb.addEventListener("change", () => {
        const type = cb.dataset.plootSrcType;
        const id = cb.dataset.plootSrcId;
        const set = this._getSwapSourceSet(type);
        if (!set || !id) return;
        if (cb.checked) set.add(id);
        else set.delete(id);
        this.render({ force: false });
      });
    }

    // Tab 2 replacement target PC selectors
    for (const sel of root.querySelectorAll("[data-ploot-swap-pc]")) {
      sel.addEventListener("change", () => {
        const swapId = sel.dataset.plootSwapPc;
        const pcId = sel.value;
        const row = this._swapRows.find(r => r.swapId === swapId);
        const pc = this._swapPcProfiles.find(p => p.id === pcId);
        if (!row || !pc) return;
        row.targetPcId = pc.id;
        row.targetPcName = pc.name;
        const cands = buildSwapCandidatesForPc(this._swapPool, row.oldItem, pc);
        const usedUuidCounts = new Map();
        for (const other of this._swapRows) {
          if (other.swapId !== swapId && other.replacement?.uuid) {
            usedUuidCounts.set(other.replacement.uuid, (usedUuidCounts.get(other.replacement.uuid) || 0) + 1);
          }
        }
        const picked = selectVariedCandidate(cands, { usedUuidCounts, isConsumable: row.oldItem.isConsumable });
        row.candidates = diversifyCandidateOrder(cands, picked?.item.uuid || null);
        row.cursor = 0;
        row.replacement = picked ? { ...picked.item, reason: picked.reason } : null;
        this.render({ force: false });
      });
    }

    const bind = (sel, evt, fn) => {
      const el = root.querySelector(sel);
      if (el) el.addEventListener(evt, () => fn(el));
    };

    bind("[data-ploot-opt='swapRarity']", "change", (el) => { this._swapRarity = el.value || "uncommon"; });

    bind("[data-ploot-opt='minLvl']", "change", (el) => { this._minLvl = Math.max(0, Math.min(20, Number(el.value) || 0)); });
    bind("[data-ploot-opt='maxLvl']", "change", (el) => { this._maxLvl = Math.max(0, Math.min(20, Number(el.value) || 1)); });
    bind("[data-ploot-opt='rarity']", "change", (el) => { this._rarity = el.value || "uncommon"; });
    bind("[data-ploot-opt='permPerPc']", "change", (el) => { this._permPerPc = Math.max(0, Math.min(6, Number(el.value) || 0)); });
    bind("[data-ploot-opt='consPerPc']", "change", (el) => { this._consPerPc = Math.max(0, Math.min(6, Number(el.value) || 0)); });
    bind("[data-ploot-opt='budgetScope']", "change", (el) => {
      this._budgetScope = el.value;
      this.render({ force: false });
    });
    bind("[data-ploot-opt='bonusCoinsGp']", "change", (el) => {
      this._bonusCoinsGp = Math.max(0, Math.round(Number(el.value) || 0));
      this.render({ force: false });
    });
    bind("[data-ploot-opt='destMode']", "change", (el) => {
      this._destMode = el.value;
      this.render({ force: false });
    });
    bind("[data-ploot-opt='newLootName']", "input", (el) => { this._newLootName = el.value; });
    bind("[data-ploot-opt='shareNewLoot']", "change", (el) => { this._shareNewLoot = Boolean(el.checked); });
    bind("[data-ploot-opt='targetLootId']", "change", (el) => { this._targetLootId = el.value; });

    for (const qtyEl of root.querySelectorAll("[data-ploot-qty]")) {
      qtyEl.addEventListener("change", () => {
        const pickId = qtyEl.dataset.plootQty;
        const val = Math.max(1, Math.min(20, Math.round(Number(qtyEl.value) || 1)));
        for (const g of this._pcResults) {
          const p = g.picks.find(x => x.pickId === pickId);
          if (p) { p.qty = val; break; }
        }
        this.render({ force: false });
      });
    }
  }

  /* ----------------------------------------------------------------------- */
  /* Action Handlers                                                         */
  /* ----------------------------------------------------------------------- */

  _getSwapSourceSet(type) {
    if (type === "lootActor") return this._swapLootActorIds;
    if (type === "scene") return this._swapSceneIds;
    if (type === "npcFolder") return this._swapNpcFolderIds;
    if (type === "journal") return this._swapJournalIds;
    return null;
  }

  static _onSwitchTab(_e, target) {
    const tab = target.dataset.tab;
    if (tab !== "generate" && tab !== "swap") return;
    this._tab = tab;
    this._savedScrollTop = 0;
    if (tab === "swap" && Number(this.position?.height || 0) < 620) {
      this.setPosition({ height: 690 });
    }
    this.render({ force: false });
  }

  static _onSelectAllSwapSource(_e, target) {
    const type = target.dataset.srcType;
    const sources = this._collectSwapSources();
    const set = this._getSwapSourceSet(type);
    if (!set) return;
    const groupMap = {
      lootActor: sources.lootActorGroups,
      scene: sources.sceneGroups,
      npcFolder: sources.npcFolderGroups,
      journal: sources.journalGroups
    };
    for (const grp of groupMap[type] || []) {
      for (const id of grp.allIds) set.add(id);
    }
    this.render({ force: false });
  }

  static _onClearAllSwapSource(_e, target) {
    const type = target.dataset.srcType;
    const set = this._getSwapSourceSet(type);
    if (!set) return;
    set.clear();
    this.render({ force: false });
  }

  static _onToggleSwapFolder(_e, target) {
    const type = target.dataset.srcType;
    const folderId = target.dataset.folderId;
    const scope = target.dataset.folderScope || "root";
    const set = this._getSwapSourceSet(type);
    if (!set || !folderId) return;

    const sources = this._collectSwapSources();
    const groupMap = {
      lootActor: sources.lootActorGroups,
      scene: sources.sceneGroups,
      npcFolder: sources.npcFolderGroups,
      journal: sources.journalGroups
    };
    const groups = groupMap[type] || [];

    let ids = [];
    if (scope === "sub") {
      for (const grp of groups) {
        const sf = grp.subfolders.find(s => s.folderId === folderId);
        if (sf) {
          ids = sf.items.map(i => i.id);
          break;
        }
      }
    } else {
      const grp = groups.find(g => g.folderId === folderId);
      if (grp) ids = grp.allIds;
    }
    if (!ids.length) return;

    const allChecked = ids.every(id => set.has(id));
    for (const id of ids) {
      if (allChecked) set.delete(id);
      else set.add(id);
    }
    this.render({ force: false });
  }

  static async _onScanApLoot() {
    if (!game.user?.isGM || this._isScanningSwaps) return;
    const { activePcs } = this._ensureDefaults();
    if (!activePcs.length) {
      ui.notifications?.warn("Select at least one party PC above first.");
      return;
    }
    const totalSources = this._swapLootActorIds.size
      + this._swapSceneIds.size
      + this._swapNpcFolderIds.size
      + this._swapJournalIds.size;
    if (!totalSources) {
      ui.notifications?.warn("Select at least one Loot Actor, Scene, NPC Folder, or Journal to scan.");
      return;
    }

    this._isScanningSwaps = true;
    this.render({ force: false });

    try {
      const [pcProfiles, spellLookup] = [activePcs.map(profilePcActor), await getSpellIndexCache()];
      const partyTraditions = new Set();
      for (const pc of pcProfiles) {
        for (const t of pc.traditions) partyTraditions.add(t);
      }
      const protectedStats = { unique: 0, zeroValue: 0, fundamental: 0 };
      const rawFound = []; // [{ sourceLabel, sourceKind, actorId, sceneId, tokenId, embeddedItemId, canApplyInPlace, qty, oldItem }]
      const seenWorldActorIds = new Set();

      const collectFromActor = (actor, sourceLabel, sourceKind) => {
        if (!actor) return;
        for (const item of actor.items || []) {
          const meta = inspectApLootDocument(item, protectedStats, "", spellLookup);
          if (!meta) continue;
          rawFound.push({
            sourceLabel,
            sourceKind,
            actorId: actor.id,
            sceneId: null,
            tokenId: null,
            embeddedItemId: item.id,
            canApplyInPlace: Boolean(game.actors?.get(actor.id)),
            qty: Math.max(1, Number(item.system?.quantity ?? 1)),
            oldItem: meta
          });
        }
      };

      // 1. Selected Loot Actors
      for (const id of this._swapLootActorIds) {
        const actor = game.actors?.get(id);
        if (!actor || seenWorldActorIds.has(actor.id)) continue;
        seenWorldActorIds.add(actor.id);
        collectFromActor(actor, actor.name, "Loot Actor");
      }

      // 2. Selected NPC Actor Folders
      for (const folderId of this._swapNpcFolderIds) {
        if (folderId === "__ungrouped_npcs__") {
          for (const actor of game.actors || []) {
            if (actor.type === "npc" && !actor.folder && !seenWorldActorIds.has(actor.id)) {
              seenWorldActorIds.add(actor.id);
              collectFromActor(actor, actor.name, "NPC");
            }
          }
          continue;
        }
        const folder = game.folders?.get(folderId);
        const fLabel = folder ? getFolderPath(folder) : "NPC Folder";
        for (const actor of game.actors || []) {
          if (actor.type === "npc" && actor.folder?.id === folderId && !seenWorldActorIds.has(actor.id)) {
            seenWorldActorIds.add(actor.id);
            collectFromActor(actor, `${fLabel} › ${actor.name}`, "NPC");
          }
        }
      }

      // 3. Selected World Scenes (placed NPC & Loot tokens)
      for (const sceneId of this._swapSceneIds) {
        const scene = game.scenes?.get(sceneId);
        if (!scene) continue;
        const seenInScene = new Set();
        for (const tok of scene.tokens || []) {
          const actor = tok.actor || (tok.actorId ? game.actors?.get(tok.actorId) : null);
          if (!actor || (actor.type !== "npc" && actor.type !== "loot")) continue;
          const isWorldLinked = Boolean(tok.actorLink && game.actors?.get(actor.id));
          if (isWorldLinked && seenWorldActorIds.has(actor.id)) continue;
          const dedupeKey = isWorldLinked ? `actor:${actor.id}` : `tok:${tok.id}`;
          if (seenInScene.has(dedupeKey)) continue;
          seenInScene.add(dedupeKey);
          if (isWorldLinked) seenWorldActorIds.add(actor.id);
          const hasSyntheticActor = Boolean(!isWorldLinked && tok.actor);
          for (const item of actor.items || []) {
            const meta = inspectApLootDocument(item, protectedStats, "", spellLookup);
            if (!meta) continue;
            rawFound.push({
              sourceLabel: `${scene.name} › ${tok.name || actor.name}`,
              sourceKind: actor.type === "loot" ? "Scene Loot" : "Scene NPC",
              actorId: isWorldLinked ? actor.id : null,
              sceneId: hasSyntheticActor ? scene.id : null,
              tokenId: hasSyntheticActor ? tok.id : null,
              embeddedItemId: (isWorldLinked || hasSyntheticActor) ? item.id : null,
              canApplyInPlace: isWorldLinked || hasSyntheticActor,
              qty: Math.max(1, Number(item.system?.quantity ?? 1)),
              oldItem: meta
            });
          }
        }
      }

      // 4. Selected World Journals (@UUID[...] Item links)
      const uuidRe = /@UUID\[([^\]]+)\]/g;
      const journalRefs = []; // [{ uuid, sourceLabel }]
      for (const jId of this._swapJournalIds) {
        const journal = game.journal?.get(jId);
        if (!journal) continue;
        for (const page of journal.pages || []) {
          const html = String(page.text?.content || "");
          if (!html) continue;
          const seenOnPage = new Set();
          let m;
          uuidRe.lastIndex = 0;
          while ((m = uuidRe.exec(html)) !== null) {
            const uuid = m[1].trim();
            if (!uuid || seenOnPage.has(uuid)) continue;
            // Fast pre-filter: only resolve Item UUIDs (skip Actor, Scene, Journal, Macro, RollTable, etc.)
            if (!uuid.includes(".Item.") && !uuid.startsWith("Item.")) continue;
            seenOnPage.add(uuid);
            journalRefs.push({ uuid, sourceLabel: `${journal.name} › ${page.name}` });
          }
        }
      }

      if (journalRefs.length > 0) {
        const uniqueUuids = Array.from(new Set(journalRefs.map(r => r.uuid))).slice(0, 200);
        const resolvedMap = new Map();
        const batchSize = 25;
        for (let i = 0; i < uniqueUuids.length; i += batchSize) {
          const batch = uniqueUuids.slice(i, i + batchSize);
          const docs = await Promise.all(batch.map(u => fromUuid(u).catch(() => null)));
          for (let j = 0; j < batch.length; j++) {
            if (docs[j]) resolvedMap.set(batch[j], docs[j]);
          }
        }
        for (const ref of journalRefs) {
          const doc = resolvedMap.get(ref.uuid);
          const meta = inspectApLootDocument(doc, protectedStats, ref.uuid, spellLookup);
          if (!meta) continue;
          rawFound.push({
            sourceLabel: ref.sourceLabel,
            sourceKind: "Journal",
            actorId: null,
            sceneId: null,
            tokenId: null,
            embeddedItemId: null,
            canApplyInPlace: false,
            qty: 1,
            oldItem: meta
          });
        }
      }

      this._swapProtectedStats = protectedStats;
      this._swapPcProfiles = pcProfiles;

      if (!rawFound.length) {
        this._swapRows = [];
        this._hasScannedSwaps = true;
        const protNote = (protectedStats.unique || protectedStats.zeroValue)
          ? ` (Protected ${protectedStats.unique} Unique and ${protectedStats.zeroValue} zero-value items.)`
          : "";
        ui.notifications?.info(`No swappable non-unique valued AP loot found in selected sources.${protNote}`);
        return;
      }

      // Fetch replacement candidate pool ONLY for exact found item levels (±1)
      let minFound = 20;
      let maxFound = 0;
      const allowedLevels = new Set();
      for (const entry of rawFound) {
        const lvl = entry.oldItem.level;
        minFound = Math.min(minFound, lvl);
        maxFound = Math.max(maxFound, lvl);
        if (lvl > 0) allowedLevels.add(lvl - 1);
        allowedLevels.add(lvl);
        if (lvl < 20) allowedLevels.add(lvl + 1);
      }
      const pool = await fetchCandidatePool({
        minLvl: Math.max(0, minFound - 1),
        maxLvl: Math.min(20, maxFound + 1),
        rarityMode: this._swapRarity,
        allowedLevels,
        excludeUnique: true,
        partyTraditions
      });
      this._swapPool = pool;

      // Sort AP items by level then source name, and assign varied, balanced PC replacements
      rawFound.sort((a, b) => a.oldItem.level - b.oldItem.level || a.sourceLabel.localeCompare(b.sourceLabel));
      const usedUuidCounts = new Map();
      const bucketsByPc = new Map(pcProfiles.map(p => [p.id, new Map()]));
      let pcRoundRobin = Math.floor(Math.random() * pcProfiles.length);
      let swapCounter = 1;

      const rows = [];
      for (const entry of rawFound) {
        const fit = evaluateExistingItemFit(entry.oldItem, pcProfiles);

        // Pick a target PC in balanced round-robin order that actually has same-level candidates
        let chosenPc = null;
        let chosenCands = [];
        for (let attempt = 0; attempt < pcProfiles.length; attempt++) {
          const pc = pcProfiles[(pcRoundRobin + attempt) % pcProfiles.length];
          const cands = buildSwapCandidatesForPc(pool, entry.oldItem, pc);
          if (cands.length > 0) {
            chosenPc = pc;
            chosenCands = cands;
            pcRoundRobin = (pcRoundRobin + attempt + 1) % pcProfiles.length;
            break;
          }
        }
        if (!chosenPc) chosenPc = pcProfiles[0];

        // Diversity-weighted sampling across top tier (deduplicates BOTH permanents AND consumables!)
        const pcBuckets = bucketsByPc.get(chosenPc.id);
        const picked = selectVariedCandidate(chosenCands, {
          usedUuidCounts,
          usedBuckets: pcBuckets,
          isConsumable: entry.oldItem.isConsumable
        });
        const rerollQueue = diversifyCandidateOrder(chosenCands, picked?.item.uuid || null);

        rows.push({
          swapId: `sw-${swapCounter++}`,
          sourceLabel: entry.sourceLabel,
          sourceKind: entry.sourceKind,
          actorId: entry.actorId,
          sceneId: entry.sceneId,
          tokenId: entry.tokenId,
          embeddedItemId: entry.embeddedItemId,
          canApplyInPlace: entry.canApplyInPlace,
          qty: entry.qty,
          oldItem: entry.oldItem,
          fitsParty: fit.fitsParty,
          fitLabel: fit.fitLabel,
          targetPcId: chosenPc.id,
          targetPcName: chosenPc.name,
          candidates: rerollQueue,
          cursor: 0,
          replacement: picked ? { ...picked.item, reason: picked.reason } : null,
          selected: !fit.fitsParty && Boolean(picked),
          applied: false
        });
      }

      this._swapRows = rows;
      this._hasScannedSwaps = true;
      // Collapse source drawers automatically once scan results appear so results are front & center
      this._swapOpenSections = { lootActors: false, scenes: false, npcFolders: false, journals: false };
      this._savedScrollTop = 0;
      if (Number(this.position?.height || 0) < 640) {
        this.setPosition({ height: 700 });
      }
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | AP Loot scan failed:", err);
      ui.notifications?.error("Failed to scan AP loot sources. Check console for details.");
    } finally {
      this._isScanningSwaps = false;
      this.render({ force: false });
    }
  }

  static _onToggleSwapFilter() {
    this._swapOnlyPoorFit = !this._swapOnlyPoorFit;
    this.render({ force: false });
  }

  static _onSelectAllSwaps() {
    for (const r of this._swapRows) {
      if (r.replacement && !r.applied && (!this._swapOnlyPoorFit || !r.fitsParty)) {
        r.selected = true;
      }
    }
    this.render({ force: false });
  }

  static _onSelectNoneSwaps() {
    for (const r of this._swapRows) r.selected = false;
    this.render({ force: false });
  }

  static _onToggleSwapRow(_e, target) {
    const row = this._swapRows.find(r => r.swapId === target.dataset.swapId);
    if (!row || !row.replacement || row.applied) return;
    row.selected = !row.selected;
    this.render({ force: false });
  }

  static _onRerollSwap(_e, target) {
    const row = this._swapRows.find(r => r.swapId === target.dataset.swapId);
    if (!row || !row.candidates?.length) {
      ui.notifications?.info("No alternate same-level replacements matched for this character.");
      return;
    }
    const curUuid = row.replacement?.uuid;
    let next = null;
    for (let tries = 0; tries < row.candidates.length; tries++) {
      if (row.cursor >= row.candidates.length) row.cursor = 0;
      const cand = row.candidates[row.cursor++];
      if (cand && cand.item.uuid !== curUuid) {
        next = cand;
        break;
      }
    }
    if (!next) {
      ui.notifications?.info("No alternate same-level replacements matched for this character.");
      return;
    }
    row.replacement = { ...next.item, reason: next.reason };
    this.render({ force: false });
  }

  static async _onApplySwapsInPlace() {
    if (!game.user?.isGM) return;
    const toApply = this._swapRows.filter(
      r => r.selected && !r.applied && r.canApplyInPlace && r.replacement && r.embeddedItemId && (r.actorId || (r.sceneId && r.tokenId))
    );
    if (!toApply.length) {
      ui.notifications?.warn("No checked actor-based swaps to apply in-place.");
      return;
    }

    const previewLines = toApply
      .map(r => `<li><strong>${escapeHtml(r.sourceLabel)}:</strong> <s>${escapeHtml(r.oldItem.name)}</s> → <strong>${escapeHtml(r.replacement.name)}</strong>${r.qty > 1 ? ` ×${r.qty}` : ""}</li>`)
      .join("");
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: "Apply AP Loot Swaps In-Place" },
      content: `<p>Replace <strong>${toApply.length}</strong> item(s) directly on their Loot / NPC actors?</p><ul style="max-height:240px;overflow-y:auto;padding-left:18px;">${previewLines}</ul>`,
      yes: { label: "Apply Swaps", icon: "fa-solid fa-arrows-rotate" },
      no: { label: "Cancel" },
      rejectClose: false
    });
    if (!confirmed) return;

    let appliedCount = 0;
    for (const row of toApply) {
      const actor = row.actorId
        ? game.actors?.get(row.actorId)
        : game.scenes?.get(row.sceneId)?.tokens?.get(row.tokenId)?.actor;
      const oldDoc = actor?.items?.get(row.embeddedItemId);
      if (!actor || !oldDoc) continue;

      // Double-check Unique and 0-value protection right before mutating
      const liveRarity = String(oldDoc.rarity || oldDoc.system?.traits?.rarity || "common").toLowerCase();
      const livePriceCp = priceObjToCp(oldDoc.system?.price?.value ?? oldDoc.price?.value);
      if (liveRarity === "unique" || livePriceCp <= 0) continue;

      const qty = Math.max(1, Number(oldDoc.system?.quantity ?? row.qty) || 1);
      const obj = await materializeItemObject(row.replacement, qty);
      if (!obj) continue;

      await createEmbeddedItemsSafe(actor, [obj]);
      await oldDoc.delete();
      row.applied = true;
      row.selected = false;
      appliedCount++;
    }

    ui.notifications?.info(`Swapped ${appliedCount} AP loot item(s) in-place!`);
    this.render({ force: false });
  }

  static async _onCreateSwapLootActor() {
    if (!game.user?.isGM) return;
    const chosen = this._swapRows.filter(r => r.selected && !r.applied && r.replacement);
    if (!chosen.length) {
      ui.notifications?.warn("Check at least one swap first.");
      return;
    }

    const { avgLvl } = this._ensureDefaults();
    const created = await Actor.create({
      name: `Tailored AP Replacement Loot (Lvl ${avgLvl})`,
      type: "loot",
      img: "icons/svg/chest.svg",
      ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
      system: { lootSheetType: "Loot" }
    });
    if (!created) return;

    const materialized = await Promise.all(chosen.map(r => materializeItemObject(r.replacement, r.qty)));
    const toCreate = materialized.filter(Boolean);
    if (toCreate.length) await createEmbeddedItemsSafe(created, toCreate);

    ui.notifications?.info(`Created "${created.name}" with ${toCreate.length} replacement item(s)!`);
    created.sheet?.render?.({ force: true });
  }

  static async _onCreateSwapJournal() {
    if (!game.user?.isGM) return;
    const chosen = this._swapRows.filter(r => r.selected && r.replacement);
    if (!chosen.length) {
      ui.notifications?.warn("Check at least one swap first.");
      return;
    }

    let oldTotalCp = 0;
    let newTotalCp = 0;
    const rowsHtml = chosen.map(r => {
      oldTotalCp += r.oldItem.priceCp * r.qty;
      newTotalCp += r.replacement.priceCp * r.qty;
      const qtyStr = r.qty > 1 ? ` ×${r.qty}` : "";
      const oldLink = r.oldItem.uuid ? `@UUID[${r.oldItem.uuid}]{${escapeHtml(r.oldItem.name)}}` : escapeHtml(r.oldItem.name);
      const replLinkUuid = r.replacement.spellUuid || r.replacement.uuid;
      const newLink = `@UUID[${replLinkUuid}]{${escapeHtml(r.replacement.name)}}`;
      return `<tr>
        <td><strong>${escapeHtml(r.sourceLabel)}</strong><br/><small>${escapeHtml(r.sourceKind)}</small></td>
        <td>${oldLink}${qtyStr}<br/><small>Lvl ${r.oldItem.level} · ${escapeHtml(r.oldItem.priceText)}</small></td>
        <td>${newLink}${qtyStr}<br/><small>Lvl ${r.replacement.level} · ${escapeHtml(r.replacement.priceText)}</small></td>
        <td><strong>${escapeHtml(r.targetPcName)}</strong><br/><small>${escapeHtml(r.replacement.reason)}</small></td>
      </tr>`;
    }).join("");

    const html = `
      <aside class="pf2e-ap-card pf2e-callout-aside pf2e-callout-treasure">
        <div class="pf2e-callout-header"><strong>AP LOOT SWAP CHEAT SHEET (GM ONLY)</strong></div>
        <div class="pf2e-callout-body">
          <p><strong>Swaps Planned:</strong> ${chosen.length} · <strong>Original Value:</strong> ${escapeHtml(formatCp(oldTotalCp))} → <strong>Replacement Value:</strong> ${escapeHtml(formatCp(newTotalCp))} (${escapeHtml(formatSignedCpDelta(newTotalCp - oldTotalCp))})</p>
          <p><small>Unique items and 0-value story items were automatically protected and left untouched.</small></p>
        </div>
      </aside>
      <table>
        <thead>
          <tr><th>Location / Source</th><th>Remove (AP Original)</th><th>Drop Instead (Tailored)</th><th>Best For</th></tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;

    const journal = await JournalEntry.create({
      name: `GM AP Loot Swap Sheet`,
      ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
      pages: [{
        name: "Tailored Loot Swaps",
        type: "text",
        text: { content: html, format: 1 }
      }]
    });
    if (journal) {
      ui.notifications?.info(`Created GM-only Journal "${journal.name}"!`);
      journal.sheet?.render?.({ force: true });
    }
  }

  static _onTogglePc(_e, target) {
    const id = target.dataset.pcId;
    if (!id || !this._selectedPcIds) return;
    if (this._selectedPcIds.has(id)) this._selectedPcIds.delete(id);
    else this._selectedPcIds.add(id);

    // Refresh default level bounds if user hasn't scanned yet
    if (!this._hasScanned) {
      this._minLvl = null;
      this._maxLvl = null;
      this._newLootName = "";
    }
    this.render({ force: false });
  }

  static _onTogglePcPanel() {
    this._pcPanelExpanded = !this._pcPanelExpanded;
    this.render({ force: false });
  }

  static _onToggleShowAllPcs() {
    this._showAllPcs = !this._showAllPcs;
    if (this._showAllPcs) this._pcPanelExpanded = true;
    this.render({ force: false });
  }

  static async _onScanParty() {
    if (!game.user?.isGM || this._isScanning) return;
    const { activePcs, avgLvl } = this._ensureDefaults();
    if (!activePcs.length) {
      ui.notifications?.warn("Select at least one party character to scan.");
      return;
    }

    const minLvl = Math.max(0, Math.min(20, Number(this._minLvl) || 0));
    const maxLvl = Math.max(minLvl, Math.min(20, Number(this._maxLvl) || 1));
    this._minLvl = minLvl;
    this._maxLvl = maxLvl;

    this._isScanning = true;
    this.render({ force: false });

    try {
      const pcProfiles = activePcs.map(profilePcActor);
      const partyTraditions = new Set();
      for (const pc of pcProfiles) {
        for (const t of pc.traditions) partyTraditions.add(t);
      }
      const pool = await fetchCandidatePool({ minLvl, maxLvl, rarityMode: this._rarity, partyTraditions });
      if (!pool.length) {
        ui.notifications?.warn(`No PF2e items found in Levels ${minLvl}–${maxLvl} for the selected rarity.`);
        this._pcResults = [];
        this._hasScanned = true;
        return;
      }

      const usedUuidCounts = new Map();
      const results = [];
      let pickCounter = 1;

      for (const pc of pcProfiles) {
        const { perms, cons } = buildRankedListsForPc(pool, pc, Math.max(minLvl, Math.min(maxLvl, pc.level)));
        const picks = [];
        const pcBuckets = new Map();
        const pickedPermUuids = new Set();
        const pickedConsUuids = new Set();

        // Pick varied Permanent items (no cross-party duplicates + diverse categories per PC!)
        for (let i = 0; i < this._permPerPc; i++) {
          const chosen = selectVariedCandidate(perms, {
            usedUuidCounts,
            usedBuckets: pcBuckets,
            isConsumable: false,
            excludeUuids: pickedPermUuids
          });
          if (!chosen) break;
          pickedPermUuids.add(chosen.item.uuid);
          picks.push({
            pickId: `p-${pickCounter++}`,
            kind: "permanent",
            ...chosen.item,
            reason: chosen.reason,
            qty: 1,
            selected: true
          });
        }

        // Pick varied Consumables (strong anti-duplicate weighting across the party!)
        for (let i = 0; i < this._consPerPc; i++) {
          const chosen = selectVariedCandidate(cons, {
            usedUuidCounts,
            usedBuckets: pcBuckets,
            isConsumable: true,
            excludeUuids: pickedConsUuids
          });
          if (!chosen) break;
          pickedConsUuids.add(chosen.item.uuid);
          picks.push({
            pickId: `c-${pickCounter++}`,
            kind: "consumable",
            ...chosen.item,
            reason: chosen.reason,
            qty: 1,
            selected: true
          });
        }

        results.push({
          pc,
          picks,
          poolPerms: diversifyCandidateOrder(perms),
          poolCons: diversifyCandidateOrder(cons),
          permCursor: 0,
          consCursor: 0
        });
      }

      this._pcResults = results;
      this._hasScanned = true;
      this._newLootName = `Level ${avgLvl} Party Hoard`;
      this._savedScrollTop = 0;
      if (results.length > 0 && Number(this.position?.height || 0) < 640) {
        this.setPosition({ height: 690 });
      }
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Party Loot scan failed:", err);
      ui.notifications?.error("Failed to scan PF2e equipment compendium. Check console for details.");
    } finally {
      this._isScanning = false;
      this.render({ force: false });
    }
  }

  static _onTogglePick(_e, target) {
    const pickId = target.dataset.pickId;
    for (const g of this._pcResults) {
      const p = g.picks.find(x => x.pickId === pickId);
      if (p) {
        p.selected = !p.selected;
        break;
      }
    }
    this.render({ force: false });
  }

  _cyclePick(group, idx) {
    const current = group.picks[idx];
    const isCons = current.kind === "consumable";
    const list = isCons ? group.poolCons : group.poolPerms;
    if (!list.length) return false;

    const alreadyShown = new Set(group.picks.map(p => p.uuid));
    let cursor = isCons ? group.consCursor : group.permCursor;
    let nextCand = null;

    for (let tries = 0; tries < list.length; tries++) {
      if (cursor >= list.length) cursor = 0;
      const cand = list[cursor++];
      if (!alreadyShown.has(cand.item.uuid)) {
        nextCand = cand;
        break;
      }
    }
    if (isCons) group.consCursor = cursor;
    else group.permCursor = cursor;

    if (!nextCand) return false;

    group.picks[idx] = {
      pickId: current.pickId,
      kind: current.kind,
      ...nextCand.item,
      reason: nextCand.reason,
      qty: current.qty,
      selected: current.selected
    };
    return true;
  }

  static _onRerollPick(_e, target) {
    const pcId = target.dataset.pcId;
    const pickId = target.dataset.pickId;
    const group = this._pcResults.find(g => g.pc.id === pcId);
    if (!group) return;
    const idx = group.picks.findIndex(x => x.pickId === pickId);
    if (idx < 0) return;

    if (!this._cyclePick(group, idx)) {
      const isCons = group.picks[idx].kind === "consumable";
      ui.notifications?.info(`No more alternate ${isCons ? "consumables" : "permanent items"} matched for ${group.pc.name}.`);
      return;
    }
    this.render({ force: false });
  }

  static _onRerollPc(_e, target) {
    const pcId = target.dataset.pcId;
    const group = this._pcResults.find(g => g.pc.id === pcId);
    if (!group) return;
    for (let i = 0; i < group.picks.length; i++) {
      this._cyclePick(group, i);
    }
    this.render({ force: false });
  }

  static _onSelectAllPicks() {
    for (const g of this._pcResults) {
      for (const p of g.picks) p.selected = true;
    }
    this.render({ force: false });
  }

  static _onSelectNonePicks() {
    for (const g of this._pcResults) {
      for (const p of g.picks) p.selected = false;
    }
    this.render({ force: false });
  }

  static _onAutoFillCoins() {
    const { activePcs, avgLvl } = this._ensureDefaults();
    let itemsCp = 0;
    for (const g of this._pcResults) {
      for (const p of g.picks) {
        if (p.selected) itemsCp += p.priceCp * Math.max(1, Number(p.qty) || 1);
      }
    }
    const targetGp = computeBudgetGp(avgLvl, Math.max(1, activePcs.length || 4), this._budgetScope);
    const diffGp = Math.max(0, Math.round(targetGp - itemsCp / 100));
    this._bonusCoinsGp = diffGp;
    this.render({ force: false });
  }

  static async _onInspectItem(_e, target) {
    let uuid = target.dataset.uuid;
    if (!uuid) return;
    // Synthesized Scroll/Wand UUIDs (`synthetic:scroll:2:Compendium.pf2e.spells-srd.Item.xyz`) inspect the underlying Spell sheet
    if (uuid.startsWith("synthetic:")) {
      const m = /^synthetic:(?:scroll|wand):\d+:(.+)$/.exec(uuid);
      if (m) uuid = m[1];
    }
    const doc = await fromUuid(uuid).catch(() => null);
    doc?.sheet?.render?.({ force: true });
  }

  static async _onExportLoot() {
    if (!game.user?.isGM) return;

    const chosen = [];
    for (const g of this._pcResults) {
      for (const p of g.picks) {
        if (p.selected) chosen.push(p);
      }
    }
    const coinsGp = Math.max(0, Math.round(Number(this._bonusCoinsGp) || 0));
    if (!chosen.length && coinsGp <= 0) {
      ui.notifications?.warn("Check at least one item or add bonus coins first.");
      return;
    }

    let targetActor = null;
    if (this._destMode === "existing" && this._targetLootId) {
      targetActor = game.actors?.get(this._targetLootId);
      if (!targetActor || targetActor.type !== "loot") {
        ui.notifications?.warn("Selected Loot or Merchant actor no longer exists.");
        return;
      }
    } else {
      const name = String(this._newLootName || "").trim() || "Party Tailored Hoard";
      targetActor = await Actor.create({
        name,
        type: "loot",
        img: "icons/svg/chest.svg",
        ownership: {
          default: this._shareNewLoot
            ? CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER
            : CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE
        },
        system: { lootSheetType: "Loot" }
      });
    }

    if (!targetActor) return;

    // Materialize full PF2e item documents (supports real equipment + synthesized Spell Scrolls & Magic Wands)
    const materialized = await Promise.all(chosen.map(p => materializeItemObject(p, p.qty)));
    const toCreate = materialized.filter(Boolean);

    if (toCreate.length > 0) {
      await createEmbeddedItemsSafe(targetActor, toCreate);
    }

    if (coinsGp > 0 && targetActor.inventory?.addCoins) {
      await targetActor.inventory.addCoins({ gp: coinsGp });
    }

    const coinMsg = coinsGp > 0 ? ` + ${coinsGp.toLocaleString()} gp` : "";
    ui.notifications?.info(`Added ${toCreate.length} tailored items${coinMsg} to "${targetActor.name}"!`);
    targetActor.sheet?.render?.({ force: true });
  }
}
