/**
 * PF2e Awesome GM Utilities - Roll Prompter (ApplicationV2)
 *
 * Lightweight, PF2e-native multi-choice roll prompting & skill challenge tool for Foundry VTT v14:
 *  - Mix Skills, Custom Lore, Perception, Saving Throws, and Flat Checks with individual DCs & Secret flags
 *  - Sends a clean popup to targeted players over the module's existing socket (zero socketlib required)
 *  - Player popup displays each PC's live modifier from their sheet while hiding DCs by default
 *  - Executes PF2e's native rolling API (modifiers, Hero Points, Degree of Success, Blind GM rolls)
 *  - Live GM results tracker with GM Roll-for-PC support and whispered GM-only chat summary
 *  - Two-way Journal integration:
 *      1) Save prepared prompts into Journal pages (pinnable to maps) with 1-click "Send to Players"
 *      2) Subtle GM-only inline trigger next to PF2e `@Check` links in AP Journals to pull checks in 1 click
 *  - Zero idle overhead when disabled in Module Settings
 */

import { MODULE_ID, SOCKET_EVENT } from "../constants.js";
import { escapeHtml, resolveHtmlRoot } from "../utils.js";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

export const ROLL_PROMPTER_ENABLE_SETTING = "enableRollPrompter";
export const ROLL_PROMPTER_DEFAULT_PROMPT_SETTING = "rollPrompterDefaultPrompt";
export const ROLL_PROMPTER_JOURNAL_MODE_SETTING = "rollPrompterJournalClickMode";

const GM_TEMPLATE = `modules/${MODULE_ID}/templates/roll-prompter.hbs`;
const PLAYER_TEMPLATE = `modules/${MODULE_ID}/templates/roll-prompter-player.hbs`;

// Official PF2e Level-Based DCs (Levels 0-25)
const LEVEL_DCS = [
  14, 15, 16, 18, 19, 20, 22, 23, 24, 26,
  27, 28, 30, 31, 32, 34, 35, 36, 38, 39,
  40, 42, 44, 46, 48, 50
];

const SIMPLE_DCS = [
  { label: "Untrained Simple DC", dc: 10 },
  { label: "Trained Simple DC", dc: 15 },
  { label: "Expert Simple DC", dc: 20 },
  { label: "DC 25", dc: 25 },
  { label: "Master Simple DC", dc: 30 },
  { label: "DC 35", dc: 35 },
  { label: "Legendary Simple DC", dc: 40 }
];

const PF2E_SKILLS = [
  { slug: "acrobatics",   label: "Acrobatics" },
  { slug: "arcana",       label: "Arcana" },
  { slug: "athletics",    label: "Athletics" },
  { slug: "crafting",     label: "Crafting" },
  { slug: "deception",    label: "Deception" },
  { slug: "diplomacy",    label: "Diplomacy" },
  { slug: "intimidation", label: "Intimidation" },
  { slug: "medicine",     label: "Medicine" },
  { slug: "nature",       label: "Nature" },
  { slug: "occultism",    label: "Occultism" },
  { slug: "performance",  label: "Performance" },
  { slug: "religion",     label: "Religion" },
  { slug: "society",      label: "Society" },
  { slug: "stealth",      label: "Stealth" },
  { slug: "survival",     label: "Survival" },
  { slug: "thievery",     label: "Thievery" }
];

const PF2E_SAVES = [
  { slug: "fortitude", label: "Fortitude" },
  { slug: "reflex",    label: "Reflex" },
  { slug: "will",      label: "Will" }
];

const SKILL_SLUG_SET = new Set(PF2E_SKILLS.map((s) => s.slug));
const SAVE_SLUG_SET = new Set(PF2E_SAVES.map((s) => s.slug));

const SKILL_LABEL_MAP = new Map([
  ...PF2E_SKILLS.map((s) => [s.slug, s.label]),
  ...PF2E_SAVES.map((s) => [s.slug, s.label]),
  ["perception", "Perception"],
  ["flat", "Flat Check"]
]);

const DEGREE_META = {
  3: { label: "Crit Success", cls: "deg-crit-success" },
  2: { label: "Success",      cls: "deg-success" },
  1: { label: "Failure",      cls: "deg-failure" },
  0: { label: "Crit Failure", cls: "deg-crit-failure" }
};

export function isRollPrompterEnabled() {
  try {
    return Boolean(game.settings?.get(MODULE_ID, ROLL_PROMPTER_ENABLE_SETTING));
  } catch {
    return true;
  }
}

function getDefaultIncludePrompt() {
  try {
    return game.settings?.get(MODULE_ID, ROLL_PROMPTER_DEFAULT_PROMPT_SETTING) === "show";
  } catch {
    return false;
  }
}

function getJournalClickMode() {
  try {
    return game.settings?.get(MODULE_ID, ROLL_PROMPTER_JOURNAL_MODE_SETTING) === "paragraph"
      ? "paragraph"
      : "single";
  } catch {
    return "single";
  }
}

function getInlineJournalBtnTitle() {
  return getJournalClickMode() === "paragraph"
    ? "Load paragraph checks into Roll Prompter"
    : "Add check to Roll Prompter";
}

/* ------------------------------------------------------------------------- */
/* Runtime Stylesheet Fallback (Hot-Reload Friendly)                         */
/* ------------------------------------------------------------------------- */

let _stylesheetLoaded = false;

function ensureRollPrompterStylesheet() {
  if (_stylesheetLoaded || typeof document === "undefined") return;
  const href = `modules/${MODULE_ID}/styles/roll-prompter.css`;
  if (document.querySelector(`link[rel="stylesheet"][href*="${href}"]`)) {
    _stylesheetLoaded = true;
    return;
  }
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  document.head.appendChild(link);
  _stylesheetLoaded = true;
}

/* ------------------------------------------------------------------------- */
/* Pure Helpers: Slugs, DCs, Party Discovery, Degree Calculation             */
/* ------------------------------------------------------------------------- */

function slugifyLore(raw) {
  const clean = String(raw || "")
    .toLowerCase()
    .trim()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!clean) return "";
  return clean.endsWith("-lore") ? clean : `${clean}-lore`;
}

function formatLoreLabel(raw) {
  const clean = String(raw || "").trim();
  if (!clean) return "Lore";
  return /\blore$/i.test(clean) ? clean : `${clean} Lore`;
}

