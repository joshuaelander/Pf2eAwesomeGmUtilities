/**
 * PF2e Awesome GM Utilities - Session Scene Switcher
 * A fast, floating ApplicationV2 utility allowing GMs to curate a session scenes list,
 * switch views privately, activate scenes for the world, and pull players with one click.
 */

import { MODULE_ID } from "../constants.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Resolves a reliable thumbnail or preview image for any scene in Foundry VTT v14.
 * Handles client-side resolved thumbnails, background image sources, core v14 scene levels,
 * legacy properties, tiles, and fallback default icons.
 * @param {Scene} scene
 * @returns {string} Image path
 */
export function getSceneThumbnail(scene) {
  if (!scene) return "icons/svg/castle.svg";

  // 1. Scene client getter (Foundry v12-v14 resolves generated or default thumbnail)
  if (scene.thumbnail && typeof scene.thumbnail === "string" && scene.thumbnail.trim() !== "") {
    return scene.thumbnail;
  }

  // 2. Direct thumb field on document
  if (scene.thumb && typeof scene.thumb === "string" && scene.thumb.trim() !== "") {
    return scene.thumb;
  }

  // 3. Primary background image source
  if (scene.background?.src && typeof scene.background.src === "string" && scene.background.src.trim() !== "") {
    return scene.background.src;
  }

  // 4. v14 Core Scene Levels (Multi-level scene backgrounds)
  if (scene.levels && scene.levels.size > 0) {
    for (const level of scene.levels) {
      if (level.background?.src && typeof level.background.src === "string" && level.background.src.trim() !== "") {
        return level.background.src;
      }
    }
  }

  // 5. Legacy img property
  if (scene.img && typeof scene.img === "string" && scene.img.trim() !== "") {
    return scene.img;
  }

  // 6. Foreground image
  if (scene.foreground && typeof scene.foreground === "string" && scene.foreground.trim() !== "") {
    return scene.foreground;
  }

  // 7. Tiles placed on canvas
  if (scene.tiles && scene.tiles.size > 0) {
    for (const tile of scene.tiles) {
      const src = tile.texture?.src || tile.img;
      if (src && typeof src === "string" && src.trim() !== "") {
        return src;
      }
    }
  }

  return "icons/svg/castle.svg";
}

const MAX_SCENE_HISTORY = 15;
const _sceneHistory = [];
let _lastSeenSceneId = null;
let _historyHookInitialized = false;

function recordViewedScene(sceneId) {
  if (!sceneId || typeof sceneId !== "string") return;
  if (!_lastSeenSceneId) {
    _lastSeenSceneId = sceneId;
    return;
  }
  if (_lastSeenSceneId === sceneId) return;
  if (_sceneHistory[_sceneHistory.length - 1] !== _lastSeenSceneId) {
    _sceneHistory.push(_lastSeenSceneId);
    if (_sceneHistory.length > MAX_SCENE_HISTORY) {
      _sceneHistory.shift();
    }
  }
  _lastSeenSceneId = sceneId;
}

function getPreviousValidScene() {
  const currentId = canvas?.scene?.id || _lastSeenSceneId || null;
  for (let i = _sceneHistory.length - 1; i >= 0; i--) {
    const id = _sceneHistory[i];
    if (!id || id === currentId) continue;
    const scene = game.scenes?.get(id);
    if (scene) return scene;
  }
  return null;
}

/**
 * Standard Foundry weather presets for quick scene switching.
 */
