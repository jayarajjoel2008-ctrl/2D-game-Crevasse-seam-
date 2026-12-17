import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSimulation } from './levels';
import {
  computeSnowFlurryParams,
  ParticlePool,
  renderSimulation,
} from './renderer';

test('computeSnowFlurryParams scales density and speed smoothly with wind magnitude', () => {
  const calm = computeSnowFlurryParams(4);
  const moderate = computeSnowFlurryParams(26);
  const gale = computeSnowFlurryParams(-52);

  assert.ok(moderate.gustIntensity > calm.gustIntensity);
  assert.ok(gale.gustIntensity > moderate.gustIntensity);

  assert.ok(moderate.spawnInterval < calm.spawnInterval);
  assert.ok(gale.spawnInterval < moderate.spawnInterval);

  assert.ok(gale.sideSpawnChance > calm.sideSpawnChance);
  assert.ok(gale.horizontalSpeedScale > calm.horizontalSpeedScale);
});

test('ParticlePool emits denser flurries during strong wind gusts than in calm air', () => {
  const calmPool = new ParticlePool();
  const gustPool = new ParticlePool();

  let calmSpawned = 0;
  let gustSpawned = 0;
  for (let i = 0; i < 40; i++) {
    calmSpawned += calmPool.emitSnowFlurries(0.05, 5);
    gustSpawned += gustPool.emitSnowFlurries(0.05, -52);
  }

  assert.ok(calmSpawned > 0);
  assert.ok(
    gustSpawned >= calmSpawned * 2.5,
    `expected gust snow count (${gustSpawned}) to be >= 2.5x calm (${calmSpawned})`
  );
});

test('snow particles dynamically track wind gust velocity and direction reversals', () => {
  const pool = new ParticlePool();
  pool.spawn(400, 120, 20, 45, 4.0, 2.2, '#ffffff', 'snow', 1.0, 0);

  for (let i = 0; i < 25; i++) {
    pool.update(0.04, 45);
  }
  const flake = pool.items.find((p) => p.active && p.kind === 'snow');
  assert.ok(flake);
  assert.ok(flake.vx > 150, `expected strong positive drift, got ${flake.vx}`);

  for (let i = 0; i < 35; i++) {
    pool.update(0.04, -50);
  }
  assert.ok(flake.vx < -150, `expected reversal to negative drift, got ${flake.vx}`);
});

test('ambient snow emission never overwrites active gameplay burst particles', () => {
  const pool = new ParticlePool();
  pool.burst(500, 300, 24, 150, '#34D399', 'snap');

  for (let i = 0; i < 200; i++) {
    pool.emitSnowFlurries(0.05, -52);
  }

  const activeSnaps = pool.items.filter((p) => p.active && p.kind === 'snap');
  assert.equal(activeSnaps.length, 24);
});

test('renderSimulation draws circular flakes in calm wind and wind streaks during gusts', () => {
  let arcCalls = 0;
  let lineToCalls = 0;

  const stubGrad = { addColorStop() {} };
  const stubCtx = {
    save() {},
    restore() {},
    setTransform() {},
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {
      lineToCalls++;
    },
    quadraticCurveTo() {},
    arc() {
      arcCalls++;
    },
    roundRect() {},
    fill() {},
    stroke() {},
    fillRect() {},
    strokeRect() {},
    clip() {},
    setLineDash() {},
    fillText() {},
    strokeText() {},
    drawImage() {},
    createLinearGradient() {
      return stubGrad;
    },
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
  } as unknown as CanvasRenderingContext2D;

  const origDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({
      width: 1280,
      height: 720,
      getContext: () => stubCtx,
    }),
  };

  try {
    const sim = createInitialSimulation(1);
    renderSimulation(stubCtx, 1280, 720, sim, new ParticlePool(), null, false);

    const calmPool = new ParticlePool();
    calmPool.spawn(300, 200, 18, 45, 3.0, 2.0, '#ffffff', 'snow', 1.0, 0);
    calmPool.update(0.5, 4);
    arcCalls = 0;
    lineToCalls = 0;
    renderSimulation(stubCtx, 1280, 720, sim, calmPool, null, false);
    const calmArcs = arcCalls;
    const calmLines = lineToCalls;

    const gustPool = new ParticlePool();
    gustPool.spawn(300, 200, -260, 70, 3.0, 2.2, '#ffffff', 'snow', 1.1, 0);
    gustPool.update(0.5, -52);
    arcCalls = 0;
    lineToCalls = 0;
    renderSimulation(stubCtx, 1280, 720, sim, gustPool, null, false);
    const gustArcs = arcCalls;
    const gustLines = lineToCalls;

    assert.equal(calmArcs - gustArcs, 1, 'calm snow should render as an arc');
    assert.equal(gustLines - calmLines, 1, 'gust snow should render as a line streak');
  } finally {
    (globalThis as { document?: unknown }).document = origDoc;
  }
});
