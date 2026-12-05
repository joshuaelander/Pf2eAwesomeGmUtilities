/**
 * PF2e Awesome GM Utilities - Floating GM Sticky Notes & Quick Journal Archiver
 *
 * Strictly GM-only, zero-idle-overhead floating Post-it notes for fast mid-session
 * and mid-combat scratchpads without opening heavy ProseMirror Journal sheets.
 *
 * Features:
 *  - Instant spawn (`Shift + N`, Scene Controls button, or macro opens a fresh sticky note)
 *  - Multiple independent draggable, resizable, collapsible Post-it windows (restored on reload)
 *  - Zero-lag local UI updates with coalesced background world-setting persistence (`gmStickyNotes`)
 *  - Drag-and-drop Foundry documents (Actor/Item/Scene/Journal/etc.) -> `@UUID[...]{Name}`
 *  - Quick Combat / Time Stamp button (`[Rd 3 · Combatant · HH:MM]` or `[HH:MM]`)
 *  - Per-note opacity slider & 5 zero-green Pathfinder color accents
 *  - 1-click Send to Journal (auto-managed GM-only "GM Session Notes" or any world Journal,
 *    organized by date pages `YYYY-MM-DD`, removes sticky note by default unless
 *    `stickyNotesKeepAfterArchive` is enabled; `Shift + Click` for instant archive)
 */

import { MODULE_ID } from "../constants.js";
import { escapeHtml } from "../utils.js";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

export const STICKY_NOTE_SETTING_KEY = "gmStickyNotes";
export const KEEP_AFTER_ARCHIVE_SETTING_KEY = "stickyNotesKeepAfterArchive";
export const DEFAULT_SESSION_JOURNAL_NAME = "GM Session Notes";

const STICKY_COLORS = [
  { id: "gold", label: "Antique Gold" },
  { id: "crimson", label: "PF2e Crimson" },
  { id: "blue", label: "Royal Blue" },
  { id: "purple", label: "Expert Purple" },
  { id: "rose", label: "Deep Rose" }
];

const MIN_WIDTH = 250;
const MAX_WIDTH = 680;
const MIN_HEIGHT = 185;
const MAX_HEIGHT = 680;

/* ------------------------------------------------------------------------- */
/* Date, Time & Formatting Helpers                                           */
/* ------------------------------------------------------------------------- */

