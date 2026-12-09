/**
 * PF2e Awesome GM Utilities - Main Entry Point
 */

import {
  MODULE_ID,
  SOUND_PAD_MACRO_NAME,
  SOUND_PAD_MACRO_ICON,
  PANIC_STOP_MACRO_NAME,
  PANIC_STOP_MACRO_ICON,
  SCENE_SWITCHER_MACRO_NAME,
  SCENE_SWITCHER_MACRO_ICON,
  RESOURCE_TRACKER_MACRO_NAME,
  RESOURCE_TRACKER_MACRO_ICON,
  RESOURCE_WIDGET_MACRO_NAME,
  RESOURCE_WIDGET_MACRO_ICON,
  PLACE_PARTY_MACRO_NAME,
  PLACE_PARTY_MACRO_ICON,
  PLACE_SCENE_LINK_MACRO_NAME,
  PLACE_SCENE_LINK_MACRO_ICON,
  CHARACTER_CHECKER_MACRO_NAME,
  CHARACTER_CHECKER_MACRO_ICON,
  GM_SCREEN_MACRO_NAME,
  GM_SCREEN_MACRO_ICON,
  FILE_BROWSER_MACRO_NAME,
  FILE_BROWSER_MACRO_ICON,
  STICKY_NOTES_MACRO_NAME,
  STICKY_NOTES_MACRO_ICON,
  QUICK_SHAPES_MACRO_NAME,
  QUICK_SHAPES_MACRO_ICON,
  PLAYERS_GUIDE_MACRO_NAME,
  PLAYERS_GUIDE_MACRO_ICON,
  RULE_BUILDER_MACRO_NAME,
  RULE_BUILDER_MACRO_ICON,
  MERCHANT_SHOP_MACRO_NAME,
  MERCHANT_SHOP_MACRO_ICON,
  PARTY_LOOT_MACRO_NAME,
  PARTY_LOOT_MACRO_ICON,
  MACRO_FOLDER_NAME,
  MACRO_FOLDER_COLOR,
  GM_UTILITIES_MENU_ICON,
  GM_PLANNING_MENU_ICON,
  DEFAULT_BANKS,
  DEFAULT_SESSION_SCENES,
  DEFAULT_RESOURCE_TRACKERS
} from "./constants.js";
import { audioController } from "./sound-pad/audio-controller.js";
import { SoundPadApp } from "./sound-pad/sound-pad-app.js";
import { SceneSwitcherApp } from "./scenes/scene-switcher.js";
import { ResourceTrackerApp } from "./resource-tracker/resource-tracker-app.js";
import { ResourceWidgetApp } from "./resource-tracker/resource-widget-app.js";
import { PartyPlacement } from "./scenes/party-placement.js";
import { SceneLinks } from "./scenes/scene-links.js";
import { JournalEditor, JournalTemplateDialog } from "./tools/journal-editor.js";
import { performanceMonitor, PerformanceMonitorApp, PerformanceHudApp } from "./tools/performance-monitor.js";
import { CharacterCheckerApp, registerCharacterSheetCheckerIntegration } from "./character/character-checker-app.js";
import { analyzeCharacter, createOrSyncAllSpellcastingEntries } from "./character/character-checker-engine.js";
import { LevelPlannerApp, registerSheetLevelUpPrompt } from "./character/level-planner-app.js";
import {
  applyPlannedLevelUp,
  buildLevelRoadmap,
  inspectLevelRevert,
  isLevelPlannerEnabled,
  revertActorToLevel
} from "./character/level-planner-engine.js";
import { GmScreenApp } from "./gm-screen/gm-screen-app.js";
import { FileBrowserApp } from "./tools/file-browser.js";
import {
  stickyNotesManager,
  STICKY_NOTE_SETTING_KEY,
  KEEP_AFTER_ARCHIVE_SETTING_KEY
} from "./tools/sticky-notes.js";
import {
  combatDockController,
  COMBAT_DOCK_ENABLE_SETTING,
  COMBAT_DOCK_NEAR_DEATH_SETTING,
  COMBAT_DOCK_ACTIVE_SCALE_SETTING,
  COMBAT_DOCK_ACTIVE_POS_SETTING,
  COMBAT_DOCK_ACTIVE_BORDER_SETTING,
  COMBAT_DOCK_IMAGE_SOURCE_SETTING,
  COMBAT_DOCK_BG_OPACITY_SETTING,
  COMBAT_DOCK_SHOW_INIT_SETTING,
  COMBAT_DOCK_ANIMATE_SETTING
} from "./tools/combat-dock.js";
import {
  QuickShapesApp,
  QUICK_SHAPES_ENABLE_SETTING,
  isQuickShapesEnabled,
  handleQuickShapeRegionEvent
} from "./tools/quick-shapes.js";
import {
  PlayersGuideApp,
  PLAYERS_GUIDE_ENABLE_SETTING,
  isPlayersGuideEnabled
} from "./tools/players-guide.js";
import {
  RuleBuilderApp,
  RULE_BUILDER_ENABLE_SETTING,
  isRuleBuilderEnabled
} from "./items/rule-builder.js";
import {
  MerchantShopApp,
  MERCHANT_SHOP_ENABLE_SETTING,
  isMerchantShopEnabled
} from "./items/merchant-shop.js";
import {
  PartyLootApp,
  PARTY_LOOT_ENABLE_SETTING,
  isPartyLootEnabled
} from "./items/party-loot.js";
import { isUserGM, resolveHtmlRoot } from "./utils.js";

let soundPadInstance = null;
let sceneSwitcherInstance = null;
let resourceTrackerInstance = null;
let resourceWidgetInstance = null;
let performanceMonitorInstance = null;
let performanceHudInstance = null;
let characterCheckerInstance = null;
let levelPlannerInstance = null;
let gmScreenInstance = null;
let fileBrowserInstance = null;
let quickShapesInstance = null;
let playersGuideInstance = null;
let ruleBuilderInstance = null;
let partyLootInstance = null;

function getSoundPad() {
  if (!soundPadInstance) {
    soundPadInstance = new SoundPadApp();
  }
  return soundPadInstance;
}

function getSceneSwitcher() {
  if (!sceneSwitcherInstance) {
    sceneSwitcherInstance = new SceneSwitcherApp();
  }
  return sceneSwitcherInstance;
}

function getResourceTracker() {
  if (!resourceTrackerInstance) {
    resourceTrackerInstance = new ResourceTrackerApp();
  }
  return resourceTrackerInstance;
}

function getResourceWidget() {
  if (!resourceWidgetInstance) {
    resourceWidgetInstance = new ResourceWidgetApp();
  }
  return resourceWidgetInstance;
}

function getPerformanceHud() {
  if (!performanceHudInstance) {
    performanceHudInstance = new PerformanceHudApp({
      onOpenDashboard: () => {
        const app = getPerformanceMonitor();
        app.render({ force: true });
      }
    });
  }
  return performanceHudInstance;
}

function getPerformanceMonitor() {
  if (!performanceMonitorInstance) {
    performanceMonitorInstance = new PerformanceMonitorApp({
      onToggleHud: () => getPerformanceHud().toggle()
    });
  }
  return performanceMonitorInstance;
}

function getSelectedCanvasPcActor() {
  const controlled = canvas?.tokens?.controlled || [];
  for (const token of controlled) {
    const actor = token?.actor;
    if (actor?.type === "character" && (game.user?.isGM || actor.isOwner)) {
      return actor;
    }
  }
  return null;
}

function toggleCharacterToolForSelection(getApp) {
  const app = getApp();
  const selectedPc = getSelectedCanvasPcActor();
  if (app.rendered) {
    if (selectedPc && app._selectedActorId !== selectedPc.id) {
      app.openForActor(selectedPc);
    } else {
      app.close();
    }
  } else if (selectedPc) {
    app.openForActor(selectedPc);
  } else {
    app.toggle();
  }
}

function toggleCharacterCheckerForSelection() {
  toggleCharacterToolForSelection(getCharacterChecker);
}

function toggleLevelPlannerForSelection() {
  toggleCharacterToolForSelection(getLevelPlanner);
}

function getCharacterChecker() {
  if (!characterCheckerInstance) {
    characterCheckerInstance = new CharacterCheckerApp({
      onOpenLevelPlanner: (actor) => getLevelPlanner().openForActor(actor)
    });
  }
  return characterCheckerInstance;
}

function getLevelPlanner() {
  if (!levelPlannerInstance) {
    levelPlannerInstance = new LevelPlannerApp({
      onOpenChecker: (actor) => getCharacterChecker().openForActor(actor)
    });
  }
  return levelPlannerInstance;
}

function getGmScreen() {
  if (!gmScreenInstance) {
    gmScreenInstance = new GmScreenApp();
  }
  return gmScreenInstance;
}

