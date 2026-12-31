import { OPERATOR_MAP } from '../data/operators';
import type { ChipItem, ChipSlotType, OperatorDef } from '../data/types';
import { getScaledChipStats, scoreChip } from '../sim/stats';
import type { SaveStore } from '../store/saveStore';

export type ArmoryFilter = 'all' | 'spd' | 'pen' | 'shd' | 'free';
export type ArmorySort = 'score' | 'rarity';

export interface ChipArmoryState {
  filter: ArmoryFilter;
  sort: ArmorySort;
  lastForgedId: string | null;
}

export interface ChipArmoryCallbacks {
  onClose(): void;
  onFilterChange(filter: ArmoryFilter): void;
  onSortChange(sort: ArmorySort): void;
  onEquipChip(operatorId: string, slot: 0 | 1 | 2, chipId: string | null): void;
  onUpgradeChip(chipId: string): void;
  onDismantleChip(chipId: string): void;
  onForgeChip(slot: ChipSlotType): void;
  onAutoEquipSquad(): void;
  onDismantleUnused(rarity: 'common' | 'rare'): void;
}

const SLOT_INDEX_MAP: Record<ChipSlotType, 0 | 1 | 2> = {
  spd: 0,
  pen: 1,
  shd: 2,
};

const SLOT_SHORT_LABELS: Record<ChipSlotType, string> = {
  spd: '機動',
  pen: '穿甲',
  shd: '護盾',
};

const RARITY_ORDER: Record<ChipItem['rarity'], number> = {
  mythic: 4,
  elite: 3,
  rare: 2,
  common: 1,
};

export function rarityLabel(rarity: ChipItem['rarity']): string {
  switch (rarity) {
    case 'mythic':
      return '傳說';
    case 'elite':
      return '精英';
    case 'rare':
      return '稀有';
    default:
      return '制式';
  }
}

export function chipDismantleRefund(c: ChipItem): number {
  const base =
    c.rarity === 'mythic'
      ? 650
      : c.rarity === 'elite'
        ? 400
        : c.rarity === 'rare'
          ? 260
          : 180;
  return base + (c.enhanceLevel ?? 0) * 120;
}

export function formatScaledChipBonus(c: ChipItem): string {
  const s = getScaledChipStats(c);
  const parts: string[] = [];
  if (s.spd) parts.push(`SPD+${s.spd}`);
  if (s.atk) parts.push(`ATK+${s.atk}`);
  if (s.pen) parts.push(`穿甲+${Math.round(s.pen * 100)}%`);
  if (s.pot) parts.push(`干擾+${Math.round(s.pot * 100)}%`);
  if (s.hp) parts.push(`HP+${s.hp}`);
  if (s.shield) parts.push(`護盾+${s.shield}`);
  if (s.counterChance) parts.push(`反擊+${Math.round(s.counterChance * 100)}%`);
  return parts.join(' · ') || '基礎模組';
}

export function formatChipDiffHtml(candidate: ChipItem, current: ChipItem | undefined): string {
  if (current && candidate.id === current.id) return '';
  const a = getScaledChipStats(candidate);
  const b = current
    ? getScaledChipStats(current)
    : { spd: 0, atk: 0, pen: 0, pot: 0, hp: 0, shield: 0, counterChance: 0 };
  const diffs: { label: string; delta: number; pct?: boolean }[] = [
    { label: 'SPD', delta: a.spd - b.spd },
    { label: 'ATK', delta: a.atk - b.atk },
    { label: '穿甲', delta: Math.round((a.pen - b.pen) * 100), pct: true },
    { label: '干擾', delta: Math.round((a.pot - b.pot) * 100), pct: true },
    { label: 'HP', delta: a.hp - b.hp },
    { label: '護盾', delta: a.shield - b.shield },
    { label: '反擊', delta: Math.round((a.counterChance - b.counterChance) * 100), pct: true },
  ];
  const pills = diffs
    .filter((d) => d.delta !== 0)
    .map((d) => {
      const cls = d.delta > 0 ? 'stat-diff-pos' : 'stat-diff-neg';
      const sign = d.delta > 0 ? '+' : '';
      return `<span class="${cls}">${d.label}${sign}${d.delta}${d.pct ? '%' : ''}</span>`;
    });
  return pills.length ? `<div class="chip-diff-row">${pills.join('')}</div>` : '';
}

function findChipOwner(store: SaveStore, chipId: string): string | null {
  for (const [opId, prog] of Object.entries(store.data.operators)) {
    if (prog.chips.includes(chipId)) return opId;
  }
  return null;
}

