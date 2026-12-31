import { describe, expect, it } from 'vitest';
import { INTEL_LOG_MAP } from '../data/chips';
import { EVENT_MAP } from '../data/events';
import { APEX_MISSIONS, CHAPTERS, MISSION_MAP, MISSIONS } from '../data/missions';
import { OPERATOR_MAP } from '../data/operators';
import { BattleEngine } from './battleEngine';
import {
  applySynergyMod,
  computeEffectiveStats,
  computeUnitSynergyMod,
  getScaledChipStats,
  scoreChip,
} from './stats';
import { SaveStore, createDefaultSave } from '../store/saveStore';
import type { StorageLike } from '../store/saveStore';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('BattleEngine & SaveStore MVP mechanics', () => {
  it('advances ATB bars and completes OPS 1-1 immediately when HVT is eliminated', () => {
    const save = createDefaultSave();
    save.settings.battleMode = 'auto';
    save.settings.speed = 2;
    const m11 = MISSION_MAP.m1_1;
    const engine = new BattleEngine(m11, save, undefined, 42);

    // Run until finished or 200 simulated seconds
    for (let i = 0; i < 60 * 120 && !engine.finished; i++) {
      engine.step(1 / 60);
    }

    expect(engine.finished).toBe(true);
    expect(engine.result?.won).toBe(true);
    const hvt = engine.enemies.find((e) => e.isHvt);
    expect(hvt?.alive).toBe(false);
  });

  it('spawns reinforcements at 25s remaining and wins OPS 1-2 extraction when timer hits 0', () => {
    const save = createDefaultSave();
    save.settings.battleMode = 'semi';
    save.settings.speed = 4;
    // Boost squad survivability so they definitely survive the 90s hold
    for (const id of save.activeSquadIds) {
      save.operators[id].level = 12;
      save.operators[id].stars = 4;
    }
    const m12 = MISSION_MAP.m1_2;
    const engine = new BattleEngine(m12, save, undefined, 99);

    let sawReinforcement = false;
    for (let i = 0; i < 60 * 40 && !engine.finished; i++) {
      engine.step(1 / 60);
      const evs = engine.drainEvents();
      if (evs.some((e) => e.type === 'reinforcement')) sawReinforcement = true;
    }

    expect(sawReinforcement).toBe(true);
    expect(engine.finished).toBe(true);
    expect(engine.result?.won).toBe(true);
  });

  it('fires A-10 STRAFE causing damage, TM pushback, and event-adjusted stockpile consumption', () => {
    const save = createDefaultSave();
    save.selectedGeneralId = 'skyeye';
    const eventDef = EVENT_MAP.pandemic_lockdown; // stockpileCostMult = 1.3
    const engine = new BattleEngine(MISSION_MAP.m1_1, save, eventDef, 7);

    // Charge enough energy for 3★ A-10
    engine.allyEnergy = 80;
    const beforeStock = engine.availableStockpile;
    const beforeTotalHp = engine.enemies.reduce((sum, e) => sum + e.hp + e.shield, 0);
    engine.enemies[0].tm = 50;

    const fired = engine.useGeneralPower('a10');
    expect(fired).toBe(true);

    const expectedCost = Math.round(6 * 1.3);
    expect(engine.availableStockpile).toBe(beforeStock - expectedCost);
    expect(engine.stockpileSpent).toBe(expectedCost);
    const afterTotalHp = engine.enemies.reduce((sum, e) => sum + e.hp + e.shield, 0);
    expect(afterTotalHp).toBeLessThan(beforeTotalHp);
    expect(engine.enemies[0].tm).toBeLessThanOrEqual(30);
  });

  it('fires SHADOWNET BLACKOUT applying silence and -30 TM pushback', () => {
    const save = createDefaultSave();
    save.selectedGeneralId = 'shadownet';
    const engine = new BattleEngine(MISSION_MAP.m1_3, save, undefined, 11);

    engine.allyEnergy = 90;
    engine.enemies.forEach((e) => {
      e.tm = 60;
    });

    const ok = engine.useGeneralPower('blackout');
    expect(ok).toBe(true);
    for (const e of engine.enemies) {
      expect(e.tm).toBe(30);
      expect(e.statuses.some((s) => s.type === 'silence')).toBe(true);
    }
  });

  it('handles diplomatic dilemma options (unlock KESTREL vs hedging backlash) and 3-star SIM sweep', () => {
    const dilemma = MISSION_MAP.m1_2.dilemma!;

    // Option A: Share intel -> unlock KESTREL & hedging +25
    const storeA = new SaveStore(createMemoryStorage());
    const startHedgeA = storeA.data.resources.corridorHedging;
    storeA.applyDilemmaChoice(dilemma.id, dilemma.options[0]);
    expect(storeA.data.operators.kestrel.unlocked).toBe(true);
    expect(storeA.data.resources.corridorHedging).toBe(startHedgeA + 25);

    // Option B: Seize chips -> hedging -30 & elite chip
    const storeB = new SaveStore(createMemoryStorage());
    const startHedgeB = storeB.data.resources.corridorHedging;
    storeB.applyDilemmaChoice(dilemma.id, dilemma.options[1]);
    expect(storeB.data.operators.kestrel.unlocked).toBe(false);
    expect(storeB.data.resources.corridorHedging).toBe(startHedgeB - 30);
    expect(storeB.data.chipInventory.some((c) => c.rarity === 'elite')).toBe(true);

    // SIM sweep requires 3 stars
    expect(storeA.simMission('m1_1', 3)).toBeNull();
    storeA.applyMissionOutcome(MISSION_MAP.m1_1, {
      won: true,
      stars: 3,
      elapsedSeconds: 45,
      alliesAlive: 4,
      stockpileSpent: 6,
      reason: 'ok',
    });
    const beforeXp = storeA.data.resources.xpPool;
    const simRes = storeA.simMission('m1_1', 3);
    expect(simRes).not.toBeNull();
    expect(storeA.data.resources.xpPool).toBe(beforeXp + simRes!.xp);
  });

  it('operates cleanly in memory when storage is unavailable (null)', () => {
    const store = new SaveStore(null);
    const startXp = store.data.resources.xpPool;
    expect(startXp).toBeGreaterThan(0);

    store.selectGeneral('shadownet');
    store.trainOperator('fogbell', 350);
    expect(store.data.selectedGeneralId).toBe('shadownet');
    expect(store.data.resources.xpPool).toBe(startXp - 350);

    store.reset();
    expect(store.data.selectedGeneralId).toBe('skyeye');
    expect(store.data.resources.xpPool).toBe(startXp);
  });

  it('zeroes unit.shield when an expired shield status ticks down', () => {
    const save = createDefaultSave();
    save.settings.battleMode = 'manual';
    const engine = new BattleEngine(MISSION_MAP.m1_1, save, undefined, 21);

    // ANVIL starts without shield; grant a 1-turn shield status + amount
    const ally = engine.allies[0];
    ally.shield = 250;
    ally.statuses.push({ type: 'shield', turns: 1, value: 0.15 });
    ally.tm = 100;

    // Advance until manual prompt triggers for ally, then submit basic skill to tick statuses
    for (let i = 0; i < 60 && !engine.pendingManual; i++) {
      engine.step(1 / 60);
    }
    expect(engine.pendingManual?.actorUid).toBe(ally.uid);
    engine.submitManualAction(0);

    expect(ally.statuses.some((s) => s.type === 'shield')).toBe(false);
    expect(ally.shield).toBe(0);
  });

  it('blocks un-upgraded AFK starter squad on OPS 1-3 but allows trained Chapter 1 squad to win', () => {
    const starterSave = createDefaultSave();
    starterSave.settings.battleMode = 'semi';
    starterSave.settings.speed = 4;
    const starterEngine = new BattleEngine(MISSION_MAP.m1_3, starterSave, EVENT_MAP[starterSave.activeEventId], 110);
    for (let i = 0; i < 60 * 120 && !starterEngine.finished; i++) {
      starterEngine.step(1 / 60);
    }
    expect(starterEngine.finished).toBe(true);
    expect(starterEngine.result?.won).toBe(false);

    const trainedSave = createDefaultSave();
    trainedSave.settings.battleMode = 'auto';
    trainedSave.settings.speed = 4;
    for (const id of Object.keys(trainedSave.operators)) {
      trainedSave.operators[id].level += 3;
    }
    const c11 = MISSION_MAP.m1_1.rewards.dropChip!;
    const c12 = MISSION_MAP.m1_2.rewards.dropChip!;
    trainedSave.chipInventory.push({ ...c11 }, { ...c12 });
    trainedSave.operators.viper.chips[0] = c11.id;
    trainedSave.operators.anvil.chips[2] = c12.id;

    const trainedEngine = new BattleEngine(MISSION_MAP.m1_3, trainedSave, EVENT_MAP[trainedSave.activeEventId], 110);
    for (let i = 0; i < 60 * 120 && !trainedEngine.finished; i++) {
      trainedEngine.step(1 / 60);
    }
    expect(trainedEngine.finished).toBe(true);
    expect(trainedEngine.result?.won).toBe(true);
  });

  it('fires GEN. IRONCLAD concussion or rocket_barrage during prolonged OPS 1-3 combat', () => {
    const save = createDefaultSave();
    save.settings.battleMode = 'semi';
    save.settings.speed = 2;
    const engine = new BattleEngine(MISSION_MAP.m1_3, save, undefined, 207);

    let firedEnemyBarrage = false;
    let damagedAllyByPower = false;
    for (let i = 0; i < 60 * 120 && !engine.finished; i++) {
      const beforeHp = engine.allies.reduce((sum, a) => sum + a.hp + a.shield, 0);
      engine.step(1 / 60);
      const evs = engine.drainEvents();
      if (
        evs.some(
          (e) =>
            e.type === 'general_power' &&
            e.team === 'enemy' &&
            (e.powerId === 'concussion' || e.powerId === 'rocket_barrage'),
        )
      ) {
        firedEnemyBarrage = true;
        const afterHp = engine.allies.reduce((sum, a) => sum + a.hp + a.shield, 0);
        if (afterHp < beforeHp) damagedAllyByPower = true;
      }
    }

    expect(firedEnemyBarrage).toBe(true);
    expect(damagedAllyByPower).toBe(true);
  });

  it('defeats un-upgraded AFK starter squad on OPS 1-2 extraction hold', () => {
    const save = createDefaultSave();
    save.settings.battleMode = 'semi';
    save.settings.speed = 4;
    const engine = new BattleEngine(MISSION_MAP.m1_2, save, EVENT_MAP[save.activeEventId], 97 + 13);
    for (let i = 0; i < 60 * 120 && !engine.finished; i++) {
      engine.step(1 / 60);
    }
    expect(engine.finished).toBe(true);
    expect(engine.result?.won).toBe(false);
  });

  it('tracks OPS 2-1 uplink jamming, clears jam status once jammers fall, and wins at 100%', () => {
    const save = createDefaultSave();
    save.settings.battleMode = 'auto';
    save.settings.speed = 4;
    for (const id of Object.keys(save.operators)) {
      save.operators[id].level += 4;
    }
    const c11 = MISSION_MAP.m1_1.rewards.dropChip!;
    const c12 = MISSION_MAP.m1_2.rewards.dropChip!;
    const c13 = MISSION_MAP.m1_3.rewards.dropChip!;
    save.chipInventory.push({ ...c11 }, { ...c12 }, { ...c13 });
    save.operators.viper.chips[0] = c11.id;
    save.operators.anvil.chips[2] = c12.id;
    save.operators.fogbell.chips[0] = c13.id;

    const engine = new BattleEngine(MISSION_MAP.m2_1, save, EVENT_MAP[save.activeEventId], 110);
    engine.step(1 / 60);
    expect(engine.uplinkJammed).toBe(true);

    let sawUnjammed = false;
    for (let i = 0; i < 60 * 120 && !engine.finished; i++) {
      engine.step(1 / 60);
      if (!engine.uplinkJammed) sawUnjammed = true;
    }
    expect(sawUnjammed).toBe(true);
    expect(engine.finished).toBe(true);
    expect(engine.result?.won).toBe(true);
    expect(engine.uplinkProgress).toBeGreaterThanOrEqual(100);
  });

  it('transitions OPS 2-2 recovery to Phase 2 on carrier kill, assigns Black Box, spawns reinforcements, and wins', () => {
    const save = createDefaultSave();
    save.settings.battleMode = 'auto';
    save.settings.speed = 4;
    for (const id of Object.keys(save.operators)) {
      save.operators[id].level += 5;
      save.operators[id].stars = 3;
    }
    const c11 = MISSION_MAP.m1_1.rewards.dropChip!;
    const c12 = MISSION_MAP.m1_2.rewards.dropChip!;
    const c21 = MISSION_MAP.m2_1.rewards.dropChip!;
    save.chipInventory.push({ ...c11 }, { ...c12 }, { ...c21 });
    save.operators.viper.chips[0] = c11.id;
    save.operators.anvil.chips[2] = c12.id;
    save.operators.ghostband.chips[0] = c21.id;

    const engine = new BattleEngine(MISSION_MAP.m2_2, save, EVENT_MAP[save.activeEventId], 110);
    expect(engine.recoveryPhase).toBe(1);

    let sawPhase2 = false;
    let sawCarrier = false;
    for (let i = 0; i < 60 * 120 && !engine.finished; i++) {
      engine.step(1 / 60);
      if (engine.recoveryPhase === 2) {
        sawPhase2 = true;
        if (engine.allies.some((a) => a.carryingAsset)) sawCarrier = true;
      }
    }
    expect(sawPhase2).toBe(true);
    expect(sawCarrier).toBe(true);
    expect(engine.reinforcementsSpawned).toBe(true);
    expect(engine.finished).toBe(true);
    expect(engine.result?.won).toBe(true);
  });

  it('fires GEN. REDVOLT powers and allows a trained Chapter 2 squad to clear OPS 2-3', () => {
    const save = createDefaultSave();
    save.settings.battleMode = 'auto';
    save.settings.speed = 4;
    for (const id of Object.keys(save.operators)) {
      save.operators[id].level += 7;
      save.operators[id].stars = 3;
    }
    const c11 = MISSION_MAP.m1_1.rewards.dropChip!;
    const c12 = MISSION_MAP.m1_2.rewards.dropChip!;
    const c13 = MISSION_MAP.m1_3.rewards.dropChip!;
    const c21 = MISSION_MAP.m2_1.rewards.dropChip!;
    const c22 = MISSION_MAP.m2_2.rewards.dropChip!;
    save.chipInventory.push({ ...c11 }, { ...c12 }, { ...c13 }, { ...c21 }, { ...c22 });
    save.operators.viper.chips[0] = c11.id;
    save.operators.anvil.chips[2] = c22.id;
    save.operators.fogbell.chips[0] = c13.id;
    save.operators.ghostband.chips[0] = c21.id;

    const engine = new BattleEngine(MISSION_MAP.m2_3, save, EVENT_MAP[save.activeEventId], 110);
    let sawRedvoltPower = false;
    for (let i = 0; i < 60 * 120 && !engine.finished; i++) {
      engine.step(1 / 60);
      const evs = engine.drainEvents();
      if (
        evs.some(
          (e) =>
            e.type === 'general_power' &&
            e.team === 'enemy' &&
            (e.powerId === 'overclock' || e.powerId === 'emp_pulse' || e.powerId === 'drone_swarm'),
        )
      ) {
        sawRedvoltPower = true;
      }
    }
    expect(sawRedvoltPower).toBe(true);
    expect(engine.finished).toBe(true);
    expect(engine.result?.won).toBe(true);
  });

  it('applies spd/pen/shd chip bonuses via equipChip and reports movedFromOperatorId on transfer', () => {
    const store = new SaveStore(createMemoryStorage());
    const fogBefore = computeEffectiveStats(OPERATOR_MAP.fogbell, store.data.operators.fogbell, store.data.chipInventory);

    // Unequip spd chip from fogbell
    const unequipRes = store.equipChip('fogbell', 0, null);
    expect(unequipRes.changed).toBe(true);
    const fogNoSpd = computeEffectiveStats(OPERATOR_MAP.fogbell, store.data.operators.fogbell, store.data.chipInventory);
    expect(fogNoSpd.spd).toBe(fogBefore.spd - 16);

    // Equip pen+pot chip on fogbell
    store.equipChip('fogbell', 1, 'chip_pen_2');
    const fogPen = computeEffectiveStats(OPERATOR_MAP.fogbell, store.data.operators.fogbell, store.data.chipInventory);
    expect(fogPen.pen).toBeCloseTo(fogBefore.pen + 0.06, 5);
    expect(fogPen.pot).toBeCloseTo(fogBefore.pot + 0.18, 5);

    // Transfer chip_shd_1 from anvil to fogbell
    const moveRes = store.equipChip('fogbell', 2, 'chip_shd_1');
    expect(moveRes.changed).toBe(true);
    expect(moveRes.movedFromOperatorId).toBe('anvil');
    expect(store.data.operators.anvil.chips[2]).toBeNull();
    const fogShd = computeEffectiveStats(OPERATOR_MAP.fogbell, store.data.operators.fogbell, store.data.chipInventory);
    expect(fogShd.hp).toBe(fogBefore.hp + 180);
    expect(fogShd.openingShield).toBe(150);
    expect(fogShd.counterChance).toBeCloseTo(fogBefore.counterChance + 0.12, 5);
  });

  it('grants opening battle shield and 2-turn shield status only to allies with shd chips equipped', () => {
    const save = createDefaultSave();
    // Default save has chip_shd_1 on anvil and none on fogbell
    const engine = new BattleEngine(MISSION_MAP.m1_1, save, undefined, 17);
    const anvil = engine.allies.find((a) => a.defId === 'anvil')!;
    const fogbell = engine.allies.find((a) => a.defId === 'fogbell')!;

    expect(anvil.shield).toBe(150);
    expect(anvil.statuses.some((s) => s.type === 'shield')).toBe(true);
    expect(fogbell.shield).toBe(0);
    expect(fogbell.statuses.some((s) => s.type === 'shield')).toBe(false);
  });

  it('triggers passive counter-attack on an ally with counterChance even without counter status buff', () => {
    const save = createDefaultSave();
    save.settings.battleMode = 'semi';
    save.settings.speed = 2;
    const engine = new BattleEngine(MISSION_MAP.m1_1, save, undefined, 33);

    // Give every ally high passive counterChance (65%) and NO 'counter' status buff
    for (const a of engine.allies) {
      a.counterChance = 0.65;
      a.statuses = a.statuses.filter((s) => s.type !== 'counter');
      a.tm = 0;
    }
    // Let enemy trooper act first with single-target basic attack
    engine.enemies[1].tm = 100;
    engine.enemies[1].cooldowns = [0, 2];

    let allyCounterFired = false;
    for (let i = 0; i < 60 * 5 && !allyCounterFired; i++) {
      engine.step(1 / 60);
      const evs = engine.drainEvents();
      const enemyFired = evs.some((e) => e.type === 'fire' && e.team === 'enemy');
      const allyFired = evs.some((e) => e.type === 'fire' && e.team === 'ally');
      if (enemyFired && allyFired) {
        allyCounterFired = true;
      }
    }
    expect(allyCounterFired).toBe(true);
  });

  it('applies playable GEN. REDVOLT +10% spd doctrine, >=15 opening energy, and overclock TM/cleanse', () => {
    const skySave = createDefaultSave();
    skySave.selectedGeneralId = 'skyeye';
    const skyEngine = new BattleEngine(MISSION_MAP.m1_1, skySave, undefined, 41);

    const rvSave = createDefaultSave();
    rvSave.selectedGeneralId = 'redvolt';
    const rvEngine = new BattleEngine(MISSION_MAP.m1_1, rvSave, undefined, 41);

    expect(rvEngine.allyEnergy).toBeGreaterThanOrEqual(15);
    for (let i = 0; i < rvEngine.allies.length; i++) {
      const u = rvEngine.allies[i];
      const def = OPERATOR_MAP[u.defId];
      const baseWithSyn = applySynergyMod(
        computeEffectiveStats(def, rvSave.operators[u.defId], rvSave.chipInventory),
        computeUnitSynergyMod(u.defId, rvSave.activeSquadIds, 'redvolt').total,
      );
      expect(u.spd).toBe(Math.round(baseWithSyn.spd * 1.1));
      expect(skyEngine.allies[i].spd).toBeGreaterThan(0);
      u.tm = 20;
      u.statuses.push(
        { type: 'mark', turns: 2 },
        { type: 'blind', turns: 1 },
        { type: 'atk_down', turns: 2 },
        { type: 'silence', turns: 1 },
      );
    }

    rvEngine.allyEnergy = 40;
    const used = rvEngine.useGeneralPower('overclock');
    expect(used).toBe(true);
    for (const a of rvEngine.allies) {
      expect(a.tm).toBe(50);
      expect(a.statuses.some((s) => ['mark', 'blind', 'atk_down', 'silence'].includes(s.type))).toBe(false);
    }
  });

  it('strips shields, deducts exact base stockpile for emp_pulse, and blinds via drone_swarm', () => {
    const save = createDefaultSave();
    save.selectedGeneralId = 'redvolt';
    save.resources.precisionStockpile = 50;
    const engine = new BattleEngine(MISSION_MAP.m1_1, save, undefined, 42);

    const target = engine.enemies[0];
    target.maxHp = 2500;
    target.hp = 2500;
    target.shield = 200;
    target.statuses.push({ type: 'shield', turns: 2, value: 200 });

    const stockBefore = engine.availableStockpile;
    engine.allyEnergy = 100;
    expect(engine.useGeneralPower('emp_pulse')).toBe(true);
    expect(target.shield).toBe(0);
    expect(target.statuses.some((s) => s.type === 'shield')).toBe(false);
    expect(target.hp).toBeLessThan(2500);
    expect(engine.stockpileSpent).toBe(5);
    expect(engine.availableStockpile).toBe(stockBefore - 5);

    const hpAfterEmp = target.hp;
    engine.allyEnergy = 100;
    expect(engine.useGeneralPower('drone_swarm')).toBe(true);
    expect(target.hp).toBeLessThan(hpAfterEmp);
    expect(target.statuses.some((s) => s.type === 'blind')).toBe(true);
    expect(engine.stockpileSpent).toBe(17);
  });

  it('supports smart XP leveling (trainToNextLevel, trainMaxLevels, trainSquadOneLevel) without stranding XP', () => {
    const store = new SaveStore(createMemoryStorage());
    // Default fogbell is LV.3 (xpNeed=530), viper/ghostband are LV.2 (xpNeed=390), anvil is LV.3 (530)
    const beforePool = store.data.resources.xpPool;
    const squadRes = store.trainSquadOneLevel();
    expect(squadRes.upgraded.length).toBeGreaterThanOrEqual(2);
    expect(store.data.resources.xpPool).toBe(beforePool - squadRes.xpSpent);

    // trainToNextLevel drains partial remainder cleanly if xpPool < needed
    store.data.resources.xpPool = 123;
    const partialRes = store.trainToNextLevel('fogbell');
    expect(partialRes.xpSpent).toBe(123);
    expect(store.data.resources.xpPool).toBe(0);

    // trainMaxLevels levels up multiple levels accurately
    store.data.resources.xpPool = 2000;
    const lvlBefore = store.data.operators.volt.level;
    const maxRes = store.trainMaxLevels('volt', 5);
    expect(maxRes.levelsGained).toBeGreaterThanOrEqual(2);
    expect(store.data.operators.volt.level).toBe(lvlBefore + maxRes.levelsGained);
    expect(store.data.resources.xpPool).toBe(2000 - maxRes.xpSpent);
  });

  it('grants direct field XP, scales rewards by Threat Protocols, and unlocks CINDER on OPS 1-3', () => {
    const store = new SaveStore(createMemoryStorage());
    store.toggleProtocol('iron_curtain'); // +1 risk, +20% XP, +25% CR
    store.toggleProtocol('stealth_cell'); // +1 risk, +25% XP, +25% INTEL
    const fogLvlBefore = store.data.operators.fogbell.level;
    const fogXpBefore = store.data.operators.fogbell.xp;

    const outcome = store.applyMissionOutcome(MISSION_MAP.m1_3, {
      won: true,
      stars: 3,
      elapsedSeconds: 55,
      alliesAlive: 4,
      stockpileSpent: 6,
      reason: 'ok',
      threatLevel: 2,
    });

    expect(outcome.xpGained).toBe(Math.round(MISSION_MAP.m1_3.rewards.xp * 1.45));
    expect(outcome.squadGrowth.length).toBe(4);
    expect(
      store.data.operators.fogbell.level > fogLvlBefore ||
        store.data.operators.fogbell.xp > fogXpBefore,
    ).toBe(true);
    expect(outcome.unlockedOperatorName).toBe('CINDER · 燼火');
    expect(store.data.operators.cinder.unlocked).toBe(true);
    expect(store.data.campaign.bestMissionThreat.m1_3).toBe(2);
  });

  it('forges slot-specific chips and allows dismantling unequipped chips while blocking equipped ones', () => {
    const store = new SaveStore(createMemoryStorage());
    store.data.resources.credits = 2000;
    store.data.resources.intel = 50;

    // Equipped chip cannot be dismantled
    expect(store.dismantleChip('chip_spd_1')).toBe(0);

    const forgeRes = store.forgeChip('pen');
    expect(forgeRes).not.toBeNull();
    expect(forgeRes!.chip.slot).toBe('pen');
    expect(store.data.chipInventory.some((c) => c.id === forgeRes!.chip.id)).toBe(true);

    const creditsBefore = store.data.resources.credits;
    const refund = store.dismantleChip(forgeRes!.chip.id);
    expect(refund).toBeGreaterThanOrEqual(260);
    expect(store.data.resources.credits).toBe(creditsBefore + refund);
    expect(store.data.chipInventory.some((c) => c.id === forgeRes!.chip.id)).toBe(false);
  });

  it('triggers VOLT chain lightning on marked/silenced targets and CINDER burn DoT', () => {
    const save = createDefaultSave();
    save.operators.cinder.unlocked = true;
    save.activeSquadIds = ['volt', 'cinder', 'ghostband', 'fogbell'];
    save.settings.battleMode = 'manual';
    const engine = new BattleEngine(MISSION_MAP.m1_1, save, undefined, 77);

    // Give enemy[0] mark & clear stealth so VOLT attacks it and jumps to another enemy
    engine.enemies[0].statuses = [{ type: 'mark', turns: 2 }];
    engine.enemies[1].statuses = [];
    const volt = engine.allies.find((a) => a.defId === 'volt')!;
    volt.tm = 100;
    for (const a of engine.allies) {
      if (a.uid !== volt.uid) a.tm = 0;
    }
    for (const e of engine.enemies) e.tm = 0;
    engine.step(1 / 60);
    expect(engine.pendingManual?.actorUid).toBe(volt.uid);
    engine.submitManualAction(0, engine.enemies[0].uid);
    const voltEvs = engine.drainEvents();
    expect(voltEvs.some((e) => e.type === 'fire' && e.label === '連鎖電弧')).toBe(true);

    // Let CINDER attack enemy[0] with burn skill and verify burn status + DoT tick on enemy turn
    const cinder = engine.allies.find((a) => a.defId === 'cinder')!;
    cinder.pot = 1.0;
    cinder.tm = 100;
    engine.step(1 / 60);
    engine.submitManualAction(0, engine.enemies[0].uid);
    expect(engine.enemies[0].statuses.some((s) => s.type === 'burn')).toBe(true);
    const totalBeforeBurn = engine.enemies[0].hp + engine.enemies[0].shield;
    engine.enemies[0].tm = 100;
    engine.step(1 / 60);
    expect(engine.enemies[0].hp + engine.enemies[0].shield).toBeLessThan(totalBeforeBurn);
  });

  it('applies Threat Protocols (iron_curtain, stealth_cell, blackout_roe, overclocked_hostiles)', () => {
    const save = createDefaultSave();
    save.resources.precisionStockpile = 80;
    const baseEngine = new BattleEngine(MISSION_MAP.m1_1, save, undefined, 55, []);
    const protoEngine = new BattleEngine(
      MISSION_MAP.m1_1,
      save,
      undefined,
      55,
      ['iron_curtain', 'stealth_cell', 'blackout_roe', 'overclocked_hostiles'],
    );

    expect(protoEngine.availableStockpile).toBe(30);
    expect(protoEngine.threatLevel).toBe(6);
    expect(protoEngine.enemies[0].maxHp).toBe(Math.round(baseEngine.enemies[0].maxHp * 1.3));
    expect(protoEngine.enemies[1].shield).toBeGreaterThan(0);
    expect(protoEngine.enemies[1].statuses.some((s) => s.type === 'stealth')).toBe(true);

    // First TM pushback blocked by overclocked_hostiles
    protoEngine.enemies[1].tm = 50;
    protoEngine.allyEnergy = 90;
    protoEngine.useGeneralPower('a10');
    expect(protoEngine.enemies[1].tm).toBe(50);
    expect(protoEngine.enemies[1].tmImmuneUsed).toBe(true);
  });

  it('advances Endless Survival waves with buffs, spawns Boss on Wave 3, and extracts cleanly', () => {
    const save = createDefaultSave();
    save.settings.battleMode = 'auto';
    for (const op of Object.values(save.operators)) {
      op.level = 12;
      op.stars = 4;
    }
    const engine = new BattleEngine(MISSION_MAP.ex_endless, save, undefined, 88);
    let sawWave3Boss = false;
    for (let i = 0; i < 60 * 120 && engine.wavesCleared < 3 && !engine.finished; i++) {
      engine.step(1 / 60);
      if (engine.endlessWave === 3 && engine.enemies.some((e) => e.alive && e.isBoss)) {
        sawWave3Boss = true;
      }
    }
    expect(sawWave3Boss).toBe(true);
    expect(engine.wavesCleared).toBeGreaterThanOrEqual(3);
    engine.extractEndless();
    expect(engine.finished).toBe(true);
    expect(engine.result?.won).toBe(true);
    expect(engine.result?.wavesCleared).toBeGreaterThanOrEqual(3);
    expect(engine.result?.stars).toBeGreaterThanOrEqual(2);
  });

  it('applies playable GEN. IRONCLAD doctrine (+20% shield, +10% counterChance) and executes all 3 powers', () => {
    const skySave = createDefaultSave();
    skySave.selectedGeneralId = 'skyeye';
    const skyEngine = new BattleEngine(MISSION_MAP.m1_1, skySave, undefined, 91);

    const icSave = createDefaultSave();
    icSave.selectedGeneralId = 'ironclad';
    icSave.resources.precisionStockpile = 80;
    const engine = new BattleEngine(MISSION_MAP.m1_1, icSave, undefined, 91);

    expect(engine.allyEnergy).toBeGreaterThanOrEqual(12);
    const fog = engine.allies.find((a) => a.defId === 'fogbell')!;
    const fogWithSyn = applySynergyMod(
      computeEffectiveStats(OPERATOR_MAP.fogbell, icSave.operators.fogbell, icSave.chipInventory),
      computeUnitSynergyMod('fogbell', icSave.activeSquadIds, 'ironclad').total,
    );
    expect(skyEngine.allies.length).toBe(4);
    expect(fog.shield).toBe(Math.round(fog.maxHp * 0.2));
    expect(fog.counterChance).toBeCloseTo(Math.min(0.65, fogWithSyn.counterChance + 0.1), 5);
    expect(fog.statuses.some((s) => s.type === 'shield')).toBe(true);

    // 1★ supply_drop heals bruised ally and grants shield
    fog.hp = Math.round(fog.maxHp * 0.5);
    fog.shield = 0;
    engine.allyEnergy = 100;
    expect(engine.useGeneralPower('supply_drop')).toBe(true);
    expect(fog.hp).toBeGreaterThan(Math.round(fog.maxHp * 0.5));
    expect(fog.shield).toBe(Math.round(fog.maxHp * 0.18));

    // 3★ concussion deals dmg & pushes TM
    const target = engine.enemies[0];
    target.maxHp = 6000;
    target.hp = 6000;
    target.shield = 0;
    target.tm = 60;
    engine.allyEnergy = 100;
    expect(engine.useGeneralPower('concussion')).toBe(true);
    expect(target.tm).toBe(38);
    expect(target.hp).toBeLessThan(6000);

    // 5★ rocket_barrage deals dmg & inflicts burn
    const hpBeforeUlt = target.hp;
    engine.allyEnergy = 100;
    expect(engine.useGeneralPower('rocket_barrage')).toBe(true);
    expect(target.hp).toBeLessThan(hpBeforeUlt);
    expect(target.statuses.some((s) => s.type === 'burn')).toBe(true);
    const evs = engine.drainEvents();
    const ultEv = evs.find((e) => e.type === 'general_power' && e.powerId === 'rocket_barrage');
    expect(ultEv?.generalId).toBe('ironclad');
    expect(ultEv?.powerTier).toBe(5);
    expect(ultEv?.accentHex).toBe('#ef4444');
  });

  it('upgrades chips from +0 to +5 (+12% per level), caps at +5, and boosts mythic dismantle refund', () => {
    const store = new SaveStore(createMemoryStorage());
    store.data.resources.credits = 50000;
    const mythic = {
      id: 'chip_test_mythic',
      slot: 'pen' as const,
      rarity: 'mythic' as const,
      name: '測試傳說穿甲',
      penBonus: 0.3,
      atkBonus: 50,
    };
    store.data.chipInventory.push(mythic);
    const baseStats = getScaledChipStats(store.data.chipInventory.find((c) => c.id === 'chip_test_mythic')!);
    expect(baseStats.atk).toBe(50);

    for (let lvl = 1; lvl <= 5; lvl++) {
      const up = store.upgradeChip('chip_test_mythic');
      expect(up).not.toBeNull();
      expect(up!.chip.enhanceLevel).toBe(lvl);
    }
    expect(store.upgradeChip('chip_test_mythic')).toBeNull();
    expect(store.getChipUpgradeCost('chip_test_mythic')).toBe(0);

    const maxStats = getScaledChipStats(store.data.chipInventory.find((c) => c.id === 'chip_test_mythic')!);
    expect(maxStats.atk).toBe(80); // 50 * 1.6
    expect(maxStats.pen).toBeCloseTo(0.48, 2); // 0.3 * 1.6

    const refund = store.dismantleChip('chip_test_mythic');
    expect(refund).toBe(650 + 5 * 120); // 1250
  });

  it('supports autoEquipOperator (no stealing), autoEquipSquad, and dismantleUnusedByRarity', () => {
    const store = new SaveStore(createMemoryStorage());
    store.data.chipInventory.push(
      { id: 'c_spd_best', slot: 'spd', rarity: 'mythic', name: '最強機動', spdBonus: 35, atkBonus: 50 },
      { id: 'c_spd_extra', slot: 'spd', rarity: 'rare', name: '備用機動', spdBonus: 18 },
      { id: 'c_free_common', slot: 'spd', rarity: 'common', name: '多餘制式', spdBonus: 6 },
      { id: 'c_free_rare', slot: 'pen', rarity: 'rare', name: '多餘稀有', penBonus: 0.12 },
    );
    // Equip c_spd_best on bench operator volt
    store.equipChip('volt', 0, 'c_spd_best');
    expect(scoreChip(store.data.chipInventory.find((c) => c.id === 'c_spd_best')!, OPERATOR_MAP.fogbell)).toBeGreaterThan(
      scoreChip(store.data.chipInventory.find((c) => c.id === 'chip_spd_1')!, OPERATOR_MAP.fogbell),
    );

    // autoEquipOperator must NOT steal c_spd_best from volt
    store.autoEquipOperator('fogbell');
    expect(store.data.operators.volt.chips[0]).toBe('c_spd_best');
    expect(store.data.operators.fogbell.chips[0]).not.toBe('c_spd_best');

    // autoEquipSquad clears bench & assigns best chips to active squad (leaving c_free_common unused)
    const changed = store.autoEquipSquad();
    expect(changed).toBeGreaterThan(0);
    expect(store.data.operators.volt.chips[0]).toBeNull();
    const activeAssignedBest = store.data.activeSquadIds.some(
      (id) => store.data.operators[id].chips[0] === 'c_spd_best',
    );
    expect(activeAssignedBest).toBe(true);

    // Batch dismantle only removes unused chips of the requested rarity
    const disCommon = store.dismantleUnusedByRarity('common');
    expect(disCommon.count).toBeGreaterThanOrEqual(1);
    expect(store.data.chipInventory.some((c) => c.id === 'c_free_common')).toBe(false);
    expect(store.data.chipInventory.some((c) => c.id === 'c_spd_best')).toBe(true);
    const disRare = store.dismantleUnusedByRarity('rare');
    expect(disRare.count).toBeGreaterThanOrEqual(0);
  });

  it('registers Chapter 3, dilemma_silicon_accord, and Apex Boss Raids dropping mythic chips', () => {
    expect(MISSIONS.length).toBe(12);
    expect(CHAPTERS.length).toBe(4);
    expect(APEX_MISSIONS.length).toBe(3);
    expect(MISSION_MAP.m3_1.chapter).toBe(3);
    expect(MISSION_MAP.m3_2.dilemma?.id).toBe('dilemma_silicon_accord');
    expect(MISSION_MAP.m3_3.enemies.filter((e) => e.isBoss).length).toBe(2);
    expect(MISSION_MAP.apex_1.rewards.dropChip?.rarity).toBe('mythic');
    expect(MISSION_MAP.apex_2.rewards.dropChip?.rarity).toBe('mythic');
    expect(MISSION_MAP.apex_3.rewards.dropChip?.rarity).toBe('mythic');
    expect(MISSION_MAP.apex_3.enemies.filter((e) => e.isBoss).length).toBe(3);

    const store = new SaveStore(createMemoryStorage());
    const opt = MISSION_MAP.m3_2.dilemma!.options[0];
    store.applyDilemmaChoice('dilemma_silicon_accord', opt);
    expect(store.data.campaign.choicesMade.dilemma_silicon_accord).toBe(opt.id);
    expect(store.data.campaign.unlockedIntelLogs.includes('log_c3_choice_a')).toBe(true);
    expect(store.data.chipInventory.some((c) => c.id === 'chip_elite_accord_spd')).toBe(true);
  });

  it('emits cut-in metadata (actorDefId, accentHex, generalId, powerTier) on allied S2 and general powers', () => {
    const save = createDefaultSave();
    save.settings.battleMode = 'manual';
    const engine = new BattleEngine(MISSION_MAP.m1_1, save, undefined, 102);

    const fog = engine.allies.find((a) => a.defId === 'fogbell')!;
    fog.tm = 100;
    for (const a of engine.allies) {
      if (a.uid !== fog.uid) a.tm = 0;
    }
    for (const e of engine.enemies) e.tm = 0;

    engine.step(1 / 60);
    engine.submitManualAction(1, engine.enemies[0].uid);
    const s2Events = engine.drainEvents();
    const specialEv = s2Events.find((e) => e.isSpecial && e.team === 'ally' && (e.type === 'fire' || e.type === 'status'));
    expect(specialEv).toBeDefined();
    expect(specialEv?.actorDefId).toBe('fogbell');
    expect(specialEv?.accentHex).toBe(OPERATOR_MAP.fogbell.accentHex);

    engine.allyEnergy = 100;
    engine.useGeneralPower('recon');
    const gpEv = engine.drainEvents().find((e) => e.type === 'general_power');
    expect(gpEv?.generalId).toBe('skyeye');
    expect(gpEv?.powerTier).toBe(1);
    expect(gpEv?.accentHex).toBe('#38bdf8');
  });

  it('migrates legacy v1 saves missing cutInEnabled to true and exposes getHighestOperatorLevel()', () => {
    const storage = createMemoryStorage();
    const legacy = createDefaultSave();
    delete legacy.settings.cutInEnabled;
    legacy.operators.viper.level = 11;
    storage.setItem('zero_doctrine_save_v1', JSON.stringify(legacy));

    const store = new SaveStore(storage);
    expect(store.data.settings.cutInEnabled).toBe(true);
    expect(store.getHighestOperatorLevel()).toBe(11);
    store.setSettings({ cutInEnabled: false });
    const reloaded = new SaveStore(storage);
    expect(reloaded.data.settings.cutInEnabled).toBe(false);
  });

  it('registers Chapter 4 (m4_1..m4_3), dilemma_corridor_charter, and all 5 Chapter 4 intel logs', () => {
    expect(MISSION_MAP.m4_1.chapter).toBe(4);
    expect(MISSION_MAP.m4_2.chapter).toBe(4);
    expect(MISSION_MAP.m4_3.chapter).toBe(4);
    expect(MISSION_MAP.m4_2.dilemma?.id).toBe('dilemma_corridor_charter');
    expect(MISSION_MAP.m4_3.enemies.filter((e) => e.isBoss).length).toBe(2);
    expect(MISSION_MAP.m4_3.rewards.dropChip?.rarity).toBe('mythic');

    for (const id of ['log_m4_1', 'log_m4_2', 'log_c4_choice_a', 'log_c4_choice_b', 'log_m4_3']) {
      expect(INTEL_LOG_MAP[id]).toBeDefined();
    }

    const storeA = new SaveStore(createMemoryStorage());
    const optA = MISSION_MAP.m4_2.dilemma!.options[0];
    storeA.applyDilemmaChoice('dilemma_corridor_charter', optA);
    expect(storeA.data.resources.corridorHedging).toBe(10 + optA.hedgingDelta);
    expect(storeA.data.campaign.unlockedIntelLogs.includes('log_c4_choice_a')).toBe(true);
    expect(storeA.data.chipInventory.some((c) => c.id === 'chip_elite_charter_shd')).toBe(true);

    const storeB = new SaveStore(createMemoryStorage());
    const optB = MISSION_MAP.m4_2.dilemma!.options[1];
    storeB.applyDilemmaChoice('dilemma_corridor_charter', optB);
    expect(storeB.data.resources.corridorHedging).toBe(10 + optB.hedgingDelta);
    expect(storeB.data.campaign.unlockedIntelLogs.includes('log_c4_choice_b')).toBe(true);
    expect(storeB.data.chipInventory.some((c) => c.id === 'chip_elite_charter_spd')).toBe(true);
  });

  it('allows a trained LV.24 squad with upgraded chips to clear Chapter 4 HVT (m4_2) and Boss (m4_3)', () => {
    const store = new SaveStore(createMemoryStorage());
    store.data.activeSquadIds = ['fogbell', 'ghostband', 'anvil', 'viper'];
    store.data.resources.precisionStockpile = 100;
    store.data.settings.battleMode = 'auto';
    store.data.settings.speed = 4;

    for (const id of store.data.activeSquadIds) {
      store.data.operators[id].level = 24;
      store.data.operators[id].stars = 4;
    }

    const ch4Chips = [
      { id: 'c4_spd_1', slot: 'spd' as const, name: '測試機動核', rarity: 'elite' as const, enhanceLevel: 4, spdBonus: 28, atkBonus: 36 },
      { id: 'c4_pen_1', slot: 'pen' as const, name: '測試穿甲核', rarity: 'elite' as const, enhanceLevel: 4, penBonus: 0.3, potBonus: 0.22, atkBonus: 48 },
      { id: 'c4_shd_1', slot: 'shd' as const, name: '測試護盾核', rarity: 'elite' as const, enhanceLevel: 4, hpBonus: 420, shieldBonus: 380, counterChance: 0.18 },
    ];
    store.data.chipInventory.push(...ch4Chips);
    store.equipChip('ghostband', 0, 'c4_spd_1');
    store.equipChip('viper', 1, 'c4_pen_1');
    store.equipChip('anvil', 2, 'c4_shd_1');

    const engM42 = new BattleEngine(MISSION_MAP.m4_2, store.data, undefined, 77);
    for (let i = 0; i < 60 * 120 && !engM42.finished; i++) {
      engM42.step(1 / 60);
    }
    expect(engM42.finished).toBe(true);
    expect(engM42.result?.won).toBe(true);

    const engM43 = new BattleEngine(MISSION_MAP.m4_3, store.data, undefined, 88);
    for (let i = 0; i < 60 * 150 && !engM43.finished; i++) {
      engM43.step(1 / 60);
    }
    expect(engM43.finished).toBe(true);
    expect(engM43.result?.won).toBe(true);
  });

  it('applies General Affinity and Operator Bond stat bonuses in BattleEngine', () => {
    // 1. General Affinity: VIPER under SKYEYE (core: atk+10%, pen+6%, spd+5) vs REDVOLT (no viper affinity)
    const skySave = createDefaultSave();
    skySave.selectedGeneralId = 'skyeye';
    skySave.activeSquadIds = ['viper'];
    const skyEng = new BattleEngine(MISSION_MAP.m1_1, skySave, undefined, 11);
    const skyViper = skyEng.allies[0];

    const rvSave = createDefaultSave();
    rvSave.selectedGeneralId = 'redvolt';
    rvSave.activeSquadIds = ['viper'];
    const rvEng = new BattleEngine(MISSION_MAP.m1_1, rvSave, undefined, 11);
    const rvViper = rvEng.allies[0];

    expect(skyViper.atk).toBeGreaterThan(rvViper.atk);
    expect(skyViper.pen).toBeGreaterThan(rvViper.pen);

    // 2. Operator Bond: GHOSTBAND + VIPER activates bond_mark_sniper (+6% atk, +4 spd, +4% pen)
    const soloSave = createDefaultSave();
    soloSave.selectedGeneralId = 'shadownet';
    soloSave.activeSquadIds = ['viper'];
    const soloEng = new BattleEngine(MISSION_MAP.m1_1, soloSave, undefined, 12);

    const pairSave = createDefaultSave();
    pairSave.selectedGeneralId = 'shadownet';
    pairSave.activeSquadIds = ['viper', 'ghostband'];
    const pairEng = new BattleEngine(MISSION_MAP.m1_1, pairSave, undefined, 12);

    const soloViper = soloEng.allies[0];
    const pairViper = pairEng.allies.find((a) => a.defId === 'viper')!;
    expect(pairViper.atk).toBeGreaterThan(soloViper.atk);
    expect(pairViper.spd).toBeGreaterThan(soloViper.spd);
    expect(pairViper.pen).toBeGreaterThan(soloViper.pen);
  });
});
