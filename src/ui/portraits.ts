import type { GeneralId, PlayableGeneralId } from '../data/types';

export function renderOperatorPortraitSvg(defId: string, accentHex: string, size = 36): string {
  // Pure layered solid/alpha vector bust silhouettes (NO <defs> IDs to prevent DOM ID collisions)
  const bust = (() => {
    switch (defId) {
      case 'fogbell':
        // FAST helmet + 4 cyan GPNVG-18 lenses + comms headset + tactical shoulders
        return `
          <path d="M5 46 L9 34 L18 30 L30 30 L39 34 L43 46 Z" fill="#172a42"/>
          <path d="M12 31 L18 30 L24 38 L30 30 L36 31 L39 46 L9 46 Z" fill="#1f3b5c" opacity="0.85"/>
          <path d="M14 37 H34" stroke="${accentHex}" stroke-width="2" opacity="0.75"/>
          <path d="M6 36 L15 31 L17 37 L7 42 Z" fill="${accentHex}" opacity="0.85"/>
          <path d="M42 36 L33 31 L31 37 L41 42 Z" fill="${accentHex}" opacity="0.85"/>
          <rect x="20" y="26" width="8" height="7" rx="2" fill="#0f172a"/>
          <ellipse cx="24" cy="21" rx="8.5" ry="9.5" fill="#111827"/>
          <rect x="13" y="16" width="3.5" height="8" rx="1.5" fill="#334155"/>
          <rect x="31.5" y="16" width="3.5" height="8" rx="1.5" fill="#334155"/>
          <path d="M13 18 C13 9, 35 9, 35 18 L33 21 L15 21 Z" fill="#1c3554" stroke="#60a5fa" stroke-opacity="0.45" stroke-width="0.9"/>
          <rect x="14.5" y="17.5" width="19" height="5.5" rx="2" fill="#0a0f18" stroke="${accentHex}" stroke-width="0.9"/>
          <circle cx="17.8" cy="20.2" r="2.1" fill="${accentHex}"/>
          <circle cx="22.1" cy="20.2" r="2.1" fill="${accentHex}"/>
          <circle cx="25.9" cy="20.2" r="2.1" fill="${accentHex}"/>
          <circle cx="30.2" cy="20.2" r="2.1" fill="${accentHex}"/>
          <circle cx="17.4" cy="19.8" r="0.7" fill="#e0f2fe"/>
          <circle cx="21.7" cy="19.8" r="0.7" fill="#e0f2fe"/>
          <circle cx="25.5" cy="19.8" r="0.7" fill="#e0f2fe"/>
          <circle cx="29.8" cy="19.8" r="0.7" fill="#e0f2fe"/>
        `;
      case 'ghostband':
        // Sleek recon AR visor + twin angled radar dishes/antennae + high collar
        return `
          <path d="M7 22 L15 10 L17 20 Z" fill="${accentHex}" opacity="0.32" stroke="${accentHex}" stroke-width="1"/>
          <path d="M41 22 L33 10 L31 20 Z" fill="${accentHex}" opacity="0.32" stroke="${accentHex}" stroke-width="1"/>
          <line x1="35" y1="8" x2="34" y2="20" stroke="#99f6e4" stroke-width="1.3" stroke-linecap="round"/>
          <circle cx="35" cy="7" r="1.4" fill="${accentHex}"/>
          <path d="M6 46 L10 34 L19 29 L29 29 L38 34 L42 46 Z" fill="#103644"/>
          <path d="M14 28 H34 L36 37 L24 41 L12 37 Z" fill="#0b222c" stroke="${accentHex}" stroke-opacity="0.55" stroke-width="1"/>
          <path d="M17 35 H31" stroke="${accentHex}" stroke-width="1.6" opacity="0.8"/>
          <ellipse cx="24" cy="20" rx="8.2" ry="9" fill="#0c1a24"/>
          <path d="M14 19 C14 9.5, 34 9.5, 34 19 L33 21 L15 21 Z" fill="#124354"/>
          <path d="M15 18.5 Q24 21 33 18.5 L32 23.5 Q24 25.5 16 23.5 Z" fill="${accentHex}" opacity="0.92"/>
          <path d="M17 20 Q24 22 31 20" stroke="#ccfbf1" stroke-width="1.2" fill="none" opacity="0.9"/>
        `;
      case 'anvil':
        // Juggernaut helmet + broad pauldrons + glowing visor strip + ballistic shield corner
        return `
          <path d="M3 46 L6 31 L18 28 L30 28 L42 31 L45 46 Z" fill="#1e3852"/>
          <path d="M3 33 L14 29 L16 40 L4 44 Z" fill="#2e5377" stroke="#93c5fd" stroke-opacity="0.5" stroke-width="1"/>
          <path d="M45 33 L34 29 L32 40 L44 44 Z" fill="#2e5377" stroke="#93c5fd" stroke-opacity="0.5" stroke-width="1"/>
          <path d="M1 24 L13 21 L15 46 L1 46 Z" fill="#102030" stroke="${accentHex}" stroke-width="1.6"/>
          <rect x="3.5" y="26" width="8.5" height="3.2" rx="1" fill="#93c5fd"/>
          <ellipse cx="25" cy="19.5" rx="9" ry="9.5" fill="#111924"/>
          <path d="M14 20 C14 9, 36 9, 36 20 L35 26 L15 26 Z" fill="#1e3a52" stroke="#60a5fa" stroke-opacity="0.55" stroke-width="1"/>
          <rect x="16.5" y="16.5" width="17" height="4.2" rx="1.4" fill="${accentHex}"/>
          <rect x="18" y="17.3" width="14" height="1.4" rx="0.7" fill="#e0f2fe"/>
          <rect x="19" y="22.5" width="12" height="3.5" rx="1" fill="#0c1520"/>
        `;
      case 'viper':
        // Sculpted tactical ghillie hood + glowing amber monocle + rail rifle barrel silhouette
        return `
          <line x1="29" y1="45" x2="43" y2="12" stroke="#111827" stroke-width="4.2" stroke-linecap="round"/>
          <line x1="31" y1="42" x2="42" y2="14" stroke="${accentHex}" stroke-width="1.2" opacity="0.85"/>
          <path d="M4 46 L10 31 L20 27 L28 27 L38 31 L42 46 Z" fill="#2d372b"/>
          <path d="M7 46 L13 32 L24 37 L35 32 L39 46 Z" fill="#3a4735" opacity="0.85"/>
          <path d="M12 29 C11 10, 37 10, 36 29 L33 34 L15 34 Z" fill="#273226" stroke="#849b74" stroke-opacity="0.4" stroke-width="1"/>
          <ellipse cx="24" cy="21" rx="7.6" ry="8.5" fill="#131912"/>
          <path d="M16 24 Q24 27 32 24 L31 29 L17 29 Z" fill="#1d241b"/>
          <circle cx="27.2" cy="19.5" r="3.6" fill="#0f172a" stroke="${accentHex}" stroke-width="1.2"/>
          <circle cx="27.2" cy="19.5" r="2.2" fill="${accentHex}"/>
          <circle cx="26.5" cy="18.8" r="0.8" fill="#fef3c7"/>
          <line x1="18.5" y1="19.5" x2="22" y2="19.5" stroke="#525f4d" stroke-width="1.3" stroke-linecap="round"/>
        `;
      case 'mirage':
        // Masked cyber-infiltrator + twin slanted emerald optics + asymmetric scarf collar
        return `
          <line x1="8" y1="44" x2="18" y2="16" stroke="${accentHex}" stroke-width="2.4" stroke-linecap="round" opacity="0.7"/>
          <path d="M7 46 L11 33 L20 29 L28 29 L37 33 L41 46 Z" fill="#0d2922"/>
          <path d="M9 32 L24 27 L39 32 L36 39 L24 41 L12 37 Z" fill="#065f46" stroke="${accentHex}" stroke-opacity="0.55" stroke-width="1"/>
          <path d="M12 36 L8 46 L14 46 L18 37 Z" fill="${accentHex}" opacity="0.55"/>
          <ellipse cx="24" cy="19.5" rx="8" ry="9" fill="#091614"/>
          <path d="M14.5 19 C14.5 9.5, 33.5 9.5, 33.5 19 L32 23 L16 23 Z" fill="#0e382f"/>
          <polygon points="16.5,18.2 22.8,20.2 22.2,22 16.5,20" fill="${accentHex}"/>
          <polygon points="31.5,18.2 25.2,20.2 25.8,22 31.5,20" fill="${accentHex}"/>
          <circle cx="19.8" cy="19.9" r="0.8" fill="#ecfdf5"/>
          <circle cx="28.2" cy="19.9" r="0.8" fill="#ecfdf5"/>
        `;
      case 'kestrel':
        // Engineer helmet + flip-down yellow HUD visor + mini quad-rotor drone behind shoulder
        return `
          <g opacity="0.92">
            <rect x="33" y="13" width="11" height="3" rx="1" fill="#1e293b"/>
            <line x1="33" y1="12" x2="36" y2="12" stroke="${accentHex}" stroke-width="1.5"/>
            <line x1="41" y1="12" x2="44" y2="12" stroke="${accentHex}" stroke-width="1.5"/>
            <circle cx="38.5" cy="15" r="1.8" fill="${accentHex}"/>
          </g>
          <path d="M5 46 L9 33 L18 29 L30 29 L39 33 L43 46 Z" fill="#3a331d"/>
          <path d="M6 35 L15 30 L17 38 L7 43 Z" fill="${accentHex}" opacity="0.8"/>
          <path d="M42 35 L33 30 L31 38 L41 43 Z" fill="${accentHex}" opacity="0.8"/>
          <rect x="19" y="29" width="10" height="17" fill="#1e242c"/>
          <ellipse cx="22.5" cy="20" rx="8.2" ry="9" fill="#171a20"/>
          <path d="M13 19 C13 9, 32 9, 32 19 L31 22 L14 22 Z" fill="#705819" stroke="${accentHex}" stroke-opacity="0.55" stroke-width="0.9"/>
          <path d="M14.5 18 Q22.5 20.5 30.5 18 L29.5 23.5 Q22.5 25.5 15.5 23.5 Z" fill="${accentHex}" opacity="0.92"/>
          <rect x="17" y="19.5" width="7" height="1.4" rx="0.7" fill="#fef9c3"/>
        `;
      case 'volt':
        // Obsidian visor helmet + twin glowing violet Tesla pylons rising behind shoulders
        return `
          <rect x="8.5" y="14" width="3.5" height="18" rx="1.5" fill="#4c1d95"/>
          <rect x="36" y="14" width="3.5" height="18" rx="1.5" fill="#4c1d95"/>
          <ellipse cx="10.2" cy="19" rx="4.2" ry="1.3" fill="none" stroke="${accentHex}" stroke-width="1.2"/>
          <ellipse cx="37.8" cy="19" rx="4.2" ry="1.3" fill="none" stroke="${accentHex}" stroke-width="1.2"/>
          <circle cx="10.2" cy="11.5" r="3" fill="${accentHex}"/>
          <circle cx="37.8" cy="11.5" r="3" fill="${accentHex}"/>
          <circle cx="10.2" cy="11.5" r="1.4" fill="#f3e8ff"/>
          <circle cx="37.8" cy="11.5" r="1.4" fill="#f3e8ff"/>
          <path d="M6 46 L10 34 L19 29 L29 29 L38 34 L42 46 Z" fill="#23163b"/>
          <path d="M14 29 Q24 35 34 29 L35 36 Q24 41 13 36 Z" fill="#3b2462" stroke="${accentHex}" stroke-opacity="0.6" stroke-width="1"/>
          <ellipse cx="24" cy="20" rx="8.2" ry="9" fill="#130d20"/>
          <path d="M14.5 19 C14.5 9.5, 33.5 9.5, 33.5 19 L32 22 L16 22 Z" fill="#341e59"/>
          <path d="M15.5 18.5 Q24 20.5 32.5 18.5 L31.5 22.8 Q24 24.5 16.5 22.8 Z" fill="${accentHex}"/>
          <rect x="18" y="19.5" width="12" height="1.2" rx="0.6" fill="#f3e8ff"/>
        `;
      case 'cinder':
        // Hazmat hood + dual-filter gas mask + glowing amber/orange goggles + shoulder tanks
        return `
          <rect x="7" y="18" width="6.5" height="16" rx="3" fill="#9a3412"/>
          <rect x="34.5" y="18" width="6.5" height="16" rx="3" fill="#9a3412"/>
          <rect x="6.5" y="23" width="7.5" height="3" fill="${accentHex}"/>
          <rect x="34" y="23" width="7.5" height="3" fill="${accentHex}"/>
          <path d="M6 46 L10 33 L19 29 L29 29 L38 33 L42 46 Z" fill="#46201c"/>
          <path d="M14 31 L24 38 L34 31 L36 46 L12 46 Z" fill="#63281d" opacity="0.8"/>
          <ellipse cx="24" cy="20" rx="8.8" ry="9.5" fill="#1a1416"/>
          <path d="M14 19 C14 9, 34 9, 34 19 L33 23 L15 23 Z" fill="#451f1a"/>
          <circle cx="19.5" cy="19.5" r="3.4" fill="#0f172a" stroke="#64748b" stroke-width="1"/>
          <circle cx="28.5" cy="19.5" r="3.4" fill="#0f172a" stroke="#64748b" stroke-width="1"/>
          <circle cx="19.5" cy="19.5" r="2.2" fill="#fbbf24"/>
          <circle cx="28.5" cy="19.5" r="2.2" fill="#fbbf24"/>
          <rect x="19" y="23" width="10" height="6" rx="2" fill="#1f2937"/>
          <circle cx="16.5" cy="26.5" r="2.8" fill="#374151" stroke="#6b7280" stroke-width="0.9"/>
          <circle cx="31.5" cy="26.5" r="2.8" fill="#374151" stroke="#6b7280" stroke-width="0.9"/>
        `;
      default:
        return `
          <polygon points="24,8 40,24 24,40 8,24" fill="none" stroke="${accentHex}" stroke-width="2"/>
          <circle cx="24" cy="24" r="4" fill="${accentHex}"/>
        `;
    }
  })();

  return `<svg class="portrait-svg" viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true">
    <rect x="1" y="1" width="46" height="46" rx="8" fill="#09111a" stroke="${accentHex}" stroke-opacity="0.6" stroke-width="1.6"/>
    <polygon points="1,1 47,1 47,18 1,34" fill="${accentHex}" fill-opacity="0.09"/>
    <circle cx="24" cy="20" r="16" fill="${accentHex}" fill-opacity="0.1"/>
    <line x1="5" y1="7" x2="12" y2="7" stroke="${accentHex}" stroke-opacity="0.45" stroke-width="1.2"/>
    <line x1="36" y1="41" x2="43" y2="41" stroke="${accentHex}" stroke-opacity="0.45" stroke-width="1.2"/>
    ${bust}
  </svg>`;
}