export function renderChipArmoryModal(
  container: HTMLElement,
  store: SaveStore,
  selectedOpId: string,
  state: ChipArmoryState,
  cb: ChipArmoryCallbacks,
): void {
  const existing = container.querySelector('.armory-backdrop');
  if (existing) existing.remove();

  const opDef: OperatorDef | undefined = OPERATOR_MAP[selectedOpId];
  const opProg = opDef ? store.data.operators[opDef.id] : undefined;
  const chipMap = new Map(store.data.chipInventory.map((c) => [c.id, c]));

  const ownerMap = new Map<string, string>();
  for (const c of store.data.chipInventory) {
    const o = findChipOwner(store, c.id);
    if (o) ownerMap.set(c.id, o);
  }

  const unusedCommonCount = store.data.chipInventory.filter(
    (c) => c.rarity === 'common' && !ownerMap.has(c.id),
  ).length;
  const unusedRareCount = store.data.chipInventory.filter(
    (c) => c.rarity === 'rare' && !ownerMap.has(c.id),
  ).length;

  const forgeCost = store.getForgeCost();
  const canForge =
    store.data.resources.credits >= forgeCost.credits &&
    store.data.resources.intel >= forgeCost.intel;
  const eliteOdds = store.data.resources.corridorHedging >= 20 ? 55 : 35;

  const filtered = store.data.chipInventory.filter((c) => {
    if (state.filter === 'all') return true;
    if (state.filter === 'free') return !ownerMap.has(c.id);
    return c.slot === state.filter;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (state.sort === 'rarity') {
      const rDiff = RARITY_ORDER[b.rarity] - RARITY_ORDER[a.rarity];
      if (rDiff !== 0) return rDiff;
      return scoreChip(b, opDef) - scoreChip(a, opDef);
    }
    return scoreChip(b, opDef) - scoreChip(a, opDef);
  });

  const cardsHtml = sorted
    .map((c) => {
      const ownerId = ownerMap.get(c.id) ?? null;
      const ownerName = ownerId ? OPERATOR_MAP[ownerId]?.callsign ?? ownerId : null;
      const slotIdx = SLOT_INDEX_MAP[c.slot];
      const isSelectedOwner = ownerId === selectedOpId;
      const currentEquippedId = opProg?.chips[slotIdx] ?? null;
      const currentEquipped = currentEquippedId ? chipMap.get(currentEquippedId) : undefined;
      const enhLvl = c.enhanceLevel ?? 0;
      const upCost = store.getChipUpgradeCost(c.id);
      const canUpgrade = enhLvl < 5 && store.data.resources.credits >= upCost;
      const isNew = state.lastForgedId === c.id;
      const diffHtml = opProg?.unlocked ? formatChipDiffHtml(c, currentEquipped) : '';
      const score = scoreChip(c, opDef);

      const ownerTag = isSelectedOwner
        ? '<span class="chip-owner-tag current">目前幹員裝備中</span>'
        : ownerName
          ? `<span class="chip-owner-tag in-use">${ownerName} 裝備中</span>`
          : '<span class="chip-owner-tag free">閒置可用</span>';

      const equipBtnLabel = isSelectedOwner
        ? '卸下'
        : ownerName
          ? '轉移裝備'
          : '裝備';

      return `
        <article class="armory-card rarity-${c.rarity} ${isSelectedOwner ? 'is-equipped' : ''}">
          <div class="armory-card-head">
            <div class="armory-card-title">
              <strong>${c.name}</strong>
              ${enhLvl > 0 ? `<span class="enhance-badge">+${enhLvl}</span>` : ''}
              ${isNew ? '<span class="new-badge">NEW</span>' : ''}
            </div>
            <span class="chip-rarity-pill rarity-${c.rarity}">${rarityLabel(c.rarity)}</span>
          </div>
          <div class="armory-card-meta">
            <span>${SLOT_SHORT_LABELS[c.slot]}槽位</span>
            <span>戰力評分 ${score}</span>
          </div>
          <div class="armory-card-stats">${formatScaledChipBonus(c)}</div>
          ${diffHtml}
          <div class="armory-card-owner">${ownerTag}</div>
          <div class="armory-card-actions">
            ${
              opProg?.unlocked
                ? `<button type="button" class="armory-btn primary" data-arm-equip="${c.id}" data-arm-slot="${slotIdx}" data-arm-unequip="${isSelectedOwner ? '1' : '0'}">${equipBtnLabel}</button>`
                : ''
            }
            <button type="button" class="armory-btn upgrade" data-arm-up="${c.id}" ${canUpgrade ? '' : 'disabled'}>
              ${enhLvl >= 5 ? '已滿 +5' : `強化 +1 (${upCost} CR)`}
            </button>
            ${
              !ownerId
                ? `<button type="button" class="armory-btn danger" data-arm-dis="${c.id}">拆解 +${chipDismantleRefund(c)}</button>`
                : ''
            }
          </div>
        </article>
      `;
    })
    .join('');

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop armory-backdrop';
  backdrop.innerHTML = `
    <div class="modal-card chip-armory-modal" data-scroll-id="armory-modal" role="dialog" aria-label="戰術晶片庫與強化">
      <div class="armory-header">
        <div>
          <div class="mission-code">TACTICAL CHIP ARMORY · 軍費 ${store.data.resources.credits} CR · 情報 ${store.data.resources.intel}</div>
          <h2 class="modal-title" style="margin-top:2px">晶片庫與強化（${store.data.chipInventory.length}）</h2>
          <p class="modal-sub" style="margin:2px 0 0">比對基準：${opDef ? `${opDef.callsign}（${opDef.roleShort}）` : '無'} · 每級強化 +12% 屬性（最高 +5）</p>
        </div>
        <button type="button" class="chip-close-btn" id="arm-close">關閉</button>
      </div>

      <div class="armory-batch-strip">
        <button type="button" class="btn-primary armory-compact-btn" id="arm-auto-squad">先發全隊最佳配裝</button>
        <button type="button" class="btn-secondary armory-compact-btn" id="arm-dis-common" ${unusedCommonCount > 0 ? '' : 'disabled'}>拆解閒置制式 (${unusedCommonCount})</button>
        <button type="button" class="btn-secondary armory-compact-btn" id="arm-dis-rare" ${unusedRareCount > 0 ? '' : 'disabled'}>拆解閒置稀有 (${unusedRareCount})</button>
        <div class="armory-forge-inline">
          <span class="armory-forge-hint">鑄造 ${forgeCost.credits}CR/${forgeCost.intel}情 (精英${eliteOdds}%)</span>
          ${(['spd', 'pen', 'shd'] as ChipSlotType[])
            .map(
              (s) =>
                `<button type="button" class="forge-btn armory-forge-btn" data-arm-forge="${s}" ${canForge ? '' : 'disabled'}>+${SLOT_SHORT_LABELS[s]}</button>`,
            )
            .join('')}
        </div>
      </div>

      <div class="armory-filter-bar">
        <div class="armory-pills">
          ${(
            [
              ['all', '全部'],
              ['spd', '機動'],
              ['pen', '穿甲'],
              ['shd', '護盾'],
              ['free', '閒置'],
            ] as [ArmoryFilter, string][]
          )
            .map(
              ([id, lbl]) =>
                `<button type="button" class="armory-filter-pill ${state.filter === id ? 'active' : ''}" data-arm-filter="${id}">${lbl}</button>`,
            )
            .join('')}
        </div>
        <div class="armory-pills">
          <button type="button" class="armory-filter-pill ${state.sort === 'score' ? 'active' : ''}" data-arm-sort="score">戰力排序</button>
          <button type="button" class="armory-filter-pill ${state.sort === 'rarity' ? 'active' : ''}" data-arm-sort="rarity">稀有度排序</button>
        </div>
      </div>

      <div class="armory-grid" data-scroll-id="armory-grid">
        ${cardsHtml || '<div class="armory-empty">此篩選條件下尚無晶片，可點擊上方鑄造或切換「全部」。</div>'}
      </div>
    </div>
  `;

  container.appendChild(backdrop);

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) cb.onClose();
  });
  backdrop.querySelector('#arm-close')?.addEventListener('click', () => cb.onClose());
  backdrop.querySelector('#arm-auto-squad')?.addEventListener('click', () => cb.onAutoEquipSquad());
  backdrop.querySelector('#arm-dis-common')?.addEventListener('click', () => cb.onDismantleUnused('common'));
  backdrop.querySelector('#arm-dis-rare')?.addEventListener('click', () => cb.onDismantleUnused('rare'));

  backdrop.querySelectorAll<HTMLButtonElement>('[data-arm-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      cb.onFilterChange(btn.dataset.armFilter as ArmoryFilter);
    });
  });

  backdrop.querySelectorAll<HTMLButtonElement>('[data-arm-sort]').forEach((btn) => {
    btn.addEventListener('click', () => {
      cb.onSortChange(btn.dataset.armSort as ArmorySort);
    });
  });

  backdrop.querySelectorAll<HTMLButtonElement>('[data-arm-forge]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const slot = btn.dataset.armForge as ChipSlotType | undefined;
      if (slot) cb.onForgeChip(slot);
    });
  });

  backdrop.querySelectorAll<HTMLButtonElement>('[data-arm-equip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cid = btn.dataset.armEquip;
      const slot = Number(btn.dataset.armSlot) as 0 | 1 | 2;
      const unequip = btn.dataset.armUnequip === '1';
      if (cid) cb.onEquipChip(selectedOpId, slot, unequip ? null : cid);
    });
  });

  backdrop.querySelectorAll<HTMLButtonElement>('[data-arm-up]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cid = btn.dataset.armUp;
      if (cid) cb.onUpgradeChip(cid);
    });
  });

  backdrop.querySelectorAll<HTMLButtonElement>('[data-arm-dis]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cid = btn.dataset.armDis;
      if (cid) cb.onDismantleChip(cid);
    });
  });
}
