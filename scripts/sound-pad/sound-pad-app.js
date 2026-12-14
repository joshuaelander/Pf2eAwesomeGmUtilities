/**
 * PF2e Awesome GM Utilities - Sound Pad Application
 * Detachable, multi-bank soundboard with seeking/sampling controls, drag-and-drop,
 * and live volume management.
 */

import { MODULE_ID, COLOR_THEMES, DEFAULT_BANKS } from "../constants.js";
import { escapeHtml } from "../utils.js";
import { audioController, volumeToSlider } from "./audio-controller.js";
import { SoundConfigDialog } from "./sound-config-dialog.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class SoundPadApp extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(options = {}) {
    super(options);

    this.activeBankId = "bank-combat";
    this.isEditMode = false;
    this.isCompactMode = false;
    this.queuePanelState = "auto"; // "auto" | "open" | "closed"
    this._lastQueueVersion = -1;

    this._subscribed = false;
    this._lastDockStatusKey = "";
    this._masterVolTimer = null;
    this._trackVolTimer = null;
    this._boundOnPlaybackUpdate = () => this._updatePlaybackUI();
  }

  /* ------------------------------------------------------------------------- */
  /* Static Options & Configuration (ApplicationV2)                            */
  /* ------------------------------------------------------------------------- */

  static DEFAULT_OPTIONS = {
    id: "pf2e-sound-pad",
    classes: ["pf2e-gm-utility", "pf2e-sound-pad-window"],
    tag: "div",
    window: {
      frame: true,
      title: "PF2E_AWESOME_GM.SoundPad.Title",
      icon: "fa-solid fa-compact-disc",
      resizable: true,
      minimizable: true,
      controls: [
        {
          icon: "fa-solid fa-compress",
          label: "PF2E_AWESOME_GM.SoundPad.ToggleCompact",
          action: "toggleCompact"
        },
        {
          icon: "fa-solid fa-ban",
          label: "PF2E_AWESOME_GM.SoundPad.Panic",
          action: "panicStop"
        }
      ]
    },
    position: {
      width: 580,
      height: "auto"
    },
    actions: {
      toggleCompact: SoundPadApp._onActionToggleCompact,
      panicStop: SoundPadApp._onActionPanicStop
    }
  };

  static PARTS = {
    main: {
      template: `modules/${MODULE_ID}/templates/sound-pad.hbs`
    }
  };

  /**
   * Universal render method compatible with both ApplicationV2 (options object)
   * and legacy Application (force boolean, options object).
   */
  render(options = {}, _legacyOptions = {}) {
    if (typeof options === "boolean") {
      options = Object.assign({ force: options }, _legacyOptions);
    } else if (!options || typeof options !== "object") {
      options = { force: true };
    }
    return super.render(options);
  }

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

  async _prepareContext(options) {
    return this.getData();
  }

  async getData(options = {}) {
    const data = game.settings.get(MODULE_ID, "soundboardData") || { banks: DEFAULT_BANKS };
    const banks = data.banks || DEFAULT_BANKS;

    // Verify active bank
    let activeBank = banks.find(b => b.id === this.activeBankId);
    if (!activeBank) {
      activeBank = banks[0];
      this.activeBankId = activeBank?.id || "";
    }

    // Process banks for rendering
    const processedBanks = banks.map(b => ({
      ...b,
      isActive: b.id === this.activeBankId
    }));

    const queueEnabled = audioController.isQueueEnabled();
    const rawQueue = queueEnabled ? audioController.getQueue() : [];
    const queueItems = rawQueue.map((q, idx) => ({
      ...q,
      pos: idx + 1,
      canMoveUp: idx > 0,
      canMoveDown: idx < rawQueue.length - 1
    }));
    const hasQueue = queueItems.length > 0;
    const showQueuePanel = queueEnabled && (
      this.queuePanelState === "open"
      || (this.queuePanelState === "auto" && hasQueue)
    );
    this._lastQueueVersion = audioController.getQueueVersion();

    // Process slots for active bank
    const processedSlots = (activeBank?.slots || []).map(slot => {
      const isPlaying = audioController.isSlotPlaying(slot);
      const isPreviewing = audioController.previewData?.slotId === slot.id;
      const theme = COLOR_THEMES[slot.color] || COLOR_THEMES.crimson;

      const fallbackVol = audioController.getDefaultVolume();
      const modeLabels = { loop: "Loop", oneshot: "Play Once", restart: "Restart", toggle: "Toggle" };

      return {
        ...slot,
        isPlaying,
        isPreviewing,
        queuePos: queueEnabled ? audioController.getQueuePositionForSlot(slot.id) : 0,
        themeColor: theme.color,
        themeBorder: theme.border,
        themeGlow: theme.glow,
        isEmpty: !slot.soundId && !slot.src && !slot.playlistId,
        displayVolume: Math.round(volumeToSlider(slot.volume ?? fallbackVol) * 100),
        modeLabel: modeLabels[slot.mode] || "Toggle"
      };
    });

    // Active track information for bottom player dock
    const activeTrack = audioController.activeTrack;
    let formattedCurrentTime = "00:00";
    let formattedDuration = "00:00";
    const defaultVol = audioController.getDefaultVolume();
    let trackVolumeSlider = volumeToSlider(defaultVol);
    let trackVolumePct = Math.round(trackVolumeSlider * 100);

    if (activeTrack) {
      formattedCurrentTime = this._formatTime(activeTrack.currentTime || 0);
      formattedDuration = this._formatTime(activeTrack.duration || 0);
      trackVolumeSlider = volumeToSlider(activeTrack.volume ?? defaultVol);
      trackVolumePct = Math.round(trackVolumeSlider * 100);
    }

    const masterVol = audioController.getMasterVolume();
    const isMuted = audioController.isMasterMuted();

    return {
      banks: processedBanks,
      activeBank,
      slots: processedSlots,
      isEditMode: this.isEditMode,
      isCompactMode: this.isCompactMode,
      queueEnabled,
      queueAutoPlay: audioController.queueAutoPlay,
      playNextTooltip: audioController.getPlayNextBehavior() === "stopCurrent"
        ? "Stop current track & play next"
        : "Play next track now",
      queueItems,
      queueCount: queueItems.length,
      hasQueue,
      showQueuePanel,
      masterVolume: masterVol,
      masterVolumePct: Math.round(masterVol * 100),
      isMuted,
      activeTrack: activeTrack ? {
        ...activeTrack,
        formattedCurrentTime,
        formattedDuration,
        trackVolumeSlider,
        trackVolumePct
      } : null
    };
  }

  _formatTime(seconds) {
    if (!seconds || isNaN(seconds) || seconds < 0) return "00:00";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  }

  /* ------------------------------------------------------------------------- */
  /* DOM Rendering & Event Listeners                                           */
  /* ------------------------------------------------------------------------- */

  _onRender(context, options) {
    super._onRender?.(context, options);
    const root = this.element;
    if (!root) return;
    if (!this._subscribed) {
      this._subscribed = true;
      audioController.subscribe(this._boundOnPlaybackUpdate);
    }
    this._lastDockStatusKey = "";
    const html = typeof $ !== "undefined" ? $(root) : root;
    this.activateListeners(html);
  }

  _onClose(options) {
    if (this._subscribed) {
      this._subscribed = false;
      audioController.unsubscribe(this._boundOnPlaybackUpdate);
    }
    if (this._masterVolTimer) {
      clearTimeout(this._masterVolTimer);
      this._masterVolTimer = null;
    }
    if (this._trackVolTimer) {
      clearTimeout(this._trackVolTimer);
      this._trackVolTimer = null;
    }
    this._lastDockStatusKey = "";
    super._onClose?.(options);
  }

  activateListeners(html) {
    // Apply saved opacity
    const opacity = game.settings.get(MODULE_ID, "soundPadOpacity") ?? 100;
    html.css("opacity", opacity / 100);

    // Bank Navigation Tabs
    html.find(".bank-tab").on("click", (e) => {
      const bankId = $(e.currentTarget).data("bank-id");
      if (bankId && bankId !== this.activeBankId) {
        this.activeBankId = bankId;
        this.render({ force: false });
      }
    });

    // Add New Bank
    html.find("#add-bank-btn").on("click", () => this._onAddBank());

    // Edit/Delete Current Bank
    html.find("#bank-options-btn").on("click", () => this._onBankOptions());

    // Toggle Up Next Queue Panel
    html.find("#toggle-queue-panel").on("click", () => {
      const hasQueue = audioController.getQueue().length > 0;
      const currentlyShown = this.queuePanelState === "open" || (this.queuePanelState === "auto" && hasQueue);
      this.queuePanelState = currentlyShown ? "closed" : "open";
      this.render({ force: false });
    });

    // Toggle Edit Mode
    html.find("#toggle-edit-mode").on("click", () => {
      this.isEditMode = !this.isEditMode;
      this.render({ force: false });
    });

    // Toggle Compact Mode
    html.find("#toggle-compact-mode").on("click", () => {
      this.isCompactMode = !this.isCompactMode;
      this.render({ force: false });
    });

    // Panic / Stop All Sounds Button
    html.find("#panic-stop-btn").on("click", async () => {
      await audioController.stopAll();
      this.render({ force: false });
    });

    // Master Volume Slider (Controls Foundry Core Playlist Volume)
    const masterSlider = html.find("#master-volume-slider");
    masterSlider.on("input", (e) => {
      const val = parseFloat(e.target.value);
      html.find("#master-vol-display").text(`${Math.round(val * 100)}%`);
      clearTimeout(this._masterVolTimer);
      this._masterVolTimer = setTimeout(() => {
        this._masterVolTimer = null;
        audioController.setMasterVolume(val);
      }, 75);
    });
    masterSlider.on("change", (e) => {
      const val = parseFloat(e.target.value);
      clearTimeout(this._masterVolTimer);
      this._masterVolTimer = null;
      audioController.setMasterVolume(val);
    });

    // Master Mute Toggle (Toggles Foundry Core Global Mute)
    html.find("#master-mute-btn").on("click", async () => {
      await audioController.toggleGlobalMute();
      this.render({ force: false });
    });

    // Add Slot to Bank
    html.find("#add-slot-btn").on("click", () => this._onAddSlot());

    // Sound Pad Slot Trigger (Left Click; Shift+Click queues next)
    html.find(".sound-pad-btn").on("click", async (e) => {
      // Ignore if clicking on sub-buttons
      if ($(e.target).closest(".slot-actions").length) return;

      const slotId = $(e.currentTarget).data("slot-id");
      const slot = this._getSlot(slotId);
      if (slot) {
        const isEmpty = !slot.soundId && !slot.src && !slot.playlistId;
        if (isEmpty && this.isEditMode) {
          await this._onEditSlot(slotId);
        } else if (e.shiftKey && !isEmpty && audioController.isQueueEnabled()) {
          this.queuePanelState = "auto";
          await audioController.enqueue(slot);
        } else {
          await audioController.triggerSlot(slot);
        }
      }
    });

    // Right-click to edit slot
    html.find(".sound-pad-btn").on("contextmenu", async (e) => {
      e.preventDefault();
      const slotId = $(e.currentTarget).data("slot-id");
      await this._onEditSlot(slotId);
    });

    // Edit Slot button (Gear icon)
    html.find(".slot-edit-btn").on("click", async (e) => {
      e.stopPropagation();
      const slotId = $(e.currentTarget).data("slot-id");
      await this._onEditSlot(slotId);
    });

    // Queue Next button (hover action on pad)
    html.find(".slot-queue-btn").on("click", async (e) => {
      e.stopPropagation();
      const slotId = $(e.currentTarget).data("slot-id");
      const slot = this._getSlot(slotId);
      if (slot && audioController.isQueueEnabled()) {
        this.queuePanelState = "auto";
        await audioController.enqueue(slot);
      }
    });

    // Up Next Queue Controls
    html.find("#queue-autoplay-cb").on("change", async (e) => {
      await audioController.setQueueAutoPlay(Boolean(e.target.checked));
    });
    html.find("#queue-play-next-btn").on("click", async () => {
      await audioController.playNextInQueue({ manual: true });
    });
    html.find("#queue-clear-btn").on("click", async () => {
      this.queuePanelState = "auto";
      await audioController.clearQueue();
    });
    html.find(".queue-move-up").on("click", (e) => {
      const uid = $(e.currentTarget).data("queue-uid");
      if (uid) audioController.moveQueueItem(uid, -1);
    });
    html.find(".queue-move-down").on("click", (e) => {
      const uid = $(e.currentTarget).data("queue-uid");
      if (uid) audioController.moveQueueItem(uid, 1);
    });
    html.find(".queue-remove-btn").on("click", async (e) => {
      const uid = $(e.currentTarget).data("queue-uid");
      if (uid) await audioController.removeFromQueue(uid);
    });

    // Preview / Sampling button (Headphone icon)
    html.find(".slot-preview-btn").on("click", async (e) => {
      e.stopPropagation();
      const slotId = $(e.currentTarget).data("slot-id");
      const slot = this._getSlot(slotId);
      if (slot) {
        if (audioController.previewData?.slotId === slotId) {
          audioController.stopPreview();
        } else {
          await audioController.startPreview(slot);
        }
      }
    });

    // Delete Slot button (Trash icon in edit mode)
    html.find(".slot-delete-btn").on("click", async (e) => {
      e.stopPropagation();
      const slotId = $(e.currentTarget).data("slot-id");
      await this._onDeleteSlot(slotId);
    });

    // Drag and Drop Handling on Pad Slots
    this._activateDragDrop(html);

    // Active Track Dock Controls
    this._activateDockControls(html);
  }

  /* ------------------------------------------------------------------------- */
  /* Drag and Drop Handling                                                    */
  /* ------------------------------------------------------------------------- */

  _activateDragDrop(html) {
    const slots = html.find(".sound-pad-btn");

    slots.on("dragover", (e) => {
      e.preventDefault();
      e.originalEvent.dataTransfer.dropEffect = "copy";
      $(e.currentTarget).addClass("drag-target");
    });

    slots.on("dragleave", (e) => {
      $(e.currentTarget).removeClass("drag-target");
    });

    slots.on("drop", async (e) => {
      e.preventDefault();
      const targetEl = $(e.currentTarget);
      targetEl.removeClass("drag-target");
      const slotId = targetEl.data("slot-id");

      let data;
      try {
        data = JSON.parse(e.originalEvent.dataTransfer.getData("text/plain"));
      } catch (err) {
        return;
      }

      await this._handleDroppedAudio(slotId, data);
    });

    // Drag & Drop directly onto the Up Next queue bar
    const queueDrop = html.find("#up-next-dropzone");
    if (queueDrop.length) {
      queueDrop.on("dragover", (e) => {
        e.preventDefault();
        e.originalEvent.dataTransfer.dropEffect = "copy";
        queueDrop.addClass("drag-target");
      });
      queueDrop.on("dragleave", () => {
        queueDrop.removeClass("drag-target");
      });
      queueDrop.on("drop", async (e) => {
        e.preventDefault();
        queueDrop.removeClass("drag-target");
        let data;
        try {
          data = JSON.parse(e.originalEvent.dataTransfer.getData("text/plain"));
        } catch {
          return;
        }
        const resolved = await this._resolveDroppedAudioData(data);
        if (resolved) {
          this.queuePanelState = "auto";
          await audioController.enqueue(resolved);
        }
      });
    }
  }

  async _resolveDroppedAudioData(data) {
    if (!data) return null;

    let title = "";
    let soundId = "";
    let playlistId = "";
    let src = "";
    let type = "playlist-sound";
    let slotVolume = null;
    let mode = "loop";

    // Case 1: PlaylistSound dropped directly
    if (data.type === "PlaylistSound") {
      soundId = data.id || data.soundId;
      playlistId = data.playlistId;

      let soundDoc = null;
      if (data.uuid) {
        soundDoc = await fromUuid(data.uuid);
      }
      if (!soundDoc && playlistId) {
        const pl = game.playlists.get(playlistId);
        soundDoc = pl?.sounds.get(soundId);
      }

      if (soundDoc) {
        soundId = soundDoc.id;
        title = soundDoc.name;
        src = soundDoc.path;
        playlistId = soundDoc.parent?.id || playlistId;
        mode = soundDoc.repeat ? "loop" : "oneshot";

        const useTrackVolume = game.settings.get(MODULE_ID, "soundPadUseTrackVolume");
        if (useTrackVolume && soundDoc.volume != null) {
          slotVolume = soundDoc.volume;
        }
      }
    }
    // Case 2: Whole Playlist dropped
    else if (data.type === "Playlist") {
      type = "playlist";
      playlistId = data.id;
      let playlistDoc = null;
      if (data.uuid) {
        playlistDoc = await fromUuid(data.uuid);
      } else {
        playlistDoc = game.playlists.get(playlistId);
      }
      if (playlistDoc) {
        playlistId = playlistDoc.id;
        title = playlistDoc.name;
      }
    }
    // Case 3: Raw audio file / macro / other
    else if (data.src || data.path) {
      type = "file";
      src = data.src || data.path;
      title = src.split("/").pop().replace(/\.[^/.]+$/, "");
      mode = "oneshot";
    } else {
      return null;
    }

    if (slotVolume == null) {
      slotVolume = audioController.getDefaultVolume();
    }

    return { name: title, type, soundId, playlistId, src, volume: slotVolume, mode };
  }

  async _handleDroppedAudio(slotId, data) {
    if (!slotId || !data) return;
    const resolved = await this._resolveDroppedAudioData(data);
    if (!resolved) return;

    // Update cloned slot so cached settings / DEFAULT_BANKS are never mutated in-place
    const sbData = this._cloneSoundboardData();
    const bank = sbData.banks?.find(b => b.id === this.activeBankId);
    const slot = bank?.slots?.find(s => s.id === slotId);
    if (!slot) return;

    slot.name = resolved.name || slot.name;
    slot.type = resolved.type;
    slot.soundId = resolved.soundId;
    slot.playlistId = resolved.playlistId;
    slot.src = resolved.src;
    slot.volume = resolved.volume;

    // Pick appropriate icon
    if (resolved.type === "playlist") slot.icon = "fa-solid fa-list-music";
    else if (resolved.type === "file") slot.icon = "fa-solid fa-music";

    await game.settings.set(MODULE_ID, "soundboardData", sbData);
    ui.notifications.info(`Mapped "${slot.name}".`);
  }

  /* ------------------------------------------------------------------------- */
  /* Active Track Player Dock Controls & Scrubber                              */
  /* ------------------------------------------------------------------------- */

  _activateDockControls(html) {
    const dock = html.find(".active-track-dock");
    if (!dock.length) return;

    // Play/Pause button
    dock.find("#dock-play-pause-btn").on("click", async () => {
      await audioController.togglePause();
      this.render({ force: false });
    });

    // Stop button
    dock.find("#dock-stop-btn").on("click", async () => {
      await audioController.stopActiveTrack();
      this.render({ force: false });
    });

    // Broadcast Preview to World Button
    dock.find("#dock-broadcast-btn").on("click", async () => {
      await audioController.broadcastPreviewToWorld();
      this.render({ force: false });
    });

    // Skip -10s
    dock.find("#dock-skip-back").on("click", async () => {
      await audioController.skipOffset(-10);
    });

    // Skip +10s
    dock.find("#dock-skip-fwd").on("click", async () => {
      await audioController.skipOffset(10);
    });

    // Seek / Scrub slider
    const seekSlider = dock.find("#dock-seek-slider");
    seekSlider.on("input", async (e) => {
      const targetSeconds = parseFloat(e.target.value);
      await audioController.seek(targetSeconds);
      dock.find("#dock-current-time").text(this._formatTime(targetSeconds));
    });

    // Track Volume slider (uses Foundry exponential audio curve; syncs to Foundry & mapped pad slot)
    const volSlider = dock.find("#dock-volume-slider");
    volSlider.on("input", (e) => {
      const sliderVal = parseFloat(e.target.value);
      const pct = Math.round(sliderVal * 100);
      dock.find("#dock-volume-pct").text(`${pct}%`);
      const activeSlotId = audioController.activeTrack?.slotId;
      if (activeSlotId) {
        html.find(`.sound-pad-btn[data-slot-id="${activeSlotId}"] .pad-vol-indicator`).css("width", `${pct}%`);
      }
      audioController.previewTrackVolume(sliderVal);
      clearTimeout(this._trackVolTimer);
      this._trackVolTimer = setTimeout(() => {
        this._trackVolTimer = null;
        audioController.setTrackVolume(sliderVal, { persistSlot: false });
      }, 75);
    });
    volSlider.on("change", (e) => {
      const sliderVal = parseFloat(e.target.value);
      clearTimeout(this._trackVolTimer);
      this._trackVolTimer = null;
      audioController.setTrackVolume(sliderVal, { persistSlot: true });
    });
  }

  /* ------------------------------------------------------------------------- */
  /* UI Auto-Refresh on Playback Ticks                                         */
  /* ------------------------------------------------------------------------- */

  _updatePlaybackUI() {
    if (!this.rendered || !this.element) return;
    const html = typeof $ !== "undefined" ? $(this.element) : null;
    if (!html || !html.length) return;

    const active = audioController.activeTrack;
    const dock = html.find(".active-track-dock");

    // If queue changed or dock visibility needs to toggle when track starts/stops, re-render
    if (audioController.getQueueVersion() !== this._lastQueueVersion || (active && !dock.length) || (!active && dock.length)) {
      this.render({ force: false });
      return;
    }

    // Fetch active bank once per tick (instead of per slot button)
    const sbData = game.settings.get(MODULE_ID, "soundboardData");
    const activeBank = sbData?.banks?.find(b => b.id === this.activeBankId);
    const slotMap = new Map((activeBank?.slots || []).map(s => [s.id, s]));

    // Update active pads styling & equalizer
    html.find(".sound-pad-btn").each((_, el) => {
      const slotId = $(el).data("slot-id");
      const slot = slotMap.get(slotId);
      const isPlaying = slot ? audioController.isSlotPlaying(slot) : false;
      const isPreview = audioController.previewData?.slotId === slotId;

      $(el).toggleClass("is-playing", isPlaying);
      $(el).toggleClass("is-previewing", isPreview);
    });

    // Keep master volume in sync if changed from Foundry's User Volume Controls panel
    const masterSlider = html.find("#master-volume-slider");
    if (masterSlider.length && !masterSlider.is(":active") && !this._masterVolTimer) {
      const curMaster = audioController.getMasterVolume();
      masterSlider.val(curMaster);
      html.find("#master-vol-display").text(`${Math.round(curMaster * 100)}%`);
      const isMuted = audioController.isMasterMuted();
      html.find("#master-mute-btn i").attr("class", isMuted ? "fa-solid fa-volume-xmark" : "fa-solid fa-volume-high");
    }

    // Update dock scrubber if rendered
    if (active && dock.length) {
      dock.find("#dock-track-name").text(active.name);
      dock.find("#dock-playlist-name").text(active.playlistName || (active.isSampling ? "GM Preview" : ""));
      dock.find("#dock-current-time").text(this._formatTime(active.currentTime));
      dock.find("#dock-total-duration").text(this._formatTime(active.duration));

      const seekSlider = dock.find("#dock-seek-slider");
      if (!seekSlider.is(":active")) {
        seekSlider.attr("max", active.duration || 100);
        seekSlider.val(active.currentTime || 0);
      }

      const volSlider = dock.find("#dock-volume-slider");
      if (!volSlider.is(":active") && !this._trackVolTimer) {
        const sliderVal = volumeToSlider(active.volume ?? audioController.getDefaultVolume());
        volSlider.val(sliderVal);
        dock.find("#dock-volume-pct").text(`${Math.round(sliderVal * 100)}%`);
      }

      // Update Play/Pause button icon
      dock.find("#dock-play-pause-btn i").attr("class", active.isPlaying ? "fa-solid fa-pause" : "fa-solid fa-play");

      // Only update status tag HTML when state actually changes (prevents 4Hz DOM churn)
      const statusKey = !active.isPlaying ? "paused" : (active.isSampling ? "sampling" : "broadcasting");
      if (statusKey !== this._lastDockStatusKey) {
        this._lastDockStatusKey = statusKey;
        const statusTag = dock.find(".dock-status-tag");
        if (statusKey === "paused") {
          statusTag.html('<span class="dock-tag paused"><i class="fa-solid fa-pause"></i> Paused</span>');
        } else if (statusKey === "sampling") {
          statusTag.html('<span class="dock-tag sampling"><i class="fa-solid fa-headphones"></i> Preview (GM)</span>');
        } else {
          statusTag.html('<span class="dock-tag broadcasting"><i class="fa-solid fa-tower-broadcast"></i> Live</span>');
        }
      }
    }
  }

  /* ------------------------------------------------------------------------- */
  /* Bank & Slot Management                                                    */
  /* ------------------------------------------------------------------------- */

  _getSlot(slotId) {
    const data = game.settings.get(MODULE_ID, "soundboardData");
    const bank = data?.banks?.find(b => b.id === this.activeBankId);
    return bank?.slots?.find(s => s.id === slotId) || null;
  }

  _cloneSoundboardData() {
    const raw = game.settings.get(MODULE_ID, "soundboardData") || { banks: DEFAULT_BANKS };
    return foundry.utils.deepClone(raw);
  }

  async _onEditSlot(slotId) {
    const slot = this._getSlot(slotId);
    if (!slot) return;

    await SoundConfigDialog.open(slot, async (updatedSlot) => {
      const data = this._cloneSoundboardData();
      const bank = data.banks.find(b => b.id === this.activeBankId);
      if (bank) {
        const idx = bank.slots.findIndex(s => s.id === slotId);
        if (idx !== -1) {
          bank.slots[idx] = updatedSlot;
          await game.settings.set(MODULE_ID, "soundboardData", data);

          // Also sync the slot's volume immediately to its linked Foundry PlaylistSound
          if (updatedSlot.type !== "playlist" && updatedSlot.volume != null) {
            const found = audioController.resolvePlaylistSound(updatedSlot);
            if (found?.sound && Math.abs((found.sound.volume ?? 0) - updatedSlot.volume) > 0.0005) {
              await found.sound.update({ volume: updatedSlot.volume });
            }
          }
        }
      }
    });
  }

  async _onAddSlot() {
    const data = this._cloneSoundboardData();
    const bank = data.banks.find(b => b.id === this.activeBankId);
    if (!bank) return;

    const newSlotId = `slot-${Date.now()}`;
    const newSlot = {
      id: newSlotId,
      name: `Slot ${bank.slots.length + 1}`,
      type: "playlist-sound",
      playlistId: "",
      soundId: "",
      src: "",
      color: "crimson",
      icon: "fa-solid fa-music",
      mode: "loop",
      volume: audioController.getDefaultVolume(),
      fadeDuration: 1.5
    };

    bank.slots.push(newSlot);
    await game.settings.set(MODULE_ID, "soundboardData", data);
  }

  async _onDeleteSlot(slotId) {
    const data = this._cloneSoundboardData();
    const bank = data.banks.find(b => b.id === this.activeBankId);
    if (!bank) return;

    bank.slots = bank.slots.filter(s => s.id !== slotId);
    await game.settings.set(MODULE_ID, "soundboardData", data);
  }

  async _onAddBank() {
    new Dialog({
      title: "New Bank",
      content: `
        <form style="padding: 5px;">
          <div style="margin-bottom: 10px;">
            <label style="font-weight: bold; display: block; margin-bottom: 4px;">Name</label>
            <input type="text" id="new-bank-name" placeholder="e.g. Dungeon, Bosses" />
          </div>
          <div style="margin-bottom: 10px;">
            <label style="font-weight: bold; display: block; margin-bottom: 4px;">Icon</label>
            <input type="text" id="new-bank-icon" value="fa-solid fa-music" />
          </div>
        </form>
      `,
      buttons: {
        create: {
          icon: '<i class="fa-solid fa-plus"></i>',
          label: "Create",
          callback: async (html) => {
            const name = html.find("#new-bank-name").val()?.trim() || "New Bank";
            const icon = html.find("#new-bank-icon").val()?.trim() || "fa-solid fa-music";
            const newBankId = `bank-${Date.now()}`;
            const defaultVol = audioController.getDefaultVolume();

            const data = this._cloneSoundboardData();
            data.banks.push({
              id: newBankId,
              name,
              icon,
              slots: [
                { id: `slot-${Date.now()}-1`, name: "Track 1", type: "playlist-sound", playlistId: "", soundId: "", src: "", color: "crimson", icon: "fa-solid fa-music", mode: "loop", volume: defaultVol, fadeDuration: 1.5 },
                { id: `slot-${Date.now()}-2`, name: "Track 2", type: "playlist-sound", playlistId: "", soundId: "", src: "", color: "crimson", icon: "fa-solid fa-music", mode: "loop", volume: defaultVol, fadeDuration: 1.5 },
                { id: `slot-${Date.now()}-3`, name: "Track 3", type: "playlist-sound", playlistId: "", soundId: "", src: "", color: "crimson", icon: "fa-solid fa-music", mode: "loop", volume: defaultVol, fadeDuration: 1.5 }
              ]
            });

            this.activeBankId = newBankId;
            await game.settings.set(MODULE_ID, "soundboardData", data);
          }
        },
        cancel: {
          label: "Cancel"
        }
      },
      default: "create"
    }).render(true);
  }

  async _onBankOptions() {
    const data = this._cloneSoundboardData();
    const bank = data.banks.find(b => b.id === this.activeBankId);
    if (!bank) return;

    new Dialog({
      title: `Edit Bank: ${bank.name}`,
      content: `
        <form style="padding: 5px;">
          <div style="margin-bottom: 10px;">
            <label style="font-weight: bold; display: block; margin-bottom: 4px;">Name</label>
            <input type="text" id="edit-bank-name" value="${escapeHtml(bank.name)}" />
          </div>
          <div style="margin-bottom: 10px;">
            <label style="font-weight: bold; display: block; margin-bottom: 4px;">Icon</label>
            <input type="text" id="edit-bank-icon" value="${escapeHtml(bank.icon)}" />
          </div>
        </form>
      `,
      buttons: {
        save: {
          icon: '<i class="fa-solid fa-floppy-disk"></i>',
          label: "Save",
          callback: async (html) => {
            const fresh = this._cloneSoundboardData();
            const targetBank = fresh.banks.find(b => b.id === bank.id);
            if (!targetBank) return;
            targetBank.name = html.find("#edit-bank-name").val()?.trim() || targetBank.name;
            targetBank.icon = html.find("#edit-bank-icon").val()?.trim() || targetBank.icon;
            await game.settings.set(MODULE_ID, "soundboardData", fresh);
          }
        },
        delete: {
          icon: '<i class="fa-solid fa-trash"></i>',
          label: "Delete",
          callback: async () => {
            const fresh = this._cloneSoundboardData();
            if (fresh.banks.length <= 1) {
              ui.notifications.warn("Cannot delete the last bank.");
              return;
            }
            fresh.banks = fresh.banks.filter(b => b.id !== bank.id);
            this.activeBankId = fresh.banks[0].id;
            await game.settings.set(MODULE_ID, "soundboardData", fresh);
          }
        },
        cancel: {
          label: "Cancel"
        }
      },
      default: "save"
    }).render(true);
  }

  /* ------------------------------------------------------------------------- */
  /* Static Action Handlers for ApplicationV2 Window Controls                  */
  /* ------------------------------------------------------------------------- */

  static _onActionToggleCompact(event, target) {
    this.isCompactMode = !this.isCompactMode;
    this.render({ force: false });
  }

  static async _onActionPanicStop(event, target) {
    await audioController.stopAll();
    this.render({ force: false });
  }
}
