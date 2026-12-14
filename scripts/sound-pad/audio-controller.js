/**
 * PF2e Awesome GM Utilities - Audio Controller
 * Handles soundboard playback, crossfading, seeking/scrubbing, volume control,
 * and private GM sampling/preview mode.
 */

import { MODULE_ID } from "../constants.js";

export const SOUND_PAD_QUEUE_SETTING = "soundPadEnableQueue";
export const SOUND_PAD_PLAY_NEXT_MODE_SETTING = "soundPadPlayNextBehavior";

/**
 * Converts a sound gain volume [0, 1] into a linear slider input value [0, 1]
 * matching Foundry VTT's exponential curve (order = 1.5).
 */
export function volumeToSlider(volume) {
  if (foundry?.audio?.AudioHelper?.volumeToInput) {
    return foundry.audio.AudioHelper.volumeToInput(volume);
  }
  return Math.pow(Math.max(0, Math.min(1, Number(volume) || 0)), 1 / 1.5);
}

/**
 * Converts a linear slider input value [0, 1] into a sound gain volume [0, 1]
 * matching Foundry VTT's exponential curve (order = 1.5).
 */
export function sliderToVolume(sliderValue) {
  if (foundry?.audio?.AudioHelper?.inputToVolume) {
    return foundry.audio.AudioHelper.inputToVolume(sliderValue);
  }
  return Math.pow(Math.max(0, Math.min(1, Number(sliderValue) || 0)), 1.5);
}

class AudioController {
  constructor() {
    /** @type {HTMLAudioElement|null} Local preview player for GM sampling */
    this.previewAudio = null;
    /** @type {object|null} Metadata for currently previewed track */
    this.previewData = null;

    /** @type {Map<string, object>} Tracks active direct audio instances */
    this.directSounds = new Map();

    /** @type {object|null} Currently tracked active track for the dock scrubber */
    this.activeTrack = null;

    /** @type {number|null} Interval ID for polling playback time */
    this.playbackPollInterval = null;

    /** @type {Set<Function>} Listeners notified on playback state changes */
    this.changeListeners = new Set();

    /** @type {boolean} Guard flag while seeking to avoid rapid poll clobbering */
    this._isSeeking = false;
    /** @type {number|null} Timeout handle for seek debounce */
    this._seekDebounceTimer = null;
    /** @type {number|null} Accumulated target seek position during rapid clicking */
    this._targetSeekTime = null;
    /** @type {boolean} Guard flag while adjusting track volume to avoid poll snap-back */
    this._isAdjustingVolume = false;
    /** @type {number|null} Timeout handle for track volume adjustment guard */
    this._volumeAdjustTimer = null;

    /** @type {Array<object>} Lightweight Up Next playback queue */
    this.queue = [];
    /** @type {boolean} Auto-play next queued track when current track ends (default ON) */
    this.queueAutoPlay = true;
    /** @type {number} Bumped on queue mutations so Sound Pad UI syncs cleanly */
    this._queueVersion = 0;
    /** @type {boolean} Re-entrancy guard while advancing queue */
    this._advancingQueue = false;
    /** @type {number} Counter guarding manual stops from triggering queue advance */
    this._manualStopCount = 0;
    /** @type {{ playlistId: string, soundId: string }|null} Looping sound temporarily set to repeat:false */
    this._suppressedRepeat = null;
    /** @type {string|null} Currently active live PlaylistSound ID */
    this._watchedPlayingSoundId = null;
    /** @type {WeakSet<object>} Tracks live Sound instances already bound with an `end` listener */
    this._boundEndSounds = new WeakSet();

    this._initHooks();
  }

  /* ------------------------------------------------------------------------- */
  /* Initialization & Foundry Hooks                                            */
  /* ------------------------------------------------------------------------- */

  _initHooks() {
    Hooks.once("ready", () => {
      if (!game.user?.isGM) return;

      // Synchronize Sound Pad states when Foundry playlists change (GM only)
      Hooks.on("updatePlaylistSound", (soundDoc, changes) => {
        if ("playing" in changes) {
          if (changes.playing === true) {
            this._onTrackedSoundStarted(soundDoc);
          } else if (changes.playing === false) {
            const wasPaused = soundDoc.pausedTime != null || changes.pausedTime != null;
            this._onTrackedSoundStopped(soundDoc.id, { wasPaused });
          }
        }
        if ("playing" in changes || "volume" in changes || "pausedTime" in changes) {
          this._pollCurrentPlaybackTime();
          this._syncTimeTracker();
        }
      });

      Hooks.on("updatePlaylist", (playlistDoc, changes) => {
        if (Array.isArray(changes.sounds)) {
          let endedId = null;
          let startedDoc = null;
          for (const sc of changes.sounds) {
            if (!sc?._id) continue;
            const doc = playlistDoc.sounds?.get?.(sc._id);
            if (sc.playing === false) {
              const wasPaused = (doc?.pausedTime != null) || (sc.pausedTime != null);
              if (!wasPaused) endedId = sc._id;
            } else if (sc.playing === true && doc) {
              startedDoc = doc;
            }
          }
          if (endedId && this._shouldAdvanceForEndedSound(endedId)) {
            this._onTrackedSoundStopped(endedId, { wasPaused: false });
          } else if (startedDoc) {
            this._onTrackedSoundStarted(startedDoc);
          }
        } else if (changes.playing === false && this._watchedPlayingSoundId) {
          const watched = playlistDoc.sounds?.get?.(this._watchedPlayingSoundId);
          if (watched && !watched.playing && watched.pausedTime == null) {
            this._onTrackedSoundStopped(watched.id, { wasPaused: false });
          }
        }

        if ("playing" in changes || "sounds" in changes) {
          this._pollCurrentPlaybackTime();
          this._syncTimeTracker();
        }
      });

      Hooks.on("deletePlaylistSound", () => {
        this._pollCurrentPlaybackTime();
        this._syncTimeTracker();
      });
      Hooks.on("deletePlaylist", () => {
        this._pollCurrentPlaybackTime();
        this._syncTimeTracker();
      });

      // Listen for core Foundry playlist volume changes
      Hooks.on("globalPlaylistVolumeChanged", () => {
        this._notifyListeners();
      });

      this._syncTimeTracker();
    });
  }

