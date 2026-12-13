/**
 * PF2e Awesome GM Utilities - AP Player's Guide Generator
 *
 * Strictly GM-only, zero-background-hook prep utility that scans selected Journals,
 * Scenes, Actor Folders, and optional Adventure Compendium Packs to extract:
 *  - Core PF2e skill check & saving throw frequencies (`@Check[...]`, hazard disables)
 *  - Relevant Lore skills (explicit checks + creature-family lore suggestions)
 *  - Campaign languages (resolved via PF2e's native Remaster language catalog)
 *  - Common creature themes, haunts/traps balance, and level span
 *  - Helpful damage types/materials (from weaknesses & resistance bypasses)
 *  - Build watch-outs (precision/mental/poison/bleed immunities, save pressure, darkness)
 *  - Spoiler-free party-role & character-building suggestions
 *
 * Every extracted item can be checked/unchecked by the GM to strip late-campaign twists
 * before generating a formatted, ready-to-share Foundry Journal Entry.
 */

import { MODULE_ID } from "../constants.js";
import { escapeHtml } from "../utils.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export const PLAYERS_GUIDE_ENABLE_SETTING = "enablePlayersGuide";

export function isPlayersGuideEnabled() {
  try {
    return Boolean(game.settings?.get(MODULE_ID, PLAYERS_GUIDE_ENABLE_SETTING));
  } catch {
    return true;
  }
}

/* ------------------------------------------------------------------------- */
/* Runtime Stylesheet Fallback (Hot-Reload Friendly)                         */
/* ------------------------------------------------------------------------- */

let _stylesheetLoaded = false;
let _stylesheetPromise = null;

function ensurePlayersGuideStylesheet() {
  if (_stylesheetLoaded) return Promise.resolve();
  if (_stylesheetPromise) return _stylesheetPromise;

  const href = `modules/${MODULE_ID}/styles/players-guide.css`;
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
/* PF2e Domain Catalogs (Lean, Built on PF2e Remaster Conventions)           */
/* ------------------------------------------------------------------------- */

const CORE_SKILLS = {
  acrobatics:   "Acrobatics",
  arcana:       "Arcana",
  athletics:    "Athletics",
  crafting:     "Crafting",
  deception:    "Deception",
  diplomacy:    "Diplomacy",
  intimidation: "Intimidation",
  medicine:     "Medicine",
  nature:       "Nature",
  occultism:    "Occultism",
  performance:  "Performance",
  religion:     "Religion",
  society:      "Society",
  stealth:      "Stealth",
  survival:     "Survival",
  thievery:     "Thievery"
};

const SAVES = {
  fortitude: "Fortitude",
  reflex:    "Reflex",
  will:      "Will"
};

/**
 * Creature traits meaningful for player-facing campaign guidance
 * (maps each trait to a spoiler-safe theme label, Recall Knowledge skill, and suggested Lore).
 */
const MEANINGFUL_TRAITS = {
  undead:      { label: "Undead",               rk: "religion",  lore: "Undead Lore" },
  fiend:       { label: "Fiends",               rk: "religion",  lore: "Fiend Lore" },
  demon:       { label: "Demons",               rk: "religion",  lore: "Demon Lore" },
  devil:       { label: "Devils",               rk: "religion",  lore: "Devil Lore" },
  daemon:      { label: "Daemons",              rk: "religion",  lore: "Daemon Lore" },
  fey:         { label: "Fey",                  rk: "nature",    lore: "Fey Lore" },
  aberration:  { label: "Aberrations",          rk: "occultism", lore: "Aberration Lore" },
  construct:   { label: "Constructs",           rk: "arcana",    lore: "Construct Lore" },
  clockwork:   { label: "Clockworks",           rk: "crafting",  lore: "Engineering Lore" },
  dragon:      { label: "Dragons",              rk: "arcana",    lore: "Dragon Lore" },
  elemental:   { label: "Elementals",           rk: "nature",    lore: "Elemental Lore" },
  beast:       { label: "Beasts & Monsters",    rk: "nature",    lore: null },
  animal:      { label: "Wild Animals",         rk: "nature",    lore: null },
  plant:       { label: "Plants",               rk: "nature",    lore: "Herbalism Lore" },
  fungus:      { label: "Fungi",                rk: "nature",    lore: "Fungus Lore" },
  ooze:        { label: "Oozes",                rk: "occultism", lore: "Ooze Lore" },
  spirit:      { label: "Spirits & Haunts",     rk: "occultism", lore: "Spirit Lore" },
  incorporeal: { label: "Incorporeal Foes",     rk: "occultism", lore: "Spirit Lore" },
  celestial:   { label: "Celestials",           rk: "religion",  lore: "Celestial Lore" },
  monitor:     { label: "Monitors",             rk: "religion",  lore: "Planar Lore" },
  giant:       { label: "Giants",               rk: "society",   lore: "Giant Lore" },
  humanoid:    { label: "Humanoid Adversaries", rk: "society",   lore: null },
  swarm:       { label: "Swarms",               rk: null,        lore: null },
  troop:       { label: "Troops",               rk: "society",   lore: "Warfare Lore" },
  aquatic:     { label: "Aquatic Encounters",   rk: "nature",    lore: "Sailing Lore" },
  amphibious:  { label: "Water & Marsh Foes",   rk: "nature",    lore: null },
  shadow:      { label: "Shadow Creatures",     rk: "occultism", lore: "Shadow Plane Lore" },
  unholy:      { label: "Unholy Foes",          rk: "religion",  lore: null },
  mindless:    { label: "Mindless Foes",        rk: null,        lore: null }
};

const LORE_STOP_WORDS = new Set([
  "specific", "unspecific", "additional", "appropriate", "relevant", "the", "this",
  "that", "any", "your", "their", "some", "other", "general", "special", "background",
  "skill", "trained", "expert", "master", "legendary", "a", "an", "or", "and", "with",
  "from", "for", "using", "check", "checks", "dc", "easy", "hard", "very", "standard",
  "simple", "recall", "knowledge", "following", "related", "associated", "campaign",
  "applicable", "suitable", "corresponding", "regional", "local"
]);

const WATCHOUT_IMMUNITIES = {
  poison:           { label: "Poison Immunity",        note: "Many foes are immune to poison—Toxicologist Alchemists and poison-focused builds should pack backup options." },
  mental:           { label: "Mental / Mindless Foes", note: "Many foes ignore mental effects—Psychics, Bards, and enchantment/illusion casters should prepare non-mental backup spells." },
  precision:        { label: "Precision Immunity",     note: "Multiple foes resist or ignore precision damage—Rogues, Swashbucklers, and Investigators will benefit from versatile runes (like Ghost Touch) or backup tactics." },
  bleed:            { label: "Bleed Immunity",         note: "Many foes cannot bleed—avoid relying solely on persistent bleed builds." },
  disease:          { label: "Disease Immunity",       note: "Disease effects will frequently be ineffective." },
  void:             { label: "Void Damage Immunity",   note: "Void damage (including Harm) is frequently resisted or ignored—bring alternative damage types." },
  "death-effects":  { label: "Death Effect Immunity",  note: "Many foes are immune to death traits and instant-death magic." },
  fire:             { label: "Fire Immunity/Resistance", note: "Fire damage is frequently resisted or ignored—elemental casters should keep cold, acid, or force backups." },
  cold:             { label: "Cold Immunity/Resistance", note: "Cold damage is frequently resisted or ignored—bring an alternate damage type." },
  electricity:      { label: "Electricity Resistance", note: "Electricity damage is frequently resisted or ignored." },
  acid:             { label: "Acid Resistance",        note: "Acid damage is frequently resisted or ignored." },
  "fear-effects":   { label: "Fear Immunity",          note: "Fear and Demoralize effects won't work on a notable share of enemies." }
};

const HELPFUL_DAMAGE_LABELS = {
  vitality:         "Vitality damage (Heal, Disrupt Undead, Vitality Lash)",
  positive:         "Vitality damage (Heal, Disrupt Undead, Vitality Lash)",
  holy:             "Holy damage & sanctified strikes/spells",
  good:             "Holy damage & sanctified strikes/spells",
  "cold-iron":      "Cold Iron weapons or blanch",
  silver:           "Silver weapons or blanch",
  adamantine:       "Adamantine weapons",
  "ghost-touch":    "Ghost Touch runes & force/vitality damage",
  fire:             "Fire damage",
  cold:             "Cold damage",
  electricity:      "Electricity damage",
  acid:             "Acid damage",
  sonic:            "Sonic damage",
  force:            "Force damage",
  spirit:           "Spirit damage",
  "area-damage":    "Area & splash damage (bombs, cones, bursts for swarms/troops)",
  "splash-damage":  "Splash & area damage (Alchemist bombs, scatter weapons, AoE cantrips)",
  bludgeoning:      "Bludgeoning weapons (great backup against skeletons/constructs)",
  slashing:         "Slashing weapons",
  piercing:         "Piercing weapons",
  "salt-water":     "Water / Salt Water effects"
};

/* ------------------------------------------------------------------------- */
/* Text, Folder & PF2e Label Helpers                                         */
/* ------------------------------------------------------------------------- */

function titleCase(str) {
  return String(str || "")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, c => c.toUpperCase())
    .trim();
}

