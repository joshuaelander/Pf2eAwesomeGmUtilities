/**
 * PF2e Awesome GM Utilities - Custom Item & Rule Element Builder
 *
 * Strictly GM-only, zero-idle-hook ApplicationV2 workshop for creating custom PF2e items
 * (Equipment, Weapons, Armor, Consumables, Effects, Feats, and Relics) or editing any
 * existing item's Rule Elements via drag-and-drop without memorizing PF2e JSON syntax.
 *
 * Builds verified PF2e Remaster Rule Elements:
 *  FlatModifier, DamageDice, Resistance, Weakness, Immunity, Sense, BaseSpeed,
 *  RollOption (toggleable activations auto-wired into predicate dropdowns), Note,
 *  TokenLight, GrantItem (drag-and-drop UUID), and ActiveEffectLike (Languages).
 */

import { MODULE_ID } from "../constants.js";
import { escapeHtml } from "../utils.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export const RULE_BUILDER_ENABLE_SETTING = "enableRuleBuilder";

export function isRuleBuilderEnabled() {
  try {
    return Boolean(game.settings?.get(MODULE_ID, RULE_BUILDER_ENABLE_SETTING));
  } catch {
    return true;
  }
}

/* ------------------------------------------------------------------------- */
/* Runtime Stylesheet Fallback (Hot-Reload Friendly)                         */
/* ------------------------------------------------------------------------- */

let _stylesheetLoaded = false;
let _stylesheetPromise = null;