function titleCaseSlug(slug) {
  return String(slug || "")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function formatSignedMod(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return "+0";
  return n >= 0 ? `+${n}` : `${n}`;
}

function getActivePartyCharacters() {
  const nativeParty = game.actors?.party?.members;
  if (Array.isArray(nativeParty) && nativeParty.length > 0) {
    const pcs = nativeParty.filter((a) => a?.type === "character");
    if (pcs.length > 0) return pcs.sort((a, b) => a.name.localeCompare(b.name));
  }

  const partyFolder = (game.folders || []).find((f) =>
    f.type === "Actor" && /^(the\s+)?(party|pcs|player\s+characters)$/i.test(String(f.name || "").trim())
  );
  if (partyFolder) {
    const folderPcs = (game.actors || []).filter((a) => a.type === "character" && a.folder?.id === partyFolder.id);
    if (folderPcs.length > 0) return folderPcs.sort((a, b) => a.name.localeCompare(b.name));
  }

  return (game.actors || [])
    .filter((a) => a.type === "character" && a.hasPlayerOwner)
    .sort((a, b) => a.name.localeCompare(b.name));
}

function getAllWorldCharacters() {
  return (game.actors || [])
    .filter((a) => a?.type === "character")
    .sort((a, b) => a.name.localeCompare(b.name));
}

function getPartyLevelAndDc() {
  const pcs = getActivePartyCharacters();
  if (pcs.length === 0) return { level: 1, dc: LEVEL_DCS[1] };
  const levels = pcs.map((a) => Number(a.level ?? a.system?.details?.level?.value ?? 1)).filter((n) => Number.isFinite(n));
  const avg = levels.length ? Math.round(levels.reduce((s, v) => s + v, 0) / levels.length) : 1;
  const clamped = Math.max(0, Math.min(25, avg));
  return { level: clamped, dc: LEVEL_DCS[clamped] ?? 15 };
}

function computeDegreeFallback(total, dc, dieResult = null) {
  if (!Number.isFinite(total) || !Number.isFinite(dc)) return null;
  let deg;
  if (total >= dc + 10) deg = 3;
  else if (total >= dc) deg = 2;
  else if (total <= dc - 10) deg = 0;
  else deg = 1;
  if (dieResult === 20) deg = Math.min(3, deg + 1);
  else if (dieResult === 1) deg = Math.max(0, deg - 1);
  return deg;
}

function extractDieResult(roll) {
  try {
    const d20 = roll?.dice?.find?.((d) => d.faces === 20);
    const active = d20?.results?.find?.((r) => r.active !== false);
    if (active && Number.isFinite(active.result)) return active.result;
  } catch { /* ignore */ }
  return null;
}

function normalizeOptionForPayload(opt) {
  const rawType = String(opt?.type || opt?.slug || "perception").trim().toLowerCase();
  let kind = "skill";
  let slug = rawType;
  let label = "";

  if (rawType === "flat") {
    kind = "flat";
    slug = "flat";
    label = "Flat Check";
  } else if (rawType === "any-lore" || opt?.kind === "any-lore") {
    kind = "any-lore";
    slug = "any-lore";
    label = "Any Relevant Lore";
  } else if (rawType === "perception") {
    kind = "perception";
    slug = "perception";
    label = "Perception";
  } else if (SAVE_SLUG_SET.has(rawType)) {
    kind = "save";
    slug = rawType;
    label = SKILL_LABEL_MAP.get(rawType) || titleCaseSlug(rawType);
  } else if (rawType === "lore" || opt?.kind === "lore" || rawType.endsWith("-lore")) {
    kind = "lore";
    const rawLore = String(opt?.loreName || opt?.label || (rawType !== "lore" ? titleCaseSlug(rawType) : "")).trim();
    label = formatLoreLabel(rawLore || "Lore");
    slug = slugifyLore(label);
  } else if (SKILL_SLUG_SET.has(rawType)) {
    kind = "skill";
    slug = rawType;
    label = SKILL_LABEL_MAP.get(rawType) || titleCaseSlug(rawType);
  } else {
    kind = "lore";
    label = formatLoreLabel(opt?.loreName || opt?.label || titleCaseSlug(rawType));
    slug = slugifyLore(label);
  }

  const parsedDc = opt?.dc !== "" && opt?.dc != null && Number.isFinite(Number(opt.dc))
    ? Math.max(0, Math.round(Number(opt.dc)))
    : null;

  return {
    id: String(opt?.id || (foundry.utils?.randomID ? foundry.utils.randomID(6) : `o-${Date.now()}`)),
    kind,
    slug,
    label,
    dc: parsedDc,
    secret: Boolean(opt?.secret)
  };
}

/* ------------------------------------------------------------------------- */
/* Native PF2e Statistic Resolution & Execution                              */
/* ------------------------------------------------------------------------- */

function resolveActorOptionPreview(actor, opt) {
  if (!actor || !opt) return { modText: "", trained: true, note: "" };
  if (opt.kind === "flat") {
    return { modText: "d20", trained: true, note: "" };
  }
  if (opt.kind === "perception") {
    const stat = actor.perception ?? actor.getStatistic?.("perception");
    const mod = stat?.mod ?? actor.system?.perception?.mod ?? 0;
    return { modText: formatSignedMod(mod), trained: true, note: "" };
  }
  if (opt.kind === "save") {
    const stat = actor.saves?.[opt.slug] ?? actor.getStatistic?.(opt.slug);
    const mod = stat?.mod ?? 0;
    return { modText: formatSignedMod(mod), trained: true, note: "" };
  }
  if (opt.kind === "skill") {
    const stat = actor.skills?.[opt.slug] ?? actor.getStatistic?.(opt.slug);
    const mod = stat?.mod ?? 0;
    const rank = Number(stat?.rank ?? 0);
    return { modText: formatSignedMod(mod), trained: rank > 0, note: rank === 0 ? "Untrained" : "" };
  }
  if (opt.kind === "lore") {
    const loreStat = findMatchingLoreStatistic(actor, opt);
    if (loreStat) {
      return { modText: formatSignedMod(loreStat.mod ?? 0), trained: true, note: "" };
    }
    const intMod = Number(actor.abilities?.int?.mod ?? actor.system?.abilities?.int?.mod ?? 0);
    return { modText: formatSignedMod(intMod), trained: false, note: "Untrained" };
  }
  return { modText: "", trained: true, note: "" };
}

function getActorLoreList(actor) {
  if (!actor?.skills) return [];
  const out = [];
  for (const [key, stat] of Object.entries(actor.skills)) {
    if (!stat?.lore) continue;
    const slug = String(stat.slug || key || "").trim();
    const label = String(stat.label || titleCaseSlug(slug)).trim();
    const mod = Number(stat.mod ?? 0);
    out.push({ slug, label, mod, modText: formatSignedMod(mod) });
  }
  out.sort((a, b) => (b.mod - a.mod) || a.label.localeCompare(b.label));
  return out;
}

function findMatchingLoreStatistic(actor, opt) {
  if (!actor?.skills) return null;
  if (opt.slug && actor.skills[opt.slug]) return actor.skills[opt.slug];

  const targetNorm = String(opt.label || "").toLowerCase().replace(/\s+/g, " ").trim();
  const targetShort = targetNorm.replace(/\s+lore$/, "").trim();
  for (const stat of Object.values(actor.skills)) {
    if (!stat?.lore) continue;
    const sLabel = String(stat.label || "").toLowerCase().replace(/\s+/g, " ").trim();
    const sShort = sLabel.replace(/\s+lore$/, "").trim();
    if (sLabel === targetNorm || (targetShort && sShort === targetShort)) {
      return stat;
    }
  }
  return null;
}

async function executePf2eOptionRoll(actor, opt, { showDc = false, event = null } = {}) {
  if (!actor || !opt) return null;

  const rollMode = opt.secret
    ? (CONST.DICE_ROLL_MODES?.BLIND ?? "blindroll")
    : (game.settings?.get?.("core", "rollMode") ?? CONST.DICE_ROLL_MODES?.PUBLIC ?? "publicroll");

  const dcObj = opt.dc != null ? { value: opt.dc, visible: Boolean(showDc) } : undefined;
  const traits = opt.secret ? ["secret"] : [];
  const baseArgs = {
    event: event || undefined,
    dc: dcObj,
    traits,
    rollMode
  };

  let roll = null;

  try {
    if (opt.kind === "perception") {
      const stat = actor.perception ?? actor.getStatistic?.("perception");
      if (stat?.roll) roll = await stat.roll(baseArgs);
    } else if (opt.kind === "save") {
      const stat = actor.saves?.[opt.slug] ?? actor.getStatistic?.(opt.slug);
      if (stat?.roll) roll = await stat.roll(baseArgs);
    } else if (opt.kind === "skill") {
      const stat = actor.skills?.[opt.slug] ?? actor.getStatistic?.(opt.slug);
      if (stat?.roll) roll = await stat.roll(baseArgs);
    } else if (opt.kind === "lore") {
      const loreStat = findMatchingLoreStatistic(actor, opt);
      if (loreStat?.roll) {
        roll = await loreStat.roll(baseArgs);
      } else if (game.pf2e?.Check?.roll && game.pf2e?.CheckModifier && game.pf2e?.Modifier) {
        const intMod = Number(actor.abilities?.int?.mod ?? actor.system?.abilities?.int?.mod ?? 0);
        const mod = new game.pf2e.Modifier({ slug: "int", label: "INT", modifier: intMod, type: "ability" });
        const checkMod = new game.pf2e.CheckModifier(`${opt.label} (Untrained)`, { modifiers: [mod] });
        roll = await game.pf2e.Check.roll(checkMod, {
          actor,
          type: "skill-check",
          dc: dcObj,
          traits,
          rollMode
        }, event || null);
      } else {
        const intMod = Number(actor.abilities?.int?.mod ?? actor.system?.abilities?.int?.mod ?? 0);
        roll = await new Roll("1d20 + @mod", { mod: intMod }).evaluate();
        await roll.toMessage({
          speaker: ChatMessage.getSpeaker({ actor }),
          flavor: `${opt.label} (Untrained)`
        }, { rollMode });
      }
    } else if (opt.kind === "flat") {
      const flatStat = actor.getStatistic?.("flat");
      if (flatStat?.roll) {
        roll = await flatStat.roll(baseArgs);
      } else if (game.pf2e?.Check?.roll && game.pf2e?.CheckModifier) {
        const checkMod = new game.pf2e.CheckModifier("Flat Check", { modifiers: [] });
        roll = await game.pf2e.Check.roll(checkMod, {
          actor,
          type: "flat-check",
          dc: dcObj,
          traits,
          rollMode
        }, event || null);
      } else {
        roll = await new Roll("1d20").evaluate();
        await roll.toMessage({
          speaker: ChatMessage.getSpeaker({ actor }),
          flavor: "Flat Check"
        }, { rollMode });
      }
    }
  } catch (err) {
    console.error("PF2e Awesome GM Utilities | Roll Prompter failed executing roll:", err);
    ui.notifications?.error(`Could not roll ${opt.label} for ${actor.name}.`);
    return null;
  }

  // User canceled the PF2e roll dialog -> do not record a result or close their popup
  if (!roll) return null;

  const total = Number(roll.total);
  const degree = Number.isInteger(roll.degreeOfSuccess)
    ? roll.degreeOfSuccess
    : computeDegreeFallback(total, opt.dc, extractDieResult(roll));

  return {
    total: Number.isFinite(total) ? total : null,
    degree: Number.isInteger(degree) ? degree : null
  };
}

/* ------------------------------------------------------------------------- */
/* Whispered GM-Only Summary Chat Card                                       */
/* ------------------------------------------------------------------------- */

async function postGmSummaryChatCard(session) {
  if (!game.user?.isGM || !session) return;

  const title = escapeHtml(session.title || "Roll Prompt Summary");
  const rowsHtml = session.targets.map((t) => {
    const res = session.results.get(t.actorId);
    if (!res) {
      return `
        <div class="pf2e-rp-sum-row is-waiting">
          <span class="pf2e-rp-sum-name">${escapeHtml(t.actorName)}</span>
          <span class="pf2e-rp-sum-val">No roll</span>
        </div>
      `;
    }
    const deg = res.degree != null ? DEGREE_META[res.degree] : null;
    const degHtml = deg ? `<span class="pf2e-rp-sum-deg ${deg.cls}">${deg.label}</span>` : "";
    const dcText = res.dc != null ? ` vs DC ${res.dc}` : "";
    const secretTag = res.secret ? " (Secret)" : "";
    return `
      <div class="pf2e-rp-sum-row">
        <span class="pf2e-rp-sum-name">${escapeHtml(t.actorName)}</span>
        <span class="pf2e-rp-sum-detail">${escapeHtml(res.optionLabel)}${secretTag}: <strong>${res.total ?? "—"}</strong>${dcText}</span>
        ${degHtml}
      </div>
    `;
  }).join("");

  const content = `
    <div class="pf2e-rp-summary-card">
      <div class="pf2e-rp-summary-head">
        <strong>${title}</strong>
        <span>GM Summary</span>
      </div>
      <div class="pf2e-rp-summary-body">${rowsHtml}</div>
    </div>
  `;

  await ChatMessage.create({
    user: game.user.id,
    speaker: { alias: "PF2e Roll Prompter" },
    whisper: ChatMessage.getWhisperRecipients("GM"),
    content
  });
}

/* ------------------------------------------------------------------------- */
/* PlayerRollPromptApp (Clean Popup Received by Targeted Players)            */
/* ------------------------------------------------------------------------- */

class PlayerRollPromptApp extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(promptPayload, ownedActors) {
    super({});
    this._prompt = promptPayload;
    this._actors = ownedActors;
    this._selectedActorId = ownedActors[0]?.id || "";
    this._rolledActorIds = new Set();
    this._rollCounts = new Map();
    this._rolling = false;
  }

  static DEFAULT_OPTIONS = {
    id: "pf2e-roll-prompt-player",
    tag: "div",
    classes: ["pf2e-gm-utility", "pf2e-rp-player-window"],
    window: {
      frame: true,
      title: "PF2E_AWESOME_GM.RollPrompter.PlayerTitle",
      icon: "fa-solid fa-dice-d20",
      resizable: true,
      minimizable: false
    },
    position: {
      width: 420,
      height: "auto"
    }
  };

  static PARTS = {
    main: {
      template: PLAYER_TEMPLATE
    }
  };

  render(options = {}, _legacyOptions = {}) {
    if (typeof options === "boolean") options = { force: options };
    ensureRollPrompterStylesheet();
    return super.render(options, _legacyOptions);
  }

  get promptId() {
    return this._prompt?.promptId || "";
  }

  async _prepareContext(_options) {
    const actor = this._actors.find((a) => a.id === this._selectedActorId) || this._actors[0] || null;
    if (actor) this._selectedActorId = actor.id;

    const actorLores = getActorLoreList(actor);
    const options = (this._prompt.options || []).map((opt) => {
      const isAnyLore = opt.kind === "any-lore";
      const preview = isAnyLore ? { modText: "", trained: true, note: "" } : resolveActorOptionPreview(actor, opt);
      return {
        ...opt,
        isAnyLore,
        loreChoices: isAnyLore ? actorLores : [],
        hasLoreChoices: isAnyLore && actorLores.length > 0,
        modText: preview.modText,
        untrainedNote: preview.note,
        showDcBadge: Boolean(this._prompt.showDc && opt.dc != null)
      };
    });

    const actors = this._actors.map((a) => ({
      id: a.id,
      name: a.name,
      selected: a.id === this._selectedActorId,
      alreadyRolled: this._rolledActorIds.has(a.id)
    }));

    const activeRollCount = actor ? (this._rollCounts.get(actor.id) || 0) : 0;

    return {
      title: this._prompt.title || "Skill Check Prompt",
      description: this._prompt.description || "",
      hasDescription: Boolean(this._prompt.description),
      actors,
      hasMultipleActors: actors.length > 1,
      activeActorName: actor?.name || "",
      activeActorRolled: activeRollCount > 0,
      rolledBadgeLabel: activeRollCount > 1 ? `Rolled (${activeRollCount})` : "Rolled",
      allowMultiple: Boolean(this._prompt.allowMultiple),
      options,
      rolling: this._rolling
    };
  }

  _onRender(_context, _options) {
    const root = this.element;
    if (!root) return;

    root.querySelector("#rp-player-actor")?.addEventListener("change", (ev) => {
      this._selectedActorId = ev.currentTarget.value;
      this.render({ force: false });
    });

    for (const btn of root.querySelectorAll("[data-rp-opt-id]")) {
      btn.addEventListener("click", async (ev) => {
        if (this._rolling) return;
        const optId = btn.dataset.rpOptId;
        const opt = (this._prompt.options || []).find((o) => o.id === optId);
        const actor = this._actors.find((a) => a.id === this._selectedActorId) || this._actors[0];
        if (!opt || !actor) return;

        let rollOpt = opt;
        if (opt.kind === "any-lore") {
          const loreRow = btn.closest(".rp-player-lore-row");
          const chosenSlug = loreRow?.querySelector(".rp-player-lore-sel")?.value || "";
          const chosenLore = getActorLoreList(actor).find((l) => l.slug === chosenSlug);
          if (!chosenLore) return;
          rollOpt = {
            ...opt,
            kind: "lore",
            slug: chosenLore.slug,
            label: chosenLore.label
          };
        }

        this._rolling = true;
        let shouldRerender = false;
        let shouldClose = false;
        try {
          const outcome = await executePf2eOptionRoll(actor, rollOpt, {
            showDc: Boolean(this._prompt.showDc),
            event: ev
          });
          if (!outcome) return; // Canceled in dialog

          this._rolledActorIds.add(actor.id);
          this._rollCounts.set(actor.id, (this._rollCounts.get(actor.id) || 0) + 1);

          // Report outcome back to GM via module socket
          game.socket?.emit(SOCKET_EVENT, {
            type: "rollPrompterResult",
            promptId: this._prompt.promptId,
            actorId: actor.id,
            actorName: actor.name,
            userId: game.user.id,
            optionId: rollOpt.id,
            optionLabel: rollOpt.label,
            dc: rollOpt.dc,
            secret: rollOpt.secret,
            total: outcome.total,
            degree: outcome.degree
          });

          if (!this._prompt.allowMultiple) {
            const nextUnrolled = this._actors.find((a) => !this._rolledActorIds.has(a.id));
            if (nextUnrolled) {
              this._selectedActorId = nextUnrolled.id;
              shouldRerender = true;
            } else {
              shouldClose = true;
            }
          } else {
            shouldRerender = true;
          }
        } finally {
          this._rolling = false;
        }

        if (shouldClose) {
          await this.close();
        } else if (shouldRerender) {
          await this.render({ force: false });
        }
      });
    }
  }
}