function formatLocalDateIso(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatLocalTime(date = new Date()) {
  const h = String(date.getHours()).padStart(2, "0");
  const m = String(date.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

function buildContextStamp() {
  const time = formatLocalTime();
  const combat = game.combat;
  if (combat?.started && Number(combat.round) > 0) {
    const activeName = combat.combatant?.name ? ` · ${combat.combatant.name}` : "";
    return `[Rd ${combat.round}${activeName} · ${time}] `;
  }
  return `[${time}] `;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function formatNoteContentToJournalHtml(rawText, heading, sceneName = "", createdAt = null) {
  const stampDate = createdAt ? new Date(createdAt) : new Date();
  const timeStr = formatLocalTime(stampDate);
  const safeHeading = escapeHtml((heading || "Quick Note").trim());
  const safeScene = sceneName ? escapeHtml(sceneName) : "";

  const normalized = String(rawText || "").replace(/\r\n?/g, "\n").trim();
  const lines = normalized.split("\n");
  const htmlParts = [];

  let bulletBuffer = [];
  let paraBuffer = [];

  const flushParagraph = () => {
    if (paraBuffer.length === 0) return;
    htmlParts.push(`<p>${paraBuffer.map(l => escapeHtml(l)).join("<br>")}</p>`);
    paraBuffer = [];
  };

  const flushBullets = () => {
    if (bulletBuffer.length === 0) return;
    const items = bulletBuffer.map(item => `<li>${escapeHtml(item)}</li>`).join("");
    htmlParts.push(`<ul>${items}</ul>`);
    bulletBuffer = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushParagraph();
      flushBullets();
      continue;
    }
    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      flushParagraph();
      bulletBuffer.push(bulletMatch[1]);
    } else {
      flushBullets();
      paraBuffer.push(line);
    }
  }
  flushParagraph();
  flushBullets();

  const metaLine = safeScene
    ? `<p class="pf2e-sn-journal-meta"><em>Scene: ${safeScene}</em></p>`
    : "";

  return `<section class="pf2e-sn-journal-entry">
  <h3><span class="pf2e-sn-journal-time">${escapeHtml(timeStr)}</span> — ${safeHeading}</h3>
  ${metaLine}
  ${htmlParts.join("\n  ")}
</section>`;
}

function getDragPayload(event) {
  try {
    const editorImpl = foundry?.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
    if (typeof editorImpl?.getDragEventData === "function") {
      const data = editorImpl.getDragEventData(event);
      if (data && typeof data === "object" && Object.keys(data).length > 0) return data;
    }
  } catch { /* fallback below */ }
  try {
    const raw = event.dataTransfer?.getData("text/plain");
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return null;
}

async function resolveDroppedDocumentLink(data) {
  if (!data || typeof data !== "object") return null;

  let uuid = typeof data.uuid === "string" ? data.uuid.trim() : "";
  let doc = null;

  if (uuid) {
    try {
      doc = fromUuidSync(uuid);
    } catch { /* try async below */ }
    if (!doc || !doc.name) {
      try {
        doc = await fromUuid(uuid);
      } catch { /* ignore */ }
    }
  } else if (data.type && data.id) {
    const collections = {
      Actor: game.actors,
      Item: game.items,
      Scene: game.scenes,
      JournalEntry: game.journal,
      RollTable: game.tables,
      Macro: game.macros,
      Playlist: game.playlists
    };
    const found = collections[data.type]?.get?.(data.id) || null;
    if (found) {
      doc = found;
      uuid = found.uuid;
    }
  }

  if (!uuid) return null;
  const label = (doc?.name || data.name || uuid.split(".").pop() || "Link").replace(/[{}]/g, "");
  return `@UUID[${uuid}]{${label}}`;
}

/* ------------------------------------------------------------------------- */
/* Individual Floating Sticky Note Window (ApplicationV2, Frameless)         */
/* ------------------------------------------------------------------------- */

export class StickyNoteApp extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {string} noteId
   * @param {StickyNotesManager} manager
   * @param {object} [options]
   */
  constructor(noteId, manager, options = {}) {
    super({
      ...options,
      id: `pf2e-sticky-note-${noteId}`
    });
    this.noteId = noteId;
    this.manager = manager;

    this._saveTimer = null;
    this._isDragging = false;
    this._isResizing = false;
    this._dragOrigin = null;
    this._resizeOrigin = null;
    this._onPointerMoveBound = null;
    this._onPointerUpBound = null;
    this._onOutsidePopoverClick = null;
    this._popoverOpen = false;
    this._zIndex = manager.allocateZIndex();
  }

  static DEFAULT_OPTIONS = {
    tag: "div",
    classes: ["pf2e-gm-utility", "pf2e-sn-window"],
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
      template: `modules/${MODULE_ID}/templates/sticky-note.hbs`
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
    if (!game.user?.isGM) return this;
    if (typeof options === "boolean") options = { force: options };
    return super.render(options, _legacyOptions);
  }

  bringToFront() {
    this._zIndex = this.manager.allocateZIndex();
    if (this.element) {
      this.element.style.zIndex = String(this._zIndex);
    }
  }

  async _prepareContext() {
    const note = this.manager.getNote(this.noteId) || {
      id: this.noteId,
      title: "Quick Note",
      content: "",
      color: "gold",
      opacity: 95,
      collapsed: false,
      createdAt: Date.now()
    };
    const colorMeta = STICKY_COLORS.find(c => c.id === note.color) || STICKY_COLORS[0];

    return {
      note: {
        ...note,
        opacity: clamp(Number(note.opacity ?? 95), 40, 100),
        colorLabel: colorMeta.label,
        createdTimeLabel: formatLocalTime(new Date(note.createdAt || Date.now()))
      }
    };
  }

  _applyWindowGeometry(note) {
    const el = this.element;
    if (!el || !note) return;

    const maxLeft = Math.max(0, window.innerWidth - 100);
    const maxTop = Math.max(0, window.innerHeight - 40);
    const left = clamp(Number(note.left ?? 160), 0, maxLeft);
    const top = clamp(Number(note.top ?? 110), 0, maxTop);
    const width = clamp(Number(note.width ?? 295), MIN_WIDTH, MAX_WIDTH);
    const height = clamp(Number(note.height ?? 265), MIN_HEIGHT, MAX_HEIGHT);
    const opacity = clamp(Number(note.opacity ?? 95), 40, 100);

    el.style.position = "fixed";
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.style.width = `${width}px`;
    el.style.height = note.collapsed ? "auto" : `${height}px`;
    el.style.opacity = `${opacity / 100}`;
    el.style.zIndex = String(this._zIndex);
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const root = this.element;
    if (!root) return;

    const note = this.manager.getNote(this.noteId);
    if (!note) return;

    this._applyWindowGeometry(note);

    const card = root.querySelector(".pf2e-sn-card");
    const dragBar = root.querySelector(".pf2e-sn-header");
    const dragTitleLabel = root.querySelector(".pf2e-sn-drag-title");
    const titleInput = root.querySelector(".pf2e-sn-title-input");
    const textarea = root.querySelector(".pf2e-sn-textarea");
    const saveBadge = root.querySelector(".pf2e-sn-save-state");
    const opacitySlider = root.querySelector(".pf2e-sn-opacity-slider");
    const opacityLabel = root.querySelector(".pf2e-sn-opacity-val");
    const resizeHandle = root.querySelector(".pf2e-sn-resize-handle");
    const popoverEl = root.querySelector(".pf2e-sn-popover");

    const setSaveIndicator = (state) => {
      if (!saveBadge) return;
      if (state === "dirty") {
        saveBadge.textContent = "•";
        saveBadge.title = "Saving...";
        saveBadge.classList.add("is-dirty");
      } else {
        saveBadge.textContent = "✓";
        saveBadge.title = "Saved";
        saveBadge.classList.remove("is-dirty");
      }
    };

    const scheduleContentSave = () => {
      setSaveIndicator("dirty");
      clearTimeout(this._saveTimer);
      this._saveTimer = setTimeout(() => {
        this._saveTimer = null;
        this.syncEditsToMemory();
        this.manager.schedulePersist();
        setSaveIndicator("saved");
      }, 300);
    };

    // Bring sticky note to front on interaction
    root.addEventListener("pointerdown", () => this.bringToFront());

    // Spacious top bar dragging (anything outside header action buttons & color dot drags)
    dragBar?.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      if (e.target.closest("button, .pf2e-sn-popover")) return;
      this._startDrag(e);
    });

    // Double-click drag bar to collapse / expand instantly
    dragBar?.addEventListener("dblclick", (e) => {
      if (e.target.closest("button, .pf2e-sn-popover")) return;
      e.preventDefault();
      this._toggleCollapse(card);
    });

    // Resize grip (bottom-right corner)
    resizeHandle?.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      this._startResize(e);
    });

    // Title inline editing (lives cleanly on the note paper, keeping the top drag bar unobstructed)
    titleInput?.addEventListener("input", () => {
      if (dragTitleLabel) {
        dragTitleLabel.textContent = titleInput.value.trim() || "Quick Note";
      }
      scheduleContentSave();
    });
    titleInput?.addEventListener("blur", () => {
      this.syncEditsToMemory();
      this.manager.schedulePersist();
      setSaveIndicator("saved");
    });
    titleInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        textarea?.focus();
      }
    });

    // Body textarea auto-save
    textarea?.addEventListener("input", () => scheduleContentSave());
    textarea?.addEventListener("blur", () => {
      this.syncEditsToMemory();
      this.manager.schedulePersist();
      setSaveIndicator("saved");
    });

    // Drag-and-drop Foundry Documents onto note body -> @UUID[...]{Name}
    const dropTarget = root.querySelector(".pf2e-sn-body") || textarea;
    if (dropTarget && textarea) {
      dropTarget.addEventListener("dragover", (e) => {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
        card?.classList.add("is-dragover");
      });
      dropTarget.addEventListener("dragleave", (e) => {
        if (!dropTarget.contains(e.relatedTarget)) {
          card?.classList.remove("is-dragover");
        }
      });
      dropTarget.addEventListener("drop", async (e) => {
        card?.classList.remove("is-dragover");
        const payload = getDragPayload(e);
        if (!payload) return;
        e.preventDefault();
        e.stopPropagation();

        const link = await resolveDroppedDocumentLink(payload);
        if (!link) return;
        this._insertTextAtCursor(textarea, link, { addLeadingSpaceIfNeeded: true });
        this.syncEditsToMemory();
        this.manager.schedulePersist();
        setSaveIndicator("saved");
      });
    }

    // Per-note Opacity slider (instant on input, coalesced save on change)
    if (opacitySlider) {
      opacitySlider.addEventListener("input", (e) => {
        const pct = clamp(Number(e.target.value), 40, 100);
        root.style.opacity = `${pct / 100}`;
        if (opacityLabel) opacityLabel.textContent = `${pct}%`;
        opacitySlider.title = `Opacity: ${pct}%`;
      });
      opacitySlider.addEventListener("change", (e) => {
        const pct = clamp(Number(e.target.value), 40, 100);
        this.manager.updateNoteSync(this.noteId, { opacity: pct }, { defaultOpacity: pct });
      });
    }

    // Delegated button actions inside the sticky note card
    card?.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-sn-action]");
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();

      const action = btn.dataset.snAction;
      switch (action) {
        case "cycle-color": {
          const cur = this.manager.getNote(this.noteId)?.color || "gold";
          const idx = STICKY_COLORS.findIndex(c => c.id === cur);
          const next = STICKY_COLORS[(idx + 1) % STICKY_COLORS.length];
          card.dataset.color = next.id;
          btn.title = `Accent Color: ${next.label} (Click to cycle)`;
          this.manager.updateNoteSync(this.noteId, { color: next.id });
          break;
        }
        case "toggle-notes-menu": {
          this._toggleNotesPopover(popoverEl);
          break;
        }
        case "toggle-collapse": {
          this._toggleCollapse(card);
          break;
        }
        case "close-note": {
          this.syncEditsToMemory();
          await this.manager.requestDiscardOrClose(this.noteId);
          break;
        }
        case "insert-stamp": {
          if (!textarea) break;
          const stamp = buildContextStamp();
          this._insertTextAtCursor(textarea, stamp, { newlineIfAtEnd: true });
          this.syncEditsToMemory();
          this.manager.schedulePersist();
          setSaveIndicator("saved");
          break;
        }
        case "archive-journal": {
          this.syncEditsToMemory();
          const curNote = this.manager.getNote(this.noteId);
          if (!curNote || !String(curNote.content || "").trim()) {
            ui.notifications?.warn("Write a note first before sending it to a Journal.");
            textarea?.focus();
            break;
          }
          if (e.shiftKey) {
            await this.manager.archiveNoteToJournal(this.noteId, { instant: true });
          } else {
            await this.manager.openArchiveDialog(this.noteId);
          }
          break;
        }
      }
    });
  }

  _insertTextAtCursor(textarea, text, { newlineIfAtEnd = false, addLeadingSpaceIfNeeded = false } = {}) {
    if (!textarea) return;
    const val = textarea.value || "";
    const start = typeof textarea.selectionStart === "number" ? textarea.selectionStart : val.length;
    const end = typeof textarea.selectionEnd === "number" ? textarea.selectionEnd : val.length;

    let prefix = "";
    if (start > 0) {
      const prevChar = val[start - 1];
      if (newlineIfAtEnd && start === val.length && prevChar !== "\n") {
        prefix = "\n";
      } else if (addLeadingSpaceIfNeeded && !/\s/.test(prevChar)) {
        prefix = " ";
      }
    }

    const insertion = `${prefix}${text}`;
    textarea.value = val.slice(0, start) + insertion + val.slice(end);
    const nextPos = start + insertion.length;
    textarea.focus();
    textarea.setSelectionRange?.(nextPos, nextPos);
  }

  /**
   * Instant collapse / expand with zero server wait.
   */
  _toggleCollapse(card) {
    const note = this.manager.getNote(this.noteId);
    if (!note || !this.element) return;
    const nextCollapsed = !note.collapsed;
    card?.classList.toggle("is-collapsed", nextCollapsed);
    const icon = this.element.querySelector('[data-sn-action="toggle-collapse"] i');
    if (icon) {
      icon.className = nextCollapsed ? "fa-solid fa-chevron-down" : "fa-solid fa-minus";
    }
    const collapseBtn = this.element.querySelector('[data-sn-action="toggle-collapse"]');
    if (collapseBtn) {
      collapseBtn.title = nextCollapsed ? "Expand Sticky Note" : "Collapse Sticky Note";
    }
    const height = clamp(Number(note.height ?? 265), MIN_HEIGHT, MAX_HEIGHT);
    this.element.style.height = nextCollapsed ? "auto" : `${height}px`;
    this.manager.updateNoteSync(this.noteId, { collapsed: nextCollapsed });
  }

  _closeNotesPopover() {
    this._popoverOpen = false;
    const popoverEl = this.element?.querySelector(".pf2e-sn-popover");
    if (popoverEl) {
      popoverEl.classList.add("is-hidden");
      popoverEl.innerHTML = "";
    }
    if (this._onOutsidePopoverClick) {
      document.removeEventListener("pointerdown", this._onOutsidePopoverClick, true);
      this._onOutsidePopoverClick = null;
    }
  }

  _toggleNotesPopover(popoverEl) {
    if (!popoverEl) return;
    if (this._popoverOpen) {
      this._closeNotesPopover();
      return;
    }

    const notes = this.manager.getNotes();
    const rowsHtml = notes.map(n => {
      const isOpen = this.manager.isNoteOpen(n.id);
      const isCurrent = n.id === this.noteId;
      const snippet = String(n.content || "").trim().replace(/\s+/g, " ").slice(0, 40);
      return `
        <div class="pf2e-sn-pop-row ${isCurrent ? "is-current" : ""} ${isOpen ? "is-open" : ""}" data-pop-open="${escapeHtml(n.id)}">
          <span class="pf2e-sn-pop-dot" data-color="${escapeHtml(n.color || "gold")}"></span>
          <div class="pf2e-sn-pop-info">
            <span class="pf2e-sn-pop-title">${escapeHtml(n.title || "Quick Note")}</span>
            <span class="pf2e-sn-pop-sub">${escapeHtml(snippet || "(Empty)")}</span>
          </div>
          <span class="pf2e-sn-pop-badge">${isOpen ? (n.collapsed ? "Min" : "Open") : "Saved"}</span>
        </div>
      `;
    }).join("");

    popoverEl.innerHTML = `
      <div class="pf2e-sn-pop-header">
        <span>Sticky Notes (${notes.length})</span>
      </div>
      <div class="pf2e-sn-pop-list">${rowsHtml}</div>
      <div class="pf2e-sn-pop-footer">
        <button type="button" class="pf2e-sn-pop-btn" data-pop-cmd="new">
          <i class="fa-solid fa-plus"></i> New Note
        </button>
        <button type="button" class="pf2e-sn-pop-btn" data-pop-cmd="open-journal" title="Open Session Notes Journal">
          <i class="fa-solid fa-book-open"></i> Open Journal
        </button>
      </div>
    `;
    popoverEl.classList.remove("is-hidden");
    this._popoverOpen = true;

    popoverEl.onclick = async (ev) => {
      const row = ev.target.closest("[data-pop-open]");
      if (row) {
        ev.preventDefault();
        ev.stopPropagation();
        const targetId = row.dataset.popOpen;
        this._closeNotesPopover();
        await this.manager.openNote(targetId);
        return;
      }
      const cmdBtn = ev.target.closest("[data-pop-cmd]");
      if (!cmdBtn) return;
      ev.preventDefault();
      ev.stopPropagation();
      const cmd = cmdBtn.dataset.popCmd;
      this._closeNotesPopover();
      if (cmd === "new") {
        await this.manager.createNote({ anchorNoteId: this.noteId });
      } else if (cmd === "open-journal") {
        await this.manager.openTargetJournalSheet();
      }
    };

    this._onOutsidePopoverClick = (ev) => {
      if (!this.element?.contains(ev.target) || (!popoverEl.contains(ev.target) && !ev.target.closest('[data-sn-action="toggle-notes-menu"]'))) {
        this._closeNotesPopover();
      }
    };
    document.addEventListener("pointerdown", this._onOutsidePopoverClick, true);
  }

  /* ----------------------------------------------------------------------- */
  /* Drag & Resize Mechanics (Instant, Zero Transition Lag)                  */
  /* ----------------------------------------------------------------------- */

  _cleanupPointerHandlers() {
    if (this._onPointerMoveBound) {
      window.removeEventListener("pointermove", this._onPointerMoveBound);
      this._onPointerMoveBound = null;
    }
    if (this._onPointerUpBound) {
      window.removeEventListener("pointerup", this._onPointerUpBound);
      window.removeEventListener("pointercancel", this._onPointerUpBound);
      this._onPointerUpBound = null;
    }
    this._isDragging = false;
    this._isResizing = false;
    this.element?.classList.remove("is-dragging", "is-resizing");
  }

  _startDrag(e) {
    if (!this.element) return;
    this._cleanupPointerHandlers();
    this.bringToFront();

    const rect = this.element.getBoundingClientRect();
    this._isDragging = true;
    this._dragOrigin = {
      startX: e.clientX,
      startY: e.clientY,
      left: rect.left,
      top: rect.top
    };
    this.element.classList.add("is-dragging");

    this._onPointerMoveBound = (ev) => {
      if (!this._isDragging || !this.element) return;
      const dx = ev.clientX - this._dragOrigin.startX;
      const dy = ev.clientY - this._dragOrigin.startY;
      const maxLeft = Math.max(0, window.innerWidth - 100);
      const maxTop = Math.max(0, window.innerHeight - 36);
      const nextLeft = clamp(this._dragOrigin.left + dx, 0, maxLeft);
      const nextTop = clamp(this._dragOrigin.top + dy, 0, maxTop);
      this.element.style.left = `${Math.round(nextLeft)}px`;
      this.element.style.top = `${Math.round(nextTop)}px`;
    };

    this._onPointerUpBound = () => {
      if (!this._isDragging || !this.element) {
        this._cleanupPointerHandlers();
        return;
      }
      const rectFinal = this.element.getBoundingClientRect();
      const left = Math.round(rectFinal.left);
      const top = Math.round(rectFinal.top);
      this._cleanupPointerHandlers();
      this.manager.updateNoteSync(this.noteId, { left, top });
    };

    window.addEventListener("pointermove", this._onPointerMoveBound);
    window.addEventListener("pointerup", this._onPointerUpBound);
    window.addEventListener("pointercancel", this._onPointerUpBound);
  }

  _startResize(e) {
    if (!this.element) return;
    this._cleanupPointerHandlers();
    this.bringToFront();

    const rect = this.element.getBoundingClientRect();
    this._isResizing = true;
    this._resizeOrigin = {
      startX: e.clientX,
      startY: e.clientY,
      width: rect.width,
      height: rect.height
    };
    this.element.classList.add("is-resizing");

    this._onPointerMoveBound = (ev) => {
      if (!this._isResizing || !this.element) return;
      const dx = ev.clientX - this._resizeOrigin.startX;
      const dy = ev.clientY - this._resizeOrigin.startY;
      const nextW = clamp(Math.round(this._resizeOrigin.width + dx), MIN_WIDTH, MAX_WIDTH);
      const nextH = clamp(Math.round(this._resizeOrigin.height + dy), MIN_HEIGHT, MAX_HEIGHT);
      this.element.style.width = `${nextW}px`;
      this.element.style.height = `${nextH}px`;
    };

    this._onPointerUpBound = () => {
      if (!this._isResizing || !this.element) {
        this._cleanupPointerHandlers();
        return;
      }
      const rectFinal = this.element.getBoundingClientRect();
      const width = clamp(Math.round(rectFinal.width), MIN_WIDTH, MAX_WIDTH);
      const height = clamp(Math.round(rectFinal.height), MIN_HEIGHT, MAX_HEIGHT);
      this._cleanupPointerHandlers();
      this.manager.updateNoteSync(this.noteId, { width, height });
    };

    window.addEventListener("pointermove", this._onPointerMoveBound);
    window.addEventListener("pointerup", this._onPointerUpBound);
    window.addEventListener("pointercancel", this._onPointerUpBound);
  }

  /**
   * Synchronize live DOM inputs into the in-memory note record immediately (0ms, no await).
   */
  syncEditsToMemory() {
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    if (!this.element) return;

    const note = this.manager.getNote(this.noteId);
    if (!note) return;

    const titleEl = this.element.querySelector(".pf2e-sn-title-input");
    const textEl = this.element.querySelector(".pf2e-sn-textarea");
    const nextTitle = titleEl ? (titleEl.value.trim() || "Quick Note") : note.title;
    const nextContent = textEl ? textEl.value : note.content;

    if (nextTitle !== note.title || nextContent !== note.content) {
      note.title = nextTitle;
      note.content = nextContent;
      note.updatedAt = Date.now();
    }
  }

  /**
   * Close immediately with zero fade animation delay.
   */
  closeInstant() {
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    this._closeNotesPopover();
    this._cleanupPointerHandlers();
    if (this.rendered) {
      return this.close({ animate: false });
    }
    return Promise.resolve();
  }

  focusEditor() {
    const textEl = this.element?.querySelector(".pf2e-sn-textarea");
    if (textEl) {
      textEl.focus();
      const len = textEl.value.length;
      textEl.setSelectionRange?.(len, len);
    }
  }

  async _onClose(options) {
    this._closeNotesPopover();
    this._cleanupPointerHandlers();
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    this.manager._onAppClosed(this.noteId, this);
    return super._onClose?.(options);
  }
}

