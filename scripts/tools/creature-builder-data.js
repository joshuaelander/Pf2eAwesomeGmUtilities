/**
 * PF2e Awesome GM Utilities - Monster & Hazard Builder Reference Data
 *
 * Official PF2e Remaster GM Core numerical curves for:
 *  - Building Creatures (Levels -1 to 24): AC, HP, Saves, Perception, Ability Mods,
 *    Skills, Strike Attack, Strike Damage, Area Damage, Spell/Ability DC, Resistances
 *  - Building Hazards (Levels -1 to 20): Stealth & Disable DCs, AC, Saves, Hardness,
 *    HP / Broken Threshold, Simple & Complex Attack, Save DC, and Damage
 *  - Starter Hazard Presets (Falling Wood, Rushing Water, Smelly Corpses, Traps, Haunts)
 *  - Monster Role Roadmaps & Curated Mix-and-Match Monster Abilities
 */

/* ------------------------------------------------------------------------- */
/* 1. OFFICIAL PF2E GM CORE CREATURE TABLES (LEVELS -1 TO 24)                */
/* ------------------------------------------------------------------------- */

export const CREATURE_TABLES = {
  "-1": {
    ac: { extreme: 18, high: 15, moderate: 14, low: 12 },
    saves: { extreme: 9, high: 8, moderate: 5, low: 2, terrible: 0 },
    hp: { extreme: 11, high: 9, moderate: 8, low: 6 },
    atk: { extreme: 10, high: 8, moderate: 6, low: 4 },
    dmg: { extreme: "1d6+1", high: "1d4+1", moderate: "1d4", low: "1d4" },
    dc: { extreme: 19, high: 16, moderate: 13, low: 11 },
    skill: { extreme: 8, high: 5, moderate: 4, low: 2 },
    ability: { extreme: 3, high: 3, moderate: 2, low: 0, terrible: -5 },
    areaLimited: "1d6", areaUnlimited: "1d4",
    res: { high: 1, low: 1 }, fastHeal: 1
  },
  0: {
    ac: { extreme: 19, high: 16, moderate: 15, low: 13 },
    saves: { extreme: 10, high: 9, moderate: 6, low: 3, terrible: 1 },
    hp: { extreme: 24, high: 19, moderate: 15, low: 12 },
    atk: { extreme: 10, high: 8, moderate: 6, low: 4 },
    dmg: { extreme: "1d6+3", high: "1d6+2", moderate: "1d4+2", low: "1d4+1" },
    dc: { extreme: 19, high: 16, moderate: 13, low: 11 },
    skill: { extreme: 9, high: 6, moderate: 5, low: 3 },
    ability: { extreme: 3, high: 3, moderate: 2, low: 0, terrible: -5 },
    areaLimited: "2d6", areaUnlimited: "1d6",
    res: { high: 2, low: 1 }, fastHeal: 2
  },
  1: {
    ac: { extreme: 19, high: 16, moderate: 15, low: 13 },
    saves: { extreme: 11, high: 10, moderate: 7, low: 4, terrible: 2 },
    hp: { extreme: 32, high: 25, moderate: 20, low: 15 },
    atk: { extreme: 11, high: 9, moderate: 7, low: 5 },
    dmg: { extreme: "1d8+4", high: "1d6+3", moderate: "1d6+2", low: "1d4+2" },
    dc: { extreme: 20, high: 17, moderate: 14, low: 12 },
    skill: { extreme: 10, high: 7, moderate: 6, low: 4 },
    ability: { extreme: 4, high: 3, moderate: 2, low: 0, terrible: -5 },
    areaLimited: "2d6", areaUnlimited: "1d6",
    res: { high: 3, low: 2 }, fastHeal: 2
  },
  2: {
    ac: { extreme: 21, high: 18, moderate: 17, low: 15 },
    saves: { extreme: 12, high: 11, moderate: 8, low: 5, terrible: 3 },
    hp: { extreme: 48, high: 38, moderate: 30, low: 23 },
    atk: { extreme: 13, high: 11, moderate: 9, low: 7 },
    dmg: { extreme: "1d12+4", high: "1d10+4", moderate: "1d8+4", low: "1d6+3" },
    dc: { extreme: 22, high: 18, moderate: 15, low: 13 },
    skill: { extreme: 11, high: 8, moderate: 7, low: 5 },
    ability: { extreme: 4, high: 3, moderate: 2, low: 1, terrible: -5 },
    areaLimited: "3d6", areaUnlimited: "2d6",
    res: { high: 5, low: 3 }, fastHeal: 3
  },
  3: {
    ac: { extreme: 22, high: 19, moderate: 18, low: 16 },
    saves: { extreme: 14, high: 12, moderate: 9, low: 6, terrible: 4 },
    hp: { extreme: 70, high: 56, moderate: 45, low: 34 },
    atk: { extreme: 14, high: 12, moderate: 10, low: 8 },
    dmg: { extreme: "1d12+8", high: "1d10+6", moderate: "1d8+6", low: "1d6+5" },
    dc: { extreme: 23, high: 20, moderate: 17, low: 14 },
    skill: { extreme: 13, high: 10, moderate: 9, low: 7 },
    ability: { extreme: 5, high: 4, moderate: 3, low: 1, terrible: -5 },
    areaLimited: "4d6", areaUnlimited: "2d6",
    res: { high: 6, low: 3 }, fastHeal: 4
  },
  4: {
    ac: { extreme: 24, high: 21, moderate: 20, low: 18 },
    saves: { extreme: 15, high: 14, moderate: 11, low: 8, terrible: 6 },
    hp: { extreme: 94, high: 75, moderate: 60, low: 45 },
    atk: { extreme: 16, high: 14, moderate: 12, low: 9 },
    dmg: { extreme: "2d10+7", high: "2d8+5", moderate: "2d6+5", low: "2d4+4" },
    dc: { extreme: 25, high: 21, moderate: 18, low: 15 },
    skill: { extreme: 15, high: 12, moderate: 10, low: 8 },
    ability: { extreme: 5, high: 4, moderate: 3, low: 1, terrible: -5 },
    areaLimited: "5d6", areaUnlimited: "3d6",
    res: { high: 7, low: 4 }, fastHeal: 5
  },
  5: {
    ac: { extreme: 25, high: 22, moderate: 21, low: 19 },
    saves: { extreme: 17, high: 15, moderate: 12, low: 9, terrible: 7 },
    hp: { extreme: 118, high: 94, moderate: 75, low: 56 },
    atk: { extreme: 17, high: 15, moderate: 13, low: 11 },
    dmg: { extreme: "2d12+7", high: "2d8+7", moderate: "2d6+6", low: "2d4+6" },
    dc: { extreme: 26, high: 22, moderate: 19, low: 16 },
    skill: { extreme: 16, high: 13, moderate: 11, low: 9 },
    ability: { extreme: 5, high: 4, moderate: 3, low: 2, terrible: -5 },
    areaLimited: "6d6", areaUnlimited: "3d6",
    res: { high: 8, low: 4 }, fastHeal: 5
  },
  6: {
    ac: { extreme: 27, high: 24, moderate: 23, low: 21 },
    saves: { extreme: 18, high: 17, moderate: 14, low: 11, terrible: 8 },
    hp: { extreme: 149, high: 119, moderate: 95, low: 71 },
    atk: { extreme: 19, high: 17, moderate: 15, low: 12 },
    dmg: { extreme: "2d12+10", high: "2d8+9", moderate: "2d6+8", low: "2d4+7" },
    dc: { extreme: 27, high: 24, moderate: 21, low: 18 },
    skill: { extreme: 18, high: 15, moderate: 13, low: 11 },
    ability: { extreme: 6, high: 5, moderate: 3, low: 2, terrible: -5 },
    areaLimited: "7d6", areaUnlimited: "4d6",
    res: { high: 9, low: 5 }, fastHeal: 6
  },
  7: {
    ac: { extreme: 28, high: 25, moderate: 24, low: 22 },
    saves: { extreme: 20, high: 18, moderate: 15, low: 12, terrible: 10 },
    hp: { extreme: 180, high: 144, moderate: 115, low: 86 },
    atk: { extreme: 20, high: 18, moderate: 16, low: 13 },
    dmg: { extreme: "2d12+12", high: "2d10+9", moderate: "2d8+8", low: "2d6+6" },
    dc: { extreme: 29, high: 25, moderate: 22, low: 19 },
    skill: { extreme: 20, high: 17, moderate: 15, low: 12 },
    ability: { extreme: 6, high: 5, moderate: 4, low: 2, terrible: -5 },
    areaLimited: "8d6", areaUnlimited: "4d6",
    res: { high: 10, low: 5 }, fastHeal: 8
  },
  8: {
    ac: { extreme: 30, high: 27, moderate: 26, low: 24 },
    saves: { extreme: 21, high: 19, moderate: 16, low: 13, terrible: 11 },
    hp: { extreme: 211, high: 169, moderate: 135, low: 101 },
    atk: { extreme: 22, high: 20, moderate: 18, low: 15 },
    dmg: { extreme: "2d12+15", high: "2d10+11", moderate: "2d8+9", low: "2d6+8" },
    dc: { extreme: 30, high: 26, moderate: 23, low: 20 },
    skill: { extreme: 21, high: 18, moderate: 16, low: 13 },
    ability: { extreme: 6, high: 5, moderate: 4, low: 2, terrible: -5 },
    areaLimited: "9d6", areaUnlimited: "5d6",
    res: { high: 11, low: 6 }, fastHeal: 10
  },
  9: {
    ac: { extreme: 31, high: 28, moderate: 27, low: 25 },
    saves: { extreme: 23, high: 21, moderate: 18, low: 15, terrible: 12 },
    hp: { extreme: 243, high: 194, moderate: 155, low: 116 },
    atk: { extreme: 23, high: 21, moderate: 19, low: 16 },
    dmg: { extreme: "2d12+17", high: "2d10+13", moderate: "2d8+11", low: "2d6+9" },
    dc: { extreme: 32, high: 28, moderate: 25, low: 22 },
    skill: { extreme: 23, high: 20, moderate: 18, low: 15 },
    ability: { extreme: 7, high: 5, moderate: 4, low: 3, terrible: -5 },
    areaLimited: "10d6", areaUnlimited: "5d6",
    res: { high: 12, low: 6 }, fastHeal: 10
  },
  10: {
    ac: { extreme: 33, high: 30, moderate: 29, low: 27 },
    saves: { extreme: 24, high: 22, moderate: 19, low: 16, terrible: 13 },
    hp: { extreme: 274, high: 219, moderate: 175, low: 131 },
    atk: { extreme: 25, high: 23, moderate: 21, low: 17 },
    dmg: { extreme: "2d12+20", high: "2d12+13", moderate: "2d10+11", low: "2d6+10" },
    dc: { extreme: 33, high: 29, moderate: 26, low: 23 },
    skill: { extreme: 25, high: 22, moderate: 19, low: 16 },
    ability: { extreme: 7, high: 6, moderate: 4, low: 3, terrible: -5 },
    areaLimited: "11d6", areaUnlimited: "6d6",
    res: { high: 13, low: 7 }, fastHeal: 10
  },
  11: {
    ac: { extreme: 34, high: 31, moderate: 30, low: 28 },
    saves: { extreme: 26, high: 24, moderate: 21, low: 18, terrible: 15 },
    hp: { extreme: 305, high: 244, moderate: 195, low: 146 },
    atk: { extreme: 27, high: 24, moderate: 22, low: 19 },
    dmg: { extreme: "2d12+22", high: "2d12+15", moderate: "2d10+12", low: "2d8+10" },
    dc: { extreme: 34, high: 30, moderate: 27, low: 24 },
    skill: { extreme: 26, high: 23, moderate: 21, low: 18 },
    ability: { extreme: 7, high: 6, moderate: 5, low: 3, terrible: -5 },
    areaLimited: "12d6", areaUnlimited: "6d6",
    res: { high: 14, low: 7 }, fastHeal: 12
  },
  12: {
    ac: { extreme: 36, high: 33, moderate: 32, low: 30 },
    saves: { extreme: 27, high: 25, moderate: 22, low: 19, terrible: 16 },
    hp: { extreme: 336, high: 269, moderate: 215, low: 161 },
    atk: { extreme: 28, high: 26, moderate: 24, low: 20 },
    dmg: { extreme: "3d12+19", high: "3d10+14", moderate: "3d8+12", low: "3d6+10" },
    dc: { extreme: 36, high: 32, moderate: 29, low: 26 },
    skill: { extreme: 28, high: 25, moderate: 22, low: 19 },
    ability: { extreme: 8, high: 6, moderate: 5, low: 3, terrible: -5 },
    areaLimited: "13d6", areaUnlimited: "7d6",
    res: { high: 15, low: 8 }, fastHeal: 15
  },
  13: {
    ac: { extreme: 37, high: 34, moderate: 33, low: 31 },
    saves: { extreme: 29, high: 26, moderate: 23, low: 20, terrible: 17 },
    hp: { extreme: 368, high: 294, moderate: 235, low: 176 },
    atk: { extreme: 29, high: 27, moderate: 25, low: 21 },
    dmg: { extreme: "3d12+21", high: "3d10+16", moderate: "3d8+14", low: "3d6+11" },
    dc: { extreme: 37, high: 33, moderate: 30, low: 27 },
    skill: { extreme: 30, high: 27, moderate: 24, low: 20 },
    ability: { extreme: 8, high: 7, moderate: 5, low: 4, terrible: -5 },
    areaLimited: "14d6", areaUnlimited: "7d6",
    res: { high: 15, low: 8 }, fastHeal: 15
  },
  14: {
    ac: { extreme: 39, high: 36, moderate: 35, low: 33 },
    saves: { extreme: 30, high: 28, moderate: 25, low: 22, terrible: 19 },
    hp: { extreme: 399, high: 319, moderate: 255, low: 191 },
    atk: { extreme: 31, high: 29, moderate: 27, low: 23 },
    dmg: { extreme: "3d12+24", high: "3d10+18", moderate: "3d8+15", low: "3d6+13" },
    dc: { extreme: 39, high: 34, moderate: 31, low: 28 },
    skill: { extreme: 31, high: 28, moderate: 25, low: 22 },
    ability: { extreme: 8, high: 7, moderate: 5, low: 4, terrible: -5 },
    areaLimited: "15d6", areaUnlimited: "8d6",
    res: { high: 16, low: 8 }, fastHeal: 15
  },
  15: {
    ac: { extreme: 40, high: 37, moderate: 36, low: 34 },
    saves: { extreme: 32, high: 29, moderate: 26, low: 23, terrible: 20 },
    hp: { extreme: 430, high: 344, moderate: 275, low: 206 },
    atk: { extreme: 32, high: 30, moderate: 28, low: 24 },
    dmg: { extreme: "3d12+26", high: "3d12+17", moderate: "3d10+14", low: "3d6+14" },
    dc: { extreme: 40, high: 36, moderate: 33, low: 30 },
    skill: { extreme: 33, high: 30, moderate: 26, low: 23 },
    ability: { extreme: 9, high: 7, moderate: 6, low: 4, terrible: -5 },
    areaLimited: "16d6", areaUnlimited: "8d6",
    res: { high: 17, low: 9 }, fastHeal: 15
  },
  16: {
    ac: { extreme: 42, high: 39, moderate: 38, low: 36 },
    saves: { extreme: 33, high: 30, moderate: 28, low: 25, terrible: 22 },
    hp: { extreme: 461, high: 369, moderate: 295, low: 221 },
    atk: { extreme: 34, high: 32, moderate: 30, low: 25 },
    dmg: { extreme: "3d12+29", high: "3d12+18", moderate: "3d10+15", low: "3d6+15" },
    dc: { extreme: 41, high: 37, moderate: 34, low: 31 },
    skill: { extreme: 35, high: 32, moderate: 28, low: 24 },
    ability: { extreme: 9, high: 7, moderate: 6, low: 4, terrible: -5 },
    areaLimited: "17d6", areaUnlimited: "9d6",
    res: { high: 18, low: 9 }, fastHeal: 20
  },
  17: {
    ac: { extreme: 43, high: 40, moderate: 39, low: 37 },
    saves: { extreme: 35, high: 32, moderate: 29, low: 26, terrible: 23 },
    hp: { extreme: 493, high: 394, moderate: 315, low: 236 },
    atk: { extreme: 35, high: 33, moderate: 31, low: 27 },
    dmg: { extreme: "3d12+31", high: "3d12+19", moderate: "3d10+16", low: "3d6+16" },
    dc: { extreme: 43, high: 38, moderate: 35, low: 32 },
    skill: { extreme: 36, high: 33, moderate: 29, low: 26 },
    ability: { extreme: 9, high: 8, moderate: 6, low: 4, terrible: -5 },
    areaLimited: "18d6", areaUnlimited: "9d6",
    res: { high: 18, low: 9 }, fastHeal: 20
  },
  18: {
    ac: { extreme: 45, high: 42, moderate: 41, low: 39 },
    saves: { extreme: 36, high: 33, moderate: 30, low: 27, terrible: 24 },
    hp: { extreme: 524, high: 419, moderate: 335, low: 251 },
    atk: { extreme: 37, high: 35, moderate: 33, low: 28 },
    dmg: { extreme: "3d12+34", high: "3d12+20", moderate: "3d10+17", low: "3d6+17" },
    dc: { extreme: 44, high: 40, moderate: 37, low: 34 },
    skill: { extreme: 38, high: 35, moderate: 31, low: 27 },
    ability: { extreme: 10, high: 8, moderate: 6, low: 5, terrible: -5 },
    areaLimited: "19d6", areaUnlimited: "10d6",
    res: { high: 19, low: 10 }, fastHeal: 20
  },
  19: {
    ac: { extreme: 46, high: 43, moderate: 42, low: 40 },
    saves: { extreme: 38, high: 35, moderate: 32, low: 29, terrible: 26 },
    hp: { extreme: 555, high: 444, moderate: 355, low: 266 },
    atk: { extreme: 38, high: 36, moderate: 34, low: 29 },
    dmg: { extreme: "4d12+29", high: "4d10+20", moderate: "4d8+17", low: "4d6+14" },
    dc: { extreme: 46, high: 41, moderate: 38, low: 35 },
    skill: { extreme: 40, high: 37, moderate: 32, low: 28 },
    ability: { extreme: 10, high: 8, moderate: 7, low: 5, terrible: -5 },
    areaLimited: "20d6", areaUnlimited: "10d6",
    res: { high: 20, low: 10 }, fastHeal: 25
  },
  20: {
    ac: { extreme: 48, high: 45, moderate: 44, low: 42 },
    saves: { extreme: 39, high: 36, moderate: 33, low: 30, terrible: 27 },
    hp: { extreme: 586, high: 469, moderate: 375, low: 281 },
    atk: { extreme: 40, high: 38, moderate: 36, low: 31 },
    dmg: { extreme: "4d12+32", high: "4d10+22", moderate: "4d8+19", low: "4d6+15" },
    dc: { extreme: 47, high: 42, moderate: 39, low: 36 },
    skill: { extreme: 41, high: 38, moderate: 34, low: 30 },
    ability: { extreme: 10, high: 9, moderate: 7, low: 5, terrible: -5 },
    areaLimited: "21d6", areaUnlimited: "11d6",
    res: { high: 20, low: 10 }, fastHeal: 25
  },
  21: {
    ac: { extreme: 49, high: 46, moderate: 45, low: 43 },
    saves: { extreme: 41, high: 38, moderate: 35, low: 32, terrible: 28 },
    hp: { extreme: 625, high: 500, moderate: 400, low: 300 },
    atk: { extreme: 41, high: 39, moderate: 37, low: 32 },
    dmg: { extreme: "4d12+34", high: "4d10+24", moderate: "4d8+20", low: "4d6+17" },
    dc: { extreme: 48, high: 44, moderate: 41, low: 38 },
    skill: { extreme: 43, high: 40, moderate: 36, low: 32 },
    ability: { extreme: 11, high: 9, moderate: 7, low: 5, terrible: -5 },
    areaLimited: "22d6", areaUnlimited: "11d6",
    res: { high: 21, low: 11 }, fastHeal: 30
  },
  22: {
    ac: { extreme: 51, high: 48, moderate: 47, low: 45 },
    saves: { extreme: 43, high: 39, moderate: 36, low: 33, terrible: 29 },
    hp: { extreme: 673, high: 538, moderate: 430, low: 323 },
    atk: { extreme: 43, high: 41, moderate: 39, low: 33 },
    dmg: { extreme: "4d12+37", high: "4d10+26", moderate: "4d8+22", low: "4d6+18" },
    dc: { extreme: 50, high: 45, moderate: 42, low: 39 },
    skill: { extreme: 45, high: 42, moderate: 38, low: 33 },
    ability: { extreme: 11, high: 9, moderate: 7, low: 5, terrible: -5 },
    areaLimited: "23d6", areaUnlimited: "12d6",
    res: { high: 22, low: 11 }, fastHeal: 30
  },
  23: {
    ac: { extreme: 52, high: 49, moderate: 48, low: 46 },
    saves: { extreme: 44, high: 40, moderate: 37, low: 34, terrible: 30 },
    hp: { extreme: 719, high: 575, moderate: 460, low: 345 },
    atk: { extreme: 44, high: 42, moderate: 40, low: 35 },
    dmg: { extreme: "4d12+39", high: "4d12+24", moderate: "4d10+20", low: "4d6+19" },
    dc: { extreme: 51, high: 46, moderate: 43, low: 40 },
    skill: { extreme: 47, high: 44, moderate: 40, low: 35 },
    ability: { extreme: 11, high: 10, moderate: 8, low: 6, terrible: -5 },
    areaLimited: "24d6", areaUnlimited: "12d6",
    res: { high: 23, low: 12 }, fastHeal: 35
  },
  24: {
    ac: { extreme: 54, high: 51, moderate: 50, low: 48 },
    saves: { extreme: 46, high: 42, moderate: 38, low: 36, terrible: 32 },
    hp: { extreme: 781, high: 625, moderate: 500, low: 375 },
    atk: { extreme: 46, high: 44, moderate: 42, low: 36 },
    dmg: { extreme: "4d12+42", high: "4d12+26", moderate: "4d10+22", low: "4d6+21" },
    dc: { extreme: 52, high: 48, moderate: 45, low: 42 },
    skill: { extreme: 49, high: 46, moderate: 42, low: 37 },
    ability: { extreme: 12, high: 10, moderate: 8, low: 6, terrible: -5 },
    areaLimited: "25d6", areaUnlimited: "13d6",
    res: { high: 24, low: 12 }, fastHeal: 40
  }
};

