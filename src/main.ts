import { initPwa } from './pwa';
import './styles.css';
import { EVENT_MAP } from './data/events';
import { MISSIONS } from './data/missions';
import { OPERATOR_MAP } from './data/operators';
import type { ActiveTab, BattleMode, BattleSpeed, ChipSlotType, MissionDef } from './data/types';
import { SfxEngine } from './audio/sfx';
import { SceneManager } from './render/sceneManager';
import { BattleEngine } from './sim/battleEngine';
import { SaveStore } from './store/saveStore';
import { BattleHud } from './ui/battleHud';
import { renderCampaignView } from './ui/campaignView';
import type { CampaignTab } from './ui/campaignView';
import { renderChipArmoryModal } from './ui/chipArmoryModal';
import type { ChipArmoryState } from './ui/chipArmoryModal';
import { renderIntelView } from './ui/intelView';
import { renderGeneralView, renderSquadView } from './ui/rosterView';
import type { RosterCallbacks } from './ui/rosterView';

// Register PWA offline Service Worker safely
initPwa();

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLDivElement;

const store = new SaveStore();
const sfx = new SfxEngine();
sfx.muted = store.data.settings.muted;

const scene = new SceneManager(canvas);
scene.setCutInEnabled(store.data.settings.cutInEnabled !== false);

let activeTab: ActiveTab = 'campaign';
let activeChapter: CampaignTab = 1;
let selectedOperatorId = store.data.activeSquadIds[0] ?? 'fogbell';
let openChipSlot: 0 | 1 | 2 | null = null;
let chipArmoryOpen = false;
const chipArmoryState: ChipArmoryState = {
  filter: 'all',
  sort: 'score',
  lastForgedId: null,
};
let lastRosterKey = '';
let currentEngine: BattleEngine | null = null;
let currentHud: BattleHud | null = null;
let battleOutcomeHandled = false;
let hitstopTimer = 0;

function syncRosterStage(): void {
  const key = `${store.data.activeSquadIds.join(',')}|${selectedOperatorId}`;
  if (key !== lastRosterKey) {
    lastRosterKey = key;
    scene.setRosterSquad(store.data.activeSquadIds, selectedOperatorId);
  }
}

syncRosterStage();

// Unlock Web Audio on first user interaction (desktop + mobile touch/keyboard)
const unlockOnce = () => {
  sfx.unlock();
  if (sfx.isUnlocked()) {
    window.removeEventListener('pointerdown', unlockOnce);
    window.removeEventListener('touchstart', unlockOnce);
    window.removeEventListener('keydown', unlockOnce);
  }
};
window.addEventListener('pointerdown', unlockOnce);
window.addEventListener('touchstart', unlockOnce, { passive: true });
window.addEventListener('keydown', unlockOnce);
document.addEventListener('visibilitychange', () => {
  sfx.setPageVisible(!document.hidden);
});

// Handle canvas resize cleanly (including Artifact side-pane resizes)
window.addEventListener('resize', () => scene.resize());
if (typeof ResizeObserver !== 'undefined') {
  const ro = new ResizeObserver(() => scene.resize());
  ro.observe(canvas);
  ro.observe(document.documentElement);
}

// Handle tapping enemy units on 3D canvas to focus fire
canvas.addEventListener('pointerdown', (e) => {
  if (!currentEngine || currentEngine.finished) return;
  const hitUid = scene.pickEnemyAtClientPos(e.clientX, e.clientY, currentEngine.enemies);
  if (hitUid) {
    currentEngine.setFocusTarget(hitUid);
    sfx.playClick();
    currentHud?.showToast('已標記集火目標');
  }
});

function captureScrollPositions(root: HTMLElement): Map<string, number> {
  const saved = new Map<string, number>();
  const body = root.querySelector<HTMLElement>('#shell-body');
  if (body) saved.set('__shell_body__', body.scrollTop);
  root.querySelectorAll<HTMLElement>('[data-scroll-id]').forEach((el) => {
    const id = el.dataset.scrollId;
    if (id) saved.set(id, el.scrollTop);
  });
  return saved;
}

