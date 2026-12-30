import { GENERALS } from '../data/generals';
import { MISSIONS } from '../data/missions';
import { OPERATOR_MAP } from '../data/operators';
import type { BattleEvent, BattleMode, BattleSpeed, DiplomaticOption } from '../data/types';
import { statusLabel } from '../sim/battleEngine';
import type { BattleEngine, BattleResult } from '../sim/battleEngine';
import type { SquadGrowthEntry } from '../store/saveStore';
import type { ProjectedUnitPos } from '../render/sceneManager';
import { renderGeneralEmblemSvg, renderOperatorPortraitSvg } from './portraits';

export interface BattleHudCallbacks {
  onModeChange(mode: BattleMode): void;
  onSpeedChange(speed: BattleSpeed): void;
  onToggleMute(): void;
  onToggleCutIn(): void;
  onRetreat(): void;
  onExtractEndless(): void;
  onUsePower(powerId: string): void;
  onManualSkill(skillIdx: 0 | 1): void;
  onNextMission(): void;
  onReplayMission(): void;
  onReturnCampaign(): void;
  onGoRoster(): void;
  onChooseDilemma(dilemmaId: string, opt: DiplomaticOption): void;
}

const POWER_SHORT_LABELS: Record<string, string> = {
  recon: '衛星掃描',
  a10: 'A-10',
  carpet: '聯合轟炸',
  false_intel: '假情報',
  blackout: '駭客靜默',
  ghost_drop: '幽靈空降',
  supply_drop: '裝甲補給',
  concussion: '震撼彈幕',
  rocket_barrage: '多管火箭',
  overclock: '磁暴超頻',
  emp_pulse: 'EMP 癱瘓',
  drone_swarm: '蜂群洗場',
};

const POWER_TAGLINES: Record<string, string> = {
  recon: '全域掃描 · 破隱標記鎖定',
  a10: '空中火力支援 · 走廊重砲壓制',
  carpet: '精準聯合打擊 · 全場破盾爆轟',
  false_intel: '認知戰干擾 · 亂流減攻阻斷',
  blackout: '全域電戰斷網 · 訊號靜默封鎖',
  ghost_drop: '高空滲透空降 · 無視護盾斬首',
  supply_drop: '舉國後勤空投 · 裝甲修復補盾',
  concussion: '重砲震撼彈幕 · 壓制敵軍陣線',
  rocket_barrage: '飽和火箭齊射 · 焦土灼燒洗地',
  overclock: '頻率磁暴超頻 · 全隊淨化加速',
  emp_pulse: '電磁脈衝癱瘓 · 剝盾強制靜默',
  drone_swarm: '廉價蜂群傾巢 · 飽和致盲打擊',
};

export class BattleHud {
  private root: HTMLElement;
  private plateLayer: HTMLDivElement;
  private cutInLayer: HTMLDivElement;
  private timerEl: HTMLElement | null = null;
  private objEl: HTMLElement | null = null;
  private extractBtnEl: HTMLButtonElement | null = null;
  private energyValEl: HTMLElement | null = null;
  private energyFillEl: HTMLElement | null = null;
  private stockValEl: HTMLElement | null = null;
  private squadCardEls = new Map<string, HTMLElement>();
  private plateEls = new Map<string, HTMLElement>();
  private powerBtnEls = new Map<string, HTMLButtonElement>();
  private manualWrapEl: HTMLElement | null = null;
  private toastEl: HTMLElement | null = null;
  private toastTimer = 0;

  private lastManualKey = '';
  private cb: BattleHudCallbacks;
  private muted: boolean;
  private cutInEnabled: boolean;
  private generalCutInUntil = 0;
  private lastOpCutInAt = 0;