  /**
   * Register a callback to be called whenever playback state updates
   * @param {Function} callback
   */
  subscribe(callback) {
    this.changeListeners.add(callback);
    this._pollCurrentPlaybackTime();
    this._syncTimeTracker();
  }

  /**
   * Unregister a state change callback
   * @param {Function} callback
   */
  unsubscribe(callback) {
    this.changeListeners.delete(callback);
    if (this.changeListeners.size === 0) {
      this._stopTimeTracker();
    }
  }

  _notifyListeners() {
    for (const callback of this.changeListeners) {
      try {
        callback();
      } catch (err) {
        console.error("PF2e Awesome GM Utilities | Error in playback listener:", err);
      }
    }
  }

  /* ------------------------------------------------------------------------- */
  /* Time Tracking & Scrubber Polling (Active Only While UI Open & Playing)    */
  /* ------------------------------------------------------------------------- */

  _hasActivePlayback() {
    if (this.previewAudio && !this.previewAudio.paused) return true;
    if (!game?.ready || !game?.playlists) return false;
    for (const pl of game.playlists) {
      if (pl.playing) return true;
    }
    return false;
  }

  _syncTimeTracker() {
    if (!game.user?.isGM) return;
    if (this.changeListeners.size > 0 && this._hasActivePlayback()) {
      this._startTimeTracker();
    } else {
      this._stopTimeTracker();
    }
  }

  _startTimeTracker() {
    if (!game.user?.isGM || this.playbackPollInterval) return;
    this.playbackPollInterval = setInterval(() => {
      this._pollCurrentPlaybackTime();
    }, 250);
  }

  _stopTimeTracker() {
    if (this.playbackPollInterval) {
      clearInterval(this.playbackPollInterval);
      this.playbackPollInterval = null;
    }
  }

  _pollCurrentPlaybackTime() {
    if (!game.user?.isGM) return;
    if (!game?.ready || !game?.playlists) return;

    // While the user is actively skipping / seeking, do not overwrite currentTime
    if (this._isSeeking) return;

    // 1. If currently in private GM preview mode
    if (this.previewAudio) {
      const cur = this.previewAudio.currentTime || 0;
      const dur = this.previewAudio.duration || 0;
      this.activeTrack = {
        slotId: this.previewData?.slotId || "",
        name: this.previewData?.name || "Sample Preview",
        playlistName: "GM Preview (Private)",
        currentTime: cur,
        duration: isFinite(dur) ? dur : 0,
        isPlaying: !this.previewAudio.paused,
        isSampling: true,
        volume: this.previewData?.volume ?? this.getDefaultVolume(),
        mode: this.previewData?.mode || "loop"
      };
      this._notifyListeners();
      return;
    }

    // 2. Otherwise inspect live Foundry PlaylistSounds
    const playingSound = this.getCurrentlyPlayingPlaylistSound();
    if (playingSound) {
      const soundDoc = playingSound.soundDoc;
      this._watchedPlayingSoundId = soundDoc.id;
      this._bindSoundEndListener(soundDoc);
      const soundObj = soundDoc.sound;
      let cur = 0;
      let dur = 0;

      if (soundObj) {
        const mediaEl = soundObj.container || soundObj.element;
        if (mediaEl && typeof mediaEl.currentTime === "number") {
          cur = mediaEl.currentTime;
          dur = mediaEl.duration || 0;
        } else if (typeof soundObj.currentTime === "number") {
          cur = soundObj.currentTime;
          dur = soundObj.duration || 0;
        }
      }

      this.activeTrack = {
        slotId: playingSound.slotId,
        soundId: soundDoc.id,
        playlistId: playingSound.playlist.id,
        name: soundDoc.name,
        playlistName: playingSound.playlist.name,
        currentTime: cur,
        duration: isFinite(dur) ? dur : 0,
        isPlaying: true,
        isSampling: false,
        volume: (this._isAdjustingVolume && this.activeTrack?.soundId === soundDoc.id)
          ? this.activeTrack.volume
          : soundDoc.volume,
        mode: soundDoc.repeat ? "loop" : "oneshot"
      };
      this._notifyListeners();
      return;
    }

    // 2b. Check if our active track (or any Foundry PlaylistSound) is currently paused
    if (this.activeTrack && !this.activeTrack.isSampling && this.activeTrack.soundId) {
      const pl = game.playlists.get(this.activeTrack.playlistId);
      const snd = pl?.sounds.get(this.activeTrack.soundId);
      if (snd && !snd.playing && snd.pausedTime != null) {
        this.activeTrack.isPlaying = false;
        this.activeTrack.currentTime = snd.pausedTime;
        if (!this._isAdjustingVolume) {
          this.activeTrack.volume = snd.volume;
        }
        this._stopTimeTracker();
        this._notifyListeners();
        return;
      }
    }

    const pausedSound = this.getPausedPlaylistSound();
    if (pausedSound) {
      const snd = pausedSound.soundDoc;
      const soundObj = snd.sound;
      const dur = soundObj?.duration ?? soundObj?.element?.duration ?? soundObj?.container?.duration ?? 0;
      this.activeTrack = {
        slotId: pausedSound.slotId,
        soundId: snd.id,
        playlistId: pausedSound.playlist.id,
        name: snd.name,
        playlistName: pausedSound.playlist.name,
        currentTime: snd.pausedTime ?? 0,
        duration: isFinite(dur) ? dur : 0,
        isPlaying: false,
        isSampling: false,
        volume: snd.volume,
        mode: snd.repeat ? "loop" : "oneshot"
      };
      this._stopTimeTracker();
      this._notifyListeners();
      return;
    }

    // 3. Nothing active or paused — check if a watched track finished naturally before stopping timer
    if (this._watchedPlayingSoundId && this._shouldAdvanceForEndedSound(this._watchedPlayingSoundId)) {
      const endedId = this._watchedPlayingSoundId;
      this._watchedPlayingSoundId = null;
      this.playNextInQueue();
      return;
    }

    this._stopTimeTracker();
    if (this.activeTrack && !this.activeTrack.isSampling) {
      this.activeTrack = null;
      this._notifyListeners();
    }
  }