/* ------------------------------------------------------------------------- */
/* 2. OFFICIAL PF2E GM CORE HAZARD TABLES (LEVELS -1 TO 20)                  */
/*    Tables 2-13 (Stealth/Disable), 2-15 (Defenses), 2-16 (Offense)         */
/* ------------------------------------------------------------------------- */

export const HAZARD_TABLES = {
  "-1": {
    dc: { extreme: 18, high: 15, low: 12 },
    ac: { extreme: 18, high: 15, low: 12 },
    save: { extreme: 9, high: 8, low: 2 },
    hardness: 3, hp: 12,
    saveDc: { extreme: 19, high: 16, low: 13 },
    simpleAtk: { extreme: 11, high: 9, low: 6 },
    complexAtk: { extreme: 10, high: 8, low: 6 },
    simpleDmg: { extreme: "2d6+3", high: "2d4+2", low: "1d6+2" },
    complexDmg: { extreme: "1d6+1", high: "1d4+1", low: "1d4" }
  },
  0: {
    dc: { extreme: 19, high: 16, low: 13 },
    ac: { extreme: 19, high: 16, low: 13 },
    save: { extreme: 10, high: 9, low: 3 },
    hardness: 4, hp: 16,
    saveDc: { extreme: 19, high: 16, low: 13 },
    simpleAtk: { extreme: 12, high: 10, low: 6 },
    complexAtk: { extreme: 10, high: 8, low: 6 },
    simpleDmg: { extreme: "2d8+4", high: "2d6+3", low: "1d8+3" },
    complexDmg: { extreme: "1d8+2", high: "1d6+2", low: "1d4+2" }
  },
  1: {
    dc: { extreme: 20, high: 17, low: 14 },
    ac: { extreme: 19, high: 16, low: 13 },
    save: { extreme: 11, high: 10, low: 4 },
    hardness: 5, hp: 20,
    saveDc: { extreme: 20, high: 17, low: 14 },
    simpleAtk: { extreme: 13, high: 11, low: 7 },
    complexAtk: { extreme: 11, high: 9, low: 7 },
    simpleDmg: { extreme: "2d8+7", high: "2d6+5", low: "2d4+4" },
    complexDmg: { extreme: "1d8+4", high: "1d6+3", low: "1d6+2" }
  },
  2: {
    dc: { extreme: 21, high: 18, low: 15 },
    ac: { extreme: 21, high: 18, low: 15 },
    save: { extreme: 12, high: 11, low: 5 },
    hardness: 6, hp: 26,
    saveDc: { extreme: 22, high: 18, low: 15 },
    simpleAtk: { extreme: 15, high: 13, low: 9 },
    complexAtk: { extreme: 13, high: 11, low: 9 },
    simpleDmg: { extreme: "2d10+9", high: "2d8+7", low: "2d6+5" },
    complexDmg: { extreme: "1d10+5", high: "1d8+4", low: "1d6+3" }
  },
  3: {
    dc: { extreme: 23, high: 20, low: 17 },
    ac: { extreme: 22, high: 19, low: 16 },
    save: { extreme: 14, high: 12, low: 6 },
    hardness: 8, hp: 34,
    saveDc: { extreme: 23, high: 20, low: 17 },
    simpleAtk: { extreme: 16, high: 14, low: 10 },
    complexAtk: { extreme: 14, high: 12, low: 10 },
    simpleDmg: { extreme: "2d10+13", high: "2d10+9", low: "2d8+6" },
    complexDmg: { extreme: "1d10+6", high: "1d10+5", low: "1d8+4" }
  },
  4: {
    dc: { extreme: 25, high: 22, low: 18 },
    ac: { extreme: 24, high: 21, low: 18 },
    save: { extreme: 15, high: 14, low: 8 },
    hardness: 10, hp: 42,
    saveDc: { extreme: 25, high: 21, low: 18 },
    simpleAtk: { extreme: 18, high: 16, low: 12 },
    complexAtk: { extreme: 16, high: 14, low: 12 },
    simpleDmg: { extreme: "4d8+12", high: "3d10+11", low: "2d10+9" },
    complexDmg: { extreme: "2d8+6", high: "2d6+6", low: "2d4+5" }
  },
  5: {
    dc: { extreme: 26, high: 23, low: 20 },
    ac: { extreme: 25, high: 22, low: 19 },
    save: { extreme: 17, high: 15, low: 9 },
    hardness: 12, hp: 50,
    saveDc: { extreme: 26, high: 22, low: 19 },
    simpleAtk: { extreme: 19, high: 17, low: 13 },
    complexAtk: { extreme: 17, high: 15, low: 13 },
    simpleDmg: { extreme: "4d8+18", high: "3d10+14", low: "2d10+11" },
    complexDmg: { extreme: "2d8+9", high: "2d6+8", low: "2d4+6" }
  },
  6: {
    dc: { extreme: 28, high: 25, low: 21 },
    ac: { extreme: 27, high: 24, low: 21 },
    save: { extreme: 18, high: 17, low: 11 },
    hardness: 14, hp: 58,
    saveDc: { extreme: 27, high: 24, low: 21 },
    simpleAtk: { extreme: 21, high: 19, low: 15 },
    complexAtk: { extreme: 19, high: 17, low: 15 },
    simpleDmg: { extreme: "4d10+18", high: "4d8+16", low: "3d8+12" },
    complexDmg: { extreme: "2d10+9", high: "2d8+8", low: "2d6+7" }
  },
  7: {
    dc: { extreme: 30, high: 27, low: 23 },
    ac: { extreme: 28, high: 25, low: 22 },
    save: { extreme: 20, high: 18, low: 12 },
    hardness: 15, hp: 62,
    saveDc: { extreme: 29, high: 25, low: 22 },
    simpleAtk: { extreme: 22, high: 20, low: 16 },
    complexAtk: { extreme: 20, high: 18, low: 16 },
    simpleDmg: { extreme: "4d10+20", high: "4d8+18", low: "3d8+14" },
    complexDmg: { extreme: "2d10+10", high: "2d8+9", low: "2d6+8" }
  },
  8: {
    dc: { extreme: 31, high: 28, low: 24 },
    ac: { extreme: 30, high: 27, low: 24 },
    save: { extreme: 21, high: 19, low: 13 },
    hardness: 16, hp: 66,
    saveDc: { extreme: 30, high: 26, low: 23 },
    simpleAtk: { extreme: 24, high: 22, low: 18 },
    complexAtk: { extreme: 22, high: 20, low: 18 },
    simpleDmg: { extreme: "4d10+22", high: "4d8+20", low: "3d8+16" },
    complexDmg: { extreme: "2d10+11", high: "2d8+10", low: "2d6+9" }
  },
  9: {
    dc: { extreme: 33, high: 30, low: 26 },
    ac: { extreme: 31, high: 28, low: 25 },
    save: { extreme: 23, high: 21, low: 15 },
    hardness: 17, hp: 70,
    saveDc: { extreme: 32, high: 28, low: 25 },
    simpleAtk: { extreme: 25, high: 23, low: 19 },
    complexAtk: { extreme: 23, high: 21, low: 19 },
    simpleDmg: { extreme: "4d12+22", high: "4d10+20", low: "3d10+15" },
    complexDmg: { extreme: "2d12+11", high: "2d10+10", low: "2d8+8" }
  },
  10: {
    dc: { extreme: 35, high: 32, low: 27 },
    ac: { extreme: 33, high: 30, low: 27 },
    save: { extreme: 24, high: 22, low: 16 },
    hardness: 18, hp: 74,
    saveDc: { extreme: 33, high: 29, low: 26 },
    simpleAtk: { extreme: 27, high: 25, low: 21 },
    complexAtk: { extreme: 25, high: 23, low: 21 },
    simpleDmg: { extreme: "4d12+26", high: "4d10+22", low: "3d10+17" },
    complexDmg: { extreme: "2d12+13", high: "2d10+11", low: "2d8+9" }
  },
  11: {
    dc: { extreme: 36, high: 33, low: 29 },
    ac: { extreme: 34, high: 31, low: 28 },
    save: { extreme: 26, high: 24, low: 18 },
    hardness: 19, hp: 78,
    saveDc: { extreme: 34, high: 30, low: 27 },
    simpleAtk: { extreme: 28, high: 26, low: 22 },
    complexAtk: { extreme: 27, high: 24, low: 22 },
    simpleDmg: { extreme: "4d12+30", high: "4d10+26", low: "3d10+20" },
    complexDmg: { extreme: "2d12+15", high: "2d10+13", low: "2d8+11" }
  },
  12: {
    dc: { extreme: 38, high: 35, low: 30 },
    ac: { extreme: 36, high: 33, low: 30 },
    save: { extreme: 27, high: 25, low: 19 },
    hardness: 20, hp: 82,
    saveDc: { extreme: 36, high: 32, low: 29 },
    simpleAtk: { extreme: 30, high: 28, low: 24 },
    complexAtk: { extreme: 28, high: 26, low: 24 },
    simpleDmg: { extreme: "6d10+27", high: "5d10+24", low: "4d8+20" },
    complexDmg: { extreme: "3d10+14", high: "3d8+12", low: "2d10+10" }
  },
  13: {
    dc: { extreme: 40, high: 37, low: 32 },
    ac: { extreme: 37, high: 34, low: 31 },
    save: { extreme: 29, high: 26, low: 20 },
    hardness: 21, hp: 86,
    saveDc: { extreme: 37, high: 33, low: 30 },
    simpleAtk: { extreme: 31, high: 29, low: 25 },
    complexAtk: { extreme: 29, high: 27, low: 25 },
    simpleDmg: { extreme: "6d10+31", high: "5d10+27", low: "4d8+22" },
    complexDmg: { extreme: "3d10+16", high: "3d8+14", low: "2d10+12" }
  },
  14: {
    dc: { extreme: 41, high: 38, low: 33 },
    ac: { extreme: 39, high: 36, low: 33 },
    save: { extreme: 30, high: 28, low: 22 },
    hardness: 22, hp: 90,
    saveDc: { extreme: 39, high: 34, low: 31 },
    simpleAtk: { extreme: 33, high: 31, low: 27 },
    complexAtk: { extreme: 31, high: 29, low: 27 },
    simpleDmg: { extreme: "6d12+29", high: "6d10+26", low: "4d10+22" },
    complexDmg: { extreme: "3d12+15", high: "3d10+13", low: "2d12+11" }
  },
  15: {
    dc: { extreme: 43, high: 40, low: 35 },
    ac: { extreme: 40, high: 37, low: 34 },
    save: { extreme: 32, high: 29, low: 23 },
    hardness: 24, hp: 96,
    saveDc: { extreme: 40, high: 36, low: 33 },
    simpleAtk: { extreme: 34, high: 32, low: 28 },
    complexAtk: { extreme: 32, high: 30, low: 28 },
    simpleDmg: { extreme: "6d12+33", high: "6d10+29", low: "4d10+24" },
    complexDmg: { extreme: "3d12+17", high: "3d10+15", low: "2d12+12" }
  },
  16: {
    dc: { extreme: 45, high: 42, low: 36 },
    ac: { extreme: 42, high: 39, low: 36 },
    save: { extreme: 33, high: 30, low: 25 },
    hardness: 26, hp: 104,
    saveDc: { extreme: 41, high: 37, low: 34 },
    simpleAtk: { extreme: 36, high: 34, low: 30 },
    complexAtk: { extreme: 34, high: 32, low: 30 },
    simpleDmg: { extreme: "6d12+37", high: "6d10+32", low: "4d10+27" },
    complexDmg: { extreme: "3d12+18", high: "3d10+16", low: "2d12+14" }
  },
  17: {
    dc: { extreme: 46, high: 43, low: 38 },
    ac: { extreme: 43, high: 40, low: 37 },
    save: { extreme: 35, high: 32, low: 26 },
    hardness: 28, hp: 112,
    saveDc: { extreme: 43, high: 38, low: 35 },
    simpleAtk: { extreme: 37, high: 35, low: 31 },
    complexAtk: { extreme: 35, high: 33, low: 31 },
    simpleDmg: { extreme: "6d12+39", high: "6d10+34", low: "4d10+29" },
    complexDmg: { extreme: "3d12+19", high: "3d10+17", low: "2d12+15" }
  },
  18: {
    dc: { extreme: 48, high: 45, low: 39 },
    ac: { extreme: 45, high: 42, low: 39 },
    save: { extreme: 36, high: 33, low: 27 },
    hardness: 30, hp: 120,
    saveDc: { extreme: 44, high: 40, low: 37 },
    simpleAtk: { extreme: 39, high: 37, low: 33 },
    complexAtk: { extreme: 37, high: 35, low: 33 },
    simpleDmg: { extreme: "6d12+41", high: "6d10+36", low: "4d10+31" },
    complexDmg: { extreme: "3d12+20", high: "3d10+18", low: "2d12+16" }
  },
  19: {
    dc: { extreme: 50, high: 47, low: 41 },
    ac: { extreme: 46, high: 43, low: 40 },
    save: { extreme: 38, high: 35, low: 29 },
    hardness: 32, hp: 128,
    saveDc: { extreme: 46, high: 41, low: 38 },
    simpleAtk: { extreme: 40, high: 38, low: 34 },
    complexAtk: { extreme: 38, high: 36, low: 34 },
    simpleDmg: { extreme: "8d10+40", high: "7d10+36", low: "6d8+30" },
    complexDmg: { extreme: "4d10+20", high: "4d8+17", low: "3d10+14" }
  },
  20: {
    dc: { extreme: 51, high: 48, low: 43 },
    ac: { extreme: 48, high: 45, low: 42 },
    save: { extreme: 39, high: 36, low: 30 },
    hardness: 34, hp: 136,
    saveDc: { extreme: 47, high: 42, low: 39 },
    simpleAtk: { extreme: 42, high: 40, low: 36 },
    complexAtk: { extreme: 40, high: 38, low: 36 },
    simpleDmg: { extreme: "8d10+44", high: "7d10+40", low: "6d8+33" },
    complexDmg: { extreme: "4d10+22", high: "4d8+19", low: "3d10+16" }
  }
};

