import { STARTER_CHIPS } from '../data/chips';
import { BLACK_SWAN_EVENTS, EVENT_MAP } from '../data/events';
import { MISSION_MAP } from '../data/missions';
import { OPERATOR_MAP, OPERATORS } from '../data/operators';
import { PROTOCOL_MAP, computeProtocolSummary } from '../data/protocols';
import type {
  BattleMode,
  BattleSpeed,
  ChipItem,
  ChipSlotType,
  DiplomaticOption,
  MissionDef,
  PlayableGeneralId,
  SaveDataV1,
} from '../data/types';
import { getCorridorDiscount, scoreChip, xpNeededForLevel } from '../sim/stats';
import type { BattleResult } from '../sim/battleEngine';

const STORAGE_KEY = 'zero_doctrine_save_v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SquadGrowthEntry {
  id: string;
  callsign: string;
  oldLevel: number;
  newLevel: number;
  xpGained: number;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined') return null;
    const storage = window.localStorage;
    if (!storage) return null;
    const probeKey = '__zd_storage_probe__';
    storage.setItem(probeKey, '1');
    storage.removeItem(probeKey);
    return storage;
  } catch {
    return null;
  }
}

export function createDefaultSave(): SaveDataV1 {
  const operators: SaveDataV1['operators'] = {};
  for (const op of OPERATORS) {
    operators[op.id] = {
      unlocked: op.unlockedByDefault,
      level: op.id === 'fogbell' ? 3 : op.id === 'anvil' ? 3 : 2,
      xp: 0,
      stars: 2,
      chips: [null, null, null],
    };
  }
  // Equip a couple of starter chips immediately so roster feels alive
  operators.fogbell.chips[0] = 'chip_spd_1';
  operators.viper.chips[1] = 'chip_pen_1';
  operators.anvil.chips[2] = 'chip_shd_1';

  return {
    version: 1,
    resources: {
      xpPool: 1600,
      credits: 1200,
      intel: 40,
      coalitionMandate: 68,
      precisionStockpile: 70,
      corridorHedging: 10,
    },
    selectedGeneralId: 'skyeye',
    activeSquadIds: ['fogbell', 'ghostband', 'anvil', 'viper'],
    activeEventId: BLACK_SWAN_EVENTS[3].id, // 灰色檢疫與晶片限運 (fits Chapter 1!)
    operators,
    chipInventory: STARTER_CHIPS.map((c) => ({ ...c })),
    campaign: {
      clearedStars: {},
      choicesMade: {},
      unlockedIntelLogs: ['log_intro', 'log_factions', 'log_corridor'],
      missionsPlayed: 0,
      bestEndlessWave: 0,
      bestMissionThreat: {},
      selectedProtocols: [],
    },
    settings: {
      battleMode: 'semi',
      speed: 2,
      muted: false,
      cutInEnabled: true,
    },
  };
}

export class SaveStore {
  data: SaveDataV1;
  private storage: StorageLike | null;

  constructor(storage: StorageLike | null = getDefaultStorage()) {
    this.storage = storage;
    this.data = this.load();
  }