function restoreScrollPositions(root: HTMLElement, saved: Map<string, number>): void {
  const body = root.querySelector<HTMLElement>('#shell-body');
  const bodyTop = saved.get('__shell_body__');
  if (body && bodyTop !== undefined) body.scrollTop = bodyTop;
  root.querySelectorAll<HTMLElement>('[data-scroll-id]').forEach((el) => {
    const id = el.dataset.scrollId;
    if (!id) return;
    const top = saved.get(id);
    if (top !== undefined) el.scrollTop = top;
  });
}

function mountArmoryIfOpen(): void {
  if (!chipArmoryOpen || (activeTab !== 'roster' && activeTab !== 'general')) return;
  const savedScroll = captureScrollPositions(uiRoot);
  renderChipArmoryModal(uiRoot, store, selectedOperatorId, chipArmoryState, {
    onClose: () => {
      sfx.playClick();
      chipArmoryOpen = false;
      chipArmoryState.lastForgedId = null;
      renderShell();
    },
    onFilterChange: (filter) => {
      sfx.playClick();
      chipArmoryState.filter = filter;
      mountArmoryIfOpen();
    },
    onSortChange: (sort) => {
      sfx.playClick();
      chipArmoryState.sort = sort;
      mountArmoryIfOpen();
    },
    onEquipChip: (opId, slot, chipId) => {
      sfx.playClick();
      const chipName = chipId
        ? store.data.chipInventory.find((c) => c.id === chipId)?.name ?? chipId
        : '';
      const res = store.equipChip(opId, slot, chipId);
      renderShell();
      if (!res.changed) return;
      if (!chipId) {
        showTempBanner('已卸下晶片');
      } else if (res.movedFromOperatorId) {
        const fromName = OPERATOR_MAP[res.movedFromOperatorId]?.callsign ?? res.movedFromOperatorId;
        const toName = OPERATOR_MAP[opId]?.callsign ?? opId;
        showTempBanner(`已從 ${fromName} 轉移「${chipName}」至 ${toName}`);
      } else {
        showTempBanner(`已裝備「${chipName}」`);
      }
    },
    onUpgradeChip: (chipId) => {
      const res = store.upgradeChip(chipId);
      if (!res) return;
      sfx.playForge();
      renderShell();
      showTempBanner(`強化成功：${res.chip.name} +${res.chip.enhanceLevel}（-${res.cost} CR）`);
    },
    onDismantleChip: (chipId) => {
      const refund = store.dismantleChip(chipId);
      if (refund <= 0) return;
      sfx.playClick();
      if (chipArmoryState.lastForgedId === chipId) chipArmoryState.lastForgedId = null;
      renderShell();
      showTempBanner(`已拆解晶片：+${refund} CR`);
    },
    onForgeChip: (slot) => {
      const res = store.forgeChip(slot);
      if (!res) return;
      sfx.playForge();
      chipArmoryState.lastForgedId = res.chip.id;
      chipArmoryState.filter = 'all';
      renderShell();
      const rar = res.chip.rarity === 'elite' ? '精英' : '稀有';
      showTempBanner(`鑄造成功：${res.chip.name}（${rar}）`);
    },
    onAutoEquipSquad: () => {
      sfx.playLevelUp();
      const changed = store.autoEquipSquad();
      renderShell();
      showTempBanner(changed > 0 ? `已最佳化先發全隊晶片（調整 ${changed} 位幹員）` : '先發全隊已是最佳配裝');
    },
    onDismantleUnused: (rarity) => {
      const res = store.dismantleUnusedByRarity(rarity);
      if (res.count <= 0) return;
      sfx.playClick();
      renderShell();
      const lbl = rarity === 'common' ? '制式' : '稀有';
      showTempBanner(`已批次拆解 ${res.count} 片閒置${lbl}晶片（+${res.refund} CR）`);
    },
  });
  restoreScrollPositions(uiRoot, savedScroll);
}