export function getCreatureRow(level) {
  const lvl = Math.max(-1, Math.min(24, Math.round(Number(level) || 0)));
  return CREATURE_TABLES[lvl] || CREATURE_TABLES[1];
}

export function getHazardRow(level) {
  const lvl = Math.max(-1, Math.min(20, Math.round(Number(level) || 0)));
  return HAZARD_TABLES[lvl] || HAZARD_TABLES[1];
}

export function getRecommendedProficiency(level) {
  const lvl = Number(level) || 0;
  if (lvl <= 1) return "untrained";
  if (lvl <= 6) return "trained";
  if (lvl <= 12) return "expert";
  if (lvl <= 18) return "master";
  return "legendary";
}

export const PROFICIENCY_LABELS = {
  untrained: "Untrained",
  trained: "Trained",
  expert: "Expert",
  master: "Master",
  legendary: "Legendary"
};

export const DAMAGE_TYPES = [
  { id: "bludgeoning", label: "Bludgeoning" },
  { id: "piercing", label: "Piercing" },
  { id: "slashing", label: "Slashing" },
  { id: "fire", label: "Fire" },
  { id: "cold", label: "Cold" },
  { id: "electricity", label: "Electricity" },
  { id: "acid", label: "Acid" },
  { id: "poison", label: "Poison" },
  { id: "sonic", label: "Sonic" },
  { id: "force", label: "Force" },
  { id: "mental", label: "Mental" },
  { id: "void", label: "Void" },
  { id: "vitality", label: "Vitality" },
  { id: "spirit", label: "Spirit" },
  { id: "bleed", label: "Bleed" }
];

