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
 *  - Configurable Active Turn Size (`normal` | `large` | `xlarge`) and Position (`left` | `center`)
 *  - PF2e Delay & Rejoin workflow (`Delay` marks combatant + advances turn; `Rejoin Now` or
 *    `Slot After...` recalculates initiative cleanly right after the chosen combatant)
 *  - Surgical per-card HP/target DOM patches (avoids full re-renders on damage ticks)
 *  - Token-accurate player visibility (matches `displayBars`, `displayName`, PF2e
 *    `playersCanSeeName`, Observer permissions, and hides hidden combatants from players)
 *  - Defeated greyscale overlay + optional Near-Death crimson portrait tint (<= 25% HP)
 *  - Single shared hover stat/condition tooltip card (PF2e HP, AC, Speed, Perception & Conditions)
 */

import { MODULE_ID, SOCKET_EVENT } from "../constants.js";
import { escapeHtml } from "../utils.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export const COMBAT_DOCK_ENABLE_SETTING = "enableCombatDock";
export const COMBAT_DOCK_NEAR_DEATH_SETTING = "combatDockNearDeathTint";
export const COMBAT_DOCK_ACTIVE_SCALE_SETTING = "combatDockActiveScale";
export const COMBAT_DOCK_ACTIVE_POS_SETTING = "combatDockActivePosition";
export const COMBAT_DOCK_ACTIVE_BORDER_SETTING = "combatDockActiveBorder";
export const COMBAT_DOCK_IMAGE_SOURCE_SETTING = "combatDockImageSource";
export const COMBAT_DOCK_BG_OPACITY_SETTING = "combatDockBgOpacity";
export const COMBAT_DOCK_SHOW_INIT_SETTING = "combatDockShowInitiative";
export const COMBAT_DOCK_ANIMATE_SETTING = "combatDockTurnAnimation";

const DELAY_FLAG_KEY = "combatDockDelayed";

/**
 * Ensures `styles/combat-dock.css` is present in `document.head` even if the user
 * hot-reloaded (`F5`) without restarting Foundry to re-parse `module.json`.
 */
let _stylesheetReadyPromise = null;
let _stylesheetLoaded = false;

