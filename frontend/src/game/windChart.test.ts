import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSimulation } from './levels';
import {
  buildHudSnapshot,
  computeNextShearCountdown,
  stepSimulation,
} from './physics';
import { InputIntent } from './types';
import {
  buildWindChartSeries,
  computeWindDomain,
  describeGustTrend,
} from './windChart';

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

test('stepSimulation records rolling wind history samples capped at 48 entries', () => {
  const sim = createInitialSimulation(2);
  assert.equal(sim.windHistory.length, 1);

  // Advance 15 seconds (60 quarter-second intervals)
  for (let i = 0; i < 300; i++) {
    stepSimulation(sim, emptyIntent(), 0.05);
  }

  assert.equal(sim.windHistory.length, 48);
  const first = sim.windHistory[0];
  const last = sim.windHistory[sim.windHistory.length - 1];
  assert.ok(last.time > first.time);
  assert.equal(last.gust, Math.abs(last.velocity));
});

test('computeNextShearCountdown reflects dormant, telegraph, and shearing cornice phases', () => {
  const sim = createInitialSimulation(1);
  const cornice = sim.cornices[0];

  // Dormant 16s + telegraph 2.2s = 18.2s
  assert.equal(computeNextShearCountdown(sim.cornices), 18.2);

  cornice.phase = 'telegraph';
  cornice.timer = 1.4;
  assert.equal(computeNextShearCountdown(sim.cornices), 1.4);

  cornice.phase = 'shearing';
  cornice.timer = 0.2;
  assert.equal(computeNextShearCountdown(sim.cornices), 0);
});

test('buildWindChartSeries bridges history into forecast lookahead and computes stable domain', () => {
  const sim = createInitialSimulation(2);
  for (let i = 0; i < 20; i++) {
    stepSimulation(sim, emptyIntent(), 0.05);
  }

  const hud = buildHudSnapshot(sim);
  const series = buildWindChartSeries(hud);
  const nowIdx = series.findIndex((pt) => pt.label === 'Now');
  assert.ok(nowIdx >= 0);

  const nowPt = series[nowIdx];
  assert.notEqual(nowPt.velocity, null);
  assert.notEqual(nowPt.forecast, null);
  assert.equal(nowPt.velocity, nowPt.forecast);

  const forecastPoints = series.slice(nowIdx + 1);
  assert.equal(forecastPoints.length, 4);
  assert.equal(forecastPoints[0].velocity, null);
  assert.notEqual(forecastPoints[0].forecast, null);

  const [minY, maxY] = computeWindDomain(hud);
  assert.ok(minY < -50 && maxY >= 50);

  const trend = describeGustTrend(hud);
  assert.ok(trend === 'Rising' || trend === 'Easing' || trend === 'Steady');
});
