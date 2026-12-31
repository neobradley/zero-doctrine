import { GENERALS, PLAYABLE_GENERALS } from '../data/generals';
import { OPERATORS, OPERATOR_MAP } from '../data/operators';
import {
  GENERAL_AFFINITIES,
  formatSynergyMod,
  getActiveOperatorBonds,
  getBestGeneralsForOperator,
  getGeneralAffinity,
  getOperatorBondsForUnit,
} from '../data/synergies';
import type { ChipSlotType, PlayableGeneralId } from '../data/types';
import {
  applySynergyMod,
  computeChipBonuses,
  computeEffectiveStats,
  computeUnitSynergyMod,
  getCorridorDiscount,
  getSynergyCount,
  scoreChip,
  xpNeededForLevel,
} from '../sim/stats';
import type { SaveStore } from '../store/saveStore';
import {
  chipDismantleRefund,
  formatChipDiffHtml,
  formatScaledChipBonus,
  rarityLabel,
} from './chipArmoryModal';
import { renderOperatorPortraitSvg } from './portraits';

export interface RosterCallbacks {
  onSelectGeneral(id: PlayableGeneralId): void;
  onSelectOperator(id: string): void;
  onToggleSquad(id: string): void;
  onTrainNext(id: string): void;
  onTrainMax(id: string): void;
  onTrainSquad(): void;
  onPromote(id: string): void;
  onRecruit(id: string): void;
  onToggleChipSlot(slot: 0 | 1 | 2 | null): void;
  onEquipChip(operatorId: string, slot: 0 | 1 | 2, chipId: string | null): void;
  onAutoEquipOperator(operatorId: string): void;
  onOpenChipArmory(): void;
  onForgeChip(slot: ChipSlotType): void;
  onDismantleChip(chipId: string): void;
  onQuickDeploy(): void;
}

const SLOT_META: { idx: 0 | 1 | 2; slot: ChipSlotType; label: string; short: string }[] = [
  { idx: 0, slot: 'spd', label: '機動 (SPD)', short: '機動' },
  { idx: 1, slot: 'pen', label: '穿甲/干擾', short: '穿甲' },
  { idx: 2, slot: 'shd', label: '護盾/反擊', short: '護盾' },
];

const FACTION_LABELS: Record<string, string> = {
  coalition: '聯邦',
  shadow: '暗影',
  pact: '重工',
  corridor: '走廊',
};

function findChipOwner(store: SaveStore, chipId: string): string | null {
  for (const [opId, prog] of Object.entries(store.data.operators)) {
    if (prog.chips.includes(chipId)) return opId;
  }
  return null;
}

function estimateMaxLevels(
  currentLevel: number,
  currentXp: number,
  xpPool: number,
  maxCap = 5,
): { levels: number; cost: number } {
  let lvl = currentLevel;
  let xp = currentXp;
  let pool = xpPool;
  let gained = 0;
  let cost = 0;
  while (lvl < 30 && gained < maxCap) {
    const need = Math.max(1, xpNeededForLevel(lvl) - xp);
    if (pool >= need) {
      pool -= need;
      cost += need;
      xp = 0;
      lvl += 1;
      gained += 1;
    } else {
      break;
    }
  }
  return { levels: gained, cost };
}

function estimateSquadUpgrade(store: SaveStore): { count: number; totalCost: number } {
  let pool = store.data.resources.xpPool;
  let count = 0;
  let totalCost = 0;
  const sorted = [...store.data.activeSquadIds].sort(
    (a, b) => (store.data.operators[a]?.level ?? 99) - (store.data.operators[b]?.level ?? 99),
  );
  for (const id of sorted) {
    const prog = store.data.operators[id];
    if (!prog || !prog.unlocked || prog.level >= 30) continue;
    const need = Math.max(1, xpNeededForLevel(prog.level) - prog.xp);
    if (pool >= need) {
      pool -= need;
      totalCost += need;
      count += 1;
    }
  }
  return { count, totalCost };
}

