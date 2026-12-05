/**
 * PF2e Awesome GM Utilities - Lightweight PF2e Combat Tracker Dock
 *
 * Opt-in (default OFF -> zero hooks, zero DOM, zero overhead when disabled) top-center
 * combat carousel built specifically for Foundry VTT v14 + PF2e:
 *
 *  - Zero overhead outside active combat (unmounted completely when `game.combat` is null;
 *    actor/item/target hooks attach ONLY while a combat encounter is active)
 *  - Pinned, never-cut-off GM/Player combat controls clamped safely between Foundry's
 *    left Scene Controls rail and right Sidebar, with a bounded auto-centering portrait strip
 *  - Surgical per-card HP/target DOM patches (avoids full re-renders on damage ticks)
 *  - Token-accurate player visibility (matches `displayBars`, `displayName`, PF2e
 *    `playersCanSeeName`, Observer permissions, and hides hidden combatants from players)
 *  - Defeated greyscale overlay + optional Near-Death crimson portrait tint (<= 25% HP)
 *  - Single shared hover stat/condition tooltip card (PF2e HP, AC, Speed, Perception & Conditions)
 */

import { MODULE_ID } from "../constants.js";
import { escapeHtml } from "../utils.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export const COMBAT_DOCK_ENABLE_SETTING = "enableCombatDock";
export const COMBAT_DOCK_NEAR_DEATH_SETTING = "combatDockNearDeathTint";

/**
 * Ensures `styles/combat-dock.css` is present in `document.head` even if the user
 * hot-reloaded (`F5`) without restarting Foundry to re-parse `module.json`.
 */