function getFileBrowser() {
  if (!fileBrowserInstance) {
    fileBrowserInstance = new FileBrowserApp();
  }
  return fileBrowserInstance;
}

function getQuickShapes() {
  if (!quickShapesInstance) {
    quickShapesInstance = new QuickShapesApp();
  }
  return quickShapesInstance;
}

function getPlayersGuide() {
  if (!playersGuideInstance) {
    playersGuideInstance = new PlayersGuideApp();
  }
  return playersGuideInstance;
}

function getRuleBuilder() {
  if (!ruleBuilderInstance) {
    ruleBuilderInstance = new RuleBuilderApp();
  }
  return ruleBuilderInstance;
}

function getMerchantShop() {
  return MerchantShopApp.getInstance();
}

function getPartyLoot() {
  if (!partyLootInstance) {
    partyLootInstance = new PartyLootApp();
  }
  return partyLootInstance;
}

function rerenderOpenCharacterSheets() {
  const apps = new Set();
  if (ui?.windows) {
    for (const app of Object.values(ui.windows)) apps.add(app);
  }
  if (foundry?.applications?.instances) {
    for (const app of foundry.applications.instances.values()) apps.add(app);
  }
  for (const app of apps) {
    const appActor = app?.actor ?? app?.document;
    if (!appActor || appActor.type !== "character") continue;
    try {
      app.render({ force: false });
    } catch {
      try { app.render(); } catch { /* ignore */ }
    }
  }
}

/* ------------------------------------------------------------------------- */
/* 1. SETTINGS REGISTRATION                                                  */
/* ------------------------------------------------------------------------- */