  /* ------------------------------------------------------------------------- */
  /* Main Playback Controls                                                    */
  /* ------------------------------------------------------------------------- */

  /**
   * Toggle or trigger a sound slot on the pad
   * @param {object} slot Sound slot data
   */
  async triggerSlot(slot) {
    if (!slot) return;

    // Check if slot has valid configuration
    const isFile = slot.type === "file" && slot.src;
    const isPlaylist = slot.type === "playlist" && slot.playlistId;
    const isPlaylistSound = (slot.type === "playlist-sound" || !slot.type) && (slot.soundId || slot.src);

    if (!isFile && !isPlaylist && !isPlaylistSound) {
      ui.notifications.info(`Sound Pad: Slot "${slot.name || 'Slot'}" has no sound assigned. Drag a track onto it or click edit to configure.`);
      return;
    }

    // Check if this slot is already playing
    const isPlaying = this.isSlotPlaying(slot);

    if (isPlaying) {
      if (slot.mode === "restart") {
        await this.stopSlot(slot);
        await this.playSlot(slot);
      } else {
        // Toggle off
        await this.stopSlot(slot);
      }
    } else {
      // Auto-stop other music tracks if configured
      if (slot.mode === "loop" || slot.mode === "toggle") {
        const autoStop = game.settings.get(MODULE_ID, "autoStopOtherMusic");
        if (autoStop) {
          await this.stopOtherMusicTracks(slot.id);
        }
      }
      await this.playSlot(slot);
    }
  }

  getDefaultVolume() {
    const defPct = (game.settings?.get?.(MODULE_ID, "soundPadDefaultVolume") ?? 40);
    return sliderToVolume(defPct / 100);
  }

  /**
   * Start playing a slot
   * @param {object} slot
   */
  async playSlot(slot) {
    const fallbackVol = this.getDefaultVolume();
    const targetVolume = Math.min(1.0, Math.max(0.0, slot.volume ?? fallbackVol));

    // Handle File / SFX
    if (slot.type === "file" && slot.src) {
      await this.playDirectFile(slot, targetVolume);
      return;
    }

    // Handle Whole Playlist
    if (slot.type === "playlist" && slot.playlistId) {
      const playlist = game.playlists.get(slot.playlistId);
      if (playlist) {
        await playlist.playAll();
      }
      return;
    }

    // Handle Playlist Sound
    const found = this.resolvePlaylistSound(slot);
    if (found) {
      const { playlist, sound } = found;

      const updates = {};
      if (Math.abs((sound.volume ?? 0) - targetVolume) > 0.0005) updates.volume = targetVolume;
      const shouldLoop = slot.mode === "loop";
      if (sound.repeat !== shouldLoop) updates.repeat = shouldLoop;

      if (Object.keys(updates).length > 0) {
        await sound.update(updates);
      }

      await playlist.playSound(sound);
      this._pollCurrentPlaybackTime();
      this._syncTimeTracker();
    } else if (slot.src) {
      // Fallback: direct play if file path exists
      await this.playDirectFile(slot, targetVolume);
    }
  }

  /**
   * Stop playing a slot
   * @param {object} slot
   */
  async stopSlot(slot) {
    // If previewing this slot locally, stop preview
    if (this.previewData?.slotId === slot.id) {
      this.stopPreview();
    }

    // Direct file
    if (this.directSounds.has(slot.id)) {
      const entry = this.directSounds.get(slot.id);
      const soundInst = entry?.instance ?? entry;
      if (entry && typeof entry === "object" && "manualStop" in entry) {
        entry.manualStop = true;
      }
      try {
        if (soundInst?.stop) soundInst.stop();
        else if (soundInst?.pause) soundInst.pause();
      } catch (err) {
        console.warn("PF2e Awesome GM Utilities | Error stopping direct sound:", err);
      }
      this.directSounds.delete(slot.id);
      this._notifyListeners();
      return;
    }

    // Whole playlist
    if (slot.type === "playlist" && slot.playlistId) {
      const playlist = game.playlists.get(slot.playlistId);
      if (playlist) {
        this._manualStopCount++;
        try { await playlist.stopAll(); } finally { this._manualStopCount--; }
      }
      return;
    }

    // Playlist sound
    const found = this.resolvePlaylistSound(slot);
    if (found) {
      this._manualStopCount++;
      try {
        await found.playlist.stopSound(found.sound);
        if (found.sound.pausedTime != null) {
          await found.sound.update({ pausedTime: null });
        }
      } finally {
        this._manualStopCount--;
      }
      if (this._suppressedRepeat?.soundId === found.sound.id) {
        await this._restoreSuppressedRepeat();
      }
      if (this.activeTrack?.soundId === found.sound.id) {
        this.activeTrack = null;
      }
      this._syncTimeTracker();
      this._notifyListeners();
    }
  }

