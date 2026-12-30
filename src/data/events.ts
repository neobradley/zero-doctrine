import type { BlackSwanEventDef } from './types';

export const BLACK_SWAN_EVENTS: BlackSwanEventDef[] = [
  {
    id: 'pandemic_lockdown',
    title: '大流行與港口封控',
    realInspiration: 'COVID-19 供應鏈衝擊',
    shortEffect: '高階彈藥消耗 ×1.3 · 晶片升級費 +15%',
    stockpileCostMult: 1.3,
    creditRewardMult: 1.0,
    chipCostMult: 1.15,
    narrative: '區域港口實施臨時檢疫與減班，精實庫存補貨變慢，高階支援火力更需精打細算。',
  },
  {
    id: 'strait_oil_shock',
    title: '海峽封鎖／油價暴漲',
    realInspiration: '紅海與波斯灣咽喉危機',
    shortEffect: '軍費獎勵 +25% · 高階彈藥消耗 ×1.15',
    stockpileCostMult: 1.15,
    creditRewardMult: 1.25,
    chipCostMult: 1.0,
    narrative: '航運繞道推高保費與能源價格，護航與攔截任務緊急預算提高，但消耗戰成本同步上升。',
  },
  {
    id: 'subsea_cable_jam',
    title: '海底電纜與 GNSS 干擾',
    realInspiration: '波羅的海斷纜與現代電戰',
    shortEffect: '敵方偵察機開場隱形 · 情報收益提升',
    stockpileCostMult: 1.0,
    creditRewardMult: 1.1,
    enemiesStartStealthBonus: true,
    chipCostMult: 1.0,
    narrative: '衛星導航與跨海通訊遭強烈干擾，戰場迷霧擴大，偵察與破隱技能價值倍增。',
  },
  {
    id: 'silicon_quarantine',
    title: '灰色檢疫與晶片限運',
    realInspiration: '台海隔離與矽盾雙面刃',
    shortEffect: '軍費 +15% · 晶片升級費 +20%',
    stockpileCostMult: 1.1,
    creditRewardMult: 1.15,
    chipCostMult: 1.2,
    narrative: '航道例行安檢延長至 72 小時，全球先進晶片流通放緩，迫使雙方更重視既有小隊戰術晶片配置。',
  },
];

export const EVENT_MAP: Record<string, BlackSwanEventDef> = Object.fromEntries(
  BLACK_SWAN_EVENTS.map((e) => [e.id, e]),
);