function renderShell(preserveScroll = true): void {
  const savedScroll = preserveScroll ? captureScrollPositions(uiRoot) : null;
  currentEngine = null;
  currentHud = null;
  hitstopTimer = 0;
  sfx.setAmbience('roster');
  if (activeTab === 'general') {
    scene.setSceneMode('general');
    scene.setShowcaseGeneral(store.data.selectedGeneralId);
  } else {
    scene.setSceneMode('roster');
    syncRosterStage();
  }

  const { resources } = store.data;
  uiRoot.innerHTML = `
    <header class="app-topbar">
      <div class="brand-wrap">
        <h1 class="brand-title">ZERO DOCTRINE</h1>
        <span class="brand-sub">特勤將軍 v3.2</span>
      </div>
      <nav class="nav-tabs" aria-label="主導覽">
        <button class="nav-tab ${activeTab === 'campaign' ? 'active' : ''}" data-tab="campaign">戰役</button>
        <button class="nav-tab ${activeTab === 'general' ? 'active' : ''}" data-tab="general">將軍</button>
        <button class="nav-tab ${activeTab === 'roster' ? 'active' : ''}" data-tab="roster">小隊</button>
        <button class="nav-tab ${activeTab === 'intel' ? 'active' : ''}" data-tab="intel">情報檔案</button>
      </nav>
      <div class="resource-strip">
        <span class="res-chip"><span class="res-label">XP</span><span class="res-val">${resources.xpPool}</span></span>
        <span class="res-chip"><span class="res-label">CR</span><span class="res-val">${resources.credits}</span></span>
        <span class="res-chip hide-sm"><span class="res-label">情報</span><span class="res-val">${resources.intel}</span></span>
      </div>
    </header>
    <main class="shell-body ${activeTab === 'roster' || activeTab === 'general' ? 'roster-mode' : ''}" id="shell-body"></main>
  `;

  uiRoot.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sfx.playClick();
      const nextTab = btn.dataset.tab as ActiveTab;
      const changed = nextTab !== activeTab;
      activeTab = nextTab;
      openChipSlot = null;
      chipArmoryOpen = false;
      renderShell(!changed);
    });
  });

  const body = uiRoot.querySelector('#shell-body') as HTMLElement;

  if (activeTab === 'campaign') {
    renderCampaignView(body, store, activeChapter, {
      onSelectChapter: (ch) => {
        sfx.playClick();
        activeChapter = ch;
        renderShell();
      },
      onLaunchMission: (mission) => {
        sfx.playClick();
        startBattle(mission);
      },
      onSimMission: (missionId) => {
        sfx.playClick();
        const gain = store.simMission(missionId, 3);
        renderShell();
        if (gain) {
          showTempBanner(`SIM 3X 掃蕩完成：+${gain.xp} XP · +${gain.credits} CR · +${gain.intel} 情報`);
        }
      },
      onToggleProtocol: (protocolId) => {
        sfx.playClick();
        store.toggleProtocol(protocolId);
        renderShell();
      },
      onClearProtocols: () => {
        sfx.playClick();
        store.clearProtocols();
        renderShell();
      },
      onResetSave: () => {
        sfx.playClick();
        store.reset();
        activeChapter = 1;
        openChipSlot = null;
        chipArmoryOpen = false;
        chipArmoryState.lastForgedId = null;
        selectedOperatorId = store.data.activeSquadIds[0] ?? 'fogbell';
        lastRosterKey = '';
        scene.setCutInEnabled(store.data.settings.cutInEnabled !== false);
        renderShell(false);
        showTempBanner('已重置戰役與小隊存檔');
      },
    });
  } else if (activeTab === 'general' || activeTab === 'roster') {
    const rosterCallbacks: RosterCallbacks = {
      onSelectGeneral: (id) => {
        sfx.playClick();
        store.selectGeneral(id);
        renderShell();
      },
      onSelectOperator: (id) => {
        sfx.playClick();
        selectedOperatorId = id;
        openChipSlot = null;
        renderShell();
      },
      onToggleSquad: (id) => {
        sfx.playClick();
        store.toggleSquadMember(id);
        renderShell();
      },
      onTrainNext: (id) => {
        const res = store.trainToNextLevel(id);
        renderShell();
        const cs = OPERATOR_MAP[id]?.callsign ?? id;
        if (res.levelsGained > 0) {
          sfx.playLevelUp();
          scene.triggerRosterLevelUpEffect(id);
          showTempBanner(`升級！${cs} +${res.levelsGained} LV（消耗 ${res.xpSpent} XP）`);
        } else if (res.xpSpent > 0) {
          sfx.playClick();
          showTempBanner(`已為 ${cs} 注入剩餘 ${res.xpSpent} XP`);
        }
      },
      onTrainMax: (id) => {
        const res = store.trainMaxLevels(id, 5);
        renderShell();
        const cs = OPERATOR_MAP[id]?.callsign ?? id;
        if (res.levelsGained > 0) {
          sfx.playLevelUp();
          scene.triggerRosterLevelUpEffect(id);
          showTempBanner(`連升！${cs} +${res.levelsGained} LV（消耗 ${res.xpSpent} XP）`);
        } else if (res.xpSpent > 0) {
          sfx.playClick();
          showTempBanner(`已注入 ${res.xpSpent} XP`);
        }
      },
      onTrainSquad: () => {
        const res = store.trainSquadOneLevel();
        renderShell();
        if (res.upgraded.length > 0) {
          sfx.playLevelUp();
          scene.triggerRosterLevelUpEffect(selectedOperatorId);
          showTempBanner(`先發均升！${res.upgraded.length} 員各 +1 LV（-${res.xpSpent} XP）`);
        }
      },
      onPromote: (id) => {
        if (store.promoteOperator(id)) {
          sfx.playLevelUp();
          scene.triggerRosterLevelUpEffect(id);
          renderShell();
          showTempBanner(`${OPERATOR_MAP[id]?.callsign ?? id} 升星成功！`);
        }
      },
      onRecruit: (id) => {
        if (store.recruitOperator(id)) {
          sfx.playLevelUp();
          scene.triggerRosterLevelUpEffect(id);
          renderShell();
          showTempBanner(`已招募幹員：${OPERATOR_MAP[id]?.callsign ?? id}`);
        }
      },
      onToggleChipSlot: (slot) => {
        sfx.playClick();
        openChipSlot = slot;
        renderShell();
      },
      onEquipChip: (opId, slot, chipId) => {
        sfx.playClick();
        const chipName = chipId
          ? store.data.chipInventory.find((c) => c.id === chipId)?.name ?? chipId
          : '';
        const res = store.equipChip(opId, slot, chipId);
        openChipSlot = null;
        renderShell();
        if (!res.changed) return;
        if (!chipId) {
          showTempBanner('已卸下晶片');
        } else if (res.movedFromOperatorId) {
          const fromName = OPERATOR_MAP[res.movedFromOperatorId]?.callsign ?? res.movedFromOperatorId;
          const toName = OPERATOR_MAP[opId]?.callsign ?? opId;
          showTempBanner(`已從 ${fromName} 轉移「${chipName}」至 ${toName}`);
        } else {
          showTempBanner(`已裝備「${chipName}」`);
        }
      },
      onAutoEquipOperator: (opId) => {
        sfx.playLevelUp();
        const changed = store.autoEquipOperator(opId);
        openChipSlot = null;
        renderShell();
        const cs = OPERATOR_MAP[opId]?.callsign ?? opId;
        showTempBanner(changed > 0 ? `${cs} 已一鍵裝備最佳晶片（${changed} 槽）` : `${cs} 目前已是最佳閒置配裝`);
      },
      onOpenChipArmory: () => {
        sfx.playClick();
        openChipSlot = null;
        chipArmoryOpen = true;
        mountArmoryIfOpen();
      },
      onForgeChip: (slot: ChipSlotType) => {
        const res = store.forgeChip(slot);
        if (!res) return;
        sfx.playForge();
        chipArmoryState.lastForgedId = res.chip.id;
        renderShell();
        const rar = res.chip.rarity === 'elite' ? '精英' : '稀有';
        showTempBanner(`鑄造成功：${res.chip.name}（${rar}）`);
      },
      onDismantleChip: (chipId) => {
        const refund = store.dismantleChip(chipId);
        if (refund <= 0) return;
        sfx.playClick();
        renderShell();
        showTempBanner(`已拆解晶片：+${refund} CR`);
      },
      onQuickDeploy: () => {
        sfx.playClick();
        activeTab = 'campaign';
        openChipSlot = null;
        chipArmoryOpen = false;
        renderShell(false);
      },
    };
    if (activeTab === 'general') {
      renderGeneralView(body, store, rosterCallbacks);
    } else {
      renderSquadView(body, store, selectedOperatorId, openChipSlot, rosterCallbacks);
    }
    mountArmoryIfOpen();
  } else {
    renderIntelView(body, store);
  }
  if (savedScroll) {
    restoreScrollPositions(uiRoot, savedScroll);
  }
}

