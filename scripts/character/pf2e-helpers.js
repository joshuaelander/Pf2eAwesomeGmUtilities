/**
 * PF2e Awesome GM Utilities - Shared Pure PF2e Character Constants & Rule Helpers
 *
 * Zero-import leaf module shared by `spellcasting-rules.js`, `character-checker-engine.js`,
 * `level-planner-engine.js`, `character-checker-app.js`, and `level-planner-app.js`
 * with zero circular imports and full PF2e v7/v8 (`flags.pf2e` + `flags.system`) parity.
 */

export const VARIANT_RULES_MODULE_ID = "pf2e-awesome-variant-rules";

export const ABILITY_KEYS = ["str", "dex", "con", "int", "wis", "cha"];

export const ABILITY_LABELS = {
  str: "STR",
  dex: "DEX",
  con: "CON",
  int: "INT",
  wis: "WIS",
  cha: "CHA"
};

export const TRADITION_LABELS = {
  arcane: "Arcane",
  divine: "Divine",
  occult: "Occult",
  primal: "Primal"
};

export const CASTING_TYPE_LABELS = {
  prepared: "Prepared",
  spontaneous: "Spontaneous",
  innate: "Innate",
  focus: "Focus"
};

export const CORE_SKILL_SLUGS = [
  "acrobatics",
  "arcana",
  "athletics",
  "crafting",
  "deception",
  "diplomacy",
  "intimidation",
  "medicine",
  "nature",
  "occultism",
  "performance",
  "religion",
  "society",
  "stealth",
  "survival",
  "thievery"
];

export const SKILL_RANK_LABELS = ["Untrained", "Trained", "Expert", "Master", "Legendary"];
export const SKILL_RANK_SHORT = ["U", "T", "E", "M", "L"];
export const SKILL_RANK_WORD_MAP = { trained: 1, expert: 2, master: 3, legendary: 4 };

/** FeatGroup IDs on `actor.feats` that represent non-slotted / auto-granted feature buckets. */
export const NON_SLOTTED_FEAT_GROUPS = new Set([
  "classfeature",
  "ancestryfeature",
  "pfsboon",
  "deityboon",
  "curse",
  "bonus",
  "mythic",
  "calling"
]);

/** Item types that represent combat/inventory churn and never affect character build completeness or level plans. */
export const NON_BUILD_ITEM_TYPES = new Set([
  "effect",
  "condition",
  "consumable",
  "ammo",
  "treasure",
  "backpack",
  "action",
  "melee",
  "kit",
  "shield",
  "affliction",
  "equipment"
]);

/**
 * Returns true if an `updateActor` diff touches ONLY transient combat/token fields
 * (HP, temp HP, stamina, hero points, focus pool spend, prototype token) and cannot affect build state.
 * @param {object} changes
 * @returns {boolean}
 */
export function isCombatOnlyActorUpdate(changes) {
  if (!changes || typeof changes !== "object") return false;
  const topKeys = Object.keys(changes).filter(k => k !== "_id");
  if (topKeys.length === 0) return true;
  for (const k of topKeys) {
    if (k === "prototypeToken") continue;
    if (k === "system") {
      const sys = changes.system;
      if (!sys || typeof sys !== "object") continue;
      const sysKeys = Object.keys(sys);
      for (const sk of sysKeys) {
        if (sk === "attributes") {
          const attrKeys = Object.keys(sys.attributes || {});
          if (attrKeys.some(ak => ak !== "hp" && ak !== "shield" && ak !== "stamina")) return false;
        } else if (sk === "resources") {
          const resKeys = Object.keys(sys.resources || {});
          for (const rk of resKeys) {
            if (rk === "heroPoints" || rk === "mythicPoints") continue;
            if (rk === "focus" && typeof sys.resources.focus === "object" && sys.resources.focus && !("max" in sys.resources.focus)) {
              continue;
            }
            return false;
          }
        } else {
          return false;
        }
      }
      continue;
    }
    return false;
  }
  return true;
}

/* ------------------------------------------------------------------------- */
/* 1. STRING, SLUG & DESCRIPTION HELPERS                                     */
/* ------------------------------------------------------------------------- */