/* ------------------------------------------------------------------------- */
/* RollPrompterApp (GM Builder, Active Tracker & Journal Integration)        */
/* ------------------------------------------------------------------------- */

export class RollPrompterApp extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(options = {}) {
    super(options);

    const { dc: partyDc } = getPartyLevelAndDc();
    this._includePrompt = getDefaultIncludePrompt();
    this._title = "";
    this._description = "";
    this._options = [
      this._createDraftOption("perception", partyDc, false)
    ];
    this._selectedOptionId = this._options[0].id;
    this._isPristineDefault = true;

    this._showAllPcs = false;
    this._selectedActorIds = new Set();
    this._targetsInitialized = false;

    this._showDc = false;
    this._allowMultiple = false;
    this._autoSummary = true;

    // Live active prompt session
    this._activeSession = null;
  }

  static DEFAULT_OPTIONS = {
    id: "pf2e-roll-prompter",
    tag: "div",
    classes: ["pf2e-gm-utility", "pf2e-rp-gm-window"],
    window: {
      frame: true,
      title: "PF2E_AWESOME_GM.RollPrompter.Title",
      icon: "fa-solid fa-dice-d20",
      resizable: true,
      minimizable: true
    },
    position: {
      width: 640,
      height: 620
    }
  };

  static PARTS = {
    main: {
      template: GM_TEMPLATE
    }
  };

  _createDraftOption(type = "perception", dc = null, secret = false, loreName = "") {
    return {
      id: foundry.utils?.randomID ? foundry.utils.randomID(6) : `o-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      type,
      loreName,
      dc: dc != null && dc !== "" ? Number(dc) : "",
      secret: Boolean(secret)
    };
  }

  render(options = {}, _legacyOptions = {}) {
    if (!game.user?.isGM) return this;
    if (typeof options === "boolean") options = { force: options };
    ensureRollPrompterStylesheet();
    return super.render(options, _legacyOptions);
  }

  async toggle() {
    if (!game.user?.isGM) return;
    if (this.rendered) await this.close();
    else await this.open();
  }

  async open() {
    if (!game.user?.isGM) return;
    if (!isRollPrompterEnabled()) {
      ui.notifications?.warn("Roll Prompter is disabled in Module Settings.");
      return;
    }
    _activeGmApp = this;
    if (!this._targetsInitialized) {
      this._selectDefaultPartyTargets();
    }
    await this.render({ force: true });
  }

  _selectDefaultPartyTargets() {
    this._selectedActorIds.clear();
    for (const pc of getActivePartyCharacters()) {
      this._selectedActorIds.add(pc.id);
    }
    this._targetsInitialized = true;
  }

  /**
   * Loads a pre-saved or AP-extracted prompt into the builder (and optionally sends immediately).
   */
  async loadPromptData(data, { sendImmediately = false } = {}) {
    if (!game.user?.isGM) return;
    _activeGmApp = this;
    this._title = String(data?.title || "");
    this._description = String(data?.description || "");
    this._includePrompt = typeof data?.includePrompt === "boolean"
      ? data.includePrompt
      : Boolean(this._title || this._description);
    this._showDc = Boolean(data?.showDc);
    this._allowMultiple = Boolean(data?.allowMultiple);

    const incoming = Array.isArray(data?.options) && data.options.length > 0 ? data.options : [];
    if (incoming.length > 0) {
      this._options = incoming.map((o) => {
        const norm = normalizeOptionForPayload(o);
        return this._createDraftOption(
          norm.kind === "lore" ? "lore" : (norm.kind === "any-lore" ? "any-lore" : norm.slug),
          norm.dc,
          norm.secret,
          norm.kind === "lore" ? norm.label : ""
        );
      });
      this._selectedOptionId = this._options[0]?.id || "";
      this._isPristineDefault = false;
    }

    if (!this._targetsInitialized || this._selectedActorIds.size === 0) {
      this._selectDefaultPartyTargets();
    }

    if (sendImmediately) {
      await this.sendCurrentPrompt();
    }
    await this.render({ force: true });
  }

  /**
   * Appends a single check from an AP journal without overwriting previously added checks.
   * Replaces the untouched starter row if no checks have been edited or added yet.
   */
  async addOptionFromJournal(opt) {
    if (!game.user?.isGM || !opt) return;
    _activeGmApp = this;

    const norm = normalizeOptionForPayload(opt);
    const nextType = norm.kind === "lore" ? "lore" : (norm.kind === "any-lore" ? "any-lore" : norm.slug);
    const nextLore = norm.kind === "lore" ? norm.label : "";
    const nextDc = norm.dc != null && norm.dc !== "" ? Number(norm.dc) : "";
    const nextSecret = Boolean(norm.secret);

    if (this._isPristineDefault) {
      this._includePrompt = getDefaultIncludePrompt();
      this._title = "";
      this._description = "";
      const draft = this._createDraftOption(nextType, nextDc, nextSecret, nextLore);
      this._options = [draft];
      this._selectedOptionId = draft.id;
      this._isPristineDefault = false;
    } else {
      const existing = this._options.find((o) =>
        o.type === nextType
        && String(o.loreName || "").trim().toLowerCase() === String(nextLore || "").trim().toLowerCase()
        && String(o.dc ?? "") === String(nextDc ?? "")
        && Boolean(o.secret) === nextSecret
      );
      if (existing) {
        this._selectedOptionId = existing.id;
      } else {
        const draft = this._createDraftOption(nextType, nextDc, nextSecret, nextLore);
        this._options.push(draft);
        this._selectedOptionId = draft.id;
      }
    }

    if (!this._targetsInitialized || this._selectedActorIds.size === 0) {
      this._selectDefaultPartyTargets();
    }
    await this.render({ force: true });
  }

  /* ----------------------------------------------------------------------- */
  /* Sending Prompt & Receiving Results                                      */
  /* ----------------------------------------------------------------------- */

  _buildCurrentPromptPayload() {
    const cleanOptions = this._options.map((o) => normalizeOptionForPayload(o));
    const targetActors = Array.from(this._selectedActorIds)
      .map((id) => game.actors?.get(id))
      .filter((a) => a?.type === "character");

    const playerTitle = this._includePrompt ? (this._title.trim() || "Skill Check") : "Skill Check";
    const playerDesc = this._includePrompt ? this._description.trim() : "";

    return {
      promptId: foundry.utils?.randomID ? foundry.utils.randomID(10) : `rp-${Date.now()}`,
      includePrompt: this._includePrompt,
      rawTitle: this._title.trim(),
      rawDescription: this._description.trim(),
      title: playerTitle,
      description: playerDesc,
      options: cleanOptions,
      targetActors,
      targetActorIds: targetActors.map((a) => a.id),
      showDc: this._showDc,
      allowMultiple: this._allowMultiple,
      senderUserId: game.user.id
    };
  }

  async sendCurrentPrompt() {
    const built = this._buildCurrentPromptPayload();
    if (built.options.length === 0) {
      ui.notifications?.warn("Add at least one check option first.");
      return;
    }
    if (built.targetActorIds.length === 0) {
      ui.notifications?.warn("Select at least one target character.");
      return;
    }

    // Close any prior player prompt cleanly
    if (this._activeSession?.promptId) {
      game.socket?.emit(SOCKET_EVENT, {
        type: "rollPrompterClose",
        promptId: this._activeSession.promptId
      });
    }

    this._activeSession = {
      promptId: built.promptId,
      title: built.title,
      description: built.description,
      options: built.options,
      showDc: built.showDc,
      allowMultiple: built.allowMultiple,
      targets: built.targetActors.map((a) => ({ actorId: a.id, actorName: a.name })),
      results: new Map(), // actorId -> result
      summaryPosted: false
    };

    const socketPayload = {
      type: "rollPrompterPush",
      promptId: built.promptId,
      title: built.title,
      description: built.description,
      options: built.options,
      targetActorIds: built.targetActorIds,
      showDc: built.showDc,
      allowMultiple: built.allowMultiple,
      senderUserId: game.user.id
    };
    game.socket?.emit(SOCKET_EVENT, socketPayload);

    ui.notifications?.info(`Sent "${built.title}" to ${built.targetActors.length} character(s).`);
    if (this.rendered) await this.render({ force: false });
  }

  async handleIncomingResult(msg) {
    if (!this._activeSession || msg?.promptId !== this._activeSession.promptId) return;
    if (!msg.actorId) return;

    this._activeSession.results.set(msg.actorId, {
      actorId: msg.actorId,
      actorName: msg.actorName || game.actors?.get(msg.actorId)?.name || "PC",
      optionId: msg.optionId || "",
      optionLabel: msg.optionLabel || "Check",
      dc: msg.dc ?? null,
      secret: Boolean(msg.secret),
      total: msg.total ?? null,
      degree: Number.isInteger(msg.degree) ? msg.degree : null
    });

    if (this._autoSummary && !this._activeSession.summaryPosted) {
      const allRolled = this._activeSession.targets.every((t) => this._activeSession.results.has(t.actorId));
      if (allRolled) {
        this._activeSession.summaryPosted = true;
        await postGmSummaryChatCard(this._activeSession);
      }
    }

    if (this.rendered) await this.render({ force: false });
  }

  async rollForTargetActor(actorId, optionChoice, event = null) {
    if (!this._activeSession) return;
    const actor = game.actors?.get(actorId);
    if (!actor) return;

    const rawChoice = String(optionChoice || "");
    const [optId, loreSlug] = rawChoice.split("::");
    const baseOpt = this._activeSession.options.find((o) => o.id === optId) || this._activeSession.options[0];
    if (!baseOpt) return;

    let opt = baseOpt;
    if (baseOpt.kind === "any-lore") {
      const lores = getActorLoreList(actor);
      const picked = (loreSlug && lores.find((l) => l.slug === loreSlug)) || lores[0] || null;
      opt = picked
        ? { ...baseOpt, kind: "lore", slug: picked.slug, label: picked.label }
        : { ...baseOpt, kind: "lore", slug: "lore", label: "Lore" };
    }

    const outcome = await executePf2eOptionRoll(actor, opt, {
      showDc: this._activeSession.showDc,
      event
    });
    if (!outcome) return;

    await this.handleIncomingResult({
      promptId: this._activeSession.promptId,
      actorId: actor.id,
      actorName: actor.name,
      optionId: opt.id,
      optionLabel: opt.label,
      dc: opt.dc,
      secret: opt.secret,
      total: outcome.total,
      degree: outcome.degree
    });
  }

  resendToTargetActor(actorId) {
    if (!this._activeSession || !actorId) return;
    const s = this._activeSession;
    const target = s.targets.find((t) => t.actorId === actorId);
    if (!target) return;

    game.socket?.emit(SOCKET_EVENT, {
      type: "rollPrompterPush",
      promptId: s.promptId,
      title: s.title,
      description: s.description,
      options: s.options,
      targetActorIds: [actorId],
      showDc: s.showDc,
      allowMultiple: s.allowMultiple,
      senderUserId: game.user.id
    });
    ui.notifications?.info(`Resent prompt to ${target.actorName}.`);
  }

  closeActiveSessionForPlayers() {
    if (!this._activeSession) return;
    game.socket?.emit(SOCKET_EVENT, {
      type: "rollPrompterClose",
      promptId: this._activeSession.promptId
    });
    this._activeSession = null;
    if (this.rendered) this.render({ force: false });
  }

  /* ----------------------------------------------------------------------- */
  /* Save Prepared Prompt to Journal Page (Pinnable to Maps)                 */
  /* ----------------------------------------------------------------------- */

  async openSaveToJournalDialog() {
    const built = this._buildCurrentPromptPayload();
    if (built.options.length === 0) {
      ui.notifications?.warn("Add at least one check option before saving.");
      return;
    }

    const journals = Array.from(game.journal?.values?.() || [])
      .sort((a, b) => a.name.localeCompare(b.name));

    const journalOpts = [
      `<option value="__new__">+ New Journal...</option>`,
      ...journals.map((j) => `<option value="${escapeHtml(j.id)}">${escapeHtml(j.name)}</option>`)
    ].join("");

    const cardTitle = built.rawTitle || built.title;
    const defaultPageName = cardTitle || "Skill Challenge";
    const content = `
      <div class="rp-dialog-form">
        <label class="rp-dialog-field">
          <span>Target Journal</span>
          <select name="journalId" class="rp-input">${journalOpts}</select>
        </label>
        <label class="rp-dialog-field rp-new-j-wrap">
          <span>New Journal Name</span>
          <input type="text" name="newJournalName" class="rp-input" value="Skill Challenges" placeholder="Journal name..." />
        </label>
        <label class="rp-dialog-field">
          <span>Page Title</span>
          <input type="text" name="pageName" class="rp-input" value="${escapeHtml(defaultPageName)}" placeholder="Page title..." />
        </label>
        <p class="rp-dialog-hint">Saves a GM-only challenge card with a 1-click "Send to Players" link. Drag the Journal onto any Scene as a map pin.</p>
      </div>
    `;

    const result = await DialogV2.wait({
      window: { title: "Save Roll Prompt to Journal" },
      classes: ["pf2e-gm-utility", "pf2e-rp-dialog"],
      content,
      render: (_ev, dlg) => {
        const root = dlg?.element;
        const sel = root?.querySelector('select[name="journalId"]');
        const newWrap = root?.querySelector(".rp-new-j-wrap");
        if (sel && newWrap) {
          const sync = () => { newWrap.style.display = sel.value === "__new__" ? "" : "none"; };
          sel.addEventListener("change", sync);
          sync();
        }
      },
      buttons: [
        {
          action: "save",
          label: "Save to Journal",
          default: true,
          callback: (_ev, button, dlg) => {
            const root = button?.form || dlg?.element;
            return {
              action: "save",
              journalId: root?.querySelector('select[name="journalId"]')?.value || "__new__",
              newJournalName: root?.querySelector('input[name="newJournalName"]')?.value?.trim() || "Skill Challenges",
              pageName: root?.querySelector('input[name="pageName"]')?.value?.trim() || defaultPageName
            };
          }
        },
        { action: "cancel", label: "Cancel", callback: () => ({ action: "cancel" }) }
      ],
      rejectClose: false
    });

    if (!result || result.action !== "save") return;

    let journal = null;
    if (result.journalId === "__new__") {
      journal = game.journal?.find((j) => j.name === result.newJournalName)
        || await JournalEntry.create({
          name: result.newJournalName,
          ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE }
        });
    } else {
      journal = game.journal?.get(result.journalId);
    }
    if (!journal) return;

    const cardId = foundry.utils?.randomID ? foundry.utils.randomID(8) : `c-${Date.now()}`;
    const storedPrompt = {
      id: cardId,
      includePrompt: built.includePrompt,
      title: built.rawTitle,
      description: built.rawDescription,
      options: built.options,
      showDc: built.showDc,
      allowMultiple: built.allowMultiple
    };

    const optBullets = built.options.map((o) => {
      const dcStr = o.dc != null ? ` (DC ${o.dc})` : "";
      const secStr = o.secret ? " <em>[Secret]</em>" : "";
      return `<li><strong>${escapeHtml(o.label)}</strong>${dcStr}${secStr}</li>`;
    }).join("");

    const descHtml = built.rawDescription
      ? `<p>${escapeHtml(built.rawDescription).replace(/\n/g, "<br/>")}</p>`
      : "";

    const cardHtml = `
      <section class="pf2e-rp-journal-card" data-visibility="gm">
        <h3>${escapeHtml(cardTitle)}</h3>
        ${descHtml}
        <ul>${optBullets}</ul>
        <p class="pf2e-rp-journal-links">
          <a href="#pf2e-rp-send-${cardId}"><strong>Send Prompt to Players</strong></a>
          &nbsp;|&nbsp;
          <a href="#pf2e-rp-load-${cardId}">Edit in Roll Prompter</a>
        </p>
      </section>
    `;

    try {
      const existingPage = journal.pages?.find?.((p) => p.type === "text" && p.name === result.pageName);
      if (existingPage) {
        const curFlags = foundry.utils.deepClone(existingPage.flags?.[MODULE_ID]?.rollPrompts || {});
        curFlags[cardId] = storedPrompt;
        const curContent = String(existingPage.text?.content || "");
        await existingPage.update({
          "text.content": `${curContent}\n${cardHtml}`,
          [`flags.${MODULE_ID}.rollPrompts`]: curFlags
        });
      } else {
        await journal.createEmbeddedDocuments("JournalEntryPage", [{
          name: result.pageName,
          type: "text",
          text: { content: cardHtml, format: 1 },
          flags: { [MODULE_ID]: { rollPrompts: { [cardId]: storedPrompt } } }
        }]);
      }

      ui.notifications?.info(`Saved "${built.title}" to journal "${journal.name}".`);
      journal.sheet?.render?.(true);
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Failed saving Roll Prompt to Journal:", err);
      ui.notifications?.error("Could not save prompt to journal.");
    }
  }

  /* ----------------------------------------------------------------------- */
  /* Template Context                                                        */
  /* ----------------------------------------------------------------------- */

  async _prepareContext(_options) {
    if (!this._targetsInitialized) {
      this._selectDefaultPartyTargets();
    }

    const { level: partyLevel, dc: partyDc } = getPartyLevelAndDc();
    const partyChars = getActivePartyCharacters();
    const worldChars = this._showAllPcs ? getAllWorldCharacters() : partyChars;
    const partyIdSet = new Set(partyChars.map((a) => a.id));

    const targets = worldChars.map((a) => ({
      id: a.id,
      name: a.name,
      isParty: partyIdSet.has(a.id),
      checked: this._selectedActorIds.has(a.id)
    }));

    const options = this._options.map((o) => ({
      ...o,
      isAnyLore: o.type === "any-lore",
      isLore: o.type === "lore",
      isSelected: o.id === this._selectedOptionId,
      skills: PF2E_SKILLS.map((s) => ({ ...s, selected: o.type === s.slug })),
      saves: PF2E_SAVES.map((s) => ({ ...s, selected: o.type === s.slug })),
      isPerception: o.type === "perception",
      isFlat: o.type === "flat"
    }));

    let activeSessionView = null;
    if (this._activeSession) {
      const s = this._activeSession;
      const rows = s.targets.map((t) => {
        const res = s.results.get(t.actorId) || null;
        const deg = res?.degree != null ? DEGREE_META[res.degree] : null;
        const actor = game.actors?.get(t.actorId);
        const gmRollOptions = [];
        for (const opt of s.options) {
          const dcStr = opt.dc != null ? ` (DC ${opt.dc})` : "";
          if (opt.kind === "any-lore") {
            const lores = getActorLoreList(actor);
            if (lores.length > 0) {
              for (const l of lores) {
                gmRollOptions.push({ value: `${opt.id}::${l.slug}`, label: `${l.label} (${l.modText})${dcStr}` });
              }
            } else if (s.options.length === 1) {
              gmRollOptions.push({ value: opt.id, label: `Untrained Lore${dcStr}` });
            }
          } else {
            gmRollOptions.push({ value: opt.id, label: `${opt.label}${dcStr}` });
          }
        }
        return {
          actorId: t.actorId,
          actorName: t.actorName,
          hasResult: Boolean(res),
          optionLabel: res?.optionLabel || "",
          total: res?.total ?? "",
          dc: res?.dc ?? null,
          hasDc: res?.dc != null,
          secret: Boolean(res?.secret),
          degreeLabel: deg?.label || "",
          degreeCls: deg?.cls || "",
          gmRollOptions
        };
      });
      activeSessionView = {
        title: s.title,
        rolledCount: s.results.size,
        totalCount: s.targets.length,
        rows
      };
    }

    return {
      includePrompt: this._includePrompt,
      title: this._title,
      description: this._description,
      partyLevel,
      partyDc,
      simpleDcs: SIMPLE_DCS,
      options,
      canRemoveOption: this._options.length > 1,
      targets,
      hasTargets: targets.length > 0,
      selectedTargetCount: this._selectedActorIds.size,
      showAllPcs: this._showAllPcs,
      showDc: this._showDc,
      allowMultiple: this._allowMultiple,
      autoSummary: this._autoSummary,
      activeSession: activeSessionView
    };
  }

  /* ----------------------------------------------------------------------- */
  /* DOM Listeners                                                           */
  /* ----------------------------------------------------------------------- */

  _onRender(_context, _options) {
    const root = this.element;
    if (!root) return;

    // Prompt toggle, title & narrative
    root.querySelector("#rp-include-prompt")?.addEventListener("change", (ev) => {
      this._includePrompt = Boolean(ev.currentTarget.checked);
      this.render({ force: false });
    });
    root.querySelector("#rp-title-input")?.addEventListener("input", (ev) => {
      this._title = ev.currentTarget.value;
    });
    root.querySelector("#rp-desc-input")?.addEventListener("input", (ev) => {
      this._description = ev.currentTarget.value;
    });
    root.querySelector("#rp-clear-prompt-btn")?.addEventListener("click", () => {
      this._title = "";
      this._description = "";
      this.render({ force: false });
    });

    // Quick DC buttons -> apply to currently focused/last option row
    for (const btn of root.querySelectorAll("[data-rp-quick-dc]")) {
      btn.addEventListener("click", () => {
        const val = Number(btn.dataset.rpQuickDc);
        if (!Number.isFinite(val) || this._options.length === 0) return;
        const targetOpt = this._options.find((o) => o.id === this._selectedOptionId)
          || this._options[this._options.length - 1];
        if (targetOpt) {
          targetOpt.dc = val;
          this._isPristineDefault = false;
          this.render({ force: false });
        }
      });
    }

    // Option rows
    for (const row of root.querySelectorAll(".rp-opt-row")) {
      const optId = row.dataset.rpRowId;
      const opt = this._options.find((o) => o.id === optId);
      if (!opt) continue;

      row.addEventListener("focusin", () => {
        this._selectedOptionId = optId;
        for (const r of root.querySelectorAll(".rp-opt-row")) {
          r.classList.toggle("is-selected", r.dataset.rpRowId === optId);
        }
      });

      row.querySelector(".rp-opt-type")?.addEventListener("change", (ev) => {
        opt.type = ev.currentTarget.value;
        this._selectedOptionId = optId;
        this._isPristineDefault = false;
        this.render({ force: false });
      });

      row.querySelector(".rp-opt-lore")?.addEventListener("input", (ev) => {
        opt.loreName = ev.currentTarget.value;
        this._isPristineDefault = false;
      });

      row.querySelector(".rp-opt-dc")?.addEventListener("input", (ev) => {
        const raw = ev.currentTarget.value.trim();
        opt.dc = raw === "" ? "" : Number(raw);
        this._isPristineDefault = false;
      });

      for (const stepBtn of row.querySelectorAll("[data-rp-dc-step]")) {
        stepBtn.addEventListener("click", () => {
          const delta = Number(stepBtn.dataset.rpDcStep) || 0;
          if (!delta) return;
          const isBlank = opt.dc === "" || opt.dc == null || !Number.isFinite(Number(opt.dc));
          const next = isBlank
            ? getPartyLevelAndDc().dc
            : Math.max(0, Math.min(99, Number(opt.dc) + delta));
          opt.dc = next;
          this._selectedOptionId = optId;
          this._isPristineDefault = false;
          const dcInput = row.querySelector(".rp-opt-dc");
          if (dcInput) dcInput.value = String(next);
          for (const r of root.querySelectorAll(".rp-opt-row")) {
            r.classList.toggle("is-selected", r.dataset.rpRowId === optId);
          }
        });
      }

      row.querySelector(".rp-opt-secret")?.addEventListener("change", (ev) => {
        opt.secret = Boolean(ev.currentTarget.checked);
        this._isPristineDefault = false;
      });

      row.querySelector(".rp-opt-remove")?.addEventListener("click", () => {
        if (this._options.length <= 1) return;
        this._options = this._options.filter((o) => o.id !== optId);
        if (this._selectedOptionId === optId) {
          this._selectedOptionId = this._options[this._options.length - 1]?.id || "";
        }
        this.render({ force: false });
      });
    }

    // Add option / Clear
    root.querySelector("#rp-add-opt-btn")?.addEventListener("click", () => {
      const last = this._options[this._options.length - 1];
      const nextDc = last?.dc !== "" && last?.dc != null ? last.dc : getPartyLevelAndDc().dc;
      const used = new Set(this._options.map((o) => o.type));
      const nextSkill = PF2E_SKILLS.find((s) => !used.has(s.slug))?.slug || "perception";
      const created = this._createDraftOption(nextSkill, nextDc, Boolean(last?.secret));
      this._options.push(created);
      this._selectedOptionId = created.id;
      this._isPristineDefault = false;
      this.render({ force: false });
    });

    root.querySelector("#rp-clear-all-btn")?.addEventListener("click", () => {
      if (this._activeSession) {
        game.socket?.emit(SOCKET_EVENT, {
          type: "rollPrompterClose",
          promptId: this._activeSession.promptId
        });
        this._activeSession = null;
      }
      const { dc } = getPartyLevelAndDc();
      this._includePrompt = getDefaultIncludePrompt();
      this._title = "";
      this._description = "";
      this._options = [this._createDraftOption("perception", dc, false)];
      this._selectedOptionId = this._options[0].id;
      this._isPristineDefault = true;
      this._showDc = false;
      this._allowMultiple = false;
      this.render({ force: false });
    });

    // Target selection
    for (const cb of root.querySelectorAll("[data-rp-target-id]")) {
      cb.addEventListener("change", () => {
        const id = cb.dataset.rpTargetId;
        if (!id) return;
        if (cb.checked) this._selectedActorIds.add(id);
        else this._selectedActorIds.delete(id);
        const sendBtn = root.querySelector("#rp-send-btn");
        if (sendBtn) sendBtn.disabled = this._selectedActorIds.size === 0;
      });
    }

    root.querySelector("#rp-sel-party")?.addEventListener("click", () => {
      this._selectDefaultPartyTargets();
      this.render({ force: false });
    });

    root.querySelector("#rp-sel-tokens")?.addEventListener("click", () => {
      const controlled = (canvas?.tokens?.controlled || [])
        .map((t) => t?.actor)
        .filter((a) => a?.type === "character");
      if (controlled.length === 0) {
        ui.notifications?.warn("No character tokens are currently selected on the canvas.");
        return;
      }
      this._selectedActorIds.clear();
      for (const a of controlled) this._selectedActorIds.add(a.id);
      this.render({ force: false });
    });

    root.querySelector("#rp-sel-none")?.addEventListener("click", () => {
      this._selectedActorIds.clear();
      this.render({ force: false });
    });

    root.querySelector("#rp-show-all-pcs")?.addEventListener("change", (ev) => {
      this._showAllPcs = Boolean(ev.currentTarget.checked);
      this.render({ force: false });
    });

    // Prompt options
    root.querySelector("#rp-show-dc")?.addEventListener("change", (ev) => {
      this._showDc = Boolean(ev.currentTarget.checked);
    });
    root.querySelector("#rp-allow-multi")?.addEventListener("change", (ev) => {
      this._allowMultiple = Boolean(ev.currentTarget.checked);
    });
    root.querySelector("#rp-auto-summary")?.addEventListener("change", (ev) => {
      this._autoSummary = Boolean(ev.currentTarget.checked);
    });

    // Footer actions
    root.querySelector("#rp-save-journal-btn")?.addEventListener("click", () => this.openSaveToJournalDialog());
    root.querySelector("#rp-send-btn")?.addEventListener("click", () => this.sendCurrentPrompt());

    // Active tracker controls
    root.querySelector("#rp-post-summary-btn")?.addEventListener("click", async () => {
      if (!this._activeSession) return;
      this._activeSession.summaryPosted = true;
      await postGmSummaryChatCard(this._activeSession);
    });

    root.querySelector("#rp-close-session-btn")?.addEventListener("click", () => {
      this.closeActiveSessionForPlayers();
    });

    for (const rollBtn of root.querySelectorAll("[data-rp-gm-roll]")) {
      rollBtn.addEventListener("click", async (ev) => {
        const actorId = rollBtn.dataset.rpGmRoll;
        const row = rollBtn.closest(".rp-track-row");
        const optId = row?.querySelector(".rp-gm-roll-opt")?.value || this._activeSession?.options?.[0]?.id;
        await this.rollForTargetActor(actorId, optId, ev);
      });
    }

    for (const resendBtn of root.querySelectorAll("[data-rp-resend]")) {
      resendBtn.addEventListener("click", () => {
        const actorId = resendBtn.dataset.rpResend;
        if (actorId) this.resendToTargetActor(actorId);
      });
    }
  }
}

/* ------------------------------------------------------------------------- */
/* Two-Way Journal Integration (Saved Cards + Inline AP `@Check` Pull)       */
/* ------------------------------------------------------------------------- */

function parseInlineCheckElement(el) {
  if (!(el instanceof HTMLElement)) return null;
  const rawType = String(el.dataset?.pf2Check || "").trim().toLowerCase();
  if (!rawType) return null;

  const rawDc = el.dataset?.pf2Dc;
  const dc = rawDc != null && rawDc !== "" && Number.isFinite(Number(rawDc)) ? Number(rawDc) : null;
  const traits = String(el.dataset?.pf2Traits || "").toLowerCase();
  const secret = /\bsecret\b/.test(traits);
  const rawLabel = String(el.dataset?.pf2Label || "").trim();

  if (rawType === "flat" || rawType === "perception" || SKILL_SLUG_SET.has(rawType) || SAVE_SLUG_SET.has(rawType)) {
    return { type: rawType, dc, secret };
  }
  return {
    type: "lore",
    loreName: rawLabel || titleCaseSlug(rawType),
    dc,
    secret
  };
}

function enhanceJournalPageForRollPrompter(app, html) {
  if (!game.user?.isGM || !isRollPrompterEnabled()) return;
  const root = resolveHtmlRoot(html) || resolveHtmlRoot(app?.element);
  if (!root) return;

  ensureRollPrompterStylesheet();

  const journalDoc = app?.document?.documentName === "JournalEntry"
    ? app.document
    : (app?.document?.parent?.documentName === "JournalEntry" ? app.document.parent : null);

  // 1. Bind saved Roll Prompter Journal card links (`#pf2e-rp-send-<id>` / `#pf2e-rp-load-<id>`)
  for (const link of root.querySelectorAll('a[href^="#pf2e-rp-send-"], a[href^="#pf2e-rp-load-"]')) {
    if (link.dataset.rpBound === "1") continue;
    link.dataset.rpBound = "1";
    link.classList.add("pf2e-rp-journal-action");

    link.addEventListener("click", async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const href = link.getAttribute("href") || "";
      const isSend = href.startsWith("#pf2e-rp-send-");
      const cardId = href.replace(/^#pf2e-rp-(send|load)-/, "").trim();
      if (!cardId) return;

      // Resolve stored prompt from the page's flags (safe from ProseMirror sanitization)
      let stored = null;
      const pageEl = link.closest("[data-page-id]");
      const pageId = pageEl?.dataset?.pageId;
      if (journalDoc && pageId) {
        stored = journalDoc.pages?.get?.(pageId)?.flags?.[MODULE_ID]?.rollPrompts?.[cardId] || null;
      }
      if (!stored && journalDoc?.pages) {
        for (const p of journalDoc.pages) {
          if (p.flags?.[MODULE_ID]?.rollPrompts?.[cardId]) {
            stored = p.flags[MODULE_ID].rollPrompts[cardId];
            break;
          }
        }
      }
      if (!stored && app?.document?.flags?.[MODULE_ID]?.rollPrompts?.[cardId]) {
        stored = app.document.flags[MODULE_ID].rollPrompts[cardId];
      }
      if (!stored) {
        ui.notifications?.warn("Could not find saved Roll Prompt data on this journal page.");
        return;
      }

      const gmApp = getOrCreateGmApp();
      await gmApp.loadPromptData(stored, { sendImmediately: isSend });
    });
  }

  // 2. Inject subtle GM-only pull button next to PF2e inline `@Check` elements in AP journals
  const checkEls = root.querySelectorAll("a.inline-check[data-pf2-check], span.inline-check[data-pf2-check]");
  for (const checkEl of checkEls) {
    if (checkEl.closest(".pf2e-rp-journal-card, .ProseMirror, [contenteditable='true']")) continue;
    if (checkEl.nextElementSibling?.classList?.contains("pf2e-rp-inline-btn")) continue;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pf2e-rp-inline-btn";
    btn.title = getInlineJournalBtnTitle();
    btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i>';

    btn.addEventListener("click", async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();

      const mode = getJournalClickMode();
      const pullParagraph = ev.altKey ? mode !== "paragraph" : mode === "paragraph";
      const gmApp = getOrCreateGmApp();

      if (!pullParagraph) {
        const parsed = parseInlineCheckElement(checkEl);
        if (!parsed) return;
        await gmApp.addOptionFromJournal(parsed);
        return;
      }

      const block = checkEl.closest("p, li, td, blockquote") || checkEl.parentElement;
      const sourceEls = block
        ? Array.from(block.querySelectorAll("a.inline-check[data-pf2-check], span.inline-check[data-pf2-check]"))
        : [checkEl];

      const seen = new Set();
      const parsedOpts = [];
      for (const el of sourceEls) {
        const parsed = parseInlineCheckElement(el);
        if (!parsed) continue;
        const key = `${parsed.type}:${parsed.loreName || ""}:${parsed.dc ?? ""}:${parsed.secret ? 1 : 0}`;
        if (seen.has(key)) continue;
        seen.add(key);
        parsedOpts.push(parsed);
      }
      if (parsedOpts.length === 0) return;

      await gmApp.loadPromptData({
        includePrompt: getDefaultIncludePrompt(),
        title: "",
        description: "",
        options: parsedOpts,
        showDc: false,
        allowMultiple: false
      }, { sendImmediately: false });
    });

    checkEl.insertAdjacentElement("afterend", btn);
  }
}

