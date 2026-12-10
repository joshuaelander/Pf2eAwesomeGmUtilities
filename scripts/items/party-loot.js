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

// Fundamental runes & blank placeholder items explicitly excluded per GM preference
const EXCLUDED_ITEM_NAME_RE = /^(weapon potency|armor potency|striking|greater striking|major striking|resilient|greater resilient|major resilient|scroll of \d|magic wand \(|formula\b|spellheart\b$)/i;

// Lightweight session cache for inspected `pf2e.equipment-srd` items (uuid -> compact summary)
const _itemMetaCache = new Map();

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

  // 2. Spellcasting traditions
  const traditions = new Set();
  const spellEntries = actor.spellcasting?.contents || (Array.isArray(actor.spellcasting) ? actor.spellcasting : []);
  for (const entry of spellEntries) {
    const trad = String(entry?.tradition || entry?.system?.tradition?.value || "").toLowerCase();
    if (TRADITION_SLUGS.includes(trad)) traditions.add(trad);
  }
  const isCaster = traditions.size > 0;

  // 3. Weapons, Armor, Shields, Owned Items
  let usesMelee = false;
  let usesRanged = false;
  let usesBow = false;
  let usesFirearm = false;
  let usesShield = false;
  let wearsArmor = false;
  const weaponGroups = new Set();
  const ownedNames = new Set();
  const ownedUuids = new Set();

  for (const item of actor.items || []) {
    ownedNames.add(String(item.name || "").toLowerCase().trim());
    const src = item.flags?.core?.sourceId || item._stats?.compendiumSource;
    if (src) ownedUuids.add(src);

    if (item.type === "weapon") {
      if (item.isRanged || Number(item.system?.range || 0) > 0) usesRanged = true;
      else usesMelee = true;
      const grp = String(item.system?.group || "").toLowerCase();
      if (grp) weaponGroups.add(grp);
      if (grp === "bow" || grp === "crossbow") usesBow = true;
      if (grp === "firearm") usesFirearm = true;
    } else if (item.type === "shield") {
      usesShield = true;
    } else if (item.type === "armor") {
      const cat = String(item.system?.category || "").toLowerCase();
      if (cat && cat !== "unarmored") wearsArmor = true;
    }
  }

  // Fallback for martial classes with unarmed / no weapons equipped yet
  const isUnarmedClass = classSlug === "monk" || classSlug === "animal" || classSlug === "kineticist";
  if (!usesMelee && !usesRanged && !isCaster) usesMelee = true;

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

  // Compact summary tags for the UI card header
  const tags = [];
  if (isCaster) tags.push(Array.from(traditions).map(formatSlugLabel).join(" / ") + " Caster");
  if (usesMelee) tags.push("Melee");
  if (usesRanged) tags.push(usesFirearm ? "Firearms" : (usesBow ? "Bow/Ranged" : "Ranged"));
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
    usesMelee,
    usesRanged,
    usesBow,
    usesFirearm,
    usesShield,
    wearsArmor,
    isUnarmedClass,
    weaponGroups,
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

function extractItemMeta(doc, fallbackUuid) {
  const uuid = doc.uuid || fallbackUuid;
  const traits = new Set(
    (Array.isArray(doc.system?.traits?.value) ? doc.system.traits.value : [])
      .map(t => String(t || "").toLowerCase())
  );
  const category = String(doc.system?.category || "").toLowerCase();
  const group = String(doc.system?.group || "").toLowerCase();
  const usage = String(doc.system?.usage?.value || "").toLowerCase();
  const nameLower = String(doc.name || "").toLowerCase();
  const level = Number(doc.level ?? doc.system?.level?.value ?? 0);
  const rarity = String(doc.rarity || doc.system?.traits?.rarity || "common").toLowerCase();
  const priceCp = priceObjToCp(doc.system?.price?.value);

  // Extract PF2e Rule Element item bonuses to skills & senses (e.g. Darkvision)
  const skillBonuses = []; // [{ slug, value }]
  let grantsDarkvision = false;
  const rules = Array.isArray(doc.system?.rules) ? doc.system.rules : [];
  for (const r of rules) {
    if (!r || typeof r !== "object") continue;
    if (r.key === "FlatModifier" && r.type === "item") {
      const val = Number(r.value);
      const selectors = Array.isArray(r.selector) ? r.selector : [r.selector];
      for (const sel of selectors) {
        const s = String(sel || "").toLowerCase();
        if (PF2E_SKILL_SLUGS.has(s) && (!Number.isFinite(val) || val > 0)) {
          if (!skillBonuses.some(b => b.slug === s)) {
            skillBonuses.push({ slug: s, value: Number.isFinite(val) ? val : 1 });
          }
        }
      }
    } else if (r.key === "Sense" && String(r.selector || "").toLowerCase().includes("darkvision")) {
      grantsDarkvision = true;
    }
  }

  // Also check explicit tradition traits & caster item kinds
  const itemTraditions = TRADITION_SLUGS.filter(t => traits.has(t));
  const isStaff = traits.has("staff") || /\bstaff\b/.test(nameLower);
  const isWand = traits.has("wand") || category === "wand";
  const isScroll = traits.has("scroll") || category === "scroll";
  const isGrimoire = traits.has("grimoire");
  const isSpellheart = traits.has("spellheart");
  const isTalisman = traits.has("talisman") || category === "talisman";
  const isAmmo = traits.has("ammunition") || category === "ammo" || /\b(arrow|bolt|bullet|ammunition)\b/.test(nameLower);
  const isAlchemical = traits.has("alchemical") || traits.has("elixir") || traits.has("mutagen") || traits.has("bomb") || traits.has("poison");
  const isHealing = traits.has("healing") || /\b(healing|elixir of life|soothing|antidote|antiplague)\b/.test(nameLower);
  const isWeaponRune = usage.includes("etched-onto-a-weapon") || usage.includes("etched-onto-melee") || usage.includes("etched-onto-ranged") || usage.includes("etched-onto-thrown");
  const isMeleeRune = usage.includes("etched-onto-melee");
  const isRangedRune = usage.includes("etched-onto-ranged");
  const isArmorRune = usage.includes("etched-onto-armor") || usage.includes("etched-onto-heavy") || usage.includes("etched-onto-light") || usage.includes("etched-onto-medium");
  const isShieldRune = usage.includes("etched-onto-a-shield") || (nameLower.includes("reinforcing") && traits.has("magical"));
  const isTalismanWeapon = isTalisman && usage.includes("affixed-to-a-weapon");
  const isTalismanArmor = isTalisman && usage.includes("affixed-to-armor");
  const isTalismanShield = isTalisman && usage.includes("affixed-to-a-shield");
  const isHandwraps = nameLower.includes("handwraps") || nameLower.includes("knuckle");
  const isConsumable = doc.type === "consumable";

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
    usage,
    traits: Array.from(traits),
    skillBonuses,
    grantsDarkvision,
    itemTraditions,
    isStaff,
    isWand,
    isScroll,
    isGrimoire,
    isSpellheart,
    isTalisman,
    isTalismanWeapon,
    isTalismanArmor,
    isTalismanShield,
    isAmmo,
    isAlchemical,
    isHealing,
    isWeaponRune,
    isMeleeRune,
    isRangedRune,
    isArmorRune,
    isShieldRune,
    isHandwraps,
    isConsumable,
    isCasterItem: isStaff || isWand || isScroll || isGrimoire || isSpellheart || traits.has("catalyst")
  };
}