export const CREATURE_SIZES = [
  { id: "tiny", label: "Tiny" },
  { id: "sm", label: "Small" },
  { id: "med", label: "Medium" },
  { id: "lg", label: "Large" },
  { id: "huge", label: "Huge" },
  { id: "grg", label: "Gargantuan" }
];

export const RARITY_OPTIONS = [
  { id: "common", label: "Common" },
  { id: "uncommon", label: "Uncommon" },
  { id: "rare", label: "Rare" },
  { id: "unique", label: "Unique" }
];

export const CORE_SKILLS = [
  { slug: "acrobatics", label: "Acrobatics" },
  { slug: "arcana", label: "Arcana" },
  { slug: "athletics", label: "Athletics" },
  { slug: "crafting", label: "Crafting" },
  { slug: "deception", label: "Deception" },
  { slug: "diplomacy", label: "Diplomacy" },
  { slug: "intimidation", label: "Intimidation" },
  { slug: "medicine", label: "Medicine" },
  { slug: "nature", label: "Nature" },
  { slug: "occultism", label: "Occultism" },
  { slug: "performance", label: "Performance" },
  { slug: "religion", label: "Religion" },
  { slug: "society", label: "Society" },
  { slug: "stealth", label: "Stealth" },
  { slug: "survival", label: "Survival" },
  { slug: "thievery", label: "Thievery" }
];

export const CREATURE_TRAIT_CHIPS = [
  "humanoid", "beast", "animal", "undead", "construct", "fiend", "fey",
  "aberration", "dragon", "elemental", "plant", "fungus", "ooze", "spirit",
  "celestial", "giant", "mindless", "incorporeal", "amphibious", "aquatic"
];

export const HAZARD_TRAIT_CHIPS = [
  "environmental", "trap", "mechanical", "magical", "haunt",
  "olfactory", "poison", "fire", "cold", "water", "electricity",
  "mental", "auditory", "visual", "alchemical"
];

/* ------------------------------------------------------------------------- */
/* 3. HAZARD STARTER PRESETS                                                 */
/* ------------------------------------------------------------------------- */