/* ------------------------------------------------------------------------- */
/* Module Lifecycle, Singleton Accessor & Socket Listener                    */
/* ------------------------------------------------------------------------- */

let _activeGmApp = null;
let _activePlayerApp = null;
let _socketListener = null;
let _journalHookIds = [];

function getOrCreateGmApp() {
  if (!_activeGmApp) _activeGmApp = new RollPrompterApp();
  return _activeGmApp;
}

export function getRollPrompter() {
  return getOrCreateGmApp();
}

export function syncRollPrompterDefaultPrompt() {
  if (!_activeGmApp) return;
  if (!_activeGmApp._title && !_activeGmApp._description) {
    _activeGmApp._includePrompt = getDefaultIncludePrompt();
    if (_activeGmApp.rendered) {
      _activeGmApp.render({ force: false });
    }
  }
}

export function syncRollPrompterJournalButtons() {
  if (typeof document === "undefined") return;
  const title = getInlineJournalBtnTitle();
  for (const btn of document.querySelectorAll(".pf2e-rp-inline-btn")) {
    btn.title = title;
  }
}

function handleIncomingPlayerPrompt(msg) {
  if (game.user?.isGM) return; // GMs manage prompts from the GM Roll Prompter window
  if (!isRollPrompterEnabled()) return;

  const ids = Array.isArray(msg.targetActorIds) ? msg.targetActorIds : [];
  const owned = ids
    .map((id) => game.actors?.get(id))
    .filter((a) => a && a.type === "character" && a.isOwner);

  if (owned.length === 0) return;

  // Put user's primary assigned character first if present
  const primaryId = game.user?.character?.id;
  if (primaryId) {
    owned.sort((a, b) => (a.id === primaryId ? -1 : (b.id === primaryId ? 1 : a.name.localeCompare(b.name))));
  }

  if (_activePlayerApp?.rendered) {
    _activePlayerApp.close();
  }
  _activePlayerApp = new PlayerRollPromptApp(msg, owned);
  _activePlayerApp.render({ force: true });
}