export function normalizeSlug(val) {
  if (!val) return "";
  return String(val)
    .toLowerCase()
    .trim()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function slugToCamelCase(raw) {
  const s = normalizeSlug(raw);
  return s ? s.replace(/-([a-z0-9])/g, (_, ch) => ch.toUpperCase()) : "";
}

export function getItemSlug(item) {
  return normalizeSlug(item?.slug || item?.system?.slug || item?.name || "");
}

export function capitalize(str) {
  if (!str) return "";
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Unwraps a PF2e selection/flag value that may be a plain string or `{ value: string }`.
 */
export function unwrapStringValue(val) {
  if (typeof val === "string") return val;
  if (val && typeof val === "object" && typeof val.value === "string") return val.value;
  return "";
}

/**
 * Strips leading PF2e statblock header lines (Prerequisites/Access/Frequency/Trigger/Requirements/Cost
 * + divider `<hr>`) and trailing `Special` sections from a feat HTML description.
 */
export function stripFeatDescriptionBody(html) {
  let body = String(html || "").replace(
    /^\s*(?:<p[^>]*>\s*<(?:strong|b)[^>]*>\s*(?:Prerequisites?|Access|Frequency|Trigger|Requirements?|Cost)\b[\s\S]*?<\/p>\s*)+/i,
    ""
  );
  body = body.replace(/^\s*<hr\b[^>]*>\s*/i, "");
  const specialIdx = body.search(/<p[^>]*>\s*<(?:strong|b)[^>]*>\s*Special\b/i);
  return specialIdx >= 0 ? body.slice(0, specialIdx) : body;
}

export function isLikelyCompendiumOrItemUuid(val) {
  return typeof val === "string" && /^(?:Compendium\.[^.]+\.[^.]+\.|Item\.)/i.test(val.trim());
}

/**
 * Extracts a sorted, deduplicated array of integer levels from a PF2e class progression field
 * (`number[]` or `{ value: number[] }`), falling back to `fallback` when empty.
 */
export function extractLevelArray(field, fallback = []) {
  const raw = Array.isArray(field) ? field : (Array.isArray(field?.value) ? field.value : null);
  if (!raw || raw.length === 0) return [...fallback];
  const nums = raw
    .map(Number)
    .filter(n => Number.isFinite(n) && n >= 1 && n <= 20)
    .sort((a, b) => a - b);
  return nums.length > 0 ? Array.from(new Set(nums)) : [...fallback];
}

/* ------------------------------------------------------------------------- */
/* 2. FOUNDRY V14 & PF2E DOCUMENT / RULE ELEMENT HELPERS                     */
/* ------------------------------------------------------------------------- */

/**
 * Returns Foundry v14's native `ForcedDeletion` (`_del`) operator for removing nested keys cleanly.
 */
export function getForcedDeletionOperator(fallback = undefined) {
  const ForcedDeletion = foundry?.data?.operators?.ForcedDeletion;
  if (globalThis._del !== undefined) return globalThis._del;
  if (typeof ForcedDeletion === "function") return new ForcedDeletion();
  if (ForcedDeletion !== undefined) return ForcedDeletion;
  return fallback;
}

/**
 * Returns the granting parent Item ID from either `flags.pf2e.grantedBy` or PF2e v7/v8 `flags.system.grantedBy`.
 */
export function getItemGrantedById(item) {
  return item?.flags?.pf2e?.grantedBy?.id || item?.flags?.system?.grantedBy?.id || null;
}

/**
 * Returns the compendium/source UUID for an embedded PF2e item (or `""` if none).
 */
export function getItemSourceUuid(item) {
  const raw = item?._stats?.compendiumSource || item?.flags?.core?.sourceId || "";
  return typeof raw === "string" ? raw.trim() : "";
}

/**
 * Resolves the canonical PF2e `ChoiceSet` flag name for a rule element.
 */
export function getChoiceSetFlag(rule, itemSlugOrName, ruleIndex = 0) {
  if (typeof rule?.flag === "string" && rule.flag.trim()) return rule.flag.trim();
  const camel = slugToCamelCase(itemSlugOrName);
  return camel || `choice${ruleIndex}`;
}

/**
 * Collects merged Rule Element `ChoiceSet` selections from legacy (`flags.pf2e.rulesSelections`),
 * modern PF2e v7/v8 (`flags.system.rulesSelections`), and inline `ChoiceSet.selection` entries.
 */
export function getItemRuleSelectionsMap(item) {
  const merged = {};
  const ingest = (obj) => {
    if (!obj || typeof obj !== "object") return;
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined && v !== null && v !== "") merged[k] = v;
    }
  };
  ingest(item?.flags?.pf2e?.rulesSelections);
  ingest(item?.flags?.system?.rulesSelections);

  const rules = Array.isArray(item?.system?.rules) ? item.system.rules : [];
  for (let idx = 0; idx < rules.length; idx++) {
    const r = rules[idx];
    if (r?.key !== "ChoiceSet" || r.selection === undefined || r.selection === null || r.selection === "") continue;
    const fl = getChoiceSetFlag(r, item?.slug || item?.system?.slug || item?.name || "", idx);
    if (fl && !(fl in merged)) merged[fl] = r.selection;
  }
  return merged;
}

