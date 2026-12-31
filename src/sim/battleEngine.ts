import { GENERALS } from '../data/generals';
import { enemySwarmVolley } from '../data/missions';
import { OPERATOR_MAP } from '../data/operators';
import { computeProtocolSummary } from '../data/protocols';
import type {
  AttackVfxStyle,
  BattleEvent,
  BattleMode,
  BattleSpeed,
  BattleUnitState,
  BlackSwanEventDef,
  EnemyUnitTemplate,
  GeneralDef,
  GeneralPowerDef,
  MissionDef,
  PlayableGeneralId,
  SaveDataV1,
  SkillDef,
  StatusEffectType,
} from '../data/types';
import {
  applySynergyMod,
  computeEffectiveStats,
  computeUnitSynergyMod,
  getCorridorCooldownMult,
  getEffectiveStockpileCost,
  getSynergyCount,
} from './stats';

export interface BattleResult {
  won: boolean;
  stars: 0 | 1 | 2 | 3;
  elapsedSeconds: number;
  alliesAlive: number;
  stockpileSpent: number;
  reason: string;
  wavesCleared?: number;
  threatLevel?: number;
}

export interface PendingManualAction {
  actorUid: string;
  actorName: string;
  skills: [SkillDef, SkillDef];
  cooldowns: [number, number];
  silenced: boolean;
}

export class BattleEngine {
  mission: MissionDef;
  allyGeneral: GeneralDef;
  enemyGeneral: GeneralDef;
  eventDef: BlackSwanEventDef | undefined;

  allies: BattleUnitState[];
  enemies: BattleUnitState[];

  elapsed: number = 0;
  extractionRemaining: number;
  uplinkProgress: number = 0;
  uplinkJammed: boolean = false;
  recoveryPhase: 1 | 2 = 1;
  recoveryRemaining: number = 0;
  assetCarrierUid: string | null = null;
  reinforcementsSpawned: boolean = false;
  roeTightened: boolean = false;

  activeProtocols: Set<string>;
  threatLevel: number;
  endlessWave: number = 1;
  wavesCleared: number = 0;
  endlessAtkMult: number = 1.0;
  endlessSpdBonus: number = 0;

  allyEnergy: number = 0;
  enemyEnergy: number = 0;
  availableStockpile: number;
  stockpileSpent: number = 0;
  energyGainMult: number;
  synergyBonusCount: number;

  mode: BattleMode;
  speed: BattleSpeed;
  focusTargetUid: string | null = null;
  pendingManual: PendingManualAction | null = null;

  finished: boolean = false;
  result: BattleResult | null = null;

  private events: BattleEvent[] = [];
  private rngState: number;
  private attackTurnRate: number = 0.15; // turns per sec base at spd 100
  private allyAutoPowerDelay: number = 0;
  private extractionWaveCount: number = 1;
  private swarmSpawnCount: number = 0;
  private nextWaveTimer: number = 0;
  private enemyPowerCooldown: number = 6;
  private kestrelSavedUids = new Set<string>();

  constructor(
    mission: MissionDef,
    save: SaveDataV1,
    eventDef?: BlackSwanEventDef,
    seed: number = 1337,
    protocolIds: string[] = [],
  ) {
    this.mission = mission;
    this.allyGeneral = GENERALS[save.selectedGeneralId];
    this.enemyGeneral = GENERALS[mission.enemyGeneralId];
    this.eventDef = eventDef;
    this.activeProtocols = new Set(protocolIds);
    this.threatLevel = computeProtocolSummary(protocolIds).riskLevel;
    this.mode = save.settings.battleMode;
    this.speed = save.settings.speed;
    this.availableStockpile = this.activeProtocols.has('blackout_roe')
      ? Math.min(30, save.resources.precisionStockpile)
      : save.resources.precisionStockpile;
    this.extractionRemaining = mission.extractionSeconds ?? 0;
    this.rngState = seed >>> 0 || 1;

    const squadDefs = save.activeSquadIds
      .slice(0, 4)
      .map((id) => OPERATOR_MAP[id])
      .filter((d): d is NonNullable<typeof d> => Boolean(d));

    this.synergyBonusCount = getSynergyCount(squadDefs, this.allyGeneral.synergyFaction);
    this.energyGainMult = getCorridorCooldownMult(save.resources.corridorHedging);

    // Build allied units (with Chip + General Affinity + Operator Bond synergies)
    const activeIds = squadDefs.map((d) => d.id);
    this.allies = squadDefs.map((def, i) => {
      const prog = save.operators[def.id] ?? {
        unlocked: true,
        level: 1,
        xp: 0,
        stars: 2,
        chips: [null, null, null] as [null, null, null],
      };
      const baseSt = computeEffectiveStats(def, prog, save.chipInventory);
      const syn = computeUnitSynergyMod(def.id, activeIds, save.selectedGeneralId);
      const st = applySynergyMod(baseSt, syn.total);
      return {
        uid: `ally_${def.id}`,
        defId: def.id,
        name: def.callsign,
        role: def.role,
        team: 'ally',
        slotIndex: i,
        modelStyle: def.modelStyle,
        accentHex: def.accentHex,
        maxHp: st.hp,
        hp: st.hp,
        shield: st.openingShield ?? 0,
        atk: st.atk,
        def: st.def,
        spd: st.spd,
        pen: st.pen,
        pot: st.pot,
        counterChance: st.counterChance,
        tm: 18 + i * 6,
        cooldowns: [0, 0],
        skills: def.skills,
        statuses: [],
        alive: true,
        isHvt: false,
        isBoss: false,
        isJammer: false,
        isCarrier: false,
        carryingAsset: false,
        hitFlash: 0,
        recoil: 0,
        attackAnim: 0,
        attackKind: 'none',
      };
    });

    // Activate shield status badge for any ally starting with chip-granted opening shield
    for (const a of this.allies) {
      if (a.shield > 0) {
        this.addStatus(a, 'shield', 2);
      }
    }

    // Build enemy units
    this.enemies = mission.enemies.map((tpl) => this.spawnEnemyUnit(tpl, false));

    // Apply general start-of-battle doctrines
    if (this.allyGeneral.id === 'skyeye') {
      this.allyEnergy = 15 + this.synergyBonusCount * 3;
    } else if (this.allyGeneral.id === 'redvolt') {
      for (const a of this.allies) {
        a.spd = Math.round(a.spd * 1.1);
      }
      this.allyEnergy = 15 + this.synergyBonusCount * 4;
    } else if (this.allyGeneral.id === 'ironclad') {
      for (const a of this.allies) {
        a.shield += Math.round(a.maxHp * 0.2);
        a.counterChance = Math.min(0.65, a.counterChance + 0.1);
        this.addStatus(a, 'shield', 3, 0.2);
      }
      this.allyEnergy = 12 + this.synergyBonusCount * 3;
    } else {
      this.allyEnergy = 10 + this.synergyBonusCount * 4;
    }

    if (this.enemyGeneral.id === 'ironclad') {
      for (const e of this.enemies) {
        e.shield += Math.round(e.maxHp * 0.2);
        this.addStatus(e, 'shield', 3, 0.2);
      }
    } else if (this.enemyGeneral.id === 'redvolt') {
      this.enemyEnergy = 15;
    }

    // Track enemy carrier UID in Phase 1 of recovery missions
    if (this.mission.type === 'recovery') {
      const carrier = this.enemies.find((e) => e.isCarrier);
      this.assetCarrierUid = carrier?.uid ?? null;
    }

    // Default focus target prefers non-stealthed HVT/Boss/Jammer so stealthed targets aren't pre-targeted
    const visibleEnemies = this.enemies.filter((e) => !this.hasStatus(e, 'stealth'));
    const visiblePriority = visibleEnemies.find((e) => e.isHvt || e.isBoss || e.isCarrier || e.isJammer);
    this.focusTargetUid = visiblePriority?.uid ?? visibleEnemies[0]?.uid ?? this.enemies[0]?.uid ?? null;
  }

