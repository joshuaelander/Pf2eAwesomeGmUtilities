/**
 * PF2e Awesome GM Utilities - Character Completeness Checker UI & Sheet Integration
 *
 * Provides:
 *  1. `CharacterCheckerApp` (ApplicationV2): Full Party & Character Completeness Dashboard
 *     for GMs and players (players only see characters they own).
 *  2. `registerCharacterSheetCheckerIntegration`: Native parchment-styled inline guides on
 *     PF2e `CharacterSheetPF2e` tabs (Character, Skills, Spellcasting, Feats) including
 *     1-click Spellcasting Entry creation & slot sync for Primary Class, Dual Class, and
 *     Multiclass / Free Archetype spellcasting feats.
 */

import { MODULE_ID } from "../constants.js";
import { NON_BUILD_ITEM_TYPES, isCombatOnlyActorUpdate } from "./pf2e-helpers.js";
import {
  ABILITY_LABELS,
  CASTING_TYPE_LABELS,
  TRADITION_LABELS,
  acknowledgeCheckerIssue,
  addSingleSpellToEntry,
  analyzeCharacter,
  capitalize,
  clearCheckerOverrides,
  collectCandidateActors,
  collectCandidateActorsInfo,
  createOrSyncAllSpellcastingEntries,
  createSpellcastingEntry,
  getCheckerOverrides,
  normalizeSlug,
  postChecklistToChat,
  restoreCheckerIssue,
  sanitizeIssueId,
  saveCheckerOverrides,
  syncSpellcastingEntrySlots,
  warmDomainSpellCache
} from "./character-checker-engine.js";
import {
  buildLevelRoadmap,
  embedLiveFeatIntoSlot,
  extractActorAncestryTraits,
  isLevelPlannerEnabled,
  openCharacterSheetToTab,
  openNativeAttributeBuilder,
  openNativeBrowserForFeatSlot,
  openNativeBrowserForFormulas,
  openNativeLanguagesEditor
} from "./level-planner-engine.js";
import {
  openCoreBuildQuickPickerDialog,
  openFeatQuickPickerDialog
} from "./level-planner-app.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/* ------------------------------------------------------------------------- */
/* HELPERS                                                                   */
/* ------------------------------------------------------------------------- */

export function isCharacterCheckerEnabled() {
  try {
    return Boolean(game.settings?.get(MODULE_ID, "enableCharacterChecker"));
  } catch {
    return true;
  }
}

function isSheetGuidesEnabled() {
  if (!isCharacterCheckerEnabled()) return false;
  try {
    return Boolean(game.settings.get(MODULE_ID, "showCharacterSheetGuides"));
  } catch {
    return true;
  }
}

/** Counts spellcasting sources that have unacknowledged issues fixable via Sync All Spells. */
function countPendingSpellcastingFixes(sources, isAck) {
  return (sources || []).filter(s =>
    (!s.entryExists && !isAck(`spells:missing-entry:${s.key}`))
    || (s.entryExists && s.slotsOutdated && !isAck(`spells:slots-outdated:${s.key}`))
    || (s.entryExists && (s.hasMissingAutoSpells || s.needsFontPrepare) && !isAck((s.isFocus || s.castingType === "focus") ? `spells:focus-missing:${s.key}` : `spells:incomplete:${s.key}`))
  ).length;
}

/** Tracks actors with an in-flight spellcasting/dual-class mutation to prevent double-click races. */
const _activeActorMutations = new Set();

async function runLockedActorAction(actor, btn, fn) {
  if (!actor?.id || _activeActorMutations.has(actor.id)) return undefined;
  if (btn?.disabled) return undefined;
  _activeActorMutations.add(actor.id);
  if (btn) btn.disabled = true;
  try {
    return await fn();
  } finally {
    _activeActorMutations.delete(actor.id);
    if (btn?.isConnected) btn.disabled = false;
  }
}

async function executeCreateSpellEntry(actor, spec, traditionVal = "", { verb = "Created", prep = "on" } = {}) {
  const resOut = {};
  const created = await createSpellcastingEntry(actor, spec, {
    ...(traditionVal ? { tradition: traditionVal } : {}),
    resultOut: resOut
  });
  if (created) {
    const extras = [];
    if (resOut.addedSpells?.length) extras.push(`auto-added: ${resOut.addedSpells.join(", ")}`);
    if (resOut.preparedFont) extras.push(`prepared ${resOut.preparedFont.count}× R${resOut.preparedFont.rank} ${resOut.preparedFont.spellName}`);
    const spellNote = extras.length ? ` (${extras.join("; ")})` : "";
    ui.notifications?.info(`${verb} spellcasting entry "${created.name}" ${prep} ${actor.name}${spellNote}!`);
  }
  return created;
}

async function executeSyncSpellEntry(actor, entryId, spec, level, { notifyIfUnchanged = false } = {}) {
  const resOut = {};
  const ok = await syncSpellcastingEntrySlots(actor, entryId, spec, { includeAutoSpells: true, resultOut: resOut });
  if (ok) {
    const parts = [];
    if (resOut.slotsChanged) parts.push(`synced slots to Level ${level}`);
    if (resOut.addedSpells?.length) parts.push(`added ${resOut.addedSpells.join(", ")}`);
    if (resOut.preparedFont) parts.push(`prepared ${resOut.preparedFont.count}× R${resOut.preparedFont.rank} ${resOut.preparedFont.spellName}`);
    ui.notifications?.info(`${spec.matchedEntryName || spec.title}: ${parts.join(" & ") || "up to date"}!`);
  } else if (notifyIfUnchanged) {
    ui.notifications?.info(`"${spec.matchedEntryName || spec.title}" is already up to date.`);
  }
  return ok;
}

async function executeAddChoiceSpell(actor, entryId, uuid, rank, { notifyIfDuplicate = false } = {}) {
  const created = await addSingleSpellToEntry(actor, entryId, uuid, { rank });
  if (created) {
    ui.notifications?.info(`Added "${created.name}" to ${actor.name}'s spellcasting entry!`);
  } else if (notifyIfDuplicate) {
    ui.notifications?.info("That spell is already in this spellcasting entry.");
  }
  return created;
}

async function executeSyncAllSpells(actor, { includeActorName = true } = {}) {
  const res = await createOrSyncAllSpellcastingEntries(actor);
  const parts = [];
  if (res.created.length > 0) parts.push(`Created: ${res.created.join(", ")}`);
  if (res.synced.length > 0) parts.push(`Synced slots: ${res.synced.join(", ")}`);
  if (res.addedSpells?.length > 0) parts.push(`Auto-added spells: ${res.addedSpells.join(", ")}`);
  if (res.preparedFonts?.length > 0) parts.push(`Prepared Font: ${res.preparedFonts.join(", ")}`);
  if (res.skippedNeedsTradition.length > 0) {
    parts.push(`Choose tradition first for: ${res.skippedNeedsTradition.join(", ")}`);
  }
  const prefix = includeActorName ? `Spellcasting Sync (${actor.name})` : "Spellcasting";
  ui.notifications?.info(
    parts.length > 0
      ? `${prefix} | ${parts.join(" | ")}`
      : `All spellcasting entries on ${actor.name} are already up to date.`
  );
  return res;
}

function canAutoModifySpellcasting(actor) {
  if (!actor) return false;
  if (game.user?.isGM) return true;
  if (!actor.isOwner) return false;
  try {
    return Boolean(game.settings.get(MODULE_ID, "allowPlayerAutoSpellcasting"));
  } catch {
    return true;
  }
}

function getTraditionOptions(selected = "") {
  return Object.entries(TRADITION_LABELS).map(([value, label]) => ({
    value,
    label,
    selected: selected === value
  }));
}

/* ------------------------------------------------------------------------- */
/* 1. CHARACTER COMPLETENESS CHECKER DASHBOARD (ApplicationV2)               */
/* ------------------------------------------------------------------------- */

