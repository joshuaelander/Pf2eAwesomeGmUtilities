/**
 * PF2e Awesome GM Utilities - Better PF2e Shop & Merchant UI
 *
 * Built directly on native PF2e `loot` (Merchant) actors, PF2e `actor.inventory` coins,
 * and `actor.system.crafting.formulas` — zero custom database duplication:
 *  - Global discounts / markups + category price modifiers (Consumables, Weapons/Armor, Equipment, Formulas)
 *  - Varied / fluctuating market prices (rollable per-item variance badges) + per-item custom price overrides
 *  - Full Crafting Formula support: PF2e Remaster Table 6-13 pricing, Buy Formulas straight into
 *    `actor.system.crafting.formulas`, and Sell Formulas (remove or sell copy)
 *  - Player-facing storefront pushed via module socket (Active GM executes atomic coin/item transfers safely)
 *  - Drag-and-drop stocking + quick Settlement Level & Shop Theme auto-stocking from `pf2e.equipment-srd`
 *  - Clean Enable/Disable lifecycle in Module Settings (zero hooks/socket listeners when disabled)
 */

import { MODULE_ID, SOCKET_EVENT } from "../constants.js";
import { escapeHtml } from "../utils.js";
import { collectCandidateActorsInfo } from "../character/character-checker-engine.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export const MERCHANT_SHOP_ENABLE_SETTING = "enableMerchantShop";

export function isMerchantShopEnabled() {
  try {
    return Boolean(game.settings?.get(MODULE_ID, MERCHANT_SHOP_ENABLE_SETTING));
  } catch {
    return true;
  }
}

/* ------------------------------------------------------------------------- */
/* Runtime Stylesheet Fallback (Hot-Reload Friendly)                         */
/* ------------------------------------------------------------------------- */

let _stylesheetLoaded = false;
let _stylesheetPromise = null;

function ensureMerchantShopStylesheet() {
  if (_stylesheetLoaded) return Promise.resolve();
  if (_stylesheetPromise) return _stylesheetPromise;

  const href = `modules/${MODULE_ID}/styles/merchant-shop.css`;
  const existing = document.querySelector(`link[rel="stylesheet"][href*="${href}"]`);
  if (existing?.sheet) {
    _stylesheetLoaded = true;
    return Promise.resolve();
  }

  _stylesheetPromise = new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      _stylesheetLoaded = true;
      resolve();
    };
    const link = existing || document.createElement("link");
    link.addEventListener("load", done, { once: true });
    link.addEventListener("error", done, { once: true });
    setTimeout(done, 1500);
    if (!existing) {
      link.rel = "stylesheet";
      link.href = href;
      document.head.appendChild(link);
    }
  });

  return _stylesheetPromise;
}

/* ------------------------------------------------------------------------- */
/* PF2e Pricing, Currency & Table 6-13 Formula Price Catalog                 */
/* ------------------------------------------------------------------------- */

/**
 * Official PF2e Remaster Table 6-13: Formulas price in copper pieces (1 gp = 100 cp, 1 sp = 10 cp).
 */
const PF2E_FORMULA_PRICE_CP = {
  0: 50,      // 5 sp
  1: 100,     // 1 gp
  2: 200,     // 2 gp
  3: 300,     // 3 gp
  4: 500,     // 5 gp
  5: 800,     // 8 gp
  6: 1300,    // 13 gp
  7: 1800,    // 18 gp
  8: 2500,    // 25 gp
  9: 3500,    // 35 gp
  10: 5000,   // 50 gp
  11: 7000,   // 70 gp
  12: 10000,  // 100 gp
  13: 15000,  // 150 gp
  14: 22500,  // 225 gp
  15: 32500,  // 325 gp
  16: 50000,  // 500 gp
  17: 75000,  // 750 gp
  18: 120000, // 1,200 gp
  19: 200000, // 2,000 gp
  20: 350000  // 3,500 gp
};

const PHYSICAL_TYPES = new Set(["weapon", "armor", "shield", "equipment", "consumable", "backpack", "treasure"]);
const CRAFTABLE_TYPES = new Set(["weapon", "armor", "shield", "equipment", "consumable", "backpack"]);

const DEFAULT_SHOP_CONFIG = {
  globalModifierPct: 0,      // -90 to +300 (e.g. -10 = 10% buy discount)
  consumableModifierPct: 0,  // extra buy % adjustment for consumables
  gearModifierPct: 0,        // extra buy % adjustment for weapons/armor/equipment
  formulaModifierPct: 0,     // extra buy % adjustment for formulas
  traitModifiers: [],        // [{ trait: "talisman", pct: -20 }]
  sellItemPct: 50,           // PF2e standard 50% for gear/weapons/armor/treasure
  sellConsumablePct: 50,     // independent sell % for consumables (e.g. 25% or 50%)
  sellFormulaPct: 50,        // PF2e standard 50% for formulas
  sellFormulaKeepsCopy: false, // false = removes formula; true = pays copy fee & keeps in book
  variedRangePct: 0,         // 0 (off), 10, 20, 30
  variedOffsets: {},         // { [itemKey]: pctOffset }
  customPricesCp: {},        // { [itemKey]: exactCopperValue }
  unlimitedStock: false,
  offerStockAsFormulas: true,
  stockedFormulas: [],       // [{ uuid, name, img, level, rarity?, traits? }]
  postReceipts: true
};

const SHOP_THEMES = [
  { id: "general",    label: "General Goods & Gear" },
  { id: "alchemist",  label: "Alchemist & Consumables" },
  { id: "blacksmith", label: "Blacksmith (Weapons & Armor)" },
  { id: "magic",      label: "Magic Shop & Runes" },
  { id: "formulas",   label: "Formula Scribe (Crafting Formulas)" }
];

const STOCK_RARITIES = [
  { id: "common",        label: "Common Only" },
  { id: "uncommon",      label: "Up to Uncommon" },
  { id: "rare",          label: "Up to Rare" },
  { id: "all",           label: "Any Rarity" },
  { id: "uncommon-only", label: "Uncommon Only" },
  { id: "rare-only",     label: "Rare Only" }
];

const COMMON_ITEM_TRAITS = [
  "talisman", "staff", "potion", "elixir", "scroll", "wand",
  "alchemical", "bomb", "poison", "rune", "snare", "spellheart",
  "oil", "catalyst", "fulu", "grimoire", "tattoo", "mutagen",
  "magical", "invested", "consumable", "healing", "precious",
  "silver", "cold-iron", "adamantine", "ammunition"
];

const TRAIT_ALIASES = {
  staffs: "staff",
  staves: "staff",
  talismans: "talisman",
  potions: "potion",
  elixirs: "elixir",
  scrolls: "scroll",
  wands: "wand",
  bombs: "bomb",
  poisons: "poison",
  runes: "rune",
  snares: "snare",
  spellhearts: "spellheart",
  oils: "oil",
  catalysts: "catalyst",
  fulus: "fulu",
  grimoires: "grimoire",
  tattoos: "tattoo",
  mutagens: "mutagen",
  consumables: "consumable",
  ammo: "ammunition",
  "cold iron": "cold-iron"
};

function normalizeTraitSlug(raw) {
  const cleaned = String(raw ?? "").trim().toLowerCase().replace(/[\s_]+/g, "-");
  if (!cleaned) return "";
  return TRAIT_ALIASES[cleaned] || cleaned;
}