/* ------------------------------------------------------------------------- */
/* Sticky Notes Manager (Multi-Window Coordinator & Journal Archiver)        */
/* ------------------------------------------------------------------------- */

class StickyNotesManager {
  constructor() {
    /** @type {Map<string, StickyNoteApp>} */
    this._apps = new Map();
    this._storeCache = null;
    this._persistTimer = null;
    this._persistInFlight = false;
    this._persistQueued = false;
    this._nextZ = 72;
  }

  allocateZIndex() {
    this._nextZ += 1;
    // Keep all sticky notes cleanly below Foundry modal DialogV2s (z-index 100+)
    if (this._nextZ > 94) {
      const sorted = Array.from(this._apps.values()).sort((a, b) => a._zIndex - b._zIndex);
      let z = 72;
      for (const app of sorted) {
        app._zIndex = z++;
        if (app.element) app.element.style.zIndex = String(app._zIndex);
      }
      this._nextZ = z;
    }
    return this._nextZ;
  }

  _readStore() {
    if (this._storeCache) return this._storeCache;
    let raw = null;
    try {
      if (game?.settings?.settings?.has?.(`${MODULE_ID}.${STICKY_NOTE_SETTING_KEY}`)) {
        raw = game.settings.get(MODULE_ID, STICKY_NOTE_SETTING_KEY);
      }
    } catch { /* ignore early init */ }

    const normalized = {
      notes: Array.isArray(raw?.notes) ? foundry.utils.deepClone(raw.notes) : [],
      targetJournalId: typeof raw?.targetJournalId === "string" ? raw.targetJournalId : "",
      defaultOpacity: clamp(Number(raw?.defaultOpacity ?? 95), 40, 100)
    };
    this._storeCache = normalized;
    return normalized;
  }

