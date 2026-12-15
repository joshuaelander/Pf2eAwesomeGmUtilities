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
  MEDIA_FINDER_MACRO_NAME,
  MEDIA_FINDER_MACRO_ICON,
  ROLL_PROMPTER_MACRO_NAME,
  ROLL_PROMPTER_MACRO_ICON,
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
  CREATURE_BUILDER_MACRO_NAME,
  CREATURE_BUILDER_MACRO_ICON,
  MACRO_FOLDER_NAME,
  MACRO_FOLDER_COLOR,
  GM_UTILITIES_MENU_ICON,
  GM_PLANNING_MENU_ICON,
  DEFAULT_BANKS,
  DEFAULT_SESSION_SCENES,
  DEFAULT_RESOURCE_TRACKERS
} from "./constants.js";
import { audioController, SOUND_PAD_QUEUE_SETTING, SOUND_PAD_PLAY_NEXT_MODE_SETTING } from "./sound-pad/audio-controller.js";
import { SoundPadApp } from "./sound-pad/sound-pad-app.js";
import { SceneSwitcherApp } from "./scenes/scene-switcher.js";
import { ResourceTrackerApp } from "./resource-tracker/resource-tracker-app.js";
import { ResourceWidgetApp } from "./resource-tracker/resource-widget-app.js";
import { PartyPlacement } from "./scenes/party-placement.js";
import { SceneLinks } from "./scenes/scene-links.js";
import { JournalEditor, JournalTemplateDialog } from "./tools/journal-editor.js";
import { performanceMonitor, PerformanceMonitorApp, PerformanceHudApp } from "./tools/performance-monitor.js";
import {
  CharacterCheckerApp,
  isCharacterCheckerEnabled,
  registerCharacterSheetCheckerIntegration
} from "./character/character-checker-app.js";
import { analyzeCharacter, createOrSyncAllSpellcastingEntries } from "./character/character-checker-engine.js";
import { LevelPlannerApp, registerSheetLevelUpPrompt } from "./character/level-planner-app.js";
import {
  applyPlannedLevelUp,
  buildLevelRoadmap,
  inspectLevelRevert,
  isLevelPlannerEnabled,
  revertActorToLevel
} from "./character/level-planner-engine.js";
import {
  BROWSER_QUICK_ADD_ENABLE_SETTING,
  BROWSER_QUICK_ADD_CLOSE_FEATS_SETTING,
  BROWSER_QUICK_ADD_CLOSE_OTHER_SETTING,
  isBrowserQuickAddEnabled,
  setBrowserQuickAddEnabled,
  setBrowserQuickAddContext,
  refreshBrowserQuickAddBar
} from "./character/browser-quick-add.js";
import { GmScreenApp } from "./gm-screen/gm-screen-app.js";
import { FileBrowserApp } from "./tools/file-browser.js";
import {
  MediaFinderApp,
  MEDIA_FINDER_ENABLE_SETTING,
  isMediaFinderEnabled,
  setMediaFinderEnabled,
  stopMediaFinderLiveAudio,
  promptClearMediaFinderIndexOnDisable
} from "./tools/media-finder.js";
import {
  ROLL_PROMPTER_ENABLE_SETTING,
  ROLL_PROMPTER_DEFAULT_PROMPT_SETTING,
  ROLL_PROMPTER_JOURNAL_MODE_SETTING,
  isRollPrompterEnabled,
  setRollPrompterEnabled,
  getRollPrompter,
  syncRollPrompterDefaultPrompt,
  syncRollPrompterJournalButtons
} from "./tools/roll-prompter.js";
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
import {
  CreatureBuilderApp,
  CREATURE_BUILDER_ENABLE_SETTING,
  isCreatureBuilderEnabled,
  cancelActivePlacement
} from "./tools/creature-builder.js";
import {
  QOL_COMPACT_HEADERS_SETTING,
  QOL_MOVE_TO_FOLDER_SETTING,
  QOL_PROPERTY_RUNES_ITEM_SETTING,
  QOL_PROPERTY_RUNES_ACTOR_SETTING,
  QOL_WEAPON_BASE_DAMAGE_SETTING,
  QOL_HIDE_SELL_ALL_SETTING,
  QOL_HIGHLIGHT_LANGUAGES_SETTING,
  isCompactHeadersEnabled,
  isMoveToFolderEnabled,
  isPropertyRunesItemSheetEnabled,
  isPropertyRunesActorSheetEnabled,
  isWeaponBaseDamageEnabled,
  isHideSellAllTreasureEnabled,
  isHighlightKnownLanguagesEnabled,
  setCompactSheetHeadersEnabled,
  setMoveToFolderEnabled,
  setPropertyRunesItemSheetEnabled,
  setPropertyRunesActorSheetEnabled,
  setWeaponBaseDamageEnabled,
  setHideSellAllTreasureEnabled,
  setHighlightKnownLanguagesEnabled,
  registerQolInitHooks,
  initializeQolTweaks
} from "./tools/qol-tweaks.js";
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
let mediaFinderInstance = null;
let quickShapesInstance = null;
let playersGuideInstance = null;
let ruleBuilderInstance = null;
let partyLootInstance = null;
let creatureBuilderInstance = null;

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

