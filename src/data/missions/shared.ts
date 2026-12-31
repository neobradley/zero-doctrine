import type { SkillDef } from '../types';

export const enemyRifle: SkillDef = {
  id: 'e_rifle',
  name: '壓制射擊',
  shortDesc: '對單一目標射擊',
  cooldown: 0,
  target: 'enemy_single',
  powerMult: 0.92,
  isBasic: true,
  vfxStyle: 'enemy_heavy',
};

export const enemySuppress: SkillDef = {
  id: 'e_suppress',
  name: '破門壓制',
  shortDesc: '造成傷害並降攻',
  cooldown: 3,
  target: 'enemy_single',
  powerMult: 1.15,
  applyStatus: { type: 'atk_down', turns: 1 },
  vfxStyle: 'enemy_heavy',
};

export const enemyDroneShot: SkillDef = {
  id: 'e_drone',
  name: '雷射擾襲',
  shortDesc: '輕微傷害並偷取行動條',
  cooldown: 0,
  target: 'enemy_single',
  powerMult: 0.78,
  tmAdjust: -10,
  isBasic: true,
  vfxStyle: 'enemy_laser',
};

export const enemyJam: SkillDef = {
  id: 'e_jam',
  name: '電子遮蔽',
  shortDesc: '自我進入隱形',
  cooldown: 3,
  target: 'self',
  powerMult: 0,
  applyStatus: { type: 'stealth', turns: 1, targetSelf: true },
  vfxStyle: 'radar_pulse',
};

export const enemyHvtBurst: SkillDef = {
  id: 'e_hvt_burst',
  name: '加密信標砲火',
  shortDesc: '標記我方單位',
  cooldown: 2,
  target: 'enemy_single',
  powerMult: 1.18,
  applyStatus: { type: 'mark', turns: 2 },
  vfxStyle: 'enemy_laser',
};

export const enemyBossCleave: SkillDef = {
  id: 'e_boss_cleave',
  name: '重機砲掃射',
  shortDesc: '攻擊全體目標',
  cooldown: 2,
  target: 'enemy_all',
  powerMult: 0.92,
  vfxStyle: 'enemy_heavy',
};

export const enemyBossShield: SkillDef = {
  id: 'e_boss_shield',
  name: '鐵幕加固',
  shortDesc: '為全體賦予護盾',
  cooldown: 3,
  target: 'ally_all',
  powerMult: 0,
  applyStatus: { type: 'shield', turns: 2, value: 0.18, targetAllAllies: true },
  vfxStyle: 'phalanx_dome',
};

export const enemySwarmVolley: SkillDef = {
  id: 'e_swarm_volley',
  name: '蜂群齊射',
  shortDesc: '全體擾襲並壓制行動條',
  cooldown: 3,
  target: 'enemy_all',
  powerMult: 0.78,
  tmAdjust: -10,
  vfxStyle: 'enemy_laser',
};