export class CharacterCheckerApp extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(options = {}) {
    super(options);
    this._selectedActorId = options.actorId || null;
    this._showAllWorldPCs = false;
    this._onOpenLevelPlanner = typeof options.onOpenLevelPlanner === "function" ? options.onOpenLevelPlanner : null;
    this._hookIds = [];
    this._refreshTimer = null;
    this._onKeyDownBound = null;
  }

  static DEFAULT_OPTIONS = {
    id: "pf2e-character-checker",
    tag: "div",
    classes: ["pf2e-gm-utility", "pf2e-cc-window"],
    window: {
      frame: true,
      title: "PF2E_AWESOME_GM.CharacterChecker.Title",
      icon: "fa-solid fa-clipboard-check",
      resizable: true,
      minimizable: true
    },
    position: {
      width: 940,
      height: 680
    }
  };

  static PARTS = {
    main: {
      template: `modules/${MODULE_ID}/templates/character-checker.hbs`,
      scrollable: [".pf2e-cc-scroll", ".pf2e-cc-roster-list"]
    }
  };

  render(options = {}, _legacyOptions = {}) {
    if (typeof options === "boolean") {
      options = { force: options };
    }
    return super.render(options, _legacyOptions);
  }

  toggle() {
    if (!isCharacterCheckerEnabled()) {
      if (game.user?.isGM) ui.notifications?.warn("Enable 'PF2e Character Checker' in Module Settings first.");
      return;
    }
    if (this.rendered) {
      this.close();
    } else {
      this.render({ force: true });
    }
  }

  openForActor(actorOrId) {
    if (!isCharacterCheckerEnabled()) {
      if (game.user?.isGM) ui.notifications?.warn("Enable 'PF2e Character Checker' in Module Settings first.");
      return;
    }
    const id = typeof actorOrId === "string" ? actorOrId : actorOrId?.id;
    if (id) {
      this._selectedActorId = id;
      const actor = game.actors?.get(id);
      if (actor && game.user?.isGM) {
        const list = collectCandidateActors(false);
        if (!list.some(a => a.id === id)) {
          this._showAllWorldPCs = true;
        }
      }
    }
    this.render({ force: true });
  }

  async _prepareContext(_options) {
    const isGM = Boolean(game.user?.isGM);
    const candInfo = collectCandidateActorsInfo(this._showAllWorldPCs);
    const actors = candInfo.actors;

    // Ensure selected actor is valid
    if (!this._selectedActorId || !actors.some(a => a.id === this._selectedActorId)) {
      this._selectedActorId = actors[0]?.id || null;
    }

    let roster = [];
    let selectedReport = null;
    let needsDomainWarm = false;

    const buildRoster = () => {
      roster = [];
      selectedReport = null;
      needsDomainWarm = false;
      for (const actor of actors) {
        const report = analyzeCharacter(actor);
        if (!report) continue;
        if (report.spellcasting?.hasDeferredDomain) needsDomainWarm = true;
        const isSelected = actor.id === this._selectedActorId;
        roster.push({
          id: actor.id,
          name: report.actorName,
          img: report.actorImg,
          level: report.level,
          classDisplay: report.classDisplay,
          status: report.status,
          statusLabel: report.statusLabel,
          isSelected
        });
        if (isSelected) selectedReport = report;
      }
    };

    buildRoster();
    if (needsDomainWarm) {
      await warmDomainSpellCache();
      buildRoster();
    }

    const selectedActor = this._selectedActorId ? game.actors?.get(this._selectedActorId) : null;
    const canModifySpells = canAutoModifySpellcasting(selectedActor);
    const canEditActor = Boolean(selectedActor && (isGM || selectedActor.isOwner));

    // Enrich spellcasting rows with template-friendly flags & dropdown options
    if (selectedReport) {
      selectedReport.spellcasting.sources = selectedReport.spellcasting.sources.map(src => {
        const isFocus = src.castingType === "focus";
        const autoCount = Number(src.missingAutoSpellsCount || 0);
        const needsFontPrep = Boolean(src.needsFontPrepare);
        const canSyncEntry = Boolean(src.entryExists && (src.slotsOutdated || autoCount > 0 || needsFontPrep));
        const canOpenSpellsTab = Boolean(
          canEditActor
          && src.entryExists
          && !src.isDivineFont
          && !src.slotsOutdated
          && src.status === "incomplete"
        );
        const slotVerb = src.slotIssueKind === "outdated" ? "Sync" : "Fix";
        let syncBtnLabel = `${slotVerb} Slots to Level ${selectedReport.level}`;
        if (src.slotsOutdated && needsFontPrep) {
          syncBtnLabel = `${slotVerb} & Prepare ${src.divineFontCount}× ${src.divineFontSpellName}`;
        } else if (src.slotsOutdated && autoCount > 0) {
          syncBtnLabel = `${slotVerb} Slots & Add ${autoCount} Spell${autoCount === 1 ? "" : "s"}`;
        } else if (!src.slotsOutdated && needsFontPrep) {
          syncBtnLabel = `Prepare ${src.divineFontCount}× ${src.divineFontSpellName}`;
        } else if (!src.slotsOutdated && autoCount > 0) {
          syncBtnLabel = isFocus
            ? `Add ${autoCount} Focus Spell${autoCount === 1 ? "" : "s"}`
            : `Add ${autoCount} Auto Spell${autoCount === 1 ? "" : "s"}`;
        }
        const createBtnLabel = src.isDivineFont && src.divineFontChoice
          ? `Add Entry & Prepare ${src.divineFontCount}× ${src.divineFontSpellName}`
          : (autoCount > 0
            ? `Add Entry + ${autoCount} Spell${autoCount === 1 ? "" : "s"}`
            : "Add Spellcasting Entry");

        const missingAutoSpellsDisplay = (src.missingAutoSpells || []).map(sp => ({
          ...sp,
          rankTag: sp.isFocus
            ? "Focus"
            : (sp.isCantrip ? "Cantrip" : `Rank ${sp.rank || 1}`)
        }));

        return {
          ...src,
          castingTypeLabel: src.flexible ? "Flexible" : (CASTING_TYPE_LABELS[src.castingType] || src.castingType),
          traditionLabel: TRADITION_LABELS[src.tradition] || "Choose Tradition",
          abilityLabel: ABILITY_LABELS[src.ability] || String(src.ability || "").toUpperCase(),
          isFocus,
          isMissing: !src.entryExists,
          isOutdated: Boolean(src.entryExists && src.slotsOutdated),
          canSyncEntry,
          canOpenSpellsTab,
          hasExistingActions: Boolean((canModifySpells && canSyncEntry) || canOpenSpellsTab),
          syncBtnLabel,
          createBtnLabel,
          missingAutoSpellsDisplay,
          hasCantrips: src.cantrips > 0,
          traditionOptions: getTraditionOptions(src.tradition || "arcane")
        };
      });

      const ackMap = selectedReport.overrides?.acknowledgedIssues || {};
      const isAck = (id) => Boolean(id && ackMap[sanitizeIssueId(id)]);

      const hasClass = Boolean(selectedActor?.class);
      const activeLoreAckId = selectedReport.skills.hasMissingBgLore ? "skills:missing-bg-lore" : "skills:missing-lore";
      selectedReport.skills.isTrainedMissing = hasClass && selectedReport.skills.trainedStatus === "missing" && !isAck("skills:missing-trained");
      selectedReport.skills.isIncreasesMissing = hasClass && selectedReport.skills.increasesStatus === "missing" && !isAck("skills:missing-increases");
      selectedReport.skills.isLoreMissing = selectedReport.skills.missingLoreCount > 0 && !isAck(activeLoreAckId);
      const hasUnackedOverCap = (selectedReport.skills.overCapSkills || []).some(s => !isAck(s.issueId));
      const hasUnackedExcessInc = hasClass && selectedReport.skills.excessIncreases > 0 && !isAck("skills:excess-increases");
      selectedReport.skills.isTrainedWarn = Boolean(selectedReport.skills.isTrainedMissing || selectedReport.skills.isLoreMissing);
      selectedReport.skills.isIncreasesWarn = Boolean(selectedReport.skills.isIncreasesMissing || hasUnackedExcessInc || hasUnackedOverCap);
      selectedReport.skills.knownLoresText = selectedReport.skills.knownLoreNames.join(", ");
      selectedReport.skills.missingBgLoresText = selectedReport.skills.missingBgLores.join(", ");
      selectedReport.skills.intModSigned = selectedReport.skills.intMod >= 0
        ? `+${selectedReport.skills.intMod}`
        : String(selectedReport.skills.intMod);

      const ov = selectedReport.overrides || {};
      let overrideBadgeCount = selectedReport.acknowledgedCount || 0;
      if (ov.bonusTrainedSkills) overrideBadgeCount++;
      if (ov.bonusSkillIncreases) overrideBadgeCount++;
      if (ov.bonusLores) overrideBadgeCount++;
      if (ov.bonusLanguages) overrideBadgeCount++;
      selectedReport.overrideBadgeCount = overrideBadgeCount;

      // Enrich Core Build items, Feat slots, Boosts, Languages & Formulas with lightweight action flags
      selectedReport.canEditActor = canEditActor;
      selectedReport.hasIncompleteSkills = Boolean(
        selectedReport.skills.isTrainedMissing
        || selectedReport.skills.isLoreMissing
        || selectedReport.skills.isIncreasesMissing
        || hasUnackedExcessInc
        || hasUnackedOverCap
      );
      selectedReport.hasIncompleteBoosts = Boolean(
        !selectedReport.attributes.manual
        && selectedReport.attributes.tiers.some(t => !t.complete)
      );
      selectedReport.canEditLanguages = Boolean(
        canEditActor
        && selectedReport.languages.expected > 0
        && !selectedReport.languages.complete
      );
      selectedReport.canBrowseFormulas = Boolean(
        canEditActor
        && selectedReport.formulas.expected > 0
        && !selectedReport.formulas.complete
      );

      const quickPickCoreKeys = new Set(["ancestry", "heritage", "background", "class", "deity"]);
      selectedReport.coreItems = selectedReport.coreItems.map(ci => ({
        ...ci,
        canQuickPick: Boolean(canEditActor && !ci.present && quickPickCoreKeys.has(ci.key)),
        isMissingDualClass: Boolean(canEditActor && !ci.present && ci.key === "dualClass")
      }));

      selectedReport.feats.groups = selectedReport.feats.groups.map(g => {
        const parsedFirst = Number(g.emptyLevels?.[0]);
        const firstEmptyLevel = Number.isFinite(parsedFirst) && parsedFirst > 0
          ? parsedFirst
          : selectedReport.level;
        const canQuickFill = Boolean(
          canEditActor
          && !g.complete
          && (g.emptyLevels?.length || 0) > 0
        );
        return {
          ...g,
          firstEmptyLevel,
          canQuickFill
        };
      });

      selectedReport.hasIssues = selectedReport.allIssues.length > 0;
      selectedReport.hasVariantBadges = selectedReport.activeVariantBadges.length > 0;
      selectedReport.hasReadinessNotes = selectedReport.readinessNotes.length > 0;
      selectedReport.canSyncDualClass = Boolean(
        selectedReport.feats.hasMissingDualFeatures
        && typeof game.pf2eAwesomeVariantRules?.syncSecondaryClassFeatures === "function"
        && canEditActor
      );
      selectedReport.canModifySpells = canModifySpells;
      selectedReport.hasActionableSpells = Boolean(
        canModifySpells && countPendingSpellcastingFixes(selectedReport.spellcasting.sources, isAck) > 0
      );
    }

    const partyHeading = isGM
      ? (this._showAllWorldPCs ? `All PCs (${candInfo.totalCount})` : `${candInfo.partyLabel} (${candInfo.partyCount})`)
      : "Characters";

    return {
      isGM,
      partyHeading,
      showAllWorldPCs: this._showAllWorldPCs,
      hasOtherWorldPCs: candInfo.hasOtherWorldPCs,
      otherWorldPcCount: candInfo.otherCount,
      levelPlannerEnabled: Boolean(isLevelPlannerEnabled() && this._onOpenLevelPlanner),
      roster,
      report: selectedReport,
      hasReport: Boolean(selectedReport)
    };
  }

  _scheduleRefresh() {
    if (!this.rendered) return;
    if (this._refreshTimer) clearTimeout(this._refreshTimer);
    this._refreshTimer = setTimeout(() => {
      this._refreshTimer = null;
      if (this.rendered) this.render({ force: false });
    }, 150);
  }

  _bindReactiveHooks() {
    if (this._hookIds.length > 0) return;
    const onActorChange = (actor, changes) => {
      if (actor?.type === "party" && game.user?.isGM) {
        this._scheduleRefresh();
        return;
      }
      if (actor?.type !== "character") return;
      if (!game.user?.isGM && !actor.isOwner) return;
      if (isCombatOnlyActorUpdate(changes)) return;
      this._scheduleRefresh();
    };
    const onActorListChange = (actor) => {
      if (actor?.type !== "character" && actor?.type !== "party") return;
      if (!game.user?.isGM && !actor.isOwner) return;
      this._scheduleRefresh();
    };
    const onItemChange = (item) => {
      const parent = item?.parent;
      if (parent?.type !== "character") return;
      if (!game.user?.isGM && !parent.isOwner) return;
      if (NON_BUILD_ITEM_TYPES.has(item.type)) return;
      this._scheduleRefresh();
    };
    this._hookIds.push(
      { hook: "updateActor", id: Hooks.on("updateActor", onActorChange) },
      { hook: "createActor", id: Hooks.on("createActor", onActorListChange) },
      { hook: "deleteActor", id: Hooks.on("deleteActor", onActorListChange) },
      { hook: "createItem", id: Hooks.on("createItem", onItemChange) },
      { hook: "updateItem", id: Hooks.on("updateItem", onItemChange) },
      { hook: "deleteItem", id: Hooks.on("deleteItem", onItemChange) }
    );
  }

  _unbindReactiveHooks() {
    for (const { hook, id } of this._hookIds) {
      try {
        Hooks.off(hook, id);
      } catch { /* ignore */ }
    }
    this._hookIds = [];
    if (this._refreshTimer) {
      clearTimeout(this._refreshTimer);
      this._refreshTimer = null;
    }
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    if (this._refreshTimer) {
      clearTimeout(this._refreshTimer);
      this._refreshTimer = null;
    }
    const root = this.element;
    if (!root) return;

    this._bindReactiveHooks();

    // Scope ALL DOM listeners strictly inside inner container so window header buttons work natively
    const container = root.querySelector(".pf2e-cc-container");
    if (!container) return;

    if (!this._onKeyDownBound) {
      this._onKeyDownBound = (e) => {
        if (e.key === "Escape" && this.rendered) {
          if (document.querySelector(".pf2e-lp-picker-dialog, .pf2e-cc-gm-adj-dialog")) return;
          e.preventDefault();
          this.close();
        }
      };
      window.addEventListener("keydown", this._onKeyDownBound);
    }

    container.querySelectorAll("[data-cc-action]").forEach(btn => {
      btn.addEventListener("click", async (e) => {
        e.preventDefault();
        e.stopPropagation();
        await this._handleAction(btn.dataset.ccAction, btn);
      });
    });

    const showAllCb = container.querySelector("#pf2e-cc-show-all");
    if (showAllCb) {
      showAllCb.addEventListener("change", (e) => {
        this._showAllWorldPCs = Boolean(e.target.checked);
        this.render({ force: false });
      });
    }
  }

  _resolveLiveFeatSlotContext(actor, groupId, slotLevel) {
    const levelNum = Math.max(1, Number(slotLevel || actor?.level || 1));
    const roadmap = buildLevelRoadmap(actor);
    const lvlRow = roadmap?.levels?.find(l => l.level === levelNum) || null;
    const curRow = roadmap?.levels?.find(l => l.level === Number(actor?.level || 1)) || null;
    const prereqState = lvlRow?.prereqState || curRow?.prereqState || null;

    let slot = lvlRow?.featSlots?.find(s => s.groupId === groupId) || null;
    if (!slot) {
      const group = actor?.feats?.get?.(groupId);
      const rawFilter = Array.isArray(group?.featFilter) ? group.featFilter : [];
      let category = "";
      if (groupId === "ancestry" || groupId === "ancestryparagon") category = "ancestry";
      else if (groupId === "skill") category = "skill";
      else if (groupId === "general") category = "general";
      else if (groupId === "class" || groupId === "dualclass" || groupId === "archetype") category = "class";
      else {
        const catToken = rawFilter.find(f => typeof f === "string" && f.startsWith("category-"));
        if (catToken) category = catToken.slice("category-".length);
      }

      const traits = (groupId === "ancestry" || groupId === "ancestryparagon")
        ? extractActorAncestryTraits(actor)
        : [];
      if (traits.length === 0) {
        for (const token of rawFilter) {
          if (typeof token === "string" && token.startsWith("traits-")) {
            const t = normalizeSlug(token.slice("traits-".length));
            if (t && !traits.includes(t)) traits.push(t);
          }
        }
      }
      if (traits.length === 0 && groupId === "class") {
        const clsSlug = normalizeSlug(actor?.class?.slug || actor?.class?.system?.slug || actor?.class?.name || "");
        if (clsSlug) traits.push(clsSlug);
      }

      const dedications = lvlRow?.featSlots?.find(s => Array.isArray(s.dedications) && s.dedications.length > 0)?.dedications
        || curRow?.featSlots?.find(s => Array.isArray(s.dedications) && s.dedications.length > 0)?.dedications
        || [];

      const groupLabel = (group?.label ? (game.i18n?.localize?.(group.label) || group.label) : "") || capitalize(groupId);
      slot = {
        slotKey: `${groupId}-${levelNum}`,
        groupId,
        groupLabel,
        category,
        traits,
        dedications,
        level: levelNum,
        isFuture: false,
        filled: false,
        feat: null
      };
    }

    return { slot, levelNum, prereqState };
  }

  async _handleAction(action, btn) {
    const actor = this._selectedActorId ? game.actors?.get(this._selectedActorId) : null;
    const canEdit = Boolean(actor && (game.user?.isGM || actor.isOwner));

    switch (action) {
      case "select-actor": {
        const actorId = btn.dataset.actorId;
        if (actorId && actorId !== this._selectedActorId) {
          this._selectedActorId = actorId;
          this.render({ force: false });
        }
        break;
      }

      case "refresh": {
        if (this._refreshTimer) {
          clearTimeout(this._refreshTimer);
          this._refreshTimer = null;
        }
        const refreshed = collectCandidateActorsInfo(this._showAllWorldPCs);
        await this.render({ force: true });
        ui.notifications?.info(`Refreshed PF2e Character Checker (${refreshed.actors.length} character${refreshed.actors.length === 1 ? "" : "s"}).`);
        break;
      }

      case "open-sheet":
        if (actor?.sheet) actor.sheet.render({ force: true });
        break;

      case "open-character-tab":
        if (actor) await openCharacterSheetToTab(actor, "character");
        break;

      case "open-skills-tab":
        if (actor) await openCharacterSheetToTab(actor, "proficiencies");
        break;

      case "open-attribute-builder":
        if (actor && canEdit) await openNativeAttributeBuilder(actor);
        break;

      case "edit-languages":
        if (actor && canEdit) await openNativeLanguagesEditor(actor);
        break;

      case "browse-formulas":
        if (actor && canEdit) {
          const rep = analyzeCharacter(actor);
          await openNativeBrowserForFormulas({
            maxLevel: Math.max(1, Number(actor.level ?? 1)),
            alchemicalOnly: Boolean(rep?.formulas?.hasAlchemicalFormulas)
          });
        }
        break;

      case "open-spells-tab":
        if (actor) await openCharacterSheetToTab(actor, "spellcasting");
        break;

      case "pick-core-item": {
        if (!actor || !canEdit) return;
        const itemKey = btn.dataset.itemKey;
        if (!itemKey) return;
        openCoreBuildQuickPickerDialog(actor, itemKey, {
          onDone: () => this.render({ force: false })
        });
        break;
      }

      case "pick-live-feat": {
        if (!actor || !canEdit) return;
        const groupId = btn.dataset.groupId;
        const slotLevel = Number(btn.dataset.level || actor.level || 1);
        if (!groupId) return;
        const { slot, levelNum, prereqState } = this._resolveLiveFeatSlotContext(actor, groupId, slotLevel);
        openFeatQuickPickerDialog(actor, levelNum, slot, {
          prereqState,
          onSelectFeat: async (chosen, { dialog }) => {
            dialog.close();
            const created = await embedLiveFeatIntoSlot(actor, groupId, levelNum, chosen.uuid);
            if (created) {
              ui.notifications?.info(`Added "${created.name}" to ${actor.name} (${slot.groupLabel}, Lv ${levelNum})!`);
              this.render({ force: false });
            }
          }
        });
        break;
      }

      case "browse-live-feat": {
        if (!actor || !canEdit) return;
        const groupId = btn.dataset.groupId;
        const slotLevel = Number(btn.dataset.level || actor.level || 1);
        if (!groupId) return;
        const { slot } = this._resolveLiveFeatSlotContext(actor, groupId, slotLevel);
        await openNativeBrowserForFeatSlot(slot);
        break;
      }

      case "open-level-planner":
        if (actor && this._onOpenLevelPlanner) {
          this._onOpenLevelPlanner(actor);
        }
        break;

      case "whisper-player":
        if (!actor || !game.user?.isGM) return;
        await postChecklistToChat(actor, { whisperToOwners: true });
        ui.notifications?.info(`Sent character completeness checklist whisper for ${actor.name}.`);
        break;

      case "post-chat":
        if (!actor) return;
        await postChecklistToChat(actor, { whisperToOwners: false });
        ui.notifications?.info(`Posted character completeness checklist for ${actor.name} to chat.`);
        break;

      case "gm-adjustments":
        if (!actor || !game.user?.isGM) return;
        await this._openGmAdjustmentsDialog(actor);
        break;

      case "acknowledge-issue": {
        if (!actor || !game.user?.isGM) return;
        const issueId = btn.dataset.issueId;
        if (!issueId) return;
        const ok = await acknowledgeCheckerIssue(actor, issueId);
        if (ok) {
          ui.notifications?.info(`Accepted item for ${actor.name}.`);
          this.render({ force: false });
        }
        break;
      }

      case "restore-issue": {
        if (!actor || !game.user?.isGM) return;
        const issueId = btn.dataset.issueId;
        if (!issueId) return;
        const ok = await restoreCheckerIssue(actor, issueId);
        if (ok) {
          ui.notifications?.info(`Restored item to ${actor.name}'s checklist.`);
          this.render({ force: false });
        }
        break;
      }

      case "sync-dual-class": {
        if (!actor || !canEdit || typeof game.pf2eAwesomeVariantRules?.syncSecondaryClassFeatures !== "function") return;
        await runLockedActorAction(actor, btn, async () => {
          await game.pf2eAwesomeVariantRules.syncSecondaryClassFeatures(actor, { refreshSource: true, notify: true });
          actor.reset();
          this.render({ force: false });
        });
        break;
      }

      case "create-spell-entry": {
        if (!actor || !canAutoModifySpellcasting(actor)) {
          ui.notifications?.warn("You do not have permission to auto-create spellcasting entries on this character.");
          return;
        }
        await runLockedActorAction(actor, btn, async () => {
          const report = analyzeCharacter(actor);
          const spec = report?.spellcasting?.sources?.find(s => s.key === btn.dataset.sourceKey);
          if (!spec || spec.entryExists) return;

          const tradVal = btn.closest(".pf2e-cc-spell-card")?.querySelector(".pf2e-cc-trad-select")?.value || "";
          if (await executeCreateSpellEntry(actor, spec, tradVal)) {
            this.render({ force: false });
          }
        });
        break;
      }

      case "sync-spell-entry": {
        if (!actor || !canAutoModifySpellcasting(actor)) return;
        const entryId = btn.dataset.entryId;
        if (!entryId) return;
        await runLockedActorAction(actor, btn, async () => {
          const report = analyzeCharacter(actor);
          const spec = report?.spellcasting?.sources?.find(s => s.key === btn.dataset.sourceKey);
          if (!spec) return;

          if (await executeSyncSpellEntry(actor, entryId, spec, report.level, { notifyIfUnchanged: true })) {
            this.render({ force: false });
          }
        });
        break;
      }

      case "add-choice-spell": {
        if (!actor || !canAutoModifySpellcasting(actor)) return;
        const entryId = btn.dataset.entryId;
        const uuid = btn.dataset.uuid;
        const rank = btn.dataset.rank ? Number(btn.dataset.rank) : null;
        if (!entryId || !uuid) return;

        await runLockedActorAction(actor, btn, async () => {
          if (await executeAddChoiceSpell(actor, entryId, uuid, rank, { notifyIfDuplicate: true })) {
            this.render({ force: false });
          }
        });
        break;
      }

      case "sync-all-spells": {
        if (!actor || !canAutoModifySpellcasting(actor)) return;
        await runLockedActorAction(actor, btn, async () => {
          await executeSyncAllSpells(actor, { includeActorName: true });
          this.render({ force: false });
        });
        break;
      }
    }
  }

  async _openGmAdjustmentsDialog(actor) {
    if (!actor || !game.user?.isGM) return;
    const esc = foundry.utils.escapeHTML;
    const ov = getCheckerOverrides(actor);
    const ackCount = Object.keys(ov.acknowledgedIssues || {}).length;
    const hasAnySaved = Boolean(
      ov.bonusTrainedSkills
      || ov.bonusSkillIncreases
      || ov.bonusLores
      || ov.bonusLanguages
      || ov.note
      || ackCount > 0
    );

    const content = `
      <div class="pf2e-cc-gm-adj-form">
        <p class="pf2e-cc-gm-adj-intro">
          Adjust expected totals for <strong>${esc(actor.name)}</strong> when granting GM rewards, campaign boons, or homebrew bonuses.
        </p>

        <div class="pf2e-cc-gm-adj-grid">
          <label class="pf2e-cc-gm-adj-field">
            <span>Bonus Trained Skills</span>
            <input type="number" name="bonusTrainedSkills" min="-10" max="20" step="1" value="${ov.bonusTrainedSkills}" />
            <small>Adds to expected trained skills (e.g. +1 quest reward).</small>
          </label>

          <label class="pf2e-cc-gm-adj-field">
            <span>Bonus Skill Increases (E/M/L)</span>
            <input type="number" name="bonusSkillIncreases" min="-10" max="20" step="1" value="${ov.bonusSkillIncreases}" />
            <small>Adds extra E/M/L skill increases beyond class/archetype.</small>
          </label>

          <label class="pf2e-cc-gm-adj-field">
            <span>Bonus Lore Skills</span>
            <input type="number" name="bonusLores" min="0" max="20" step="1" value="${ov.bonusLores}" />
            <small>Extra GM-gifted Lores so they don't eat into core trained picks.</small>
          </label>

          <label class="pf2e-cc-gm-adj-field">
            <span>Bonus Languages</span>
            <input type="number" name="bonusLanguages" min="-10" max="20" step="1" value="${ov.bonusLanguages}" />
            <small>Extra languages granted by campaign or GM reward.</small>
          </label>
        </div>

        <label class="pf2e-cc-gm-adj-field pf2e-cc-gm-adj-full">
          <span>GM Note (Optional)</span>
          <input type="text" name="note" maxlength="240" value="${esc(ov.note)}" placeholder="e.g., Awarded Otari Lore &amp; +1 Diplomacy increase in Ch. 2" />
        </label>

        ${ackCount > 0 ? `
          <div class="pf2e-cc-gm-adj-hint">
            <i class="fa-solid fa-check-double"></i>
            <span>${ackCount} checklist item${ackCount === 1 ? "" : "s"} currently accepted on this character. Click <strong>Reset All</strong> below to clear both bonuses and accepted items.</span>
          </div>
        ` : ""}
      </div>
    `;

    const buttons = [
      {
        action: "save",
        label: "Save Adjustments",
        icon: "fa-solid fa-check",
        default: true,
        callback: (event, button, dialog) => {
          const root = button?.form || dialog?.element || event?.target?.closest?.(".application");
          const getVal = (name) => root?.querySelector?.(`[name="${name}"]`)?.value ?? "";
          return {
            action: "save",
            patch: {
              bonusTrainedSkills: Number(getVal("bonusTrainedSkills") || 0),
              bonusSkillIncreases: Number(getVal("bonusSkillIncreases") || 0),
              bonusLores: Number(getVal("bonusLores") || 0),
              bonusLanguages: Number(getVal("bonusLanguages") || 0),
              note: String(getVal("note") || "").trim()
            }
          };
        }
      },
      ...(hasAnySaved ? [{
        action: "reset",
        label: "Reset All",
        icon: "fa-solid fa-rotate-left",
        callback: () => ({ action: "reset" })
      }] : []),
      {
        action: "cancel",
        label: "Cancel",
        icon: "fa-solid fa-xmark",
        callback: () => null
      }
    ];

    const res = await foundry.applications.api.DialogV2.wait({
      window: {
        title: `GM Adjustments — ${actor.name}`,
        icon: "fa-solid fa-scale-balanced"
      },
      classes: ["pf2e-gm-utility", "pf2e-gm-utility-dialog", "pf2e-cc-gm-adj-dialog"],
      position: { width: 470 },
      content,
      buttons,
      rejectClose: false
    });

    if (!res || typeof res !== "object") return;
    if (res.action === "reset") {
      await clearCheckerOverrides(actor);
      ui.notifications?.info(`Cleared all GM adjustments & accepted items for ${actor.name}.`);
      this.render({ force: false });
    } else if (res.action === "save") {
      await saveCheckerOverrides(actor, res.patch);
      ui.notifications?.info(`Saved GM adjustments for ${actor.name}.`);
      this.render({ force: false });
    }
  }

  _onClose(options) {
    this._unbindReactiveHooks();
    if (this._onKeyDownBound) {
      window.removeEventListener("keydown", this._onKeyDownBound);
      this._onKeyDownBound = null;
    }
    super._onClose?.(options);
  }
}

