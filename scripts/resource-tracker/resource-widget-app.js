/**
 * PF2e Awesome GM Utilities - Floating Trackers HUD Widget
 * Compact, draggable HUD overlay displaying pinned party resources, clocks,
 * and affliction trackers live on screen for GMs and players.
 */

import {
  MODULE_ID,
  COLOR_THEMES,
  PF2E_XP_AWARDS,
  getReputationTier,
  NPC_ATTITUDES,
  getAttitudeInfo
} from "../constants.js";
import { ResourceTrackerApp } from "./resource-tracker-app.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class ResourceWidgetApp extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(options = {}) {
    super(options);

    this._isCollapsed = Boolean(game.settings.get(MODULE_ID, "resourceWidgetCollapsed"));
    this._currentPosition = { left: 18, top: 320 };
    this._isDragging = false;
    this._dragStartX = 0;
    this._dragStartY = 0;
    this._dragStartLeft = 0;
    this._dragStartTop = 0;
    this._onPointerMoveBound = null;
    this._onPointerUpBound = null;
    this._userClosed = false;
    this._savedScrollTop = 0;
    this._isRestoringScroll = false;
  }

  static DEFAULT_OPTIONS = {
    id: "pf2e-resource-widget",
    tag: "div",
    classes: ["pf2e-gm-utility", "pf2e-resource-widget-window"],
    window: {
      frame: false,
      positioned: false,
      resizable: false,
      minimizable: false
    },
    position: {
      width: "auto",
      height: "auto",
      left: 18,
      top: 320
    }
  };

  static PARTS = {
    main: {
      template: `modules/${MODULE_ID}/templates/resource-widget.hbs`,
      scrollable: [".widget-body"]
    }
  };

  /* ------------------------------------------------------------------------- */
  /* Lifecycle & DOM Mounting                                                  */
  /* ------------------------------------------------------------------------- */

  /**
   * Mount the HUD element directly to document.body,
   * bypassing Foundry's #interface flex container which traps it to the right of chat.
   * @param {HTMLElement} element
   * @returns {HTMLElement}
   */
  _insertElement(element) {
    document.body.appendChild(element);
    return element;
  }

  /**
   * Cleanly remove the HUD element from the DOM on close.
   * @param {HTMLElement} element
   */
  _removeElement(element) {
    element.remove();
  }

  /**
   * Safe render wrapper ensuring compatibility with boolean and object invocations,
   * restoring saved floating coordinates.
   * @param {object|boolean} options
   * @param {object} [_legacyOptions]
   */
  render(options = {}, _legacyOptions = {}) {
    if (typeof options === "boolean") {
      options = { force: options };
    }

    if (options?.force) {
      this._userClosed = false;
    }

    try {
      const saved = game.settings.get(MODULE_ID, "resourceWidgetPosition");
      if (saved && typeof saved.left === "number" && typeof saved.top === "number") {
        const maxLeft = typeof window !== "undefined" ? Math.max(0, window.innerWidth - 60) : 1000;
        const maxTop = typeof window !== "undefined" ? Math.max(0, window.innerHeight - 40) : 800;
        this._currentPosition.left = Math.max(0, Math.min(maxLeft, saved.left));
        this._currentPosition.top = Math.max(0, Math.min(maxTop, saved.top));
      } else {
        this._currentPosition.left = 18;
        this._currentPosition.top = 320;
      }
    } catch (e) {
      // Setting may not be registered yet during early init
      this._currentPosition.left = 18;
      this._currentPosition.top = 320;
    }

    if (this.element && !this._isRestoringScroll) {
      const body = this.element.querySelector(".widget-body");
      if (body && body.scrollHeight > body.clientHeight) {
        this._savedScrollTop = body.scrollTop;
      }
    }

    return super.render(options, _legacyOptions);
  }

  /**
   * Toggle opening or closing of the floating widget.
   */
  toggle() {
    if (this.rendered) {
      this._userClosed = true;
      this.close();
    } else {
      this._userClosed = false;
      this.render({ force: true });
    }
  }

  _cleanupDrag() {
    this._isDragging = false;
    if (this._onPointerMoveBound) {
      window.removeEventListener("pointermove", this._onPointerMoveBound);
      this._onPointerMoveBound = null;
    }
    if (this._onPointerUpBound) {
      window.removeEventListener("pointerup", this._onPointerUpBound);
      window.removeEventListener("pointercancel", this._onPointerUpBound);
      this._onPointerUpBound = null;
    }
    this.element?.classList?.remove("dragging");
  }

  /**
   * Safely closes the widget immediately (no fade animation lag) and cleans up drag listeners.
   */
  async close(options = {}) {
    if (options?.userInitiated !== false) {
      this._userClosed = true;
    }
    this._cleanupDrag();
    return super.close({ animate: false, ...options });
  }

  /* ------------------------------------------------------------------------- */
  /* Context Preparation                                                       */
  /* ------------------------------------------------------------------------- */

  /**
   * Prepares template data for the floating HUD.
   * GMs see all pinned or player-visible trackers.
   * Players see any tracker marked visible to players.
   * @param {object} _options
   * @returns {Promise<object>}
   */
  async _prepareContext(_options) {
    const rawTrackers = game.settings.get(MODULE_ID, "resourceTrackers") || [];
    const isGM = game.user.isGM;

    // Filter trackers based on permission & pinning:
    // GMs see all pinned or player-visible trackers.
    // Players see any tracker marked visible to players.
    const filtered = rawTrackers.filter(t => {
      if (isGM) {
        return Boolean(t.isPinned || t.visibleToPlayers);
      }
      return Boolean(t.visibleToPlayers);
    });

    // Enrich each visible tracker for display
    const trackers = filtered.map((t) => {
      const theme = COLOR_THEMES[t.color] || COLOR_THEMES.gold;

      // Linked player character
      let linkedActor = null;
      if (t.actorId) {
        const actor = game.actors.get(t.actorId);
        if (actor) {
          linkedActor = {
            id: actor.id,
            name: actor.name,
            img: actor.img || actor.prototypeToken?.texture?.src || "icons/svg/mystery-man.svg"
          };
        }
      }

      // Icon detection: image path vs fontawesome icon class
      const isImageIcon = Boolean(
        t.icon && (t.icon.includes("/") || t.icon.includes("."))
      );

      // Type flags
      const isCounter = t.type === "counter";
      const isProgress = t.type === "progress";
      const isXp = t.type === "xp";
      const isClock = t.type === "clock";
      const isStage = t.type === "stage";
      const isReputation = t.type === "reputation";
      const isAttitude = t.type === "attitude";
      const isCountdown = t.direction === "countdown";

      // Numerical range calculation
      const minVal = t.min ?? 0;
      const maxVal = t.max ?? (isXp ? 1000 : 100);
      const currentVal = t.value ?? minVal;

      // Progress bar percentage
      const range = Math.max(1, maxVal - minVal);
      const progressPercent = Math.min(
        100,
        Math.max(0, Math.round(((currentVal - minVal) / range) * 100))
      );

      const isXpLevelReady = Boolean(isXp && currentVal >= maxVal);
      const xpLevelUpTooltip = isXp
        ? game.i18n.format("PF2E_AWESOME_GM.ResourceTracker.Xp.LevelUpTooltip", { max: maxVal })
        : "";

      // Clock slice data
      let clockSlices = [];
      if (isClock) {
        const totalSegments = t.clockSegments || 6;
        const clampedVal = Math.min(totalSegments, Math.max(0, currentVal));
        clockSlices = ResourceTrackerApp._generateClockSlices(
          totalSegments,
          clampedVal,
          theme.border || theme.color
        );
      }

      // Stage affliction data
      let stages = [];
      let currentStageName = "";
      let currentStageEffect = "";
      if (isStage) {
        const rawStages = t.stages && t.stages.length > 0 ? t.stages : [
          { stage: 1, name: "Stage 1", effect: "" },
          { stage: 2, name: "Stage 2", effect: "" },
          { stage: 3, name: "Stage 3", effect: "" },
          { stage: 4, name: "Stage 4", effect: "" },
          { stage: 5, name: "Stage 5", effect: "" }
        ];

        const maxStage = rawStages.length;
        const activeStageNum = Math.min(maxStage, Math.max(1, currentVal));
        stages = rawStages.map(s => ({
          stage: s.stage,
          name: s.name || `Stage ${s.stage}`,
          effect: s.effect || "",
          isCurrent: s.stage === activeStageNum,
          isCompleted: s.stage < activeStageNum
        }));

        const activeStage = rawStages.find(s => s.stage === activeStageNum) || rawStages[0];
        currentStageName = activeStage.name || `Stage ${activeStageNum}`;
        currentStageEffect = activeStage.effect || "";
      }

      // Reputation data (-50 to +50)
      let reputationTier = null;
      let repPercentPositive = 0;
      let repPercentNegative = 0;
      if (isReputation) {
        reputationTier = getReputationTier(currentVal);
        const posMax = Math.max(1, maxVal);
        const negMin = Math.abs(Math.min(-1, minVal));
        if (currentVal >= 0) {
          repPercentPositive = Math.min(100, Math.max(0, Math.round((currentVal / posMax) * 100)));
        } else {
          repPercentNegative = Math.min(100, Math.max(0, Math.round((Math.abs(currentVal) / negMin) * 100)));
        }
      }

      // NPC Attitude data (1 to 5)
      let attitudeInfo = null;
      let attitudes = [];
      if (isAttitude) {
        attitudeInfo = getAttitudeInfo(currentVal);
        attitudes = NPC_ATTITUDES.map(att => ({
          ...att,
          isCurrent: att.value === attitudeInfo.value
        }));
      }

      return {
        ...t,
        max: maxVal,
        theme,
        linkedActor,
        isImageIcon,
        isCounter,
        isProgress,
        isXp,
        isXpLevelReady,
        xpLevelUpTooltip,
        xpAwards: isXp ? PF2E_XP_AWARDS : [],
        isClock,
        isStage,
        isReputation,
        isAttitude,
        isCountdown,
        progressPercent,
        clockSlices,
        stages,
        currentStageName,
        currentStageEffect,
        reputationTier,
        repPercentPositive,
        repPercentNegative,
        attitudeInfo,
        attitudes
      };
    });

    return {
      trackers,
      hasTrackers: trackers.length > 0,
      isCollapsed: this._isCollapsed,
      isGM: isGM
    };
  }

  /* ------------------------------------------------------------------------- */
  /* Event Listeners & Drag Handling                                           */
  /* ------------------------------------------------------------------------- */

  _onRender(context, options) {
    super._onRender(context, options);
    const root = this.element;
    if (!root) return;

    // Safety: Ensure mounted directly into document.body to escape any parent flex/grid styling
    if (root.parentElement !== document.body) {
      document.body.appendChild(root);
    }

    // Force fixed viewport positioning so it floats freely under the left tools menu
    const targetLeft = typeof this._currentPosition?.left === "number" ? this._currentPosition.left : 18;
    const targetTop = typeof this._currentPosition?.top === "number" ? this._currentPosition.top : 320;

    root.style.setProperty("position", "fixed", "important");
    root.style.setProperty("left", `${targetLeft}px`, "important");
    root.style.setProperty("top", `${targetTop}px`, "important");
    root.style.setProperty("right", "auto", "important");
    root.style.setProperty("bottom", "auto", "important");
    root.style.setProperty("width", "auto", "important");
    root.style.setProperty("height", "auto", "important");
    root.style.setProperty("z-index", "70", "important");

    // Custom Draggable Header handling
    const dragHandle = root.querySelector("[data-drag-handle]");
    if (dragHandle) {
      dragHandle.addEventListener("pointerdown", (e) => {
        // Ignore if clicking on interactive control buttons in header
        if (e.target.closest("button") || e.target.closest("a") || e.target.closest("input")) {
          return;
        }
        e.preventDefault();
        this._startDrag(e);
      });

      // Double-click header to toggle collapse / expand (standard Foundry minimize behavior)
      dragHandle.addEventListener("dblclick", async (e) => {
        if (e.target.closest("button") || e.target.closest("a") || e.target.closest("input")) return;
        e.preventDefault();
        e.stopPropagation();
        await this.toggleCollapse();
      });
    }

    // Preserve scroll position on scrollable HUD tracker body across updates
    const widgetBody = root.querySelector(".widget-body");
    if (widgetBody) {
      const targetScroll = Math.max(0, Number(this._savedScrollTop) || 0);
      if (targetScroll > 0) {
        const token = (this._scrollRestoreToken = (this._scrollRestoreToken || 0) + 1);
        this._isRestoringScroll = true;
        widgetBody.scrollTop = targetScroll;
        requestAnimationFrame(() => {
          if (widgetBody.isConnected) {
            widgetBody.scrollTop = targetScroll;
          }
          if (this._scrollRestoreToken === token) {
            this._isRestoringScroll = false;
          }
        });
      }
      widgetBody.addEventListener("scroll", () => {
        if (!this._isRestoringScroll) {
          this._savedScrollTop = widgetBody.scrollTop;
        }
      }, { passive: true });
    }

    // Attach data-action click listeners
    root.querySelectorAll("[data-action]").forEach(el => {
      el.addEventListener("click", this._handleActionClick.bind(this));
    });
  }

  /**
   * Toggle between minimized (header bar only) and maximized (full tracker list) immediately.
   */
  toggleCollapse() {
    this._isCollapsed = !this._isCollapsed;
    this.render({ force: false });
    Promise.resolve(game.settings.set(MODULE_ID, "resourceWidgetCollapsed", this._isCollapsed))
      .catch((err) => {
        console.warn("PF2e Awesome GM Utilities | Failed to save collapsed state:", err);
      });
  }

  /**
   * Reset widget coordinates directly below the left tools menu (x: 18, y: 320).
   */
  async resetPosition() {
    const defaultPos = { left: 18, top: 320 };
    this._currentPosition = { ...defaultPos };

    if (this.element) {
      if (this.element.parentElement !== document.body) {
        document.body.appendChild(this.element);
      }
      this.element.style.setProperty("position", "fixed", "important");
      this.element.style.setProperty("left", `${defaultPos.left}px`, "important");
      this.element.style.setProperty("top", `${defaultPos.top}px`, "important");
      this.element.style.setProperty("right", "auto", "important");
      this.element.style.setProperty("bottom", "auto", "important");
      this.element.style.setProperty("width", "auto", "important");
      this.element.style.setProperty("height", "auto", "important");
    }

    try {
      await game.settings.set(MODULE_ID, "resourceWidgetPosition", defaultPos);
    } catch (err) {
      console.warn("PF2e Awesome GM Utilities | Failed to save reset position:", err);
    }

    ui.notifications.info("Trackers HUD reset under left menu.");
  }

  /**
   * Initializes smooth pointer tracking for moving the floating widget.
   * @param {PointerEvent} e
   */
  _startDrag(e) {
    this._cleanupDrag();
    this._isDragging = true;
    this._dragStartX = e.clientX;
    this._dragStartY = e.clientY;

    const rect = this.element.getBoundingClientRect();
    this._dragStartLeft = rect.left;
    this._dragStartTop = rect.top;

    this.element.classList.add("dragging");

    this._onPointerMoveBound = (evt) => {
      if (!this._isDragging) return;
      const deltaX = evt.clientX - this._dragStartX;
      const deltaY = evt.clientY - this._dragStartY;

      const newLeft = Math.max(0, Math.min(window.innerWidth - 60, this._dragStartLeft + deltaX));
      const newTop = Math.max(0, Math.min(window.innerHeight - 40, this._dragStartTop + deltaY));

      this._currentPosition.left = newLeft;
      this._currentPosition.top = newTop;

      if (this.element) {
        this.element.style.setProperty("left", `${newLeft}px`, "important");
        this.element.style.setProperty("top", `${newTop}px`, "important");
        this.element.style.setProperty("right", "auto", "important");
        this.element.style.setProperty("bottom", "auto", "important");
      }
    };

    this._onPointerUpBound = async (_evt) => {
      if (!this._isDragging) return;
      const rectEl = this.element?.getBoundingClientRect?.();
      this._cleanupDrag();
      if (!rectEl) return;

      const pos = {
        left: Math.round(rectEl.left),
        top: Math.round(rectEl.top)
      };

      try {
        await game.settings.set(MODULE_ID, "resourceWidgetPosition", pos);
      } catch (err) {
        console.warn("PF2e Awesome GM Utilities | Failed to save widget position:", err);
      }
    };

    window.addEventListener("pointermove", this._onPointerMoveBound);
    window.addEventListener("pointerup", this._onPointerUpBound);
    window.addEventListener("pointercancel", this._onPointerUpBound);
  }

  _onClose(options) {
    this._cleanupDrag();
    return super._onClose(options);
  }

  /* ------------------------------------------------------------------------- */
  /* Action Handling                                                           */
  /* ------------------------------------------------------------------------- */

  /**
   * Handles user clicks on interactive widget actions.
   * @param {MouseEvent} event
   */
  async _handleActionClick(event) {
    const actionEl = event.currentTarget;
    const action = actionEl.dataset.action;
    const trackerId = actionEl.dataset.id;

    event.preventDefault();
    event.stopPropagation();

    switch (action) {
      case "toggle-collapse": {
        await this.toggleCollapse();
        break;
      }

      case "close-widget": {
        this.close();
        break;
      }

      case "open-manager": {
        if (game.pf2eAwesomeGmUtilities?.resourceTracker) {
          game.pf2eAwesomeGmUtilities.resourceTracker.render({ force: true });
        }
        break;
      }

      case "reset-position": {
        await this.resetPosition();
        break;
      }

      case "adjust-value": {
        if (!game.user.isGM) return;
        const delta = parseInt(actionEl.dataset.delta, 10) || 0;
        await game.pf2eAwesomeGmUtilities?.resourceTracker?.adjust(trackerId, delta);
        break;
      }

      case "xp-level-up": {
        if (!game.user.isGM) return;
        await game.pf2eAwesomeGmUtilities?.resourceTracker?.app?.levelUpXp(trackerId);
        break;
      }

      case "set-clock-segment": {
        if (!game.user.isGM) return;
        const seg = parseInt(actionEl.dataset.segment, 10);
        await game.pf2eAwesomeGmUtilities?.resourceTracker?.app?.setClockSegment(trackerId, seg);
        break;
      }

      case "set-stage": {
        if (!game.user.isGM) return;
        const stageNum = parseInt(actionEl.dataset.stage, 10);
        await game.pf2eAwesomeGmUtilities?.resourceTracker?.setValue(trackerId, stageNum);
        break;
      }

      case "set-attitude": {
        if (!game.user.isGM) return;
        const attVal = parseInt(actionEl.dataset.value, 10);
        await game.pf2eAwesomeGmUtilities?.resourceTracker?.setValue(trackerId, Number.isNaN(attVal) ? 3 : attVal);
        break;
      }
    }
  }
}