  /**
   * Toggle Pause / Resume for currently active track
   */
  async togglePause() {
    // 1. Preview Mode
    if (this.previewAudio) {
      if (this.previewAudio.paused) {
        await this.previewAudio.play();
        if (this.activeTrack) this.activeTrack.isPlaying = true;
      } else {
        this.previewAudio.pause();
        if (this.activeTrack) this.activeTrack.isPlaying = false;
      }
      this._syncTimeTracker();
      this._notifyListeners();
      return;
    }

    // 2. Currently playing live PlaylistSound -> PAUSE IT
    const playing = this.getCurrentlyPlayingPlaylistSound();
    if (playing) {
      const soundDoc = playing.soundDoc;
      const sound = soundDoc.sound;
      const rawCurTime = sound?.currentTime ?? sound?.element?.currentTime ?? sound?.container?.currentTime ?? soundDoc.pausedTime ?? 0;
      const curTime = Number.isFinite(rawCurTime) ? rawCurTime : 0;
      const dur = sound?.duration ?? sound?.element?.duration ?? sound?.container?.duration ?? this.activeTrack?.duration ?? 0;

      if (sound) {
        try {
          if (typeof sound.pause === "function") sound.pause();
          else if (sound.element) sound.element.pause();
        } catch (e) {
          console.warn("PF2e Awesome GM Utilities | Error pausing sound:", e);
        }
      }

      // Mark activeTrack paused BEFORE soundDoc.update() so the synchronous
      // updatePlaylistSound hook preserves the dock instead of clearing activeTrack.
      this.activeTrack = {
        ...(this.activeTrack || {}),
        slotId: playing.slotId,
        soundId: soundDoc.id,
        playlistId: playing.playlist.id,
        name: soundDoc.name,
        playlistName: playing.playlist.name,
        currentTime: curTime,
        duration: isFinite(dur) ? dur : 0,
        isPlaying: false,
        isSampling: false,
        volume: soundDoc.volume,
        mode: soundDoc.repeat ? "loop" : "oneshot"
      };

      await soundDoc.update({ playing: false, pausedTime: curTime });
      this._stopTimeTracker();
      this._notifyListeners();
      return;
    }

    // 3. Resuming a paused track from the dock
    if (this.activeTrack && !this.activeTrack.isPlaying && this.activeTrack.soundId) {
      const pl = game.playlists.get(this.activeTrack.playlistId);
      const snd = pl?.sounds.get(this.activeTrack.soundId);
      if (pl && snd) {
        await pl.playSound(snd);
        if (this.activeTrack) this.activeTrack.isPlaying = true;
        this._syncTimeTracker();
        this._notifyListeners();
      }
    }
  }

  /**
   * Stop the active track and clear paused time
   */
  async stopActiveTrack() {
    if (this.previewAudio) {
      this.stopPreview();
      return;
    }

    const playing = this.getCurrentlyPlayingPlaylistSound();
    this._manualStopCount++;
    try {
      if (playing) {
        await playing.playlist.stopSound(playing.soundDoc);
        await playing.soundDoc.update({ pausedTime: null });
      } else if (this.activeTrack?.soundId) {
        const pl = game.playlists.get(this.activeTrack.playlistId);
        const snd = pl?.sounds.get(this.activeTrack.soundId);
        if (pl && snd) {
          await pl.stopSound(snd);
          await snd.update({ pausedTime: null });
        }
      }
    } finally {
      this._manualStopCount--;
    }

    await this._restoreSuppressedRepeat();
    this.activeTrack = null;
    this._notifyListeners();
  }

  /**
   * Check if a specific slot is currently active/playing
   * @param {object} slot
   * @returns {boolean}
   */
  isSlotPlaying(slot) {
    if (!slot) return false;

    // Check preview
    if (this.previewData?.slotId === slot.id && this.previewAudio && !this.previewAudio.paused) {
      return true;
    }

    // Check direct sound
    if (this.directSounds.has(slot.id)) {
      return true;
    }

    // Check playlist
    if (slot.type === "playlist" && slot.playlistId) {
      const pl = game.playlists.get(slot.playlistId);
      return pl ? pl.playing : false;
    }

    // Check playlist sound
    const found = this.resolvePlaylistSound(slot);
    return found ? !!found.sound.playing : false;
  }

  /**
   * Resolve Playlist and PlaylistSound document from slot references
   * @param {object} slot
   * @returns {{ playlist: Playlist, sound: PlaylistSound } | null}
   */
  resolvePlaylistSound(slot) {
    if (!slot) return null;

    // 1. Try direct playlistId + soundId
    if (slot.playlistId && slot.soundId) {
      const pl = game.playlists.get(slot.playlistId);
      const snd = pl?.sounds.get(slot.soundId);
      if (snd) return { playlist: pl, sound: snd };
    }

    // 2. Search by soundId across all playlists if playlistId moved
    if (slot.soundId) {
      for (const pl of game.playlists) {
        const snd = pl.sounds.get(slot.soundId);
        if (snd) return { playlist: pl, sound: snd };
      }
    }

    // 3. Search by src path
    if (slot.src) {
      for (const pl of game.playlists) {
        const snd = pl.sounds.find(s => s.path === slot.src);
        if (snd) return { playlist: pl, sound: snd };
      }
    }

    return null;
  }

  /**
   * Plays a direct sound file via Foundry's AudioHelper or AudioContext
   */
  async playDirectFile(slot, volume) {
    try {
      // Stop any prior direct instance for this slot before starting a new one
      const prevEntry = this.directSounds.get(slot.id);
      if (prevEntry) {
        const prev = prevEntry.instance ?? prevEntry;
        if (typeof prevEntry === "object" && "manualStop" in prevEntry) prevEntry.manualStop = true;
        try {
          if (typeof prev?.stop === "function") prev.stop();
          else if (typeof prev?.pause === "function") prev.pause();
        } catch { /* ignore */ }
        this.directSounds.delete(slot.id);
      }

      if (foundry.audio?.AudioHelper?.play) {
        const sound = await foundry.audio.AudioHelper.play({
          src: slot.src,
          volume: volume,
          loop: slot.mode === "loop"
        });
        if (sound) {
          const entry = { instance: sound, manualStop: false };
          this.directSounds.set(slot.id, entry);
          const onEnd = () => {
            if (this.directSounds.get(slot.id) === entry) {
              this.directSounds.delete(slot.id);
              this._notifyListeners();
              if (!entry.manualStop && this.isQueueEnabled() && this.queueAutoPlay && this.queue.length > 0 && !this._advancingQueue) {
                this.playNextInQueue();
              }
            }
          };
          if (typeof sound.addEventListener === "function") {
            sound.addEventListener("end", onEnd, { once: true });
          } else if (typeof sound.on === "function") {
            sound.on("end", onEnd);
          }
        }
      } else {
        const audio = new Audio(slot.src);
        audio.volume = volume;
        audio.loop = slot.mode === "loop";
        await audio.play();
        const entry = { instance: audio, manualStop: false };
        this.directSounds.set(slot.id, entry);
        audio.addEventListener("ended", () => {
          if (this.directSounds.get(slot.id) === entry) {
            this.directSounds.delete(slot.id);
            this._notifyListeners();
            if (!entry.manualStop && this.isQueueEnabled() && this.queueAutoPlay && this.queue.length > 0 && !this._advancingQueue) {
              this.playNextInQueue();
            }
          }
        }, { once: true });
      }
      this._notifyListeners();
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed to play audio file:", slot.src, err);
      ui.notifications.error(`Could not play audio file: ${slot.src}`);
    }
  }