function registerSettings() {
  const isGM = isUserGM();

  // Soundboard Banks & Slots Data (World)
  game.settings.register(MODULE_ID, "soundboardData", {
    name: "Soundboard Data",
    hint: "Internal world data storing soundboard banks, slots, colors, and mappings.",
    scope: "world",
    config: false,
    type: Object,
    default: { banks: DEFAULT_BANKS },
    onChange: () => {
      if (soundPadInstance?.rendered) {
        soundPadInstance.render({ force: false });
      }
    }
  });

  // Auto-stop other music tracks when triggering a new music track
  game.settings.register(MODULE_ID, "autoStopOtherMusic", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.AutoStopOtherMusic.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.AutoStopOtherMusic.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });

  // Default Fade Duration
  game.settings.register(MODULE_ID, "defaultFadeDuration", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.DefaultFadeDuration.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.DefaultFadeDuration.Hint"),
    scope: "world",
    config: true,
    type: Number,
    range: { min: 0, max: 5, step: 0.5 },
    default: 1.5
  });

  // Default Sound Pad Volume (percentage 5-100)
  game.settings.register(MODULE_ID, "soundPadDefaultVolume", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.SoundPadDefaultVolume.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.SoundPadDefaultVolume.Hint"),
    scope: "world",
    config: true,
    type: Number,
    range: { min: 5, max: 100, step: 5 },
    default: 40
  });

  // Use Track Volume on Drop
  game.settings.register(MODULE_ID, "soundPadUseTrackVolume", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.SoundPadUseTrackVolume.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.SoundPadUseTrackVolume.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });

  // Sound Pad Window Opacity (GM-only client preference)
  game.settings.register(MODULE_ID, "soundPadOpacity", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.SoundPadOpacity.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.SoundPadOpacity.Hint"),
    scope: "client",
    config: isGM,
    type: Number,
    range: { min: 40, max: 100, step: 5 },
    default: 100,
    onChange: (val) => {
      const el = document.querySelector("#pf2e-sound-pad");
      if (el) el.style.opacity = `${val / 100}`;
    }
  });

  // Scene Switcher Window Opacity (GM-only client preference)
  game.settings.register(MODULE_ID, "sceneSwitcherOpacity", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.SceneSwitcherOpacity.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.SceneSwitcherOpacity.Hint"),
    scope: "client",
    config: isGM,
    type: Number,
    range: { min: 40, max: 100, step: 5 },
    default: 100,
    onChange: (val) => {
      const el = document.querySelector("#pf2e-scene-switcher");
      if (el) el.style.opacity = `${val / 100}`;
    }
  });

  // Session Scenes List (World)
  game.settings.register(MODULE_ID, "sessionScenes", {
    name: "Session Scenes",
    hint: "Curated scene IDs for the current gaming session.",
    scope: "world",
    config: false,
    type: Array,
    default: DEFAULT_SESSION_SCENES,
    onChange: () => {
      if (sceneSwitcherInstance?.rendered) {
        sceneSwitcherInstance.render({ force: false });
      }
    }
  });

  // Resource Trackers Data (World)
  game.settings.register(MODULE_ID, "resourceTrackers", {
    name: "Resource Trackers",
    hint: "Custom resource, clock, and affliction trackers.",
    scope: "world",
    config: false,
    type: Array,
    default: DEFAULT_RESOURCE_TRACKERS,
    onChange: () => {
      if (resourceTrackerInstance?.rendered) {
        resourceTrackerInstance.render({ force: false });
      }
      syncWidgetApp();
    }
  });

  // Resource Widget Position (Client)
  game.settings.register(MODULE_ID, "resourceWidgetPosition", {
    name: "Resource Widget Position",
    scope: "client",
    config: false,
    type: Object,
    default: { left: 18, top: 320 }
  });

  // Resource Widget Collapsed State (Client)
  game.settings.register(MODULE_ID, "resourceWidgetCollapsed", {
    name: "Resource Widget Collapsed",
    scope: "client",
    config: false,
    type: Boolean,
    default: false
  });

  // Resource Tracker Window Opacity (GM-only client preference)
  game.settings.register(MODULE_ID, "resourceTrackerOpacity", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.ResourceTrackerOpacity.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.ResourceTrackerOpacity.Hint"),
    scope: "client",
    config: isGM,
    type: Number,
    range: { min: 40, max: 100, step: 5 },
    default: 100,
    onChange: (val) => {
      const el = document.querySelector("#pf2e-resource-tracker");
      if (el) el.style.opacity = `${val / 100}`;
    }
  });

  // Scene Link Default Action
  game.settings.register(MODULE_ID, "sceneLinkDefaultAction", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.SceneLinkDefaultAction.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.SceneLinkDefaultAction.Hint"),
    scope: "world",
    config: true,
    type: String,
    choices: {
      prompt: game.i18n.localize("PF2E_AWESOME_GM.SceneLinks.ActionPrompt"),
      view: game.i18n.localize("PF2E_AWESOME_GM.SceneLinks.ActionDirectView"),
      activate: game.i18n.localize("PF2E_AWESOME_GM.SceneLinks.ActionDirectActivate")
    },
    default: "prompt"
  });

  // Scene Link Default Pin Icon
  game.settings.register(MODULE_ID, "sceneLinkDefaultIcon", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.SceneLinkDefaultIcon.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.SceneLinkDefaultIcon.Hint"),
    scope: "world",
    config: true,
    type: String,
    default: "icons/svg/castle.svg"
  });

  // Scene Link Single-Click Activation (GM-only client preference)
  game.settings.register(MODULE_ID, "sceneLinkSingleClick", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.SceneLinkSingleClick.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.SceneLinkSingleClick.Hint"),
    scope: "client",
    config: isGM,
    type: Boolean,
    default: false
  });

  // Auto-sync macros
  game.settings.register(MODULE_ID, "autoSyncMacros", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.SoundPadHotbarMacro.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.SoundPadHotbarMacro.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });

  // Performance Checker & Module Profiler Master Switch (GM-Only World Setting, Default OFF)
  game.settings.register(MODULE_ID, "enablePerformanceMonitor", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnablePerformanceMonitor.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnablePerformanceMonitor.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    onChange: (enabled) => {
      if (!game.user?.isGM) return;
      if (enabled) {
        performanceMonitor.activate();
        ui.notifications?.info("Performance Checker enabled (GM Only)! Open it from the GM Utilities menu (or press Shift+P). Reload once (F5) for full startup hook attribution.");
      } else {
        performanceMonitor.deactivate();
        if (performanceMonitorInstance?.rendered) performanceMonitorInstance.close();
        if (performanceHudInstance?.rendered) performanceHudInstance.close();
        ui.notifications?.info("Performance Checker disabled (all background telemetry stopped).");
      }
      ui.controls?.render?.({ reset: true });
    }
  });

  // Performance Checker: Stutter / Frame Spike Threshold in ms (GM-Only World Setting)
  game.settings.register(MODULE_ID, "perfSpikeThresholdMs", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.PerfSpikeThresholdMs.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.PerfSpikeThresholdMs.Hint"),
    scope: "world",
    config: true,
    type: Number,
    range: { min: 50, max: 300, step: 25 },
    default: 100,
    onChange: (val) => {
      if (!game.user?.isGM) return;
      performanceMonitor.setSpikeThresholdMs(val);
    }
  });

  // Compact Performance HUD Position (Client)
  game.settings.register(MODULE_ID, "perfHudPosition", {
    name: "Performance HUD Position",
    scope: "client",
    config: false,
    type: Object,
    default: { left: 110, top: 14 }
  });

  // PF2e GM Screen: Hidden Card IDs (Client preference, auto-saved from Customize drawer)
  game.settings.register(MODULE_ID, "gmScreenHiddenCards", {
    name: "GM Screen Hidden Cards",
    hint: "Card IDs hidden by this GM in the PF2e GM Screen.",
    scope: "client",
    config: false,
    type: Array,
    default: []
  });

  // Quick File Browser: Saved Folder Bookmarks (World, GM-only, hidden from Settings UI)
  game.settings.register(MODULE_ID, "fileBrowserBookmarks", {
    name: "Quick File Browser Bookmarks",
    hint: "Labeled folder bookmarks for the GM Quick File Browser.",
    scope: "world",
    config: false,
    type: Array,
    default: [],
    onChange: () => {
      if (fileBrowserInstance?.rendered) {
        fileBrowserInstance.render({ force: false });
      }
    }
  });

  // Quick File Browser: Last Visited Folder & View Mode (Client, hidden from Settings UI)
  game.settings.register(MODULE_ID, "fileBrowserLastState", {
    name: "Quick File Browser Last State",
    scope: "client",
    config: false,
    type: Object,
    default: { source: "data", target: null, bucket: "", viewMode: "list" }
  });

  // Character Completeness Checker: Inline Character Sheet Guides
  game.settings.register(MODULE_ID, "showCharacterSheetGuides", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.ShowCharacterSheetGuides.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.ShowCharacterSheetGuides.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => {
      rerenderOpenCharacterSheets();
    }
  });

  // Character Completeness Checker: Allow Players to Auto-Add & Sync Spellcasting Entries
  game.settings.register(MODULE_ID, "allowPlayerAutoSpellcasting", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.AllowPlayerAutoSpellcasting.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.AllowPlayerAutoSpellcasting.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => {
      rerenderOpenCharacterSheets();
      if (characterCheckerInstance?.rendered) {
        characterCheckerInstance.render({ force: false });
      }
    }
  });

  // Floating GM Sticky Notes (Hidden World Setting, Strictly GM-Only)
  game.settings.register(MODULE_ID, STICKY_NOTE_SETTING_KEY, {
    name: "GM Sticky Notes",
    hint: "Saved floating GM sticky notes and target Session Notes journal preferences.",
    scope: "world",
    config: false,
    type: Object,
    default: {
      notes: [],
      targetJournalId: "",
      defaultOpacity: 95
    }
  });

  // Keep Sticky Notes Open After Sending to Journal (GM-Only World Setting, Default OFF)
  game.settings.register(MODULE_ID, KEEP_AFTER_ARCHIVE_SETTING_KEY, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.StickyNotesKeepAfterArchive.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.StickyNotesKeepAfterArchive.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: false
  });

  // Lightweight PF2e Combat Tracker Dock (Opt-In World Setting, Default OFF -> zero overhead when disabled)
  game.settings.register(MODULE_ID, COMBAT_DOCK_ENABLE_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableCombatDock.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableCombatDock.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    onChange: (enabled) => {
      combatDockController.onSettingChanged(Boolean(enabled));
      if (game.user?.isGM) {
        ui.notifications?.info(
          enabled
            ? "Combat Tracker Dock enabled! It will appear top-center automatically whenever a combat encounter is active."
            : "Combat Tracker Dock disabled (zero combat or actor hook overhead)."
        );
      }
    }
  });

  // Combat Tracker Dock: Near-Death Red Tint (GM-Only World Setting, Default ON when dock enabled)
  game.settings.register(MODULE_ID, COMBAT_DOCK_NEAR_DEATH_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockNearDeathTint.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockNearDeathTint.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => {
      if (combatDockController.isEnabled()) combatDockController.sync();
    }
  });

  // Combat Tracker Dock: Active Turn Portrait Size (GM-Only World Setting)
  game.settings.register(MODULE_ID, COMBAT_DOCK_ACTIVE_SCALE_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockActiveScale.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockActiveScale.Hint"),
    scope: "world",
    config: true,
    type: String,
    choices: {
      normal: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockActiveScale.Normal"),
      large: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockActiveScale.Large"),
      xlarge: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockActiveScale.XLarge")
    },
    default: "large",
    onChange: () => {
      if (combatDockController.isEnabled()) combatDockController.sync();
    }
  });

  // Combat Tracker Dock: Active Turn Position (Left vs Centered Carousel)
  game.settings.register(MODULE_ID, COMBAT_DOCK_ACTIVE_POS_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockActivePosition.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockActivePosition.Hint"),
    scope: "world",
    config: true,
    type: String,
    choices: {
      left: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockActivePosition.Left"),
      center: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockActivePosition.Center")
    },
    default: "left",
    onChange: () => {
      if (combatDockController.isEnabled()) combatDockController.sync();
    }
  });

  // Combat Tracker Dock: Optional Active Turn Yellow Border Highlight (Default OFF -> clean TURN badge only)
  game.settings.register(MODULE_ID, COMBAT_DOCK_ACTIVE_BORDER_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockActiveBorder.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockActiveBorder.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    onChange: () => {
      if (combatDockController.isEnabled()) combatDockController.sync();
    }
  });

  // Combat Tracker Dock: Card Image Source (Default Token -> fastest, zero extra texture downloads)
  game.settings.register(MODULE_ID, COMBAT_DOCK_IMAGE_SOURCE_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockImageSource.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockImageSource.Hint"),
    scope: "world",
    config: true,
    type: String,
    choices: {
      token: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockImageSource.Token"),
      portrait: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockImageSource.Portrait"),
      "pc-portrait": game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockImageSource.PcPortrait")
    },
    default: "token",
    onChange: () => {
      if (combatDockController.isEnabled()) combatDockController.sync();
    }
  });

  // Combat Tracker Dock: Background Opacity (0% = see-through floating cards & buttons, 95% = classic dark bar)
  game.settings.register(MODULE_ID, COMBAT_DOCK_BG_OPACITY_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockBgOpacity.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockBgOpacity.Hint"),
    scope: "world",
    config: true,
    type: Number,
    range: { min: 0, max: 100, step: 5 },
    default: 95,
    onChange: (val) => {
      if (combatDockController.isEnabled()) combatDockController.applyBgOpacity(val);
    }
  });

  // Combat Tracker Dock: Show Initiative Numbers on Cards (Default ON; unrolled d20 buttons & hover tooltips still show initiative)
  game.settings.register(MODULE_ID, COMBAT_DOCK_SHOW_INIT_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockShowInitiative.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockShowInitiative.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => {
      if (combatDockController.isEnabled()) combatDockController.sync();
    }
  });

  // Combat Tracker Dock: Optional Lightweight Turn Slide Animation (Default OFF -> zero animation overhead when disabled)
  game.settings.register(MODULE_ID, COMBAT_DOCK_ANIMATE_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockTurnAnimation.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockTurnAnimation.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: false
  });

  // Quick Shapes & Area Effects (GM-Only Enable/Disable World Setting, Default ON; zero hooks when disabled)
  game.settings.register(MODULE_ID, QUICK_SHAPES_ENABLE_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableQuickShapes.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableQuickShapes.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      if (!game.user?.isGM) return;
      QuickShapesApp.setEnabled(Boolean(enabled));
      ui.controls?.render?.({ reset: true });
      ui.notifications?.info(
        enabled
          ? "Quick Shapes & Area Effects enabled!"
          : "Quick Shapes & Area Effects disabled (all hooks and toolbar buttons removed)."
      );
    }
  });

  // Better PF2e Shop & Merchant UI (Enable/Disable World Setting, Default ON; zero socket/hooks when disabled)
  game.settings.register(MODULE_ID, MERCHANT_SHOP_ENABLE_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableMerchantShop.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableMerchantShop.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      MerchantShopApp.setEnabled(Boolean(enabled));
      ui.controls?.render?.({ reset: true });
      if (game.user?.isGM) {
        ui.notifications?.info(
          enabled
            ? "Better PF2e Shop & Merchant UI enabled!"
            : "Better PF2e Shop & Merchant UI disabled (socket listener and toolbar buttons removed)."
        );
      }
    }
  });

  // AP Player's Guide Generator (GM-Only Enable/Disable World Setting, Default ON)
  game.settings.register(MODULE_ID, PLAYERS_GUIDE_ENABLE_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnablePlayersGuide.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnablePlayersGuide.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      if (!game.user?.isGM) return;
      if (!enabled && playersGuideInstance?.rendered) {
        playersGuideInstance.close();
      }
      ui.controls?.render?.({ reset: true });
      ui.notifications?.info(
        enabled
          ? "AP Player's Guide Generator enabled!"
          : "AP Player's Guide Generator disabled (toolbar button removed)."
      );
    }
  });

  // Custom Item & Rule Element Builder (GM-Only Enable/Disable World Setting, Default ON)
  game.settings.register(MODULE_ID, RULE_BUILDER_ENABLE_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableRuleBuilder.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableRuleBuilder.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      if (!game.user?.isGM) return;
      if (!enabled && ruleBuilderInstance?.rendered) {
        ruleBuilderInstance.close();
      }
      ui.controls?.render?.({ reset: true });
      ui.notifications?.info(
        enabled
          ? "Custom Item & Rule Element Builder enabled!"
          : "Custom Item & Rule Element Builder disabled (toolbar button removed)."
      );
    }
  });

  // Party-Tailored Loot Generator (GM-Only Enable/Disable World Setting, Default ON; zero idle hooks)
  game.settings.register(MODULE_ID, PARTY_LOOT_ENABLE_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnablePartyLoot.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnablePartyLoot.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      if (!game.user?.isGM) return;
      if (!enabled && partyLootInstance?.rendered) {
        partyLootInstance.close();
      }
      ui.controls?.render?.({ reset: true });
      ui.notifications?.info(
        enabled
          ? "Party-Tailored Loot Generator enabled!"
          : "Party-Tailored Loot Generator disabled (toolbar button removed)."
      );
    }
  });

  // Level 1-20 Build Planner & Guided Level-Up (Opt-In World Setting, Default OFF)
  game.settings.register(MODULE_ID, "enableLevelPlanner", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableLevelPlanner.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableLevelPlanner.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    onChange: (enabled) => {
      if (!enabled && levelPlannerInstance?.rendered) {
        levelPlannerInstance.close();
      }
      rerenderOpenCharacterSheets();
      if (characterCheckerInstance?.rendered) {
        characterCheckerInstance.render({ force: false });
      }
      ui.controls?.render?.({ reset: true });
      if (game.user?.isGM) {
        ui.notifications?.info(
          enabled
            ? "Level 1-20 Build Planner enabled! GMs and players can now plan future levels and apply guided level-ups from Character Sheets."
            : "Level 1-20 Build Planner disabled (zero sheet or menu overhead)."
        );
      }
    }
  });
}