function showTempBanner(msg: string): void {
  const el = document.createElement('div');
  el.className = 'toast-banner';
  el.textContent = msg;
  uiRoot.appendChild(el);
  window.setTimeout(() => el.remove(), 2200);
}

function startBattle(mission: MissionDef): void {
  const eventDef = EVENT_MAP[store.data.activeEventId];
  const seed = (Date.now() & 0xffffff) ^ mission.id.length;
  currentEngine = new BattleEngine(
    mission,
    store.data,
    eventDef,
    seed,
    store.data.campaign.selectedProtocols,
  );
  battleOutcomeHandled = false;
  hitstopTimer = 0;

  const cutInOn = store.data.settings.cutInEnabled !== false;
  scene.setSceneMode('battle');
  scene.setCutInEnabled(cutInOn);
  scene.setupBattle(currentEngine.allies, currentEngine.enemies, mission.mood, mission.type);
  sfx.setAmbience('battle', mission.mood);
  if (mission.type === 'boss' || mission.enemies.some((e) => e.isBoss)) {
    sfx.playAlert('boss');
  }

  currentHud = new BattleHud(uiRoot, store.data.settings.muted, cutInOn, {
    onModeChange: (mode: BattleMode) => {
      sfx.playClick();
      store.setSettings({ battleMode: mode });
      currentEngine?.setMode(mode);
    },
    onSpeedChange: (speed: BattleSpeed) => {
      sfx.playClick();
      store.setSettings({ speed });
      currentEngine?.setSpeed(speed);
    },
    onToggleMute: () => {
      sfx.muted = !sfx.muted;
      if (!sfx.muted) sfx.unlock();
      store.setSettings({ muted: sfx.muted });
    },
    onToggleCutIn: () => {
      sfx.playClick();
      const next = store.data.settings.cutInEnabled === false;
      store.setSettings({ cutInEnabled: next });
      scene.setCutInEnabled(next);
      if (!next) hitstopTimer = 0;
    },
    onRetreat: () => {
      sfx.playClick();
      activeTab = 'campaign';
      renderShell(false);
    },
    onExtractEndless: () => {
      sfx.playClick();
      currentEngine?.extractEndless();
    },
    onUsePower: (powerId) => {
      currentEngine?.useGeneralPower(powerId);
    },
    onManualSkill: (skillIdx) => {
      sfx.playClick();
      currentEngine?.submitManualAction(skillIdx);
    },
    onReplayMission: () => {
      sfx.playClick();
      startBattle(mission);
    },
    onNextMission: () => {
      sfx.playClick();
      const idx = MISSIONS.findIndex((m) => m.id === mission.id);
      const next = MISSIONS[idx + 1];
      if (next) {
        activeChapter = next.chapter;
        startBattle(next);
      } else {
        activeTab = 'campaign';
        renderShell();
      }
    },
    onReturnCampaign: () => {
      sfx.playClick();
      activeTab = 'campaign';
      renderShell(false);
    },
    onGoRoster: () => {
      sfx.playClick();
      activeTab = 'roster';
      openChipSlot = null;
      chipArmoryOpen = false;
      renderShell(false);
    },
    onChooseDilemma: (dilemmaId, opt) => {
      sfx.playClick();
      store.applyDilemmaChoice(dilemmaId, opt);
      activeTab = 'campaign';
      renderShell();
      showTempBanner(`外交完成：${opt.label}`);
    },
  });

  currentHud.mount(currentEngine);
}