/* ------------------------------------------------------------------------- */
/* 2. CHARACTER SHEET INLINE GUIDES (PF2e Parchment Aesthetic)               */
/* ------------------------------------------------------------------------- */

/** Tracks which character sheets currently have collapsible inline tab guides expanded */
const expandedSkillsGuideActors = new Set();
const expandedSpellGuideActors = new Set();
const expandedFormulaGuideActors = new Set();
const pendingDomainWarmSheets = new WeakSet();

/**
 * Registers the `renderCharacterSheetPF2e` hook that injects helpful, unified
 * completeness guides directly onto the Character, Skills, Spellcasting, Feats,
 * and Crafting tabs, plus an optional `Planner` button when `enableLevelPlanner` is ON.
 *
 * @param {(actor: Actor) => void} onOpenCheckerForActor
 * @param {(actor: Actor) => void} [onOpenLevelPlannerForActor]
 */
let _sheetCheckerRegistered = false;

export function registerCharacterSheetCheckerIntegration(onOpenCheckerForActor, onOpenLevelPlannerForActor = null) {
  if (_sheetCheckerRegistered) return;
  _sheetCheckerRegistered = true;
  Hooks.on("renderCharacterSheetPF2e", (sheet, html) => {
    const guidesEnabled = isSheetGuidesEnabled();
    const plannerEnabled = isLevelPlannerEnabled() && typeof onOpenLevelPlannerForActor === "function";
    if (!guidesEnabled && !plannerEnabled) return;

    const actor = sheet?.actor ?? sheet?.document;
    if (!actor || actor.type !== "character") return;

    // Only show build guides / planner to GM or character owners (not observer/limited party members)
    if (!game.user?.isGM && !actor.isOwner) return;

    const root = html instanceof HTMLElement ? html : (html?.[0] ?? sheet?.element);
    if (!root || typeof root.querySelector !== "function") return;

    const plannerBtnHtml = plannerEnabled
      ? `<button type="button" class="pf2e-cc-sheet-btn is-primary" data-lp-open="1" title="Open PF2e Level Planner">Planner</button>`
      : "";
    const checklistBtnHtml = isCharacterCheckerEnabled()
      ? `<button type="button" class="pf2e-cc-sheet-btn" data-cc-open="1" title="Open PF2e Character Checker">Checklist</button>`
      : "";

    const bindCommonStripButtons = (el) => {
      el.querySelector('[data-lp-open="1"]')?.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        onOpenLevelPlannerForActor?.(actor);
      });
      el.querySelector('[data-cc-open="1"]')?.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        onOpenCheckerForActor?.(actor);
      });
    };

    const bindCollapsibleStrip = (panel, expandedSet) => {
      const toggle = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const nowCollapsed = panel.classList.toggle("is-collapsed");
        if (nowCollapsed) expandedSet.delete(actor.id);
        else expandedSet.add(actor.id);
        const toggleBtn = panel.querySelector('[data-cc-toggle-label="1"]');
        if (toggleBtn) toggleBtn.textContent = nowCollapsed ? "Details" : "Hide";
      };
      panel.querySelectorAll('[data-cc-toggle-details="1"]').forEach(el => {
        el.addEventListener("click", toggle);
      });
    };

    // Lightweight fast path: if Completeness Guides are OFF but Level Planner is ON,
    // inject ONLY a minimal 1-line Planner strip on the Character tab (zero analysis).
    if (!guidesEnabled) {
      const charTabOnly = root.querySelector('.tab[data-tab="character"]');
      if (charTabOnly && !charTabOnly.querySelector(".pf2e-cc-sheet-char-bar")) {
        const bar = document.createElement("div");
        bar.className = "pf2e-cc-sheet-banner pf2e-cc-sheet-char-bar status-complete";
        bar.innerHTML = `
          <div class="pf2e-cc-sheet-banner-main">
            <div class="pf2e-cc-sheet-banner-text"><strong>Build Planner:</strong> Plan Levels 1&ndash;20 and apply guided level-ups.</div>
          </div>
          <div class="pf2e-cc-sheet-header-btns">
            ${plannerBtnHtml}
          </div>
        `;
        bindCommonStripButtons(bar);
        charTabOnly.prepend(bar);
      }
      return;
    }

    const report = analyzeCharacter(actor);
    if (!report) return;

    const esc = foundry.utils.escapeHTML;
    const isEditable = (sheet.isEditable ?? actor.isOwner) && canAutoModifySpellcasting(actor);
    const ackMap = report.overrides?.acknowledgedIssues || {};
    const isAck = (id) => Boolean(id && ackMap[sanitizeIssueId(id)]);

    // ---------------------------------------------------------------------
    // A. Character Tab: Compact Build Completeness Strip
    // ---------------------------------------------------------------------
    const charTab = root.querySelector('.tab[data-tab="character"]');
    if (charTab && !charTab.querySelector(".pf2e-cc-sheet-char-bar")) {
      const bar = document.createElement("div");
      const charStatusCls = report.actionableMissingCount > 0 ? "critical" : report.status;
      bar.className = `pf2e-cc-sheet-banner pf2e-cc-sheet-char-bar status-${charStatusCls}`;

      const topMissing = report.allIssues
        .filter(i => i.severity === "critical" || i.severity === "warning")
        .slice(0, 3)
        .map(i => i.title)
        .join(" · ");

      const summaryHtml = report.actionableMissingCount > 0
        ? `<strong>Build Check (${report.completenessPct}%):</strong> <span class="pf2e-cc-sheet-missing-list">${esc(topMissing)}${report.actionableMissingCount > 3 ? ` (+${report.actionableMissingCount - 3} more)` : ""}</span>`
        : `<strong>Build Check (${report.completenessPct}%):</strong> <span class="pf2e-cc-sheet-ok-text">Complete for Lv ${report.level}${report.acknowledgedCount > 0 ? ` (${report.acknowledgedCount} accepted)` : ""}</span>`;

      bar.innerHTML = `
        <div class="pf2e-cc-sheet-banner-main">
          <div class="pf2e-cc-sheet-banner-text">${summaryHtml}</div>
        </div>
        <div class="pf2e-cc-sheet-header-btns">
          ${plannerBtnHtml}
          ${checklistBtnHtml}
        </div>
      `;

      bindCommonStripButtons(bar);
      charTab.prepend(bar);
    }

    // Helper: compact consecutive level runs ("1, 2, 3, 4, 5" -> "1–5") for tidy inline strips
    const formatCompactLevels = (levelsArr, fallbackText = "") => {
      if (!Array.isArray(levelsArr) || levelsArr.length === 0) return fallbackText;
      if (levelsArr.some(v => !Number.isFinite(Number(v)))) return fallbackText;
      const sorted = [...new Set(levelsArr.map(Number))].sort((a, b) => a - b);
      if (sorted.length === 0) return fallbackText;
      const ranges = [];
      let start = sorted[0];
      let prev = sorted[0];
      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i] === prev + 1) {
          prev = sorted[i];
        } else {
          ranges.push(prev - start >= 2 ? `${start}–${prev}` : (prev > start ? `${start}, ${prev}` : `${start}`));
          start = prev = sorted[i];
        }
      }
      ranges.push(prev - start >= 2 ? `${start}–${prev}` : (prev > start ? `${start}, ${prev}` : `${start}`));
      return ranges.join(", ");
    };

    // ---------------------------------------------------------------------
    // B. Skills / Proficiencies Tab: Collapsible Unified Skills Check Strip
    // ---------------------------------------------------------------------
    const skillsTab = root.querySelector('.tab[data-tab="proficiencies"], .tab[data-tab="skills"]');
    if (skillsTab && !skillsTab.querySelector(".pf2e-cc-sheet-skills-bar")) {
      const sk = report.skills;
      const lang = report.languages;
      const isExpanded = expandedSkillsGuideActors.has(actor.id);

      const hasClass = Boolean(actor.class);
      const unackedMissingTrained = hasClass && sk.missingTrained > 0 && !isAck("skills:missing-trained");
      const unackedMissingInc = hasClass && sk.missingIncreases > 0 && !isAck("skills:missing-increases");
      const unackedMissingBgLore = sk.hasMissingBgLore && !isAck("skills:missing-bg-lore");
      const unackedMissingLore = !sk.hasMissingBgLore && sk.missingLoreCount > 0 && !isAck("skills:missing-lore");
      const unackedMissingLang = lang.expected > 0 && lang.missing > 0 && !isAck("languages:missing");
      const unackedOverCap = (sk.overCapSkills || []).filter(s => !isAck(s.issueId));
      const unackedExcessInc = hasClass && sk.excessIncreases > 0 && !isAck("skills:excess-increases");

      const hasMissing = unackedMissingTrained || unackedMissingInc || unackedMissingBgLore || unackedMissingLore || unackedMissingLang;
      const hasSoftWarn = unackedOverCap.length > 0 || unackedExcessInc;
      const statusCls = hasMissing ? "critical" : (hasSoftWarn ? "warning" : "complete");

      const bar = document.createElement("div");
      bar.className = `pf2e-cc-sheet-banner pf2e-cc-sheet-collapsible pf2e-cc-sheet-skills-bar status-${statusCls} ${isExpanded ? "" : "is-collapsed"}`;

      const missingParts = [];
      const okParts = [];

      if (unackedMissingTrained) {
        missingParts.push(`Missing ${sk.missingTrained} Trained (${sk.currentTrained}/${sk.expectedTrained})`);
      } else {
        okParts.push(`Trained ${sk.currentTrained}/${sk.expectedTrained}`);
      }

      if (unackedMissingInc) {
        missingParts.push(`Missing ${sk.missingIncreases} Increase${sk.missingIncreases === 1 ? "" : "s"} (${sk.spentIncreases}/${sk.expectedIncreases})`);
      } else {
        okParts.push(`Increases ${sk.spentIncreases}/${sk.expectedIncreases}`);
      }

      if (unackedMissingBgLore) {
        if (sk.missingBgLores.length > 0) {
          missingParts.push(`Missing BG Lore: ${sk.missingBgLores.join(", ")}`);
        } else {
          missingParts.push(`Missing BG Lore (${sk.loreCount}/${sk.bgLoreCount})`);
        }
      } else if (unackedMissingLore) {
        missingParts.push(`Missing ${sk.missingLoreCount} Lore (${sk.loreCount}/${sk.expectedMinLores})`);
      } else if (sk.expectedMinLores > 0 || sk.loreCount > 0) {
        okParts.push(`Lore ${sk.loreCount}${sk.expectedMinLores > 0 ? `/${sk.expectedMinLores}` : ""}`);
      }

      if (lang.expected > 0) {
        if (unackedMissingLang) {
          missingParts.push(`Missing ${lang.missing} Language${lang.missing === 1 ? "" : "s"} (${lang.current}/${lang.expected})`);
        } else {
          okParts.push(`Languages ${lang.current}/${lang.expected}`);
        }
      }

      const warnParts = [];
      if (unackedOverCap.length > 0) {
        warnParts.push(`Above Lv cap: ${unackedOverCap.map(s => `${s.label} (${s.rankLabel} Lv ${s.requiredLevel}+)`).join(", ")}`);
      }
      if (unackedExcessInc) {
        warnParts.push(`${sk.excessIncreases} extra increase${sk.excessIncreases === 1 ? "" : "s"} spent`);
      }

      // Header stays ultra-clean 1-line when complete, or shows only actionable missing/warn items when incomplete
      const headerSegments = [];
      if (missingParts.length > 0) {
        headerSegments.push(`<span class="pf2e-cc-sheet-missing-list">${esc(missingParts.join(" · "))}</span>`);
      }
      if (warnParts.length > 0) {
        headerSegments.push(`<span class="pf2e-cc-sheet-warn-text">${esc(warnParts.join(" · "))}</span>`);
      }
      if (headerSegments.length === 0) {
        headerSegments.push(`<span class="pf2e-cc-sheet-ok-text">Complete</span>`);
      }

      const detailSegments = [];
      if (missingParts.length > 0) detailSegments.push(`<span class="pf2e-cc-sheet-missing-list">${esc(missingParts.join(" · "))}</span>`);
      if (warnParts.length > 0) detailSegments.push(`<span class="pf2e-cc-sheet-warn-text">${esc(warnParts.join(" · "))}</span>`);
      if (okParts.length > 0) detailSegments.push(`<span class="pf2e-cc-sheet-ok-text">${esc(okParts.join(" · "))}</span>`);

      const compactIncLevels = formatCompactLevels(sk.unlockedIncreaseLevels, sk.increaseLevelsText);
      const incSuffix = [
        sk.isFastProgression ? "(Fast Progression)" : "",
        sk.increaseBonusText ? `[${sk.increaseBonusText}]` : ""
      ].filter(Boolean).join(" ");

      const extraSublines = [];
      if (sk.hasAutoSkillUpgrades) {
        extraSublines.push(`<div class="pf2e-cc-sheet-subline is-muted"><strong>Auto-Upgraded:</strong> ${esc(sk.autoSkillUpgradesText)}</div>`);
      }
      if (report.hasGmBonuses) {
        const gmTxt = [report.gmBonusesSummary, report.overrides?.note ? `"${report.overrides.note}"` : ""].filter(Boolean).join(" — ");
        extraSublines.push(`<div class="pf2e-cc-sheet-subline pf2e-cc-sheet-auto-line"><strong>GM Bonuses:</strong> ${esc(gmTxt)}</div>`);
      }

      bar.innerHTML = `
        <div class="pf2e-cc-sheet-collapsible-head">
          <div class="pf2e-cc-sheet-banner-text pf2e-cc-sheet-title-toggle" data-cc-toggle-details="1" title="Click to show or hide skills breakdown">
            <strong>Skills Check:</strong> ${headerSegments.join(' <span class="pf2e-cc-sheet-sep">·</span> ')}
          </div>
          <div class="pf2e-cc-sheet-header-btns">
            <button type="button" class="pf2e-cc-sheet-btn" data-cc-toggle-details="1" data-cc-toggle-label="1" title="Expand or collapse skill counts and progression details">
              ${isExpanded ? "Hide" : "Details"}
            </button>
            ${plannerBtnHtml}
            ${checklistBtnHtml}
          </div>
        </div>
        <div class="pf2e-cc-sheet-collapsible-body">
          <div class="pf2e-cc-sheet-detail-card">
            <div class="pf2e-cc-sheet-subline">${detailSegments.join(' <span class="pf2e-cc-sheet-sep">·</span> ')}</div>
            <div class="pf2e-cc-sheet-subline is-muted">
              ${esc(sk.formulaText)} · Increases at Lv ${esc(compactIncLevels)}${incSuffix ? ` ${esc(incSuffix)}` : ""}
            </div>
            ${extraSublines.join("")}
          </div>
        </div>
      `;

      bindCollapsibleStrip(bar, expandedSkillsGuideActors);
      bindCommonStripButtons(bar);

      // Place cleanly after Dual Class's existing note if present, otherwise at top of Skills tab
      const existingDcNote = skillsTab.querySelector(".pf2e-avr-dc-skills-note");
      if (existingDcNote) {
        existingDcNote.insertAdjacentElement("afterend", bar);
      } else {
        skillsTab.prepend(bar);
      }
    }

    // ---------------------------------------------------------------------
    // C. Spellcasting Tab: Unified Collapsible Spellcasting Check Strip
    // ---------------------------------------------------------------------
    const spellTab = root.querySelector('.tab[data-tab="spellcasting"]');
    if (report.spellcasting.hasDeferredDomain && !pendingDomainWarmSheets.has(sheet)) {
      pendingDomainWarmSheets.add(sheet);
      warmDomainSpellCache().then(() => {
        if (sheet.rendered) sheet.render({ force: false });
      }).catch(() => {});
    }
    if (spellTab && report.spellcasting.hasExpectedSources && !spellTab.querySelector(".pf2e-cc-sheet-spells-bar")) {
      const sp = report.spellcasting;
      const isExpanded = expandedSpellGuideActors.has(actor.id);
      const totalSources = sp.sources.length;
      const unackedMissingSources = sp.sources.filter(s => !s.entryExists && !isAck(`spells:missing-entry:${s.key}`));
      const unackedOutdatedSources = sp.sources.filter(s => s.entryExists && s.slotsOutdated && !isAck(`spells:slots-outdated:${s.key}`));
      const incompleteSources = sp.sources.filter(s =>
        s.entryExists
        && s.status === "incomplete"
        && !isAck(s.isFocus ? `spells:focus-missing:${s.key}` : `spells:incomplete:${s.key}`)
      );
      const readyCount = totalSources - unackedMissingSources.length - unackedOutdatedSources.length - incompleteSources.length;

      const hasCritical = unackedMissingSources.length > 0;
      const statusCls = hasCritical
        ? "critical"
        : (unackedOutdatedSources.length > 0 ? "warning" : (incompleteSources.length > 0 ? "info" : "complete"));
      const pendingSpellFixes = countPendingSpellcastingFixes(sp.sources, isAck);

      const panel = document.createElement("div");
      panel.className = `pf2e-cc-sheet-banner pf2e-cc-sheet-collapsible pf2e-cc-sheet-spells-bar status-${statusCls} ${isExpanded ? "" : "is-collapsed"}`;

      const headerSegments = [];
      if (unackedMissingSources.length > 0) {
        headerSegments.push(`<span class="pf2e-cc-sheet-missing-list">${unackedMissingSources.length} Missing ${unackedMissingSources.length === 1 ? "Entry" : "Entries"}</span>`);
      }
      if (unackedOutdatedSources.length > 0) {
        const allOutdated = unackedOutdatedSources.every(s => s.slotIssueKind === "outdated");
        const allExcess = unackedOutdatedSources.every(s => s.slotIssueKind === "excess");
        const allCantripsOnly = allExcess && unackedOutdatedSources.every(s => s.onlyCantripSlotDiff);
        const slotSummaryLabel = allOutdated
          ? "Outdated Slots"
          : (allCantripsOnly ? "Too Many Cantrip Slots" : (allExcess ? "Too Many Slots" : "Misconfigured Slots"));
        headerSegments.push(`<span class="pf2e-cc-sheet-warn-text">${unackedOutdatedSources.length} ${slotSummaryLabel}</span>`);
      }
      if (incompleteSources.length > 0) {
        const incompleteSummary = incompleteSources
          .map(s => `${s.title} (${s.spellsMissingNote || "Needs Spells"})`)
          .join(" · ");
        headerSegments.push(`<span class="pf2e-cc-sheet-auto-line">${readyCount}/${totalSources} Ready — ${esc(incompleteSummary)}</span>`);
      } else if (unackedMissingSources.length === 0 && unackedOutdatedSources.length === 0) {
        headerSegments.push(`<span class="pf2e-cc-sheet-ok-text">${readyCount}/${totalSources} Ready</span>`);
      }

      const rowsHtml = sp.sources.map(src => {
        const tradLabel = TRADITION_LABELS[src.tradition] || "Select Tradition";
        const typeLabel = src.flexible ? "Flexible" : (CASTING_TYPE_LABELS[src.castingType] || src.castingType);
        const abilLabel = ABILITY_LABELS[src.ability] || String(src.ability || "").toUpperCase();

        let actionHtml = "";
        const autoCount = Number(src.missingAutoSpellsCount || 0);
        const needsFontPrep = Boolean(src.needsFontPrepare);
        if (!src.entryExists && isEditable) {
          const tradSelectHtml = src.traditionMissing ? `
            <select class="pf2e-cc-sheet-select pf2e-cc-sheet-trad" title="Choose Spellcasting Tradition">
              ${Object.entries(TRADITION_LABELS).map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}
            </select>
          ` : "";
          const createLbl = src.isDivineFont && src.divineFontChoice
            ? `+ Font (${src.divineFontCount}× ${src.divineFontSpellName})`
            : (autoCount > 0 ? `+ Entry (+${autoCount})` : "+ Add Entry");
          actionHtml = `
            <div class="pf2e-cc-sheet-row-actions">
              ${tradSelectHtml}
              <button type="button" class="pf2e-cc-sheet-btn is-primary" data-cc-create="${esc(src.key)}" title="Create ${esc(src.entryName)} with Level ${report.level} slots${autoCount > 0 ? ` and auto-add ${esc(src.missingAutoSpellsText)}` : ""}">
                ${createLbl}
              </button>
            </div>
          `;
        } else if (src.entryExists && (src.slotsOutdated || autoCount > 0 || needsFontPrep) && isEditable) {
          const slotVerb = src.slotIssueKind === "outdated" ? "Sync" : "Fix";
          const syncLbl = src.slotsOutdated && needsFontPrep
            ? `${slotVerb} & Prep ${src.divineFontSpellName}`
            : (src.slotsOutdated && autoCount > 0
              ? `${slotVerb} + ${autoCount}`
              : (src.slotsOutdated
                ? `${slotVerb} Slots`
                : (needsFontPrep
                  ? `Prep ${src.divineFontCount}× ${src.divineFontSpellName}`
                  : (src.isFocus ? `+ ${autoCount} Focus` : `+ ${autoCount} Auto`))));
          const btnCls = src.slotsOutdated ? "is-warn" : "is-primary";
          const syncTip = [
            src.slotsOutdated ? `${slotVerb} slots for Level ${report.level} (${src.slotDiffText})` : "",
            autoCount > 0 ? `Auto-add: ${src.missingAutoSpellsText}` : "",
            needsFontPrep ? `Prepare ${src.divineFontCount}× Rank ${src.divineFontRank} ${src.divineFontSpellName}` : ""
          ].filter(Boolean).join(" · ");
          actionHtml = `
            <div class="pf2e-cc-sheet-row-actions">
              <button type="button" class="pf2e-cc-sheet-btn ${btnCls}" data-cc-sync="${esc(src.key)}" data-entry-id="${esc(src.entryId)}" title="${esc(syncTip)}">
                ${syncLbl}
              </button>
            </div>
          `;
        } else if (!src.entryExists) {
          actionHtml = `<span class="pf2e-cc-sheet-pill is-missing">Missing Entry</span>`;
        } else if (src.slotsOutdated) {
          actionHtml = `<span class="pf2e-cc-sheet-pill is-warn">${esc(src.slotStatusLabel || "Slots Misconfigured")}</span>`;
        } else if (src.isFocus || src.castingType === "focus") {
          const curF = Number(src.currentFocusSpells || 0);
          const expF = Number(src.expectedFocusSpells || 1);
          const pillCls = curF < expF ? "is-missing" : "is-ok";
          actionHtml = `<span class="pf2e-cc-sheet-pill ${pillCls}">${curF}/${expF} focus</span>`;
        } else {
          const isIncomplete = src.status !== "complete";
          const pillCls = isIncomplete ? "is-missing" : "is-ok";
          actionHtml = `<span class="pf2e-cc-sheet-pill ${pillCls}">${src.cantrips > 0 ? `C:${src.currentCantrips}/${src.cantrips} · ` : ""}${src.currentLeveledSpells} spells</span>`;
        }

        const isFocus = Boolean(src.isFocus || src.castingType === "focus");
        const slotLineHtml = isFocus
          ? `<strong>Focus:</strong> ${esc(src.slotsSummary)}`
          : `${src.cantrips > 0 ? `<strong>Cantrips:</strong> ${src.cantrips} · ` : ""}<strong>Slots:</strong> ${esc(src.slotsSummary)}${src.slotsOutdated ? ` · <span class="pf2e-cc-sheet-warn-text">Diff: ${esc(src.slotDiffText)}</span>` : ""}`;

        const autoLineHtml = autoCount > 0
          ? `<div class="pf2e-cc-sheet-subline pf2e-cc-sheet-auto-line"><strong>${src.entryExists ? "Auto-Add Ready:" : "Will Auto-Add:"}</strong> ${esc(src.missingAutoSpellsText)}</div>`
          : "";

        let choicesLineHtml = "";
        if (Array.isArray(src.pendingChoiceGroups) && src.pendingChoiceGroups.length > 0) {
          if (src.entryExists && isEditable) {
            choicesLineHtml = src.pendingChoiceGroups.slice(0, 3).map(g => {
              const btns = g.options
                .filter(o => !o.alreadyKnown)
                .map(o => `<button type="button" class="pf2e-cc-sheet-choice-chip" data-cc-add-choice="1" data-entry-id="${esc(src.entryId)}" data-uuid="${esc(o.uuid)}" data-rank="${o.isCantrip ? 0 : (o.rank || 1)}" title="Add ${esc(o.name)} to ${esc(src.matchedEntryName || src.title)}">+ ${esc(o.name)}${o.qualifier ? ` (${esc(o.qualifier)})` : ""}</button>`)
                .join("");
              if (!btns) return "";
              const rankLbl = g.isCantrip ? "Cantrip" : `Rank ${g.rank}`;
              return `<div class="pf2e-cc-sheet-choice-strip"><span class="pf2e-cc-sheet-choice-lbl">${esc(g.isCurriculum ? `Curriculum ${rankLbl}` : g.sourceLabel)} (${g.remainingCount} left):</span> ${btns}</div>`;
            }).join("");
          } else if (!src.entryExists) {
            choicesLineHtml = src.pendingChoiceGroups.slice(0, 3).map(g => {
              const names = g.options
                .map(o => `${o.name}${o.qualifier ? ` (${o.qualifier})` : ""}`)
                .join(", ");
              if (!names) return "";
              return `<div class="pf2e-cc-sheet-subline"><strong>Choose ${g.remainingCount} after Add Entry:</strong> ${esc(names)}</div>`;
            }).join("");
          }
        }

        const rowStatusCls = !src.entryExists || src.status === "incomplete"
          ? "is-missing"
          : (src.slotsOutdated ? "is-warn" : "is-ok");

        return `
          <div class="pf2e-cc-sheet-spell-row ${rowStatusCls}">
            <div class="pf2e-cc-sheet-spell-info">
              <div class="pf2e-cc-sheet-spell-head">
                <strong>${esc(src.title)}</strong>
                <span class="pf2e-cc-sheet-tag">${esc(src.sourceBadge)}</span>
                <span class="pf2e-cc-sheet-meta">${esc(typeLabel)} · ${esc(tradLabel)} · ${esc(abilLabel)}</span>
              </div>
              <div class="pf2e-cc-sheet-subline">
                ${slotLineHtml}
              </div>
              ${autoLineHtml}
              ${choicesLineHtml}
              <div class="pf2e-cc-sheet-subline is-muted">${esc(src.expectedSpellsNote)}</div>
            </div>
            ${actionHtml}
          </div>
        `;
      }).join("");

      panel.innerHTML = `
        <div class="pf2e-cc-sheet-collapsible-head">
          <div class="pf2e-cc-sheet-banner-text pf2e-cc-sheet-title-toggle" data-cc-toggle-details="1" title="Click to show or hide expected spellcasting details">
            <strong>Spellcasting (Lv ${report.level}):</strong> ${headerSegments.join(' <span class="pf2e-cc-sheet-sep">·</span> ')}
          </div>
          <div class="pf2e-cc-sheet-header-btns">
            ${isEditable && pendingSpellFixes > 0 ? `
              <button type="button" class="pf2e-cc-sheet-btn is-primary" data-cc-sync-all="1" title="Create missing entries, sync outdated slots, and auto-add focus / subclass / deity spells">
                Auto-Add / Sync
              </button>
            ` : ""}
            <button type="button" class="pf2e-cc-sheet-btn" data-cc-toggle-details="1" data-cc-toggle-label="1" title="Expand or collapse expected spellcasting breakdown">
              ${isExpanded ? "Hide" : "Details"}
            </button>
            ${plannerBtnHtml}
            ${checklistBtnHtml}
          </div>
        </div>
        <div class="pf2e-cc-sheet-collapsible-body pf2e-cc-sheet-spells-list">
          ${rowsHtml}
        </div>
      `;

      bindCollapsibleStrip(panel, expandedSpellGuideActors);
      bindCommonStripButtons(panel);

      const syncAllBtn = panel.querySelector('[data-cc-sync-all="1"]');
      syncAllBtn?.addEventListener("click", async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (!canAutoModifySpellcasting(actor)) return;
        await runLockedActorAction(actor, syncAllBtn, async () => {
          const res = await executeSyncAllSpells(actor, { includeActorName: false });
          const madeChanges = (res?.created?.length || 0)
            + (res?.synced?.length || 0)
            + (res?.addedSpells?.length || 0)
            + (res?.preparedFonts?.length || 0);
          if (madeChanges === 0 && sheet.rendered) {
            sheet.render({ force: false });
          }
        });
      });

      panel.querySelectorAll("[data-cc-create]").forEach(btn => {
        btn.addEventListener("click", async (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          if (!canAutoModifySpellcasting(actor)) return;
          await runLockedActorAction(actor, btn, async () => {
            const liveReport = analyzeCharacter(actor);
            const spec = liveReport?.spellcasting?.sources?.find(s => s.key === btn.dataset.ccCreate);
            if (!spec || spec.entryExists) return;
            const tradVal = btn.closest(".pf2e-cc-sheet-spell-row")?.querySelector(".pf2e-cc-sheet-trad")?.value || "";
            await executeCreateSpellEntry(actor, spec, tradVal, { verb: "Added", prep: "to" });
          });
        });
      });

      panel.querySelectorAll("[data-cc-sync]").forEach(btn => {
        btn.addEventListener("click", async (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          if (!canAutoModifySpellcasting(actor)) return;
          const entryId = btn.dataset.entryId;
          if (!entryId) return;
          await runLockedActorAction(actor, btn, async () => {
            const liveReport = analyzeCharacter(actor);
            const spec = liveReport?.spellcasting?.sources?.find(s => s.key === btn.dataset.ccSync);
            if (!spec) return;
            await executeSyncSpellEntry(actor, entryId, spec, liveReport.level);
          });
        });
      });

      panel.querySelectorAll("[data-cc-add-choice]").forEach(btn => {
        btn.addEventListener("click", async (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          if (!canAutoModifySpellcasting(actor)) return;
          const entryId = btn.dataset.entryId;
          const uuid = btn.dataset.uuid;
          const rank = btn.dataset.rank ? Number(btn.dataset.rank) : null;
          if (!entryId || !uuid) return;
          await runLockedActorAction(actor, btn, async () => {
            await executeAddChoiceSpell(actor, entryId, uuid, rank);
          });
        });
      });

      spellTab.prepend(panel);
    }

    // ---------------------------------------------------------------------
    // D. Feats Tab: Always-Visible Unified Feat Slots & Dual Class Strip
    // ---------------------------------------------------------------------
    const featsTab = root.querySelector('.tab[data-tab="feats"]');
    if (featsTab && (report.feats.totalSlots > 0 || report.feats.hasMissingDualFeatures) && !featsTab.querySelector(".pf2e-cc-sheet-feats-bar")) {
      const unackedEmptyGroups = report.feats.groups.filter(g => g.empty > 0 && !isAck(`feats:empty-${g.id}`));
      const unackedEmptyTotal = unackedEmptyGroups.reduce((sum, g) => sum + g.empty, 0);
      const unackedMissingDual = report.feats.hasMissingDualFeatures && !isAck("feats:missing-dual-features");
      const hasIssues = unackedEmptyTotal > 0 || unackedMissingDual;
      const bar = document.createElement("div");
      bar.className = `pf2e-cc-sheet-banner pf2e-cc-sheet-feats-bar status-${hasIssues ? "critical" : "complete"}`;

      const emptySummaries = unackedEmptyGroups
        .map(g => {
          const compactLvls = formatCompactLevels(g.emptyLevels, g.emptyLevelsText);
          return `${g.label} (Lv ${compactLvls})`;
        })
        .join(" · ");

      const dualNote = unackedMissingDual
        ? `<div class="pf2e-cc-sheet-subline is-missing">${report.feats.missingDualFeatures.length} Dual Class (${esc(report.dualClassName)}) class feature(s) missing for Level ${report.level}.</div>`
        : "";

      const canSyncDual = Boolean(
        unackedMissingDual
        && (sheet.isEditable ?? actor.isOwner)
        && typeof game.pf2eAwesomeVariantRules?.syncSecondaryClassFeatures === "function"
      );

      let mainLineHtml = "";
      if (!hasIssues) {
        mainLineHtml = `<strong>Feats Check:</strong> <span class="pf2e-cc-sheet-ok-text">Complete (${report.feats.filledSlots}/${report.feats.totalSlots} slots)</span>`;
      } else if (emptySummaries) {
        mainLineHtml = `<strong>Feats Check (${unackedEmptyTotal} Empty):</strong> <span class="pf2e-cc-sheet-missing-list">${esc(emptySummaries)}</span>`;
      } else {
        mainLineHtml = `<strong>Feats Check:</strong> <span class="pf2e-cc-sheet-missing-list">Dual Class Features Out of Sync</span>`;
      }

      bar.innerHTML = `
        <div class="${dualNote ? "pf2e-cc-sheet-banner-col" : "pf2e-cc-sheet-banner-main"}">
          <div class="pf2e-cc-sheet-banner-text">${mainLineHtml}</div>
          ${dualNote}
        </div>
        <div class="pf2e-cc-sheet-header-btns">
          ${canSyncDual ? `
            <button type="button" class="pf2e-cc-sheet-btn is-primary" data-cc-sync-dual="1">
              Sync Dual
            </button>
          ` : ""}
          ${plannerBtnHtml}
          ${checklistBtnHtml}
        </div>
      `;

      bindCommonStripButtons(bar);

      const syncDualBtn = bar.querySelector('[data-cc-sync-dual="1"]');
      syncDualBtn?.addEventListener("click", async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (!canSyncDual) return;
        await runLockedActorAction(actor, syncDualBtn, async () => {
          await game.pf2eAwesomeVariantRules.syncSecondaryClassFeatures(actor, { refreshSource: true, notify: true });
          actor.reset();
          sheet.render({ force: false });
        });
      });

      featsTab.prepend(bar);
    }

    // ---------------------------------------------------------------------
    // E. Crafting Tab: Collapsible Unified Alchemist / Free Formulas Strip
    // ---------------------------------------------------------------------
    const craftingTab = root.querySelector('.tab[data-tab="crafting"]');
    if (craftingTab && report.formulas?.expected > 0 && !craftingTab.querySelector(".pf2e-cc-sheet-crafting-bar")) {
      const fm = report.formulas;
      const isExpanded = expandedFormulaGuideActors.has(actor.id);
      const unackedMissingFormulas = fm.missing > 0 && !isAck("formulas:missing");
      const bar = document.createElement("div");
      bar.className = `pf2e-cc-sheet-banner pf2e-cc-sheet-collapsible pf2e-cc-sheet-crafting-bar status-${unackedMissingFormulas ? "critical" : "complete"} ${isExpanded ? "" : "is-collapsed"}`;

      const labelTitle = fm.isAlchemist ? "Alchemist Formulas" : "Free Formulas";
      const summaryHtml = unackedMissingFormulas
        ? `<strong>${labelTitle}:</strong> <span class="pf2e-cc-sheet-missing-list">Missing ${fm.missing} (${fm.current}/${fm.expected})</span>`
        : `<strong>${labelTitle}:</strong> <span class="pf2e-cc-sheet-ok-text">${fm.current}/${fm.expected} known</span>`;

      bar.innerHTML = `
        <div class="pf2e-cc-sheet-collapsible-head">
          <div class="pf2e-cc-sheet-banner-text pf2e-cc-sheet-title-toggle" data-cc-toggle-details="1" title="Click to show or hide formula breakdown">
            ${summaryHtml}
          </div>
          <div class="pf2e-cc-sheet-header-btns">
            <button type="button" class="pf2e-cc-sheet-btn" data-cc-toggle-details="1" data-cc-toggle-label="1" title="Expand or collapse free formula breakdown">
              ${isExpanded ? "Hide" : "Details"}
            </button>
            ${plannerBtnHtml}
            ${checklistBtnHtml}
          </div>
        </div>
        <div class="pf2e-cc-sheet-collapsible-body">
          <div class="pf2e-cc-sheet-detail-card">
            <div class="pf2e-cc-sheet-subline"><strong>Level ${report.level} Breakdown:</strong> ${esc(fm.formulaText)}</div>
          </div>
        </div>
      `;

      bindCollapsibleStrip(bar, expandedFormulaGuideActors);
      bindCommonStripButtons(bar);
      craftingTab.prepend(bar);
    }
  });
}