function ensureCombatDockStylesheet() {
  const href = `modules/${MODULE_ID}/styles/combat-dock.css`;
  if (document.querySelector(`link[rel="stylesheet"][href*="${href}"]`)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  document.head.appendChild(link);
}

/* ------------------------------------------------------------------------- */
/* Visibility & PF2e Data Helpers                                            */
/* ------------------------------------------------------------------------- */

function getTokenDisplayModes() {
  return CONST?.TOKEN_DISPLAY_MODES || {
    NONE: 0,
    CONTROL: 10,
    OWNER_HOVER: 20,
    HOVER: 30,
    OWNER: 40,
    ALWAYS: 50
  };
}

function canUserObserveActor(actor) {
  if (game.user?.isGM) return true;
  if (!actor) return false;
  if (actor.isOwner) return true;
  try {
    return Boolean(actor.testUserPermission?.(game.user, CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER));
  } catch {
    return false;
  }
}

/**
 * Matches Foundry Token `displayBars` behavior so enemy HP bars stay hidden if their token hides them.
 */
function canUserSeeHpBar(combatant, actor, tokenDoc, isGM, isObserver) {
  if (isGM) return true;
  if (!actor) return false;
  const modes = getTokenDisplayModes();
  const displayBars = tokenDoc?.displayBars ?? actor.prototypeToken?.displayBars ?? modes.NONE;

  if (displayBars === modes.NONE) return false;
  if (displayBars === modes.ALWAYS || displayBars === modes.HOVER) return true;
  if (displayBars === modes.OWNER || displayBars === modes.OWNER_HOVER || displayBars === modes.CONTROL) {
    return Boolean(actor.isOwner || isObserver);
  }
  return Boolean(actor.isOwner);
}

/**
 * Matches Foundry Token `displayName` + PF2e's native `playersCanSeeName` metagame setting.
 */
function getVisibleCombatantName(combatant, actor, tokenDoc, isGM, isObserver) {
  const rawName = combatant.name || tokenDoc?.name || actor?.name || "Combatant";
  if (isGM || isObserver) return rawName;

  if (typeof combatant.playersCanSeeName === "boolean") {
    return combatant.playersCanSeeName ? rawName : "Unknown";
  }
  if (typeof tokenDoc?.playersCanSeeName === "boolean") {
    return tokenDoc.playersCanSeeName ? rawName : "Unknown";
  }

  const modes = getTokenDisplayModes();
  const displayName = tokenDoc?.displayName ?? actor?.prototypeToken?.displayName ?? modes.HOVER;
  if (displayName === modes.ALWAYS || displayName === modes.HOVER) return rawName;
  if (actor?.isOwner) return rawName;
  return "Unknown";
}

function getDispositionClass(tokenDoc, actor) {
  const disp = tokenDoc?.disposition ?? actor?.prototypeToken?.disposition ?? 0;
  if (disp >= 1) return "is-friendly";
  if (disp <= -1) return "is-hostile";
  return "is-neutral";
}

function readActorHp(actor) {
  const hp = actor?.system?.attributes?.hp;
  if (!hp || typeof hp.max !== "number" || hp.max <= 0) {
    return { hasHp: false, value: 0, max: 0, temp: 0, pct: 0, isNearDeath: false, hpTier: "healthy" };
  }
  const max = Math.max(1, Math.round(Number(hp.max) || 0));
  const value = Math.max(0, Math.min(max, Math.round(Number(hp.value) || 0)));
  const temp = Math.max(0, Math.round(Number(hp.temp) || 0));
  const pct = Math.round((value / max) * 100);
  const isNearDeath = value > 0 && pct <= 25;
  const hpTier = pct <= 25 ? "critical" : (pct <= 55 ? "injured" : "healthy");
  return { hasHp: true, value, max, temp, pct, isNearDeath, hpTier };
}

function readActorConditions(actor, isGM, isObserver) {
  if (!actor) return [];
  const list = [];
  const seen = new Set();

  // 1. Active PF2e Conditions
  const activeConds = Array.isArray(actor.conditions?.active)
    ? actor.conditions.active
    : (actor.itemTypes?.condition || []).filter(c => c.active !== false);

  for (const cond of activeConds) {
    if (!cond) continue;
    const slug = cond.slug || cond.id;
    if (seen.has(slug)) continue;
    seen.add(slug);

    const val = cond.badge?.value ?? cond.value ?? cond.system?.value?.value ?? null;
    const numVal = (typeof val === "number" && val > 0) ? val : null;
    list.push({
      name: numVal != null ? `${cond.name} ${numVal}` : cond.name,
      img: cond.img || "systems/pf2e/icons/conditions/frightened.webp",
      badge: numVal != null ? String(numVal) : ""
    });
  }

  // 2. Visible PF2e Effects (respecting unidentified & tokenIcon visibility for non-GMs)
  for (const eff of actor.itemTypes?.effect || []) {
    if (!eff || eff.isExpired) continue;
    if (eff.system?.tokenIcon?.show === false) continue;
    if (!isGM && !isObserver && (eff.unidentified || eff.system?.unidentified)) continue;

    const badgeVal = eff.badge?.value;
    const badgeStr = (typeof badgeVal === "number" && badgeVal > 0)
      ? String(badgeVal)
      : (typeof badgeVal === "string" && badgeVal.length <= 3 ? badgeVal : "");
    list.push({
      name: badgeStr ? `${eff.name} (${badgeStr})` : eff.name,
      img: eff.img || "systems/pf2e/icons/default-icons/effect.svg",
      badge: badgeStr
    });
  }

  return list;
}

function readActorTooltipStats(actor) {
  if (!actor) return null;
  const ac = actor.attributes?.ac?.value ?? actor.system?.attributes?.ac?.value ?? null;
  const speedObj = actor.attributes?.speed ?? actor.system?.attributes?.speed;
  const speedVal = speedObj?.total ?? speedObj?.value ?? null;
  const perMod = actor.perception?.mod ?? actor.system?.perception?.mod ?? actor.system?.attributes?.perception?.value ?? null;
  const level = actor.level ?? actor.system?.details?.level?.value ?? null;

  return {
    level: typeof level === "number" ? level : null,
    ac: typeof ac === "number" ? ac : null,
    speed: typeof speedVal === "number" ? `${speedVal} ft.` : null,
    perception: typeof perMod === "number" ? (perMod >= 0 ? `+${perMod}` : String(perMod)) : null
  };
}

function isTokenTargetedByUser(combatant) {
  const tokenObj = combatant?.token?.object;
  if (!tokenObj || !game.user?.targets) return false;
  return game.user.targets.has(tokenObj);
}

/* ------------------------------------------------------------------------- */
/* Frameless Top-Center Combat Tracker Dock Application                      */
/* ------------------------------------------------------------------------- */

export class CombatDockApp extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(controller, options = {}) {
    super(options);
    this.controller = controller;
    this._collapsed = false;
    this._cardDataById = new Map();
    this._hoverTimer = null;
    this._hoveredCardId = null;
    this._hoveredToken = null;
    this._onResizeBound = foundry.utils.debounce(() => this._updateSafeBounds(), 120);
    this._resizeBound = false;
  }

  static DEFAULT_OPTIONS = {
    id: "pf2e-combat-dock",
    tag: "div",
    classes: ["pf2e-gm-utility", "pf2e-cd-window"],
    window: {
      frame: false,
      positioned: false,
      resizable: false,
      minimizable: false
    },
    position: {
      width: "auto",
      height: "auto"
    }
  };

  static PARTS = {
    main: {
      template: `modules/${MODULE_ID}/templates/combat-dock.hbs`
    }
  };

  _insertElement(element) {
    document.body.appendChild(element);
    return element;
  }

  _removeElement(element) {
    element.remove();
  }

  render(options = {}, _legacyOptions = {}) {
    if (typeof options === "boolean") options = { force: options };
    return super.render(options, _legacyOptions);
  }

  async close(options = {}) {
    this._clearHoverState();
    if (this._resizeBound) {
      window.removeEventListener("resize", this._onResizeBound);
      this._resizeBound = false;
    }
    return super.close({ animate: false, ...options });
  }

  /* ----------------------------------------------------------------------- */
  /* Context Preparation                                                     */
  /* ----------------------------------------------------------------------- */

  async _prepareContext() {
    const combat = game.combat;
    const isGM = Boolean(game.user?.isGM);
    const nearDeathTint = this.controller.isNearDeathTintEnabled();

    this._cardDataById.clear();

    if (!combat) {
      return { hasCombat: false, isGM, collapsed: this._collapsed, entries: [] };
    }

    const turns = Array.isArray(combat.turns) ? combat.turns : [];
    const started = Boolean(combat.started);
    const round = Number(combat.round) || 0;
    const activeTurnIdx = started && typeof combat.turn === "number" ? combat.turn : -1;
    const activeCombatant = started ? combat.combatant : null;

    // Build ordered list: when combat has started, lead with active turn -> remaining round ->
    // Next Round divider -> wrapped earlier turns so active & upcoming turns are always first.
    const rawOrdered = [];
    if (started && activeTurnIdx >= 0 && turns.length > 0) {
      for (let i = activeTurnIdx; i < turns.length; i++) {
        rawOrdered.push({ kind: "combatant", combatant: turns[i], isActive: i === activeTurnIdx });
      }
      if (activeTurnIdx > 0) {
        rawOrdered.push({ kind: "divider", nextRound: round + 1 });
        for (let i = 0; i < activeTurnIdx; i++) {
          rawOrdered.push({ kind: "combatant", combatant: turns[i], isActive: false });
        }
      }
    } else {
      for (const c of turns) {
        rawOrdered.push({ kind: "combatant", combatant: c, isActive: false });
      }
    }

    const entries = [];
    let visibleCombatantCount = 0;

    for (const item of rawOrdered) {
      if (item.kind === "divider") {
        entries.push({ isDivider: true, nextRound: item.nextRound });
        continue;
      }

      const c = item.combatant;
      if (!c) continue;
      const tokenDoc = c.token || null;
      const actor = c.actor || null;
      const isHidden = Boolean(c.hidden || tokenDoc?.hidden);

      // Players never see hidden combatants
      if (!isGM && isHidden) continue;

      visibleCombatantCount++;
      const isObserver = canUserObserveActor(actor);
      const isOwner = Boolean(isGM || actor?.isOwner);
      const showHpBar = canUserSeeHpBar(c, actor, tokenDoc, isGM, isObserver);
      const showNumericStats = Boolean(isGM || isObserver);
      const name = getVisibleCombatantName(c, actor, tokenDoc, isGM, isObserver);
      const hp = readActorHp(actor);
      const isDefeated = Boolean(c.isDefeated || actor?.isDead);
      const isNearDeath = Boolean(nearDeathTint && !isDefeated && hp.isNearDeath);
      const dispositionClass = getDispositionClass(tokenDoc, actor);
      const allConditions = readActorConditions(actor, isGM, isObserver);
      const visibleConditions = allConditions.slice(0, 4);
      const extraConditionCount = Math.max(0, allConditions.length - 4);
      const img = c.img || tokenDoc?.texture?.src || actor?.img || "icons/svg/mystery-man.svg";
      const hasInit = c.initiative !== null && c.initiative !== undefined && Number.isFinite(Number(c.initiative));
      const initDisplay = hasInit ? String(Math.round(Number(c.initiative) * 10) / 10) : "—";
      const canRollInit = Boolean(!hasInit && (isGM || actor?.isOwner));
      const isTargeted = isTokenTargetedByUser(c);

      const entry = {
        isDivider: false,
        id: c.id,
        actorId: actor?.id || "",
        tokenId: tokenDoc?.id || "",
        name,
        img,
        isActive: item.isActive,
        isHidden,
        isDefeated,
        isNearDeath,
        isOwner,
        isTargeted,
        dispositionClass,
        hasInit,
        initDisplay,
        canRollInit,
        showHpBar: Boolean(showHpBar && hp.hasHp),
        showNumericHp: Boolean(showNumericStats && hp.hasHp),
        hpValue: hp.value,
        hpMax: hp.max,
        hpTemp: hp.temp,
        hasTempHp: hp.temp > 0,
        tempPct: hp.max > 0 ? Math.min(100, Math.round((hp.temp / hp.max) * 100)) : 0,
        hpPct: hp.pct,
        hpTier: hp.hpTier,
        conditions: visibleConditions,
        extraConditionCount,
        hasExtraConditions: extraConditionCount > 0,
        // Tooltip data cached in memory (single shared tooltip element in DOM)
        _tooltip: {
          name,
          initDisplay,
          showNumericStats,
          showHpBar: Boolean(showHpBar && hp.hasHp),
          hp,
          isDefeated,
          isNearDeath,
          stats: showNumericStats ? readActorTooltipStats(actor) : null,
          conditions: allConditions
        }
      };

      this._cardDataById.set(c.id, entry);
      entries.push(entry);
    }

    // Remove trailing divider if all wrapped turns were hidden from a player
    if (entries.length > 0 && entries[entries.length - 1].isDivider) {
      entries.pop();
    }

    const activeTokenDoc = activeCombatant?.token || null;
    const activeActor = activeCombatant?.actor || null;
    const activeIsObserver = canUserObserveActor(activeActor);
    const activeName = activeCombatant
      ? (isGM || !(activeCombatant.hidden || activeTokenDoc?.hidden)
        ? getVisibleCombatantName(activeCombatant, activeActor, activeTokenDoc, isGM, activeIsObserver)
        : "Hidden Turn")
      : "";

    const playerCanEndTurn = Boolean(
      !isGM
      && started
      && activeCombatant
      && activeActor?.isOwner
      && !activeCombatant.hidden
    );

    const hasUnrolledNpcs = isGM && turns.some(c =>
      c.initiative == null && c.actor && c.actor.type !== "character" && !c.actor.hasPlayerOwner
    );
    const hasUnrolledAny = isGM && turns.some(c => c.initiative == null);

    return {
      hasCombat: true,
      isGM,
      started,
      round,
      roundLabel: started ? `Rd ${round}` : "Prep",
      collapsed: this._collapsed,
      isDense: visibleCombatantCount >= 10,
      visibleCombatantCount,
      activeName,
      playerCanEndTurn,
      hasUnrolledNpcs,
      hasUnrolledAny,
      entries
    };
  }

  /* ----------------------------------------------------------------------- */
  /* Safe Viewport Positioning (Never Collides with Controls or Sidebar)     */
  /* ----------------------------------------------------------------------- */

  _updateSafeBounds() {
    const el = this.element;
    if (!el) return;

    const vw = window.innerWidth || 1280;

    // Measure Foundry left controls rail
    let safeLeft = 112;
    const controlsEl = document.querySelector("#scene-controls, #controls");
    if (controlsEl) {
      const r = controlsEl.getBoundingClientRect();
      if (r.width > 0 && r.right < vw * 0.4) {
        safeLeft = Math.max(88, Math.ceil(r.right) + 12);
      }
    }

    // Measure Foundry right sidebar
    let safeRight = vw - 332;
    const sidebarEl = document.querySelector("#sidebar");
    if (sidebarEl) {
      const r = sidebarEl.getBoundingClientRect();
      if (r.width > 0 && r.left > vw * 0.5) {
        safeRight = Math.min(vw - 16, Math.floor(r.left) - 12);
      }
    }

    // Measure Foundry top scene navigation bar so we sit cleanly below it
    let safeTop = 10;
    const navEl = document.querySelector("#scene-navigation, #navigation");
    if (navEl) {
      const r = navEl.getBoundingClientRect();
      if (r.height > 0 && r.bottom > 0 && r.bottom < 120) {
        safeTop = Math.ceil(r.bottom) + 6;
      }
    }

    const availableWidth = Math.max(320, safeRight - safeLeft);
    const centerX = Math.round(safeLeft + availableWidth / 2);

    el.style.setProperty("position", "fixed", "important");
    el.style.setProperty("top", `${safeTop}px`, "important");
    el.style.setProperty("left", `${centerX}px`, "important");
    el.style.setProperty("right", "auto", "important");
    el.style.setProperty("bottom", "auto", "important");
    el.style.setProperty("transform", "translateX(-50%)", "important");
    el.style.setProperty("width", "fit-content", "important");
    el.style.setProperty("max-width", `${availableWidth}px`, "important");
    el.style.setProperty("z-index", "65", "important");

    this._syncOverflowArrows();
  }

  _syncOverflowArrows() {
    const track = this.element?.querySelector(".pf2e-cd-track");
    const leftBtn = this.element?.querySelector(".pf2e-cd-scroll-btn.is-left");
    const rightBtn = this.element?.querySelector(".pf2e-cd-scroll-btn.is-right");
    if (!track || !leftBtn || !rightBtn) return;

    const overflows = track.scrollWidth > track.clientWidth + 4;
    leftBtn.classList.toggle("is-visible", overflows && track.scrollLeft > 2);
    rightBtn.classList.toggle("is-visible", overflows && (track.scrollLeft + track.clientWidth) < (track.scrollWidth - 2));
  }

  /* ----------------------------------------------------------------------- */
  /* Surgical Live DOM Patching (Zero Re-Render on HP & Target Changes)      */
  /* ----------------------------------------------------------------------- */

  patchActorHp(actorId, tokenId = null) {
    if (!this.rendered || !this.element || !actorId) return;
    const combat = game.combat;
    if (!combat) return;
    const nearDeathTint = this.controller.isNearDeathTintEnabled();

    const selector = tokenId
      ? `.pf2e-cd-card[data-token-id="${CSS.escape(tokenId)}"]`
      : `.pf2e-cd-card[data-actor-id="${CSS.escape(actorId)}"]`;
    const cards = this.element.querySelectorAll(selector);
    if (cards.length === 0) return;

    for (const card of cards) {
      const cId = card.dataset.combatantId;
      const combatant = combat.combatants?.get(cId);
      const actor = combatant?.actor;
      if (!combatant || !actor) continue;

      const hp = readActorHp(actor);
      const isDefeated = Boolean(combatant.isDefeated || actor.isDead);
      const isNearDeath = Boolean(nearDeathTint && !isDefeated && hp.isNearDeath);

      card.classList.toggle("is-defeated", isDefeated);
      card.classList.toggle("is-near-death", isNearDeath);

      const barFill = card.querySelector(".pf2e-cd-hp-fill");
      if (barFill) {
        barFill.style.height = `${hp.pct}%`;
        barFill.dataset.tier = hp.hpTier;
      }
      const tempBar = card.querySelector(".pf2e-cd-temp-fill");
      if (tempBar) {
        const tempPct = hp.max > 0 ? Math.min(100, Math.round((hp.temp / hp.max) * 100)) : 0;
        tempBar.style.height = `${tempPct}%`;
        tempBar.classList.toggle("is-hidden", hp.temp <= 0);
      }
      const hpText = card.querySelector(".pf2e-cd-hp-text");
      if (hpText) {
        hpText.textContent = hp.temp > 0 ? `${hp.value}/${hp.max} (+${hp.temp})` : `${hp.value}/${hp.max}`;
      }

      const cached = this._cardDataById.get(cId);
      if (cached?._tooltip) {
        cached._tooltip.hp = hp;
        cached._tooltip.isDefeated = isDefeated;
        cached._tooltip.isNearDeath = isNearDeath;
        if (this._hoveredCardId === cId) {
          this._renderTooltipForCard(card, cached._tooltip);
        }
      }
    }
  }

  patchTargets() {
    if (!this.rendered || !this.element || !game.combat) return;
    this.element.querySelectorAll(".pf2e-cd-card[data-combatant-id]").forEach(card => {
      const c = game.combat.combatants?.get(card.dataset.combatantId);
      card.classList.toggle("is-targeted", isTokenTargetedByUser(c));
    });
  }

  /* ----------------------------------------------------------------------- */
  /* DOM Event Wiring (Delegated, Zero Per-Card Listener Bloat)              */
  /* ----------------------------------------------------------------------- */

  _onRender(context, options) {
    super._onRender?.(context, options);
    const root = this.element;
    if (!root) return;

    this._clearHoverState();
    this._updateSafeBounds();

    if (!this._resizeBound) {
      window.addEventListener("resize", this._onResizeBound);
      this._resizeBound = true;
    }

    const dock = root.querySelector(".pf2e-cd-dock");
    if (!dock) return;

    const track = dock.querySelector(".pf2e-cd-track");
    if (track) {
      // Keep the active turn scrolled cleanly into view (left-anchored in rotated view)
      const activeCard = track.querySelector(".pf2e-cd-card.is-active");
      if (activeCard) {
        track.scrollLeft = Math.max(0, activeCard.offsetLeft - 8);
      }
      this._syncOverflowArrows();

      track.addEventListener("scroll", () => this._syncOverflowArrows(), { passive: true });
      track.addEventListener("wheel", (e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          e.preventDefault();
          track.scrollLeft += e.deltaY;
          this._syncOverflowArrows();
        }
      }, { passive: false });

      // Single delegated hover listener for canvas highlight + shared stat tooltip
      track.addEventListener("pointerover", (e) => {
        const card = e.target.closest(".pf2e-cd-card[data-combatant-id]");
        if (!card || card.dataset.combatantId === this._hoveredCardId) return;
        this._onCardEnter(card);
      });
      track.addEventListener("pointerout", (e) => {
        const card = e.target.closest(".pf2e-cd-card[data-combatant-id]");
        if (!card) return;
        if (e.relatedTarget && card.contains(e.relatedTarget)) return;
        this._clearHoverState();
      });
    }

    // Delegated click actions for pinned controls & combatant cards
    dock.addEventListener("click", async (e) => {
      const actionBtn = e.target.closest("[data-cd-action]");
      if (actionBtn) {
        e.preventDefault();
        e.stopPropagation();
        await this._handleControlAction(actionBtn.dataset.cdAction, actionBtn, e);
        return;
      }

      const card = e.target.closest(".pf2e-cd-card[data-combatant-id]");
      if (card) {
        e.preventDefault();
        await this._onCardClick(card.dataset.combatantId, e);
      }
    });

    // Double-click card -> open actor sheet (if GM or observer/owner)
    dock.addEventListener("dblclick", (e) => {
      if (e.target.closest("[data-cd-action]")) return;
      const card = e.target.closest(".pf2e-cd-card[data-combatant-id]");
      if (!card) return;
      const c = game.combat?.combatants?.get(card.dataset.combatantId);
      const actor = c?.actor;
      if (actor && canUserObserveActor(actor)) {
        actor.sheet?.render(true);
      }
    });

    // Right-click card -> quick target toggle (Shift+Right-Click keeps existing targets)
    dock.addEventListener("contextmenu", (e) => {
      const card = e.target.closest(".pf2e-cd-card[data-combatant-id]");
      if (!card) return;
      e.preventDefault();
      this._toggleTargetCombatant(card.dataset.combatantId, e);
    });
  }

  async _handleControlAction(action, btn, event) {
    const combat = game.combat;
    const isGM = Boolean(game.user?.isGM);

    switch (action) {
      case "toggle-collapse": {
        this._collapsed = !this._collapsed;
        this.render({ force: false });
        break;
      }
      case "scroll-left": {
        const track = this.element?.querySelector(".pf2e-cd-track");
        if (track) track.scrollBy({ left: -240, behavior: "smooth" });
        break;
      }
      case "scroll-right": {
        const track = this.element?.querySelector(".pf2e-cd-track");
        if (track) track.scrollBy({ left: 240, behavior: "smooth" });
        break;
      }
      case "start-combat": {
        if (isGM && combat && !combat.started) await combat.startCombat();
        break;
      }
      case "next-turn": {
        if (combat?.started && (isGM || combat.combatant?.actor?.isOwner)) {
          await combat.nextTurn();
        }
        break;
      }
      case "prev-turn": {
        if (isGM && combat?.started) await combat.previousTurn();
        break;
      }
      case "next-round": {
        if (isGM && combat?.started) await combat.nextRound();
        break;
      }
      case "prev-round": {
        if (isGM && combat?.started) await combat.previousRound();
        break;
      }
      case "roll-npc": {
        if (isGM && combat) await combat.rollNPC();
        break;
      }
      case "roll-all": {
        if (isGM && combat) await combat.rollAll();
        break;
      }
      case "end-combat": {
        if (isGM && combat) await combat.endCombat();
        break;
      }
      case "roll-combatant": {
        const cId = btn.dataset.combatantId;
        const c = combat?.combatants?.get(cId);
        if (c && (isGM || c.actor?.isOwner)) {
          await combat.rollInitiative([cId]);
        }
        break;
      }
      case "toggle-hidden": {
        if (!isGM) break;
        const c = combat?.combatants?.get(btn.dataset.combatantId);
        if (c) await c.update({ hidden: !c.hidden });
        break;
      }
      case "toggle-defeated": {
        if (!isGM) break;
        const c = combat?.combatants?.get(btn.dataset.combatantId);
        if (c) {
          if (typeof c.toggleDefeated === "function") await c.toggleDefeated();
          else await c.update({ defeated: !c.isDefeated });
        }
        break;
      }
      case "toggle-target": {
        this._toggleTargetCombatant(btn.dataset.combatantId, event);
        break;
      }
    }
  }

  async _onCardClick(combatantId, event) {
    const c = game.combat?.combatants?.get(combatantId);
    if (!c) return;
    if (event.shiftKey) {
      this._toggleTargetCombatant(combatantId, event);
      return;
    }

    const token = c.token?.object;
    if (!token || !canvas?.ready) return;

    // Pan to token if visible to user
    if (game.user?.isGM || token.visible) {
      try {
        canvas.animatePan({ x: token.center.x, y: token.center.y, duration: 200 });
      } catch { /* ignore */ }
    }
    // Control token if GM or owner
    if (token.can?.(game.user, "control") || game.user?.isGM || c.actor?.isOwner) {
      try {
        token.control({ releaseOthers: true });
      } catch { /* ignore */ }
    }
  }

  _toggleTargetCombatant(combatantId, event) {
    const c = game.combat?.combatants?.get(combatantId);
    const token = c?.token?.object;
    if (!token || (!game.user?.isGM && !token.visible)) return;
    const isTargeted = game.user?.targets?.has(token);
    try {
      token.setTarget(!isTargeted, {
        user: game.user,
        releaseOthers: !event?.shiftKey,
        groupSelection: false
      });
    } catch { /* ignore */ }
  }

  /* ----------------------------------------------------------------------- */
  /* Canvas Highlight & Single Shared Hover Tooltip                          */
  /* ----------------------------------------------------------------------- */

  _onCardEnter(card) {
    this._clearHoverState();
    const cId = card.dataset.combatantId;
    this._hoveredCardId = cId;

    // Highlight canvas token safely without wrapping Token prototypes
    const c = game.combat?.combatants?.get(cId);
    const token = c?.token?.object;
    if (token && canvas?.ready && (game.user?.isGM || token.visible)) {
      try {
        if (!token.hover && typeof token._onHoverIn === "function") {
          token._onHoverIn(new PointerEvent("pointerover"), { hoverOutOthers: true });
          this._hoveredToken = token;
        }
      } catch { /* ignore */ }
    }

    const cached = this._cardDataById.get(cId);
    if (!cached?._tooltip) return;

    this._hoverTimer = setTimeout(() => {
      this._hoverTimer = null;
      if (this._hoveredCardId === cId && card.isConnected) {
        this._renderTooltipForCard(card, cached._tooltip);
      }
    }, 110);
  }

  _clearHoverState() {
    if (this._hoverTimer) {
      clearTimeout(this._hoverTimer);
      this._hoverTimer = null;
    }
    if (this._hoveredToken) {
      try {
        if (this._hoveredToken.hover && typeof this._hoveredToken._onHoverOut === "function") {
          this._hoveredToken._onHoverOut(new PointerEvent("pointerout"));
        }
      } catch { /* ignore */ }
      this._hoveredToken = null;
    }
    this._hoveredCardId = null;
    const tip = this.element?.querySelector(".pf2e-cd-tooltip");
    if (tip) {
      tip.classList.add("is-hidden");
    }
  }

  _renderTooltipForCard(card, data) {
    const tip = this.element?.querySelector(".pf2e-cd-tooltip");
    if (!tip || !card || !data) return;

    const statsRows = [];
    if (data.showNumericStats && data.hp?.hasHp) {
      const tempPart = data.hp.temp > 0 ? ` <span class="pf2e-cd-tip-temp">(+${data.hp.temp})</span>` : "";
      statsRows.push(`<div class="pf2e-cd-tip-stat"><i class="fa-solid fa-heart"></i><span>${data.hp.value} / ${data.hp.max}${tempPart}</span></div>`);
    } else if (data.isDefeated) {
      statsRows.push(`<div class="pf2e-cd-tip-stat is-defeated"><i class="fa-solid fa-skull"></i><span>Defeated</span></div>`);
    } else if (data.isNearDeath) {
      statsRows.push(`<div class="pf2e-cd-tip-stat is-critical"><i class="fa-solid fa-droplet"></i><span>Near Death</span></div>`);
    }

    if (data.showNumericStats && data.stats) {
      if (data.stats.ac !== null) {
        statsRows.push(`<div class="pf2e-cd-tip-stat"><i class="fa-solid fa-shield-halved"></i><span>AC ${data.stats.ac}</span></div>`);
      }
      if (data.stats.speed !== null) {
        statsRows.push(`<div class="pf2e-cd-tip-stat"><i class="fa-solid fa-person-running"></i><span>${escapeHtml(data.stats.speed)}</span></div>`);
      }
      if (data.stats.perception !== null) {
        statsRows.push(`<div class="pf2e-cd-tip-stat"><i class="fa-solid fa-eye"></i><span>Per ${escapeHtml(data.stats.perception)}</span></div>`);
      }
    }

    const condChips = (data.conditions || []).map(c =>
      `<span class="pf2e-cd-tip-cond"><img src="${escapeHtml(c.img)}" alt="" /><span>${escapeHtml(c.name)}</span></span>`
    ).join("");

    const lvlTag = (data.showNumericStats && data.stats?.level !== null)
      ? `<span class="pf2e-cd-tip-lvl">Lv ${data.stats.level}</span>`
      : "";

    tip.innerHTML = `
      <div class="pf2e-cd-tip-head">
        <div class="pf2e-cd-tip-title-wrap">
          <span class="pf2e-cd-tip-name">${escapeHtml(data.name)}</span>
          ${lvlTag}
        </div>
        <span class="pf2e-cd-tip-init"><i class="fa-solid fa-dice-d20"></i> ${escapeHtml(data.initDisplay)}</span>
      </div>
      ${statsRows.length ? `<div class="pf2e-cd-tip-stats">${statsRows.join("")}</div>` : ""}
      ${condChips ? `<div class="pf2e-cd-tip-conds">${condChips}</div>` : ""}
    `;

    tip.classList.remove("is-hidden");

    // Position centered under the hovered card, clamped cleanly within the dock/viewport
    const cardRect = card.getBoundingClientRect();
    const dockRect = this.element.getBoundingClientRect();
    const tipWidth = tip.offsetWidth || 220;
    const rawLeft = (cardRect.left - dockRect.left) + (cardRect.width / 2) - (tipWidth / 2);
    const minLeft = Math.max(0, -dockRect.left + 8);
    const maxLeft = Math.min(dockRect.width - tipWidth, window.innerWidth - dockRect.left - tipWidth - 8);
    const clampedLeft = Math.max(minLeft, Math.min(maxLeft, rawLeft));

    tip.style.left = `${Math.round(clampedLeft)}px`;
  }
}