export function renderGeneralEmblemSvg(generalId: GeneralId, accentHex: string, size = 48): string {
  const glyph = (() => {
    switch (generalId) {
      case 'skyeye':
        return `
          <path d="M24 8l14 20-8-2-6 8-6-8-8 2L24 8z" fill="${accentHex}" fill-opacity="0.22" stroke="${accentHex}" stroke-width="2.2" stroke-linejoin="round"/>
          <circle cx="24" cy="23" r="5" fill="none" stroke="#e0f2fe" stroke-width="1.8"/>
          <path d="M24 15v4M24 27v4M16 23h4M28 23h4" stroke="#e0f2fe" stroke-width="1.6" stroke-linecap="round"/>
        `;
      case 'shadownet':
        return `
          <polygon points="24,7 39,15 39,33 24,41 9,33 9,15" fill="${accentHex}" fill-opacity="0.16" stroke="${accentHex}" stroke-width="2.2"/>
          <path d="M13 24c3-5 7-7 11-7s8 2 11 7c-3 5-7 7-11 7s-8-2-11-7z" fill="#042f2e" stroke="#99f6e4" stroke-width="1.8"/>
          <circle cx="24" cy="24" r="3.6" fill="${accentHex}"/>
        `;
      case 'redvolt':
        return `
          <path d="M10 31l5-16 9 8 9-8 5 16H10z" fill="${accentHex}" fill-opacity="0.2" stroke="${accentHex}" stroke-width="2" stroke-linejoin="round"/>
          <path d="M26 7l-9 14h8l-3 18 11-18h-8l1-14z" fill="#f3e8ff" stroke="${accentHex}" stroke-width="1.4" stroke-linejoin="round"/>
        `;
      case 'ironclad':
        return `
          <path d="M24 7l15 6v12c0 8-6 13-15 16-9-3-15-8-15-16V13l15-6z" fill="${accentHex}" fill-opacity="0.2" stroke="${accentHex}" stroke-width="2.2"/>
          <path d="M15 19l9-5 9 5M15 26l9-5 9 5" fill="none" stroke="#fee2e2" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
          <polygon points="24,26 26,31 31,31 27,34 28.5,39 24,36 19.5,39 21,34 17,31 22,31" fill="${accentHex}"/>
        `;
    }
  })();

  return `<svg class="general-emblem-svg" viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true">
    <rect x="2" y="2" width="44" height="44" rx="10" fill="#09101a" stroke="${accentHex}" stroke-width="2"/>
    ${glyph}
  </svg>`;
}