/**
 * Injects clean plain-text section headers (no icons) into the module's Configure Settings tab.
 * Works safely with both ApplicationV2 (HTMLElement) and legacy jQuery renderSettingsConfig hooks.
 * @param {HTMLElement|jQuery} html
 */
function injectSettingsSectionHeaders(html) {
  if (!game.user?.isGM) return;
  const root = resolveHtmlRoot(html);
  if (!root) return;

  const sections = [
    {
      id: "pf2e-gm-hdr-soundpad",
      title: "Music & SFX Sound Pad",
      gmOnly: true,
      keys: ["autoStopOtherMusic", "defaultFadeDuration", "soundPadDefaultVolume", "soundPadUseTrackVolume", "soundPadOpacity"]
    },
    {
      id: "pf2e-gm-hdr-sceneswitcher",
      title: "Scene Switcher",
      gmOnly: true,
      keys: ["sceneSwitcherOpacity"]
    },
    {
      id: "pf2e-gm-hdr-resourcetracker",
      title: "Resource & Subsystem Tracker",
      gmOnly: true,
      keys: ["resourceTrackerOpacity"]
    },
    {
      id: "pf2e-gm-hdr-scenelinks",
      title: "Scene Links & Map Pins",
      gmOnly: true,
      keys: ["sceneLinkDefaultAction", "sceneLinkDefaultIcon", "sceneLinkSingleClick"]
    },
    {
      id: "pf2e-gm-hdr-stickynotes",
      title: "GM Sticky Notes",
      gmOnly: true,
      keys: [KEEP_AFTER_ARCHIVE_SETTING_KEY]
    },
    {
      id: "pf2e-gm-hdr-combatdock",
      title: "Combat Tracker Dock",
      gmOnly: true,
      keys: [
        COMBAT_DOCK_ENABLE_SETTING,
        COMBAT_DOCK_IMAGE_SOURCE_SETTING,
        COMBAT_DOCK_BG_OPACITY_SETTING,
        COMBAT_DOCK_SHOW_INIT_SETTING,
        COMBAT_DOCK_ANIMATE_SETTING,
        COMBAT_DOCK_ACTIVE_SCALE_SETTING,
        COMBAT_DOCK_ACTIVE_POS_SETTING,
        COMBAT_DOCK_ACTIVE_BORDER_SETTING,
        COMBAT_DOCK_NEAR_DEATH_SETTING
      ]
    },
    {
      id: "pf2e-gm-hdr-quickshapes",
      title: "Quick Shapes & Area Effects",
      gmOnly: true,
      keys: [QUICK_SHAPES_ENABLE_SETTING]
    },
    {
      id: "pf2e-gm-hdr-merchantshop",
      title: "Better PF2e Shop & Merchant UI",
      gmOnly: true,
      keys: [MERCHANT_SHOP_ENABLE_SETTING]
    },
    {
      id: "pf2e-gm-hdr-playersguide",
      title: "AP Player's Guide Generator",
      gmOnly: true,
      keys: [PLAYERS_GUIDE_ENABLE_SETTING]
    },
    {
      id: "pf2e-gm-hdr-rulebuilder",
      title: "Custom Item & Rule Element Builder",
      gmOnly: true,
      keys: [RULE_BUILDER_ENABLE_SETTING]
    },
    {
      id: "pf2e-gm-hdr-partyloot",
      title: "Party-Tailored Loot Generator",
      gmOnly: true,
      keys: [PARTY_LOOT_ENABLE_SETTING]
    },
    {
      id: "pf2e-gm-hdr-macros",
      title: "Macros & General",
      gmOnly: true,
      keys: ["autoSyncMacros"]
    },
    {
      id: "pf2e-gm-hdr-performance",
      title: "Performance Checker",
      gmOnly: true,
      keys: ["enablePerformanceMonitor", "perfSpikeThresholdMs"]
    },
    {
      id: "pf2e-gm-hdr-characterchecker",
      title: "Character Completeness Checker",
      gmOnly: true,
      keys: ["showCharacterSheetGuides", "allowPlayerAutoSpellcasting"]
    },
    {
      id: "pf2e-gm-hdr-levelplanner",
      title: "Level 1-20 Build Planner & Guided Level-Up",
      gmOnly: true,
      keys: ["enableLevelPlanner"]
    }
  ];

  for (const sec of sections) {
    if (root.querySelector(`#${sec.id}`)) continue;
    let firstGroup = null;
    for (const key of sec.keys) {
      const target = root.querySelector(`[name="${MODULE_ID}.${key}"]`)
        || root.querySelector(`[data-setting-id="${MODULE_ID}.${key}"]`);
      if (target) {
        firstGroup = target.closest(".form-group") || target;
        if (firstGroup) break;
      }
    }
    if (!firstGroup) continue;

    const header = document.createElement("h4");
    header.id = sec.id;
    header.className = "pf2e-gm-settings-header";
    header.textContent = sec.title;
    firstGroup.before(header);
  }
}

/* ------------------------------------------------------------------------- */
/* 2. KEYBINDINGS                                                            */
/* ------------------------------------------------------------------------- */