export function renderGeneralView(
  container: HTMLElement,
  store: SaveStore,
  cb: RosterCallbacks,
): void {
  const gen = GENERALS[store.data.selectedGeneralId];
  const squadIds = store.data.activeSquadIds;
  const squadSet = new Set(squadIds);
  const squadDefs = squadIds
    .map((id) => OPERATOR_MAP[id])
    .filter((d): d is NonNullable<typeof d> => Boolean(d));
  const synCount = getSynergyCount(squadDefs, gen.synergyFaction);

  const affinities = GENERAL_AFFINITIES[store.data.selectedGeneralId] ?? [];
  const matchedInSquad = affinities.filter((a) => squadSet.has(a.operatorId)).length;
  const activeBonds = getActiveOperatorBonds(squadIds);

  const forgeCost = store.getForgeCost();
  const canForge =
    store.data.resources.credits >= forgeCost.credits && store.data.resources.intel >= forgeCost.intel;
  const eliteOdds = store.data.resources.corridorHedging >= 20 ? 55 : 35;

  const genButtonsHtml = PLAYABLE_GENERALS.map(
    (g) => `
      <button class="gen-btn ${g.id === gen.id ? 'active' : ''}" data-gen="${g.id}">
        <div class="gen-btn-title">${g.callsign}</div>
        <div class="gen-btn-sub">${g.doctrineName}</div>
      </button>
    `,
  ).join('');

  const powersHtml = gen.powers
    .map(
      (p) => `
      <div class="power-row">
        <span class="power-tier">${p.label}</span>
        <div>
          <div class="power-info-name">${p.name}</div>
          <div class="power-info-desc">${p.shortDesc}${p.stockpileCost > 0 ? `（消耗庫存 ${p.stockpileCost}）` : '（免消耗）'}</div>
        </div>
      </div>
    `,
    )
    .join('');

  const affinitiesHtml = affinities
    .map((a) => {
      const op = OPERATOR_MAP[a.operatorId];
      if (!op) return '';
      const deployed = squadSet.has(a.operatorId);
      const tierLabel = a.tier === 'core' ? '★王牌' : '◆協同';
      return `
        <div class="affinity-row ${deployed ? 'active' : ''}">
          ${renderOperatorPortraitSvg(op.id, op.accentHex, 24)}
          <div class="affinity-body">
            <div class="affinity-top">
              <strong>${op.callsign}</strong>
              <span class="affinity-tier ${a.tier}">${tierLabel}</span>
              <span class="affinity-status ${deployed ? 'active' : ''}">${deployed ? '先發中 ✓' : '待命中'}</span>
            </div>
            <div class="synergy-bonus-line">${formatSynergyMod(a.bonus)}</div>
            <div class="affinity-desc">${a.title} · ${a.desc}</div>
          </div>
        </div>
      `;
    })
    .join('');

  const combosHtml =
    activeBonds.length > 0
      ? activeBonds
          .map(
            (b) => `
          <div class="combo-chip">
            <span class="combo-icon">${b.icon}</span>
            <div>
              <strong>${b.name}</strong>
              <div class="synergy-bonus-line">${formatSynergyMod(b.bonus)}</div>
              <span>${b.desc}</span>
            </div>
          </div>
        `,
          )
          .join('')
      : '<div class="combo-empty">目前先發尚無啟動的隊員特性搭檔；可於「小隊」分頁查看推薦搭檔組合。</div>';

  container.innerHTML = `
    <div class="roster-layout split-2col">
      <aside class="roster-panel" data-scroll-id="general-left">
        <div>
          <div class="mission-code">${gen.callsign}</div>
          <h2 class="section-title" style="margin-top:2px">${gen.doctrineName}</h2>
          <p class="mission-brief" style="margin-top:4px">${gen.doctrineDesc}</p>
        </div>
        <div class="gen-switch-row">${genButtonsHtml}</div>
        <div class="power-list">${powersHtml}</div>
      </aside>

      <div class="roster-stage-spacer">
        <div class="synergy-pill">
          ${gen.callsign} 指揮中心 · 適配先發 ${matchedInSquad}/4（羈絆充能 +${synCount * 6}%）
        </div>
        <div class="stage-hint">專屬 3D 將軍戰略投影 · 切換將軍即時變換背景</div>
      </div>

      <aside class="roster-panel" data-scroll-id="general-right">
        <div class="combo-panel">
          <div class="subpanel-head">
            <span>將軍專屬適配（實戰屬性加成）</span>
            <span>${matchedInSquad}/4 上陣</span>
          </div>
          <div class="affinity-list">${affinitiesHtml}</div>
        </div>

        <div class="combo-panel">
          <div class="subpanel-head">先發隊員特性搭檔（已啟動 ${activeBonds.length}）</div>
          <div class="combo-list">${combosHtml}</div>
        </div>

        <div class="forge-card">
          <div class="subpanel-head">
            <span>黑市戰術晶片鑄造</span>
            <span class="forge-odds">精英率 ${eliteOdds}%</span>
          </div>
          <div class="forge-cost">每次消耗 ${forgeCost.credits} CR · ${forgeCost.intel} 情報</div>
          <div class="forge-btn-row">
            ${SLOT_META.map(
              (m) => `<button type="button" class="forge-btn" data-forge="${m.slot}" ${canForge ? '' : 'disabled'}>鑄造${m.short}</button>`,
            ).join('')}
          </div>
        </div>

        <div style="display:flex;gap:8px">
          <button type="button" class="btn-secondary" style="flex:1" id="btn-open-armory">管理晶片庫 (${store.data.chipInventory.length})</button>
          <button type="button" class="btn-primary" style="flex:1.2" id="btn-quick-deploy">前往出擊</button>
        </div>
      </aside>
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>('[data-gen]').forEach((btn) => {
    btn.addEventListener('click', () => cb.onSelectGeneral(btn.dataset.gen as PlayableGeneralId));
  });

  container.querySelectorAll<HTMLButtonElement>('[data-forge]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const slot = btn.dataset.forge as ChipSlotType | undefined;
      if (slot) cb.onForgeChip(slot);
    });
  });

  container.querySelector('#btn-open-armory')?.addEventListener('click', () => cb.onOpenChipArmory());
  container.querySelector('#btn-quick-deploy')?.addEventListener('click', () => cb.onQuickDeploy());
}

export function renderSquadView(
  container: HTMLElement,
  store: SaveStore,
  selectedOperatorId: string,
  openChipSlot: 0 | 1 | 2 | null,
  cb: RosterCallbacks,
): void {
  const generalId = store.data.selectedGeneralId;
  const gen = GENERALS[generalId];
  const squadIds = store.data.activeSquadIds;
  const opDef = OPERATOR_MAP[selectedOperatorId] ?? OPERATORS[0];
  const opProg = store.data.operators[opDef.id];
  const baseStats = computeEffectiveStats(opDef, opProg, store.data.chipInventory);
  const syn = computeUnitSynergyMod(opDef.id, squadIds, generalId);
  const stats = applySynergyMod(baseStats, syn.total);
  const bonus = computeChipBonuses(opProg, store.data.chipInventory);
  const nextStats =
    opProg.level < 30
      ? applySynergyMod(
          computeEffectiveStats(opDef, { ...opProg, level: opProg.level + 1 }, store.data.chipInventory),
          syn.total,
        )
      : stats;

  const xpNeed = xpNeededForLevel(opProg.level);
  const xpToNext = store.getXpToNextLevel(opDef.id);
  const xpPct = Math.min(100, (opProg.xp / xpNeed) * 100);
  const maxEst = estimateMaxLevels(opProg.level, opProg.xp, store.data.resources.xpPool, 5);
  const squadEst = estimateSquadUpgrade(store);
  const isDeployed = squadIds.includes(opDef.id);
  const discount = getCorridorDiscount(store.data.resources.corridorHedging);
  const promoteIntel = 20 * opProg.stars;
  const promoteCredits = Math.round(400 * opProg.stars * discount);
  const recruitCost = Math.round((opDef.recruitCostCredits ?? 1800) * discount);

  const opButtonsHtml = OPERATORS.map((o) => {
    const p = store.data.operators[o.id];
    const dep = squadIds.includes(o.id);
    const aff = getGeneralAffinity(generalId, o.id);
    const affBadge = aff
      ? `<span class="op-aff-badge ${aff.tier}">${aff.tier === 'core' ? '★王牌' : '◆適配'}</span>`
      : '';
    return `
      <button
        class="op-pick-btn ${o.id === opDef.id ? 'selected' : ''} ${dep ? 'deployed' : ''} ${p.unlocked ? '' : 'locked'}"
        data-op="${o.id}"
        style="border-left: 3px solid ${o.accentHex}"
      >
        <div class="op-pick-top">
          ${renderOperatorPortraitSvg(o.id, o.accentHex, 26)}
          <div class="op-pick-info">
            <span class="op-pick-callsign">${o.callsign}</span>
            <span class="op-pick-role" style="color:${o.accentHex}">${o.roleShort}</span>
          </div>
          ${affBadge}
        </div>
        <span class="op-pick-meta">${p.unlocked ? `LV.${p.level} · ${dep ? '上陣' : '待命'}` : '未解鎖'}</span>
      </button>
    `;
  }).join('');

  const bestGenerals = getBestGeneralsForOperator(opDef.id);
  const coreRecs = bestGenerals
    .filter((x) => x.entry.tier === 'core')
    .map((x) => GENERALS[x.generalId].callsign)
    .join(' / ');
  const opBonds = getOperatorBondsForUnit(opDef.id, squadIds);

  const synergyCardHtml = `
    <div class="bond-card">
      <div class="subpanel-head">
        <span>將軍適配 &amp; 隊員搭檔特性</span>
        <span>${gen.callsign}</span>
      </div>
      <div class="affinity-current ${syn.generalAffinity ? syn.generalAffinity.tier : 'none'}">
        <div class="affinity-top">
          <strong>${
            syn.generalAffinity
              ? `${syn.generalAffinity.tier === 'core' ? '★王牌適配' : '◆協同適配'}：${syn.generalAffinity.title}`
              : '一般指揮（無專屬將軍加成）'
          }</strong>
          ${coreRecs ? `<span class="affinity-rec">王牌將軍：${coreRecs}</span>` : ''}
        </div>
        ${
          syn.generalAffinity
            ? `<div class="synergy-bonus-line">${formatSynergyMod(syn.generalAffinity.bonus)}</div>`
            : `<div class="affinity-desc">改派 ${coreRecs || '適配將軍'} 指揮可獲得實戰屬性加成</div>`
        }
      </div>
      <div class="bond-list">
        ${opBonds
          .map(({ bond, partnerId, active }) => {
            const partner = OPERATOR_MAP[partnerId];
            return `
              <div class="bond-row ${active ? 'active' : 'inactive'}">
                <div class="bond-row-head">
                  <span>${bond.icon} <strong>${bond.name}</strong>（搭檔 ${partner?.callsign ?? partnerId}）</span>
                  <span class="bond-state">${active ? '已啟動 ✓' : `編入 ${partner?.callsign ?? partnerId} 啟動`}</span>
                </div>
                <div class="synergy-bonus-line">${formatSynergyMod(bond.bonus)}</div>
              </div>
            `;
          })
          .join('')}
      </div>
    </div>
  `;

  const chipMap = new Map(store.data.chipInventory.map((c) => [c.id, c]));

  const chipRowsHtml = SLOT_META.map(({ idx, label }) => {
    const equippedId = opProg.chips[idx];
    const chip = equippedId ? chipMap.get(equippedId) : undefined;
    const isOpen = openChipSlot === idx;
    const enhLvl = chip?.enhanceLevel ?? 0;
    return `
      <button
        type="button"
        class="chip-slot-btn ${isOpen ? 'open' : ''} ${chip ? `filled rarity-${chip.rarity}` : ''}"
        data-open-slot="${idx}"
        ${opProg.unlocked ? '' : 'disabled'}
      >
        <div class="chip-slot-head">
          <span class="chip-slot-label">${label}</span>
          <span class="chip-slot-action">${isOpen ? '收合 ▴' : chip ? '更換 ▾' : '裝備 ▾'}</span>
        </div>
        <div class="chip-slot-name">
          ${chip ? `${chip.name}${enhLvl > 0 ? ` <span class="enhance-badge">+${enhLvl}</span>` : ''}` : '未裝備 · 點擊選擇晶片'}
        </div>
        ${chip ? `<div class="chip-slot-summary">${formatScaledChipBonus(chip)}</div>` : ''}
      </button>
    `;
  }).join('');

  let drawerHtml = '';
  if (opProg.unlocked && openChipSlot !== null) {
    const meta = SLOT_META[openChipSlot];
    const equippedId = opProg.chips[openChipSlot];
    const equippedChip = equippedId ? chipMap.get(equippedId) : undefined;
    const compatible = store.data.chipInventory
      .filter((c) => c.slot === meta.slot)
      .sort((a, b) => {
        const aOwner = findChipOwner(store, a.id);
        const bOwner = findChipOwner(store, b.id);
        const rank = (id: string, owner: string | null) => (id === equippedId ? 0 : !owner ? 1 : 2);
        const rDiff = rank(a.id, aOwner) - rank(b.id, bOwner);
        if (rDiff !== 0) return rDiff;
        return scoreChip(b, opDef) - scoreChip(a, opDef);
      });
    const optionsHtml = compatible
      .map((c) => {
        const ownerId = findChipOwner(store, c.id);
        const isCurrent = c.id === equippedId;
        const otherOwner = ownerId && ownerId !== opDef.id ? OPERATOR_MAP[ownerId]?.callsign ?? ownerId : null;
        const enhLvl = c.enhanceLevel ?? 0;
        const ownerTag = isCurrent
          ? '<span class="chip-owner-tag current">裝備中</span>'
          : otherOwner
            ? `<span class="chip-owner-tag in-use">由 ${otherOwner} 裝備中（點擊轉移）</span>`
            : '<span class="chip-owner-tag free">可使用</span>';
        const dismantleBtn = !ownerId
          ? `<button type="button" class="chip-dismantle-btn" data-dismantle-chip="${c.id}">拆解 +${chipDismantleRefund(c)}CR</button>`
          : '';
        return `
          <div class="chip-option-row">
            <button
              type="button"
              class="chip-option-btn rarity-${c.rarity} ${isCurrent ? 'equipped' : ''} ${otherOwner ? 'in-use' : ''}"
              data-pick-chip="${c.id}"
            >
              <div class="chip-opt-top">
                <strong>${c.name}${enhLvl > 0 ? ` <span class="enhance-badge">+${enhLvl}</span>` : ''}</strong>
                <span class="chip-rarity-pill rarity-${c.rarity}">${rarityLabel(c.rarity)}</span>
              </div>
              <div class="chip-opt-bonus">${formatScaledChipBonus(c)}</div>
              ${formatChipDiffHtml(c, equippedChip)}
              <div class="chip-opt-foot">${ownerTag}</div>
            </button>
            ${dismantleBtn}
          </div>
        `;
      })
      .join('');

    drawerHtml = `
      <div class="chip-picker-drawer" aria-label="${meta.label} 晶片選擇">
        <div class="chip-drawer-head">
          <span>選擇「${meta.label}」晶片</span>
          <button type="button" class="chip-close-btn" id="btn-close-chip-drawer">關閉</button>
        </div>
        ${
          equippedId
            ? '<button type="button" class="chip-unequip-btn" data-pick-chip="">卸下目前晶片</button>'
            : ''
        }
        <div class="chip-option-list" data-scroll-id="chip-drawer-list">
          ${optionsHtml || '<div class="chip-slot-summary">目前無可用晶片，可於「將軍」頁黑市鑄造</div>'}
        </div>
      </div>
    `;
  }

  const openingShield = stats.openingShield ?? 0;
  const hpBoost = stats.hp - (baseStats.hp - bonus.hp);
  const atkBoost = stats.atk - (baseStats.atk - bonus.atk);
  const spdBoost = stats.spd - (baseStats.spd - bonus.spd);
  const penBoost = Math.round((stats.pen - (baseStats.pen - bonus.pen)) * 100);
  const potBoost = Math.round((stats.pot - (baseStats.pot - bonus.pot)) * 100);
  const ctrBoost = Math.round((stats.counterChance - (baseStats.counterChance - bonus.counterChance)) * 100);

  const canTrainAny = opProg.level < 30 && store.data.resources.xpPool > 0;
  const trainNextLabel =
    opProg.level >= 30
      ? '已滿級 LV.30'
      : store.data.resources.xpPool >= xpToNext
        ? `+1 LV（${xpToNext} XP）`
        : store.data.resources.xpPool > 0
          ? `注入剩餘（${store.data.resources.xpPool} XP）`
          : `需要 ${xpToNext} XP`;
  const trainMaxLabel =
    maxEst.levels > 0
      ? `連升 MAX (+${maxEst.levels} LV)`
      : opProg.level >= 30
        ? '已滿級'
        : 'XP 不足';

  const unlockHint =
    opDef.id === 'cinder'
      ? `通關 OPS 1-3 自動解鎖；或立即以軍費 ${recruitCost} CR 招募。`
      : `完成 OPS 1-2 並選擇「共享海事情報」免費解鎖；或走廊傾向 ≥ +20 時以軍費 ${recruitCost} CR 招募。`;

  container.innerHTML = `
    <div class="roster-layout split-2col">
      <aside class="roster-panel" data-scroll-id="squad-picker">
        <div class="squad-upgrade-bar">
          <button type="button" class="squad-levelup-btn" id="btn-train-squad" ${squadEst.count > 0 ? '' : 'disabled'}>
            <span>先發均升 +1 LV</span>
            <strong>${squadEst.count > 0 ? `${squadEst.count} 員 · ${squadEst.totalCost} XP` : 'XP 不足'}</strong>
          </button>
          <span class="xp-pool-pill">XP 池 ${store.data.resources.xpPool}</span>
        </div>

        <div class="op-grid">${opButtonsHtml}</div>

        <div style="display:flex;gap:8px;margin-top:auto">
          <button type="button" class="btn-secondary" style="flex:1" id="btn-open-armory-left">管理晶片庫 (${store.data.chipInventory.length})</button>
          <button type="button" class="btn-primary" style="flex:1" id="btn-quick-deploy-left">前往出擊</button>
        </div>
      </aside>

      <div class="roster-stage-spacer">
        <div class="synergy-pill">
          目前選中：${opDef.callsign} · ${isDeployed ? '先發上陣' : '待命'}
        </div>
        <div class="stage-hint">即時 3D 模型聚光預覽</div>
      </div>

      <aside class="roster-panel" data-scroll-id="squad-detail">
        <div class="op-header-card">
          ${renderOperatorPortraitSvg(opDef.id, opDef.accentHex, 44)}
          <div class="op-header-main">
            <div class="op-header-top">
              <strong>${opDef.callsign} · ${opDef.name}</strong>
              <span class="faction-pill">${FACTION_LABELS[opDef.faction] ?? opDef.faction}</span>
            </div>
            <div class="op-header-sub">${opDef.originFlavor} · ${opDef.role}</div>
            <div style="color:var(--amber);font-size:12px">${'★'.repeat(opProg.stars)}${'☆'.repeat(5 - opProg.stars)}</div>
          </div>
        </div>

        <div class="passive-box" style="border-left-color:${opDef.accentHex}">
          <div class="passive-head">
            <span class="passive-tag" style="color:${opDef.accentHex}">專屬天賦</span>
            <strong>${opDef.passiveName}</strong>
          </div>
          <div class="passive-desc">${opDef.passiveDesc}</div>
        </div>

        ${synergyCardHtml}

        ${
          opProg.unlocked
            ? `
              <div class="meter-block">
                <div class="meter-head">
                  <span class="meter-title">實戰等級 LV.${opProg.level}</span>
                  <span class="meter-value">${opProg.xp} / ${xpNeed} XP</span>
                </div>
                <div class="meter-track"><div class="meter-fill cyan" style="width:${xpPct}%"></div></div>
                ${
                  opProg.level < 30
                    ? `<div class="next-lvl-preview">下級預覽：HP +${nextStats.hp - stats.hp} · ATK +${nextStats.atk - stats.atk} · SPD +${nextStats.spd - stats.spd}</div>`
                    : `<div class="next-lvl-preview">已達最高等級 LV.30</div>`
                }
              </div>

              <div class="xp-upgrade-bar">
                <button class="btn-secondary" id="btn-train-next" ${canTrainAny ? '' : 'disabled'}>${trainNextLabel}</button>
                <button class="btn-secondary" id="btn-train-max" ${maxEst.levels > 0 ? '' : 'disabled'}>${trainMaxLabel}</button>
              </div>

              <div class="stat-grid">
                <div class="stat-cell"><span>HP</span><strong>${stats.hp}</strong>${hpBoost > 0 ? `<em class="stat-delta">+${hpBoost}</em>` : ''}</div>
                <div class="stat-cell"><span>ATK</span><strong>${stats.atk}</strong>${atkBoost > 0 ? `<em class="stat-delta">+${atkBoost}</em>` : ''}</div>
                <div class="stat-cell"><span>SPD</span><strong>${stats.spd}</strong>${spdBoost > 0 ? `<em class="stat-delta">+${spdBoost}</em>` : ''}</div>
                <div class="stat-cell"><span>穿甲 PEN</span><strong>${Math.round(stats.pen * 100)}%</strong>${penBoost > 0 ? `<em class="stat-delta">+${penBoost}%</em>` : ''}</div>
                <div class="stat-cell"><span>干擾 POT</span><strong>${Math.round(stats.pot * 100)}%</strong>${potBoost > 0 ? `<em class="stat-delta">+${potBoost}%</em>` : ''}</div>
                <div class="stat-cell"><span>反擊 CTR</span><strong>${Math.round(stats.counterChance * 100)}%</strong>${ctrBoost > 0 ? `<em class="stat-delta">+${ctrBoost}%</em>` : ''}</div>
              </div>
              ${openingShield > 0 ? `<div class="opening-shield-pill">開場護盾 +${openingShield}（晶片與羈絆加成）</div>` : ''}

              <div class="chip-toolbar">
                <button type="button" class="btn-secondary chip-toolbar-btn" id="btn-auto-equip-op">一鍵最佳配裝</button>
                <button type="button" class="btn-secondary chip-toolbar-btn" id="btn-open-armory">管理晶片庫 (${store.data.chipInventory.length})</button>
              </div>
              <div class="chip-slot-list">${chipRowsHtml}</div>
              ${drawerHtml}

              <div style="display:flex;flex-direction:column;gap:6px">
                ${opDef.skills
                  .map(
                    (sk) => `
                    <div class="skill-mini">
                      <strong>${sk.name}</strong>（CD ${sk.cooldown}）：${sk.shortDesc}
                    </div>`,
                  )
                  .join('')}
              </div>

              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button class="btn-secondary" style="flex:1" id="btn-promote" ${opProg.stars >= 5 || store.data.resources.intel < promoteIntel || store.data.resources.credits < promoteCredits ? 'disabled' : ''}>升星 (${promoteIntel} 情報 / ${promoteCredits} CR)</button>
              </div>
              <div style="display:flex;gap:8px">
                <button class="btn-ghost" style="flex:1" id="btn-toggle-squad">${isDeployed ? '移出先發' : '編入先發'}</button>
                <button class="btn-primary" style="flex:1.4" id="btn-quick-deploy">前往出擊</button>
              </div>
            `
            : `
              <p class="mission-brief">${opDef.bio}</p>
              <div class="event-banner">
                <div class="event-tag">解鎖條件</div>
                <div class="event-desc">${unlockHint}</div>
              </div>
              <button class="btn-primary" id="btn-recruit-op" ${store.data.resources.corridorHedging >= (opDef.recruitMinHedging ?? -100) && store.data.resources.credits >= recruitCost ? '' : 'disabled'}>立即招募（${recruitCost} CR）</button>
            `
        }
      </aside>
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>('[data-op]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.op) cb.onSelectOperator(btn.dataset.op);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-open-slot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.openSlot) as 0 | 1 | 2;
      cb.onToggleChipSlot(openChipSlot === idx ? null : idx);
    });
  });

  container.querySelector('#btn-close-chip-drawer')?.addEventListener('click', () => {
    cb.onToggleChipSlot(null);
  });

  container.querySelector('#btn-auto-equip-op')?.addEventListener('click', () => {
    cb.onAutoEquipOperator(opDef.id);
  });

  container.querySelector('#btn-open-armory')?.addEventListener('click', () => cb.onOpenChipArmory());
  container.querySelector('#btn-open-armory-left')?.addEventListener('click', () => cb.onOpenChipArmory());

  container.querySelectorAll<HTMLButtonElement>('[data-pick-chip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (openChipSlot === null) return;
      const chipId = btn.dataset.pickChip || null;
      cb.onEquipChip(opDef.id, openChipSlot, chipId);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-dismantle-chip]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const cid = btn.dataset.dismantleChip;
      if (cid) cb.onDismantleChip(cid);
    });
  });

  container.querySelector('#btn-train-next')?.addEventListener('click', () => cb.onTrainNext(opDef.id));
  container.querySelector('#btn-train-max')?.addEventListener('click', () => cb.onTrainMax(opDef.id));
  container.querySelector('#btn-train-squad')?.addEventListener('click', () => cb.onTrainSquad());
  container.querySelector('#btn-promote')?.addEventListener('click', () => cb.onPromote(opDef.id));
  container.querySelector('#btn-toggle-squad')?.addEventListener('click', () => cb.onToggleSquad(opDef.id));
  container.querySelector('#btn-recruit-op')?.addEventListener('click', () => cb.onRecruit(opDef.id));
  container.querySelector('#btn-quick-deploy')?.addEventListener('click', () => cb.onQuickDeploy());
  container.querySelector('#btn-quick-deploy-left')?.addEventListener('click', () => cb.onQuickDeploy());
}
