import type { PlayableGeneralId } from './types';

export interface SynergyStatMod {
  hpPct?: number;
  atkPct?: number;
  spdFlat?: number;
  penFlat?: number;
  potFlat?: number;
  ctrFlat?: number;
  shieldFlat?: number;
}

export interface GeneralAffinityEntry {
  operatorId: string;
  tier: 'core' | 'support';
  title: string;
  desc: string;
  bonus: SynergyStatMod;
}

export interface OperatorBondDef {
  id: string;
  icon: string;
  name: string;
  members: [string, string];
  desc: string;
  bonus: SynergyStatMod;
}

export const GENERAL_AFFINITIES: Record<PlayableGeneralId, GeneralAffinityEntry[]> = {
  skyeye: [
    {
      operatorId: 'viper',
      tier: 'core',
      title: '高空火控校準',
      desc: '空權標記同步修正遠距彈道與穿甲彈芯',
      bonus: { atkPct: 0.1, penFlat: 0.06, spdFlat: 5 },
    },
    {
      operatorId: 'ghostband',
      tier: 'core',
      title: '衛星頻譜直連',
      desc: '即時共享偵察衛星頻寬，搶佔開場破隱先機',
      bonus: { spdFlat: 10, potFlat: 0.1, atkPct: 0.06 },
    },
    {
      operatorId: 'fogbell',
      tier: 'support',
      title: '低空火力掩護',
      desc: '無人機壓制走廊，強化突擊破門節奏',
      bonus: { atkPct: 0.06, spdFlat: 4 },
    },
    {
      operatorId: 'kestrel',
      tier: 'support',
      title: '空地無人機中繼',
      desc: '共用巡飛資料鏈，提升工兵支援機動力',
      bonus: { spdFlat: 6, hpPct: 0.06 },
    },
  ],
  shadownet: [
    {
      operatorId: 'mirage',
      tier: 'core',
      title: '黑市零日滲透',
      desc: '訊號情報局開放零日漏洞庫，強化破盾與沉默成功率',
      bonus: { atkPct: 0.1, potFlat: 0.12, spdFlat: 8 },
    },
    {
      operatorId: 'ghostband',
      tier: 'core',
      title: '全頻訊號攔截',
      desc: '截聽反制加持，強化先手壓制與護盾抗干擾',
      bonus: { spdFlat: 8, potFlat: 0.12, shieldFlat: 110 },
    },
    {
      operatorId: 'volt',
      tier: 'support',
      title: '靜默連鎖增幅',
      desc: '電戰靜默網擴大高壓連鎖閃電覆蓋率',
      bonus: { atkPct: 0.08, potFlat: 0.08 },
    },
    {
      operatorId: 'viper',
      tier: 'support',
      title: '暗網斬首座標',
      desc: '提供高價值目標加密座標，補強穿甲收割',
      bonus: { penFlat: 0.06, spdFlat: 5 },
    },
  ],
  ironclad: [
    {
      operatorId: 'anvil',
      tier: 'core',
      title: '鐵幕複合裝甲',
      desc: '重工裝甲指令全面強化防線壁壘與盾牌反擊',
      bonus: { hpPct: 0.14, shieldFlat: 200, ctrFlat: 0.08 },
    },
    {
      operatorId: 'cinder',
      tier: 'core',
      title: '鋁熱重砲聯動',
      desc: '配合飽和火箭洗地，放大熔甲穿防與火力輸出',
      bonus: { atkPct: 0.12, penFlat: 0.06, hpPct: 0.08 },
    },
    {
      operatorId: 'fogbell',
      tier: 'support',
      title: '裝甲破門陣列',
      desc: '獲得重裝掩護，提升近戰換血與反擊穩定度',
      bonus: { hpPct: 0.08, ctrFlat: 0.06, atkPct: 0.05 },
    },
    {
      operatorId: 'kestrel',
      tier: 'support',
      title: '前線搶修工兵',
      desc: '戰地補給車聯動支援，提高生存護盾上限',
      bonus: { hpPct: 0.1, shieldFlat: 130 },
    },
  ],
  redvolt: [
    {
      operatorId: 'volt',
      tier: 'core',
      title: '特斯拉超頻共振',
      desc: '電磁蜂群母網共振，大幅拉高電弧輸出與出手頻率',
      bonus: { atkPct: 0.12, spdFlat: 10, potFlat: 0.1 },
    },
    {
      operatorId: 'mirage',
      tier: 'core',
      title: '脈衝駭入同調',
      desc: 'EMP 脈衝同步放大信號劫持與破防效率',
      bonus: { spdFlat: 8, penFlat: 0.06, potFlat: 0.08 },
    },
    {
      operatorId: 'kestrel',
      tier: 'support',
      title: '蜂群無人機協控',
      desc: '將修復無人機納入蜂群頻道，加速全場輪轉',
      bonus: { spdFlat: 8, atkPct: 0.06 },
    },
    {
      operatorId: 'cinder',
      tier: 'support',
      title: '電火飽和壓制',
      desc: '配合蜂群洗場引燃鋁熱彈幕，擴大面傷壓制',
      bonus: { spdFlat: 6, atkPct: 0.08 },
    },
  ],
};