export interface SquadComboInfo {
  icon: string;
  name: string;
  desc: string;
}

export function detectSquadCombos(
  squadIds: string[],
  generalId: PlayableGeneralId,
): SquadComboInfo[] {
  const has = (id: string) => squadIds.includes(id);
  const combos: SquadComboInfo[] = [];

  if (has('ghostband') && has('viper')) {
    combos.push({
      icon: '🎯',
      name: '標記狙殺鏈',
      desc: '雷達標記觸發毒蛇必暴＋行動條加速',
    });
  }
  if (has('volt') && (has('ghostband') || has('mirage') || generalId === 'redvolt' || generalId === 'shadownet')) {
    combos.push({
      icon: '⚡',
      name: '電戰過載鏈',
      desc: '標記/沉默敵軍觸發伏特連鎖閃電',
    });
  }
  if (has('cinder') && (has('fogbell') || has('viper'))) {
    combos.push({
      icon: '🔥',
      name: '破甲灼燒網',
      desc: '灼燒觸發破門增傷與高穿甲收割',
    });
  }
  if (has('anvil') && has('kestrel')) {
    combos.push({
      icon: '🛡',
      name: '雙重護航線',
      desc: '護盾反擊＋緊急自動治療穩守長線波次',
    });
  }
  if (has('mirage') && (has('volt') || has('cinder') || generalId === 'redvolt')) {
    combos.push({
      icon: '🗡',
      name: '暗影斬盾陣',
      desc: '剝盾真傷＋電戰控場',
    });
  }
  if (generalId === 'ironclad' && (has('anvil') || has('cinder'))) {
    combos.push({
      icon: '🛡️',
      name: '鐵幕壁壘陣',
      desc: '開場厚盾反擊＋火箭灼燒熔甲連段',
    });
  }

  return combos;
}
