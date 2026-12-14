/**
 * PF2e Awesome GM Utilities - Instant-Access PF2e GM Screen (ApplicationV2)
 *
 * Features:
 *  - Scannable single-glance Remaster PF2e reference tables & niche rules across 7 organized tabs
 *  - Customizable card visibility (checkboxes per card saved persistently per GM client)
 *  - Balanced 2-column masonry layout that auto-reflows with zero gaps when hiding/filtering cards
 *  - Live instant search across ALL tabs simultaneously (surfaces hidden matches with a subtle tag)
 *  - Auto-synced Party Level highlighting (DC by Level, Earn Income, Treasure, Spell Ranks)
 *  - Live Quick DC Calculator with Adjustment chips & 1-click PF2e `@Check` chat prompt
 *  - Interactive Counteract Rank evaluator & Encounter XP Threat Builder
 */

import { MODULE_ID } from "../constants.js";
import {
  ACCOMPLISHMENT_XP,
  AFFLICTION_CORE_RULES,
  ALCOHOL_STAGES,
  COMBAT_ACTIONS,
  COUNTERACT_RULES,
  COVER_RULES,
  CREATURE_ADJUSTMENT_RULES,
  CREATURE_SCALING_TABLE,
  CREATURE_XP_TABLE,
  CURSE_RULES,
  DC_ADJUSTMENTS,
  DC_BY_LEVEL,
  DEGREES_OF_SUCCESS,
  DETECTION_STATES,
  DISEASE_RULES,
  DOWNTIME_NICHE_RULES,
  DRUGS_ALCOHOL_RULES,
  DYING_RECOVERY_RULES,
  EARN_INCOME_TABLE,
  EXPLORATION_ACTIVITIES,
  FALLING_TERRAIN_RULES,
  FLAT_CHECK_QUICK_RULES,
  FLYING_RULES,
  GM_SCREEN_CARDS,
  GM_SCREEN_TABS,
  HAZARDS_HAUNTS_RULES,
  HERO_POINT_RULES,
  INVISIBILITY_RULES,
  LIGHT_VISION_RULES,
  MOUNTED_COMBAT_RULES,
  OBJECTS_ENVIRONMENT_RULES,
  PF2E_CONDITIONS,
  POISON_RULES,
  QUICK_CHECK_SKILLS,
  RECALL_KNOWLEDGE_SKILLS,
  RITUAL_RULES,
  RITUAL_SECONDARY_OUTCOMES,
  SECRET_CHECK_ACTIONS,
  SECRET_CHECK_REASONS,
  SIMPLE_DCS,
  SOCIAL_ATTITUDE_RULES,
  SPELL_RANK_DCS,
  STEALTH_SNEAKING_RULES,
  SUBSYSTEM_CHASES_RULES,
  SUBSYSTEM_DUELS_RULES,
  SUBSYSTEM_HEXPLORATION_RULES,
  SUBSYSTEM_HEXPLORATION_SPEEDS,
  SUBSYSTEM_INFILTRATION_RULES,
  SUBSYSTEM_INFLUENCE_RULES,
  SUBSYSTEM_LEADERSHIP_RULES,
  SUBSYSTEM_REPUTATION_NOTES,
  SUBSYSTEM_REPUTATION_TIERS,
  SUBSYSTEM_RESEARCH_RULES,
  SUBSYSTEM_VEHICLES_RULES,
  SWIMMING_UNDERWATER_RULES,
  TACTICAL_MISC_RULES,
  TRAVEL_SPEED_TABLE,
  TREASURE_BY_ENCOUNTER,
  TREASURE_BY_LEVEL,
  TREASURE_FOR_NEW_CHARACTERS,
  TREAT_WOUNDS_TABLE,
  VICTORY_POINT_OUTCOMES,
  VICTORY_POINT_TIPS,
  evaluateCounteract,
  evaluateEncounterBudget,
  getLevelDc,
  getSpellRankDc
} from "./gm-screen-data.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const GM_SCREEN_TEMPLATE = `modules/${MODULE_ID}/templates/gm-screen.hbs`;
const HIDDEN_CARDS_SETTING = "gmScreenHiddenCards";
const VALID_CARD_IDS = new Set(GM_SCREEN_CARDS.map(c => c.id));
const CARDS_BY_TAB = new Map();
for (const c of GM_SCREEN_CARDS) {
  if (!CARDS_BY_TAB.has(c.tab)) CARDS_BY_TAB.set(c.tab, []);
  CARDS_BY_TAB.get(c.tab).push(c);
}

function loadHiddenCards() {
  try {
    const raw = game.settings?.get?.(MODULE_ID, HIDDEN_CARDS_SETTING);
    if (Array.isArray(raw)) {
      return new Set(raw.filter(id => typeof id === "string" && VALID_CARD_IDS.has(id)));
    }
  } catch { /* ignore if setting not registered yet */ }
  return new Set();
}

async function saveHiddenCards(hiddenSet) {
  try {
    const clean = Array.from(hiddenSet).filter(id => VALID_CARD_IDS.has(id));
    await game.settings?.set?.(MODULE_ID, HIDDEN_CARDS_SETTING, clean);
  } catch (err) {
    console.warn("PF2e Awesome GM Utilities | Failed saving GM Screen hidden cards:", err);
  }
}

