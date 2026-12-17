import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDailySimulation,
  generateDailyChallengeConfig,
} from './dailyChallenge';
import {
  buildHudSnapshot,
  computeChallengeScore,
  computeWindFromState,
  stepSimulation,
} from './physics';
import { InputIntent } from './types';
import { buildWindChartSeries } from './windChart';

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

test('generateDailyChallengeConfig is deterministic per dateKey and distinct across dates', () => {
  const a1 = generateDailyChallengeConfig('2026-12-17');
  const a2 = generateDailyChallengeConfig('2026-12-17');
  const b = generateDailyChallengeConfig('2026-12-18');

  assert.deepEqual(a1, a2);
  assert.equal(a1.isDailyChallenge, true);
  assert.equal(a1.dailyDateKey, '2026-12-17');
  assert.notEqual(a1.dailySeedCode, b.dailySeedCode);
  assert.notDeepEqual(a1.wind.gustSequence, b.wind.gustSequence);
  assert.notDeepEqual(a1.slots, b.slots);
});

test('seeded daily icefield guarantees matching polarity blocks for every seam slot', () => {
  const dates = ['2026-12-17', '2026-12-18', '2026-12-19', '2027-01-01'];
  for (const d of dates) {
    const cfg = generateDailyChallengeConfig(d);
    assert.equal(cfg.lanes.length, 2);
    assert.equal(cfg.slots.length, 4);
    for (const slot of cfg.slots) {
      const matching = cfg.blocks.some(
        (blk) =>
          blk.laneIndex === slot.laneIndex &&
          blk.polarity === slot.requiredPolarity
      );
      assert.equal(
        matching,
        true,
        `expected matching ${slot.requiredPolarity} block in lane ${slot.laneIndex} on ${d}`
      );
    }
  }
});

test('randomized daily wind gust sequence drives dynamic wind and chart forecast', () => {
  const sim = createDailySimulation('2026-12-17');
  assert.ok(sim.wind.gustSequence && sim.wind.gustSequence.length >= 6);

  const f0 = computeWindFromState(sim.wind, 0);
  const f1 = computeWindFromState(sim.wind, 3.5);
  const f2 = computeWindFromState(sim.wind, 8.0);
  assert.ok(f0 !== f1 || f1 !== f2, 'gust sequence should vary over time');

  for (let i = 0; i < 40; i++) {
    stepSimulation(sim, emptyIntent(), 0.05);
  }
  const hud = buildHudSnapshot(sim);
  assert.equal(hud.isDailyChallenge, true);
  const series = buildWindChartSeries(hud);
  assert.ok(series.some((pt) => pt.label === 'Now'));
  assert.ok(series[series.length - 1].forecast !== null);
});

test('computeChallengeScore rewards faster, cleaner, higher-spool victories', () => {
  const sim = createDailySimulation('2026-12-17');
  sim.outcome = 'victory';
  sim.elapsed = 32;
  sim.spool = 68;
  sim.shearCount = 0;
  sim.repelCount = 0;
  const cleanFast = computeChallengeScore(sim);

  sim.elapsed = 75;
  sim.spool = 20;
  sim.shearCount = 2;
  sim.repelCount = 1;
  const messySlow = computeChallengeScore(sim);

  assert.ok(cleanFast > messySlow);

  sim.outcome = 'defeat';
  sim.slots[0].locked = true;
  const defeatScore = computeChallengeScore(sim);
  assert.ok(defeatScore < messySlow);
});