  /**
   * Finds the primary currently playing PlaylistSound in the world
   */
  getCurrentlyPlayingPlaylistSound() {
    if (!game?.ready || !game?.playlists) return null;
    for (const pl of game.playlists) {
      if (!pl.playing) continue;
      for (const snd of pl.sounds) {
        if (snd.playing) {
          return { playlist: pl, soundDoc: snd, slotId: this._findSlotIdForSound(snd.id, snd.path) };
        }
      }
    }
    return null;
  }

  /**
   * Finds a paused PlaylistSound in the world (used when Sound Pad opens while a track is paused)
   */
  getPausedPlaylistSound() {
    if (!game?.ready || !game?.playlists) return null;
    for (const pl of game.playlists) {
      for (const snd of pl.sounds) {
        if (!snd.playing && snd.pausedTime != null) {
          return { playlist: pl, soundDoc: snd, slotId: this._findSlotIdForSound(snd.id, snd.path) };
        }
      }
    }
    return null;
  }

  _findSlotIdForSound(soundId, src) {
    if (!game?.ready || !game?.settings?.settings?.has?.(`${MODULE_ID}.soundboardData`)) return "";
    let data;
    try {
      data = game.settings.get(MODULE_ID, "soundboardData");
    } catch {
      return "";
    }
    if (!data?.banks) return "";
    for (const bank of data.banks) {
      for (const slot of bank.slots) {
        if (slot.soundId === soundId || (src && slot.src === src)) {
          return slot.id;
        }
      }
    }
    return "";
  }

  /* ------------------------------------------------------------------------- */
  /* Seeking & Skipping Ahead Controls                                         */
  /* ------------------------------------------------------------------------- */

  /**
   * Seek / skip ahead to a specific time (in seconds)
   * @param {number} targetSeconds
   */
  async seek(targetSeconds) {
    targetSeconds = Math.max(0, targetSeconds);
    this._targetSeekTime = targetSeconds;
    this._isSeeking = true;

    clearTimeout(this._seekDebounceTimer);
    this._seekDebounceTimer = setTimeout(() => {
      this._isSeeking = false;
      this._targetSeekTime = null;
    }, 600);

    // 1. If currently sampling/previewing
    if (this.previewAudio) {
      if (isFinite(this.previewAudio.duration)) {
        targetSeconds = Math.min(targetSeconds, this.previewAudio.duration);
      }
      this.previewAudio.currentTime = targetSeconds;
      if (this.activeTrack) this.activeTrack.currentTime = targetSeconds;
      this._notifyListeners();
      return;
    }

    // 2. If playing a live PlaylistSound
    const playing = this.getCurrentlyPlayingPlaylistSound();
    if (playing) {
      const soundDoc = playing.soundDoc;
      const soundObj = soundDoc.sound;

      if (this.activeTrack) this.activeTrack.currentTime = targetSeconds;

      if (soundObj) {
        // Streamed HTMLAudioElement playback
        if (soundObj.element) {
          soundObj.element.currentTime = targetSeconds;
          if (soundObj.context && typeof soundObj.startTime === "number") {
            soundObj.startTime = soundObj.context.currentTime - targetSeconds;
          }
        } else if (soundObj.container?.currentTime !== undefined) {
          soundObj.container.currentTime = targetSeconds;
        } else if (typeof soundObj.seek === "function") {
          soundObj.seek(targetSeconds);
        } else if (soundObj.playing && typeof soundObj.stop === "function" && typeof soundObj.play === "function") {
          // AudioBufferSourceNode offset restart
          await soundObj.stop();
          await soundObj.play({
            offset: targetSeconds,
            volume: soundDoc.volume,
            loop: soundDoc.repeat
          });
        }
      }

      this._notifyListeners();
    } else if (this.activeTrack?.playlistId && this.activeTrack?.soundId) {
      // 3. Seeking while paused: update pausedTime directly
      const pl = game.playlists?.get(this.activeTrack.playlistId);
      const snd = pl?.sounds?.get(this.activeTrack.soundId);
      if (snd && !snd.playing) {
        this.activeTrack.currentTime = targetSeconds;
        await snd.update({ pausedTime: targetSeconds });
        this._notifyListeners();
      }
    }
  }

  /**
   * Jump forward or backward by an offset, accumulating smoothly during rapid clicks
   * @param {number} deltaSeconds
   */
  async skipOffset(deltaSeconds) {
    const cur = (this._isSeeking && typeof this._targetSeekTime === "number")
      ? this._targetSeekTime
      : (this.activeTrack?.currentTime || 0);

    let target = Math.max(0, cur + deltaSeconds);
    if (this.activeTrack?.duration && isFinite(this.activeTrack.duration)) {
      target = Math.min(target, this.activeTrack.duration);
    }

    this._targetSeekTime = target;
    await this.seek(target);
  }

  /* ------------------------------------------------------------------------- */
  /* Private GM Preview / Sampling Mode                                        */
  /* ------------------------------------------------------------------------- */

  /**
   * Preview a sound privately on the GM's client with instantaneous scrub controls
   * @param {object} slot
   */
  async startPreview(slot) {
    if (!slot) return;

    let audioSrc = slot.src;
    if (!audioSrc && slot.soundId) {
      const found = this.resolvePlaylistSound(slot);
      if (found) audioSrc = found.sound.path;
    }

    if (!audioSrc) {
      ui.notifications.warn("Cannot preview: No valid audio file path found for this slot.");
      return;
    }

    this.stopPreview();

    try {
      this.previewAudio = new Audio(audioSrc);
      const fallbackVol = this.getDefaultVolume();
      const baseVol = Math.min(1.0, Math.max(0.0, slot.volume ?? fallbackVol));
      const masterVol = sliderToVolume(this.getMasterVolume());
      this.previewAudio.volume = Math.min(1.0, baseVol * masterVol);
      this.previewAudio.loop = slot.mode === "loop";

      this.previewData = {
        slotId: slot.id,
        name: slot.name || "Preview Track",
        mode: slot.mode,
        src: audioSrc,
        volume: baseVol
      };

      this.previewAudio.addEventListener("ended", () => {
        this.stopPreview();
      });

      this.previewAudio.addEventListener("error", (e) => {
        console.error("PF2e Awesome GM Utilities | Error previewing track:", e);
        ui.notifications.error("Could not preview audio file. Check file path format.");
        this.stopPreview();
      });

      await this.previewAudio.play();
      ui.notifications.info(`Sampling: "${this.previewData.name}" (Private GM Audition)`);
      this._pollCurrentPlaybackTime();
      this._syncTimeTracker();
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Preview play error:", err);
      this.stopPreview();
    }
  }