async function fetchCandidatePool({ minLvl, maxLvl, rarityMode }) {
  const pack = game.packs?.get("pf2e.equipment-srd");
  if (!pack) {
    ui.notifications?.warn("Could not find the pf2e.equipment-srd compendium.");
    return [];
  }

  const index = await pack.getIndex({
    fields: ["type", "img", "system.level.value", "system.traits.rarity", "system.traits.value", "system.price.value"]
  });

  const matchingEntries = [];
  for (const entry of index) {
    if (!LOOT_ITEM_TYPES.has(entry.type)) continue;
    const lvl = Number(entry.system?.level?.value ?? 0);
    if (lvl < minLvl || lvl > maxLvl) continue;
    const rarity = entry.system?.traits?.rarity || "common";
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
      // Fallback chunked fetch if query format differs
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
      _itemMetaCache.set(u, extractItemMeta(doc, u));
    }
  }

  const pool = [];
  for (const e of matchingEntries) {
    const meta = _itemMetaCache.get(e.uuid);
    if (meta) pool.push(meta);
  }
  return pool;
}

/* ------------------------------------------------------------------------- */
/* 3. Tailored Per-PC Scoring Engine                                         */
/* ------------------------------------------------------------------------- */

function scoreItemForPc(item, pc, targetLevel) {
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
  if (item.isAmmo && !pc.usesRanged) return null;
  if (item.isMeleeRune && !pc.usesMelee) return null;
  if (item.isRangedRune && !pc.usesRanged) return null;
  if ((item.isStaff || item.isWand || item.isScroll || item.isGrimoire || item.isSpellheart) && !pc.isCaster) return null;
  if (item.isCasterItem && item.itemTraditions.length > 0 && pc.isCaster) {
    if (!item.itemTraditions.some(t => pc.traditions.has(t))) return null;
  }
  if (item.type === "weapon" && !item.isStaff && !item.isHandwraps) {
    // Only recommend weapons matching a weapon group the PC actually uses (prevents giving greatswords to wizards!)
    if (!item.group || !pc.weaponGroups.has(item.group)) return null;
  }
  if (item.type === "armor") {
    if (!pc.wearsArmor) return null;
  }

  let score = 0;
  const reasons = [];

  // 1. Skill Item Bonus Matching (Highest Priority!)
  for (const sb of item.skillBonuses) {
    const pcSkill = pc.skillMap.get(sb.slug);
    if (!pcSkill) continue;
    if (!pcSkill.hasItemBonus) {
      score += 42 + pcSkill.rank * 8;
      reasons.push(`+${sb.value} ${pcSkill.label} (gap)`);
    } else if (sb.value >= 2 && pc.level >= 7) {
      score += 22 + pcSkill.rank * 5;
      reasons.push(`+${sb.value} ${pcSkill.label} upgrade`);
    } else {
      score += 8;
      reasons.push(`${pcSkill.label} gear`);
    }
  }

  // 2. Darkvision helper for PCs without Darkvision
  if (item.grantsDarkvision && !pc.hasDarkvision) {
    score += 36;
    reasons.push("Grants Darkvision");
  }

  // 3. Spellcaster Gear (Staves, Wands, Spellhearts, Grimoires, Scrolls)
  if (pc.isCaster && item.isCasterItem) {
    const matchedTrads = item.itemTraditions.filter(t => pc.traditions.has(t));
    if (item.isStaff) {
      score += matchedTrads.length ? 40 : 30;
      reasons.push(matchedTrads.length ? `${formatSlugLabel(matchedTrads[0])} Staff` : "Caster Staff");
    } else if (item.isSpellheart) {
      score += 34;
      reasons.push("Spellheart");
    } else if (item.isGrimoire && (pc.classSlug === "wizard" || pc.classSlug === "witch" || pc.classSlug === "cleric" || pc.classSlug === "druid" || pc.classSlug === "magus")) {
      score += 34;
      reasons.push("Prepared Caster Grimoire");
    } else if (item.isWand) {
      score += matchedTrads.length ? 35 : 26;
      reasons.push(matchedTrads.length ? `${formatSlugLabel(matchedTrads[0])} Wand` : "Specialty Wand");
    } else if (item.isScroll) {
      score += 24;
      reasons.push("Caster Scroll");
    } else {
      score += 20;
      reasons.push("Spell Catalyst");
    }
  }

  // 4. Weapon / Armor / Shield Property Runes & Gear
  if (item.isWeaponRune && (pc.usesMelee || pc.usesRanged || pc.isUnarmedClass)) {
    score += 35;
    reasons.push("Weapon Property Rune");
  }
  if (item.isArmorRune && pc.wearsArmor) {
    score += 32;
    reasons.push("Armor Property Rune");
  }
  if ((item.isShieldRune || item.type === "shield") && pc.usesShield) {
    score += 36;
    reasons.push(item.isShieldRune ? "Shield Rune" : "Shield Upgrade");
  }
  if (item.type === "weapon" && !item.isStaff && item.group && pc.weaponGroups.has(item.group)) {
    score += 28;
    reasons.push(`Matches ${formatSlugLabel(item.group)}`);
  }
  if (item.isAmmo && pc.usesRanged) {
    score += 30;
    reasons.push("Magic Ammunition");
  }

  // 5. Talismans matched to PC loadout
  if (item.isTalismanWeapon && (pc.usesMelee || pc.usesRanged)) {
    score += 24;
    reasons.push("Weapon Talisman");
  } else if (item.isTalismanArmor && pc.wearsArmor) {
    score += 24;
    reasons.push("Armor Talisman");
  } else if (item.isTalismanShield && pc.usesShield) {
    score += 26;
    reasons.push("Shield Talisman");
  } else if (item.isTalisman) {
    score += 16;
    reasons.push("Talisman");
  }

  // 6. Alchemy / Crafting / Medicine Synergy
  if (item.isAlchemical && pc.isAlchemistOrCrafter) {
    score += 32;
    reasons.push("Alchemical / Crafting Fit");
  } else if (item.isHealing && pc.isMedic) {
    score += 26;
    reasons.push("Healing / Medic Supply");
  } else if (item.isHealing && item.isConsumable) {
    score += 18;
    reasons.push("Party Healing Consumable");
  } else if (item.isConsumable && item.isAlchemical) {
    score += 14;
    reasons.push("Utility Elixir / Mutagen");
  }

  // Skip completely unrelated items
  if (score <= 0) return null;

  // Favor items closest to the PC's / target level + slight random jitter so rerolls feel fresh
  const lvlDiff = Math.abs(item.level - targetLevel);
  score += Math.max(0, 10 - lvlDiff * 3);
  score += Math.random() * 6;

  return {
    item,
    score,
    reason: reasons.slice(0, 2).join(" · ")
  };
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
      height: 360
    },
    actions: {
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
      exportLoot: PartyLootApp._onExportLoot
    }
  };

  static PARTS = {
    main: {
      template: `modules/${MODULE_ID}/templates/party-loot.hbs`
    }
  };

  constructor(options = {}) {
    super(options);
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
    this._pcResults = []; // [{ pc, picks: [{ pickId, kind, uuid, name, img, level, rarity, priceCp, priceText, reason, qty, selected }], poolPerms, poolCons, permCursor, consCursor }]
    this._savedScrollTop = 0;
  }

  render(options = {}, _legacyOptions = {}) {
    if (typeof options === "boolean") options = { force: options };
    ensurePartyLootStylesheet();
    return super.render(options, _legacyOptions);
  }

  async toggle() {
    if (!game.user?.isGM) return;
    if (!isPartyLootEnabled()) {
      ui.notifications?.warn("Enable 'Party-Tailored Loot Generator' in Module Settings first.");
      return;
    }
    await ensurePartyLootStylesheet();
    if (this.rendered) await this.close();
    else this.render({ force: true });
  }

  _preRender(context, options) {
    const scrollEl = this.element?.querySelector?.(".ploot-scroll-body");
    if (scrollEl) this._savedScrollTop = scrollEl.scrollTop;
    return super._preRender?.(context, options);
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

    return {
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
      canExport: totalItemsCount > 0 || coinsCp > 0
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const root = this.element;
    if (!root) return;

    const scrollEl = root.querySelector(".ploot-scroll-body");
    if (scrollEl && this._savedScrollTop > 0) scrollEl.scrollTop = this._savedScrollTop;

    const bind = (sel, evt, fn) => {
      const el = root.querySelector(sel);
      if (el) el.addEventListener(evt, () => fn(el));
    };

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
      const pool = await fetchCandidatePool({ minLvl, maxLvl, rarityMode: this._rarity });
      if (!pool.length) {
        ui.notifications?.warn(`No PF2e items found in Levels ${minLvl}–${maxLvl} for the selected rarity.`);
        this._pcResults = [];
        this._hasScanned = true;
        return;
      }

      const usedPermanentUuids = new Set();
      const results = [];
      let pickCounter = 1;

      for (const actor of activePcs) {
        const pc = profilePcActor(actor);
        const { perms, cons } = buildRankedListsForPc(pool, pc, Math.max(minLvl, Math.min(maxLvl, pc.level)));
        const picks = [];

        // Pick top Permanent items (avoiding duplicate permanent drops across PCs!)
        let permCursor = 0;
        for (let i = 0; i < this._permPerPc; i++) {
          let chosen = null;
          while (permCursor < perms.length) {
            const cand = perms[permCursor++];
            if (!usedPermanentUuids.has(cand.item.uuid)) {
              chosen = cand;
              usedPermanentUuids.add(cand.item.uuid);
              break;
            }
          }
          if (!chosen) break;
          picks.push({
            pickId: `p-${pickCounter++}`,
            kind: "permanent",
            ...chosen.item,
            reason: chosen.reason,
            qty: 1,
            selected: true
          });
        }

        // Pick top Consumables
        let consCursor = 0;
        for (let i = 0; i < this._consPerPc && consCursor < cons.length; i++) {
          const chosen = cons[consCursor++];
          picks.push({
            pickId: `c-${pickCounter++}`,
            kind: "consumable",
            ...chosen.item,
            reason: chosen.reason,
            qty: 1,
            selected: true
          });
        }

        results.push({ pc, picks, poolPerms: perms, poolCons: cons, permCursor, consCursor });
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
    const uuid = target.dataset.uuid;
    if (!uuid) return;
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

    // Fetch full PF2e item documents for chosen picks only
    const docs = await Promise.all(chosen.map(p => fromUuid(p.uuid).catch(() => null)));
    const toCreate = [];
    for (let i = 0; i < chosen.length; i++) {
      const doc = docs[i];
      if (!doc) continue;
      const obj = doc.toObject();
      delete obj._id;
      obj.system = obj.system || {};
      obj.system.quantity = Math.max(1, Number(chosen[i].qty) || 1);
      toCreate.push(obj);
    }

    if (toCreate.length > 0) {
      await targetActor.createEmbeddedDocuments("Item", toCreate);
    }

    if (coinsGp > 0 && targetActor.inventory?.addCoins) {
      await targetActor.inventory.addCoins({ gp: coinsGp });
    }

    const coinMsg = coinsGp > 0 ? ` + ${coinsGp.toLocaleString()} gp` : "";
    ui.notifications?.info(`Added ${toCreate.length} tailored items${coinMsg} to "${targetActor.name}"!`);
    targetActor.sheet?.render?.({ force: true });
  }
}