function detectPartyDefaults() {
  const party = game.actors?.party;
  const partyMembers = (party?.members || []).filter(m => m?.type === "character");
  let level = Number(party?.level);
  if (!Number.isFinite(level) || level < 0) {
    if (partyMembers.length > 0) {
      level = Math.round(partyMembers.reduce((s, m) => s + Number(m.level || 1), 0) / partyMembers.length);
    } else {
      const pcs = (game.actors?.contents || []).filter(a => a.type === "character");
      level = pcs.length > 0 ? Math.max(...pcs.map(a => Number(a.level || 1))) : 1;
    }
  }
  const partySize = partyMembers.length > 0 ? partyMembers.length : 4;
  return {
    level: Math.max(0, Math.min(25, Math.round(level || 1))),
    partySize: Math.max(1, Math.min(10, partySize))
  };
}

let _conditionIndexPromise = null;

async function getConditionIndexLookup(pack) {
  if (!_conditionIndexPromise) {
    _conditionIndexPromise = pack.getIndex({ fields: ["system.slug"] }).then((index) => {
      const bySlug = new Map();
      const byName = new Map();
      for (const e of index) {
        const s = String(e?.system?.slug || "").toLowerCase();
        const n = String(e?.name || "").toLowerCase();
        if (s && !bySlug.has(s)) bySlug.set(s, e);
        if (n && !byName.has(n)) byName.set(n, e);
      }
      if (bySlug.size === 0 && byName.size === 0) _conditionIndexPromise = null;
      return { bySlug, byName };
    }).catch((err) => {
      _conditionIndexPromise = null;
      throw err;
    });
  }
  return _conditionIndexPromise;
}

async function openOfficialConditionSheet(slug, fallbackName) {
  try {
    const pack = game.packs?.get?.("pf2e.conditionitems");
    if (!pack) {
      ui.notifications?.warn("PF2e Conditions compendium not found.");
      return;
    }
    const { bySlug, byName } = await getConditionIndexLookup(pack);
    const cleanSlug = String(slug || "").toLowerCase();
    const cleanName = String(fallbackName || "").replace(/\s+x$/i, "").trim().toLowerCase();
    const hit = bySlug.get(cleanSlug) || byName.get(cleanName);
    if (!hit) {
      ui.notifications?.warn(`Could not locate condition "${fallbackName}" in PF2e compendium.`);
      return;
    }
    const doc = await pack.getDocument(hit._id);
    if (doc?.sheet) {
      doc.sheet.render({ force: true });
    }
  } catch (err) {
    console.warn("PF2e Awesome GM Utilities | Failed opening condition sheet:", slug, err);
  }
}