/**
 * Builds lowercased UUID & name lookup Sets for an array of embedded PF2e Spell items.
 */
export function indexSpellUuidsAndNames(spells) {
  const uuids = new Set();
  const names = new Set();
  for (const sp of spells || []) {
    const cSrc = getItemSourceUuid(sp);
    if (cSrc) uuids.add(cSrc.toLowerCase());
    if (sp?.name) names.add(String(sp.name).trim().toLowerCase());
  }
  return { uuids, names };
}

/**
 * Checks whether a feat document, snapshot, or index record is an Archetype Dedication feat.
 */
export function isDedicationFeat(source) {
  if (!source) return false;
  if (source.isDedication === true) return true;
  const rawTraits = Array.isArray(source.traits)
    ? source.traits
    : (Array.isArray(source.system?.traits?.value) ? source.system.traits.value : []);
  if (rawTraits.some(t => normalizeSlug(t) === "dedication")) return true;
  return /\bdedication\b/i.test(String(source.name || ""));
}

/**
 * Builds a clean, portable feat snapshot from either a Foundry `Item` document or a lightweight index record.
 */
export function buildFeatSnapshot(source, overrides = null) {
  if (!source) return null;
  const rawPrereqs = Array.isArray(source.prerequisites)
    ? source.prerequisites
    : (Array.isArray(source.system?.prerequisites?.value) ? source.system.prerequisites.value : []);
  const prerequisites = rawPrereqs
    .map(p => (typeof p === "string" ? p : (p?.value || "")))
    .filter(Boolean);
  const rawLevel = source.level !== undefined
    ? (typeof source.level === "object" ? source.level?.value : source.level)
    : source.system?.level?.value;
  const level = Number.isFinite(Number(rawLevel)) ? Number(rawLevel) : 0;

  return {
    uuid: source.uuid || null,
    name: String(source.name || ""),
    img: source.img || "systems/pf2e/icons/default-icons/feat.svg",
    level,
    category: source.category ?? source.system?.category ?? "",
    isDedication: isDedicationFeat(source),
    prerequisites,
    ...(overrides || {})
  };
}

/* ------------------------------------------------------------------------- */
/* 3. ZERO-EVAL PF2E NUMERIC / BRACKET / TERNARY FORMULA EVALUATOR           */
/* ------------------------------------------------------------------------- */

/**
 * Splits a comma-separated argument string at top-level parentheses depth 0.
 */