  keepAfterArchiveEnabled() {
    try {
      if (!game?.settings?.settings?.has?.(`${MODULE_ID}.${KEEP_AFTER_ARCHIVE_SETTING_KEY}`)) return false;
      return Boolean(game.settings.get(MODULE_ID, KEEP_AFTER_ARCHIVE_SETTING_KEY));
    } catch {
      return false;
    }
  }

  /**
   * Coalesced non-blocking background persistence:
   * UI updates finish synchronously in 0ms, while consecutive state changes merge into one DB write.
   */
  schedulePersist({ immediate = false } = {}) {
    if (!game.user?.isGM) return;
    if (this._persistTimer) {
      clearTimeout(this._persistTimer);
      this._persistTimer = null;
    }
    if (immediate) {
      this._flushPersist();
      return;
    }
    this._persistTimer = setTimeout(() => {
      this._persistTimer = null;
      this._flushPersist();
    }, 150);
  }

  async _flushPersist() {
    if (!game.user?.isGM) return;
    if (this._persistInFlight) {
      this._persistQueued = true;
      return;
    }
    this._persistInFlight = true;
    try {
      const snapshot = foundry.utils.deepClone(this._readStore());
      await game.settings.set(MODULE_ID, STICKY_NOTE_SETTING_KEY, snapshot);
    } catch (err) {
      console.warn("PF2e Awesome GM Utilities | Failed to save GM sticky notes:", err);
    } finally {
      this._persistInFlight = false;
      if (this._persistQueued) {
        this._persistQueued = false;
        this._flushPersist();
      }
    }
  }

