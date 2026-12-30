import { INTEL_LOGS } from '../data/chips';
import type { SaveStore } from '../store/saveStore';

const FACTION_SUMMARY = [
  {
    code: 'FACTION 01',
    name: '聯邦空海盟約',
    accent: 'var(--cyan)',
    desc: '優勢：情報穿透、精準斬首與金融/能源封鎖。\n軟肋：高階彈藥耗竭極慢補貨、民意授權與 ROE 時間限制。',
  },
  {
    code: 'FACTION 02',
    name: '歐亞重工公約',
    accent: 'var(--crimson)',
    desc: '優勢：地下分散產能、飽和火力、台海式「灰色檢疫隔離」。\n軟肋：戰時經濟過熱反噬、同盟互信赤字與矽盾雙面刃。',
  },
  {
    code: 'FACTION 03',
    name: '全球暗影陣線',
    accent: 'var(--emerald)',
    desc: '優勢：廉價無人機／航道脅迫以小博大、戰場拾荒與滲透。\n軟肋：能源封鎖斷電、黑市供應鏈投毒與缺乏正面防空。',
  },
  {
    code: 'CORRIDOR 04',
    name: '印太搖擺走廊',
    accent: 'var(--amber)',
    desc: '東盟×南亞多邊避險勢力：拉攏合作享減費與顧問支援；強逼選邊或誤傷港區會觸發反彈封鎖補給。',
  },
];

export function renderIntelView(container: HTMLElement, store: SaveStore): void {
  const unlocked = new Set(store.data.campaign.unlockedIntelLogs);

  const factionsHtml = FACTION_SUMMARY.map(
    (f) => `
      <article class="intel-card">
        <div class="intel-code" style="color:${f.accent}">${f.code}</div>
        <h3 class="intel-title">${f.name}</h3>
        <p class="intel-body" style="white-space:pre-line">${f.desc}</p>
      </article>
    `,
  ).join('');

  const logsHtml = INTEL_LOGS.map((log) => {
    const isOpen = unlocked.has(log.id);
    return `
      <article class="intel-card" style="${isOpen ? '' : 'opacity:0.45'}">
        <div class="intel-code">${log.code} · ${isOpen ? '已解密' : '機密鎖定'}</div>
        <h3 class="intel-title">${isOpen ? log.title : '██████████'}</h3>
        <p class="intel-body">${isOpen ? log.body : '完成對應戰役任務或做出外交抉擇後即可解密此份檔案。'}</p>
      </article>
    `;
  }).join('');

  container.innerHTML = `
    <div class="intel-wrap">
      <div class="section-header">
        <div>
          <h2 class="section-title">三極體制與印太搖擺走廊圖鑑</h2>
          <span class="section-sub">反映 2020–2026 現代戰爭、供應鏈與多邊避險現實</span>
        </div>
      </div>
      <section class="faction-grid">${factionsHtml}</section>

      <div class="section-header" style="margin-top:6px">
        <div>
          <h2 class="section-title">已解密行動檔案（${unlocked.size} / ${INTEL_LOGS.length}）</h2>
        </div>
      </div>
      <section class="faction-grid">${logsHtml}</section>
    </div>
  `;
}
