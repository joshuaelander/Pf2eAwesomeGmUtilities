# PF2e Awesome GM Utilities — Wiki

This guide covers how to use each utility in **PF2e Awesome GM Utilities** and what each setting does.

All GM tools can be opened from the **Session GM Utilities** and **Planning GM Utilities** button groups on the left Scene Controls bar, from the auto-created `PF2e Awesome GM Utilities` macro folder, or with the keyboard shortcuts listed at the bottom of this page.

---

## Contents

1. [Music & SFX Sound Pad](#1-music--sfx-sound-pad)
2. [Session Scene Switcher](#2-session-scene-switcher)
3. [Resource & Subsystem Tracker (+ Floating HUD)](#3-resource--subsystem-tracker--floating-hud)
4. [Party Placement](#4-party-placement)
5. [Map Pins & Scene Links](#5-map-pins--scene-links)
6. [AP Journal Styler](#6-ap-journal-styler)
7. [PF2e Quick-Reference GM Screen](#7-pf2e-quick-reference-gm-screen)
8. [PF2e Character Checker](#8-pf2e-character-checker)
9. [PF2e Level Planner](#9-pf2e-level-planner)
10. [Quick File Browser & Batch Uploader (GM Only)](#10-quick-file-browser--batch-uploader-gm-only)
11. [Floating GM Sticky Notes (GM Only)](#11-floating-gm-sticky-notes-gm-only)
12. [Combat Tracker](#12-combat-tracker)
13. [Quick Shapes & Area Effects (GM Only)](#13-quick-shapes--area-effects-gm-only)
14. [Better PF2e Shop & Merchant UI](#14-better-pf2e-shop--merchant-ui)
15. [Party Loot Generator (GM Only)](#15-party-loot-generator-gm-only)
16. [AP Player's Guide Generator (GM Only)](#16-ap-players-guide-generator-gm-only)
17. [Custom Item & Rule Element Builder (GM Only)](#17-custom-item--rule-element-builder-gm-only)
18. [Monster & Hazard Builder (GM Only)](#18-monster--hazard-builder-gm-only)
19. [Performance Profiler (GM Only)](#19-performance-profiler-gm-only)
20. [Module Settings](#20-module-settings)
21. [Default Keybindings](#21-default-keybindings)

---

## 1. Music & SFX Sound Pad

Open with `Shift + M`, the **GM Utilities** menu, or the **Sound Pad** button at the top of the Playlists sidebar.

- **Banks & Slots:** Comes with four starter tabs (Combat, Ambience, Tavern & Town, SFX), and you can add, rename, or delete tabs anytime.
- **Drag-and-Drop Setup:** Drag any track or playlist from Foundry's Playlists sidebar directly onto a slot to map it.
- **Playback Modes:** Edit any slot to choose how it behaves:
  - **Looping Music:** Plays continuously until stopped or replaced by another music track.
  - **Toggle:** Click once to play, click again to stop.
  - **One-Shot (SFX):** Plays once and stops on its own.
  - **Restart on Press:** Starts over from the beginning every time you click it.
- **Private GM Preview (Headphone Icon):** Click the headphone icon on a slot to preview the track quietly in your own headphones without playing it to players. Click **Go Live** on the bottom playback bar when you want to switch it over to the whole table.
- **Playback Controls:** The bottom dock lets you pause/resume, scrub through the track timeline, skip ±10 seconds, and adjust individual track volume alongside the master volume bar and **Stop All** button at the top.
- **Crossfading:** When **Auto-Stop Other Music** is enabled in settings, starting a new music track smoothly fades out the previous one.

---

## 2. Session Scene Switcher

Open with `Shift + S`, the **GM Utilities** menu, or the **Scene Switcher** button at the top of the Scenes sidebar.

- **Build a Session List:** Drag scenes from Foundry's Scenes sidebar or top navigation bar into the window, add your currently viewed scene, import navigated scenes, or pick scenes from the dropdown. Removing a scene from the list only removes it from your session queue—it does not delete the scene.
- **Scene Actions:**
  - **View:** Switch your own screen to the map privately while players stay where they are.
  - **Activate:** Make the scene active for everyone.
  - **Pull Players:** Move all connected players onto that scene.
  - **Day / Night Toggle:** Flip a scene between daylight and dark night lighting in one click.
- **Active Scene Banner:** Shows whichever scene is currently active, whether combat is running, and a quick button to pull everyone there.

---

## 3. Resource & Subsystem Tracker (+ Floating HUD)

Open the full tracker manager with `Shift + R` or the **GM Utilities** menu. Toggle the floating on-screen HUD with `Shift + H` (works for both GMs and players).

### Tracker Types
- **Numeric Counter:** Simple `+1 / -1 / +5 / -5` counter for rations, torches, ammo, or supplies.
- **Progress Bar:** Horizontal progress bar for Victory Points, milestones, or research.
- **Radial Clock:** Circular 4, 6, 8, 10, or 12-segment clock for heists, chases, infiltration, or countdown doom timers. Click any slice to jump straight to that value.
- **Affliction Stages:** Multi-stage tracker for diseases, poisons, and curses with save DCs, onset, and stage notes.
- **Reputation & NPC Attitude:** Built-in PF2e Reputation (`-50` to `+50`) and NPC Attitude (Hostile to Helpful) trackers.

### Handy Workflows
- **Link to a Character:** Tie any tracker to a specific PC to display their portrait and name (useful for individual poisons, diseases, or stress).
- **Quick Affliction Import:** Drag an affliction/ability from a monster sheet or compendium straight into the tracker, or paste stat-block text into the **Parse & Auto-Fill** box to fill out the DC and stages automatically.
- **Post to Chat:** Click the chat icon on any tracker to share its current status in chat.

### Floating Trackers HUD
- **Pin & Share:** Pin any tracker to show it in the floating HUD, and toggle the **Eye** icon if you want players to see it live on their screens too.
- **Player Controls:** Players can drag the HUD anywhere on their screen, collapse it to a compact header, or close it with `X` / `Shift + H` (if closed, it stays closed until they reopen it).
- **Reset Position:** Use the reset button in the HUD header if the widget ever ends up off-screen.

---

## 4. Party Placement

Trigger from the **GM Utilities** menu or the **Place Party** macro.

1. Click the tool.
2. Click anywhere on the active map.
3. All active party characters are placed in a clean grid formation centered on where you clicked. Tokens already on the scene are moved; missing ones are spawned automatically.

---

## 5. Map Pins & Scene Links

Connect overland maps, city maps, and dungeon levels to one another with clickable pins.

- **Create a Pin:** Drag any scene from the Scenes sidebar straight onto the map, or use the **Place Scene Link Pin** button/macro to pick a scene and click where to place it. You can also link a scene from the configuration window of any existing map note.
- **Use a Pin:** Double-click a pin (or single-click if enabled in settings) to open the transition menu with **View Scene (Private)**, **Activate Scene**, **Activate & Place Party**, **Open Journal**, and **Scene Config** options.
- **Modifier Shortcuts:** Hold `Shift` to activate immediately, `Ctrl` to view privately, or `Alt` to open Scene Config.

---

## 6. AP Journal Styler

Open by clicking the **Feather** icon on the journal editor toolbar, or from the **GM Utilities** menu.

- **Adventure Path Templates:** Insert read-aloud boxed text, GM callouts (Treasure, Tactics, Hazards, Investigation, XP Award, Secrets), GM-only hidden text blocks, two-column layouts, and encounter headers.
- **Entity & Map Cards:** Search your world for scenes, creatures, or items to generate formatted cards with thumbnails, stats, and clickable links. Clicking a map card link opens the Scene Transition menu.
- **Skill Check Tables:** Pick any PF2e skill, Perception, or save and a DC to generate either a 4-degree results table (Critical Success through Critical Failure) or an inline `@Check[...]` tag.
- **Inserting:** Drag templates or previews straight into an open journal page, or click **Insert into Journal** to drop them at your cursor.

---

## 7. PF2e Quick-Reference GM Screen

Open with `Shift + G` or the **GM Utilities** menu.

- **7 Reference Tabs:** Covers common PF2e Remaster rules, conditions, DCs, actions, skills, exploration/downtime, encounter building, and GM Core treasure/scaling tables.
- **Live Search & Customize:** Filter across every tab at once, or open the Customize drawer to hide cards you don't need.
- **Built-In Calculators:** Includes Quick DC & Counteract calculators, an Encounter XP budget builder, Focus Level sync, and clickable Condition popouts.

---

## 8. PF2e Character Checker

Open from the **GM Utilities** menu, the macro, or the checklist button on a character sheet.

- **Party Audit:** Check every PC in the party for missing Ancestry, Heritage, Background, Class, Deity, Languages, Attribute Boosts, empty Feat slots, Trained Skills, Skill Increases, Lore skills, Crafting/Alchemist formulas, and Spellcasting Entries. Supports Dual Class, Free Archetype, Ancestry Paragon, and Gradual Ability Boosts.
- **Whisper Checklist:** Send a clean summary of missing items directly to the owning player with one click.
- **Character Sheet Guides:** Shows compact progress reminders on the Character, Skills, Spellcasting, Feats, and Crafting tabs (can be toggled off in settings).
- **Auto-Create & Sync Spellcasting:** Detects spellcasting from primary class, dual class, and archetype dedications (plus Focus spell features) and lets you create or sync missing spellcasting entries and slot counts without wiping prepared spells.
- **Compendium Browser Quick-Add:** Adds a lightweight **Add** button and target-character bar inside PF2e's native Compendium Browser (**Feats**, **Spells** including Spell Preparation, **Crafting Formulas**, and **Equipment** rows without Take/Buy) for both GMs and Players. Automatically slots Feats into the clicked or matching empty slot, adds Spells into the chosen Spellcasting Entry, adds Formulas straight to Known Formulas when opened from the Crafting tab, and supports auto-closing after adding Feats (ON by default) or Spells & Equipment (OFF by default).

---

## 9. PF2e Level Planner

Enabled by default (can be turned off in Module Settings). GMs and players can open it from the Utilities menu, Character Sheets, or PF2e Character Checker.

- **Level 1–20 Roadmap:** Plan feats, spells, attribute boosts, skill increases, INT bonus skills/languages, and formulas across levels 1–20 using your character's live PF2e class and variant rules (including Dual Class, Free Archetype, Ancestry Paragon, Gradual Ability Boosts, and homebrew classes).
- **Compendium Picking:** Open PF2e's Compendium Browser pre-filtered for any feat slot or spell rank and drag items onto future levels, or use the built-in Quick Pick search.
- **Guided Level-Up:** Apply your planned choices for the next level in one step. If you raise a character's level directly on their sheet, it will also ask if you want to apply the saved plan for that level.
- **Revert to Earlier Level:** Roll a character back to any lower level while saving their previous boosts, feats, skills, spells, and formulas into the planner so you can adjust and re-apply cleanly.

---

## 10. Quick File Browser & Batch Uploader (GM Only)

Open with `Shift + F` or the **GM Utilities** menu.

- **Fast Browsing:** Browse your Foundry data folders without opening a sheet, save labeled folder bookmarks, create subfolders, and filter files instantly.
- **Inline Previews:** View image thumbnails and play audio or video files directly inside the browser.
- **Batch Upload:** Drag and drop multiple files from your computer straight into the current folder to upload them in sequence.
- **Subfolder Media Scanner:** Scan nested subfolders on demand to find images, audio, or video buried deep in a folder tree.

---

## 11. Floating GM Sticky Notes (GM Only)

Press `Shift + N` or click the Sticky Note button in the **GM Utilities** menu to pop open a fresh note anywhere on screen.

- **Quick & Uncluttered:** Drag by the top bar, double-click the bar to collapse/expand, resize from the corner, pick a color accent, or adjust note opacity.
- **Timestamps & Links:** Click **Stamp** to insert the current time (or active Combat Round and Turn). Drag any Actor, Item, Scene, or Journal onto a note to insert a clickable `@UUID` link.
- **Stay Open Across Reloads:** Any reminder notes you leave open on screen automatically come back after a page refresh.
- **Send to Journal:** Click **Journal** (or `Shift + Click` to skip the prompt) to save the note into a dated page (`YYYY-MM-DD`) inside your **GM Session Notes** journal (or any world journal you choose). By default, the sticky note closes itself once archived—you can change this in Module Settings if you prefer to keep notes open after sending.

---

## 12. Combat Tracker

Enabled by default (can be turned off in Module Settings). It only appears while a combat encounter is active.

- **Top-Center Carousel:** Shows turn order across the top of the screen with left and right control rails pinned in place so **Next**, **Prev**, **Start**, **Roll Initiative**, and **End Combat** never get cut off in large fights.
- **Collapsible Bar:** Collapse the dock down to a compact bar showing the current round, active combatant, Delay, and Next Turn buttons.
- **Player Visibility:** Matches token permissions and bar/name settings—hidden enemies stay hidden from players, and enemy HP bars follow whatever the token allows. Defeated combatants are greyed out, and an optional subtle red tint marks wounded combatants at 25% HP or below.
- **Card Controls & Interactions:**
  - **Click a card:** Pan to and select that token.
  - **Double-click a card:** Open the character/NPC sheet (if permitted).
  - **Right-click or `Shift + Click`:** Target/untarget the token (adds a red `TARGET` badge).
  - **Hover a card:** Highlights the token on the canvas and shows a compact stat/condition tooltip (HP, AC, Speed, Perception, and active PF2e conditions/effects for GMs/observers).
- **Delay & Rejoin:** Click the hourglass button on the active turn to delay and move on. Delayed combatants appear in a small **Delayed** tray underneath the dock with **Rejoin** (slots right after the current combatant so they go next once the current turn finishes), a **Rejoin After…** picker to choose any other combatant, and a **Cancel** button. Players can request a rejoin for their own characters too.
- **Customization Options (in Module Settings):**
  - **Card Image Source:** Use Portrait (default), Token, or Portrait for PCs Only.
  - **Background Opacity (%):** Fade the outer dock backdrop all the way down to `0%` so the portrait cards and buttons float directly over the map.
  - **Active Turn Size & Position:** Make the active turn card Subtle, Prominent, or Extra Large, and place it on the Left Side or Centered in the carousel.
  - **Visual Toggles:** Show/hide rolled initiative numbers on cards, toggle the optional yellow active-turn border, toggle the near-death crimson tint, and toggle the optional turn slide animation.

---

## 13. Quick Shapes & Area Effects (GM Only)

Open from the **Session GM Utilities** menu, the Regions toolbar, or an optional custom shortcut in Configure Controls. Lets you place PF2e measured shapes and tactical zones on the map without digging through region menus.

- **Shapes & PF2e Sizes:** Pick **Burst**, **Emanation**, **90° Cone**, **Line** (5, 10, or 15 ft wide), or **Square / Box**, choose a quick PF2e size or type a custom distance, pick a color, and choose **Everyone** or **GM Only** visibility.
- **Placing Shapes:** Click **Place on Canvas** to place with a live preview (scroll wheel rotates cones and lines; right-click or press `ESC` to cancel), or click **On Token** to center a burst, emanation, or square directly on the selected token (with an optional **Follow Selected Token** toggle).
- **Advanced Area Effects (Hidden by Default):** Expand **Advanced: Area Effects** when you need more than a plain shape:
  - **Area of Darkness:** Choose between **Rank 2 (Darkvision Sees)** using native region darkness so darkvision tokens still see inside while normal/low-light vision sees pitch black, or **Rank 4 (Magical Darkness)** which also automatically applies PF2e **Concealed** to tokens inside (Greater Darkvision ignores concealment). Includes a 1-click **Fix Scene Global Light Threshold** button if your current map's Global Illumination is overriding region darkness.
  - **Difficult Terrain:** Adds Difficult Terrain (×2) or Greater Difficult Terrain (×3) ground movement cost directly to the region (ignoring Flight).
  - **Fog / Obscuring Mist:** Automatically applies PF2e **Concealed** (DC 5) or **Hidden** (DC 11) to tokens inside the fog (including tokens already standing there when you drop it) and automatically removes it when they leave or when the fog is deleted.
  - **Area of Damage & Sickness / Poison Cloud:** Automatically triggers targeted PF2e chat cards (`@Check` / `@Damage`) when tokens enter or start/end their turn inside, with a 1-click **Apply Condition** button (or optional auto-apply condition on entry + automatic **Concealed** inside poison clouds).
  - **Bright Light / Torch & Custom Zones:** Drop quick light sources or custom zones that can automatically apply any common PF2e condition while a token is inside.
- **Active on Scene List:** Any Quick Shapes placed on the current scene appear at the bottom with buttons to pan/ping them, toggle player visibility, re-post their chat card, delete one (removing its linked darkness or light automatically), or **Clear All** without touching normal scene regions.

---

## 14. Better PF2e Shop & Merchant UI

Open from the **Session GM Utilities** menu (**Merchant Shop**) or the `PF2e Merchant Shop` macro. Runs directly on native PF2e Merchant (`loot`) actors so your stock, player coins, and crafting formulas always stay in sync with Foundry.

- **Create & Stock Shops Fast:** Click **New Shop** to create a PF2e Merchant actor in one click, drag items straight from your Items sidebar or Compendium onto the shop window (dropping on the **Formulas** tab adds a Crafting Formula), or use **Quick Stock from PF2e Equipment** by theme (General Goods, Alchemist, Blacksmith, Magic Shop, Formula Scribe), **Min / Max Level**, and **Rarity** (*Common Only*, *Up to Uncommon*, *Up to Rare*, *Any Rarity*, *Uncommon Only*, or *Rare Only*).
- **Discounts, Markups, Trait Rules, Custom & Varied Prices:** Open the collapsible **GM Pricing, Discounts & Auto-Stock** drawer to set separate **Buy Price Modifiers** (Global, Consumables, Gear & Arms, Formulas), **Trait Discounts / Markups** (e.g. `talisman -20%`, `staff -15%`, `rune +10%`), and **Sell Payout Rates** (independent rates for **Gear & Arms**, **Consumables**, and **Formulas**). Click the tag icon on any row to set an exact custom price (such as `12 gp` or `5 sp`), or turn on **Varied Market Prices** (`±10% / ±20% / ±30%`) and click **Roll Prices** to generate fluctuating prices.
- **Level & Search Filtering + Crafting Formulas:** Players and GMs can filter items and formulas by **Min / Max Level** and search by name. Formulas use official **PF2e Remaster Table 6-13** pricing by item level (plus shop/trait modifiers or custom prices), add directly to the character's Crafting tab, and support selling items or known formulas on the **Sell to Merchant** tab.
- **Open for Players & Chat Receipts:** Click **Open for Players** to pop the shop open on all connected players' screens (and automatically ensure Observer access). Purchases and sales are executed safely through the active GM with optional formatted chat receipts.

---

## 15. Party Loot Generator (GM Only)

Open from the **Planning GM Utilities** menu (**Party Loot Generator**) or the `PF2e Party Loot Generator` macro. Zero background hooks—only scans on demand. Includes two tabs sharing your active party selector:

### Tab 1 — Generate Hoard
- **Smart Per-PC Profiling:** Inspects each selected party PC's top skills (prioritizing skills that don't yet have an item bonus), spellcasting traditions (Arcane/Divine/Occult/Primal), weapon groups, armor/shield usage, crafting/alchemy, darkvision, and already-owned gear—automatically skipping fundamental runes so you get interesting loot.
- **Curate & Reroll:** Every suggested item displays a short reason badge (e.g. `+1 Medicine (gap)`, `Arcane Staff`, `Weapon Property Rune`, `Shield Upgrade`, `Grants Darkvision`). Click any item name to inspect its sheet, uncheck items you don't want, adjust quantities, or click the dice button on any row (or **Reroll PC**) to swap in the next best match.
- **PF2e Table 10-9 Treasure Budget Meter:** Compares your selected Permanent items, Consumables, and Bonus Coins against PF2e GM Core Table 10-9 (Encounter Hoard, Half-Level, or Full Level scaled to party size), with a 1-click **Fill to Budget** button for coins.
- **Drop into Loot Chests or Merchant Shops:** Create a brand-new PF2e Loot actor (with optional Observer sharing) or append the selected loot directly into any existing Loot Chest or Merchant Shop actor.

### Tab 2 — Swap AP Loot
- **Scan AP Sources:** Select any combination of **World Loot & Merchant Actors**, **Scenes & NPC Actor Folders**, and **World Journals** (`@UUID[...]` item links) to find Adventure Path treasure.
- **Automatic Story-Item Protection:** **Unique** items and **0-value** items (plot keys, clues, story tokens), as well as coins and fundamental runes, are automatically protected, skipped during scanning, and double-checked before any actor edit so they are never swapped.
- **Side-by-Side Tailored Swaps:** Flags which AP items already fit the party (**Keep?**) vs. poor-fit gear (**Swap**) and recommends same-level (±1 fallback), same-kind (Permanent ↔ Permanent, Consumable ↔ Consumable), similar-price replacements tailored to your party. Switch the Target PC or click the dice icon to cycle alternates while watching the live **GP Delta**.
- **Three Outputs:** **Swap In-Place** directly on Loot/NPC actors (with a full confirmation preview), create a **Replacement Chest** Loot actor, or generate a GM-only **GM Swap Sheet** journal mapping each original AP item to its tailored replacement.

---

## 16. AP Player's Guide Generator (GM Only)

Open from the **Planning GM Utilities** toolbar menu (or the `PF2e Player's Guide Generator` macro). Scans your campaign or Adventure Path to help players build characters that fit the adventure without spoiling it.

- **Pick What to Scan:** Select any combination of World Journals, Scenes (reads placed NPCs, hazards, and scene lighting), Actor Folders, or Adventure Compendium Packs. Enable **Scan linked creatures in Journals** to also inspect `@UUID[...]` creature links directly from chapter text.
- **Spoiler-Free Analysis:** Aggregates skill check frequencies (`@Check[...]`), Lore skills, languages, common creature themes, haunt/trap balance, level range, helpful damage types/materials (from weaknesses and resistance bypasses), and build watch-outs (common immunities, frequent saving throws, dark environments).
- **Curate Before Creating:** Toggle off any item that would spoil a late-campaign twist, click any skill's priority badge to adjust **Strong / Rec / Useful**, and add your own intro blurb or house rules (such as Free Archetype or starting town notes).
- **Generate Journal:** Click **Generate Player's Guide Journal** to create a formatted Foundry Journal Entry. Leave **Share with Players immediately** unchecked to review it privately first, or check it to grant Observer permission right away.

---

## 17. Custom Item & Rule Element Builder (GM Only)

Open from the **Planning GM Utilities** menu (**Custom Item Builder**) or the `PF2e Custom Item & Rule Builder` macro. Lets you build homebrew PF2e items, relics, and rule elements visually without having to memorize JSON keys.

- **Build New or Edit Existing:** Create a new Worn/Held Item, Weapon, Armor, Consumable, Effect, Feat/Boon, or Relic (with aspect & Minor/Major/Grand gift helpers), **or** drag any existing item from your Items sidebar or a player's sheet onto the top panel to edit its rules directly.
- **1-Click Starter Rules:** Instantly add common rules like skill bonuses, `+5 ft` speed, `+1d6` fire damage, level-scaling resistance, Darkvision, Fly speed, critical-hit roll notes, toggleable glowing light, or a Relic Gift starter bundle.
- **Visual Rule Editor:** Configure `FlatModifier`, `DamageDice`, `Resistance`, `Weakness`, `Immunity`, `Sense`, `BaseSpeed`, `RollOption` (sheet toggle switches), `Note`, `TokenLight`, `GrantItem` (drag-and-drop any feat/condition/item to auto-fill its UUID), and Languages.
- **Easy Toggle Wiring:** Adding a **Toggle Switch** (`RollOption`) automatically makes it selectable in the **When Active** dropdown of every other rule on the item so activated powers and relic gifts work with zero manual predicate typing.
- **Create, Give, or Copy JSON:** Create the item in your Items sidebar, drop it straight onto the selected token's inventory, save updated rules back onto an existing item, or expand **Live PF2e JSON Preview** to copy clean JSON.

---

## 18. Monster & Hazard Builder (GM Only)

Open from the **Planning GM Utilities** menu (**Monster & Hazard Builder**) or the `PF2e Monster & Hazard Builder` macro. Combines a **Hazard Builder** and a **Monster Builder** in one lightweight window backed by official PF2e Remaster GM Core tables.

### Hazard Builder Tab (Levels −1 to 20)
- **Build New or Load Existing:** Build a custom hazard from scratch using starter presets **or** load any existing World, Scene Token, or Compendium Hazard (via dropdown, **From Selected Token**, or drag-and-drop) to customize its DCs, Disable options, Routine, and effects, then **Save Over** or **Create New Copy**.
- **Starter Presets:** 1-click starting templates for **Falling Wood**, **Rushing Water**, **Smelly Corpses**, **Blade / Dart Trap**, **Hidden Pit**, **Restless Haunt**, **Arcane Rune**, or a **Blank Hazard**—each scales cleanly to whatever level you pick.
- **Simple vs. Complex & Physical Body:** Toggle Simple (single trigger) vs. Complex (initiative + routine), mark obvious environmental hazards as auto-detected, and turn off **Has Physical Body** for intangible hazards (like carrion fumes, rushing water, or haunts).
- **GM Core Tables & Overrides:** Pick Low / High / Extreme tiers for Stealth DC, Disable DC, AC, Saves, Save DC, Attack Bonus, and Simple/Complex Damage (with Hardness, HP, and Broken Threshold calculated automatically), or type a custom override into any field.
- **Clickable PF2e Rolls:** Trigger effects, Disable text, and Routines automatically convert `{damage}`, `{save}`, and `{cond:Prone}` / `{cond:Sickened:1}` placeholders into native PF2e `@Check[...]`, `@Damage[...]`, and condition `@UUID` links.

### Monster Builder Tab (Levels −1 to 24)
- **Build New or Load Existing:** Build a custom monster from scratch **or** load any existing World, Canvas Token, or Compendium NPC (via the dropdown, **From Selected Token**, or drag-and-drop) to tweak its stats, strikes, and abilities, then either **Save Over** the original World/Token actor or **Create New Copy** (preserving its portrait, gear, lore, and existing spells).
- **Role Roadmaps:** 1-click starting profiles for **Brute**, **Soldier**, **Skirmisher**, **Sniper**, **Spellcaster**, **Boss / Solo**, **Trickster**, or **Blank**, setting official GM Core tiers for AC, HP, Perception, Saves, Ability Modifiers, Speed, Skills, and default Strikes.
- **Mix-and-Match Abilities Kit:** Pick from role-suggested and categorized curated PF2e abilities (Reactive Strike, Grab, Improved Grab, Knockdown, Push, Wide Swipe, Sneak Attack, Pack Attack, Pounce, Trample, Constrict, Engulf, Ferocity, Fast Healing, Breath Weapon, Frightful Presence, Stench Aura, Scent, Tremorsense, and more) whose DCs, damage dice, and condition links scale automatically to the monster's level—**or** switch to the **PF2e Glossary** tab to search and attach official `pf2e.bestiary-ability-glossary-srd` abilities, or compose a custom ability with 1-click scaled `@Check` / `@Damage` tag buttons.
- **Optional Spellcasting & Map Placement:** Enable spellcasting to generate a native PF2e `spellcastingEntry` with level-scaled Spell DC, Spell Attack, slots, and optional auto-filled common spells from `pf2e.spells-srd`. Click **Create** to open the new Actor sheet or **Create & Place on Map** to click directly on the canvas.

---

## 19. Performance Profiler (GM Only)

Enabled by default and strictly GM-only (can be turned off in Module Settings). Press `Shift + P` or click the gauge icon in **Planning GM Utilities**.

- **Overview & Mini HUD:** Shows current FPS, frame time, memory usage, stutters above your configured threshold, and an optional tiny floating HUD pill.
- **Modules Leaderboard:** Lists active modules by errors, stutters, hook time, asset size, and stored data size, with a shortcut to Manage Modules.
- **Hook Profiler & Spikes:** Run a 10-second burst or live profile to see which modules spike during movement, combat, or opening sheets.
- **PF2e World Audit:** Scans for common slowdowns like oversized chat logs, heavy scenes (walls, lights, tokens, image sizes), and bloated actors.
- **Errors Log & Export:** Tracks module errors and lets you copy a plain text summary report to your clipboard.

---

## 20. QoL Improvements

Toggleable quality-of-life enhancements under **Module Settings → QoL Improvements** with zero idle overhead when disabled:

- **Icon-Only Sheet Header Buttons (GM & Players, Client Setting):** Collapses text labels on crowded Actor, Item, and Journal sheet header bars (such as Tokenizer, Gallery, Animations, Prototype Token, Configure, Scale, and Close) down to clean icons while automatically preserving hover tooltips (`data-tooltip` / `aria-label`). Any module button that lacks an icon keeps its text label automatically so nothing becomes invisible.
- **Right-Click Move to Folder & Bulk Move (GM Only):** Right-click any World Actor, Item, Scene, Journal Entry, Macro, RollTable, Playlist, or Card Stack in the sidebar and choose **Move to Folder...** to send it to any nested folder (or back to the Root Directory) without dragging across long directories. Expand **Bulk Move Additional ...** inside the dialog—or right-click any sidebar folder and choose **Bulk Move Items Here...**—to filter (Root Only, Same Folder, All, or specific folder + search) and move multiple documents in a single batch.

---

## 21. Module Settings

Found under **Game Settings → Configure Settings → PF2e Awesome GM Utilities**. Settings are organized into top-level sections matching the sidebar menus (**Session GM Utilities**, **Planning GM Utilities**, **QoL Improvements**, and **Macros & General**), and every feature has its own **Enable** toggle:

| Group | Section | Setting | Default | What It Does |
| :--- | :--- | :--- | :--- | :--- |
| **Session GM Utilities** | PF2e GM Screen | Enable PF2e GM Screen | On | Enables PF2e GM Screen (`Shift + G`), toolbar button, and macro. |
| **Session GM Utilities** | Sound Pad | Enable Sound Pad | On | Enables Sound Pad, its Playlists button, `Shift + M`, and macros. |
| **Session GM Utilities** | Sound Pad | Auto-Stop Other Music Tracks | On | Fades out currently playing background music when starting a new music track. |
| **Session GM Utilities** | Sound Pad | Default Fade Duration | `1.5s` | Crossfade length in seconds between music tracks. |
| **Session GM Utilities** | Sound Pad | Sound Pad Default Volume | `40%` | Starting volume for newly mapped slots. |
| **Session GM Utilities** | Sound Pad | Use Existing Track Volume on Drop | On | Keeps a Foundry playlist sound's existing volume when dragged onto a slot. |
| **Session GM Utilities** | Sound Pad | Sound Pad Opacity | `100%` | Adjusts Sound Pad window transparency. |
| **Session GM Utilities** | Scene Switcher | Enable Scene Switcher | On | Enables Scene Switcher, its Scenes button, `Shift + S`, and history tracking. |
| **Session GM Utilities** | Scene Switcher | Scene Switcher Opacity | `100%` | Adjusts Scene Switcher window transparency. |
| **Session GM Utilities** | Place Party | Enable Place Party | On | Enables the Place Party toolbar button and macro. |
| **Session GM Utilities** | Quick Shapes | Enable Quick Shapes | On | Enables Quick Shapes; turn off to hide toolbar buttons and unregister all hooks. |
| **Session GM Utilities** | Merchant Shop | Enable Merchant Shop | On | Enables Merchant Shop and player storefronts; turn off to unregister all socket listeners. |
| **Session GM Utilities** | GM Sticky Note | Enable GM Sticky Note | On | Enables floating GM Sticky Notes (`Shift + N`), toolbar button, and macro. |
| **Session GM Utilities** | GM Sticky Note | Keep Sticky Notes Open After Sending to Journal | Off | Keeps sticky notes open on screen after archiving instead of removing them. |
| **Session GM Utilities** | Resource Tracker & Trackers HUD | Enable Resource Tracker & Trackers HUD | On | Enables Resource Tracker and the floating Trackers HUD (`Shift + R` / `Shift + H`). |
| **Session GM Utilities** | Resource Tracker & Trackers HUD | Resource Tracker Opacity | `100%` | Adjusts Resource Tracker window transparency. |
| **Session GM Utilities** | Combat Tracker | Enable Combat Tracker | On | Turns on the top-center Combat Tracker during active combat. |
| **Session GM Utilities** | Combat Tracker | Near-Death Crimson Tint | On | Adds a subtle red tint to living combatants at 25% HP or below. |
| **Session GM Utilities** | Combat Tracker | Active Turn Highlight Size | Extra Large | Size of the active combatant's card (Subtle, Prominent, Extra Large). |
| **Session GM Utilities** | Combat Tracker | Active Turn Position | Centered | Place the active turn on the left or centered in the carousel. |
| **Session GM Utilities** | Combat Tracker | Yellow Border on Active Turn | Off | Adds a yellow outline and glow around the active turn card. |
| **Session GM Utilities** | Combat Tracker | Card Image Source | Use Portrait | Choose between Actor Portraits, Token images, or Portraits for PCs Only. |
| **Session GM Utilities** | Combat Tracker | Background Opacity (%) | `0%` | Adjust backdrop transparency (`0%` = floating cards and buttons over the map). |
| **Session GM Utilities** | Combat Tracker | Show Initiative Numbers on Cards | Off | Show or hide rolled initiative badges on cards. |
| **Session GM Utilities** | Combat Tracker | Turn Slide Animation | On | Adds a short slide transition when changing turns. |
| **Planning GM Utilities** | Monster & Hazard Builder | Enable Monster & Hazard Builder | On | Enables Monster & Hazard Builder in Planning GM Utilities and its macro. |
| **Planning GM Utilities** | Party Loot Generator | Enable Party Loot Generator | On | Enables Party Loot Generator in Planning GM Utilities and its macro. |
| **Planning GM Utilities** | Custom Item Builder | Enable Custom Item Builder | On | Enables Custom Item Builder in Planning GM Utilities and its macro. |
| **Planning GM Utilities** | Player's Guide Generator | Enable Player's Guide Generator | On | Enables Player's Guide Generator in Planning GM Utilities and its macro. |
| **Planning GM Utilities** | Scene Links & Map Pins | Enable Scene Links & Map Pins | On | Enables map pin scene transitions, drag-to-pin, and journal scene link menus. |
| **Planning GM Utilities** | Scene Links & Map Pins | Scene Link Default Action | Prompt Dialog | Action when clicking a scene pin (Prompt, View Privately, or Activate). |
| **Planning GM Utilities** | Scene Links & Map Pins | Default Map Pin Icon | Castle | Default icon used when dragging a scene onto the canvas. |
| **Planning GM Utilities** | Scene Links & Map Pins | Single-Click Map Pin Transition | Off | Opens scene link pins on single-click instead of double-click. |
| **Planning GM Utilities** | AP Journal Editor | Enable AP Journal Editor | On | Enables AP Journal Editor and the journal toolbar feather icon. |
| **Planning GM Utilities** | Quick File Browser | Enable Quick File Browser | On | Enables Quick File Browser (`Shift + F`), toolbar button, and macro. |
| **Planning GM Utilities** | PF2e Character Checker | Enable PF2e Character Checker | On | Enables PF2e Character Checker and inline character sheet guides. |
| **Planning GM Utilities** | PF2e Character Checker | Show Character Sheet Completeness Guides | On | Shows inline build progress reminders on PF2e character sheets. |
| **Planning GM Utilities** | PF2e Character Checker | Allow Players to Auto-Add & Sync Spellcasting | On | Lets players use the auto-create/sync spellcasting buttons on their own sheets. |
| **Planning GM Utilities** | PF2e Character Checker | Compendium Browser: Quick-Add Button | On | Adds a lightweight `+ Add` button to PF2e Compendium Browser (Feats, Spells, and Equipment without Take/Buy) for GMs and Players. |
| **Planning GM Utilities** | PF2e Character Checker | Compendium Browser: Auto-Close After Adding Feats | On | Automatically closes the Compendium Browser after quick-adding a Feat. |
| **Planning GM Utilities** | PF2e Character Checker | Compendium Browser: Auto-Close After Adding Spells & Equipment | Off | Automatically closes the Compendium Browser after quick-adding a Spell or Equipment item. |
| **Planning GM Utilities** | PF2e Level Planner | Enable PF2e Level Planner | On | Enables PF2e Level Planner and the guided level-up assistant. |
| **Planning GM Utilities** | Performance Profiler | Enable Performance Profiler | On | Enables Performance Profiler in Planning GM Utilities (`Shift + P`). |
| **Planning GM Utilities** | Performance Profiler | Stutter / Frame Spike Threshold (ms) | `100ms` | Minimum freeze duration before a frame spike is logged. |
| **QoL Improvements** | QoL Improvements | Icon-Only Sheet Header Buttons | On | Collapses Actor, Item, and Journal sheet header buttons to icons with hover tooltips (per-user setting for GM & Players). |
| **QoL Improvements** | QoL Improvements | Right-Click Move to Folder & Bulk Move | On | Adds right-click `Move to Folder...` on World sidebar entries and `Bulk Move Items Here...` on folders (GM-only). |
| **Macros & General** | Macros & General | Auto-Sync GM Utilities Macros | On | Automatically creates and updates macros in the `PF2e Awesome GM Utilities` folder for enabled utilities. |

---

## 22. Default Keybindings

All shortcuts can be changed under **Configure Controls → PF2e Awesome GM Utilities**:

| Utility | Default Shortcut | Who |
| :--- | :--- | :--- |
| Music & SFX Sound Pad | `Shift + M` | GM |
| Session Scene Switcher | `Shift + S` | GM |
| Resource & Subsystem Tracker | `Shift + R` | GM |
| Floating Trackers HUD | `Shift + H` | GM & Players |
| PF2e GM Screen | `Shift + G` | GM |
| Quick File Browser | `Shift + F` | GM |
| GM Sticky Note | `Shift + N` | GM |
| Quick Shapes | *(Unbound by default)* | GM |
| Performance Checker *(when enabled)* | `Shift + P` | GM |