  getNotes() {
    return this._readStore().notes;
  }

  getNote(noteId) {
    return this._readStore().notes.find(n => n.id === noteId) || null;
  }

  isNoteOpen(noteId) {
    return Boolean(this._apps.get(noteId)?.rendered);
  }

  _onAppClosed(noteId, app) {
    if (this._apps.get(noteId) === app) {
      this._apps.delete(noteId);
    }
  }

  /**
   * Restore any sticky notes left open on screen (called once on `ready`, strictly GM-only).
   * Zero cost when no sticky notes are saved.
   */
  async restoreOpenNotes() {
    if (!game.user?.isGM) return;
    const store = this._readStore();
    const toRestore = store.notes.filter(n => n.open !== false);
    for (const n of toRestore) {
      await this._renderNoteApp(n.id, { focus: false });
    }
  }

  /**
   * Spawn a fresh independent sticky note immediately (used by left menu button, Shift+N, and macro).
   */
  async createNote({ title = "", color = "", anchorNoteId = null } = {}) {
    if (!game.user?.isGM) return null;

    const store = this._readStore();
    const anchor = (anchorNoteId && this.getNote(anchorNoteId))
      || [...store.notes].reverse().find(n => this.isNoteOpen(n.id))
      || store.notes[store.notes.length - 1]
      || null;

    const maxLeft = Math.max(16, window.innerWidth - 320);
    const maxTop = Math.max(16, window.innerHeight - 280);
    const baseLeft = anchor ? Number(anchor.left ?? 160) + 28 : 160;
    const baseTop = anchor ? Number(anchor.top ?? 110) + 28 : 110;

    const nextColor = color || STICKY_COLORS[store.notes.length % STICKY_COLORS.length].id;
    const combat = game.combat;
    const defaultTitle = (combat?.started && Number(combat.round) > 0)
      ? `Combat Note (Rd ${combat.round})`
      : "Quick Note";

    const now = Date.now();
    const newNote = {
      id: `sn-${foundry.utils.randomID(8)}`,
      title: title || defaultTitle,
      content: "",
      color: nextColor,
      left: clamp(baseLeft > maxLeft ? 120 : baseLeft, 16, maxLeft),
      top: clamp(baseTop > maxTop ? 90 : baseTop, 16, maxTop),
      width: 295,
      height: 265,
      opacity: store.defaultOpacity ?? 95,
      collapsed: false,
      open: true,
      createdAt: now,
      updatedAt: now
    };

    // Update in-memory store & open window IMMEDIATELY (0ms), persist in background
    store.notes.push(newNote);
    this.schedulePersist();
    await this._renderNoteApp(newNote.id, { focus: true });
    return newNote;
  }