export function setRollPrompterEnabled(enabled) {
  const on = Boolean(enabled);

  if (_socketListener && game.socket) {
    game.socket.off(SOCKET_EVENT, _socketListener);
    _socketListener = null;
  }
  while (_journalHookIds.length > 0) {
    const [hookName, id] = _journalHookIds.pop();
    Hooks.off(hookName, id);
  }

  if (!on) {
    if (_activeGmApp?.rendered) _activeGmApp.close();
    if (_activePlayerApp?.rendered) _activePlayerApp.close();
    document.querySelectorAll(".pf2e-rp-inline-btn").forEach((el) => el.remove());
    return;
  }

  if (game.socket) {
    _socketListener = (msg) => {
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "rollPrompterPush") {
        handleIncomingPlayerPrompt(msg);
      } else if (msg.type === "rollPrompterClose") {
        if (_activePlayerApp?.rendered && (!msg.promptId || _activePlayerApp.promptId === msg.promptId)) {
          _activePlayerApp.close();
        }
      } else if (msg.type === "rollPrompterResult" && game.user?.isGM) {
        _activeGmApp?.handleIncomingResult(msg);
      }
    };
    game.socket.on(SOCKET_EVENT, _socketListener);
  }

  if (game.user?.isGM) {
    const hooks = [
      "renderJournalSheet",
      "renderJournalEntrySheet",
      "renderJournalPageSheet",
      "renderJournalEntryPageTextSheet"
    ];
    for (const h of hooks) {
      const id = Hooks.on(h, (app, html) => enhanceJournalPageForRollPrompter(app, html));
      _journalHookIds.push([h, id]);
    }
  }
}
