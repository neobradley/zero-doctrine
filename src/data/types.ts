export type FactionId = 'coalition' | 'pact' | 'shadow' | 'corridor';

export type GeneralId = 'skyeye' | 'shadownet' | 'ironclad' | 'redvolt';

export type PlayableGeneralId = 'skyeye' | 'shadownet' | 'redvolt' | 'ironclad';

export type BattleMode = 'auto' | 'semi' | 'manual';

export type BattleSpeed = 1 | 2 | 4;

export type MissionType = 'hvt' | 'extraction' | 'boss' | 'uplink' | 'recovery' | 'endless';

export type SceneMood = 'dusk' | 'fog' | 'night' | 'storm';

export type StatusEffectType =
  | 'shield'
  | 'mark'
  | 'blind'
  | 'stun'
  | 'silence'
  | 'stealth'
  | 'counter'
  | 'atk_down'
  | 'burn';

export type ChipSlotType = 'spd' | 'pen' | 'shd';

export type ModelStyle =
  | 'nvg'
  | 'intel'
  | 'shield'
  | 'sniper'
  | 'drone'
  | 'stealth'
  | 'arc'
  | 'pyro'
  | 'enemy_trooper'
  | 'enemy_drone'
  | 'enemy_hvt'
  | 'enemy_boss';

export type AttackVfxStyle =
  | 'burst_carbine'
  | 'flashbang'
  | 'radar_pulse'
  | 'shield_slam'
  | 'phalanx_dome'
  | 'rail_sniper'
  | 'cyber_slash'
  | 'repair_beam'
  | 'arc_lightning'
  | 'thermite_mortar'
  | 'enemy_laser'
  | 'enemy_heavy';

export type SkillTargetType =
  | 'enemy_single'
  | 'enemy_all'
  | 'ally_single'
  | 'ally_all'
  | 'self';

export type ActiveTab = 'campaign' | 'general' | 'roster' | 'intel';

export interface StatusEffect {
  type: StatusEffectType;
  turns: number;
  value?: number;
}

export interface ChipItem {
  id: string;
  slot: ChipSlotType;
  name: string;
  rarity: 'common' | 'rare' | 'elite' | 'mythic';
  enhanceLevel?: number; // 0..5
  spdBonus?: number;
  penBonus?: number;
  potBonus?: number;
  hpBonus?: number;
  atkBonus?: number;
  counterChance?: number;
  shieldBonus?: number;
}

export interface SkillDef {
  id: string;
  name: string;
  shortDesc: string;
  cooldown: number;
  target: SkillTargetType;
  powerMult: number;
  armorIgnore?: number;
  applyStatus?: { type: StatusEffectType; turns: number; value?: number; targetSelf?: boolean; targetAllAllies?: boolean };
  tmAdjust?: number; // -100..100
  stripShield?: boolean;
  revealStealth?: boolean;
  healRatio?: number;
  isBasic?: boolean;
  vfxStyle?: AttackVfxStyle;
}

export interface ThreatProtocolDef {
  id: string;
  riskLevel: 1 | 2;
  name: string;
  shortDesc: string;
  xpMult: number;
  creditMult: number;
  intelMult: number;
}

export interface UnitStats {
  hp: number;
  atk: number;
  def: number;
  spd: number;
  pen: number; // 0..0.8
  pot: number; // 0..1.0
  counterChance: number; // 0..0.6
  openingShield?: number;
}

export interface OperatorDef {
  id: string;
  callsign: string;
  name: string;
  originFlavor: string;
  faction: FactionId;
  role: string;
  roleShort: string;
  modelStyle: ModelStyle;
  accentHex: string;
  unlockedByDefault: boolean;
  unlockOnMissionId?: string;
  recruitCostCredits?: number;
  recruitMinHedging?: number;
  passiveName: string;
  passiveDesc: string;
  baseStats: UnitStats;
  skills: [SkillDef, SkillDef];
  recommendedChips: [ChipSlotType, ChipSlotType];
  bio: string;
}

export interface GeneralPowerDef {
  id: string;
  tier: 1 | 3 | 5;
  label: string;
  name: string;
  shortDesc: string;
  energyCost: number;
  stockpileCost: number;
  vfxType: 'recon' | 'a10' | 'carpet' | 'false_intel' | 'blackout' | 'ghost_drop' | 'supply_drop' | 'concussion' | 'rocket_barrage' | 'overclock' | 'emp_pulse' | 'drone_swarm';
}

export interface GeneralDef {
  id: GeneralId;
  callsign: string;
  title: string;
  faction: FactionId;
  playable: boolean;
  accentHex: string;
  doctrineName: string;
  doctrineDesc: string;
  powers: [GeneralPowerDef, GeneralPowerDef, GeneralPowerDef];
  synergyFaction: FactionId;
}