  private rand(): number {
    // Simple deterministic LCG for repeatable tests & smooth client sim
    this.rngState = (1664525 * this.rngState + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  private spawnEnemyUnit(tpl: EnemyUnitTemplate, isReinforcement: boolean, uidSuffix: string = ''): BattleUnitState {
    const startStealth =
      Boolean(tpl.startsStealthed) ||
      this.activeProtocols.has('stealth_cell') ||
      (Boolean(this.eventDef?.enemiesStartStealthBonus) && tpl.modelStyle === 'enemy_drone');
    const spdScale = (this.enemyGeneral.id === 'redvolt' ? 1.1 : 1.0) * (this.activeProtocols.has('emp_storm') ? 1.1 : 1.0);
    const hpScale = this.activeProtocols.has('overclocked_hostiles') ? 1.3 : 1.0;
    const atkScale = this.activeProtocols.has('blackout_roe') ? 1.18 : 1.0;
    const maxHp = Math.round(tpl.stats.hp * hpScale);
    const initShield = this.activeProtocols.has('iron_curtain') ? Math.round(maxHp * 0.18) : 0;

    const unit: BattleUnitState = {
      uid: `enemy_${tpl.id}${uidSuffix || (isReinforcement ? '_rf' : '')}`,
      defId: tpl.id,
      name: tpl.name,
      role: tpl.role,
      team: 'enemy',
      slotIndex: tpl.slotIndex,
      modelStyle: tpl.modelStyle,
      accentHex: tpl.isBoss ? (this.enemyGeneral.id === 'redvolt' ? '#a855f7' : '#ef4444') : tpl.isCarrier ? '#f59e0b' : tpl.isHvt ? '#f97316' : tpl.isJammer ? '#a855f7' : '#f43f5e',
      maxHp,
      hp: maxHp,
      shield: initShield,
      atk: Math.round(tpl.stats.atk * atkScale),
      def: tpl.stats.def,
      spd: Math.round(tpl.stats.spd * spdScale),
      pen: tpl.stats.pen,
      pot: tpl.stats.pot,
      counterChance: tpl.stats.counterChance,
      tm: isReinforcement ? 45 : 8 + tpl.slotIndex * 5,
      cooldowns: [0, 0],
      skills: tpl.skills,
      statuses: [],
      alive: true,
      isHvt: Boolean(tpl.isHvt),
      isBoss: Boolean(tpl.isBoss),
      isJammer: Boolean(tpl.isJammer),
      isCarrier: Boolean(tpl.isCarrier),
      carryingAsset: false,
      hitFlash: 0,
      recoil: 0,
      attackAnim: 0,
      attackKind: 'none',
    };
    if (initShield > 0) {
      this.addStatus(unit, 'shield', 3, 0.18);
    }
    if (startStealth) {
      this.addStatus(unit, 'stealth', tpl.startsStealthed ? 2 : 1);
    }
    return unit;
  }

  private applyEnemyTmPush(target: BattleUnitState, delta: number): boolean {
    if (delta >= 0) return false;
    if (target.team === 'enemy' && this.activeProtocols.has('overclocked_hostiles') && !target.tmImmuneUsed) {
      target.tmImmuneUsed = true;
      this.events.push({ type: 'status', targetUid: target.uid, label: '免疫減條' });
      return false;
    }
    target.tm = Math.max(0, target.tm + delta);
    return true;
  }

  extractEndless(): void {
    if (this.mission.type !== 'endless' || this.finished || this.wavesCleared < 1) return;
    this.finishBattle(true, `已安全撤離無盡演習！成功突破 ${this.wavesCleared} 波。`);
  }

  setMode(mode: BattleMode): void {
    this.mode = mode;
    if (mode !== 'manual' && this.pendingManual) {
      const actor = this.allies.find((u) => u.uid === this.pendingManual?.actorUid && u.alive);
      this.pendingManual = null;
      if (actor) {
        this.executeAutoTurn(actor);
      }
    }
  }

  setSpeed(speed: BattleSpeed): void {
    this.speed = speed;
  }

  setFocusTarget(uid: string | null): void {
    if (!uid) {
      this.focusTargetUid = null;
      return;
    }
    const found = this.enemies.find((e) => e.uid === uid && e.alive);
    if (found) {
      this.focusTargetUid = found.uid;
    }
  }

  drainEvents(): BattleEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  getAllUnits(): BattleUnitState[] {
    return [...this.allies, ...this.enemies];
  }

  getPowerStockpileCost(power: GeneralPowerDef): number {
    return getEffectiveStockpileCost(power.stockpileCost, this.eventDef);
  }

  canUseGeneralPower(powerId: string): boolean {
    if (this.finished) return false;
    const power = this.allyGeneral.powers.find((p) => p.id === powerId);
    if (!power) return false;
    if (this.allyEnergy < power.energyCost) return false;
    return this.availableStockpile >= this.getPowerStockpileCost(power);
  }

  step(rawDt: number): void {
    if (this.finished) return;
    const visualDt = Math.min(rawDt, 0.05);

    // Decay hit flash, recoil & attack animation even when paused for manual selection
    for (const u of this.getAllUnits()) {
      u.hitFlash = Math.max(0, u.hitFlash - visualDt * 5);
      u.recoil = Math.max(0, u.recoil - visualDt * 6);
      u.attackAnim = Math.max(0, u.attackAnim - visualDt * 4.5);
    }

    if (this.pendingManual) return;

    const dt = visualDt * this.speed;
    this.elapsed += dt;
    this.allyAutoPowerDelay = Math.max(0, this.allyAutoPowerDelay - dt);
    this.enemyPowerCooldown = Math.max(0, this.enemyPowerCooldown - dt);

    // Federal Coalition mandate/ROE rule: past 120s slows general energy gain
    if (!this.roeTightened && this.elapsed >= 120) {
      this.roeTightened = true;
      this.events.push({ type: 'roe_tighten', label: 'ROE 收緊 · 將軍充能 -20%' });
    }

    // Extraction countdown & wave spawning
    if (this.mission.type === 'extraction') {
      this.extractionRemaining = Math.max(0, this.extractionRemaining - dt);
      if (this.nextWaveTimer > 0) {
        this.nextWaveTimer -= dt;
        if (this.nextWaveTimer <= 0 && this.extractionRemaining > 2) {
          this.spawnNextWave();
        }
      }
      if (
        !this.reinforcementsSpawned &&
        this.mission.reinforcements &&
        this.mission.reinforcementAtRemaining != null &&
        this.extractionRemaining <= this.mission.reinforcementAtRemaining
      ) {
        this.spawnReinforcements();
      }
      if (this.extractionRemaining <= 0) {
        this.finishBattle(true, '撤離機已抵達，成功護送線人脫離！');
        return;
      }
    }

    // Data Uplink objective progress & wave spawning
    if (this.mission.type === 'uplink') {
      const livingAlliesNow = this.allies.filter((u) => u.alive);
      const jammersAlive = this.enemies.filter((e) => e.alive && e.isJammer).length;
      this.uplinkJammed = jammersAlive > 0;
      const techCount = livingAlliesNow.filter((u) =>
        u.defId === 'ghostband' || u.defId === 'mirage' || u.defId === 'kestrel',
      ).length;
      const rate =
        (this.mission.uplinkRatePerSec ?? 2.3) *
        (0.55 + 0.15 * livingAlliesNow.length) *
        (1 + techCount * 0.25) *
        (this.uplinkJammed ? 0.45 : 1.0);
      this.uplinkProgress = Math.min(100, this.uplinkProgress + rate * dt);
      if (this.nextWaveTimer > 0) {
        this.nextWaveTimer -= dt;
        if (this.nextWaveTimer <= 0 && this.uplinkProgress < 96) {
          this.spawnNextWave();
        }
      }
      if (this.uplinkProgress >= 100) {
        this.finishBattle(true, '情報終端上傳 100% 完成，已搶先截斷暗網節點！');
        return;
      }
    }

    // Asset Recovery Phase 2 escort countdown
    if (this.mission.type === 'recovery' && this.recoveryPhase === 2) {
      this.recoveryRemaining = Math.max(0, this.recoveryRemaining - dt);
      if (this.recoveryRemaining <= 0) {
        this.finishBattle(true, '加密黑盒成功護送撤離！');
        return;
      }
    }

    // Passive energy buildup (slightly boosted by synergy & corridor hedging)
    const roeMult = this.roeTightened ? 0.8 : 1.0;
    const synergyRate = 1 + this.synergyBonusCount * 0.06;
    const baseEnemyEnergyRate =
      this.mission.type === 'boss'
        ? 5.0
        : this.mission.type === 'recovery'
          ? 4.4
          : this.mission.type === 'uplink'
            ? 4.2
            : this.mission.type === 'extraction'
              ? 3.8
              : this.mission.type === 'endless'
                ? 3.6 + Math.min(1.6, this.wavesCleared * 0.25)
                : 3.0;
    const enemyEnergyRate = baseEnemyEnergyRate * (this.activeProtocols.has('emp_storm') ? 1.25 : 1.0);
    this.allyEnergy = Math.min(
      100,
      this.allyEnergy + dt * 4.2 * this.energyGainMult * roeMult * synergyRate,
    );
    this.enemyEnergy = Math.min(100, this.enemyEnergy + dt * enemyEnergyRate);

    // Auto general power usage
    if (this.mode === 'auto' && this.allyAutoPowerDelay <= 0) {
      this.tryAutoAllyPower();
    }

    // Enemy general AI power usage
    if (this.enemyPowerCooldown <= 0 && this.enemyEnergy >= 35) {
      this.tryEnemyGeneralPower();
    }

    // Advance ATB bars
    const livingAllies = this.allies.filter((u) => u.alive);
    const livingEnemies = this.enemies.filter((u) => u.alive);

    for (const u of livingAllies) {
      const carryBurden = u.carryingAsset ? 0.85 : 1.0;
      u.tm += u.spd * carryBurden * this.attackTurnRate * dt;
    }
    for (const u of livingEnemies) {
      u.tm += u.spd * this.attackTurnRate * dt;
    }

    // Check highest TM >= 100
    const readyUnits = [...livingAllies, ...livingEnemies]
      .filter((u) => u.tm >= 100)
      .sort((a, b) => b.tm - a.tm);

    for (const actor of readyUnits) {
      if (this.finished || this.pendingManual) break;
      if (!actor.alive) continue;

      actor.tm = Math.max(0, actor.tm - 100);
      this.onTurnStart(actor);
      if (!actor.alive || this.finished) continue;

      if (this.hasStatus(actor, 'stun')) {
        this.events.push({ type: 'status', targetUid: actor.uid, label: '暈眩跳過' });
        this.tickStatuses(actor);
        continue;
      }

      if (actor.team === 'ally' && this.mode === 'manual') {
        this.pendingManual = {
          actorUid: actor.uid,
          actorName: actor.name,
          skills: actor.skills,
          cooldowns: [actor.cooldowns[0], actor.cooldowns[1]],
          silenced: this.hasStatus(actor, 'silence'),
        };
        break;
      }

      this.executeAutoTurn(actor);
      this.checkWinLoss();
    }
  }

  submitManualAction(skillIndex: 0 | 1, targetUid?: string): void {
    if (!this.pendingManual || this.finished) return;
    const actor = this.allies.find((u) => u.uid === this.pendingManual?.actorUid && u.alive);
    if (!actor) {
      this.pendingManual = null;
      return;
    }

    const silenced = this.hasStatus(actor, 'silence');
    const chosenIdx: 0 | 1 =
      skillIndex === 1 && !silenced && actor.cooldowns[1] === 0 ? 1 : 0;

    this.pendingManual = null;
    this.executeSkill(actor, chosenIdx, targetUid);
    this.checkWinLoss();
  }

  useGeneralPower(powerId: string): boolean {
    if (!this.canUseGeneralPower(powerId)) return false;
    const power = this.allyGeneral.powers.find((p) => p.id === powerId)!;
    const stockCost = this.getPowerStockpileCost(power);

    this.allyEnergy = Math.max(0, this.allyEnergy - power.energyCost);
    this.availableStockpile = Math.max(0, this.availableStockpile - stockCost);
    this.stockpileSpent += stockCost;

    this.events.push({
      type: 'general_power',
      team: 'ally',
      powerId: power.id,
      generalId: this.allyGeneral.id,
      powerTier: power.tier,
      accentHex: this.allyGeneral.accentHex,
      vfxType: power.vfxType,
      label: power.name,
    });

    const livingEnemies = this.enemies.filter((e) => e.alive);
    if (power.id === 'recon') {
      for (const e of livingEnemies) {
        this.removeStatus(e, 'stealth');
        this.addStatus(e, 'mark', 2);
      }
      if (this.allies.some((a) => a.alive && a.defId === 'ghostband')) {
        this.allyEnergy = Math.min(100, this.allyEnergy + 3);
        for (const a of this.allies) {
          if (a.alive) a.tm = Math.min(100, a.tm + 4);
        }
      }
      for (const a of this.allies) {
        if (a.alive) a.tm = Math.min(100, a.tm + 8);
      }
    } else if (power.id === 'a10') {
      for (const e of livingEnemies) {
        const dmg = this.calcRawDamage(340, 0.35, e);
        this.applyDamage(e, dmg, undefined, true);
        if (e.alive) this.applyEnemyTmPush(e, -20);
      }
    } else if (power.id === 'carpet') {
      for (const e of livingEnemies) {
        const hadShield = e.shield > 0;
        e.shield = 0;
        this.removeStatus(e, 'shield');
        if (hadShield) this.events.push({ type: 'status', targetUid: e.uid, label: '破盾!' });
        const dmg = this.calcRawDamage(580, 0.45, e);
        this.applyDamage(e, dmg, undefined, true);
      }
    } else if (power.id === 'false_intel') {
      for (const e of livingEnemies) {
        this.addStatus(e, 'atk_down', 2);
        this.addStatus(e, 'blind', 1);
      }
      const focus = this.pickEnemyTarget();
      if (focus) this.applyEnemyTmPush(focus, -25);
    } else if (power.id === 'blackout') {
      for (const e of livingEnemies) {
        this.addStatus(e, 'silence', 2);
        this.applyEnemyTmPush(e, -30);
      }
    } else if (power.id === 'ghost_drop') {
      const target =
        livingEnemies.find((e) => e.isHvt || e.isBoss) ??
        [...livingEnemies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (target) {
        const ignoreShieldDmg = Math.round(820 + target.maxHp * 0.16);
        const realShield = target.shield;
        target.shield = 0;
        this.applyDamage(target, ignoreShieldDmg, undefined, true);
        if (target.alive) target.shield = realShield;
      }
    } else if (power.id === 'overclock') {
      for (const a of this.allies) {
        if (!a.alive) continue;
        a.tm = Math.min(100, a.tm + 30);
        this.removeStatus(a, 'mark');
        this.removeStatus(a, 'blind');
        this.removeStatus(a, 'atk_down');
        this.removeStatus(a, 'silence');
      }
    } else if (power.id === 'emp_pulse') {
      for (const e of livingEnemies) {
        const hadShield = e.shield > 0;
        e.shield = 0;
        this.removeStatus(e, 'shield');
        if (hadShield) this.events.push({ type: 'status', targetUid: e.uid, label: '破盾!' });
        const dmg = this.calcRawDamage(260, 0.3, e);
        this.applyDamage(e, dmg, undefined, true);
        if (e.alive) this.applyEnemyTmPush(e, -18);
        if (e.alive && this.rand() < 0.75) {
          this.addStatus(e, 'silence', 1);
        }
      }
    } else if (power.id === 'drone_swarm') {
      for (const e of livingEnemies) {
        const dmg = this.calcRawDamage(460, 0.38, e);
        this.applyDamage(e, dmg, undefined, true);
        if (e.alive) this.applyEnemyTmPush(e, -15);
        if (e.alive) this.addStatus(e, 'blind', 1);
      }
    } else if (power.id === 'supply_drop') {
      for (const a of this.allies) {
        if (!a.alive) continue;
        const healAmt = Math.round(a.maxHp * 0.16);
        a.hp = Math.min(a.maxHp, a.hp + healAmt);
        a.shield = Math.max(a.shield, Math.round(a.maxHp * 0.18));
        this.addStatus(a, 'shield', 2, 0.18);
        this.events.push({ type: 'heal', targetUid: a.uid, value: healAmt });
      }
    } else if (power.id === 'concussion') {
      for (const e of livingEnemies) {
        const dmg = this.calcRawDamage(290, 0.28, e);
        this.applyDamage(e, dmg, undefined, true);
        if (e.alive) this.applyEnemyTmPush(e, -22);
        if (e.alive && this.rand() < 0.45) {
          this.addStatus(e, 'atk_down', 2);
          this.events.push({ type: 'status', targetUid: e.uid, label: statusLabel('atk_down') });
        }
      }
    } else if (power.id === 'rocket_barrage') {
      for (const e of livingEnemies) {
        const dmg = this.calcRawDamage(510, 0.36, e);
        this.applyDamage(e, dmg, undefined, true);
        if (e.alive) {
          this.addStatus(e, 'burn', 2);
          this.events.push({ type: 'status', targetUid: e.uid, label: statusLabel('burn') });
        }
      }
    }

    this.checkWinLoss();
    return true;
  }

  private tryAutoAllyPower(): void {
    // Prefer 3★ if ready and affordable, else 1★ recon/false_intel
    const p3 = this.allyGeneral.powers[1];
    const p1 = this.allyGeneral.powers[0];
    if (this.canUseGeneralPower(p3.id)) {
      this.useGeneralPower(p3.id);
      this.allyAutoPowerDelay = 6;
      return;
    }
    if (this.allyEnergy >= p1.energyCost + 12 && this.canUseGeneralPower(p1.id)) {
      this.useGeneralPower(p1.id);
      this.allyAutoPowerDelay = 5;
    }
  }

  private tryEnemyGeneralPower(): void {
    const livingAllies = this.allies.filter((a) => a.alive);
    const livingEnemies = this.enemies.filter((e) => e.alive);
    if (!livingAllies.length || !livingEnemies.length) return;

    if (this.enemyGeneral.id === 'redvolt') {
      // 5★ drone_swarm
      if (this.enemyEnergy >= 88) {
        this.enemyEnergy -= 88;
        this.enemyPowerCooldown = 11;
        const p = this.enemyGeneral.powers[2];
        this.events.push({
          type: 'general_power',
          team: 'enemy',
          powerId: p.id,
          generalId: this.enemyGeneral.id,
          powerTier: p.tier,
          accentHex: this.enemyGeneral.accentHex,
          vfxType: p.vfxType,
          label: p.name,
        });
        for (const a of livingAllies) {
          const dmg = this.calcRawDamage(340, 0.26, a);
          this.applyDamage(a, dmg, undefined, false);
        }
        // Spawn a fresh suicide drone if fewer than 4 enemies remain
        if (this.enemies.filter((e) => e.alive).length < 4) {
          const occupied = new Set(this.enemies.filter((e) => e.alive).map((e) => e.slotIndex));
          let freeSlot = 3;
          for (let i = 0; i < 4; i++) {
            if (!occupied.has(i)) {
              freeSlot = i;
              break;
            }
          }
          this.swarmSpawnCount += 1;
          const swarmTpl: EnemyUnitTemplate = {
            id: `swarm_${this.swarmSpawnCount}`,
            name: '自殺蜂群機',
            role: '蜂群增援',
            modelStyle: 'enemy_drone',
            slotIndex: freeSlot,
            stats: { hp: 1450, atk: 235, def: 68, spd: 132, pen: 0.12, pot: 0.5, counterChance: 0 },
            skills: [
              {
                id: 'e_swarm_shot',
                name: '俯衝脈衝',
                shortDesc: '高速擾襲射擊',
                cooldown: 0,
                target: 'enemy_single',
                powerMult: 0.85,
                tmAdjust: -10,
                isBasic: true,
              },
              enemySwarmVolley,
            ],
          };
          this.enemies.push(this.spawnEnemyUnit(swarmTpl, true, '_sw'));
          this.events.push({ type: 'reinforcement', label: '蜂群自殺機進場！' });
        }
        this.checkWinLoss();
        return;
      }

      // 3★ emp_pulse
      const saveForSwarm = this.mission.type === 'boss' && this.rand() < 0.25;
      if (this.enemyEnergy >= 60 && !saveForSwarm && this.rand() < 0.62) {
        this.enemyEnergy -= 60;
        this.enemyPowerCooldown = 10;
        const p = this.enemyGeneral.powers[1];
        this.events.push({
          type: 'general_power',
          team: 'enemy',
          powerId: p.id,
          generalId: this.enemyGeneral.id,
          powerTier: p.tier,
          accentHex: this.enemyGeneral.accentHex,
          vfxType: p.vfxType,
          label: p.name,
        });
        for (const a of livingAllies) {
          a.shield = 0;
          this.removeStatus(a, 'shield');
          const dmg = this.calcRawDamage(210, 0.2, a);
          this.applyDamage(a, dmg, undefined, false);
          if (a.alive) {
            a.tm = Math.max(0, a.tm - 15);
            if (this.rand() < 0.65) {
              this.addStatus(a, 'silence', 1);
              this.events.push({ type: 'status', targetUid: a.uid, label: statusLabel('silence') });
            }
          }
        }
        this.checkWinLoss();
        return;
      }

      // 1★ overclock
      if (this.enemyEnergy >= 35 && this.rand() < 0.55) {
        this.enemyEnergy -= 35;
        this.enemyPowerCooldown = 9;
        const p = this.enemyGeneral.powers[0];
        this.events.push({
          type: 'general_power',
          team: 'enemy',
          powerId: p.id,
          generalId: this.enemyGeneral.id,
          powerTier: p.tier,
          accentHex: this.enemyGeneral.accentHex,
          vfxType: p.vfxType,
          label: p.name,
        });
        for (const e of livingEnemies) {
          e.tm = Math.min(100, e.tm + 30);
          this.removeStatus(e, 'mark');
          this.removeStatus(e, 'blind');
          this.removeStatus(e, 'atk_down');
          this.removeStatus(e, 'silence');
        }
      }
      return;
    }

    // GEN. IRONCLAD 3-tier AI
    // 5★ rocket_barrage
    if (this.enemyEnergy >= 90) {
      this.enemyEnergy -= 90;
      this.enemyPowerCooldown = 11;
      const p = this.enemyGeneral.powers[2];
      this.events.push({
        type: 'general_power',
        team: 'enemy',
        powerId: p.id,
        generalId: this.enemyGeneral.id,
        powerTier: p.tier,
        accentHex: this.enemyGeneral.accentHex,
        vfxType: p.vfxType,
        label: p.name,
      });
      for (const a of livingAllies) {
        const dmg = this.calcRawDamage(380, 0.28, a);
        this.applyDamage(a, dmg, undefined, false);
      }
      this.checkWinLoss();
      return;
    }

    // 3★ concussion barrage (Boss occasionally holds energy for 5★ rocket barrage)
    const saveForUlt = this.mission.type === 'boss' && this.rand() < 0.3;
    if (this.enemyEnergy >= 60 && !saveForUlt && this.rand() < 0.6) {
      this.enemyEnergy -= 60;
      this.enemyPowerCooldown = 10;
      const p = this.enemyGeneral.powers[1];
      this.events.push({
        type: 'general_power',
        team: 'enemy',
        powerId: p.id,
        generalId: this.enemyGeneral.id,
        powerTier: p.tier,
        accentHex: this.enemyGeneral.accentHex,
        vfxType: p.vfxType,
        label: p.name,
      });
      for (const a of livingAllies) {
        const dmg = this.calcRawDamage(230, 0.18, a);
        this.applyDamage(a, dmg, undefined, false);
        if (a.alive) {
          a.tm = Math.max(0, a.tm - 20);
          if (this.rand() < 0.45) {
            this.addStatus(a, 'atk_down', 1);
            this.events.push({ type: 'status', targetUid: a.uid, label: statusLabel('atk_down') });
          }
        }
      }
      this.checkWinLoss();
      return;
    }

    // 1★ supply_drop when squad is bruised
    const avgHpRatio =
      livingEnemies.reduce((sum, e) => sum + e.hp / e.maxHp, 0) / livingEnemies.length;
    if (this.enemyEnergy >= 38 && avgHpRatio < 0.72 && this.rand() < 0.55) {
      this.enemyEnergy -= 38;
      this.enemyPowerCooldown = 9;
      const p = this.enemyGeneral.powers[0];
      this.events.push({
        type: 'general_power',
        team: 'enemy',
        powerId: p.id,
        generalId: this.enemyGeneral.id,
        powerTier: p.tier,
        accentHex: this.enemyGeneral.accentHex,
        vfxType: p.vfxType,
        label: p.name,
      });
      for (const e of livingEnemies) {
        const healAmt = Math.round(e.maxHp * 0.12);
        e.hp = Math.min(e.maxHp, e.hp + healAmt);
        e.shield = Math.max(e.shield, Math.round(e.maxHp * 0.16));
        this.addStatus(e, 'shield', 2, 0.16);
        this.events.push({ type: 'heal', targetUid: e.uid, value: healAmt });
      }
    }
  }

  private spawnNextWave(): void {
    this.extractionWaveCount += 1;
    const scale = 1 + (this.extractionWaveCount - 1) * 0.05;
    const waveTemplates = this.mission.enemies.slice(0, 4);
    waveTemplates.forEach((tpl, idx) => {
      const scaledTpl: EnemyUnitTemplate = {
        ...tpl,
        slotIndex: idx % 4,
        stats: {
          ...tpl.stats,
          hp: Math.round(tpl.stats.hp * scale),
          atk: Math.round(tpl.stats.atk * scale),
        },
      };
      const spawned = this.spawnEnemyUnit(scaledTpl, true, `_w${this.extractionWaveCount}`);
      this.enemies.push(spawned);
    });
    for (const a of this.allies) {
      if (!a.alive) continue;
      const heal = Math.round(a.maxHp * 0.14);
      a.hp = Math.min(a.maxHp, a.hp + heal);
      this.events.push({ type: 'heal', targetUid: a.uid, value: heal });
    }
    this.allyEnergy = Math.min(100, this.allyEnergy + 15);
    this.events.push({
      type: 'reinforcement',
      label: `第 ${this.extractionWaveCount} 波敵軍登艦！（清波重整 +14% HP）`,
    });
  }

  private spawnReinforcements(): void {
    this.reinforcementsSpawned = true;
    const list = this.mission.reinforcements ?? [];
    for (const tpl of list) {
      // Find open slot or stack nearby slotIndex
      const occupied = new Set(this.enemies.filter((e) => e.alive).map((e) => e.slotIndex));
      let slot = tpl.slotIndex;
      for (let i = 0; i < 4; i++) {
        if (!occupied.has(i)) {
          slot = i;
          break;
        }
      }
      const spawned = this.spawnEnemyUnit({ ...tpl, slotIndex: slot }, true);
      this.enemies.push(spawned);
    }
    this.events.push({ type: 'reinforcement', label: '敵方增援抵達！' });
  }

  private onTurnStart(unit: BattleUnitState): void {
    unit.cooldowns[0] = Math.max(0, unit.cooldowns[0] - 1);
    unit.cooldowns[1] = Math.max(0, unit.cooldowns[1] - 1);
  }

  private executeAutoTurn(actor: BattleUnitState): void {
    const silenced = this.hasStatus(actor, 'silence');
    const useSpecial = !silenced && actor.cooldowns[1] === 0;
    this.executeSkill(actor, useSpecial ? 1 : 0);
  }

  private executeSkill(actor: BattleUnitState, skillIndex: 0 | 1, preferredTargetUid?: string): void {
    const skill = actor.skills[skillIndex];
    if (skill.cooldown > 0) {
      actor.cooldowns[skillIndex] = skill.cooldown;
    }
    actor.recoil = 1;
    actor.attackAnim = 1;
    actor.attackKind =
      skill.vfxStyle === 'shield_slam' || skill.vfxStyle === 'cyber_slash' || skill.vfxStyle === 'flashbang'
        ? 'lunge'
        : skill.vfxStyle === 'radar_pulse' || skill.vfxStyle === 'phalanx_dome' || skill.vfxStyle === 'repair_beam'
          ? 'cast'
          : 'kick';

    // Shadownet doctrine: whenever an enemy casts a skill, allies gain +8% TM
    if (actor.team === 'enemy' && this.allyGeneral.id === 'shadownet' && !skill.isBasic) {
      for (const a of this.allies) {
        if (a.alive) a.tm = Math.min(100, a.tm + 8);
      }
    }

    if (actor.team === 'ally') {
      this.allyEnergy = Math.min(100, this.allyEnergy + (skill.isBasic ? 3.5 : 6.0) * this.energyGainMult);
    } else {
      this.enemyEnergy = Math.min(100, this.enemyEnergy + (skill.isBasic ? 2.5 : 4.0));
    }

    if (skill.target === 'self') {
      if (skill.applyStatus) {
        this.addStatus(actor, skill.applyStatus.type, skill.applyStatus.turns, skill.applyStatus.value);
        this.events.push({
          type: 'status',
          actorUid: actor.uid,
          actorDefId: actor.defId,
          accentHex: actor.accentHex,
          targetUid: actor.uid,
          team: actor.team,
          label: skill.name,
          skillName: skill.name,
          vfxStyle: skill.vfxStyle,
          isSpecial: !skill.isBasic,
        });
      }
      this.tickStatuses(actor);
      return;
    }

    if (skill.target === 'ally_all') {
      const teamUnits = (actor.team === 'ally' ? this.allies : this.enemies).filter((u) => u.alive);
      for (const ally of teamUnits) {
        if (skill.healRatio) {
          const heal = Math.round(ally.maxHp * skill.healRatio);
          ally.hp = Math.min(ally.maxHp, ally.hp + heal);
          this.events.push({ type: 'heal', actorUid: actor.uid, targetUid: ally.uid, value: heal });
        }
        if (skill.tmAdjust) {
          ally.tm = Math.min(100, ally.tm + skill.tmAdjust);
        }
        if (skill.applyStatus?.type === 'shield') {
          const sAmt = Math.round(ally.maxHp * (skill.applyStatus.value ?? 0.2));
          ally.shield = Math.max(ally.shield, sAmt);
          this.addStatus(ally, 'shield', skill.applyStatus.turns, skill.applyStatus.value);
        }
      }
      if (actor.defId === 'anvil') {
        this.addStatus(actor, 'counter', 2);
        for (const ally of teamUnits) {
          ally.tm = Math.min(100, ally.tm + 10);
        }
      }
      this.events.push({
        type: 'status',
        actorUid: actor.uid,
        actorDefId: actor.defId,
        accentHex: actor.accentHex,
        targetUid: actor.uid,
        team: actor.team,
        label: skill.name,
        vfxStyle: skill.vfxStyle,
        skillName: skill.name,
        isSpecial: !skill.isBasic,
      });
      this.tickStatuses(actor);
      return;
    }

    const targets =
      skill.target === 'enemy_all'
        ? (actor.team === 'ally' ? this.enemies : this.allies).filter((u) => u.alive)
        : (() => {
            const single =
              actor.team === 'ally'
                ? this.pickEnemyTarget(preferredTargetUid)
                : this.pickAllyTarget();
            return single ? [single] : [];
          })();

    const atkPenalty = this.hasStatus(actor, 'atk_down') ? 0.78 : 1.0;
    const isBlinded = this.hasStatus(actor, 'blind');
    let markedEnemyThisCast = false;

    for (const target of targets) {
      this.events.push({
        type: 'fire',
        actorUid: actor.uid,
        actorDefId: actor.defId,
        accentHex: actor.accentHex,
        targetUid: target.uid,
        team: actor.team,
        vfxStyle: skill.vfxStyle,
        skillName: skill.name,
        isSpecial: !skill.isBasic,
      });

      if (skill.revealStealth) {
        this.removeStatus(target, 'stealth');
      }

      if (isBlinded && this.rand() < 0.45) {
        this.events.push({ type: 'status', actorUid: actor.uid, targetUid: target.uid, label: 'MISS' });
        continue;
      }

      if (skill.stripShield && target.shield > 0) {
        const beforeShield = target.shield;
        target.shield = skill.isBasic ? Math.round(target.shield * 0.45) : 0;
        const stripped = beforeShield - target.shield;
        if (target.shield === 0) {
          this.removeStatus(target, 'shield');
          this.events.push({ type: 'status', targetUid: target.uid, label: '破盾!' });
        }
        // MIRAGE passive: stripping shield deals true damage (capped vs boss) + 6% energy
        if (actor.defId === 'mirage' && stripped > 0 && target.alive) {
          const trueDmg = Math.min(target.isBoss ? 380 : 9999, Math.round(target.maxHp * 0.06));
          target.hp = Math.max(0, target.hp - trueDmg);
          this.allyEnergy = Math.min(100, this.allyEnergy + 6);
          this.events.push({ type: 'damage', actorUid: actor.uid, targetUid: target.uid, value: trueDmg, isCrit: true });
          this.events.push({ type: 'status', targetUid: target.uid, label: '暗影剝奪' });
          if (target.hp <= 0) {
            this.handleUnitDeath(target);
          }
        }
      }

      if (skill.powerMult > 0 && target.alive) {
        let isCrit = this.rand() < 0.16;
        const targetMarked = this.hasStatus(target, 'mark');
        if (actor.defId === 'viper' && !skill.isBasic && targetMarked) {
          isCrit = true;
        }
        const markedMult = targetMarked
          ? actor.team === 'ally' && this.allyGeneral.id === 'skyeye'
            ? 1.28
            : 1.15
          : 1.0;

        // FOGBELL passive: +18% dmg vs debuffed enemies
        const hasDebuff =
          targetMarked ||
          this.hasStatus(target, 'blind') ||
          this.hasStatus(target, 'silence') ||
          this.hasStatus(target, 'burn') ||
          this.hasStatus(target, 'atk_down');
        const fogbellMult = actor.defId === 'fogbell' && hasDebuff ? 1.18 : 1.0;

        // VIPER passive: +20% crit dmg vs marked target
        const critMult = isCrit ? (actor.defId === 'viper' && targetMarked ? 1.45 * 1.2 : 1.45) : 1.0;

        // CINDER passive: extra +25% pen vs burning targets
        const targetBurning = this.hasStatus(target, 'burn');
        const extraPen = actor.defId === 'cinder' && targetBurning ? 0.25 : 0;

        const baseDmg = actor.atk * skill.powerMult * atkPenalty * markedMult * critMult * fogbellMult;
        const totalPen = actor.pen + (skill.armorIgnore ?? 0) + extraPen;
        const dmg = this.calcRawDamage(baseDmg, totalPen, target);
        this.applyDamage(target, dmg, actor, isCrit);

        // CINDER passive: bonus 80 fire detonation vs burning targets
        if (actor.defId === 'cinder' && targetBurning && target.alive) {
          this.applyDamage(target, 80, actor, false, '灼燒', 'thermite_mortar');
        }

        // VIPER passive: +20% TM on crit or kill
        if (actor.defId === 'viper' && (isCrit || !target.alive)) {
          actor.tm = Math.min(100, actor.tm + 20);
        }

        // VOLT passive: chain lightning jumps to another living enemy if target had mark or silence
        if (
          actor.defId === 'volt' &&
          actor.team === 'ally' &&
          (targetMarked || this.hasStatus(target, 'silence'))
        ) {
          const others = this.enemies.filter((e) => e.alive && e.uid !== target.uid);
          if (others.length > 0) {
            const chainTarget = others[Math.floor(this.rand() * others.length)];
            const chainDmg = this.calcRawDamage(actor.atk * 0.55, actor.pen, chainTarget);
            this.events.push({
              type: 'fire',
              actorUid: target.uid,
              targetUid: chainTarget.uid,
              team: 'ally',
              vfxStyle: 'arc_lightning',
              label: '連鎖電弧',
              isSpecial: false,
            });
            this.events.push({ type: 'status', targetUid: chainTarget.uid, label: '連鎖電弧' });
            this.applyDamage(chainTarget, chainDmg, actor, false);
          }
        }

        // Counter-attack check (passive chip counterChance for allies, ANVIL shield bonus, & IRONCLAD <50% HP doctrine)
        if (target.alive && skill.target === 'enemy_single') {
          const hasCounterBuff = this.hasStatus(target, 'counter');
          const anvilShielded = target.defId === 'anvil' && target.shield > 0;
          const anvilBonus = anvilShielded ? 0.1 : 0;
          let canCounter = false;
          let effChance = 0;
          let cMult = 0.55;
          if (target.team === 'ally') {
            effChance = Math.min(0.85, target.counterChance + (hasCounterBuff ? 0.35 : 0) + anvilBonus);
            cMult = (hasCounterBuff ? 0.7 : 0.55) * (anvilShielded ? 1.25 : 1.0);
            canCounter = effChance > 0;
          } else if (hasCounterBuff || (this.enemyGeneral.id === 'ironclad' && target.hp / target.maxHp < 0.5)) {
            effChance = Math.min(0.55, target.counterChance + (hasCounterBuff ? 0.25 : 0));
            cMult = 0.55;
            canCounter = effChance > 0;
          }
          if (canCounter && this.rand() < effChance) {
            const cDmg = this.calcRawDamage(target.atk * cMult, target.pen, actor);
            this.events.push({
              type: 'fire',
              actorUid: target.uid,
              targetUid: actor.uid,
              team: target.team,
              vfxStyle: target.skills[0].vfxStyle,
              isCounter: true,
              label: '反擊!',
            });
            this.applyDamage(actor, cDmg, target, false);
          }
        }
      }

      if (target.alive && skill.tmAdjust) {
        if (skill.tmAdjust < 0) {
          this.applyEnemyTmPush(target, skill.tmAdjust);
        } else {
          actor.tm = Math.min(100, actor.tm + skill.tmAdjust);
        }
      }

      if (target.alive && skill.applyStatus && !skill.applyStatus.targetAllAllies && !skill.applyStatus.targetSelf) {
        const landChance = Math.min(0.98, 0.35 + actor.pot * 0.65);
        if (this.rand() < landChance) {
          this.addStatus(target, skill.applyStatus.type, skill.applyStatus.turns, skill.applyStatus.value);
          this.events.push({ type: 'status', actorUid: actor.uid, targetUid: target.uid, label: statusLabel(skill.applyStatus.type) });
          if (
            skill.applyStatus.type === 'mark' &&
            actor.team === 'ally' &&
            target.team === 'enemy'
          ) {
            markedEnemyThisCast = true;
          }
        }
      }
    }

    // GHOSTBAND passive: applying mark grants ally energy +4% and all allies +5% TM (once per cast)
    if (markedEnemyThisCast && this.allies.some((a) => a.alive && a.defId === 'ghostband')) {
      this.allyEnergy = Math.min(100, this.allyEnergy + 4);
      for (const a of this.allies) {
        if (a.alive) a.tm = Math.min(100, a.tm + 5);
      }
    }

    // FOGBELL passive: +8% TM after Flash Breach
    if (actor.defId === 'fogbell' && skill.id === 'flash_breach' && actor.alive) {
      actor.tm = Math.min(100, actor.tm + 8);
    }

    if (skill.healRatio && actor.team === 'ally') {
      const lowest = [...this.allies]
        .filter((a) => a.alive)
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (lowest) {
        const heal = Math.round(lowest.maxHp * skill.healRatio);
        lowest.hp = Math.min(lowest.maxHp, lowest.hp + heal);
        this.events.push({ type: 'heal', actorUid: actor.uid, targetUid: lowest.uid, value: heal });
      }
    }

    this.tickStatuses(actor);
  }

  private calcRawDamage(base: number, pen: number, target: BattleUnitState): number {
    const effDef = Math.max(0, target.def * (1 - Math.min(0.9, pen)));
    const mitigation = 100 / (100 + effDef);
    const variance = 0.94 + this.rand() * 0.12;
    return Math.max(18, Math.round(base * mitigation * variance));
  }

  private handleUnitDeath(target: BattleUnitState): void {
    target.alive = false;
    target.tm = 0;
    this.events.push({ type: 'unit_down', targetUid: target.uid, team: target.team, label: target.name });
    if (target.team === 'enemy') {
      this.allyEnergy = Math.min(100, this.allyEnergy + 10);
      if (this.mission.type === 'recovery' && this.recoveryPhase === 1 && target.isCarrier) {
        this.recoveryPhase = 2;
        this.recoveryRemaining = this.mission.recoveryEscortSeconds ?? 45;
        const livingAllies = this.allies.filter((a) => a.alive);
        const anvil = livingAllies.find((a) => a.defId === 'anvil');
        const carrier =
          anvil ??
          [...livingAllies].sort((a, b) => b.hp / b.maxHp - a.hp / a.maxHp)[0];
        if (carrier) {
          carrier.carryingAsset = true;
          this.assetCarrierUid = carrier.uid;
          this.events.push({
            type: 'objective_phase',
            label: `已奪取黑盒！護送 ${carrier.name} 撤離 ${Math.round(this.recoveryRemaining)} 秒`,
          });
        }
        if (!this.reinforcementsSpawned && this.mission.reinforcements) {
          this.spawnReinforcements();
        }
      }
      if (this.focusTargetUid === target.uid) {
        this.focusTargetUid = this.pickEnemyTarget()?.uid ?? null;
      }
    } else if (this.mission.type === 'recovery' && this.recoveryPhase === 2 && target.carryingAsset) {
      target.carryingAsset = false;
      const livingAllies = this.allies.filter((a) => a.alive);
      if (livingAllies.length > 0) {
        const next = [...livingAllies].sort((a, b) => b.hp / b.maxHp - a.hp / a.maxHp)[0];
        next.carryingAsset = true;
        this.assetCarrierUid = next.uid;
        this.recoveryRemaining += 8;
        this.events.push({
          type: 'objective_phase',
          label: `黑盒已交接至 ${next.name}（撤離延長 +8s）`,
        });
      } else {
        this.assetCarrierUid = null;
      }
    }
  }

  private applyDamage(
    target: BattleUnitState,
    amount: number,
    attacker?: BattleUnitState,
    isCrit: boolean = false,
    label?: string,
    vfxStyle?: AttackVfxStyle,
  ): void {
    if (!target.alive) return;
    const effectiveAmt = amount;
    let remaining = effectiveAmt;
    if (target.shield > 0) {
      const absorbed = Math.min(target.shield, remaining);
      target.shield -= absorbed;
      remaining -= absorbed;
      if (target.shield <= 0) {
        this.removeStatus(target, 'shield');
        this.events.push({ type: 'status', targetUid: target.uid, label: '破盾!' });
      }
    }
    target.hp = Math.max(0, target.hp - remaining);
    target.hitFlash = 1;

    this.events.push({
      type: 'damage',
      actorUid: attacker?.uid,
      targetUid: target.uid,
      value: effectiveAmt,
      isCrit,
      label,
      vfxStyle,
    });

    if (target.hp <= 0) {
      this.handleUnitDeath(target);
      return;
    }

    // KESTREL passive: auto-repair net once per ally when dropping below 45% HP
    if (
      target.team === 'ally' &&
      target.hp / target.maxHp < 0.45 &&
      !this.kestrelSavedUids.has(target.uid) &&
      this.allies.some((a) => a.alive && a.defId === 'kestrel')
    ) {
      this.kestrelSavedUids.add(target.uid);
      const heal = Math.round(target.maxHp * 0.16);
      const sGain = Math.round(target.maxHp * 0.1);
      target.hp = Math.min(target.maxHp, target.hp + heal);
      target.shield = Math.max(target.shield, sGain);
      this.addStatus(target, 'shield', 2);
      this.events.push({ type: 'heal', targetUid: target.uid, value: heal });
      this.events.push({ type: 'status', targetUid: target.uid, label: '緊急修復!' });
    }
  }

  private pickEnemyTarget(preferredUid?: string): BattleUnitState | null {
    const living = this.enemies.filter((e) => e.alive);
    if (!living.length) return null;
    const nonStealth = living.filter((e) => !this.hasStatus(e, 'stealth'));
    const pool = nonStealth.length ? nonStealth : living;

    if (preferredUid) {
      const found = pool.find((e) => e.uid === preferredUid);
      if (found) return found;
    }
    if (this.mode === 'auto') {
      const hvt = pool.find((e) => e.isHvt || e.isBoss || e.isCarrier || e.isJammer);
      if (hvt) return hvt;
    }
    if (this.focusTargetUid) {
      const focused = pool.find((e) => e.uid === this.focusTargetUid);
      if (focused) return focused;
    }
    const hvt = pool.find((e) => e.isHvt || e.isBoss || e.isCarrier || e.isJammer);
    return hvt ?? pool[0];
  }

  private pickAllyTarget(): BattleUnitState | null {
    const living = this.allies.filter((a) => a.alive);
    if (!living.length) return null;

    if (this.mission.type === 'recovery' && this.recoveryPhase === 2) {
      const carrier = living.find((a) => a.carryingAsset);
      if (carrier && this.rand() < 0.65) return carrier;
    }

    const marked = living.filter((a) => this.hasStatus(a, 'mark'));
    if (marked.length > 0 && this.rand() < 0.75) {
      return marked[Math.floor(this.rand() * marked.length)];
    }

    const anvil = living.find((a) => a.defId === 'anvil' && this.hasStatus(a, 'counter'));
    if (anvil && this.rand() < 0.55) return anvil;

    if (this.rand() < 0.45) {
      return [...living].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    }
    return living[Math.floor(this.rand() * living.length)];
  }

  private hasStatus(unit: BattleUnitState, type: StatusEffectType): boolean {
    return unit.statuses.some((s) => s.type === type);
  }

  private addStatus(unit: BattleUnitState, type: StatusEffectType, turns: number, value?: number): void {
    const existing = unit.statuses.find((s) => s.type === type);
    if (existing) {
      existing.turns = Math.max(existing.turns, turns);
      if (value !== undefined) existing.value = value;
    } else {
      unit.statuses.push({ type, turns, value });
    }
  }

  private removeStatus(unit: BattleUnitState, type: StatusEffectType): void {
    unit.statuses = unit.statuses.filter((s) => s.type !== type);
  }

  private tickStatuses(unit: BattleUnitState): void {
    // Burn DoT ticks before expiration
    if (unit.alive && this.hasStatus(unit, 'burn')) {
      const burnDmg = Math.min(unit.isBoss ? 260 : 9999, Math.round(unit.maxHp * 0.05));
      this.applyDamage(unit, burnDmg, undefined, false, '灼燒', 'thermite_mortar');
    }

    const hadShield = this.hasStatus(unit, 'shield');
    unit.statuses = unit.statuses
      .map((s) => ({ ...s, turns: s.turns - 1 }))
      .filter((s) => s.turns > 0);
    if (hadShield && !this.hasStatus(unit, 'shield')) {
      unit.shield = 0;
    }
  }

  private advanceEndlessWave(): void {
    this.wavesCleared += 1;
    this.endlessWave += 1;

    // Heal + energy supply between waves
    for (const a of this.allies) {
      if (!a.alive) continue;
      const heal = Math.round(a.maxHp * 0.18);
      a.hp = Math.min(a.maxHp, a.hp + heal);
      this.events.push({ type: 'heal', targetUid: a.uid, value: heal });
    }
    this.allyEnergy = Math.min(100, this.allyEnergy + 20);

    // Random tactical supply drop buff
    const roll = Math.floor(this.rand() * 4);
    let buffLabel = '';
    if (roll === 0) {
      this.endlessAtkMult += 0.08;
      for (const a of this.allies) {
        if (a.alive) a.atk = Math.round(a.atk * 1.08);
      }
      buffLabel = '空投增益：全隊 ATK +8%';
    } else if (roll === 1) {
      for (const a of this.allies) {
        if (!a.alive) continue;
        a.shield += Math.round(a.maxHp * 0.22);
        this.addStatus(a, 'shield', 2);
      }
      buffLabel = '空投增益：全隊護盾 +22%';
    } else if (roll === 2) {
      this.availableStockpile += 10;
      buffLabel = '空投增益：高階彈藥庫存 +10';
    } else {
      this.endlessSpdBonus += 6;
      for (const a of this.allies) {
        if (a.alive) a.spd += 6;
      }
      buffLabel = '空投增益：全隊 SPD +6';
    }

    const scale = 1 + (this.endlessWave - 1) * 0.14;
    const isBossWave = this.endlessWave % 3 === 0;
    const waveTemplates = this.mission.enemies.slice(0, 4);
    waveTemplates.forEach((tpl, idx) => {
      if (isBossWave && idx === 0) {
        const isRed = (this.endlessWave / 3) % 2 === 0;
        const bossTpl: EnemyUnitTemplate = {
          id: `ex_boss_w${this.endlessWave}`,
          name: isRed ? '赤電主腦' : '鐵幕督軍',
          role: '波次 Boss',
          modelStyle: 'enemy_boss',
          slotIndex: 0,
          isBoss: true,
          isHvt: true,
          stats: {
            hp: Math.round(4200 * scale),
            atk: Math.round(255 * scale),
            def: Math.round(122 * Math.min(1.8, scale)),
            spd: isRed ? 122 : 114,
            pen: 0.2,
            pot: 0.65,
            counterChance: isRed ? 0.12 : 0.18,
          },
          skills: [
            {
              id: `ex_b_cleave_${this.endlessWave}`,
              name: '重機砲掃射',
              shortDesc: '攻擊全體',
              cooldown: 2,
              target: 'enemy_all',
              powerMult: 0.9,
              vfxStyle: 'enemy_heavy',
            },
            {
              id: `ex_b_shield_${this.endlessWave}`,
              name: '裝甲重整',
              shortDesc: '全體護盾',
              cooldown: 3,
              target: 'ally_all',
              powerMult: 0,
              applyStatus: { type: 'shield', turns: 2, value: 0.16, targetAllAllies: true },
              vfxStyle: 'phalanx_dome',
            },
          ],
        };
        this.enemies.push(this.spawnEnemyUnit(bossTpl, true, `_w${this.endlessWave}`));
        return;
      }
      const scaledTpl: EnemyUnitTemplate = {
        ...tpl,
        slotIndex: idx % 4,
        stats: {
          ...tpl.stats,
          hp: Math.round(tpl.stats.hp * scale),
          atk: Math.round(tpl.stats.atk * scale),
        },
      };
      this.enemies.push(this.spawnEnemyUnit(scaledTpl, true, `_w${this.endlessWave}`));
    });

    const firstLiving = this.enemies.find((e) => e.alive && !this.hasStatus(e, 'stealth')) ?? this.enemies.find((e) => e.alive);
    this.focusTargetUid = firstLiving?.uid ?? null;
    this.events.push({
      type: 'objective_phase',
      label: `第 ${this.endlessWave} 波來襲！${buffLabel}`,
    });
  }

  private checkWinLoss(): void {
    if (this.finished) return;
    const alliesAlive = this.allies.filter((a) => a.alive).length;
    if (alliesAlive === 0) {
      if (this.mission.type === 'endless') {
        const cleared = this.wavesCleared;
        this.finishBattle(
          cleared >= 1,
          cleared >= 1
            ? `無盡演習結算：成功突破 ${cleared} 波！`
            : '第 1 波失守，未能建立防線。',
        );
        return;
      }
      this.finishBattle(false, '我方小隊全滅，行動被迫中止。');
      return;
    }

    if (this.mission.type === 'hvt') {
      const hvt = this.enemies.find((e) => e.isHvt);
      if (hvt && !hvt.alive) {
        this.finishBattle(true, '已成功斬首 HVT 通訊長，中止非法晶片轉運！');
        return;
      }
    }

    const enemiesAlive = this.enemies.filter((e) => e.alive).length;
    if (this.mission.type === 'endless') {
      if (enemiesAlive === 0) {
        this.advanceEndlessWave();
      }
      return;
    }

    if (this.mission.type === 'extraction') {
      if (enemiesAlive === 0 && this.extractionRemaining > 4 && this.nextWaveTimer <= 0) {
        this.nextWaveTimer = 2.5;
      }
      return;
    }

    if (this.mission.type === 'uplink') {
      if (enemiesAlive === 0 && this.uplinkProgress < 100) {
        this.uplinkProgress = Math.min(100, this.uplinkProgress + 18);
        if (this.uplinkProgress >= 100) {
          this.finishBattle(true, '情報終端上傳 100% 完成，已搶先截斷暗網節點！');
          return;
        }
        if (this.nextWaveTimer <= 0) {
          this.nextWaveTimer = 2.5;
          this.events.push({ type: 'objective_phase', label: '壓制成功！上傳進度 +18%' });
        }
      }
      return;
    }

    if (this.mission.type === 'recovery') {
      if (this.recoveryPhase === 2 && this.reinforcementsSpawned && enemiesAlive === 0) {
        this.finishBattle(true, '已殲滅所有截擊敵軍，加密黑盒安全護送撤離！');
      }
      return;
    }

    if (enemiesAlive === 0) {
      this.finishBattle(true, '敵方戰力已全數瓦解，成功奪取戰區控制權！');
    }
  }

  private finishBattle(won: boolean, reason: string): void {
    this.finished = true;
    this.pendingManual = null;
    const alliesAlive = this.allies.filter((a) => a.alive).length;
    let stars: 0 | 1 | 2 | 3 = 0;
    if (won) {
      if (this.mission.type === 'endless') {
        stars = this.wavesCleared >= 6 ? 3 : this.wavesCleared >= 3 ? 2 : 1;
      } else if (alliesAlive === this.allies.length && this.elapsed <= 125) {
        stars = 3;
      } else if (alliesAlive >= this.allies.length - 1) {
        stars = 2;
      } else {
        stars = 1;
      }
    }
    this.result = {
      won,
      stars,
      elapsedSeconds: Math.round(this.elapsed),
      alliesAlive,
      stockpileSpent: this.stockpileSpent,
      reason,
      threatLevel: this.threatLevel,
      wavesCleared: this.mission.type === 'endless' ? this.wavesCleared : undefined,
    };
    this.events.push({ type: 'battle_end', won, label: reason });
  }
}

export function statusLabel(type: StatusEffectType): string {
  switch (type) {
    case 'shield': return 'SHIELD';
    case 'mark': return 'MARK';
    case 'blind': return 'BLIND';
    case 'stun': return 'STUN';
    case 'silence': return 'SILENCE';
    case 'stealth': return 'STEALTH';
    case 'counter': return 'COUNTER';
    case 'atk_down': return 'ATK-';
    case 'burn': return '灼燒';
  }
}

export type { PlayableGeneralId };
