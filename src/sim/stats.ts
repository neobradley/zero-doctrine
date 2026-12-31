import type {
  BlackSwanEventDef,
  ChipItem,
  OperatorDef,
  OperatorProgress,
  PlayableGeneralId,
  UnitStats,
} from '../data/types';
import {
  getGeneralAffinity,
  getOperatorBondsForUnit,
  type GeneralAffinityEntry,
  type OperatorBondDef,
  type SynergyStatMod,
} from '../data/synergies';

export function xpNeededForLevel(level: number): number {
  return 250 + (level - 1) * 140;
}

export function starMultiplier(stars: number): number {
  return 1 + (Math.max(1, Math.min(5, stars)) - 1) * 0.14;
}

export function getChipEnhanceMult(level: number = 0): number {
  return 1 + Math.max(0, Math.min(5, level)) * 0.12;
}

export interface ChipBonuses {
  hp: number;
  atk: number;
  spd: number;
  pen: number;
  pot: number;
  counterChance: number;
  shield: number;
}

export function getScaledChipStats(chip: ChipItem): ChipBonuses {
  const m = getChipEnhanceMult(chip.enhanceLevel ?? 0);
  const rawShd =
    chip.shieldBonus != null
      ? chip.shieldBonus
      : chip.slot === 'shd' && chip.hpBonus
        ? Math.round(chip.hpBonus * 0.75)
        : 0;
  return {
    spd: Math.round((chip.spdBonus ?? 0) * m),
    atk: Math.round((chip.atkBonus ?? 0) * m),
    hp: Math.round((chip.hpBonus ?? 0) * m),
    shield: Math.round(rawShd * m),
    pen: Number(((chip.penBonus ?? 0) * m).toFixed(2)),
    pot: Number(((chip.potBonus ?? 0) * m).toFixed(2)),
    counterChance: Number(((chip.counterChance ?? 0) * m).toFixed(2)),
  };
}

export function scoreChip(chip: ChipItem, opDef?: OperatorDef): number {
  const s = getScaledChipStats(chip);
  const rarityWeight =
    chip.rarity === 'mythic' ? 80 : chip.rarity === 'elite' ? 45 : chip.rarity === 'rare' ? 20 : 0;
  let base =
    s.spd * 4.5 +
    s.atk * 2.2 +
    s.hp * 0.25 +
    s.shield * 0.28 +
    s.pen * 380 +
    s.pot * 260 +
    s.counterChance * 320;
  if (opDef && opDef.recommendedChips.includes(chip.slot)) {
    base *= 1.15;
  }
  return Math.round(base + rarityWeight + (chip.enhanceLevel ?? 0) * 18);
}

export function computeChipBonuses(
  progress: OperatorProgress,
  chipInventory: ChipItem[],
): ChipBonuses {
  const chipMap = new Map(chipInventory.map((c) => [c.id, c]));
  const out: ChipBonuses = {
    hp: 0,
    atk: 0,
    spd: 0,
    pen: 0,
    pot: 0,
    counterChance: 0,
    shield: 0,
  };

  for (const cid of progress.chips) {
    if (!cid) continue;
    const chip = chipMap.get(cid);
    if (!chip) continue;
    const s = getScaledChipStats(chip);
    out.spd += s.spd;
    out.pen += s.pen;
    out.pot += s.pot;
    out.hp += s.hp;
    out.atk += s.atk;
    out.counterChance += s.counterChance;
    out.shield += s.shield;
  }
  return out;
}

