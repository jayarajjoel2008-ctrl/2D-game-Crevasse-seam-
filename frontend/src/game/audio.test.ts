import test from 'node:test';
import assert from 'node:assert/strict';
import { SoundEngine } from './audio';
import { createInitialSimulation } from './levels';
import { stepSimulation } from './physics';
import { InputIntent } from './types';

function emptyIntent(): InputIntent {
  return {
    moveX: 0,
    targetBobbinX: null,
    aimWorld: null,
    winding: false,
    castJustPressed: false,
    releaseJustPressed: false,
    switchLaneDelta: 0,
    selectLaneIndex: null,
  };
}

test('stepSimulation emits corniceWarning and corniceShear events on phase transitions', () => {
  const sim = createInitialSimulation(1);
  const cornice = sim.cornices[0];
  cornice.timer = 0.03;

  const warningEvents = stepSimulation(sim, emptyIntent(), 0.05);
  assert.equal(
    warningEvents.filter((e) => e.type === 'corniceWarning').length,
    1
  );
  assert.equal(cornice.phase, 'telegraph');

  cornice.timer = 0.03;
  const shearStartEvents = stepSimulation(sim, emptyIntent(), 0.05);
  assert.equal(
    shearStartEvents.filter((e) => e.type === 'corniceShear').length,
    1
  );
  assert.equal(cornice.phase, 'shearing');
});

test('SoundEngine synthesizes filtered cracks and rumble and caches noise buffer', () => {
  let createBufferCalls = 0;
  let bufferSourceCalls = 0;
  let oscillatorCalls = 0;
  const filterTypes: string[] = [];

  const mockParam = () => ({
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
  });

  class MockAudioContext {
    public sampleRate = 44100;
    public currentTime = 1.0;
    public state = 'running';
    public destination = {};

    resume() {
      return Promise.resolve();
    }
    createBuffer(_ch: number, len: number, sr: number) {
      createBufferCalls++;
      const arr = new Float32Array(len);
      return {
        sampleRate: sr,
        getChannelData: () => arr,
      };
    }
    createBufferSource() {
      bufferSourceCalls++;
      return {
        buffer: null,
        connect() {},
        start() {},
        stop() {},
      };
    }
    createBiquadFilter() {
      const node = {
        type: 'lowpass',
        Q: mockParam(),
        frequency: mockParam(),
        connect() {},
      };
      filterTypes.push('filter');
      return new Proxy(node, {
        set(target, prop, value) {
          if (prop === 'type') {
            filterTypes.push(String(value));
          }
          (target as Record<string, unknown>)[String(prop)] = value;
          return true;
        },
      });
    }
    createOscillator() {
      oscillatorCalls++;
      return {
        type: 'sine',
        frequency: mockParam(),
        connect() {},
        start() {},
        stop() {},
      };
    }
    createGain() {
      return {
        gain: mockParam(),
        connect() {},
      };
    }
  }

  const origWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    AudioContext: MockAudioContext,
  };

  try {
    const engine = new SoundEngine();

    engine.playAvalancheWarning();
    assert.equal(createBufferCalls, 1);
    assert.ok(bufferSourceCalls >= 3, 'warning should layer cracks + rumble noise');
    assert.ok(oscillatorCalls >= 3, 'warning should layer transient + sub-bass');
    assert.ok(filterTypes.includes('bandpass'));
    assert.ok(filterTypes.includes('lowpass'));

    const prevSources = bufferSourceCalls;
    engine.playCorniceShear();
    engine.playShear();
    assert.equal(createBufferCalls, 1, 'noise buffer should be cached across calls');
    assert.ok(bufferSourceCalls > prevSources);

    const sourcesBeforeMute = bufferSourceCalls;
    engine.setMuted(true);
    engine.playAvalancheWarning();
    engine.playCorniceShear();
    assert.equal(bufferSourceCalls, sourcesBeforeMute);
  } finally {
    (globalThis as { window?: unknown }).window = origWindow;
  }
});