  private load(): SaveDataV1 {
    if (!this.storage) return createDefaultSave();
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultSave();
      const parsed = JSON.parse(raw) as Partial<SaveDataV1>;
      if (parsed.version !== 1 || !parsed.resources || !parsed.operators) {
        return createDefaultSave();
      }
      const data = parsed as SaveDataV1;
      for (const op of OPERATORS) {
        if (!data.operators[op.id]) {
          data.operators[op.id] = {
            unlocked: op.unlockedByDefault,
            level: 2,
            xp: 0,
            stars: 2,
            chips: [null, null, null],
          };
        }
      }
      data.campaign.clearedStars ??= {};
      data.campaign.choicesMade ??= {};
      data.campaign.unlockedIntelLogs ??= ['log_intro', 'log_factions', 'log_corridor'];
      data.campaign.missionsPlayed ??= 0;
      data.campaign.bestEndlessWave ??= 0;
      data.campaign.bestMissionThreat ??= {};
      data.campaign.selectedProtocols ??= [];
      data.settings.cutInEnabled ??= true;
      return data;
    } catch {
      return createDefaultSave();
    }
  }

  persist(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore quota errors gracefully
    }
  }

  reset(): void {
    this.data = createDefaultSave();
    try {
      this.storage?.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage removal errors gracefully
    }
    this.persist();
  }

  selectGeneral(id: PlayableGeneralId): void {
    this.data.selectedGeneralId = id;
    this.persist();
  }

  setSettings(
    partial: Partial<{ battleMode: BattleMode; speed: BattleSpeed; muted: boolean; cutInEnabled: boolean }>,
  ): void {
    this.data.settings = { ...this.data.settings, ...partial };
    this.persist();
  }

  toggleSquadMember(operatorId: string): boolean {
    const prog = this.data.operators[operatorId];
    if (!prog || !prog.unlocked) return false;
    const idx = this.data.activeSquadIds.indexOf(operatorId);
    if (idx >= 0) {
      if (this.data.activeSquadIds.length <= 1) return false;
      this.data.activeSquadIds.splice(idx, 1);
      this.persist();
      return true;
    }
    if (this.data.activeSquadIds.length >= 4) {
      this.data.activeSquadIds[3] = operatorId;
    } else {
      this.data.activeSquadIds.push(operatorId);
    }
    this.persist();
    return true;
  }

  trainOperator(operatorId: string, xpAmount: number = 350): boolean {
    const prog = this.data.operators[operatorId];
    if (!prog || !prog.unlocked) return false;
    if (this.data.resources.xpPool < xpAmount || prog.level >= 30) return false;

    this.data.resources.xpPool -= xpAmount;
    prog.xp += xpAmount;
    while (prog.level < 30 && prog.xp >= xpNeededForLevel(prog.level)) {
      prog.xp -= xpNeededForLevel(prog.level);
      prog.level += 1;
    }
    this.persist();
    return true;
  }

  getXpToNextLevel(operatorId: string): number {
    const prog = this.data.operators[operatorId];
    if (!prog || !prog.unlocked || prog.level >= 30) return 0;
    return Math.max(1, xpNeededForLevel(prog.level) - prog.xp);
  }

  trainToNextLevel(operatorId: string): { levelsGained: number; xpSpent: number } {
    const prog = this.data.operators[operatorId];
    if (!prog || !prog.unlocked || prog.level >= 30 || this.data.resources.xpPool <= 0) {
      return { levelsGained: 0, xpSpent: 0 };
    }
    const startLvl = prog.level;
    const needed = this.getXpToNextLevel(operatorId);
    const spend = Math.min(this.data.resources.xpPool, needed);
    this.data.resources.xpPool -= spend;
    prog.xp += spend;
    while (prog.level < 30 && prog.xp >= xpNeededForLevel(prog.level)) {
      prog.xp -= xpNeededForLevel(prog.level);
      prog.level += 1;
    }
    this.persist();
    return { levelsGained: prog.level - startLvl, xpSpent: spend };
  }

  trainMaxLevels(operatorId: string, maxLevels: number = 5): { levelsGained: number; xpSpent: number } {
    const prog = this.data.operators[operatorId];
    if (!prog || !prog.unlocked || prog.level >= 30 || this.data.resources.xpPool <= 0) {
      return { levelsGained: 0, xpSpent: 0 };
    }
    const startLvl = prog.level;
    let totalSpent = 0;
    while (prog.level < 30 && prog.level - startLvl < maxLevels && this.data.resources.xpPool > 0) {
      const need = Math.max(1, xpNeededForLevel(prog.level) - prog.xp);
      if (this.data.resources.xpPool >= need) {
        this.data.resources.xpPool -= need;
        prog.xp += need;
        totalSpent += need;
        prog.xp -= xpNeededForLevel(prog.level);
        prog.level += 1;
      } else {
        if (totalSpent === 0) {
          const spend = this.data.resources.xpPool;
          this.data.resources.xpPool = 0;
          prog.xp += spend;
          totalSpent += spend;
        }
        break;
      }
    }
    this.persist();
    return { levelsGained: prog.level - startLvl, xpSpent: totalSpent };
  }

  trainSquadOneLevel(): { upgraded: { id: string; oldLevel: number; newLevel: number }[]; xpSpent: number } {
    const upgraded: { id: string; oldLevel: number; newLevel: number }[] = [];
    let xpSpent = 0;
    const sortedIds = [...this.data.activeSquadIds].sort((a, b) => {
      const pa = this.data.operators[a]?.level ?? 99;
      const pb = this.data.operators[b]?.level ?? 99;
      return pa - pb;
    });
    for (const id of sortedIds) {
      const prog = this.data.operators[id];
      if (!prog || !prog.unlocked || prog.level >= 30) continue;
      const need = Math.max(1, xpNeededForLevel(prog.level) - prog.xp);
      if (this.data.resources.xpPool >= need) {
        const oldLevel = prog.level;
        this.data.resources.xpPool -= need;
        prog.xp = 0;
        prog.level += 1;
        xpSpent += need;
        upgraded.push({ id, oldLevel, newLevel: prog.level });
      }
    }
    if (xpSpent > 0) this.persist();
    return { upgraded, xpSpent };
  }

  getForgeCost(): { credits: number; intel: number } {
    return {
      credits: Math.round(600 * getCorridorDiscount(this.data.resources.corridorHedging)),
      intel: 15,
    };
  }

  forgeChip(slot: ChipSlotType): { chip: ChipItem; creditsSpent: number; intelSpent: number } | null {
    const cost = this.getForgeCost();
    if (this.data.resources.credits < cost.credits || this.data.resources.intel < cost.intel) {
      return null;
    }
    this.data.resources.credits -= cost.credits;
    this.data.resources.intel -= cost.intel;

    const eliteChance = this.data.resources.corridorHedging >= 20 ? 0.55 : 0.35;
    const isElite = Math.random() < eliteChance;
    const rarity: ChipItem['rarity'] = isElite ? 'elite' : 'rare';
    const uid = `chip_forge_${Date.now()}_${Math.floor(Math.random() * 10000)}`;

    let chip: ChipItem;
    if (slot === 'spd') {
      chip = {
        id: uid,
        slot: 'spd',
        rarity,
        name: isElite ? '量子鏈路時脈核' : '改裝高速演算片',
        spdBonus: isElite ? 22 + Math.floor(Math.random() * 6) : 15 + Math.floor(Math.random() * 5),
        atkBonus: isElite ? 20 + Math.floor(Math.random() * 12) : 10 + Math.floor(Math.random() * 8),
      };
    } else if (slot === 'pen') {
      chip = {
        id: uid,
        slot: 'pen',
        rarity,
        name: isElite ? '貧鈾破甲電戰芯' : '高頻穿甲干擾片',
        penBonus: Number((isElite ? 0.2 + Math.random() * 0.08 : 0.12 + Math.random() * 0.06).toFixed(2)),
        potBonus: Number((isElite ? 0.18 + Math.random() * 0.08 : 0.1 + Math.random() * 0.06).toFixed(2)),
        atkBonus: isElite ? 24 + Math.floor(Math.random() * 14) : 12 + Math.floor(Math.random() * 10),
      };
    } else {
      const hp = isElite ? 300 + Math.floor(Math.random() * 90) : 200 + Math.floor(Math.random() * 60);
      chip = {
        id: uid,
        slot: 'shd',
        rarity,
        name: isElite ? '複合奈米反應甲' : '艦載強化護盾片',
        hpBonus: hp,
        shieldBonus: Math.round(hp * 0.88),
        counterChance: Number((isElite ? 0.14 + Math.random() * 0.06 : 0.08 + Math.random() * 0.05).toFixed(2)),
      };
    }

    this.data.chipInventory.push(chip);
    this.persist();
    return { chip, creditsSpent: cost.credits, intelSpent: cost.intel };
  }

  getHighestOperatorLevel(): number {
    let max = 1;
    for (const prog of Object.values(this.data.operators)) {
      if (prog.unlocked && prog.level > max) max = prog.level;
    }
    return max;
  }

  getChipUpgradeCost(chipId: string): number {
    const chip = this.data.chipInventory.find((c) => c.id === chipId);
    if (!chip) return 0;
    const lvl = chip.enhanceLevel ?? 0;
    if (lvl >= 5) return 0;
    return Math.round(250 * (lvl + 1) * getCorridorDiscount(this.data.resources.corridorHedging));
  }

  upgradeChip(chipId: string): { chip: ChipItem; cost: number } | null {
    const chip = this.data.chipInventory.find((c) => c.id === chipId);
    if (!chip) return null;
    const lvl = chip.enhanceLevel ?? 0;
    if (lvl >= 5) return null;
    const cost = this.getChipUpgradeCost(chipId);
    if (this.data.resources.credits < cost) return null;
    this.data.resources.credits -= cost;
    chip.enhanceLevel = lvl + 1;
    this.persist();
    return { chip, cost };
  }

  dismantleChip(chipId: string): number {
    const idx = this.data.chipInventory.findIndex((c) => c.id === chipId);
    if (idx < 0) return 0;
    for (const prog of Object.values(this.data.operators)) {
      if (prog.chips.includes(chipId)) return 0;
    }
    const [chip] = this.data.chipInventory.splice(idx, 1);
    const base =
      chip.rarity === 'mythic'
        ? 650
        : chip.rarity === 'elite'
          ? 400
          : chip.rarity === 'rare'
            ? 260
            : 180;
    const refund = base + (chip.enhanceLevel ?? 0) * 120;
    this.data.resources.credits += refund;
    this.persist();
    return refund;
  }

  dismantleUnusedByRarity(rarity: 'common' | 'rare'): { count: number; refund: number } {
    const usedIds = new Set<string>();
    for (const prog of Object.values(this.data.operators)) {
      for (const cid of prog.chips) {
        if (cid) usedIds.add(cid);
      }
    }
    const targets = this.data.chipInventory
      .filter((c) => c.rarity === rarity && !usedIds.has(c.id))
      .map((c) => c.id);
    let refund = 0;
    let count = 0;
    for (const cid of targets) {
      const r = this.dismantleChip(cid);
      if (r > 0) {
        refund += r;
        count += 1;
      }
    }
    return { count, refund };
  }

  autoEquipOperator(operatorId: string): number {
    const prog = this.data.operators[operatorId];
    const opDef = OPERATOR_MAP[operatorId];
    if (!prog || !prog.unlocked || !opDef) return 0;

    const otherUsed = new Set<string>();
    for (const [id, other] of Object.entries(this.data.operators)) {
      if (id === operatorId) continue;
      for (const cid of other.chips) {
        if (cid) otherUsed.add(cid);
      }
    }

    const slotTypes: ChipSlotType[] = ['spd', 'pen', 'shd'];
    let changed = 0;
    for (let i = 0; i < 3; i++) {
      const sType = slotTypes[i];
      const candidates = this.data.chipInventory
        .filter((c) => c.slot === sType && !otherUsed.has(c.id))
        .sort((a, b) => scoreChip(b, opDef) - scoreChip(a, opDef));
      const bestId = candidates[0]?.id ?? null;
      if (prog.chips[i] !== bestId) {
        prog.chips[i] = bestId;
        changed += 1;
      }
    }
    if (changed > 0) this.persist();
    return changed;
  }

  autoEquipSquad(): number {
    const activeIds = this.data.activeSquadIds.filter((id) => this.data.operators[id]?.unlocked);
    const prevSnapshot = new Map<string, string>();
    for (const [id, prog] of Object.entries(this.data.operators)) {
      prevSnapshot.set(id, prog.chips.join('|'));
    }

    // Unequip all chips first so active squad receives optimal distribution without leaving leftovers on bench
    for (const prog of Object.values(this.data.operators)) {
      prog.chips = [null, null, null];
    }

    const slotTypes: ChipSlotType[] = ['spd', 'pen', 'shd'];
    for (let slotIdx = 0; slotIdx < 3; slotIdx++) {
      const sType = slotTypes[slotIdx];
      const remainingOps = new Set(activeIds);
      const remainingChips = this.data.chipInventory.filter((c) => c.slot === sType);

      while (remainingOps.size > 0 && remainingChips.length > 0) {
        let bestOpId: string | null = null;
        let bestChipIdx = -1;
        let bestScore = -1;
        for (const opId of remainingOps) {
          const opDef = OPERATOR_MAP[opId];
          for (let ci = 0; ci < remainingChips.length; ci++) {
            const sc = scoreChip(remainingChips[ci], opDef);
            if (sc > bestScore) {
              bestScore = sc;
              bestOpId = opId;
              bestChipIdx = ci;
            }
          }
        }
        if (!bestOpId || bestChipIdx < 0) break;
        const [picked] = remainingChips.splice(bestChipIdx, 1);
        this.data.operators[bestOpId].chips[slotIdx] = picked.id;
        remainingOps.delete(bestOpId);
      }
    }

    let changed = 0;
    for (const [id, prog] of Object.entries(this.data.operators)) {
      if (prevSnapshot.get(id) !== prog.chips.join('|')) changed += 1;
    }
    this.persist();
    return changed;
  }

  toggleProtocol(id: string): void {
    if (!PROTOCOL_MAP[id]) return;
    const list = this.data.campaign.selectedProtocols;
    const idx = list.indexOf(id);
    if (idx >= 0) {
      list.splice(idx, 1);
    } else {
      list.push(id);
    }
    this.persist();
  }

  clearProtocols(): void {
    this.data.campaign.selectedProtocols = [];
    this.persist();
  }

  promoteOperator(operatorId: string): boolean {
    const prog = this.data.operators[operatorId];
    if (!prog || !prog.unlocked || prog.stars >= 5) return false;
    const intelCost = 20 * prog.stars;
    const creditCost = Math.round(
      400 * prog.stars * getCorridorDiscount(this.data.resources.corridorHedging),
    );
    if (this.data.resources.intel < intelCost || this.data.resources.credits < creditCost) {
      return false;
    }
    this.data.resources.intel -= intelCost;
    this.data.resources.credits -= creditCost;
    prog.stars += 1;
    this.persist();
    return true;
  }

  recruitOperator(operatorId: string): boolean {
    const def = OPERATOR_MAP[operatorId];
    const prog = this.data.operators[operatorId];
    if (!def || !prog || prog.unlocked) return false;
    if (def.recruitMinHedging != null && this.data.resources.corridorHedging < def.recruitMinHedging) {
      return false;
    }
    const cost = Math.round(
      (def.recruitCostCredits ?? 1500) * getCorridorDiscount(this.data.resources.corridorHedging),
    );
    if (this.data.resources.credits < cost) return false;
    this.data.resources.credits -= cost;
    prog.unlocked = true;
    this.persist();
    return true;
  }

  equipChip(
    operatorId: string,
    slotIndex: 0 | 1 | 2,
    chipId: string | null,
  ): { changed: boolean; movedFromOperatorId?: string } {
    const prog = this.data.operators[operatorId];
    if (!prog || !prog.unlocked) return { changed: false };
    if (prog.chips[slotIndex] === chipId) return { changed: false };
    let movedFromOperatorId: string | undefined;
    if (chipId) {
      // Remove chip from any other operator so each chip instance belongs to one slot
      for (const [otherId, other] of Object.entries(this.data.operators)) {
        for (let i = 0; i < 3; i++) {
          if (other.chips[i] === chipId) {
            other.chips[i] = null;
            if (otherId !== operatorId) {
              movedFromOperatorId = otherId;
            }
          }
        }
      }
    }
    prog.chips[slotIndex] = chipId;
    this.persist();
    return { changed: true, movedFromOperatorId };
  }

  private addChipIfMissing(chip: ChipItem): boolean {
    if (!this.data.chipInventory.some((c) => c.id === chip.id)) {
      this.data.chipInventory.push({ ...chip });
      return true;
    }
    return false;
  }

  private unlockLog(logId: string): void {
    if (!this.data.campaign.unlockedIntelLogs.includes(logId)) {
      this.data.campaign.unlockedIntelLogs.push(logId);
    }
  }

  private grantDirectSquadXp(xpEach: number): SquadGrowthEntry[] {
    const out: SquadGrowthEntry[] = [];
    if (xpEach <= 0) return out;
    for (const id of this.data.activeSquadIds) {
      const prog = this.data.operators[id];
      const def = OPERATOR_MAP[id];
      if (!prog || !def || !prog.unlocked) continue;
      const oldLevel = prog.level;
      if (prog.level < 30) {
        prog.xp += xpEach;
        while (prog.level < 30 && prog.xp >= xpNeededForLevel(prog.level)) {
          prog.xp -= xpNeededForLevel(prog.level);
          prog.level += 1;
        }
      }
      out.push({
        id,
        callsign: def.callsign,
        oldLevel,
        newLevel: prog.level,
        xpGained: xpEach,
      });
    }
    return out;
  }

  applyMissionOutcome(
    mission: MissionDef,
    result: BattleResult,
  ): {
    xpGained: number;
    creditsGained: number;
    intelGained: number;
    droppedChip?: ChipItem;
    triggerDilemma: boolean;
    squadGrowth: SquadGrowthEntry[];
    unlockedOperatorName?: string;
  } {
    const eventDef = EVENT_MAP[this.data.activeEventId];
    const credMult = eventDef?.creditRewardMult ?? 1.0;
    const proto = computeProtocolSummary(this.data.campaign.selectedProtocols);

    // Deduct spent precision stockpile and partially replenish
    this.data.resources.precisionStockpile = Math.max(
      0,
      Math.min(100, this.data.resources.precisionStockpile - result.stockpileSpent + (result.won ? 10 : 4)),
    );

    this.data.campaign.missionsPlayed += 1;

    if (mission.type === 'endless') {
      const waves = Math.max(0, result.wavesCleared ?? 0);
      if (waves > this.data.campaign.bestEndlessWave) {
        this.data.campaign.bestEndlessWave = waves;
      }
      const multWaves = Math.max(1, waves);
      const xpGained = Math.round(mission.rewards.xp * multWaves * proto.xpMult * (waves > 0 ? 1 : 0.3));
      const creditsGained = Math.round(mission.rewards.credits * multWaves * credMult * proto.creditMult * (waves > 0 ? 1 : 0.3));
      const intelGained = Math.round(mission.rewards.intel * multWaves * proto.intelMult * (waves > 0 ? 1 : 0));

      this.data.resources.xpPool += xpGained;
      this.data.resources.credits += creditsGained;
      this.data.resources.intel += intelGained;

      let droppedChip: ChipItem | undefined;
      if (waves >= 6) {
        const c6: ChipItem = {
          id: 'chip_endless_w6',
          slot: 'pen',
          rarity: 'elite',
          name: '海峽防衛終局穿甲核',
          penBonus: 0.3,
          potBonus: 0.24,
          atkBonus: 44,
        };
        if (this.addChipIfMissing(c6)) droppedChip = c6;
      }
      if (!droppedChip && waves >= 3) {
        const c3: ChipItem = {
          id: 'chip_endless_w3',
          slot: 'spd',
          rarity: 'elite',
          name: '無盡演習超頻脈衝核',
          spdBonus: 26,
          atkBonus: 28,
        };
        if (this.addChipIfMissing(c3)) droppedChip = c3;
      }

      const fieldXp = Math.round(xpGained * 0.4);
      const squadGrowth = this.grantDirectSquadXp(fieldXp);
      this.persist();
      return { xpGained, creditsGained, intelGained, droppedChip, triggerDilemma: false, squadGrowth };
    }

    if (result.won) {
      const prevStars = this.data.campaign.clearedStars[mission.id] ?? 0;
      const baseXp = prevStars > 0 ? mission.rewards.xp * 0.65 : mission.rewards.xp;
      const baseCr = prevStars > 0 ? mission.rewards.credits * 0.7 : mission.rewards.credits;
      const baseIn = prevStars > 0 ? mission.rewards.intel * 0.5 : mission.rewards.intel;

      const xpGained = Math.round(baseXp * proto.xpMult);
      const creditsGained = Math.round(baseCr * credMult * proto.creditMult);
      const intelGained = Math.round(baseIn * proto.intelMult);

      this.data.resources.xpPool += xpGained;
      this.data.resources.credits += creditsGained;
      this.data.resources.intel += intelGained;

      // Coalition mandate decays slightly if mission dragged past 120s
      const mandatePenalty = result.elapsedSeconds > 120 ? -5 : 0;
      this.data.resources.coalitionMandate = clamp(
        this.data.resources.coalitionMandate + mission.mandateOnWin + mandatePenalty,
        0,
        100,
      );
      this.data.resources.corridorHedging = clamp(
        this.data.resources.corridorHedging + mission.hedgingOnWin,
        -100,
        100,
      );

      this.data.campaign.clearedStars[mission.id] = Math.max(prevStars, result.stars);
      const threatLv = result.threatLevel ?? proto.riskLevel;
      if (threatLv > 0) {
        this.data.campaign.bestMissionThreat[mission.id] = Math.max(
          this.data.campaign.bestMissionThreat[mission.id] ?? 0,
          threatLv,
        );
      }
      this.unlockLog(mission.rewards.intelLogId);

      let unlockedOperatorName: string | undefined;
      if (mission.id === 'm1_3' && this.data.operators.cinder && !this.data.operators.cinder.unlocked) {
        this.data.operators.cinder.unlocked = true;
        unlockedOperatorName = 'CINDER · 燼火';
      }

      let droppedChip: ChipItem | undefined;
      if (mission.rewards.dropChip && prevStars === 0) {
        if (this.addChipIfMissing(mission.rewards.dropChip)) {
          droppedChip = mission.rewards.dropChip;
        }
      }

      // Rotate black swan event every 3 missions
      if (this.data.campaign.missionsPlayed % 3 === 0) {
        const idx = BLACK_SWAN_EVENTS.findIndex((e) => e.id === this.data.activeEventId);
        const next = BLACK_SWAN_EVENTS[(idx + 1) % BLACK_SWAN_EVENTS.length];
        this.data.activeEventId = next.id;
      }

      const triggerDilemma = Boolean(
        mission.dilemma && !this.data.campaign.choicesMade[mission.dilemma.id],
      );

      const squadGrowth = this.grantDirectSquadXp(Math.round(xpGained * 0.4));
      this.persist();
      return { xpGained, creditsGained, intelGained, droppedChip, triggerDilemma, squadGrowth, unlockedOperatorName };
    }

    // Defeat consolation
    this.data.resources.coalitionMandate = clamp(
      this.data.resources.coalitionMandate + mission.mandateOnLoss,
      0,
      100,
    );
    const xpGained = Math.round(mission.rewards.xp * 0.2);
    const creditsGained = Math.round(mission.rewards.credits * 0.15);
    this.data.resources.xpPool += xpGained;
    this.data.resources.credits += creditsGained;
    const squadGrowth = this.grantDirectSquadXp(Math.round(xpGained * 0.4));
    this.persist();
    return { xpGained, creditsGained, intelGained: 0, triggerDilemma: false, squadGrowth };
  }

  applyDilemmaChoice(dilemmaId: string, option: DiplomaticOption): void {
    this.data.campaign.choicesMade[dilemmaId] = option.id;
    this.data.resources.corridorHedging = clamp(
      this.data.resources.corridorHedging + option.hedgingDelta,
      -100,
      100,
    );
    this.data.resources.coalitionMandate = clamp(
      this.data.resources.coalitionMandate + option.mandateDelta,
      0,
      100,
    );
    this.data.resources.precisionStockpile = clamp(
      this.data.resources.precisionStockpile + option.stockpileDelta,
      0,
      100,
    );
    this.data.resources.xpPool += option.xpBonus;
    this.data.resources.credits += option.creditsBonus;
    if (option.unlockOperatorId && this.data.operators[option.unlockOperatorId]) {
      this.data.operators[option.unlockOperatorId].unlocked = true;
    }
    if (option.grantChip) {
      this.addChipIfMissing(option.grantChip);
    }
    this.unlockLog(option.intelLogId);
    this.persist();
  }

  simMission(
    missionId: string,
    count: number = 3,
  ): { xp: number; credits: number; intel: number } | null {
    const mission = MISSION_MAP[missionId];
    if (!mission) return null;
    if ((this.data.campaign.clearedStars[missionId] ?? 0) < 3) return null;
    const eventDef = EVENT_MAP[this.data.activeEventId];
    const xp = Math.round(mission.rewards.xp * 0.65) * count;
    const credits = Math.round(mission.rewards.credits * 0.7 * (eventDef?.creditRewardMult ?? 1)) * count;
    const intel = Math.round(mission.rewards.intel * 0.5) * count;
    this.data.resources.xpPool += xp;
    this.data.resources.credits += credits;
    this.data.resources.intel += intel;
    this.data.resources.precisionStockpile = clamp(this.data.resources.precisionStockpile + count * 3, 0, 100);
    this.persist();
    return { xp, credits, intel };
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