// Fixed Timestep Main Loop (1/60s accumulator with optional micro-hitstop slow-mo)
const FIXED_DT = 1 / 60;
let accumulator = 0;
let lastFrame = performance.now();

function frame(now: number): void {
  const frameDt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;

  if (currentEngine && currentHud) {
    let simDt = frameDt;
    if (hitstopTimer > 0) {
      hitstopTimer = Math.max(0, hitstopTimer - frameDt);
      simDt = frameDt * 0.28;
    }

    accumulator += simDt;
    while (accumulator >= FIXED_DT) {
      currentEngine.step(FIXED_DT);
      accumulator -= FIXED_DT;
    }

    const events = currentEngine.drainEvents();
    if (events.length > 0) {
      const allowHitstop = store.data.settings.cutInEnabled !== false && currentEngine.speed <= 2;
      for (const ev of events) {
        if (ev.type === 'fire') sfx.playAttack(ev.vfxStyle, ev.isSpecial);
        else if (ev.type === 'heal') sfx.playHeal();
        else if (ev.type === 'status' && (ev.vfxStyle === 'phalanx_dome' || ev.vfxStyle === 'repair_beam')) {
          sfx.playAttack(ev.vfxStyle, true);
        } else if (ev.type === 'general_power' && ev.vfxType) {
          sfx.playGeneralPower(ev.vfxType, ev.team === 'ally');
        } else if (ev.type === 'reinforcement') sfx.playAlert('reinforcement');
        else if (ev.type === 'roe_tighten') sfx.playAlert('roe');
        else if (ev.type === 'objective_phase') sfx.playAlert('wave');

        if (allowHitstop) {
          if (ev.type === 'general_power' && (ev.team === 'ally' || (ev.powerTier ?? 0) >= 5)) {
            hitstopTimer = Math.max(hitstopTimer, 0.16);
          } else if (ev.isSpecial && ev.team === 'ally' && (ev.type === 'fire' || ev.type === 'status')) {
            hitstopTimer = Math.max(hitstopTimer, 0.08);
          }
        }
      }
      scene.handleBattleEvents(events);
    }

    scene.syncUnits(currentEngine.allies, currentEngine.enemies);
    scene.render(frameDt);

    const projected = scene.projectUnits(currentEngine.getAllUnits());
    currentHud.update(currentEngine, projected, frameDt);
    if (events.length > 0) {
      currentHud.emitFloatingEvents(events, projected);
    }

    if (currentEngine.finished && currentEngine.result && !battleOutcomeHandled) {
      battleOutcomeHandled = true;
      sfx.playOutcome(currentEngine.result.won);
      const outcome = store.applyMissionOutcome(currentEngine.mission, currentEngine.result);
      currentHud.showOutcomeModal(currentEngine, currentEngine.result, {
        xpGained: outcome.xpGained,
        creditsGained: outcome.creditsGained,
        intelGained: outcome.intelGained,
        droppedChipName: outcome.droppedChip?.name,
        triggerDilemma: outcome.triggerDilemma,
        squadGrowth: outcome.squadGrowth,
        unlockedOperatorName: outcome.unlockedOperatorName,
      });
    }
  } else {
    accumulator = 0;
    hitstopTimer = 0;
    scene.render(frameDt);
  }

  requestAnimationFrame(frame);
}

renderShell();
requestAnimationFrame(frame);