export const OPERATOR_BONDS: OperatorBondDef[] = [
  {
    id: 'bond_mark_sniper',
    icon: '🎯',
    name: '標記狙殺鏈',
    members: ['ghostband', 'viper'],
    desc: '雷達標記同步校正狙擊彈道，雙方攻擊與穿甲提升',
    bonus: { atkPct: 0.06, spdFlat: 4, penFlat: 0.04 },
  },
  {
    id: 'bond_shield_breach',
    icon: '⚔️',
    name: '盾矛破門組',
    members: ['anvil', 'fogbell'],
    desc: '重盾掩護突擊手推進，雙方血量、反擊與火力強化',
    bonus: { hpPct: 0.06, ctrFlat: 0.05, atkPct: 0.04 },
  },
  {
    id: 'bond_aegis_escort',
    icon: '🛡️',
    name: '雙重護航線',
    members: ['anvil', 'kestrel'],
    desc: '護盾防線結合戰地無人機搶修，開局獲得額外護盾',
    bonus: { hpPct: 0.08, shieldFlat: 150, spdFlat: 4 },
  },
  {
    id: 'bond_arc_blackout',
    icon: '⚡',
    name: '暗網過載組',
    members: ['volt', 'mirage'],
    desc: '電弧超頻與信號劫持交互增幅，強化干擾與速度',
    bonus: { spdFlat: 6, potFlat: 0.08, atkPct: 0.06 },
  },
  {
    id: 'bond_signal_arc',
    icon: '📡',
    name: '頻譜電弧網',
    members: ['ghostband', 'volt'],
    desc: '標記頻譜導引連鎖閃電精準跳躍',
    bonus: { potFlat: 0.08, spdFlat: 5, atkPct: 0.05 },
  },
  {
    id: 'bond_thermite_breach',
    icon: '🔥',
    name: '焦土破甲組',
    members: ['cinder', 'fogbell'],
    desc: '鋁熱灼燒配合閃光破門，大幅提升破甲收割火力',
    bonus: { atkPct: 0.08, penFlat: 0.05 },
  },
  {
    id: 'bond_shadow_thermite',
    icon: '🗡️',
    name: '剝盾熔甲組',
    members: ['mirage', 'cinder'],
    desc: '先剝除護盾再以高溫鋁熱溶蝕裝甲',
    bonus: { penFlat: 0.06, atkPct: 0.07, potFlat: 0.05 },
  },
  {
    id: 'bond_rapid_recon',
    icon: '🚁',
    name: '快反支援組',
    members: ['kestrel', 'viper'],
    desc: '無人機即時回傳彈道風偏並提供輕型護盾掩護',
    bonus: { spdFlat: 6, atkPct: 0.05, shieldFlat: 90 },
  },
];

export function getGeneralAffinity(
  generalId: PlayableGeneralId,
  operatorId: string,
): GeneralAffinityEntry | null {
  return GENERAL_AFFINITIES[generalId]?.find((e) => e.operatorId === operatorId) ?? null;
}

export function getBestGeneralsForOperator(
  operatorId: string,
): { generalId: PlayableGeneralId; entry: GeneralAffinityEntry }[] {
  const results: { generalId: PlayableGeneralId; entry: GeneralAffinityEntry }[] = [];
  for (const [gid, list] of Object.entries(GENERAL_AFFINITIES) as [PlayableGeneralId, GeneralAffinityEntry[]][]) {
    const found = list.find((e) => e.operatorId === operatorId);
    if (found) results.push({ generalId: gid, entry: found });
  }
  results.sort((a, b) => (a.entry.tier === b.entry.tier ? 0 : a.entry.tier === 'core' ? -1 : 1));
  return results;
}

export function getActiveOperatorBonds(squadIds: string[]): OperatorBondDef[] {
  const set = new Set(squadIds);
  return OPERATOR_BONDS.filter((b) => set.has(b.members[0]) && set.has(b.members[1]));
}

export function getOperatorBondsForUnit(
  operatorId: string,
  squadIds: string[],
): { bond: OperatorBondDef; partnerId: string; active: boolean }[] {
  const set = new Set(squadIds);
  const out: { bond: OperatorBondDef; partnerId: string; active: boolean }[] = [];
  for (const bond of OPERATOR_BONDS) {
    if (bond.members[0] === operatorId || bond.members[1] === operatorId) {
      const partnerId = bond.members[0] === operatorId ? bond.members[1] : bond.members[0];
      out.push({
        bond,
        partnerId,
        active: set.has(operatorId) && set.has(partnerId),
      });
    }
  }
  return out;
}

export function formatSynergyMod(mod: SynergyStatMod): string {
  const parts: string[] = [];
  if (mod.hpPct) parts.push(`HP+${Math.round(mod.hpPct * 100)}%`);
  if (mod.atkPct) parts.push(`ATK+${Math.round(mod.atkPct * 100)}%`);
  if (mod.spdFlat) parts.push(`SPD+${mod.spdFlat}`);
  if (mod.penFlat) parts.push(`穿甲+${Math.round(mod.penFlat * 100)}%`);
  if (mod.potFlat) parts.push(`干擾+${Math.round(mod.potFlat * 100)}%`);
  if (mod.ctrFlat) parts.push(`反擊+${Math.round(mod.ctrFlat * 100)}%`);
  if (mod.shieldFlat) parts.push(`護盾+${mod.shieldFlat}`);
  return parts.join(' · ');
}