  /**
   * Stop the current private preview
   */
  stopPreview() {
    if (this.previewAudio) {
      this.previewAudio.pause();
      this.previewAudio.currentTime = 0;
      this.previewAudio = null;
    }
    this.previewData = null;
    if (this.activeTrack?.isSampling) {
      this.activeTrack = null;
    }
    this._syncTimeTracker();
    this._notifyListeners();
  }

  /**
   * Broadcast the currently previewed track to the live world for all players
   */
  async broadcastPreviewToWorld() {
    if (!this.previewData) return;
    const slotId = this.previewData.slotId;
    this.stopPreview();

    const data = game.settings.get(MODULE_ID, "soundboardData");
    if (!data?.banks) return;

    for (const bank of data.banks) {
      const slot = bank.slots.find(s => s.id === slotId);
      if (slot) {
        await this.playSlot(slot);
        ui.notifications.info(`Now Broadcasting: "${slot.name}" to all players!`);
        break;
      }
    }
  }

  /* ------------------------------------------------------------------------- */
  /* Volume & Panic Stop Controls                                              */
  /* ------------------------------------------------------------------------- */

  /**
   * Apply a track volume slider value immediately in local state/preview so 250ms polling
   * never snaps the slider back while dragging or awaiting Foundry's document update.
   * @param {number} sliderValue (0.0 to 1.0)
   */
  previewTrackVolume(sliderValue) {
    const volume = sliderToVolume(sliderValue);
    this._isAdjustingVolume = true;
    clearTimeout(this._volumeAdjustTimer);
    this._volumeAdjustTimer = setTimeout(() => {
      this._isAdjustingVolume = false;
    }, 500);

    if (this.activeTrack) {
      this.activeTrack.volume = volume;
    }

    if (this.previewAudio && this.previewData) {
      this.previewData.volume = volume;
      const masterVol = sliderToVolume(this.getMasterVolume());
      this.previewAudio.volume = Math.min(1.0, volume * masterVol);
    }
  }

  /**
   * Persist a changed song volume back onto its mapped Sound Pad slot(s) in soundboardData
   * so stopping and restarting the pad button reuses the updated volume.
   */
  async _persistSlotVolume(slotId, soundId, src, volume) {
    if (!game.user?.isGM || !game?.settings?.settings?.has?.(`${MODULE_ID}.soundboardData`)) return;
    const raw = game.settings.get(MODULE_ID, "soundboardData");
    if (!raw?.banks) return;

    const cloned = foundry.utils.deepClone(raw);
    let changed = false;
    for (const bank of cloned.banks) {
      for (const slot of bank.slots || []) {
        const matchesSlot = (slotId && slot.id === slotId)
          || (soundId && slot.soundId === soundId)
          || (slot.type !== "playlist" && src && slot.src === src);
        if (matchesSlot && Math.abs((slot.volume ?? -1) - volume) > 0.0005) {
          slot.volume = volume;
          changed = true;
        }
      }
    }
    if (changed) {
      await game.settings.set(MODULE_ID, "soundboardData", cloned);
    }
  }

  /**
   * Set live volume for active track (playing, paused, or previewing) from a slider value [0, 1]
   * and sync directly to Foundry's PlaylistSound document (and optionally the mapped Sound Pad slot).
   * @param {number} sliderValue (0.0 to 1.0)
   * @param {object} [options]
   * @param {boolean} [options.persistSlot=false] Also save volume onto the matching Sound Pad slot
   */
  async setTrackVolume(sliderValue, { persistSlot = false } = {}) {
    const volume = sliderToVolume(sliderValue);
    this.previewTrackVolume(sliderValue);

    // 1. Preview Mode
    if (this.previewAudio) {
      if (persistSlot && this.previewData) {
        await this._persistSlotVolume(this.previewData.slotId, null, this.previewData.src, volume);
      }
      this._notifyListeners();
      return;
    }

    // 2. Live or paused PlaylistSound
    const playing = this.getCurrentlyPlayingPlaylistSound();
    let soundDoc = playing?.soundDoc || null;
    const slotId = playing?.slotId || this.activeTrack?.slotId || "";
    if (!soundDoc && this.activeTrack?.playlistId && this.activeTrack?.soundId) {
      const pl = game.playlists?.get(this.activeTrack.playlistId);
      soundDoc = pl?.sounds?.get(this.activeTrack.soundId) || null;
    }

    if (soundDoc) {
      if (this.activeTrack) this.activeTrack.volume = volume;
      if (Math.abs((soundDoc.volume ?? 0) - volume) > 0.0005) {
        await soundDoc.update({ volume });
      }
      if (persistSlot) {
        await this._persistSlotVolume(slotId, soundDoc.id, soundDoc.path, volume);
      }
      clearTimeout(this._volumeAdjustTimer);
      this._volumeAdjustTimer = setTimeout(() => {
        this._isAdjustingVolume = false;
      }, 300);
      this._notifyListeners();
    }
  }

  /**
   * Get the master playlist volume as a slider input value [0, 1]
   */
  getMasterVolume() {
    if (!game?.settings) return 0.5;
    const coreVol = game.settings.get("core", "globalPlaylistVolume") ?? 0.5;
    return volumeToSlider(coreVol);
  }