  async _renderNoteApp(noteId, { focus = false } = {}) {
    if (!game.user?.isGM) return null;
    let app = this._apps.get(noteId);
    if (!app) {
      app = new StickyNoteApp(noteId, this);
      this._apps.set(noteId, app);
    }
    if (app.rendered) {
      app.bringToFront();
    } else {
      await app.render({ force: true });
    }
    if (focus) app.focusEditor();
    return app;
  }

  async openNote(noteId) {
    if (!game.user?.isGM) return null;
    const note = this.getNote(noteId);
    if (!note) return null;
    if (note.open === false) {
      note.open = true;
      this.schedulePersist();
    }
    return this._renderNoteApp(noteId, { focus: true });
  }

  /**
   * Synchronous in-memory note update + coalesced background persistence (0ms UI latency).
   */
  updateNoteSync(noteId, patch, storeMetaPatch = null) {
    if (!game.user?.isGM) return;
    const store = this._readStore();
    const target = store.notes.find(n => n.id === noteId);
    if (target) Object.assign(target, patch);
    if (storeMetaPatch) Object.assign(store, storeMetaPatch);
    this.schedulePersist();
  }

  /**
   * Close (`×`) button handler:
   * - If empty: instantly closes & removes the note with zero prompt and zero delay.
   * - If non-empty: offers Send to Journal / Discard / Cancel so nothing is lost accidentally.
   */
  async requestDiscardOrClose(noteId) {
    const note = this.getNote(noteId);
    if (!note) return;

    if (!String(note.content || "").trim()) {
      this.deleteNoteInstant(noteId);
      return;
    }

    const choice = await DialogV2.wait({
      classes: ["pf2e-gm-utility", "pf2e-sn-dialog"],
      window: { title: `Close Sticky Note — ${note.title || "Quick Note"}` },
      position: { width: 370 },
      content: `<p>What would you like to do with <strong>${escapeHtml(note.title || "this sticky note")}</strong>?</p>`,
      rejectClose: false,
      buttons: [
        {
          action: "archive",
          label: "Send to Journal",
          icon: "fa-solid fa-book-medical",
          default: true
        },
        {
          action: "discard",
          label: "Discard",
          icon: "fa-solid fa-trash-can"
        },
        {
          action: "cancel",
          label: "Cancel",
          icon: "fa-solid fa-xmark"
        }
      ]
    });

    if (choice === "discard") {
      this.deleteNoteInstant(noteId);
    } else if (choice === "archive") {
      await this.openArchiveDialog(noteId);
    }
  }