/* ------------------------------------------------------------------------- */
/* Lifecycle Controller (Zero Overhead When Disabled or Outside Combat)      */
/* ------------------------------------------------------------------------- */

class CombatDockController {
  constructor() {
    this._app = null;
    this._baseHooks = [];
    this._combatHooks = [];
    this._combatActorIds = new Set();
    this._renderTimer = null;
  }

  isEnabled() {
    try {
      if (!game?.settings?.settings?.has?.(`${MODULE_ID}.${COMBAT_DOCK_ENABLE_SETTING}`)) return false;
      return Boolean(game.settings.get(MODULE_ID, COMBAT_DOCK_ENABLE_SETTING));
    } catch {
      return false;
    }
  }

  isNearDeathTintEnabled() {
    try {
      if (!game?.settings?.settings?.has?.(`${MODULE_ID}.${COMBAT_DOCK_NEAR_DEATH_SETTING}`)) return true;
      return Boolean(game.settings.get(MODULE_ID, COMBAT_DOCK_NEAR_DEATH_SETTING));
    } catch {
      return true;
    }
  }

  onReady() {
    if (this.isEnabled()) {
      this.enable();
    }
  }

  onSettingChanged(enabled) {
    if (enabled) {
      this.enable();
    } else {
      this.disable();
    }
  }

