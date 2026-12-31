import { EVENT_MAP } from '../data/events';
import { APEX_MISSIONS, CHAPTERS, ENDLESS_MISSION, MISSIONS } from '../data/missions';
import { THREAT_PROTOCOLS, computeProtocolSummary } from '../data/protocols';
import type { MissionDef } from '../data/types';
import type { SaveStore } from '../store/saveStore';

export type CampaignTab = 1 | 2 | 3 | 4 | 'apex' | 'endless';

export interface CampaignCallbacks {
  onSelectChapter(chapter: CampaignTab): void;
  onLaunchMission(mission: MissionDef): void;
  onSimMission(missionId: string): void;
  onToggleProtocol(protocolId: string): void;
  onClearProtocols(): void;
  onResetSave(): void;
}

function getMissionTypeLabel(type: MissionDef['type']): string {
  switch (type) {
    case 'hvt':
      return 'HVT 斬首';
    case 'extraction':
      return '90 秒限時撤離';
    case 'uplink':
      return '情報終端上傳';
    case 'recovery':
      return '資產奪還護送';
    case 'endless':
      return '波次生存';
    default:
      return 'Boss 將軍挑戰';
  }
}

export function renderCampaignView(
  container: HTMLElement,
  store: SaveStore,
  activeChapter: CampaignTab,
  cb: CampaignCallbacks,
): void {
  const { resources, campaign, activeEventId } = store.data;
  const eventDef = EVENT_MAP[activeEventId];
  const hedgingPct = ((resources.corridorHedging + 100) / 200) * 100;
  const hedgingLabel =
    resources.corridorHedging >= 25
      ? '親聯邦協力（減費 + 充能加快）'
      : resources.corridorHedging <= -25
        ? '避險反彈（補給費上漲）'
        : '中立避險（雙向開放）';

  const ch2Unlocked = (campaign.clearedStars.m1_3 ?? 0) > 0;
  const ch3Unlocked = (campaign.clearedStars.m2_3 ?? 0) > 0 || store.getHighestOperatorLevel() >= 10;
  const ch4Unlocked = (campaign.clearedStars.m3_3 ?? 0) > 0 || store.getHighestOperatorLevel() >= 18;
  const apexUnlocked = ch3Unlocked;
  const protoSummary = computeProtocolSummary(campaign.selectedProtocols);
  const selectedSet = new Set(campaign.selectedProtocols);

  const squadLevels = store.data.activeSquadIds
    .map((id) => store.data.operators[id]?.level ?? 1);
  const squadAvgLevel = squadLevels.length
    ? Math.round(squadLevels.reduce((sum, l) => sum + l, 0) / squadLevels.length)
    : 1;

  const chapterTabsHtml = [
    ...CHAPTERS.map((ch) => {
      const locked =
        (ch.id === 2 && !ch2Unlocked) ||
        (ch.id === 3 && !ch3Unlocked) ||
        (ch.id === 4 && !ch4Unlocked);
      const shortTitle =
        ch.id === 1
          ? 'Ch1 海峽迷霧'
          : ch.id === 2
            ? 'Ch2 暗網斷流'
            : ch.id === 3
              ? 'Ch3 矽盾裂變'
              : 'Ch4 灰色海峽';
      const lockText = ch.id === 2 ? '通關 1-3' : ch.id === 3 ? '2-3/LV.10' : '3-3/LV.18';
      return `
        <button
          class="chapter-tab ${ch.id === activeChapter ? 'active' : ''}"
          data-chapter="${ch.id}"
        >
          <span>${shortTitle}</span>
          ${locked ? `<span class="chapter-lock">${lockText}</span>` : ''}
        </button>
      `;
    }),
    `
      <button
        class="chapter-tab apex-tab ${activeChapter === 'apex' ? 'active' : ''}"
        data-chapter="apex"
      >
        <span>終局突襲 Apex</span>
        ${!apexUnlocked ? '<span class="chapter-lock">2-3/LV.10</span>' : '<span class="chapter-lock apex">傳說晶片</span>'}
      </button>
    `,
    `
      <button
        class="chapter-tab endless-tab ${activeChapter === 'endless' ? 'active' : ''}"
        data-chapter="endless"
      >
        <span>無盡演習 EX-∞</span>
        ${campaign.bestEndlessWave > 0 ? `<span class="chapter-lock wave">W${campaign.bestEndlessWave}</span>` : ''}
      </button>
    `,
  ].join('');

  const protocolHtml = `
    <section class="protocol-bar" aria-label="高危作戰協議">
      <div class="protocol-head">
        <div>
          <strong>高危作戰協議</strong>
          <span class="protocol-risk ${protoSummary.riskLevel > 0 ? 'active' : ''}">危級 Lv.${protoSummary.riskLevel}</span>
          <span class="protocol-bonus">
            獎勵加成：XP +${Math.round((protoSummary.xpMult - 1) * 100)}% · CR +${Math.round((protoSummary.creditMult - 1) * 100)}% · 情報 +${Math.round((protoSummary.intelMult - 1) * 100)}%
          </span>
        </div>
        ${
          campaign.selectedProtocols.length > 0
            ? '<button type="button" class="chip-close-btn" id="btn-clear-protocols">清除</button>'
            : ''
        }
      </div>
      <div class="protocol-pills">
        ${THREAT_PROTOCOLS.map((p) => {
          const active = selectedSet.has(p.id);
          return `
            <button type="button" class="protocol-pill ${active ? 'active' : ''}" data-protocol="${p.id}">
              <span class="proto-lv">+${p.riskLevel}</span>
              <strong>${p.name}</strong>
              <span class="proto-desc">${p.shortDesc}</span>
            </button>
          `;
        }).join('')}
      </div>
    </section>
  `;

  const renderMissionCard = (m: MissionDef, unlocked: boolean, lockLabel: string) => {
    const stars = campaign.clearedStars[m.id] ?? 0;
    const starText = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    const bestThreat = campaign.bestMissionThreat[m.id] ?? 0;
    const recLvl = m.recommendedLevel ?? 1;
    const recOk = squadAvgLevel >= recLvl;
    const dropRarity = m.rewards.dropChip?.rarity;
    const dropBadge =
      dropRarity === 'mythic'
        ? '<span class="drop-pill mythic">傳說晶片</span>'
        : dropRarity === 'elite'
          ? '<span class="drop-pill elite">精英晶片</span>'
          : '';
    return `
      <article class="mission-card ${unlocked ? '' : 'locked'} ${m.chapter === 'apex' ? 'apex-card' : ''}">
        <div class="mission-top">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <span class="mission-code">${m.code}</span>
            <span class="rec-lvl-pill ${recOk ? 'ok' : 'warn'}">建議 LV.${recLvl}</span>
            ${dropBadge}
          </div>
          <div style="display:flex;align-items:center;gap:6px">
            ${bestThreat > 0 ? `<span class="threat-record-pill">危級 Lv.${bestThreat}</span>` : ''}
            <span class="mission-stars">${starText}</span>
          </div>
        </div>
        <div>
          <h3 class="mission-title">${m.title}</h3>
          <div class="mission-type">${getMissionTypeLabel(m.type)} · ${m.objectiveText}</div>
        </div>
        <p class="mission-brief">${m.briefingLines[0]}</p>
        <div class="mission-rewards">
          <span>XP +${Math.round(m.rewards.xp * protoSummary.xpMult)}</span>
          <span>CR +${Math.round(m.rewards.credits * protoSummary.creditMult)}</span>
          <span>INTEL +${Math.round(m.rewards.intel * protoSummary.intelMult)}</span>
        </div>
        <div class="mission-actions">
          <button
            class="btn-primary"
            data-launch="${m.id}"
            ${unlocked ? '' : 'disabled'}
          >${unlocked ? '出擊（2-3 分）' : lockLabel}</button>
          ${
            stars >= 3
              ? `<button class="btn-secondary" data-sim="${m.id}">SIM 3X</button>`
              : ''
          }
        </div>
      </article>
    `;
  };

  let contentHtml = '';
  if (activeChapter === 'endless') {
    contentHtml = `
      <div class="section-header">
        <div>
          <h2 class="section-title">無盡演習｜海峽防衛戰（EX-∞）</h2>
          <span class="section-sub">挑戰敵軍波次極限、收集戰術空投與首通精英晶片</span>
        </div>
        <button class="btn-ghost" id="btn-reset-save">重置存檔</button>
      </div>

      <section class="endless-hero-card">
        <div class="endless-stats-row">
          <div class="endless-stat">
            <span>最高突破波次</span>
            <strong>Wave ${campaign.bestEndlessWave}</strong>
          </div>
          <div class="endless-stat">
            <span>目前危級加成</span>
            <strong>XP ×${protoSummary.xpMult.toFixed(2)}</strong>
          </div>
          <div class="endless-stat">
            <span>首通里程碑晶片</span>
            <strong>W3 / W6 精英核</strong>
          </div>
        </div>
        <ul class="endless-rules">
          <li>每清完一波自動回復 18% 生命、補充 +20% 指揮能量，並空投隨機戰術增益（ATK / 護盾 / 彈藥 / SPD）。</li>
          <li>每逢第 3、6、9…波將出現菁英 Boss 率領強化編隊。</li>
          <li>通關第 1 波後隨時可點擊上方 <strong>「安全撤離結算」</strong> 帶走全數 XP、軍費與情報！</li>
        </ul>
        <div class="endless-actions">
          <button class="btn-primary endless-launch-btn" data-launch="${ENDLESS_MISSION.id}">
            啟動無盡演習${protoSummary.riskLevel > 0 ? `（危級 Lv.${protoSummary.riskLevel}）` : ''}
          </button>
        </div>
      </section>
    `;
  } else if (activeChapter === 'apex') {
    const missionsHtml = APEX_MISSIONS.map((m) =>
      renderMissionCard(m, apexUnlocked, '需通關 2-3 或 LV.10'),
    ).join('');
    contentHtml = `
      <div class="section-header">
        <div>
          <h2 class="section-title">終局突襲｜Apex Boss Raids（LV.16–30）</h2>
          <span class="section-sub">首通必掉金色「傳說（Mythic）」晶片 · 我方先發均等 LV.${squadAvgLevel}</span>
        </div>
        <button class="btn-ghost" id="btn-reset-save">重置存檔</button>
      </div>
      <section class="mission-grid">
        ${missionsHtml}
      </section>
    `;
  } else {
    const chapterMeta = CHAPTERS.find((c) => c.id === activeChapter) ?? CHAPTERS[0];
    const visibleMissions = MISSIONS.filter((m) => m.chapter === activeChapter);
    const missionsHtml = visibleMissions.map((m) => {
      const globalIdx = MISSIONS.findIndex((x) => x.id === m.id);
      const prevCleared =
        globalIdx === 0 ||
        (m.id === 'm3_1' && ch3Unlocked) ||
        (m.id === 'm4_1' && ch4Unlocked) ||
        (campaign.clearedStars[MISSIONS[globalIdx - 1].id] ?? 0) > 0;
      const lockLabel =
        m.id === 'm3_1'
          ? '需通關 2-3 或 LV.10'
          : m.id === 'm4_1'
            ? '需通關 3-3 或 LV.18'
            : '需先通關前役';
      return renderMissionCard(m, prevCleared, lockLabel);
    }).join('');

    contentHtml = `
      <div class="section-header">
        <div>
          <h2 class="section-title">${chapterMeta.title}</h2>
          <span class="section-sub">${chapterMeta.subtitle} · 先發均等 LV.${squadAvgLevel}</span>
        </div>
        <button class="btn-ghost" id="btn-reset-save">重置存檔</button>
      </div>
      <section class="mission-grid">
        ${missionsHtml}
      </section>
    `;
  }

  container.innerHTML = `
    <div class="campaign-wrap">
      <section class="macro-panel" aria-label="體制計量與世界事件">
        <div class="macro-meter-grid">
          <div class="meter-block">
            <div class="meter-head">
              <span class="meter-title">聯邦授權 / 民意</span>
              <span class="meter-value">${resources.coalitionMandate}%</span>
            </div>
            <div class="meter-track">
              <div class="meter-fill ${resources.coalitionMandate < 40 ? 'crimson' : 'cyan'}" style="width:${resources.coalitionMandate}%"></div>
            </div>
          </div>

          <div class="meter-block">
            <div class="meter-head">
              <span class="meter-title">高階彈藥庫存（大招消耗）</span>
              <span class="meter-value">${resources.precisionStockpile}%</span>
            </div>
            <div class="meter-track">
              <div class="meter-fill ${resources.precisionStockpile < 25 ? 'crimson' : 'amber'}" style="width:${resources.precisionStockpile}%"></div>
            </div>
          </div>

          <div class="meter-block">
            <div class="meter-head">
              <span class="meter-title">印太搖擺走廊 · ${hedgingLabel}</span>
              <span class="meter-value">${resources.corridorHedging > 0 ? '+' : ''}${resources.corridorHedging}</span>
            </div>
            <div class="hedging-track">
              <div class="hedging-marker" style="left:${hedgingPct}%"></div>
            </div>
            <div class="hedging-labels">
              <span>反彈 (-100)</span>
              <span>中立 (0)</span>
              <span>協力 (+100)</span>
            </div>
          </div>
        </div>

        ${
          eventDef
            ? `<div class="event-banner">
                <div class="event-tag">全球黑天鵝事件：${eventDef.title}（${eventDef.realInspiration}）</div>
                <div class="event-desc">${eventDef.shortEffect} — ${eventDef.narrative}</div>
              </div>`
            : ''
        }
      </section>

      <div class="chapter-tabs" role="tablist" aria-label="戰役章節">
        ${chapterTabsHtml}
      </div>

      ${protocolHtml}
      ${contentHtml}
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>('[data-chapter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const raw = btn.dataset.chapter;
      if (raw === 'endless') cb.onSelectChapter('endless');
      else if (raw === 'apex') cb.onSelectChapter('apex');
      else cb.onSelectChapter(Number(raw) as 1 | 2 | 3 | 4);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-protocol]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.protocol) cb.onToggleProtocol(btn.dataset.protocol);
    });
  });

  container.querySelector('#btn-clear-protocols')?.addEventListener('click', () => {
    cb.onClearProtocols();
  });

  container.querySelectorAll<HTMLButtonElement>('[data-launch]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.launch;
      if (id === ENDLESS_MISSION.id) {
        cb.onLaunchMission(ENDLESS_MISSION);
        return;
      }
      const m = MISSIONS.find((x) => x.id === id) ?? APEX_MISSIONS.find((x) => x.id === id);
      if (m) cb.onLaunchMission(m);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-sim]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.sim) cb.onSimMission(btn.dataset.sim);
    });
  });

  container.querySelector<HTMLButtonElement>('#btn-reset-save')?.addEventListener('click', () => {
    cb.onResetSave();
  });
}
