/**
 * PF2e Awesome GM Utilities - Resource & Subsystem Tracker App
 * Floating ApplicationV2 window for tracking party resources (food, water, supplies),
 * subsystem metrics (Victory Points, infiltration prep, alert clocks, doom countdowns),
 * and per-PC meters (sanity/stress, disease/curse stages).
 */

import {
  MODULE_ID,
  COLOR_THEMES,
  DEFAULT_RESOURCE_PRESETS,
  DEFAULT_RESOURCE_TRACKERS,
  PF2E_XP_AWARDS,
  REPUTATION_TIERS,
  getReputationTier,
  NPC_ATTITUDES,
  getAttitudeInfo
} from "../constants.js";
import { escapeHtml } from "../utils.js";
import { ResourceConfigDialog } from "./resource-config-dialog.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class ResourceTrackerApp extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(options = {}) {
    super(options);

    this._activeCategory = "all"; // 'all' | 'party' | 'subsystem' | 'actor'
    this._filterQuery = "";
    this._onKeyDownBound = null;
    this._savedScrollTop = 0;
    this._isRestoringScroll = false;
    this._renderCount = 0;
  }

  static DEFAULT_OPTIONS = {
    id: "pf2e-resource-tracker",
    tag: "div",
    classes: ["pf2e-gm-utility", "pf2e-resource-tracker-window"],
    window: {
      frame: true,
      title: "PF2E_AWESOME_GM.ResourceTracker.Title",
      icon: "fa-solid fa-cubes-stacked",
      resizable: true,
      minimizable: true
    },
    position: {
      width: 620,
      height: "auto",
      left: 160,
      top: 120
    }
  };

  static PARTS = {
    main: {
      template: `modules/${MODULE_ID}/templates/resource-tracker.hbs`,
      scrollable: [".trackers-scroll-area"]
    }
  };

  /* ------------------------------------------------------------------------- */
  /* Lifecycle & Render Protection                                             */
  /* ------------------------------------------------------------------------- */

  /**
   * Safe render wrapper ensuring compatibility with legacy boolean invocations
   * and preserving the vertical scroll position of `.trackers-scroll-area`.
   * @param {object|boolean} options
   * @param {object} [_legacyOptions]
   */
  render(options = {}, _legacyOptions = {}) {
    if (typeof options === "boolean") {
      options = { force: options };
    }
    if (this.element && !this._isRestoringScroll) {
      const scrollArea = this.element.querySelector(".trackers-scroll-area");
      if (scrollArea && scrollArea.scrollHeight > scrollArea.clientHeight) {
        this._savedScrollTop = scrollArea.scrollTop;
      }
    }
    this._renderCount++;
    return super.render(options, _legacyOptions);
  }

  /**
   * Toggle opening or closing of the tracker window.
   */
  toggle() {
    if (this.rendered) {
      this.close();
    } else {
      this.render({ force: true });
    }
  }

  /* ------------------------------------------------------------------------- */
  /* Data Context Preparation                                                  */
  /* ------------------------------------------------------------------------- */

  /**
   * Generates SVG slice paths for radial subsystem clocks.
   * @param {number} totalSegments 4, 6, 8, 10, or 12
   * @param {number} filledSegments Current filled segments
   * @param {string} color Hex or theme color for filled slices
   * @returns {Array<object>} Slice objects with path data
   */
  static _generateClockSlices(totalSegments, filledSegments, color = "var(--pf2e-gm-cyan)") {
    const slices = [];
    const cx = 50;
    const cy = 50;
    const r = 42;
    const innerR = 10; // inner hub hole for modern donut/radial look

    for (let i = 0; i < totalSegments; i++) {
      const segNum = i + 1;
      const isFilled = segNum <= filledSegments;

      // Start at 12 o'clock (-PI / 2) and advance clockwise
      const startAngle = (i / totalSegments) * 2 * Math.PI - Math.PI / 2;
      const endAngle = ((i + 1) / totalSegments) * 2 * Math.PI - Math.PI / 2;

      // Outer arc points
      const x1 = cx + r * Math.cos(startAngle);
      const y1 = cy + r * Math.sin(startAngle);
      const x2 = cx + r * Math.cos(endAngle);
      const y2 = cy + r * Math.sin(endAngle);

      // Inner arc points
      const ix1 = cx + innerR * Math.cos(startAngle);
      const iy1 = cy + innerR * Math.sin(startAngle);
      const ix2 = cx + innerR * Math.cos(endAngle);
      const iy2 = cy + innerR * Math.sin(endAngle);

      // Construct SVG donut wedge path
      const largeArc = 0;
      const path = [
        `M ${ix1.toFixed(2)} ${iy1.toFixed(2)}`,
        `L ${x1.toFixed(2)} ${y1.toFixed(2)}`,
        `A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`,
        `L ${ix2.toFixed(2)} ${iy2.toFixed(2)}`,
        `A ${innerR} ${innerR} 0 ${largeArc} 0 ${ix1.toFixed(2)} ${iy1.toFixed(2)}`,
        "Z"
      ].join(" ");

      slices.push({
        segment: segNum,
        isFilled,
        path,
        fillColor: isFilled ? color : "rgba(255, 255, 255, 0.07)",
        strokeColor: isFilled ? "rgba(255, 255, 255, 0.4)" : "rgba(255, 255, 255, 0.15)"
      });
    }

    return slices;
  }

  /**
   * Prepares template data context.
   */
  async _prepareContext(options = {}) {
    let rawTrackers = game.settings.get(MODULE_ID, "resourceTrackers");
    if (!Array.isArray(rawTrackers)) {
      rawTrackers = foundry.utils.deepClone(DEFAULT_RESOURCE_TRACKERS);
      if (game.user?.isGM) {
        await game.settings.set(MODULE_ID, "resourceTrackers", rawTrackers);
      }
    }

    // Counts for category badges
    const allCount = rawTrackers.length;
    const partyCount = rawTrackers.filter(t => t.category === "party").length;
    const subsystemCount = rawTrackers.filter(t => t.category === "subsystem").length;
    const actorCount = rawTrackers.filter(t => t.category === "actor").length;

    // Filter trackers based on tab & search query
    let filtered = rawTrackers;
    if (this._activeCategory && this._activeCategory !== "all") {
      filtered = filtered.filter(t => t.category === this._activeCategory);
    }
    if (this._filterQuery && this._filterQuery.trim() !== "") {
      const q = this._filterQuery.trim().toLowerCase();
      filtered = filtered.filter(t =>
        (t.name && t.name.toLowerCase().includes(q)) ||
        (t.notes && t.notes.toLowerCase().includes(q))
      );
    }

    // Enriched trackers for template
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

      // PF2e XP tracker metadata
      const isXpLevelReady = Boolean(isXp && currentVal >= maxVal);
      const xpLevelUpLabel = isXp
        ? game.i18n.format("PF2E_AWESOME_GM.ResourceTracker.Xp.LevelUpBtn", { max: maxVal })
        : "";
      const xpLevelUpTooltip = isXp
        ? game.i18n.format("PF2E_AWESOME_GM.ResourceTracker.Xp.LevelUpTooltip", { max: maxVal })
        : "";

      // Clock slice data
      let clockSlices = [];
      let clockPips = [];
      let isClockFull = false;
      if (isClock) {
        const totalSegments = t.clockSegments || 6;
        const clampedVal = Math.min(totalSegments, Math.max(0, currentVal));
        isClockFull = clampedVal >= totalSegments;
        clockSlices = ResourceTrackerApp._generateClockSlices(totalSegments, clampedVal, theme.border || theme.color);

        for (let i = 1; i <= totalSegments; i++) {
          clockPips.push({
            segment: i,
            isFilled: i <= clampedVal,
            active: i === clampedVal
          });
        }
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
      let reputationTiers = [];
      if (isReputation) {
        reputationTier = getReputationTier(currentVal);
        const posMax = Math.max(1, maxVal);
        const negMin = Math.abs(Math.min(-1, minVal));
        if (currentVal >= 0) {
          repPercentPositive = Math.min(100, Math.max(0, Math.round((currentVal / posMax) * 100)));
        } else {
          repPercentNegative = Math.min(100, Math.max(0, Math.round((Math.abs(currentVal) / negMin) * 100)));
        }

        reputationTiers = REPUTATION_TIERS.map(tier => ({
          ...tier,
          isCurrent: tier.key === reputationTier.key
        }));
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
        xpLevelUpLabel,
        xpLevelUpTooltip,
        xpAwards: isXp ? PF2E_XP_AWARDS : [],
        isClock,
        isStage,
        isReputation,
        isAttitude,
        isCountdown,
        progressPercent,
        clockSlices,
        clockPips,
        isClockFull,
        stages,
        currentStageName,
        currentStageEffect,
        reputationTier,
        repPercentPositive,
        repPercentNegative,
        reputationTiers,
        attitudeInfo,
        attitudes
      };
    });

    // Quick presets dropdown list
    const presets = DEFAULT_RESOURCE_PRESETS.map(p => ({
      id: p.presetId,
      name: p.name,
      category: p.category,
      type: p.type
    }));

    return {
      trackers,
      hasTrackers: trackers.length > 0,
      activeCategory: this._activeCategory,
      filterQuery: this._filterQuery,
      allCount,
      partyCount,
      subsystemCount,
      actorCount,
      presets
    };
  }

  /* ------------------------------------------------------------------------- */
  /* DOM Event Handlers & Native Listeners                                     */
  /* ------------------------------------------------------------------------- */

  _onRender(context, options) {
    super._onRender(context, options);
    const root = this.element;
    if (!root) return;

    // Apply custom opacity if configured
    const opacity = game.settings.get(MODULE_ID, "resourceTrackerOpacity") || 100;
    root.style.opacity = `${opacity / 100}`;

    // Listen for Escape key to close the window
    if (!this._onKeyDownBound) {
      this._onKeyDownBound = (e) => {
        if (e.key === "Escape" && this.rendered) {
          e.preventDefault();
          this.close();
        }
      };
      window.addEventListener("keydown", this._onKeyDownBound);
    }

    // Scoped strictly to the container to avoid intercepting window header buttons
    const container = root.querySelector(".pf2e-resource-tracker-container") || root;

    // Preserve and track scroll position so clicking +1/-1/pips on lower trackers never jumps back to top
    const scrollArea = container.querySelector(".trackers-scroll-area");
    if (scrollArea) {
      const targetScroll = Math.max(0, Number(this._savedScrollTop) || 0);
      if (targetScroll > 0) {
        const token = (this._scrollRestoreToken = (this._scrollRestoreToken || 0) + 1);
        this._isRestoringScroll = true;
        scrollArea.scrollTop = targetScroll;
        requestAnimationFrame(() => {
          if (scrollArea.isConnected) {
            scrollArea.scrollTop = targetScroll;
          }
          if (this._scrollRestoreToken === token) {
            this._isRestoringScroll = false;
          }
        });
      }
      scrollArea.addEventListener("scroll", () => {
        if (!this._isRestoringScroll) {
          this._savedScrollTop = scrollArea.scrollTop;
        }
      }, { passive: true });
    }

    // Category Tabs
    container.querySelectorAll(".tracker-category-tab").forEach(tab => {
      tab.addEventListener("click", (e) => {
        e.preventDefault();
        const cat = tab.dataset.category || "all";
        if (cat !== this._activeCategory) {
          this._savedScrollTop = 0;
        }
        this._activeCategory = cat;
        this.render({ force: false });
      });
    });

    // Filter Search Input
    const searchInput = container.querySelector(".tracker-search-input");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        this._filterQuery = e.target.value;
        this._applyLiveFilter(container);
      });
    }

    // Quick Preset Selector
    const presetSelect = container.querySelector(".quick-preset-select");
    const addPresetBtn = container.querySelector(".btn-add-preset");
    if (addPresetBtn && presetSelect) {
      addPresetBtn.addEventListener("click", (e) => {
        e.preventDefault();
        const presetId = presetSelect.value;
        if (presetId) {
          this.openCreateDialog(presetId);
        }
      });
    }

    // Action buttons inside the tracker container
    container.querySelectorAll("[data-action]").forEach(el => {
      el.addEventListener("click", this._handleActionClick.bind(this));
    });

    // Native Drag and Drop: Drag any Item, Affliction, Monster Ability, Chat Message, or Text
    const dropZone = container.querySelector(".trackers-scroll-area") || container;
    dropZone.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    });

    dropZone.addEventListener("drop", async (e) => {
      e.preventDefault();
      e.stopPropagation();

      const rawText = e.dataTransfer.getData("text/plain");
      let dropData = null;
      try {
        dropData = JSON.parse(rawText);
      } catch (err) {
        dropData = null;
      }

      let trackerData = null;

      if (dropData?.type === "Item" && dropData?.uuid) {
        const item = await fromUuid(dropData.uuid);
        if (item) trackerData = ResourceConfigDialog.extractItemData(item);
      } else if (dropData?.type === "ChatMessage" && dropData?.id) {
        const msg = game.messages.get(dropData.id);
        if (msg) trackerData = ResourceConfigDialog.parseAfflictionFromText(msg.content, msg.flavor || "Affliction");
      } else if (dropData?.type === "Actor" && dropData?.uuid) {
        const actor = await fromUuid(dropData.uuid);
        if (actor) {
          for (const it of actor.items) {
            const candidate = ResourceConfigDialog.extractItemData(it);
            if (candidate && candidate.type === "stage") {
              trackerData = candidate;
              break;
            }
          }
        }
      } else if (rawText && typeof rawText === "string") {
        trackerData = ResourceConfigDialog.parseAfflictionFromText(rawText);
      }

      if (!trackerData) {
        ui.notifications.warn("Could not extract a resource or affliction from the dropped item/text.");
        return;
      }

      trackerData.id = `tracker-${foundry.utils.randomID(8)}`;
      trackerData.visibleToPlayers = false;
      const trackers = game.settings.get(MODULE_ID, "resourceTrackers") || [];
      trackers.push(trackerData);
      await this.saveTrackers(trackers);

      ui.notifications.info(`Added tracker for "${trackerData.name}"!`);
    });
  }

  _onClose(options) {
    if (this._onKeyDownBound) {
      window.removeEventListener("keydown", this._onKeyDownBound);
      this._onKeyDownBound = null;
    }
    super._onClose(options);
  }

  /**
   * Applies client-side live filter for instant feedback without full re-render.
   */
  _applyLiveFilter(container) {
    const query = this._filterQuery.trim().toLowerCase();
    const cards = container.querySelectorAll(".resource-tracker-card");
    cards.forEach(card => {
      const name = (card.dataset.name || "").toLowerCase();
      const notes = (card.dataset.notes || "").toLowerCase();
      const match = !query || name.includes(query) || notes.includes(query);
      card.style.display = match ? "" : "none";
    });
  }

  /**
   * Handles user clicks on interactive data-action elements.
   */
  async _handleActionClick(event) {
    const actionEl = event.currentTarget;
    const action = actionEl.dataset.action;
    const trackerId = actionEl.dataset.id;

    event.preventDefault();
    event.stopPropagation();

    switch (action) {
      case "toggle-widget":
        game.pf2eAwesomeGmUtilities?.resourceWidget?.toggle();
        break;

      case "add-tracker":
        await this.openCreateDialog();
        break;

      case "adjust-value": {
        const delta = parseInt(actionEl.dataset.delta, 10) || 0;
        await this.adjustValue(trackerId, delta);
        break;
      }

      case "xp-level-up": {
        await this.levelUpXp(trackerId);
        break;
      }

      case "set-clock-segment": {
        const seg = parseInt(actionEl.dataset.segment, 10);
        await this.setClockSegment(trackerId, seg);
        break;
      }

      case "set-stage": {
        const stageNum = parseInt(actionEl.dataset.stage, 10);
        await this.setValue(trackerId, stageNum);
        break;
      }

      case "set-reputation-tier": {
        const threshold = parseInt(actionEl.dataset.threshold, 10);
        await this.setValue(trackerId, Number.isNaN(threshold) ? 0 : threshold);
        break;
      }

      case "set-attitude": {
        const attitudeVal = parseInt(actionEl.dataset.value, 10);
        await this.setValue(trackerId, Number.isNaN(attitudeVal) ? 3 : attitudeVal);
        break;
      }

      case "reset-tracker":
        await this.resetValue(trackerId);
        break;

      case "post-chat":
        await this.postToChat(trackerId);
        break;

      case "edit-tracker":
        await this.openEditDialog(trackerId);
        break;

      case "delete-tracker":
        await this.deleteTracker(trackerId);
        break;

      case "toggle-pin":
        await this.togglePin(trackerId);
        break;

      case "toggle-visibility":
        await this.togglePlayerVisibility(trackerId);
        break;

      case "move-up":
        await this.reorderTracker(trackerId, -1);
        break;

      case "move-down":
        await this.reorderTracker(trackerId, 1);
        break;
    }
  }

  /* ------------------------------------------------------------------------- */
  /* Tracker CRUD & Persistence Operations                                     */
  /* ------------------------------------------------------------------------- */

  /**
   * Toggles whether a tracker is pinned to the floating HUD widget.
   * @param {string} id Tracker ID
   */
  async togglePin(id) {
    const trackers = game.settings.get(MODULE_ID, "resourceTrackers") || [];
    const tracker = trackers.find(t => t.id === id);
    if (!tracker) return;

    tracker.isPinned = !tracker.isPinned;
    await this.saveTrackers(trackers);

    ui.notifications.info(tracker.isPinned ? `Pinned "${tracker.name}" to HUD.` : `Unpinned "${tracker.name}" from HUD.`);
  }

  /**
   * Toggles whether a pinned tracker is visible to players on the HUD.
   * @param {string} id Tracker ID
   */
  async togglePlayerVisibility(id) {
    const trackers = game.settings.get(MODULE_ID, "resourceTrackers") || [];
    const tracker = trackers.find(t => t.id === id);
    if (!tracker) return;

    tracker.visibleToPlayers = !tracker.visibleToPlayers;
    if (tracker.visibleToPlayers) {
      tracker.isPinned = true;
    }
    await this.saveTrackers(trackers);

    if (tracker.visibleToPlayers) {
      ui.notifications.info(`"${tracker.name}" is now visible to players on their HUD.`);
    } else {
      ui.notifications.info(`"${tracker.name}" is now hidden from players.`);
    }
  }

  _getTrackerBounds(tracker) {
    if (tracker.type === "clock") return { min: 0, max: tracker.clockSegments || 6 };
    if (tracker.type === "stage") return { min: 1, max: tracker.stages?.length || 5 };
    if (tracker.type === "attitude") return { min: 1, max: 5 };
    if (tracker.type === "reputation") return { min: tracker.min ?? -50, max: tracker.max ?? 50 };
    if (tracker.type === "xp") return { min: tracker.min ?? 0, max: Number.POSITIVE_INFINITY };
    return { min: tracker.min ?? 0, max: tracker.max ?? 100 };
  }

  /**
   * Subtracts one level threshold (e.g. 1000 XP) while preserving carryover XP.
   * @param {string} id Tracker ID
   */
  async levelUpXp(id) {
    const trackers = game.settings.get(MODULE_ID, "resourceTrackers") || [];
    const tracker = trackers.find(t => t.id === id);
    if (!tracker || tracker.type !== "xp") return;

    const min = tracker.min ?? 0;
    const threshold = Math.max(1, Number(tracker.max) || 1000);
    const current = Number(tracker.value) || 0;
    tracker.value = Math.max(min, current - threshold);

    await this.saveTrackers(trackers);
  }

  /**
   * Adjusts the tracker's current value by delta (+1, -1, +5, -5).
   * @param {string} id Tracker ID
   * @param {number} delta Amount to change
   */
  async adjustValue(id, delta) {
    const trackers = game.settings.get(MODULE_ID, "resourceTrackers") || [];
    const tracker = trackers.find(t => t.id === id);
    if (!tracker) return;

    const { min, max } = this._getTrackerBounds(tracker);
    const current = tracker.value ?? (tracker.type === "reputation" ? 0 : min);
    tracker.value = Math.min(max, Math.max(min, current + delta));

    await this.saveTrackers(trackers);
  }

  /**
   * Sets tracker directly to a specific value.
   * @param {string} id Tracker ID
   * @param {number} val Desired value
   */
  async setValue(id, val) {
    const trackers = game.settings.get(MODULE_ID, "resourceTrackers") || [];
    const tracker = trackers.find(t => t.id === id);
    if (!tracker) return;

    const { min, max } = this._getTrackerBounds(tracker);
    tracker.value = Math.min(max, Math.max(min, val));
    await this.saveTrackers(trackers);
  }

  /**
   * Clicking a clock segment: if clicking the current segment, un-fill by 1;
   * otherwise fill up to that segment.
   * @param {string} id
   * @param {number} segment
   */
  async setClockSegment(id, segment) {
    const trackers = game.settings.get(MODULE_ID, "resourceTrackers") || [];
    const tracker = trackers.find(t => t.id === id);
    if (!tracker || tracker.type !== "clock") return;

    const max = tracker.clockSegments || 6;
    if (tracker.value === segment) {
      // Toggle down by 1
      tracker.value = Math.max(0, segment - 1);
    } else {
      tracker.value = Math.min(max, Math.max(0, segment));
    }

    await this.saveTrackers(trackers);
  }

  /**
   * Resets tracker value to initial baseline.
   * Countup resets to min; Countdown resets to max.
   * @param {string} id
   */
  async resetValue(id) {
    const trackers = game.settings.get(MODULE_ID, "resourceTrackers") || [];
    const tracker = trackers.find(t => t.id === id);
    if (!tracker) return;

    if (tracker.type === "clock") {
      tracker.value = tracker.direction === "countdown" ? (tracker.clockSegments || 6) : 0;
    } else if (tracker.type === "stage") {
      tracker.value = 1;
    } else if (tracker.type === "attitude") {
      tracker.value = 3;
    } else if (tracker.type === "reputation") {
      tracker.value = 0;
    } else if (tracker.type === "xp") {
      tracker.value = tracker.min ?? 0;
    } else {
      tracker.value = tracker.direction === "countdown" ? (tracker.max ?? 100) : (tracker.min ?? 0);
    }

    await this.saveTrackers(trackers);
  }

  /**
   * Opens dialog to create a new tracker, optionally seeded with a preset.
   * @param {string|null} [presetId]
   */
  async openCreateDialog(presetId = null) {
    let initialData = null;
    if (presetId) {
      const preset = DEFAULT_RESOURCE_PRESETS.find(p => p.presetId === presetId);
      if (preset) {
        initialData = foundry.utils.deepClone(preset);
        initialData.id = `tracker-${foundry.utils.randomID(8)}`;
        initialData.isPinned = false;
        initialData.visibleToPlayers = false;
      }
    }

    await ResourceConfigDialog.open(initialData, async (newTracker) => {
      const trackers = game.settings.get(MODULE_ID, "resourceTrackers") || [];
      trackers.push(newTracker);
      await this.saveTrackers(trackers);
      ui.notifications.info(
        game.i18n.format("PF2E_AWESOME_GM.ResourceTracker.Notifications.Saved", { name: newTracker.name })
      );
    });
  }

  /**
   * Opens dialog to edit an existing tracker.
   * @param {string} id
   */
  async openEditDialog(id) {
    const initialTrackers = game.settings.get(MODULE_ID, "resourceTrackers") || [];
    const tracker = initialTrackers.find(t => t.id === id);
    if (!tracker) return;

    await ResourceConfigDialog.open(
      tracker,
      async (updatedTracker) => {
        const freshTrackers = foundry.utils.deepClone(game.settings.get(MODULE_ID, "resourceTrackers") || []);
        const idx = freshTrackers.findIndex(t => t.id === id);
        if (idx >= 0) {
          freshTrackers[idx] = updatedTracker;
          await this.saveTrackers(freshTrackers);
          ui.notifications.info(
            game.i18n.format("PF2E_AWESOME_GM.ResourceTracker.Notifications.Saved", { name: updatedTracker.name })
          );
        }
      },
      async (deleteId) => {
        await this.deleteTracker(deleteId);
      }
    );
  }

  /**
   * Deletes a tracker from the list.
   * @param {string} id
   */
  async deleteTracker(id) {
    const trackers = game.settings.get(MODULE_ID, "resourceTrackers") || [];
    const tracker = trackers.find(t => t.id === id);
    if (!tracker) return;

    const confirmMsg = `<p>${game.i18n.localize("PF2E_AWESOME_GM.ResourceTracker.DeleteConfirm")}</p><p><strong>${escapeHtml(tracker.name)}</strong></p>`;
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: game.i18n.localize("PF2E_AWESOME_GM.ResourceTracker.DeleteTracker"), icon: "fa-solid fa-trash" },
      content: confirmMsg,
      rejectClose: false
    });

    if (!confirmed) return;

    const freshTrackers = game.settings.get(MODULE_ID, "resourceTrackers") || [];
    const remaining = freshTrackers.filter(t => t.id !== id);
    await this.saveTrackers(remaining);
    ui.notifications.info(
      game.i18n.format("PF2E_AWESOME_GM.ResourceTracker.Notifications.Deleted", { name: tracker.name })
    );
  }

  /**
   * Reorders a tracker within the list.
   * @param {string} id
   * @param {number} delta -1 for up, 1 for down
   */
  async reorderTracker(id, delta) {
    const trackers = foundry.utils.deepClone(game.settings.get(MODULE_ID, "resourceTrackers") || []);
    const idx = trackers.findIndex(t => t.id === id);
    if (idx < 0) return;

    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= trackers.length) return;

    const [moved] = trackers.splice(idx, 1);
    trackers.splice(targetIdx, 0, moved);

    await this.saveTrackers(trackers);
  }

  /**
   * Saves updated trackers array to world settings and re-renders window.
   * @param {Array<object>} trackers
   */
  async saveTrackers(trackers) {
    // Capture current scroll before updating settings (since settings.onChange triggers render)
    if (this.element && !this._isRestoringScroll) {
      const scrollArea = this.element.querySelector(".trackers-scroll-area");
      if (scrollArea && scrollArea.scrollHeight > scrollArea.clientHeight) {
        this._savedScrollTop = scrollArea.scrollTop;
      }
    }
    const renderCountBefore = this._renderCount;
    await game.settings.set(MODULE_ID, "resourceTrackers", trackers);
    // Avoid double-rendering if settings.onChange already queued a render
    if (this._renderCount === renderCountBefore && this.rendered) {
      this.render({ force: false });
    }
  }

  /* ------------------------------------------------------------------------- */
  /* Chat Dispatch Integration                                                 */
  /* ------------------------------------------------------------------------- */

  /**
   * Posts an authentic PF2e formatted card to game chat with the tracker's current status.
   * @param {string} id
   */
  async postToChat(id) {
    const trackers = game.settings.get(MODULE_ID, "resourceTrackers") || [];
    const tracker = trackers.find(t => t.id === id);
    if (!tracker) return;

    const theme = COLOR_THEMES[tracker.color] || COLOR_THEMES.gold;
    const actor = tracker.actorId ? game.actors.get(tracker.actorId) : null;
    const actorImg = actor?.img || actor?.prototypeToken?.texture?.src || "icons/svg/mystery-man.svg";

    // Icon or Image
    let iconHtml = "";
    if (tracker.icon) {
      if (tracker.icon.includes("/") || tracker.icon.includes(".")) {
        iconHtml = `<img src="${escapeHtml(tracker.icon)}" alt="${escapeHtml(tracker.name)}" class="chat-card-icon-img" />`;
      } else {
        iconHtml = `<i class="${escapeHtml(tracker.icon)} chat-card-icon-fa" style="color: ${theme.border};"></i>`;
      }
    }

    // Body content based on tracker type
    let bodyHtml = "";
    if (tracker.type === "counter") {
      const min = tracker.min ?? 0;
      const max = tracker.max ?? 100;
      const val = tracker.value ?? min;
      bodyHtml = `
        <div class="pf2e-resource-stat-row">
          <span class="stat-badge value-badge" style="background: ${theme.color};">${val}</span>
          <span class="stat-label">Range: <strong>${min} &mdash; ${max}</strong></span>
        </div>
      `;
    } else if (tracker.type === "progress" || tracker.type === "xp") {
      const min = tracker.min ?? 0;
      const max = tracker.max ?? (tracker.type === "xp" ? 1000 : 100);
      const val = tracker.value ?? min;
      const range = Math.max(1, max - min);
      const pct = Math.min(100, Math.max(0, Math.round(((val - min) / range) * 100)));
      const unit = tracker.type === "xp" ? " XP" : "";
      const readyTag = (tracker.type === "xp" && val >= max)
        ? ` <span style="color: var(--pf2e-gm-yellow-bright); font-weight: bold;">&bull; ${escapeHtml(game.i18n.localize("PF2E_AWESOME_GM.ResourceTracker.Xp.LevelUpReady"))}</span>`
        : "";
      bodyHtml = `
        <div class="pf2e-resource-progress-stat">
          <div class="progress-bar-rail" style="background: rgba(0,0,0,0.5); border-radius: 4px; overflow: hidden; height: 14px; border: 1px solid ${theme.border};">
            <div class="progress-bar-fill" style="width: ${pct}%; background: ${theme.border}; height: 100%;"></div>
          </div>
          <div class="progress-labels" style="display: flex; justify-content: space-between; font-size: 0.85em; margin-top: 4px;">
            <span><strong>${val}</strong> / ${max}${unit}${readyTag}</span>
            <span><strong>${pct}%</strong></span>
          </div>
        </div>
      `;
    } else if (tracker.type === "clock") {
      const total = tracker.clockSegments || 6;
      const val = Math.min(total, Math.max(0, tracker.value || 0));
      let pips = "";
      for (let i = 1; i <= total; i++) {
        pips += i <= val
          ? `<span class="clock-pip filled" style="color: ${theme.border}; font-size: 1.2em; margin: 0 2px;">●</span>`
          : `<span class="clock-pip empty" style="color: rgba(255,255,255,0.25); font-size: 1.2em; margin: 0 2px;">○</span>`;
      }
      bodyHtml = `
        <div class="pf2e-resource-clock-stat" style="text-align: center; margin: 6px 0;">
          <div class="pips-row">${pips}</div>
          <div class="pips-legend" style="font-size: 0.85em; color: var(--pf2e-gm-text-cream); margin-top: 4px;">
            <strong>${val}</strong> of <strong>${total}</strong> Segments Filled
          </div>
        </div>
      `;
    } else if (tracker.type === "stage") {
      const stages = tracker.stages || [];
      const maxStages = Math.max(1, stages.length || 5);
      const val = Math.min(maxStages, Math.max(1, tracker.value || 1));
      const currentStage = stages.find(s => s.stage === val) || { name: `Stage ${val}`, effect: "" };
      let stagePills = "";
      for (let s = 1; s <= maxStages; s++) {
        const isCurrent = s === val;
        stagePills += `<span class="stage-pip ${isCurrent ? 'active' : ''}" style="display: inline-block; padding: 2px 7px; border-radius: 3px; margin: 0 2px; font-size: 0.8em; ${isCurrent ? `background: ${theme.color}; color: #fff; font-weight: bold; border: 1px solid ${theme.border};` : 'background: rgba(0,0,0,0.3); color: #888;'}">S${s}</span>`;
      }

      bodyHtml = `
        <div class="pf2e-resource-stage-stat">
          <div class="stages-indicator" style="text-align: center; margin-bottom: 6px;">${stagePills}</div>
          <div class="stage-active-box" style="background: rgba(0,0,0,0.3); border-left: 3px solid ${theme.border}; padding: 6px 8px; border-radius: 2px;">
            <div style="font-weight: bold; color: ${theme.border};">${escapeHtml(currentStage.name)}</div>
            ${currentStage.effect ? `<div style="font-size: 0.88em; color: #ddd; margin-top: 3px;">${escapeHtml(currentStage.effect)}</div>` : ""}
          </div>
        </div>
      `;
    } else if (tracker.type === "reputation") {
      const val = Number(tracker.value) || 0;
      const tier = getReputationTier(val);
      const formattedVal = val > 0 ? `+${val}` : `${val}`;
      bodyHtml = `
        <div class="pf2e-resource-reputation-stat" style="text-align: center; margin: 6px 0;">
          <div style="font-size: 1.35em; font-weight: 800; color: ${tier.color}; margin-bottom: 3px;">
            ${formattedVal} &mdash; ${tier.label}
          </div>
          <div style="font-size: 0.82em; color: var(--pf2e-gm-text-secondary); margin-bottom: 6px;">
            ${tier.description}
          </div>
          <div style="display: flex; justify-content: center; gap: 4px; flex-wrap: wrap;">
            ${REPUTATION_TIERS.map(t => `
              <span style="font-size: 0.72em; padding: 2px 6px; border-radius: 3px; ${t.key === tier.key ? `background: ${t.color}; color: #000; font-weight: bold;` : 'background: rgba(0,0,0,0.3); color: #888;'}">
                ${t.label}
              </span>
            `).join("")}
          </div>
        </div>
      `;
    } else if (tracker.type === "attitude") {
      const val = Number(tracker.value) || 3;
      const att = getAttitudeInfo(val);
      bodyHtml = `
        <div class="pf2e-resource-attitude-stat" style="margin: 6px 0;">
          <div style="display: flex; align-items: center; justify-content: center; gap: 6px; font-size: 1.25em; font-weight: 800; color: ${att.color}; margin-bottom: 4px;">
            <i class="${att.icon}"></i> <span>${att.label}</span>
          </div>
          <div style="font-size: 0.85em; color: var(--pf2e-gm-text-secondary); text-align: center; background: rgba(0,0,0,0.3); border-left: 3px solid ${att.color}; padding: 6px 8px; border-radius: 3px;">
            ${att.description}
          </div>
        </div>
      `;
    }

    // Notes
    let notesHtml = "";
    if (tracker.notes) {
      notesHtml = `<div class="chat-card-notes" style="font-size: 0.82em; color: var(--pf2e-gm-text-muted); margin-top: 6px; font-style: italic; border-top: 1px dotted var(--pf2e-gm-border-card); padding-top: 4px;">${escapeHtml(tracker.notes)}</div>`;
    }

    // Linked Actor Badge
    let actorBadgeHtml = "";
    if (actor) {
      actorBadgeHtml = `
        <div class="chat-card-actor" style="display: flex; align-items: center; gap: 6px; margin-bottom: 6px; background: rgba(var(--pf2e-gm-yellow-rgb), 0.1); border: 1px solid rgba(var(--pf2e-gm-yellow-rgb), 0.38); padding: 3px 6px; border-radius: 4px;">
          <img src="${escapeHtml(actorImg)}" style="width: 20px; height: 20px; border-radius: 50%; border: 1px solid var(--pf2e-gm-yellow); object-fit: cover;" />
          <span style="font-size: 0.85em; font-weight: bold; color: var(--pf2e-gm-yellow-bright);">${escapeHtml(actor.name)}</span>
        </div>
      `;
    }

    const content = `
      <div class="pf2e chat-card pf2e-resource-chat-card" style="border: 1px solid ${theme.border}; border-radius: 6px; overflow: hidden; background: var(--pf2e-gm-bg-card); color: var(--pf2e-gm-text-primary); box-shadow: var(--pf2e-gm-shadow-card);">
        <header class="card-header" style="background: linear-gradient(135deg, ${theme.color} 0%, var(--pf2e-gm-bg-inset) 100%); padding: 8px 10px; display: flex; align-items: center; gap: 8px; border-bottom: 1px solid ${theme.border};">
          ${iconHtml}
          <div style="flex: 1;">
            <h3 style="margin: 0; font-size: 1.05em; color: var(--pf2e-gm-text-white); font-family: 'Signika', sans-serif;">${escapeHtml(tracker.name)}</h3>
            <span style="font-size: 0.75em; text-transform: uppercase; letter-spacing: 0.5px; color: var(--pf2e-gm-text-cream);">${escapeHtml(tracker.category)} &bull; ${escapeHtml(tracker.type)}</span>
          </div>
        </header>
        <div class="card-content" style="padding: 10px;">
          ${actorBadgeHtml}
          ${bodyHtml}
          ${notesHtml}
        </div>
      </div>
    `;

    await ChatMessage.create({
      author: game.user.id,
      speaker: actor ? ChatMessage.getSpeaker({ actor }) : ChatMessage.getSpeaker(),
      content
    });

    ui.notifications.info(
      game.i18n.format("PF2E_AWESOME_GM.ResourceTracker.Notifications.PostedToChat", { name: tracker.name })
    );
  }
}