const WEATHER_PRESETS = [
  { id: "", labelKey: "PF2E_AWESOME_GM.SceneSwitcher.WeatherClear", defaultLabel: "Clear", icon: "fa-sun" },
  { id: "rain", labelKey: "PF2E_AWESOME_GM.SceneSwitcher.WeatherRain", defaultLabel: "Rain", icon: "fa-cloud-showers-heavy" },
  { id: "snow", labelKey: "PF2E_AWESOME_GM.SceneSwitcher.WeatherSnow", defaultLabel: "Snow", icon: "fa-snowflake" },
  { id: "fog", labelKey: "PF2E_AWESOME_GM.SceneSwitcher.WeatherFog", defaultLabel: "Fog", icon: "fa-smog" },
  { id: "clouds", labelKey: "PF2E_AWESOME_GM.SceneSwitcher.WeatherClouds", defaultLabel: "Clouds", icon: "fa-cloud" },
  { id: "cinder", labelKey: "PF2E_AWESOME_GM.SceneSwitcher.WeatherCinder", defaultLabel: "Cinders", icon: "fa-fire-flame-curved" }
];

export class SceneSwitcherApp extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * Registers a lightweight GM-only canvasReady listener once on `ready` so scene
   * history is tracked even when the Scene Switcher window is closed.
   */
  static initializeHistory() {
    if (_historyHookInitialized || !game.user?.isGM) return;
    _historyHookInitialized = true;
    if (canvas?.scene?.id) {
      recordViewedScene(canvas.scene.id);
    }
    Hooks.on("canvasReady", (c) => {
      const id = c?.scene?.id || canvas?.scene?.id;
      if (id) recordViewedScene(id);
    });
    Hooks.on("deleteScene", (sceneDoc) => {
      if (!sceneDoc?.id) return;
      for (let i = _sceneHistory.length - 1; i >= 0; i--) {
        if (_sceneHistory[i] === sceneDoc.id) _sceneHistory.splice(i, 1);
      }
      if (_lastSeenSceneId === sceneDoc.id) _lastSeenSceneId = null;
    });
  }

  constructor(options = {}) {
    super(options);

    this._isCompact = false;
    this._thumbAttempted = new Set();
    this._savedScrollTop = 0;
    this._savedWindowScrollTop = 0;
    this._isRestoringScroll = false;
    this._scrollRestoreToken = 0;

    // Hook listeners setup (bound lazily on render and cleanly unbound on close)
    this._hooksRegistered = false;
    this._boundOnHookUpdate = foundry.utils.debounce(this._onHookUpdate.bind(this), 150);
    this._boundOnUpdateScene = (sceneDoc) => {
      if (!this.rendered) return;
      const savedIds = game.settings.get(MODULE_ID, "sessionScenes") || [];
      if (sceneDoc?.active || canvas?.scene?.id === sceneDoc?.id || savedIds.includes(sceneDoc?.id)) {
        this._boundOnHookUpdate();
      }
    };
  }

  static DEFAULT_OPTIONS = {
    id: "pf2e-scene-switcher",
    tag: "div",
    classes: ["pf2e-gm-utility", "pf2e-scene-switcher-window"],
    window: {
      frame: true,
      title: "PF2E_AWESOME_GM.SceneSwitcher.Title",
      icon: "fa-solid fa-map-location-dot",
      resizable: true,
      minimizable: true,
      controls: [
        {
          icon: "fa-solid fa-table-cells",
          label: "PF2E_AWESOME_GM.SceneSwitcher.ToggleCompact",
          action: "toggleCompact"
        }
      ]
    },
    position: {
      width: 490,
      height: "auto",
      left: 180,
      top: 120
    },
    actions: {
      toggleCompact: SceneSwitcherApp._onToggleCompactAction
    }
  };

  static PARTS = {
    main: {
      template: `modules/${MODULE_ID}/templates/scene-switcher.hbs`,
      scrollable: [".session-scenes-list"]
    }
  };

  /* ------------------------------------------------------------------------- */
  /* Lifecycle & Render Protection                                             */
  /* ------------------------------------------------------------------------- */

  /**
   * Safe render wrapper ensuring compatibility with legacy boolean invocations
   * and preserving scroll positions across re-renders (e.g. lighting/weather clicks).
   */
  render(options = {}, _legacyOptions = {}) {
    if (typeof options === "boolean") {
      options = { force: options };
    }
    if (this.element && !this._isRestoringScroll) {
      const listEl = this.element.querySelector(".session-scenes-list");
      if (listEl && listEl.scrollHeight > listEl.clientHeight) {
        this._savedScrollTop = listEl.scrollTop;
      }
      const winContent = this.element.querySelector(".window-content");
      if (winContent && winContent.scrollHeight > winContent.clientHeight) {
        this._savedWindowScrollTop = winContent.scrollTop;
      }
    }
    return super.render(options, _legacyOptions);
  }

  /**
   * Register system hooks to automatically refresh UI on scene changes.
   */
  _registerHooks() {
    if (this._hooksRegistered) return;
    this._hooksRegistered = true;
    Hooks.on("canvasReady", this._boundOnHookUpdate);
    Hooks.on("updateScene", this._boundOnUpdateScene);
    Hooks.on("deleteScene", this._boundOnHookUpdate);
  }

  _onHookUpdate() {
    if (this.rendered) {
      this.render({ force: false });
    }
  }

  _onClose(options) {
    if (this._onKeyDownBound) {
      window.removeEventListener("keydown", this._onKeyDownBound);
      this._onKeyDownBound = null;
    }
    // Unhook when window is closed to save cycles; re-registered in _onRender on reopen
    if (this._hooksRegistered) {
      Hooks.off("canvasReady", this._boundOnHookUpdate);
      Hooks.off("updateScene", this._boundOnUpdateScene);
      Hooks.off("deleteScene", this._boundOnHookUpdate);
      this._hooksRegistered = false;
    }
    super._onClose(options);
  }

  /* ------------------------------------------------------------------------- */
  /* Context Preparation                                                       */
  /* ------------------------------------------------------------------------- */

  /**
   * Prepares template data for Handlebars rendering.
   */
  async _prepareContext(options = {}) {
    const savedIds = game.settings.get(MODULE_ID, "sessionScenes") || [];
    const viewedSceneId = canvas.scene?.id || null;
    if (viewedSceneId) recordViewedScene(viewedSceneId);
    const activeWorldScene = game.scenes.active || null;
    const prevScene = getPreviousValidScene();
    const backTooltip = prevScene
      ? game.i18n.format("PF2E_AWESOME_GM.SceneSwitcher.BackTooltip", { name: prevScene.name })
      : game.i18n.localize("PF2E_AWESOME_GM.SceneSwitcher.BackEmptyTooltip");

    // Filter valid scenes first so move up/down bounds stay accurate even if stale IDs existed
    const validScenes = [];
    const validSavedIds = [];
    for (const id of savedIds) {
      const scene = game.scenes.get(id);
      if (!scene) continue;
      validSavedIds.push(id);
      validScenes.push(scene);
    }

    // Build the curated session scenes list
    const sessionScenes = [];

    for (let index = 0; index < validScenes.length; index++) {
      const scene = validScenes[index];

      const darkness = scene.environment?.darknessLevel ?? scene.darkness ?? 0;
      const darknessPct = Math.round(darkness * 100);

      // 3-Level lighting state (Day 0%, Dusk 50%, Night 85%)
      let lightState = "day";
      let lightLabel = game.i18n.localize("PF2E_AWESOME_GM.SceneSwitcher.Day");
      let lightIcon = "fa-sun";

      if (darkness >= 0.70) {
        lightState = "night";
        lightLabel = game.i18n.localize("PF2E_AWESOME_GM.SceneSwitcher.Night");
        lightIcon = "fa-moon";
      } else if (darkness >= 0.25) {
        lightState = "dusk";
        lightLabel = game.i18n.localize("PF2E_AWESOME_GM.SceneSwitcher.Dusk");
        lightIcon = "fa-cloud-sun";
      }

      // Weather effect state
      const weatherId = scene.environment?.base?.weather ?? scene.weather ?? "";
      const weather = this.getWeatherInfo(weatherId);

      // Check if combat is currently active on this scene
      const hasCombat = game.combats ? game.combats.some(c => c.scene?.id === scene.id) : false;

      // Robust thumbnail resolution
      const thumb = getSceneThumbnail(scene);

      // Trigger asynchronous background thumbnail generation at most once per scene ID
      if (!scene.thumb && !this._thumbAttempted.has(scene.id) && typeof scene.createThumbnail === "function" && game.user?.isGM) {
        this._thumbAttempted.add(scene.id);
        scene.createThumbnail().then(t => {
          if (t?.thumb && t.thumb !== scene.thumb) {
            scene.update({ thumb: t.thumb }, { diff: false });
          }
        }).catch(() => {});
      }

      sessionScenes.push({
        id: scene.id,
        name: scene.name,
        thumb: thumb,
        isActive: scene.active,
        isViewing: viewedSceneId === scene.id,
        inNavigation: scene.navigation,
        tokenCount: scene.tokens?.size ?? 0,
        hasCombat: hasCombat,
        darknessPct: darknessPct,
        lightState: lightState,
        lightLabel: lightLabel,
        lightIcon: lightIcon,
        weather: weather,
        gridDistance: scene.grid?.distance ?? 5,
        gridUnits: scene.grid?.units || "ft",
        canMoveUp: index > 0,
        canMoveDown: index < validScenes.length - 1
      });
    }

    // Auto-clean any stale deleted scene IDs from settings if changed (GM only)
    if (game.user?.isGM && validSavedIds.length !== savedIds.length) {
      game.settings.set(MODULE_ID, "sessionScenes", validSavedIds);
    }

    // Active Scene Summary
    let activeSceneData = null;
    if (activeWorldScene) {
      activeSceneData = {
        id: activeWorldScene.id,
        name: activeWorldScene.name,
        thumb: getSceneThumbnail(activeWorldScene),
        isViewing: viewedSceneId === activeWorldScene.id,
        tokenCount: activeWorldScene.tokens?.size ?? 0
      };
    }

    // Available scenes for the dropdown (scenes not yet in the session list)
    const availableScenes = game.scenes
      .filter(s => !validSavedIds.includes(s.id))
      .map(s => ({ id: s.id, name: s.name }))
      .sort((a, b) => a.name.localeCompare(b.name));

    const canAddCurrent = viewedSceneId && !validSavedIds.includes(viewedSceneId);

    return {
      sessionScenes: sessionScenes,
      hasScenes: sessionScenes.length > 0,
      activeScene: activeSceneData,
      previousScene: prevScene ? { id: prevScene.id, name: prevScene.name } : null,
      hasPreviousScene: Boolean(prevScene),
      backTooltip: backTooltip,
      availableScenes: availableScenes,
      hasAvailableScenes: availableScenes.length > 0,
      canAddCurrent: canAddCurrent,
      isCompact: this._isCompact
    };
  }

  /* ------------------------------------------------------------------------- */
  /* DOM Event Handlers & Native Listeners                                     */
  /* ------------------------------------------------------------------------- */

  _onRender(context, options) {
    super._onRender(context, options);
    this._registerHooks();
    const root = this.element;
    if (!root) return;

    // Apply custom opacity if configured
    const opacity = game.settings.get(MODULE_ID, "sceneSwitcherOpacity") || 100;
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

    // 1. Preserve and restore scroll positions so lighting/weather/view clicks never jump back to top
    const listEl = root.querySelector(".session-scenes-list");
    const winContent = root.querySelector(".window-content");
    const targetListScroll = Math.max(0, Number(this._savedScrollTop) || 0);
    const targetWinScroll = Math.max(0, Number(this._savedWindowScrollTop) || 0);
    if ((listEl && targetListScroll > 0) || (winContent && targetWinScroll > 0)) {
      const token = ++this._scrollRestoreToken;
      this._isRestoringScroll = true;
      if (listEl && targetListScroll > 0) listEl.scrollTop = targetListScroll;
      if (winContent && targetWinScroll > 0) winContent.scrollTop = targetWinScroll;
      requestAnimationFrame(() => {
        if (listEl?.isConnected && targetListScroll > 0) listEl.scrollTop = targetListScroll;
        if (winContent?.isConnected && targetWinScroll > 0) winContent.scrollTop = targetWinScroll;
        if (this._scrollRestoreToken === token) {
          this._isRestoringScroll = false;
        }
      });
    }
    if (listEl) {
      listEl.addEventListener("scroll", () => {
        if (!this._isRestoringScroll) {
          this._savedScrollTop = listEl.scrollTop;
        }
      }, { passive: true });
    }
    if (winContent) {
      winContent.addEventListener("scroll", () => {
        if (!this._isRestoringScroll) {
          this._savedWindowScrollTop = winContent.scrollTop;
        }
      }, { passive: true });
    }

    // 2. Drag and Drop Mapping on the list container
    this._setupDragAndDrop(root);

    // 2. Action Buttons on each Scene Card inside the container ONLY (never hijack window header controls)
    const container = root.querySelector(".pf2e-scene-switcher-container") || root;
    container.querySelectorAll("[data-action]").forEach(el => {
      el.addEventListener("click", this._handleActionClick.bind(this));
    });

    // Right-click support: Weather resets to Clear; Lighting cycles in reverse
    container.querySelectorAll('[data-action="cycle-weather"]').forEach(el => {
      el.addEventListener("contextmenu", async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const sceneId = el.dataset.sceneId;
        const scene = game.scenes.get(sceneId);
        if (!scene) return;
        await scene.update({
          "environment.base.weather": "",
          weather: ""
        });
        this.render({ force: false });
      });
    });

    container.querySelectorAll('[data-action="cycle-lighting"]').forEach(el => {
      el.addEventListener("contextmenu", async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const sceneId = el.dataset.sceneId;
        await this.cycleLighting(sceneId, true);
      });
    });

    // Right-click on Back button activates the previous scene for all players
    const backBtn = container.querySelector('[data-action="go-back"]');
    if (backBtn) {
      backBtn.addEventListener("contextmenu", async (e) => {
        e.preventDefault();
        e.stopPropagation();
        await this.goBack({ activate: true });
      });
    }

    // 3. Dropdown Add Button
    const addSelectBtn = root.querySelector(".btn-add-selected");
    const sceneSelect = root.querySelector(".scene-select-dropdown");
    if (addSelectBtn && sceneSelect) {
      addSelectBtn.addEventListener("click", async (e) => {
        e.preventDefault();
        const selectedId = sceneSelect.value;
        if (selectedId) {
          await this.addScene(selectedId);
        }
      });
    }

    // 4. Quick Actions
    const addCurrentBtn = root.querySelector(".btn-add-current");
    if (addCurrentBtn) {
      addCurrentBtn.addEventListener("click", async (e) => {
        e.preventDefault();
        if (canvas.scene) {
          await this.addScene(canvas.scene.id);
        }
      });
    }

    const addNavigatedBtn = root.querySelector(".btn-add-navigated");
    if (addNavigatedBtn) {
      addNavigatedBtn.addEventListener("click", async (e) => {
        e.preventDefault();
        await this.addNavigatedScenes();
      });
    }

    const clearAllBtn = root.querySelector(".btn-clear-session");
    if (clearAllBtn) {
      clearAllBtn.addEventListener("click", async (e) => {
        e.preventDefault();
        await this.confirmClearSession();
      });
    }
  }

  /**
   * Handles user clicks on interactive data-action elements.
   */
  async _handleActionClick(event) {
    const actionEl = event.currentTarget;
    const action = actionEl.dataset.action;
    const sceneId = actionEl.dataset.sceneId;

    event.preventDefault();
    event.stopPropagation();

    switch (action) {
      case "go-back":
        await this.goBack({ activate: Boolean(event.shiftKey) });
        break;

      case "view":
        await this.viewScene(sceneId);
        break;

      case "activate":
        await this.activateScene(sceneId);
        break;

      case "pull":
        await this.pullPlayers(sceneId);
        break;

      case "configure":
        this.configureScene(sceneId);
        break;

      case "cycle-lighting":
        await this.cycleLighting(sceneId);
        break;

      case "cycle-weather":
        await this.cycleWeather(sceneId);
        break;

      case "place-party":
        game.pf2eAwesomeGmUtilities?.placeParty();
        break;

      case "remove":
        await this.removeScene(sceneId);
        break;

      case "move-up":
        await this.moveScene(sceneId, -1);
        break;

      case "move-down":
        await this.moveScene(sceneId, 1);
        break;

      case "toggle-compact":
        this._isCompact = !this._isCompact;
        this.render({ force: true });
        break;
    }
  }

  /**
   * Sets up native drag and drop listeners on the scenes container.
   */
  _setupDragAndDrop(root) {
    const dropZone = root.querySelector(".session-scenes-list") || root.querySelector(".pf2e-scene-switcher-container");
    if (!dropZone) return;

    dropZone.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      dropZone.classList.add("drag-over");
    });

    dropZone.addEventListener("dragleave", () => {
      dropZone.classList.remove("drag-over");
    });

    dropZone.addEventListener("drop", async (e) => {
      e.preventDefault();
      dropZone.classList.remove("drag-over");

      let data = null;
      try {
        const TextEditorImpl = foundry.applications?.ux?.TextEditor?.implementation;
        if (typeof TextEditorImpl?.getDragEventData === "function") {
          data = TextEditorImpl.getDragEventData(e);
        } else {
          data = JSON.parse(e.dataTransfer.getData("text/plain"));
        }
      } catch (err) {
        console.warn("PF2e Awesome GM Utilities | Invalid drag drop data", err);
        return;
      }

      if (data?.type === "Scene") {
        let scene = null;
        if (data.uuid) {
          scene = await fromUuid(data.uuid);
        } else if (data.id) {
          scene = game.scenes.get(data.id);
        }

        if (scene) {
          await this.addScene(scene.id);
        }
      }
    });

    // Make scene cards draggable to map canvas
    root.querySelectorAll(".scene-card").forEach(card => {
      card.setAttribute("draggable", "true");
      card.addEventListener("dragstart", (e) => {
        const sceneId = card.dataset.sceneId;
        const scene = game.scenes.get(sceneId);
        if (!scene) return;
        const dragData = {
          type: "Scene",
          uuid: scene.uuid,
          id: scene.id
        };
        e.dataTransfer.setData("text/plain", JSON.stringify(dragData));
      });
    });
  }

  /* ------------------------------------------------------------------------- */
  /* Core Scene Actions & Operations                                           */
  /* ------------------------------------------------------------------------- */

  /**
   * Jump back to the previously viewed scene (bounces back and forth on repeated clicks).
   * Click views privately; Shift+Click or Right-Click activates for all players.
   * @param {{ activate?: boolean }} [options]
   */
  async goBack({ activate = false } = {}) {
    const prevScene = getPreviousValidScene();
    if (!prevScene) {
      ui.notifications?.info(game.i18n.localize("PF2E_AWESOME_GM.SceneSwitcher.BackEmptyTooltip"));
      return;
    }
    if (activate) {
      await this.activateScene(prevScene.id);
    } else {
      await this.viewScene(prevScene.id);
    }
  }

  /**
   * Switch GM canvas to view the specified scene (private preview).
   * @param {string} sceneId
   */
  async viewScene(sceneId) {
    const scene = game.scenes.get(sceneId);
    if (!scene) return;

    await scene.view();
    ui.notifications.info(game.i18n.format("PF2E_AWESOME_GM.SceneSwitcher.NotificationViewing", { name: scene.name }));
    this.render({ force: false });
  }

  /**
   * Globally activate the scene for all players.
   * In Foundry VTT, activating a scene brings all connected players by default.
   * We also emit socket pull signals to ensure any desynced clients navigate immediately.
   * @param {string} sceneId
   */
  async activateScene(sceneId) {
    const scene = game.scenes.get(sceneId);
    if (!scene) return;

    await scene.activate({ pullUsers: true });

    ui.notifications.info(game.i18n.format("PF2E_AWESOME_GM.SceneSwitcher.NotificationActivated", { name: scene.name }));
    this.render({ force: false });
  }

  /**
   * Pull all connected players to the specified scene.
   * Utilizes the native Foundry v14 Scene#pullUsers method (same as Scene Navigation's "Pull Everyone").
   * This pulls all active users to view the scene without changing which scene is active.
   * @param {string} sceneId
   */
  async pullPlayers(sceneId) {
    const scene = game.scenes.get(sceneId);
    if (!scene) return;

    scene.pullUsers(game.users);

    ui.notifications.info(game.i18n.format("PF2E_AWESOME_GM.SceneSwitcher.NotificationPulled", { name: scene.name }));
    this.render({ force: false });
  }

  /**
   * Alias for activateScene.
   * @param {string} sceneId
   */
  async activateAndPull(sceneId) {
    return this.activateScene(sceneId);
  }

  /**
   * Open the standard Foundry Scene Configuration sheet.
   * @param {string} sceneId
   */
  configureScene(sceneId) {
    const scene = game.scenes.get(sceneId);
    if (scene?.sheet) {
      scene.sheet.render({ force: true });
    }
  }

  /**
   * Resolve weather display info for a given weather id.
   * @param {string} weatherId
   * @returns {{ id: string, label: string, icon: string, hasWeather: boolean }}
   */
  getWeatherInfo(weatherId) {
    const rawId = (weatherId || "").trim();
    const normId = rawId.toLowerCase();
    const preset = WEATHER_PRESETS.find(p => p.id === normId);
    if (preset) {
      return {
        id: preset.id,
        label: game.i18n.localize(preset.labelKey) || preset.defaultLabel,
        icon: preset.icon,
        hasWeather: Boolean(preset.id)
      };
    }

    // Check CONFIG.weatherEffects for custom effects registered by other modules
    let customLabel = rawId;
    if (CONFIG.weatherEffects && CONFIG.weatherEffects[rawId]) {
      const entry = CONFIG.weatherEffects[rawId];
      customLabel = typeof entry === "string" ? game.i18n.localize(entry) : (entry.label ? game.i18n.localize(entry.label) : rawId);
    }

    return {
      id: rawId,
      label: customLabel || game.i18n.localize("PF2E_AWESOME_GM.SceneSwitcher.WeatherClear"),
      icon: "fa-cloud-bolt",
      hasWeather: Boolean(rawId)
    };
  }

  /**
   * Cycle scene darkness between Day (0.0), Dusk (0.5), and Night (0.85).
   * @param {string} sceneId
   * @param {boolean} [reverse=false]
   */
  async cycleLighting(sceneId, reverse = false) {
    const scene = game.scenes.get(sceneId);
    if (!scene) return;

    const curDarkness = scene.environment?.darknessLevel ?? scene.darkness ?? 0;
    let newDarkness;

    if (reverse) {
      if (curDarkness < 0.25) {
        newDarkness = 0.85; // Day -> Night
      } else if (curDarkness < 0.70) {
        newDarkness = 0.0;  // Dusk -> Day
      } else {
        newDarkness = 0.5;  // Night -> Dusk
      }
    } else {
      if (curDarkness < 0.25) {
        newDarkness = 0.5;  // Day -> Dusk
      } else if (curDarkness < 0.70) {
        newDarkness = 0.85; // Dusk -> Night
      } else {
        newDarkness = 0.0;  // Night -> Day
      }
    }

    await scene.update({
      "environment.darknessLevel": newDarkness
    });

    this.render({ force: false });
  }

  /**
   * Cycle weather effect across Clear, Rain, Snow, Fog, Clouds, Cinders.
   * @param {string} sceneId
   * @param {boolean} [reverse=false]
   */
  async cycleWeather(sceneId, reverse = false) {
    const scene = game.scenes.get(sceneId);
    if (!scene) return;

    const curWeather = (scene.environment?.base?.weather ?? scene.weather ?? "").trim().toLowerCase();
    const currentIndex = WEATHER_PRESETS.findIndex(p => p.id === curWeather);

    let nextIndex;
    if (currentIndex === -1) {
      nextIndex = 0;
    } else if (reverse) {
      nextIndex = (currentIndex - 1 + WEATHER_PRESETS.length) % WEATHER_PRESETS.length;
    } else {
      nextIndex = (currentIndex + 1) % WEATHER_PRESETS.length;
    }

    const nextPreset = WEATHER_PRESETS[nextIndex];
    const newWeatherId = nextPreset.id;

    await scene.update({
      "environment.base.weather": newWeatherId,
      weather: newWeatherId
    });

    this.render({ force: false });
  }

  /**
   * Add a scene ID to the session scenes list.
   * @param {string} sceneId
   */
  async addScene(sceneId) {
    const scene = game.scenes.get(sceneId);
    if (!scene) return;

    const savedIds = [...(game.settings.get(MODULE_ID, "sessionScenes") || [])];
    if (!savedIds.includes(sceneId)) {
      savedIds.push(sceneId);
      await game.settings.set(MODULE_ID, "sessionScenes", savedIds);
    }
  }

  /**
   * Remove a scene ID from the session scenes list.
   * @param {string} sceneId
   */
  async removeScene(sceneId) {
    const savedIds = game.settings.get(MODULE_ID, "sessionScenes") || [];
    const updated = savedIds.filter(id => id !== sceneId);
    await game.settings.set(MODULE_ID, "sessionScenes", updated);
  }

  /**
   * Move a scene up or down in the session list order.
   * @param {string} sceneId
   * @param {number} delta (-1 for up, 1 for down)
   */
  async moveScene(sceneId, delta) {
    const savedIds = [...(game.settings.get(MODULE_ID, "sessionScenes") || [])];
    const currentIndex = savedIds.indexOf(sceneId);
    if (currentIndex === -1) return;

    const newIndex = currentIndex + delta;
    if (newIndex < 0 || newIndex >= savedIds.length) return;

    // Swap positions
    const temp = savedIds[currentIndex];
    savedIds[currentIndex] = savedIds[newIndex];
    savedIds[newIndex] = temp;

    await game.settings.set(MODULE_ID, "sessionScenes", savedIds);
  }

  /**
   * Import all scenes currently marked as visible in the top navigation bar.
   */
  async addNavigatedScenes() {
    const savedIds = [...(game.settings.get(MODULE_ID, "sessionScenes") || [])];
    const navScenes = game.scenes.filter(s => s.navigation).map(s => s.id);

    let changed = false;
    for (const id of navScenes) {
      if (!savedIds.includes(id)) {
        savedIds.push(id);
        changed = true;
      }
    }

    if (changed) {
      await game.settings.set(MODULE_ID, "sessionScenes", savedIds);
    }
  }

  /**
   * Prompt confirmation and clear all scenes from the session list.
   */
  async confirmClearSession() {
    const confirmMsg = game.i18n.localize("PF2E_AWESOME_GM.SceneSwitcher.ConfirmClear");
    const proceed = await foundry.applications.api.DialogV2.confirm({
      window: { title: game.i18n.localize("PF2E_AWESOME_GM.SceneSwitcher.ClearAll") },
      content: `<p>${confirmMsg}</p>`,
      rejectClose: false
    });

    if (proceed) {
      await game.settings.set(MODULE_ID, "sessionScenes", []);
    }
  }

  /**
   * Toggle window open/close.
   */
  toggle() {
    if (this.rendered) {
      this.close();
    } else {
      this.render({ force: true });
    }
  }

  static _onToggleCompactAction(event, target) {
    this._isCompact = !this._isCompact;
    this.render({ force: true });
  }
}