  /**
   * Set the master playlist volume from a slider input value [0, 1]
   * Directly sets Foundry VTT's core global playlist volume!
   * @param {number} sliderValue (0.0 to 1.0)
   */
  async setMasterVolume(sliderValue) {
    const volume = sliderToVolume(sliderValue);
    if (game?.settings) {
      await game.settings.set("core", "globalPlaylistVolume", volume);
      if (game.audio?.globalMute) {
        game.audio.globalMute = false;
      }
    }

    if (this.previewAudio && this.previewData) {
      const baseVol = this.previewData.volume ?? this.getDefaultVolume();
      this.previewAudio.volume = Math.min(1.0, baseVol * volume);
    }
    this._notifyListeners();
  }

  /**
   * Check if Foundry audio is globally muted
   */
  isMasterMuted() {
    return Boolean(game.audio?.globalMute);
  }

  /**
   * Toggle Foundry's global audio mute
   */
  async toggleGlobalMute() {
    if (game.audio) {
      game.audio.globalMute = !game.audio.globalMute;
      this._notifyListeners();
    }
  }

  /**
   * Auto-stop other music tracks when a new music track starts
   * @param {string} excludeSlotId
   */
  async stopOtherMusicTracks(excludeSlotId) {
    this._manualStopCount++;
    try {
      for (const pl of game.playlists) {
        for (const snd of pl.sounds) {
          if (snd.playing) {
            const slotId = this._findSlotIdForSound(snd.id, snd.path);
            if (slotId !== excludeSlotId) {
              await pl.stopSound(snd);
              if (snd.pausedTime != null) {
                await snd.update({ pausedTime: null });
              }
            }
          }
        }
      }
    } finally {
      this._manualStopCount--;
    }
  }

  /* ------------------------------------------------------------------------- */
  /* Up Next Playback Queue (Lightweight, Zero Overhead When Disabled/Empty)   */
  /* ------------------------------------------------------------------------- */

  isQueueEnabled() {
    try {
      return Boolean(game.settings?.get(MODULE_ID, SOUND_PAD_QUEUE_SETTING));
    } catch {
      return true;
    }
  }

  getPlayNextBehavior() {
    try {
      return game.settings?.get(MODULE_ID, SOUND_PAD_PLAY_NEXT_MODE_SETTING) || "settings";
    } catch {
      return "settings";
    }
  }

  getQueueVersion() {
    return this._queueVersion;
  }

  getQueue() {
    return this.queue.slice();
  }

  getQueuePositionForSlot(slotId) {
    if (!slotId || !this.queue.length) return 0;
    const idx = this.queue.findIndex((q) => q.slotId && q.slotId === slotId);
    return idx >= 0 ? idx + 1 : 0;
  }

  _setLiveSoundLoopFlag(soundDoc, loop) {
    const soundObj = soundDoc?.sound;
    if (!soundObj) return;
    try {
      if ("loop" in soundObj) soundObj.loop = loop;
      if (soundObj.element && "loop" in soundObj.element) soundObj.element.loop = loop;
      if (soundObj.node && "loop" in soundObj.node) soundObj.node.loop = loop;
      if (soundObj.container && "loop" in soundObj.container) soundObj.container.loop = loop;
    } catch { /* ignore */ }
  }

  _bindSoundEndListener(soundDoc) {
    const soundObj = soundDoc?.sound;
    if (!soundObj || this._boundEndSounds.has(soundObj)) return;
    this._boundEndSounds.add(soundObj);

    const onEnded = () => {
      if (soundDoc.repeat && !this._suppressedRepeat) return;
      if (this._shouldAdvanceForEndedSound(soundDoc.id)) {
        this._onTrackedSoundStopped(soundDoc.id, { wasPaused: false });
      }
    };

    try {
      if (typeof soundObj.addEventListener === "function") {
        soundObj.addEventListener("end", onEnded, { once: true });
      } else if (typeof soundObj.on === "function") {
        soundObj.on("end", onEnded);
      }
      if (soundObj.element && typeof soundObj.element.addEventListener === "function") {
        soundObj.element.addEventListener("ended", onEnded, { once: true });
      }
    } catch { /* ignore */ }
  }

  _shouldAdvanceForEndedSound(soundId) {
    if (!soundId || !this.isQueueEnabled() || !this.queueAutoPlay || this.queue.length === 0) return false;
    if (this._manualStopCount > 0 || this._advancingQueue) return false;
    return soundId === this._watchedPlayingSoundId
      || soundId === this._suppressedRepeat?.soundId
      || soundId === this.activeTrack?.soundId;
  }

  _onTrackedSoundStarted(soundDoc) {
    if (!soundDoc) return;
    this._watchedPlayingSoundId = soundDoc.id;
    this._bindSoundEndListener(soundDoc);
    setTimeout(() => { if (soundDoc.playing) this._bindSoundEndListener(soundDoc); }, 350);
    if (this.isQueueEnabled() && this.queueAutoPlay && this.queue.length > 0 && !this._advancingQueue) {
      this._armLoopHandoffForCurrentTrack();
    }
  }

  _onTrackedSoundStopped(soundId, { wasPaused = false } = {}) {
    if (wasPaused) return;
    if (this._shouldAdvanceForEndedSound(soundId)) {
      this._watchedPlayingSoundId = null;
      this.playNextInQueue();
    } else if (this._suppressedRepeat?.soundId === soundId && !this._advancingQueue) {
      this._restoreSuppressedRepeat();
    }
    if (this._watchedPlayingSoundId === soundId) {
      this._watchedPlayingSoundId = null;
    }
  }

  async setQueueAutoPlay(enabled) {
    this.queueAutoPlay = Boolean(enabled);
    this._queueVersion++;
    if (this.queueAutoPlay && this.queue.length > 0) {
      await this._armLoopHandoffForCurrentTrack();
    } else if (!this.queueAutoPlay) {
      await this._restoreSuppressedRepeat();
    }
    this._notifyListeners();
  }

