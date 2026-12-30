import type { ThreatProtocolDef } from './types';

export const THREAT_PROTOCOLS: ThreatProtocolDef[] = [
  {
    id: 'iron_curtain',
    riskLevel: 1,
    name: '反應裝甲',
    shortDesc: '敵軍全體開局獲得 +18% 護盾',
    xpMult: 0.2,
    creditMult: 0.25,
    intelMult: 0,
  },
  {
    id: 'emp_storm',
    riskLevel: 1,
    name: '電戰風暴',
    shortDesc: '敵方將軍充能 +25% 且敵軍速度 +10%',
    xpMult: 0.2,
    creditMult: 0,
    intelMult: 0.25,
  },
  {
    id: 'stealth_cell',
    riskLevel: 1,
    name: '全面匿蹤',
    shortDesc: '所有敵軍開局進入隱形 1 回合',
    xpMult: 0.25,
    creditMult: 0,
    intelMult: 0.25,
  },
  {
    id: 'blackout_roe',
    riskLevel: 2,
    name: '嚴苛交戰規則',
    shortDesc: '帶入彈藥庫存上限降至 30 且敵軍攻擊 +18%',
    xpMult: 0.35,
    creditMult: 0.4,
    intelMult: 0.35,
  },
  {
    id: 'overclocked_hostiles',
    riskLevel: 2,
    name: '過載菁英',
    shortDesc: '敵軍最大生命 +30% 且免疫首次減條',
    xpMult: 0.4,
    creditMult: 0.45,
    intelMult: 0.3,
  },
];

export const PROTOCOL_MAP: Record<string, ThreatProtocolDef> = Object.fromEntries(
  THREAT_PROTOCOLS.map((p) => [p.id, p]),
);

export function computeProtocolSummary(ids: string[]): {
  riskLevel: number;
  xpMult: number;
  creditMult: number;
  intelMult: number;
} {
  let riskLevel = 0;
  let xpAdd = 0;
  let credAdd = 0;
  let intelAdd = 0;
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const p = PROTOCOL_MAP[id];
    if (!p) continue;
    riskLevel += p.riskLevel;
    xpAdd += p.xpMult;
    credAdd += p.creditMult;
    intelAdd += p.intelMult;
  }
  return {
    riskLevel,
    xpMult: 1 + xpAdd,
    creditMult: 1 + credAdd,
    intelMult: 1 + intelAdd,
  };
}