function registerKeybindings() {
  game.keybindings.register(MODULE_ID, "toggleSoundPad", {
    name: "Toggle Music Sound Pad",
    hint: "Quickly open or close the Sound Pad window.",
    editable: [
      { key: "KeyM", modifiers: ["Shift"] }
    ],
    onDown: () => {
      if (!game.user?.isGM) return false;
      getSoundPad().toggle();
      return true;
    },
    restricted: true,
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
  });

  game.keybindings.register(MODULE_ID, "toggleSceneSwitcher", {
    name: "Toggle Scene Switcher",
    hint: "Quickly open or close the Scene Switcher window.",
    editable: [
      { key: "KeyS", modifiers: ["Shift"] }
    ],
    onDown: () => {
      if (!game.user?.isGM) return false;
      const switcher = getSceneSwitcher();
      switcher.toggle();
      return true;
    },
    restricted: true,
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
  });

  game.keybindings.register(MODULE_ID, "toggleResourceTracker", {
    name: "Toggle Resource Tracker",
    hint: "Quickly open or close the Resource & Subsystem Tracker window.",
    editable: [
      { key: "KeyR", modifiers: ["Shift"] }
    ],
    onDown: () => {
      if (!game.user?.isGM) return false;
      const tracker = getResourceTracker();
      tracker.toggle();
      return true;
    },
    restricted: true,
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
  });

  game.keybindings.register(MODULE_ID, "toggleResourceWidget", {
    name: "Toggle Trackers HUD Widget",
    hint: "Quickly show or hide the floating Resource & Subsystem HUD.",
    editable: [
      { key: "KeyH", modifiers: ["Shift"] }
    ],
    onDown: () => {
      const widget = getResourceWidget();
      widget.toggle();
      return true;
    },
    restricted: false,
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
  });

  game.keybindings.register(MODULE_ID, "togglePerformanceMonitor", {
    name: "Toggle Performance Checker",
    hint: "Open or close the GM Performance Checker & Module Profiler (requires the Performance Checker setting to be enabled).",
    editable: [
      { key: "KeyP", modifiers: ["Shift"] }
    ],
    onDown: () => {
      if (!game.user?.isGM || !performanceMonitor.isEnabled()) return false;
      getPerformanceMonitor().toggle();
      return true;
    },
    restricted: true,
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
  });

  game.keybindings.register(MODULE_ID, "toggleGmScreen", {
    name: "Toggle PF2e GM Screen",
    hint: "Quickly open, focus, or close the Instant-Access PF2e Quick-Reference GM Screen.",
    editable: [
      { key: "KeyG", modifiers: ["Shift"] }
    ],
    onDown: () => {
      if (!game.user?.isGM) return false;
      getGmScreen().toggle();
      return true;
    },
    restricted: true,
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
  });

  game.keybindings.register(MODULE_ID, "toggleFileBrowser", {
    name: "Toggle Quick File Browser",
    hint: "Quickly open or close the GM Quick File Browser & Batch Uploader.",
    editable: [
      { key: "KeyF", modifiers: ["Shift"] }
    ],
    onDown: () => {
      if (!game.user?.isGM) return false;
      getFileBrowser().toggle();
      return true;
    },
    restricted: true,
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
  });

  game.keybindings.register(MODULE_ID, "toggleStickyNotes", {
    name: "GM Sticky Note",
    hint: "Quickly pop open a new floating GM Sticky Note mid-session or mid-combat.",
    editable: [
      { key: "KeyN", modifiers: ["Shift"] }
    ],
    onDown: () => {
      if (!game.user?.isGM) return false;
      stickyNotesManager.createNote();
      return true;
    },
    restricted: true,
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
  });

  game.keybindings.register(MODULE_ID, "toggleQuickShapes", {
    name: "Toggle Quick Shapes",
    hint: "Quickly open or close the Quick Shapes & Area Effects tool.",
    editable: [
      { key: "KeyT", modifiers: ["Shift"] }
    ],
    onDown: () => {
      if (!game.user?.isGM || !isQuickShapesEnabled()) return false;
      getQuickShapes().toggle();
      return true;
    },
    restricted: true,
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
  });
}

function countVisibleTrackers(isGM) {
  const trackers = game.settings.get(MODULE_ID, "resourceTrackers") || [];
  let count = 0;
  for (const t of trackers) {
    if (isGM ? (t.isPinned || t.visibleToPlayers) : t.visibleToPlayers) count++;
  }
  return count;
}

/**
 * Automatically synchronizes the floating HUD widget across GM and connected players.
 */
function syncWidgetApp() {
  const isGM = Boolean(game.user?.isGM);
  const visibleCount = countVisibleTrackers(isGM);

  const widget = getResourceWidget();
  if (widget.rendered) {
    if (!isGM && visibleCount === 0) {
      widget.close({ userInitiated: false });
    } else {
      widget.render({ force: false });
    }
  } else {
    // If player has visible shared trackers, automatically display HUD
    // unless they have explicitly closed it during this session
    if (!isGM && visibleCount > 0 && !widget._userClosed) {
      widget.render({ force: true });
    }
  }
}

/* ------------------------------------------------------------------------- */
/* 3. SCENE CONTROLS INTEGRATION                                             */
/* ------------------------------------------------------------------------- */

let syncingTokenLayer = false;

const SCENE_CONTROL_TOOLS = {
  gmScreen: {
    name: "pf2e-gm-screen",
    title: "PF2e GM Screen",
    icon: "fa-solid fa-book-open-reader",
    visible: true,
    button: true,
    onClick: () => getGmScreen().toggle()
  },
  soundPad: {
    name: "pf2e-sound-pad-open",
    title: "Sound Pad",
    icon: "fa-solid fa-compact-disc",
    visible: true,
    button: true,
    onClick: () => getSoundPad().toggle()
  },
  sceneSwitcher: {
    name: "pf2e-scene-switcher-open",
    title: "Scene Switcher",
    icon: "fa-solid fa-map-location-dot",
    visible: true,
    button: true,
    onClick: () => getSceneSwitcher().toggle()
  },
  resourceTracker: {
    name: "pf2e-resource-tracker-open",
    title: "Resource Tracker",
    icon: "fa-solid fa-cubes-stacked",
    visible: true,
    button: true,
    onClick: () => getResourceTracker().toggle()
  },
  resourceWidget: {
    name: "pf2e-resource-widget-open",
    title: "Trackers HUD",
    icon: "fa-solid fa-layer-group",
    visible: true,
    button: true,
    onClick: () => getResourceWidget().toggle()
  },
  placeParty: {
    name: "pf2e-place-party",
    title: "Place Party",
    icon: "fa-solid fa-users",
    visible: true,
    button: true,
    onClick: () => PartyPlacement.startPlacement()
  },
  placeSceneLink: {
    name: "pf2e-place-scene-link",
    title: "Place Scene Pin",
    icon: "fa-solid fa-location-dot",
    visible: true,
    button: true,
    onClick: () => SceneLinks.openPlacementPicker()
  },
  quickShapes: {
    name: "pf2e-quick-shapes",
    title: "Quick Shapes",
    icon: "fa-solid fa-draw-polygon",
    visible: true,
    button: true,
    onClick: () => getQuickShapes().toggle()
  },
  playersGuide: {
    name: "pf2e-players-guide",
    title: "Player's Guide Generator",
    icon: "fa-solid fa-book-bookmark",
    visible: true,
    button: true,
    onClick: () => getPlayersGuide().toggle()
  },
  ruleBuilder: {
    name: "pf2e-rule-builder",
    title: "Custom Item Builder",
    icon: "fa-solid fa-hammer",
    visible: true,
    button: true,
    onClick: () => getRuleBuilder().toggle()
  },
  merchantShop: {
    name: "pf2e-merchant-shop",
    title: "Merchant Shop",
    icon: "fa-solid fa-store",
    visible: true,
    button: true,
    onClick: () => getMerchantShop().toggle()
  },
  partyLoot: {
    name: "pf2e-party-loot",
    title: "Party Loot Generator",
    icon: "fa-solid fa-gem",
    visible: true,
    button: true,
    onClick: () => getPartyLoot().toggle()
  },
  journalStyler: {
    name: "pf2e-journal-styler",
    title: "AP Journal Editor",
    icon: "fa-solid fa-feather-pointed",
    visible: true,
    button: true,
    onClick: () => JournalTemplateDialog.open()
  },
  stickyNotes: {
    name: "pf2e-sticky-notes",
    title: "GM Sticky Note",
    icon: "fa-solid fa-note-sticky",
    visible: true,
    button: true,
    onClick: () => stickyNotesManager.createNote()
  },
  fileBrowser: {
    name: "pf2e-file-browser",
    title: "Quick File Browser",
    icon: "fa-solid fa-folder-tree",
    visible: true,
    button: true,
    onClick: () => getFileBrowser().toggle()
  },
  characterChecker: {
    name: "pf2e-character-checker",
    title: "PF2e Character Checker",
    icon: "fa-solid fa-clipboard-check",
    visible: true,
    button: true,
    onClick: () => toggleCharacterCheckerForSelection()
  },
  levelPlanner: {
    name: "pf2e-level-planner",
    title: "PF2e Level Planner",
    icon: "fa-solid fa-stairs",
    visible: true,
    button: true,
    onClick: () => toggleLevelPlannerForSelection()
  },
  performanceMonitor: {
    name: "pf2e-performance-monitor",
    title: "Performance Profiler",
    icon: "fa-solid fa-gauge-high",
    visible: true,
    button: true,
    onClick: () => getPerformanceMonitor().toggle()
  }
};