function getFolderChain(folder) {
  const chain = [];
  let cur = folder;
  let guard = 0;
  while (cur && guard++ < 12) {
    chain.unshift(cur);
    cur = cur.folder;
  }
  return chain;
}

function getFolderPath(folder) {
  return getFolderChain(folder).map(f => f.name).join(" / ");
}

function localizeLanguage(slug) {
  const key = String(slug || "").toLowerCase().trim();
  if (!key) return "";
  const cfgVal = CONFIG?.PF2E?.languages?.[key];
  if (cfgVal) {
    return game.i18n?.has?.(cfgVal) ? game.i18n.localize(cfgVal) : cfgVal;
  }
  return titleCase(key);
}

function stripHtml(html) {
  if (!html) return "";
  return String(html)
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ");
}

function addCount(map, key, amount = 1) {
  if (!key) return;
  map.set(key, (map.get(key) || 0) + amount);
}

function normalizeSkillSlug(raw) {
  const s = String(raw || "").toLowerCase().trim().replace(/\s+/g, "-");
  if (!s) return "";
  const aliases = {
    acro: "acrobatics", arc: "arcana", ath: "athletics", cra: "crafting",
    dec: "deception", dip: "diplomacy", int: "intimidation", med: "medicine",
    nat: "nature", occ: "occultism", prf: "performance", rel: "religion",
    soc: "society", ste: "stealth", sur: "survival", thi: "thievery",
    fort: "fortitude", ref: "reflex", perc: "perception"
  };
  return aliases[s] || s;
}

function parseLoreFromSlug(slug) {
  const s = String(slug || "").toLowerCase().trim();
  if (!s.includes("lore")) return null;
  let core = s
    .replace(/^lore[:\-_\s]+/, "")
    .replace(/[:\-_\s]+lore$/, "")
    .replace(/[-_]+/g, " ")
    .trim();
  if (!core || core.length < 2 || core.length > 36) return null;
  const firstWord = core.split(/\s+/)[0];
  if (LORE_STOP_WORDS.has(firstWord)) return null;
  return `${titleCase(core)} Lore`;
}

/* ------------------------------------------------------------------------- */
/* Adventure Scanner Engine (100% Spoiler-Free Aggregation)                  */
/* ------------------------------------------------------------------------- */

function createScanAccumulator() {
  return {
    journalCount: 0,
    pageCount: 0,
    sceneCount: 0,
    darkSceneCount: 0,
    creatureCount: 0,
    uniqueActorsSeen: new Map(), // actorKey -> count capped at 3
    hazards: { total: 0, haunts: 0, traps: 0, environmental: 0 },
    minLevel: Infinity,
    maxLevel: -Infinity,
    skills: new Map(),           // slug -> count
    saves: new Map(),            // fortitude/reflex/will -> count
    perceptionChecks: 0,
    lores: new Map(),            // Display Name -> count
    traits: new Map(),           // trait slug -> count
    languages: new Map(),        // lang slug -> count
    weaknesses: new Map(),       // damage/material slug -> count
    resistBypasses: new Map(),   // material/ghost-touch bypass -> count
    immunities: new Map(),       // immunity slug -> count
    resistances: new Map(),      // resistance slug -> count
    uuidActorCandidates: new Set()
  };
}

function scanHtmlText(html, acc, { collectActorUuids = true } = {}) {
  if (!html) return;

  // 1. Parse PF2e @Check[...] enrichers (modern `@Check[diplomacy|dc:18]` and legacy `@Check[type:diplomacy|dc:18]`)
  const checkRegex = /@Check\[([^\]]+)\]/gi;
  let m;
  while ((m = checkRegex.exec(html)) !== null) {
    const body = m[1];
    const parts = body.split("|").map(p => p.trim()).filter(Boolean);
    if (!parts.length) continue;

    let rawType = "";
    for (const part of parts) {
      if (/^type\s*:/i.test(part)) {
        rawType = part.replace(/^type\s*:/i, "").trim();
        break;
      }
    }
    if (!rawType && !parts[0].includes(":")) {
      rawType = parts[0];
    }

    const slug = normalizeSkillSlug(rawType);
    if (!slug || slug === "flat") continue;

    if (SAVES[slug]) {
      addCount(acc.saves, slug, 1);
    } else if (slug === "perception") {
      acc.perceptionChecks++;
    } else if (CORE_SKILLS[slug]) {
      addCount(acc.skills, slug, 1);
    } else {
      const loreName = parseLoreFromSlug(slug);
      if (loreName) addCount(acc.lores, loreName, 1);
    }
  }

  // 2. Collect explicit "X Lore" mentions in prose
  const plain = stripHtml(html);
  const loreTextRegex = /\b([A-Z][a-z']+(?:\s+[A-Z][a-z']+){0,1})\s+Lore\b/g;
  while ((m = loreTextRegex.exec(plain)) !== null) {
    const prefix = m[1].trim();
    const words = prefix.toLowerCase().split(/\s+/);
    if (words.some(w => LORE_STOP_WORDS.has(w))) continue;
    if (prefix.length < 3 || prefix.length > 28) continue;
    addCount(acc.lores, `${prefix} Lore`, 1);
  }

  // 3. Collect @UUID[...] actor references for creature/hazard trait scanning
  if (collectActorUuids) {
    const uuidRegex = /@UUID\[([^\]]+)\]/g;
    while ((m = uuidRegex.exec(html)) !== null) {
      const uuid = m[1].trim();
      if (!uuid) continue;
      if (uuid.startsWith("Actor.") || uuid.includes(".Actor.")) {
        acc.uuidActorCandidates.add(uuid);
      }
    }
  }
}