export const HAZARD_PRESETS = [
  {
    id: "falling-wood",
    label: "Falling Wood",
    shortDesc: "Collapsing beams or stacked timber — Simple Environmental Reflex hazard",
    defaults: {
      name: "Falling Timber",
      isComplex: false,
      category: "environmental",
      traits: ["environmental"],
      hasPhysicalBody: true,
      autoDetected: false,
      stealthTier: "high",
      acTier: "low",
      fortTier: "high",
      refTier: "low",
      offenseMode: "save",
      saveType: "reflex",
      saveDcTier: "high",
      dmgTier: "high",
      damageType: "bludgeoning",
      disableOptions: [
        { skill: "crafting", tier: "high", prof: "auto", note: "to brace the unstable support beams" },
        { skill: "athletics", tier: "high", prof: "auto", note: "to safely shift or clear the stacked timber" }
      ],
      description: "Rotten support beams or precariously stacked lumber creak overhead, threatening to crash down onto anyone moving underneath.",
      triggerName: "Timber Collapse",
      triggerText: "A creature enters the hazard's area or strikes a supporting beam.",
      effectText: "Heavy beams and splinters crash down in a 10-foot burst. Each creature in the area takes {damage} damage ({save}). On a failed save, the target is also knocked {cond:Prone}. The area becomes difficult terrain until cleared.",
      routineText: "",
      resetText: "None; once collapsed, the beams remain as rubble."
    }
  },
  {
    id: "rushing-water",
    label: "Rushing Water",
    shortDesc: "Surging flood or rapids — Complex Environmental hazard with Routine",
    defaults: {
      name: "Rushing Torrent",
      isComplex: true,
      category: "environmental",
      traits: ["environmental", "water"],
      hasPhysicalBody: false,
      autoDetected: true,
      stealthTier: "low",
      acTier: "low",
      fortTier: "high",
      refTier: "high",
      offenseMode: "save",
      saveType: "reflex",
      saveDcTier: "high",
      dmgTier: "high",
      damageType: "bludgeoning",
      disableOptions: [
        { skill: "survival", tier: "high", prof: "auto", note: "(2 successes) to wedge debris and divert the current" },
        { skill: "athletics", tier: "high", prof: "auto", note: "(2 successes) to anchor a sturdy rope line across the passage" }
      ],
      description: "A violent surge of churning water rushes through the passage, sweeping loose debris and anyone caught in its path downstream.",
      triggerName: "Surge",
      triggerText: "A creature enters the flooded area or breaks the dam holding the water back.",
      effectText: "The rushing current slams into every creature in the channel. Each target must attempt a {save} save or take {damage} damage from battering debris, be pushed 15 feet downstream, and fall {cond:Prone}. The hazard then rolls initiative.",
      routineText: "(1 action) The torrent surges forward. Each creature in the water must succeed at a {save} save or take {damage} damage and be pushed 15 feet downstream (30 feet and {cond:Prone} on a critical failure). Moving against the current requires a successful Athletics check (Swim) against the hazard's DC.",
      resetText: "The torrent continues for 1 minute (or continuously in a natural river) until diverted or the basin drains."
    }
  },
  {
    id: "smelly-corpses",
    label: "Smelly Corpses",
    shortDesc: "Rotting carrion miasma — Fortitude vs Sickened & poison fumes",
    defaults: {
      name: "Noxious Carrion Pit",
      isComplex: false,
      category: "environmental",
      traits: ["environmental", "olfactory", "poison"],
      hasPhysicalBody: false,
      autoDetected: true,
      stealthTier: "low",
      acTier: "low",
      fortTier: "low",
      refTier: "low",
      offenseMode: "save",
      saveType: "fortitude",
      saveDcTier: "high",
      dmgTier: "low",
      damageType: "poison",
      disableOptions: [
        { skill: "medicine", tier: "high", prof: "auto", note: "to douse and neutralize the carrion miasma" },
        { skill: "survival", tier: "high", prof: "auto", note: "to bury, burn, or ventilate the rotting remains" }
      ],
      description: "A festering mound of bloated, rotting corpses fills the chamber with a choking stench of putrefaction and toxic gas.",
      triggerName: "Overwhelming Stench",
      triggerText: "A living creature that breathes enters within 20 feet of the corpses or disturbs the remains.",
      effectText: "Waves of foul gas roll outward. Each breathing creature in a 20-foot emanation must attempt a {save} save. On a failure, the creature takes {damage} damage and becomes {cond:Sickened:1} ({cond:Sickened:2} and double damage on a critical failure). On a success, the creature takes half damage and is temporarily immune to the stench for 10 minutes.",
      routineText: "(1 action) The miasma thickens. Each breathing creature starting its turn within 20 feet must attempt a {save} save against the fumes.",
      resetText: "The fumes linger until the corpses are removed, sealed, or burned away."
    }
  },
  {
    id: "blade-trap",
    label: "Blade / Dart Trap",
    shortDesc: "Classic mechanical spring trap — Simple Attack roll with Hardness & HP",
    defaults: {
      name: "Hidden Scythe Trap",
      isComplex: false,
      category: "trap",
      traits: ["mechanical", "trap"],
      hasPhysicalBody: true,
      autoDetected: false,
      stealthTier: "high",
      acTier: "high",
      fortTier: "high",
      refTier: "low",
      offenseMode: "attack",
      saveType: "reflex",
      saveDcTier: "high",
      dmgTier: "high",
      damageType: "slashing",
      attackName: "Hidden Blade",
      attackIsRanged: false,
      disableOptions: [
        { skill: "thievery", tier: "high", prof: "auto", note: "to jam the pressure plate and tension spring" }
      ],
      description: "A recessed pressure plate releases a spring-loaded steel blade hidden inside a narrow wall slit.",
      triggerName: "Spring Blade",
      triggerText: "A creature steps on the pressure plate or breaks the tripwire.",
      effectText: "The concealed blade snaps across the hallway, making a Strike against the triggering creature (and any adjacent creature in the blade's arc).",
      routineText: "",
      resetText: "Manual reset (1 minute to rewind the spring mechanism)."
    }
  },
  {
    id: "pit-trap",
    label: "Hidden Pit",
    shortDesc: "False floor pit trap — Reflex to Grab an Edge, falling damage",
    defaults: {
      name: "Concealed Pit Trap",
      isComplex: false,
      category: "trap",
      traits: ["mechanical", "trap"],
      hasPhysicalBody: true,
      autoDetected: false,
      stealthTier: "high",
      acTier: "low",
      fortTier: "high",
      refTier: "low",
      offenseMode: "save",
      saveType: "reflex",
      saveDcTier: "high",
      dmgTier: "high",
      damageType: "bludgeoning",
      disableOptions: [
        { skill: "thievery", tier: "high", prof: "auto", note: "to wedge the trapdoor shut so it bears weight safely" }
      ],
      description: "A counterweighted wooden cover camouflaged to match the surrounding floor conceals a deep shaft.",
      triggerName: "Pitfall",
      triggerText: "A creature walks onto the trapdoor.",
      effectText: "The trapdoor swings open, plunging the triggering creature into a 20-foot pit. The target can attempt a {save} save to Grab an Edge. On a failure, the creature falls to the bottom, taking {damage} damage and landing {cond:Prone}.",
      routineText: "",
      resetText: "The counterweighted lid swings closed after 1 round; creatures inside must Climb out."
    }
  },
  {
    id: "restless-haunt",
    label: "Restless Haunt",
    shortDesc: "Spiritual haunt — Complex Will save, Religion/Occultism disable",
    defaults: {
      name: "Wailing Apparition",
      isComplex: true,
      category: "haunt",
      traits: ["haunt"],
      hasPhysicalBody: false,
      autoDetected: false,
      stealthTier: "high",
      acTier: "low",
      fortTier: "low",
      refTier: "high",
      offenseMode: "save",
      saveType: "will",
      saveDcTier: "high",
      dmgTier: "high",
      damageType: "mental",
      disableOptions: [
        { skill: "religion", tier: "high", prof: "auto", note: "(2 successes) to calm the lingering spirit and lay it to rest" },
        { skill: "occultism", tier: "high", prof: "auto", note: "(2 successes) to sever the haunt's psychic anchor" }
      ],
      description: "A chill drops across the room as spectral echoes of an ancient tragedy manifest along the walls.",
      triggerName: "Anguished Wail",
      triggerText: "A living creature enters the haunted chamber or touches the anchor object.",
      effectText: "A piercing wail washes through the room. Each living creature within 30 feet must attempt a {save} save or take {damage} damage and become {cond:Frightened:1} ({cond:Frightened:2} on a critical failure). The haunt then rolls initiative.",
      routineText: "(1 action) The apparition lashes out with psychic grief. Each living creature in the room attempts a {save} save against {damage} damage (plus {cond:Frightened:1} on a failed save).",
      resetText: "The haunt deactivates 1 minute after all living creatures leave the room and resets after 1 hour unless laid to rest."
    }
  },
  {
    id: "arcane-rune",
    label: "Arcane Rune",
    shortDesc: "Explosive magical glyph — Simple Magical Reflex burst",
    defaults: {
      name: "Seared Flame Rune",
      isComplex: false,
      category: "trap",
      traits: ["magical", "trap", "fire"],
      hasPhysicalBody: false,
      autoDetected: false,
      stealthTier: "high",
      acTier: "low",
      fortTier: "low",
      refTier: "low",
      offenseMode: "save",
      saveType: "reflex",
      saveDcTier: "high",
      dmgTier: "high",
      damageType: "fire",
      disableOptions: [
        { skill: "thievery", tier: "high", prof: "auto", note: "to scratch away the glowing sigil without triggering it" },
        { skill: "arcana", tier: "high", prof: "auto", note: "to safely discharge the arcane rune (or Dispel Magic)" }
      ],
      description: "An invisible arcane glyph inscribed onto the stone floor flares brightly when disturbed.",
      triggerName: "Detonate Rune",
      triggerText: "A creature steps onto the glyph or opens the warded container without speaking the password.",
      effectText: "A blast of searing flames erupts in a 10-foot burst centered on the rune. Each creature in the area takes {damage} damage ({save}).",
      routineText: "",
      resetText: "None; the rune is consumed when triggered."
    }
  },
  {
    id: "custom-hazard",
    label: "Blank Hazard",
    shortDesc: "Clean slate with level-appropriate GM Core baseline values",
    defaults: {
      name: "Custom Hazard",
      isComplex: false,
      category: "environmental",
      traits: ["environmental"],
      hasPhysicalBody: false,
      autoDetected: false,
      stealthTier: "high",
      acTier: "high",
      fortTier: "high",
      refTier: "low",
      offenseMode: "save",
      saveType: "reflex",
      saveDcTier: "high",
      dmgTier: "high",
      damageType: "bludgeoning",
      disableOptions: [
        { skill: "thievery", tier: "high", prof: "auto", note: "to safely bypass or neutralize the hazard" }
      ],
      description: "Describe what the PCs notice and how the hazard affects the area.",
      triggerName: "Hazard Trigger",
      triggerText: "A creature enters the area or interacts with the hazard.",
      effectText: "Affected creatures take {damage} damage ({save}).",
      routineText: "(1 action) Describe what the complex hazard does on its initiative turn.",
      resetText: "None."
    }
  }
];

/* ------------------------------------------------------------------------- */
/* 4. MONSTER ROLE ROADMAPS                                                  */
/* ------------------------------------------------------------------------- */