function ensureCombatDockStylesheet() {
  if (_stylesheetLoaded) return Promise.resolve();
  if (_stylesheetReadyPromise) return _stylesheetReadyPromise;

  const href = `modules/${MODULE_ID}/styles/combat-dock.css`;
  const existing = document.querySelector(`link[rel="stylesheet"][href*="${href}"]`);
  if (existing?.sheet) {
    _stylesheetLoaded = true;
    return Promise.resolve();
  }

  _stylesheetReadyPromise = new Promise((resolve) => {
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
    // Safety fallback so a slow/blocked request can never stall dock mounting
    setTimeout(done, 1500);

    if (!existing) {
      link.rel = "stylesheet";
      link.href = href;
      document.head.appendChild(link);
    } else if (existing.sheet) {
      done();
    }
  });
  return _stylesheetReadyPromise;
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

function isCombatantDelayed(combatant) {
  return Boolean(combatant?.flags?.[MODULE_ID]?.[DELAY_FLAG_KEY]);
}

function isPlaceholderImg(src) {
  if (!src || typeof src !== "string") return true;
  const trimmed = src.trim();
  if (!trimmed) return true;
  return trimmed.includes("mystery-man.svg") || trimmed.includes("/default-icons/");
}

function resolveCombatantImage(combatant, actor, tokenDoc, imageSource) {
  const tokenFallback = combatant?.img || tokenDoc?.texture?.src || actor?.img || "icons/svg/mystery-man.svg";
  if (imageSource === "portrait") {
    if (actor?.img && !isPlaceholderImg(actor.img)) return actor.img;
    return tokenDoc?.texture?.src || tokenFallback;
  }
  if (imageSource === "pc-portrait") {
    if (actor?.type === "character" && actor?.img && !isPlaceholderImg(actor.img)) return actor.img;
    return tokenFallback;
  }
  return tokenFallback;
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

/**
 * Computes a clean numeric initiative strictly after `afterCombatant` and before the next
 * combatant in `combat.turns` (ignoring the moving `delayedCombatant` itself).
 */
function computeInitiativeAfter(combat, delayedId, afterId) {
  const turns = (combat?.turns || []).filter(c => c.id !== delayedId);
  const idx = turns.findIndex(c => c.id === afterId);
  if (idx < 0) return null;

  const afterC = turns[idx];
  const nextC = idx + 1 < turns.length ? turns[idx + 1] : null;
  const afterInit = Number(afterC.initiative);
  if (!Number.isFinite(afterInit)) return 0;

  if (!nextC || nextC.initiative == null || !Number.isFinite(Number(nextC.initiative))) {
    // Bottom of the round: pick a clean lower integer
    const below = Math.floor(afterInit) - 1;
    return below < afterInit ? below : Number((afterInit - 1).toFixed(2));
  }

  const nextInit = Number(nextC.initiative);
  if (afterInit > nextInit) {
    // Prefer a clean integer strictly between nextInit and afterInit when available
    const candidateInt = Math.floor(afterInit - 0.0001);
    if (candidateInt > nextInit && candidateInt < afterInit) {
      return candidateInt;
    }
    const mid = Number(((afterInit + nextInit) / 2).toFixed(2));
    if (mid > nextInit && mid < afterInit) return mid;
    return Number((afterInit - 0.01).toFixed(2));
  }

  // Tied initiative: place right below
  return Number((afterInit - 0.01).toFixed(2));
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
    this._openRejoinMenuId = null;
    this._onOutsideRejoinClick = null;
    this._onResizeBound = foundry.utils.debounce(() => this._updateSafeBounds(), 120);
    this._resizeBound = false;
    this._boundsRafId = null;
    this._lastTurnKey = "";
    this._lastCombatId = "";
    this._lastActiveId = "";
    this._pendingFlip = null;
    this._activeAnimations = [];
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
    // Position at safe top-center BEFORE inserting into document.body so it never flashes at top-left
    this._updateSafeBounds(element);
    document.body.appendChild(element);
    return element;
  }

  setPosition() {
    this._updateSafeBounds();
    return this.position;
  }

  _updatePosition(position) {
    return position;
  }

  _removeElement(element) {
    element.remove();
  }

  render(options = {}, _legacyOptions = {}) {
    if (typeof options === "boolean") options = { force: options };
    this._captureFlipSnapshot();
    return super.render(options, _legacyOptions);
  }

  async close(options = {}) {
    this._clearHoverState();
    this._closeRejoinMenu();
    this._cancelActiveAnimations();
    this._pendingFlip = null;
    this._lastTurnKey = "";
    this._lastCombatId = "";
    this._lastActiveId = "";
    if (this._boundsRafId !== null) {
      cancelAnimationFrame(this._boundsRafId);
      this._boundsRafId = null;
    }
    if (this._resizeBound) {
      window.removeEventListener("resize", this._onResizeBound);
      this._resizeBound = false;
    }
    return super.close({ animate: false, ...options });
  }

  /* ----------------------------------------------------------------------- */
  /* Optional GPU-Only FLIP Turn Slide Animation (Zero Cost When OFF)        */
  /* ----------------------------------------------------------------------- */

  _computeTurnKey() {
    const c = game.combat;
    if (!c?.started) return "";
    return `${c.id}:${c.round ?? 0}:${c.turn ?? -1}:${c.combatant?.id || ""}`;
  }

  _cancelActiveAnimations() {
    if (!this._activeAnimations.length) return;
    for (const anim of this._activeAnimations) {
      try { anim.cancel(); } catch { /* ignore */ }
    }
    this._activeAnimations.length = 0;
  }

  _captureFlipSnapshot() {
    if (!this.controller.isTurnAnimationEnabled()) return;
    if (!this.rendered || this._collapsed || !this.element) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;

    const nextKey = this._computeTurnKey();
    const combatId = game.combat?.id || "";
    if (!nextKey || !this._lastTurnKey || this._lastCombatId !== combatId || nextKey === this._lastTurnKey) {
      return;
    }
    if (this._pendingFlip) return;

    this._cancelActiveAnimations();
    const track = this.element.querySelector(".pf2e-cd-track");
    if (!track) return;

    const rects = new Map();
    const items = track.querySelectorAll(".pf2e-cd-card[data-combatant-id], .pf2e-cd-round-divider[data-flip-key]");
    for (const el of items) {
      const key = el.dataset.combatantId || el.dataset.flipKey;
      if (!key) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0) rects.set(key, { left: r.left, width: r.width });
    }
    if (rects.size === 0) return;

    this._pendingFlip = {
      rects,
      trackWidth: track.getBoundingClientRect().width || 400,
      prevActiveId: this._lastActiveId
    };
  }

  _playPendingFlip(track) {
    const flip = this._pendingFlip;
    this._pendingFlip = null;
    if (!flip || !track || typeof Element.prototype.animate !== "function") return;

    const items = track.querySelectorAll(".pf2e-cd-card[data-combatant-id], .pf2e-cd-round-divider[data-flip-key]");
    const wrapThreshold = flip.rects.size >= 4 ? Math.max(200, Math.min(300, flip.trackWidth * 0.45)) : Infinity;
    const duration = 210;
    const easing = "cubic-bezier(0.22, 1, 0.36, 1)";

    for (const el of items) {
      const key = el.dataset.combatantId || el.dataset.flipKey;
      const old = key ? flip.rects.get(key) : null;
      if (!old) continue;

      const now = el.getBoundingClientRect();
      const dx = Math.round(old.left - now.left);
      const isNewActive = el.classList.contains("is-active") && key !== flip.prevActiveId;

      if (Math.abs(dx) < 2 && !isNewActive) continue;

      let keyframes;
      if (Math.abs(dx) > wrapThreshold) {
        const nudge = dx > 0 ? -16 : 16;
        keyframes = [
          { opacity: 0.25, transform: `translate3d(${nudge}px, 0, 0)` },
          { opacity: 1, transform: "translate3d(0, 0, 0)" }
        ];
      } else if (isNewActive) {
        keyframes = [
          { transform: `translate3d(${dx}px, 0, 0) scale(0.92)` },
          { transform: "translate3d(0, 0, 0) scale(1)" }
        ];
      } else {
        keyframes = [
          { transform: `translate3d(${dx}px, 0, 0)` },
          { transform: "translate3d(0, 0, 0)" }
        ];
      }

      try {
        const anim = el.animate(keyframes, { duration, easing });
        this._activeAnimations.push(anim);
        const cleanup = () => {
          const i = this._activeAnimations.indexOf(anim);
          if (i >= 0) this._activeAnimations.splice(i, 1);
          if (this._activeAnimations.length === 0) {
            this._syncOverflowArrows();
          }
        };
        anim.addEventListener("finish", cleanup, { once: true });
        anim.addEventListener("cancel", cleanup, { once: true });
      } catch { /* ignore */ }
    }
  }

  /* ----------------------------------------------------------------------- */
  /* Context Preparation                                                     */
  /* ----------------------------------------------------------------------- */

  async _prepareContext() {
    const combat = game.combat;
    const isGM = Boolean(game.user?.isGM);
    const nearDeathTint = this.controller.isNearDeathTintEnabled();
    const activeScale = this.controller.getActiveScale();
    const activePos = this.controller.getActivePosition();
    const hasActiveBorder = this.controller.isActiveBorderEnabled();
    const showInitiative = this.controller.isShowInitiativeEnabled();
    const imageSource = this.controller.getImageSource();
    const bgOpacity = this.controller.getBgOpacity();
    const bgAlpha = (bgOpacity / 100).toFixed(2);
    const isBgTransparent = bgOpacity <= 0;

    this._cardDataById.clear();

    if (!combat) {
      return {
        hasCombat: false,
        isGM,
        collapsed: this._collapsed,
        activeScaleClass: `active-scale-${activeScale}`,
        activePosClass: `active-pos-${activePos}`,
        entries: [],
        delayedList: []
      };
    }

    const turns = Array.isArray(combat.turns) ? combat.turns : [];
    const started = Boolean(combat.started);
    const round = Number(combat.round) || 0;
    const activeTurnIdx = started && typeof combat.turn === "number" ? combat.turn : -1;
    const activeCombatant = started ? combat.combatant : null;

    // Build ordered carousel list (each combatant appears exactly once):
    // - "left" mode:   [Active] [Upcoming ...] | R(N+1) | [Earlier ...]
    // - "center" mode: [Earlier ...] [Active] [Upcoming ...] with accurate Round boundary divider
    const rawOrdered = [];
    if (started && activeTurnIdx >= 0 && turns.length > 0) {
      if (activePos === "center" && turns.length > 1) {
        const n = turns.length;
        const beforeCount = Math.floor((n - 1) / 2);
        const startIdx = (activeTurnIdx - beforeCount + n) % n;

        for (let offset = 0; offset < n; offset++) {
          const idx = (startIdx + offset) % n;
          if (offset > 0 && idx === 0) {
            // Crossing from end of a round (n-1) to index 0 marks a round boundary
            const dividerRound = offset <= beforeCount ? round : round + 1;
            rawOrdered.push({ kind: "divider", nextRound: dividerRound });
          }
          rawOrdered.push({
            kind: "combatant",
            combatant: turns[idx],
            isActive: idx === activeTurnIdx
          });
        }
      } else {
        for (let i = activeTurnIdx; i < turns.length; i++) {
          rawOrdered.push({ kind: "combatant", combatant: turns[i], isActive: i === activeTurnIdx });
        }
        if (activeTurnIdx > 0) {
          rawOrdered.push({ kind: "divider", nextRound: round + 1 });
          for (let i = 0; i < activeTurnIdx; i++) {
            rawOrdered.push({ kind: "combatant", combatant: turns[i], isActive: false });
          }
        }
      }
    } else {
      for (const c of turns) {
        rawOrdered.push({ kind: "combatant", combatant: c, isActive: false });
      }
    }

    const entries = [];
    const delayedList = [];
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
      const isDelayed = isCombatantDelayed(c);
      const dispositionClass = getDispositionClass(tokenDoc, actor);
      const allConditions = readActorConditions(actor, isGM, isObserver);
      const visibleConditions = allConditions.slice(0, 4);
      const extraConditionCount = Math.max(0, allConditions.length - 4);
      const img = resolveCombatantImage(c, actor, tokenDoc, imageSource);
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
        isDelayed,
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
        _tooltip: {
          name,
          initDisplay,
          showNumericStats,
          showHpBar: Boolean(showHpBar && hp.hasHp),
          hp,
          isDefeated,
          isNearDeath,
          isDelayed,
          stats: showNumericStats ? readActorTooltipStats(actor) : null,
          conditions: allConditions
        }
      };

      if (isDelayed && started && !isDefeated) {
        delayedList.push({
          id: c.id,
          name,
          img,
          canControl: isOwner
        });
      }

      this._cardDataById.set(c.id, entry);
      entries.push(entry);
    }

    // Strip any leading/trailing round divider left over after filtering hidden combatants for players
    while (entries.length > 0 && entries[0].isDivider) entries.shift();
    while (entries.length > 0 && entries[entries.length - 1].isDivider) entries.pop();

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

    const canDelayActive = Boolean(
      started
      && activeCombatant
      && turns.length > 1
      && (isGM || (activeActor?.isOwner && !activeCombatant.hidden))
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
      activeScaleClass: `active-scale-${activeScale}`,
      activePosClass: `active-pos-${activePos}`,
      hasActiveBorder,
      showInitiative,
      bgAlpha,
      isBgTransparent,
      visibleCombatantCount,
      activeName,
      playerCanEndTurn,
      canDelayActive,
      hasDelayed: delayedList.length > 0,
      delayedList,
      hasUnrolledNpcs,
      hasUnrolledAny,
      entries
    };
  }

  /* ----------------------------------------------------------------------- */
  /* Safe Viewport Positioning (Never Collides with Controls or Sidebar)     */
  /* ----------------------------------------------------------------------- */

  _updateSafeBounds(targetEl = null) {
    const el = targetEl || this.element;
    if (!el) return;

    const vw = window.innerWidth || 1280;

    let safeLeft = 112;
    const controlsEl = document.querySelector("#scene-controls, #controls");
    if (controlsEl) {
      const r = controlsEl.getBoundingClientRect();
      if (r.width > 0 && r.right < vw * 0.4) {
        safeLeft = Math.max(88, Math.ceil(r.right) + 12);
      }
    }

    let safeRight = vw - 332;
    const sidebarEl = document.querySelector("#sidebar");
    if (sidebarEl) {
      const r = sidebarEl.getBoundingClientRect();
      if (r.width > 0 && r.left > vw * 0.5) {
        safeRight = Math.min(vw - 16, Math.floor(r.left) - 12);
      }
    }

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
    if (this._activeAnimations.length > 0) return;
    const track = this.element?.querySelector(".pf2e-cd-track");
    const leftBtn = this.element?.querySelector(".pf2e-cd-scroll-btn.is-left");
    const rightBtn = this.element?.querySelector(".pf2e-cd-scroll-btn.is-right");
    if (!track || !leftBtn || !rightBtn) return;

    const overflows = track.scrollWidth > track.clientWidth + 4;
    leftBtn.classList.toggle("is-visible", overflows && track.scrollLeft > 2);
    rightBtn.classList.toggle("is-visible", overflows && (track.scrollLeft + track.clientWidth) < (track.scrollWidth - 2));
  }

  _scrollActiveIntoView() {
    const track = this.element?.querySelector(".pf2e-cd-track");
    const activeCard = track?.querySelector(".pf2e-cd-card.is-active");
    if (!track || !activeCard) return;

    if (this.controller.getActivePosition() === "center") {
      const targetLeft = activeCard.offsetLeft - (track.clientWidth / 2) + (activeCard.offsetWidth / 2);
      track.scrollLeft = Math.max(0, Math.round(targetLeft));
    } else {
      track.scrollLeft = Math.max(0, activeCard.offsetLeft - 8);
    }
    this._syncOverflowArrows();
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

  applyBgOpacity(opacityPct = this.controller.getBgOpacity()) {
    const shell = this.element?.querySelector(".pf2e-cd-shell");
    if (!shell) return;
    const clamped = Math.max(0, Math.min(100, Number(opacityPct) || 0));
    shell.style.setProperty("--cd-bg-alpha", (clamped / 100).toFixed(2));
    shell.classList.toggle("is-bg-transparent", clamped <= 0);
  }

  /* ----------------------------------------------------------------------- */
  /* DOM Event Wiring (Delegated, Zero Per-Card Listener Bloat)              */
  /* ----------------------------------------------------------------------- */

  _onRender(context, options) {
    super._onRender?.(context, options);
    const root = this.element;
    if (!root) return;

    this._clearHoverState();
    this._closeRejoinMenu();
    this._updateSafeBounds();

    // Re-verify safe bounds on the next frame in case Foundry UI chrome is still settling
    if (this._boundsRafId !== null) cancelAnimationFrame(this._boundsRafId);
    this._boundsRafId = requestAnimationFrame(() => {
      this._boundsRafId = null;
      this._updateSafeBounds();
    });

    if (!this._resizeBound) {
      window.addEventListener("resize", this._onResizeBound);
      this._resizeBound = true;
    }

    const shell = root.querySelector(".pf2e-cd-shell");
    if (!shell) {
      this._pendingFlip = null;
      return;
    }

    const track = shell.querySelector(".pf2e-cd-track");
    if (track) {
      this._scrollActiveIntoView();
      this._playPendingFlip(track);
      track.addEventListener("scroll", () => this._syncOverflowArrows(), { passive: true });
      track.addEventListener("wheel", (e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          e.preventDefault();
          track.scrollLeft += e.deltaY;
          this._syncOverflowArrows();
        }
      }, { passive: false });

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

    // Single delegated click listener covering dock controls, cards, and Delayed tray
    shell.addEventListener("click", async (e) => {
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

    shell.addEventListener("dblclick", (e) => {
      if (e.target.closest("[data-cd-action]")) return;
      const card = e.target.closest(".pf2e-cd-card[data-combatant-id]");
      if (!card) return;
      const c = game.combat?.combatants?.get(card.dataset.combatantId);
      const actor = c?.actor;
      if (actor && canUserObserveActor(actor)) {
        actor.sheet?.render(true);
      }
    });

    shell.addEventListener("contextmenu", (e) => {
      const card = e.target.closest(".pf2e-cd-card[data-combatant-id]");
      if (!card) return;
      e.preventDefault();
      this._toggleTargetCombatant(card.dataset.combatantId, e);
    });

    if (!track) {
      this._pendingFlip = null;
    }
    this._lastTurnKey = this._computeTurnKey();
    this._lastCombatId = game.combat?.id || "";
    this._lastActiveId = game.combat?.started ? (game.combat.combatant?.id || "") : "";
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
      case "delay-active": {
        if (combat?.started && combat.combatant) {
          await this.controller.delayCombatant(combat.combatant.id);
        }
        break;
      }
      case "rejoin-now": {
        const cId = btn.dataset.combatantId;
        if (cId) await this.controller.rejoinCombatantNow(cId);
        break;
      }
      case "open-rejoin-menu": {
        const cId = btn.dataset.combatantId;
        if (cId) this._toggleRejoinAfterMenu(cId, btn);
        break;
      }
      case "rejoin-after-target": {
        const delayedId = btn.dataset.combatantId;
        const afterId = btn.dataset.afterId;
        this._closeRejoinMenu();
        if (delayedId && afterId) {
          await this.controller.rejoinCombatantAfter(delayedId, afterId);
        }
        break;
      }
      case "cancel-delay": {
        const cId = btn.dataset.combatantId;
        if (cId) await this.controller.cancelDelay(cId);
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

  /* ----------------------------------------------------------------------- */
  /* "Rejoin After..." Compact Picker Menu                                   */
  /* ----------------------------------------------------------------------- */

  _closeRejoinMenu() {
    this._openRejoinMenuId = null;
    const menu = this.element?.querySelector(".pf2e-cd-rejoin-menu");
    if (menu) {
      menu.classList.add("is-hidden");
      menu.innerHTML = "";
    }
    if (this._onOutsideRejoinClick) {
      document.removeEventListener("pointerdown", this._onOutsideRejoinClick, true);
      this._onOutsideRejoinClick = null;
    }
  }

  _toggleRejoinAfterMenu(delayedId, anchorBtn) {
    const menu = this.element?.querySelector(".pf2e-cd-rejoin-menu");
    if (!menu) return;
    if (this._openRejoinMenuId === delayedId) {
      this._closeRejoinMenu();
      return;
    }

    const combat = game.combat;
    if (!combat) return;
    const isGM = Boolean(game.user?.isGM);

    const targets = (combat.turns || []).filter(c => {
      if (!c || c.id === delayedId) return false;
      if (!isGM && (c.hidden || c.token?.hidden)) return false;
      return true;
    });

    const rowsHtml = targets.map(c => {
      const isObserver = canUserObserveActor(c.actor);
      const label = getVisibleCombatantName(c, c.actor, c.token, isGM, isObserver);
      const isCurrent = combat.combatant?.id === c.id;
      const initStr = c.initiative != null ? String(Math.round(Number(c.initiative) * 10) / 10) : "—";
      return `
        <button type="button" class="pf2e-cd-rejoin-opt ${isCurrent ? "is-current" : ""}" data-cd-action="rejoin-after-target" data-combatant-id="${escapeHtml(delayedId)}" data-after-id="${escapeHtml(c.id)}">
          <span class="pf2e-cd-rejoin-opt-name">${escapeHtml(label)}${isCurrent ? " (Now)" : ""}</span>
          <span class="pf2e-cd-rejoin-opt-init">${escapeHtml(initStr)}</span>
        </button>
      `;
    }).join("");

    menu.innerHTML = `
      <div class="pf2e-cd-rejoin-menu-head">Rejoin After…</div>
      <div class="pf2e-cd-rejoin-menu-list">${rowsHtml || '<div class="pf2e-cd-rejoin-empty">No other combatants</div>'}</div>
    `;
    menu.classList.remove("is-hidden");
    this._openRejoinMenuId = delayedId;

    const shellRect = this.element.getBoundingClientRect();
    const btnRect = anchorBtn.getBoundingClientRect();
    const menuW = menu.offsetWidth || 200;
    const left = Math.max(4, Math.min(shellRect.width - menuW - 4, btnRect.left - shellRect.left));
    menu.style.left = `${Math.round(left)}px`;

    this._onOutsideRejoinClick = (ev) => {
      if (!menu.contains(ev.target) && !anchorBtn.contains(ev.target)) {
        this._closeRejoinMenu();
      }
    };
    document.addEventListener("pointerdown", this._onOutsideRejoinClick, true);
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

    if (game.user?.isGM || token.visible) {
      try {
        canvas.animatePan({ x: token.center.x, y: token.center.y, duration: 200 });
      } catch { /* ignore */ }
    }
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

    if (data.isDelayed) {
      statsRows.push(`<div class="pf2e-cd-tip-stat is-delayed"><i class="fa-solid fa-hourglass-half"></i><span>Delaying Turn</span></div>`);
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
/* Lifecycle Controller & PF2e Delay / Rejoin Execution                      */
/* ------------------------------------------------------------------------- */

class CombatDockController {
  constructor() {
    this._app = null;
    this._baseHooks = [];
    this._combatHooks = [];
    this._combatActorIds = new Set();
    this._renderTimer = null;
    this._socketHandlerBound = null;
  }

  isEnabled() {
    try {
      if (!game?.settings?.settings?.has?.(`${MODULE_ID}.${COMBAT_DOCK_ENABLE_SETTING}`)) return true;
      return Boolean(game.settings.get(MODULE_ID, COMBAT_DOCK_ENABLE_SETTING));
    } catch {
      return true;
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

  getActiveScale() {
    try {
      const val = game.settings.get(MODULE_ID, COMBAT_DOCK_ACTIVE_SCALE_SETTING);
      if (val === "normal" || val === "large" || val === "xlarge") return val;
    } catch { /* ignore */ }
    return "xlarge";
  }

  getActivePosition() {
    try {
      const val = game.settings.get(MODULE_ID, COMBAT_DOCK_ACTIVE_POS_SETTING);
      if (val === "left" || val === "center") return val;
    } catch { /* ignore */ }
    return "center";
  }

  isActiveBorderEnabled() {
    try {
      if (!game?.settings?.settings?.has?.(`${MODULE_ID}.${COMBAT_DOCK_ACTIVE_BORDER_SETTING}`)) return false;
      return Boolean(game.settings.get(MODULE_ID, COMBAT_DOCK_ACTIVE_BORDER_SETTING));
    } catch {
      return false;
    }
  }

  isShowInitiativeEnabled() {
    try {
      if (!game?.settings?.settings?.has?.(`${MODULE_ID}.${COMBAT_DOCK_SHOW_INIT_SETTING}`)) return false;
      return Boolean(game.settings.get(MODULE_ID, COMBAT_DOCK_SHOW_INIT_SETTING));
    } catch {
      return false;
    }
  }

  isTurnAnimationEnabled() {
    try {
      if (!game?.settings?.settings?.has?.(`${MODULE_ID}.${COMBAT_DOCK_ANIMATE_SETTING}`)) return true;
      return Boolean(game.settings.get(MODULE_ID, COMBAT_DOCK_ANIMATE_SETTING));
    } catch {
      return true;
    }
  }

  getImageSource() {
    try {
      const val = game.settings.get(MODULE_ID, COMBAT_DOCK_IMAGE_SOURCE_SETTING);
      if (val === "token" || val === "portrait" || val === "pc-portrait") return val;
    } catch { /* ignore */ }
    return "portrait";
  }

  getBgOpacity() {
    try {
      if (!game?.settings?.settings?.has?.(`${MODULE_ID}.${COMBAT_DOCK_BG_OPACITY_SETTING}`)) return 0;
      const val = Number(game.settings.get(MODULE_ID, COMBAT_DOCK_BG_OPACITY_SETTING));
      if (Number.isFinite(val)) return Math.max(0, Math.min(100, Math.round(val)));
    } catch { /* ignore */ }
    return 0;
  }

  applyBgOpacity(val = this.getBgOpacity()) {
    if (this._app?.rendered) {
      this._app.applyBgOpacity(val);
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

  async enable() {
    await ensureCombatDockStylesheet();
    if (!this.isEnabled()) return;
    this._bindBaseHooks();
    this._bindSocket();
    this.sync();
  }

  disable() {
    this._unbindAllHooks();
    this._unbindSocket();
    if (this._renderTimer) {
      clearTimeout(this._renderTimer);
      this._renderTimer = null;
    }
    this._combatActorIds.clear();
    if (this._app?.rendered) {
      this._app.close({ animate: false });
    }
  }

  /* ----------------------------------------------------------------------- */
  /* PF2e Delay & Rejoin Turn Logic                                          */
  /* ----------------------------------------------------------------------- */

  /**
   * Mark a combatant as Delaying and advance the turn if it is currently their turn.
   */
  async delayCombatant(combatantId) {
    const combat = game.combat;
    if (!combat?.started) return false;
    const combatant = combat.combatants?.get(combatantId);
    if (!combatant) return false;

    const isGM = Boolean(game.user?.isGM);
    const isActiveOwner = Boolean(combatant.actor?.isOwner && combat.combatant?.id === combatant.id);
    if (!isGM && !isActiveOwner) return false;

    try {
      await combatant.update({ [`flags.${MODULE_ID}.${DELAY_FLAG_KEY}`]: true });
      if (combat.combatant?.id === combatant.id) {
        await combat.nextTurn();
      }
      return true;
    } catch (err) {
      console.warn("PF2e Awesome GM Utilities | Failed to delay combatant:", err);
      return false;
    }
  }

  /**
   * Clear a combatant's Delayed flag without changing their initiative.
   */
  async cancelDelay(combatantId) {
    const combat = game.combat;
    const combatant = combat?.combatants?.get(combatantId);
    if (!combatant) return false;
    if (!game.user?.isGM && !combatant.actor?.isOwner) return false;

    try {
      await combatant.update({ [`flags.${MODULE_ID}.${DELAY_FLAG_KEY}`]: false });
      return true;
    } catch (err) {
      console.warn("PF2e Awesome GM Utilities | Failed to cancel delay:", err);
      return false;
    }
  }

  /**
   * Rejoin combat right after the current combatant finishes their turn
   * (preserves the active combatant's turn so the delayed combatant acts next).
   */
  async rejoinCombatantNow(delayedId) {
    const combat = game.combat;
    if (!combat?.started || !combat.combatant) return false;
    const delayed = combat.combatants?.get(delayedId);
    if (!delayed) return false;

    const currentId = combat.combatant.id;
    if (currentId === delayedId) {
      return this.cancelDelay(delayedId);
    }

    if (game.user?.isGM) {
      return this.rejoinCombatantAfter(delayedId, currentId);
    }

    if (!delayed.actor?.isOwner) return false;
    return this._emitPlayerRejoinRequest(delayedId, currentId);
  }

  /**
   * Rejoin a delayed combatant cleanly right after `afterId` in initiative order,
   * keeping the currently active combatant's turn anchored without interrupting them.
   */
  async rejoinCombatantAfter(delayedId, afterId) {
    const combat = game.combat;
    if (!combat?.started) return false;
    const delayed = combat.combatants?.get(delayedId);
    const afterC = combat.combatants?.get(afterId);
    if (!delayed || !afterC || delayed.id === afterC.id) return false;

    if (!game.user?.isGM) {
      if (!delayed.actor?.isOwner) return false;
      return this._emitPlayerRejoinRequest(delayedId, afterId);
    }

    const activeBeforeId = combat.combatant?.id || null;
    const newInit = computeInitiativeAfter(combat, delayedId, afterId);
    if (newInit === null) return false;

    try {
      await combat.updateEmbeddedDocuments("Combatant", [{
        _id: delayed.id,
        initiative: newInit,
        [`flags.${MODULE_ID}.${DELAY_FLAG_KEY}`]: false
      }]);

      // Keep the active turn anchored to whoever was already acting after Foundry re-sorts `combat.turns`
      if (activeBeforeId) {
        const nextIdx = combat.turns.findIndex(c => c.id === activeBeforeId);
        if (nextIdx >= 0 && combat.turn !== nextIdx) {
          await combat.update(
            { turn: nextIdx },
            { turnEvents: false, advanceTime: 0, direction: 0 }
          );
        }
      }

      return true;
    } catch (err) {
      console.warn("PF2e Awesome GM Utilities | Failed to rejoin delayed combatant:", err);
      return false;
    }
  }

  _emitPlayerRejoinRequest(delayedId, afterId) {
    const activeGM = game.users?.activeGM || game.users?.find(u => u.isGM && u.active);
    if (!activeGM || !game.socket) {
      ui.notifications?.warn("No active GM is connected to reposition your initiative.");
      return false;
    }
    game.socket.emit(SOCKET_EVENT, {
      action: "combatDockRejoinAfter",
      combatId: game.combat?.id,
      delayedId,
      afterId,
      senderId: game.user.id
    });
    return true;
  }

  _bindSocket() {
    if (this._socketHandlerBound || !game.socket) return;
    this._socketHandlerBound = async (payload) => {
      if (!payload || payload.action !== "combatDockRejoinAfter") return;
      const isActiveGM = typeof game.user?.isActiveGM === "boolean"
        ? game.user.isActiveGM
        : Boolean(game.user?.isGM);
      if (!isActiveGM) return;

      const combat = game.combat;
      if (!combat || combat.id !== payload.combatId) return;
      const delayed = combat.combatants?.get(payload.delayedId);
      const sender = game.users?.get(payload.senderId);
      if (!delayed || !sender) return;

      // Validate that the requesting player actually owns this combatant's actor
      const ownsActor = Boolean(
        sender.isGM
        || delayed.actor?.testUserPermission?.(sender, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER)
      );
      if (!ownsActor) return;

      await this.rejoinCombatantAfter(payload.delayedId, payload.afterId);
    };
    game.socket.on(SOCKET_EVENT, this._socketHandlerBound);
  }

  _unbindSocket() {
    if (this._socketHandlerBound && game.socket) {
      try {
        game.socket.off(SOCKET_EVENT, this._socketHandlerBound);
      } catch { /* ignore */ }
      this._socketHandlerBound = null;
    }
  }

  /* ----------------------------------------------------------------------- */
  /* Hook Lifecycle                                                          */
  /* ----------------------------------------------------------------------- */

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

    if (!_stylesheetLoaded) {
      ensureCombatDockStylesheet().then(() => {
        if (this.isEnabled() && game.combat) this.sync();
      });
      return;
    }

    if (!this._app) {
      this._app = new CombatDockApp(this);
    }
    this._app.render({ force: !this._app.rendered });
  }

  _bindBaseHooks() {
    if (this._baseHooks.length > 0) return;

    const onCombatChange = () => this._scheduleRender(35);
    const onCombatUpdate = (combat, changes) => {
      // If a full round passes and naturally lands back on a delayed combatant, clear their Delay flag
      const isActiveGM = typeof game.user?.isActiveGM === "boolean"
        ? game.user.isActiveGM
        : Boolean(game.user?.isGM);
      if (isActiveGM && combat?.started && ("turn" in changes || "round" in changes)) {
        const cur = combat.combatant;
        if (cur && isCombatantDelayed(cur)) {
          cur.update({ [`flags.${MODULE_ID}.${DELAY_FLAG_KEY}`]: false }).catch(() => {});
        }
      }
      this._scheduleRender(35);
    };
    const onCombatDelete = () => this._scheduleRender(20);

    this._baseHooks.push(
      { hook: "createCombat", id: Hooks.on("createCombat", onCombatChange) },
      { hook: "updateCombat", id: Hooks.on("updateCombat", onCombatUpdate) },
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