  constructor(container: HTMLElement, muted: boolean, cutInEnabled: boolean, cb: BattleHudCallbacks) {
    this.root = container;
    this.muted = muted;
    this.cutInEnabled = cutInEnabled;
    this.cb = cb;
    this.plateLayer = document.createElement('div');
    this.plateLayer.className = 'unit-plates-layer';
    this.cutInLayer = document.createElement('div');
    this.cutInLayer.className = 'cutin-layer';
  }

  mount(engine: BattleEngine): void {
    this.squadCardEls.clear();
    this.plateEls.clear();
    this.powerBtnEls.clear();
    this.lastManualKey = '';
    this.generalCutInUntil = 0;
    this.lastOpCutInAt = 0;

    const powersHtml = engine.allyGeneral.powers
      .map((p) => {
        const cost = engine.getPowerStockpileCost(p);
        const shortName = POWER_SHORT_LABELS[p.id] ?? p.name.slice(0, 4);
        return `
          <button class="power-circle" data-power="${p.id}">
            <span class="pc-star">${p.label}</span>
            <span class="pc-name">${shortName}</span>
            <span class="pc-cost">${cost > 0 ? `庫存-${cost}` : '免費'}</span>
          </button>
        `;
      })
      .join('');

    const cardsHtml = engine.allies
      .map(
        (u) => `
        <div class="squad-card" data-sc="${u.uid}" style="border-top: 2px solid ${u.accentHex}">
          <div class="sc-top">
            ${renderOperatorPortraitSvg(u.defId, u.accentHex, 22)}
            <div class="sc-meta">
              <div class="sc-name">${u.name}</div>
              <div class="sc-cd" data-cd>S2 就緒</div>
            </div>
          </div>
          <div class="plate-hp"><div class="plate-hp-fill" data-hp></div><div class="plate-shield-fill" data-sh></div></div>
          <div class="plate-tm"><div class="plate-tm-fill" data-tm></div></div>
        </div>
      `,
      )
      .join('');

    const extractBtnHtml =
      engine.mission.type === 'endless'
        ? `<button class="icon-btn extract-btn" id="b-extract" disabled>安全撤離結算</button>`
        : '';

    this.root.innerHTML = `
      <header class="battle-topbar">
        <div class="commander-badge commander-left">
          <span class="commander-name">${engine.allyGeneral.callsign}</span>
          <span class="commander-sub">${engine.allyGeneral.doctrineName}${engine.threatLevel > 0 ? ` · 危級 ${engine.threatLevel}` : ''}</span>
        </div>

        <div class="battle-center-hud">
          <div class="battle-timer" id="b-timer">00:00</div>
          <div class="pill-toggle" id="b-mode">
            <button data-mode="auto" class="${engine.mode === 'auto' ? 'active' : ''}">AUTO</button>
            <button data-mode="semi" class="${engine.mode === 'semi' ? 'active' : ''}">SEMI</button>
            <button data-mode="manual" class="${engine.mode === 'manual' ? 'active' : ''}">MAN</button>
          </div>
          <div class="pill-toggle" id="b-speed">
            <button data-speed="1" class="${engine.speed === 1 ? 'active' : ''}">1X</button>
            <button data-speed="2" class="${engine.speed === 2 ? 'active' : ''}">2X</button>
            <button data-speed="4" class="${engine.speed === 4 ? 'active' : ''}">4X</button>
          </div>
          ${extractBtnHtml}
          <button class="icon-btn ${this.cutInEnabled ? 'active' : ''}" id="b-cutin">${this.cutInEnabled ? '特寫 開' : '特寫 關'}</button>
          <button class="icon-btn" id="b-mute">${this.muted ? '靜音' : '音效'}</button>
          <button class="icon-btn" id="b-retreat">撤退</button>
        </div>

        <div class="commander-badge commander-right">
          <span class="commander-name enemy">VS ${engine.enemyGeneral.callsign}</span>
          <span class="commander-sub" style="text-align:right">${engine.mission.code}</span>
        </div>
      </header>

      <div style="text-align:center">
        <div class="objective-strip" id="b-obj">${engine.mission.objectiveText}</div>
      </div>

      <div class="battle-bottom">
        <div id="b-manual" style="display:none"></div>
        <div class="battle-dock-row">
          <div class="squad-cards">${cardsHtml}</div>
          <div class="power-cluster">
            <div class="energy-box">
              <span>指揮能量 <strong class="energy-val" id="b-energy-val">0%</strong></span>
              <div class="meter-track"><div class="meter-fill amber" id="b-energy-fill" style="width:0%"></div></div>
              <span>庫存 <strong id="b-stock-val" style="color:var(--cyan)">${engine.availableStockpile}</strong></span>
            </div>
            <div class="power-btns">${powersHtml}</div>
          </div>
        </div>
      </div>
    `;

    this.root.prepend(this.plateLayer);
    this.root.appendChild(this.cutInLayer);
    this.plateLayer.innerHTML = '';
    this.cutInLayer.innerHTML = '';

    this.timerEl = this.root.querySelector('#b-timer');
    this.objEl = this.root.querySelector('#b-obj');
    this.extractBtnEl = this.root.querySelector('#b-extract');
    this.energyValEl = this.root.querySelector('#b-energy-val');
    this.energyFillEl = this.root.querySelector('#b-energy-fill');
    this.stockValEl = this.root.querySelector('#b-stock-val');
    this.manualWrapEl = this.root.querySelector('#b-manual');

    this.root.querySelectorAll<HTMLElement>('[data-sc]').forEach((el) => {
      if (el.dataset.sc) this.squadCardEls.set(el.dataset.sc, el);
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-power]').forEach((btn) => {
      const id = btn.dataset.power;
      if (!id) return;
      this.powerBtnEls.set(id, btn);
      btn.addEventListener('click', () => this.cb.onUsePower(id));
    });