export const MONSTER_ROLES = [
  {
    id: "brute",
    label: "Brute",
    summary: "High HP & damage, lower AC & Reflex, strong Fortitude",
    tiers: {
      ac: "low", hp: "high", perc: "low",
      fort: "high", ref: "low", will: "low",
      atk: "moderate", dmg: "high", dc: "moderate"
    },
    abilities: { str: "extreme", dex: "low", con: "high", int: "low", wis: "low", cha: "low" },
    speed: 25,
    skills: ["athletics", "intimidation"],
    defaultStrikes: [
      { name: "Greatclub", isRanged: false, dmgType: "bludgeoning", traits: "shove", range: 0, atkTier: "moderate", dmgTier: "high" },
      { name: "Hurled Rock", isRanged: true, dmgType: "bludgeoning", traits: "brutal", range: 60, atkTier: "low", dmgTier: "moderate" }
    ],
    suggestedAbilities: ["grab", "knockdown", "swipe", "trample", "ferocity", "brutal-blow"],
    spellcasting: false
  },
  {
    id: "soldier",
    label: "Soldier",
    summary: "High AC & attack, disciplined frontline martial with Shield or Polearm",
    tiers: {
      ac: "high", hp: "moderate", perc: "moderate",
      fort: "high", ref: "moderate", will: "moderate",
      atk: "high", dmg: "moderate", dc: "moderate"
    },
    abilities: { str: "high", dex: "moderate", con: "high", int: "low", wis: "moderate", cha: "low" },
    speed: 25,
    skills: ["athletics", "intimidation"],
    defaultStrikes: [
      { name: "Longsword", isRanged: false, dmgType: "slashing", traits: "versatile-p", range: 0, atkTier: "high", dmgTier: "moderate" },
      { name: "Javelin", isRanged: true, dmgType: "piercing", traits: "thrown", range: 30, atkTier: "moderate", dmgTier: "low" }
    ],
    suggestedAbilities: ["reactive-strike", "shield-block", "sudden-charge", "knockdown", "brutal-blow"],
    spellcasting: false
  },
  {
    id: "skirmisher",
    label: "Skirmisher",
    summary: "Fast mover, high Reflex & accuracy, nimble agile hits",
    tiers: {
      ac: "moderate", hp: "moderate", perc: "high",
      fort: "low", ref: "high", will: "moderate",
      atk: "high", dmg: "moderate", dc: "moderate"
    },
    abilities: { str: "moderate", dex: "high", con: "moderate", int: "low", wis: "moderate", cha: "low" },
    speed: 35,
    skills: ["acrobatics", "stealth"],
    defaultStrikes: [
      { name: "Claws", isRanged: false, dmgType: "slashing", traits: "agile, finesse", range: 0, atkTier: "high", dmgTier: "moderate" },
      { name: "Dagger", isRanged: true, dmgType: "piercing", traits: "agile, thrown", range: 20, atkTier: "high", dmgTier: "low" }
    ],
    suggestedAbilities: ["sneak-attack", "pack-attack", "nimble-dodge", "skirmish-step", "pounce"],
    spellcasting: false
  },
  {
    id: "sniper",
    label: "Sniper",
    summary: "High ranged accuracy & Perception, fragile up close",
    tiers: {
      ac: "moderate", hp: "low", perc: "high",
      fort: "low", ref: "high", will: "moderate",
      atk: "high", dmg: "high", dc: "moderate"
    },
    abilities: { str: "low", dex: "extreme", con: "low", int: "moderate", wis: "high", cha: "low" },
    speed: 30,
    skills: ["stealth", "acrobatics", "survival"],
    defaultStrikes: [
      { name: "Longbow", isRanged: true, dmgType: "piercing", traits: "deadly-d10", range: 100, atkTier: "high", dmgTier: "high" },
      { name: "Shortsword", isRanged: false, dmgType: "piercing", traits: "agile, finesse", range: 0, atkTier: "moderate", dmgTier: "low" }
    ],
    suggestedAbilities: ["sneak-attack", "pinning-shot", "poison-strike", "nimble-dodge", "shadow-blend"],
    spellcasting: false
  },
  {
    id: "spellcaster",
    label: "Spellcaster",
    summary: "High Spell DC & Will, lower AC & HP, built-in spellcasting entry",
    tiers: {
      ac: "low", hp: "low", perc: "moderate",
      fort: "low", ref: "moderate", will: "high",
      atk: "low", dmg: "low", dc: "high"
    },
    abilities: { str: "low", dex: "moderate", con: "low", int: "high", wis: "high", cha: "moderate" },
    speed: 25,
    skills: ["arcana", "occultism", "diplomacy"],
    defaultStrikes: [
      { name: "Staff", isRanged: false, dmgType: "bludgeoning", traits: "two-hand-d8", range: 0, atkTier: "low", dmgTier: "low" },
      { name: "Arcane Bolt", isRanged: true, dmgType: "force", traits: "magical", range: 60, atkTier: "moderate", dmgTier: "moderate" }
    ],
    suggestedAbilities: ["spell-deflection", "elemental-burst", "shadow-blend", "frightful-presence", "telepathy"],
    spellcasting: true
  },
  {
    id: "boss",
    label: "Boss / Solo",
    summary: "High AC, HP, accuracy & damage with strong action economy",
    tiers: {
      ac: "high", hp: "high", perc: "high",
      fort: "high", ref: "high", will: "high",
      atk: "high", dmg: "high", dc: "high"
    },
    abilities: { str: "high", dex: "high", con: "high", int: "moderate", wis: "high", cha: "high" },
    speed: 30,
    skills: ["athletics", "intimidation", "acrobatics"],
    defaultStrikes: [
      { name: "Jaws", isRanged: false, dmgType: "piercing", traits: "reach-10", range: 0, atkTier: "high", dmgTier: "high" },
      { name: "Claw", isRanged: false, dmgType: "slashing", traits: "agile", range: 0, atkTier: "high", dmgTier: "moderate" }
    ],
    suggestedAbilities: ["reactive-strike", "breath-weapon", "frightful-presence", "multi-strike", "ferocity", "fast-healing"],
    spellcasting: false
  },
  {
    id: "trickster",
    label: "Trickster",
    summary: "Skilled ambusher or debuffer with high Will/Reflex & extra skills",
    tiers: {
      ac: "moderate", hp: "moderate", perc: "high",
      fort: "low", ref: "high", will: "high",
      atk: "moderate", dmg: "moderate", dc: "high"
    },
    abilities: { str: "low", dex: "high", con: "moderate", int: "high", wis: "moderate", cha: "high" },
    speed: 30,
    skills: ["deception", "stealth", "thievery", "diplomacy"],
    defaultStrikes: [
      { name: "Rapier", isRanged: false, dmgType: "piercing", traits: "deadly-d8, finesse", range: 0, atkTier: "moderate", dmgTier: "moderate" }
    ],
    suggestedAbilities: ["sneak-attack", "nimble-dodge", "shadow-blend", "terrifying-roar", "poison-strike"],
    spellcasting: false
  },
  {
    id: "custom",
    label: "Blank",
    summary: "Balanced Moderate defaults across all stats",
    tiers: {
      ac: "moderate", hp: "moderate", perc: "moderate",
      fort: "moderate", ref: "moderate", will: "moderate",
      atk: "moderate", dmg: "moderate", dc: "moderate"
    },
    abilities: { str: "moderate", dex: "moderate", con: "moderate", int: "low", wis: "moderate", cha: "low" },
    speed: 25,
    skills: ["athletics"],
    defaultStrikes: [
      { name: "Strike", isRanged: false, dmgType: "bludgeoning", traits: "", range: 0, atkTier: "moderate", dmgTier: "moderate" }
    ],
    suggestedAbilities: ["reactive-strike", "grab", "pack-attack"],
    spellcasting: false
  }
];

/* ------------------------------------------------------------------------- */
/* 5. CURATED MIX-AND-MATCH MONSTER ABILITIES LIBRARY                        */
/*    Auto-scales @Check DCs, @Damage dice, and real PF2e condition links    */
/* ------------------------------------------------------------------------- */

export const ABILITY_CATEGORIES = [
  { id: "suggested", label: "Suggested" },
  { id: "combat", label: "Combat & Strikes" },
  { id: "control", label: "Mobility & Control" },
  { id: "defense", label: "Defenses & Passives" },
  { id: "aura", label: "Auras & Area" },
  { id: "magic", label: "Magic & Senses" },
  { id: "glossary", label: "PF2e Glossary" }
];