function registerSceneControls(controls) {
  const isGM = Boolean(game.user?.isGM);

  // Support Array (v12 and earlier), Map/Collection, or Record/Object (v13/v14)
  const findControl = (name) => {
    if (Array.isArray(controls)) return controls.find(c => c?.name === name);
    if (controls instanceof Map || typeof controls?.get === "function") return controls.get(name);
    if (controls && typeof controls === "object") return controls[name] || Object.values(controls).find(c => c?.name === name);
    return null;
  };

  const tokenControl = findControl("token") || findControl("tokens");
  const tokenLayerName = tokenControl?.layer || "tokens";

  const insertTool = (ctrl, tool) => {
    if (!ctrl) return;
    if (Array.isArray(ctrl.tools)) {
      const idx = ctrl.tools.findIndex(t => t?.name === tool.name);
      if (idx >= 0) ctrl.tools[idx] = tool;
      else ctrl.tools.push(tool);
    } else if (ctrl.tools instanceof Map || typeof ctrl.tools?.set === "function") {
      ctrl.tools.set(tool.name, tool);
    } else if (ctrl.tools && typeof ctrl.tools === "object") {
      ctrl.tools[tool.name] = tool;
    }
  };

  // Native Token Select tool (Foundry v14 requires `interaction: true` and `control: true`
  // on the select tool so Token._canControl allows clicking & drag-selecting tokens)
  const nativeSelectTool = Array.isArray(tokenControl?.tools)
    ? tokenControl.tools.find(t => t?.name === "select")
    : (tokenControl?.tools?.get?.("select") || tokenControl?.tools?.select || null);
  const selectTokensTool = {
    ...(nativeSelectTool ? { ...nativeSelectTool } : {}),
    name: "select",
    title: nativeSelectTool?.title || (game.i18n?.has?.("CONTROLS.BasicSelect")
      ? game.i18n.localize("CONTROLS.BasicSelect")
      : "Select Tokens"),
    icon: nativeSelectTool?.icon || "fa-solid fa-expand",
    interaction: true,
    control: true,
    order: 0,
    visible: true
  };

  // GM-only tools added to Foundry built-in control groups
  const quickShapesEnabled = isGM && isQuickShapesEnabled();
  const merchantShopEnabled = isMerchantShopEnabled();
  const playersGuideEnabled = isGM && isPlayersGuideEnabled();
  const ruleBuilderEnabled = isGM && isRuleBuilderEnabled();
  const partyLootEnabled = isGM && isPartyLootEnabled();
  if (isGM) {
    const scenesControl = findControl("scenes");
    if (scenesControl) {
      insertTool(scenesControl, SCENE_CONTROL_TOOLS.sceneSwitcher);
      insertTool(scenesControl, SCENE_CONTROL_TOOLS.placeSceneLink);
    }
    if (quickShapesEnabled) {
      const regionsControl = findControl("regions") || findControl("region");
      if (regionsControl) {
        insertTool(regionsControl, SCENE_CONTROL_TOOLS.quickShapes);
      }
    }
  }

  const perfEnabled = isGM && performanceMonitor.isEnabled();
  const plannerEnabled = isLevelPlannerEnabled();
  const T = SCENE_CONTROL_TOOLS;

  const registerGroup = (group) => {
    if (Array.isArray(controls)) {
      const existingIdx = controls.findIndex(c => c?.name === group.name);
      if (existingIdx >= 0) controls[existingIdx] = group;
      else controls.push(group);
    } else if (controls instanceof Map || typeof controls?.set === "function") {
      controls.set(group.name, group);
    } else if (controls && typeof controls === "object") {
      controls[group.name] = group;
    }
  };

  const buildControlGroup = (name, title, icon, toolsList) => {
    const ordered = toolsList.map((tool, index) => ({ ...tool, order: index }));
    const toolsObj = {};
    for (const t of ordered) toolsObj[t.name] = t;
    return {
      name,
      title,
      icon,
      layer: tokenLayerName,
      activeTool: "select",
      visible: true,
      onChange: (_event, active) => {
        if (!active || syncingTokenLayer || !canvas?.ready || !canvas.tokens) return;
        if (!canvas.tokens.active) {
          syncingTokenLayer = true;
          try {
            canvas.tokens.activate();
            if (ui.controls?.control?.name !== name && typeof ui.controls?.activate === "function") {
              ui.controls.activate({ control: name, tool: "select" });
            }
          } finally {
            syncingTokenLayer = false;
          }
        }
      },
      onToolChange: () => {
        canvas?.tokens?.setAllRenderFlags?.({ refreshState: true });
      },
      tools: Array.isArray(controls) ? ordered : toolsObj
    };
  };

  // 1. Session GM Utilities (live at-the-table tools for GM; Trackers HUD + enabled Player tools for Players)
  const sessionTools = isGM
    ? [
        selectTokensTool,
        T.gmScreen,
        T.soundPad,
        T.sceneSwitcher,
        T.placeParty,
        ...(quickShapesEnabled ? [T.quickShapes] : []),
        ...(merchantShopEnabled ? [T.merchantShop] : []),
        T.stickyNotes,
        T.resourceTracker,
        T.resourceWidget
      ]
    : [
        selectTokensTool,
        T.resourceWidget,
        ...(merchantShopEnabled ? [T.merchantShop] : []),
        ...(plannerEnabled ? [T.levelPlanner] : [])
      ];

  registerGroup(
    buildControlGroup(
      "pf2e-gm-utilities",
      isGM ? "Session GM Utilities" : "Player Utilities",
      GM_UTILITIES_MENU_ICON,
      sessionTools
    )
  );

  // 2. Planning GM Utilities (strictly GM-only prep, authoring, auditing & diagnostics)
  if (isGM) {
    const planningTools = [
      selectTokensTool,
      ...(partyLootEnabled ? [T.partyLoot] : []),
      ...(ruleBuilderEnabled ? [T.ruleBuilder] : []),
      ...(playersGuideEnabled ? [T.playersGuide] : []),
      T.placeSceneLink,
      T.journalStyler,
      T.fileBrowser,
      T.characterChecker,
      ...(plannerEnabled ? [T.levelPlanner] : []),
      ...(perfEnabled ? [T.performanceMonitor] : [])
    ];
    registerGroup(
      buildControlGroup(
        "pf2e-gm-planning",
        "Planning GM Utilities",
        GM_PLANNING_MENU_ICON,
        planningTools
      )
    );
  }
}

/* ------------------------------------------------------------------------- */
/* 4. SIDEBAR DIRECTORY HEADER BUTTONS                                       */
/* ------------------------------------------------------------------------- */

function injectSidebarHeaderButton(html, { className, title, icon, label, onClick }) {
  if (!game.user?.isGM) return;

  const root = resolveHtmlRoot(html);
  if (!root) return;

  const headerActions = root.querySelector?.(".header-actions");
  if (headerActions && !headerActions.querySelector(`.${className}`)) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = className;
    btn.title = title;
    btn.innerHTML = `<i class="${icon}"></i> ${label}`;
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      onClick();
    });
    headerActions.appendChild(btn);
  }
}

/* ------------------------------------------------------------------------- */
/* 5. MACRO SMART SYNC                                                       */
/* ------------------------------------------------------------------------- */