function scanActorDocument(actor, acc) {
  if (!actor || (actor.type !== "npc" && actor.type !== "hazard")) return;

  // Cap repeated identical actors (e.g., 20 identical skeletons) at weight 3 so one room doesn't skew the AP
  const actorKey = actor.flags?.core?.sourceId || actor._stats?.compendiumSource || actor.id || actor.name;
  const seen = acc.uniqueActorsSeen.get(actorKey) || 0;
  if (seen >= 3) return;
  acc.uniqueActorsSeen.set(actorKey, seen + 1);

  const lvl = Number(actor.system?.details?.level?.value);
  if (Number.isFinite(lvl) && lvl >= -1 && lvl <= 30) {
    if (lvl < acc.minLevel) acc.minLevel = lvl;
    if (lvl > acc.maxLevel) acc.maxLevel = lvl;
  }

  const traitList = Array.isArray(actor.system?.traits?.value) ? actor.system.traits.value : [];

  if (actor.type === "hazard") {
    acc.hazards.total++;
    const traitSet = new Set(traitList.map(t => String(t).toLowerCase()));
    if (traitSet.has("haunt")) acc.hazards.haunts++;
    else if (traitSet.has("environmental")) acc.hazards.environmental++;
    else acc.hazards.traps++;

    // Scan hazard disable text for required skills (Thievery, Religion, Occultism, etc.)
    const disableHtml = actor.system?.details?.disable || "";
    if (disableHtml) {
      scanHtmlText(disableHtml, acc, { collectActorUuids: false });
      const disableLower = stripHtml(disableHtml).toLowerCase();
      for (const slug of Object.keys(CORE_SKILLS)) {
        if (new RegExp(`\\b${slug}\\b`).test(disableLower)) {
          addCount(acc.skills, slug, 1);
        }
      }
    }
    return;
  }

  // NPC creature scan
  acc.creatureCount++;

  for (const rawTrait of traitList) {
    const t = String(rawTrait || "").toLowerCase().trim();
    if (MEANINGFUL_TRAITS[t]) {
      addCount(acc.traits, t, 1);
    }
  }

  // Languages (PF2e Remaster stores on system.details.languages.value; fallback system.traits.languages.value)
  const langList = actor.system?.details?.languages?.value
    || actor.system?.traits?.languages?.value
    || [];
  if (Array.isArray(langList)) {
    for (const rawLang of langList) {
      const l = String(rawLang || "").toLowerCase().trim();
      if (!l || l === "common" || l === "taldane") continue;
      addCount(acc.languages, l, 1);
    }
  }

  // Weaknesses
  const weaknesses = Array.isArray(actor.system?.attributes?.weaknesses) ? actor.system.attributes.weaknesses : [];
  for (const w of weaknesses) {
    const wt = String(w?.type || "").toLowerCase().trim();
    if (wt && HELPFUL_DAMAGE_LABELS[wt]) {
      addCount(acc.weaknesses, wt, 1);
    }
  }

  // Immunities
  const immunities = Array.isArray(actor.system?.attributes?.immunities) ? actor.system.attributes.immunities : [];
  for (const im of immunities) {
    const it = String(im?.type || "").toLowerCase().trim();
    if (it && WATCHOUT_IMMUNITIES[it]) {
      addCount(acc.immunities, it, 1);
    }
  }
  if (traitList.includes("mindless") && !immunities.some(i => i?.type === "mental")) {
    addCount(acc.immunities, "mental", 1);
  }

  // Resistances & notable bypasses (Ghost Touch, Silver, Cold Iron, Vitality, Force)
  const resistances = Array.isArray(actor.system?.attributes?.resistances) ? actor.system.attributes.resistances : [];
  for (const r of resistances) {
    const rt = String(r?.type || "").toLowerCase().trim();
    if (rt === "fire" || rt === "cold" || rt === "electricity" || rt === "acid" || rt === "poison" || rt === "void") {
      addCount(acc.resistances, rt, 1);
    }
    const exceptions = Array.isArray(r?.exceptions) ? r.exceptions : [];
    for (const ex of exceptions) {
      const exKey = String(ex || "").toLowerCase().trim();
      if (exKey === "ghost-touch" || exKey === "cold-iron" || exKey === "silver" || exKey === "adamantine" || exKey === "vitality" || exKey === "force" || exKey === "holy" || exKey === "bludgeoning" || exKey === "slashing") {
        addCount(acc.resistBypasses, exKey, 1);
      }
    }
  }
}

/**
 * Turns raw scan counts into ranked, GM-curatable Player's Guide items.
 */