  /**
   * Instantly removes the sticky note window (no fade animation) and deletes it from storage.
   */
  deleteNoteInstant(noteId) {
    if (!game.user?.isGM) return;
    const app = this._apps.get(noteId);
    this._apps.delete(noteId);
    const store = this._readStore();
    store.notes = store.notes.filter(n => n.id !== noteId);
    if (app) app.closeInstant();
    this.schedulePersist({ immediate: true });
  }

  /**
   * Hide all currently rendered sticky notes without deleting them.
   */
  hideAllOpen() {
    for (const app of Array.from(this._apps.values())) {
      if (app.rendered) {
        app.syncEditsToMemory();
        app.closeInstant();
      }
    }
    this.schedulePersist({ immediate: true });
  }

  /* ----------------------------------------------------------------------- */
  /* Send to Journal (Auto-Managed "GM Session Notes" + Date Pages)          */
  /* ----------------------------------------------------------------------- */

  async _resolveOrCreateTargetJournal(preferredJournalId = "") {
    if (preferredJournalId) {
      const picked = game.journal?.get(preferredJournalId);
      if (picked) return picked;
    }

    const existing = game.journal?.find(j => j.flags?.[MODULE_ID]?.isStickyNotesJournal)
      || game.journal?.find(j => j.name === DEFAULT_SESSION_JOURNAL_NAME);
    if (existing) return existing;

    return JournalEntry.create({
      name: DEFAULT_SESSION_JOURNAL_NAME,
      ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
      flags: { [MODULE_ID]: { isStickyNotesJournal: true } }
    });
  }

  async openTargetJournalSheet() {
    if (!game.user?.isGM) return;
    const store = this._readStore();
    const journal = (store.targetJournalId && game.journal?.get(store.targetJournalId))
      || game.journal?.find(j => j.flags?.[MODULE_ID]?.isStickyNotesJournal)
      || game.journal?.find(j => j.name === DEFAULT_SESSION_JOURNAL_NAME);

    if (!journal) {
      ui.notifications?.info(`No "${DEFAULT_SESSION_JOURNAL_NAME}" journal exists yet—send a sticky note to create it automatically.`);
      return;
    }
    journal.sheet?.render(true);
  }