const DESIRED_MACROS = [
  {
    name: SOUND_PAD_MACRO_NAME,
    icon: SOUND_PAD_MACRO_ICON,
    command: `game.pf2eAwesomeGmUtilities.soundPad.toggle();`
  },
  {
    name: PANIC_STOP_MACRO_NAME,
    icon: PANIC_STOP_MACRO_ICON,
    command: `game.pf2eAwesomeGmUtilities.soundPad.stopAll();`
  },
  {
    name: SCENE_SWITCHER_MACRO_NAME,
    icon: SCENE_SWITCHER_MACRO_ICON,
    command: `game.pf2eAwesomeGmUtilities.sceneSwitcher.toggle();`
  },
  {
    name: RESOURCE_TRACKER_MACRO_NAME,
    icon: RESOURCE_TRACKER_MACRO_ICON,
    command: `game.pf2eAwesomeGmUtilities.resourceTracker.toggle();`
  },
  {
    name: RESOURCE_WIDGET_MACRO_NAME,
    icon: RESOURCE_WIDGET_MACRO_ICON,
    command: `game.pf2eAwesomeGmUtilities.resourceWidget.toggle();`
  },
  {
    name: PLACE_PARTY_MACRO_NAME,
    icon: PLACE_PARTY_MACRO_ICON,
    command: `game.pf2eAwesomeGmUtilities.placeParty();`
  },
  {
    name: PLACE_SCENE_LINK_MACRO_NAME,
    icon: PLACE_SCENE_LINK_MACRO_ICON,
    command: `game.pf2eAwesomeGmUtilities.placeSceneLink();`
  },
  {
    name: CHARACTER_CHECKER_MACRO_NAME,
    icon: CHARACTER_CHECKER_MACRO_ICON,
    command: `game.pf2eAwesomeGmUtilities.characterChecker.toggle();`
  },
  {
    name: GM_SCREEN_MACRO_NAME,
    icon: GM_SCREEN_MACRO_ICON,
    command: `game.pf2eAwesomeGmUtilities.gmScreen.toggle();`
  },
  {
    name: FILE_BROWSER_MACRO_NAME,
    icon: FILE_BROWSER_MACRO_ICON,
    command: `game.pf2eAwesomeGmUtilities.fileBrowser.toggle();`
  },
  {
    name: STICKY_NOTES_MACRO_NAME,
    icon: STICKY_NOTES_MACRO_ICON,
    command: `game.pf2eAwesomeGmUtilities.stickyNotes.createNote();`
  },
  {
    name: QUICK_SHAPES_MACRO_NAME,
    icon: QUICK_SHAPES_MACRO_ICON,
    command: `game.pf2eAwesomeGmUtilities.quickShapes.toggle();`
  },
  {
    name: PLAYERS_GUIDE_MACRO_NAME,
    icon: PLAYERS_GUIDE_MACRO_ICON,
    command: `game.pf2eAwesomeGmUtilities.playersGuide.toggle();`
  },
  {
    name: RULE_BUILDER_MACRO_NAME,
    icon: RULE_BUILDER_MACRO_ICON,
    command: `game.pf2eAwesomeGmUtilities.ruleBuilder.toggle();`
  },
  {
    name: MERCHANT_SHOP_MACRO_NAME,
    icon: MERCHANT_SHOP_MACRO_ICON,
    command: `game.pf2eAwesomeGmUtilities.merchantShop.toggle();`
  },
  {
    name: PARTY_LOOT_MACRO_NAME,
    icon: PARTY_LOOT_MACRO_ICON,
    command: `game.pf2eAwesomeGmUtilities.partyLoot.toggle();`
  }
];

async function getOrCreateFolder(name, type) {
  let folder = game.folders.find(f => f.name === name && f.type === type);
  const gmOnlyOwnership = { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE };
  if (!folder) {
    try {
      folder = await Folder.create({
        name: name,
        type: type,
        parent: null,
        color: MACRO_FOLDER_COLOR,
        ownership: gmOnlyOwnership
      });
    } catch (err) {
      console.error(`PF2e Awesome GM Utilities | Failed to create folder: ${name}`, err);
      return null;
    }
  } else {
    const currentDef = folder.ownership?.default;
    if (currentDef !== CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE) {
      await folder.update({ ownership: gmOnlyOwnership });
    }
  }
  return folder;
}

async function syncMacros() {
  if (!game.user?.isGM) return;
  const shouldSync = game.settings.get(MODULE_ID, "autoSyncMacros");
  if (!shouldSync) return;

  const folder = await getOrCreateFolder(MACRO_FOLDER_NAME, "Macro");
  if (!folder) return;

  const gmOnlyOwnership = { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE };
  const toUpdate = [];
  const toCreate = [];

  for (const desired of DESIRED_MACROS) {
    if (desired.name === QUICK_SHAPES_MACRO_NAME && !isQuickShapesEnabled()) continue;
    if (desired.name === PLAYERS_GUIDE_MACRO_NAME && !isPlayersGuideEnabled()) continue;
    if (desired.name === RULE_BUILDER_MACRO_NAME && !isRuleBuilderEnabled()) continue;
    if (desired.name === MERCHANT_SHOP_MACRO_NAME && !isMerchantShopEnabled()) continue;
    if (desired.name === PARTY_LOOT_MACRO_NAME && !isPartyLootEnabled()) continue;
    const existing = game.macros.find(m =>
      m.flags?.[MODULE_ID]?.isModuleMacro
        ? m.name === desired.name
        : (m.name === desired.name && m.folder?.id === folder.id)
    );

    if (existing) {
      const currentDefault = existing.ownership?.default;
      const needsUpdate =
        existing.command !== desired.command ||
        existing.img !== desired.icon ||
        existing.folder?.id !== folder.id ||
        currentDefault !== CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE ||
        !existing.flags?.[MODULE_ID]?.isModuleMacro;

      if (needsUpdate) {
        toUpdate.push({
          _id: existing.id,
          command: desired.command,
          img: desired.icon,
          folder: folder.id,
          ownership: gmOnlyOwnership,
          [`flags.${MODULE_ID}.isModuleMacro`]: true
        });
      }
    } else {
      toCreate.push({
        name: desired.name,
        type: "script",
        img: desired.icon,
        command: desired.command,
        folder: folder.id,
        ownership: gmOnlyOwnership,
        flags: { [MODULE_ID]: { isModuleMacro: true } }
      });
    }
  }

  if (toUpdate.length > 0) {
    await Macro.updateDocuments(toUpdate);
  }
  if (toCreate.length > 0) {
    await Macro.createDocuments(toCreate, { renderSheet: false });
  }
}

Hooks.once("init", () => {
  console.log("PF2e Awesome GM Utilities | Initializing Module...");
  registerSettings();
  performanceMonitor.onInit();
  registerKeybindings();
  JournalEditor.initialize();
});

Hooks.once("setup", () => {
  // Register libWrapper wrappers during `setup` (after lib-wrapper initializes in `init`)
  SceneLinks._patchNotePlaceables();
});

Hooks.on("getSceneControlButtons", (controls) => {
  registerSceneControls(controls);
});

Hooks.on("renderPlaylistDirectory", (app, html) => {
  injectSidebarHeaderButton(html, {
    className: "pf2e-sound-pad-btn",
    title: "Open Music & SFX Sound Pad",
    icon: "fa-solid fa-compact-disc",
    label: "Sound Pad",
    onClick: () => getSoundPad().toggle()
  });
});

Hooks.on("renderSceneDirectory", (app, html) => {
  injectSidebarHeaderButton(html, {
    className: "pf2e-scene-switcher-btn",
    title: "Open Scene Switcher",
    icon: "fa-solid fa-map-location-dot",
    label: "Scene Switcher",
    onClick: () => getSceneSwitcher().toggle()
  });
});

Hooks.on("renderSettingsConfig", (app, html) => {
  injectSettingsSectionHeaders(html);
});