    this.root.querySelectorAll<HTMLButtonElement>('#b-mode button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = btn.dataset.mode as BattleMode;
        this.root.querySelectorAll('#b-mode button').forEach((b) => b.classList.toggle('active', b === btn));
        this.cb.onModeChange(m);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('#b-speed button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = Number(btn.dataset.speed) as BattleSpeed;
        this.root.querySelectorAll('#b-speed button').forEach((b) => b.classList.toggle('active', b === btn));
        this.cb.onSpeedChange(s);
      });
    });

    this.extractBtnEl?.addEventListener('click', () => this.cb.onExtractEndless());

    this.root.querySelector('#b-cutin')?.addEventListener('click', () => {
      this.cutInEnabled = !this.cutInEnabled;
      const b = this.root.querySelector('#b-cutin');
      if (b) {
        b.textContent = this.cutInEnabled ? '特寫 開' : '特寫 關';
        b.classList.toggle('active', this.cutInEnabled);
      }
      if (!this.cutInEnabled) {
        this.cutInLayer.innerHTML = '';
        this.generalCutInUntil = 0;
      }
      this.cb.onToggleCutIn();
    });

    this.root.querySelector('#b-mute')?.addEventListener('click', () => {
      this.muted = !this.muted;
      const b = this.root.querySelector('#b-mute');
      if (b) b.textContent = this.muted ? '靜音' : '音效';
      this.cb.onToggleMute();
    });

    this.root.querySelector('#b-retreat')?.addEventListener('click', () => this.cb.onRetreat());
  }

  update(engine: BattleEngine, projected: ProjectedUnitPos[], dt: number): void {
    if (this.toastEl) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastEl.remove();
        this.toastEl = null;
      }
    }

    if (this.timerEl) {
      const s = Math.floor(engine.elapsed);
      this.timerEl.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    }

    if (this.objEl) {
      if (engine.mission.type === 'extraction') {
        const rem = Math.ceil(engine.extractionRemaining);
        this.objEl.textContent = `撤離倒數 ${rem}s${engine.reinforcementsSpawned ? ' · 增援交戰中' : ''}`;
      } else if (engine.mission.type === 'uplink') {
        this.objEl.textContent = `情報上傳 ${Math.floor(engine.uplinkProgress)}% · ${engine.uplinkJammed ? '訊號受阻（先清干擾機）' : '高速上傳中'}`;
      } else if (engine.mission.type === 'recovery') {
        if (engine.recoveryPhase === 1) {
          this.objEl.textContent = '階段 1：擊破黑盒攜帶者';
        } else {
          const carrier = engine.allies.find((a) => a.carryingAsset);
          this.objEl.textContent = `階段 2：護送黑盒 ${Math.ceil(engine.recoveryRemaining)}s · 攜帶者 ${carrier?.name ?? '待交接'}`;
        }
      } else if (engine.mission.type === 'endless') {
        this.objEl.textContent = `無盡演習 · 第 ${engine.endlessWave} 波（已通關 ${engine.wavesCleared} 波）`;
      } else {
        this.objEl.textContent = `${engine.mission.objectiveText}${engine.roeTightened ? ' · ROE 收緊中' : ''}`;
      }
    }

    if (this.extractBtnEl) {
      const canExtract = engine.wavesCleared >= 1 && !engine.finished;
      this.extractBtnEl.disabled = !canExtract;
      this.extractBtnEl.classList.toggle('ready', canExtract);
    }

    if (this.energyValEl) this.energyValEl.textContent = `${Math.floor(engine.allyEnergy)}%`;
    if (this.energyFillEl) this.energyFillEl.style.width = `${Math.min(100, engine.allyEnergy)}%`;
    if (this.stockValEl) this.stockValEl.textContent = String(engine.availableStockpile);

    for (const p of engine.allyGeneral.powers) {
      const btn = this.powerBtnEls.get(p.id);
      if (!btn) continue;
      const canUse = engine.canUseGeneralPower(p.id);
      btn.disabled = !canUse;
      btn.classList.toggle('ready', canUse);
    }

    for (const u of engine.allies) {
      const card = this.squadCardEls.get(u.uid);
      if (!card) continue;
      card.classList.toggle('down', !u.alive);
      card.classList.toggle('acting', engine.pendingManual?.actorUid === u.uid);
      const hpEl = card.querySelector<HTMLElement>('[data-hp]');
      const shEl = card.querySelector<HTMLElement>('[data-sh]');
      const tmEl = card.querySelector<HTMLElement>('[data-tm]');
      const cdEl = card.querySelector<HTMLElement>('[data-cd]');
      if (hpEl) hpEl.style.width = `${Math.max(0, (u.hp / u.maxHp) * 100)}%`;
      if (shEl) shEl.style.width = `${Math.min(100, (u.shield / u.maxHp) * 100)}%`;
      if (tmEl) tmEl.style.width = `${Math.min(100, u.tm)}%`;
      if (cdEl) {
        if (!u.alive) {
          cdEl.textContent = '陣亡';
          cdEl.classList.remove('ready');
        } else if (u.cooldowns[1] > 0) {
          cdEl.textContent = `CD ${u.cooldowns[1]}`;
          cdEl.classList.remove('ready');
        } else {
          cdEl.textContent = 'S2 就緒';
          cdEl.classList.add('ready');
        }
      }
    }

    if (this.manualWrapEl) {
      const pm = engine.pendingManual;
      const key = pm ? `${pm.actorUid}:${pm.cooldowns[1]}:${pm.silenced}` : '';
      if (key !== this.lastManualKey) {
        this.lastManualKey = key;
        if (!pm) {
          this.manualWrapEl.style.display = 'none';
          this.manualWrapEl.innerHTML = '';
        } else {
          this.manualWrapEl.style.display = 'block';
          this.manualWrapEl.innerHTML = `
            <div class="manual-bar">
              <strong style="font-size:12px;color:var(--cyan)">${pm.actorName} 行動：</strong>
              <button class="btn-secondary" data-msk="0">${pm.skills[0].name}</button>
              <button class="btn-primary" data-msk="1" ${pm.cooldowns[1] > 0 || pm.silenced ? 'disabled' : ''}>
                ${pm.skills[1].name}${pm.silenced ? ' (沉默)' : pm.cooldowns[1] > 0 ? ` (CD ${pm.cooldowns[1]})` : ''}
              </button>
            </div>
          `;
          this.manualWrapEl.querySelectorAll<HTMLButtonElement>('[data-msk]').forEach((b) => {
            b.addEventListener('click', () => this.cb.onManualSkill(Number(b.dataset.msk) as 0 | 1));
          });
        }
      }
    }

    const projMap = new Map(projected.map((p) => [p.uid, p]));
    const allUnits = engine.getAllUnits();
    for (const u of allUnits) {
      let el = this.plateEls.get(u.uid);
      if (!el) {
        el = document.createElement('div');
        el.className = 'unit-plate';
        const borderStyle = u.team === 'ally' || u.isHvt || u.isBoss ? `style="border-left: 3px solid ${u.accentHex}"` : '';
        el.innerHTML = `
          <div class="unit-plate-tag ${u.isBoss ? 'boss' : u.isHvt ? 'hvt' : ''}" ${borderStyle}>${u.isBoss ? 'BOSS' : u.isHvt ? 'HVT' : u.name}</div>
          <div class="plate-bars">
            <div class="plate-hp"><div class="plate-hp-fill ${u.team === 'enemy' ? 'enemy' : ''}" data-hp></div><div class="plate-shield-fill" data-sh></div></div>
            <div class="plate-tm"><div class="plate-tm-fill" data-tm></div></div>
          </div>
          <div class="plate-statuses" data-st></div>
        `;
        this.plateLayer.appendChild(el);
        this.plateEls.set(u.uid, el);
      }

      const pos = projMap.get(u.uid);
      if (!pos || !pos.visible || !u.alive) {
        el.style.display = 'none';
        continue;
      }

      el.style.display = 'flex';
      el.style.left = `${pos.x}px`;
      el.style.top = `${pos.y}px`;

      const hpEl = el.querySelector<HTMLElement>('[data-hp]');
      const shEl = el.querySelector<HTMLElement>('[data-sh]');
      const tmEl = el.querySelector<HTMLElement>('[data-tm]');
      const stEl = el.querySelector<HTMLElement>('[data-st]');
      if (hpEl) hpEl.style.width = `${Math.max(0, (u.hp / u.maxHp) * 100)}%`;
      if (shEl) shEl.style.width = `${Math.min(100, (u.shield / u.maxHp) * 100)}%`;
      if (tmEl) tmEl.style.width = `${Math.min(100, u.tm)}%`;
      if (stEl) {
        const badges: string[] = [];
        if (engine.focusTargetUid === u.uid && u.team === 'enemy') {
          badges.push('<span class="plate-badge focus">集火</span>');
        }
        if (u.team === 'enemy' && u.isJammer) {
          badges.push('<span class="plate-badge jammer">干擾</span>');
        }
        if (u.team === 'enemy' && u.isCarrier && engine.recoveryPhase === 1) {
          badges.push('<span class="plate-badge carrier">攜帶者</span>');
        }
        if (u.team === 'ally' && u.carryingAsset) {
          badges.push('<span class="plate-badge carrier">黑盒</span>');
        }
        for (const s of u.statuses.slice(0, 2)) {
          badges.push(`<span class="plate-badge">${statusLabel(s.type)}</span>`);
        }
        stEl.innerHTML = badges.join('');
      }
    }
  }

  emitFloatingEvents(events: BattleEvent[], projected: ProjectedUnitPos[]): void {
    const map = new Map(projected.map((p) => [p.uid, p]));
    const shownSkillActors = new Set<string>();
    let opCutInTriggered = false;

    for (const ev of events) {
      if (ev.type === 'general_power' && ev.label) {
        this.showToast(`${ev.team === 'ally' ? '我方支援' : '敵方警告'}：${ev.label}`);
        if (ev.team === 'ally' || (ev.powerTier ?? 0) >= 5) {
          this.showGeneralCutIn(ev);
        }
      } else if (ev.type === 'reinforcement' || ev.type === 'roe_tighten' || ev.type === 'objective_phase') {
        this.showToast(ev.label ?? '戰況變化');
      } else if (ev.type === 'fire' && ev.actorUid && ((ev.isSpecial && ev.skillName) || ev.isCounter)) {
        const key = `${ev.actorUid}:${ev.isCounter ? 'c' : ev.skillName}`;
        if (!shownSkillActors.has(key)) {
          shownSkillActors.add(key);
          const pos = map.get(ev.actorUid);
          if (pos && pos.visible) {
            const tag = document.createElement('div');
            tag.className = `skill-callout ${ev.isCounter ? 'counter' : ''}`;
            tag.textContent = ev.isCounter ? '↩ 反擊!' : `⚡ ${ev.skillName}`;
            tag.style.left = `${pos.x}px`;
            tag.style.top = `${pos.y - 24}px`;
            this.plateLayer.appendChild(tag);
            window.setTimeout(() => tag.remove(), 950);
          }
          if (!opCutInTriggered && ev.isSpecial && ev.team === 'ally' && ev.actorDefId) {
            opCutInTriggered = true;
            this.showOperatorCutIn(ev);
          }
        }
      } else if (ev.type === 'status' && ev.isSpecial && ev.team === 'ally' && ev.actorDefId && !opCutInTriggered) {
        opCutInTriggered = true;
        this.showOperatorCutIn(ev);
      } else if (ev.type === 'status' && ev.label && ev.targetUid) {
        const pos = map.get(ev.targetUid);
        if (pos && pos.visible) {
          const st = document.createElement('div');
          st.className = 'status-callout';
          st.textContent = ev.label;
          st.style.left = `${pos.x + (Math.random() - 0.5) * 18}px`;
          st.style.top = `${pos.y - 16}px`;
          this.plateLayer.appendChild(st);
          window.setTimeout(() => st.remove(), 880);
        }
      } else if ((ev.type === 'damage' || ev.type === 'heal') && ev.targetUid && ev.value) {
        const pos = map.get(ev.targetUid);
        if (!pos || !pos.visible) continue;
        const ft = document.createElement('div');
        const cls =
          ev.type === 'heal'
            ? 'heal'
            : ev.label === '灼燒'
              ? 'burn'
              : ev.isCrit
                ? 'crit'
                : '';
        ft.className = `floating-text ${cls}`;
        ft.textContent = ev.type === 'heal' ? `+${ev.value}` : ev.label === '灼燒' ? `🔥-${ev.value}` : `-${ev.value}${ev.isCrit ? '!' : ''}`;
        ft.style.left = `${pos.x + (Math.random() - 0.5) * 26}px`;
        ft.style.top = `${pos.y - 6}px`;
        this.plateLayer.appendChild(ft);
        window.setTimeout(() => ft.remove(), 920);
      }
    }
  }

  private showGeneralCutIn(ev: BattleEvent): void {
    if (!this.cutInEnabled) return;
    const now = performance.now();
    this.generalCutInUntil = now + 1050;
    this.cutInLayer.querySelectorAll('.op-cutin, .general-cutin').forEach((el) => el.remove());

    const genId = ev.generalId ?? 'skyeye';
    const genDef = GENERALS[genId];
    const accent = ev.accentHex ?? genDef?.accentHex ?? '#38bdf8';
    const tagline = (ev.powerId && POWER_TAGLINES[ev.powerId]) ?? '指揮官特種戰術介入';
    const el = document.createElement('div');
    el.className = `general-cutin ${ev.team === 'enemy' ? 'is-enemy' : ''}`;
    el.style.setProperty('--cutin-accent', accent);
    el.innerHTML = `
      <div class="gc-stripe"></div>
      <div class="gc-inner">
        <div class="gc-emblem">${renderGeneralEmblemSvg(genId, accent, 52)}</div>
        <div class="gc-text">
          <div class="gc-kicker">${ev.team === 'enemy' ? 'HOSTILE COMMAND OVERRIDE' : 'GENERAL DOCTRINE OVERRIDE'} · ${genDef?.callsign ?? genId}</div>
          <div class="gc-title">${ev.label ?? ''}</div>
          <div class="gc-tagline">${tagline}</div>
        </div>
      </div>
    `;
    this.cutInLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 1050);
  }

  private showOperatorCutIn(ev: BattleEvent): void {
    if (!this.cutInEnabled || !ev.actorDefId) return;
    const now = performance.now();
    if (now < this.generalCutInUntil || now - this.lastOpCutInAt < 1600) return;
    this.lastOpCutInAt = now;

    const op = OPERATOR_MAP[ev.actorDefId];
    const accent = ev.accentHex ?? op?.accentHex ?? '#38bdf8';
    const el = document.createElement('div');
    el.className = 'op-cutin';
    el.style.setProperty('--cutin-accent', accent);
    el.innerHTML = `
      <div class="oc-portrait">${renderOperatorPortraitSvg(ev.actorDefId, accent, 42)}</div>
      <div class="oc-text">
        <div class="oc-callsign">${op?.callsign ?? ev.actorDefId}</div>
        <div class="oc-skill">⚡ ${ev.skillName ?? ev.label ?? '戰術技'}</div>
      </div>
    `;
    this.cutInLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 740);
  }

  showToast(text: string): void {
    if (this.toastEl) this.toastEl.remove();
    const el = document.createElement('div');
    el.className = 'toast-banner';
    el.textContent = text;
    this.root.appendChild(el);
    this.toastEl = el;
    this.toastTimer = 2.0;
  }

  showOutcomeModal(
    engine: BattleEngine,
    result: BattleResult,
    rewards: {
      xpGained: number;
      creditsGained: number;
      intelGained: number;
      droppedChipName?: string;
      triggerDilemma: boolean;
      squadGrowth: SquadGrowthEntry[];
      unlockedOperatorName?: string;
    },
  ): void {
    const existing = this.root.querySelector('.modal-backdrop');
    if (existing) existing.remove();

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    const missionIdx = MISSIONS.findIndex((m) => m.id === engine.mission.id);
    const hasNext = engine.mission.type !== 'endless' && missionIdx >= 0 && missionIdx < MISSIONS.length - 1;
    const growthHtml = rewards.squadGrowth.length
      ? `
        <div class="aar-growth-wrap">
          <div class="subpanel-head">先發實戰成長（直接經驗 +${rewards.squadGrowth[0]?.xpGained ?? 0} XP）</div>
          <div class="aar-growth-grid">
            ${rewards.squadGrowth
              .map(
                (g) => `
              <div class="aar-growth-cell ${g.newLevel > g.oldLevel ? 'leveled' : ''}">
                <strong>${g.callsign}</strong>
                <span>LV.${g.oldLevel} → LV.${g.newLevel}</span>
                ${g.newLevel > g.oldLevel ? `<em>+${g.newLevel - g.oldLevel} LV!</em>` : ''}
              </div>`,
              )
              .join('')}
          </div>
        </div>
      `
      : '';

    const badges: string[] = [];
    if ((result.threatLevel ?? 0) > 0) badges.push(`危級 Lv.${result.threatLevel} 獎勵加成`);
    if (engine.mission.type === 'endless') badges.push(`突破 ${result.wavesCleared ?? 0} 波`);

    backdrop.innerHTML = `
      <div class="modal-card">
        <div class="mission-code">${engine.mission.code} · 行動後機密簡報（AAR）${badges.length ? ` · ${badges.join(' / ')}` : ''}</div>
        <h2 class="modal-title ${result.won ? 'win' : 'lose'}">
          ${result.won ? (engine.mission.type === 'endless' ? `無盡結算：突破 ${result.wavesCleared ?? 0} 波` : `任務完成 ${'★'.repeat(result.stars)}${'☆'.repeat(3 - result.stars)}`) : '行動撤退 / 失敗'}
        </h2>
        <p class="modal-sub">${result.reason}（用時 ${result.elapsedSeconds} 秒 · 消耗庫存 ${result.stockpileSpent}）</p>

        <div class="reward-row">
          <div class="reward-box"><strong>+${rewards.xpGained}</strong><span>實戰 XP 池</span></div>
          <div class="reward-box"><strong>+${rewards.creditsGained}</strong><span>軍費 CR</span></div>
          <div class="reward-box"><strong>+${rewards.intelGained}</strong><span>情報 INTEL</span></div>
        </div>

        ${growthHtml}

        ${
          rewards.unlockedOperatorName
            ? `<div class="event-banner"><div class="event-tag">新幹員解鎖</div><div class="event-desc">「${rewards.unlockedOperatorName}」已加入特勤小隊，可前往整備頁面編入先發！</div></div>`
            : ''
        }

        ${
          rewards.droppedChipName
            ? `<div class="event-banner"><div class="event-tag">戰術晶片掉落</div><div class="event-desc">獲得：${rewards.droppedChipName}</div></div>`
            : ''
        }

        <div class="modal-actions">
          ${
            rewards.triggerDilemma && engine.mission.dilemma
              ? `<button class="btn-primary" id="m-dilemma">前往印太外交抉擇</button>`
              : `
                <button class="btn-secondary" id="m-roster">前往小隊整備</button>
                <button class="btn-secondary" id="m-replay">再打一場</button>
                <button class="btn-ghost" id="m-home">返回戰略沙盤</button>
                ${result.won && hasNext ? `<button class="btn-primary" id="m-next">下一關</button>` : ''}
              `
          }
        </div>
      </div>
    `;

    this.root.appendChild(backdrop);

    backdrop.querySelector('#m-dilemma')?.addEventListener('click', () => {
      backdrop.remove();
      if (engine.mission.dilemma) this.showDilemmaModal(engine.mission.dilemma);
    });
    backdrop.querySelector('#m-roster')?.addEventListener('click', () => {
      backdrop.remove();
      this.cb.onGoRoster();
    });
    backdrop.querySelector('#m-replay')?.addEventListener('click', () => {
      backdrop.remove();
      this.cb.onReplayMission();
    });
    backdrop.querySelector('#m-home')?.addEventListener('click', () => {
      backdrop.remove();
      this.cb.onReturnCampaign();
    });
    backdrop.querySelector('#m-next')?.addEventListener('click', () => {
      backdrop.remove();
      this.cb.onNextMission();
    });
  }

  private showDilemmaModal(dilemma: NonNullable<BattleEngine['mission']['dilemma']>): void {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal-card">
        <div class="mission-code">DIPLOMATIC BRANCH · 東盟 × 南亞</div>
        <h2 class="modal-title">${dilemma.title}</h2>
        <p class="modal-sub">${dilemma.subtitle}</p>
        <div class="dilemma-options">
          ${dilemma.options
            .map(
              (o) => `
              <button class="dilemma-opt-btn" data-opt="${o.id}">
                <strong>${o.label}</strong>
                <span>${o.desc}</span>
              </button>
            `,
            )
            .join('')}
        </div>
      </div>
    `;
    this.root.appendChild(backdrop);
    backdrop.querySelectorAll<HTMLButtonElement>('[data-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const opt = dilemma.options.find((x) => x.id === btn.dataset.opt);
        if (opt) {
          backdrop.remove();
          this.cb.onChooseDilemma(dilemma.id, opt);
        }
      });
    });
  }
}