  async _armLoopHandoffForCurrentTrack() {
    if (!this.isQueueEnabled() || !this.queueAutoPlay || this.queue.length === 0) return;
    const playing = this.getCurrentlyPlayingPlaylistSound();
    if (!playing) return;

    this._watchedPlayingSoundId = playing.soundDoc.id;
    this._bindSoundEndListener(playing.soundDoc);
    if (!playing.soundDoc.repeat) return;
    if (this._suppressedRepeat?.soundId === playing.soundDoc.id) return;

    if (this._suppressedRepeat) {
      await this._restoreSuppressedRepeat();
    }

    this._suppressedRepeat = {
      playlistId: playing.playlist.id,
      soundId: playing.soundDoc.id
    };
    this._setLiveSoundLoopFlag(playing.soundDoc, false);
    try {
      await playing.soundDoc.update({ repeat: false });
    } catch (err) {
      console.warn("PF2e Awesome GM Utilities | Failed disabling repeat for queued handoff:", err);
    }
  }

  async _restoreSuppressedRepeat() {
    const sup = this._suppressedRepeat;
    this._suppressedRepeat = null;
    if (!sup) return;
    const pl = game.playlists?.get?.(sup.playlistId);
    const snd = pl?.sounds?.get?.(sup.soundId);
    if (!snd) return;
    try {
      if (snd.playing) this._setLiveSoundLoopFlag(snd, true);
      if (!snd.repeat) await snd.update({ repeat: true });
    } catch (err) {
      console.warn("PF2e Awesome GM Utilities | Failed restoring repeat flag:", err);
    }
  }

  async enqueue(item) {
    if (!item || !this.isQueueEnabled()) return false;
    const hasAudio = Boolean(
      (item.type === "file" && item.src)
      || (item.type === "playlist" && item.playlistId)
      || item.soundId
      || item.src
    );
    if (!hasAudio) return false;

    const uid = foundry?.utils?.randomID ? foundry.utils.randomID(8) : `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    this.queue.push({
      uid,
      slotId: item.slotId || item.id || "",
      name: String(item.name || "Track").trim(),
      type: item.type || "playlist-sound",
      playlistId: item.playlistId || "",
      soundId: item.soundId || "",
      src: item.src || "",
      volume: item.volume,
      mode: item.mode || "loop"
    });
    this._queueVersion++;

    await this._armLoopHandoffForCurrentTrack();
    this._notifyListeners();
    return true;
  }

  async removeFromQueue(uid) {
    const idx = this.queue.findIndex((q) => q.uid === uid);
    if (idx < 0) return;
    this.queue.splice(idx, 1);
    this._queueVersion++;
    if (this.queue.length === 0) {
      await this._restoreSuppressedRepeat();
    }
    this._notifyListeners();
  }

  moveQueueItem(uid, delta) {
    const idx = this.queue.findIndex((q) => q.uid === uid);
    if (idx < 0) return;
    const target = idx + delta;
    if (target < 0 || target >= this.queue.length) return;
    const [entry] = this.queue.splice(idx, 1);
    this.queue.splice(target, 0, entry);
    this._queueVersion++;
    this._notifyListeners();
  }

  async clearQueue() {
    if (this.queue.length === 0 && !this._suppressedRepeat) return;
    this.queue = [];
    this._queueVersion++;
    await this._restoreSuppressedRepeat();
    this._notifyListeners();
  }

  async playNextInQueue({ manual = false, stopCurrent = null } = {}) {
    if (this._advancingQueue || !this.isQueueEnabled() || this.queue.length === 0) return;
    this._advancingQueue = true;
    try {
      const next = this.queue.shift();
      this._queueVersion++;
      await this._restoreSuppressedRepeat();

      const shouldStopCurrent = stopCurrent != null
        ? Boolean(stopCurrent)
        : (manual && this.getPlayNextBehavior() === "stopCurrent");

      if (shouldStopCurrent) {
        this._manualStopCount++;
        try {
          const playing = this.getCurrentlyPlayingPlaylistSound();
          if (playing) {
            await playing.playlist.stopSound(playing.soundDoc);
            if (playing.soundDoc.pausedTime != null) {
              await playing.soundDoc.update({ pausedTime: null });
            }
          }
        } finally {
          this._manualStopCount--;
        }
      }

      if (next) {
        if (!shouldStopCurrent && (next.mode === "loop" || next.mode === "toggle")) {
          const autoStop = game.settings.get(MODULE_ID, "autoStopOtherMusic");
          if (autoStop) {
            await this.stopOtherMusicTracks(next.slotId || "__queued__");
          }
        }
        await this.playSlot({
          id: next.slotId || next.uid,
          name: next.name,
          type: next.type,
          playlistId: next.playlistId,
          soundId: next.soundId,
          src: next.src,
          volume: next.volume,
          mode: next.mode
        });

        if (this.queue.length > 0 && this.queueAutoPlay) {
          await this._armLoopHandoffForCurrentTrack();
        }
      }
    } finally {
      this._advancingQueue = false;
      this._notifyListeners();
    }
  }

  async setQueueEnabled(enabled) {
    if (!enabled) {
      await this.clearQueue();
    } else {
      this._queueVersion++;
      this._notifyListeners();
    }
  }

  /**
   * Stop all playing audio instantly (Panic Button)
   */
  async stopAll() {
    // 1. Stop preview, clear queue, and notify auxiliary audio players (e.g. Media Finder live broadcast)
    this.stopPreview();
    await this.clearQueue();
    Hooks.callAll("pf2eAwesomeGmUtilities.stopAllAudio");

    // 2. Stop direct sounds
    for (const entry of this.directSounds.values()) {
      const sound = entry?.instance ?? entry;
      if (entry && typeof entry === "object" && "manualStop" in entry) entry.manualStop = true;
      try {
        if (sound?.stop) sound.stop();
        else if (sound?.pause) sound.pause();
      } catch (err) {}
    }
    this.directSounds.clear();

    // 3. Stop all Foundry playlists and clear any paused tracks
    this._manualStopCount++;
    try {
      for (const pl of game.playlists) {
        if (pl.playing) {
          await pl.stopAll();
        }
        for (const snd of pl.sounds) {
          if (snd.pausedTime != null) {
            await snd.update({ pausedTime: null });
          }
        }
      }
    } finally {
      this._manualStopCount--;
    }

    this._watchedPlayingSoundId = null;
    this.activeTrack = null;
    this._notifyListeners();
    ui.notifications.info("Sound Pad: All sounds stopped.");
  }
}

export const audioController = new AudioController();