function formatTraitLabel(slug) {
  return String(slug || "")
    .split("-")
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function matchesStockRarity(rarity, mode) {
  const r = String(rarity || "common").toLowerCase();
  if (mode === "all") return true;
  if (mode === "uncommon") return r === "common" || r === "uncommon";
  if (mode === "rare") return r === "common" || r === "uncommon" || r === "rare";
  if (mode === "uncommon-only") return r === "uncommon";
  if (mode === "rare-only") return r === "rare";
  return r === "common";
}

function getItemTraitSet(item) {
  const set = new Set();
  if (!item) return set;
  const add = (val) => {
    const slug = normalizeTraitSlug(val);
    if (slug) set.add(slug);
  };
  if (item.traits && typeof item.traits[Symbol.iterator] === "function") {
    for (const t of item.traits) add(t);
  }
  const sysTraits = item.system?.traits?.value;
  if (Array.isArray(sysTraits)) {
    for (const t of sysTraits) add(t);
  }
  if (item.system?.category) add(item.system.category);
  if (item.system?.group) add(item.system.group);
  if (item.system?.material?.type) add(item.system.material.type);
  if (String(item.system?.usage?.value || "").startsWith("etched-onto")) add("rune");
  if (item.type) add(item.type);
  return set;
}

function getSellRatePct(item, cfg) {
  const raw = item?.type === "consumable"
    ? Number(cfg.sellConsumablePct ?? cfg.sellItemPct ?? 50)
    : Number(cfg.sellItemPct ?? 50);
  return Math.max(0, Math.min(200, Number.isFinite(raw) ? raw : 50));
}

function getFormulaBasePriceCp(level) {
  const lvl = Math.min(20, Math.max(0, Math.round(Number(level) || 0)));
  return PF2E_FORMULA_PRICE_CP[lvl] ?? 100;
}

function priceObjToCp(priceVal) {
  if (!priceVal) return 0;
  if (typeof priceVal.copperValue === "number") return Math.max(0, Math.round(priceVal.copperValue));
  if (typeof priceVal === "number") return Math.max(0, Math.round(priceVal * 100));
  const pp = Number(priceVal.pp || 0);
  const gp = Number(priceVal.gp || 0);
  const sp = Number(priceVal.sp || 0);
  const cp = Number(priceVal.cp || 0);
  return Math.max(0, Math.round(pp * 1000 + gp * 100 + sp * 10 + cp));
}

function getItemUnitBaseCp(item) {
  const priceObj = item?.price?.value ?? item?.system?.price?.value;
  const totalCp = priceObjToCp(priceObj);
  const per = Math.max(1, Number(item?.price?.per ?? item?.system?.price?.per ?? 1));
  return Math.max(0, Math.round(totalCp / per));
}

/**
 * Parses human price strings like `"15 gp"`, `"5 sp"`, `"2 gp 5 sp"`, `"12.5"`, or `"50 cp"` into copper.
 */
function parsePriceToCp(input) {
  const raw = String(input ?? "").trim().toLowerCase();
  if (!raw) return null;
  if (/^\d+(\.\d+)?$/.test(raw)) {
    return Math.max(0, Math.round(Number(raw) * 100)); // plain number = gp
  }
  let total = 0;
  let matched = false;
  const re = /(\d+(?:\.\d+)?)\s*(pp|gp|sp|cp)/g;
  let m;
  while ((m = re.exec(raw)) !== null) {
    matched = true;
    const val = Number(m[1]);
    const unit = m[2];
    if (unit === "pp") total += val * 1000;
    else if (unit === "gp") total += val * 100;
    else if (unit === "sp") total += val * 10;
    else if (unit === "cp") total += val;
  }
  return matched ? Math.max(0, Math.round(total)) : null;
}

function formatCp(cpAmount) {
  const total = Math.max(0, Math.round(Number(cpAmount) || 0));
  if (total === 0) return "0 cp";
  const gp = Math.floor(total / 100);
  const remAfterGp = total % 100;
  const sp = Math.floor(remAfterGp / 10);
  const cp = remAfterGp % 10;
  const parts = [];
  if (gp > 0) parts.push(`${gp.toLocaleString()} gp`);
  if (sp > 0) parts.push(`${sp} sp`);
  if (cp > 0) parts.push(`${cp} cp`);
  return parts.join(", ");
}

function cpToCoinSpec(cpAmount) {
  const total = Math.max(0, Math.round(Number(cpAmount) || 0));
  const gp = Math.floor(total / 100);
  const rem = total % 100;
  const sp = Math.floor(rem / 10);
  const cp = rem % 10;
  const spec = {};
  if (gp > 0) spec.gp = gp;
  if (sp > 0) spec.sp = sp;
  if (cp > 0) spec.cp = cp;
  if (!gp && !sp && !cp) spec.cp = 0;
  return spec;
}

function getShopConfig(merchantActor) {
  const stored = merchantActor?.flags?.[MODULE_ID]?.shopConfig || {};
  const sellItemPct = stored.sellItemPct !== undefined ? Number(stored.sellItemPct) : DEFAULT_SHOP_CONFIG.sellItemPct;
  const sellConsumablePct = stored.sellConsumablePct !== undefined ? Number(stored.sellConsumablePct) : sellItemPct;
  return {
    ...DEFAULT_SHOP_CONFIG,
    ...stored,
    sellItemPct,
    sellConsumablePct,
    traitModifiers: Array.isArray(stored.traitModifiers)
      ? stored.traitModifiers
          .filter(t => t && typeof t.trait === "string" && normalizeTraitSlug(t.trait))
          .map(t => ({ trait: normalizeTraitSlug(t.trait), pct: Number(t.pct) || 0 }))
      : [],
    variedOffsets: { ...(stored.variedOffsets || {}) },
    customPricesCp: { ...(stored.customPricesCp || {}) },
    stockedFormulas: Array.isArray(stored.stockedFormulas) ? stored.stockedFormulas.map(f => ({ ...f })) : []
  };
}

function computeTraitModifier(traitSet, cfg) {
  let traitPct = 0;
  const matchedTraits = [];
  if (!traitSet || !traitSet.size || !Array.isArray(cfg.traitModifiers) || !cfg.traitModifiers.length) {
    return { traitPct, matchedTraits };
  }
  for (const rule of cfg.traitModifiers) {
    const slug = normalizeTraitSlug(rule.trait);
    const pct = Number(rule.pct) || 0;
    if (!slug || !pct) continue;
    if (traitSet.has(slug)) {
      traitPct += pct;
      matchedTraits.push({
        slug,
        label: `${formatTraitLabel(slug)} ${pct > 0 ? "+" : ""}${pct}%`,
        tone: pct < 0 ? "discount" : "markup"
      });
    }
  }
  return { traitPct, matchedTraits };
}

/**
 * Computes effective buy price in copper for a stocked physical item, applying:
 *  1. Per-item custom price override (wins directly if set!)
 *  2. Base item unit price × (1 + global% + category% + traitModifiers% + variedOffset%)
 */
function computeEffectiveItemPrice(item, cfg) {
  const baseCp = getItemUnitBaseCp(item);
  const customKey = `item:${item.id}`;
  if (Number.isFinite(cfg.customPricesCp?.[customKey])) {
    const customCp = Math.max(0, Math.round(cfg.customPricesCp[customKey]));
    return {
      baseCp,
      finalCp: customCp,
      isCustom: true,
      variedPct: 0,
      matchedTraits: [],
      totalModPct: baseCp > 0 ? Math.round(((customCp - baseCp) / baseCp) * 100) : 0
    };
  }

  const catMod = item.type === "consumable"
    ? Number(cfg.consumableModifierPct || 0)
    : Number(cfg.gearModifierPct || 0);
  const { traitPct, matchedTraits } = computeTraitModifier(getItemTraitSet(item), cfg);
  const variedPct = Number(cfg.variedRangePct || 0) > 0 ? Number(cfg.variedOffsets?.[customKey] || 0) : 0;
  const totalModPct = Number(cfg.globalModifierPct || 0) + catMod + traitPct + variedPct;
  const mult = Math.max(0.05, 1 + totalModPct / 100);
  const finalCp = baseCp > 0 ? Math.max(1, Math.round(baseCp * mult)) : 0;

  return { baseCp, finalCp, isCustom: false, variedPct, matchedTraits, totalModPct };
}

function computeEffectiveFormulaPrice(formulaKey, level, cfg, traitsOrItem = null) {
  const baseCp = getFormulaBasePriceCp(level);
  const customKey = `formula:${formulaKey}`;
  if (Number.isFinite(cfg.customPricesCp?.[customKey])) {
    const customCp = Math.max(0, Math.round(cfg.customPricesCp[customKey]));
    return {
      baseCp,
      finalCp: customCp,
      isCustom: true,
      variedPct: 0,
      matchedTraits: [],
      totalModPct: baseCp > 0 ? Math.round(((customCp - baseCp) / baseCp) * 100) : 0
    };
  }

  let traitSet = null;
  if (traitsOrItem instanceof Set) traitSet = traitsOrItem;
  else if (Array.isArray(traitsOrItem)) traitSet = new Set(traitsOrItem.map(normalizeTraitSlug).filter(Boolean));
  else if (traitsOrItem && typeof traitsOrItem === "object") traitSet = getItemTraitSet(traitsOrItem);

  const { traitPct, matchedTraits } = computeTraitModifier(traitSet, cfg);
  const variedPct = Number(cfg.variedRangePct || 0) > 0 ? Number(cfg.variedOffsets?.[customKey] || 0) : 0;
  const totalModPct = Number(cfg.globalModifierPct || 0) + Number(cfg.formulaModifierPct || 0) + traitPct + variedPct;
  const mult = Math.max(0.05, 1 + totalModPct / 100);
  const finalCp = Math.max(1, Math.round(baseCp * mult));
  return { baseCp, finalCp, isCustom: false, variedPct, matchedTraits, totalModPct };
}

function getSourceCompendiumUuid(item) {
  return item?.flags?.core?.sourceId
    || item?._stats?.compendiumSource
    || item?.uuid
    || "";
}

function isCoinTreasure(item) {
  if (!item || item.type !== "treasure") return false;
  if (item.isCoinage) return true;
  const slug = String(item.slug || item.system?.slug || "").toLowerCase();
  return slug === "copper-pieces" || slug === "silver-pieces" || slug === "gold-pieces" || slug === "platinum-pieces";
}

/* ------------------------------------------------------------------------- */
/* Atomic GM-Side Transaction Execution (Supports Both Direct GM & Sockets)  */
/* ------------------------------------------------------------------------- */

async function postTransactionReceipt({ merchantName, buyerName, actionLabel, itemName, qty, totalCp, note = "" }) {
  const qtyStr = qty > 1 ? ` ×${qty}` : "";
  const content = `
    <div class="pf2e-shop-receipt">
      <div class="pf2e-shop-receipt-head">
        <i class="fa-solid fa-coins"></i>
        <strong>${escapeHtml(merchantName)}</strong>
      </div>
      <div class="pf2e-shop-receipt-body">
        <p><strong>${escapeHtml(buyerName)}</strong> ${escapeHtml(actionLabel)} <strong>${escapeHtml(itemName)}${qtyStr}</strong> for <strong>${escapeHtml(formatCp(totalCp))}</strong>.</p>
        ${note ? `<p class="pf2e-shop-receipt-note">${escapeHtml(note)}</p>` : ""}
      </div>
    </div>
  `;
  await ChatMessage.create({
    user: game.user.id,
    speaker: { alias: merchantName },
    content
  });
}

async function executeShopTransaction(payload, requesterId = null) {
  if (!game.user?.isActiveGM) return { ok: false, error: "No active GM to process transaction." };

  const merchant = game.actors?.get(payload.merchantId);
  const buyer = game.actors?.get(payload.buyerId);
  if (!merchant || !buyer) return { ok: false, error: "Merchant or buyer character not found." };

  if (requesterId) {
    const requester = game.users?.get(requesterId);
    if (requester && !requester.isGM && !buyer.testUserPermission?.(requester, "OWNER")) {
      return { ok: false, error: "You do not own that character." };
    }
  }

  const cfg = getShopConfig(merchant);
  const qty = Math.max(1, Math.min(999, Math.round(Number(payload.qty) || 1)));
  const buyerCp = Number(buyer.inventory?.coins?.copperValue ?? 0);

  // 1. BUY ITEM
  if (payload.txType === "buyItem") {
    const shopItem = merchant.items?.get(payload.itemId);
    if (!shopItem) return { ok: false, error: "Item is no longer in stock." };
    const availQty = Number(shopItem.system?.quantity ?? 1);
    if (!cfg.unlimitedStock && availQty < qty) {
      return { ok: false, error: `Only ${availQty} in stock.` };
    }

    const { finalCp } = computeEffectiveItemPrice(shopItem, cfg);
    const totalCp = finalCp * qty;
    if (totalCp > buyerCp) {
      return { ok: false, error: `${buyer.name} needs ${formatCp(totalCp)} (has ${formatCp(buyerCp)}).` };
    }

    if (totalCp > 0) {
      const removed = await buyer.inventory.removeCoins({ cp: totalCp }, { byValue: true });
      if (removed === false) return { ok: false, error: "Could not deduct coins from character." };
    }

    // Add item to buyer (stack if identical source/name non-container exists)
    const itemData = shopItem.toObject();
    delete itemData._id;
    itemData.system = itemData.system || {};
    itemData.system.quantity = qty;
    if (itemData.system.equipped) itemData.system.equipped.carryType = "worn";

    const sourceId = getSourceCompendiumUuid(shopItem);
    const stackTarget = buyer.items.find(it =>
      it.type === shopItem.type
      && it.name === shopItem.name
      && it.type !== "backpack"
      && !it.system?.containerId
      && (sourceId && getSourceCompendiumUuid(it) === sourceId || !sourceId)
    );

    if (stackTarget && (shopItem.type === "consumable" || shopItem.type === "treasure" || qty > 1)) {
      const prevQty = Number(stackTarget.system?.quantity ?? 1);
      await stackTarget.update({ "system.quantity": prevQty + qty });
    } else {
      await buyer.createEmbeddedDocuments("Item", [itemData]);
    }

    // Decrement merchant stock unless Unlimited Stock is enabled
    if (!cfg.unlimitedStock) {
      if (availQty <= qty) await shopItem.delete();
      else await shopItem.update({ "system.quantity": availQty - qty });
    }

    if (cfg.postReceipts) {
      await postTransactionReceipt({
        merchantName: merchant.name,
        buyerName: buyer.name,
        actionLabel: "purchased",
        itemName: shopItem.name,
        qty,
        totalCp
      });
    }
    return { ok: true, message: `${buyer.name} bought ${shopItem.name}${qty > 1 ? ` ×${qty}` : ""} for ${formatCp(totalCp)}.` };
  }

  // 2. BUY FORMULA
  if (payload.txType === "buyFormula") {
    const formulaUuid = String(payload.formulaUuid || "").trim();
    if (!formulaUuid) return { ok: false, error: "Formula UUID missing." };

    const existingFormulas = Array.isArray(buyer.system?.crafting?.formulas)
      ? foundry.utils.deepClone(buyer.system.crafting.formulas)
      : [];
    if (existingFormulas.some(f => f?.uuid === formulaUuid)) {
      return { ok: false, error: `${buyer.name} already knows this formula.` };
    }

    const formulaDoc = await fromUuid(formulaUuid).catch(() => null);
    const formulaName = payload.formulaName || formulaDoc?.name || "Crafting Formula";
    const level = Number(payload.level ?? formulaDoc?.level ?? formulaDoc?.system?.level?.value ?? 0);
    const { finalCp } = computeEffectiveFormulaPrice(formulaUuid, level, cfg, formulaDoc);

    if (finalCp > buyerCp) {
      return { ok: false, error: `${buyer.name} needs ${formatCp(finalCp)} (has ${formatCp(buyerCp)}).` };
    }

    if (finalCp > 0) {
      const removed = await buyer.inventory.removeCoins({ cp: finalCp }, { byValue: true });
      if (removed === false) return { ok: false, error: "Could not deduct coins from character." };
    }

    existingFormulas.push({ uuid: formulaUuid });
    await buyer.update({ "system.crafting.formulas": existingFormulas });

    if (cfg.postReceipts) {
      await postTransactionReceipt({
        merchantName: merchant.name,
        buyerName: buyer.name,
        actionLabel: "bought the formula for",
        itemName: formulaName,
        qty: 1,
        totalCp: finalCp,
        note: "Added directly to the character's Crafting tab."
      });
    }
    return { ok: true, message: `${buyer.name} learned formula: ${formulaName} (${formatCp(finalCp)}).` };
  }

  // 3. SELL ITEM
  if (payload.txType === "sellItem") {
    const pcItem = buyer.items?.get(payload.itemId);
    if (!pcItem || isCoinTreasure(pcItem)) return { ok: false, error: "Item cannot be sold." };
    const availQty = Number(pcItem.system?.quantity ?? 1);
    const sellQty = Math.min(availQty, qty);
    const baseCp = getItemUnitBaseCp(pcItem);
    const rate = getSellRatePct(pcItem, cfg) / 100;
    const payoutCp = Math.max(0, Math.round(baseCp * rate) * sellQty);

    if (payoutCp > 0) {
      await buyer.inventory.addCoins(cpToCoinSpec(payoutCp));
    }

    // Transfer sold item to merchant stock if merchant is finite-stock (stacking identical items cleanly)
    if (!cfg.unlimitedStock) {
      const srcId = getSourceCompendiumUuid(pcItem);
      const merchStack = merchant.items.find(it =>
        it.type === pcItem.type
        && it.name === pcItem.name
        && it.type !== "backpack"
        && (srcId ? getSourceCompendiumUuid(it) === srcId : true)
      );
      if (merchStack) {
        const prevQty = Number(merchStack.system?.quantity ?? 1);
        await merchStack.update({ "system.quantity": prevQty + sellQty });
      } else {
        const copy = pcItem.toObject();
        delete copy._id;
        copy.system = copy.system || {};
        copy.system.quantity = sellQty;
        copy.system.containerId = null;
        await merchant.createEmbeddedDocuments("Item", [copy]);
      }
    }

    if (availQty <= sellQty) await pcItem.delete();
    else await pcItem.update({ "system.quantity": availQty - sellQty });

    if (cfg.postReceipts) {
      await postTransactionReceipt({
        merchantName: merchant.name,
        buyerName: buyer.name,
        actionLabel: "sold",
        itemName: pcItem.name,
        qty: sellQty,
        totalCp: payoutCp
      });
    }
    return { ok: true, message: `${buyer.name} sold ${pcItem.name}${sellQty > 1 ? ` ×${sellQty}` : ""} for ${formatCp(payoutCp)}.` };
  }

  // 4. SELL FORMULA
  if (payload.txType === "sellFormula") {
    const formulaUuid = String(payload.formulaUuid || "").trim();
    const existingFormulas = Array.isArray(buyer.system?.crafting?.formulas)
      ? foundry.utils.deepClone(buyer.system.crafting.formulas)
      : [];
    const idx = existingFormulas.findIndex(f => f?.uuid === formulaUuid);
    if (idx < 0) return { ok: false, error: "Formula not found on character." };

    const formulaDoc = await fromUuid(formulaUuid).catch(() => null);
    const formulaName = payload.formulaName || formulaDoc?.name || "Crafting Formula";
    const level = Number(payload.level ?? formulaDoc?.level ?? formulaDoc?.system?.level?.value ?? 0);
    const baseCp = getFormulaBasePriceCp(level);
    const rate = Math.max(0, Math.min(200, Number(cfg.sellFormulaPct ?? 50))) / 100;
    const payoutCp = Math.max(0, Math.round(baseCp * rate));

    if (payoutCp > 0) {
      await buyer.inventory.addCoins(cpToCoinSpec(payoutCp));
    }

    if (!cfg.sellFormulaKeepsCopy) {
      existingFormulas.splice(idx, 1);
      await buyer.update({ "system.crafting.formulas": existingFormulas });
    }

    // Add sold formula to merchant's stocked formulas if not already present
    if (!cfg.stockedFormulas.some(f => f.uuid === formulaUuid)) {
      cfg.stockedFormulas.push({
        uuid: formulaUuid,
        name: formulaName,
        img: formulaDoc?.img || "icons/svg/scroll.svg",
        level,
        rarity: formulaDoc?.rarity || formulaDoc?.system?.traits?.rarity || "common",
        traits: Array.from(getItemTraitSet(formulaDoc))
      });
      await merchant.setFlag(MODULE_ID, "shopConfig", cfg);
    }

    if (cfg.postReceipts) {
      await postTransactionReceipt({
        merchantName: merchant.name,
        buyerName: buyer.name,
        actionLabel: cfg.sellFormulaKeepsCopy ? "sold a copy of the formula for" : "sold the formula for",
        itemName: formulaName,
        qty: 1,
        totalCp: payoutCp,
        note: cfg.sellFormulaKeepsCopy ? "Original kept in character's formula book." : "Removed from character's formula book."
      });
    }
    return { ok: true, message: `${buyer.name} sold formula ${formulaName} for ${formatCp(payoutCp)}.` };
  }

  return { ok: false, error: "Unknown shop transaction." };
}

/* ------------------------------------------------------------------------- */
/* Reversible Socket & Hook Lifecycle (Zero Overhead When Disabled)          */
/* ------------------------------------------------------------------------- */

let _shopAppInstance = null;
let _socketListener = null;

function notifyShopRefresh() {
  if (_shopAppInstance?.rendered) {
    _shopAppInstance.render({ force: false });
  }
}

/* ------------------------------------------------------------------------- */
/* MerchantShopApp (ApplicationV2 — GM & Player Storefront)                  */
/* ------------------------------------------------------------------------- */

export class MerchantShopApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "pf2e-merchant-shop",
    tag: "section",
    classes: ["pf2e-gm-utility", "pf2e-shop-window"],
    window: {
      title: "PF2E_AWESOME_GM.MerchantShop.Title",
      icon: "fa-solid fa-store",
      resizable: true
    },
    position: {
      width: 820,
      height: 670
    },
    actions: {
      createMerchant: MerchantShopApp._onCreateMerchant,
      openMerchantSheet: MerchantShopApp._onOpenMerchantSheet,
      shareWithPlayers: MerchantShopApp._onShareWithPlayers,
      switchTab: MerchantShopApp._onSwitchTab,
      selectCategory: MerchantShopApp._onSelectCategory,
      setQuickDiscount: MerchantShopApp._onSetQuickDiscount,
      addTraitModifier: MerchantShopApp._onAddTraitModifier,
      removeTraitModifier: MerchantShopApp._onRemoveTraitModifier,
      clearLevelFilter: MerchantShopApp._onClearLevelFilter,
      rollVariedPrices: MerchantShopApp._onRollVariedPrices,
      clearCustomPrices: MerchantShopApp._onClearCustomPrices,
      autoStockShop: MerchantShopApp._onAutoStockShop,
      inspectItem: MerchantShopApp._onInspectItem,
      editCustomPrice: MerchantShopApp._onEditCustomPrice,
      removeShopItem: MerchantShopApp._onRemoveShopItem,
      removeShopFormula: MerchantShopApp._onRemoveShopFormula,
      buyItem: MerchantShopApp._onBuyItem,
      buyFormula: MerchantShopApp._onBuyFormula,
      sellItem: MerchantShopApp._onSellItem,
      sellFormula: MerchantShopApp._onSellFormula
    }
  };

  static PARTS = {
    main: {
      template: `modules/${MODULE_ID}/templates/merchant-shop.hbs`
    }
  };

  constructor(options = {}) {
    super(options);
    _shopAppInstance = this;
    this._merchantId = null;
    this._buyerId = null;
    this._showAllBuyers = false;
    this._tab = "buy"; // "buy" | "formulas" | "sell"
    this._category = "all";
    this._searchQuery = "";
    this._filterMinLvl = "";
    this._filterMaxLvl = "";
    this._restoreFocusTarget = null; // { selector, pos }
    this._gmConfigOpen = false;
    this._draftTrait = "";
    this._draftTraitPct = -15;
    this._stockTheme = "general";
    this._stockMinLevel = 0;
    this._stockLevel = 5;
    this._stockRarity = "common";
    this._stockCount = 15;
    this._isStocking = false;
    this._savedScrollTop = 0;
    this._uiHooks = [];
    this._formulaCache = new Map(); // uuid -> { name, img, level, rarity, traits }
  }

  static getInstance() {
    if (!_shopAppInstance) _shopAppInstance = new MerchantShopApp();
    return _shopAppInstance;
  }

  /**
   * Attaches/detaches module socket listener for player-initiated shop transactions
   * and GM "Open for Players" broadcasts. Zero listeners when disabled!
   */
  static setEnabled(enabled) {
    if (enabled) {
      if (_socketListener) return;
      _socketListener = async (msg) => {
        if (!msg || typeof msg !== "object" || !isMerchantShopEnabled()) return;

        if (msg.type === "merchantShopOpen" && msg.merchantId) {
          if (!game.user?.isGM) {
            MerchantShopApp.getInstance().openForMerchant(msg.merchantId);
          }
          return;
        }

        if (msg.type === "merchantShopSync") {
          notifyShopRefresh();
          return;
        }

        if (msg.type === "merchantShopTx" && game.user?.isActiveGM) {
          const result = await executeShopTransaction(msg.payload, msg.requesterId);
          game.socket.emit(SOCKET_EVENT, {
            type: "merchantShopTxResult",
            requesterId: msg.requesterId,
            ok: result.ok,
            message: result.message || result.error || ""
          });
          if (result.ok) {
            game.socket.emit(SOCKET_EVENT, { type: "merchantShopSync" });
            notifyShopRefresh();
          }
          return;
        }

        if (msg.type === "merchantShopTxResult" && msg.requesterId === game.user?.id) {
          if (msg.ok) ui.notifications?.info(msg.message);
          else ui.notifications?.warn(msg.message);
          notifyShopRefresh();
        }
      };
      game.socket?.on(SOCKET_EVENT, _socketListener);
    } else {
      if (_socketListener) {
        game.socket?.off(SOCKET_EVENT, _socketListener);
        _socketListener = null;
      }
      if (_shopAppInstance?.rendered) {
        _shopAppInstance.close();
      }
    }
  }

  _bindUiHooks() {
    if (this._uiHooks.length > 0) return;
    const onRefresh = (doc) => {
      const id = doc?.id || doc?.parent?.id;
      if (id === this._merchantId || id === this._buyerId || doc?.type === "party") notifyShopRefresh();
    };
    this._uiHooks.push(
      ["updateActor", Hooks.on("updateActor", onRefresh)],
      ["createItem", Hooks.on("createItem", onRefresh)],
      ["updateItem", Hooks.on("updateItem", onRefresh)],
      ["deleteItem", Hooks.on("deleteItem", onRefresh)],
      ["controlToken", Hooks.on("controlToken", () => { if (this.rendered) notifyShopRefresh(); })]
    );
  }

  _unbindUiHooks() {
    for (const [name, id] of this._uiHooks) Hooks.off(name, id);
    this._uiHooks = [];
  }

  render(options = {}, _legacyOptions = {}) {
    if (typeof options === "boolean") options = { force: options };
    ensureMerchantShopStylesheet();
    return super.render(options, _legacyOptions);
  }

  async toggle() {
    if (!isMerchantShopEnabled()) {
      if (game.user?.isGM) ui.notifications?.warn("Enable 'Better PF2e Shop & Merchant UI' in Module Settings first.");
      return;
    }
    await ensureMerchantShopStylesheet();
    if (this.rendered) await this.close();
    else this.render({ force: true });
  }

  async openForMerchant(merchantOrId) {
    if (!isMerchantShopEnabled()) return;
    await ensureMerchantShopStylesheet();
    const id = typeof merchantOrId === "string" ? merchantOrId : merchantOrId?.id;
    if (id) this._merchantId = id;
    this.render({ force: true });
  }

  async close(options = {}) {
    this._unbindUiHooks();
    return super.close(options);
  }

  _preRender(context, options) {
    const scrollEl = this.element?.querySelector?.(".shop-scroll-body");
    if (scrollEl) this._savedScrollTop = scrollEl.scrollTop;
    return super._preRender?.(context, options);
  }

  /* ----------------------------------------------------------------------- */
  /* Actor Discovery & Formula Resolution                                    */
  /* ----------------------------------------------------------------------- */

  _getMerchantActors() {
    const isGM = Boolean(game.user?.isGM);
    const allLoot = (game.actors || []).filter(a => {
      if (a.type !== "loot") return false;
      if (isGM) return true;
      const isMerchant = a.system?.lootSheetType === "Merchant";
      const canSee = Boolean(a.visible || a.testUserPermission?.(game.user, "OBSERVER"));
      return (isMerchant && canSee) || a.id === this._merchantId;
    });
    return allLoot.sort((a, b) => {
      const am = a.system?.lootSheetType === "Merchant" ? 0 : 1;
      const bm = b.system?.lootSheetType === "Merchant" ? 0 : 1;
      return am - bm || a.name.localeCompare(b.name);
    });
  }

  _resolveActiveActors() {
    const merchants = this._getMerchantActors();
    let merchant = this._merchantId ? game.actors?.get(this._merchantId) : null;
    if (!merchant || merchant.type !== "loot") {
      merchant = merchants[0] || null;
      this._merchantId = merchant?.id || null;
    }

    const buyerInfo = collectCandidateActorsInfo(this._showAllBuyers);
    const buyers = buyerInfo.actors;
    const inList = (id) => Boolean(id && buyers.some(b => b.id === id));

    // Auto-select controlled PC token if no explicit buyer chosen yet
    if (!this._buyerId || !inList(this._buyerId)) {
      const ctrl = canvas?.tokens?.controlled?.find(t => t.actor?.type === "character" && (game.user?.isGM || t.actor.isOwner))?.actor;
      const assigned = game.user?.character?.type === "character" ? game.user.character : null;
      if (ctrl && inList(ctrl.id)) this._buyerId = ctrl.id;
      else if (assigned && inList(assigned.id)) this._buyerId = assigned.id;
      else this._buyerId = buyers[0]?.id || null;
    }
    let buyer = this._buyerId ? game.actors?.get(this._buyerId) : null;
    if (!buyer || buyer.type !== "character") {
      buyer = buyers[0] || null;
      this._buyerId = buyer?.id || null;
    }

    return { merchants, merchant, buyers, buyer, buyerInfo };
  }

  async _resolveFormulaMeta(uuid) {
    if (!uuid) return null;
    if (this._formulaCache.has(uuid)) return this._formulaCache.get(uuid);
    const doc = await fromUuid(uuid).catch(() => null);
    if (!doc) return null;
    const meta = {
      uuid,
      name: doc.name || "Unknown Formula",
      img: doc.img || "icons/svg/scroll.svg",
      level: Number(doc.level ?? doc.system?.level?.value ?? 0),
      rarity: doc.rarity || doc.system?.traits?.rarity || "common",
      traits: Array.from(getItemTraitSet(doc))
    };
    this._formulaCache.set(uuid, meta);
    return meta;
  }

  /* ----------------------------------------------------------------------- */
  /* Template Context                                                        */
  /* ----------------------------------------------------------------------- */

  async _prepareContext(_options) {
    const isGM = Boolean(game.user?.isGM);
    const { merchants, merchant, buyers, buyer, buyerInfo } = this._resolveActiveActors();
    const cfg = merchant ? getShopConfig(merchant) : { ...DEFAULT_SHOP_CONFIG };
    const q = (this._searchQuery || "").trim().toLowerCase();
    const minLvlFilter = this._filterMinLvl !== "" && Number.isFinite(Number(this._filterMinLvl))
      ? Number(this._filterMinLvl)
      : null;
    const maxLvlFilter = this._filterMaxLvl !== "" && Number.isFinite(Number(this._filterMaxLvl))
      ? Number(this._filterMaxLvl)
      : null;
    const matchesLevelFilter = (lvl) => {
      if (minLvlFilter !== null && lvl < minLvlFilter) return false;
      if (maxLvlFilter !== null && lvl > maxLvlFilter) return false;
      return true;
    };

    const buyerCp = Number(buyer?.inventory?.coins?.copperValue ?? 0);
    const buyerKnownFormulaUuids = new Set(
      (Array.isArray(buyer?.system?.crafting?.formulas) ? buyer.system.crafting.formulas : [])
        .map(f => f?.uuid)
        .filter(Boolean)
    );

    // 1. Shop Buy Items
    const shopItems = [];
    if (merchant) {
      for (const item of merchant.items || []) {
        if (!PHYSICAL_TYPES.has(item.type) || isCoinTreasure(item)) continue;
        const qty = Number(item.system?.quantity ?? 1);
        if (!cfg.unlimitedStock && qty <= 0) continue;
        if (this._category !== "all") {
          if (this._category === "armor" && item.type !== "armor" && item.type !== "shield") continue;
          else if (this._category !== "armor" && item.type !== this._category) continue;
        }
        if (q && !item.name.toLowerCase().includes(q)) continue;

        const level = Number(item.level ?? item.system?.level?.value ?? 0);
        if (!matchesLevelFilter(level)) continue;

        const pricing = computeEffectiveItemPrice(item, cfg);
        const rarity = item.rarity || item.system?.traits?.rarity || "common";

        shopItems.push({
          id: item.id,
          uuid: item.uuid,
          name: item.name,
          img: item.img || "icons/svg/item-bag.svg",
          type: item.type,
          level,
          rarity,
          isUncommon: rarity !== "common",
          qtyDisplay: cfg.unlimitedStock ? "∞" : `${qty}`,
          maxQty: cfg.unlimitedStock ? 99 : qty,
          basePriceText: formatCp(pricing.baseCp),
          finalPriceText: formatCp(pricing.finalCp),
          finalCp: pricing.finalCp,
          priceChanged: pricing.finalCp !== pricing.baseCp,
          isDiscount: pricing.finalCp < pricing.baseCp,
          isMarkup: pricing.finalCp > pricing.baseCp,
          isCustom: pricing.isCustom,
          matchedTraits: pricing.matchedTraits,
          variedBadge: pricing.variedPct !== 0 ? `${pricing.variedPct > 0 ? "+" : ""}${pricing.variedPct}%` : "",
          canAfford: Boolean(buyer && buyerCp >= pricing.finalCp)
        });
      }
      shopItems.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
    }

    // 2. Shop Formulas (explicit stocked formulas + optional formulas for stocked craftable items)
    const formulaMap = new Map();
    if (merchant) {
      for (const f of cfg.stockedFormulas) {
        if (!f?.uuid) continue;
        formulaMap.set(f.uuid, {
          uuid: f.uuid,
          name: f.name || "Crafting Formula",
          img: f.img || "icons/svg/scroll.svg",
          level: Number(f.level || 0),
          rarity: f.rarity || "common",
          traits: Array.isArray(f.traits) ? f.traits : [],
          explicit: true
        });
      }
      if (cfg.offerStockAsFormulas) {
        for (const item of merchant.items || []) {
          if (!CRAFTABLE_TYPES.has(item.type)) continue;
          const srcUuid = getSourceCompendiumUuid(item);
          if (!srcUuid || formulaMap.has(srcUuid)) continue;
          formulaMap.set(srcUuid, {
            uuid: srcUuid,
            name: item.name,
            img: item.img || "icons/svg/scroll.svg",
            level: Number(item.level ?? item.system?.level?.value ?? 0),
            rarity: item.rarity || item.system?.traits?.rarity || "common",
            traits: Array.from(getItemTraitSet(item)),
            explicit: false
          });
        }
      }
    }

    const shopFormulas = Array.from(formulaMap.values())
      .filter(f => (!q || f.name.toLowerCase().includes(q)) && matchesLevelFilter(f.level))
      .map(f => {
        const pricing = computeEffectiveFormulaPrice(f.uuid, f.level, cfg, f.traits);
        const known = buyerKnownFormulaUuids.has(f.uuid);
        return {
          ...f,
          isUncommon: f.rarity && f.rarity !== "common",
          basePriceText: formatCp(pricing.baseCp),
          finalPriceText: formatCp(pricing.finalCp),
          finalCp: pricing.finalCp,
          priceChanged: pricing.finalCp !== pricing.baseCp,
          isDiscount: pricing.finalCp < pricing.baseCp,
          isMarkup: pricing.finalCp > pricing.baseCp,
          isCustom: pricing.isCustom,
          matchedTraits: pricing.matchedTraits,
          variedBadge: pricing.variedPct !== 0 ? `${pricing.variedPct > 0 ? "+" : ""}${pricing.variedPct}%` : "",
          alreadyKnown: known,
          canAfford: Boolean(buyer && !known && buyerCp >= pricing.finalCp)
        };
      })
      .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));

    // 3. Buyer's Sellable Items & Sellable Formulas (only resolved when Sell tab is active for performance!)
    const sellItems = [];
    const sellFormulas = [];
    if (this._tab === "sell" && buyer && merchant) {
      for (const item of buyer.items || []) {
        if (!PHYSICAL_TYPES.has(item.type) || isCoinTreasure(item)) continue;
        if (item.type === "backpack" && item.contents?.size > 0) continue;
        const qty = Number(item.system?.quantity ?? 1);
        if (qty <= 0) continue;
        if (q && !item.name.toLowerCase().includes(q)) continue;
        const level = Number(item.level ?? item.system?.level?.value ?? 0);
        if (!matchesLevelFilter(level)) continue;
        const baseCp = getItemUnitBaseCp(item);
        const sellPct = getSellRatePct(item, cfg);
        const sellCp = Math.max(0, Math.round(baseCp * (sellPct / 100)));
        sellItems.push({
          id: item.id,
          uuid: item.uuid,
          name: item.name,
          img: item.img || "icons/svg/item-bag.svg",
          type: item.type,
          isConsumable: item.type === "consumable",
          level,
          qty,
          sellPct,
          sellPriceText: formatCp(sellCp),
          basePriceText: formatCp(baseCp),
          isEquipped: Boolean(item.isEquipped)
        });
      }
      sellItems.sort((a, b) => a.name.localeCompare(b.name));

      const formulaRate = Math.max(0, Math.min(200, Number(cfg.sellFormulaPct ?? 50))) / 100;
      const rawFormulas = Array.isArray(buyer.system?.crafting?.formulas) ? buyer.system.crafting.formulas : [];
      const resolvedList = await Promise.all(rawFormulas.map(f => this._resolveFormulaMeta(f?.uuid)));
      for (const fm of resolvedList) {
        if (!fm) continue;
        if (q && !fm.name.toLowerCase().includes(q)) continue;
        if (!matchesLevelFilter(fm.level)) continue;
        const baseCp = getFormulaBasePriceCp(fm.level);
        const sellCp = Math.max(0, Math.round(baseCp * formulaRate));
        sellFormulas.push({
          ...fm,
          sellPriceText: formatCp(sellCp),
          basePriceText: formatCp(baseCp)
        });
      }
      sellFormulas.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
    }

    const categories = [
      { id: "all",        label: "All" },
      { id: "consumable", label: "Consumables" },
      { id: "weapon",     label: "Weapons" },
      { id: "armor",      label: "Armor" },
      { id: "equipment",  label: "Equipment" },
      { id: "treasure",   label: "Treasure" }
    ].map(c => ({ ...c, active: c.id === this._category }));

    const quickDiscounts = [-20, -10, 0, 10, 25].map(val => ({
      val,
      label: val === 0 ? "0%" : `${val > 0 ? "+" : ""}${val}%`,
      active: Number(cfg.globalModifierPct) === val
    }));

    const themes = SHOP_THEMES.map(t => ({ ...t, selected: t.id === this._stockTheme }));
    const rarities = STOCK_RARITIES.map(r => ({ ...r, selected: r.id === this._stockRarity }));

    const traitRules = cfg.traitModifiers.map(t => ({
      trait: t.trait,
      label: formatTraitLabel(t.trait),
      pct: t.pct,
      pctText: `${t.pct > 0 ? "+" : ""}${t.pct}%`,
      tone: t.pct < 0 ? "discount" : "markup"
    }));

    const priceBadges = [];
    const fmtPct = (v) => `${v > 0 ? "+" : ""}${v}%`;
    if (Number(cfg.globalModifierPct)) {
      priceBadges.push({ label: `Buy Global ${fmtPct(Number(cfg.globalModifierPct))}`, tone: Number(cfg.globalModifierPct) < 0 ? "discount" : "markup" });
    }
    if (Number(cfg.consumableModifierPct)) {
      priceBadges.push({ label: `Buy Consumables ${fmtPct(Number(cfg.consumableModifierPct))}`, tone: Number(cfg.consumableModifierPct) < 0 ? "discount" : "markup" });
    }
    if (Number(cfg.gearModifierPct)) {
      priceBadges.push({ label: `Buy Gear ${fmtPct(Number(cfg.gearModifierPct))}`, tone: Number(cfg.gearModifierPct) < 0 ? "discount" : "markup" });
    }
    if (Number(cfg.formulaModifierPct)) {
      priceBadges.push({ label: `Buy Formulas ${fmtPct(Number(cfg.formulaModifierPct))}`, tone: Number(cfg.formulaModifierPct) < 0 ? "discount" : "markup" });
    }
    for (const tr of traitRules) {
      priceBadges.push({ label: `${tr.label} ${tr.pctText}`, tone: tr.tone });
    }
    if (Number(cfg.sellItemPct) !== 50) {
      priceBadges.push({ label: `Sell Gear ${cfg.sellItemPct}%`, tone: Number(cfg.sellItemPct) > 50 ? "discount" : "neutral" });
    }
    if (Number(cfg.sellConsumablePct) !== 50) {
      priceBadges.push({ label: `Sell Consumables ${cfg.sellConsumablePct}%`, tone: Number(cfg.sellConsumablePct) > 50 ? "discount" : "neutral" });
    }
    if (Number(cfg.variedRangePct) > 0) {
      priceBadges.push({ label: `Market ±${cfg.variedRangePct}%`, tone: "varied" });
    }
    if (cfg.unlimitedStock) {
      priceBadges.push({ label: "Unlimited Stock", tone: "neutral" });
    }

    return {
      isGM,
      merchants: merchants.map(m => ({ id: m.id, name: m.name, selected: m.id === merchant?.id })),
      hasMerchants: merchants.length > 0,
      merchant,
      merchantImg: merchant?.img || "icons/svg/chest.svg",
      buyers: buyers.map(b => ({ id: b.id, name: b.name, selected: b.id === buyer?.id })),
      hasBuyers: buyers.length > 0,
      buyer,
      buyerLabel: isGM
        ? (this._showAllBuyers ? `Customer · All PCs (${buyerInfo.totalCount})` : `Customer · ${buyerInfo.partyLabel} (${buyerInfo.partyCount})`)
        : "Customer",
      showAllBuyers: this._showAllBuyers,
      hasOtherBuyers: isGM && buyerInfo.hasOtherWorldPCs,
      otherBuyerCount: buyerInfo.otherCount,
      buyerCoinText: formatCp(buyerCp),
      cfg,
      hasDiffConsumableSell: Number(cfg.sellConsumablePct) !== Number(cfg.sellItemPct),
      traitRules,
      hasTraitRules: traitRules.length > 0,
      commonTraits: COMMON_ITEM_TRAITS,
      draftTrait: this._draftTrait,
      draftTraitPct: this._draftTraitPct,
      priceBadges,
      hasPriceSummary: priceBadges.length > 0,
      isBuyTab: this._tab === "buy",
      isFormulasTab: this._tab === "formulas",
      isSellTab: this._tab === "sell",
      categories,
      searchQuery: this._searchQuery,
      filterMinLvl: this._filterMinLvl,
      filterMaxLvl: this._filterMaxLvl,
      hasLevelFilter: this._filterMinLvl !== "" || this._filterMaxLvl !== "",
      gmConfigOpen: this._gmConfigOpen,
      quickDiscounts,
      themes,
      rarities,
      stockMinLevel: this._stockMinLevel,
      stockLevel: this._stockLevel,
      stockCount: this._stockCount,
      isStocking: this._isStocking,
      isVar0: Number(cfg.variedRangePct) === 0,
      isVar10: Number(cfg.variedRangePct) === 10,
      isVar20: Number(cfg.variedRangePct) === 20,
      isVar30: Number(cfg.variedRangePct) === 30,
      shopItems,
      shopItemsCount: shopItems.length,
      hasShopItems: shopItems.length > 0,
      shopFormulas,
      shopFormulasCount: shopFormulas.length,
      hasShopFormulas: shopFormulas.length > 0,
      sellItems,
      hasSellItems: sellItems.length > 0,
      sellFormulas,
      hasSellFormulas: sellFormulas.length > 0
    };
  }

  /* ----------------------------------------------------------------------- */
  /* DOM Input & Drag-and-Drop Listeners                                     */
  /* ----------------------------------------------------------------------- */

  _onRender(context, options) {
    super._onRender?.(context, options);
    this._bindUiHooks();
    const root = this.element;
    if (!root) return;

    const scrollEl = root.querySelector(".shop-scroll-body");
    if (scrollEl && this._savedScrollTop > 0) scrollEl.scrollTop = this._savedScrollTop;

    // Merchant & Buyer selectors
    const merchSel = root.querySelector("[data-shop-select='merchant']");
    if (merchSel) {
      merchSel.addEventListener("change", () => {
        this._merchantId = merchSel.value;
        this._savedScrollTop = 0;
        this.render({ force: false });
      });
    }
    const buyerSel = root.querySelector("[data-shop-select='buyer']");
    if (buyerSel) {
      buyerSel.addEventListener("change", () => {
        this._buyerId = buyerSel.value;
        this.render({ force: false });
      });
    }
    const showAllBuyersEl = root.querySelector("[data-shop-opt='showAllBuyers']");
    if (showAllBuyersEl) {
      showAllBuyersEl.addEventListener("change", () => {
        this._showAllBuyers = Boolean(showAllBuyersEl.checked);
        this.render({ force: false });
      });
    }

    // Restore focus for search or level filter inputs across live filtering
    if (this._restoreFocusTarget) {
      const targetEl = root.querySelector(this._restoreFocusTarget.selector);
      if (targetEl) {
        targetEl.focus();
        if (this._restoreFocusTarget.pos != null) {
          try { targetEl.setSelectionRange(this._restoreFocusTarget.pos, this._restoreFocusTarget.pos); } catch { /* ignore */ }
        }
      }
      this._restoreFocusTarget = null;
    }

    // Search input
    const searchEl = root.querySelector("[data-shop-search]");
    if (searchEl) {
      searchEl.addEventListener("input", () => {
        this._searchQuery = searchEl.value;
        this._restoreFocusTarget = { selector: "[data-shop-search]", pos: searchEl.selectionStart ?? searchEl.value.length };
        this.render({ force: false });
      });
    }

    // Level Min / Max filter inputs
    const minLvlFilterEl = root.querySelector("[data-shop-filter='minLvl']");
    if (minLvlFilterEl) {
      minLvlFilterEl.addEventListener("input", () => {
        this._filterMinLvl = minLvlFilterEl.value;
        this._restoreFocusTarget = { selector: "[data-shop-filter='minLvl']", pos: null };
        this.render({ force: false });
      });
    }
    const maxLvlFilterEl = root.querySelector("[data-shop-filter='maxLvl']");
    if (maxLvlFilterEl) {
      maxLvlFilterEl.addEventListener("input", () => {
        this._filterMaxLvl = maxLvlFilterEl.value;
        this._restoreFocusTarget = { selector: "[data-shop-filter='maxLvl']", pos: null };
        this.render({ force: false });
      });
    }

    // GM Config drawer open state
    const gmDetails = root.querySelector(".shop-gm-drawer");
    if (gmDetails) {
      gmDetails.addEventListener("toggle", () => {
        this._gmConfigOpen = gmDetails.open;
      });
    }

    // GM Shop Config inputs -> save to merchant actor flags
    if (game.user?.isGM) {
      for (const el of root.querySelectorAll("[data-shop-cfg]")) {
        const key = el.dataset.shopCfg;
        el.addEventListener("change", async () => {
          const merchant = this._merchantId ? game.actors?.get(this._merchantId) : null;
          if (!merchant) return;
          const cfg = getShopConfig(merchant);
          cfg[key] = el.type === "checkbox" ? Boolean(el.checked) : Number(el.value);
          await merchant.setFlag(MODULE_ID, "shopConfig", cfg);
          game.socket?.emit(SOCKET_EVENT, { type: "merchantShopSync" });
          this.render({ force: false });
        });
      }

      // Trait modifier draft inputs
      const traitNameEl = root.querySelector("[data-shop-trait='name']");
      if (traitNameEl) {
        traitNameEl.addEventListener("input", () => { this._draftTrait = traitNameEl.value; });
        traitNameEl.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            MerchantShopApp._onAddTraitModifier.call(this);
          }
        });
      }
      const traitPctEl = root.querySelector("[data-shop-trait='pct']");
      if (traitPctEl) {
        traitPctEl.addEventListener("input", () => { this._draftTraitPct = Number(traitPctEl.value) || 0; });
      }

      // Quick stock controls
      const themeEl = root.querySelector("[data-shop-stock='theme']");
      if (themeEl) themeEl.addEventListener("change", () => { this._stockTheme = themeEl.value; });
      const minLvlEl = root.querySelector("[data-shop-stock='minLevel']");
      if (minLvlEl) minLvlEl.addEventListener("change", () => { this._stockMinLevel = Math.max(0, Math.min(20, Number(minLvlEl.value) || 0)); });
      const lvlEl = root.querySelector("[data-shop-stock='level']");
      if (lvlEl) lvlEl.addEventListener("change", () => { this._stockLevel = Math.max(0, Math.min(20, Number(lvlEl.value) || 0)); });
      const rarityEl = root.querySelector("[data-shop-stock='rarity']");
      if (rarityEl) rarityEl.addEventListener("change", () => { this._stockRarity = rarityEl.value || "common"; });
      const cntEl = root.querySelector("[data-shop-stock='count']");
      if (cntEl) cntEl.addEventListener("change", () => { this._stockCount = Math.max(1, Math.min(50, Number(cntEl.value) || 15)); });

      // Drag & Drop stocking directly onto the shop window!
      const dropZone = root.querySelector(".shop-root");
      if (dropZone) {
        dropZone.addEventListener("dragover", (e) => {
          e.preventDefault();
          dropZone.classList.add("is-dragover");
        });
        dropZone.addEventListener("dragleave", () => dropZone.classList.remove("is-dragover"));
        dropZone.addEventListener("drop", async (e) => {
          e.preventDefault();
          dropZone.classList.remove("is-dragover");
          const merchant = this._merchantId ? game.actors?.get(this._merchantId) : null;
          if (!merchant) return;

          let data = null;
          try {
            const raw = e.dataTransfer?.getData("text/plain");
            if (raw) data = JSON.parse(raw);
          } catch {
            return;
          }
          if (!data || data.type !== "Item" || !data.uuid) return;
          const doc = await fromUuid(data.uuid).catch(() => null);
          if (!doc || doc.documentName !== "Item" || !PHYSICAL_TYPES.has(doc.type)) return;

          if (this._tab === "formulas") {
            const cfg = getShopConfig(merchant);
            const srcUuid = getSourceCompendiumUuid(doc);
            if (!cfg.stockedFormulas.some(f => f.uuid === srcUuid)) {
              cfg.stockedFormulas.push({
                uuid: srcUuid,
                name: doc.name,
                img: doc.img || "icons/svg/scroll.svg",
                level: Number(doc.level ?? doc.system?.level?.value ?? 0),
                rarity: doc.rarity || doc.system?.traits?.rarity || "common",
                traits: Array.from(getItemTraitSet(doc))
              });
              await merchant.setFlag(MODULE_ID, "shopConfig", cfg);
              ui.notifications?.info(`Added "${doc.name}" formula to ${merchant.name}.`);
              game.socket?.emit(SOCKET_EVENT, { type: "merchantShopSync" });
              this.render({ force: false });
            }
          } else {
            const copy = doc.toObject();
            delete copy._id;
            await merchant.createEmbeddedDocuments("Item", [copy]);
            ui.notifications?.info(`Stocked "${doc.name}" in ${merchant.name}.`);
            game.socket?.emit(SOCKET_EVENT, { type: "merchantShopSync" });
            this.render({ force: false });
          }
        });
      }
    }
  }

  /* ----------------------------------------------------------------------- */
  /* Action Handlers                                                         */
  /* ----------------------------------------------------------------------- */

  static async _onCreateMerchant() {
    if (!game.user?.isGM) return;
    const name = await foundry.applications.api.DialogV2.prompt({
      window: { title: "Create New PF2e Merchant Shop" },
      content: `<div class="form-group"><label>Shop / Merchant Name</label><input type="text" name="shopName" value="Village General Store" autofocus /></div>`,
      ok: {
        label: "Create Shop",
        callback: (_e, btn) => btn.form?.elements?.shopName?.value?.trim() || "New Merchant Shop"
      },
      rejectClose: false
    });
    if (!name) return;

    const created = await Actor.create({
      name,
      type: "loot",
      img: "icons/svg/chest.svg",
      ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
      system: { lootSheetType: "Merchant" },
      flags: { [MODULE_ID]: { shopConfig: { ...DEFAULT_SHOP_CONFIG } } }
    });
    if (created) {
      this._merchantId = created.id;
      this._gmConfigOpen = true;
      ui.notifications?.info(`Created Merchant Shop "${created.name}".`);
      this.render({ force: false });
    }
  }

  static _onOpenMerchantSheet() {
    const merchant = this._merchantId ? game.actors?.get(this._merchantId) : null;
    merchant?.sheet?.render?.({ force: true });
  }

  static async _onShareWithPlayers() {
    if (!game.user?.isGM || !this._merchantId) return;
    const merchant = game.actors?.get(this._merchantId);
    if (!merchant) return;
    const defaultOwn = merchant.ownership?.default ?? CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE;
    if (defaultOwn < CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER) {
      await merchant.update({ "ownership.default": CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER });
    }
    game.socket?.emit(SOCKET_EVENT, { type: "merchantShopOpen", merchantId: merchant.id });
    ui.notifications?.info(`Opened "${merchant.name}" for connected players!`);
  }

  static _onSwitchTab(_e, target) {
    const tab = target.dataset.tab;
    if (tab === "buy" || tab === "formulas" || tab === "sell") {
      this._tab = tab;
      this._savedScrollTop = 0;
      this.render({ force: false });
    }
  }

  static _onSelectCategory(_e, target) {
    this._category = target.dataset.cat || "all";
    this.render({ force: false });
  }

  static async _onSetQuickDiscount(_e, target) {
    if (!game.user?.isGM || !this._merchantId) return;
    const merchant = game.actors?.get(this._merchantId);
    if (!merchant) return;
    const cfg = getShopConfig(merchant);
    cfg.globalModifierPct = Number(target.dataset.val) || 0;
    await merchant.setFlag(MODULE_ID, "shopConfig", cfg);
    game.socket?.emit(SOCKET_EVENT, { type: "merchantShopSync" });
    this.render({ force: false });
  }

  static async _onAddTraitModifier() {
    if (!game.user?.isGM || !this._merchantId) return;
    const merchant = game.actors?.get(this._merchantId);
    if (!merchant) return;
    const slug = normalizeTraitSlug(this._draftTrait);
    const pct = Math.max(-90, Math.min(300, Math.round(Number(this._draftTraitPct) || 0)));
    if (!slug) {
      ui.notifications?.warn("Choose or type a PF2e trait (e.g. talisman, staff, potion, rune).");
      return;
    }
    if (pct === 0) {
      ui.notifications?.warn("Enter a non-zero % discount or markup (e.g. -20 or +15).");
      return;
    }
    const cfg = getShopConfig(merchant);
    const existing = cfg.traitModifiers.find(t => t.trait === slug);
    if (existing) existing.pct = pct;
    else cfg.traitModifiers.push({ trait: slug, pct });
    this._draftTrait = "";
    await merchant.setFlag(MODULE_ID, "shopConfig", cfg);
    game.socket?.emit(SOCKET_EVENT, { type: "merchantShopSync" });
    this.render({ force: false });
  }

  static async _onRemoveTraitModifier(_e, target) {
    if (!game.user?.isGM || !this._merchantId) return;
    const merchant = game.actors?.get(this._merchantId);
    if (!merchant) return;
    const slug = normalizeTraitSlug(target.dataset.trait);
    const cfg = getShopConfig(merchant);
    cfg.traitModifiers = cfg.traitModifiers.filter(t => t.trait !== slug);
    await merchant.setFlag(MODULE_ID, "shopConfig", cfg);
    game.socket?.emit(SOCKET_EVENT, { type: "merchantShopSync" });
    this.render({ force: false });
  }

  static _onClearLevelFilter() {
    this._filterMinLvl = "";
    this._filterMaxLvl = "";
    this.render({ force: false });
  }

  static async _onRollVariedPrices() {
    if (!game.user?.isGM || !this._merchantId) return;
    const merchant = game.actors?.get(this._merchantId);
    if (!merchant) return;
    const cfg = getShopConfig(merchant);
    const range = Number(cfg.variedRangePct) || 20;
    cfg.variedRangePct = range;

    const offsets = {};
    const step = 5;
    const rollOffset = () => {
      const steps = Math.max(1, Math.floor(range / step));
      return (Math.floor(Math.random() * (steps * 2 + 1)) - steps) * step;
    };
    for (const item of merchant.items || []) {
      if (PHYSICAL_TYPES.has(item.type) && !isCoinTreasure(item)) {
        offsets[`item:${item.id}`] = rollOffset();
        if (cfg.offerStockAsFormulas && CRAFTABLE_TYPES.has(item.type)) {
          const srcUuid = getSourceCompendiumUuid(item);
          if (srcUuid && offsets[`formula:${srcUuid}`] === undefined) {
            offsets[`formula:${srcUuid}`] = rollOffset();
          }
        }
      }
    }
    for (const f of cfg.stockedFormulas) {
      if (f?.uuid) offsets[`formula:${f.uuid}`] = rollOffset();
    }
    cfg.variedOffsets = offsets;
    await merchant.setFlag(MODULE_ID, "shopConfig", cfg);
    game.socket?.emit(SOCKET_EVENT, { type: "merchantShopSync" });
    ui.notifications?.info(`Rolled fresh varied market prices (±${range}%) for ${merchant.name}.`);
    this.render({ force: false });
  }

  static async _onClearCustomPrices() {
    if (!game.user?.isGM || !this._merchantId) return;
    const merchant = game.actors?.get(this._merchantId);
    if (!merchant) return;
    const cfg = getShopConfig(merchant);
    cfg.customPricesCp = {};
    cfg.variedOffsets = {};
    await merchant.setFlag(MODULE_ID, "shopConfig", cfg);
    game.socket?.emit(SOCKET_EVENT, { type: "merchantShopSync" });
    ui.notifications?.info("Cleared all custom prices and market fluctuations.");
    this.render({ force: false });
  }

  static async _onEditCustomPrice(_e, target) {
    if (!game.user?.isGM || !this._merchantId) return;
    const merchant = game.actors?.get(this._merchantId);
    if (!merchant) return;
    const priceKey = target.dataset.priceKey;
    const itemName = target.dataset.itemName || "Item";
    const currentText = target.dataset.currentPrice || "";
    if (!priceKey) return;

    const result = await foundry.applications.api.DialogV2.prompt({
      window: { title: `Custom Price: ${itemName}` },
      content: `
        <div class="form-group">
          <label>Custom Price (e.g. 12 gp, 5 sp, 2 gp 5 sp — leave blank to reset to automatic)</label>
          <input type="text" name="priceStr" value="${escapeHtml(currentText)}" autofocus />
        </div>`,
      ok: {
        label: "Save Price",
        callback: (_e, btn) => btn.form?.elements?.priceStr?.value ?? ""
      },
      rejectClose: false
    });
    if (result === null || result === undefined) return;

    const cfg = getShopConfig(merchant);
    if (!String(result).trim()) {
      delete cfg.customPricesCp[priceKey];
    } else {
      const cp = parsePriceToCp(result);
      if (cp === null) {
        ui.notifications?.warn("Could not parse price. Try e.g. '15 gp', '5 sp', or '2 gp 5 sp'.");
        return;
      }
      cfg.customPricesCp[priceKey] = cp;
    }

    await merchant.setFlag(MODULE_ID, "shopConfig", cfg);
    game.socket?.emit(SOCKET_EVENT, { type: "merchantShopSync" });
    this.render({ force: false });
  }

  static async _onRemoveShopItem(_e, target) {
    if (!game.user?.isGM || !this._merchantId) return;
    const merchant = game.actors?.get(this._merchantId);
    const item = merchant?.items?.get(target.dataset.itemId);
    if (!item) return;
    await item.delete();
    game.socket?.emit(SOCKET_EVENT, { type: "merchantShopSync" });
    this.render({ force: false });
  }

  static async _onRemoveShopFormula(_e, target) {
    if (!game.user?.isGM || !this._merchantId) return;
    const merchant = game.actors?.get(this._merchantId);
    if (!merchant) return;
    const uuid = target.dataset.formulaUuid;
    const cfg = getShopConfig(merchant);
    cfg.stockedFormulas = cfg.stockedFormulas.filter(f => f.uuid !== uuid);
    await merchant.setFlag(MODULE_ID, "shopConfig", cfg);
    game.socket?.emit(SOCKET_EVENT, { type: "merchantShopSync" });
    this.render({ force: false });
  }

  static async _onInspectItem(_e, target) {
    const uuid = target.dataset.uuid;
    if (!uuid) return;
    const doc = await fromUuid(uuid).catch(() => null);
    doc?.sheet?.render?.({ force: true });
  }

  static async _onAutoStockShop() {
    if (!game.user?.isGM || !this._merchantId || this._isStocking) return;
    const merchant = game.actors?.get(this._merchantId);
    if (!merchant) return;

    const pack = game.packs?.get("pf2e.equipment-srd");
    if (!pack) {
      ui.notifications?.warn("Could not find the pf2e.equipment-srd compendium.");
      return;
    }

    this._isStocking = true;
    this.render({ force: false });

    try {
      const index = await pack.getIndex({
        fields: ["type", "img", "system.level.value", "system.traits.rarity", "system.traits.value", "system.price.value", "system.category", "system.group", "system.usage.value"]
      });
      const minLvl = Math.max(0, Math.min(20, Number(this._stockMinLevel) || 0));
      const maxLvl = Math.max(minLvl, Math.min(20, Number(this._stockLevel) || 0));
      const rarityMode = this._stockRarity || "common";
      const rarityLabel = STOCK_RARITIES.find(r => r.id === rarityMode)?.label || "Common Only";

      const candidates = [];
      for (const entry of index) {
        if (!PHYSICAL_TYPES.has(entry.type) || entry.type === "treasure") continue;
        const rarity = entry.system?.traits?.rarity || "common";
        if (!matchesStockRarity(rarity, rarityMode)) continue;
        const lvl = Number(entry.system?.level?.value ?? 0);
        if (lvl < minLvl || lvl > maxLvl) continue;
        if (priceObjToCp(entry.system?.price?.value) <= 0) continue;

        const traits = Array.isArray(entry.system?.traits?.value) ? entry.system.traits.value : [];
        if (this._stockTheme === "alchemist" && entry.type !== "consumable") continue;
        if (this._stockTheme === "blacksmith" && entry.type !== "weapon" && entry.type !== "armor" && entry.type !== "shield") continue;
        if (this._stockTheme === "magic" && !traits.includes("magical") && !traits.includes("invested") && entry.type !== "consumable") continue;
        if (this._stockTheme === "formulas" && !CRAFTABLE_TYPES.has(entry.type)) continue;

        candidates.push(entry);
      }

      if (!candidates.length) {
        ui.notifications?.warn(`No matching PF2e items found for Level ${minLvl}–${maxLvl} (${rarityLabel}).`);
        return;
      }

      // Shuffle & sample
      for (let i = candidates.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
      }
      const picked = candidates.slice(0, Math.min(candidates.length, Number(this._stockCount) || 15));

      if (this._stockTheme === "formulas") {
        const cfg = getShopConfig(merchant);
        const existing = new Set(cfg.stockedFormulas.map(f => f.uuid));
        let added = 0;
        for (const entry of picked) {
          const uuid = entry.uuid || `Compendium.pf2e.equipment-srd.Item.${entry._id}`;
          if (existing.has(uuid)) continue;
          existing.add(uuid);
          cfg.stockedFormulas.push({
            uuid,
            name: entry.name,
            img: entry.img || "icons/svg/scroll.svg",
            level: Number(entry.system?.level?.value ?? 0),
            rarity: entry.system?.traits?.rarity || "common",
            traits: Array.from(getItemTraitSet(entry))
          });
          added++;
        }
        await merchant.setFlag(MODULE_ID, "shopConfig", cfg);
        this._tab = "formulas";
        ui.notifications?.info(`Stocked ${added} PF2e crafting formulas (Lvl ${minLvl}–${maxLvl}, ${rarityLabel}) in ${merchant.name}.`);
      } else {
        const docs = await Promise.all(picked.map(e => pack.getDocument(e._id).catch(() => null)));
        const toCreate = [];
        for (const doc of docs) {
          if (!doc) continue;
          const obj = doc.toObject();
          delete obj._id;
          if (obj.type === "consumable") {
            obj.system = obj.system || {};
            obj.system.quantity = Math.floor(Math.random() * 4) + 2; // 2–5 stocked consumables
          }
          toCreate.push(obj);
        }
        if (toCreate.length) await merchant.createEmbeddedDocuments("Item", toCreate);
        ui.notifications?.info(`Stocked ${toCreate.length} items (Lvl ${minLvl}–${maxLvl}, ${rarityLabel}) in ${merchant.name}.`);
      }
      game.socket?.emit(SOCKET_EVENT, { type: "merchantShopSync" });
    } catch (err) {
      console.error("PF2e Awesome GM Utilities | Quick stock failed:", err);
      ui.notifications?.error("Could not auto-stock shop. Check console for details.");
    } finally {
      this._isStocking = false;
      this.render({ force: false });
    }
  }

  async _dispatchTx(payload) {
    if (!this._merchantId || !this._buyerId) {
      ui.notifications?.warn("Select both a Merchant Shop and a Character first.");
      return;
    }
    const fullPayload = { ...payload, merchantId: this._merchantId, buyerId: this._buyerId };

    if (game.user?.isActiveGM) {
      const res = await executeShopTransaction(fullPayload);
      if (res.ok) {
        ui.notifications?.info(res.message);
        game.socket?.emit(SOCKET_EVENT, { type: "merchantShopSync" });
      } else {
        ui.notifications?.warn(res.error);
      }
      this.render({ force: false });
      return;
    }

    if (!game.users?.activeGM) {
      ui.notifications?.warn("A Gamemaster must be online to complete shop purchases.");
      return;
    }

    game.socket?.emit(SOCKET_EVENT, {
      type: "merchantShopTx",
      requesterId: game.user.id,
      payload: fullPayload
    });
  }

  static async _onBuyItem(_e, target) {
    const itemId = target.dataset.itemId;
    const row = target.closest(".shop-item-row");
    const qtyInput = row?.querySelector(".shop-qty-input");
    const qty = Math.max(1, Number(qtyInput?.value) || 1);
    await this._dispatchTx({ txType: "buyItem", itemId, qty });
  }

  static async _onBuyFormula(_e, target) {
    await this._dispatchTx({
      txType: "buyFormula",
      formulaUuid: target.dataset.formulaUuid,
      formulaName: target.dataset.formulaName,
      level: Number(target.dataset.level || 0)
    });
  }

  static async _onSellItem(_e, target) {
    const itemId = target.dataset.itemId;
    const row = target.closest(".shop-item-row");
    const qtyInput = row?.querySelector(".shop-qty-input");
    const qty = Math.max(1, Number(qtyInput?.value) || 1);
    await this._dispatchTx({ txType: "sellItem", itemId, qty });
  }

  static async _onSellFormula(_e, target) {
    await this._dispatchTx({
      txType: "sellFormula",
      formulaUuid: target.dataset.formulaUuid,
      formulaName: target.dataset.formulaName,
      level: Number(target.dataset.level || 0)
    });
  }
}