  enable() {
    ensureCombatDockStylesheet();
    this._bindBaseHooks();
    this.sync();
  }

  disable() {
    this._unbindAllHooks();
    if (this._renderTimer) {
      clearTimeout(this._renderTimer);
      this._renderTimer = null;
    }
    this._combatActorIds.clear();
    if (this._app?.rendered) {
      this._app.close({ animate: false });
    }
  }

  _refreshCombatActorSet() {
    this._combatActorIds.clear();
    const combat = game.combat;
    if (!combat?.combatants) return;
    for (const c of combat.combatants) {
      if (c.actor?.id) this._combatActorIds.add(c.actor.id);
    }
  }

  _scheduleRender(delayMs = 45) {
    if (!this.isEnabled()) return;
    if (this._renderTimer) clearTimeout(this._renderTimer);
    this._renderTimer = setTimeout(() => {
      this._renderTimer = null;
      this.sync();
    }, delayMs);
  }

  sync() {
    if (!this.isEnabled()) {
      this._unbindCombatHooks();
      if (this._app?.rendered) this._app.close({ animate: false });
      return;
    }

    const combat = game.combat;
    if (!combat) {
      this._combatActorIds.clear();
      this._unbindCombatHooks();
      if (this._app?.rendered) this._app.close({ animate: false });
      return;
    }

    this._refreshCombatActorSet();
    this._bindCombatHooks();

    if (!this._app) {
      this._app = new CombatDockApp(this);
    }
    this._app.render({ force: !this._app.rendered });
  }