export function splitTopLevelCommas(str) {
  const args = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    else if (ch === "," && depth === 0) {
      args.push(str.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = str.slice(start).trim();
  if (tail) args.push(tail);
  return args;
}

/**
 * Safely evaluates PF2e numeric / bracket / ternary / comparison / rounding / arithmetic
 * Rule Element formulas (e.g. `ternary(gte(@actor.level,4),floor(@actor.level/2),1)`)
 * with zero `eval()` / `Function` usage.
 */
export function evalPf2eNumericExpr(rawVal, { actorLevel = 1, itemLevel = 1 } = {}) {
  if (typeof rawVal === "number" && Number.isFinite(rawVal)) return rawVal;
  if (rawVal && typeof rawVal === "object") {
    if (Array.isArray(rawVal.brackets)) {
      for (const b of rawVal.brackets) {
        const start = b?.start != null ? Number(b.start) : -Infinity;
        const end = b?.end != null ? Number(b.end) : Infinity;
        if (actorLevel >= start && actorLevel <= end) {
          return evalPf2eNumericExpr(b.value, { actorLevel, itemLevel });
        }
      }
      return null;
    }
    if ("value" in rawVal) return evalPf2eNumericExpr(rawVal.value, { actorLevel, itemLevel });
    return null;
  }
  if (typeof rawVal !== "string") return null;
  const trimmed = rawVal.trim();
  if (!trimmed) return null;
  const directNum = Number(trimmed);
  if (Number.isFinite(directNum)) return directNum;

  const substituted = trimmed
    .replace(/\{actor\|(?:system\.details\.)?level(?:\.value)?\}/gi, String(actorLevel))
    .replace(/\{item\|(?:system\.)?level(?:\.value)?\}/gi, String(itemLevel))
    .replace(/@actor\.system\.details\.level\.value\b/gi, String(actorLevel))
    .replace(/@actor\.level\b/gi, String(actorLevel))
    .replace(/@item\.system\.level\.value\b/gi, String(itemLevel))
    .replace(/@item\.level\b/gi, String(itemLevel));

  const evalNode = (expr, depth = 0) => {
    if (depth > 14) return null;
    let s = String(expr || "").trim();
    if (!s) return null;

    while (s.startsWith("(") && s.endsWith(")")) {
      let d = 0;
      let wraps = true;
      for (let i = 0; i < s.length; i++) {
        if (s[i] === "(") d++;
        else if (s[i] === ")") d--;
        if (d === 0 && i < s.length - 1) {
          wraps = false;
          break;
        }
      }
      if (!wraps) break;
      s = s.slice(1, -1).trim();
    }

    const asNum = Number(s);
    if (s !== "" && Number.isFinite(asNum)) return asNum;

    let paren = 0;
    for (let i = s.length - 1; i >= 1; i--) {
      const ch = s[i];
      if (ch === ")") paren++;
      else if (ch === "(") paren--;
      else if (paren === 0 && (ch === "+" || ch === "-")) {
        const prev = s.slice(0, i).trim();
        if (prev && !/[+\-*/(,]$/.test(prev)) {
          const lhs = evalNode(prev, depth + 1);
          const rhs = evalNode(s.slice(i + 1), depth + 1);
          if (lhs === null || rhs === null) return null;
          return ch === "+" ? lhs + rhs : lhs - rhs;
        }
      }
    }

    paren = 0;
    for (let i = s.length - 1; i >= 1; i--) {
      const ch = s[i];
      if (ch === ")") paren++;
      else if (ch === "(") paren--;
      else if (paren === 0 && (ch === "*" || ch === "/")) {
        const lhs = evalNode(s.slice(0, i), depth + 1);
        const rhs = evalNode(s.slice(i + 1), depth + 1);
        if (lhs === null || rhs === null) return null;
        if (ch === "/") return rhs === 0 ? null : lhs / rhs;
        return lhs * rhs;
      }
    }

    const fnMatch = s.match(/^([a-z]+)\(([\s\S]*)\)$/i);
    if (!fnMatch) return null;
    const fn = fnMatch[1].toLowerCase();
    const args = splitTopLevelCommas(fnMatch[2]);

    if (fn === "ternary" && args.length === 3) {
      const cond = evalNode(args[0], depth + 1);
      return cond === null ? null : (cond ? evalNode(args[1], depth + 1) : evalNode(args[2], depth + 1));
    }
    if ((fn === "gte" || fn === "gt" || fn === "lte" || fn === "lt" || fn === "eq") && args.length === 2) {
      const a = evalNode(args[0], depth + 1);
      const b = evalNode(args[1], depth + 1);
      if (a === null || b === null) return null;
      if (fn === "gte") return a >= b ? 1 : 0;
      if (fn === "gt") return a > b ? 1 : 0;
      if (fn === "lte") return a <= b ? 1 : 0;
      if (fn === "lt") return a < b ? 1 : 0;
      return a === b ? 1 : 0;
    }
    if ((fn === "min" || fn === "max") && args.length >= 1) {
      const vals = args.map(a => evalNode(a, depth + 1));
      return vals.some(v => v === null) ? null : (fn === "min" ? Math.min(...vals) : Math.max(...vals));
    }
    if ((fn === "floor" || fn === "ceil" || fn === "round") && args.length === 1) {
      const v = evalNode(args[0], depth + 1);
      if (v === null) return null;
      return fn === "floor" ? Math.floor(v) : (fn === "ceil" ? Math.ceil(v) : Math.round(v));
    }
    return null;
  };

  return evalNode(substituted);
}