export function computeEffectiveStats(
  def: OperatorDef,
  progress: OperatorProgress,
  chipInventory: ChipItem[],
): UnitStats {
  const lvlScale = 1 + (progress.level - 1) * 0.06;
  const sMult = starMultiplier(progress.stars);
  const combined = lvlScale * sMult;
  const bonus = computeChipBonuses(progress, chipInventory);

  return {
    hp: Math.round(def.baseStats.hp * combined + bonus.hp),
    atk: Math.round(def.baseStats.atk * combined + bonus.atk),
    def: Math.round(def.baseStats.def * combined),
    spd: Math.round(def.baseStats.spd + (progress.level - 1) * 1.1 + bonus.spd),
    pen: Math.min(0.8, def.baseStats.pen + bonus.pen),
    pot: Math.min(1.0, def.baseStats.pot + bonus.pot),
    counterChance: Math.min(0.65, def.baseStats.counterChance + bonus.counterChance),
    openingShield: bonus.shield,
  };
}

export function computeUnitSynergyMod(
  operatorId: string,
  squadIds: string[],
  generalId: PlayableGeneralId,
): {
  total: SynergyStatMod;
  generalAffinity: GeneralAffinityEntry | null;
  activeBonds: OperatorBondDef[];
} {
  const total: SynergyStatMod = {};
  const addMod = (m: SynergyStatMod) => {
    if (m.hpPct) total.hpPct = (total.hpPct ?? 0) + m.hpPct;
    if (m.atkPct) total.atkPct = (total.atkPct ?? 0) + m.atkPct;
    if (m.spdFlat) total.spdFlat = (total.spdFlat ?? 0) + m.spdFlat;
    if (m.penFlat) total.penFlat = (total.penFlat ?? 0) + m.penFlat;
    if (m.potFlat) total.potFlat = (total.potFlat ?? 0) + m.potFlat;
    if (m.ctrFlat) total.ctrFlat = (total.ctrFlat ?? 0) + m.ctrFlat;
    if (m.shieldFlat) total.shieldFlat = (total.shieldFlat ?? 0) + m.shieldFlat;
  };

  const generalAffinity = getGeneralAffinity(generalId, operatorId);
  if (generalAffinity) addMod(generalAffinity.bonus);

  const activeBonds = getOperatorBondsForUnit(operatorId, squadIds)
    .filter((b) => b.active)
    .map((b) => b.bond);
  for (const bond of activeBonds) {
    addMod(bond.bonus);
  }

  return { total, generalAffinity, activeBonds };
}

export function applySynergyMod(base: UnitStats, mod: SynergyStatMod): UnitStats {
  return {
    hp: Math.round(base.hp * (1 + (mod.hpPct ?? 0))),
    atk: Math.round(base.atk * (1 + (mod.atkPct ?? 0))),
    def: base.def,
    spd: Math.round(base.spd + (mod.spdFlat ?? 0)),
    pen: Math.min(0.85, Number((base.pen + (mod.penFlat ?? 0)).toFixed(2))),
    pot: Math.min(1.0, Number((base.pot + (mod.potFlat ?? 0)).toFixed(2))),
    counterChance: Math.min(0.7, Number((base.counterChance + (mod.ctrFlat ?? 0)).toFixed(2))),
    openingShield: (base.openingShield ?? 0) + (mod.shieldFlat ?? 0),
  };
}

export function getSynergyCount(
  squadDefs: OperatorDef[],
  synergyFaction: string,
): number {
  return squadDefs.filter((d) => d.faction === synergyFaction).length;
}

export function getCorridorDiscount(hedging: number): number {
  if (hedging >= 50) return 0.8;
  if (hedging >= 20) return 0.85;
  if (hedging <= -50) return 1.25;
  if (hedging <= -20) return 1.15;
  return 1.0;
}

export function getCorridorCooldownMult(hedging: number): number {
  if (hedging >= 25) return 1.1; // +10% faster general energy gain
  if (hedging <= -25) return 0.88; // penalized when alienated
  return 1.0;
}

export function getEffectiveStockpileCost(
  baseCost: number,
  eventDef: BlackSwanEventDef | undefined,
): number {
  if (baseCost <= 0) return 0;
  const mult = eventDef?.stockpileCostMult ?? 1.0;
  return Math.max(1, Math.round(baseCost * mult));
}