function buildCuratableDraft(acc, defaultTitle) {
  // 1. Skills (combine direct @Check frequency + light Recall Knowledge weight from dominant traits)
  const skillScores = new Map(acc.skills);
  for (const [trait, count] of acc.traits) {
    const rk = MEANINGFUL_TRAITS[trait]?.rk;
    if (rk && count >= 3) {
      addCount(skillScores, rk, Math.ceil(count / 3));
    }
  }

  const sortedSkills = Array.from(skillScores.entries())
    .sort((a, b) => b[1] - a[1])
    .filter(([, count]) => count > 0);
  const topSkillScore = sortedSkills[0]?.[1] || 1;

  const skills = sortedSkills.slice(0, 12).map(([slug, count], idx) => {
    let tier = "useful";
    if (idx < 3 && count >= Math.max(2, topSkillScore * 0.55)) tier = "strong";
    else if (idx < 7 && count >= Math.max(2, topSkillScore * 0.25)) tier = "recommended";
    return {
      id: `skill-${slug}`,
      slug,
      label: CORE_SKILLS[slug] || titleCase(slug),
      count,
      tier, // "strong" | "recommended" | "useful"
      checked: idx < 8
    };
  });

  // 2. Lore Skills (explicit checks + creature-family suggestions)
  const loreScores = new Map(acc.lores);
  for (const [trait, count] of acc.traits) {
    const lore = MEANINGFUL_TRAITS[trait]?.lore;
    if (lore && count >= 3) {
      addCount(loreScores, lore, Math.ceil(count / 2));
    }
  }
  const lores = Array.from(loreScores.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([label, count], idx) => ({
      id: `lore-${idx}`,
      label,
      count,
      checked: idx < 6
    }));

  // 3. Languages
  const sortedLangs = Array.from(acc.languages.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);
  const topLang = sortedLangs[0]?.[1] || 1;
  const languages = sortedLangs.map(([slug, count], idx) => ({
    id: `lang-${slug}`,
    slug,
    label: localizeLanguage(slug),
    count,
    tier: (idx < 3 && count >= Math.max(2, topLang * 0.45)) ? "strong" : "useful",
    checked: idx < 6
  }));

  // 4. Common Foe & Encounter Themes (skip generic "humanoid" unless it's clearly dominant)
  const themes = Array.from(acc.traits.entries())
    .filter(([slug, count]) => count >= 2 && (slug !== "humanoid" || count >= Math.max(4, acc.creatureCount * 0.3)))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([slug, count], idx) => ({
      id: `theme-${slug}`,
      slug,
      label: MEANINGFUL_TRAITS[slug]?.label || titleCase(slug),
      count,
      checked: idx < 5
    }));

  if (acc.hazards.haunts >= 2) {
    themes.push({ id: "theme-haunts", slug: "haunts", label: "Haunts", count: acc.hazards.haunts, checked: true });
  }
  if (acc.hazards.traps >= 2) {
    themes.push({ id: "theme-traps", slug: "traps", label: "Mechanical Traps & Hazards", count: acc.hazards.traps, checked: true });
  }

  // 5. Helpful Damage Types, Runes & Materials
  const damageHelpScores = new Map();
  for (const [k, v] of acc.weaknesses) {
    const norm = k === "positive" ? "vitality" : (k === "good" ? "holy" : k);
    addCount(damageHelpScores, norm, v * 2);
  }
  for (const [k, v] of acc.resistBypasses) {
    addCount(damageHelpScores, k, v * 2);
  }
  if ((acc.traits.get("incorporeal") || 0) >= 2) addCount(damageHelpScores, "ghost-touch", 4);
  if ((acc.traits.get("undead") || 0) >= 3) addCount(damageHelpScores, "vitality", 3);
  if ((acc.traits.get("swarm") || 0) >= 2 || (acc.traits.get("troop") || 0) >= 2) addCount(damageHelpScores, "area-damage", 4);

  const helpfulOptions = Array.from(damageHelpScores.entries())
    .filter(([k, v]) => v >= 2 && HELPFUL_DAMAGE_LABELS[k])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([key, count], idx) => ({
      id: `help-${key}`,
      key,
      label: HELPFUL_DAMAGE_LABELS[key],
      count,
      checked: idx < 5
    }));

  // 6. Build Watch-Outs / Warnings
  const warnings = [];
  const immAndRes = new Map();
  for (const [k, v] of acc.immunities) addCount(immAndRes, k, v * 2);
  for (const [k, v] of acc.resistances) addCount(immAndRes, k, v);

  for (const [key, score] of Array.from(immAndRes.entries()).sort((a, b) => b[1] - a[1])) {
    if (score < 4 || !WATCHOUT_IMMUNITIES[key]) continue;
    warnings.push({
      id: `warn-${key}`,
      label: WATCHOUT_IMMUNITIES[key].label,
      note: WATCHOUT_IMMUNITIES[key].note,
      checked: warnings.length < 5
    });
  }

  // Save pressure note
  const sortedSaves = Array.from(acc.saves.entries()).sort((a, b) => b[1] - a[1]);
  if (sortedSaves.length > 0 && sortedSaves[0][1] >= 4) {
    const [topSave, topSaveCount] = sortedSaves[0];
    warnings.push({
      id: `warn-save-${topSave}`,
      label: `Frequent ${SAVES[topSave]} Saves`,
      note: `${SAVES[topSave]} saving throws show up often (${topSaveCount} checks scanned)—investing in ${SAVES[topSave]} resilience will pay off.`,
      checked: true
    });
  }

  // Dark scene note
  if (acc.darkSceneCount >= 2 || (acc.sceneCount > 0 && acc.darkSceneCount / acc.sceneCount >= 0.4)) {
    warnings.push({
      id: "warn-darkness",
      label: "Dark Environments",
      note: "A large share of this adventure takes place in low light or darkness—Darkvision, Low-Light Vision, or reliable light sources are strongly encouraged.",
      checked: true
    });
  }

  // 7. Party Role & Class Suggestions (concise, spoiler-free, derived from scan)
  const roles = [];
  const hasUndeadOrHaunts = (acc.traits.get("undead") || 0) >= 3 || acc.hazards.haunts >= 2;
  const hasTraps = acc.hazards.traps >= 2 || (acc.skills.get("thievery") || 0) >= 3;
  const hasSocial = (acc.skills.get("diplomacy") || 0) + (acc.skills.get("deception") || 0) + (acc.skills.get("society") || 0) >= 6;
  const hasOccultArcane = (acc.skills.get("occultism") || 0) + (acc.skills.get("arcana") || 0) >= 5;
  const hasWilderness = (acc.skills.get("nature") || 0) + (acc.skills.get("survival") || 0) >= 5;
  const hasAquatic = (acc.traits.get("aquatic") || 0) + (acc.traits.get("amphibious") || 0) >= 3;

  if (hasUndeadOrHaunts) {
    roles.push({
      id: "role-divine",
      label: "Divine Support & Undead / Haunt Specialists",
      note: "Clerics (Heal font), Champions, Oracles, or characters trained in Religion and Occultism will shine.",
      checked: true
    });
  }
  if (hasTraps) {
    roles.push({
      id: "role-scout",
      label: "Scout & Trap Disarmer",
      note: "High Perception plus Thievery (Rogues, Investigators, Rangers, or Trap Finder feats) will save the party from dangerous hazards.",
      checked: true
    });
  }
  if (hasSocial) {
    roles.push({
      id: "role-face",
      label: "Party Face & Investigator",
      note: "Social encounters and local intrigue matter—someone strong in Diplomacy, Society, or Deception (Bards, Thaumaturges, Swashbucklers, Investigators) will open extra doors.",
      checked: true
    });
  }
  if (hasOccultArcane) {
    roles.push({
      id: "role-scholar",
      label: "Arcane / Occult Scholar",
      note: "Wizards, Witches, Psychics, Bards, and Thaumaturges with strong Occultism or Arcana will uncover valuable clues and weaknesses.",
      checked: true
    });
  }
  if (hasWilderness) {
    roles.push({
      id: "role-wilds",
      label: "Wilderness Guide",
      note: "Druids, Rangers, and characters invested in Nature and Survival will thrive in outdoor exploration.",
      checked: true
    });
  }
  if (hasAquatic) {
    roles.push({
      id: "role-aquatic",
      label: "Water-Ready Adventurers",
      note: "Amphibious ancestries, Athletics (Swim), or water-breathing gear/spells will come in handy.",
      checked: true
    });
  }
  if (roles.length === 0) {
    roles.push({
      id: "role-balanced",
      label: "Balanced Adventuring Party",
      note: "A classic PF2e mix—a sturdy frontliner, reliable Medicine/healing, a Recall Knowledge specialist, and versatile ranged or spell support—will serve well.",
      checked: true
    });
  }

  const levelRange = (acc.minLevel <= acc.maxLevel && Number.isFinite(acc.minLevel))
    ? `Levels ${Math.max(1, acc.minLevel)}–${Math.max(1, acc.maxLevel)}`
    : "Levels 1–10";

  return {
    title: defaultTitle || `${game.world?.title || "Campaign"} — Player's Guide`,
    levelRange,
    introText: "Use this spoiler-free guide to help build a character that fits right into the campaign. Every class and ancestry can succeed—these notes simply highlight skills, languages, and tactics that will come up often.",
    gmNotes: "",
    shareWithPlayers: false,
    stats: {
      journals: acc.journalCount,
      pages: acc.pageCount,
      scenes: acc.sceneCount,
      creatures: acc.creatureCount,
      hazards: acc.hazards.total
    },
    skills,
    lores,
    languages,
    themes,
    helpfulOptions,
    warnings,
    roles
  };
}

/* ------------------------------------------------------------------------- */
/* Spoiler-Free HTML Journal Renderer (Uses Existing .pf2e-ap-card Styling)  */
/* ------------------------------------------------------------------------- */

