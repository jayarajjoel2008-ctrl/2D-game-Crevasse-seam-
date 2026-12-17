import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSimulation } from './levels';
import {
  buildHudSnapshot,
  canPairPolarity,
  computeWindForce,
  evaluateOutcome,
  stepCornice,
  stepSimulation,
} from './physics';
import { InputIntent } from './types';

function emptyIntent(overrides: Partial<InputIntent> = {}): InputIntent {
  return {
    moveX: 0,
    targetBobbinX: null,
    aimWorld: null,
    winding: false,
    castJustPressed: false,
    releaseJustPressed: false,
    switchLaneDelta: 0,
    selectLaneIndex: null,
    ...overrides,
  };
}

test('opposite polarity pairing allows north+south and rejects identical polarities', () => {
  assert.equal(canPairPolarity('north', 'south'), true);
  assert.equal(canPairPolarity('south', 'north'), true);
  assert.equal(canPairPolarity('north', 'north'), false);
  assert.equal(canPairPolarity('south', 'south'), false);
});

test('level 1 starts in calm tutorial grace period before snow cornices cycle', () => {
  const sim = createInitialSimulation(1);
  assert.equal(sim.cornices[0].phase, 'dormant');
  assert.equal(sim.cornices[0].timer, 16);

  // Advance 10 seconds with no input: survives cleanly and cornice stays dormant
  for (let i = 0; i < 200; i++) {
    stepSimulation(sim, emptyIntent(), 0.05);
  }
  assert.equal(sim.outcome, 'none');
  assert.equal(sim.cornices[0].phase, 'dormant');
  assert.ok(sim.cornices[0].timer > 5);
});

test('winding opposite polarity block into seam slot locks bridge and awards bonus spool', () => {
  const sim = createInitialSimulation(1);
  const slot = sim.slots[0]; // requires north
  const block = sim.blocks[0]; // north
  assert.equal(slot.requiredPolarity, 'north');
  assert.equal(block.polarity, 'north');

  // Position block inside slot capture radius
  block.x = slot.x;
  block.y = slot.y;
  sim.spool = 50;

  const events = stepSimulation(sim, emptyIntent(), 0.016);
  assert.equal(slot.locked, true);
  assert.equal(block.lockedSlotId, slot.id);
  assert.ok(events.some((e) => e.type === 'lock'));
  assert.ok(sim.spool > 50, 'should award lockBonus spool recovery');
});

test('pulling same polarity block into seam slot repels it instead of locking', () => {
  const sim = createInitialSimulation(1);
  const slot = sim.slots[0]; // anchorPolarity south, requires north
  const wrongBlock = sim.blocks[1]; // south
  assert.equal(wrongBlock.polarity, 'south');

  wrongBlock.x = slot.x;
  wrongBlock.y = slot.y;

  const events = stepSimulation(sim, emptyIntent(), 0.016);
  assert.equal(slot.locked, false);
  assert.equal(wrongBlock.lockedSlotId, null);
  assert.ok(wrongBlock.repelFlash > 0);
  assert.ok(wrongBlock.vy > 0, 'repelled block should be pushed downward');
  assert.ok(events.some((e) => e.type === 'repel'));
});

test('cornice cycles from dormant -> telegraph -> shearing and slices active un-locked thread', () => {
  const sim = createInitialSimulation(1);
  const cornice = sim.cornices[0];
  cornice.phase = 'telegraph';
  cornice.timer = 0.02;

  // Position bobbin and active casting hook inside cornice X band
  const bobbin = sim.bobbins[0];
  bobbin.x = cornice.x + cornice.width * 0.5;
  bobbin.hookState = 'hooked';
  bobbin.hookedBlockId = sim.blocks[1].id;
  sim.blocks[1].x = bobbin.x;
  sim.blocks[1].y = 400;
  bobbin.hookPos = { x: bobbin.x, y: 400 };

  const startSpool = sim.spool;
  // Advance past telegraph into shearing sweep
  let sawShear = false;
  for (let i = 0; i < 20; i++) {
    const events = stepSimulation(sim, emptyIntent(), 0.03);
    if (events.some((e) => e.type === 'shear')) {
      sawShear = true;
      break;
    }
  }
  assert.equal(sawShear, true);
  assert.equal(sim.shearCount, 1);
  assert.ok(sim.spool <= startSpool - sim.shearPenalty);
  assert.equal(bobbin.hookState, 'retracting');
});

test('spool depletion triggers defeat outcome and locking all slots triggers victory', () => {
  const sim = createInitialSimulation(1);
  sim.spool = 0.01;
  stepSimulation(sim, emptyIntent(), 0.05);
  assert.equal(sim.outcome, 'defeat');

  const winSim = createInitialSimulation(2);
  for (const slot of winSim.slots) {
    slot.locked = true;
  }
  const result = evaluateOutcome(winSim);
  assert.equal(result.outcome, 'victory');
});

test('level 2 supports split-lane switching and dynamic oscillating wind', () => {
  const sim = createInitialSimulation(2);
  assert.equal(sim.lanes.length, 2);
  assert.equal(sim.slots.length, 4);
  assert.equal(sim.activeLane, 0);

  stepSimulation(sim, emptyIntent({ switchLaneDelta: 1 }), 0.016);
  assert.equal(sim.activeLane, 1);

  const w1 = computeWindForce(-24, 28, 5.2, 0);
  const w2 = computeWindForce(-24, 28, 5.2, 1.3);
  assert.notEqual(w1, w2);

  const hud = buildHudSnapshot(sim);
  assert.equal(hud.laneCount, 2);
  assert.equal(hud.totalSlots, 4);
  assert.equal(hud.activeLane, 1);
});

test('stepCornice transitions cleanly through full cycle', () => {
  const cornice = createInitialSimulation(2).cornices[0];
  cornice.timer = 0.05;
  stepCornice(cornice, 0.1);
  assert.equal(cornice.phase, 'telegraph');
  cornice.timer = 0.05;
  stepCornice(cornice, 0.1);
  assert.equal(cornice.phase, 'shearing');
  cornice.timer = 0.05;
  stepCornice(cornice, 0.1);
  assert.equal(cornice.phase, 'cooldown');
});