export interface EnemyUnitTemplate {
  id: string;
  name: string;
  role: string;
  modelStyle: ModelStyle;
  stats: UnitStats;
  skills: [SkillDef, SkillDef];
  isHvt?: boolean;
  isBoss?: boolean;
  isJammer?: boolean;
  isCarrier?: boolean;
  startsStealthed?: boolean;
  slotIndex: number; // 0..3
}

export interface DiplomaticOption {
  id: string;
  label: string;
  desc: string;
  hedgingDelta: number;
  mandateDelta: number;
  stockpileDelta: number;
  xpBonus: number;
  creditsBonus: number;
  unlockOperatorId?: string;
  grantChip?: ChipItem;
  intelLogId: string;
}

export interface DiplomaticDilemmaDef {
  id: string;
  title: string;
  subtitle: string;
  options: [DiplomaticOption, DiplomaticOption];
}

export interface MissionDef {
  id: string;
  chapter: 1 | 2 | 3 | 4 | 'apex';
  recommendedLevel?: number;
  code: string;
  title: string;
  subtitle: string;
  type: MissionType;
  mood: SceneMood;
  enemyGeneralId: GeneralId;
  enemyFaction: FactionId;
  briefingLines: string[];
  objectiveText: string;
  extractionSeconds?: number;
  reinforcementAtRemaining?: number;
  uplinkRatePerSec?: number;
  recoveryEscortSeconds?: number;
  enemies: EnemyUnitTemplate[];
  reinforcements?: EnemyUnitTemplate[];
  rewards: {
    xp: number;
    credits: number;
    intel: number;
    dropChip?: ChipItem;
    intelLogId: string;
  };
  mandateOnWin: number;
  mandateOnLoss: number;
  hedgingOnWin: number;
  dilemma?: DiplomaticDilemmaDef;
}

export interface BlackSwanEventDef {
  id: string;
  title: string;
  realInspiration: string;
  shortEffect: string;
  stockpileCostMult: number;
  creditRewardMult: number;
  enemiesStartStealthBonus?: boolean;
  chipCostMult: number;
  narrative: string;
}

export interface IntelLogDef {
  id: string;
  code: string;
  title: string;
  category: 'operation' | 'faction' | 'corridor' | 'event';
  body: string;
}

export interface OperatorProgress {
  unlocked: boolean;
  level: number;
  xp: number;
  stars: number;
  chips: [string | null, string | null, string | null];
}

export interface SaveDataV1 {
  version: 1;
  resources: {
    xpPool: number;
    credits: number;
    intel: number;
    coalitionMandate: number;
    precisionStockpile: number;
    corridorHedging: number;
  };
  selectedGeneralId: PlayableGeneralId;
  activeSquadIds: string[];
  activeEventId: string;
  operators: Record<string, OperatorProgress>;
  chipInventory: ChipItem[];
  campaign: {
    clearedStars: Record<string, number>;
    choicesMade: Record<string, string>;
    unlockedIntelLogs: string[];
    missionsPlayed: number;
    bestEndlessWave: number;
    bestMissionThreat: Record<string, number>;
    selectedProtocols: string[];
  };
  settings: {
    battleMode: BattleMode;
    speed: BattleSpeed;
    muted: boolean;
    cutInEnabled?: boolean;
  };
}

export interface BattleUnitState {
  uid: string;
  defId: string;
  name: string;
  role: string;
  team: 'ally' | 'enemy';
  slotIndex: number;
  modelStyle: ModelStyle;
  accentHex: string;
  maxHp: number;
  hp: number;
  shield: number;
  atk: number;
  def: number;
  spd: number;
  pen: number;
  pot: number;
  counterChance: number;
  tm: number; // 0..100
  cooldowns: [number, number];
  skills: [SkillDef, SkillDef];
  statuses: StatusEffect[];
  alive: boolean;
  isHvt: boolean;
  isBoss: boolean;
  isJammer: boolean;
  isCarrier: boolean;
  carryingAsset: boolean;
  hitFlash: number;
  recoil: number;
  attackAnim: number;
  attackKind: 'none' | 'lunge' | 'kick' | 'cast';
  tmImmuneUsed?: boolean;
}

export type BattleEventType =
  | 'fire'
  | 'damage'
  | 'heal'
  | 'status'
  | 'unit_down'
  | 'general_power'
  | 'reinforcement'
  | 'objective_phase'
  | 'roe_tighten'
  | 'battle_end';

export interface BattleEvent {
  type: BattleEventType;
  actorUid?: string;
  actorDefId?: string;
  targetUid?: string;
  secondaryTargetUid?: string;
  team?: 'ally' | 'enemy';
  value?: number;
  isCrit?: boolean;
  label?: string;
  powerId?: string;
  generalId?: GeneralId;
  powerTier?: 1 | 3 | 5;
  accentHex?: string;
  vfxType?: GeneralPowerDef['vfxType'];
  vfxStyle?: AttackVfxStyle;
  skillName?: string;
  isSpecial?: boolean;
  isCounter?: boolean;
  won?: boolean;
}