function renderPlayersGuideHtml(draft) {
  const sections = [];

  // Header Intro Box
  sections.push(`
<aside class="pf2e-ap-card pf2e-read-aloud">
  <div class="pf2e-read-aloud-header">
    <i class="fa-solid fa-compass"></i>
    <span class="pf2e-read-aloud-title">${escapeHtml(draft.title)}${draft.levelRange ? ` (${escapeHtml(draft.levelRange)})` : ""}</span>
  </div>
  <div class="pf2e-read-aloud-body">
    <p>${escapeHtml(draft.introText || "A spoiler-free character creation guide for this campaign.").replace(/\n/g, "<br/>")}</p>
  </div>
</aside>`);

  // GM House Rules / Custom Notes
  if ((draft.gmNotes || "").trim()) {
    sections.push(`
<aside class="pf2e-ap-card pf2e-callout-aside pf2e-callout-gm">
  <div class="pf2e-callout-header">
    <i class="fa-solid fa-scroll"></i>
    <strong>CAMPAIGN NOTES &amp; HOUSE RULES</strong>
  </div>
  <div class="pf2e-callout-body">
    <p>${escapeHtml(draft.gmNotes.trim()).replace(/\n/g, "<br/>")}</p>
  </div>
</aside>`);
  }

  // Party Roles & Character Advice
  const checkedRoles = (draft.roles || []).filter(r => r.checked);
  if (checkedRoles.length) {
    const items = checkedRoles
      .map(r => `<li><strong>${escapeHtml(r.label)}:</strong> ${escapeHtml(r.note)}</li>`)
      .join("\n");
    sections.push(`
<h2>Recommended Party Roles &amp; Options</h2>
<ul>
${items}
</ul>`);
  }

  // Recommended Skills
  const checkedSkills = (draft.skills || []).filter(s => s.checked);
  if (checkedSkills.length) {
    const strong = checkedSkills.filter(s => s.tier === "strong").map(s => escapeHtml(s.label));
    const rec = checkedSkills.filter(s => s.tier === "recommended").map(s => escapeHtml(s.label));
    const useful = checkedSkills.filter(s => s.tier === "useful").map(s => escapeHtml(s.label));

    const rows = [];
    if (strong.length) rows.push(`<tr><td><strong>Strongly Recommended</strong></td><td>${strong.join(", ")}</td></tr>`);
    if (rec.length) rows.push(`<tr><td><strong>Recommended</strong></td><td>${rec.join(", ")}</td></tr>`);
    if (useful.length) rows.push(`<tr><td><strong>Useful</strong></td><td>${useful.join(", ")}</td></tr>`);

    sections.push(`
<h2>Recommended Skills</h2>
<table class="pf2e-ap-table">
  <thead><tr><th>Priority</th><th>Skills</th></tr></thead>
  <tbody>${rows.join("\n")}</tbody>
</table>`);
  }

  // Lore Skills
  const checkedLores = (draft.lores || []).filter(l => l.checked);
  if (checkedLores.length) {
    sections.push(`
<h3>Helpful Lore Skills</h3>
<p>${checkedLores.map(l => `<strong>${escapeHtml(l.label)}</strong>`).join(" · ")}</p>`);
  }

  // Languages
  const checkedLangs = (draft.languages || []).filter(l => l.checked);
  if (checkedLangs.length) {
    const strongLangs = checkedLangs.filter(l => l.tier === "strong").map(l => `<strong>${escapeHtml(l.label)}</strong>`);
    const otherLangs = checkedLangs.filter(l => l.tier !== "strong").map(l => escapeHtml(l.label));
    const lines = [];
    if (strongLangs.length) lines.push(`<p><strong>Most Useful:</strong> ${strongLangs.join(", ")}</p>`);
    if (otherLangs.length) lines.push(`<p><strong>Also Helpful:</strong> ${otherLangs.join(", ")}</p>`);
    sections.push(`
<h2>Recommended Languages</h2>
<p><em>All characters should speak Common, plus consider picking up one or more of the following:</em></p>
${lines.join("\n")}`);
  }

  // Common Themes & Helpful Tactics
  const checkedThemes = (draft.themes || []).filter(t => t.checked);
  const checkedHelp = (draft.helpfulOptions || []).filter(h => h.checked);
  if (checkedThemes.length || checkedHelp.length) {
    const bodyParts = [];
    if (checkedThemes.length) {
      bodyParts.push(`<p><strong>Common Encounter Themes:</strong> ${checkedThemes.map(t => escapeHtml(t.label)).join(", ")}.</p>`);
    }
    if (checkedHelp.length) {
      bodyParts.push(`<p><strong>Handy Damage Types, Runes &amp; Gear:</strong></p><ul>${checkedHelp.map(h => `<li>${escapeHtml(h.label)}</li>`).join("")}</ul>`);
    }
    sections.push(`
<aside class="pf2e-ap-card pf2e-callout-aside pf2e-callout-tactics">
  <div class="pf2e-callout-header">
    <i class="fa-solid fa-shield-halved"></i>
    <strong>TACTICAL HEADS-UP (SPOILER-FREE)</strong>
  </div>
  <div class="pf2e-callout-body">
    ${bodyParts.join("\n")}
  </div>
</aside>`);
  }

  // Build Watch-Outs / Warnings
  const checkedWarnings = (draft.warnings || []).filter(w => w.checked);
  if (checkedWarnings.length) {
    const items = checkedWarnings
      .map(w => `<li><strong>${escapeHtml(w.label)}:</strong> ${escapeHtml(w.note)}</li>`)
      .join("\n");
    sections.push(`
<aside class="pf2e-ap-card pf2e-callout-aside pf2e-callout-hazard">
  <div class="pf2e-callout-header">
    <i class="fa-solid fa-triangle-exclamation"></i>
    <strong>CHARACTER BUILD WATCH-OUTS</strong>
  </div>
  <div class="pf2e-callout-body">
    <ul>${items}</ul>
  </div>
</aside>`);
  }

  return sections.join("\n");
}

/* ------------------------------------------------------------------------- */
/* PlayersGuideApp (ApplicationV2 — Strictly GM-Only, Zero Idle Hooks)       */
/* ------------------------------------------------------------------------- */