function getMediaFinder() {
  if (!mediaFinderInstance) {
    mediaFinderInstance = new MediaFinderApp();
  }
  return mediaFinderInstance;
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

function getCreatureBuilder() {
  if (!creatureBuilderInstance) {
    creatureBuilderInstance = new CreatureBuilderApp();
  }
  return creatureBuilderInstance;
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

function isFeatureEnabled(key, defaultVal = true) {
  try {
    return Boolean(game.settings?.get(MODULE_ID, key));
  } catch {
    return defaultVal;
  }
}

/* ------------------------------------------------------------------------- */
/* 1. SETTINGS REGISTRATION                                                  */
/* ------------------------------------------------------------------------- */

function registerSettings() {
  const isGM = isUserGM();

  /* ======================================================================= */
  /* GROUP 1: SESSION GM UTILITIES                                           */
  /* ======================================================================= */

  // ---- PF2e GM Screen ----
  game.settings.register(MODULE_ID, "enableGmScreen", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableGmScreen.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableGmScreen.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      if (!game.user?.isGM) return;
      if (!enabled && gmScreenInstance?.rendered) gmScreenInstance.close();
      ui.controls?.render?.({ reset: true });
    }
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

  // ---- Roll Prompter ----
  game.settings.register(MODULE_ID, ROLL_PROMPTER_ENABLE_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableRollPrompter.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableRollPrompter.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      setRollPrompterEnabled(Boolean(enabled));
      if (game.user?.isGM) ui.controls?.render?.({ reset: true });
    }
  });

  game.settings.register(MODULE_ID, ROLL_PROMPTER_DEFAULT_PROMPT_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.RollPrompterDefaultPrompt.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.RollPrompterDefaultPrompt.Hint"),
    scope: "client",
    config: isGM,
    type: String,
    choices: {
      hide: game.i18n.localize("PF2E_AWESOME_GM.Settings.RollPrompterDefaultPrompt.Hide"),
      show: game.i18n.localize("PF2E_AWESOME_GM.Settings.RollPrompterDefaultPrompt.Show")
    },
    default: "hide",
    onChange: () => {
      syncRollPrompterDefaultPrompt();
    }
  });

  game.settings.register(MODULE_ID, ROLL_PROMPTER_JOURNAL_MODE_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.RollPrompterJournalClickMode.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.RollPrompterJournalClickMode.Hint"),
    scope: "client",
    config: isGM,
    type: String,
    choices: {
      single: game.i18n.localize("PF2E_AWESOME_GM.Settings.RollPrompterJournalClickMode.Single"),
      paragraph: game.i18n.localize("PF2E_AWESOME_GM.Settings.RollPrompterJournalClickMode.Paragraph")
    },
    default: "single",
    onChange: () => {
      syncRollPrompterJournalButtons();
    }
  });

  // ---- Sound Pad ----
  game.settings.register(MODULE_ID, "enableSoundPad", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableSoundPad.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableSoundPad.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      if (!game.user?.isGM) return;
      if (!enabled) {
        if (soundPadInstance?.rendered) soundPadInstance.close();
        document.querySelectorAll(".pf2e-sound-pad-btn").forEach(el => el.remove());
      } else {
        ui.playlists?.render?.();
      }
      ui.controls?.render?.({ reset: true });
    }
  });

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

  // Sound Pad: Enable Up Next Queue
  game.settings.register(MODULE_ID, SOUND_PAD_QUEUE_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.SoundPadEnableQueue.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.SoundPadEnableQueue.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: async (enabled) => {
      await audioController.setQueueEnabled(Boolean(enabled));
      if (soundPadInstance?.rendered) {
        soundPadInstance.render({ force: false });
      }
    }
  });

  // Sound Pad: Play Next Button Behavior
  game.settings.register(MODULE_ID, SOUND_PAD_PLAY_NEXT_MODE_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.SoundPadPlayNextBehavior.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.SoundPadPlayNextBehavior.Hint"),
    scope: "world",
    config: true,
    type: String,
    choices: {
      settings: game.i18n.localize("PF2E_AWESOME_GM.Settings.SoundPadPlayNextBehavior.Settings"),
      stopCurrent: game.i18n.localize("PF2E_AWESOME_GM.Settings.SoundPadPlayNextBehavior.StopCurrent")
    },
    default: "settings",
    onChange: () => {
      if (soundPadInstance?.rendered) {
        soundPadInstance.render({ force: false });
      }
    }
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

  // ---- Scene Switcher ----
  game.settings.register(MODULE_ID, "enableSceneSwitcher", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableSceneSwitcher.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableSceneSwitcher.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      if (!game.user?.isGM) return;
      if (!enabled) {
        if (sceneSwitcherInstance?.rendered) sceneSwitcherInstance.close();
        document.querySelectorAll(".pf2e-scene-switcher-btn").forEach(el => el.remove());
      } else {
        SceneSwitcherApp.initializeHistory();
        ui.scenes?.render?.();
      }
      ui.controls?.render?.({ reset: true });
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

  // ---- Place Party ----
  game.settings.register(MODULE_ID, "enablePlaceParty", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnablePlaceParty.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnablePlaceParty.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      if (!game.user?.isGM) return;
      ui.controls?.render?.({ reset: true });
    }
  });

  // ---- Quick Shapes ----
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
    }
  });

  // ---- Merchant Shop ----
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
    }
  });

  // ---- GM Sticky Note ----
  game.settings.register(MODULE_ID, "enableStickyNotes", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableStickyNotes.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableStickyNotes.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      if (!game.user?.isGM) return;
      if (!enabled) stickyNotesManager.hideAllOpen();
      ui.controls?.render?.({ reset: true });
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

  // ---- Resource Tracker & Trackers HUD ----
  game.settings.register(MODULE_ID, "enableResourceTracker", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableResourceTracker.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableResourceTracker.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      if (!enabled) {
        if (resourceTrackerInstance?.rendered) resourceTrackerInstance.close();
        if (resourceWidgetInstance?.rendered) resourceWidgetInstance.close({ userInitiated: false });
      } else {
        syncWidgetApp();
      }
      ui.controls?.render?.({ reset: true });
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

  // ---- Combat Tracker ----
  game.settings.register(MODULE_ID, COMBAT_DOCK_ENABLE_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableCombatDock.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableCombatDock.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      combatDockController.onSettingChanged(Boolean(enabled));
    }
  });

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
    default: "xlarge",
    onChange: () => {
      if (combatDockController.isEnabled()) combatDockController.sync();
    }
  });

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
    default: "center",
    onChange: () => {
      if (combatDockController.isEnabled()) combatDockController.sync();
    }
  });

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
    default: "portrait",
    onChange: () => {
      if (combatDockController.isEnabled()) combatDockController.sync();
    }
  });

  game.settings.register(MODULE_ID, COMBAT_DOCK_BG_OPACITY_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockBgOpacity.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockBgOpacity.Hint"),
    scope: "world",
    config: true,
    type: Number,
    range: { min: 0, max: 100, step: 5 },
    default: 0,
    onChange: (val) => {
      if (combatDockController.isEnabled()) combatDockController.applyBgOpacity(val);
    }
  });

  game.settings.register(MODULE_ID, COMBAT_DOCK_SHOW_INIT_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockShowInitiative.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockShowInitiative.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    onChange: () => {
      if (combatDockController.isEnabled()) combatDockController.sync();
    }
  });

  game.settings.register(MODULE_ID, COMBAT_DOCK_ANIMATE_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockTurnAnimation.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.CombatDockTurnAnimation.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });

  /* ======================================================================= */
  /* GROUP 2: PLANNING GM UTILITIES                                          */
  /* ======================================================================= */

  // ---- Monster & Hazard Builder ----
  game.settings.register(MODULE_ID, CREATURE_BUILDER_ENABLE_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableCreatureBuilder.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableCreatureBuilder.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      if (!game.user?.isGM) return;
      if (!enabled) {
        cancelActivePlacement();
        if (creatureBuilderInstance?.rendered) {
          creatureBuilderInstance.close();
        }
      }
      ui.controls?.render?.({ reset: true });
    }
  });

  // ---- Party Loot Generator ----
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
    }
  });

  // ---- Custom Item Builder ----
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
    }
  });

  // ---- Player's Guide Generator ----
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
    }
  });

  // ---- Scene Links & Map Pins ----
  game.settings.register(MODULE_ID, "enableSceneLinks", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableSceneLinks.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableSceneLinks.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      if (!game.user?.isGM) return;
      if (enabled) SceneLinks.initialize();
      ui.controls?.render?.({ reset: true });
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

  // ---- AP Journal Editor ----
  game.settings.register(MODULE_ID, "enableJournalEditor", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableJournalEditor.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableJournalEditor.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      if (!game.user?.isGM) return;
      ui.controls?.render?.({ reset: true });
    }
  });

  // ---- Media Finder ----
  game.settings.register(MODULE_ID, MEDIA_FINDER_ENABLE_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableMediaFinder.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableMediaFinder.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      setMediaFinderEnabled(Boolean(enabled));
      if (!enabled) {
        if (mediaFinderInstance?.rendered) mediaFinderInstance.close();
        if (game.user?.isGM) promptClearMediaFinderIndexOnDisable();
      }
      if (game.user?.isGM) ui.controls?.render?.({ reset: true });
    }
  });

  // ---- Quick File Browser ----
  game.settings.register(MODULE_ID, "enableFileBrowser", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableFileBrowser.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableFileBrowser.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      if (!game.user?.isGM) return;
      if (!enabled && fileBrowserInstance?.rendered) fileBrowserInstance.close();
      ui.controls?.render?.({ reset: true });
    }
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

  // ---- PF2e Character Checker ----
  game.settings.register(MODULE_ID, "enableCharacterChecker", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableCharacterChecker.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableCharacterChecker.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      if (!enabled && characterCheckerInstance?.rendered) {
        characterCheckerInstance.close();
      }
      rerenderOpenCharacterSheets();
      ui.controls?.render?.({ reset: true });
    }
  });

  // PF2e Character Checker: Inline Character Sheet Guides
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

  // PF2e Character Checker: Allow Players to Auto-Add & Sync Spellcasting Entries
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

  // PF2e Character Checker: Compendium Browser Quick-Add (GM & Players)
  game.settings.register(MODULE_ID, BROWSER_QUICK_ADD_ENABLE_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableBrowserQuickAdd.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableBrowserQuickAdd.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      setBrowserQuickAddEnabled(Boolean(enabled));
    }
  });

  game.settings.register(MODULE_ID, BROWSER_QUICK_ADD_CLOSE_FEATS_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.BrowserQuickAddCloseFeats.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.BrowserQuickAddCloseFeats.Hint"),
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => {
      refreshBrowserQuickAddBar();
    }
  });

  game.settings.register(MODULE_ID, BROWSER_QUICK_ADD_CLOSE_OTHER_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.BrowserQuickAddCloseOther.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.BrowserQuickAddCloseOther.Hint"),
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
    onChange: () => {
      refreshBrowserQuickAddBar();
    }
  });

  // ---- PF2e Level Planner ----
  game.settings.register(MODULE_ID, "enableLevelPlanner", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableLevelPlanner.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnableLevelPlanner.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      if (!enabled && levelPlannerInstance?.rendered) {
        levelPlannerInstance.close();
      }
      rerenderOpenCharacterSheets();
      if (characterCheckerInstance?.rendered) {
        characterCheckerInstance.render({ force: false });
      }
      ui.controls?.render?.({ reset: true });
    }
  });

  // ---- Performance Profiler (GM-Only) ----
  game.settings.register(MODULE_ID, "enablePerformanceMonitor", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnablePerformanceMonitor.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.EnablePerformanceMonitor.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      if (!game.user?.isGM) return;
      if (enabled) {
        performanceMonitor.activate();
      } else {
        performanceMonitor.deactivate();
        if (performanceMonitorInstance?.rendered) performanceMonitorInstance.close();
        if (performanceHudInstance?.rendered) performanceHudInstance.close();
      }
      ui.controls?.render?.({ reset: true });
    }
  });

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

  game.settings.register(MODULE_ID, "perfHudPosition", {
    name: "Performance HUD Position",
    scope: "client",
    config: false,
    type: Object,
    default: { left: 110, top: 14 }
  });

  /* ======================================================================= */
  /* GROUP 3: QOL IMPROVEMENTS                                               */
  /* ======================================================================= */

  game.settings.register(MODULE_ID, QOL_COMPACT_HEADERS_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.QolCompactSheetHeaders.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.QolCompactSheetHeaders.Hint"),
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      setCompactSheetHeadersEnabled(Boolean(enabled));
    }
  });

  game.settings.register(MODULE_ID, QOL_MOVE_TO_FOLDER_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.QolQuickMoveToFolder.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.QolQuickMoveToFolder.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      setMoveToFolderEnabled(Boolean(enabled));
    }
  });

  game.settings.register(MODULE_ID, QOL_PROPERTY_RUNES_ITEM_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.QolPropertyRunesItemSheet.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.QolPropertyRunesItemSheet.Hint"),
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      setPropertyRunesItemSheetEnabled(Boolean(enabled));
    }
  });

  game.settings.register(MODULE_ID, QOL_PROPERTY_RUNES_ACTOR_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.QolPropertyRunesActorSheet.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.QolPropertyRunesActorSheet.Hint"),
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      setPropertyRunesActorSheetEnabled(Boolean(enabled));
    }
  });

  game.settings.register(MODULE_ID, QOL_WEAPON_BASE_DAMAGE_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.QolWeaponBaseDamage.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.QolWeaponBaseDamage.Hint"),
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      setWeaponBaseDamageEnabled(Boolean(enabled));
    }
  });

  game.settings.register(MODULE_ID, QOL_HIDE_SELL_ALL_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.QolHideSellAllTreasure.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.QolHideSellAllTreasure.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      setHideSellAllTreasureEnabled(Boolean(enabled));
    }
  });

  game.settings.register(MODULE_ID, QOL_HIGHLIGHT_LANGUAGES_SETTING, {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.QolHighlightKnownLanguages.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.QolHighlightKnownLanguages.Hint"),
    scope: "client",
    config: isGM,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      setHighlightKnownLanguagesEnabled(Boolean(enabled));
    }
  });

  /* ======================================================================= */
  /* GROUP 4: MACROS & GENERAL                                               */
  /* ======================================================================= */

  game.settings.register(MODULE_ID, "autoSyncMacros", {
    name: game.i18n.localize("PF2E_AWESOME_GM.Settings.SoundPadHotbarMacro.Name"),
    hint: game.i18n.localize("PF2E_AWESOME_GM.Settings.SoundPadHotbarMacro.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
}

let settingsStateInitialized = false;
const settingsExpandedSections = new Set();
const settingsCollapsedGroups = new Set();

/**
 * Enhances the module's native Configure Settings tab with collapsible category
 * banners (Session GM Utilities, Planning GM Utilities, QoL Improvements,
 * Macros & General) and compact collapsible utility rows with inline Enable
 * checkboxes. Auto-expands matching sections when using Foundry's Settings search.
 * @param {HTMLElement|jQuery} html
 */
function injectSettingsSectionHeaders(html) {
  const root = resolveHtmlRoot(html);
  if (!root) return;

  const isGM = Boolean(game.user?.isGM);
  if (!settingsStateInitialized) {
    settingsStateInitialized = true;
    if (isGM) settingsCollapsedGroups.add("pf2e-gm-grp-qol");
  }

  const groups = [
    {
      id: "pf2e-gm-grp-session",
      title: "Session GM Utilities",
      sections: [
        {
          id: "pf2e-gm-hdr-gmscreen",
          title: "PF2e GM Screen",
          keys: ["enableGmScreen"]
        },
        {
          id: "pf2e-gm-hdr-rollprompter",
          title: "Roll Prompter",
          keys: [ROLL_PROMPTER_ENABLE_SETTING, ROLL_PROMPTER_DEFAULT_PROMPT_SETTING, ROLL_PROMPTER_JOURNAL_MODE_SETTING]
        },
        {
          id: "pf2e-gm-hdr-soundpad",
          title: "Sound Pad",
          keys: ["enableSoundPad", "autoStopOtherMusic", "defaultFadeDuration", "soundPadDefaultVolume", "soundPadUseTrackVolume", SOUND_PAD_QUEUE_SETTING, SOUND_PAD_PLAY_NEXT_MODE_SETTING, "soundPadOpacity"]
        },
        {
          id: "pf2e-gm-hdr-sceneswitcher",
          title: "Scene Switcher",
          keys: ["enableSceneSwitcher", "sceneSwitcherOpacity"]
        },
        {
          id: "pf2e-gm-hdr-placeparty",
          title: "Place Party",
          keys: ["enablePlaceParty"]
        },
        {
          id: "pf2e-gm-hdr-quickshapes",
          title: "Quick Shapes",
          keys: [QUICK_SHAPES_ENABLE_SETTING]
        },
        {
          id: "pf2e-gm-hdr-merchantshop",
          title: "Merchant Shop",
          keys: [MERCHANT_SHOP_ENABLE_SETTING]
        },
        {
          id: "pf2e-gm-hdr-stickynotes",
          title: "GM Sticky Note",
          keys: ["enableStickyNotes", KEEP_AFTER_ARCHIVE_SETTING_KEY]
        },
        {
          id: "pf2e-gm-hdr-resourcetracker",
          title: "Resource Tracker & Trackers HUD",
          keys: ["enableResourceTracker", "resourceTrackerOpacity"]
        },
        {
          id: "pf2e-gm-hdr-combatdock",
          title: "Combat Tracker",
          keys: [
            COMBAT_DOCK_ENABLE_SETTING,
            COMBAT_DOCK_NEAR_DEATH_SETTING,
            COMBAT_DOCK_ACTIVE_SCALE_SETTING,
            COMBAT_DOCK_ACTIVE_POS_SETTING,
            COMBAT_DOCK_ACTIVE_BORDER_SETTING,
            COMBAT_DOCK_IMAGE_SOURCE_SETTING,
            COMBAT_DOCK_BG_OPACITY_SETTING,
            COMBAT_DOCK_SHOW_INIT_SETTING,
            COMBAT_DOCK_ANIMATE_SETTING
          ]
        }
      ]
    },
    {
      id: "pf2e-gm-grp-planning",
      title: isGM ? "Planning GM Utilities" : "Character Utilities",
      sections: [
        {
          id: "pf2e-gm-hdr-creaturebuilder",
          title: "Monster & Hazard Builder",
          keys: [CREATURE_BUILDER_ENABLE_SETTING]
        },
        {
          id: "pf2e-gm-hdr-partyloot",
          title: "Party Loot Generator",
          keys: [PARTY_LOOT_ENABLE_SETTING]
        },
        {
          id: "pf2e-gm-hdr-rulebuilder",
          title: "Custom Item Builder",
          keys: [RULE_BUILDER_ENABLE_SETTING]
        },
        {
          id: "pf2e-gm-hdr-playersguide",
          title: "Player's Guide Generator",
          keys: [PLAYERS_GUIDE_ENABLE_SETTING]
        },
        {
          id: "pf2e-gm-hdr-scenelinks",
          title: "Scene Links",
          keys: ["enableSceneLinks", "sceneLinkDefaultAction", "sceneLinkDefaultIcon", "sceneLinkSingleClick"]
        },
        {
          id: "pf2e-gm-hdr-journaleditor",
          title: "AP Journal Editor",
          keys: ["enableJournalEditor"]
        },
        {
          id: "pf2e-gm-hdr-mediafinder",
          title: "Media Finder",
          keys: [MEDIA_FINDER_ENABLE_SETTING]
        },
        {
          id: "pf2e-gm-hdr-filebrowser",
          title: "Quick File Browser",
          keys: ["enableFileBrowser"]
        },
        {
          id: "pf2e-gm-hdr-characterchecker",
          title: "PF2e Character Checker",
          keys: [
            "enableCharacterChecker",
            "showCharacterSheetGuides",
            "allowPlayerAutoSpellcasting",
            BROWSER_QUICK_ADD_ENABLE_SETTING,
            BROWSER_QUICK_ADD_CLOSE_FEATS_SETTING,
            BROWSER_QUICK_ADD_CLOSE_OTHER_SETTING
          ]
        },
        {
          id: "pf2e-gm-hdr-levelplanner",
          title: "PF2e Level Planner",
          keys: ["enableLevelPlanner"]
        },
        {
          id: "pf2e-gm-hdr-performance",
          title: "Performance Profiler",
          keys: ["enablePerformanceMonitor", "perfSpikeThresholdMs"]
        }
      ]
    },
    {
      id: "pf2e-gm-grp-qol",
      title: "QoL Improvements",
      keys: [
        QOL_COMPACT_HEADERS_SETTING,
        QOL_MOVE_TO_FOLDER_SETTING,
        QOL_PROPERTY_RUNES_ITEM_SETTING,
        QOL_PROPERTY_RUNES_ACTOR_SETTING,
        QOL_WEAPON_BASE_DAMAGE_SETTING,
        QOL_HIDE_SELL_ALL_SETTING,
        QOL_HIGHLIGHT_LANGUAGES_SETTING
      ]
    },
    {
      id: "pf2e-gm-grp-macros",
      title: "Macros & General",
      keys: ["autoSyncMacros"]
    }
  ];

  const findSettingRow = (key) => {
    const target = root.querySelector(`[name="${MODULE_ID}.${key}"]`)
      || root.querySelector(`[data-setting-id="${MODULE_ID}.${key}"]`);
    if (!target) return null;
    return target.closest(".form-group") || target;
  };

  // Prevent double-binding if renderSettingsConfig fires on the same DOM container
  if (root.dataset?.pf2eGmSettingsEnhanced === "1") return;

  const builtGroups = [];
  let injectedGroupCount = 0;

  for (const grp of groups) {
    const groupEntry = {
      id: grp.id,
      title: grp.title,
      banner: null,
      chevronEl: null,
      countEl: null,
      toggleCheckboxes: [],
      allRows: [],
      sections: [],
      flatRows: []
    };

    let groupAnchor = null;

    if (Array.isArray(grp.sections)) {
      for (const sec of grp.sections) {
        const keyRows = [];
        for (const k of sec.keys) {
          const row = findSettingRow(k);
          if (row) keyRows.push({ key: k, row });
        }
        if (keyRows.length === 0) continue;

        const first = keyRows[0];
        const firstCheckbox = first.row.querySelector('input[type="checkbox"]');
        const isEnableHeaderRow = first.key === sec.keys[0] && Boolean(firstCheckbox);

        if (isEnableHeaderRow) {
          const enableRow = first.row;
          const childRows = keyRows.slice(1).map((kr) => kr.row);
          const hasChildren = childRows.length > 0;

          enableRow.classList.add("pf2e-gm-util-row");
          if (hasChildren) enableRow.classList.add("has-children");

          const hintEl = enableRow.querySelector("p.hint, .hint, .notes");
          if (hintEl) {
            const hintText = hintEl.textContent?.trim() || "";
            if (hintText) enableRow.title = hintText;
            hintEl.classList.add("pf2e-gm-sr-hint");
          }

          const labelEl = enableRow.querySelector("label");
          let chevEl = null;
          if (labelEl) {
            if (hasChildren) labelEl.removeAttribute("for");
            labelEl.textContent = "";

            chevEl = document.createElement("span");
            chevEl.className = hasChildren ? "pf2e-gm-chevron" : "pf2e-gm-chevron is-spacer";
            chevEl.setAttribute("aria-hidden", "true");
            chevEl.textContent = "▸";
            labelEl.appendChild(chevEl);

            const titleSpan = document.createElement("span");
            titleSpan.className = "pf2e-gm-util-title";
            titleSpan.textContent = sec.title;
            labelEl.appendChild(titleSpan);

            if (hasChildren) {
              const countSpan = document.createElement("span");
              countSpan.className = "pf2e-gm-subcount";
              countSpan.textContent = `(${childRows.length} ${childRows.length === 1 ? "setting" : "settings"})`;
              labelEl.appendChild(countSpan);
            }
          }

          for (const cRow of childRows) {
            cRow.classList.add("pf2e-gm-child-row");
          }

          const syncCheckedState = () => {
            enableRow.classList.toggle("is-unchecked", !firstCheckbox.checked);
          };
          syncCheckedState();

          groupEntry.toggleCheckboxes.push(firstCheckbox);
          groupEntry.allRows.push(enableRow, ...childRows);
          groupEntry.sections.push({
            id: sec.id,
            headerEl: enableRow,
            fallbackHeader: null,
            chevronEl: chevEl,
            childRows,
            hasChildren,
            syncCheckedState
          });

          if (!groupAnchor) groupAnchor = enableRow;
        } else {
          // Non-GM player view where the enable checkbox is hidden (e.g. Character Checker client settings)
          const childRows = keyRows.map((kr) => kr.row);
          const subHeader = document.createElement("h4");
          subHeader.id = sec.id;
          subHeader.className = "pf2e-gm-settings-header";

          const chevEl = document.createElement("span");
          chevEl.className = "pf2e-gm-chevron";
          chevEl.setAttribute("aria-hidden", "true");
          chevEl.textContent = "▾";
          subHeader.appendChild(chevEl);

          const titleSpan = document.createElement("span");
          titleSpan.textContent = sec.title;
          subHeader.appendChild(titleSpan);

          childRows[0].before(subHeader);
          for (const cRow of childRows) {
            cRow.classList.add("pf2e-gm-child-row");
          }

          groupEntry.allRows.push(...childRows);
          groupEntry.sections.push({
            id: sec.id,
            headerEl: null,
            fallbackHeader: subHeader,
            chevronEl: chevEl,
            childRows,
            hasChildren: true,
            defaultExpanded: !isGM
          });

          if (!groupAnchor) groupAnchor = subHeader;
        }
      }
    } else if (Array.isArray(grp.keys)) {
      for (const k of grp.keys) {
        const row = findSettingRow(k);
        if (!row) continue;
        row.classList.add("pf2e-gm-qol-row");
        const cb = row.querySelector('input[type="checkbox"]');
        if (cb) groupEntry.toggleCheckboxes.push(cb);
        groupEntry.flatRows.push(row);
        groupEntry.allRows.push(row);
        if (!groupAnchor) groupAnchor = row;
      }
    }

    if (!groupAnchor) continue;

    const banner = document.createElement("h3");
    banner.id = grp.id;
    banner.className = injectedGroupCount === 0
      ? "pf2e-gm-settings-group pf2e-gm-settings-group-first"
      : "pf2e-gm-settings-group";

    const grpChev = document.createElement("span");
    grpChev.className = "pf2e-gm-group-chevron";
    grpChev.setAttribute("aria-hidden", "true");
    grpChev.textContent = "▾";
    banner.appendChild(grpChev);

    const grpTitle = document.createElement("span");
    grpTitle.className = "pf2e-gm-group-title";
    grpTitle.textContent = grp.title;
    banner.appendChild(grpTitle);

    let grpCount = null;
    if (groupEntry.toggleCheckboxes.length > 0) {
      grpCount = document.createElement("span");
      grpCount.className = "pf2e-gm-group-count";
      banner.appendChild(grpCount);
    }

    groupAnchor.before(banner);
    groupEntry.banner = banner;
    groupEntry.chevronEl = grpChev;
    groupEntry.countEl = grpCount;
    builtGroups.push(groupEntry);
    injectedGroupCount++;
  }

  if (builtGroups.length === 0) return;
  if (root.dataset) root.dataset.pf2eGmSettingsEnhanced = "1";
  const categoryContainer = builtGroups[0]?.banner?.parentElement;
  if (categoryContainer) categoryContainer.classList.add("pf2e-gm-settings-category");

  const updateGroupCount = (g) => {
    if (!g.countEl) return;
    const enabled = g.toggleCheckboxes.filter((cb) => cb.checked).length;
    g.countEl.textContent = `${enabled}/${g.toggleCheckboxes.length}`;
  };

  const isRowVisibleByFoundry = (row) => {
    if (!row) return false;
    if (row.hidden) return false;
    if (row.style.display === "none") return false;
    if (row.classList.contains("hidden")) return false;
    return true;
  };

  const appContainer = root.closest?.(".application, .window-app") || root;
  const searchInput = appContainer.querySelector('input[type="search"], input[name="filter"], search input');
  let searchBannerTimer = null;

  const syncSearchBanners = () => {
    if (!searchInput?.value?.trim()) return;
    for (const g of builtGroups) {
      for (const sec of g.sections) {
        if (sec.fallbackHeader) {
          const anyChildVis = sec.childRows.some(isRowVisibleByFoundry);
          sec.fallbackHeader.classList.toggle("pf2e-gm-search-hidden", !anyChildVis);
        }
      }
      const anyGroupVis = g.allRows.some(isRowVisibleByFoundry);
      g.banner.classList.toggle("pf2e-gm-search-hidden", !anyGroupVis);
    }
  };

  const syncAllVisibility = () => {
    const searching = Boolean(searchInput?.value?.trim());
    clearTimeout(searchBannerTimer);

    for (const g of builtGroups) {
      updateGroupCount(g);

      if (searching) {
        // Temporarily uncollapse everything so Foundry's native search filter decides visibility
        for (const row of g.allRows) row.classList.remove("pf2e-gm-collapsed");
        for (const sec of g.sections) {
          if (sec.fallbackHeader) sec.fallbackHeader.classList.remove("pf2e-gm-collapsed");
        }
        continue;
      }

      g.banner.classList.remove("pf2e-gm-search-hidden");
      const groupCollapsed = settingsCollapsedGroups.has(g.id);
      if (g.chevronEl) g.chevronEl.textContent = groupCollapsed ? "▸" : "▾";

      if (g.sections.length > 0) {
        for (const sec of g.sections) {
          if (sec.headerEl) {
            sec.headerEl.classList.toggle("pf2e-gm-collapsed", groupCollapsed);
            const expanded = sec.hasChildren && settingsExpandedSections.has(sec.id);
            sec.headerEl.classList.toggle("is-expanded", !groupCollapsed && expanded);
            if (sec.chevronEl && sec.hasChildren) {
              sec.chevronEl.textContent = expanded ? "▾" : "▸";
            }
            for (const cRow of sec.childRows) {
              cRow.classList.toggle("pf2e-gm-collapsed", groupCollapsed || !expanded);
            }
          } else if (sec.fallbackHeader) {
            sec.fallbackHeader.classList.remove("pf2e-gm-search-hidden");
            sec.fallbackHeader.classList.toggle("pf2e-gm-collapsed", groupCollapsed);
            const expanded = sec.defaultExpanded
              ? !settingsCollapsedGroups.has(sec.id)
              : settingsExpandedSections.has(sec.id);
            if (sec.chevronEl) sec.chevronEl.textContent = expanded ? "▾" : "▸";
            for (const cRow of sec.childRows) {
              cRow.classList.toggle("pf2e-gm-collapsed", groupCollapsed || !expanded);
            }
          }
        }
      } else {
        for (const row of g.flatRows) {
          row.classList.toggle("pf2e-gm-collapsed", groupCollapsed);
        }
      }
    }

    if (searching) {
      requestAnimationFrame(syncSearchBanners);
      searchBannerTimer = setTimeout(syncSearchBanners, 220);
    }
  };

  // Wire click & checkbox listeners
  for (const g of builtGroups) {
    g.banner.addEventListener("click", () => {
      if (searchInput?.value?.trim()) return;
      if (settingsCollapsedGroups.has(g.id)) settingsCollapsedGroups.delete(g.id);
      else settingsCollapsedGroups.add(g.id);
      syncAllVisibility();
    });

    for (const cb of g.toggleCheckboxes) {
      cb.addEventListener("change", () => {
        for (const sec of g.sections) sec.syncCheckedState?.();
        updateGroupCount(g);
      });
    }

    for (const sec of g.sections) {
      if (sec.headerEl && sec.hasChildren) {
        sec.headerEl.addEventListener("click", (ev) => {
          if (searchInput?.value?.trim()) return;
          if (ev.target?.closest?.(".form-fields, input, select, button, a")) return;
          if (settingsExpandedSections.has(sec.id)) settingsExpandedSections.delete(sec.id);
          else settingsExpandedSections.add(sec.id);
          syncAllVisibility();
        });
      } else if (sec.fallbackHeader) {
        sec.fallbackHeader.addEventListener("click", () => {
          if (searchInput?.value?.trim()) return;
          if (sec.defaultExpanded) {
            if (settingsCollapsedGroups.has(sec.id)) settingsCollapsedGroups.delete(sec.id);
            else settingsCollapsedGroups.add(sec.id);
          } else {
            if (settingsExpandedSections.has(sec.id)) settingsExpandedSections.delete(sec.id);
            else settingsExpandedSections.add(sec.id);
          }
          syncAllVisibility();
        });
      }
    }
  }

  if (searchInput && !searchInput.dataset?.pf2eGmBound) {
    searchInput.dataset.pf2eGmBound = "1";
    searchInput.addEventListener("input", () => syncAllVisibility());
    searchInput.addEventListener("search", () => syncAllVisibility());
  }

  syncAllVisibility();
}

/* ------------------------------------------------------------------------- */
/* 2. KEYBINDINGS                                                            */
/* ------------------------------------------------------------------------- */

function registerKeybindings() {
  game.keybindings.register(MODULE_ID, "toggleSoundPad", {
    name: "Toggle Sound Pad",
    hint: "Open or close Sound Pad.",
    editable: [
      { key: "KeyM", modifiers: ["Shift"] }
    ],
    onDown: () => {
      if (!game.user?.isGM || !isFeatureEnabled("enableSoundPad")) return false;
      getSoundPad().toggle();
      return true;
    },
    restricted: true,
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
  });

  game.keybindings.register(MODULE_ID, "toggleSceneSwitcher", {
    name: "Toggle Scene Switcher",
    hint: "Open or close Scene Switcher.",
    editable: [
      { key: "KeyS", modifiers: ["Shift"] }
    ],
    onDown: () => {
      if (!game.user?.isGM || !isFeatureEnabled("enableSceneSwitcher")) return false;
      const switcher = getSceneSwitcher();
      switcher.toggle();
      return true;
    },
    restricted: true,
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
  });

  game.keybindings.register(MODULE_ID, "toggleResourceTracker", {
    name: "Toggle Resource Tracker",
    hint: "Open or close Resource Tracker.",
    editable: [
      { key: "KeyR", modifiers: ["Shift"] }
    ],
    onDown: () => {
      if (!game.user?.isGM || !isFeatureEnabled("enableResourceTracker")) return false;
      const tracker = getResourceTracker();
      tracker.toggle();
      return true;
    },
    restricted: true,
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
  });

  game.keybindings.register(MODULE_ID, "toggleResourceWidget", {
    name: "Toggle Trackers HUD",
    hint: "Show or hide Trackers HUD.",
    editable: [
      { key: "KeyH", modifiers: ["Shift"] }
    ],
    onDown: () => {
      if (!isFeatureEnabled("enableResourceTracker")) return false;
      const widget = getResourceWidget();
      widget.toggle();
      return true;
    },
    restricted: false,
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
  });

  game.keybindings.register(MODULE_ID, "togglePerformanceMonitor", {
    name: "Toggle Performance Profiler",
    hint: "Open or close Performance Profiler.",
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
    hint: "Open or close PF2e GM Screen.",
    editable: [
      { key: "KeyG", modifiers: ["Shift"] }
    ],
    onDown: () => {
      if (!game.user?.isGM || !isFeatureEnabled("enableGmScreen")) return false;
      getGmScreen().toggle();
      return true;
    },
    restricted: true,
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
  });

  game.keybindings.register(MODULE_ID, "toggleFileBrowser", {
    name: "Toggle Quick File Browser",
    hint: "Open or close Quick File Browser.",
    editable: [
      { key: "KeyF", modifiers: ["Shift"] }
    ],
    onDown: () => {
      if (!game.user?.isGM || !isFeatureEnabled("enableFileBrowser")) return false;
      getFileBrowser().toggle();
      return true;
    },
    restricted: true,
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
  });

  game.keybindings.register(MODULE_ID, "toggleStickyNotes", {
    name: "GM Sticky Note",
    hint: "Open a new GM Sticky Note.",
    editable: [
      { key: "KeyN", modifiers: ["Shift"] }
    ],
    onDown: () => {
      if (!game.user?.isGM || !isFeatureEnabled("enableStickyNotes")) return false;
      stickyNotesManager.createNote();
      return true;
    },
    restricted: true,
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
  });

  game.keybindings.register(MODULE_ID, "toggleQuickShapes", {
    name: "Toggle Quick Shapes",
    hint: "Open or close Quick Shapes.",
    editable: [],
    onDown: () => {
      if (!game.user?.isGM || !isQuickShapesEnabled()) return false;
      getQuickShapes().toggle();
      return true;
    },
    restricted: true,
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
  });

  game.keybindings.register(MODULE_ID, "toggleMediaFinder", {
    name: "Toggle Media Finder",
    hint: "Open or close Media Finder.",
    editable: [],
    onDown: () => {
      if (!game.user?.isGM || !isMediaFinderEnabled()) return false;
      getMediaFinder().toggle();
      return true;
    },
    restricted: true,
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
  });

  game.keybindings.register(MODULE_ID, "toggleRollPrompter", {
    name: "Toggle Roll Prompter",
    hint: "Open or close Roll Prompter.",
    editable: [],
    onDown: () => {
      if (!game.user?.isGM || !isRollPrompterEnabled()) return false;
      getRollPrompter().toggle();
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
  if (!isFeatureEnabled("enableResourceTracker")) {
    if (resourceWidgetInstance?.rendered) resourceWidgetInstance.close({ userInitiated: false });
    return;
  }
  const isGM = Boolean(game.user?.isGM);
  if (!settingsStateInitialized) {
    settingsStateInitialized = true;
    if (isGM) settingsCollapsedGroups.add("pf2e-gm-grp-qol");
  }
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
    title: "Place Scene Link",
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
  creatureBuilder: {
    name: "pf2e-creature-builder",
    title: "Monster & Hazard Builder",
    icon: "fa-solid fa-skull",
    visible: true,
    button: true,
    onClick: () => getCreatureBuilder().toggle()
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
  mediaFinder: {
    name: "pf2e-media-finder",
    title: "Media Finder",
    icon: "fa-solid fa-photo-film",
    visible: true,
    button: true,
    onClick: () => getMediaFinder().toggle()
  },
  rollPrompter: {
    name: "pf2e-roll-prompter",
    title: "Roll Prompter",
    icon: "fa-solid fa-dice-d20",
    visible: true,
    button: true,
    onClick: () => getRollPrompter().toggle()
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
  if (!settingsStateInitialized) {
    settingsStateInitialized = true;
    if (isGM) settingsCollapsedGroups.add("pf2e-gm-grp-qol");
  }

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

  // Feature enable flags
  const soundPadEnabled = isGM && isFeatureEnabled("enableSoundPad");
  const sceneSwitcherEnabled = isGM && isFeatureEnabled("enableSceneSwitcher");
  const resourceTrackerEnabled = isFeatureEnabled("enableResourceTracker");
  const placePartyEnabled = isGM && isFeatureEnabled("enablePlaceParty");
  const sceneLinksEnabled = isGM && isFeatureEnabled("enableSceneLinks");
  const gmScreenEnabled = isGM && isFeatureEnabled("enableGmScreen");
  const journalEditorEnabled = isGM && isFeatureEnabled("enableJournalEditor");
  const fileBrowserEnabled = isGM && isFeatureEnabled("enableFileBrowser");
  const mediaFinderEnabled = isGM && isMediaFinderEnabled();
  const rollPrompterEnabled = isGM && isRollPrompterEnabled();
  const stickyNotesEnabled = isGM && isFeatureEnabled("enableStickyNotes");
  const characterCheckerEnabled = isGM && isCharacterCheckerEnabled();
  const quickShapesEnabled = isGM && isQuickShapesEnabled();
  const merchantShopEnabled = isMerchantShopEnabled();
  const playersGuideEnabled = isGM && isPlayersGuideEnabled();
  const ruleBuilderEnabled = isGM && isRuleBuilderEnabled();
  const creatureBuilderEnabled = isGM && isCreatureBuilderEnabled();
  const partyLootEnabled = isGM && isPartyLootEnabled();
  const perfEnabled = isGM && performanceMonitor.isEnabled();
  const plannerEnabled = isLevelPlannerEnabled();

  if (isGM) {
    const scenesControl = findControl("scenes");
    if (scenesControl) {
      if (sceneSwitcherEnabled) insertTool(scenesControl, SCENE_CONTROL_TOOLS.sceneSwitcher);
      if (sceneLinksEnabled) insertTool(scenesControl, SCENE_CONTROL_TOOLS.placeSceneLink);
    }
    if (quickShapesEnabled) {
      const regionsControl = findControl("regions") || findControl("region");
      if (regionsControl) {
        insertTool(regionsControl, SCENE_CONTROL_TOOLS.quickShapes);
      }
    }
  }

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

  // 1. Session GM Utilities (live at-the-table tools for GM; Player Utilities for Players)
  const sessionUtilityTools = isGM
    ? [
        ...(gmScreenEnabled ? [T.gmScreen] : []),
        ...(rollPrompterEnabled ? [T.rollPrompter] : []),
        ...(soundPadEnabled ? [T.soundPad] : []),
        ...(sceneSwitcherEnabled ? [T.sceneSwitcher] : []),
        ...(placePartyEnabled ? [T.placeParty] : []),
        ...(quickShapesEnabled ? [T.quickShapes] : []),
        ...(merchantShopEnabled ? [T.merchantShop] : []),
        ...(stickyNotesEnabled ? [T.stickyNotes] : []),
        ...(resourceTrackerEnabled ? [T.resourceTracker, T.resourceWidget] : [])
      ]
    : [
        ...(resourceTrackerEnabled ? [T.resourceWidget] : []),
        ...(merchantShopEnabled ? [T.merchantShop] : []),
        ...(plannerEnabled ? [T.levelPlanner] : [])
      ];

  if (sessionUtilityTools.length > 0) {
    registerGroup(
      buildControlGroup(
        "pf2e-gm-utilities",
        isGM ? "Session GM Utilities" : "Player Utilities",
        GM_UTILITIES_MENU_ICON,
        [selectTokensTool, ...sessionUtilityTools]
      )
    );
  }

  // 2. Planning GM Utilities (strictly GM-only prep, authoring, auditing & diagnostics)
  if (isGM) {
    const planningUtilityTools = [
      ...(creatureBuilderEnabled ? [T.creatureBuilder] : []),
      ...(partyLootEnabled ? [T.partyLoot] : []),
      ...(ruleBuilderEnabled ? [T.ruleBuilder] : []),
      ...(playersGuideEnabled ? [T.playersGuide] : []),
      ...(sceneLinksEnabled ? [T.placeSceneLink] : []),
      ...(journalEditorEnabled ? [T.journalStyler] : []),
      ...(mediaFinderEnabled ? [T.mediaFinder] : []),
      ...(fileBrowserEnabled ? [T.fileBrowser] : []),
      ...(characterCheckerEnabled ? [T.characterChecker] : []),
      ...(plannerEnabled ? [T.levelPlanner] : []),
      ...(perfEnabled ? [T.performanceMonitor] : [])
    ];
    if (planningUtilityTools.length > 0) {
      registerGroup(
        buildControlGroup(
          "pf2e-gm-planning",
          "Planning GM Utilities",
          GM_PLANNING_MENU_ICON,
          [selectTokensTool, ...planningUtilityTools]
        )
      );
    }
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
    name: MEDIA_FINDER_MACRO_NAME,
    icon: MEDIA_FINDER_MACRO_ICON,
    command: `game.pf2eAwesomeGmUtilities.mediaFinder.toggle();`
  },
  {
    name: ROLL_PROMPTER_MACRO_NAME,
    icon: ROLL_PROMPTER_MACRO_ICON,
    command: `game.pf2eAwesomeGmUtilities.rollPrompter.toggle();`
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
  },
  {
    name: CREATURE_BUILDER_MACRO_NAME,
    icon: CREATURE_BUILDER_MACRO_ICON,
    command: `game.pf2eAwesomeGmUtilities.creatureBuilder.toggle();`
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

  const macroFeatureGate = {
    [SOUND_PAD_MACRO_NAME]: () => isFeatureEnabled("enableSoundPad"),
    [PANIC_STOP_MACRO_NAME]: () => isFeatureEnabled("enableSoundPad"),
    [SCENE_SWITCHER_MACRO_NAME]: () => isFeatureEnabled("enableSceneSwitcher"),
    [RESOURCE_TRACKER_MACRO_NAME]: () => isFeatureEnabled("enableResourceTracker"),
    [RESOURCE_WIDGET_MACRO_NAME]: () => isFeatureEnabled("enableResourceTracker"),
    [PLACE_PARTY_MACRO_NAME]: () => isFeatureEnabled("enablePlaceParty"),
    [PLACE_SCENE_LINK_MACRO_NAME]: () => isFeatureEnabled("enableSceneLinks"),
    [CHARACTER_CHECKER_MACRO_NAME]: () => isCharacterCheckerEnabled(),
    [GM_SCREEN_MACRO_NAME]: () => isFeatureEnabled("enableGmScreen"),
    [FILE_BROWSER_MACRO_NAME]: () => isFeatureEnabled("enableFileBrowser"),
    [MEDIA_FINDER_MACRO_NAME]: () => isMediaFinderEnabled(),
    [ROLL_PROMPTER_MACRO_NAME]: () => isRollPrompterEnabled(),
    [STICKY_NOTES_MACRO_NAME]: () => isFeatureEnabled("enableStickyNotes"),
    [QUICK_SHAPES_MACRO_NAME]: () => isQuickShapesEnabled(),
    [PLAYERS_GUIDE_MACRO_NAME]: () => isPlayersGuideEnabled(),
    [RULE_BUILDER_MACRO_NAME]: () => isRuleBuilderEnabled(),
    [MERCHANT_SHOP_MACRO_NAME]: () => isMerchantShopEnabled(),
    [PARTY_LOOT_MACRO_NAME]: () => isPartyLootEnabled(),
    [CREATURE_BUILDER_MACRO_NAME]: () => isCreatureBuilderEnabled()
  };

  for (const desired of DESIRED_MACROS) {
    const gate = macroFeatureGate[desired.name];
    if (gate && !gate()) continue;
    const existing = game.macros.find(m =>
      m.flags?.[MODULE_ID]?.isModuleMacro
        ? (m.name === desired.name || m.command === desired.command)
        : (m.name === desired.name && m.folder?.id === folder.id)
    );

    if (existing) {
      const currentDefault = existing.ownership?.default;
      const needsUpdate =
        existing.name !== desired.name ||
        existing.command !== desired.command ||
        existing.img !== desired.icon ||
        existing.folder?.id !== folder.id ||
        currentDefault !== CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE ||
        !existing.flags?.[MODULE_ID]?.isModuleMacro;

      if (needsUpdate) {
        toUpdate.push({
          _id: existing.id,
          name: desired.name,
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
  registerQolInitHooks();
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
  if (!isFeatureEnabled("enableSoundPad")) return;
  injectSidebarHeaderButton(html, {
    className: "pf2e-sound-pad-btn",
    title: "Open Sound Pad",
    icon: "fa-solid fa-compact-disc",
    label: "Sound Pad",
    onClick: () => getSoundPad().toggle()
  });
});

Hooks.on("renderSceneDirectory", (app, html) => {
  if (!isFeatureEnabled("enableSceneSwitcher")) return;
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
  for (const key of ["soundPadOpacity", "sceneSwitcherOpacity", "resourceTrackerOpacity", "sceneLinkSingleClick", QOL_HIGHLIGHT_LANGUAGES_SETTING, ROLL_PROMPTER_DEFAULT_PROMPT_SETTING, ROLL_PROMPTER_JOURNAL_MODE_SETTING]) {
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
  if (game.user?.isGM && isFeatureEnabled("enableSceneSwitcher")) {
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
  if (isFeatureEnabled("enableSceneLinks")) {
    SceneLinks.initialize();
  }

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

  // PF2e Character Checker: Compendium Browser Quick-Add (GM & Players when enabled by GM)
  setBrowserQuickAddEnabled(isBrowserQuickAddEnabled());
  game.pf2eAwesomeGmUtilities.browserQuickAdd = {
    isEnabled: () => isBrowserQuickAddEnabled(),
    setContext: (ctx) => setBrowserQuickAddContext(ctx),
    refresh: () => refreshBrowserQuickAddBar()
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

  // Quality of Life (QoL) Improvements (Compact Sheet Headers for GM & Players; Quick Move to Folder for GM)
  initializeQolTweaks();
  game.pf2eAwesomeGmUtilities.qol = {
    isCompactHeadersEnabled: () => isCompactHeadersEnabled(),
    isMoveToFolderEnabled: () => isMoveToFolderEnabled(),
    isPropertyRunesItemSheetEnabled: () => isPropertyRunesItemSheetEnabled(),
    isPropertyRunesActorSheetEnabled: () => isPropertyRunesActorSheetEnabled(),
    isWeaponBaseDamageEnabled: () => isWeaponBaseDamageEnabled(),
    isHideSellAllTreasureEnabled: () => isHideSellAllTreasureEnabled(),
    isHighlightKnownLanguagesEnabled: () => isHighlightKnownLanguagesEnabled(),
    setCompactSheetHeadersEnabled: (enabled) => setCompactSheetHeadersEnabled(enabled),
    setMoveToFolderEnabled: (enabled) => setMoveToFolderEnabled(enabled),
    setPropertyRunesItemSheetEnabled: (enabled) => setPropertyRunesItemSheetEnabled(enabled),
    setPropertyRunesActorSheetEnabled: (enabled) => setPropertyRunesActorSheetEnabled(enabled),
    setWeaponBaseDamageEnabled: (enabled) => setWeaponBaseDamageEnabled(enabled),
    setHideSellAllTreasureEnabled: (enabled) => setHideSellAllTreasureEnabled(enabled),
    setHighlightKnownLanguagesEnabled: (enabled) => setHighlightKnownLanguagesEnabled(enabled)
  };

  // Performance Checker & Module Profiler API + Quick-Reference GM Screen API (Strictly GM-Only)
  performanceMonitor.onReady();
  setMediaFinderEnabled(isMediaFinderEnabled());
  setRollPrompterEnabled(isRollPrompterEnabled());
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

    game.pf2eAwesomeGmUtilities.mediaFinder = {
      get app() { return getMediaFinder(); },
      isEnabled: () => isMediaFinderEnabled(),
      toggle: (opts) => getMediaFinder().toggle(opts),
      open: (opts) => getMediaFinder().open(opts),
      stopLiveAudio: () => stopMediaFinderLiveAudio({ broadcast: true }),
      render: (options = { force: true }) => getMediaFinder().render(options)
    };

    game.pf2eAwesomeGmUtilities.rollPrompter = {
      get app() { return getRollPrompter(); },
      isEnabled: () => isRollPrompterEnabled(),
      toggle: () => getRollPrompter().toggle(),
      open: () => getRollPrompter().open(),
      loadPromptData: (data, opts) => getRollPrompter().loadPromptData(data, opts),
      render: (options = { force: true }) => getRollPrompter().render(options)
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

    game.pf2eAwesomeGmUtilities.creatureBuilder = {
      get app() { return getCreatureBuilder(); },
      isEnabled: () => isCreatureBuilderEnabled(),
      toggle: (tab) => getCreatureBuilder().toggle(tab),
      openForActor: (actor) => getCreatureBuilder().openForActor(actor),
      render: (options = { force: true }) => getCreatureBuilder().render(options)
    };

    game.pf2eAwesomeGmUtilities.performanceMonitor = {
      engine: performanceMonitor,
      get app() { return getPerformanceMonitor(); },
      get hud() { return getPerformanceHud(); },
      toggle: () => {
        if (!game.user?.isGM) return;
        if (!performanceMonitor.isEnabled()) {
          ui.notifications?.warn("Enable 'Performance Profiler' in Module Settings first.");
          return;
        }
        getPerformanceMonitor().toggle();
      },
      toggleHud: () => {
        if (!game.user?.isGM) return;
        if (!performanceMonitor.isEnabled()) {
          ui.notifications?.warn("Enable 'Performance Profiler' in Module Settings first.");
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

  // Auto-render floating widget if Resource Tracker is enabled and there are visible trackers
  try {
    if (isFeatureEnabled("enableResourceTracker") && countVisibleTrackers(Boolean(game.user?.isGM)) > 0) {
      getResourceWidget().render({ force: true });
    }
  } catch (err) {
    console.warn("PF2e Awesome GM Utilities | Failed to auto-render resource widget:", err);
  }

  // Restore any GM Sticky Notes left open on screen (zero overhead when empty or disabled; GM-only)
  if (game.user?.isGM && isFeatureEnabled("enableStickyNotes")) {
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
