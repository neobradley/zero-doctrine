import { describe, expect, it } from 'vitest';
import type { GeneralPowerDef, ModelStyle, PlayableGeneralId } from '../data/types';
import { createGeneralBackdrop } from './generalDiorama';
import { getArmorBumpTexture, getPedestalTexture } from './proceduralTextures';
import { createUnitVisual, disposeUnitVisual } from './unitMeshFactory';
import { VfxSystem } from './vfxSystem';

const ALL_MODEL_STYLES: ModelStyle[] = [
  'nvg',
  'intel',
  'shield',
  'sniper',
  'drone',
  'stealth',
  'arc',
  'pyro',
  'enemy_trooper',
  'enemy_drone',
  'enemy_hvt',
  'enemy_boss',
];

const ALL_POWER_VFX: GeneralPowerDef['vfxType'][] = [
  'recon',
  'a10',
  'carpet',
  'false_intel',
  'blackout',
  'ghost_drop',
  'supply_drop',
  'concussion',
  'rocket_barrage',
  'overclock',
  'emp_pulse',
  'drone_swarm',
];

describe('Render Lifecycle & WebGL Disposal', () => {
  it('creates and disposes all 12 unit model styles without corrupting shared cached textures', () => {
    const sharedBumpBefore = getArmorBumpTexture();
    for (const style of ALL_MODEL_STYLES) {
      const vis = createUnitVisual(style, '#38bdf8');
      expect(vis.root.children.length).toBeGreaterThan(0);
      disposeUnitVisual(vis);
      expect(vis.flashMeshes.length).toBe(0);
    }
    const sharedBumpAfter = getArmorBumpTexture();
    expect(sharedBumpAfter).toBe(sharedBumpBefore);
  });

  it('triggers all 12 general power VFX, steps update, clears, and disposes cleanly', () => {
    const vfx = new VfxSystem();
    for (const vfxType of ALL_POWER_VFX) {
      vfx.triggerGeneralPower(vfxType, true);
      vfx.triggerGeneralPower(vfxType, false);
    }
    for (let i = 0; i < 20; i++) {
      vfx.update(0.1);
    }
    vfx.clear();
    expect(vfx.group.children.length).toBe(0);
    vfx.dispose();
  });

  it('creates, animates, and disposes all 4 general 3D backdrops without corrupting cached pedestal texture', () => {
    const pedestalBefore = getPedestalTexture();
    const ids: PlayableGeneralId[] = ['skyeye', 'shadownet', 'ironclad', 'redvolt'];
    for (const id of ids) {
      const backdrop = createGeneralBackdrop(id);
      expect(backdrop.generalId).toBe(id);
      expect(backdrop.root.children.length).toBeGreaterThan(0);
      backdrop.update(1.2, 0.016);
      backdrop.dispose();
    }
    expect(getPedestalTexture()).toBe(pedestalBefore);
  });
});
