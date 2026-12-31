import type { MissionDef } from './types';
import { APEX_MISSIONS } from './missions/apex';
import { CHAPTER_1_MISSIONS } from './missions/chapter1';
import { CHAPTER_2_MISSIONS } from './missions/chapter2';
import { CHAPTER_3_MISSIONS } from './missions/chapter3';
import { CHAPTER_4_MISSIONS } from './missions/chapter4';
import { ENDLESS_MISSION } from './missions/endless';

export { APEX_MISSIONS, ENDLESS_MISSION };
export { enemySwarmVolley } from './missions/shared';

export interface ChapterMeta {
  id: 1 | 2 | 3 | 4;
  title: string;
  subtitle: string;
}

export const CHAPTERS: ChapterMeta[] = [
  {
    id: 1,
    title: '第一章｜海峽迷霧（Operation: Strait Fog）',
    subtitle: '建議 LV.1–6 · 3D 4v4 掩體交戰、HVT 破隱、限時撤離與鐵幕 Boss 戰',
  },
  {
    id: 2,
    title: '第二章｜暗網斷流（Operation: Dark Grid）',
    subtitle: '建議 LV.7–10 · 情報終端上傳、資產奪還護送與 GEN. REDVOLT 電戰蜂群',
  },
  {
    id: 3,
    title: '第三章｜矽盾裂變（Operation: Silicon Rift）',
    subtitle: '建議 LV.11–18 · 軌道封鎖、馬六甲突圍與雙將軍聯演決戰',
  },
  {
    id: 4,
    title: '第四章｜灰色海峽（Operation: Gray Corridor）',
    subtitle: '建議 LV.19–25 · 常態檢疫突圍、南洋暗影斬首、走廊憲章仲裁與雙軌終局決戰',
  },
];

export const MISSIONS: MissionDef[] = [
  ...CHAPTER_1_MISSIONS,
  ...CHAPTER_2_MISSIONS,
  ...CHAPTER_3_MISSIONS,
  ...CHAPTER_4_MISSIONS,
];

export const MISSION_MAP: Record<string, MissionDef> = {
  ...Object.fromEntries(MISSIONS.map((m) => [m.id, m])),
  ...Object.fromEntries(APEX_MISSIONS.map((m) => [m.id, m])),
  [ENDLESS_MISSION.id]: ENDLESS_MISSION,
};
