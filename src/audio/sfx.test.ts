import { afterEach, describe, expect, it } from 'vitest';
import type { GeneralPowerDef } from '../data/types';
import { SfxEngine } from './sfx';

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

function installMockAudioContext() {
  let oscStarts = 0;
  let bufferStarts = 0;
  let lastAmbienceGain = 0;

  class MockAudioParam {
    value = 0;
    setValueAtTime(v: number) {
      this.value = v;
    }
    linearRampToValueAtTime(v: number) {
      this.value = v;
    }
    exponentialRampToValueAtTime(v: number) {
      this.value = v;
    }
  }

  class MockNode {
    connect() {
      return this;
    }
    disconnect() {}
  }

  class MockGainNode extends MockNode {
    gain = new MockAudioParam();
  }

  class MockFilterNode extends MockNode {
    type = 'lowpass';
    frequency = new MockAudioParam();
  }

  class MockOscillatorNode extends MockNode {
    type = 'sine';
    frequency = new MockAudioParam();
    start() {
      oscStarts += 1;
    }
    stop() {}
  }

  class MockBufferSourceNode extends MockNode {
    buffer: unknown = null;
    loop = false;
    start() {
      bufferStarts += 1;
    }
    stop() {}
  }

  class MockAudioContext {
    state = 'running';
    currentTime = 0;
    sampleRate = 44100;
    destination = new MockNode();

    resume() {
      this.state = 'running';
      return Promise.resolve();
    }
    createOscillator() {
      return new MockOscillatorNode();
    }
    createGain() {
      const g = new MockGainNode();
      // Track the most recently set gain value for ambience checks
      const origSet = g.gain.setValueAtTime.bind(g.gain);
      g.gain.setValueAtTime = (v: number) => {
        origSet(v);
        lastAmbienceGain = v;
      };
      return g;
    }
    createBiquadFilter() {
      return new MockFilterNode();
    }
    createBuffer(_ch: number, len: number, _sr: number) {
      const arr = new Float32Array(len);
      return {
        getChannelData: () => arr,
      };
    }
    createBufferSource() {
      return new MockBufferSourceNode();
    }
  }

  const win = globalThis as unknown as {
    window?: Record<string, unknown>;
  };
  const prevWindow = win.window;
  win.window = { AudioContext: MockAudioContext };

  return {
    getCounts: () => ({ oscStarts, bufferStarts, lastAmbienceGain }),
    restore: () => {
      if (prevWindow === undefined) {
        delete win.window;
      } else {
        win.window = prevWindow;
      }
    },
  };
}

describe('SfxEngine Audio & Ambience', () => {
  let restoreFn: (() => void) | null = null;

  afterEach(() => {
    restoreFn?.();
    restoreFn = null;
  });

  it('unlocks AudioContext, starts deferred ambience, and plays all 12 general power + alert SFX', () => {
    const mock = installMockAudioContext();
    restoreFn = mock.restore;

    const sfx = new SfxEngine();
    sfx.setAmbience('battle', 'storm');
    expect(sfx.isUnlocked()).toBe(false);

    sfx.unlock();
    expect(sfx.isUnlocked()).toBe(true);
    expect(mock.getCounts().bufferStarts).toBe(1);
    expect(mock.getCounts().lastAmbienceGain).toBeCloseTo(0.022, 4);

    for (const vfxType of ALL_POWER_VFX) {
      sfx.playGeneralPower(vfxType, true);
      sfx.playGeneralPower(vfxType, false);
    }

    sfx.playAlert('boss');
    sfx.playAlert('reinforcement');
    sfx.playAlert('wave');
    sfx.playAlert('roe');

    expect(mock.getCounts().oscStarts).toBeGreaterThan(25);
    expect(mock.getCounts().bufferStarts).toBeGreaterThan(10);

    sfx.setPageVisible(false);
    expect(mock.getCounts().lastAmbienceGain).toBeCloseTo(0.0001, 5);

    sfx.muted = true;
    sfx.setPageVisible(true);
    expect(mock.getCounts().lastAmbienceGain).toBeCloseTo(0.0001, 5);

    const beforeMuted = mock.getCounts().oscStarts;
    sfx.playClick();
    expect(mock.getCounts().oscStarts).toBe(beforeMuted);

    sfx.dispose();
  });
});