  async openArchiveDialog(noteId) {
    if (!game.user?.isGM) return;
    const note = this.getNote(noteId);
    if (!note) return;

    const store = this._readStore();
    const todayStr = formatLocalDateIso();
    const keepDefault = this.keepAfterArchiveEnabled();
    const autoExisting = game.journal?.find(j => j.flags?.[MODULE_ID]?.isStickyNotesJournal)
      || game.journal?.find(j => j.name === DEFAULT_SESSION_JOURNAL_NAME);

    const journals = Array.from(game.journal || []).sort((a, b) => a.name.localeCompare(b.name));
    const selectedId = (store.targetJournalId && game.journal?.get(store.targetJournalId))
      ? store.targetJournalId
      : (autoExisting?.id || "");

    const journalOptions = [
      `<option value="" ${selectedId === "" ? "selected" : ""}>${escapeHtml(DEFAULT_SESSION_JOURNAL_NAME)} (Auto-Create GM-Only)</option>`,
      ...journals.map(j =>
        `<option value="${escapeHtml(j.id)}" ${selectedId === j.id ? "selected" : ""}>${escapeHtml(j.name)}</option>`
      )
    ].join("");

    const content = `
      <div class="pf2e-sn-archive-form">
        <div class="pf2e-sn-form-group">
          <label for="pf2e-sn-journal-select">Target Journal</label>
          <select id="pf2e-sn-journal-select" name="journalId">${journalOptions}</select>
        </div>
        <div class="pf2e-sn-form-group">
          <label for="pf2e-sn-page-name">Date / Page Name</label>
          <input id="pf2e-sn-page-name" type="text" name="pageName" value="${escapeHtml(todayStr)}" placeholder="YYYY-MM-DD" />
          <span class="pf2e-sn-form-hint">Appends with a timestamp if this date page already exists, or creates a new page.</span>
        </div>
        <div class="pf2e-sn-form-group">
          <label for="pf2e-sn-entry-heading">Entry Heading</label>
          <input id="pf2e-sn-entry-heading" type="text" name="heading" value="${escapeHtml(note.title || "Quick Note")}" />
        </div>
        <label class="pf2e-sn-checkbox-row">
          <input type="checkbox" name="removeAfterArchive" ${!keepDefault ? "checked" : ""} />
          <span>Remove sticky note after sending</span>
        </label>
      </div>
    `;

    const result = await DialogV2.wait({
      classes: ["pf2e-gm-utility", "pf2e-sn-dialog"],
      window: { title: "Send Sticky Note to Journal", icon: "fa-solid fa-book-medical" },
      position: { width: 390 },
      content,
      rejectClose: false,
      buttons: [
        {
          action: "archive",
          label: "Send to Journal",
          icon: "fa-solid fa-book-medical",
          default: true,
          callback: (_event, _button, dialog) => {
            const root = dialog?.element || dialog;
            return {
              journalId: root?.querySelector?.('[name="journalId"]')?.value ?? "",
              pageName: root?.querySelector?.('[name="pageName"]')?.value?.trim() || todayStr,
              heading: root?.querySelector?.('[name="heading"]')?.value?.trim() || note.title || "Quick Note",
              removeAfterArchive: Boolean(root?.querySelector?.('[name="removeAfterArchive"]')?.checked)
            };
          }
        },
        {
          action: "cancel",
          label: "Cancel",
          icon: "fa-solid fa-xmark"
        }
      ]
    });

    if (!result || result === "cancel") return;
    await this.archiveNoteToJournal(noteId, result);
  }

  async archiveNoteToJournal(noteId, options = {}) {
    if (!game.user?.isGM) return false;
    const note = this.getNote(noteId);
    if (!note || !String(note.content || "").trim()) return false;

    const store = this._readStore();
    const journalId = options.instant ? store.targetJournalId : (options.journalId ?? store.targetJournalId);
    const pageName = (options.pageName || formatLocalDateIso()).trim() || formatLocalDateIso();
    const heading = (options.heading || note.title || "Quick Note").trim();
    const removeAfterArchive = options.instant
      ? !this.keepAfterArchiveEnabled()
      : Boolean(options.removeAfterArchive);

    try {
      const journal = await this._resolveOrCreateTargetJournal(journalId);
      if (!journal) {
        ui.notifications?.error("Could not resolve or create the target Journal.");
        return false;
      }

      const sceneName = canvas?.scene?.name || "";
      const entryHtml = formatNoteContentToJournalHtml(note.content, heading, sceneName, note.createdAt);

      const existingPage = journal.pages?.find(p => p.type === "text" && p.name === pageName);
      if (existingPage) {
        const prevContent = existingPage.text?.content || "";
        const separator = prevContent.trim() ? "\n<hr>\n" : "";
        await existingPage.update({ "text.content": `${prevContent}${separator}${entryHtml}` });
      } else {
        await journal.createEmbeddedDocuments("JournalEntryPage", [{
          name: pageName,
          type: "text",
          text: {
            content: entryHtml,
            format: CONST.JOURNAL_ENTRY_PAGE_FORMATS?.HTML ?? 1
          }
        }]);
      }

      store.targetJournalId = journal.id;

      if (removeAfterArchive) {
        // Instantly remove sticky note from screen & saved list
        this.deleteNoteInstant(noteId);
      } else {
        this.schedulePersist({ immediate: true });
      }

      ui.notifications?.info(`Archived "${heading}" to ${journal.name} (${pageName}).`);
      return true;
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed to archive sticky note:", err);
      ui.notifications?.error("Failed to send sticky note to Journal. Check console for details.");
      return false;
    }
  }
}

export const stickyNotesManager = new StickyNotesManager();
