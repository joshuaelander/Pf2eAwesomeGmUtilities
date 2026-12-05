/**
 * PF2e Awesome GM Utilities - Shared Zero-Import Leaf Utilities
 * Pure, lightweight helpers shared across module subsystems (zero circular imports).
 */

/**
 * Strictly checks whether the current user is a GM or Assistant GM.
 * Safe during early `init` (before `game.user` is hydrated) as well as after `ready`.
 * @returns {boolean}
 */
export function isUserGM() {
  if (game?.user) return Boolean(game.user.isGM);
  try {
    const uid = game?.userId;
    const users = game?.data?.users;
    if (uid && Array.isArray(users)) {
      const u = users.find(x => x._id === uid);
      const minGmRole = CONST?.USER_ROLES?.ASSISTANT ?? 3;
      return Boolean(u && (u.role ?? 0) >= minGmRole);
    }
  } catch {
    // Ignore early access errors
  }
  return false;
}

/**
 * Escapes HTML special characters using Foundry's native helper with safe fallback.
 * @param {*} str
 * @returns {string}
 */
export function escapeHtml(str) {
  const text = String(str ?? "");
  if (foundry?.utils?.escapeHTML) return foundry.utils.escapeHTML(text);
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Copies plain text to the clipboard using Foundry's native API with browser fallbacks.
 * @param {string} text
 * @returns {Promise<boolean>}
 */
export async function copyToClipboard(text) {
  const value = String(text ?? "");
  try {
    if (game?.clipboard?.copyPlainText) {
      await game.clipboard.copyPlainText(value);
      return true;
    }
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = value;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/**
 * Unwraps a Foundry hook HTML argument (native HTMLElement, DocumentFragment, or jQuery)
 * into a root HTMLElement.
 * @param {HTMLElement|jQuery|*} html
 * @returns {HTMLElement|null}
 */
export function resolveHtmlRoot(html) {
  if (html instanceof HTMLElement) return html;
  if (html?.[0] instanceof HTMLElement) return html[0];
  return null;
}