export const CURATED_MONSTER_ABILITIES = [
  // ---- Combat & Strikes ----
  {
    id: "reactive-strike",
    name: "Reactive Strike",
    category: "combat",
    roles: ["soldier", "brute", "boss", "custom"],
    actionType: "reaction",
    actions: null,
    actionCategory: "defensive",
    costLabel: "Reaction",
    traits: [],
    summary: "Strike a foe within reach who uses a manipulate/move action or ranged attack.",
    buildDescription: () =>
      `<p><strong>Trigger</strong> A creature within the monster's reach uses a manipulate action or a move action, makes a ranged attack, or leaves a square during a move action it's using.</p><p><strong>Effect</strong> The monster lashes out at a foe that leaves an opening. Make a melee Strike against the triggering creature. If the attack is a critical hit and the trigger was a manipulate action, the monster disrupts that action. This Strike doesn't count toward the monster's multiple attack penalty, and its multiple attack penalty doesn't apply to this Strike.</p>`
  },
  {
    id: "grab",
    name: "Grab",
    category: "combat",
    roles: ["brute", "boss", "custom"],
    actionType: "action",
    actions: 1,
    actionCategory: "offensive",
    costLabel: "1A",
    traits: [],
    strikeEffect: "grab",
    summary: "After hitting with a primary Strike, roll Athletics to Grab the target (added to Strike).",
    buildDescription: ({ cond }) =>
      `<p><strong>Requirements</strong> The monster's last action was a successful Strike that lists Grab in its damage entry, or the monster has a creature ${cond("Grabbed")} or ${cond("Restrained")}.</p><p><strong>Effect</strong> If used after a Strike, the monster attempts to Grapple the creature using the body part it attacked with. This attempt neither applies nor counts toward the monster's multiple attack penalty.</p>`
  },
  {
    id: "improved-grab",
    name: "Improved Grab",
    category: "combat",
    roles: ["brute", "boss"],
    actionType: "free",
    actions: null,
    actionCategory: "offensive",
    costLabel: "Free",
    traits: [],
    strikeEffect: "improved-grab",
    summary: "Free-action Grab after a hit with a primary Strike (ideal for higher-level brutes/bosses).",
    buildDescription: ({ cond }) =>
      `<p>The monster can use Grab as a free action triggered by a hit with its initial attack. A monster with Improved Grab still needs to spend an action to extend the duration for creatures it already has ${cond("Grabbed")}.</p>`
  },
  {
    id: "knockdown",
    name: "Knockdown",
    category: "combat",
    roles: ["brute", "soldier", "boss"],
    actionType: "action",
    actions: 1,
    actionCategory: "offensive",
    costLabel: "1A",
    traits: [],
    strikeEffect: "knockdown",
    summary: "After hitting with a primary Strike, attempt Athletics to Trip the target without MAP.",
    buildDescription: ({ cond }) =>
      `<p><strong>Requirements</strong> The monster's last action was a successful Strike that lists Knockdown in its damage entry.</p><p><strong>Effect</strong> The monster attempts to Trip the creature. This attempt neither applies nor counts toward the monster's multiple attack penalty, knocking the target ${cond("Prone")} on a success.</p>`
  },
  {
    id: "push",
    name: "Push",
    category: "combat",
    roles: ["brute", "soldier"],
    actionType: "action",
    actions: 1,
    actionCategory: "offensive",
    costLabel: "1A",
    traits: [],
    strikeEffect: "push",
    summary: "After hitting with a primary Strike, attempt Athletics to Shove the target without MAP.",
    buildDescription: () =>
      `<p><strong>Requirements</strong> The monster's last action was a successful Strike that lists Push in its damage entry.</p><p><strong>Effect</strong> The monster attempts to Shove the creature. This attempt neither applies nor counts toward the monster's multiple attack penalty.</p>`
  },
  {
    id: "swipe",
    name: "Wide Swipe",
    category: "combat",
    roles: ["brute", "soldier", "boss"],
    actionType: "action",
    actions: 2,
    actionCategory: "offensive",
    costLabel: "2A",
    traits: [],
    summary: "Make one melee Strike roll against up to two adjacent creatures within reach.",
    buildDescription: () =>
      `<p>The monster makes a wide, sweeping melee Strike and compares the attack roll result to the AC of up to two foes, each of whom must be within its melee reach and adjacent to the other. Roll damage only once and apply it to each creature hit. Wide Swipe counts as two attacks for multiple attack penalty.</p>`
  },
  {
    id: "brutal-blow",
    name: "Crushing Blow",
    category: "combat",
    roles: ["brute", "soldier"],
    actionType: "action",
    actions: 2,
    actionCategory: "offensive",
    costLabel: "2A",
    traits: [],
    summary: "Heavy 2-action Strike dealing bonus dice and forcing a Fortitude save vs Prone.",
    buildDescription: ({ dc, lowDmg, cond }) =>
      `<p>The monster makes a melee Strike with tremendous force. On a hit, it deals an extra @Damage[${lowDmg}[bludgeoning]] damage and the target must succeed at a @Check[fortitude|dc:${dc}] save or be knocked ${cond("Prone")}.</p>`
  },
  {
    id: "multi-strike",
    name: "Frenzied Flurry",
    category: "combat",
    roles: ["boss", "skirmisher", "brute"],
    actionType: "action",
    actions: 2,
    actionCategory: "offensive",
    costLabel: "2A",
    traits: [],
    summary: "Make two Strikes at current MAP; penalty increases only after both attacks.",
    buildDescription: () =>
      `<p>The monster makes two Strikes against one or two targets within reach. Both attacks count toward the monster's multiple attack penalty, but the penalty doesn't increase until after both attacks have been made.</p>`
  },
  {
    id: "rend",
    name: "Rend",
    category: "combat",
    roles: ["brute", "skirmisher", "boss"],
    actionType: "action",
    actions: 1,
    actionCategory: "offensive",
    costLabel: "1A",
    traits: [],
    summary: "After hitting the same foe twice this turn, automatically deal Strike damage again.",
    buildDescription: ({ modDmg }) =>
      `<p><strong>Requirements</strong> The monster hit the same enemy with two consecutive Strikes this turn.</p><p><strong>Effect</strong> The monster tears at its prey, automatically dealing @Damage[${modDmg}[slashing]] damage to that creature.</p>`
  },
  {
    id: "sneak-attack",
    name: "Sneak Attack",
    category: "combat",
    roles: ["skirmisher", "sniper", "trickster"],
    actionType: "passive",
    actions: null,
    actionCategory: "offensive",
    costLabel: "Passive",
    traits: [],
    summary: "Deal level-scaled extra precision damage to Off-Guard targets.",
    buildDescription: ({ sneakDice, cond }) =>
      `<p>The monster's Strikes deal an additional @Damage[${sneakDice}[precision]] damage to ${cond("Off-Guard")} creatures.</p>`
  },
  {
    id: "pack-attack",
    name: "Pack Attack",
    category: "combat",
    roles: ["skirmisher", "custom"],
    actionType: "passive",
    actions: null,
    actionCategory: "offensive",
    costLabel: "Passive",
    traits: [],
    summary: "Deal extra damage when at least two allies are within reach of the target.",
    buildDescription: ({ sneakDice }) =>
      `<p>The monster's Strikes deal an additional @Damage[${sneakDice}] damage to creatures within the reach of at least two of the monster's allies.</p>`
  },
  {
    id: "poison-strike",
    name: "Venomous Strike",
    category: "combat",
    roles: ["sniper", "skirmisher", "trickster"],
    actionType: "passive",
    actions: null,
    actionCategory: "offensive",
    costLabel: "Passive",
    traits: ["poison"],
    summary: "Hits require a Fortitude save or inflict persistent poison damage and Sickened 1.",
    buildDescription: ({ dc, lowDmg, cond }) =>
      `<p>A creature damaged by the monster's primary Strike must attempt a @Check[fortitude|dc:${dc}] save. On a failure, it takes @Damage[${lowDmg}[poison,persistent]] damage and becomes ${cond("Sickened", 1)} (until the persistent damage ends).</p>`
  },
  {
    id: "pinning-shot",
    name: "Pinning Shot",
    category: "combat",
    roles: ["sniper"],
    actionType: "action",
    actions: 2,
    actionCategory: "offensive",
    costLabel: "2A",
    traits: [],
    summary: "Ranged Strike that forces a Reflex save or Immobilizes the target (Escape DC).",
    buildDescription: ({ dc, cond }) =>
      `<p>The monster makes a ranged Strike. On a hit, in addition to normal damage, the target must succeed at a @Check[reflex|dc:${dc}] save or become ${cond("Immobilized")} (Escape DC ${dc}) as the missile pins its gear or limb.</p>`
  },

  // ---- Mobility & Control ----
  {
    id: "pounce",
    name: "Pounce",
    category: "control",
    roles: ["skirmisher", "brute", "boss"],
    actionType: "action",
    actions: 2,
    actionCategory: "offensive",
    costLabel: "2A",
    traits: [],
    summary: "Stride and Strike; target is Off-Guard if the monster moved at least 10 ft.",
    buildDescription: ({ cond }) =>
      `<p>The monster Strides up to its Speed and makes a melee Strike at the end of its movement. If it began this action hidden or moved at least 10 feet in a straight line, the target is ${cond("Off-Guard")} against this Strike.</p>`
  },
  {
    id: "sudden-charge",
    name: "Sudden Charge",
    category: "control",
    roles: ["soldier", "brute"],
    actionType: "action",
    actions: 2,
    actionCategory: "offensive",
    costLabel: "2A",
    traits: ["flourish"],
    summary: "Stride twice and make a melee Strike at the end.",
    buildDescription: () =>
      `<p>With a quick sprint, the monster dashes up to its foe and swings. It Strides twice. If it ends its movement within melee reach of at least one enemy, it can make a melee Strike against that enemy.</p>`
  },
  {
    id: "skirmish-step",
    name: "Skirmish Strike",
    category: "control",
    roles: ["skirmisher", "trickster"],
    actionType: "action",
    actions: 1,
    actionCategory: "offensive",
    costLabel: "1A",
    traits: ["flourish"],
    summary: "Step and Strike in either order for one action.",
    buildDescription: () =>
      `<p>The monster either Steps and then Strikes, or Strikes and then Steps, darting in and out of reach without triggering reactions.</p>`
  },
  {
    id: "trample",
    name: "Trample",
    category: "control",
    roles: ["brute", "boss"],
    actionType: "action",
    actions: 3,
    actionCategory: "offensive",
    costLabel: "3A",
    traits: [],
    summary: "Stride up to double Speed through smaller foes' spaces (basic Reflex save).",
    buildDescription: ({ dc, highDmg }) =>
      `<p>The monster Strides up to double its Speed and can move through the spaces of creatures at least one size smaller, trampling each creature whose space it enters. It can attempt to trample the same creature only once in a single use of Trample. Each trampled creature takes @Damage[${highDmg}[bludgeoning]] damage (@Check[reflex|dc:${dc}|basic:true] save).</p>`
  },
  {
    id: "constrict",
    name: "Constrict",
    category: "control",
    roles: ["brute", "boss"],
    actionType: "action",
    actions: 1,
    actionCategory: "offensive",
    costLabel: "1A",
    traits: [],
    summary: "Crush a Grabbed or Restrained creature (basic Fortitude save).",
    buildDescription: ({ dc, modDmg, cond }) =>
      `<p><strong>Requirements</strong> The monster has a creature ${cond("Grabbed")} or ${cond("Restrained")}.</p><p><strong>Effect</strong> The monster squeezes the creature, dealing @Damage[${modDmg}[bludgeoning]] damage (@Check[fortitude|dc:${dc}|basic:true] save).</p>`
  },
  {
    id: "engulf",
    name: "Engulf",
    category: "control",
    roles: ["brute", "boss"],
    actionType: "action",
    actions: 2,
    actionCategory: "offensive",
    costLabel: "2A",
    traits: [],
    summary: "Move through foes' spaces to swallow/envelope them (Reflex save vs Grabbed & damage).",
    buildDescription: ({ dc, modDmg, cond }) =>
      `<p>The monster Strides up to double its Speed and can move through the spaces of any creatures in its path. Any creature of the monster's size or smaller whose space it enters must attempt a @Check[reflex|dc:${dc}] save. On a failure, the creature is pulled inside the monster, becoming ${cond("Grabbed")}, ${cond("Slowed", 1)}, and taking @Damage[${modDmg}[acid]] damage at the start of each of its turns (Escape DC ${dc}; Rupture ${Math.max(10, Math.round(dc * 0.8))}).</p>`
  },
  {
    id: "web-snare",
    name: "Entangling Web / Net",
    category: "control",
    roles: ["skirmisher", "sniper", "trickster"],
    actionType: "action",
    actions: 2,
    actionCategory: "offensive",
    costLabel: "2A",
    traits: [],
    summary: "Ranged Reflex save (30 ft) to Immobilize a target in sticky webs or netting.",
    buildDescription: ({ dc, cond }) =>
      `<p>The monster launches a sticky web or weighted net at a creature within 30 feet. The target must succeed at a @Check[reflex|dc:${dc}] save or become ${cond("Immobilized")} (Escape DC ${dc}). On a critical failure, the target is also ${cond("Off-Guard")} until it Escapes.</p>`
  },

  // ---- Defenses & Passives ----
  {
    id: "ferocity",
    name: "Ferocity",
    category: "defense",
    roles: ["brute", "boss"],
    actionType: "reaction",
    actions: null,
    actionCategory: "defensive",
    costLabel: "Reaction",
    traits: [],
    summary: "Stay standing at 1 HP when reduced to 0 HP (gain Wounded 1).",
    buildDescription: ({ cond }) =>
      `<p><strong>Trigger</strong> The monster is reduced to 0 HP.</p><p><strong>Effect</strong> The monster avoids being knocked out and remains at 1 HP, but its ${cond("Wounded")} value increases by 1. When it is Wounded 3, it can no longer use this ability.</p>`
  },
  {
    id: "nimble-dodge",
    name: "Nimble Dodge",
    category: "defense",
    roles: ["skirmisher", "sniper", "trickster"],
    actionType: "reaction",
    actions: null,
    actionCategory: "defensive",
    costLabel: "Reaction",
    traits: [],
    summary: "Gain a +2 circumstance bonus to AC against one triggering attack.",
    buildDescription: () =>
      `<p><strong>Trigger</strong> A creature targets the monster with an attack and the monster can see the attacker.</p><p><strong>Effect</strong> The monster deftly dodges out of the way, gaining a +2 circumstance bonus to AC against the triggering attack.</p>`
  },
  {
    id: "shield-block",
    name: "Shield Block",
    category: "defense",
    roles: ["soldier", "boss"],
    actionType: "reaction",
    actions: null,
    actionCategory: "defensive",
    costLabel: "Reaction",
    traits: [],
    summary: "Reduce incoming physical Strike damage using a raised shield's Hardness.",
    buildDescription: ({ resHigh }) =>
      `<p><strong>Trigger</strong> While the monster has its shield raised, it would take physical damage from an attack.</p><p><strong>Effect</strong> The monster snaps its shield into place, reducing the damage by its shield's Hardness (suggested Hardness ${resHigh}). Both the monster and the shield take any remaining damage.</p>`
  },
  {
    id: "fast-healing",
    name: "Fast Healing",
    category: "defense",
    roles: ["boss", "brute"],
    actionType: "passive",
    actions: null,
    actionCategory: "defensive",
    costLabel: "Passive",
    traits: [],
    summary: "Automatically regain level-appropriate HP at the start of every turn.",
    buildDescription: ({ fastHeal }) =>
      `<p>The monster regains <strong>${fastHeal} Hit Points</strong> at the start of each of its turns while it has at least 1 HP.</p>`
  },
  {
    id: "all-around-vision",
    name: "All-Around Vision",
    category: "defense",
    roles: ["boss", "skirmisher"],
    actionType: "passive",
    actions: null,
    actionCategory: "defensive",
    costLabel: "Passive",
    traits: [],
    summary: "Cannot be flanked by enemies.",
    buildDescription: () =>
      `<p>The monster can see in all directions simultaneously and therefore cannot be flanked.</p>`
  },
  {
    id: "death-throes",
    name: "Death Throes",
    category: "defense",
    roles: ["brute", "boss", "spellcaster"],
    actionType: "free",
    actions: null,
    actionCategory: "defensive",
    costLabel: "Free",
    traits: [],
    summary: "Explodes on death in a 15-ft burst dealing area damage (basic Reflex).",
    buildDescription: ({ dc, areaLimited }) =>
      `<p><strong>Trigger</strong> The monster dies.</p><p><strong>Effect</strong> The monster erupts in a violent burst of energy or shrapnel. Each creature in a 15-foot emanation takes @Damage[${areaLimited}[fire]] damage (@Check[reflex|dc:${dc}|basic:true] save).</p>`
  },

  // ---- Auras & Area Attacks ----
  {
    id: "breath-weapon",
    name: "Breath Weapon",
    category: "aura",
    roles: ["boss", "brute"],
    actionType: "action",
    actions: 2,
    actionCategory: "offensive",
    costLabel: "2A",
    traits: [],
    summary: "30-ft cone of area damage (basic Reflex, recharges in 1d4 rounds).",
    buildDescription: ({ dc, areaLimited }) =>
      `<p>The monster exhales a devastating blast in a 30-foot cone, dealing @Damage[${areaLimited}[fire]] damage to each creature in the area (@Check[reflex|dc:${dc}|basic:true] save). It can't use Breath Weapon again for [[/r 1d4 #Recharge rounds]] rounds.</p>`
  },
  {
    id: "elemental-burst",
    name: "Elemental Nova",
    category: "aura",
    roles: ["spellcaster", "boss"],
    actionType: "action",
    actions: 2,
    actionCategory: "offensive",
    costLabel: "2A",
    traits: ["magical"],
    summary: "15-ft emanation burst dealing area damage (basic Reflex, once per 1d4 rounds).",
    buildDescription: ({ dc, areaLimited }) =>
      `<p>Energy explodes outward in a 15-foot emanation, dealing @Damage[${areaLimited}[force]] damage to each creature in the area (@Check[reflex|dc:${dc}|basic:true] save). The monster can't use Elemental Nova again for [[/r 1d4 #Recharge rounds]] rounds.</p>`
  },
  {
    id: "frightful-presence",
    name: "Frightful Presence",
    category: "aura",
    roles: ["boss", "spellcaster"],
    actionType: "passive",
    actions: null,
    actionCategory: "defensive",
    costLabel: "Aura",
    traits: ["aura", "emotion", "fear", "mental"],
    summary: "30-ft aura forcing a Will save vs Frightened 1 (Frightened 2 on crit fail).",
    buildDescription: ({ dc, cond }) =>
      `<p><strong>30 feet</strong>. A creature that first enters the area must attempt a @Check[will|dc:${dc}] save. Regardless of the result, the creature is temporarily immune to this monster's Frightful Presence for 1 minute.</p><p><strong>Critical Success</strong> The creature is unaffected.<br/><strong>Success</strong> The creature is ${cond("Frightened", 1)}.<br/><strong>Failure</strong> The creature is ${cond("Frightened", 2)}.<br/><strong>Critical Failure</strong> The creature is ${cond("Frightened", 4)}.</p>`
  },
  {
    id: "stench-aura",
    name: "Stench Aura",
    category: "aura",
    roles: ["brute", "boss"],
    actionType: "passive",
    actions: null,
    actionCategory: "defensive",
    costLabel: "Aura",
    traits: ["aura", "olfactory"],
    summary: "30-ft aura forcing a Fortitude save vs Sickened 1 (Slowed 1 on crit fail).",
    buildDescription: ({ dc, cond }) =>
      `<p><strong>30 feet</strong>. A creature entering the aura or starting its turn inside must succeed at a @Check[fortitude|dc:${dc}] save or become ${cond("Sickened", 1)} (plus ${cond("Slowed", 1)} while sickened on a critical failure). On a success, the creature is temporarily immune for 1 minute.</p>`
  },
  {
    id: "terrifying-roar",
    name: "Terrifying Roar",
    category: "aura",
    roles: ["brute", "boss", "trickster"],
    actionType: "action",
    actions: 1,
    actionCategory: "offensive",
    costLabel: "1A",
    traits: ["auditory", "emotion", "fear", "mental"],
    summary: "30-ft roar forcing Will saves vs Frightened 1/2 (1-min immunity).",
    buildDescription: ({ dc, cond }) =>
      `<p>The monster lets out a bone-rattling roar. Each enemy within 30 feet must attempt a @Check[will|dc:${dc}] save or become ${cond("Frightened", 1)} (${cond("Frightened", 2)} on a critical failure). Targets are then temporarily immune for 1 minute.</p>`
  },

  // ---- Magic & Senses ----
  {
    id: "spell-deflection",
    name: "Arcane Ward / Deflect",
    category: "magic",
    roles: ["spellcaster", "boss"],
    actionType: "reaction",
    actions: null,
    actionCategory: "defensive",
    costLabel: "Reaction",
    traits: ["magical"],
    summary: "Once per minute, gain +2 circumstance bonus to AC or save vs a spell.",
    buildDescription: () =>
      `<p><strong>Frequency</strong> once per minute. <strong>Trigger</strong> The monster is targeted by a spell or forced to make a saving throw against a magical effect.</p><p><strong>Effect</strong> The monster weaves a quick ward, gaining a +2 circumstance bonus to AC or its saving throw against the triggering effect.</p>`
  },
  {
    id: "shadow-blend",
    name: "Shadow Slip",
    category: "magic",
    roles: ["skirmisher", "sniper", "trickster", "spellcaster"],
    actionType: "action",
    actions: 1,
    actionCategory: "defensive",
    costLabel: "1A",
    traits: ["shadow"],
    summary: "Stride half Speed and become Concealed until start of next turn.",
    buildDescription: ({ cond }) =>
      `<p>The monster melts into nearby shadows, Striding up to half its Speed and becoming ${cond("Concealed")} until the start of its next turn.</p>`
  },
  {
    id: "telepathy",
    name: "Telepathy 60 ft",
    category: "magic",
    roles: ["spellcaster", "boss", "trickster"],
    actionType: "passive",
    actions: null,
    actionCategory: "interaction",
    costLabel: "Sense",
    traits: ["mental"],
    summary: "Communicate telepathically with any creature within 60 ft sharing a language.",
    buildDescription: () =>
      `<p>The monster can communicate telepathically with any creature within 60 feet with which it shares a language.</p>`
  },
  {
    id: "scent",
    name: "Scent (Imprecise 30 ft)",
    category: "magic",
    roles: ["skirmisher", "brute", "sniper"],
    actionType: "passive",
    actions: null,
    actionCategory: "interaction",
    costLabel: "Sense",
    traits: [],
    sense: { type: "scent", acuity: "imprecise", range: 30 },
    summary: "Adds imprecise Scent 30 ft directly to the creature's PF2e senses.",
    buildDescription: () =>
      `<p>The monster can smell creatures within 30 feet as an imprecise sense.</p>`
  },
  {
    id: "tremorsense",
    name: "Tremorsense (Imprecise 30 ft)",
    category: "magic",
    roles: ["brute", "boss"],
    actionType: "passive",
    actions: null,
    actionCategory: "interaction",
    costLabel: "Sense",
    traits: [],
    sense: { type: "tremorsense", acuity: "imprecise", range: 30 },
    summary: "Adds imprecise Tremorsense 30 ft directly to the creature's PF2e senses.",
    buildDescription: () =>
      `<p>The monster feels vibrations through the ground within 30 feet as an imprecise sense.</p>`
  }
];