function ensureRuleBuilderStylesheet() {
  if (_stylesheetLoaded) return Promise.resolve();
  if (_stylesheetPromise) return _stylesheetPromise;

  const href = `modules/${MODULE_ID}/styles/rule-builder.css`;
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
/* PF2e Rule Element & Item Catalogs                                         */
/* ------------------------------------------------------------------------- */

const ITEM_TYPES = [
  { id: "equipment",  label: "Worn / Held Item", icon: "fa-solid fa-ring" },
  { id: "weapon",     label: "Weapon",           icon: "fa-solid fa-sword", fallbackIcon: "fa-solid fa-gavel" },
  { id: "armor",      label: "Armor",            icon: "fa-solid fa-shield-halved" },
  { id: "consumable", label: "Consumable",       icon: "fa-solid fa-flask" },
  { id: "effect",     label: "Effect / Buff",    icon: "fa-solid fa-sparkles", fallbackIcon: "fa-solid fa-wand-magic-sparkles" },
  { id: "feat",       label: "Feat / Boon",      icon: "fa-solid fa-award" }
];

const RARITIES = [
  { id: "common",   label: "Common" },
  { id: "uncommon", label: "Uncommon" },
  { id: "rare",     label: "Rare" },
  { id: "unique",   label: "Unique" }
];

const QUICK_TRAITS = [
  { id: "magical",     label: "Magical" },
  { id: "invested",    label: "Invested" },
  { id: "relic",       label: "Relic" },
  { id: "cursed",      label: "Cursed" },
  { id: "intelligent", label: "Intelligent" },
  { id: "arcane",      label: "Arcane" },
  { id: "divine",      label: "Divine" },
  { id: "occult",      label: "Occult" },
  { id: "primal",      label: "Primal" }
];

const RELIC_ASPECTS = [
  { id: "", label: "None / General" },
  { id: "air", label: "Air" },
  { id: "beast", label: "Beast" },
  { id: "celestial", label: "Celestial" },
  { id: "death", label: "Death" },
  { id: "dragon", label: "Dragon" },
  { id: "earth", label: "Earth" },
  { id: "fiend", label: "Fiend" },
  { id: "fire", label: "Fire" },
  { id: "life", label: "Life" },
  { id: "mind", label: "Mind" },
  { id: "plant", label: "Plant" },
  { id: "shadow", label: "Shadow" },
  { id: "soul", label: "Soul" },
  { id: "time", label: "Time" },
  { id: "water", label: "Water" }
];

const RULE_KIND_DEFS = [
  { id: "FlatModifier", label: "Stat Bonus",    icon: "fa-solid fa-plus-minus",     desc: "Add an item, status, circumstance, or untyped bonus/penalty to skills, AC, saves, speed, HP, or attacks." },
  { id: "DamageDice",   label: "Extra Dice",    icon: "fa-solid fa-dice-d6",        desc: "Add extra elemental, persistent, precision, or crit-only damage dice to strikes." },
  { id: "Resistance",   label: "Resistance",    icon: "fa-solid fa-shield",         desc: "Grant flat or level-scaling damage resistance (with optional material/trait bypasses)." },
  { id: "Weakness",     label: "Weakness",      icon: "fa-solid fa-heart-crack",    desc: "Add a weakness to a specific damage type (handy for cursed items or tradeoffs)." },
  { id: "Immunity",     label: "Immunity",      icon: "fa-solid fa-ban",            desc: "Grant immunity to a damage type, trait, or condition." },
  { id: "Sense",        label: "Sense",         icon: "fa-solid fa-eye",            desc: "Grant Darkvision, Low-Light Vision, Tremorsense, Scent, Lifesense, or other senses." },
  { id: "BaseSpeed",    label: "Speed Type",    icon: "fa-solid fa-feather",        desc: "Grant a Fly, Swim, Climb, or Burrow speed (fixed or matching Land Speed)." },
  { id: "RollOption",   label: "Toggle Switch", icon: "fa-solid fa-toggle-on",      desc: "Add a clickable toggle on the character sheet that activates other rules on this item." },
  { id: "Note",         label: "Roll Note",     icon: "fa-solid fa-comment-dots",   desc: "Show a chat reminder or critical-hit effect note (supports @Check, @Damage, @Condition)." },
  { id: "TokenLight",   label: "Token Light",   icon: "fa-solid fa-sun",            desc: "Emit light from the wielder's token (can be linked to a Toggle Switch)." },
  { id: "GrantItem",    label: "Grant Item",    icon: "fa-solid fa-gift",           desc: "Automatically grant another PF2e feat, action, condition, or effect by drag-and-drop." },
  { id: "Language",     label: "Language",      icon: "fa-solid fa-language",       desc: "Teach or grant an additional PF2e language while equipped/active." }
];

const MODIFIER_SELECTORS = [
  { group: "Combat & Defense", items: [
    { id: "ac",                  label: "Armor Class (AC)" },
    { id: "saving-throw",        label: "All Saving Throws" },
    { id: "fortitude",           label: "Fortitude Save" },
    { id: "reflex",              label: "Reflex Save" },
    { id: "will",                label: "Will Save" },
    { id: "perception",          label: "Perception" },
    { id: "initiative",          label: "Initiative" },
    { id: "land-speed",          label: "Land Speed (ft)" },
    { id: "hp",                  label: "Max Hit Points (HP)" }
  ]},
  { group: "Attacks & Damage", items: [
    { id: "strike-attack-roll",  label: "All Strike Attack Rolls" },
    { id: "strike-damage",       label: "All Strike Damage" },
    { id: "{item|_id}-attack",   label: "This Weapon's Attack Roll" },
    { id: "{item|_id}-damage",   label: "This Weapon's Damage" },
    { id: "spell-attack",        label: "Spell Attack Rolls" },
    { id: "spell-dc",            label: "Spell DC" },
    { id: "attack-roll",         label: "All Attack Rolls (Strikes + Spells)" }
  ]},
  { group: "PF2e Skills", items: [
    { id: "acrobatics",   label: "Acrobatics" },
    { id: "arcana",       label: "Arcana" },
    { id: "athletics",    label: "Athletics" },
    { id: "crafting",     label: "Crafting" },
    { id: "deception",    label: "Deception" },
    { id: "diplomacy",    label: "Diplomacy" },
    { id: "intimidation", label: "Intimidation" },
    { id: "medicine",     label: "Medicine" },
    { id: "nature",       label: "Nature" },
    { id: "occultism",    label: "Occultism" },
    { id: "performance",  label: "Performance" },
    { id: "religion",     label: "Religion" },
    { id: "society",      label: "Society" },
    { id: "stealth",      label: "Stealth" },
    { id: "survival",     label: "Survival" },
    { id: "thievery",     label: "Thievery" },
    { id: "skill-check",  label: "All Skill Checks" }
  ]}
];

const DAMAGE_TYPES = [
  { id: "",            label: "(Match Weapon Type)" },
  { id: "fire",        label: "Fire" },
  { id: "cold",        label: "Cold" },
  { id: "electricity", label: "Electricity" },
  { id: "acid",        label: "Acid" },
  { id: "poison",      label: "Poison" },
  { id: "sonic",       label: "Sonic" },
  { id: "force",       label: "Force" },
  { id: "spirit",      label: "Spirit" },
  { id: "vitality",    label: "Vitality" },
  { id: "void",        label: "Void" },
  { id: "mental",      label: "Mental" },
  { id: "bleed",       label: "Bleed" },
  { id: "bludgeoning", label: "Bludgeoning" },
  { id: "piercing",    label: "Piercing" },
  { id: "slashing",    label: "Slashing" }
];

const IWR_TYPES = [
  { id: "fire",        label: "Fire" },
  { id: "cold",        label: "Cold" },
  { id: "electricity", label: "Electricity" },
  { id: "acid",        label: "Acid" },
  { id: "poison",      label: "Poison" },
  { id: "sonic",       label: "Sonic" },
  { id: "force",       label: "Force" },
  { id: "spirit",      label: "Spirit" },
  { id: "vitality",    label: "Vitality" },
  { id: "void",        label: "Void" },
  { id: "mental",      label: "Mental" },
  { id: "bleed",       label: "Bleed" },
  { id: "physical",    label: "Physical (All)" },
  { id: "bludgeoning", label: "Bludgeoning" },
  { id: "piercing",    label: "Piercing" },
  { id: "slashing",    label: "Slashing" },
  { id: "all-damage",  label: "All Damage" },
  { id: "precision",   label: "Precision" },
  { id: "cold-iron",   label: "Cold Iron" },
  { id: "silver",      label: "Silver" }
];

const IMMUNITY_TYPES = [
  { id: "poison",        label: "Poison" },
  { id: "disease",       label: "Disease" },
  { id: "bleed",         label: "Bleed" },
  { id: "fear-effects",  label: "Fear Effects" },
  { id: "mental",        label: "Mental" },
  { id: "fire",          label: "Fire" },
  { id: "cold",          label: "Cold" },
  { id: "electricity",   label: "Electricity" },
  { id: "acid",          label: "Acid" },
  { id: "void",          label: "Void" },
  { id: "paralyzed",     label: "Paralyzed" },
  { id: "sleep",         label: "Sleep" },
  { id: "dazzled",       label: "Dazzled" },
  { id: "blinded",       label: "Blinded" },
  { id: "deafened",      label: "Deafened" },
  { id: "sickened",      label: "Sickened" },
  { id: "drained",       label: "Drained" },
  { id: "death-effects", label: "Death Effects" }
];

const SENSE_TYPES = [
  { id: "darkvision",         label: "Darkvision",         unlimited: true },
  { id: "greater-darkvision", label: "Greater Darkvision", unlimited: true },
  { id: "low-light-vision",   label: "Low-Light Vision",   unlimited: true },
  { id: "scent",              label: "Scent",              unlimited: false, defaultAcuity: "imprecise", defaultRange: 30 },
  { id: "tremorsense",        label: "Tremorsense",        unlimited: false, defaultAcuity: "imprecise", defaultRange: 30 },
  { id: "lifesense",          label: "Lifesense",          unlimited: false, defaultAcuity: "imprecise", defaultRange: 30 },
  { id: "thoughtsense",       label: "Thoughtsense",       unlimited: false, defaultAcuity: "imprecise", defaultRange: 30 },
  { id: "echolocation",       label: "Echolocation",       unlimited: false, defaultAcuity: "precise",   defaultRange: 40 },
  { id: "see-invisibility",   label: "See the Unseen",     unlimited: true }
];

const COMMON_PREDICATES = [
  { id: "",                         label: "Always Active" },
  { id: "target:trait:undead",      label: "Target is Undead" },
  { id: "target:trait:fiend",       label: "Target is a Fiend" },
  { id: "target:trait:dragon",      label: "Target is a Dragon" },
  { id: "target:trait:fey",         label: "Target is Fey" },
  { id: "target:trait:aberration",  label: "Target is an Aberration" },
  { id: "target:trait:construct",   label: "Target is a Construct" },
  { id: "target:condition:off-guard", label: "Target is Off-Guard" },
  { id: "item:melee",               label: "Melee Attacks Only" },
  { id: "item:ranged",              label: "Ranged Attacks Only" },
  { id: "item:trait:magic",         label: "Magical Effects Only" },
  { id: "action:demoralize",        label: "When Demoralizing" },
  { id: "action:tumble-through",    label: "When Tumbling Through" },
  { id: "action:treat-wounds",      label: "When Treating Wounds" }
];

const LIGHT_COLORS = [
  { id: "#ffe2a8", label: "Warm Torchlight" },
  { id: "#a8d4ff", label: "Cool Arcane Blue" },
  { id: "#d8b4ff", label: "Mystic Violet" },
  { id: "#ff9b5e", label: "Ember Flame" },
  { id: "#ffffff", label: "Pure Daylight" }
];

const QUICK_RECIPES = [
  { id: "skill-bonus",     label: "+1 Skill Bonus",     icon: "fa-solid fa-arrow-up" },
  { id: "speed-bonus",     label: "+5 ft Speed",        icon: "fa-solid fa-person-running" },
  { id: "flaming-dice",    label: "+1d6 Fire Damage",   icon: "fa-solid fa-fire" },
  { id: "scale-resist",    label: "Scaling Resistance", icon: "fa-solid fa-shield" },
  { id: "darkvision",      label: "Darkvision",         icon: "fa-solid fa-eye" },
  { id: "fly-speed",       label: "Fly Speed",          icon: "fa-solid fa-feather" },
  { id: "crit-note",       label: "Crit Effect Note",   icon: "fa-solid fa-burst" },
  { id: "glow-toggle",     label: "Toggleable Glow",    icon: "fa-solid fa-sun" },
  { id: "relic-starter",   label: "Relic Gift Starter", icon: "fa-solid fa-gem" }
];

/* ------------------------------------------------------------------------- */
/* Helpers: Slugify, Value Coercion, Rule Summarization, PF2e Languages      */
/* ------------------------------------------------------------------------- */

function slugify(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "custom-toggle";
}

function parseRuleValue(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return 0;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s; // PF2e formula string like "max(1, floor(@actor.level / 2))"
}

function titleCase(str) {
  return String(str || "").replace(/[-_]+/g, " ").replace(/\b\w/g, c => c.toUpperCase()).trim();
}

function getPf2eLanguages() {
  const cfg = CONFIG?.PF2E?.languages || {};
  const entries = Object.entries(cfg).map(([id, val]) => ({
    id,
    label: game.i18n?.has?.(val) ? game.i18n.localize(val) : titleCase(id)
  }));
  if (entries.length > 0) {
    return entries.sort((a, b) => a.label.localeCompare(b.label));
  }
  return ["aklo", "draconic", "dwarven", "elven", "fey", "goblin", "jotun", "necril", "orcish", "sakvroth", "sylvan"]
    .map(id => ({ id, label: titleCase(id) }));
}

function getSelectorLabel(sel) {
  for (const grp of MODIFIER_SELECTORS) {
    const found = grp.items.find(i => i.id === sel);
    if (found) return found.label;
  }
  if (sel === "{item|_id}-damage") return "This Weapon's Damage";
  if (sel === "melee-strike-damage") return "Melee Strike Damage";
  if (sel === "ranged-strike-damage") return "Ranged Strike Damage";
  return titleCase(sel);
}

/**
 * Produces a concise plain-English summary for any PF2e Rule Element JSON object.
 */
function summarizeRule(rule) {
  if (!rule || typeof rule !== "object") return { badge: "Rule", text: "Invalid rule", meta: "" };
  const predText = Array.isArray(rule.predicate) && rule.predicate.length
    ? `when ${rule.predicate.join(" & ")}`
    : "";

  switch (rule.key) {
    case "FlatModifier": {
      const val = typeof rule.value === "number" ? (rule.value >= 0 ? `+${rule.value}` : `${rule.value}`) : rule.value;
      const typeStr = rule.type && rule.type !== "untyped" ? `${rule.type} ` : "";
      return {
        badge: "FlatModifier",
        text: `${val} ${typeStr}bonus to ${getSelectorLabel(rule.selector)}`,
        meta: predText
      };
    }
    case "DamageDice": {
      const dice = `${rule.diceNumber || 1}${rule.dieSize || "d6"}`;
      const cat = rule.category ? `${rule.category} ` : "";
      const dtype = rule.damageType || "weapon";
      const crit = rule.critical ? " (Crit only)" : "";
      return {
        badge: "DamageDice",
        text: `+${dice} ${cat}${dtype} damage on ${getSelectorLabel(rule.selector)}${crit}`,
        meta: predText
      };
    }
    case "Resistance": {
      const ex = Array.isArray(rule.exceptions) && rule.exceptions.length ? ` (except ${rule.exceptions.join(", ")})` : "";
      return {
        badge: "Resistance",
        text: `Resistance ${rule.value} to ${titleCase(rule.type)}${ex}`,
        meta: predText
      };
    }
    case "Weakness":
      return { badge: "Weakness", text: `Weakness ${rule.value} to ${titleCase(rule.type)}`, meta: predText };
    case "Immunity":
      return { badge: "Immunity", text: `Immunity to ${titleCase(Array.isArray(rule.type) ? rule.type.join(", ") : rule.type)}`, meta: predText };
    case "Sense": {
      const extra = rule.range ? ` (${rule.acuity || "imprecise"} ${rule.range} ft)` : "";
      return { badge: "Sense", text: `Grants ${titleCase(rule.selector)}${extra}`, meta: predText };
    }
    case "BaseSpeed":
      return { badge: "BaseSpeed", text: `Grants ${titleCase(rule.selector)} Speed: ${rule.value === "@actor.system.attributes.speed.total" ? "Match Land Speed" : `${rule.value} ft`}`, meta: predText };
    case "RollOption":
      return { badge: "Toggle", text: `Sheet Toggle: "${rule.label || titleCase(rule.option)}"`, meta: `option: ${rule.option}` };
    case "Note": {
      const out = Array.isArray(rule.outcome) && rule.outcome.length ? ` (${rule.outcome.join("/")})` : "";
      return { badge: "Note", text: `Roll Note on ${getSelectorLabel(rule.selector)}${out}: "${rule.title || (rule.text || "").slice(0, 42)}"`, meta: predText };
    }
    case "TokenLight":
      return { badge: "TokenLight", text: `Emits ${rule.value?.bright || 0} ft bright / ${rule.value?.dim || 0} ft dim light`, meta: predText };
    case "GrantItem":
      return { badge: "GrantItem", text: `Grants item (${rule._displayLabel || rule.uuid || "UUID"})`, meta: predText };
    case "ActiveEffectLike":
      if (rule.path === "system.details.languages.value") {
        return { badge: "Language", text: `Grants language: ${titleCase(rule.value)}`, meta: predText };
      }
      return { badge: "ActiveEffectLike", text: `${rule.mode || "override"} ${rule.path} = ${rule.value}`, meta: predText };
    default:
      return { badge: rule.key || "Custom", text: JSON.stringify(rule).slice(0, 80), meta: predText };
  }
}

/**
 * Strips internal UI helper keys (like `_displayLabel`) before writing `system.rules` to PF2e.
 */
function cleanRulesForExport(rules) {
  return (rules || []).map((r) => {
    const copy = foundry.utils.deepClone(r);
    delete copy._displayLabel;
    return copy;
  });
}

function defaultEditorForKind(kind, itemType) {
  const defaultDmgSel = itemType === "weapon" ? "{item|_id}-damage" : "strike-damage";
  return {
    kind,
    predicatePreset: "",
    predicateCustom: "",
    // FlatModifier
    modSelector: "athletics",
    modType: "item",
    modValue: "1",
    modLabel: "",
    // DamageDice
    dmgSelector: defaultDmgSel,
    dmgDiceNumber: 1,
    dmgDieSize: "d6",
    dmgType: "fire",
    dmgCategory: "",
    dmgCritical: false,
    dmgLabel: "",
    // Resistance / Weakness / Immunity
    iwrType: "fire",
    iwrValue: "5",
    iwrExceptions: "",
    immType: "poison",
    // Sense
    senseSelector: "darkvision",
    senseAcuity: "imprecise",
    senseRange: 30,
    // BaseSpeed
    speedSelector: "fly",
    speedValue: "30",
    // RollOption
    optLabel: "Activate Power",
    optSlug: "activate-power",
    optDefault: false,
    // Note
    noteSelector: "strike-attack-roll",
    noteOutcome: "criticalSuccess",
    noteTitle: "Critical Effect",
    noteText: "Target must attempt a @Check[fortitude|dc:20] save or become @Condition[dazzled] for 1 round.",
    // TokenLight
    lightBright: 20,
    lightDim: 40,
    lightColor: "#ffe2a8",
    lightAnim: "torch",
    // GrantItem
    grantUuid: "",
    grantLabel: "",
    // Language
    langSlug: "draconic"
  };
}

/* ------------------------------------------------------------------------- */
/* RuleBuilderApp (ApplicationV2 — Strictly GM-Only, Zero Background Hooks)  */
/* ------------------------------------------------------------------------- */

export class RuleBuilderApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "pf2e-rule-builder",
    tag: "section",
    classes: ["pf2e-gm-utility", "pf2e-rb-window"],
    window: {
      title: "PF2E_AWESOME_GM.RuleBuilder.Title",
      icon: "fa-solid fa-hammer",
      resizable: true
    },
    position: {
      width: 780,
      height: 670
    },
    actions: {
      clearTargetItem: RuleBuilderApp._onClearTargetItem,
      selectItemType: RuleBuilderApp._onSelectItemType,
      toggleTrait: RuleBuilderApp._onToggleTrait,
      applyRecipe: RuleBuilderApp._onApplyRecipe,
      selectRuleKind: RuleBuilderApp._onSelectRuleKind,
      applyValuePreset: RuleBuilderApp._onApplyValuePreset,
      commitRule: RuleBuilderApp._onCommitRule,
      cancelEditRule: RuleBuilderApp._onCancelEditRule,
      editRule: RuleBuilderApp._onEditRule,
      duplicateRule: RuleBuilderApp._onDuplicateRule,
      deleteRule: RuleBuilderApp._onDeleteRule,
      clearAllRules: RuleBuilderApp._onClearAllRules,
      copyJson: RuleBuilderApp._onCopyJson,
      saveToExisting: RuleBuilderApp._onSaveToExisting,
      createWorldItem: RuleBuilderApp._onCreateWorldItem,
      giveToSelectedToken: RuleBuilderApp._onGiveToSelectedToken
    }
  };

  static PARTS = {
    main: {
      template: `modules/${MODULE_ID}/templates/rule-builder.hbs`
    }
  };

  constructor(options = {}) {
    super(options);
    this._savedScrollTop = 0;
    this._editingItemUuid = null;
    this._editingItemMeta = null; // { name, type, ownerName, img }
    this._editingRuleIndex = null;
    this._jsonOpen = false;

    this._item = {
      name: "Custom Magic Item",
      type: "equipment",
      level: 5,
      priceGp: 150,
      rarity: "uncommon",
      traits: ["magical", "invested"],
      extraTraits: "",
      relicAspect: "",
      relicTier: "minor",
      description: ""
    };

    this._rules = [];
    this._editor = defaultEditorForKind("FlatModifier", this._item.type);
  }

  render(options = {}, _legacyOptions = {}) {
    if (typeof options === "boolean") options = { force: options };
    ensureRuleBuilderStylesheet();
    return super.render(options, _legacyOptions);
  }

  async toggle() {
    if (!game.user?.isGM) {
      ui.notifications?.warn("Only the GM can use the Custom Item & Rule Element Builder.");
      return;
    }
    if (!isRuleBuilderEnabled()) {
      ui.notifications?.warn("Enable 'Custom Item & Rule Element Builder' in Module Settings first.");
      return;
    }
    await ensureRuleBuilderStylesheet();
    if (this.rendered) await this.close();
    else this.render({ force: true });
  }

  async openForItem(itemDoc) {
    if (!game.user?.isGM || !itemDoc || !isRuleBuilderEnabled()) return;
    await ensureRuleBuilderStylesheet();
    this._loadExistingItem(itemDoc);
    this.render({ force: true });
  }

  _preRender(context, options) {
    const scrollEl = this.element?.querySelector?.(".rb-scroll-body");
    if (scrollEl) this._savedScrollTop = scrollEl.scrollTop;
    return super._preRender?.(context, options);
  }

  _loadExistingItem(itemDoc) {
    this._editingItemUuid = itemDoc.uuid;
    this._editingItemMeta = {
      name: itemDoc.name,
      type: itemDoc.type,
      ownerName: itemDoc.parent?.name || "",
      img: itemDoc.img || "icons/svg/item-bag.svg"
    };
    this._item.type = itemDoc.type || "equipment";
    this._item.name = itemDoc.name || "Custom Item";
    const existingRules = Array.isArray(itemDoc.system?.rules) ? itemDoc.system.rules : [];
    this._rules = existingRules.map(r => foundry.utils.deepClone(r));
    this._editingRuleIndex = null;
    this._editor = defaultEditorForKind("FlatModifier", this._item.type);
  }

  /* ----------------------------------------------------------------------- */
  /* Template Context                                                        */
  /* ----------------------------------------------------------------------- */

  async _prepareContext(_options) {
    const ed = this._editor;
    const isEditingExisting = Boolean(this._editingItemUuid);
    const selectedToken = canvas?.tokens?.controlled?.[0] || null;
    const isRelic = this._item.traits.includes("relic");

    const itemTypes = ITEM_TYPES.map(t => ({
      ...t,
      iconClass: t.fallbackIcon || t.icon,
      active: t.id === this._item.type
    }));

    const rarities = RARITIES.map(r => ({ ...r, selected: r.id === this._item.rarity }));
    const quickTraits = QUICK_TRAITS.map(tr => ({ ...tr, active: this._item.traits.includes(tr.id) }));
    const relicAspects = RELIC_ASPECTS.map(a => ({ ...a, selected: a.id === this._item.relicAspect }));

    const ruleKinds = RULE_KIND_DEFS.map(k => ({ ...k, active: k.id === ed.kind }));
    const activeKindDef = RULE_KIND_DEFS.find(k => k.id === ed.kind) || RULE_KIND_DEFS[0];

    // Combine item's own RollOption toggles + standard PF2e predicates for 1-click wiring
    const itemTogglePredicates = this._rules
      .filter(r => r?.key === "RollOption" && r.option)
      .map(r => ({
        id: r.option,
        label: `Toggle ON: ${r.label || titleCase(r.option)}`
      }));

    const predicateOptions = [
      ...COMMON_PREDICATES.slice(0, 1),
      ...itemTogglePredicates,
      ...COMMON_PREDICATES.slice(1)
    ].map(p => ({ ...p, selected: p.id === ed.predicatePreset }));

    const modSelectorGroups = MODIFIER_SELECTORS.map(g => ({
      group: g.group,
      items: g.items.map(it => ({ ...it, selected: it.id === ed.modSelector }))
    }));

    const damageTypes = DAMAGE_TYPES.map(d => ({ ...d, selected: d.id === ed.dmgType }));
    const iwrTypes = IWR_TYPES.map(d => ({ ...d, selected: d.id === ed.iwrType }));
    const immTypes = IMMUNITY_TYPES.map(d => ({ ...d, selected: d.id === ed.immType }));
    const senseTypes = SENSE_TYPES.map(s => ({ ...s, selected: s.id === ed.senseSelector }));
    const activeSenseDef = SENSE_TYPES.find(s => s.id === ed.senseSelector) || SENSE_TYPES[0];
    const lightColors = LIGHT_COLORS.map(c => ({ ...c, selected: c.id === ed.lightColor }));
    const languages = getPf2eLanguages().map(l => ({ ...l, selected: l.id === ed.langSlug }));

    const rulesDisplay = this._rules.map((rule, index) => ({
      index,
      ...summarizeRule(rule),
      isEditing: this._editingRuleIndex === index
    }));

    const cleanJson = JSON.stringify(cleanRulesForExport(this._rules), null, 2);

    return {
      isEditingExisting,
      editingItemMeta: this._editingItemMeta,
      item: this._item,
      isRelic,
      isRelicMinor: this._item.relicTier === "minor",
      isRelicMajor: this._item.relicTier === "major",
      isRelicGrand: this._item.relicTier === "grand",
      itemTypes,
      rarities,
      quickTraits,
      relicAspects,
      recipes: QUICK_RECIPES,
      ruleKinds,
      activeKindDef,
      ed,
      isEditingRule: this._editingRuleIndex !== null,
      predicateOptions,
      modSelectorGroups,
      damageTypes,
      iwrTypes,
      immTypes,
      senseTypes,
      senseNeedsRange: !activeSenseDef.unlimited,
      lightColors,
      languages,
      rulesDisplay,
      rulesCount: rulesDisplay.length,
      hasRules: rulesDisplay.length > 0,
      jsonOpen: this._jsonOpen,
      cleanJson,
      hasSelectedToken: Boolean(selectedToken?.actor),
      selectedTokenName: selectedToken?.name || "",
      // Editor kind flags
      isFlatMod: ed.kind === "FlatModifier",
      isDamageDice: ed.kind === "DamageDice",
      isResistance: ed.kind === "Resistance",
      isWeakness: ed.kind === "Weakness",
      isImmunity: ed.kind === "Immunity",
      isSense: ed.kind === "Sense",
      isBaseSpeed: ed.kind === "BaseSpeed",
      isRollOption: ed.kind === "RollOption",
      isNote: ed.kind === "Note",
      isTokenLight: ed.kind === "TokenLight",
      isGrantItem: ed.kind === "GrantItem",
      isLanguage: ed.kind === "Language",
      showPredicate: ed.kind !== "RollOption",
      // Select helper flags
      isModItem: ed.modType === "item",
      isModStatus: ed.modType === "status",
      isModCirc: ed.modType === "circumstance",
      isModUntyped: ed.modType === "untyped",
      isDmgThisWeapon: ed.dmgSelector === "{item|_id}-damage",
      isDmgStrike: ed.dmgSelector === "strike-damage",
      isDmgMelee: ed.dmgSelector === "melee-strike-damage",
      isDmgRanged: ed.dmgSelector === "ranged-strike-damage",
      isCatNormal: ed.dmgCategory === "",
      isCatPersistent: ed.dmgCategory === "persistent",
      isCatPrecision: ed.dmgCategory === "precision",
      isCatSplash: ed.dmgCategory === "splash",
      isDie4: ed.dmgDieSize === "d4",
      isDie6: ed.dmgDieSize === "d6",
      isDie8: ed.dmgDieSize === "d8",
      isDie10: ed.dmgDieSize === "d10",
      isDie12: ed.dmgDieSize === "d12",
      isAcuityImprecise: ed.senseAcuity === "imprecise",
      isAcuityPrecise: ed.senseAcuity === "precise",
      isAcuityVague: ed.senseAcuity === "vague",
      isSpeedFly: ed.speedSelector === "fly",
      isSpeedSwim: ed.speedSelector === "swim",
      isSpeedClimb: ed.speedSelector === "climb",
      isSpeedBurrow: ed.speedSelector === "burrow",
      isNoteStrike: ed.noteSelector === "strike-attack-roll",
      isNoteSave: ed.noteSelector === "saving-throw",
      isNotePerception: ed.noteSelector === "perception",
      isNoteSkill: ed.noteSelector === "skill-check",
      isNoteAll: ed.noteSelector === "all",
      isOutCrit: ed.noteOutcome === "criticalSuccess",
      isOutSuccess: ed.noteOutcome === "success",
      isOutFail: ed.noteOutcome === "failure",
      isOutAlways: ed.noteOutcome === "",
      isAnimTorch: ed.lightAnim === "torch",
      isAnimPulse: ed.lightAnim === "pulse",
      isAnimDome: ed.lightAnim === "lightdome",
      isAnimNone: ed.lightAnim === ""
    };
  }

  /* ----------------------------------------------------------------------- */
  /* DOM Input & Drag-and-Drop Listeners                                     */
  /* ----------------------------------------------------------------------- */

  _onRender(context, options) {
    super._onRender?.(context, options);
    const root = this.element;
    if (!root) return;

    const scrollEl = root.querySelector(".rb-scroll-body");
    if (scrollEl && this._savedScrollTop > 0) scrollEl.scrollTop = this._savedScrollTop;

    const jsonDetails = root.querySelector(".rb-json-details");
    if (jsonDetails) {
      jsonDetails.addEventListener("toggle", () => {
        this._jsonOpen = jsonDetails.open;
      });
    }

    // Bind Item fields
    for (const el of root.querySelectorAll("[data-rb-item]")) {
      const field = el.dataset.rbItem;
      const ev = (el.tagName === "SELECT" || el.type === "checkbox") ? "change" : "input";
      el.addEventListener(ev, () => {
        if (el.type === "number") {
          const n = Number(el.value);
          if (Number.isFinite(n)) this._item[field] = n;
        } else {
          this._item[field] = el.value;
        }
      });
    }

    // Bind Rule Editor fields
    for (const el of root.querySelectorAll("[data-rb-ed]")) {
      const field = el.dataset.rbEd;
      const ev = (el.tagName === "SELECT" || el.type === "checkbox") ? "change" : "input";
      el.addEventListener(ev, () => {
        if (el.type === "checkbox") {
          this._editor[field] = Boolean(el.checked);
        } else if (el.type === "number") {
          const n = Number(el.value);
          if (Number.isFinite(n)) this._editor[field] = n;
        } else {
          this._editor[field] = el.value;
        }

        // Auto-slugify RollOption slug when typing its label
        if (field === "optLabel") {
          this._editor.optSlug = slugify(el.value);
          const slugInput = root.querySelector("[data-rb-ed='optSlug']");
          if (slugInput) slugInput.value = this._editor.optSlug;
        }

        // Update sense default range/acuity when switching sense type
        if (field === "senseSelector") {
          const def = SENSE_TYPES.find(s => s.id === el.value);
          if (def && !def.unlimited) {
            this._editor.senseAcuity = def.defaultAcuity || "imprecise";
            this._editor.senseRange = def.defaultRange || 30;
          }
          this.render({ force: false });
        }
      });
    }

    // Drag & Drop: Drop any Item on the GrantItem box -> populate UUID; drop anywhere else -> load item for editing
    const bindDrop = (targetEl, onDropItem) => {
      if (!targetEl) return;
      targetEl.addEventListener("dragover", (e) => {
        e.preventDefault();
        targetEl.classList.add("is-dragover");
      });
      targetEl.addEventListener("dragleave", () => targetEl.classList.remove("is-dragover"));
      targetEl.addEventListener("drop", async (e) => {
        e.preventDefault();
        e.stopPropagation();
        targetEl.classList.remove("is-dragover");
        let data = null;
        try {
          const raw = e.dataTransfer?.getData("text/plain");
          if (raw) data = JSON.parse(raw);
        } catch {
          return;
        }
        if (!data || data.type !== "Item" || !data.uuid) return;
        const doc = await fromUuid(data.uuid).catch(() => null);
        if (doc?.documentName === "Item") {
          onDropItem(doc);
        }
      });
    };

    const grantDropEl = root.querySelector(".rb-grant-drop");
    if (grantDropEl) {
      bindDrop(grantDropEl, (doc) => {
        this._editor.grantUuid = doc.uuid;
        this._editor.grantLabel = doc.name;
        this.render({ force: false });
      });
    }

    const headerDropEl = root.querySelector(".rb-target-drop");
    if (headerDropEl) {
      bindDrop(headerDropEl, (doc) => {
        this._loadExistingItem(doc);
        ui.notifications?.info(`Loaded "${doc.name}" (${this._rules.length} existing rule${this._rules.length === 1 ? "" : "s"}).`);
        this.render({ force: false });
      });
    }
  }

  /* ----------------------------------------------------------------------- */
  /* Build Verified PF2e Rule JSON From Visual Editor                        */
  /* ----------------------------------------------------------------------- */

  _buildRuleFromEditor() {
    const ed = this._editor;
    const predicates = [];
    if (ed.predicatePreset) predicates.push(ed.predicatePreset);
    if ((ed.predicateCustom || "").trim()) {
      for (const p of ed.predicateCustom.split(",").map(s => s.trim()).filter(Boolean)) {
        if (!predicates.includes(p)) predicates.push(p);
      }
    }
    const predPatch = predicates.length > 0 ? { predicate: predicates } : {};

    switch (ed.kind) {
      case "FlatModifier": {
        const rule = {
          key: "FlatModifier",
          selector: ed.modSelector || "athletics",
          type: ed.modType || "item",
          value: parseRuleValue(ed.modValue),
          ...predPatch
        };
        if ((ed.modLabel || "").trim()) rule.label = ed.modLabel.trim();
        return rule;
      }

      case "DamageDice": {
        const rule = {
          key: "DamageDice",
          selector: ed.dmgSelector || "strike-damage",
          diceNumber: Math.max(1, Number(ed.dmgDiceNumber) || 1),
          dieSize: ed.dmgDieSize || "d6",
          ...predPatch
        };
        if (ed.dmgType) rule.damageType = ed.dmgType;
        if (ed.dmgCategory) rule.category = ed.dmgCategory;
        if (ed.dmgCritical) rule.critical = true;
        if ((ed.dmgLabel || "").trim()) rule.label = ed.dmgLabel.trim();
        return rule;
      }

      case "Resistance": {
        const rule = {
          key: "Resistance",
          type: ed.iwrType || "fire",
          value: parseRuleValue(ed.iwrValue),
          ...predPatch
        };
        const ex = (ed.iwrExceptions || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
        if (ex.length > 0) rule.exceptions = ex;
        return rule;
      }

      case "Weakness":
        return {
          key: "Weakness",
          type: ed.iwrType || "cold-iron",
          value: parseRuleValue(ed.iwrValue),
          ...predPatch
        };

      case "Immunity":
        return {
          key: "Immunity",
          type: ed.immType || "poison",
          ...predPatch
        };

      case "Sense": {
        const def = SENSE_TYPES.find(s => s.id === ed.senseSelector) || SENSE_TYPES[0];
        const rule = {
          key: "Sense",
          selector: def.id,
          ...predPatch
        };
        if (!def.unlimited) {
          rule.acuity = ed.senseAcuity || "imprecise";
          rule.range = Math.max(5, Number(ed.senseRange) || 30);
        }
        return rule;
      }

      case "BaseSpeed":
        return {
          key: "BaseSpeed",
          selector: ed.speedSelector || "fly",
          value: parseRuleValue(ed.speedValue),
          ...predPatch
        };

      case "RollOption": {
        const label = (ed.optLabel || "").trim() || "Activate Power";
        const option = slugify(ed.optSlug || label);
        return {
          key: "RollOption",
          domain: "all",
          option,
          label,
          toggleable: true,
          value: Boolean(ed.optDefault)
        };
      }

      case "Note": {
        const rule = {
          key: "Note",
          selector: ed.noteSelector || "strike-attack-roll",
          text: (ed.noteText || "").trim() || "Custom item effect triggers.",
          ...predPatch
        };
        if ((ed.noteTitle || "").trim()) rule.title = ed.noteTitle.trim();
        if (ed.noteOutcome === "criticalSuccess") rule.outcome = ["criticalSuccess"];
        else if (ed.noteOutcome === "success") rule.outcome = ["success", "criticalSuccess"];
        else if (ed.noteOutcome === "failure") rule.outcome = ["failure", "criticalFailure"];
        return rule;
      }

      case "TokenLight": {
        const value = {
          bright: Math.max(0, Number(ed.lightBright) || 0),
          dim: Math.max(0, Number(ed.lightDim) || 0),
          color: ed.lightColor || "#ffe2a8",
          shadows: 0.2
        };
        if (ed.lightAnim) {
          value.animation = { type: ed.lightAnim, speed: 2, intensity: 2 };
        }
        return {
          key: "TokenLight",
          value,
          ...predPatch
        };
      }

      case "GrantItem": {
        const uuid = (ed.grantUuid || "").trim();
        if (!uuid) {
          ui.notifications?.warn("Drag a PF2e feat, condition, or item onto the Grant Item box (or paste a UUID) first.");
          return null;
        }
        const rule = {
          key: "GrantItem",
          uuid,
          ...predPatch
        };
        if ((ed.grantLabel || "").trim()) rule._displayLabel = ed.grantLabel.trim();
        return rule;
      }

      case "Language":
        return {
          key: "ActiveEffectLike",
          mode: "add",
          path: "system.details.languages.value",
          value: ed.langSlug || "draconic",
          ...predPatch
        };

      default:
        return null;
    }
  }

  _populateEditorFromRule(rule) {
    const kind = (rule.key === "ActiveEffectLike" && rule.path === "system.details.languages.value")
      ? "Language"
      : (RULE_KIND_DEFS.some(k => k.id === rule.key) ? rule.key : "FlatModifier");
    const ed = defaultEditorForKind(kind, this._item.type);

    const preds = Array.isArray(rule.predicate) ? rule.predicate.map(String) : [];
    const knownPreds = new Set([
      ...COMMON_PREDICATES.map(p => p.id),
      ...this._rules.filter(r => r?.key === "RollOption" && r.option).map(r => r.option)
    ]);
    const presetMatch = preds.find(p => knownPreds.has(p)) || "";
    ed.predicatePreset = presetMatch;
    ed.predicateCustom = preds.filter(p => p !== presetMatch).join(", ");

    if (kind === "FlatModifier") {
      ed.modSelector = rule.selector || "athletics";
      ed.modType = rule.type || "item";
      ed.modValue = String(rule.value ?? "1");
      ed.modLabel = rule.label || "";
    } else if (kind === "DamageDice") {
      ed.dmgSelector = rule.selector || "strike-damage";
      ed.dmgDiceNumber = Number(rule.diceNumber || 1);
      ed.dmgDieSize = rule.dieSize || "d6";
      ed.dmgType = rule.damageType || "";
      ed.dmgCategory = rule.category || "";
      ed.dmgCritical = Boolean(rule.critical);
      ed.dmgLabel = rule.label || "";
    } else if (kind === "Resistance" || kind === "Weakness") {
      ed.iwrType = rule.type || "fire";
      ed.iwrValue = String(rule.value ?? "5");
      ed.iwrExceptions = Array.isArray(rule.exceptions) ? rule.exceptions.join(", ") : "";
    } else if (kind === "Immunity") {
      ed.immType = Array.isArray(rule.type) ? (rule.type[0] || "poison") : (rule.type || "poison");
    } else if (kind === "Sense") {
      ed.senseSelector = rule.selector || "darkvision";
      ed.senseAcuity = rule.acuity || "imprecise";
      ed.senseRange = Number(rule.range || 30);
    } else if (kind === "BaseSpeed") {
      ed.speedSelector = rule.selector || "fly";
      ed.speedValue = String(rule.value ?? "30");
    } else if (kind === "RollOption") {
      ed.optLabel = rule.label || titleCase(rule.option || "Activate Power");
      ed.optSlug = rule.option || slugify(ed.optLabel);
      ed.optDefault = Boolean(rule.value);
    } else if (kind === "Note") {
      ed.noteSelector = rule.selector || "strike-attack-roll";
      ed.noteTitle = rule.title || "";
      ed.noteText = rule.text || "";
      const out = Array.isArray(rule.outcome) ? rule.outcome : [];
      if (out.length === 1 && out[0] === "criticalSuccess") ed.noteOutcome = "criticalSuccess";
      else if (out.includes("success")) ed.noteOutcome = "success";
      else if (out.includes("failure")) ed.noteOutcome = "failure";
      else ed.noteOutcome = "";
    } else if (kind === "TokenLight") {
      ed.lightBright = Number(rule.value?.bright ?? 20);
      ed.lightDim = Number(rule.value?.dim ?? 40);
      ed.lightColor = rule.value?.color || "#ffe2a8";
      ed.lightAnim = rule.value?.animation?.type || "";
    } else if (kind === "GrantItem") {
      ed.grantUuid = rule.uuid || "";
      ed.grantLabel = rule._displayLabel || "";
    } else if (kind === "Language") {
      ed.langSlug = rule.value || "draconic";
    }

    this._editor = ed;
  }

  /* ----------------------------------------------------------------------- */
  /* Action Handlers                                                         */
  /* ----------------------------------------------------------------------- */

  static _onClearTargetItem() {
    this._editingItemUuid = null;
    this._editingItemMeta = null;
    this._editingRuleIndex = null;
    this._rules = [];
    this._item.name = "Custom Magic Item";
    this._item.type = "equipment";
    this._editor = defaultEditorForKind("FlatModifier", this._item.type);
    this.render({ force: false });
  }

  static _onSelectItemType(_e, target) {
    const type = target.dataset.itemType;
    if (!ITEM_TYPES.some(t => t.id === type)) return;
    this._item.type = type;
    if (this._editor.kind === "DamageDice") {
      this._editor.dmgSelector = type === "weapon" ? "{item|_id}-damage" : "strike-damage";
    }
    this.render({ force: false });
  }

  static _onToggleTrait(_e, target) {
    const tr = target.dataset.trait;
    if (!tr) return;
    if (this._item.traits.includes(tr)) {
      this._item.traits = this._item.traits.filter(x => x !== tr);
    } else {
      this._item.traits = [...this._item.traits, tr];
    }
    this.render({ force: false });
  }

  static _onSelectRuleKind(_e, target) {
    const kind = target.dataset.kind;
    if (!RULE_KIND_DEFS.some(k => k.id === kind)) return;
    this._editingRuleIndex = null;
    this._editor = defaultEditorForKind(kind, this._item.type);
    this.render({ force: false });
  }

  static _onApplyValuePreset(_e, target) {
    const field = target.dataset.field;
    const val = target.dataset.val;
    if (!field || val === undefined) return;
    this._editor[field] = val;
    this.render({ force: false });
  }

  static _onApplyRecipe(_e, target) {
    const id = target.dataset.recipe;
    const dmgSel = this._item.type === "weapon" ? "{item|_id}-damage" : "strike-damage";

    if (id === "skill-bonus") {
      this._rules.push({ key: "FlatModifier", selector: "athletics", type: "item", value: 1 });
    } else if (id === "speed-bonus") {
      this._rules.push({ key: "FlatModifier", selector: "land-speed", type: "item", value: 5 });
    } else if (id === "flaming-dice") {
      this._rules.push({ key: "DamageDice", selector: dmgSel, diceNumber: 1, dieSize: "d6", damageType: "fire" });
    } else if (id === "scale-resist") {
      this._rules.push({ key: "Resistance", type: "fire", value: "max(5, floor(@actor.level / 2))" });
    } else if (id === "darkvision") {
      this._rules.push({ key: "Sense", selector: "darkvision" });
    } else if (id === "fly-speed") {
      this._rules.push({ key: "BaseSpeed", selector: "fly", value: "@actor.system.attributes.speed.total" });
    } else if (id === "crit-note") {
      this._rules.push({
        key: "Note",
        selector: "strike-attack-roll",
        outcome: ["criticalSuccess"],
        title: "Critical Effect",
        text: "Target must attempt a @Check[fortitude|dc:20] save or become @Condition[dazzled] for 1 round."
      });
    } else if (id === "glow-toggle") {
      const opt = "item-radiance";
      if (!this._rules.some(r => r.key === "RollOption" && r.option === opt)) {
        this._rules.push({ key: "RollOption", domain: "all", option: opt, label: "Emit Radiance", toggleable: true, value: false });
      }
      this._rules.push({
        key: "TokenLight",
        value: { bright: 20, dim: 40, color: "#ffe2a8", shadows: 0.2, animation: { type: "torch", speed: 2, intensity: 2 } },
        predicate: [opt]
      });
    } else if (id === "relic-starter") {
      if (!this._item.traits.includes("relic")) this._item.traits = [...this._item.traits, "relic"];
      if (!this._item.traits.includes("invested")) this._item.traits = [...this._item.traits, "invested"];
      const opt = "relic-awakened";
      if (!this._rules.some(r => r.key === "RollOption" && r.option === opt)) {
        this._rules.push({ key: "RollOption", domain: "all", option: opt, label: "Awaken Relic Power", toggleable: true, value: false });
      }
      this._rules.push({ key: "Resistance", type: "fire", value: "max(5, floor(@actor.level / 2))" });
      this._rules.push({ key: "DamageDice", selector: dmgSel, diceNumber: 1, dieSize: "d6", damageType: "fire", predicate: [opt] });
    }

    this.render({ force: false });
  }

  static _onCommitRule() {
    const built = this._buildRuleFromEditor();
    if (!built) return;
    if (this._editingRuleIndex !== null && this._editingRuleIndex >= 0 && this._editingRuleIndex < this._rules.length) {
      this._rules[this._editingRuleIndex] = built;
      this._editingRuleIndex = null;
    } else {
      this._rules.push(built);
    }
    this.render({ force: false });
  }

  static _onCancelEditRule() {
    this._editingRuleIndex = null;
    this.render({ force: false });
  }

  static _onEditRule(_e, target) {
    const idx = Number(target.dataset.index);
    if (!Number.isInteger(idx) || idx < 0 || idx >= this._rules.length) return;
    this._editingRuleIndex = idx;
    this._populateEditorFromRule(this._rules[idx]);
    this.render({ force: false });
  }

  static _onDuplicateRule(_e, target) {
    const idx = Number(target.dataset.index);
    if (!Number.isInteger(idx) || idx < 0 || idx >= this._rules.length) return;
    this._rules.splice(idx + 1, 0, foundry.utils.deepClone(this._rules[idx]));
    this.render({ force: false });
  }

  static _onDeleteRule(_e, target) {
    const idx = Number(target.dataset.index);
    if (!Number.isInteger(idx) || idx < 0 || idx >= this._rules.length) return;
    this._rules.splice(idx, 1);
    if (this._editingRuleIndex === idx) this._editingRuleIndex = null;
    else if (this._editingRuleIndex !== null && this._editingRuleIndex > idx) this._editingRuleIndex--;
    this.render({ force: false });
  }

  static _onClearAllRules() {
    this._rules = [];
    this._editingRuleIndex = null;
    this.render({ force: false });
  }

  static async _onCopyJson() {
    const text = JSON.stringify(cleanRulesForExport(this._rules), null, 2);
    try {
      await navigator.clipboard.writeText(text);
      ui.notifications?.info("Copied PF2e Rule Elements JSON to clipboard.");
    } catch {
      ui.notifications?.warn("Clipboard copy blocked — expand 'Live JSON Preview' to copy manually.");
    }
  }

  /* ----------------------------------------------------------------------- */
  /* Item Creation & Live Update                                             */
  /* ----------------------------------------------------------------------- */

  _buildNewItemPayload() {
    const it = this._item;
    const allTraits = new Set(it.traits || []);
    for (const extra of (it.extraTraits || "").split(",").map(s => slugify(s)).filter(Boolean)) {
      allTraits.add(extra);
    }
    if (it.relicAspect && allTraits.has("relic")) {
      allTraits.add(it.relicAspect);
    }

    const iconByType = {
      equipment:  "icons/svg/item-bag.svg",
      weapon:     "icons/svg/sword.svg",
      armor:      "icons/svg/shield.svg",
      consumable: "icons/svg/tankard.svg",
      effect:     "icons/svg/aura.svg",
      feat:       "icons/svg/upgrade.svg"
    };

    const descParts = [];
    if (allTraits.has("relic") && it.relicAspect) {
      descParts.push(`<p><strong>Relic Aspect:</strong> ${escapeHtml(titleCase(it.relicAspect))} (${escapeHtml(titleCase(it.relicTier || "minor"))} Gift)</p>`);
    }
    if ((it.description || "").trim()) {
      descParts.push(`<p>${escapeHtml(it.description.trim()).replace(/\n/g, "</p><p>")}</p>`);
    }

    const system = {
      description: { value: descParts.join("\n") },
      level: { value: Math.max(0, Number(it.level) || 0) },
      traits: {
        rarity: it.rarity || "uncommon",
        value: Array.from(allTraits)
      },
      rules: cleanRulesForExport(this._rules)
    };

    if (it.type !== "effect" && it.type !== "feat") {
      system.price = { value: { gp: Math.max(0, Number(it.priceGp) || 0) } };
    }
    if (it.type === "effect") {
      system.duration = { value: -1, unit: "unlimited", expiry: null };
      system.tokenIcon = { show: true };
    }

    return {
      name: (it.name || "").trim() || "Custom PF2e Item",
      type: it.type || "equipment",
      img: iconByType[it.type] || "icons/svg/item-bag.svg",
      system
    };
  }

  static async _onSaveToExisting() {
    if (!this._editingItemUuid || !game.user?.isGM) return;
    try {
      const doc = await fromUuid(this._editingItemUuid);
      if (!doc) {
        ui.notifications?.warn("The original item could no longer be found.");
        return;
      }
      await doc.update({ "system.rules": cleanRulesForExport(this._rules) });
      ui.notifications?.info(`Saved ${this._rules.length} rule element(s) to "${doc.name}".`);
      doc.sheet?.render?.({ force: true });
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed to update item rules:", err);
      ui.notifications?.error("Could not update item rules. Check console for details.");
    }
  }

  static async _onCreateWorldItem() {
    if (!game.user?.isGM) return;
    try {
      let itemData;
      if (this._editingItemUuid) {
        const orig = await fromUuid(this._editingItemUuid);
        if (orig) {
          itemData = orig.toObject();
          delete itemData._id;
          itemData.name = `${orig.name} (Custom)`;
          itemData.system = itemData.system || {};
          itemData.system.rules = cleanRulesForExport(this._rules);
        }
      }
      if (!itemData) itemData = this._buildNewItemPayload();

      const created = await Item.create(itemData);
      if (created) {
        ui.notifications?.info(`Created "${created.name}" in Items sidebar.`);
        created.sheet?.render?.({ force: true });
      }
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed to create custom item:", err);
      ui.notifications?.error("Failed to create item. Check console for details.");
    }
  }

  static async _onGiveToSelectedToken() {
    if (!game.user?.isGM) return;
    const token = canvas?.tokens?.controlled?.[0];
    if (!token?.actor) {
      ui.notifications?.warn("Select a token on the canvas first.");
      return;
    }
    try {
      const itemData = this._buildNewItemPayload();
      const created = await token.actor.createEmbeddedDocuments("Item", [itemData]);
      const doc = created?.[0];
      if (doc) {
        ui.notifications?.info(`Gave "${doc.name}" to ${token.name}.`);
        doc.sheet?.render?.({ force: true });
      }
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed to give custom item to token:", err);
      ui.notifications?.error("Failed to add item to selected token.");
    }
  }
}