  _bindBaseHooks() {
    if (this._baseHooks.length > 0) return;

    const onCombatChange = () => this._scheduleRender(35);
    const onCombatDelete = () => {
      // Defer 1 microtask so `game.combat` has updated to the next combat or null
      this._scheduleRender(20);
    };

    this._baseHooks.push(
      { hook: "createCombat", id: Hooks.on("createCombat", onCombatChange) },
      { hook: "updateCombat", id: Hooks.on("updateCombat", onCombatChange) },
      { hook: "deleteCombat", id: Hooks.on("deleteCombat", onCombatDelete) },
      { hook: "createCombatant", id: Hooks.on("createCombatant", onCombatChange) },
      { hook: "updateCombatant", id: Hooks.on("updateCombatant", onCombatChange) },
      { hook: "deleteCombatant", id: Hooks.on("deleteCombatant", onCombatChange) },
      { hook: "canvasReady", id: Hooks.on("canvasReady", onCombatChange) }
    );
  }

  _bindCombatHooks() {
    if (this._combatHooks.length > 0) return;

    const onUpdateActor = (actor, changes) => {
      if (!actor || !this._combatActorIds.has(actor.id)) return;
      if (!changes || typeof changes !== "object") return;

      const sys = changes.system;
      const touchedHp = Boolean(sys?.attributes?.hp);
      const touchedIdentity = Boolean("name" in changes || "img" in changes || "ownership" in changes);
      const touchedOtherStats = Boolean(
        sys?.attributes?.ac
        || sys?.attributes?.speed
        || sys?.perception
        || sys?.attributes?.perception
      );

      if (touchedIdentity) {
        this._scheduleRender(60);
      } else if (touchedHp && !touchedOtherStats) {
        // Surgical DOM patch — zero re-render on every attack/healing tick!
        this._app?.patchActorHp(actor.id, actor.isToken ? actor.token?.id : null);
      } else if (touchedHp || touchedOtherStats) {
        this._scheduleRender(60);
      }
    };

    const onItemChange = (item) => {
      const actorId = item?.parent?.id;
      if (!actorId || !this._combatActorIds.has(actorId)) return;
      if (item.type !== "condition" && item.type !== "effect") return;
      this._scheduleRender(60);
    };

    const onUpdateToken = (tokenDoc, changes) => {
      if (!tokenDoc?.actorId || !this._combatActorIds.has(tokenDoc.actorId)) return;
      if ("hidden" in changes || "disposition" in changes || "displayBars" in changes || "displayName" in changes || "name" in changes || "texture" in changes) {
        this._scheduleRender(50);
      }
    };

    const onTargetToken = (user) => {
      if (user?.id !== game.user?.id) return;
      this._app?.patchTargets();
    };

    const onCollapseSidebar = () => {
      // Wait briefly for Foundry sidebar collapse transition before recalculating center/width
      setTimeout(() => this._app?._updateSafeBounds(), 260);
    };

    this._combatHooks.push(
      { hook: "updateActor", id: Hooks.on("updateActor", onUpdateActor) },
      { hook: "createItem", id: Hooks.on("createItem", onItemChange) },
      { hook: "updateItem", id: Hooks.on("updateItem", onItemChange) },
      { hook: "deleteItem", id: Hooks.on("deleteItem", onItemChange) },
      { hook: "updateToken", id: Hooks.on("updateToken", onUpdateToken) },
      { hook: "targetToken", id: Hooks.on("targetToken", onTargetToken) },
      { hook: "collapseSidebar", id: Hooks.on("collapseSidebar", onCollapseSidebar) }
    );
  }

  _unbindCombatHooks() {
    for (const { hook, id } of this._combatHooks) {
      try { Hooks.off(hook, id); } catch { /* ignore */ }
    }
    this._combatHooks = [];
  }

  _unbindAllHooks() {
    this._unbindCombatHooks();
    for (const { hook, id } of this._baseHooks) {
      try { Hooks.off(hook, id); } catch { /* ignore */ }
    }
    this._baseHooks = [];
  }
}

export const combatDockController = new CombatDockController();