Hooks.once("ready", async () => {
  if (typeof document !== "undefined" && document.body) {
    document.body.classList.toggle("is-gm", Boolean(game.user?.isGM));
    document.body.classList.toggle("is-player", !game.user?.isGM);
  }
  // Ensure GM-only client settings are strictly hidden from non-GM players in Configure Settings
  for (const key of ["soundPadOpacity", "sceneSwitcherOpacity", "resourceTrackerOpacity", "sceneLinkSingleClick"]) {
    const reg = game.settings?.settings?.get?.(`${MODULE_ID}.${key}`);
    if (reg) reg.config = Boolean(game.user?.isGM);
  }
  // Global API namespace
  game.pf2eAwesomeGmUtilities = game.pf2eAwesomeGmUtilities || {};
  
  // Sound Pad API
  game.pf2eAwesomeGmUtilities.soundPad = {
    get app() { return getSoundPad(); },
    render: (options = { force: true }) => getSoundPad().render(options),
    toggle: () => getSoundPad().toggle(),
    stopAll: () => audioController.stopAll(),
    seek: (seconds) => audioController.seek(seconds),
    skip: (delta) => audioController.skipOffset(delta),
    audioController: audioController
  };

  // Scene Switcher API & Lightweight GM Scene History
  if (game.user?.isGM) {
    SceneSwitcherApp.initializeHistory();
  }
  game.pf2eAwesomeGmUtilities.sceneSwitcher = {
    get app() { return getSceneSwitcher(); },
    render: (options = { force: true }) => getSceneSwitcher().render(options),
    toggle: () => getSceneSwitcher().toggle(),
    goBack: (opts) => getSceneSwitcher().goBack(opts),
    view: (id) => getSceneSwitcher().viewScene(id),
    activate: (id) => getSceneSwitcher().activateScene(id),
    pull: (id) => getSceneSwitcher().pullPlayers(id),
    activateAndPull: (id) => getSceneSwitcher().activateAndPull(id),
    addScene: (id) => getSceneSwitcher().addScene(id),
    removeScene: (id) => getSceneSwitcher().removeScene(id),
    addNavigatedScenes: () => getSceneSwitcher().addNavigatedScenes(),
    clearSession: () => getSceneSwitcher().confirmClearSession()
  };

  // Resource Tracker API
  game.pf2eAwesomeGmUtilities.resourceTracker = {
    get app() { return getResourceTracker(); },
    render: (options = { force: true }) => getResourceTracker().render(options),
    toggle: () => getResourceTracker().toggle(),
    adjust: (id, delta) => getResourceTracker().adjustValue(id, delta),
    setValue: (id, val) => getResourceTracker().setValue(id, val),
    reset: (id) => getResourceTracker().resetValue(id),
    postToChat: (id) => getResourceTracker().postToChat(id),
    addTracker: (presetId) => getResourceTracker().openCreateDialog(presetId),
    editTracker: (id) => getResourceTracker().openEditDialog(id),
    deleteTracker: (id) => getResourceTracker().deleteTracker(id)
  };

  // Floating Resource Widget HUD API
  game.pf2eAwesomeGmUtilities.resourceWidget = {
    get app() { return getResourceWidget(); },
    render: (options = { force: true }) => getResourceWidget().render(options),
    toggle: () => getResourceWidget().toggle(),
    close: () => getResourceWidget().close(),
    sync: () => syncWidgetApp(),
    resetPosition: async () => {
      const app = getResourceWidget();
      await app.resetPosition();
    }
  };

  // Party Placement API
  game.pf2eAwesomeGmUtilities.placeParty = () => PartyPlacement.startPlacement();
  game.pf2eAwesomeGmUtilities.partyPlacement = PartyPlacement;

  // Scene Links API & Initialization
  game.pf2eAwesomeGmUtilities.placeSceneLink = (options) => SceneLinks.openPlacementPicker(options);
  game.pf2eAwesomeGmUtilities.sceneLinks = SceneLinks;
  SceneLinks.initialize();

  // Advanced Journal Editor API
  game.pf2eAwesomeGmUtilities.journalEditor = {
    open: (options) => JournalTemplateDialog.open(options)
  };

  // PF2e Character Completeness Checker & Opt-In Level 1-20 Build Planner API
  registerCharacterSheetCheckerIntegration(
    (actor) => getCharacterChecker().openForActor(actor),
    (actor) => getLevelPlanner().openForActor(actor)
  );
  registerSheetLevelUpPrompt((actor, focusLevel) => getLevelPlanner().openForActor(actor, focusLevel));
  game.pf2eAwesomeGmUtilities.characterChecker = {
    get app() { return getCharacterChecker(); },
    toggle: () => toggleCharacterCheckerForSelection(),
    open: (actorOrId) => getCharacterChecker().openForActor(actorOrId),
    analyze: (actor) => analyzeCharacter(actor),
    syncSpellcasting: (actor) => createOrSyncAllSpellcastingEntries(actor)
  };
  game.pf2eAwesomeGmUtilities.levelPlanner = {
    get app() { return getLevelPlanner(); },
    isEnabled: () => isLevelPlannerEnabled(),
    toggle: () => toggleLevelPlannerForSelection(),
    open: (actorOrId, focusLevel) => getLevelPlanner().openForActor(actorOrId, focusLevel),
    buildRoadmap: (actor) => buildLevelRoadmap(actor),
    applyLevelUp: (actor) => applyPlannedLevelUp(actor),
    inspectRevert: (actor, targetLevel) => inspectLevelRevert(actor, targetLevel),
    revertToLevel: (actor, targetLevel, options) => revertActorToLevel(actor, targetLevel, options)
  };

  // Lightweight Combat Tracker Dock (Opt-In; zero hooks when disabled, auto-mounts during active combat)
  combatDockController.onReady();
  game.pf2eAwesomeGmUtilities.combatDock = {
    controller: combatDockController,
    isEnabled: () => combatDockController.isEnabled(),
    refresh: () => combatDockController.sync()
  };

  // Better PF2e Shop & Merchant UI (Socket listener runs on GM & Players only when enabled)
  MerchantShopApp.setEnabled(isMerchantShopEnabled());
  game.pf2eAwesomeGmUtilities.merchantShop = {
    get app() { return getMerchantShop(); },
    isEnabled: () => isMerchantShopEnabled(),
    toggle: () => getMerchantShop().toggle(),
    open: (merchantOrId) => getMerchantShop().openForMerchant(merchantOrId)
  };

  // Performance Checker & Module Profiler API + Quick-Reference GM Screen API (Strictly GM-Only)
  performanceMonitor.onReady();
  if (game.user.isGM) {
    game.pf2eAwesomeGmUtilities.gmScreen = {
      get app() { return getGmScreen(); },
      toggle: () => getGmScreen().toggle(),
      render: (options = { force: true }) => getGmScreen().render(options)
    };

    game.pf2eAwesomeGmUtilities.fileBrowser = {
      get app() { return getFileBrowser(); },
      toggle: () => getFileBrowser().toggle(),
      open: (opts) => getFileBrowser().open(opts),
      render: (options = { force: true }) => getFileBrowser().render(options)
    };

    game.pf2eAwesomeGmUtilities.stickyNotes = {
      manager: stickyNotesManager,
      toggle: () => stickyNotesManager.createNote(),
      createNote: (opts) => stickyNotesManager.createNote(opts),
      openNote: (id) => stickyNotesManager.openNote(id),
      hideAll: () => stickyNotesManager.hideAllOpen(),
      openJournal: () => stickyNotesManager.openTargetJournalSheet()
    };

    QuickShapesApp.setEnabled(isQuickShapesEnabled());
    game.pf2eAwesomeGmUtilities.quickShapes = {
      get app() { return getQuickShapes(); },
      isEnabled: () => isQuickShapesEnabled(),
      toggle: () => getQuickShapes().toggle(),
      render: (options = { force: true }) => getQuickShapes().render(options),
      place: () => getQuickShapes().startCanvasPlacement(),
      placeOnToken: () => getQuickShapes().placeOnSelectedToken(),
      clear: () => getQuickShapes().clearSceneQuickShapes(),
      handleRegionEvent: (event, region, behavior) => handleQuickShapeRegionEvent(event, region, behavior)
    };

    game.pf2eAwesomeGmUtilities.playersGuide = {
      get app() { return getPlayersGuide(); },
      isEnabled: () => isPlayersGuideEnabled(),
      toggle: () => getPlayersGuide().toggle(),
      render: (options = { force: true }) => getPlayersGuide().render(options)
    };

    game.pf2eAwesomeGmUtilities.ruleBuilder = {
      get app() { return getRuleBuilder(); },
      isEnabled: () => isRuleBuilderEnabled(),
      toggle: () => getRuleBuilder().toggle(),
      render: (options = { force: true }) => getRuleBuilder().render(options),
      openForItem: (itemDoc) => getRuleBuilder().openForItem(itemDoc)
    };

    game.pf2eAwesomeGmUtilities.partyLoot = {
      get app() { return getPartyLoot(); },
      isEnabled: () => isPartyLootEnabled(),
      toggle: () => getPartyLoot().toggle(),
      render: (options = { force: true }) => getPartyLoot().render(options)
    };

    game.pf2eAwesomeGmUtilities.performanceMonitor = {
      engine: performanceMonitor,
      get app() { return getPerformanceMonitor(); },
      get hud() { return getPerformanceHud(); },
      toggle: () => {
        if (!game.user?.isGM) return;
        if (!performanceMonitor.isEnabled()) {
          ui.notifications?.warn("Enable 'Performance Checker & Module Profiler' in Module Settings first.");
          return;
        }
        getPerformanceMonitor().toggle();
      },
      toggleHud: () => {
        if (!game.user?.isGM) return;
        if (!performanceMonitor.isEnabled()) {
          ui.notifications?.warn("Enable 'Performance Checker & Module Profiler' in Module Settings first.");
          return;
        }
        getPerformanceHud().toggle();
      },
      runAudit: () => (game.user?.isGM ? performanceMonitor.runDeepAudit() : null),
      exportReport: () => (game.user?.isGM ? performanceMonitor.generateReportText() : "")
    };
  }

  // Helper function to re-sync or recreate macros on demand
  game.pf2eAwesomeGmUtilities.syncMacros = async () => await syncMacros();

  // Auto-render floating widget if there are visible trackers for this user
  try {
    if (countVisibleTrackers(Boolean(game.user?.isGM)) > 0) {
      getResourceWidget().render({ force: true });
    }
  } catch (err) {
    console.warn("PF2e Awesome GM Utilities | Failed to auto-render resource widget:", err);
  }

  // Restore any GM Sticky Notes left open on screen (zero overhead when empty; GM-only)
  if (game.user?.isGM) {
    try {
      stickyNotesManager.restoreOpenNotes();
    } catch (err) {
      console.warn("PF2e Awesome GM Utilities | Failed to restore GM sticky notes:", err);
    }
  }

  // Run macro sync on active GM only (prevents multi-GM duplicate creation races)
  const isActiveGM = typeof game.user?.isActiveGM === "boolean"
    ? game.user.isActiveGM
    : Boolean(game.user?.isGM);
  if (isActiveGM) {
    try {
      await syncMacros();
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed to sync macros:", err);
    }
  }

  console.log("PF2e Awesome GM Utilities | Ready.");
});