export class GmScreenApp extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(options = {}) {
    super(options);
    const defaults = detectPartyDefaults();
    this._activeTab = "dcs";
    this._searchQuery = "";
    this._customizeOpen = false;
    this._hiddenCards = loadHiddenCards();
    this._focusLevel = defaults.level;
    this._dcAdjustment = 0;
    this._simpleDcOverride = null; // { rank, dc } or null
    this._selectedCheckSkill = "perception";
    this._secretCheck = false;
    this._counteractYourRank = Math.max(1, Math.min(10, Math.ceil(Math.max(1, defaults.level) / 2)));
    this._counteractTargetRank = this._counteractYourRank;
    this._partySize = defaults.partySize;
    this._encounterEntries = []; // [{ id, label, xp, isHazard }]
    this._onKeyDownBound = null;
    this._keyDownView = null;
    this._domCache = null;
  }

  static DEFAULT_OPTIONS = {
    id: "pf2e-gm-screen",
    tag: "div",
    classes: ["pf2e-gm-utility", "pf2e-gs-window"],
    window: {
      frame: true,
      title: "PF2E_AWESOME_GM.GmScreen.Title",
      icon: "fa-solid fa-book-open-reader",
      resizable: true,
      minimizable: true
    },
    position: {
      width: 1080,
      height: 760
    }
  };

  static PARTS = {
    main: {
      template: GM_SCREEN_TEMPLATE,
      scrollable: [".pf2e-gs-body", ".pf2e-gs-customize-scroll"]
    }
  };

  render(options = {}, _legacyOptions = {}) {
    if (!game.user?.isGM) return this;
    if (typeof options === "boolean") {
      options = { force: options };
    }
    return super.render(options, _legacyOptions);
  }

  toggle() {
    if (!game.user?.isGM) return;
    if (this.rendered) {
      this.close();
    } else {
      this._hiddenCards = loadHiddenCards();
      this._syncFromPartyIfFresh();
      this.render({ force: true });
    }
  }

  _computeQuickDcState() {
    const focusLevel = Math.max(0, Math.min(25, Number(this._focusLevel) || 0));
    const levelStandardDc = getLevelDc(focusLevel);
    const baseDc = this._simpleDcOverride ? this._simpleDcOverride.dc : levelStandardDc;
    const dcAdjustment = Number(this._dcAdjustment) || 0;
    const finalDc = baseDc + dcAdjustment;
    const adjObj = DC_ADJUSTMENTS.find(a => a.delta === dcAdjustment) || DC_ADJUSTMENTS[3];
    return {
      focusLevel,
      levelStandardDc,
      baseDc,
      dcAdjustment,
      finalDc,
      adjObj,
      dcAdjustmentLabel: adjObj.label,
      dcAdjustmentSigned: dcAdjustment > 0 ? `+${dcAdjustment}` : `${dcAdjustment}`
    };
  }

  _syncFromPartyIfFresh() {
    const defaults = detectPartyDefaults();
    if (this._encounterEntries.length === 0) {
      this._partySize = defaults.partySize;
    }
  }

  _buildContext() {
    const partyDefaults = detectPartyDefaults();
    const lvl = Math.max(0, Math.min(25, Number(this._focusLevel) || 0));
    const levelStandardDc = getLevelDc(lvl);
    const baseDc = this._simpleDcOverride ? this._simpleDcOverride.dc : levelStandardDc;
    const adj = Number(this._dcAdjustment) || 0;
    const finalDc = baseDc + adj;
    const adjObj = DC_ADJUSTMENTS.find(a => a.delta === adj) || DC_ADJUSTMENTS[3];
    const spellRank = Math.max(1, Math.min(10, Math.ceil(Math.max(1, lvl) / 2)));
    const spellRankDc = getSpellRankDc(spellRank);
    const ritualBaseLevel = spellRank * 2;
    const ritualSecondaryDc = getLevelDc(ritualBaseLevel);
    const ritualPrimaryDc = ritualSecondaryDc + 5;

    // Split DC by Level into two side-by-side 13-row columns (0–12 and 13–25)
    const dcRows = DC_BY_LEVEL.map(row => ({
      ...row,
      isActive: row.level === lvl
    }));
    const dcByLevelPaired = [];
    for (let i = 0; i < 13; i++) {
      dcByLevelPaired.push({
        left: dcRows[i],
        right: dcRows[i + 13]
      });
    }

    const spellRankRows = SPELL_RANK_DCS.map(r => ({
      ...r,
      isActive: r.rank === spellRank
    }));

    const earnIncomeRows = EARN_INCOME_TABLE.map(r => ({
      ...r,
      clickLevel: Math.min(20, r.level),
      isActive: r.level === Math.min(20, lvl),
      isNearby: r.level <= 20 && Math.abs(r.level - Math.min(20, lvl)) === 1
    }));

    const clampedTreasureLvl = Math.max(1, Math.min(20, lvl));
    const treasureRows = TREASURE_BY_LEVEL.map(r => ({
      ...r,
      isActive: r.level === clampedTreasureLvl,
      isNearby: Math.abs(r.level - clampedTreasureLvl) === 1
    }));

    const treasureByEncounterRows = TREASURE_BY_ENCOUNTER.map(r => ({
      ...r,
      isActive: r.level === clampedTreasureLvl,
      isNearby: Math.abs(r.level - clampedTreasureLvl) === 1
    }));

    const treasureNewCharRows = TREASURE_FOR_NEW_CHARACTERS.map(r => ({
      ...r,
      isActive: r.level === clampedTreasureLvl,
      isNearby: Math.abs(r.level - clampedTreasureLvl) === 1
    }));

    const creatureScalingRows = CREATURE_SCALING_TABLE.map(r => ({
      ...r,
      clickLevel: Math.max(0, Math.min(25, r.level)),
      isActive: r.level === lvl,
      isNearby: Math.abs(r.level - lvl) === 1
    }));

    const counteract = evaluateCounteract(this._counteractYourRank, this._counteractTargetRank);
    const totalEncounterXp = this._encounterEntries.reduce((sum, e) => sum + Number(e.xp || 0), 0);
    const encounterEval = evaluateEncounterBudget(this._partySize, totalEncounterXp);

    const creatureXpRows = CREATURE_XP_TABLE.map(c => ({
      ...c,
      effectiveLevel: lvl + c.offset,
      effectiveLevelLabel: `Lv ${lvl + c.offset}`
    }));

    // Build per-tab Customize checkbox groups
    const hiddenCardMap = {};
    for (const id of this._hiddenCards) hiddenCardMap[id] = true;

    const customizeGroups = GM_SCREEN_TABS.map(tab => {
      const cards = (CARDS_BY_TAB.get(tab.id) || []).map(c => ({
        id: c.id,
        label: c.label,
        visible: !this._hiddenCards.has(c.id)
      }));
      const hiddenInTab = cards.filter(c => !c.visible).length;
      return {
        tabId: tab.id,
        label: tab.label,
        icon: tab.icon,
        cards,
        hiddenInTab,
        allVisible: hiddenInTab === 0
      };
    });

    const hiddenCardCount = this._hiddenCards.size;

    return {
      activeTab: this._activeTab,
      tabs: GM_SCREEN_TABS.map(t => {
        const grp = customizeGroups.find(g => g.tabId === t.id);
        return {
          ...t,
          isActive: t.id === this._activeTab,
          allHidden: Boolean(grp && grp.cards.length > 0 && grp.hiddenInTab === grp.cards.length)
        };
      }),
      searchQuery: this._searchQuery,
      customizeOpen: this._customizeOpen,
      customizeGroups,
      hiddenCardMap,
      hiddenCardCount,
      hasHiddenCards: hiddenCardCount > 0,
      focusLevel: lvl,
      partyLevel: partyDefaults.level,
      isAtPartyLevel: lvl === partyDefaults.level,
      simpleDcOverride: this._simpleDcOverride,
      levelStandardDc,
      levelEasyDc: levelStandardDc - 2,
      levelHardDc: levelStandardDc + 2,
      baseDc,
      dcAdjustment: adj,
      dcAdjustmentLabel: adjObj.label,
      dcAdjustmentSigned: adj > 0 ? `+${adj}` : String(adj),
      finalDc,
      spellRank,
      spellRankDc,
      ritualBaseLevel,
      ritualSecondaryDc,
      ritualPrimaryDc,
      simpleDcs: SIMPLE_DCS.map(s => ({
        ...s,
        isActive: this._simpleDcOverride?.rank === s.rank
      })),
      dcAdjustments: DC_ADJUSTMENTS.map(a => ({
        ...a,
        deltaSigned: a.delta > 0 ? `+${a.delta}` : String(a.delta),
        isActive: a.delta === adj
      })),
      quickCheckSkills: QUICK_CHECK_SKILLS.map(s => ({
        ...s,
        selected: s.slug === this._selectedCheckSkill
      })),
      secretCheck: this._secretCheck,
      dcByLevelPaired,
      spellRankRows,
      degreesOfSuccess: DEGREES_OF_SUCCESS,
      heroPointRules: HERO_POINT_RULES,
      flatCheckQuickRules: FLAT_CHECK_QUICK_RULES,
      secretCheckReasons: SECRET_CHECK_REASONS,
      secretCheckActions: SECRET_CHECK_ACTIONS,
      counteract,
      counteractRules: COUNTERACT_RULES,
      coverRules: COVER_RULES,
      detectionStates: DETECTION_STATES,
      stealthSneakingRules: STEALTH_SNEAKING_RULES,
      invisibilityRules: INVISIBILITY_RULES,
      combatActions: COMBAT_ACTIONS,
      dyingRecoveryRules: DYING_RECOVERY_RULES,
      fallingTerrainRules: FALLING_TERRAIN_RULES,
      mountedCombatRules: MOUNTED_COMBAT_RULES,
      flyingRules: FLYING_RULES,
      swimmingUnderwaterRules: SWIMMING_UNDERWATER_RULES,
      tacticalMiscRules: TACTICAL_MISC_RULES,
      afflictionCoreRules: AFFLICTION_CORE_RULES,
      poisonRules: POISON_RULES,
      diseaseRules: DISEASE_RULES,
      curseRules: CURSE_RULES,
      drugsAlcoholRules: DRUGS_ALCOHOL_RULES,
      alcoholStages: ALCOHOL_STAGES,
      hazardsHauntsRules: HAZARDS_HAUNTS_RULES,
      victoryPointOutcomes: VICTORY_POINT_OUTCOMES,
      victoryPointTips: VICTORY_POINT_TIPS,
      subsystemChasesRules: SUBSYSTEM_CHASES_RULES,
      subsystemInfluenceRules: SUBSYSTEM_INFLUENCE_RULES,
      subsystemResearchRules: SUBSYSTEM_RESEARCH_RULES,
      subsystemInfiltrationRules: SUBSYSTEM_INFILTRATION_RULES,
      subsystemReputationTiers: SUBSYSTEM_REPUTATION_TIERS,
      subsystemReputationNotes: SUBSYSTEM_REPUTATION_NOTES,
      subsystemDuelsRules: SUBSYSTEM_DUELS_RULES,
      subsystemHexplorationSpeeds: SUBSYSTEM_HEXPLORATION_SPEEDS,
      subsystemHexplorationRules: SUBSYSTEM_HEXPLORATION_RULES,
      subsystemVehiclesRules: SUBSYSTEM_VEHICLES_RULES,
      subsystemLeadershipRules: SUBSYSTEM_LEADERSHIP_RULES,
      treatWoundsRows: TREAT_WOUNDS_TABLE,
      earnIncomeRows,
      recallKnowledgeSkills: RECALL_KNOWLEDGE_SKILLS,
      socialAttitudeRules: SOCIAL_ATTITUDE_RULES,
      downtimeNicheRules: DOWNTIME_NICHE_RULES,
      ritualSecondaryOutcomes: RITUAL_SECONDARY_OUTCOMES,
      ritualRules: RITUAL_RULES,
      explorationActivities: EXPLORATION_ACTIVITIES,
      conditions: PF2E_CONDITIONS,
      encounterEval,
      encounterEntries: this._encounterEntries,
      hasEncounterEntries: this._encounterEntries.length > 0,
      creatureXpRows,
      creatureAdjustmentRules: CREATURE_ADJUSTMENT_RULES,
      creatureScalingRows,
      treasureRows,
      treasureByEncounterRows,
      treasureNewCharRows,
      travelSpeedRows: TRAVEL_SPEED_TABLE,
      accomplishmentXp: ACCOMPLISHMENT_XP,
      lightVisionRules: LIGHT_VISION_RULES,
      objectsEnvironmentRules: OBJECTS_ENVIRONMENT_RULES
    };
  }

  async _prepareContext(_options) {
    return this._buildContext();
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const root = this.element?.querySelector?.(".pf2e-gs-root");
    if (!root) return;

    const targetView = root.ownerDocument?.defaultView || window;
    if (this._onKeyDownBound && this._keyDownView && this._keyDownView !== targetView) {
      this._keyDownView.removeEventListener("keydown", this._onKeyDownBound);
      this._onKeyDownBound = null;
      this._keyDownView = null;
    }
    if (!this._onKeyDownBound) {
      this._onKeyDownBound = (e) => {
        if (e.key !== "Escape" || !this.rendered || this.minimized) return;
        const winEl = this.element;
        if (!winEl) return;
        // Only handle Escape if this window has focus or is the topmost open ApplicationV2/window
        const activeEl = winEl.ownerDocument?.activeElement;
        const hasInternalFocus = Boolean(activeEl && winEl.contains(activeEl));
        if (!hasInternalFocus) {
          const myZ = Number(getComputedStyle(winEl).zIndex) || 0;
          const higherOpen = Array.from(winEl.ownerDocument?.querySelectorAll?.(".application, .window-app") || [])
            .some(other => other !== winEl && !other.classList.contains("minimized") && (Number(getComputedStyle(other).zIndex) || 0) > myZ);
          if (higherOpen) return;
        }
        const inner = winEl.querySelector?.(".pf2e-gs-root");
        const searchEl = inner?.querySelector?.(".pf2e-gs-search");
        if (this._searchQuery) {
          e.preventDefault();
          this._searchQuery = "";
          if (searchEl) searchEl.value = "";
          if (inner) this._applySearchFilter(inner);
          return;
        }
        if (this._customizeOpen) {
          e.preventDefault();
          this._customizeOpen = false;
          if (inner) this._syncCustomizeDrawerDom(inner);
          return;
        }
        e.preventDefault();
        this.close();
      };
      this._keyDownView = targetView;
      targetView.addEventListener("keydown", this._onKeyDownBound);
    }

    this._buildDomCache(root);
    this._bindDomEvents(root);
    this._applySearchFilter(root);
  }

  _buildDomCache(root) {
    const panels = Array.from(root.querySelectorAll("[data-gs-panel]")).map(panelEl => {
      const cards = Array.from(panelEl.querySelectorAll(".pf2e-gs-card")).map(cardEl => {
        const metaText = `${cardEl.dataset.gsKeywords || ""} ${cardEl.querySelector(".pf2e-gs-card-head")?.textContent || ""}`.toLowerCase();
        const rows = Array.from(cardEl.querySelectorAll("[data-gs-row]")).map(rowEl => ({
          el: rowEl,
          searchText: `${rowEl.dataset.gsKeywords || ""} ${rowEl.textContent || ""}`.toLowerCase()
        }));
        const fullText = rows.length === 0 ? String(cardEl.textContent || "").toLowerCase() : "";
        const tables = Array.from(cardEl.querySelectorAll(".pf2e-gs-table")).map(tblEl => ({
          el: tblEl,
          rows: Array.from(tblEl.querySelectorAll("tbody tr[data-gs-row]"))
        })).filter(t => t.rows.length > 0);
        return {
          el: cardEl,
          cardId: cardEl.dataset.gsCard || "",
          metaText,
          rows,
          fullText,
          tables
        };
      });
      const masonries = Array.from(panelEl.querySelectorAll(".pf2e-gs-masonry")).map(masonryEl => ({
        el: masonryEl,
        cards: Array.from(masonryEl.querySelectorAll(":scope > .pf2e-gs-card"))
      }));
      return {
        el: panelEl,
        tabId: panelEl.dataset.gsPanel || "",
        cards,
        masonries
      };
    });

    this._domCache = {
      root,
      clearBtn: root.querySelector(".pf2e-gs-search-clear"),
      banner: root.querySelector(".pf2e-gs-search-banner"),
      emptyEl: root.querySelector(".pf2e-gs-empty-search"),
      emptyTabEl: root.querySelector(".pf2e-gs-empty-tab"),
      panels
    };
  }

  _bindDomEvents(root) {
    const refresh = () => this.render({ force: false });

    // Search filter (0ms cached DOM-only filtering, zero re-render, works across ALL tabs)
    const searchInput = root.querySelector(".pf2e-gs-search");
    const clearBtn = root.querySelector(".pf2e-gs-search-clear");
    if (searchInput) {
      searchInput.addEventListener("input", () => {
        this._searchQuery = searchInput.value || "";
        this._applySearchFilter(root);
      });
      searchInput.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && this._searchQuery) {
          e.preventDefault();
          e.stopPropagation();
          this._searchQuery = "";
          searchInput.value = "";
          this._applySearchFilter(root);
        }
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener("click", (e) => {
        e.preventDefault();
        this._searchQuery = "";
        if (searchInput) {
          searchInput.value = "";
          searchInput.focus();
        }
        this._applySearchFilter(root);
      });
    }

    // Delegated change handler for skill select, secret checkbox, and all 52 Customize checkboxes
    root.addEventListener("change", (e) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.classList.contains("pf2e-gs-check-skill")) {
        this._selectedCheckSkill = target.value || "perception";
        return;
      }
      if (target.classList.contains("pf2e-gs-check-secret")) {
        this._secretCheck = Boolean(target.checked);
        return;
      }
      if (target.classList.contains("pf2e-gs-cust-cb") && target.dataset.cardId) {
        const cardId = target.dataset.cardId;
        if (!VALID_CARD_IDS.has(cardId)) return;
        if (target.checked) {
          this._hiddenCards.delete(cardId);
        } else {
          this._hiddenCards.add(cardId);
        }
        saveHiddenCards(this._hiddenCards);
        this._syncCustomizeDrawerDom(root);
        this._applySearchFilter(root);
      }
    });

    // Single delegated click listener for all [data-gs-action] buttons & rows
    root.addEventListener("click", async (e) => {
      const el = e.target?.closest?.("[data-gs-action]");
      if (!el || !root.contains(el)) return;
      e.preventDefault();
      e.stopPropagation();
      await this._handleAction(el.dataset.gsAction, el, { root, refresh });
    });
  }

  /**
   * Synchronizes Customize drawer visibility, checkboxes, hidden count badges, and per-tab All/None buttons
   * in 0ms without re-rendering or disturbing scroll position.
   */
  _syncCustomizeDrawerDom(root) {
    const drawer = root.querySelector(".pf2e-gs-customize-drawer");
    if (drawer) {
      drawer.classList.toggle("is-open", this._customizeOpen);
    }

    const hiddenCount = this._hiddenCards.size;
    const toggleBtn = root.querySelector('[data-gs-action="toggle-customize"]');
    if (toggleBtn) {
      toggleBtn.classList.toggle("is-active", this._customizeOpen);
      toggleBtn.classList.toggle("pf2e-gs-btn-accent", hiddenCount > 0);
      const lbl = toggleBtn.querySelector(".pf2e-gs-cust-btn-label");
      if (lbl) {
        lbl.textContent = hiddenCount > 0 ? `Customize (${hiddenCount} hidden)` : "Customize";
      }
    }

    const showAllBtn = root.querySelector('[data-gs-action="show-all-cards"]');
    if (showAllBtn) {
      showAllBtn.style.display = hiddenCount > 0 ? "" : "none";
    }

    root.querySelectorAll(".pf2e-gs-cust-cb[data-card-id]").forEach(cb => {
      cb.checked = !this._hiddenCards.has(cb.dataset.cardId);
    });

    // Update per-tab toggle button text & tab dimming when all cards on a tab are hidden
    for (const tab of GM_SCREEN_TABS) {
      const tabCards = CARDS_BY_TAB.get(tab.id) || [];
      let hiddenInTab = 0;
      for (const c of tabCards) {
        if (this._hiddenCards.has(c.id)) hiddenInTab++;
      }
      const allVisible = hiddenInTab === 0;
      const allHidden = tabCards.length > 0 && hiddenInTab === tabCards.length;

      const tabToggle = root.querySelector(`[data-gs-action="toggle-tab-cards"][data-tab="${tab.id}"]`);
      if (tabToggle) {
        tabToggle.textContent = allVisible ? "Hide All" : "Show All";
      }
      const tabBtn = root.querySelector(`.pf2e-gs-tab[data-tab="${tab.id}"]`);
      if (tabBtn) {
        tabBtn.classList.toggle("is-all-hidden", allHidden);
      }
    }
  }

  /**
   * Keeps 2-column masonry containers balanced (collapsing to 1 column when only 1 card is visible,
   * or hiding completely when 0 cards are visible so there are never phantom vertical gaps).
   */
  _syncMasonryContainers(root, onlyPanel = null) {
    const cache = this._domCache?.root === root ? this._domCache : null;
    if (!cache) return;
    const panels = onlyPanel ? [onlyPanel] : cache.panels;
    for (const panel of panels) {
      if (panel.el.style.display === "none") continue;
      for (const m of panel.masonries) {
        let visibleCount = 0;
        for (const c of m.cards) {
          if (c.classList.contains("is-hidden")) continue;
          if (c.classList.contains("is-user-hidden") && !c.classList.contains("is-search-override")) continue;
          visibleCount++;
        }
        m.el.style.display = visibleCount === 0 ? "none" : "";
        m.el.classList.toggle("is-single", visibleCount === 1);
      }
    }
  }

  _applySearchFilter(root) {
    if (!this._domCache || this._domCache.root !== root) {
      this._buildDomCache(root);
    }
    const { clearBtn, banner, emptyEl, emptyTabEl, panels } = this._domCache;
    const query = String(this._searchQuery || "").trim().toLowerCase();

    if (clearBtn) clearBtn.style.display = query ? "" : "none";

    // Sync user-hidden class onto every card first
    for (const panel of panels) {
      for (const card of panel.cards) {
        if (card.cardId) {
          card.el.classList.toggle("is-user-hidden", this._hiddenCards.has(card.cardId));
        }
        card.el.classList.remove("is-search-override");
      }
    }

    if (!query) {
      if (banner) banner.style.display = "none";
      if (emptyEl) emptyEl.classList.remove("is-visible");

      let visibleInActiveTab = 0;
      let activePanel = null;
      for (const panel of panels) {
        const isActive = panel.tabId === this._activeTab;
        panel.el.style.display = isActive ? "" : "none";
        for (const card of panel.cards) {
          card.el.classList.remove("is-hidden");
          for (const row of card.rows) row.el.classList.remove("is-hidden");
          for (const tbl of card.tables) tbl.el.classList.remove("is-empty-table");
          if (isActive && card.cardId && !card.el.classList.contains("is-user-hidden")) {
            visibleInActiveTab++;
          }
        }
        if (isActive) activePanel = panel;
      }

      this._syncMasonryContainers(root, activePanel);
      if (emptyTabEl) {
        emptyTabEl.classList.toggle("is-visible", visibleInActiveTab === 0);
      }
      return;
    }

    if (emptyTabEl) emptyTabEl.classList.remove("is-visible");

    // Live cross-tab search over pre-lowercased cache (zero querySelectorAll / textContent reads)
    const tokens = query.split(/\s+/).filter(Boolean);
    const matchesTokens = (lowerText) => {
      for (let i = 0; i < tokens.length; i++) {
        if (!lowerText.includes(tokens[i])) return false;
      }
      return true;
    };

    let visibleCards = 0;
    for (const panel of panels) {
      let panelHasHit = false;
      for (const card of panel.cards) {
        let cardMatched = false;

        if (matchesTokens(card.metaText)) {
          card.el.classList.remove("is-hidden");
          for (const r of card.rows) r.el.classList.remove("is-hidden");
          cardMatched = true;
        } else if (card.rows.length > 0) {
          let rowHits = 0;
          for (const r of card.rows) {
            const hit = matchesTokens(r.searchText);
            r.el.classList.toggle("is-hidden", !hit);
            if (hit) rowHits++;
          }
          card.el.classList.toggle("is-hidden", rowHits === 0);
          cardMatched = rowHits > 0;
        } else {
          const hit = matchesTokens(card.fullText);
          card.el.classList.toggle("is-hidden", !hit);
          cardMatched = hit;
        }

        for (const tbl of card.tables) {
          let anyVisible = false;
          for (const tr of tbl.rows) {
            if (!tr.classList.contains("is-hidden")) {
              anyVisible = true;
              break;
            }
          }
          tbl.el.classList.toggle("is-empty-table", !anyVisible);
        }

        if (cardMatched) {
          if (card.el.classList.contains("is-user-hidden")) {
            card.el.classList.add("is-search-override");
          }
          panelHasHit = true;
          visibleCards++;
        }
      }
      panel.el.style.display = panelHasHit ? "" : "none";
    }

    this._syncMasonryContainers(root);

    if (banner) {
      banner.style.display = "";
      banner.textContent = `${visibleCards} section${visibleCards === 1 ? "" : "s"} matching "${this._searchQuery.trim()}"`;
    }
    if (emptyEl) {
      emptyEl.classList.toggle("is-visible", visibleCards === 0);
    }
  }

  async _handleAction(action, el, { root, refresh }) {
    switch (action) {
      case "toggle-customize": {
        this._customizeOpen = !this._customizeOpen;
        this._syncCustomizeDrawerDom(root);
        break;
      }

      case "show-all-cards": {
        this._hiddenCards.clear();
        await saveHiddenCards(this._hiddenCards);
        this._syncCustomizeDrawerDom(root);
        this._applySearchFilter(root);
        ui.notifications?.info("Restored all PF2e GM Screen sections.");
        break;
      }

      case "toggle-tab-cards": {
        const tabId = el.dataset.tab;
        const tabCards = GM_SCREEN_CARDS.filter(c => c.tab === tabId);
        if (tabCards.length === 0) return;
        const allVisible = tabCards.every(c => !this._hiddenCards.has(c.id));
        for (const c of tabCards) {
          if (allVisible) this._hiddenCards.add(c.id);
          else this._hiddenCards.delete(c.id);
        }
        await saveHiddenCards(this._hiddenCards);
        this._syncCustomizeDrawerDom(root);
        this._applySearchFilter(root);
        break;
      }

      case "select-tab": {
        const tabId = el.dataset.tab;
        if (!tabId) return;
        this._activeTab = tabId;
        if (this._searchQuery) {
          this._searchQuery = "";
          const searchEl = root.querySelector(".pf2e-gs-search");
          if (searchEl) searchEl.value = "";
        }
        root.querySelectorAll(".pf2e-gs-tab").forEach(btn => {
          btn.classList.toggle("is-active", btn.dataset.tab === tabId);
        });
        this._applySearchFilter(root);
        const body = root.querySelector(".pf2e-gs-body");
        if (body) body.scrollTop = 0;
        break;
      }

      case "level-step": {
        const delta = Number(el.dataset.delta || 0);
        this._focusLevel = Math.max(0, Math.min(25, this._focusLevel + delta));
        this._simpleDcOverride = null;
        await refresh();
        break;
      }

      case "set-level": {
        const lvl = Number(el.dataset.level);
        if (Number.isFinite(lvl)) {
          this._focusLevel = Math.max(0, Math.min(25, lvl));
          this._simpleDcOverride = null;
          await refresh();
        }
        break;
      }

      case "reset-party-level": {
        const defaults = detectPartyDefaults();
        this._focusLevel = defaults.level;
        this._simpleDcOverride = null;
        this._dcAdjustment = 0;
        this._counteractYourRank = Math.max(1, Math.min(10, Math.ceil(Math.max(1, defaults.level) / 2)));
        this._counteractTargetRank = this._counteractYourRank;
        await refresh();
        break;
      }

      case "set-dc-adj": {
        const delta = Number(el.dataset.delta || 0);
        this._dcAdjustment = delta;
        await refresh();
        break;
      }

      case "set-simple-dc": {
        const rank = el.dataset.rank;
        const dc = Number(el.dataset.dc);
        if (!rank || !Number.isFinite(dc)) return;
        if (this._simpleDcOverride?.rank === rank) {
          this._simpleDcOverride = null;
        } else {
          this._simpleDcOverride = { rank, dc };
        }
        await refresh();
        break;
      }

      case "send-check-chat": {
        const dcState = this._computeQuickDcState();
        const skill = this._selectedCheckSkill || "perception";
        const skillLabel = QUICK_CHECK_SKILLS.find(s => s.slug === skill)?.label || skill;
        const traitsPart = this._secretCheck ? "|traits:secret" : "";
        const sourceNote = this._simpleDcOverride
          ? `${this._simpleDcOverride.rank} Simple DC`
          : `Level ${dcState.focusLevel} DC`;
        const adjNote = dcState.dcAdjustment !== 0 ? ` (${dcState.dcAdjustmentLabel} ${dcState.dcAdjustmentSigned})` : "";
        const checkEnricher = `@Check[type:${skill}|dc:${dcState.finalDc}${traitsPart}]`;
        const content = `
          <div class="pf2e-gs-chat-check">
            <div><strong>${foundry.utils.escapeHTML(skillLabel)} Check</strong></div>
            <div data-visibility="gm">${foundry.utils.escapeHTML(sourceNote + adjNote)}</div>
            <div style="margin-top:4px;">${checkEnricher}</div>
          </div>
        `;
        await ChatMessage.create({
          speaker: ChatMessage.getSpeaker({ alias: "PF2e GM Screen" }),
          content
        });
        ui.notifications?.info(`Posted ${skillLabel} (DC ${dcState.finalDc}) check prompt to Chat.`);
        break;
      }

      case "counteract-step": {
        const which = el.dataset.which;
        const delta = Number(el.dataset.delta || 0);
        if (which === "your") {
          this._counteractYourRank = Math.max(1, Math.min(10, this._counteractYourRank + delta));
        } else if (which === "target") {
          this._counteractTargetRank = Math.max(1, Math.min(10, this._counteractTargetRank + delta));
        }
        await refresh();
        break;
      }

      case "open-condition": {
        const slug = el.dataset.slug;
        const name = el.dataset.name || slug;
        await openOfficialConditionSheet(slug, name);
        break;
      }

      case "party-size-step": {
        const delta = Number(el.dataset.delta || 0);
        this._partySize = Math.max(1, Math.min(10, this._partySize + delta));
        await refresh();
        break;
      }

      case "enc-add": {
        const offset = Number(el.dataset.offset || 0);
        const isHazard = el.dataset.kind === "hazard";
        const row = CREATURE_XP_TABLE.find(c => c.offset === offset);
        if (!row) return;
        const xp = isHazard ? row.simpleHazardXp : row.creatureXp;
        const effLvl = this._focusLevel + offset;
        this._encounterEntries.push({
          id: foundry.utils.randomID(6),
          label: `${isHazard ? "Hazard" : "Creature"} Lv ${effLvl} (${offset >= 0 ? `+${offset}` : offset})`,
          xp,
          isHazard
        });
        await refresh();
        break;
      }

      case "enc-remove": {
        const id = el.dataset.id;
        this._encounterEntries = this._encounterEntries.filter(entry => entry.id !== id);
        await refresh();
        break;
      }

      case "enc-clear": {
        this._encounterEntries = [];
        await refresh();
        break;
      }
    }
  }

  _onClose(options) {
    if (this._onKeyDownBound) {
      (this._keyDownView || window).removeEventListener("keydown", this._onKeyDownBound);
      this._onKeyDownBound = null;
      this._keyDownView = null;
    }
    this._domCache = null;
    super._onClose?.(options);
  }
}