export class PlayersGuideApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "pf2e-players-guide-gen",
    tag: "section",
    classes: ["pf2e-gm-utility", "pf2e-pg-window"],
    window: {
      title: "PF2E_AWESOME_GM.PlayersGuide.Title",
      icon: "fa-solid fa-book-bookmark",
      resizable: true
    },
    position: {
      width: 680,
      height: 700
    },
    actions: {
      switchTab: PlayersGuideApp._onSwitchTab,
      selectAllType: PlayersGuideApp._onSelectAllType,
      clearAllType: PlayersGuideApp._onClearAllType,
      toggleFolderGroup: PlayersGuideApp._onToggleFolderGroup,
      toggleFolderOpen: PlayersGuideApp._onToggleFolderOpen,
      runScan: PlayersGuideApp._onRunScan,
      cycleSkillTier: PlayersGuideApp._onCycleSkillTier,
      toggleDraftItem: PlayersGuideApp._onToggleDraftItem,
      generateJournal: PlayersGuideApp._onGenerateJournal
    }
  };

  static PARTS = {
    main: {
      template: `modules/${MODULE_ID}/templates/players-guide.hbs`,
      scrollable: [
        ".pg-scroll-body",
        "[data-pg-scroll-key='journals']",
        "[data-pg-scroll-key='scenes']",
        "[data-pg-scroll-key='actors']",
        "[data-pg-scroll-key='packs']"
      ]
    }
  };

  constructor(options = {}) {
    super(options);
    this._tab = "sources"; // "sources" | "review"
    this._isScanning = false;
    this._scanStatus = "";
    this._savedScrollTop = 0;
    this._savedInnerScrolls = {};
    this._openSections = { journals: false, scenes: false, actors: false, packs: false };
    this._openFolders = new Set();
    this._selectedJournalIds = new Set();
    this._selectedSceneIds = new Set();
    this._selectedActorIds = new Set();
    this._selectedPackIds = new Set();
    this._resolveJournalUuids = true;
    this._showAllCompendiums = false;
    this._searchQuery = "";
    this._draft = null;
  }

  render(options = {}, _legacyOptions = {}) {
    if (typeof options === "boolean") options = { force: options };
    ensurePlayersGuideStylesheet();
    return super.render(options, _legacyOptions);
  }

  async toggle() {
    if (!game.user?.isGM) {
      ui.notifications?.warn("Only the GM can use the AP Player's Guide Generator.");
      return;
    }
    if (!isPlayersGuideEnabled()) {
      ui.notifications?.warn("Enable 'AP Player's Guide Generator' in Module Settings first.");
      return;
    }
    await ensurePlayersGuideStylesheet();
    if (this.rendered) await this.close();
    else this.render({ force: true });
  }

  _preRender(context, options) {
    const root = this.element;
    if (root) {
      const scrollEl = root.querySelector(".pg-scroll-body");
      if (scrollEl) this._savedScrollTop = scrollEl.scrollTop;
      for (const el of root.querySelectorAll("[data-pg-scroll-key]")) {
        const key = el.dataset.pgScrollKey;
        if (key) this._savedInnerScrolls[key] = el.scrollTop;
      }
      for (const d of root.querySelectorAll("[data-pg-section]")) {
        const key = d.dataset.pgSection;
        if (key) this._openSections[key] = Boolean(d.open);
      }
    }
    return super._preRender?.(context, options);
  }

  /* ----------------------------------------------------------------------- */
  /* Source Discovery & Template Context                                     */
  /* ----------------------------------------------------------------------- */

  _getScannableActors() {
    return Array.from(game.actors || []).filter(a => a.type === "npc" || a.type === "hazard");
  }

  _groupDocumentsByFolder(collection, selectedSet, query, typeKey = "doc") {
    const rootMap = new Map();
    const q = (query || "").trim().toLowerCase();
    const hasQuery = q.length > 0;

    for (const doc of collection || []) {
      const docName = String(doc.name || "(Unnamed)");
      const chain = getFolderChain(doc.folder);
      const fullPath = chain.map(f => f.name).join(" / ") || "(Ungrouped)";
      if (hasQuery && !docName.toLowerCase().includes(q) && !fullPath.toLowerCase().includes(q)) {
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
      rootGroup.allIds.push(doc.id);

      const itemObj = {
        id: doc.id,
        name: docName,
        checked: selectedSet.has(doc.id)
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
            const subOpenKey = `${typeKey}:sub:${sf.folderId}`;
            return {
              folderId: sf.folderId,
              folderName: sf.folderName,
              openKey: subOpenKey,
              isOpen: hasQuery || this._openFolders.has(subOpenKey),
              items: sf.items,
              selectedCount: sel,
              totalCount: sf.items.length,
              allSelected: sf.items.length > 0 && sel === sf.items.length,
              isPartial: sel > 0 && sel < sf.items.length
            };
          });
        const totalCount = g.allIds.length;
        const selectedCount = g.allIds.filter(id => selectedSet.has(id)).length;
        const rootOpenKey = `${typeKey}:root:${g.folderId}`;
        return {
          folderId: g.folderId,
          folderName: g.folderName,
          openKey: rootOpenKey,
          isOpen: hasQuery || this._openFolders.has(rootOpenKey),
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

  _collectCompendiumPacks(query) {
    const q = (query || "").trim().toLowerCase();
    const supportedTypes = new Set(["JournalEntry", "Actor", "Scene"]);
    const packs = [];

    for (const pack of game.packs || []) {
      const docType = pack.documentName || pack.metadata?.type;
      if (!supportedTypes.has(docType)) continue;
      const pkg = pack.metadata?.packageName || "";
      // Hide core PF2e system compendiums by default so GMs mainly see Adventure/Module packs
      if (!this._showAllCompendiums && pkg === "pf2e") continue;

      const label = pack.metadata?.label || pack.title || pack.collection;
      const pkgLabel = pack.metadata?.packageType === "world" ? "World" : (pkg || "Module");
      if (q && !label.toLowerCase().includes(q) && !pkgLabel.toLowerCase().includes(q)) continue;

      packs.push({
        id: pack.collection,
        label,
        docType,
        pkgLabel,
        checked: this._selectedPackIds.has(pack.collection)
      });
    }

    return packs.sort((a, b) => a.pkgLabel.localeCompare(b.pkgLabel) || a.label.localeCompare(b.label));
  }

  async _prepareContext(_options) {
    const journalGroups = this._groupDocumentsByFolder(game.journal, this._selectedJournalIds, this._searchQuery, "journal");
    const sceneGroups = this._groupDocumentsByFolder(game.scenes, this._selectedSceneIds, this._searchQuery, "scene");
    const actorGroups = this._groupDocumentsByFolder(this._getScannableActors(), this._selectedActorIds, this._searchQuery, "actor");
    const compendiums = this._collectCompendiumPacks(this._searchQuery);

    const totalSelected = this._selectedJournalIds.size
      + this._selectedSceneIds.size
      + this._selectedActorIds.size
      + this._selectedPackIds.size;

    const draft = this._draft;
    const tierMeta = {
      strong:      { label: "Strong", cls: "tier-strong" },
      recommended: { label: "Rec",    cls: "tier-rec" },
      useful:      { label: "Useful", cls: "tier-useful" }
    };

    const reviewSkills = draft
      ? draft.skills.map(s => ({ ...s, tierLabel: tierMeta[s.tier]?.label || "Useful", tierCls: tierMeta[s.tier]?.cls || "tier-useful" }))
      : [];

    return {
      isSourcesTab: this._tab === "sources",
      isReviewTab: this._tab === "review",
      hasDraft: Boolean(draft),
      isScanning: this._isScanning,
      scanStatus: this._scanStatus,
      searchQuery: this._searchQuery,
      openSections: { ...this._openSections },
      resolveJournalUuids: this._resolveJournalUuids,
      showAllCompendiums: this._showAllCompendiums,
      journalGroups,
      sceneGroups,
      actorGroups,
      compendiums,
      hasJournals: journalGroups.length > 0,
      hasScenes: sceneGroups.length > 0,
      hasActors: actorGroups.length > 0,
      hasCompendiums: compendiums.length > 0,
      selectedJournalsCount: this._selectedJournalIds.size,
      selectedScenesCount: this._selectedSceneIds.size,
      selectedActorsCount: this._selectedActorIds.size,
      selectedPacksCount: this._selectedPackIds.size,
      totalSelected,
      canScan: totalSelected > 0 && !this._isScanning,
      draft,
      reviewSkills,
      hasReviewSkills: reviewSkills.length > 0,
      hasReviewLores: Boolean(draft?.lores?.length),
      hasReviewLanguages: Boolean(draft?.languages?.length),
      hasReviewThemes: Boolean(draft?.themes?.length),
      hasReviewHelpful: Boolean(draft?.helpfulOptions?.length),
      hasReviewWarnings: Boolean(draft?.warnings?.length),
      hasReviewRoles: Boolean(draft?.roles?.length)
    };
  }

  /* ----------------------------------------------------------------------- */
  /* DOM Input Listeners                                                     */
  /* ----------------------------------------------------------------------- */

  _onRender(context, options) {
    super._onRender?.(context, options);
    const root = this.element;
    if (!root) return;

    const scrollEl = root.querySelector(".pg-scroll-body");
    if (scrollEl && this._savedScrollTop > 0) scrollEl.scrollTop = this._savedScrollTop;

    // Restore inner section scroll positions so checking items never jumps back to top
    for (const el of root.querySelectorAll("[data-pg-scroll-key]")) {
      const key = el.dataset.pgScrollKey;
      const saved = key ? this._savedInnerScrolls[key] : 0;
      if (saved > 0) el.scrollTop = saved;
    }

    // Prevent All / None / Clear buttons inside <summary> from toggling <details> open/closed
    for (const btn of root.querySelectorAll(".pg-summary-actions button")) {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
      });
    }

    // Track open/closed accordion state + auto-scroll newly expanded sections into view
    for (const details of root.querySelectorAll("[data-pg-section]")) {
      const key = details.dataset.pgSection;
      if (!key) continue;
      details.addEventListener("toggle", () => {
        this._openSections[key] = Boolean(details.open);
        if (details.open && scrollEl) {
          requestAnimationFrame(() => {
            const containerRect = scrollEl.getBoundingClientRect();
            const detailsRect = details.getBoundingClientRect();
            if (detailsRect.bottom > containerRect.bottom) {
              const overflow = detailsRect.bottom - containerRect.bottom + 12;
              const maxAdvance = Math.max(0, detailsRect.top - containerRect.top - 8);
              scrollEl.scrollTo({
                top: scrollEl.scrollTop + Math.min(overflow, maxAdvance),
                behavior: "smooth"
              });
            }
          });
        }
      });
    }

    // Source search filter (preserve cursor focus across re-render)
    const searchEl = root.querySelector("[data-pg-search]");
    if (searchEl) {
      if (this._restoreSearchPos != null) {
        searchEl.focus();
        try { searchEl.setSelectionRange(this._restoreSearchPos, this._restoreSearchPos); } catch { /* ignore */ }
        this._restoreSearchPos = null;
      }
      searchEl.addEventListener("input", () => {
        this._searchQuery = searchEl.value;
        this._restoreSearchPos = searchEl.selectionStart ?? searchEl.value.length;
        this.render({ force: false });
      });
    }

    // Source checkboxes
    for (const cb of root.querySelectorAll("[data-pg-source-type]")) {
      cb.addEventListener("change", () => {
        const type = cb.dataset.pgSourceType;
        const id = cb.dataset.pgId;
        const set = this._getSourceSet(type);
        if (!set || !id) return;
        if (cb.checked) set.add(id);
        else set.delete(id);
        this.render({ force: false });
      });
    }

    // Scan option toggles
    const resolveCb = root.querySelector("[data-pg-opt='resolveJournalUuids']");
    if (resolveCb) {
      resolveCb.addEventListener("change", () => {
        this._resolveJournalUuids = Boolean(resolveCb.checked);
      });
    }
    const allPacksCb = root.querySelector("[data-pg-opt='showAllCompendiums']");
    if (allPacksCb) {
      allPacksCb.addEventListener("change", () => {
        this._showAllCompendiums = Boolean(allPacksCb.checked);
        this.render({ force: false });
      });
    }

    // Draft text/checkbox fields (Review tab)
    for (const el of root.querySelectorAll("[data-pg-draft-field]")) {
      const field = el.dataset.pgDraftField;
      if (!field || !this._draft) continue;
      const evType = el.type === "checkbox" ? "change" : "input";
      el.addEventListener(evType, () => {
        this._draft[field] = el.type === "checkbox" ? Boolean(el.checked) : el.value;
      });
    }
  }

  _getSourceSet(type) {
    if (type === "journal") return this._selectedJournalIds;
    if (type === "scene") return this._selectedSceneIds;
    if (type === "actor") return this._selectedActorIds;
    if (type === "pack") return this._selectedPackIds;
    return null;
  }

  /* ----------------------------------------------------------------------- */
  /* Action Handlers                                                         */
  /* ----------------------------------------------------------------------- */

  static _onSwitchTab(_e, target) {
    const tab = target.dataset.tab;
    if (tab === "sources" || (tab === "review" && this._draft)) {
      this._tab = tab;
      this._savedScrollTop = 0;
      this.render({ force: false });
    }
  }

  static _onSelectAllType(e, target) {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    const type = target.dataset.sourceType;
    const set = this._getSourceSet(type);
    if (!set) return;
    if (type === "journal") {
      for (const g of this._groupDocumentsByFolder(game.journal, set, this._searchQuery)) {
        for (const id of g.allIds) set.add(id);
      }
    } else if (type === "scene") {
      for (const g of this._groupDocumentsByFolder(game.scenes, set, this._searchQuery)) {
        for (const id of g.allIds) set.add(id);
      }
    } else if (type === "actor") {
      for (const g of this._groupDocumentsByFolder(this._getScannableActors(), set, this._searchQuery)) {
        for (const id of g.allIds) set.add(id);
      }
    } else if (type === "pack") {
      for (const p of this._collectCompendiumPacks(this._searchQuery)) set.add(p.id);
    }
    this.render({ force: false });
  }

  static _onClearAllType(e, target) {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    const set = this._getSourceSet(target.dataset.sourceType);
    if (!set) return;
    set.clear();
    this.render({ force: false });
  }

  static _onToggleFolderGroup(_e, target) {
    const type = target.dataset.sourceType;
    const folderId = target.dataset.folderId;
    const scope = target.dataset.folderScope || "leaf";
    const set = this._getSourceSet(type);
    const collection = type === "journal"
      ? Array.from(game.journal || [])
      : (type === "scene"
        ? Array.from(game.scenes || [])
        : (type === "actor" ? this._getScannableActors() : null));
    if (!set || !collection) return;

    const docs = folderId === "__root__"
      ? collection.filter(d => !d.folder)
      : (scope === "root"
        ? collection.filter(d => getFolderChain(d.folder)[0]?.id === folderId)
        : collection.filter(d => d.folder?.id === folderId));
    const allChecked = docs.length > 0 && docs.every(d => set.has(d.id));
    for (const d of docs) {
      if (allChecked) set.delete(d.id);
      else set.add(d.id);
    }
    this.render({ force: false });
  }

  static _onToggleFolderOpen(_e, target) {
    const key = target.dataset.folderKey;
    if (!key) return;
    if (this._openFolders.has(key)) this._openFolders.delete(key);
    else this._openFolders.add(key);
    this.render({ force: false });
  }

  static async _onRunScan() {
    await this.runAdventureScan();
  }

  static _onToggleDraftItem(_e, target) {
    if (!this._draft) return;
    const listKey = target.dataset.list;
    const itemId = target.dataset.itemId;
    const arr = this._draft[listKey];
    if (!Array.isArray(arr)) return;
    const entry = arr.find(x => x.id === itemId);
    if (entry) {
      entry.checked = !entry.checked;
      this.render({ force: false });
    }
  }

  static _onCycleSkillTier(_e, target) {
    if (!this._draft) return;
    const itemId = target.dataset.itemId;
    const entry = this._draft.skills?.find(s => s.id === itemId);
    if (!entry) return;
    const order = ["strong", "recommended", "useful"];
    entry.tier = order[(order.indexOf(entry.tier) + 1) % order.length];
    entry.checked = true;
    this.render({ force: false });
  }

  static async _onGenerateJournal() {
    await this.generateJournalEntry();
  }

  /* ----------------------------------------------------------------------- */
  /* Scan Execution & Journal Generation                                     */
  /* ----------------------------------------------------------------------- */

  _setStatus(text) {
    this._scanStatus = text;
    const statusEl = this.element?.querySelector?.(".pg-status-text");
    if (statusEl) statusEl.textContent = text;
  }

  _guessDefaultTitle() {
    for (const jId of this._selectedJournalIds) {
      const j = game.journal?.get(jId);
      const rootName = getFolderChain(j?.folder)[0]?.name;
      if (rootName) return `${rootName} — Player's Guide`;
    }
    for (const sId of this._selectedSceneIds) {
      const sc = game.scenes?.get(sId);
      const rootName = getFolderChain(sc?.folder)[0]?.name;
      if (rootName) return `${rootName} — Player's Guide`;
    }
    for (const aId of this._selectedActorIds) {
      const a = game.actors?.get(aId);
      const rootName = getFolderChain(a?.folder)[0]?.name;
      if (rootName) return `${rootName} — Player's Guide`;
    }
    for (const pId of this._selectedPackIds) {
      const pack = game.packs?.get(pId);
      if (pack?.metadata?.label) return `${pack.metadata.label} — Player's Guide`;
    }
    return `${game.world?.title || "Campaign"} — Player's Guide`;
  }

  async runAdventureScan() {
    if (this._isScanning || !game.user?.isGM) return;
    const total = this._selectedJournalIds.size + this._selectedSceneIds.size + this._selectedActorIds.size + this._selectedPackIds.size;
    if (total === 0) {
      ui.notifications?.warn("Select at least one Journal, Scene, Actor, or Compendium Pack to scan.");
      return;
    }

    this._isScanning = true;
    this._scanStatus = "Scanning sources...";
    this.render({ force: false });

    try {
      const acc = createScanAccumulator();

      // 1. Scan selected World Journals
      for (const jId of this._selectedJournalIds) {
        const journal = game.journal?.get(jId);
        if (!journal) continue;
        acc.journalCount++;
        for (const page of journal.pages || []) {
          if (page.type !== "text") continue;
          acc.pageCount++;
          scanHtmlText(page.text?.content || "", acc, { collectActorUuids: this._resolveJournalUuids });
        }
      }

      // 2. Scan selected World Scenes (tokens + scene darkness)
      for (const sId of this._selectedSceneIds) {
        const scene = game.scenes?.get(sId);
        if (!scene) continue;
        acc.sceneCount++;
        const darkLvl = Number(scene.environment?.darknessLevel ?? scene.darkness ?? 0);
        const globalOn = scene.environment?.globalLight?.enabled ?? scene.globalLight ?? false;
        if (darkLvl >= 0.5 || !globalOn) acc.darkSceneCount++;

        for (const tokenDoc of scene.tokens || []) {
          const actor = tokenDoc.actor;
          if (!actor || actor.type === "character" || actor.type === "party" || actor.hasPlayerOwner) continue;
          scanActorDocument(actor, acc);
        }
      }

      // 3. Scan selected World Actors (NPCs & Hazards)
      for (const aId of this._selectedActorIds) {
        const actor = game.actors?.get(aId);
        if (!actor || (actor.type !== "npc" && actor.type !== "hazard")) continue;
        scanActorDocument(actor, acc);
      }

      // 4. Scan selected Compendium Packs (on-demand)
      for (const packId of this._selectedPackIds) {
        const pack = game.packs?.get(packId);
        if (!pack) continue;
        this._setStatus(`Loading compendium: ${pack.metadata?.label || packId}...`);
        const docs = await pack.getDocuments();
        for (const doc of docs) {
          if (doc.documentName === "JournalEntry") {
            acc.journalCount++;
            for (const page of doc.pages || []) {
              if (page.type !== "text") continue;
              acc.pageCount++;
              scanHtmlText(page.text?.content || "", acc, { collectActorUuids: this._resolveJournalUuids });
            }
          } else if (doc.documentName === "Actor") {
            scanActorDocument(doc, acc);
          } else if (doc.documentName === "Scene") {
            acc.sceneCount++;
            const darkLvl = Number(doc.environment?.darknessLevel ?? doc.darkness ?? 0);
            const globalOn = doc.environment?.globalLight?.enabled ?? doc.globalLight ?? false;
            if (darkLvl >= 0.5 || !globalOn) acc.darkSceneCount++;
            for (const td of doc.tokens || []) {
              if (td.actor && (td.actor.type === "npc" || td.actor.type === "hazard")) {
                scanActorDocument(td.actor, acc);
              }
            }
          }
        }
      }

      // 5. Resolve @UUID[...] actor references found in Journals (batched, capped at 300)
      if (this._resolveJournalUuids && acc.uuidActorCandidates.size > 0) {
        const uuids = Array.from(acc.uuidActorCandidates).slice(0, 300);
        const batchSize = 15;
        for (let i = 0; i < uuids.length; i += batchSize) {
          this._setStatus(`Resolving creatures (${Math.min(i + batchSize, uuids.length)} / ${uuids.length})...`);
          const batch = uuids.slice(i, i + batchSize);
          const resolved = await Promise.all(batch.map(u => fromUuid(u).catch(() => null)));
          for (const doc of resolved) {
            if (doc?.documentName === "Actor") scanActorDocument(doc, acc);
          }
        }
      }

      this._draft = buildCuratableDraft(acc, this._guessDefaultTitle());
      this._tab = "review";
      this._savedScrollTop = 0;
      ui.notifications?.info(
        `Scan complete: ${acc.journalCount} journals, ${acc.sceneCount} scenes, ${acc.creatureCount} creatures, ${acc.hazards.total} hazards.`
      );
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Player's Guide scan failed:", err);
      ui.notifications?.error("Adventure scan encountered an error. Check console for details.");
    } finally {
      this._isScanning = false;
      this._scanStatus = "";
      this.render({ force: false });
    }
  }

  async generateJournalEntry() {
    if (!this._draft || !game.user?.isGM) return;

    const title = (this._draft.title || "").trim() || "Campaign Player's Guide";
    const html = renderPlayersGuideHtml(this._draft);
    const defaultOwnership = this._draft.shareWithPlayers
      ? CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER
      : CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE;

    try {
      const journal = await JournalEntry.create({
        name: title,
        ownership: { default: defaultOwnership },
        pages: [{
          name: "Player's Guide",
          type: "text",
          text: { content: html, format: CONST.JOURNAL_ENTRY_PAGE_FORMATS?.HTML ?? 1 }
        }],
        flags: {
          [MODULE_ID]: {
            isPlayersGuide: true,
            generatedAt: Date.now()
          }
        }
      });

      if (journal) {
        ui.notifications?.info(
          this._draft.shareWithPlayers
            ? `Created & shared "${title}" with players (Observer permission).`
            : `Created "${title}" (GM-only until you're ready to share).`
        );
        journal.sheet?.render?.({ force: true });
      }
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed to create Player's Guide Journal:", err);
      ui.notifications?.error("Could not create Player's Guide Journal Entry.");
    }
  }
}
